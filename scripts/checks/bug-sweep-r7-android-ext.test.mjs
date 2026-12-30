import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { createPhone, serve } from '../../android/dev.mjs';

const ROOT = process.cwd();
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-r7-android-')));
after(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* ok */ }
});

const phone = createPhone({ home: path.join(tmp, 'phone') });
let netOpenCalls = [];
globalThis.ComedyPhone = {
  claim: () => 'r7-key',
  call: (key, what, json) => {
    assert.equal(key, 'r7-key');
    const args = JSON.parse(json);
    if (what === 'netOpen') netOpenCalls.push(args);
    return JSON.stringify(phone.call(what, args));
  },
};
globalThis.location ??= { origin: 'https://app.test', href: 'https://app.test/' };
globalThis.__appFiles = { 'server.js': 5 };

const mine = (n) => import(pathToFileURL(path.join(ROOT, 'android', 'web', 'node', `${n}.js`)));

test('android/node/buffer: strict hex parsing, bounds-safe write/copy, and lastIndexOf encoding/negative offset', async () => {
  const { Buffer: B } = await mine('buffer');
  // Real Node stops on invalid hex characters instead of letting parseInt accept '1z' or '-1'.
  assert.equal(B.from('1z', 'hex').length, 0);
  assert.equal(B.from('ab-1', 'hex').toString('hex'), 'ab');
  assert.equal(B.from('ab 1', 'hex').toString('hex'), 'ab');

  // Out-of-bounds write/copy return 0 instead of wrapping with negative subarray() and throwing RangeError.
  const buf = B.alloc(4);
  assert.equal(buf.write('hello', 10), 0);
  assert.equal(buf.write('hello', 0, 0), 0);
  const dst = B.alloc(2);
  assert.equal(B.from('abcd').copy(dst, 2), 0);
  assert.equal(B.from('abcd').copy(dst, 5), 0);
  assert.equal(B.from('abcd').copy(dst, 0, 3, 2), 0);

  // lastIndexOf supports encoding as 2nd argument and negative offset from end.
  const hay = B.from('ababa');
  assert.equal(hay.lastIndexOf('ab', 'utf8'), 2);
  assert.equal(hay.lastIndexOf('a', -2), 2);
});

test('android/node/http: ServerResponse null-proto headers, IPv6/host+port URLs, and pre-aborted AbortSignal', async () => {
  const h = await mine('http');
  const res = new h.ServerResponse({ socket: {} }, () => {});
  assert.equal(res.hasHeader('constructor'), false);
  assert.equal(res.hasHeader('toString'), false);
  assert.equal(res.getHeader('constructor'), undefined);

  // host already containing port + explicit port option, and unbracketed IPv6 hostname.
  const req1 = h.request({ host: '127.0.0.1:8080', port: 8080, path: '/ok' });
  assert.equal(req1.url.href, 'http://127.0.0.1:8080/ok');
  req1.destroy();

  const req2 = h.request({ hostname: '::1', port: 8080, path: '/v6' });
  assert.equal(req2.url.href, 'http://[::1]:8080/v6');
  req2.destroy();

  // Pre-aborted signal must destroy immediately without calling netOpen.
  netOpenCalls = [];
  const ac = new AbortController();
  ac.abort(new Error('already aborted'));
  const req3 = h.request('http://127.0.0.1:1/never', { signal: ac.signal });
  let err = null;
  req3.on('error', (e) => { err = e; });
  req3.end();
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(req3.destroyed, 'request must be destroyed on pre-aborted signal');
  assert.equal(netOpenCalls.length, 0, 'pre-aborted request must never open a connection');
  assert.ok(err);
});

test('android/node/crypto: randomInt rejects invalid range instead of hanging, GCM decipher requires authTag', async () => {
  const c = await mine('crypto');
  assert.throws(() => c.randomInt(5, 5), RangeError);
  assert.throws(() => c.randomInt(0), RangeError);
  assert.throws(() => c.randomInt(10, 5), RangeError);

  const dec = c.createDecipheriv('aes-256-gcm', Buffer.alloc(32), Buffer.alloc(12));
  dec.update(Buffer.from('hello'));
  assert.throws(() => dec.final(), /authenticate|tag/i);
});

test('android/node/small: dnsLookup short-circuits IP literals without DoH network calls', async () => {
  const s = await mine('small');
  netOpenCalls = [];
  assert.deepEqual(await s.dnsLookup('127.0.0.1'), { address: '127.0.0.1', family: 4 });
  assert.deepEqual(await s.dnsLookup('192.168.1.50', { all: true }), [{ address: '192.168.1.50', family: 4 }]);
  assert.deepEqual(await s.dnsLookup('::1'), { address: '::1', family: 6 });
  assert.equal(netOpenCalls.length, 0, 'IP literals must not make DoH network requests');
});

test('android/node/web: cross-host redirect does not reuse pinned ip from previous host', async () => {
  const { outside } = await mine('web');
  const srv = http.createServer((req, res) => {
    if (req.url === '/start') {
      res.writeHead(302, { location: `http://localhost:${srv.address().port}/final` });
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ok');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    netOpenCalls = [];
    const r = await outside(`http://127.0.0.1:${srv.address().port}/start`, { ip: '127.0.0.1' });
    assert.equal(await r.text(), 'ok');
    assert.equal(netOpenCalls.length, 2);
    assert.equal(netOpenCalls[0].ip, '127.0.0.1');
    assert.equal(netOpenCalls[1].ip, undefined, 'redirect to a different hostname must drop pinned ip');
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('android/node/stream: setEncoding flushes trailing incomplete UTF-8 and Writable.end(cb) fires when already finished', async () => {
  const S = await mine('stream');
  // Incomplete 3-byte UTF-8 sequence (0xE2, 0x82 without final byte) must emit replacement char on EOF.
  const r = new S.Readable();
  r.setEncoding('utf8');
  r.push(Buffer.from([0x61, 0xe2, 0x82]));
  r.push(null);
  let out = '';
  for await (const chunk of r) out += chunk;
  assert.equal(out, 'a\uFFFD');

  const w = new S.Writable({ write(_c, _e, done) { done(); } });
  await new Promise((ok) => w.end('hi', ok));
  let calledAgain = false;
  await new Promise((ok) => {
    w.end(() => { calledAgain = true; ok(); });
    setTimeout(ok, 50);
  });
  assert.equal(calledAgain, true, 'end(cb) on an already-finished Writable must still invoke cb');
});

test('android/node/fs: writeSync honors encoding argument when writing a string', async () => {
  const f = await mine('fs');
  const p = '/phone/write-enc.bin';
  const fd = f.openSync(p, 'w');
  f.writeSync(fd, '6869', null, 'hex');
  f.closeSync(fd);
  assert.equal(f.readFileSync(p, 'utf8'), 'hi');
});

test('android/node/url: pathToFileURL resolves relative paths instead of putting first segment in host', async () => {
  const u = await mine('url');
  const url = u.pathToFileURL('rel/file.txt');
  assert.equal(url.protocol, 'file:');
  assert.equal(url.host, '');
  assert.ok(url.pathname.endsWith('/rel/file.txt'));
});

test('android/web/engine: own1 blocks trailing /.. traversal', () => {
  const src = fs.readFileSync(path.join(ROOT, 'android', 'web', 'engine.js'), 'utf8');
  // Extract own1 logic check: verify engine.js normalizes with path.resolve instead of raw includes('/../')
  assert.doesNotMatch(src, /includes\('\/\.\.\/'\)/, 'own1 must resolve paths rather than only checking includes("/../")');
});

test('android/dev: guards prototype keys, allows ..-prefixed filenames, and returns 400 on bad URI/JSON', async () => {
  // Prototype keys on phone.call and zip must be rejected cleanly.
  assert.ok(phone.call('constructor', {}).code, 'phone.call must reject constructor');
  assert.ok(phone.call('toString', {}).code, 'phone.call must reject toString');
  assert.ok(phone.call('zip', { how: 'constructor', open: false, data: '' }).code, 'zip must reject constructor');

  // Legitimate file starting with '..' inside /phone must NOT be falsely rejected as outside.
  const dotdot = phone.call('write', { path: '/phone/..notes.txt', flag: 'w', text: 'ok' });
  assert.equal(dotdot.code, undefined);
  assert.equal(phone.call('readText', { path: '/phone/..notes.txt' }).v, 'ok');
  // True traversal must still be blocked.
  assert.equal(phone.call('readText', { path: '/phone/../outside.txt' }).code, 'EACCES');

  // Malformed URI and invalid JSON to dev server must return 400 instead of throwing/hanging.
  const srv = await serve({ home: path.join(tmp, 'dev-srv') });
  try {
    const r1 = await fetch(`http://127.0.0.1:${srv.port}/%E0%A4%A`, { signal: AbortSignal.timeout(1500) });
    assert.equal(r1.status, 400);
    const r2 = await fetch(`http://127.0.0.1:${srv.port}/__phone/device`, { method: 'POST', body: '{bad json', signal: AbortSignal.timeout(1500) });
    assert.equal(r2.status, 400);
  } finally {
    await srv.close();
  }
});
