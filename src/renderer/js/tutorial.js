// First-run tutorial: a Steam Deck diagram plus steps that wait for the real button.

// Stylised Steam Deck, front view. Every control has data-part so steps can light it up.
export function deckSvg() {
  const abxy = [['Y', 890, 124], ['X', 854, 160], ['B', 926, 160], ['A', 890, 196]]
    .map(([k, x, y]) => `<g data-part="${k.toLowerCase()}" class="part"><circle cx="${x}" cy="${y}" r="17"/><text x="${x}" y="${y + 5}">${k}</text></g>`).join('');
  return `
<svg class="deck-svg" viewBox="0 0 1000 420" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="dk-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2f3f"/><stop offset="1" stop-color="#171a24"/></linearGradient>
    <linearGradient id="dk-screen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#151a28"/><stop offset="1" stop-color="#0b0d14"/></linearGradient>
    <filter id="dk-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <g data-part="l2" class="part"><rect x="128" y="22" width="130" height="34" rx="14"/><text x="193" y="45">L2</text></g>
  <g data-part="r2" class="part"><rect x="742" y="22" width="130" height="34" rx="14"/><text x="807" y="45">R2</text></g>
  <g data-part="l1" class="part"><rect x="110" y="50" width="170" height="26" rx="12"/><text x="195" y="69">L1</text></g>
  <g data-part="r1" class="part"><rect x="720" y="50" width="170" height="26" rx="12"/><text x="805" y="69">R1</text></g>
  <rect class="body" x="20" y="70" width="960" height="300" rx="130"/>
  <rect class="screen" x="300" y="96" width="400" height="244" rx="14"/>
  <text class="screen-text" x="500" y="226">deckhand</text>
  <g data-part="select" class="part"><rect x="252" y="92" width="30" height="20" rx="6"/><text x="267" y="107" class="tiny">⧉</text></g>
  <g data-part="start" class="part"><rect x="718" y="92" width="30" height="20" rx="6"/><text x="733" y="107" class="tiny">☰</text></g>
  <g data-part="dpad" class="part"><path d="M98 120h26v28h28v26h-28v28H98v-28H70v-26h28z"/></g>
  <g data-part="ls" class="part stick"><circle cx="226" cy="172" r="36"/><circle cx="226" cy="172" r="22" class="cap"/></g>
  <g data-part="rs" class="part stick"><circle cx="774" cy="172" r="36"/><circle cx="774" cy="172" r="22" class="cap"/></g>
  <g data-part="ltp" class="part pad"><rect x="118" y="238" width="104" height="104" rx="22"/></g>
  <g data-part="rtp" class="part pad"><rect x="778" y="238" width="104" height="104" rx="22"/></g>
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
    body: 'Open several projects at once; <b>L1</b> and <b>R1</b> switch between them. <b>START</b> opens Home, where you pick projects. <b>Press L1 or R1.</b>',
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
