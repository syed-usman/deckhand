// Gamepad + keyboard input -> semantic button events.
// Uses the W3C "standard" mapping when Chromium provides it, and the raw xpad layout of
// Steam's virtual controller otherwise.

export const BUTTONS = ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', 'SELECT', 'START', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'GUIDE'];
const REPEATABLE = new Set(['UP', 'DOWN', 'LEFT', 'RIGHT']);
const REPEAT_DELAY = 320;
const REPEAT_RATE = 85;
const STICK_DIR = 0.6;   // left stick acts as a d-pad past this
const DEADZONE = 0.18;

// Keyboard fallback (desktop testing, or a Bluetooth keyboard). Only keys that never
// mean anything to the terminal are captured while a session has focus.
const KEY_ALWAYS = { F1: 'SELECT', F2: 'L2', F3: 'R2', F4: 'START', F5: 'L1', F6: 'R1' };
const KEY_OVERLAY = { Enter: 'A', Escape: 'B', ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', x: 'X', y: 'Y' };

export class Input {
  constructor({ onDown, onUp, onRepeat, overlayActive }) {
    this.onDown = onDown;
    this.onUp = onUp;
    this.onRepeat = onRepeat;
    this.overlayActive = overlayActive;
    this.held = new Map();          // name -> { since, next }
    this.axes = { lx: 0, ly: 0, rx: 0, ry: 0, l2: 0, r2: 0 };
    this.connected = false;
    this._trigSeen = new Set();
    this.keyHeld = new Set();
    this.onConnectChange = null;
    window.addEventListener('gamepadconnected', () => this._setConnected(true));
    window.addEventListener('gamepaddisconnected', () => this._setConnected(!!this._pad()));
    window.addEventListener('keydown', (e) => this._key(e, true), true);
    window.addEventListener('keyup', (e) => this._key(e, false), true);
    requestAnimationFrame((t) => this._poll(t));
  }

  _setConnected(v) {
    if (v !== this.connected) { this.connected = v; this.onConnectChange?.(v); }
  }

  _pad() {
    for (const p of navigator.getGamepads?.() || []) if (p && p.connected && p.buttons.length >= 16) return p;
    return null;
  }

  isHeld(name) { return this.held.has(name) || this.keyHeld.has(name); }

  rumble(strong = 0.4, weak = 0.6, duration = 120) {
    const p = this._pad();
    p?.vibrationActuator?.playEffect?.('dual-rumble', { duration, strongMagnitude: strong, weakMagnitude: weak }).catch?.(() => {});
  }

  _press(name, down, now) {
    const was = this.held.has(name);
    if (down && !was) {
      this.held.set(name, { since: now, next: now + REPEAT_DELAY });
      this.onDown(name);
    } else if (!down && was) {
      this.held.delete(name);
      this.onUp(name);
    } else if (down && was && REPEATABLE.has(name)) {
      const h = this.held.get(name);
      if (now >= h.next) { h.next = now + REPEAT_RATE; this.onRepeat(name); }
    }
  }

  _poll(now) {
    const p = this._pad();
    this._setConnected(!!p);
    if (p) {
      const dz = (v) => (Math.abs(v) < DEADZONE ? 0 : v);
      const state = {};
      if (p.mapping === 'standard') {
        this.axes.lx = dz(p.axes[0] || 0);
        this.axes.ly = dz(p.axes[1] || 0);
        this.axes.rx = dz(p.axes[2] || 0);
        this.axes.ry = dz(p.axes[3] || 0);
        this.axes.l2 = p.buttons[6]?.value || 0;
        this.axes.r2 = p.buttons[7]?.value || 0;
        BUTTONS.forEach((name, i) => { state[name] = !!p.buttons[i]?.pressed; });
      } else {
        // Raw Linux xpad layout (Steam's virtual "X-Box 360 pad" when Chromium has no
        // mapping for it): axes lx, ly, LT, rx, ry, RT, hatX, hatY; triggers rest at -1.
        const a = p.axes, b = p.buttons;
        const trig = (i) => {
          const v = a[i];
          if (v === undefined) return 0;
          if (v < -0.5) this._trigSeen.add(i);
          return this._trigSeen.has(i) ? (v + 1) / 2 : 0;
        };
        this.axes.lx = dz(a[0] || 0);
        this.axes.ly = dz(a[1] || 0);
        this.axes.rx = dz(a[3] || 0);
        this.axes.ry = dz(a[4] || 0);
        this.axes.l2 = trig(2);
        this.axes.r2 = trig(5);
        const btn = (i) => !!b[i]?.pressed;
        Object.assign(state, {
          A: btn(0), B: btn(1), X: btn(2), Y: btn(3), L1: btn(4), R1: btn(5),
          SELECT: btn(6), START: btn(7), GUIDE: btn(8), L3: btn(9), R3: btn(10),
          UP: (a[7] || 0) < -0.5 || btn(13), DOWN: (a[7] || 0) > 0.5 || btn(14),
          LEFT: (a[6] || 0) < -0.5 || btn(11), RIGHT: (a[6] || 0) > 0.5 || btn(12),
        });
      }
      state.L2 = this.axes.l2 > 0.45 || !!state.L2;
      state.R2 = this.axes.r2 > 0.45 || !!state.R2;
      // Left stick doubles as a d-pad, except while the wheel uses it.
      if (!this.isHeld('L2')) {
        state.UP ||= this.axes.ly < -STICK_DIR;
        state.DOWN ||= this.axes.ly > STICK_DIR;
        state.LEFT ||= this.axes.lx < -STICK_DIR;
        state.RIGHT ||= this.axes.lx > STICK_DIR;
      }
      for (const name of BUTTONS) this._press(name, state[name], now);
    } else if (this.held.size) {
      for (const name of [...this.held.keys()]) this._press(name, false, now);
    }
    requestAnimationFrame((t) => this._poll(t));
  }

  _key(e, down) {
    let name = KEY_ALWAYS[e.key];
    const inField = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
    if (!name && this.overlayActive() && !inField) name = KEY_OVERLAY[e.key];
    if (!name) return;
    e.preventDefault();
    e.stopPropagation();
    if (down) {
      if (this.keyHeld.has(name)) { if (REPEATABLE.has(name)) this.onRepeat(name); return; }
      this.keyHeld.add(name);
      this.onDown(name);
    } else if (this.keyHeld.delete(name)) {
      this.onUp(name);
    }
  }
}
