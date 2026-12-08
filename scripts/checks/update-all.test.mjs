// Checks for "Update all" (2026-12-05): the button beside the name in the app and `comedy update` fetch every plugin
// again from its source and restart every allowed MCP server; what would download is named first and left alone
// without the OK. Also: saving a chat says whether its folder exists (the "(missing)" chip follows the folder), and
// the CLI banner counts MCP servers beside REA as "+N MCP" and shows the plugins.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderBanner, setColorEnabled, stripAnsi } from '../../lib/cli-ui.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-update-all-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch { /* a stopped server's helper still closing: the temp folder goes later */ } });

test('the CLI banner: REA plus the other MCP servers as +N, servers waiting for Allow, and plugins', () => {
  setColorEnabled(false);
  const status = (o) => stripAnsi(renderBanner({ version: '1.0.0', model: { provider: 'ollama', name: 'gemma4:e4b' }, workspace: tmp, skillsCount: 26, cols: 120, ...o })).split('\n').find((l) => /skills|MCP|plugin|ready/.test(l)) || '';
  assert.match(status({ reaReady: true, mcpCount: 1, pluginsCount: 0 }), /26 skills · REA ready · \+1 MCP · 0 plugins/);
  assert.match(status({ reaReady: false, mcpCount: 2, pluginsCount: 1 }), /26 skills · 2 MCP · 1 plugin(?!s)/);
  assert.match(status({ reaReady: true, mcpCount: 1, mcpWaiting: 1, pluginsCount: 3 }), /REA ready · \+1 MCP \(1 to allow\) · 3 plugins/);
  assert.match(status({ reaReady: true, mcpCount: 0, mcpWaiting: 2 }), /REA ready · 2 MCP to allow/);
  assert.doesNotMatch(status({ reaReady: true, mcpCount: 1 }), /plugin/, 'no plugin count when the caller gives none');
});

test('update all: a folder plugin is fetched again (kept off when off), an npm one waits for the OK, MCP servers restart; saving says whether the folder exists', { timeout: 90000 }, async () => {
  const ws = path.join(tmp, 'ws'); fs.mkdirSync(ws, { recursive: true });
  const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true });
  const data = path.join(tmp, 'data');
  // The plugin's source folder (a local folder: no download), with an MCP server.
  const MOCK = path.join(tmp, 'mock-mcp.mjs');
  fs.writeFileSync(MOCK, `import readline from 'node:readline';
readline.createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l); const out = (r) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: r }) + '\\n');
  if (m.method === 'initialize') out({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'mock', version: '2.0.0' } });
  else if (m.method === 'tools/list') out({ tools: [{ name: 'ping', description: 'Ping', inputSchema: { type: 'object', properties: {} } }] });
  else if (m.id !== undefined) out({}); });`);
  const src = path.join(tmp, 'src', 'demo');
  const man = (v) => { fs.mkdirSync(path.join(src, '.comedy-plugin'), { recursive: true }); fs.writeFileSync(path.join(src, '.comedy-plugin', 'plugin.json'), JSON.stringify({ name: 'demo', version: v })); };
  man('1.0.0');
  fs.writeFileSync(path.join(src, '.mcp.json'), JSON.stringify({ mcpServers: { server: { command: process.execPath, args: [MOCK] } } }));
  fs.mkdirSync(path.join(src, 'skills', 'demo-guide'), { recursive: true });
  fs.writeFileSync(path.join(src, 'skills', 'demo-guide', 'SKILL.md'), '---\nname: demo-guide\ndescription: d\n---\nv1');
  // A plugin that came from npm (already installed: updating it downloads).
  fs.mkdirSync(path.join(data, 'plugins', 'remote'), { recursive: true });
  fs.writeFileSync(path.join(data, 'plugins', 'remote', 'plugin.json'), JSON.stringify({ name: 'remote', version: '1.0.0' }));
  fs.writeFileSync(path.join(data, 'plugins.json'), JSON.stringify({ plugins: { remote: { version: '1.0.0', source: 'npm:comedy-remote-plugin-test', kind: 'plugin', enabled: true } }, marketplaces: [] }));

  const port = 7680 + Math.floor(Math.random() * 80);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
    const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
    const pv = await post('/api/plugins/preview', { source: src });
    assert.deepEqual(await post('/api/plugins/install', { token: pv.token }), { ok: true, name: 'demo' });

    // The plan: the folder plugin updates without a download; the npm one would download.
    const plan = await get(`/api/update-all?workspace=${encodeURIComponent(ws)}`);
    assert.deepEqual(plan.plugins.map((p) => [p.name, p.canUpdate, p.download]).sort(), [['demo', true, false], ['remote', true, true]]);
    assert.deepEqual(plan.downloads, ['remote']);
    assert.ok(plan.mcp.some((x) => x.name === 'demo-server'));

    // A new version in the source; without downloads the npm plugin is left as it is.
    man('1.1.0');
    fs.writeFileSync(path.join(src, 'skills', 'demo-guide', 'SKILL.md'), '---\nname: demo-guide\ndescription: d\n---\nv2');
    const r = await post('/api/update-all', { workspace: ws, downloads: false });
    const demo = r.plugins.find((p) => p.name === 'demo');
    assert.deepEqual([demo.ok, demo.from, demo.version], [true, '1.0.0', '1.1.0']);
    assert.deepEqual(r.plugins.find((p) => p.name === 'remote'), { name: 'remote', ok: false, skipped: true, error: 'needs a download' });
    assert.match(fs.readFileSync(path.join(data, 'plugins', 'demo', 'skills', 'demo-guide', 'SKILL.md'), 'utf8'), /v2/);
    const ms = r.mcp.find((x) => x.name === 'demo-server');
    assert.deepEqual([ms.ok, ms.tools, ms.version], [true, 1, '2.0.0']);
    assert.equal(ms.restarted, true, 'a program on this PC can only start again (nothing to look up)');
    assert.equal(ms.how, 'local');
    assert.ok(r.rea === null || typeof r.rea.ok === 'boolean', 'REA is listed again when installed');
    assert.ok(Array.isArray(r.codeTools), 'code intelligence is part of the update');
    assert.ok(Array.isArray(plan.codeTools) && Array.isArray(plan.lookups));

    // Pressed again with nothing new: the plugin is already up to date and is not copied again.
    const stamp = fs.statSync(path.join(data, 'plugins', 'demo', 'skills', 'demo-guide', 'SKILL.md')).mtimeMs;
    const again = await post('/api/update-all', { workspace: ws, downloads: false });
    const demo2 = again.plugins.find((p) => p.name === 'demo');
    assert.deepEqual([demo2.ok, demo2.upToDate, demo2.version], [true, true, '1.1.0']);
    assert.equal(fs.statSync(path.join(data, 'plugins', 'demo', 'skills', 'demo-guide', 'SKILL.md')).mtimeMs, stamp);

    // A plugin that was off stays off after the update.
    await post('/api/plugins/toggle', { name: 'demo', enabled: false });
    await post('/api/update-all', { workspace: ws });
    assert.equal((await get('/api/plugins')).plugins.find((p) => p.name === 'demo').enabled, false);

    // Saving a chat says whether its folder exists, for the "(missing)" chip.
    const gone = path.join(tmp, 'deleted-folder');
    const put = async (workspace) => (await fetch(`${base}/api/sessions/upd1`, { method: 'PUT', headers: H, body: JSON.stringify({ id: 'upd1', title: 't', workspace, messages: [{ role: 'user', content: 'hi' }] }) })).json();
    assert.deepEqual(await put(gone), { ok: true, workspace: gone, workspaceExists: false });
    assert.deepEqual(await put(ws), { ok: true, workspace: ws, workspaceExists: true });
  } finally { await new Promise((r) => { child.once('exit', r); child.kill(); }); }
});
