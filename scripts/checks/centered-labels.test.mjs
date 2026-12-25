// public/center.js at work in a real browser at 125% display scaling, looked at pixel by pixel like a person with a
// magnifier: the numbers in the red pills (Automations in the sidebar), a dialog that opens with a short zoom, and a name
// that changes between two icons. Skipped on a PC without a browser. The rules of the styles are in centering.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { connectCdp } from '../../lib/cdpbrowser.js';
import { ONE_PROCESS, findBrowser } from '../../lib/shot.js';

const file = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url));
const NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '17', '40', '99', '128'];
const ICON = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8h16v10H4z"/></svg>';
// Each pill starts at another part of a pixel, as they do in a sidebar that can be made wider.
const PAGE = `<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><style>
  body { display: block; overflow: auto; background: #1f1f1f; padding: 8px; } .row { display: flex; gap: 8.3px; padding: 6px; } .row .count { margin: 0; }
  .opens { width: 640px; padding: 12px; background: #2a2a2a; animation: pop .15s ease-out; } @media (prefers-reduced-motion: reduce) { .opens { animation-duration: .15s !important; } }</style></head><body>
  <div class="row">${NUMBERS.map((n) => `<span class="count">${n}</span>`).join('')}</div><div id="there"></div>
  <button class="btn" id="place">${ICON}<span>Shop</span>${ICON}</button>
  <script type="module">import { screenPixels, centerInk } from '/center.js'; screenPixels(); centerInk('.btn, .count'); window.ready = true;</script></body></html>`;

// A Mac's letters have grey edges, Windows' have coloured ones (ClearType). The second round draws them grey and says it is a Mac.
for (const mac of [false, true]) test(`at 125%${mac ? ', with the letters of a Mac' : ''}: a number has the same empty space on both sides of its pill, and every button is a whole number of pixels wide`, { timeout: 90000 }, async (t) => {
  const exe = findBrowser(); if (!exe) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-labels-'));
  const server = http.createServer((req, res) => {
    const kind = { '/': 'text/html', '/style.css': 'text/css', '/center.js': 'text/javascript' }[req.url]; if (!kind) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': `${kind}; charset=utf-8` }); res.end(req.url === '/' ? PAGE : file(`public${req.url}`));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const child = spawn(exe, ['--headless=new', ONE_PROCESS, '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-gpu', ...(mac ? ['--disable-lcd-text'] : []), '--force-device-scale-factor=1.25', '--window-size=1200,700', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  try {
    const wsUrl = await new Promise((ok, no) => { let said = ''; const timer = setTimeout(() => no(new Error('the browser did not start')), 40000); child.stderr.on('data', (d) => { said += d; const m = /DevTools listening on (ws:\S+)/.exec(said); if (m) { clearTimeout(timer); ok(m[1]); } }); child.on('exit', (c) => no(new Error(`the browser ended (${c})`))); });
    const cdp = connectCdp(wsUrl, { timeoutMs: 30000 }); await cdp.ready;
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' }); const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const js = async (code) => { const r = await cdp.send('Runtime.evaluate', { expression: `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()`, awaitPromise: true, returnByValue: true }, sessionId); assert.ok(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value; };
    if (mac) await cdp.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel' }, sessionId);
    await cdp.send('Page.enable', {}, sessionId); await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
    assert.equal(await js('for (let i = 0; i < 200 && !window.ready; i++) await wait(50); await document.fonts.ready; await wait(900); return devicePixelRatio;'), 1.25);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    // A column of pixels counts by its strongest one: half lit is half empty.
    const pills = await js(`const img = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob()); const cv = new OffscreenCanvas(img.width, img.height); const c = cv.getContext('2d'); c.drawImage(img, 0, 0); const d = devicePixelRatio;
      return [...document.querySelectorAll('.count')].map((e) => { const b = e.getBoundingClientRect(); const [x0, x1, y0, y1] = [b.left, b.right, b.top, b.bottom].map((v) => Math.round(v * d + 0.002)); const w = x1 - x0; const px = c.getImageData(x0, y0, w, y1 - y0).data;
        const at = (x, y) => px.subarray((y * w + x) * 4, (y * w + x) * 4 + 3); const back = at(3, Math.floor((y1 - y0) / 2)); const cols = [];
        for (let x = 3; x < w - 3; x++) { let most = 0; for (let y = 4; y < y1 - y0 - 4; y++) { const p = at(x, y); most = Math.max(most, 0.299 * Math.abs(p[0] - back[0]) + 0.587 * Math.abs(p[1] - back[1]) + 0.114 * Math.abs(p[2] - back[2])); } cols.push(most); }
        const full = Math.max(...cols); const seen = cols.map((v) => v / full); const a = seen.findIndex((v) => v >= 0.15), z = seen.findLastIndex((v) => v >= 0.15); return { n: e.textContent, w, wide: b.width * d, left: +(a + 4 - seen[a]).toFixed(2), right: +(cols.length - z + 3 - seen[z]).toFixed(2) }; });`);
    assert.deepEqual(pills.map((p) => p.n), NUMBERS); assert.deepEqual(pills.filter((p) => !(Math.abs(p.left - p.right) <= 0.6)), [], 'more room on one side than on the other');
    // a dialog opens with a zoom: its buttons are measured when it stands still, and one that comes later too
    const buttons = await js(`const box = document.getElementById('there'); box.innerHTML = '<div class="opens">' + ['Save', 'Cancel', 'Check Again', 'Add Folder…', 'Show in Folder', 'Turn Off', 'Export…'].map((x) => '<button class="btn small">' + x + '</button>').join(' ') + '</div>'; await wait(900);
      document.querySelector('#place span').textContent = 'Corner Shop'; await wait(500); return [...document.querySelectorAll('.btn')].map((e) => [e.textContent, e.getBoundingClientRect().width * devicePixelRatio]);`);
    assert.equal(buttons.length, 8); assert.equal(buttons.at(-1)[0], 'Corner Shop'); assert.deepEqual(buttons.concat(pills.map((p) => [p.n, p.wide])).filter(([, w]) => Math.abs(w - Math.round(w)) > 0.03), [], 'a part of a pixel wide: the next one would start between two pixels');
  } finally { child.kill(); server.closeAllConnections(); server.close(); await new Promise((r) => { child.on('exit', r); setTimeout(r, 3000); }); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the browser may hold a file a moment longer */ } }
});
