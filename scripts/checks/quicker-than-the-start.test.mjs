// The app's buttons work while its models, chats and drafts are still loading (Skip on the loading screen, or a slow PC). When all
// was there, it opened its start page over whatever you had begun: a message just sent was gone from the window, a chat you had
// opened too, and what you had typed was cleared. GitHub's Mac was slow enough for it (2026-12-28).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { askPage, pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-quick-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } });
const serve = async (on) => { const s = http.createServer(on); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); closers.push(() => { s.closeAllConnections(); s.close(); }); return s.address().port; };

test('what you begin while the app is still loading stays: a message, a chat you opened, what you typed', { timeout: 200000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const model = await serve(async (q, r) => {
    for await (const c of q) void c;
    if (q.url.endsWith('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[{"id":"gpt-4o"}]}'); return; }
    r.writeHead(200, { 'content-type': 'text/event-stream' }); r.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hello.' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
  const data = path.join(tmp, 'data'); const ws = path.join(tmp, 'site'); for (const d of [path.join(data, 'sessions'), ws]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    language: 'en', projectsSeeded: true, onboarded: true, updateCheck: false, localEngineScan: false, modelsCatalogSync: false, obsidianVault: '', autoTitle: false, ghostSuggest: false, autoMemory: false, bigBrain: false,
    ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: `http://127.0.0.1:${model}/v1` }, extraModels: { openai: ['gpt-4o'] }, lastModel: { provider: 'openai', name: 'gpt-4o' }, defaultWorkspace: ws, projects: [],
  }));
  const now = Date.now(); const old = { id: 'oldchat123', title: 'An old chat', created: now, updated: now, mode: 'chat', model: { provider: 'openai', name: 'gpt-4o' }, workspace: ws, messages: [{ id: 'u', role: 'user', content: 'Long ago', ts: now }, { id: 'a', role: 'assistant', content: 'Indeed.', ts: now }] };
  fs.writeFileSync(path.join(data, 'sessions', 'oldchat123.json'), JSON.stringify(old));
  const env = { ...process.env, COMEDY_PORT: '0', COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SEARCH_SOURCES: 'off', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') };
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }));
  const port = await new Promise((resolve, reject) => { let out = ''; const late = setTimeout(() => reject(new Error(`no server: ${out}`)), 60000); child.stdout.on('data', (d) => { out += d; const m = /127\.0\.0\.1:(\d+)/.exec(out); if (m) { clearTimeout(late); resolve(Number(m[1])); } }); });

  // Between the page and the app: the list of what is installed takes its time, as on a slow PC, until this check lets it go.
  let wait = Promise.resolve(); let drafts = 0; let held = null; // (the drafts are the last thing the start asks for; held: the old chat itself is on its way for that long)
  const slow = await serve(async (q, r) => {
    if (q.url.startsWith('/api/customizations')) await wait; if (held && q.url.startsWith('/api/sessions/oldchat123')) await held; if (q.method === 'GET' && q.url === '/api/drafts') drafts++;
    const headers = { ...q.headers, host: `127.0.0.1:${port}`, ...(q.headers.origin ? { origin: `http://127.0.0.1:${port}` } : {}) };
    const on = http.request({ host: '127.0.0.1', port, path: q.url, method: q.method, headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); on.on('error', () => r.destroy()); q.pipe(on);
  });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  const inPage = `const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f + ' ' + $('#messages').innerText.slice(-300)); };
    const type = (v) => { const i = $('#input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };`;
  // Opens the app, does something before it is ready, lets it get ready, and says what is there then.
  const start = async (early, then = '', later = null) => {
    let go; wait = new Promise((r) => { go = r; }); drafts = 0; await engine.op('t', 'open', { url: `http://127.0.0.1:${slow}/?${Date.now()}` }); await pageReady(engine, 't');
    const js = async (code) => (await askPage(engine, 't', `(async () => { ${inPage} ${code} })()`)).value;
    try { await js(`$('#boot-skip')?.click(); ${early} return 1;`); } finally { go(); }
    for (const end = Date.now() + 60000; !drafts && Date.now() < end;) await new Promise((r) => { setTimeout(r, 50); }); assert.ok(drafts, 'the start went on');
    if (later) { await new Promise((r) => { setTimeout(r, 700); }); later(); }
    await js(`await pause(1200); ${then} return 1;`);
    return js("return { said: $('#messages').innerText, box: $('#input').value, mine: $$('.msg.user').length };");
  };
  const typed = await start("type('What I typed while it loaded');");
  assert.equal(typed.box, 'What I typed while it loaded', 'the text is still in the box'); assert.equal(typed.mine, 0);
  const sent = await start("$('#new-chat').click(); type('Hi there'); $('#send-btn').click(); await until(() => $$('.msg.user').length === 1);", "if ($$('.msg.user').length) await until(() => /Hello\\./.test($('#messages').innerText));"); // (the answer comes when it comes)
  assert.equal(sent.mine, 1, `the message is still there: ${sent.said}`); assert.match(sent.said, /Hi there[\s\S]*Hello\./); assert.equal(sent.box, '');
  const opened = await start("(await until(() => $$('.session-item').find((x) => /An old chat/.test(x.innerText)))).click(); await until(() => /Long ago/.test($('#messages').innerText));");
  assert.match(opened.said, /Long ago[\s\S]*Indeed\./, 'the chat you opened is still open');
  // A chat that was clicked and is still on its way: the start was quicker, put its own page there, and the click was lost (GitHub's Mac, 2027-01-02).
  let here; held = new Promise((r) => { here = r; }); const clicked = await start("(await until(() => $$('.session-item').find((x) => /An old chat/.test(x.innerText)))).click(); await pause(150);", "for (let i = 0; i < 60 && !/Long ago/.test($('#messages').innerText); i++) await pause(100);", here); held = null;
  assert.match(clicked.said, /Long ago[\s\S]*Indeed\./, 'the chat you clicked is open, and not the start page');
  const calm = await start('');
  assert.equal(calm.mine, 0); assert.equal(calm.box, 'What I typed while it loaded', 'and with nothing begun it opens as always, with the draft from before');
});
