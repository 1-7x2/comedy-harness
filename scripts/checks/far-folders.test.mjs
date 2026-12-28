// A chat over SSH, in WSL or in a container (2026-12-28): its folder was looked for on this PC. So it said "(missing)", an automation
// there never ran ("The folder is gone"), an imported chat lost its folder, and the terminal went on with such a chat in the folder it
// happened to be in, on the wrong computer. Containers were forgotten in 21 places that name SSH and WSL.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-farf-')); const dir = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; };
const kids = new Set(); const stop = (k) => { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(k.pid), '/T', '/F'], { windowsHide: true }); else k.kill('SIGKILL'); };
const heard = []; const json = (res, o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
const model = { name: 'm:latest', model: 'm:latest', size: 1e9, digest: 'a'.repeat(64), modified_at: '2026-01-01T00:00:00Z', capabilities: ['completion', 'tools'], details: { family: 'llama', context_length: 32768 } };
const ollama = http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c;
  if (req.url === '/api/version') return json(res, { version: '0.40.0' }); if (req.url === '/api/tags') return json(res, { models: [model] }); if (req.url === '/api/ps') return json(res, { models: [] }); if (req.url === '/api/show') return json(res, { capabilities: model.capabilities, details: model.details, model_info: { 'llama.context_length': 32768 } });
  if (req.url !== '/api/chat') return json(res, {});
  heard.push(b); res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.end(`${JSON.stringify({ model: 'm:latest', message: { role: 'assistant', content: 'Hello.' }, done: false })}\n${JSON.stringify({ model: 'm:latest', message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 5, eval_count: 5 })}\n`); return undefined;
});
await new Promise((r) => { ollama.listen(0, '127.0.0.1', r); });
after(async () => { for (const k of kids) stop(k); ollama.closeAllConnections(); ollama.close(); await new Promise((r) => { setTimeout(r, 300); }); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* in use */ } });

const FAR = ['ssh://me@far.test/home/me/app', 'wsl://Ubuntu/home/me/app', 'docker://box/workspace', 'devcontainer://box/workspace'];
const chat = (id, workspace) => ({ id, title: `Chat ${id}`, created: 1, updated: Date.now(), model: { provider: 'ollama', name: 'm:latest' }, mode: 'chat', workspace, messages: [{ id: 'u1', role: 'user', content: 'Hi' }, { id: 'a1', role: 'assistant', content: 'Hello.', parentId: 'u1' }] });
const envOf = (data, more = {}) => ({ ...process.env, COMEDY_DATA: data, COMEDY_PORT: '0', COMEDY_DOCKER: path.join(tmp, 'no-docker.mjs'), COMEDY_OUTPUT_DIR: dir('out'), COMEDY_PROJECTS_DIR: dir('projects'), COMEDY_SCRATCH_DIR: dir('scratch'), COMEDY_OBSIDIAN_DATA_BASE: dir('obs'), COMEDY_OBSIDIAN_APP: 'missing', COMEDY_NO_REVEAL: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_SEARCH_SOURCES: 'off', NO_COLOR: '1', ...more });
const settings = (data, more = {}) => fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, projects: [], ollamaUrl: `http://127.0.0.1:${ollama.address().port}`, lastModel: { provider: 'ollama', name: 'm:latest' }, customizations: { rtk: { enabled: false } }, ...more }));

test('the window: a far folder is not missing, its automation can run, and an imported chat keeps it', { timeout: 60000 }, async () => {
  const data = dir('window'); const gone = path.join(tmp, 'gone');
  settings(data, { automations: [...FAR, gone].map((workspace, i) => ({ id: `a${i}`, name: `A${i}`, prompt: 'Look', workspace, every: 'day', at: '03:00', enabled: false })) });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: envOf(data), windowsHide: true }); kids.add(child);
  const base = await new Promise((resolve, reject) => { let out = ''; const late = setTimeout(() => reject(new Error(`no server: ${out}`)), 30000); const on = (b) => { out += b; const m = /http:\/\/(?:127\.0\.0\.1|localhost):(\d+)/.exec(out); if (m) { clearTimeout(late); resolve(`http://127.0.0.1:${m[1]}`); } }; child.stdout.on('data', on); child.stderr.on('data', on); });
  const api = async (p, body, method = 'POST') => (await fetch(`${base}${p}`, { method: body ? method : 'GET', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
  for (const [i, ws] of FAR.entries()) assert.equal((await api(`/api/sessions/far${i}`, chat(`far${i}`, ws), 'PUT')).workspaceExists, true, ws);
  assert.equal((await api('/api/sessions/near', chat('near', gone), 'PUT')).workspaceExists, false);
  const listed = await api('/api/sessions'); const there = Object.fromEntries((listed.sessions || listed).map((s) => [s.id, s.workspaceExists])); assert.deepEqual(there, { far0: true, far1: true, far2: true, far3: true, near: false });
  const page = (ws) => `<!doctype html><html><body><article class="chat"><h1>In ${ws}</h1><p class="meta">2026-12-28T10:00:00Z · ${ws}</p><section class="msg user"><div class="who">You</div><div class="bubble" data-md="Hi">Hi</div></section></article></body></html>`;
  for (const [ws, kept] of [[FAR[0], FAR[0]], [gone, '']]) { const got = await api('/api/import', { name: 'chat.html', text: page(ws) }); assert.equal((await api(`/api/sessions/${got.chats?.[0]?.id}`)).workspace, kept, JSON.stringify(got)); }
  const autos = await api('/api/automations'); assert.deepEqual((autos.automations || autos).map((a) => a.folderGone), [false, false, false, false, true]);
  stop(child); kids.delete(child);
});

test('the terminal goes on with such a chat where it belongs', { timeout: 60000 }, async () => {
  const data = dir('terminal'); settings(data); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); const here = dir('some-other-folder');
  fs.writeFileSync(path.join(data, 'sessions', 'far2.json'), JSON.stringify({ ...chat('far2', FAR[2]), mode: 'agent' })); heard.length = 0;
  const c = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', '--resume', 'far2', '--perm', 'reads', 'Where are you working?'], { cwd: here, env: envOf(data), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); kids.add(c); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  await new Promise((resolve, reject) => { const late = setTimeout(() => reject(new Error(out.slice(-1500))), 50000); c.on('close', () => { clearTimeout(late); resolve(); }); }); kids.delete(c);
  const told = heard.find((h) => h.includes('Where are you working?')) || ''; assert.ok(told.includes('docker://box/workspace'), `${out.slice(-800)}\n${told.slice(0, 600)}`); assert.ok(!told.includes('some-other-folder'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'sessions', 'far2.json'), 'utf8')).workspace, FAR[2]);
});

test('whoever names SSH and WSL folders names containers, too', () => {
  const forgot = []; const look = (d) => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const f = `${d}/${e.name}`; if (e.isDirectory()) { if (e.name !== 'i18n') look(f); } else if (/\.m?js$/.test(e.name) && /\((?:\?:)?ssh\|wsl\)/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))) forgot.push(f); } };
  look('lib'); look('public'); assert.deepEqual(forgot, []);
});
