// A tiny MCP server that speaks only the older HTTP+SSE transport, for the transport auto-detect checks:
//   node mcp-sse-only.mjs 7798
// GET /sse (or /legacy) opens the event stream that first names the address to POST to ("endpoint" event); answers
// come back on the stream. A POST to the stream address is 405 with a JSON-RPC error, the way a Streamable-HTTP-only
// server (https://mcp.context7.com/mcp) answers a GET. No dependencies.
import http from 'node:http';
import crypto from 'node:crypto';

const port = Number(process.argv[2]) || 0; // 0: any free port
const TOOLS = [{ name: 'ping', description: 'Ping the SSE-only server.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } }];
const streams = new Map(); // sid -> the open event stream
function rpc(m) {
  if (m.method === 'initialize') return { protocolVersion: m.params.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'sse-only', version: '1' } };
  if (m.method === 'tools/list') return { tools: TOOLS };
  if (m.method === 'tools/call') return { content: [{ type: 'text', text: 'pong from sse' }] };
  return {};
}
const notAllowed = (res) => { res.writeHead(405, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' } })); };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if ((u.pathname === '/sse' || u.pathname === '/legacy') && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    const sid = crypto.randomBytes(4).toString('hex'); streams.set(sid, res);
    res.write(`event: endpoint\ndata: /messages?sid=${sid}\n\n`);
    req.on('close', () => streams.delete(sid));
    return;
  }
  if (u.pathname === '/messages' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      let m; try { m = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
      res.writeHead(202); res.end();
      if (m.id !== undefined) streams.get(u.searchParams.get('sid'))?.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: rpc(m) })}\n\n`);
    });
    return;
  }
  notAllowed(res);
}).listen(port, '127.0.0.1', function () { process.stderr.write(`sse-only MCP server on http://127.0.0.1:${this.address().port}/sse\n`); });
