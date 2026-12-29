// Detached background PTY host daemon for Comedy Harness (Step 28).
// Keeps user terminals and their server-side scrollback ring buffers alive across page reloads
// and even across `server.js` restarts when `persistentTerminals` is enabled.
// Listens on 127.0.0.1:<random-port> protected by a per-instance random token in DATA/pty-host.json.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { createInProcessTerms } from './terms.js';

const dataDir = process.argv[2] ? path.resolve(process.argv[2]) : '';
if (!dataDir) {
  process.stderr.write('Usage: node lib/ptyhost.mjs <dataDir>\n');
  process.exit(1);
}

fs.mkdirSync(dataDir, { recursive: true });
const infoFile = path.join(dataDir, 'pty-host.json');
const token = crypto.randomBytes(24).toString('hex');
const terms = createInProcessTerms(dataDir, { prefix: 'pterm' });

const send = (res, code, data) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
};

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 256 * 1024) throw new Error('body too large');
    chunks.push(c);
  }
  const s = Buffer.concat(chunks).toString('utf8').trim();
  return s ? JSON.parse(s) : {};
}

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

const server = http.createServer(async (req, res) => {
  // Never accept cross-site browser requests or missing/wrong token.
  if (req.headers.origin || !timingSafeEqualStr(req.headers['x-pty-token'], token)) {
    return send(res, 403, { error: 'forbidden' });
  }
  let url;
  try { url = new URL(req.url, 'http://127.0.0.1'); } catch { return send(res, 400, { error: 'bad url' }); }
  const p = url.pathname;
  const m = req.method;
  try {
    if (p === '/health' && m === 'GET') return send(res, 200, { ok: true, pid: process.pid, count: terms.list().length });
    if (p === '/terms' && m === 'GET') return send(res, 200, { status: terms.status(), terms: terms.list(), host: { persistent: true, pid: process.pid } });
    if (p === '/terms' && m === 'POST') {
      const b = await readBody(req);
      return send(res, 200, terms.create(b));
    }
    if (p === '/terms/input' && m === 'POST') {
      const b = await readBody(req);
      return send(res, 200, { ok: terms.write(String(b.id || ''), String(b.data || '')) });
    }
    if (p === '/terms/resize' && m === 'POST') {
      const b = await readBody(req);
      return send(res, 200, { ok: terms.resize(String(b.id || ''), b.cols, b.rows) });
    }
    if (p === '/terms/kill' && m === 'POST') {
      const b = await readBody(req);
      return send(res, 200, { ok: terms.kill(String(b.id || '')) });
    }
    if (p === '/terms/recent' && m === 'GET') {
      const id = url.searchParams.get('id') || '';
      const lines = Number(url.searchParams.get('lines')) || 80;
      const maxChars = Number(url.searchParams.get('maxChars')) || 16000;
      const r = terms.recent(id, { lines, maxChars });
      return send(res, r.notFound ? 404 : 200, r);
    }
    if (p === '/terms/stream' && m === 'GET') {
      const id = url.searchParams.get('id') || '';
      res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
      const stop = terms.subscribe(id, (msg) => { if (!res.writableEnded) res.write(`${JSON.stringify(msg)}\n`); });
      if (!stop) { res.end(`${JSON.stringify({ type: 'exit', code: null, gone: true })}\n`); return; }
      const beat = setInterval(() => { if (!res.writableEnded) res.write('{"type":"beat"}\n'); }, 20000);
      req.on('close', () => { clearInterval(beat); stop(); });
      return;
    }
    if (p === '/terms/install' && m === 'POST') {
      return send(res, 200, await terms.install());
    }
    if (p === '/shutdown' && m === 'POST') {
      send(res, 200, { ok: true });
      cleanup();
      setTimeout(() => process.exit(0), 20);
      return;
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    return send(res, 500, { error: e?.message || String(e) });
  }
});

function cleanup() {
  try { terms.stopAll(); } catch { /* ignore */ }
  try {
    const cur = JSON.parse(fs.readFileSync(infoFile, 'utf8'));
    if (cur.pid === process.pid) fs.rmSync(infoFile, { force: true });
  } catch { /* ignore */ }
  try { server.close(); } catch { /* ignore */ }
}

process.on('SIGTERM', () => { cleanup(); process.exit(0); });
process.on('SIGINT', () => { cleanup(); process.exit(0); });

server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  fs.writeFileSync(infoFile, JSON.stringify({ pid: process.pid, port, token, startedAt: Date.now() }, null, 2), { mode: 0o600 });
});
