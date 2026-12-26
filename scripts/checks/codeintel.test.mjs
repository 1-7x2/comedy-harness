// Roadmap steps 13-16 (code intelligence): a language server's errors at the end of a file change's result (lib/lsp.js
// postEditDiagnostics, warmLsp), the project's own formatter after a change with a /rewind that sees no conflict
// (lib/formatter.js), the repo map and structural search for folders CodeGraph has not indexed (lib/repomap.js), and
// the tool calls a run_code script makes, listed under its card (lib/codemode.js). A stand-in language server and a
// stand-in Prettier: nothing is downloaded. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { outlineText, repoMap, astPatternToRegex, astGrep } from '../../lib/repomap.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-codeintel-'));
const children = [];
after(() => { for (const c of children) { try { c.kill(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ } });
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
let base = '';
const H = { 'x-comedy': '1', 'content-type': 'application/json' };
const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
const post = async (p, body, method = 'POST') => (await fetch(`${base}${p}`, { method, headers: H, body: JSON.stringify(body) })).json();
const tool = (name, args, extra = {}) => post(`/api/tools/${name}`, { args, preset: 'all', ...extra });
async function startServer() {
  if (base) return;
  const port = await freePort();
  const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, COMEDY_DATA: path.join(tmp, 'data'), COMEDY_PORT: String(port), COMEDY_LSP_AUTO: '0', COMEDY_LSP_WARM: '1', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_OLLAMA_START: '1', COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), USERPROFILE: home, HOME: home } });
  children.push(child);
  base = `http://127.0.0.1:${port}`;
  for (const end = Date.now() + 20000; Date.now() < end;) {
    try { if ((await fetch(`${base}/api/info`, { headers: H })).ok) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('server did not start');
}
const until = async (check, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await check(); if (v) return v; await new Promise((r) => setTimeout(r, 150)); } return null; };

test('a file change comes back with the errors of a language server on this PC (started by the first change)', { timeout: 60000 }, async () => {
  await startServer();
  const ws = path.join(tmp, 'lspws'); fs.mkdirSync(ws, { recursive: true });
  const fake = path.join(ROOT, 'scripts', 'checks', 'fixtures', 'fake-lsp.mjs');
  assert.equal((await fetch(`${base}/api/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ lspServers: { fake: { command: process.execPath, args: [fake], extensions: ['.fake'] } } }) })).ok, true);
  fs.writeFileSync(path.join(ws, 'main.fake'), 'function main() {\n  return 1;\n}\n');
  const st0 = await get(`/api/lsp/status?workspace=${encodeURIComponent(ws)}`);
  assert.equal(st0.servers.fake?.where, 'settings', 'a custom server from Settings is in the registry');
  await tool('read_file', { path: 'main.fake' }, { workspace: ws, sessionId: 'lsp1' });
  const first = await tool('edit_file', { path: 'main.fake', old_string: 'return 1;', new_string: 'return 2;' }, { workspace: ws, sessionId: 'lsp1' });
  assert.ok(first.ok, first.output);
  assert.ok(await until(async () => (await get(`/api/lsp/status?workspace=${encodeURIComponent(ws)}`)).servers.fake?.running), 'the first change started the server');
  const broken = await tool('edit_file', { path: 'main.fake', old_string: 'return 2;', new_string: 'return BROKEN; // TODO' }, { workspace: ws, sessionId: 'lsp1' });
  assert.ok(broken.ok, broken.output);
  assert.match(broken.output, /\[LSP diagnostics:\nmain\.fake:2:10 error: Cannot find name 'BROKEN'\. \(2304\)\nmain\.fake:2:21 warning: Unfinished work\. \(todo\)\n\]/, broken.output);
  const fixed = await tool('edit_file', { path: 'main.fake', old_string: 'return BROKEN; // TODO', new_string: 'return 3;' }, { workspace: ws, sessionId: 'lsp1' });
  assert.doesNotMatch(fixed.output, /LSP diagnostics/, 'a clean file adds nothing');
  // a local model gets fewer lines
  fs.writeFileSync(path.join(ws, 'many.fake'), '');
  await tool('read_file', { path: 'many.fake' }, { workspace: ws, sessionId: 'lsp1' });
  const many = await tool('write_file', { path: 'many.fake', content: Array.from({ length: 9 }, () => 'BROKEN').join('\n') }, { workspace: ws, sessionId: 'lsp1', local: true, turn: { allowRewrite: true } });
  const lines = /\[LSP diagnostics:\n([\s\S]*?)\n\]/.exec(many.output)?.[1].split('\n') || [];
  assert.equal(lines.length, 5, many.output);
  assert.match(lines.at(-1), /\+5 more; run lsp diagnostics/);
});

test("after a change the project's formatter runs, and /rewind sees no conflict", { timeout: 60000 }, async () => {
  await startServer();
  const ws = path.join(tmp, 'fmtws'); const bin = path.join(ws, 'node_modules', '.bin'); fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(ws, '.prettierrc'), '{}\n');
  // A stand-in Prettier: "--write file" turns ;; into ; and tabs into two spaces.
  const fmt = path.join(ws, 'fake-prettier.mjs');
  fs.writeFileSync(fmt, "import fs from 'node:fs';\nconst f = process.argv.at(-1);\nfs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/;;/g, ';').replace(/\\t/g, '  '));\n");
  if (process.platform === 'win32') fs.writeFileSync(path.join(bin, 'prettier.cmd'), `@"${process.execPath}" "${fmt}" %*\r\n`);
  else { fs.writeFileSync(path.join(bin, 'prettier'), `#!/bin/sh\nexec "${process.execPath}" "${fmt}" "$@"\n`); fs.chmodSync(path.join(bin, 'prettier'), 0o755); }
  fs.writeFileSync(path.join(ws, 'app.js'), 'const a = 1;\n');
  const sid = 'fmt1'; const turn = { chat: sid, id: 'u1' };
  // on by default; off in Settings
  assert.equal((await get(`/api/lsp/status?workspace=${encodeURIComponent(ws)}`)).autoFormat, true);
  await fetch(`${base}/api/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ autoFormat: false }) });
  await tool('read_file', { path: 'app.js' }, { workspace: ws, sessionId: sid });
  const off = await tool('edit_file', { path: 'app.js', old_string: 'const a = 1;', new_string: 'const a = 1;;' }, { workspace: ws, sessionId: sid, turn });
  assert.doesNotMatch(off.output, /formatted/);
  assert.equal(fs.readFileSync(path.join(ws, 'app.js'), 'utf8'), 'const a = 1;;\n');
  // on in Settings
  await fetch(`${base}/api/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ autoFormat: true }) });
  const st = await get(`/api/lsp/status?workspace=${encodeURIComponent(ws)}`);
  assert.equal(st.autoFormat, true);
  assert.deepEqual(st.formatters.map((f) => [f.id, f.installed]), [['prettier', true]]);
  const on = await tool('edit_file', { path: 'app.js', old_string: 'const a = 1;;', new_string: 'function f() {\n\treturn 2;;\n}' }, { workspace: ws, sessionId: sid, turn });
  assert.ok(on.ok, on.output);
  assert.match(on.output, /app\.js: formatted with prettier/);
  assert.equal(fs.readFileSync(path.join(ws, 'app.js'), 'utf8'), 'function f() {\n  return 2;\n}\n');
  // the next edit_file needs no new read (the formatted text counts as read)
  const next = await tool('edit_file', { path: 'app.js', old_string: 'return 2;', new_string: 'return 3;' }, { workspace: ws, sessionId: sid, turn });
  assert.ok(next.ok, next.output);
  assert.doesNotMatch(next.output, /changed outside this chat/);
  const dry = await post('/api/checkpoints/restore', { sessionId: sid, turn: 'u1', dryRun: true });
  assert.deepEqual(dry.items.map((x) => [path.basename(x.path), x.changedSince]), [['app.js', false]], 'the checkpoint knows the formatted text: no false conflict');
  const back = await post('/api/checkpoints/restore', { sessionId: sid, turn: 'u1' });
  assert.equal(back.done, true, JSON.stringify(back));
  assert.equal(fs.readFileSync(path.join(ws, 'app.js'), 'utf8'), 'const a = 1;\n');
  // a project can turn it off for itself
  fs.mkdirSync(path.join(ws, '.comedy'), { recursive: true });
  fs.writeFileSync(path.join(ws, '.comedy', 'settings.local.json'), JSON.stringify({ autoFormat: false }));
  await tool('read_file', { path: 'app.js' }, { workspace: ws, sessionId: sid });
  const local = await tool('edit_file', { path: 'app.js', old_string: 'const a = 1;', new_string: 'const a = 1;;' }, { workspace: ws, sessionId: sid });
  assert.doesNotMatch(local.output, /formatted/);
  await fetch(`${base}/api/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ autoFormat: false }) });
});

test('outlines: the definitions of each language, with their lines', () => {
  const names = (text, lang) => outlineText(text, lang).map((d) => `${d.kind} ${d.name}:${d.line}`);
  assert.deepEqual(names('import x from "y";\nexport async function login(user) {}\nexport class Session extends Base {}\nconst add = (a, b) => a + b;\nexport const LIMIT = 3;\n// function notThis() {}\nexport interface Opts { a: 1 }\ntype Id = string;\n', 'js'),
    ['function login:2', 'class Session:3', 'function add:4', 'const LIMIT:5', 'interface Opts:7', 'type Id:8']);
  assert.deepEqual(names('class Cache:\n    def get(self, k):\n        pass\n\ndef helper():\n    """\n    def not_this():\n    """\n', 'py'), ['class Cache:1', 'method get:2', 'function helper:5']);
  assert.deepEqual(names('package m\nfunc (s *Server) Start(port int) error {\nfunc main() {\ntype Server struct {\n', 'go'), ['func Start:2', 'func main:3', 'type Server:4']);
  assert.deepEqual(names('pub struct Map {}\nimpl Display for Map {\npub(crate) async fn load() {}\nenum Kind { A }\n', 'rust'), ['struct Map:1', 'impl Map:2', 'fn load:3', 'enum Kind:4']);
  assert.deepEqual(names('public sealed class Repo {\n    public async Task<int> Count(string q) {\n    if (x) {\n', 'cs'), ['class Repo:1', 'method Count:2']);
  assert.deepEqual(names('#include <stdio.h>\nstatic int add(int a, int b) {\nint main(void)\n{\n  if (x) {\n', 'c'), ['function add:2', 'function main:3']);
});

test('repo map: the files other files use come first, with what they define; focus lifts the task’s files', async () => {
  const ws = path.join(tmp, 'mapws');
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(ws, rel)), { recursive: true }); fs.writeFileSync(path.join(ws, rel), text); };
  put('src/auth.js', 'export function login(user) {\n  return new Session(user);\n}\nexport class Session {}\n');
  put('src/server.js', "import { login, Session } from './auth.js';\nfunction startServer() { return login('a') instanceof Session; }\n");
  put('src/routes.js', "import { login } from './auth.js';\nexport function route() { return login('b'); }\n");
  put('tools/cache.py', 'class Cache:\n    def lookup(self, k):\n        return k\n');
  put('node_modules/dep/index.js', 'export function hidden() {}\n');
  put('dist/bundle.js', 'function alsoHidden() {}\n');
  const map = await repoMap(ws);
  const order = [...map.text.matchAll(/^(\S+\.(?:js|py))/gm)].map((m) => m[1]);
  assert.equal(order[0], 'src/auth.js', map.text);
  assert.match(map.text, /src\/auth\.js {2}\(used by 2 other files\)\n\s+1 {2}function login\n\s+4 {2}class Session/);
  assert.equal(order.includes('node_modules/dep/index.js') || order.includes('dist/bundle.js'), false, 'generated folders are left out');
  const focused = await repoMap(ws, { focus: 'cache lookup' });
  assert.equal([...focused.text.matchAll(/^(\S+\.(?:js|py))/gm)][0][1], 'tools/cache.py');
  const tiny = await repoMap(ws, { budget: 10 });
  assert.equal(tiny.shown, 1, 'a small budget still shows the top file');
  assert.match(tiny.text, /…3 more files\. Narrow it with path/);
  // through the tool
  await startServer();
  const r = await tool('repo_map', { focus: 'login' }, { workspace: ws, sessionId: 'map1' });
  assert.ok(r.ok, r.output);
  assert.match(r.output, /^Repo map of .*mapws: 4 of 4 source files/);
});

test('structural search: ast-grep when it is on this PC, the pattern as text when it is not', async () => {
  const re = astPatternToRegex('console.log($$$ARGS)');
  assert.equal(re.test('  console.log("a", b);'), true);
  assert.equal(re.test('console.error(x)'), false);
  assert.equal(astPatternToRegex('function $NAME($$$) { $$$ }').test('function  add(a, b) {  return a + b; }'), true);
  assert.equal(astPatternToRegex('$OBJ.on($EVT, $$$)').test("emitter.on('data', (d) => d)"), true);
  // a stand-in sg that reports one match and the pattern it was given (through cmd.exe on Windows, like npm's sg.cmd)
  const bin = path.join(tmp, 'sgbin'); fs.mkdirSync(bin, { recursive: true });
  const js = path.join(bin, 'fake-sg.mjs');
  fs.writeFileSync(js, "const a = process.argv.slice(2);\nconst pat = a[a.indexOf('--pattern') + 1];\nprocess.stdout.write(JSON.stringify({ file: 'src/a.js', range: { start: { line: 4, column: 2 } }, lines: `got ${pat} lang=${a.includes('--lang') ? a[a.indexOf('--lang') + 1] : ''}` }) + '\\n');\n");
  if (process.platform === 'win32') fs.writeFileSync(path.join(bin, 'sg.cmd'), `@"${process.execPath}" "${js}" %*\r\n`);
  else { fs.writeFileSync(path.join(bin, 'sg'), `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`); fs.chmodSync(path.join(bin, 'sg'), 0o755); }
  const hits = await astGrep(tmp, 'log("a & b | c", $X)', { lang: 'ts', envPath: bin });
  assert.deepEqual(hits, [{ rel: 'src/a.js', line: 5, text: 'got log("a & b | c", $X) lang=typescript' }], 'the pattern arrives whole, quotes and & | included');
  if (process.platform === 'win32') assert.match((await astGrep(tmp, 'a % b', { envPath: bin })).error, /cannot take a pattern with %/);
  assert.equal(await astGrep(tmp, 'x', { envPath: path.join(tmp, 'nothing-here') }), null, 'no sg: null, and the tool falls back');
  // the tool without sg on PATH (the test server's PATH has none unless this PC has ast-grep)
  await startServer();
  const ws = path.join(tmp, 'mapws');
  const r = await tool('search_files', { pattern: 'login($$$)', mode: 'ast' }, { workspace: ws, sessionId: 'ast1' });
  assert.ok(r.ok, r.output);
  assert.match(r.output, /src\/(routes|server)\.js:2:|src[\\/](routes|server)\.js:2:/);
  if (!process.env.PATH?.split(path.delimiter).some((d) => fs.existsSync(path.join(d, process.platform === 'win32' ? 'sg.cmd' : 'sg')) || fs.existsSync(path.join(d, 'sg.exe')))) assert.match(r.output, /^\(ast-grep \(sg\) is not on this PC/);
});

test('the tool calls a run_code script makes: live, kept with the result, and on the event stream', { timeout: 60000 }, async () => {
  await startServer();
  const ws = path.join(tmp, 'nestws'); fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, 'a.txt'), 'alpha\n');
  // the event stream, listened to before the run
  const ac = new AbortController(); const events = [];
  const sse = fetch(`${base}/api/events?types=tool.nested&sessionId=nest1`, { headers: H, signal: ac.signal }).then(async (r) => {
    const dec = new TextDecoder(); let buf = '';
    for await (const part of r.body) {
      buf += dec.decode(part, { stream: true });
      for (let i; (i = buf.indexOf('\n\n')) >= 0;) { const block = buf.slice(0, i); buf = buf.slice(i + 2); const d = /^data: (.*)$/m.exec(block)?.[1]; if (d) { try { events.push(JSON.parse(d)); } catch { /* a heartbeat */ } } }
    }
  }).catch(() => {});
  await new Promise((r) => setTimeout(r, 300));
  const code = [
    "const a = await tools.read_file({ path: 'a.txt' });",
    "await tools.write_file({ path: 'b.txt', content: 'beta' });",
    "await tools.list_dir({ path: '.' });",
    "await tools.search_files({ pattern: 'alpha' });",
    "try { await tools.read_file({ path: 'missing.txt' }); } catch { /* expected */ }",
    'return a.length;',
  ].join('\n');
  const r = await fetch(`${base}/api/tools/run_code`, { method: 'POST', headers: H, body: JSON.stringify({ args: { code }, workspace: ws, sessionId: 'nest1', preset: 'all', stream: true, toolCallId: 'call_parent_1' }) });
  const lines = (await r.text()).trim().split('\n').map((l) => JSON.parse(l));
  const result = lines.at(-1);
  assert.equal(result.type, 'result'); assert.equal(result.ok, true, result.output);
  assert.match(result.output, /\(5 tool calls\)/);
  const live = lines.filter((l) => l.type === 'nested').map((l) => l.call);
  assert.equal(live.length, 10, 'each call streams when it starts and when it ends');
  assert.deepEqual(live.filter((c) => c.state === 'running').map((c) => c.name), ['read_file', 'write_file', 'list_dir', 'search_files', 'read_file']);
  const kept = result.meta?.nestedCalls;
  assert.equal(kept?.length, 5, JSON.stringify(result.meta));
  assert.ok(kept.every((c) => c.parent === 'call_parent_1' && c.state === 'done' && typeof c.ms === 'number'));
  assert.deepEqual(kept.map((c) => c.ok), [true, true, true, true, false]);
  assert.equal(kept[0].preview, 'a.txt'); assert.equal(kept[3].preview, 'alpha');
  assert.match(kept[4].error, /missing\.txt|not found|no such|does not exist/i, kept[4].error);
  assert.ok(await until(() => events.length >= 10, 5000), `events: ${events.length}`);
  const ev = events.find((e) => e.type === 'tool.nested') || events[0];
  const data = ev.data || ev;
  assert.equal(data.parent, 'call_parent_1'); assert.equal(data.sessionId, 'nest1');
  ac.abort(); await sse;
  // a script that fails still keeps its list
  const bad = await tool('run_code', { code: "await tools.read_file({ path: 'a.txt' });\nthrow new Error('boom');" }, { workspace: ws, sessionId: 'nest1', toolCallId: 'call_parent_2' });
  assert.equal(bad.ok, false);
  assert.equal(bad.meta?.nestedCalls?.length, 1, JSON.stringify(bad));
  assert.equal(bad.meta.nestedCalls[0].parent, 'call_parent_2');
});
