// Built-in vision, part 4: looking at a picture for a model that cannot see. Everything is measured from the
// pixels and written as text with positions in the picture's own pixels (x from the left edge, y from the top):
//   picture details and light (EveryInk's Picture details and Histogram), the background (EveryInk's background
//   remover scan), the main subject (EveryInk's classic subject detector: saliency, Otsu, largest pieces),
//   colours (EveryInk's palette), the text with where each line is (EveryInk's OCR cascade, see ocr.js),
//   areas and shapes, a colour layout grid (EveryInk's pixel values), an ASCII picture with pixel rulers
//   (EveryInk's Picture to ASCII art), outlines (EveryInk's edge detection), camera details (EveryInk's EXIF viewer),
//   exact colours at points (EveryInk's colour picker), and zooming into a region (EveryInk's crop).
// It cannot tell what an object, person or animal is; the report says so, so a model does not guess.
import { openImages, resizeImage, crop, toGray, sobel, gaussianBlur, luma } from './image.js';
import { paletteOf, medianCut, medianCutPixels, refinePalette, colorCounts, colorName, colorKind, colorFormats, hexOf, rgbToLab, redmean, backgroundOf, moodTags, contrastRatio } from './colors.js';
import { readText } from './ocr.js';

const pct = (x) => `${Math.max(x > 0 ? 1 : 0, Math.round(x * 100))}%`;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const R = Math.round;

// ------------------------------------------------------------------ small helpers
function nearestResize(img, dw, dh) {
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) { const sy = Math.min(img.h - 1, Math.floor((y + 0.5) * img.h / dh)); for (let x = 0; x < dw; x++) { const sx = Math.min(img.w - 1, Math.floor((x + 0.5) * img.w / dw)); out.set(img.data.subarray((sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4), (y * dw + x) * 4); } }
  return { w: dw, h: dh, data: out };
}
const fit = (img, max) => { const big = Math.max(img.w, img.h); return big <= max ? img : resizeImage(img, img.w * max / big, img.h * max / big); };
function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }
// EveryInk's niceRatio
function ratioOf(w, h) {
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

// ------------------------------------------------------------------ EXIF (EveryInk's EXIF viewer, the parts that tell about a photo)
export function exifOf(buf) {
  try {
    if (!buf || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let p = 2;
    while (p + 4 < buf.length && buf[p] === 0xff) {
      const marker = buf[p + 1]; const len = buf.readUInt16BE(p + 2);
      if (marker === 0xe1 && buf.toString('latin1', p + 4, p + 10) === 'Exif\u0000\u0000') {
        const t = p + 10; const le = buf.toString('latin1', t, t + 2) === 'II';
        const u16 = (o) => (le ? buf.readUInt16LE(t + o) : buf.readUInt16BE(t + o)); const u32 = (o) => (le ? buf.readUInt32LE(t + o) : buf.readUInt32BE(t + o));
        const out = {};
        const ifd = (off, want) => {
          const n = u16(off);
          for (let i = 0; i < n; i++) {
            const e = off + 2 + i * 12; const tag = u16(e); const type = u16(e + 2); const cnt = u32(e + 4);
            if (!(tag in want)) continue;
            if (type === 2) { const at = cnt > 4 ? u32(e + 8) : e + 8; out[want[tag]] = buf.toString('latin1', t + at, t + at + cnt).replace(/\u0000+$/, '').trim(); }
            else if (type === 3) out[want[tag]] = u16(e + 8);
            else if (type === 4) out[want[tag]] = u32(e + 8);
          }
        };
        const ifd0 = u32(4);
        ifd(ifd0, { 0x010f: 'make', 0x0110: 'model', 0x0132: 'date', 0x0112: 'orientation', 0x8769: 'exifIfd', 0x8825: 'gps', 0x0131: 'software' });
        if (out.exifIfd) ifd(out.exifIfd, { 0x9003: 'taken' });
        delete out.exifIfd;
        return Object.keys(out).length ? out : null;
      }
      if (marker === 0xda) break;
      p += 2 + len;
    }
  } catch { /* a broken EXIF block is just left out */ }
  return null;
}

// ------------------------------------------------------------------ measurements
function lightOf(A) {
  const d = A.data; const L = []; let sat = 0; let n = 0; let transparent = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) { transparent++; continue; }
    const mx = Math.max(d[i], d[i + 1], d[i + 2]); const mn = Math.min(d[i], d[i + 1], d[i + 2]);
    L.push(luma(d[i], d[i + 1], d[i + 2])); sat += mx ? (mx - mn) / mx : 0; n++;
  }
  if (!n) return { empty: true, transparent: 1 };
  const mean = L.reduce((a, v) => a + v, 0) / n; const std = Math.sqrt(L.reduce((a, v) => a + (v - mean) ** 2, 0) / n);
  const sorted = Float32Array.from(L).sort();
  return { mean: mean / 255, std: std / 255, dark: sorted[Math.floor(n * 0.02)] / 255, bright: sorted[Math.floor(n * 0.98)] / 255, sat: sat / n, transparent: transparent / (n + transparent) };
}
// Variance of the Laplacian: how crisp the picture is.
function sharpnessOf(G) {
  const { w, h, g } = G; let s = 0; let s2 = 0; let n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const v = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; s += v; s2 += v * v; n++; }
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
function boxBlur(a, w, h, size) {
  const r = Math.floor(size / 2); const tmp = new Float32Array(a.length); const out = new Float32Array(a.length);
  for (let y = 0; y < h; y++) { let s = 0; let n = 0; for (let x = -r; x <= r; x++) if (x >= 0 && x < w) { s += a[y * w + x]; n++; } for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; const xo = x - r; const xi = x + r + 1; if (xo >= 0) { s -= a[y * w + xo]; n--; } if (xi < w) { s += a[y * w + xi]; n++; } } }
  for (let x = 0; x < w; x++) { let s = 0; let n = 0; for (let y = -r; y <= r; y++) if (y >= 0 && y < h) { s += tmp[y * w + x]; n++; } for (let y = 0; y < h; y++) { out[y * w + x] = s / n; const yo = y - r; const yi = y + r + 1; if (yo >= 0) { s -= tmp[yo * w + x]; n--; } if (yi < h) { s += tmp[yi * w + x]; n++; } } }
  return out;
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
  const local = boxBlur(gl.g, w, h, Math.max(5, Math.floor(Math.min(w, h) / 8)));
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
  const subjColors = refinePalette(medianCutPixels(inside, 3), { data: flat });
  return { ok: true, share: area / opaqueN, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, colors: subjColors.map((c) => ({ ...c, share: c.count / inside.length })), clarity: sep > 0.45 ? 'clear' : sep > 0.28 ? 'fairly clear' : 'unsure', mask: fg };
}

// ---- areas and shapes: flat regions of one colour, with their boxes (for screenshots, logos, drawings)
function regionsOf(Q, palette) {
  const { w, h, data: d } = Q; const n = w * h; const idx = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const p = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]; let bi = 0; let bd = Infinity; palette.forEach((c, j) => { const dd = redmean(p, c.rgb); if (dd < bd) { bd = dd; bi = j; } }); idx[i] = d[i * 4 + 3] < 128 ? 255 : bi; }
  const seen = new Uint8Array(n); const out = []; const stack = [];
  for (let i = 0; i < n; i++) {
    if (seen[i] || idx[i] === 255) continue;
    const c = idx[i]; let size = 0; let x0 = w; let y0 = h; let x1 = 0; let y1 = 0; let edge = false;
    seen[i] = 1; stack.push(i);
    while (stack.length) {
      const p = stack.pop(); size++; const x = p % w; const y = (p - x) / w;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && !seen[q] && idx[q] === c) { seen[q] = 1; stack.push(q); }
    }
    if (size >= n * 0.006) out.push({ color: palette[c], size, share: size / n, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, edge, fill: size / ((x1 - x0 + 1) * (y1 - y0 + 1)) });
  }
  return out.sort((a, b) => b.size - a.size);
}
function shapeWord(r, qw, qh) {
  const { w, h } = r.box; const ar = w / h;
  if (h <= Math.max(2, qh * 0.02) && w > qw * 0.2) return 'horizontal line or bar';
  if (w <= Math.max(2, qw * 0.02) && h > qh * 0.2) return 'vertical line or bar';
  if (r.fill >= 0.88) return ar > 0.85 && ar < 1.18 ? 'square' : ar >= 4 ? 'long horizontal bar' : ar <= 0.25 ? 'tall vertical bar' : 'rectangle';
  if (r.fill >= 0.68 && r.fill < 0.88 && ar > 0.8 && ar < 1.25) return 'circle or rounded square';
  if (r.fill >= 0.68 && r.fill < 0.88) return 'rounded rectangle or oval';
  if (r.fill >= 0.4 && r.fill < 0.6 && ar > 0.6 && ar < 1.6) return 'triangle or diamond-like shape';
  return r.fill < 0.25 ? 'thin outline or scattered marks' : 'irregular shape';
}

// ---- text and background colour of a line of text
function inkOf(img, b, toImg) {
  const x0 = clamp(Math.floor(b.x / toImg), 0, img.w - 1); const y0 = clamp(Math.floor(b.y / toImg), 0, img.h - 1);
  const x1 = clamp(Math.ceil((b.x + b.w) / toImg), x0 + 1, img.w); const y1 = clamp(Math.ceil((b.y + b.h) / toImg), y0 + 1, img.h);
  const px = []; const step = Math.max(1, Math.floor(Math.sqrt((x1 - x0) * (y1 - y0) / 4000)));
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) { const i = (y * img.w + x) * 4; if (img.data[i + 3] > 127) px.push([img.data[i], img.data[i + 1], img.data[i + 2]]); }
  if (px.length < 4) return null;
  const buckets = new Map(); for (const p of px) { const k = ((p[0] >> 4) << 8) | ((p[1] >> 4) << 4) | (p[2] >> 4); const b = buckets.get(k) || [0, 0, 0, 0]; b[0] += p[0]; b[1] += p[1]; b[2] += p[2]; b[3]++; buckets.set(k, b); }
  const top = [...buckets.values()].sort((a, b) => b[3] - a[3])[0]; const bg = [R(top[0] / top[3]), R(top[1] / top[3]), R(top[2] / top[3])];
  const far = px.map((p) => [redmean(p, bg), p]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(1, Math.floor(px.length * 0.12)));
  const fg = [0, 1, 2].map((c) => R(far.reduce((a, x) => a + x[1][c], 0) / far.length));
  return redmean(fg, bg) < 20 ? null : { fg, bg };
}

// ---- ASCII picture (EveryInk's Picture to ASCII art) and outlines (EveryInk's edge detection)
const RAMP = '@%#*+=-:. ';
function asciiOf(img, cols, { invert, W, H, ox = 0, oy = 0 }) {
  const rows = Math.max(2, Math.round(cols * img.h / img.w * 0.5));
  const small = resizeImage(img, cols, rows, 'box'); const d = small.data; const lines = [];
  const ls = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) ls.push(luma(d[i], d[i + 1], d[i + 2]) / 255);
  ls.sort((a, b) => a - b); const lo = ls[Math.floor((ls.length - 1) * 0.02)] ?? 0; const hi = ls[Math.floor((ls.length - 1) * 0.98)] ?? 1; const span = hi - lo > 0.08 ? hi - lo : 1;
  for (let y = 0; y < rows; y++) {
    let s = '';
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4; let l = luma(d[i], d[i + 1], d[i + 2]) / 255; if (d[i + 3] < 128) l = invert ? lo : hi;
      l = span < 1 ? clamp((l - lo) / span, 0, 1) : l;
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
// Colour map (EveryInk's Image to pixel art): a low-resolution grid, each cell the palette colour most of its pixels
// are closest to, written as that colour's letter.
function colorMapOf(img, palette, cols, { W, H, ox = 0, oy = 0 }) {
  const rows = Math.max(2, Math.round(cols * img.h / img.w * 0.5));
  const pal = palette.slice(0, 12); const letters = 'ABCDEFGHJKLM';
  const cw = img.w / cols; const ch = img.h / rows; const lines = []; const used = new Set();
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(c * cw); const x1 = Math.max(x0 + 1, Math.floor((c + 1) * cw)); const y0 = Math.floor(r * ch); const y1 = Math.max(y0 + 1, Math.floor((r + 1) * ch));
      const votes = new Array(pal.length).fill(0); let clear = 0; const step = Math.max(1, Math.floor(Math.sqrt((x1 - x0) * (y1 - y0) / 400)));
      for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
        const i = (y * img.w + x) * 4; if (img.data[i + 3] < 128) { clear++; continue; }
        const p = [img.data[i], img.data[i + 1], img.data[i + 2]]; let bi = 0; let bd = Infinity;
        for (let j = 0; j < pal.length; j++) { const dd = redmean(p, pal[j].rgb); if (dd < bd) { bd = dd; bi = j; } }
        votes[bi]++;
      }
      const best = votes.indexOf(Math.max(...votes));
      if (clear > votes[best]) line += '.'; else { line += letters[best]; used.add(best); }
    }
    lines.push(line);
  }
  const legend = [...used].sort((a, b) => a - b).map((j) => `${letters[j]} = ${pal[j].name} ${pal[j].hex.toUpperCase()}`).join(', ');
  return { ...ruled(lines, cols, rows, W, H, ox, oy), legend };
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
// "x,y,w,h" in pixels, an object, or words: "top half", "bottom-right", "centre", "left third"…
export function parseRegion(region, W, H) {
  if (region == null || region === '') return null;
  if (typeof region === 'object') { const { x = 0, y = 0, w, h, width, height } = region; return clipBox({ x: +x, y: +y, w: +(w ?? width), h: +(h ?? height) }, W, H); }
  const s = String(region).toLowerCase().trim();
  const nums = s.match(/-?\d+(?:\.\d+)?/g);
  if (nums && nums.length >= 4 && !/\b(half|third|quarter|top|bottom|left|right|cent(er|re)|middle)\b/.test(s)) return clipBox({ x: +nums[0], y: +nums[1], w: +nums[2], h: +nums[3] }, W, H);
  let x0 = 0; let x1 = 1; let y0 = 0; let y1 = 1;
  const part = /third/.test(s) ? 1 / 3 : /quarter/.test(s) ? 0.25 : 0.5;
  if (/\btop\b|upper/.test(s)) y1 = part; if (/\bbottom\b|lower/.test(s)) y0 = 1 - part;
  if (/\bleft\b/.test(s)) x1 = part; if (/\bright\b/.test(s)) x0 = 1 - part;
  if (/\b(cent(er|re)|middle)\b/.test(s) && x0 === 0 && x1 === 1 && y0 === 0 && y1 === 1) { x0 = 0.25; x1 = 0.75; y0 = 0.25; y1 = 0.75; }
  if (x0 === 0 && x1 === 1 && y0 === 0 && y1 === 1) return null;
  return clipBox({ x: x0 * W, y: y0 * H, w: (x1 - x0) * W, h: (y1 - y0) * H }, W, H);
}
function clipBox(b, W, H) {
  if (![b.x, b.y, b.w, b.h].every(Number.isFinite) || b.w <= 0 || b.h <= 0) return null;
  const x = clamp(R(b.x), 0, W - 1); const y = clamp(R(b.y), 0, H - 1);
  return { x, y, w: clamp(R(b.w), 1, W - x), h: clamp(R(b.h), 1, H - y) };
}
export function parsePoints(points) {
  if (!points) return [];
  const list = Array.isArray(points) ? points.map((p) => (Array.isArray(p) ? p : typeof p === 'object' ? [p.x, p.y] : String(p).match(/-?\d+(?:\.\d+)?/g))) : String(points).split(/[;|]|\)\s*,?\s*\(/).map((p) => p.match(/-?\d+(?:\.\d+)?/g));
  return list.filter((p) => p && p.length >= 2).map((p) => [Number(p[0]), Number(p[1])]).filter((p) => p.every(Number.isFinite)).slice(0, 24);
}

// ------------------------------------------------------------------ one picture
// pic: { name, ok, img, origW, origH, frames, format, bytes, exif }, ocr: the text found (from readText) or null.
export function analyze(pic, { region, points, ocr, show = 'summary' } = {}) {
  const W = pic.origW || pic.img.w; const H = pic.origH || pic.img.h;
  const toImg = W / pic.img.w; // original pixels per pixel of img
  const zone = region ? parseRegion(region, W, H) : null;
  const img = zone ? crop(pic.img, zone.x / toImg, zone.y / toImg, zone.w / toImg, zone.h / toImg) : pic.img;
  const ox = zone?.x || 0; const oy = zone?.y || 0; const VW = zone?.w || W; const VH = zone?.h || H;
  const k = VW / img.w; // view pixels -> original pixels
  // One 800 px working copy; the smaller ones are made from it (shrinking a big photo five times took 2 s).
  const B = fit(img, 800); const A = fit(B, 480); const kA = VW / A.w;
  const light = lightOf(A);
  const counts = colorCounts(img.w * img.h <= 1.5e6 ? img : B, 1);
  const palette = paletteOf(img, { count: 8 });
  const mood = moodTags(img);
  const flat = flatnessOf(nearestResize(img, Math.max(1, R(A.w)), Math.max(1, R(A.h))));
  const sharp = sharpnessOf(toGray(B));
  // background: EveryInk's scan on a 160×160 copy with its own 6-colour palette
  const s160 = nearestResize(img, 160, 160);
  const p8 = medianCut(s160, 8, 1e9).map((c) => ({ rgb: c.rgb, count: c.count, kind: colorKind(c.rgb) }));
  const p6 = []; for (const c of p8) { const near = p6.find((m) => redmean(m.rgb, c.rgb) < 22); if (near) near.count += c.count; else p6.push({ ...c }); }
  const background = backgroundOf(s160, p6.sort((a, b) => b.count - a.count).slice(0, 6));
  const S = fit(B, 200); const subject = subjectOf(S); const kS = VW / S.w;
  // text lines in this view
  const textLines = (ocr?.lines || []).filter((l) => l.x == null || (l.x + l.w / 2 >= ox && l.x + l.w / 2 <= ox + VW && l.y + l.h / 2 >= oy && l.y + l.h / 2 <= oy + VH));
  // areas and shapes (for flat pictures; a photo would just break into noise)
  const qk = Math.min(1, 160 / Math.max(img.w, img.h)); const Q = nearestResize(img, Math.max(1, R(img.w * qk)), Math.max(1, R(img.h * qk))); const kQ = VW / Q.w;
  const regions = flat >= 0.75 ? regionsOf(Q, paletteOf(Q, { count: 10 }).map((c) => ({ rgb: c.rgb, name: c.name, hex: c.hex }))) : [];
  const bgRgb = background.verdict === 'plain' || background.verdict === 'solid' ? background.color.rgb : null;
  // Not the background itself, and not JPEG noise (scattered marks, 1-2 px slivers of a near-background colour).
  const noise = (r) => (r.fill < 0.25 && r.share < 0.05) || (Math.min(r.box.w, r.box.h) <= 2 && r.share < 0.02 && (!bgRgb || redmean(r.color.rgb, bgRgb) < 40));
  const areas = regions.filter((r) => !(r.edge && r.share > 0.25 && bgRgb && redmean(r.color.rgb, bgRgb) < 30) && !noise(r)).slice(0, 10).map((r) => {
    const box = { x: ox + r.box.x * kQ, y: oy + r.box.y * kQ, w: r.box.w * kQ, h: r.box.h * kQ };
    const inside = textLines.filter((l) => l.x != null && l.x >= box.x - 4 && l.y >= box.y - 4 && l.x + l.w <= box.x + box.w + 4 && l.y + l.h <= box.y + box.h + 4).map((l) => l.text);
    return { shape: shapeWord(r, Q.w, Q.h), color: r.color, share: r.share, box, text: inside };
  });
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
  const pointsOut = parsePoints(points).map(([x, y]) => {
    const ix = clamp(Math.floor(x / toImg), 0, pic.img.w - 1); const iy = clamp(Math.floor(y / toImg), 0, pic.img.h - 1);
    const at = (xx, yy) => { const i = (clamp(yy, 0, pic.img.h - 1) * pic.img.w + clamp(xx, 0, pic.img.w - 1)) * 4; return [pic.img.data[i], pic.img.data[i + 1], pic.img.data[i + 2], pic.img.data[i + 3]]; };
    const p = at(ix, iy); const avg = [0, 0, 0]; let c = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = at(ix + dx, iy + dy); avg[0] += q[0]; avg[1] += q[1]; avg[2] += q[2]; c++; }
    const inText = textLines.find((l) => l.x != null && x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h);
    return { x: R(x), y: R(y), rgb: p.slice(0, 3), alpha: p[3], avg: avg.map((v) => R(v / c)), outside: x < 0 || y < 0 || x >= W || y >= H, inText: inText?.text };
  });
  return {
    name: pic.name, W, H, zone, format: pic.format ? pic.format.toUpperCase() : '', bytes: pic.bytes, frames: pic.frames || 1, exif: pic.exif,
    light, unique: counts.unique, uniqueEstimated: img.w * img.h > 1.5e6, palette, mood, flat, sharp, background, kind,
    subject: subject.ok ? { ...subject, box: { x: ox + subject.box.x * kS, y: oy + subject.box.y * kS, w: subject.box.w * kS, h: subject.box.h * kS }, mask: undefined } : subject,
    text: ocr ? { method: ocr.method, lines: textLines, words, error: ocr.error, language: ocr.language } : null,
    textColors: textLines.slice(0, 40).map((l) => (l.x == null ? null : inkOf(pic.img, l, toImg))),
    areas, points: pointsOut, show, invert,
    maps: {
      ascii: ['summary', 'ascii', 'all'].includes(show) ? asciiOf(B, show === 'summary' ? 64 : 100, { invert, W: VW, H: VH, ox, oy }) : null,
      outlines: ['outlines', 'all'].includes(show) ? outlinesOf(B, show === 'all' ? 80 : 100, { W: VW, H: VH, ox, oy }) : null,
      grid: ['grid', 'all'].includes(show) ? gridOf(A, 12, { W: VW, H: VH, ox, oy }) : null,
      colors: ['summary', 'colors', 'grid', 'all'].includes(show) ? colorMapOf(A, palette, show === 'summary' ? 40 : 72, { W: VW, H: VH, ox, oy }) : null,
    },
    k, kA,
  };
}

// ------------------------------------------------------------------ the report a model reads
const colorWords = (rgb) => `${hexOf(...rgb).toUpperCase()} ${colorName(rgb)}`;
export function reportText(r) {
  const out = [];
  const where = r.zone ? ` (zoomed in on x ${span(r.zone.x, r.zone.x + r.zone.w)}, y ${span(r.zone.y, r.zone.y + r.zone.h)} of the ${r.W} × ${r.H} picture)` : '';
  out.push(`Picture "${r.name}"${where}`);
  const facts = [`${r.W} × ${r.H} px (${ratioOf(r.W, r.H)}, ${r.W > r.H ? 'landscape' : r.W < r.H ? 'portrait' : 'square'})`];
  if (r.format) facts.push(r.format);
  if (r.frames > 1) facts.push(`animated, ${r.frames} frames (this is the first frame)`);
  facts.push(r.light.transparent > 0.01 ? `${pct(r.light.transparent)} see-through` : 'no transparency');
  facts.push(`${r.unique.toLocaleString('en-US')}${r.uniqueEstimated ? '+' : ''} different colours`);
  if (!r.zone) out.push(`Details: ${facts.join(', ')}.`);
  out.push(`Looks like: ${r.kind} (a guess from colours, flat areas and text).`);
  if (r.exif) {
    const e = r.exif; const bits = [];
    if (e.make || e.model) bits.push(`camera ${[e.make, e.model].filter(Boolean).join(' ').replace(/^(\S+) \1/i, '$1')}`);
    if (e.taken || e.date) bits.push(`taken ${String(e.taken || e.date).replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')}`);
    if (e.software) bits.push(`edited with ${e.software}`);
    if (e.gps) bits.push('has a GPS location');
    if (bits.length) out.push(`Photo info (EXIF): ${bits.join(', ')}.`);
  }
  if (!r.light.empty) {
    const L = r.light; const sharpWord = r.sharp > 300 ? 'sharp' : r.sharp > 60 ? 'a little soft' : 'blurry or very smooth';
    out.push(`Light: ${L.mean < 0.25 ? 'dark' : L.mean > 0.75 ? 'bright' : 'medium'} overall (average brightness ${pct(L.mean)}), ${L.std > 0.3 ? 'high' : L.std < 0.1 ? 'low' : 'normal'} contrast, ${L.sat < 0.12 ? 'almost no colour (greyscale-like)' : L.sat > 0.5 ? 'very colourful' : 'some colour'}, ${sharpWord}.`);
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
    out.push(`Main subject (what stands out most; ${s.clarity}): ${boxText(b)}, ${whereWords(b.x + b.w / 2 - z.x, b.y + b.h / 2 - z.y, z.w, z.h)}${r.zone ? ' of the view' : ''}, about ${pct(s.share)} of the ${r.zone ? 'view' : 'picture'}; its colours: ${[...new Map(s.colors.filter((c) => c.share >= 0.08).map((c) => [colorName(c.rgb), `${colorName(c.rgb)} ${hexOf(...c.rgb).toUpperCase()}`])).values()].join(', ')}. (Vision cannot tell what it is.)`);
  } else out.push(`Main subject: ${r.subject.reason || 'none found'}.`);
  out.push(`Colours, most used first: ${r.palette.map((c) => `${c.hex.toUpperCase()} ${c.name}${c.css && !c.name.replace(/[ -]/g, '').includes(c.css) ? ` (${c.css})` : ''} ${pct(c.share)}`).join(' · ')}. Mood: ${r.mood.tags.join(', ')}.`);
  if (r.areas.length) {
    out.push('Areas and shapes of one colour (largest first; boxes are rough):');
    const z = r.zone || { x: 0, y: 0, w: r.W, h: r.H };
    for (const a of r.areas) {
      const across = a.box.w >= z.w * 0.9 ? (a.box.y + a.box.h / 2 - z.y < z.h / 3 ? 'across the top' : a.box.y + a.box.h / 2 - z.y > z.h * 2 / 3 ? 'across the bottom' : 'across the middle') : whereWords(a.box.x + a.box.w / 2 - z.x, a.box.y + a.box.h / 2 - z.y, z.w, z.h);
      out.push(`- ${a.color.name} (${a.color.hex.toUpperCase()}) ${a.shape}, ${across}, at ${boxText(a.box)}, ${pct(a.share)}${a.text.length ? `, text inside: ${a.text.slice(0, 3).map((t) => `"${t}"`).join(', ')}${a.shape.includes('rect') && a.text.length === 1 && a.box.h < z.h * 0.2 ? ' (looks like a button or label)' : ''}` : ''}`);
    }
  }
  if (r.text) {
    const t = r.text;
    if (t.error && !t.lines.length) out.push(`Text: could not be read (${t.error}).`);
    else if (!t.lines.length) out.push('Text: none found.');
    else {
      out.push(`Text (read by Windows OCR via EveryInk's ${t.method.replace(/^Auto-Recovered via /, '')} pass; small mistakes are possible; ${t.lines.length} line${t.lines.length === 1 ? '' : 's'}, top to bottom):`);
      const max = r.show === 'text' || r.show === 'all' ? 200 : 60;
      t.lines.slice(0, max).forEach((l, i) => {
        const ink = r.textColors[i];
        out.push(`- "${l.text}"${l.x != null ? ` at ${boxText(l)}` : ''}${ink ? ` (${colorName(ink.fg)} on ${colorName(ink.bg)}${contrastRatio(ink.fg, ink.bg) < 3 ? ', hard to read' : ''})` : ''}`);
      });
      if (t.lines.length > max) out.push(`- … and ${t.lines.length - max} more lines (ask for show "text" to get them all).`);
    }
  }
  for (const p of r.points) {
    if (p.outside) { out.push(`Point (${p.x}, ${p.y}): outside the picture.`); continue; }
    const f = colorFormats(p.rgb);
    out.push(`Point (${p.x}, ${p.y}): ${f.hex.toUpperCase()} ${colorName(p.rgb)} (${f.rgb}, ${f.hsl}${p.alpha < 255 ? `, alpha ${p.alpha}` : ''}); 5×5 average ${hexOf(...p.avg).toUpperCase()}; ${f.textOn} text would be readable on it${p.inText ? `; inside the text "${p.inText}"` : ''}.`);
  }
  if (r.maps.colors) out.push(`Colour map (${r.maps.colors.cols} × ${r.maps.colors.rows} cells, each about ${R(r.maps.colors.cw)} × ${R(r.maps.colors.ch)} px; each letter is the colour most of that cell has, . is see-through; ${r.maps.colors.legend}):\n${r.maps.colors.text}`);
  if (r.maps.grid) out.push(`Colour layout (${r.maps.grid.cols} × ${r.maps.grid.rows} cells of about ${R(r.maps.grid.cw)} × ${R(r.maps.grid.ch)} px; each cell names its main colour; x and y are where the cell starts):\n${r.maps.grid.text}`);
  if (r.maps.ascii) out.push(`ASCII picture (${r.maps.ascii.cols} × ${r.maps.ascii.rows} characters, each about ${R(r.maps.ascii.cw)} × ${R(r.maps.ascii.ch)} px; ${r.invert ? 'this is a dark picture, so dense characters @%#* are its LIGHT parts and spaces its dark parts' : 'dense characters @%#* are dark parts, spaces are light parts'}):\n${r.maps.ascii.text}`);
  if (r.maps.outlines) out.push(`Outlines (edges between areas: - and | are horizontal and vertical edges, / and \\ diagonal ones; ${r.maps.outlines.cols} × ${r.maps.outlines.rows} characters, each about ${R(r.maps.outlines.cw)} × ${R(r.maps.outlines.ch)} px):\n${r.maps.outlines.text}`);
  return out.join('\n');
}
export const VISION_PREAMBLE = 'Comedy Harness\'s built-in vision measured this picture from its pixels (it is not 100% accurate). Positions are in the picture\'s own pixels: x from the left edge, y from the top edge. It reads text, colours, positions and rough shapes, but it cannot recognise what objects, people, animals or places are: say only what the report supports, say when you are unsure, and never claim you saw the picture yourself. To look closer, call look_at_image with a region (zoom in) or points (exact colours).';

// A short line for the chat card and for older messages.
export function summaryLine(r) {
  const bits = [`${r.W} × ${r.H}`, r.kind];
  if (r.text?.lines?.length) bits.push(`${r.text.lines.length} line${r.text.lines.length === 1 ? '' : 's'} of text`);
  bits.push(`mostly ${r.palette.slice(0, 2).map((c) => c.name).join(' and ')}`);
  if (r.subject.ok) { const z = r.zone || { x: 0, y: 0, w: r.W, h: r.H }; bits.push(`main subject ${whereWords(r.subject.box.x + r.subject.box.w / 2 - z.x, r.subject.box.y + r.subject.box.h / 2 - z.y, z.w, z.h)}`); }
  return bits.join(', ');
}

// ------------------------------------------------------------------ the whole job
// items: [{ name, path } | { name, data, mime }]; opts: { region, points, show, ocr (default true) }
// -> { results: [{ name, ok, error, report, summary, card }], text }
export async function seeImages(items, { region, points, show = 'summary', ocr = true, signal } = {}) {
  const list = items.slice(0, 8);
  const opened = await openImages(list, { maxDim: region ? 8000 : 2400, keepBuf: true });
  for (const [i, o] of opened.entries()) {
    o.name = list[i].name || `image ${i + 1}`;
    if (o.ok && o.format === 'jpeg') o.exif = exifOf(o.buf);
    delete o.buf;
  }
  let texts = [];
  const good = opened.filter((o) => o.ok);
  if (ocr && good.length && process.platform === 'win32') {
    try {
      // A zoomed view is read on its own: the cascade enlarges small crops, so small text gets readable.
      const zone = region && good[0] ? parseRegion(region, good[0].origW, good[0].origH) : null;
      const jobs = good.map((o) => {
        if (!zone) return { name: o.name, img: o.img, scaleToOrig: o.origW / o.img.w };
        const k = o.origW / o.img.w;
        return { name: o.name, img: crop(o.img, zone.x / k, zone.y / k, zone.w / k, zone.h / k), scaleToOrig: k, offset: zone };
      });
      texts = await readText(jobs, { signal });
      if (zone) texts = texts.map((t) => ({ ...t, lines: t.lines.map((l) => (l.x == null ? l : { ...l, x: l.x + zone.x, y: l.y + zone.y })) }));
    } catch (e) { texts = good.map(() => ({ ok: false, error: e.message, lines: [], text: '' })); }
  }
  const results = opened.map((o) => {
    if (!o.ok) return { name: o.name, ok: false, error: o.error || 'could not be opened' };
    const t = texts[good.indexOf(o)] || null;
    const r = analyze(o, { region, points, ocr: t, show });
    return {
      name: o.name, ok: true, report: reportText(r), summary: summaryLine(r),
      card: { name: o.name, w: r.W, h: r.H, kind: r.kind, summary: summaryLine(r), zone: r.zone, colors: r.palette.slice(0, 6).map((c) => ({ hex: c.hex, name: c.name, share: c.share })), text: (r.text?.lines || []).map((l) => l.text).slice(0, 80), method: r.text?.method || '', ascii: r.maps.ascii?.text || r.maps.outlines?.text || '', points: r.points.map((p) => ({ x: p.x, y: p.y, hex: hexOf(...p.rgb) })) },
    };
  });
  const text = `${VISION_PREAMBLE}\n\n${results.map((x) => (x.ok ? x.report : `Picture "${x.name}": could not be opened (${x.error}).`)).join('\n\n')}`;
  return { results, text };
}
