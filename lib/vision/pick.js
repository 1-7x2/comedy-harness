// Hidden plugin: the colour picker, server half (the browser half is public/plugins/colorpick.js; asked for on
// 2026-12-09 so no model eyeballs a colour again). Exact colours read from the pixels, HEX and RGB first and every
// other format on request (colors.js allColorFormats), for every model and every picture.
//
// Compression. A JPEG (or WebP, HEIC, AVIF, or a PNG saved from one) does three things to colours, measured on a
// test picture saved at quality 70 and 35 (see the 2026-12-09 session note):
//   - inside a flat area every pixel is the same, but the whole area moves by a few steps (2 at quality 70, 3 at 35):
//     the file keeps each 8×8 block's average only to a step size its quantisation table sets;
//   - near edges one colour turns into many (ringing, up to ±18 at quality 35);
//   - thin details (text, lines, icons) lose their tint: JPEG keeps colour at half size and rounds it, so a 1 px
//     #0F172A navy letter on white came out #16161E; most of the lost tint is gone for good (even a whole 16×16
//     block's sum kept only 55-70% of it at quality 70, and less at 35: below the file's own rounding), so the
//     lightness is given as measured and the report says the real colour may be a little more colourful.
// So a point is never read as one pixel:
//   1. a "magic wand" grows from the point over pixels close to it in colour (never across an edge, at most 16 px
//      away), steered by the 3×3 median so one odd pixel cannot steer it; the colour is the area's median;
//   2. the same colour elsewhere (the cleaned palette below, from far more pixels) is the better estimate;
//   3. a known design colour (Tailwind, CSS names, pure white and black) is taken when it is within the distance this
//      file's own quantisation table lets a flat colour move (read from the JPEG), and only then;
//   4. on a thin detail the point is moved onto the stroke itself (the colour farthest from what is around it,
//      within 2 px), so a point on the anti-aliased edge of a letter still reads the letter;
//   5. what the point sits on is said: one exact colour, noise, a gradient, a thin detail or an edge (a blend).
// The cleaned palette counts only flat pixels (all 8 neighbours alike), so anti-aliased edges and ringing add no
// colours that were never drawn; gradients are told apart; thin details are found apart from blends of flat colours.
// From those come the roles a page or a video in the same colours needs: background, surfaces, accents, text.
import { openImages, crop, nearestResize } from './image.js';
import { paletteLoops } from '../fast.js';
import { hexOf, redmean, colorName, cssName, contrastRatio, allColorFormats, paletteOf, designMatch } from './colors.js';
import { readText } from './ocr.js';
import { canReadText, NO_READER } from './unix.js';
import { parseRegion } from '../../public/imageregion.js';

const R = Math.round;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const pct = (x) => `${x >= 0.995 ? 100 : x >= 0.01 ? R(x * 100) : x > 0 ? '<1' : 0}%`;
const HEX = (rgb) => hexOf(...rgb).toUpperCase();
const chromaOf = (p) => (Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2])) / 255;
const lumaOf = (p) => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
const maxDiff = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
export const LOSSY_FORMATS = new Set(['jpeg', 'webp', 'heic', 'heif', 'avif']);

function medianRgb(px) {
  if (!px.length) return [0, 0, 0];
  return [0, 1, 2].map((c) => { const v = px.map((p) => p[c]).sort((a, b) => a - b); return v[v.length >> 1]; });
}

// Points from the model's words: "x,y; x,y", [[x,y]], [{x,y}] or "(10, 20), (30, 40)". (see.js uses it too.)
export function parsePoints(points) {
  if (!points) return [];
  const list = Array.isArray(points) ? points.map((p) => (Array.isArray(p) ? p : p && typeof p === 'object' ? [p.x, p.y] : p == null ? null : String(p).match(/-?\d+(?:\.\d+)?/g))) : String(points).split(/[;|]|\)\s*,?\s*\(/).map((p) => p.match(/-?\d+(?:\.\d+)?/g));
  return list.filter((p) => p && p.length >= 2).map((p) => [Number(p[0]), Number(p[1])]).filter((p) => p.every(Number.isFinite)).slice(0, 24);
}

// ------------------------------------------------------------------ how compressed a picture is
// Small noise between neighbours, 0..1: lossless screenshots and drawings have neighbours that are the same or clearly
// different; a JPEG near its edges (or a photo) has many that differ by a few steps.
export function noiseOf(img) {
  const { w, h, data: d } = img; let small = 0; let same = 0;
  const sy = Math.max(1, Math.floor(h / 500)); const sx = Math.max(1, Math.floor(w / 500));
  for (let y = 0; y < h; y += sy) for (let x = 0; x < w - 1; x += sx) {
    const i = (y * w + x) * 4; const j = i + 4;
    if (d[i + 3] < 128 || d[j + 3] < 128) continue;
    const dd = Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2]));
    if (dd === 0) same++; else if (dd <= 8) small++;
  }
  return small / ((small + same) || 1);
}
// A JPEG's own step sizes for a block's average (the first value of its quantisation tables, luma and colour), from
// its DQT segments. -> { y, c } in 0..255 steps, or null.
export function jpegSteps(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  const q = {}; let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const m = buf[i + 1];
    if (m === 0xFF) { i++; continue; }
    if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    if (m === 0xDA || m === 0xD9) break;
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) break;
    if (m === 0xDB) {
      let j = i + 4; const end = Math.min(buf.length, i + 2 + len);
      while (j + 1 < end) {
        const pq = buf[j] >> 4; const tq = buf[j] & 15;
        if (pq && j + 2 >= end) break;
        q[tq] = pq ? buf.readUInt16BE(j + 1) : buf[j + 1];
        j += 1 + 64 * (pq ? 2 : 1);
      }
    }
    i += 2 + len;
  }
  return q[0] == null ? null : { y: q[0] / 8, c: (q[1] ?? q[0]) / 8 };
}
// How far a flat colour can move on its way through the file, per channel: half a step of light plus the colour
// steps turned into RGB (R = Y + 1.402 Cr, B = Y + 1.772 Cb), plus rounding. Lossy formats without a readable table: 3.
export function moveLimit(format, steps) {
  if (!LOSSY_FORMATS.has(String(format || '').toLowerCase())) return 0;
  return steps ? Math.max(1, Math.ceil(0.5 * steps.y + 0.886 * steps.c + 0.6)) : 3;
}
// Whether a picture is "noisy": a lossy format, or lossless but full of small noise (a PNG saved from a JPEG).
export const isNoisy = (img, format) => LOSSY_FORMATS.has(String(format || '').toLowerCase()) || noiseOf(img) > 0.3;

const windowPx = (img, cx, cy, rad) => {
  const out = [];
  for (let y = Math.max(0, cy - rad); y <= Math.min(img.h - 1, cy + rad); y++) for (let x = Math.max(0, cx - rad); x <= Math.min(img.w - 1, cx + rad); x++) {
    const i = (y * img.w + x) * 4; if (img.data[i + 3] >= 128) out.push([img.data[i], img.data[i + 1], img.data[i + 2]]);
  }
  return out;
};

// ------------------------------------------------------------------ one point
// img: { w, h, data } RGBA; x, y in img pixels. palette: cleanPaletteOf(...).groups (optional, for "the same colour
// elsewhere"); move: moveLimit(...) (0 for a lossless picture).
// -> { exact, alpha, best, clean, area, shades, dev, kind, sides, core, same, design, along }
export function pickAt(img, x, y, { noisy = false, palette = null, move = 0 } = {}) {
  const { w, h, data: d } = img;
  const ix = clamp(Math.floor(x), 0, w - 1); const iy = clamp(Math.floor(y), 0, h - 1);
  const at = (xx, yy) => (yy * w + xx) * 4;
  const i0 = at(ix, iy); const exact = [d[i0], d[i0 + 1], d[i0 + 2]]; const alpha = d[i0 + 3];
  const near = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const xx = ix + dx; const yy = iy + dy;
    if (xx >= 0 && yy >= 0 && xx < w && yy < h) { const i = at(xx, yy); near.push([d[i], d[i + 1], d[i + 2]]); }
  }
  let ref = medianRgb(near);
  if (redmean(exact, ref) > (noisy ? 30 : 12)) ref = exact; // a 1-2 px line or dot: the point is the thing itself
  const T = noisy ? 18 : 6; const RAD = 16; const side = RAD * 2 + 1;
  const wand = (c) => {
    const seen = new Uint8Array(side * side); const px = []; const off = [];
    const stack = [[ix, iy]]; seen[RAD * side + RAD] = 1;
    while (stack.length) {
      const [cx, cy] = stack.pop(); const i = at(cx, cy);
      px.push([d[i], d[i + 1], d[i + 2]]); off.push([cx - ix, cy - iy]);
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || Math.abs(nx - ix) > RAD || Math.abs(ny - iy) > RAD) continue;
        const s = (ny - iy + RAD) * side + (nx - ix + RAD); if (seen[s]) continue; seen[s] = 1;
        const j = at(nx, ny);
        if (Math.abs(d[j + 3] - alpha) > 40) continue;
        if (redmean([d[j], d[j + 1], d[j + 2]], c) <= T) stack.push([nx, ny]);
      }
    }
    return { px, off };
  };
  let reg = wand(ref); let clean = medianRgb(reg.px);
  if (reg.px.length >= 5) { const again = wand(clean); if (again.px.length >= reg.px.length * 0.8) { reg = again; clean = medianRgb(reg.px); } }
  const n = reg.px.length;
  const shades = new Set(reg.px.map((p) => (p[0] << 16) | (p[1] << 8) | p[2])).size;
  const devs = reg.px.map((p) => maxDiff(p, clean)).sort((a, b) => a - b);
  const dev = devs[Math.floor((devs.length - 1) * 0.9)] || 0;
  // The colours around the point (9×9), for an edge or a thin detail.
  const win = windowPx(img, ix, iy, 4);
  const groups = [];
  for (const p of win) { const g = groups.find((q) => redmean(q.seed, p) <= T); if (g) g.px.push(p); else groups.push({ seed: p, px: [p] }); }
  const sides = groups.map((g) => ({ rgb: medianRgb(g.px), share: g.px.length / (win.length || 1) })).sort((a, b) => b.share - a.share).filter((s) => s.share >= 0.08).slice(0, 3);
  let kind; let core = null; let along = null; let on = null; let blendHere = false;
  if (n < 40 && sides.length >= 2) {
    // A thin detail (a 1-2 px stroke, a letter, an icon) or an edge between two areas. The detail is the colour
    // farthest from what is most around it, within 2 px; it is thin when it fills little of the 9×9.
    const bgSide = sides[0];
    const far = windowPx(img, ix, iy, 2).map((p) => [redmean(p, bgSide.rgb), p]).sort((a, b) => b[0] - a[0])[0];
    const coreSet = far && far[0] > 40 ? win.filter((p) => redmean(p, far[1]) <= 30) : [];
    if (coreSet.length && coreSet.length / win.length < 0.3) {
      kind = 'detail'; on = bgSide.rgb;
      core = medianRgb(coreSet);
      blendHere = redmean(exact, core) > 30;
    } else if (n < 6) kind = 'edge';
  } else if (n < 6) kind = 'edge';
  // The point's own pixel far from the area it was grown into: it sits on that area's edge (a corner, a blend).
  if (!kind && redmean(exact, clean) > (noisy ? 26 : 12) && sides.length >= 2) kind = 'edge';
  if (!kind) {
    // A soft gradient: one half of the area a different colour from the other.
    const half = (fn) => { const a = []; const b = []; reg.off.forEach((o, k) => { const v = fn(o); if (v < 0) a.push(reg.px[k]); else if (v > 0) b.push(reg.px[k]); }); return [a, b]; };
    const [l, r] = half((o) => o[0]); const [t, bt] = half((o) => o[1]);
    const dl = l.length >= 8 && r.length >= 8 ? maxDiff(medianRgb(r), medianRgb(l)) : 0;
    const dt = t.length >= 8 && bt.length >= 8 ? maxDiff(medianRgb(bt), medianRgb(t)) : 0;
    if (Math.max(dl, dt) >= (noisy ? 6 : 3)) {
      kind = 'gradient';
      along = dl >= dt ? { from: medianRgb(l), to: medianRgb(r), dir: 'left to right' } : { from: medianRgb(t), to: medianRgb(bt), dir: 'top to bottom' };
    } else kind = shades <= 1 ? 'exact' : 'noise';
  }
  // The flat colour of the picture a colour is (its own measured value when there is none): far more pixels went into
  // it, and it carries the design colour it was snapped to.
  const flatOf = (c, tol) => {
    if (!palette?.length) return null;
    let bi = -1; let bd = Infinity;
    palette.forEach((g, j) => { const dd = maxDiff(g.measured || g.rgb, c); if (dd < bd) { bd = dd; bi = j; } });
    return bi >= 0 && bd <= tol && palette[bi].share >= 0.002 ? palette[bi] : null;
  };
  if (kind === 'edge') {
    // An edge pixel is a blend: the answer is the side it belongs to most, and both sides are given.
    const own = sides.filter((s) => s.share >= 0.15).sort((a, b) => redmean(a.rgb, exact) - redmean(b.rgb, exact))[0];
    if (own) clean = own.rgb;
  }
  if (on) on = flatOf(on, noisy ? 8 : 1)?.rgb || on;
  const measured = (kind === 'detail' ? core : clean).slice();
  let best = measured.slice();
  const like = kind === 'detail' && noisy ? (palette || []).filter((g) => g.share >= 0.002 && redmean(g.rgb, best) <= 35 && Math.abs(lumaOf(g.rgb) - lumaOf(best)) <= 14).sort((a, b) => redmean(a.rgb, best) - redmean(b.rgb, best))[0] || null : null;
  const same = kind === 'detail' ? null : flatOf(measured, noisy ? 4 : 1);
  // A design colour: exactly (lossless), or within the distance this file lets a flat colour move.
  let design = null;
  if (same) { if (noisy && kind !== 'gradient') best = same.rgb.slice(); if (same.design) design = { ...same.design, d: maxDiff(same.design.rgb, measured) }; }
  if (!design && kind !== 'gradient') design = designMatch(measured, kind === 'detail' || kind === 'edge' ? 0 : move);
  if (design && kind !== 'gradient') best = design.rgb.slice();
  return { exact, alpha, best, measured, clean, area: n, shades, dev, kind, sides, core, on, blendHere, like, same, design, along };
}

// ------------------------------------------------------------------ a whole picture: its cleaned colours and roles
const fitNearest = (img, max) => {
  const big = Math.max(img.w, img.h); if (big <= max) return { img, k: 1 };
  const k = big / max; const dw = Math.max(1, R(img.w / k)); const dh = Math.max(1, R(img.h / k));
  return { img: nearestResize(img, dw, dh), k: img.w / dw };
};
// The loops over every pixel that cleanPaletteOf needs. paletteLoops (lib/fast.js) has the same in Rust, with the same
// answers (scripts/checks/fast.test.mjs compares them): whoever changes one changes the other.
export function plainLoops({ w, h, data: d }) {
  let flat = null; const keyRgb = (key) => [(key >> 16) & 255, (key >> 8) & 255, key & 255];
  const colourOf = (c) => {
    let bestK = 0; let bestN = -1; for (const [key, n] of c.keys) if (n > bestN) { bestN = n; bestK = key; }
    if (bestN / c.n >= 0.3) return keyRgb(bestK);
    const ch = [[], [], []]; for (const [key, n] of c.keys) { const p = keyRgb(key); for (let t = 0; t < 3; t++) ch[t].push([p[t], n]); }
    return ch.map((list) => { list.sort((a, b) => a[0] - b[0]); let acc = 0; for (const [v, n] of list) { acc += n; if (acc * 2 >= c.n) return v; } return list.at(-1)[0]; });
  };
  return {
    // Flat pixels: all 8 neighbours alike. Edges, anti-aliasing and ringing are never flat. And each painted area on its
    // own: flat pixels joined to flat neighbours alike to them. Inside one area JPEG leaves every pixel the same (it moves
    // the whole area), so its most used colour is the area's colour, measured over all its pixels; two areas a few steps
    // apart (a page and a card on it) stay two colours.
    areas(T, band) {
      flat = new Uint8Array(w * h); let total = 0; let nFlat = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4; if (d[i + 3] < 128) continue; total++;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
        let ok = true;
        for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue; const j = ((y + dy) * w + x + dx) * 4;
          if (d[j + 3] < 128 || Math.abs(d[i] - d[j]) > T || Math.abs(d[i + 1] - d[j + 1]) > T || Math.abs(d[i + 2] - d[j + 2]) > T) { ok = false; break; }
        }
        if (ok) { flat[y * w + x] = 1; nFlat++; }
      }
      const lab = new Int32Array(w * h).fill(-1); const comps = [];
      for (let s = 0; s < w * h; s++) {
        if (!flat[s] || lab[s] >= 0) continue;
        const c = { n: 0, keys: new Map(), border: 0, x0: w, y0: h, x1: 0, y1: 0, sum: [0, 0, 0], sq: [0, 0, 0], ends: { l: s, r: s, t: s, b: s }, get rgb() { return colourOf(this); } };
        const stack = [s]; lab[s] = comps.length;
        while (stack.length) {
          const q = stack.pop(); const x = q % w; const y = (q - x) / w; const i = q * 4;
          const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
          c.n++; c.keys.set(key, (c.keys.get(key) || 0) + 1);
          for (let t = 0; t < 3; t++) { c.sum[t] += d[i + t]; c.sq[t] += d[i + t] * d[i + t]; }
          if (x < band || y < band || x >= w - band || y >= h - band) c.border++;
          if (x < c.x0) { c.x0 = x; c.ends.l = q; } if (x > c.x1) { c.x1 = x; c.ends.r = q; } if (y < c.y0) { c.y0 = y; c.ends.t = q; } if (y > c.y1) { c.y1 = y; c.ends.b = q; }
          for (const nq of [x + 1 < w ? q + 1 : -1, x > 0 ? q - 1 : -1, q + w < w * h ? q + w : -1, q - w]) { if (nq < 0 || !flat[nq] || lab[nq] >= 0) continue; lab[nq] = comps.length; stack.push(nq); } // (alike: that is what flat means)
        }
        comps.push(c);
      }
      return { comps, total, nFlat, flat };
    },
    // Thin details (text, icons, lines): pixels that are neither flat, nor near a flat colour (ringing stays within ~20
    // of its area at quality 35), nor a blend of two flat colours. top: those colours. In up to 12 groups of alike ones.
    details(step, top, Tn, Tb) {
      const cand = []; let checked = 0; const seeds = [];
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
        const q = y * w + x; const i = q * 4; if (d[i + 3] < 128) continue; checked++;
        if (flat[q]) continue;
        const p = [d[i], d[i + 1], d[i + 2], q];
        if (top.some((t) => maxDiff(p, t) <= Tn)) continue;
        let blend = false;
        for (let a = 0; a < top.length && !blend; a++) for (let b = a + 1; b < top.length; b++) {
          const A = top[a]; const B = top[b]; const ab = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; const L2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]; if (!L2) continue;
          // between 4% and 96% of the way from one to the other, and no more than Tb beside it (whole numbers: nothing is rounded)
          const v = [p[0] - A[0], p[1] - A[1], p[2] - A[2]]; const dot = v[0] * ab[0] + v[1] * ab[1] + v[2] * ab[2];
          if (dot * 25 <= L2 || dot * 25 >= L2 * 24) continue;
          if ((v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) * L2 - dot * dot <= Tb * Tb * L2) { blend = true; break; }
        }
        if (!blend) cand.push(p);
      }
      for (const p of cand) { const s = seeds.find((t) => redmean(t[0], p) <= 40); if (s) s.push(p); else if (seeds.length < 12) seeds.push([p]); }
      return { checked, all: cand.length, groups: seeds.map((s) => ({ n: s.length, first: (max) => s.slice(0, max).map((p) => p[3]), far: (rgb, keep) => medianRgb(s.map((p) => [redmean(p, rgb), p]).sort((a, b) => b[0] - a[0]).slice(0, keep).map((z) => z[1])) })) };
    },
  };
}
// source: the picture (or the region) at the size it was opened. Boxes are in source pixels.
// -> { groups: [{ rgb, share, border, box, design }], gradients: [{ from, to, dir, box, share }], details: [{ rgb, share, design }], flat, total }
export function cleanPaletteOf(source, opts = {}) {
  const small = fitNearest(source, 1200); const fast = paletteLoops(small.img);
  if (fast) try { return cleaned(small, fast, opts); } catch { /* it ran out of memory: the plain loops need less */ }
  return cleaned(small, plainLoops(small.img), opts);
}
function cleaned({ img, k }, loops, { noisy = false, count = 10, move = 0 }) {
  const { w, h, data: d } = img;
  const T = noisy ? 6 : 2;
  const px = (i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];
  const band = Math.max(2, R(Math.min(w, h) * 0.03));
  const { comps, total, nFlat, flat } = loops.areas(T, band);
  const nBand = w * h - Math.max(0, w - 2 * band) * Math.max(0, h - 2 * band);
  const boxOf = (c) => ({ x: R(c.x0 * k), y: R(c.y0 * k), w: R((c.x1 - c.x0 + 1) * k), h: R((c.y1 - c.y0 + 1) * k) });
  // A gradient is one area whose colour changes steadily across it: kept apart, with the colours at its two ends.
  const gradients = []; const groups = [];
  const minArea = Math.max(12, total * 0.00002);
  for (const c of comps.sort((a, b) => b.n - a.n)) {
    if (c.n < minArea) continue;
    const sd = Math.max(...[0, 1, 2].map((t) => Math.sqrt(Math.max(0, c.sq[t] / c.n - (c.sum[t] / c.n) ** 2))));
    if (c.n >= 200 && sd > (noisy ? 6 : 4)) {
      const across = c.x1 - c.x0 >= c.y1 - c.y0;
      const end = (q) => medianRgb(windowPx(img, q % w, Math.floor(q / w), 1));
      gradients.push({ from: end(across ? c.ends.l : c.ends.t), to: end(across ? c.ends.r : c.ends.b), dir: across ? 'left to right' : 'top to bottom', box: boxOf(c), share: c.n / (total || 1) });
      continue;
    }
    const { rgb } = c;
    // The same colour in another place joins it: within 1 step when both areas are big (their colours are measured
    // over many pixels), within a few when one is small.
    const big = c.n >= 400;
    const g = groups.find((q) => maxDiff(q.rgb, rgb) <= (big && q.big ? 1 : noisy ? 4 : 2));
    if (g) { g.n += c.n; g.border += c.border; g.x0 = Math.min(g.x0, c.x0); g.y0 = Math.min(g.y0, c.y0); g.x1 = Math.max(g.x1, c.x1); g.y1 = Math.max(g.y1, c.y1); }
    else groups.push({ rgb, n: c.n, big, border: c.border, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 });
  }
  const all = groups.map((g) => ({ rgb: g.rgb, n: g.n, share: g.n / (total || 1), border: g.border / (nBand || 1), box: boxOf(g) }))
    .sort((a, b) => b.n - a.n).filter((g, i) => i < 2 || g.share >= 0.001);
  const kept = all.slice(0, Math.max(2, count + 6));
  const top = [...kept.slice(0, 12).map((g) => g.rgb), ...gradients.flatMap((g) => [g.from, g.to])]; const Tb = noisy ? 28 : 6; const Tn = noisy ? 22 : 3;
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 250000)));
  const { checked, all: nThin, groups: thin } = loops.details(step, top, Tn, Tb);
  const details = [];
  if (nThin >= Math.max(20, checked * 0.0008)) {
    for (const s of thin.sort((a, b) => b.n - a.n).slice(0, 8)) {
      if (details.length >= 4) break;
      if (s.n < Math.max(12, nThin * 0.05)) continue;
      // What the detail sits on: the flat colour most common around its pixels.
      const votes = new Map();
      for (const q of s.first(400)) {
        const x = q % w; const y = (q - x) / w;
        for (const [dx, dy] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
          const xx = x + dx; const yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h || !flat[yy * w + xx]) continue;
          const v = px(yy * w + xx); let bi = -1; let bd = Infinity; kept.forEach((g, j) => { const dd = maxDiff(g.rgb, v); if (dd < bd) { bd = dd; bi = j; } });
          if (bi >= 0 && bd <= Tn) votes.set(bi, (votes.get(bi) || 0) + 1);
        }
      }
      const onIdx = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      const bg = kept[onIdx ?? 0]?.rgb || [255, 255, 255];
      // the stroke's middle: the 40% farthest from what it sits on (the rest is the edge fading into it)
      const rgb = s.far(bg, Math.max(1, Math.ceil(s.n * 0.4)));
      if (top.some((t) => redmean(t, rgb) < 25) || details.some((t) => redmean(t.rgb, rgb) < 18)) continue; // a variant of a flat colour
      details.push({ rgb, share: s.n / (checked || 1), on: bg });
    }
  }
  // (a tiny area in a heavily compressed picture is more likely an artefact than a design colour)
  const snap = (x) => { if (x.share < 0.003 && move > 2) return; const m = designMatch(x.rgb, move); if (m) { if (m.d) x.measured = x.rgb; x.rgb = m.rgb.slice(); x.design = m; } };
  const groupsOut = kept.slice(0, count); groupsOut.forEach(snap);
  // A gradient's ends are measured a pixel or two inside it (the edge pixels are not flat), so they may be 2 steps off.
  for (const gr of gradients) for (const end of ['from', 'to']) { const m = designMatch(gr[end], move + 2); if (m) { gr[end] = m.rgb.slice(); gr[`${end}Design`] = m; } }
  details.forEach((x) => { const m = designMatch(x.rgb, 0); if (m) x.design = m; });
  return { groups: groupsOut, gradients: gradients.filter((gr) => gr.share >= 0.003), details, flat: nFlat / (total || 1), total };
}

// What is drawn on a colour: pixels far from it with that colour on both sides (within 7 px), in its box.
function drawnOn(img, g) {
  const { w, h, data: d } = img; const b = g.box; const out = [];
  const ref = g.measured || g.rgb;
  const step = Math.max(1, Math.floor(Math.sqrt((b.w * b.h) / 60000)));
  const isIt = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return false; const i = (y * w + x) * 4; return maxDiff([d[i], d[i + 1], d[i + 2]], ref) <= 12; };
  const reach = (x, y, dx, dy) => { for (let t = 2; t <= 7; t++) if (isIt(x + dx * t, y + dy * t)) return true; return false; };
  for (let y = b.y; y < Math.min(h, b.y + b.h); y += step) for (let x = b.x; x < Math.min(w, b.x + b.w); x += step) {
    const i = (y * w + x) * 4; const p = [d[i], d[i + 1], d[i + 2]];
    if (redmean(p, ref) < 60) continue;
    if ((reach(x, y, -1, 0) && reach(x, y, 1, 0)) || (reach(x, y, 0, -1) && reach(x, y, 0, 1))) out.push(p);
  }
  if (out.length < 8) return null;
  // the 15% farthest from the colour under it: the middle of the strokes, where the least of that colour bled in
  const far = out.map((p) => [redmean(p, ref), p]).sort((a, b2) => b2[0] - a[0]).slice(0, Math.max(1, Math.ceil(out.length * 0.15))).map((z) => z[1]);
  return medianRgb(far);
}

// Which colour does what: background (most of the edges), surfaces (other big calm areas), accents (the colourful ones
// that are used, most striking first), text (a detail colour that reads on the background), and what is drawn on the
// main accent (its text), or the best of white and black when nothing is.
export function rolesOf(pal, img, { noisy = false } = {}) {
  const g = pal.groups; if (!g.length) return {};
  const bg = g.slice().sort((a, b) => (b.border * 0.6 + b.share * 0.4) - (a.border * 0.6 + a.share * 0.4))[0];
  const surfaces = g.filter((x) => x !== bg && x.share >= 0.01 && chromaOf(x.rgb) < 0.22 && maxDiff(x.rgb, bg.rgb) > 2).slice(0, 2);
  const accents = [...g.filter((x) => x !== bg), ...pal.details].filter((x) => chromaOf(x.rgb) >= 0.25 && x.share >= 0.002)
    .sort((a, b) => chromaOf(b.rgb) * Math.sqrt(b.share) - chromaOf(a.rgb) * Math.sqrt(a.share)).slice(0, 3);
  const reads = (x, on) => contrastRatio(x.rgb, on.rgb);
  const textPool = [...pal.details, ...g.filter((x) => x !== bg && x.share < 0.25)].filter((x) => !accents.includes(x) && reads(x, bg) >= 3);
  const text = textPool.sort((a, b) => (pal.details.includes(b) - pal.details.includes(a)) || b.share - a.share)[0]
    || [...g, ...pal.details].filter((x) => x !== bg).sort((a, b) => reads(b, bg) - reads(a, bg))[0] || null;
  let onAccent = null;
  if (accents[0]) {
    let seen = accents[0].box && img ? drawnOn(img, accents[0]) : null;
    const sumDiff = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    const flatSeen = seen && g.filter((x) => x.share >= 0.002 && maxDiff(x.measured || x.rgb, seen) <= (noisy ? 14 : 2)).sort((a, b) => sumDiff(a.measured || a.rgb, seen) - sumDiff(b.measured || b.rgb, seen))[0];
    const drawn = seen;
    if (flatSeen) seen = flatSeen.rgb.slice();
    onAccent = seen ? { rgb: seen, share: 1, design: flatSeen?.design || designMatch(seen, 0), ...(flatSeen && maxDiff(drawn, seen) ? { measured: drawn } : {}) } : { rgb: reads(accents[0], { rgb: [255, 255, 255] }) >= reads(accents[0], { rgb: [0, 0, 0] }) ? [255, 255, 255] : [0, 0, 0], share: 0 };
  }
  return { background: bg, surfaces, accents, text, onAccent };
}

// ------------------------------------------------------------------ the words a model reads
const where = (b, W, H) => {
  if (!b) return '';
  if (b.w >= W * 0.9 && b.h >= H * 0.9) return 'all over';
  return `around x ${b.x}–${b.x + b.w}, y ${b.y}–${b.y + b.h}`;
};
const colorBit = (rgb) => `${HEX(rgb)} rgb(${rgb.join(', ')})`;
const designBit = (c, lossy) => (c.design ? (c.design.d === 0 && !c.measured ? `, = ${c.design.name}` : `, = ${c.design.name} (measured ${HEX(c.measured || c.rgb)}; ${lossy ? 'compression moved it' : 'within a step'})`) : '');
function formatsBlock(rgb, alpha = 255, pad = '  ') { return allColorFormats(rgb, alpha).map(([n, v]) => `${pad}${n}: ${v}`).join('\n'); }

function pointText(p, { x, y, formats, noisyWord, move }) {
  const lines = [];
  const name = `${colorName(p.best)}${!p.design && cssName(p.best) && !colorName(p.best).replace(/[ -]/g, '').includes(cssName(p.best)) ? `, near CSS ${cssName(p.best)}` : ''}`;
  lines.push(`Point (${x}, ${y}): ${colorBit(p.best)}, ${name}${p.alpha < 255 ? `, alpha ${p.alpha} of 255` : ''}`);
  const exactNote = HEX(p.exact) !== HEX(p.best) ? `; the single pixel is ${HEX(p.exact)}` : '';
  if (p.kind === 'exact') lines.push(`  - one exact colour over the ${p.area} px flat area around the point${move ? '' : ' (no compression noise)'}`);
  else if (p.kind === 'noise') lines.push(`  - cleaned: the middle of the ${p.area} px flat area around the point, which ${noisyWord || 'noise scattered'} into ${p.shades} shades within ±${p.dev}${exactNote}`);
  else if (p.kind === 'gradient') lines.push(`  - a soft gradient here, ${HEX(p.along.from)} to ${HEX(p.along.to)} from ${p.along.dir}; the colour at the point is ${HEX(p.best)}`);
  else if (p.kind === 'detail') lines.push(`  - a thin detail (a line, a letter or an icon) on ${HEX(p.on)}: this is the colour of its stroke${p.blendHere ? ` (the point itself is on its anti-aliased edge, ${HEX(p.exact)})` : ''}${noisyWord ? '; thin details in a lossy picture keep their lightness but lose some tint, so the real colour may be a little more colourful' : ''}${p.like ? `; probably the same colour as the flat ${HEX(p.like.rgb)} used elsewhere in the picture` : ''}`);
  else { const other = p.sides.filter((s) => redmean(s.rgb, p.clean) > 12)[0]; lines.push(`  - on an edge: the pixel itself (${HEX(p.exact)}) is a blend; it belongs to the ${HEX(p.measured)} side${other ? `, the other side is ${HEX(other.rgb)} ${colorName(other.rgb)}` : ''}`); }
  if (p.design) lines.push(p.design.d === 0 ? `  - exactly ${p.design.name}` : `  - ${p.design.name} before compression, almost certainly: measured ${HEX(p.measured)}, and this file moves a flat colour by up to ${move} per channel`);
  if (p.same) lines.push(`  - the same colour covers ${pct(p.same.share)} of the picture`);
  if (formats === 'all') lines.push(formatsBlock(p.best, p.alpha, '    '));
  else lines.push(`  - ${contrastRatio(p.best, [255, 255, 255]) >= contrastRatio(p.best, [0, 0, 0]) ? 'white' : 'black'} text reads best on it`);
  return lines.join('\n');
}

// One line for a point in built-in vision's report (see.js): the colour, what it sits on, and how it was cleaned.
export function pointLine(p, { x, y, noisy = false }) {
  const f = allColorFormats(p.best, p.alpha); const hsl = f.find(([n]) => n === 'HSL')[1];
  const bits = [`Point (${x}, ${y}): ${HEX(p.best)} ${colorName(p.best)} (rgb(${p.best.join(', ')}), ${hsl}${p.alpha < 255 ? `, alpha ${p.alpha}` : ''})${p.design ? ` = ${p.design.name}` : ''}`];
  if (p.kind === 'exact') bits.push(`one exact colour over its ${p.area} px flat area`);
  else if (p.kind === 'noise') bits.push(`cleaned over its ${p.area} px flat area (${noisy ? 'compression' : 'noise'} scattered it into ${p.shades} shades; the single pixel is ${HEX(p.exact)})`);
  else if (p.kind === 'gradient') bits.push(`a soft gradient, ${HEX(p.along.from)} to ${HEX(p.along.to)} from ${p.along.dir}`);
  else if (p.kind === 'detail') bits.push(`a thin detail (a line or a letter) on ${HEX(p.on)}${noisy ? ', its tint may be a little stronger than measured (compression)' : ''}`);
  else bits.push(`on an edge (the pixel itself, ${HEX(p.exact)}, is a blend)`);
  if (p.design && p.design.d) bits.push(`measured ${HEX(p.measured)}, moved by compression`);
  bits.push(`${contrastRatio(p.best, [255, 255, 255]) >= contrastRatio(p.best, [0, 0, 0]) ? 'white' : 'black'} text would be readable on it`);
  return bits.join('; ');
}

function themeText(pal, roles, { W, H, formats, photo, img, lossy, place }) {
  const out = [];
  if (photo) {
    const list = paletteOf(img, { count: 8, method: 'dominant' });
    const big = list.filter((c) => c.share >= 0.02);
    const vibrant = big.slice().sort((a, b) => chromaOf(b.rgb) - chromaOf(a.rgb))[0];
    const dark = big.slice().sort((a, b) => lumaOf(a.rgb) - lumaOf(b.rgb))[0];
    const light = big.slice().sort((a, b) => lumaOf(b.rgb) - lumaOf(a.rgb))[0];
    out.push('A photo or smooth artwork (few flat areas), so these are the main colours of its areas (averages), not drawn UI colours:');
    out.push(...list.map((c) => `- ${colorBit(c.rgb)}, ${c.name}, ${pct(c.share)}`));
    const named = [['dominant', list[0]], ['vibrant', vibrant], ['darkest', dark], ['lightest', light]].filter(([, c]) => c);
    out.push(`Roles: ${named.map(([n, c]) => `${n} ${HEX(c.rgb)}`).join(', ')}.`);
    out.push(`CSS variables: :root { ${named.map(([n, c]) => `--color-${n}: ${HEX(c.rgb)};`).join(' ')} }`);
    if (formats === 'all') for (const [n, c] of named) out.push(`${n} ${HEX(c.rgb)}:\n${formatsBlock(c.rgb)}`);
    return out;
  }
  const rows = [];
  const add = (role, c, extra = '') => { if (c) rows.push([role, c, extra]); };
  const bg = roles.background;
  add('background', bg, bg ? `${pct(bg.share)} of the picture${bg.border >= 0.5 ? ', most of the edges' : ''}` : '');
  for (const s of roles.surfaces || []) add('surface', s, `${pct(s.share)}, ${where(place(s.box), W, H)}`);
  (roles.accents || []).forEach((a, i) => add(i ? `accent ${i + 1}` : 'accent', a, `${a.box ? `${pct(a.share)}, ${where(place(a.box), W, H)}` : 'in thin details'}`));
  add('text', roles.text, roles.text && bg ? `contrast ${contrastRatio(roles.text.rgb, bg.rgb).toFixed(1)}:1 on the background${lossy && pal.details.includes(roles.text) ? '; thin text in a lossy picture keeps its lightness but loses some tint, so its real colour may be a little more colourful' : ''}` : '');
  add('text on accent', roles.onAccent, roles.onAccent && roles.accents?.[0] ? `contrast ${contrastRatio(roles.onAccent.rgb, roles.accents[0].rgb).toFixed(1)}:1${roles.onAccent.share ? ', drawn on the accent in the picture' : ' (nothing is drawn on it in the picture; the best of white and black)'}` : '');
  out.push('Roles (for making something in the same colours):');
  out.push(...rows.map(([role, c, extra]) => `- ${role}: ${colorBit(c.rgb)}, ${colorName(c.rgb)}${designBit(c, lossy)}${extra ? `, ${extra}` : ''}`));
  out.push(`Every flat colour, most used first: ${pal.groups.map((g) => `${HEX(g.rgb)} ${pct(g.share)}`).join(' · ')}.`);
  for (const gr of pal.gradients) out.push(`Gradient: ${HEX(gr.from)}${gr.fromDesign ? ` (= ${gr.fromDesign.name})` : ''} to ${HEX(gr.to)}${gr.toDesign ? ` (= ${gr.toDesign.name})` : ''}, ${gr.dir}, ${where(place(gr.box), W, H)} (${pct(gr.share)}).`);
  if (pal.details.length) out.push(`Thin details (text, icons, lines): ${pal.details.map((x) => `${HEX(x.rgb)} ${colorName(x.rgb)}${x.design ? ` (= ${x.design.name})` : ''}`).join(' · ')}.`);
  const css = [['background', bg], ['surface', roles.surfaces?.[0]], ['surface-2', roles.surfaces?.[1]], ['accent', roles.accents?.[0]], ['accent-2', roles.accents?.[1]], ['accent-3', roles.accents?.[2]], ['text', roles.text], ['on-accent', roles.onAccent]].filter(([, c]) => c);
  out.push(`CSS variables: :root { ${css.map(([n, c]) => `--${n}: ${HEX(c.rgb)};`).join(' ')} }`);
  if (pal.gradients[0]) out.push(`CSS gradient: linear-gradient(${pal.gradients[0].dir === 'left to right' ? 'to right' : 'to bottom'}, ${HEX(pal.gradients[0].from)}, ${HEX(pal.gradients[0].to)})`);
  if (formats === 'all') for (const [role, c] of rows) out.push(`${role} ${HEX(c.rgb)}:\n${formatsBlock(c.rgb)}`);
  return out;
}

function matchLines(lines, query) {
  const q = String(query || '').trim().toLowerCase(); if (!q || !lines?.length) return [];
  const direct = lines.filter((l) => l.x != null && l.text.toLowerCase().includes(q)); if (direct.length) return direct;
  const toks = q.split(/\s+/).filter((t) => t.length >= 2);
  return toks.length ? lines.filter((l) => l.x != null && toks.every((t) => l.text.toLowerCase().includes(t))) : [];
}

// ------------------------------------------------------------------ the whole job
// items: [{ name, path } | { name, data }]; opts: { points, region, findText, formats ('main' | 'all'), texts (each text
// and the colour under it, for the hidden note), signal }
// -> { text, results: [{ name, ok, error, card }] }
export async function pickColors(items, { points, region, findText = '', formats = 'main', texts = false, signal } = {}) {
  const list = items.slice(0, 4);
  if (!list.length) throw new Error('No image to pick colours from.');
  const opened = await openImages(list, { maxDim: 8000, keepBuf: true });
  const want = String(formats || 'main').toLowerCase() === 'all' ? 'all' : 'main';
  const pts = parsePoints(points);
  const results = []; const blocks = [];
  for (const [n, o] of opened.entries()) {
    const name = list[n].name || `image ${n + 1}`;
    if (!o.ok) { results.push({ name, ok: false, error: o.error || 'could not be opened' }); blocks.push(`Picture "${name}": could not be opened (${o.error || 'unknown format'}).`); continue; }
    const W = o.origW || o.img.w; const H = o.origH || o.img.h; const toImg = W / o.img.w;
    const lossy = LOSSY_FORMATS.has(o.format); const noisy = isNoisy(o.img, o.format); const fmt = (o.format || '').toUpperCase();
    const move = moveLimit(o.format, o.format === 'jpeg' ? jpegSteps(o.buf) : null);
    delete o.buf;
    const noisyWord = noisy ? (lossy ? `${fmt} compression scattered` : 'noise scattered') : '';
    const zone = region ? parseRegion(region, W, H) : null;
    const view = zone ? crop(o.img, zone.x / toImg, zone.y / toImg, zone.w / toImg, zone.h / toImg) : o.img;
    const ox = zone?.x || 0; const oy = zone?.y || 0; const kv = (zone?.w || W) / view.w;
    const place = (b) => (b ? { x: R(ox + b.x * kv), y: R(oy + b.y * kv), w: R(b.w * kv), h: R(b.h * kv) } : b);
    const pal = cleanPaletteOf(view, { noisy, count: 10, move });
    const out = [];
    const how = noisy ? `${lossy ? `lossy ${fmt}` : 'small noise between pixels'}, so every colour is cleaned: the middle of its flat area, not one pixel${move ? `, and a design colour is used when it is within the ${move} steps this file moves a flat colour` : ''}` : 'lossless, so the colours are exact';
    out.push(`Picture "${name}" (${W} × ${H} px${fmt ? `, ${fmt}` : ''}${zone ? `; colours of x ${zone.x}–${zone.x + zone.w}, y ${zone.y}–${zone.y + zone.h}` : ''}; ${how}${toImg > 1.001 ? `; read at ${o.img.w} × ${o.img.h}, positions in the original's pixels` : ''}):`);
    const card = { name, w: W, h: H, picks: [], roles: [], colors: pal.groups.slice(0, 8).map((g) => ({ hex: HEX(g.rgb), share: g.share })) };
    // points
    for (const [x, y] of pts) {
      if (x < 0 || y < 0 || x >= W || y >= H) { out.push(`Point (${R(x)}, ${R(y)}): outside the picture (it is ${W} × ${H}).`); continue; }
      const p = pickAt(o.img, x / toImg, y / toImg, { noisy, palette: pal.groups, move });
      out.push(pointText(p, { x: R(x), y: R(y), formats: want, noisyWord, move }));
      card.picks.push({ x: R(x), y: R(y), hex: HEX(p.best) });
    }
    // A text's colour and the colour of what it sits on: a point just left of the text, inside its box's padding, for
    // the second; the pixels in its box farthest from that, for the first (moved onto a flat colour of the picture
    // when that close: compression tints thin white text with the colour around it).
    const textColours = (l) => {
      const onP = pickAt(o.img, Math.max(0, l.x / toImg - Math.max(3, (l.h / toImg) * 0.4)), (l.y + l.h / 2) / toImg, { noisy, palette: pal.groups, move });
      const box = { x0: Math.max(0, Math.floor(l.x / toImg)), x1: Math.min(o.img.w, Math.ceil((l.x + l.w) / toImg)), y0: Math.max(0, Math.floor(l.y / toImg)), y1: Math.min(o.img.h, Math.ceil((l.y + l.h) / toImg)) };
      const ink = [];
      for (let yy = box.y0; yy < box.y1; yy++) for (let xx = box.x0; xx < box.x1; xx++) { const i = (yy * o.img.w + xx) * 4; ink.push([o.img.data[i], o.img.data[i + 1], o.img.data[i + 2]]); }
      const far = ink.map((p) => [redmean(p, onP.best), p]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(1, Math.floor(ink.length * 0.12))).map((z) => z[1]);
      let fg = medianRgb(far);
      const sum = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      const flatFg = pal.groups.filter((g) => g.share >= 0.002 && maxDiff(g.measured || g.rgb, fg) <= (noisy ? 12 : 1)).sort((a, b) => sum(a.measured || a.rgb, fg) - sum(b.measured || b.rgb, fg))[0];
      if (flatFg) fg = flatFg.rgb.slice();
      return { fg, fgDesign: flatFg?.design || designMatch(fg, 0), on: onP };
    };
    const textLine = (l, { fg, fgDesign, on }) => `"${l.text}" at x ${R(l.x)}–${R(l.x + l.w)}, y ${R(l.y)}–${R(l.y + l.h)}: text ${colorBit(fg)} ${colorName(fg)}${fgDesign ? ` (= ${fgDesign.name})` : ''} on ${colorBit(on.best)} ${colorName(on.best)}${on.design ? ` (= ${on.design.name})` : ''}, contrast ${contrastRatio(fg, on.best).toFixed(1)}:1`;
    let lines = null; // the text it read (the system's text recognition), read once
    const readLines = async () => {
      if (lines) return lines;
      lines = [];
      if (await canReadText()) { try { const t = await readText([{ name, img: o.img, scaleToOrig: toImg }], { signal }); lines = (t[0]?.lines || []).filter((l) => l.x != null && l.text); } catch { /* no text then */ } }
      return lines;
    };
    if (findText) {
      if (!(await canReadText())) out.push(`Text "${findText}": ${NO_READER} Or give points instead (x,y in pixels).`);
      else {
        const all = await readLines();
        const hits = matchLines(all, findText).slice(0, 3);
        if (!hits.length) out.push(`Text "${findText}": not found.${all.length ? ` Text it read: ${all.slice(0, 12).map((l) => `"${l.text}"`).join(', ')}.` : ''}`);
        for (const l of hits) {
          const c = textColours(l);
          out.push(`Text ${textLine(l, c)}${noisy ? '; thin text in a lossy picture keeps its lightness but loses some of its tint, so its real colour may be a little more colourful' : ''}`);
          if (want === 'all') { out.push(`  text ${HEX(c.fg)}:\n${formatsBlock(c.fg, 255, '    ')}`); out.push(`  under it ${HEX(c.on.best)}:\n${formatsBlock(c.on.best, 255, '    ')}`); }
          card.picks.push({ x: R(l.x), y: R(l.y), hex: HEX(c.fg) }, { x: R(l.x), y: R(l.y), hex: HEX(c.on.best) });
        }
      }
    }
    // the whole picture (or region): roles and every clean colour, unless only points or text were asked for
    if (!pts.length && !findText) {
      const photo = pal.flat < 0.3;
      const roles = photo ? {} : rolesOf(pal, view, { noisy });
      out.push(...themeText(pal, roles, { W, H, formats: want, photo, img: view, lossy, place }));
      if (!photo) card.roles = [['background', roles.background], ['surface', roles.surfaces?.[0]], ...(roles.accents || []).map((a, i) => [i ? `accent ${i + 1}` : 'accent', a]), ['text', roles.text], ['text on accent', roles.onAccent]].filter(([, c]) => c).map(([role, c]) => ({ role, hex: HEX(c.rgb) }));
      // Each text with the colour it sits on, so "the Save button" is found by its words: a small model could not
      // tie "accent at x 71–241, y 367–403" to the word Save by itself (seen live with qwen2.5:3b).
      if (texts) {
        const all = (await readLines()).slice(0, 24);
        if (all.length) out.push('Texts and what they sit on (the colour under a text is the colour of its button, bar or card):', ...all.map((l) => `- ${textLine(l, textColours(l))}`));
      }
    }
    results.push({ name, ok: true, card });
    blocks.push(out.join('\n'));
  }
  const head = `Colours picked by Comedy Harness's colour picker, measured from the pixels (use these values as they are; never adjust them by eye). Positions are in the picture's own pixels, x from the left, y from the top.${want === 'all' ? '' : ' Ask with formats "all" for HSL, HSV, HWB, CMYK, OKLCH, Lab, code formats (SwiftUI, Flutter, Unity…) and contrast.'}`;
  return { text: `${head}\n\n${blocks.join('\n\n')}`, results };
}
