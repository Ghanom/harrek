#!/usr/bin/env bash
# Installs the system libraries headless Chrome needs INTO THE PROJECT (no root required).
# Downloads Ubuntu .deb packages with apt-get into a temp dir and extracts them to .sysroot/.
# server/env.mjs puts .sysroot/usr/lib/x86_64-linux-gnu on LD_LIBRARY_PATH for Chrome renders.
# On a normal desktop with Chrome libs installed already, you can skip this script.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

APT_OPTS=(-o "Dir::State::lists=$WORK/lists" -o "Dir::Cache=$WORK/cache" -o "Dir::State::status=$WORK/status")
mkdir -p "$WORK/lists/partial" "$WORK/cache/archives/partial" "$WORK/status" "$WORK/debs" "$WORK/root"
cp /var/lib/dpkg/status "$WORK/status/status" 2>/dev/null || true

apt-get "${APT_OPTS[@]}" update >/dev/null
cd "$WORK/debs"
apt-get "${APT_OPTS[@]}" download \
  libnss3 libnspr4 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libxkbcommon0 \
  libatspi2.0-0t64 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 \
  libcairo2 libasound2t64 libglib2.0-0t64 libx11-6 libxcb1 libxext6 libdbus-1-3 libexpat1 \
  libxcb-render0 libxcb-shm0 libx11-xcb1 libxau6 libxdmcp6 libbsd0 libmd0 libffi8 \
  libpcre2-8-0 libselinux1 libmount1 libblkid1 libsystemd0 libcap2 libgcrypt20 libgpg-error0 \
  liblz4-1 liblzma5 libzstd1 libgraphite2-3 libharfbuzz0b libthai0 libdatrie1 libfribidi0 \
  libpng16-16t64 libpixman-1-0 libxrender1 libcairo-gobject2 libavahi-client3 libavahi-common3 \
  libgnutls30t64 libnettle8t64 libhogweed6t64 libgmp10 libidn2-0 libunistring5 libtasn1-6 \
  libp11-kit0 libwayland-server0 libwayland-client0 libfontconfig1 libfreetype6 libbrotli1 \
  libb2-1 libxml2 libicu74 libxshmfence1 libdrm-amdgpu1 libdrm-intel1 libpciaccess0 libnuma1 \
  libudev1 libcap-ng0 libapparmor1 libevent-2.1-7t64 libnghttp2-14 libkrb5-3 libk5crypto3 \
  libcom-err2 libkeyutils1 libldap2 libsasl2-2 libsasl2-modules-db libverto1t64 libkrb5support0 \
  libgssapi-krb5-2 libpsl5t64 libxi6 libxmu6 libxtst6 2>/dev/null || true

for f in *.deb; do dpkg-deb -x "$f" "$WORK/root"; done
rm -rf "$ROOT/.sysroot"
cp -r "$WORK/root" "$ROOT/.sysroot"
mkdir -p "$ROOT/.bin"
ln -sf "$ROOT/node_modules/ffmpeg-static/ffmpeg" "$ROOT/.bin/ffmpeg"
ln -sf "$ROOT/node_modules/ffprobe-static/bin/linux/x64/ffprobe" "$ROOT/.bin/ffprobe"
echo "Chrome libs extracted to $ROOT/.sysroot"
