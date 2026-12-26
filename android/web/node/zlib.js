// Node's zlib: at once with Android's own (phone.js), piece by piece with the browser's.
import { call } from './phone.js';
import { Buffer, toBase64 } from './buffer.js';
import { Transform } from './stream.js';
const at = (how, open) => (d, o) => Buffer.from(call('zip', { how, open, level: o?.level ?? -1, data: toBase64(Buffer.from(d)) }), 'base64');
export const deflateSync = at('zlib', false); export const inflateSync = at('zlib', true); export const deflateRawSync = at('raw', false); export const inflateRawSync = at('raw', true); export const gzipSync = at('gzip', false); export const gunzipSync = at('gzip', true); export const unzipSync = gunzipSync;
const later = (f) => (d, o, done) => { if (typeof o === 'function') { done = o; o = undefined; } setTimeout(() => { let r; try { r = f(d, o); } catch (e) { done(e); return; } done(null, r); }, 0); };
export const deflate = later(deflateSync); export const inflate = later(inflateSync); export const deflateRaw = later(deflateRawSync); export const inflateRaw = later(inflateRawSync); export const gzip = later(gzipSync); export const gunzip = later(gunzipSync);
class Through extends Transform {
  constructor(make) { super({ highWaterMark: 256 * 1024 }); this.through = make(); this.to = this.through.writable.getWriter(); this.bytesWritten = 0; const from = this.through.readable.getReader(); this.all = (async () => { for (;;) { const { done, value } = await from.read(); if (done) return; this.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength)); } })(); this.all.catch((e) => { if (!this.destroyed) this.destroy(Object.assign(new Error(e.message), { code: 'Z_DATA_ERROR' })); }); }
  _transform(c, e, done) { this.bytesWritten += c.length; this.to.ready.then(() => { this.to.write(c).catch(() => {}); return this.to.ready; }).then(() => done(), (x) => done(Object.assign(new Error(x.message), { code: 'Z_DATA_ERROR' }))); }
  _flush(done) { this.to.close().then(() => this.all).then(() => done(), (x) => done(Object.assign(new Error(x.message), { code: 'Z_DATA_ERROR' }))); }
}
const pack = (f) => () => new Through(() => new CompressionStream(f)); const open = (f) => () => new Through(() => new DecompressionStream(f));
export const createDeflateRaw = pack('deflate-raw'); export const createInflateRaw = open('deflate-raw'); export const createDeflate = pack('deflate'); export const createInflate = open('deflate'); export const createGzip = pack('gzip'); export const createGunzip = open('gzip');
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export const crc32 = (d, start = 0) => { const x = typeof d === 'string' ? Buffer.from(d) : d; let c = ~start; for (let i = 0; i < x.length; i++) c = TABLE[(c ^ x[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
export const constants = { Z_BEST_SPEED: 1, Z_BEST_COMPRESSION: 9, Z_DEFAULT_COMPRESSION: -1, Z_SYNC_FLUSH: 2, Z_FINISH: 4 };
export default { deflateSync, inflateSync, deflateRawSync, inflateRawSync, gzipSync, gunzipSync, unzipSync, deflate, inflate, deflateRaw, inflateRaw, gzip, gunzip, createDeflateRaw, createInflateRaw, createDeflate, createInflate, createGzip, createGunzip, crc32, constants };
