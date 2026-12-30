// Regression tests for Round 7 bug sweep: scripts/comedy-agent/*
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { listConnections, readKey } from '../comedy-agent/keys.mjs';
import { createAppJwt, mintInstallationToken } from '../comedy-agent/github-app-token.mjs';
import { translator, harnessLanguage } from '../comedy-agent/language.mjs';
import { displayModel, modelServer, cleanUsernames, readFileConfig, saveConfig } from '../comedy-agent/config.mjs';
import { createAppServer } from '../comedy-agent/app.mjs';
import { renderResultHtml, runCreateAppServer } from '../comedy-agent/create-github-app.mjs';
import { cleanProviderText, retryWait, chatCloud } from '../comedy-agent/cloud.mjs';
import { chat, fetchOpenAIStream, makeTimeoutSignal } from '../comedy-agent/ollama.mjs';
import { runDeterministicAnalyzers } from '../comedy-agent/analyzers.mjs';
import { splitDiff, readReviewer } from '../comedy-agent/review-engine.mjs';
import { repairToolArgs, userIdentity } from '../comedy-agent/fix-agent.mjs';
import { installStrataBackgroundServiceSync, prepareStrataStart, ensureStrata } from '../comedy-agent/strata.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

function mkTmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('keys.mjs: BOM keys.json is readable and readKey ignores Object.prototype keys', async () => {
  const dir = mkTmp('r7-ca-keys-');
  try {
    const file = path.join(dir, 'keys.json');
    const json = JSON.stringify({
      version: 1,
      providers: {
        openai: { name: 'OpenAI', wire: 'openai', baseUrl: 'https://api.openai.com/v1', key: 'plain:sk-test-1234567890' },
      },
    });
    fs.writeFileSync(file, `\uFEFF${json}`, 'utf8');
    const conns = listConnections(file);
    assert.equal(conns.length, 1);
    assert.equal(conns[0].id, 'openai');
    assert.equal(await readKey(file, 'openai'), 'sk-test-1234567890');
    assert.equal(await readKey(file, 'toString'), '');
    assert.equal(await readKey(file, 'constructor'), '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('github-app-token.mjs: validates repo path segments, normalizes escaped PEM, and sanitizes GITHUB_OUTPUT', async () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const escapedPem = pem.replace(/\n/g, '\\n');

  const jwt = createAppJwt('12345', escapedPem, 1700000000);
  assert.equal(jwt.split('.').length, 3);
  assert.throws(() => createAppJwt('12345', pem, Number.NaN), /nowSec|timestamp|finite/i);

  let called = 0;
  const fakeFetch = async () => { called++; return new Response('{}', { status: 200 }); };
  await assert.rejects(
    () => mintInstallationToken({ appId: '12345', privateKey: pem, repo: 'owner/repo/extra', fetchImpl: fakeFetch }),
    /Invalid repository/i,
  );
  await assert.rejects(
    () => mintInstallationToken({ appId: '12345', privateKey: pem, repo: '../evil/repo', fetchImpl: fakeFetch }),
    /Invalid repository/i,
  );
  await assert.rejects(
    () => mintInstallationToken({ appId: '12345', privateKey: pem, repo: 'owner/repo?foo=bar', fetchImpl: fakeFetch }),
    /Invalid repository/i,
  );
  assert.equal(called, 0);

  // CLI GITHUB_OUTPUT newline injection prevention
  const dir = mkTmp('r7-ca-ghout-');
  try {
    const outFile = path.join(dir, 'gh_out.txt');
    fs.writeFileSync(outFile, '', 'utf8');
    const script = path.join(ROOT, 'scripts', 'comedy-agent', 'github-app-token.mjs');
    execFileSync(process.execPath, [script], {
      env: {
        ...process.env,
        COMEDY_AGENT_APP_ID: '',
        COMEDY_AGENT_PRIVATE_KEY: '',
        COMEDY_AGENT_TOKEN: 'tok-abc\nINJECTED=evil',
        COMEDY_AGENT_BOT_NAME: 'bot\r\nEXTRA=1',
        GITHUB_OUTPUT: outFile,
      },
      encoding: 'utf8',
    });
    const out = fs.readFileSync(outFile, 'utf8');
    assert.ok(!/^INJECTED=/m.test(out), `GITHUB_OUTPUT allowed newline injection:\n${out}`);
    assert.ok(!/^EXTRA=/m.test(out), `GITHUB_OUTPUT allowed CRLF injection:\n${out}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('language.mjs: translator ignores prototype keys and harnessLanguage strips BOM', () => {
  const tDe = translator('de');
  assert.equal(tDe('toString'), 'toString');
  assert.equal(tDe('constructor'), 'constructor');

  const dir = mkTmp('r7-ca-lang-');
  try {
    fs.writeFileSync(path.join(dir, 'settings.json'), '\uFEFF{"language":"ja"}', 'utf8');
    assert.equal(harnessLanguage({ env: { COMEDY_DATA: dir } }), 'ja');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('config.mjs: displayModel/modelServer/cleanUsernames guard prototype keys and readFileConfig strips BOM', () => {
  const dir = mkTmp('r7-ca-cfg-');
  try {
    const cfgPath = path.join(dir, 'config.json');
    fs.writeFileSync(cfgPath, '\uFEFF{"reviewMode":"deep","usernames":{"qwen:4b":"q4b"}}', 'utf8');
    const cfg = readFileConfig({ configPath: cfgPath });
    assert.equal(cfg.reviewMode, 'deep');
    assert.equal(displayModel(cfg, 'toString'), 'toString');
    assert.equal(displayModel(cfg, 'constructor'), 'constructor');
    assert.equal(modelServer('cloud/openai/gpt-4', { cloudModels: {} }), 'openai');

    const cleaned = cleanUsernames(JSON.parse('{"__proto__":"evil","constructor":"bad","prototype":"bad2","qwen:4b":"good"}'));
    assert.equal(Object.hasOwn(cleaned, '__proto__'), false);
    assert.equal(Object.hasOwn(cleaned, 'constructor'), false);
    assert.equal(Object.hasOwn(cleaned, 'prototype'), false);
    assert.equal(cleaned['qwen:4b'], 'good');

    const saved = saveConfig({ usernames: JSON.parse('{"constructor":"bad","qwen:4b":"good2"}') }, { configPath: cfgPath });
    assert.equal(Object.hasOwn(saved.config.usernames, 'constructor'), false);
    assert.equal(saved.config.usernames['qwen:4b'], 'good2');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('app.mjs: invalid URLs and bad PR numbers return 400 (not 500), and SSE isolates failing listeners', async () => {
  const dir = mkTmp('r7-ca-app-');
  const cfgPath = path.join(dir, 'config.json');
  let startedRun = null;
  let finishRun = null;
  const { server } = createAppServer({
    configPath: cfgPath,
    repoDir: ROOT,
    repo: 'owner/repo',
    fetchImpl: async () => new Response(JSON.stringify({ models: [], data: [] }), { status: 200, headers: { 'content-type': 'application/json' } }),
    runPrImpl: async ({ onProgress }) => {
      onProgress({ phase: 'working', message: 'step 1' });
      startedRun?.();
      await new Promise((r) => { finishRun = r; });
      onProgress({ phase: 'working', message: 'step 2' });
      return { ok: true, summaryBody: 'done' };
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const post = (p, body) => fetch(`${base}${p}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-comedy-agent': '1' },
    body: JSON.stringify(body),
  });
  try {
    const r1 = await post('/api/config', { ollamaUrl: 'ftp://invalid.example' });
    assert.equal(r1.status, 400);

    const r2 = await post('/api/config', { strataUrl: 'file:///etc/passwd' });
    assert.equal(r2.status, 400);

    const r3 = await fetch(`${base}/api/models?ollamaUrl=ftp://bad`);
    assert.equal(r3.status, 400);

    const r4 = await post('/api/strata/test', { strataUrl: 'ftp://bad' });
    assert.equal(r4.status, 400);

    const r5 = await post('/api/review/run', { pr: -5, localOnly: false });
    assert.equal(r5.status, 400);

    const r6 = await post('/api/review/run', { pr: 1.5, localOnly: false });
    assert.equal(r6.status, 400);

    const r7 = await post('/api/username', { model: 'toString', username: '' });
    assert.equal(r7.status, 200);
    const j7 = await r7.json();
    assert.equal(j7.username, '');

    // Start a real job, connect two SSE streams, abruptly destroy the first, and verify the second still gets step 2 + done.
    const started = new Promise((r) => { startedRun = r; });
    const runRes = await post('/api/review/run', { localOnly: true });
    assert.equal(runRes.status, 202);
    await started;

    const req1 = http.get(`${base}/api/review/stream`);
    await new Promise((resolve) => req1.on('response', (res1) => { res1.destroy(); resolve(); }));

    const received = [];
    const donePromise = new Promise((resolve, reject) => {
      const req2 = http.get(`${base}/api/review/stream`, (res2) => {
        res2.setEncoding('utf8');
        let buf = '';
        res2.on('data', (chunk) => {
          buf += chunk;
          for (const part of buf.split('\n\n')) {
            if (part.startsWith('data: ')) {
              const evt = JSON.parse(part.slice(6));
              received.push(evt);
              if (evt.phase === 'done') resolve();
            }
          }
          buf = buf.slice(buf.lastIndexOf('\n\n') + 2);
        });
        res2.on('error', reject);
      });
      req2.on('error', reject);
    });
    finishRun();
    await donePromise;
    assert.ok(received.some((e) => e.message === 'step 2'), 'second SSE client should receive events after first drops');
    assert.ok(received.some((e) => e.phase === 'done'));
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('create-github-app.mjs: blocks non-http installUrl and sets CSP on 400/500 and valid form-action origin', async () => {
  const html = renderResultHtml({
    ok: true,
    title: 'Done',
    message: 'Hi',
    result: { botLogin: 'bot[bot]', appId: '1', botEmail: 'a@b', installUrl: 'javascript:alert(1)' },
  });
  assert.ok(!/href="javascript:/i.test(html), 'javascript: installUrl must not be rendered as an href');

  let startUrl = '';
  const serverPromise = runCreateAppServer({
    repo: 'owner/repo',
    openBrowser: false,
    githubBase: 'https://github.com/extra; script-src unsafe-inline',
    fetchImpl: async () => new Response('boom', { status: 502 }),
    timeoutMs: 10000,
    onReady: ({ startUrl: u }) => { startUrl = u; },
  });
  const serverOutcome = serverPromise.then(() => null, (e) => e);
  // Wait for onReady
  for (let i = 0; i < 50 && !startUrl; i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(startUrl);
  const origin = new URL(startUrl).origin;

  const rStart = await fetch(startUrl);
  assert.equal(rStart.status, 200);
  const cspStart = rStart.headers.get('content-security-policy') || '';
  assert.ok(!cspStart.includes('unsafe-inline; frame-ancestors') && !cspStart.includes('script-src unsafe-inline'), `CSP form-action was injected: ${cspStart}`);
  assert.ok(cspStart.includes('form-action https://github.com;'), `Expected origin-only form-action in CSP: ${cspStart}`);

  const r400 = await fetch(`${origin}/callback?state=invalid&code=abc`);
  assert.equal(r400.status, 400);
  assert.ok(r400.headers.get('content-security-policy'), '400 response must include CSP');

  // Extract valid state from start form action to trigger 500 path
  const startHtml = await rStart.text();
  const stateMatch = /state=([A-Za-z0-9_-]+)/.exec(startHtml);
  assert.ok(stateMatch);
  const r500 = await fetch(`${origin}/callback?state=${stateMatch[1]}&code=bad`);
  assert.equal(r500.status, 500);
  assert.ok(r500.headers.get('content-security-policy'), '500 response must include CSP');

  const err = await serverOutcome;
  assert.ok(err && /conversion failed/i.test(err.message), `Expected conversion failed error, got ${err}`);
});

test('cloud.mjs: redacts Gemini AIza keys, parses HTTP-date Retry-After, clamps retryWait, and guards Claude SSE deltas', async () => {
  const cleaned = cleanProviderText('API key not valid: AIzaSyD1234567890abcdefghijkLMNOPQ failed');
  assert.ok(!cleaned.includes('AIzaSy'), `Gemini key leaked: ${cleaned}`);
  assert.ok(cleaned.includes('[key]'));

  const futureDate = new Date(Date.now() + 5000).toUTCString();
  const waitDate = retryWait({ retryAfter: futureDate }, 0);
  assert.ok(Number.isFinite(waitDate) && waitDate > 0 && waitDate <= 90000, `Expected positive ms for HTTP-date Retry-After, got ${waitDate}`);
  const waitOverflow = retryWait({}, 99);
  assert.ok(Number.isFinite(waitOverflow) && waitOverflow > 0, `Expected fallback wait for high attempt, got ${waitOverflow}`);

  // Claude SSE with missing delta.text should not concatenate "undefined"
  const dir = mkTmp('r7-ca-cloud-');
  try {
    const keysFile = path.join(dir, 'keys.json');
    fs.writeFileSync(keysFile, JSON.stringify({
      version: 1,
      providers: {
        anthropic: { name: 'Anthropic', wire: 'anthropic', baseUrl: 'https://api.anthropic.com', key: 'plain:sk-ant-12345678901234' },
      },
    }));
    let lockReleased = false;
    const ssePayload = [
      'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta"}}',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"hello"}}',
      'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":3}}',
      '',
    ].join('\n');
    const fakeRes = {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/event-stream' }),
      body: {
        getReader() {
          let sent = false;
          return {
            async read() {
              if (sent) return { done: true, value: undefined };
              sent = true;
              return { done: false, value: new TextEncoder().encode(ssePayload) };
            },
            releaseLock() { lockReleased = true; },
          };
        },
      },
    };
    const res = await chatCloud({
      model: 'cloud/anthropic/claude-test',
      messages: [{ role: 'user', content: 'hi' }],
      modelInfo: { cloud: { id: 'anthropic', name: 'Anthropic', wire: 'anthropic', baseUrl: 'https://api.anthropic.com', auth: '', model: 'claude-test', maxOut: 1024, echo: false, keysFile } },
      fetchImpl: async () => fakeRes,
    });
    assert.equal(res.content, 'hello');
    assert.equal(lockReleased, true, 'Claude SSE reader lock must be released');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ollama.mjs: chat retries all 3 strippable 400 flags, OpenAI stream ignores bad tc.index, makeTimeoutSignal handles invalid ms', async () => {
  let calls = 0;
  const fakeFetch = async (_url, opts) => {
    calls++;
    const body = JSON.parse(opts.body);
    if (body.tools) return new Response(JSON.stringify({ error: 'model does not support tools' }), { status: 400 });
    if (body.think !== undefined) return new Response(JSON.stringify({ error: 'unknown field think' }), { status: 400 });
    if (body.format) return new Response(JSON.stringify({ error: 'invalid format schema' }), { status: 400 });
    return new Response(JSON.stringify({ message: { role: 'assistant', content: 'recovered' }, model: 'test:4b' }), { status: 200 });
  };
  const r = await chat({
    baseUrl: 'http://127.0.0.1:11434',
    model: 'test:4b',
    messages: [{ role: 'user', content: 'hi' }],
    tools: [{ type: 'function', function: { name: 'read_file', parameters: {} } }],
    schema: { type: 'object' },
    think: 'on',
    fetchImpl: fakeFetch,
  });
  assert.equal(calls, 4);
  assert.equal(r.content, 'recovered');

  // OpenAI SSE: negative / huge tc.index must not corrupt array or create sparse memory blowup
  let released = false;
  const sse = [
    'data: {"choices":[{"delta":{"tool_calls":[{"index":-1,"id":"c1","function":{"name":"read_file","arguments":"{}"}},{"index":99999999,"id":"c2","function":{"name":"grep","arguments":"{}"}}]}}]}',
    'data: [DONE]',
    '',
  ].join('\n');
  const streamRes = await fetchOpenAIStream('http://127.0.0.1:8080/v1/chat/completions', {
    body: { model: 'm', messages: [], stream: true },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/event-stream' }),
      body: {
        getReader() {
          let done = false;
          return {
            async read() {
              if (done) return { done: true, value: undefined };
              done = true;
              return { done: false, value: new TextEncoder().encode(sse) };
            },
            releaseLock() { released = true; },
          };
        },
      },
    }),
  });
  assert.equal(released, true);
  assert.ok(streamRes.toolCalls.length <= 2, `Expected compact toolCalls array, got length ${streamRes.toolCalls.length}`);
  assert.equal(Object.hasOwn(streamRes.toolCalls, '-1'), false);

  // makeTimeoutSignal with 0 or NaN must not immediately abort
  const ts = makeTimeoutSignal(0, undefined, 'Test');
  try {
    await new Promise((res) => setTimeout(res, 20));
    assert.equal(ts.signal.aborted, false);
  } finally {
    ts.cleanup();
  }
});

test('analyzers.mjs: -U0 deletion hunk at line 0 reconstructs before file at index 0, not end of file', async () => {
  const dir = mkTmp('r7-ca-ana-');
  try {
    const filePath = path.join(dir, 'public', 'sample.js');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    // Old file: line 1 `const a = 1;`, line 2 ``el.innerHTML = `<p>Old ${user}</p>`;``, line 3 `const c = 3;`
    // New file deletes line 1 (-U0: @@ -1,1 +0,0 @@) and only changes static text 'Old' -> 'New' on line 2 (now line 1).
    fs.writeFileSync(filePath, [
      'el.innerHTML = `<p>New ${user}</p>`;',
      'const c = 3;',
    ].join('\n'), 'utf8');
    const patch = [
      'diff --git a/public/sample.js b/public/sample.js',
      '--- a/public/sample.js',
      '+++ b/public/sample.js',
      '@@ -1,1 +0,0 @@',
      '-const a = 1;',
      '@@ -2,1 +1,1 @@',
      '-el.innerHTML = `<p>Old ${user}</p>`;',
      '+el.innerHTML = `<p>New ${user}</p>`;',
    ].join('\n');
    const res = await runDeterministicAnalyzers({
      files: [{ path: 'public/sample.js', patch }],
      allFiles: ['public/sample.js'],
      repoDir: dir,
    });
    const xss = [...res.certain, ...res.heuristic].find((f) => f.ruleId === 'security-static');
    assert.equal(xss, undefined, `Should not flag unchanged innerHTML expression when line 1 was deleted with -U0: ${JSON.stringify(xss)}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('review-engine.mjs: splitDiff handles CRLF diffs and readReviewer normalizes backslashes', () => {
  const crlfDiff = [
    'diff --git a/lib/foo.js b/lib/foo.js',
    'index 1111111..2222222 100644',
    '--- a/lib/foo.js',
    '+++ b/lib/foo.js',
    '@@ -1,1 +1,2 @@',
    ' const a = 1;',
    '+const b = 2;',
  ].join('\r\n');
  const parts = splitDiff(crlfDiff);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].path, 'lib/foo.js');
  assert.ok(!parts[0].path.includes('\r'));

  const parsed = readReviewer(
    [JSON.stringify({ files_read: ['lib\\foo.js'], findings: [{ path: 'lib\\foo.js', line: 2, title: 'Bug', why: 'Broken', severity: 'high' }] })],
    ['lib/foo.js'],
  );
  assert.deepEqual(parsed.missing, []);
  assert.equal(parsed.findings[0].path, 'lib/foo.js');
});

test('fix-agent.mjs: repairToolArgs guards prototype names and userIdentity encodes/validates login', () => {
  assert.doesNotThrow(() => repairToolArgs('toString', { path: 'a.js' }));
  assert.deepEqual(repairToolArgs('toString', { path: 'a.js' }), { path: 'a.js' });

  const calls = [];
  const fakeGh = (args) => { calls.push(args); return JSON.stringify({ id: 42, name: 'Octo' }); };
  const bad = userIdentity(fakeGh, '../repos/evil/org');
  assert.equal(calls.length, 0, `userIdentity must not call gh api with traversal login: ${JSON.stringify(calls)}`);
  assert.ok(bad.email.includes('@users.noreply.github.com'));

  const good = userIdentity(fakeGh, 'octocat');
  assert.equal(calls.length, 1);
  assert.equal(good.name, 'Octo');
});

test('strata.mjs: rejects unsafe strataProfile names and clamps non-positive pollMs in ensureStrata', async () => {
  const dir = mkTmp('r7-ca-strata-');
  try {
    const fakeCli = path.join(dir, process.platform === 'win32' ? 'strata.cmd' : 'strata');
    fs.writeFileSync(fakeCli, '@echo off\r\n', 'utf8');
    const badRes = installStrataBackgroundServiceSync(
      { strataProfile: 'bad" && calc.exe', strataUrl: 'http://127.0.0.1:8080' },
      { env: { ...process.env, COMEDY_STRATA_CLI: fakeCli }, platform: 'win32', dir, dryRun: true },
    );
    assert.equal(badRes.ok, false);
    assert.match(badRes.error, /invalid|profile/i);

    const prepRes = await prepareStrataStart(
      { strataProfile: 'bad; whoami', strataUrl: 'http://127.0.0.1:8080' },
      { env: { ...process.env, COMEDY_STRATA_CLI: fakeCli }, platform: 'linux', dir },
    );
    assert.equal(prepRes.ok, false);
    assert.match(prepRes.error, /invalid|profile/i);

    // ensureStrata with pollMs: 0 should not spin hundreds of iterations in 120ms
    let polls = 0;
    const ensureRes = await ensureStrata(
      { strataUrl: 'http://127.0.0.1:8080', strataAutoStart: true, strataProfile: 'good-profile', models: { reviewer: 'strata/m1' } },
      {
        env: { ...process.env, COMEDY_STRATA_CLI: fakeCli },
        platform: 'linux',
        waitMs: 120,
        pollMs: 0,
        launchImpl: () => {},
        fetchImpl: async () => { polls++; return new Response(JSON.stringify({ data: [] }), { status: 200 }); },
      },
    );
    assert.equal(ensureRes.ready, false);
    assert.ok(polls < 10, `ensureStrata tight-spun with pollMs: 0 (${polls} polls in 120ms)`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ui/client.js: guards SSE JSON.parse, usernames prototype lookups, and overlapping showConfirm modals', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'comedy-agent', 'ui', 'client.js'), 'utf8');
  assert.ok(!/es\.onmessage\s*=\s*\(evt\)\s*=>\s*\{\s*const msg = JSON\.parse\(evt\.data\);/.test(src), 'es.onmessage should guard JSON.parse in try/catch');
  assert.ok(!/config\.usernames\?\.\[/.test(src), 'ui/client.js should use Object.hasOwn helper for usernames lookup');
  assert.ok(/Escape/.test(src.slice(src.indexOf('function showConfirm'), src.indexOf('function showConfirm') + 900)), 'showConfirm should dismiss on Escape');
});
