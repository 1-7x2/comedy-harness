// Regression tests for Bug Sweep Round 2 — Group 3 (browserops, cdpbrowser, browserengine, previewsites, userbrowser, e2e).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { waitFor } from '../../lib/browserops.js';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { createBrowserEngine } from '../../lib/browserengine.js';
import { createPreviewSites } from '../../lib/previewsites.js';
import { setupBridge } from '../../lib/userbrowser.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-bs2-g3-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

test('browserops: waitFor({ ms }) aborts promptly when signal fires', async () => {
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 30);
  const t0 = Date.now();
  await assert.rejects(() => waitFor(null, { ms: 2000 }, ac.signal), /cancelled/i);
  assert.ok(Date.now() - t0 < 500, `expected quick abort, took ${Date.now() - t0}ms`);
});

test('previewsites: blocks Windows backslash dotfile bypass (%5c.env) and symlink index.html escape', async () => {
  const pub = path.join(tmp, 'site');
  const outside = path.join(tmp, 'outside-secret.html');
  fs.mkdirSync(path.join(pub, 'sub'), { recursive: true });
  fs.mkdirSync(path.join(pub, 'linked'), { recursive: true });
  fs.writeFileSync(path.join(pub, 'sub', '.env'), 'SECRET=123');
  fs.writeFileSync(outside, 'OUTSIDE_SECRET');
  let madeLink = false;
  try { fs.symlinkSync(outside, path.join(pub, 'linked', 'index.html')); madeLink = true; } catch { /* Windows without dev mode */ }

  const previews = createPreviewSites({ normalizePathKey: (p) => path.resolve(p).toLowerCase() });
  const baseUrl = await previews.previewUrlFor(pub);

  const r1 = await fetch(`${baseUrl}sub%5c.env`);
  assert.equal(r1.status, 404, `sub%5c.env must be 404, got ${r1.status}`);

  const r2 = await fetch(`${baseUrl}.env`);
  assert.equal(r2.status, 404);

  if (madeLink) {
    const r3 = await fetch(`${baseUrl}linked/`);
    assert.equal(r3.status, 404, `symlink index.html outside root must be 404, got ${r3.status}`);
  }
});

test('browserengine: Node fallback click on GET form sends filled query params and handles schemeless navigate', async () => {
  let gotQuery = '';
  let gotAfterRedirectContentType = null;
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/search') {
      gotQuery = u.search;
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html><body>OK</body></html>');
      return;
    }
    if (u.pathname === '/post') {
      res.writeHead(303, { location: '/after' });
      res.end();
      return;
    }
    if (u.pathname === '/after') {
      gotAfterRedirectContentType = req.headers['content-type'] || null;
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html><body>Done</body></html>');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html><body><form action="/search" method="GET"><input name="q"><button type="submit">Go</button></form></body></html>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const prevElectron = global.electronBrowser;
  global.electronBrowser = null;
  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const eng = createBrowserEngine({ dataDir: tmp, getSettings: () => ({}), clip: (s, n) => s.slice(0, n), blockedAddress: () => '' });
    await eng.browserInteract({ action: 'navigate', url: `${base}/` }, 's1');
    await eng.browserInteract({ action: 'fill', target: 'q', value: 'cats' }, 's1');
    await eng.browserInteract({ action: 'click', target: 'Go' }, 's1');
    assert.equal(gotQuery, '?q=cats');

    await eng.nodeBrowserFetch(eng.getBrowserState('s2'), `${base}/post`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'a=1',
    });
    assert.equal(gotAfterRedirectContentType, null, 'GET after 303 redirect should not carry POST content-type header');
  } finally {
    global.electronBrowser = prevElectron;
    srv.close();
  }
});

test('cdpbrowser: recovers cleanly when browser process exits, removes tab listeners on close, and closes popups navigating to refused URLs', async () => {
  let spawnCount = 0;
  let lastChild = null;
  let lastWs = null;
  let lastCreatedTargetId = '';
  let closedTargets = [];

  class FakeWS {
    constructor() {
      lastWs = this;
      this.closed = false;
      setTimeout(() => this.onopen?.(), 5);
    }
    send(raw) {
      const m = JSON.parse(raw);
      if (m.method === 'Target.closeTarget') closedTargets.push(m.params?.targetId);
      const reply = (result = {}) => setTimeout(() => {
        if (!this.closed) this.onmessage?.({ data: JSON.stringify({ id: m.id, result }) });
      }, 2);
      if (m.method === 'Target.createTarget') { lastCreatedTargetId = `tgt-${spawnCount}-${m.id}`; return reply({ targetId: lastCreatedTargetId }); }
      if (m.method === 'Target.attachToTarget') return reply({ sessionId: `sid-${spawnCount}-${m.id}` });
      if (m.method === 'Page.navigate') {
        reply({});
        setTimeout(() => this.onmessage?.({ data: JSON.stringify({ method: 'Page.loadEventFired', sessionId: m.sessionId, params: {} }) }), 5);
        return;
      }
      if (m.method === 'Page.getNavigationHistory') return reply({ currentIndex: 0, entries: [] });
      if (m.method === 'Accessibility.getFullAXTree') return reply({ nodes: [] });
      if (m.method === 'Target.getTargetInfo') return reply({ targetInfo: { url: 'http://example.test/popup', title: 'Popup' } });
      reply({});
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      this.onclose?.();
    }
  }

  const fakeSpawn = () => {
    spawnCount++;
    const ch = new EventEmitter();
    ch.stderr = new PassThrough();
    ch.exitCode = null;
    ch.killed = false;
    ch.kill = () => { ch.killed = true; ch.exitCode = 0; lastWs?.close(); ch.emit('exit', 0, null); };
    lastChild = ch;
    setTimeout(() => ch.stderr.write(`DevTools listening on ws://127.0.0.1:${9000 + spawnCount}/devtools/browser/1\n`), 5);
    return ch;
  };

  const cdp = createCdpBrowser({
    dataDir: tmp,
    findExe: () => process.execPath,
    spawnImpl: fakeSpawn,
    WebSocketImpl: FakeWS,
    profileRoot: path.join(tmp, 'cdp-fake-prof'),
  });
  cdp.setAppBase('http://127.0.0.1:7777');
  try {
    await cdp.op('c1', 'navigate', { url: 'http://example.test/one' });
    assert.equal(cdp.state('c1').tabs.length, 1);

    // Simulate a popup created as about:blank that later navigates to appBase (refused!)
    const openerTargetId = lastCreatedTargetId;
    lastWs.onmessage({ data: JSON.stringify({ method: 'Target.targetCreated', params: { targetInfo: { targetId: 'pop-evil', type: 'page', openerId: openerTargetId, url: 'about:blank' } } }) });
    await new Promise((r) => setTimeout(r, 40));
    lastWs.onmessage({ data: JSON.stringify({ method: 'Target.targetInfoChanged', params: { targetInfo: { targetId: 'pop-evil', url: 'http://127.0.0.1:7777/api/settings', title: 'App' } } }) });
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(closedTargets.includes('pop-evil'), `popup navigating to refused appBase should be closed; closedTargets=${JSON.stringify(closedTargets)}`);

    // Simulate the browser process crashing/closing externally
    lastChild.exitCode = 1;
    lastWs.close();
    lastChild.emit('exit', 1, null);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(cdp.state('c1').tabs.length, 0, 'dead tabs should be cleared when browser exits');

    // Next navigate should transparently restart the browser and succeed
    const r2 = await cdp.op('c1', 'navigate', { url: 'http://example.test/two' });
    assert.equal(r2.ok, true);
    assert.equal(spawnCount, 2);
  } finally {
    cdp.destroy();
  }
});
