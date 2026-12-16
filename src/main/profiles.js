// Profiles keep work and personal (or any other) Claude Code use apart on one Deck.
//
// A profile is a Claude account (its own Claude Code folder, through CLAUDE_CONFIG_DIR), the
// project folders that belong to it, and the browser its links open in (for a Chromium-based
// browser, one of its profiles). The folder decides: a session in a profile's project folder
// always runs as that profile, so a work repository can't be opened with the personal account
// by mistake. The first profile is the default: it owns every folder no other profile claims,
// and with no "profiles" in the settings it is the only one, built from the top-level settings.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const HOME = os.homedir();
const expand = (p) => (String(p).startsWith('~') ? path.join(HOME, String(p).slice(1)) : String(p));
const contract = (p) => (p === HOME ? '~' : p.startsWith(HOME + path.sep) ? `~${p.slice(HOME.length)}` : p);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// Distinct from the status colours (blue working, yellow waiting, green ready, red error).
const COLORS = ['#56b6c2', '#c678dd', '#e5a550', '#98c379', '#e06c75'];
const DEFAULT_CLAUDE = path.join(HOME, '.claude');
const same = (a, b) => { try { return fs.realpathSync(a) === fs.realpathSync(b); } catch { return path.resolve(a) === path.resolve(b); } };

function normalize(config) {
  const raw = Array.isArray(config.profiles) && config.profiles.length ? config.profiles : [{}];
  const ids = new Set();
  return raw.map((p, i) => {
    const name = String(p.name || (i === 0 ? 'Personal' : `Profile ${i + 1}`)).slice(0, 24);
    let id = slug(p.id || name) || `profile-${i + 1}`;
    while (ids.has(id)) id += '-2';
    ids.add(id);
    const roots = Array.isArray(p.projectRoots) && p.projectRoots.length ? p.projectRoots : i === 0 ? config.projectRoots : [`~/${name}`];
    const git = p.git && (p.git.name || p.git.email) ? { name: String(p.git.name || ''), email: String(p.git.email || '') } : null;
    return {
      id,
      name,
      color: /^#[0-9a-f]{3,8}$/i.test(p.color || '') ? p.color : COLORS[i % COLORS.length],
      claudeDir: expand(p.claudeDir || (i === 0 ? '~/.claude' : `~/.claude-${id}`)),
      projectRoots: roots.map(expand),
      browser: Array.isArray(p.browser) ? p.browser.map(String) : i === 0 && Array.isArray(config.browser) ? config.browser.map(String) : [],
      git,
      env: p.env && typeof p.env === 'object' ? Object.fromEntries(Object.entries(p.env).map(([k, v]) => [String(k), String(v).startsWith('~/') ? expand(v) : String(v)])) : {},
      isDefault: i === 0,
    };
  });
}

// The profile a folder belongs to: the one with the most specific project folder containing it.
function forPath(profiles, dir) {
  const d = path.resolve(expand(dir || '~'));
  let best = profiles[0], len = -1;
  for (const p of profiles) {
    for (const r of p.projectRoots) {
      const root = path.resolve(r);
      const inside = d === root || d.startsWith(root + path.sep);
      // The home folder itself is the weakest claim: any other folder beats it.
      const n = root === HOME ? 0 : root.length;
      if (inside && (n > len || (n === len && !p.isDefault && best.isDefault))) { best = p; len = n; }
    }
  }
  return best;
}

// The profile whose Claude folder holds a file (a conversation); null if none does.
function forClaudeFile(profiles, file) {
  const f = path.resolve(String(file || ''));
  return profiles.find((p) => f.startsWith(path.resolve(p.claudeDir) + path.sep)) || null;
}

// Whether a path is a conversation in some profile's Claude folder (or any .claude folder).
function isTranscript(profiles, file) {
  const f = path.resolve(String(file || ''));
  if (!f.endsWith('.jsonl')) return false;
  if (f.includes(`${path.sep}.claude${path.sep}projects${path.sep}`)) return true;
  return profiles.some((p) => f.startsWith(path.join(path.resolve(p.claudeDir), 'projects') + path.sep));
}

const signedIn = (p) => fs.existsSync(path.join(p.claudeDir, '.credentials.json'));

// ------------------------------------------------------------------ browsers
// Chromium-based browsers and their profiles, read from each browser's "Local State" file.
const BROWSERS = [
  { app: 'Chrome', dir: '~/.var/app/com.google.Chrome/config/google-chrome', argv: ['flatpak', 'run', 'com.google.Chrome'] },
  { app: 'Chrome', dir: '~/.config/google-chrome', argv: ['google-chrome'] },
  { app: 'Chromium', dir: '~/.var/app/org.chromium.Chromium/config/chromium', argv: ['flatpak', 'run', 'org.chromium.Chromium'] },
  { app: 'Chromium', dir: '~/.config/chromium', argv: ['chromium'] },
  { app: 'Brave', dir: '~/.var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser', argv: ['flatpak', 'run', 'com.brave.Browser'] },
  { app: 'Edge', dir: '~/.var/app/com.microsoft.Edge/config/microsoft-edge', argv: ['flatpak', 'run', 'com.microsoft.Edge'] },
];

function browsers() {
  const out = [{ label: 'system default', sub: 'whatever opens links on this Deck', argv: [] }];
  for (const b of BROWSERS) {
    let state;
    try { state = JSON.parse(fs.readFileSync(path.join(expand(b.dir), 'Local State'), 'utf8')); } catch { continue; }
    const cache = state?.profile?.info_cache || {};
    const order = Array.isArray(state?.profile?.profiles_order) ? state.profile.profiles_order : Object.keys(cache);
    for (const dir of order) {
      const info = cache[dir];
      if (!info) continue;
      out.push({ label: `${b.app}: ${info.name || dir}`, sub: info.user_name || '', argv: [...b.argv, `--profile-directory=${dir}`] });
    }
  }
  return out;
}

// What a profile's browser setting is called in the settings list.
function browserLabel(argv) {
  if (!argv?.length) return 'system default';
  const hit = browsers().find((b) => b.argv.length && b.argv.join('\0') === argv.join('\0'));
  if (hit) return hit.label;
  const b = BROWSERS.find((x) => x.argv.every((a, i) => argv[i] === a));
  return b && !argv.some((a) => a.startsWith('--profile-directory')) ? `${b.app} (last used profile)` : argv.join(' ');
}

// ------------------------------------------------------------------ environment
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// Small commands in front of the system's, so a web link opened from inside a session (Claude's
// sign-in, `gh` or `glab --web`, `xdg-open` in a script) goes to the profile's browser too.
function writeShims(p, root, realXdgOpen) {
  if (!p.browser.length) return null;
  const dir = path.join(root, p.id, 'bin');
  fs.mkdirSync(dir, { recursive: true });
  const run = p.browser.map(q).join(' ');
  const head = `#!/bin/sh\n# Written by Deckhand: web links from the "${p.name.replace(/[\r\n"]/g, '')}" profile open in its browser.\n`;
  const files = {
    'x-www-browser': `${head}exec ${run} "$@"\n`,
    'xdg-open': `${head}case "$1" in\n  http://*|https://*) exec ${run} "$@" ;;\nesac\nexec ${q(realXdgOpen)} "$@"\n`,
  };
  files['sensible-browser'] = files['www-browser'] = files['x-www-browser'];
  for (const [name, text] of Object.entries(files)) {
    const f = path.join(dir, name);
    let old = '';
    try { old = fs.readFileSync(f, 'utf8'); } catch { /* new */ }
    if (old !== text) fs.writeFileSync(f, text, { mode: 0o755 });
  }
  return dir;
}

// Variables a profile adds to its sessions. pathFront: folders to put first on PATH.
function env(p, shimDir) {
  const e = {};
  if (!same(p.claudeDir, DEFAULT_CLAUDE)) e.CLAUDE_CONFIG_DIR = p.claudeDir;
  if (p.git?.name) { e.GIT_AUTHOR_NAME = e.GIT_COMMITTER_NAME = p.git.name; }
  if (p.git?.email) { e.GIT_AUTHOR_EMAIL = e.GIT_COMMITTER_EMAIL = p.git.email; }
  if (shimDir) { e.BROWSER = path.join(shimDir, 'x-www-browser'); e.GH_BROWSER = e.BROWSER; }
  e.DECKHAND_PROFILE = p.name;
  Object.assign(e, p.env);
  return { env: e, pathFront: shimDir ? [shimDir] : [] };
}

// A profile as written to the settings file: paths with ~, defaults left out.
function toConfig(p) {
  const o = { name: p.name, color: p.color, claudeDir: contract(p.claudeDir), projectRoots: p.projectRoots.map(contract), browser: p.browser };
  if (p.git) o.git = p.git;
  if (Object.keys(p.env).length) o.env = p.env;
  return o;
}

module.exports = { normalize, forPath, forClaudeFile, isTranscript, signedIn, browsers, browserLabel, writeShims, env, toConfig, COLORS, expand, contract };
