// Roadmap item 82: the model servers' own timings in /insights.
// Servers on this PC that speak the OpenAI wire report their own numbers at the end of a stream: llama.cpp (also
// inside Strata, llamafile and Jan) sends `timings`, LM Studio sends `stats` + `usage`. The app server's proxy and the
// terminal read them through lib/servertimings.js, and the turn spans behind /insights use the measured numbers
// instead of the clock around the stream. Missing fields stay 0. Every server here is a stand-in on 127.0.0.1 with
// throwaway data folders; nothing touches the user's files or the network. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serverTimingsFromTail } from '../../lib/servertimings.js';
import { createTelemetryStore } from '../../lib/telemetry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-insights-timings-'));
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* busy */ } });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const zero = { loadDurationNs: 0, promptEvalDurationNs: 0, evalDurationNs: 0, promptTokens: 0, completionTokens: 0 };
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
async function stand(handler) {
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { Promise.resolve(handler(req, res, b)).catch((e) => { try { res.writeHead(500); res.end(String(e)); } catch { /* sent */ } }); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return `http://127.0.0.1:${srv.address().port}`;
}

test('llama.cpp / Strata timings: prompt_ms and predicted_ms become the measured durations', () => {
  // The last chunks Strata (llama.cpp inside) sends, in SSE lines.
  const tail = [
    'data: {"id":"c1","choices":[{"index":0,"delta":{"content":"Hi"},"finish_reason":null}]}',
    '',
    'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"timings":{"cache_n":0,"prompt_n":4000,"prompt_ms":1666.7,"prompt_per_token_ms":0.417,"prompt_per_second":2400,"predicted_n":120,"predicted_ms":2905.6,"predicted_per_token_ms":24.21,"predicted_per_second":41.3}}',
    '',
    'data: {"choices":[],"usage":{"prompt_tokens":4000,"completion_tokens":120}}',
    '',
    'data: [DONE]',
    '',
  ].join('\n');
  assert.deepEqual(serverTimingsFromTail(tail), {
    loadDurationNs: 0,
    promptEvalDurationNs: 1666700000,
    evalDurationNs: 2905600000,
    promptTokens: 4000,
    completionTokens: 120,
  });

  // An older llama.cpp without the per-second speeds: the millisecond fields alone.
  const old = 'data: {"choices":[{"index":0,"delta":{}}],"timings":{"prompt_n":900,"prompt_ms":450,"prompt_per_second":2000,"predicted_n":120,"predicted_ms":3000}}\n';
  assert.deepEqual(serverTimingsFromTail(old), {
    loadDurationNs: 0, promptEvalDurationNs: 450000000, evalDurationNs: 3000000000, promptTokens: 900, completionTokens: 120,
  });

  // Only the per-second speeds are given: the counts over the speeds give the milliseconds.
  const speeds = 'data: {"timings":{"prompt_n":2000,"prompt_per_second":2500,"predicted_n":50,"predicted_per_second":25}}\n';
  assert.deepEqual(serverTimingsFromTail(speeds), {
    loadDurationNs: 0, promptEvalDurationNs: 800000000, evalDurationNs: 2000000000, promptTokens: 2000, completionTokens: 50,
  });

  // timings_per_token: the last chunk has the running totals, and it is the one used.
  const perToken = [
    'data: {"choices":[{"delta":{"content":"a"}}],"timings":{"prompt_n":900,"prompt_ms":450,"predicted_n":1,"predicted_ms":50}}',
    'data: {"choices":[{"delta":{"content":"b"}}],"timings":{"prompt_n":900,"prompt_ms":450,"predicted_n":30,"predicted_ms":750}}',
  ].join('\n');
  const got = serverTimingsFromTail(perToken);
  assert.equal(got.evalDurationNs, 750000000);
  assert.equal(got.completionTokens, 30);
  assert.equal(got.promptEvalDurationNs, 450000000);
});

test('LM Studio stats + usage: seconds become nanoseconds, tokens come from usage', () => {
  const tail = [
    'data: {"id":"c1","choices":[{"index":0,"delta":{"content":"Hello"},"finish_reason":null}]}',
    '',
    'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"stats":{"tokens_per_second":52.7,"time_to_first_token":2.5,"generation_time":1.9,"stop_reason":"eosFound"}}',
    '',
    'data: {"choices":[],"usage":{"prompt_tokens":2880,"completion_tokens":97,"total_tokens":2977}}',
    '',
    'data: [DONE]',
    '',
  ].join('\n');
  assert.deepEqual(serverTimingsFromTail(tail), {
    loadDurationNs: 0,
    promptEvalDurationNs: 2500000000,
    evalDurationNs: 1900000000,
    promptTokens: 2880,
    completionTokens: 97,
  });
});

test('Ollama final line still reads as before, and fields a server leaves out stay 0', () => {
  const ollama = '{"message":{"content":"a"},"done":false}\n{"message":{"content":""},"done":true,"load_duration":120000000,"prompt_eval_count":10,"prompt_eval_duration":200000000,"eval_count":4,"eval_duration":300000000}\n';
  assert.deepEqual(serverTimingsFromTail(ollama), {
    loadDurationNs: 120000000, promptEvalDurationNs: 200000000, evalDurationNs: 300000000, promptTokens: 10, completionTokens: 4,
  });

  // No timings at all: every field 0, so the spans keep the time measured around the stream.
  assert.deepEqual(serverTimingsFromTail('data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: [DONE]\n'), zero);
  assert.deepEqual(serverTimingsFromTail('data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":3}}\n'), { ...zero, promptTokens: 12, completionTokens: 3 });
  // Only one field reported: the rest stay 0.
  assert.deepEqual(serverTimingsFromTail('data: {"timings":{"prompt_ms":1000}}\n'), { ...zero, promptEvalDurationNs: 1000000000 });
  // Nonsense, negative or missing numbers are not taken as timings.
  assert.deepEqual(serverTimingsFromTail('data: {"timings":{"prompt_ms":-5,"predicted_n":"many","predicted_per_second":0}}\n'), zero);
  // A tail cut in the middle of an earlier chunk still reads the final chunk cleanly.
  const cut = '":"broken"},"timings":{"predicted_n":1}}\n\ndata: {"timings":{"prompt_n":10,"prompt_ms":50,"predicted_n":5,"predicted_ms":100}}\n';
  assert.deepEqual(serverTimingsFromTail(cut), { loadDurationNs: 0, promptEvalDurationNs: 50000000, evalDurationNs: 100000000, promptTokens: 10, completionTokens: 5 });
  // Empty or missing text.
  assert.deepEqual(serverTimingsFromTail(''), zero);
  assert.deepEqual(serverTimingsFromTail(null), zero);
  assert.deepEqual(serverTimingsFromTail('not json\n{'), zero);
});

test('measured server numbers fill the spans /insights shows, not the wall clock around the stream', async () => {
  const dir = path.join(tmp, 'tel-unit');
  const store = createTelemetryStore(dir);
  const t0 = 1_800_000_000_000;
  store.recordModelTiming('sess-measured', {
    traceId: 'a'.repeat(32),
    turnId: 'turn-1',
    model: 'qwen4-35b',
    provider: 'local-strata',
    startMs: t0,
    firstTokenMs: t0 + 5000, // the whole request took 5 s from outside
    endMs: t0 + 9000,
    loadDurationNs: 120_000_000,
    promptEvalDurationNs: 1_200_000_000,
    evalDurationNs: 508_500_000,
    promptTokens: 2880,
    completionTokens: 21,
  });
  await store.flush();
  const data = store.getSession('sess-measured');
  assert.equal(data.spans.find((s) => s.kind === 'model_load').durationMs, 120);
  const ttft = data.spans.find((s) => s.kind === 'ttft');
  const gen = data.spans.find((s) => s.kind === 'generation');
  assert.equal(ttft.durationMs, 1200, 'the server\'s prompt time, not the 5 s clock around the stream');
  assert.equal(gen.durationMs, 508.5, 'the server\'s predicted time');
  assert.equal(data.summary.avgTtftMs, 1200);
  assert.equal(data.summary.avgGenerationMs, 508.5);
  assert.match(data.textWaterfall, /model\.ttft/);
  assert.match(data.textWaterfall, /1200ms/);
  assert.match(data.textWaterfall, /509ms/);

  // A server that gave no prompt time falls back to the clock to the first token, as before.
  store.recordModelTiming('sess-clock', {
    traceId: 'b'.repeat(32), turnId: 'turn-2', model: 'm', provider: 'openai',
    startMs: t0, firstTokenMs: t0 + 200, endMs: t0 + 900,
  });
  await store.flush();
  const clock = store.getSession('sess-clock');
  assert.equal(clock.spans.find((s) => s.kind === 'ttft').durationMs, 200);
  assert.equal(clock.spans.find((s) => s.kind === 'generation').durationMs, 700);
});

test('the app server keeps the tail of every local provider and the terminal reads the same timings', () => {
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const cli = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
  assert.match(server, /import \{[^}]*\bisLocalProvider\b[^}]*\} from '\.\/lib\/localengines\.js';/);
  assert.match(server, /import \{ serverTimingsFromTail \} from '\.\/lib\/servertimings\.js';/);
  assert.match(server, /if \(telMeta\?\.sessionId && isLocalProvider\(telMeta\.provider\)\) \{\s*tailText = /, 'the tail is kept for Ollama and every local engine');
  assert.match(server, /const reported = isLocalProvider\(telMeta\.provider\) && tailText\s*\? serverTimingsFromTail\(tailText\)/);
  assert.match(server, /telemetry\.recordModelTiming\(telMeta\.sessionId, \{[\s\S]{0,350}\.\.\.reported/);
  assert.match(cli, /import \{ serverTimingsFromTail \} from '\.\/lib\/servertimings\.js';/);
  const openai = cli.slice(cli.indexOf('// OpenAI compatible (Chat Completions)'));
  assert.match(openai, /const meter = isLocalProvider\(model\.provider\) \? speedMeter\(\) : null;/);
  assert.match(openai, /if \(meter\) timingsTail = \(timingsTail \+ JSON\.stringify\(j\) \+ '\\n'\)\.slice\(-4096\);/);
  assert.match(openai, /const reported = meter \? serverTimingsFromTail\(timingsTail\) : null;/);
  assert.match(openai, /promptEvalDurationNs: reported\?\.promptEvalDurationNs \|\| 0/);
  assert.match(openai, /evalDurationNs: reported\?\.evalDurationNs \|\| 0/);
});

test('the app server proxy records llama.cpp and LM Studio timings on the spans /insights reads', { timeout: 60000 }, async (t) => {
  const sseChunk = (res, j) => res.write(`data: ${JSON.stringify(j)}\n\n`);
  const engine = await stand(async (req, res, body) => {
    if (!/\/chat\/completions$/.test(req.url)) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not here"}'); return; }
    const p = JSON.parse(body || '{}');
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    if (p.model === 'llama-3.2-3b') {
      sseChunk(res, { choices: [{ index: 0, delta: { content: 'Done' }, finish_reason: null }] });
      sseChunk(res, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], timings: { prompt_n: 2220, prompt_ms: 1200, prompt_per_second: 1850, predicted_n: 21, predicted_ms: 545.5, predicted_per_second: 38.5 } });
      sseChunk(res, { choices: [], usage: { prompt_tokens: 2220, completion_tokens: 21 } });
    } else if (p.model === 'qwen3-4b') {
      sseChunk(res, { choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: null }] });
      sseChunk(res, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], stats: { tokens_per_second: 52.7, time_to_first_token: 2.5, generation_time: 1.9, stop_reason: 'eosFound' } });
      sseChunk(res, { choices: [], usage: { prompt_tokens: 3000, completion_tokens: 100 } });
    } else {
      await sleep(40); // a server that reports no timings: the clock around the stream still fills the spans
      sseChunk(res, { choices: [{ index: 0, delta: { content: 'Plain' }, finish_reason: null }] });
      sseChunk(res, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
      sseChunk(res, { choices: [], usage: { prompt_tokens: 500, completion_tokens: 10 } });
    }
    res.end('data: [DONE]\n\n');
  });

  const port = await freePort();
  const home = path.join(tmp, 'srv-home'); fs.mkdirSync(home, { recursive: true });
  const dataDir = path.join(tmp, 'srv-data');
  const env = { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: dataDir, COMEDY_PORT: String(port),
    COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0',
    COMEDY_ENGINE_APPS: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'srv-appdata') };
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let errText = ''; child.stderr.on('data', (d) => { errText += d; });
  t.after(() => { try { child.kill(); } catch { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1', 'content-type': 'application/json' };
  let up = false;
  for (const end = Date.now() + 20000; Date.now() < end;) {
    try { if ((await fetch(`${base}/api/info`, { headers: H })).ok) { up = true; break; } } catch { /* not yet */ }
    await sleep(120);
  }
  assert.ok(up, `server did not start: ${errText.slice(-600)}`);

  const put = await fetch(`${base}/api/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ localEngineScan: false, localEngines: [{ name: 'Mock llama', url: engine }, { name: 'Mock LM Studio', url: engine }] }) });
  assert.equal(put.status, 200);

  const ask = async (provider, model, sessionId) => {
    const r = await fetch(`${base}/api/llm/cloud`, {
      method: 'POST',
      headers: { ...H, 'x-comedy-session': sessionId, 'x-comedy-turn': `${sessionId}-turn` },
      body: JSON.stringify({ provider, path: '/chat/completions', payload: { model, stream: true, messages: [{ role: 'user', content: 'hi' }] } }),
    });
    const text = await r.text();
    assert.equal(r.status, 200, text.slice(0, 300));
    const tel = await (await fetch(`${base}/api/telemetry?sessionId=${sessionId}`, { headers: H })).json();
    return { text, tel };
  };

  // llama.cpp (Strata's shape): 1200 ms reading the prompt, 545.5 ms writing 21 tokens.
  const llama = await ask('local-mock-llama', 'llama-3.2-3b', 'timings-llama');
  assert.match(llama.text, /Done/);
  const lTtft = llama.tel.spans.find((s) => s.kind === 'ttft');
  const lGen = llama.tel.spans.find((s) => s.kind === 'generation');
  assert.ok(lTtft && lGen, JSON.stringify(llama.tel.spans));
  assert.equal(lTtft.durationMs, 1200, 'llama.cpp prompt_ms, not the few ms around the stream');
  assert.equal(lGen.durationMs, 545.5, 'llama.cpp predicted_ms');
  assert.match(llama.tel.textWaterfall, /1200ms/);
  assert.match(llama.tel.textWaterfall, /546ms/);

  // LM Studio: time_to_first_token 2.5 s, generation_time 1.9 s.
  const lm = await ask('local-mock-lm-studio', 'qwen3-4b', 'timings-lm');
  assert.match(lm.text, /Hello/);
  assert.equal(lm.tel.spans.find((s) => s.kind === 'ttft').durationMs, 2500);
  assert.equal(lm.tel.spans.find((s) => s.kind === 'generation').durationMs, 1900);
  assert.equal(lm.tel.summary.avgTtftMs, 2500);
  assert.equal(lm.tel.summary.avgGenerationMs, 1900);
  assert.match(lm.tel.textWaterfall, /2500ms/);
  assert.match(lm.tel.textWaterfall, /1900ms/);

  // A local server with no timings: the spans use the time measured around the stream.
  const plain = await ask('local-mock-llama', 'plain-model', 'timings-plain');
  assert.match(plain.text, /Plain/);
  const pTtft = plain.tel.spans.find((s) => s.kind === 'ttft');
  assert.ok(pTtft, JSON.stringify(plain.tel.spans));
  assert.ok(pTtft.durationMs >= 20 && pTtft.durationMs < 1000, `the clock around the stream (about 40 ms), got ${pTtft.durationMs}`);
  assert.ok(plain.tel.spans.find((s) => s.kind === 'generation'), 'a generation span is still recorded');
});

test('the terminal records llama.cpp timings on its turn spans', { timeout: 90000 }, async () => {
  const engine = await stand(async (req, res, body) => {
    const send = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.url === '/api/v0/models') return send(404, { error: 'no' });
    if (req.url === '/v1/models') return send(200, { data: [{ id: 'gemma-3-4b', object: 'model', owned_by: 'llamacpp' }] });
    if (req.url.startsWith('/props')) return send(200, { default_generation_settings: { n_ctx: 16384 }, model_alias: 'gemma-3-4b' });
    if (!/\/chat\/completions$/.test(req.url)) return send(404, { error: 'no' });
    const p = JSON.parse(body || '{}');
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    const chunk = (j) => res.write(`data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', model: p.model, ...j })}\n\n`);
    chunk({ choices: [{ index: 0, delta: { role: 'assistant', content: 'Done.' }, finish_reason: null }] });
    chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], timings: { cache_n: 0, prompt_n: 2220, prompt_ms: 1200, prompt_per_second: 1850, predicted_n: 21, predicted_ms: 545.5, predicted_per_second: 38.5 } });
    if (p.stream_options?.include_usage) chunk({ choices: [], usage: { prompt_tokens: 2220, completion_tokens: 21, total_tokens: 2241 } });
    res.end('data: [DONE]\n\n');
  });

  const dir = path.join(tmp, 'cli');
  const home = path.join(dir, 'home'); const data = path.join(dir, 'data'); const ws = path.join(dir, 'ws');
  for (const d of [home, data, ws]) fs.mkdirSync(d, { recursive: true });
  const id = 'local-stand-in-timings'; // the name "Stand-in timings" becomes this id
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl: 'http://127.0.0.1:9', projectsSeeded: true, obsidianVault: '', localEngineScan: false,
    localEngines: [{ name: 'Stand-in timings', url: engine }],
    defaultModel: { provider: id, name: 'gemma-3-4b' },
  }));
  const env = { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1',
    COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_PLAIN_KEYS: '1',
    COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'appdata') };
  const out = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'Say done.', '--perm', 'reads', '--max-turns', '1', '--output-format', 'json', '-C', ws], { cwd: ROOT, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = ''; let err = '';
    child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { err += d; });
    const tm = setTimeout(() => { child.kill(); resolve({ text, err: `${err}\n[timeout]` }); }, 80000);
    closers.push(() => { try { child.kill(); } catch { /* gone */ } });
    child.on('exit', () => { clearTimeout(tm); resolve({ text, err }); });
  });
  const line = out.text.trim().split('\n').reverse().find((l) => l.startsWith('{"type":"result"'));
  assert.ok(line, `the run finished\n${out.text.slice(-800)}\n${out.err.slice(-1500)}`);
  const result = JSON.parse(line);
  assert.equal(result.is_error, false, `${result.error || ''}\n${out.err.slice(-1500)}`);
  const telFile = path.join(data, 'telemetry', `${result.session_id}.json`);
  let rec = null;
  for (let i = 0; i < 40 && !rec; i++) { try { rec = JSON.parse(fs.readFileSync(telFile, 'utf8')); } catch { await sleep(50); } }
  assert.ok(rec && Array.isArray(rec.spans), `the turn spans were saved (${telFile})`);
  const ttft = rec.spans.find((s) => s.kind === 'ttft');
  const gen = rec.spans.find((s) => s.kind === 'generation');
  assert.ok(ttft && gen, JSON.stringify(rec.spans));
  assert.equal(ttft.durationMs, 1200);
  assert.equal(gen.durationMs, 545.5);
});
