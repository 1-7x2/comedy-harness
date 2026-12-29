// An MCP server over HTTP that was restarted has forgotten the session (404, as the standard says, or 400). Every call failed from
// then on, until Comedy Harness itself was restarted (2026-12-28; the server of the other checks gives everybody the same session).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { McpHttpClient } from '../../lib/mcp.js';

const open = new Set(); after(() => { for (const s of open) { s.closeAllConnections?.(); s.close(); } });
async function server(port, status) {
  const sessions = new Set(); const seen = { init: 0, calls: 0, streams: 0 };
  const s = http.createServer(async (req, res) => {
    const id = req.headers['mcp-session-id']; const known = sessions.has(id);
    if (req.method === 'GET') { if (!known) { res.writeHead(status).end('Session not found'); return; } seen.streams++; res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(': hi\n\n'); return; }
    if (req.method === 'DELETE') { sessions.delete(id); res.writeHead(200).end(); return; }
    let b = ''; for await (const c of req) b += c; const m = JSON.parse(b);
    if (m.method === 'initialize') { seen.init++; const sid = crypto.randomUUID(); sessions.add(sid); res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': sid }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'x' } } })); return; }
    if (!known) { res.writeHead(status).end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Bad Request: no valid session ID' } })); return; }
    if (m.id === undefined) { res.writeHead(202).end(); return; }
    seen.calls++; res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: m.method === 'tools/list' ? { tools: [{ name: 't' }] } : { content: [{ type: 'text', text: 'ok' }] } }));
  });
  await new Promise((r) => { s.listen(port, '127.0.0.1', r); }); open.add(s);
  return { port: s.address().port, seen, stop: () => new Promise((r) => { open.delete(s); s.closeAllConnections?.(); s.close(r); }) };
}

for (const status of [404, 400]) test(`the calls go on after the server was restarted (it answers ${status} to the old session)`, { timeout: 30000 }, async () => {
  let s = await server(0, status); const { port } = s; const c = new McpHttpClient({ url: `http://127.0.0.1:${port}/mcp`, name: 'x' });
  try {
    assert.equal((await c.callTool('t')).content[0].text, 'ok'); await s.stop(); await assert.rejects(c.callTool('t', {}, 5000)); s = await server(port, status);
    const both = await Promise.all([c.callTool('t', {}, 8000), c.callTool('t', {}, 8000), c.listTools()]); assert.equal(both[0].content[0].text, 'ok'); assert.equal(both[2][0].name, 't');
    assert.equal(s.seen.init, 1, 'three calls at once sign in once'); for (let i = 0; i < 60 && !s.seen.streams; i++) await new Promise((r) => setTimeout(r, 100)); assert.ok(s.seen.streams >= 1, 'and its own messages are heard again');
  } finally { c.stop(); }
});

test('a server that refuses every session is not asked for ever', { timeout: 30000 }, async () => {
  let inits = 0; const s = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; const m = b ? JSON.parse(b) : {}; if (m.method === 'initialize') { inits++; res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 'a' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', capabilities: {} } })); } else if (m.id === undefined) res.writeHead(202).end(); else res.writeHead(404).end('no'); });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); open.add(s); const c = new McpHttpClient({ url: `http://127.0.0.1:${s.address().port}/mcp`, name: 'x' });
  try { await assert.rejects(c.callTool('t', {}, 8000), /HTTP 404/); assert.equal(inits, 2); } finally { c.stop(); }
});
