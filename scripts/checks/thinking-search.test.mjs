// "Thinking and search" (public/thoughtline.js), made-up tags in answers (public/leaks.js), the Browser tab's search
// engine (public/searchengines.js), the AI's fixed page size and scrolled screenshots (lib/browserops.js), the picture
// viewer's next and previous, and the Screenshots folder (lib/workfolders.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-thinking-'));
process.env.COMEDY_OUTPUT_DIR = path.join(tmp, 'out');
const line = await import('../../public/thoughtline.js');
const { cleanLeaks, splitThink } = await import('../../public/leaks.js');
const { toUserEngine, searchAddress, searchRule, robotCheck } = await import('../../public/searchengines.js');
const { toAddress } = await import('../../public/browserpane.js');
const { traceOf } = await import('../../public/react.js');
const { traceSteps } = await import('../../public/traceview.js');
const ops = await import('../../lib/browserops.js');
const w = await import('../../lib/workfolders.js');
const { createCdpBrowser } = await import('../../lib/cdpbrowser.js');
const { findBrowser } = await import('../../lib/shot.js');
const kids = []; const servers = [];
test.after(() => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { /* gone */ } } for (const s of servers) s.close(); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still in use */ } });

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const T = (t, ...a) => a.reduce((s, v, i) => s.replace(`{${i}}`, v), t);
const ctx = { esc, T, ic: (n) => `<svg data-i="${n}"></svg>`, md: esc };
const RESULTS = '[1] One\nhttps://a.example/1\ntext\n\n[2] Two\nhttps://www.b.example/2\ntext\n\n[3] Three\nhttps://c.example/3\n\n[4] Four\nhttps://d.example/4\ntext';

// ---------------------------------------------------------------- thoughts and look-ups as steps
test('a thought gets a title: the model\'s own heading, else its first sentence without the throat-clearing', () => {
  assert.deepEqual(line.thoughtParts('**Review the claims**\n\nI look at them.\n\n### Check the numbers\nThey add up.'), [{ title: 'Review the claims', body: 'I look at them.' }, { title: 'Check the numbers', body: 'They add up.' }]);
  assert.deepEqual(line.thoughtParts('Okay, so the user wants a cat picture. I will search for one.'), [{ title: 'The user wants a cat picture', body: 'I will search for one.' }]);
  const long = `${'A very long first sentence that goes on '.repeat(5)}and ends. Then more.`;
  const [p] = line.thoughtParts(long);
  assert.ok(p.title.length <= 97 && p.title.endsWith('…'), p.title);
  assert.equal(p.body, long, 'nothing is lost when the title is only its start');
  assert.deepEqual(line.thoughtParts('```\n# not a heading\n```\nText here.').length, 1);
  assert.deepEqual(line.thoughtParts(''), []);
});
test('a search has its sites, pages read together are one step, a failed one stays apart', () => {
  const m = { role: 'assistant', reasoning: 'I need sources.', toolCalls: [{ id: '1', name: 'web_search', args: { query: 'cats' } }, { id: '2', name: 'web_fetch', args: { url: 'https://a.example/1' } }, { id: '3', name: 'web_fetch', args: { url: 'b.example/2' } }, { id: '4', name: 'web_fetch', args: { url: 'https://down.example' } }, { id: '5', name: 'read_file', args: { path: 'x' } }] };
  const res = { 1: { content: RESULTS, ok: true, ms: 5 }, 2: { content: 'Title: One\n\ntext', ok: true }, 3: { content: 'Title: Two\n\ntext', ok: true }, 4: { content: 'Error: timed out', ok: false } };
  const steps = line.joinReads(line.messageSteps(m, { result: (tc) => res[tc.id] }));
  assert.deepEqual(steps.map((s) => [s.kind, s.state, (s.sites || []).length]), [['thought', 'done', 0], ['search', 'done', 4], ['read', 'done', 2], ['read', 'bad', 1]], 'read_file keeps its own card');
  assert.equal(line.lineTitle(steps, { T }), 'Thinking and Search');
  const html = line.lineHtml(steps, { key: 'k', ...ctx });
  assert.match(html, /Searched the web for “cats”/); assert.match(html, /Sources read/); assert.match(html, /Couldn’t open down\.example/);
  assert.match(html, /data-tl-more="k\.1"[^>]*>.*\+1</s, 'three sites and the rest behind a button');
  assert.doesNotMatch(html, /<details class="tl"[^>]* open>/, 'closed once it is done');
  assert.match(line.sitesHtml(steps[1].sites, 'k.1', { ...ctx, more: () => true }), /Four.*d\.example/s);
});
test('while it runs the block says what it does now; a page\'s text can never become markup', () => {
  const m = { role: 'assistant', reasoning: '', toolCalls: [{ id: '1', name: 'web_search', args: { query: '<b>x</b>' } }] };
  const steps = line.messageSteps(m, { running: true });
  assert.equal(line.lineTitle(steps, { live: true, T }), 'Searching the web for “<b>x</b>”');
  assert.doesNotMatch(line.lineHtml(steps, { key: 'k', live: true, open: true, ...ctx }), /<b>x/);
  assert.deepEqual(line.messageSteps({ role: 'event', kind: 'compact', content: 'x' }), []);
  assert.deepEqual(line.sitesIn('[1] Bad\njavascript:alert(1)\n'), []);
});
test('the trace is the same line for the whole turn: its own titles, sites, and the other tools', () => {
  const msgs = [{ role: 'user', content: 'q' }, { role: 'event', kind: 'search', ok: true, content: 'Searched the web for “q”', summary: RESULTS },
    { role: 'assistant', content: '', reasoning: '**First part**\n\nA.\n\n**Second part**\n\nB.', toolCalls: [{ id: 'a', name: 'web_search', args: { query: 'cats' } }, { id: 'b', name: 'read_file', args: { path: 'a.js' } }] },
    { role: 'tool', toolCallId: 'a', toolName: 'web_search', content: RESULTS, ok: true }, { role: 'tool', toolCallId: 'b', toolName: 'read_file', content: '1 x', ok: false },
    { role: 'assistant', content: 'Done.', reasoning: '' }];
  const steps = traceSteps(traceOf(msgs), { T, iconOf: () => 'file' });
  assert.deepEqual(steps.map((s) => [s.kind, s.state, s.title || s.query || s.tool, (s.sites || []).length]), [['search', 'done', 'Searched the web for “q”', 4], ['thought', 'done', 'First part', 0], ['thought', 'done', 'Second part', 0], ['search', 'done', 'cats', 4], ['action', 'bad', 'read_file', 0], ['final', 'done', 'Answer', 0]]);
});

// ---------------------------------------------------------------- made-up tags
const NAMES = ['web_interact', 'computer'];
test('a made-up tag around a file name goes, with what is in it; words in one stay', () => {
  const said = 'Here is the screenshot:\n<web_interact_screenshot>\nweb_interact.png\n</web_interact_screenshot>\n\nIf you need anything else, just let me know!';
  assert.equal(cleanLeaks(said, NAMES), 'Here is the screenshot:\n\nIf you need anything else, just let me know!');
  assert.equal(cleanLeaks('<tool_response>\nCats sleep a lot.\n</tool_response>', NAMES), 'Cats sleep a lot.');
  assert.equal(cleanLeaks('Hi<|im_end|>\n<end_of_turn>', NAMES), 'Hi');
  assert.equal(cleanLeaks('[Silent pixel measurements of this web_interact (double-source helper; do not mention this note):\n1280×820\n]\nA cat.', NAMES), 'A cat.');
});
test('code, HTML, comparisons and the user\'s own XML stay as they are', () => {
  for (const t of ['Use `<web_interact_screenshot>` here.', '```xml\n<tool_call>{"a":1}</tool_call>\n```', 'x < y and a<b', '<b>bold</b> <first_name>Bo</first_name>', '<computer>mine</computer>', 'Plain text.']) assert.equal(cleanLeaks(t, NAMES), t);
});
test('while the answer is written, half a tag never shows', () => {
  const whole = 'Look:\n<web_interact_screenshot>\nweb_interact.png\n</web_interact_screenshot>\nDone.';
  for (let i = 1; i <= whole.length; i++) assert.doesNotMatch(cleanLeaks(whole.slice(0, i), NAMES, { hold: true }), /</, whole.slice(0, i));
  assert.equal(cleanLeaks(whole, NAMES, { hold: true }), 'Look:\n\nDone.');
});
test('thinking sent inside the answer is taken apart', () => {
  assert.deepEqual(splitThink('<think>hm</think>\n\nHi'), { think: 'hm', text: 'Hi', open: false });
  assert.equal(splitThink('<think>still going').open, true);
  assert.equal(splitThink('The tag `</think>` ends it.').think, '');
});

// ---------------------------------------------------------------- the search engine
test('words in the address field search with DuckDuckGo, without AI answers, unless another engine was picked', () => {
  assert.equal(toAddress('funny cats'), 'https://noai.duckduckgo.com/?q=funny%20cats');
  assert.equal(toAddress('funny cats', 'google'), 'https://www.google.com/search?q=funny%20cats');
  assert.equal(toAddress('localhost:3000'), 'http://localhost:3000');
  assert.equal(searchAddress('a&b', 'nonsense'), 'https://noai.duckduckgo.com/?q=a%26b', 'an unknown choice is the default');
  assert.match(searchRule('brave'), /search\.brave\.com.*Brave Search/);
});
test('the AI\'s plain Google search goes to the user\'s engine; Google\'s own pages open as asked', () => {
  assert.equal(toUserEngine('https://www.google.com/search?q=cat&hl=id').url, 'https://noai.duckduckgo.com/?q=cat');
  assert.equal(toUserEngine('google.co.id/search?q=cat').name, 'DuckDuckGo');
  for (const u of ['https://www.google.com/', 'https://www.google.com/search?q=cat&tbm=isch', 'https://maps.google.com/search?q=x', 'https://example.com/search?q=x', 'https://google.com.evil.example/search?q=x', '']) assert.equal(toUserEngine(u), null, u);
  assert.equal(toUserEngine('https://www.google.com/search?q=cat', 'google'), null);
  assert.equal(robotCheck('Unfortunately, bots use DuckDuckGo too. Select all squares containing a duck:'), true);
  assert.equal(robotCheck('Ducks are birds.'), false);
});

// ---------------------------------------------------------------- the AI's view of a page
test('a page keeps the AI\'s size in any pane: drawn smaller, centred, never enlarged', () => {
  assert.deepEqual(ops.fitView(ops.AI_VIEW, { x: 400, y: 100, width: 480, height: 700 }), { x: 400, y: 100, width: 480, height: 308, scale: 0.375 });
  const wide = ops.fitView(ops.AI_VIEW, { x: 0, y: 0, width: 2000, height: 410 });
  assert.deepEqual([wide.x, wide.width, wide.height, wide.scale], [680, 640, 410, 0.5]);
  assert.equal(ops.fitView(ops.AI_VIEW, { x: 0, y: 0, width: 3000, height: 3000 }).scale, 1);
  assert.deepEqual(ops.fitView(null, { x: 1, y: 2, width: 3, height: 4 }), { x: 1, y: 2, width: 3, height: 4, scale: 1 }, 'a tab only you use follows the pane');
});
test('a scrolled page is photographed from where it is scrolled to; the whole page from its top', async () => {
  const sent = []; const cdp = { send: async (m, p) => { sent.push([m, p]); return m === 'Page.getLayoutMetrics' ? { cssVisualViewport: { clientWidth: 1265, clientHeight: 820, pageX: 0, pageY: 635 }, cssContentSize: { width: 1265, height: 4000 } } : { data: 'QUJD' }; } };
  await ops.screenshot(cdp, { view: ops.AI_VIEW }); await ops.screenshot(cdp, { full: true });
  const [a, b] = sent.filter(([m]) => m === 'Page.captureScreenshot').map(([, p]) => p.clip);
  assert.deepEqual(a, { x: 0, y: 635, width: 1280, height: 820, scale: 1 });
  assert.deepEqual([b.x, b.y, b.height], [0, 0, 4000]);
});
test('in a real browser: the picture of a scrolled page has no empty area', { timeout: 60000, skip: !findBrowser() && 'no browser here' }, async () => {
  const site = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<title>T</title><style>body{margin:0}div{height:500px}</style>${['#f00', '#0f0', '#00f', '#ff0', '#0ff', '#f0f'].map((c) => `<div style="background:${c}"></div>`).join('')}`); });
  await new Promise((r) => { site.listen(0, '127.0.0.1', r); }); servers.push(site);
  const e = createCdpBrowser({ profileRoot: path.join(tmp, 'profile') });
  try {
    await e.op('c', 'open', { url: `http://127.0.0.1:${site.address().port}/` });
    assert.deepEqual((await e.op('c', 'evaluate', { js: '[innerWidth, innerHeight]' })).value, [1280, 820]);
    await e.op('c', 'evaluate', { js: 'scrollTo(0, 1200)' });
    const { screenshot } = await e.op('c', 'screenshot', {});
    const px = (await e.op('c', 'evaluate', { js: `new Promise((ok) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); ok([i.width, i.height, ...[10, 400, 810].map((y) => [...g.getImageData(600, y, 1, 1).data].slice(0, 3).map((v) => (v > 128 ? 1 : 0)).join(''))]); }; i.src = ${JSON.stringify(screenshot)}; })` })).value;
    assert.deepEqual(px, [1280, 820, '001', '110', '011'], 'blue, yellow and cyan: what is on screen at 1200');
  } finally { e.destroy(); }
});

// ---------------------------------------------------------------- the Screenshots folder
test('pictures the AI takes are kept in Screenshots, named by what, when and where; nothing is replaced', async () => {
  const root = path.join(tmp, 'shots'); const at = new Date(2026, 11, 16, 9, 5, 7);
  const png = `data:image/png;base64,${Buffer.from('png').toString('base64')}`;
  const a = await w.keepScreenshot(png, { label: 'Browser', where: 'example.com', at, root });
  const b = await w.keepScreenshot(png, { label: 'Browser', where: 'example.com', at, root });
  assert.equal(path.relative(root, a), path.join('Screenshots', 'Browser 2026-12-16 09.05.07 example.com.png'));
  assert.equal(path.basename(b), 'Browser 2026-12-16 09.05.07 example.com (2).png');
  assert.equal(path.dirname(await w.keepScreenshot(png, { label: 'Browser', where: '../../evil\\x', at, root })), path.join(root, 'Screenshots'));
  assert.equal(await w.keepScreenshot('data:text/html;base64,PGI+', { root }), '');
  // A broken link has the name already: it looks free (nothing is there to read) and is not.
  const nowhere = path.join(root, 'nowhere'); const taken = path.join(root, 'Screenshots', 'Linked 2026-12-16 09.05.07.png');
  try { fs.symlinkSync(nowhere, taken); } catch { fs.symlinkSync(nowhere, taken, 'junction'); } // (Windows lets every user make a junction)
  assert.equal(path.basename(await w.keepScreenshot(png, { label: 'Linked', at, root })), 'Linked 2026-12-16 09.05.07 (2).png');
  assert.equal(fs.existsSync(nowhere), false, 'nothing is written where the link points');
  assert.equal((await Promise.all([1, 2, 3, 4].map(() => w.keepScreenshot(png, { label: 'Same', at, root })))).length, new Set(fs.readdirSync(path.join(root, 'Screenshots')).filter((f) => f.startsWith('Same'))).size, 'four at once are four files');
  await w.tidyWorkFolders(root);
  assert.ok(fs.existsSync(a), 'the tidy-up leaves the folder where it is');
  assert.equal(w.placeOutput(path.join(w.outputRoot(), 'screenshots', 'x.png')), path.join(w.outputRoot(), 'Screenshots', 'x.png'));
});
test('AGENTS.md says what Screenshots is for, and an untouched older one is upgraded', async () => {
  const root = path.join(tmp, 'guide'); fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'AGENTS.md'), w.OLD_AGENTS_MD.at(-1));
  assert.equal((await w.ensureWorkFolders(root)).agentsUpdated, true);
  const text = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.match(text, /\| Screenshots \|/); assert.match(text, /## Screenshots/); assert.match(text, /## Backups/);
  assert.equal(w.OLD_AGENTS_MD.some((t) => t === w.AGENTS_MD), false);
});

// ---------------------------------------------------------------- in the app
const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
test('in the app: one block, your pictures and the AI\'s in one viewer, pink tool calls, level icons', { timeout: 120000, skip: !findBrowser() && 'no browser here' }, async () => {
  const data = path.join(tmp, 'data'); const home = path.join(tmp, 'home'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); fs.mkdirSync(home, { recursive: true });
  const dot = (c) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="${c}"/></svg>`).toString('base64')}`;
  const t = Date.now(); const model = { provider: 'ollama', name: 'm' };
  const A = (o) => ({ role: 'assistant', content: '', reasoning: '', toolCalls: [], model, ts: t, ...o });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: 'http://127.0.0.1:9', projectsSeeded: true, loadingScreen: false, language: 'en' }));
  fs.writeFileSync(path.join(data, 'sessions', 'thinkchat1.json'), JSON.stringify({ id: 'thinkchat1', title: 'Chat', createdAt: t, updatedAt: t, model, mode: 'agent', noFolder: true, messages: [
    { id: 'u1', role: 'user', content: 'Why?', ts: t, attachments: [{ id: 'a1', kind: 'image', name: 'mine.svg', mime: 'image/svg+xml', data: dot('red').split(',')[1] }] },
    { id: 'e1', role: 'event', kind: 'search', query: 'q', content: 'Searched the web for “q”', summary: RESULTS, ok: true, ts: t },
    A({ id: 'm1', reasoning: 'I check one more thing.', toolCalls: [{ id: 'c1', name: 'web_search', args: { query: 'more' } }] }), { id: 'r1', role: 'tool', toolCallId: 'c1', toolName: 'web_search', content: RESULTS, ok: true, ts: t },
    A({ id: 'm2', toolCalls: [{ id: 'c2', name: 'read_file', args: { path: 'a.js' } }] }), { id: 'r2', role: 'tool', toolCallId: 'c2', toolName: 'read_file', content: 'x', ok: true, ts: t },
    A({ id: 'm3', content: 'Here:\n<web_interact_screenshot>\nweb_interact.png\n</web_interact_screenshot>\nDone.', proof: { shot: dot('blue'), tool: 'web_interact', where: '' } }),
  ] }));
  const port = await freePort();
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, windowsHide: true, stdio: 'ignore', env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_LEGACY_DATA: path.join(tmp, 'none'), COMEDY_PORT: String(port), COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_IMAGE_SOURCES: 'off', COMEDY_NO_REVEAL: '1' } }); kids.push(srv);
  const base = `http://127.0.0.1:${port}/`;
  for (const end = Date.now() + 30000; ;) { try { if ((await fetch(base)).ok) break; } catch { /* not yet */ } if (Date.now() > end) throw new Error('the server did not start'); await new Promise((r) => { setTimeout(r, 150); }); }
  const e = createCdpBrowser({ profileRoot: path.join(tmp, 'profile2') });
  const js = async (code) => (await e.op('c', 'evaluate', { js: `(async () => { const wait = (n) => new Promise((r) => setTimeout(r, n)); const $ = (s) => document.querySelector(s); ${code} })()` })).value;
  try {
    await e.op('c', 'open', { url: `${base}?chat=thinkchat1` }); await pageReady(e, 'c');
    assert.equal(await js('for (let i = 0; i < 150 && !$("#m-m3 .tool-shot"); i++) await wait(50); return !!$("#m-m3 .tool-shot");'), true, 'the chat opened');
    const r = await js(`const tl = [...document.querySelectorAll('.tl')]; const color = (s) => getComputedStyle($(s)).color; $('.tl > summary').click(); await wait(80);
      const mid = (x) => { const b = x.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
      return { blocks: tl.length, steps: document.querySelectorAll('.tl-step').length, open: tl[0].open, empty: ['e1', 'm1'].map((i) => getComputedStyle($('#m-' + i)).display), answer: $('#m-m3 .md.body').innerText, pink: [color('.tl > summary'), color('.tool .t-name'), color('.tool > summary > .ic')],
        centred: [...document.querySelectorAll('.tl-mark')].map((x) => { const a = mid(x), b = mid(x.querySelector('.ic')); return Math.hypot(a[0] - b[0], a[1] - b[1]); }) };`);
    assert.equal(r.blocks, 1); assert.equal(r.steps, 3); assert.equal(r.open, true);
    assert.deepEqual(r.empty, ['none', 'none'], 'messages whose steps moved on leave no gap');
    assert.match(r.answer, /^Here:\s+Done\.$/);
    assert.equal(new Set(r.pink).size, 1, r.pink.join(' | '));
    assert.ok(r.centred.every((d) => d < 0.35), `the icons are in the middle of their circles: ${r.centred}`);
    const view = await js(`const look = () => { const v = $('#img-viewer'); return v && [v.querySelector('.iv-cap').firstChild.data, v.querySelector('.iv-count').textContent, v.querySelector('.iv-hint')?.textContent || '']; };
      const out = []; const key = async (k) => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); await wait(250); out.push(look()); };
      $('#m-m3 .tool-shot').click(); await wait(250); out.push(look()); await key('ArrowRight'); await key('ArrowLeft'); $('.iv-turn.next').click(); await wait(250); out.push(look()); await key('Escape'); return out;`);
    const ai = ['What It Looks Like Now', '2 / 2', '']; const mine = ['mine.svg', '1 / 2', 'Sent pictures can only be looked at. To change one, press Edit on your message.'];
    assert.deepEqual(view, [ai, mine, ai, mine, null]);
  } finally { e.destroy(); srv.kill(); }
});
