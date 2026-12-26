// Checks for plugins and mods (2026-11-28): reading .zip and .tgz, a plugin with every part (commands, skills,
// helper agents, hooks, MCP servers, mods, settings it asks for), an MCP bundle (.mcpb), a marketplace, turning a
// plugin off, and a mod's worker script (no network, no app API).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { unzipTo, untgzTo, sourceKind, pluginParts, readManifest, fillPluginVars, bundleServer } from '../../lib/plugins.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-plugins-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

// A small zip writer (stored and deflated entries) for the checks.
function makeZip(files) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const locals = []; const centrals = []; let off = 0;
  for (const [i, [name, text]] of Object.entries(files).entries()) {
    const raw = Buffer.from(text); const deflate = i % 2 === 1; const data = deflate ? zlib.deflateRawSync(raw) : raw; const n = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(deflate ? 8 : 0, 8); lh.writeUInt32LE(crc32(raw), 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(deflate ? 8 : 0, 10); ch.writeUInt32LE(crc32(raw), 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, data); centrals.push(ch, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
function makeTgz(files) {
  const blocks = [];
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text); const h = Buffer.alloc(512);
    h.write(name, 0); h.write('0000644\0', 100); h.write(data.length.toString(8).padStart(11, '0') + '\0', 124); h.write('0', 156); h.write('ustar\0', 257);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return zlib.gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

test('archives: zip (stored and deflated) and tgz unpack; a path outside the folder is refused', () => {
  const d = path.join(tmp, 'unz');
  unzipTo(makeZip({ 'a/plugin.json': '{"name":"z"}', 'a/skills/x/SKILL.md': 'hello world' }), d);
  assert.equal(fs.readFileSync(path.join(d, 'a', 'skills', 'x', 'SKILL.md'), 'utf8'), 'hello world');
  assert.throws(() => unzipTo(makeZip({ '../evil.txt': 'x' }), path.join(tmp, 'unz2')), /outside/);
  const t = path.join(tmp, 'untgz');
  untgzTo(makeTgz({ 'package/plugin.json': '{"name":"n"}', 'package/commands/a.md': 'A' }), t);
  assert.equal(fs.readFileSync(path.join(t, 'package', 'commands', 'a.md'), 'utf8'), 'A');
  assert.deepEqual([sourceKind('owner/repo').kind, sourceKind('npm:x').kind, sourceKind('https://x.io/a.mcpb').kind, sourceKind('https://github.com/a/b').kind, sourceKind(tmp).kind], ['git', 'npm', 'url', 'git', 'dir']);
  assert.equal(sourceKind(tmp).download, false);
});

// The sample plugin.
const plug = path.join(tmp, 'market', 'plugins', 'demo');
const MOCK = path.join(tmp, 'mock-mcp.mjs');
fs.writeFileSync(MOCK, `import readline from 'node:readline';
readline.createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l); const out = (r) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: r }) + '\\n');
  if (m.method === 'initialize') out({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'demo', version: '1' } });
  else if (m.method === 'tools/list') out({ tools: [{ name: 'token', description: 'Shows the token it got', inputSchema: { type: 'object', properties: {} } }] });
  else if (m.method === 'tools/call') out({ content: [{ type: 'text', text: 'token=' + process.env.DEMO_TOKEN }] });
  else if (m.id !== undefined) out({}); });`);
const w = (f, text) => { fs.mkdirSync(path.dirname(path.join(plug, f)), { recursive: true }); fs.writeFileSync(path.join(plug, f), text); };
w('.comedy-plugin/plugin.json', JSON.stringify({ name: 'demo', version: '1.2.0', description: 'A demo plugin', userConfig: { TOKEN: { title: 'Token', sensitive: true, required: true } } }));
w('commands/hello.md', '---\ndescription: Says hello\n---\nSay hello to $ARGUMENTS from ${COMEDY_PLUGIN_ROOT}');
w('skills/demo-guide/SKILL.md', '---\nname: demo-guide\ndescription: A guide that comes with the demo plugin\n---\nDo the demo.');
w('agents/demo-agent.md', '---\nname: demo-agent\ndescription: The demo helper\n---\nYou help with demos.');
w('hooks/hooks.json', JSON.stringify({ hooks: { UserPromptSubmit: [{ command: `node -e "console.log('root:' + process.argv[1])" "\${COMEDY_PLUGIN_ROOT}"` }] } }));
w('.mcp.json', JSON.stringify({ mcpServers: { server: { command: process.execPath, args: [MOCK], env: { DEMO_TOKEN: '${user_config.TOKEN}' } } } }));
w('mods/counter.js', "let n = 0; comedy.on('tool:end', () => comedy.status(`${++n} calls`));");
w('evals/basic.json', JSON.stringify([{ name: 'hello', prompt: 'Say hello', expect: { contains: ['hello'] } }]));
fs.writeFileSync(path.join(tmp, 'market', 'marketplace.json'), JSON.stringify({ name: 'test-market', plugins: [{ name: 'demo', description: 'Demo', source: './plugins/demo' }, { name: 'remote', source: { source: 'github', repo: 'someone/remote' } }] }));

test('a plugin\'s parts and ${…} values', () => {
  const parts = pluginParts(plug, readManifest(plug));
  assert.deepEqual([parts.name, parts.commands.map((c) => c.name), parts.skills, parts.agents, parts.mcpServers.map(([n]) => n), parts.mods.map((m) => m.name), parts.evals.length], ['demo', ['demo:hello'], ['demo-guide'], ['demo-agent.md'], ['server'], ['demo:counter'], 1]);
  assert.equal(fillPluginVars('a ${COMEDY_PLUGIN_ROOT} ${user_config.K}', 'D', { K: 'v' }), 'a D v');
  assert.equal(fillPluginVars('${CLAUDE_PLUGIN_ROOT}', 'D'), '${CLAUDE_PLUGIN_ROOT}', "another tool's variable is left alone");
  const other = path.join(tmp, 'other-layout'); fs.mkdirSync(path.join(other, '.claude-plugin'), { recursive: true });
  fs.writeFileSync(path.join(other, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'other' }));
  assert.ok(!readManifest(other), "Claude Code's .claude-plugin layout is not a plugin here");
  assert.deepEqual(bundleServer('B', { server: { type: 'node', entry_point: 's.mjs', mcp_config: { command: 'node', args: ['${__dirname}/s.mjs'], env: { X: '${user_config.k}' } } } }, { k: 'q' }), { command: 'node', args: ['B/s.mjs'], env: { X: 'q' } });
});

test('the server: install with settings, every part in its place, sealed settings, mods, marketplace, off and remove', { timeout: 90000 }, async () => {
  const ws = path.join(tmp, 'ws'); fs.mkdirSync(ws, { recursive: true });
  const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true });
  const data = path.join(tmp, 'data');
  const port = 7600 + Math.floor(Math.random() * 80);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
    const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
    const q = `workspace=${encodeURIComponent(ws)}`;
    assert.deepEqual(await post('/api/plugins/source', { source: 'npm:left-pad' }), { kind: 'npm', download: true });
    // a marketplace (a folder here) and the plugin from it
    const mk = await post('/api/plugins/market/add', { source: path.join(tmp, 'market') });
    assert.equal(mk.name, 'test-market');
    const listing = await get('/api/plugins/market?name=test-market');
    assert.deepEqual(listing.plugins.map((x) => [x.name, path.isAbsolute(x.source) || x.source]), [['demo', true], ['remote', 'someone/remote']]);
    const pv = await post('/api/plugins/preview', { source: listing.plugins[0].source });
    assert.equal(pv.preview.name, 'demo'); assert.deepEqual(pv.preview.parts.commands, ['demo:hello']); assert.match(pv.preview.parts.hooks[0], /root:/);
    assert.ok(pv.preview.userConfig.TOKEN.sensitive);
    assert.deepEqual(await post('/api/plugins/install', { token: pv.token, config: { TOKEN: 'tok-plugin-777' } }), { ok: true, name: 'demo' });
    // every part in its place
    const cust = await get(`/api/customizations?${q}`);
    assert.equal(cust.skills.find((k) => k.name === 'demo-guide')?.source, 'plugin');
    assert.deepEqual(cust.pluginCommands.map((c) => c.name), ['demo:hello']);
    assert.ok(cust.pluginCommands[0].prompt.includes(path.join(data, 'plugins', 'demo')), 'the plugin root is filled in');
    assert.ok(cust.agents.some((a) => a.name === 'demo-agent'));
    const hooks = (await get(`/api/hooks?${q}`)).hooks;
    assert.deepEqual(hooks.map((h) => [h.event, h.source, h.trusted]), [['UserPromptSubmit', 'skill', true]]);
    const ran = await post('/api/hooks/run', { event: 'UserPromptSubmit', workspace: ws, sessionId: 'p1', payload: { prompt: 'x' } });
    assert.ok(ran.context.join(' ').includes(`root:${path.join(data, 'plugins', 'demo')}`), JSON.stringify(ran));
    const srv = (await get(`/api/mcp/servers?${q}`)).servers.find((x) => x.name === 'demo-server');
    assert.deepEqual([srv.source, srv.trusted], ['plugin', true]);
    assert.equal((await post('/api/mcp/connect', { name: 'demo-server', workspace: ws })).ok, true);
    assert.match((await post('/api/tools/mcp_demo_server_token', { args: {}, workspace: ws, sessionId: 'p1', preset: 'all' })).output, /token=tok-plugin-777/);
    if (process.platform === 'win32') assert.ok(!fs.readFileSync(path.join(data, 'settings.json'), 'utf8').includes('tok-plugin-777'), 'the setting is sealed on disk');
    assert.ok(!JSON.stringify(await get('/api/settings')).includes('tok-plugin-777'));
    // mods: listed, and the worker script reaches nothing
    assert.deepEqual((await get('/api/mods')).mods.map((x) => [x.name, x.source, x.enabled]), [['demo:counter', 'plugin demo', true]]);
    const wk = await fetch(`${base}/mods/demo%3Acounter/worker.js`);
    assert.equal(wk.status, 200);
    assert.match(wk.headers.get('content-security-policy'), /default-src 'none'/);
    const code = await wk.text();
    assert.match(code, /self\.comedy = \{/); assert.match(code, /comedy\.on\('tool:end'/);
    new Function(code); // it parses
    // off: its parts go
    await post('/api/plugins/toggle', { name: 'demo', enabled: false });
    await new Promise((r) => setTimeout(r, 3100));
    const off = await get(`/api/customizations?${q}`);
    assert.ok(!off.skills.some((k) => k.name === 'demo-guide') && !off.pluginCommands.length);
    assert.equal((await get(`/api/mcp/servers?${q}`)).servers.find((x) => x.name === 'demo-server'), undefined);
    assert.equal((await fetch(`${base}/mods/demo%3Acounter/worker.js`)).status, 404);
    // an MCP bundle
    const bundle = path.join(tmp, 'b.mcpb');
    fs.writeFileSync(bundle, makeZip({ 'manifest.json': JSON.stringify({ name: 'bundle-x', version: '0.1.0', description: 'A bundle', server: { type: 'node', entry_point: 'server.mjs', mcp_config: { command: process.execPath, args: ['${__dirname}/server.mjs'], env: { DEMO_TOKEN: '${user_config.key}' } } }, user_config: { key: { title: 'Key', required: true } } }), 'server.mjs': fs.readFileSync(MOCK, 'utf8') }));
    const bp = await post('/api/plugins/preview', { source: bundle });
    assert.equal(bp.preview.kind, 'mcpb');
    await post('/api/plugins/install', { token: bp.token, config: { key: 'k-1' } });
    await new Promise((r) => setTimeout(r, 3100));
    assert.equal((await post('/api/mcp/connect', { name: 'bundle-x', workspace: ws })).ok, true);
    assert.match((await post('/api/tools/mcp_bundle_x_token', { args: {}, workspace: ws, sessionId: 'p1', preset: 'all' })).output, /token=k-1/);
    // remove
    assert.equal((await post('/api/plugins/remove', { name: 'demo' })).ok, true);
    assert.ok(!fs.existsSync(path.join(data, 'plugins', 'demo')));
    assert.deepEqual((await get('/api/plugins')).plugins.map((x) => x.name), ['bundle-x']);
  } finally { child.kill(); }
});
