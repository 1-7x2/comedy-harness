// The Memory window, the project panel's Tools row with its window, the plan's steps and the message box in a narrow
// window, in the real app: a throwaway server and a headless Edge/Chrome, clicked like a person would. The browser ones
// are skipped on a PC without a browser. The rules and the server's half of memory are in memory-kinds.test.mjs.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-memwin-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the browser may hold a file a moment longer */ } });
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

// A stand-in Ollama: "Go on" gets a new plan and then a long wait, so the page can be looked at while a step is worked on.
let letGo; let asks = 0; const looked = new Promise((r) => { letGo = r; });
async function ollama() {
  const m = { name: 'mock:7b', model: 'mock:7b', size: 4e9, digest: 'd', modified_at: new Date().toISOString(), details: { family: 'mock', parameter_size: '7B', quantization_level: 'Q4' }, capabilities: ['completion', 'tools'] };
  const server = http.createServer(async (req, res) => {
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }; let raw = ''; for await (const c of req) raw += c; const body = raw ? JSON.parse(raw) : {};
    if (req.url === '/api/version') return json({ version: '0.99.0' }); if (req.url === '/api/tags') return json({ models: [m] }); if (req.url === '/api/ps') return json({ models: [{ ...m, size_vram: 4e9 }] });
    if (req.url === '/api/show') return json({ capabilities: m.capabilities, details: m.details, model_info: { 'general.architecture': 'mock', 'mock.context_length': 65536 } });
    if (req.url !== '/api/chat') { res.writeHead(404); return res.end(); }
    const n = body.tools?.length && (body.messages || []).some((x) => x.role === 'user' && /Go on/.test(x.content)) ? ++asks : 0;
    const todos = ['completed', 'skipped', 'completed', n === 1 ? 'in_progress' : 'completed'].map((status, i) => ({ content: `Step number ${i + 1}`, status }));
    if (body.stream === false) { const first = String(body.messages?.[0]?.content || ''); // (what the memory asks: learn from the chats, tidy up)
    const kept = /^You keep a small long-term memory/.test(first) ? JSON.stringify([{ text: 'Gardener, lives in Utrecht', category: 'fact', chats: [1] }]) : body.format === 'json' && !body.tools?.length ? JSON.stringify({ merge: [{ items: [1, 3], text: 'Gardener who works night shifts' }], drop: [] }) : 'All right.'; return json({ model: 'mock:7b', message: { role: 'assistant', content: kept }, done: true }); }
    const message = { role: 'assistant', content: '', ...(n === 1 || n === 2 ? { tool_calls: [{ function: { name: 'todo_write', arguments: { todos } } }] } : { content: 'All right.' }) };
    if (n === 2) await Promise.race([looked, new Promise((r) => { setTimeout(r, 40000).unref(); })]);
    res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.end(`${JSON.stringify({ model: 'mock:7b', message, done: false })}\n${JSON.stringify({ model: 'mock:7b', message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 9, eval_count: 9 })}\n`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); closers.push(() => { letGo(); server.closeAllConnections(); server.close(); }); return `http://127.0.0.1:${server.address().port}`;
}
// One server and one browser for all of them, with a chat whose plan has a step of every kind.
let app = null;
async function start() {
  const data = path.join(tmp, 'data'); const ws = path.join(tmp, 'pantry'); const DAY = 864e5; const now = Date.now(); const port = await freePort(); const ollamaUrl = await ollama();
  for (const d of [path.join(data, 'sessions'), ws]) fs.mkdirSync(d, { recursive: true });
  const model = { provider: 'ollama', name: 'mock:7b' };
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    projectsSeeded: true, onboarded: true, newDefaultsOn: 1, memoryKinds: 1, autoMemory: false, updateCheck: false, obsidianVault: '', ollamaUrl, projects: [{ id: 'p', name: 'pantry', path: ws }], defaultWorkspace: ws, lastModel: model,
    savedInfo: [{ id: 's1', text: 'Short answers, please.', created: now - DAY }, { id: 's2', text: 'I’m a teacher.\nI teach biology.', created: now - 2 * DAY }],
    memories: [{ id: 'm1', text: 'Works night shifts', category: 'fact', source: 'auto', created: now - DAY, chats: ['plan'] }, { id: 'm2', text: 'Prefers tabs over spaces', category: 'preference', source: 'auto', created: now - DAY }],
  }));
  const todos = ['completed', 'skipped', 'in_progress', 'pending'].map((status, i) => ({ content: `Step number ${i + 1}`, status, ...(status === 'skipped' ? { reason: 'Not needed' } : {}) }));
  fs.writeFileSync(path.join(data, 'sessions', 'plan.json'), JSON.stringify({ id: 'plan', title: 'A plan with every kind of step', created: now - 5e3, updated: now, model, mode: 'agent', permission: 'auto', workspace: ws, todos,
    messages: [{ id: 'u1', role: 'user', content: 'Do four things.', ts: now - 5e3 }, { id: 'a1', role: 'assistant', content: 'Working on it.', toolCalls: [], model, ts: now - 4e3 }] }));
  fs.writeFileSync(path.join(data, 'sessions', 'garden.json'), JSON.stringify({ id: 'garden', title: 'Balcony', created: now - 9e4, updated: now - 8e4, model, mode: 'agent', permission: 'auto', messages: [{ id: 'u1', role: 'user', content: 'I live in Utrecht and I am a gardener, which tomatoes like the wind?', ts: now - 9e4 }, { id: 'a1', role: 'assistant', content: 'The small ones.', toolCalls: [], model, ts: now - 8e4 }] }));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }));
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', (c) => reject(new Error(`server exit ${c}`))); });
  const base = `http://127.0.0.1:${port}`; const api = async (p, body, method = body ? 'POST' : 'GET') => (await fetch(base + p, { method, headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
  await api('/api/memory/note', { workspace: ws, name: 'stock-file', description: 'Where the stock list is', kind: 'place', text: 'In `stock.json`.' });
  await api('/api/memory/note', { workspace: ws, name: 'no-build', description: 'No build step', kind: 'decision', text: 'On purpose. See [[stock-file]].' });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('mem', 'open', { url: `${base}/` }); await pageReady(engine, 'mem');
  const js = async (code) => { const r = await engine.op('mem', 'evaluate', { js: `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const shown = (e) => !!e && e.getClientRects().length > 0; const until = async (f, ms = 12000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error('waited too long for ' + f); await new Promise((r) => setTimeout(r, 40)); } }; const button = (t, e = document) => $$('button', e).find((b) => shown(b) && b.textContent.trim().startsWith(t)); ${code} })()` }); return r.value; };
  await js("await until(() => $$('.sess-title, .session-item, .s-title, .proj-chat').some((x) => /every kind of step/.test(x.textContent))); return true;");
  await js("$$('.sess-title, .session-item, .s-title, .proj-chat').find((x) => /every kind of step/.test(x.textContent)).click(); await until(() => /Working on it/.test(document.body.innerText)); if (!shown($('.task-list'))) $('#toggle-panel').click(); await until(() => shown($('.task-list'))); return true;");
  return { api, js, engine, base, data, ws };
}
async function open(t) {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return null; }
  app ||= start(); return app;
}
const settings = (a) => a.api('/api/settings');

test('Memory: a tab for each kind with its own switch, and what is turned off stays', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return;
  const tabs = await a.js("[...$$('button, a')].find((b) => shown(b) && b.textContent.trim() === 'Memory').click(); await until(() => $$('.mw-tabs button').length === 4 && $$('.mw-row').length); return $$('.mw-tabs button').map((b) => b.textContent.trim());");
  assert.deepEqual(tabs, ['Memory Summary (2)', 'From Chats (2)', 'Project Memory (2)', 'History']);
  assert.deepEqual(await a.js("return $$('.mw-row .mw-text').map((x) => x.textContent);"), ['Short answers, please.', 'I’m a teacher.'], 'the newest first, one line each');
  for (const [tab, key, first] of [['saved', 'memSaved', 'Short answers, please.'], ['chats', 'memChats', 'Works night shifts'], ['project', 'memProject', 'No build step']]) {
    const got = await a.js(`$('.mw-tabs [data-tab=${tab}]').click(); await until(() => $('.mw-top [data-kind=${key}]')); const box = $('.mw-top [data-kind=${key}]'); const was = box.checked; box.click(); await until(() => $('.mw-panes').classList.contains('off')); const text = $('.mw-top small').textContent; const rows = $$('.mw-row .mw-text').map((x) => x.textContent); return { was, text, rows };`);
    assert.equal(got.was, true, key); assert.match(got.text, /^Turned off/); assert.ok(got.rows.includes(first), `${tab}: ${got.rows}`); assert.equal((await settings(a))[key], false, `${key} is saved`);
    await a.js(`$('.mw-top [data-kind=${key}]').click(); await until(() => !$('.mw-panes').classList.contains('off')); return true;`); assert.notEqual((await settings(a))[key], false);
  }
});

test('Memory: add, a repeat refused in words, change, delete with Undo, and Put Back from the History', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; const saved = async () => (await settings(a)).savedInfo.map((x) => x.text);
  await a.js("$('.mw-tabs [data-tab=saved]').click(); await until(() => /^Memory Summary/.test($('.mw-tabs .on').textContent) && shown($('.mw-add'))); return true;");
  const write = (text) => a.js(`const f = await until(() => $('#mw-text')); f.value = ${JSON.stringify(text)}; f.dispatchEvent(new Event('input', { bubbles: true })); $('.mw-form [data-do=save]').click(); return true;`);
  await a.js("(button('Add', $('.mw-add')) || $('.mw-add')).click(); return true;"); await write('short answers please');
  assert.match(await a.js("return (await until(() => $('.mw-err')?.textContent));"), /in there already/); await write('Metric units.\nNever inches.');
  await a.js("await until(() => $('.mw-title')?.textContent === 'Metric units.'); return true;"); assert.deepEqual(await saved(), ['Short answers, please.', 'I’m a teacher.\nI teach biology.', 'Metric units.\nNever inches.'], 'word for word, with its line break');
  await a.js("$('.mw-right [data-do=edit]').click(); return true;"); await write('Metric units, always.'); await a.js("await until(() => $('.mw-title')?.textContent === 'Metric units, always.'); return true;");
  await a.js("$('.mw-right [data-do=delete]').click(); await until(() => $('.mw-tabs [data-tab=saved]').textContent.includes('(2)')); (await until(() => button('Undo'))).click(); await until(() => $('.mw-tabs [data-tab=saved]').textContent.includes('(3)')); return true;");
  assert.equal((await saved())[2], 'Metric units, always.', 'at the place it had');
  // a note, deleted, and back from the History
  await a.js("$('.mw-tabs [data-tab=project]').click(); await until(() => $$('.mw-row').length === 2); $$('.mw-row').find((x) => /stock list/.test(x.textContent)).click(); await until(() => /stock\\.json/.test($('.mw-box')?.textContent || '')); $('.mw-right [data-do=delete]').click(); await until(() => $$('.mw-row').length === 1); return true;");
  const back = await a.js("$('.mw-tabs [data-tab=history]').click(); await until(() => $('.mw-tabs .on').dataset.tab === 'history' && $('.mw-right [data-do=back]')); const had = [$('.mw-title').textContent, $('.mw-meta').textContent]; $('.mw-right [data-do=back]').click(); await until(() => !/Deleted/.test($('.mw-title')?.textContent || '')); return had;");
  assert.match(back[0], /Deleted/); assert.match(back[1], /Project Memory/); const note = await a.api(`/api/memory/note?workspace=${encodeURIComponent(a.ws)}&name=stock-file`); assert.equal(note.note.text, 'In `stock.json`.');
  // [[a link]] opens the other note, and a search looks through accents and capitals
  assert.equal(await a.js("$('.mw-tabs [data-tab=project]').click(); await until(() => $$('.mw-row').length === 2); $$('.mw-row').find((x) => /No build/.test(x.textContent)).click(); (await until(() => $('.mw-box [data-note]'))).click(); return (await until(() => /stock list/.test($('.mw-title').textContent) && $('.mw-title').textContent));"), 'Where the stock list is');
});

test('Memory: its own menu imports a file, and everything it says fits', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; const file = await a.api('/api/memory/export'); assert.equal(file.format, 'comedy-harness-memory'); assert.equal(file.savedInfo.length, 3);
  const add = { ...file, savedInfo: [...file.savedInfo, { id: 'new', text: 'From a file', created: 5 }] }; const r = await a.api('/api/memory/import', { files: [{ name: 'm.json', text: JSON.stringify(add) }], workspace: a.ws }); assert.equal(r.added, 1, JSON.stringify(r)); assert.equal(r.skipped, 5);
  const menu = await a.js("$('.mw-tabs [data-tab=chats]').click(); await until(() => $('.mw-tabs .on').dataset.tab === 'chats'); button('More', $('#modal')).click(); const pop = await until(() => $('#pop')); const text = pop.innerText; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return text;");
  for (const w of ['Learn Now', 'Import…', 'Export…', 'Forget Everything…']) assert.ok(menu.includes(w), `${w} is in: ${menu}`);
  assert.deepEqual(await a.js("return $$('#modal button, #modal .mw-meta, #modal .mw-head').filter((e) => shown(e) && !e.matches('.mw-row, .mw-path') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.className + ': ' + e.textContent.trim());"), [], 'nothing is cut');
  await a.js("(button('Close', $('#modal')) || $('#modal .x, #modal [data-x=close]')).click(); return true;");
});

test('Memory: Learn Now, Tidy Up and Forget Everything, clicked in its menu', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; const texts = async () => (await settings(a)).memories.map((x) => x.text);
  const more = (name) => a.js(`button('More', $('#modal')).click(); const item = await until(() => $$('#pop .m-item').find((x) => x.textContent.includes(${JSON.stringify(name)}))); item.click(); return true;`);
  await a.js("if (!shown($('.mw-tabs'))) [...$$('button, a')].find((b) => shown(b) && b.textContent.trim() === 'Memory').click(); await until(() => $$('.mw-tabs button').length === 4); $('.mw-tabs [data-tab=chats]').click(); await until(() => $('.mw-tabs .on').dataset.tab === 'chats'); return true;");
  const before = await texts(); await more('Learn Now'); await a.js("await until(() => $$('.mw-row').some((x) => /Gardener, lives/.test(x.textContent))); return true;");
  assert.deepEqual(await texts(), [...before, 'Gardener, lives in Utrecht']);
  assert.match(await a.js("$$('.mw-row').find((x) => /Gardener, lives/.test(x.textContent)).click(); return (await until(() => $('.mw-from')?.textContent));"), /Balcony/, 'it says which chat it comes from');
  // tidying shows what it would do first, and only Apply does it
  await more('Tidy Up'); const ask = await a.js("await until(() => /Tidy memories\\?/.test(document.body.innerText)); return document.body.innerText;"); assert.match(ask, /Gardener who works night shifts/); assert.equal((await texts()).length, before.length + 1, 'nothing is changed yet');
  await a.js("$$('button').findLast((b) => shown(b) && b.textContent.trim() === 'Apply').click(); await until(() => $$('.mw-row').some((x) => /Gardener who works/.test(x.textContent))); return true;"); assert.equal((await texts()).length, before.length);
  await more('Forget Everything'); await a.js("await until(() => /Forget everything\\?/.test(document.body.innerText)); $$('button').findLast((b) => shown(b) && b.textContent.trim() === 'Forget Everything').click(); await until(() => $$('.mw-tabs button').some((x) => x.textContent.trim() === 'From Chats (0)') && !$$('.mw-row').length); return true;");
  const s = await settings(a); assert.deepEqual(s.memories, []); assert.ok(s.savedInfo.length >= 2, 'only this kind'); assert.equal((await a.api(`/api/memory?workspace=${encodeURIComponent(a.ws)}`)).project.notes.length, 2);
  await a.js("(button('Close', $('#modal')) || $('#modal .x, #modal [data-x=close]')).click(); return true;");
});

test('the plan: a check for done, a cross for skipped, both green, and every number in a circle that starts on a whole pixel', { timeout: 150000 }, async (t) => {
  const css = read('public/style.css'); assert.match(css, /\.task-ico \{[^}]*width: round\(22\.4px, var\(--dp2, 2px\)\)/); assert.doesNotMatch(css, /\.task\.skipped \.task-ico \.ic \{/);
  assert.match(read('public/app.js'), /t\.status === 'in_progress' && running \? `<span class="task-spin"/, 'the step it is on turns while it works');
  assert.ok(read('public/app.js').includes('<small class="notranslate">${mdi((now ||'), 'the step in the card is the model’s own text: never half translated');
  const a = await open(t); if (!a) return;
  const got = await a.js(`await until(() => shown($('.task-list'))); const dpr = devicePixelRatio; return $$('.task').map((li) => { const e = $('.task-ico', li).firstElementChild; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { kind: li.className, use: $('use', e)?.getAttribute('href') || '', num: e.matches('.task-num') ? e.textContent : '', color: cs.color, off: Math.abs(r.left * dpr - Math.round(r.left * dpr)), wide: Math.round(r.width * dpr), reason: $('.task-reason', li)?.textContent || '' }; });`);
  assert.deepEqual(got.map((x) => x.kind), ['task completed', 'task skipped', 'task in_progress', 'task pending']); assert.match(got[0].use, /circle-check/); assert.match(got[1].use, /circle-x/); assert.equal(got[1].color, got[0].color, 'the cross is as green as the check'); assert.equal(got[1].reason, 'Not needed');
  assert.deepEqual([got[2].num, got[3].num], ['3', '4'], 'nothing runs, so the step it stopped at shows its number'); for (const x of got) { assert.ok(x.off < 0.02, `${x.kind} starts at a part of a pixel`); assert.equal(x.wide, got[0].wide); }
});

test('the plan: the step it works on turns until it is done', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return;
  const got = await a.js("const box = $('#input'); box.focus(); box.value = 'Go on with the tasks and change the files in this project.'; box.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 200)); $('#send-btn').click(); const spin = await until(() => $('.task .task-spin'), 9000); return { text: spin.closest('.task').innerText.trim(), turns: getComputedStyle(spin).animationName, still: matchMedia('(prefers-reduced-motion: reduce)').matches, head: $('.task-sum-text b').textContent };");
  assert.deepEqual([got.text, got.head], ['Step number 3', 'Working On'], 'from the start of the turn: the step it had stopped at'); assert.equal(got.turns, got.still ? 'none' : 'spin', 'it turns, and stands still where animations are turned off (GitHub’s machines)');
  let kinds = []; for (let i = 0; i < 4 && kinds[3] !== 'task in_progress'; i++) kinds = await a.js("await until(() => /Step number 4/.test($('.task .task-spin')?.closest('.task').innerText || ''), 10000).catch(() => {}); return $$('.task').map((x) => x.className);");
  assert.deepEqual(kinds, ['task completed', 'task skipped', 'task completed', 'task in_progress'], 'then the next one');
  letGo(); await a.js("await until(() => !$('.task .task-spin'), 12000); return true;");
});

test('Tools is a row under Where This Chat Runs and a window of its own, no longer a tab of Customizations', { timeout: 150000 }, async (t) => {
  const panel = read('public/projectpanel.js'); assert.ok(panel.indexOf("row('pp-tools'") > 0); assert.match(read('public/commands.js'), /c: '\/tools'/);
  const a = await open(t); if (!a) return;
  const got = await a.js("const row = await until(() => $('#pp-tools')); const env = $$('[id^=pp-]').map((x) => x.id); row.click(); await until(() => $('#modal').dataset.page === 'tools' && $('#tv-list').children.length); const all = $('#modal h2').textContent; const q = $('#tv-q'); q.value = 'project_memory'; q.dispatchEvent(new Event('input', { bubbles: true })); await until(() => /project_memory/.test($('#tv-list').innerText)); const found = $('#tv-list').innerText; $('#modal [data-x=close]').click(); const n = (await until(() => $('#pp-tools .pp-n'))).textContent; return { env, n, all, found };");
  assert.match(got.all, /^Tools \(\d+\)$/); assert.equal(got.all, `Tools (${got.n})`, 'the row says the same number'); assert.match(got.found, /Built-In/); assert.ok(got.env.indexOf('pp-tools') > 0);
  const cust = await a.js("$$('button, a').find((b) => shown(b) && b.textContent.trim() === 'Customizations').click(); const tabs = await until(() => { const l = $$('#modal .cust-tabs button').map((b) => b.textContent.trim()); return l.length > 1 && l; }); ($('#modal [data-x=close]') || button('Close', $('#modal'))).click(); return tabs;");
  assert.ok(!cust.some((x) => /^Tools/.test(x)), `Customizations: ${cust}`);
});

test('the message box keeps its Send button inside in every width', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; const out = [];
  for (const width of [1500, 1100, 900, 760, 640, 520]) {
    await a.engine.op('mem', 'resize', { width, height: 800 }); await new Promise((r) => setTimeout(r, 350));
    out.push(await a.js(`const send = $('#send-btn'); const box = send.closest('.composer'); const s = send.getBoundingClientRect(), b = box.getBoundingClientRect(); return { width: ${width}, right: +(b.right - s.right).toFixed(1), left: +(s.left - b.left).toFixed(1) };`));
  }
  await a.engine.op('mem', 'resize', { reset: true });
  for (const x of out) assert.ok(x.right >= 0 && x.left >= 0, `sticks out: ${JSON.stringify(out)}`);
});

test('Memory: a button is still there after it was used, and what can’t be done now is gray, not gone', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; const now = Date.now();
  // A summary the AI has written into already: that is when Write It from My Chats used to be gone for good.
  await a.api('/api/settings', { savedInfo: [{ id: 'w1', text: 'Gardener in Utrecht', by: 'auto', section: 'work', created: now }], memories: [{ id: 'k1', text: 'Prefers tabs over spaces', category: 'preference', source: 'auto', created: now }] }, 'PUT');
  await a.js("($('#modal [data-do=close]') || $('#modal [data-x=close]'))?.click(); $$('button, a').find((b) => shown(b) && b.textContent.trim() === 'Memory').click(); await until(() => $$('.mw-tabs button').length === 4); $('.mw-tabs [data-tab=saved]').click(); await until(() => $$('.mw-row').length === 1); return true;");
  const there = "const b = await until(() => $$('#modal [data-do=build]').find((x) => shown(x) && !x.disabled)); const n = $$('#modal [data-do=build]').filter(shown).length;";
  for (let i = 0; i < 2; i++) assert.deepEqual(await a.js(`${there} b.click(); await until(() => !$$('#modal [data-do=build]').some((x) => x.disabled)); return [b.textContent.trim(), n];`), ['Write It from My Chats', 1], `press ${i + 1}`);
  const how = await a.js(`$('#modal [data-do=options]').click(); ${there} const r = [shown($('#modal [data-do=learn]')), n]; $$('#modal [data-do=options]').findLast(shown).click(); return r;`); assert.deepEqual(how, [true, 1], 'also in How It Learns, once');
  const menu = (tab) => a.js(`$('.mw-tabs [data-tab=${tab}]').click(); await until(() => $('.mw-tabs [data-tab=${tab}]').classList.contains('on')); await new Promise((r) => setTimeout(r, 300)); $('#mw-more').click(); const l = (await until(() => $$('#pop .m-item'))).map((x) => [(x.querySelector('.mi-title, b') || x).textContent.trim().split('\\n')[0], x.classList.contains('dis')]); $('#mw-more').click(); return l;`);
  const chats = await menu('chats'); assert.deepEqual(chats.map(([, off]) => off), [false, true, true, false, false, false], JSON.stringify(chats)); // Learn Now · Tidy Up and Consolidate Now need more than one memory · Import, Export, Forget Everything
  await a.api('/api/memory/forget', { kind: 'chats' }); await a.api('/api/memory/forget', { kind: 'saved' });
  const none = await menu('chats'); assert.equal(none.length, chats.length, 'the same rows with nothing in it'); assert.deepEqual(none.map(([, off]) => off), [false, true, true, false, true, true]);
  assert.deepEqual(await a.js(`$('.mw-tabs [data-tab=saved]').click(); await until(() => $('.mw-tabs [data-tab=saved]').classList.contains('on') && !$('.mw-row')); ${there} return [n, !!b.closest('.mw-right')];`), [1, true], 'nothing there yet: it stands in the middle, once');
});
