// While the AI writes, the chat is saved every 2 seconds. With a phone's photo in it that is 6 MB each time, and a slow phone (or
// GitHub's Mac) needs longer than 2 seconds for one save: they piled up, the answer stood still behind them, and its end was saved
// last of all (2026-12-29). Now one save at a time, and a pause after it that is longer the longer it took.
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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-saves-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } });
const listen = async (on) => { const s = http.createServer(on); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); closers.push(() => { s.closeAllConnections(); s.close(); }); return s.address().port; };
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('saves that take longer than the time between them don’t pile up, and the end of the answer is saved soon', { timeout: 200000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const model = await listen(async (q, r) => {
    for await (const c of q) void c;
    if (q.url.endsWith('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[{"id":"gpt-4o"}]}'); return; }
    r.writeHead(200, { 'content-type': 'text/event-stream' }); const say = (content, why = null) => r.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: why }] })}\n\n`);
    for (let i = 1; i <= 80; i++) { say(`word${i} `); await pause(300); } say('THE END', 'stop'); r.end('data: [DONE]\n\n');
  });
  const data = path.join(tmp, 'data'); const ws = path.join(tmp, 'site'); for (const d of [path.join(data, 'sessions'), ws]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    language: 'en', projectsSeeded: true, onboarded: true, updateCheck: false, localEngineScan: false, modelsCatalogSync: false, obsidianVault: '', autoTitle: false, ghostSuggest: false, autoMemory: false, bigBrain: false,
    ollamaUrl: 'http://127.0.0.1:9', apiKeys: { openai: 'sk-the-right-one-1234' }, providerUrls: { openai: `http://127.0.0.1:${model}/v1` }, extraModels: { openai: ['gpt-4o'] }, lastModel: { provider: 'openai', name: 'gpt-4o' }, defaultWorkspace: ws, projects: [],
  }));
  const env = { ...process.env, COMEDY_PORT: '0', COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SEARCH_SOURCES: 'off', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') };
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }));
  const port = await new Promise((resolve, reject) => { let out = ''; const late = setTimeout(() => reject(new Error(`no server: ${out}`)), 60000); child.stdout.on('data', (d) => { out += d; const m = /127\.0\.0\.1:(\d+)/.exec(out); if (m) { clearTimeout(late); resolve(Number(m[1])); } }); });
  // Between the page and the app: every save of a chat takes 3 seconds here.
  const saves = []; const slow = await listen(async (q, r) => {
    const save = q.method === 'PUT' && q.url.startsWith('/api/sessions/'); if (save) { saves.push(Date.now()); await pause(3000); }
    const on = http.request({ host: '127.0.0.1', port, path: q.url, method: q.method, headers: { ...q.headers, host: `127.0.0.1:${port}`, ...(q.headers.origin ? { origin: `http://127.0.0.1:${port}` } : {}) } }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); on.on('error', () => r.destroy()); q.pipe(on);
  });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('s', 'open', { url: `http://127.0.0.1:${slow}/` }); await pageReady(engine, 's');
  const js = async (code) => (await askPage(engine, 's', `(async () => { const $ = (s) => document.querySelector(s); const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('waited too long for ' + f + ' ' + $('#messages').innerText.slice(-300)); }; ${code} })()`)).value;
  await js("$('#new-chat').click(); const i = $('#input'); i.value = 'Tell me something long'; i.dispatchEvent(new Event('input', { bubbles: true })); $('#send-btn').click(); return 1;");
  const file = () => fs.readdirSync(path.join(data, 'sessions')).filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(path.join(data, 'sessions', f), 'utf8')).join('');
  await js("await until(() => /THE END/.test($('#messages').innerText)); return 1;"); const ended = Date.now();
  assert.match(file(), /word1 /, 'its beginning was saved while the rest was still being written: a crash loses little'); assert.doesNotMatch(file(), /THE END/);
  while (!/THE END/.test(file()) && Date.now() - ended < 60000) await pause(100); const took = Date.now() - ended;
  assert.ok(/THE END/.test(file()), 'the whole answer is saved'); assert.ok(took < 9500, `its end was saved ${took} ms after it was there`); // (the save that is on its way, and the last one: 3 seconds each)
  await pause(3500); assert.ok(saves.length <= 7, `${saves.length} saves for one answer`);
});
