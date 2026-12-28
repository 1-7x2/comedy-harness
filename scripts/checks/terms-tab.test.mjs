// The Terms tab with the background tasks of a chat, "Chats" in the sidebar, and what the page tells a model about commands
// that ran before: the real app with a throwaway server and a headless Edge/Chrome, clicked like a person would. Skipped on
// a PC without a browser. Keeping, stopping and reading tasks: background-tasks.test.mjs.
// Run: node --test scripts/checks/terms-tab.test.mjs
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
import { createTaskStore } from '../../lib/taskstore.js';
import { pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-termstab-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* the browser may hold a file a moment longer */ } });
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f, what, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 60)); } throw new Error(`waited too long for ${what}`); };

// Stand-ins for Ollama (a model on this PC) and OpenAI (a cloud model, which looks for the build when asked).
const bodies = [];
async function ollama() {
  const models = ['calls:7b', 'plain:7b'].map((name) => ({ name, model: name, size: 4e9, digest: name, modified_at: new Date().toISOString(), details: { family: 'mock', parameter_size: '7B', quantization_level: 'Q4' } })); const caps = (n) => ['completion', ...(/^calls/.test(n) ? ['tools'] : [])];
  const server = http.createServer(async (req, res) => {
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }; let raw = ''; for await (const c of req) raw += c; const b = raw ? JSON.parse(raw) : {};
    if (req.url === '/api/version') return json({ version: '0.99.0' }); if (req.url === '/api/tags') return json({ models: models.map((m) => ({ ...m, capabilities: caps(m.name) })) }); if (req.url === '/api/ps') return json({ models: [] });
    if (req.url === '/api/show') return json({ capabilities: caps(b.model || b.name), details: models[0].details, model_info: { 'general.architecture': 'mock', 'mock.context_length': 65536 } });
    const cloud = req.url === '/openai/chat/completions'; if (req.url !== '/api/chat' && !cloud) { res.writeHead(404); return res.end('{}'); }
    bodies.push(b); const asked = b.messages.findLast((m) => m.role === 'user'); const looked = b.messages.indexOf(asked) < b.messages.findLastIndex((m) => m.role === 'tool');
    const call = !looked && /what did the build print/i.test(asked?.content) && (b.tools || []).some((t) => t.function.name === 'read_tasks'); const message = { role: 'assistant', content: call ? '' : 'It printed the size.', ...(call ? { tool_calls: [{ function: { name: 'read_tasks', arguments: { find: 'build' } } }] } : {}) };
    if (cloud && b.stream) { const part = (delta, finish_reason = null, more = {}) => `data: ${JSON.stringify({ id: 'x', model: b.model, choices: [{ index: 0, delta, finish_reason }], ...more })}\n\n`; res.writeHead(200, { 'content-type': 'text/event-stream' }); return res.end(`${part(call ? { role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'read_tasks', arguments: '{"find":"build"}' } }] } : { role: 'assistant', content: message.content })}${part({}, call ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 9, completion_tokens: 9 } })}data: [DONE]\n\n`); }
    if (b.stream === false || cloud) return json(cloud ? { id: 'x', model: b.model, choices: [{ index: 0, message: { role: 'assistant', content: 'A title' }, finish_reason: 'stop' }], usage: { prompt_tokens: 9, completion_tokens: 9 } } : { model: b.model, message, done: true, done_reason: 'stop' });
    res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.end(`${JSON.stringify({ model: b.model, message, done: false })}\n${JSON.stringify({ model: b.model, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 9, eval_count: 9 })}\n`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); closers.push(() => { server.closeAllConnections(); server.close(); }); return `http://127.0.0.1:${server.address().port}`;
}

// One server and one browser for all of them. What ran is on the disk before the server starts, like after a restart.
let app = null;
async function start() {
  const data = path.join(tmp, 'data'); const ws = path.join(tmp, 'shop'); const now = Date.now(); const port = await freePort(); const ollamaUrl = await ollama(); for (const d of [path.join(data, 'sessions'), ws]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, onboarded: true, newDefaultsOn: 1, autoMemory: false, updateCheck: false, obsidianVault: '', ollamaUrl, apiKeys: { openai: 'sk-check' }, providerUrls: { openai: `${ollamaUrl}/openai` }, webSearch: false, projects: [{ id: 'p', name: 'shop', path: ws }], defaultWorkspace: ws, lastModel: { provider: 'ollama', name: 'calls:7b' } }));
  const store = createTaskStore({ dir: path.join(data, 'tasks') });
  const chat = async (id, title, model, mode, tasks) => {
    fs.writeFileSync(path.join(data, 'sessions', `${id}.json`), JSON.stringify({ id, title, created: now - 9e5, updated: now - 1000, model: { provider: /^gpt/.test(model) ? 'openai' : 'ollama', name: model }, mode, permission: 'auto', workspace: ws, messages: [{ id: 'u1', role: 'user', content: 'Build it.', ts: now - 9e5 }, { id: 'a1', role: 'assistant', content: `Built in ${id}.`, toolCalls: [], ts: now - 8e5 }] }));
    for (const [i, t] of tasks.entries()) await store.save({ id: `task_${id}${i}`, title: '', cwd: ws, sessionId: id, kind: 'command', status: 'done', exitCode: 0, createdAt: now - (i + 2) * 60e3, completedAt: now - (i + 2) * 60e3 + 13e3, output: '', ...t });
  };
  const build = { title: 'Build the page', command: 'npm run build', output: '\u001b[32mbundle is 412 kB\u001b[39m\n<img src=x onerror="document.title=1">\nbuilt in 9 s\n' };
  await chat('one', 'The shop page', 'gpt-5-mini', 'agent', [build, { title: 'Run every check', command: 'npm test', status: 'error', exitCode: 2, output: '2 failed' }, { command: 'node watch.mjs', status: 'killed', exitCode: null }, ...Array.from({ length: 20 }, (_, i) => ({ title: `Look at file ${i + 1}`, command: `cat ${i + 1}.txt` }))]);
  await chat('two', 'The other page', 'calls:7b', 'agent', [build]); await chat('four', 'A third page', 'plain:7b', 'chat', [build]); await chat('three', 'Old things', 'calls:7b', 'agent', [{ title: 'Something old', command: 'ls' }]); store.stop();
  fs.writeFileSync(path.join(ws, 'hold.mjs'), "import fs from 'node:fs'; fs.writeFileSync(process.argv[2] || 'pid.txt', String(process.pid)); console.log('holding on'); setInterval(() => {}, 1000);\n");
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_PLAIN_KEYS: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }));
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', (c) => reject(new Error(`server exit ${c}`))); });
  const base = `http://127.0.0.1:${port}`; const api = async (p, body, method = body ? 'POST' : 'GET') => (await fetch(base + p, { method, headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('terms', 'open', { url: `${base}/?chat=one` }); await pageReady(engine, 'terms');
  const js = async (code) => { const r = await engine.op('terms', 'evaluate', { js: `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const shown = (e) => !!e && e.getClientRects().length > 0; const until = async (f, ms = 12000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error('waited too long for ' + f); await new Promise((r) => setTimeout(r, 40)); } }; const cards = () => $$('.bt-card').filter(shown); const card = (t) => cards().find((c) => $('.bt-title', c).textContent.includes(t)); const said = (e) => e?.dataset.tip || e?.title || ''; ${code} })()` }); return r.value; };
  // (n in the address: on a busy Mac the steps after a change of the page still reach the old one, which may show the same chat)
  let visits = 0; const go = (id, what, n = ++visits) => js(`location.href = '${base}/?chat=${id}&n=${n}'; return true;`).then(() => until(() => js(`return location.search === '?chat=${id}&n=${n}' && /Built in ${id}\\./.test(document.body.innerText);`).catch(() => false), id)).then(() => pageReady(engine, 'terms')).then(() => what && js(`if (!shown($('[data-aux=tasks]'))) $('#toggle-panel').click(); (await until(() => $('[data-aux=tasks]'))).click(); await until(() => shown($('.bt'))); return true;`));
  return { api, js, go, base, data, ws };
}
async function open(t) {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return null; }
  app ||= start(); return app;
}

test('Terms: what ran in this chat before, the latest first, and what one of them printed', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; await a.go('one', 'terms');
  const got = await a.js("await until(() => cards().length); return { tabs: $$('.bt-switch button').map((b) => b.textContent.trim()), on: $('.bt-switch .on').textContent.trim(), heads: $$('.bt-h').filter(shown).map((h) => h.textContent.trim()), cards: cards().map((c) => [$('.bt-title', c).textContent, $('.bt-time', c).textContent]), more: $('.bt-more').textContent };");
  assert.deepEqual(got.tabs, ['Background Tasks', 'Terminals']); assert.equal(got.on, 'Background Tasks'); assert.deepEqual(got.heads, ['Finished · 23']); assert.deepEqual(got.cards.slice(0, 4), [['Build the page', '13s'], ['Run every check', '13s'], ['node watch.mjs', '13s'], ['Look at file 1', '13s']], 'its command when it has no title'); assert.equal(got.cards.length, 20); assert.equal(got.more, 'Show 3 More');
  const one = await a.js("$('.bt-main', card('Build the page')).click(); const out = await until(() => { const o = $('.bt-out', card('Build the page')); return shown(o) && o.textContent && o; }); return { cmd: $('.bt-cmd', card('Build the page')).textContent, text: out.innerText, html: out.innerHTML, img: !!$('img', out), title: document.title, open: $('.bt-main', card('Build the page')).getAttribute('aria-expanded'), copy: shown($('[data-bt=copy]', card('Build the page'))) };");
  assert.equal(one.cmd, '$ npm run build'); assert.equal(one.text.trim(), 'bundle is 412 kB\n<img src=x onerror="document.title=1">\nbuilt in 9 s'); assert.match(one.html, /<span style="color/, 'with its colours'); assert.equal(one.img, false, 'what a program prints is text, never part of the page'); assert.notEqual(one.title, '1'); assert.equal(one.open, 'true'); assert.equal(one.copy, true);
  // The ones that didn't end well say so, by a mark with its words and in the open card.
  assert.deepEqual(await a.js("const m = (t) => { const x = $('.bt-mark', card(t)); return shown(x) ? $('use', x).getAttribute('href') + ' ' + said(x) : ''; }; $('.bt-main', card('Run every check')).click(); const note = await until(() => $('.bt-note', card('Run every check'))?.textContent); return [m('Build the page'), m('Run every check'), m('node watch.mjs'), note];"), ['', '#i-circle-x Failed with exit code 2', '#i-square Stopped', 'Failed with exit code 2']);
  assert.equal(await a.js("$('.bt-more').click(); const all = cards().length; $('.bt-h[data-bt=fold]').click(); const none = cards().length; await new Promise((r) => setTimeout(r, 1700)); const still = cards().length; $('.bt-h[data-bt=fold]').click(); return [all, none, still, cards().length].join(' ');"), '23 0 0 23', 'Finished folds away and stays so');
  assert.equal(await a.js("$('[data-terms=terminals]').click(); await until(() => !shown($('.bt')) && /Terminal/.test($('#terms-view').innerText)); $('[data-terms=tasks]').click(); await until(() => shown($('.bt'))); return $$('.bt-card.open').length;"), 2, 'the open ones are still open after a look at the terminals');
});

test('Terms: everything in it fits the narrowest panel, in German too', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return;
  try {
    for (const [language, first] of [['de', 'Hintergrundaufgaben'], ['en', 'Background Tasks']]) {
      await a.api('/api/settings', { language }, 'PUT'); await a.go('one', 'terms'); await a.js("$('#side-panel').style.width = '310px'; await until(() => cards().length); $('.bt-main', card('Run every check')).click(); await until(() => $('.bt-note', card('Run every check'))?.textContent); await new Promise((r) => setTimeout(r, 200)); return true;");
      const r = await a.js("const wide = []; for (const e of $$('.bt-switch button, .bt-top button, .bt-h, .bt-do, .bt-note, .bt-foot button, .bt-more, .bt-time').filter(shown)) { const b = e.getBoundingClientRect(); const p = $('#side-panel').getBoundingClientRect(); if ((e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') || b.right > p.right || b.left < p.left) wide.push(e.textContent.trim()); if (e.matches('button') && b.height > 34) wide.push('two lines: ' + e.textContent.trim()); } return { wide, first: $('.bt-switch button').textContent.trim() };");
      assert.deepEqual(r, { wide: [], first }, language);
    }
  } finally { await a.api('/api/settings', { language: 'en' }, 'PUT'); }
});

test('Terms: start one, see it run, stop it, and clear the list', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; await a.go('three', 'terms'); const pidFile = path.join(a.ws, 'pid.txt');
  await a.js("await until(() => card('Something old')); $('.bt-top [data-bt=run]').click(); (await until(() => $('#prompt-val'))).value = 'node hold.mjs'; $('#modal [data-x=yes]').click(); return true;");
  const live = await a.js("const c = await until(() => { const x = card('node hold.mjs'); return x && /holding on/.test($('.bt-out', x)?.textContent || '') && x; }); return { heads: $$('.bt-h').filter(shown).map((h) => h.textContent.trim()), stop: said($('.bt-stop', c)), all: shown($('[data-bt=stop-all]')), input: shown($('[data-bt=input]', c)), time: $('.bt-time', c).textContent };");
  assert.deepEqual(live.heads, ['Running · 1', 'Finished · 1']); assert.equal(live.stop, 'Stop'); assert.equal(live.all && live.input, true); assert.match(live.time, /^\d+s$/);
  const pid = Number(await until(() => { try { return fs.readFileSync(pidFile, 'utf8'); } catch { return ''; } }, 'the program')); assert.ok(alive(pid));
  assert.deepEqual(await a.js("const was = $('.bt-time', card('node hold.mjs')).textContent; await until(() => $('.bt-time', card('node hold.mjs')).textContent !== was); $('.bt-stop', card('node hold.mjs')).click(); await until(() => $$('.bt-h').filter(shown).length === 1); return [$$('.bt-h').filter(shown)[0].textContent.trim(), $('.bt-note', card('node hold.mjs')).textContent, $('.bt-out', card('node hold.mjs')).innerText.trim()];"), ['Finished · 2', 'Stopped', 'holding on'], 'its time counts, and it moves to the finished ones');
  await until(() => !alive(pid), 'the program to end');
  const asks = await a.js("$('[data-bt=clear]').click(); const m = await until(() => $('#modal [data-x=yes]')); const text = $('#modal').innerText; m.click(); await until(() => shown($('.bt > .aux-empty'))); return [text, $('.bt > .aux-empty').innerText, cards().length];");
  assert.match(asks[0], /Clear finished tasks\?[\s\S]*can’t read it again/); assert.match(asks[1], /No background tasks/); assert.equal(asks[2], 0); assert.deepEqual((await a.api('/api/tasks?sessionId=three')).tasks, []); assert.equal((await a.api('/api/tasks?sessionId=one')).tasks.length, 23, 'the other chat keeps its own');
});

test('/tasks typed in the app opens the tab on what ran, wherever the panel was', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; await a.go('two', 'terms');
  const [menu, first, on, left] = await a.js("$('[data-terms=terminals]').click(); await until(() => !shown($('.bt'))); $('[data-aux=files]').click(); await until(() => $('[data-aux=files]').classList.contains('on')); const box = $('#input'); box.focus(); box.value = '/tasks'; box.dispatchEvent(new Event('input', { bubbles: true })); await until(() => shown($('#slash-menu'))); const menu = $('#slash-menu').innerText; $('#send-btn').click(); await until(() => shown($('.bt')) && cards().length); return [menu, $('.bt-title', cards()[0]).textContent, $('.bt-switch .on').textContent.trim(), box.value];");
  assert.match(menu, /\/tasks[\s\S]*What runs and ran in this chat, and what it printed \(Terms tab\)/); assert.equal(first, 'Build the page'); assert.equal(on, 'Background Tasks'); assert.equal(left, '');
});

const send = (text) => `const box = $('#input'); box.focus(); box.value = ${JSON.stringify(text)}; box.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 200)); $('#send-btn').click(); await until(() => /It printed the size/.test($('#messages').innerText), 40000); return $('#messages').innerText;`;
const words = (b) => b.messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');

test('a cloud model in the app reads what an earlier command printed; one on this PC gets it with the question', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; bodies.length = 0; await a.go('one'); await a.js(send('What did the build print?'));
  const calls = bodies.filter((b) => b.model === 'gpt-5-mini' && b.tools?.length); assert.ok(calls[0].tools.some((x) => x.function.name === 'read_tasks'), 'at hand from the first step'); assert.doesNotMatch(words(calls[0]), /412 kB/, 'nothing is attached: it looks itself'); assert.match(calls.at(-1).messages.filter((m) => m.role === 'tool').map((m) => m.content).join('\n'), /Build the page :: npm run build[\s\S]*built in 9 s/);
  for (const [chat, model] of [['two', 'calls:7b'], ['four', 'plain:7b']]) { bodies.length = 0; await a.go(chat); const seen = await a.js(send('What did the build print?')); assert.match(seen, /Looked through what ran before/, 'the chat says so'); assert.match(words(bodies.filter((b) => b.model === model && /What did the build print/.test(words(b)))[0]), /What ran before, looked up by Comedy Harness[\s\S]*bundle is 412 kB/, model); }
});

test('“Chats” in the sidebar opens Select Chats, and a chat deleted for good takes along what ran in it', { timeout: 150000 }, async (t) => {
  const a = await open(t); if (!a) return; await a.go('three'); const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
  assert.match(css, /\.head-pick:hover, \.head-pick:focus-visible \{ color: var\(--accent\); text-decoration: underline; \}/, 'pink and underlined, like the link that picks the built-in vision');
  // Pink already before the mouse is on it, and white under the mouse and while it is pressed: the same as that link.
  assert.match(css, /\.attach-warn \.attach-act:hover \{ color: var\(--text\); \}/); assert.match(css, /\.head-pick:hover, \.head-pick:active \{ color: var\(--text\); \}/);
  const look = await a.js("const b = $('#pick-chats'); const c = getComputedStyle(b); const probe = document.createElement('i'); probe.style.color = 'var(--accent)'; document.body.append(probe); const pink = getComputedStyle(probe).color; probe.remove(); return [c.color === pink, c.textDecorationLine, getComputedStyle(b.closest('.side-head')).color === pink];"); assert.deepEqual(look, [true, 'underline', false], 'pink at rest, the heading around it is not');
  const got = await a.js("const b = $('#pick-chats'); const c = [b.textContent, said(b), b.tagName]; b.focus(); b.click(); const h = await until(() => $('#modal h2')); const rows = $$('#modal .cp-list > *').length; $('#modal [data-x=close]').click(); return [...c, h.textContent, rows];"); assert.deepEqual(got, ['Chats', 'Select Chats', 'BUTTON', 'Select Chats', 4]);
  const { task } = await a.api('/api/tasks', { action: 'start', command: 'node hold.mjs second.txt', workspace: a.ws, sessionId: 'three' }); const folder = path.join(a.data, 'tasks', 'three'); await until(() => fs.existsSync(path.join(folder, `${task.id}.log`)), 'its file'); const pid = Number(await until(() => { try { return fs.readFileSync(path.join(a.ws, 'second.txt'), 'utf8'); } catch { return ''; } }, 'the program')); assert.ok(alive(pid));
  await a.api('/api/sessions/bulk', { ids: ['three'], action: 'delete' }); await until(() => !alive(pid), 'the program to end'); await new Promise((r) => setTimeout(r, 400)); assert.equal(fs.existsSync(folder), false); assert.equal(fs.existsSync(path.join(a.data, 'tasks', 'one')), true);
});
