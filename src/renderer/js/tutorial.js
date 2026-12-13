// Controls map (Valve's official Steam Deck line art plus overlays) and the tour steps.

// Control centres and radii in the units of img/steamdeck-front.svg (1024 x 414).
const VB_W = 1024, VB_H = 414;
const PARTS = {
  dpad: [66.6, 72.5, 34], select: [121.8, 33.5, 13], ls: [162, 92, 40], ltp: [152.6, 203, 52], steam: [179.5, 288.8, 16],
  rs: [853.4, 92, 40], start: [902, 32.4, 13], qam: [844.8, 288.4, 16], rtp: [872, 203, 52],
  y: [959, 44.4, 16], x: [929, 74.2, 16], b: [989, 74.2, 16], a: [959, 103.3, 16],
};
// Shoulders and back grips can't be seen from the front: shown as labels above and below.
const TOP = [['l2', 'L2'], ['l1', 'L1'], ['r1', 'R1'], ['r2', 'R2']];
const BOTTOM = [['l4', 'L4'], ['l5', 'L5'], ['r5', 'R5'], ['r4', 'R4']];

// width: rendered width in px. callouts: [{ part, side: 'L'|'R', y: label top in px, title, desc }]
export function deckMap(width, callouts = []) {
  const k = width / VB_W, h = Math.round(VB_H * k);
  const parts = Object.entries(PARTS).map(([name, [x, y, r]]) =>
    `<div class="part" data-part="${name}" style="left:${x * k}px;top:${y * k}px;width:${2 * r * k}px;height:${2 * r * k}px"></div>`).join('');
  const chips = (list) => list.map(([p, l]) => `<span class="part" data-part="${p}">${l}</span>`).join('');
  let leads = '', labels = '', pins = '';
  for (const c of callouts) {
    const [x, y] = PARTS[c.part] || [0, 0];
    const px = x * k, py = y * k, edge = c.side === 'L' ? -16 : width + 16;
    pins += `<div class="pin" style="left:${px}px;top:${py}px"></div>`;
    leads += `<path d="M${px} ${py} L${edge} ${c.y + 9}"/>`;
    labels += `<div class="callout" style="${c.side === 'L' ? `right:${width + 24}px;text-align:right` : `left:${width + 24}px`};top:${c.y - 8}px"><b>${c.title}</b><br><span>${c.desc}</span></div>`;
  }
  return `<div class="deckmap" style="width:${width}px;height:${h}px">
    <img src="img/steamdeck-front.svg" alt="" />
    <div class="chips top"><span class="side">${chips(TOP.slice(0, 2))}</span><span class="side">${chips(TOP.slice(2))}</span></div>
    ${parts}
    <div class="chips bottom"><span class="side">${chips(BOTTOM.slice(0, 2))}</span><span class="side">${chips(BOTTOM.slice(2))}</span></div>
    ${callouts.length ? `<svg class="leads" width="${width}" height="${h}">${leads}</svg>${pins}${labels}` : ''}
  </div>`;
}

// expect: buttons that complete the step; all: true means every one of them, in any order,
// otherwise any one. Special expects: 'RS' (right stick), 'CIRCLE' (left-trackpad circle),
// 'VOICE' (push-to-talk round trip), 'RING' (a pick on the prompt ring).
export const STEPS = [
  {
    title: 'Deckhand: Claude Code on your controls',
    body: 'A short tour of every control, about two minutes. Each step waits for the real button. <b>Press A to start.</b>',
    parts: ['a'], expect: ['A'],
  },
  {
    title: 'B backs out',
    body: 'In a session <b>B</b> is Esc: it stops Claude mid-task, declines a request, or closes a menu. <b>Press B.</b>',
    parts: ['b'], expect: ['B'],
  },
  {
    title: 'Move',
    body: 'The <b>D-pad</b> moves through Claude’s menus and your prompt history; the left stick does the same. <b>Press all four directions.</b>',
    parts: ['dpad', 'ls'], expect: ['UP', 'DOWN', 'LEFT', 'RIGHT'], all: true,
  },
  {
    title: 'Scroll by drawing circles',
    body: 'Trace a circle on the <b>left trackpad</b>: clockwise scrolls down, anticlockwise up; faster circles scroll faster. Click the pad to jump to the latest output. The <b>right stick</b> scrolls too. <b>Draw a circle.</b>',
    parts: ['ltp', 'rs'], expect: ['CIRCLE', 'RS'],
  },
  {
    title: 'Talk to Claude',
    body: '<b>Hold R2</b> (or the <b>R4</b> grip on the back) and say something, like <i>“What does this project do?”</i> Let go when you’re done. It’s transcribed on the Deck; <b>A</b> sends it.',
    parts: ['r2', 'r4'], expect: ['VOICE'], voice: true,
  },
  {
    title: 'Prompt ring',
    body: 'Rest your thumb on the <b>right trackpad</b>: a ring of ready-made prompts appears. Slide to one and <b>click the pad</b> to send it; lift your thumb to cancel. Holding <b>L2</b> and tilting the left stick works too. <b>Pick one now</b> (nothing is sent).',
    parts: ['rtp', 'l2'], expect: ['RING'],
  },
  {
    title: 'Commands and modes',
    body: '<b>X</b> opens Claude’s command menu (<code>/model</code>, <code>/clear</code>, <code>/resume</code>…). <b>Y</b> cycles modes: normal → accept edits → plan. <b>Press X and Y.</b>',
    parts: ['x', 'y'], expect: ['X', 'Y'], all: true,
  },
  {
    title: 'Sessions and Home',
    body: 'Run several projects at once; <b>L1</b> and <b>R1</b> switch between them, and <b>☰</b> opens Home. <b>Press L1, R1 or ☰.</b> (Elsewhere in this tour L1 goes back a step and R1 skips one.)',
    parts: ['l1', 'r1', 'start'], expect: ['L1', 'R1', 'START'],
  },
  {
    title: 'Back grips',
    body: '<b>L4</b> stops Claude (Esc) from anywhere. <b>L5</b> opens <b>Changes</b>: every file Claude touched, as a diff you scroll with the left trackpad. <b>R5</b> pastes what you copied (a link, a sign-in code). <b>Press L4 and L5.</b>',
    parts: ['l4', 'l5'], expect: ['L4', 'L5'], all: true,
  },
  {
    title: 'When Claude asks',
    body: 'Before Claude edits a file or runs a command, its question appears as a card with the options. <b>D-pad</b> picks, <b>A</b> confirms, <b>Y</b> allows for the session, <b>B</b> declines. <b>Press A.</b>',
    parts: ['dpad', 'a', 'b', 'y'], expect: ['A'], demoAsk: true,
  },
  {
    title: 'Cheat sheet',
    body: '<b>⧉</b> (View) shows this map with every control labelled. Hold it and press up or down to change the text size. <b>Press ⧉.</b>',
    parts: ['select'], expect: ['SELECT'],
  },
  {
    title: 'Ready',
    body: 'Hold <b>R2</b>, speak, press <b>A</b>. Replay this tour from Home any time. <b>Press A to pick a project.</b>',
    parts: ['r2', 'a'], expect: ['A'],
  },
];
