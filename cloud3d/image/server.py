#!/usr/bin/env python3
"""Harrek Cloud3D HTTP bridge (stage 2).

Wraps the blender-headless-mcp server (stdio tools, driven by `blender -b`) in a
Streamable HTTP endpoint and adds session-scoped file tools, health and an idle watchdog.

Endpoints:
  POST/GET/DELETE /mcp   Streamable HTTP MCP (requires `Authorization: Bearer $MCP_TOKEN`)
  GET              /health  liveness probe, no token (used by Docker HEALTHCHECK)

MCP tools added here (on top of every blender-headless-mcp tool):
  upload_file, download_file, list_files  -> confined to $WORK_DIR/<session_id>
  blender_health                          -> Blender version, sessions, RAM, GPU

Environment:
  MCP_TOKEN            shared secret; if empty every /mcp request is refused (401)
  MCP_HOST             default 0.0.0.0
  MCP_PORT             default 21849
  WORK_DIR             default /work/sessions
  IDLE_STOP_MINUTES    default 15  -> call stop_self.sh and exit when no MCP request arrives
  SESSION_TTL_HOURS    default 6   (clamped to 4..8) -> idle session folders are removed
  MAX_FILE_MB          default 256 -> per-session total size cap for uploads
  BLENDER_BIN          optional, else `blender` on PATH
  STOP_SCRIPT          default <this dir>/stop_self.sh
"""
import base64
import binascii
import functools
import hmac
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from starlette.applications import Starlette
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.routing import Mount, Route

try:  # mcp 2.x
    from mcp.server.mcpserver.exceptions import ToolError
except ImportError:  # mcp 1.x
    try:
        from mcp.server.fastmcp.exceptions import ToolError
    except ImportError:  # pragma: no cover
        ToolError = ValueError

MCP_PATH = "/mcp"
CHUNK_BYTES = 1024 * 1024  # 1 MiB per upload/download chunk (Base64 in JSON)
MAX_REQUEST_BODY = 8 * 1024 * 1024
SESSION_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")

START_WALL = time.time()
START_MONO = time.monotonic()
STATE_LOCK = threading.Lock()
LAST_MCP_MONO = START_MONO
LAST_MCP_WALL = START_WALL
MCP_REQUESTS = 0


def _env_float(name, default):
    try:
        return float(os.environ.get(name, default))
    except (TypeError, ValueError):
        return float(default)


def _env_int(name, default):
    try:
        return int(float(os.environ.get(name, default)))
    except (TypeError, ValueError):
        return int(default)


def _iso(ts):
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def mark_mcp_activity():
    global LAST_MCP_MONO, LAST_MCP_WALL, MCP_REQUESTS
    with STATE_LOCK:
        LAST_MCP_MONO = time.monotonic()
        LAST_MCP_WALL = time.time()
        MCP_REQUESTS += 1


def idle_seconds():
    with STATE_LOCK:
        return time.monotonic() - LAST_MCP_MONO


class SessionStore:
    """File storage rooted at WORK_DIR; every path is confined to WORK_DIR/<session_id>."""

    def __init__(self, root, ttl_hours=6.0, max_file_mb=256):
        self.root = Path(root).expanduser().resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        self.ttl_hours = min(8.0, max(4.0, float(ttl_hours)))
        self.max_bytes = max(1, int(max_file_mb)) * 1024 * 1024
        self.lock = threading.RLock()

    # --- path safety -------------------------------------------------------
    def _check_root(self, path):
        target = path.resolve()
        if target != self.root and self.root not in target.parents:
            raise ValueError("path escapes WORK_DIR")
        return target

    def session_dir(self, session_id, create=True):
        if not isinstance(session_id, str) or not SESSION_ID_RE.match(session_id):
            raise ValueError("session_id must be 1-64 chars of [A-Za-z0-9_-] and start with a letter or digit")
        d = self.root / session_id
        if d.is_symlink():
            raise ValueError("session directory must not be a symlink")
        if create:
            d.mkdir(parents=True, exist_ok=True)
            self._check_root(d)
        return d

    def resolve(self, session_id, rel, *, want_dir=False):
        root = self.session_dir(session_id, create=True).resolve()
        if rel is None or rel == "":
            rel = "."
        if not isinstance(rel, str) or "\x00" in rel:
            raise ValueError("invalid path")
        p = Path(rel)
        if p.is_absolute():
            raise ValueError("absolute paths are not allowed")
        if any(part == ".." for part in p.parts):
            raise ValueError("path traversal is not allowed")
        candidate = root / p
        cur = root
        for part in p.parts:
            cur = cur / part
            if cur.is_symlink():
                raise ValueError("symlinks are not allowed")
        target = candidate.resolve()
        if target != root and root not in target.parents:
            raise ValueError("path escapes the session directory")
        if target == root and not want_dir:
            raise ValueError("path must name a file inside the session directory")
        if want_dir and target.exists() and not target.is_dir():
            raise ValueError("path is not a directory")
        if not want_dir and target.exists() and target.is_dir():
            raise ValueError("path is a directory, not a file")
        return root, target

    def touch(self, session_dir):
        try:
            os.utime(session_dir, None)
        except OSError:
            pass

    def session_bytes(self, session_dir):
        total = 0
        for p in session_dir.rglob("*"):
            try:
                if p.is_file() and not p.is_symlink():
                    total += p.stat().st_size
            except OSError:
                pass
        return total

    def list_sessions(self):
        out = []
        try:
            entries = sorted(self.root.iterdir(), key=lambda p: p.name)
        except OSError:
            return out
        now = time.time()
        for d in entries:
            if d.is_symlink() or not d.is_dir() or not SESSION_ID_RE.match(d.name):
                continue
            try:
                mtime = d.stat().st_mtime
            except OSError:
                continue
            files = 0
            for p in d.rglob("*"):
                try:
                    if p.is_file() and not p.is_symlink():
                        files += 1
                except OSError:
                    pass
            out.append({
                "session_id": d.name,
                "files": files,
                "bytes": self.session_bytes(d),
                "last_used": _iso(mtime),
                "idle_seconds": max(0, int(now - mtime)),
            })
        return out

    def cleanup_idle(self):
        cutoff = time.time() - self.ttl_hours * 3600
        removed = []
        with self.lock:
            try:
                entries = list(self.root.iterdir())
            except OSError:
                return removed
            for d in entries:
                if d.is_symlink() or not d.is_dir() or not SESSION_ID_RE.match(d.name):
                    continue
                try:
                    if d.stat().st_mtime < cutoff:
                        target = self._check_root(d)
                        shutil.rmtree(target)
                        removed.append(d.name)
                except (OSError, ValueError):
                    continue
        return removed


# --- runtime state (filled in main) -----------------------------------------
STORE = SessionStore(
    os.environ.get("WORK_DIR", "/work/sessions"),
    _env_float("SESSION_TTL_HOURS", 6),
    _env_int("MAX_FILE_MB", 256),
)
IDLE_STOP_MINUTES = _env_float("IDLE_STOP_MINUTES", 15)
STOP_SCRIPT = os.environ.get("STOP_SCRIPT") or str(Path(__file__).resolve().with_name("stop_self.sh"))


# --- MCP tools: files -------------------------------------------------------
def _guarded(fn):
    """Turn expected ValueError failures into ToolError so the client sees the reason."""

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except ToolError:
            raise
        except ValueError as exc:
            raise ToolError(str(exc)) from None

    return wrapper


@_guarded
def upload_file(session_id: str, path: str, data_base64: str, offset: int = 0, overwrite: bool = False) -> dict:
    """Upload Base64 data into this session's folder ($WORK_DIR/<session_id>/<path>).

    Send at most 1 MiB of decoded bytes per call. Start with offset=0 (an existing
    file needs overwrite=true); then continue with offset=next_offset. Files are
    capped by MAX_FILE_MB per session. Returns the absolute server path to use with
    the Blender tools (for example open_scene, or the output path of render_animation).
    """
    if not isinstance(session_id, str) or not isinstance(path, str):
        raise ValueError("session_id and path must be strings")
    offset = int(offset)
    if offset < 0:
        raise ValueError("offset must be nonnegative")
    try:
        data = base64.b64decode(data_base64 or "", validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ValueError("data_base64 must be valid Base64") from exc
    if len(data) > CHUNK_BYTES:
        raise ValueError("chunk exceeds 1 MiB; split the file into chunks")
    with STORE.lock:
        root, target = STORE.resolve(session_id, path)
        if offset == 0:
            target.parent.mkdir(parents=True, exist_ok=True)
            # re-check after mkdir in case a parent component became a symlink
            root, target = STORE.resolve(session_id, str(target.relative_to(root)))
            existing = target.stat().st_size if target.exists() else 0
            projected = STORE.session_bytes(root) - (0 if overwrite else existing) + len(data)
            if projected > STORE.max_bytes:
                raise ValueError(f"session size limit exceeded (MAX_FILE_MB={STORE.max_bytes // (1024 * 1024)})")
            if overwrite:
                target.write_bytes(data)
            else:
                with target.open("xb") as stream:
                    stream.write(data)
        else:
            if not target.exists():
                raise ValueError("offset > 0 needs an existing file")
            current = target.stat().st_size
            if offset != current:
                raise ValueError("offset must equal the current file size")
            if STORE.session_bytes(root) + len(data) > STORE.max_bytes:
                raise ValueError(f"session size limit exceeded (MAX_FILE_MB={STORE.max_bytes // (1024 * 1024)})")
            with target.open("r+b") as stream:
                stream.seek(current)
                stream.write(data)
        STORE.touch(root)
        return {
            "session_id": session_id,
            "path": str(target.relative_to(root)),
            "absolute_path": str(target),
            "bytes_written": len(data),
            "next_offset": offset + len(data),
            "size": target.stat().st_size,
        }


@_guarded
def download_file(session_id: str, path: str, offset: int = 0, length: int = 65536) -> dict:
    """Download a file from this session's folder as Base64 (Blender renders, .blend files...).

    length is in bytes, 1..1048576 (default 64 KiB). Repeat with offset=next_offset
    until eof=true, then Base64-decode data_base64 on the client.
    """
    offset = int(offset)
    length = int(length)
    if offset < 0 or not 1 <= length <= CHUNK_BYTES:
        raise ValueError("offset must be nonnegative; length must be 1..1048576")
    with STORE.lock:
        root, target = STORE.resolve(session_id, path)
        if not target.exists():
            raise ValueError("file not found in session")
        with target.open("rb") as stream:
            size = os.fstat(stream.fileno()).st_size
            if offset > size:
                raise ValueError("offset exceeds file size")
            stream.seek(offset)
            data = stream.read(length)
        STORE.touch(root)
        return {
            "session_id": session_id,
            "path": str(target.relative_to(root)),
            "data_base64": base64.b64encode(data).decode("ascii"),
            "size": size,
            "offset": offset,
            "next_offset": offset + len(data),
            "eof": offset + len(data) >= size,
        }


@_guarded
def list_files(session_id: str, path: str = ".", offset: int = 0, limit: int = 200) -> dict:
    """List one folder of this session's workspace (non-recursive, sorted by name).

    Returns files and folders with their size and modification time, plus the
    absolute_path of the folder for the Blender tools.
    """
    offset = int(offset)
    limit = int(limit)
    if offset < 0 or not 1 <= limit <= 1000:
        raise ValueError("offset must be nonnegative; limit must be 1..1000")
    with STORE.lock:
        root, directory = STORE.resolve(session_id, path, want_dir=True)
        if not directory.exists():
            directory.mkdir(parents=True, exist_ok=True)
        entries = sorted(
            (p for p in directory.iterdir() if not p.is_symlink()),
            key=lambda p: p.name,
        )
        STORE.touch(root)
        items = []
        for p in entries[offset:offset + limit]:
            try:
                st = p.stat()
            except OSError:
                continue
            items.append({
                "path": str(p.relative_to(root)),
                "type": "directory" if p.is_dir() else "file",
                "size": st.st_size if p.is_file() else None,
                "modified": _iso(st.st_mtime),
            })
        return {
            "session_id": session_id,
            "path": str(directory.relative_to(root)),
            "absolute_path": str(directory),
            "entries": items,
            "next_offset": offset + limit if offset + limit < len(entries) else None,
        }


# --- MCP tool: health -------------------------------------------------------
def _blender_info():
    exe = os.environ.get("BLENDER_BIN") or shutil.which("blender")
    if not exe or not os.path.exists(exe):
        return {"available": False, "binary": exe, "version": None}
    try:
        out = subprocess.run([exe, "-b", "--version"], capture_output=True, text=True, timeout=30)
        lines = (out.stdout or "").strip().splitlines()
        return {
            "available": out.returncode == 0,
            "binary": exe,
            "version": lines[0].strip() if lines else None,
            "full": "\n".join(lines[:3]),
        }
    except Exception as exc:  # noqa: BLE001  report any failure honestly
        return {"available": False, "binary": exe, "version": None, "error": str(exc)}


def _ram_info():
    info = {}
    try:
        with open("/proc/meminfo", encoding="ascii") as fh:
            for line in fh:
                key, _, rest = line.partition(":")
                if key in ("MemTotal", "MemAvailable", "SwapTotal", "SwapFree"):
                    info[key] = int(rest.strip().split()[0]) // 1024
    except OSError:
        pass
    return {
        "total_mb": info.get("MemTotal"),
        "available_mb": info.get("MemAvailable"),
        "swap_total_mb": info.get("SwapTotal"),
    }


def _gpu_info():
    exe = shutil.which("nvidia-smi")
    if not exe:
        return {"available": False, "reason": "nvidia-smi not found (CPU-only host)"}
    try:
        out = subprocess.run(
            [exe, "--query-gpu=index,name,memory.total,memory.used,utilization.gpu",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=15,
        )
        if out.returncode != 0:
            return {"available": False, "reason": (out.stderr or out.stdout or "nvidia-smi failed").strip()[:300]}
        devices = []
        for line in out.stdout.strip().splitlines():
            parts = [p.strip() for p in line.split(",")]
            if len(parts) >= 5:
                devices.append({
                    "index": parts[0],
                    "name": parts[1],
                    "memory_total_mb": parts[2],
                    "memory_used_mb": parts[3],
                    "utilization_gpu_percent": parts[4],
                })
        return {"available": bool(devices), "devices": devices}
    except Exception as exc:  # noqa: BLE001
        return {"available": False, "reason": str(exc)}


def blender_health() -> dict:
    """Report Blender version, session folders, RAM and GPU state of this Cloud3D container.

    GPU fields are reported only when nvidia-smi exists; on a CPU-only host the
    renderer is Cycles CPU / Workbench. Also returns idle-watchdog settings and the
    last MCP request time.
    """
    with STATE_LOCK:
        last_wall = LAST_MCP_WALL
        requests = MCP_REQUESTS
    return {
        "status": "ok",
        "service": "harrek-cloud3d",
        "stage": 2,
        "hostname": os.uname().nodename,
        "blender": _blender_info(),
        "sessions": {
            "work_dir": str(STORE.root),
            "ttl_hours": STORE.ttl_hours,
            "max_file_mb": STORE.max_bytes // (1024 * 1024),
            "items": STORE.list_sessions(),
        },
        "system": {
            "cpus": os.cpu_count(),
            "ram": _ram_info(),
            "load1": os.getloadavg()[0] if hasattr(os, "getloadavg") else None,
        },
        "gpu": _gpu_info(),
        "mcp": {
            "requests": requests,
            "last_request": _iso(last_wall),
            "uptime_seconds": int(time.monotonic() - START_MONO),
            "idle_seconds": int(idle_seconds()),
            "idle_stop_minutes": IDLE_STOP_MINUTES,
            "token_configured": bool(os.environ.get("MCP_TOKEN")),
        },
    }


# --- watchdogs --------------------------------------------------------------
def stop_self(reason):
    """Call stop_self.sh (stage 2: prints only) and exit the server."""
    env = dict(os.environ)
    env["IDLE_STOP_MINUTES"] = str(IDLE_STOP_MINUTES)
    env["STOP_REASON"] = reason
    try:
        if os.path.exists(STOP_SCRIPT):
            subprocess.run(["bash", STOP_SCRIPT, reason], env=env, timeout=30)
        else:
            print(f"[watchdog] stop_self.sh missing at {STOP_SCRIPT}; exiting", flush=True)
    except Exception as exc:  # noqa: BLE001
        print(f"[watchdog] stop_self.sh failed: {exc}", flush=True)
    os._exit(0)


def watchdog_loop(stop_event):
    idle_limit = max(0.05, IDLE_STOP_MINUTES) * 60.0
    while not stop_event.is_set():
        if stop_event.wait(min(30.0, max(1.0, idle_limit / 10.0))):
            return
        if idle_seconds() >= idle_limit:
            print(
                f"[watchdog] no MCP request for {IDLE_STOP_MINUTES} min; calling {STOP_SCRIPT}",
                flush=True,
            )
            stop_self(f"idle {IDLE_STOP_MINUTES} min")


def cleanup_loop(stop_event):
    interval = 300.0  # every 5 minutes
    while not stop_event.is_set():
        if stop_event.wait(interval):
            return
        try:
            removed = STORE.cleanup_idle()
            if removed:
                print(f"[cleanup] removed idle sessions: {', '.join(removed)}", flush=True)
        except Exception as exc:  # noqa: BLE001
            print(f"[cleanup] error: {exc}", flush=True)


# --- HTTP layer -------------------------------------------------------------
class AuthMiddleware:
    """ASGI middleware: every path except /health needs `Authorization: Bearer $MCP_TOKEN`."""

    def __init__(self, app, token):
        self.app = app
        self.token = token or ""

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            path = scope["path"].rstrip("/") or "/"
            if path != "/health":
                provided = Headers(scope=scope).get("authorization", "")
                expected = f"Bearer {self.token}" if self.token else None
                ok = bool(expected) and hmac.compare_digest(provided.encode(), expected.encode())
                if not ok:
                    detail = "missing or invalid Bearer token" if expected else "MCP_TOKEN is not configured on the server"
                    resp = JSONResponse(
                        {"error": "unauthorized", "detail": detail},
                        status_code=401,
                        headers={"WWW-Authenticate": "Bearer"},
                    )
                    await resp(scope, receive, send)
                    return
                if path == MCP_PATH:
                    mark_mcp_activity()
        await self.app(scope, receive, send)


async def health_endpoint(request):
    blender = os.environ.get("BLENDER_BIN") or shutil.which("blender")
    return JSONResponse({
        "status": "ok",
        "service": "harrek-cloud3d",
        "blender_available": bool(blender and os.path.exists(blender)),
        "mcp_token_configured": bool(os.environ.get("MCP_TOKEN")),
        "sessions": len(STORE.list_sessions()),
    })


def build_mcp(host):
    from blendermcp.server import make_server

    mcp = make_server()
    for fn in (upload_file, download_file, list_files, blender_health):
        mcp.tool()(fn)
    http_app = mcp.streamable_http_app(
        streamable_http_path=MCP_PATH,
        stateless_http=True,
        json_response=True,
        host=host,
        max_request_body_size=MAX_REQUEST_BODY,
        session_idle_timeout=3600,
    )
    return mcp, http_app


def create_app(host):
    mcp, mcp_app = build_mcp(host)
    bridge = getattr(mcp, "_bridge", None)

    @asynccontextmanager
    async def lifespan(app):
        async with mcp.session_manager.run():
            try:
                yield
            finally:
                if bridge is not None:
                    try:
                        bridge.close()
                    except Exception:  # noqa: BLE001
                        pass

    return Starlette(
        routes=[
            Route("/health", health_endpoint, methods=["GET"]),
            Mount("/", app=mcp_app),
        ],
        middleware=[],  # auth is added by wrapping the app in main()
        lifespan=lifespan,
    )


def main():
    token = os.environ.get("MCP_TOKEN", "")
    host = os.environ.get("MCP_HOST", "0.0.0.0")
    port = _env_int("MCP_PORT", 21849)
    if not token:
        print("[server] WARNING: MCP_TOKEN is empty; every /mcp request will get 401", flush=True)
    print(
        f"[server] harrek-cloud3d on {host}:{port} (path {MCP_PATH}); WORK_DIR={STORE.root}; "
        f"session TTL={STORE.ttl_hours}h; idle stop={IDLE_STOP_MINUTES} min; max file={STORE.max_bytes // (1024 * 1024)} MB",
        flush=True,
    )
    app = create_app(host)
    app.add_middleware(AuthMiddleware, token=token)

    stop_event = threading.Event()
    threading.Thread(target=watchdog_loop, args=(stop_event,), name="idle-watchdog", daemon=True).start()
    threading.Thread(target=cleanup_loop, args=(stop_event,), name="session-cleanup", daemon=True).start()

    import uvicorn

    try:
        uvicorn.run(app, host=host, port=port, log_level=os.environ.get("LOG_LEVEL", "info"))
    finally:
        stop_event.set()


if __name__ == "__main__":
    main()
