// A number alone in a circle, a pill or a rounded box finds the middle by itself (public/center.js, numbersIn): no list names it. In a real
// browser at 125% display scaling, looked at pixel by pixel. Skipped on a PC without a browser. The sizes are in centering.test.mjs.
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
const NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '12', '20'];
// The app's own shapes, and one that somebody may add tomorrow, with digits of one width.
const SHAPES = { count: (n) => `<span class="count">${n}</span>`, task: (n) => `<span class="task-num">${n}</span>`, step: (n) => `<span class="gu-no">${n}</span>`, github: (n) => `<span class="gh-step-num">${n}</span>`,
  die: (n) => `<span class="die" style="width:40px;height:40px;border-radius:8px;background:#333"><span>${n}</span></span>`, 'a new one': (n) => `<i class="new">${n}</i>` };
const page = `<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><style>
  body { display: block; overflow: auto; background: #1f1f1f; padding: 8px; } .row { display: flex; gap: 8px; padding: 8px; } .row .count { margin: 0; } .new { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: #333; font: 700 12px/normal var(--font); font-variant-numeric: tabular-nums; }
  #words { display: inline-block; padding: 2px 6px; border-radius: 8px; background: #333; }</style></head><body>
  ${Object.entries(SHAPES).map(([k, make]) => `<div class="row" data-kind="${k}">${NUMBERS.map((n) => make(n)).join('')}</div>`).join('')}
  <p id="not">In a text: <span>7</span>, <code>7</code>, <b style="border-radius:4px">7</b></p><div id="left" style="width:60px;border-radius:8px;background:#333">7</div><div id="wide" style="width:300px;text-align:center;border-radius:8px;background:#333">7</div><div id="words">7 files</div>
  <script type="module">import { screenPixels, centerInk } from '/center.js'; screenPixels(); centerInk('.btn'); window.ready = true;</script></body></html>`;

test('at 125%: a number alone in a round shape is found by itself and stands in the middle of it, a "1" by its thick stroke', { timeout: 90000 }, async (t) => {
  const exe = findBrowser(); if (!exe) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-numbers-'));
  const server = http.createServer((req, res) => {
    const kind = { '/': 'text/html', '/style.css': 'text/css', '/center.js': 'text/javascript' }[req.url]; if (!kind) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': `${kind}; charset=utf-8` }); res.end(req.url === '/' ? page : file(`public${req.url}`));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const child = spawn(exe, ['--headless=new', ONE_PROCESS, '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-gpu', '--force-device-scale-factor=1.25', '--window-size=1200,800', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  try {
    const wsUrl = await new Promise((ok, no) => { let said = ''; const timer = setTimeout(() => no(new Error('the browser did not start')), 40000); child.stderr.on('data', (d) => { said += d; const m = /DevTools listening on (ws:\S+)/.exec(said); if (m) { clearTimeout(timer); ok(m[1]); } }); child.on('exit', (c) => no(new Error(`the browser ended (${c})`))); });
    const cdp = connectCdp(wsUrl, { timeoutMs: 30000 }); await cdp.ready;
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' }); const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const js = async (code) => { const r = await cdp.send('Runtime.evaluate', { expression: `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()`, awaitPromise: true, returnByValue: true }, sessionId); assert.ok(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value; };
    await cdp.send('Page.enable', {}, sessionId); await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
    assert.equal(await js('for (let i = 0; i < 200 && !window.ready; i++) await wait(50); await document.fonts.ready; await wait(900); return devicePixelRatio;'), 1.25);
    // A text, a box that starts at the left, a wide one and a label with words stay as the styles put them.
    assert.deepEqual(await js("return ['#not', '#not span', '#not code', '#not b', '#left', '#wide', '#words'].filter((s) => { const e = document.querySelector(s); return e.dataset.ok || e.style.paddingLeft || e.style.paddingRight; });"), []);
    assert.equal(await js("return [...document.querySelectorAll('.row > *')].filter((e) => !e.dataset.ok).map((e) => e.parentElement.dataset.kind + ' ' + e.textContent).join();"), '', 'each number was found');
    assert.deepEqual(await js("return [...document.querySelectorAll('.new')].map((e) => getComputedStyle(e).fontVariantNumeric).filter((v) => v !== 'normal');"), [], 'and shows the digits that were measured');
    if (process.platform !== 'win32') return; // (the pixels depend on the system's font)
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    const off = await js(`const img = await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob()); const cv = new OffscreenCanvas(img.width, img.height); const c = cv.getContext('2d'); c.drawImage(img, 0, 0); const d = devicePixelRatio;
      return [...document.querySelectorAll('.row > *')].map((e) => { const b = e.getBoundingClientRect(); const [x0, x1, y0, y1] = [b.left, b.right, b.top, b.bottom].map((v) => Math.round(v * d + 0.002)); const w = x1 - x0, h = y1 - y0; const px = c.getImageData(x0, y0, w, h).data; const at = (x, y) => px.subarray((y * w + x) * 4, (y * w + x) * 4 + 3);
        const back = at(5, Math.floor(h / 2)); const edge = e.className === 'count' ? 4 : Math.ceil(w * 0.17); const light = []; let most = 0;
        for (let x = edge; x < w - edge; x++) for (let y = 5; y < h - 5; y++) { if (e.className !== 'count' && e.className !== 'die' && Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) > w / 2 - 3) continue; const p = at(x, y); const v = 0.299 * Math.abs(p[0] - back[0]) + 0.587 * Math.abs(p[1] - back[1]) + 0.114 * Math.abs(p[2] - back[2]); most = Math.max(most, v); light.push([x, v]); }
        const seen = Array(w - 2 * edge).fill(0); let all = 0, sum = 0; for (const [x, v] of light) if (v / most > 0.06) { seen[x - edge] = Math.max(seen[x - edge], v / most); all += v; sum += v * (x + 0.5); } const a = seen.findIndex((v) => v), z = seen.findLastIndex((v) => v); const ink = (edge + a + 1 - seen[a] + edge + z + seen[z]) / 2 - w / 2, weight = sum / all - w / 2; const n = e.textContent.trim();
        return [e.parentElement.dataset.kind, n, +(n === '1' ? weight : n[0] === '1' ? (weight + ink) / 2 : ink).toFixed(2)]; });`);
    assert.equal(off.length, NUMBERS.length * Object.keys(SHAPES).length); assert.deepEqual(off.filter(([, , v]) => !(Math.abs(v) <= 0.45)), [], 'half a screen pixel or more beside the middle');
    // A number that changes finds its new middle.
    assert.notEqual(...await js("const e = document.querySelector('.count'); const was = e.dataset.ok; e.textContent = '8'; await wait(500); return [was, e.dataset.ok];"));
  } finally { child.kill(); server.closeAllConnections(); server.close(); await new Promise((r) => { child.on('exit', r); setTimeout(r, 3000); }); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the browser may hold a file a moment longer */ } }
});
