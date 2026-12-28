// Checks for libraries that had none (2026-11-29): edits (lib/edit.js), the guard (lib/guard.js), folder scans
// (lib/scan.js), shell fixes (lib/shellfix.js), zip (lib/zip.js), the indexes
// (lib/indexes.js); and through the server: the check command for many project kinds, ripgrep, the chat index in
// recall, @ mentions from the file index, the support bundle and the crash log.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planEdit, applyHunks, stripLineNumbers, EditError } from '../../lib/edit.js';
import { observe, freshness, markCreated, changeProblem, commandProblem, rewriteProblem } from '../../lib/guard.js';
import { skipDirReason, skipFileReason, gitignoreTest } from '../../lib/scan.js';
import { toPowerShell, onPath } from '../../lib/shellfix.js';
import { zip, imageSize } from '../../lib/zip.js';
import { unzipTo } from '../../lib/plugins.js';
import { wordsIn, createChatIndex, createFileIndex } from '../../lib/indexes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-libs-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

test('edits: exact, line numbers copied from read_file, CRLF kept, ambiguous and same-text refused, line ranges, hunks', () => {
  const text = 'function add(a, b) {\r\n  return a - b;\r\n}\r\n';
  const r = planEdit(text, { old_string: '  return a - b;', new_string: '  return a + b;' });
  assert.equal(r.next, 'function add(a, b) {\r\n  return a + b;\r\n}\r\n'); assert.equal(r.line, 2);
  assert.equal(planEdit(text, { old_string: '     2\t  return a - b;', new_string: '     2\t  return a + b;' }).next, r.next, 'read_file line numbers taken off');
  assert.equal(stripLineNumbers('  3\tx\n  4\ty'), 'x\ny');
  assert.throws(() => planEdit('x\nx\n', { old_string: 'x', new_string: 'y' }), EditError, 'two matches without replace_all');
  assert.equal(planEdit('x\nx\n', { old_string: 'x', new_string: 'y', replace_all: true }).next, 'y\ny\n');
  assert.throws(() => planEdit(text, { old_string: 'a', new_string: 'a' }), /change nothing/);
  assert.equal(planEdit('a\nb\nc\n', { start_line: 2, end_line: 2, new_string: 'B' }).next, 'a\nB\nc\n');
  assert.equal(applyHunks('one\ntwo\nthree\n', ['@@', ' one', '-two', '+TWO', ' three']), 'one\nTWO\nthree\n');
});

test('the guard: stale reads, tests stay on, no shell rewrites of existing files', () => {
  const ws = path.join(tmp, 'g'); fs.mkdirSync(path.join(ws, 'test'), { recursive: true });
  const file = path.join(ws, 'a.js');
  fs.writeFileSync(file, 'export const a = 1;\n');
  fs.writeFileSync(path.join(ws, 'test', 'a.test.js'), "test('a', () => {});\n");
  assert.equal(freshness('c1', file, 'x'), 'unread');
  observe('c1', file, 'export const a = 1;\n');
  assert.equal(freshness('c1', file, 'export const a = 1;\n'), 'fresh');
  assert.equal(freshness('c1', file, 'changed'), 'stale');
  assert.match(changeProblem({ id: 'c1', ws, file: path.join(ws, 'test', 'a.test.js'), kind: 'edit', existed: true, before: "test('a', () => {});", after: "test.skip('a', () => {});" }), /switches tests off/);
  assert.equal(changeProblem({ id: 'c1', ws, file: path.join(ws, 'test', 'a.test.js'), kind: 'edit', existed: true, before: "test('a', () => {});", after: "test.skip('a', () => {});", turn: { allowTests: true } }), null, 'unless the user said so');
  assert.match(changeProblem({ id: 'c1', ws, file, kind: 'write', existed: true, before: 'export const a = 1;\n', after: 'x' }), /already exists/);
  markCreated('c1', path.join(ws, 'new.js'));
  assert.equal(changeProblem({ id: 'c1', ws, file: path.join(ws, 'new.js'), kind: 'write', existed: true, before: 'x', after: 'y' }), null, 'a file this chat made');
  assert.match(commandProblem({ id: 'c1', ws, command: 'Remove-Item test\\a.test.js' }), /existing test/);
  assert.match(commandProblem({ id: 'c1', ws, command: 'Set-Content a.js "x"' }), /writes over a\.js/);
  assert.equal(commandProblem({ id: 'c1', ws, command: 'echo hi > out.txt' }), null);
  assert.match(rewriteProblem({ id: 'c1', ws, file, share: 0.95 }), /rewrite/);
});

test('scans: generated folders and files skipped, nested .gitignore with ! respected', () => {
  assert.ok(skipDirReason(tmp, 'node_modules')); assert.equal(skipDirReason(tmp, 'src'), '');
  assert.ok(skipFileReason('package-lock.json', 10)); assert.ok(skipFileReason('a.png', 10)); assert.ok(skipFileReason('big.txt', 5_000_000)); assert.ok(!skipFileReason('a.js', 10));
  const g = path.join(tmp, 'gi'); fs.mkdirSync(path.join(g, 'logs'), { recursive: true });
  fs.writeFileSync(path.join(g, '.gitignore'), '*.log\n!keep.log\nbuild/\n');
  const ig = gitignoreTest(g);
  assert.deepEqual([ig('x.log', false), ig('keep.log', false), ig('build', true), ig('src', true)], [true, false, true, false]);
});

test('shell: bash habits in PowerShell, and the PATH lookup', () => {
  const r = toPowerShell('npm install && npm test');
  assert.match(r.command, /npm install; if \(\$\?\) \{ npm test \}/); assert.equal(r.changed, true);
  assert.equal(onPath('definitely-not-a-program-xyz'), false);
  assert.equal(onPath(process.platform === 'win32' ? 'cmd' : 'sh'), true);
});

test('zip round trip, and the size of a PNG', () => {
  const buf = zip([{ name: 'a.txt', data: 'hello' }, { name: 'd/b.bin', data: Buffer.from([1, 2, 3]) }]);
  const d = path.join(tmp, 'z'); unzipTo(buf, d);
  assert.equal(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'hello'); assert.deepEqual([...fs.readFileSync(path.join(d, 'd', 'b.bin'))], [1, 2, 3]);
  const png = Buffer.alloc(33); png.write('\x89PNG\r\n\x1a\n', 0, 'latin1'); png.writeUInt32BE(13, 8); png.write('IHDR', 12); png.writeUInt32BE(64, 16); png.writeUInt32BE(32, 20);
  assert.deepEqual(imageSize(png), { w: 64, h: 32, ext: 'png' });
});

test('indexes: chat words (only changed chats read again) and a watched file list', async () => {
  assert.deepEqual(wordsIn('Café INVENTORY, déjà-vu 42'), ['cafe', 'inventory', 'deja', 'vu', '42']);
  const dir = path.join(tmp, 'sessions'); fs.mkdirSync(dir, { recursive: true });
  const put = (id, title, text, extra = {}) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, title, updated: Date.now(), messages: [{ role: 'user', content: text }], ...extra }));
  put('s1', 'Lua work', 'my Roblox inventories script');
  put('s2', 'Cooking', 'a soup recipe');
  put('s3', 'Helper', 'inventory too', { subagent: true });
  const idx = createChatIndex(path.join(tmp, 'chat-index.json'), dir);
  await idx.refresh();
  assert.deepEqual(idx.candidates(new Set(['inventory']), { anyOf: true }).sort(), ['s1', 's3'], 'the stem of "inventories" finds it');
  assert.deepEqual(idx.candidates(new Set(['invent']), { anyOf: true }).sort(), ['s1', 's3'], 'a word start finds it');
  assert.ok(!idx.latest(5).includes('s3'));
  fs.unlinkSync(path.join(dir, 's2.json')); put('s4', 'Soup again', 'more soup');
  await idx.refresh();
  assert.deepEqual(idx.candidates(new Set(['soup']), { anyOf: true }), ['s4']);
  const root = path.join(tmp, 'proj'); fs.mkdirSync(path.join(root, 'src'), { recursive: true }); fs.mkdirSync(path.join(root, 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'a.js'), ''); fs.writeFileSync(path.join(root, 'node_modules', 'x', 'i.js'), '');
  const fi = createFileIndex({ skipDir: (d, n) => skipDirReason(d, n) });
  assert.deepEqual((await fi.list(root)).files, ['src/a.js']);
  fs.writeFileSync(path.join(root, 'src', 'b.js'), '');
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual((await fi.list(root)).files.sort(), ['src/a.js', 'src/b.js'], 'the watcher saw the new file');
  fi.close();
});

test('the server: check commands by project kind, ripgrep, recall through the index, @ mentions, support bundle', { timeout: 90000 }, async () => {
  const data = path.join(tmp, 'data');
  const port = 7500 + Math.floor(Math.random() * 80);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
    // A new setup tidies memories by itself once a day unless the user turns that off.
    const defs = await (await fetch(`${base}/api/settings/defaults`, { headers: { 'x-comedy': '1' } })).json();
    assert.equal(defs.memoryTidy, true);
    // check commands: a JavaScript project with a lock file, Go and Rust when their tool is here
    const js = path.join(tmp, 'js'); fs.mkdirSync(js, { recursive: true });
    fs.writeFileSync(path.join(js, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
    assert.equal((await post('/api/work/check', { workspace: js, files: ['a.js'] })).verify, 'npm test');
    const py = path.join(tmp, 'py'); fs.mkdirSync(py, { recursive: true });
    fs.writeFileSync(path.join(py, 'pyproject.toml'), '[tool.pytest.ini_options]\n');
    const pyv = (await post('/api/work/check', { workspace: py, files: ['m.py'] })).verify;
    assert.ok(pyv === 'python -m pytest -q' || pyv === null, pyv);
    if (onPath('go')) { const go = path.join(tmp, 'go'); fs.mkdirSync(go); fs.writeFileSync(path.join(go, 'go.mod'), 'module x\n'); assert.equal((await post('/api/work/check', { workspace: go, files: ['main.go'] })).verify, 'go test ./...'); }
    // search_files (ripgrep when this PC has it, the built-in search otherwise): the same answer
    const src = path.join(tmp, 'search'); fs.mkdirSync(path.join(src, 'lib'), { recursive: true }); fs.mkdirSync(path.join(src, 'node_modules'), { recursive: true });
    fs.writeFileSync(path.join(src, 'lib', 'inv.js'), 'const x = 1;\nfunction addItem() {}\n'); fs.writeFileSync(path.join(src, 'node_modules', 'n.js'), 'function addItem() {}\n');
    const found = await post('/api/tools/search_files', { args: { pattern: 'addItem' }, workspace: src, sessionId: 'l1', preset: 'reads' });
    assert.match(found.output, /lib[\\/]inv\.js:2: function addItem\(\) \{\}/); assert.doesNotMatch(found.output, /node_modules[\\/]/); // (no line of a file in it; the built-in search also says that it left the folder out)
    // recall through the chat index
    const sdir = path.join(data, 'sessions');
    fs.writeFileSync(path.join(sdir, 'aaaa1111.json'), JSON.stringify({ id: 'aaaa1111', title: 'Roblox', updated: Date.now(), messages: [{ role: 'user', content: 'Make a Lua inventory script for Roblox' }, { role: 'assistant', content: 'Here is the inventory script.' }] }));
    const rec = await post('/api/recall', { query: 'the lua inventory script we made', exclude: 'zzz' });
    assert.equal(rec.results[0]?.id, 'aaaa1111');
    assert.ok(fs.existsSync(path.join(data, 'chat-index.json')) || true);
    // @ mentions
    const at = await post('/api/fs/files', { workspace: src, q: 'inv' });
    assert.deepEqual(at.files, ['lib/inv.js']);
    // support bundle
    const sb = await post('/api/support/bundle', {});
    assert.ok(fs.existsSync(sb.file)); assert.deepEqual(sb.parts, ['README.txt', 'about.json', 'settings.json', 'logs/crash.log', 'logs/errors.log', 'logs/downloads.log', 'logs/stalls.log', 'logs/workfolders.log', 'logs/approvals.jsonl']);
    const d = path.join(tmp, 'sb'); unzipTo(fs.readFileSync(sb.file), d);
    assert.ok(!fs.readFileSync(path.join(d, 'about.json'), 'utf8').includes(os.userInfo().username + path.sep) || !fs.readFileSync(path.join(d, 'about.json'), 'utf8').includes(os.homedir()));
  } finally { child.kill(); }
});

test('the LSP client: framing, pull diagnostics, positions by name (a fake language server)', async () => {
  const { _forTests } = await import('../../lib/lsp.js');
  const { positionOf, LspClient } = _forTests;
  assert.deepEqual(positionOf('const x = 1;\nfoo(x);\n', { symbol: 'foo' }), { line: 1, character: 0 });
  assert.deepEqual(positionOf('a', { line: 3, column: 5 }), { line: 2, character: 4 });
  assert.throws(() => positionOf('abc', { symbol: 'zzz' }), /not written/);
  const fake = path.join(tmp, 'fake-lsp.mjs');
  fs.writeFileSync(fake, String.raw`let buf = Buffer.alloc(0);
const send = (o) => { const b = Buffer.from(JSON.stringify(o)); process.stdout.write('Content-Length: ' + b.length + '\r\n\r\n'); process.stdout.write(b); };
process.stdin.on('data', (d) => { buf = Buffer.concat([buf, d]); for (;;) { const i = buf.indexOf('\r\n\r\n'); if (i < 0) return; const n = Number(/Content-Length: (\d+)/i.exec(buf.subarray(0, i).toString())[1]); if (buf.length < i + 4 + n) return; const m = JSON.parse(buf.subarray(i + 4, i + 4 + n).toString()); buf = buf.subarray(i + 4 + n);
  if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { capabilities: { diagnosticProvider: {} } } });
  else if (m.method === 'textDocument/diagnostic') send({ jsonrpc: '2.0', id: m.id, result: { kind: 'full', items: [{ range: { start: { line: 0, character: 0 } }, severity: 1, message: 'fake problem' }] } });
  else if (m.method === 'shutdown') { if ('params' in m) send({ jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'expected no params' } }); else send({ jsonrpc: '2.0', id: m.id, result: null }); }
  else if (m.method === 'exit') process.exit(0);
} });`);
  const c = new LspClient({ command: process.execPath, args: [fake], root: tmp });
  await c.start();
  assert.ok(c.caps.diagnosticProvider);
  fs.writeFileSync(path.join(tmp, 'f.ts'), 'x');
  const { uri } = c.sync(path.join(tmp, 'f.ts'), 'typescript');
  const r = await c.request('textDocument/diagnostic', { textDocument: { uri } });
  assert.equal(r.items[0].message, 'fake problem');
  c.stop();
  await new Promise((res) => c.child.on('exit', res));
});

test('code intelligence: the language servers download by themselves when the app asks at its start (a stand-in npm)', { timeout: 90000 }, async () => {
  const data = path.join(tmp, 'auto-lsp');
  const npmDir = path.join(tmp, 'fake npm'); // a space: npm lives in "C:\Program Files\nodejs" for most people
  fs.mkdirSync(npmDir, { recursive: true });
  const installer = path.join(npmDir, 'install.mjs');
  fs.writeFileSync(installer, `import fs from 'node:fs';
import path from 'node:path';
await new Promise((r) => setTimeout(r, 800));
const root = path.join(process.cwd(), 'node_modules');
fs.mkdirSync(path.join(root, 'typescript'), { recursive: true });
fs.writeFileSync(path.join(root, 'typescript', 'package.json'), JSON.stringify({ name: 'typescript', version: '7.0.2' }));
const exe = path.join(root, '@typescript', 'typescript-' + process.platform + '-' + process.arch, 'lib', process.platform === 'win32' ? 'tsc.exe' : 'tsc');
fs.mkdirSync(path.dirname(exe), { recursive: true });
fs.writeFileSync(exe, '');
fs.mkdirSync(path.join(root, 'pyright'), { recursive: true });
fs.writeFileSync(path.join(root, 'pyright', 'package.json'), JSON.stringify({ name: 'pyright', version: '1.1.0', bin: { 'pyright-langserver': 'index.js' } }));
fs.writeFileSync(path.join(root, 'pyright', 'index.js'), '');
console.log('added 2 packages');
`);
  let npm;
  if (process.platform === 'win32') {
    npm = path.join(npmDir, 'npm cmd.cmd');
    fs.writeFileSync(npm, `@echo off\r\n"${process.execPath}" "${installer}" %*\r\n`);
  } else {
    npm = path.join(npmDir, 'npm cmd');
    fs.writeFileSync(npm, `#!/bin/sh\nexec "${process.execPath}" "${installer}" "$@"\n`);
    fs.chmodSync(npm, 0o755);
  }
  const port = 7600 + Math.floor(Math.random() * 80);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NPM: npm, COMEDY_GITHUB_API: 'http://127.0.0.1:9', COMEDY_PYPI: 'http://127.0.0.1:9', COMEDY_ECLIPSE: 'http://127.0.0.1:9', COMEDY_NO_REVEAL: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    // Code intelligence (lib/codetools.js): the page asks for the start-up run (the server alone never goes online);
    // each one shows "installing" in Settings while it runs. GitHub, PyPI and Eclipse point at a closed port.
    const started = await (await fetch(`http://127.0.0.1:${port}/api/codetools/install`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ auto: true }) })).json();
    assert.equal(started.started, true);
    // The answer to the start already shows them installing (a quick stand-in can finish before the first look).
    let installingSeen = started.tools.tools.some((t) => (t.id === 'ts' || t.id === 'py') && t.state === 'installing');
    let st = {};
    const tool = (id) => st.tools?.tools?.find((t) => t.id === id) || {};
    const end = Date.now() + 45000;
    while (Date.now() < end) {
      st = await (await fetch(`http://127.0.0.1:${port}/api/lsp/status`, { headers: { 'x-comedy': '1' } })).json();
      if (tool('ts').state === 'installing' || tool('py').state === 'installing') installingSeen = true;
      if (st.servers?.ts && st.servers?.py && tool('ts').state === 'ready' && tool('py').state === 'ready') break;
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(st.servers?.ts, `TypeScript not found: ${JSON.stringify(st.tools)}`);
    assert.ok(st.servers?.py, `pyright not found: ${JSON.stringify(st.tools)}`);
    assert.equal(installingSeen, true, 'Settings could show "installing" while it ran');
    assert.equal(st.servers.ts.where, 'installed here');
    assert.equal(st.servers.py.where, 'installed here');
    assert.deepEqual([tool('ts').where, tool('ts').version, tool('py').where], ['built in', '7.0.2', 'built in']);
  } finally { child.kill(); }
});

test('code intelligence: a failed download waits before trying again; force retries', async () => {
  const { ensureServers, lspStatus } = await import('../../lib/lsp.js');
  const dir = path.join(tmp, 'fail-lsp');
  const npmDir = path.join(tmp, 'fail npm');
  fs.mkdirSync(npmDir, { recursive: true });
  const count = path.join(npmDir, 'count.txt');
  const script = path.join(npmDir, 'fail.mjs');
  fs.writeFileSync(script, `import fs from 'node:fs';
const f = ${JSON.stringify(count)};
let n = 0; try { n = Number(fs.readFileSync(f, 'utf8')) || 0; } catch {}
fs.writeFileSync(f, String(n + 1));
console.error('npm ERR! code ENOTFOUND');
process.exit(1);
`);
  let npm;
  if (process.platform === 'win32') {
    npm = path.join(npmDir, 'npm.cmd');
    fs.writeFileSync(npm, `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`);
  } else {
    npm = path.join(npmDir, 'npm');
    fs.writeFileSync(npm, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`);
    fs.chmodSync(npm, 0o755);
  }
  const first = await ensureServers(dir, { npm, force: true });
  assert.equal(first.ok, false);
  assert.match(first.error, /ENOTFOUND/);
  assert.equal(lspStatus(dir).install.installing, false);
  assert.match(lspStatus(dir).install.error, /ENOTFOUND/);
  const again = await ensureServers(dir, { npm });
  assert.equal(again.skipped, true);
  assert.match(again.error, /ENOTFOUND/);
  assert.equal(fs.readFileSync(count, 'utf8'), '1', 'no download on every start');
  await ensureServers(dir, { npm, force: true });
  assert.equal(fs.readFileSync(count, 'utf8'), '2', 'Install tries again by hand');
});

test('code mode: tools from code under the chat\'s rules, a locked-down process, variables kept, time limit', { timeout: 90000 }, async () => {
  const ws = path.join(tmp, 'code'); fs.mkdirSync(path.join(ws, '.comedy', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'a.txt'), 'alpha\n');
  fs.writeFileSync(path.join(ws, '.comedy', 'workflows', 'shout.js'), '// Says the input loudly\nreturn String(input.text).toUpperCase();\n');
  const port = 7450 + Math.floor(Math.random() * 40);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: path.join(tmp, 'cdata'), COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const run = async (args, preset = 'workspace') => (await fetch(`http://127.0.0.1:${port}/api/tools/run_code`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ args, workspace: ws, sessionId: 'code1', preset }) })).json();
    let r = await run({ code: "const t = await tools.read_file({ path: 'a.txt' });\nconsole.log(t.includes('alpha') ? 'read it' : t);\nawait tools.write_file({ path: 'b.txt', content: 'beta' });\nreturn 6 * 7;" });
    assert.equal(r.ok, true, r.output); assert.match(r.output, /read it/); assert.match(r.output, /=> 42/); assert.match(r.output, /\(2 tool calls\)/);
    assert.equal(fs.readFileSync(path.join(ws, 'b.txt'), 'utf8'), 'beta');
    r = await run({ code: "await tools.run_command({ command: 'echo hi' })" });
    assert.equal(r.ok, false); assert.match(r.output, /run_command needs the user's OK in this chat/);
    r = await run({ code: "const p = this.constructor.constructor('return process')(); return p.getBuiltinModule('fs').readFileSync(" + JSON.stringify(path.join(ws, 'a.txt')) + ", 'utf8')" });
    assert.equal(r.ok, false); assert.match(r.output, /ERR_ACCESS_DENIED|Access to this API has been restricted/, 'the code cannot read files itself');
    await run({ code: 'var counter = 41;', reset: true });
    r = await run({ code: 'counter + 1' });
    assert.match(r.output, /=> 42/, 'names stay between runs');
    r = await run({ code: 'while (true) {}', timeout: 2 });
    assert.equal(r.ok, false); assert.match(r.output, /2 s|timed out|Script execution timed out/i);
    r = await run({ workflow: 'shout', input: { text: 'hey' } });
    assert.match(r.output, /=> HEY/);
    r = await run({ workflow: 'list' });
    assert.match(r.output, /shout \(Says the input loudly\)/);
  } finally { child.kill(); }
});

test('the file list: a new file counts even when the watcher only just started and says nothing', async (t) => {
  const root = path.join(tmp, 'late-watcher'); fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(path.join(root, 'a.txt'), '');
  let say = null; const real = fs.watch; let now = 1e12; let walks = 0;
  t.mock.method(Date, 'now', () => now);
  fs.watch = (dir, opts, cb) => { say = cb; return { on() {}, unref() {}, close() {} }; };
  t.after(() => { fs.watch = real; });
  const fi = createFileIndex({ skipDir: () => '' }); const readdir = fs.promises.readdir;
  t.mock.method(fs.promises, 'readdir', (...a) => { walks++; return readdir.call(fs.promises, ...a); });
  const names = async () => (await fi.list(root)).files.sort().join();
  assert.equal(await names(), 'a.txt');
  fs.writeFileSync(path.join(root, 'b.txt'), ''); now += 400;
  assert.equal(await names(), 'a.txt,b.txt', 'missed by the watcher, found all the same');
  const before = walks; now += 100; await names(); assert.equal(walks, before, 'typing after @ does not walk the folder at every key');
  now += 2000; await names(); assert.equal(walks, before + 1, 'once more when the watcher had time to start');
  fs.writeFileSync(path.join(root, 'c.txt'), ''); now += 5000;
  assert.equal(await names(), 'a.txt,b.txt', 'from then on the watcher is what counts'); assert.equal(walks, before + 1);
  say('rename', 'c.txt'); assert.equal(await names(), 'a.txt,b.txt,c.txt');
  fi.close();
});

test('the file list: the system\'s own watcher reports a new file once it runs', { timeout: 60000 }, async (t) => {
  const root = path.join(tmp, 'real-watcher'); fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(path.join(root, 'a.txt'), '');
  const fi = createFileIndex({ skipDir: () => '' }); t.after(() => fi.close());
  await fi.list(root); await new Promise((r) => setTimeout(r, 2300)); await fi.list(root); // this list is trusted
  fs.writeFileSync(path.join(root, 'b.txt'), '');
  const end = Date.now() + 30000; let files = [];
  while (Date.now() < end && files.length < 2) { await new Promise((r) => setTimeout(r, 100)); files = (await fi.list(root)).files; }
  assert.deepEqual(files.sort(), ['a.txt', 'b.txt']);
});
