#!/usr/bin/env bash
# Installs Deckhand for the current user (no root, survives SteamOS updates):
#   ~/Applications/Deckhand.AppImage
#   ~/.local/share/applications/deckhand.desktop   (shows up in "Add a Non-Steam Game")
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/syed-usman/deckhand/main/scripts/install.sh | bash
#   scripts/install.sh [path/to/Deckhand-x.y.z-x86_64.AppImage]
# With no AppImage given (and none built in ./dist), the latest release is downloaded.
# Running it again updates Deckhand; Home → ⟳ restart then starts the new version.
set -euo pipefail

REPO="syed-usman/deckhand"
RAW="https://raw.githubusercontent.com/$REPO/main"
HERE=""
[ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ] && HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

APPIMAGE="${1:-}"
if [ -z "$APPIMAGE" ] && [ -n "$HERE" ]; then
  APPIMAGE="$(ls -t "$HERE"/../dist/Deckhand-*.AppImage 2>/dev/null | head -1 || true)"
fi
if [ -z "$APPIMAGE" ]; then
  echo "Finding the latest Deckhand release…"
  URL="$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" | grep -o '"browser_download_url": *"[^"]*x86_64\.AppImage"' | head -1 | sed 's/.*"\(https[^"]*\)"/\1/')"
  if [ -z "$URL" ]; then echo "Couldn't find a release to download. See https://github.com/$REPO/releases"; exit 1; fi
  echo "Downloading $(basename "$URL")…"
  curl -fL --progress-bar -o "$WORK/Deckhand.AppImage" "$URL"
  APPIMAGE="$WORK/Deckhand.AppImage"
fi
if [ ! -f "$APPIMAGE" ]; then
  echo "No AppImage at $APPIMAGE"
  exit 1
fi

# Icon and Steam artwork: from this checkout, or fetched.
ART="$WORK/art"
mkdir -p "$ART/steam"
if [ -n "$HERE" ] && [ -f "$HERE/../build/icon.png" ]; then
  cp "$HERE/../build/icon.png" "$ART/icon.png"
  cp "$HERE"/../build/steam/*.png "$ART/steam/" 2>/dev/null || true
  cp "$HERE/steam-art.py" "$ART/steam-art.py" 2>/dev/null || true
else
  curl -fsSL -o "$ART/icon.png" "$RAW/build/icon.png" || true
  for f in portrait wide hero logo icon; do curl -fsSL -o "$ART/steam/$f.png" "$RAW/build/steam/$f.png" || true; done
  curl -fsSL -o "$ART/steam-art.py" "$RAW/scripts/steam-art.py" || true
fi

APPS="$HOME/Applications"
DESKTOP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/512x512/apps"
mkdir -p "$APPS" "$DESKTOP_DIR" "$ICON_DIR"

# Put the new file in place in one step, so a running Deckhand keeps working until it restarts.
install -m 755 "$APPIMAGE" "$APPS/.Deckhand.AppImage.new"
mv -f "$APPS/.Deckhand.AppImage.new" "$APPS/Deckhand.AppImage"
[ -s "$ART/icon.png" ] && install -m 644 "$ART/icon.png" "$ICON_DIR/deckhand.png"

cat > "$DESKTOP_DIR/deckhand.desktop" <<DESKTOP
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
DESKTOP

for c in kbuildsycoca6 kbuildsycoca5; do command -v $c >/dev/null && { $c >/dev/null 2>&1 || true; break; }; done
command -v update-desktop-database >/dev/null && update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true

echo "Installed: $APPS/Deckhand.AppImage"
echo
# Steam library artwork, if Deckhand is already in Steam (harmless otherwise).
[ -s "$ART/steam-art.py" ] && python3 "$ART/steam-art.py" "$ART/steam" 2>/dev/null || true
echo "Next:"
echo "  1. Steam (Desktop Mode) > Games > Add a Non-Steam Game to My Library > tick Deckhand."
echo "     Then run this again to give it its Steam artwork."
if command -v claude >/dev/null || [ -x "$HOME/.local/bin/claude" ]; then
  echo "  2. Claude Code is installed. Open Deckhand and pick a project."
else
  echo "  2. Claude Code isn't installed yet: open Deckhand > Home > install Claude Code, and press A."
fi
