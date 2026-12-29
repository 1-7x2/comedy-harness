// Regression checks for Bug Sweep Round 2 — Group 5 (builtintools, codemode, coderun, artifactkit, artifactlook, aroundtools, testgate).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createCodeRunner } from '../../lib/coderun.js';
import { buildCatalog, codeHome, codeFs, storeGet, storeSet } from '../../lib/codemode.js';
import { builtinTools } from '../../lib/builtintools.js';
import { tablePage, chartPage, slidesPage } from '../../lib/artifactkit.js';
import { inspectArtifactQuick } from '../../lib/artifactlook.js';
import { createAroundTools } from '../../lib/aroundtools.js';
import { isFullSuite, treeHash } from '../../lib/testgate.js';

const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sweep-r2-g5-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* ok */ } });

test('coderun: child process does not inherit host process.env secrets', { timeout: 30000 }, async () => {
  const key = 'COMEDY_SWEEP_SECRET_TOKEN';
  process.env[key] = 'sk-secret-value-999';
  const runner = createCodeRunner({ nodeBin: () => process.execPath, hostDir: path.join(tmp, 'host-env') });
  try {
    const r = await runner.run('env-test', `setTimeout.constructor('return process.env.${key} || ""')()`, {
      onCall: async () => '',
      timeout: 10000,
    });
    assert.ok(r.ok, r.error);
    assert.equal(r.value, '', `host env secret leaked to run_code: ${r.value}`);
  } finally {
    delete process.env[key];
    runner.stopAll();
  }
});

test('codemode: serversLs/exists reject bogus subpaths, rm protects roots, write handles undefined, storeGet ignores prototype', () => {
  const home = codeHome(path.join(tmp, 'cm-data'), path.join(tmp, 'cm-proj'));
  const cat = () => buildCatalog({ builtins: ['read_file'] });
  assert.equal(codeFs(home, 'exists', { path: 'servers/builtin/nope.js' }, cat), false);
  assert.throws(() => codeFs(home, 'ls', { path: 'servers/builtin/read_file.js' }, cat), /No folder/);
  assert.throws(() => codeFs(home, 'rm', { path: 'workspace' }, cat), /cannot remove|root|folder/i);
  assert.throws(() => codeFs(home, 'rm', { path: 'skills' }, cat), /cannot remove|root|folder/i);
  assert.doesNotThrow(() => codeFs(home, 'write', { path: 'workspace/empty.txt', content: undefined }, cat));
  assert.equal(codeFs(home, 'read', { path: 'workspace/empty.txt' }), '');
  storeSet(home, 'realKey', 42);
  assert.equal(storeGet(home, 'realKey'), 42);
  assert.equal(storeGet(home, 'toString'), undefined);
  assert.equal(storeGet(home, 'constructor'), undefined);
});

test('builtintools: manage_environment set_default throws on unknown name and mcp_resources does not hit wrong server', async () => {
  const settings = { environments: [{ id: 'env1', name: 'Prod', type: 'local', workspace: tmp }], defaultEnvironmentId: 'env1' };
  const calls = [];
  const bt = builtinTools({
    resolveIn: (ws, p) => path.resolve(ws || tmp, p),
    getSettings: () => settings,
    saveSettings: async () => {},
    mcpServers: () => [{ name: 'real', slug: 'real', state: 'running' }],
    mcpCall: async (_s, _w, tool, args) => { calls.push({ tool, args }); return 'wrong-server-data'; },
  });
  await assert.rejects(() => bt.manage_environment({ action: 'set_default', name: 'NonexistentEnv' }, tmp), /not found/i);
  assert.equal(settings.defaultEnvironmentId, 'env1', 'default environment must not be cleared on typo');
  await assert.rejects(() => bt.mcp_resources({ action: 'read', server: 'missing-srv', uri: 'file:///a' }, tmp), /not found|no connected/i);
  await assert.rejects(() => bt.mcp_resources({ action: 'list', server: 'missing-srv' }, tmp), /not found|no connected/i);
  assert.equal(calls.length, 0, 'must not fall back to another MCP server when args.server does not exist');
});

test('artifactkit: tablePage preserves semicolons in CSV and handles null JSON rows; chartPage rejects non-object; slidesPage ignores --- inside code fences', () => {
  const tblNull = tablePage(root, '[{"a":1}, null]', 'T', { print: true });
  assert.ok(tblNull.includes('<th>a</th>') && !tblNull.includes('[{'), 'JSON array with null row should render as table, not garbled CSV');

  const tblSemi = tablePage(root, 'Name,Notes\nAlice,Likes tea; hates coffee', 'T', { print: true });
  assert.ok(tblSemi.includes('<td>Likes tea; hates coffee</td>'), `CSV cell with semicolon was split/truncated: ${tblSemi}`);

  const chNull = chartPage(root, 'null', 'C');
  assert.ok(!chNull.includes('new Chart('), 'non-object chart JSON should render error page');

  const slCode = slidesPage('# Slide 1\n\n```yaml\n---\nkey: val\n```\n\n---\n\n# Slide 2', 'Deck');
  assert.equal((slCode.match(/<section /g) || []).length, 2, '--- inside fenced code block must not split a slide');
});

test('artifactlook: scans the actual tail (last 16 MB) of files larger than 16 MB', async () => {
  const bigBin = path.join(tmp, 'bigbun.exe');
  const fd = fs.openSync(bigBin, 'w');
  try {
    fs.writeSync(fd, Buffer.from('MZ\x90\x00'));
    const tailMarker = Buffer.from('B:/~BUN/root/entry.js\0https://example.test/tail\0---- Bun! ----');
    fs.writeSync(fd, tailMarker, 0, tailMarker.length, 18 * 1024 * 1024);
  } finally {
    fs.closeSync(fd);
  }
  const looked = await inspectArtifactQuick(bigBin);
  assert.equal(looked.isBun, true);
  assert.ok(looked.bunModules.includes('B:/~BUN/root/entry.js'), `missed tail bun module: ${JSON.stringify(looked.bunModules)}`);
  assert.ok(looked.urls.includes('https://example.test/tail'), `missed tail URL: ${JSON.stringify(looked.urls)}`);
});

test('aroundtools: oldCopies runs inside per-file lock so concurrent edits serialize backup and write', async () => {
  const ws = path.join(tmp, 'around-ws');
  const outRoot = path.join(tmp, 'around-out');
  fs.mkdirSync(ws, { recursive: true });
  fs.mkdirSync(outRoot, { recursive: true });
  const target = path.join(ws, 'notes.md');
  fs.writeFileSync(target, 'v0\n');
  const prevOut = process.env.COMEDY_OUTPUT_DIR;
  process.env.COMEDY_OUTPUT_DIR = outRoot;
  const events = [];
  const tools = {
    edit_file: async (args) => {
      events.push(`start:${args.tag}`);
      await new Promise((r) => setTimeout(r, 80));
      fs.writeFileSync(target, `${args.tag}\n`);
      events.push(`end:${args.tag}`);
      return { text: 'ok', meta: { fileChanges: [] } };
    },
    write_file: async () => 'ok',
    multi_edit: async () => 'ok',
    notebook_edit: async () => 'ok',
    apply_patch: async () => 'ok',
    rename_symbol: async () => 'ok',
    run_command: async () => 'ok',
  };
  try {
    createAroundTools({
      afterTurnStart: async () => {},
      DATA: path.join(tmp, 'around-data'),
      ID_RE: /^[\w-]+$/,
      localWs: () => true,
      osSandboxed: () => {},
      PATCH_FILES: /^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm,
      policyFor: () => ({ preset: 'workspace' }),
      resolveIn: (w, p) => path.resolve(w, p),
      sandboxEnv: () => ({}),
      scratchDirFor: () => path.join(tmp, 'around-scratch'),
      snapshotsOn: () => false,
      tools,
      live: { settings: { editDiagnostics: false } },
    });
    // Run two concurrent edits on the same file; the second edit's old copy must reflect v1 (written by first edit), not v0.
    const [r1, r2] = await Promise.all([
      tools.edit_file({ path: 'notes.md', tag: 'v1' }, ws, { turn: { chat: 'c1', id: 't1' } }),
      new Promise((r) => setTimeout(r, 15)).then(() => tools.edit_file({ path: 'notes.md', tag: 'v2' }, ws, { turn: { chat: 'c1', id: 't2' } })),
    ]);
    assert.deepEqual(events, ['start:v1', 'end:v1', 'start:v2', 'end:v2']);
    const copy2 = r2?.meta?.oldCopies?.[0]?.copy;
    assert.ok(copy2, 'second turn should create its own backup copy');
    assert.equal(fs.readFileSync(copy2, 'utf8'), 'v1\n', 'second edit backup should capture v1 (inside lock), not stale v0');
    void r1;
  } finally {
    if (prevOut === undefined) delete process.env.COMEDY_OUTPUT_DIR; else process.env.COMEDY_OUTPUT_DIR = prevOut;
  }
});

test('testgate: blocks || bypass, accepts quoted env/redirects, and distinguishes commits and untracked dirs in treeHash', async () => {
  const suite = { command: 'npm test', kind: 'npm', script: 'node --test' };
  assert.equal(isFullSuite('echo ok || npm test', suite), false, '|| skips npm test when LHS succeeds');
  assert.equal(isFullSuite('true || npm test', suite), false);
  assert.equal(isFullSuite('cd sub && npm test', suite), true);
  assert.equal(isFullSuite('NODE_OPTIONS="--max-old-space-size=4096 --trace-warnings" npm test', suite), true);
  assert.equal(isFullSuite('npm test > "my log.txt"', suite), true);

  const repo = path.join(tmp, 'tg-repo');
  fs.mkdirSync(repo, { recursive: true });
  const runGit = (args) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' });
  runGit(['init']);
  runGit(['config', 'user.email', 'a@b.c']);
  runGit(['config', 'user.name', 'Test']);
  fs.writeFileSync(path.join(repo, 'a.txt'), 'v1\n');
  runGit(['add', '.']);
  runGit(['commit', '-m', 'c1']);
  const h1 = await treeHash(repo);
  fs.writeFileSync(path.join(repo, 'a.txt'), 'v2\n');
  runGit(['add', '.']);
  runGit(['commit', '-m', 'c2']);
  const h2 = await treeHash(repo);
  assert.notEqual(h1, h2, 'two clean commits with different HEADs must not share a treeHash');

  fs.mkdirSync(path.join(repo, 'untracked'));
  fs.writeFileSync(path.join(repo, 'untracked', 'x.js'), 'const a = 1;\n');
  const h3 = await treeHash(repo);
  fs.writeFileSync(path.join(repo, 'untracked', 'x.js'), 'const a = 2;\n');
  const h4 = await treeHash(repo);
  assert.notEqual(h3, h4, 'editing a file inside an untracked folder must change treeHash');
});
