#!/usr/bin/env bash
# Builds and installs Deckhand as a Flatpak. Default: from the release the manifest points to.
#   flatpak/build-local.sh          # the manifest as on Flathub
#   flatpak/build-local.sh --dist   # from this checkout's dist/ tarball (npm run dist first)
set -euo pipefail
cd "$(dirname "$0")"
# Built outside the repo: long paths break icon validation.
W="${DECKHAND_FLATPAK_DIR:-$HOME/.cache/deckhand-flatpak}"
mkdir -p "$W"
M="$W/io.github.syed_usman.Deckhand.yml"
cp io.github.syed_usman.Deckhand.yml "$M"
if [ "${1:-}" = "--dist" ]; then
  TAR="$(realpath "$(ls -t ../dist/Deckhand-*-x64.tar.gz | head -1)")"
  python3 - "$M" "$TAR" "$(realpath .)" "$(realpath ../build/icon.png)" <<'PY'
import re, sys
m, tar, here, icon = sys.argv[1:]
s = open(m).read()
s = re.sub(r'url: https://github.com/\S+\n\s+sha256: \S+', f'path: {tar}', s)
s = re.sub(r'url: https://raw.githubusercontent.com/\S+/flatpak/(\S+)\n\s+sha256: \S+', lambda x: f'path: {here}/{x.group(1)}', s)
s = re.sub(r'url: https://raw.githubusercontent.com/\S+/build/icon.png\n\s+sha256: \S+', f'path: {icon}', s)
open(m, 'w').write(s)
PY
fi
flatpak run org.flatpak.Builder --user --install --install-deps-from=flathub --force-clean \
  --state-dir="$W/state" "$W/build" "$M"
flatpak run --command=flatpak-builder-lint org.flatpak.Builder manifest io.github.syed_usman.Deckhand.yml || true
flatpak run --command=flatpak-builder-lint org.flatpak.Builder appstream io.github.syed_usman.Deckhand.metainfo.xml || true
