// Pull request and CI status of a project's current branch, for the side panel.
// Uses the GitHub CLI (gh) when it is installed, so private repositories work with its login;
// otherwise GitHub's public API, which only answers for public repositories. Nothing is sent but
// the repository and branch names. Results are cached, so GitHub is asked at most every 90 s.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { IN_FLATPAK, whichHost, execHost } = require('./host');

const TTL = 90 * 1000;
const cache = new Map(); // cwd|branch -> { at, data }

function run(file, args, cwd, timeout = 15000) {
  return new Promise((resolve) => {
    execHost(file, args, { cwd, timeout, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => resolve(err ? null : String(stdout)));
  });
}

let ghPath;
function findGh() {
  if (ghPath !== undefined) return ghPath;
  const dirs = [path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), 'homebrew/bin'), '/home/linuxbrew/.linuxbrew/bin', '/usr/local/bin', '/usr/bin'];
  if (IN_FLATPAK) ghPath = whichHost('gh', dirs) || null;
  else ghPath = dirs.map((d) => path.join(d, 'gh')).find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || null;
  return ghPath;
}

// "owner/repo" from the origin remote, if it is on GitHub.
async function repoOf(cwd) {
  const url = (await run('git', ['remote', 'get-url', 'origin'], cwd, 5000) || '').trim();
  const m = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url);
  return m ? `${m[1]}/${m[2]}` : null;
}

// One state for many checks: fail beats running beats pass.
function rollup(checks) {
  if (!checks.length) return null;
  let failed = 0, running = 0;
  for (const c of checks) {
    if (c.state === 'fail') failed++;
    else if (c.state === 'running') running++;
  }
  const failing = checks.find((c) => c.state === 'fail');
  return { state: failed ? 'fail' : running ? 'running' : 'pass', failed, running, total: checks.length, name: failing?.name || '' };
}
const FAIL = new Set(['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR', 'failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure']);

async function viaGh(gh, cwd, branch) {
  let pr = null, ci = null;
  const out = await run(gh, ['pr', 'view', '--json', 'number,title,state,isDraft,url,statusCheckRollup'], cwd);
  if (out) {
    try {
      const p = JSON.parse(out);
      if (p.state === 'OPEN') pr = { number: p.number, title: p.title, draft: !!p.isDraft, url: p.url };
      ci = rollup((p.statusCheckRollup || []).map((c) => ({
        name: c.name || c.context || '',
        state: FAIL.has(c.conclusion) || FAIL.has(c.state) ? 'fail' : (c.status && c.status !== 'COMPLETED') || c.state === 'PENDING' || c.state === 'EXPECTED' ? 'running' : 'pass',
      })));
    } catch { /* not JSON */ }
  }
  if (!ci) {
    const runs = await run(gh, ['run', 'list', '--branch', branch, '--limit', '1', '--json', 'status,conclusion,workflowName'], cwd);
    try {
      const r = JSON.parse(runs || '[]')[0];
      if (r) ci = rollup([{ name: r.workflowName, state: FAIL.has(r.conclusion) ? 'fail' : r.status !== 'completed' ? 'running' : 'pass' }]);
    } catch { /* not JSON */ }
  }
  return { pr, ci };
}

async function viaApi(repo, branch) {
  const get = async (p) => {
    const res = await fetch(`https://api.github.com/repos/${repo}/${p}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Deckhand' }, signal: AbortSignal.timeout(10000) });
    return res.ok ? res.json() : null;
  };
  const owner = repo.split('/')[0];
  const [pulls, runs] = await Promise.all([
    get(`pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}&per_page=1`).catch(() => null),
    get(`actions/runs?branch=${encodeURIComponent(branch)}&per_page=1`).catch(() => null),
  ]);
  const p = Array.isArray(pulls) ? pulls[0] : null;
  const r = runs?.workflow_runs?.[0];
  return {
    pr: p ? { number: p.number, title: p.title, draft: !!p.draft, url: p.html_url } : null,
    ci: r ? rollup([{ name: r.name, state: FAIL.has(r.conclusion) ? 'fail' : r.status !== 'completed' ? 'running' : 'pass' }]) : null,
  };
}

async function status(cwd, branch) {
  if (!cwd || !branch || branch === 'HEAD') return null;
  const key = `${cwd}|${branch}`;
  const c = cache.get(key);
  if (c && Date.now() - c.at < TTL) return c.data;
  cache.set(key, { at: Date.now(), data: c?.data ?? null }); // one request at a time
  let data = null;
  try {
    const repo = await repoOf(cwd);
    if (repo) {
      const gh = findGh();
      data = gh ? await viaGh(gh, cwd, branch) : await viaApi(repo, branch);
      if (data && !data.pr && !data.ci) data = null;
    }
  } catch { data = null; }
  cache.set(key, { at: Date.now(), data });
  return data;
}

module.exports = { status };
