// Deckhand main process: windows, sessions (claude in a PTY), config, projects.
'use strict';

const { app, BrowserWindow, ipcMain, protocol, net, session, shell, clipboard, powerSaveBlocker } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { loadConfig, configPath, saveUserConfig } = require('./config');
const prof = require('./profiles');
const gitInfo = require('./git');
const threads = require('./threads');
const host = require('./host');
const github = require('./github');

const ROOT = path.resolve(__dirname, '..', '..');
// Python needs a real file, so the bridge is unpacked from the app archive.
const unpacked = (f) => path.join(__dirname, f).replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
const BRIDGE = unpacked('pty_bridge.py');
const PAD_HELPER = unpacked('deckpad.py');
const STATUS_HELPER = unpacked('statusline.py');
const SELFTEST = process.argv.includes('--selftest');

// Game Mode sets GTK_IM_MODULE=Steam, which pops up Steam's on-screen keyboard whenever a text
// field gets focus, and the terminal always has one. Deckhand is driven by voice and buttons, so
// drop it before any window exists; STEAM + X still opens the keyboard on demand.
const STEAM_IM = process.env.GTK_IM_MODULE;
if (/^steam$/i.test(process.env.GTK_IM_MODULE || '')) delete process.env.GTK_IM_MODULE;

// Chromium flags: native Wayland when available, smooth rendering on the Deck's GPU.
app.commandLine.appendSwitch('enable-features', 'WaylandWindowDecorations');
app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
app.commandLine.appendSwitch('enable-gpu-rasterization');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let win = null;
let config = null;
let profiles = []; // from prof.normalize(config); the first is the default
const SHIM_ROOT = () => path.join(path.dirname(configPath()), 'profiles');
const profileById = (id) => profiles.find((p) => p.id === id) || null;
function loadProfiles() {
  profiles = prof.normalize(config);
  const real = which('xdg-open', cleanEnv({ ...process.env }).PATH || '/usr/bin:/bin') || '/usr/bin/xdg-open';
  for (const p of profiles) {
    try { p.shimDir = prof.writeShims(p, SHIM_ROOT(), real); } catch (err) { p.shimDir = null; diag(`profile ${p.id}: could not write browser shims: ${err.message}`); }
  }
}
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

// Removes what the AppImage runtime adds to the environment, so programs Deckhand starts
// (claude, shells, the browser) see the system as it is rather than the AppImage's bundled copy.
function cleanEnv(env) {
  const dir = env.APPDIR;
  for (const k of ['APPDIR', 'APPIMAGE', 'ARGV0', 'OWD', 'LD_LIBRARY_PATH', 'LD_PRELOAD', 'GSETTINGS_SCHEMA_DIR',
    'GIO_MODULE_DIR', 'GDK_PIXBUF_MODULE_FILE', 'GTK_PATH', 'QT_PLUGIN_PATH', 'PYTHONHOME', 'PYTHONPATH', 'PERLLIB',
    'ELECTRON_RUN_AS_NODE', 'CHROME_DESKTOP']) delete env[k];
  if (dir) {
    for (const k of ['PATH', 'XDG_DATA_DIRS']) {
      if (env[k]) env[k] = env[k].split(':').filter((p) => p && !p.startsWith(dir)).join(':');
    }
  }
  if (!env.XDG_DATA_DIRS) env.XDG_DATA_DIRS = '/usr/local/share:/usr/share';
  if (!env.XDG_DATA_DIRS.includes('flatpak')) {
    env.XDG_DATA_DIRS = `${path.join(os.homedir(), '.local/share/flatpak/exports/share')}:/var/lib/flatpak/exports/share:${env.XDG_DATA_DIRS}`;
  }
  return env;
}

function browserCommand(p) {
  const b = p ? p.browser : config.browser;
  return Array.isArray(b) && b.length ? b.map(String) : ['xdg-open'];
}

// Opens a web link in the browser of a profile (by id; the default profile's otherwise).
function openUrl(url, profileId) {
  if (!/^https?:\/\//i.test(String(url))) return;
  const p = profileById(profileId) || profiles[0];
  if (host.IN_FLATPAK) {
    // Sandboxed: the desktop portal opens the default browser; a chosen browser runs on the host.
    if (!p?.browser.length) { shell.openExternal(url); return; }
    const argv = host.hostArgv([...p.browser, url]);
    try { spawn(argv[0], argv.slice(1), { detached: true, stdio: 'ignore' }).on('error', () => shell.openExternal(url)).unref(); } catch { shell.openExternal(url); }
    return;
  }
  const [cmd, ...args] = browserCommand(p);
  try {
    const child = spawn(cmd, [...args, url], { env: cleanEnv({ ...process.env }), detached: true, stdio: 'ignore' });
    child.on('error', () => shell.openExternal(url));
    child.unref();
  } catch { shell.openExternal(url); }
}

function childEnv(p = profiles[0]) {
  const env = { ...cleanEnv({ ...process.env }), TERM: 'xterm-256color', COLORTERM: 'truecolor', DECKHAND: '1' };
  // Inherited from whatever started Deckhand; the profile decides these.
  for (const k of ['CLAUDE_CONFIG_DIR', 'BROWSER', 'GH_BROWSER']) delete env[k];
  // The profile: its Claude folder, git name, and browser. Programs that open a browser
  // themselves (Claude Code's sign-in, gh, glab, xdg-open) reach the profile's browser through
  // $BROWSER and the small commands put first on PATH.
  const pe = p ? prof.env(p, p.shimDir) : { env: {}, pathFront: [] };
  Object.assign(env, pe.env);
  if (!env.BROWSER && p?.browser.length) env.BROWSER = p.browser.join(' ');
  env.PATH = [...pe.pathFront, ...extraPath(), env.PATH || '/usr/bin:/bin'].join(path.delimiter);
  // Electron sets these for itself; they confuse child processes.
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

function resolveClaude(p) {
  const env = childEnv(p);
  const [cmd, ...rest] = config.claudeCommand;
  const found = host.IN_FLATPAK ? (cmd.includes('/') ? expand(cmd) : host.whichHost(cmd, extraPath())) : which(cmd, env.PATH);
  return found ? { argv: [found, ...rest, ...config.claudeArgs], env } : null;
}

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

// ---------------------------------------------------------------- projects
function listProjects() {
  const seen = new Set();
  const out = [];
  const roots = [...new Set(profiles.flatMap((p) => p.projectRoots))];
  for (const root of roots) {
    let entries = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue;
      const full = path.join(root, e.name);
      if (seen.has(full)) continue;
      seen.add(full);
      let mtime = 0;
      try { mtime = fs.statSync(full).mtimeMs; } catch { /* ignore */ }
      const isGit = fs.existsSync(path.join(full, '.git'));
      // In the home folder itself only git repositories count (not Music, Downloads…).
      if (!isGit && root === os.homedir()) continue;
      out.push({ name: e.name, path: full, root, git: isGit, mtime, profile: prof.forPath(profiles, full).id });
    }
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out.slice(0, 60);
}

// Turns a spoken name ("Space Game.") into a folder under the profile's first project root.
function createProject(spoken, profileId) {
  const slug = String(spoken || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  if (!slug) return { error: 'That name has no letters or numbers in it' };
  const roots = (profileById(profileId) || profiles[0]).projectRoots.filter((r) => r !== os.homedir());
  const root = roots.find((r) => fs.existsSync(r)) || roots[0] || path.join(os.homedir(), 'Projects');
  const dir = path.join(root, slug);
  const existed = fs.existsSync(dir);
  fs.mkdirSync(dir, { recursive: true });
  return { path: dir, name: slug, existed, profile: prof.forPath(profiles, dir).id };
}

// ---------------------------------------------------------------- restart and reopen
// Restart quits and starts Deckhand again, then reopens the tabs that were open: each Claude
// conversation continues with --resume, shells reopen in their folder. Used after an update.
const RESTORE_FILE = () => path.join(path.dirname(configPath()), 'restore.json');
// The AppImage this copy runs from; replacing that file installs an update.
const APP_FILE = process.env.APPIMAGE;
const appStamp = () => { try { const st = fs.statSync(APP_FILE); return `${st.size}:${st.mtimeMs}`; } catch { return ''; } };
const STARTED_FROM = APP_FILE ? appStamp() : '';

function updateReady() {
  if (!APP_FILE || !STARTED_FROM) return false;
  const now = appStamp();
  return !!now && now !== STARTED_FROM;
}

// The conversation a Claude tab is in: the id its status line reported, otherwise the newest
// transcript written in its folder since the tab started.
function conversationOf(sid, reported) {
  const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (reported && ID.test(reported)) return reported;
  const s = sessions.get(sid);
  if (!s) return null;
  const dir = path.join((profileById(s.profile) || profiles[0]).claudeDir, 'projects', threads.projectKey(s.cwd));
  let best = null;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.jsonl') || !ID.test(f.slice(0, -6))) continue;
      const m = fs.statSync(path.join(dir, f)).mtimeMs;
      if (m >= s.started - 2000 && (!best || m > best.m)) best = { id: f.slice(0, -6), m };
    }
  } catch { /* no conversation saved yet */ }
  return best?.id || null;
}

function restart(tabs) {
  const list = [];
  for (const t of Array.isArray(tabs) ? tabs : []) {
    const s = sessions.get(t.sid);
    if (!s) continue;
    list.push({ kind: s.kind, cwd: s.cwd, profile: s.profile, name: String(t.name || '').slice(0, 80), active: !!t.active, conversation: s.kind === 'claude' ? conversationOf(t.sid, t.conversation) : null });
  }
  try { fs.writeFileSync(RESTORE_FILE(), JSON.stringify({ at: Date.now(), tabs: list })); } catch (err) { return { error: err.message }; }
  const args = process.argv.slice(1).filter((a) => a !== '--selftest');
  const steamGame = process.env.SteamGameId;
  if (steamGame && /^\d+$/.test(steamGame)) {
    // Launched by Steam (Game Mode): Steam ends everything in the game's group when Deckhand quits,
    // and a copy started from here would run outside Steam. So a small waiter runs as its own
    // systemd user unit, outside the game, and asks Steam to start Deckhand again once this one
    // has gone and Steam has noticed.
    // If this process is somehow still there after 8 s, it is ended, so the relaunch can't stall.
    const wait = `n=0; while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; n=$((n+1)); [ $n -eq 27 ] && kill -9 ${process.pid}; done; sleep 3; exec steam steam://rungameid/${steamGame}`;
    const argv = ['systemd-run', '--user', '--collect', '--quiet', `--unit=deckhand-relaunch-${process.pid}`, 'sh', '-c', wait];
    const r = spawnSync(host.IN_FLATPAK ? 'flatpak-spawn' : argv[0], host.IN_FLATPAK ? ['--host', ...argv] : argv.slice(1), { timeout: 8000, stdio: 'ignore' });
    diag(`restart through Steam (game ${steamGame}): ${r.status === 0 ? 'waiting to relaunch' : `systemd-run failed ${r.status ?? r.error?.message}`}`);
    if (r.status !== 0) return { error: 'Could not ask Steam to start Deckhand again. Quit and start it from Steam.' };
  } else if (host.IN_FLATPAK) spawn('flatpak-spawn', ['--host', 'flatpak', 'run', process.env.FLATPAK_ID], { detached: true, stdio: 'ignore' }).unref();
  else if (APP_FILE) app.relaunch({ execPath: APP_FILE, args });
  else app.relaunch();
  quitReason = 'restart';
  setTimeout(() => app.quit(), 100);
  return { ok: true };
}

// Read once at start; a file older than 10 minutes is ignored (a restart that never happened).
function takeRestore() {
  try {
    const r = JSON.parse(fs.readFileSync(RESTORE_FILE(), 'utf8'));
    fs.rmSync(RESTORE_FILE(), { force: true });
    return Date.now() - r.at < 10 * 60 * 1000 ? r.tabs : [];
  } catch { return []; }
}

// ---------------------------------------------------------------- activity
// For the side panel, from the end of a session's transcript (only Claude Code's own transcripts
// are read): Claude's recent actions, and its to-do list (TodoWrite, or TaskCreate/TaskUpdate).
const activityCache = new Map(); // file -> { size, data }
function activity(file) {
  const none = { recent: [], plan: null, background: [] };
  if (!file || !prof.isTranscript(profiles, file)) return none;
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const hit = activityCache.get(file);
    if (hit && hit.size === size) return hit.data;
    const len = Math.min(size, 3 * 1024 * 1024);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString('utf8').split('\n');
    if (len < size) lines.shift(); // partial first line

    // To-do list: replayed forwards, so the last state wins.
    let todos = null, todoAt = 0;
    const tasks = [], byUse = new Map();
    let taskAt = 0;
    for (const line of lines) {
      if (!/"(TodoWrite|TaskCreate|TaskUpdate)"|Task #\d/.test(line)) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (e.isSidechain || !Array.isArray(e.message?.content)) continue;
      const at = Date.parse(e.timestamp) || 0;
      for (const b of e.message.content) {
        const inp = b.input || {};
        if (b.type === 'tool_use' && b.name === 'TodoWrite' && Array.isArray(inp.todos)) {
          todos = inp.todos.map((t) => ({ text: String(t.content || ''), active: String(t.activeForm || ''), state: t.status }));
          todoAt = at;
        } else if (b.type === 'tool_use' && b.name === 'TaskCreate') {
          const t = { id: String(tasks.length + 1), text: String(inp.subject || inp.description || ''), active: String(inp.activeForm || ''), state: 'pending' };
          tasks.push(t); byUse.set(b.id, t); taskAt = at;
        } else if (b.type === 'tool_use' && b.name === 'TaskUpdate') {
          const t = tasks.find((x) => x.id === String(inp.taskId ?? inp.id ?? ''));
          if (t) {
            if (inp.status) t.state = inp.status;
            if (inp.subject) t.text = String(inp.subject);
            if (inp.activeForm) t.active = String(inp.activeForm);
            taskAt = at;
          }
        } else if (b.type === 'tool_result' && byUse.has(b.tool_use_id)) {
          const text = typeof b.content === 'string' ? b.content : (b.content || []).map((c) => c.text || '').join(' ');
          const m = /Task #(\d+)/.exec(text);
          if (m) byUse.get(b.tool_use_id).id = m[1];
        }
      }
    }
    let items = taskAt > todoAt ? tasks.filter((t) => t.state !== 'deleted') : todos;
    const planAt = Math.max(taskAt, todoAt);
    // A finished list stays for 10 minutes, then makes room.
    if (items && (!items.length || (items.every((t) => t.state === 'completed') && Date.now() - planAt > 10 * 60e3))) items = null;
    const plan = items ? { items: items.slice(0, 40).map((t) => ({ text: t.text.slice(0, 160), active: t.active.slice(0, 160), state: t.state })), at: planAt } : null;

    // Claude's steps, newest first: what, when, and whether it is still running or failed.
    const NOT_STEP = /^(TodoWrite|TaskCreate|TaskUpdate|TaskList|TaskGet|TaskOutput)$/;
    const label = (b) => {
      const inp = b.input || {};
      const f = inp.file_path || inp.notebook_path || inp.path || '';
      return f ? path.basename(String(f))
        : inp.command ? String(inp.command).split('\n')[0]
          : inp.url ? String(inp.url).replace(/^https?:\/\//, '')
            : inp.pattern || inp.query || inp.description || inp.prompt || '';
    };
    const uses = new Map(); // tool_use id -> step
    const bg = new Map(); // background task id -> command
    const resultText = (b) => (typeof b.content === 'string' ? b.content : (b.content || []).map((c) => c.text || '').join(' '));
    const tail = Math.max(0, lines.length - 600);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const steps = i >= tail;
      const isUse = steps && line.includes('"tool_use"');
      const isResult = line.includes('"tool_result"') && (steps || line.includes('backgroundTaskId'));
      // Not in Claude's own commands or their output, which can quote a notification.
      const isNote = line.includes('<task-id>') && !line.includes('"tool_result"') && !line.includes('"tool_use"');
      if (!isUse && !isResult && !isNote) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (e.isSidechain) continue;
      const at = Date.parse(e.timestamp) || 0;
      // A background command finished: Claude Code tells Claude with a <task-notification>.
      if (isNote) {
        for (const m of line.matchAll(/<task-id>(\w+)<\/task-id>[\s\S]{0,900}?<status>(\w+)<\/status>/g)) {
          const t = bg.get(m[1]);
          if (t && t.state === 'running') { t.state = m[2] === 'completed' ? 'done' : 'failed'; t.end = at; }
        }
      }
      if (!Array.isArray(e.message?.content)) continue;
      for (const b of e.message.content) {
        if (b.type === 'tool_use' && e.type === 'assistant') {
          if (NOT_STEP.test(b.name)) continue;
          const inp = b.input || {};
          uses.set(b.id, { id: b.id, tool: String(b.name || ''), what: String(label(b)).slice(0, 120), desc: b.name === 'Bash' && inp.description ? String(inp.description).slice(0, 120) : '', at, end: 0, err: false, bgCmd: inp.command ? { what: String(inp.command).split('\n')[0].slice(0, 120), desc: String(inp.description || '').slice(0, 120) } : null });
        } else if (b.type === 'tool_result') {
          const u = uses.get(b.tool_use_id);
          if (u) { u.end = at; u.err = !!b.is_error; }
          const id = e.toolUseResult?.backgroundTaskId || /^\s*Command (?:running in background with ID: (\w+)|was moved to the background \(ID: (\w+)\))/.exec(resultText(b))?.slice(1).find(Boolean);
          if (id && !bg.has(id)) {
            const cmd = u?.bgCmd || { what: 'a command', desc: '' };
            bg.set(id, { id, what: cmd.what, desc: cmd.desc, at: u?.at || at, end: 0, state: 'running' });
            if (u) u.bg = true;
          }
        }
      }
    }
    const recent = [...uses.values()].slice(-8).reverse().map(({ bgCmd, ...u }) => u);
    // Background commands: running ones, and ones that finished in the last 15 minutes.
    const background = [...bg.values()].filter((t) => t.state === 'running' || Date.now() - t.end < 15 * 60e3).slice(-6).reverse();
    const data = { recent, plan, background };
    activityCache.set(file, { size, data });
    return data;
  } catch { return none; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* closed */ } }
}

// ---------------------------------------------------------------- sessions
function createSession({ cwd, cols, rows, kind, resume, web, profile }) {
  // kind "shell": a plain login shell (install/sign in to Claude Code, git, anything else).
  const shellArgv = host.IN_FLATPAK ? ['sh', '-c', 'exec "${SHELL:-/bin/bash}" -l'] : [process.env.SHELL || '/bin/bash', '-l'];
  // resume: continue a saved conversation (its id and transcript file from threads:list).
  // It runs as the profile it was saved by.
  let r = null;
  if (resume && kind !== 'shell') {
    try { r = threads.prepareResume(resume.id, resume.file, profiles); } catch (err) { r = { error: err.message }; }
    if (r.error) return { error: 'resume', message: r.error };
    cwd = r.cwd;
  }
  // The profile: a saved conversation's own; a folder that belongs to a profile always runs as it;
  // anything else (the home folder, a shell from Home) as the profile asked for.
  const byFolder = prof.forPath(profiles, cwd || '~');
  const asked = profileById(profile);
  const p = profileById(r?.profile) || (asked && byFolder.isDefault && (!cwd || expand(cwd) === os.homedir()) ? asked : byFolder);
  const resolved = kind === 'shell' ? { argv: shellArgv, env: childEnv(p) } : resolveClaude(p);
  if (!resolved) return { error: 'claude-not-found', command: config.claudeCommand.join(' ') };
  if (r) resolved.argv = [...resolved.argv, ...r.args];
  // web: a Claude Code on the web session (its claude.ai/code link or id), opened here with --cloud.
  if (web && kind !== 'shell' && !resume) {
    const ref = String(web).trim();
    // "pick": Claude Code's own list of cloud sessions, including ones shared from other devices.
    if (ref === 'pick') resolved.argv = [...resolved.argv, '--teleport'];
    else if (!/^(https:\/\/claude\.ai\/code\/[\w./?=&%-]+|[\w-]{8,100})$/.test(ref)) return { error: 'web', message: 'That isn’t a claude.ai/code session link' };
    else resolved.argv = [...resolved.argv, '--cloud', ref];
  }
  const dir = expand(cwd || '~');
  const id = nextId++;
  // Usage panel: Claude Code hands its status line command the session's context and plan
  // limits; ours passes that JSON to Deckhand through a file.
  let statusFile = null;
  if (kind !== 'shell' && config.usagePanel !== false) {
    statusFile = path.join(host.sharedDir(), `deckhand-${process.pid}-status-${id}.json`);
    const quoted = `'${host.hostPath(STATUS_HELPER).replace(/'/g, `'\\''`)}'`;
    resolved.argv = [...resolved.argv, '--settings', JSON.stringify({ statusLine: { type: 'command', command: `python3 ${quoted}`, padding: 0 } })];
    resolved.env = { ...resolved.env, DECKHAND_STATUS_FILE: statusFile };
  }
  // As a Flatpak, the program runs on the host; the PTY stays here and is handed over with it.
  let argv = resolved.argv;
  if (host.IN_FLATPAK) {
    const e = resolved.env;
    const pick = { TERM: e.TERM, COLORTERM: e.COLORTERM, DECKHAND: '1', DECKHAND_STATUS_FILE: e.DECKHAND_STATUS_FILE, BROWSER: e.BROWSER };
    for (const k of Object.keys(prof.env(p, p.shimDir).env)) pick[k] = e[k];
    argv = host.hostArgv(['sh', '-c', 'export PATH="$0:$PATH"; exec "$@"', [...(p.shimDir ? [p.shimDir] : []), ...extraPath()].join(':'), ...argv], { cwd: dir, env: pick });
  }
  const child = spawn('python3', [BRIDGE, String(cols | 0 || 120), String(rows | 0 || 36), ...argv], {
    cwd: dir,
    env: resolved.env,
    stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (buf) => send('session:data', id, new Uint8Array(buf)));
  child.stderr.on('data', (buf) => send('session:data', id, new Uint8Array(buf)));
  let statusSeen = 0;
  const statusTimer = statusFile && setInterval(() => {
    try {
      const st = fs.statSync(statusFile);
      if (st.mtimeMs === statusSeen) return;
      statusSeen = st.mtimeMs;
      const data = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
      const rec = sessions.get(id);
      if (rec && typeof data.transcript_path === 'string') rec.transcript = data.transcript_path;
      send('session:status', id, data);
    } catch { /* not written yet */ }
  }, 1000);
  child.on('exit', (code) => {
    sessions.delete(id);
    if (statusTimer) clearInterval(statusTimer);
    if (statusFile) fs.rm(statusFile, { force: true }, () => {});
    send('session:exit', id, code);
  });
  child.on('error', (err) => send('session:data', id, new TextEncoder().encode(`\r\nDeckhand: ${err.message}\r\n`)));
  sessions.set(id, { child, cwd: dir, kind: kind === 'shell' ? 'shell' : 'claude', started: Date.now(), profile: p.id });
  return { id, cwd: dir, name: path.basename(dir) || dir, profile: p.id };
}

ipcMain.handle('config:get', () => ({ ...config, configPath: configPath(), claudeFound: !!resolveClaude(), home: os.homedir(), profiles: profileList() }));
// Profiles for the UI: what each is, whether its Claude account is signed in, and its browser.
function profileList() {
  return profiles.map((p) => ({ id: p.id, name: p.name, color: p.color, isDefault: p.isDefault, claudeDir: prof.contract(p.claudeDir), projectRoots: p.projectRoots.map(prof.contract), browser: p.browser, browserLabel: prof.browserLabel(p.browser), signedIn: prof.signedIn(p), git: p.git }));
}
ipcMain.handle('profiles:list', () => profileList());
ipcMain.handle('profiles:browsers', () => prof.browsers());
// Changes from the settings list: add a second profile, or set a profile's browser.
ipcMain.handle('profiles:change', (_e, change) => {
  try {
    const list = profiles.map(prof.toConfig);
    if (change?.add) {
      const name = String(change.add).slice(0, 24) || 'Work';
      if (profiles.some((p) => p.name.toLowerCase() === name.toLowerCase())) return { error: `There is already a ${name} profile` };
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'work';
      list.push({ name, color: prof.COLORS[list.length % prof.COLORS.length], claudeDir: `~/.claude-${id}`, projectRoots: [`~/${name}`], browser: [] });
      fs.mkdirSync(expand(`~/${name}`), { recursive: true });
    } else if (change?.id && Array.isArray(change.browser)) {
      const i = profiles.findIndex((p) => p.id === change.id);
      if (i < 0) return { error: 'No such profile' };
      list[i].browser = change.browser.map(String);
    } else return { error: 'Nothing to change' };
    saveUserConfig((u) => { u.profiles = list; });
    config = loadConfig();
    loadProfiles();
    return { ok: true, profiles: profileList() };
  } catch (err) { return { error: err.message }; }
});
ipcMain.handle('projects:list', () => listProjects());
ipcMain.handle('claude:check', () => !!resolveClaude());
ipcMain.handle('session:activity', (_e, id) => activity(sessions.get(id)?.transcript));
// Claude's last reply in a session, as plain text, for copying.
ipcMain.handle('session:last-reply', (_e, id) => {
  const file = sessions.get(id)?.transcript;
  if (!file || !prof.isTranscript(profiles, file)) return '';
  try {
    const size = fs.statSync(file).size, len = Math.min(size, 2 * 1024 * 1024);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    fs.closeSync(fd);
    const lines = buf.toString('utf8').split('\n');
    // The texts after the last prompt you sent: Claude's whole answer, not only its last sentence.
    const parts = [];
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"type":"')) continue;
      let e;
      try { e = JSON.parse(lines[i]); } catch { continue; }
      if (e.isSidechain) continue;
      const c = e.message?.content;
      if (e.type === 'user' && (typeof c === 'string' || (Array.isArray(c) && c.some((x) => x.type === 'text')))) { if (parts.length) break; continue; }
      if (e.type === 'assistant' && Array.isArray(c)) {
        const t = c.filter((x) => x.type === 'text').map((x) => x.text).join('\n').trim();
        if (t) parts.unshift(t);
      }
    }
    return parts.join('\n\n');
  } catch { return ''; }
});
ipcMain.handle('github:status', (_e, cwd, branch) => github.status(expand(cwd), branch));
ipcMain.handle('clipboard:read', () => clipboard.readText() || clipboard.readText('selection'));
ipcMain.on('clipboard:write', (_e, text) => { clipboard.writeText(String(text)); });
ipcMain.on('app:open-url', (_e, url, profileId) => openUrl(url, profileId));
// Deletes a saved conversation: its transcript (and the folder Claude Code keeps beside it) go to
// the system trash, so it can be got back. Only files inside a .claude/projects folder.
ipcMain.handle('threads:delete', async (_e, id, file) => {
  const f = path.resolve(String(file || ''));
  if (!/^[\w-]{8,100}$/.test(String(id)) || path.basename(f) !== `${id}.jsonl` || !prof.isTranscript(profiles, f)) return { error: 'Not a Claude Code conversation' };
  try {
    await shell.trashItem(f);
    const side = f.replace(/\.jsonl$/, '');
    if (fs.existsSync(side)) await shell.trashItem(side).catch(() => {});
    return { ok: true };
  } catch (err) { return { error: err.message }; }
});
ipcMain.handle('threads:list', () => { try { return threads.list(config.recentConversations || 24, profiles); } catch { return []; } });
ipcMain.handle('session:create', (_e, opts) => createSession(opts || {}));
ipcMain.handle('projects:create', (_e, spoken, profileId) => createProject(spoken, profileId));
ipcMain.on('session:write', (_e, id, data) => sessions.get(id)?.child.stdin.write(data));
ipcMain.on('session:resize', (_e, id, cols, rows) => sessions.get(id)?.child.stdio[3].write(`resize ${cols | 0} ${rows | 0}\n`));
ipcMain.on('session:kill', (_e, id) => sessions.get(id)?.child.kill('SIGHUP'));
ipcMain.on('app:quit', () => { quitReason = 'quit from Home'; app.quit(); });
ipcMain.handle('app:restart', (_e, tabs) => restart(tabs));
ipcMain.handle('app:take-restore', () => takeRestore());
ipcMain.handle('app:update-ready', () => updateReady());
ipcMain.handle('git:summary', (_e, cwd) => gitInfo.summary(expand(cwd)));
ipcMain.handle('git:diff', (_e, cwd, file, status) => gitInfo.fileDiff(expand(cwd), file, status));
ipcMain.handle('git:revert', (_e, cwd, file, status) => gitInfo.revertFile(expand(cwd), file, status));
ipcMain.handle('pad:status', () => padStatus);
// Input diagnostics: what Chromium actually receives from Steam Input (gamepad vs keyboard).
const diagFile = path.join(path.dirname(configPath()), 'diagnostics.log');
// The previous run's log is kept, so a run that ended unexpectedly can still be read after a restart.
try { fs.mkdirSync(path.dirname(diagFile), { recursive: true }); } catch { /* exists */ }
try { fs.renameSync(diagFile, diagFile.replace(/\.log$/, '.previous.log')); } catch { /* first run */ }
try { fs.writeFileSync(diagFile, `Deckhand ${app.getVersion()} ${new Date().toISOString()} SteamGameId=${process.env.SteamGameId || '-'} SteamAppId=${process.env.SteamAppId || '-'} XDG_SESSION_TYPE=${process.env.XDG_SESSION_TYPE || '-'} im=${STEAM_IM || '-'}\n`); } catch {}
const diag = (line) => { try { fs.appendFileSync(diagFile, `${new Date().toISOString().slice(11, 19)} ${line}\n`); } catch { /* no log */ } };
// Why Deckhand ended, for the log.
let quitReason = '';
process.on('uncaughtException', (err) => diag(`main error: ${err?.stack || err}`));
process.on('unhandledRejection', (err) => diag(`main promise error: ${err?.stack || err}`));
for (const sig of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.on(sig, () => { quitReason = quitReason || `signal ${sig}`; app.quit(); });
app.on('child-process-gone', (_e, d) => diag(`child process gone: ${d.type} ${d.reason} code=${d.exitCode}${d.name ? ` ${d.name}` : ''}`));
ipcMain.on('diag:log', (_e, line) => { try { fs.appendFileSync(diagFile, `${(performance.now() / 1000).toFixed(2)} ${line}\n`); } catch {} });
ipcMain.on('app:toggle-fullscreen', () => win && win.setFullScreen(!win.isFullScreen()));
ipcMain.on('app:open-config', () => shell.openPath(configPath()));

// ---------------------------------------------------------------- direct controller
// deckpad.py streams the Deck's own HID reports (see that file for why).
let padChild = null;
let padStatus = { device: null, error: 'starting' };
const { parse: parsePad } = require('./deckpad');

function startPad() {
  if (config.directInput === false || process.platform !== 'linux') { padStatus = { device: null, error: 'disabled' }; return; }
  padChild = spawn('python3', [PAD_HELPER], { stdio: ['pipe', 'pipe', 'pipe'] });
  let pending = Buffer.alloc(0);
  padChild.stdout.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 64) { send('pad:state', parsePad(Buffer.from(pending.subarray(0, 64)))); pending = pending.subarray(64); }
  });
  padChild.stderr.on('data', (b) => {
    for (const line of String(b).trim().split('\n')) {
      padStatus = line.startsWith('device ') ? { device: line.slice(7), error: null } : { device: null, error: line.replace(/^error /, '') };
      send('pad:status', padStatus);
      try { fs.appendFileSync(diagFile, `pad ${line}\n`); } catch {}
    }
  });
  padChild.on('exit', () => { padChild = null; padStatus = { device: null, error: 'helper exited' }; send('pad:status', padStatus); });
  padChild.on('error', () => {});
}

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

// Keeps the screen on while Deckhand is open: reading, talking and waiting for Claude involve
// no keyboard or mouse input, so the desktop's idle timer would otherwise dim and blank it.
// Uses the desktop's own inhibit (org.freedesktop.ScreenSaver); released when Deckhand quits.
// Keeps the screen on (and the Deck awake) while you use Deckhand or Claude is working, then
// lets the system's own timers take over after keepScreenOnMinutes without either. Needed because
// controller input read directly doesn't count as activity for the desktop's idle timer.
let awakeId = null;
let lastActive = Date.now();
function keepAwake() {
  if (config.keepScreenOn === false || SELFTEST) return;
  const minutes = Number(config.keepScreenOnMinutes) > 0 ? Number(config.keepScreenOnMinutes) : 15;
  const log = (line) => { try { fs.appendFileSync(diagFile, `${line}\n`); } catch { /* no log */ } };
  const check = () => {
    const want = Date.now() - lastActive < minutes * 60000;
    try {
      if (want && awakeId === null) { awakeId = powerSaveBlocker.start('prevent-display-sleep'); log(`keep screen on: ${powerSaveBlocker.isStarted(awakeId)}`); }
      else if (!want && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null; log(`keep screen on: released after ${minutes} min idle`); }
    } catch (err) { log(`keep screen on failed: ${err.message}`); }
  };
  ipcMain.on('app:activity', () => { lastActive = Date.now(); if (awakeId === null) check(); });
  setInterval(check, 30000);
  check();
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
    backgroundColor: '#282c33',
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
  win.on('close', () => { quitReason = quitReason || 'window closed (by the desktop or Steam)'; });
  // A crashed page is logged and reloaded instead of leaving a blank window.
  win.webContents.on('render-process-gone', (_e, d) => {
    diag(`window process gone: ${d.reason} code=${d.exitCode}`);
    if (d.reason !== 'clean-exit' && !win.isDestroyed()) setTimeout(() => { if (!win.isDestroyed()) win.webContents.reload(); }, 500);
  });
  // Never navigate away from the app; open links in the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => { openUrl(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); openUrl(url); } });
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
  loadProfiles();
  serveApp();
  const allow = new Set(['media', 'microphone']);
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(allow.has(perm)));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => allow.has(perm));
  createWindow();
  startPad();
  keepAwake();
});

app.on('window-all-closed', () => { quitReason = quitReason || 'window closed'; app.quit(); });
app.on('will-quit', () => diag('will-quit'));
app.on('quit', (e, code) => diag(`quit (code ${code})`));
let quitWatchdog;
app.on('before-quit', () => {
  // Quitting has once hung for minutes in Game Mode, leaving Steam stuck on "running". If the
  // normal quit hasn't finished within 3 s, exit anyway.
  if (!quitWatchdog) quitWatchdog = setTimeout(() => { diag('quit took over 3 s: exiting'); app.exit(0); }, 3000);
  diag(`quitting: ${quitReason || 'app quit'}`); padChild?.kill(); for (const { child } of sessions.values()) child.kill('SIGHUP'); });
