// Deckhand UI: sessions, controller actions, overlays.
import { Input } from './gamepad.js';
import { sfx, setSoundMode } from './fx.js';
import { Voice } from './voice.js';
import { deckMap, STEPS } from './tutorial.js';
import { THEMES } from './themes.js';

const deck = window.deck || (await import('./mock-bridge.js')).createMockDeck();
const $ = (id) => document.getElementById(id);
const config = await deck.getConfig();
const SOUND_MODES = ['all', 'chimes', 'off'];
const SOUND_NAME = { all: 'on', chimes: 'chimes only', off: 'off' };
let soundMode = localStorage.getItem('deckhand.sounds') || (config.sounds === false ? 'off' : 'all');
if (!SOUND_MODES.includes(soundMode)) soundMode = 'all';
setSoundMode(soundMode);
function cycleSounds(dir) {
  soundMode = SOUND_MODES[(SOUND_MODES.indexOf(soundMode) + dir + SOUND_MODES.length) % SOUND_MODES.length];
  setSoundMode(soundMode);
  try { localStorage.setItem('deckhand.sounds', soundMode); } catch { /* private mode */ }
  sfx(soundMode === 'chimes' ? 'done' : 'select'); // a sample of what stays on
}
const params = new URLSearchParams(location.search);

// ------------------------------------------------------------------ profiles
// Work and personal (or more) kept apart: each profile has its own Claude account, project
// folders and browser. Home shows one profile at a time; tabs of every profile stay open, each
// marked with its profile's colour.
let PROFILES = config.profiles?.length ? config.profiles : [{ id: 'personal', name: 'Personal', color: '#56b6c2', isDefault: true, browser: [], browserLabel: 'system default', signedIn: true }];
const multi = () => PROFILES.length > 1;
const profileOf = (id) => PROFILES.find((p) => p.id === id) || PROFILES[0];
let BROWSERS = [];
const loadBrowsers = async () => { BROWSERS = (await deck.profileBrowsers?.().catch(() => null)) || []; };
// A small coloured name tag, only when there is more than one profile.
const ptag = (id, always = false) => (multi() && (always || !profileOf(id).isDefault) ? `<span class="ptag" style="--pc:${profileOf(id).color}">${esc(profileOf(id).name)}</span>` : '');

const S = {
  sessions: [],
  active: -1,
  overlay: null,
  stack: [],             // screens to return to when the current overlay closes
  focus: 0,
  wheelSel: -1,
  ringMode: 'l2',        // hold L2 + left stick
  circ: { prev: null, t: 0, acc: 0, homeAcc: 0, tutAcc: 0, hideAt: 0 },
  selectCombo: false,
  fontSize: +(localStorage.getItem('deckhand.fontSize') || 0) || config.fontSize || 15,
  theme: localStorage.getItem('deckhand.theme') || config.theme || 'One Dark',
  zoom: +(localStorage.getItem('deckhand.zoom') || 0) || 1,
  usagePanel: (localStorage.getItem('deckhand.usagePanel') ?? String(config.usagePanel !== false)) === 'true',
  limitsBy: {}, // profile id -> rate_limits from its newest status update: they're per account
  prof: '', // the profile Home shows
  comp: { listening: false, busy: false, fresh: false, purpose: 'prompt', target: null, key: 'R2' },
  tut: { i: 0, got: new Set(), busy: false, listening: false, voiceFailed: false },
  wheelPractice: false,
  voiceState: config.voice?.enabled ? 'idle' : 'off',
  askFocus: 0,
  ch: null,              // Changes view state
  git: new Map(),        // cwd -> { at, data }
};

// ------------------------------------------------------------------ glyphs + hints
const DPAD = '<svg viewBox="0 0 24 24"><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z"/></svg>';
const GLYPH = { START: '☰', SELECT: '⧉', LPAD: 'LP', RPAD: 'RP', LP: 'LP', RP: 'RP' };
function glyph(k) {
  if (k === 'A' || k === 'B' || k === 'X' || k === 'Y') return `<span class="k round">${k}</span>`;
  if (k === 'DPAD') return `<span class="k">${DPAD}</span>`;
  return `<span class="k">${GLYPH[k] || k}</span>`;
}
const hint = (keys, label, btn) =>
  `<span class="hint" ${btn ? `data-btn="${btn}"` : ''}>${[].concat(keys).map(glyph).join('')}${label}</span>`;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tilde = (p) => String(p || '').replace(/^\/home\/[^/]+|^\/var\/home\/[^/]+/, '~');

// ------------------------------------------------------------------ terminal theme
// Zed "One Dark" terminal colours (black lifted a little so it stays visible on the background).
// Appearance: Zed's themes and the text size, chosen on Home (More) and remembered.
function themeByName(n) { return THEMES.find((t) => t.name === n) || THEMES[0]; }
function hex(c) { const v = parseInt(String(c).slice(1, 7), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
function near(a, b) { const x = hex(a), y = hex(b); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) < 60; }
function termTheme(t) {
  const x = { ...t.term };
  // Some themes give ANSI black the background colour: lift it so dim text stays readable.
  if (near(x.black, x.background)) x.black = near(x.brightBlack, x.background) ? x.foreground : x.brightBlack;
  if (near(x.white, x.background)) x.white = x.foreground;
  if (near(x.brightWhite, x.background)) x.brightWhite = x.foreground;
  return x;
}
function applyTheme(name, announce = false) {
  const t = themeByName(name);
  S.theme = t.name;
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(t.ui)) root.setProperty(`--${k}`, v);
  root.setProperty('--strong', t.light ? '#000000' : '#ffffff');
  document.body.classList.toggle('light', t.light);
  for (const s of S.sessions) s.term.options.theme = termTheme(t);
  try { localStorage.setItem('deckhand.theme', t.name); } catch { /* private mode */ }
  if (announce) toast(`Theme: ${t.name}`);
}
// Sizes: each one is laid out for the Deck's 1280×800 screen. The terminal grows most, so the
// conversation stays the focus; the chrome grows a little, and the side panel keeps about the
// same width on screen and turns compact, so the extra room goes to the terminal.
const SIZES = [
  { name: 'Medium', zoom: 1, term: 15, panel: 290 },
  { name: 'Large', zoom: 1.1, term: 18, panel: 252 },
  { name: 'Extra large', zoom: 1.2, term: 21, panel: 234, compact: true },
  { name: 'Huge', zoom: 1.3, term: 24, panel: 222, compact: true },
];
function sizeIndex() {
  const saved = localStorage.getItem('deckhand.size');
  if (saved !== null && SIZES[+saved]) return +saved;
  // From the old percentage sizes: the nearest preset.
  const z = S.zoom || 1;
  return SIZES.reduce((best, x, k) => (Math.abs(x.zoom - z) < Math.abs(SIZES[best].zoom - z) ? k : best), 0);
}
function applyZoom(z) {
  S.zoom = z;
  if (deck.setZoom) deck.setZoom(z);
  else document.documentElement.style.zoom = String(z);
  try { localStorage.setItem('deckhand.zoom', String(z)); } catch { /* private mode */ }
}
function applySize(i, setTerminal = true) {
  const x = SIZES[i];
  S.size = i;
  applyZoom(x.zoom);
  document.documentElement.style.setProperty('--panel', `${x.panel}px`);
  document.body.classList.toggle('compact', !!x.compact);
  if (setTerminal) {
    // The terminal's font is in page pixels, which the zoom scales: aim for x.term on screen.
    S.fontSize = Math.round(x.term / x.zoom);
    for (const s of S.sessions) { s.term.options.fontSize = S.fontSize; s.fit.fit(); }
    try { localStorage.setItem('deckhand.fontSize', String(S.fontSize)); } catch { /* private mode */ }
  }
  try { localStorage.setItem('deckhand.size', String(i)); } catch { /* private mode */ }
  if (S.overlay === 'help') requestAnimationFrame(fitHelp);
}
function stepZoom(dir) {
  const next = Math.max(0, Math.min(SIZES.length - 1, S.size + dir));
  if (next === S.size) { toast(dir > 0 ? 'Already the largest size' : 'Already the smallest size'); return; }
  applySize(next);
  toast(`Size: ${SIZES[next].name}`);
}
function cycleTheme(dir) {
  const i = THEMES.findIndex((t) => t.name === S.theme);
  applyTheme(THEMES[(i + dir + THEMES.length) % THEMES.length].name, true);
}

applyTheme(S.theme);
applySize(sizeIndex(), localStorage.getItem('deckhand.size') === null && !localStorage.getItem('deckhand.fontSize'));

// ------------------------------------------------------------------ sessions
const KEYS = { ENTER: '\r', ESC: '\x1b', TAB: '\t', SHIFT_TAB: '\x1b[Z' };
const ARROWS = { UP: 'A', DOWN: 'B', RIGHT: 'C', LEFT: 'D' };
const active = () => S.sessions[S.active] || null;

function arrowSeq(s, dir) {
  const app = s.term.modes?.applicationCursorKeysMode;
  return (app ? '\x1bO' : '\x1b[') + ARROWS[dir];
}

async function openSession({ cwd, kind = 'claude', prompt, thread, web, typeOnly = false, profile = S.prof } = {}) {
  const pane = document.createElement('div');
  pane.className = 'term-pane';
  const host = document.createElement('div');
  host.className = 'term-host';
  pane.append(host);
  $('terms').append(pane);
  document.body.classList.remove('no-tabs');

  const term = new Terminal({
    fontFamily: '"Lilex Variable", Lilex, "JetBrains Mono", monospace',
    fontSize: S.fontSize,
    lineHeight: 1.2,
    letterSpacing: 0,
    cursorBlink: true,
    cursorStyle: 'bar',
    allowProposedApi: true,
    scrollback: 20000,
    smoothScrollDuration: 60,
    theme: termTheme(themeByName(S.theme)),
    // Links Claude prints as terminal hyperlinks (OSC 8): tap or click to open in the browser.
    linkHandler: { activate: (_e, uri) => openLink(uri), allowNonHttpProtocols: false },
  });
  // Plain URLs, including long ones that wrap over several lines (Claude's sign-in link).
  if (window.WebLinksAddon) term.loadAddon(new WebLinksAddon.WebLinksAddon((_e, uri) => openLink(uri)));
  // Claude Code's "ctrl+b to run in background": click it (right trackpad) to do just that.
  term.registerLinkProvider({
    provideLinks(y, cb) {
      const line = term.buffer.active.getLine(y - 1)?.translateToString(true) || '';
      const m = /ctrl\+b to run in background/i.exec(line);
      if (!m) return cb(undefined);
      cb([{ text: m[0], range: { start: { x: m.index + 1, y }, end: { x: m.index + m[0].length, y } }, decorations: { underline: true, pointerCursor: true }, activate: () => toBackground(S.sessions.find((x) => x.term === term)) }]);
    },
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new Unicode11Addon.Unicode11Addon());
  term.unicode.activeVersion = '11';
  term.open(host);
  try {
    const gl = new WebglAddon.WebglAddon();
    gl.onContextLoss(() => gl.dispose());
    term.loadAddon(gl);
  } catch { /* DOM renderer fallback */ }
  await document.fonts.ready;
  fit.fit();

  const res = await deck.createSession({ cwd, kind, cols: term.cols, rows: term.rows, resume: thread ? { id: thread.id, file: thread.file } : undefined, web, profile });
  if (!res || res.error) {
    term.dispose();
    pane.remove();
    if (!S.sessions.length) document.body.classList.add('no-tabs');
    toast(res?.error === 'claude-not-found' ? `Claude Code not found (${res.command}). Open a shell from Home to install it.`
      : res?.error === 'resume' ? `Could not continue that conversation: ${res.message}` : res?.error === 'web' ? res.message : 'Could not start the session', true);
    return null;
  }
  const short = (t) => (t.length > 28 ? `${t.slice(0, 27)}…` : t);
  const s = { id: res.id, name: kind === 'shell' ? `shell · ${res.name}` : thread ? short(thread.title) : web ? 'on the web' : res.name, threadId: thread?.id, title: thread?.title, cwd: res.cwd, kind, profile: res.profile || PROFILES[0].id, term, fit, pane, status: 'idle', scanTimer: 0, scroll: 0, lastPrompt: '', pending: prompt || '', pendingTypeOnly: typeOnly, pendingTimer: 0, ask: null };
  term.onData((d) => deck.write(s.id, d));
  term.onResize(({ cols, rows }) => deck.resize(s.id, cols, rows));
  term.onBell(() => { if (active() !== s) toast(`${s.name} wants your attention`); pad.rumble(0.5, 0.7, 160); sfx('ask'); });
  S.sessions.push(s);
  activate(S.sessions.length - 1);
  return s;
}

function openLink(uri) {
  if (!/^https?:\/\//i.test(uri)) return;
  // In the browser of the profile the tab belongs to (links are clicked in the tab in front).
  const p = profileOf(active()?.profile);
  deck.openUrl(uri, p.id);
  toast(multi() ? `Opening the link in ${p.name}’s browser…` : 'Opening the link in your browser…');
}

function byId(id) { return S.sessions.find((s) => s.id === id); }

// Goes to the Claude session for a folder, starting one if needed. prompt: sent once ready.
async function goSession(cwd, prompt) {
  const i = S.sessions.findIndex((s) => s.cwd === cwd && s.kind === 'claude' && s.status !== 'exited');
  closeOverlay(true);
  if (i >= 0) { activate(i); if (prompt) sendText(prompt); return; }
  await openSession({ cwd, prompt });
}

deck.onData((id, bytes) => {
  const s = byId(id);
  if (!s) return;
  s.term.write(bytes);
  clearTimeout(s.scanTimer);
  s.scanTimer = setTimeout(() => scan(s), 140);
  if (s.pending) {
    // A new Claude session: send the queued prompt once its startup output has settled.
    clearTimeout(s.pendingTimer);
    s.pendingTimer = setTimeout(() => { const p = s.pending; s.pending = ''; if (p) sendText(p, !s.pendingTypeOnly, s); }, 1500);
  }
});

deck.onExit((id, code) => {
  const s = byId(id);
  if (!s) return;
  s.status = 'exited';
  s.ask = null;
  s.term.write(`\r\n\x1b[38;5;245m── session ended (code ${code ?? '?'}) · ☰ for home, B closes this tab ──\x1b[0m\r\n`);
  renderTabs();
  renderAsk();
});

// Heuristics over the visible screen. They only change hints, cards, sounds and rumble;
// every button still sends the same keys, so a missed match never blocks you.
const WORKING_RE = /esc to interrupt/i;
// Claude Code offers to move a long-running command to the background with Ctrl+B.
const BG_RE = /ctrl\+b to run in background/i;
const toBackground = (s) => { if (s) { deck.write(s.id, '\x02'); sfx('select'); toast('Moved to the background'); } };
const OPTION_LINE = /^\s*[│|]?\s*([❯›>])?\s*(\d+)[.)]\s+(.*\S)\s*[│|]?\s*$/;

function screenLines(s, n = 40) {
  const b = s.term.buffer.active;
  const end = b.baseY + s.term.rows;
  const out = [];
  for (let i = Math.max(0, end - n); i < end; i++) out.push(b.getLine(i)?.translateToString(true) ?? '');
  return out;
}

// Finds Claude Code's select prompt: a question line, then numbered options, one marked ❯.
function parseAsk(lines) {
  let opts = [], cursor = -1, qi = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = OPTION_LINE.exec(lines[i]);
    if (m) {
      opts.unshift({ n: +m[2], label: m[3].replace(/\s+[│|]$/, '').trim() });
      if (m[1]) cursor = +m[2];
      continue;
    }
    if (opts.length && /\S/.test(lines[i])) {
      if (/\?\s*[│|]?\s*$/.test(lines[i])) { qi = i; break; }
      if (opts.length) { opts = []; cursor = -1; } // numbered text that isn't a prompt
    }
  }
  if (qi < 0 || opts.length < 2 || cursor < 0 || opts[0].n !== 1) return null;
  const clean = (t) => t.replace(/[│╭╮╰╯─●⏺]/g, '').trim();
  // Prefer the tool line above the question ("Update(src/x.ts)", "Bash command"…).
  let what = '';
  for (let i = qi - 1; i >= Math.max(0, qi - 24); i--) {
    const t = clean(lines[i]);
    if (/^(Bash|Edit|Write|Update|Create|Read|Fetch|Web|Delete|Run|MCP|Search|Grep|Glob|Task)\b/i.test(t) && t.length < 100) { what = t; break; }
  }
  return { question: clean(lines[qi]), options: opts, cursor, what };
}

function scan(s) {
  if (s.status === 'exited') return;
  const lines = screenLines(s);
  const ask = parseAsk(lines);
  const text = lines.join('\n');
  const next = ask ? 'asking' : WORKING_RE.test(text) ? 'working' : 'idle';
  const prev = s.status;
  const askChanged = JSON.stringify(ask) !== JSON.stringify(s.ask);
  s.ask = ask;
  const canBg = next === 'working' && BG_RE.test(text);
  if (canBg !== !!s.canBg) { s.canBg = canBg; if (s === active()) renderHud(); }
  if (askChanged && ask) S.askFocus = ask.options.findIndex((o) => o.n === ask.cursor);
  if (next !== prev) {
    s.status = next;
    if (next === 'working' && prev !== 'asking') s.workSince = Date.now();
    renderUsage(); // other tabs that wait or work are listed in the panel too
    if (next === 'asking') {
      sfx('ask');
      if (config.rumble !== false) pad.rumble(0.55, 0.8, 200);
      if (active() !== s) toast(`${s.name}: Claude is asking for permission`);
      // Still waiting a minute later: one reminder.
      clearTimeout(s.askRemind);
      s.askRemind = setTimeout(() => { if (s.status === 'asking') { sfx('ask'); toast(`${s.name}: Claude is still waiting for you`); } }, 60000);
    } else if (prev === 'working' && next === 'idle') {
      // The done chime waits 1.5 s, so a pause between Claude's steps doesn't ring it, and
      // skips work that took under 3 s.
      const since = s.workSince || Date.now();
      clearTimeout(s.doneTimer);
      s.doneTimer = setTimeout(() => {
        if (s.status !== 'idle' || Date.now() - since < 4500) return;
        sfx('done');
        if (config.rumble !== false) pad.rumble(0.25, 0.5, 110);
        if (active() !== s) toast(`${s.name}: Claude finished`);
      }, 1500);
      S.git.delete(s.cwd);
    }
    if (next !== 'asking') clearTimeout(s.askRemind);
    renderTabs();
  }
  if (askChanged || next !== prev) renderAsk();
}

function activate(i) {
  if (!S.sessions.length) { S.active = -1; document.body.classList.add('no-tabs'); renderTabs(); renderHud(); renderAsk(); renderCrumb(); renderUsage(); return; }
  S.active = (i + S.sessions.length) % S.sessions.length;
  S.sessions.forEach((s, j) => s.pane.classList.toggle('active', j === S.active));
  const s = active();
  requestAnimationFrame(() => { s.fit.fit(); if (!S.overlay) s.term.focus(); });
  renderTabs();
  renderHud();
  renderAsk();
  renderCrumb();
  renderUsage();
  gitFor(s.cwd).then(async () => { renderCrumb(); renderUsage(); await loadGithub(s); renderUsage(); });
  loadActivity(s);
}

// ------------------------------------------------------------------ side panel
deck.onSessionStatus?.((id, data) => {
  const s = byId(id);
  if (!s || !data) return;
  s.info = data;
  if (data.rate_limits && Object.keys(data.rate_limits).length) S.limitsBy[s.profile] = { ...data.rate_limits, at: Date.now() };
  if (s === active()) renderUsage();
});

function level(p) { return p >= 85 ? 'hi' : p >= 60 ? 'mid' : ''; }
function untilText(epoch) {
  const ms = epoch * 1000 - Date.now();
  if (!(ms > 0)) return 'resetting now';
  const m = Math.round(ms / 60000);
  const at = new Date(epoch * 1000);
  const clock = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = ms > 20 * 3600e3 ? `${at.toLocaleDateString([], { weekday: 'short' })} ` : '';
  const left = m < 60 ? `${m}m` : m < 2880 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  return `resets in ${left} · ${day}${clock}`;
}
function meter(label, pct, sub, note = '') {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return `<div class="w"><div class="lbl">${label}<b>${p}%</b></div><div class="bar"><i class="${level(p)}" style="width:${p}%"></i></div><div class="sub">${sub}</div>${note ? `<div class="note">${note}</div>` : ''}</div>`;
}
const kTok = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`);

// Side panel: everything about the open tab at a glance. Project and branch, what Claude is doing,
// what is left of context and plan limits, git, other tabs that need you, and at the bottom any
// problem, the battery and the clock.
function dur(ms) {
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}
// 9s, 1m 40s, 2h 5m: a running clock.
function clock(ms) {
  const t = Math.max(0, Math.round(ms / 1000));
  if (t < 60) return `${t}s`;
  if (t < 3600) return `${Math.floor(t / 60)}m${t % 60 ? ` ${t % 60}s` : ''}`;
  return `${Math.floor(t / 3600)}h ${Math.floor((t % 3600) / 60)}m`;
}
// How long ago: now, 40s, 3m, 2h.
const sinceText = (ms) => (ms < 10e3 ? 'now' : ms < 60e3 ? `${Math.round(ms / 1000)}s ago` : ms < 3600e3 ? `${Math.round(ms / 60e3)}m ago` : `${Math.round(ms / 3600e3)}h ago`);
// The times in the panel tick every second without redrawing it.
setInterval(() => {
  const now = Date.now();
  document.querySelectorAll('#usage-body [data-since]').forEach((el) => { el.textContent = clock(now - +el.dataset.since); });
  document.querySelectorAll('#usage-body [data-ago]').forEach((el) => { el.textContent = sinceText(now - +el.dataset.ago); });
}, 1000);
const STEP_VERB = { Read: 'Read', Edit: 'Edit', MultiEdit: 'Edit', Write: 'Write', NotebookEdit: 'Edit', Grep: 'Search', Glob: 'Find', WebFetch: 'Fetch', WebSearch: 'Search web', Agent: 'Agent', Task: 'Agent', Skill: 'Skill' };
function stepRow(t, working) {
  const running = !t.end && working;
  const state = running ? 'run' : t.err ? 'err' : !t.end ? 'stop' : 'ok';
  const icon = { run: '<i class="sspin"></i>', err: '✕', stop: '–', ok: '✓' }[state];
  const text = t.tool === 'Bash' ? `<span class="sc">${esc(t.desc || t.what)}</span>`
    : `<b>${esc(STEP_VERB[t.tool] || t.tool.replace(/^mcp__[^_]+__/, ''))}</b> ${esc(t.what)}`;
  const time = running ? `<span class="n" data-since="${t.at}">${clock(Date.now() - t.at)}</span>`
    : t.end ? `<span class="n" data-ago="${t.end}">${sinceText(Date.now() - t.end)}</span>` : '<span class="n">stopped</span>';
  return `<div class="${state}"><span class="si">${icon}</span><span class="stx">${text}</span>${time}</div>`;
}
async function loadActivity(s) {
  if (!deck.sessionActivity || !s || s.kind !== 'claude') return;
  const a = await deck.sessionActivity(s.id).catch(() => null);
  if (a) { s.plan = a.plan; s.recent = a.recent || []; s.background = a.background || []; }
  if (s === active()) renderUsage();
}
// Pull request and CI of the branch; the main process asks GitHub at most every 90 s.
async function loadGithub(s) {
  const branch = S.git.get(s.cwd)?.data?.branch;
  if (!deck.githubStatus || !branch) { s.gh = null; return; }
  s.gh = await deck.githubStatus(s.cwd, branch).catch(() => s.gh);
}

// A ring that shows what is left: full when nothing is used. Colour by how much is used.
function ring(label, used, sub) {
  const u = Math.max(0, Math.min(100, Math.round(used)));
  const left = 100 - u, C = 2 * Math.PI * 26;
  return `<div class="ring-w"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" class="rt"/><circle cx="32" cy="32" r="26" class="rf ${level(u)}" stroke-dasharray="${(C * left) / 100} ${C}" transform="rotate(-90 32 32)"/><text x="32" y="37">${left}%</text></svg><b>${label}</b><span>${sub}</span></div>`;
}
function resetShort(epoch) { return untilText(epoch).replace(/^resets in /, '↻ ').replace(/ · .*$/, '').replace(/^resetting now$/, '↻ now'); }

function gitCard(g, gh) {
  let h = '';
  // Badges like the ones on GitHub: checks, pull request, and sync with the remote.
  const badge = (k, v, c) => `<span class="gb"><span class="bk">${k}</span><span class="bv ${c}">${v}</span></span>`;
  const b = [];
  if (gh?.ci) b.push(badge('CI', gh.ci.state === 'fail' ? (gh.ci.failed > 1 ? `${gh.ci.failed} failing` : 'failing') : gh.ci.state === 'pass' ? 'passing' : 'running', gh.ci.state));
  if (gh?.pr) b.push(badge('PR', `#${gh.pr.number} ${gh.pr.draft ? 'draft' : 'open'}`, gh.pr.draft ? 'draft' : 'open'));
  if (g.upstream === false) b.push(badge('remote', 'not pushed', 'idle'));
  else if (g.ahead || g.behind) b.push(badge('sync', [g.ahead ? `↑${g.ahead}` : '', g.behind ? `↓${g.behind}` : ''].filter(Boolean).join(' '), 'open'));
  else if (g.upstream) b.push(badge('sync', 'up to date', 'pass'));
  if (b.length) h += `<div class="badges">${b.join('')}</div>`;
  if (gh?.pr) h += `<div class="gpr">${esc(gh.pr.title)}</div>`;
  const files = g.files || [];
  if (files.length) {
    const add = g.add || 0, del = g.del || 0, tot = Math.max(1, add + del);
    h += `<div class="gsum"><span>${files.length} changed</span><span class="add">+${add}</span><span class="del">−${del}</span></div>
      <div class="gbar"><i class="a" style="width:${(add / tot) * 100}%"></i><i class="d" style="width:${(del / tot) * 100}%"></i></div>`;
    const KIND = { '?': 'new', A: 'new', D: 'gone', R: 'moved', M: 'edit' };
    h += `<div class="gfiles">${files.slice(0, 5).map((f) => {
      const parts = f.path.split('/');
      const name = parts.pop();
      return `<div><i class="gk ${KIND[f.status] || 'edit'}"></i><span class="fn">${esc(name)}</span><span class="dir">${esc(parts.slice(-2).join('/'))}</span></div>`;
    }).join('')}</div>`;
    if (files.length > 5) h += `<div class="more">and ${files.length - 5} more · ${glyph('L5')} to review</div>`;
    else h += `<div class="more">${glyph('L5')} to review</div>`;
  } else {
    h += `<div class="gclean">✓ nothing uncommitted</div>`;
    if (g.lastCommit) h += `<div class="glast"><span class="t">${esc(g.lastCommit.subject)}</span><span class="dim">${esc(g.lastCommit.when.replace(/ ago$/, ''))}</span></div>`;
  }
  return h;
}

// Screens that cover the whole stage, panel included.
const FULL_SCREENS = new Set(['home', 'changes', 'help', 'tutorial']);
const PLAN_ICON = { completed: '✓', in_progress: '●', pending: '○' };

function renderUsage() {
  const el = $('usage');
  const s = active();
  const show = !!(S.usagePanel && s);
  document.body.classList.toggle('has-usage', show);
  el.hidden = !show;
  // The panel's width is kept under full screens, so the terminal is not resized each time Home opens.
  (show && !FULL_SCREENS.has(S.overlay) ? $('usage-foot') : $('hud-sys')).append($('sys'));
  if (!show) return;
  const d = s.info;
  const g = S.git.get(s.cwd)?.data;
  const sec = (label, body, right = '', cls = '') => `<div class="w ${cls}"><div class="lbl">${label}${right ? `<b class="small">${right}</b>` : ''}</div>${body}</div>`;
  let html = '';

  // Where, and what Claude is doing.
  const state = s.kind !== 'claude' ? ['', 'shell']
    : s.status === 'asking' ? ['y', 'needs you']
      : s.status === 'working' ? ['b', `working${s.workSince ? ` · ${dur(Date.now() - s.workSince).replace(/^0m$/, '<1m')}` : ''}`]
        : s.status === 'exited' ? ['', 'session ended'] : ['g', 'ready'];
  html += `<div class="w head"><div class="proj">${esc(s.cwd.split('/').pop() || s.cwd)}${ptag(s.profile, true)}</div>
    <div class="where">${esc(tilde(s.cwd).replace(/\/[^/]+$/, '') || '~')}</div>
    <div class="state ${state[0]}"><i></i>${state[1]}</div></div>`;

  // Other tabs: a question waiting for you comes first, with what Claude asks.
  const others = S.sessions.filter((o) => o !== s && o.kind === 'claude' && (o.status === 'asking' || o.status === 'working'))
    .sort((a, b) => (a.status === 'asking' ? 0 : 1) - (b.status === 'asking' ? 0 : 1));
  if (others.length) {
    html += sec('other tabs', `<div class="acts">${others.map((o) => `<div class="${o.status === 'asking' ? 'waiting' : ''}"><span class="dotc ${o.status}"></span><span class="what">${esc(o.name)}${o.status === 'asking' && o.ask?.question ? `<small>${esc(o.ask.question)}</small>` : ''}</span><span class="n ${o.status === 'asking' ? 'y' : ''}">${o.status === 'asking' ? 'waiting' : 'working'}</span></div>`).join('')}</div>`, `${glyph('L1')}${glyph('R1')}`);
  }

  // Claude's to-do list. Long lists fold the finished steps into one line.
  const plan = s.kind === 'claude' ? s.plan?.items : null;
  if (plan?.length) {
    const done = plan.filter((t) => t.state === 'completed').length;
    const fold = plan.length > 6 && done > 0;
    const rows = (fold ? plan.filter((t) => t.state !== 'completed') : plan).map((t) =>
      `<div class="${t.state}"><span class="pi">${PLAN_ICON[t.state] || '○'}</span><span class="pt">${esc(t.state === 'in_progress' && t.active ? t.active : t.text)}</span></div>`).join('');
    html += sec('plan', `<div class="plan">${fold ? `<div class="completed"><span class="pi">✓</span><span class="pt">${done} done</span></div>` : ''}${rows}</div>`, `${done} / ${plan.length}`);
  }

  // What is left: context, 5-hour and weekly limits as three rings on one line.
  if (s.kind === 'claude') {
    const cw = d?.context_window, L = S.limitsBy[s.profile];
    const rings = [];
    if (cw && typeof cw.used_percentage === 'number') rings.push(ring('context', cw.used_percentage, cw.context_window_size && cw.total_input_tokens != null ? `${kTok(cw.context_window_size - cw.total_input_tokens)} free` : ''));
    if (L?.five_hour) rings.push(ring('5-hour', L.five_hour.used_percentage, resetShort(L.five_hour.resets_at)));
    if (L?.seven_day) rings.push(ring('weekly', L.seven_day.used_percentage, resetShort(L.seven_day.resets_at)));
    const model = d?.model ? `${esc(d.model.display_name || d.model.id || '')}${d.effort?.level || typeof d.effort === 'string' ? ` · ${esc(d.effort.level || d.effort)}` : ''}` : '';
    html += sec('left', rings.length ? `<div class="rings">${rings.join('')}</div>${cw?.used_percentage >= 80 ? '<div class="note">Context nearly full: Claude will compact soon.</div>' : ''}`
      : '<div class="note">Shows after Claude’s first reply.</div>', model);
  }

  // Git: branch and sync, pull request and checks, and what is uncommitted.
  if (g?.git) html += sec('git', gitCard(g, s.gh), g.branch ? `⎇ ${esc(g.branch)}` : '', 'git');

  // Commands Claude runs in the background (its own, or ones you sent there with ⧉ + A).
  const bgs = s.kind === 'claude' ? (s.background || []).filter((t) => t.state === 'running' || Date.now() - t.end < 15 * 60e3) : [];
  if (bgs.length) {
    const running = bgs.filter((t) => t.state === 'running').length;
    html += sec('background', `<div class="steps">${bgs.map((t) => `<div class="${t.state === 'running' ? 'run' : t.state === 'failed' ? 'err' : 'ok'}"><span class="si">${t.state === 'running' ? '<i class="sspin"></i>' : t.state === 'failed' ? '✕' : '✓'}</span><span class="stx"><span class="sc">${esc(t.desc || t.what)}</span></span>${t.state === 'running' ? `<span class="n" data-since="${t.at}">${clock(Date.now() - t.at)}</span>` : `<span class="n">${t.state === 'failed' ? 'failed' : 'done'} · <span data-ago="${t.end}">${sinceText(Date.now() - t.end)}</span></span>`}</div>`).join('')}</div>`, running ? `${running} running` : '', 'bg');
  }

  // Claude's latest steps, newest first. The panel drops them first when space runs out.
  const steps = s.kind === 'claude' ? (s.recent || []).filter((t) => !t.bg) : [];
  if (steps.length) html += sec('steps', `<div class="steps">${steps.map((t) => stepRow(t, s.status === 'working')).join('')}</div>`, '', 'stepsw');

  const body = $('usage-body');
  body.innerHTML = html;
  // Never a scrollbar: drop changed files, then whole sections from the bottom, until it fits.
  const over = () => body.scrollHeight > body.clientHeight + 1;
  for (let guard = 0; over() && guard < 40; guard++) {
    const step = body.querySelector('.stepsw .steps > div:last-child');
    if (step && body.querySelectorAll('.stepsw .steps > div').length > 2) { step.remove(); continue; }
    const row = body.querySelector('.git .gfiles > div:last-child');
    if (row && body.querySelectorAll('.git .gfiles > div').length > 1) { row.remove(); continue; }
    const last = body.lastElementChild;
    if (!last || last.classList.contains('head') || body.children.length <= 2) break;
    last.remove();
  }
}

// Keeps the panel current: changes, Claude's actions and its plan every 5 s while it is shown.
setInterval(async () => {
  const s = active();
  if (document.hidden || !S.usagePanel || !s) return;
  await gitFor(s.cwd, 4500);
  if (s.kind === 'claude') await loadActivity(s);
  await loadGithub(s);
  renderUsage();
}, 5000);
function toggleUsage() {
  S.usagePanel = !S.usagePanel;
  try { localStorage.setItem('deckhand.usagePanel', String(S.usagePanel)); } catch { /* private mode */ }
  renderUsage();
  toast(`Side panel ${S.usagePanel ? 'on' : 'off'}`);
}

// Closing a tab that is still running asks once: a second press within 3 s closes it.
// The conversation itself is kept by Claude Code and stays under Recent conversations.
function requestClose(s) {
  if (!s) return;
  const now = Date.now();
  if (s.status === 'exited' || (S.closeArm?.s === s && now - S.closeArm.t < 3000)) {
    S.closeArm = null;
    closeSession(s);
    toast(`Closed ${s.name}${s.kind === 'shell' ? '' : ' · it stays in Recent conversations'}`);
    return;
  }
  S.closeArm = { s, t: now };
  toast(`Press again to close ${s.name}${s.status === 'working' ? ' · Claude is still working' : ''}`);
}

// Deleting a saved conversation asks once: a second press within 3 s sends it to the trash.
async function requestDelete(t) {
  const now = Date.now();
  if (!(S.deleteArm?.id === t.id && now - S.deleteArm.t < 3000)) {
    S.deleteArm = { id: t.id, t: now };
    toast(`Press ⧉ + B again to delete “${t.title || 'this conversation'}” · it goes to the trash`);
    return;
  }
  S.deleteArm = null;
  const r = await deck.deleteThread?.(t.id, t.file);
  if (!r?.ok) { toast(`Could not delete it: ${r?.error || 'not supported here'}`, true); return; }
  sfx('back');
  toast(`Deleted “${t.title || 'conversation'}” · it’s in the trash`);
  await renderHome(true);
}

// Restart and reopen: asks once more if Claude is busy in a tab, since that work is interrupted.
async function restartApp() {
  if (!deck.restart) { location.reload(); return; }
  const open = S.sessions.filter((s) => s.status !== 'exited');
  const busy = open.find((s) => s.status === 'working');
  const now = Date.now();
  if (busy && !(S.restartArm && now - S.restartArm < 3000)) {
    S.restartArm = now;
    toast(`Claude is working in ${busy.name} · press again to restart anyway`);
    return;
  }
  S.restartArm = 0;
  toast(open.length ? `Restarting · ${open.length} tab${open.length > 1 ? 's' : ''} will reopen` : 'Restarting…');
  const res = await deck.restart(open.map((s) => ({ sid: s.id, name: s.name, conversation: s.info?.session_id, active: s === active() })));
  if (res?.error) toast(`Could not restart: ${res.error}`, true);
}

// After a restart: reopen the tabs that were open, in order, and return to the one in use.
async function reopenTabs() {
  const tabs = (await deck.takeRestore?.()) || [];
  if (!tabs.length) return false;
  closeOverlay(true);
  let focus = -1;
  for (const t of tabs) {
    const profile = t.profile || PROFILES[0].id;
    const s = t.kind === 'shell' ? await openSession({ cwd: t.cwd, kind: 'shell', profile })
      : t.conversation ? await openSession({ cwd: t.cwd, thread: { id: t.conversation, file: '', title: t.name || base(t.cwd) }, profile })
        : await openSession({ cwd: t.cwd, profile });
    if (s && t.active) focus = S.sessions.indexOf(s);
  }
  if (!S.sessions.length) { openOverlay('home'); return true; }
  activate(focus >= 0 ? focus : 0);
  toast(`Reopened ${S.sessions.length} tab${S.sessions.length > 1 ? 's' : ''}`);
  return true;
}

// A new AppImage put in place of this one: offer the restart once.
setInterval(async () => {
  if (S.updateReady || !deck.updateReady) return;
  if (await deck.updateReady()) {
    S.updateReady = true;
    toast('A new version of Deckhand is installed · Home → ⟳ restart to use it');
    if (S.overlay === 'home') renderHome(false);
  }
}, 60000);

function closeSession(s) {
  deck.kill(s.id);
  s.term.dispose();
  s.pane.remove();
  const i = S.sessions.indexOf(s);
  S.sessions.splice(i, 1);
  if (!S.sessions.length) { activate(-1); openOverlay('home'); }
  else activate(Math.min(i, S.sessions.length - 1));
  if (S.overlay === 'home') { S.focus = Math.min(S.focus, homeItems().length - 1); renderHome(false); }
}

function sendText(text, submit = true, s = active()) {
  if (!s || s.status === 'exited') { toast('No running session. Press ☰ to open one.', true); return false; }
  // Bracketed paste keeps multi-line text together; Enter goes separately so it submits.
  deck.write(s.id, `\x1b[200~${text}\x1b[201~`);
  if (submit) setTimeout(() => deck.write(s.id, KEYS.ENTER), 90);
  s.lastPrompt = text;
  return true;
}

function setFont(delta) {
  S.fontSize = Math.max(10, Math.min(24, S.fontSize + delta));
  for (const s of S.sessions) { s.term.options.fontSize = S.fontSize; s.fit.fit(); }
  try { localStorage.setItem('deckhand.fontSize', String(S.fontSize)); } catch { /* private mode */ }
  toast(`Text size ${S.fontSize}`);
}

new ResizeObserver(() => S.sessions.forEach((s) => s.fit.fit())).observe($('terms'));

// ------------------------------------------------------------------ git (cached briefly)
async function gitFor(cwd, maxAge = 4000) {
  const c = S.git.get(cwd);
  if (c && performance.now() - c.at < maxAge) return c.data;
  const data = deck.gitSummary ? await deck.gitSummary(cwd).catch(() => null) : null;
  S.git.set(cwd, { at: performance.now(), data });
  return data;
}

// ------------------------------------------------------------------ chrome
function renderTabs() {
  const n = S.sessions.length;
  $('tabs').innerHTML = S.sessions.map((s, i) => `<div class="tab ${s.status} ${i === S.active ? 'active' : ''} ${multi() ? 'pf' : ''}" data-tab="${i}" style="--pc:${profileOf(s.profile).color}"><span class="dot"></span>${ptag(s.profile)}${esc(s.name)}<span class="x" data-close="${i}" title="Close">×</span></div>`).join('') +
    (n > 1 ? `<span class="nav">${glyph('L1')}${glyph('R1')}</span>` : '');
}
$('tabs').addEventListener('click', (e) => {
  const x = e.target.closest('[data-close]');
  if (x) { requestClose(S.sessions[+x.dataset.close]); return; }
  const t = e.target.closest('[data-tab]');
  if (t) { closeOverlay(true); activate(+t.dataset.tab); }
});

function renderCrumb() {
  const s = active();
  let html = '';
  if (S.overlay === 'home') html = 'home';
  else if (S.overlay === 'changes' && S.ch) html = `${esc(tilde(S.ch.cwd).replace(/[^/]+$/, ''))}<b>${esc(S.ch.name)}</b> · changes`;
  else if (S.overlay === 'help') html = 'controls';
  else if (S.overlay === 'tutorial') html = 'tour';
  else if (s) {
    const g = S.git.get(s.cwd)?.data;
    html = `${esc(tilde(s.cwd).replace(/[^/]+$/, ''))}<b>${esc(s.cwd.split('/').pop() || s.cwd)}</b>${g?.branch ? ` · ⎇ ${esc(g.branch)}` : ''}`;
  }
  $('crumb').innerHTML = html;
}

// Title bar: battery and clock always; anything else only when something needs attention.
function renderChips() {
  const show = (id, text, cls = 'warn') => { const el = $(id); el.hidden = !text; el.textContent = text || ''; el.className = cls; };
  show('chip-claude', config.claudeFound ? '' : 'Claude Code not found', 'bad');
  const vs = S.voiceState;
  show('chip-voice', vs === 'error' ? 'voice not working' : vs.startsWith('loading') ? `getting voice ready ${vs.slice(8)}%` : '', vs === 'error' ? 'warn' : '');
  if (!window.deck) show('chip-pad', ''); // the browser preview has no controller
  else show('chip-pad', pad.source === 'none' ? 'no controller input' : pad.source === 'gamepad' ? 'trackpads and back grips off' : '');
}

function tickClock() {
  $('chip-clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
setInterval(tickClock, 10000);
tickClock();
navigator.getBattery?.().then((b) => {
  const draw = () => {
    const el = $('chip-battery');
    el.hidden = false;
    // A battery drawing, not a number: the fill shows the level, a bolt shows charging.
    const pct = Math.round(b.level * 100);
    const low = b.level < 0.2 && !b.charging;
    const w = Math.max(1.5, 17 * b.level);
    el.innerHTML = `<svg class="batt" viewBox="0 0 26 13" width="26" height="13" aria-hidden="true"><rect x="0.75" y="0.75" width="21.5" height="11.5" rx="3" class="shell"/><rect x="23.4" y="4" width="2" height="5" rx="1" class="nub"/><rect x="3" y="3" width="${w}" height="7" rx="1.5" class="fill"/>${b.charging ? '<path d="M12.6 1.6 8.4 7.2h3.4l-1.3 4.2 4.4-5.8h-3.4z" class="bolt"/>' : ''}</svg>`;
    el.title = `Battery ${pct}%${b.charging ? ', charging' : ''}`;
    el.setAttribute('aria-label', el.title);
    el.className = low ? 'low' : b.charging ? 'charging' : '';
  };
  b.addEventListener('levelchange', draw);
  b.addEventListener('chargingchange', draw);
  draw();
}).catch(() => {});

// ------------------------------------------------------------------ status bar (button hints)
function renderHud() {
  const s = active();
  let left = '';
  let hints = [];
  switch (S.overlay) {
    case 'home': {
      const it = homeItems()[S.focus];
      left = `${S.sessions.length} open · ${threads.length} recent`;
      hints = it?.kind === 'thread'
        ? [hint('DPAD', 'move'), hint('A', 'continue', 'A'), hint('R2', 'continue and say…', 'R2'), hint('X', 'new here', 'X'), hint('Y', 'changes', 'Y'), hint(['SELECT', 'B'], 'delete'), S.sessions.length ? hint('B', 'back', 'B') : '']
        : S.homeView ? [hint('DPAD', 'move'), it?.kind === 'paccount' ? '' : hint('A', CYCLE[it?.kind]?.[0] || (it?.kind === 'back' ? 'back' : it?.kind === 'paddwork' ? 'add' : 'open'), 'A'), CYCLE[it?.kind] && it.kind !== 'profile' ? hint('X', CYCLE[it.kind][1], 'X') : '', hint('B', 'back', 'B')]
        : it?.kind === 'profile' ? [hint('DPAD', 'move'), hint('A', 'switch profile', 'A'), hint(['L1', 'R1'], 'section'), hint('SELECT', 'controls', 'SELECT'), S.sessions.length ? hint('B', 'back', 'B') : '']
        : it?.kind === 'web' ? [hint('DPAD', 'move'), hint(['L1', 'R1'], 'section'), hint('A', 'pick a session', 'A'), hint('R5', 'paste a link', 'R5'), S.sessions.length ? hint('B', 'back', 'B') : '']
        : [hint('DPAD', 'move'), hint(['L1', 'R1'], 'section'), hint('A', it?.kind === 'project' ? 'new conversation' : it?.kind === 'theme' ? 'next theme' : it?.kind === 'textsize' ? 'bigger' : it?.kind === 'restart' ? 'restart' : 'open', 'A'), it?.kind === 'theme' || it?.kind === 'textsize' || it?.kind === 'sounds' ? hint('X', it.kind === 'textsize' ? 'smaller' : 'previous', 'X') : '', it?.cwd ? hint('Y', 'changes', 'Y') : '', it?.kind === 'session' ? hint('X', 'close', 'X') : it?.cwd ? hint('X', 'shell here', 'X') : '', hint('SELECT', 'controls', 'SELECT'), S.sessions.length ? hint('B', 'back', 'B') : ''];
      break;
    }
    case 'changes':
      left = S.ch?.files.length ? `${S.ch.i + 1} of ${S.ch.files.length} files` : '';
      hints = [hint('LP', 'scroll'), hint(['L1', 'R1'], 'file'), hint('R2', 'ask about this', 'R2'), hint('Y', 'ask to commit', 'Y'), hint('X', 'revert file', 'X'), hint('B', 'back', 'B')];
      break;
    case 'wheel':
      hints = [hint('LS', 'aim'), hint('L2', 'release to send')];
      break;
    case 'composer':
      hints = [hint(S.comp.key, 'hold to talk', 'R2'), hint('A', 'send', 'A'), hint('X', 'clear', 'X'), hint('Y', 'keyboard', 'Y'), hint('B', 'cancel', 'B')];
      break;
    case 'help':
      left = 'Deckhand reads the Deck’s controller directly: any Steam layout works';
      hints = [hint('Y', 'replay tour', 'Y'), hint('B', 'close', 'B')];
      break;
    case 'tutorial':
      hints = [hint('L1', 'back', 'L1'), hint('R1', 'skip step', 'R1'), hint('START', 'hold: leave tour')];
      break;
    default:
      left = s ? (s.status === 'asking' ? '● waiting for you' : s.status === 'working' ? 'claude is working' : s.status === 'exited' ? 'session ended' : 'ready') : '';
      if (s && s.status === 'asking' && s.ask) hints = [hint('DPAD', 'choose'), hint('A', 'confirm', 'A'), hint('Y', 'always', 'Y'), hint('B', 'no', 'B'), hint('R2', 'say instead', 'R2')];
      else hints = s
        ? [s.canBg ? hint(['SELECT', 'A'], 'run in background', 'BG').replace('class="hint"', 'class="hint hot"') : '', hint('A', 'enter', 'A'), hint('B', 'esc', 'B'), hint('X', '/', 'X'), hint('Y', 'mode', 'Y'), hint('LP', 'scroll'), hint('L2', 'prompts'), hint('R2', 'talk', 'R2'), hint('L5', 'changes', 'L5'), hint('START', 'home', 'START')]
        : [hint('START', 'home', 'START')];
  }
  $('hud').innerHTML = `<span class="left">${esc(left)}</span>` + hints.join('');
}
$('hud').addEventListener('click', (e) => {
  const b = e.target.closest('[data-btn]')?.dataset.btn;
  if (!b) return;
  if (b === 'BG') { toBackground(active()); return; }
  onDown(b);
  if (b !== 'R2' && b !== 'L2') onUp(b);
  else setTimeout(() => onUp(b), b === 'R2' ? 3000 : 1);
});

// ------------------------------------------------------------------ permission card
function renderAsk() {
  const s = active();
  const show = !!s && s.status === 'asking' && !S.overlay;
  const card = $('ask');
  card.hidden = !show;
  renderHud();
  if (!show) return;
  const a = s.ask;
  card.classList.toggle('simple', !a);
  $('ask-what').textContent = a?.what || 'Claude is asking';
  if (!a) return;
  S.askFocus = Math.max(0, Math.min(a.options.length - 1, S.askFocus));
  $('ask-q').textContent = a.question;
  const key = (o, i) => (i === S.askFocus ? glyph('A') : o.n === 2 && a.options.length >= 3 ? glyph('Y') : i === a.options.length - 1 ? glyph('B') : '');
  $('ask-opts').innerHTML = a.options.map((o, i) =>
    `<div class="opt ${i === S.askFocus ? 'focus' : ''}" data-i="${i}"><span class="num">${o.n}</span>${esc(o.label)}<span class="end">${key(o, i)}</span></div>`).join('');
  $('ask-keys').innerHTML = `${hint('DPAD', 'move')}${hint('A', 'pick')}`;
}
$('ask-opts').addEventListener('click', (e) => {
  const o = e.target.closest('.opt');
  if (o) { S.askFocus = +o.dataset.i; answerAsk(); }
});

// Moves Claude's own cursor to the chosen option and confirms, exactly as the arrows would.
function answerAsk(index = S.askFocus) {
  const s = active();
  const a = s?.ask;
  if (!a) return false;
  const target = a.options[index];
  if (!target) return false;
  const from = a.options.findIndex((o) => o.n === a.cursor);
  const dir = index > from ? 'DOWN' : 'UP';
  for (let i = 0; i < Math.abs(index - from); i++) deck.write(s.id, arrowSeq(s, dir));
  setTimeout(() => deck.write(s.id, KEYS.ENTER), 60);
  sfx('select');
  s.ask = null;
  $('ask').hidden = true;
  return true;
}

// ------------------------------------------------------------------ toast
let toastTimer = 0;
function toast(msg, error = false) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast' + (error ? ' error' : '');
  t.hidden = false;
  if (error) sfx('error');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
}

// ------------------------------------------------------------------ overlays
const RETURNABLE = new Set(['home', 'changes', 'help']);
// Claude Code installed while Deckhand is open: notice it without a restart.
async function recheckClaude() {
  if (config.claudeFound || !deck.checkClaude) return;
  if (await deck.checkClaude()) {
    config.claudeFound = true;
    renderChips();
    if (S.overlay === 'home') renderHome(false);
    toast('Claude Code found · pick a project to start');
  }
}
setInterval(recheckClaude, 15000);

function openOverlay(name) {
  if (S.overlay && S.overlay !== name) {
    $(S.overlay).hidden = true;
    if (RETURNABLE.has(S.overlay)) S.stack = [...S.stack, S.overlay].slice(-6);
  }
  S.overlay = name;
  $(name).hidden = false;
  if (name === 'home') { if (multi() && !S.homeView && S.focus === 0) S.focus = 1; renderHome(); }
  if (name === 'help') renderHelp();
  if (name === 'wheel') renderWheel();
  if (name === 'tutorial') renderTut();
  active()?.term.blur();
  renderAsk();
  renderCrumb();
  renderUsage();
}
// Returns to the previous screen; toSession: straight to the terminal.
function closeOverlay(toSession = false) {
  if (!S.overlay) return;
  const from = S.overlay;
  $(from).hidden = true;
  if (from === 'home') S.homeView = ''; // Home opens on its main list next time
  S.overlay = null;
  if (toSession) S.stack = [];
  const back = S.stack.pop();
  if (back && back !== from) { openOverlay(back); return; }
  active()?.term.focus();
  renderAsk();
  renderCrumb();
  renderUsage();
}

// ------------------------------------------------------------------ home
let projects = [];
let threads = [];
const SECTION = { profile: 'Profile', session: 'Open now', thread: 'Recent conversations', web: 'Recent conversations', project: 'Projects', new: 'Start', install: 'Start', shell: 'Start', tutorial: 'More', config: 'More', fullscreen: 'More', restart: 'More', quit: 'More', settings: 'More' };
const base = (p) => String(p || '').split('/').filter(Boolean).pop() || p;

// Continues a saved conversation, or switches to it if it is already open.
async function continueThread(t, prompt) {
  const i = S.sessions.findIndex((s) => s.threadId === t.id && s.status !== 'exited');
  closeOverlay(true);
  if (i >= 0) { activate(i); if (prompt) sendText(prompt); return; }
  await openSession({ cwd: t.cwd, thread: t, prompt });
}

if (!PROFILES.some((p) => p.id === S.prof)) S.prof = PROFILES.some((p) => p.id === localStorage.getItem('deckhand.profile')) ? localStorage.getItem('deckhand.profile') : PROFILES[0].id;
function setHomeProfile(dir) {
  const i = PROFILES.findIndex((p) => p.id === S.prof);
  S.prof = PROFILES[(i + dir + PROFILES.length) % PROFILES.length].id;
  try { localStorage.setItem('deckhand.profile', S.prof); } catch { /* private mode */ }
  sfx('move');
}
async function setProfileBrowser(dir) {
  if (!BROWSERS.length) await loadBrowsers();
  const p = profileOf(S.prof);
  const cur = BROWSERS.findIndex((b) => b.argv.join('\0') === (p.browser || []).join('\0'));
  const next = BROWSERS[(cur + dir + BROWSERS.length) % BROWSERS.length];
  if (!next) return;
  const r = await deck.changeProfile({ id: p.id, browser: next.argv });
  if (r?.error) { toast(r.error, true); return; }
  PROFILES = r.profiles;
  sfx('select');
}
async function addProfile() {
  const r = await deck.changeProfile({ add: 'Work' });
  if (r?.error) { toast(r.error, true); return; }
  PROFILES = r.profiles;
  S.prof = PROFILES[PROFILES.length - 1].id;
  try { localStorage.setItem('deckhand.profile', S.prof); } catch { /* private mode */ }
  sfx('select');
  toast(`Added the ${profileOf(S.prof).name} profile. Pick its browser next.`);
}
// Settings that cycle through values with A/→ and X/←: what each direction says.
const CYCLE = { theme: ['next theme', 'previous'], textsize: ['bigger', 'smaller'], sounds: ['next', 'previous'], pbrowser: ['next', 'previous'], profile: ['switch', 'switch'] };
function cycleItem(it, dir) {
  if (it.kind === 'theme') cycleTheme(dir);
  else if (it.kind === 'textsize') stepZoom(dir);
  else if (it.kind === 'sounds') cycleSounds(dir);
  else if (it.kind === 'profile') { setHomeProfile(dir); renderHome(); return; }
  else if (it.kind === 'pbrowser') { setProfileBrowser(dir).then(() => renderHome(false)); return; }
  renderHome(false);
}
// The profile switch at the top of Home (and of settings) when there is more than one.
function profileRow() {
  const p = profileOf(S.prof);
  const others = PROFILES.filter((x) => x.id !== p.id).map((x) => x.name).join(', ');
  return { kind: 'profile', name: p.name, end: `⇄ ${others}`, about: `Home shows the <b>${esc(p.name)}</b> profile: its recent conversations and projects. New conversations and shells you start here use its Claude account and its browser. A project in a profile’s folder always opens with that profile, whichever Home shows. <b>A</b> or <b>←</b> <b>→</b>: switch profile.` };
}

// Settings live one level down, so Home stays about sessions and projects.
function settingsItems() {
  const p = profileOf(S.prof);
  const pn = multi() ? `${p.name}: ` : '';
  const profileItems = [
    ...(multi() ? [profileRow()] : []),
    { kind: 'pbrowser', name: `↗ ${pn}links open in`, end: p.browserLabel, about: `Now: <b>${esc(p.browserLabel)}</b>${(() => { const b = BROWSERS.find((x) => x.argv.join('\0') === (p.browser || []).join('\0')); return b?.sub ? ` (${esc(b.sub)})` : ''; })()}.<br><br>Web links from ${multi() ? `${esc(p.name)} sessions` : 'sessions'} open here: links you click, Claude Code’s sign-in page, and pages commands open (<code>gh</code>, <code>glab</code>, <code>xdg-open</code>). Pick the Chrome profile that is signed in to ${multi() ? `your ${esc(p.name.toLowerCase())} accounts` : 'your accounts'}, so GitLab, GitHub and the rest open already logged in. <b>A</b> or <b>→</b>: next · <b>X</b> or <b>←</b>: previous.${BROWSERS.length > 1 ? '' : ' <br><br>No Chrome, Chromium, Brave or Edge profiles found yet: install one (Discover) and sign in, and they show up here.'}<br><br>Claude in Chrome (letting Claude use the browser) works with one Chrome profile at a time: install its extension only in the profile you want Claude to use.` },
    ...(multi() ? [{ kind: 'paccount', name: `◆ ${pn}Claude account`, end: p.signedIn ? 'signed in' : 'not signed in yet', about: `Its own Claude Code folder, <code>${esc(p.claudeDir)}</code>: its own sign-in, settings, memory and conversation history. ${p.signedIn ? 'Signed in.' : `Not signed in yet: open a conversation in a ${esc(p.name)} project and Claude Code asks you to sign in; the page opens in ${esc(p.name)}’s browser.`}<br><br>Projects: <code>${esc((p.projectRoots || []).join(', '))}</code>. Every folder in there opens as ${esc(p.name)}.${p.git ? ` Commits are made as ${esc([p.git.name, p.git.email].filter(Boolean).join(' · '))}.` : ' Set a git name and email for it in the settings file (<code>"git": { "name": …, "email": … }</code>) to commit as your work self.'}` }]
      : [{ kind: 'paddwork', name: '+ add a work profile', about: 'Keeps work apart from personal: a second Claude account with its own history, a <code>~/Work</code> folder whose projects always open with it, and its own browser, so work links open in your work Chrome profile, already signed in. Tabs and Home show which profile you’re in. <b>A</b>: add it. Rename it, or add more, in the settings file.' }]),
  ];
  return [
    { kind: 'back', name: '‹ back' },
    ...profileItems,
    { kind: 'theme', name: '◐ theme', end: S.theme, about: 'Zed’s built-in themes. <b>A</b> or <b>→</b>: next theme · <b>X</b> or <b>←</b>: previous. It changes as you press, and Deckhand remembers it.' },
    { kind: 'textsize', name: 'Aa size', end: SIZES[S.size].name, about: 'Medium, Large, Extra large or Huge, each laid out for the Deck’s screen: the conversation grows most, the side panel stays slim. <b>A</b> or <b>→</b>: bigger · <b>X</b> or <b>←</b>: smaller. It changes as you press. In a session, hold <b>⧉</b> and press up or down to fine-tune only the terminal text.' },
    { kind: 'sounds', name: '♪ sounds', end: SOUND_NAME[soundMode], about: 'On: every sound, from button clicks to the chimes. Chimes only: just the chime when Claude finishes and the bells when it needs you. Off: silent. <b>A</b> or <b>→</b>: next · <b>X</b> or <b>←</b>: previous.' },
    { kind: 'usage', name: '▥ side panel', end: S.usagePanel ? 'on' : 'off', about: 'A panel beside the terminal: what Claude is doing and its to-do list, other tabs waiting for you, what is left of the context and your plan limits, git with CI and pull request badges, and the battery and clock. <b>A</b>: turn on or off.' },
    { kind: 'fullscreen', name: '⛶ toggle fullscreen' },
    { kind: 'tutorial', name: '? controls tour', about: 'The two-minute tour of every control.' },
    { kind: 'config', name: '⚙ settings file', about: `Opens ${esc(config.configPath || 'config.json')} in your text editor. Restart Deckhand after editing.` },
    { kind: 'restart', name: '⟳ restart', end: S.updateReady ? 'update ready' : '', about: `Quits and starts Deckhand again, then reopens your tabs: each Claude conversation continues where it was, shells reopen in their folder. Use it after installing an update${S.updateReady ? ' (a new version is installed and waiting)' : ''}. <b>A</b>: restart.` },
  ];
}
function openSettings(on) {
  if (on) { S.homePrevFocus = S.focus; S.homeView = 'settings'; S.focus = 1; loadBrowsers().then(() => { if (S.homeView === 'settings') renderHome(false); }); }
  else { S.homeView = ''; S.focus = S.homePrevFocus ?? 0; }
  sfx(on ? 'open' : 'back');
  renderHome(false);
}

function homeItems() {
  if (S.homeView === 'settings') return settingsItems();
  const live = new Set(S.sessions.map((s) => s.cwd));
  const liveThreads = new Set(S.sessions.map((s) => s.threadId).filter(Boolean));
  // With profiles, Home lists one profile's conversations and projects; open tabs are all shown.
  const mine = (id) => !multi() || (id || PROFILES[0].id) === S.prof;
  const items = multi() ? [profileRow()] : [];
  items.push(...S.sessions.map((s, i) => ({ kind: 'session', i, name: s.name, cwd: s.cwd, status: s.status, session: s })));
  for (const t of threads) if (!liveThreads.has(t.id) && mine(t.profile)) items.push({ kind: 'thread', name: t.title, cwd: t.cwdExists ? t.cwd : '', thread: t, mtime: t.mtime });
  items.push({ kind: 'web', name: '☁ from another device', about: 'Continue a Claude Code session from your phone, laptop or claude.ai/code. <b>A</b> shows Claude Code’s own list of your cloud sessions, including ones other computers share with Remote Control (<code>claude --remote-control</code>); pick one with the D-pad and <b>A</b>. Got a link instead? <b>R5</b> pastes it. Claude may first ask whether to trust your home folder: that’s Claude Code’s own question.' });
  // Projects: git repositories in the project folders, plus folders recent conversations ran in.
  const seen = new Set(live);
  const folders = [...projects.filter((p) => mine(p.profile)).map((p) => ({ name: p.name, path: p.path, git: p.git, mtime: p.mtime }))];
  for (const t of threads) if (t.cwdExists && t.cwd !== config.home && mine(t.profile)) folders.push({ name: base(t.cwd), path: t.cwd, mtime: t.mtime });
  folders.sort((a, b) => b.mtime - a.mtime);
  for (const p of folders) if (!seen.has(p.path)) { seen.add(p.path); items.push({ kind: 'project', name: p.name, cwd: p.path, git: p.git, mtime: p.mtime }); }
  items.push(
    { kind: 'new', name: '+ new project', end: `say its name ${glyph('R2')}`, about: 'Hold R2 and say a name, like “space game”. Deckhand creates the folder in your projects folder and starts Claude Code in it.' },
    ...(config.claudeFound ? [] : [{ kind: 'install', name: '⤓ install Claude Code', about: 'Opens a shell with Claude Code’s official installer typed in (<code>curl -fsSL https://claude.ai/install.sh | bash</code>). Press <b>A</b> there to run it. When it finishes, type <code>claude</code> and press <b>A</b> to sign in; Deckhand picks it up by itself.' }]),
    { kind: 'shell', name: '› shell', about: 'A plain shell in your home folder: install or sign in to Claude Code, use git, anything else.' },
    { kind: 'settings', name: '⚙ settings', end: S.updateReady ? 'update ready' : '', about: 'Theme, text size, the side panel, fullscreen, the controls tour, the settings file and restart.' },
    { kind: 'quit', name: '⏻ quit' },
  );
  return items;
}

function ago(ms) {
  if (!ms) return '';
  const m = (Date.now() - ms) / 60000;
  return m < 60 ? `${Math.max(1, Math.round(m))}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

async function renderHome(refresh = true) {
  if (refresh) [projects, threads] = await Promise.all([deck.listProjects(), deck.listThreads ? deck.listThreads() : []]);
  const items = homeItems();
  S.focus = Math.max(0, Math.min(items.length - 1, S.focus));
  let html = '', section = '';
  const head = (t) => { if (t !== section) { section = t; html += `<div class="sect">${t}</div>`; } };
  items.forEach((it, i) => {
    head(S.homeView ? 'Settings' : SECTION[it.kind] || 'More');
    if (it.kind === 'thread') {
      const t = it.thread;
      html += `<div class="row two ${i === S.focus ? 'focus' : ''}" data-i="${i}"><span class="tico">❯</span><span class="name">${esc(it.name)}<small>${esc(base(t.cwd))}${t.branch ? ` · ⎇ ${esc(t.branch)}` : ''}</small></span><span class="end">${ago(t.mtime)}</span></div>`;
      return;
    }
    if (it.kind === 'profile') {
      const p = profileOf(S.prof);
      html += `<div class="row prow ${i === S.focus ? 'focus' : ''}" data-i="${i}" style="--pc:${p.color}"><span class="pdot"></span><span class="name">${esc(p.name)}</span><span class="end">${esc(it.end)}</span></div>`;
      return;
    }
    const status = it.kind === 'session' ? `${ptag(it.session.profile)}<span class="badge ${it.status === 'asking' ? 'y' : it.status === 'working' ? 'b' : 'g'}">${it.status === 'asking' ? 'needs you' : it.status === 'exited' ? 'ended' : it.status === 'working' ? 'working' : 'ready'}</span>` : '';
    const end = it.kind === 'project' ? ago(it.mtime) : it.end || '';
    const dot = it.kind === 'session' ? `<span class="dotc ${it.status}"></span>` : it.kind === 'project' ? '<span class="dotc"></span>' : '';
    html += `<div class="row ${i === S.focus ? 'focus' : ''}" data-i="${i}">${dot}<span class="name">${esc(it.name)}</span><span class="end">${status}${end}</span></div>`;
  });
  $('home-list').innerHTML = html;
  $('home-list').querySelector('.row.focus')?.scrollIntoView({ block: 'nearest' });
  renderHomeDetail();
  renderHud();
}

async function renderHomeDetail() {
  const it = homeItems()[S.focus];
  const el = $('home-detail');
  if (!it) { el.innerHTML = ''; return; }
  if (it.kind === 'thread') { renderThreadDetail(it.thread); return; }
  if (!it.cwd) {
    el.innerHTML = `<div class="h1">${esc(it.name.replace(/^\W+\s*/, ''))}</div><p class="empty">${it.about || ''}</p>` +
      (!config.claudeFound && it.kind === 'shell' ? setupNote() : '') +
      `<div class="actions">${it.kind === 'paccount' ? '' : `<span class="btn primary" data-act="A">${glyph('A')}${CYCLE[it.kind]?.[0] || ({ usage: S.usagePanel ? 'turn off' : 'turn on', restart: 'restart', back: 'back', paddwork: 'add a work profile' })[it.kind] || 'open'}</span>`}${CYCLE[it.kind] && it.kind !== 'profile' ? `<span class="btn" data-act="X">${glyph('X')}${CYCLE[it.kind][1]}</span>` : ''}</div>`;
    return;
  }
  const want = it.cwd;
  const s = it.session;
  const statusText = s ? (s.status === 'asking' ? 'needs you' : s.status === 'working' ? 'working' : s.status === 'exited' ? 'ended' : 'ready') : 'not running';
  const draw = (g) => {
    if (homeItems()[S.focus]?.cwd !== want || S.overlay !== 'home') return;
    let files = '';
    if (g?.git) {
      files = g.files.length
        ? `<div class="files"><div class="fh"><span>uncommitted · ${g.files.length} file${g.files.length === 1 ? '' : 's'}</span><span><span class="p">+${g.add}</span> <span class="m">−${g.del}</span></span></div>` +
          g.files.slice(0, 7).map((f) => `<div class="f"><span class="${f.status === '?' ? 'Q' : f.status}">${f.status === '?' ? 'A' : f.status}</span><span class="fp">${esc(f.path)}</span><span class="n"><span class="p">+${f.add}</span> <span class="m">${f.del ? '−' + f.del : ''}</span></span></div>`).join('') +
          (g.files.length > 7 ? `<div class="f"><span class="fp" style="color:var(--faint)">… ${g.files.length - 7} more</span></div>` : '') + '</div>'
        : '<p class="empty">Working tree clean.</p>';
    }
    el.innerHTML = `
      <div class="h1">${esc(it.cwd.split('/').pop())}<span class="dim">${statusText}</span></div>
      <div class="path">${esc(tilde(it.cwd))}</div>
      <div class="kv">
        ${g?.branch ? `<div class="key">branch</div><div>⎇ ${esc(g.branch)}</div>` : ''}
        ${s?.lastPrompt ? `<div class="key">you asked</div><div class="prose">${esc(s.lastPrompt)}</div>` : ''}
        ${g?.lastCommit ? `<div class="key">last commit</div><div class="prose">${esc(g.lastCommit.subject)} <span style="color:var(--faint)">· ${esc(g.lastCommit.when)}</span></div>` : ''}
        ${g && !g.git ? '<div class="key">git</div><div style="color:var(--faint)">not a git repository</div>' : ''}
      </div>
      ${files}
      ${!config.claudeFound ? setupNote() : ''}
      <div class="actions">
        <span class="btn primary" data-act="A">${glyph('A')}${s ? 'resume' : 'start claude'}</span>
        ${g?.git ? `<span class="btn" data-act="Y">${glyph('Y')}review changes</span>` : ''}
        <span class="btn" data-act="X">${glyph('X')}shell here</span>
        <span class="btn" data-act="R2">${glyph('R2')}speak</span>
      </div>`;
  };
  draw(S.git.get(want)?.data);
  draw(await gitFor(want));
}

function renderThreadDetail(t) {
  const el = $('home-detail');
  const from = t.external ? (t.app ? `the ${t.app}` : 'another Claude home') : t.app || 'Claude Code';
  el.innerHTML = `
    <div class="h1 thread">${esc(t.title)}</div>
    <div class="path">${esc(tilde(t.cwd || '?'))} · ${ago(t.mtime)} ago · from ${esc(from)}</div>
    <div class="kv">
      ${t.first ? `<div class="key">started with</div><div class="prose clamp">${esc(t.first)}</div>` : ''}
      ${t.last && t.last !== t.first ? `<div class="key">you last said</div><div class="prose clamp">${esc(t.last)}</div>` : ''}
      ${t.branch ? `<div class="key">branch</div><div>⎇ ${esc(t.branch)}</div>` : ''}
    </div>
    ${!t.cwdExists ? `<div class="setup">This conversation’s folder no longer exists, so it can’t be continued here.</div>` : ''}
    ${t.external && t.cwdExists ? `<p class="empty">Continuing makes a copy in Deckhand with the whole history. The original in the ${esc(t.app || 'other app')} stays as it was.</p>` : ''}
    ${!config.claudeFound ? setupNote() : ''}
    ${t.cwdExists ? `<div class="actions">
      <span class="btn primary" data-act="A">${glyph('A')}continue</span>
      <span class="btn" data-act="R2">${glyph('R2')}continue and say…</span>
      <span class="btn" data-act="X">${glyph('X')}new conversation here</span>
      <span class="btn" data-act="Y">${glyph('Y')}review changes</span>
    </div>` : ''}`;
}

function setupNote() {
  return `<div class="setup"><b>Claude Code isn’t installed where Deckhand can find it.</b><br>
    Pick <b>⤓ install Claude Code</b> on Home and press <b>A</b> in the shell it opens, then run <code>claude</code> once to sign in.
    Installed elsewhere? Set <code>claudeCommand</code> in the settings file.</div>`;
}

// L1 / R1 on Home: to the first row of the previous / next section.
function jumpSection(dir) {
  const sect = homeItems().map((it) => (S.homeView ? 'Settings' : SECTION[it.kind] || 'More'));
  const starts = sect.map((s, i) => (i === 0 || s !== sect[i - 1] ? i : -1)).filter((i) => i >= 0);
  const cur = starts.filter((i) => i <= S.focus).pop() ?? 0;
  const k = starts.indexOf(cur);
  const target = dir > 0 ? starts[Math.min(starts.length - 1, k + 1)] : S.focus > cur ? cur : starts[Math.max(0, k - 1)];
  setHomeFocus(target);
}

function setHomeFocus(i) {
  const n = homeItems().length;
  const next = Math.max(0, Math.min(n - 1, i));
  if (next === S.focus) return;
  S.focus = next;
  sfx('move');
  renderHome(false);
}

async function activateHome(alt = false) {
  const it = homeItems()[S.focus];
  if (!it) return;
  sfx('select');
  if (it.kind === 'session') { closeOverlay(true); activate(it.i); return; }
  if (it.kind === 'thread') {
    if (!it.thread.cwdExists) { toast('That conversation’s folder no longer exists', true); return; }
    if (alt) { closeOverlay(true); await openSession({ cwd: it.thread.cwd }); return; }
    await continueThread(it.thread);
    return;
  }
  if (it.kind === 'project') {
    const kind = alt ? 'shell' : 'claude';
    const existing = S.sessions.findIndex((s) => s.cwd === it.cwd && s.kind === kind);
    closeOverlay(true);
    if (existing >= 0) activate(existing);
    else await openSession({ cwd: it.cwd, kind });
    return;
  }
  if (it.kind === 'new') { newProject(); return; }
  if (it.kind === 'tutorial') { startTutorial(); return; }
  if (CYCLE[it.kind]) { cycleItem(it, alt ? -1 : 1); return; }
  if (it.kind === 'usage') { toggleUsage(); renderHome(false); return; }
  if (it.kind === 'paddwork') { await addProfile(); await loadBrowsers(); S.focus = 2; renderHome(); return; }
  if (it.kind === 'paccount') { renderHome(false); return; }
  if (it.kind === 'shell') { closeOverlay(true); await openSession({ cwd: '~', kind: 'shell' }); return; }
  if (it.kind === 'install') { closeOverlay(true); if (await openSession({ cwd: '~', kind: 'shell', prompt: 'curl -fsSL https://claude.ai/install.sh | bash', typeOnly: true })) toast('Press A to run Claude Code’s installer'); return; }
  if (it.kind === 'web') { closeOverlay(true); await openSession({ cwd: '~', web: 'pick' }); return; }
  if (it.kind === 'settings') { openSettings(true); return; }
  if (it.kind === 'back') { openSettings(false); return; }
  if (it.kind === 'config') { deck.openConfig(); toast('Opened the settings file. Restart Deckhand after editing.'); return; }
  if (it.kind === 'fullscreen') { deck.toggleFullscreen(); return; }
  if (it.kind === 'restart') { restartApp(); return; }
  if (it.kind === 'quit') deck.quit();
}
$('home-list').addEventListener('click', (e) => {
  const r = e.target.closest('.row');
  if (!r) return;
  S.focus = +r.dataset.i;
  activateHome();
});
$('home-detail').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')?.dataset.act;
  if (b === 'R2') { startTalk('R2'); setTimeout(stopTalk, 3000); } else if (b) overlayDown(b);
});

// ------------------------------------------------------------------ changes (git diff review)
async function openChanges(cwd) {
  if (!cwd) return;
  if (!deck.gitSummary) { toast('Changes are not available in this build', true); return; }
  S.ch = { cwd, name: cwd.split('/').pop() || cwd, files: [], i: 0, confirm: 0, scroll: 0 };
  openOverlay('changes');
  $('ch-list').innerHTML = '<div class="sect">loading…</div>';
  $('ch-body').innerHTML = '';
  const g = await gitFor(cwd, 0);
  if (!S.ch || S.ch.cwd !== cwd) return;
  if (!g?.git) { $('ch-title').textContent = 'Not a git repository'; $('ch-list').innerHTML = ''; $('ch-dh').textContent = tilde(cwd); renderHud(); return; }
  S.ch.files = g.files;
  $('ch-title').textContent = `Uncommitted · ${g.files.length}`;
  renderChanges();
  loadDiff();
}

function renderChanges() {
  const c = S.ch;
  $('ch-list').innerHTML = c.files.length
    ? c.files.map((f, i) => {
        const dir = f.path.includes('/') ? f.path.replace(/\/[^/]+$/, '') : '';
        return `<div class="row ${i === c.i ? 'focus' : ''}" data-i="${i}"><span class="${f.status === '?' ? 'Q' : f.status}">${f.status === '?' ? 'A' : f.status}</span><span class="name">${esc(f.path.split('/').pop())}</span><span class="dir">${esc(dir)}</span><span class="end"><span class="p">+${f.add}</span>${f.del ? ` <span class="m">−${f.del}</span>` : ''}</span></div>`;
      }).join('')
    : '<p class="empty" style="padding:0 18px">Working tree clean: nothing to review.</p>';
  $('ch-list').querySelector('.row.focus')?.scrollIntoView({ block: 'nearest' });
  renderHud();
}
$('ch-list').addEventListener('click', (e) => {
  const r = e.target.closest('.row');
  if (r) { S.ch.i = +r.dataset.i; renderChanges(); loadDiff(); }
});

function diffHtml(text) {
  let o = 0, n = 0;
  const row = (cls, no, t) => `<div class="dl ${cls}"><span class="no">${no}</span><span class="gut"></span><span class="tx">${t || ' '}</span></div>`;
  return text.split('\n').slice(0, 6000).map((line) => {
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (m) { o = +m[1]; n = +m[2]; return `<div class="dl hunk">${esc(line)}</div>`; }
    if (line.startsWith('\\')) return '';
    const t = esc(line.slice(1)).replace(/\t/g, '    ');
    if (line[0] === '+') return row('add', n++, t);
    if (line[0] === '-') return row('del', o++, t);
    o++;
    return row('', n++, t);
  }).join('');
}

async function loadDiff() {
  const c = S.ch;
  const f = c?.files[c.i];
  if (!f) { $('ch-dh').innerHTML = ''; $('ch-body').innerHTML = ''; return; }
  $('ch-dh').innerHTML = `${esc(f.path)} <span class="dim">${f.status === '?' ? 'new file' : f.status === 'D' ? 'deleted' : 'modified'} · +${f.add} −${f.del}</span>`;
  const want = `${c.cwd}\0${f.path}`;
  const d = await deck.gitDiff(c.cwd, f.path, f.status);
  if (!S.ch || `${S.ch.cwd}\0${S.ch.files[S.ch.i]?.path}` !== want) return;
  const body = $('ch-body');
  body.innerHTML = d?.error ? `<p class="empty" style="padding:0 18px">${esc(d.error)}</p>` : (d.note ? `<p class="empty" style="padding:0 18px">${esc(d.note)}</p>` : '') + diffHtml(d.text || '');
  body.scrollTop = 0;
}

function changesFile(delta) {
  const c = S.ch;
  if (!c?.files.length) return;
  const i = Math.max(0, Math.min(c.files.length - 1, c.i + delta));
  if (i === c.i) return;
  c.i = i;
  c.confirm = 0;
  sfx('move');
  renderChanges();
  loadDiff();
}

async function revertCurrent() {
  const c = S.ch;
  const f = c?.files[c.i];
  if (!f) return;
  if (f.status === '?' || f.status === 'A') { toast('New files aren’t deleted from Deckhand. Hold R2 and ask Claude to remove it.', true); return; }
  if (performance.now() - c.confirm > 4000) { c.confirm = performance.now(); toast(`Press X again to discard your changes to ${f.path}. This can’t be undone.`, true); return; }
  c.confirm = 0;
  const r = await deck.gitRevert(c.cwd, f.path, f.status);
  if (r?.error) { toast(r.error, true); return; }
  toast(`Reverted ${f.path}`);
  S.git.delete(c.cwd);
  openChanges(c.cwd);
}

// ------------------------------------------------------------------ prompt ring
const prompts = (config.quickPrompts || []).slice(0, 8);
function renderWheel() {
  const n = prompts.length, W = 480, C = W / 2, R1 = 232, R0 = 98;
  const p = (r, a) => `${(C + r * Math.sin(a)).toFixed(1)} ${(C - r * Math.cos(a)).toFixed(1)}`;
  let svg = '';
  prompts.forEach((_, i) => {
    const a0 = ((i - 0.5) / n) * 2 * Math.PI + 0.012, a1 = ((i + 0.5) / n) * 2 * Math.PI - 0.012;
    svg += `<path class="slice" data-i="${i}" d="M${p(R0, a0)} L${p(R1, a0)} A${R1} ${R1} 0 0 1 ${p(R1, a1)} L${p(R0, a1)} A${R0} ${R0} 0 0 0 ${p(R0, a0)} Z"/>`;
  });
  svg += `<circle class="hub" cx="${C}" cy="${C}" r="${R0 - 6}"/><circle class="finger" id="ring-finger" r="9" cx="${C}" cy="${C}" opacity="0"/>`;
  $('ring-svg').innerHTML = svg;
  $('ring-labels').innerHTML = prompts.map((q, i) => {
    const a = (i / n) * 2 * Math.PI, r = (R0 + R1) / 2;
    return `<div data-i="${i}" style="left:${C + r * Math.sin(a)}px;top:${C - r * Math.cos(a)}px">${esc(q.label)}</div>`;
  }).join('');
  $('ring-tag').textContent = 'HOLD L2 · tilt the left stick · release L2 to send';
  S.wheelSel = -2;
  setWheel(-1);
  renderHud();
}
$('ring-labels').addEventListener('click', (e) => {
  const d = e.target.closest('[data-i]');
  if (d) { setWheel(+d.dataset.i); fireWheel(); }
});
function setWheel(i) {
  if (i === S.wheelSel) return;
  S.wheelSel = i;
  document.querySelectorAll('#ring-svg .slice, #ring-labels > div').forEach((el) => el.classList.toggle('sel', +el.dataset.i === i));
  $('wheel-label').textContent = i >= 0 ? prompts[i].label : 'prompts';
  $('wheel-preview').textContent = i >= 0 ? prompts[i].text : '';
  if (i >= 0) { sfx('move'); pad.rumble(0, 0.25, 25); }
}
function moveFinger(x, y) {
  const f = $('ring-finger');
  if (!f) return;
  f.setAttribute('cx', 240 + x * 200);
  f.setAttribute('cy', 240 + y * 200);
  f.setAttribute('opacity', '0.9');
}
function fireWheel() {
  const p = prompts[S.wheelSel];
  if (S.wheelPractice) {
    S.wheelPractice = false;
    S.overlay = null; $('wheel').hidden = true;
    openOverlay('tutorial');
    if (p) { markHit('L2'); tutDone(`Picked “${esc(p.label)}”`); }
    else tutStatus('warn', 'Slide (or tilt the left stick) toward a prompt before sending.');
    return;
  }
  closeOverlay();
  if (p && sendText(p.text)) { sfx('select'); toast(`Sent: ${p.label}`); }
}
function cancelWheel() {
  setWheel(-1);
  sfx('back');
  if (S.wheelPractice) { S.wheelPractice = false; S.overlay = null; $('wheel').hidden = true; openOverlay('tutorial'); } else closeOverlay();
}
function openRing(mode) {
  S.ringMode = mode;
  if (S.overlay === 'tutorial') S.wheelPractice = true;
  openOverlay('wheel');
  sfx('open');
}

// ------------------------------------------------------------------ voice composer
const voice = config.voice?.enabled
  ? new Voice({
      model: config.voice.model,
      language: config.voice.language,
      onState: (state, arg) => {
        S.voiceState = state === 'loading' ? `loading:${arg}` : state;
        if (state === 'error') toast(`Voice: ${arg}`, true);
        renderChips();
        if (S.overlay === 'composer' && !S.comp.listening && S.comp.busy) {
          $('composer-title').textContent = state === 'loading' ? `Getting voice ready… ${arg}%` : 'Transcribing…';
        }
      },
      onLevel: (lvl) => {
        levelHistory.push(lvl);
        levelHistory.shift();
        bars.forEach((b, i) => { b.style.height = `${3 + levelHistory[i] * 19}px`; });
        $('tut-status').style.setProperty('--lvl', lvl.toFixed(2));
      },
    })
  : null;
const levelHistory = new Array(28).fill(0);
$('levels').innerHTML = '<i></i>'.repeat(levelHistory.length);
const bars = [...$('levels').children];

$('composer-keys').addEventListener('click', (e) => {
  const b = e.target.closest('[data-btn]')?.dataset.btn;
  if (b) composerDown(b);
});
function renderComposerKeys() {
  const target = S.comp.purpose === 'about' && S.comp.target ? `<span style="margin-left:auto;color:var(--faint)">about ${esc(S.comp.target.file)}</span>` : '';
  $('composer-keys').innerHTML = [hint(S.comp.key, 'hold to talk', 'R2'), hint('A', 'send', 'A'), hint('X', 'clear', 'X'), hint('Y', 'keyboard', 'Y'), hint('B', 'cancel', 'B')].join('') + target;
}

// key: the button being held (R2 or R4), so its release ends the recording.
// Claude Code on the web: paste (R5) or say the session's claude.ai/code link, A opens it.
function openWebLink() {
  S.comp.purpose = 'web';
  S.comp.target = null;
  $('composer-text').value = '';
  openOverlay('composer');
  renderComposerKeys();
  $('composer-title').textContent = 'Paste the session’s link';
  $('composer-sub').textContent = 'copy it on claude.ai/code, then press R5 · A opens it';
}

async function startTalk(key = 'R2') {
  if (!voice) { toast('Voice is turned off in settings', true); return; }
  if (S.comp.listening) return;
  S.comp.key = key;
  S.comp.fresh = S.overlay !== 'composer';
  if (S.comp.fresh) {
    if (S.overlay === 'changes' && S.ch?.files[S.ch.i]) { S.comp.purpose = 'about'; S.comp.target = { cwd: S.ch.cwd, file: S.ch.files[S.ch.i].path }; }
    else if (S.overlay === 'home' && homeItems()[S.focus]?.kind === 'new') { S.comp.purpose = 'project'; S.comp.target = null; }
    else if (S.overlay === 'home' && homeItems()[S.focus]?.kind === 'thread') { S.comp.purpose = 'to'; S.comp.target = { cwd: homeItems()[S.focus].cwd, thread: homeItems()[S.focus].thread }; }
    else if (S.overlay === 'home' && homeItems()[S.focus]?.cwd) { S.comp.purpose = 'to'; S.comp.target = { cwd: homeItems()[S.focus].cwd }; }
    else { S.comp.purpose = 'prompt'; S.comp.target = null; }
    $('composer-text').value = '';
    openOverlay('composer');
  }
  renderComposerKeys();
  S.comp.listening = true;
  $('composer').classList.add('listening');
  $('composer-title').textContent = S.comp.purpose === 'project' ? 'Say the project’s name…' : 'Listening…';
  $('composer-sub').textContent = `release ${key} when you’re done`;
  sfx('micOn');
  pad.rumble(0.15, 0.3, 50);
  deck.diag?.(`voice: listening (${key})`);
  try {
    await voice.start();
  } catch (err) {
    deck.diag?.(`voice: microphone error ${err.message}`);
    S.comp.listening = false;
    $('composer').classList.remove('listening');
    $('composer-title').textContent = 'Microphone unavailable';
    $('composer-sub').textContent = err.message;
    toast(err.message, true);
  }
}

async function stopTalk() {
  if (!voice || !S.comp.listening) return;
  S.comp.listening = false;
  S.comp.busy = true;
  $('composer').classList.remove('listening');
  sfx('micOff');
  $('composer-title').textContent = S.voiceState.startsWith('loading') ? `Getting voice ready… ${S.voiceState.slice(8)}%` : 'Transcribing…';
  $('composer-sub').textContent = 'whisper on this Deck · nothing is sent until you press A';
  try {
    deck.diag?.('voice: transcribing');
    const t0 = performance.now();
    const text = await voice.stop();
    deck.diag?.(`voice: transcribed ${text ? text.length : 0} chars in ${Math.round(performance.now() - t0)} ms`);
    const box = $('composer-text');
    if (text) box.value = (box.value.trim() ? box.value.trim() + ' ' : '') + text;
    const project = S.comp.purpose === 'project';
    $('composer-title').textContent = !box.value.trim() ? 'Didn’t catch that' : project ? 'Create this project?' : 'Ready to send';
    $('composer-sub').textContent = !box.value.trim() ? `hold ${S.comp.key} and try again` : project ? 'A creates the folder and starts Claude in it' : `A sends · hold ${S.comp.key} to add more`;
    if (text && config.voice.autoSend && S.comp.fresh && !project) composerDown('A');
  } catch (err) {
    deck.diag?.(`voice: error ${err.message}`);
    $('composer-title').textContent = 'Voice error';
    $('composer-sub').textContent = err.message;
  } finally {
    S.comp.busy = false;
  }
}

function composerDown(b) {
  const box = $('composer-text');
  if (b === 'A') {
    if (S.comp.busy || S.comp.listening) return;
    const text = box.value.trim();
    if (!text) { toast('Nothing to send yet'); return; }
    box.value = '';
    const { purpose, target } = S.comp;
    if (purpose === 'project') { closeOverlay(true); createProject(text); return; }
    if (purpose === 'web') { closeOverlay(true); openSession({ cwd: '~', web: text.split(/\s+/)[0] }); return; }
    if (purpose === 'about') { goSession(target.cwd, `About ${target.file}: ${text}`); sfx('select'); return; }
    if (purpose === 'to') { if (target.thread) continueThread(target.thread, text); else goSession(target.cwd, text); sfx('select'); return; }
    closeOverlay();
    if (sendText(text)) sfx('select');
    else box.value = text;
  } else if (b === 'B') {
    if (S.comp.listening) return;
    box.value = '';
    sfx('back');
    closeOverlay();
  } else if (b === 'X') {
    box.value = '';
    $('composer-title').textContent = 'Cleared';
    $('composer-sub').textContent = `hold ${S.comp.key} to talk`;
  } else if (b === 'Y') {
    box.focus();
    toast('Typing: press STEAM + X for the on-screen keyboard');
  } else if (b === 'R2') {
    startTalk();
    setTimeout(stopTalk, 3000); // mouse/touch click on the hint: record 3 s
  }
}
$('composer-text').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); composerDown('A'); }
  if (e.key === 'Escape') { e.preventDefault(); composerDown('B'); }
});

// ------------------------------------------------------------------ controls map
const CALLOUTS = [
  { part: 'select', side: 'L', y: -10, title: 'View ⧉', desc: 'this map · hold + ↑↓ text size' },
  { part: 'dpad', side: 'L', y: 44, title: 'D-pad', desc: 'move · menus · prompt history' },
  { part: 'ls', side: 'L', y: 98, title: 'Left stick', desc: 'move · L3: tab (autocomplete)' },
  { part: 'ltp', side: 'L', y: 168, title: 'Left trackpad', desc: 'circle ↻ scroll · click: latest' },
  { part: 'start', side: 'R', y: -10, title: 'Menu ☰', desc: 'home' },
  { part: 'a', side: 'R', y: 44, title: 'A · B · X · Y', desc: 'enter · esc · / commands · mode' },
  { part: 'rs', side: 'R', y: 98, title: 'Right stick', desc: 'scroll · R3: latest' },
  { part: 'rtp', side: 'R', y: 168, title: 'Right trackpad', desc: 'cursor · click' },
];
const GRIPS = [
  ['L1 · R1', 'switch session'], ['L2', 'hold: prompt ring'], ['R2', 'hold to talk'], ['L4', 'stop Claude (esc)'],
  ['L5', 'changes (git diff)'], ['R4', 'hold to talk'], ['R5', 'paste'], ['⧉ + R5', 'copy'], ['⧉ + A', 'run a command in the background'], ['⧉ + ↑↓', 'text size'], ['⧉ + B', 'close tab'],
];
function renderHelp() {
  $('help-sub').textContent = pad.source === 'direct' ? 'Reading the Deck’s controller directly, so any Steam controller layout works.' : pad.source === 'gamepad' ? 'Using Steam’s virtual gamepad: the trackpads and back grips need direct input (see settings).' : 'No controller input yet.';
  $('help-map').innerHTML = deckMap(600, CALLOUTS) + `<div class="grips" style="position:relative;left:auto;bottom:auto;transform:none;margin-top:64px">${GRIPS.map(([k, v]) => `<div><b>${k}</b><span>${v}</span></div>`).join('')}</div>`;
  requestAnimationFrame(fitHelp);
}
// The map is laid out for Medium; at larger sizes it is scaled down to fit the screen,
// callouts included (they hang outside the drawing).
function fitHelp() {
  const wrap = $('help-map');
  if (S.overlay !== 'help' || !wrap.firstChild) return;
  wrap.style.transform = '';
  const box = wrap.getBoundingClientRect();
  let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
  for (const el of wrap.querySelectorAll('.deckmap, .deckmap *, .grips')) {
    const q = el.getBoundingClientRect();
    l = Math.min(l, q.left); r = Math.max(r, q.right); t = Math.min(t, q.top); b = Math.max(b, q.bottom);
  }
  const room = $('help').getBoundingClientRect();
  const k = Math.min(1, (room.width - 32) / (r - l), (room.bottom - box.top - 12) / (b - box.top));
  // Scaled around the screen's centre, then shifted so what is drawn (not the box) is centred.
  // Rects are in screen pixels; the transform is in the element's own (u = unzoomed) pixels.
  const u = wrap.offsetWidth / box.width;
  const c = room.left + room.width / 2;
  wrap.style.transformOrigin = `${(c - box.left) * u}px 0`;
  wrap.style.transform = `translateX(${k * (c - (l + r) / 2) * u}px) scale(${k})`;
}
window.addEventListener('resize', () => requestAnimationFrame(fitHelp));

// ------------------------------------------------------------------ new project (by voice)
function newProject() {
  if (!voice) { toast('Turn voice on in settings to name projects by voice', true); return; }
  S.comp.purpose = 'project';
  S.comp.target = null;
  $('composer-text').value = '';
  openOverlay('composer');
  renderComposerKeys();
  $('composer-title').textContent = 'Name your new project';
  $('composer-sub').textContent = 'hold R2 and say a name, like “space game”';
}

async function createProject(name) {
  const res = await deck.createProject(name, S.prof);
  if (!res || res.error) { toast(res?.error || 'Could not create the project', true); return; }
  toast(res.existed ? `Opening ${res.name}` : `Created ${tilde(res.path)}`);
  await openSession({ cwd: res.path });
}

// ------------------------------------------------------------------ tour
const TUT_KEY = 'deckhand.tour3';
const PART = { A: 'a', B: 'b', X: 'x', Y: 'y', UP: 'dpad', DOWN: 'dpad', LEFT: 'dpad', RIGHT: 'dpad', L1: 'l1', R1: 'r1', L2: 'l2', R2: 'r2', L4: 'l4', R4: 'r4', L5: 'l5', R5: 'r5', SELECT: 'select', START: 'start', RS: 'rs', CIRCLE: 'ltp', RPAD: 'rtp', LPAD: 'ltp' };
const ARROW_LABEL = { UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→' };
$('tutorial').addEventListener('wheel', () => { if (STEPS[S.tut.i].expect.includes('RS')) tutPress('RS'); });
$('tut-deck').addEventListener('click', (e) => {
  // Touch/mouse fallback: tapping a lit control counts as pressing it.
  const part = e.target.closest('.part')?.dataset.part;
  const st = STEPS[S.tut.i];
  const btn = st.expect.find((b) => PART[b] === part);
  if (btn && btn !== 'VOICE' && btn !== 'RING') tutPress(btn);
});

$('tut-back').addEventListener('click', () => tutNav('back'));
$('tut-next').addEventListener('click', () => tutNav('next'));
$('tut-end').addEventListener('click', () => tutNav('end'));

function tutNav(dir) {
  if (!S.tut || S.tut.listening) return;
  if (dir === 'end') { finishTutorial(true); return; }
  if (S.tut.busy) return;
  if (dir === 'back' && S.tut.i === 0) { sfx('move'); return; }
  S.tut.got = new Set();
  S.tut.voiceFailed = false;
  if (dir === 'next' && S.tut.i >= STEPS.length - 1) { finishTutorial(false); return; }
  S.tut.i += dir === 'back' ? -1 : 1;
  sfx(dir === 'back' ? 'back' : 'move');
  renderTut();
}

function startTutorial() {
  S.tut = { i: 0, got: new Set(), busy: false, listening: false, voiceFailed: false };
  openOverlay('tutorial');
}

// The Deck as large as the space between the progress bar and the step card allows.
function drawTutDeck() {
  const wrap = $('tut-deck');
  const w = Math.round(Math.max(260, Math.min(wrap.clientWidth - 40, ((wrap.clientHeight - 90) * 1024) / 414, 1100)));
  if (wrap.dataset.w !== String(w)) { wrap.innerHTML = deckMap(w); wrap.dataset.w = w; }
}
new ResizeObserver(() => { if (S.overlay === 'tutorial') { drawTutDeck(); renderTutParts(); } }).observe($('tut-deck'));

function renderTutParts() {
  const st = STEPS[S.tut.i];
  $('tut-deck').querySelectorAll('.part').forEach((p) => { p.classList.toggle('hl', st.parts.includes(p.dataset.part)); });
}

function tutStatus(kind, html) {
  const el = $('tut-status');
  el.className = 'tut-status' + (kind ? ` ${kind}` : '');
  el.innerHTML = html;
}

function markHit(b) {
  $('tut-deck').querySelectorAll(`[data-part="${PART[b]}"]`).forEach((p) => p.classList.add('hit'));
}

function progress(st) {
  return '<span class="pill">' + st.expect.map((e) => {
    const label = ARROW_LABEL[e] ? `<b style="font-size:16px">${ARROW_LABEL[e]}</b>` : glyph(e);
    return `<span style="opacity:${S.tut.got.has(e) ? 1 : 0.4}">${label}${S.tut.got.has(e) ? ' ✓' : ''}</span>`;
  }).join('') + '</span>';
}

function renderTut() {
  const st = STEPS[S.tut.i];
  S.circ.tutAcc = 0;
  $('tut-count').innerHTML = `<b>Step ${S.tut.i + 1}</b> of ${STEPS.length}`;
  $('tut-fill').style.width = `${(S.tut.i / STEPS.length) * 100}%`;
  $('tut-pct').textContent = `${Math.round((S.tut.i / STEPS.length) * 100)}% done`;
  drawTutDeck();
  $('tut-title').textContent = st.title;
  $('tut-back').disabled = S.tut.i === 0;
  $('tut-nopad').hidden = pad.connected;
  $('tut-body').innerHTML = st.body;
  $('tut-deck').querySelectorAll('.part').forEach((p) => { p.classList.toggle('hl', st.parts.includes(p.dataset.part)); p.classList.remove('hit'); });
  if (st.voice && !voice) tutStatus('warn', 'Voice is off in settings. Press A to skip this step.');
  else if (st.all) tutStatus('', progress(st));
  else if (st.demoAsk) {
    tutStatus('warn', '<span class="pill">● Claude asks: Create src/game/spawner.ts?  1. Yes  2. Yes, allow all edits  3. No</span>');
    sfx('ask');
    pad.rumble(0.55, 0.8, 220);
  } else tutStatus('', '');
  renderHud();
}

function tutPress(b) {
  const st = STEPS[S.tut.i];
  if (S.tut.busy || S.tut.listening) return;
  if (b === 'START' && !st.expect.includes('START')) { tutStatus('warn', 'To leave the tour, hold ☰ for a second.'); return; }
  if ((b === 'L1' || b === 'R1') && !st.expect.includes(b)) { tutNav(b === 'L1' ? 'back' : 'next'); return; }
  if (st.voice && b === 'A' && (!voice || S.tut.voiceFailed)) { tutDone('Skipped for now'); return; }
  if (!st.expect.includes(b)) { sfx('move'); return; }
  S.tut.got.add(b);
  markHit(b);
  if (st.all && !st.expect.every((e) => S.tut.got.has(e))) {
    sfx('move');
    pad.rumble(0, 0.3, 30);
    tutStatus('', progress(st));
    return;
  }
  tutDone();
}

function tutDone(note) {
  S.tut.busy = true;
  sfx('select');
  pad.rumble(0.2, 0.45, 70);
  tutStatus('ok', `✓ ${note || 'Nice'}`);
  setTimeout(() => {
    S.tut.busy = false;
    S.tut.got = new Set();
    S.tut.voiceFailed = false;
    if (S.tut.i >= STEPS.length - 1) finishTutorial(false);
    else { S.tut.i++; renderTut(); }
  }, note ? 1700 : 650);
}

function finishTutorial(skipped) {
  localStorage.setItem(TUT_KEY, '1');
  toast(skipped ? 'Tour skipped. Replay it from Home any time.' : 'All set. Pick a project.');
  openOverlay('home');
}

async function tutVoiceStart() {
  if (!voice || S.tut.listening || S.tut.busy) return;
  S.tut.listening = true;
  sfx('micOn');
  pad.rumble(0.15, 0.3, 50);
  tutStatus('', '<span class="pill" style="color:var(--red)">● listening… let go when you’re done</span>');
  try {
    await voice.start();
  } catch (err) {
    S.tut.listening = false;
    S.tut.voiceFailed = true;
    tutStatus('warn', `${esc(err.message)}. Press A to skip.`);
  }
}

async function tutVoiceStop() {
  if (!S.tut.listening) return;
  S.tut.listening = false;
  sfx('micOff');
  tutStatus('', S.voiceState.startsWith('loading') ? 'Getting voice ready (first time only)…' : 'Transcribing…');
  try {
    const text = await voice.stop();
    if (!text) { tutStatus('warn', 'Didn’t catch that. Hold a little longer and try again.'); return; }
    markHit('R2');
    tutDone(`Heard: “${esc(text)}”`);
  } catch (err) {
    S.tut.voiceFailed = true;
    tutStatus('warn', `${esc(err.message)}. Press A to skip.`);
  }
}

// ------------------------------------------------------------------ paste (R5)
// Pastes the clipboard (text copied in the browser, a sign-in code, a URL) into the terminal,
// or into the voice box when it is open.
async function pasteClipboard() {
  let text = '';
  try { text = (await deck.readClipboard?.()) || ''; } catch { /* no clipboard */ }
  text = text.replace(/\r\n?/g, '\n');
  if (!text.trim()) { toast('The clipboard is empty. Copy something first, then press R5.', true); return; }
  if (S.overlay === 'composer') {
    const box = $('composer-text');
    box.value = (box.value ? `${box.value} ` : '') + text.trim();
    toast('Pasted');
    return;
  }
  const s = active();
  if (!s || s.status === 'exited') { toast('Open a session first, then press R5 to paste', true); return; }
  s.term.paste(text.length > 1 && !text.includes('\n') ? text.trim() : text);
  s.term.scrollToBottom();
  sfx('select');
  toast(`Pasted ${text.length > 40 ? `${text.trim().slice(0, 37)}…` : text.trim()} · A to send`);
}

// Copy (⧉ + R5): what is selected in the terminal, otherwise Claude's last reply.
async function copyText() {
  const s = active();
  if (!s) { toast('Open a session first', true); return; }
  let text = s.term.getSelection();
  let what = 'the selection';
  if (!text && s.kind === 'claude') { text = (await deck.lastReply?.(s.id).catch(() => '')) || ''; what = 'Claude’s last reply'; }
  if (!text.trim()) {
    toast(s.kind === 'claude' ? 'Nothing to copy yet: Claude hasn’t replied. To pick text, ⧉ + right trackpad click and drag.' : 'Select text first: ⧉ + right trackpad click, then drag', true);
    return;
  }
  deck.writeClipboard(text);
  sfx('select');
  toast(`Copied ${what} (${text.length > 999 ? `${Math.round(text.length / 1000)}k` : text.length} characters) · R5 pastes it`);
}

// ------------------------------------------------------------------ input routing
const TALK = new Set(['R2', 'R4']);

function terminalDown(b) {
  const s = active();
  if (b === 'R5') { if (pad.isHeld('SELECT')) { S.selectCombo = true; copyText(); } else pasteClipboard(); return; }
  if (b === 'START') { openOverlay('home'); sfx('open'); return; }
  if (b === 'L2') { openRing('l2'); return; }
  if (TALK.has(b)) { startTalk(b); return; }
  if (b === 'L5') { if (s) openChanges(s.cwd); else openOverlay('home'); return; }
  if (!s) return;
  if (s.status === 'exited' && b === 'B') { closeSession(s); return; }
  // Claude's permission prompt: the card takes the D-pad and A/Y/B.
  if (s.status === 'asking' && s.ask) {
    const n = s.ask.options.length;
    if (b === 'UP' || b === 'DOWN') { S.askFocus = (S.askFocus + (b === 'DOWN' ? 1 : -1) + n) % n; sfx('move'); renderAsk(); return; }
    if (b === 'A') { answerAsk(); return; }
    if (b === 'Y' && n >= 3) { answerAsk(1); return; }
  }
  switch (b) {
    case 'A': if (pad.isHeld('SELECT')) { S.selectCombo = true; toBackground(s); break; } deck.write(s.id, KEYS.ENTER); break;
    case 'B': if (pad.isHeld('SELECT')) { S.selectCombo = true; requestClose(s); break; } deck.write(s.id, KEYS.ESC); break;
    case 'L4': deck.write(s.id, KEYS.ESC); break;
    case 'X': deck.write(s.id, '/'); break;
    case 'Y': deck.write(s.id, KEYS.SHIFT_TAB); break;
    case 'L3': deck.write(s.id, KEYS.TAB); break;
    case 'R3': case 'LPAD': if (inAppScreen(s)) wheel(s, 400); else s.term.scrollToBottom(); break;
    case 'L1': if (S.sessions.length > 1) { activate(S.active - 1); sfx('move'); } break;
    case 'R1': if (S.sessions.length > 1) { activate(S.active + 1); sfx('move'); } break;
    case 'UP': case 'DOWN': case 'LEFT': case 'RIGHT':
      if (pad.isHeld('SELECT')) {
        S.selectCombo = true;
        if (b === 'UP' || b === 'DOWN') setFont(b === 'UP' ? 1 : -1);
      } else deck.write(s.id, arrowSeq(s, b));
      break;
  }
}

function overlayDown(b) {
  if (b === 'L4' && S.overlay !== 'tutorial') b = 'B';
  switch (S.overlay) {
    case 'home': {
      const it = homeItems()[S.focus];
      if (CYCLE[it?.kind] && ['A', 'X', 'LEFT', 'RIGHT'].includes(b) && !(it.kind === 'profile' && b === 'X')) cycleItem(it, b === 'X' || b === 'LEFT' ? -1 : 1);
      else if (b === 'B' && pad.isHeld('SELECT') && it?.kind === 'thread') { S.selectCombo = true; requestDelete(it.thread); }
      else if (b === 'B' && S.homeView) openSettings(false);
      else if (b === 'R5' && it?.kind === 'web') openWebLink();
      else if (b === 'A') activateHome();
      else if (b === 'X' && it?.kind === 'session') requestClose(it.session);
      else if (b === 'X' && it?.cwd) activateHome(true);
      else if ((b === 'Y' || b === 'L5') && it?.cwd) openChanges(it.cwd);
      else if (TALK.has(b)) startTalk(b);
      else if ((b === 'B' || b === 'START') && S.sessions.length) { sfx('back'); closeOverlay(true); }
      else if (b === 'UP' || b === 'DOWN') setHomeFocus(S.focus + (b === 'DOWN' ? 1 : -1));
      else if (b === 'L1' || b === 'R1') jumpSection(b === 'R1' ? 1 : -1);
      break;
    }
    case 'changes':
      if (b === 'UP' || b === 'L1') changesFile(-1);
      else if (b === 'DOWN' || b === 'R1') changesFile(1);
      else if (TALK.has(b)) startTalk(b);
      else if (b === 'Y' && S.ch) goSession(S.ch.cwd, 'Commit the current changes with a clear message.');
      else if (b === 'X') revertCurrent();
      else if (b === 'LPAD') $('ch-body').scrollTop = 0;
      else if (b === 'B' || b === 'L5') { sfx('back'); closeOverlay(); }
      else if (b === 'START') openOverlay('home');
      break;
    case 'wheel':
      if (b === 'UP') setWheel(0);
      else if (b === 'RIGHT') setWheel(Math.round(prompts.length / 4));
      else if (b === 'DOWN') setWheel(Math.round(prompts.length / 2));
      else if (b === 'LEFT') setWheel(Math.round((prompts.length * 3) / 4));
      else if (b === 'B') cancelWheel();
      break;
    case 'composer':
      if (b === 'R5') pasteClipboard();
      else if (TALK.has(b)) startTalk(b);
      else composerDown(b);
      break;
    case 'help':
      if (b === 'Y') startTutorial();
      else if (b === 'B' || b === 'START' || b === 'A') { closeOverlay(); sfx('back'); }
      break;
    case 'tutorial': {
      const st = STEPS[S.tut.i];
      if (b === 'L2' && st.expect.includes('RING') && !S.tut.busy) openRing('l2');
      else if (TALK.has(b) && st.voice) { S.comp.key = b; tutVoiceStart(); }
      else tutPress(b);
      break;
    }
  }
}

// Tells Deckhand you are here (at most every 20 s), so the screen stays on while you use it.
function noteActivity() {
  const now = Date.now();
  if (now - (S.activeAt || 0) < 20000) return;
  S.activeAt = now;
  deck.activity?.();
}
// Claude working in any tab counts too.
setInterval(() => { if (S.sessions.some((s) => s.status === 'working')) { S.activeAt = 0; noteActivity(); } }, 60000);
window.addEventListener('keydown', noteActivity, true);
window.addEventListener('pointerdown', noteActivity, true);

function onDown(b) {
  noteActivity();
  if (b === 'SELECT') { S.selectCombo = false; return; }
  if (b === 'RPAD') return; // the right pad is the cursor: Steam sends its clicks
  if (b === 'GUIDE' || b === 'QAM') return; // Steam's own buttons
  if (S.overlay) overlayDown(b);
  else terminalDown(b);
}
function onRepeat(b) {
  if (S.overlay === 'home' && (b === 'UP' || b === 'DOWN')) setHomeFocus(S.focus + (b === 'DOWN' ? 1 : -1));
  else if (S.overlay === 'changes' && (b === 'UP' || b === 'DOWN')) changesFile(b === 'DOWN' ? 1 : -1);
  else if (!S.overlay && active() && !pad.isHeld('SELECT') && !(active().status === 'asking' && active().ask)) deck.write(active().id, arrowSeq(active(), b));
}
function onUp(b) {
  if (b === 'RPAD') return;
  if (b === 'SELECT' && S.overlay === 'tutorial') { if (!S.selectCombo) tutPress('SELECT'); return; }
  if (b === 'SELECT') {
    if (!S.selectCombo) { if (S.overlay === 'help') closeOverlay(); else openOverlay('help'); sfx('open'); }
    return;
  }
  if (b === 'L2' && S.overlay === 'wheel' && S.ringMode === 'l2') fireWheel();
  if (TALK.has(b)) {
    if (S.overlay === 'tutorial' && S.comp.key === b) tutVoiceStop();
    else if (S.comp.key === b) stopTalk();
  }
}

// A real keyboard while direct input is on (Steam's echoes of the controller are filtered out).
function onRealKey(key, shift) {
  const s = active();
  if (S.overlay || !s) return;
  const map = { Enter: '\r', Escape: '\x1b', Tab: shift ? '\x1b[Z' : '\t', ' ': ' ', Backspace: '\x7f', PageUp: '\x1b[5~', PageDown: '\x1b[6~', Home: '\x1b[H', End: '\x1b[F' };
  const arrows = { ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT' };
  if (arrows[key]) deck.write(s.id, arrowSeq(s, arrows[key]));
  else if (map[key]) deck.write(s.id, map[key]);
}

const pad = new Input({ onDown, onUp, onRepeat, overlayActive: () => !!S.overlay, onRealKey });
pad.onConnectChange = (connected, source) => {
  renderChips();
  if (S.overlay === 'tutorial') $('tut-nopad').hidden = connected;
  if (S.overlay === 'help') renderHelp();
  deck.diag?.(`input source=${source}`);
};
pad.attachDirect(deck);

// ------------------------------------------------------------------ cursor
// The right trackpad is a plain mouse cursor (Steam's trackpad mouse): point, click with a pad
// click, drag over the terminal to select text, which is copied for R5. The pointer hides after
// a few seconds without moving.
let cursorTimer;
function cursorIdle() { clearTimeout(cursorTimer); document.body.classList.remove('cursor-idle'); cursorTimer = setTimeout(() => document.body.classList.add('cursor-idle'), 3000); }
window.addEventListener('pointermove', cursorIdle, { capture: true, passive: true });
cursorIdle();

// Claude Code turns on mouse reporting, so a plain drag would go to it instead of selecting.
// xterm selects anyway when Shift is held: replay the press with Shift set. (Only then: without
// mouse reporting a Shift press extends the old selection instead of starting a new one.)
window.addEventListener('mousedown', (e) => {
  if (!e.isTrusted || e.shiftKey || e.button !== 0 || !e.target.closest?.('.xterm')) return;
  const mode = active()?.term.modes?.mouseTrackingMode;
  if (!mode || mode === 'none') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const init = {};
  for (const k of ['clientX', 'clientY', 'screenX', 'screenY', 'button', 'buttons', 'detail', 'ctrlKey', 'altKey', 'metaKey', 'view']) init[k] = e[k];
  e.target.dispatchEvent(new MouseEvent('mousedown', { ...init, shiftKey: true, bubbles: true, cancelable: true, composed: true }));
}, true);

window.addEventListener('mouseup', () => {
  setTimeout(() => {
    const text = active()?.term.getSelection();
    if (!text?.trim() || text === S.mouseCopied) return;
    S.mouseCopied = text;
    deck.writeClipboard?.(text);
    toast(`Copied ${text.length > 40 ? `${text.trim().slice(0, 37)}…` : text.trim()} · R5 pastes`);
  }, 0);
}, true);

// ------------------------------------------------------------------ analog loop: sticks + trackpads
const TAU = Math.PI * 2;
const LINES_PER_TURN = config.circleScrollLines || 36;

// Claude Code draws full-screen on the terminal's alternate screen, which has no scrollback:
// it scrolls its own conversation when it receives mouse-wheel events. So in that mode Deckhand
// sends wheel events (SGR encoding, the one Claude Code turns on) instead of moving xterm's view.
function inAppScreen(s) { return s.term.buffer.active.type === 'alternate'; }
function wheel(s, lines) {
  const mode = s.term.modes?.mouseTrackingMode;
  if (!mode || mode === 'none') {
    // No mouse reporting: Page Up / Page Down are the next best thing, one per half screen.
    s.pageAcc = (s.pageAcc || 0) + lines;
    const half = Math.max(4, s.term.rows >> 1);
    while (Math.abs(s.pageAcc) >= half) { deck.write(s.id, s.pageAcc > 0 ? '\x1b[6~' : '\x1b[5~'); s.pageAcc -= Math.sign(s.pageAcc) * half; }
    return;
  }
  const col = Math.max(1, s.term.cols >> 1), row = Math.max(1, s.term.rows >> 1);
  const btn = lines > 0 ? 65 : 64;
  const sgr = s.term._core?.coreMouseService?.activeEncoding !== 'DEFAULT';
  const one = sgr ? `\x1b[<${btn};${col};${row}M` : `\x1b[M${String.fromCharCode(32 + btn, 32 + col, 32 + row)}`;
  deck.write(s.id, one.repeat(Math.min(Math.abs(lines) > 100 ? 300 : 20, Math.abs(lines))));
}

function scrollTarget(lines) {
  if (!lines) return;
  const s = active();
  if (!S.overlay && s) { if (inAppScreen(s)) wheel(s, lines); else s.term.scrollLines(lines); }
  else if (S.overlay === 'changes') $('ch-body').scrollTop += lines * 23;
  else if (S.overlay === 'composer') $('composer-text').scrollTop += lines * 24;
}

function analog(now) {
  const { lx, ly, ry } = pad.axes;
  if (Math.abs(lx) > 0.3 || Math.abs(ly) > 0.3 || Math.abs(ry) > 0.3 || pad.lpad || pad.rpad) noteActivity();

  // Ring aimed with the left stick while L2 is held.
  if (S.overlay === 'wheel' && S.ringMode === 'l2' && Math.hypot(lx, ly) > 0.5) {
    let ang = Math.atan2(lx, -ly);
    if (ang < 0) ang += TAU;
    setWheel(Math.round(ang / (TAU / prompts.length)) % prompts.length);
  }

  // Holding ☰ for about a second leaves the tour (a tap is just a button in the tour).
  const startHeld = pad.held.get('START');
  if (S.overlay === 'tutorial' && startHeld && now - startHeld.since > 900 && !startHeld.used) { startHeld.used = true; finishTutorial(true); }

  // Right stick: scroll.
  if (S.overlay === 'tutorial' && Math.abs(ry) > 0.5 && STEPS[S.tut.i].expect.includes('RS')) tutPress('RS');
  if (ry) {
    S.stickAcc = (S.stickAcc || 0) + ry * ry * Math.sign(ry) * 1.6;
    const lines = Math.trunc(S.stickAcc);
    if (lines) { S.stickAcc -= lines; scrollTarget(lines); }
  }

  // Left trackpad: circular scrolling. Clockwise = down, faster turns scroll further.
  const lp = pad.lpad;
  const spin = $('spin');
  if (lp && Math.hypot(lp.x, lp.y) > 0.28) {
    const a = Math.atan2(lp.y, lp.x);
    const c = S.circ;
    if (c.prev !== null) {
      let d = a - c.prev;
      if (d > Math.PI) d -= TAU;
      if (d < -Math.PI) d += TAU;
      const dt = Math.max(8, now - c.t) / 1000;
      const revPerSec = Math.abs(d) / TAU / dt;
      const accel = 1 + Math.min(3, revPerSec * 0.9);
      const lines = (d / TAU) * LINES_PER_TURN * accel;
      if (S.overlay === 'home') {
        c.homeAcc += d;
        const step = TAU / 10;
        while (c.homeAcc > step) { c.homeAcc -= step; setHomeFocus(S.focus + 1); }
        while (c.homeAcc < -step) { c.homeAcc += step; setHomeFocus(S.focus - 1); }
      } else if (S.overlay === 'tutorial') {
        c.tutAcc += d;
        if (Math.abs(c.tutAcc) > Math.PI * 1.5 && STEPS[S.tut.i].expect.includes('CIRCLE')) tutPress('CIRCLE');
      } else {
        c.acc += lines;
        const whole = Math.trunc(c.acc);
        if (whole) { c.acc -= whole; scrollTarget(whole); }
      }
      if (!S.overlay || S.overlay === 'changes' || S.overlay === 'composer') {
        spin.hidden = false;
        $('spin-arc').style.transform = `rotate(${(a * 180) / Math.PI - 30}deg)`;
        const dot = $('spin-dot');
        dot.setAttribute('cx', 24 + Math.cos(a) * 19);
        dot.setAttribute('cy', 24 + Math.sin(a) * 19);
        if (Math.abs(d) > 0.01) $('spin-title').textContent = d > 0 ? 'scroll ↓' : 'scroll ↑';
        const s = active();
        if (!S.overlay && s) {
          const buf = s.term.buffer.active;
          $('spin-sub').textContent = inAppScreen(s) ? 'scrolling Claude’s view' : buf.viewportY >= buf.baseY ? 'at the latest · click: latest' : `${buf.baseY - buf.viewportY} lines up · click: latest`;
        } else $('spin-sub').textContent = S.overlay === 'composer' ? 'what you said' : 'diff';
        c.hideAt = now + 700;
      }
    }
    c.prev = a;
    c.t = now;
  } else {
    S.circ.prev = null;
    if (!spin.hidden && now > S.circ.hideAt) spin.hidden = true;
  }

  requestAnimationFrame(analog);
}
requestAnimationFrame(analog);

// ------------------------------------------------------------------ start
document.body.classList.add('no-tabs');
renderChips();
renderHud();
renderCrumb();
if (!localStorage.getItem(TUT_KEY) && !params.has('selftest') && !params.has('s')) startTutorial();
else openOverlay('home');
if (voice) setTimeout(() => voice.warmUp(), 4000);
if (!params.has('selftest') && !params.has('s')) reopenTabs();

if (params.has('selftest')) runSelftest();
if (params.has('s')) demoScreen(params.get('s'));

// Screenshot/demo states for the browser preview (?s=home|session|ask|voice|ring|changes|help|tour).
async function demoScreen(which) {
  if (which === 'home') { openOverlay('home'); return; }
  if (which === 'help') { openOverlay('help'); return; }
  if (which === 'tour') { startTutorial(); S.tut.i = +(params.get('step') || 4) - 1; renderTut(); return; }
  if (which === 'changes') { await openChanges('/home/deck/Projects/space-game'); return; }
  closeOverlay(true);
  if (which === 'work') {
    // Profiles preview (?profiles): a personal tab and a work tab, the work one in front.
    await openSession({ cwd: '/home/deck/Projects/space-game' });
    await openSession({ cwd: '/home/deck/Work/platform' });
    return;
  }
  const s = await openSession({ cwd: which === 'steps' ? '/home/deck/Projects/notes' : '/home/deck/Projects/space-game' });
  if (!s) return;
  await new Promise((r) => setTimeout(r, 600));
  if (which === 'ask') { sendText('fix the spawner'); return; }
  if (which === 'background') { sendText('start the dev server'); return; }
  if (which === 'steps') { sendText('start the dev server'); return; }
  if (which === 'voice') { S.comp.purpose = 'prompt'; openOverlay('composer'); renderComposerKeys(); $('composer').classList.add('listening'); $('composer-title').textContent = 'Listening…'; $('composer-sub').textContent = 'release R2 when you’re done'; $('composer-text').value = 'Now make every tenth wave a boss wave and give the boss a health bar'; return; }
  if (which === 'ring') { S.demo = true; openRing('l2'); setWheel(1); moveFinger(0.5, -0.45); }
}

async function runSelftest() {
  const report = { terminal: typeof Terminal === 'function', gamepadApi: typeof navigator.getGamepads === 'function', padSource: pad.source };
  closeOverlay(true);
  const s = await openSession({ cwd: '~', kind: 'shell' });
  report.session = !!s;
  if (s) {
    await new Promise((r) => setTimeout(r, 1200));
    deck.write(s.id, "printf '\\033[1;38;5;75mDeckhand self-test\\033[0m  cols=%s rows=%s\\n' $(tput cols) $(tput lines)\r");
    await new Promise((r) => setTimeout(r, 1500));
    const b = s.term.buffer.active;
    let text = '';
    for (let i = 0; i < b.length; i++) text += (b.getLine(i)?.translateToString(true) ?? '') + '\n';
    report.output = text.trim().split('\n').slice(-3);
    report.ptySize = /cols=(\d+) rows=(\d+)/.exec(text)?.slice(1).map(Number);
    report.termSize = [s.term.cols, s.term.rows];
    report.git = await deck.gitSummary?.(s.cwd).then((g) => ({ git: g.git })).catch((e) => String(e));
  }
  report.voiceWorker = await new Promise((resolve) => {
    const w = new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { resolve(data.type === 'pong' ? 'ok' : data); w.terminate(); };
    w.onerror = (e) => resolve('error: ' + e.message);
    w.postMessage({ type: 'ping' });
    setTimeout(() => resolve('timeout'), 15000);
  });
  report.crossOriginIsolated = self.crossOriginIsolated;
  report.padSourceLater = pad.source;
  if (params.has('mic') && voice) {
    // Full push-to-talk path with Chromium's fake microphone (fed from a WAV file).
    await voice.start();
    await new Promise((r) => setTimeout(r, 4500));
    report.micTranscript = await voice.stop();
    report.newProject = await deck.createProject('Space Game!');
  }
  const sample = params.get('voice');
  if (sample) {
    const t0 = performance.now();
    const ac = new AudioContext({ sampleRate: 16000 });
    const audio = (await ac.decodeAudioData(await (await fetch(sample)).arrayBuffer())).getChannelData(0);
    const w = new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' });
    report.transcript = await new Promise((resolve) => {
      w.onmessage = ({ data }) => { if (data.type === 'result' || data.type === 'error') resolve(data.text ?? 'error: ' + data.message); };
      w.postMessage({ type: 'transcribe', id: 1, audio, model: config.voice.model, language: config.voice.language });
    });
    report.transcribeMs = Math.round(performance.now() - t0);
  }
  deck.selftestDone?.(report);
}

// Errors in the window go to the log too.
window.addEventListener('error', (e) => deck.diag?.(`window error: ${e.message} ${e.filename?.split('/').pop() || ''}:${e.lineno || ''}`));
window.addEventListener('unhandledrejection', (e) => deck.diag?.(`window promise error: ${e.reason?.message || e.reason}`));

// ------------------------------------------------------------------ input diagnostics
// Written to ~/.config/deckhand/diagnostics.log so controller problems can be diagnosed.
if (deck.diag) {
  const d = (m) => deck.diag(m);
  d(`ui start overlay=${S.overlay} gamepads=${[...navigator.getGamepads()].filter(Boolean).length} source=${pad.source}`);
  window.addEventListener('gamepadconnected', (e) => {
    const p = e.gamepad;
    d(`gamepadconnected id="${p.id}" mapping="${p.mapping}" axes=${p.axes.length} buttons=${p.buttons.length}`);
  });
  let lastSig = '';
  deck.onPad?.((st) => {
    const sig = `buttons=[${st.buttons.join(',')}] lpad=${st.lpad ? 'touch' : '-'} rpad=${st.rpad ? 'touch' : '-'}`;
    if (sig !== lastSig) { lastSig = sig; d(`direct ${sig}`); }
  });
}
