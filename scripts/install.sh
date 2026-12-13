#!/usr/bin/env bash
# Installs a Deckhand AppImage for the current user (no root, survives SteamOS updates):
#   ~/Applications/Deckhand.AppImage
#   ~/.local/share/applications/deckhand.desktop   (shows up in "Add a Non-Steam Game")
# Usage: scripts/install.sh [path/to/Deckhand-x.y.z-x86_64.AppImage]
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
APPIMAGE="${1:-}"
if [ -z "$APPIMAGE" ]; then
  APPIMAGE="$(ls -t "$HERE"/../dist/Deckhand-*.AppImage 2>/dev/null | head -1 || true)"
fi
if [ ! -f "$APPIMAGE" ]; then
  echo "No AppImage found. Download one from the Releases page, then run:"
  echo "  $0 ~/Downloads/Deckhand-<version>-x86_64.AppImage"
  exit 1
fi

APPS="$HOME/Applications"
DESKTOP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/512x512/apps"
mkdir -p "$APPS" "$DESKTOP_DIR" "$ICON_DIR"

install -m 755 "$APPIMAGE" "$APPS/Deckhand.AppImage"
if [ -f "$HERE/../build/icon.png" ]; then
  install -m 644 "$HERE/../build/icon.png" "$ICON_DIR/deckhand.png"
fi

cat > "$DESKTOP_DIR/deckhand.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Deckhand
Comment=Controller-first frontend for Claude Code
Exec="$APPS/Deckhand.AppImage" %U
Icon=$ICON_DIR/deckhand.png
Terminal=false
Categories=Development;
Keywords=claude;ai;code;terminal;steam deck;
StartupWMClass=Deckhand
EOF

for c in kbuildsycoca6 kbuildsycoca5; do command -v $c >/dev/null && { $c >/dev/null 2>&1 || true; break; }; done
command -v update-desktop-database >/dev/null && update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true

echo "Installed: $APPS/Deckhand.AppImage"
echo
# Steam library artwork, if Deckhand is already in Steam (harmless otherwise).
python3 "$(dirname "$0")/steam-art.py" "$(dirname "$0")/../build/steam" 2>/dev/null || true
# Steam library artwork, if Deckhand is already in Steam (harmless otherwise).
python3 "$(dirname "$0")/steam-art.py" "$(dirname "$0")/../build/steam" 2>/dev/null || true
echo "Next:"
echo "  1. Steam (Desktop Mode) > Games > Add a Non-Steam Game to My Library > tick Deckhand."
echo "  2. Need Claude Code? Open Deckhand > Shell, run: curl -fsSL https://claude.ai/install.sh | bash"
