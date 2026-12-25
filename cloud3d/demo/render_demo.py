import base64, json, os, struct, subprocess, sys, time, urllib.error, urllib.request

BASE = os.environ["MCP_BASE"]
TOKEN = os.environ["MCP_TOKEN"]
OUT = os.environ["OUT_DIR"]
STILLS_ONLY = os.environ.get("STILLS_ONLY", "0") == "1"
SESSION = "demo"
SPEC = {}
if os.environ.get("SPEC_PATH") and os.path.exists(os.environ["SPEC_PATH"]):
    with open(os.environ["SPEC_PATH"]) as fh:
        SPEC = json.load(fh)
BL = SPEC.get("blender") or {}
FPS = int(SPEC.get("clipFps") or 24)
SECONDS = int(SPEC.get("seconds") or 8)
FRAMES = FPS * SECONDS
TARGET_W, TARGET_H = int(BL.get("width") or 1080), int(BL.get("height") or 1920)
FALLBACK_W, FALLBACK_H = TARGET_W, TARGET_H
SAMPLES = int(BL.get("samples") or 24)
FRAME_BUDGET = int(BL.get("frameBudget") or 2400)  # seconds for the whole animation
FONT = "/usr/share/fonts/truetype/cairo/Cairo.ttf"
title_body = "typography overlay (HyperFrames intro + Remotion)"
JOB_T0 = time.monotonic()
timings = {}


def hexlin(h):
    """sRGB hex (#RRGGBB) -> linear RGB 0-1 (Blender shader inputs are linear)."""
    h = h.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(round(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4, 5))
    return out


HEX = {"bg": "#0B0908", "orange": "#FF6B2C", "gold": "#E8B45A",
       "clay": "#C24A2A", "cream": "#F4EDE1", "floor": "#1B1411"}
PAL = SPEC.get("palette") or {}
HEX = {
    "bg": PAL.get("bg", HEX["bg"]),
    "orange": PAL.get("hero", HEX["orange"]),
    "gold": PAL.get("ring", HEX["gold"]),
    "clay": PAL.get("accent", HEX["clay"]),
    "cream": PAL.get("cream", HEX["cream"]),
    "floor": PAL.get("floor", HEX["floor"]),
}
HERO_KIND = SPEC.get("shape") or "cube"
SPIN_DIR = 1 if int(SPEC.get("spinDir") or 1) >= 0 else -1
VARIANT = int(SPEC.get("variant") or 0)
BEAD_COUNT = int(SPEC.get("beads") or 6)
BG, ORANGE, GOLD = hexlin(HEX["bg"]), hexlin(HEX["orange"]), hexlin(HEX["gold"])
CLAY, CREAM, FLOOR = hexlin(HEX["clay"]), hexlin(HEX["cream"]), hexlin(HEX["floor"])
# Linear values used for light colours (warm key/fill, orange rim, gold rim).
L_KEY, L_FILL, L_RIM, L_RIMGOLD, L_TOP = (
    [1.0, 0.82, 0.62], [1.0, 0.55, 0.32], [1.0, 0.30, 0.08],
    [1.0, 0.65, 0.25], [1.0, 0.90, 0.75])


def _extract_names(objs):
    """Robustly extract object names from list_objects response (list or dict)."""
    if isinstance(objs, list):
        out = []
        for o in objs:
            if isinstance(o, dict):
                n = o.get("name") or o.get("object") or o.get("id") or o.get("title")
                out.append(str(n) if n is not None else str(o))
            else:
                out.append(str(o))
        return out
    if isinstance(objs, dict):
        for key in ("objects", "names", "result", "data", "items", "list"):
            if key in objs and objs.get(key) is not None:
                return _extract_names(objs[key])
        return [str(k) for k in objs.keys()]
    if objs is None:
        return []
    return [str(objs)]


class Mcp:
    def __init__(self):
        self.n = 0
        self.session_id = None
        self.protocol = None

    def post(self, method, params=None, notify=False, timeout=120):
        headers = {
            "Authorization": "Bearer " + TOKEN,
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if self.session_id:
            headers["mcp-session-id"] = self.session_id
        if self.protocol:
            headers["mcp-protocol-version"] = self.protocol
        body = {"jsonrpc": "2.0", "method": method}
        if not notify:
            self.n += 1
            body["id"] = self.n
        if params is not None:
            body["params"] = params
        req = urllib.request.Request(BASE + "/mcp", data=json.dumps(body).encode(),
                                     headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                ctype = res.headers.get("content-type", "")
                sid = res.headers.get("mcp-session-id")
                if sid:
                    self.session_id = sid
                raw = res.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            raise RuntimeError("HTTP %d on %s: %s" % (exc.code, method, exc.read().decode("utf-8", "replace")[:800]))
        if notify:
            return None
        msg = None
        if "text/event-stream" in ctype:
            for line in raw.splitlines():
                if line.startswith("data:"):
                    try:
                        cand = json.loads(line[5:].strip())
                    except ValueError:
                        continue
                    if isinstance(cand, dict) and ("result" in cand or "error" in cand):
                        msg = cand
        elif raw.strip():
            msg = json.loads(raw)
        if msg is None:
            raise RuntimeError("no JSON-RPC response for %s: %s" % (method, raw[:300]))
        if "error" in msg:
            raise RuntimeError("MCP error on %s: %s" % (method, json.dumps(msg["error"])[:800]))
        return msg.get("result")


mcp = Mcp()


def tool(name, args=None, timeout=5400):
    t0 = time.monotonic()
    res = mcp.post("tools/call", {"name": name, "arguments": args or {}}, timeout=timeout)
    content = res.get("content") or []
    text = next((c.get("text", "") for c in content if c.get("type") == "text"), "")
    dt = time.monotonic() - t0
    if res.get("isError"):
        raise RuntimeError("tool %s failed after %.1fs: %s" % (name, dt, text[:1200]))
    try:
        data = json.loads(text)
    except ValueError:
        data = text
    return data, dt


def step(name):
    print("\n== %s" % name, flush=True)


def png_size(path):
    with open(path, "rb") as fh:
        head = fh.read(24)
    assert head[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG: %s" % path
    return struct.unpack(">II", head[16:24])


# ---------------------------------------------------------------- handshake
step("initialize + tools/list")
init = mcp.post("initialize", {
    "protocolVersion": "2025-06-18",
    "capabilities": {},
    "clientInfo": {"name": "harrek-brand-demo", "version": "1.0"},
})
mcp.protocol = init.get("protocolVersion") or "2025-06-18"
print("serverInfo:", json.dumps(init.get("serverInfo")))
print("session id:", mcp.session_id)
mcp.post("notifications/initialized", None, notify=True)
listed = mcp.post("tools/list", {})
names = sorted(t["name"] for t in (listed.get("tools") or []))
print("tools/list count:", len(names))
required = ["new_scene", "set_scene", "set_world", "add_primitive", "add_modifier", "add_empty",
            "parent_object", "add_text", "create_material", "assign_material", "add_light",
            "add_camera", "camera_look_at", "camera_move", "keyframe", "set_interpolation",
            "render_settings", "render_frame", "render_animation", "list_objects",
            "list_files", "download_file", "blender_version", "blender_health"]
missing = [n for n in required if n not in names]
assert not missing, "missing tools: %s" % missing
timings["tools_list"] = round(time.monotonic() - JOB_T0, 2)

step("blender_version + blender_health")
ver, _ = tool("blender_version")
print("blender_version:", json.dumps(ver))
health, _ = tool("blender_health")
print("blender_health:", json.dumps(health)[:1200])

# ---------------------------------------------------------------- scene
step("build Harrek brand scene")
t0 = time.monotonic()
sc, _ = tool("new_scene", {"preset": "9:16", "fps": FPS, "frame_end": FRAMES, "clear_color": BG})
print("new_scene ->", json.dumps(sc)[:200])
sc, _ = tool("set_scene", {"width": TARGET_W, "height": TARGET_H, "fps": FPS,
                           "frame_start": 1, "frame_end": FRAMES, "resolution_percentage": 100})
print("set_scene ->", json.dumps(sc.get("resolution")), sc.get("frame_range"))
print("set_world ->", json.dumps(tool("set_world", {"color": BG, "strength": 1.0})[0]))

# brand materials (linear colours)
print(tool("create_material", {"name": "HeroOrange", "base_color": ORANGE, "metallic": 0.6, "roughness": 0.15})[0])
print(tool("create_material", {"name": "RingGold", "base_color": GOLD, "metallic": 1.0, "roughness": 0.22})[0])
print(tool("create_material", {"name": "RingClay", "base_color": CLAY, "metallic": 0.6, "roughness": 0.28})[0])
print(tool("create_material", {"name": "FloorDark", "base_color": FLOOR, "metallic": 0.5, "roughness": 0.30})[0])
print(tool("create_material", {"name": "TitleCream", "base_color": CREAM, "metallic": 0.35, "roughness": 0.30,
                               "emission_color": CREAM, "emission_strength": 0.35})[0])
print(tool("create_material", {"name": "BeadOrange", "base_color": ORANGE, "roughness": 0.30,
                               "emission_color": ORANGE, "emission_strength": 2.2})[0])
print(tool("create_material", {"name": "BeadGold", "base_color": GOLD, "roughness": 0.30,
                               "emission_color": GOLD, "emission_strength": 2.0})[0])

# floor, hero cube, two rings
tool("add_primitive", {"kind": "plane", "name": "Floor", "location": [0, 0, -1.45], "scale": [25, 25, 1]})
tool("assign_material", {"object": "Floor", "material": "FloorDark"})
# Hero geometry comes from the AI-generated bpy script (spec.bpyScript). No template shape.
CHK_CODE = ("import bpy, json\n"
            "print('HARREK_OBJS:' + json.dumps(sorted(o.name for o in bpy.data.objects)))\n")


def blender_object_names():
    """Read the real object list from inside Blender (list_objects is unreliable)."""
    res, _txt = tool("exec_python", {"code": CHK_CODE}, timeout=120)
    out = (res or {}).get("stdout") or "" if isinstance(res, dict) else ""
    for line in out.splitlines():
        if line.startswith("HARREK_OBJS:"):
            return json.loads(line.split("HARREK_OBJS:", 1)[1])
    raise RuntimeError("cannot read object list from Blender; res=%r stdout=%r" % (res, out[:400]))


base_names = blender_object_names()
print("objects before bpyScript:", base_names)

bpy_script = (SPEC.get("bpyScript") or "").strip()
assert bpy_script, "spec has no bpyScript"
print("bpyScript length:", len(bpy_script))
# verify syntax locally before sending to Blender
import subprocess as _sp
try:
    _sp.run(["python3", "-c", "compile(open('/dev/stdin').read(),'bpyScript','exec')"], input=bpy_script, text=True, check=True, capture_output=True)
except Exception as _e:
    raise RuntimeError("bpyScript syntax check failed: %s" % _e)
hero_res, _ = tool("exec_python", {"code": bpy_script}, timeout=300)
print("bpyScript exec ->", json.dumps(hero_res)[:500])
# ensure object exists (flexible: rename a newly created mesh to 'Hero' if needed)
after_names = blender_object_names()
print("objects after bpyScript:", after_names)

if "Hero" not in after_names:
    scaffold = {"Floor", "RingGold", "RingClay", "Cam", "CamTarget", "Key", "Fill", "Rim", "RimGold", "Top"}
    new_names = [n for n in after_names if n not in base_names and n not in scaffold]
    if not new_names:
        new_names = [n for n in after_names if n not in scaffold and n not in {"Floor", "RingGold", "RingClay"}]
    if not new_names:
        raise RuntimeError("bpyScript did not create any new object; got %r" % after_names)
    target = new_names[0]
    print("Renaming created object %r -> 'Hero'" % target)
    rename_code = ("import bpy\n"
                   "obj = bpy.data.objects.get(%r)\n"
                   "if obj is None:\n"
                   "    raise RuntimeError('object not found: %s')\n"
                   "obj.name = 'Hero'\n"
                   "print('renamed to', obj.name)\n") % (target, target)
    print("rename ->", tool("exec_python", {"code": rename_code})[0])
    final_names = blender_object_names()
    print("objects after rename:", final_names)
    assert "Hero" in final_names, "rename to Hero failed; objects=%r" % final_names

tool("assign_material", {"object": "Hero", "material": "HeroOrange"})

# normalize the AI-built hero: fit it in frame and centre it, whatever proportions the planner chose
norm_code = "\n".join([
    "import bpy",
    "ob = bpy.data.objects['Hero']",
    "me = ob.data",
    "xs=[v.co.x for v in me.vertices]; ys=[v.co.y for v in me.vertices]; zs=[v.co.z for v in me.vertices]",
    "h=max(zs)-min(zs); w=max(max(xs)-min(xs), max(ys)-min(ys))",
    "s=0.95/max(h,w,1e-6)",
    "cx=(max(xs)+min(xs))/2; cy=(max(ys)+min(ys))/2; cz=(max(zs)+min(zs))/2",
    "for v in me.vertices:",
    "    v.co.x=(v.co.x-cx)*s; v.co.y=(v.co.y-cy)*s; v.co.z=(v.co.z-cz)*s",
    "ob.scale=(1,1,1)",
    "result=[round(h,3), round(w,3), round(s,3)]",
])
print("normalize hero ->", tool("exec_python", {"code": norm_code})[0])

if os.environ.get("DRY_RUN") == "1":
    print("DRY_RUN_OK: Hero created and material assigned")
    sys.exit(0)
HERO_SCALE = [1.9, 1.9, 1.9]
# decorative rings stay BEHIND and BESIDE the hero so the product is never hidden
tool("add_primitive", {"kind": "torus", "name": "RingGold", "smooth": True, "location": [2.15, 1.1, 0.55],
                       "rotation_deg": [90, 0, -22], "scale": [0.5, 0.5, 0.5]})
tool("assign_material", {"object": "RingGold", "material": "RingGold"})
tool("add_primitive", {"kind": "torus", "name": "RingClay", "smooth": True, "location": [-1.55, -0.6, -0.75],
                       "rotation_deg": [52, 24, -30], "scale": [0.3, 0.3, 0.1]})
tool("assign_material", {"object": "RingClay", "material": "RingClay"})

# orbiting beads: positions are keyframed directly (reliable, no parenting)
BEADS = [("Bead1", 1.85, 0.0, 0.95, 0.35, 0.26, "BeadOrange"),
         ("Bead2", 1.60, 2.2, -0.55, 0.30, 0.22, "BeadGold"),
         ("Bead3", 1.95, 4.0, 0.55, 0.45, 0.20, "BeadGold"),
         ("Bead4", 1.70, 5.3, -0.95, 0.25, 0.24, "BeadOrange"),
         ("Bead5", 2.05, 1.1, 1.25, 0.20, 0.18, "BeadGold"),
         ("Bead6", 1.50, 3.1, 0.05, 0.40, 0.20, "BeadOrange")]
BEADS = BEADS[:max(2, min(len(BEADS), BEAD_COUNT))]
for nm, rad, phase, zc, zamp, size, mat in BEADS:
    tool("add_primitive", {"kind": "ico_sphere", "name": nm, "location": [rad, -0.4, zc], "size": size, "smooth": True})
    tool("assign_material", {"object": nm, "material": mat})
orbit_code = "\n".join([
    "import math",
    "FR = %d" % FRAMES,
    "specs = %r" % [(nm, rad, phase, zc, zamp) for nm, rad, phase, zc, zamp, _s, _m in BEADS],
    "for nm, rad, phase, zc, zamp in specs:",
    "    ob = bpy.data.objects[nm]",
    "    for fr in list(range(1, FR + 1, 6)) + [FR]:",
    "        a = phase + 2 * math.pi * (fr - 1) / FR * 0.82",
    "        ob.location = (rad * math.cos(a), -0.4 + 0.35 * math.sin(a), zc + zamp * math.sin(a * 1.3 + phase))",
    "        ob.keyframe_insert('location', frame=fr)",
    "result = [s[0] for s in specs]",
])
print("beads orbit ->", tool("exec_python", {"code": orbit_code})[0])

# camera: 45 mm, Track-To target, push-in with a slight lateral drift
cam, _ = tool("add_camera", {"name": "Cam", "location": [0.4, -7.4, 1.1], "lens": 45,
                             "look_at": [0, 0, 0.45], "set_active": True})
tool("add_empty", {"name": "CamTarget", "location": [0, 0, 0.45]})
print("camera_look_at ->", tool("camera_look_at", {"camera": "Cam", "target": "CamTarget"})[0])
print("camera_move ->", tool("camera_move", {"camera": "Cam", "from_location": [0.4, -7.4, 1.1],
                                              "to_location": [-0.2, -6.3, 0.9], "start_frame": 1,
                                              "end_frame": FRAMES, "easing": "EASE_IN_OUT"})[0])

# lights: warm key + fill, orange and gold rims, a small top spot for the title
tool("add_light", {"name": "Key", "type": "AREA", "location": [4.5, -5.0, 5.5], "energy": 1800,
                   "color": L_KEY, "size": 5.0, "look_at": [0, 0, 0.2]})
tool("add_light", {"name": "Fill", "type": "AREA", "location": [-5.5, -3.5, 1.5], "energy": 700,
                   "color": L_FILL, "size": 5.5, "look_at": [0, 0, 0.2]})
tool("add_light", {"name": "Rim", "type": "AREA", "location": [0.5, 5.5, 3.5], "energy": 2200,
                   "color": L_RIM, "size": 3.5, "look_at": [0, 0, 0.2]})
tool("add_light", {"name": "RimGold", "type": "AREA", "location": [-4.5, 3.5, 2.0], "energy": 1400,
                   "color": L_RIMGOLD, "size": 3.5, "look_at": [0, 0, 0.2]})
tool("add_light", {"name": "Top", "type": "SPOT", "location": [0, -2.0, 6.2], "energy": 900,
                   "color": L_TOP, "size": 1.8, "look_at": [0, 0, 0.3]})
# lights come up from near-dark -> "appears out of the dark". Energy lives on the light
# data block, so the object-level keyframe tool cannot reach it (path spans ID blocks);
# exec_python keyframes the light data directly.
fade_code = "\n".join([
    "result = []",
    "for nm, e0, e1, f1 in [('Key', 120, 1800, 32), ('Fill', 40, 700, 36), ('Rim', 100, 2200, 44), "
    "('RimGold', 60, 1400, 44), ('Top', 24, 900, 52)]:",
    "    li = bpy.data.lights[nm]",
    "    li.energy = e0",
    "    li.keyframe_insert('energy', frame=1)",
    "    li.energy = e1",
    "    li.keyframe_insert('energy', frame=f1)",
    "    result.append([nm, e0, e1, f1])",
])
print("light fade ->", tool("exec_python", {"code": fade_code})[0])

# hero: rises + scales up while tumbling around its Z axis
for fr, loc in ((1, [0, 0, -0.25]), (48, [0, 0, 0.05]), (FRAMES, [0, 0, 0.12])):
    tool("keyframe", {"object": "Hero", "frame": fr, "property": "location", "value": loc})
tool("set_interpolation", {"object": "Hero", "interpolation": "BEZIER", "easing": "EASE_OUT",
                           "property": "location"})
mid = max(24, FRAMES // 2)
for fr, rot in ((1, [5, -7, -58 * SPIN_DIR]), (mid, [-4, 6, -8 * SPIN_DIR]), (FRAMES, [6, -5, 52 * SPIN_DIR])):
    tool("keyframe", {"object": "Hero", "frame": fr, "property": "rotation_euler", "value": rot})
hs = HERO_SCALE
for fr, s in ((1, hs), (min(56, FRAMES // 3), [v * 1.14 for v in hs]),
              (min(84, FRAMES // 2), [v * 1.12 for v in hs]), (FRAMES, [v * 1.12 for v in hs])):
    tool("keyframe", {"object": "Hero", "frame": fr, "property": "scale", "value": s})

# rings: grow in and tumble around the hero without hiding it or clipping the floor
for fr, rot in ((1, [90, 0, -22]), (96, [90, 10, 6]), (FRAMES, [90, 4, 24])):
    tool("keyframe", {"object": "RingGold", "frame": fr, "property": "rotation_euler", "value": rot})
for fr, s in ((1, [0.42, 0.42, 0.42]), (44, [0.55, 0.55, 0.55]), (FRAMES, [0.58, 0.58, 0.58])):
    tool("keyframe", {"object": "RingGold", "frame": fr, "property": "scale", "value": s})
tool("set_interpolation", {"object": "RingGold", "interpolation": "BEZIER", "easing": "EASE_OUT",
                           "property": "scale"})
for fr, rot in ((1, [52, 24, -30]), (96, [72, 14, 4]), (FRAMES, [48, 36, 44])):
    tool("keyframe", {"object": "RingClay", "frame": fr, "property": "rotation_euler", "value": rot})
for fr, s in ((1, [0.26, 0.26, 0.09]), (52, [0.36, 0.36, 0.11]), (FRAMES, [0.38, 0.38, 0.11])):
    tool("keyframe", {"object": "RingClay", "frame": fr, "property": "scale", "value": s})
tool("set_interpolation", {"object": "RingClay", "interpolation": "BEZIER", "easing": "EASE_OUT",
                           "property": "scale"})

objs, _ = tool("list_objects")
print("objects:", json.dumps(objs)[:600])
timings["scene_build"] = round(time.monotonic() - t0, 2)

step("render_settings: CYCLES CPU, samples=%d, denoise, max_bounces=4" % SAMPLES)
rs, _ = tool("render_settings", {"engine": "CYCLES", "samples": SAMPLES, "denoise": True,
                                 "motion_blur": False, "max_bounces": 4})
print("render_settings ->", json.dumps(rs))


def download(rel, dst):
    t0 = time.monotonic()
    off, chunks, size = 0, [], None
    while True:
        d, _ = tool("download_file", {"session_id": SESSION, "path": rel, "offset": off, "length": 1048576})
        chunks.append(base64.b64decode(d["data_base64"]))
        size = d["size"]
        off = d["next_offset"]
        if d.get("eof"):
            break
    blob = b"".join(chunks)
    assert len(blob) == size, "size mismatch for %s: got %d want %d" % (rel, len(blob), size)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(dst, "wb") as fh:
        fh.write(blob)
    print("downloaded %s: %d bytes in %.2fs" % (dst, len(blob), time.monotonic() - t0))
    return blob


summary_path = os.environ.get("GITHUB_STEP_SUMMARY")

# ---------------------------------------------------------------- stills-only look check
if STILLS_ONLY:
    step("stills-only: render 4 check frames at %dx%d" % (TARGET_W, TARGET_H))
    for fr in (12, 48, 110, 170):
        rel = "stills/frame_%03d.png" % fr
        out, dt = tool("render_frame", {"path": "/work/sessions/%s/%s" % (SESSION, rel), "frame": fr})
        timings["still_%03d_seconds" % fr] = round(dt, 2)
        print("render_frame %d -> %s in %.2fs" % (fr, json.dumps(out)[:120], dt), flush=True)
        download(rel, os.path.join(OUT, rel))
        w, h = png_size(os.path.join(OUT, rel))
        assert (w, h) == (TARGET_W, TARGET_H), "still %d is %dx%d" % (fr, w, h)
    if summary_path:
        with open(summary_path, "a") as fh:
            fh.write("## Harrek brand demo - stills only (%dx%d)\n\n" % (TARGET_W, TARGET_H))
            fh.write("Title: %s | Cycles CPU %d samples | frames 12, 48, 110, 170\n" % (title_body, SAMPLES))
    print("STILLS_ONLY_OK")
    sys.exit(0)

# ---------------------------------------------------------------- probe + resolution choice
W, H = TARGET_W, TARGET_H
probe_path = "/work/sessions/%s/probe.png" % SESSION
step("probe still at %dx%d, frame 150" % (W, H))
probe, dt = tool("render_frame", {"path": probe_path, "frame": 150})
print("render_frame ->", json.dumps(probe)[:160], "in %.2fs" % dt, flush=True)
projection = dt * FRAMES
timings["probe_%dx%d_seconds" % (W, H)] = round(dt, 2)
print("projected animation time at %dx%d: %.0fs (budget %ds)" % (W, H, projection, FRAME_BUDGET), flush=True)
if projection > FRAME_BUDGET:
    W, H = FALLBACK_W, FALLBACK_H
    step("switch to %dx%d (projection over budget) and re-probe" % (W, H))
    tool("set_scene", {"width": W, "height": H})
    probe, dt = tool("render_frame", {"path": probe_path, "frame": 150})
    print("render_frame ->", json.dumps(probe)[:160], "in %.2fs" % dt, flush=True)
    projection = dt * FRAMES
    timings["probe_%dx%d_seconds" % (W, H)] = round(dt, 2)
    print("projected animation time at %dx%d: %.0fs (budget %ds)" % (W, H, projection, FRAME_BUDGET), flush=True)
timings["projected_animation_seconds"] = round(projection, 1)

# ---------------------------------------------------------------- animation
step("render_animation 1..%d (%ds @ %dfps, %dx%d, Cycles CPU %d samples)" % (
    FRAMES, SECONDS, FPS, W, H, SAMPLES))
anim, dt = tool("render_animation", {"path": "/work/sessions/%s/harrek-demo.mp4" % SESSION,
                                     "frame_start": 1, "frame_end": FRAMES, "quality": "MEDIUM"},
                timeout=5400)
timings["render_animation_seconds"] = round(dt, 2)
print("render_animation ->", json.dumps(anim), "in %.2fs" % dt, flush=True)

# ---------------------------------------------------------------- list + download
step("list_files + download_file")
files, _ = tool("list_files", {"session_id": SESSION, "path": "."})
print("list_files ->", json.dumps(files)[:1000])

mp4 = download("harrek-demo.mp4", os.path.join(OUT, "harrek-demo.mp4"))
png = download("probe.png", os.path.join(OUT, "probe.png"))
assert len(mp4) > 50000, "harrek-demo.mp4 is suspiciously small (%d bytes)" % len(mp4)
assert len(png) > 5000, "probe.png is suspiciously small (%d bytes)" % len(png)
pw, ph = png_size(os.path.join(OUT, "probe.png"))
assert (pw, ph) == (W, H), "probe.png is %dx%d (want %dx%d)" % (pw, ph, W, H)

# ---------------------------------------------------------------- ffprobe
step("ffprobe")
path = os.path.join(OUT, "harrek-demo.mp4")
full = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format",
                       "-show_streams", path], capture_output=True, text=True, check=True)
print(full.stdout)
with open(os.path.join(OUT, "ffprobe.json"), "w") as fh:
    fh.write(full.stdout)
info = json.loads(full.stdout)
v = next(s for s in info["streams"] if s["codec_type"] == "video")
fmt = info["format"]
summary = {
    "codec": v.get("codec_name"), "width": v.get("width"), "height": v.get("height"),
    "avg_frame_rate": v.get("avg_frame_rate"), "nb_frames": v.get("nb_frames"),
    "duration": v.get("duration") or fmt.get("duration"), "pix_fmt": v.get("pix_fmt"),
    "format": fmt.get("format_name"), "size_bytes": int(fmt.get("size", 0)),
    "bit_rate": fmt.get("bit_rate"),
}
print("ffprobe summary:", json.dumps(summary))
assert v.get("codec_name") == "h264", "codec is not h264: %s" % v.get("codec_name")
assert v.get("pix_fmt") == "yuv420p", "pix_fmt is %s (want yuv420p)" % v.get("pix_fmt")
assert v.get("width") == W and v.get("height") == H, "size is %sx%s (want %dx%d)" % (
    v.get("width"), v.get("height"), W, H)
assert v.get("avg_frame_rate") in ("%d/1" % FPS, str(FPS)), "fps is %s (want %d)" % (v.get("avg_frame_rate"), FPS)
assert int(v.get("nb_frames", 0)) == FRAMES, "frame count is %s (want %d)" % (v.get("nb_frames"), FRAMES)
dur = float(summary["duration"])
assert SECONDS - 0.15 <= dur <= SECONDS + 0.15, "duration %.3fs (want ~%ds)" % (dur, SECONDS)

timings["job_total_seconds"] = round(time.monotonic() - JOB_T0, 2)
step("timings")
for k, val in timings.items():
    print("  %s: %s" % (k, val))
with open(os.path.join(OUT, "timings.txt"), "w") as fh:
    fh.write(json.dumps(timings, indent=2) + "\n")
if summary_path:
    with open(summary_path, "a") as fh:
        fh.write("## Harrek 3D brand demo (Cycles CPU, %dx%d, %d frames, %d samples)\n\n" % (
            W, H, FRAMES, SAMPLES))
        fh.write("Title: `%s` | palette: %s\n\n" % (title_body, " ".join(HEX.values())))
        fh.write("| metric | value |\n|---|---|\n")
        fh.write("| Blender | %s |\n" % ver.get("version"))
        fh.write("| engine | CYCLES (CPU), %d samples, denoise, max_bounces=4 |\n" % SAMPLES)
        fh.write("| resolution | %dx%d (target was %dx%d) |\n" % (W, H, TARGET_W, TARGET_H))
        fh.write("| tools | %d |\n" % len(names))
        for k, val in timings.items():
            fh.write("| %s | %s |\n" % (k, val))
        fh.write("| mp4 | %s / %dx%d / %s / %s frames / %.2fs / %.1f KB |\n" % (
            summary["codec"], summary["width"], summary["height"], summary["avg_frame_rate"],
            summary["nb_frames"], dur, summary["size_bytes"] / 1024.0))
        fh.write("\n```\n%s\n```\n" % "\n".join([
            "codec_name=%s" % summary["codec"], "width=%s" % summary["width"], "height=%s" % summary["height"],
            "avg_frame_rate=%s" % summary["avg_frame_rate"], "nb_frames=%s" % summary["nb_frames"],
            "duration=%s" % summary["duration"], "pix_fmt=%s" % summary["pix_fmt"],
            "format=%s" % summary["format"], "size=%s" % summary["size_bytes"],
        ]))
print("\nHARREK_DEMO_OK")
