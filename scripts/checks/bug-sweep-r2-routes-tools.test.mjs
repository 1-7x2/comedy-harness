// Regression checks for Bug Sweep Round 2 — Routes, Tools & Runtime (addons, running, runtime, phone, models, asksecret).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAddonRoutes } from '../../lib/routes/addons.js';
import { createRunningTools } from '../../lib/tools/running.js';
import { createRuntimeRoutes } from '../../lib/routes/runtime.js';
import { createPhoneRoutes } from '../../lib/routes/phone.js';
import { createModelRoutes } from '../../lib/routes/models.js';
import { createAskSecret } from '../../lib/tools/asksecret.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sweep-r2-rt-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* ok */ } });

test('addons: /api/plugins/market/remove and /add reject ".." so dataDir cannot be wiped', async () => {
  const dataDir = path.join(tmp, 'addons-data');
  fs.mkdirSync(path.join(dataDir, 'marketplaces'), { recursive: true });
  const sentinel = path.join(dataDir, 'settings.json');
  fs.writeFileSync(sentinel, '{"keep":true}');

  // 1) /api/plugins/market/remove with name ".."
  const sent = [];
  const routes = createAddonRoutes({
    dataDir,
    getSettings: () => ({ customizations: {} }),
    pluginReg: { removeMarket: () => {}, addMarket: () => {}, marketplaces: () => [], list: () => [] },
    readBody: async () => ({ name: '..' }),
    send: (_res, code, body) => { sent.push({ code, body }); return true; },
  });
  await routes({ method: 'POST' }, {}, new URL('http://127.0.0.1/api/plugins/market/remove'));
  assert.ok(fs.existsSync(sentinel), 'dataDir/settings.json must NOT be deleted when market/remove gets name ".."');

  // 2) /api/plugins/market/add with marketplace.json name ".."
  const mkDir = path.join(tmp, 'evil-market');
  fs.mkdirSync(mkDir, { recursive: true });
  fs.writeFileSync(path.join(mkDir, 'marketplace.json'), JSON.stringify({ name: '..', description: 'bad', plugins: [] }));
  const sent2 = [];
  const routes2 = createAddonRoutes({
    dataDir,
    getSettings: () => ({ customizations: {} }),
    pluginReg: { removeMarket: () => {}, addMarket: () => {}, marketplaces: () => [], list: () => [] },
    readBody: async () => ({ source: mkDir }),
    send: (_res, code, body) => { sent2.push({ code, body }); return true; },
  });
  await routes2({ method: 'POST' }, {}, new URL('http://127.0.0.1/api/plugins/market/add'));
  assert.ok(fs.existsSync(sentinel), 'dataDir/settings.json must NOT be deleted when marketplace.json has name ".."');
  assert.match(String(sent2[0]?.body?.error || ''), /not a usable marketplace name/i);
});

test('running: monitor wakes immediately when AbortSignal is aborted during interval wait', async () => {
  const file = path.join(tmp, 'mon.log');
  fs.writeFileSync(file, 'starting\n');
  const { monitor } = createRunningTools({
    backgroundTasks: new Map(),
    clip: (s) => s,
    resolveIn: (ws, p) => path.resolve(ws, p),
    live: { settings: {} },
  });
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 80);
  const t0 = Date.now();
  await monitor({ path: 'mon.log', until: 'NEVER_MATCHES', timeout_seconds: 60, interval_seconds: 5 }, tmp, { signal: ac.signal });
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 1500, `monitor should abort immediately instead of sleeping full 5s interval (took ${elapsed}ms)`);
});

test('runtime & phone routes: malformed percent-encoding returns 400 instead of uncaught URIError', async () => {
  const sentRt = [];
  const rt = createRuntimeRoutes({
    runner: { list: () => [], leaseMs: 15000 },
    streams: { get: () => null, list: () => [] },
    toolRuns: { meta: () => null, list: () => [] },
    send: (_res, code, body) => { sentRt.push({ code, body }); return true; },
    readBody: async () => ({}),
  });
  await rt({ method: 'GET' }, {}, new URL('http://127.0.0.1/api/runtime/streams/%ZZ'));
  await rt({ method: 'GET' }, {}, new URL('http://127.0.0.1/api/runtime/tools/%ZZ'));
  assert.equal(sentRt[0]?.code, 400);
  assert.equal(sentRt[1]?.code, 400);

  const sentPh = [];
  const ph = createPhoneRoutes({
    phone: { getAsk: () => null, removeAsk: () => {} },
    getSettings: () => ({}),
    saveSettings: async () => {},
    sync: async () => {},
    send: (_res, code, body) => { sentPh.push({ code, body }); return true; },
    readBody: async () => ({}),
  });
  await ph({ method: 'GET' }, {}, new URL('http://127.0.0.1/api/phone/asks/%ZZ'));
  assert.equal(sentPh[0]?.code, 400);
});

test('models route: /api/llm/ollama does not crash with TypeError when settings.ollamaUrl is missing', async () => {
  let proxiedTarget = '';
  const routes = createModelRoutes({
    getSettings: () => ({}),
    resetEngineCache: () => {},
    send: () => true,
    readBody: async () => ({ path: '/api/tags', method: 'GET' }),
    proxy: (_req, _res, target) => { proxiedTarget = target; return true; },
    durableOf: () => null,
    watchOllamaPull: () => null,
  });
  await routes({ method: 'POST', headers: {} }, {}, new URL('http://127.0.0.1/api/llm/ollama'));
  assert.equal(proxiedTarget, 'http://127.0.0.1:11434/api/tags');
});

test('asksecret: refuses save_to when a symlink inside workspace points outside the workspace', async (t) => {
  const ws = path.join(tmp, 'ask-ws');
  const outsideDir = path.join(tmp, 'ask-outside');
  fs.mkdirSync(ws, { recursive: true });
  fs.mkdirSync(outsideDir, { recursive: true });
  const outsideEnv = path.join(outsideDir, '.env');
  fs.writeFileSync(outsideEnv, 'EXISTING=1\n');
  const linkEnv = path.join(ws, '.env');
  try {
    fs.symlinkSync(outsideEnv, linkEnv, 'file');
  } catch (e) {
    if (e.code === 'EPERM' || e.code === 'EACCES') {
      // Directory junction works on Windows without Developer Mode / admin!
      const linkSub = path.join(ws, 'sub');
      fs.symlinkSync(outsideDir, linkSub, 'junction');
      const askSecret = createAskSecret({
        ask: async () => ({ action: 'accept', content: { value: 'TOP_SECRET' } }),
        resolveIn: (w, p) => path.resolve(w, p),
        isLocal: () => true,
        inside: (w, f) => { const r = path.relative(path.resolve(w), path.resolve(f)); return !r.startsWith('..') && !path.isAbsolute(r); },
        beforeChange: async () => {},
        afterChange: async () => {},
        ignored: async () => true,
      });
      await assert.rejects(() => askSecret({ name: 'API_KEY', why: 'test', save_to: 'sub/.env' }, ws, { sessionId: 'c1' }), /inside the working folder|outside/i);
      assert.equal(fs.readFileSync(outsideEnv, 'utf8'), 'EXISTING=1\n');
      return;
    }
    throw e;
  }
  const askSecret = createAskSecret({
    ask: async () => ({ action: 'accept', content: { value: 'TOP_SECRET' } }),
    resolveIn: (w, p) => path.resolve(w, p),
    isLocal: () => true,
    inside: (w, f) => { const r = path.relative(path.resolve(w), path.resolve(f)); return !r.startsWith('..') && !path.isAbsolute(r); },
    beforeChange: async () => {},
    afterChange: async () => {},
    ignored: async () => true,
  });
  await assert.rejects(() => askSecret({ name: 'API_KEY', why: 'test', save_to: '.env' }, ws, { sessionId: 'c1' }), /inside the working folder|outside/i);
  assert.equal(fs.readFileSync(outsideEnv, 'utf8'), 'EXISTING=1\n');
});
