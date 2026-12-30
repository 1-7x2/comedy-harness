// The sound picture for models that see pictures (public/plugins/hearing.js): one labelled image of a sound, drawn
// as plain RGBA so the page, the server and the CLI draw the same picture (the page turns it into a JPEG, Node into a
// PNG). Top to bottom:
//   - the waveform (left and right lanes for stereo), with clipping marked in red;
//   - a spectrogram on a log frequency scale (low notes at the bottom; every octave the same height, as on a piano,
//     so the bass gets room and the pitch line reads like a melody), in the magma colour map (dark = quiet, bright =
//     loud; it reads the same in grey), with the frequencies written on the left, a colour scale on the right, the
//     pitch line in cyan and onset ticks along its top;
//   - loudness over time in LUFS (momentary and short-term), with the −14 and −23 references;
//   - the time axis.
// Every label is drawn with a small built-in font, so no fonts or canvas are needed.
import { soundInput, framePower, nextPow2 } from './measure.js';

const fScale = Math.log; const fUnscale = Math.exp; // the spectrogram's frequency axis

// ---- a 5×7 font (rows of 5 bits), drawn at 2× so a picture model reads it after resizing
const G = {
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14],
  4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8],
  8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 17, 31, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [28, 18, 17, 17, 17, 18, 28],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 17, 10, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  s: [0, 0, 14, 16, 14, 1, 30], d: [1, 1, 13, 19, 17, 17, 15], k: [16, 16, 18, 20, 24, 20, 18], z: [0, 0, 31, 2, 4, 8, 31], m: [0, 0, 26, 21, 21, 17, 17],
  '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], ':': [0, 12, 12, 0, 12, 12, 0], '-': [0, 0, 0, 31, 0, 0, 0],
  '+': [0, 4, 4, 31, 4, 4, 0], '/': [0, 1, 2, 4, 8, 16, 0], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8],
  '%': [24, 25, 2, 4, 8, 19, 3], '=': [0, 0, 31, 0, 31, 0, 0], '#': [10, 10, 31, 10, 31, 10, 10], '<': [2, 4, 8, 16, 8, 4, 2],
  '>': [8, 4, 2, 1, 2, 4, 8], ' ': [0, 0, 0, 0, 0, 0, 0],
};
const SCALE = 2; const CW = 6 * SCALE; const CH = 7 * SCALE; // advance and glyph height
const glyphOf = (c) => G[c] || G[String(c).toUpperCase()] || (c === '−' || c === '–' ? G['-'] : c === '·' ? G['.'] : G['#']);
export const textWidth = (s) => String(s).length * CW - SCALE;

// ---- colours
const MAGMA = [[0, 0, 4], [20, 14, 54], [59, 15, 112], [100, 26, 128], [140, 41, 129], [183, 55, 121], [222, 73, 104], [247, 112, 92], [254, 159, 109], [254, 207, 146], [252, 253, 191]];
const MAGMA_LUT = Array.from({ length: 64 }, (_, i) => {
  const x = (i / 63) * 10; const a = Math.min(9, Math.floor(x)); const f = x - a;
  return MAGMA[a].map((v, k) => Math.round(v + (MAGMA[a + 1][k] - v) * f));
});
const BG = [16, 16, 20]; const PANEL = [26, 26, 32]; const AXIS = [150, 150, 160]; const TEXT = [235, 235, 240];
const WAVE = [143, 179, 217]; const CLIP = [255, 59, 59]; const PITCH = [64, 224, 255]; const MOMENTARY = [242, 193, 78]; const SHORT = [255, 255, 255];
const REF = [110, 200, 120];

function canvas(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  const px = (x, y, c, alpha = 1) => {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    if (alpha >= 1) { data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; return; }
    data[i] += (c[0] - data[i]) * alpha; data[i + 1] += (c[1] - data[i + 1]) * alpha; data[i + 2] += (c[2] - data[i + 2]) * alpha; data[i + 3] = 255;
  };
  const rect = (x, y, w, h, c, alpha = 1) => { for (let j = Math.max(0, y | 0); j < Math.min(height, (y + h) | 0); j++) for (let i = Math.max(0, x | 0); i < Math.min(width, (x + w) | 0); i++) px(i, j, c, alpha); };
  const text = (s, x, y, c = TEXT, back = null) => {
    s = String(s);
    if (back) rect(x - 3, y - 3, textWidth(s) + 6, CH + 6, back, 0.82);
    for (let k = 0; k < s.length; k++) {
      const g = glyphOf(s[k]);
      for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (g[r] & (16 >> b)) rect(x + k * CW + b * SCALE, y + r * SCALE, SCALE, SCALE, c);
    }
  };
  const line = (x0, y0, x1, y1, c, thick = 1, alpha = 1) => {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let k = 0; k <= n; k++) { const x = x0 + ((x1 - x0) * k) / n; const y = y0 + ((y1 - y0) * k) / n; rect(Math.round(x - (thick - 1) / 2), Math.round(y - (thick - 1) / 2), thick, thick, c, alpha); }
  };
  rect(0, 0, width, height, BG);
  return { width, height, data, px, rect, text, line };
}

// ---- axes
const NICE_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200];
export function timeLabel(t, step) {
  const neg = t < 0; t = Math.abs(t);
  // as many decimals as the step needs: 0.25 s steps read 0.25, 0.50, 0.75 (not 0.3, 0.5, 0.8)
  const dec = step >= 1 ? 0 : Math.abs(step * 10 - Math.round(step * 10)) < 1e-9 ? 1 : 2;
  const scale = 10 ** dec;
  const r = Math.round(t * scale) / scale;
  if (r >= 60 || step >= 60) { const m = Math.floor(r / 60); const s = Math.max(0, r - m * 60); return `${neg ? '-' : ''}${m}:${s.toFixed(dec).padStart(dec ? 3 + dec : 2, '0')}`; }
  return `${neg ? '-' : ''}${r.toFixed(dec)}s`;
}
const hzLabel = (f) => (f >= 1000 ? `${Math.round((f / 1000) * 10) / 10}k` : `${Math.round(f)}`);
const HZ_MARKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

// The spectrogram's frequency range: 30 Hz (or the band asked for) up to the top of what the file can hold (16 kHz
// at most: above that a picture shows little but hiss).
export function freqRange(sr, band = null) {
  const top = Math.min(16000, sr / 2 - 1);
  const lo = band?.[0] > 0 ? Math.max(10, band[0]) : 30;
  const hi = band?.[1] > 0 ? Math.min(top, band[1]) : top;
  return hi > lo * 1.5 ? [lo, hi] : [Math.max(10, hi / 2), hi];
}

// ---- the picture
// pcm: the sound; m: measureSound's result ({ h, track }); opts: { width, height, offset (seconds added to the time
// labels, for a zoomed-in part), band: [loHz, hiHz] for the spectrogram's range, title (short, uppercase) }.
export function drawSoundPicture(pcm, m, opts = {}) {
  const W = Math.max(640, Math.round(opts.width || 1280)); const H = Math.max(360, Math.round(opts.height || 720));
  const cv = canvas(W, H);
  const { ch, sr, n } = soundInput(pcm);
  const dur = n / sr; const offset = Number(opts.offset) || 0;
  const L = 74; const R = 64; const T = 8; const B = 30;
  const pw = W - L - R; const ph = H - T - B;
  const gap = 6;
  const waveH = Math.round(ph * 0.2); const loudH = Math.round(ph * 0.22); const specH = ph - waveH - loudH - 2 * gap;
  const yWave = T; const ySpec = yWave + waveH + gap; const yLoud = ySpec + specH + gap;
  const xOf = (t) => L + (dur > 0 ? (t / dur) * pw : 0);
  for (const [y, h] of [[yWave, waveH], [ySpec, specH], [yLoud, loudH]]) cv.rect(L, y, pw, h, PANEL);

  // waveform: min and max of each column, per lane
  const lanes = Math.min(2, ch.length || 1);
  const laneH = Math.floor(waveH / lanes);
  for (let c = 0; c < lanes && n; c++) {
    const x = ch[c]; const mid = yWave + c * laneH + laneH / 2; const amp = laneH / 2 - 2;
    cv.line(L, mid, L + pw - 1, mid, AXIS, 1, 0.35);
    for (let col = 0; col < pw; col++) {
      const a = Math.floor((col / pw) * n); const b = Math.max(a + 1, Math.floor(((col + 1) / pw) * n));
      let lo = 1; let hi = -1;
      for (let i = a; i < Math.min(n, b); i++) { const v = x[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi < lo) continue;
      const y0 = mid - Math.min(1, hi) * amp; const y1 = mid - Math.max(-1, lo) * amp;
      cv.rect(L + col, Math.floor(y0), 1, Math.max(1, Math.ceil(y1 - y0)), WAVE);
    }
    if (lanes === 2) cv.text(c ? 'R' : 'L', L - 18, mid - CH / 2, AXIS);
  }
  for (const [a, b] of m?.track?.clip?.events || []) {
    const x0 = xOf(a); const x1 = Math.max(x0 + 2, xOf(b));
    cv.rect(x0, yWave, x1 - x0, waveH, CLIP, 0.35);
    cv.rect(x0, yWave, x1 - x0, 4, CLIP);
  }

  // spectrogram: one column per pixel, each the average of up to 4 frames in its time span
  const [fLo, fHi] = freqRange(sr, opts.band);
  if (n > 32) {
    const span = dur / pw;
    const N = Math.min(nextPow2(n), nextPow2((span > 0.04 ? 4096 : 2048) * Math.max(1, Math.round(sr / 48000))));
    const half = N >> 1;
    const re = new Float64Array(N); const im = new Float64Array(N); const P = new Float64Array(half + 1); const acc = new Float64Array(half + 1);
    // each pixel row: the bins between its lower and upper frequency (or the nearest bin when it is narrower)
    const rows = Array.from({ length: specH }, (_, r) => {
      const m0 = fScale(fLo) + ((fScale(fHi) - fScale(fLo)) * (specH - 1 - r)) / specH;
      const m1 = fScale(fLo) + ((fScale(fHi) - fScale(fLo)) * (specH - r)) / specH;
      const k0 = (fUnscale(m0) * N) / sr; const k1 = (fUnscale(m1) * N) / sr;
      return [Math.max(1, Math.round(k0)), Math.min(half, Math.max(Math.round(k0), Math.round(k1) - 1)), (k0 + k1) / 2];
    });
    const db = new Float32Array(pw * specH);
    let top = -Infinity;
    const perCol = Math.max(1, Math.min(4, Math.round((span * sr) / N)));
    const chUse = ch.slice(0, 2);
    for (let col = 0; col < pw; col++) {
      acc.fill(0);
      for (let k = 0; k < perCol; k++) {
        const centre = Math.round(((col + (k + 0.5) / perCol) / pw) * n);
        const s = centre - half;
        for (const x of chUse) {
          framePower((i) => { const j = s + i; return j >= 0 && j < n ? x[j] : 0; }, N, P, re, im);
          for (let b = 0; b <= half; b++) acc[b] += P[b];
        }
      }
      for (let r = 0; r < specH; r++) {
        const [a, b, mid] = rows[r];
        let v;
        if (b > a) { v = 0; for (let k = a; k <= b; k++) v += acc[k]; v /= b - a + 1; } else { const k = Math.min(half - 1, Math.max(1, Math.floor(mid))); const f = Math.min(1, Math.max(0, mid - k)); v = acc[k] * (1 - f) + acc[k + 1] * f; }
        const d = 10 * Math.log10(v + 1e-20);
        db[r * pw + col] = d;
        if (d > top) top = d;
      }
    }
    for (let r = 0; r < specH; r++) for (let col = 0; col < pw; col++) {
      const q = Math.max(0, Math.min(63, Math.round(((db[r * pw + col] - (top - 80)) / 80) * 63))); // 64 steps of 1.25 dB
      cv.px(L + col, ySpec + r, MAGMA_LUT[q]);
    }
  }
  const yOfHz = (f) => ySpec + specH - ((fScale(f) - fScale(fLo)) / (fScale(fHi) - fScale(fLo))) * specH;
  let lastLabel = Infinity;
  for (const f of HZ_MARKS) {
    if (f < fLo || f > fHi) continue;
    const y = Math.round(yOfHz(f));
    if (lastLabel - y < CH + 4) continue; // too close to the one below
    lastLabel = y;
    cv.rect(L - 6, y, 6, 1, AXIS);
    for (let x = L; x < L + pw; x += 6) cv.rect(x, y, 2, 1, TEXT, 0.25);
    cv.text(hzLabel(f), L - 10 - textWidth(hzLabel(f)), Math.max(ySpec, Math.min(ySpec + specH - CH, y - CH / 2)), AXIS);
  }
  cv.text('Hz', 6, ySpec + 2, AXIS);
  // the pitch line and the onsets
  const tr = m?.track;
  if (tr?.f0) {
    for (let t = 0; t < tr.f0.length; t++) {
      const f = tr.f0[t];
      if (!(f > fLo && f < fHi)) continue;
      const x = xOf(t * tr.frameSec); const y = yOfHz(f);
      cv.rect(x - 1, y - 1, 3, 3, PITCH);
    }
  }
  for (const t of tr?.onsets || []) { const x = Math.round(xOf(t)); cv.rect(x, ySpec, 1, 7, TEXT); }
  // colour scale
  const barX = L + pw + 8; const barW = 12;
  for (let r = 0; r < specH; r++) cv.rect(barX, ySpec + r, barW, 1, MAGMA_LUT[Math.round(((specH - 1 - r) / (specH - 1)) * 63)]);
  for (const d of [0, -20, -40, -60, -80]) {
    const y = ySpec + Math.round((-d / 80) * (specH - 1));
    cv.text(`${d}`, barX + barW + 4, Math.max(ySpec, Math.min(ySpec + specH - CH, y - CH / 2)), AXIS);
  }
  cv.text('dB', barX, ySpec - CH - 2 > yWave + waveH ? ySpec - CH - 2 : ySpec + specH + 2, AXIS);
  cv.text(opts.title || 'SPECTROGRAM (LOG Hz): 0 dB = LOUDEST', L + 6, ySpec + 10, TEXT, [0, 0, 0]);
  if (tr?.f0) { const t = 'PITCH'; const x = L + pw - textWidth(t) - 8; cv.text(t, x, ySpec + 10, PITCH, [0, 0, 0]); }

  // loudness over time
  const lufsTop = 0; const lufsLo = -60;
  const yOfL = (v) => yLoud + ((lufsTop - Math.max(lufsLo, Math.min(lufsTop, v))) / (lufsTop - lufsLo)) * (loudH - 1);
  for (const [v, label] of [[-14, '-14'], [-23, '-23']]) {
    const y = Math.round(yOfL(v));
    for (let x = L; x < L + pw; x += 8) cv.rect(x, y, 4, 1, REF, 0.7);
    cv.text(label, L - 10 - textWidth(label), y - CH / 2, REF);
  }
  cv.text('0', L - 10 - textWidth('0'), yLoud, AXIS);
  cv.text('-60', L - 10 - textWidth('-60'), yLoud + loudH - CH, AXIS);
  cv.text('LUFS', 6, yLoud + Math.round(loudH / 2) - CH / 2, AXIS);
  const curve = (arr, shift, c, thick) => {
    if (!arr?.length) return;
    let prev = null;
    for (let j = 0; j < arr.length; j++) {
      const t = j * 0.1 + shift; if (t > dur) break;
      const v = arr[j];
      if (v <= -70) { prev = null; continue; }
      const p = [xOf(t), yOfL(v)];
      if (prev) cv.line(prev[0], prev[1], p[0], p[1], c, thick); else cv.rect(p[0], p[1], thick, thick, c);
      prev = p;
    }
  };
  curve(tr?.loud?.momentary, 0.2, MOMENTARY, 1);
  curve(tr?.loud?.shortTerm, 1.5, SHORT, 2);
  const lt = 'LOUDNESS: MOMENTARY'; cv.text(lt, L + 6, yLoud + 6, MOMENTARY, [0, 0, 0]);
  cv.text('SHORT-TERM', L + 6 + textWidth(lt) + 14, yLoud + 6, SHORT, [0, 0, 0]);

  // time axis
  const step = NICE_STEPS.find((s) => dur / s <= Math.max(4, Math.floor(pw / 110))) || 1800;
  for (let t = 0; t <= dur + 1e-9; t += step) {
    const x = Math.round(xOf(t));
    cv.rect(x, T + ph, 1, 6, AXIS);
    cv.rect(x, yWave, 1, ph, TEXT, 0.08);
    const lab = timeLabel(t + offset, step);
    cv.text(lab, Math.max(0, Math.min(W - textWidth(lab), x - textWidth(lab) / 2)), T + ph + 9, AXIS);
  }
  return { width: W, height: H, data: cv.data };
}

// Two or more pictures one above the other, each with its name on a strip above it (to compare sounds).
export function stackPictures(pics, names = []) {
  if (!Array.isArray(pics) || !pics.length) return { width: 0, height: 0, data: new Uint8ClampedArray(0) };
  const strip = CH + 10;
  const W = Math.max(...pics.map((p) => p.width));
  const H = pics.reduce((a, p) => a + p.height + strip, 0);
  const cv = canvas(W, H);
  let y = 0;
  pics.forEach((p, i) => {
    cv.rect(0, y, W, strip, [0, 0, 0]);
    cv.text(String(names[i] || `SOUND ${i + 1}`).toUpperCase().slice(0, Math.floor((W - 12) / CW)), 6, y + 5, TEXT); // one case: the font has a few small letters (ms, dB)
    y += strip;
    for (let r = 0; r < p.height; r++) cv.data.set(p.data.subarray(r * p.width * 4, (r + 1) * p.width * 4), ((y + r) * W) * 4);
    y += p.height;
  });
  return { width: W, height: H, data: cv.data };
}

