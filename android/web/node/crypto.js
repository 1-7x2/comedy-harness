// Node's crypto. Android does the calculating (phone.js); only scrypt, which it doesn't have, is worked out here.
import { call } from './phone.js';
import { Buffer, toBase64 } from './buffer.js';
const b = (v, e) => (typeof v === 'string' ? Buffer.from(v, e) : Buffer.from(v.buffer ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : v));
const out = (s, e) => { const r = Buffer.from(s, 'base64'); return e && e !== 'buffer' ? r.toString(e) : r; };
class Hash {
  constructor(alg, key) { this.alg = alg.toLowerCase().replace('-', ''); this.key = key; this.parts = []; }
  update(d, e) { this.parts.push(b(d, e)); return this; }
  digest(e) { const data = toBase64(Buffer.concat(this.parts)); this.parts = []; return out(this.key ? call('hmac', { alg: this.alg, key: toBase64(this.key), data }) : call('digest', { alg: this.alg, data }), e); }
  copy() { const h = new Hash(this.alg, this.key); h.parts = [...this.parts]; return h; }
}
export const createHash = (alg) => new Hash(alg);
export const createHmac = (alg, key) => new Hash(alg, b(key));
export const hash = (alg, d, e = 'hex') => createHash(alg).update(d).digest(e);
export const getHashes = () => ['md5', 'sha1', 'sha256', 'sha384', 'sha512'];
export const randomBytes = (n, done) => { const r = Buffer.alloc(n); for (let i = 0; i < n; i += 65536) globalThis.crypto.getRandomValues(r.subarray(i, i + 65536)); if (done) { queueMicrotask(() => done(null, r)); return undefined; } return r; };
export const randomFillSync = (x) => { globalThis.crypto.getRandomValues(x); return x; };
export const randomUUID = () => globalThis.crypto.randomUUID();
export const randomInt = (from, to) => { if (to === undefined) { to = from; from = 0; } if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to <= from || to - from > 2 ** 48) throw new RangeError('The value of "max" is out of range.'); const n = to - from; const top = Math.floor(2 ** 48 / n) * n; for (;;) { const x = randomBytes(6).readUIntBE(0, 6); if (x < top) return from + (x % n); } };
export const timingSafeEqual = (x, y) => { if (x.length !== y.length) throw Object.assign(new RangeError('Input buffers must have the same byte length'), { code: 'ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH' }); let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]; return d === 0; };
class Cipher { // AES-GCM, all of it at the end
  constructor(open, alg, key, iv) { if (!/^aes-(128|256)-gcm$/i.test(alg)) throw new Error(`Unknown cipher ${alg}`); Object.assign(this, { open, key: b(key), iv: b(iv), parts: [], aad: null, tag: null }); }
  setAAD(a) { this.aad = b(a); return this; } setAuthTag(t) { this.tag = b(t); return this; } getAuthTag() { return this.tag; }
  update(d, e, to) { this.parts.push(b(d, e)); return to ? '' : Buffer.alloc(0); }
  final(to) { if (this.open && !this.tag) throw new Error('Unsupported state or unable to authenticate data'); const data = Buffer.concat(this.parts); const r = out(call('aesgcm', { open: this.open, key: toBase64(this.key), iv: toBase64(this.iv), ...(this.aad ? { aad: toBase64(this.aad) } : {}), data: toBase64(this.open ? Buffer.concat([data, this.tag]) : data) })); if (this.open) return to ? r.toString(to) : r; this.tag = r.subarray(r.length - 16); const x = r.subarray(0, r.length - 16); return to ? x.toString(to) : x; }
}
export const createCipheriv = (alg, key, iv) => new Cipher(false, alg, key, iv);
export const createDecipheriv = (alg, key, iv) => new Cipher(true, alg, key, iv);
async function pbkdf2One(pass, salt, len) { const k = await globalThis.crypto.subtle.importKey('raw', pass, 'PBKDF2', false, ['deriveBits']); return new Uint8Array(await globalThis.crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 1 }, k, len * 8)); }
function salsa(x, w) { // x: 16 words, changed in place
  for (let i = 0; i < 16; i++) w[i] = x[i];
  const R = (a, c, d, n) => { const t = (w[c] + w[d]) | 0; w[a] ^= (t << n) | (t >>> (32 - n)); };
  for (let i = 0; i < 4; i++) {
    R(4, 0, 12, 7); R(8, 4, 0, 9); R(12, 8, 4, 13); R(0, 12, 8, 18); R(9, 5, 1, 7); R(13, 9, 5, 9); R(1, 13, 9, 13); R(5, 1, 13, 18); R(14, 10, 6, 7); R(2, 14, 10, 9); R(6, 2, 14, 13); R(10, 6, 2, 18); R(3, 15, 11, 7); R(7, 3, 15, 9); R(11, 7, 3, 13); R(15, 11, 7, 18);
    R(1, 0, 3, 7); R(2, 1, 0, 9); R(3, 2, 1, 13); R(0, 3, 2, 18); R(6, 5, 4, 7); R(7, 6, 5, 9); R(4, 7, 6, 13); R(5, 4, 7, 18); R(11, 10, 9, 7); R(8, 11, 10, 9); R(9, 8, 11, 13); R(10, 9, 8, 18); R(12, 15, 14, 7); R(13, 12, 15, 9); R(14, 13, 12, 13); R(15, 14, 13, 18);
  }
  for (let i = 0; i < 16; i++) x[i] = (x[i] + w[i]) | 0;
}
export async function scryptOf(pass, salt, len, { N = 16384, r = 8, p = 1 } = {}) {
  const size = 128 * r; const B = await pbkdf2One(b(pass), b(salt), p * size); const words = 32 * r; const V = new Int32Array(N * words); const X = new Int32Array(words); const Y = new Int32Array(words); const t = new Int32Array(16); const w = new Int32Array(16); const dv = new DataView(B.buffer);
  const mix = () => { for (let i = 0; i < 16; i++) t[i] = X[words - 16 + i]; for (let i = 0; i < 2 * r; i++) { for (let k = 0; k < 16; k++) t[k] ^= X[i * 16 + k]; salsa(t, w); const to = ((i & 1) ? r + (i >> 1) : i >> 1) * 16; for (let k = 0; k < 16; k++) Y[to + k] = t[k]; } X.set(Y); };
  for (let i = 0; i < p; i++) {
    for (let k = 0; k < words; k++) X[k] = dv.getInt32(i * size + k * 4, true);
    for (let n = 0; n < N; n++) { V.set(X, n * words); mix(); if (n % 8192 === 8191) await new Promise((ok) => setTimeout(ok, 0)); }
    for (let n = 0; n < N; n++) { const j = (X[words - 16] & (N - 1)) * words; for (let k = 0; k < words; k++) X[k] ^= V[j + k]; mix(); if (n % 8192 === 8191) await new Promise((ok) => setTimeout(ok, 0)); }
    for (let k = 0; k < words; k++) dv.setInt32(i * size + k * 4, X[k], true);
  }
  return Buffer.from(await pbkdf2One(b(pass), B, len));
}
export const scrypt = (pass, salt, len, o, done) => { if (typeof o === 'function') { done = o; o = {}; } scryptOf(pass, salt, len, o).then((k) => done(null, k), done); };
export const webcrypto = globalThis.crypto; export const { subtle } = globalThis.crypto; export const constants = {};
export default { createHash, createHmac, hash, getHashes, randomBytes, randomFillSync, randomUUID, randomInt, timingSafeEqual, createCipheriv, createDecipheriv, scrypt, webcrypto, subtle, constants };
