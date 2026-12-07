// Checks for the environments and integrations added for remote/WSL workspaces and GitHub work (2026-12-05):
// WSL URLs, paths and output decoding (lib/wsl.js); named environments, SSH config discovery, setup scripts
// (lib/environments.js); the newer Git branch/stash/merge helpers (lib/git.js); the GitHub REST+GraphQL client
// against a stubbed fetch (lib/github.js); the PR watcher's events (lib/prwatch.js); and launch configs plus a real
// managed preview server (lib/previewmcp.js). Run: node --test scripts/checks/env-github-preview.test.mjs
import test, { after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { assertSafeWslDistro, isWsl, parseWsl, toWslUrl, wslPath, wslInside, decodeWslOutput } from '../../lib/wsl.js';
import { ENV_TYPES, normalizeEnvironment, parseSshConfig, environmentProcessEnv, findEnvironmentForWorkspace, testEnvironment, runSetupScript } from '../../lib/environments.js';
import { branches, createBranch, switchBranch, deleteBranch, stashPush, stashList, stashPop, headSha, conflicts, mergeBase, abortMerge, isGitHubHttpsUrl, ghGitAuth } from '../../lib/git.js';
import { createGitHub, ghCredentialHelper, ghGitArgs, ghGitEnv, ghSetupGuide, formatGhSetupGuide } from '../../lib/github.js';
import { commandAdvice } from '../../lib/shellfix.js';
import { summarizeChecks, createPrWatcher } from '../../lib/prwatch.js';
import { loadLaunchConfig, saveLaunchConfig, detectLaunchConfigs, createPreviewManager } from '../../lib/previewmcp.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-envgh-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const mkdirp = (p) => { fs.mkdirSync(p, { recursive: true }); return p; };
const put = (file, text) => { mkdirp(path.dirname(file)); fs.writeFileSync(file, text); return file; };
const WIN = process.platform === 'win32';

function gitOut(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
function commitAll(cwd, message) {
  execFileSync('git', ['add', '-A'], { cwd, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', message], { cwd, stdio: 'ignore' });
}
function makeRepo(name) {
  const dir = mkdirp(path.join(tmp, name));
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  for (const [k, v] of [['user.email', 'test@example.com'], ['user.name', 'Test'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) {
    execFileSync('git', ['config', k, v], { cwd: dir, stdio: 'ignore' });
  }
  put(path.join(dir, 'README.md'), '# test\n');
  commitAll(dir, 'initial');
  return dir;
}
async function waitFor(fn, timeout = 8000, interval = 50) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error('timed out waiting for a condition');
}
function portClosed(port) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ port, host: '127.0.0.1' });
    const done = (closed) => { try { sock.destroy(); } catch { /* gone */ } resolve(closed); };
    sock.setTimeout(500);
    sock.once('connect', () => done(false));
    sock.once('error', () => done(true));
    sock.once('timeout', () => done(true));
  });
}

// ---- lib/wsl.js
test('wsl: safe distro names, URLs, Linux paths, containment and UTF-16 output', () => {
  assert.equal(assertSafeWslDistro(' Ubuntu '), 'Ubuntu');
  for (const good of ['Ubuntu-22.04', 'my_distro', 'Ubuntu 22.04', 'a'.repeat(64)]) assert.equal(assertSafeWslDistro(good), good);
  for (const bad of ['', '   ', 'bad/name', 'bad:name', 'semi;colon', 'bad\nname', 'x'.repeat(65)]) {
    assert.throws(() => assertSafeWslDistro(bad), /Invalid WSL distribution name/, JSON.stringify(bad));
  }

  assert.equal(isWsl('wsl://Ubuntu/home'), true);
  assert.equal(isWsl(' WSL://Ubuntu '), true);
  assert.equal(isWsl('ssh://host/path'), false);
  assert.equal(isWsl(''), false);

  assert.deepEqual(parseWsl('wsl://Ubuntu/home/me/proj'), { distro: 'Ubuntu', root: '/home/me/proj' });
  assert.deepEqual(parseWsl('wsl://Ubuntu'), { distro: 'Ubuntu', root: '/~' });
  assert.deepEqual(parseWsl('wsl://Ubuntu/'), { distro: 'Ubuntu', root: '/' });
  assert.deepEqual(parseWsl('wsl://Ubuntu%2022.04/~/code'), { distro: 'Ubuntu 22.04', root: '/~/code' });
  assert.equal(parseWsl('ssh://host/x'), null);
  assert.equal(parseWsl('wsl://bad;name/x'), null);
  assert.equal(parseWsl(''), null);

  assert.equal(toWslUrl('Ubuntu'), 'wsl://Ubuntu/~');
  assert.equal(toWslUrl('Ubuntu', '~'), 'wsl://Ubuntu/~');
  assert.equal(toWslUrl('Ubuntu', '/home/me'), 'wsl://Ubuntu/home/me');
  assert.equal(toWslUrl('Ubuntu', '~/proj'), 'wsl://Ubuntu/~/proj');
  assert.equal(toWslUrl('Ubuntu', 'proj/app'), 'wsl://Ubuntu/~/proj/app');
  assert.equal(toWslUrl('Ubuntu 22.04', '/x'), 'wsl://Ubuntu%2022.04/x');
  assert.equal(toWslUrl('Ubuntu', 'C:\\Users\\me'), 'wsl://Ubuntu/~/C:/Users/me');
  assert.throws(() => toWslUrl('bad/name', '/x'), /Invalid WSL distribution name/);
  assert.deepEqual(parseWsl(toWslUrl('Ubuntu 22.04', '~/proj')), { distro: 'Ubuntu 22.04', root: '/~/proj' });

  const r = { distro: 'Ubuntu', root: '/home/me/proj' };
  assert.equal(wslPath(r, 'src/a.js'), '/home/me/proj/src/a.js');
  assert.equal(wslPath(r, './src/../lib'), '/home/me/proj/lib');
  assert.equal(wslPath(r, '/etc/hosts'), '/etc/hosts');
  assert.equal(wslPath(r, '~'), '~');
  assert.equal(wslPath(r, '~/notes'), '~/notes');
  assert.equal(wslPath(r, 'C:\\Users\\me'), '/home/me/proj/C:/Users/me');
  assert.equal(wslPath(r, ''), '/home/me/proj');
  assert.equal(wslPath({ distro: 'U', root: '/~' }, '.'), '~');

  assert.equal(wslInside(r, '/home/me/proj'), true);
  assert.equal(wslInside(r, '/home/me/proj/src/a'), true);
  assert.equal(wslInside(r, '/home/me/proj-other'), false);
  assert.equal(wslInside(r, '/home/me'), false);
  assert.equal(wslInside(r, 'src/a'), true);
  assert.equal(wslInside(r, '../etc'), false);
  assert.equal(wslInside(r, 'src/../../etc'), false);
  assert.equal(wslInside(r, '~/x'), false);
  assert.equal(wslInside(r, ''), false);

  assert.equal(decodeWslOutput(Buffer.from('hello', 'utf8')), 'hello');
  assert.equal(decodeWslOutput(Buffer.alloc(0)), '');
  assert.equal(decodeWslOutput(Buffer.from('\uFEFFhi', 'utf8')), 'hi');
  assert.equal(decodeWslOutput(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('hi', 'utf16le')])), 'hi');
  assert.equal(decodeWslOutput(Buffer.from('hello', 'utf16le')), 'hello');
});

// ---- lib/environments.js: normalizeEnvironment
test('environments: all six types normalize, SSH/WSL/Docker workspaces are synthesized, env var keys are safe', () => {
  assert.deepEqual(ENV_TYPES, ['local', 'worktree', 'ssh', 'wsl', 'docker', 'devcontainer']);

  const local = normalizeEnvironment({ type: 'local', workspace: ' C:\\proj ', name: ' Local ', envVars: { GOOD: 'yes', '1BAD': 'no', 'has space': 'no', 'A-B': 'no' } });
  assert.equal(local.type, 'local');
  assert.equal(local.name, 'Local');
  assert.equal(local.workspace, 'C:\\proj');
  assert.equal(local.branchPrefix, 'comedy/');
  assert.deepEqual(local.envVars, { GOOD: 'yes' });
  assert.equal('ssh' in local, false);
  assert.equal('wsl' in local, false);
  assert.equal(local.internetPolicy, 'inherit');
  assert.equal(local.defaultPermission, 'inherit');
  assert.equal(local.archived, false);
  assert.ok(local.created > 0 && local.updated >= local.created);

  const wt = normalizeEnvironment({ type: 'worktree', workspace: '/repo', branchPrefix: 'wt/' });
  assert.equal(wt.type, 'worktree');
  assert.equal(wt.branchPrefix, 'wt/');

  const ssh = normalizeEnvironment({ type: 'ssh', name: 'Prod', ssh: { host: 'example.com', user: 'me', port: 2222, remotePath: 'srv/app', identityFile: '~/.ssh/id' } });
  assert.equal(ssh.workspace, 'ssh://me@example.com:2222/srv/app');
  assert.deepEqual(ssh.ssh, { host: 'example.com', user: 'me', port: 2222, identityFile: '~/.ssh/id', remotePath: 'srv/app' });
  assert.equal(normalizeEnvironment({ type: 'ssh', ssh: { host: 'h' } }).workspace, 'ssh://h/~');
  assert.equal(normalizeEnvironment({ type: 'ssh', ssh: { host: 'h', port: 70000 } }).ssh.port, 65535);
  assert.equal(normalizeEnvironment({ type: 'ssh', ssh: { host: 'h', port: 'abc' } }).ssh.port, 22);

  const wsl = normalizeEnvironment({ type: 'wsl', wsl: { distro: 'Ubuntu 22.04', remotePath: '~/code' } });
  assert.equal(wsl.workspace, 'wsl://Ubuntu%2022.04/~/code');
  assert.deepEqual(wsl.wsl, { distro: 'Ubuntu 22.04', remotePath: '~/code' });

  const vars = normalizeEnvironment({ type: 'local', envVars: { LONG: 'x'.repeat(2500), NUM: 42, NIL: null } });
  assert.equal(vars.envVars.LONG.length, 2000);
  assert.equal(vars.envVars.NUM, '42');
  assert.equal(vars.envVars.NIL, '');

  assert.equal(normalizeEnvironment({ type: 'local', branchPrefix: 'bad prefix!!' }).branchPrefix, 'badprefix');
  assert.equal(normalizeEnvironment({ type: 'local', branchPrefix: '' }).branchPrefix, 'comedy/');
  assert.equal(normalizeEnvironment({ type: 'local', id: 'env-abc_123' }).id, 'env-abc_123');
  assert.match(normalizeEnvironment({ type: 'local', id: '!!!' }).id, /^env-/);
  assert.equal(normalizeEnvironment({ type: 'local', internetPolicy: 'all', defaultPermission: 'auto' }).internetPolicy, 'all');
  assert.equal(normalizeEnvironment({ type: 'local', internetPolicy: 'bogus', defaultPermission: 'bogus' }).internetPolicy, 'inherit');
  assert.equal(normalizeEnvironment({ type: 'local', internetPolicy: 'bogus', defaultPermission: 'bogus' }).defaultPermission, 'inherit');

  const first = normalizeEnvironment({ type: 'local', id: 'env-keep', name: 'Old', workspace: '/w', envVars: { A: '1' }, setupScript: 'x', created: 111 });
  const next = normalizeEnvironment({ name: 'New', envVars: { A: '2', B: '3' } }, first);
  assert.equal(next.id, 'env-keep');
  assert.equal(next.type, 'local');
  assert.equal(next.workspace, '/w');
  assert.equal(next.name, 'New');
  assert.deepEqual(next.envVars, { A: '2', B: '3' });
  assert.equal(next.setupScript, 'x');
  assert.equal(next.created, first.created);
  assert.ok(next.updated >= first.created);
  assert.equal(normalizeEnvironment({}, { ...first, archived: true }).archived, true);
  assert.equal(normalizeEnvironment({ archived: false }, { ...first, archived: true }).archived, false);
  assert.equal(normalizeEnvironment({ type: 'nope' }, { type: 'ssh', ssh: { host: 'h' } }).type, 'ssh');
});

// ---- lib/environments.js: parseSshConfig
test('environments: ~/.ssh/config follows Include, skips wildcards, and keeps the first alias', () => {
  const home = mkdirp(path.join(tmp, 'home-ssh'));
  put(path.join(home, '.ssh', 'config'), [
    'Host alpha',
    '  HostName alpha.example.com',
    '  User alice',
    '  Port 2222',
    '  IdentityFile ~/.ssh/id_alpha',
    '',
    'Host beta gamma',
    '  HostName beta.example.com',
    '',
    'Host *.wild',
    '  User nobody',
    '',
    'Host good *.also !bad',
    '  User gooduser',
    '',
    'Match host ignored',
    '  User leaked',
    '',
    'Include config.d/*',
    '',
    'Host alpha',
    '  User second',
    '',
  ].join('\n'));
  put(path.join(home, '.ssh', 'config.d', 'extra.conf'), 'Host delta\n  HostName delta.example.com\n  User dave\n');
  const hosts = parseSshConfig(home);
  assert.deepEqual(hosts.map((h) => h.alias), ['alpha', 'beta', 'gamma', 'good', 'delta']);
  assert.deepEqual(hosts[0], { alias: 'alpha', hostName: 'alpha.example.com', user: 'alice', port: 2222, identityFile: '~/.ssh/id_alpha' });
  assert.equal(hosts[1].hostName, 'beta.example.com');
  assert.equal(hosts[2].hostName, 'beta.example.com');
  assert.equal(hosts[3].user, 'gooduser');
  assert.equal(hosts[4].user, 'dave');
  assert.deepEqual(parseSshConfig(path.join(tmp, 'no-ssh-home')), []);
});

// ---- lib/environments.js: process env, workspace lookup, reachability and setup scripts
test('environments: env vars injected only outside sandbox, and workspace lookup by id or path', () => {
  const env = { envVars: { FOO: 'bar', 'BAD KEY': 'x', NIL: null } };
  assert.deepEqual(environmentProcessEnv(env, { baseEnv: { KEEP: '1' } }), { KEEP: '1', FOO: 'bar', NIL: '' });
  assert.deepEqual(environmentProcessEnv(env, { sandbox: true, baseEnv: { KEEP: '1' } }), { KEEP: '1' });
  assert.deepEqual(environmentProcessEnv(null, { baseEnv: {} }), {});
  assert.deepEqual(environmentProcessEnv({ envVars: { A: 1 } }, { baseEnv: {} }), { A: '1' });

  const envs = [
    { id: 'a', workspace: 'C:\\Proj\\', archived: false },
    { id: 'b', workspace: '/other', archived: false },
    { id: 'c', workspace: '/arch', archived: true },
  ];
  assert.equal(findEnvironmentForWorkspace(envs, 'c:\\proj').id, 'a');
  assert.equal(findEnvironmentForWorkspace(envs, '', 'b').id, 'b');
  assert.equal(findEnvironmentForWorkspace(envs, '/other/').id, 'b');
  assert.equal(findEnvironmentForWorkspace(envs, '/arch'), null);
  assert.equal(findEnvironmentForWorkspace(envs, '', 'c'), null);
  assert.equal(findEnvironmentForWorkspace([], ''), null);
});

test('environments: testEnvironment on folders and repos, setup scripts run with env vars', { timeout: 60000 }, async () => {
  const folder = mkdirp(path.join(tmp, 'env-folder'));
  assert.deepEqual(await testEnvironment({ type: 'local', workspace: folder }), { ok: true, message: `Folder ready: ${folder}` });
  assert.deepEqual(await testEnvironment({ type: 'local', workspace: path.join(tmp, 'env-missing') }), { ok: false, message: `Folder does not exist: ${path.join(tmp, 'env-missing')}` });
  const file = put(path.join(tmp, 'env-file.txt'), 'x');
  assert.deepEqual(await testEnvironment({ type: 'local', workspace: file }), { ok: false, message: `Not a folder: ${file}` });
  assert.deepEqual(await testEnvironment({ type: 'worktree', workspace: folder }), { ok: false, message: 'Worktree environments require a Git repository.' });

  const repo = makeRepo('env-repo');
  const ready = await testEnvironment({ type: 'worktree', workspace: repo });
  assert.equal(ready.ok, true);
  assert.equal(ready.repoRoot, path.resolve(repo));
  assert.match(ready.message, new RegExp(`^Ready \\(${path.basename(repo).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} @ [0-9a-f]+\\)$`));

  const empty = mkdirp(path.join(tmp, 'env-empty-repo'));
  execFileSync('git', ['init', '-b', 'main'], { cwd: empty, stdio: 'ignore' });
  assert.deepEqual(await testEnvironment({ type: 'worktree', workspace: empty }), { ok: false, message: 'Git repository has no commits yet.' });

  const setupDir = mkdirp(path.join(tmp, 'env-setup'));
  const script = WIN
    ? 'Write-Output "setup-ok"; Write-Output "VAR=$env:COMEDY_SETUP_VAR"'
    : 'echo setup-ok; echo "VAR=$COMEDY_SETUP_VAR"';
  const ran = await runSetupScript({ type: 'local', setupScript: script, envVars: { COMEDY_SETUP_VAR: 'hello' } }, setupDir);
  assert.equal(ran.ran, true);
  assert.equal(ran.code, 0);
  assert.match(ran.output, /setup-ok/);
  assert.match(ran.output, /VAR=hello/);

  const failed = await runSetupScript({ setupScript: 'exit 3' }, setupDir);
  assert.equal(failed.ran, true);
  assert.equal(failed.code, 3);

  const quiet = await runSetupScript({ setupScript: WIN ? '# nothing' : 'true' }, setupDir);
  assert.equal(quiet.ran, true);
  assert.equal(quiet.code, 0);
  assert.equal(quiet.output, '(no output)');

  assert.deepEqual(await runSetupScript({}, mkdirp(path.join(tmp, 'env-no-setup'))), { ran: false, code: 0, output: 'No setup script configured.' });

  const fileDir = mkdirp(path.join(tmp, 'env-setup-file'));
  if (WIN) put(path.join(fileDir, '.comedy', 'setup.ps1'), 'Write-Output "file-setup-ok"\n');
  else put(path.join(fileDir, '.comedy', 'setup.sh'), 'echo file-setup-ok\n');
  const fromFile = await runSetupScript({}, fileDir);
  assert.equal(fromFile.ran, true);
  assert.equal(fromFile.code, 0);
  assert.match(fromFile.output, /file-setup-ok/);
});

// ---- lib/git.js: the newer branch, stash and merge helpers on real repositories
test('git: branches, switching, creating and deleting, with a remote origin', { timeout: 60000 }, async () => {
  const cwd = makeRepo('git-branches');
  const bare = path.join(tmp, 'git-branches-origin.git');
  execFileSync('git', ['init', '--bare', bare], { stdio: 'ignore' });
  gitOut(cwd, ['remote', 'add', 'origin', bare]);
  gitOut(cwd, ['push', '-u', 'origin', 'main']);
  gitOut(cwd, ['remote', 'set-head', 'origin', 'main']);

  const first = await headSha(cwd);
  assert.match(first, /^[0-9a-f]{40}$/);
  let b = await branches(cwd);
  assert.equal(b.current, 'main');
  assert.equal(b.defaultBranch, 'main');
  // branches() also lists the bare remote name when origin/HEAD is a symref (reported separately).
  assert.ok(b.remote.includes('main'));
  assert.equal(b.local.length, 1);
  assert.equal(b.local[0].name, 'main');
  assert.equal(b.local[0].current, true);
  assert.equal(b.local[0].upstream, 'origin/main');
  assert.ok(b.local[0].when);

  assert.equal(await createBranch(cwd, 'feature/one'), 'feature/one');
  assert.equal((await branches(cwd)).current, 'feature/one');
  put(path.join(cwd, 'one.txt'), 'one\n');
  commitAll(cwd, 'one');
  assert.notEqual(await headSha(cwd), first);
  assert.equal(await switchBranch(cwd, 'main'), 'main');
  assert.equal((await branches(cwd)).current, 'main');
  assert.equal(await deleteBranch(cwd, 'feature/one', { force: true }), 'feature/one');
  assert.ok(!(await branches(cwd)).local.some((x) => x.name === 'feature/one'));

  await assert.rejects(() => deleteBranch(cwd, 'feature/one'), /branch delete/);
  await assert.rejects(() => createBranch(cwd, 'bad name'), /Invalid branch name/);
  await assert.rejects(() => switchBranch(cwd, '-bad'), /Invalid branch name/);
  await assert.rejects(() => deleteBranch(cwd, 'ok', { force: true }), /branch delete/);
});

test('git: a merged branch deletes without force, and a branch can start from a base', { timeout: 60000 }, async () => {
  const cwd = makeRepo('git-merge-delete');
  await createBranch(cwd, 'topic', 'main');
  put(path.join(cwd, 'topic.txt'), 'topic\n');
  commitAll(cwd, 'topic');
  await switchBranch(cwd, 'main');
  gitOut(cwd, ['merge', '--ff-only', 'topic']);
  assert.equal(await deleteBranch(cwd, 'topic'), 'topic');
  assert.ok(!(await branches(cwd)).local.some((x) => x.name === 'topic'));
});

test('git: stash push/list/pop covers tracked and untracked changes', { timeout: 60000 }, async () => {
  const cwd = makeRepo('git-stash');
  put(path.join(cwd, 'README.md'), 'changed\n');
  const saved = await stashPush(cwd, { message: 'wip stash' });
  assert.match(saved, /wip stash/);
  assert.equal(fs.readFileSync(path.join(cwd, 'README.md'), 'utf8'), '# test\n');

  const list = await stashList(cwd);
  assert.equal(list.length, 1);
  assert.equal(list[0].index, 0);
  // ref uses %gd with --date=relative, so it reads "stash@{1 second ago}" (reported separately).
  assert.match(list[0].ref, /^stash@\{/);
  assert.match(list[0].message, /wip stash/);
  assert.ok(list[0].when);

  const popped = await stashPop(cwd);
  assert.ok(popped.length > 0);
  assert.equal(fs.readFileSync(path.join(cwd, 'README.md'), 'utf8'), 'changed\n');
  assert.deepEqual(await stashList(cwd), []);

  put(path.join(cwd, 'new.txt'), 'new\n');
  const savedUntracked = await stashPush(cwd, { includeUntracked: true, message: 'untracked work' });
  assert.match(savedUntracked, /untracked work/);
  assert.equal(fs.existsSync(path.join(cwd, 'new.txt')), false);
  assert.equal((await stashList(cwd)).length, 1);
  await stashPop(cwd);
  assert.equal(fs.readFileSync(path.join(cwd, 'new.txt'), 'utf8'), 'new\n');
  assert.deepEqual(await stashList(cwd), []);
});

test('git: conflicts and mergeBase report a conflict, abort cleanly, then merge a clean branch', { timeout: 90000 }, async () => {
  const cwd = makeRepo('git-merge');
  put(path.join(cwd, 'shared.txt'), 'base\n');
  commitAll(cwd, 'base');

  await createBranch(cwd, 'left', 'main');
  put(path.join(cwd, 'shared.txt'), 'left\n');
  commitAll(cwd, 'left');

  await switchBranch(cwd, 'main');
  await createBranch(cwd, 'right', 'main');
  put(path.join(cwd, 'shared.txt'), 'right\n');
  commitAll(cwd, 'right');

  await switchBranch(cwd, 'left');
  const conflicted = await mergeBase(cwd, 'right');
  assert.equal(conflicted.ok, false);
  assert.deepEqual(conflicted.conflicts, ['shared.txt']);
  assert.match(conflicted.message, /Merge conflicts in 1 file/);
  assert.deepEqual(await conflicts(cwd), ['shared.txt']);
  assert.equal(await abortMerge(cwd), true);
  assert.deepEqual(await conflicts(cwd), []);
  assert.equal(fs.readFileSync(path.join(cwd, 'shared.txt'), 'utf8'), 'left\n');

  await createBranch(cwd, 'clean', 'left');
  put(path.join(cwd, 'clean.txt'), 'clean\n');
  commitAll(cwd, 'clean');
  await switchBranch(cwd, 'left');
  const merged = await mergeBase(cwd, 'clean');
  assert.equal(merged.ok, true);
  assert.deepEqual(merged.conflicts, []);
  assert.match(merged.message, /Fast-forward|Merged|Already|Updating/);
  assert.equal(fs.readFileSync(path.join(cwd, 'clean.txt'), 'utf8'), 'clean\n');

  await switchBranch(cwd, 'main');
  const same = await mergeBase(cwd);
  assert.equal(same.ok, true);
  assert.deepEqual(same.conflicts, []);
  await assert.rejects(() => mergeBase(cwd, 'bad name'), /Invalid branch name/);
});

// ---- lib/github.js: a fetch stub records requests and answers from routes
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}
function textResponse(status, text) {
  return new Response(text, { status, headers: { 'content-type': 'text/plain' } });
}
function mockGitHub(routes) {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const u = new URL(String(input));
    const method = String(init.method || 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    const call = { method, path: u.pathname, search: u.search, query: Object.fromEntries(u.searchParams), body, headers: init.headers || {} };
    calls.push(call);
    const route = routes.find((r) => r.method === method && (r.path instanceof RegExp ? r.path.test(u.pathname) : r.path === u.pathname));
    if (!route) return jsonResponse(404, { message: `no mock for ${method} ${u.pathname}` });
    const reply = await route.reply(call, u);
    return reply instanceof Response ? reply : jsonResponse(200, reply);
  };
  return calls;
}
const rp = { owner: 'o', repo: 'r' };
const prFixture = (over = {}) => ({
  number: 3, title: 'Watch me', state: 'open', draft: false, head: 'feat', base: 'main', headSha: 'sha1',
  url: 'https://x/3', mergeable: true, mergeableState: 'clean', autoMerge: { enabled: false },
  checks: [], reviewComments: [], reviewThreads: [], ...over,
});

test('github: list open/closed/all, review_requested search and forBranch with checks', async () => {
  const openPr = { number: 1, title: 'Open PR', user: { login: 'ann' }, draft: true, state: 'open', head: { ref: 'feat', sha: 'aaa' }, base: { ref: 'main' }, updated_at: '2026-01-01', html_url: 'https://x/1', labels: [{ name: 'bug' }] };
  const closedPr = { number: 2, title: 'Merged PR', user: { login: 'bob' }, draft: false, state: 'closed', merged_at: '2026-01-02', head: { ref: 'old' }, base: { ref: 'main' }, updated_at: '2026-01-03', html_url: 'https://x/2', labels: [] };
  const calls = mockGitHub([
    { method: 'GET', path: '/repos/o/r/pulls', reply: (c) => (c.query.state === 'closed' ? [closedPr] : [openPr]) },
    { method: 'GET', path: '/search/issues', reply: () => ({ items: [{ number: 7, title: 'Review', user: { login: 'rev' }, draft: false, pull_request: { merged_at: null }, state: 'open', updated_at: 't7', html_url: 'u7', labels: [{ name: 'x' }] }] }) },
  ]);
  const gh = createGitHub(async () => 'tok');

  const open = await gh.list(rp);
  assert.deepEqual(open[0], { number: 1, title: 'Open PR', author: 'ann', draft: true, state: 'open', head: 'feat', headSha: 'aaa', base: 'main', updated: '2026-01-01', url: 'https://x/1', labels: ['bug'] });
  assert.equal(calls[0].query.state, 'open');
  assert.equal(calls[0].query.per_page, '30');
  assert.equal(calls[0].headers.authorization, 'Bearer tok');

  const closed = await gh.list(rp, 'closed');
  assert.equal(closed[0].state, 'merged');
  assert.equal(closed[0].headSha, '');
  assert.equal(calls.at(-1).query.state, 'closed');

  await gh.list(rp, 'all');
  assert.equal(calls.at(-1).query.state, 'all');

  const review = await gh.list(rp, 'open', { filter: 'review_requested' });
  assert.equal(review[0].number, 7);
  assert.equal(review[0].head, '');
  assert.equal(review[0].base, '');
  assert.equal(review[0].labels[0], 'x');
  assert.match(calls.at(-1).query.q, /repo:o\/r/);
  assert.match(calls.at(-1).query.q, /is:pr/);
  assert.match(calls.at(-1).query.q, /is:open/);
  assert.match(calls.at(-1).query.q, /review-requested:@me/);

  await gh.list(rp, 'closed', { filter: 'mine', q: 'fix crash' });
  assert.match(calls.at(-1).query.q, /author:@me/);
  assert.match(calls.at(-1).query.q, /is:closed/);
  assert.match(calls.at(-1).query.q, /fix crash/);
});

test('github: forBranch finds an open PR, falls back by sha, and attaches check runs and statuses', async () => {
  mockGitHub([
    { method: 'GET', path: '/repos/o/r/pulls', reply: () => [{ number: 4, title: 'Feature', state: 'open', draft: false, head: { ref: 'feat', sha: 'sha4' }, base: { ref: 'main' }, html_url: 'u4' }] },
    { method: 'GET', path: /\/commits\/sha4\/check-runs$/, reply: () => ({ check_runs: [{ id: 1, name: 'build', status: 'completed', conclusion: 'success', html_url: 'c1', output: { title: 'ok' } }] }) },
    { method: 'GET', path: /\/commits\/sha4\/status$/, reply: () => ({ statuses: [{ id: 2, context: 'lint', state: 'success', target_url: 'c2', description: 'clean' }] }) },
  ]);
  const gh = createGitHub(async () => 'tok');
  const pr = await gh.forBranch(rp, 'feat');
  assert.equal(pr.number, 4);
  assert.equal(pr.headSha, 'sha4');
  assert.equal(pr.checks.length, 2);
  assert.deepEqual(pr.checks[0], { id: 1, name: 'build', status: 'completed', conclusion: 'success', state: 'success', url: 'c1', details: 'ok' });
  assert.deepEqual(pr.checks[1], { id: 2, name: 'lint', status: 'success', conclusion: 'success', state: 'success', url: 'c2', details: 'clean' });
  assert.equal(await gh.forBranch(rp, 'nope'), null);
  assert.equal(await gh.forBranch(rp, ''), null);
});

test('github: get merges REST details with GraphQL review threads, auto-merge and checks', async () => {
  const pr = {
    number: 5, node_id: 'REST_node', title: 'Get me', body: 'body', user: { login: 'ann' }, state: 'open', draft: false,
    head: { ref: 'feat', sha: 'sha5' }, base: { ref: 'main' }, mergeable: true, mergeable_state: 'clean',
    additions: 3, deletions: 1, changed_files: 1, html_url: 'u5', labels: [{ name: 'x' }], auto_merge: null,
  };
  const calls = mockGitHub([
    { method: 'GET', path: '/repos/o/r/pulls/5', reply: () => pr },
    { method: 'GET', path: '/repos/o/r/pulls/5/files', reply: () => [{ filename: 'a.js', status: 'modified', additions: 3, deletions: 1, patch: '@@' }] },
    { method: 'GET', path: '/repos/o/r/pulls/5/comments', reply: () => [{ id: 11, in_reply_to_id: null, path: 'a.js', line: 3, user: { login: 'rev' }, body: 'nit', created_at: 't1' }] },
    { method: 'GET', path: '/repos/o/r/issues/5/comments', reply: () => [{ id: 12, user: { login: 'me' }, body: 'hi', created_at: 't2' }] },
    { method: 'GET', path: '/repos/o/r/commits/sha5/check-runs', reply: () => ({ check_runs: [{ id: 1, name: 'build', status: 'completed', conclusion: 'success', html_url: 'c', output: { summary: 'all good' } }] }) },
    { method: 'GET', path: '/repos/o/r/commits/sha5/status', reply: () => ({ statuses: [] }) },
    {
      method: 'POST', path: '/graphql', reply: () => ({
        data: {
          repository: {
            pullRequest: {
              id: 'GQL_node', isDraft: false, mergeStateStatus: 'CLEAN', autoMergeRequest: { mergeMethod: 'SQUASH', enabledAt: 't' },
              reviewDecision: 'APPROVED',
              reviewThreads: { nodes: [{ id: 'TH1', isResolved: false, isOutdated: false, path: 'a.js', line: 3, originalLine: 4, comments: { nodes: [{ databaseId: 11, author: { login: 'rev' }, body: 'nit', createdAt: 't1' }] } }] },
            },
          },
        },
      }),
    },
  ]);
  const gh = createGitHub(async () => 'tok');
  const got = await gh.get(rp, 5);
  assert.equal(got.number, 5);
  assert.equal(got.nodeId, 'GQL_node');
  assert.equal(got.state, 'open');
  assert.equal(got.draft, false);
  assert.equal(got.mergeableState, 'clean');
  assert.equal(got.reviewDecision, 'APPROVED');
  assert.deepEqual(got.autoMerge, { enabled: true, method: 'SQUASH' });
  assert.deepEqual(got.files, [{ path: 'a.js', status: 'modified', additions: 3, deletions: 1, patch: '@@' }]);
  assert.deepEqual(got.reviewComments, [{ id: 11, inReplyTo: null, path: 'a.js', line: 3, author: 'rev', body: 'nit', when: 't1' }]);
  assert.deepEqual(got.reviewThreads[0], {
    id: 'TH1', isResolved: false, isOutdated: false, path: 'a.js', line: 3,
    comments: [{ id: 11, author: 'rev', body: 'nit', when: 't1' }],
  });
  assert.deepEqual(got.comments, [{ id: 12, author: 'me', body: 'hi', when: 't2' }]);
  assert.equal(got.checks[0].details, 'all good');
  const gqlCall = calls.find((c) => c.path === '/graphql');
  assert.match(gqlCall.body.query, /reviewThreads/);
  assert.deepEqual(gqlCall.body.variables, { owner: 'o', repo: 'r', number: 5 });
});

test('github: get falls back to REST node and auto-merge when GraphQL fails', async () => {
  mockGitHub([
    { method: 'GET', path: '/repos/o/r/pulls/6', reply: () => ({ number: 6, node_id: 'REST6', title: 'Fallback', body: '', user: { login: 'a' }, state: 'open', head: { ref: 'f', sha: 'sha6' }, base: { ref: 'main' }, auto_merge: { merge_method: 'merge' }, html_url: 'u6', labels: [] }) },
    { method: 'GET', path: '/repos/o/r/pulls/6/files', reply: () => [] },
    { method: 'GET', path: '/repos/o/r/pulls/6/comments', reply: () => [] },
    { method: 'GET', path: '/repos/o/r/issues/6/comments', reply: () => [] },
    { method: 'GET', path: '/repos/o/r/commits/sha6/check-runs', reply: () => ({ check_runs: [] }) },
    { method: 'GET', path: '/repos/o/r/commits/sha6/status', reply: () => ({ statuses: [] }) },
    { method: 'POST', path: '/graphql', reply: () => jsonResponse(500, { message: 'boom' }) },
  ]);
  const gh = createGitHub(async () => 'tok');
  const got = await gh.get(rp, 6);
  assert.equal(got.nodeId, 'REST6');
  assert.deepEqual(got.reviewThreads, []);
  assert.deepEqual(got.autoMerge, { enabled: true, method: 'merge' });
  assert.equal(got.reviewDecision, '');
});

test('github: create, update (draft toggle via GraphQL) and merge with branch delete', async () => {
  const createCalls = mockGitHub([{ method: 'POST', path: '/repos/o/r/pulls', reply: (c) => ({ number: 9, html_url: 'u9', draft: !!c.body.draft }) }]);
  let gh = createGitHub(async () => 'tok');
  const created = await gh.create(rp, { title: 'T', body: 'B', head: 'feat', base: 'main', draft: true });
  assert.deepEqual(created, { number: 9, url: 'u9', draft: true });
  assert.deepEqual(createCalls[0].body, { title: 'T', body: 'B', head: 'feat', base: 'main', draft: true });

  const updateCalls = mockGitHub([
    { method: 'PATCH', path: '/repos/o/r/pulls/9', reply: () => ({ number: 9, node_id: 'PR_node' }) },
    { method: 'GET', path: '/repos/o/r/pulls/9', reply: () => ({ node_id: 'PR_node' }) },
    { method: 'POST', path: '/graphql', reply: (c) => ({ data: { [c.body.query.includes('markPullRequestReadyForReview') ? 'markPullRequestReadyForReview' : 'convertPullRequestToDraft']: { pullRequest: { id: 'PR_node' } } } }) },
  ]);
  gh = createGitHub(async () => 'tok');
  await gh.update(rp, 9, { title: 'New', body: 'Body', state: 'closed', base: 'dev', draft: true });
  assert.equal(updateCalls[0].method, 'PATCH');
  assert.deepEqual(updateCalls[0].body, { title: 'New', body: 'Body', state: 'closed', base: 'dev' });
  const draftMutation = updateCalls.find((c) => c.path === '/graphql');
  assert.match(draftMutation.body.query, /convertPullRequestToDraft/);
  assert.deepEqual(draftMutation.body.variables, { id: 'PR_node' });

  updateCalls.length = 0;
  await gh.update(rp, 9, { draft: false });
  assert.deepEqual(updateCalls.map((c) => c.method), ['GET', 'POST']);
  assert.match(updateCalls[1].body.query, /markPullRequestReadyForReview/);

  const mergeCalls = mockGitHub([
    { method: 'GET', path: '/repos/o/r/pulls/9', reply: () => ({ head: { ref: 'feat' } }) },
    { method: 'PUT', path: '/repos/o/r/pulls/9/merge', reply: () => ({ merged: true, sha: 'abc123', message: 'Pull Request successfully merged' }) },
    { method: 'DELETE', path: '/repos/o/r/git/refs/heads/feat', reply: () => new Response(null, { status: 204 }) },
  ]);
  gh = createGitHub(async () => 'tok');
  const merged = await gh.merge(rp, 9, { method: 'rebase', commitTitle: 'T', commitMessage: 'M', deleteBranch: true });
  assert.deepEqual(merged, { merged: true, sha: 'abc123', message: 'Pull Request successfully merged' });
  assert.equal(mergeCalls[0].method, 'GET');
  assert.deepEqual(mergeCalls[1].body, { merge_method: 'rebase', commit_title: 'T', commit_message: 'M' });
  assert.equal(mergeCalls[2].method, 'DELETE');
  assert.equal(mergeCalls[2].path, '/repos/o/r/git/refs/heads/feat');
  assert.equal(await gh.merge(rp, 9, { method: 'bogus' }).then(() => mergeCalls.at(-1).body.merge_method), 'squash');
});

test('github: auto-merge, review, inline comments (new and reply) and resolving threads', async () => {
  const autoCalls = mockGitHub([
    { method: 'GET', path: '/repos/o/r/pulls/9', reply: () => ({ node_id: 'PR_node' }) },
    { method: 'POST', path: '/graphql', reply: (c) => ({ data: { [c.body.query.includes('disablePullRequestAutoMerge') ? 'disablePullRequestAutoMerge' : 'enablePullRequestAutoMerge']: { pullRequest: { id: 'PR_node' } } } }) },
  ]);
  const gh = createGitHub(async () => 'tok');
  assert.deepEqual(await gh.setAutoMerge(rp, 9, { enabled: true, method: 'merge' }), { enabled: true, method: 'MERGE' });
  assert.match(autoCalls[1].body.query, /enablePullRequestAutoMerge/);
  assert.deepEqual(autoCalls[1].body.variables, { id: 'PR_node', m: 'MERGE' });
  assert.deepEqual(await gh.setAutoMerge(rp, 9, { enabled: false }), { enabled: false, method: 'SQUASH' });
  assert.match(autoCalls.at(-1).body.query, /disablePullRequestAutoMerge/);

  const reviewCalls = mockGitHub([{ method: 'POST', path: '/repos/o/r/pulls/9/reviews', reply: () => ({ id: 3, state: 'APPROVED', html_url: 'r3' }) }]);
  const reviewed = await gh.review(rp, 9, { event: 'approve', body: 'LGTM', comments: [{ path: 'a.js', line: 2, side: 'LEFT', body: 'nit' }] });
  assert.deepEqual(reviewed, { id: 3, state: 'APPROVED', url: 'r3' });
  assert.deepEqual(reviewCalls[0].body, { event: 'APPROVE', body: 'LGTM', comments: [{ path: 'a.js', line: 2, side: 'LEFT', body: 'nit' }] });

  const inlineCalls = mockGitHub([
    { method: 'GET', path: '/repos/o/r/pulls/9', reply: () => ({ head: { sha: 'sha9' } }) },
    { method: 'POST', path: '/repos/o/r/pulls/9/comments', reply: () => ({ id: 5, html_url: 'c5' }) },
    { method: 'POST', path: '/repos/o/r/pulls/9/comments/5/replies', reply: () => ({ id: 6, html_url: 'c6' }) },
  ]);
  assert.deepEqual(await gh.inlineComment(rp, 9, { path: 'a.js', line: 4, side: 'LEFT', body: 'hi' }), { id: 5, url: 'c5' });
  assert.deepEqual(inlineCalls[1].body, { body: 'hi', commit_id: 'sha9', path: 'a.js', line: 4, side: 'LEFT' });
  assert.deepEqual(await gh.inlineComment(rp, 9, { body: 'reply', inReplyTo: 5 }), { id: 6, url: 'c6' });
  assert.deepEqual(inlineCalls[2].body, { body: 'reply' });

  const threadCalls = mockGitHub([{
    method: 'POST', path: '/graphql', reply: (c) => {
      const mut = c.body.query.includes('unresolveReviewThread') ? 'unresolveReviewThread' : 'resolveReviewThread';
      return { data: { [mut]: { thread: { id: 'TH1', isResolved: mut === 'resolveReviewThread' } } } };
    },
  }]);
  assert.deepEqual(await gh.resolveThread('TH1'), { id: 'TH1', isResolved: true });
  assert.match(threadCalls[0].body.query, /resolveReviewThread/);
  assert.deepEqual(threadCalls[0].body.variables, { id: 'TH1' });
  assert.deepEqual(await gh.resolveThread('TH1', false), { id: 'TH1', isResolved: false });
  assert.match(threadCalls.at(-1).body.query, /unresolveReviewThread/);
});

test('github: issues list (REST and search), get, create, update and comment', async () => {
  const issue = { number: 3, title: 'Bug', state: 'open', user: { login: 'ann' }, labels: [{ name: 'bug' }], assignees: [{ login: 'me' }], comments: 2, updated_at: 't3', html_url: 'u3' };
  const calls = mockGitHub([
    { method: 'GET', path: '/repos/o/r/issues', reply: () => [issue, { number: 4, title: 'A PR', pull_request: {}, state: 'open' }] },
    { method: 'GET', path: '/search/issues', reply: () => ({ items: [issue] }) },
    { method: 'GET', path: '/repos/o/r/issues/3', reply: () => ({ ...issue, body: 'details', created_at: 'c3' }) },
    { method: 'GET', path: '/repos/o/r/issues/3/comments', reply: () => [{ id: 9, user: { login: 'me' }, body: 'hi', created_at: 't9' }] },
    { method: 'POST', path: '/repos/o/r/issues', reply: () => ({ number: 10, html_url: 'u10' }) },
    { method: 'PATCH', path: '/repos/o/r/issues/3', reply: (c) => ({ number: 3, state: c.body.state || 'open', html_url: 'u3' }) },
    { method: 'POST', path: '/repos/o/r/issues/3/comments', reply: () => ({ id: 11, html_url: 'c11' }) },
  ]);
  const gh = createGitHub(async () => 'tok');

  const listed = await gh.listIssues(rp);
  assert.equal(listed.length, 1);
  assert.deepEqual(listed[0], { number: 3, title: 'Bug', state: 'open', author: 'ann', labels: ['bug'], assignees: ['me'], comments: 2, updated: 't3', url: 'u3' });
  assert.equal(calls[0].query.state, 'open');

  await gh.listIssues(rp, { state: 'closed', labels: 'bug,help' });
  assert.equal(calls.at(-1).query.state, 'closed');
  assert.equal(calls.at(-1).query.labels, 'bug,help');

  const searched = await gh.listIssues(rp, { q: 'crash', labels: 'bug' });
  assert.equal(searched[0].number, 3);
  assert.match(calls.at(-1).query.q, /is:issue/);
  assert.match(calls.at(-1).query.q, /is:open/);
  assert.match(calls.at(-1).query.q, /label:bug/);
  assert.match(calls.at(-1).query.q, /crash/);

  const got = await gh.getIssue(rp, 3);
  assert.equal(got.body, 'details');
  assert.equal(got.created, 'c3');
  assert.deepEqual(got.comments, [{ id: 9, author: 'me', body: 'hi', when: 't9' }]);

  assert.deepEqual(await gh.createIssue(rp, { title: 'New', body: 'B', labels: ['bug'], assignees: ['me'] }), { number: 10, url: 'u10' });
  assert.deepEqual(calls.at(-1).body, { title: 'New', body: 'B', labels: ['bug'], assignees: ['me'] });
  assert.deepEqual(await gh.createIssue(rp, { title: 'Plain' }), { number: 10, url: 'u10' });
  assert.deepEqual(calls.at(-1).body, { title: 'Plain', body: '' });

  assert.deepEqual(await gh.updateIssue(rp, 3, { state: 'closed', labels: ['fixed'] }), { number: 3, state: 'closed', url: 'u3' });
  assert.deepEqual(calls.at(-1).body, { state: 'closed', labels: ['fixed'] });
  assert.deepEqual(await gh.commentIssue(rp, 3, 'thanks'), { id: 11, url: 'c11' });
  assert.deepEqual(calls.at(-1).body, { body: 'thanks' });
});

test('github: workflows, runs, jobs, logs, rerun and repository listing', async () => {
  const repoObj = { full_name: 'o/r', owner: { login: 'o' }, name: 'r', private: true, default_branch: 'main', description: 'desc', clone_url: 'https://x/o/r.git', html_url: 'https://x/o/r', updated_at: 't' };
  const calls = mockGitHub([
    { method: 'GET', path: '/repos/o/r/actions/workflows', reply: () => ({ workflows: [{ id: 1, name: 'CI', path: '.github/workflows/ci.yml', state: 'active', html_url: 'w1' }] }) },
    { method: 'GET', path: '/repos/o/r/actions/runs', reply: () => ({ workflow_runs: [{ id: 77, name: 'CI', event: 'push', head_branch: 'main', head_sha: 'abcdef1234567', status: 'completed', conclusion: 'failure', created_at: 'c', updated_at: 'u', html_url: 'r77' }] }) },
    { method: 'GET', path: '/repos/o/r/actions/runs/77/jobs', reply: () => ({ jobs: [{ id: 88, name: 'test', status: 'completed', conclusion: 'failure', html_url: 'j88', steps: [{ name: 'ok', status: 'completed', conclusion: 'success' }, { name: 'bad', status: 'completed', conclusion: 'failure' }, { name: 'run', status: 'in_progress', conclusion: null }] }] }) },
    { method: 'GET', path: '/repos/o/r/actions/jobs/88/logs', reply: () => textResponse(200, 'one\ntwo\nthree') },
    { method: 'POST', path: '/repos/o/r/actions/runs/77/rerun-failed-jobs', reply: () => new Response(null, { status: 201 }) },
    { method: 'GET', path: '/user/repos', reply: () => [repoObj] },
    { method: 'GET', path: '/search/repositories', reply: () => ({ items: [repoObj] }) },
  ]);
  const gh = createGitHub(async () => 'tok');

  assert.deepEqual(await gh.listWorkflows(rp), [{ id: 1, name: 'CI', path: '.github/workflows/ci.yml', state: 'active', url: 'w1' }]);

  const runs = await gh.listWorkflowRuns(rp, { branch: 'main', status: 'failure', limit: 5 });
  assert.equal(runs[0].sha, 'abcdef1');
  assert.equal(runs[0].conclusion, 'failure');
  assert.equal(calls.at(-1).query.per_page, '5');
  assert.equal(calls.at(-1).query.branch, 'main');
  assert.equal(calls.at(-1).query.status, 'failure');

  const jobs = await gh.getWorkflowJobs(rp, 77);
  assert.deepEqual(jobs[0].steps, [{ name: 'bad', status: 'completed', conclusion: 'failure' }, { name: 'run', status: 'in_progress', conclusion: null }]);

  const cut = await gh.getJobLogs(rp, 88, 5);
  assert.equal(cut, '…[earlier log lines omitted]\nthree');
  assert.equal(await gh.getJobLogs(rp, 88, 100), 'one\ntwo\nthree');

  assert.deepEqual(await gh.rerunFailedJobs(rp, 77), { ok: true, runId: 77 });
  assert.equal(calls.find((c) => c.method === 'POST').body, null);

  const repos = await gh.listRepos();
  assert.deepEqual(repos[0], { fullName: 'o/r', owner: 'o', name: 'r', private: true, defaultBranch: 'main', description: 'desc', cloneUrl: 'https://x/o/r.git', url: 'https://x/o/r', updated: 't' });
  const searched = await gh.listRepos({ q: 'comedy', limit: 5 });
  assert.equal(searched.length, 1);
  assert.equal(calls.at(-1).query.q, 'comedy');
  assert.equal(calls.at(-1).query.per_page, '5');
});

test('github: errors become plain messages for 404, rate limit, raw logs and GraphQL', async () => {
  mockGitHub([
    { method: 'GET', path: '/repos/o/r404/pulls', reply: () => jsonResponse(404, { message: 'Not Found' }) },
    { method: 'GET', path: '/repos/o/r403/pulls', reply: () => jsonResponse(403, { message: 'rate' }, { 'x-ratelimit-remaining': '0' }) },
    { method: 'GET', path: '/repos/o/r/actions/jobs/9/logs', reply: () => textResponse(404, 'missing') },
    { method: 'POST', path: '/graphql', reply: () => jsonResponse(200, { errors: [{ message: 'boom' }] }) },
  ]);
  const gh = createGitHub(async () => 'tok');
  await assert.rejects(() => gh.list({ owner: 'o', repo: 'r404' }), /Not found on GitHub \(or your account\/token cannot see it\)\./);
  await assert.rejects(() => gh.list({ owner: 'o', repo: 'r403' }), /GitHub rate limit reached/);
  await assert.rejects(() => gh.getJobLogs(rp, 9), /GitHub answered 404: missing\./);
  await assert.rejects(() => gh.resolveThread('TH1'), /GitHub GraphQL error: boom/);
});

// ---- lib/prwatch.js
test('prwatch: summarizeChecks counts pass, fail and pending, including unknown states', () => {
  assert.deepEqual(summarizeChecks(), { overall: 'none', passed: 0, failed: 0, pending: 0, failedNames: [] });
  assert.deepEqual(summarizeChecks([
    { name: 'a', state: 'success' },
    { name: 'b', conclusion: 'neutral' },
    { name: 'c', status: 'completed' },
  ]), { overall: 'pass', passed: 3, failed: 0, pending: 0, failedNames: [] });
  assert.deepEqual(summarizeChecks([
    { name: 'build', state: 'failure' },
    { name: 'lint', conclusion: 'timed_out' },
    { name: 'ok', state: 'success' },
  ]), { overall: 'fail', passed: 1, failed: 2, pending: 0, failedNames: ['build', 'lint'] });
  assert.deepEqual(summarizeChecks([
    { name: 'a', state: 'in_progress' },
    { name: 'b', state: 'queued' },
    { name: 'c', state: 'something-new' },
  ]), { overall: 'pending', passed: 0, failed: 0, pending: 3, failedNames: [] });
});

test('prwatch: initial poll is quiet, then checks_failed carries auto-fix logs', { timeout: 15000 }, async () => {
  let poll = 0;
  const runsArgs = [];
  const logsArgs = [];
  const gh = {
    get: async () => (poll++ === 0
      ? prFixture({ checks: [{ name: 'build', state: 'pending' }] })
      : prFixture({ checks: [{ name: 'build', state: 'failure' }, { name: 'lint', state: 'success' }] })),
    listWorkflowRuns: async (repo, opts) => { runsArgs.push([repo, opts]); return [{ id: 77, conclusion: 'failure' }, { id: 78, conclusion: 'success' }]; },
    getWorkflowJobs: async () => [{ id: 88, conclusion: 'failure' }],
    getJobLogs: async (repo, id, max) => { logsArgs.push([id, max]); return 'failing log tail'; },
  };
  const events = [];
  const watcher = createPrWatcher(gh, { intervalMs: 3600000, onEvent: (chatId, ev) => events.push({ chatId, ev }) });
  try {
    const first = await watcher.watch({ chatId: 'c1', workspace: '/ws', repo: { owner: 'o', repo: 'r' }, number: 3, autoFix: true, autoArchive: true });
    assert.equal(first.active, true);
    assert.equal(first.title, 'Watch me');
    assert.equal(first.draft, false);
    assert.equal(first.checks.overall, 'pending');
    assert.equal(first.reviewCount, 0);
    assert.equal(events.length, 0);

    const second = await watcher.checkNow('c1');
    assert.equal(second.checks.overall, 'fail');
    assert.equal(second.checks.failed, 1);
    assert.deepEqual(second.checks.failedNames, ['build']);
    assert.equal(events.length, 1);
    assert.equal(events[0].chatId, 'c1');
    assert.equal(events[0].ev.type, 'checks_failed');
    assert.equal(events[0].ev.autoFix, true);
    assert.deepEqual(events[0].ev.failedNames, ['build']);
    assert.match(events[0].ev.failedLog, /failing log tail/);
    assert.match(events[0].ev.message, /Failing checks: build/);
    assert.deepEqual(runsArgs, [[{ owner: 'o', repo: 'r' }, { branch: 'feat', limit: 5 }]]);
    assert.deepEqual(logsArgs, [[88, 6000]]);

    assert.equal(watcher.get('c1').events.length, 1);
    assert.deepEqual(watcher.ackEvents('c1'), { ok: true });
    assert.equal(watcher.get('c1').events.length, 0);
  } finally {
    watcher.stopAll();
  }
});

test('prwatch: new review comments become review_comments with the unresolved threads', { timeout: 15000 }, async () => {
  const thread = (id, p, line, author, body) => ({ id, isResolved: false, path: p, line, comments: [{ author, body }] });
  let poll = 0;
  const gh = {
    get: async () => (poll++ === 0
      ? prFixture({ checks: [{ name: 'build', state: 'success' }] })
      : prFixture({
        checks: [{ name: 'build', state: 'success' }],
        reviewComments: [{ id: 1 }, { id: 2 }],
        reviewThreads: [thread('t1', 'a.js', 2, 'rev', 'nit'), thread('t2', 'b.js', 5, 'bob', 'more')],
      })),
  };
  const events = [];
  const watcher = createPrWatcher(gh, { intervalMs: 3600000, onEvent: (chatId, ev) => events.push({ chatId, ev }) });
  try {
    await watcher.watch({ chatId: 'c1', workspace: '/ws', repo: { owner: 'o', repo: 'r' }, number: 3 });
    const snap = await watcher.checkNow('c1');
    assert.equal(snap.reviewCount, 2);
    assert.equal(snap.unresolvedThreads, 2);
    assert.equal(events.length, 1);
    assert.equal(events[0].ev.type, 'review_comments');
    assert.match(events[0].ev.message, /2 new review comment\(s\)/);
    assert.deepEqual(events[0].ev.unresolvedComments, [
      { path: 'a.js', line: 2, author: 'rev', body: 'rev: nit' },
      { path: 'b.js', line: 5, author: 'bob', body: 'bob: more' },
    ]);
  } finally {
    watcher.stopAll();
  }
});

test('prwatch: pending to pass emits checks_passed', { timeout: 15000 }, async () => {
  let poll = 0;
  const gh = {
    get: async () => (poll++ === 0
      ? prFixture({ checks: [{ name: 'build', state: 'pending' }, { name: 'lint', state: 'in_progress' }] })
      : prFixture({ checks: [{ name: 'build', state: 'success' }, { name: 'lint', state: 'success' }] })),
  };
  const events = [];
  const watcher = createPrWatcher(gh, { intervalMs: 3600000, onEvent: (chatId, ev) => events.push({ chatId, ev }) });
  try {
    const first = await watcher.watch({ chatId: 'c1', workspace: '/ws', repo: { owner: 'o', repo: 'r' }, number: 3 });
    assert.equal(first.checks.overall, 'pending');
    const second = await watcher.checkNow('c1');
    assert.equal(second.checks.overall, 'pass');
    assert.equal(events.length, 1);
    assert.equal(events[0].ev.type, 'checks_passed');
    assert.equal(events[0].ev.message, 'All 2 check(s) passed on PR #3.');
  } finally {
    watcher.stopAll();
  }
});

test('prwatch: merged emits one event with autoArchive and removes the watch', { timeout: 15000 }, async () => {
  let poll = 0;
  const gh = { get: async () => (poll++ === 0 ? prFixture() : prFixture({ state: 'merged' })) };
  const events = [];
  const watcher = createPrWatcher(gh, { intervalMs: 3600000, onEvent: (chatId, ev) => events.push({ chatId, ev }) });
  try {
    await watcher.watch({ chatId: 'c1', workspace: '/ws', repo: { owner: 'o', repo: 'r' }, number: 3, autoArchive: true });
    const snap = await watcher.checkNow('c1');
    assert.equal(snap.active, false);
    assert.equal(events.length, 1);
    assert.equal(events[0].ev.type, 'merged');
    assert.equal(events[0].ev.autoArchive, true);
    assert.equal(events[0].ev.message, 'PR #3 was merged.');
    assert.equal(watcher.get('c1'), null);
    assert.deepEqual(watcher.list(), []);
    assert.deepEqual(watcher.unwatch('c1'), { ok: true, wasWatching: false });
  } finally {
    watcher.stopAll();
  }
});

// ---- lib/previewmcp.js
test('preview: launch configs load from .comedy or .claude, save, and are detected from a project', async () => {
  const ws1 = mkdirp(path.join(tmp, 'preview-ws1'));
  const configs = [{ name: 'web', runtimeExecutable: 'node', runtimeArgs: ['server.js'], port: 3001 }];
  const saved = await saveLaunchConfig(ws1, configs);
  assert.equal(saved.file, path.join(ws1, '.comedy', 'launch.json'));
  assert.deepEqual(saved.configurations, configs);
  assert.ok(fs.existsSync(saved.file));
  assert.match(fs.readFileSync(saved.file, 'utf8'), /\n$/);

  const loaded = loadLaunchConfig(ws1);
  assert.equal(loaded.file, saved.file);
  assert.equal(loaded.version, '0.0.1');
  assert.equal(loaded.autoVerify, true);
  assert.deepEqual(loaded.configurations, [{ name: 'web', runtimeExecutable: 'node', runtimeArgs: ['server.js'], port: 3001, autoPort: false, cwd: '', env: {}, url: '' }]);

  const ws2 = mkdirp(path.join(tmp, 'preview-ws2'));
  put(path.join(ws2, '.claude', 'launch.json'), JSON.stringify({
    version: '0.0.2', autoVerify: false,
    configurations: [{ name: 'claude-web', runtimeExecutable: 'npm', runtimeArgs: ['run', 'dev'], port: '4000', autoPort: true, env: { A: '1' }, url: 'http://localhost:4000' }, { name: '' }],
  }));
  const fallback = loadLaunchConfig(ws2);
  assert.equal(fallback.file, path.join(ws2, '.claude', 'launch.json'));
  assert.equal(fallback.version, '0.0.2');
  assert.equal(fallback.autoVerify, false);
  assert.equal(fallback.configurations.length, 1);
  assert.equal(fallback.configurations[0].port, 4000);
  assert.equal(fallback.configurations[0].autoPort, true);
  assert.deepEqual(fallback.configurations[0].env, { A: '1' });
  assert.equal(fallback.configurations[0].url, 'http://localhost:4000');

  put(path.join(ws2, '.comedy', 'launch.json'), JSON.stringify({ configurations: [{ name: 'preferred' }] }));
  assert.equal(loadLaunchConfig(ws2).configurations[0].name, 'preferred');

  const ws3 = mkdirp(path.join(tmp, 'preview-ws3'));
  put(path.join(ws3, '.comedy', 'launch.json'), '{oops');
  put(path.join(ws3, '.claude', 'launch.json'), JSON.stringify({ configurations: [{ name: 'ok' }] }));
  assert.equal(loadLaunchConfig(ws3).configurations[0].name, 'ok');
  assert.deepEqual(loadLaunchConfig(mkdirp(path.join(tmp, 'preview-empty'))), { file: null, configurations: [] });
  await assert.rejects(() => saveLaunchConfig(path.join(tmp, 'preview-missing'), []), /does not exist/);

  const vite = mkdirp(path.join(tmp, 'preview-vite'));
  put(path.join(vite, 'package.json'), JSON.stringify({ name: 'vite-app', scripts: { dev: 'vite --host' }, devDependencies: { vite: '^5' } }));
  const viteConfigs = detectLaunchConfigs(vite);
  assert.equal(viteConfigs.length, 1);
  assert.equal(viteConfigs[0].name, 'vite-app (dev)');
  assert.equal(viteConfigs[0].runtimeExecutable, WIN ? 'npm.cmd' : 'npm');
  assert.deepEqual(viteConfigs[0].runtimeArgs, ['run', 'dev']);
  assert.equal(viteConfigs[0].port, 5173);
  assert.equal(viteConfigs[0].detected, true);

  const next = mkdirp(path.join(tmp, 'preview-next'));
  put(path.join(next, 'package.json'), JSON.stringify({ name: 'next-app', scripts: { dev: 'next dev' }, dependencies: { next: '15' } }));
  assert.equal(detectLaunchConfigs(next)[0].port, 3000);

  const plain = mkdirp(path.join(tmp, 'preview-plain'));
  put(path.join(plain, 'package.json'), JSON.stringify({ name: 'plain', scripts: { start: 'node server.js' } }));
  const plainConfigs = detectLaunchConfigs(plain);
  assert.equal(plainConfigs[0].name, 'plain (start)');
  assert.equal(plainConfigs[0].port, 3000);

  const ported = mkdirp(path.join(tmp, 'preview-ported'));
  put(path.join(ported, 'package.json'), JSON.stringify({ name: 'ported', scripts: { dev: 'vite --port 4321' }, devDependencies: { vite: '^5' } }));
  assert.equal(detectLaunchConfigs(ported)[0].port, 4321);

  const preview = mkdirp(path.join(tmp, 'preview-preview'));
  put(path.join(preview, 'package.json'), JSON.stringify({ name: 'preview-app', scripts: { preview: 'vite preview' }, devDependencies: { vite: '^5' } }));
  assert.equal(detectLaunchConfigs(preview)[0].port, 4173);

  const staticDir = mkdirp(path.join(tmp, 'preview-static'));
  put(path.join(staticDir, 'index.html'), '<!doctype html><title>static</title>\n');
  const staticConfigs = detectLaunchConfigs(staticDir);
  assert.equal(staticConfigs.length, 1);
  assert.equal(staticConfigs[0].name, 'Static site');
  assert.equal(staticConfigs[0].runtimeExecutable, process.execPath);
  assert.equal(staticConfigs[0].port, 8080);
  assert.equal(staticConfigs[0].autoPort, true);
  assert.equal(staticConfigs[0].runtimeArgs[0], '-e');
  assert.match(staticConfigs[0].runtimeArgs[1], /createServer/);

  const electron = mkdirp(path.join(tmp, 'preview-electron'));
  put(path.join(electron, 'package.json'), JSON.stringify({ name: 'desk', scripts: { dev: 'electron .' }, devDependencies: { electron: 'x' } }));
  assert.deepEqual(detectLaunchConfigs(electron), []);
  assert.deepEqual(detectLaunchConfigs(mkdirp(path.join(tmp, 'preview-none'))), []);
});

test('preview: a managed server starts, serves, logs, is reused and stops cleanly', { timeout: 60000 }, async () => {
  const ws = mkdirp(path.join(tmp, 'preview-server'));
  const manager = createPreviewManager();
  const serverScript = "const http=require('node:http');const s=http.createServer((q,r)=>r.end('ok'));s.listen(Number(process.env.PORT),'127.0.0.1',()=>{console.log('preview ready on '+process.env.PORT);console.error('preview error marker');});";
  const config = { name: 'tiny', runtimeExecutable: process.execPath, runtimeArgs: ['-e', serverScript], port: 0, autoPort: true };
  let serverId = '';
  let port = 0;
  try {
    const started = await manager.start({ workspace: ws, chatId: 'chat-1', name: 'tiny', config, timeoutMs: 20000 });
    assert.equal(started.reused, false);
    const srv = started.server;
    serverId = srv.serverId;
    port = srv.port;
    assert.equal(srv.status, 'running');
    assert.equal(srv.chatId, 'chat-1');
    assert.equal(srv.name, 'tiny');
    assert.equal(srv.workspace, ws);
    assert.ok(port > 0);
    assert.equal(srv.url, `http://127.0.0.1:${port}`);
    assert.ok(srv.pid);
    assert.equal(srv.exitCode, null);

    const res = await fetch(srv.url);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'ok');

    await waitFor(() => {
      const lines = manager.getLogs(serverId).lines;
      return lines.some((l) => /preview ready on \d+/.test(l.text)) && lines.some((l) => l.text === 'preview error marker');
    });
    const all = manager.getLogs(serverId);
    assert.equal(all.serverId, serverId);
    assert.equal(all.status, 'running');
    assert.equal(all.url, srv.url);
    assert.ok(all.lines.some((l) => l.level === 'info' && l.stream === 'stdout' && /preview ready on/.test(l.text)));
    assert.ok(all.lines.some((l) => l.level === 'error' && l.stream === 'stderr' && l.text === 'preview error marker'));

    const errors = manager.getLogs(serverId, { level: 'error' });
    assert.ok(errors.lines.length >= 1);
    assert.ok(errors.lines.every((l) => l.level === 'error'));
    const found = manager.getLogs(serverId, { search: 'ready' });
    assert.ok(found.lines.length >= 1);
    assert.ok(found.lines.every((l) => l.text.toLowerCase().includes('ready')));
    assert.equal(manager.getLogs(serverId, { lines: 1 }).lines.length, 1);

    const again = await manager.start({ workspace: ws, chatId: 'chat-2', name: 'tiny', config, timeoutMs: 20000 });
    assert.equal(again.reused, true);
    assert.equal(again.server.serverId, serverId);

    const listed = manager.list(ws);
    assert.equal(listed.servers.length, 1);
    assert.equal(listed.launchFile, null);
    assert.deepEqual(listed.configurations, []);
    assert.deepEqual(listed.detected, []);

    assert.deepEqual(manager.stop(serverId), { ok: true, serverId });
    await waitFor(() => portClosed(port), 10000);
    assert.throws(() => manager.getLogs(serverId), /not found/);
    assert.deepEqual(manager.list().servers, []);
    assert.equal(manager.stop(serverId).ok, false);
    serverId = '';
  } finally {
    if (serverId) { try { manager.stop(serverId); } catch { /* gone */ } }
    manager.stopAll();
    if (port) { try { await waitFor(() => portClosed(port), 5000); } catch { /* gone */ } }
  }
});

// ---- GitHub CLI default mode, git credential helper & setup tutorial
test('github: setup tutorial covers Windows winget/full-path commands, macOS/Linux, and optional note', () => {
  const winMissing = ghSetupGuide({ platform: 'win32', installed: false, authenticated: false });
  assert.equal(winMissing.steps[0].command, 'winget install --id GitHub.cli');
  assert.equal(winMissing.steps[1].command, '& "C:\\Program Files\\GitHub CLI\\gh.exe" auth login');
  assert.equal(winMissing.steps[2].command, '& "C:\\Program Files\\GitHub CLI\\gh.exe" auth setup-git');
  assert.equal(winMissing.steps[3].command, '& "C:\\Program Files\\GitHub CLI\\gh.exe" auth status');
  assert.match(formatGhSetupGuide(winMissing), /winget install --id GitHub\.cli/);
  assert.match(formatGhSetupGuide(winMissing), /optional/i);

  const winInstalledNoAuth = ghSetupGuide({ platform: 'win32', installed: true, authenticated: false, onPath: false, version: '2.106.0' });
  assert.equal(winInstalledNoAuth.steps.some((s) => s.id === 'install'), false);
  assert.equal(winInstalledNoAuth.steps[0].command, '& "C:\\Program Files\\GitHub CLI\\gh.exe" auth login');

  const macMissing = ghSetupGuide({ platform: 'darwin', installed: false, authenticated: false });
  assert.equal(macMissing.steps[0].command, 'brew install gh');
  assert.equal(macMissing.steps[1].command, 'gh auth login');

  const linuxMissing = ghSetupGuide({ platform: 'linux', installed: false, authenticated: false });
  assert.equal(linuxMissing.steps[0].command, 'sudo apt install gh');
});

test('github: ghCredentialHelper, ghGitArgs and ghGitEnv format spaces safely and preserve existing GIT_CONFIG_COUNT', () => {
  const winBin = 'C:\\Program Files\\GitHub CLI\\gh.exe';
  assert.equal(ghCredentialHelper(winBin), '!"C:/Program Files/GitHub CLI/gh.exe" auth git-credential');
  assert.equal(ghCredentialHelper('gh'), '!gh auth git-credential');
  assert.deepEqual(ghGitArgs(winBin), [
    '-c', 'credential.https://github.com.helper=',
    '-c', 'credential.https://github.com.helper=!"C:/Program Files/GitHub CLI/gh.exe" auth git-credential',
  ]);
  const env = ghGitEnv({ Path: 'C:\\Windows', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'a.b', GIT_CONFIG_VALUE_0: '1' }, winBin);
  assert.equal(env.GIT_CONFIG_COUNT, '3');
  assert.equal(env.GIT_CONFIG_KEY_1, 'credential.https://github.com.helper');
  assert.equal(env.GIT_CONFIG_VALUE_1, '');
  assert.equal(env.GIT_CONFIG_KEY_2, 'credential.https://github.com.helper');
  assert.equal(env.GIT_CONFIG_VALUE_2, '!"C:/Program Files/GitHub CLI/gh.exe" auth git-credential');
  if (WIN) assert.match(env.Path, /GitHub CLI/);
});

test('github: useCli requires gh by default, gives tutorial when missing, and falls back to PAT when turned off', async () => {
  let useCli = true;
  let ghState = { installed: false, authenticated: false, token: '', version: '', bin: '', onPath: false };
  const calls = mockGitHub([
    { method: 'GET', path: '/repos/o/r/pulls', reply: () => [] },
    { method: 'GET', path: '/user', reply: () => ({ login: 'alice' }) },
  ]);
  const gh = createGitHub(async () => 'pat_123', {
    useCli: () => useCli,
    probe: async () => ghState,
    platform: 'win32',
  });

  // 1) Default (useCli=true) and gh missing -> authStatus stays quiet, API call rejects with tutorial
  const st0 = await gh.authStatus();
  assert.equal(st0.useCli, true);
  assert.equal(st0.cliRequired, true);
  assert.equal(st0.authenticated, false);
  await assert.rejects(
    () => gh.list(rp),
    (err) => err.code === 'GH_CLI_SETUP_REQUIRED' && /winget install --id GitHub\.cli/.test(err.message) && err.ghSetup?.steps?.[1]?.command === '& "C:\\Program Files\\GitHub CLI\\gh.exe" auth login',
  );

  // 2) Signed in via gh -> uses gh token (not PAT)
  ghState = { installed: true, authenticated: true, token: 'gh_tok_999', version: '2.106.0', bin: 'C:\\Program Files\\GitHub CLI\\gh.exe', onPath: true };
  const st1 = await gh.authStatus();
  assert.equal(st1.authenticated, true);
  assert.equal(st1.source, 'gh');
  assert.equal(st1.login, 'alice');
  assert.equal(st1.cliRequired, false);
  await gh.list(rp);
  assert.equal(calls.at(-1).headers.authorization, 'Bearer gh_tok_999');

  // 3) Turned off (optional) with gh missing -> falls back to Settings PAT cleanly
  useCli = false;
  ghState = { installed: false, authenticated: false, token: '', version: '', bin: '', onPath: false };
  const st2 = await gh.authStatus();
  assert.equal(st2.useCli, false);
  assert.equal(st2.cliRequired, false);
  assert.equal(st2.authenticated, true);
  assert.equal(st2.source, 'pat');
  await gh.list(rp);
  assert.equal(calls.at(-1).headers.authorization, 'Bearer pat_123');
});

test('git: ghGitAuth enforces gh by default on GitHub HTTPS remotes, skips non-GitHub/SSH, and respects optional opt-out', async () => {
  assert.equal(isGitHubHttpsUrl('https://github.com/o/r.git'), true);
  assert.equal(isGitHubHttpsUrl('git@github.com:o/r.git'), false);
  assert.equal(isGitHubHttpsUrl('https://gitlab.com/o/r.git'), false);

  const missingProbe = async () => ({ installed: false, authenticated: false, token: '', bin: '' });
  const readyProbe = async () => ({ installed: true, authenticated: true, token: 'tok', bin: 'C:\\Program Files\\GitHub CLI\\gh.exe' });

  await assert.rejects(
    () => ghGitAuth('', { useGhCli: true, url: 'https://github.com/o/r.git', probe: missingProbe, platform: 'win32' }),
    (err) => err.code === 'GH_CLI_SETUP_REQUIRED' && /winget install --id GitHub\.cli/.test(err.message),
  );
  const ok = await ghGitAuth('', { useGhCli: true, url: 'https://github.com/o/r.git', probe: readyProbe, platform: 'win32' });
  assert.equal(ok.prefixArgs.length, 4);
  assert.match(ok.prefixArgs[3], /auth git-credential$/);

  assert.deepEqual((await ghGitAuth('', { useGhCli: false, url: 'https://github.com/o/r.git', probe: missingProbe })).prefixArgs, []);
  assert.deepEqual((await ghGitAuth('', { useGhCli: true, url: 'git@github.com:o/r.git', probe: missingProbe })).prefixArgs, []);
  assert.deepEqual((await ghGitAuth('', { useGhCli: true, url: 'https://gitlab.com/o/r.git', probe: missingProbe })).prefixArgs, []);
});

test('shellfix: commandAdvice gives GitHub CLI tutorial when gh is missing or GitHub auth fails', () => {
  const miss = commandAdvice("gh : The term 'gh' is not recognized as the name of a cmdlet", tmp);
  assert.match(miss, /GitHub CLI/i);
  assert.match(miss, /auth login/);
  assert.match(miss, /optional/i);

  const unauth = commandAdvice("fatal: could not read Username for 'https://github.com': terminal prompts disabled", tmp);
  assert.match(unauth, /auth login/);
  assert.match(unauth, /auth setup-git/);
});
