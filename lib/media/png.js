// PNG and ICO writing in plain Node. The reading side already lives in lib/vision/image.js;
// this is the writing side, so the app can save pictures and app icons without a dependency.
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { pngPixels } from '../fast.js';

const inflateAsync = promisify(zlib.inflate);

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// CRC32 as PNG defines it: the usual reversed polynomial, with a table built once.
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.allocUnsafe(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function asBuffer(buf) {
  if (Buffer.isBuffer(buf)) return buf;
  if (buf instanceof ArrayBuffer) return Buffer.from(buf);
  if (ArrayBuffer.isView(buf)) return Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  return Buffer.from(buf);
}

// 1 = grey, 3 = RGB, 4 = RGBA, as PNG's colour type numbers.
const COLOR_TYPE = { 1: 0, 3: 2, 4: 6 };

/**
 * Encode pixels as an 8-bit PNG. `data` is row-major with no padding, either RGBA,
 * RGB or one grey byte per pixel. Returns a Buffer.
 */
export function encodePng({ width, height, data, channels = 4 }) {
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1 || width * height > 80_000_000) {
    throw new Error('PNG size must be whole pixels');
  }
  const colorType = Object.hasOwn(COLOR_TYPE, channels) ? COLOR_TYPE[channels] : undefined;
  if (colorType === undefined) throw new Error('PNG channels must be 1 (grey), 3 (RGB) or 4 (RGBA)');
  const expected = width * height * channels;
  if (!data || data.length !== expected) {
    throw new Error(`PNG pixel data must be ${expected} bytes for ${width}x${height} with ${channels} channels`);
  }

  const rowBytes = width * channels;
  const raw = Buffer.allocUnsafe((rowBytes + 1) * height);
  let rp = 0;
  for (let y = 0; y < height; y++) {
    // Paeth for every row: usually the smallest residuals, and one pass is fast enough
    // for 4K frames (about 33 MB of scanlines for 3840x2160 RGBA).
    raw[rp++] = 4;
    const row = y * rowBytes;
    const up = row - rowBytes;
    for (let i = 0; i < rowBytes; i++) {
      const x = data[row + i];
      const a = i >= channels ? data[row + i - channels] : 0;
      const b = y > 0 ? data[up + i] : 0;
      const c = y > 0 && i >= channels ? data[up + i - channels] : 0;
      const p = a + b - c;
      const pa = p > a ? p - a : a - p;
      const pb = p > b ? p - b : b - p;
      const pc = p > c ? p - c : c - p;
      const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      raw[rp++] = (x - pred) & 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits per channel
  ihdr[9] = colorType;
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filters
  ihdr[12] = 0; // not interlaced

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Decode an 8-bit, non-interlaced PNG (colour types 0, 2, 4, 6; filter types 0-4)
 * asynchronously using zlib.inflate. Returns { width, height, data, channels: 4 }
 * with RGBA bytes, or throws on unsupported or malformed PNG data.
 */
export async function decodePng(buf) {
  const b = asBuffer(buf);
  if (b.length < 33 || !b.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('not a PNG file');
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let compression = -1;
  let filterMethod = -1;
  let interlace = -1;
  let seenIhdr = false;
  let seenIend = false;
  let trns = null;
  const idat = [];

  let pos = 8;
  while (pos + 12 <= b.length) {
    const len = b.readUInt32BE(pos);
    if (pos + 12 + len > b.length) throw new Error('truncated PNG chunk');
    const type = b.toString('latin1', pos + 4, pos + 8);
    const body = b.subarray(pos + 8, pos + 8 + len);

    if (!seenIhdr) {
      if (type !== 'IHDR' || len !== 13) throw new Error('PNG missing valid IHDR chunk');
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      bitDepth = body[8];
      colorType = body[9];
      compression = body[10];
      filterMethod = body[11];
      interlace = body[12];
      seenIhdr = true;
    } else if (type === 'IDAT') {
      idat.push(body);
    } else if (type === 'tRNS') {
      trns = body;
    } else if (type === 'IEND') {
      seenIend = true;
      break;
    }

    pos += 12 + len;
  }

  if (!seenIhdr || !width || !height) throw new Error('PNG missing valid IHDR');
  if (!seenIend) throw new Error('PNG missing IEND');
  if (bitDepth !== 8) throw new Error(`Unsupported PNG bit depth ${bitDepth}`);
  const srcChannels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!srcChannels) throw new Error(`Unsupported PNG colour type ${colorType}`);
  if (compression !== 0 || filterMethod !== 0) {
    throw new Error('Unsupported PNG compression or filter method');
  }
  if (interlace !== 0) throw new Error('Interlaced PNGs are not supported');
  if (width * height > 80_000_000) throw new Error('PNG image is too large to decode');
  if (idat.length === 0) throw new Error('PNG has no image data');

  const rowBytes = width * srcChannels;
  const expectedRaw = (rowBytes + 1) * height;
  const raw = await inflateAsync(Buffer.concat(idat), { maxOutputLength: expectedRaw + 1024 });
  if (raw.length < expectedRaw) {
    throw new Error(`Truncated PNG image data (got ${raw.length} bytes, expected ${expectedRaw})`);
  }

  const out = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(rowBytes);
  let cur = new Uint8Array(rowBytes);
  const trnsGrey = colorType === 0 && trns && trns.length >= 2 ? trns.readUInt16BE(0) : -1;
  const trnsRgb = colorType === 2 && trns && trns.length >= 6
    ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)]
    : null;

  const fast = pngPixels(raw, width, height, colorType, { see: trnsRgb || (trnsGrey >= 0 ? [trnsGrey] : null) });
  if (fast) return { width, height, data: new Uint8Array(fast.buffer), channels: 4 };
  let rp = 0;
  for (let y = 0; y < height; y++) {
    const f = raw[rp++];
    if (f > 4) throw new Error(`Unsupported PNG filter type ${f}`);
    for (let i = 0; i < rowBytes; i++) {
      const x = raw[rp + i];
      const a = i >= srcChannels ? cur[i - srcChannels] : 0;
      const up = y > 0 ? prev[i] : 0;
      const c = y > 0 && i >= srcChannels ? prev[i - srcChannels] : 0;
      let val;
      if (f === 0) val = x;
      else if (f === 1) val = x + a;
      else if (f === 2) val = x + up;
      else if (f === 3) val = x + ((a + up) >> 1);
      else {
        const p = a + up - c;
        const pa = p > a ? p - a : a - p;
        const pb = p > up ? p - up : up - p;
        const pc = p > c ? p - c : c - p;
        val = x + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c);
      }
      cur[i] = val & 255;
    }
    rp += rowBytes;

    const rowOut = y * width * 4;
    if (colorType === 6) {
      out.set(cur, rowOut);
    } else if (colorType === 2) {
      for (let x = 0; x < width; x++) {
        const s = x * 3;
        const o = rowOut + x * 4;
        const r = cur[s];
        const g = cur[s + 1];
        const bl = cur[s + 2];
        out[o] = r;
        out[o + 1] = g;
        out[o + 2] = bl;
        out[o + 3] = trnsRgb && r === trnsRgb[0] && g === trnsRgb[1] && bl === trnsRgb[2] ? 0 : 255;
      }
    } else if (colorType === 4) {
      for (let x = 0; x < width; x++) {
        const s = x * 2;
        const o = rowOut + x * 4;
        const v = cur[s];
        out[o] = v;
        out[o + 1] = v;
        out[o + 2] = v;
        out[o + 3] = cur[s + 1];
      }
    } else {
      for (let x = 0; x < width; x++) {
        const o = rowOut + x * 4;
        const v = cur[x];
        out[o] = v;
        out[o + 1] = v;
        out[o + 2] = v;
        out[o + 3] = v === trnsGrey ? 0 : 255;
      }
    }

    const tmp = prev;
    prev = cur;
    cur = tmp;
  }

  return { width, height, data: out, channels: 4 };
}

/** Width and height from a PNG's IHDR, or null when the bytes are not a PNG. */
export function pngSize(buf) {
  const b = asBuffer(buf);
  if (b.length < 24) return null;
  if (!b.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (b.toString('latin1', 12, 16) !== 'IHDR') return null;
  const width = b.readUInt32BE(16);
  const height = b.readUInt32BE(20);
  if (!width || !height) return null;
  return { width, height };
}

/**
 * Write a Windows .ico. Each image is { size, png } with a square PNG of that size
 * (1..256). Entries are sorted smallest first; 256 is stored as 0 in the directory,
 * as the format requires.
 */
export function encodeIco(images) {
  if (!Array.isArray(images) || images.length === 0) throw new Error('an ICO needs at least one image');
  const sorted = [...images].sort((a, b) => a.size - b.size);
  const header = Buffer.alloc(6 + 16 * sorted.length);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // 1 = icon
  header.writeUInt16LE(sorted.length, 4);

  let offset = header.length;
  for (let i = 0; i < sorted.length; i++) {
    const { size, png } = sorted[i];
    if (!Number.isInteger(size) || size < 1 || size > 256) throw new Error('ICO image size must be 1..256');
    if (!png || typeof png.length !== 'number' || png.length === 0) throw new Error('ICO image is missing its PNG');
    const dim = pngSize(png);
    if (!dim || dim.width !== size || dim.height !== size) throw new Error(`ICO image ${size} needs a ${size}x${size} PNG`);
    const o = 6 + 16 * i;
    header[o] = size === 256 ? 0 : size;
    header[o + 1] = size === 256 ? 0 : size;
    header[o + 2] = 0; // palette colours (0 = truecolour)
    header[o + 3] = 0; // reserved
    header.writeUInt16LE(1, o + 4); // colour planes
    header.writeUInt16LE(32, o + 6); // bits per pixel
    header.writeUInt32LE(png.length, o + 8);
    header.writeUInt32LE(offset, o + 12);
    offset += png.length;
  }

  return Buffer.concat([header, ...sorted.map((img) => Buffer.from(img.png))]);
}

/**
 * Read an .ico directory. Returns [{ width, height, png }] in file order; PNG entries
 * carry their PNG bytes, old BMP entries report their size with png null.
 */
export function decodeIco(buf) {
  const b = asBuffer(buf);
  if (b.length < 6) throw new Error('not an ICO file');
  if (b.readUInt16LE(0) !== 0 || b.readUInt16LE(2) !== 1) throw new Error('not an ICO file');
  const count = b.readUInt16LE(4);
  const out = [];
  for (let i = 0; i < count; i++) {
    const o = 6 + 16 * i;
    if (o + 16 > b.length) throw new Error('the ICO directory is cut off');
    const width = b[o] === 0 ? 256 : b[o];
    const height = b[o + 1] === 0 ? 256 : b[o + 1];
    const bytesInRes = b.readUInt32LE(o + 8);
    const imageOffset = b.readUInt32LE(o + 12);
    let png = null;
    // A PNG entry starts with the PNG signature; anything else is an old BMP icon.
    if (imageOffset + 8 <= b.length && b[imageOffset] === 0x89 && b.toString('latin1', imageOffset + 1, imageOffset + 4) === 'PNG') {
      png = b.subarray(imageOffset, Math.min(b.length, imageOffset + bytesInRes));
    }
    out.push({ width, height, png });
  }
  return out;
}
