// Browser preview mode: a stand-in for the Electron bridge with a scripted, fake session.
// Lets you work on the UI in any browser (`npm run preview`) without Claude Code installed.
// Nothing here talks to Claude.

const DIM = '\x1b[38;5;244m', ORANGE = '\x1b[38;5;209m', GREEN = '\x1b[38;5;114m', BOLD = '\x1b[1m', RESET = '\x1b[0m';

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
      if (/edit|fix|test|change/i.test(text)) {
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

  return {
    getConfig: async () => ({
      claudeFound: true,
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
    listProjects: async () => [
      { name: 'space-game', path: '/home/deck/Projects/space-game', git: true },
      { name: 'dotfiles', path: '/home/deck/Projects/dotfiles', git: true },
      { name: 'deck-mods', path: '/home/deck/Projects/deck-mods', git: false },
      { name: 'website', path: '/home/deck/Projects/website', git: true },
      { name: 'notes', path: '/home/deck/Projects/notes', git: false },
    ],
    createProject: async (name) => {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      return { path: `/home/deck/Projects/${slug}`, name: slug, existed: false };
    },
    createSession: async ({ cwd, kind }) => {
      const id = nextId++;
      const path = cwd === '~' ? '/home/deck' : cwd;
      sessions.set(id, { line: '', asking: false, paste: false });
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
      }, 250);
      return { id, cwd: path, name: path.split('/').pop() || path };
    },
    write: (id, data) => {
      const s = sessions.get(id);
      if (!s) return;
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
    toggleFullscreen: () => document.documentElement.requestFullscreen?.(),
    openConfig: () => {},
  };
}
