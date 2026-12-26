// Checks for spend caps (roadmap Step 12.2, public/spendcap.js): the cost figure (the provider's own, or Settings'
// modelPricing), ok | warn | stop at the cap boundaries with mocked usage, and the server's daily total across
// chats (GET /api/spend/today) with its exclude parameter.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { usageCostUsd, capState, spendStatus, spendLine, SPEND_WARN_DEFAULT } from '../../public/spendcap.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-spendcap-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

test('usageCostUsd: the provider\'s own cost first, then modelPricing', () => {
  const model = { provider: 'openrouter', name: 'some/model' };
  assert.equal(usageCostUsd(model, { prompt: 1000, completion: 500, cost: 0.0123 }), 0.0123);
  const pricing = { 'openrouter:some/model': { input: 3, output: 15 } };
  assert.equal(usageCostUsd(model, { prompt: 1_000_000, completion: 1_000_000 }, pricing), 18);
  assert.equal(usageCostUsd({ provider: 'ollama', name: 'gemma4:e4b' }, { prompt: 500_000, completion: 100_000 }, { 'gemma4:e4b': { input: 1, output: 2 } }), 0.7, 'a bare model name works too');
  assert.equal(usageCostUsd(model, { prompt: 1000, completion: 500 }), 0, 'no price configured: nothing guessed');
  assert.equal(usageCostUsd(model, null), 0);
  assert.equal(usageCostUsd(null, { prompt: 1000 }), 0);
});

test('capState: ok below the warn share, warn at it, stop at the cap; 0 is off', () => {
  assert.equal(capState(0.79, 1, 0.8), 'ok');
  assert.equal(capState(0.8, 1, 0.8), 'warn');
  assert.equal(capState(0.999, 1, 0.8), 'warn');
  assert.equal(capState(1, 1, 0.8), 'stop');
  assert.equal(capState(5, 1, 0.8), 'stop');
  assert.equal(capState(100, 0, 0.8), 'ok', 'no cap: never stops');
  assert.equal(SPEND_WARN_DEFAULT, 0.8);
});

test('spendStatus: chat and daily caps together, with the numbers', () => {
  const settings = { spendCapChat: 1, spendCapDaily: 5, spendWarnAt: 0.8 };
  let r = spendStatus({ chatSpent: 0.2, dailySpent: 1, settings });
  assert.equal(r.state, 'ok');
  assert.deepEqual([r.chat.spent, r.chat.cap, r.daily.spent, r.daily.cap], [0.2, 1, 1, 5]);
  r = spendStatus({ chatSpent: 0.85, dailySpent: 1, settings });
  assert.equal(r.state, 'warn');
  assert.equal(r.chat.state, 'warn');
  assert.equal(r.over, '');
  r = spendStatus({ chatSpent: 1.2, dailySpent: 1, settings });
  assert.equal(r.state, 'stop');
  assert.equal(r.over, 'chat');
  r = spendStatus({ chatSpent: 0.1, dailySpent: 5, settings });
  assert.equal(r.state, 'stop');
  assert.equal(r.over, 'daily');
  r = spendStatus({ chatSpent: 0.1, dailySpent: 4.5, settings });
  assert.equal(r.state, 'warn');
  assert.equal(r.daily.state, 'warn');
  // Defaults: no caps set, everything ok; a custom warn fraction.
  assert.equal(spendStatus({ chatSpent: 100, dailySpent: 100 }).state, 'ok');
  assert.equal(spendStatus({ chatSpent: 0.5, settings: { spendCapChat: 1, spendWarnAt: 0.5 } }).state, 'warn');
  assert.equal(spendStatus({ chatSpent: 0.4, settings: { spendCapChat: 1, spendWarnAt: 0.5 } }).state, 'ok');
  assert.match(spendLine(spendStatus({ chatSpent: 1.2, dailySpent: 2, settings })), /Spend cap reached.*this chat \$1\.20 of \$1\.00.*today \$2\.00 of \$5\.00/);
});

test('the server: today\'s total across chats, from saved usage; exclude and settings', { timeout: 60000 }, async () => {
  const home = path.join(tmp, 'home');
  const port = 7880 + Math.floor(Math.random() * 60);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: path.join(tmp, 'data'), COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const put = async (p, body) => (await fetch(`${base}${p}`, { method: 'PUT', headers: H, body: JSON.stringify(body) })).json();
    const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
    const now = Date.now();
    const yesterday = now - 24 * 3600 * 1000;
    // chat-a: a reply the provider priced (0.50) today, and one yesterday (must not count).
    await put('/api/sessions/chat-a', { id: 'chat-a', title: 'A', created: yesterday, updated: now, messages: [
      { role: 'user', content: 'hi', ts: yesterday },
      { role: 'assistant', content: 'old', ts: yesterday, model: { provider: 'openrouter', name: 'x' }, usage: { prompt: 10, completion: 10, cost: 9 } },
      { role: 'assistant', content: 'new', ts: now, model: { provider: 'openrouter', name: 'x' }, usage: { prompt: 10, completion: 10, cost: 0.5 } },
    ] });
    // chat-b: no provider cost, priced by Settings' modelPricing: 100k in at $3/1M + 10k out at $15/1M = $0.45.
    await put('/api/sessions/chat-b', { id: 'chat-b', title: 'B', created: now, updated: now, messages: [
      { role: 'assistant', content: 'priced', ts: now, model: { provider: 'deepseek', name: 'chat' }, usage: { prompt: 100_000, completion: 10_000 } },
    ] });
    await put('/api/settings', { modelPricing: { 'deepseek:chat': { input: 3, output: 15 } }, spendCapChat: 2, spendCapDaily: 10, spendWarnAt: 0.75 });
    const s = await get('/api/settings');
    assert.deepEqual([s.spendCapChat, s.spendCapDaily, s.spendWarnAt], [2, 10, 0.75]);
    let r = await get('/api/spend/today');
    assert.match(r.day, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Math.abs(r.total - 0.95) < 1e-9, `total ${r.total}`);
    assert.ok(Math.abs(r.byChat['chat-a'] - 0.5) < 1e-9);
    assert.ok(Math.abs(r.byChat['chat-b'] - 0.45) < 1e-9);
    // exclude: the caller counts that chat itself (the CLI adds its own run's spend).
    r = await get('/api/spend/today?exclude=chat-a');
    assert.ok(Math.abs(r.total - 0.45) < 1e-9);
    assert.equal(r.byChat['chat-a'], undefined);
  } finally {
    child.kill();
  }
});

test('the CLI pauses before the next model call when the chat cap is crossed (mock Ollama)', { timeout: 90000 }, async () => {
  const home = path.join(tmp, 'cli-home');
  const data = path.join(tmp, 'cli-data');
  const ws = path.join(tmp, 'cli-ws');
  for (const d of [home, data, ws]) fs.mkdirSync(d, { recursive: true });
  let chatCalls = 0;
  // A mock Ollama: its first reply asks for list_dir and reports 1k tokens in and out. With modelPricing at
  // $1000/1M that reply costs $2 — past the $0.0001 chat cap — so the second model call must never happen.
  const mock = http.createServer((req, res) => {
    if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'mock-model' }] })); return; }
    if (req.url === '/api/show') { res.end(JSON.stringify({ capabilities: [] })); return; }
    if (req.url === '/api/chat') {
      chatCalls++;
      res.setHeader('content-type', 'application/x-ndjson');
      res.end(`${JSON.stringify({ message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'list_dir', arguments: { path: '.' } } }] }, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 1000, eval_count: 1000 })}\n`);
      return;
    }
    res.statusCode = 404; res.end('{}');
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${mock.address().port}`, spendCapChat: 0.0001, modelPricing: { 'ollama:mock-model': { input: 1000, output: 1000 } } }));
  try {
    const out = await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'look at the folder', '--model', 'ollama:mock-model', '--perm', 'reads', '--no-save', '--max-turns', '3', '-C', ws], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data }, stdio: ['ignore', 'pipe', 'pipe'] });
      let text = '';
      child.stdout.on('data', (d) => { text += d; });
      child.stderr.on('data', (d) => { text += d; });
      const t = setTimeout(() => { child.kill(); resolve(`${text}\n[timeout]`); }, 60000);
      child.on('exit', () => { clearTimeout(t); resolve(text); });
    });
    assert.equal(chatCalls, 1, `the second model call never happened (calls: ${chatCalls})\n${out.slice(-2000)}`);
    assert.match(out, /spend cap/i);
  } finally {
    mock.close();
  }
});
