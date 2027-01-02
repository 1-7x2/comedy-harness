// A reply's tok/s is its writing (decode) speed on every model server on this PC, as Ollama's is: tokens written per
// second, never the prompt's reading speed (speedMeter and usageFrom in public/context.js; the app's streamOpenAI and
// the CLI's OpenAI path). Every server here is a stand-in on 127.0.0.1. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { usageFrom, speedMeter, serverDecodeRate } from '../../public/context.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-decode-speed-'));
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });

// A stream of chunks read with a stand-in clock: [atMs, chunk] pairs.
const metered = (timed, opts = {}) => { let at = 0; const m = speedMeter({ now: () => at, ...opts }); for (const [t, j] of timed) { at = t; m.chunk(j); } return m; };
const word = (text, f = 'content') => ({ choices: [{ index: 0, delta: { [f]: text }, finish_reason: null }] });

test('Ollama: eval_count over eval_duration, the prompt\'s time left out', () => {
  // 4000 prompt tokens read in 2 s (2000 tok/s), 200 tokens written in 5 s: the reply shows 40, not 2000 or 4200/7.
  const u = usageFrom('ollama', { prompt_eval_count: 4000, prompt_eval_duration: 2e9, eval_count: 200, eval_duration: 5e9, total_duration: 7.5e9 });
  assert.equal(u.tps, 40);
  assert.equal(u.ms, 7500);
});

test('Strata and llama.cpp: their own timings, predicted_per_second and never prompt_per_second', () => {
  // The chunk Strata (llama.cpp inside) sends with the reply's last words, the shape it really sends.
  const strataEnd = { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], timings: { cache_n: 0, prompt_n: 4000, prompt_ms: 1666.7, prompt_per_token_ms: 0.417, prompt_per_second: 2400, predicted_n: 120, predicted_ms: 2905.6, predicted_per_token_ms: 24.21, predicted_per_second: 41.3, draft_n: 21, draft_n_accepted: 13 } };
  assert.equal(serverDecodeRate(strataEnd), 41.3);
  const m = metered([[0, word('Hi', 'reasoning_content')], [30, word(' there')], [60, strataEnd], [61, { choices: [], usage: { prompt_tokens: 4000, completion_tokens: 120 } }]]);
  assert.equal(m.tps(120), 41.3, 'the writing speed, as Ollama shows it');
  assert.notEqual(m.tps(120), 2400, 'not the prompt reading speed');
  // An older llama.cpp without predicted_per_second: predicted_n over predicted_ms.
  assert.equal(metered([[0, word('a')], [5, { choices: [], timings: { prompt_n: 900, prompt_ms: 450, prompt_per_second: 2000, predicted_n: 120, predicted_ms: 3000 } }]]).tps(120), 40);
  // timings on every chunk (timings_per_token): the last one counts.
  const perToken = [[0, { ...word('a'), timings: { predicted_n: 1, predicted_ms: 50, prompt_per_second: 1500 } }], [25, { ...word('b'), timings: { predicted_n: 2, predicted_ms: 75, prompt_per_second: 1500 } }], [50, { ...word('c'), timings: { predicted_n: 30, predicted_ms: 750, prompt_per_second: 1500 } }]];
  assert.equal(metered(perToken).tps(30), 40);
  // A reply read again from where the server kept it still has the server's own number.
  assert.equal(metered([[0, word('a')], [0, strataEnd]], { measure: false }).tps(120), 41.3);
});

test('LM Studio: its stats.tokens_per_second, not the time to the first token', () => {
  const end = { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], stats: { tokens_per_second: 52.7, time_to_first_token: 2.5, generation_time: 1.9, stop_reason: 'eosFound' } };
  assert.equal(serverDecodeRate(end), 52.7);
  assert.equal(metered([[2500, word('a')], [2600, word('b')], [4400, end]]).tps(100), 52.7);
});

test('vLLM and other OpenAI-compatible servers: timed from the first token to the last, the prompt wait left out', () => {
  // 1.5 s of reading the prompt, then 41 tokens 25 ms apart: 40 tokens in 1 s after the first one.
  const timed = [];
  for (let i = 0; i < 41; i++) timed.push([1500 + i * 25, word(i % 3 ? `w${i}` : `r${i}`, i < 20 ? 'reasoning_content' : 'content')]);
  timed.push([2501, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]);
  timed.push([2502, { choices: [], usage: { prompt_tokens: 3000, completion_tokens: 41 } }]);
  const m = metered(timed);
  assert.equal(m.tps(41), 40);
  assert.ok(m.tps(41) > 41 / 2.5 * 2, 'far above the whole reply\'s average, which counts the prompt');
  // No usage from the server: each chunk with words is a token.
  assert.equal(metered(timed).tps(0), 40);
  // A server that sends several tokens a chunk: the usage count is used, not the chunks.
  const grouped = []; for (let i = 0; i < 11; i++) grouped.push([1000 + i * 100, word('four tokens here')]);
  assert.equal(metered(grouped).tps(41), 40);
  // Tool-call pieces are writing too.
  const calls = [];
  for (let i = 0; i < 21; i++) calls.push([800 + i * 20, { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '{"a"' } }] } }] }]);
  assert.equal(metered(calls).tps(21), 50);
});

test('no number rather than a wrong one', () => {
  // A reply that came in one piece, or all at once (read again from the server): no time between tokens to measure.
  const burst = []; for (let i = 0; i < 30; i++) burst.push([1200, word('x')]);
  assert.equal(metered(burst).tps(30), 0);
  assert.equal(metered([[0, word('a')], [500, word('b')]], { measure: false }).tps(2), 0, 'a replayed reply is not timed here');
  assert.equal(metered([[1000, word('only')]]).tps(1), 0);
  assert.equal(metered([[0, word('a')], [40, word('b')]]).tps(2), 0, 'under 100 ms is too short to say');
  // Chunks with nothing written (the role, an empty string, the end) are not tokens.
  assert.equal(metered([[0, { choices: [{ index: 0, delta: { role: 'assistant', content: '' } }] }], [900, word('a')], [1000, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]]).tps(1), 0);
  assert.equal(serverDecodeRate({ timings: { prompt_per_second: 2400, prompt_n: 4000, prompt_ms: 1666 } }), 0, 'only the prompt\'s speed: nothing to show');
  assert.equal(serverDecodeRate({}), 0); assert.equal(serverDecodeRate(null), 0);
});

test('the app and the terminal time every server on this PC the same way', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const cli = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
  const body = (src, start) => { const i = src.indexOf(start); assert.ok(i >= 0, start); return src.slice(i, src.indexOf('\n}\n', i)); };
  const openai = body(app, 'async function streamOpenAI(');
  assert.match(openai, /const meter = isLocalModel\(model\) \? speedMeter\(\{ measure: !replay \}\) : null;/, 'servers on this PC are timed; a kept reply read again is not');
  assert.match(openai, /meter\?\.chunk\(j\);/);
  assert.match(openai, /const tps = meter\?\.tps\(m\.usage\?\.completion\);\s*if \(tps && m\.usage\) m\.usage\.tps = tps;/);
  assert.match(app, /m\.usage\.tps \? ` · \$\{m\.usage\.tps\} tok\/s` : ''/, 'the reply shows it');
  assert.match(app, /usageFrom\('ollama', j\)/, 'Ollama\'s own eval_count / eval_duration');
  const cliOpenAi = cli.slice(cli.indexOf('// OpenAI compatible (Chat Completions)'));
  assert.match(cliOpenAi, /const meter = isLocalProvider\(model\.provider\) \? speedMeter\(\) : null;/);
  assert.match(cliOpenAi, /if \(tps && usage\) usage\.tps = tps;/);
});

// --- end to end: the terminal against stand-in servers, the speed kept with the saved reply
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function stand(handler) {
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { handler(req, res, b).catch((e) => { try { res.writeHead(500); res.end(String(e)); } catch { /* sent */ } }); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return `http://127.0.0.1:${srv.address().port}`;
}
const PROMPT_MS = 1200; const GAP_MS = 30; const TOKENS = 21;
const took = {}; // how long the played server really needed: on a busy PC a pause of 30 ms takes 50, and then it does write more slowly
const ENGINES = {
  // Strata: owned_by "strata", llama.cpp's timings with a prompt speed 60 times the writing speed.
  strata: { models: { data: [{ id: 'qwen4-35b', object: 'model', owned_by: 'strata', status: { value: 'loaded' }, max_model_len: 32768 }] }, end: { timings: { prompt_n: 2880, prompt_ms: 1200, prompt_per_second: 2400, predicted_n: TOKENS, predicted_ms: 508.5, predicted_per_second: 41.3 } }, want: 41.3 },
  llamacpp: { models: { data: [{ id: 'gemma-3-4b', object: 'model', owned_by: 'llamacpp' }] }, props: { default_generation_settings: { n_ctx: 16384 }, model_alias: 'gemma-3-4b' }, end: { timings: { prompt_n: 2220, prompt_ms: 1200, prompt_per_second: 1850, predicted_n: TOKENS, predicted_ms: 545.5, predicted_per_second: 38.5 } }, want: 38.5 },
  // LM Studio's OpenAI path and vLLM send no timing: the terminal times them.
  lmstudio: { lm: { data: [{ id: 'qwen3-4b', type: 'llm', state: 'loaded', loaded_context_length: 8192, capabilities: ['tool_use'] }] }, end: {} },
  vllm: { models: { data: [{ id: 'Qwen/Qwen3-4B', object: 'model', owned_by: 'vllm', max_model_len: 8192 }] }, end: {} },
};
async function engine(kind) {
  const e = ENGINES[kind];
  return stand(async (req, res, body) => {
    const send = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.url === '/api/v0/models') return e.lm ? send(200, e.lm) : send(404, { error: 'no' });
    if (req.url === '/v1/models') return send(200, e.models || e.lm);
    if (req.url.startsWith('/props')) return e.props ? send(200, e.props) : send(404, { error: 'no' });
    if (req.url !== '/v1/chat/completions') return send(404, { error: 'no' });
    const p = JSON.parse(body);
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    const chunk = (j) => res.write(`data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', model: p.model, ...j })}\n\n`);
    chunk({ choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] });
    const t0 = Date.now(); await sleep(PROMPT_MS); const t1 = Date.now(); // reading the prompt
    for (let i = 0; i < TOKENS; i++) { if (i) await sleep(GAP_MS); chunk({ choices: [{ index: 0, delta: { content: i ? ` w${i}` : 'Done' }, finish_reason: null }] }); }
    took[kind] = { wait: t1 - t0, write: Date.now() - t1 };
    chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], ...e.end });
    if (p.stream_options?.include_usage) chunk({ choices: [], usage: { prompt_tokens: 2880, completion_tokens: TOKENS, total_tokens: 2880 + TOKENS } });
    res.end('data: [DONE]\n\n');
  });
}
const find = (x, ok) => { if (!x || typeof x !== 'object') return null; if (ok(x)) return x; for (const v of Object.values(x)) { const r = find(v, ok); if (r) return r; } return null; };
async function runCli(kind, url, modelId) {
  const dir = path.join(tmp, kind); const home = path.join(dir, 'home'); const data = path.join(dir, 'data'); const ws = path.join(dir, 'ws');
  for (const d of [home, data, ws]) fs.mkdirSync(d, { recursive: true });
  const id = `local-stand-in-${kind}`;
  // The server's model is the default one (as when it was the last one used in the app).
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: 'http://127.0.0.1:9', projectsSeeded: true, obsidianVault: '', localEngineScan: false, localEngines: [{ name: `Stand-in ${kind}`, url }], defaultModel: { provider: id, name: modelId } }));
  const env = { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'appdata') };
  const out = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'Say done.', '--perm', 'reads', '--max-turns', '1', '--output-format', 'json', '-C', ws], { cwd: ROOT, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = ''; let err = '';
    child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { err += d; });
    const t = setTimeout(() => { child.kill(); resolve({ text, err: `${err}\n[timeout]` }); }, 100000);
    child.on('exit', () => { clearTimeout(t); resolve({ text, err }); });
  });
  const line = out.text.trim().split('\n').reverse().find((l) => l.startsWith('{"type":"result"'));
  assert.ok(line, `${kind}: the run finished\n${out.text.slice(-800)}\n${out.err.slice(-1500)}`);
  const result = JSON.parse(line);
  assert.equal(result.is_error, false, `${kind}: ${result.error || ''}\n${out.err.slice(-1500)}`);
  const saved = JSON.parse(fs.readFileSync(path.join(data, 'sessions', `${result.session_id}.json`), 'utf8'));
  const reply = find(saved, (x) => x.role === 'assistant' && x.usage);
  assert.ok(reply, `${kind}: the saved reply has its usage`);
  return { usage: reply.usage };
}

test('the terminal keeps the writing speed of Strata, llama.cpp, LM Studio and vLLM replies (stand-in servers)', { timeout: 150000 }, async (t) => {
  const urls = {};
  for (const kind of Object.keys(ENGINES)) urls[kind] = await engine(kind);
  const models = { strata: 'qwen4-35b', llamacpp: 'gemma-3-4b', lmstudio: 'qwen3-4b', vllm: 'Qwen/Qwen3-4B' };
  const got = Object.fromEntries(await Promise.all(Object.keys(ENGINES).map(async (kind) => [kind, await runCli(kind, urls[kind], models[kind])])));
  t.diagnostic(Object.entries(got).map(([k, v]) => `${k}=${v.usage.tps} tok/s`).join(', '));
  // Servers that time themselves: exactly their own writing speed, not prompt_per_second.
  assert.equal(got.strata.usage.tps, 41.3, JSON.stringify(got.strata.usage));
  assert.equal(got.llamacpp.usage.tps, 38.5, JSON.stringify(got.llamacpp.usage));
  for (const kind of ['strata', 'llamacpp']) assert.equal(got[kind].usage.completion, TOKENS);
  // Timed by the terminal: 20 tokens after the first, 30 ms apart, about 33 tok/s (Windows timers run a little late,
  // so a range). Counting the 1.2 s prompt wait would give under 12.
  for (const kind of ['lmstudio', 'vllm']) {
    const { wait, write } = took[kind]; const nominal = (TOKENS - 1) / (write / 1000);
    const { tps } = got[kind].usage;
    assert.ok(tps > nominal * 0.5 && tps < nominal * 1.6, `${kind}: ${tps} tok/s, about ${nominal.toFixed(1)} expected`);
    assert.ok(tps > (TOKENS / ((wait + write) / 1000)) * 1.25, `${kind}: the prompt wait is not counted (${tps}, it waited ${wait} ms and wrote for ${write} ms)`);
  }
});
