// Checks for the update check (2026-12-05): the Update button and the CLI's "Update Now" appear only when GitHub's
// main branch is ahead of this copy and every check on its newest commit finished green.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkForUpdate, judgeChecks, repoFromUrl, readStamp, updateBlocker, localVersion, dirtyConflicts, blockerText, checkSourceRelease, checkReleaseUpdate, compareVersions, releaseEnv, releasePullCommand, gitVersion, fetchReleaseTags } from '../../lib/selfupdate.js';

const LOCAL = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);

function fakeGitHub({ head = HEAD, compare = { status: 'ahead', ahead_by: 3 }, runs = [], checkRuns = [], status = { state: 'success', statuses: [] }, fail = {} } = {}) {
  const seen = [];
  const request = async (p) => {
    seen.push(p);
    for (const [k, v] of Object.entries(fail)) if (p.includes(k)) throw new Error(v);
    if (/\/commits\/main$/.test(p)) return { sha: head, html_url: 'https://github.com/x/y/commit/b', commit: { message: 'Newest\n\nbody', committer: { date: '2026-12-05T10:00:00Z' } } };
    if (p.includes('/compare/')) return compare;
    if (p.includes('/actions/runs')) return { workflow_runs: runs };
    if (p.includes('/check-runs')) return { check_runs: checkRuns };
    if (p.endsWith('/status')) return status;
    throw new Error(`unexpected ${p}`);
  };
  return { request, seen };
}

const done = (name, conclusion = 'success') => ({ name, status: 'completed', conclusion });
const local = { commit: LOCAL, repo: 'VROOM-YAY/comedy-harness', from: 'git', branch: 'main' };

test('available: main is ahead and every check passed', async () => {
  const { request, seen } = fakeGitHub({ runs: [done('Build setups')], checkRuns: [done('windows'), done('linux'), done('macos'), done('release', 'skipped')] });
  const r = await checkForUpdate({ local, request });
  assert.equal(r.state, 'available');
  assert.equal(r.remote.behind, 3);
  assert.equal(r.remote.message, 'Newest');
  assert.equal(r.checks.total, 5);
  assert.ok(seen[0].startsWith('/repos/VROOM-YAY/comedy-harness/commits/main'));
});

test('no button while a check is running, queued, or hasn\'t started', async () => {
  const running = await checkForUpdate({ local, request: fakeGitHub({ checkRuns: [done('windows'), { name: 'macos', status: 'in_progress', conclusion: null }] }).request });
  assert.equal(running.state, 'pending');
  assert.deepEqual(running.checks.waiting, ['macos']);
  const queuedRun = await checkForUpdate({ local, request: fakeGitHub({ runs: [{ name: 'Build setups', status: 'queued' }], checkRuns: [done('windows')] }).request });
  assert.equal(queuedRun.state, 'pending', 'a queued workflow run counts even before its jobs exist');
  const nothingYet = await checkForUpdate({ local, request: fakeGitHub({}).request });
  assert.equal(nothingYet.state, 'pending', 'no checks at all yet: wait');
  const statusPending = await checkForUpdate({ local, request: fakeGitHub({ checkRuns: [done('windows')], status: { state: 'pending', statuses: [{ context: 'ci/x', state: 'pending' }] } }).request });
  assert.equal(statusPending.state, 'pending');
});

test('no button when a check failed, was cancelled or timed out', async () => {
  for (const c of ['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure']) {
    const r = await checkForUpdate({ local, request: fakeGitHub({ checkRuns: [done('windows'), done('linux', c)] }).request });
    assert.equal(r.state, 'failed', c);
    assert.deepEqual(r.checks.failed, ['linux']);
  }
  const legacy = await checkForUpdate({ local, request: fakeGitHub({ checkRuns: [done('windows')], status: { state: 'failure', statuses: [{ context: 'ci/old', state: 'error' }] } }).request });
  assert.equal(legacy.state, 'failed');
});

test('current, diverged and unknown', async () => {
  assert.equal((await checkForUpdate({ local: { ...local, commit: HEAD }, request: fakeGitHub({}).request })).state, 'current');
  assert.equal((await checkForUpdate({ local, request: fakeGitHub({ compare: { status: 'behind', ahead_by: 0, behind_by: 2 } }).request })).state, 'current', 'this copy is ahead of main');
  assert.equal((await checkForUpdate({ local, request: fakeGitHub({ compare: { status: 'diverged', ahead_by: 2, behind_by: 1 } }).request })).state, 'diverged');
  const offline = await checkForUpdate({ local, request: fakeGitHub({ fail: { '/commits/main': 'fetch failed' } }).request });
  assert.equal(offline.state, 'unknown');
  assert.equal(offline.reason, 'offline-or-no-access');
  const unpushed = await checkForUpdate({ local, request: fakeGitHub({ fail: { '/compare/': 'Not found' } }).request });
  assert.equal(unpushed.reason, 'local-commit-unknown');
  assert.equal((await checkForUpdate({ local: null, request: fakeGitHub({}).request })).state, 'unknown');
});

test('judging checks directly', () => {
  assert.equal(judgeChecks({ checkRuns: [done('a'), done('b', 'neutral')] }).state, 'green');
  assert.equal(judgeChecks({}).state, 'pending');
  assert.equal(judgeChecks({ checkRuns: [done('a'), done('b', 'failure'), { name: 'c', status: 'queued' }] }).state, 'failed', 'a failure wins over waiting');
});

test('repo from a remote URL, the build stamp, and when this copy can update itself', async () => {
  assert.equal(repoFromUrl('https://github.com/VROOM-YAY/comedy-harness.git'), 'VROOM-YAY/comedy-harness');
  assert.equal(repoFromUrl('git@github.com:VROOM-YAY/comedy-harness.git'), 'VROOM-YAY/comedy-harness');
  assert.equal(repoFromUrl('https://gitlab.com/a/b'), '');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-selfupdate-'));
  try {
    fs.mkdirSync(path.join(tmp, 'build'));
    fs.writeFileSync(path.join(tmp, 'build', 'version.json'), JSON.stringify({ commit: LOCAL, branch: 'main', repo: 'VROOM-YAY/comedy-harness' }));
    assert.equal(readStamp(tmp).commit, LOCAL);
    const v = await localVersion({ root: tmp, packaged: true });
    assert.equal(v.from, 'build');
    assert.equal(v.commit, LOCAL);
    assert.equal(updateBlocker(v), 'no-source', 'no Git folder next to it');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  assert.equal(updateBlocker({ source: 'x', from: 'git', branch: 'feature', dirty: false }), 'not-main');
  assert.equal(updateBlocker({ source: 'x', from: 'git', branch: 'main', dirty: true }), 'dirty');
  assert.equal(updateBlocker({ source: 'x', from: 'git', branch: 'main', dirty: false }), '');
});

// 2026-12-07: the app was built from a branch, then the pull request was merged with a merge commit. main is one
// commit ahead with exactly the same files: that is up to date, not an update (the button showed and then refused).
test('same files under another commit is up to date', async () => {
  const tree = 't'.repeat(40);
  const merged = async (p) => {
    if (/\/commits\/main$/.test(p)) return { sha: HEAD, commit: { message: 'Merge pull request #17', tree: { sha: tree } } };
    if (p.includes('/compare/')) return { status: 'ahead', ahead_by: 1, base_commit: { sha: LOCAL, commit: { tree: { sha: tree } } }, files: [] };
    throw new Error(`asked for ${p}: checks aren't needed when nothing changed`);
  };
  const r = await checkForUpdate({ local, request: merged });
  assert.equal(r.state, 'current');
  assert.equal(r.reason, 'same-files');
  const squashed = async (p) => (/\/commits\/main$/.test(p) ? { sha: HEAD, commit: { tree: { sha: tree } } }
    : { status: 'diverged', ahead_by: 1, behind_by: 4, base_commit: { commit: { tree: { sha: tree } } }, files: [{ filename: 'a.js' }] });
  assert.equal((await checkForUpdate({ local, request: squashed })).state, 'current', 'a squash merge of the same branch');
  const noTree = await checkForUpdate({ local, request: fakeGitHub({ compare: { status: 'ahead', ahead_by: 1, files: [] } }).request });
  assert.equal(noTree.state, 'current', 'an empty file list says the same');
});

test('uncommitted changes stop the update only in files it changes', async () => {
  const src = { source: 'x', from: 'build', sourceBranch: 'main', sourceCommit: LOCAL, commit: LOCAL };
  const lock = { ...src, dirty: true, dirtyFiles: ['package-lock.json'] };
  assert.equal(updateBlocker(lock, { pull: true, files: ['package-lock.json', 'server.js'] }), '', 'update.bat puts package-lock.json back itself');
  assert.equal(updateBlocker(lock, null), '', 'even when the incoming files are unknown');
  const mine = { ...src, dirty: true, dirtyFiles: ['notes.txt', 'server.js'] };
  assert.equal(updateBlocker(mine, { pull: true, files: ['public/app.js'] }), '', 'Git keeps changes to files the pull doesn\'t touch');
  assert.equal(updateBlocker(mine, { pull: true, files: ['server.js'] }), 'dirty');
  assert.deepEqual(dirtyConflicts(mine, { pull: true, files: ['server.js'] }), ['server.js']);
  assert.match(blockerText('dirty', mine, { pull: true, files: ['server.js'] }), /\(server\.js\)/);
  assert.equal(updateBlocker(mine, { pull: true, files: null }), 'dirty', 'unknown incoming files: every change counts');
  assert.equal(updateBlocker(mine, { pull: false, files: [] }), '', 'nothing to pull: the update only rebuilds');
});

test('what a pull would bring in, when the folder is at another commit than the app', async () => {
  const SRC = 'c'.repeat(40);
  const ask = (srcCompare) => async (p) => {
    if (/\/commits\/main$/.test(p)) return { sha: HEAD, commit: { tree: { sha: '1'.repeat(40) } } };
    if (p.includes(`/compare/${LOCAL}...`)) return { status: 'ahead', ahead_by: 3, base_commit: { commit: { tree: { sha: '2'.repeat(40) } } }, files: [{ filename: 'a.js' }] };
    if (p.includes(`/compare/${SRC}...`)) return srcCompare;
    if (p.includes('/check-runs')) return { check_runs: [done('windows')] };
    return null;
  };
  const built = { commit: LOCAL, repo: 'VROOM-YAY/comedy-harness', from: 'build', source: 'x', sourceBranch: 'main', sourceCommit: SRC, dirty: true, dirtyFiles: ['b.js'] };
  const pulled = await checkForUpdate({ local: built, request: ask({ status: 'identical', ahead_by: 0 }) });
  assert.equal(pulled.state, 'available', 'the app is older than its folder');
  assert.deepEqual(pulled.incoming, { pull: false, files: [] }, 'the folder already has main: only a rebuild');
  const behind = await checkForUpdate({ local: built, request: ask({ status: 'ahead', ahead_by: 1, files: [{ filename: 'b.js' }, { filename: 'c.js', previous_filename: 'd.js' }] }) });
  assert.deepEqual(behind.incoming, { pull: true, files: ['b.js', 'c.js', 'd.js'] });
  assert.equal(updateBlocker(built, behind.incoming), 'dirty');
  const same = await checkForUpdate({ local: { ...built, sourceCommit: LOCAL }, request: ask(null) });
  assert.deepEqual(same.incoming, { pull: true, files: ['a.js'] }, 'folder at the built commit: the first comparison says it');
});

// ---------------------------------------------------------------- 2026-12-11: updates follow releases
// The button used to show for every change on main. Now only a published release that is newer than this copy counts.
const REL = 'd'.repeat(40);
function releaseHub({ releases, commits = {}, compares = {}, checks = {}, seen = [] } = {}) {
  return async (p) => {
    seen.push(p);
    if (p.includes('/releases')) return releases;
    const tag = /\/commits\/([^/?]+)$/.exec(p)?.[1];
    if (tag) { if (commits[tag]) return { sha: commits[tag] }; throw new Error('Not Found'); }
    const cmp = /\/compare\/(\w+)\.\.\.(\w+)$/.exec(p);
    if (cmp) { const c = compares[`${cmp[1][0]}${cmp[2][0]}`]; if (!c) throw new Error('Not Found'); return c; }
    if (p.includes('/check-runs')) return { check_runs: checks[/\/commits\/(\w+)\//.exec(p)[1][0]] || [done('windows')] };
    if (p.includes('/actions/runs')) return { workflow_runs: [] };
    return { state: 'success', statuses: [] };
  };
}
const rel = (tag, over = {}) => ({ tag_name: tag, name: `Comedy Harness ${tag}`, draft: false, prerelease: false, target_commitish: 'main', html_url: `https://github.com/x/y/releases/tag/${tag}`, assets: [], ...over });

test('a source copy follows releases: a newer green one is ready, main alone is never asked', async () => {
  const seen = [];
  const request = releaseHub({ seen, releases: [rel('v1.1.0')], commits: { 'v1.1.0': REL }, compares: { ad: { status: 'ahead', ahead_by: 12, files: [{ filename: 'a.js' }] } } });
  const r = await checkSourceRelease({ local: { ...local, source: 'x', sourceCommit: LOCAL }, request });
  assert.equal(r.state, 'available');
  assert.equal(r.mode, 'source');
  assert.equal(r.remote.tag, 'v1.1.0');
  assert.equal(r.remote.version, '1.1.0');
  assert.equal(r.remote.commit, REL);
  assert.equal(r.remote.behind, 12);
  assert.deepEqual(r.incoming, { pull: true, files: ['a.js'] });
  assert.ok(!seen.some((p) => /\/commits\/main$/.test(p)), 'the main branch is not looked at');
});

test('changes on main that no release has yet show nothing', async () => {
  // Built from main after v1.0.0 came out: the release is behind this copy, however far main has moved since.
  const request = releaseHub({ releases: [rel('v1.0.0')], commits: { 'v1.0.0': REL }, compares: { ad: { status: 'behind', ahead_by: 0, behind_by: 9 } } });
  const r = await checkSourceRelease({ local, request });
  assert.equal(r.state, 'current');
  assert.equal((await checkSourceRelease({ local: { ...local, commit: REL }, request })).state, 'current', 'exactly the release');
  assert.equal((await checkSourceRelease({ local, request: releaseHub({ releases: [] }) })).state, 'current', 'no release at all');
  const hidden = releaseHub({ releases: [rel('v2.0.0', { draft: true }), rel('v1.9.0-beta', { prerelease: true })], commits: {} });
  assert.equal((await checkSourceRelease({ local, request: hidden })).state, 'current', 'drafts and prereleases are not offered');
});

test('a release whose checks are red or running is not offered; an older green one in between is', async () => {
  const MID = 'e'.repeat(40);
  const base = { releases: [rel('v1.2.0'), rel('v1.1.0')], commits: { 'v1.2.0': REL, 'v1.1.0': MID }, compares: { ad: { status: 'ahead', ahead_by: 9, files: [{ filename: 'a' }] }, ae: { status: 'ahead', ahead_by: 4, files: [{ filename: 'b' }] } } };
  const red = await checkSourceRelease({ local, request: releaseHub({ ...base, checks: { d: [done('windows', 'failure')] } }) });
  assert.equal(red.state, 'available');
  assert.equal(red.remote.tag, 'v1.1.0');
  const onMid = await checkSourceRelease({ local: { ...local, commit: MID }, request: releaseHub({ ...base, compares: { ed: base.compares.ad }, checks: { d: [{ name: 'macos', status: 'in_progress', conclusion: null }] } }) });
  assert.equal(onMid.state, 'pending', 'only the unfinished one is newer than this copy');
  assert.equal(onMid.remote.tag, 'v1.2.0');
});

test('the highest version wins, whatever came out last; same files, diverged and unpushed copies are not updated', async () => {
  const OLD = 'e'.repeat(40);
  const request = releaseHub({ releases: [rel('v1.0.5'), rel('v2.0.0')], commits: { 'v1.0.5': OLD, 'v2.0.0': REL }, compares: { ad: { status: 'ahead', ahead_by: 30, files: [{ filename: 'a' }] }, ae: { status: 'ahead', ahead_by: 1, files: [{ filename: 'a' }] } } });
  assert.equal((await checkSourceRelease({ local, request })).remote.tag, 'v2.0.0');
  assert.equal(compareVersions('v1.10.0', 'v1.9.9'), 1);
  assert.equal(compareVersions('1.0', '1.0.0'), 0);
  const tree = 't'.repeat(40);
  const squashed = { status: 'diverged', ahead_by: 1, behind_by: 3, base_commit: { commit: { tree: { sha: tree } } }, commits: [{ sha: REL, commit: { tree: { sha: tree } } }], files: [{ filename: 'a' }] };
  assert.equal((await checkSourceRelease({ local, request: releaseHub({ releases: [rel('v1.1.0')], commits: { 'v1.1.0': REL }, compares: { ad: squashed } }) })).state, 'current', 'the pull request this copy was built from, squashed and released');
  assert.equal((await checkSourceRelease({ local, request: releaseHub({ releases: [rel('v1.1.0')], commits: { 'v1.1.0': REL }, compares: { ad: { status: 'diverged', ahead_by: 2, behind_by: 1 } } }) })).state, 'diverged');
  assert.equal((await checkSourceRelease({ local, request: releaseHub({ releases: [rel('v1.1.0')], commits: { 'v1.1.0': REL } }) })).reason, 'local-commit-unknown');
  assert.equal((await checkSourceRelease({ local, request: async () => { throw new Error('fetch failed'); } })).reason, 'offline-or-no-access');
});

test('a copy without its source folder is never offered a release older than itself', async () => {
  const assets = [{ name: 'Comedy.Harness-win32-x64.zip', size: 5, browser_download_url: 'https://x/z.zip' }, { name: 'SHA256SUMS', size: 5, browser_download_url: 'https://x/s' }];
  const ask = (compares, currentVersion = '') => checkReleaseUpdate({ local: { ...local, source: '' }, platform: 'win32', arch: 'x64', currentVersion, request: releaseHub({ releases: [rel('v1.0.0', { assets })], commits: { 'v1.0.0': REL }, compares }) });
  assert.equal((await ask({ ad: { status: 'behind', ahead_by: 0, behind_by: 9 } })).state, 'current', 'built from main after that release');
  assert.equal((await ask({ ad: { status: 'ahead', ahead_by: 2, files: [{ filename: 'a' }] } })).state, 'available');
  assert.equal((await ask({}, '1.0.0')).state, 'current', 'its commit is unknown to GitHub: the version number decides');
  assert.equal((await ask({}, '0.9.0')).state, 'available');
});

test('the release an update goes to is checked before any command line sees it', () => {
  assert.deepEqual(releaseEnv({ tag: 'v1.1.0', commit: REL }), { CH_UPDATE_TAG: 'v1.1.0', CH_UPDATE_COMMIT: REL });
  assert.equal(releasePullCommand({ tag: 'v1.1.0', commit: REL }), `git fetch origin refs/tags/v1.1.0 && git merge --ff-only ${REL} && npm install --no-fund --no-audit`);
  for (const tag of ['', 'v1&calc', 'v1 && rm -rf ~', '$(id)', '%PATH%', '--upload-pack=x', 'a..b', 'v1"']) assert.throws(() => releaseEnv({ tag, commit: REL }), /not a release tag/, tag);
  assert.throws(() => releaseEnv({ tag: 'v1.1.0', commit: 'main' }), /no commit/);
});

// update.bat's own "pull" part, run for real against a throwaway repository (only that part: the whole file closes the
// running app and rebuilds it). The folder has a space in its name, like the user's.
const hasGit = spawnSync('git', ['--version'], { windowsHide: true }).status === 0;
// 2026-12-20: the folder was pulled to 1.0.36 and built, and the app called itself 1.0.35: a pull doesn't bring the tags.
test('a build after "git pull origin main" says the release it is, not the one before', { skip: !hasGit && 'needs Git', timeout: 60000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy stamp '));
  const run = (cwd, ...args) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'protocol.file.allow=always', ...args], { cwd, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
  try {
    const hub = path.join(tmp, 'hub'); const copy = path.join(tmp, 'my copy'); const root = new URL('../../', import.meta.url);
    fs.mkdirSync(path.join(hub, 'scripts', 'release'), { recursive: true }); run(hub, 'init', '-b', 'main');
    for (const f of ['scripts/stamp-version.mjs', 'scripts/release/plan.mjs', 'package.json']) fs.copyFileSync(new URL(f, root), path.join(hub, f));
    fs.writeFileSync(path.join(hub, '.gitignore'), 'lib\nbuild\n');
    const release = (tag) => { fs.writeFileSync(path.join(hub, 'a.txt'), tag); run(hub, 'add', '.'); run(hub, 'commit', '-m', tag); run(hub, 'tag', tag); };
    release('v7.0.35'); run(tmp, 'clone', hub, copy);
    fs.symlinkSync(fileURLToPath(new URL('lib', root)), path.join(copy, 'lib'), 'junction');
    const env = { ...process.env }; for (const k of ['COMEDY_VERSION', 'CH_UPDATE_TAG', 'GITHUB_REF_NAME']) delete env[k];
    const build = (more = {}) => { const r = spawnSync(process.execPath, ['scripts/stamp-version.mjs'], { cwd: copy, encoding: 'utf8', windowsHide: true, env: { ...env, ...more } }); assert.equal(r.status, 0, r.stderr); return [JSON.parse(fs.readFileSync(path.join(copy, 'build', 'version.json'), 'utf8')), r.stdout]; };
    release('v7.0.36'); run(copy, 'pull', '--ff-only', 'origin', 'main');
    assert.equal(gitVersion(copy), '7.0.35', 'the pull alone leaves the newest tag out');
    assert.equal(build({ COMEDY_VERSION: '9.9.9' })[0].version, '9.9.9'); assert.equal(gitVersion(copy), '7.0.35', 'a release build is told its version and asks nobody');
    const [stamp, said] = build();
    assert.deepEqual([stamp.version, stamp.commit], ['7.0.36', run(hub, 'rev-parse', 'HEAD')]); assert.doesNotMatch(said, /newer release/);
    assert.equal(gitVersion(copy), '7.0.36', 'and so does a copy started from the folder');
    // A folder that was not pulled builds what it has, and says that there is more.
    release('v7.0.37'); const [old, note] = build(); assert.equal(old.version, '7.0.36'); assert.match(note, /GitHub has a newer release, 7\.0\.37\. .*git pull/);
    // Offline: the newest one it knows, and the build goes on. A shallow copy is left as it is.
    run(copy, 'remote', 'set-url', 'origin', path.join(tmp, 'nowhere')); assert.match(build()[1], /could not be fetched[\s\S]*7\.0\.36/); assert.equal(await fetchReleaseTags(copy), false);
    run(tmp, 'clone', '--depth', '1', '--no-tags', pathToFileURL(hub).href, 'shallow'); assert.equal(await fetchReleaseTags(path.join(tmp, 'shallow')), false); assert.equal(run(path.join(tmp, 'shallow'), 'tag'), '');
    assert.equal(await fetchReleaseTags(tmp), false, 'no checkout');
  } finally { fs.rmSync(path.join(tmp, 'my copy', 'lib'), { force: true }); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
});

// The copy the Start menu opens is not the one a build makes (dist/): after update.bat it was still the old version.
test('a build also goes to the installed copy, when there is one and it is older', { timeout: 60000 }, async () => {
  const { updateInstalled, builtStamp, builtApp, installedDir, report } = await import('../installer/installed.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy installed ')); const win = process.platform === 'win32'; const mac = process.platform === 'darwin';
  const asar = (stamp) => { // a packaged app's archive: the sizes, the list of files, their bytes
    const body = Buffer.from(JSON.stringify(stamp)); const list = Buffer.from(JSON.stringify({ files: { 'first.txt': { size: 3, offset: '0' }, build: { files: { 'version.json': { size: body.length, offset: '3' } } } } }));
    const pad = Buffer.alloc((4 - (list.length % 4)) % 4); const n = [4, 8 + list.length + pad.length, 4 + list.length + pad.length, list.length]; const head = Buffer.alloc(16); n.forEach((v, i) => head.writeUInt32LE(v, i * 4));
    return Buffer.concat([head, list, pad, Buffer.from('abc'), body]);
  };
  const app = (dir, version, commit = LOCAL, branch = 'main') => {
    fs.rmSync(dir, { recursive: true, force: true });
    const at = mac ? path.join(dir, 'Contents', 'Resources') : path.join(dir, 'resources'); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'app.asar'), asar({ version, commit, branch }));
    const program = mac ? path.join(dir, 'Contents', 'MacOS', 'Comedy Harness') : path.join(dir, win ? 'Comedy Harness.exe' : 'comedy-harness'); fs.mkdirSync(path.dirname(program), { recursive: true }); fs.writeFileSync(program, version, { mode: 0o755 });
    return dir;
  };
  // (no registry and no process list of this PC: a stand-in answers)
  const asked = []; let processes = ''; const run = async (file, args, o) => { asked.push([path.basename(file), ...args]); if (/ditto/.test(file)) { const { spawnQuiet } = await import('../../lib/setup/apps.js'); return spawnQuiet(file, args, o); } return { status: 0, stdout: file === 'ps' ? processes : '', stderr: '' }; };
  try {
    const name = mac ? 'Comedy Harness.app' : 'Comedy Harness'; const from = path.join(tmp, 'dist', name); const dir = path.join(tmp, 'Programs', name);
    const go = async () => { const r = await updateInstalled({ from, dir, run, key: 'HKCU\\Software\\ComedyHarnessCheck' }); return [r.done, r.why || '', builtStamp(dir)?.version, report(r)]; };
    app(from, '1.0.36', REL);
    assert.deepEqual((await updateInstalled({ from, dir: '', run })).why, 'none'); assert.equal(fs.existsSync(dir), false, 'nothing is installed where nothing was'); assert.equal(report({ why: 'none' }), '');
    app(dir, '1.0.35'); assert.deepEqual(await go(), [true, '', '1.0.36', `The installed copy in ${dir} is 1.0.36 now too.`]);
    assert.deepEqual(fs.readdirSync(path.dirname(dir)), [name], 'nothing left beside it'); assert.equal(builtStamp(from).version, '1.0.36', 'the build stays');
    if (win) assert.ok(asked.some((a) => a[0] === 'reg.exe' && a.includes('DisplayVersion') && a.includes('1.0.36')), 'Installed apps says it too');
    assert.equal((await go())[1], 'same'); app(dir, '1.0.37', HEAD); assert.deepEqual((await go()).slice(0, 3), [false, 'newer', '1.0.37'], 'never back to an older version');
    app(dir, '1.0.35'); app(from, '1.0.36', REL, 'my-branch'); assert.deepEqual((await go()).slice(0, 3), [false, 'not-main', '1.0.35']); app(from, '1.0.36', REL);
    if (!win) { processes = `  41 1 ${path.join(dir, 'x')} --type=gpu\n`; assert.deepEqual((await go()).slice(0, 3), [false, 'open', '1.0.35']); processes = ''; }
    if (!mac) { fs.writeFileSync(path.join(dir, 'my notes.txt'), 'mine'); assert.deepEqual((await go()).slice(0, 3), [false, 'shared', '1.0.35']); assert.equal(fs.readFileSync(path.join(dir, 'my notes.txt'), 'utf8'), 'mine'); fs.rmSync(path.join(dir, 'my notes.txt')); }
    if (!win && !mac) { fs.writeFileSync(path.join(dir, 'uninstall.sh'), '#!/bin/sh'); assert.equal((await go())[0], true); assert.ok(fs.existsSync(path.join(dir, 'uninstall.sh')), 'its uninstaller stays'); assert.ok(fs.statSync(path.join(dir, 'comedy-harness')).mode & 0o100, 'and it still starts'); }
    assert.equal(await installedDir({ platform: 'win32', run: async () => ({ status: 1, stdout: '' }) }), '', 'no entry in Installed apps: no installed copy');
    app(dir, '1.0.35'); if (win) assert.equal(await installedDir({ run: async () => ({ status: 0, stdout: `\r\n    InstallLocation    REG_SZ    ${dir}\r\n` }) }), dir);
    assert.match(builtApp('/src', 'linux'), /dist.Comedy Harness-linux-x64$/); assert.match(builtApp('/src', 'darwin', 'arm64'), /darwin-arm64.Comedy Harness\.app$/); assert.match(builtApp('/src', 'win32'), /win32-x64$/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
  const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  assert.match(read('update.bat'), /call npm run package\r?\nif errorlevel 1 goto :fail\r?\n[^\n]*\nif exist "scripts\\installer\\installed\.mjs" call node "scripts\\installer\\installed\.mjs"/, 'only after a build that worked');
  assert.match(read('lib/reopen.js'), /npm run "\$PKG_SCRIPT" \|\| fail[\s\S]{0,260}node scripts\/installer\/installed\.mjs/);
});
test('update.bat pull brings the folder to the release, not to the end of main', { skip: process.platform !== 'win32' || !hasGit ? 'needs Windows and Git' : false }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy update '));
  const run = (cwd, ...args) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
  try {
    const hub = path.join(tmp, 'hub'); const copy = path.join(tmp, 'my copy');
    fs.mkdirSync(hub); run(hub, 'init', '-b', 'main');
    const commit = (text) => { fs.writeFileSync(path.join(hub, 'a.txt'), text); fs.writeFileSync(path.join(hub, 'package-lock.json'), '{}'); run(hub, 'add', '.'); run(hub, 'commit', '-m', text); return run(hub, 'rev-parse', 'HEAD'); };
    commit('one'); run(tmp, 'clone', hub, copy);
    const released = commit('two'); run(hub, 'tag', 'v1.1.0'); const ahead = commit('three');
    const bat = fs.readFileSync(new URL('../../update.bat', import.meta.url), 'utf8');
    const part = /\r?\n(:pull\r?\n[\s\S]*?)\r?\n:fail/.exec(bat)[1];
    fs.writeFileSync(path.join(copy, '..', 'pull.bat'), `@echo off\r\nset "N=0"\r\nset "STEPS=5"\r\ncall :pull\r\nexit /b %errorlevel%\r\n${part}\r\n`);
    const pull = (env) => spawnSync('cmd.exe', ['/d', '/c', '..\\pull.bat'], { cwd: copy, encoding: 'utf8', windowsHide: true, env: { ...process.env, CH_UPDATE_TAG: '', CH_UPDATE_COMMIT: '', ...env } });
    const r = pull(releaseEnv({ tag: 'v1.1.0', commit: released }));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /release v1\.1\.0/);
    assert.equal(run(copy, 'rev-parse', 'HEAD'), released, 'the release');
    assert.equal(run(copy, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main', 'still on main');
    assert.equal(pull(releaseEnv({ tag: 'v1.1.0', commit: released })).status, 0, 'again: nothing to do, and that is fine');
    assert.notEqual(pull(releaseEnv({ tag: 'v9.9.9', commit: released })).status, 0, 'a tag that is not there');
    assert.equal(pull({}).status, 0);
    assert.equal(run(copy, 'rev-parse', 'HEAD'), ahead, 'typed by hand without a release, it still gets main');
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
});
