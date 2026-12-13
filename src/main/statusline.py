#!/usr/bin/env python3
"""Claude Code status line command for sessions Deckhand starts.

Claude Code runs this after each update and sends the session's state as JSON on stdin
(model, context window, plan usage limits). We hand that JSON to Deckhand through the file
named in $DECKHAND_STATUS_FILE, so Deckhand can show it in its side panel, and print a
short status line for the terminal. Standard library only.
"""
import json
import os
import sys


def main():
    raw = sys.stdin.read()
    try:
        data = json.loads(raw)
    except ValueError:
        data = {}
    out = os.environ.get('DECKHAND_STATUS_FILE')
    if out and data:
        tmp = out + '.tmp'
        try:
            with open(tmp, 'w') as f:
                f.write(raw)
            os.replace(tmp, out)
        except OSError:
            pass
    model = (data.get('model') or {}).get('display_name') or ''
    ctx = data.get('context_window') or {}
    used = ctx.get('used_percentage')
    parts = [p for p in [model, f'context {round(used)}%' if isinstance(used, (int, float)) else ''] if p]
    print(' · '.join(parts))


if __name__ == '__main__':
    main()
