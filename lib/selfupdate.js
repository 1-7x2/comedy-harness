// Update check (2026-12-05): is there a newer Comedy Harness on GitHub's main branch, and did every check on it pass?
// The app shows its Update button, and the terminal CLI its "Update Now" note, only when the answer is "available":
// main has commits this copy doesn't, and every check on main's newest commit finished green. A failed or still
// running check keeps both hidden.
//
// This copy's version comes from Git when it runs from the source folder, or from build/version.json, which
// scripts/stamp-version.mjs writes just before `npm run package` (the packaged app has no .git folder).
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';

export const UPDATE_REPO = 'VROOM-YAY/comedy-harness';
export const UPDATE_BRANCH = 'main';
export const UPDATE_COMMAND = 'comedy upgrade';

const GOOD = new Set(['success', 'skipped', 'neutral']);
const WAITING = new Set(['queued', 'in_progress', 'waiting', 'requested', 'pending']);

function git(cwd, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, timeout, windowsHide: true }, (err, out) => resolve(err ? null : String(out || '').trim()));
  });
}

// owner/repo from a GitHub remote URL (https, ssh or git@).
export function repoFromUrl(url) {
  const m = String(url || '').trim().match(/github\.com[/:]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}` : '';
}

// The source folder (the one with .git and update.bat). From the packaged app, server.js lives in
// dist/Comedy Harness-<platform>/resources/app.asar, four folders below it.
export function sourceRoot(root) {
  const tries = [root, path.resolve(root, '../../../..'), path.resolve(root, '../../../../..')];
  for (const dir of tries) {
    try {
      if (fs.existsSync(path.join(dir, '.git')) && fs.existsSync(path.join(dir, 'package.json'))) {
        const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
        if (pkg?.name === 'comedy-harness') return dir;
      }
    } catch { /* not this one */ }
  }
  return '';
}

export function readStamp(root) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(root, 'build', 'version.json'), 'utf8'));
    return /^[0-9a-f]{40}$/.test(j?.commit || '') ? j : null;
  } catch { return null; }
}

// Which commit this copy is. Running from the source folder: Git's HEAD. Packaged: the stamp written at build time
// (Git's HEAD in the source folder may be newer than the app that was built from it).
export async function localVersion({ root, packaged = false } = {}) {
  const stamp = readStamp(root);
  const src = sourceRoot(root);
  let g = null; // the source folder as it is now: its commit, branch and uncommitted changes
  if (src) {
    const [commit, branch, url, status] = await Promise.all([
      git(src, ['rev-parse', 'HEAD']),
      git(src, ['rev-parse', '--abbrev-ref', 'HEAD']),
      git(src, ['remote', 'get-url', 'origin']),
      git(src, ['status', '--porcelain', '--untracked-files=no']),
    ]);
    if (commit && /^[0-9a-f]{40}$/.test(commit)) g = { commit, branch: branch || '', repo: repoFromUrl(url), dirty: !!status };
  }
  const fromStamp = () => ({
    commit: stamp.commit, branch: stamp.branch || '', repo: stamp.repo || g?.repo || UPDATE_REPO, from: 'build',
    source: g ? src : '', sourceBranch: g?.branch || '', dirty: !!g?.dirty,
  });
  if (packaged && stamp) return fromStamp();
  if (g) return { commit: g.commit, branch: g.branch, repo: g.repo || UPDATE_REPO, from: 'git', source: src, sourceBranch: g.branch, dirty: g.dirty };
  if (stamp) return fromStamp();
  return null;
}

// Every check on one commit: GitHub Actions runs, check runs and the older commit statuses.
// green: at least one check, all finished, none failed. pending: something hasn't finished (or nothing started yet).
export function judgeChecks({ runs = [], checkRuns = [], status = null } = {}) {
  const items = [
    ...runs.map((r) => ({ name: r.name || 'workflow', status: r.status, conclusion: r.conclusion })),
    ...checkRuns.map((c) => ({ name: c.name || 'check', status: c.status, conclusion: c.conclusion })),
    ...((status?.statuses) || []).map((s) => ({ name: s.context || 'status', status: s.state === 'pending' ? 'in_progress' : 'completed', conclusion: s.state === 'error' ? 'failure' : s.state })),
  ];
  const failed = items.filter((i) => i.status === 'completed' && !GOOD.has(i.conclusion));
  const waiting = items.filter((i) => i.status !== 'completed' || WAITING.has(i.conclusion) || !i.conclusion);
  const state = failed.length ? 'failed' : (!items.length || waiting.length) ? 'pending' : 'green';
  return {
    state,
    total: items.length,
    passed: items.length - failed.length - waiting.length,
    failed: failed.map((i) => i.name),
    waiting: waiting.map((i) => i.name),
  };
}

// request(urlPath) → parsed JSON from api.github.com (lib/github.js's api(), which signs in with gh or a token).
export async function checkForUpdate({ local, request, branch = UPDATE_BRANCH } = {}) {
  const at = Date.now();
  if (!local?.commit) return { state: 'unknown', reason: 'no-version', checkedAt: at };
  const repo = local.repo || UPDATE_REPO;
  const base = `/repos/${repo}`;
  let head;
  try {
    head = await request(`${base}/commits/${encodeURIComponent(branch)}`);
  } catch (e) {
    return { state: 'unknown', reason: 'offline-or-no-access', error: String(e?.message || e), local, checkedAt: at };
  }
  const sha = head?.sha || '';
  const remote = {
    commit: sha,
    message: String(head?.commit?.message || '').split('\n')[0].slice(0, 200),
    date: head?.commit?.committer?.date || head?.commit?.author?.date || '',
    url: head?.html_url || '',
    behind: 0,
  };
  if (!sha) return { state: 'unknown', reason: 'no-branch', local, remote, checkedAt: at };
  if (sha === local.commit) return { state: 'current', local, remote, checkedAt: at };
  let cmp;
  try {
    cmp = await request(`${base}/compare/${local.commit}...${sha}`);
  } catch (e) {
    // This commit isn't on GitHub (never pushed): nothing to compare with.
    return { state: 'unknown', reason: 'local-commit-unknown', error: String(e?.message || e), local, remote, checkedAt: at };
  }
  remote.behind = Number(cmp?.ahead_by) || 0;
  if (cmp?.status === 'identical' || cmp?.status === 'behind' || !remote.behind) return { state: 'current', local, remote, checkedAt: at };
  if (cmp?.status === 'diverged') return { state: 'diverged', local, remote, checkedAt: at };
  let checks;
  try {
    const [runs, checkRuns, status] = await Promise.all([
      request(`${base}/actions/runs?head_sha=${sha}&per_page=50`).catch(() => null),
      request(`${base}/commits/${sha}/check-runs?per_page=100`),
      request(`${base}/commits/${sha}/status`).catch(() => null),
    ]);
    checks = judgeChecks({ runs: runs?.workflow_runs || [], checkRuns: checkRuns?.check_runs || [], status });
  } catch (e) {
    return { state: 'unknown', reason: 'checks-unreadable', error: String(e?.message || e), local, remote, checkedAt: at };
  }
  const state = checks.state === 'green' ? 'available' : checks.state; // failed | pending
  return { state, local, remote, checks, checkedAt: at };
}

// Can this copy update itself? From the source folder on main with no uncommitted changes to tracked files.
export function updateBlocker(local) {
  if (!local?.source) return 'no-source';
  const branch = local.sourceBranch ?? (local.from === 'git' ? local.branch : '');
  if (branch && branch !== UPDATE_BRANCH) return 'not-main';
  if (local.dirty) return 'dirty';
  return '';
}

export function blockerText(code, local) {
  switch (code) {
    case 'no-source': return 'This copy has no source folder with Git next to it, so it can\'t update itself. Get the newest version from GitHub.';
    case 'not-main': return `The source folder is on the branch "${local?.sourceBranch || local?.branch}". Switch it to ${UPDATE_BRANCH} first (git switch ${UPDATE_BRANCH}).`;
    case 'dirty': return 'The source folder has changes that aren\'t committed. Commit or stash them first.';
    default: return '';
  }
}

// Start the update in its own window (Windows: update.bat pull relaunch). It closes the app, gets main from GitHub,
// installs, rebuilds and opens the new app. Elsewhere it runs git pull and npm install in a terminal-less child and
// says to rebuild.
export function startUpdate(source, { relaunch = true, platform = process.platform } = {}) {
  if (platform === 'win32') {
    const bat = path.join(source, 'update.bat');
    if (!fs.existsSync(bat)) throw new Error('update.bat is missing from the source folder.');
    const args = ['pull', ...(relaunch ? ['relaunch'] : [])].join(' ');
    const child = spawn('cmd.exe', ['/d', '/c', `start "Comedy Harness - Update" cmd /c ""${bat}" ${args}"`], {
      cwd: source, detached: true, stdio: 'ignore', windowsVerbatimArguments: true,
    });
    child.unref();
    return { started: true, window: true };
  }
  const child = spawn('sh', ['-c', `git pull --ff-only origin ${UPDATE_BRANCH} && npm install --no-fund --no-audit`], {
    cwd: source, detached: true, stdio: 'ignore',
  });
  child.unref();
  return { started: true, window: false, note: `Then rebuild the app with npm run package:${platform === 'darwin' ? 'mac' : 'linux'}.` };
}
