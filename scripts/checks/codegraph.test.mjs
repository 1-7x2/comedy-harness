// Checks for CodeGraph as a built-in MCP server (lib/codegraph.js, lib/mcpservers.js, public/approval.js, lib/scan.js,
// the /api/codegraph routes). The program is the fixture fixtures/codegraph-fake.mjs (COMEDY_CODEGRAPH_BIN), on
// throwaway folders only; nothing downloads and no real index is rebuilt. The last test uses the real codegraph on a
// throwaway folder in %TEMP% when it is installed. Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findCodegraph, codegraphIndexRoot, codegraphStatus, codegraphIndex, codegraphRemove } from '../../lib/codegraph.js';
import { configureMcp, mcpConfigs, mcpServers, mcpTools, mcpCall, exposeTools, stopMcp } from '../../lib/mcpservers.js';
import { needsApproval, approvalDecision } from '../../public/approval.js';
import { skipDirReason, scanTree } from '../../lib/scan.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const FIXTURE = path.join(HERE, 'fixtures', 'codegraph-fake.mjs');
// The real codegraph, found with a clean env before the fake override is set (a custom env never poisons the cache).
const REAL_BIN = findCodegraph({ ...process.env, COMEDY_CODEGRAPH_BIN: '' });
process.env.COMEDY_CODEGRAPH_BIN = FIXTURE;

// A throwaway root with no index at or above it (a folder above %TEMP% could hold a real one, and then every folder
// under it would count as indexed). Prefer %TEMP%; fall back to a public, index-free, writable folder.
function indexFreeBase() {
  const drive = process.env.SystemDrive || 'C:';
  for (const b of [os.tmpdir(), path.join(drive, 'Users', 'Public'), path.join(drive, 'ProgramData')]) {
    try {
      if (!fs.statSync(b).isDirectory() || codegraphIndexRoot(b)) continue;
      const probe = fs.mkdtempSync(path.join(b, 'cg-base-')); fs.rmSync(probe, { recursive: true, force: true });
      return b;
    } catch { /* not here or not writable */ }
  }
  return os.tmpdir();
}
const tmp = fs.mkdtempSync(path.join(indexFreeBase(), 'comedy-codegraph-'));
test.after(() => { stopMcp(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
const newWs = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); return d; };

// The same built-in server server.js wires (its instructions are short; the fixture's own are ~10k characters).
const INSTRUCTIONS = 'This project has a CodeGraph index. Call mcp_codegraph_explore(query) FIRST to find or understand code.';
function builtInServers(ws) {
  const bin = findCodegraph();
  if (!bin) return [];
  const script = /\.(mjs|cjs|js)$/i.test(bin);
  return [{ name: 'codegraph', cfg: script ? { command: process.execPath, args: [bin, 'serve', '--mcp'] } : { command: bin, args: ['serve', '--mcp'] }, builtIn: 'codegraph', alwaysLoad: !!codegraphIndexRoot(ws), instructions: INSTRUCTIONS, stripPrefix: true, readOnly: true }];
}
const setup = (dataName) => { const dataDir = path.join(tmp, dataName); fs.mkdirSync(dataDir, { recursive: true }); configureMcp({ dataDir, isDownload: () => false, builtInServers }); return dataDir; };
const echoArgs = (out) => JSON.parse(out.slice(out.indexOf('\n') + 1));

test('findCodegraph: the override, and null when it is not on PATH', () => {
  assert.equal(findCodegraph(), FIXTURE);
  assert.equal(findCodegraph({ PATH: '', LOCALAPPDATA: '', COMEDY_CODEGRAPH_BIN: '' }), null);
});

test('exposeTools: a built-in strips its own prefix; other servers are unchanged', () => {
  assert.equal(exposeTools('codegraph', [{ name: 'codegraph_explore' }], { stripOwnPrefix: true })[0].exposed, 'mcp_codegraph_explore');
  assert.equal(exposeTools('codegraph', [{ name: 'codegraph_explore' }])[0].exposed, 'mcp_codegraph_codegraph_explore');
  assert.equal(exposeTools('pantry', [{ name: 'list_items' }])[0].exposed, 'mcp_pantry_list_items');
  assert.equal(exposeTools('pantry', [{ name: 'list_items' }], { stripOwnPrefix: true })[0].exposed, 'mcp_pantry_list_items');
});

test('the built-in is first and trusted; a same-named server is skipped; other apps settings are not read', () => {
  const ws = newWs('ws-order');
  setup('data-order');
  // A fake home whose ~/.claude.json (Claude Code's settings) lists a server: Comedy Harness doesn't read it.
  const home = path.join(tmp, 'fake-home');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { 'from-claude-code': { type: 'stdio', command: 'something', args: [] } } }));
  const saveProfile = process.env.USERPROFILE; const saveHome = process.env.HOME;
  process.env.USERPROFILE = home; process.env.HOME = home;
  try {
    const list = mcpConfigs({ customizations: { mcpServers: [{ name: 'codegraph', command: 'codegraph', args: ['serve', '--mcp'] }] } }, ws);
    assert.equal(list[0].name, 'codegraph');
    assert.equal(list[0].source, 'built-in');
    assert.equal(list[0].builtIn, 'codegraph');
    assert.equal(list[0].trusted, true);
    assert.equal(list.filter((c) => c.name.toLowerCase() === 'codegraph').length, 1, 'the same-named one added here is skipped');
    assert.ok(!list.some((c) => c.name === 'from-claude-code'), "Claude Code's settings are not read");
    const st = mcpServers({}, ws).find((x) => x.name === 'codegraph');
    assert.equal(st.builtIn, 'codegraph');
    assert.equal(st.downloads, false);
  } finally {
    if (saveProfile === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = saveProfile;
    if (saveHome === undefined) delete process.env.HOME; else process.env.HOME = saveHome;
  }
});

test('alwaysLoad follows the index', () => {
  setup('data-load');
  const on = newWs('ws-indexed'); fs.mkdirSync(path.join(on, '.codegraph'), { recursive: true }); fs.writeFileSync(path.join(on, '.codegraph', 'codegraph.db'), 'x');
  const off = newWs('ws-bare');
  assert.equal(mcpConfigs({}, on).find((c) => c.name === 'codegraph').alwaysLoad, true);
  assert.equal(mcpConfigs({}, off).find((c) => c.name === 'codegraph').alwaysLoad, false);
  assert.equal(codegraphIndexRoot(on), on);
  assert.equal(codegraphIndexRoot(off), '');
  // A sub-folder of an indexed project finds the index above it.
  const sub = path.join(on, 'lib'); fs.mkdirSync(sub, { recursive: true });
  assert.equal(codegraphIndexRoot(sub), on);
  // A .codegraph folder without codegraph.db is not an index: the home folder's is CodeGraph's own settings (daemons,
  // telemetry), and counting it made every folder under home look indexed.
  const settingsLike = newWs('fake-home-settings'); fs.mkdirSync(path.join(settingsLike, '.codegraph', 'daemons'), { recursive: true });
  const project = path.join(settingsLike, 'proj'); fs.mkdirSync(project, { recursive: true });
  assert.equal(codegraphIndexRoot(project), '');
  assert.equal(mcpConfigs({}, project).find((c) => c.name === 'codegraph').alwaysLoad, false);
});

test('index buttons: a new index is init, an existing one syncs or rebuilds, and a sub-folder works on the index above', async () => {
  setup('data-buttons');
  const ws = newWs('ws-buttons');
  const marker = path.join(ws, '.codegraph', 'synced.txt');
  let st = await codegraphIndex(ws, {});
  assert.equal(st.project.indexed, true);
  assert.ok(!fs.existsSync(marker), 'a new index is made with init');
  st = await codegraphIndex(ws, {});
  assert.ok(fs.existsSync(marker), 'Update index syncs what changed');
  st = await codegraphIndex(ws, { rebuild: true });
  assert.ok(!fs.existsSync(marker), 'Rebuild index rebuilds from scratch');
  // A chat in a sub-folder: the status names the project's root, and the buttons work there (no second index).
  const sub = path.join(ws, 'src'); fs.mkdirSync(sub, { recursive: true });
  st = await codegraphStatus(sub);
  assert.equal(st.project.indexed, true);
  assert.equal(path.resolve(st.project.root), path.resolve(ws));
  await codegraphIndex(sub, {});
  assert.ok(!fs.existsSync(path.join(sub, '.codegraph')), 'no nested index');
  assert.ok(fs.existsSync(marker));
  st = await codegraphRemove(sub);
  assert.equal(st.project.indexed, false);
  assert.ok(!fs.existsSync(path.join(ws, '.codegraph')), 'the project’s index is the one removed');
  // Nothing to remove: just the status.
  st = await codegraphRemove(ws);
  assert.equal(st.project.indexed, false);
});

test('status: no folder gives the version only; the home folder is blocked for a new index', async () => {
  const none = await codegraphStatus('');
  assert.equal(none.found, true);
  assert.equal(none.version, '9.9.9-fake');
  assert.equal(none.project, null);
  const home = await codegraphStatus(os.homedir());
  if (!home.project.indexed) assert.equal(home.project.blocked, 'home');
  const ws = newWs('ws-open');
  assert.equal((await codegraphStatus(ws)).project.blocked, '');
});

test('the tool is mcp_codegraph_explore, read-only, with the built-in short instructions', async () => {
  const ws = newWs('ws-tools');
  const dataDir = setup('data-tools');
  await codegraphIndex(ws, {});
  const r = await mcpTools({}, ws, { wait: 20000 });
  const cg = r.servers.find((x) => x.name === 'codegraph');
  assert.deepEqual(cg.toolDefs.map((t) => t.name), ['mcp_codegraph_explore']);
  assert.equal(cg.toolDefs[0].tool, 'codegraph_explore');
  assert.equal(cg.toolDefs[0].readOnly, true);
  assert.equal(cg.instructions, INSTRUCTIONS, 'the built-in instructions stand in for the server’s long ones');
  assert.ok(cg.instructions.length <= 400);
  assert.ok(fs.existsSync(path.join(dataDir, 'mcp-catalog.json')));
  stopMcp();
});

test('projectPath is forced to the chat folder', async () => {
  const ws = newWs('ws-path');
  setup('data-path');
  await codegraphIndex(ws, {});
  await mcpTools({}, ws, { wait: 20000 });
  const base = path.resolve(ws);
  assert.equal(echoArgs(await mcpCall({}, ws, 'mcp_codegraph_explore', { query: 'x' })).projectPath, base);
  assert.equal(echoArgs(await mcpCall({}, ws, 'mcp_codegraph_explore', { query: 'x', projectPath: 'sub' })).projectPath, path.resolve(base, 'sub'));
  assert.equal(echoArgs(await mcpCall({}, ws, 'mcp_codegraph_explore', { query: 'x', projectPath: '../../elsewhere' })).projectPath, base);
  assert.equal(echoArgs(await mcpCall({}, ws, 'mcp_codegraph_explore', { query: 'x', projectPath: os.tmpdir() })).projectPath, base);
  stopMcp();
});

test('no index: the message comes back without starting the server', async () => {
  stopMcp();
  const ws = newWs('ws-noindex');
  setup('data-noindex');
  const marker = path.join(tmp, 'serve-marker.txt');
  process.env.CODEGRAPH_FAKE_SERVE_LOG = marker;
  try {
    const out = await mcpCall({}, ws, 'mcp_codegraph_explore', { query: 'x' });
    assert.match(out, /no CodeGraph index/);
    assert.match(out, /Indexing is the user's decision/);
    assert.match(out, /search_files, read_file/);
    assert.ok(!fs.existsSync(marker), 'the server was never started');
    assert.equal(mcpServers({}, ws).find((x) => x.name === 'codegraph').state, 'not-started');
  } finally { delete process.env.CODEGRAPH_FAKE_SERVE_LOG; }
  // No folder at all: a clear error.
  await assert.rejects(mcpCall({}, '', 'mcp_codegraph_explore', { query: 'x' }), /project folder/);
});

test('approval: codegraph explore is a read (asks only in the ask preset)', () => {
  const call = { name: 'mcp_codegraph_explore', args: { query: 'x' } };
  const ctx = (preset, extra = {}) => ({ preset, isMcp: () => true, ...extra });
  assert.equal(needsApproval(call, ctx('ask')), true);
  for (const p of ['reads', 'workspace', 'sandbox', 'all']) assert.equal(needsApproval(call, ctx(p)), false, p);
  assert.equal(needsApproval(call, ctx('ask', { grants: ['mcp_codegraph_explore'] })), false);
  assert.equal(approvalDecision(call, ctx('ask')), 'ask');
  assert.equal(approvalDecision(call, ctx('reads')), 'run');
  assert.equal(approvalDecision(call, ctx('dontask')), 'run');
  // Another MCP tool still asks outside Turbo.
  assert.equal(needsApproval({ name: 'mcp_pantry_add_item', args: {} }, ctx('reads')), true);
  assert.equal(needsApproval({ name: 'mcp_pantry_add_item', args: {} }, ctx('all')), false);
});

test('scan skips .codegraph like other tool folders', async () => {
  assert.equal(skipDirReason(tmp, '.codegraph'), 'code index');
  const ws = newWs('ws-scan');
  fs.mkdirSync(path.join(ws, '.codegraph'), { recursive: true });
  fs.writeFileSync(path.join(ws, '.codegraph', 'big.db'), 'x');
  fs.writeFileSync(path.join(ws, 'a.js'), 'export const a = 1;\n');
  const r = await scanTree(ws, { depth: 2 });
  assert.ok(r.skipped.includes('.codegraph'));
  assert.match(r.text, /\.codegraph\/ {2}\(code index, not listed\)/);
  assert.match(r.text, /a\.js/);
});

test('codegraphIndex and codegraphRemove refuse the wrong folders', async () => {
  setup('data-guard');
  const ws = newWs('ws-guard');
  await assert.rejects(codegraphIndex('', {}), (e) => e.code === 'no-folder');
  await assert.rejects(codegraphIndex('ssh://user@host/proj', {}), (e) => e.code === 'remote');
  await assert.rejects(codegraphIndex(os.homedir(), {}), (e) => e.code === 'home');
  await assert.rejects(codegraphIndex(path.parse(process.cwd()).root, {}), (e) => e.code === 'home');
  await assert.rejects(codegraphRemove('', {}), (e) => e.code === 'no-folder');
  // A file where a folder should be: the program fails, and the error carries its last lines.
  const file = path.join(tmp, 'not-a-folder.txt'); fs.writeFileSync(file, 'x');
  await assert.rejects(codegraphIndex(file, {}), (e) => e.code === 'failed' && typeof e.detail === 'string');
  // A real throwaway folder indexes and removes.
  const st = await codegraphIndex(ws, {});
  assert.equal(st.project.indexed, true);
  const st2 = await codegraphRemove(ws);
  assert.equal(st2.project.indexed, false);
});

// ---- the routes, on a real server process with the fake program
function startServer(extraEnv) {
  const port = 7900 + Math.floor(Math.random() * 80);
  const data = path.join(tmp, `srv-${port}`);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'), COMEDY_CODEGRAPH_BIN: FIXTURE, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1', 'content-type': 'application/json' };
  const get = async (p) => { const r = await fetch(`${base}${p}`, { headers: H }); return { status: r.status, body: await r.json() }; };
  const post = async (p, b) => { const r = await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; };
  const ready = new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
  return { child, get, post, ready, base };
}

test('routes: status, index, remove, the built-in entry, and error codes', { timeout: 120000 }, async () => {
  const ws = newWs('ws-route');
  const srv = startServer({});
  try {
    await srv.ready;
    const q = `workspace=${encodeURIComponent(ws)}`;
    let r = await srv.get(`/api/codegraph?${q}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.found, true);
    assert.equal(r.body.project.indexed, false);
    r = await srv.post('/api/codegraph/index', { workspace: ws });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.project.indexed, true);
    assert.equal(r.body.project.files, 2);
    r = await srv.get(`/api/codegraph?${q}`);
    assert.equal(r.body.project.indexed, true);
    // The page's MCP list carries the built-in codegraph entry.
    const cust = await srv.get(`/api/customizations?${q}`);
    const cg = cust.body.mcpServers.find((x) => x.name === 'codegraph');
    assert.ok(cg, 'codegraph is in the MCP list');
    assert.equal(cg.builtIn, 'codegraph');
    assert.equal(cg.source, 'built-in');
    const rea = cust.body.mcpServers.find((x) => x.name === 'rea');
    if (rea) assert.equal(rea.builtIn, 'rea');
    const servers = await srv.get(`/api/mcp/servers?${q}`);
    assert.equal(servers.body.servers.find((x) => x.name === 'codegraph').builtIn, 'codegraph');
    // Remove.
    r = await srv.post('/api/codegraph/remove', { workspace: ws });
    assert.equal(r.status, 200);
    assert.equal(r.body.project.indexed, false);
    // Error codes.
    assert.deepEqual(await srv.post('/api/codegraph/index', { workspace: '' }), { status: 400, body: { error: 'no-folder', detail: '' } });
    assert.deepEqual(await srv.post('/api/codegraph/index', { workspace: 'ssh://user@host/proj' }), { status: 400, body: { error: 'remote', detail: '' } });
    assert.deepEqual(await srv.post('/api/codegraph/index', { workspace: os.homedir() }), { status: 400, body: { error: 'home', detail: '' } });
    assert.deepEqual(await srv.post('/api/codegraph/index', { workspace: path.parse(process.cwd()).root }), { status: 400, body: { error: 'home', detail: '' } });
    assert.deepEqual(await srv.post('/api/codegraph/remove', { workspace: '' }), { status: 400, body: { error: 'no-folder', detail: '' } });
    const file = path.join(tmp, 'route-not-folder.txt'); fs.writeFileSync(file, 'x');
    r = await srv.post('/api/codegraph/index', { workspace: file });
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'failed');
    assert.ok(typeof r.body.detail === 'string');
  } finally { srv.child.kill(); }
});

test('routes: not-installed when codegraph cannot be found', { timeout: 60000 }, async () => {
  const ws = newWs('ws-notinstalled');
  // No override, no codegraph on PATH, and no per-user install folder: findCodegraph returns null.
  const srv = startServer({ COMEDY_CODEGRAPH_BIN: '', PATH: path.dirname(process.execPath), LOCALAPPDATA: '' });
  try {
    await srv.ready;
    const r = await srv.get(`/api/codegraph?workspace=${encodeURIComponent(ws)}`);
    assert.equal(r.body.found, false);
    assert.equal(r.body.project, null);
    const idx = await srv.post('/api/codegraph/index', { workspace: ws });
    assert.deepEqual(idx, { status: 400, body: { error: 'not-installed', detail: '' } });
  } finally { srv.child.kill(); }
});

test('live: the real codegraph indexes a throwaway folder and answers explore', { skip: !REAL_BIN, timeout: 180000 }, async () => {
  const save = process.env.COMEDY_CODEGRAPH_BIN;
  delete process.env.COMEDY_CODEGRAPH_BIN;
  const liveTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-cg-live-'));
  const ws = path.join(liveTmp, 'proj');
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, 'a.js'), 'export function greet(name) { return hello(name); }\n');
  fs.writeFileSync(path.join(ws, 'b.js'), 'export function hello(name) { return "hi " + name; }\n');
  configureMcp({ dataDir: path.join(liveTmp, 'data'), isDownload: () => false, builtInServers });
  try {
    const st = await codegraphIndex(ws, {});
    assert.equal(st.found, true);
    assert.equal(st.project.indexed, true);
    await mcpTools({}, ws, { wait: 60000 });
    const out = await mcpCall({}, ws, 'mcp_codegraph_explore', { query: 'greet' }, { timeoutMs: 120000 });
    console.log(`LIVE CODEGRAPH (real ${REAL_BIN}) returned:\n${out.slice(0, 1600)}`);
    assert.match(out, /From the MCP server "codegraph"/);
    assert.ok(out.length > 80, 'the real server answered with more than the mark');
    stopMcp();
    // Update index (sync) on the real program, and its version without a folder.
    fs.writeFileSync(path.join(ws, 'c.js'), 'export const c = () => 3;\n');
    const synced = await codegraphIndex(ws, {});
    assert.equal(synced.project.indexed, true);
    assert.ok(synced.project.files >= 3, `sync picked up the new file (${synced.project.files})`);
    assert.match((await codegraphStatus('')).version, /^\d+\.\d+/);
  } finally {
    stopMcp();
    if (save === undefined) delete process.env.COMEDY_CODEGRAPH_BIN; else process.env.COMEDY_CODEGRAPH_BIN = save;
    await new Promise((r) => setTimeout(r, 400)); // let the killed process release its files (Windows)
    fs.rmSync(liveTmp, { recursive: true, force: true });
  }
});
