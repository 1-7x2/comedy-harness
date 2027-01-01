// A "hello" in Chat Mode went with the full texts of 28 tools, 9,400 tokens, more than a third of what a small model starts with; and a model
// that takes no tools answered even that with an error in the terminal (2027-01-01). Now the everyday tools are there from the start, the
// others come when a message is about them or when the model calls one by its name, and a model without tools is sent none.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { intentText } from '../../public/plugins/intents.js';
import { CHAT_MODE_WAITS, chatModeTools, chatWaits, chatWants } from '../../public/toolparity.js';
import { askPage, pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.join(import.meta.dirname, '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-small-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a moment longer */ } });

test('what waits, and which words bring it', () => {
  const all = chatModeTools({ memory: true, notes: true }); const first = all.filter((n) => !chatWaits(all).includes(n)); for (const n of ['web_search', 'web_fetch', 'search_chats', 'remember', 'calculate']) assert.ok(first.includes(n), n);
  assert.ok(first.length <= 13, first.join()); assert.deepEqual(chatWaits(all, ['create_image']).includes('create_image'), false, 'one that is loaded stays'); const pics = chatModeTools({ hasImages: true }); assert.ok(!chatWaits(pics).includes('read_image_text'), 'with a picture in the chat its helpers are there');
  const want = (t) => chatWants(t, intentText(t), all); for (const [t, n] of Object.entries({ 'make me a word document about frogs': 'create_document', 'buatkan presentasi tentang kucing': 'create_presentation', 'draw a red balloon': 'create_image', 'zeichne einen roten Ballon': 'create_image', 'take a screenshot and tell me what is on it': 'screen_capture', 'look at the screen please': 'screen_capture', 'can you see my screen?': 'screen_capture', 'what is on my screen?': 'computer', 'open notepad': 'open_application', 'copy that to my clipboard': 'write_clipboard', 'notify me when it is 5': 'push_notification', 'make a beep sound effect': 'create_sound' })) assert.ok(want(t).includes(n), `${t}: ${want(t)}`);
  for (const t of ['hello', 'why are trees green?', 'what does lowkey mean?', 'write a poem about rain']) assert.deepEqual(want(t), [], t); for (const n of CHAT_MODE_WAITS) assert.ok(typeof n === 'string' && n, 'every name is a tool');
});

// Ollama, played here: two models, and one of them refuses tools, as the real one does
async function ollama() {
  const seen = []; const model = (name, capabilities) => ({ name, model: name, size: 4e9, digest: name, modified_at: new Date().toISOString(), details: { family: 'mock', parameter_size: '4B' }, capabilities }); const list = [model('able:4b', ['completion', 'tools']), model('plain:4b', ['completion'])];
  const server = http.createServer(async (q, r) => {
    const json = (o, code = 200) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }; let raw = ''; for await (const c of q) raw += c; const b = raw ? JSON.parse(raw) : {}; const m = list.find((x) => x.name === b.model);
    if (q.url === '/api/version') return json({ version: '0.99.0' }); if (q.url === '/api/tags') return json({ models: list }); if (q.url === '/api/ps') return json({ models: [] }); if (q.url === '/api/show') return json({ capabilities: (m || list[0]).capabilities, details: list[0].details, model_info: { 'general.architecture': 'mock', 'mock.context_length': 32768 } });
    if (q.url !== '/api/chat' || !b.messages?.length) return json({ done: true }); seen.push(b); if (b.tools?.length && !m.capabilities.includes('tools')) return json({ error: `${b.model} does not support tools` }, 400);
    r.writeHead(200, { 'content-type': 'application/x-ndjson' }); r.end(`${JSON.stringify({ message: { role: 'assistant', content: 'All good here.' } })}\n${JSON.stringify({ done: true, message: { role: 'assistant', content: '' }, prompt_eval_count: 9, eval_count: 9 })}\n`);
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); }); closers.push(() => { server.closeAllConnections(); server.close(); }); const about = (text) => seen.find((x) => x.messages.some((y) => y.role === 'user' && String(y.content).includes(text))); return { url: `http://127.0.0.1:${server.address().port}`, about };
}
const settings = (url) => ({ language: 'en', ollamaUrl: url, projectsSeeded: true, onboarded: true, projects: [], updateCheck: false, modelsCatalogSync: false, localEngineScan: false, autoTitle: false, autoMemory: false, ghostSuggest: false, obsidianVault: '' });
const env = (data) => ({ ...process.env, NO_COLOR: '1', COMEDY_PORT: '0', COMEDY_DATA: data, COMEDY_SETUP_FIRST: '0', COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_NO_REVEAL: '1', COMEDY_SEARCH_SOURCES: 'off' });
const folder = (name, url) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify(settings(url))); return d; };
const toolsOf = (j) => (j?.tools || []).map((t) => t.function.name); const small = (j, what) => { assert.ok(j, what); assert.ok(toolsOf(j).includes('web_search') && !toolsOf(j).includes('create_video') && toolsOf(j).length <= 13, `${what}: ${toolsOf(j)}`); assert.match(String(j.messages[0].content), /More tools load when you call them by name: [^\n]*create_video/); assert.ok(JSON.stringify(j.tools).length < 12000, what); };

test('the terminal: a small hello, the tool a message is about, and an answer from a model without tools', { timeout: 150000 }, async () => {
  const o = await ollama(); const ask = async (text, mode, model) => { const p = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', text, '--mode', mode, '--model', `ollama:${model}`, '--dir', tmp, '--no-save'], { env: env(folder(`cli-${mode}-${model.replace(':', '')}-${text.length}`, o.url)), cwd: tmp, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); await new Promise((ok) => { p.on('close', ok); }); return out; };
  const [, , plain, plan] = await Promise.all([ask('hello', 'chat', 'able:4b'), ask('make me a word document about frogs', 'chat', 'able:4b'), ask('greet me in one word', 'chat', 'plain:4b'), ask('how would you build a birdhouse', 'plan', 'plain:4b')]);
  small(o.about('hello'), 'hello'); assert.ok(toolsOf(o.about('about frogs')).includes('create_document')); for (const out of [plain, plan]) assert.match(out, /All good here\./, out.slice(-600)); assert.deepEqual(toolsOf(o.about('greet me in one word')), []); assert.doesNotMatch(String(o.about('greet me in one word').messages[0].content), /More tools load/);
});

test('the window: the same', { timeout: 200000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const o = await ollama(); const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: env(folder('window', o.url)), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }));
  const port = await new Promise((ok, no) => { let out = ''; const late = setTimeout(() => no(new Error(`no server: ${out}`)), 60000); child.stdout.on('data', (d) => { out += d; const m = /127\.0\.0\.1:(\d+)/.exec(out); if (m) { clearTimeout(late); ok(Number(m[1])); } }); });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('w', 'open', { url: `http://127.0.0.1:${port}/` }); await pageReady(engine, 'w');
  const say = async (text, model) => (await askPage(engine, 'w', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f + ' | ' + $('#messages').innerText.slice(-300) + ' | ' + $('#composer-wrap').innerText.slice(0, 200)); };
    $('#new-chat').click(); await pause(200); $('#model-btn').click(); (await until(() => $$('#model-menu .m-item').find((x) => x.innerText.includes(${JSON.stringify(model)})))).click(); await pause(150); const box = $('#input'); box.value = '/mode chat'; box.dispatchEvent(new Event('input', { bubbles: true })); await pause(150); $('#send-btn').click(); await pause(400);
    box.value = ${JSON.stringify(text)}; box.dispatchEvent(new Event('input', { bubbles: true })); await pause(150); $('#send-btn').click(); await until(() => /All good here\.|does not support|doesn.t support/.test($('#messages').innerText) && !$('#send-btn').classList.contains('stop')); return $('#messages').innerText; })()`)).value;
  await say('hello', 'able:4b'); small(o.about('hello'), 'hello'); await say('draw a red balloon', 'able:4b'); assert.ok(toolsOf(o.about('red balloon')).includes('create_image'), toolsOf(o.about('red balloon')).join()); assert.match(await say('greet me in one word', 'plain:4b'), /All good here\./); assert.deepEqual(toolsOf(o.about('greet me in one word')), []);
});
