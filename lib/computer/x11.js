// A small X11 client in plain Node (roadmap Later 1, the Linux X11 path of the computer tool): the X protocol over the
// display's socket, with nothing to install (no xdotool, no ImageMagick). It does what the computer tool needs:
// the screens (Xinerama), the screen's pixels (GetImage), the pointer (QueryPointer), mouse and keys (the XTEST
// extension's FakeInput, which every X server has), and the window list and window actions of the EWMH standard
// (_NET_CLIENT_LIST_STACKING, _NET_ACTIVE_WINDOW, _NET_WM_STATE, _NET_MOVERESIZE_WINDOW, _NET_CLOSE_WINDOW).
// Byte order: this client always says little-endian ('l'), so every number below is little-endian.
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const pad4 = (n) => (4 - (n % 4)) % 4;
const padded = (buf) => Buffer.concat([buf, Buffer.alloc(pad4(buf.length))]);

// ":0", ":1.0", "unix:0", "localhost:10.0" -> where to connect
export function parseDisplay(display = process.env.DISPLAY || '') {
  const m = String(display).match(/^(?:([^:]*)\/)?([^:]*):(\d+)(?:\.(\d+))?$/);
  if (!m) throw new Error(`DISPLAY "${display}" is not an X display.`);
  const host = m[2] || ''; const num = Number(m[3]); const screen = Number(m[4] || 0);
  const local = !host || host === 'unix'; // (localhost:10.0, an SSH-forwarded display, listens on TCP 6010)
  return { host, num, screen, local };
}

// The cookie for a display from ~/.Xauthority (or $XAUTHORITY): entries of family, address, number, name and data.
export function readXauth(file, displayNum, hostname = os.hostname()) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { return null; }
  let o = 0; let best = null;
  const str = () => { const n = buf.readUInt16BE(o); o += 2; const s = buf.subarray(o, o + n); o += n; return s; };
  while (o + 2 <= buf.length) {
    try {
      const family = buf.readUInt16BE(o); o += 2;
      const addr = str().toString('latin1'); const number = str().toString('latin1'); const name = str().toString('latin1'); const data = str();
      if (name !== 'MIT-MAGIC-COOKIE-1') continue;
      if (number !== '' && number !== String(displayNum)) continue;
      const exact = family === 256 && addr === hostname; // FamilyLocal with this machine's name
      if (exact || family === 65535 || !best) best = { name, data };
      if (exact) break;
    } catch { break; }
  }
  return best;
}

export function connectX11({ display = process.env.DISPLAY || '', xauthority = process.env.XAUTHORITY || path.join(os.homedir(), '.Xauthority'), connect = null, timeoutMs = 5000 } = {}) {
  const d = parseDisplay(display);
  const sock = connect ? connect(d) : d.local
    ? net.createConnection(process.platform === 'linux' && !fs.existsSync(`/tmp/.X11-unix/X${d.num}`) ? `\0/tmp/.X11-unix/X${d.num}` : `/tmp/.X11-unix/X${d.num}`)
    : net.createConnection(6000 + d.num, d.host);
  const auth = readXauth(xauthority, d.num);
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0); let setupDone = false; let client = null;
    const timer = setTimeout(() => { sock.destroy(); reject(new Error('The X server did not answer.')); }, timeoutMs);
    timer.unref?.();
    sock.on('error', (e) => { clearTimeout(timer); if (!setupDone) reject(new Error(`Could not reach the X display ${display}: ${e.message}`)); else client?._fail(e); });
    sock.on('close', () => { clearTimeout(timer); if (!setupDone) reject(new Error(`The X server closed the connection on ${display}.`)); else client?._fail(new Error('The X server closed the connection.')); });
    sock.on('connect', () => {
      const name = Buffer.from(auth?.name || '', 'latin1'); const data = auth?.data || Buffer.alloc(0);
      const head = Buffer.alloc(12);
      head.write('l', 0, 'latin1'); head.writeUInt16LE(11, 2); head.writeUInt16LE(0, 4); head.writeUInt16LE(name.length, 6); head.writeUInt16LE(data.length, 8);
      sock.write(Buffer.concat([head, padded(name), padded(data)]));
    });
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!setupDone) {
        if (buf.length < 8) return;
        const len = 8 + buf.readUInt16LE(6) * 4;
        if (buf.length < len) return;
        const status = buf[0]; const setup = buf.subarray(0, len); buf = buf.subarray(len);
        clearTimeout(timer); setupDone = true;
        if (status !== 1) { sock.destroy(); reject(new Error(status === 0 ? `The X server refused the connection: ${setup.subarray(8, 8 + setup[1]).toString('latin1')}` : 'The X server wants another kind of sign-in.')); return; }
        try {
          client = makeClient(sock, parseSetup(setup), d.screen);
        } catch (e) { sock.destroy(); reject(e); return; }
        resolve(client);
      }
      if (client) buf = client._feed(buf);
    });
  });
}

export function parseSetup(b) {
  if (!Buffer.isBuffer(b) || b.length < 40) throw new Error('Truncated X11 setup reply.');
  const vendorLen = b.readUInt16LE(24); const nScreens = b[28]; const nFormats = b[29];
  const s = { idBase: b.readUInt32LE(12), idMask: b.readUInt32LE(16), maxRequest: b.readUInt16LE(26), imageByteOrder: b[30], minKeycode: b[34], maxKeycode: b[35], formats: [], screens: [] };
  let o = 40 + vendorLen + pad4(vendorLen);
  for (let i = 0; i < nFormats; i++, o += 8) {
    if (o + 8 > b.length) throw new Error('Truncated X11 setup formats.');
    s.formats.push({ depth: b[o], bpp: b[o + 1], pad: b[o + 2] });
  }
  for (let i = 0; i < nScreens; i++) {
    if (o + 40 > b.length) throw new Error('Truncated X11 setup screen.');
    const sc = { root: b.readUInt32LE(o), width: b.readUInt16LE(o + 20), height: b.readUInt16LE(o + 22), rootVisual: b.readUInt32LE(o + 32), rootDepth: b[o + 38] };
    const nDepths = b[o + 39]; o += 40;
    for (let k = 0; k < nDepths; k++) {
      if (o + 8 > b.length) throw new Error('Truncated X11 setup depth.');
      const nVis = b.readUInt16LE(o + 2); o += 8 + nVis * 24;
    }
    s.screens.push(sc);
  }
  return s;
}

function makeClient(sock, setup, screenNo) {
  let seq = 0; // the sequence number of the last request (16 bits on the wire)
  const pending = new Map(); // seq & 0xffff -> { resolve, reject, void }
  const listeners = new Set();
  const atoms = new Map();
  let failed = null;
  let voidError = null; // an error for a request that has no reply: thrown at the next sync()
  const screen = setup.screens[screenNo] || setup.screens[0];
  if (!screen) throw new Error('The X server reported no screens.');
  const root = screen.root;

  function feed(buf) {
    while (buf.length >= 32) {
      const kind = buf[0];
      const len = kind === 1 ? 32 + buf.readUInt32LE(4) * 4 : kind === 35 ? 32 + buf.readUInt32LE(4) * 4 : 32;
      if (buf.length < len) break;
      const msg = buf.subarray(0, len); buf = buf.subarray(len);
      const s = msg.readUInt16LE(2);
      if (kind === 1 || kind === 0) {
        // replies and errors come in order: every void request before this one is done
        for (const [k, p] of pending) if (p.void && k !== s && before(k, s)) { pending.delete(k); p.resolve(); }
        const p = pending.get(s); pending.delete(s);
        if (!p) continue;
        if (kind === 1) p.resolve(msg);
        else p.reject(Object.assign(new Error(`X error ${msg[1]} (request ${msg[10]}.${msg.readUInt16LE(8)})`), { xcode: msg[1] }));
      } else for (const l of listeners) { try { l(msg); } catch { /* keep going */ } }
    }
    return buf;
  }
  const before = (a, b) => ((b - a) & 0xffff) < 0x8000 && a !== b;

  function request(opcode, data, body = Buffer.alloc(0), { reply = true } = {}) {
    if (failed) return Promise.reject(failed);
    const b = padded(body);
    const head = Buffer.alloc(4); head[0] = opcode; head[1] = data; head.writeUInt16LE((4 + b.length) / 4, 2);
    seq = (seq + 1) & 0xffff;
    const s = seq;
    if (!reply) { // (no answer comes for it: it is done once a later reply arrives; an error waits for sync())
      pending.set(s, { void: true, resolve() {}, reject(e) { voidError ||= e; } });
      sock.write(Buffer.concat([head, b]));
      return Promise.resolve();
    }
    const p = new Promise((resolve, reject) => pending.set(s, { resolve, reject, void: false }));
    sock.write(Buffer.concat([head, b]));
    return p;
  }
  // Waits until the server has handled everything sent so far (GetInputFocus has a reply), and reports an error of a
  // request that had no reply.
  async function sync() { await request(43, 0); if (voidError) { const e = voidError; voidError = null; throw e; } }

  async function atom(name, onlyIfExists = false) {
    if (atoms.has(name)) return atoms.get(name);
    const n = Buffer.from(name, 'latin1'); const body = Buffer.alloc(4); body.writeUInt16LE(n.length, 0);
    const r = await request(16, onlyIfExists ? 1 : 0, Buffer.concat([body, n]));
    const a = r.readUInt32LE(8); if (a) atoms.set(name, a);
    return a;
  }
  async function getProperty(win, prop, type = 0, longLength = 0x4000) {
    const p = typeof prop === 'string' ? await atom(prop, true) : prop;
    if (!p) return null;
    const body = Buffer.alloc(20);
    body.writeUInt32LE(win, 0); body.writeUInt32LE(p, 4); body.writeUInt32LE(typeof type === 'string' ? await atom(type) : type, 8); body.writeUInt32LE(0, 12); body.writeUInt32LE(longLength, 16);
    const r = await request(20, 0, body);
    const format = r[1]; const n = r.readUInt32LE(16);
    if (!format) return null;
    const bytes = n * (format / 8);
    return { format, type: r.readUInt32LE(8), data: Buffer.from(r.subarray(32, 32 + bytes)), count: n };
  }
  const cardinals = (p) => (p && p.format === 32 ? Array.from({ length: p.count }, (_, i) => p.data.readUInt32LE(i * 4)) : []);
  async function geometry(win) {
    const b = Buffer.alloc(4); b.writeUInt32LE(win);
    const r = await request(14, 0, b);
    return { x: r.readInt16LE(12), y: r.readInt16LE(14), width: r.readUInt16LE(16), height: r.readUInt16LE(18), border: r.readUInt16LE(20) };
  }
  async function translate(win, x = 0, y = 0, to = root) {
    const b = Buffer.alloc(12); b.writeUInt32LE(win, 0); b.writeUInt32LE(to, 4); b.writeInt16LE(x, 8); b.writeInt16LE(y, 10);
    const r = await request(40, 0, b);
    return { x: r.readInt16LE(12), y: r.readInt16LE(14) };
  }
  async function queryPointer() {
    const b = Buffer.alloc(4); b.writeUInt32LE(root);
    const r = await request(38, 0, b);
    return { x: r.readInt16LE(16), y: r.readInt16LE(18) };
  }
  // The root window's pixels in a box, as RGBA (32 bits per pixel, B G R X in the server's little-endian order).
  async function getImage(x, y, width, height) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) throw new Error(`Invalid getImage dimensions: ${width}x${height}`);
    const rows = Math.max(1, Math.floor((262144 * 4 - 64) / (width * 4))); // a reply under ~1 MB each, so it never stalls
    const out = Buffer.alloc(width * height * 4);
    for (let y0 = 0; y0 < height; y0 += rows) {
      const h = Math.min(rows, height - y0);
      const b = Buffer.alloc(16); b.writeUInt32LE(root, 0); b.writeInt16LE(x, 4); b.writeInt16LE(y + y0, 6); b.writeUInt16LE(width, 8); b.writeUInt16LE(h, 10); b.writeUInt32LE(0xffffffff, 12);
      const r = await request(73, 2, b); // ZPixmap
      const depth = r[1]; const data = r.subarray(32);
      const bpp = setup.formats.find((f) => f.depth === depth)?.bpp || 32;
      if (bpp !== 32) throw new Error(`This X screen uses ${bpp} bits per pixel; only 32 is read here.`);
      if (data.length < width * h * 4) throw new Error('Truncated X11 GetImage reply.');
      const msb = setup.imageByteOrder === 1;
      for (let i = 0; i < width * h; i++) {
        const s = i * 4; const o = (y0 * width + i) * 4;
        if (msb) { out[o] = data[s + 1]; out[o + 1] = data[s + 2]; out[o + 2] = data[s + 3]; }
        else { out[o] = data[s + 2]; out[o + 1] = data[s + 1]; out[o + 2] = data[s]; }
        out[o + 3] = 255;
      }
    }
    return { width, height, rgba: out };
  }
  async function queryExtension(name) {
    const n = Buffer.from(name, 'latin1'); const b = Buffer.alloc(4); b.writeUInt16LE(n.length, 0);
    const r = await request(98, 0, Buffer.concat([b, n]));
    return r[8] ? { major: r[9], firstEvent: r[10], firstError: r[11] } : null;
  }
  let xtest = null;
  async function fakeInput(type, detail, x = 0, y = 0) {
    xtest ||= await queryExtension('XTEST');
    if (!xtest) throw new Error('This X server has no XTEST extension, so input cannot be sent.');
    const b = Buffer.alloc(32);
    b[0] = type; b[1] = detail; b.writeUInt32LE(0, 4); b.writeUInt32LE(type === 6 ? root : 0, 8); b.writeInt16LE(x, 20); b.writeInt16LE(y, 22);
    return request(xtest.major, 2, b, { reply: false });
  }
  async function xineramaScreens() {
    const ext = await queryExtension('XINERAMA').catch(() => null);
    if (!ext) return [];
    const r = await request(ext.major, 5, Buffer.alloc(0)); // QueryScreens
    const n = r.readUInt32LE(8); const out = [];
    for (let i = 0; i < n; i++) { const o = 32 + i * 8; out.push({ x: r.readInt16LE(o), y: r.readInt16LE(o + 2), width: r.readUInt16LE(o + 4), height: r.readUInt16LE(o + 6) }); }
    return out;
  }
  let keymap = null;
  async function keyboardMap() {
    if (keymap) return keymap;
    const count = setup.maxKeycode - setup.minKeycode + 1;
    const b = Buffer.alloc(4); b[0] = setup.minKeycode; b[1] = count;
    const r = await request(101, 0, b);
    const per = r[1]; const map = new Map(); const free = [];
    for (let k = 0; k < count; k++) {
      let any = false;
      for (let l = 0; l < per; l++) { const sym = r.readUInt32LE(32 + (k * per + l) * 4); if (sym) { any = true; if (!map.has(sym) && l < 2) map.set(sym, { code: setup.minKeycode + k, shift: l === 1 }); } }
      if (!any) free.push(setup.minKeycode + k);
    }
    keymap = { map, free, per };
    return keymap;
  }
  // A keysym that no key makes (a letter of another alphabet, an emoji): put it on a free key for the moment.
  async function borrowKey(sym) {
    const km = await keyboardMap();
    const code = km.free[0];
    if (!code) throw new Error('No free key to type that character with.');
    const body = Buffer.alloc(4 + km.per * 4); body[0] = code; body[1] = km.per;
    body.writeUInt32LE(sym, 4); if (km.per > 1) body.writeUInt32LE(sym, 8);
    const head = Buffer.alloc(4); head[0] = 100; head[1] = 1; head.writeUInt16LE((4 + body.length) / 4, 2); // ChangeKeyboardMapping
    seq = (seq + 1) & 0xffff; const s = seq;
    const p = new Promise((resolve, reject) => pending.set(s, { resolve, reject, void: true }));
    sock.write(Buffer.concat([head, Buffer.from([code, km.per, 0, 0]), body.subarray(4)]));
    await sync(); await p;
    await new Promise((r) => setTimeout(r, 30)); // (clients read the new map)
    return { code, shift: false };
  }
  async function keyFor(sym) { const km = await keyboardMap(); return km.map.get(sym) || borrowKey(sym); }

  async function sendClientMessage(win, type, data) {
    const e = Buffer.alloc(32);
    e[0] = 33; e[1] = 32; e.writeUInt32LE(win, 4); e.writeUInt32LE(await atom(type), 8);
    for (let i = 0; i < 5; i++) e.writeUInt32LE((data[i] ?? 0) >>> 0, 12 + i * 4);
    const b = Buffer.alloc(8); b.writeUInt32LE(root, 0); b.writeUInt32LE(0x180000, 4); // SubstructureRedirect | SubstructureNotify
    await request(25, 0, Buffer.concat([b, e]), { reply: false });
    return sync();
  }

  return {
    setup, root, screen,
    _feed: feed,
    _fail(e) { failed ||= e; for (const [, p] of pending) p.reject(failed); pending.clear(); },
    onEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    request, sync, atom, getProperty, cardinals, geometry, translate, queryPointer, getImage, queryExtension, fakeInput, xineramaScreens, keyboardMap, keyFor, sendClientMessage,
    close() { try { sock.end(); } catch { /* gone */ } },
  };
}
