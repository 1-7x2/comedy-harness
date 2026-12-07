// Checks for roadmap Steps 20 (multi-provider prompt caching & cache warmer),
// 21 (overflow compact-and-retry, /compact <focus>, subagent compaction, no-cache summaries),
// 22 (virtual model auto-router router:auto, stickiness, offline Ollama fallback),
// and 23 (native PDF visual blocks, audio attachments, lib/extract.js fallback).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  toAnthropic,
  toResponses,
  toOpenAI,
  toGemini,
  resolveWire,
  extractVolatileLines,
  stabilizePrefix,
  isOpenRouterAnthropic,
  promptCacheKey,
  anthropicCache,
  openRouterAnthropicCache,
  applyPromptCache,
  isCacheError,
  stripCache,
  cacheEconomics,
  shouldWarmCache,
  createCacheWarmer,
  buildCacheWarmPayload,
  supportsNativePdf,
  supportsNativeAudio,
  hasNativePdfParts,
  hasNativeAudioParts,
  buildAttachmentParts,
  audioFormat,
  audioMime,
} from '../../public/wire.js';

import {
  SUMMARY_PROMPT,
  summaryPrompt,
  isContextOverflowError,
  isTruncatedResponse,
  planOverflowCompaction,
  usageFrom,
  addModelUsage,
  estimateTokens,
} from '../../public/context.js';

import { VIRTUAL_MODELS } from '../../public/providers.js';

import {
  VIRTUAL_PROVIDER,
  DEFAULT_VIRTUAL_MODEL,
  isVirtualModel,
  parseVirtualRef,
  virtualModelsFromSettings,
  classifyTurn,
  routeTurn,
  createTurnRouter,
  formatRoutedLabel,
} from '../../lib/router.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Minimal valid text PDF (for testing lib/extract.js fallback alongside native PDF blocks).
function sampleTextPdfBuffer(text = 'Quarterly Revenue 42M') {
  const safe = String(text).replace(/[()\\]/g, '\\$&');
  const stream = `BT /F1 12 Tf 72 720 Td (${safe}) Tj ET`;
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n%%EOF\n`,
    'latin1',
  );
}

// Spawn a local mock HTTP server on an ephemeral port and record every request.
function startMockServer(handler) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
    const entry = { method: req.method, url: req.url, headers: req.headers, body };
    requests.push(entry);
    await handler(entry, res, requests.length);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function runCli(args, env = {}) {
  return new Promise((resolve) => {
    const cleanEnv = { ...process.env, ...env };
    delete cleanEnv.NO_COLOR;
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), ...args], {
      cwd: ROOT,
      env: cleanEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.stdin.end();
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

// =========================================================================
// STEP 20 — Multi-provider prompt caching & economics-aware cache warmer
// =========================================================================

test('Step 20: all 4 provider families build correct prompt-caching payloads and respect noCache', () => {
  const msgsDay1 = [
    { role: 'system', content: 'You are Comedy Harness.\nToday: Sun Dec 06 2026\nFollow rules.' },
    { role: 'user', content: 'First question' },
    { role: 'assistant', content: 'First answer' },
    { role: 'user', content: 'Second question' },
  ];
  const msgsDay2 = [
    { role: 'system', content: 'You are Comedy Harness.\nToday: Mon Dec 07 2026\nFollow rules.' },
    { role: 'user', content: 'First question' },
    { role: 'assistant', content: 'First answer' },
    { role: 'user', content: 'Second question' },
  ];

  // 1. Direct Anthropic: ephemeral cache_control on system, last tool, last message block + volatile date moved out
  const a1 = toAnthropic(msgsDay1);
  const aPayload = applyPromptCache('anthropic', {
    model: 'claude-sonnet-4-6',
    system: a1.system,
    tools: [{ name: 'read_file' }, { name: 'edit_file' }],
    messages: a1.messages,
  }, { provider: 'anthropic', name: 'claude-sonnet-4-6' }, { sessionId: 'sess-1' });
  assert.equal(aPayload.system[0].cache_control.type, 'ephemeral');
  assert.ok(!aPayload.system[0].text.includes('Today:'), 'volatile Today line removed from Anthropic static system prefix');
  assert.equal(aPayload.tools[0].cache_control, undefined);
  assert.equal(aPayload.tools[1].cache_control.type, 'ephemeral');
  assert.equal(aPayload.messages.at(-1).content.at(-1).cache_control.type, 'ephemeral');

  // noCache disables Anthropic cache writes (for one-off summary calls)
  const aNoCache = applyPromptCache('anthropic', {
    model: 'claude-sonnet-4-6',
    system: 'Summarize.',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'conv' }] }],
  }, { provider: 'anthropic', name: 'claude-sonnet-4-6' }, { noCache: true });
  assert.equal(typeof aNoCache.system, 'string');
  assert.equal(aNoCache.messages[0].content[0].cache_control, undefined);

  // 2. Anthropic models via OpenRouter: cache_control passthrough on system + last 1-2 messages
  const orModel = { provider: 'openrouter', name: 'anthropic/claude-sonnet-4.6' };
  assert.equal(isOpenRouterAnthropic(orModel), true);
  assert.equal(isOpenRouterAnthropic({ provider: 'openrouter', name: '~anthropic/claude-opus-latest' }), true);
  assert.equal(isOpenRouterAnthropic({ provider: 'openrouter', name: 'openai/gpt-5' }), false);

  const orPayload = applyPromptCache('openai', {
    model: orModel.name,
    messages: msgsDay1.map((m) => ({ ...m })),
  }, orModel, { sessionId: 'sess-or' });
  assert.equal(orPayload.messages[0].content[0].cache_control.type, 'ephemeral');
  assert.ok(!orPayload.messages[0].content[0].text.includes('Today:'), 'volatile line moved out of OpenRouter system prompt');
  assert.equal(orPayload.messages.at(-1).content.at(-1).cache_control.type, 'ephemeral');
  assert.equal(orPayload.messages.at(-2).content.at(-1).cache_control.type, 'ephemeral');
  // stripCache removes OpenRouter cache_control cleanly
  stripCache(orPayload);
  assert.equal(orPayload.messages[0].content[0].cache_control, undefined);

  // OpenRouter with noCache omits cache_control
  const orNoCache = openRouterAnthropicCache({ messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }] }, orModel, { noCache: true });
  assert.equal(typeof orNoCache.messages[0].content, 'string');

  // 3. OpenAI & Responses API: stable prompt_cache_key per session
  const oaiModel = { provider: 'openai', name: 'gpt-5' };
  const key1 = promptCacheKey('chat_abc_123', oaiModel);
  const key2 = promptCacheKey('chat_abc_123', oaiModel);
  assert.equal(key1, key2);
  assert.ok(key1.startsWith('comedy:chat_abc_123'));

  const oaiChat = applyPromptCache('openai', { model: 'gpt-5', messages: msgsDay1.map((m) => ({ ...m })) }, oaiModel, { sessionId: 'chat_abc_123' });
  assert.equal(oaiChat.prompt_cache_key, key1);

  const r1 = toResponses(msgsDay1);
  const r2 = toResponses(msgsDay2);
  const resp1 = applyPromptCache('responses', { model: 'gpt-5', instructions: r1.instructions, input: r1.input }, oaiModel, { sessionId: 'chat_abc_123' });
  const resp2 = applyPromptCache('responses', { model: 'gpt-5', instructions: r2.instructions, input: r2.input }, oaiModel, { sessionId: 'chat_abc_123' });
  assert.equal(resp1.prompt_cache_key, key1);
  assert.equal(resp1.instructions, resp2.instructions, 'Responses static instructions stay byte-identical across days');
  assert.ok(!resp1.instructions.includes('Today:'));
  assert.ok(isCacheError('Unknown parameter: prompt_cache_key'));
  stripCache(resp1);
  assert.equal(resp1.prompt_cache_key, undefined);

  // 4. Gemini implicit-caching-friendly layout & DeepSeek prefix stabilization
  const g1 = toGemini(msgsDay1);
  const g2 = toGemini(msgsDay2);
  assert.equal(g1.system_instruction.parts[0].text, g2.system_instruction.parts[0].text, 'Gemini system_instruction stays byte-identical across days');
  assert.ok(!g1.system_instruction.parts[0].text.includes('Today:'));
  assert.ok(g1.contents.at(-1).parts.some((p) => (p.text || '').includes('Today: Sun Dec 06 2026')));

  const ds1 = applyPromptCache('openai', { model: 'deepseek-v4-pro', messages: msgsDay1.map((m) => ({ ...m })) }, { provider: 'deepseek', name: 'deepseek-v4-pro' });
  const ds2 = applyPromptCache('openai', { model: 'deepseek-v4-pro', messages: msgsDay2.map((m) => ({ ...m })) }, { provider: 'deepseek', name: 'deepseek-v4-pro' });
  assert.equal(ds1.messages[0].content, ds2.messages[0].content, 'DeepSeek static system prefix stays byte-identical across days');
  assert.ok(ds1.messages.at(-1).content.includes('Today: Sun Dec 06 2026'));
  assert.ok(ds2.messages.at(-1).content.includes('Today: Mon Dec 07 2026'));

  // Inline [Today: ...] extraction check
  const ex = extractVolatileLines('Rules here [Today: Sun Dec 06 2026]\nCurrent time: 14:22');
  assert.equal(ex.staticText, 'Rules here');
  assert.equal(ex.volatile.length, 2);
  assert.equal(stabilizePrefix([]).length, 0);
});

test('Step 20: cache warmer economics (shouldWarmCache), timer lifecycle and keepalive payloads', async () => {
  const claude = { provider: 'anthropic', name: 'claude-sonnet-4-6' };
  const gpt4o = { provider: 'openai', name: 'gpt-4o' };
  const gpt5 = { provider: 'openai', name: 'gpt-5' };
  const ollama = { provider: 'ollama', name: 'gemma4:e4b' };

  // Disabled by default
  assert.equal(shouldWarmCache({ enabled: false, model: claude, promptTokens: 20000, idleMs: 260_000 }).reason, 'disabled');
  // Ollama unsupported
  assert.equal(cacheEconomics(ollama), null);
  assert.equal(shouldWarmCache({ enabled: true, model: ollama, promptTokens: 20000, idleMs: 260_000 }).reason, 'unsupported_provider');
  // Too small prefix
  assert.equal(shouldWarmCache({ enabled: true, model: claude, promptTokens: 500, idleMs: 260_000 }).reason, 'below_min_tokens');
  // Too early -> gives waitMs
  const early = shouldWarmCache({ enabled: true, model: claude, promptTokens: 15000, idleMs: 60_000 });
  assert.equal(early.warm, false);
  assert.equal(early.reason, 'too_early');
  assert.equal(early.waitMs, 195_000);
  // Expired -> don't warm
  assert.equal(shouldWarmCache({ enabled: true, model: claude, promptTokens: 15000, idleMs: 310_000 }).reason, 'expired');
  // Worth it on Anthropic 15k prefix right before TTL expiry
  const ok = shouldWarmCache({ enabled: true, model: claude, promptTokens: 15000, idleMs: 260_000, warmCount: 0 });
  assert.equal(ok.warm, true);
  assert.equal(ok.reason, 'worth_it');
  assert.ok(ok.expectedMissCost > ok.refreshCost * 1.2);
  assert.ok(ok.expectedSavings > 0);
  // Negative EV on gpt-4o (50% cache read factor -> refreshing costs more than expected miss)
  const neg = shouldWarmCache({ enabled: true, model: gpt4o, promptTokens: 15000, idleMs: 260_000, warmCount: 0 });
  assert.equal(neg.warm, false);
  assert.equal(neg.reason, 'negative_ev');
  // Positive EV on gpt-5 (10% cache read factor)
  assert.equal(shouldWarmCache({ enabled: true, model: gpt5, promptTokens: 15000, idleMs: 260_000, warmCount: 0 }).warm, true);
  // Max warms cap
  assert.equal(shouldWarmCache({ enabled: true, model: claude, promptTokens: 15000, idleMs: 260_000, warmCount: 2 }).reason, 'max_warms');

  // Timer orchestration with virtual clock
  let t = 1_000_000;
  const timers = [];
  const warmed = [];
  let enabled = true;
  const warmer = createCacheWarmer({
    isEnabled: () => enabled,
    onWarm: async (st, decision) => { warmed.push({ st, decision }); },
    now: () => t,
    setTimer: (fn, delay) => { const h = { fn, delay, cleared: false }; timers.push(h); return h; },
    clearTimer: (h) => { if (h) h.cleared = true; },
  });
  assert.equal(warmer.schedule('s1', { model: claude, promptTokens: 12000, lastAt: t }), true);
  assert.equal(warmer.activeCount(), 1);
  assert.equal(timers.length, 1);
  t += timers[0].delay;
  await timers[0].fn();
  assert.equal(warmed.length, 1);
  assert.equal(warmer.activeCount(), 1, 'schedules one follow-up warm');
  warmer.cancel('s1');
  assert.equal(warmer.activeCount(), 0);
  enabled = false;
  assert.equal(warmer.schedule('s1', { model: claude, promptTokens: 12000, lastAt: t }), false);

  // Keepalive payloads for all 4 wires
  const baseMsgs = [{ role: 'system', content: 'Sys' }, { role: 'user', content: 'Hi' }];
  const wA = buildCacheWarmPayload('anthropic', claude, baseMsgs, [], { sessionId: 's1' });
  assert.equal(wA.path, '/v1/messages');
  assert.equal(wA.payload.max_tokens, 1);
  assert.equal(wA.payload.system[0].cache_control.type, 'ephemeral');

  const wR = buildCacheWarmPayload('responses', gpt5, baseMsgs, [], { sessionId: 's1' });
  assert.equal(wR.path, '/responses');
  assert.equal(wR.payload.max_output_tokens, 16);
  assert.ok(wR.payload.prompt_cache_key);

  const wG = buildCacheWarmPayload('gemini', { provider: 'google', name: 'gemini-2.5-flash' }, baseMsgs, [], { sessionId: 's1' });
  assert.match(wG.path, /^\/models\/gemini-2\.5-flash:generateContent$/);
  assert.equal(wG.payload.generationConfig.maxOutputTokens, 1);

  const wO = buildCacheWarmPayload('openai', { provider: 'openrouter', name: 'anthropic/claude-sonnet-4.6' }, baseMsgs, [], { sessionId: 's1' });
  assert.equal(wO.path, '/chat/completions');
  assert.equal(wO.payload.max_tokens, 1);
  assert.equal(wO.payload.messages[0].content[0].cache_control.type, 'ephemeral');
});

test('Step 20: usageFrom parses cached tokens for all provider families and addModelUsage tracks per physical model', () => {
  assert.deepEqual(usageFrom('anthropic', { input_tokens: 100, cache_read_input_tokens: 4500, cache_creation_input_tokens: 400, output_tokens: 80 }), { prompt: 5000, completion: 80, cached: 4500 });
  assert.deepEqual(usageFrom('openai', { prompt_tokens: 5000, completion_tokens: 80, prompt_tokens_details: { cached_tokens: 4000 }, cost: 0.0042 }), { prompt: 5000, completion: 80, cached: 4000, cost: 0.0042 });
  assert.deepEqual(usageFrom('openai', { prompt_tokens: 5000, completion_tokens: 80, cache_read_input_tokens: 3500 }), { prompt: 5000, completion: 80, cached: 3500 });
  assert.deepEqual(usageFrom('openai', { prompt_tokens: 5000, completion_tokens: 80, prompt_cache_hit_tokens: 4200 }), { prompt: 5000, completion: 80, cached: 4200 });
  assert.deepEqual(usageFrom('responses', { input_tokens: 3000, output_tokens: 50, input_tokens_details: { cached_tokens: 2400 } }), { prompt: 3000, completion: 50, cached: 2400 });
  assert.deepEqual(usageFrom('gemini', { promptTokenCount: 6000, candidatesTokenCount: 150, thoughtsTokenCount: 50, cachedContentTokenCount: 5000 }), { prompt: 6000, completion: 200, cached: 5000 });

  let by = addModelUsage({}, { provider: 'anthropic', name: 'claude-haiku-4-5' }, { prompt: 1000, completion: 50, cached: 800 });
  by = addModelUsage(by, { provider: 'anthropic', name: 'claude-sonnet-4-6' }, { prompt: 4000, completion: 200, cached: 3000 });
  assert.equal(by['anthropic:claude-haiku-4-5'].cached, 800);
  assert.equal(by['anthropic:claude-sonnet-4-6'].prompt, 4000);
});

// =========================================================================
// STEP 21 — /compact <focus>, overflow detection, truncation & compaction
// =========================================================================

test('Step 21: summaryPrompt(focus), overflow/truncation detection and overflow compaction planning', () => {
  assert.equal(summaryPrompt(''), SUMMARY_PROMPT);
  const focused = summaryPrompt('keep all SQL migration filenames and error codes');
  assert.ok(focused.startsWith(SUMMARY_PROMPT));
  assert.ok(focused.includes('keep all SQL migration filenames and error codes'));

  // Provider context-length-exceeded errors (OpenAI, Anthropic, Gemini, Ollama, llama.cpp, vLLM)
  const positives = [
    Object.assign(new Error('This model\'s maximum context length is 8192 tokens.'), { status: 400 }),
    { code: 'context_length_exceeded', message: 'too long' },
    new Error('prompt is too long: 210450 tokens > 200000 maximum'),
    new Error('The input token count (1050000) exceeds the maximum number of tokens allowed (1048576).'),
    new Error('Ollama: prompt too long for num_ctx 8192'),
    new Error('request exceeds the context size (n_ctx = 4096)'),
    new Error('Please reduce the length of the messages or completion.'),
  ];
  for (const err of positives) assert.equal(isContextOverflowError(err), true, `expected overflow for: ${err.message}`);

  // Non-overflow errors must NOT trigger overflow recovery
  const negatives = [
    Object.assign(new Error('Rate limit reached for tokens per minute (TPM)'), { status: 429 }),
    new Error('quota exceeded for your account'),
    new Error('max_tokens: 16384 > 8192, which is the maximum allowed'),
    new Error('Invalid API key'),
  ];
  for (const err of negatives) assert.equal(isContextOverflowError(err), false, `unexpected overflow for: ${err.message}`);

  // Truncated response detection
  assert.equal(isTruncatedResponse('length', []), true);
  assert.equal(isTruncatedResponse('max_tokens', []), true);
  assert.equal(isTruncatedResponse('MAX_OUTPUT_TOKENS', []), true);
  assert.equal(isTruncatedResponse('length', [{ id: '1', name: 'read_file' }]), false, 'tool calls present -> not a plain truncation');
  assert.equal(isTruncatedResponse('stop', []), false);
  assert.equal(isTruncatedResponse('end_turn', []), false);

  // Aggressive overflow plan folds even when keepSteps needs lowering, never folding last user
  const items = [
    { role: 'user', tokens: 200 },
    { role: 'assistant', calls: ['c1'], tokens: 100 },
    { role: 'tool', callId: 'c1', tokens: 3000 },
    { role: 'assistant', calls: ['c2'], tokens: 100 },
    { role: 'tool', callId: 'c2', tokens: 3000 },
  ];
  const plan = planOverflowCompaction(items, { keepSteps: 2 });
  assert.ok(plan.fold.length > 0);
  assert.ok(!plan.fold.includes(0), 'latest user message never folded');

  // estimateTokens counts PDF and audio blobs as bounded tokens, not raw base64 length
  const bigBase64 = 'A'.repeat(300_000);
  const est = estimateTokens([{ role: 'user', content: [{ type: 'document', mime: 'application/pdf', data: bigBase64 }, { type: 'audio', format: 'mp3', data: bigBase64 }] }]);
  assert.ok(est < 10_000, `expected bounded multimodal estimate, got ${est}`);
});

// =========================================================================
// STEP 22 — Virtual models & smart per-turn auto-router (lib/router.js)
// =========================================================================

test('Step 22: router:auto catalog, signal classification, user rules, offline Ollama fallback & stickiness', () => {
  assert.ok(VIRTUAL_MODELS.some((m) => m.provider === 'router' && m.name === 'auto'));
  assert.equal(isVirtualModel('router:auto'), true);
  assert.equal(isVirtualModel(DEFAULT_VIRTUAL_MODEL), true);
  assert.equal(isVirtualModel({ provider: 'openai', name: 'gpt-5' }), false);
  assert.equal(parseVirtualRef('router:budget'), 'budget');

  const candidates = [
    { provider: 'anthropic', name: 'claude-haiku-4-5', caps: ['completion', 'tools', 'vision', 'thinking'], ctx: 200000 },
    { provider: 'anthropic', name: 'claude-sonnet-4-6', caps: ['completion', 'tools', 'vision', 'thinking'], ctx: 1000000 },
    { provider: 'google', name: 'gemini-2.5-flash', caps: ['completion', 'tools', 'vision', 'thinking'], ctx: 1048576 },
    { provider: 'deepseek', name: 'deepseek-v4-pro', caps: ['completion', 'tools', 'thinking'], ctx: 1000000 },
    { provider: 'ollama', name: 'gemma4:e4b', caps: ['completion', 'tools', 'vision', 'thinking'], ctx: 32768 },
  ];

  // Quick question -> fast model + effort off
  const quick = routeTurn({ text: 'what is the capital of France?', mode: 'chat', candidates, online: true });
  assert.equal(quick.signals.isQuick, true);
  assert.equal(quick.effort, 'off');
  assert.match(quick.name, /haiku|flash|e4b/i);

  // Heavy coding prompt -> strong model + medium/high effort
  const coding = routeTurn({
    text: 'Refactor server.js to fix the race condition in the database migration endpoint and add unit tests for the stack trace error.',
    mode: 'agent',
    candidates,
    online: true,
  });
  assert.equal(coding.signals.isCoding, true);
  assert.equal(coding.name, 'claude-sonnet-4-6');
  assert.ok(['medium', 'high'].includes(coding.effort));

  // Vision attachment -> vision-capable model (not deepseek-v4-pro which has no vision)
  const vis = routeTurn({
    text: 'What is shown in this chart?',
    attachments: [{ kind: 'image', name: 'chart.png' }],
    mode: 'agent',
    candidates: [candidates[3], candidates[2]], // deepseek (no vision) vs gemini (vision)
    online: true,
  });
  assert.equal(vis.signals.needsVision, true);
  assert.equal(vis.name, 'gemini-2.5-flash');

  // Audio attachment -> native audio model (Gemini)
  const aud = routeTurn({
    text: 'Transcribe this voice memo',
    attachments: [{ kind: 'audio', name: 'memo.mp3' }],
    mode: 'agent',
    candidates,
    online: true,
  });
  assert.equal(aud.signals.needsAudio, true);
  assert.equal(aud.name, 'gemini-2.5-flash');

  // Offline -> falls back strictly to local Ollama model
  const off = routeTurn({
    text: 'Refactor server.js and run unit tests',
    mode: 'agent',
    candidates,
    online: false,
  });
  assert.equal(off.provider, 'ollama');
  assert.equal(off.name, 'gemma4:e4b');
  assert.equal(off.offlineFallback, true);

  // User-configurable rules & custom virtual models in settings.virtualModels
  const settings = {
    virtualModels: {
      auto: {
        fast: { model: 'anthropic:claude-haiku-4-5', effort: 'off' },
        rules: [{ when: { regex: 'postgres|sql', mode: 'agent' }, model: 'deepseek:deepseek-v4-pro', effort: 'high', reason: 'sql expert' }],
      },
      cheap: { label: 'Cheap Router', default: 'anthropic:claude-haiku-4-5' },
    },
  };
  const vList = virtualModelsFromSettings(settings);
  assert.ok(vList.some((v) => v.provider === VIRTUAL_PROVIDER && v.name === 'cheap'));

  const sqlPick = routeTurn({ text: 'Write a postgres query', mode: 'agent', candidates, online: true, settings });
  assert.equal(sqlPick.provider, 'deepseek');
  assert.equal(sqlPick.name, 'deepseek-v4-pro');
  assert.equal(sqlPick.effort, 'high');
  assert.equal(sqlPick.reason, 'sql expert');

  const fastSlot = routeTurn({ text: '2 + 2', mode: 'chat', candidates, online: true, settings });
  assert.equal(fastSlot.name, 'claude-haiku-4-5');
  assert.equal(fastSlot.effort, 'off');

  // Sticky turn router: tool follow-ups & retries keep the exact initial physical model
  const turnRouter = createTurnRouter();
  const first = turnRouter.resolve({ text: 'Fix bug in app.js', mode: 'agent', candidates, online: true });
  const followUp = turnRouter.resolve({ text: '2 + 2', mode: 'chat', candidates, online: false });
  assert.equal(followUp.sticky, true);
  assert.equal(followUp.provider, first.provider);
  assert.equal(followUp.name, first.name);
  assert.equal(formatRoutedLabel(first), `auto \u2192 ${first.name}`);
  turnRouter.reset();
  assert.equal(turnRouter.current(), null);

  // classifyTurn long message check
  assert.equal(classifyTurn({ text: 'word '.repeat(250), mode: 'chat' }).isLong, true);
});

// =========================================================================
// STEP 23 — Native multimodal payloads (PDF visual blocks + Audio)
// =========================================================================

test('Step 23: native PDF & audio capability detection, wire encoding and text fallback', () => {
  const claude = { provider: 'anthropic', name: 'claude-sonnet-4-6', wire: 'anthropic' };
  const gemini = { provider: 'google', name: 'gemini-2.5-flash', wire: 'openai' };
  const gpt5 = { provider: 'openai', name: 'gpt-5', wire: 'openai' };
  const gptAudio = { provider: 'openai', name: 'gpt-4o-audio-preview', wire: 'openai' };
  const ollama = { provider: 'ollama', name: 'gemma4:e4b' };
  const deepseek = { provider: 'deepseek', name: 'deepseek-v4-pro', wire: 'openai' };

  assert.equal(supportsNativePdf(claude), true);
  assert.equal(supportsNativePdf(gemini), true);
  assert.equal(supportsNativePdf(gpt5), true);
  assert.equal(supportsNativePdf(ollama), false);
  assert.equal(supportsNativePdf(deepseek), false);

  assert.equal(supportsNativeAudio(gemini), true);
  assert.equal(supportsNativeAudio(gptAudio), true);
  assert.equal(supportsNativeAudio(claude), false);
  assert.equal(supportsNativeAudio(ollama), false);
  assert.equal(audioFormat('audio/wav', 'clip.wav'), 'wav');
  assert.equal(audioMime('voice.mp3'), 'audio/mpeg');

  const pdfAtt = { kind: 'pdf', name: 'report.pdf', mime: 'application/pdf', data: 'JVBERi0xLjQK', text: 'Extracted fallback text' };
  const audioAtt = { kind: 'audio', name: 'note.mp3', mime: 'audio/mpeg', format: 'mp3', data: 'SUQzBAAAAAA=' };

  // Anthropic native PDF block
  const antBuilt = buildAttachmentParts([pdfAtt], claude, 'anthropic');
  assert.equal(antBuilt.parts.length, 1);
  assert.equal(antBuilt.textNotes.length, 0);
  const antMsgs = [{ role: 'user', content: [{ type: 'text', text: 'Read chart' }, ...antBuilt.parts] }];
  assert.equal(hasNativePdfParts(antMsgs), true);
  const antWire = toAnthropic(antMsgs);
  assert.deepEqual(antWire.messages[0].content[1], {
    type: 'document',
    source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0xLjQK' },
    title: 'report.pdf',
  });

  // OpenAI Responses native PDF input_file + automatic resolveWire switch to 'responses'
  const oaiBuilt = buildAttachmentParts([pdfAtt], gpt5, 'openai');
  const oaiMsgs = [{ role: 'user', content: [{ type: 'text', text: 'Inspect PDF' }, ...oaiBuilt.parts] }];
  assert.equal(resolveWire(gpt5, oaiMsgs, 'openai'), 'responses');
  const respWire = toResponses(oaiMsgs);
  assert.deepEqual(respWire.input[0].content[1], {
    type: 'input_file',
    filename: 'report.pdf',
    file_data: 'data:application/pdf;base64,JVBERi0xLjQK',
  });

  // Gemini native PDF + audio inline_data + automatic resolveWire switch to 'gemini'
  const gemBuilt = buildAttachmentParts([pdfAtt, audioAtt], gemini, 'openai');
  assert.equal(gemBuilt.parts.length, 2);
  const gemMsgs = [{ role: 'user', content: [{ type: 'text', text: 'Review both' }, ...gemBuilt.parts] }];
  assert.equal(hasNativeAudioParts(gemMsgs), true);
  assert.equal(resolveWire(gemini, gemMsgs, 'openai'), 'gemini');
  const gemWire = toGemini(gemMsgs, [{ name: 'read_file', description: 'Read file', parameters: { type: 'object', additionalProperties: false, properties: { path: { type: 'string' } } } }]);
  assert.deepEqual(gemWire.contents[0].parts[1], { inline_data: { mime_type: 'application/pdf', data: 'JVBERi0xLjQK' } });
  assert.deepEqual(gemWire.contents[0].parts[2], { inline_data: { mime_type: 'audio/mpeg', data: 'SUQzBAAAAAA=' } });
  assert.equal(gemWire.tools[0].functionDeclarations[0].parameters.additionalProperties, undefined);

  // OpenAI audio model -> Chat Completions input_audio block
  const oaiAudBuilt = buildAttachmentParts([audioAtt], gptAudio, 'openai');
  const oaiAudMsgs = [{ role: 'user', content: [{ type: 'text', text: 'Listen' }, ...oaiAudBuilt.parts] }];
  assert.equal(resolveWire(gptAudio, oaiAudMsgs, 'openai'), 'openai');
  const oaiAudWire = toOpenAI(oaiAudMsgs, gptAudio);
  assert.deepEqual(oaiAudWire[0].content[1], { type: 'input_audio', input_audio: { data: 'SUQzBAAAAAA=', format: 'mp3' } });

  // Non-PDF/non-audio model (Ollama / DeepSeek) -> lib/extract.js text fallback
  const localBuilt = buildAttachmentParts([pdfAtt, audioAtt], ollama);
  assert.equal(localBuilt.parts.length, 0);
  assert.equal(localBuilt.textNotes.length, 2);
  assert.ok(localBuilt.textNotes[0].includes('Extracted fallback text'));
  assert.ok(localBuilt.textNotes[1].includes('not supported by this model'));
});

// =========================================================================
// END-TO-END MOCK SERVER TESTS (overflow recovery, sticky router, PDF/audio)
// =========================================================================

test('Step 21 + 20 E2E: CLI recovers from mock context_length_exceeded by compacting (no cache write on summary) and retrying once', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-g4b-overflow-'));
  const dataDir = path.join(tmp, 'data');
  const ws = path.join(tmp, 'ws');
  fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });

  const mock = await startMockServer(async (req, res, callNum) => {
    // Call 1: return context_length_exceeded overflow error
    if (callNum === 1) {
      res.writeHead(400, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({
        error: { code: 'context_length_exceeded', message: 'This model\'s maximum context length is 8192 tokens. Please reduce the length of the messages.' },
      }));
    }
    // Call 2: automatic compaction summary call -> verify NO prompt_cache_key written
    if (callNum === 2) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '- Goals: finish test.\n- Current state: earlier turns summarized cleanly.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 400, completion_tokens: 30 } })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    // Call 3: retried main turn after compaction
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Overflow recovered cleanly!' }, finish_reason: 'stop' }], usage: { prompt_tokens: 600, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 300 } } })}\n\n`);
    res.write('data: [DONE]\n\n');
    return res.end();
  });

  t.after(async () => {
    await mock.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  // Seed settings pointing OpenAI at the mock server
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    apiKeys: { openai: 'test-key' },
    providerUrls: { openai: mock.url },
    ollamaUrl: 'http://127.0.0.1:1',
    defaultModel: { provider: 'openai', name: 'gpt-5' },
  }), 'utf8');

  // Seed a prior session with 2 earlier turns so overflow compaction has older turns to fold
  const sessionId = 'sess-overflow-1';
  fs.writeFileSync(path.join(dataDir, 'sessions', `${sessionId}.json`), JSON.stringify({
    id: sessionId,
    title: 'Long chat',
    workspace: ws,
    model: { provider: 'openai', name: 'gpt-5' },
    mode: 'chat',
    messages: [
      { id: 'u1', role: 'user', content: `Earlier turn one: ${'alpha '.repeat(400)}`, ts: 1 },
      { id: 'a1', role: 'assistant', content: `Reply one: ${'beta '.repeat(400)}`, ts: 2 },
      { id: 'u2', role: 'user', content: `Earlier turn two: ${'gamma '.repeat(400)}`, ts: 3 },
      { id: 'a2', role: 'assistant', content: `Reply two: ${'delta '.repeat(400)}`, ts: 4 },
    ],
  }), 'utf8');

  const r = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--resume', sessionId, '--model', 'openai:gpt-5', '--output-format', 'json', 'Continue now'], { COMEDY_DATA: dataDir });
  assert.equal(r.code, 0, `CLI exited ${r.code}: stderr=${r.stderr}`);
  const out = JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(out.is_error, false);
  assert.equal(out.result, 'Overflow recovered cleanly!');
  assert.equal(mock.requests.length, 3, 'expected 3 calls: overflow -> summary -> retry');
  // Call 1 had prompt_cache_key; Call 2 (summary) MUST NOT have prompt_cache_key; Call 3 has compacted messages + summary
  assert.ok(mock.requests[0].body.prompt_cache_key, 'normal turn sets prompt_cache_key');
  assert.equal(mock.requests[1].body.prompt_cache_key, undefined, 'summary call must not write prompt cache');
  assert.ok(mock.requests[2].body.messages.length < mock.requests[0].body.messages.length, 'retried request has fewer messages after compaction');
  assert.ok(mock.requests[2].body.messages[0].content.includes('earlier turns summarized cleanly'), 'retried system prompt carries compacted summary');
});

test('Step 21 E2E: CLI recovers from truncated finish_reason="length" (no tool call) via one compaction + retry, and supports /compact <focus>', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-g4b-trunc-'));
  const dataDir = path.join(tmp, 'data');
  const ws = path.join(tmp, 'ws');
  fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });

  const mock = await startMockServer(async (req, res, callNum) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    // Call 1: truncated reply with finish_reason="length" and no tool calls
    if (callNum === 1) {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Half cut off...' }, finish_reason: 'length' }], usage: { prompt_tokens: 7500, completion_tokens: 600 } })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    // Call 2: auto compaction summary call (no prompt_cache_key)
    if (callNum === 2) {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '- Summary: earlier discussion folded due to length truncation.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 500, completion_tokens: 25 } })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    // Call 3: retried full answer after compaction
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Complete answer after length recovery.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 700, completion_tokens: 20 } })}\n\n`);
    res.write('data: [DONE]\n\n');
    return res.end();
  });

  t.after(async () => {
    await mock.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    apiKeys: { openai: 'test-key' },
    providerUrls: { openai: mock.url },
    ollamaUrl: 'http://127.0.0.1:1',
    defaultModel: { provider: 'openai', name: 'gpt-5' },
  }), 'utf8');

  const sessionId = 'sess-trunc-1';
  fs.writeFileSync(path.join(dataDir, 'sessions', `${sessionId}.json`), JSON.stringify({
    id: sessionId,
    title: 'Truncated chat',
    workspace: ws,
    model: { provider: 'openai', name: 'gpt-5' },
    mode: 'chat',
    messages: [
      { id: 'u1', role: 'user', content: `Turn 1: ${'foo '.repeat(300)}`, ts: 1 },
      { id: 'a1', role: 'assistant', content: `Ans 1: ${'bar '.repeat(300)}`, ts: 2 },
    ],
  }), 'utf8');

  const r = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--resume', sessionId, '--model', 'openai:gpt-5', '--output-format', 'json', 'Finish it'], { COMEDY_DATA: dataDir });
  assert.equal(r.code, 0, `CLI exited ${r.code}: stderr=${r.stderr}`);
  const out = JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(out.result, 'Complete answer after length recovery.');
  assert.equal(mock.requests.length, 3, 'truncated -> summary -> retry');
  assert.equal(mock.requests[1].body.prompt_cache_key, undefined, 'no prompt cache write on summary call');

  // Verify interactive REPL /compact <focus> passes focus into SUMMARY_PROMPT without cache writes
  const focusMock = await startMockServer(async (req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '- Preserved migration 0042_users.sql and error E_CONN.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 200, completion_tokens: 20 } })}\n\n`);
    res.write('data: [DONE]\n\n');
    return res.end();
  });
  t.after(() => focusMock.close());
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    apiKeys: { openai: 'test-key' },
    providerUrls: { openai: focusMock.url },
    ollamaUrl: 'http://127.0.0.1:1',
    defaultModel: { provider: 'openai', name: 'gpt-5' },
  }), 'utf8');

  const replOut = await new Promise((resolve) => {
    const cleanEnv = { ...process.env, COMEDY_DATA: dataDir };
    delete cleanEnv.NO_COLOR;
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), '--bare', '--mode', 'chat', '--dir', ws, '--resume', sessionId, '--model', 'openai:gpt-5'], {
      cwd: ROOT, env: cleanEnv, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.stdin.write('/compact keep migration 0042_users.sql\n/exit\n');
    child.stdin.end();
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  assert.equal(replOut.code, 0, replOut.stderr);
  assert.equal(focusMock.requests.length, 1);
  assert.ok(focusMock.requests[0].body.messages[0].content.includes('keep migration 0042_users.sql'), '/compact <focus> forwarded into SUMMARY_PROMPT');
  assert.equal(focusMock.requests[0].body.prompt_cache_key, undefined, '/compact summary call does not write prompt cache');
});

test('Step 22 + 23 E2E: CLI sticky router:auto + native PDF/audio wires and local/DeepSeek fallback', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-g4b-e2e-'));
  const dataDir = path.join(tmp, 'data');
  const ws = path.join(tmp, 'ws');
  fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });

  const pdfPath = path.join(ws, 'chart.pdf');
  const audioPath = path.join(ws, 'memo.mp3');
  fs.writeFileSync(pdfPath, sampleTextPdfBuffer('Revenue Q4 is 99M'));
  fs.writeFileSync(audioPath, Buffer.from('ID3fakeaudiobytes'));
  fs.writeFileSync(path.join(ws, 'hello.txt'), 'hi');

  const mock = await startMockServer(async (req, res) => {
    // Anthropic native PDF
    if (req.url === '/v1/messages') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ type: 'message_start', message: { usage: { input_tokens: 100, cache_read_input_tokens: 80, output_tokens: 0 } } })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Anthropic saw PDF.' } })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 12 } })}\n\n`);
      return res.end();
    }
    // OpenAI Responses native PDF
    if (req.url === '/responses') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ type: 'response.output_text.delta', delta: 'Responses saw PDF.' })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 200, output_tokens: 10, input_tokens_details: { cached_tokens: 100 } } } })}\n\n`);
      return res.end();
    }
    // Gemini native PDF + audio
    if (req.url.startsWith('/models/') && req.url.includes(':streamGenerateContent')) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Gemini saw PDF and audio.' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 15, cachedContentTokenCount: 200 } })}\n\n`);
      return res.end();
    }
    // OpenAI Chat Completions (DeepSeek fallback + sticky router tool call test)
    if (req.url === '/chat/completions') {
      const msgs = req.body?.messages || [];
      const hasToolResult = msgs.some((m) => m.role === 'tool');
      if (req.body?.tools?.length && !hasToolResult && JSON.stringify(msgs).includes('STICKY_TOOL_TEST')) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'read_file', arguments: '{"path":"hello.txt"}' } }] }, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 120, completion_tokens: 20 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: hasToolResult ? 'Sticky tool turn complete.' : 'DeepSeek text fallback OK.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 150, completion_tokens: 15, prompt_cache_hit_tokens: 100 } })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    res.writeHead(404);
    res.end();
  });

  t.after(async () => {
    await mock.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    apiKeys: { anthropic: 'k-ant', openai: 'k-oai', google: 'k-gem', deepseek: 'k-ds' },
    providerUrls: { anthropic: mock.url, openai: mock.url, google: `${mock.url}/openai`, deepseek: mock.url },
    ollamaUrl: 'http://127.0.0.1:1',
    virtualModels: {
      auto: { coding: 'deepseek:deepseek-v4-pro', fast: 'anthropic:claude-haiku-4-5' },
    },
  }), 'utf8');

  // 1. Anthropic native PDF document block
  const rAnt = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--model', 'anthropic:claude-sonnet-4-6', '--attach', pdfPath, '--output-format', 'json', 'Summarize PDF'], { COMEDY_DATA: dataDir });
  assert.equal(rAnt.code, 0, rAnt.stderr);
  const antReq = mock.requests.find((x) => x.url === '/v1/messages');
  assert.ok(antReq, 'Anthropic endpoint hit');
  const antDoc = antReq.body.messages.flatMap((m) => m.content || []).find((b) => b.type === 'document');
  assert.equal(antDoc?.source?.media_type, 'application/pdf');
  assert.equal(antReq.body.system[0].cache_control.type, 'ephemeral');

  // 2. OpenAI Responses native PDF input_file + prompt_cache_key
  const rOai = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--model', 'openai:gpt-5', '--attach', pdfPath, '--output-format', 'json', 'Summarize PDF'], { COMEDY_DATA: dataDir });
  assert.equal(rOai.code, 0, rOai.stderr);
  const respReq = mock.requests.find((x) => x.url === '/responses');
  assert.ok(respReq, 'OpenAI Responses endpoint hit for native PDF');
  const respFile = respReq.body.input.flatMap((x) => (Array.isArray(x.content) ? x.content : [])).find((c) => c.type === 'input_file');
  assert.equal(respFile?.filename, 'chart.pdf');
  assert.ok(respFile?.file_data.startsWith('data:application/pdf;base64,'));
  assert.ok(respReq.body.prompt_cache_key);

  // 3. Gemini native PDF + audio inline_data with x-goog-api-key
  const rGem = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--model', 'google:gemini-2.5-flash', '--attach', pdfPath, '--attach', audioPath, '--output-format', 'json', 'Summarize both'], { COMEDY_DATA: dataDir });
  assert.equal(rGem.code, 0, rGem.stderr);
  const gemReq = mock.requests.find((x) => x.url.includes(':streamGenerateContent'));
  assert.ok(gemReq, 'Gemini native endpoint hit for PDF + audio');
  assert.equal(gemReq.headers['x-goog-api-key'], 'k-gem');
  const gemParts = gemReq.body.contents.flatMap((c) => c.parts || []);
  assert.ok(gemParts.some((p) => p.inline_data?.mime_type === 'application/pdf'));
  assert.ok(gemParts.some((p) => p.inline_data?.mime_type === 'audio/mpeg'));

  // 4. DeepSeek non-PDF model -> lib/extract.js text fallback
  const rDs = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--model', 'deepseek:deepseek-v4-pro', '--attach', pdfPath, '--output-format', 'json', 'Summarize PDF'], { COMEDY_DATA: dataDir });
  assert.equal(rDs.code, 0, rDs.stderr);
  const dsReq = mock.requests.find((x) => x.url === '/chat/completions' && x.body.model === 'deepseek-v4-pro');
  assert.ok(dsReq);
  assert.ok(JSON.stringify(dsReq.body.messages).includes('Revenue Q4 is 99M'), 'lib/extract.js extracted text sent as fallback');
  assert.ok(!JSON.stringify(dsReq.body.messages).includes('"type":"document"'));

  // 5. Sticky router:auto across tool call + follow-up, recording physical model on assistant message
  const beforeCount = mock.requests.length;
  const rRoute = await runCli(['run', '--bare', '--mode', 'agent', '--perm', 'reads', '--dir', ws, '--model', 'router:auto', '--session-id', 'sess-route-1', '--output-format', 'json', 'STICKY_TOOL_TEST refactor hello.txt code and fix bug'], { COMEDY_DATA: dataDir });
  assert.equal(rRoute.code, 0, rRoute.stderr);
  const routeReqs = mock.requests.slice(beforeCount).filter((x) => x.url === '/chat/completions');
  assert.equal(routeReqs.length, 2, 'tool call + follow-up both sent');
  assert.equal(routeReqs[0].body.model, 'deepseek-v4-pro');
  assert.equal(routeReqs[1].body.model, 'deepseek-v4-pro', 'tool follow-up stays sticky to initial physical model');
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'sessions', 'sess-route-1.json'), 'utf8'));
  const asstMsgs = saved.messages.filter((m) => m.role === 'assistant');
  assert.ok(asstMsgs.length >= 2);
  for (const am of asstMsgs) {
    assert.equal(am.model?.provider, 'deepseek');
    assert.equal(am.model?.name, 'deepseek-v4-pro');
    assert.equal(am.model?.routedFrom, 'router:auto');
  }
});

test('Step 20 + 22 server: /lib/router.js served cleanly to page, settings accept cacheWarmer/virtualModels, catalog lists router:auto', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-g4b-srv-'));
  const port = 18000 + Math.floor(Math.random() * 10000);
  const cleanEnv = { ...process.env, COMEDY_DATA: tmp, COMEDY_PORT: String(port), COMEDY_LSP_AUTO: '0' };
  delete cleanEnv.NO_COLOR;
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: cleanEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  t.after(() => {
    try { child.kill(); } catch { /* ignore */ }
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  const base = `http://127.0.0.1:${port}`;
  // Wait for server to listen
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${base}/api/settings`, { headers: { 'x-comedy': '1' } });
      if (r.ok) { ready = true; break; }
    } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.equal(ready, true, 'test server started');

  // 1. /lib/router.js is importable by browser (imports rewritten from ../public/ to /)
  const routerRes = await fetch(`${base}/lib/router.js`);
  assert.equal(routerRes.status, 200);
  const routerJs = await routerRes.text();
  assert.ok(routerJs.includes("from '/quickask.js'"), 'browser import rewritten to /quickask.js');
  assert.ok(routerJs.includes("from '/wire.js'"), 'browser import rewritten to /wire.js');
  assert.ok(!routerJs.includes('../public/'));

  // Other /lib/ files remain forbidden/404
  const secretRes = await fetch(`${base}/lib/secrets.js`);
  assert.notEqual(secretRes.status, 200);

  // 2. PUT /api/settings persists cacheWarmer and virtualModels
  const putRes = await fetch(`${base}/api/settings`, {
    method: 'PUT',
    headers: { 'x-comedy': '1', 'content-type': 'application/json' },
    body: JSON.stringify({
      cacheWarmer: true,
      virtualModels: { auto: { fast: 'anthropic:claude-haiku-4-5' } },
    }),
  });
  assert.equal(putRes.status, 200);
  const st = await putRes.json();
  assert.equal(st.cacheWarmer, true);
  assert.equal(st.virtualModels?.auto?.fast, 'anthropic:claude-haiku-4-5');

  // 3. `comedy models --json` includes virtual model router:auto when at least one physical provider is configured
  const catTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-g4b-cat-'));
  t.after(() => fs.rmSync(catTmp, { recursive: true, force: true }));
  fs.writeFileSync(path.join(catTmp, 'settings.json'), JSON.stringify({
    apiKeys: { openai: 'test-key' },
    providerUrls: { openai: 'http://127.0.0.1:1' },
    ollamaUrl: 'http://127.0.0.1:1',
  }), 'utf8');
  const catRes = await runCli(['models', '--json'], { COMEDY_DATA: catTmp });
  assert.equal(catRes.code, 0, catRes.stderr);
  const cat = JSON.parse(catRes.stdout.trim());
  assert.ok(cat.models.some((m) => m.provider === 'router' && m.name === 'auto' && m.virtual === true), 'catalog lists router:auto');
  assert.ok(!cat.current.startsWith('router:'), 'default current stays a physical model unless selected');
});
