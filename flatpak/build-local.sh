#!/usr/bin/env bash
# Builds and installs Deckhand as a Flatpak from the local dist/ tarball (for testing before a release).
#   npm run dist && flatpak/build-local.sh
set -euo pipefail
cd "$(dirname "$0")"
TAR="$(ls -t ../dist/Deckhand-*-x64.tar.gz | head -1)"
# Built outside the repo: long paths break icon validation.
W="${DECKHAND_FLATPAK_DIR:-$HOME/.cache/deckhand-flatpak}"
mkdir -p "$W"
sed -e "s#url: https://github.com/.*#path: $(realpath "$TAR")#" -e '/sha256: SHA256_OF_RELEASE_TARBALL/d' \
  io.github.syed_usman.Deckhand.yml > "$W/io.github.syed_usman.Deckhand.yml"
cp deckhand.sh io.github.syed_usman.Deckhand.desktop io.github.syed_usman.Deckhand.metainfo.xml "$W/"
sed -i "s#path: ../build/icon.png#path: $(realpath ../build/icon.png)#" "$W/io.github.syed_usman.Deckhand.yml"
flatpak run org.flatpak.Builder --user --install --install-deps-from=flathub --force-clean \
  --state-dir="$W/state" "$W/build" "$W/io.github.syed_usman.Deckhand.yml"
flatpak run --command=flatpak-builder-lint org.flatpak.Builder appstream io.github.syed_usman.Deckhand.metainfo.xml || true
