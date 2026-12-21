#!/usr/bin/env bash
# Stage 2 self-stop hook: print why the container is stopping.
# No RunPod call yet (stage 3). The watchdog in server.py already calls os._exit(0).
set -euo pipefail

echo "[stop_self] $(date -u +%FT%TZ) no MCP request for ${IDLE_STOP_MINUTES:-15} minute(s); stopping cloud3d process (stage 2: print only, no RunPod)."
