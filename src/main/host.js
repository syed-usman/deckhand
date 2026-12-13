// Running programs on the user's system, from an AppImage or from inside a Flatpak sandbox.
//
// As a Flatpak (Flathub), Deckhand is sandboxed, but the things it drives live on the host:
// the claude CLI, the user's shell, git, their browser. Those run through `flatpak-spawn --host`
// (permission: --talk-name=org.freedesktop.Flatpak), the way terminal apps and IDEs on Flathub do.
// Outside Flatpak everything here is a pass-through.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawnSync } = require('node:child_process');

const IN_FLATPAK = !!process.env.FLATPAK_ID || fs.existsSync('/.flatpak-info');

// [Instance] app-path from /.flatpak-info: where /app is on the host.
let appPathOnHost = null;
function flatpakAppPath() {
  if (appPathOnHost !== null) return appPathOnHost;
  appPathOnHost = '';
  try {
    const m = /^app-path=(.+)$/m.exec(fs.readFileSync('/.flatpak-info', 'utf8'));
    if (m) appPathOnHost = m[1].trim();
  } catch { /* not in flatpak */ }
  return appPathOnHost;
}

// A path inside Deckhand's own files, as a program on the host sees it.
function hostPath(p) {
  if (!IN_FLATPAK || !p.startsWith('/app/')) return p;
  const base = flatpakAppPath();
  return base ? path.join(base, p.slice('/app/'.length)) : p;
}

// A folder both Deckhand and host programs can write to (the sandbox has its own /tmp).
function sharedDir() {
  if (!IN_FLATPAK) return os.tmpdir();
  const dir = path.join(process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid()}`, 'app', process.env.FLATPAK_ID || 'io.github.syed_usman.Deckhand');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* exists */ }
  return dir;
}

// argv to run `argv` on the host, in cwd, with these extra environment variables.
function hostArgv(argv, { cwd, env = {} } = {}) {
  if (!IN_FLATPAK) return argv;
  const out = ['flatpak-spawn', '--host', '--watch-bus'];
  if (cwd) out.push(`--directory=${cwd}`);
  for (const [k, v] of Object.entries(env)) if (v != null) out.push(`--env=${k}=${v}`);
  return [...out, ...argv];
}

// Finds a command on the host: the given folders first, then the login shell's PATH.
const whichCache = new Map();
function whichHost(cmd, dirs) {
  if (!IN_FLATPAK) return null;
  const key = `${cmd}\n${dirs.join(':')}`;
  if (whichCache.has(key)) return whichCache.get(key);
  const script = 'for d in "$@"; do [ -x "$d/$0" ] && { echo "$d/$0"; exit 0; }; done; command -v "$0" || exit 1';
  const r = spawnSync('flatpak-spawn', ['--host', 'sh', '-lc', script, cmd, ...dirs], { encoding: 'utf8', timeout: 8000 });
  const found = r.status === 0 ? r.stdout.trim().split('\n').pop() : null;
  if (found) whichCache.set(key, found);
  return found;
}

// execFile, on the host when sandboxed.
function execHost(file, args, opts, cb) {
  if (!IN_FLATPAK) return execFile(file, args, opts, cb);
  const { cwd, ...rest } = opts || {};
  return execFile('flatpak-spawn', ['--host', ...(cwd ? [`--directory=${cwd}`] : []), file, ...args], rest, cb);
}

module.exports = { IN_FLATPAK, hostArgv, hostPath, sharedDir, whichHost, execHost };
