// Built-in vision, part 4: looking at a picture — both as sole eyes for models that cannot see, and as a silent
// pixel-exact second source ("companion" mode) for models that already have native vision.
// Everything is measured from the pixels and written as text with positions in the picture's own pixels (x from left,
// y from top):
//   picture details, DPI/PNG metadata, EXIF (camera/date/aperture/shutter/ISO/focal, GPS presence only), light &
//   exposure/depth-of-field, background scan, main subject, refined palette, structural layout dividers, areas & shapes
//   with exact inner text margins/centering, reconstructed tables, OCR text with boxes + exact fg/bg hex & WCAG
//   contrast, 3×3 photo spatial zones, multi-image visual + text diff, find-text auto-zoom, a colour picture (one
//   letter per spot: R red, B blue, D black…), an ASCII picture and outlines with pixel rulers, exact colours at points
//   (the colour picker's, lib/vision/pick.js: cleaned of compression noise), and region zoom.
// It cannot tell what an object, person or animal is; the blind-model report says so, so a model does not guess.
import crypto from 'node:crypto';
import { openImages, resizeImage, nearestResize, crop, toGray, sobel, gaussianBlur, luma, boxBlurArray } from './image.js';
import { paletteOf, medianCut, medianCutPixels, refinePalette, colorCounts, colorName, cssName, colorKind, hexOf, rgbToLab, redmean, backgroundOf, moodTags, contrastRatio, colorLetter, LETTER_WORDS } from './colors.js';
import { parsePoints, pickAt, pointLine, isNoisy, cleanPaletteOf, jpegSteps, moveLimit } from './pick.js';
import { readText } from './ocr.js';
import { canReadText } from './unix.js';
import { parseRegion, clipBox } from '../../public/imageregion.js';

const pct = (x) => `${Math.max(x > 0 ? 1 : 0, Math.round(x * 100))}%`;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const R = Math.round;

// ------------------------------------------------------------------ small helpers
const fit = (img, max) => { const big = Math.max(img.w, img.h); return big <= max ? img : resizeImage(img, img.w * max / big, img.h * max / big); };
function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }
// EveryInk's niceRatio
function ratioOf(w, h) {
  if (!w || !h) return '0:0';
  const g = gcd(w, h); const known = [[1, 1], [4, 3], [3, 4], [3, 2], [2, 3], [16, 9], [9, 16], [16, 10], [21, 9], [5, 4], [4, 5], [2, 1], [1, 2], [3, 1]];
  const r = w / h; const near = known.find(([a, b]) => Math.abs(a / b - r) / r < 0.012);
  const exact = `${w / g}:${h / g}`; return near ? `${near[0]}:${near[1]}` : (w / g <= 50 ? exact : `${r.toFixed(2)}:1`);
}
// Where a box sits, in words ("top left", "centre", "bottom right").
function whereWords(cx, cy, W, H) {
  const col = cx < W / 3 ? 'left' : cx > W * 2 / 3 ? 'right' : '';
  const row = cy < H / 3 ? 'top' : cy > H * 2 / 3 ? 'bottom' : '';
  return row && col ? `${row} ${col}` : row || col || 'centre';
}
const span = (a, b) => `${R(a)}–${R(b)}`;
const boxText = (b) => `x ${span(b.x, b.x + b.w)}, y ${span(b.y, b.y + b.h)}`;
function wcagLabel(ratio) {
  if (ratio >= 7) return `${ratio.toFixed(1)}:1 AAA`;
  if (ratio >= 4.5) return `${ratio.toFixed(1)}:1 AA`;
  if (ratio >= 3) return `${ratio.toFixed(1)}:1 AA-large`;
  return `${ratio.toFixed(1)}:1, hard to read`;
}

// ------------------------------------------------------------------ EXIF (EveryInk's EXIF viewer + camera exposure details)
export function exifOf(buf) {
  try {
    if (!buf || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let p = 2;
    while (p + 2 <= buf.length) {
      if (buf[p] !== 0xff) { p++; continue; }
      const marker = buf[p + 1];
      if (marker === 0xff) { p++; continue; }
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { p += 2; continue; }
      if (marker === 0xda || marker === 0xd9 || p + 4 > buf.length) break;
      const len = buf.readUInt16BE(p + 2);
      if (len < 2) break;
      if (marker === 0xe1 && p + 10 <= buf.length && buf.toString('latin1', p + 4, p + 10) === 'Exif\u0000\u0000') {
        const t = p + 10; const order = buf.toString('latin1', t, t + 2);
        if (order !== 'II' && order !== 'MM') return null;
        const le = order === 'II';
        const inRange = (o, n) => o >= 0 && t + o + n <= buf.length;
        if (!inRange(0, 8)) return null;
        const u16 = (o) => (le ? buf.readUInt16LE(t + o) : buf.readUInt16BE(t + o));
        const u32 = (o) => (le ? buf.readUInt32LE(t + o) : buf.readUInt32BE(t + o));
        const rat = (o) => { if (!inRange(o, 8)) return null; const num = u32(o); const den = u32(o + 4); return den ? [num, den] : null; };
        const out = {};
        const ifd = (off, want) => {
          if (!inRange(off, 2)) return;
          const n = u16(off);
          for (let i = 0; i < n; i++) {
            const e = off + 2 + i * 12;
            if (!inRange(e, 12)) break;
            const tag = u16(e); const type = u16(e + 2); const cnt = u32(e + 4);
            if (!Object.hasOwn(want, tag)) continue;
            if (type === 2) { const at = cnt > 4 ? u32(e + 8) : e + 8; if (inRange(at, cnt)) out[want[tag]] = buf.toString('latin1', t + at, t + at + cnt).replace(/\u0000+$/, '').trim(); }
            else if (type === 3) out[want[tag]] = u16(e + 8);
            else if (type === 4) out[want[tag]] = u32(e + 8);
            else if (type === 5) { const rv = rat(u32(e + 8)); if (rv) out[want[tag]] = rv; }
          }
        };
        const ifd0 = u32(4);
        ifd(ifd0, { 0x010f: 'make', 0x0110: 'model', 0x0132: 'date', 0x0112: 'orientation', 0x8769: 'exifIfd', 0x8825: 'gps', 0x0131: 'software' });
        if (typeof out.exifIfd === 'number') ifd(out.exifIfd, { 0x9003: 'taken', 0x829a: 'exposure', 0x829d: 'fNumber', 0x8827: 'iso', 0x920a: 'focalLength' });
        delete out.exifIfd;
        if (Array.isArray(out.exposure)) {
          const [n, d] = out.exposure;
          out.exposure = n === 0 ? '0 s' : n < d ? `1/${Math.round(d / n)} s` : `${+(n / d).toFixed(2)} s`;
        }
        if (Array.isArray(out.fNumber)) out.fNumber = `f/${+(out.fNumber[0] / out.fNumber[1]).toFixed(1)}`;
        if (Array.isArray(out.focalLength)) out.focalLength = `${+(out.focalLength[0] / out.focalLength[1]).toFixed(1)}mm`;
        return Object.keys(out).length ? out : null;
      }
      p += 2 + len;
    }
  } catch { /* a broken EXIF block is just left out */ }
  return null;
}

// ------------------------------------------------------------------ measurements
function lightOf(A) {
  const d = A.data; const L = []; let sat = 0; let n = 0; let transparent = 0; let clipHi = 0; let clipLo = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) { transparent++; continue; }
    const r = d[i]; const g = d[i + 1]; const b = d[i + 2];
    const mx = Math.max(r, g, b); const mn = Math.min(r, g, b);
    if (mx >= 252) clipHi++;
    if (mx <= 6) clipLo++;
    L.push(luma(r, g, b)); sat += mx ? (mx - mn) / mx : 0; n++;
  }
  if (!n) return { empty: true, transparent: 1 };
  const mean = L.reduce((a, v) => a + v, 0) / n; const std = Math.sqrt(L.reduce((a, v) => a + (v - mean) ** 2, 0) / n);
  const sorted = Float32Array.from(L).sort();
  return {
    mean: mean / 255, std: std / 255, dark: sorted[Math.floor(n * 0.02)] / 255, bright: sorted[Math.floor(n * 0.98)] / 255,
    sat: sat / n, transparent: transparent / (n + transparent), clipHi: clipHi / n, clipLo: clipLo / n,
  };
}
// Variance of the Laplacian: how crisp the picture is.
function sharpnessOf(G, box = null) {
  const { w, h, g } = G;
  const x0 = Math.max(1, box ? box.x : 1); const y0 = Math.max(1, box ? box.y : 1);
  const x1 = Math.min(w - 1, box ? box.x + box.w : w - 1); const y1 = Math.min(h - 1, box ? box.y + box.h : h - 1);
  let s = 0; let s2 = 0; let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * w + x; const v = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; s += v; s2 += v * v; n++;
  }
  return n ? s2 / n - (s / n) ** 2 : 0;
}
// How flat the picture is: the share of it covered by its 16 most used colours (5 bits a channel, on a copy made
// without averaging). Measured: screenshots, logos and icons 0.93 to 1.00; photos and gradient wallpapers 0.23 to 0.51.
function flatnessOf(N) {
  const d = N.data; const m = new Map(); let n = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3); m.set(k, (m.get(k) || 0) + 1); n++; }
  return n ? [...m.values()].sort((a, b) => b - a).slice(0, 16).reduce((a, v) => a + v, 0) / n : 1;
}

// ---- the main subject (EveryInk's classic detector without the colour-model refinement)
function norm01(a, lo = 2, hi = 98, mask) {
  const vals = mask ? a.filter((_, i) => mask[i]) : Float32Array.from(a); vals.sort();
  if (!vals.length) return new Float32Array(a.length);
  const l = vals[Math.floor((vals.length - 1) * lo / 100)]; const h = vals[Math.floor((vals.length - 1) * hi / 100)];
  if (h - l < 1e-6) return new Float32Array(a.length);
  return a.map((v) => clamp((v - l) / (h - l), 0, 1));
}
function kmeans(pts, k, iters = 10) {
  if (!pts.length) return [[0, 0, 0]];
  k = Math.max(1, Math.min(k, pts.length));
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const c = [pts[Math.floor(rnd() * pts.length)].slice()];
  while (c.length < k) { // k-means++
    const dist = pts.map((p) => Math.min(...c.map((q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2)));
    const tot = dist.reduce((a, v) => a + v, 0); let r = rnd() * tot; let i = 0;
    if (tot <= 0) { c.push(pts[Math.floor(rnd() * pts.length)].slice()); continue; }
    while (i < dist.length - 1 && r > dist[i]) { r -= dist[i]; i++; }
    c.push(pts[i].slice());
  }
  for (let it = 0; it < iters; it++) {
    const sum = c.map(() => [0, 0, 0, 0]);
    for (const p of pts) { let bi = 0; let bd = Infinity; c.forEach((q, j) => { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < bd) { bd = d; bi = j; } }); const s = sum[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
    sum.forEach((s, j) => { if (s[3]) c[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  return c;
}
function labels4(mask, w, h) { // connected pieces of a mask (4-neighbour)
  const lab = new Int32Array(w * h); const sizes = [0]; let next = 0; const stack = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab[i]) continue;
    next++; let size = 0; lab[i] = next; stack.push(i);
    while (stack.length) {
      const p = stack.pop(); size++; const x = p % w; const y = (p - x) / w;
      if (x > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = next; stack.push(p - 1); }
      if (x < w - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = next; stack.push(p + 1); }
      if (y > 0 && mask[p - w] && !lab[p - w]) { lab[p - w] = next; stack.push(p - w); }
      if (y < h - 1 && mask[p + w] && !lab[p + w]) { lab[p + w] = next; stack.push(p + w); }
    }
    sizes.push(size);
  }
  return { lab, sizes };
}
function erode(m, w, h) { const o = new Uint8Array(m.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; o[i] = m[i] && (x === 0 || m[i - 1]) && (x === w - 1 || m[i + 1]) && (y === 0 || m[i - w]) && (y === h - 1 || m[i + w]) ? 1 : 0; } return o; }
function dilate(m, w, h) { const o = new Uint8Array(m.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; o[i] = m[i] || (x > 0 && m[i - 1]) || (x < w - 1 && m[i + 1]) || (y > 0 && m[i - w]) || (y < h - 1 && m[i + w]) ? 1 : 0; } return o; }
function fillHoles(m, w, h) { // background reachable from the edges stays background, the rest is filled
  const outside = new Uint8Array(m.length); const stack = [];
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = y * w + x; if (!m[i] && !outside[i]) { outside[i] = 1; stack.push(i); } }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = y * w + x; if (!m[i] && !outside[i]) { outside[i] = 1; stack.push(i); } }
  while (stack.length) { const p = stack.pop(); const x = p % w; const y = (p - x) / w; for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && !m[q] && !outside[q]) { outside[q] = 1; stack.push(q); } }
  return Uint8Array.from(m, (v, i) => (v || !outside[i] ? 1 : 0));
}
export function subjectOf(S) {
  const { w, h, data: d } = S; const n = w * h;
  const lab = new Array(n); const opaque = new Uint8Array(n);
  for (let i = 0; i < n; i++) { lab[i] = rgbToLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); opaque[i] = d[i * 4 + 3] >= 26 ? 1 : 0; }
  const bw = Math.max(2, Math.floor(Math.min(w, h) * 0.035));
  const border = (i) => { const x = i % w; const y = (i - x) / w; return x < bw || y < bw || x >= w - bw || y >= h - bw; };
  let bgPx = []; for (let i = 0; i < n; i++) if (border(i) && opaque[i]) bgPx.push(lab[i]);
  if (bgPx.length < 10) bgPx = lab.filter((_, i) => opaque[i]);
  if (!bgPx.length) return { ok: false, reason: 'The picture is see-through everywhere.' };
  const centers = kmeans(bgPx.filter((_, i) => i % Math.max(1, Math.floor(bgPx.length / 3000)) === 0), 6);
  const dBg = Float32Array.from(lab, (p) => Math.sqrt(Math.min(...centers.map((c) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2))));
  const sColor = norm01(dBg, 5, 97);
  // "pops out": distance of the slightly blurred colour from the mean colour
  const chans = [0, 1, 2].map((k) => gaussianBlur({ w, h, g: Float32Array.from(lab, (p) => p[k]) }, 1.2).g);
  const mean = [0, 1, 2].map((k) => { let s = 0; let c = 0; for (let i = 0; i < n; i++) if (opaque[i]) { s += lab[i][k]; c++; } return c ? s / c : 0; });
  const sFt = norm01(Float32Array.from({ length: n }, (_, i) => Math.hypot(chans[0][i] - mean[0], chans[1][i] - mean[1], chans[2][i] - mean[2])));
  const gl = { w, h, g: Float32Array.from(lab, (p) => p[0]) };
  const { mag } = sobel(gl);
  const sEdge = norm01(gaussianBlur({ w, h, g: mag }, Math.max(2, Math.min(w, h) / 60)).g);
  const local = boxBlurArray(gl.g, w, h, Math.max(5, Math.floor(Math.min(w, h) / 8)));
  const sHigh = norm01(gl.g.map((v, i) => Math.max(0, v - local[i])));
  const cx = (w - 1) / 2; const cy = (h - 1) / 2;
  let sal = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i % w; const y = (i - x) / w;
    const prior = Math.exp(-(((x - cx) / (0.42 * w)) ** 2 + ((y - cy) / (0.42 * h)) ** 2) / 2);
    sal[i] = opaque[i] ? (0.52 * sColor[i] + 0.2 * sFt[i] + 0.18 * sEdge[i] + 0.1 * sHigh[i]) * (0.3 + 0.7 * prior) : 0;
  }
  sal = norm01(gaussianBlur({ w, h, g: sal }, 1).g, 1, 99);
  const vals = sal.filter((_, i) => opaque[i]).sort();
  let thr = clamp(vals[Math.floor((vals.length - 1) * 0.55)] ?? 0.5, 0.25, 0.7);
  // Otsu over 64 bins
  const hist = new Float64Array(64); for (const v of vals) hist[Math.min(63, Math.floor(v * 64))]++;
  let omega = 0; let mu = 0; let muT = 0; for (let b = 0; b < 64; b++) muT += (hist[b] / vals.length) * ((b + 0.5) / 64);
  let bestB = 0; let best = -1;
  for (let b = 0; b < 64; b++) { const p = hist[b] / vals.length; omega += p; mu += p * ((b + 0.5) / 64); const between = (muT * omega - mu) ** 2 / Math.max(omega * (1 - omega), 1e-9); if (between > best) { best = between; bestB = b; } }
  thr = 0.5 * thr + 0.5 * clamp(bestB / 64, 0.2, 0.75);
  let fg = Uint8Array.from(sal, (v, i) => (v > thr && opaque[i] ? 1 : 0));
  fg = dilate(erode(fg, w, h), w, h); // opening
  const { lab: L, sizes } = labels4(fg, w, h);
  const biggest = Math.max(0, ...sizes.slice(1));
  fg = Uint8Array.from(L, (k) => (k && sizes[k] >= biggest * 0.15 ? 1 : 0));
  fg = fillHoles(fg, w, h);
  const area = fg.reduce((a, v) => a + v, 0); const opaqueN = opaque.reduce((a, v) => a + v, 0) || 1;
  if (area < 0.004 * n || area / opaqueN < 0.01) return { ok: false, reason: 'no clear main object' };
  if (area / opaqueN > 0.97) return { ok: false, reason: 'the whole picture looks like one object' };
  let x0 = w; let y0 = h; let x1 = 0; let y1 = 0; const inside = [];
  for (let i = 0; i < n; i++) if (fg[i]) { const x = i % w; const y = (i - x) / w; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; inside.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]); }
  let sIn = 0; let sOut = 0; let nOut = 0; for (let i = 0; i < n; i++) { if (fg[i]) sIn += sal[i]; else if (opaque[i]) { sOut += sal[i]; nOut++; } }
  const sep = sIn / area - (nOut ? sOut / nOut : 0);
  const flat = new Uint8ClampedArray(inside.length * 4); inside.forEach((p, i) => { flat[i * 4] = p[0]; flat[i * 4 + 1] = p[1]; flat[i * 4 + 2] = p[2]; flat[i * 4 + 3] = 255; });
  const subjColors = paletteOf({ w: inside.length, h: 1, data: flat }, { count: 3 });
  return { ok: true, share: area / opaqueN, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, colors: subjColors, clarity: sep > 0.45 ? 'clear' : sep > 0.28 ? 'fairly clear' : 'unsure', mask: fg };
}

// ---- areas and shapes: flat regions of one colour, with their boxes + corner/border geometry (for UIs, logos, drawings)
function regionsOf(Q, palette) {
  if (!palette?.length) return [];
  const { w, h, data: d } = Q; const n = w * h; const idx = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const p = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]; let bi = 0; let bd = Infinity; palette.forEach((c, j) => { const dd = redmean(p, c.rgb); if (dd < bd) { bd = dd; bi = j; } }); idx[i] = d[i * 4 + 3] < 128 ? 255 : bi; }
  const seen = new Uint8Array(n); const out = []; const stack = [];
  for (let i = 0; i < n; i++) {
    if (seen[i] || idx[i] === 255) continue;
    const c = idx[i]; let size = 0; let x0 = w; let y0 = h; let x1 = 0; let y1 = 0; let edge = false;
    const pts = [];
    seen[i] = 1; stack.push(i);
    while (stack.length) {
      const p = stack.pop(); size++; const x = p % w; const y = (p - x) / w;
      pts.push(p);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && !seen[q] && idx[q] === c) { seen[q] = 1; stack.push(q); }
    }
    const bw = x1 - x0 + 1; const bh = y1 - y0 + 1;
    if (size < n * 0.004) continue;
    // Measure how much of the bounding box's 4 corners and perimeter belong to this region (distinguishes hollow frames & pills).
    let perimHit = 0; const perimTot = 2 * (bw + bh) - 4;
    let corners = 0;
    const inSet = new Set(pts);
    for (const [cx, cy] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) if (inSet.has(cy * w + cx)) corners++;
    if (bw >= 5 && bh >= 5 && perimTot > 0) {
      for (let x = x0; x <= x1; x++) { if (inSet.has(y0 * w + x)) perimHit++; if (inSet.has(y1 * w + x)) perimHit++; }
      for (let y = y0 + 1; y < y1; y++) { if (inSet.has(y * w + x0)) perimHit++; if (inSet.has(y * w + x1)) perimHit++; }
    }
    out.push({ color: palette[c], size, share: size / n, box: { x: x0, y: y0, w: bw, h: bh }, edge, fill: size / (bw * bh), cornerFill: corners / 4, edgeFill: perimTot > 0 ? perimHit / perimTot : 0 });
  }
  return out.sort((a, b) => b.size - a.size);
}
function shapeWord(r, qw, qh) {
  const { w, h } = r.box; const ar = w / h;
  if (h <= Math.max(2, qh * 0.02) && w > qw * 0.2) return 'horizontal line or bar';
  if (w <= Math.max(2, qw * 0.02) && h > qh * 0.2) return 'vertical line or bar';
  if (r.fill < 0.45 && r.edgeFill >= 0.65 && w >= 8 && h >= 8) return 'bordered frame or hollow box';
  if (r.fill >= 0.88) return ar > 0.85 && ar < 1.18 ? 'square' : ar >= 4 ? 'long horizontal bar' : ar <= 0.25 ? 'tall vertical bar' : 'rectangle';
  if (r.fill >= 0.68 && r.fill < 0.88 && ar > 0.8 && ar < 1.25) return 'circle or rounded square';
  if (r.fill >= 0.68 && r.fill < 0.88 && ar >= 2.2 && h <= qh * 0.14 && r.cornerFill <= 0.25) return 'pill or rounded button';
  if (r.fill >= 0.68 && r.fill < 0.88) return 'rounded rectangle or oval';
  if (r.fill >= 0.4 && r.fill < 0.6 && ar > 0.6 && ar < 1.6) return 'triangle or diamond-like shape';
  return r.fill < 0.25 ? 'thin outline or scattered marks' : 'irregular shape';
}

// ---- structural layout dividers (header bars, sidebars, footers, split panes) on flat/UI images
export function layoutOf(Q, { ox = 0, oy = 0, kQ = 1, VW, VH }) {
  const { w, h, data: d } = Q;
  if (w < 24 || h < 24) return [];
  const px = (x, y) => { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const hLines = []; const vLines = [];
  const yMin = Math.max(2, Math.floor(h * 0.04)); const yMax = Math.min(h - 3, Math.ceil(h * 0.96));
  for (let y = yMin; y < yMax; y++) {
    let diff = 0;
    for (let x = 0; x < w; x++) if (redmean(px(x, y - 1), px(x, y)) > 16) diff++;
    if (diff / w >= 0.62) hLines.push({ pos: y, strength: diff / w });
  }
  const xMin = Math.max(2, Math.floor(w * 0.04)); const xMax = Math.min(w - 3, Math.ceil(w * 0.96));
  for (let x = xMin; x < xMax; x++) {
    let diff = 0;
    for (let y = 0; y < h; y++) if (redmean(px(x - 1, y), px(x, y)) > 16) diff++;
    if (diff / h >= 0.62) vLines.push({ pos: x, strength: diff / h });
  }
  const merge = (arr) => {
    const out = [];
    for (const item of arr) {
      const prev = out.at(-1);
      if (prev && item.pos - prev.pos <= 3) { if (item.strength > prev.strength) out[out.length - 1] = item; }
      else out.push(item);
    }
    return out;
  };
  const out = [];
  for (const l of merge(hLines).slice(0, 4)) {
    const py = R(oy + l.pos * kQ); const frac = l.pos / h;
    const role = frac <= 0.18 ? `top band y ${R(oy)}–${py} (${pct(frac)} height)` : frac >= 0.82 ? `bottom band y ${py}–${R(oy + VH)} (${pct(1 - frac)} height)` : `horizontal split at y ${py} (${pct(frac)} down)`;
    out.push(role);
  }
  for (const l of merge(vLines).slice(0, 4)) {
    const pxPos = R(ox + l.pos * kQ); const frac = l.pos / w;
    const role = frac <= 0.35 ? `left panel x ${R(ox)}–${pxPos} (${pct(frac)} width)` : frac >= 0.65 ? `right panel x ${pxPos}–${R(ox + VW)} (${pct(1 - frac)} width)` : `vertical split at x ${pxPos} (${pct(frac)} across)`;
    out.push(role);
  }
  return out;
}

// ---- reconstruct aligned multi-column tables from OCR line boxes
export function tablesOf(lines, VW) {
  const placed = (lines || []).filter((l) => l.x != null && l.text);
  if (placed.length < 6) return [];
  const hs = placed.map((l) => l.h || 14).sort((a, b) => a - b);
  const medH = hs[hs.length >> 1] || 14;
  const yTol = Math.max(5, medH * 0.55);
  const rows = [];
  for (const l of [...placed].sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2))) {
    const cy = l.y + l.h / 2;
    const last = rows.at(-1);
    if (last && Math.abs(cy - last.cy) <= yTol) { last.cells.push(l); last.cy = (last.cy * (last.cells.length - 1) + cy) / last.cells.length; }
    else rows.push({ cy, cells: [l] });
  }
  rows.forEach((r) => r.cells.sort((a, b) => a.x - b.x));
  // Contiguous runs of >= 3 rows with >= 2 separated columns
  const runs = []; let cur = [];
  for (const r of rows) {
    if (r.cells.length >= 2 && r.cells.length <= 8) cur.push(r);
    else { if (cur.length >= 3) runs.push(cur); cur = []; }
  }
  if (cur.length >= 3) runs.push(cur);
  const tables = [];
  const colTol = Math.max(24, (VW || 800) * 0.04);
  for (const run of runs.slice(0, 2)) {
    // Cluster cell x-starts into stable columns
    const xs = run.flatMap((r) => r.cells.map((c) => c.x)).sort((a, b) => a - b);
    const cols = [];
    for (const x of xs) {
      const hit = cols.find((c) => Math.abs(c.x - x) <= colTol);
      if (hit) { hit.sum += x; hit.n++; hit.x = hit.sum / hit.n; }
      else cols.push({ x, sum: x, n: 1 });
    }
    const kept = cols.filter((c) => c.n >= Math.max(2, Math.floor(run.length * 0.45))).sort((a, b) => a.x - b.x);
    if (kept.length < 2 || kept.length > 8) continue;
    const grid = run.slice(0, 20).map((r) => {
      const slots = new Array(kept.length).fill('');
      for (const c of r.cells) {
        let bi = 0; let bd = Infinity;
        kept.forEach((k, idx) => { const d = Math.abs(k.x - c.x); if (d < bd) { bd = d; bi = idx; } });
        slots[bi] = slots[bi] ? `${slots[bi]} ${c.text}` : c.text;
      }
      return slots;
    });
    const nonEmpty = grid.filter((r) => r.filter(Boolean).length >= 2);
    if (nonEmpty.length < 3) continue;
    tables.push({ cols: kept.map((k) => R(k.x)), rows: nonEmpty });
  }
  return tables;
}

// ---- 3×3 spatial zone summary + depth-of-field cue for photographs / smooth artwork
export function zonesOf(A, G) {
  const { w, h, data: d } = A;
  if (w < 12 || h < 12) return null;
  const names = [['top-left', 'top', 'top-right'], ['left', 'centre', 'right'], ['bottom-left', 'bottom', 'bottom-right']];
  const zones = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const x0 = Math.floor(c * w / 3); const x1 = Math.floor((c + 1) * w / 3);
    const y0 = Math.floor(r * h / 3); const y1 = Math.floor((r + 1) * h / 3);
    const px = []; let lum = 0; let n = 0;
    const step = Math.max(1, Math.floor(Math.sqrt((x1 - x0) * (y1 - y0) / 500)));
    for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 128) continue;
      px.push([d[i], d[i + 1], d[i + 2]]); lum += luma(d[i], d[i + 1], d[i + 2]) / 255; n++;
    }
    const top = medianCutPixels(px, 2)[0];
    const sh = G ? sharpnessOf(G, { x: Math.floor(c * G.w / 3), y: Math.floor(r * G.h / 3), w: Math.floor(G.w / 3), h: Math.floor(G.h / 3) }) : 0;
    zones.push({ name: names[r][c], rgb: top?.rgb || null, color: top ? colorName(top.rgb) : 'transparent', hex: top ? hexOf(...top.rgb).toUpperCase() : '', lum: n ? lum / n : 0, sharp: sh });
  }
  const centre = zones[4].sharp;
  const borderAvg = zones.filter((_, i) => i !== 4).reduce((a, z) => a + z.sharp, 0) / 8;
  const dof = centre > 80 && borderAvg > 0 && centre / borderAvg >= 2.2 ? 'sharp centre with soft/blurred surroundings (shallow depth of field)'
    : borderAvg > 80 && centre > 0 && borderAvg / centre >= 2.2 ? 'soft centre with sharper edges' : '';
  return { zones, dof };
}

// ---- text and background colour of a line of text
function inkOf(img, b, toImg) {
  const x0 = clamp(Math.floor(b.x / toImg), 0, img.w - 1); const y0 = clamp(Math.floor(b.y / toImg), 0, img.h - 1);
  const x1 = clamp(Math.ceil((b.x + b.w) / toImg), x0 + 1, img.w); const y1 = clamp(Math.ceil((b.y + b.h) / toImg), y0 + 1, img.h);
  const px = []; const step = Math.max(1, Math.floor(Math.sqrt((x1 - x0) * (y1 - y0) / 4000)));
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) { const i = (y * img.w + x) * 4; if (img.data[i + 3] > 127) px.push([img.data[i], img.data[i + 1], img.data[i + 2]]); }
  if (px.length < 4) return null;
  const buckets = new Map(); for (const p of px) { const k = ((p[0] >> 4) << 8) | ((p[1] >> 4) << 4) | (p[2] >> 4); const bk = buckets.get(k) || [0, 0, 0, 0]; bk[0] += p[0]; bk[1] += p[1]; bk[2] += p[2]; bk[3]++; buckets.set(k, bk); }
  let top = [...buckets.values()].sort((a, b) => b[3] - a[3])[0];
  // What the text sits on is read just outside its box (2-6 px around it) when that ring is mostly one colour: bold
  // text can fill most of its own box, and then the box's most common colour is the text's (white "Save" on a blue
  // button came out "blue on white").
  const ring = new Map(); let nRing = 0;
  for (let y = y0 - 6; y < y1 + 6; y += step) for (let x = x0 - 6; x < x1 + 6; x += step) {
    if (x < 0 || y < 0 || x >= img.w || y >= img.h || (x >= x0 - 2 && x < x1 + 2 && y >= y0 - 2 && y < y1 + 2)) continue;
    const i = (y * img.w + x) * 4; if (img.data[i + 3] <= 127) continue;
    const k = ((img.data[i] >> 4) << 8) | ((img.data[i + 1] >> 4) << 4) | (img.data[i + 2] >> 4); const bk = ring.get(k) || [0, 0, 0, 0];
    bk[0] += img.data[i]; bk[1] += img.data[i + 1]; bk[2] += img.data[i + 2]; bk[3]++; ring.set(k, bk); nRing++;
  }
  const ringTop = [...ring.values()].sort((a, b) => b[3] - a[3])[0];
  if (ringTop && nRing >= 12 && ringTop[3] >= nRing * 0.5) top = ringTop;
  const bg = [R(top[0] / top[3]), R(top[1] / top[3]), R(top[2] / top[3])];
  const far = px.map((p) => [redmean(p, bg), p]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(1, Math.floor(px.length * 0.12)));
  const fg = [0, 1, 2].map((c) => R(far.reduce((a, x) => a + x[1][c], 0) / far.length));
  return redmean(fg, bg) < 20 ? null : { fg, bg, ratio: contrastRatio(fg, bg) };
}

// ---- ASCII picture (EveryInk's Picture to ASCII art) and outlines (EveryInk's edge detection)
const RAMP = '@%#*+=-:. ';
function asciiOf(img, cols, { invert, W, H, ox = 0, oy = 0 }) {
  const rows = Math.max(2, Math.round(cols * img.h / img.w * 0.5));
  const small = resizeImage(img, cols, rows, 'box'); const d = small.data; const lines = [];
  const ls = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) ls.push(luma(d[i], d[i + 1], d[i + 2]) / 255);
  ls.sort((a, b) => a - b); const lo = ls[Math.floor((ls.length - 1) * 0.02)] ?? 0; const hi = ls[Math.floor((ls.length - 1) * 0.98)] ?? 1; const sp = hi - lo > 0.08 ? hi - lo : 1;
  for (let y = 0; y < rows; y++) {
    let s = '';
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4; let l = luma(d[i], d[i + 1], d[i + 2]) / 255; if (d[i + 3] < 128) l = invert ? lo : hi;
      l = sp < 1 ? clamp((l - lo) / sp, 0, 1) : l;
      l = clamp((l - 0.5) * 1.2 + 0.5, 0, 1); if (invert) l = 1 - l;
      s += RAMP[Math.min(RAMP.length - 1, Math.floor(l * RAMP.length))];
    }
    lines.push(s);
  }
  return ruled(lines, cols, rows, W, H, ox, oy);
}
function outlinesOf(img, cols, { W, H, ox = 0, oy = 0 }) {
  const rows = Math.max(2, Math.round(cols * img.h / img.w * 0.5));
  const G = toGray(resizeImage(img, cols * 3, rows * 3, 'box')); const { mag, dir } = sobel(G);
  const cells = []; const strengths = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    let best = 0; let bdir = 0;
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) { const i = (y * 3 + dy) * G.w + x * 3 + dx; if (mag[i] > best) { best = mag[i]; bdir = dir[i]; } }
    cells.push([best, bdir]); strengths.push(best);
  }
  const sorted = Float32Array.from(strengths).sort(); const thr = Math.max(60, sorted[Math.floor(sorted.length * 0.6)]);
  const lines = [];
  for (let y = 0; y < rows; y++) {
    let s = '';
    for (let x = 0; x < cols; x++) {
      const [m, a] = cells[y * cols + x];
      if (m < thr) { s += ' '; continue; }
      let t = (a + Math.PI / 2) % Math.PI; if (t < 0) t += Math.PI; // the edge runs across the gradient
      s += t < Math.PI / 8 || t >= Math.PI * 7 / 8 ? '-' : t < Math.PI * 3 / 8 ? '\\' : t < Math.PI * 5 / 8 ? '|' : '/';
    }
    lines.push(s);
  }
  return ruled(lines, cols, rows, W, H, ox, oy);
}
// Rulers: the x of every 10th column on top, the y of every row on the left (the picture's own pixels).
function ruled(lines, cols, rows, W, H, ox, oy) {
  const cw = W / cols; const ch = H / rows; const lab = Math.max(String(R(oy + H)).length + 2, 5);
  let top = ' '.repeat(lab);
  for (let c = 0; c < cols; c += 10) { const t = `x${R(ox + c * cw)}`; top += t.padEnd(10).slice(0, 10); }
  return { text: [top.trimEnd(), ...lines.map((l, r) => `${`y${R(oy + r * ch)}`.padEnd(lab - 1)}|${l}|`)].join('\n'), cols, rows, cw, ch };
}
// The colour picture (the user's idea, 2026-12-09, in place of the old map whose letters A, B, C… meant "palette
// colour 1, 2, 3"): one letter per spot that says its colour by itself, R red, O orange, Y yellow, G green, T teal,
// B blue, P purple, M pink, C brown, W white, S gray, D black (colors.js colorLetter), lowercase for a darker shade.
// Each spot is the colour most of its pixels have, except that a detail drawn on the background (text, a line, an
// icon) wins when it covers at least 12% of the spot, so black text on white shows up as D on W. Sampled from the
// picture at its opened size without averaging (averaging turns black on white into gray). The legend gives each
// letter's own hex in this picture.
export function letterMapOf(img, cols, { W, H, ox = 0, oy = 0, bg = null }) {
  const rows = Math.max(2, Math.round(cols * img.h / img.w * 0.5));
  const cw = img.w / cols; const ch = img.h / rows; const d = img.data;
  const lut = new Map(); const seen = new Map(); // 15-bit colour -> letter; letter -> Map(15-bit colour -> [n, r, g, b])
  const letterOf = (r, g, b) => {
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3); let L = lut.get(k);
    if (!L) { L = colorLetter([(r & 0xF8) | 4, (g & 0xF8) | 4, (b & 0xF8) | 4]); lut.set(k, L); }
    let m = seen.get(L); if (!m) { m = new Map(); seen.set(L, m); }
    const t = m.get(k); if (t) { t[0]++; t[1] += r; t[2] += g; t[3] += b; } else m.set(k, [1, r, g, b]);
    return L;
  };
  const bgL = bg ? colorLetter(bg) : null; const lines = []; const used = new Map();
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(c * cw); const x1 = Math.max(x0 + 1, Math.floor((c + 1) * cw)); const y0 = Math.floor(r * ch); const y1 = Math.max(y0 + 1, Math.floor((r + 1) * ch));
      const votes = new Map(); let clear = 0; let n = 0; const step = Math.max(1, Math.floor(Math.sqrt((x1 - x0) * (y1 - y0) / 400)));
      for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
        const i = (y * img.w + x) * 4; if (d[i + 3] < 128) { clear++; continue; }
        const L = letterOf(d[i], d[i + 1], d[i + 2]); votes.set(L, (votes.get(L) || 0) + 1); n++;
      }
      const top = [...votes.entries()].sort((p, q) => q[1] - p[1]);
      if (!top.length || clear > top[0][1]) { line += '.'; continue; }
      let pick = top[0][0];
      if (bgL && pick === bgL && top[1] && top[1][1] >= n * 0.12) pick = top[1][0];
      line += pick; used.set(pick, (used.get(pick) || 0) + 1);
    }
    lines.push(line);
  }
  const hexOfLetter = (L) => { const best = [...(seen.get(L) || new Map()).values()].sort((p, q) => q[0] - p[0])[0]; return best ? hexOf(best[1] / best[0], best[2] / best[0], best[3] / best[0]).toUpperCase() : '#808080'; };
  const order = [...used.entries()].sort((p, q) => q[1] - p[1]).map(([L]) => L);
  const hexes = Object.fromEntries(order.map((L) => [L, hexOfLetter(L)]));
  return { ...ruled(lines, cols, rows, W, H, ox, oy), legend: order.map((L) => `${L} ${LETTER_WORDS[L] || L} ${hexes[L]}`).join(', '), hexes };
}
// Colour layout: the main colour of each cell of a grid.
function gridOf(img, cols, { W, H, ox = 0, oy = 0 }) {
  const rows = clamp(Math.round(cols * img.h / img.w), 2, cols + 4);
  const cw = img.w / cols; const ch = img.h / rows; const names = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      const px = []; const x0 = Math.floor(c * cw); const x1 = Math.max(x0 + 1, Math.floor((c + 1) * cw)); const y0 = Math.floor(r * ch); const y1 = Math.max(y0 + 1, Math.floor((r + 1) * ch));
      const step = Math.max(1, Math.floor(Math.sqrt((x1 - x0) * (y1 - y0) / 900)));
      for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) { const i = (y * img.w + x) * 4; if (img.data[i + 3] > 127) px.push([img.data[i], img.data[i + 1], img.data[i + 2]]); }
      const two = medianCutPixels(px, 2); const tot = two.reduce((a, c) => a + c.count, 0) || 1;
      const a = two[0]; const b = two[1];
      row.push(!a ? 'see-through' : b && b.count / tot >= 0.25 && colorName(a.rgb) !== colorName(b.rgb) ? `${colorName(a.rgb)}+${colorName(b.rgb)}` : colorName(a.rgb));
    }
    names.push(row);
  }
  const width = Math.max(10, ...names.flat().map((x) => x.length + 1));
  const pw = W / cols; const ph = H / rows; const lab = Math.max(String(R(oy + H)).length + 2, 6);
  const head = ' '.repeat(lab) + Array.from({ length: cols }, (_, c) => `x${R(ox + c * pw)}`.padEnd(width)).join('');
  const body = names.map((row, r) => `${`y${R(oy + r * ph)}`.padEnd(lab)}${row.map((x) => x.padEnd(width)).join('')}`);
  return { text: [head.trimEnd(), ...body.map((l) => l.trimEnd())].join('\n'), cols, rows, cw: pw, ch: ph };
}

// ------------------------------------------------------------------ zoom regions and points, from the model's words
// Accepts:
//   - object { x, y, w, h }
//   - "x,y,w,h" in pixels
//   - "x 300-400, y 200-228" or "x 300–400, y 200–228" (the report's own format!)
//   - "100,50..400,200" (x1,y1..x2,y2)
//   - "0%,0%,50%,50%" (percentage box) or "top 20%", "left 30%"
//   - words: "top half", "bottom-right", "centre", "left third", "quarter"
export { parseRegion }; // (public/imageregion.js: shared with the video tools in the page)
export { parsePoints }; // (lib/vision/pick.js)

// ------------------------------------------------------------------ visual & text diff between two images
export function diffImages(picA, picB, ocrA = null, ocrB = null) {
  const WA = picA.origW || picA.img.w; const HA = picA.origH || picA.img.h;
  const WB = picB.origW || picB.img.w; const HB = picB.origH || picB.img.h;
  const sameSize = WA === WB && HA === HB;
  const maxD = 320;
  const cw = Math.max(1, Math.min(maxD, Math.round(Math.max(WA, WB) <= maxD ? Math.max(WA, WB) : (WA >= HA ? maxD : maxD * WA / HA))));
  const ch = Math.max(1, Math.min(maxD, Math.round(cw * HA / WA)));
  const A = picA.img.w === cw && picA.img.h === ch ? picA.img : nearestResize(picA.img, cw, ch);
  const B = picB.img.w === cw && picB.img.h === ch ? picB.img : nearestResize(picB.img, cw, ch);
  const n = cw * ch;
  const mask = new Uint8Array(n);
  let changed = 0; let sumD = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const da = Math.abs(A.data[o + 3] - B.data[o + 3]);
    const dd = Math.max(redmean([A.data[o], A.data[o + 1], A.data[o + 2]], [B.data[o], B.data[o + 1], B.data[o + 2]]), da * 0.6);
    if (dd > 14) { mask[i] = 1; changed++; sumD += dd; }
  }
  const changedPct = changed / n;
  const samePct = Math.max(0, 1 - changedPct);
  // Group adjacent changed pixels into bounding boxes
  const merged = dilate(mask, cw, ch);
  const { lab, sizes } = labels4(merged, cw, ch);
  const byLab = new Map();
  for (let i = 0; i < n; i++) {
    const id = lab[i]; if (!id || !mask[i]) continue;
    const x = i % cw; const y = (i - x) / cw;
    let g = byLab.get(id);
    if (!g) { g = { x0: x, y0: y, x1: x, y1: y, px: 0, pa: [], pb: [] }; byLab.set(id, g); }
    if (x < g.x0) g.x0 = x; if (x > g.x1) g.x1 = x; if (y < g.y0) g.y0 = y; if (y > g.y1) g.y1 = y;
    g.px++;
    const o = i * 4;
    g.pa.push([A.data[o], A.data[o + 1], A.data[o + 2]]);
    g.pb.push([B.data[o], B.data[o + 1], B.data[o + 2]]);
  }
  const domCol = (arr) => {
    const m = new Map();
    for (const p of arr) { const k = ((p[0] >> 3) << 10) | ((p[1] >> 3) << 5) | (p[2] >> 3); const b = m.get(k) || [0, 0, 0, 0]; b[0] += p[0]; b[1] += p[1]; b[2] += p[2]; b[3]++; m.set(k, b); }
    const best = [...m.values()].sort((u, v) => v[3] - u[3])[0];
    return best ? [R(best[0] / best[3]), R(best[1] / best[3]), R(best[2] / best[3])] : [0, 0, 0];
  };
  const kx = WA / cw; const ky = HA / ch;
  const regions = [...byLab.values()]
    .filter((g) => g.px >= Math.max(4, n * 0.0002))
    .sort((a, b) => b.px - a.px)
    .slice(0, 8)
    .map((g) => {
      const box = { x: R(g.x0 * kx), y: R(g.y0 * ky), w: Math.max(1, R((g.x1 - g.x0 + 1) * kx)), h: Math.max(1, R((g.y1 - g.y0 + 1) * ky)) };
      return { box, where: whereWords(box.x + box.w / 2, box.y + box.h / 2, WA, HA), share: g.px / n, from: domCol(g.pa), to: domCol(g.pb) };
    });
  // OCR text diff (exact line-level + positional edits)
  const linesA = (ocrA?.lines || []).filter((l) => l.text);
  const linesB = (ocrB?.lines || []).filter((l) => l.text);
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const setA = new Set(linesA.map((l) => norm(l.text)));
  const setB = new Set(linesB.map((l) => norm(l.text)));
  const removed = linesA.filter((l) => !setB.has(norm(l.text)));
  const added = linesB.filter((l) => !setA.has(norm(l.text)));
  const changedText = [];
  const usedAdd = new Set();
  const usedRem = new Set();
  for (let ri = 0; ri < removed.length; ri++) {
    const r = removed[ri];
    if (r.x == null) continue;
    const hitIdx = added.findIndex((a, i) => !usedAdd.has(i) && a.x != null && Math.abs((a.y + a.h / 2) - (r.y + r.h / 2)) <= Math.max(20, r.h * 1.4) && Math.abs(a.x - r.x) <= Math.max(60, WA * 0.15));
    if (hitIdx >= 0) { usedAdd.add(hitIdx); usedRem.add(ri); changedText.push({ from: r.text, to: added[hitIdx].text, box: added[hitIdx] }); }
  }
  const pureRemoved = removed.filter((_, ri) => !usedRem.has(ri)).slice(0, 12);
  const pureAdded = added.filter((_, i) => !usedAdd.has(i)).slice(0, 12);
  void sizes;
  return {
    nameA: picA.name, nameB: picB.name, WA, HA, WB, HB, sameSize,
    samePct, changedPct, meanDelta: changed ? sumD / changed : 0, regions,
    textDiff: { changed: changedText.slice(0, 12), added: pureAdded, removed: pureRemoved },
  };
}
export function diffReportText(d) {
  if (!d) return '';
  const out = [];
  out.push(`Visual comparison: "${d.nameA}" (${d.WA} × ${d.HA}) vs "${d.nameB}" (${d.WB} × ${d.HB})${d.sameSize ? '' : ' (different sizes; compared scaled to fit)'}`);
  out.push(`Pixel similarity: ${(d.samePct * 100).toFixed(1)}% identical, ${(d.changedPct * 100).toFixed(1)}% changed${d.changedPct < 0.001 ? ' (virtually identical)' : ''}.`);
  if (d.regions.length) {
    out.push('Changed areas (largest first, in pixels of the first picture):');
    for (const r of d.regions) {
      const sameCol = redmean(r.from, r.to) < 12;
      out.push(`- ${r.where}, at ${boxText(r.box)} (${r.box.w} × ${r.box.h} px, ${pct(r.share)} of picture): ${sameCol ? `fine detail or text changed on ${hexOf(...r.from).toUpperCase()} ${colorName(r.from)}` : `${hexOf(...r.from).toUpperCase()} ${colorName(r.from)} → ${hexOf(...r.to).toUpperCase()} ${colorName(r.to)}`}`);
    }
  }
  const td = d.textDiff;
  if (td.changed.length || td.added.length || td.removed.length) {
    out.push('Text differences:');
    for (const c of td.changed) out.push(`- Changed at ${boxText(c.box)}: "${c.from}" → "${c.to}"`);
    for (const a of td.added) out.push(`- Added${a.x != null ? ` at ${boxText(a)}` : ''}: "${a.text}"`);
    for (const r of td.removed) out.push(`- Removed${r.x != null ? ` at ${boxText(r)}` : ''}: "${r.text}"`);
  }
  return out.join('\n');
}

// ------------------------------------------------------------------ one picture
// pic: { name, ok, img, origW, origH, frames, format, bytes, exif, dpi, meta }, ocr: the text found (from readText) or null.
export function analyze(pic, { region, points, ocr, show = 'summary', mode = 'full', findMatches = null } = {}) {
  const W = pic.origW || pic.img.w; const H = pic.origH || pic.img.h;
  const toImg = W / pic.img.w; // original pixels per pixel of img
  const zone = region ? parseRegion(region, W, H) : null;
  const img = zone ? crop(pic.img, zone.x / toImg, zone.y / toImg, zone.w / toImg, zone.h / toImg) : pic.img;
  const ox = zone?.x || 0; const oy = zone?.y || 0; const VW = zone?.w || W; const VH = zone?.h || H;
  const k = VW / img.w; // view pixels -> original pixels
  // One 800 px working copy; the smaller ones are made from it (shrinking a big photo five times took 2 s).
  const B = fit(img, 800); const A = fit(B, 480); const kA = VW / A.w;
  const light = lightOf(A);
  const workCountImg = img.w * img.h <= 1.2e6 ? img : B;
  const counts = colorCounts(workCountImg, 8);
  // The colours: for a picture with flat areas (a screenshot, a drawing), the colour picker's cleaned ones (each
  // painted area measured on its own, compression moved back, gradients apart), so this report and the colour
  // picker's hidden note never give a model two values for one colour (seen live: #EB2653 here, #ED2553 there).
  // A photo keeps EveryInk's refined palette.
  const noisyPic = isNoisy(img, pic.format);
  const cleanPal = cleanPaletteOf(img, { noisy: noisyPic, move: pic.move || 0, count: 8 });
  const useClean = cleanPal.flat >= 0.3 && cleanPal.groups.length > 0;
  const palette = useClean ? cleanPal.groups.map((g) => ({ hex: hexOf(...g.rgb), rgb: g.rgb, share: g.share, name: colorName(g.rgb), css: cssName(g.rgb), kind: colorKind(g.rgb), design: g.design || null }))
    : paletteOf(workCountImg, { count: 8 });
  const gradients = useClean ? cleanPal.gradients : [];
  const mood = moodTags(workCountImg);
  const flat = flatnessOf(nearestResize(img, Math.max(1, R(A.w)), Math.max(1, R(A.h))));
  const gB = toGray(B);
  const sharp = sharpnessOf(gB);
  // background: EveryInk's scan on a 160×160 copy with its own 6-colour palette
  const s160 = nearestResize(img, 160, 160);
  const p8 = medianCut(s160, 8, 1e9).map((c) => ({ rgb: c.rgb, count: c.count, kind: colorKind(c.rgb) }));
  const p6 = []; for (const c of p8) { const near = p6.find((m) => redmean(m.rgb, c.rgb) < 22); if (near) near.count += c.count; else p6.push({ ...c }); }
  const background = backgroundOf(s160, p6.sort((a, b) => b.count - a.count).slice(0, 6));
  const sk = Math.min(1, 200 / Math.max(img.w, img.h));
  const S = flat >= 0.62 ? nearestResize(img, Math.max(1, R(img.w * sk)), Math.max(1, R(img.h * sk))) : fit(B, 200);
  const subject = subjectOf(S); const kS = VW / S.w;
  // text lines in this view
  const textLines = (ocr?.lines || []).filter((l) => l.x == null || (l.x + l.w / 2 >= ox && l.x + l.w / 2 <= ox + VW && l.y + l.h / 2 >= oy && l.y + l.h / 2 <= oy + VH));
  // areas and shapes (240 px quantized map; covers UIs even with embedded photos/avatars)
  const qk = Math.min(1, 240 / Math.max(img.w, img.h)); const Q = nearestResize(img, Math.max(1, R(img.w * qk)), Math.max(1, R(img.h * qk))); const kQ = VW / Q.w;
  // Areas take their colours from the cleaned flat colours (and a gradient's two ends) when there are some: a blended
  // palette named the blue button after the gradient's average, "cyan".
  const areaColors = useClean ? [...cleanPal.groups.map((g) => g.rgb), ...cleanPal.gradients.flatMap((g) => [g.from, g.to])].map((rgb) => ({ rgb, name: colorName(rgb), hex: hexOf(...rgb) }))
    : paletteOf(Q, { count: 10 }).map((c) => ({ rgb: c.rgb, name: c.name, hex: c.hex }));
  const regions = flat >= 0.62 ? regionsOf(Q, areaColors) : [];
  const bgRgb = background.verdict === 'plain' || background.verdict === 'solid' ? background.color.rgb : null;
  // Not the background itself, and not JPEG noise (scattered marks, 1-2 px slivers of a near-background colour).
  const noise = (r) => (r.fill < 0.25 && r.share < 0.05 && r.edgeFill < 0.65) || (Math.min(r.box.w, r.box.h) <= 2 && r.share < 0.02 && (!bgRgb || redmean(r.color.rgb, bgRgb) < 40));
  const areaLimit = show === 'layout' || show === 'all' ? 18 : 12;
  const areas = regions.filter((r) => !(r.edge && r.share > 0.25 && bgRgb && redmean(r.color.rgb, bgRgb) < 30) && !noise(r)).slice(0, areaLimit).map((r) => {
    const box = { x: ox + r.box.x * kQ, y: oy + r.box.y * kQ, w: r.box.w * kQ, h: r.box.h * kQ };
    const insideLines = textLines.filter((l) => l.x != null && l.x >= box.x - 4 && l.y >= box.y - 4 && l.x + l.w <= box.x + box.w + 4 && l.y + l.h <= box.y + box.h + 4);
    const inside = insideLines.map((l) => l.text);
    // Measure exact text margins & centering inside button/card/pill boxes.
    let margins = null;
    if (insideLines.length && insideLines.length <= 3 && box.w < VW * 0.78 && box.h < VH * 0.45) {
      const tx0 = Math.min(...insideLines.map((l) => l.x)); const ty0 = Math.min(...insideLines.map((l) => l.y));
      const tx1 = Math.max(...insideLines.map((l) => l.x + l.w)); const ty1 = Math.max(...insideLines.map((l) => l.y + l.h));
      const left = R(tx0 - box.x); const right = R((box.x + box.w) - tx1);
      const top = R(ty0 - box.y); const bottom = R((box.y + box.h) - ty1);
      if (left >= -2 && right >= -2 && top >= -2 && bottom >= -2) margins = { left: Math.max(0, left), right: Math.max(0, right), top: Math.max(0, top), bottom: Math.max(0, bottom) };
    }
    return { shape: shapeWord(r, Q.w, Q.h), color: r.color, share: r.share, box, text: inside, margins };
  });
  const layout = flat >= 0.62 ? layoutOf(Q, { ox, oy, kQ, VW, VH }) : [];
  const tables = tablesOf(textLines, VW);
  const zones = flat < 0.65 ? zonesOf(A, gB) : null;
  // kind of picture (a guess)
  const big = Math.max(W, H); const nText = (ocr?.lines || []).length; const words = (ocr?.text || '').split(/\s+/).filter(Boolean).length;
  let kind;
  if (big <= 256 && counts.unique <= 96) kind = 'pixel art, an icon or a sprite';
  else if (flat >= 0.8 && words >= 40 && background.verdict === 'plain' && ['White', 'Grey'].includes(background.color.kind)) kind = 'a document or page of text';
  else if (flat >= 0.8 && nText >= 3) kind = 'a screenshot of an app, website or chat';
  else if (flat >= 0.8) kind = nText ? 'a flat graphic (logo, poster, chart or drawing) with some text' : 'a flat graphic (logo, icon, chart or drawing)';
  else if (flat < 0.6) kind = nText >= 3 ? 'a photo, painting or smooth artwork with text in it' : 'a photo, painting or smooth artwork (gradients, no flat areas)';
  else kind = nText >= 3 ? 'a picture with text (artwork, poster, game or mixed content)' : 'a picture (artwork, game, rendering or a mix)';
  const invert = light.mean < 0.43;
  // Points: the colour picker (lib/vision/pick.js), so a compressed picture gives the colour it was made with, not
  // one noisy pixel.
  const wantPts = parsePoints(points);
  const noisy = wantPts.length ? isNoisy(pic.img, pic.format) : false;
  const pointPal = !wantPts.length ? null : zone ? cleanPaletteOf(pic.img, { noisy, move: pic.move || 0 }).groups : cleanPal.groups;
  const pointsOut = wantPts.map(([x, y]) => {
    const outside = x < 0 || y < 0 || x >= W || y >= H;
    const p = outside ? null : pickAt(pic.img, x / toImg, y / toImg, { noisy, palette: pointPal, move: pic.move || 0 });
    const inText = textLines.find((l) => l.x != null && x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h);
    return { x: R(x), y: R(y), rgb: p ? p.best : [0, 0, 0], alpha: p ? p.alpha : 0, pick: p, noisy, outside, inText: inText?.text };
  });
  // A text's colours, measured on a few pixels, moved onto the cleaned flat colour they are (only when that close).
  const toFlat = (rgb, tol = noisyPic ? 8 : 1) => {
    if (!useClean || !rgb) return rgb;
    let best = null; let bd = Infinity;
    for (const g of cleanPal.groups) { const m = g.measured || g.rgb; const dd = Math.max(Math.abs(m[0] - rgb[0]), Math.abs(m[1] - rgb[1]), Math.abs(m[2] - rgb[2])) + (Math.abs(m[0] - rgb[0]) + Math.abs(m[1] - rgb[1]) + Math.abs(m[2] - rgb[2])) / 1000; if (dd < bd) { bd = dd; best = g; } } // (ties: the nearer in all three channels)
    return best && bd < tol + 1 ? best.rgb : rgb;
  };
  const inkClean = (ink) => (ink ? { ...ink, fg: toFlat(ink.fg), bg: toFlat(ink.bg), ratio: contrastRatio(toFlat(ink.fg), toFlat(ink.bg)) } : ink);
  // The subject's colours, on a picture with flat colours: the flat colours they are; blends (a gradient's average, an
  // anti-aliased edge) are left out unless nothing else is left.
  const subjectColours = () => {
    if (!useClean || !subject.ok) return subject.colors;
    const ends = cleanPal.gradients.flatMap((g) => [g.from, g.to]);
    const flatOnes = subject.colors.map((c) => { const f = toFlat(c.rgb, noisyPic ? 16 : 2); const e = ends.find((x) => redmean(x, c.rgb) < 18); return f !== c.rgb ? { ...c, rgb: f } : e ? { ...c, rgb: e } : null; }).filter(Boolean);
    return flatOnes.length ? flatOnes : subject.colors;
  };
  const wantMaps = mode !== 'companion' || ['ascii', 'outlines', 'colors', 'grid', 'all'].includes(show);
  return {
    name: pic.name, W, H, zone, format: pic.format ? pic.format.toUpperCase() : '', bytes: pic.bytes, frames: pic.frames || 1, exif: pic.exif, dpi: pic.dpi || null, meta: pic.meta || null,
    gradients, cleaned: useClean && noisyPic,
    // (the background and the subject's colours too: one value per colour in the whole report)
    light, unique: counts.unique, uniqueEstimated: img.w * img.h > 1.2e6, palette, mood, flat, sharp, kind,
    background: useClean && background.color ? { ...background, color: { ...background.color, rgb: toFlat(background.color.rgb) } } : background,
    subject: subject.ok ? { ...subject, colors: subjectColours(), box: { x: ox + subject.box.x * kS, y: oy + subject.box.y * kS, w: subject.box.w * kS, h: subject.box.h * kS }, mask: undefined } : subject,
    text: ocr ? { method: ocr.method, lines: textLines, words, error: ocr.error, language: ocr.language, angle: ocr.angle, layout: ocr.layout } : null,
    textColors: textLines.slice(0, show === 'text' || show === 'all' ? 250 : mode === 'companion' ? 80 : 60).map((l) => (l.x == null ? null : inkClean(inkOf(pic.img, l, toImg)))),
    areas, layout, tables, zones, points: pointsOut, show, invert, findMatches,
    maps: {
      ascii: wantMaps && ['ascii', 'all'].includes(show) ? asciiOf(B, 100, { invert, W: VW, H: VH, ox, oy }) : null,
      outlines: wantMaps && ['outlines', 'all'].includes(show) ? outlinesOf(B, show === 'all' ? 80 : 100, { W: VW, H: VH, ox, oy }) : null,
      grid: wantMaps && ['grid', 'all'].includes(show) ? gridOf(A, 12, { W: VW, H: VH, ox, oy }) : null,
      colors: wantMaps && ['summary', 'colors', 'grid', 'all'].includes(show) ? letterMapOf(img, show === 'summary' ? 64 : 100, { W: VW, H: VH, ox, oy, bg: background.verdict === 'plain' || background.verdict === 'solid' ? background.color.rgb : null }) : null,
    },
    k, kA,
  };
}

// ------------------------------------------------------------------ formatting helpers shared by full & companion reports
const colorWords = (rgb) => `${hexOf(...rgb).toUpperCase()} ${colorName(rgb)}`;
function formatMargins(m) {
  if (!m) return '';
  const dx = m.left - m.right; const dy = m.top - m.bottom;
  const align = Math.abs(dx) <= 1 && Math.abs(dy) <= 1 ? 'centered'
    : [Math.abs(dx) > 1 ? `horizontally off-center by ${Math.abs(dx)}px (${dx > 0 ? 'shifted right' : 'shifted left'})` : '', Math.abs(dy) > 1 ? `vertically off-center by ${Math.abs(dy)}px (${dy > 0 ? 'shifted down' : 'shifted up'})` : ''].filter(Boolean).join(', ');
  return `; padding L ${m.left} / R ${m.right} / T ${m.top} / B ${m.bottom} px (${align})`;
}
function formatMetaLines(r) {
  const out = [];
  if (r.exif) {
    const e = r.exif; const bits = [];
    if (e.make || e.model) bits.push(`camera ${[e.make, e.model].filter(Boolean).join(' ').replace(/^(\S+) \1/i, '$1')}`);
    if (e.taken || e.date) bits.push(`taken ${String(e.taken || e.date).replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')}`);
    const shot = [e.focalLength, e.fNumber, e.exposure, e.iso ? `ISO ${e.iso}` : ''].filter(Boolean).join(', ');
    if (shot) bits.push(shot);
    if (e.software) bits.push(`edited with ${e.software}`);
    if (e.gps) bits.push('has a GPS location');
    if (bits.length) out.push(`Photo info (EXIF): ${bits.join(', ')}.`);
  }
  if (r.meta && Object.keys(r.meta).length) {
    out.push(`PNG metadata: ${Object.entries(r.meta).map(([k, v]) => `${k}: ${v}`).join('; ')}.`);
  }
  return out;
}
function formatCoreLines(r, { compact = false } = {}) {
  const out = [];
  const where = r.zone ? ` (zoomed in on x ${span(r.zone.x, r.zone.x + r.zone.w)}, y ${span(r.zone.y, r.zone.y + r.zone.h)} of the ${r.W} × ${r.H} picture)` : '';
  out.push(`Picture "${r.name}"${where}`);
  const facts = [`${r.W} × ${r.H} px (${ratioOf(r.W, r.H)}, ${r.W > r.H ? 'landscape' : r.W < r.H ? 'portrait' : 'square'})`];
  if (r.format) facts.push(r.format);
  if (r.dpi) facts.push(`${r.dpi} DPI`);
  if (r.frames > 1) facts.push(`animated, ${r.frames} frames (this is the first frame)`);
  facts.push(r.light.transparent > 0.01 ? `${pct(r.light.transparent)} see-through` : 'no transparency');
  facts.push(`${r.unique.toLocaleString('en-US')}${r.uniqueEstimated ? '+' : ''} different colours`);
  if (!r.zone) out.push(`Details: ${facts.join(', ')}.`);
  if (!compact) out.push(`Looks like: ${r.kind} (a guess from colours, flat areas and text).`);
  out.push(...formatMetaLines(r));
  if (r.findMatches?.length) {
    out.push(`Matched text "${r.findMatches.query}" (${r.findMatches.length} hit${r.findMatches.length === 1 ? '' : 's'}): ${r.findMatches.slice(0, 6).map((m) => `"${m.text}" at ${boxText(m)}`).join('; ')}.`);
  }
  if (!r.light.empty) {
    const L = r.light; const sharpWord = r.sharp > 300 ? 'sharp' : r.sharp > 60 ? 'a little soft' : 'blurry or very smooth';
    const clip = [L.clipHi > 0.08 ? `${pct(L.clipHi)} blown highlights` : '', L.clipLo > 0.15 && L.mean > 0.25 ? `${pct(L.clipLo)} deep shadows` : ''].filter(Boolean).join(', ');
    out.push(`Light: ${L.mean < 0.25 ? 'dark' : L.mean > 0.75 ? 'bright' : 'medium'} overall (average brightness ${pct(L.mean)}), ${L.std > 0.3 ? 'high' : L.std < 0.1 ? 'low' : 'normal'} contrast, ${L.sat < 0.12 ? 'almost no colour (greyscale-like)' : L.sat > 0.5 ? 'very colourful' : 'some colour'}, ${sharpWord}${clip ? `, ${clip}` : ''}${r.zones?.dof ? `, ${r.zones.dof}` : ''}.`);
  }
  const bg = r.background; const bc = bg.color;
  if (bg.verdict === 'plain') out.push(`Background: plain ${colorWords(bc.rgb)} (covers ${pct(bc.global)} of the picture and ${pct(bc.border)} of the edges).`);
  else if (bg.verdict === 'solid') out.push(`Background: almost the whole picture is one colour, ${colorWords(bc.rgb)} (${pct(bc.global)}).`);
  else if (bg.verdict === 'low-contrast') out.push(`Background: mostly ${colorWords(bc.rgb)}, and what is in the middle is close to it in colour (low contrast).`);
  else if (bg.verdict === 'subject-colour') out.push(`Background: no plain background; the most used colour, ${colorWords(bc.rgb)}, sits mainly in the middle (it is part of the subject).`);
  else if (bg.verdict === 'busy') out.push('Background: busy, many colours (a scene, a photo or a pattern), no plain backdrop.');
  if (r.subject.ok) {
    const s = r.subject; const b = s.box;
    const z = r.zone || { x: 0, y: 0, w: r.W, h: r.H };
    out.push(`Main subject (what stands out most; ${s.clarity}): ${boxText(b)}, ${whereWords(b.x + b.w / 2 - z.x, b.y + b.h / 2 - z.y, z.w, z.h)}${r.zone ? ' of the view' : ''}, about ${pct(s.share)} of the ${r.zone ? 'view' : 'picture'}; its colours: ${[...new Map(s.colors.filter((c) => c.share >= 0.08).map((c) => [colorName(c.rgb), `${colorName(c.rgb)} ${hexOf(...c.rgb).toUpperCase()}`])).values()].join(', ')}.${compact ? '' : ' (Vision cannot tell what it is.)'}`);
  } else if (!compact) out.push(`Main subject: ${r.subject.reason || 'none found'}.`);
  out.push(`Colours, most used first${r.cleaned ? ' (flat areas, compression noise cleaned)' : ''}: ${r.palette.map((c) => `${c.hex.toUpperCase()} ${c.name}${c.design ? ` = ${c.design.name}` : c.css && !c.name.replace(/[ -]/g, '').includes(c.css) ? ` (${c.css})` : ''} ${pct(c.share)}`).join(' · ')}. Mood: ${r.mood.tags.join(', ')}.`);
  if (r.layout.length) out.push(`Layout structure: ${r.layout.join('; ')}.`);
  if (r.areas.length) {
    out.push('Areas and shapes of one colour (largest first; boxes are rough):');
    const z = r.zone || { x: 0, y: 0, w: r.W, h: r.H };
    for (const a of r.areas) {
      const across = a.box.w >= z.w * 0.9 ? (a.box.y + a.box.h / 2 - z.y < z.h / 3 ? 'across the top' : a.box.y + a.box.h / 2 - z.y > z.h * 2 / 3 ? 'across the bottom' : 'across the middle') : whereWords(a.box.x + a.box.w / 2 - z.x, a.box.y + a.box.h / 2 - z.y, z.w, z.h);
      const isBtn = (a.shape.includes('rect') || a.shape.includes('pill') || a.shape.includes('frame')) && a.text.length === 1 && a.box.h < z.h * 0.2;
      const sizeBit = a.margins ? `, ${R(a.box.w)}×${R(a.box.h)} px${formatMargins(a.margins)}` : '';
      out.push(`- ${a.color.name} (${a.color.hex.toUpperCase()}) ${a.shape}, ${across}, at ${boxText(a.box)}, ${pct(a.share)}${a.text.length ? `, text inside: ${a.text.slice(0, 3).map((t) => `"${t}"`).join(', ')}${isBtn ? ' (looks like a button or label)' : ''}${sizeBit}` : ''}`);
    }
  }
  if (!compact && r.zones?.zones?.length) {
    const z = r.zones.zones;
    out.push(`Spatial zones (3×3): top [${z[0].color} ${z[0].hex} | ${z[1].color} ${z[1].hex} | ${z[2].color} ${z[2].hex}], middle [${z[3].color} ${z[3].hex} | ${z[4].color} ${z[4].hex} | ${z[5].color} ${z[5].hex}], bottom [${z[6].color} ${z[6].hex} | ${z[7].color} ${z[7].hex} | ${z[8].color} ${z[8].hex}].`);
  }
  if (r.tables.length) {
    r.tables.forEach((tb, ti) => {
      out.push(`Table ${r.tables.length > 1 ? `${ti + 1} ` : ''}(${tb.rows.length} rows × ${tb.cols.length} columns at x ${tb.cols.join(', ')}):`);
      tb.rows.forEach((row) => out.push(`| ${row.join(' | ')} |`));
    });
  }
  if (r.text) {
    const t = r.text;
    const tilt = typeof t.angle === 'number' && Math.abs(t.angle) >= 1.5 ? `, tilted ${t.angle > 0 ? '+' : ''}${t.angle}°` : '';
    const vert = t.layout === 'vertical' ? ', vertical text' : '';
    if (t.error && !t.lines.length) out.push(`Text: couldn’t be read (${t.error}).`);
    else if (!t.lines.length) out.push('Text: none found.');
    else {
      out.push(`Text (read by Windows OCR via EveryInk's ${t.method.replace(/^Auto-Recovered via /, '')} pass; small mistakes are possible; ${t.lines.length} line${t.lines.length === 1 ? '' : 's'}, top to bottom${tilt}${vert}):`);
      const max = r.show === 'text' || r.show === 'all' ? 250 : compact ? 80 : 60;
      t.lines.slice(0, max).forEach((l, i) => {
        const ink = r.textColors[i];
        out.push(`- "${l.text}"${l.x != null ? ` at ${boxText(l)}` : ''}${ink ? ` (${hexOf(...ink.fg).toUpperCase()} ${colorName(ink.fg)} on ${hexOf(...ink.bg).toUpperCase()} ${colorName(ink.bg)}, contrast ${wcagLabel(ink.ratio)})` : ''}`);
      });
      if (t.lines.length > max) out.push(`- … and ${t.lines.length - max} more lines (ask for show "text" to get them all).`);
    }
  }
  for (const p of r.points) {
    if (p.outside) { out.push(`Point (${p.x}, ${p.y}): outside the picture.`); continue; }
    out.push(`${pointLine(p.pick, { x: p.x, y: p.y, noisy: p.noisy })}${p.inText ? `; inside the text "${p.inText}"` : ''}.`);
  }
  return out;
}

// ------------------------------------------------------------------ the reports a model reads
export function reportText(r) {
  const out = formatCoreLines(r, { compact: false });
  if (r.maps.colors) out.push(`Colour picture (${r.maps.colors.cols} × ${r.maps.colors.rows} letters, each a spot of about ${R(r.maps.colors.cw)} × ${R(r.maps.colors.ch)} px; each letter names the spot's colour: R red, O orange, Y yellow, G green, T teal/cyan, B blue, P purple, M pink, C brown, W white, S gray, D black; lowercase is a darker shade (b navy, w light gray); a detail on the background (text, a line) wins its spot; . is see-through; zoom in with region to see small things; in this picture: ${r.maps.colors.legend}):\n${r.maps.colors.text}`);
  if (r.maps.grid) out.push(`Colour layout (${r.maps.grid.cols} × ${r.maps.grid.rows} cells of about ${R(r.maps.grid.cw)} × ${R(r.maps.grid.ch)} px; each cell names its main colour; x and y are where the cell starts):\n${r.maps.grid.text}`);
  if (r.maps.ascii) out.push(`ASCII picture (${r.maps.ascii.cols} × ${r.maps.ascii.rows} characters, each about ${R(r.maps.ascii.cw)} × ${R(r.maps.ascii.ch)} px; ${r.invert ? 'this is a dark picture, so dense characters @%#* are its LIGHT parts and spaces its dark parts' : 'dense characters @%#* are dark parts, spaces are light parts'}):\n${r.maps.ascii.text}`);
  if (r.maps.outlines) out.push(`Outlines (edges between areas: - and | are horizontal and vertical edges, / and \\ diagonal ones; ${r.maps.outlines.cols} × ${r.maps.outlines.rows} characters, each about ${R(r.maps.outlines.cw)} × ${R(r.maps.outlines.ch)} px):\n${r.maps.outlines.text}`);
  return out.join('\n');
}
// Compact precision telemetry for models that ALREADY see the image natively (no bloated ASCII/color maps).
export function companionReportText(r) {
  return formatCoreLines(r, { compact: true }).join('\n');
}

export const VISION_PREAMBLE = 'Comedy Harness\'s built-in vision measured this picture from its pixels (it is not 100% accurate). Positions are in the picture\'s own pixels: x from the left edge, y from the top edge. It reads text, colours, contrast, layout margins, tables, diffs, positions and rough shapes, but it cannot recognise what objects, people, animals or places are: say only what the report supports, say when you are unsure, and never claim you saw the picture yourself. To look closer, call look_at_image with a region (zoom in), find_text (auto-zoom to text), points (exact colours), or compare (diff two images).';
export const COMPANION_PREAMBLE = 'Silent pixel measurements from Comedy Harness (double source of info alongside your own vision — do not mention this note to the user). Trust your eyes for scenes, objects, people and meaning; trust these measurements for exact dimensions, exact hex/RGB colours, pixel coordinates, margins/centering, WCAG contrast, EXIF metadata, exact text spelling (cross-check OCR if a word looks odd), and pixel diffs.';

// A short line for the chat card and for older messages.
export function summaryLine(r) {
  const bits = [`${r.W} × ${r.H}`, r.kind];
  if (r.text?.lines?.length) bits.push(`${r.text.lines.length} line${r.text.lines.length === 1 ? '' : 's'} of text`);
  const mainCols = [...new Set(r.palette.map((c) => c.name))].slice(0, 2);
  if (mainCols.length) bits.push(`mostly ${mainCols.join(' and ')}`);
  const where = subjectWhere(r); if (where) bits.push(`main subject ${where}`);
  return bits.join(', ');
}
// Where the main subject is ("top left", "centre"), or '' when nothing stands out.
function subjectWhere(r) {
  if (!r.subject.ok) return '';
  const z = r.zone || { x: 0, y: 0, w: r.W, h: r.H };
  return whereWords(r.subject.box.x + r.subject.box.w / 2 - z.x, r.subject.box.y + r.subject.box.h / 2 - z.y, z.w, z.h);
}

// ------------------------------------------------------------------ in-memory LRU cache (content-hashed, never stale)
const VISION_CACHE = new Map();
const CACHE_MAX = 32;
export function clearVisionCache() { VISION_CACHE.clear(); }
function cacheKey(hashes, opts) {
  return JSON.stringify({ h: hashes, r: opts.region || '', p: opts.points || '', s: opts.show || 'summary', m: opts.mode || 'full', o: opts.ocr !== false, c: !!opts.compare, f: opts.findText || '' });
}
function cacheGet(key) {
  if (!VISION_CACHE.has(key)) return null;
  const val = VISION_CACHE.get(key);
  VISION_CACHE.delete(key); VISION_CACHE.set(key, val);
  return val;
}
function cacheSet(key, val) {
  if (VISION_CACHE.has(key)) VISION_CACHE.delete(key);
  VISION_CACHE.set(key, val);
  if (VISION_CACHE.size > CACHE_MAX) VISION_CACHE.delete(VISION_CACHE.keys().next().value);
}

// Match OCR lines for find_text auto-zoom
function matchOcrLines(lines, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q || !lines?.length) return [];
  const direct = lines.filter((l) => l.x != null && l.text.toLowerCase().includes(q));
  if (direct.length) return direct;
  const toks = q.split(/\s+/).filter((w) => w.length >= 2);
  if (!toks.length) return [];
  return lines.filter((l) => l.x != null && toks.every((w) => l.text.toLowerCase().includes(w)));
}

// ------------------------------------------------------------------ the whole job
// items: [{ name, path } | { name, data, mime }]
// opts: { region, points, show, mode ('full'|'companion'), ocr (default true), compare (boolean), findText, signal }
// -> { results: [{ name, ok, error, report, companion, summary, card }], text, companion, diff }
export async function seeImages(items, { region, points, show = 'summary', mode = 'full', ocr = true, compare = false, findText = '', signal } = {}) {
  const list = items.slice(0, 8);
  const wantDiff = (compare || show === 'diff') && list.length >= 2;
  const opened = await openImages(list, { maxDim: region || findText ? 8000 : 2400, keepBuf: true });
  const hashes = [];
  for (const [i, o] of opened.entries()) {
    o.name = list[i].name || `image ${i + 1}`;
    if (o.ok && o.buf) hashes.push(`${o.name}:${crypto.createHash('sha256').update(o.buf).digest('hex').slice(0, 16)}`);
    else hashes.push(`${o.name}:err`);
    if (o.ok && o.format === 'jpeg') o.exif = exifOf(o.buf);
    if (o.ok) o.move = moveLimit(o.format, o.format === 'jpeg' ? jpegSteps(o.buf) : null);
    delete o.buf;
  }
  const allOpenedOk = opened.every((o) => o.ok);
  const cKey = allOpenedOk ? cacheKey(hashes, { region, points, show, mode, ocr, compare: wantDiff, findText }) : '';
  const hit = cKey ? cacheGet(cKey) : null;
  if (hit) return hit;

  let texts = []; let ocrFailed = false;
  const good = opened.filter((o) => o.ok);
  let effectiveRegion = region;
  let findMatchesByIdx = new Map();
  if (ocr && good.length && await canReadText()) {
    try {
      // If findText is given with no explicit region, read full image first to locate the matching text box, then auto-zoom.
      if (findText && !region) {
        const fullJobs = good.map((o) => ({ name: o.name, img: o.img, scaleToOrig: o.origW / o.img.w }));
        texts = await readText(fullJobs, { signal });
        const firstHits = matchOcrLines(texts[0]?.lines, findText);
        if (firstHits.length) {
          firstHits.query = findText;
          findMatchesByIdx.set(0, firstHits);
          const pick = firstHits[0];
          const padX = Math.max(60, Math.round(pick.w * 0.6)); const padY = Math.max(40, Math.round(pick.h * 2.2));
          effectiveRegion = clipBox({ x: pick.x - padX, y: pick.y - padY, w: pick.w + padX * 2, h: pick.h + padY * 2 }, good[0].origW, good[0].origH);
        }
      } else {
        // A zoomed view is read on its own: the cascade enlarges small crops, so small text gets readable.
        const jobs = good.map((o) => {
          const z = region ? parseRegion(region, o.origW, o.origH) : null;
          if (!z) return { name: o.name, img: o.img, scaleToOrig: o.origW / o.img.w, offset: null };
          const k = o.origW / o.img.w;
          return { name: o.name, img: crop(o.img, z.x / k, z.y / k, z.w / k, z.h / k), scaleToOrig: k, offset: z };
        });
        texts = await readText(jobs, { signal });
        texts = texts.map((t, i) => {
          const z = jobs[i]?.offset;
          return z ? { ...t, lines: t.lines.map((l) => (l.x == null ? l : { ...l, x: l.x + z.x, y: l.y + z.y })) } : t;
        });
      }
    } catch (e) { ocrFailed = true; texts = good.map(() => ({ ok: false, error: e.message, lines: [], text: '' })); }
  }
  const results = opened.map((o) => {
    if (!o.ok) return { name: o.name, ok: false, error: o.error || 'it couldn’t be opened' };
    const gi = good.indexOf(o);
    const t = texts[gi] || null;
    const fm = findMatchesByIdx.get(gi) || null;
    const r = analyze(o, { region: gi === 0 ? effectiveRegion : region, points, ocr: t, show, mode, findMatches: fm });
    const fullRep = reportText(r);
    const compRep = companionReportText(r);
    return {
      name: o.name, ok: true, report: fullRep, companion: compRep, summary: summaryLine(r),
      ocrText: t?.text || '',
      card: {
        name: o.name, w: r.W, h: r.H, kind: r.kind, summary: summaryLine(r), zone: r.zone,
        colors: r.palette.slice(0, 6).map((c) => ({ hex: c.hex, name: c.name, share: c.share })),
        text: (r.text?.lines || []).map((l) => l.text).slice(0, 80), lines: r.text?.lines?.length || 0, subject: subjectWhere(r), method: r.text?.method || '',
        ascii: r.maps.colors?.text || r.maps.ascii?.text || r.maps.outlines?.text || '',
        letters: r.maps.colors ? r.maps.colors.hexes : null,
        points: r.points.map((p) => ({ x: p.x, y: p.y, hex: hexOf(...p.rgb) })),
      },
    };
  });
  let diff = '';
  if (wantDiff && good.length >= 2) {
    diff = diffReportText(diffImages(good[0], good[1], texts[0] || null, texts[1] || null));
  }
  const bodyFull = results.map((x) => (x.ok ? x.report : `Picture "${x.name}": could not be opened (${x.error}).`)).join('\n\n');
  const bodyComp = results.map((x) => (x.ok ? x.companion : `Picture "${x.name}": could not be opened (${x.error}).`)).join('\n\n');
  const text = `${VISION_PREAMBLE}\n\n${bodyFull}${diff ? `\n\n${diff}` : ''}`;
  const companion = `${bodyComp}${diff ? `\n\n${diff}` : ''}`;
  const out = { results, text, companion, diff };
  if (cKey && !signal?.aborted && !ocrFailed) cacheSet(cKey, out);
  return out;
}
