// The branch and test gates (the user's rule: the AI's work goes on a new branch, named in the repo's style before
// a PR, and the full test suite runs before a commit or PR): public/branchstyle.js, lib/gitflow.js, lib/testgate.js,
// public/prflow.js, the turnFlags permissions (public/integrity.js), and the server's tool wrappers, with real temp
// repos and a local bare repo as "origin". Run: node --test scripts/checks/gitflow.test.mjs. Not packaged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { branchStyle, slugBranch, branchProblem, validBranchName } from '../../public/branchstyle.js';
import { turnFlags } from '../../public/integrity.js';
import { prAskDue, prQuestion, prFollowUp, PR_QUESTION, PR_OPT_OPEN, PR_OPT_COMMIT, PR_OPT_LATER } from '../../public/prflow.js';
import { guardedRun } from '../../public/turnloop.js';
import { runTurnLoop } from '../../public/turnloop.js';
import { approvalDecision } from '../../public/approval.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { defaultBranch, ensureWorkBranch, branchInfo, renameBranch, repoRootOf, gitCommandActs, shellSegments } from '../../lib/gitflow.js';
import { suiteOf, isFullSuite, recordRun, gateProblem, treeHash, runsFor } from '../../lib/testgate.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-gitflow-'));
// The server module configures gitflow/testgate/snapshots with this data folder (no listening, nothing auto-starts).
process.env.COMEDY_DATA = path.join(tmp, 'data');
process.env.COMEDY_OUTPUT_DIR = path.join(tmp, 'out');
process.env.COMEDY_OBSIDIAN_DATA_BASE = path.join(tmp, 'obs');
process.env.COMEDY_NO_LISTEN = '1';
process.env.COMEDY_CODETOOLS_AUTO = '0';
process.env.COMEDY_LSP_AUTO = '0';
process.env.COMEDY_ENGINE_AUTO = '0';
process.env.COMEDY_NO_OLLAMA_START = '1';
process.env.COMEDY_IDE_AUTO = '0';
const srv = await import(pathToFileURL(path.join(ROOT, 'server.js')).href);
await srv.ready;
test.after(() => { srv.stopMcp(); srv.stopRea(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

const hasGit = spawnSync('git', ['--version']).status === 0;
const gitRun = (cwd, args) => { const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr || r.stdout}`); return (r.stdout || '').trim(); };
function initRepo(dir, { bareOrigin, branch = 'main' } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  gitRun(dir, ['init', '-q', '-b', branch]);
  for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) gitRun(dir, ['config', k, v]);
  if (bareOrigin) { fs.mkdirSync(bareOrigin, { recursive: true }); gitRun(bareOrigin, ['init', '-q', '--bare', '-b', 'main']); gitRun(dir, ['remote', 'add', 'origin', bareOrigin]); }
}
const commitAll = (dir, msg) => { gitRun(dir, ['add', '-A']); gitRun(dir, ['commit', '-qm', msg]); };
const put = (root, rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const headOf = (dir) => gitRun(dir, ['rev-parse', '--abbrev-ref', 'HEAD']);
const symbolicHead = (dir) => gitRun(dir, ['symbolic-ref', '--short', 'HEAD']); // works on an unborn branch too
const localBranches = (dir) => gitRun(dir, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']).split('\n').filter(Boolean);
const turnCtx = (over = {}) => ({ sessionId: 's1', turn: { chat: 'c1', id: 't1', asked: 'add a feature', ...over } });
const textOf = (r) => String(typeof r === 'string' ? r : r?.text ?? '');

// ---------------------------------------------------------------- public/branchstyle.js
test('branchStyle: the style 60% of at least 3 human branches share; defaults and machine names don\'t count', () => {
  const kebab = branchStyle(['main', 'add-dark-mode', 'fix-login-bug', 'update-readme', 'release-1-2']);
  assert.equal(kebab.count, 4); assert.equal(kebab.words, 'kebab'); assert.equal(kebab.prefix, false);
  assert.deepEqual(kebab.prefixes, []); assert.ok(kebab.examples.length <= 5 && kebab.examples.includes('add-dark-mode'));
  const prefixed = branchStyle(['main', 'feature/add-dark-mode', 'feature/fix-login', 'bugfix/crash-on-start', 'fix/typo']);
  assert.equal(prefixed.prefix, true); assert.equal(prefixed.words, 'kebab');
  assert.equal(prefixed.prefixes[0], 'feature'); assert.ok(prefixed.prefixes.includes('bugfix'));
  assert.equal(branchStyle(['main', 'add_dark_mode', 'fix_login_bug', 'update_readme']).words, 'snake');
  assert.equal(branchStyle(['main', 'addDarkMode', 'fixLoginBug', 'updateReadme']).words, 'camel');
  // Machine-made names say nothing about the user's style.
  const machines = branchStyle(['main', 'master', 'develop', 'trunk', 'gh-pages', 'claude/x-1', 'codex/y', 't3/ai-branch', 'comedy/helper-writer-1', 'dependabot/npm/x', 'renovate/y', 'copilot/z', 'cursor/w', 'work-1a2b3c4d5e6f7a8b']);
  assert.equal(machines.count, 0); assert.equal(machines.words, ''); assert.equal(machines.prefix, null);
  // Under 3 branches, or under 60%: no trait.
  assert.equal(branchStyle(['main', 'add-dark-mode', 'fix_login']).words, '');
  assert.equal(branchStyle(['main', 'a-b', 'c_d', 'e_f', 'g-h']).words, '');
  assert.equal(branchStyle(['main', 'a-b', 'c-d', 'e_f', 'g-h']).words, 'kebab');
  assert.equal(branchStyle([]).count, 0);
});

test('slugBranch: up to 6 meaningful words in the repo\'s style, a dated fallback, prefixes when the repo uses them', () => {
  const words = 'Please add a dark mode to the settings page';
  assert.equal(slugBranch(words, { words: 'kebab' }), 'add-dark-mode-settings-page');
  assert.equal(slugBranch(words, { words: 'snake' }), 'add_dark_mode_settings_page');
  assert.equal(slugBranch(words, { words: 'camel' }), 'addDarkModeSettingsPage');
  assert.equal(slugBranch(words, { words: 'kebab', prefix: true, prefixes: ['feature', 'fix'] }), 'feature/add-dark-mode-settings-page');
  assert.equal(slugBranch(words, null), 'add-dark-mode-settings-page');
  assert.match(slugBranch('', null), /^ai-changes-\d{8}$/);
  assert.match(slugBranch('the and of please', null), /^ai-changes-\d{8}$/);
  assert.equal(slugBranch('one two three four five six seven eight', null).split('-').length, 6);
  assert.ok(validBranchName(slugBranch('a "quoted" [odd] name: with chars!', null)));
});

test('branchProblem: invalid refs and existing names never pass; a style miss is one sentence with examples', () => {
  const style = branchStyle(['main', 'add-dark-mode', 'fix-login-bug', 'update-readme']);
  for (const bad of ['bad name', 'a..b', 'x~y', '-lead', 'a.lock', 'feat//x', 'a^b', 'a:b', 'a?b', 'a*b', 'a[b', 'a\\b', '', 'x@{y}', 'end.', '.hidden/x']) {
    assert.match(branchProblem(bad, { style, existing: [] }), /not a valid git branch name/);
  }
  assert.match(branchProblem('add-dark-mode', { style, existing: ['add-dark-mode'] }), /already exists/);
  const miss = branchProblem('add_dark_mode', { style, existing: [] });
  assert.match(miss, /does not look like this repo's other branches/);
  assert.match(miss, /add-dark-mode/); // the examples are in it
  assert.equal(branchProblem('add-light-mode', { style, existing: [] }), '');
  const prefixed = branchStyle(['main', 'feature/a-b', 'feature/c-d', 'bugfix/e-f']);
  assert.match(branchProblem('no-prefix-here', { style: prefixed, existing: [] }), /does not look like/);
  assert.equal(branchProblem('feature/no-prefix-here', { style: prefixed, existing: [] }), '');
  assert.equal(branchProblem('anything-goes', { style: branchStyle(['main']), existing: [] }), ''); // no style yet
});

// ---------------------------------------------------------------- turnFlags (public/integrity.js)
test('turnFlags: allowMain and allowUntested from the user\'s words, in six languages, never from a negation', () => {
  for (const t of ['commit it to main', 'work directly on main', 'no new branch', 'just push to main', "don't create a new branch", 'commit langsung ke main', 'tanpa branch baru', 'directamente a main', 'sin nueva rama', 'directement sur main', 'sans nouvelle branche', 'direkt auf main', 'ohne neuen Branch', 'direto na main', 'sem novo branch']) {
    assert.equal(turnFlags(t).allowMain, true, t);
  }
  for (const t of ['fix main.js', 'update main.js', 'the main page is broken', "don't work directly on main", 'never commit to main', 'do not push to main', 'avoid working on main']) {
    assert.equal(turnFlags(t).allowMain, false, t);
  }
  for (const t of ['commit anyway', 'skip the tests', 'without running the tests', "don't run the tests", 'tests are not needed', 'go ahead untested', 'lewati tes', 'tanpa tes', 'omite las pruebas', 'sin pruebas', 'ignore les tests', 'sans les tests', 'überspringe die Tests', 'ohne Tests', 'pule os testes', 'sem testes']) {
    assert.equal(turnFlags(t).allowUntested, true, t);
  }
  for (const t of ["don't skip the tests", 'do not skip the tests', 'never skip the tests', 'fix the failing tests', 'run the tests', 'the tests are failing']) {
    assert.equal(turnFlags(t).allowUntested, false, t);
  }
  assert.equal(turnFlags('x'.repeat(400)).asked.length, 300);
  assert.equal(turnFlags('commit it to main').asked, 'commit it to main');
});

// ---------------------------------------------------------------- reading a shell line (lib/gitflow.js)
test('gitCommandActs: commit/push/PR acts through separators, quotes, -C, .exe and the PowerShell call operator', () => {
  const kinds = (c) => gitCommandActs(c).map((a) => a.kind);
  assert.deepEqual(kinds('git commit -m "x"'), ['commit']);
  assert.deepEqual(kinds('git -C sub commit -m x'), ['commit']);
  assert.equal(gitCommandActs('git -C sub commit')[0].dir, 'sub');
  assert.deepEqual(kinds('npm test && git commit -m "a; b"'), ['commit']); // the ";" in the message is not a separator
  assert.deepEqual(kinds('git.exe push'), ['push']);
  assert.deepEqual(kinds('& "C:\\Program Files\\GitHub CLI\\gh.exe" pr create --title x'), ['pr']);
  assert.deepEqual(kinds('glab mr create --title x'), ['mr']);
  assert.deepEqual(kinds('git add -A; git commit -m x\ngit push'), ['commit', 'push']);
  assert.deepEqual(kinds('git commit --dry-run -m x'), ['commit']);
  assert.equal(gitCommandActs('git commit --dry-run')[0].dry, true);
  assert.equal(gitCommandActs('git commit --help')[0].dry, true);
  assert.deepEqual(kinds('git status'), []);
  assert.deepEqual(kinds('echo "git commit"'), []);
  assert.deepEqual(kinds('gh pr list'), []);
  assert.deepEqual(kinds('powershell -Command "git commit -m x"'), ['commit']);
  assert.deepEqual(kinds('bash -c "git push && gh pr create"'), ['push', 'pr']);
  assert.deepEqual(kinds('FOO=bar git commit -m x'), ['commit']);
  assert.deepEqual(shellSegments('a && b; c | d\ne'), ['a', 'b', 'c', 'd', 'e']);
});

// ---------------------------------------------------------------- suiteOf / isFullSuite (lib/testgate.js)
test('suiteOf: the project\'s own full-suite command, by lockfile and project kind; none when there are no tests', async () => {
  const dir = path.join(tmp, 'suites'); fs.mkdirSync(dir, { recursive: true });
  const mk = async (name, files) => { const d = path.join(dir, name); fs.mkdirSync(d, { recursive: true }); for (const [f, t] of Object.entries(files)) put(d, f, t); return d; };
  const npm = await mk('npm', { 'package.json': JSON.stringify({ scripts: { test: 'node --test scripts/checks/' } }) });
  assert.deepEqual(await suiteOf(npm), { command: 'npm test', kind: 'npm', script: 'node --test scripts/checks/' });
  const pnpm = await mk('pnpm', { 'package.json': JSON.stringify({ scripts: { test: 'vitest run' } }), 'pnpm-lock.yaml': '' });
  assert.equal((await suiteOf(pnpm)).command, 'pnpm test');
  const yarn = await mk('yarn', { 'package.json': JSON.stringify({ scripts: { test: 'jest' } }), 'yarn.lock': '' });
  assert.equal((await suiteOf(yarn)).command, 'yarn test');
  const bun = await mk('bun', { 'package.json': JSON.stringify({ scripts: { test: 'bun test' } }), 'bun.lock': '' });
  assert.equal((await suiteOf(bun)).command, 'bun test');
  const placeholder = await mk('placeholder', { 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }) });
  assert.equal(await suiteOf(placeholder), null);
  assert.equal((await suiteOf(await mk('pytest', { 'pytest.ini': '[pytest]' }))).command, 'pytest');
  assert.equal((await suiteOf(await mk('pyproject', { 'pyproject.toml': '[tool.pytest.ini_options]\naddopts = "-v"' }))).command, 'pytest');
  assert.equal((await suiteOf(await mk('pytestdir', { 'tests/test_a.py': 'def test_a(): pass' }))).command, 'pytest');
  assert.equal((await suiteOf(await mk('cargo', { 'Cargo.toml': '[package]' }))).command, 'cargo test');
  assert.equal((await suiteOf(await mk('go', { 'go.mod': 'module x', 'a_test.go': 'package x' }))).command, 'go test ./...');
  assert.equal(await suiteOf(await mk('gonotest', { 'go.mod': 'module x' })), null);
  assert.equal((await suiteOf(await mk('dotnet', { 'MyTests.csproj': '<Project />' }))).command, 'dotnet test');
  assert.equal((await suiteOf(await mk('maven', { 'pom.xml': '<project />' }))).command, 'mvn test');
  assert.equal((await suiteOf(await mk('gradle', { 'build.gradle': '' }))).command, 'gradle test');
  assert.equal((await suiteOf(await mk('make', { 'Makefile': 'test:\n\tpytest\n' }))).command, 'make test');
  assert.equal(await suiteOf(await mk('empty', {})), null);
});

test('isFullSuite: the whole suite with harmless flags; a file, folder or name filter never counts', () => {
  const suite = { command: 'npm test', kind: 'npm', script: 'node --test scripts/checks/' };
  for (const c of ['npm test', 'npm run test', 'npm t', 'npm test -- --test-concurrency=4', 'npm test -- --test-reporter=spec', 'npm test -- -v', 'npm ci && npm test', 'node --test scripts/checks/', 'node --test scripts/checks/ -v', 'node --test scripts/checks/ --test-concurrency=4']) {
    assert.equal(isFullSuite(c, suite), true, c);
  }
  for (const c of ['npm test -- --grep login', 'npm test -- -t login', 'npm test test/a.test.js', 'npm test scripts/checks/one.test.mjs', 'node --test scripts/checks/one.test.mjs', 'npm run test:unit', 'echo npm test', 'npm test -- --testPathPattern=x', '']) {
    assert.equal(isFullSuite(c, suite), false, c);
  }
  const py = { command: 'pytest', kind: 'pytest' };
  assert.equal(isFullSuite('pytest', py), true);
  assert.equal(isFullSuite('pytest -v', py), true);
  assert.equal(isFullSuite('pytest -k login', py), false);
  assert.equal(isFullSuite('pytest tests/test_a.py', py), false);
  const yarn = { command: 'yarn test', kind: 'yarn', script: 'jest' };
  assert.equal(isFullSuite('yarn test', yarn), true);
  assert.equal(isFullSuite('jest --coverage', yarn), false); // --coverage is not on the harmless list
  assert.equal(isFullSuite('npm test', null), false);
});

// ---------------------------------------------------------------- lib/gitflow.js with real repos
test('defaultBranch: origin/HEAD first, then main/master/trunk/develop, then init.defaultBranch', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'defbranch'); const origin = path.join(tmp, 'defbranch-origin');
  initRepo(repo, { bareOrigin: origin });
  put(repo, 'a.txt', 'a'); commitAll(repo, 'first');
  assert.equal(await defaultBranch(repo), 'main');
  gitRun(repo, ['push', '-q', '-u', 'origin', 'main']);
  gitRun(repo, ['remote', 'set-head', 'origin', 'main']);
  assert.equal(await defaultBranch(repo), 'main'); // origin/HEAD now set
  const custom = path.join(tmp, 'defcustom');
  initRepo(custom, { branch: 'custom' });
  put(custom, 'a.txt', 'a'); commitAll(custom, 'first');
  gitRun(custom, ['config', 'init.defaultBranch', 'primary']);
  assert.equal(await defaultBranch(custom), 'primary');
  assert.equal(await repoRootOf(path.join(tmp, 'not-a-repo')), '');
});

test('ensureWorkBranch: dirty main carried over, named from the user\'s words in the repo\'s style, recorded', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'work1');
  initRepo(repo);
  put(repo, 'a.txt', 'one'); commitAll(repo, 'first');
  put(repo, 'a.txt', 'uncommitted'); // dirty main
  const made = await ensureWorkBranch({ file: path.join(repo, 'new.txt'), chat: 'c1', asked: 'Please add a dark mode' });
  assert.ok(made); assert.equal(made.from, 'main'); assert.equal(made.name, 'add-dark-mode');
  assert.equal(headOf(repo), 'add-dark-mode');
  assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'uncommitted', 'the dirty change came along');
  const rec = JSON.parse(fs.readFileSync(path.join(process.env.COMEDY_DATA, 'gitflow.json'), 'utf8')).find((r) => r.branch === 'add-dark-mode');
  assert.ok(rec); assert.equal(rec.named, false); assert.equal(rec.base, 'main'); assert.ok(rec.baseSha); assert.equal(rec.chat, 'c1');
  const info = await branchInfo(repo);
  assert.equal(info.isRepo, true); assert.equal(info.branch, 'add-dark-mode'); assert.equal(info.base, 'main');
  assert.equal(info.onDefault, false); assert.equal(info.auto, true); assert.equal(info.named, false);
  assert.equal(info.pushed, false); assert.equal(info.dirty, true); assert.ok(info.suggestion);
  // Already on another branch: stay there.
  assert.equal(await ensureWorkBranch({ file: path.join(repo, 'b.txt'), asked: 'another thing' }), null);
  assert.equal(headOf(repo), 'add-dark-mode');
  // A second repo keeps its own record; the newest 500 are kept.
  const info2 = await branchInfo(path.join(tmp, 'defbranch'));
  assert.equal(info2.auto, false); assert.equal(info2.named, true);
});

test('ensureWorkBranch: prefix style and kebab style names, unique with -2, one at a time per repo', { skip: !hasGit && 'no git' }, async () => {
  const prefixed = path.join(tmp, 'work-prefix');
  initRepo(prefixed);
  put(prefixed, 'a.txt', 'a'); commitAll(prefixed, 'first');
  for (const b of ['feature/a-b', 'feature/c-d', 'bugfix/e-f']) gitRun(prefixed, ['branch', b]);
  const made = await ensureWorkBranch({ cwd: prefixed, asked: 'add dark mode' });
  assert.equal(made.name, 'feature/add-dark-mode');
  const kebab = path.join(tmp, 'work-kebab');
  initRepo(kebab);
  put(kebab, 'a.txt', 'a'); commitAll(kebab, 'first');
  for (const b of ['add-dark-mode', 'fix-login-bug', 'update-readme']) gitRun(kebab, ['branch', b]);
  const made2 = await ensureWorkBranch({ cwd: kebab, asked: 'add dark mode' });
  assert.equal(made2.name, 'add-dark-mode-2', 'the existing name is taken: -2');
  // Two parallel writes into one repo on main: one branch, not two.
  const race = path.join(tmp, 'work-race');
  initRepo(race);
  put(race, 'a.txt', 'a'); commitAll(race, 'first');
  const [a, b] = await Promise.all([ensureWorkBranch({ cwd: race, asked: 'first thing' }), ensureWorkBranch({ cwd: race, asked: 'second thing' })]);
  assert.ok((a && !b) || (!a && b), 'exactly one of the two made the branch');
  assert.equal(localBranches(race).length, 2); // main + one new
});

test('ensureWorkBranch: nothing for no repo, unborn, detached, merge in progress, ignored file, allowMain, disabled, ssh', { skip: !hasGit && 'no git' }, async () => {
  const plain = path.join(tmp, 'plain-folder'); fs.mkdirSync(plain, { recursive: true });
  assert.equal(await ensureWorkBranch({ cwd: plain }), null);
  const unborn = path.join(tmp, 'unborn');
  initRepo(unborn);
  put(unborn, 'a.txt', 'a');
  assert.equal(await ensureWorkBranch({ cwd: unborn, asked: 'x' }), null);
  assert.equal(symbolicHead(unborn), 'main', 'the unborn repo is untouched');
  const repo = path.join(tmp, 'work-skip');
  initRepo(repo);
  put(repo, 'a.txt', 'a'); commitAll(repo, 'first');
  gitRun(repo, ['checkout', '-q', '--detach']);
  assert.equal(await ensureWorkBranch({ cwd: repo }), null);
  gitRun(repo, ['checkout', '-q', 'main']);
  // A merge in progress (conflict): left alone.
  gitRun(repo, ['checkout', '-q', '-b', 'other']);
  put(repo, 'a.txt', 'other side'); commitAll(repo, 'other');
  gitRun(repo, ['checkout', '-q', 'main']);
  put(repo, 'a.txt', 'main side'); commitAll(repo, 'main side');
  const merge = spawnSync('git', ['merge', 'other'], { cwd: repo, encoding: 'utf8', windowsHide: true });
  assert.notEqual(merge.status, 0); // conflicted
  assert.equal(await ensureWorkBranch({ cwd: repo }), null);
  gitRun(repo, ['merge', '--abort']);
  // A git-ignored target: not the user's work.
  put(repo, '.gitignore', 'ignored.txt\n'); commitAll(repo, 'ignore');
  assert.equal(await ensureWorkBranch({ file: path.join(repo, 'ignored.txt') }), null);
  assert.equal(headOf(repo), 'main');
  // The user's own words, the setting, and remote workspaces.
  assert.equal(await ensureWorkBranch({ cwd: repo, turn: { allowMain: true } }), null);
  assert.equal(await ensureWorkBranch({ cwd: repo, enabled: false }), null);
  assert.equal(await ensureWorkBranch({ cwd: 'ssh://host/repo' }), null);
  assert.equal(headOf(repo), 'main');
});

test('ensureWorkBranch: the file\'s own repo, not the chat folder that is a parent of several', { skip: !hasGit && 'no git' }, async () => {
  const parent = path.join(tmp, 'parent');
  const childA = path.join(parent, 'childA'); const childB = path.join(parent, 'childB');
  initRepo(childA); initRepo(childB);
  put(childA, 'a.txt', 'a'); commitAll(childA, 'first');
  put(childB, 'b.txt', 'b'); commitAll(childB, 'first');
  const made = await ensureWorkBranch({ file: path.join(childA, 'new.txt'), asked: 'change child alpha' });
  assert.ok(made);
  assert.equal(headOf(childA), 'change-child-alpha');
  assert.equal(headOf(childB), 'main', 'the other repo is untouched');
  assert.equal(await repoRootOf(parent), '', 'the parent itself is no repo');
});

test('renameBranch: refused for invalid/existing/style-miss names, forced for a style miss, marked named; pushed keeps the old name on the remote', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'rename1'); const origin = path.join(tmp, 'rename1-origin');
  initRepo(repo, { bareOrigin: origin });
  put(repo, 'a.txt', 'a'); commitAll(repo, 'first');
  for (const b of ['add-dark-mode', 'fix-login-bug', 'update-readme']) gitRun(repo, ['branch', b]);
  gitRun(repo, ['checkout', '-q', '-b', 'ai-changes-20260101']);
  await assert.rejects(renameBranch(repo, { to: 'bad name' }), /not a valid git branch name/);
  await assert.rejects(renameBranch(repo, { to: 'add-dark-mode' }), /already exists/);
  await assert.rejects(renameBranch(repo, { to: 'snake_name_here' }), /does not look like/);
  await assert.rejects(renameBranch(repo, { to: 'bad name', force: true }), /not a valid git branch name/, 'force never allows an invalid name');
  await assert.rejects(renameBranch(repo, { to: 'add-dark-mode', force: true }), /already exists/, 'force never allows an existing name');
  const forced = await renameBranch(repo, { to: 'snake_name_here', force: true });
  assert.equal(forced.branch, 'snake_name_here');
  gitRun(repo, ['branch', '-m', 'snake_name_here', 'ai-changes-20260101']);
  const ok = await renameBranch(repo, { to: 'name-the-branch' });
  assert.equal(ok.branch, 'name-the-branch'); assert.equal(ok.pushed, false); assert.equal(ok.note, '');
  assert.equal(headOf(repo), 'name-the-branch');
  // Pushed: the upstream goes, the old name stays on the remote, and the note says the PR closes on GitHub.
  gitRun(repo, ['push', '-q', '-u', 'origin', 'name-the-branch']);
  assert.equal((await branchInfo(repo)).pushed, true);
  const pushed = await renameBranch(repo, { to: 'final-name' });
  assert.equal(pushed.pushed, true);
  assert.match(pushed.note, /still on the remote/);
  assert.match(pushed.note, /closes that PR on GitHub/);
  const up = spawnSync('git', ['rev-parse', '--abbrev-ref', '@{upstream}'], { cwd: repo, encoding: 'utf8', windowsHide: true });
  assert.notEqual(up.status, 0, 'the upstream is unset');
  assert.ok(gitRun(origin, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']).includes('name-the-branch'), 'the old name is still on the remote');
});

// ---------------------------------------------------------------- lib/testgate.js with real repos
test('gateProblem: refused with no run, after a failed run, after a later edit; allowed after a green run and after the commit itself', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'gate1');
  initRepo(repo);
  put(repo, 'package.json', JSON.stringify({ name: 'gate1', scripts: { test: 'node test.mjs' } }));
  put(repo, 'test.mjs', 'process.exit(0);');
  commitAll(repo, 'first');
  const suite = await suiteOf(repo);
  assert.equal(suite.command, 'npm test');
  assert.match(await gateProblem({ root: repo }), /has not run since the last change/);
  assert.match(await gateProblem({ root: repo }), /npm test/);
  assert.match(await gateProblem({ root: repo }), /manage_task/);
  assert.match(await gateProblem({ root: repo }), /sleep_timer/);
  // A failed full run: fix and run again; the user's own yes lets it through.
  await recordRun({ root: repo, command: 'npm test', code: 1 });
  assert.match(await gateProblem({ root: repo }), /failed with exit code 1/);
  assert.match(await gateProblem({ root: repo }), /ask_user/);
  assert.equal(await gateProblem({ root: repo, turn: { allowUntested: true } }), '');
  // A green run on this tree: allowed; the commit itself does not change the tree, so it stays allowed.
  put(repo, 'feature.txt', 'x');
  await recordRun({ root: repo, command: 'npm test', code: 0 });
  assert.equal(await gateProblem({ root: repo }), '');
  const t1 = await treeHash(repo);
  commitAll(repo, 'a commit');
  assert.equal(await treeHash(repo), t1, 'the commit leaves the working tree content the same');
  assert.equal(await gateProblem({ root: repo }), '');
  // A later edit: a new run is needed.
  put(repo, 'test.mjs', 'process.exit(0); // changed');
  assert.match(await gateProblem({ root: repo }), /has not run since the last change/);
  // No suite in the project: no gate.
  const noSuite = path.join(tmp, 'gate-nosuite');
  initRepo(noSuite);
  put(noSuite, 'a.txt', 'a'); commitAll(noSuite, 'first');
  assert.equal(await gateProblem({ root: noSuite }), '');
  assert.ok(runsFor(repo).length >= 2);
});

// ---------------------------------------------------------------- the server's tool wrappers
test('write_file into a repo on main: a new branch, the note for the model, meta.branch for the page', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'srv-write');
  initRepo(repo);
  put(repo, 'a.txt', 'a'); commitAll(repo, 'first');
  const r = await srv.tools.write_file({ path: 'feature.txt', content: 'new\n' }, repo, turnCtx({ asked: 'add a feature' }));
  assert.match(textOf(r), /Comedy Harness: this repo was on main, so the work goes on the new branch add-feature/);
  assert.match(textOf(r), /rename_branch before a pull request/);
  assert.deepEqual(r.meta.branch, { name: 'add-feature', from: 'main', created: true });
  assert.equal(headOf(repo), 'add-feature');
  // The next write stays on the branch: no second note.
  const r2 = await srv.tools.edit_file({ path: 'feature.txt', old_string: 'new', new_string: 'newer' }, repo, turnCtx());
  assert.doesNotMatch(textOf(r2), /new branch/);
  assert.equal(headOf(repo), 'add-feature');
  // allowMain: the work stays on main.
  const repo2 = path.join(tmp, 'srv-write-main');
  initRepo(repo2);
  put(repo2, 'a.txt', 'a'); commitAll(repo2, 'first');
  const r3 = await srv.tools.write_file({ path: 'f.txt', content: 'x' }, repo2, turnCtx({ allowMain: true }));
  assert.doesNotMatch(textOf(r3), /new branch/);
  assert.equal(headOf(repo2), 'main');
  // An unborn repo is untouched.
  const repo3 = path.join(tmp, 'srv-write-unborn');
  initRepo(repo3);
  const r4 = await srv.tools.write_file({ path: 'f.txt', content: 'x' }, repo3, turnCtx());
  assert.doesNotMatch(textOf(r4), /new branch/);
  assert.equal(symbolicHead(repo3), 'main');
});

test('git commit through run_command: refused with no run / after a failed run / after a later edit, allowed after a green run', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'srv-commit');
  initRepo(repo);
  put(repo, 'package.json', JSON.stringify({ name: 'srv-commit', scripts: { test: 'node test.mjs' } }));
  put(repo, 'test.mjs', 'process.exit(0);');
  commitAll(repo, 'first');
  await srv.tools.write_file({ path: 'feature.txt', content: 'x' }, repo, turnCtx());
  await assert.rejects(srv.tools.run_command({ command: 'git commit -m "x"' }, repo, turnCtx()), /full test suite has not run/);
  // A narrowed run does not count.
  const narrowed = await srv.tools.run_command({ command: 'npm test -- --test-name-pattern=x' }, repo, turnCtx());
  assert.match(textOf(narrowed), /\[exit code/);
  await assert.rejects(srv.tools.run_command({ command: 'git commit -m "x"' }, repo, turnCtx()), /full test suite has not run/);
  // The full green run, then add + commit.
  const run = await srv.tools.run_command({ command: 'npm test' }, repo, turnCtx());
  assert.match(textOf(run), /\[exit code 0\]/);
  await srv.tools.run_command({ command: 'git add -A' }, repo, turnCtx());
  const commit = await srv.tools.run_command({ command: 'git commit -m "add feature"' }, repo, turnCtx());
  assert.match(textOf(commit), /\[exit code 0\]/, textOf(commit));
  // The same tree stays passed after the commit; a later edit needs a new run.
  assert.equal(await gateProblem({ root: repo }), '');
  put(repo, 'feature.txt', 'changed later');
  await assert.rejects(srv.tools.run_command({ command: 'git commit -m "y"' }, repo, turnCtx()), /full test suite has not run/);
  // A failed run refuses with the fix-and-rerun message; the user\'s yes lets it through.
  put(repo, 'test.mjs', 'process.exit(1);');
  const failed = await srv.tools.run_command({ command: 'npm test' }, repo, turnCtx());
  assert.match(textOf(failed), /\[exit code 1\]/);
  await assert.rejects(srv.tools.run_command({ command: 'git commit -m "z"' }, repo, turnCtx()), /failed with exit code 1/);
  const allowed = await srv.tools.run_command({ command: 'git commit -m "z"' }, repo, turnCtx({ allowUntested: true }));
  assert.doesNotMatch(textOf(allowed), /full test suite/);
  // The user's own shell escape (ctx.structured) is never gated.
  const own = await srv.tools.run_command({ command: 'git commit -m "own"' }, repo, { structured: true });
  assert.doesNotMatch(textOf(own), /full test suite/);
  // --dry-run is not a commit.
  const dry = await srv.tools.run_command({ command: 'git commit --dry-run' }, repo, turnCtx());
  assert.doesNotMatch(textOf(dry), /full test suite/);
});

test('a background full suite (manage_task start) is recorded at its close and opens the commit gate', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'srv-bg');
  initRepo(repo);
  put(repo, 'package.json', JSON.stringify({ name: 'srv-bg', scripts: { test: 'node test.mjs' } }));
  put(repo, 'test.mjs', 'process.exit(0);');
  commitAll(repo, 'first');
  await srv.tools.write_file({ path: 'feature.txt', content: 'x' }, repo, turnCtx());
  const started = await srv.tools.manage_task({ action: 'start', command: 'npm test' }, repo, turnCtx());
  const id = /task_[a-z0-9_]+/.exec(textOf(started))?.[0];
  assert.ok(id, textOf(started));
  let done = false;
  for (let i = 0; i < 60 && !done; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const st = await srv.tools.manage_task({ action: 'status', task_id: id }, repo, turnCtx());
    done = /\[(done|error)\]/.test(textOf(st));
  }
  assert.ok(done, 'the background suite finished');
  let rec = null; // the close handler records with the tree at its end: a moment after the status flips
  for (let i = 0; i < 20 && !rec; i++) { rec = runsFor(repo).find((r) => r.via === 'task'); if (!rec) await new Promise((r) => setTimeout(r, 500)); }
  assert.ok(rec, 'the background run is recorded');
  assert.equal(rec.code, 0);
  assert.equal(await gateProblem({ root: repo }), '');
  // manage_task start with a git commit is gated too.
  const repo2 = path.join(tmp, 'srv-bg-commit');
  initRepo(repo2);
  put(repo2, 'package.json', JSON.stringify({ name: 'srv-bg-commit', scripts: { test: 'node test.mjs' } }));
  put(repo2, 'test.mjs', 'process.exit(0);');
  commitAll(repo2, 'first');
  await assert.rejects(srv.tools.manage_task({ action: 'start', command: 'git commit -m x' }, repo2, turnCtx()), /full test suite has not run/);
});

test('push and PR refused before the rename; the default branch refused without allowMain; rename_branch names it', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'srv-push'); const origin = path.join(tmp, 'srv-push-origin');
  initRepo(repo, { bareOrigin: origin });
  put(repo, 'a.txt', 'a'); commitAll(repo, 'first');
  const w = await srv.tools.write_file({ path: 'feature.txt', content: 'x' }, repo, turnCtx({ asked: 'add a feature' }));
  const branch = w.meta.branch.name;
  // Push of the unnamed harness branch: refused, with the way out.
  await assert.rejects(srv.tools.run_command({ command: `git push -u origin ${branch}` }, repo, turnCtx()), /rename_branch/);
  // gh pr create / glab mr create: refused the same way (the gate speaks before the CLI would run).
  await assert.rejects(srv.tools.run_command({ command: 'gh pr create --title x --body y' }, repo, turnCtx()), /rename_branch/);
  await assert.rejects(srv.tools.run_command({ command: 'glab mr create --title x' }, repo, turnCtx()), /rename_branch/);
  // rename_branch without name: the current branch, the style and a suggestion.
  const infoText = textOf(await srv.tools.rename_branch({}, repo, turnCtx()));
  assert.match(infoText, /Current branch: add-feature/);
  assert.match(infoText, /Suggested name:/);
  // The rename, then the push goes through.
  const renamed = await srv.tools.rename_branch({ name: 'feature/add-a-feature' }, repo, turnCtx());
  assert.match(textOf(renamed), /Renamed add-feature to feature\/add-a-feature/);
  assert.equal((await branchInfo(repo)).named, true);
  const push = await srv.tools.run_command({ command: 'git push -u origin feature/add-a-feature' }, repo, turnCtx());
  assert.match(textOf(push), /\[exit code 0\]/, textOf(push));
  // A pushed branch needs the user's OK to rename again (the approval asks; the tool is the backstop).
  await assert.rejects(srv.tools.rename_branch({ name: 'feature/another-name' }, repo, turnCtx()), /needs the user's OK/);
  const okRename = await srv.tools.rename_branch({ name: 'feature/another-name' }, repo, { ...turnCtx(), approved: true });
  assert.match(textOf(okRename), /still on the remote/);
  // Pushing the default branch: refused without the user's words, allowed with them.
  const repo2 = path.join(tmp, 'srv-push-main'); const origin2 = path.join(tmp, 'srv-push-main-origin');
  initRepo(repo2, { bareOrigin: origin2 });
  put(repo2, 'a.txt', 'a'); commitAll(repo2, 'first');
  await assert.rejects(srv.tools.run_command({ command: 'git push' }, repo2, turnCtx()), /default branch/);
  const mainPush = await srv.tools.run_command({ command: 'git push -u origin main' }, repo2, turnCtx({ allowMain: true }));
  assert.match(textOf(mainPush), /\[exit code 0\]/, textOf(mainPush));
});

test('github_prs create: refused for an unnamed harness branch and from the default branch (before any network)', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'srv-pr');
  initRepo(repo);
  put(repo, 'a.txt', 'a'); commitAll(repo, 'first');
  gitRun(repo, ['remote', 'add', 'origin', 'https://github.com/test/repo.git']); // parsed only; the gate speaks first
  await srv.tools.write_file({ path: 'feature.txt', content: 'x' }, repo, turnCtx());
  await assert.rejects(srv.tools.github_prs({ action: 'create', title: 'x', body: 'y' }, repo, turnCtx()), /rename_branch/);
  const repo2 = path.join(tmp, 'srv-pr-main');
  initRepo(repo2);
  put(repo2, 'a.txt', 'a'); commitAll(repo2, 'first');
  gitRun(repo2, ['remote', 'add', 'origin', 'https://github.com/test/repo2.git']);
  await assert.rejects(srv.tools.github_prs({ action: 'create', title: 'x' }, repo2, turnCtx()), /default branch/);
  // forge_prs delegates to github_prs for a GitHub remote: the same gate.
  await assert.rejects(srv.tools.forge_prs({ action: 'create', title: 'x' }, repo2, turnCtx()), /default branch/);
});

test('rename_branch approval: a local branch runs freely, a pushed one asks (public/approval.js)', () => {
  assert.ok(EXTRA_TOOL_DEFS.some((t) => t.name === 'rename_branch'));
  const base = { preset: 'workspace', externalFiles: 'ask', inside: () => true, inAdded: () => false };
  assert.equal(approvalDecision({ name: 'rename_branch', args: { name: 'x' } }, { ...base, renamePushed: false }), 'run');
  assert.equal(approvalDecision({ name: 'rename_branch', args: { name: 'x' } }, { ...base, renamePushed: true }), 'ask');
  assert.equal(approvalDecision({ name: 'rename_branch', args: { name: 'x' } }, { ...base, renamePushed: true, preset: 'all' }), 'run');
});

// ---------------------------------------------------------------- public/prflow.js and the turn loop
const jobCtx = (over = {}) => ({ mode: 'agent', helper: false, automation: false, folder: true, canTools: true, tools: ['write_file', 'edit_file', 'run_command'], weak: false, light: false, quiet: false, final: false, asked: 'fix the bug', ...over });
const writeCall = { id: 'w1', name: 'write_file', args: { path: 'feature.txt' }, content: 'Created feature.txt', ok: true };
const branchInfoFixture = { isRepo: true, root: 'C:/repo', branch: 'add-feature', base: 'main', onDefault: false, auto: true, named: false, pushed: false, ahead: 1, dirty: true, remote: 'https://github.com/x/y.git', style: branchStyle(['main', 'feature/a-b', 'feature/c-d', 'bugfix/e-f']), suggestion: 'feature/add-feature' };

test('prAskDue: after a job that changed a repo with a remote, on a non-default branch; not when the user already spoke', () => {
  assert.equal(prAskDue(jobCtx(), [writeCall], branchInfoFixture, 'fix the bug'), true);
  assert.equal(prAskDue(jobCtx({ helper: true }), [writeCall], branchInfoFixture, 'fix the bug'), false);
  assert.equal(prAskDue(jobCtx({ automation: true }), [writeCall], branchInfoFixture, 'fix the bug'), false);
  assert.equal(prAskDue(jobCtx({ mode: 'chat' }), [writeCall], branchInfoFixture, 'fix the bug'), false);
  assert.equal(prAskDue(jobCtx(), [], branchInfoFixture, 'fix the bug'), false);
  assert.equal(prAskDue(jobCtx(), [writeCall], { ...branchInfoFixture, remote: '' }, 'fix the bug'), false);
  assert.equal(prAskDue(jobCtx(), [writeCall], { ...branchInfoFixture, onDefault: true }, 'fix the bug'), false);
  assert.equal(prAskDue(jobCtx(), [writeCall], { ...branchInfoFixture, isRepo: false }, 'fix the bug'), false);
  assert.equal(prAskDue(jobCtx(), [writeCall], branchInfoFixture, 'fix the bug and open a PR'), false);
  assert.equal(prAskDue(jobCtx(), [writeCall], branchInfoFixture, 'create a pull request for this'), false);
  assert.equal(prAskDue(jobCtx(), [writeCall], branchInfoFixture, 'just fix it, no PR'), false);
  assert.equal(prAskDue(jobCtx(), [writeCall], branchInfoFixture, 'tanpa PR'), false);
});

test('prQuestion: the ask_user card spec, by option id; the push form when the branch has an open PR', () => {
  const spec = prQuestion(branchInfoFixture);
  assert.equal(spec.question, PR_QUESTION);
  assert.deepEqual(spec.options.map((o) => o.id), ['pr', 'commit', 'later']);
  assert.deepEqual(spec.options.map((o) => o.label), [PR_OPT_OPEN, PR_OPT_COMMIT, PR_OPT_LATER]);
  assert.equal(spec.options[0].recommended, true);
  assert.ok(spec.options.every((o) => o.description));
  const push = prQuestion({ ...branchInfoFixture, pr: { number: 7 } });
  assert.match(push.question, /Push these changes to pull request #7\?/);
});

test('prFollowUp: the exact steps for a PR, the suite and commit for "Only commit", nothing for "Not now"', () => {
  const info = { ...branchInfoFixture, suite: { command: 'npm test' } };
  const pr = prFollowUp(0, info);
  assert.match(pr, /rename_branch/);
  assert.match(pr, /feature\/add-feature/); // the suggestion
  assert.match(pr, /feature\/a-b/); // the repo's examples
  assert.match(pr, /npm test/);
  assert.match(pr, /manage_task/);
  assert.match(pr, /sleep_timer/);
  assert.match(pr, /git push -u origin <the new branch name>/); // the rename comes first, so the old name is gone by then
  assert.match(pr, /github_prs/);
  assert.match(pr, /forge_prs/);
  assert.match(pr, /link/);
  const commit = prFollowUp(1, info);
  assert.match(commit, /npm test/);
  assert.match(commit, /git commit/);
  assert.doesNotMatch(commit, /git push/);
  assert.doesNotMatch(commit, /rename_branch/);
  assert.equal(prFollowUp(2, info), '');
  assert.equal(prFollowUp('later', info), '');
  assert.equal(prFollowUp('pr', info), pr);
  const named = prFollowUp(0, { ...info, named: true });
  assert.doesNotMatch(named, /rename_branch/);
  assert.match(named, /git push -u origin add-feature/);
});

// A minimal surface for the loop (as scripts/checks/turnloop.test.mjs scripted()): the askPr hook is asked once,
// its choice becomes the nudge, and the loop goes again.
function loopHost(replies, { askPr, log = [writeCall] } = {}) {
  const ev = []; let n = 0;
  const host = {
    ev,
    aborted: () => false,
    ctx: () => jobCtx(),
    stepStart: async () => true,
    takeSteer: () => [],
    hasSteer: () => false,
    deliverSteer: () => {},
    tools: () => ({ tools: [{ name: 'write_file' }, { name: 'run_command' }], later: [] }),
    stepNotes: async () => {},
    request: () => [],
    compact: async () => false,
    newReply: () => ({ content: '', toolCalls: [] }),
    replayId: () => '',
    stream: async (reply) => Object.assign(reply, { content: '', toolCalls: [] }, replies[n++] || { content: 'Done.' }),
    isLocal: () => true,
    notice: () => {},
    waitNet: async () => {},
    pause: async () => {},
    busyBudget: () => 60000,
    modelKey: () => 'ollama:m',
    nextModel: async () => null,
    replyEnded: () => {},
    dropReply: () => {},
    leave: () => {},
    repair: () => {},
    activate: () => {},
    fixNames: (x) => x,
    evidence: () => '',
    redo: () => {},
    recallLatest: () => null,
    webOn: () => false,
    localNote: () => '',
    searched: () => false,
    lookup: async () => false,
    commitReply: (r) => ev.push(['reply', r.content]),
    statusOnly: () => {},
    nudge: (text) => ev.push(['nudge', text]),
    appendNote: (r, note) => { r.content += `\n\n${note}`; },
    log: () => log,
    workspace: () => 'C:/repo',
    shipInfo: async () => ({ platform: 'win32', files: [] }),
    workCheck: async () => ({ leftovers: [], verify: null }),
    pageAddress: () => '',
    openTodos: () => [],
    readFile: async () => '',
    review: async () => ({ problems: false }),
    preview: async () => '',
    runHooks: async () => null,
    finishJob: async () => ev.push(['finish']),
    answered: () => false,
    parallelSafe: () => false,
    formTeam: () => {},
    readOnly: () => false,
    runTool: async () => ({ ok: true, output: 'ok' }),
    toolResult: () => {},
    afterGroup: () => {},
    stepLimit: () => {},
    askPr,
  };
  return host;
}

test('the turn loop asks host.askPr once after the Stop hooks; a non-empty follow-up nudges and goes again', async () => {
  let asked = 0;
  const host = loopHost([{ content: 'Done. Changed feature.txt.' }, { content: 'Opened the pull request.' }], {
    askPr: async () => { asked++; return { choice: 0, info: { ...branchInfoFixture, suite: { command: 'npm test' } } }; },
  });
  const t = { maxSteps: 10, asked: 'fix the bug', askedPlain: 'fix the bug', nudges: 6 };
  const { done } = await runTurnLoop(host, t);
  assert.equal(done, true);
  assert.equal(asked, 1, 'once per turn');
  assert.equal(t.prAsked, true);
  const nudges = host.ev.filter((e) => e[0] === 'nudge');
  assert.equal(nudges.length, 1);
  assert.match(nudges[0][1], /rename_branch/);
  assert.match(nudges[0][1], /npm test/);
  // No askPr on the host (the page before the lead wires it, helpers): nothing changes.
  const host2 = loopHost([{ content: 'Done. Changed feature.txt.' }], {});
  delete host2.askPr;
  const r2 = await runTurnLoop(host2, { maxSteps: 10, asked: 'fix the bug', askedPlain: 'fix the bug', nudges: 6 });
  assert.equal(r2.done, true);
  // "Not now": no nudge, the turn ends.
  const host3 = loopHost([{ content: 'Done. Changed feature.txt.' }], { askPr: async () => ({ choice: 2, info: branchInfoFixture }) });
  const r3 = await runTurnLoop(host3, { maxSteps: 10, asked: 'fix the bug', askedPlain: 'fix the bug', nudges: 6 });
  assert.equal(r3.done, true);
  assert.equal(host3.ev.filter((e) => e[0] === 'nudge').length, 0);
});

// ---------------------------------------------------------------- the routes, on a real test server (port 7781)
test('the /api/git/branch-info and /api/git/rename-branch routes', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'routes-repo');
  initRepo(repo);
  put(repo, 'a.txt', 'a'); commitAll(repo, 'first');
  gitRun(repo, ['checkout', '-q', '-b', 'ai-changes-20260101']);
  const data2 = path.join(tmp, 'routes-data');
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, COMEDY_DATA: data2, COMEDY_OUTPUT_DIR: path.join(tmp, 'routes-out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'routes-obs'), COMEDY_PORT: '7781', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0', COMEDY_NO_LISTEN: '' },
  });
  let live = false; let out = '';
  child.stdout.on('data', (d) => { out += d; if (/is live at/.test(out)) live = true; });
  child.stderr.on('data', (d) => { out += d; });
  try {
    for (let i = 0; i < 90 && !live; i++) await new Promise((r) => setTimeout(r, 500));
    assert.ok(live, `the test server started: ${out.slice(-400)}`);
    const headers = { 'x-comedy': '1', 'content-type': 'application/json' }; // every API call carries the app's header
    const info = await (await fetch(`http://127.0.0.1:7781/api/git/branch-info?workspace=${encodeURIComponent(repo)}`, { headers })).json();
    assert.equal(info.isRepo, true);
    assert.equal(info.branch, 'ai-changes-20260101');
    assert.equal(info.base, 'main');
    assert.ok('suite' in info);
    const bad = await (await fetch('http://127.0.0.1:7781/api/git/rename-branch', { method: 'POST', headers, body: JSON.stringify({ workspace: repo, to: 'bad name' }) })).json();
    assert.match(bad.error, /not a valid git branch name/);
    const ok = await (await fetch('http://127.0.0.1:7781/api/git/rename-branch', { method: 'POST', headers, body: JSON.stringify({ workspace: repo, to: 'name-the-branch' }) })).json();
    assert.equal(ok.ok, true);
    assert.equal(ok.branch, 'name-the-branch');
    assert.equal(headOf(repo), 'name-the-branch');
  } finally {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
    else child.kill('SIGKILL');
  }
});

// ---------------------------------------------------------------- what the review found (2026-12-15)
test('a full run only counts when its own exit code is the command\'s: not piped, nothing after it; redirects are fine', () => {
  const suite = { command: 'npm test', kind: 'npm', script: 'node --test scripts/checks' };
  for (const c of ['npm test', 'npm test 2>&1', 'npm test > out.txt 2>&1', 'npm test *>&1', 'cd app && npm test', 'CI=1 npm test', 'node --test --test-concurrency=4 scripts/checks', 'node --test scripts/checks 2>&1']) assert.equal(isFullSuite(c, suite), true, c);
  for (const c of ['npm test | tail -20', 'npm test 2>&1 | Select-Object -Last 20', 'npm test; echo done', 'npm test || true', 'npm test && echo ok', 'node --test scripts/checks/one.test.mjs', 'npm test -- one.test.mjs']) assert.equal(isFullSuite(c, suite), false, c);
  assert.deepEqual(shellSegments('npm test 2>&1 && git commit -m "a & b"'), ['npm test 2>&1', 'git commit -m "a & b"']);
});

test('turnFlags: "main" the word is not main the branch, a PR to main is not work on main, and "without tests" needs a commit beside it', () => {
  for (const t of ['put the button in the main menu', 'write it in the main file', 'work on the main page', 'apply this to main.js', 'open a pull request to main', 'push it and make a PR into main']) assert.equal(turnFlags(t).allowMain, false, t);
  for (const t of ['push this to main please', 'commit it on the main branch', 'work on master, then tell me', 'open a PR later, but no new branch now']) assert.equal(turnFlags(t).allowMain, true, t);
  for (const t of ['find the files without tests', 'this module is untested, add tests', 'Commit saja', 'Only commit', 'Solo hacer commit']) assert.equal(turnFlags(t).allowUntested, false, t);
  for (const t of ['commit it without tests', 'Sin pruebas.', 'push it without running the tests']) assert.equal(turnFlags(t).allowUntested, true, t);
});

test('a suite that ran while the AI changed files counts for nothing; an older green run of the same content still does', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'srv-mid'); initRepo(repo);
  put(repo, 'package.json', JSON.stringify({ name: 'mid', scripts: { test: 'node test.mjs' } }));
  put(repo, 'test.mjs', 'setTimeout(() => process.exit(0), 2500);'); put(repo, 'a.txt', 'one\n'); commitAll(repo, 'first');
  gitRun(repo, ['switch', '-qc', 'own-branch']);
  const start = await srv.tools.manage_task({ action: 'start', command: 'npm test' }, repo, turnCtx());
  const id = /task_[0-9a-f]+/.exec(textOf(start))[0];
  await srv.tools.write_file({ path: 'b.txt', content: 'written while it ran' }, repo, turnCtx());
  for (let i = 0; i < 60; i++) { if (!/status=running|running/i.test(textOf(await srv.tools.manage_task({ action: 'status', task_id: id }, repo, turnCtx())).split('\n')[0])) break; await new Promise((r) => setTimeout(r, 250)); }
  await new Promise((r) => setTimeout(r, 800));
  await assert.rejects(srv.tools.run_command({ command: 'git commit -am "x"' }, repo, turnCtx()), /has not run since the last change/);
  // Green once, changed, and changed back: exactly the content that passed.
  put(repo, 'test.mjs', 'process.exit(0);');
  await srv.tools.run_command({ command: 'npm test 2>&1' }, repo, turnCtx());
  assert.equal(await gateProblem({ root: repo }), '');
  put(repo, 'a.txt', 'two\n'); assert.match(await gateProblem({ root: repo }), /has not run/);
  put(repo, 'a.txt', 'one\n'); assert.equal(await gateProblem({ root: repo }), '');
});

test('a package of its own in a bigger repository: its suite is the one that counts', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'srv-mono'); const pkg = path.join(repo, 'packages', 'app'); initRepo(repo);
  put(repo, 'README.md', '# mono'); put(pkg, 'package.json', JSON.stringify({ name: 'app', scripts: { test: 'node test.mjs' } })); put(pkg, 'test.mjs', 'process.exit(0);'); commitAll(repo, 'first');
  gitRun(repo, ['switch', '-qc', 'own-branch']);
  await srv.tools.write_file({ path: 'x.txt', content: 'x' }, pkg, turnCtx());
  await assert.rejects(srv.tools.run_command({ command: 'git add -A; git commit -m x' }, pkg, turnCtx()), /npm test/);
  await srv.tools.run_command({ command: 'npm test' }, pkg, turnCtx());
  const r = await srv.tools.run_command({ command: 'git add -A; git commit -m x' }, pkg, turnCtx());
  assert.match(textOf(r), /\[exit code 0\]/, textOf(r));
});

test('a branch the AI makes itself is held to the style too; a push to main by its full name is refused; an artifact makes no branch', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'srv-own'); const origin = path.join(tmp, 'srv-own-origin'); initRepo(repo, { bareOrigin: origin });
  put(repo, 'a.txt', 'a'); commitAll(repo, 'first');
  for (const b of ['fix-login', 'add-export', 'plant-photos']) gitRun(repo, ['branch', b]);
  await srv.tools.create_artifact({ title: 'A chart', type: 'markdown', content: '# x' }, repo, turnCtx()).catch(() => {});
  assert.equal(headOf(repo), 'main', 'an artifact is the chat\'s, not the project\'s');
  await srv.tools.run_command({ command: 'git switch -c Feature_New.Thing' }, repo, turnCtx());
  assert.equal(headOf(repo), 'Feature_New.Thing');
  const info = await branchInfo(repo);
  assert.equal(info.auto, true); assert.equal(info.named, false); assert.ok(!info.style.examples.includes('Feature_New.Thing'));
  await assert.rejects(srv.tools.run_command({ command: 'git push -u origin HEAD' }, repo, turnCtx()), /rename_branch/);
  await srv.tools.rename_branch({ name: 'new-thing' }, repo, turnCtx());
  await assert.rejects(srv.tools.run_command({ command: 'git push origin HEAD:main' }, repo, turnCtx()), /default branch/);
  await assert.rejects(srv.tools.run_command({ command: 'git push origin new-thing:refs/heads/main' }, repo, turnCtx()), /default branch/);
  gitRun(repo, ['switch', '-q', 'main']);
  await srv.tools.run_command({ command: 'git checkout -b water-the-roses' }, repo, turnCtx());
  assert.equal((await branchInfo(repo)).named, true, 'it fits the others: nothing to rename');
});

test('pull request steps: after a rename, the commit and push steps name the new branch, not the old one', () => {
  const auto = prFollowUp('pr', { branch: 'add-a-line', auto: true, named: false, suggestion: 'rose-feeding-note' });
  assert.match(auto, /rename_branch/);
  assert.match(auto, /git push -u origin <the new branch name>/);
  assert.doesNotMatch(auto, /git push -u origin add-a-line/);
  assert.match(auto, /Commit the changes on the renamed branch/);
  assert.match(prFollowUp('pr', { branch: 'rose-feeding-note', auto: true, named: true }), /git push -u origin rose-feeding-note\./);
  assert.match(prFollowUp('commit', { branch: 'add-a-line', auto: true, named: false }), /Commit the changes on add-a-line/);
});

test('the suggested name is free, and branches nobody has named yet are no examples of the repo\'s style', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'work-suggest');
  initRepo(repo);
  put(repo, 'a.txt', 'a'); commitAll(repo, 'first');
  for (const b of ['fix_login', 'update_readme', 'new_icons']) gitRun(repo, ['branch', b]);
  const asked = 'write down when every single garden rose wants feeding'; // six words are kept, so a number at the end is cut off
  const one = await ensureWorkBranch({ cwd: repo, asked });
  gitRun(repo, ['switch', 'main']);
  const two = await ensureWorkBranch({ cwd: repo, asked });
  assert.equal(two.name, `${one.name}-2`);
  const info = await branchInfo(repo);
  assert.notEqual(info.suggestion, one.name, 'that name is taken');
  assert.deepEqual([...info.style.examples].sort(), ['fix_login', 'new_icons', 'update_readme']);
  assert.equal(info.style.words, 'snake');
});

test('a push or commit that was refused runs again, word for word, after the rename, the user\'s answer or the suite', async () => {
  for (const unlock of ['rename_branch', 'ask_user', 'run_command', 'manage_task', 'undo_changes']) {
    const holder = {}; let open = false; let runs = 0;
    const push = { id: 'p', name: 'run_command', args: { command: 'git push -u origin HEAD' } };
    const go = () => guardedRun(holder, push, async () => { runs++; return open ? { ok: true, output: 'exit code 0' } : { ok: false, output: 'Error: not yet' }; });
    assert.equal((await go()).ok, false);
    assert.match((await go()).output, /identical command/, 'the same try with nothing changed is not run again');
    assert.equal(runs, 1);
    await guardedRun(holder, { id: 'u', name: unlock, args: { x: 1 } }, async () => { open = true; return { ok: true, output: 'done' }; });
    assert.equal((await go()).ok, true, unlock);
  }
});

// GitHub's Windows and macOS machines found it: their temp folder has a second name (RUNNER~1, /var for /private/var),
// and Git answers with the real one.
test('the same repository under another name (a link, a short Windows name): files changed during a suite still count', { skip: !hasGit && 'no git' }, async () => {
  const real = path.join(tmp, 'srv-linked-real'); const repo = path.join(tmp, 'srv-linked'); initRepo(real);
  put(real, 'package.json', JSON.stringify({ name: 'linked', scripts: { test: 'node test.mjs' } }));
  put(real, 'test.mjs', 'setTimeout(() => process.exit(0), 1500);'); commitAll(real, 'first'); gitRun(real, ['switch', '-qc', 'own-branch']);
  fs.symlinkSync(real, repo, process.platform === 'win32' ? 'junction' : 'dir');
  const run = srv.tools.run_command({ command: 'npm test' }, repo, turnCtx());
  await new Promise((r) => setTimeout(r, 400));
  await srv.tools.write_file({ path: 'b.txt', content: 'written while it ran' }, repo, turnCtx());
  await run;
  const noted = JSON.parse(fs.readFileSync(path.join(process.env.COMEDY_DATA, 'testgate.json'), 'utf8')).filter((r) => /srv-linked/i.test(r.root));
  assert.equal(noted.length, 1, 'the run was written down'); assert.equal(noted[0].tree, '', 'as a test of neither version');
  await assert.rejects(srv.tools.run_command({ command: 'git add -A; git commit -m "x"' }, repo, turnCtx()), /has not run since the last change/);
  // Run under one name, it counts under the other.
  await srv.tools.run_command({ command: 'npm test' }, repo, turnCtx());
  assert.equal(await gateProblem({ root: real }), '');
  assert.equal(await gateProblem({ root: real, cwd: repo }), '');
});
