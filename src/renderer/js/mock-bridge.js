// Browser preview mode: a stand-in for the Electron bridge with a scripted, fake session.
// Lets you work on the UI in any browser (`npm run preview`) without Claude Code installed.
// Nothing here talks to Claude.

const DIM = '\x1b[38;5;244m', ORANGE = '\x1b[38;5;209m', GREEN = '\x1b[38;5;114m', BOLD = '\x1b[1m', RESET = '\x1b[0m';

const statusFns = [];
export function createMockDeck() {
  const dataFns = [];
  const exitFns = [];
  let nextId = 1;
  const sessions = new Map();
  const emit = (id, text) => dataFns.forEach((f) => f(id, text));
  const prompt = (id) => emit(id, `\r\n${DIM}─────────────────────────────────────────────${RESET}\r\n${BOLD}>${RESET} `);

  function reply(id, text) {
    emit(id, `\r\n\r\n${ORANGE}✻${RESET} Thinking… ${DIM}(esc to interrupt)${RESET}`);
    setTimeout(() => {
      emit(id, '\r\x1b[2K');
      if (/\b(server|dev|watch)\b/i.test(text)) {
        // A command that keeps running: Claude Code offers Ctrl+B to move it to the background.
        sessions.get(id).running = true;
        emit(id, `${ORANGE}●${RESET} Bash(${BOLD}npm run dev${RESET})\r\n  ${DIM}⎿  vite ready on http://localhost:5173${RESET}\r\n     ${DIM}Running… (ctrl+b to run in background)${RESET}\r\n\r\n${ORANGE}✻${RESET} Running… ${DIM}(esc to interrupt)${RESET}`);
      } else if (/edit|fix|test|change/i.test(text)) {
        const s = sessions.get(id);
        s.asking = true;
        emit(id, `${ORANGE}●${RESET} Update(${BOLD}src/player.ts${RESET})\r\n` +
          `  ${DIM}12${RESET} ${'\x1b[48;5;52m'}-  speed = 4;${RESET}\r\n  ${DIM}12${RESET} ${'\x1b[48;5;22m'}+  speed = 6;${RESET}\r\n\r\n` +
          ` ${BOLD}Do you want to make this edit to player.ts?${RESET}\r\n ${ORANGE}❯ 1. Yes${RESET}\r\n   2. Yes, allow all edits this session\r\n   3. No, and tell Claude what to do differently\r\n`);
      } else {
        emit(id, `${ORANGE}●${RESET} ${text.length > 40 ? 'On it.' : 'Sure.'} This is ${BOLD}preview mode${RESET}: no Claude here, just the UI.\r\n` +
          `  Try saying or picking something with "${GREEN}fix${RESET}" or "${GREEN}test${RESET}" to see a permission prompt.`);
        prompt(id);
      }
    }, 1600);
  }

  // ?profiles: a Personal and a Work profile, to preview how profiles look.
  const PROFILED = new URLSearchParams(location.search).has('profiles');
  let mockProfiles = [
    { id: 'personal', name: 'Personal', color: '#56b6c2', isDefault: true, claudeDir: '~/.claude', projectRoots: ['~/Projects', '~'], browser: ['flatpak', 'run', 'com.google.Chrome', '--profile-directory=Default'], browserLabel: 'Chrome: Usman', signedIn: true },
    { id: 'work', name: 'Work', color: '#c678dd', isDefault: false, claudeDir: '~/.claude-work', projectRoots: ['~/Work'], browser: ['flatpak', 'run', 'com.google.Chrome', '--profile-directory=Profile 1'], browserLabel: 'Chrome: Work', signedIn: false, git: null },
  ];
  const profileFor = (path) => (PROFILED && /\/Work\//.test(path) ? 'work' : 'personal');
  const mockBrowsers = [
    { label: 'system default', sub: '', argv: [] },
    { label: 'Chrome: Usman', sub: '', argv: ['flatpak', 'run', 'com.google.Chrome', '--profile-directory=Default'] },
    { label: 'Chrome: Work', sub: '', argv: ['flatpak', 'run', 'com.google.Chrome', '--profile-directory=Profile 1'] },
  ];

  return {
    profileBrowsers: async () => mockBrowsers,
    changeProfile: async (c) => {
      if (c.add) mockProfiles.push({ id: 'work', name: c.add, color: '#c678dd', claudeDir: '~/.claude-work', projectRoots: ['~/Work'], browser: [], browserLabel: 'system default', signedIn: false });
      else { const p = mockProfiles.find((x) => x.id === c.id); p.browser = c.browser; p.browserLabel = mockBrowsers.find((b) => b.argv.join() === c.browser.join())?.label || 'system default'; }
      return { ok: true, profiles: mockProfiles };
    },
    getConfig: async () => ({
      profiles: PROFILED ? mockProfiles : undefined,
      claudeFound: !new URLSearchParams(location.search).has('noclaude'),
      configPath: '~/.config/deckhand/config.json (preview)',
      fontSize: 15,
      sounds: true,
      rumble: true,
      projectRoots: ['~/Projects'],
      voice: { enabled: false },
      quickPrompts: [
        { label: 'Continue', text: 'Continue.' },
        { label: 'Run tests', text: 'Run the tests and fix anything that fails.' },
        { label: 'Explain', text: 'Explain what you just did and why, briefly.' },
        { label: 'Review', text: 'Review the current changes for bugs.' },
        { label: 'Commit', text: 'Commit the current changes with a clear message.' },
        { label: 'Plan first', text: 'Outline a short plan and wait for my OK.' },
        { label: 'Simplify', text: 'Simplify the code you just wrote.' },
        { label: 'Status', text: 'Two-line status: done and next.' },
      ],
    }),
    listThreads: async () => [
      { id: '1', title: 'Enemy waves and difficulty curve', first: 'Add enemy waves that get harder every minute, with a boss at wave 5.', last: 'The boss is too fast on the Deck. Slow it down by a third and add a health bar.', cwd: '/home/deck/Projects/space-game', cwdExists: true, branch: 'feat/enemies', app: 'terminal', mtime: Date.now() - 9 * 60e3 },
      { id: '2', title: 'Terminal setup like iTerm 2', first: 'You want a terminal experience like I have on iTerm 2 on Mac, right? Can you set everything up like that?', last: 'Can I also show my recent threads on the home screen and continue them?', cwd: '/home/deck/Projects/deckhand', cwdExists: true, external: true, app: 'Claude app', branch: 'main', mtime: Date.now() - 35 * 60e3 },
      { id: '3', title: 'Fix flaky login test', first: 'The login test fails about one run in five. Find out why.', last: 'Ship it.', cwd: '/home/deck/Projects/website', cwdExists: true, app: 'terminal', branch: 'main', mtime: Date.now() - 5 * 3600e3 },
      ...(PROFILED ? [
        { id: '5', title: 'Pipeline fails on the deploy stage', first: 'The deploy stage in our GitLab pipeline fails since this morning.', last: 'Open the MR in the browser.', cwd: '/home/deck/Work/platform', cwdExists: true, app: 'terminal', branch: 'fix/deploy', mtime: Date.now() - 20 * 60e3, profile: 'work' },
        { id: '6', title: 'Helm chart values for staging', first: 'Add the staging values to the chart.', last: 'Looks good.', cwd: '/home/deck/Work/charts', cwdExists: true, app: 'terminal', branch: 'main', mtime: Date.now() - 3 * 3600e3, profile: 'work' },
      ] : []),
      { id: '4', title: 'Zsh prompt and Atuin sync', first: 'Set up my zsh prompt like on my Mac and turn on Atuin sync.', last: 'Thanks, that works.', cwd: '/home/deck/Projects/dotfiles', cwdExists: true, app: 'terminal', mtime: Date.now() - 2 * 86400e3 },
    ],
    listProjects: async () => [
      { name: 'space-game', path: '/home/deck/Projects/space-game', git: true, mtime: Date.now() - 12 * 60e3 },
      { name: 'deckhand', path: '/home/deck/Projects/deckhand', git: true, mtime: Date.now() - 2 * 3600e3 },
      { name: 'dotfiles', path: '/home/deck/Projects/dotfiles', git: true, mtime: Date.now() - 26 * 3600e3 },
      { name: 'website', path: '/home/deck/Projects/website', git: true, mtime: Date.now() - 3 * 86400e3 },
      { name: 'notes', path: '/home/deck/Projects/notes', git: false, mtime: Date.now() - 6 * 86400e3 },
      ...(PROFILED ? [
        { name: 'platform', path: '/home/deck/Work/platform', git: true, mtime: Date.now() - 20 * 60e3, profile: 'work' },
        { name: 'charts', path: '/home/deck/Work/charts', git: true, mtime: Date.now() - 3 * 3600e3, profile: 'work' },
      ] : []),
    ].map((p) => ({ profile: 'personal', ...p })),
    githubStatus: async () => ({ pr: { number: 14, title: 'Enemy waves and a boss every tenth wave', draft: false }, ci: { state: 'running', failed: 0, total: 2 } }),
    sessionActivity: async (id) => ({ plan: /notes$/.test(sessions.get(id)?.cwd || '') ? null : { at: Date.now(), items: [
      { text: 'Add an enemy spawner with growing waves', state: 'completed' },
      { text: 'Write tests for the spawner', state: 'completed' },
      { text: 'Make every tenth wave a boss wave', active: 'Making every tenth wave a boss wave', state: 'in_progress' },
      { text: 'Give the boss a health bar', state: 'pending' },
      { text: 'Run the tests and fix failures', state: 'pending' },
    ] }, recent: [
      { tool: 'Bash', what: 'npm test -- spawner', desc: 'Run the spawner tests', at: Date.now() - 12e3, end: 0 },
      { tool: 'Edit', what: 'world.ts', at: Date.now() - 50e3, end: Date.now() - 48e3 },
      { tool: 'Read', what: 'boss.ts', at: Date.now() - 70e3, end: Date.now() - 69e3 },
      { tool: 'Grep', what: 'waveNumber', at: Date.now() - 80e3, end: Date.now() - 79e3 },
      { tool: 'Write', what: 'spawner.test.ts', at: Date.now() - 4 * 60e3, end: Date.now() - 4 * 60e3 },
      { tool: 'Bash', what: 'npx tsc --noEmit', desc: 'Type-check the game', at: Date.now() - 5 * 60e3, end: Date.now() - 5 * 60e3 + 9e3, err: true },
      { tool: 'Write', what: 'spawner.ts', at: Date.now() - 6 * 60e3, end: Date.now() - 6 * 60e3 },
    ], background: [
      { id: 'b1', what: 'npm run dev', desc: 'Start the dev server', at: Date.now() - 7 * 60e3, end: 0, state: 'running' },
      { id: 'b2', what: 'npm run build', desc: 'Build for production', at: Date.now() - 11 * 60e3, end: Date.now() - 9 * 60e3, state: 'done' },
    ] }),
    gitSummary: async (cwd) => (/notes$/.test(cwd) ? { git: false } : {
      git: true, branch: 'feat/enemies', add: 118, del: 9,
      lastCommit: { subject: 'Add wave counter to the HUD', when: '2 hours ago' },
      upstream: true, ahead: 2, behind: 0,
      files: [
        { path: 'src/game/spawner.ts', status: '?', add: 64, del: 0 },
        { path: 'test/spawner.test.ts', status: '?', add: 41, del: 0 },
        { path: 'src/game/world.ts', status: 'M', add: 13, del: 9 },
      ],
    }),
    gitDiff: async (_cwd, file) => ({ text: file.endsWith('world.ts')
      ? '@@ -40,7 +40,9 @@ export class World {\n   tick(dt: number) {\n-    this.enemies.forEach((e) => e.update(dt));\n+    this.spawner.update(dt);\n+    for (const e of this.enemies) e.update(dt);\n     this.player.update(dt);\n   }'
      : '@@ -0,0 +1,17 @@ new file\n' + [
        "import { World } from './world';", "import { Enemy } from './enemy';", '',
        '/** Spawns enemies in waves that grow 35% each round. */', 'export class EnemySpawner {',
        '  private wave = 0;', '  constructor(private world: World, private base = 3) {}', '',
        '  countFor(wave: number): number {', '    return Math.round(this.base * 1.35 ** wave);', '  }', '',
        '  next(): void {', '    const n = this.countFor(this.wave++);', '    for (let i = 0; i < n; i++) this.world.add(new Enemy());', '  }', '}',
      ].map((l) => '+' + l).join('\n') }),
    gitRevert: async () => ({ ok: true }),
    createProject: async (name) => {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      return { path: `/home/deck/Projects/${slug}`, name: slug, existed: false };
    },
    createSession: async ({ cwd, kind, profile: asked }) => {
      const id = nextId++;
      const path = cwd === '~' ? '/home/deck' : cwd;
      sessions.set(id, { line: '', asking: false, paste: false, cwd: path });
      const profile = path === '/home/deck' && asked ? asked : profileFor(path);
      setTimeout(() => {
        if (kind === 'shell') { emit(id, `${GREEN}deck@steamdeck${RESET}:${path}$ `); return; }
        const W = 48;
        const row = (t, style = '') => `${ORANGE}│${RESET} ${style}${t.padEnd(W - 2).slice(0, W - 2)}${RESET} ${ORANGE}│${RESET}\r\n`;
        emit(id, `${ORANGE}╭${'─'.repeat(W)}╮${RESET}\r\n` +
          `${ORANGE}│${RESET} ${ORANGE}✻${RESET} ${BOLD}${'Preview session'.padEnd(W - 4)}${RESET} ${ORANGE}│${RESET}\r\n` +
          row('  UI preview: no Claude here, just the UI', DIM) +
          row(`  cwd: ${path}`, DIM) +
          `${ORANGE}╰${'─'.repeat(W)}╯${RESET}`);
        prompt(id);
        const now = Date.now() / 1000;
        if (kind !== 'shell') setTimeout(() => statusFns.forEach((fn) => fn(id, {
          model: { id: 'claude-opus-5-5', display_name: 'Opus 5.5' }, effort: { level: 'high' }, cost: { total_duration_ms: 47 * 60e3, total_api_duration_ms: 21 * 60e3, total_lines_added: 118, total_lines_removed: 9 },
          context_window: { used_percentage: 38, total_input_tokens: 76000, context_window_size: 200000 },
          rate_limits: { five_hour: { used_percentage: 64, resets_at: now + 2 * 3600 + 14 * 60 }, seven_day: { used_percentage: 41, resets_at: now + 3 * 86400 + 5 * 3600 } },
        })), 400);
      }, 250);
      return { id, cwd: path, name: path.split('/').pop() || path, profile };
    },
    write: (id, data) => {
      const s = sessions.get(id);
      if (!s) return;
      if (s.running && (data === '\x02' || data === '\x1b')) {
        s.running = false;
        emit(id, '\r\x1b[2K\x1b[A\x1b[2K\x1b[A\x1b[2K\x1b[A\x1b[2K' + (data === '\x02' ? `     ${DIM}Running in the background${RESET}` : `     ${DIM}Interrupted${RESET}`));
        prompt(id);
        return;
      }
      if (s.asking) {
        if (data === '\r') { s.asking = false; emit(id, `\r\n${GREEN}✓${RESET} Edit applied.`); prompt(id); }
        else if (data === '\x1b') { s.asking = false; emit(id, `\r\n${DIM}Edit declined.${RESET}`); prompt(id); }
        return;
      }
      const clean = data.replace(/\x1b\[20[01]~/g, '');
      if (clean === '\r') { const t = s.line; s.line = ''; if (t.trim()) reply(id, t); else prompt(id); return; }
      if (clean === '\x7f') { if (s.line) { s.line = s.line.slice(0, -1); emit(id, '\b \b'); } return; }
      if (clean.startsWith('\x1b')) return;
      s.line += clean;
      emit(id, clean);
    },
    resize: () => {},
    kill: (id) => { sessions.delete(id); exitFns.forEach((f) => f(id, 0)); },
    onData: (fn) => dataFns.push(fn),
    onExit: (fn) => exitFns.push(fn),
    quit: () => {},
    checkClaude: async () => !new URLSearchParams(location.search).has('noclaude'),
    // Preview: a restart reloads the page and reopens one sample tab.
    restart: async (tabs) => { sessionStorage.setItem('deckhand.mockRestore', JSON.stringify(tabs.map((t) => ({ kind: 'claude', cwd: '/home/deck/Projects/space-game', name: t.name, active: t.active, conversation: null })))); location.reload(); return { ok: true }; },
    takeRestore: async () => { const r = JSON.parse(sessionStorage.getItem('deckhand.mockRestore') || '[]'); sessionStorage.removeItem('deckhand.mockRestore'); return r; },
    updateReady: async () => false,
    toggleFullscreen: () => document.documentElement.requestFullscreen?.(),
    openConfig: () => {},
    openUrl: (u) => console.log('open', u),
    onSessionStatus: (fn) => statusFns.push(fn),
    readClipboard: async () => 'https://claude.ai/oauth/code#abc123',
  };
}
