// Deckhand main process: windows, sessions (claude in a PTY), config, projects.
'use strict';

const { app, BrowserWindow, ipcMain, protocol, net, session, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadConfig, configPath } = require('./config');

const ROOT = path.resolve(__dirname, '..', '..');
// Python needs a real file, so the bridge is unpacked from the app archive.
const BRIDGE = path.join(__dirname, 'pty_bridge.py').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
const SELFTEST = process.argv.includes('--selftest');

// Chromium flags: native Wayland when available, smooth rendering on the Deck's GPU.
app.commandLine.appendSwitch('enable-features', 'WaylandWindowDecorations');
app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
app.commandLine.appendSwitch('enable-gpu-rasterization');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let win = null;
let config = null;
const sessions = new Map(); // id -> { child, cwd }
let nextId = 1;

// ---------------------------------------------------------------- helpers
const expand = (p) => (p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);

function extraPath() {
  const h = os.homedir();
  return [
    path.join(h, '.local/bin'),
    path.join(h, '.claude/local'),
    path.join(h, '.npm-global/bin'),
    path.join(h, 'homebrew/bin'),
    '/home/linuxbrew/.linuxbrew/bin',
  ];
}

function childEnv() {
  const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', DECKHAND: '1' };
  env.PATH = [...extraPath(), env.PATH || '/usr/bin:/bin'].join(path.delimiter);
  // Electron sets these for itself; they confuse child processes.
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.CHROME_DESKTOP;
  return env;
}

function which(cmd, envPath) {
  if (cmd.includes('/')) return fs.existsSync(expand(cmd)) ? expand(cmd) : null;
  for (const dir of envPath.split(path.delimiter)) {
    const full = path.join(dir, cmd);
    try { fs.accessSync(full, fs.constants.X_OK); return full; } catch { /* keep looking */ }
  }
  return null;
}

function resolveClaude() {
  const env = childEnv();
  const [cmd, ...rest] = config.claudeCommand;
  const found = which(cmd, env.PATH);
  return found ? { argv: [found, ...rest, ...config.claudeArgs], env } : null;
}

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

// ---------------------------------------------------------------- projects
function listProjects() {
  const seen = new Set();
  const out = [];
  for (const root of config.projectRoots.map(expand)) {
    let entries = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue;
      const full = path.join(root, e.name);
      if (seen.has(full)) continue;
      seen.add(full);
      let mtime = 0;
      try { mtime = fs.statSync(full).mtimeMs; } catch { /* ignore */ }
      out.push({ name: e.name, path: full, root, git: fs.existsSync(path.join(full, '.git')), mtime });
    }
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out.slice(0, 60);
}

// Turns a spoken name ("Space Game.") into a folder under the first project root.
function createProject(spoken) {
  const slug = String(spoken || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  if (!slug) return { error: 'That name has no letters or numbers in it' };
  const roots = config.projectRoots.map(expand).filter((r) => r !== os.homedir());
  const root = roots.find((r) => fs.existsSync(r)) || roots[0] || path.join(os.homedir(), 'Projects');
  const dir = path.join(root, slug);
  const existed = fs.existsSync(dir);
  fs.mkdirSync(dir, { recursive: true });
  return { path: dir, name: slug, existed };
}

// ---------------------------------------------------------------- sessions
function createSession({ cwd, cols, rows, kind }) {
  // kind "shell": a plain login shell (install/sign in to Claude Code, git, anything else).
  const resolved = kind === 'shell' ? { argv: [process.env.SHELL || '/bin/bash', '-l'], env: childEnv() } : resolveClaude();
  if (!resolved) return { error: 'claude-not-found', command: config.claudeCommand.join(' ') };
  const dir = expand(cwd || '~');
  const id = nextId++;
  const child = spawn('python3', [BRIDGE, String(cols | 0 || 120), String(rows | 0 || 36), ...resolved.argv], {
    cwd: dir,
    env: resolved.env,
    stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (buf) => send('session:data', id, new Uint8Array(buf)));
  child.stderr.on('data', (buf) => send('session:data', id, new Uint8Array(buf)));
  child.on('exit', (code) => { sessions.delete(id); send('session:exit', id, code); });
  child.on('error', (err) => send('session:data', id, new TextEncoder().encode(`\r\nDeckhand: ${err.message}\r\n`)));
  sessions.set(id, { child, cwd: dir });
  return { id, cwd: dir, name: path.basename(dir) || dir };
}

ipcMain.handle('config:get', () => ({ ...config, configPath: configPath(), claudeFound: !!resolveClaude() }));
ipcMain.handle('projects:list', () => listProjects());
ipcMain.handle('session:create', (_e, opts) => createSession(opts || {}));
ipcMain.handle('projects:create', (_e, spoken) => createProject(spoken));
ipcMain.on('session:write', (_e, id, data) => sessions.get(id)?.child.stdin.write(data));
ipcMain.on('session:resize', (_e, id, cols, rows) => sessions.get(id)?.child.stdio[3].write(`resize ${cols | 0} ${rows | 0}\n`));
ipcMain.on('session:kill', (_e, id) => sessions.get(id)?.child.kill('SIGHUP'));
ipcMain.on('app:quit', () => app.quit());
ipcMain.on('app:toggle-fullscreen', () => win && win.setFullScreen(!win.isFullScreen()));
ipcMain.on('app:open-config', () => shell.openPath(configPath()));

// ---------------------------------------------------------------- window
function serveApp() {
  protocol.handle('app', async (req) => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
    if (!file.startsWith(ROOT + path.sep)) return new Response('forbidden', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).toString());
    // Cross-origin isolation lets the voice model use several CPU threads.
    const headers = new Headers(res.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response(res.body, { status: res.status, headers });
  });
}

function createWindow() {
  const launchedBySteam = !!(process.env.SteamGameId || process.env.SteamAppId);
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 560,
    show: !SELFTEST || !!process.env.DECKHAND_SELFTEST_SHOW,
    fullscreen: !SELFTEST && (config.fullscreen === true || (config.fullscreen === 'auto' && launchedBySteam) || process.argv.includes('--fullscreen')),
    backgroundColor: '#07080c',
    title: 'Deckhand',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.removeMenu();
  // Never navigate away from the app; open links in the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  const voiceSample = SELFTEST && process.env.DECKHAND_SELFTEST_VOICE ? `&voice=${encodeURIComponent(process.env.DECKHAND_SELFTEST_VOICE)}` : '';
  const mic = SELFTEST && process.env.DECKHAND_SELFTEST_MIC ? '&mic=1' : '';
  win.loadURL('app://deckhand/src/renderer/index.html' + (SELFTEST ? `?selftest=1${voiceSample}${mic}` : ''));
  if (SELFTEST) runSelftest();
}

function runSelftest() {
  const out = process.env.DECKHAND_SELFTEST_OUT || path.join(os.tmpdir(), 'deckhand-selftest');
  fs.mkdirSync(out, { recursive: true });
  const logs = [];
  win.webContents.on('console-message', (...args) => {
    const e = args[0];
    logs.push(e && typeof e === 'object' && 'message' in e ? `[${e.level}] ${e.message}` : `[${args[1]}] ${args[2]}`);
  });
  ipcMain.once('selftest:done', async (_e, report) => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(out, 'screenshot.png'), img.toPNG());
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ report, logs }, null, 2));
    app.exit(0);
  });
  setTimeout(() => { fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ timeout: true, logs }, null, 2)); app.exit(1); }, 60000);
}

app.whenReady().then(() => {
  config = loadConfig();
  serveApp();
  const allow = new Set(['media', 'microphone']);
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(allow.has(perm)));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => allow.has(perm));
  createWindow();
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { for (const { child } of sessions.values()) child.kill('SIGHUP'); });
