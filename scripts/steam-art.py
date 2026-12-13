#!/usr/bin/env python3
"""Give Deckhand's Steam library entry (a non-Steam shortcut) its artwork.

Finds the shortcut whose name or target is Deckhand in each Steam user's shortcuts.vdf and
copies build/steam/*.png into that user's grid folder under the shortcut's app id:
  <id>p.png (portrait capsule), <id>.png (wide capsule), <id>_hero.png, <id>_logo.png, <id>_icon.png
Steam reads these on its next start (or when the library refreshes). Only adds files to the
grid folder; shortcuts.vdf is read, never written. Standard library only.

  python3 scripts/steam-art.py [path/to/art-folder]
"""
import glob
import os
import shutil
import struct
import sys

ART = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'steam')
STEAM_ROOTS = ['~/.local/share/Steam', '~/.steam/steam', '~/.var/app/com.valvesoftware.Steam/.local/share/Steam']
NAMES = {'p.png': 'portrait.png', '.png': 'wide.png', '_hero.png': 'hero.png', '_logo.png': 'logo.png', '_icon.png': 'icon.png'}


def parse(buf, i=0):
    """Binary KeyValues: returns (dict, next index). 0x00 map, 0x01 string, 0x02 int32, 0x08 end."""
    out = {}
    while i < len(buf):
        t = buf[i]
        i += 1
        if t == 0x08:
            return out, i
        end = buf.index(b'\0', i)
        key = buf[i:end].decode('utf-8', 'replace')
        i = end + 1
        if t == 0x00:
            out[key], i = parse(buf, i)
        elif t == 0x01:
            end = buf.index(b'\0', i)
            out[key] = buf[i:end].decode('utf-8', 'replace')
            i = end + 1
        elif t == 0x02:
            out[key] = struct.unpack('<I', buf[i:i + 4])[0]
            i += 4
        elif t == 0x07:
            out[key] = struct.unpack('<Q', buf[i:i + 8])[0]
            i += 8
        else:
            raise ValueError(f'unknown type {t:#x} at {i}')
    return out, i


def main():
    found = 0
    for root in STEAM_ROOTS:
        for vdf in glob.glob(os.path.join(os.path.expanduser(root), 'userdata', '*', 'config', 'shortcuts.vdf')):
            data, _ = parse(open(vdf, 'rb').read())
            for sc in (data.get('shortcuts') or {}).values():
                name = sc.get('AppName') or sc.get('appname') or ''
                exe = sc.get('Exe') or sc.get('exe') or ''
                if 'deckhand' not in (name + exe).lower():
                    continue
                appid = sc.get('appid')
                if not appid:
                    print(f'{vdf}: "{name}" has no app id yet; start Steam once and rerun')
                    continue
                grid = os.path.join(os.path.dirname(vdf), 'grid')
                os.makedirs(grid, exist_ok=True)
                for suffix, src in NAMES.items():
                    shutil.copyfile(os.path.join(ART, src), os.path.join(grid, f'{appid}{suffix}'))
                print(f'artwork set for "{name}" (app id {appid}) in {grid}')
                found += 1
    if not found:
        print('No Deckhand entry in Steam. Add it first: Steam (Desktop Mode) > Games > Add a Non-Steam Game.')
        sys.exit(1)


if __name__ == '__main__':
    main()
