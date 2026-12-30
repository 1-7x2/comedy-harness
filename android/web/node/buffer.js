// Node's Buffer for the phone: a Uint8Array with the methods the server's code uses.
const enc = new TextEncoder(); const dec = new TextDecoder('utf-8', { ignoreBOM: true });
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const kind = (e) => { const x = String(e || 'utf8').toLowerCase().replace('-', ''); return x === 'binary' ? 'latin1' : x === 'ucs2' || x === 'utf16' ? 'utf16le' : x; };
const chars = (b, mask = 255) => { let s = ''; for (let i = 0; i < b.length; i += 8192) { const part = b.subarray(i, i + 8192); s += String.fromCharCode.apply(null, mask === 255 ? part : part.map((x) => x & mask)); } return s; };
export const toBase64 = (b) => btoa(chars(b));
export const fromBase64 = (s) => { const c = String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, ''); const t = atob(c.length % 4 === 1 ? c.slice(0, -1) : c); /* (one letter too many says nothing) */ const b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; };
function bytesOf(s, e) {
  switch (kind(e)) {
    case 'hex': { const n = Math.floor(s.length / 2); const b = new Uint8Array(n); for (let i = 0; i < n; i++) { const pair = s.slice(i * 2, i * 2 + 2); if (!/^[0-9a-fA-F]{2}$/.test(pair)) return b.subarray(0, i); b[i] = parseInt(pair, 16); } return b; }
    case 'base64': case 'base64url': return fromBase64(s);
    case 'latin1': case 'ascii': { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
    case 'utf16le': { const b = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[i * 2] = c & 255; b[i * 2 + 1] = c >> 8; } return b; }
    default: return enc.encode(s);
  }
}
const wrap = (u) => new Buffer(u.buffer, u.byteOffset, u.byteLength);
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const short = (b, at, n) => { if (at < 0 || at + n > b.length) throw Object.assign(new RangeError('The value of "offset" is out of range.'), { code: 'ERR_OUT_OF_RANGE' }); };

export class Buffer extends Uint8Array {
  static from(v, a, b) {
    if (typeof v === 'string') return wrap(bytesOf(v, a));
    if (v instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && v instanceof SharedArrayBuffer)) return new Buffer(v, a ?? 0, b ?? v.byteLength - (a ?? 0));
    if (v?.type === 'Buffer' && Array.isArray(v.data)) v = v.data;
    if (Object.prototype.toString.call(v) === '[object ArrayBuffer]') return new Buffer(v, a ?? 0, b ?? v.byteLength - (a ?? 0)); // (from the page's side of the app)
    if (v == null || typeof v === 'number') throw new TypeError('The first argument must be a string, a buffer or an array.');
    const out = new Buffer(v.length); out.set(v); return out;
  }
  static alloc(n, fill, e) { const b = new Buffer(n); return fill === undefined ? b : b.fill(fill, e); }
  static allocUnsafe(n) { return new Buffer(n); }
  static isBuffer(b) { return b instanceof Buffer; }
  static isEncoding(e) { return ['utf8', 'hex', 'base64', 'base64url', 'latin1', 'ascii', 'utf16le'].includes(kind(e)); }
  static byteLength(v, e) { return typeof v === 'string' ? bytesOf(v, e).length : v.byteLength; }
  static concat(list, total = list.reduce((n, x) => n + x.length, 0)) { const out = new Buffer(total); let at = 0; for (const x of list) { if (at + x.length > total) { out.set(x.subarray(0, total - at), at); break; } out.set(x, at); at += x.length; } return out; }
  static compare(a, b) { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return a.length === b.length ? 0 : a.length < b.length ? -1 : 1; }
  toString(e, from = 0, to = this.length) {
    const b = from || to !== this.length ? this.subarray(from, to) : this;
    switch (kind(e)) {
      case 'hex': { let s = ''; for (const x of b) s += HEX[x]; return s; }
      case 'base64': return toBase64(b);
      case 'base64url': return toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      case 'latin1': return chars(b);
      case 'ascii': return chars(b, 127);
      case 'utf16le': { let s = ''; for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(b[i] | (b[i + 1] << 8)); return s; }
      default: return dec.decode(b);
    }
  }
  toJSON() { return { type: 'Buffer', data: Array.from(this) }; }
  equals(o) { return Buffer.compare(this, o) === 0; }
  compare(o) { return Buffer.compare(this, o); }
  slice(a, b) { return this.subarray(a, b); }
  copy(to, at = 0, from = 0, end = this.length) { if (at < 0) at = 0; if (from < 0) from = 0; if (at >= to.length || from >= this.length || from >= end) return 0; const part = this.subarray(from, Math.min(end, this.length, from + to.length - at)); to.set(part, at); return part.length; }
  write(s, at = 0, len, e) { if (typeof at === 'string') { e = at; at = 0; len = undefined; } else if (typeof len === 'string') { e = len; len = undefined; } if (at < 0) at = 0; const avail = this.length - at; if (avail <= 0 || (len !== undefined && len <= 0)) return 0; const b = bytesOf(s, e).subarray(0, Math.min(len ?? Infinity, avail)); this.set(b, at); return b.length; }
  fill(v, a, b, e) {
    if (typeof v !== 'string') return super.fill(v, a, b);
    if (typeof a === 'string') { e = a; a = undefined; } const s = bytesOf(v, e); if (!s.length) return super.fill(0, a, b);
    for (let i = a ?? 0, k = 0; i < (b ?? this.length); i++, k++) this[i] = s[k % s.length]; return this;
  }
  indexOf(v, at = 0, e) {
    if (typeof v === 'number') return super.indexOf(v & 255, at);
    const n = typeof v === 'string' ? bytesOf(v, typeof at === 'string' ? at : e) : v; let i = typeof at === 'string' ? 0 : at; if (i < 0) i = Math.max(0, this.length + i); if (!n.length) return i;
    for (;;) { i = super.indexOf(n[0], i); if (i < 0 || i + n.length > this.length) return -1; let k = 1; while (k < n.length && this[i + k] === n[k]) k++; if (k === n.length) return i; i++; }
  }
  lastIndexOf(v, at = this.length, e) {
    if (typeof at === 'string') { e = at; at = this.length; }
    if (at === undefined) at = this.length;
    if (typeof v === 'number') { if (at < 0) at = this.length + at; return at < 0 ? -1 : super.lastIndexOf(v & 255, at); }
    const n = typeof v === 'string' ? bytesOf(v, e) : v;
    if (at < 0) at = this.length + at;
    if (at < 0) return -1;
    if (!n.length) return Math.min(at, this.length);
    for (let i = Math.min(at, this.length - n.length); i >= 0; i--) { let k = 0; while (k < n.length && this[i + k] === n[k]) k++; if (k === n.length) return i; } return -1;
  }
  includes(v, at, e) { return this.indexOf(v, at, e) >= 0; }
  swap16() { for (let i = 0; i + 1 < this.length; i += 2) { const x = this[i]; this[i] = this[i + 1]; this[i + 1] = x; } return this; }
  readUInt8(at = 0) { short(this, at, 1); return this[at]; } readInt8(at = 0) { return (this.readUInt8(at) << 24) >> 24; }
  writeUInt8(v, at = 0) { short(this, at, 1); this[at] = v; return at + 1; } writeInt8(v, at = 0) { return this.writeUInt8(v & 255, at); }
  readUIntLE(at, n) { short(this, at, n); let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + this[at + i]; return v; }
  readUIntBE(at, n) { short(this, at, n); let v = 0; for (let i = 0; i < n; i++) v = v * 256 + this[at + i]; return v; }
  writeUIntLE(v, at, n) { short(this, at, n); for (let i = 0; i < n; i++) { this[at + i] = v % 256; v = Math.floor(v / 256); } return at + n; }
  writeUIntBE(v, at, n) { short(this, at, n); for (let i = n - 1; i >= 0; i--) { this[at + i] = v % 256; v = Math.floor(v / 256); } return at + n; }
}
for (const [name, method, size] of [['UInt16', 'Uint16', 2], ['Int16', 'Int16', 2], ['UInt32', 'Uint32', 4], ['Int32', 'Int32', 4], ['Float', 'Float32', 4], ['Double', 'Float64', 8], ['BigUInt64', 'BigUint64', 8], ['BigInt64', 'BigInt64', 8]]) {
  for (const [end, little] of [['LE', true], ['BE', false]]) {
    const read = function read(at = 0) { short(this, at, size); return view(this)[`get${method}`](at, little); };
    const write = function write(v, at = 0) { short(this, at, size); view(this)[`set${method}`](at, v, little); return at + size; };
    for (const n of new Set([name, name.replace('UInt', 'Uint')])) { Buffer.prototype[`read${n}${end}`] = read; Buffer.prototype[`write${n}${end}`] = write; }
  }
}
for (const n of ['readUInt8', 'writeUInt8', 'readUIntLE', 'readUIntBE', 'writeUIntLE', 'writeUIntBE']) Buffer.prototype[n.replace('UInt', 'Uint')] = Buffer.prototype[n];
Buffer.poolSize = 8192;
export default { Buffer };
