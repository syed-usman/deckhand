// Deckhand UI: sessions, controller actions, overlays.
import { Input } from './gamepad.js';
import { sfx, setSoundEnabled } from './fx.js';
import { Voice } from './voice.js';
import { deckSvg, STEPS } from './tutorial.js';

const deck = window.deck || (await import('./mock-bridge.js')).createMockDeck();
const $ = (id) => document.getElementById(id);
const config = await deck.getConfig();
setSoundEnabled(config.sounds !== false);

const S = {
  sessions: [],
  active: -1,
  overlay: null,
  focus: 0,
  wheelSel: -1,
  selectCombo: false,
  fontSize: config.fontSize || 15,
  comp: { listening: false, busy: false, fresh: false, purpose: 'prompt' },
  tut: { i: 0, got: new Set(), busy: false, listening: false, voiceFailed: false },
  wheelPractice: false,
  voiceState: config.voice?.enabled ? 'idle' : 'off',
};

// ------------------------------------------------------------------ glyphs + hints
const DPAD = '<svg viewBox="0 0 24 24"><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z"/></svg>';
function glyph(k) {
  if (k === 'A' || k === 'B' || k === 'X' || k === 'Y') return `<span class="g g-${k.toLowerCase()}">${k}</span>`;
  if (k === 'L1' || k === 'R1') return `<span class="g g-pill">${k}</span>`;
  if (k === 'L2' || k === 'R2') return `<span class="g g-trig">${k}</span>`;
  if (k === 'LS' || k === 'RS') return `<span class="g g-stick">${k[0]}</span>`;
  if (k === 'L3' || k === 'R3') return `<span class="g g-stick">${k}</span>`;
  if (k === 'DPAD') return `<span class="g g-dpad">${DPAD}</span>`;
  if (k === 'START') return '<span class="g g-sys">☰</span>';
  if (k === 'SELECT') return '<span class="g g-sys">⧉</span>';
  return `<span class="g">${k}</span>`;
}
const hint = (keys, label, btn) =>
  `<span class="hint" ${btn ? `data-btn="${btn}"` : ''}>${[].concat(keys).map(glyph).join('')}${label}</span>`;

// ------------------------------------------------------------------ terminal theme
const THEME = {
  background: '#10131c', foreground: '#e6e8ef', cursor: '#f08a5d', cursorAccent: '#10131c',
  selectionBackground: 'rgba(240,138,93,0.30)',
  black: '#1c2030', red: '#ff6f7d', green: '#5ee0a0', yellow: '#ffc25c', blue: '#6cb4ff', magenta: '#c49bff', cyan: '#5fd7e0', white: '#d8dce8',
  brightBlack: '#5b6175', brightRed: '#ff8f9a', brightGreen: '#86f0bd', brightYellow: '#ffd68a', brightBlue: '#94c8ff', brightMagenta: '#d8bcff', brightCyan: '#8be8ef', brightWhite: '#ffffff',
};

// ------------------------------------------------------------------ sessions
const KEYS = { ENTER: '\r', ESC: '\x1b', TAB: '\t', SHIFT_TAB: '\x1b[Z' };
const ARROWS = { UP: 'A', DOWN: 'B', RIGHT: 'C', LEFT: 'D' };
const active = () => S.sessions[S.active] || null;

function arrowSeq(s, dir) {
  const app = s.term.modes?.applicationCursorKeysMode;
  return (app ? '\x1bO' : '\x1b[') + ARROWS[dir];
}

async function openSession({ cwd, kind = 'claude' } = {}) {
  const pane = document.createElement('div');
  pane.className = 'term-pane';
  const host = document.createElement('div');
  host.className = 'term-host';
  pane.append(host);
  $('terms').append(pane);

  const term = new Terminal({
    fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", monospace',
    fontSize: S.fontSize,
    lineHeight: 1.18,
    letterSpacing: 0,
    cursorBlink: true,
    cursorStyle: 'bar',
    allowProposedApi: true,
    scrollback: 20000,
    smoothScrollDuration: 90,
    theme: THEME,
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

  const res = await deck.createSession({ cwd, kind, cols: term.cols, rows: term.rows });
  if (!res || res.error) {
    term.dispose();
    pane.remove();
    toast(res?.error === 'claude-not-found' ? `Claude Code not found (${res.command}). Open a Shell to install it.` : 'Could not start the session', true);
    return null;
  }
  const s = { id: res.id, name: kind === 'shell' ? `shell · ${res.name}` : res.name, cwd: res.cwd, kind, term, fit, pane, status: 'idle', scanTimer: 0, scroll: 0 };
  term.onData((d) => deck.write(s.id, d));
  term.onResize(({ cols, rows }) => deck.resize(s.id, cols, rows));
  term.onBell(() => { if (S.sessions[S.active] !== s) toast(`${s.name} wants your attention`); pad.rumble(0.5, 0.7, 160); sfx('ask'); });
  S.sessions.push(s);
  activate(S.sessions.length - 1);
  return s;
}

function byId(id) { return S.sessions.find((s) => s.id === id); }

deck.onData((id, bytes) => {
  const s = byId(id);
  if (!s) return;
  s.term.write(bytes);
  clearTimeout(s.scanTimer);
  s.scanTimer = setTimeout(() => scan(s), 140);
});

deck.onExit((id, code) => {
  const s = byId(id);
  if (!s) return;
  s.status = 'exited';
  s.term.write(`\r\n\x1b[38;5;245m── session ended (code ${code ?? '?'}) · press START for home, or B to close ──\x1b[0m\r\n`);
  renderTabs();
  updateAsk();
});

// Heuristics over the visible screen. They only change hints, sounds and rumble;
// every button still sends the same keys, so a missed match never blocks you.
const ASK_RE = /(Do you want|Do you trust|Would you like)[^\n]*\?/;
const OPTION_RE = /\b1\.\s+Yes/;
const WORKING_RE = /esc to interrupt/i;
function scan(s) {
  if (s.status === 'exited') return;
  const b = s.term.buffer.active;
  const end = b.baseY + s.term.rows;
  let text = '';
  for (let i = Math.max(0, end - 32); i < end; i++) text += (b.getLine(i)?.translateToString(true) ?? '') + '\n';
  const next = ASK_RE.test(text) && OPTION_RE.test(text) ? 'asking' : WORKING_RE.test(text) ? 'working' : 'idle';
  const prev = s.status;
  if (next === prev) return;
  s.status = next;
  if (next === 'asking') {
    sfx('ask');
    if (config.rumble !== false) pad.rumble(0.55, 0.8, 200);
    if (active() !== s) toast(`${s.name}: Claude is asking for permission`);
  } else if (prev === 'working' && next === 'idle') {
    sfx('done');
    if (config.rumble !== false) pad.rumble(0.25, 0.5, 110);
    if (active() !== s) toast(`${s.name}: Claude finished`);
  }
  s.pane.classList.toggle('working', next === 'working');
  s.pane.classList.toggle('asking', next === 'asking');
  renderTabs();
  updateAsk();
}

function activate(i) {
  if (!S.sessions.length) { S.active = -1; renderTabs(); renderHud(); updateAsk(); return; }
  S.active = (i + S.sessions.length) % S.sessions.length;
  S.sessions.forEach((s, j) => s.pane.classList.toggle('active', j === S.active));
  const s = active();
  requestAnimationFrame(() => { s.fit.fit(); if (!S.overlay) s.term.focus(); });
  renderTabs();
  renderHud();
  updateAsk();
}

function closeSession(s) {
  deck.kill(s.id);
  s.term.dispose();
  s.pane.remove();
  const i = S.sessions.indexOf(s);
  S.sessions.splice(i, 1);
  if (!S.sessions.length) { S.active = -1; openOverlay('home'); }
  else activate(Math.min(i, S.sessions.length - 1));
}

function sendText(text, submit = true) {
  const s = active();
  if (!s || s.status === 'exited') { toast('No running session. Press START to open one.', true); return false; }
  // Bracketed paste keeps multi-line text together; Enter goes separately so it submits.
  deck.write(s.id, `\x1b[200~${text}\x1b[201~`);
  if (submit) setTimeout(() => deck.write(s.id, KEYS.ENTER), 90);
  return true;
}

function setFont(delta) {
  S.fontSize = Math.max(10, Math.min(24, S.fontSize + delta));
  for (const s of S.sessions) { s.term.options.fontSize = S.fontSize; s.fit.fit(); }
  toast(`Text size ${S.fontSize}`);
}

new ResizeObserver(() => S.sessions.forEach((s) => s.fit.fit())).observe($('terms'));

// ------------------------------------------------------------------ top bar
function renderTabs() {
  $('tabs').innerHTML = S.sessions.length
    ? (S.sessions.length > 1 ? hint('L1', '') : '') +
      S.sessions.map((s, i) => `<div class="tab ${s.status} ${i === S.active ? 'active' : ''}" data-tab="${i}"><span class="dot"></span>${esc(s.name)}</div>`).join('') +
      (S.sessions.length > 1 ? hint('R1', '') : '')
    : '';
}
$('tabs').addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab]');
  if (t) activate(+t.dataset.tab);
});

function renderChips() {
  const v = $('chip-voice');
  const vs = S.voiceState;
  v.className = 'chip ' + (vs === 'ready' ? 'ok' : vs === 'error' ? 'warn' : '');
  v.textContent = vs === 'off' ? '' : vs === 'ready' ? 'Voice ready' : vs === 'error' ? 'Voice error' : vs.startsWith('loading') ? `Voice ${vs.slice(8)}%` : 'Voice';
  const p = $('chip-pad');
  p.className = 'chip ' + (pad.connected ? 'ok' : 'warn');
  p.textContent = pad.connected ? 'Controller' : 'No controller';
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
    el.textContent = `${b.charging ? '⚡' : ''}${Math.round(b.level * 100)}%`;
    el.className = 'chip ' + (b.level < 0.2 && !b.charging ? 'warn' : '');
  };
  b.addEventListener('levelchange', draw);
  b.addEventListener('chargingchange', draw);
  draw();
}).catch(() => {});

// ------------------------------------------------------------------ HUD
function renderHud() {
  const s = active();
  let left = '';
  let hints = [];
  switch (S.overlay) {
    case 'home':
      hints = [hint('A', 'Open', 'A'), hint('X', 'Shell here', 'X'), hint('Y', 'Refresh', 'Y'), S.sessions.length ? hint('B', 'Back', 'B') : '', hint('SELECT', 'Controls', 'SELECT')];
      left = config.configPath ? `config: ${config.configPath}` : '';
      break;
    case 'wheel':
      hints = [hint(['LS', 'DPAD'], 'Aim'), hint('L2', 'Release to send')];
      break;
    case 'composer':
      hints = [hint('R2', 'Hold to talk'), hint('A', 'Send', 'A'), hint('X', 'Clear', 'X'), hint('Y', 'Keyboard', 'Y'), hint('B', 'Cancel', 'B')];
      break;
    case 'help':
      hints = [hint('Y', 'Replay tutorial', 'Y'), hint('B', 'Close', 'B')];
      break;
    case 'tutorial':
      hints = [hint('L1', 'Back', 'L1'), hint('R1', 'Skip step', 'R1'), hint('START', 'Skip to end', 'START')];
      break;
    default:
      left = s ? s.cwd : '';
      hints = s
        ? [hint('DPAD', 'Move'), hint('A', 'Enter', 'A'), hint('B', 'Esc', 'B'), hint('X', 'Commands', 'X'), hint('Y', 'Mode', 'Y'), hint('L2', 'Quick', 'L2'), hint('R2', 'Talk', 'R2'), hint('START', 'Home', 'START')]
        : [hint('START', 'Home', 'START')];
  }
  $('hud').innerHTML = `<span class="left">${esc(left)}</span>` + hints.join('');
}
$('hud').addEventListener('click', (e) => {
  const b = e.target.closest('[data-btn]')?.dataset.btn;
  if (!b) return;
  onDown(b);
  if (b !== 'R2' && b !== 'L2') onUp(b);
  else setTimeout(() => onUp(b), b === 'R2' ? 3000 : 1);
});

function updateAsk() {
  const s = active();
  const show = !!s && s.status === 'asking' && !S.overlay;
  $('ask-banner').hidden = !show;
  if (show) $('ask-banner').querySelector('.ask-keys').innerHTML = hint('DPAD', 'Choose') + hint('A', 'Confirm') + hint('B', 'Deny');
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
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ------------------------------------------------------------------ overlays
function openOverlay(name) {
  if (S.overlay && S.overlay !== name) $(S.overlay).hidden = true;
  S.overlay = name;
  $(name).hidden = false;
  if (name === 'home') renderHome();
  if (name === 'help') renderHelp();
  if (name === 'wheel') renderWheel();
  if (name === 'tutorial') renderTut();
  active()?.term.blur();
  renderHud();
  updateAsk();
}
function closeOverlay() {
  if (!S.overlay) return;
  $(S.overlay).hidden = true;
  S.overlay = null;
  active()?.term.focus();
  renderHud();
  updateAsk();
}

// Spatial navigation over .card elements in an overlay.
function cards() { return [...$('home').querySelectorAll('.card')]; }
function setFocus(i) {
  const list = cards();
  if (!list.length) return;
  S.focus = Math.max(0, Math.min(list.length - 1, i));
  list.forEach((c, j) => c.classList.toggle('focus', j === S.focus));
  list[S.focus].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function moveFocus(dir) {
  const list = cards();
  const cur = list[S.focus];
  if (!cur) return setFocus(0);
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = -1, bestScore = Infinity;
  list.forEach((c, j) => {
    if (j === S.focus) return;
    const r = c.getBoundingClientRect();
    const dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
    const ok = dir === 'UP' ? dy < -4 : dir === 'DOWN' ? dy > 4 : dir === 'LEFT' ? dx < -4 : dx > 4;
    if (!ok) return;
    const along = dir === 'UP' || dir === 'DOWN' ? Math.abs(dy) : Math.abs(dx);
    const across = dir === 'UP' || dir === 'DOWN' ? Math.abs(dx) : Math.abs(dy);
    const score = along + across * 2.2;
    if (score < bestScore) { bestScore = score; best = j; }
  });
  if (best >= 0) { setFocus(best); sfx('move'); }
}

// ------------------------------------------------------------------ home
let projects = [];
async function renderHome(refresh = true) {
  if (refresh) projects = await deck.listProjects();
  const live = new Map(S.sessions.map((s, i) => [s.cwd, i]));
  $('setup-card').hidden = config.claudeFound;
  if (!config.claudeFound) {
    $('setup-card').innerHTML = `<b>Claude Code isn't installed where Deckhand can find it.</b><br>
      Open the <b>Shell</b> card below and run <code>curl -fsSL https://claude.ai/install.sh | bash</code>, then <code>claude</code> once to sign in.
      Already installed elsewhere? Set <code>claudeCommand</code> in <code>${esc(config.configPath || 'config.json')}</code>.`;
  }
  $('sessions-title').hidden = !S.sessions.length;
  $('sessions-grid').innerHTML = S.sessions.map((s, i) => `
    <div class="card" data-kind="session" data-i="${i}">
      <div class="badges"><span class="badge live">${s.status === 'exited' ? 'ended' : s.status}</span></div>
      <div class="title">${esc(s.name)}</div><div class="meta">${esc(s.cwd)}</div>
    </div>`).join('');
  $('projects-grid').innerHTML = projects.length
    ? projects.map((p, i) => `
      <div class="card" data-kind="project" data-i="${i}">
        <div class="badges">${live.has(p.path) ? '<span class="badge live">running</span>' : ''}${p.git ? '<span class="badge git">git</span>' : ''}</div>
        <div class="title">${esc(p.name)}</div><div class="meta">${esc(p.path)}</div>
      </div>`).join('')
    : `<div class="card" data-kind="none"><div class="title">No projects found</div><div class="meta">Folders in ${esc((config.projectRoots || []).join(', '))} show up here</div></div>`;
  const actions = [
    ['new', 'New project (voice)'],
    ['home', 'Claude in home folder'],
    ['tutorial', 'Controls tutorial'],
    ['shell', 'Shell'],
    ['config', 'Settings file'],
    ['fullscreen', 'Toggle fullscreen'],
    ['quit', 'Quit'],
  ];
  $('actions-grid').innerHTML = actions.map(([k, label]) => `<div class="card action" data-kind="${k}"><div class="title">${label}</div></div>`).join('');
  setFocus(Math.min(S.focus, cards().length - 1));
}

async function activateCard(card, alt = false) {
  if (!card) return;
  const kind = card.dataset.kind;
  const i = +card.dataset.i;
  sfx('select');
  if (kind === 'session') { closeOverlay(); activate(i); return; }
  if (kind === 'project') {
    const p = projects[i];
    const existing = S.sessions.findIndex((s) => s.cwd === p.path && s.kind === (alt ? 'shell' : 'claude'));
    closeOverlay();
    if (existing >= 0) activate(existing);
    else await openSession({ cwd: p.path, kind: alt ? 'shell' : 'claude' });
    return;
  }
  if (kind === 'home') { closeOverlay(); await openSession({ cwd: '~' }); return; }
  if (kind === 'new') { newProject(); return; }
  if (kind === 'tutorial') { startTutorial(); return; }
  if (kind === 'shell') { closeOverlay(); await openSession({ cwd: '~', kind: 'shell' }); return; }
  if (kind === 'config') { deck.openConfig(); toast('Opened the settings file. Restart Deckhand after editing.'); return; }
  if (kind === 'fullscreen') { deck.toggleFullscreen(); return; }
  if (kind === 'quit') deck.quit();
}
$('home').addEventListener('click', (e) => {
  const c = e.target.closest('.card');
  if (!c) return;
  S.focus = cards().indexOf(c);
  activateCard(c);
});

// ------------------------------------------------------------------ wheel
const prompts = (config.quickPrompts || []).slice(0, 8);
function renderWheel() {
  const ring = $('wheel-ring');
  ring.querySelectorAll('.wheel-item').forEach((n) => n.remove());
  const n = prompts.length;
  prompts.forEach((p, i) => {
    const a = (i / n) * Math.PI * 2;
    const el = document.createElement('div');
    el.className = 'wheel-item';
    el.dataset.i = i;
    el.textContent = p.label;
    el.style.left = `${50 + 38 * Math.sin(a)}%`;
    el.style.top = `${50 - 38 * Math.cos(a)}%`;
    el.addEventListener('mouseenter', () => setWheel(i));
    el.addEventListener('click', () => { setWheel(i); fireWheel(); });
    ring.append(el);
  });
  setWheel(-1);
}
function setWheel(i) {
  if (i === S.wheelSel) return;
  S.wheelSel = i;
  $('wheel-ring').querySelectorAll('.wheel-item').forEach((el) => el.classList.toggle('sel', +el.dataset.i === i));
  $('wheel-label').textContent = i >= 0 ? prompts[i].label : 'Quick prompts';
  $('wheel-preview').textContent = i >= 0 ? prompts[i].text : 'Tilt the left stick, release L2 to send';
  if (i >= 0) { sfx('move'); pad.rumble(0, 0.25, 25); }
}
function fireWheel() {
  const p = prompts[S.wheelSel];
  if (S.wheelPractice) {
    S.wheelPractice = false;
    openOverlay('tutorial');
    if (p) { S.tut.got.add('WHEEL'); markHit('L2'); tutDone(`Picked “${esc(p.label)}”`); }
    else tutStatus('warn', 'Tilt the left stick toward a prompt before letting go of L2.');
    return;
  }
  closeOverlay();
  if (p && sendText(p.text)) { sfx('select'); toast(`Sent: ${p.label}`); }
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
        $('mic').style.setProperty('--lvl', lvl.toFixed(2));
        $('tut-status').style.setProperty('--lvl', lvl.toFixed(2));
        levelHistory.push(lvl);
        levelHistory.shift();
        bars.forEach((b, i) => { b.style.height = `${4 + levelHistory[i] * 30}px`; });
      },
    })
  : null;
const levelHistory = new Array(48).fill(0);
$('levels').innerHTML = '<i></i>'.repeat(levelHistory.length);
const bars = [...$('levels').children];

function renderComposerKeys() {
  $('composer-keys').innerHTML = [hint('R2', 'Hold to talk', 'R2'), hint('A', 'Send', 'A'), hint('X', 'Clear', 'X'), hint('Y', 'Keyboard', 'Y'), hint('B', 'Cancel', 'B')].join('');
}
renderComposerKeys();
$('composer-keys').addEventListener('click', (e) => {
  const b = e.target.closest('[data-btn]')?.dataset.btn;
  if (b) { composerDown(b); }
});

async function startTalk() {
  if (!voice) { toast('Voice is turned off in settings', true); return; }
  if (S.comp.listening) return;
  S.comp.fresh = S.overlay !== 'composer';
  if (S.comp.fresh) { S.comp.purpose = 'prompt'; openOverlay('composer'); }
  S.comp.listening = true;
  $('composer').classList.add('listening');
  $('composer-title').textContent = 'Listening…';
  $('composer-sub').textContent = 'Release R2 when you’re done';
  sfx('micOn');
  pad.rumble(0.15, 0.3, 50);
  try {
    await voice.start();
  } catch (err) {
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
  $('composer-sub').textContent = 'Runs on your Deck. Audio never leaves it.';
  try {
    const text = await voice.stop();
    const box = $('composer-text');
    if (text) box.value = (box.value.trim() ? box.value.trim() + ' ' : '') + text;
    const project = S.comp.purpose === 'project';
    $('composer-title').textContent = !box.value.trim() ? 'Didn’t catch that' : project ? 'Create this project?' : 'Ready to send';
    $('composer-sub').textContent = !box.value.trim() ? 'Hold R2 and try again' : project ? 'A creates the folder and starts Claude in it' : 'A to send · hold R2 to add more';
    if (text && config.voice.autoSend && S.comp.fresh && !project) composerDown('A');
  } catch (err) {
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
    closeOverlay();
    box.value = '';
    if (S.comp.purpose === 'project') { createProject(text); return; }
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
    $('composer-sub').textContent = 'Hold R2 to talk';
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

// ------------------------------------------------------------------ help
const HELP = [
  [['A'], '<b>Enter</b> · confirm / pick option'],
  [['B'], '<b>Esc</b> · stop Claude / deny / back'],
  [['X'], '<b>Commands</b> · opens Claude’s / menu'],
  [['Y'], '<b>Mode</b> · cycle auto-accept / plan'],
  [['DPAD'], '<b>Arrows</b> · move in menus, history'],
  [['LS'], 'Also arrows (aims the wheel with L2)'],
  [['RS'], '<b>Scroll</b> the conversation'],
  [['L2'], '<b>Hold</b> for quick-prompt wheel'],
  [['R2'], '<b>Hold to talk</b>, release to transcribe'],
  [['L1', 'R1'], '<b>Switch</b> sessions'],
  [['L3'], '<b>Tab</b> · autocomplete'],
  [['R3'], 'Jump to the latest output'],
  [['START'], '<b>Home</b> · projects and sessions'],
  [['SELECT'], 'This screen · hold + ↑/↓ for text size'],
];
function renderHelp() {
  $('help-grid').innerHTML = HELP.map(([k, w]) => `<div class="help-row"><span class="keys">${k.map(glyph).join('')}</span><span class="what">${w}</span></div>`).join('');
}

// ------------------------------------------------------------------ new project (by voice)
function newProject() {
  if (!voice) { toast('Turn voice on in settings to name projects by voice', true); return; }
  S.comp.purpose = 'project';
  $('composer-text').value = '';
  openOverlay('composer');
  $('composer-title').textContent = 'Name your new project';
  $('composer-sub').textContent = 'Hold R2 and say a name, like “space game”';
}

async function createProject(name) {
  const res = await deck.createProject(name);
  if (!res || res.error) { toast(res?.error || 'Could not create the project', true); return; }
  toast(res.existed ? `Opening ${res.name}` : `Created ${res.path}`);
  await openSession({ cwd: res.path });
}

// ------------------------------------------------------------------ tutorial
const TUT_KEY = 'deckhand.tutorialDone';
const PART = { A: 'a', B: 'b', X: 'x', Y: 'y', UP: 'dpad', DOWN: 'dpad', LEFT: 'dpad', RIGHT: 'dpad', L1: 'l1', R1: 'r1', L2: 'l2', R2: 'r2', SELECT: 'select', START: 'start', RS: 'rs' };
const ARROW_LABEL = { UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→' };
$('tut-deck').innerHTML = deckSvg();
$('tut-dots').innerHTML = STEPS.map(() => '<i></i>').join('');
$('tutorial').addEventListener('wheel', () => { if (STEPS[S.tut.i].expect.includes('RS')) tutPress('RS'); });
$('tut-deck').addEventListener('click', (e) => {
  // Touch/mouse fallback: tapping a lit control counts as pressing it.
  const part = e.target.closest('.part')?.dataset.part;
  const st = STEPS[S.tut.i];
  const btn = st.expect.find((b) => PART[b] === part || (b === 'VOICE' && part === 'r2') || (b === 'WHEEL' && part === 'l2'));
  if (btn && btn !== 'VOICE' && btn !== 'WHEEL') tutPress(btn);
});

$('tut-back').addEventListener('click', () => tutNav('back'));
$('tut-next').addEventListener('click', () => tutNav('next'));
$('tut-end').addEventListener('click', () => tutNav('end'));

// Free movement through the tour: back, skip a step, or skip to the end.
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

function tutStatus(kind, html) {
  const el = $('tut-status');
  el.className = 'tut-status' + (kind ? ` ${kind}` : '');
  el.innerHTML = html;
}

function markHit(b) {
  $('tut-deck').querySelector(`[data-part="${PART[b]}"]`)?.classList.add('hit');
}

function progress(st) {
  return '<span class="pill">' + st.expect.map((e) => {
    const label = ARROW_LABEL[e] ? `<b style="font-size:16px">${ARROW_LABEL[e]}</b>` : glyph(e);
    return `<span style="opacity:${S.tut.got.has(e) ? 1 : 0.35}">${label}${S.tut.got.has(e) ? ' ✓' : ''}</span>`;
  }).join('') + '</span>';
}

function renderTut() {
  const st = STEPS[S.tut.i];
  $('tut-count').textContent = `Step ${S.tut.i + 1} of ${STEPS.length}`;
  [...$('tut-dots').children].forEach((d, j) => { d.className = j < S.tut.i ? 'done' : j === S.tut.i ? 'now' : ''; });
  $('tut-title').textContent = st.title;
  $('tut-back').disabled = S.tut.i === 0;
  $('tut-nopad').hidden = pad.connected;
  $('tut-body').innerHTML = st.body;
  $('tut-deck').querySelectorAll('.part').forEach((p) => { p.classList.toggle('hl', st.parts.includes(p.dataset.part)); p.classList.remove('hit'); });
  if (st.voice && !voice) tutStatus('warn', 'Voice is off in settings. Press A to skip this step.');
  else if (st.all) tutStatus('', progress(st));
  else if (st.demoAsk) {
    tutStatus('warn', '<span class="pill"><span class="ask-dot"></span>Claude is asking</span>');
    sfx('ask');
    pad.rumble(0.55, 0.8, 220);
  } else tutStatus('', '');
  renderHud();
}

function tutPress(b) {
  const st = STEPS[S.tut.i];
  if (S.tut.busy || S.tut.listening) return;
  if (b === 'START') { tutNav('end'); return; }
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
  tutStatus('ok', `✓ ${note || 'Nice!'}`);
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
  toast(skipped ? 'Tutorial skipped. Replay it from Home any time.' : 'All set. Pick a project!');
  openOverlay('home');
}

async function tutVoiceStart() {
  if (!voice || S.tut.listening || S.tut.busy) return;
  S.tut.listening = true;
  sfx('micOn');
  pad.rumble(0.15, 0.3, 50);
  tutStatus('', '<span class="pill">Listening… <span class="lvl"><i></i></span></span>');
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
    if (!text) { tutStatus('warn', 'Didn’t catch that. Hold R2 a little longer and try again.'); return; }
    markHit('R2');
    tutDone(`I heard: “${esc(text)}”`);
  } catch (err) {
    S.tut.voiceFailed = true;
    tutStatus('warn', `${esc(err.message)}. Press A to skip.`);
  }
}

// ------------------------------------------------------------------ input routing
function terminalDown(b) {
  const s = active();
  if (b === 'START') { openOverlay('home'); sfx('open'); return; }
  if (b === 'L2') { openOverlay('wheel'); sfx('open'); return; }
  if (b === 'R2') { startTalk(); return; }
  if (!s) return;
  if (s.status === 'exited' && b === 'B') { closeSession(s); return; }
  switch (b) {
    case 'A': deck.write(s.id, KEYS.ENTER); break;
    case 'B': deck.write(s.id, KEYS.ESC); break;
    case 'X': deck.write(s.id, '/'); break;
    case 'Y': deck.write(s.id, KEYS.SHIFT_TAB); break;
    case 'L3': deck.write(s.id, KEYS.TAB); break;
    case 'R3': s.term.scrollToBottom(); break;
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
  switch (S.overlay) {
    case 'home':
      if (b === 'A') activateCard(cards()[S.focus]);
      else if (b === 'X') { const c = cards()[S.focus]; if (c?.dataset.kind === 'project') activateCard(c, true); else { closeOverlay(); openSession({ cwd: '~', kind: 'shell' }); } }
      else if (b === 'Y') { renderHome(true); sfx('move'); }
      else if ((b === 'B' || b === 'START') && S.sessions.length) { sfx('back'); closeOverlay(); }
      else if (['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(b)) moveFocus(b);
      break;
    case 'wheel':
      if (b === 'UP') setWheel(0);
      else if (b === 'RIGHT') setWheel(Math.round(prompts.length / 4));
      else if (b === 'DOWN') setWheel(Math.round(prompts.length / 2));
      else if (b === 'LEFT') setWheel(Math.round((prompts.length * 3) / 4));
      else if (b === 'B') { setWheel(-1); sfx('back'); if (S.wheelPractice) { S.wheelPractice = false; openOverlay('tutorial'); } else closeOverlay(); }
      break;
    case 'composer':
      if (b === 'R2') startTalk();
      else composerDown(b);
      break;
    case 'help':
      if (b === 'Y') startTutorial();
      else if (b === 'B' || b === 'START' || b === 'A') { closeOverlay(); sfx('back'); }
      break;
    case 'tutorial': {
      const st = STEPS[S.tut.i];
      if (b === 'L2' && st.expect.includes('WHEEL') && !S.tut.busy) { S.wheelPractice = true; openOverlay('wheel'); sfx('open'); }
      else if (b === 'R2' && st.voice) tutVoiceStart();
      else tutPress(b);
      break;
    }
  }
}

function onDown(b) {
  if (b === 'SELECT') { S.selectCombo = false; return; }
  if (S.overlay) overlayDown(b);
  else terminalDown(b);
}
function onRepeat(b) {
  if (S.overlay === 'home') moveFocus(b);
  else if (!S.overlay && active() && !pad.isHeld('SELECT')) deck.write(active().id, arrowSeq(active(), b));
}
function onUp(b) {
  if (b === 'SELECT' && S.overlay === 'tutorial') { if (!S.selectCombo) tutPress('SELECT'); return; }
  if (b === 'SELECT') {
    if (!S.selectCombo) { if (S.overlay === 'help') closeOverlay(); else openOverlay('help'); sfx('open'); }
    return;
  }
  if (b === 'L2' && S.overlay === 'wheel') fireWheel();
  if (b === 'R2') { if (S.overlay === 'tutorial') tutVoiceStop(); else stopTalk(); }
}

const pad = new Input({ onDown, onUp, onRepeat, overlayActive: () => !!S.overlay });
pad.onConnectChange = () => { renderChips(); if (S.overlay === 'tutorial') $('tut-nopad').hidden = pad.connected; if (pad.connected) toast('Controller connected'); };

// Analog loop: right stick scrolls; left stick aims the wheel.
function analog() {
  const { lx, ly, ry } = pad.axes;
  if (S.overlay === 'wheel' && Math.hypot(lx, ly) > 0.5) {
    const n = prompts.length;
    let ang = Math.atan2(lx, -ly);
    if (ang < 0) ang += Math.PI * 2;
    setWheel(Math.round(ang / ((Math.PI * 2) / n)) % n);
  }
  if (S.overlay === 'tutorial' && Math.abs(ry) > 0.5 && STEPS[S.tut.i].expect.includes('RS')) tutPress('RS');
  if (ry) {
    if (S.overlay === 'home') $('home').scrollTop += ry * 22;
    else if (!S.overlay && active()) {
      const s = active();
      s.scroll += ry * ry * Math.sign(ry) * 1.6;
      const lines = Math.trunc(s.scroll);
      if (lines) { s.term.scrollLines(lines); s.scroll -= lines; }
    }
  }
  requestAnimationFrame(analog);
}
requestAnimationFrame(analog);

// ------------------------------------------------------------------ start
renderChips();
renderHud();
if (!localStorage.getItem(TUT_KEY) && !new URLSearchParams(location.search).has('selftest')) startTutorial();
else openOverlay('home');
if (voice) setTimeout(() => voice.warmUp(), 4000);

if (new URLSearchParams(location.search).has('selftest')) runSelftest();

async function runSelftest() {
  const report = { terminal: typeof Terminal === 'function', gamepadApi: typeof navigator.getGamepads === 'function' };
  closeOverlay();
  const s = await openSession({ cwd: '~', kind: 'shell' });
  report.session = !!s;
  if (s) {
    await new Promise((r) => setTimeout(r, 1200));
    deck.write(s.id, "printf '\\033[1;38;5;209mDeckhand self-test\\033[0m  cols=%s rows=%s\\n' $(tput cols) $(tput lines)\r");
    await new Promise((r) => setTimeout(r, 1500));
    const b = s.term.buffer.active;
    let text = '';
    for (let i = 0; i < b.length; i++) text += (b.getLine(i)?.translateToString(true) ?? '') + '\n';
    report.output = text.trim().split('\n').slice(-3);
    report.ptySize = /cols=(\d+) rows=(\d+)/.exec(text)?.slice(1).map(Number);
    report.termSize = [s.term.cols, s.term.rows];
  }
  report.voiceWorker = await new Promise((resolve) => {
    const w = new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { resolve(data.type === 'pong' ? 'ok' : data); w.terminate(); };
    w.onerror = (e) => resolve('error: ' + e.message);
    w.postMessage({ type: 'ping' });
    setTimeout(() => resolve('timeout'), 15000);
  });
  report.crossOriginIsolated = self.crossOriginIsolated;
  if (new URLSearchParams(location.search).has('mic') && voice) {
    // Full push-to-talk path with Chromium's fake microphone (fed from a WAV file).
    await voice.start();
    await new Promise((r) => setTimeout(r, 4500));
    report.micTranscript = await voice.stop();
    const proj = await deck.createProject('Space Game!');
    report.newProject = proj;
  }
  const sample = new URLSearchParams(location.search).get('voice');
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
    const t1 = performance.now();
    await new Promise((resolve) => { w.onmessage = ({ data }) => { if (data.type === 'result' || data.type === 'error') resolve(); }; w.postMessage({ type: 'transcribe', id: 2, audio, model: config.voice.model }); });
    report.warmTranscribeMs = Math.round(performance.now() - t1);
  }
  deck.selftestDone?.(report);
}
