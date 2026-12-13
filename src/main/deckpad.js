// Parses the Steam Deck controller's HID input report (read by deckpad.py from hidraw).
//
// Why: what Chromium's Gamepad API sees depends on the Steam Input layout (in Desktop mode
// Steam turns the controls into keyboard and mouse, and Deckhand sees no gamepad at all),
// and even at best it hides the trackpads and the four back grips. The Deck's own HID
// report has everything, at about 250 Hz, whatever Steam is doing. Steam keeps reading the
// same device; hidraw gives every reader a copy, so nothing is taken away from Steam.
//
// Report layout (64 bytes, report 0x01, type 0x09) as parsed by Linux's hid-steam.c:
//   byte 8..14  button bits          16/18 left pad x/y    20/22 right pad x/y
//   44/46       L2/R2 (0..32767)      48/50 left stick      52/54 right stick (y up)
'use strict';

// [name, byte, bit]
const BUTTONS = [
  ['R2', 8, 0], ['L2', 8, 1], ['R1', 8, 2], ['L1', 8, 3],
  ['Y', 8, 4], ['B', 8, 5], ['X', 8, 6], ['A', 8, 7],
  ['UP', 9, 0], ['RIGHT', 9, 1], ['LEFT', 9, 2], ['DOWN', 9, 3],
  ['SELECT', 9, 4], ['GUIDE', 9, 5], ['START', 9, 6], ['L5', 9, 7],
  ['R5', 10, 0], ['LPAD', 10, 1], ['RPAD', 10, 2], ['L3', 10, 6], ['R3', 11, 2],
  ['L4', 13, 1], ['R4', 13, 2], ['QAM', 14, 2],
];

function parse(b) {
  const s16 = (o) => b.readInt16LE(o);
  const pressed = [];
  for (const [name, byte, bit] of BUTTONS) if (b[byte] & (1 << bit)) pressed.push(name);
  const lt = !!(b[10] & 0x08), rt = !!(b[10] & 0x10);
  return {
    buttons: pressed,
    lx: s16(48) / 32767, ly: -s16(50) / 32767,   // screen convention: y down
    rx: s16(52) / 32767, ry: -s16(54) / 32767,
    l2: b.readUInt16LE(44) / 32767, r2: b.readUInt16LE(46) / 32767,
    lpad: lt ? { x: s16(16) / 32767, y: -s16(18) / 32767 } : null,
    rpad: rt ? { x: s16(20) / 32767, y: -s16(22) / 32767 } : null,
  };
}

module.exports = { parse };
