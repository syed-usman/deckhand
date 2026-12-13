#!/bin/sh
# Deckhand inside Flatpak: Electron runs through zypak (Chromium's sandbox inside Flatpak's).
exec zypak-wrapper /app/deckhand/deckhand "$@"
