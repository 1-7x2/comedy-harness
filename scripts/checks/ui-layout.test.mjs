// Layout checks against the real stylesheets: things that only show as a few pixels off (a label cut in half, a number
// not in the middle of its circle). The page ones run in a real headless Edge/Chrome on a throwaway profile, and are
// skipped on a PC without one. Run: node --test scripts/checks/ui-layout.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-layout-'));
const cleanup = [];
after(async () => {
  for (const fn of cleanup) { try { await fn(); } catch { /* gone */ } }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* later */ }
});

const card = (n) => `<div class="aux-card"><div class="aux-card-head"><span class="mono" style="overflow:hidden;text-overflow:ellipsis">Tetris Game/file${n}.html</span><span class="diff-badge"><span class="diff-add">+28</span><span class="diff-del">-0</span></span></div><details><summary class="muted">Diff preview</summary><pre class="task-log">x</pre></details></div>`;
const PAGES = {
  // The side panel's Files tab (public/app.js), with more changed files than fit.
  '/panel.html': `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><body>
    <aside style="width:330px;height:420px;display:flex;flex-direction:column"><div id="aux-body">
    <div class="aux-actions" style="margin-top:0"><button class="aux-mini">Refresh Git Status</button></div><div id="files-net"></div>
    <div class="group-label" style="padding:2px 0">Edited in this chat (6)</div>${[1, 2, 3, 4, 5, 6].map(card).join('')}</div></aside>`,
  // The setup window's steps (public/setup.js) and its done mark.
  '/setup.html': `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/setup.css"><body>
    <div id="rail" style="width:240px"><div id="rail-steps"><div class="rail-step on"><span class="dot"><b>1</b></span><span>Language</span></div>
    <div class="rail-step"><span class="dot"><b>2</b></span><span>Where it goes</span></div></div></div>
    <div class="done-mark"><svg class="ic" viewBox="0 0 24 24"><path d="M5 12.25l4.5 4.5L19 7.25"/></svg></div>`,
};
const FILES = { '/style.css': path.join(ROOT, 'public', 'style.css'), '/setup.css': path.join(ROOT, 'public', 'setup.css') };

let engine = null; let base = '';
async function evaluate(t, page, js) {
  if (!engine) {
    if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return null; }
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x').pathname;
      if (PAGES[u]) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(PAGES[u]); }
      if (FILES[u]) { res.writeHead(200, { 'content-type': 'text/css; charset=utf-8' }); return res.end(fs.readFileSync(FILES[u])); }
      res.writeHead(404); res.end();
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    cleanup.push(() => new Promise((r) => server.close(r)));
    base = `http://127.0.0.1:${server.address().port}`;
    engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles'), launchTimeoutMs: 30000 });
    cleanup.push(() => engine.destroy());
  }
  try {
    await engine.op('layout', 'open', { url: `${base}${page}` });
  } catch (e) { t.skip(`The headless browser would not start here: ${e.message}`); return null; }
  await new Promise((r) => setTimeout(r, 400));
  return (await engine.op('layout', 'evaluate', { js })).value;
}

test('the side panel\'s "Edited in this chat" label keeps its height when the list is taller than the panel', { timeout: 90000 }, async (t) => {
  const got = await evaluate(t, '/panel.html', `(() => { const l = document.querySelector('.group-label'); const b = document.querySelector('#aux-body');
    return { height: l.getBoundingClientRect().height, needs: l.scrollHeight, scrolls: b.scrollHeight > b.clientHeight }; })()`);
  if (!got) return;
  assert.ok(got.scrolls, 'the list is taller than the panel');
  assert.ok(got.height >= got.needs && got.needs > 12, `the label is ${got.height}px tall and needs ${got.needs}px`);
});

test('setup: the step number sits in the middle of its circle, and the circle as far from its row\'s edge on the left as above and below', { timeout: 90000 }, async (t) => {
  const got = await evaluate(t, '/setup.html', `(() => { const r = (e) => e.getBoundingClientRect(); const row = r(document.querySelector('.rail-step.on'));
    const dot = r(document.querySelector('.rail-step.on .dot')); const n = r(document.querySelector('.rail-step.on .dot > b'));
    return { left: dot.x - row.x, top: dot.y - row.y, bottom: row.bottom - dot.bottom, dx: (n.x + n.width / 2) - (dot.x + dot.width / 2), dy: (n.y + n.height / 2) - (dot.y + dot.height / 2), h: n.height }; })()`);
  if (!got) return;
  assert.equal(got.left, got.top); assert.equal(got.top, got.bottom);
  assert.ok(got.h < 9, `the number's box is trimmed to the digits (${got.h}px for an 11px number)`);
  assert.ok(Math.abs(got.dy) < 0.3 && Math.abs(got.dx) < 0.5, `off the middle by ${got.dx}, ${got.dy}`);
  const src = fs.readFileSync(path.join(ROOT, 'public', 'setup.js'), 'utf8');
  assert.ok(src.includes("<span class=\"dot\">${i < at ? ic('check') : `<b>${i + 1}</b>`}</span>"), 'the steps are made with the number in a <b>');
});

test('setup: the done mark has an outline and a check that fills it', { timeout: 90000 }, async (t) => {
  const got = await evaluate(t, '/setup.html', `(() => { const m = document.querySelector('.done-mark'); const s = getComputedStyle(m);
    return { border: parseFloat(s.borderTopWidth), style: s.borderTopStyle, size: m.getBoundingClientRect().width, check: m.querySelector('svg').getBoundingClientRect().width }; })()`);
  if (!got) return;
  assert.equal(got.style, 'solid'); assert.ok(got.border >= 1.5, `outline ${got.border}px`);
  assert.ok(got.check >= got.size * 0.6, `a ${got.check}px check in a ${got.size}px circle`);
});

// The box a path's outline takes: its points (the arcs in these icons are rounded corners, whose ends are their far
// points too).
function pathBox(d) {
  let x = 0; let y = 0; const xs = []; const ys = [];
  const at = (nx, ny) => { x = nx; y = ny; xs.push(x); ys.push(y); };
  for (const [, c, rest] of d.matchAll(/([MmLlHhVvAaZz])([^MmLlHhVvAaZz]*)/g)) {
    const n = (rest.match(/-?\d*\.?\d+/g) || []).map(Number);
    if (c === 'M' || c === 'L') for (let i = 0; i < n.length; i += 2) at(n[i], n[i + 1]);
    else if (c === 'm' || c === 'l') for (let i = 0; i < n.length; i += 2) at(x + n[i], y + n[i + 1]);
    else if (c === 'H') at(n[0], y); else if (c === 'h') at(x + n[0], y);
    else if (c === 'V') at(x, n[0]); else if (c === 'v') at(x, y + n[0]);
    else if (c === 'a') for (let i = 0; i < n.length; i += 7) at(x + n[i + 5], y + n[i + 6]);
    else if (c === 'A') for (let i = 0; i < n.length; i += 7) at(n[i + 5], n[i + 6]);
  }
  return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

test('setup: the check, note and folder shapes are in the middle of their 24 x 24 box', () => {
  assert.deepEqual(pathBox('M6 3h8l4 4v14H6z'), { cx: 12, cy: 12 }, 'the walker');
  const src = fs.readFileSync(path.join(ROOT, 'public', 'setup.js'), 'utf8');
  for (const name of ['check', 'folder', 'newfolder', 'note', 'newnote']) {
    const d = new RegExp(`\\b${name}: '<path d="([^"]+)"`).exec(src)?.[1];
    assert.ok(d, name);
    assert.deepEqual(pathBox(d), { cx: 12, cy: 12 }, `${name}: ${d}`);
  }
});
