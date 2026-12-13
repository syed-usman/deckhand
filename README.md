<p align="center"><img src="build/icon.png" width="112" alt="" /></p>

<h1 align="center">Deckhand</h1>

<p align="center"><b>Code with Claude on a Steam Deck. No keyboard.</b><br/>
Hold a trigger and say what you want. <a href="https://code.claude.com/docs">Claude Code</a> does it; you approve with <kbd>A</kbd>.<br/>
For anyone who owns a Deck and uses Claude Code.</p>

<!-- Demo GIF goes here (10–15 s: talk to the Deck, watch the code change). -->
<p align="center"><img src="docs/screenshots/permission.png" width="820" alt="Deckhand showing Claude asking to edit a file as a choice card: A yes, Y always, B no" /></p>

<p align="center"><a href="#install-on-a-steam-deck"><b>Install</b></a> · <a href="#controls">Controls</a> · <a href="#roadmap">Roadmap</a> · <a href="#how-this-was-built">How this was built</a></p>

> **Unofficial.** Deckhand is a community project. It is not made, endorsed or supported by Anthropic or Valve. “Claude” and “Claude Code” are trademarks of Anthropic; “Steam Deck” is a trademark of Valve.

## Why

The Deck's on-screen keyboard is no way to pair-program. Deckhand puts every Claude Code interaction on the controls you already have: push-to-talk for prompts, a prompt ring under your right thumb for the things you say all the time, face buttons for approvals, circular scrolling on the left trackpad, and the back grips for stop and review.

## Features

- **Real Claude Code underneath.** Deckhand runs the `claude` CLI you already use, in a real terminal (xterm.js, GPU-rendered). Every command, setting, plugin, MCP server and model works as it does on a desktop.
- **Looks like a code editor, not a game.** Zed's One Dark colours and fonts (Lilex, IBM Plex Sans), a status bar of button hints, and the terminal front and centre.
- **Push-to-talk prompts.** Hold <kbd>R2</kbd> or the <kbd>R4</kbd> back grip, speak, release. Speech is transcribed by Whisper **on the Deck itself**: audio never leaves the device.
- **Trackpads that do something.** Trace circles on the left pad to scroll (clockwise down, faster circles further). Rest your thumb on the right pad and a ring of eight prompts appears; slide and click to send.
- **Permission prompts as choice cards.** When Claude asks to edit or run something, its own options appear as a card: <kbd>A</kbd> yes, <kbd>Y</kbd> always, <kbd>B</kbd> no, or hold <kbd>R2</kbd> to say what to do instead. The controller rumbles, even for a background session.
- **Review changes with the controller.** <kbd>L5</kbd> opens every uncommitted file as a diff; the trackpad scrolls, <kbd>L1</kbd>/<kbd>R1</kbd> switch files, hold <kbd>R2</kbd> to ask Claude about the file you're looking at.
- **Pick up where you left off.** Home lists your recent Claude Code conversations, including ones from the terminal or the Claude desktop app, with their folder, branch and what you last said. Press A to continue one, or hold R2 to continue it with something new. Below them are your projects, for a new conversation in any of them.
- **Claude Code on the web.** Home → ↗ Claude Code on the web: paste a session's claude.ai/code link (R5) to open it on the Deck.
- **Side panel.** Beside the terminal, everything about the open tab: the project, whether Claude is working or needs you, Claude's to-do list as it works through it, other tabs waiting for you (with what Claude is asking), what's left of the context and your 5-hour and weekly limits as three rings, and git: GitHub-style badges for CI, the pull request and commits to push, plus the uncommitted files. The battery and clock sit at its foot (there's no title bar, so the terminal gets the space). CI and pull requests come from the GitHub CLI if it's installed, otherwise from GitHub's public API for public repositories. Toggle the panel on Home under More.
- **Looks right in Game Mode.** `python3 scripts/steam-art.py` gives Deckhand's Steam library entry its artwork (capsules, hero, logo, icon); the install script runs it too.
- **Screen stays on while you work.** Trackpad and button input read straight from the controller doesn't count as activity for the desktop, so Deckhand keeps the screen on (and the Deck awake) while you use it or Claude is working, and hands back to the system's own timers after 15 minutes with neither (`keepScreenOnMinutes`).
- **Restart and reopen.** Home → ⟳ restart quits and starts Deckhand again and reopens your tabs: Claude conversations continue where they were, shells reopen in their folder. When a new AppImage is put in place of the running one, Deckhand says so and the restart picks it up. In Game Mode it asks Steam to start Deckhand again, so it stays a Steam game.
- **Zed's themes.** One Dark, One Light, Ayu Dark / Mirage / Light and Gruvbox Dark / Light, plus a text size for the whole app (80–140%), both on Home under More, applied as you press and remembered.
- **Works with any Steam controller layout.** Deckhand reads the Deck's own controller directly (Linux hidraw), so the trackpads and all four back grips work whatever layout Steam uses (see [Troubleshooting](#troubleshooting) for the mouse pointer).
- **Hands-on tour.** On first launch, a tour lights up each control on Valve's Steam Deck art and waits for you to press it. Replay it from Home or the controls screen.
- **No typing, ever.** Start new projects by saying their name; answer Claude by voice; everything else is a button.
- **Made for 1280×800.** Fullscreen automatically when launched from Steam, in Desktop Mode or Game Mode.

| Home | Changes |
|---|---|
| ![Home: recent conversations and projects](docs/screenshots/home.png) | ![Changes: file list and diff](docs/screenshots/changes.png) |
| **Prompt ring** | **Voice** |
| ![Prompt ring on the right trackpad](docs/screenshots/ring.png) | ![Voice composer](docs/screenshots/voice.png) |
| **Controls** | **Tour** |
| ![Controls map](docs/screenshots/controls.png) | ![Interactive tour](docs/screenshots/tutorial.png) |

## Controls

| Control | In a session |
|---|---|
| <kbd>A</kbd> | Enter: confirm, pick the highlighted option |
| <kbd>B</kbd> | Esc: stop Claude, decline, back out |
| <kbd>X</kbd> | Open Claude Code's `/` command menu (navigate with the D-pad) |
| <kbd>Y</kbd> | Shift+Tab: cycle permission mode (normal / accept edits / plan) |
| D-pad, left stick | Arrow keys: menus, options, prompt history |
| Left trackpad | Draw circles to scroll (clockwise = down); click to jump to the latest output |
| Right trackpad | Rest your thumb: prompt ring. Slide to a prompt, click to send, lift to cancel |
| Right stick | Scroll |
| <kbd>R2</kbd> or <kbd>R4</kbd> (hold) | Push-to-talk, release to transcribe; then <kbd>A</kbd> sends |
| <kbd>L2</kbd> (hold) | Prompt ring, aimed with the left stick, release to send |
| <kbd>L4</kbd> | Stop Claude (Esc), or back out of any screen |
| <kbd>L5</kbd> | Changes: review uncommitted files as diffs |
| <kbd>R5</kbd> | Paste what you copied (a link, a sign-in code) |
| <kbd>L1</kbd> / <kbd>R1</kbd> | Previous / next session (tab). Close one with × on the tab, <kbd>X</kbd> on Home, or ⧉ + <kbd>B</kbd> |
| <kbd>L3</kbd> / <kbd>R3</kbd> | Tab (autocomplete) / jump to latest output |
| <kbd>☰</kbd> | Home: open sessions, recent conversations, projects |
| <kbd>⧉</kbd> | Controls map. Hold + ↑/↓ changes text size; hold + <kbd>B</kbd> closes the tab (press twice if it is still running) |
| <kbd>⧉</kbd> + right trackpad click | Mouse mode: the trackpads go back to Steam's mouse, so you can point, click (pad click or <kbd>R2</kbd>, <kbd>L2</kbd> right-clicks) and drag to select text, which is copied for <kbd>R5</kbd>. <kbd>B</kbd>, <kbd>L4</kbd> or the same chord leaves it; it also turns off after a minute unused |

When Claude asks for permission: D-pad chooses, <kbd>A</kbd> confirms, <kbd>Y</kbd> allows for the session, <kbd>B</kbd> declines.

A physical keyboard works as usual; F1–F7 stand in for ⧉, L2, R2, ☰, L1, R1 and L5.

### How the controller is read

Steam normally decides what an app sees from the controller: in Desktop Mode it turns the controls into keyboard and mouse, and even its gamepad layouts hide the trackpads and back grips. Deckhand instead reads the Deck's built-in controller from `/dev/hidraw*` (the same HID reports Steam reads; both get a copy) using a small helper, `src/main/deckpad.py`. Steam's keyboard and mouse copies of the controls are filtered out while that works. If it can't (another device, or `"directInput": false`), Deckhand falls back to the browser Gamepad API with Steam's **Gamepad with Mouse Trackpad** template. The status bar's `pad:` chip says which one is in use, and `~/.config/deckhand/diagnostics.log` records it.

## Install on a Steam Deck

1. Switch to **Desktop Mode** and open **Konsole**.
2. Install (or update) Deckhand for your user, no root needed:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/syed-usman/deckhand/main/scripts/install.sh | bash
   ```
   It downloads the latest AppImage from [Releases](https://github.com/syed-usman/deckhand/releases/latest) into `~/Applications` and adds a menu entry.
   Prefer Flatpak? Download `Deckhand-x.y.z-x86_64.flatpak` from Releases and run `flatpak install --user Deckhand-*.flatpak` instead.
3. **Add it to Steam:** Steam → Games → *Add a Non-Steam Game to My Library…* → tick **Deckhand**. Run the install command again afterwards to give it its Steam artwork.
4. **Controller layout:** nothing to set. Deckhand reads the controller directly, whatever layout Steam uses (see [Troubleshooting](#troubleshooting) if the right trackpad moves the pointer).
5. **First launch** starts the controls tour (about two minutes). It also downloads the speech model in the background.
6. **Claude Code:** if it isn't installed yet, Home shows **⤓ install Claude Code**. Press A, then A again in the shell it opens to run Claude Code's official installer, and run `claude` once to sign in. Deckhand notices it by itself.

Already have Claude Code inside a distrobox or toolbox? Point Deckhand at it (see Settings below).

**Updating:** run the install command again. Deckhand notices the new version, and Home → ⟳ restart starts it with your tabs reopened.

## Troubleshooting

- **The right trackpad moves the mouse pointer.** Deckhand reads the trackpad itself, but Steam's layout also turns it into a mouse (in Desktop Mode it always does). Start Deckhand from your Steam library, then on its page: controller icon → Edit Layout → Trackpads → Right Trackpad → Behavior: None. That layout applies only to Deckhand.
- **"Claude Code not found".** Use Home → ⤓ install Claude Code (step 6 above), or set `claudeCommand` if it lives in a distrobox.
- **The screen turns off.** Deckhand keeps it on while you use it or Claude is working, then hands back to the system after `keepScreenOnMinutes` (15). Desktop Mode's own timers are in System Settings → Power Management; Game Mode's are in Steam → Settings → Display and Power.
- **Something else.** `~/.config/deckhand/diagnostics.log` says how the controller is read; attach it to an [issue](https://github.com/syed-usman/deckhand/issues/new/choose).

## Settings

`~/.config/deckhand/config.json` is created on first launch (Home → **Settings file**). Restart Deckhand after editing.

```jsonc
{
  "claudeCommand": ["claude"],              // or ["distrobox", "enter", "dev", "--", "claude"]
  "claudeArgs": [],                         // extra CLI flags for every session
  "projectRoots": ["~/Projects", "~/code"], // folders listed on the Home screen
  "usagePanel": true, // side panel (project, context, limits, changes, recent actions); gives Deckhand's sessions a status line command
  "theme": "One Dark", // starting theme; changing it on Home is remembered over this
  "browser": ["flatpak", "run", "com.google.Chrome"], // links and sign-in; [] = system default
  "fullscreen": "auto",                     // true, false, or "auto" (when launched from Steam)
  "fontSize": 15,
  "directInput": true,                      // read the Deck's controller directly (trackpads, back grips)
  "circleScrollLines": 36,                  // lines per full circle on the left trackpad; negative flips it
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

## Roadmap

Planned, roughly in order. Ideas and votes welcome in [issues](https://github.com/syed-usman/deckhand/issues).

- A demo video
- Deckhand on Flathub
- Stop the right trackpad moving the mouse pointer without a Steam layout change
- Fuller Game Mode support

## How this was built

Deckhand was written almost entirely by Claude (Claude Code and the Claude desktop app), directed and tested by its author, largely on the Steam Deck it runs on. The design, decisions and testing are human; most of the code and docs are AI-generated. Bug reports and pull requests are reviewed by a person.

## Privacy

Deckhand has no telemetry and no servers. Voice is transcribed locally; only the speech model files are downloaded from Hugging Face, once. Everything you send to Claude goes through Claude Code, exactly as if you had typed it.

## License

[MIT](LICENSE)
