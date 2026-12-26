// The work with pictures and web pages written in Rust (rust/pixels.rs and rust/pages.rs, built into public/fast.wasm; the
// same file on every system). Every function here gives exactly what its JavaScript twin gives (image.js, colors.js and
// pick.js in lib/vision/, passages.js), or null when it can't: no WebAssembly, no file, a picture too large. Then the twin
// does the work, only slower.
// COMEDY_FAST=0 turns this off.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'fast.wasm');
const MOST = 40e6; // pixels, at 4 bytes each and a copy or two
const KEEP = 48e6; // bytes: its memory only grows, so after a big picture the next job starts with a new one
let built = null; let shared = null; let failed = false;
const off = () => failed || process.env.COMEDY_FAST === '0';

function start() {
  if (off()) return null;
  try {
    built ||= new WebAssembly.Module(fs.readFileSync(FILE));
    return new WebAssembly.Instance(built, { js: { now: () => performance.now() } }).exports;
  } catch { failed = true; return null; }
}
// One job. If it fails there (out of memory), the answer is null and the next job starts with a new one.
function job(pixels, run) {
  if (off() || !(pixels > 0 && pixels <= MOST)) return null;
  const x = shared || start(); shared = null; if (!x) return null;
  try { x.reset(); const out = run(x); if (x.memory.buffer.byteLength <= KEEP) shared = x; return out; } catch { return null; }
}
const bytesOf = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
function put(x, a) {
  const at = x.take(a.byteLength); if (!at) throw new RangeError('no memory left');
  new Uint8Array(x.memory.buffer, at, a.byteLength).set(bytesOf(a)); return at;
}
const numbers = (x, at, n) => new Uint32Array(x.memory.buffer, at, n);
const said = (x) => numbers(x, x.out(), 4);
const packed = ([r, g, b]) => (r | (g << 8) | (b << 16)) >>> 0;
const rgbOf = (key) => [(key >> 16) & 255, (key >> 8) & 255, key & 255]; // 0xRRGGBB

// PNG lines (each with its filter byte) with 8 bits a sample, not interlaced -> RGBA. type: PNG's colour type; see: the
// one grey or colour that is see-through, or null.
export function pngPixels(raw, w, h, type, { plte = null, trns = null, see = null } = {}) {
  const row = w * { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]; if (!(raw.length >= (row + 1) * h)) return null;
  for (let y = 0; y < h; y++) if (raw[y * (row + 1)] > 4) return null; // (no such filter: each reader has its own answer to that)
  return job(w * h, (x) => {
    const p = plte?.length ? put(x, plte) : 0; const t = trns?.length ? put(x, trns) : 0;
    const at = x.png(put(x, raw), raw.length, w, h, type, p, plte?.length || 0, t, trns?.length || 0, see?.[0] ?? 65536, see?.[1] ?? 0, see?.[2] ?? 0);
    return new Uint8ClampedArray(x.memory.buffer.slice(at, at + w * h * 4));
  });
}

// Another size. fitX, fitY: for each place of the answer [the first place it is made from, their weights], or null when that
// direction keeps its size. ch: 1 (grey) or 4 (RGBA). -> Float32Array, or with `bytes` a Uint8ClampedArray.
export function resized(src, w, h, ch, dw, dh, fitX, fitY, bytes = false) {
  const floats = src instanceof Float32Array; if ((ch !== 1 && ch !== 4) || (!floats && src.BYTES_PER_ELEMENT !== 1) || src.length < w * h * ch || !(fitX || fitY)) return null;
  return job(Math.max(w * h, dw * dh, dw * h), (x) => {
    const fit = (list) => {
      if (!list) return [0, 0];
      const n = list.length; let wide = 0; for (const [, ws] of list) wide = Math.max(wide, ws.length);
      const all = new Uint32Array(n * (2 + wide)); const weights = new Float32Array(all.buffer, n * 8);
      list.forEach(([from, ws], i) => { all[i] = from; all[n + i] = ws.length; weights.set(ws, i * wide); });
      return [put(x, all), wide];
    };
    const at = x.resize(put(x, src), floats ? 1 : 0, w, h, ch === 4 ? 1 : 0, dw, dh, ...fit(fitX), ...fit(fitY), bytes ? 1 : 0); const n = dw * dh * ch;
    return bytes ? new Uint8ClampedArray(x.memory.buffer.slice(at, at + n)) : new Float32Array(x.memory.buffer.slice(at, at + n * 4));
  });
}

// colorCounts -> { unique, total, top: [[0xRRGGBB, how often]] }
export function countColors(data, limit) {
  return job(data.length / 4, (x) => {
    const at = x.counts(put(x, data), data.length / 4, limit); const [n, unique, total] = said(x); const list = numbers(x, at, n * 2);
    return { unique, total, top: Array.from({ length: n }, (_, i) => [list[i * 2], list[i * 2 + 1]]) };
  });
}
// medianCut -> [[sum of red, of green, of blue, how many]] in the order the boxes were cut
export function cutColors(data, step, n) {
  return job(data.length / 4, (x) => {
    const at = x.median_cut(put(x, data), data.length / 4, step, n); const [many] = said(x); const list = new Float64Array(x.memory.buffer, at, many * 4);
    return Array.from({ length: many }, (_, i) => Array.from(list.subarray(i * 4, i * 4 + 4)));
  });
}

// The paragraphs of a web page that hold the words looked for (lib/passages.js). html: UTF-8 bytes; terms: [[bytes, weight]].
export function pagePassages(html, terms, limit) {
  return job(html.length / 4, (x) => {
    const words = new Uint8Array(terms.reduce((n, [w]) => n + w.length, 0)); let n = 0; for (const [w] of terms) { words.set(w, n); n += w.length; }
    const about = put(x, Uint32Array.from(terms.flatMap(([w, weight]) => [w.length, weight])));
    const at = x.passages(put(x, html), html.length, put(x, words), about, terms.length, limit); const [size, score] = said(x);
    return { bytes: new Uint8Array(x.memory.buffer.slice(at, at + size)), score };
  });
}

// The loops of cleanPaletteOf, with a memory of their own, as each step builds on the one before. null when it can't.
export function paletteLoops({ w, h, data }) {
  if (!(w * h > 0 && w * h <= MOST) || w > 65535 || h > 65535) return null;
  const x = start(); if (!x) return null;
  try {
    const px = put(x, data); let flat = 0;
    return {
      // -> the areas of 12 pixels or more, which pixels are flat, how many of both
      areas(T, band) {
        const at = x.areas(px, w, h, T, band); const [n, total, nFlat, f] = said(x); flat = f; const size = 96; // (bytes of one Area)
        const comps = Array.from({ length: n }, (_, i) => {
          const a = numbers(x, at + i * size, 11); const s = new Float64Array(x.memory.buffer, at + i * size + 48, 6);
          return { n: a[0], border: a[1], x0: a[2], y0: a[3], x1: a[4], y1: a[5], ends: { l: a[6], r: a[7], t: a[8], b: a[9] }, rgb: rgbOf(a[10]), sum: [s[0], s[1], s[2]], sq: [s[3], s[4], s[5]] };
        });
        return { comps, total, nFlat, flat: new Uint8Array(x.memory.buffer.slice(flat, flat + w * h)) };
      },
      // -> how many pixels were looked at, how many are details, and those in groups of alike ones
      details(step, top, Tn, Tb) {
        const at = x.details(px, flat, w, h, step, put(x, Uint32Array.from(top, packed)), top.length, Tn, Tb); const [n, checked, all] = said(x);
        const groups = Array.from({ length: n }, (_, i) => {
          const [, many, list] = numbers(x, at + i * 12, 3);
          return { n: many, first: (max) => Array.from(numbers(x, list, Math.min(max, many))), far: (rgb, keep) => { const c = x.farthest(px, w * h, list, many, packed(rgb), keep); return [c & 255, (c >> 8) & 255, (c >> 16) & 255]; } };
        });
        return { checked, all, groups };
      },
    };
  } catch { return null; }
}
