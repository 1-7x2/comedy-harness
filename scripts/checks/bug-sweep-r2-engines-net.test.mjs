// Regression checks for Bug Sweep Round 2 — Group 7 (netproxy, ollamacalls, ollamactx, llm, router, downloadcheck, selfupdate, providercalls).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { isHostAllowed, createNetProxy } from '../../lib/netproxy.js';
import { createOllamaCalls } from '../../lib/ollamacalls.js';
import { ollamaLimits } from '../../lib/ollamactx.js';
import { llmComplete } from '../../lib/llm.js';
import { routeTurn } from '../../lib/router.js';
import { createDownloadCheck } from '../../lib/downloadcheck.js';
import { downloadAndVerifyRelease, sha256Buffer } from '../../lib/selfupdate.js';
import { createProviderCalls } from '../../lib/providercalls.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sweep-r2-g7-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* ok */ } });

test('netproxy: blocks IPv4-mapped IPv6, 0.0.0.0, and decimal/octal IP bypasses and rejects invalid CONNECT port without crashing', async () => {
  assert.equal(isHostAllowed('::ffff:127.0.0.1', { mode: 'on', port: 3456, selfPort: 3456 }).allowed, false);
  assert.equal(isHostAllowed('::ffff:7f00:1', { mode: 'on', port: 3456, selfPort: 3456 }).allowed, false);
  assert.equal(isHostAllowed('0.0.0.0', { mode: 'on', port: 3456, selfPort: 3456 }).allowed, false);
  assert.equal(isHostAllowed('::', { mode: 'on', port: 3456, selfPort: 3456 }).allowed, false);
  assert.equal(isHostAllowed('2130706433', { mode: 'on', port: 3456, selfPort: 3456 }).allowed, false);
  assert.equal(isHostAllowed('::ffff:169.254.169.254', { mode: 'on', port: 80 }).allowed, false);
  assert.equal(isHostAllowed('::ffff:a9fe:a9fe', { mode: 'on', port: 80 }).allowed, false);
  assert.equal(isHostAllowed('2852039166', { mode: 'on', port: 80 }).allowed, false);

  const proxy = createNetProxy({ mode: 'on' });
  const { port: proxyPort } = await proxy.start();
  let uncaught = null;
  const onUncaught = (e) => { uncaught = e; };
  process.once('uncaughtException', onUncaught);
  try {
    const resp = await new Promise((resolve) => {
      let data = '';
      const s = net.connect(proxyPort, '127.0.0.1', () => {
        s.write('CONNECT example.com:99999 HTTP/1.1\r\nHost: example.com:99999\r\n\r\n');
      });
      s.on('data', (d) => { data += d; });
      s.on('close', () => resolve(data));
      s.on('error', () => resolve(data));
      setTimeout(() => { s.destroy(); resolve(data); }, 400);
    });
    assert.equal(uncaught, null, `proxy threw uncaught exception: ${uncaught?.message}`);
    assert.match(resp, /^HTTP\/1\.1 400 /);
  } finally {
    process.removeListener('uncaughtException', onUncaught);
    await proxy.close();
  }
});

test('ollamacalls: ollamaPull rejects when stream ends without status="success"', async () => {
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/pull') {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.write(JSON.stringify({ status: 'pulling manifest' }) + '\n');
      res.write(JSON.stringify({ status: 'pulling abc', digest: 'abc', total: 1000, completed: 200 }) + '\n');
      res.end();
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const { ollamaPull } = createOllamaCalls({ getSettings: () => ({ ollamaUrl: `http://127.0.0.1:${srv.address().port}` }) });
    await assert.rejects(() => ollamaPull('demo:1b'), /before finishing|didn.?t finish/i);
  } finally {
    srv.close();
  }
});

test('ollamactx: ollamaLimits throws on HTTP 500 instead of caching empty models', async () => {
  const srv = http.createServer((_req, res) => {
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'server error' }));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    await assert.rejects(() => ollamaLimits(`http://127.0.0.1:${srv.address().port}`, { force: true }), /HTTP 500/);
  } finally {
    srv.close();
  }
});

test('llm: llmComplete avoids /v1/v1/messages on Anthropic /v1 base URL and honors timeout even with signal', async () => {
  let seenUrl = '';
  const out = await llmComplete({
    settings: {},
    cloudTarget: () => ({ p: { id: 'anthropic', wire: 'anthropic' }, key: 'k', base: 'http://127.0.0.1:9/v1' }),
    providerHeaders: () => ({}),
    fetch: async (u) => {
      seenUrl = u;
      return new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { status: 200 });
    },
  }, 'anthropic:claude', [{ role: 'user', content: 'hi' }]);
  assert.equal(out, 'ok');
  assert.equal(seenUrl, 'http://127.0.0.1:9/v1/messages');

  const ac = new AbortController();
  await assert.rejects(() => llmComplete({
    settings: {},
    cloudTarget: () => ({ p: { id: 'openai', wire: 'openai' }, key: 'k', base: 'http://127.0.0.1:9/v1' }),
    providerHeaders: () => ({}),
    fetch: (_u, init) => new Promise((_res, rej) => {
      init.signal.addEventListener('abort', () => rej(init.signal.reason || new Error('aborted')));
    }),
  }, 'openai:gpt-5', [{ role: 'user', content: 'hi' }], { signal: ac.signal, timeout: 60 }), /timeout|abort/i);
});

test('router: picks unloaded local vision model instead of loaded text-only model for image turn', () => {
  const routed = routeTurn({
    text: 'what is in this screenshot?',
    attachments: [{ kind: 'image' }],
    online: false,
    candidates: [
      { provider: 'ollama', name: 'llama3.2:3b', local: true, loaded: true, vision: false, caps: ['completion', 'tools'] },
      { provider: 'ollama', name: 'gemma4:e4b', local: true, loaded: false, vision: true, caps: ['completion', 'tools', 'vision'] },
    ],
  });
  assert.equal(routed?.name, 'gemma4:e4b');
});

test('downloadcheck: does not throw when command references a script path outside the workspace', () => {
  const { isDownloadCommand } = createDownloadCheck({
    resolveIn: (ws, p) => {
      const full = path.resolve(ws, p);
      if (!full.startsWith(path.resolve(ws))) throw new Error('outside workspace');
      return full;
    },
  });
  assert.doesNotThrow(() => isDownloadCommand('node ../outside.js', path.join(tmp, 'ws')));
  assert.doesNotThrow(() => isDownloadCommand('../outside.ps1', path.join(tmp, 'ws')));
});

test('selfupdate: downloadAndVerifyRelease enforces maxBytes while streaming instead of buffering whole body first', async () => {
  const destDir = path.join(tmp, 'dl-cap');
  let chunksRead = 0;
  const hash = sha256Buffer(Buffer.from('x'));
  const plan = {
    tag: 'v1.0.1',
    version: '1.0.1',
    asset: { name: 'app.zip', url: 'https://example.test/app.zip' },
    sumsAsset: { name: 'SHA256SUMS', url: 'https://example.test/SHA256SUMS' },
  };
  const fetchImpl = async (url) => {
    if (url.endsWith('SHA256SUMS')) return new Response(`${hash}  app.zip\n`, { status: 200 });
    const stream = new ReadableStream({
      pull(controller) {
        chunksRead++;
        if (chunksRead > 50) { controller.close(); return; }
        controller.enqueue(new Uint8Array(1024));
      },
    });
    return new Response(stream, { status: 200 });
  };
  await assert.rejects(() => downloadAndVerifyRelease({ plan, destDir, fetchImpl, maxBytes: 4096 }), /larger than|exceeds size limit/i);
  assert.ok(chunksRead <= 10, `expected streaming abort near maxBytes, read ${chunksRead} chunks`);
});

test('providercalls: providerLogin immediately rejects on pre-aborted signal without waiting 5 minutes', async () => {
  const calls = createProviderCalls({
    catalogModels: () => null,
    engineModels: () => [],
    engineTargets: () => [],
    extensions: { getProviderSync: () => null },
    getSettings: () => ({}),
    netError: (e) => String(e),
    openInUserBrowser: () => {},
    providerOAuth: {
      start: async () => ({ flow: 'pkce', url: 'https://example.test/auth' }),
      status: () => ({ signedIn: false }),
    },
  });
  const ac = new AbortController();
  ac.abort();
  const t0 = Date.now();
  await assert.rejects(() => calls.providerLogin('openai', { signal: ac.signal, open: false, wait: true }), /stopped/i);
  assert.ok(Date.now() - t0 < 500, 'pre-aborted signal should reject immediately');
});
