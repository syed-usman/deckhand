// First-run tutorial: a Steam Deck diagram plus steps that wait for the real button.

// Steam Deck, front view, drawn to the real layout (D-pad and ABXY outside, sticks inside,
// trackpads below, View/Menu above the screen corners). Every control has data-part.
export function deckSvg() {
  const abxy = [['Y', 0, -34], ['X', -34, 0], ['B', 34, 0], ['A', 0, 34]]
    .map(([k, dx, dy]) => `<g data-part="${k.toLowerCase()}" class="part btn"><circle cx="${886 + dx}" cy="${168 + dy}" r="17"/><text x="${886 + dx}" y="${173 + dy}">${k}</text></g>`).join('');
  const stick = (part, x, y) => `<g data-part="${part}" class="part stick"><circle cx="${x}" cy="${y}" r="40"/><circle cx="${x}" cy="${y}" r="27" class="cap"/><circle cx="${x}" cy="${y}" r="19" class="cap-in"/></g>`;
  const pad = (part, x) => `<g data-part="${part}" class="part pad"><rect x="${x - 50}" y="238" width="100" height="100" rx="18"/><rect x="${x - 38}" y="250" width="76" height="76" rx="12" class="pad-in"/></g>`;
  return `
<svg class="deck-svg" viewBox="0 0 1000 440" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="dk-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3f4c"/><stop offset=".55" stop-color="#2a2e38"/><stop offset="1" stop-color="#1d2028"/></linearGradient>
    <linearGradient id="dk-rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(255,255,255,.32)"/><stop offset=".4" stop-color="rgba(255,255,255,.08)"/><stop offset="1" stop-color="rgba(255,255,255,.04)"/></linearGradient>
    <linearGradient id="dk-screen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#11141c"/><stop offset=".5" stop-color="#07080c"/><stop offset="1" stop-color="#0b0d13"/></linearGradient>
    <linearGradient id="dk-shine" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="rgba(255,255,255,.07)"/><stop offset=".45" stop-color="rgba(255,255,255,0)"/></linearGradient>
    <radialGradient id="dk-ctl" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#4b5160"/><stop offset="1" stop-color="#2c303b"/></radialGradient>
    <filter id="dk-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="dk-shadow" x="-10%" y="-10%" width="120%" height="140%"><feGaussianBlur in="SourceAlpha" stdDeviation="12"/><feOffset dy="14" result="o"/><feComponentTransfer><feFuncA type="linear" slope=".55"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <g data-part="l2" class="part shoulder"><path d="M104 52 C110 18 146 10 192 10 H262 C284 10 296 22 298 52 Z"/><text x="204" y="33">L2</text></g>
  <g data-part="r2" class="part shoulder"><path d="M896 52 C890 18 854 10 808 10 H738 C716 10 704 22 702 52 Z"/><text x="796" y="33">R2</text></g>
  <g data-part="l1" class="part shoulder"><path d="M66 84 C76 50 118 42 176 42 H300 C312 42 318 52 318 64 V84 Z"/><text x="196" y="62">L1</text></g>
  <g data-part="r1" class="part shoulder"><path d="M934 84 C924 50 882 42 824 42 H700 C688 42 682 52 682 64 V84 Z"/><text x="804" y="62">R1</text></g>
  <g filter="url(#dk-shadow)">
    <path class="body" d="M206 70 H794 C898 70 950 100 958 176 C966 258 948 344 900 396 C868 430 808 432 774 406 C748 386 728 366 690 362 H310 C272 366 252 386 226 406 C192 432 132 430 100 396 C52 344 34 258 42 176 C50 100 102 70 206 70 Z"/>
  </g>
  <path class="rim" d="M206 72 H794 C896 72 948 102 956 176 C964 258 946 344 898 395 C866 428 808 430 775 404 C749 384 729 364 690 360 H310 C271 364 251 384 225 404 C192 430 134 428 102 395 C54 344 36 258 44 176 C52 102 104 72 206 72 Z"/>
  <rect class="bezel" x="318" y="92" width="364" height="246" rx="16"/>
  <rect class="screen" x="330" y="104" width="340" height="212" rx="6"/>
  <path d="M330 104 H560 L420 316 H330 Z" fill="url(#dk-shine)"/>
  <text class="screen-text" x="500" y="218">deckhand</text>
  <g data-part="select" class="part small"><rect x="276" y="98" width="30" height="20" rx="7"/><text x="291" y="112" class="tiny">⧉</text></g>
  <g data-part="start" class="part small"><rect x="694" y="98" width="30" height="20" rx="7"/><text x="709" y="112" class="tiny">☰</text></g>
  <g data-part="steam" class="part small"><rect x="270" y="318" width="40" height="22" rx="8"/><text x="290" y="333" class="tiny">STEAM</text></g>
  <g data-part="qam" class="part small"><rect x="690" y="318" width="40" height="22" rx="8"/><text x="710" y="333" class="tiny">•••</text></g>
  <g data-part="dpad" class="part dpad"><path d="M101 136 a5 5 0 0 1 5 -5 h18 a5 5 0 0 1 5 5 v23 h23 a5 5 0 0 1 5 5 v18 a5 5 0 0 1 -5 5 h-23 v23 a5 5 0 0 1 -5 5 h-18 a5 5 0 0 1 -5 -5 v-23 h-23 a5 5 0 0 1 -5 -5 v-18 a5 5 0 0 1 5 -5 h23 z"/></g>
  ${stick('ls', 222, 158)}
  ${stick('rs', 778, 158)}
  ${pad('ltp', 200)}
  ${pad('rtp', 800)}
  ${abxy}
</svg>`;
}

// expect: buttons that complete the step. all: true means every one of them, in any order.
// Special expects: 'RS' (right stick moved), 'VOICE' (push-to-talk round trip), 'WHEEL' (wheel pick).
export const STEPS = [
  {
    title: 'Welcome aboard, deckhand.',
    body: 'Deckhand runs Claude Code with nothing but your controls and your voice. This two-minute tour tries every button. <b>Press A to start.</b>',
    parts: ['a'], expect: ['A'],
  },
  {
    title: 'B backs out',
    body: 'In a session, <b>B</b> is Esc: it stops Claude mid-task, says no to a request, or closes a menu. <b>Press B.</b>',
    parts: ['b'], expect: ['B'],
  },
  {
    title: 'Move around',
    body: 'The <b>D-pad</b> (or the left stick) moves through Claude’s menus, options and your prompt history. <b>Press all four directions.</b>',
    parts: ['dpad', 'ls'], expect: ['UP', 'DOWN', 'LEFT', 'RIGHT'], all: true,
  },
  {
    title: 'Scroll the conversation',
    body: 'The <b>right stick</b> scrolls back through what Claude wrote. Click it (<b>R3</b>) to jump to the latest output. <b>Push the right stick up or down.</b>',
    parts: ['rs'], expect: ['RS'],
  },
  {
    title: 'Talk to Claude',
    body: '<b>Hold R2</b> and say something, like <i>“Hello Claude, what can you do?”</i> Let go when you’re done. It’s transcribed on your Deck; then <b>A</b> sends it.',
    parts: ['r2'], expect: ['VOICE'], voice: true,
  },
  {
    title: 'Quick-prompt wheel',
    body: '<b>Hold L2</b>, tilt the <b>left stick</b> toward a prompt, then let go of L2 to send it. Great for “Continue”, “Run tests”, “Commit”. <b>Try it now</b> (nothing is sent).',
    parts: ['l2', 'ls'], expect: ['WHEEL'],
  },
  {
    title: 'Commands and modes',
    body: '<b>X</b> opens Claude’s command menu: <code>/model</code>, <code>/clear</code>, <code>/resume</code> and more. <b>Y</b> cycles modes: normal → auto-accept edits → plan. <b>Press X and Y.</b>',
    parts: ['x', 'y'], expect: ['X', 'Y'], all: true,
  },
  {
    title: 'Juggle projects',
    body: 'Open several projects at once; <b>L1</b> and <b>R1</b> switch between them. <b>START</b> opens Home, where you pick projects. <b>Press L1 or R1.</b> (Anywhere else in this tour, L1 goes back a step and R1 skips one.)',
    parts: ['l1', 'r1', 'start'], expect: ['L1', 'R1'],
  },
  {
    title: 'When Claude asks',
    body: 'Before Claude edits a file or runs a command, the screen glows amber and your Deck rumbles. Pick an option with the <b>D-pad</b>, <b>A</b> confirms, <b>B</b> denies. <b>Press A.</b>',
    parts: ['dpad', 'a', 'b'], expect: ['A'], demoAsk: true,
  },
  {
    title: 'Cheat sheet',
    body: '<b>SELECT</b> shows every control at a glance. Hold SELECT and press up or down to change the text size. The <b>right touchpad</b> is a mouse for anything else. <b>Press SELECT.</b>',
    parts: ['select', 'rtp'], expect: ['SELECT'],
  },
  {
    title: 'You’re ready.',
    body: 'Hold <b>R2</b>, speak, press <b>A</b>: that’s all it takes to work with Claude. Replay this tour from Home any time. <b>Press A to pick a project.</b>',
    parts: ['r2', 'a'], expect: ['A'],
  },
];
