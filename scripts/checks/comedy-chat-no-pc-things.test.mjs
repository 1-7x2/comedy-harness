// Comedy Chat shows nothing that only a PC has: no key names, no folders or editors in its menus, no "this PC" where the phone is
// meant (public/phone.js). Highlighting text is Android's own thing there, with "Ask About This" in its bar, and the + offers
// Android's photo picker and its file window (MainActivity.java). What the user found on 2026-12-27. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { phoneWord } from '../../public/phone.js';
import { askPage } from './fixtures/page-ready.mjs';

const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-no-pc-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
// What a phone doesn't have. (A picture or a chat saved as a file is fine, and so is "your PC", which it can connect to.)
const PC_THINGS = /\b(?:Ctrl|Shift|Alt)\+|\((?:Enter|Esc)\)|\bpress(?:es)? (?:Enter|Esc)|\b[Cc]lick|\b[Rr]ight-click|\bdrag it\b|\bfolders?\b|\b[Tt]his PC\b|\b[Pp]rojects?\b|\bterminal\b|VS Code|Antigravity|\bIDEs?\b|\bObsidian\b|\bworktree|\b(?:Agent|Goal|Boost|Plan) Mode\b/;

test('every screen: no keys, no folders, no “this PC”', { timeout: 400000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const models = http.createServer((q, r) => { q.resume(); r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[]}'); }); await new Promise((r) => { models.listen(0, '127.0.0.1', r); }); closers.push(() => { models.closeAllConnections(); models.close(); });
  const home = path.join(tmp, 'phone'); const data = path.join(home, 'data'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); const now = Date.now();
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: `http://127.0.0.1:${models.address().port}/v1` }, extraModels: { openai: ['stand-in'] }, updateCheck: false, ghostSuggest: false, autoTitle: false, groupBy: 'folder', projectsSeeded: true, projects: [{ id: 'p1', name: 'Garden Shed', path: 'C:\\Work\\garden-shed' }] }));
  for (let i = 0; i < 3; i++) fs.writeFileSync(path.join(data, 'sessions', `s${i}abcdefgh.json`), JSON.stringify({ id: `s${i}abcdefgh`, title: ['Risotto', 'Bread', 'Plans from the PC'][i], ...(i === 2 ? { workspace: 'C:\\Work\\garden-shed' } : {}), created: now, updated: now - i * 1000, mode: 'chat', messages: [{ id: 'u', role: 'user', content: 'Hello', ts: now }, { id: 'a', role: 'assistant', content: 'A risotto needs time and [a recipe](https://example.com/r).', ts: now, model: { provider: 'openai', name: 'stand-in' } }] }));
  const app = await serve({ home }); closers.push(() => app.close()); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('s', 'open', { url: `http://127.0.0.1:${app.port}/` }); await engine.op('s', 'resize', { width: 412, height: 915 });
  const js = async (code) => (await askPage(engine, 's', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 85000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f); };
    const back = async () => { for (let i = 0; i < 6 && window.__comedyBack(); i++) await pause(120); }; const type = (v) => { const i = $('#input'); i.focus(); i.value = v; i.setSelectionRange(v.length, v.length); i.dispatchEvent(new Event('input', { bubbles: true })); }; const hold = async (e) => { const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 90, clientY: 300 }); e.dispatchEvent(ev); await pause(250); const r = [ev.defaultPrevented, ...$$('#pop .m-item').map((x) => x.innerText.trim())].join('|'); return r; };
    // everything there is to read, also in tips, labels and hints
    const pc = () => { const bad = new Set(); const look = (s) => { if (s && ${PC_THINGS}.test(s)) bad.add(s.replace(/\\s+/g, ' ').trim().slice(0, 120)); }; const walk = document.createTreeWalker(document.body, 4); for (let n; (n = walk.nextNode());) { const e = n.parentElement; if (e && !/^(SCRIPT|STYLE|TITLE)$/.test(e.tagName) && e.checkVisibility({ visibilityProperty: true })) look(n.data); } for (const e of $$('[title], [aria-label], [placeholder]')) if (e.checkVisibility({ visibilityProperty: true })) { look(e.title); look(e.getAttribute('aria-label')); look(e.placeholder); } return [...bad].join(' / '); }; ${code} })()`, { ms: 100000 })).value;
  const clean = async (what, code) => assert.equal(await js(`${code} return pc();`), '', what);
  await clean('start', "await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); await until(() => $$('.session-item').length >= 2);");
  await clean('sidebar', "$('#open-sidebar').click(); await pause(400);");
  assert.equal(await js("return [...$$('.session-item .s-title').map((x) => x.innerText.trim()), $$('#session-list .group-label').length, /garden/i.test($('#sidebar').innerText), $('#group-btn').checkVisibility()].join('|');"), 'Risotto|Bread|Plans from the PC|1|false|false', 'every chat is in the list, by date, also one from a project on the PC');
  // Slash Skills, below Memory: every command, and Use puts one into the message box, with the sidebar out of the way
  assert.equal(await js("return $$('.side-nav button').filter((x) => x.checkVisibility()).map((x) => x.innerText.trim().replace(/\\s*\\d+$/, '')).join('|');"), 'Personalization|Memory|Tools|Slash Skills'); await clean('Slash Skills', "$('#open-skills-nav').click(); await until(() => $('#sk-find')); await pause(300);");
  assert.equal(await js("const all = $$('#modal [data-sk]').map((x) => x.dataset.sk); const use = $('#modal [data-use-cmd=\"/chess\"]'); use.click(); await pause(200); const r = [all.includes('/roll'), all.includes('/terminal'), $('#input').value, $('#sidebar').classList.contains('open'), $('#modal')?.checkVisibility() || false].join('|'); $('#input').value = ''; $('#open-sidebar').click(); await pause(300); return r;"), 'true|false|/chess |false|false');
  // Tools, above Slash Skills: with their number, the same as in the window, which leaves out what only a PC has; the keyboard stays away
  const tools = await js("$('#sidebar').classList.add('open'); const n = await until(() => $('#open-tools-nav .nav-n').textContent); $('#open-tools-nav').click(); await until(() => $('#modal').dataset.page === 'tools' && $('#tv-list')?.children.length); await pause(300); return { n, all: $('#modal h2').textContent, names: $$('#tv-list code').map((x) => x.textContent), typing: document.activeElement.id === 'tv-q' };");
  assert.equal(tools.all, `Tools (${tools.n})`); assert.ok(tools.names.includes('web_search') && tools.names.includes('create_document'), tools.names.join()); assert.deepEqual(tools.names.filter((x) => /^(run_command|web_interact|computer|git|read_file|screen_capture|create_video)/.test(x)), []); assert.equal(tools.typing, false); await clean('Tools', '');
  await clean('/tools', "await back(); $('#sidebar').classList.remove('open'); type('/tools web'); await pause(150); $('#send-btn').click(); await until(() => $('#modal').dataset.page === 'tools' && $('#tv-q')?.value === 'web');"); await js("await back(); $('#open-sidebar').click(); await pause(300); return 1;");
  // The + : photos and files, nothing else; each has its own field, and what is picked is attached
  assert.equal(await js("await back(); $('#sidebar').classList.remove('open'); window.clicked = []; for (const id of ['file-input', 'photo-input']) $('#' + id).click = () => clicked.push(id); $('#attach-btn').click(); await pause(200); const seen = $$('#attach-menu .m-item').filter((x) => x.checkVisibility()).map((x) => x.innerText.trim()); $('#attach-menu [data-attach=photos]').click(); $('#attach-btn').click(); $('#attach-menu [data-attach=files]').click(); return [...seen, ...clicked, $('#photo-input').accept, $('#photo-input').multiple, $('#file-input').accept].join('|');"), 'Photos and Videos|Files|photo-input|file-input|image/*,video/*|true|');
  assert.equal(await js("const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([png], 'dot.png', { type: 'image/png' })); $('#photo-input').files = dt.files; $('#photo-input').dispatchEvent(new Event('change', { bubbles: true })); const c = await until(() => $('.attach-chip')); return c.innerText.includes('dot.png');"), true);
  // Holding a finger: on text nothing of the app's own (Android's bar comes up); a chat, its name and a link have a menu that fits
  assert.equal(await js("$$('.session-item')[0].click(); await until(() => $$('.msg').length === 2); await pause(300); return hold($('.msg.assistant .md p'));"), 'false'); assert.equal(await js("return hold($('#input'));"), 'false', 'and Android’s own Paste in a field');
  assert.equal(await js("return hold($('#chat-title'));"), 'true|Rename…|Export This Chat|Export Chat as Markdown|Fork Chat'); assert.match(await js("await back(); return hold($('.msg.assistant .md a'));"), /^true\|Open Link\|Copy Link Address/); await clean('the menu of a link', '');
  assert.match(await js("await back(); return hold($$('.session-item')[0]);"), /^true\|Open\|Rename…\|/); await clean('the menu of a chat', '');
  // "Ask About This" for Android's bar: what it is called, nothing when nothing is highlighted, and what it does
  assert.equal(await js("await back(); getSelection().removeAllRanges(); const a = window.__comedyQuote(); const r = document.createRange(); r.selectNodeContents($('.msg.assistant .md p').firstChild); getSelection().addRange(r); await pause(250); const own = $$('.sel-quote').length; const b = window.__comedyQuote(); window.__comedyQuote(true); await pause(150); return [a, b, own, $('#quotes').innerText.trim()].join('|');"), '|Ask About This|0|A risotto needs time and');
  await clean('models', "$('#quotes').innerHTML = ''; $('#model-btn').click(); await until(() => $('#model-menu .m-item')); await pause(200);");
  for (const tab of ['general', 'models', 'about']) await clean(`Settings, ${tab}`, `await back(); $('#open-settings').click(); await until(() => $('[data-tab=${tab}]')); $('[data-tab=${tab}]').click(); await pause(350);`);
  await clean('the search in Settings', "const q = $('#s-find'); for (const v of ['a', 'e', 'notif']) { q.value = v; q.dispatchEvent(new Event('input', { bubbles: true })); await pause(80); }");
  for (const [name, id] of [['Personalization', 'open-personalization'], ['Memory', 'open-memory'], ['Import / Export', 'open-transfer'], ['Import All', 'import-all'], ['Export All', 'export-all']]) await clean(name, `await back(); $('#${id}').click(); await until(() => $('#modal')?.checkVisibility()); await pause(450);`);
  await clean('the / menu', "await back(); type('/'); await until(() => $$('#slash-menu .m-item').length); await pause(150);"); await clean('the @ menu', "type('@'); await pause(700);");
  assert.match(await js("type('/terminal'); await pause(150); $('#send-btn').click(); return until(() => /is a command of/.test($('#slash-menu').innerText) && $('#slash-menu').innerText);"), /^\/terminal is a command of Comedy Harness on a PC, not of this app\./); await clean('/insights and /help', "await back(); type('/insights'); await pause(120); $('#send-btn').click(); await until(() => $$('.msg').length === 3); type('/help'); await pause(120); $('#send-btn').click(); await until(() => $$('.msg').length === 4);");
  await clean('/recap and /handoff', "type('/handoff'); await pause(120); $('#send-btn').click(); await until(() => $('#ho-goal')); await pause(200); const a = pc(); if (a) return a; await back(); type('/recap'); await pause(120); $('#send-btn').click(); await pause(600);");
  await clean('chess', "await back(); type('/chess'); await pause(120); $('#send-btn').click(); await until(() => $('.cb-board')); await pause(200);");
  // A note for Obsidian is the model's to answer there: no search for a vault
  await js("await back(); $('#new-chat-top').click(); await pause(300); type('Make an Obsidian note about tomatoes'); await pause(120); $('#send-btn').click(); await until(() => $$('.msg').length > 1); await pause(700); return 1;"); assert.doesNotMatch(await js("return $$('.msg:not(.user)').map((x) => x.innerText).join(' ');"), /vault|isn’t installed/);
});

test('a text without its key names, in the app’s own words', () => {
  const texts = new Set(read('scripts/i18n/en.txt').split('\n').map((l) => l.slice(l.indexOf('\t') + 1)));
  assert.equal(phoneWord('Search Chats (Ctrl+K)'), 'Search Chats'); assert.equal(phoneWord('Send (Enter)'), 'Send'); assert.equal(phoneWord('Close (Esc)'), 'Close'); assert.equal(phoneWord('Rice (Arborio)'), undefined); assert.equal(phoneWord('Deleted chats wait here for 30 days, on this PC. Then they are gone for good.'), 'Deleted chats wait here for 30 days, on this phone. Then they are gone for good.');
  // Each of the page's own tips is there without its keys, too, so it is translated
  for (const [, tip] of read('public/index.html').matchAll(/title="([^"]*\((?:Ctrl\+[^)]*|Enter|Esc)\))"/g)) assert.ok(texts.has(phoneWord(tip)), tip);
});

test('Android’s side: the photo picker for photos, the file window for files, one bar for highlighted text', () => {
  const java = read('android/java/comedy/harness/chat/MainActivity.java'); assert.match(java, /MediaStore\.ACTION_PICK_IMAGES/); assert.match(java, /if \(!k\.startsWith\("image\/"\) && !k\.startsWith\("video\/"\)\) return null;/, 'any other field keeps the file window'); assert.match(java, /web = new Words\(this\);/); assert.match(java, /menu\.add\(Menu\.NONE, ASK, Menu\.NONE, ask\)/); assert.match(java, /evaluateJavascript\("window\.__comedyQuote && window\.__comedyQuote\(true\)", \(v\) -> m\.finish\(\)\)/, 'first asked, then closed: closing takes the highlighted text away');
});
