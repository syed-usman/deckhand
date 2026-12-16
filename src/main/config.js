// User config lives at ~/.config/deckhand/config.json and is merged over these defaults.
// Nothing here names a Claude model: Deckhand drives the installed `claude` CLI, so new
// models and Claude Code features show up without a Deckhand update (switch with /model).
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULTS = {
  // Command that starts Claude Code. Examples:
  //   ["claude"]                                  (installed on the Deck itself)
  //   ["distrobox", "enter", "dev", "--", "claude"]  (installed in a distrobox)
  claudeCommand: ['claude'],
  claudeArgs: [],
  projectRoots: ['~/Projects', '~/code', '~/src', '~'],
  fullscreen: 'auto', // true | false | "auto" (fullscreen when launched from Steam)
  fontSize: 15,
  // Starting theme, one of Zed's: One Dark, One Light, Ayu Dark, Ayu Mirage, Ayu Light,
  // Gruvbox Dark, Gruvbox Light. Changing it on Home (More → theme) is remembered over this.
  theme: 'One Dark',
  // Side panel with context use and your plan's 5-hour and weekly limits. It works by giving
  // Claude Code sessions started here a status line command (overriding your own statusLine).
  usagePanel: true,
  // Keep the screen on and the Deck awake while you use Deckhand or Claude is working; after
  // keepScreenOnMinutes with neither, the system's own screen-off and sleep timers apply again.
  keepScreenOn: true,
  keepScreenOnMinutes: 15,
  // Read the Deck's controller directly (hidraw), so trackpads and back grips work and
  // Steam's controller layout doesn't matter. false: use the browser Gamepad API only.
  directInput: true,
  // Left trackpad: trace circles to scroll. Lines per full circle; negative flips direction.
  circleScrollLines: 36,
  // Browser for links and Claude's sign-in page, e.g. ["flatpak", "run", "com.google.Chrome"].
  // Empty: the system default (xdg-open).
  browser: [],
  // Profiles keep work and personal apart: each has its own Claude account (Claude Code folder),
  // project folders and browser. Add one from Home → settings, or here, for example:
  //   [{ "name": "Personal" },
  //    { "name": "Work", "claudeDir": "~/.claude-work", "projectRoots": ["~/Work"],
  //      "browser": ["flatpak", "run", "com.google.Chrome", "--profile-directory=Profile 1"],
  //      "git": { "name": "Your Name", "email": "you@company.com" } }]
  // The first is the default: it uses the settings above and owns every other folder.
  profiles: [],
  rumble: true,
  sounds: true,
  voice: {
    enabled: true,
    // Any Whisper model converted for Transformers.js. Bigger = more accurate, slower.
    model: 'Xenova/whisper-base.en',
    language: 'english',
    autoSend: false, // true: send as soon as transcription finishes
  },
  // Prompt ring (right trackpad, or hold L2): up to 8 prompts, clockwise from the top.
  quickPrompts: [
    { label: 'Continue', text: 'Continue.' },
    { label: 'Run tests', text: 'Run the tests and fix anything that fails.' },
    { label: 'Explain', text: 'Explain what you just did and why, briefly.' },
    { label: 'Review', text: 'Review the current changes for bugs and risky edge cases.' },
    { label: 'Commit', text: 'Commit the current changes with a clear message.' },
    { label: 'Plan first', text: 'Before changing anything, outline a short plan and wait for my OK.' },
    { label: 'Simplify', text: 'Simplify the code you just wrote without changing behavior.' },
    { label: 'Status', text: 'Give me a two-line status: what is done and what is next.' },
  ],
};

function configPath() {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'deckhand', 'config.json');
}

function loadConfig() {
  const file = configPath();
  let user = {};
  try {
    user = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(DEFAULTS, null, 2) + '\n');
    } else {
      console.error(`Deckhand: ignoring unreadable config ${file}: ${err.message}`);
    }
  }
  return { ...DEFAULTS, ...user, voice: { ...DEFAULTS.voice, ...(user.voice || {}) } };
}

// Changes the user's settings file in place (keeping everything else in it).
function saveUserConfig(change) {
  const file = configPath();
  let user = {};
  try { user = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { if (err.code !== 'ENOENT') throw new Error(`Your settings file can't be read (${err.message}); fix it first`); }
  change(user);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(user, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

module.exports = { loadConfig, configPath, saveUserConfig, DEFAULTS };
