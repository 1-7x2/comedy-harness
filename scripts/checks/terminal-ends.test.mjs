// comedy "question" in a script (2026-12-28): what was piped in behind the question was lost, and on a first start, while a server
// still listed its tools in the background, the terminal answered and never ended.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-ends-')); const dir = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; };
const asked = []; const json = (res, o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
const model = { name: 'm:latest', model: 'm:latest', size: 1e9, digest: 'a'.repeat(64), modified_at: '2026-01-01T00:00:00Z', capabilities: ['completion'], details: { family: 'llama', context_length: 32768 } };
const ollama = http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c;
  if (req.url === '/api/version') return json(res, { version: '0.40.0' }); if (req.url === '/api/tags') return json(res, { models: [model] }); if (req.url === '/api/ps') return json(res, { models: [] }); if (req.url === '/api/show') return json(res, { capabilities: ['completion'], model_info: { 'general.architecture': 'llama', 'llama.context_length': 32768 }, details: {} });
  if (req.url !== '/api/chat') return json(res, {});
  const text = JSON.stringify(JSON.parse(b).messages.filter((m) => m.role === 'user').at(-1)?.content || ''); const n = /number (\w+)/.exec(text)?.[1]; if (n) asked.push(n);
  await new Promise((r) => setTimeout(r, 400)); res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.end(`${JSON.stringify({ model: 'm:latest', message: { role: 'assistant', content: `reply to ${n}` }, done: false })}\n${JSON.stringify({ model: 'm:latest', message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 5, eval_count: 2 })}\n`);
});
await new Promise((r) => { ollama.listen(0, '127.0.0.1', r); }); const kids = new Set();
after(async () => { for (const k of kids) { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(k.pid), '/T', '/F'], { windowsHide: true }); else k.kill('SIGKILL'); } ollama.closeAllConnections(); ollama.close(); await new Promise((r) => setTimeout(r, 300)); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* in use */ } });

function terminal(name, args, input, more = {}) {
  const data = dir(`data-${name}`); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, projects: [], ollamaUrl: `http://127.0.0.1:${ollama.address().port}`, lastModel: { provider: 'ollama', name: 'm:latest' }, ideAutoConnect: false, automationWake: false, updateCheck: false, obsidianVault: '', ...more }));
  args = args.includes('--') ? ['run', '--dir', dir('ws'), ...args.slice(1)] : [...args, '--dir', dir('ws')];
  const env = { ...process.env, COMEDY_DATA: data, COMEDY_PORT: '0', COMEDY_OUTPUT_DIR: dir('out'), COMEDY_PROJECTS_DIR: dir('projects'), COMEDY_SCRATCH_DIR: dir('scratch'), COMEDY_OBSIDIAN_DATA_BASE: dir('obs'), COMEDY_OBSIDIAN_APP: 'missing', COMEDY_POLICY_FILE: path.join(tmp, 'no.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'no'), COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_LSP_WARM: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_WAKE_TASK: '0', FORCE_COLOR: '0' };
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(ROOT, 'cli.js'), ...args], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); kids.add(c); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
    const late = setTimeout(() => resolve({ code: 'still running', out }), 40000); c.on('close', (code) => { kids.delete(c); clearTimeout(late); resolve({ code, out }); }); c.stdin.on('error', () => {}); c.stdin.end(input);
  });
}

test('the questions piped in behind the first one are asked, too', { timeout: 60000 }, async () => {
  const r = await terminal('piped', ['number one'], 'number two\nnumber three\n'); assert.equal(r.code, 0, r.out.slice(-600)); assert.deepEqual(asked.splice(0), ['one', 'two', 'three']); assert.match(r.out, /reply to three/);
});

test('the terminal ends when its input ends, also while a server that never answers is still starting', { timeout: 60000 }, async () => {
  const slow = { customizations: { rtk: { enabled: false }, mcpServers: [{ name: 'slow', command: process.execPath, args: ['-e', 'setInterval(() => {}, 1000)'] }] } };
  const [a, b] = await Promise.all([terminal('slow', ['number four'], '', slow), terminal('exit', [], '/exit\n', slow)]);
  assert.equal(a.code, 0, a.out.slice(-600)); assert.match(a.out, /reply to four/); assert.equal(b.code, 0, b.out.slice(-600));
});

// An automation, a background agent and the SDK hand their prompt to comedy run. One that began like a list was taken for an option.
test('a prompt that begins with a dash is a prompt', { timeout: 60000 }, async () => {
  const [list, after2, wrong] = await Promise.all([terminal('dash', ['run', '- number five\n- tidy up'], ''), terminal('dashes', ['run', '--perm', 'reads', '--', '--number six'], ''), terminal('option', ['run', '--nosuch'], '')]);
  assert.match(list.out, /reply to five/); assert.match(after2.out, /reply to|six/); assert.deepEqual([list.code, after2.code], [0, 0], `${list.out}\n${after2.out}`); assert.equal(wrong.code, 1); assert.match(wrong.out, /Unknown option: --nosuch/);
});
