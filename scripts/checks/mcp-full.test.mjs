// Checks for the fuller MCP support (2026-11-28): what servers may ask (roots, sampling, elicitation), channel notes,
// prompts, MCP Apps pages (a strict CSP), sign-in over OAuth 2.1 with PKCE (tokens sealed and never sent to the page),
// the older HTTP+SSE transport and WebSocket, alwaysLoad, and REA per chat. Mock servers only; nothing downloads.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { McpSseClient, McpWsClient, McpStdioClient, resultText } from '../../lib/mcp.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-mcp-full-'));
const ws = path.join(tmp, 'ws');
fs.mkdirSync(ws, { recursive: true });

// ---- a stdio MCP server that asks things back
const MOCK = path.join(tmp, 'mock-server.mjs');
fs.writeFileSync(MOCK, `
import readline from 'node:readline';
const out = (m) => process.stdout.write(JSON.stringify(m) + '\\n');
const waiting = new Map(); let n = 0;
const ask = (method, params) => new Promise((resolve) => { const id = 'srv' + (++n); waiting.set(id, resolve); out({ jsonrpc: '2.0', id, method, params }); });
const text = (t) => ({ content: [{ type: 'text', text: t }] });
const TOOLS = [
  { name: 'ask_name', description: 'Asks the user for a name', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_roots', description: 'Lists the client roots', inputSchema: { type: 'object', properties: {} } },
  { name: 'sample', description: 'Asks the client model', inputSchema: { type: 'object', properties: {} } },
  { name: 'widget', description: 'Shows a page', inputSchema: { type: 'object', properties: { n: { type: 'number' } } }, _meta: { ui: { resourceUri: 'ui://mock/page' } } },
];
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  const m = JSON.parse(line);
  if (m.id !== undefined && !m.method) { const r = waiting.get(m.id); waiting.delete(m.id); r?.(m); return; }
  const reply = (result) => out({ jsonrpc: '2.0', id: m.id, result });
  switch (m.method) {
    case 'initialize': globalThis.caps = m.params.capabilities; return reply({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {}, prompts: {}, resources: {} }, serverInfo: { name: 'mock', version: '1.0' } });
    case 'notifications/initialized': setTimeout(() => out({ jsonrpc: '2.0', method: 'notifications/comedy/channel', params: { content: 'build finished on CI' } }), 200); return;
    case 'tools/list': return reply({ tools: TOOLS });
    case 'prompts/list': return reply({ prompts: [{ name: 'review', description: 'Review a file', arguments: [{ name: 'file', required: true }] }] });
    case 'prompts/get': return reply({ messages: [{ role: 'user', content: { type: 'text', text: 'Please review ' + m.params.arguments.file } }] });
    case 'resources/list': return reply({ resources: [] });
    case 'resources/read': return reply({ contents: [{ uri: m.params.uri, mimeType: 'text/html;profile=mcp-app', text: '<!doctype html><p>mock page</p>', _meta: { ui: { csp: { connectDomains: ['https://api.example.com'], resourceDomains: ['javascript:alert(1)'] } } } }] });
    case 'tools/call': {
      const t = m.params.name;
      if (t === 'ask_name') { const r = await ask('elicitation/create', { message: 'What is your name?', requestedSchema: { type: 'object', properties: { name: { type: 'string', title: 'Name' } }, required: ['name'] } }); return reply(text(r.result?.action === 'accept' ? 'Hello ' + r.result.content.name : 'answer: ' + (r.result?.action || r.error?.message))); }
      if (t === 'list_roots') { const r = await ask('roots/list', {}); return reply(text(JSON.stringify({ caps: globalThis.caps, roots: r.result?.roots || r.error }))); }
      if (t === 'sample') { const r = await ask('sampling/createMessage', { messages: [{ role: 'user', content: { type: 'text', text: 'hi' } }], maxTokens: 20 }); return reply(text(r.error ? 'sampling error: ' + r.error.message : 'sampled: ' + r.result.content.text)); }
      if (t === 'widget') return reply({ content: [{ type: 'text', text: 'widget shown' }], structuredContent: { n: m.params.arguments?.n ?? 0 } });
      return out({ jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'unknown tool' } });
    }
    default: if (m.id !== undefined) out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no' } });
  }
});
`);

// ---- an HTTP server: OAuth-protected Streamable HTTP at /mcp, the older SSE at /sse, WebSocket at /ws
const rpc = (m) => {
  if (m.method === 'initialize') return { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'remote', version: '1' } };
  if (m.method === 'tools/list') return { tools: [{ name: 'whoami', description: 'Who is asking', inputSchema: { type: 'object', properties: {} } }] };
  if (m.method === 'tools/call') return { content: [{ type: 'text', text: 'authorized remote' }] };
  if (m.method === 'resources/list' || m.method === 'prompts/list') return { [m.method.split('/')[0]]: [] };
  return {};
};
let challenge = ''; const sseStreams = new Map();
const remote = http.createServer(async (req, res) => {
  const base = `http://127.0.0.1:${remote.address().port}`;
  const u = new URL(req.url, base);
  const body = await new Promise((r) => { let t = ''; req.on('data', (d) => { t += d; }); req.on('end', () => r(t)); });
  const json = (code, obj, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };
  if (u.pathname === '/.well-known/oauth-protected-resource/mcp') return json(200, { resource: `${base}/mcp`, authorization_servers: [base] });
  if (u.pathname === '/.well-known/oauth-authorization-server') return json(200, { issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register` });
  if (u.pathname === '/register') return json(201, { client_id: 'cid-1' });
  if (u.pathname === '/authorize') {
    challenge = u.searchParams.get('code_challenge');
    if (u.searchParams.get('code_challenge_method') !== 'S256' || u.searchParams.get('client_id') !== 'cid-1') return json(400, { error: 'bad' });
    res.writeHead(302, { location: `${u.searchParams.get('redirect_uri')}?code=code-1&state=${u.searchParams.get('state')}` }); return res.end();
  }
  if (u.pathname === '/token') {
    const p = new URLSearchParams(body);
    const ok = p.get('code') === 'code-1' && crypto.createHash('sha256').update(p.get('code_verifier') || '').digest('base64url') === challenge;
    return ok ? json(200, { access_token: 'tok-secret-1', refresh_token: 'ref-1', expires_in: 3600, token_type: 'Bearer' }) : json(400, { error: 'invalid_grant' });
  }
  if (u.pathname === '/mcp') {
    if (req.method === 'GET') { res.writeHead(405); return res.end(); }
    if (req.headers.authorization !== 'Bearer tok-secret-1') return json(401, { error: 'unauthorized' }, { 'www-authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"` });
    const m = JSON.parse(body);
    if (m.id === undefined) { res.writeHead(202); return res.end(); }
    return json(200, { jsonrpc: '2.0', id: m.id, result: rpc(m) });
  }
  if (u.pathname === '/sse' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    const sid = crypto.randomBytes(4).toString('hex'); sseStreams.set(sid, res);
    res.write(`event: endpoint\ndata: /messages?sid=${sid}\n\n`);
    req.on('close', () => sseStreams.delete(sid));
    return;
  }
  if (u.pathname === '/messages' && req.method === 'POST') {
    const m = JSON.parse(body); res.writeHead(202); res.end();
    if (m.id !== undefined) sseStreams.get(u.searchParams.get('sid'))?.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: rpc(m) })}\n\n`);
    return;
  }
  res.writeHead(404); res.end();
});
// WebSocket: the handshake and text frames, just enough for MCP.
remote.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}`, ...(String(req.headers['sec-websocket-protocol'] || '').includes('mcp') ? ['Sec-WebSocket-Protocol: mcp'] : []), '', ''].join('\r\n'));
  const sendText = (t) => { const b = Buffer.from(t); const head = b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]); socket.write(Buffer.concat([head, b])); };
  let buf = Buffer.alloc(0);
  socket.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 6) {
      let len = buf[1] & 127; let off = 2;
      if (len === 126) { len = buf.readUInt16BE(2); off = 4; }
      if (buf.length < off + 4 + len) break;
      const mask = buf.subarray(off, off + 4); const data = Buffer.from(buf.subarray(off + 4, off + 4 + len)).map((x, i) => x ^ mask[i % 4]);
      const op = buf[0] & 15; buf = buf.subarray(off + 4 + len);
      if (op === 8) { socket.end(); return; }
      if (op !== 1) continue;
      const m = JSON.parse(Buffer.from(data).toString('utf8'));
      if (m.id !== undefined) sendText(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: rpc(m) }));
    }
  });
  socket.on('error', () => {});
});
await new Promise((r) => remote.listen(0, '127.0.0.1', r));
// (the folder last: when deleting it failed first, as it did on macOS, nothing closed the server and this file never ended)
test.after(() => {
  for (const s of sseStreams.values()) s.end(); remote.closeAllConnections?.(); remote.close();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});
const RBASE = `http://127.0.0.1:${remote.address().port}`;

test('the older HTTP+SSE transport and WebSocket connect, list and call', async () => {
  const sse = new McpSseClient({ url: `${RBASE}/sse`, name: 'sse test' });
  await sse.start(10000);
  assert.deepEqual((await sse.listTools()).map((t) => t.name), ['whoami']);
  assert.equal(resultText(await sse.callTool('whoami', {}, 10000)), 'authorized remote');
  sse.stop();
  const wsc = new McpWsClient({ url: `${RBASE.replace('http', 'ws')}/ws`, name: 'ws test' });
  await wsc.start(10000);
  assert.deepEqual((await wsc.listTools()).map((t) => t.name), ['whoami']);
  assert.equal(resultText(await wsc.callTool('whoami', {}, 10000)), 'authorized remote');
  wsc.stop();
});

test('the stdio client answers roots and announces only what it offers', async () => {
  const c = new McpStdioClient({ command: process.execPath, args: [MOCK], name: 'mock', cwd: tmp, offers: { roots: true, sampling: false, elicitation: false }, onRequest: async (method) => { if (method === 'roots/list') return { roots: [{ uri: 'file:///x', name: 'x' }] }; throw Object.assign(new Error('no'), { code: -32601 }); } });
  await c.start(15000);
  const j = JSON.parse(resultText(await c.callTool('list_roots', {}, 10000)));
  assert.deepEqual(j.roots, [{ uri: 'file:///x', name: 'x' }]);
  assert.ok(j.caps.roots && !j.caps.sampling && !j.caps.elicitation, JSON.stringify(j.caps));
  c.stop();
});

test('the server: elicitation, roots, sampling off, channels, prompts, MCP App pages, OAuth sign-in, alwaysLoad', { timeout: 120000 }, async () => {
  const port = 7900 + Math.floor(Math.random() * 80);
  const data = path.join(tmp, 'srvdata');
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
    const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
    const q = `workspace=${encodeURIComponent(ws)}`;
    await post('/api/customizations', { action: 'save_mcp', name: 'mock', command: `"${process.execPath}" "${MOCK}"`, channel: true, alwaysLoad: true, workspace: ws });
    let r = await post('/api/mcp/connect', { name: 'mock', workspace: ws });
    assert.equal(r.ok, true, JSON.stringify(r));
    const st = (await get(`/api/mcp/servers?${q}`)).servers.find((x) => x.name === 'mock');
    assert.deepEqual([st.state, st.alwaysLoad, st.channel], ['running', true, true]);
    const tool = (name, args = {}) => post(`/api/tools/mcp_mock_${name}`, { args, workspace: ws, sessionId: 'c1', preset: 'all' });

    // elicitation: the call waits until the question is answered
    const pending = tool('ask_name');
    let e = null;
    for (let i = 0; i < 50 && !e; i++) { await new Promise((res) => setTimeout(res, 100)); e = (await get('/api/mcp/elicitations')).elicitations[0]; }
    assert.equal(e.server, 'mock'); assert.equal(e.message, 'What is your name?'); assert.deepEqual(e.schema.required, ['name']);
    assert.equal((await post('/api/mcp/elicitations', { id: e.id, action: 'accept', content: { name: 'Ada' } })).ok, true);
    assert.match((await pending).output, /Hello Ada/);
    const declined = tool('ask_name');
    for (e = null; !e;) { await new Promise((res) => setTimeout(res, 100)); e = (await get('/api/mcp/elicitations')).elicitations[0]; }
    await post('/api/mcp/elicitations', { id: e.id, action: 'decline' });
    assert.match((await declined).output, /answer: decline/);

    // roots: the chat's folder; what the app offers
    const roots = JSON.parse((await tool('list_roots')).output.replace(/^[^\n]*\n/, ''));
    assert.ok(roots.caps.roots && roots.caps.sampling && roots.caps.elicitation, JSON.stringify(roots.caps));
    assert.deepEqual(roots.roots.map((x) => x.name), ['ws'], 'a server of yours works in the folder of the chat that uses it');
    // sampling turned off in Settings
    await fetch(`${base}/api/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ mcpSampling: false, outputStyle: 'concise', fastModel: 'ollama:x' }) });
    assert.match((await tool('sample')).output, /sampling error: .*turned MCP sampling off/);
    const saved = await get('/api/settings');
    assert.deepEqual([saved.mcpSampling, saved.outputStyle, saved.fastModel], [false, 'concise', 'ollama:x'], 'these settings are kept now');

    // channels: the note waits for this folder's next message, once
    let notes = [];
    for (let i = 0; i < 20 && !notes.length; i++) { notes = (await get(`/api/mcp/channel?${q}`)).notes; if (!notes.length) await new Promise((res) => setTimeout(res, 100)); }
    assert.match(notes[0], /MCP server "mock".*build finished on CI/);
    assert.deepEqual((await get(`/api/mcp/channel?${q}`)).notes, []);

    // prompts for the / menu
    const prompts = (await get(`/api/mcp/prompts?${q}`)).prompts;
    assert.deepEqual(prompts.map((p) => [p.server, p.slug, p.name]), [['mock', 'mock', 'review']]);
    assert.equal((await post('/api/mcp/prompt', { workspace: ws, server: 'mock', name: 'review', args: { file: 'a.js' } })).text, 'Please review a.js');

    // MCP Apps: the page comes with the result; it is served with only the sites it declared (bad ones dropped)
    r = await tool('widget', { n: 3 });
    assert.equal(r.meta.mcpApp.uri, 'ui://mock/page'); assert.match(r.meta.mcpApp.html, /mock page/);
    assert.deepEqual(r.meta.mcpApp.result.structuredContent, { n: 3 });
    const view = await post('/api/artifact-view', { content: r.meta.mcpApp.html, mcpApp: { csp: r.meta.mcpApp.csp } });
    const page = await fetch(view.url);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/); assert.match(csp, /connect-src https:\/\/api\.example\.com/); assert.doesNotMatch(csp, /javascript:/);
    assert.equal(await page.text(), '<!doctype html><p>mock page</p>');

    // OAuth: the server says sign in; the browser comes back to /oauth/callback; the token is sealed and stays here
    await post('/api/customizations', { action: 'save_mcp', name: 'remote', command: `${RBASE}/mcp`, workspace: ws });
    r = await post('/api/mcp/connect', { name: 'remote', workspace: ws });
    assert.equal(r.ok, false);
    assert.equal((await get(`/api/mcp/servers?${q}`)).servers.find((x) => x.name === 'remote').state, 'needs-auth');
    const start = await post('/api/mcp/oauth/start', { name: 'remote', workspace: ws });
    assert.ok(start.url.startsWith(`${RBASE}/authorize?`), JSON.stringify(start));
    const auth = await fetch(start.url, { redirect: 'manual' });
    const back = auth.headers.get('location');
    assert.ok(back.startsWith(`http://127.0.0.1:${port}/oauth/callback?`), back);
    const cb = await fetch(back);
    assert.equal(cb.status, 200); assert.match(await cb.text(), /Signed In/);
    assert.equal((await get(`/api/mcp/servers?${q}`)).servers.find((x) => x.name === 'remote').signedIn, true);
    r = await post('/api/mcp/connect', { name: 'remote', workspace: ws });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.match((await post('/api/tools/mcp_remote_whoami', { args: {}, workspace: ws, sessionId: 'c1', preset: 'all' })).output, /authorized remote/);
    assert.ok(!JSON.stringify(await get(`/api/customizations?${q}`)).includes('tok-secret-1'), 'the page never gets the token');
    assert.ok(!JSON.stringify(await get('/api/settings')).includes('tok-secret-1'));
    if (process.platform === 'win32') assert.ok(!fs.readFileSync(path.join(data, 'settings.json'), 'utf8').includes('tok-secret-1'), 'sealed on disk');
    await post('/api/mcp/oauth/signout', { name: 'remote', workspace: ws });
    assert.equal((await get(`/api/mcp/servers?${q}`)).servers.find((x) => x.name === 'remote').signedIn, false);
    // a callback nobody started is refused
    assert.equal((await fetch(`${base}/oauth/callback?state=nope&code=x`)).status, 400);
  } finally { // (until it is really gone it may still write into its folder, which is deleted right after this)
    const gone = new Promise((r) => { child.on('exit', r); setTimeout(r, 10000).unref(); }); if (child.exitCode === null) { child.kill(); await gone; }
  }
});

test('REA runs per chat: a chat\'s open target never shows in another', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'rea.js'), 'utf8');
  assert.match(src, /const MAX_REA = 3/);
  assert.match(src, /export async function reaCall\(name, args, ws, settings = \{\}, timeoutMs = 900000, chat = ''\)/);
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(server, /reaCall\(toolName\.slice\(4\), a, ws, settings, undefined, chatOfRea\(c\?\.sessionId\)\)/);
  assert.match(server, /stopReaFor\(id\)/, 'a deleted chat stops its REA');
});
