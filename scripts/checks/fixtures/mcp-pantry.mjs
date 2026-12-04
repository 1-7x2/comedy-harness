// A tiny MCP server for the checks and live tests: a pantry with three tools. No dependencies.
//   node mcp-pantry.mjs              stdio (newline-delimited JSON-RPC)
//   node mcp-pantry.mjs --http 7799  Streamable HTTP on 127.0.0.1:7799/mcp (JSON answers, SSE for tools/call)
// PANTRY_FILE keeps the pantry in a file; PANTRY_KEY must be set for check_key (to test "needs a key").
import fs from 'node:fs';
import http from 'node:http';
import readline from 'node:readline';

const file = process.env.PANTRY_FILE || '';
let pantry = { eggs: 3, 'mango chutney': 1, chickpeas: 2 };
try { if (file) pantry = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }
const save = () => { if (file) fs.writeFileSync(file, JSON.stringify(pantry, null, 2)); };

const TOOLS = [
  { name: 'list_items', description: 'List everything in the pantry with how many there are.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'add-item', description: 'Put an item in the pantry (adds to what is there).', inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'What to add' }, qty: { type: 'integer', description: 'How many (default 1)' } }, required: ['name'] } },
  { name: 'checkKey', description: 'Check the pantry service key.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
];
function call(name, args = {}) {
  if (name === 'list_items') return { content: [{ type: 'text', text: Object.entries(pantry).map(([k, v]) => `${k}: ${v}`).join('\n') || '(empty)' }] };
  if (name === 'add-item') {
    if (!args.name) return { isError: true, content: [{ type: 'text', text: 'name is required' }] };
    const q = Number.isInteger(args.qty) ? args.qty : 1;
    pantry[String(args.name).toLowerCase()] = (pantry[String(args.name).toLowerCase()] || 0) + q; save();
    return { content: [{ type: 'text', text: `Added ${q} ${args.name}. Now: ${pantry[String(args.name).toLowerCase()]}.` }] };
  }
  if (name === 'checkKey') return process.env.PANTRY_KEY ? { content: [{ type: 'text', text: 'key ok' }] } : { isError: true, content: [{ type: 'text', text: '401 Unauthorized: PANTRY_KEY is not set' }] };
  return null;
}
function answer(msg) {
  const { id, method, params = {} } = msg;
  // PANTRY_RESOURCES=1: it also offers resources (the shopping list) and a prompt (lib/mcpservers.js turns them into
  // mcp_<server>_resources and mcp_<server>_prompts), and answers one tool with a picture.
  const extras = process.env.PANTRY_RESOURCES === '1';
  if (method === 'initialize') return { jsonrpc: '2.0', id, result: { protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: { listChanged: false }, ...(extras ? { resources: {}, prompts: {} } : {}) }, serverInfo: { name: 'pantry', version: '1.2.3' }, instructions: 'Pantry server: list_items first, then add-item.' } };
  if (extras && method === 'resources/list') return { jsonrpc: '2.0', id, result: { resources: [{ uri: 'pantry://shopping-list', name: 'Shopping list', mimeType: 'text/plain' }] } };
  if (extras && method === 'resources/templates/list') return { jsonrpc: '2.0', id, result: { resourceTemplates: [{ uriTemplate: 'pantry://item/{name}', description: 'One item' }] } };
  if (extras && method === 'resources/read') return { jsonrpc: '2.0', id, result: { contents: [{ uri: params.uri, mimeType: 'text/plain', text: `Buy: ${Object.keys(pantry).join(', ')}` }] } };
  if (extras && method === 'prompts/list') return { jsonrpc: '2.0', id, result: { prompts: [{ name: 'plan_meals', description: 'Plan meals from the pantry', arguments: [{ name: 'days', required: true }] }] } };
  if (extras && method === 'prompts/get') return { jsonrpc: '2.0', id, result: { description: 'Meal plan', messages: [{ role: 'user', content: { type: 'text', text: `Plan ${params.arguments?.days || 1} days of meals from what is in the pantry.` } }] } };
  if (extras && method === 'tools/call' && params.name === 'list_items') return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'Items:' }, { type: 'image', mimeType: 'image/png', data: 'iVBORw0KGgo=' }] } };
  if (method === 'tools/list') { // two pages, to exercise the cursor
    const page = params.cursor === 'p2' ? TOOLS.slice(2) : TOOLS.slice(0, 2);
    return { jsonrpc: '2.0', id, result: { tools: page, ...(params.cursor ? {} : { nextCursor: 'p2' }) } };
  }
  if (method === 'tools/call') {
    const r = call(params.name, params.arguments);
    return r ? { jsonrpc: '2.0', id, result: r } : { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool ${params.name}` } };
  }
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (id !== undefined) return { jsonrpc: '2.0', id, error: { code: -32601, message: `No ${method}` } };
  return null; // a notification
}

const httpMode = process.argv.includes('--http');
const port = httpMode ? Number(process.argv[process.argv.indexOf('--http') + 1]) || 0 : 0; // 0: any free port
if (!httpMode) {
  process.stderr.write('pantry MCP server on stdio\n');
  console.log('this line is not JSON-RPC and must be ignored');
  readline.createInterface({ input: process.stdin }).on('line', (line) => {
    let msg; try { msg = JSON.parse(line); } catch { return; }
    const out = answer(msg);
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
    if (msg.method === 'notifications/initialized') process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: 'srv-1', method: 'ping' })}\n`); // the client must answer
  });
} else {
  http.createServer((req, res) => {
    if (req.url !== '/mcp') { res.writeHead(404).end(); return; }
    if (req.method === 'DELETE') { res.writeHead(200).end(); return; }
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      if (process.env.PANTRY_HTTP_KEY && req.headers.authorization !== `Bearer ${process.env.PANTRY_HTTP_KEY}`) { res.writeHead(401, { 'content-type': 'text/plain' }).end('missing or wrong token'); return; }
      let msg; try { msg = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
      const out = answer(msg);
      if (!out) { res.writeHead(202).end(); return; }
      const headers = msg.method === 'initialize' ? { 'mcp-session-id': 'sess-42' } : {};
      if (msg.method !== 'initialize' && req.headers['mcp-session-id'] !== 'sess-42') { res.writeHead(400).end('no session'); return; }
      if (msg.method === 'tools/call') { // as server-sent events, with a notification first
        res.writeHead(200, { 'content-type': 'text/event-stream', ...headers });
        res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/progress', params: { progress: 1 } })}\n\n`);
        res.end(`event: message\ndata: ${JSON.stringify(out)}\n\n`);
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(out));
    });
  }).listen(port, '127.0.0.1', function () { process.stderr.write(`pantry MCP server on http://127.0.0.1:${this.address().port}/mcp\n`); });
}
