// A small D-Bus client in plain Node (roadmap Later 1, the Wayland path of the computer tool). On Wayland a program
// may not read the screen or move the pointer by itself: it asks the desktop's portal (xdg-desktop-portal) over the
// session bus, and the user approves in a system dialog. This file speaks the D-Bus wire format (little-endian) with
// the session bus: sign-in (SASL EXTERNAL), method calls, replies, errors and signals, with the types portals use.
import net from 'node:net';
import os from 'node:os';

// ---------------------------------------------------------------- the wire format
const ALIGN = { y: 1, b: 4, n: 2, q: 2, i: 4, u: 4, x: 8, t: 8, d: 8, s: 4, o: 4, g: 1, v: 1, h: 4, a: 4, '(': 8, '{': 8 };

// "a{sv}u(ii)" -> ['a{sv}', 'u', '(ii)']
export function splitSig(sig) {
  const out = []; let i = 0;
  const one = () => {
    if (i >= sig.length) throw new Error(`bad signature ${sig}`);
    const c = sig[i];
    if (c === 'a') { i++; one(); return; }
    if (c === '(' || c === '{') { const close = c === '(' ? ')' : '}'; i++; while (sig[i] !== close) { if (i >= sig.length) throw new Error(`bad signature ${sig}`); one(); } i++; return; }
    i++;
  };
  while (i < sig.length) { const s = i; one(); out.push(sig.slice(s, i)); }
  return out;
}

class Writer {
  constructor() { this.parts = []; this.len = 0; }
  pad(n) { const p = (n - (this.len % n)) % n; if (p) this.push(Buffer.alloc(p)); }
  push(b) { this.parts.push(b); this.len += b.length; }
  buf() { return Buffer.concat(this.parts, this.len); }
}
// A JS value for a type: numbers, strings, booleans, arrays; a{..} as an object or [[k, v]]; v as [sig, value];
// (..) as an array; bigints for x and t.
function write(w, t, v) {
  const c = t[0];
  w.pad(ALIGN[c] || 1);
  const n = (k, f) => { const b = Buffer.alloc(k); b[f](v ?? 0, 0); w.push(b); };
  switch (c) {
    case 'y': w.push(Buffer.from([Number(v) & 0xff])); return;
    case 'b': { const b = Buffer.alloc(4); b.writeUInt32LE(v ? 1 : 0); w.push(b); return; }
    case 'n': n(2, 'writeInt16LE'); return;
    case 'q': n(2, 'writeUInt16LE'); return;
    case 'i': case 'h': { const b = Buffer.alloc(4); b.writeInt32LE(Number(v) | 0); w.push(b); return; }
    case 'u': { const b = Buffer.alloc(4); b.writeUInt32LE(Number(v) >>> 0); w.push(b); return; }
    case 'x': { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(v)); w.push(b); return; }
    case 't': { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); w.push(b); return; }
    case 'd': { const b = Buffer.alloc(8); b.writeDoubleLE(Number(v)); w.push(b); return; }
    case 's': case 'o': { const s = Buffer.from(String(v), 'utf8'); const l = Buffer.alloc(4); l.writeUInt32LE(s.length); w.push(l); w.push(s); w.push(Buffer.alloc(1)); return; }
    case 'g': { const s = Buffer.from(String(v), 'utf8'); w.push(Buffer.from([s.length])); w.push(s); w.push(Buffer.alloc(1)); return; }
    case 'v': { const [sig, val] = v; write(w, 'g', sig); write(w, sig, val); return; }
    case 'a': {
      const inner = t.slice(1);
      const lenAt = w.len; w.push(Buffer.alloc(4)); // the length, filled in below
      w.pad(ALIGN[inner[0]] || 1);
      const start = w.len;
      const items = inner[0] === '{' && !Array.isArray(v) ? Object.entries(v || {}) : (v || []);
      for (const it of items) write(w, inner, it);
      const lenBuf = Buffer.alloc(4); lenBuf.writeUInt32LE(w.len - start);
      // patch the length in place
      let off = 0; for (const p of w.parts) { if (off + p.length > lenAt) { lenBuf.copy(p, lenAt - off); break; } off += p.length; }
      return;
    }
    case '(': case '{': { const types = splitSig(t.slice(1, -1)); types.forEach((ty, k) => write(w, ty, v[k])); return; }
    default: throw new Error(`D-Bus type ${c} is not written here`);
  }
}
export function marshal(sig, values) { const w = new Writer(); splitSig(sig).forEach((t, k) => write(w, t, values[k])); return w.buf(); }

class Reader {
  constructor(buf, off = 0, base = 0) { this.b = buf; this.o = off; this.base = base; }
  pad(n) { const rel = this.o - this.base; this.o += (n - (rel % n)) % n; }
}
function read(r, t) {
  const c = t[0];
  r.pad(ALIGN[c] || 1);
  const b = r.b;
  switch (c) {
    case 'y': return b[r.o++];
    case 'b': { const v = b.readUInt32LE(r.o); r.o += 4; return v !== 0; }
    case 'n': { const v = b.readInt16LE(r.o); r.o += 2; return v; }
    case 'q': { const v = b.readUInt16LE(r.o); r.o += 2; return v; }
    case 'i': case 'h': { const v = b.readInt32LE(r.o); r.o += 4; return v; }
    case 'u': { const v = b.readUInt32LE(r.o); r.o += 4; return v; }
    case 'x': { const v = b.readBigInt64LE(r.o); r.o += 8; return v; }
    case 't': { const v = b.readBigUInt64LE(r.o); r.o += 8; return v; }
    case 'd': { const v = b.readDoubleLE(r.o); r.o += 8; return v; }
    case 's': case 'o': { const l = b.readUInt32LE(r.o); r.o += 4; if (r.o + l + 1 > b.length) throw new Error('Truncated D-Bus string.'); const s = b.toString('utf8', r.o, r.o + l); r.o += l + 1; return s; }
    case 'g': { if (r.o >= b.length) throw new Error('Truncated D-Bus signature.'); const l = b[r.o++]; if (r.o + l + 1 > b.length) throw new Error('Truncated D-Bus signature.'); const s = b.toString('utf8', r.o, r.o + l); r.o += l + 1; return s; }
    case 'v': { const sig = read(r, 'g'); return read(r, sig); } // a variant reads as its value
    case 'a': {
      const inner = t.slice(1);
      const len = b.readUInt32LE(r.o); r.o += 4;
      r.pad(ALIGN[inner[0]] || 1);
      const end = r.o + len;
      if (end > b.length) throw new Error('Truncated D-Bus array.');
      if (inner[0] === '{') { const out = {}; while (r.o < end) { const [k, v] = read(r, inner); Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true }); } return out; }
      const out = []; while (r.o < end) out.push(read(r, inner)); return out;
    }
    case '(': case '{': return splitSig(t.slice(1, -1)).map((ty) => read(r, ty));
    default: throw new Error(`D-Bus type ${c} is not read here`);
  }
}
export function unmarshal(sig, buf, off = 0) { const r = new Reader(buf, off, off); return splitSig(sig).map((t) => read(r, t)); }

const FIELD = { path: [1, 'o'], interface: [2, 's'], member: [3, 's'], errorName: [4, 's'], replySerial: [5, 'u'], destination: [6, 's'], sender: [7, 's'], signature: [8, 'g'] };
const FIELD_BY_CODE = Object.fromEntries(Object.entries(FIELD).map(([k, [code]]) => [code, k]));
export const TYPE = { call: 1, return: 2, error: 3, signal: 4 };

export function encodeMessage({ type = 1, flags = 0, serial, body = null, signature = '', ...fields }) {
  const bodyBuf = signature ? marshal(signature, body || []) : Buffer.alloc(0);
  const hf = [];
  for (const [k, [code, sig]] of Object.entries(FIELD)) { const v = k === 'signature' ? signature : fields[k]; if (v != null && v !== '') hf.push([code, [sig, v]]); }
  const head = marshal('yyyyuua(yv)', [0x6c, type, flags, 1, bodyBuf.length, serial, hf]);
  const pad = (8 - (head.length % 8)) % 8;
  return Buffer.concat([head, Buffer.alloc(pad), bodyBuf]);
}
// One message from the front of buf, or null when it has not all come yet.
export function decodeMessage(buf) {
  if (buf.length < 16) return null;
  if (buf[0] !== 0x6c) throw new Error('Only little-endian D-Bus messages are read here.');
  const bodyLen = buf.readUInt32LE(4); const fieldsLen = buf.readUInt32LE(12);
  const headLen = 16 + fieldsLen; const bodyAt = headLen + ((8 - (headLen % 8)) % 8);
  const total = bodyAt + bodyLen;
  if (total > 128 * 1024 * 1024) throw new Error('D-Bus message is too large.');
  if (buf.length < total) return null;
  const [, type, flags, , , serial, hf] = unmarshal('yyyyuua(yv)', buf.subarray(0, headLen));
  const msg = { type, flags, serial };
  for (const [code, v] of hf) if (FIELD_BY_CODE[code]) msg[FIELD_BY_CODE[code]] = v;
  msg.body = msg.signature ? unmarshal(msg.signature, buf.subarray(bodyAt, total)) : [];
  return { msg, size: total };
}

// ---------------------------------------------------------------- the connection
export function busAddress(addr = process.env.DBUS_SESSION_BUS_ADDRESS || '') {
  const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  for (const part of String(addr).split(';')) {
    const [kind, rest = ''] = part.split(':');
    const kv = Object.fromEntries(rest.split(',').filter(Boolean).map((x) => { const i = x.indexOf('='); return i < 0 ? null : [x.slice(0, i), safeDecode(x.slice(i + 1))]; }).filter(Boolean));
    if (kind === 'unix' && kv.path) return { path: kv.path };
    if (kind === 'unix' && kv.abstract) return { path: `\0${kv.abstract}` };
    if (kind === 'tcp' && kv.port) return { host: kv.host || '127.0.0.1', port: Number(kv.port) };
  }
  const uid = typeof process.getuid === 'function' ? process.getuid() : 0;
  return { path: `/run/user/${uid}/bus` };
}

export function connectBus({ address, connect = null, uid = typeof process.getuid === 'function' ? process.getuid() : 0, timeoutMs = 5000 } = {}) {
  const where = busAddress(address);
  const sock = connect ? connect(where) : where.path ? net.createConnection(where.path) : net.createConnection(where.port, where.host);
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0); let authed = false; let serial = 0; let failed = null;
    const pending = new Map(); const handlers = new Set();
    const failAll = (e) => {
      failed ||= e;
      clearTimeout(timer);
      if (!authed) reject(e);
      for (const [, p] of pending) p.reject(failed);
      pending.clear();
    };
    const timer = setTimeout(() => { sock.destroy(); failAll(new Error('The session bus did not answer.')); }, timeoutMs);
    timer.unref?.();
    sock.on('error', (e) => failAll(!authed ? new Error(`Could not reach the session bus: ${e.message}`) : e));
    sock.on('close', () => failAll(new Error('The session bus closed the connection.')));
    sock.on('connect', () => { sock.write(Buffer.concat([Buffer.from([0]), Buffer.from(`AUTH EXTERNAL ${Buffer.from(String(uid)).toString('hex')}\r\n`)])); });
    const bus = {
      name: '',
      call({ destination, path, interface: iface, member, signature = '', body = [], timeoutMs: t = 60000 }) {
        if (failed) return Promise.reject(failed);
        serial++;
        const s = serial;
        const msg = encodeMessage({ type: TYPE.call, serial: s, destination, path, interface: iface, member, signature, body });
        return new Promise((res, rej) => {
          const tm = setTimeout(() => { pending.delete(s); rej(new Error(`${member}: no answer`)); }, t); tm.unref?.();
          pending.set(s, { resolve: (m) => { clearTimeout(tm); res(m); }, reject: (e) => { clearTimeout(tm); rej(e); } });
          sock.write(msg);
        });
      },
      onSignal(fn) { handlers.add(fn); return () => handlers.delete(fn); },
      addMatch(rule) { return bus.call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'AddMatch', signature: 's', body: [rule] }); },
      close() { try { sock.end(); } catch { /* gone */ } },
    };
    sock.on('data', async (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!authed) {
        const nl = buf.indexOf('\r\n'); if (nl < 0) return;
        const line = buf.toString('latin1', 0, nl); buf = buf.subarray(nl + 2);
        if (!line.startsWith('OK')) { clearTimeout(timer); sock.destroy(); reject(new Error(`The session bus refused: ${line}`)); return; }
        authed = true;
        sock.write('BEGIN\r\n');
        try {
          const hello = bus.call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', interface: 'org.freedesktop.DBus', member: 'Hello' });
          // (the reply is read below)
          hello.then((m) => { bus.name = m.body[0]; clearTimeout(timer); resolve(bus); }, (e) => { clearTimeout(timer); reject(e); });
        } catch (e) { reject(e); }
      }
      for (;;) {
        let got;
        try { got = decodeMessage(buf); } catch (e) { sock.destroy(e); return; }
        if (!got) break;
        buf = buf.subarray(got.size);
        const m = got.msg;
        if (m.type === TYPE.return || m.type === TYPE.error) {
          const p = pending.get(m.replySerial); if (!p) continue; pending.delete(m.replySerial);
          if (m.type === TYPE.return) p.resolve(m); else p.reject(Object.assign(new Error(`${m.errorName}: ${m.body?.[0] || ''}`), { dbusName: m.errorName }));
        } else if (m.type === TYPE.signal) for (const h of handlers) { try { h(m); } catch { /* keep going */ } }
      }
    });
  });
}

export const hostname = () => os.hostname();
