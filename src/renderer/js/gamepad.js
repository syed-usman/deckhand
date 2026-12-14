// Controller + keyboard input -> semantic button events.
//
// Sources, best first:
//   1. direct: the Deck's own controller report, streamed by the main process (deckpad.py).
//      Has trackpads and back grips and works with any Steam Input layout.
//   2. the W3C Gamepad API ("standard" mapping, or the raw xpad layout of Steam's virtual pad)
//   3. keyboard (desktop testing, Bluetooth keyboards)
//
// With Steam's Desktop layout, Steam also turns the controls into keyboard and mouse events.
// While the direct source is active those copies are dropped: a key or click that arrives
// together with controller activity came from Steam, one that arrives alone is a real keyboard.

export const BUTTONS = ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', 'SELECT', 'START', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'GUIDE', 'L4', 'R4', 'L5', 'R5', 'LPAD', 'RPAD'];
const REPEATABLE = new Set(['UP', 'DOWN', 'LEFT', 'RIGHT']);
const REPEAT_DELAY = 320;
const REPEAT_RATE = 85;
const STICK_DIR = 0.6;   // left stick acts as a d-pad past this
const DEADZONE = 0.18;
const STEAM_ECHO_MS = 350; // keys/clicks this close to controller activity are Steam's copies

const KEY_ALWAYS = { F1: 'SELECT', F2: 'L2', F3: 'R2', F4: 'START', F5: 'L1', F6: 'R1', F7: 'L5', F8: 'R5' };
const KEY_OVERLAY = { Enter: 'A', Escape: 'B', ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', x: 'X', y: 'Y' };
const STEAM_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Tab', ' ', 'PageUp', 'PageDown', 'Home', 'End', 'Backspace']);

export class Input {
  constructor({ onDown, onUp, onRepeat, overlayActive, onRealKey }) {
    Object.assign(this, { onDown, onUp, onRepeat, overlayActive, onRealKey });
    this.held = new Map();          // name -> { since, next }
    this.axes = { lx: 0, ly: 0, rx: 0, ry: 0, l2: 0, r2: 0 };
    this.lpad = null;               // { x, y } in -1..1 (y down) while touched
    this.rpad = null;
    this.connected = false;
    this.source = 'none';           // 'direct' | 'gamepad' | 'none'
    this.directDevice = null;
    this.direct = null;
    this.lastActivity = -1e9;
    this._trigSeen = new Set();
    this.keyHeld = new Set();
    this.onConnectChange = null;
    window.addEventListener('gamepadconnected', () => this._refresh());
    window.addEventListener('gamepaddisconnected', () => this._refresh());
    window.addEventListener('keydown', (e) => this._key(e, true), true);
    window.addEventListener('keyup', (e) => this._key(e, false), true);
    for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click', 'auxclick', 'contextmenu', 'dblclick']) {
      window.addEventListener(t, (e) => this._mouse(e), true);
    }
    window.addEventListener('wheel', (e) => this._mouse(e), { capture: true, passive: false });
    requestAnimationFrame((t) => this._poll(t));
  }

  // deck: the preload bridge. Without onPad only the Gamepad API and keyboard are used.
  attachDirect(deck) {
    if (!deck?.onPad) return;
    deck.onPad((st) => { this.direct = st; this.lastActivity = performance.now(); });
    const status = (st) => { this.directDevice = st?.device || null; this.directError = st?.error || null; this._refresh(); };
    deck.onPadStatus?.(status);
    deck.padStatus?.().then(status).catch(() => {});
  }

  _want() { return this.directDevice ? 'direct' : this._pad() ? 'gamepad' : 'none'; }

  _refresh() {
    const source = this._want();
    document.body.classList.toggle('direct-input', source === 'direct');
    if (source !== this.source) {
      this.source = source;
      this.connected = source !== 'none';
      this.onConnectChange?.(this.connected, source);
    }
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
    if (this.source !== this._want()) this._refresh();
    const dz = (v) => (Math.abs(v) < DEADZONE ? 0 : v);
    let state = null;
    if (this.source === 'direct') {
      const d = this.direct || { buttons: [], lx: 0, ly: 0, rx: 0, ry: 0, l2: 0, r2: 0 };
      state = Object.fromEntries(d.buttons.map((b) => [b, true]));
      Object.assign(this.axes, { lx: dz(d.lx), ly: dz(d.ly), rx: dz(d.rx), ry: dz(d.ry), l2: d.l2, r2: d.r2 });
      this.lpad = d.lpad || null;
      this.rpad = d.rpad || null;
    } else if (this.source === 'gamepad') {
      const p = this._pad();
      state = {};
      this.lpad = this.rpad = null;
      if (p.mapping === 'standard') {
        Object.assign(this.axes, { lx: dz(p.axes[0] || 0), ly: dz(p.axes[1] || 0), rx: dz(p.axes[2] || 0), ry: dz(p.axes[3] || 0) });
        this.axes.l2 = p.buttons[6]?.value || 0;
        this.axes.r2 = p.buttons[7]?.value || 0;
        BUTTONS.slice(0, 17).forEach((name, i) => { state[name] = !!p.buttons[i]?.pressed; });
      } else {
        // Raw Linux xpad layout (Steam's virtual "X-Box 360 pad"): axes lx, ly, LT, rx, ry,
        // RT, hatX, hatY; triggers rest at -1 once they have reported at all.
        const a = p.axes, b = p.buttons;
        const trig = (i) => {
          const v = a[i];
          if (v === undefined) return 0;
          if (v < -0.5) this._trigSeen.add(i);
          return this._trigSeen.has(i) ? (v + 1) / 2 : 0;
        };
        Object.assign(this.axes, { lx: dz(a[0] || 0), ly: dz(a[1] || 0), rx: dz(a[3] || 0), ry: dz(a[4] || 0), l2: trig(2), r2: trig(5) });
        const btn = (i) => !!b[i]?.pressed;
        Object.assign(state, {
          A: btn(0), B: btn(1), X: btn(2), Y: btn(3), L1: btn(4), R1: btn(5),
          SELECT: btn(6), START: btn(7), GUIDE: btn(8), L3: btn(9), R3: btn(10),
          UP: (a[7] || 0) < -0.5 || btn(13), DOWN: (a[7] || 0) > 0.5 || btn(14),
          LEFT: (a[6] || 0) < -0.5 || btn(11), RIGHT: (a[6] || 0) > 0.5 || btn(12),
        });
      }
    }
    if (state) {
      state.L2 = this.axes.l2 > 0.45 || !!state.L2;
      state.R2 = this.axes.r2 > 0.45 || !!state.R2;
      // Left stick doubles as a d-pad, except while the prompt ring uses it.
      if (!this.isHeld('L2')) {
        state.UP ||= this.axes.ly < -STICK_DIR;
        state.DOWN ||= this.axes.ly > STICK_DIR;
        state.LEFT ||= this.axes.lx < -STICK_DIR;
        state.RIGHT ||= this.axes.lx > STICK_DIR;
      }
      for (const name of BUTTONS) this._press(name, !!state[name], now);
    } else if (this.held.size) {
      for (const name of [...this.held.keys()]) this._press(name, false, now);
    }
    requestAnimationFrame((t) => this._poll(t));
  }

  // True while Steam is probably echoing the controller as keyboard/mouse.
  _echoing() {
    return this.source === 'direct' && performance.now() - this.lastActivity < STEAM_ECHO_MS;
  }

  _mouse(e) {
    if (this.source !== 'direct') return;
    if (e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents) return; // touchscreen: always fine
    // The right trackpad is the cursor: let Steam's mouse through while it is touched or clicked.
    // Drop the left trackpad's copies (Deckhand scrolls with it) and clicks that copy other buttons.
    const right = this.rpad || this.held.has('RPAD');
    if (this.lpad || (this._echoing() && !right)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  _key(e, down) {
    const inField = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
    if (this.source === 'direct' && STEAM_KEYS.has(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey && !(inField && !this._echoing())) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!down) return;
      // Decide shortly after: Steam's copy can arrive a little before the controller report.
      const t = performance.now();
      const key = e.key, shift = e.shiftKey;
      setTimeout(() => {
        if (this.lastActivity > t - STEAM_ECHO_MS) return; // Steam's copy of a button press
        if (this.overlayActive() && KEY_OVERLAY[key]) { this.onDown(KEY_OVERLAY[key]); this.onUp(KEY_OVERLAY[key]); }
        else this.onRealKey?.(key, shift);
      }, 45);
      return;
    }
    let name = KEY_ALWAYS[e.key];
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
