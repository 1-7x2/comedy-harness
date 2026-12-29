// The computer tool's pictures on macOS and Linux (roadmap Later 1). The Windows helper (helper.cs) draws them with
// GDI+; the other backends only grab the screen's pixels, and this file does the rest in Node with no packages: PNG
// read and write (zlib), crop, resize (averaged down, hard pixel edges up), the small grey copy used to see changes,
// the 100-pixel grid, the marks, the rulers of a close-up, and the pointer. Its answer has the same fields as the
// Windows helper's capture: data, width, height, source, scale, cursor, thumb, ruler.
import zlib from 'node:zlib';
import { pngPixels } from '../fast.js';

// ---------------------------------------------------------------- PNG
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function encodePng({ width, height, rgba }) {
  const row = width * 4;
  const raw = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++) {
    const o = y * (row + 1);
    raw[o] = 1; // Sub filter: smaller for screenshots
    const src = y * row;
    for (let x = 0; x < row; x++) raw[o + 1 + x] = (rgba[src + x] - (x >= 4 ? rgba[src + x - 4] : 0)) & 0xff;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

const MAX_PIXELS = 80_000_000;
const VALID_DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

export function decodePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error('Not a PNG picture.');
  let off = 8; let w = 0; let h = 0; let depth = 8; let ctype = 6; let interlace = 0; let palette = null; let trns = null;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    if (off + 8 + len > buf.length) throw new Error('Truncated PNG chunk.');
    const type = buf.toString('ascii', off + 4, off + 8); const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') {
      if (data.length < 13) throw new Error('Truncated PNG IHDR header.');
      w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; ctype = data[9]; interlace = data[12];
    }
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (!w || !h) throw new Error('A PNG picture with no size.');
  if (w * h > MAX_PIXELS) throw new Error('PNG picture is too large.');
  if (interlace) throw new Error('Interlaced PNG pictures are not read here.');
  const chans = Object.hasOwn(VALID_DEPTHS, ctype) ? { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype] : 0;
  if (!chans) throw new Error(`PNG colour type ${ctype} is not read here.`);
  if (!VALID_DEPTHS[ctype].includes(depth)) throw new Error(`PNG bit depth ${depth} is not read here.`);
  const bpp = Math.max(1, (chans * depth) >> 3); // bytes per pixel for filtering
  const stride = Math.ceil((w * chans * depth) / 8);
  const expected = (stride + 1) * h;
  const data = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: expected + 1024 });
  if (data.length < expected) throw new Error('Truncated PNG image data.');
  const fast = depth === 8 ? pngPixels(data, w, h, ctype, { plte: palette, trns }) : null; if (fast) return { width: w, height: h, rgba: Buffer.from(fast.buffer) };
  const out = Buffer.alloc(stride * h);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const ft = data[y * (stride + 1)];
    const line = data.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0; const b = prev[x]; const c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (ft === 1) v += a; else if (ft === 2) v += b; else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 0xff;
    }
    prev = cur;
  }
  const rgba = Buffer.alloc(w * h * 4);
  const sample = (row, i) => { // the i-th sample of a row, as 8 bits
    if (depth === 8) return row[i];
    if (depth === 16) return row[i * 2];
    const per = 8 / depth; const byte = row[Math.floor(i / per)]; const shift = 8 - depth * (1 + (i % per));
    const v = (byte >> shift) & ((1 << depth) - 1);
    return ctype === 3 ? v : Math.round((v * 255) / ((1 << depth) - 1));
  };
  for (let y = 0; y < h; y++) {
    const row = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (ctype === 6) { rgba[o] = sample(row, x * 4); rgba[o + 1] = sample(row, x * 4 + 1); rgba[o + 2] = sample(row, x * 4 + 2); rgba[o + 3] = sample(row, x * 4 + 3); }
      else if (ctype === 2) { rgba[o] = sample(row, x * 3); rgba[o + 1] = sample(row, x * 3 + 1); rgba[o + 2] = sample(row, x * 3 + 2); rgba[o + 3] = 255; }
      else if (ctype === 0) { const g = sample(row, x); rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g; rgba[o + 3] = 255; }
      else if (ctype === 4) { const g = sample(row, x * 2); rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g; rgba[o + 3] = sample(row, x * 2 + 1); }
      else { const i = sample(row, x); rgba[o] = palette?.[i * 3] ?? 0; rgba[o + 1] = palette?.[i * 3 + 1] ?? 0; rgba[o + 2] = palette?.[i * 3 + 2] ?? 0; rgba[o + 3] = trns && i < trns.length ? trns[i] : 255; }
    }
  }
  return { width: w, height: h, rgba };
}

function checkDims(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || width * height > MAX_PIXELS) {
    throw new Error(`Invalid image dimensions: ${width}x${height}`);
  }
}

// ---------------------------------------------------------------- pixels
export const blank = (width, height, [r, g, b] = [0, 0, 0]) => { checkDims(width, height); const rgba = Buffer.alloc(width * height * 4); for (let i = 0; i < rgba.length; i += 4) { rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255; } return { width, height, rgba }; };

export function crop(img, x, y, w, h) {
  checkDims(w, h);
  const out = blank(w, h);
  for (let yy = 0; yy < h; yy++) {
    const sy = y + yy; if (sy < 0 || sy >= img.height) continue;
    const x0 = Math.max(0, x); const x1 = Math.min(img.width, x + w);
    if (x1 > x0) img.rgba.copy(out.rgba, (yy * w + (x0 - x)) * 4, (sy * img.width + x0) * 4, (sy * img.width + x1) * 4);
  }
  return out;
}

// Smaller: each output pixel averages the source pixels it covers. Bigger: hard edges, each source pixel a block.
export function resize(img, w, h) {
  checkDims(w, h);
  if (w === img.width && h === img.height) return img;
  const out = Buffer.alloc(w * h * 4);
  if (w >= img.width && h >= img.height) {
    for (let y = 0; y < h; y++) { const sy = Math.min(img.height - 1, Math.floor((y * img.height) / h)); for (let x = 0; x < w; x++) { const sx = Math.min(img.width - 1, Math.floor((x * img.width) / w)); img.rgba.copy(out, (y * w + x) * 4, (sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4); } }
    return { width: w, height: h, rgba: out };
  }
  const fx = img.width / w; const fy = img.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * fy); const y1 = Math.max(y0 + 1, Math.min(img.height, Math.floor((y + 1) * fy)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * fx); const x1 = Math.max(x0 + 1, Math.min(img.width, Math.floor((x + 1) * fx)));
      let r = 0; let g = 0; let b = 0; let a = 0; let n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const o = (yy * img.width + xx) * 4; r += img.rgba[o]; g += img.rgba[o + 1]; b += img.rgba[o + 2]; a += img.rgba[o + 3]; n++; }
      const o = (y * w + x) * 4; out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n); out[o + 2] = Math.round(b / n); out[o + 3] = Math.round(a / n);
    }
  }
  return { width: w, height: h, rgba: out };
}

// The small grey copy the computer tool compares to see what changed: one byte per pixel, (77r + 150g + 29b) >> 8,
// as the Windows helper makes it.
export function grayThumb(img, w, h) {
  const s = resize(img, w, h);
  const out = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) out[i] = (77 * s.rgba[i * 4] + 150 * s.rgba[i * 4 + 1] + 29 * s.rgba[i * 4 + 2]) >> 8;
  return out;
}

function blend(img, x, y, [r, g, b], alpha = 255) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const o = (y * img.width + x) * 4; const a = alpha / 255;
  img.rgba[o] = Math.round(img.rgba[o] * (1 - a) + r * a); img.rgba[o + 1] = Math.round(img.rgba[o + 1] * (1 - a) + g * a); img.rgba[o + 2] = Math.round(img.rgba[o + 2] * (1 - a) + b * a); img.rgba[o + 3] = 255;
}
const rect = (img, x, y, w, h, col, alpha = 255) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) blend(img, xx, yy, col, alpha); };

// A small pixel font (3×5, drawn 2× wide and tall): digits, minus, point and A–Z, for the grid, rulers and marks.
const GLYPHS = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111', 9: '111101111001111',
  '-': '000000111000000', '.': '000000000000010', ' ': '000000000000000',
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111', M: '101111111101101',
  N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010', Z: '111001010100111',
};
export const TEXT_H = 10;
export const textWidth = (s, k = 2) => Math.max(0, String(s).length * 4 * k - k);
export function drawText(img, s, x, y, col, { k = 2, halo = null } = {}) {
  const str = String(s).toUpperCase();
  const pix = [];
  for (let i = 0; i < str.length; i++) {
    const g = GLYPHS[str[i]]; if (!g) continue;
    for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 3; gx++) if (g[gy * 3 + gx] === '1') pix.push([x + i * 4 * k + gx * k, y + gy * k]);
  }
  if (halo) for (const [px, py] of pix) rect(img, px - 1, py - 1, k + 2, k + 2, halo, 215);
  for (const [px, py] of pix) rect(img, px, py, k, k, col);
}

// Lines every `spacing` pixels with their numbers, as the Windows helper draws them.
export function drawGrid(img, spacing) {
  const step = Math.round(Number(spacing));
  if (!Number.isFinite(Number(spacing)) || !(Number(spacing) >= 1) || !(step >= 1)) return;
  for (let x = step; x < img.width; x += step) {
    for (let y = 0; y < img.height; y++) { blend(img, x, y, [20, 20, 20], 90); blend(img, x + 1, y, [255, 255, 255], 65); }
    drawText(img, x, x + 2, 2, [18, 18, 18], { halo: [255, 255, 255] });
  }
  for (let y = step; y < img.height; y += step) {
    for (let x = 0; x < img.width; x++) { blend(img, x, y, [20, 20, 20], 90); blend(img, x, y + 1, [255, 255, 255], 65); }
    drawText(img, y, 2, y + 2, [18, 18, 18], { halo: [255, 255, 255] });
  }
}

const ACCENT = [0xed, 0x25, 0x53];
// Marks at physical points (x, y): a cross (or a dot, or a box) in the accent colour with a label.
export function drawMarks(img, marks, srcX, srcY, sx, sy) {
  for (const m of marks || []) {
    const ox = Math.round((Number(m.x) - srcX) * sx); const oy = Math.round((Number(m.y) - srcY) * sy);
    const kind = String(m.kind || 'cross').toLowerCase();
    if (kind === 'box') {
      const bw = Math.round(Number(m.w || 20) * sx); const bh = Math.round(Number(m.h || 20) * sy);
      for (const [px, py, pw, ph] of [[ox, oy, bw, 2], [ox, oy + bh - 2, bw, 2], [ox, oy, 2, bh], [ox + bw - 2, oy, 2, bh]]) { rect(img, px - 1, py - 1, pw + 2, ph + 2, [255, 255, 255]); rect(img, px, py, pw, ph, ACCENT); }
    } else if (kind === 'dot') {
      for (let yy = -6; yy <= 6; yy++) for (let xx = -6; xx <= 6; xx++) { const d = Math.hypot(xx, yy); if (d <= 6.5) blend(img, ox + xx, oy + yy, d <= 5 ? ACCENT : [255, 255, 255]); }
    } else {
      rect(img, ox - 9, oy - 2, 19, 5, [255, 255, 255]); rect(img, ox - 2, oy - 9, 5, 19, [255, 255, 255]);
      rect(img, ox - 8, oy - 1, 17, 3, ACCENT); rect(img, ox - 1, oy - 8, 3, 17, ACCENT);
    }
    const label = String(m.label ?? '').trim();
    if (label) {
      const tw = textWidth(label); const lx = ox + 8; const ly = oy - 18;
      rect(img, lx - 1, ly - 1, tw + 10, TEXT_H + 6, [255, 255, 255]); rect(img, lx, ly, tw + 8, TEXT_H + 4, ACCENT);
      drawText(img, label, lx + 4, ly + 2, [255, 255, 255]);
    }
  }
}

// A close-up's rulers: a band on the top (20 px) and left (46 px) with ticks every half step and the step's numbers,
// in screen units. x, y: the screen units at the picture's top left; unit: screen units per picture pixel.
export const RULER_LEFT = 46;
export const RULER_TOP = 20;
export function addRulers(img, { x = 0, y = 0, unit = 1, step = 50 } = {}) {
  if (!Number.isFinite(x)) x = 0; if (!Number.isFinite(y)) y = 0;
  if (!Number.isFinite(unit) || !(unit > 0)) unit = 1;
  if (!Number.isFinite(step) || !(step > 0)) step = 50;
  const out = blank(img.width + RULER_LEFT, img.height + RULER_TOP, [31, 31, 31]);
  for (let yy = 0; yy < img.height; yy++) img.rgba.copy(out.rgba, ((yy + RULER_TOP) * out.width + RULER_LEFT) * 4, yy * img.width * 4, (yy + 1) * img.width * 4);
  const half = Math.max(step / 2, unit * 0.5);
  const major = (v) => Math.abs(v / step - Math.round(v / step)) < 1e-6;
  const maxIterX = img.width * 2 + 128;
  for (let v = Math.ceil(x / half) * half, n = 0; n < maxIterX; v += half, n++) {
    const px = Math.round((v - x) / unit); if (px >= img.width) break; if (px < 0) continue;
    const big = major(v);
    rect(out, RULER_LEFT + px, big ? RULER_TOP - 7 : RULER_TOP - 4, 1, big ? 6 : 3, big ? [200, 200, 200] : [110, 110, 110]);
    if (!big) continue;
    const s = String(Math.round(v)); const tw = textWidth(s);
    const tx = Math.min(out.width - tw, Math.max(RULER_LEFT, RULER_LEFT + px - Math.floor(tw / 2)));
    drawText(out, s, tx, 2, [235, 235, 235]);
  }
  const maxIterY = img.height * 2 + 128;
  for (let v = Math.ceil(y / half) * half, n = 0; n < maxIterY; v += half, n++) {
    const py = Math.round((v - y) / unit); if (py >= img.height) break; if (py < 0) continue;
    const big = major(v);
    rect(out, big ? RULER_LEFT - 7 : RULER_LEFT - 4, RULER_TOP + py, big ? 6 : 3, 1, big ? [200, 200, 200] : [110, 110, 110]);
    if (!big) continue;
    const s = String(Math.round(v)); const tw = textWidth(s);
    const ty = Math.min(out.height - TEXT_H, Math.max(RULER_TOP, RULER_TOP + py - TEXT_H / 2));
    drawText(out, s, Math.max(0, RULER_LEFT - 9 - tw), ty, [235, 235, 235]);
  }
  return out;
}

// The pointer, as a small white arrow with a dark edge at (x, y) of the picture.
const ARROW = ['1', '11', '121', '1221', '12221', '122221', '1222221', '12222221', '122222221', '1222221111', '1221221', '121 1221', '11  1221', '1    1221', '     1221', '      11'];
export function drawCursor(img, x, y) {
  ARROW.forEach((row, dy) => { for (let dx = 0; dx < row.length; dx++) { const c = row[dx]; if (c === '1') blend(img, x + dx, y + dy, [0, 0, 0]); else if (c === '2') blend(img, x + dx, y + dy, [255, 255, 255]); } });
}

// The whole capture answer, from the grabbed pixels of a region (src: its physical box; the pixels may be finer, as
// on a Retina screen) and the capture arguments the computer tool sends (lib/computer/index.js).
export function processCapture(raw, args = {}, { src, cursor = null } = {}) {
  const srcW = Math.max(1, src.width); const srcH = Math.max(1, src.height);
  const upscale = args.upscale === true; const want = Number(args.scale) || 1;
  let scale = upscale && want > 1 ? Math.min(8, want) : 1;
  if (!(upscale && want > 1) && want > 0 && want < scale) scale = want;
  const maxW = Number(args.maxWidth) || 0; const maxH = Number(args.maxHeight) || 0;
  if (maxW > 0) scale = Math.min(scale, maxW / srcW);
  if (maxH > 0) scale = Math.min(scale, maxH / srcH);
  if (scale > 1 && !upscale) scale = 1;
  if (!(scale > 0)) scale = 1;
  let outW = Math.max(1, Math.round(srcW * scale)); let outH = Math.max(1, Math.round(srcH * scale));
  if (maxW > 0 && outW > maxW) outW = maxW; if (maxH > 0 && outH > maxH) outH = maxH;
  const sx = outW / srcW; const sy = outH / srcH;
  // the pointer first (on the clean picture, at the grabbed resolution), then the thumb, then the drawings
  const base = { width: raw.width, height: raw.height, rgba: Buffer.from(raw.rgba) };
  if (args.cursor !== false && cursor) drawCursor(base, Math.round((cursor.x - src.x) * (raw.width / srcW)), Math.round((cursor.y - src.y) * (raw.height / srcH)));
  const res = {};
  const t = args.thumb && Number(args.thumb.width) > 0 && Number(args.thumb.height) > 0 ? args.thumb : null;
  if (t) { res.thumb = grayThumb(base, Number(t.width), Number(t.height)).toString('base64'); res.thumbWidth = Number(t.width); res.thumbHeight = Number(t.height); }
  let out = resize(base, outW, outH);
  if (out === base) out = { ...base, rgba: Buffer.from(base.rgba) };
  if (Number(args.grid) > 0) drawGrid(out, Number(args.grid));
  if (Array.isArray(args.marks) && args.marks.length) drawMarks(out, args.marks, src.x, src.y, sx, sy);
  if (args.ruler && typeof args.ruler === 'object') { out = addRulers(out, args.ruler); res.ruler = { left: RULER_LEFT, top: RULER_TOP }; }
  // (a JPEG is asked for only with the small grey copy, which is what is used: the picture comes as PNG)
  res.data = encodePng(out).toString('base64');
  res.format = 'png';
  res.width = out.width; res.height = out.height;
  res.source = { x: src.x, y: src.y, width: srcW, height: srcH };
  res.scale = sx;
  res.cursor = cursor ? { x: cursor.x, y: cursor.y } : { x: 0, y: 0 };
  return res;
}
