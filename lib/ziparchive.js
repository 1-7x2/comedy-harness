// Big ZIP files, written and read as a stream (Node's own zlib, nothing else): what Export All and Import All use
// (lib/everything.js). lib/zip.js and unzip in lib/extract.js build and open one in memory, which is right for a Word file
// and wrong for a folder of videos. ZIP64 is in both directions, so neither 4 GB nor 65,535 files are a limit.
//   const z = createZipWriter(out); await z.add({ name, file }) or z.add({ name, data }); await z.end();
//   const a = await openZip(file); a.entries; await a.read(e); await a.extract(e, to); await a.close();
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const deflateRaw = promisify(zlib.deflateRaw); const inflateRaw = promisify(zlib.inflateRaw);
const SMALL = 4 * 1024 * 1024;       // up to here a file is packed and unpacked in one piece
const PIECE = 256 * 1024;
const MAX32 = 0xffffffff; const MAX16 = 0xffff;
const BIG = 0xf0000000;              // from here a file gets ZIP64 sizes (packed, it can come out a little bigger)
const PACKED = /\.(zip|7z|rar|gz|tgz|xz|bz2|zst|png|jpe?g|gif|webp|avif|heic|mp4|webm|mov|mkv|m4v|mp3|ogg|opus|m4a|aac|flac|docx|xlsx|pptx|odt|ods|odp|glb|usdz|woff2?|jar|apk)$/i;

let table = null;
function crcByHand(buf, start = 0) {
  if (!table) { table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } }
  let c = ~start >>> 0; for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}
// The checksum of buf, or of everything up to buf when `start` is the one before it.
export const crc32 = typeof zlib.crc32 === 'function' ? (buf, start = 0) => zlib.crc32(buf, start) : crcByHand;

export class ZipError extends Error { constructor(code, message) { super(message); this.name = 'ZipError'; this.code = code; } }

// ---------------------------------------------------------------- writing
const dosTime = (d) => {
  const y = Math.min(2107, Math.max(1980, d.getFullYear()));
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
};
// The exact time a file was changed (a ZIP's own is in the clock of that PC, to two seconds).
const timeExtra = (ms) => { const b = Buffer.alloc(9); b.writeUInt16LE(0x5455, 0); b.writeUInt16LE(5, 2); b[4] = 1; b.writeInt32LE(Math.max(-0x80000000, Math.min(0x7fffffff, Math.floor(ms / 1000))), 5); return b; };
const u64 = (...values) => { const b = Buffer.alloc(4 + values.length * 8); b.writeUInt16LE(1, 0); b.writeUInt16LE(values.length * 8, 2); values.forEach((v, i) => b.writeBigUInt64LE(BigInt(v), 4 + i * 8)); return b; };

// out: a writable stream (an HTTP answer, a file). onBytes(n): how much of the files went in, while it goes.
export function createZipWriter(out, { onBytes = () => {} } = {}) {
  let at = 0; let gone = null; const central = []; let count = 0;
  const lost = (e) => { gone ||= e instanceof Error ? e : new ZipError('stopped', 'It was stopped'); for (const f of [...waiting]) f(); };
  const waiting = new Set(); // whoever waits for the other side to take more
  out.on('error', lost); out.on('close', () => { if (!out.writableFinished) lost(); });
  async function put(buf) {
    if (gone) throw gone;
    at += buf.length;
    if (!out.write(buf)) await new Promise((resolve) => { const go = () => { out.off('drain', go); waiting.delete(go); resolve(); }; waiting.add(go); out.on('drain', go); });
    if (gone) throw gone;
  }
  function header({ name, method, flags, crc, csize, size, big, mtime }) {
    const n = Buffer.from(name, 'utf8'); const { time, date } = dosTime(new Date(mtime));
    const extra = Buffer.concat([big ? u64(size, csize) : Buffer.alloc(0), timeExtra(mtime)]);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(big ? 45 : 20, 4); h.writeUInt16LE(flags, 6); h.writeUInt16LE(method, 8); h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(big ? MAX32 : csize, 18); h.writeUInt32LE(big ? MAX32 : size, 22); h.writeUInt16LE(n.length, 26); h.writeUInt16LE(extra.length, 28);
    return Buffer.concat([h, n, extra]);
  }
  function list({ name, method, flags, crc, csize, size, offset, mtime }) {
    const n = Buffer.from(name, 'utf8'); const { time, date } = dosTime(new Date(mtime));
    const wide = [size >= MAX32 ? size : null, csize >= MAX32 ? csize : null, offset >= MAX32 ? offset : null].filter((v) => v !== null);
    const extra = Buffer.concat([wide.length ? u64(...wide) : Buffer.alloc(0), timeExtra(mtime)]);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(wide.length ? 45 : 20, 4); c.writeUInt16LE(wide.length ? 45 : 20, 6); c.writeUInt16LE(flags, 8); c.writeUInt16LE(method, 10); c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(Math.min(csize, MAX32), 20); c.writeUInt32LE(Math.min(size, MAX32), 24); c.writeUInt16LE(n.length, 28); c.writeUInt16LE(extra.length, 30); c.writeUInt32LE(Math.min(offset, MAX32), 42);
    central.push(c, n, extra); count++;
  }

  // { name, data } or { name, file }. -> { size, crc }; throws ZipError 'unread' when the file can't be read, and then it
  // isn't in the ZIP either: the rest goes on.
  async function add({ name, data, file, mtime = Date.now() }) {
    const flags = 0x0800; // (names are UTF-8)
    const level = PACKED.test(name) ? 1 : 6;
    let handle = null;
    try {
      let raw = data === undefined ? null : Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8'); let expect = raw?.length || 0;
      if (!raw) {
        try {
          handle = await fsp.open(file, 'r'); const st = await handle.stat(); expect = st.size; mtime = st.mtimeMs;
          if (expect <= SMALL) raw = await handle.readFile();
        } catch (e) { throw new ZipError('unread', e.message); }
      }
      const offset = at;
      if (raw) {
        const packed = raw.length > 64 ? await deflateRaw(raw, { level }) : raw; const stored = packed.length >= raw.length;
        const e = { name, method: stored ? 0 : 8, flags, crc: crc32(raw), csize: stored ? raw.length : packed.length, size: raw.length, big: false, mtime };
        await put(header(e)); await put(stored ? raw : packed); list({ ...e, offset }); onBytes(raw.length);
        return { size: raw.length, crc: e.crc };
      }
      // A big one: its checksum and sizes are only known at the end, so they stand behind it (a data descriptor).
      const big = expect >= BIG;
      await put(header({ name, method: 8, flags: flags | 8, crc: 0, csize: 0, size: 0, big, mtime }));
      let crc = 0; let size = 0; let csize = 0; let failed = null;
      const pack = zlib.createDeflateRaw({ level });
      const sent = (async () => { for await (const c of pack) { csize += c.length; await put(c); } })();
      sent.catch(() => {}); // (heard below)
      while (size < expect) {
        const buf = Buffer.allocUnsafe(Math.min(PIECE, expect - size)); let n = 0;
        try { n = (await handle.read(buf, 0, buf.length, size)).bytesRead; } catch (e) { failed = e; break; }
        if (!n) break; // (it got shorter meanwhile)
        const piece = buf.subarray(0, n); crc = crc32(piece, crc); size += n; onBytes(n);
        if (!pack.write(piece)) await Promise.race([new Promise((r) => { pack.once('drain', r); }), sent]);
        if (gone) throw gone;
      }
      pack.end(); await sent;
      const d = Buffer.alloc(big ? 24 : 16); d.writeUInt32LE(0x08074b50, 0); d.writeUInt32LE(crc, 4);
      if (big) { d.writeBigUInt64LE(BigInt(csize), 8); d.writeBigUInt64LE(BigInt(size), 16); } else { d.writeUInt32LE(csize, 8); d.writeUInt32LE(size, 12); }
      await put(d);
      if (failed) throw new ZipError('unread', failed.message); // (what was written of it isn't listed, so nobody unpacks half a file)
      list({ name, method: 8, flags: flags | 8, crc, csize, size, offset, mtime });
      return { size, crc };
    } finally { await handle?.close().catch(() => {}); }
  }

  async function end() {
    const start = at; for (let i = 0; i < central.length; i += 300) await put(Buffer.concat(central.slice(i, i + 300)));
    const length = at - start;
    if (count >= MAX16 || start >= MAX32 || length >= MAX32) {
      const e = Buffer.alloc(56); const where = at;
      e.writeUInt32LE(0x06064b50, 0); e.writeBigUInt64LE(44n, 4); e.writeUInt16LE(45, 12); e.writeUInt16LE(45, 14); e.writeBigUInt64LE(BigInt(count), 24); e.writeBigUInt64LE(BigInt(count), 32); e.writeBigUInt64LE(BigInt(length), 40); e.writeBigUInt64LE(BigInt(start), 48);
      const l = Buffer.alloc(20); l.writeUInt32LE(0x07064b50, 0); l.writeBigUInt64LE(BigInt(where), 8); l.writeUInt32LE(1, 16);
      await put(e); await put(l);
    }
    const z = Buffer.alloc(22); z.writeUInt32LE(0x06054b50, 0); z.writeUInt16LE(Math.min(count, MAX16), 8); z.writeUInt16LE(Math.min(count, MAX16), 10); z.writeUInt32LE(Math.min(length, MAX32), 12); z.writeUInt32LE(Math.min(start, MAX32), 16);
    await put(z);
    await new Promise((resolve, reject) => { waiting.add(() => reject(gone)); out.end(() => (gone ? reject(gone) : resolve())); });
    return { bytes: at, count };
  }
  return { add, end, get bytes() { return at; }, get count() { return count; } };
}

// ---------------------------------------------------------------- reading
const damaged = (why) => new ZipError('damaged', `This ZIP file is damaged: ${why}`);

export async function openZip(file, { maxEntries = 2_000_000, maxList = 512 * 1024 * 1024 } = {}) {
  const handle = await fsp.open(file, 'r');
  const at = async (pos, len) => {
    const buf = Buffer.allocUnsafe(len); let got = 0;
    while (got < len) { const { bytesRead } = await handle.read(buf, got, len - got, pos + got); if (!bytesRead) throw damaged('it ends too early'); got += bytesRead; }
    return buf;
  };
  try {
    const { size: total } = await handle.stat(); const tail = Math.min(total, 65557);
    if (total < 22) throw new ZipError('notzip', 'This isn’t a ZIP file');
    const end = await at(total - tail, tail); let i = tail - 22; while (i >= 0 && end.readUInt32LE(i) !== 0x06054b50) i--;
    if (i < 0) throw new ZipError('notzip', 'This isn’t a ZIP file');
    let count = end.readUInt16LE(i + 10); let length = end.readUInt32LE(i + 12); let start = end.readUInt32LE(i + 16); const eocd = total - tail + i;
    if ((count === MAX16 || length === MAX32 || start === MAX32) && eocd >= 20) {
      const l = await at(eocd - 20, 20);
      if (l.readUInt32LE(0) === 0x07064b50) {
        const e = await at(Number(l.readBigUInt64LE(8)), 56); if (e.readUInt32LE(0) !== 0x06064b50) throw damaged('its list isn’t where it says');
        count = Number(e.readBigUInt64LE(32)); length = Number(e.readBigUInt64LE(40)); start = Number(e.readBigUInt64LE(48));
      }
    }
    if (count > maxEntries || length > maxList || start + length > total) throw damaged('its list can’t be right');
    const dir = await at(start, length); const entries = []; let p = 0;
    for (let k = 0; k < count; k++) {
      if (p + 46 > dir.length || dir.readUInt32LE(p) !== 0x02014b50) throw damaged('its list breaks off');
      const nlen = dir.readUInt16LE(p + 28); const xlen = dir.readUInt16LE(p + 30); const clen = dir.readUInt16LE(p + 32);
      const e = { name: dir.subarray(p + 46, p + 46 + nlen).toString('utf8').replace(/\\/g, '/'), flags: dir.readUInt16LE(p + 8), method: dir.readUInt16LE(p + 10), crc: dir.readUInt32LE(p + 16), csize: dir.readUInt32LE(p + 20), size: dir.readUInt32LE(p + 24), offset: dir.readUInt32LE(p + 42), mtime: 0 };
      const extra = dir.subarray(p + 46 + nlen, p + 46 + nlen + xlen);
      for (let x = 0; x + 4 <= extra.length;) {
        const id = extra.readUInt16LE(x); const len = extra.readUInt16LE(x + 2); const v = extra.subarray(x + 4, x + 4 + len); x += 4 + len;
        if (id === 1) { let q = 0; for (const key of ['size', 'csize', 'offset']) if (e[key] === MAX32 && q + 8 <= v.length) { e[key] = Number(v.readBigUInt64LE(q)); q += 8; } }
        if (id === 0x5455 && v.length >= 5 && v[0] & 1) e.mtime = v.readInt32LE(1) * 1000;
      }
      if (e.offset + 30 + e.csize > start) throw damaged(`${e.name} isn’t where it says`);
      e.dir = e.name.endsWith('/'); entries.push(e); p += 46 + nlen + xlen + clen;
    }
    async function begin(e) {
      if (e.flags & 1) throw new ZipError('locked', `${e.name} is locked with a password`);
      if (e.method !== 0 && e.method !== 8) throw new ZipError('method', `${e.name} is packed in a way that can’t be opened here`);
      const h = await at(e.offset, 30); if (h.readUInt32LE(0) !== 0x04034b50) throw damaged(`${e.name} isn’t where it says`);
      return e.offset + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
    }
    const wrong = (e) => damaged(`${e.name} doesn’t match its checksum`);
    // The whole of a small one. max: more than that is refused, whatever the list says about its size.
    async function read(e, max = 256 * 1024 * 1024) {
      if (e.size > max || e.csize > max) throw new ZipError('toobig', `${e.name} is too big`);
      const from = await begin(e); const packed = await at(from, e.csize);
      let raw = packed; if (e.method === 8) { try { raw = await inflateRaw(packed, { maxOutputLength: Math.max(1, e.size) }); } catch { throw wrong(e); } }
      if (raw.length !== e.size || crc32(raw) !== e.crc) throw wrong(e);
      return raw;
    }
    // Into a file: whole or not at all (a copy beside it, renamed at the end). An older file there is replaced.
    async function extract(e, to, { onBytes = () => {} } = {}) {
      const tmp = path.join(path.dirname(to), `.${crypto.randomBytes(6).toString('hex')}.part`);
      try {
        if (e.csize <= SMALL && e.size <= SMALL) { const raw = await read(e, SMALL); await fsp.writeFile(tmp, raw, { flag: 'wx' }); onBytes(raw.length); } else {
          const from = await begin(e); const out = await fsp.open(tmp, 'wx'); let crc = 0; let size = 0;
          const take = async (c) => { size += c.length; if (size > e.size) throw wrong(e); crc = crc32(c, crc); await out.writeFile(c); onBytes(c.length); };
          try {
            const pieces = async function* () { for (let pos = 0; pos < e.csize;) { const n = Math.min(PIECE, e.csize - pos); yield await at(from + pos, n); pos += n; } };
            if (e.method === 0) for await (const c of pieces()) await take(c);
            else {
              const open = zlib.createInflateRaw(); let broke = null; open.on('error', (x) => { broke = x; });
              const feed = (async () => { for await (const c of pieces()) { if (open.destroyed) return; if (!open.write(c)) await new Promise((r) => { const go = () => { open.off('drain', go); open.off('close', go); r(); }; open.on('drain', go); open.on('close', go); }); } open.end(); })();
              feed.catch((x) => open.destroy(x));
              try { for await (const c of open) await take(c); } catch (x) { throw broke ? wrong(e) : x; } finally { open.destroy(); }
              await feed;
            }
          } finally { await out.close().catch(() => {}); }
          if (size !== e.size || crc !== e.crc) throw wrong(e);
        }
        if (e.mtime) { const d = new Date(e.mtime); await fsp.utimes(tmp, d, d).catch(() => {}); }
        for (let i = 0; ; i++) { // (Windows refuses for a moment when a virus scanner or OneDrive has the file open)
          try { await fsp.rename(tmp, to); break; } catch (x) { if (!['EPERM', 'EBUSY', 'EACCES'].includes(x.code) || i >= 8) throw x; await new Promise((r) => { setTimeout(r, 40 + i * 30); }); }
        }
      } catch (x) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw x; }
    }
    return { entries, read, extract, close: () => handle.close().catch(() => {}) };
  } catch (e) { await handle.close().catch(() => {}); throw e; }
}

// Is what a ZIP holds the same as a file on the disk?
export async function sameAs(e, file) {
  let st; try { st = await fsp.stat(file); } catch { return false; }
  if (!st.isFile() || st.size !== e.size) return false;
  let crc = 0; try { for await (const c of fs.createReadStream(file, { highWaterMark: PIECE })) crc = crc32(c, crc); } catch { return false; }
  return crc === e.crc;
}
