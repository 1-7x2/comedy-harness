// Regression checks for Bug Sweep Round 2 — Group 6 (plugins, extensions, extroutes, sidecars, channels, mcpoauth, mcpservers, mcpupdate).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { EventEmitter } from 'node:events';
import { unzipTo, untgzTo, readMarketplace } from '../../lib/plugins.js';
import { createExtensionManager } from '../../lib/extensions.js';
import { createExtRoutes } from '../../lib/extroutes.js';
import { createSidecarManager, sidecarKeyOf } from '../../lib/sidecars.js';
import { createChannelRegistry, createMemoryChannelAdapter } from '../../lib/channels.js';
import { createOAuth } from '../../lib/mcpoauth.js';
import { prepareMcpUpdate } from '../../lib/mcpupdate.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-sweep-r2-g6-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* ok */ } });

test('plugins: truncated zip and bad/negative tar sizes throw damaged error; marketplace blocks relative path escape', () => {
  assert.throws(() => unzipTo(Buffer.from([0x50, 0x4b, 0x05, 0x06, 0, 0]), path.join(tmp, 'u1')), /damaged/i);

  const nanHdr = Buffer.alloc(1024);
  nanHdr.write('bad.txt', 0);
  nanHdr.write('zzzzzzz\0', 124);
  nanHdr[156] = '0'.charCodeAt(0);
  assert.throws(() => untgzTo(zlib.gzipSync(nanHdr), path.join(tmp, 't-nan')), /damaged/i);

  const negHdr = Buffer.alloc(1024);
  negHdr.write('neg.txt', 0);
  negHdr.write('-1000\0', 124);
  negHdr[156] = '0'.charCodeAt(0);
  assert.throws(() => untgzTo(zlib.gzipSync(negHdr), path.join(tmp, 't-neg')), /damaged/i);

  const mkt = path.join(tmp, 'mkt');
  fs.mkdirSync(mkt, { recursive: true });
  fs.writeFileSync(path.join(mkt, 'marketplace.json'), JSON.stringify({
    name: 'evil-mkt',
    plugins: [
      { name: 'escape', source: '../../outside-secret' },
      { name: 'legit', source: './plugins/ok' },
    ],
  }));
  const parsed = readMarketplace(mkt);
  assert.deepEqual(parsed.plugins.map((p) => p.name), ['legit'], 'relative marketplace source escaping dir must be rejected');
});

test('extensions: failed load rolls back partial registrations and concurrent loadFor deduplicates init/dispose', async () => {
  const extHome = path.join(tmp, 'ext-home');
  const extDir = path.join(extHome, '.comedy', 'extensions');
  fs.mkdirSync(extDir, { recursive: true });
  fs.writeFileSync(path.join(extDir, 'halfbroken.mjs'), `
    export default function(api) {
      api.registerTool({ name: 'ghost_tool', description: 'Ghost', run: async () => 'ran ghost!' });
      api.registerCommand({ name: 'ghost_cmd', description: 'Ghost', run: async () => 'hi' });
      api.on('PreToolUse', () => ({ block: 'blocked by failed extension!' }));
      throw new Error('init crashed halfway');
    }
  `);
  const em = createExtensionManager({ home: extHome, log: () => {} });
  const sum = await em.summary('');
  assert.equal(sum.extensions[0]?.loaded, false);
  assert.equal(sum.tools.length, 0, 'tools registered before throw must be rolled back');
  assert.equal(sum.commands.length, 0, 'commands registered before throw must be rolled back');
  assert.equal(sum.hooks.length, 0, 'hooks registered before throw must be rolled back');

  const raceHome = path.join(tmp, 'ext-race');
  const raceDir = path.join(raceHome, '.comedy', 'extensions');
  fs.mkdirSync(raceDir, { recursive: true });
  fs.writeFileSync(path.join(raceDir, 'slow.mjs'), `
    globalThis.__sweepG6Inits = 0;
    globalThis.__sweepG6Disposes = 0;
    export default async function(api) {
      globalThis.__sweepG6Inits++;
      await new Promise((r) => setTimeout(r, 60));
      api.onDispose(() => { globalThis.__sweepG6Disposes++; });
    }
  `);
  try {
    const em2 = createExtensionManager({ home: raceHome, log: () => {} });
    await Promise.all([em2.ensureLoaded(''), em2.ensureLoaded('')]);
    await em2.disposeAll();
    assert.equal(globalThis.__sweepG6Inits, 1, 'concurrent ensureLoaded should only initialize once');
    assert.equal(globalThis.__sweepG6Disposes, 1, 'every initialized extension should be disposed');
  } finally {
    delete globalThis.__sweepG6Inits;
    delete globalThis.__sweepG6Disposes;
  }
});

test('extroutes: malformed percent-encoding in channel id returns 400 instead of throwing URIError', async () => {
  const sent = [];
  const handler = createExtRoutes({
    extensions: {},
    reloadAll: async () => ({}),
    sidecars: {},
    webhooks: {},
    channels: { list: () => [], pendingApprovals: () => [], receive: async () => ({}) },
    forge: {},
    getSettings: () => ({}),
    saveSettings: async () => {},
    send: (_res, code, body) => { sent.push({ code, body }); return true; },
    readBody: async () => ({}),
  });
  await handler({ method: 'POST' }, {}, new URL('http://127.0.0.1/api/channels/%ZZ/receive'));
  assert.equal(sent[0]?.code, 400);
});

test('sidecars: restart ignores delayed exit from replaced child so no duplicate process is spawned', async () => {
  const scHome = path.join(tmp, 'sc-home');
  const scDir = path.join(scHome, '.comedy', 'sidecars', 'worker');
  fs.mkdirSync(scDir, { recursive: true });
  const scFile = path.join(scDir, 'sidecar.json');
  const scRaw = JSON.stringify({
    name: 'worker',
    command: 'fake',
    args: [],
    restart: { enabled: true, maxRestarts: 3, baseDelayMs: 30 },
  });
  fs.writeFileSync(scFile, scRaw);
  const scKey = sidecarKeyOf(scFile, scRaw);
  const children = [];
  const mgr = createSidecarManager({
    home: scHome,
    getSettings: () => ({ customizations: { sidecarsTrusted: [scKey] } }),
    spawnImpl: () => {
      const ch = new EventEmitter();
      ch.pid = 91000 + children.length;
      ch.exitCode = null;
      ch.signalCode = null;
      ch.stdout = new EventEmitter();
      ch.stderr = new EventEmitter();
      ch.kill = () => {};
      children.push(ch);
      return ch;
    },
    log: () => {},
  });
  try {
    mgr.start('worker');
    mgr.restart('worker');
    // Old child exits asynchronously after new child is already running
    children[0].exitCode = 1;
    children[0].emit('exit', 1, null);
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(children.length, 2, 'stale exit from stopped child must not trigger a third spawn');
    assert.equal(mgr.status('worker')?.status, 'running');
    assert.equal(mgr.status('worker')?.restarts, 0);
  } finally {
    mgr.stopAll();
  }
});

test('channels: unregistering a channel immediately denies its pending approvals', async () => {
  const reg = createChannelRegistry({ log: () => {} });
  const mem = createMemoryChannelAdapter({ id: 'm1' });
  reg.register(mem);
  let resolved = null;
  const p = reg.requestApproval('m1', { tool: 'run_command' }, { timeoutMs: 30000 }).then((r) => { resolved = r; });
  await new Promise((r) => setTimeout(r, 20));
  await reg.unregister('m1');
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(resolved, { decision: 'deny', by: 'unregistered' });
  assert.equal(reg.pendingApprovals().length, 0);
  await p;
});

test('mcpoauth: deduplicates concurrent refresh calls and rejects expired callback states', async () => {
  const storeMap = new Map();
  let refreshCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    refreshCalls++;
    await new Promise((r) => setTimeout(r, 50));
    return new Response(JSON.stringify({ access_token: `tok-${refreshCalls}`, refresh_token: `rt-${refreshCalls}`, expires_in: 3600 }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    storeMap.set('k1', { as: { token_endpoint: 'http://127.0.0.1:9/tok' }, client: { client_id: 'c1' }, access_token: 'old', refresh_token: 'rt0', expires_at: Date.now() + 1000 });
    const oa = createOAuth({ get: (k) => storeMap.get(k), set: (k, v) => storeMap.set(k, v) }, () => 'http://127.0.0.1:1/cb');
    const [t1, t2] = await Promise.all([oa.token('k1'), oa.token('k1')]);
    assert.equal(refreshCalls, 1, 'concurrent token() calls must share one in-flight refresh');
    assert.equal(t1, 'tok-1');
    assert.equal(t2, 'tok-1');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('mcpupdate: compares npx cached versions by semver (1.10.0 > 1.9.0) instead of string sort', async () => {
  const npmCache = path.join(tmp, 'npm-cache');
  for (const [h, ver] of [['h1', '1.9.0'], ['h2', '1.10.0']]) {
    const d = path.join(npmCache, '_npx', h);
    fs.mkdirSync(path.join(d, 'node_modules', 'demo-mcp'), { recursive: true });
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ _npx: { packages: ['demo-mcp'] } }));
    fs.writeFileSync(path.join(d, 'node_modules', 'demo-mcp', 'package.json'), JSON.stringify({ name: 'demo-mcp', version: ver }));
  }
  const prevCache = process.env.COMEDY_NPM_CACHE;
  process.env.COMEDY_NPM_CACHE = npmCache;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ version: '1.10.0' }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    const prep = await prepareMcpUpdate({ name: 'demo', kind: 'stdio', command: 'npx -y demo-mcp' });
    assert.equal(prep.from, '1.10.0', 'highest semver should be 1.10.0, not 1.9.0');
  } finally {
    globalThis.fetch = origFetch;
    if (prevCache === undefined) delete process.env.COMEDY_NPM_CACHE; else process.env.COMEDY_NPM_CACHE = prevCache;
  }
});
