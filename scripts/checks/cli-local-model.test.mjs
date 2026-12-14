// `comedy run --model <server>:<model>` picks a model server on this PC (lib/localengines.js) by the id `comedy models`
// lists, as it picks a cloud provider; a bare name (or ollama:<name>) is still an Ollama model. Every server here is
// a stand-in on 127.0.0.1. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-cli-local-model-'));
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });

async function stand(handler) {
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => handler(req, res, b)); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return `http://127.0.0.1:${srv.address().port}`;
}
const send = (res, code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };

// A llama.cpp server on this PC, and Ollama: each says who answered.
const asked = { llama: [], ollama: [] };
const llama = await stand((req, res, body) => {
  if (req.url === '/v1/models') return send(res, 200, { data: [{ id: 'gemma-3-4b', object: 'model', owned_by: 'llamacpp' }] });
  if (req.url === '/props') return send(res, 200, { default_generation_settings: { n_ctx: 16384 }, model_alias: 'gemma-3-4b' });
  if (req.url !== '/v1/chat/completions') return send(res, 404, { error: 'no' });
  const p = JSON.parse(body);
  asked.llama.push(p.model);
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: `llama.cpp answered as ${p.model}` } }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 3, completion_tokens: 4 } })}\n\n`);
  res.end('data: [DONE]\n\n');
});
const ollama = await stand((req, res, body) => {
  if (req.url === '/api/tags') return send(res, 200, { models: [{ name: 'gemma-3-4b:latest' }, { name: 'local-thing:7b' }] });
  if (req.url === '/api/show') return send(res, 200, { capabilities: ['completion', 'tools'] });
  if (req.url !== '/api/chat') return send(res, 404, { error: 'no' });
  const p = JSON.parse(body);
  asked.ollama.push(p.model);
  res.writeHead(200, { 'content-type': 'application/x-ndjson' });
  res.end(`${JSON.stringify({ message: { role: 'assistant', content: `Ollama answered as ${p.model}` }, done: false })}\n${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 3, eval_count: 4 })}\n`);
});

async function run(name, modelRef) {
  const dir = path.join(tmp, name); const home = path.join(dir, 'home'); const data = path.join(dir, 'data'); const ws = path.join(dir, 'ws');
  for (const d of [home, data, ws]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: ollama, projectsSeeded: true, obsidianVault: '', localEngineScan: false, localEngines: [{ name: 'Stand-in llama', url: llama }] }));
  const env = { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'appdata') };
  const out = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'Who is answering?', '--model', modelRef, '--perm', 'reads', '--max-turns', '1', '--no-save', '--output-format', 'json', '-C', ws], { cwd: ROOT, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = ''; let err = '';
    child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { err += d; });
    const t = setTimeout(() => { child.kill(); resolve({ text, err: `${err}\n[timeout]` }); }, 60000);
    child.on('exit', () => { clearTimeout(t); resolve({ text, err }); });
  });
  const line = out.text.trim().split('\n').reverse().find((l) => l.startsWith('{"type":"result"'));
  assert.ok(line, `${modelRef}: the run finished\n${out.text.slice(-800)}\n${out.err.slice(-1500)}`);
  const result = JSON.parse(line);
  assert.equal(result.is_error, false, `${modelRef}: ${result.error || ''}\n${out.err.slice(-1500)}`);
  return result;
}

test('--model <server>:<model> picks a model server on this PC; a bare name and ollama:<name> stay Ollama models', { timeout: 120000 }, async () => {
  const [local, bare, forced] = await Promise.all([
    run('local', 'local-stand-in-llama:gemma-3-4b'),
    run('bare', 'gemma-3-4b:latest'),
    run('forced', 'ollama:local-thing:7b'),
  ]);
  assert.equal(local.model, 'local-stand-in-llama:gemma-3-4b');
  assert.equal(local.result, 'llama.cpp answered as gemma-3-4b', 'the server on this PC answered, asked for its own model name');
  assert.deepEqual(asked.llama, ['gemma-3-4b']);
  assert.equal(bare.model, 'ollama:gemma-3-4b:latest');
  assert.equal(bare.result, 'Ollama answered as gemma-3-4b:latest');
  assert.equal(forced.model, 'ollama:local-thing:7b', 'ollama: in front keeps an Ollama model whose name looks like a server');
  assert.equal(forced.result, 'Ollama answered as local-thing:7b');
  assert.deepEqual(asked.ollama.sort(), ['gemma-3-4b:latest', 'local-thing:7b']);
});
