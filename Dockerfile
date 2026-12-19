# Harrek — production image for linux/arm64 (Oracle Cloud Always Free Ampere A1) and linux/amd64.
#
# Runtime pieces inside the image:
#   - Node 24 (base) + app dependencies (HyperFrames, Remotion, Express, sharp, GSAP)
#   - ffmpeg / ffprobe from Debian (libx264, libass for Arabic subtitles, loudnorm, xfade)
#   - Chromium from Debian, shared by HyperFrames and Remotion (no browser download at runtime)
#   - Python venv with edge-tts (Arabic voice-over) and auto-editor (optional silence trim)
#   - Arabic fonts from assets/fonts (Tajawal, Cairo, ...) via a fontconfig file written at startup
#
# Build:  docker build -t harrek .
# Run:    docker compose up -d --build   (see docker-compose.yml and deploy/oracle-cloud.md)

FROM node:24-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=production \
    PORT=3001 \
    FFMPEG_PATH=/usr/bin/ffmpeg \
    FFPROBE_PATH=/usr/bin/ffprobe \
    HARREK_BROWSER_PATH=/usr/bin/chromium \
    HYPERFRAMES_BROWSER_PATH=/usr/bin/chromium \
    HYPERFRAMES_CHROME_SANDBOX=0 \
    PATH="/opt/venv/bin:${PATH}" \
    PYTHONUNBUFFERED=1

# System tools. Chromium pulls its own shared libraries on both arm64 and amd64.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        ffmpeg \
        chromium \
        python3 \
        python3-venv \
        python3-pip \
    && rm -rf /var/lib/apt/lists/*

# Python venv: edge-tts is required; auto-editor is optional and skipped if no arm64 wheel exists.
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/venv/bin/pip install --no-cache-dir edge-tts \
    && ( /opt/venv/bin/pip install --no-cache-dir auto-editor \
         && ln -sf /opt/venv/bin/auto-editor /usr/local/bin/auto-editor \
         || echo "WARN: auto-editor not installed (optional feature)" ) \
    && python3 -c "import edge_tts; print('edge-tts ok')"

WORKDIR /app

# Dependencies first for layer caching. Install scripts are skipped on purpose:
# ffmpeg/ffprobe come from apt, and sharp/esbuild load their prebuilt arm64 packages.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund --ignore-scripts \
    && node -e "import('sharp').then(() => console.log('sharp ok'))"

# Application files only (.env, node_modules and data/ are excluded by .dockerignore).
COPY . .

# Sanity check at build time: browser, ffmpeg (with libass) and writable data folders.
RUN mkdir -p /app/data/jobs /app/data/references /app/remotion/public/fonts \
    && /usr/bin/chromium --version \
    && ffmpeg -hide_banner -version | head -1 \
    && ffmpeg -hide_banner -filters 2>/dev/null | grep -q " ass " \
    && ffprobe -version | head -1

EXPOSE 3001
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD node -e "const p=process.env.PORT||3001;fetch('http://127.0.0.1:'+p+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.mjs"]
