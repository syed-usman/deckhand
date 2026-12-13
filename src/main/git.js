// Read-mostly git helpers for the Home dashboard and the Changes view.
// Everything runs `git` with an argument array (no shell), inside the project folder.
'use strict';

const { execHost } = require('./host');
const fs = require('node:fs');
const path = require('node:path');

const MAX_DIFF = 400 * 1024;

function git(cwd, args, max = 4 * 1024 * 1024) {
  return new Promise((resolve) => {
    execHost('git', ['-c', 'core.quotepath=off', '--no-optional-locks', ...args], { cwd, maxBuffer: max, timeout: 8000 }, (err, stdout) => {
      resolve(err && !stdout ? null : String(stdout));
    });
  });
}

// { branch, files: [{ path, status: 'A'|'M'|'D'|'R'|'?', add, del }], add, del, lastCommit }
async function summary(cwd) {
  if (!cwd || !fs.existsSync(path.join(cwd, '.git'))) return { git: false };
  const [head, status, numstat, cachedNum, last] = await Promise.all([
    git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']),
    git(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all']),
    git(cwd, ['diff', '--numstat', '-z']),
    git(cwd, ['diff', '--cached', '--numstat', '-z']),
    git(cwd, ['log', '-1', '--format=%s%x00%cr']),
  ]);
  // Commits to push and to pull; null when the branch has no upstream yet.
  const lr = await git(cwd, ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}']);
  const [ahead, behind] = lr ? lr.trim().split(/\s+/).map(Number) : [0, 0];
  const counts = new Map();
  for (const out of [numstat, cachedNum]) {
    // "add\tdel\tpath\0" (renames: "add\tdel\t\0old\0new\0")
    const parts = (out || '').split('\0');
    for (let i = 0; i < parts.length; i++) {
      const m = /^(\d+|-)\t(\d+|-)\t(.*)$/.exec(parts[i]);
      if (!m) continue;
      let p = m[3];
      if (!p) { p = parts[i + 2]; i += 2; }
      const c = counts.get(p) || { add: 0, del: 0 };
      c.add += m[1] === '-' ? 0 : +m[1];
      c.del += m[2] === '-' ? 0 : +m[2];
      counts.set(p, c);
    }
  }
  const files = [];
  const entries = (status || '').split('\0');
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.length < 4) continue;
    const xy = e.slice(0, 2), p = e.slice(3);
    if (xy[0] === 'R' || xy[0] === 'C') i++; // next entry is the old name
    const st = xy === '??' ? '?' : xy.includes('D') ? 'D' : xy.includes('A') ? 'A' : xy[0] === 'R' ? 'R' : 'M';
    let c = counts.get(p);
    if (!c && st === '?') c = { add: countLines(path.join(cwd, p)), del: 0 };
    files.push({ path: p, status: st, add: c?.add || 0, del: c?.del || 0 });
  }
  const [subject, when] = (last || '').trim().split('\0');
  return {
    git: true,
    branch: (head || '').trim() || null,
    files: files.slice(0, 300),
    add: files.reduce((n, f) => n + f.add, 0),
    del: files.reduce((n, f) => n + f.del, 0),
    lastCommit: subject ? { subject, when } : null,
    upstream: !!lr, ahead: ahead || 0, behind: behind || 0,
  };
}

function countLines(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > MAX_DIFF) return 0;
    const b = fs.readFileSync(file);
    if (b.includes(0)) return 0;
    let n = 0;
    for (const c of b) if (c === 10) n++;
    return n + (b.length && b[b.length - 1] !== 10 ? 1 : 0);
  } catch { return 0; }
}

// Unified diff text for one file (untracked files are shown as all-added).
async function fileDiff(cwd, file, status) {
  const safe = path.resolve(cwd, file);
  if (!safe.startsWith(path.resolve(cwd) + path.sep)) return { error: 'outside project' };
  if (status === '?') {
    try {
      const st = fs.statSync(safe);
      if (st.size > MAX_DIFF) return { text: '', note: `new file · ${Math.round(st.size / 1024)} KB (too large to show)` };
      const b = fs.readFileSync(safe);
      if (b.includes(0)) return { text: '', note: 'new binary file' };
      const lines = b.toString('utf8').replace(/\n$/, '').split('\n');
      return { text: `@@ -0,0 +1,${lines.length} @@ new file\n` + lines.map((l) => '+' + l).join('\n') };
    } catch (e) { return { error: e.message }; }
  }
  const text = await git(cwd, ['diff', 'HEAD', '--no-color', '--no-ext-diff', '-U3', '--', file], MAX_DIFF * 2);
  if (text === null) return { error: 'git diff failed' };
  const body = text.split('\n');
  const start = body.findIndex((l) => l.startsWith('@@') || l.startsWith('Binary'));
  return { text: start >= 0 ? body.slice(start).join('\n') : '', note: start < 0 ? 'no textual changes' : '' };
}

// Discard the working-tree and staged changes to one tracked file. Untracked files are
// never deleted here; the UI asks Claude instead.
async function revertFile(cwd, file, status) {
  if (status === '?' || status === 'A') return { error: 'New files are not deleted from Deckhand. Ask Claude to remove it.' };
  const safe = path.resolve(cwd, file);
  if (!safe.startsWith(path.resolve(cwd) + path.sep)) return { error: 'outside project' };
  const out = await git(cwd, ['restore', '--staged', '--worktree', '--source=HEAD', '--', file]);
  return out === null ? { error: 'git restore failed' } : { ok: true };
}

module.exports = { summary, fileDiff, revertFile };
