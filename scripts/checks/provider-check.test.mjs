// Roadmap Step 20: the provider check (public/providercheck.js, `comedy providers check`). Its judging, and a real run
// of the CLI against stand-ins for OpenAI, Gemini, OpenRouter, Anthropic and Meta's Responses API
// (fixtures/fake-providers.mjs): streamed text and tool calls, parsed arguments, usage, cached tokens, OpenRouter's
// cost, thinking blocks, and a refused thinking setting sent again without it. The real providers need the user's own
// keys: `comedy providers check`, or Settings → Models & keys → Check providers. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { judgeCheck, checkMessages, pickCheckModel, checkReportText, CHECK_SYSTEM, CHECK_TOOL } from '../../public/providercheck.js';
import { startFakeProviders } from './fixtures/fake-providers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-provcheck-'));
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });

test('the check: messages, model choice, judging and the report', () => {
  assert.ok(CHECK_SYSTEM.length > 4000, 'a start long enough for providers to cache');
  const m2 = checkMessages(2, { id: 'c1', name: 'get_weather', args: { city: 'Paris' } });
  assert.deepEqual(m2.map((m) => m.role), ['system', 'user', 'assistant', 'tool']);
  assert.equal(m2[2].tool_calls[0].function.arguments, '{"city":"Paris"}');
  assert.equal(pickCheckModel('openai', ['gpt-5-pro', 'gpt-5', 'gpt-5-mini']), 'gpt-5-mini');
  assert.equal(pickCheckModel('x', [{ id: 'big-pro' }, { id: 'plain' }]), 'plain');
  const good = judgeCheck({ provider: 'openai', model: 'm', first: { pieces: 3, toolCalls: [{ name: 'get_weather', args: { city: 'Paris' } }], usage: { prompt: 10, completion: 5 } }, second: { text: 'Sunny, 21 °C', usage: { cached: 1536 } }, cost: 0.0012 });
  assert.equal(good.ok, true);
  assert.match(good.rows.find((r) => r.key === 'cached').detail, /1536/);
  const bad = judgeCheck({ provider: 'x', model: 'm', first: { pieces: 0, toolCalls: [], usage: null }, second: null });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.rows.filter((r) => r.ok === false).map((r) => r.key), ['stream', 'toolCall', 'usage', 'answer']);
  assert.equal(judgeCheck({ provider: 'x', model: 'm', error: '401 bad key' }).ok, false);
  assert.match(checkReportText([good, bad]), /PASS {2}openai:m[\s\S]*FAIL {2}x:m[\s\S]*1 of 2 providers passed/);
  assert.equal(CHECK_TOOL.name, 'get_weather');
});

test('the CLI against every wire format: OpenAI, Gemini, OpenRouter, Anthropic, Meta (Responses API)', { timeout: 180000 }, async () => {
  const fake = await startFakeProviders();
  try {
    const base = `http://127.0.0.1:${fake.port}`;
    const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
    const ws = path.join(tmp, 'ws'); fs.mkdirSync(ws, { recursive: true });
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
      projectsSeeded: true, projects: [], defaultWorkspace: ws, autoStartOllama: false, ollamaUrl: 'http://127.0.0.1:9',
      apiKeys: { openai: 'sk-test', google: 'g-test', openrouter: 'or-test', anthropic: 'ant-test', meta: 'meta-test' },
      providerUrls: { openai: `${base}/openai`, google: `${base}/google`, openrouter: `${base}/openrouter`, anthropic: `${base}/anthropic`, meta: `${base}/meta` },
      modelPricing: { 'openai:gpt-5-mini': { input: 0.25, output: 2 } },
    }));
    const run = (args) => new Promise((resolve) => {
      const c = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'providers', 'check', ...args, '--json'], { cwd: ws, env: { ...process.env, COMEDY_DATA: data, COMEDY_PLAIN_KEYS: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs') }, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = ''; let err = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
      c.on('exit', (code) => { const line = out.trim().split('\n').reverse().find((l) => l.startsWith('{"results"')); resolve({ code, results: line ? JSON.parse(line).results : null, out, err }); });
    });
    const r = await run(['openai:gpt-5-mini', 'google:gemini-2.5-flash', 'openrouter:openai/gpt-5-mini', 'anthropic:claude-haiku-4-5', 'meta:muse-spark-1.1', '--effort', 'low']);
    assert.ok(r.results, `no JSON result (exit ${r.code}): ${r.out.slice(-800)} ${r.err.slice(-800)}`);
    const by = Object.fromEntries(r.results.map((x) => [x.provider, x]));
    for (const p of ['openai', 'google', 'openrouter', 'anthropic', 'meta']) {
      assert.equal(by[p]?.ok, true, `${p}: ${JSON.stringify(by[p]?.rows)}`);
    }
    const row = (p, k) => by[p].rows.find((x) => x.key === k).detail;
    assert.match(row('openai', 'toolCall'), /get_weather\(\{"city":"Paris"\}\)/, 'arguments split over chunks are joined');
    assert.match(row('openai', 'cached'), /1536/);
    assert.match(row('google', 'cached'), /1024/);
    assert.match(row('meta', 'cached'), /1280/);
    assert.match(row('anthropic', 'cached'), /1500/);
    assert.match(row('openrouter', 'cost'), /\$0\.000[0-9]/, "OpenRouter's own cost");
    assert.match(row('openai', 'cost'), /\$/, 'a price from Settings');
    assert.match(row('anthropic', 'thinking'), /Thinking: [0-9]+ characters/);
    assert.equal(r.code, 0);
    // The thinking setting goes on the wire as each provider takes it.
    const sent = (url) => fake.requests.filter((q) => q.url === url).map((q) => q.body);
    assert.equal(sent('/openai/chat/completions')[0].reasoning_effort, 'low');
    assert.deepEqual(sent('/openrouter/chat/completions')[0].reasoning, { effort: 'low' });
    assert.equal(sent('/anthropic/v1/messages')[0].thinking.type, 'enabled');
    assert.deepEqual(sent('/meta/responses')[0].reasoning, { effort: 'low' });
    // Anthropic wants a reply's signed thinking block sent back with that reply's tool call when thinking is on.
    const back = sent('/anthropic/v1/messages')[1];
    assert.ok(back.messages.some((m) => m.role === 'assistant' && Array.isArray(m.content) && m.content.some((c) => c.type === 'thinking' && c.signature === 'sig123')), `thinking block not sent back: ${JSON.stringify(back.messages.map((m) => m.content))}`);
    // A model that takes no thinking setting: refused, then sent again without it, and the check says so.
    const r2 = await run(['openai:gpt-4.1-mini', '--effort', 'low']);
    assert.equal(r2.results[0].ok, true, JSON.stringify(r2.results));
    assert.match(r2.results[0].rows.find((x) => x.key === 'thinking').detail, /refused/);
    // No key: a failure that says why, not a crash.
    const r3 = await run(['mistral']);
    assert.equal(r3.results[0].ok, false);
    assert.match(r3.results[0].rows[0].detail, /key/i);
    assert.equal(r3.code, 1);
  } finally { fake.close(); }
});
