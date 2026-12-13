// Tiny synthesized UI sounds (no audio files) and rumble patterns.

let ctx = null;
let enabled = true;

export function setSoundEnabled(v) { enabled = v; }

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

const SOUNDS = {
  move: () => tone(880, 0, 0.05, 'triangle', 0.025),
  select: () => { tone(660, 0, 0.07, 'triangle', 0.05); tone(990, 0.05, 0.09, 'triangle', 0.045); },
  back: () => { tone(520, 0, 0.07, 'triangle', 0.045); tone(390, 0.05, 0.09, 'triangle', 0.04); },
  open: () => { tone(440, 0, 0.08, 'sine', 0.04); tone(660, 0.04, 0.1, 'sine', 0.04); },
  micOn: () => tone(1046, 0, 0.08, 'sine', 0.05),
  micOff: () => tone(784, 0, 0.08, 'sine', 0.05),
  ask: () => { tone(784, 0, 0.12, 'sine', 0.06); tone(1046, 0.12, 0.16, 'sine', 0.06); },
  done: () => { tone(523, 0, 0.12, 'sine', 0.05); tone(659, 0.1, 0.12, 'sine', 0.05); tone(784, 0.2, 0.22, 'sine', 0.05); },
  error: () => tone(220, 0, 0.18, 'sawtooth', 0.03),
};

export function sfx(name) {
  if (!enabled) return;
  try { SOUNDS[name]?.(); } catch { /* audio not available yet */ }
}
