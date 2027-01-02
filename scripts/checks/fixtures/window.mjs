// The real window in a hidden browser, with a model that is played here: the check says what it answers. The server is a process of its own with
// folders of its own, so nothing touches the real app.
//   const w = await openWindow('name', { answer: (body, seen) => ({ content: 'Hi.' }) });   // or { calls: [['read_file', { path: 'a' }]] }
//   await w.say('hello'); await w.page("return $('#messages').innerText"); await w.close();
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createCdpBrowser } from '../../../lib/cdpbrowser.js';
import { findBrowser } from '../../../lib/shot.js';
import { askPage, pageReady } from './page-ready.mjs';

const ROOT = path.join(import.meta.dirname, '..', '..', '..');
export const noBrowser = () => !findBrowser();

// Ollama, played: one model that takes tools. answer: what it says to a request, seen: every request so far.
export async function playedModel(answer) {
  const seen = []; const list = [{ name: 'played:4b', model: 'played:4b', size: 4e9, digest: 'p', modified_at: new Date().toISOString(), details: { family: 'mock', parameter_size: '4B' }, capabilities: ['completion', 'tools'] }];
  const server = http.createServer(async (q, r) => {
    const json = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }; let raw = ''; for await (const c of q) raw += c; const b = raw ? JSON.parse(raw) : {};
    if (q.url === '/api/version') return json({ version: '0.99.0' }); if (q.url === '/api/tags') return json({ models: list }); if (q.url === '/api/ps') return json({ models: [] }); if (q.url === '/api/show') return json({ capabilities: list[0].capabilities, details: list[0].details, model_info: { 'general.architecture': 'mock', 'mock.context_length': 32768 } });
    if (q.url !== '/api/chat' || !b.messages?.length) return json({ done: true }); seen.push(b); let gone = false; r.on('close', () => { gone = true; });
    const a = (await answer(b, seen, () => gone)) || {}; if (gone) return; const calls = (a.calls || []).map(([name, args]) => ({ function: { name, arguments: args || {} } }));
    if (b.stream === false) return json({ message: { role: 'assistant', content: a.content || '', ...(calls.length ? { tool_calls: calls } : {}) }, done: true, prompt_eval_count: 9, eval_count: 9 });
    r.writeHead(200, { 'content-type': 'application/x-ndjson' }); r.end(`${JSON.stringify({ message: { role: 'assistant', content: a.content || '', ...(calls.length ? { tool_calls: calls } : {}) } })}\n${JSON.stringify({ done: true, message: { role: 'assistant', content: '' }, prompt_eval_count: 9, eval_count: 9 })}\n`);
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); }); return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => { server.closeAllConnections(); server.close(); } };
}
export const results = (b) => (b.messages || []).filter((m) => m.role === 'tool').map((m) => String(m.content)); // what the model was told by its tools
export const settingsFor = (url, more = {}) => ({ language: 'en', ollamaUrl: url, projectsSeeded: true, onboarded: true, projects: [], updateCheck: false, modelsCatalogSync: false, localEngineScan: false, autoTitle: false, autoMemory: false, ghostSuggest: false, obsidianVault: '', automationWake: false, ideAutoConnect: false, ...more });
export const quietEnv = (tmp, more = {}) => ({ ...process.env, NO_COLOR: '1', COMEDY_NO_LISTEN: '', COMEDY_PORT: '0', COMEDY_DATA: path.join(tmp, 'data'), COMEDY_SETUP_FIRST: '0', COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_PROJECTS_DIR: path.join(tmp, 'projects'), COMEDY_TRASH_DIR: path.join(tmp, 'trash'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OBSIDIAN_APP: 'missing', COMEDY_POLICY_FILE: path.join(tmp, 'no-policy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'not-managed'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_LSP_WARM: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_ENGINE_APPS: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_NO_REVEAL: '1', COMEDY_PLAIN_KEYS: '1', COMEDY_SEARCH_SOURCES: 'off', ...more });
const WORDS = "const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f); }; const write = async (t) => { const box = $('#input'); box.value = t; box.dispatchEvent(new Event('input', { bubbles: true })); await pause(150); $('#send-btn').click(); }; const busy = () => $('#send-btn').classList.contains('stop');";

export async function openWindow(name, { answer, settings = {}, env = {} } = {}) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `ch-${name}-`))); const model = await playedModel(answer); fs.mkdirSync(path.join(tmp, 'data'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'data', 'settings.json'), JSON.stringify(settingsFor(model.url, settings)));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: quietEnv(tmp, env), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 });
  const close = async () => { model.close(); await Promise.resolve(engine.destroy()).catch(() => {}); await new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000); }); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a moment longer */ } };
  try {
    const port = await new Promise((ok, no) => { let out = ''; const late = setTimeout(() => no(new Error(`no server: ${out}`)), 60000); child.stdout.on('data', (d) => { out += d; const m = /127\.0\.0\.1:(\d+)/.exec(out); if (m) { clearTimeout(late); ok(Number(m[1])); } }); child.stderr.on('data', (d) => { out += d; }); });
    await engine.op('w', 'open', { url: `http://127.0.0.1:${port}/` }); await pageReady(engine, 'w');
    const page = async (js, o) => (await askPage(engine, 'w', `(async () => { ${WORDS} ${js} })()`, o)).value;
    return {
      tmp, port, engine, page, close, seen: model.seen, url: `http://127.0.0.1:${port}`,
      // A new chat in this mode, and a message in it. wait: until the answer is done.
      say: (text, { mode = 'agent', fresh = true, wait = true } = {}) => page(`${fresh ? `$('#new-chat').click(); await pause(200); await write('/mode ${mode}'); await pause(400);` : ''} await write(${JSON.stringify(text)}); ${wait ? 'await pause(300); await until(() => !busy(), 60000); await pause(100);' : 'await pause(100);'} return $('#messages').innerText;`),
    };
  } catch (e) { await close(); throw e; }
}
