// Animated GIF writer: one shared 256-colour palette (median cut), optional ordered
// dithering, and LZW compression. Ported from FloraLeaf's src/engine/gif.ts, which was
// written for FloraLeaf with no third-party code. This copy is plain JavaScript and has
// no imports, so the same file runs in Node and unchanged in a browser page.

/** Median-cut palette of up to 256 colours from RGB samples (3 bytes each). */
export function buildPalette(samples, maxColors = 256) {
  const n = Math.floor(samples.length / 3);
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  const boxes = [{ from: 0, to: n }];
  const rangeOf = (b) => {
    const lo = [255, 255, 255], hi = [0, 0, 0];
    for (let i = b.from; i < b.to; i++) {
      const o = idx[i] * 3;
      for (let c = 0; c < 3; c++) { const v = samples[o + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
    }
    const r = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const ch = r[0] >= r[1] && r[0] >= r[2] ? 0 : r[1] >= r[2] ? 1 : 2;
    return { ch, span: r[ch] };
  };
  while (boxes.length < maxColors) {
    // Split the box with the widest colour span that still has more than one pixel.
    let best = -1, bestSpan = 0, bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.to - b.from < 2) return;
      const { ch, span } = rangeOf(b);
      const score = span * Math.log2(2 + b.to - b.from);
      if (score > bestSpan) { bestSpan = score; best = i; bestCh = ch; }
    });
    if (best < 0 || bestSpan <= 0) break;
    const b = boxes[best];
    const part = Array.from(idx.subarray(b.from, b.to)).sort((x, y) => samples[x * 3 + bestCh] - samples[y * 3 + bestCh]);
    idx.set(part, b.from);
    const mid = b.from + (part.length >> 1);
    boxes.splice(best, 1, { from: b.from, to: mid }, { from: mid, to: b.to });
  }
  const pal = new Uint8Array(256 * 3);
  boxes.forEach((b, i) => {
    let r = 0, g = 0, bl = 0;
    for (let j = b.from; j < b.to; j++) { const o = idx[j] * 3; r += samples[o]; g += samples[o + 1]; bl += samples[o + 2]; }
    const cnt = Math.max(1, b.to - b.from);
    pal[i * 3] = Math.round(r / cnt); pal[i * 3 + 1] = Math.round(g / cnt); pal[i * 3 + 2] = Math.round(bl / cnt);
  });
  return pal;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Maps RGB to the nearest palette entry, remembering answers per 15-bit colour. */
export class Quantizer {
  constructor(pal, dither = true) {
    this.pal = pal;
    this.dither = dither;
    this.cache = new Int16Array(32768).fill(-1);
  }

  nearest(key) {
    const r = ((key >> 10) & 31) * 8 + 4, g = ((key >> 5) & 31) * 8 + 4, b = (key & 31) * 8 + 4;
    let best = 0, bestD = Infinity;
    for (let i = 0; i < 256; i++) {
      const dr = r - this.pal[i * 3], dg = g - this.pal[i * 3 + 1], db = b - this.pal[i * 3 + 2];
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < bestD) { bestD = d; best = i; }
    }
    this.cache[key] = best;
    return best;
  }

  map(rgba, w, h) {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, o = i * 4;
        const t = this.dither ? (BAYER[(y & 3) * 4 + (x & 3)] - 7.5) * 1.1 : 0;
        const r = Math.min(255, Math.max(0, rgba[o] + t)), g = Math.min(255, Math.max(0, rgba[o + 1] + t)), b = Math.min(255, Math.max(0, rgba[o + 2] + t));
        const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        const hit = this.cache[key];
        out[i] = hit >= 0 ? hit : this.nearest(key);
      }
    }
    return out;
  }
}

class Bytes {
  constructor() {
    this.buf = new Uint8Array(1 << 16);
    this.length = 0;
  }
  push(v) {
    if (this.length === this.buf.length) { const n = new Uint8Array(this.buf.length * 2); n.set(this.buf); this.buf = n; }
    this.buf[this.length++] = v;
  }
  pushAll(a) { for (let i = 0; i < a.length; i++) this.push(a[i]); }
  u16(v) { this.push(v & 255); this.push((v >> 8) & 255); }
  bytes() { return this.buf.slice(0, this.length); }
}

// The LZW table, reused between frames: entry (prefix * 256 + k) holds code + 1.
const table = new Int32Array(4096 * 256);
const used = [];

function lzw(indices, out) {
  if (indices.length === 0) throw new Error('a GIF frame needs at least one pixel');
  const min = 8, clear = 1 << min, eoi = clear + 1;
  let size = min + 1, next = eoi + 1, cur = 0, bits = 0;
  const data = new Bytes();
  const emit = (code) => {
    cur |= code << bits; bits += size;
    while (bits >= 8) { data.push(cur & 255); cur >>>= 8; bits -= 8; }
  };
  const reset = () => { for (const k of used) table[k] = 0; used.length = 0; };
  reset();
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = prefix * 256 + k;
    const found = table[key];
    if (found) { prefix = found - 1; continue; }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      next = eoi + 1; size = min + 1;
      reset();
    } else {
      if (next >= (1 << size)) size++;
      table[key] = next + 1; used.push(key);
      next++;
    }
    prefix = k;
  }
  emit(prefix);
  if (next >= (1 << size) && size < 12) size++;
  emit(eoi);
  if (bits > 0) data.push(cur & 255);
  out.push(min);
  const all = data.bytes();
  for (let i = 0; i < all.length; i += 255) {
    const chunk = all.subarray(i, i + 255);
    out.push(chunk.length);
    out.pushAll(chunk);
  }
  out.push(0);
}

export class GifWriter {
  constructor(w, h, palette, loop = 0) {
    this.w = w;
    this.h = h;
    this.out = new Bytes();
    const o = this.out;
    o.pushAll([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]); // GIF89a
    o.u16(w); o.u16(h);
    o.push(0xf7); o.push(0); o.push(0); // global table of 256 colours
    // The header promises 256 entries, so write exactly 768 bytes even if the caller's
    // palette is short (pad with black) or accidentally long (ignore the extra).
    for (let i = 0; i < 256 * 3; i++) o.push(i < palette.length ? palette[i] : 0);
    // Loop forever (or `loop` times).
    o.pushAll([0x21, 0xff, 0x0b]);
    for (const c of 'NETSCAPE2.0') o.push(c.charCodeAt(0));
    o.pushAll([0x03, 0x01]); o.u16(loop); o.push(0);
  }

  addFrame(indices, delayCs) {
    const o = this.out;
    const cs = Number.isFinite(delayCs) ? Math.max(2, Math.min(65535, Math.round(delayCs))) : 10;
    o.pushAll([0x21, 0xf9, 0x04, 0x00]); o.u16(cs); o.push(0); o.push(0);
    o.push(0x2c); o.u16(0); o.u16(0); o.u16(this.w); o.u16(this.h); o.push(0);
    lzw(indices, o);
  }

  finish() { this.out.push(0x3b); return this.out.bytes(); }
}

/** Pixel samples for the palette: every `step`-th pixel of a frame, as RGB. */
export function samplePixels(rgba, step, into) {
  step = Math.max(1, Math.floor(step) || 1);
  for (let i = 0; i < rgba.length; i += 4 * step) into.push(rgba[i], rgba[i + 1], rgba[i + 2]);
}

/**
 * One-call GIF encoder: frames are RGBA bytes of width×height. Builds a single palette
 * from up to 8 frames spread across the animation, like FloraLeaf's exportGif, so the
 * colours never flicker from frame to frame.
 */
export function encodeGif(frames, { width, height, fps = 10, dither = true, loop = 0 } = {}) {
  if (!Array.isArray(frames) || frames.length === 0) throw new Error('encodeGif needs at least one frame');
  if (!Number.isInteger(width) || width < 1 || width > 65535 || !Number.isInteger(height) || height < 1 || height > 65535) throw new Error('GIF size must be whole pixels (1..65535)');
  const need = width * height * 4;
  for (const f of frames) if (!f || f.length !== need) throw new Error(`every GIF frame must be ${need} bytes of RGBA`);
  const samples = [];
  const picks = Math.min(8, frames.length);
  const step = Math.max(1, Math.floor((width * height) / 9000));
  for (let k = 0; k < picks; k++) {
    const at = Math.floor(((k + 0.5) * frames.length) / picks);
    samplePixels(frames[Math.min(frames.length - 1, at)], step, samples);
  }
  const palette = buildPalette(Uint8Array.from(samples));
  const quant = new Quantizer(palette, dither);
  const gif = new GifWriter(width, height, palette, loop);
  const rate = Number.isFinite(Number(fps)) && Number(fps) > 0 ? Number(fps) : 10;
  const delay = 100 / Math.max(1, rate);
  for (const frame of frames) gif.addFrame(quant.map(frame, width, height), delay);
  return gif.finish();
}
