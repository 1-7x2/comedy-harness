// Update check (2026-12-05): is there a newer Comedy Harness to get, and did every check on it pass? The app shows its
// Update button, and the terminal CLI its "Update Now" note, only when the answer is "available".
// Since 2026-12-11 "newer" means a newer RELEASE on GitHub (the Releases page), not a change on the main branch:
// commits that are merged but not released yet show nothing. The release's commit must have every check green; a
// failed or still running check keeps both hidden. This holds for every copy:
//   - one with its source folder (Git) next to it brings that folder to the release and rebuilds (checkSourceRelease);
//   - one without downloads the release's file (checkReleaseUpdate).
//
// This copy's version comes from Git when it runs from the source folder, or from build/version.json, which
// scripts/stamp-version.mjs writes just before `npm run package` (the packaged app has no .git folder).
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { unzipToAsync } from './plugins.js';
import { withDownload, readBody } from './downloads.js';
import {
  shSingle,
  psSingle,
  isProtectedInstallDir,
  probeDirWritable,
  resolveInstallTargetFromExec,
  classifyReleaseAsset,
  detectReleaseApplyTarget,
  renderWindowsApplyCmd,
  renderWindowsApplyPs1,
  renderUnixApplySh,
  renderUnixSourceUpdateSh,
  launchReleaseApplyHelper,
  launchUnixSourceUpdate,
} from './reopen.js';

export {
  shSingle,
  psSingle,
  isProtectedInstallDir,
  probeDirWritable,
  resolveInstallTargetFromExec,
  classifyReleaseAsset,
  detectReleaseApplyTarget,
  renderWindowsApplyCmd,
  renderWindowsApplyPs1,
  renderUnixApplySh,
  renderUnixSourceUpdateSh,
  launchReleaseApplyHelper,
  launchUnixSourceUpdate,
};

export const UPDATE_REPO = '1-7x2/comedy-harness';
export const UPDATE_BRANCH = 'main';
export const UPDATE_COMMAND = 'comedy upgrade';

const GOOD = new Set(['success', 'skipped', 'neutral']);
const WAITING = new Set(['queued', 'in_progress', 'waiting', 'requested', 'pending']);

function git(cwd, args, timeout = 8000, env = {}) {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, timeout, windowsHide: true, env: { ...process.env, ...env } }, (err, out) => resolve(err ? null : String(out || '').trim()));
  });
}

// owner/repo from a GitHub remote URL (https, ssh or git@).
export function repoFromUrl(url) {
  const m = String(url || '').trim().match(/github\.com(?::\d+)?[/:]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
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

// Running from a Git checkout (git clone, then node server.js or npm run app): the newest release its commits include,
// from the release tags (v1.0.23). Such a copy has no build/version.json (only a build writes it), and no release
// raises package.json's number, so that alone says the same after every update. '' when it isn't a checkout or
// Git can't say (no Git, or a shallow copy without the tag). cache: a file that keeps the answer while the commit and
// the tags stay the same, because starting Git takes 0.1 to 0.2 s of every start.
export function gitVersion(root, { run = execFileSync, cache = '' } = {}) {
  if (!fs.existsSync(path.join(root, '.git'))) return '';
  const state = cache ? checkoutState(root) : '';
  if (state) { try { const c = JSON.parse(fs.readFileSync(cache, 'utf8')); if (c.root === root && c.state === state && typeof c.version === 'string') return c.version; } catch { /* the first time, or not readable */ } }
  try {
    const tag = String(run('git', ['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }) || '').trim();
    const version = versionOf(tag) ? tag.replace(/^v/i, '') : '';
    if (state && version) { try { fs.writeFileSync(cache, JSON.stringify({ root, state, version })); } catch { /* asked again next time */ } }
    return version;
  } catch { return ''; }
}
// All that Git's answer rests on, read from its own files: the commit this checkout is on, and when its tags changed.
// '' when it can't be read that way (Git may keep them differently): then Git is asked every time.
export function checkoutState(root) {
  const text = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } };
  const when = (f) => { try { const s = fs.statSync(f); return `${s.mtimeMs}:${s.size}`; } catch { return ''; } };
  let dir = path.join(root, '.git'); const link = text(dir).match(/^gitdir:\s*(.+)$/)?.[1]; if (link) dir = path.resolve(root, link); // (a worktree's .git is a file)
  const common = path.resolve(dir, text(path.join(dir, 'commondir')) || '.');
  const head = text(path.join(dir, 'HEAD')); const branch = head.match(/^ref:\s*(refs\/\S+)$/)?.[1]; const packed = when(path.join(common, 'packed-refs'));
  const commit = branch ? text(path.join(common, branch)) : head;
  if (!/^[0-9a-f]{40,64}$/.test(commit) && !(branch && packed)) return '';
  return [head, commit, packed, when(path.join(common, 'refs', 'tags')), when(path.join(common, 'shallow'))].join('|');
}

// Gets the release tags GitHub has and this checkout doesn't. `git pull origin main` brings the commits without their tags,
// and so does getting one release by its tag: gitVersion (and the build's stamp) then named the release before it.
// Never asks for a password. false when it didn't work (offline), or for a shallow copy, where the tags would bring the
// whole history with them.
export async function fetchReleaseTags(root) {
  if (!fs.existsSync(path.join(root, '.git')) || await git(root, ['rev-parse', '--is-shallow-repository']) !== 'false') return false;
  return await git(root, ['fetch', '--quiet', '--no-tags', 'origin', 'refs/tags/v*:refs/tags/v*'], 30000, { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }) !== null;
}

// This copy's version number: the highest of the one its build was stamped with, its Git checkout's release tag and
// package.json's. Releases get their number when they are built, so package.json alone would never change.
export function appVersion(root, { git = gitVersion, cache = '' } = {}) {
  let pkg = '';
  try { pkg = String(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || ''); } catch { /* not readable */ }
  return [String(readStamp(root)?.version || ''), git(root, { cache }), pkg].filter((v) => versionOf(v)).sort(compareVersions).at(-1) || '1.0.0';
}

// Which commit this copy is. Running from the source folder: Git's HEAD. Packaged: the stamp written at build time
// (Git's HEAD in the source folder may be newer than the app that was built from it).
export async function localVersion({ root, packaged = false } = {}) {
  const stamp = readStamp(root);
  const src = sourceRoot(root);
  let g = null; // the source folder as it is now: its commit, branch and uncommitted changes to tracked files
  if (src) {
    const [commit, branch, url, changed] = await Promise.all([
      git(src, ['rev-parse', 'HEAD']),
      git(src, ['rev-parse', '--abbrev-ref', 'HEAD']),
      git(src, ['remote', 'get-url', 'origin']),
      git(src, ['-c', 'core.quotePath=false', 'diff', '--name-only', 'HEAD']),
    ]);
    const dirtyFiles = changed == null ? null : changed.split(/\r?\n/).map((f) => f.trim()).filter(Boolean);
    if (commit && /^[0-9a-f]{40}$/.test(commit)) g = { commit, branch: branch || '', repo: repoFromUrl(url), dirty: dirtyFiles == null || dirtyFiles.length > 0, dirtyFiles };
  }
  const fromStamp = () => ({
    commit: stamp.commit, branch: stamp.branch || '', repo: stamp.repo || g?.repo || UPDATE_REPO, from: 'build',
    source: g ? src : '', sourceBranch: g?.branch || '', sourceCommit: g?.commit || '', dirty: !!g?.dirty, dirtyFiles: g ? g.dirtyFiles : [],
  });
  if (packaged && stamp) return fromStamp();
  if (g) return { commit: g.commit, branch: g.branch, repo: g.repo || UPDATE_REPO, from: 'git', source: src, sourceBranch: g.branch, sourceCommit: g.commit, dirty: g.dirty, dirtyFiles: g.dirtyFiles };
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

// Is a branch ahead of this copy (main by default)? The app and the CLI no longer ask this: they follow releases.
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
  // The same files under another commit ID: a pull request merged with a merge commit (or squashed) puts main one
  // commit ahead of the branch this copy was built from, with nothing in it to get. That is up to date, not an update.
  if (sameFiles(head, cmp)) return { state: 'current', reason: 'same-files', local, remote, checkedAt: at };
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
  const r = { state, local, remote, checks, checkedAt: at };
  if (state === 'available' && local.source) r.incoming = await incomingFiles({ local, sha, cmp, base, request });
  return r;
}

// Same tree = same files. GitHub's compare names the base commit (this copy) with its tree; main's head has its own.
// When main is simply ahead, an empty file list says the same thing.
function sameFiles(head, cmp) {
  const a = head?.commit?.tree?.sha, b = cmp?.base_commit?.commit?.tree?.sha;
  if (a && b) return a === b;
  return cmp?.status === 'ahead' && Array.isArray(cmp.files) && cmp.files.length === 0;
}

// What a pull in the source folder would bring in. The source folder can be at another commit than the app that was
// built from it (pulled but not rebuilt yet). { pull: false } = it already has main: the update only rebuilds.
// files: null when unknown (GitHub lists at most 300 files, or the source commit was never pushed).
const listFiles = (c) => (Array.isArray(c?.files) && c.files.length < 300 ? c.files.flatMap((f) => [f.filename, f.previous_filename]).filter(Boolean) : null);
async function incomingFiles({ local, sha, cmp, base, request }) {
  const from = local.sourceCommit || (local.from === 'git' ? local.commit : '');
  if (!from) return { pull: true, files: null };
  if (from === sha) return { pull: false, files: [] };
  if (from === local.commit) return { pull: true, files: cmp?.status === 'ahead' ? listFiles(cmp) : null };
  try {
    const c = await request(`${base}/compare/${from}...${sha}`);
    if (c?.status === 'identical' || c?.status === 'behind' || !(Number(c?.ahead_by) > 0)) return { pull: false, files: [] };
    return { pull: true, files: c?.status === 'ahead' ? listFiles(c) : null };
  } catch { return { pull: true, files: null }; }
}

// update.bat puts the committed copy of these back before it pulls: its own `npm update` step rewrites them on every
// run, and npm writes them again right after the pull. They never stop an update.
export const REWRITTEN_BY_UPDATE = new Set(['package-lock.json']);

// Uncommitted changes that would stop the pull: only files the update itself changes (Git refuses to overwrite
// those). Changes to other files stay as they are. When it isn't known which files the update changes, every one counts.
export function dirtyConflicts(local, incoming = null) {
  if (!local) return [];
  const mine = Array.isArray(local.dirtyFiles) ? local.dirtyFiles.filter((f) => !REWRITTEN_BY_UPDATE.has(f)) : (local.dirty ? ['?'] : []);
  if (!mine.length || incoming?.pull === false) return [];
  if (!Array.isArray(incoming?.files)) return mine;
  return mine.filter((f) => incoming.files.includes(f));
}

// Can this copy update itself? From the source folder on main, with no uncommitted change in a file the update changes.
export function updateBlocker(local, incoming = null) {
  if (!local?.source) return 'no-source';
  const branch = local.sourceBranch ?? (local.from === 'git' ? local.branch : '');
  if (branch && branch !== UPDATE_BRANCH) return 'not-main';
  if (dirtyConflicts(local, incoming).length) return 'dirty';
  return '';
}

export function blockerText(code, local, incoming = null) {
  switch (code) {
    case 'no-source': return 'This copy has no source folder with Git next to it, so it can\'t update itself. Get the newest version from GitHub.';
    case 'not-main': return `The source folder is on the branch "${local?.sourceBranch || local?.branch}". Switch it to ${UPDATE_BRANCH} first (git switch ${UPDATE_BRANCH}).`;
    case 'dirty': {
      const files = dirtyConflicts(local, incoming).filter((f) => f !== '?');
      return `The source folder has changes that aren't committed${files.length ? ` in files this update changes (${files.slice(0, 6).join(', ')}${files.length > 6 ? ', …' : ''})` : ''}. Commit or stash them first.`;
    }
    default: return '';
  }
}

// The release an update goes to, for update.bat (which reads both as environment variables) and for the shell command
// on macOS and Linux. Git allows characters in a tag that a command line would run, so only a plain version-like name
// and a full commit ID are let through.
export function releaseTarget({ tag = '', commit = '' } = {}) {
  const t = String(tag || ''); const c = String(commit || '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(t) || /\.\.|\.lock$/.test(t)) throw new Error(`"${t.slice(0, 80)}" is not a release tag an update can use.`);
  if (!/^[0-9a-f]{40}$/i.test(c)) throw new Error('The release has no commit to update to.');
  return { tag: t, commit: c.toLowerCase() };
}
// macOS and Linux: the source folder goes to the release's commit, exactly the one whose checks were read (only
// forward: --ff-only refuses anything else), and the packages are installed.
export const releasePullCommand = (target) => { const { tag, commit } = releaseTarget(target); return `git fetch origin refs/tags/${tag} && git merge --ff-only ${commit} && npm install --no-fund --no-audit`; };
export const releaseEnv = (target) => { const { tag, commit } = releaseTarget(target); return { CH_UPDATE_TAG: tag, CH_UPDATE_COMMIT: commit }; };

// Start the update (Windows: update.bat pull relaunch, with the release in the environment). With statusFile and logFile the
// update window shows its steps (lib/updatewindow.js); without them update.bat runs in a console of its own. It
// closes the app, gets the release from GitHub, installs, rebuilds and opens the new app. On macOS and Linux it runs a
// detached helper script that waits for the app to quit, pulls, installs, runs package:mac|linux, logs to the data
// folder, and reopens the rebuilt app (or the old one on failure).
export function startUpdate(source, {
  relaunch = true,
  platform = process.platform,
  arch = process.arch,
  tag = '',
  commit = '',
  dataDir = '',
  pid = 0,
  appPath = '',
  distAppPath = '',
  startCmd = '',
  startArgs = [],
  waitTimeoutSec = 25,
  statusFile = '',
  logFile: windowLog = '',
  spawnImpl = spawn,
} = {}) {
  const target = releaseTarget({ tag, commit });
  if (platform === 'win32') {
    const bat = path.join(source, 'update.bat');
    if (!fs.existsSync(bat)) throw new Error('update.bat is missing from the source folder.');
    const args = ['pull', ...(relaunch ? ['relaunch'] : [])].join(' ');
    const env = { ...process.env, ...releaseEnv(target), ...(appPath ? { CH_APP_EXE: appPath } : {}) };
    if (statusFile) {
      // In a hidden console, through cmd's start /b: that makes it a grandchild, which outlives the app it closes.
      const run = path.join(path.dirname(statusFile), `${path.basename(statusFile, '.status')}.cmd`);
      fs.writeFileSync(run, `@echo off\r\ncd /d "%CH_UPDATE_SRC_DIR%"\r\n.\\update.bat ${args} >> "%CH_UPDATE_LOG%" 2>&1\r\n`, 'ascii');
      const child = spawnImpl('cmd.exe', ['/d', '/c', `start "Comedy Harness - Update" /b cmd /c .\\${path.basename(run)}`], {
        cwd: path.dirname(run), stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true,
        env: { ...env, CH_UPDATE_STATUS: statusFile, CH_UPDATE_LOG: windowLog, CH_UPDATE_SRC_DIR: source },
      });
      child.unref?.();
      return { started: true, window: true, relaunch: !!relaunch, restart: !relaunch, logFile: windowLog };
    }
    // .\update.bat works under NoDefaultCurrentDirectoryInExePath and avoids cmd.exe splitting & or % in source paths.
    const child = spawnImpl('cmd.exe', ['/d', '/c', `start "Comedy Harness - Update" cmd /c .\\update.bat ${args}`], {
      cwd: source, detached: true, stdio: 'ignore', windowsVerbatimArguments: true, env,
    });
    child.unref?.();
    return { started: true, window: true, relaunch: !!relaunch, restart: !relaunch };
  }
  const { scriptFile, logFile } = launchUnixSourceUpdate({
    platform, arch, sourceDir: source, dataDir, tag: target.tag, commit: target.commit,
    appPath, distAppPath, pid, relaunch, startCmd, startArgs, waitTimeoutSec, statusFile, logFile: windowLog, spawnImpl,
  });
  return {
    started: true,
    window: !!statusFile,
    relaunch: !!relaunch,
    restart: !relaunch,
    logFile,
    scriptFile,
  };
}

// ---------------------------------------------------------------- GitHub Releases updater (Step 39)
// Packaged installs without a local Git checkout update via GitHub Releases:
//   1. Find the latest non-draft, non-prerelease release whose commit has all CI checks green,
//      a matching asset for this platform/arch, and a SHA256SUMS manifest asset.
//   2. Return a download plan (nothing is downloaded automatically: the user must confirm).
//   3. On explicit confirmation, download SHA256SUMS + asset, verify SHA-256 (reject on mismatch),
//      then atomically swap into place.

export function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(filePath);
    s.on('data', (chunk) => h.update(chunk));
    s.on('error', reject);
    s.on('end', () => resolve(h.digest('hex')));
  });
}

export function normalizeSha256(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^sha256-/i.test(s)) {
    try {
      const b = Buffer.from(s.slice(7).trim(), 'base64');
      if (b.length === 32) return b.toString('hex');
    } catch { return ''; }
    return '';
  }
  const clean = s.replace(/^sha256:/i, '').trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(clean) ? clean : '';
}

export async function verifySha256(bufOrFile, expectedRaw) {
  const expected = normalizeSha256(expectedRaw);
  const actual = Buffer.isBuffer(bufOrFile) ? sha256Buffer(bufOrFile) : await sha256File(bufOrFile);
  if (!expected) return { ok: false, expected: String(expectedRaw || ''), actual, reason: 'invalid expected SHA-256 format' };
  const ok = crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'));
  return { ok, expected, actual };
}

// Parse standard `SHA256SUMS` / `SHA256SUMS.txt` lines: "<64-hex>  <filename>" or "<64-hex> *<filename>".
export function parseSha256Sums(text) {
  const map = {};
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line);
    if (!m) continue;
    const hash = m[1].toLowerCase();
    const name = m[2].trim().replace(/^\.[\\/]/, '').split(/[\\/]/).pop();
    if (name) map[name] = hash;
  }
  return map;
}

export function lookupSha256Sum(sums, assetName) {
  if (!sums || typeof sums !== 'object' || !assetName) return '';
  const base = path.basename(String(assetName));
  if (sums[base]) return sums[base];
  const low = base.toLowerCase();
  for (const [k, v] of Object.entries(sums)) {
    if (k.toLowerCase() === low) return v;
  }
  // GitHub Releases turns spaces in uploaded asset filenames into dots ("Comedy Harness-..." -> "Comedy.Harness-...").
  const dotted = low.replace(/\s+/g, '.');
  for (const [k, v] of Object.entries(sums)) {
    if (k.toLowerCase().replace(/\s+/g, '.') === dotted) return v;
  }
  return '';
}

export function findSumsAsset(assets = []) {
  const list = Array.isArray(assets) ? assets : [];
  return list.find((a) => /^(sha256sums(\.txt)?|checksums(\.txt)?)$/i.test(String(a?.name || '').trim())) || null;
}

export function pickPlatformAsset(assets = [], { platform = process.platform, arch = process.arch } = {}) {
  const list = (Array.isArray(assets) ? assets : []).filter((a) => {
    const n = String(a?.name || '').trim();
    return n && !/^(sha256sums|checksums)/i.test(n) && !/\.(sha256|sha512|sig|asc|minisig|blockmap)$/i.test(n);
  });
  const platPatterns = platform === 'win32'
    ? [/\b(win32|win64|windows|win)\b/i, /\.(zip|exe|msi)$/i]
    : platform === 'darwin'
      ? [/\b(darwin|macos|mac|osx)\b/i, /\.(zip|dmg|pkg)$/i]
      : [/\b(linux)\b/i, /\.(tar\.gz|tgz|appimage|deb|zip)$/i];
  const otherPlat = platform === 'win32'
    ? /\b(darwin|macos|mac|osx|linux)\b|\.(dmg|appimage|deb|rpm)$/i
    : platform === 'darwin'
      ? /\b(win32|win64|windows|linux)\b|\.(exe|msi|appimage|deb|rpm)$/i
      : /\b(win32|win64|windows|darwin|macos|mac|osx)\b|\.(exe|msi|dmg|pkg)$/i;
  const wantArch = arch === 'arm64' ? /\b(arm64|aarch64)\b/i : /\b(x64|x86_64|amd64)\b/i;
  const wrongArch = arch === 'arm64' ? /\b(x64|x86_64|amd64|ia32|x86)\b/i : /\b(arm64|aarch64|ia32)\b/i;

  const scored = [];
  for (const a of list) {
    const name = String(a.name || '');
    if (otherPlat.test(name)) continue;
    let score = 0;
    if (platPatterns[0].test(name)) score += 10;
    else if (platPatterns[1].test(name)) score += 3;
    else continue;
    if (wantArch.test(name)) score += 5;
    else if (/\buniversal\b/i.test(name)) score += 3;
    else if (wrongArch.test(name)) score -= 8;
    if (/\.zip$/i.test(name)) score += 3;
    else if (/\.(tar\.gz|tgz)$/i.test(name) && platform === 'linux') score += 2;
    if (score > 0) scored.push({ asset: a, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.asset || null;
}

// The commit a release is made of: what its tag points at (GitHub ignores the target once the tag exists), or its
// target when the tag can't be read.
async function resolveReleaseCommit(base, rel, request) {
  const tc = String(rel?.target_commitish || '').trim();
  if (rel?.tag_name) {
    try {
      const c = await request(`${base}/commits/${encodeURIComponent(rel.tag_name)}`);
      if (/^[0-9a-f]{40}$/i.test(c?.sha || '')) return c.sha.toLowerCase();
    } catch { /* fall back to target_commitish */ }
  }
  if (/^[0-9a-f]{40}$/i.test(tc)) return tc.toLowerCase();
  if (tc) {
    try {
      const c = await request(`${base}/commits/${encodeURIComponent(tc)}`);
      if (/^[0-9a-f]{40}$/i.test(c?.sha || '')) return c.sha.toLowerCase();
    } catch { /* unresolvable */ }
  }
  return '';
}

async function fetchChecksForCommit(base, sha, request) {
  const [runs, checkRuns, status] = await Promise.all([
    request(`${base}/actions/runs?head_sha=${sha}&per_page=50`).catch(() => null),
    request(`${base}/commits/${sha}/check-runs?per_page=100`),
    request(`${base}/commits/${sha}/status`).catch(() => null),
  ]);
  // GitHub also files runs under main's newest commit that say nothing about it: a comment on some issue that started
  // Claude, or a daily clean-up. One of those failing must not hide the release.
  const all = runs?.workflow_runs || [];
  const aside = new Set(all.filter((r) => NOT_ABOUT_THE_COMMIT.has(r.event)).map((r) => r.check_suite_id).filter(Boolean));
  return judgeChecks({ runs: all.filter((r) => !NOT_ABOUT_THE_COMMIT.has(r.event)), checkRuns: (checkRuns?.check_runs || []).filter((c) => !aside.has(c.check_suite?.id)), status });
}
const NOT_ABOUT_THE_COMMIT = new Set(['issue_comment', 'issues', 'pull_request_review', 'pull_request_review_comment', 'pull_request_target', 'schedule']);

// Published releases, the highest version first ("v1.0.5" of an older line can come out after "v2.0.0"); ones without
// a version number keep GitHub's order, after the rest. Drafts and prereleases are never offered.
const versionOf = (v) => { const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/i.exec(String(v || '').trim()); return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null; };
export function compareVersions(a, b) {
  const x = versionOf(a); const y = versionOf(b);
  if (!x || !y) return x ? 1 : y ? -1 : 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}
const publishedReleases = (list) => (Array.isArray(list) ? list : []).filter((r) => r && !r.draft && !r.prerelease)
  .map((r, i) => ({ r, i })).sort((a, b) => compareVersions(b.r.tag_name, a.r.tag_name) || a.i - b.i).map((x) => x.r);
const releaseInfo = (rel, sha) => {
  const tag = String(rel.tag_name || '').trim();
  return { commit: sha, tag, version: tag.replace(/^v/i, ''), message: String(rel.name || tag || '').slice(0, 200), date: rel.published_at || rel.created_at || '', url: rel.html_url || '' };
};

// Is there a newer release for a copy with its source folder next to it? Goes through the releases, newest first, to
// the first whose commit is green and ahead of this copy. A copy that already has a release's commits (built from
// main after it came out, for example) is up to date: an older release is never offered. Same answer shape as
// checkForUpdate, plus remote.tag and remote.version; remote.behind is how many changes the release brings.
export async function checkSourceRelease({ local, request } = {}) {
  const at = Date.now();
  if (!local?.commit) return { state: 'unknown', mode: 'source', reason: 'no-version', checkedAt: at };
  const base = `/repos/${local.repo || UPDATE_REPO}`;
  let releases;
  try { releases = publishedReleases(await request(`${base}/releases?per_page=10`)); }
  catch (e) { return { state: 'unknown', mode: 'source', reason: 'offline-or-no-access', error: String(e?.message || e), local, checkedAt: at }; }
  if (!releases.length) return { state: 'current', mode: 'source', reason: 'no-releases', local, checkedAt: at };
  let notReady = null; // a newer release whose checks failed or still run: why there is nothing to get yet
  for (const rel of releases) {
    const sha = await resolveReleaseCommit(base, rel, request);
    const remote = { ...releaseInfo(rel, sha), behind: 0 };
    const answer = (state, more = {}) => ({ state, mode: 'source', local, remote, ...more, checkedAt: at });
    if (!sha) { notReady ||= answer('unknown', { reason: 'release-commit-unknown' }); continue; }
    if (sha === local.commit.toLowerCase()) return notReady || answer('current');
    let cmp;
    try { cmp = await request(`${base}/compare/${local.commit}...${sha}`); }
    catch (e) { return notReady || answer('unknown', { reason: 'local-commit-unknown', error: String(e?.message || e) }); } // this copy's commit isn't on GitHub (never pushed)
    remote.behind = Number(cmp?.ahead_by) || 0;
    if (cmp?.status === 'identical' || cmp?.status === 'behind' || !remote.behind) return notReady || answer('current');
    // The same files under another commit ID (the pull request this copy was built from, merged): nothing to get.
    const last = Array.isArray(cmp?.commits) ? cmp.commits.at(-1) : null; // the release's own commit, with its tree
    if (sameFiles(last?.sha === sha ? last : null, cmp)) return notReady || answer('current', { reason: 'same-files' });
    if (cmp?.status === 'diverged') return notReady || answer('diverged');
    let checks;
    try { checks = await fetchChecksForCommit(base, sha, request); }
    catch (e) { notReady ||= answer('unknown', { reason: 'checks-unreadable', error: String(e?.message || e) }); continue; }
    if (checks.state !== 'green') { notReady ||= answer(checks.state, { checks }); continue; }
    const r = answer('available', { checks });
    if (local.source) r.incoming = await incomingFiles({ local, sha, cmp, base, request });
    return r;
  }
  return notReady || { state: 'current', mode: 'source', local, checkedAt: at };
}

// Does a release come after this copy? By its commits when GitHub knows this copy's; else by the version numbers.
async function releaseIsNewer({ base, local, sha, version, currentVersion, request }) {
  if (local?.commit && sha) {
    try {
      const c = await request(`${base}/compare/${local.commit}...${sha}`);
      if (c?.status === 'ahead') return !sameFiles(null, c);
      if (c?.status === 'identical' || c?.status === 'behind') return false;
    } catch { /* a commit GitHub doesn't have: the version numbers decide */ }
  }
  return !versionOf(currentVersion) || !versionOf(version) || compareVersions(version, currentVersion) > 0;
}

// Check GitHub Releases for a packaged install without a local Git checkout.
// Returns a plan (does NOT download any asset until downloadAndVerifyRelease is explicitly invoked).
export async function checkReleaseUpdate({
  local,
  request,
  platform = process.platform,
  arch = process.arch,
  currentVersion = '',
} = {}) {
  const at = Date.now();
  const repo = local?.repo || UPDATE_REPO;
  const base = `/repos/${repo}`;
  let releases;
  try {
    releases = await request(`${base}/releases?per_page=10`);
  } catch (e) {
    return { state: 'unknown', mode: 'release', reason: 'offline-or-no-access', error: String(e?.message || e), local, checkedAt: at };
  }
  const candidates = publishedReleases(releases);
  if (!candidates.length) {
    return { state: 'unknown', mode: 'release', reason: 'no-releases', local, checkedAt: at };
  }

  let newestNonGreen = null;
  for (let i = 0; i < candidates.length; i++) {
    const rel = candidates[i];
    const sha = await resolveReleaseCommit(base, rel, request);
    const remote = releaseInfo(rel, sha);
    const { tag, version: cleanTag } = remote;

    if ((sha && local?.commit && sha === local.commit.toLowerCase()) || !(await releaseIsNewer({ base, local, sha, version: cleanTag, currentVersion, request }))) {
      // Reached our installed release (or one older than this copy) without finding a newer green release above it.
      if (newestNonGreen) return newestNonGreen;
      return { state: 'current', mode: 'release', local, remote, checkedAt: at };
    }

    if (!sha) {
      if (!newestNonGreen) newestNonGreen = { state: 'unknown', mode: 'release', reason: 'release-commit-unknown', local, remote, checkedAt: at };
      continue;
    }

    let checks;
    try {
      checks = await fetchChecksForCommit(base, sha, request);
    } catch (e) {
      if (!newestNonGreen) newestNonGreen = { state: 'unknown', mode: 'release', reason: 'checks-unreadable', error: String(e?.message || e), local, remote, checkedAt: at };
      continue;
    }

    if (checks.state !== 'green') {
      if (!newestNonGreen) newestNonGreen = { state: checks.state, mode: 'release', local, remote, checks, checkedAt: at };
      continue;
    }

    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const asset = pickPlatformAsset(assets, { platform, arch });
    const sumsAsset = findSumsAsset(assets);
    if (!asset || !sumsAsset) {
      if (!newestNonGreen) {
        newestNonGreen = {
          state: 'unknown',
          mode: 'release',
          reason: !asset ? 'no-platform-asset' : 'no-checksums-asset',
          local,
          remote,
          checks,
          checkedAt: at,
        };
      }
      continue;
    }

    return {
      state: 'available',
      mode: 'release',
      local,
      remote,
      checks,
      plan: {
        tag,
        commit: sha,
        version: cleanTag,
        releaseUrl: rel.html_url || '',
        platform,
        arch,
        asset: {
          name: String(asset.name),
          size: Number(asset.size) || 0,
          url: String(asset.browser_download_url || asset.url || ''),
        },
        sumsAsset: {
          name: String(sumsAsset.name),
          size: Number(sumsAsset.size) || 0,
          url: String(sumsAsset.browser_download_url || sumsAsset.url || ''),
        },
        requiresConfirm: true,
      },
      checkedAt: at,
    };
  }

  return newestNonGreen || { state: 'unknown', mode: 'release', reason: 'no-green-release', local, checkedAt: at };
}

// Download SHA256SUMS + platform asset and verify SHA-256 before anything is swapped.
// Only called after explicit user confirmation. Rejects and deletes temp file on any checksum mismatch.
export async function downloadAndVerifyRelease({
  app = 'Comedy Harness',
  plan,
  destDir,
  fetchImpl = fetch,
  expectedSha256 = '',
  maxBytes = 1024 * 1024 * 1024,
} = {}) {
  if (!plan?.asset?.url || !plan?.asset?.name) throw new Error('Release update plan is missing the platform asset.');
  if (!plan?.sumsAsset?.url) throw new Error('Release update plan is missing the SHA256SUMS asset.');
  if (!destDir) throw new Error('destDir is required.');

  const sumsRes = await fetchImpl(plan.sumsAsset.url, { redirect: 'follow' });
  if (!sumsRes.ok) throw new Error(`The download failed: HTTP ${sumsRes.status} (${plan.sumsAsset.name})`);
  const sumsText = await sumsRes.text();
  const sums = parseSha256Sums(sumsText);
  const manifestHash = lookupSha256Sum(sums, plan.asset.name);
  if (!manifestHash) throw new Error(`${plan.sumsAsset.name} does not list a SHA-256 checksum for ${plan.asset.name}.`);
  if (expectedSha256) {
    const normExp = normalizeSha256(expectedSha256);
    if (!normExp || normExp !== manifestHash) throw new Error(`Expected checksum does not match ${plan.sumsAsset.name} for ${plan.asset.name}.`);
  }

  await fsp.mkdir(destDir, { recursive: true });
  const safeName = path.basename(plan.asset.name).replace(/[^A-Za-z0-9._-]/g, '_');
  const tmpFile = path.join(destDir, `.${safeName}.${crypto.randomBytes(6).toString('hex')}.part`);
  const finalFile = path.join(destDir, safeName);

  try {
    // On the download bar (lib/downloads.js) while it comes.
    const buf = await withDownload({ name: `${app} ${plan.version || plan.tag || ''}`.trim(), kind: 'update', from: plan.asset.url }, async (d) => {
      const assetRes = await fetchImpl(plan.asset.url, { redirect: 'follow' });
      if (!assetRes.ok) throw new Error(`The download failed: HTTP ${assetRes.status} (${plan.asset.name})`);
      return assetRes.body ? readBody(assetRes, d, { max: maxBytes }) : Buffer.from(await assetRes.arrayBuffer());
    });
    if (buf.length > maxBytes) throw new Error(`Release asset ${plan.asset.name} exceeds size limit (${maxBytes} bytes).`);
    await fsp.writeFile(tmpFile, buf);

    const check = await verifySha256(buf, manifestHash);
    if (!check.ok) {
      await fsp.rm(tmpFile, { force: true }).catch(() => {});
      throw new Error(`SHA-256 mismatch for ${plan.asset.name}: expected ${check.expected}, got ${check.actual}. Download rejected.`);
    }

    await fsp.rm(finalFile, { force: true }).catch(() => {});
    await fsp.rename(tmpFile, finalFile);
    return {
      verified: true,
      file: finalFile,
      sha256: check.actual,
      assetName: plan.asset.name,
      tag: plan.tag || '',
      size: buf.length,
    };
  } catch (e) {
    await fsp.rm(tmpFile, { force: true }).catch(() => {});
    throw e;
  }
}

// Atomically stage and swap a verified release archive into installDir (with backup & rollback on failure).
export async function swapReleaseAsset({ verifiedFile, installDir, backupDir = '', extractFn = null } = {}) {
  if (!verifiedFile || !fs.existsSync(verifiedFile)) throw new Error('Verified release file does not exist.');
  if (!installDir) throw new Error('installDir is required.');
  const absInstall = path.resolve(installDir);
  const parent = path.dirname(absInstall);
  const tag = crypto.randomBytes(4).toString('hex');
  const stageDir = path.join(parent, `.${path.basename(absInstall)}.new-${tag}`);
  const bakDir = backupDir ? path.resolve(backupDir) : path.join(parent, `.${path.basename(absInstall)}.old-${tag}`);

  if (/\.zip$/i.test(verifiedFile) || typeof extractFn === 'function') {
    await fsp.mkdir(stageDir, { recursive: true });
    try {
      if (typeof extractFn === 'function') {
        await extractFn(verifiedFile, stageDir);
      } else {
        const buf = await fsp.readFile(verifiedFile);
        await unzipToAsync(buf, stageDir);
      }
      const entries = await fsp.readdir(stageDir);
      if (!entries.length) throw new Error('Extracted release archive is empty.');
      // Unwrap single top-level directory inside the release zip if present
      let newRoot = stageDir;
      if (entries.length === 1 && (await fsp.stat(path.join(stageDir, entries[0]))).isDirectory()) {
        newRoot = path.join(stageDir, entries[0]);
      }
      const hadOld = fs.existsSync(absInstall);
      if (hadOld) {
        // Keep the installer's uninstaller when replacing an installed copy with a portable release zip.
        for (const keep of ['uninstall.cmd', 'uninstall.sh']) {
          const oldFile = path.join(absInstall, keep);
          const nextFile = path.join(newRoot, keep);
          if (fs.existsSync(oldFile) && !fs.existsSync(nextFile)) {
            await fsp.copyFile(oldFile, nextFile).catch(() => {});
          }
        }
        await fsp.rm(bakDir, { recursive: true, force: true }).catch(() => {});
        await fsp.rename(absInstall, bakDir);
      }
      try {
        await fsp.rename(newRoot, absInstall);
      } catch (swapErr) {
        if (hadOld && fs.existsSync(bakDir) && !fs.existsSync(absInstall)) {
          await fsp.rename(bakDir, absInstall).catch(() => {});
        }
        throw swapErr;
      }
      if (newRoot !== stageDir) await fsp.rm(stageDir, { recursive: true, force: true }).catch(() => {});
      return { swapped: true, installDir: absInstall, backupDir: hadOld ? bakDir : '' };
    } catch (e) {
      await fsp.rm(stageDir, { recursive: true, force: true }).catch(() => {});
      throw e;
    }
  }

  return { swapped: false, staged: true, file: verifiedFile, note: 'Verified release downloaded and staged; replace the installed package manually or relaunch.' };
}
