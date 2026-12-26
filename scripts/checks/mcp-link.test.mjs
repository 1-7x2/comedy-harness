// Checks for connecting MCP servers from a link (2026-12-04): transport auto-detect with fallback (and the transport
// remembered in the catalog), names derived from a url or package, mcp-remote kept as a direct URL server, probing a
// link, web_fetch's MCP note, manage_mcp's forgiveness (connect with a url adds it) and automatic OAuth sign-in (the
// browser is played by the check itself: the opener writes the URL to a file). Mock servers only; nothing downloads.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { configureMcp, mcpServers, mcpConnect, mcpCall, stopMcp, mcpNameFromUrl, mcpNameFromCommand, mcpRemoteFromCommand, probeMcpUrl } from '../../lib/mcpservers.js';
import { mcpLinkNote } from '../../public/lookup.js';
import { TOOL_TRIGGERS, MCP_URL_RE } from '../../public/toolrepair.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const PANTRY = path.join(HERE, 'fixtures', 'mcp-pantry.mjs');
const SSE_ONLY = path.join(HERE, 'fixtures', 'mcp-sse-only.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-mcp-link-'));

// ---- the fixtures: Streamable HTTP (pantry), SSE-only, and a locked pantry (401 without its key)
function fixture(file, args = [], env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [file, ...args], { env: { ...process.env, ...env }, windowsHide: true });
    child.stderr.on('data', (d) => { const m = /http:\/\/[^\s]+/.exec(String(d)); if (m) resolve({ url: m[0], child }); });
    child.on('error', reject);
  });
}
const pantry = await fixture(PANTRY, ['--http', '0']);
const sse = await fixture(SSE_ONLY, ['0']);
const locked = await fixture(PANTRY, ['--http', '0'], { PANTRY_HTTP_KEY: 'k1' });
const pantryBase = pantry.url.replace(/\/mcp$/, '');
const sseBase = sse.url.replace(/\/sse$/, '');
const lockedBase = locked.url.replace(/\/mcp$/, '');

// ---- an inline server whose /sse is gone (410) while /mcp speaks Streamable HTTP (the deepwiki case)
let goneHits = 0;
const gone = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/sse') { goneHits++; res.writeHead(410, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Gone. Use /mcp.' } })); }
  if (u.pathname === '/mcp' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const m = JSON.parse(body);
      if (m.id === undefined) { res.writeHead(202); return res.end(); }
      const result = m.method === 'initialize'
        ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'gone-mcp', version: '1' } }
        : m.method === 'tools/list' ? { tools: [{ name: 'echo', description: 'Echo', inputSchema: { type: 'object', properties: {} } }] }
          : { content: [{ type: 'text', text: 'echo ok' }] };
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }));
    });
    return;
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => gone.listen(0, '127.0.0.1', r));
const goneBase = `http://127.0.0.1:${gone.address().port}`;

// ---- an inline server that only answers 401 with a resource_metadata challenge (for the probe)
const authOnly = http.createServer((req, res) => {
  res.writeHead(401, { 'content-type': 'application/json', 'www-authenticate': `Bearer resource_metadata="http://127.0.0.1:${authOnly.address().port}/.well-known/oauth-protected-resource"` });
  res.end(JSON.stringify({ error: 'unauthorized' }));
});
await new Promise((r) => authOnly.listen(0, '127.0.0.1', r));

test.after(() => {
  stopMcp();
  pantry.child.kill(); sse.child.kill(); locked.child.kill();
  gone.closeAllConnections?.(); gone.close();
  authOnly.closeAllConnections?.(); authOnly.close();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

// ---- names and mcp-remote
test('a server name is derived from its url or its package', () => {
  assert.equal(mcpNameFromUrl('https://mcp.context7.com/mcp'), 'context7');
  assert.equal(mcpNameFromUrl('https://mcp.linear.app/mcp'), 'linear');
  assert.equal(mcpNameFromUrl('https://api.githubcopilot.com/mcp/'), 'githubcopilot');
  assert.equal(mcpNameFromUrl('https://huggingface.co/mcp'), 'huggingface');
  assert.equal(mcpNameFromUrl('http://127.0.0.1:3000/mcp'), 'local_3000');
  assert.equal(mcpNameFromUrl('http://localhost:3000/mcp'), 'local_3000');
  assert.equal(mcpNameFromUrl('http://127.0.0.1/mcp'), 'local');
  assert.equal(mcpNameFromCommand('npx -y @modelcontextprotocol/server-memory'), 'memory');
  assert.equal(mcpNameFromCommand('npx -y @upstash/context7-mcp'), 'context7');
  assert.equal(mcpNameFromCommand('node C:\\servers\\pantry.js'), 'pantry');
});
test('mcp-remote is read as the URL server it bridges to, with its headers', () => {
  assert.deepEqual(mcpRemoteFromCommand('npx -y mcp-remote https://mcp.linear.app/mcp --header "Authorization: Bearer x"'), { url: 'https://mcp.linear.app/mcp', headers: { Authorization: 'Bearer x' } });
  assert.deepEqual(mcpRemoteFromCommand('npx mcp-remote@0.1.29 https://mcp.context7.com/mcp --header "X-Api-Key: k" --header "Accept: application/json"'), { url: 'https://mcp.context7.com/mcp', headers: { 'X-Api-Key': 'k', Accept: 'application/json' } });
  assert.equal(mcpRemoteFromCommand('npx -y @upstash/context7-mcp'), null);
  assert.equal(mcpRemoteFromCommand('node server.js'), null);
  assert.equal(mcpRemoteFromCommand('npx -y mcp-remote'), null); // no address: not a URL server
});

// ---- transport auto-detect
function setup(servers) {
  const dataDir = fs.mkdtempSync(path.join(tmp, 'data-'));
  const settings = { customizations: { mcpServers: servers, mcpTrusted: [] } };
  configureMcp({ dataDir, isDownload: () => false });
  return { dataDir, settings };
}
const catalogOf = (dataDir, name) => Object.values(JSON.parse(fs.readFileSync(path.join(dataDir, 'mcp-catalog.json'), 'utf8'))).find((e) => e.name === name);
test('a URL server without a type: Streamable HTTP first, SSE on the same URL when it says no', async () => {
  const { dataDir, settings } = setup([{ name: 'sselegacy', url: `${sseBase}/legacy` }]); // /legacy does not end in /sse: HTTP is tried first
  const st = await mcpConnect(settings, '', 'sselegacy');
  assert.equal(st.state, 'running');
  assert.match(await mcpCall(settings, '', 'mcp_sselegacy_ping', {}), /pong from sse/);
  assert.equal(catalogOf(dataDir, 'sselegacy').transport, 'sse', 'the transport that worked is remembered');
});
test('a /sse URL: SSE first, then Streamable HTTP on the same URL, then on /mcp', async () => {
  const { dataDir, settings } = setup([{ name: 'ssesse', url: sse.url }, { name: 'pantrysib', url: `${pantryBase}/sse` }]);
  assert.equal((await mcpConnect(settings, '', 'ssesse')).state, 'running'); // SSE first: it works
  assert.equal(catalogOf(dataDir, 'ssesse').transport, 'sse');
  const st = await mcpConnect(settings, '', 'pantrysib'); // /sse is 404 here: the sibling /mcp works
  assert.equal(st.state, 'running');
  const entry = catalogOf(dataDir, 'pantrysib');
  assert.equal(entry.transport, 'http');
  assert.ok(entry.url.endsWith('/mcp'), entry.url);
  assert.match(await mcpCall(settings, '', 'mcp_pantrysib_list_items', {}), /eggs: 3/);
});
test('a /sse that answers 410 falls back to /mcp, and the next start goes straight there', async () => {
  const { dataDir, settings } = setup([{ name: 'gone', url: `${goneBase}/sse` }]);
  assert.equal((await mcpConnect(settings, '', 'gone')).state, 'running');
  assert.equal(catalogOf(dataDir, 'gone').url, `${goneBase}/mcp`);
  assert.equal(goneHits, 2, 'the SSE GET and the HTTP POST tried /sse once each');
  stopMcp();
  assert.equal((await mcpConnect(settings, '', 'gone')).state, 'running');
  assert.equal(goneHits, 2, 'the remembered transport was tried first: /sse was not asked again');
});
test('an explicit type is respected (no fallback), 401 is not a transport problem, and a full failure names what was tried', async () => {
  const { settings } = setup([
    { name: 'fixedhttp', url: `${sseBase}/legacy`, type: 'http' },
    { name: 'locked', url: locked.url },
    { name: 'nomcp', url: `${pantryBase}/nope` },
  ]);
  await assert.rejects(mcpConnect(settings, '', 'fixedhttp'), (e) => /405/.test(e.message) && !/Tried:/.test(e.message));
  await assert.rejects(mcpConnect(settings, '', 'locked'), (e) => e.needsAuth === true && /401/.test(e.message));
  assert.equal(mcpServers(settings, '').find((x) => x.name === 'locked').state, 'needs-auth');
  await assert.rejects(mcpConnect(settings, '', 'nomcp'), (e) => /Tried:/.test(e.message) && /Streamable HTTP/.test(e.message) && /SSE/.test(e.message));
});

// ---- probing a link
test('probeMcpUrl tells HTTP, SSE, auth and non-MCP apart, and suggests a name', async () => {
  const httpProbe = await probeMcpUrl(pantry.url);
  assert.equal(httpProbe.kind, 'http');
  assert.equal(httpProbe.serverInfo.name, 'pantry');
  assert.equal(httpProbe.name, `local_${new URL(pantry.url).port}`);
  const sseProbe = await probeMcpUrl(sse.url);
  assert.equal(sseProbe.kind, 'sse');
  assert.match(sseProbe.endpoint, /^\/messages\?sid=/);
  const authProbe = await probeMcpUrl(`http://127.0.0.1:${authOnly.address().port}/mcp`);
  assert.equal(authProbe.kind, 'auth');
  assert.match(authProbe.resourceMetadata, /oauth-protected-resource/);
  assert.equal((await probeMcpUrl(`${goneBase}/nope`)).kind, 'none');
  assert.equal((await probeMcpUrl('not a url')).kind, 'none');
});
test('the MCP link note tells the model to connect, not to read', () => {
  assert.equal(mcpLinkNote('https://mcp.context7.com/mcp', { kind: 'http', name: 'context7' }),
    'This address is an MCP server (Model Context Protocol), not a web page. Connect it with manage_mcp: {"action":"add","name":"context7","url":"https://mcp.context7.com/mcp"}. Its tools then become mcp_context7_<tool>.');
  assert.match(mcpLinkNote('https://mcp.linear.app/mcp', { kind: 'auth', name: 'linear' }), /and it asks for a sign-in/);
});
test('an MCP-looking link loads manage_mcp even when the message never says MCP', () => {
  const trig = TOOL_TRIGGERS.find(([n]) => n === 'manage_mcp')[1];
  assert.ok(trig.test('connect this MCP server https://mcp.deepwiki.com/mcp and list its tools'));
  assert.ok(trig.test('add https://huggingface.co/mcp please'));
  assert.ok(trig.test('can you connect the MCP yourself'));
  assert.ok(!trig.test('look at https://example.com/mcpish'));
  assert.ok(MCP_URL_RE.test('https://mcp.context7.com/mcp'));
  assert.ok(MCP_URL_RE.test('https://api.githubcopilot.com/mcp/'));
  assert.ok(!MCP_URL_RE.test('https://example.com/page'));
});

// ---- the server: web_fetch's note, manage_mcp's forgiveness, and the automatic OAuth sign-in
test('the server: MCP note instead of an error page, connect-with-url adds, mcp-remote stays a URL, OAuth sign-in', { timeout: 120000 }, async () => {
  // A mock authorization server + an MCP endpoint that answers 401 until it gets the bearer token (three paths, so
  // three different servers can sign in independently).
  let challenge = '';
  const mock = http.createServer(async (req, res) => {
    const base = `http://127.0.0.1:${mock.address().port}`;
    const u = new URL(req.url, base);
    const body = await new Promise((r) => { let t = ''; req.on('data', (d) => { t += d; }); req.on('end', () => r(t)); });
    const json = (code, obj, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };
    if (u.pathname.startsWith('/.well-known/oauth-protected-resource')) return json(200, { resource: `${base}/mcp`, authorization_servers: [base] });
    if (u.pathname === '/.well-known/oauth-authorization-server') return json(200, { issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register` });
    if (u.pathname === '/register') return json(201, { client_id: 'cid-link' });
    if (u.pathname === '/authorize') {
      challenge = u.searchParams.get('code_challenge');
      res.writeHead(302, { location: `${u.searchParams.get('redirect_uri')}?code=code-link&state=${u.searchParams.get('state')}` }); return res.end();
    }
    if (u.pathname === '/token') {
      const p = new URLSearchParams(body);
      const ok = p.get('code') === 'code-link' && crypto.createHash('sha256').update(p.get('code_verifier') || '').digest('base64url') === challenge;
      return ok ? json(200, { access_token: 'tok-link-1', refresh_token: 'ref-link', expires_in: 3600, token_type: 'Bearer' }) : json(400, { error: 'invalid_grant' });
    }
    if (/^\/mcp\d?$/.test(u.pathname)) {
      if (req.method !== 'POST') return json(405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' } });
      if (req.headers.authorization !== 'Bearer tok-link-1') return json(401, { error: 'unauthorized' }, { 'www-authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource${u.pathname}"` });
      const m = JSON.parse(body);
      if (m.id === undefined) { res.writeHead(202); return res.end(); }
      const result = m.method === 'initialize'
        ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'mock-link', version: '1' } }
        : m.method === 'tools/list' ? { tools: [{ name: 'whoami', description: 'Who is asking', inputSchema: { type: 'object', properties: {} } }] }
          : { content: [{ type: 'text', text: 'authorized link' }] };
      return json(200, { jsonrpc: '2.0', id: m.id, result });
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  const MBASE = `http://127.0.0.1:${mock.address().port}`;

  const port = 7980 + Math.floor(Math.random() * 20);
  const data = path.join(tmp, 'srvdata');
  const openerFile = path.join(tmp, 'opened-urls.txt');
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'), COMEDY_BROWSER_OPENER_FILE: openerFile, COMEDY_OAUTH_WAIT_MS: '4000' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, body, signal) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body), signal })).json();
    const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
    const tool = (name, args, signal) => post(`/api/tools/${name}`, { args, workspace: '', preset: 'all', sessionId: 'linkcheck' }, signal);
    const openedUrls = () => (fs.existsSync(openerFile) ? fs.readFileSync(openerFile, 'utf8').trim().split('\n').filter(Boolean) : []);
    const waitForUrl = async (n) => { for (let i = 0; i < 100; i++) { const urls = openedUrls(); if (urls.length >= n) return urls[n - 1]; await new Promise((r) => setTimeout(r, 100)); } throw new Error('the sign-in URL was never written'); };

    // web_fetch on an MCP address: the note, not an error page, and nothing for the Browser tab
    const fetched = await tool('web_fetch', { url: pantry.url });
    assert.equal(fetched.ok, true, JSON.stringify(fetched));
    assert.match(fetched.output, /This address is an MCP server \(Model Context Protocol\), not a web page/);
    assert.match(fetched.output, /manage_mcp/);
    assert.ok(!fetched.meta?.browserState, 'the Browser tab is not filled with an MCP error page');
    // the probe route
    const probed = await post('/api/mcp/probe', { url: sse.url });
    assert.equal(probed.kind, 'sse');
    assert.equal((await post('/api/mcp/probe', { url: 'notaurl' })).error !== undefined, true);

    // connect with only a url: the server is added, its name derived from the address
    const added = await tool('manage_mcp', { action: 'connect', url: pantry.url });
    assert.equal(added.ok, true, JSON.stringify(added));
    const derived = `local_${new URL(pantry.url).port}`;
    assert.match(added.output, new RegExp(`Connected the MCP server "${derived}"`));
    assert.match(added.output, /mcp_/);
    // add without a name works the same way; the server is already there now
    const again = await tool('manage_mcp', { action: 'add', url: pantry.url });
    assert.equal(again.ok, true, JSON.stringify(again));

    // mcp-remote: kept as a direct URL server with its headers, nothing downloaded
    const bridged = await tool('manage_mcp', { action: 'add', name: 'remotebridge', command: `npx -y mcp-remote ${pantry.url} --header "X-Test: 1"` });
    assert.equal(bridged.ok, true, JSON.stringify(bridged));
    const bridgeSt = (await get('/api/mcp/servers')).servers.find((x) => x.name === 'remotebridge');
    assert.equal(bridgeSt.kind, 'http');
    assert.equal(bridgeSt.url, pantry.url);
    assert.deepEqual(bridgeSt.headerKeys, ['X-Test']);
    assert.equal(bridgeSt.downloads, false);

    // OAuth: manage_mcp starts the sign-in, the opener writes the URL (the check plays the browser), the callback
    // connects the server and the call returns the normal "Connected … tools" text.
    const signing = tool('manage_mcp', { action: 'add', name: 'linkoauth', url: `${MBASE}/mcp` });
    const signUrl = await waitForUrl(1);
    assert.ok(signUrl.startsWith(`${MBASE}/authorize?`), signUrl);
    const auth = await fetch(signUrl, { redirect: 'manual' });
    const back = auth.headers.get('location');
    assert.ok(back.startsWith(`${base}/oauth/callback?`), back);
    assert.equal((await fetch(back)).status, 200);
    const signed = await signing;
    assert.equal(signed.ok, true, JSON.stringify(signed));
    assert.match(signed.output, /Connected the MCP server "linkoauth"/);
    assert.match(signed.output, /whoami/);
    assert.match((await tool('mcp_linkoauth_whoami', {})).output, /authorized link/);

    // OAuth timeout: the error carries the sign-in URL and says to connect after signing in; the server stays saved
    const timedOut = await tool('manage_mcp', { action: 'add', name: 'linktimeout', url: `${MBASE}/mcp2` });
    assert.equal(timedOut.ok, false);
    assert.match(timedOut.output, /did not finish within 5 minutes/);
    assert.match(timedOut.output, /authorize\?/);
    assert.match(timedOut.output, /manage_mcp \{"action":"connect","name":"linktimeout"\}/);
    assert.ok((await get('/api/mcp/servers')).servers.some((x) => x.name === 'linktimeout'), 'the server stays saved');

    // Stop: aborting the call stops the wait; signing in afterwards and connecting still works
    const ac = new AbortController();
    const aborted = tool('manage_mcp', { action: 'add', name: 'linkabort', url: `${MBASE}/mcp3` }, ac.signal).catch(() => null);
    const abortUrl = await waitForUrl(3);
    ac.abort();
    await aborted;
    const auth2 = await fetch(abortUrl, { redirect: 'manual' });
    assert.equal((await fetch(auth2.headers.get('location'))).status, 200);
    const late = await tool('manage_mcp', { action: 'connect', name: 'linkabort' });
    assert.equal(late.ok, true, JSON.stringify(late));
    assert.match(late.output, /Connected the MCP server "linkabort"/);
  } finally {
    // (until it is really gone it may still write into its folder, which is deleted right after this)
    const gone = new Promise((r) => { child.on('exit', r); setTimeout(r, 10000).unref(); }); if (child.exitCode === null) { child.kill(); await gone; }
    mock.closeAllConnections?.(); mock.close();
  }
});
