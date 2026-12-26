// The native messaging host for the Comedy Harness Bridge extension. The browser starts it (through the launcher
// that Settings → Desktop → Your Browser writes) and talks to it on stdin/stdout: each message is 4 bytes of length
// (little-endian) and then that much JSON. It passes the app's requests to the extension and the answers back:
// it asks the app for work with a long request (GET /api/userbrowser/next) and posts each answer
// (POST /api/userbrowser/result). The app's address is in <data>/browser-bridge.json, written when it starts, so
// the host finds it again after the app restarts. Nothing but these two addresses on 127.0.0.1, and the toolbar's Open
// app (openApp below): it asks the app to show itself (POST /api/userbrowser/show) or starts it where it last ran.
// Usage (by the browser): node bridgehost.mjs <data folder> chrome-extension://<id>/
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DATA = process.argv[2] || '';
const ID = randomUUID(); // two browsers, or two profiles of one, are told apart by it
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let hello = { browser: 'browser', version: '' };
let alive = true;
// Settings → Your Browser → Remove, `comedy browser remove` and the uninstaller delete this file: nothing to do here then.
// (Not on a drive that was only unplugged: the folder two above the data folder is gone then, too, and this goes on. The
// extension takes a missing helper and a missing folder for a removal, and uninstalls itself.)
const removed = () => !fs.existsSync(fileURLToPath(import.meta.url)) && fs.existsSync(path.resolve(DATA, '..', '..'));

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

// The extension's Open app: { type: 'open', rid } -> { type: 'open', rid, ok, url?, error? }. A running desktop app
// brings its window to the front (POST /api/userbrowser/show); the browser version has no window, so the extension
// opens its page (url). A closed desktop app is started from where it last ran (browser-bridge.json: the app writes
// how), then brought to the front once it answers.
function bridgeFile() {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, 'browser-bridge.json'), 'utf8')) || {}; } catch { return {}; }
}
async function showApp(port) {
  const r = await fetch(`http://127.0.0.1:${port}/api/userbrowser/show`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) }); // (a busy app still answers)
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
function startApp(launch) {
  // (the browser may have been started from the app: none of the app's own settings go along)
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^COMEDY_|^ELECTRON_RUN_AS_NODE$/i.test(k)) delete env[k];
  const args = (launch.args || []).map(String);
  // macOS: `open` starts the app bundle (or brings it forward) the way the Finder does.
  const bundle = process.platform === 'darwin' ? /^(.*?\.app)\/Contents\/MacOS\//.exec(launch.exe)?.[1] : '';
  const child = bundle ? spawn('open', ['-a', bundle, ...(args.length ? ['--args', ...args] : [])], { detached: true, stdio: 'ignore', env })
    : spawn(launch.exe, args, { detached: true, stdio: 'ignore', env, windowsHide: false });
  child.unref();
  // Started, or not: a file that is not a program fails here on macOS and Linux (Windows throws above, at once).
  return new Promise((resolve, reject) => { child.on('error', reject); child.on('spawn', resolve); });
}
async function openApp(m) {
  const reply = (x) => send({ type: 'open', rid: m.rid, ...x });
  const j = bridgeFile();
  const port = Number(j.port) || 0;
  if (port) {
    try { const r = await showApp(port); reply(r.desktop || r.shown ? { ok: true } : { ok: true, url: `http://127.0.0.1:${port}/` }); return; } catch { /* not running */ }
  }
  const launch = j.app;
  if (!launch?.exe || !fs.existsSync(String(launch.exe))) { reply({ ok: false, error: 'not running' }); return; }
  try { await startApp({ exe: String(launch.exe), args: launch.args }); } catch (e) { reply({ ok: false, error: String(e?.message || e) }); return; }
  reply({ ok: true, started: true });
  // Once it answers (on the port it writes when it starts), its window comes to the front.
  for (let i = 0; i < 60 && alive; i++) {
    await sleep(1000);
    const p = Number(bridgeFile().port) || 0;
    if (p && (await showApp(p).catch(() => null))?.shown) return;
  }
}
// The extension's files on disk (Settings → Your Browser copies them there, again after each update of the app): a
// newer version than the one running makes the extension reload itself, so the browser never runs an old copy.
const newer = (a, b) => { const x = a.split('.').map(Number); const y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
function diskVersion() {
  try { return String(JSON.parse(fs.readFileSync(path.join(DATA, 'browser-extension', 'manifest.json'), 'utf8')).version || ''); } catch { return ''; }
}

// The browser's name. Brave, Opera GX and most others say in their user agent that they are Chrome (or Opera); their list of
// brands has the real name, next to Chromium and a made-up one ("Not)A;Brand").
function browserName(ua, brands) {
  const list = (Array.isArray(brands) ? brands : []).map((b) => String(b).slice(0, 40)).filter((b) => b && !/not[^a-z]*a[^a-z]*brand/i.test(b));
  const own = list.find((b) => !/^(?:chromium|google chrome)$/i.test(b));
  if (own) return own.replace(/^Microsoft (?=Edge)/, '');
  const said = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Vivaldi/.test(ua) ? 'Vivaldi' : /Brave/.test(ua) ? 'Brave' : '';
  if (said) return said;
  return list.length && !list.some((b) => /^google chrome$/i.test(b)) ? 'Chromium' : /Chrome\//.test(ua) ? 'Chrome' : 'browser';
}

function fromBrowser(m) {
  if (m.type === 'open') { openApp(m); return; }
  if (m.type === 'hello') {
    hello = { browser: browserName(String(m.browser || ''), m.brands), version: String(m.version || '') };
    const disk = diskVersion();
    if (disk && hello.version && newer(disk, hello.version)) send({ type: 'reload', version: disk });
    return;
  }
  app('POST', '/api/userbrowser/result', m).catch(() => { /* the app went away: the call there times out */ });
}

(async () => {
  await sleep(800); // the extension's hello first, so the app knows which browser this is
  while (alive && !removed()) {
    try {
      const r = await app('GET', `/api/userbrowser/next?browser=${encodeURIComponent(hello.browser)}&version=${encodeURIComponent(hello.version)}&id=${ID}`);
      if (removed()) break;
      for (const c of r.commands || []) send(c);
    } catch { await sleep(3000); }
  }
  process.exit(0);
})();
