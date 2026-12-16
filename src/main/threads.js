// Recent Claude Code conversations, read from the transcripts Claude Code keeps on disk
// (~/.claude/projects/<folder>/<session id>.jsonl). Read-only, except that continuing a
// conversation stored elsewhere (another Claude home, such as a distrobox with its own home
// folder, or the Claude desktop app's) copies it into ~/.claude first, so the claude CLI finds it.
// With profiles, each profile's Claude folder is read too, and every conversation is labelled
// with the profile it belongs to.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const HOME_CLAUDE = path.join(os.homedir(), '.claude');
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CHUNK = 1024 * 1024;
const MAX_SCAN = 12 * CHUNK; // how far into a long transcript to look for a typed message

// ~/.claude, each profile's Claude folder, and any .claude one level down (e.g. ~/claude-box/.claude
// for a distrobox with its own home).
function claudeHomes(own = []) {
  const homes = [HOME_CLAUDE, ...own];
  try {
    for (const d of fs.readdirSync(os.homedir(), { withFileTypes: true })) {
      if (d.isDirectory() && !d.name.startsWith('.')) homes.push(path.join(os.homedir(), d.name, '.claude'));
    }
  } catch { /* no home listing */ }
  const seen = new Set();
  return homes.filter((h) => {
    try {
      if (!fs.statSync(path.join(h, 'projects')).isDirectory()) return false;
      const real = fs.realpathSync(h);
      if (seen.has(real)) return false;
      seen.add(real);
      return true;
    } catch { return false; }
  });
}

function readSlice(file, start, len) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(len);
    const n = fs.readSync(fd, buf, 0, len, start);
    return buf.subarray(0, n).toString('utf8');
  } finally { fs.closeSync(fd); }
}

// The words a person typed, or null for tool results, commands and injected context.
function typed(e) {
  if (e.type !== 'user' || e.isMeta || e.isSidechain || e.isCompactSummary) return null;
  const c = e.message?.content;
  const parts = typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => String(b.text || '')) : [];
  const t = parts.map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p && !p.startsWith('<') && !p.startsWith('[Request interrupted') && !p.startsWith('Caveat:') && !p.startsWith('This session is being continued'))
    .join(' ');
  return t ? t.slice(0, 400) : null;
}

function lines(text, dropFirst) {
  const ls = text.split('\n');
  if (dropFirst) ls.shift();
  const out = [];
  for (const l of ls) {
    if (!l || l[0] !== '{') continue;
    try { out.push(JSON.parse(l)); } catch { /* partial line */ }
  }
  return out;
}

function describe(file, st, home, owner) {
  const id = path.basename(file, '.jsonl');
  const size = st.size;
  const t = { id, file, mtime: st.mtimeMs, size, external: !owner, profile: owner?.id || '', title: '', first: '', last: '', cwd: '', branch: '', app: '' };
  // From the end backwards, a megabyte at a time, until the last typed message turns up.
  for (let end = size, n = 0; end > 0 && n < MAX_SCAN && !t.last; n += CHUNK) {
    const start = Math.max(0, end - CHUNK);
    // Re-read a little past the chunk end so a line cut at the boundary is whole in one chunk.
    const es = lines(readSlice(file, start, Math.min(size, end + 64 * 1024) - start), start > 0);
    for (let i = es.length - 1; i >= 0; i--) {
      const e = es[i];
      if (!t.title && e.type === 'custom-title' && e.customTitle) t.title = e.customTitle;
      if (!t.title && e.type === 'summary' && e.summary) t.title = e.summary;
      if (!t.cwd && e.cwd) t.cwd = e.cwd;
      if (!t.branch && e.gitBranch && e.gitBranch !== 'HEAD') t.branch = e.gitBranch;
      if (!t.app && e.entrypoint) t.app = e.entrypoint;
      if (!t.last) { const w = typed(e); if (w) t.last = w; }
    }
    end = start;
  }
  // From the start, until the first typed message.
  for (let start = 0; start < size && start < MAX_SCAN && !t.first; start += CHUNK) {
    for (const e of lines(readSlice(file, start, Math.min(size - start, CHUNK + 64 * 1024)), start > 0)) {
      if (!t.cwd && e.cwd) t.cwd = e.cwd;
      const w = typed(e);
      if (w) { t.first = w; break; }
    }
  }
  if (!t.first && !t.last) return null; // nothing was ever asked
  if (!t.title) t.title = (t.first || t.last).slice(0, 80);
  t.app = /desktop/.test(t.app) ? 'Claude app' : t.app === 'cli' ? 'terminal' : t.app;
  t.cwdExists = !!t.cwd && fs.existsSync(t.cwd);
  return t;
}

// profiles: from profiles.normalize; the first is the default (its folder is usually ~/.claude).
function owner(profiles, home) {
  return profiles.find((p) => same(p.claudeDir, home)) || (same(home, HOME_CLAUDE) && !profiles.length ? { id: '' } : null);
}
function same(a, b) { try { return fs.realpathSync(a) === fs.realpathSync(b); } catch { return path.resolve(a) === path.resolve(b); } }

function list(limit = 30, profiles = []) {
  const files = [];
  for (const home of claudeHomes(profiles.map((p) => p.claudeDir))) {
    const root = path.join(home, 'projects');
    let dirs = [];
    try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { continue; }
    for (const d of dirs) {
      let names = [];
      try { names = fs.readdirSync(path.join(root, d.name)); } catch { continue; }
      for (const n of names) {
        if (!n.endsWith('.jsonl') || !ID.test(n.slice(0, -6))) continue;
        const file = path.join(root, d.name, n);
        try { const st = fs.statSync(file); if (st.size > 200) files.push({ file, st, home, owner: owner(profiles, home) }); } catch { /* gone */ }
      }
    }
  }
  files.sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
  // Copies Deckhand made in ~/.claude of a conversation kept elsewhere: list the original.
  const elsewhere = new Set(files.filter((f) => !f.owner).map((f) => path.basename(f.file)));
  const out = [];
  const seen = new Set();
  for (const f of files) {
    if (out.length >= limit) break;
    if (f.owner && elsewhere.has(path.basename(f.file))) continue;
    try {
      const t = describe(f.file, f.st, f.home, f.owner);
      // One kept elsewhere is continued by the default profile, which it gets copied into.
      if (t && !t.profile && profiles.length) t.profile = profiles[0].id;
      if (t && !seen.has(t.id)) { seen.add(t.id); out.push(t); }
    } catch (e) { if (process.env.DECKHAND_DEBUG) console.error(e); }
  }
  return out;
}

// Claude Code's folder name for a working directory.
function projectKey(cwd) { return cwd.replace(/[^a-zA-Z0-9]/g, '-'); }

// Arguments that continue a conversation. One kept elsewhere is copied into ~/.claude and forked,
// so the original stays as it was and the copy can be refreshed safely next time.
function prepareResume(id, file, profiles = []) {
  if (!ID.test(String(id))) return { error: 'bad conversation id' };
  const all = list(500, profiles);
  const t = all.find((x) => x.id === id && x.file === file) || all.find((x) => x.id === id);
  if (!t) return { error: 'Conversation not found' };
  if (!t.cwdExists) return { error: `Its folder no longer exists: ${t.cwd || 'unknown'}` };
  if (!t.external) return { cwd: t.cwd, args: ['--resume', id], profile: t.profile };
  const dir = path.join(profiles[0]?.claudeDir || HOME_CLAUDE, 'projects', projectKey(t.cwd));
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(t.file, path.join(dir, `${id}.jsonl`));
  return { cwd: t.cwd, args: ['--resume', id, '--fork-session'], profile: t.profile };
}

module.exports = { list, prepareResume, projectKey };
