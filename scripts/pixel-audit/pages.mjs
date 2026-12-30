// Is everything in the middle of its box, outside the app: the setup, its guide and the uninstaller, Comedy Agent's app and
// the update windows.
//   node scripts/pixel-audit/pages.mjs                          at 125%
//   node scripts/pixel-audit/pages.mjs 1,1.5,2 setup update     at other scalings, only some (setup comedy-agent update windows)
// Nothing here is real: the setup gets made-up answers and installs nothing, Comedy Agent throwaway settings and a pretend
// model server, and the Windows update window draws itself into a picture instead of opening. Pictures of every page are put
// in <temp>/comedy-pixel-audit/pages. ELECTRON_BIN: an Electron elsewhere than in node_modules.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.join(HERE, '..', '..');
const OUT = path.join(os.tmpdir(), 'comedy-pixel-audit', 'pages'); fs.mkdirSync(OUT, { recursive: true });
const electron = process.env.ELECTRON_BIN || path.join(ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : process.platform === 'darwin' ? 'Electron.app/Contents/MacOS/Electron' : 'electron');
const scales = (/^[\d.,]+$/.test(process.argv[2] || '') ? process.argv[2] : '1.25').split(','); const asked = process.argv.slice(2).filter((a) => /^[a-z][a-z-]*$/.test(a)); const want = (w) => !asked.length || asked.includes(w);
const json = (res, o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
const listen = (handler) => new Promise((ok) => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => ok(s)); });

// ---- the setup's page with made-up answers
function setupServer() {
  const PUB = path.join(ROOT, 'public'); const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };
  const apps = [['ollama', 'Ollama', true], ['obsidian', 'Obsidian', false], ['git', 'Git', true], ['gh', 'GitHub CLI', false]].map(([id, name, found], i) => ({ id, name, found, how: i === 1 ? 'page' : 'file', page: 'https://obsidian.md/download', size: 15e6 * (i + 1), admin: i === 3 }));
  const group = (id, n = 1) => ({ id, size: 3.2e8 * n, paths: Array.from({ length: n }, (_, i) => `C:\\Users\\you\\AppData\\Roaming\\Comedy Harness\\${id}${i || ''}`) });
  const uninstall = { remove: [group('app'), group('tools', 2), group('caches', 3)], keep: [group('chats'), group('settings'), group('files')], apps: [{ id: 'ollama' }], sandbox: true, source: false };
  let job = null; let closed = false;
  const API = {
    state: () => ({ platform: 'win32', mode: 'install', version: '1.2.3', language: 'en', install: { dir: 'C:\\Users\\you\\AppData\\Local\\Programs\\Comedy Harness', canPick: true, desktop: true }, pathOn: true, apps, models: ['gemma4:e4b', 'qwen2.5-coder:7b'], job: null, bin: 'C:\\x' }),
    start: () => { job = { running: true, done: false, steps: [{ id: 'files', state: 'done' }, { id: 'tools', state: 'running' }, { id: 'app:obsidian', state: 'running', got: 4e7, total: 1.2e8 }, { id: 'app:gh', state: 'failed', error: 'no internet connection', page: 'https://cli.github.com' }], tools: [{ name: 'Node.js', state: 'ready' }, { name: 'CodeGraph', state: 'installing' }, { name: 'RTK', state: 'failed', error: 'x' }], downloads: [{ got: 3, total: 9 }], log: [] }; return { ok: true }; },
    job: () => job || {}, ollama: () => ({ running: true, models: ['gemma4:e4b'], pulls: {} }), 'close-others': () => { closed = true; return { ok: true }; },
    uninstall: (m) => { if (m === 'GET') return { ...uninstall, others: closed ? 0 : 2 }; job = { kind: 'uninstall', running: false, done: true, steps: [{ id: 'app', state: 'done' }, { id: 'tools', state: 'done' }], log: ['deleted C:\\x'] }; return { ok: true }; },
  };
  return listen((q, r) => {
    let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400); return r.end(); }
    if (p.startsWith('/api/')) { const k = p.slice(11); return json(r, Object.hasOwn(API, k) ? API[k](q.method) : { ok: true }); }
    const f = path.join(PUB, p); const rel = path.relative(PUB, f);
    if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(fs.readFileSync(f));
  });
}
// ---- Comedy Agent's app with throwaway settings and a pretend model server
async function comedyAgentServer() {
  const models = [['comedy:4b', 2.6e9, '4B'], ['gemma4:e4b', 5.1e9, '4B'], ['llama3.2-vision:11b-instruct-q4_K_M', 7.9e9, '11B']].map(([name, size, parameter_size]) => ({ name, model: name, size, modified_at: '2026-12-10T10:00:00Z', details: { parameter_size, family: 'qwen3', quantization_level: 'Q4_K_M' } }));
  const pretend = await listen((q, r) => json(r, q.url === '/api/version' ? { version: '1.0.0' } : q.url === '/api/tags' ? { models } : q.url === '/api/ps' ? { models: [] } : { capabilities: ['completion', 'tools'], model_info: {}, details: {} }));
  const config = path.join(OUT, 'comedy-agent.json'); fs.writeFileSync(config, JSON.stringify({ ollamaUrl: `http://127.0.0.1:${pretend.address().port}`, strataUrl: '', strataAutoStart: false, strataStartOnBoot: false, models: { default: 'comedy:4b', verifier: 'gemma4:e4b' }, usernames: { 'comedy:4b': 'comedy-4b' }, language: process.env.COMEDY_AUDIT_LANG || '' })); // COMEDY_AUDIT_LANG=de: the page in German (its translations are longest)
  const port = 17700 + Math.floor(Math.random() * 200);
  const app = spawn(process.execPath, [path.join(ROOT, 'scripts', 'comedy-agent', 'app.mjs'), '--no-open', '--port', String(port)], { env: { ...process.env, COMEDY_AGENT_CONFIG: config }, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 100; i++) { if (await new Promise((ok) => http.get({ host: '127.0.0.1', port, path: '/' }, (r) => { r.resume(); ok(true); }).on('error', () => ok(false)))) break; await new Promise((r) => setTimeout(r, 100)); }
  return { port, close: () => { app.kill(); pretend.close(); } };
}
// ---- Windows' own update window: its real code, drawn into pictures, and the empty pixels around each button's letters
async function windowsWindow(scale) {
  const { renderUpdateWindowPs1, updateWindowInfo } = await import(pathToFileURL(path.join(ROOT, 'lib', 'updatewindow.js')).href); const { decodePng } = await import(pathToFileURL(path.join(ROOT, 'lib', 'vision', 'image.js')).href);
  fs.copyFileSync(path.join(ROOT, 'build', 'icon.ico'), path.join(OUT, 'app.ico')); fs.copyFileSync(path.join(ROOT, 'build', 'icon.png'), path.join(OUT, 'app.png')); const png = path.join(OUT, `windows-${scale}.png`);
  let ps = renderUpdateWindowPs1({ info: updateWindowInfo({ version: '1.2.3', logFile: path.join(OUT, 'x.log') }), statusFile: path.join(OUT, 'x.status'), iconDir: OUT }).replace('k = g.DpiX / 96f;', `k = ${scale}f;`);
  const at = ps.lastIndexOf('[Update]::Show('); const args = ps.slice(ps.indexOf(', ', at) + 2, ps.lastIndexOf(')')).replace(/@\((\d[\d, ]*)\)/g, '[int[]]@($1)').replace(/@\(('[^)]*')\)/g, '[string[]]@($1)'); const q = (s) => `'${s.replace(/'/g, "''")}'`;
  ps = `${ps.slice(0, at)}Add-Type 'public static class Dpi { [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[void][Dpi]::SetProcessDPIAware(); $all = [Update].Assembly; $any = [Reflection.BindingFlags]'NonPublic,Public,Instance,Static'; $all.GetType('Splash').GetField('Pictures', $any).SetValue($null, ${q(OUT)})
$w = [Activator]::CreateInstance($all.GetType('UpdateWindow'), [object[]]@(${args})); [void]$w.Handle; [void]$all.GetType('UpdateWindow').GetMethod('Failed', $any).Invoke($w, $null); [void]$w.Handle; foreach ($c in $w.Controls) { [void]$c.Handle }
$b = New-Object Drawing.Bitmap $w.Width, $w.Height; $w.DrawToBitmap($b, (New-Object Drawing.Rectangle 0, 0, $w.Width, $w.Height)); $o = $w.PointToScreen((New-Object Drawing.Point 0, 0)); $b.Clone((New-Object Drawing.Rectangle ($o.X - $w.Left), ($o.Y - $w.Top), $w.ClientSize.Width, $w.ClientSize.Height), 'Format32bppArgb').Save(${q(png)})`;
  const script = path.join(OUT, `windows-${scale}.ps1`); fs.writeFileSync(script, `\uFEFF${ps.replace(/\r?\n/g, '\r\n')}`); const r = spawnSync('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script], { encoding: 'utf8', windowsHide: true }); if (r.status || r.stderr) return r.stderr.slice(0, 600);
  const p = decodePng(fs.readFileSync(png)); const px = (x, y) => [0, 1, 2].map((i) => p.data[(y * p.w + x) * 4 + i]); const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; const lines = [];
  for (const [name, color] of [['View Log', [77, 77, 77]], ['Close', [237, 37, 83]]]) {
    const mine = (x, y) => px(x, y).every((v, i) => Math.abs(v - color[i]) < 10); const count = (n, hit) => Array.from({ length: n }, (_, i) => hit(i)); const from = Math.round(p.h * 0.55);
    const rows = count(p.h, (y) => (y < from ? 0 : count(p.w, (x) => mine(x, y)).filter(Boolean).length)); const cols = count(p.w, (x) => count(p.h - from, (y) => mine(x, y + from)).filter(Boolean).length); const ends = (a) => { const m = Math.max(...a) * 0.3; return [a.findIndex((v) => v > m), a.findLastIndex((v) => v > m)]; };
    const [y0, y1] = ends(rows); const [x0, x1] = ends(cols); const base = lum(color); const ink = (x, y) => lum(px(x, y)) - base > (235 - base) * 0.35; let l = p.w, rr = 0; for (let y = y0 + 3; y < y1 - 2; y++) for (let x = x0 + 6; x < x1 - 5; x++) if (ink(x, y)) { l = Math.min(l, x); rr = Math.max(rr, x); }
    let t = p.h, b = 0; for (let y = y0 + 3; y < y1 - 2; y++) for (let x = l; x < l + 7 * scale; x++) if (ink(x, y)) { t = Math.min(t, y); b = Math.max(b, y); }
    lines.push(`"${name}" ${x1 - x0 + 1}x${y1 - y0 + 1}: ${t - y0} above, ${y1 - b} below, ${l - x0} left, ${x1 - rr} right`);
  }
  return lines.join('\n');
}

const servers = {}; if (want('setup')) servers.setup = await setupServer(); if (want('comedy-agent')) servers['comedy-agent'] = await comedyAgentServer();
const portOf = (s) => s?.port || s?.address?.().port || 0;
const run = (what, scale) => new Promise((done) => { const out = path.join(OUT, `${what}-${scale}`); fs.mkdirSync(out, { recursive: true }); let text = ''; const c = spawn(electron, [path.join(HERE, 'eaudit.cjs'), path.join(HERE, 'pages.cjs')], { env: { ...process.env, AU_SCALE: scale, AU_WHAT: what, AU_PORT: String(portOf(servers[what])), AU_OUT: out }, windowsHide: true }); c.stdout.on('data', (d) => { text += d; }); c.stderr.on('data', (d) => { if (/JOB ERROR/.test(String(d))) text += String(d).slice(0, 600); }); c.on('error', (e) => done(`no Electron: ${e.message}`)); c.on('exit', () => done(text.trim())); });
const todo = scales.flatMap((s) => [...['setup', 'comedy-agent', 'update'].filter(want).map((w) => [w, s, () => run(w, s)]), ...(process.platform === 'win32' && want('windows') ? [['windows', s, () => windowsWindow(s)]] : [])]);
await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = todo.shift());) console.log(`\n=== ${j[0]} at ${Math.round(j[1] * 100)}%\n${await j[2]()}`); })); // four at a time
for (const s of Object.values(servers)) s.close(); console.log(`\nPictures: ${OUT}`);
