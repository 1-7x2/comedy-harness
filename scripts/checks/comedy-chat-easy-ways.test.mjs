// Comedy Chat on a phone, after the user's picture of 2026-12-28: the bar for marking up a picture was wider than the screen, so the
// pen was half beyond its edge. Everything they meant with it: what stands on a narrow screen is on the screen, the app calls itself by
// its own name, the AI is told only about tools it has there, and what a PC does with keys, a mouse and folders has a phone's way
// (public/phoneways.js): files, sharing, the camera, a menu, a swipe, an answer in the background. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../android/dev.mjs';
import { sourcesOf } from '../../android/files.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { createPathMap, walk } from '../../lib/everything.js';
import { findBrowser } from '../../lib/shot.js';
import { createZipWriter } from '../../lib/ziparchive.js';
import { phoneName, phoneWord } from '../../public/phone.js';
import { readCatalog } from '../i18n/build.mjs';
import { askPage } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-easy-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });

// A pretend model: "CALL tool {…} END" in a message makes it call that tool, "SLOW" makes it write for a while
const sent = []; const model = http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; if (q.url.endsWith('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[{"id":"gpt-4o"}]}'); return; } const j = JSON.parse(b); sent.push(j);
  const last = j.messages.filter((m) => m.role === 'user').at(-1)?.content; const text = typeof last === 'string' ? last : (last || []).map((x) => x.text || '').join(' '); const call = /CALL (\w+) (\{.*\}) END/s.exec(j.messages.map((m) => (m.role === 'user' ? (typeof m.content === 'string' ? m.content : m.content.map((x) => x.text || '').join(' ')) : '')).join('\n')); const done = j.messages.some((m) => m.role === 'tool');
  r.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (o) => r.write(`data: ${JSON.stringify(o)}\n\n`); const end = () => { ev({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }); r.end('data: [DONE]\n\n'); };
  if (call && !done) { ev({ choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: call[1], arguments: call[2] } }] } }] }); ev({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }); r.end('data: [DONE]\n\n'); return; }
  for (let i = 0; i < (/SLOW/.test(text) ? 40 : 1); i++) { ev({ choices: [{ index: 0, delta: { content: 'Rice. ' } }] }); await new Promise((ok) => { setTimeout(ok, 100); }); } ev({ choices: [{ index: 0, delta: { content: 'The end.' } }] }); end();
});
const TOOLS = "const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f); }; const back = async () => { for (let i = 0; i < 6 && window.__comedyBack(); i++) await pause(120); }; const type = (v) => { const i = $('#input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }; const fresh = async () => { await back(); $('#new-chat-top').click(); await pause(150); type(''); }; const say = async (t) => { type(t); await pause(100); $('#send-btn').click(); await until(() => /The end\\./.test($$('.msg').at(-1)?.innerText || '') && !$('#send-btn').classList.contains('stop')); await pause(150); }; const seen = (e) => !!e && e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length > 0; const onScreen = (e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 0.5 && b.top >= 0 && b.bottom <= innerHeight + 0.5; };";
async function phone(name, { chats = [], settings = {} } = {}) {
  if (!model.listening) { await new Promise((r) => { model.listen(0, '127.0.0.1', r); }); closers.push(() => { model.closeAllConnections(); model.close(); }); }
  const home = path.join(tmp, name); const data = path.join(home, 'data'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); const now = Date.now();
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: `http://127.0.0.1:${model.address().port}/v1` }, extraModels: { openai: ['gpt-4o'] }, updateCheck: false, ghostSuggest: false, autoTitle: false, modelsCatalogSync: false, ...settings }));
  for (const [i, t] of chats.entries()) fs.writeFileSync(path.join(data, 'sessions', `s${i}abcdefgh.json`), JSON.stringify({ id: `s${i}abcdefgh`, title: t, created: now, updated: now - i * 1000, mode: 'chat', messages: [{ id: 'u', role: 'user', content: 'How do I cook rice?', ts: now }, { id: 'a', role: 'assistant', content: 'Slowly. **Stir** it.', ts: now, model: { provider: 'openai', name: 'gpt-4o' } }] }));
  const app = await serve({ home, env: { COMEDY_SEARCH_SOURCES: 'off' } }); closers.push(() => app.close()); const engine = createCdpBrowser({ profileRoot: path.join(tmp, `profile-${name}`), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('p', 'open', { url: `http://127.0.0.1:${app.port}/` }); await engine.op('p', 'resize', { width: 412, height: 893 });
  const js = async (code) => (await askPage(engine, 'p', `(async () => { ${TOOLS} ${code} })()`, { ms: 100000 })).value; await js("await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); return 1;");
  return { js, home, handed: () => app.phone.handed.splice(0), size: async (width, height) => { await engine.op('p', 'resize', { width, height }); await js(`await until(() => innerWidth === ${width}); await pause(150); return 1;`); } };
}

test('marking up a picture: every tool, Save and the question before leaving are on the screen, and none lies on another', { timeout: 120000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await phone('picture'); // (style.css has the narrow bar, so a narrow window on a PC has it, too)
  await p.js("const c = document.createElement('canvas'); c.width = c.height = 1080; c.getContext('2d').fillRect(0, 0, 1080, 1080); const b = await new Promise((r) => c.toBlob(r, 'image/jpeg')); const dt = new DataTransfer(); dt.items.add(new File([b], '1000073302.jpg', { type: 'image/jpeg' })); $('#photo-input').files = dt.files; $('#photo-input').dispatchEvent(new Event('change', { bubbles: true })); (await until(() => $('.attach-chip img'))).click(); await until(() => $('#img-viewer')); $('[data-do=annotate]').click(); await until(() => $('.iv-bar')); return 1;");
  for (const [w, h] of [[412, 893], [360, 740], [320, 568], [893, 412]]) {
    await p.size(w, h); const r = JSON.parse(await p.js("const all = $$('.iv-bar button'); const box = all.map((b) => b.getBoundingClientRect()); const on = []; box.forEach((a, i) => box.forEach((b, j) => { if (i < j && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) on.push(all[i].title + '/' + all[j].title); })); const bar = $('.iv-bar').getBoundingClientRect(); const pic = $('.iv-canvas').getBoundingClientRect(); return JSON.stringify({ n: all.length, off: all.filter((b) => !onScreen(b)).map((b) => b.title || b.innerText), on, clear: pic.bottom <= bar.top + 0.5 && pic.top >= 0 && pic.width > 60 });"));
    assert.deepEqual(r, { n: 10, off: [], on: [], clear: true }, `${w}×${h}`);
    assert.equal(await p.js("const bad = []; for (const m of ['shape', 'color', 'weight']) { $(`[data-menu=${m}]`).click(); await pause(60); if (!onScreen($('.iv-menu'))) bad.push(m); } $('.iv-canvas').click(); $$('.iv-menu').forEach((x) => x.remove()); return bad.join();"), '', `the menus at ${w}×${h}`);
  }
  await p.size(360, 740); assert.equal(await p.js("const c = $('.iv-canvas'); const r = c.getBoundingClientRect(); const at = (k, x) => c.dispatchEvent(new PointerEvent(k, { bubbles: true, clientX: r.left + x, clientY: r.top + x, pointerId: 1, button: 0, pointerType: 'touch' })); $('[data-tool=pen]').click(); at('pointerdown', 20); at('pointermove', 90); at('pointerup', 90); await pause(60); $('[data-do=discard]').click(); await until(() => $('.iv-ask')); return [onScreen($('.iv-ask')), ...$$('.iv-ask button').map(onScreen), $('.iv-ask').getBoundingClientRect().bottom <= $('.iv-bar').getBoundingClientRect().top + 0.5].join();"), 'true,true,true,true');
});

test('the app calls itself Comedy Chat, in every text and language, and Comedy Harness is the program on the PC', () => {
  const en = readCatalog(); const kept = [];
  for (const l of ['en', 'de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']) {
    const c = l === 'en' ? en : readCatalog(l);
    for (const [n, text] of en) { const own = phoneWord(text) ?? text; if (!/Comedy.Harness/.test(own)) continue; const said = phoneName(own, own === text ? c.get(n) : own); if (/Comedy.Harness/.test(said)) { if (l === 'en') kept.push(own); assert.ok(/\bPC\b|^The code is wrong|pair it again|code shown in/.test(own), `${l}: ${own}`); } }
  }
  for (const t of ['On your PC, open Comedy Harness and turn on Settings → Permissions → Comedy Chat on Your Phone. It shows a code.', '{0} is a command of Comedy Harness on a PC, not of this app.', 'The code is wrong or has run out. Make a new one in Comedy Harness.']) assert.ok(kept.includes(t), t);
  assert.equal(phoneName('Comedy Harness Folder', 'Comedy-Harness-Ordner'), 'Comedy-Chat-Ordner');
});

test('every window: no “Comedy Harness”, nothing off the screen, and the loading screen says “phone” from its first word', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await phone('windows', { chats: ['Rice', 'A rather long name for a chat about how to bake bread at home'] }); await p.size(360, 740);
  const look = "const bad = []; const walk = document.createTreeWalker(document.body, 4); for (let n; (n = walk.nextNode());) { const e = n.parentElement; if (e && !/^(SCRIPT|STYLE|TITLE)$/.test(e.tagName) && seen(e) && /Comedy.Harness/.test(n.data) && !/\\bPC\\b/.test(n.data) && !/Android app of/.test(n.data)) bad.push(n.data.trim().slice(0, 90)); } for (const e of $$('button, input, select, textarea, .m-item, #find-bar')) { if (!seen(e) || ($('#sidebar').contains(e) && !$('#sidebar').classList.contains('open'))) continue; const b = e.getBoundingClientRect(); if (b.left < -0.5 || b.right > innerWidth + 0.5) bad.push('off the screen: ' + (e.id || e.className || e.innerText)); } return bad.join(' / ');";
  const SET = "await back(); $('#open-settings').click(); await until(() => $('#s-lang'));";
  for (const [name, code] of [['Recent Messages', `${SET} $('#s-notices').click(); await until(() => /Recent Messages/.test($('#modal').innerText));`], ['no crash so far', `${SET} $$('#s-body button').find((x) => /Crash Log/.test(x.innerText)).click(); await until(() => /crash/.test($('#toasts').innerText));`], ['Import', "await back(); $('#open-transfer').click(); await pause(200); $$('#modal .tabs button, #modal .seg button').at(-1).click(); await pause(200);"], ['Personalization', "await back(); $('#open-personalization').click(); await until(() => $('.pz'));"],
    ['Check Providers', `${SET} $('[data-tab=models]').click(); await until(() => $$('#s-body button').some((x) => /Check Providers/.test(x.innerText))); $$('#s-body button').find((x) => /Check Providers/.test(x.innerText)).click(); await until(() => $('.pc-model'));`], ['several chats', "await back(); $$('.session-item')[1].querySelector('.s-more').click(); await until(() => $('#pop')); $$('#pop .m-item').find((x) => /Several/.test(x.innerText)).click(); await until(() => $('#cp-filter'));"],
    ['Find in This Chat', "await back(); $$('.session-item')[1].click(); await until(() => $$('.msg').length === 2); $('#chat-title').click(); await until(() => $('#pop')); $$('#pop .m-item').find((x) => /Find in/.test(x.innerText)).click(); await until(() => $('#find-bar'));"], ['an answer of its own', "await back(); await back(); type('/cost'); await pause(100); $('#send-btn').click(); await until(() => $$('.msg').length === 3); type('/joke'); await pause(100); $('#send-btn').click(); await until(() => $$('.msg').length >= 4); await pause(300);"]]) assert.equal(await p.js(`${code} await pause(150); ${look}`), '', name);
  // The loading screen is drawn before the app has read its settings. Its words are the phone's from the start (android/files.mjs), and so is the count of the PC's models
  assert.equal(sourcesOf('page').starts[0], '/phone.js'); assert.match(read('public/phone.js'), /\nif \(onPhone\(\)\) useWords\(\{ get: phoneWord, name: phoneName \}\);/); assert.equal(phoneWord('Saved on this PC'), 'Saved on this phone'); assert.equal(phoneWord('{0} on this PC'), '{0} on your PC');
});

test('the AI on a phone hears only of tools it has there, and of no place on a PC', { timeout: 90000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await phone('told', { settings: { instructions: 'I wrote Comedy Harness myself.' } }); sent.length = 0; await p.js("await fresh(); await say('What can I cook today with rice and eggs?'); return 1;"); const { messages, tools } = sent.at(-1); const [{ content }] = messages; const own = content.replace(/You are in Comedy Chat[^\n]*/, '');
  for (const gone of ['web_interact', 'read_image_text', 'MCP', 'rea_', 'REA', 'Customizations', 'You are Comedy Harness', 'run_command']) assert.ok(!own.includes(gone), gone); assert.match(content, /You are Comedy Chat, a sharp/); assert.match(content, /I wrote Comedy Harness myself\./, 'what the user wrote stays as it is');
  // The tools that make files come along when they are asked for, or once one is called by its name: they are the longest of all
  const names = tools.map((x) => x.function.name); assert.deepEqual(names.filter((n) => n.startsWith('create_')), []); const asks = async (q) => { sent.length = 0; await p.js(`await fresh(); await say(${JSON.stringify(q)}); return 1;`); return sent.at(-1).tools.map((x) => x.function.name).filter((n) => n.startsWith('create_')).join(); };
  assert.equal(await asks('Make a Word document about rice'), 'create_document'); assert.equal(await asks('Draw a red balloon'), 'create_image'); assert.equal(await asks('Buatkan presentasi PowerPoint tentang nasi'), 'create_presentation'); assert.equal(await asks('CALL create_sound {"preset":"coin"} END'), 'create_sound', 'called by its name'); for (const n of own.matchAll(/\b((?:web|find|roll|flip|search|read|create|detect|start)_[a-z_]+)\b/g)) assert.ok(names.includes(n[1]) || ['read_chat', 'read_chat_notes'].includes(n[1]), `it is told about ${n[1]}, which it doesn’t have`);
});

test('files the AI makes: a card to open, save and share, none with a folder; pictures and sounds without another program', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await phone('files'); const make = async (tool, args) => { sent.length = 0; await p.js(`await fresh(); await say(${JSON.stringify(`CALL ${tool} ${JSON.stringify(args)} END`)}); return 1;`); const tm = sent.at(-1).messages.filter((m) => m.role === 'tool').at(-1); return { said: typeof tm?.content === 'string' ? tm.content : JSON.stringify(tm?.content), picture: JSON.stringify(sent.at(-1).messages.at(-1)).includes('image_url') }; };
  assert.match((await make('create_document', { document: { title: 'Risotto', content: '## Rice\nUse Arborio.' } })).said, /Word document saved/); p.handed();
  assert.equal(await p.js("const b = $$('[data-phone-file]').map((x) => x.innerText.trim()).join(); const folder = [...$$('.made-path')].some(seen) || /Show in Folder/.test($('#messages').innerText); for (const h of ['open', 'share', 'save']) { $(`[data-phone-file=${h}]`).click(); await pause(500); } return [b, folder, /Saved Risotto/.test($('#toasts').innerText)].join('|');"), 'Open,Save As…,Share…|false|true');
  assert.deepEqual(p.handed().filter((x) => ['open', 'share'].includes(x.how)).map((x) => [x.how, x.name, x.size > 2000]), [['open', 'Risotto.docx', true], ['share', 'Risotto.docx', true]]); assert.ok(fs.readdirSync(path.join(p.home, 'saved')).includes('Risotto.docx'));
  assert.match((await make('create_spreadsheet', { workbook: { title: 'Budget', sheets: [{ name: 'A', columns: [{ name: 'Item' }], rows: [['Rice']] }] } })).said, /Excel workbook saved/); assert.match((await make('create_presentation', { deck: { title: 'Rice', slides: [{ layout: 'title', title: 'Rice' }, { layout: 'closing', title: 'Bye' }] } })).said, /Presentation saved/);
  const svg = await make('create_image', { svg: '<svg viewBox="0 0 200 100"><rect width="200" height="100" fill="#222"/><text x="100" y="60" fill="#fff" text-anchor="middle">Rice</text></svg>', name: 'rice', format: 'svg' }); assert.match(svg.said, /Saved .*rice\.svg/); assert.ok(svg.picture, 'the model sees what it drew');
  assert.match((await make('create_image', { html: '<h1>Sale</h1><p>today &amp; tomorrow<br>only', css: 'body{background:#ed2553;color:#fff}', width: 400, height: 300, name: 'sale' })).said, /Saved .*sale\.png \(400×300/); assert.match((await make('create_image', { svg: '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="red"><circle r="3"></svg>', name: 'bad' })).said, /not well-formed/);
  const spoken = await make('create_sound', { say: 'Dinner is ready' }); assert.match(spoken.said, /Saved .*\.wav/); assert.match(spoken.said, /en-pretend/, 'the phone’s own voice (Speaker.java)');
  assert.match(await p.js("await back(); $('#export-all').click(); await until(() => $$('.ev-part').length); return $('#modal').innerText;"), /Files\s+What the AI made for you · \d+ files/, 'and they are in Export All'); assert.doesNotMatch(read('public/phone.js').match(/NEEDS_PC = new Set\(\[([\s\S]*?)\]\)/)[1], /inspect_frame|scrub_clip|diff_frames|create_image/); assert.doesNotMatch(read('public/phone.js').match(/PC_SETTINGS = \[(.*?)\]/)[1], /s-vframes|s-notify/, 'videos frame by frame can be turned off there, too');
});

test('Save As and Share under an answer: Word, PDF in Android’s print window, and the text in another app', { timeout: 90000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await phone('saveas', { chats: ['Rice'] }); await p.js("$$('.session-item')[0].click(); await until(() => $$('.msg').length === 2); await pause(300); return 1;"); p.handed();
  await p.js("for (const k of ['docx', 'pdf']) { $('.msg.assistant [data-act=saveas]').click(); (await until(() => $(`[data-k=${k}]`))).click(); await pause(1200); } $('.msg.assistant [data-act=share]').click(); await pause(300); return 1;"); const h = p.handed();
  assert.ok(fs.readdirSync(path.join(p.home, 'saved')).some((f) => f.endsWith('.docx')), 'Word'); assert.match(h.find((x) => x.how === 'print')?.html || '', /<strong>Stir<\/strong>/); assert.match(h.find((x) => x.how === 'text')?.text || '', /Slowly/);
});

test('the easy ways: the menu of a chat, a way out of editing, sending while it writes, a swipe, and no panel of the PC’s', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await phone('ways', { chats: ['Rice', 'Bread'] });
  assert.match(await p.js("$$('.session-item')[0].click(); await until(() => $$('.msg').length === 2); await pause(200); $('#chat-title').click(); await until(() => $('#pop')); return $('#pop').innerText.replace(/\\n+/g, '|');"), /^Find in This Chat\|Share…\|Rename…\|/); assert.match(await p.js("await back(); $('#open-sidebar').click(); await pause(200); $('.s-more').click(); await until(() => $('#pop')); return $('#pop').innerText.replace(/\\n+/g, '|');"), /^Open\|Rename…\|/);
  // Editing: a line says so; its × and Android's Back end it, and what you had typed is back
  assert.equal(await p.js("await back(); await back(); type('my draft'); await pause(200); $('.msg.user [data-act=edit]').click(); await until(() => seen($('#editing-line'))); const a = $('#input').value; $('#editing-line button').click(); await pause(150); const b = $('#input').value; $('.msg.user [data-act=edit]').click(); await pause(150); const c = window.__comedyBack(); await pause(150); return [a, b, c, $('#input').value, seen($('#editing-line'))].join('|');"), 'How do I cook rice?|my draft|true|my draft|false');
  // What the mouse brings up on a PC is there by itself: a finger can't be over something, and tapped the buttons without seeing them
  assert.equal(await p.js("return $$('.msg .meta').map((x) => getComputedStyle(x).opacity).join();"), '1,1'); assert.match(read('public/phone.css'), /html\.phone \.code-wrap\.plain \.copy-code \{ opacity: 1; \}/);
  // While it writes: the round button is Stop, and the arrow as soon as something is typed; that is sent, not lost
  assert.equal(await p.js("await fresh(); type('SLOW please'); await pause(100); $('#send-btn').click(); await until(() => $('#send-btn').classList.contains('stop')); type('and with eggs'); await pause(100); const arrow = !$('#send-btn').classList.contains('stop'); $('#send-btn').click(); await pause(400); const box = $('#input').value; const again = $('#send-btn').classList.contains('stop'); await until(() => $$('.msg.user').some((m) => m.innerText.includes('and with eggs')) || /and with eggs/.test($('#composer-wrap').innerText)); return [arrow, box, again].join('|');"), 'true||true');
  // The menu of "/" doesn't lie on what is typed, and fits above the box, also with the keyboard open
  await p.js("await until(() => !$('#send-btn').classList.contains('stop')); await fresh(); return 1;"); for (const [w, h] of [[412, 893], [384, 439]]) { await p.size(w, h); assert.equal(await p.js("type('/'); await until(() => $$('#slash-menu .m-item').length && seen($('#slash-menu'))); await pause(150); const m = $('#slash-menu').getBoundingClientRect(); const r = [m.bottom <= $('.composer').getBoundingClientRect().top + 0.5, m.top >= 0].join(); type(''); return r;"), 'true,true', `${w}×${h}`); } await p.size(412, 893);
  // A finger to the right opens the sidebar, to the left closes it; not in a box that scrolls sideways
  assert.equal(await p.js("const go = async (el, x1, x2) => { const at = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 }); el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [at(x1)], changedTouches: [at(x1)] })); el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [at(x2)] })); await pause(120); return $('#sidebar').classList.contains('open'); }; const m = $('#messages'); const wide = document.createElement('div'); wide.style.cssText = 'overflow-x:auto;width:200px'; wide.innerHTML = '<div style=\"width:900px;height:20px\"></div>'; m.append(wide); const r = [await go(wide, 100, 260), await go(m, 10, 200), await go(m, 100, 260), await go($('#sidebar'), 260, 90)].join(); wide.remove(); return r;"), 'false,false,true,false');
  // A link in a message: read, but the PC's side panel (Terms, Files, Browser…) stays away
  assert.equal(await p.js("await fresh(); await say('Look at http://127.0.0.1:9/x please'); await pause(300); return seen($('#side-panel'));"), false);
});

test('from other apps and into the background: Share brings text and files, an answer goes on, and a notification says it is done', { timeout: 120000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await phone('apps', { chats: ['Rice'] }); fs.mkdirSync(path.join(p.home, 'tmp', 'share', 'in-1'), { recursive: true }); fs.writeFileSync(path.join(p.home, 'tmp', 'share', 'in-1', '0-list.txt'), 'Milk, eggs, rice');
  assert.equal(await p.js("$$('.session-item')[0].click(); await until(() => $$('.msg').length === 2); await window.__comedyShared('What is missing?', [{ path: '/phone/tmp/share/in-1/0-list.txt', name: 'list.txt', type: 'text/plain' }]); await until(() => $('.attach-chip')); return [$('#input').value, $$('.msg').length, $('.attach-chip').innerText.includes('list.txt')].join('|');"), 'What is missing?|0|true'); assert.ok(!fs.existsSync(path.join(p.home, 'tmp', 'share', 'in-1', '0-list.txt')), 'the copy is gone once it is read');
  sent.length = 0; p.handed(); await p.js("await pause(300); $('#send-btn').click(); await until(() => /The end\\./.test($$('.msg').at(-1)?.innerText || '') && !$('#send-btn').classList.contains('stop')); await pause(300); return 1;"); assert.match(JSON.stringify(sent.at(-1).messages), /Milk, eggs, rice/);
  const h = p.handed(); const work = h.filter((x) => x.how === 'work'); assert.deepEqual([work[0].on, work.at(-1).on], [true, false]); assert.ok(work[0].text && work[0].chat); const note = h.find((x) => x.how === 'notify'); assert.match(note.title, /^Done in /); assert.match(note.text, /The end/);
  assert.equal(await p.js("let hit = 0; $('#camera-input').click = () => { hit++; }; $('#camera-btn').click(); return [hit, $('#camera-input').accept, $('#camera-input').getAttribute('capture')].join('|');"), '1|image/*|environment');
  // Android's side: only the app's own two folders are handed out, only to an app that was given the address, and nothing is started from outside
  const java = (f) => read(`android/java/comedy/harness/chat/${f}.java`); const xml = read('android/AndroidManifest.xml'); assert.match(xml, /android:name="\.Files"[^>]*android:exported="false"[^>]*android:grantUriPermissions="true"/); assert.match(xml, /android:name="\.Work" android:exported="false" android:foregroundServiceType="dataSync"/); assert.match(java('Files'), /if \(p\.startsWith\(base\)\)/); assert.match(java('Files'), /if \(f\.getPath\(\)\.startsWith\(base\)\) return f;/);
  assert.match(java('MainActivity'), /onPause\(\) \{[^}]*Work\.start/); assert.match(java('MainActivity'), /onResume\(\) \{\n\s+super\.onResume\(\);[^\n]*Work\.stop\(this\)/); assert.match(java('MainActivity'), /if \(q\.isForMainFrame\(\)\) return null;/, 'the page to print is not looked for among the app’s files');
});

test('every import that is written out leads to a file (Save As → Word asked for lib/routes/lib/office/docx.js)', () => {
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (['vendor', 'node_modules', 'checks'].includes(e.name) ? [] : e.isDirectory() ? walk(`${d}/${e.name}`) : /\.m?js$/.test(e.name) ? [`${d}/${e.name}`] : [])); const bad = []; let n = 0;
  for (const f of ['server.js', 'cli.js', ...['lib', 'public', 'electron', 'scripts'].flatMap(walk)]) { const t = read(f); for (const m of t.matchAll(/(?<![\w.])import\(\s*(['"])((?:\.{1,2})?\/[^'"\n]+)\1\s*\)/g)) { n++; if (!fs.existsSync(m[2].startsWith('/') ? path.join(ROOT, 'public', m[2]) : path.resolve(ROOT, path.dirname(f), m[2]))) bad.push(`${f}: ${m[2]}`); } }
  assert.ok(n > 40, `${n}`); assert.deepEqual(bad, []);
});

test('Import All with a file from a PC: what its chats show can be opened, saved and shared on the phone', { timeout: 200000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  // Made by the real tools, then put where a PC with Windows has it, beside files no chat shows
  const a = await phone('made-there'); await a.js(`await fresh(); await say(${JSON.stringify(`CALL create_document ${JSON.stringify({ document: { title: 'Risotto', content: '## Rice' } })} END`)}); await fresh(); await say(${JSON.stringify(`CALL create_image ${JSON.stringify({ svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#ed2553"/></svg>', name: 'rice', format: 'png' })} END`)}); await pause(1500); return 1;`);
  const files = path.join(a.home, 'files'); const from = { platform: 'win32', home: 'C:\\Users\\Ada', files: 'C:\\Users\\Ada\\Documents\\Comedy Harness', data: 'C:\\Users\\Ada\\data' }; const map = createPathMap({ platform: 'android', home: '/phone', files: '/phone/files', data: '/phone/data' }, from);
  const old = (s) => s.replace(/([\\/]+)Images(?=[\\/])/g, (_, x) => `${x}media${x}images`); // (where a picture was before 1.0.66)
  const zip = path.join(tmp, 'from-pc.zip'); const z = createZipWriter(fs.createWriteStream(zip)); for (const x of await walk(files)) await z.add({ name: old(`files/${x.rel}`), file: x.full }); await z.add({ name: 'files/shop/index.html', data: '<p>a project of the PC</p>' });
  for (const x of await walk(path.join(a.home, 'data', 'sessions'))) await z.add({ name: `chats/sessions/${x.rel}`, data: old(JSON.stringify(map.deep(JSON.parse(fs.readFileSync(x.full, 'utf8'))))) }); await z.add({ name: 'chats/media-files.json', data: old(JSON.stringify(JSON.parse(fs.readFileSync(path.join(a.home, 'data', 'media-files.json'), 'utf8')).map(map.path))) }); assert.ok(fs.existsSync(path.join(files, 'Images', 'rice.png')), 'a picture goes into Images, not into a folder of its own');
  await z.add({ name: 'comedy-harness.json', data: JSON.stringify({ format: 'comedy-harness-everything', version: 1, app: 'Comedy Harness 1.0.65', exportedAt: new Date().toISOString(), from }) }); await z.end();
  const b = await phone('taken-here'); fs.rmSync(path.join(b.home, 'data', 'workfolders.json'), { force: true }); /* (just installed: its folder isn't tidied yet) */ assert.match(await b.js(`$('#import-all').click(); const i = await until(() => $('#modal input[type=file]')); const buf = Uint8Array.from(atob('${fs.readFileSync(zip).toString('base64')}'), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([buf], 'all.zip', { type: 'application/zip' })); i.files = dt.files; i.dispatchEvent(new Event('change')); await until(() => $$('.ev-part').length); return $('#modal').innerText;`), /Files\s+What the AI made for you · 2 files/);
  await b.js("$('#modal [data-x=go]').click(); await until(() => $('#modal [data-x=again]')); await fetch('/api/workfolders/ensure', { method: 'POST', headers: { 'content-type': 'application/json', 'x-comedy': '1' }, body: '{}' }); return 1;"); assert.ok(!fs.existsSync(path.join(b.home, 'files', 'shop')), 'the PC’s other files stay there'); b.js("$('#modal [data-x=again]').click(); return 1;").catch(() => {}); await new Promise((r) => { setTimeout(r, 1500); });
  await b.js("await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot') && $$('.session-item').length >= 2); return 1;"); b.handed();
  const seen2 = await b.js("const out = {}; for (const el of $$('.session-item').map((x) => x.dataset.id)) { $(`.session-item[data-id=${CSS.escape(el)}]`).click(); await until(() => $$('.msg').length >= 2); await pause(800); const open = $('[data-phone-file=open]'); if (open) { open.click(); await pause(600); out.doc = $('#toasts').innerText; } const img = $('#messages img'); if (img) { await until(() => img.naturalWidth); out.picture = img.naturalWidth; } } return out;");
  assert.ok(seen2.picture > 100, JSON.stringify(seen2)); assert.deepEqual(b.handed().filter((x) => x.how === 'open').map((x) => [x.name, x.size > 2000]), [['Risotto.docx', true]], JSON.stringify(seen2));
});

// Android's Back with a word highlighted left the app; the highlight and Android's bar at it were still there when it came back (2027-01-01).
test('Back with text highlighted takes the highlight away, and only the next one leaves', { timeout: 90000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const p = await phone('marked', { chats: ['Rice'] }); assert.equal(await p.js("$('.session-item').click(); await until(() => $$('.msg').length === 2); await back(); getSelection().selectAllChildren($('.msg.assistant .md')); const marked = String(getSelection()).trim(); const first = window.__comedyBack(); return [marked, first, String(getSelection()), window.__comedyBack()].join('|');"), 'Slowly. Stir it.|true||false');
});
