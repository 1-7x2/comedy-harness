// Comedy Chat (android/README.md) on a phone's screen, and how it finds the PC. What the first real phone showed on 2026-12-27:
// Find My PC never found it, long names and hints were cut off, the search typed into a closed sidebar, and the text in fields
// with an arrow stood too high. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPhone, serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { createPcLink, neighbours } from '../../lib/pclink.js';
import { findBrowser } from '../../lib/shot.js';
import { askPage } from './fixtures/page-ready.mjs';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-chat-screen-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const LONG = 'nvidia/llama-3.3-nemotron-super-49b-v1.5-instruct:free';

test('Find My PC: everybody is tried at once, and only who opens is asked for a name', async () => {
  const wifi = { wlan0: [{ address: '192.168.100.20', family: 'IPv4', internal: false }] }; const run = async (pcs) => {
    const knocked = []; const asked = []; const l = createPcLink({ getSettings: () => ({}), saveSettings: async () => {}, around: () => neighbours(wifi), knock: async (list) => { knocked.push(list.length); return list.filter((u) => u in pcs); },
      fetchImpl: async (u) => { asked.push(u); const name = pcs[new URL(u).origin]; if (!name) throw new Error('nobody'); return new Response(JSON.stringify(name === 'a printer' ? { hello: 1 } : { comedy: 1, name })); } }); return { found: await l.find(), knocked, asked };
  };
  const one = await run({ 'http://192.168.100.66:7780': 'MY-PC', 'http://192.168.100.9:7780': 'a printer' }); assert.deepEqual(one.found, [{ url: 'http://192.168.100.66:7780', name: 'MY-PC' }]); assert.deepEqual(one.knocked, [253]);
  assert.deepEqual(one.asked.sort(), ['http://192.168.100.66:7780/p/hello', 'http://192.168.100.9:7780/p/hello'], 'none of the 251 empty addresses: they never answer, and the PC’s answer waited behind them');
  // A PC whose port was taken, or kept by Windows, uses another one (start in lib/phone.js)
  for (const port of [7781, 7782, 7880, 7980]) assert.deepEqual((await run({ [`http://192.168.100.200:${port}`]: 'OTHER' })).found, [{ url: `http://192.168.100.200:${port}`, name: 'OTHER' }], String(port)); assert.deepEqual((await run({})).found, []);
  const all = neighbours({ rmnet_data0: [{ address: '10.40.3.7', family: 'IPv4', internal: false }], tun0: [{ address: '10.8.0.2', family: 'IPv4', internal: false }], ...wifi }); assert.equal(all.length, 253); assert.ok(all.every((u) => u.startsWith('http://192.168.100.')), 'nobody in the mobile network is the user’s PC');
});

test('who opens at a list of addresses: the open ones, and no waiting for each silent one', async () => {
  const phone = createPhone({ home: path.join(tmp, 'knock') }); const s = net.createServer((c) => c.destroy()); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); closers.push(() => s.close()); const free = await new Promise((r) => { const x = net.createServer(); x.listen(0, '127.0.0.1', () => { const { port } = x.address(); x.close(() => r(port)); }); });
  const { v: id } = phone.call('knock', { list: [`127.0.0.1:${free}`, `127.0.0.1:${s.address().port}`], ms: 2000 }); let r; for (let i = 0; i < 100 && !r; i++) { await new Promise((ok) => { setTimeout(ok, 50); }); r = phone.call('knocked', { id }).v; } assert.deepEqual(r, [`127.0.0.1:${s.address().port}`]);
  const java = fs.readFileSync(new URL('../../android/java/comedy/harness/chat/Knock.java', import.meta.url), 'utf8'); assert.match(java, /configureBlocking\(false\)/, 'one thread tries all of them'); assert.match(java, /matches\("\[0-9\.\]\+:\[0-9\]\+"\)/, 'numbers only');
});

test('a phone’s screen: every text can be read, the search is where you see it', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const models = http.createServer((q, r) => { q.resume(); r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[]}'); }); await new Promise((r) => { models.listen(0, '127.0.0.1', r); }); closers.push(() => { models.closeAllConnections(); models.close(); });
  const home = path.join(tmp, 'phone'); const data = path.join(home, 'data'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); const now = Date.now();
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'de', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: `http://127.0.0.1:${models.address().port}/v1` }, extraModels: { openai: ['short', LONG] }, updateCheck: false, ghostSuggest: false, autoTitle: false }));
  for (let i = 0; i < 3; i++) fs.writeFileSync(path.join(data, 'sessions', `s${i}abcdefgh.json`), JSON.stringify({ id: `s${i}abcdefgh`, title: ['Ein ziemlich langer Name für einen Chat über Risotto', 'Kurz', 'Donaudampfschifffahrtsgesellschaft'][i], created: now, updated: now - i * 1000, mode: 'chat', messages: [{ id: 'u', role: 'user', content: 'Hallo', ts: now }, { id: 'a', role: 'assistant', content: 'Hallo!', ts: now, model: { provider: 'openai', name: LONG }, usage: { input: 1200, output: 340 } }] }));
  const app = await serve({ home }); closers.push(() => app.close()); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('s', 'open', { url: `http://127.0.0.1:${app.port}/` }); await engine.op('s', 'resize', { width: 412, height: 915 });
  const js = async (code) => (await askPage(engine, 's', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f); }; const back = async () => { for (let i = 0; i < 6 && window.__comedyBack(); i++) await pause(150); }; const type = (box, v) => { box.value = v; box.dispatchEvent(new Event('input', { bubbles: true })); }; ${code} })()`)).value;
  // Every text whose letters go beyond the box that cuts them, or beyond the screen; and every hint too long for its field
  await js(`await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); await until(() => $$('.session-item').length === 3); window.cut = () => { const bad = []; const cv = document.createElement('canvas').getContext('2d');
    const walk = document.createTreeWalker(document.body, 4); for (let n; (n = walk.nextNode());) { const e = n.parentElement; if (!n.data.trim() || !e || /^(SCRIPT|STYLE|OPTION)$/.test(e.tagName) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const r = document.createRange(); r.selectNodeContents(n); const q = [...r.getClientRects()].filter((x) => x.width && x.height); if (!q.length) continue; const left = Math.min(...q.map((x) => x.left)); const right = Math.max(...q.map((x) => x.right)); const bottom = Math.max(...q.map((x) => x.bottom)); if (right < 0) continue;
      let why = right > innerWidth + 1 ? 'the screen' : ''; for (let x = e; x && x !== document.body; x = x.parentElement) { const c = getComputedStyle(x); const b = x.getBoundingClientRect(); if (/auto|scroll/.test(c.overflowX) && x.scrollWidth > x.clientWidth) { why = ''; break; } if (/hidden|clip/.test(c.overflowX) && (right > b.right + 1.5 || (/hidden|clip/.test(c.overflowY) && b.height < 120 && bottom > b.bottom + 3))) { why = x.id || x.className; break; } } if (why) bad.push(n.data.trim().slice(0, 40) + ' <- ' + why); }
    for (const i of $$('input[placeholder]')) { if (i.value || !i.placeholder || !i.checkVisibility()) continue; const c = getComputedStyle(i); cv.font = c.fontWeight + ' ' + getComputedStyle(i, '::placeholder').fontSize + ' ' + c.fontFamily; if (cv.measureText(i.placeholder).width > i.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) + 1) bad.push(i.placeholder + ' <- its field'); } return bad.join(' | '); }; return 1;`);
  assert.equal(await js('return innerWidth;'), 412); assert.equal(await js("return cut();"), '', 'start');
  // The search button opens the sidebar, and the letters go into the field you see there
  assert.equal(await js("$('#nav-search').click(); await pause(500); const r = $('#search').getBoundingClientRect(); return [document.activeElement.id, $('#sidebar').classList.contains('open'), r.left >= 0 && r.right <= innerWidth, cut()].join();"), 'search,true,true,');
  assert.equal(await js("$$('.session-item')[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 90, clientY: 300 })); await pause(300); const m = $$('.menu .m-item').filter((x) => x.getClientRects().length); m.at(-4).click(); await until(() => $('#cp-filter')); await pause(300); return cut();"), '', 'several chats');
  assert.equal(await js("await back(); $$('.session-item')[0].click(); await until(() => $$('.msg').length === 2); await pause(500); return cut();"), '', 'a chat with a long name');
  // Models: the whole name in the list, on the button and in Settings
  assert.equal(await js(`await back(); $('#model-btn').click(); const row = await until(() => $$('#model-menu .m-item[data-key]').find((x) => x.innerText.includes('nemotron'))); await pause(300); const a = cut(); row.click(); await pause(500); const l = $('#model-label'); return [a, l.textContent, l.scrollHeight <= l.clientHeight + 1, $('#send-btn').getBoundingClientRect().right <= innerWidth, cut()].join();`), `,${LONG},true,true,`);
  assert.equal(await js("const wide = document.createElement('style'); wide.textContent = '* { font-family: Verdana, \"DejaVu Sans\" !important; }'; document.head.append(wide); $('#model-label').append(''); $('#model-label').textContent += ''; await pause(500); const a = cut(); const mid = (e) => { const r = $(e).getBoundingClientRect(); return (r.top + r.bottom) / 2; }; wide.remove(); const was = $('#model-label').textContent; $('#model-label').textContent = 'HHHHHH/HHHHHHH-HHHHHHHHH-HHHHHHHHHHHH-HHHHHHHH-HHHH'; await pause(500); const level = [$('#model-btn').classList.contains('three-lines'), Math.abs(mid('#model-btn') - mid('#camera-btn')) < .3, Math.abs(mid('#model-label') - mid('#model-btn')) < .6].join(); $('#model-label').textContent = was; await pause(300); return a + level;"), 'true,true,true', 'the long name with letters as wide as on Linux: three lines, level with the camera');
  assert.equal(await js("const i = $('#input'); type(i, '/'); await until(() => $$('#slash-menu .m-item').length); await pause(200); const a = cut(); type(i, ''); return a;"), '', 'the / menu');
  assert.equal(await js("$('#open-memory').click(); await until(() => $('#mw-tell')); await pause(500); const below = $('.hint-below'); return [cut(), below?.textContent.length > 40, $('#mw-tell').getAttribute('aria-label').length > 10].join();"), ',true,true', 'a hint that doesn’t fit stands below its field');
  assert.equal(await js("await back(); $('#open-settings').click(); const s = await until(() => $('#s-style')); await pause(400); return [cut(), getComputedStyle(s).alignItems, s.getBoundingClientRect().height >= 43].join();"), ',center,true', 'the text of a field with an arrow is in its middle');
  // Nothing about a PC in the help, and no prompts for code
  assert.equal(await js("await back(); type($('#input'), '/help'); await pause(150); $('#send-btn').click(); const m = await until(() => $$('.msg').find((x) => x.innerText.includes('/chess') && x.innerText.includes('/memory'))); return [/Strg|Ctrl|@terminal/.test(m.innerText), /\\/commit/.test(m.innerText), cut()].join();"), 'false,false,');
});

test('a PC with its sidebar closed: the search opens it, by button and by key', () => {
  const app = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); const f = /function searchChats\(\) \{\n([\s\S]*?)\n\}/.exec(app)?.[1] || ''; assert.match(f, /classList\.contains\('side-collapsed'\)\) \$\('#open-sidebar'\)\.click\(\);/);
  const run = (narrow, collapsed) => { const did = []; const box = { focus: () => did.push('focus'), select: () => did.push('select') }; const $ = (q) => ({ '#search': box, '#sidebar': { classList: { add: (c) => did.push(`sidebar ${c}`) } }, '#app': { classList: { contains: () => collapsed } }, '#open-sidebar': { click: () => did.push('opened') } })[q]; new Function('$', 'matchMedia', f)($, () => ({ matches: narrow })); return did.join(); };
  assert.equal(run(true, false), 'sidebar open,focus,select'); assert.equal(run(false, true), 'opened,focus,select'); assert.equal(run(false, false), 'focus,select'); assert.match(app, /\$\('#nav-search'\)\.onclick = searchChats;/); assert.match(app, /search: \{ label: 'Search Chats', key: 'ctrl\+k', run: \(\) => searchChats\(\) \}/);
});

test('the loading screen: no Tools on a phone, where there is no Git to look for; a PC keeps it', async () => {
  const src = fs.readFileSync(new URL('../../public/boot.js', import.meta.url), 'utf8').replace(/^import .*$/gm, 'const T = (s) => s; const num = String;'); const { ROWS, createBoot, rowsFor } = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
  assert.deepEqual(Object.keys(rowsFor(true)), ['app', 'data', 'chats', 'models', 'internet']); assert.equal(rowsFor(false), ROWS); assert.ok('tools' in ROWS);
  const boot = createBoot({ rows: rowsFor(true) }); for (const p of ['app', 'chats', 'models', 'tools']) boot.part(p); for (const c of ['data', 'settings', 'chats', 'models', 'internet']) boot.check({ id: c, state: 'ok', code: 'ok' }); boot.check({ id: 'tools', state: 'warn', code: 'nogit' }); assert.equal(boot.done, true); assert.equal(boot.worst, 'ok', 'a missing Git is no warning there'); assert.equal(boot.ended, 5);
  assert.match(fs.readFileSync(new URL('../../public/phone.css', import.meta.url), 'utf8'), /html\.phone \.boot-list \[data-boot=tools\] \{ display: none; \}/);
});

// The user's picture of 2026-12-27: the keyboard is open, and the box they write in is behind it. The greeting and the note
// about models kept all their room, so what stands below them went out of the screen. In a low window on the PC, too.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const [where, sizes] of [['Comedy Chat', [[384, 439, 'a phone with its keyboard open'], [411, 554, 'a taller one'], [780, 330, 'on its side'], [412, 915, 'without the keyboard']]], ['Comedy Harness', [[900, 330, 'a low window'], [1280, 800, 'a normal one']]]]) test(`${where}: the message box is always on the screen, also where there is little room`, { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const home = path.join(tmp, `low-${where.replace(' ', '-')}`); const data = path.join(home, 'data'); fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9', updateCheck: false, ghostSuggest: false, projectsSeeded: true, loadingScreen: false })); let port;
  if (where === 'Comedy Chat') { const app = await serve({ home }); closers.push(() => app.close()); port = app.port; } else {
    port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
    const p = spawn(process.execPath, ['server.js'], { cwd: ROOT, windowsHide: true, stdio: 'ignore', env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_OUTPUT_DIR: path.join(home, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(home, 'obs'), COMEDY_PLAIN_KEYS: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_SEARCH_SOURCES: 'off' } }); closers.push(() => new Promise((r) => { p.once('exit', r); p.kill(); setTimeout(r, 5000); }));
    for (const end = Date.now() + 60000; ;) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch { /* starting */ } if (Date.now() > end) throw new Error('the server didn’t start'); await new Promise((r) => { setTimeout(r, 100); }); }
  }
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, `profile-low-${port}`), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('low', 'open', { url: `http://127.0.0.1:${port}/` });
  const js = async (code) => (await askPage(engine, 'low', `(async () => { const $ = (s) => document.querySelector(s); const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f); }; ${code} })()`)).value;
  await js("await until(() => $('#open-settings')?.onclick && !$('#boot') && $('.empty .err')); return 1;");
  for (const [width, height, what] of sizes) {
    await engine.op('low', 'resize', { width, height });
    const r = JSON.parse(await js(`await until(() => innerHeight === ${height}); await new Promise((r) => setTimeout(r, 250)); const b = (s) => $(s).getBoundingClientRect(); const m = $('#messages'); m.scrollTop = 1e6; const err = b('.empty .err'); const at = err.bottom <= b('.composer').top + 1; m.scrollTop = 0; return JSON.stringify({ bottom: Math.round(innerHeight - b('.composer').bottom), send: Math.round(innerHeight - b('#send-btn').bottom), top: Math.round(b('#topbar').top), under: Math.round(b('#messages').top - b('#topbar').bottom), read: at, hero: Math.round(b('.ag-hero').top - b('#topbar').bottom), aside: Math.round((b('.ag-mark').left + b('.ag-mark').right - b('.composer').left - b('.composer').right) * 10) / 20, bar: getComputedStyle(m).scrollbarWidth });`));
    assert.ok(r.bottom >= 0 && r.send > 0 && r.top === 0 && r.under >= 0 && r.hero >= 0, `${what}: ${JSON.stringify(r)}`); assert.ok(Math.abs(r.aside) <= 0.5 && r.bar === 'none', `${what}: the greeting is in the middle, and no scrollbar pushes it aside (a hidden browser draws none): ${r.aside}, ${r.bar}`); assert.ok(r.read, `${what}: what doesn’t fit above the box can be scrolled to`);
  }
});
