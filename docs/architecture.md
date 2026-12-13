# Architecture

```
┌──────────────────────── Electron window (renderer, sandboxed) ────────────────────────┐
│  gamepad.js   Gamepad API + keyboard → button events (A, B, L2, UP…), repeat, rumble  │
│  app.js       sessions, overlays (home, wheel, composer, help), HUD, status heuristics │
│  xterm.js     one GPU-rendered terminal per session                                    │
│  voice.js  →  voice-worker.js   Whisper via Transformers.js (WASM, multi-threaded)     │
└───────────────▲───────────────────────────────────────────────────────────────────────┘
                │ preload.js: a small, explicit IPC surface (window.deck)
┌───────────────┴──────────────── main process (main.js) ───────────────────────────────┐
│  config.js       ~/.config/deckhand/config.json, merged over defaults                 │
│  sessions        python3 pty_bridge.py <cols> <rows> claude …  (one per session)       │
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
   for phrases like “esc to interrupt” and “Do you want…”. It changes hints, sounds and rumble, never
   what a button does. If Claude Code's wording changes, the worst case is a missing glow; fix the
   regular expressions at the top of `scan()` in `src/renderer/js/app.js`.
4. **No native Node modules.** The PTY is a ~100-line standard-library Python script, so builds
   never need a compiler and the app runs on any SteamOS update.
5. **Everything local.** Speech-to-text runs on the device; no telemetry.

## Adding a control

Button events are named in `src/renderer/js/gamepad.js` (`BUTTONS`). Behaviour lives in
`terminalDown()` / `overlayDown()` in `app.js`. Update the `HELP` table and the README controls
table in the same change.

## Ideas for later

- Per-project quick prompts (`.deckhand.json` in a repo).
- A diff viewer panel driven by `git diff`, scrolled with the right stick.
- Optional Claude Agent SDK backend for a fully custom, non-terminal UI, kept behind the same
  session interface so the controller layer doesn't change.
- Steam Input API integration for glyphs that match remapped buttons.
