<p align="center"><img src="build/icon.png" width="112" alt="" /></p>

<h1 align="center">Deckhand</h1>

<p align="center"><b>Claude Code for the Steam Deck, played with a controller.</b><br/>
A controller-first, full-screen frontend for <a href="https://code.claude.com/docs">Claude Code</a> on the Steam Deck.<br/>
Talk instead of type. Approve with <kbd>A</kbd>. Scroll with the stick.</p>

<p align="center"><img src="docs/screenshots/permission.png" width="820" alt="Deckhand showing Claude asking to edit a file, with A to confirm and B to deny" /></p>

> **Unofficial.** Deckhand is a community project. It is not made, endorsed or supported by Anthropic or Valve. “Claude” and “Claude Code” are trademarks of Anthropic; “Steam Deck” is a trademark of Valve.

## Why

The Deck's on-screen keyboard is no way to pair-program. Deckhand puts every Claude Code interaction on the controls you already have: push-to-talk for prompts, a quick-prompt wheel for the things you say all the time, face buttons for approvals, sticks for scrolling and menus, and Steam's touchpad mouse for everything else.

## Features

- **Real Claude Code underneath.** Deckhand runs the `claude` CLI you already use, in a real terminal (xterm.js, GPU-rendered). Every command, setting, plugin, MCP server and model works as it does on a desktop.
- **Push-to-talk prompts.** Hold <kbd>R2</kbd>, speak, release. Speech is transcribed by Whisper **on the Deck itself**: audio never leaves the device.
- **Quick-prompt wheel.** Hold <kbd>L2</kbd>, flick the left stick, release. Eight prompts you choose (“Run the tests…”, “Commit…”, “Continue.”).
- **Knows when Claude needs you.** The panel lights up, a banner shows <kbd>A</kbd> Confirm / <kbd>B</kbd> Deny, and the controller rumbles. Finishing a task plays a chime, even in a background session.
- **Hands-on tutorial.** On first launch, an interactive tour lights up each control on a Steam Deck diagram and waits for you to press it, try push-to-talk and spin the wheel. Replay it from Home or the controls screen (<kbd>Y</kbd>).
- **No typing, ever.** Start new projects by saying their name; answer Claude by voice; everything else is a button.
- **Several sessions, one per project.** <kbd>L1</kbd>/<kbd>R1</kbd> to switch, <kbd>START</kbd> for the project picker.
- **Made for 1280×800**, crisp at any size. Fullscreen automatically when launched from Steam, in Desktop Mode or Game Mode.

| Tutorial | Projects |
|---|---|
| ![Interactive controls tutorial](docs/screenshots/tutorial.png) | ![Project picker](docs/screenshots/home.png) |
| **Quick-prompt wheel** | **Voice** |
| ![Quick-prompt wheel](docs/screenshots/wheel.png) | ![Voice composer](docs/screenshots/voice.png) |

## Controls

| Button | In a session |
|---|---|
| <kbd>A</kbd> | Enter: confirm, pick the highlighted option |
| <kbd>B</kbd> | Esc: stop Claude, deny, back out |
| <kbd>X</kbd> | Open Claude Code's `/` command menu (navigate with the D-pad) |
| <kbd>Y</kbd> | Shift+Tab: cycle permission mode (normal / auto-accept / plan) |
| D-pad, left stick | Arrow keys: menus, options, prompt history |
| Right stick | Scroll the conversation |
| <kbd>R2</kbd> (hold) | Push-to-talk, release to transcribe; then <kbd>A</kbd> sends |
| <kbd>L2</kbd> (hold) | Quick-prompt wheel, aim with the left stick, release to send |
| <kbd>L1</kbd> / <kbd>R1</kbd> | Previous / next session |
| <kbd>L3</kbd> / <kbd>R3</kbd> | Tab (autocomplete) / jump to latest output |
| <kbd>START</kbd> | Home: projects and sessions |
| <kbd>SELECT</kbd> | Controls overlay. Hold + ↑/↓ changes text size |
| Right touchpad | Mouse (with Steam's “Gamepad with Mouse Trackpad” template) |

A physical keyboard works as usual; F1–F6 stand in for SELECT, L2, R2, START, L1 and R1.

## Install on a Steam Deck

1. Switch to **Desktop Mode**.
2. Download the latest `Deckhand-x.y.z-x86_64.AppImage` from **Releases**.
3. Install it for your user (puts it in `~/Applications` and adds a menu entry):
   ```bash
   bash scripts/install.sh ~/Downloads/Deckhand-*.AppImage
   ```
   Or just mark the AppImage executable and double-click it.
4. **Add it to Steam:** Steam → Games → *Add a Non-Steam Game to My Library…* → tick **Deckhand**.
5. **Controller layout:** in Steam, open Deckhand's controller settings and pick the **Gamepad with Mouse Trackpad** template. Optional: set the left trackpad to *Scroll Wheel*, and bind a back grip to <kbd>R2</kbd> for push-to-talk.
6. **First launch** starts the controls tutorial (about two minutes). It also downloads the speech model in the background.
7. **Claude Code:** if it isn't installed yet, open Deckhand → **Shell** and run
   ```bash
   curl -fsSL https://claude.ai/install.sh | bash
   ```
   then start `claude` once to sign in. After that, pick a project and play.

Already have Claude Code inside a distrobox or toolbox? Point Deckhand at it (see Settings below).

## Settings

`~/.config/deckhand/config.json` is created on first launch (Home → **Settings file**). Restart Deckhand after editing.

```jsonc
{
  "claudeCommand": ["claude"],              // or ["distrobox", "enter", "dev", "--", "claude"]
  "claudeArgs": [],                         // extra CLI flags for every session
  "projectRoots": ["~/Projects", "~/code"], // folders listed on the Home screen
  "fullscreen": "auto",                     // true, false, or "auto" (when launched from Steam)
  "fontSize": 15,
  "rumble": true,
  "sounds": true,
  "voice": { "enabled": true, "model": "Xenova/whisper-base.en", "autoSend": false },
  "quickPrompts": [{ "label": "Run tests", "text": "Run the tests and fix anything that fails." }]
}
```

Voice models: `Xenova/whisper-tiny.en` (fastest), `Xenova/whisper-base.en` (default, about 2 s per prompt on a Deck-class CPU), `Xenova/whisper-small.en` (noticeably more accurate, a few seconds slower: worth it if voice is how you do everything). Multilingual models without `.en` take a `language`. The model downloads once on first use (about 80 MB for base) and is cached.

**Tip:** set Claude Code's notification channel to the terminal bell (in `/config`) and Deckhand will chime and rumble whenever Claude wants you, even in a background session.

## Built to keep up with Claude

Deckhand deliberately **does not re-implement Claude Code**. It runs the official CLI in a pseudo-terminal and maps the controller onto the keys Claude Code already understands. So:

- **New models just appear.** Pick them with Claude Code's own `/model` (press <kbd>X</kbd>, choose `/model`). Deckhand doesn't name any model.
- **New commands, settings, plugins and MCP servers** work the day Claude Code ships them. <kbd>X</kbd> opens Claude Code's own command menu, so nothing needs a Deckhand update.
- **Updating is Claude Code's job** (`claude update`, or its auto-updater). Deckhand only needs updates for controller and UI improvements.

Details in [docs/architecture.md](docs/architecture.md).

## Development

Linux, Node 20+ and Python 3 are all you need.

```bash
npm install          # also copies UI assets into vendor/
npm start            # run the app
npm run preview      # UI-only preview in any browser, with a fake session (no Claude needed)
npm run check        # syntax checks
npm run dist         # build dist/Deckhand-x.y.z-x86_64.AppImage
```

`npx electron . --selftest --no-sandbox` opens a shell session headlessly, checks the terminal, PTY sizing and voice worker, and writes a report and a screenshot. `npx electron scripts/screenshots.cjs` (with `npm run preview` running) regenerates the README screenshots.

Pushing a `v*` tag builds the AppImage and publishes a GitHub release (see `.github/workflows/release.yml`).

## Privacy

Deckhand has no telemetry and no servers. Voice is transcribed locally; only the speech model files are downloaded from Hugging Face, once. Everything you send to Claude goes through Claude Code, exactly as if you had typed it.

## License

[MIT](LICENSE)
