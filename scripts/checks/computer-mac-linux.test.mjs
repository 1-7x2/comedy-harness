// Roadmap Later 1: the computer tool on macOS and Linux, with nothing to install. The pictures drawn in Node
// (lib/computer/imaging.js), the shared handle (backends/generic.js), the macOS helper's side (backends/darwin.js, with
// a stand-in for the osascript helper), the X11 client (lib/computer/x11.js) against a stand-in X server, and the
// D-Bus client and the Wayland portals (lib/computer/dbus.js, portal.js) against a stand-in session bus. These are
// written from the protocols' specifications; this PC has neither a Mac nor a Linux desktop, so the real systems are
// still to be tried. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { encodePng, decodePng, resize, grayThumb, processCapture, addRulers, RULER_LEFT, RULER_TOP, blank } from '../../lib/computer/imaging.js';
import { createGenericHandle } from '../../lib/computer/backends/generic.js';
import { createMacNative, permissionMessage } from '../../lib/computer/backends/darwin.js';
import { createX11Native, linuxSession, withControls } from '../../lib/computer/backends/linux.js';
import { openControls, atPoint } from '../../lib/computer/atspi.js';
import { createComputer } from '../../lib/computer/index.js';
import { connectX11, parseDisplay, readXauth } from '../../lib/computer/x11.js';
import { marshal, unmarshal, encodeMessage, decodeMessage, connectBus, busAddress, splitSig } from '../../lib/computer/dbus.js';
import { createPortalNative } from '../../lib/computer/portal.js';
import { parseChord, MAC_KEYCODES, macFlags, x11Keysym } from '../../lib/computer/keys.js';
import { validateBackendHandle } from '../../lib/computer/contract.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-cu-'));
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });
const gradient = (w, h) => { const img = blank(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; img.rgba[o] = x % 256; img.rgba[o + 1] = y % 256; img.rgba[o + 2] = 128; } return img; };

test('pictures: PNG both ways, averaged resizing, the grey copy, rulers and the capture answer', () => {
  const img = gradient(37, 23);
  const back = decodePng(encodePng(img));
  assert.equal(back.width, 37); assert.equal(back.height, 23); assert.ok(back.rgba.equals(img.rgba), 'a PNG reads back the same');
  const half = resize(gradient(4, 2), 2, 1);
  assert.equal(half.rgba[0], 1, 'red of x 0 and 1 averaged'); assert.equal(half.rgba[4], 3);
  const up = resize(gradient(2, 2), 4, 4);
  assert.equal(up.rgba[(1 * 4 + 1) * 4], 0); assert.equal(up.rgba[(1 * 4 + 2) * 4], 1, 'hard edges going up');
  const g = grayThumb(blank(4, 4, [255, 0, 0]), 2, 2);
  assert.equal(g.length, 4); assert.equal(g[0], (77 * 255) >> 8, 'grey as the Windows helper makes it');
  const ruled = addRulers(blank(100, 50), { x: 0, y: 0, unit: 1, step: 50 });
  assert.equal(ruled.width, 100 + RULER_LEFT); assert.equal(ruled.height, 50 + RULER_TOP);
  const cap = processCapture(gradient(200, 100), { maxWidth: 100, maxHeight: 100, format: 'jpeg', thumb: { width: 20, height: 10 }, grid: 25, marks: [{ x: 50, y: 50, label: '1' }] }, { src: { x: 0, y: 0, width: 200, height: 100 }, cursor: { x: 10, y: 10 } });
  assert.equal(cap.width, 100); assert.equal(cap.height, 50); assert.equal(cap.scale, 0.5);
  assert.equal(Buffer.from(cap.thumb, 'base64').length, 200);
  assert.deepEqual(cap.source, { x: 0, y: 0, width: 200, height: 100 });
  assert.equal(decodePng(Buffer.from(cap.data, 'base64')).width, 100);
  // A Retina-style grab: twice the pixels of its points, answered at its points.
  const retina = processCapture(gradient(400, 200), { maxWidth: 1000, maxHeight: 1000 }, { src: { x: 0, y: 0, width: 200, height: 100 } });
  assert.equal(retina.width, 200);
  const zoom = processCapture(gradient(10, 10), { scale: 4, upscale: true, ruler: { x: 0, y: 0, unit: 0.25, step: 5 } }, { src: { x: 0, y: 0, width: 10, height: 10 } });
  assert.deepEqual(zoom.ruler, { left: RULER_LEFT, top: RULER_TOP }); assert.equal(zoom.width, 40 + RULER_LEFT);
});

test('keys: chords, macOS key codes and flags, X11 keysyms', () => {
  assert.deepEqual(parseChord('ctrl+shift+t'), { mods: ['ctrl', 'shift'], key: 't' });
  assert.deepEqual(parseChord('cmd+c'), { mods: ['meta'], key: 'c' });
  assert.deepEqual(parseChord('Return'), { mods: [], key: 'enter' });
  assert.deepEqual(parseChord('shift'), { mods: [], key: 'shift' });
  assert.equal(MAC_KEYCODES.enter, 36); assert.equal(MAC_KEYCODES.c, 8); assert.equal(MAC_KEYCODES.up, 126);
  assert.equal(macFlags(['ctrl', 'meta']), 0x40000 | 0x100000);
  assert.equal(x11Keysym('a'), 0x61); assert.equal(x11Keysym('enter'), 0xff0d); assert.equal(x11Keysym('f5'), 0xffc2); assert.equal(x11Keysym('é'), 0xe9); assert.equal(x11Keysym('ж'), 0x01000436);
});

test('the shared handle: the Windows helper\'s commands on a few native parts; the user\'s hand on the mouse is noticed', async () => {
  let pointer = { x: 5, y: 5 };
  const moves = [];
  const native = {
    id: 'fake', screens: async () => [{ index: 0, x: 0, y: 0, width: 300, height: 200, workArea: { x: 0, y: 0, width: 300, height: 180 }, scale: 1 }],
    grab: async (b) => gradient(b.width, b.height), cursor: async () => ({ ...pointer }),
    mouse: async (a) => { moves.push(a); pointer = { x: a.x, y: a.y }; }, key: async () => ({}), type: async () => ({}),
    windows: async () => [{ hwnd: 7, title: 'Notes', x: 10, y: 10, width: 100, height: 50, minimized: false }],
  };
  const h = createGenericHandle(native, { os: 'testOS', pollMs: 20 });
  assert.equal(validateBackendHandle(h).ok, true);
  const scr = await h.call('screens');
  assert.deepEqual(scr.virtual, { x: 0, y: 0, width: 300, height: 200 });
  const win = await h.call('capture', { window: 7, maxWidth: 50 });
  assert.equal(win.width, 50); assert.deepEqual(win.source, { x: 10, y: 10, width: 100, height: 50 });
  assert.deepEqual(await h.call('overlay_bar', { on: true }), { shown: false }, 'no bar on this system: no error either');
  await assert.rejects(() => h.call('element_tree', {}), (e) => e.code === 'COMPUTER_UNSUPPORTED_COMMAND' && /testOS/.test(e.message));
  const seen = [];
  h.on('user_input', (e) => seen.push(e));
  await h.call('watch', { on: true });
  await new Promise((r) => setTimeout(r, 60));
  await h.call('mouse', { action: 'move', x: 100, y: 100 }); // the AI's own move
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(seen.length, 0, 'its own moves are not the user');
  await new Promise((r) => setTimeout(r, 450));
  pointer = { x: 150, y: 120 }; // the user's hand
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(seen[0]?.kind, 'mouse'); assert.equal(seen[0]?.button, 'move');
  await h.call('watch', { on: false });
  await h.close();
  assert.equal(h.alive, false);
});

test('macOS: the JXA helper parses; clicks, drags, scrolls, keys and windows go to it as CoreGraphics events', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'computer', 'mac-helper.jxa'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(src), 'the helper is valid JavaScript for JXA');
  for (const cmd of ['perms', 'screens', 'cursor', 'mouse_event', 'scroll', 'key_event', 'type', 'windows', 'frontmost', 'window_op', 'tree', 'find', 'focused', 'element']) assert.match(src, new RegExp(`case '${cmd}'`));
  const calls = [];
  const h = {
    pid: 99,
    async call(cmd, args = {}) {
      calls.push([cmd, args]);
      if (cmd === 'cursor') return { x: 0, y: 0 };
      if (cmd === 'windows') return { windows: [{ hwnd: 11, title: 'Safari', process: 'Safari', pid: 300, x: 0, y: 25, width: 900, height: 700, visible: true }, { hwnd: 12, title: 'Notes', process: 'Notes', pid: 301, x: 50, y: 50, width: 400, height: 300, visible: true }] };
      if (cmd === 'frontmost') return { pid: 300, name: 'Safari' };
      if (cmd === 'screens') return { screens: [{ index: 0, x: 0, y: 0, width: 1440, height: 900, workArea: { x: 0, y: 25, width: 1440, height: 875 }, scale: 2 }] };
      return {};
    },
    close: async () => {},
  };
  const png = encodePng(gradient(80, 60)); // a 2× grab of a 40×30 point box
  const native = createMacNative(h, { run: async (cmd, args) => { assert.equal(path.basename(cmd), 'screencapture'); assert.deepEqual(args.slice(0, 5), ['-x', '-t', 'png', '-R', '10,20,40,30']); fs.writeFileSync(args[5], png); }, tmpDir: tmp });
  const grab = await native.grab({ x: 10, y: 20, width: 40, height: 30 });
  assert.equal(grab.width, 80);
  calls.length = 0;
  await native.mouse({ action: 'double_click', x: 100, y: 200, button: 'left', modifiers: ['shift'] });
  const ev = calls.filter(([c]) => c === 'mouse_event').map(([, a]) => `${a.kind}${a.clicks || ''}`);
  assert.deepEqual(ev, ['move', 'down1', 'up1', 'down2', 'up2'], 'a double click is two clicks with click state 1 then 2');
  assert.ok(calls.some(([c, a]) => c === 'key_event' && a.keycode === MAC_KEYCODES.shift && a.down), 'the modifier is held');
  calls.length = 0;
  await native.mouse({ action: 'scroll', x: 5, y: 5, amount: 3 });
  assert.deepEqual(calls.find(([c]) => c === 'scroll')[1], { dx: 0, dy: -3 }, 'down on Windows is a negative wheel on macOS');
  calls.length = 0;
  await native.mouse({ action: 'drag', x: 0, y: 0, to_x: 100, to_y: 0, duration_ms: 48 });
  assert.deepEqual(calls.filter(([c]) => c === 'mouse_event').map(([, a]) => a.kind), ['move', 'down', 'drag', 'drag', 'drag', 'drag', 'up']);
  calls.length = 0;
  await native.key({ keys: 'cmd+c' });
  const ke = calls.filter(([c]) => c === 'key_event').map(([, a]) => [a.keycode, a.down, a.flags]);
  assert.deepEqual(ke, [[55, true, 0x100000], [8, true, 0x100000], [8, false, 0x100000], [55, false, 0]]);
  const fg = await native.foreground();
  assert.equal(fg.title, 'Safari'); assert.equal(fg.foreground, true);
  calls.length = 0;
  await native.window({ hwnd: 12, op: 'maximize' });
  assert.deepEqual(calls.find(([c]) => c === 'window_op')[1], { pid: 301, title: 'Notes', op: 'bounds', x: 0, y: 25, width: 1440, height: 875 });
  assert.match(permissionMessage({ accessibility: false, screen: false }), /Accessibility and Screen Recording/);
  assert.equal(permissionMessage({ accessibility: true, screen: true }), '');
});

// ---------------------------------------------------------------- a stand-in X server
function fakeXServer() {
  const atoms = new Map(); let nextAtom = 1000;
  const atom = (n) => { if (!atoms.has(n)) atoms.set(n, nextAtom++); return atoms.get(n); };
  const nameOf = (a) => [...atoms].find(([, v]) => v === a)?.[0];
  const ROOT_W = 0x100; const W1 = 0x200; const W2 = 0x300;
  const log = { fake: [], events: [] };
  let pointer = { x: 1, y: 2 };
  const props = () => ({
    [ROOT_W]: { _NET_CLIENT_LIST_STACKING: ['WINDOW', 32, [W1, W2]], _NET_ACTIVE_WINDOW: ['WINDOW', 32, [W2]], _NET_WORKAREA: ['CARDINAL', 32, [0, 30, 800, 570]] },
    [W1]: { _NET_WM_NAME: ['UTF8_STRING', 8, Buffer.from('Editor ✓')], _NET_WM_PID: ['CARDINAL', 32, [4242]], WM_CLASS: ['STRING', 8, Buffer.from('editor\0Editor\0')] },
    [W2]: { _NET_WM_NAME: ['UTF8_STRING', 8, Buffer.from('Terminal')], _NET_WM_STATE: ['ATOM', 32, [atom('_NET_WM_STATE_MAXIMIZED_VERT'), atom('_NET_WM_STATE_MAXIMIZED_HORZ')]] },
  });
  const geo = { [W1]: [10, 20, 300, 200], [W2]: [0, 0, 800, 600] };
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0); let setup = false; let seq = 0;
    const reply = (data, extra = Buffer.alloc(0), head = Buffer.alloc(24)) => {
      const b = Buffer.alloc(32); b[0] = 1; b[1] = data; b.writeUInt16LE(seq, 2); b.writeUInt32LE(extra.length / 4, 4); head.copy(b, 8);
      sock.write(Buffer.concat([b, extra]));
    };
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!setup) {
        if (buf.length < 12) return;
        const n = buf.readUInt16LE(6); const dl = buf.readUInt16LE(8);
        const need = 12 + n + ((4 - (n % 4)) % 4) + dl + ((4 - (dl % 4)) % 4);
        if (buf.length < need) return;
        buf = buf.subarray(need); setup = true;
        const vendor = Buffer.from('Fake');
        const fixed = Buffer.alloc(32); fixed.writeUInt32LE(0x400000, 4); fixed.writeUInt32LE(0x1fffff, 8); fixed.writeUInt16LE(vendor.length, 16); fixed.writeUInt16LE(65535, 18); fixed[20] = 1; fixed[21] = 1; fixed[22] = 0; fixed[26] = 8; fixed[27] = 255;
        const format = Buffer.from([24, 32, 32, 0, 0, 0, 0, 0]);
        const scr = Buffer.alloc(40); scr.writeUInt32LE(ROOT_W, 0); scr.writeUInt16LE(800, 20); scr.writeUInt16LE(600, 22); scr.writeUInt32LE(0x21, 32); scr[38] = 24; scr[39] = 1;
        const depth = Buffer.alloc(8); depth[0] = 24; depth.writeUInt16LE(1, 2);
        const visual = Buffer.alloc(24); visual.writeUInt32LE(0x21, 0);
        const body = Buffer.concat([fixed, vendor, format, scr, depth, visual]);
        const head = Buffer.alloc(8); head[0] = 1; head.writeUInt16LE(11, 2); head.writeUInt16LE(body.length / 4, 6);
        sock.write(Buffer.concat([head, body]));
      }
      while (buf.length >= 4) {
        const len = buf.readUInt16LE(2) * 4; if (buf.length < len) break;
        const r = buf.subarray(0, len); buf = buf.subarray(len); seq = (seq + 1) & 0xffff;
        const op = r[0];
        if (op === 16) { const n = r.readUInt16LE(4); const h = Buffer.alloc(24); h.writeUInt32LE(atom(r.toString('latin1', 8, 8 + n)), 0); reply(0, Buffer.alloc(0), h); }
        else if (op === 20) {
          const win = r.readUInt32LE(4); const p = props()[win]?.[nameOf(r.readUInt32LE(8))];
          if (!p) { reply(0); continue; }
          const [type, fmt, val] = p;
          const data = fmt === 8 ? val : Buffer.concat(val.map((v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; }));
          const count = fmt === 8 ? val.length : val.length;
          const h = Buffer.alloc(24); h.writeUInt32LE(atom(type), 0); h.writeUInt32LE(count, 8);
          const padLen = (4 - (data.length % 4)) % 4;
          reply(fmt, Buffer.concat([data, Buffer.alloc(padLen)]), h);
        }
        else if (op === 14) { const g = geo[r.readUInt32LE(4)] || [0, 0, 800, 600]; const h = Buffer.alloc(24); h.writeInt16LE(g[0], 4); h.writeInt16LE(g[1], 6); h.writeUInt16LE(g[2], 8); h.writeUInt16LE(g[3], 10); reply(24, Buffer.alloc(0), h); }
        else if (op === 40) { const g = geo[r.readUInt32LE(4)] || [0, 0]; const h = Buffer.alloc(24); h.writeInt16LE(g[0], 4); h.writeInt16LE(g[1], 6); reply(1, Buffer.alloc(0), h); }
        else if (op === 38) { const h = Buffer.alloc(24); h.writeInt16LE(pointer.x, 8); h.writeInt16LE(pointer.y, 10); reply(1, Buffer.alloc(0), h); }
        else if (op === 73) { const w = r.readUInt16LE(12); const hh = r.readUInt16LE(14); const px = Buffer.alloc(w * hh * 4); for (let i = 0; i < w * hh; i++) { px[i * 4] = 10; px[i * 4 + 1] = 20; px[i * 4 + 2] = 30; } reply(24, px); }
        else if (op === 98) { const n = r.readUInt16LE(4); const name = r.toString('latin1', 8, 8 + n); const h = Buffer.alloc(24); const known = { XTEST: 140, XINERAMA: 141 }[name]; if (known) { h[0] = 1; h[1] = known; } reply(0, Buffer.alloc(0), h); }
        else if (op === 141 && r[1] === 5) { const h = Buffer.alloc(24); h.writeUInt32LE(1, 0); const s = Buffer.alloc(8); s.writeUInt16LE(800, 4); s.writeUInt16LE(600, 6); reply(0, s, h); }
        else if (op === 140 && r[1] === 2) { const e = { type: r[4], detail: r[5], x: r.readInt16LE(24), y: r.readInt16LE(26) }; log.fake.push(e); if (e.type === 6) pointer = { x: e.x, y: e.y }; }
        else if (op === 101) {
          const first = r[4]; const count = r[5]; const per = 2; const syms = Buffer.alloc(count * per * 4);
          const map = { 38: [0x61, 0x41], 54: [0x63, 0x43], 37: [0xffe3, 0], 50: [0xffe1, 0], 36: [0xff0d, 0], 10: [0x31, 0x21] };
          for (let k = 0; k < count; k++) { const m = map[first + k]; if (m) { syms.writeUInt32LE(m[0], k * 8); syms.writeUInt32LE(m[1], k * 8 + 4); } }
          reply(per, syms);
        }
        else if (op === 25) { const e = r.subarray(12, 44); log.events.push({ type: nameOf(e.readUInt32LE(8)), data: [0, 1, 2, 3, 4].map((i) => e.readUInt32LE(12 + i * 4)) }); }
        else if (op === 43) reply(0);
        else if (op === 100) log.events.push({ type: 'ChangeKeyboardMapping', code: r[4] });
      }
    });
  });
  return { server, log, atom, pointer: () => pointer };
}

test('X11: the stand-in X server\'s screens, windows and pixels; clicks, keys and window actions as XTEST input and EWMH messages', async () => {
  assert.deepEqual(parseDisplay(':1.0'), { host: '', num: 1, screen: 0, local: true });
  assert.equal(parseDisplay('localhost:10.0').local, false);
  const xa = path.join(tmp, 'Xauthority');
  const entry = (family, addr, num, name, data) => { const s = (b) => { const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); }; const f = Buffer.alloc(2); f.writeUInt16BE(family); return Buffer.concat([f, s(Buffer.from(addr)), s(Buffer.from(num)), s(Buffer.from(name)), s(data)]); };
  fs.writeFileSync(xa, Buffer.concat([entry(256, 'otherhost', '0', 'MIT-MAGIC-COOKIE-1', Buffer.from('aaaa')), entry(256, 'myhost', '0', 'MIT-MAGIC-COOKIE-1', Buffer.from('bbbb'))]));
  assert.equal(readXauth(xa, 0, 'myhost').data.toString(), 'bbbb');
  const fx = fakeXServer();
  await new Promise((r) => fx.server.listen(0, '127.0.0.1', r));
  closers.push(() => fx.server.close());
  const x = await connectX11({ display: ':0', xauthority: xa, connect: () => net.createConnection(fx.server.address().port, '127.0.0.1') });
  closers.push(() => x.close());
  const native = createX11Native(x, { procName: (pid) => (pid === 4242 ? 'gedit' : '') });
  const scr = await native.screens();
  assert.deepEqual([scr[0].width, scr[0].height], [800, 600]);
  assert.deepEqual(scr[0].workArea, { x: 0, y: 30, width: 800, height: 570 });
  const wins = await native.windows();
  assert.deepEqual(wins.map((w) => w.title), ['Terminal', 'Editor ✓'], 'front first');
  assert.equal(wins[0].maximized, true); assert.equal(wins[0].foreground, true);
  assert.equal(wins[1].process, 'gedit'); assert.equal(wins[1].className, 'Editor'); assert.deepEqual([wins[1].x, wins[1].y, wins[1].width], [10, 20, 300]);
  const px = await native.grab({ x: 790, y: 0, width: 20, height: 2 }); // half outside the screen
  assert.equal(px.width, 20); assert.deepEqual([...px.rgba.subarray(0, 4)], [30, 20, 10, 255], 'B G R X read as R G B A'); assert.equal(px.rgba[15 * 4 + 3], 0, 'outside the display stays empty');
  fx.log.fake.length = 0;
  await native.mouse({ action: 'click', x: 40, y: 50, button: 'right' });
  assert.deepEqual(fx.log.fake.map((e) => [e.type, e.detail]), [[6, 0], [4, 3], [5, 3]]);
  assert.deepEqual(fx.pointer(), { x: 40, y: 50 });
  fx.log.fake.length = 0;
  await native.key({ keys: 'ctrl+c' });
  assert.deepEqual(fx.log.fake.map((e) => [e.type, e.detail]), [[2, 37], [2, 54], [3, 54], [3, 37]]);
  fx.log.fake.length = 0;
  await native.type({ text: 'A!' });
  assert.deepEqual(fx.log.fake.map((e) => [e.type, e.detail]), [[2, 50], [2, 38], [3, 38], [3, 50], [2, 50], [2, 10], [3, 10], [3, 50]], 'shifted characters hold Shift');
  fx.log.fake.length = 0;
  await native.mouse({ action: 'scroll', x: 1, y: 1, amount: -2 });
  assert.deepEqual(fx.log.fake.filter((e) => e.type !== 6).map((e) => e.detail), [4, 4, 4, 4], 'up is button 4');
  await native.window({ hwnd: 0x200, op: 'maximize' });
  await native.window({ hwnd: 0x200, op: 'move', x: 5, y: 6 });
  await native.window({ hwnd: 0x200, op: 'focus' });
  const ev = fx.log.events;
  assert.equal(ev[0].type, '_NET_WM_STATE'); assert.equal(ev[0].data[0], 1); assert.equal(ev[0].data[1], fx.atom('_NET_WM_STATE_MAXIMIZED_VERT'));
  assert.equal(ev[1].type, '_NET_MOVERESIZE_WINDOW'); assert.equal(ev[1].data[0], (1 << 8) | (1 << 9) | (2 << 12)); assert.deepEqual(ev[1].data.slice(1, 3), [5, 6]);
  assert.equal(ev[2].type, '_NET_ACTIVE_WINDOW');
  assert.equal((await createGenericHandle(native, { os: 'Linux (X11)' }).call('cursor')).x, 1);
  assert.equal(linuxSession({ XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }), 'wayland');
  assert.equal(linuxSession({ XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' }), 'x11');
  assert.equal(linuxSession({}), '');
});

test('D-Bus: the wire format both ways; a message; the bus address', () => {
  assert.deepEqual(splitSig('oa{sv}udd'), ['o', 'a{sv}', 'u', 'd', 'd']);
  const body = marshal('sa{sv}a(ua{sv})', ['x', { types: ['u', 3], multiple: ['b', true] }, [[44, { position: ['(ii)', [10, -20]], size: ['(ii)', [1920, 1080]] }]]]);
  const [s, opts, streams] = unmarshal('sa{sv}a(ua{sv})', body);
  assert.equal(s, 'x'); assert.deepEqual(opts, { types: 3, multiple: true }); assert.deepEqual(streams, [[44, { position: [10, -20], size: [1920, 1080] }]]);
  const msg = encodeMessage({ type: 1, serial: 7, destination: 'org.x', path: '/a/b', interface: 'org.x.Y', member: 'Go', signature: 'su', body: ['hi', 5] });
  const got = decodeMessage(Buffer.concat([msg, Buffer.from([1, 2, 3])]));
  assert.equal(got.size, msg.length); assert.equal(got.msg.member, 'Go'); assert.equal(got.msg.path, '/a/b'); assert.deepEqual(got.msg.body, ['hi', 5]);
  assert.equal(decodeMessage(msg.subarray(0, 20)), null, 'not all here yet');
  assert.deepEqual(busAddress('unix:path=/run/user/1000/bus'), { path: '/run/user/1000/bus' });
  assert.deepEqual(busAddress('unix:abstract=/tmp/dbus-x,guid=1'), { path: '\0/tmp/dbus-x' });
});

test('Wayland: the portals over a stand-in session bus: one approval, the screens from its streams, input as portal calls, screenshots cut to the region', async () => {
  const shot = path.join(tmp, 'Screenshot.png');
  const calls = [];
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0); let authed = false; let serial = 100;
    const send = (m) => sock.write(encodeMessage({ serial: ++serial, ...m }));
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!authed) {
        const i = buf.indexOf('BEGIN\r\n');
        if (buf.includes('AUTH EXTERNAL') && !sock.saidOk) { sock.saidOk = true; sock.write('OK 0123456789abcdef\r\n'); }
        if (i < 0) return;
        buf = buf.subarray(i + 7); authed = true;
      }
      for (;;) {
        const got = decodeMessage(buf); if (!got) break; buf = buf.subarray(got.size);
        const m = got.msg; calls.push(m.member);
        const ret = (signature = '', body = []) => send({ type: 2, replySerial: m.serial, destination: ':1.42', signature, body });
        if (m.member === 'Hello') { ret('s', [':1.42']); continue; }
        if (m.member === 'AddMatch' || m.member === 'Close') { ret(); continue; }
        const opts = m.body.find((x) => x && typeof x === 'object' && !Array.isArray(x) && 'handle_token' in x);
        if (opts) {
          const reqPath = `/org/freedesktop/portal/desktop/request/1_42/${opts.handle_token}`;
          ret('o', [reqPath]);
          const results = { CreateSession: { session_handle: ['s', '/org/freedesktop/portal/desktop/session/1_42/s1'] },
            Start: { streams: ['a(ua{sv})', [[44, { position: ['(ii)', [0, 0]], size: ['(ii)', [1280, 720]] }], [45, { position: ['(ii)', [1280, 0]], size: ['(ii)', [800, 600]] }]]], restore_token: ['s', 'tok-123'] },
            Screenshot: { uri: ['s', pathToFileURL(shot).href] } }[m.member] || {};
          send({ type: 4, path: reqPath, interface: 'org.freedesktop.portal.Request', member: 'Response', signature: 'ua{sv}', body: [0, results] });
          continue;
        }
        calls.push({ member: m.member, body: m.body });
        ret();
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => server.close());
  const bus = await connectBus({ address: `tcp:host=127.0.0.1,port=${server.address().port}`, uid: 1000 });
  assert.equal(bus.name, ':1.42');
  fs.writeFileSync(shot, encodePng(gradient(2080, 720)));
  const state = path.join(tmp, 'portal.json');
  const native = createPortalNative(bus, { stateFile: state, removeFile: () => {} });
  const scr = await native.screens();
  assert.deepEqual(scr.map((s) => [s.x, s.width]), [[0, 1280], [1280, 800]]);
  assert.equal(JSON.parse(fs.readFileSync(state, 'utf8')).restoreToken, 'tok-123', 'the approval is remembered');
  assert.deepEqual(calls.filter((c) => typeof c === 'string' && /Session|Select|Start/.test(c)), ['CreateSession', 'SelectDevices', 'SelectSources', 'Start']);
  await native.mouse({ action: 'click', x: 1300, y: 10 });
  const sent = calls.filter((c) => typeof c === 'object');
  assert.equal(sent[0].member, 'NotifyPointerMotionAbsolute'); assert.deepEqual(sent[0].body.slice(2), [45, 20, 10], 'the second screen\'s stream, in its own coordinates');
  assert.deepEqual(sent.slice(1, 3).map((c) => [c.member, c.body[2], c.body[3]]), [['NotifyPointerButton', 0x110, 1], ['NotifyPointerButton', 0x110, 0]]);
  await native.key({ keys: 'ctrl+v' });
  assert.deepEqual(calls.filter((c) => typeof c === 'object' && c.member === 'NotifyKeyboardKeysym').map((c) => [c.body[2], c.body[3]]), [[0xffe3, 1], [0x76, 1], [0x76, 0], [0xffe3, 0]]);
  const part = await native.grab({ x: 1290, y: 5, width: 10, height: 4 });
  assert.equal(part.width, 10); assert.equal(part.rgba[0], 1290 % 256, 'cut from the whole desktop at the right place');
  assert.deepEqual(await native.cursor(), { x: 1300, y: 10 }, 'where the AI last put the pointer');
  await native.close();
});

// ---------------------------------------------------------------- the controls of other apps
// A stand-in for both buses at once: the session bus, which says where the accessibility bus is, and that one, with one
// app: a mail window with a label and a nameless box, a check box, a button, and a list whose end is out of view.
async function fakeA11y() {
  const bits = (...n) => { const w = [0, 0]; for (const i of n) w[i >> 5] = (w[i >> 5] | (1 << (i & 31))) >>> 0; return w; };
  const seen = [8, 24, 25, 30]; const ROOTP = '/org/a11y/atspi/accessible/root';
  const o = {
    [ROOTP]: { role: 'application', name: 'Mail', st: seen, ext: [0, 0, 0, 0], kids: ['/other', '/w'] },
    '/other': { role: 'frame', name: 'Contacts', st: seen, ext: [0, 0, 300, 300], kids: ['/x'] }, '/x': { role: 'push button', name: 'Elsewhere', st: seen, ext: [5, 5, 50, 20], kids: [] },
    '/w': { role: 'frame', name: 'New mail', st: [...seen, 1], ext: [100, 50, 900, 700], kids: ['/panel', '/list'] }, '/panel': { role: 'panel', name: '', st: seen, ext: [100, 50, 900, 200], kids: ['/label', '/box', '/check', '/send'] },
    '/label': { role: 'label', name: 'To', st: seen, ext: [110, 60, 40, 20], kids: [] }, '/box': { role: 'entry', name: '', st: [...seen, 7, 12], ext: [160, 60, 300, 24], kids: [], text: 'ada@' }, '/check': { role: 'check box', name: 'Urgent', st: seen, ext: [110, 100, 90, 20], kids: [] },
    '/send': { role: 'push button', name: 'Send', st: seen, ext: [800, 60, 80, 30], kids: ['/sendtext'], actions: ['showmenu', 'click'] }, '/sendtext': { role: 'label', name: 'Send', st: seen, ext: [810, 64, 40, 20], kids: [] },
    '/list': { role: 'list', name: '', st: seen, ext: [100, 260, 900, 490], kids: ['/note', '/imprint'] }, '/note': { role: 'label', name: 'We answer in a day.', st: seen, ext: [110, 270, 300, 20], kids: [] }, '/imprint': { role: 'link', name: 'Imprint', st: [8, 24], ext: [110, 2000, 60, 20], kids: ['/deep'], actions: ['jump'] }, '/deep': { role: 'label', name: 'Imprint', st: [8, 24], ext: [110, 2000, 60, 20], kids: [] },
  };
  const did = []; let enabled = false; let port = 0;
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0); let authed = false; let serial = 100;
    sock.on('error', () => {});
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!authed) { if (buf.includes('AUTH EXTERNAL') && !sock.saidOk) { sock.saidOk = true; sock.write('OK 0123456789abcdef\r\n'); } const i = buf.indexOf('BEGIN\r\n'); if (i < 0) return; buf = buf.subarray(i + 7); authed = true; }
      for (;;) {
        const got = decodeMessage(buf); if (!got) break; buf = buf.subarray(got.size); const m = got.msg; const b = m.body;
        const ret = (signature = '', body = []) => sock.write(encodeMessage({ serial: ++serial, type: 2, replySerial: m.serial, destination: ':1.9', signature, body })); const no = () => sock.write(encodeMessage({ serial: ++serial, type: 3, replySerial: m.serial, errorName: 'org.x.No', signature: 's', body: ['no'] }));
        if (m.member === 'Hello') { ret('s', [':1.9']); continue; } if (m.member === 'GetAddress') { ret('s', [`tcp:host=127.0.0.1,port=${port}`]); continue; } if (m.member === 'GetConnectionUnixProcessID') { ret('u', [777]); continue; }
        if (b[0] === 'org.a11y.Status') { if (m.member === 'Set') { enabled = b[2]; did.push(`enabled ${enabled}`); ret(); } else ret('v', [['b', enabled]]); continue; }
        if (m.destination === 'org.a11y.atspi.Registry') { ret('a(so)', [[[':1.7', ROOTP]]]); continue; }
        const e = o[m.path]; if (!e) { no(); continue; }
        if (m.member === 'GetChildren') ret('a(so)', [e.kids.map((k) => [':1.7', k])]); else if (m.member === 'GetRoleName') ret('s', [e.role]); else if (m.member === 'GetState') ret('au', [bits(...e.st)]); else if (m.member === 'GetExtents') ret('(iiii)', [e.ext]);
        else if (m.member === 'Get') { if (b[1] === 'Name') ret('v', [['s', e.name]]); else if (b[1] === 'Description') ret('v', [['s', '']]); else no(); } else if (m.member === 'GetText' && e.text != null) ret('s', [e.text]);
        else if (m.member === 'ScrollTo') { for (const p of ['/imprint', '/deep']) o[p] = { ...o[p], st: seen, ext: [110, 700, 60, 20] }; did.push(`scroll ${m.path}`); ret('b', [true]); } else if (m.member === 'GetActions' && e.actions) ret('a(sss)', [e.actions.map((a) => [a, '', ''])]);
        else if (m.member === 'DoAction') { did.push(`action ${m.path} ${e.actions[b[0]]}`); if (m.path === '/check') e.st = [...seen, 4]; ret('b', [true]); } else if (m.member === 'GrabFocus') { did.push(`focus ${m.path}`); ret('b', [true]); } else if (m.member === 'SetTextContents') { e.text = b[0]; did.push(`text ${b[0]}`); ret('b', [true]); } else no();
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); port = server.address().port; closers.push(() => server.close());
  return { o, did, address: `tcp:host=127.0.0.1,port=${port}`, seen };
}

test('Linux: the controls of the window in front over AT-SPI, their fresh places, pressing, writing, and off again', async () => {
  const a = await fakeA11y(); const c = await openControls({ address: a.address }); assert.deepEqual(a.did, ['enabled true'], 'apps describe themselves only while this is on');
  const t = await c.elementTree({ interactive_only: true, texts: true }); assert.equal(t.window.title, 'New mail'); assert.equal(t.more, true, 'a part is out of view');
  assert.deepEqual(t.elements.map((e) => [e.ref, e.type, e.name, e.usable]), [[undefined, 'Text', 'To', false], [1, 'Edit', 'To', undefined], [2, 'CheckBox', 'Urgent', undefined], [3, 'Button', 'Send', undefined], [undefined, 'Text', 'We answer in a day.', false]], 'the box is called what stands before it; the word on the button is not said twice; the other window is left out');
  assert.equal(t.elements[1].value, 'ada@'); assert.equal(t.elements[1].focused, true); assert.equal(t.elements[2].toggle, 'off'); assert.deepEqual([t.elements[3].x, t.elements[3].y, t.elements[3].width, t.elements[3].height], [800, 60, 80, 30]);
  assert.equal((await c.focusedElement()).element.type, 'Edit');
  const f = await c.find({ text: 'imprint' }); assert.equal(f.where, 'out of view'); assert.deepEqual(f.elements.map((e) => [e.type, e.offscreen]), [['Hyperlink', true]]);
  const box = await c.elementBox({ ref: f.elements[0].ref, reveal: true }); assert.deepEqual([box.x, box.y, box.scrolled, box.element.offscreen], [140, 710, true, false]);
  assert.equal((await c.elementAt({ x: 795, y: 70, near: 8 })).element.off_by, 5); assert.equal((await c.elementAt({ x: 810, y: 70, near: 8 })).element.name, 'Send'); assert.equal((await c.elementAt({ x: 600, y: 400, near: 8 })).element.usable, false);
  await c.element({ ref: 3, action: 'invoke' }); await c.element({ ref: 1, action: 'set_value', value: 'ada@example.com' }); await c.element({ ref: 1, action: 'focus' }); assert.deepEqual(a.did.slice(-3), ['action /send click', 'text ada@example.com', 'focus /box'], 'the action that clicks, not the first one');
  a.o['/send'].st = [6]; assert.deepEqual(await c.elementBox({ ref: 3 }), { gone: true }); await assert.rejects(c.element({ ref: 99, action: 'invoke' }), /list them again/);
  assert.equal((await c.elementTree({ fresh: true })).elements[0].ref, 1, 'numbers start again with a session');
  await c.close(); assert.equal(a.did.at(-1), 'enabled false', 'as it was before');
  assert.equal(atPoint([{ x: 0, y: 0, width: 100, height: 100, name: 'big' }, { x: 10, y: 10, width: 10, height: 10, name: 'small' }], 12, 12).name, 'small'); assert.equal(atPoint([], 1, 1, 9), null);
  // A desktop without the service works as before.
  const plain = { screens: 1, close: () => {} }; assert.equal(await withControls(plain, { env: {}, open: async () => { throw new Error('no bus'); } }), plain);
});

test('Wayland: no app says where its controls are, so they are pressed and focused without the mouse', async () => {
  const a = await fakeA11y(); const mouse = []; const typed = [];
  const portal = { id: 'wayland', screens: async () => [{ index: 0, x: 0, y: 0, width: 1280, height: 720, workArea: { x: 0, y: 0, width: 1280, height: 720 }, scale: 1 }], grab: async (b) => blank(b.width, b.height), cursor: async () => ({ x: 1, y: 1 }), mouse: async (m) => { mouse.push(m.action); }, key: async () => {}, type: async (t) => { typed.push(t.text); }, close: async () => {} };
  const native = await withControls(portal, { env: { DBUS_SESSION_BUS_ADDRESS: a.address }, placed: false }); assert.deepEqual([(await native.foreground()).title, (await native.foreground()).pid, (await native.foreground()).process], ['New mail', 777, 'Mail']);
  const c = createComputer({ selfPids: [4242], start: async () => createGenericHandle(native, { os: 'Linux (Wayland)' }) }); const ctx = { sessionId: 'w', sight: { sees: true, points: 'px', local: false } };
  try {
    const list = await c.run({ action: 'elements' }, ctx); assert.match(list.text, /\[1\] Edit "To", focused, value "ada@"\n\[2\] CheckBox "Urgent", unchecked\n\[3\] Button "Send"/, 'no made-up positions'); assert.match((await c.run({ action: 'screenshot' }, ctx)).text, /Front window: "New mail" \(Mail\)/);
    assert.match((await c.run({ action: 'click', target: 'Send' }, ctx)).text, /^Clicked Button "Send"\./); await c.run({ action: 'type', target: 'To', text: 'hi' }, ctx); assert.deepEqual(a.did.slice(-2), ['action /send click', 'focus /box']); assert.deepEqual(typed, ['hi']); assert.deepEqual(mouse, [], 'the mouse stayed where it was');
    await assert.rejects(c.run({ action: 'double_click', target: 'Send' }, ctx), /does not tell where a control is/); await c.run({ action: 'click', coordinate: [10, 10] }, ctx); assert.deepEqual(mouse, ['click'], 'a position still works');
  } finally { await c.close(); }
  for (let i = 0; i < 40 && a.did.at(-1) !== 'enabled false'; i++) await new Promise((r) => setTimeout(r, 25));
  assert.equal(a.did.at(-1), 'enabled false');
});

// The macOS helper itself, with stand-ins for the system's scripting objects.
function fakeMac(kids, { bulk = true } = {}) {
  const PROPS = ['role', 'subrole', 'name', 'title', 'description', 'position', 'size', 'value', 'enabled', 'focused', 'selected']; const st = { asked: 0, did: [] };
  const elem = (f) => {
    const children = (f.kids || []).map(elem); const e = { actions: { byName: (n) => ({ perform: () => { st.did.push(`${n} ${f.name}`); f.act?.(n); } }) } };
    for (const p of PROPS) e[p] = () => { st.asked++; if (f.gone) throw new Error('Invalid index.'); return f[p] ?? null; };
    e.uiElements = () => { st.asked++; return children; }; for (const p of PROPS) Object.defineProperty(e.uiElements, p, { value: () => { st.asked++; if (!bulk) throw new Error('not here'); return f.kids.map((k) => k[p] ?? null); } });
    return e;
  };
  const win = { ...elem({ role: 'AXWindow', name: 'New mail', position: [100, 50], size: [900, 700], kids }) }; const proc = { windows: () => [win], unixId: 300 };
  const stub = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : stub), apply: () => stub });
  const box = vm.createContext({ ObjC: { import() {}, unwrap: (x) => x }, $: new Proxy(function () {}, { get: (_, k) => (k === 'NSWorkspace' ? { sharedWorkspace: { frontmostApplication: { processIdentifier: 300, localizedName: 'Mail' } } } : stub), apply: () => stub }), Application: () => ({ processes: { whose: () => () => [proc] } }), delay() {} });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'lib', 'computer', 'mac-helper.jxa'), 'utf8'), box); return { st, call: (cmd, args = {}) => JSON.parse(JSON.stringify(box.handle({ cmd, ...args }))) };
}
test('macOS: the helper reads a group of controls at once, leaves out what is out of view, and looks again before a click', () => {
  const imprint = { role: 'AXLink', name: 'Imprint', position: [110, 2000], size: [60, 20], enabled: true }; imprint.act = () => { imprint.position = [110, 600]; };
  const send = { role: 'AXButton', title: 'Send', position: [800, 60], size: [80, 30], enabled: true, kids: [{ role: 'AXStaticText', value: 'Send', position: [810, 64], size: [40, 20] }] };
  const kids = [{ role: 'AXGroup', position: [100, 50], size: [900, 200], kids: [{ role: 'AXStaticText', value: 'Write to us', position: [110, 60], size: [90, 20] }, { role: 'AXCheckBox', name: 'Urgent', value: 1, position: [110, 100], size: [90, 20], enabled: true }, { role: 'AXTextField', subrole: 'AXSecureTextField', name: 'Password', value: 'secret', position: [110, 130], size: [90, 20], enabled: true }, send] }, imprint];
  const m = fakeMac(kids); const t = m.call('tree', { interactive_only: true, texts: true, fresh: true });
  assert.deepEqual(t.elements.map((e) => [e.ref, e.type, e.name]), [[undefined, 'Text', 'Write to us'], [1, 'CheckBox', 'Urgent'], [2, 'Edit', 'Password'], [3, 'Button', 'Send']]); assert.equal(t.elements[0].usable, false); assert.equal(t.elements[1].toggle, 'on'); assert.equal(t.elements[2].password, true); assert.equal(t.elements[2].value, undefined, 'never what is in a password box'); assert.equal(t.more, true); assert.equal(t.window.title, 'New mail');
  const one = fakeMac(kids, { bulk: false }); assert.deepEqual(one.call('tree', { interactive_only: true, texts: true, fresh: true }), t, 'the same where an app does not allow that'); assert.ok(m.st.asked < one.st.asked, `${m.st.asked} requests instead of ${one.st.asked}`);
  const f = m.call('find', { text: 'impr' }); assert.equal(f.where, 'out of view'); assert.equal(f.elements[0].offscreen, true); const b = m.call('box', { ref: f.elements[0].ref, reveal: true }); assert.deepEqual([b.x, b.y, b.scrolled], [140, 610, true]); assert.deepEqual(m.st.did, ['AXScrollToVisible Imprint']);
  send.position = [500, 60]; assert.equal(m.call('box', { ref: 3 }).x, 540, 'where it is now'); send.gone = true; assert.deepEqual(m.call('box', { ref: 3 }), { gone: true }); assert.throws(() => m.call('box', { ref: 77 }), /list them again/); assert.equal(m.call('tree', { fresh: true }).elements[0].ref, 1);
});

test('looking at the screen is not seen on it: no mouse blinking on Windows, one picture instead of twenty on Wayland', async () => {
  // Windows takes the mouse away and draws the whole screen anew for each copy made with CAPTUREBLT. After an action there
  // are up to 20 copies, so the screen flashed (2026-12-25: 25 looks, the mouse gone and back 50 times; without it, 0).
  const cs = ['picture.cs', 'helper.cs', 'overlay.cs'].map((f) => fs.readFileSync(new URL(`../../lib/computer/${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')).join('\n'); assert.doesNotMatch(cs, /CAPTUREBLT|0x40000000/); assert.match(cs, /BitBlt\(dc, 0, 0, w, h, screen, x, y, Win32\.SRCCOPY\)/);
  // A Wayland desktop gives each picture through its portal, and some flash or play a sound for each one.
  const looks = async (flashes) => { let n = 0; const h = createGenericHandle({ id: 'x', flashes, screens: async () => [], cursor: async () => ({ x: 0, y: 0 }), grab: async (b) => { n++; return gradient(b.width, b.height); } }, { os: 'x' }); const at = { x: 0, y: 0, width: 80, height: 40, thumb: { width: 16, height: 8 } }; await h.call('settle', { ...at, before: true }); const r = await h.call('settle', { ...at, min_ms: 10, nothing_ms: 300, max_ms: 600 }); await h.close(); return [n, r.looks, r.ms]; };
  const [all, after, ms] = await looks(true); assert.deepEqual([all, after], [2, 1]); assert.ok(ms >= 290, `it still waits for an app to answer (${ms} ms)`); assert.ok((await looks(false))[1] > 2);
  assert.equal(createPortalNative({ name: ':1.2' }).flashes, true);
});
