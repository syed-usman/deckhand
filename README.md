<p align="center"><img src="docs/art/banner.png" alt="Deckhand: code with Claude on a Steam Deck. No keyboard." /></p>

<p align="center">
  <a href="https://github.com/syed-usman/deckhand/releases/latest"><img src="https://img.shields.io/github/v/release/syed-usman/deckhand?style=flat-square&color=d97757&label=release" alt="Latest release" /></a>
  <a href="https://github.com/syed-usman/deckhand/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/syed-usman/deckhand/release.yml?branch=main&style=flat-square&label=build" alt="Build status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/syed-usman/deckhand?style=flat-square&color=a1c181" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Steam%20Deck-SteamOS%203-1a9fff?style=flat-square&logo=steamdeck&logoColor=white" alt="Steam Deck, SteamOS 3" />
  <a href="https://buymeacoffee.com/syedusman"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-ffdd00?style=flat-square&logo=buymeacoffee&logoColor=black" alt="Buy me a coffee" /></a>
</p>

<p align="center">
  <b>Hold a trigger and say what you want.</b> <a href="https://code.claude.com/docs">Claude Code</a> does it; you approve with <kbd>A</kbd>.<br/>
  A controller- and voice-first home for Claude Code on the Steam Deck, in Desktop Mode or Game Mode.
</p>

<p align="center">
  <a href="https://syed-usman.github.io/deckhand/"><b>Website</b></a> ·
  <a href="#install"><b>Install</b></a> ·
  <a href="#features">Features</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#author">Author</a>
</p>

<!-- Demo GIF goes here (10–15 s: talk to the Deck, watch the code change). -->

## Why

A Steam Deck is a capable Linux PC you can hold, but its on-screen keyboard is no way to pair-program. Deckhand puts every Claude Code interaction on the controls the Deck already has: push-to-talk for prompts, a ring of prompts on L2, face buttons for approvals, circular scrolling on the left trackpad, a mouse cursor on the right one and the back grips for stop and review. Underneath runs the real `claude` CLI, unmodified.

<table>
<tr>
<td width="33%" valign="top"><h3>🎙️ Talk</h3>Hold <kbd>R2</kbd>, speak, release. Whisper transcribes <b>on the Deck itself</b>; your voice never leaves the device.</td>
<td width="33%" valign="top"><h3>✅ Approve</h3>Claude's permission prompts become a choice card: <kbd>A</kbd> yes, <kbd>Y</kbd> always, <kbd>B</kbd> no. The controller rumbles when Claude needs you.</td>
<td width="33%" valign="top"><h3>👀 Keep track</h3>A side panel shows Claude's plan and latest steps, commands running in the background, what's left of your limits, and git with CI and pull request badges.</td>
</tr>
</table>

## Features

| Permission card | Side panel and prompt ring |
|---|---|
| ![Claude asking to edit a file, shown as a choice card](docs/screenshots/permission.png) | ![The prompt ring, beside the side panel](docs/screenshots/ring.png) |
| **Home** | **Review changes** |
| ![Home: recent conversations and projects](docs/screenshots/home.png) | ![Changes: file list and diff](docs/screenshots/changes.png) |
| **Voice** | **Hands-on tour** |
| ![The voice box while listening](docs/screenshots/voice.png) | ![The interactive controls tour](docs/screenshots/tutorial.png) |

**Talk and steer**
- **Push-to-talk prompts.** Hold <kbd>R2</kbd> or the <kbd>R4</kbd> back grip, speak, release. On-device Whisper (Transformers.js); the model downloads once and is cached.
- **Prompt ring.** Hold <kbd>L2</kbd> and eight prompts appear around a ring (run tests, review, commit, explain…); tilt the left stick to one and release to send. Make them your own in Settings.
- **Permission cards.** Claude Code's own options, mirrored as a card you answer with the face buttons, or hold <kbd>R2</kbd> to say what to do instead.
- **Trackpads that do something.** Trace circles on the left pad to scroll (faster circles scroll further). All four back grips are used.

**Stay on top of the work**
- **Side panel.** Whether Claude is working or needs you, Claude's to-do list as it works through it, other tabs waiting for you with what Claude is asking, what's left of the context and your 5-hour and weekly limits as rings, and git: GitHub-style badges for CI, the pull request and commits to push, plus the uncommitted files. Below them, commands running in the background and Claude's latest steps, each with a live clock or how long ago.
- **Review with the controller.** <kbd>L5</kbd> opens every uncommitted file as a diff; hold <kbd>R2</kbd> to ask Claude about the one you're looking at.
- **Pick up where you left off.** Home lists recent Claude Code conversations, including ones started in a terminal or the Claude desktop app, with folder, branch and what you last said. <kbd>⧉</kbd> + <kbd>B</kbd> twice deletes one (it goes to the trash).
- **Continue from another device.** Home → ☁ from another device lists your Claude Code cloud sessions, including ones your laptop or phone shares with Remote Control, and opens the one you pick on the Deck.
- **Copy and paste.** <kbd>⧉</kbd> + <kbd>R5</kbd> copies the selected text or Claude's last reply; <kbd>R5</kbd> pastes.
- **Work and personal, kept apart.** Profiles give each side its own Claude account, project folders, browser and git identity. A project in `~/Work` always opens with the work account, links from work tabs open in your work Chrome profile (already signed in to GitLab and the rest), and every tab shows which profile it belongs to. See [Profiles](#profiles).
- **Tabs.** Several Claude sessions and shells side by side; <kbd>L1</kbd>/<kbd>R1</kbd> switch, and background tabs chime when Claude finishes or asks. Home → ⚙ settings → ♪ sounds turns the sounds off, or keeps only the chimes.

**Made for the Deck**
- **Desktop Mode and Game Mode.** Fullscreen when launched from Steam, with its own Steam library artwork. Steam's on-screen keyboard stays out of the way.
- **Works with any controller layout.** Deckhand reads the Deck's controller directly (Linux hidraw), so trackpads and back grips work whatever layout Steam uses.
- **Screen stays on** while you use it or Claude is working, and hands back to the system's own timers after 15 idle minutes.
- **Restart and reopen.** Home → ⟳ restart brings Deckhand back with your tabs and conversations, also after an update.
- **Looks like a code editor, not a game.** Zed's One Dark and other Zed themes (plus a warm one in Claude's colours), Lilex and IBM Plex Sans, a status bar of button hints, four sizes from Medium to Huge, each laid out for the Deck's screen.

## Install

On the Deck, switch to **Desktop Mode**, open **Konsole** and run:

```bash
curl -fsSL https://raw.githubusercontent.com/syed-usman/deckhand/main/scripts/install.sh | bash
```

That downloads the latest AppImage from [Releases](https://github.com/syed-usman/deckhand/releases/latest) into `~/Applications` and adds a menu entry. No root needed. Then:

1. **Add it to Steam:** Steam → Games → *Add a Non-Steam Game to My Library…* → tick **Deckhand**. Run the install command again afterwards to give it its Steam artwork.
2. **First launch** starts a two-minute controls tour and downloads the speech model in the background.
3. **No Claude Code yet?** Home shows **⤓ install Claude Code**: press <kbd>A</kbd> twice to run Claude Code's official installer, then run `claude` once to sign in.

**Updating:** run the install command again, then Home → ⟳ restart.
Prefer Flatpak? Some releases also carry a `.flatpak`: `flatpak install --user Deckhand-*.flatpak`.
Claude Code inside a distrobox or toolbox? Point `claudeCommand` at it (see [Settings](#settings)).

## Controls

| Control | In a session |
|---|---|
| <kbd>A</kbd> | Enter: confirm, pick the highlighted option |
| <kbd>B</kbd> | Esc: stop Claude, decline, back out |
| <kbd>X</kbd> | Open Claude Code's `/` command menu (navigate with the D-pad) |
| <kbd>Y</kbd> | Shift+Tab: cycle permission mode (normal / accept edits / plan) |
| D-pad, left stick | Arrow keys: menus, options, prompt history |
| Left trackpad | Draw circles to scroll (clockwise = down), also through a long transcript in the voice box; click to jump to the latest output |
| Right trackpad | Mouse cursor: point, click the pad to click, drag over the terminal to select text (copied for <kbd>R5</kbd>) |
| Right stick | Scroll |
| <kbd>R2</kbd> or <kbd>R4</kbd> (hold) | Push-to-talk, release to transcribe; then <kbd>A</kbd> sends |
| <kbd>L2</kbd> (hold) | Prompt ring, aimed with the left stick, release to send |
| <kbd>L4</kbd> | Stop Claude (Esc), or back out of any screen |
| <kbd>L5</kbd> | Changes: review uncommitted files as diffs |
| <kbd>R5</kbd> | Paste what you copied (a link, a sign-in code) |
| <kbd>⧉</kbd> + <kbd>R5</kbd> | Copy: the selected text, or else Claude's last reply |
| <kbd>⧉</kbd> + <kbd>A</kbd> | Run the command Claude is waiting on in the background (Claude Code's Ctrl+B). A highlighted chip in the bottom bar shows when you can; you can also click it, or the words “ctrl+b to run in background”, with the right trackpad |
| <kbd>L1</kbd> / <kbd>R1</kbd> | Previous / next session (tab). Close one with × on the tab, <kbd>X</kbd> on Home, or ⧉ + <kbd>B</kbd> |
| <kbd>L3</kbd> / <kbd>R3</kbd> | Tab (autocomplete) / jump to latest output |
| <kbd>☰</kbd> | Home: open sessions, recent conversations, projects |
| <kbd>⧉</kbd> | Controls map. Hold + ↑/↓ changes text size; hold + <kbd>B</kbd> closes the tab (press twice if it is still running) |

When Claude asks for permission: D-pad chooses, <kbd>A</kbd> confirms, <kbd>Y</kbd> allows for the session, <kbd>B</kbd> declines.

A physical keyboard works as usual; F1–F7 stand in for ⧉, L2, R2, ☰, L1, R1 and L5.

<details>
<summary><b>How the controller is read</b></summary>

Steam normally decides what an app sees from the controller: in Desktop Mode it turns the controls into keyboard and mouse, and even its gamepad layouts hide the trackpads and back grips. Deckhand instead reads the Deck's built-in controller from `/dev/hidraw*` (the same HID reports Steam reads; both get a copy) using a small helper, `src/main/deckpad.py`. Steam's keyboard and mouse copies of the controls are filtered out while that works. If it can't (another device, or `"directInput": false`), Deckhand falls back to the browser Gamepad API with Steam's **Gamepad with Mouse Trackpad** template. The status bar's `pad:` chip says which one is in use, and `~/.config/deckhand/diagnostics.log` records it.
</details>

## How it works

Deckhand deliberately **does not re-implement Claude Code**. It runs the official CLI in a pseudo-terminal and maps the controller onto the keys Claude Code already understands.

```mermaid
flowchart LR
  pad["Deck controller<br/>(hidraw)"] --> ui
  mic["Microphone"] --> whisper["Whisper<br/>on the Deck"] --> ui
  ui["Deckhand<br/>Electron + xterm.js"] -- "keys and text" --> pty["PTY"] --> claude["claude CLI<br/>unmodified"]
  claude -- "screen and status line" --> ui
```

- **New models, commands, plugins and MCP servers work the day Claude Code ships them.** <kbd>X</kbd> opens Claude Code's own `/` menu; Deckhand names no model.
- **No native Node modules.** The PTY bridge and the controller reader are small standard-library Python scripts, so the app keeps working across SteamOS updates.
- **Nothing to sign in to.** Authentication, billing and updates stay with Claude Code; Deckhand stores no credentials and has no telemetry.

More in [docs/architecture.md](docs/architecture.md).

## Settings

`~/.config/deckhand/config.json` is created on first launch (Home → ⚙ settings → **settings file**). Restart Deckhand after editing.

<details>
<summary><b>All settings</b></summary>

```jsonc
{
  "claudeCommand": ["claude"],              // or ["distrobox", "enter", "dev", "--", "claude"]
  "claudeArgs": [],                         // extra CLI flags for every session
  "projectRoots": ["~/Projects", "~/code"], // folders listed on the Home screen
  "usagePanel": true, // side panel (plan, limits, git); gives Deckhand's sessions a status line command
  "theme": "One Dark", // starting theme; changing it on Home is remembered over this
  "browser": ["flatpak", "run", "com.google.Chrome"], // links and sign-in; [] = system default
  "fullscreen": "auto",                     // true, false, or "auto" (when launched from Steam)
  "fontSize": 15,
  "directInput": true,                      // read the Deck's controller directly (trackpads, back grips)
  "circleScrollLines": 36,                  // lines per full circle on the left trackpad; negative flips it
  "rumble": true,
  "sounds": true,                           // false starts silent; Home → ⚙ settings → ♪ sounds also offers "chimes only"
  "voice": { "enabled": true, "model": "Xenova/whisper-base.en", "autoSend": false },
  "quickPrompts": [{ "label": "Run tests", "text": "Run the tests and fix anything that fails." }]
}
```

Voice models: `Xenova/whisper-tiny.en` (fastest), `Xenova/whisper-base.en` (default, about 2 s per prompt on a Deck-class CPU), `Xenova/whisper-small.en` (noticeably more accurate, a few seconds slower: worth it if voice is how you do everything). Multilingual models without `.en` take a `language`. The model downloads once on first use (about 80 MB for base) and is cached.

**Tip:** set Claude Code's notification channel to the terminal bell (in `/config`) and Deckhand will chime and rumble whenever Claude wants you, even in a background session.
</details>

### Profiles

Use Deckhand for work and for your own projects without the two mixing. Each profile has:

- **its own Claude account:** a separate Claude Code folder (`CLAUDE_CONFIG_DIR`), so sign-in, settings, memory and conversation history stay apart;
- **its own project folders:** a project inside them always opens with that profile, whichever profile Home is showing, so a work repository can't end up in your personal account by mistake;
- **its own browser:** links you click, Claude Code's sign-in page, and pages that `gh`, `glab` or `xdg-open` open from inside the session all go to that profile's browser, typically one of your Chrome profiles, already signed in;
- **its own git identity**, if you give it one.

To set one up: in Chrome, add a **Work** profile and sign in to your work accounts there. Then in Deckhand, Home → ⚙ settings → **+ add a work profile**. That creates `~/Work` and a Work profile using `~/.claude-work`. Pick **Work: links open in** → your Chrome work profile. Clone work repositories into `~/Work`; the first conversation there asks you to sign in to Claude with your work account, and the sign-in page opens in the work browser.

Home shows one profile at a time: switch at the top of Home. Open tabs of every profile stay open, each with its profile's colour along the top and a name tag, and the side panel names the profile and shows that account's limits.

In the settings file:

```jsonc
"profiles": [
  { "name": "Personal" },  // the first is the default: the top-level projectRoots and browser, ~/.claude
  { "name": "Work",
    "claudeDir": "~/.claude-work",
    "projectRoots": ["~/Work"],
    "browser": ["flatpak", "run", "com.google.Chrome", "--profile-directory=Profile 1"],
    "git": { "name": "Your Name", "email": "you@company.com" },
    "env": { "GLAB_CONFIG_DIR": "~/.config/glab-work" },  // anything else the profile needs
    "color": "#c678dd" }
]
```

Claude in Chrome (letting Claude drive the browser) connects to one Chrome profile at a time, so install its extension only in the profile you want Claude to use. Check that your employer allows work code and your work Claude account on your own device.

## Troubleshooting

<details>
<summary><b>The right trackpad doesn't move the cursor</b></summary>

The cursor comes from Steam's controller layout, which in Desktop Mode always makes the right trackpad a mouse. In Game Mode, open Deckhand's page in your library: controller icon → Edit Layout → Trackpads → Right Trackpad → Behavior: **Mouse** (if you set it to None for an older Deckhand, set it back).
</details>

<details>
<summary><b>"Claude Code not found"</b></summary>

Use Home → ⤓ install Claude Code, or set `claudeCommand` if Claude Code lives in a distrobox.
</details>

<details>
<summary><b>The screen turns off, or Deckhand quits</b></summary>

Deckhand keeps the screen on while you use it or Claude is working, then hands back to the system after `keepScreenOnMinutes` (15). Desktop Mode's own timers are in System Settings → Power Management; Game Mode's are in Steam → Settings → Display and Power.

`~/.config/deckhand/diagnostics.log` records how the controller is read and why Deckhand last quit; the run before is in `diagnostics.previous.log`. Attach them to an [issue](https://github.com/syed-usman/deckhand/issues/new/choose).
</details>

## Development

Linux, Node 20+ and Python 3 are all you need.

```bash
npm install          # also copies UI assets into vendor/
npm start            # run the app
npm run preview      # the UI in any browser, with a fake session (no Claude needed)
npm run check        # syntax checks
npm run dist         # build dist/Deckhand-x.y.z-x86_64.AppImage
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the self-test, screenshots and releases.

## Roadmap

Ideas and votes welcome in [issues](https://github.com/syed-usman/deckhand/issues).

- [ ] A demo video
- [ ] Deckhand on Flathub
- [ ] Fuller Game Mode support

## Author

<table>
<tr>
<td width="110" valign="top"><a href="https://github.com/syed-usman"><img src="https://github.com/syed-usman.png?size=200" width="96" alt="Syed Usman" /></a></td>
<td valign="top">
<b>Syed Usman</b>, Senior Infrastructure Engineer in Berlin.<br/>
I built Deckhand because I wanted to code with Claude from the couch, on the Deck, with nothing but the controller. It's my daily driver.<br/><br/>
<a href="https://github.com/syed-usman">GitHub</a> · <a href="https://syed-usman.github.io">Website</a><br/><br/>
If Deckhand is useful to you, a coffee keeps it going:<br/><br/>
<a href="https://buymeacoffee.com/syedusman"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" height="44" alt="Buy me a coffee" /></a>
</td>
</tr>
</table>

## How this was built

Deckhand was written almost entirely by Claude (Claude Code and the Claude desktop app), directed and tested by its author, largely on the Steam Deck it runs on. The design, decisions and testing are human; most of the code and docs are AI-generated. Bug reports and pull requests are reviewed by a person.

## Privacy

No telemetry and no servers. Voice is transcribed on the Deck; only the speech model is downloaded from Hugging Face, once. CI and pull request status come from the GitHub CLI or GitHub's public API, asked only with the repository and branch name. Everything you send to Claude goes through Claude Code, exactly as if you had typed it.

## License

[MIT](LICENSE). Unofficial: Deckhand is not made, endorsed or supported by Anthropic or Valve. "Claude" and "Claude Code" are trademarks of Anthropic; "Steam Deck" is a trademark of Valve.
