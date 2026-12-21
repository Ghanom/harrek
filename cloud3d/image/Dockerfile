# Harrek Cloud3D image (stage 2): Blender headless + blender-headless-mcp over HTTP.
# CPU-only build; runs on a GPU host when one exists, but needs no GPU to build or start.
FROM nvidia/cuda:12.4.1-runtime-ubuntu22.04

ARG BLENDER_VERSION=5.3.0
ARG BLENDER_SERIES=Blender5.3
ARG BLENDER_MCP_COMMIT=cc5fe7675273010626ffc6ceca59f8de63c219e8
ARG APP_UID=1000
ARG APP_GID=1000

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_PYTHON_INSTALL_DIR=/opt/uv-python \
    UV_NO_MODIFY_PATH=1 \
    UV_LINK_MODE=copy \
    NVIDIA_VISIBLE_DEVICES=all \
    NVIDIA_DRIVER_CAPABILITIES=compute,utility,graphics \
    BLENDER_BIN=/opt/blender/blender \
    MCP_HOST=0.0.0.0 \
    MCP_PORT=21849 \
    WORK_DIR=/work/sessions \
    IDLE_STOP_MINUTES=15 \
    SESSION_TTL_HOURS=6 \
    MAX_FILE_MB=256

# Base tools: Blender runtime libs (headless, no X server needed), ffmpeg, fonts, python venv, git.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl xz-utils git ffmpeg tini procps \
      python3 python3-venv \
      libx11-6 libxi6 libxxf86vm1 libxfixes3 libxrender1 libxkbcommon0 libsm6 libice6 \
      libgl1 libglu1-mesa libegl1 libgomp1 libfontconfig1 libfreetype6 \
      fonts-noto-core fonts-noto-ui-core fonts-noto-color-emoji fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# Cairo (Arabic Latin) font from the Google Fonts repo, plus a font cache refresh.
RUN mkdir -p /usr/share/fonts/truetype/cairo \
    && curl -fsSL --retry 3 -o /usr/share/fonts/truetype/cairo/Cairo.ttf \
       "https://github.com/google/fonts/raw/main/ofl/cairo/Cairo%5Bslnt%2Cwght%5D.ttf" \
    && fc-cache -f

# Official Blender tarball from download.blender.org (never apt).
RUN curl -fsSL --retry 3 -o /tmp/blender.tar.xz \
       "https://download.blender.org/release/${BLENDER_SERIES}/blender-${BLENDER_VERSION}-linux-x64.tar.xz" \
    && mkdir -p /opt/blender \
    && tar -xJf /tmp/blender.tar.xz --strip-components=1 -C /opt/blender \
    && rm /tmp/blender.tar.xz \
    && chmod -R a+rX /opt/blender

# uv + Python 3.12 venv (Ubuntu 22.04 ships Python 3.10; mcp 2.4 needs >= 3.11)
# plus blender-headless-mcp (MIT) from the pinned commit.
RUN curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin UV_NO_MODIFY_PATH=1 sh \
    && uv venv --python 3.12 /opt/venv \
    && uv pip install --python /opt/venv/bin/python "mcp==2.4.0" \
    && uv pip install --python /opt/venv/bin/python \
       "git+https://github.com/ysrg2003/blender-headless-mcp@${BLENDER_MCP_COMMIT}" \
    && uv pip install --python /opt/venv/bin/python "uvicorn>=0.30,<1" \
    && /opt/venv/bin/python --version \
    && chmod -R a+rX /opt/venv /opt/uv-python

ENV PATH="/opt/venv/bin:/opt/blender:${PATH}"

# Non-root user and session workspace.
RUN groupadd --gid ${APP_GID} blender \
    && useradd --create-home --uid ${APP_UID} --gid ${APP_GID} --shell /bin/bash blender \
    && mkdir -p /app /work/sessions \
    && chown -R blender:blender /app /work

WORKDIR /app
COPY --chown=blender:blender server.py stop_self.sh ./
RUN chmod +x /app/stop_self.sh

ENV HOME=/home/blender \
    WORK_DIR=/work/sessions

WORKDIR /work/sessions
USER blender

EXPOSE 21849

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:21849/health || exit 1

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["python", "/app/server.py"]
