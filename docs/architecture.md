# Architecture

```
┌──────────────────────── Electron window (renderer, sandboxed) ────────────────────────┐
│  gamepad.js   direct pad / Gamepad API / keyboard → button events, trackpads, echoes  │
│  app.js       sessions, home, changes, ring, composer, ask card, status heuristics     │
│  xterm.js     one GPU-rendered terminal per session                                    │
│  voice.js  →  voice-worker.js   Whisper via Transformers.js (WASM, multi-threaded)     │
└───────────────▲───────────────────────────────────────────────────────────────────────┘
                │ preload.js: a small, explicit IPC surface (window.deck)
┌───────────────┴──────────────── main process (main.js) ───────────────────────────────┐
│  config.js       ~/.config/deckhand/config.json, merged over defaults                 │
│  sessions        python3 pty_bridge.py <cols> <rows> claude …  (one per session)       │
│  controller      python3 deckpad.py: Deck HID reports from /dev/hidraw → deckpad.js     │
│  git.js          git status / diff / restore for Home and Changes (no shell)            │
│  threads.js      recent conversations from ~/.claude/projects; claude --resume <id>      │
│  app:// protocol serves the UI with cross-origin isolation (threads for Whisper)       │
└───────────────┬───────────────────────────────────────────────────────────────────────┘
                │ stdin / stdout = terminal bytes, fd 3 = "resize C R"
          ┌─────┴──────┐
          │  claude    │  the official Claude Code CLI, unmodified
          └────────────┘
```

## Design rules

1. **Claude Code is the engine; Deckhand is the controller.** Buttons send the bytes a keyboard would
   (Enter, Esc, arrows, Shift+Tab, `/`, bracketed paste). Anything Claude Code adds, such as models,
   commands, dialogs, plugins or settings, works without changes here.
2. **No model names, no API calls.** Deckhand never talks to Anthropic directly and stores no
   credentials. Authentication, model choice, billing and updates stay with Claude Code.
3. **Heuristics only decorate.** Status detection (working / asking / idle) reads the visible screen
   for “esc to interrupt” and for Claude Code's select prompt (a question, then numbered options with
   a `❯` cursor). The permission card mirrors those options and answers by moving Claude's own cursor
   with arrow keys and pressing Enter, exactly as a keyboard would. If Claude Code's layout changes,
   the worst case is that the card doesn't appear and the D-pad and A drive the prompt directly; fix
   `parseAsk()` in `src/renderer/js/app.js`.
4. **No native Node modules.** The PTY is a ~100-line standard-library Python script, so builds
   never need a compiler and the app runs on any SteamOS update.
5. **Everything local.** Speech-to-text runs on the device; no telemetry.

## Adding a control

Button events are named in `src/renderer/js/gamepad.js` (`BUTTONS`; the Deck's bit layout is in
`src/main/deckpad.js`). Behaviour lives in `terminalDown()` / `overlayDown()` in `app.js`, trackpad
gestures in `analog()`. Update `CALLOUTS` / `GRIPS` (controls map), the tour steps in `tutorial.js`
and the README controls table in the same change.

## Ideas for later

- Per-project quick prompts (`.deckhand.json` in a repo).
- Search recent conversations by voice.
- Trackpad haptics (needs HID feature reports, which Node can't send without a native module).
- Optional Claude Agent SDK backend for a fully custom, non-terminal UI, kept behind the same
  session interface so the controller layer doesn't change.
- Steam Input API integration for glyphs that match remapped buttons.
