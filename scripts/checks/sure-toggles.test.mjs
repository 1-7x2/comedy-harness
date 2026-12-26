// The question before a toggle or a checkbox changes (public/suretoggle.js), clicked with a real mouse and real keys in the
// real page; and Settings, which no longer loads the page behind it again on every tab.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { pageFiles } from '../../lib/setup/page.js';
import { pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-sure-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

test('the question has its text in every language, and the setup window gets the file too', () => {
  const en = fs.readFileSync(path.join(ROOT, 'scripts', 'i18n', 'en.txt'), 'utf8');
  for (const t of ['toggle this on', 'toggle this off', 'check this', 'uncheck this']) assert.ok(en.includes(`Are you sure you want to ${t}?`), t);
  for (const c of ['de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']) { const lines = fs.readFileSync(path.join(ROOT, 'scripts', 'i18n', `${c}.txt`), 'utf8').split(/\r?\n/).filter((l) => /^626[2-5]\t./.test(l)); assert.equal(new Set(lines.map((l) => l.split('\t')[1])).size, 4, c); }
  assert.ok(pageFiles(path.join(ROOT, 'public')).includes('suretoggle.js'), 'the setup and the uninstaller');
  assert.match(fs.readFileSync(path.join(ROOT, 'electron', 'desktop.js'), 'utf8'), /type: 'checkbox'[^\n]*await sure\(/, 'the tick in the tray’s menu');
});

test('every toggle and checkbox asks first; Settings leaves the page behind it alone', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const home = path.join(tmp, 'home'); const data = path.join(tmp, 'data'); const port = await freePort(); const url = `http://127.0.0.1:${port}`; for (const d of [home, path.join(data, 'sessions'), path.join(tmp, 'obsidian')]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: 'http://127.0.0.1:9', language: 'en', loadingScreen: false, /* (no Ollama, as on GitHub's machines) */ projectsSeeded: true, onboarded: true, newDefaultsOn: 3, memoryKinds: 1, updateCheck: false, codeToolsAuto: false, ideAutoConnect: false, obsidianVault: '', projects: [] }));
  for (const id of ['c1', 'c2']) fs.writeFileSync(path.join(data, 'sessions', `${id}.json`), JSON.stringify({ id, title: `Hat ${id}`, created: 1000, updated: id === 'c1' ? 3000 : 2000, mode: 'agent', model: { provider: 'ollama', name: 'm' }, workspace: '', noFolder: true, messages: [{ id: 'u', role: 'user', content: 'Draw a hat', ts: 1000 }, { id: 'g', role: 'assistant', content: '', toolCalls: [{ id: 't', name: 'find_guide', args: { name: 'good-ui' } }], ts: 1200 }, { id: 'r', role: 'tool', toolCallId: 't', toolName: 'find_guide', content: 'The guide', ok: true, ts: 1300 }, { id: 'a', role: 'assistant', content: 'Here is a ||red|| hat.', ts: 1500 }] }));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_DATA_DEFAULT: '', COMEDY_LEGACY_DATA: '', COMEDY_OUTPUT_DIR: path.join(home, 'Documents'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obsidian'), COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SETUP_FIRST: '0' }, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000).unref(); }));
  await new Promise((resolve, reject) => { const late = setTimeout(() => reject(new Error('the server did not start')), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(late); resolve(); } }); child.on('exit', (c) => reject(new Error(`the server ended (${c})`))); });
  const settings = async () => (await fetch(`${url}/api/settings`, { headers: { 'x-comedy': '1' } })).json();
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('sure', 'open', { url: `${url}/` }); await pageReady(engine, 'sure');
  const js = async (code) => { const r = await engine.op('sure', 'evaluate', { js: `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('waited too long for ' + f); }; const later = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()` }); const v = r?.result ?? r?.value ?? r; return typeof v === 'string' ? v : JSON.stringify(v); };
  const click = (selector) => engine.op('sure', 'click', { selector }); const press = (key) => engine.op('sure', 'press', { key });
  const asked = () => js("await later(120); return $('dialog.sure p')?.textContent || 'nothing asked';"); const yes = () => click('.sure .btn.primary'); const no = () => click('.sure .btn:not(.primary)');
  const on = async (s) => /true/.test(await js(`return 'is ' + $(${JSON.stringify(s)}).checked;`));

  // a checkbox: No leaves it, Esc too and closes nothing else, Yes changes it, also on a click on its words
  // (first the loading screen has to be gone: a new page shows it until it knows the setting, and a real click would land on it)
  await js("const b = await until(() => $('#open-settings')?.onclick && $('#open-settings')); await until(() => !$('#boot'), 60000); b.click(); await until(() => $('#s-title')); return 'ok';");
  assert.ok(await on('#s-title')); await click('#s-title'); assert.match(await asked(), /Are you sure you want to uncheck this\?/); assert.ok(await on('#s-title'), 'nothing changed yet');
  await no(); assert.match(await asked(), /nothing asked/); assert.ok(await on('#s-title'), 'No');
  await click('label:has(#s-title) > span'); assert.match(await asked(), /uncheck this/); await press('Escape'); assert.match(await asked(), /nothing asked/); assert.ok(await on('#s-title'), 'Esc'); assert.match(await js("return 'window ' + !!$('#s-title');"), /window true/, 'Esc closed the question, not Settings');
  await click('#s-title'); await yes(); assert.match(await asked(), /nothing asked/); assert.ok(!await on('#s-title'), 'Yes');
  await click('#s-title'); assert.match(await asked(), /Are you sure you want to check this\?/); await yes(); assert.ok(await on('#s-title'));
  // its buttons are whole screen pixels wide and start on one, although it opens with a short zoom (public/center.js widthOf): else Yes is beside the middle
  const whole = 'const whole = (x) => Math.abs(x * devicePixelRatio - Math.round(x * devicePixelRatio)) < 0.05;';
  await click('#s-title'); assert.match(await js(`${whole} await later(500); return 'whole ' + $$('.sure .btn').flatMap((b) => { const r = b.getBoundingClientRect(); return [whole(r.x), whole(r.width)]; }).join();`), /whole true,true,true,true/); await no();
  assert.match(await js(`${whole} const d = document.createElement('div'); d.style.cssText = 'position:fixed;top:0;left:0;transform:scale(.98)'; d.innerHTML = ['Yes', 'Ja', 'Oui', 'Sim', 'No'].map((x) => '<button class="btn">' + x + '</button>').join(''); document.body.append(d); await until(() => $$('.btn', d).every((b) => b.dataset.ok)); await later(100); d.style.transform = 'none'; const w = $$('.btn', d).map((b) => whole(b.getBoundingClientRect().width)); d.remove(); return 'zoomed ' + w.join();`), /zoomed true,true,true,true,true/);
  // with the keyboard: Space asks, Enter is Yes
  await js("$('#s-title').focus(); return 'ok';"); await press('Space'); assert.match(await asked(), /uncheck this/); await press('Enter'); assert.match(await asked(), /nothing asked/); assert.ok(!await on('#s-title')); await click('#s-title'); await yes(); assert.ok(await on('#s-title'));
  // what a script clicks goes through (that is also how a Yes is done)
  assert.match(await js("$('#s-title').click(); const a = $('#s-title').checked; $('#s-title').click(); return 'script ' + a + ' ' + !!$('.sure');"), /script false false/);
  // drawn anew while the question was open: the box that is there now
  await click('#s-title'); await js("const l = $('#s-title').closest('label'); l.outerHTML = l.outerHTML; $('#s-title').checked = true; return 'ok';"); await yes(); assert.ok(!await on('#s-title')); await js("$('#s-title').click(); return 'ok';");

  // Settings, tab by tab: the messages behind it are the same ones, and nothing is saved that didn't change
  assert.match(await js("const seen = []; const f = window.fetch; window.fetch = (u, o) => { if (o?.method === 'PUT') seen.push(o.body); return f(u, o); }; window.seenPuts = seen; window.wasMsg = $$('#messages > *').at(-1); const tab = async (n) => { $(`#modal [data-tab=${n}]`).click(); await until(() => $(`#modal [data-tab=${n}].on`)); }; for (const n of ['permissions', 'about', 'general', 'permissions', 'general']) await tab(n); await later(200); window.goTab = tab; const saved = seen.map((x) => Object.keys(JSON.parse(x))).flat(); return `messages ${!!window.wasMsg} same ${window.wasMsg.isConnected} twice ${saved.length - new Set(saved).size}`;"), /messages true same true twice 0/);
  await click('#s-title'); await yes(); assert.match(await js("window.seenPuts.length = 0; await window.goTab('about'); await later(200); const before = window.wasMsg.isConnected; const puts = window.seenPuts.map((x) => Object.keys(JSON.parse(x)).join()).join(); $('#modal [data-x=close]').click(); await later(100); return `puts ${puts} behind ${before} after ${window.wasMsg.isConnected}`;"), /puts autoTitle behind true after false/, 'saved, and drawn anew once, when the window closes');
  assert.equal((await settings()).autoTitle, false);

  // a toggle, in a menu that closes on a click beside it: it stays open
  await js("$('#model-btn').click(); await until(() => $('#web-switch')); return 'ok';"); const was = await on('#web-switch'); await click('#web-switch'); assert.match(await asked(), was ? /toggle this off\?/ : /toggle this on\?/);
  await yes(); await js("await later(300); return 'ok';"); assert.match(await js("return 'menu ' + !$('#model-menu').classList.contains('hidden');"), /menu true/); assert.equal((await settings()).webSearch, !was);
  await js("document.body.click(); $('#model-menu').classList.add('hidden'); return 'ok';");

  // ticks that pick things out of a list, and hidden text, aren't asked about
  await js("$('#open-transfer').click(); await until(() => $('.cp-row')); $('input[name=scope][value=pick]').click(); return 'ok';"); await click('.cp-row input'); assert.match(await asked(), /nothing asked/); assert.ok(await on('.cp-row input'));
  await click('#x-redact'); assert.match(await asked(), /uncheck this/); await no(); await js("$('#modal-backdrop').click(); const h = $$('#session-list .session-item').find((x) => /Hat c1/.test(x.textContent)); h.click(); await until(() => $('.md-spoiler input')); return 'ok';"); await click('.md-spoiler'); assert.match(await asked(), /nothing asked/);

  // the skills in the side panel: no status on any of them, also not on one this chat used (good-ui): all look the same, by name
  const skills = await js("$('#toggle-panel').click(); const rows = await until(() => $$('.skill-row').length > 20 && $$('.skill-row')); const names = rows.map((x) => $('b', x).textContent); const look = (x) => [x.className, x.title, x.children.length, $('.skill-ico', x).innerHTML, getComputedStyle($('.skill-ico', x)).color, getComputedStyle(x).opacity].join('|'); return JSON.stringify({ used: names.includes('good-ui'), looks: new Set(rows.map(look)).size, parts: rows[0].children.length, sorted: names.join() === [...names].sort((a, b) => a.localeCompare(b)).join(), said: $$('.aux-section-meta').map((x) => x.textContent).join() });");
  assert.match(skills, /used.*true.*looks.*1,.*parts.*2,.*sorted.*true.*said.*\d+ available/, skills);
});
