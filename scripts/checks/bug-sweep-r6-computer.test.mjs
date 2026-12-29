// Round 6 bug-sweep regression tests for lib/computer/ (pure & mocked — never moves the real mouse).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  normalizeAction, unitScale, toPhys, parsePoint, parseRegion, stepsOf, measureGray, createComputer,
} from '../../lib/computer/index.js';
import { keyName, macFlags, x11Keysym, parseChord } from '../../lib/computer/keys.js';
import { encodePng, decodePng, blank, crop, resize, grayThumb, drawGrid, addRulers } from '../../lib/computer/imaging.js';
import { createGenericHandle } from '../../lib/computer/backends/generic.js';
import { createMacNative, darwinBackend } from '../../lib/computer/backends/darwin.js';
import { createX11Native, linuxBackend } from '../../lib/computer/backends/linux.js';
import { connectX11, parseSetup } from '../../lib/computer/x11.js';
import { splitSig, marshal, unmarshal, encodeMessage, decodeMessage, busAddress, connectBus } from '../../lib/computer/dbus.js';
import { createPortalNative } from '../../lib/computer/portal.js';
import { openControls } from '../../lib/computer/atspi.js';
import { listOf, matchWords } from '../../lib/computer/lists.js';
import { takeScreenCapture } from '../../lib/computer/look.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* ignore */ } } });

function makePngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
}
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('computer/index: normalizeAction prototype key, stepsOf cycle/depth, unitScale/parsePoint/measureGray guards', () => {
  // Prototype key lookup must not return Object.prototype.constructor.
  assert.equal(normalizeAction('constructor'), 'constructor');
  assert.equal(typeof normalizeAction('toString'), 'string');

  // Circular `then` must not blow the stack (RangeError); it must throw a clean error.
  const cyc = { action: 'wait' };
  cyc.then = cyc;
  assert.throws(() => stepsOf(cyc), (e) => !(e instanceof RangeError) && /then|20|cycle/i.test(e.message));

  // Deeply nested `then` (> 20) must reject before blowing the stack.
  let deep = { action: 'wait' };
  for (let i = 0; i < 5000; i++) deep = { action: 'wait', then: deep };
  assert.throws(() => stepsOf(deep), (e) => !(e instanceof RangeError) && /20/.test(e.message));

  // Zero/negative dimensions must not produce Infinity/NaN.
  const u0 = unitScale(0, 0);
  assert.ok(Number.isFinite(u0.s) && u0.s > 0 && u0.W >= 1 && u0.H >= 1);
  const p0 = toPhys({ x: 0, y: 0, width: 100, height: 100 }, 0, 10, 10);
  assert.ok(Number.isFinite(p0.x) && Number.isFinite(p0.y));

  // parsePoint / parseRegion must not treat null / empty string / booleans as 0.
  assert.equal(parsePoint([null, 5]), null);
  assert.equal(parsePoint(['', '5']), null);
  assert.equal(parsePoint({ x: null, y: 5 }), null);
  assert.equal(parseRegion([null, 0, 10, 20]), null);
  assert.equal(parseRegion(['', 0, 10, 20]), null);

  // measureGray on 0-sized or truncated buffer returns empty cleanly.
  assert.deepEqual(measureGray(new Uint8Array(0), 0, 0), { bg: 0, empty: true });
  assert.deepEqual(measureGray(new Uint8Array(2), 10, 10), { bg: 0, empty: true });
});

test('computer/index: invalid screen name, non-numeric ref, and empty screens in screenshotOnly', async () => {
  const calls = [];
  const makeMock = (screens) => ({
    alive: true,
    on: () => () => {},
    close: async () => {},
    async call(cmd, args = {}) {
      calls.push([cmd, args]);
      if (cmd === 'screens') return { screens };
      if (cmd === 'windows') return { windows: [] };
      if (cmd === 'foreground') return { hwnd: 0 };
      if (cmd === 'cursor') return { x: 0, y: 0 };
      if (cmd === 'capture') return { data: encodePng(blank(4, 4)).toString('base64'), width: 4, height: 4, thumb: Buffer.alloc(16).toString('base64') };
      return {};
    },
  });

  const c1 = createComputer({ start: async () => makeMock([{ x: 0, y: 0, width: 1280, height: 800 }]) });
  try {
    await c1.run({ action: 'cursor_position' }, { sessionId: 's1' });
    // Non-numeric screen="abc" must throw instead of silently becoming screen 0 (NaN | 0).
    await assert.rejects(() => c1.run({ action: 'cursor_position', screen: 'abc' }, { sessionId: 's1' }), /no screen/i);
    // Non-numeric ref="abc" must reject without calling element_box with ref: NaN.
    calls.length = 0;
    await assert.rejects(() => c1.run({ action: 'click', ref: 'abc' }, { sessionId: 's1' }), /element|ref/i);
    assert.equal(calls.some(([cmd]) => cmd === 'element_box'), false, 'must not call helper with ref: NaN');
  } finally { await c1.close(); }

  const c2 = createComputer({ start: async () => makeMock([]) });
  try {
    await assert.rejects(() => c2.screenshotOnly(), /No display found/i);
  } finally { await c2.close(); }
});

test('computer/keys: prototype keys never return Object.prototype methods', () => {
  assert.equal(keyName('constructor'), 'constructor');
  assert.equal(keyName('toString'), 'tostring');
  assert.equal(macFlags(['constructor', 'toString']), 0);
  assert.throws(() => x11Keysym('toString'), /Unknown key/);
  assert.throws(() => x11Keysym('constructor'), /Unknown key/);
  assert.deepEqual(parseChord('ctrl + +'), { mods: ['ctrl'], key: '+' });
});

test('computer/imaging: decodePng corrupt/bomb guards, invalid dims, and drawGrid/addRulers hang guards', () => {
  // Truncated IHDR must throw clean error, not raw RangeError.
  const shortIhdr = Buffer.concat([PNG_SIG, makePngChunk('IHDR', Buffer.alloc(5))]);
  assert.throws(() => decodePng(shortIhdr), (e) => !(e instanceof RangeError) && /PNG|IHDR|damaged|truncated/i.test(e.message));

  // Invalid bit depth 0 or 3 for palette PNG must throw (not divide by 0).
  const badDepthIhdr = Buffer.alloc(13);
  badDepthIhdr.writeUInt32BE(2, 0); badDepthIhdr.writeUInt32BE(2, 4); badDepthIhdr[8] = 0; badDepthIhdr[9] = 3;
  const badDepthPng = Buffer.concat([PNG_SIG, makePngChunk('IHDR', badDepthIhdr), makePngChunk('IDAT', zlib.deflateSync(Buffer.alloc(10))), makePngChunk('IEND', Buffer.alloc(0))]);
  assert.throws(() => decodePng(badDepthPng), /bit depth/i);

  const depth3Ihdr = Buffer.from(badDepthIhdr); depth3Ihdr[8] = 3;
  const depth3Png = Buffer.concat([PNG_SIG, makePngChunk('IHDR', depth3Ihdr), makePngChunk('IDAT', zlib.deflateSync(Buffer.alloc(10))), makePngChunk('IEND', Buffer.alloc(0))]);
  assert.throws(() => decodePng(depth3Png), /bit depth/i);

  // Truncated IDAT must throw instead of silently returning zeroed pixels.
  const truncIhdr = Buffer.alloc(13);
  truncIhdr.writeUInt32BE(10, 0); truncIhdr.writeUInt32BE(10, 4); truncIhdr[8] = 16; truncIhdr[9] = 6;
  const truncPng = Buffer.concat([PNG_SIG, makePngChunk('IHDR', truncIhdr), makePngChunk('IDAT', zlib.deflateSync(Buffer.alloc(5))), makePngChunk('IEND', Buffer.alloc(0))]);
  assert.throws(() => decodePng(truncPng), /truncated|damaged|short/i);

  // Huge IHDR dimensions (decompression bomb) rejected immediately.
  const bombIhdr = Buffer.alloc(13);
  bombIhdr.writeUInt32BE(20000, 0); bombIhdr.writeUInt32BE(20000, 4); bombIhdr[8] = 8; bombIhdr[9] = 6;
  const bombPng = Buffer.concat([PNG_SIG, makePngChunk('IHDR', bombIhdr), makePngChunk('IDAT', zlib.deflateSync(Buffer.alloc(10))), makePngChunk('IEND', Buffer.alloc(0))]);
  assert.throws(() => decodePng(bombPng), /too large|size/i);

  // Zero/negative dimensions in blank/crop/resize/grayThumb rejected cleanly.
  assert.throws(() => blank(0, 10), /dimensions|size/i);
  assert.throws(() => crop(blank(4, 4), 0, 0, -1, 4), /dimensions|size/i);
  assert.throws(() => resize(blank(4, 4), 0, 4), /dimensions|size/i);
  assert.throws(() => grayThumb(blank(4, 4), 0, 4), /dimensions|size/i);

  // Tiny/non-finite spacing or ruler step must NOT hang.
  const img = blank(20, 20);
  const t0 = Date.now();
  drawGrid(img, 1e-9);
  drawGrid(img, Infinity);
  addRulers(img, { x: 0, y: 0, unit: 1, step: 1e-9 });
  addRulers(img, { x: 1e20, y: 1e20, unit: 1, step: 1 });
  assert.ok(Date.now() - t0 < 500, 'drawGrid/addRulers returned promptly without hanging');
});

test('computer/generic: empty screens, missing settle thumb, mouse NaN y, infinite key repeat', async () => {
  let pointer = { x: 10, y: 20 };
  const h = createGenericHandle({
    id: 'fake',
    screens: async () => [],
    grab: async (b) => blank(b.width, b.height),
    cursor: async () => ({ ...pointer }),
    mouse: async () => ({}),
    key: async () => ({}),
    type: async () => ({}),
  }, { os: 'testOS', pollMs: 15 });
  try {
    // Empty screens must return finite 0 virtual rect (not Infinity / -Infinity).
    const scr = await h.call('screens');
    assert.deepEqual(scr.virtual, { x: 0, y: 0, width: 0, height: 0 });
    // Default capture with 0 screens throws clean 'No display found.' instead of TypeError.
    await assert.rejects(() => h.call('capture', {}), /No display found/i);
    // settle without thumb defaults safely instead of TypeError.
    const st = await h.call('settle', { x: 0, y: 0, width: 20, height: 10, before: true });
    assert.ok(typeof st.thumb === 'string' && st.thumb.length > 0);
    // mouse call with missing y must not poison `last.y = NaN` and trigger false user_input takeover.
    const events = [];
    h.on('user_input', (e) => events.push(e));
    await h.call('watch', { on: true });
    await h.call('mouse', { action: 'click', x: 10 }); // y omitted -> NaN
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(events.length, 0, 'missing y in mouse must not cause NaN != y false takeover');
    await h.call('watch', { on: false });
    // key with repeat: Infinity must not loop forever.
    const kr = await h.call('key', { keys: 'a', repeat: Infinity });
    assert.equal(kr.pressed, 1);
  } finally { await h.close(); }
});

test('computer/darwin & mac-helper.jxa: prototype keys, empty screens maximize, JXA guards', async () => {
  const calls = [];
  const h = {
    pid: 1,
    async call(cmd, args = {}) {
      calls.push([cmd, args]);
      if (cmd === 'cursor') return { x: 0, y: 0 };
      if (cmd === 'screens') return { screens: [] };
      if (cmd === 'windows') return { windows: [{ hwnd: 12, title: 'Notes', pid: 301, x: 0, y: 0, width: 100, height: 100, visible: true }] };
      return {};
    },
    close: async () => {},
  };
  const native = createMacNative(h);
  // Prototype key 'constructor' must NOT be treated as a valid macOS keycode.
  await assert.rejects(() => native.key({ keys: 'constructor' }), /Unknown key/);
  calls.length = 0;
  await native.mouse({ action: 'click', x: 10, y: 10, modifiers: ['constructor'] });
  assert.equal(calls.some(([c]) => c === 'key_event'), false, 'constructor must not press a modifier');
  // Maximize with no screens throws clean error instead of TypeError on sc.workArea.
  await assert.rejects(() => native.window({ hwnd: 12, op: 'maximize' }), /No display found/i);

  // mac-helper.jxa guards via vm context.
  const stub = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : stub), apply: () => stub });
  const box = vm.createContext({
    ObjC: { import() {}, unwrap: (x) => x },
    $: new Proxy(function () {}, {
      get: (_, k) => {
        if (k === 'NSScreen') return { screens: { count: 0, objectAtIndex: () => { throw new Error('NSRangeException'); } } };
        if (k === 'NSWorkspace') return { sharedWorkspace: { frontmostApplication: null } };
        return stub;
      },
      apply: () => stub,
    }),
    Application: () => stub,
    delay() {},
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'lib', 'computer', 'mac-helper.jxa'), 'utf8'), box);
  assert.deepEqual(JSON.parse(JSON.stringify(box.handle({ cmd: 'screens' }))), { screens: [] });
  assert.deepEqual(JSON.parse(JSON.stringify(box.handle({ cmd: 'frontmost' }))), { pid: 0, name: '' });
  assert.throws(() => box.handle({ cmd: 'mouse_event', kind: 'constructor', x: 1, y: 1 }), /Unknown mouse event/);
});

test('computer/linux & x11: prototype button key, X11 clean close rejects pending, 0-screen setup, getImage dims', async () => {
  const sent = [];
  const fakeX = {
    root: 1, screen: { width: 100, height: 100 },
    queryPointer: async () => ({ x: 0, y: 0 }),
    fakeInput: async (type, detail) => { sent.push([type, detail]); },
    sync: async () => {},
    close: () => {},
  };
  const native = createX11Native(fakeX);
  await native.mouse({ action: 'click', x: 5, y: 5, button: 'constructor' });
  assert.deepEqual(sent.filter(([t]) => t === 4 || t === 5), [[4, 1], [5, 1]], 'unknown/prototype button defaults to 1');

  // X11 server closes connection cleanly (FIN) during handshake -> rejects promptly (not hanging for timeoutMs).
  const srv1 = net.createServer((sock) => { sock.end(); });
  await new Promise((r) => srv1.listen(0, '127.0.0.1', r));
  closers.push(() => srv1.close());
  const t0 = Date.now();
  await assert.rejects(
    () => connectX11({ display: ':0', xauthority: '', timeoutMs: 5000, connect: () => net.createConnection(srv1.address().port, '127.0.0.1') }),
    /closed|refused|reach/i,
  );
  assert.ok(Date.now() - t0 < 1500, 'clean X11 close rejected promptly without waiting for 5s timeout');

  // X11 server closes connection cleanly after setup while a request is in flight -> rejects promptly.
  const srv2 = net.createServer((sock) => {
    let setup = false;
    sock.on('data', () => {
      if (!setup) {
        setup = true;
        const fixed = Buffer.alloc(32); fixed.writeUInt16LE(65535, 18); fixed[20] = 1; fixed[21] = 1; fixed[26] = 8; fixed[27] = 255;
        const format = Buffer.from([24, 32, 32, 0, 0, 0, 0, 0]);
        const scr = Buffer.alloc(40); scr.writeUInt32LE(0x100, 0); scr.writeUInt16LE(800, 20); scr.writeUInt16LE(600, 22); scr[38] = 24; scr[39] = 1;
        const depth = Buffer.alloc(8); depth[0] = 24; depth.writeUInt16LE(1, 2);
        const visual = Buffer.alloc(24);
        const body = Buffer.concat([fixed, format, scr, depth, visual]);
        const head = Buffer.alloc(8); head[0] = 1; head.writeUInt16LE(11, 2); head.writeUInt16LE(body.length / 4, 6);
        sock.write(Buffer.concat([head, body]));
      } else {
        sock.end();
      }
    });
  });
  await new Promise((r) => srv2.listen(0, '127.0.0.1', r));
  closers.push(() => srv2.close());
  const x = await connectX11({ display: ':0', xauthority: '', connect: () => net.createConnection(srv2.address().port, '127.0.0.1') });
  closers.push(() => x.close());
  await assert.rejects(() => x.getImage(0, 0, 0, 10), /dimensions|size|width/i);
  await assert.rejects(() => x.queryPointer(), /closed/i);

  // parseSetup with truncated buffer throws clean error.
  assert.throws(() => parseSetup(Buffer.alloc(10)), /setup|short|truncated/i);
});

test('computer/dbus: busAddress malformed %, truncated array OOM guard, __proto__ dict safety, clean close', async () => {
  // Malformed percent-encoding in DBUS_SESSION_BUS_ADDRESS must not throw URIError.
  assert.doesNotThrow(() => busAddress('unix:path=/tmp/%ZZ,noguid'));
  assert.equal(busAddress('unix:path=/tmp/%ZZ').path, '/tmp/%ZZ');

  // Trailing 'a' signature throws bad signature.
  assert.throws(() => splitSig('a'), /bad signature/i);

  // Truncated array with length 0xFFFFFFFF must throw immediately (not loop 4B times and OOM).
  const badArr = Buffer.alloc(4); badArr.writeUInt32LE(0xffffffff, 0);
  assert.throws(() => unmarshal('ay', badArr), /truncated/i);

  // Dict with key '__proto__' must not mutate prototype and must keep own property.
  const protoBuf = marshal('a{sv}', [[['__proto__', ['s', 'safe']]]]);
  const [dict] = unmarshal('a{sv}', protoBuf);
  assert.equal(Object.getPrototypeOf(dict), Object.prototype);
  assert.equal(Object.hasOwn(dict, '__proto__'), true);
  assert.equal(dict['__proto__'], 'safe');

  // Clean close from D-Bus daemon rejects pending call promptly (not waiting 60s).
  const srv = net.createServer((sock) => {
    let authed = false; let buf = Buffer.alloc(0);
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!authed && !sock.saidOk && buf.includes('AUTH EXTERNAL')) { sock.saidOk = true; sock.write('OK 0123\r\n'); }
      const bi = buf.indexOf('BEGIN\r\n');
      if (!authed && bi >= 0) { authed = true; buf = buf.subarray(bi + 7); }
      if (authed) {
        const got = decodeMessage(buf);
        if (!got) return;
        buf = buf.subarray(got.size);
        if (got.msg.member === 'Hello') sock.write(encodeMessage({ type: 2, serial: 1, replySerial: got.msg.serial, destination: ':1.1', signature: 's', body: [':1.1'] }));
        else sock.end();
      }
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  const bus = await connectBus({ address: `tcp:host=127.0.0.1,port=${srv.address().port}`, uid: 1000 });
  closers.push(() => bus.close());
  const t0 = Date.now();
  await assert.rejects(() => bus.call({ destination: 'org.x', path: '/', interface: 'org.x', member: 'Ping', timeoutMs: 10000 }), /closed/i);
  assert.ok(Date.now() - t0 < 1500, 'clean D-Bus close rejected promptly');
});

test('computer/portal & atspi: listener leak on ask failure, tab typing, empty cursor, AT-SPI prototype role', async () => {
  const listeners = new Set();
  const keys = [];
  const fakeBus = {
    name: ':1.5',
    onSignal(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async addMatch() { throw new Error('match failed'); },
    async call() { throw new Error('call failed'); },
    close() {},
  };
  const p1 = createPortalNative(fakeBus);
  await assert.rejects(() => p1.desktop(), /match failed/);
  assert.equal(listeners.size, 0, 'failed ask() must clean up onSignal listener');

  // Portal type() sends X11 tab keysym (0xff09) for '\t', not raw 0x09.
  const bus2 = {
    name: ':1.6',
    onSignal(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async addMatch() {},
    async call(req) {
      if (req.member === 'NotifyKeyboardKeysym') { keys.push([req.body[2], req.body[3]]); return { body: [] }; }
      const opts = req.body.find((x) => x && typeof x === 'object' && !Array.isArray(x) && 'handle_token' in x);
      const reqPath = `/org/freedesktop/portal/desktop/request/1_6/${opts.handle_token[1]}`;
      queueMicrotask(() => {
        const res = req.member === 'CreateSession' ? { session_handle: '/s1' } : req.member === 'Start' ? { streams: [] } : {};
        for (const fn of [...listeners]) fn({ member: 'Response', path: reqPath, body: [0, res] });
      });
      return { body: [reqPath] };
    },
    close() {},
  };
  const p2 = createPortalNative(bus2);
  await p2.type({ text: 'a\tb' });
  assert.deepEqual(keys, [[0x61, 1], [0x61, 0], [0xff09, 1], [0xff09, 0], [0x62, 1], [0x62, 0]]);

  // AT-SPI prototype role name ('constructor') must not return Object function as element type.
  const fakeA11yBus = {
    async call(req) {
      if (req.member === 'GetAddress') return { body: ['fake:'] };
      if (req.member === 'Get' && req.body?.[0] === 'org.a11y.Status') return { body: [true] };
      if (req.destination === 'org.a11y.atspi.Registry') return { body: [[[':1.7', '/root']]] };
      if (req.member === 'GetChildren') {
        if (req.path === '/root') return { body: [[[':1.7', '/win']]] };
        if (req.path === '/win') return { body: [[[':1.7', '/bad']]] };
        return { body: [[]] };
      }
      if (req.member === 'GetRoleName') return { body: [req.path === '/win' ? 'frame' : 'constructor'] };
      if (req.member === 'GetState') return { body: [[(1 << 1) | (1 << 8) | (1 << 24) | (1 << 25), 0]] };
      if (req.member === 'GetExtents') return { body: [[0, 0, 100, 100]] };
      if (req.member === 'Get') return { body: ['Bad'] };
      return { body: [] };
    },
    close() {},
  };
  const ctrl = await openControls({ address: 'fake:', connect: async () => fakeA11yBus });
  try {
    const tree = await ctrl.elementTree({ interactive_only: false, texts: true });
    const bad = tree.elements.find((e) => e.name === 'Bad');
    assert.equal(typeof bad?.type, 'string', 'AT-SPI role "constructor" must produce a string type, not Function');
    assert.equal(bad?.type, 'Constructor');
  } finally { await ctrl.close(); }
});

test('computer/lists & look: matchWords missing coords, listOf(null), takeScreenCapture missing helper', async () => {
  assert.deepEqual(listOf(null), { lines: [], left: 0 });
  const m = matchWords([{ text: 'Save' }], 'Save');
  assert.equal(m.length, 1);
  assert.ok(Number.isFinite(m[0].x) && Number.isFinite(m[0].y) && Number.isFinite(m[0].width) && Number.isFinite(m[0].height));
  await assert.rejects(
    () => takeScreenCapture({ platform: 'win32', env: {}, electron: null, helper: null }),
    (e) => !(e instanceof TypeError) && /helper|not available/i.test(e.message),
  );
});
