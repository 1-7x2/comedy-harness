// The native messaging host for the Comedy Harness Bridge extension. The browser starts it (through the launcher
// that Settings → Desktop → Your browser writes) and talks to it on stdin/stdout: each message is 4 bytes of length
// (little-endian) and then that much JSON. It passes the app's requests to the extension and the answers back:
// it asks the app for work with a long request (GET /api/userbrowser/next) and posts each answer
// (POST /api/userbrowser/result). The app's address is in <data>/browser-bridge.json, written when it starts, so
// the host finds it again after the app restarts. Nothing but these two addresses on 127.0.0.1, and the side panel's
// chat (extension/panel.js): its requests to /api/browserchat/* are passed on as they are, and nothing else is.
// Usage (by the browser): node bridgehost.mjs <data folder> chrome-extension://<id>/
import fs from 'node:fs';
import path from 'node:path';

const DATA = process.argv[2] || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let hello = { browser: 'browser', version: '' };
let alive = true;

function portNow() {
  try { const j = JSON.parse(fs.readFileSync(path.join(DATA, 'browser-bridge.json'), 'utf8')); return Number(j.port) || 0; } catch { return 0; }
}
async function app(method, p, body) {
  const port = portNow();
  if (!port) throw new Error('the app is not running');
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(40000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// to the browser
function send(obj) {
  const b = Buffer.from(JSON.stringify(obj), 'utf8');
  const h = Buffer.alloc(4); h.writeUInt32LE(b.length, 0);
  process.stdout.write(Buffer.concat([h, b]));
}
// from the browser
let buf = Buffer.alloc(0);
process.stdin.on('data', (d) => {
  buf = Buffer.concat([buf, d]);
  while (buf.length >= 4) {
    const n = buf.readUInt32LE(0);
    if (buf.length < 4 + n) break;
    let msg = null;
    try { msg = JSON.parse(buf.subarray(4, 4 + n).toString('utf8')); } catch { /* not JSON: dropped */ }
    buf = buf.subarray(4 + n);
    if (msg) fromBrowser(msg);
  }
});
process.stdin.on('end', () => { alive = false; process.exit(0); });
// The browser closed its end (a quit, or the extension was turned off): the host goes too, quietly.
process.stdout.on('error', () => process.exit(0));
process.stdin.on('error', () => process.exit(0));

// The side panel's chat: { type: 'api', rid, method, path, body } -> { type: 'api', rid, ok, status, body }. Only the
// chat's own routes (lib/routes/browserchat.js); a long request there is answered within the app's own time limit.
const CHAT_PATH = /^\/api\/browserchat\/(send|chat|chats|answer)(\?[\w=&%.-]*)?$/;
async function relay(m) {
  const reply = (ok, status, body) => send({ type: 'api', rid: m.rid, ok, status, body });
  const p = String(m.path || '');
  if (!CHAT_PATH.test(p)) { reply(false, 400, { error: 'Not a chat request.' }); return; }
  try {
    const port = portNow();
    if (!port) throw new Error('Comedy Harness is not running.');
    const method = m.method === 'POST' ? 'POST' : 'GET';
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: method === 'POST' ? JSON.stringify(m.body || {}) : undefined, signal: AbortSignal.timeout(30000) });
    reply(r.ok, r.status, await r.json().catch(() => ({})));
  } catch (e) { reply(false, 0, { error: String(e?.message || e) }); }
}
// The extension's files on disk (Settings → Your browser copies them there, again after each update of the app): a
// newer version than the one running makes the extension reload itself, so the browser never runs an old copy.
const newer = (a, b) => { const x = a.split('.').map(Number); const y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
function diskVersion() {
  try { return String(JSON.parse(fs.readFileSync(path.join(DATA, 'browser-extension', 'manifest.json'), 'utf8')).version || ''); } catch { return ''; }
}

function fromBrowser(m) {
  if (m.type === 'api') { relay(m); return; }
  if (m.type === 'hello') {
    const ua = String(m.browser || '');
    const name = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Vivaldi/.test(ua) ? 'Vivaldi' : /Brave/.test(ua) ? 'Brave' : /Chrome\//.test(ua) ? 'Chrome' : 'browser';
    hello = { browser: name, version: String(m.version || '') };
    const disk = diskVersion();
    if (disk && hello.version && newer(disk, hello.version)) send({ type: 'reload', version: disk });
    return;
  }
  app('POST', '/api/userbrowser/result', m).catch(() => { /* the app went away: the call there times out */ });
}

(async () => {
  await sleep(800); // the extension's hello first, so the app knows which browser this is
  while (alive) {
    try {
      const r = await app('GET', `/api/userbrowser/next?browser=${encodeURIComponent(hello.browser)}&version=${encodeURIComponent(hello.version)}`);
      for (const c of r.commands || []) send(c);
    } catch { await sleep(3000); }
  }
})();
