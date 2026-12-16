// Tiny synthesized UI sounds (no audio files) and rumble patterns.

let ctx = null;
// 'all': every sound · 'chimes': only the chimes for done and needs you · 'off': silent.
let mode = 'all';
const CHIMES = new Set(['ask', 'done']);

export function setSoundMode(m) { mode = m === 'chimes' || m === 'off' ? m : 'all'; }
export function setSoundEnabled(v) { setSoundMode(v ? 'all' : 'off'); }

function tone(freq, start, dur, type = 'sine', gain = 0.06) {
  ctx ||= new AudioContext();
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

// A bell: a struck tone with an inharmonic overtone and a long, soft decay.
function bell(freq, start, gain = 0.16, dur = 1.1) {
  tone(freq, start, dur, 'sine', gain);
  tone(freq * 2.76, start, dur * 0.45, 'sine', gain * 0.22);
  tone(freq * 5.4, start, dur * 0.2, 'sine', gain * 0.08);
}

const SOUNDS = {
  move: () => tone(880, 0, 0.05, 'triangle', 0.025),
  select: () => { tone(660, 0, 0.07, 'triangle', 0.05); tone(990, 0.05, 0.09, 'triangle', 0.045); },
  back: () => { tone(520, 0, 0.07, 'triangle', 0.045); tone(390, 0.05, 0.09, 'triangle', 0.04); },
  open: () => { tone(440, 0, 0.08, 'sine', 0.04); tone(660, 0.04, 0.1, 'sine', 0.04); },
  micOn: () => tone(1046, 0, 0.08, 'sine', 0.05),
  micOff: () => tone(784, 0, 0.08, 'sine', 0.05),
  // Claude needs you: two quick high bells, a question.
  ask: () => { bell(1175, 0, 0.17, 0.5); bell(1175, 0.18, 0.17, 0.7); },
  // Claude finished: one warm falling chime, an answer.
  done: () => { bell(880, 0, 0.16, 1.2); bell(659, 0.16, 0.15, 1.4); },
  error: () => tone(220, 0, 0.18, 'sawtooth', 0.03),
};

export function sfx(name) {
  if (mode === 'off' || (mode === 'chimes' && !CHIMES.has(name))) return;
  try { SOUNDS[name]?.(); } catch { /* audio not available yet */ }
}
