// Checks for Gemini explicit context caching (`cachedContents`, public/geminicache.js):
// model-family table & minimums, create/generateContent payloads, prefix-hash change -> re-create + DELETE,
// expiry -> PATCH extend vs re-create, error -> silent fallback + cooldown, economics gate,
// usageMetadata.cachedContentTokenCount mapping & discounted /cost, settings key & server proxy,
// CLI persistence/reuse across --resume, and local/Ollama completely untouched.
// Uses only mocked fetch and local loopback mock servers (zero real network requests).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  GEMINI_EXPLICIT_CACHE_TABLE,
  DEFAULT_TTL_KNOWN_PRICE_SEC,
  DEFAULT_TTL_UNKNOWN_PRICE_SEC,
  normalizeGeminiModelId,
  geminiResourceModel,
  geminiExplicitCacheSpec,
  isGoogleAiStudioBase,
  estimateGeminiPrefixTokens,
  computeGeminiPrefixHash,
  splitGeminiPrefix,
  buildGeminiCreateCachePayload,
  buildGeminiCachedGeneratePayload,
  evaluateGeminiCacheEconomics,
  createGeminiCacheManager,
} from '../../public/geminicache.js';

import { toGemini, applyPromptCache, isCacheError, stripCache } from '../../public/wire.js';
import { usageFrom, usageLine } from '../../public/context.js';
import { usageCostUsd } from '../../public/spendcap.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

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

// Helper: wrap a mocked fetch function into the manager's `request` transport.
function mockRequestFromFetch(fetchImpl, base = 'https://generativelanguage.googleapis.com/v1beta') {
  return async ({ method, path: subPath, body, signal }) => {
    const hasBody = method === 'POST' || method === 'PATCH';
    const res = await fetchImpl(`${base}${subPath}`, {
      method,
      headers: {
        ...(hasBody ? { 'content-type': 'application/json' } : {}),
        'x-goog-api-key': 'mock-key',
      },
      ...(hasBody ? { body: JSON.stringify(body || {}) } : {}),
      signal,
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
    return { ok: res.ok, status: res.status, json, text };
  };
}

function makeBigGeminiPayload({
  sysRepeat = 1200,
  sysExtra = '',
  tools = [{ name: 'read_file', description: 'Read a file from disk', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }],
  toolConfig = null,
  turns = [{ role: 'user', content: 'Explain architecture.' }],
  generationConfig = null,
} = {}) {
  const sysText = `You are Comedy Harness coding assistant.\nToday: Tue Dec 08 2026\n${'Rule block alpha beta gamma delta. '.repeat(sysRepeat)}${sysExtra}`;
  const messages = [{ role: 'system', content: sysText }, ...turns];
  const payload = toGemini(messages, tools);
  applyPromptCache('gemini', payload, { provider: 'google', name: 'gemini-2.5-pro' }, { sessionId: 's1' });
  if (toolConfig) payload.toolConfig = toolConfig;
  if (generationConfig) payload.generationConfig = generationConfig;
  return payload;
}

// =========================================================================
// 1. Model table, eligibility, and local/Ollama isolation
// =========================================================================

test('model family table resolves minimums and excludes Ollama, local engines, Gemma, and non-Google providers', () => {
  assert.ok(Array.isArray(GEMINI_EXPLICIT_CACHE_TABLE) && GEMINI_EXPLICIT_CACHE_TABLE.length >= 8);
  assert.equal(normalizeGeminiModelId('models/gemini-2.5-pro'), 'gemini-2.5-pro');
  assert.equal(geminiResourceModel('gemini-2.5-pro'), 'models/gemini-2.5-pro');
  assert.equal(geminiResourceModel('models/gemini-2.5-pro'), 'models/gemini-2.5-pro');

  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemini-2.5-flash' })?.minTokens, 1024);
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemini-2.5-flash-lite' })?.minTokens, 1024);
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemini-2.5-pro' })?.minTokens, 2048);
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemini-2.0-flash' })?.minTokens, 1024);
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemini-1.5-pro' })?.minTokens, 32768);
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemini-3.1-pro-preview' })?.minTokens, 4096);
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemini-3-flash-preview' })?.minTokens, 1024);

  // Non-cacheable Google models
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemma-4-31b-it' }), null);
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'deep-research-preview-04-2026' }), null);
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemini-3.1-flash-lite-image' }), null);
  assert.equal(geminiExplicitCacheSpec({ provider: 'google', name: 'gemini-3.1-flash-live-preview' }), null);

  // Ollama, local engines, and other cloud providers must be completely unaffected
  assert.equal(geminiExplicitCacheSpec({ provider: 'ollama', name: 'gemma4:e4b' }), null);
  assert.equal(geminiExplicitCacheSpec({ provider: 'ollama', name: 'gemini-2.5-flash' }), null);
  assert.equal(geminiExplicitCacheSpec({ provider: 'local:lmstudio', name: 'gemini-2.5-flash' }), null);
  assert.equal(geminiExplicitCacheSpec({ provider: 'openai', name: 'gpt-5' }), null);
  assert.equal(geminiExplicitCacheSpec({ provider: 'anthropic', name: 'claude-sonnet-4-6' }), null);
  assert.equal(geminiExplicitCacheSpec({ provider: 'openrouter', name: 'google/gemini-2.5-pro' }), null);
  assert.equal(geminiExplicitCacheSpec({ provider: 'vertex', name: 'gemini-2.5-pro' }), null);

  // Base URL check
  assert.equal(isGoogleAiStudioBase('https://generativelanguage.googleapis.com/v1beta/openai', 'openai'), true);
  assert.equal(isGoogleAiStudioBase('https://generativelanguage.googleapis.com/v1beta', 'gemini'), true);
  assert.equal(isGoogleAiStudioBase('http://127.0.0.1:18123/openai', 'openai'), true);
  assert.equal(isGoogleAiStudioBase('https://custom-openai-proxy.example.com/v1', 'openai'), false);
});

// =========================================================================
// 2. Create call payload & generateContent payload with cachedContent
// =========================================================================

test('create payload has model/systemInstruction/tools/toolConfig/contents/ttl and generateContent omits cached fields', () => {
  const basePayload = makeBigGeminiPayload({
    sysRepeat: 50, // small system prompt (~450 tokens)
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
    generationConfig: { maxOutputTokens: 2048 },
    turns: [
      { role: 'user', content: `Settled context: ${'context token '.repeat(900)}` },
      { role: 'assistant', content: 'Understood.' },
      { role: 'user', content: 'Now answer the new question.' },
    ],
  });

  const split = splitGeminiPrefix(basePayload, null, 'gemini-2.5-pro');
  assert.equal(split.matched, false);
  assert.equal(split.cachedTurns, 2, 'caches settled [user, model] turns before latest user message');
  assert.equal(split.remainingContents.length, 1);
  assert.equal(split.remainingContents[0].role, 'user');
  assert.ok(split.estimatedTokens >= 2048);

  const createBody = buildGeminiCreateCachePayload({
    model: 'gemini-2.5-pro',
    systemInstruction: split.systemInstruction,
    tools: split.tools,
    toolConfig: split.toolConfig,
    contents: split.cachedContents,
    ttlSeconds: 600,
  });
  assert.equal(createBody.model, 'models/gemini-2.5-pro');
  assert.equal(createBody.ttl, '600s');
  assert.ok(createBody.systemInstruction?.parts?.[0]?.text);
  assert.ok(!createBody.systemInstruction.parts[0].text.includes('Today:'), 'volatile Today line excluded from cached systemInstruction');
  assert.equal(createBody.tools[0].functionDeclarations[0].name, 'read_file');
  assert.deepEqual(createBody.toolConfig, { functionCallingConfig: { mode: 'AUTO' } });
  assert.equal(createBody.contents.length, 2);

  const cacheRec = { name: 'cachedContents/abc123', cachedTurns: split.cachedTurns };
  const genPayload = buildGeminiCachedGeneratePayload(basePayload, cacheRec, split);
  assert.equal(genPayload.cachedContent, 'cachedContents/abc123');
  assert.equal(genPayload.systemInstruction, undefined);
  assert.equal(genPayload.system_instruction, undefined);
  assert.equal(genPayload.tools, undefined);
  assert.equal(genPayload.toolConfig, undefined);
  assert.equal(genPayload.tool_config, undefined);
  assert.deepEqual(genPayload.generationConfig, { maxOutputTokens: 2048 }, 'generationConfig is preserved');
  assert.equal(genPayload.contents.length, 1, 'only uncached tail sent in generateContent.contents');
  assert.ok(genPayload.contents[0].parts[0].text.includes('Now answer the new question.'));

  // Original basePayload must remain untouched for lossless uncached fallback
  assert.ok(basePayload.system_instruction?.parts?.[0]?.text);
  assert.ok(basePayload.tools?.length);
  assert.ok(basePayload.toolConfig);
  assert.equal(basePayload.contents.length, 3);
  assert.equal(basePayload.cachedContent, undefined);

  // wire.js cache error & strip helpers recognize camelCase cachedContent
  assert.equal(isCacheError('Invalid argument: cachedContent not found'), true);
  const stripped = stripCache({ cachedContent: 'cachedContents/abc', contents: [] });
  assert.equal(stripped.cachedContent, undefined);
});

// =========================================================================
// 3. Economics gate (tiny prefix, unknown vs known prices, negative EV)
// =========================================================================

test('economics gate rejects tiny prefix, zero discount, negative EV, Ollama; picks conservative TTL when price unknown', () => {
  const pro = { provider: 'google', name: 'gemini-2.5-pro' };
  const flash = { provider: 'google', name: 'gemini-2.5-flash' };
  const flashLite = { provider: 'google', name: 'gemini-2.5-flash-lite' };
  const ollama = { provider: 'ollama', name: 'gemma4:e4b' };

  // Tiny prefix -> no cache
  const tiny = evaluateGeminiCacheEconomics({ model: flash, tokens: 500 });
  assert.equal(tiny.allow, false);
  assert.equal(tiny.reason, 'below_min_tokens');

  const proTooSmall = evaluateGeminiCacheEconomics({ model: pro, tokens: 1500 });
  assert.equal(proTooSmall.allow, false);
  assert.equal(proTooSmall.reason, 'below_min_tokens');

  // Ollama -> unsupported
  const local = evaluateGeminiCacheEconomics({ model: ollama, tokens: 50000 });
  assert.equal(local.allow, false);
  assert.equal(local.reason, 'unsupported_model');

  // Unknown prices -> conservative defaults + short 5-min TTL
  const unknown = evaluateGeminiCacheEconomics({ model: pro, tokens: 5000, price: null });
  assert.equal(unknown.allow, true);
  assert.equal(unknown.reason, 'worth_it');
  assert.equal(unknown.hasKnownPrice, false);
  assert.equal(unknown.ttlSeconds, DEFAULT_TTL_UNKNOWN_PRICE_SEC);
  assert.ok(unknown.expectedSavingsUsd > unknown.storageCostUsd * 1.2);

  // Known models.dev prices -> 10-min TTL when profitable
  const known = evaluateGeminiCacheEconomics({
    model: pro,
    tokens: 5000,
    price: { input: 1.25, output: 10, cacheRead: 0.125 },
  });
  assert.equal(known.allow, true);
  assert.equal(known.hasKnownPrice, true);
  assert.equal(known.ttlSeconds, DEFAULT_TTL_KNOWN_PRICE_SEC);

  // Flash-Lite with known price: 10-min storage ($0.167/1M) vs 3 * $0.09 = $0.27 -> 5-min TTL passes cleanly
  const lite = evaluateGeminiCacheEconomics({
    model: flashLite,
    tokens: 4000,
    price: { input: 0.10, output: 0.40, cacheRead: 0.01 },
  });
  assert.equal(lite.allow, true);
  assert.ok(lite.ttlSeconds <= DEFAULT_TTL_KNOWN_PRICE_SEC);

  // Zero discount -> rejected
  const noDisc = evaluateGeminiCacheEconomics({
    model: flash,
    tokens: 8000,
    price: { input: 0.30, output: 2.50, cacheRead: 0.30 },
  });
  assert.equal(noDisc.allow, false);
  assert.equal(noDisc.reason, 'no_discount');

  // Very long TTL (storage exceeds expected savings) -> negative EV
  const longTtl = evaluateGeminiCacheEconomics({
    model: flash,
    tokens: 8000,
    price: { input: 0.30, output: 2.50, cacheRead: 0.03 },
    ttlSeconds: 7200, // 2 hours: $2.00/1M storage > 3 * $0.27 = $0.81/1M savings
  });
  assert.equal(longTtl.allow, false);
  assert.equal(longTtl.reason, 'negative_ev');

  // Token estimation ≈ chars / 4
  const est = estimateGeminiPrefixTokens({ systemInstruction: { parts: [{ text: 'a'.repeat(4000) }] } });
  assert.equal(est, 1000);
});

// =========================================================================
// 4. Lifecycle: create once -> reuse -> prefix-hash change -> model change + DELETE
// =========================================================================

test('manager creates once, reuses on hit, re-creates on prefixHash or model change, and best-effort DELETEs old cache', async () => {
  let clock = Date.parse('2026-12-08T00:00:00Z');
  const calls = [];
  let seq = 0;

  const mockFetch = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method: init.method, url, headers: init.headers, body });
    if (init.method === 'POST' && url.endsWith('/cachedContents')) {
      seq++;
      return new Response(JSON.stringify({
        name: `cachedContents/cache_${seq}`,
        model: body.model,
        expireTime: new Date(clock + 600_000).toISOString(),
        usageMetadata: { totalTokenCount: 4500 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (init.method === 'DELETE' && url.includes('/cachedContents/')) {
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('not found', { status: 404 });
  };

  const mgr = createGeminiCacheManager({ now: () => clock });
  const request = mockRequestFromFetch(mockFetch);
  const pro = { provider: 'google', name: 'gemini-2.5-pro' };
  const flash = { provider: 'google', name: 'gemini-2.5-flash' };
  const price = { input: 1.25, output: 10, cacheRead: 0.125 };
  const session = { id: 'sess-1' };

  // Turn 1: creates cache
  const p1 = makeBigGeminiPayload({ turns: [{ role: 'user', content: 'Turn 1' }] });
  const r1 = await mgr.ensureCache({ model: pro, basePayload: p1, session, price, request });
  assert.equal(r1.action, 'create');
  assert.equal(r1.cache.name, 'cachedContents/cache_1');
  assert.equal(session.geminiCache.name, 'cachedContents/cache_1');
  assert.equal(session.geminiCache.model, 'gemini-2.5-pro');
  assert.equal(session.geminiCache.tokens, 4500);
  assert.equal(r1.payload.cachedContent, 'cachedContents/cache_1');
  assert.equal(r1.payload.system_instruction, undefined);
  assert.equal(r1.payload.tools, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].body.model, 'models/gemini-2.5-pro');
  assert.equal(calls[0].body.ttl, '600s');

  // Turn 2 (60 s later, same system + tools, new conversation turns): REUSE with 0 extra HTTP calls
  clock += 60_000;
  const p2 = makeBigGeminiPayload({
    turns: [
      { role: 'user', content: 'Turn 1' },
      { role: 'assistant', content: 'Answer 1' },
      { role: 'user', content: 'Turn 2' },
    ],
  });
  const r2 = await mgr.ensureCache({ model: pro, basePayload: p2, session, price, request });
  assert.equal(r2.action, 'reuse');
  assert.equal(r2.cache.name, 'cachedContents/cache_1');
  assert.equal(r2.payload.cachedContent, 'cachedContents/cache_1');
  assert.equal(r2.payload.contents.length, 3, 'cachedTurns=0 so all 3 turns sent in generateContent');
  assert.equal(calls.length, 1, 'no HTTP call made on cache hit');

  // Turn 3: prefix hash changes (system prompt changed / tool added) -> re-create + best-effort DELETE cache_1
  clock += 30_000;
  const p3 = makeBigGeminiPayload({
    sysExtra: '\nExtra project instruction added.',
    turns: [
      { role: 'user', content: 'Turn 1' },
      { role: 'assistant', content: 'Answer 1' },
      { role: 'user', content: 'Turn 3' },
    ],
  });
  const r3 = await mgr.ensureCache({ model: pro, basePayload: p3, session, price, request });
  assert.equal(r3.action, 'recreate');
  assert.equal(r3.cache.name, 'cachedContents/cache_2');
  assert.equal(r3.deletedOld, true);
  assert.equal(session.geminiCache.name, 'cachedContents/cache_2');
  assert.equal(session.geminiCache.cachedTurns, 2, 'recreate also freezes settled turns [Turn 1, Answer 1]');
  assert.equal(r3.payload.contents.length, 1, 'only Turn 3 sent in generateContent');
  assert.equal(calls.length, 3);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[2].method, 'DELETE');
  assert.ok(calls[2].url.endsWith('/cachedContents/cache_1'));

  // Turn 4: model changes (gemini-2.5-pro -> gemini-2.5-flash) -> re-create + DELETE cache_2
  clock += 30_000;
  const r4 = await mgr.ensureCache({ model: flash, basePayload: p3, session, price: { input: 0.30, cacheRead: 0.03 }, request });
  assert.equal(r4.action, 'recreate');
  assert.equal(r4.cache.name, 'cachedContents/cache_3');
  assert.equal(session.geminiCache.model, 'gemini-2.5-flash');
  assert.equal(calls[3].method, 'POST');
  assert.equal(calls[3].body.model, 'models/gemini-2.5-flash');
  assert.equal(calls[4].method, 'DELETE');
  assert.ok(calls[4].url.endsWith('/cachedContents/cache_2'));
});

// =========================================================================
// 5. Expiry: PATCH extend when nearing expiry, re-create on 404 or past expiry
// =========================================================================

test('expiry: extends TTL with PATCH when nearing expiry, re-creates if PATCH returns 404 or already expired', async () => {
  let clock = Date.parse('2026-12-08T01:00:00Z');
  const calls = [];
  let seq = 0;
  let patch404 = false;

  const mockFetch = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method: init.method, url, body });
    if (init.method === 'POST' && url.endsWith('/cachedContents')) {
      seq++;
      return new Response(JSON.stringify({
        name: `cachedContents/exp_${seq}`,
        expireTime: new Date(clock + 600_000).toISOString(),
        usageMetadata: { totalTokenCount: 5000 },
      }), { status: 200 });
    }
    if (init.method === 'PATCH' && url.includes('/cachedContents/')) {
      if (patch404) return new Response(JSON.stringify({ error: { message: 'CachedContent not found' } }), { status: 404 });
      return new Response(JSON.stringify({
        name: `cachedContents/exp_${seq}`,
        expireTime: new Date(clock + 600_000).toISOString(),
        usageMetadata: { totalTokenCount: 5000 },
      }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  };

  const mgr = createGeminiCacheManager({ now: () => clock, renewLeadMs: 90_000 });
  const request = mockRequestFromFetch(mockFetch);
  const pro = { provider: 'google', name: 'gemini-2.5-pro' };
  const price = { input: 1.25, output: 10, cacheRead: 0.125 };
  const session = { id: 'sess-exp' };
  const p = makeBigGeminiPayload();

  // Create at t=0 (expires at t=600s)
  const r1 = await mgr.ensureCache({ model: pro, basePayload: p, session, price, request });
  assert.equal(r1.action, 'create');
  assert.equal(r1.cache.name, 'cachedContents/exp_1');

  // Advance to t=540s (60s left <= 90s renewLeadMs): PATCH extend!
  clock += 540_000;
  const r2 = await mgr.ensureCache({ model: pro, basePayload: p, session, price, request });
  assert.equal(r2.action, 'extend');
  assert.equal(r2.cache.name, 'cachedContents/exp_1');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, 'PATCH');
  assert.ok(calls[1].url.endsWith('/cachedContents/exp_1?updateMask=ttl'));
  assert.deepEqual(calls[1].body, { ttl: '600s' });
  assert.equal(Date.parse(session.geminiCache.expireTime), clock + 600_000);

  // Advance to t=+550s again, but mock PATCH returns 404 -> falls through to POST re-create!
  clock += 550_000;
  patch404 = true;
  const r3 = await mgr.ensureCache({ model: pro, basePayload: p, session, price, request });
  assert.equal(r3.action, 'recreate');
  assert.equal(r3.cache.name, 'cachedContents/exp_2');
  assert.equal(calls[2].method, 'PATCH');
  assert.equal(calls[3].method, 'POST');

  // Advance PAST expireTime (+700s) -> already expired -> skips PATCH and DELETE, directly POSTs!
  clock += 700_000;
  const before = calls.length;
  const r4 = await mgr.ensureCache({ model: pro, basePayload: p, session, price, request });
  assert.equal(r4.action, 'recreate');
  assert.equal(r4.cache.name, 'cachedContents/exp_3');
  assert.equal(calls.length, before + 1, 'only one POST, no PATCH and no DELETE for already-expired cache');
  assert.equal(calls[before].method, 'POST');
});

// =========================================================================
// 6. Errors -> silent fallback + model cooldown + generateContent cache-error retry
// =========================================================================

test('cache errors (400/403/404/429/network) fall back silently and mark model in cooldown', async () => {
  for (const [status, msg, expectedCooldown] of [
    [400, 'Cached content is not supported for this model', 15 * 60_000],
    [403, 'Permission denied for cachedContents', 15 * 60_000],
    [404, 'Endpoint not found', 15 * 60_000],
    [429, 'Quota exceeded for cached content storage', 5 * 60_000],
  ]) {
    let clock = 1_000_000;
    let fetchCount = 0;
    const mockFetch = async () => {
      fetchCount++;
      return new Response(JSON.stringify({ error: { message: msg } }), { status });
    };
    const mgr = createGeminiCacheManager({
      now: () => clock,
      errorCooldownMs: 15 * 60_000,
      quotaCooldownMs: 5 * 60_000,
    });
    const model = { provider: 'google', name: 'gemini-2.5-pro' };
    const session = { id: `sess-err-${status}` };
    const p = makeBigGeminiPayload();

    const r1 = await mgr.ensureCache({ model, basePayload: p, session, request: mockRequestFromFetch(mockFetch) });
    assert.equal(r1.action, 'fallback', `HTTP ${status} falls back silently`);
    assert.equal(r1.cache, null);
    assert.equal(r1.payload, p, 'returns original uncached payload');
    assert.equal(mgr.isCoolingDown(model), true);
    assert.equal(fetchCount, 1);

    // Next turn during cooldown does not hit the API at all
    clock += expectedCooldown - 10_000;
    const r2 = await mgr.ensureCache({ model, basePayload: p, session, request: mockRequestFromFetch(mockFetch) });
    assert.equal(r2.action, 'skipped');
    assert.equal(r2.reason, 'cooldown');
    assert.equal(fetchCount, 1, 'no HTTP call while in cooldown');

    // After cooldown expires, caching retries cleanly
    clock += 20_000;
    assert.equal(mgr.isCoolingDown(model), false);
  }

  // Network exception falls back silently without throwing
  const mgrNet = createGeminiCacheManager();
  const netModel = { provider: 'google', name: 'gemini-2.5-flash' };
  const p = makeBigGeminiPayload();
  const rNet = await mgrNet.ensureCache({
    model: netModel,
    basePayload: p,
    session: { id: 'sess-net' },
    request: async () => { throw new Error('ECONNRESET'); },
  });
  assert.equal(rNet.action, 'fallback');
  assert.equal(rNet.payload, p);
  assert.equal(mgrNet.isCoolingDown(netModel), true);

  // generateContent 404 cachedContent error clears session.geminiCache and signals retry
  const mgrGen = createGeminiCacheManager();
  const sessGen = { id: 's-gen', geminiCache: { name: 'cachedContents/stale' } };
  const shouldRetry = mgrGen.handleGenerateError({
    model: { provider: 'google', name: 'gemini-2.5-pro' },
    session: sessGen,
    status: 404,
    error: 'CachedContent cachedContents/stale not found',
  });
  assert.equal(shouldRetry, true);
  assert.equal(sessGen.geminiCache, undefined);
  assert.equal(mgrGen.isCoolingDown({ provider: 'google', name: 'gemini-2.5-pro' }), false, 'plain 404 expired does not ban model');

  // generateContent 400 invalid cachedContent clears cache AND bans model for cooldown
  const sessGen400 = { id: 's-gen2', geminiCache: { name: 'cachedContents/bad' } };
  assert.equal(mgrGen.handleGenerateError({
    model: { provider: 'google', name: 'gemini-2.5-pro' },
    session: sessGen400,
    status: 400,
    error: 'INVALID_ARGUMENT: cachedContent cannot be combined with tools',
  }), true);
  assert.equal(sessGen400.geminiCache, undefined);
  assert.equal(mgrGen.isCoolingDown({ provider: 'google', name: 'gemini-2.5-pro' }), true);
});

// =========================================================================
// 7. Usage mapping & /cost discounted cached tokens
// =========================================================================

test('usageFrom maps usageMetadata.cachedContentTokenCount and usageCostUsd discounts cached tokens', () => {
  const u = usageFrom('gemini', {
    promptTokenCount: 8000,
    candidatesTokenCount: 120,
    thoughtsTokenCount: 80,
    cachedContentTokenCount: 6500,
  });
  assert.deepEqual(u, { prompt: 8000, completion: 200, cached: 6500 });

  // snake_case fallback also mapped
  const uSnake = usageFrom('gemini', {
    prompt_token_count: 4000,
    candidates_token_count: 50,
    cached_content_token_count: 3200,
  });
  assert.deepEqual(uSnake, { prompt: 4000, completion: 50, cached: 3200 });

  // usageLine shows cached token count for /cost and context meter
  const line = usageLine({ ...u, calls: 1 });
  assert.match(line, /8\.0k in \(6\.5k cached\) · 200 out/);

  // usageCostUsd applies cacheRead rate to cached tokens when available
  const model = { provider: 'google', name: 'gemini-2.5-pro' };
  const cost = usageCostUsd(model, u, {
    'google:gemini-2.5-pro': { input: 1.25, output: 10, cacheRead: 0.125 },
  });
  // Uncached: 1500 * 1.25 = 1875; Cached: 6500 * 0.125 = 812.5; Output: 200 * 10 = 2000 -> total 4687.5 / 1e6
  assert.ok(Math.abs(cost - 0.0046875) < 1e-12, `expected 0.0046875, got ${cost}`);

  // Deterministic prefix hash ignores object key ordering
  const h1 = computeGeminiPrefixHash({ model: 'gemini-2.5-pro', toolConfig: { a: 1, b: 2 } });
  const h2 = computeGeminiPrefixHash({ model: 'models/gemini-2.5-pro', toolConfig: { b: 2, a: 1 } });
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
});

// =========================================================================
// 8. Server settings key (`geminiExplicitCache`) & /api/llm/cloud proxy (POST/PATCH/DELETE)
// =========================================================================

test('server exposes geminiExplicitCache (default true) and proxies POST/PATCH/DELETE /cachedContents with x-goog-api-key', { timeout: 30000 }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-gemcache-srv-'));
  const mock = await startMockServer(async (req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.method === 'POST' && req.url === '/cachedContents') {
      return res.end(JSON.stringify({ name: 'cachedContents/srv_1', expireTime: '2026-12-08T01:00:00Z', usageMetadata: { totalTokenCount: 3000 } }));
    }
    if (req.method === 'PATCH' && req.url === '/cachedContents/srv_1?updateMask=ttl') {
      return res.end(JSON.stringify({ name: 'cachedContents/srv_1', expireTime: '2026-12-08T01:10:00Z' }));
    }
    if (req.method === 'DELETE' && req.url === '/cachedContents/srv_1') {
      return res.end('{}');
    }
    return res.end(JSON.stringify({ ok: true }));
  });

  const port = 19000 + Math.floor(Math.random() * 9000);
  const cleanEnv = { ...process.env, COMEDY_DATA: tmp, COMEDY_PORT: String(port), COMEDY_LSP_AUTO: '0' };
  delete cleanEnv.NO_COLOR;
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, env: cleanEnv, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });

  t.after(async () => {
    try { child.kill(); } catch { /* ignore */ }
    await mock.close();
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  const base = `http://127.0.0.1:${port}`;
  const H = { 'x-comedy': '1', 'content-type': 'application/json' };
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`${base}/api/settings`, { headers: H }); if (r.ok) { ready = true; break; } } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.equal(ready, true, 'test server started');

  // 1. Default setting is true and toggleable via PUT /api/settings
  const def = await (await fetch(`${base}/api/settings/defaults`, { headers: H })).json();
  assert.equal(def.geminiExplicitCache, true);
  const st0 = await (await fetch(`${base}/api/settings`, { headers: H })).json();
  assert.equal(st0.geminiExplicitCache, true);

  const stOff = await (await fetch(`${base}/api/settings`, {
    method: 'PUT', headers: H,
    body: JSON.stringify({ geminiExplicitCache: false, apiKeys: { google: 'k-srv-gem' }, providerUrls: { google: `${mock.url}/openai` } }),
  })).json();
  assert.equal(stOff.geminiExplicitCache, false);

  const stOn = await (await fetch(`${base}/api/settings`, {
    method: 'PUT', headers: H, body: JSON.stringify({ geminiExplicitCache: true }),
  })).json();
  assert.equal(stOn.geminiExplicitCache, true);

  // 2. Proxy POST /cachedContents, PATCH /cachedContents/srv_1?updateMask=ttl, DELETE /cachedContents/srv_1
  const rCreate = await fetch(`${base}/api/llm/cloud`, {
    method: 'POST', headers: H,
    body: JSON.stringify({ provider: 'google', path: '/cachedContents', method: 'POST', wire: 'gemini', payload: { model: 'models/gemini-2.5-pro', ttl: '600s' } }),
  });
  assert.equal(rCreate.status, 200);
  assert.equal((await rCreate.json()).name, 'cachedContents/srv_1');

  const rPatch = await fetch(`${base}/api/llm/cloud`, {
    method: 'POST', headers: H,
    body: JSON.stringify({ provider: 'google', path: '/cachedContents/srv_1?updateMask=ttl', method: 'PATCH', wire: 'gemini', payload: { ttl: '600s' } }),
  });
  assert.equal(rPatch.status, 200);
  assert.equal((await rPatch.json()).expireTime, '2026-12-08T01:10:00Z');

  const rDel = await fetch(`${base}/api/llm/cloud`, {
    method: 'POST', headers: H,
    body: JSON.stringify({ provider: 'google', path: '/cachedContents/srv_1', method: 'DELETE', wire: 'gemini' }),
  });
  assert.equal(rDel.status, 200);

  assert.equal(mock.requests.length, 3);
  assert.equal(mock.requests[0].method, 'POST');
  assert.equal(mock.requests[0].url, '/cachedContents');
  assert.equal(mock.requests[0].headers['x-goog-api-key'], 'k-srv-gem');
  assert.equal(mock.requests[1].method, 'PATCH');
  assert.equal(mock.requests[1].url, '/cachedContents/srv_1?updateMask=ttl');
  assert.equal(mock.requests[2].method, 'DELETE');
  assert.equal(mock.requests[2].url, '/cachedContents/srv_1');

  // 3. Static /geminicache.js is served cleanly to browser
  const modRes = await fetch(`${base}/geminicache.js`);
  assert.equal(modRes.status, 200);
});

// =========================================================================
// 9. CLI E2E: create, persist, --resume reuse, disabled setting, 403 fallback, Ollama untouched
// =========================================================================

test('CLI E2E: creates explicit Gemini cache, reuses across --resume, respects geminiExplicitCache=false, falls back on 403, leaves Ollama untouched', { timeout: 90000 }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-gemcache-cli-'));
  const dataDir = path.join(tmp, 'data');
  const ws = path.join(tmp, 'ws');
  fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });

  let failCacheWith = 0;
  let cacheSeq = 0;
  const mock = await startMockServer(async (req, res) => {
    if (req.method === 'POST' && req.url === '/cachedContents') {
      if (failCacheWith) {
        res.writeHead(failCacheWith, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: { message: 'Explicit caching denied' } }));
      }
      cacheSeq++;
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({
        name: `cachedContents/cli_${cacheSeq}`,
        model: req.body.model,
        expireTime: new Date(Date.now() + 600_000).toISOString(),
        usageMetadata: { totalTokenCount: 3800 },
      }));
    }
    if (req.method === 'DELETE' && req.url.startsWith('/cachedContents/')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end('{}');
    }
    if (req.method === 'POST' && req.url.startsWith('/models/') && req.url.includes(':streamGenerateContent')) {
      const contents = req.body?.contents || [];
      const hasFnResp = contents.some((c) => (c.parts || []).some((p) => p.functionResponse));
      const askTool = !hasFnResp && JSON.stringify(contents).includes('RUN_TOOL_STEP');
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      if (askTool) {
        res.write(`data: ${JSON.stringify({
          candidates: [{ content: { parts: [{ functionCall: { name: 'list_dir', args: { path: '.' } } }] }, finishReason: 'STOP' }],
          usageMetadata: { promptTokenCount: 4000, candidatesTokenCount: 15, cachedContentTokenCount: req.body?.cachedContent ? 3800 : 0 },
        })}\n\n`);
        return res.end();
      }
      res.write(`data: ${JSON.stringify({
        candidates: [{ content: { parts: [{ text: req.body?.cachedContent ? 'Cached Gemini reply.' : 'Uncached Gemini reply.' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 4000, candidatesTokenCount: 18, cachedContentTokenCount: req.body?.cachedContent ? 3800 : 0 },
      })}\n\n`);
      return res.end();
    }
    if (req.method === 'POST' && req.url === '/openai/chat/completions') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({
        choices: [{ delta: { content: 'OpenAI-compat fallback reply.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 4000, completion_tokens: 12 },
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    // Mock Ollama endpoints
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ models: [{ name: 'gemma4:e4b' }] }));
    }
    if (req.url === '/api/show') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ capabilities: [] }));
    }
    if (req.url === '/api/chat') {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      return res.end(`${JSON.stringify({ message: { role: 'assistant', content: 'Local Ollama reply.' }, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 500, eval_count: 10 })}\n`);
    }
    res.writeHead(404);
    res.end();
  });

  t.after(async () => {
    await mock.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const writeSettings = (extra = {}) => fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    apiKeys: { google: 'k-cli-gem' },
    providerUrls: { google: `${mock.url}/openai` },
    ollamaUrl: mock.url,
    modelPricing: { 'google:gemini-2.5-pro': { input: 1.25, output: 10, cacheRead: 0.125 } },
    geminiExplicitCache: true,
    ...extra,
  }), 'utf8');

  writeSettings();

  // 1. Agent mode multi-step turn (tool call + follow-up): creates cache ONCE (with systemInstruction + tools),
  //    reuses it on the tool-result follow-up step, omits systemInstruction/tools on both generateContent calls,
  //    and persists geminiCache + usage.cached on the session.
  const r1 = await runCli(['run', '--bare', '--mode', 'agent', '--perm', 'reads', '--dir', ws, '--session-id', 'gem-sess-1', '--model', 'google:gemini-2.5-pro', '--output-format', 'json', 'RUN_TOOL_STEP inspect workspace'], { COMEDY_DATA: dataDir });
  assert.equal(r1.code, 0, `run 1 failed: ${r1.stderr}`);
  const out1 = JSON.parse(r1.stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(out1.result, 'Cached Gemini reply.');

  const createReqs1 = mock.requests.filter((x) => x.url === '/cachedContents');
  const genReqs1 = mock.requests.filter((x) => x.url.includes(':streamGenerateContent'));
  assert.equal(createReqs1.length, 1, 'created explicit cache once across tool call + follow-up');
  assert.equal(createReqs1[0].headers['x-goog-api-key'], 'k-cli-gem');
  assert.equal(createReqs1[0].body.model, 'models/gemini-2.5-pro');
  assert.ok(createReqs1[0].body.systemInstruction?.parts?.[0]?.text);
  assert.ok(Array.isArray(createReqs1[0].body.tools) && createReqs1[0].body.tools[0]?.functionDeclarations?.length > 0, 'tools included in cachedContents create call');
  assert.equal(createReqs1[0].body.ttl, '600s');

  assert.equal(genReqs1.length, 2, 'two generateContent calls: tool call + final reply');
  for (const g of genReqs1) {
    assert.equal(g.body.cachedContent, 'cachedContents/cli_1');
    assert.equal(g.body.systemInstruction, undefined);
    assert.equal(g.body.system_instruction, undefined);
    assert.equal(g.body.tools, undefined);
  }

  const savedSess = JSON.parse(fs.readFileSync(path.join(dataDir, 'sessions', 'gem-sess-1.json'), 'utf8'));
  assert.equal(savedSess.geminiCache?.name, 'cachedContents/cli_1');
  assert.equal(savedSess.geminiCache?.model, 'gemini-2.5-pro');
  assert.equal(savedSess.geminiCache?.tokens, 3800);
  assert.ok(savedSess.geminiCache?.prefixHash);
  assert.ok(savedSess.geminiCache?.expireTime);
  const asst1 = savedSess.messages.find((m) => m.role === 'assistant');
  assert.equal(asst1?.usage?.cached, 3800, 'cachedContentTokenCount persisted on assistant usage');

  // 2. Cross-process --resume reuse (chat mode with seeded large settled history: stable system prompt across processes)
  const resumeId = 'gem-resume-1';
  fs.writeFileSync(path.join(dataDir, 'sessions', `${resumeId}.json`), JSON.stringify({
    id: resumeId,
    title: 'Long Gemini chat',
    workspace: ws,
    model: { provider: 'google', name: 'gemini-2.5-pro' },
    mode: 'chat',
    messages: [
      { id: 'u1', role: 'user', content: `Project architecture specification: ${'detail section '.repeat(900)}`, ts: 1 },
      { id: 'a1', role: 'assistant', content: 'Specification acknowledged.', ts: 2 },
    ],
  }), 'utf8');

  const before2a = mock.requests.length;
  const r2a = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--resume', resumeId, '--model', 'google:gemini-2.5-pro', '--output-format', 'json', 'Question two'], { COMEDY_DATA: dataDir });
  assert.equal(r2a.code, 0, `run 2a failed: ${r2a.stderr}`);
  const reqs2a = mock.requests.slice(before2a);
  const created2a = reqs2a.filter((x) => x.url === '/cachedContents');
  assert.equal(created2a.length, 1, 'created cache with settled history');
  assert.ok(Array.isArray(created2a[0].body.contents) && created2a[0].body.contents.length === 2, 'settled turns included in cachedContents.contents');
  const cacheName2 = JSON.parse(fs.readFileSync(path.join(dataDir, 'sessions', `${resumeId}.json`), 'utf8')).geminiCache?.name;
  assert.ok(cacheName2, 'geminiCache persisted on resumed session');

  const before2b = mock.requests.length;
  const r2b = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--resume', resumeId, '--model', 'google:gemini-2.5-pro', '--output-format', 'json', 'Question three'], { COMEDY_DATA: dataDir });
  assert.equal(r2b.code, 0, `run 2b failed: ${r2b.stderr}`);
  const reqs2b = mock.requests.slice(before2b);
  assert.equal(reqs2b.filter((x) => x.url === '/cachedContents').length, 0, 'reused persisted cache across CLI --resume with zero new POST /cachedContents');
  const gen2b = reqs2b.find((x) => x.url.includes(':streamGenerateContent'));
  assert.equal(gen2b?.body?.cachedContent, cacheName2);
  assert.equal(gen2b?.body?.system_instruction, undefined);

  // 3. With geminiExplicitCache: false -> zero /cachedContents calls, normal uncached request succeeds
  writeSettings({ geminiExplicitCache: false });
  const before3 = mock.requests.length;
  const r3 = await runCli(['run', '--bare', '--mode', 'agent', '--dir', ws, '--session-id', 'gem-sess-off', '--model', 'google:gemini-2.5-pro', '--output-format', 'json', 'Disabled test'], { COMEDY_DATA: dataDir });
  assert.equal(r3.code, 0, `run 3 failed: ${r3.stderr}`);
  const reqs3 = mock.requests.slice(before3);
  assert.equal(reqs3.filter((x) => x.url === '/cachedContents').length, 0, 'no /cachedContents call when disabled');
  assert.equal(reqs3.filter((x) => x.url === '/openai/chat/completions').length, 1);

  // 4. With POST /cachedContents returning 403 -> silent fallback, turn still succeeds!
  writeSettings({ geminiExplicitCache: true });
  failCacheWith = 403;
  const before4 = mock.requests.length;
  const r4 = await runCli(['run', '--bare', '--mode', 'agent', '--dir', ws, '--session-id', 'gem-sess-403', '--model', 'google:gemini-2.5-pro', '--output-format', 'json', 'Error fallback test'], { COMEDY_DATA: dataDir });
  assert.equal(r4.code, 0, `run 4 (403 fallback) must not fail: ${r4.stderr}`);
  const out4 = JSON.parse(r4.stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(out4.is_error, false);
  const reqs4 = mock.requests.slice(before4);
  assert.equal(reqs4.filter((x) => x.url === '/cachedContents').length, 1);
  assert.equal(reqs4.filter((x) => x.url === '/openai/chat/completions').length, 1, 'fell back silently to normal uncached request');
  failCacheWith = 0;

  // 5. Local Ollama model is completely untouched (zero /cachedContents calls)
  const before5 = mock.requests.length;
  const r5 = await runCli(['run', '--bare', '--mode', 'agent', '--dir', ws, '--session-id', 'ollama-sess-1', '--model', 'ollama:gemma4:e4b', '--output-format', 'json', 'Hello local'], { COMEDY_DATA: dataDir });
  assert.equal(r5.code, 0, `ollama run failed: ${r5.stderr}`);
  const out5 = JSON.parse(r5.stdout.trim().split(/\r?\n/).at(-1));
  assert.equal(out5.result, 'Local Ollama reply.');
  const reqs5 = mock.requests.slice(before5);
  assert.equal(reqs5.filter((x) => x.url.includes('cachedContents')).length, 0, 'Ollama never touches cachedContents');
  assert.ok(reqs5.some((x) => x.url === '/api/chat'), 'Ollama uses normal /api/chat');
});
