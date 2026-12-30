// Sound measurements for the hidden hearing plugin (public/plugins/hearing.js). Plain JS with no browser or Node APIs,
// so the page (in a worker), the server and the CLI measure a sound the same way.
//
// What is measured, and the standard each number follows:
//   - loudness: ITU-R BS.1770-4 (K-weighting, 400 ms blocks every 100 ms, absolute gate −70 LUFS, relative gate
//     −10 LU), momentary (400 ms) and short-term (3 s) loudness as in EBU Tech 3341, loudness range as in EBU Tech
//     3342 (3 s windows, relative gate −20 LU, 10th to 95th percentile);
//   - true peak: 4× oversampled (2× from 88.2 kHz), as BS.1770-4 Annex 2 describes; sample peak separately;
//   - clipping: runs of 3 or more samples at full scale (one loud sample is not clipping), and flat tops at a lower
//     peak (clipped, then turned down);
//   - quiet: 50 ms frames under a threshold set from the sound's own loud parts, so a noisy recording isn't "silent";
//   - stereo: correlation (below 0 the channels cancel), what summing to mono loses, balance;
//   - spectrum: share of energy in six bands next to pink noise's (equal energy per octave), centroid, where half and
//     95% of the energy lie, the highest frequency with content and a sharp cut there;
//   - rhythm: onsets from spectral flux, tempo from the onset curve's autocorrelation weighted towards 120 BPM, with a
//     confidence, and "no steady beat" when there is none;
//   - key: Krumhansl–Kessler profiles against the sound's pitch-class energy, with the correlation, and "not tonal" /
//     "not enough different notes" when that is so;
//   - pitch: YIN (de Cheveigné & Kawahara 2002) for one voice at a time; frames that are tonal but have no single
//     pitch count as several notes at once.

export const TAU = Math.PI * 2;
export const toDb = (x) => (x > 1e-12 ? 20 * Math.log10(x) : -240);
export const powDb = (p) => (p > 1e-24 ? 10 * Math.log10(p) : -240);
const round = (x, d = 1) => { const k = 10 ** d; return Math.round(x * k) / k; };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---------------------------------------------------------------- input
// A sound: { channels: [Float32Array…], sampleRate } (or { left, right }). Channels beyond the sixth are left out.
export function soundInput(pcm) {
  const sr = Math.max(1000, Number(pcm?.sampleRate) || 48000);
  let ch = Array.isArray(pcm?.channels) ? pcm.channels.filter((c) => c && c.length >= 0) : [];
  if (!ch.length && pcm?.left) ch = pcm.right && pcm.right !== pcm.left ? [pcm.left, pcm.right] : [pcm.left];
  ch = ch.slice(0, 6);
  const n = ch.length ? Math.min(...ch.map((c) => c.length)) : 0;
  return { ch, sr, n };
}
// One window of a sound, [start, end) in seconds.
export function cutSound(pcm, start = 0, end = Infinity) {
  const { ch, sr, n } = soundInput(pcm);
  const a = clamp(Math.floor((Number(start) || 0) * sr), 0, n);
  const b = clamp(Math.ceil((Number.isFinite(Number(end)) ? Number(end) : n / sr) * sr), a, n);
  return { channels: ch.map((c) => c.subarray(a, b)), sampleRate: sr };
}

// ---------------------------------------------------------------- FFT (radix 2, tables kept per size)
const FFT_TABLES = new Map();
function fftTables(n) {
  let t = FFT_TABLES.get(n);
  if (t) return t;
  const bits = Math.round(Math.log2(n));
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const cos = new Float64Array(n >> 1); const sin = new Float64Array(n >> 1);
  for (let k = 0; k < n >> 1; k++) { cos[k] = Math.cos((TAU * k) / n); sin[k] = Math.sin((TAU * k) / n); }
  t = { rev, cos, sin };
  FFT_TABLES.set(n, t);
  return t;
}
export function fft(re, im) {
  const n = re.length;
  const { rev, cos, sin } = fftTables(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1; const step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j; const b = a + half;
        const c = cos[k]; const s = sin[k];
        const tr = re[b] * c + im[b] * s;
        const ti = im[b] * c - re[b] * s;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}
const HANN = new Map();
export function hann(n) {
  let w = HANN.get(n);
  if (!w) { w = new Float64Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((TAU * i) / n); HANN.set(n, w); }
  return w;
}
export const nextPow2 = (x) => 2 ** Math.ceil(Math.log2(Math.max(2, x)));

// Power spectrum of one windowed frame (bins 0..n/2) into out. get(i) gives sample i of the frame (0 outside).
export function framePower(get, n, out, re = new Float64Array(n), im = new Float64Array(n)) {
  const w = hann(n);
  for (let i = 0; i < n; i++) { re[i] = get(i) * w[i]; im[i] = 0; }
  fft(re, im);
  const norm = 4 / (n * n); // a full-scale sine reads about 1 (Hann's coherent gain is 0.5)
  for (let k = 0; k <= n >> 1; k++) out[k] = (re[k] * re[k] + im[k] * im[k]) * norm;
  return out;
}

// ---------------------------------------------------------------- loudness (ITU-R BS.1770-4)
// The two K-weighting stages at any sample rate, from the filters' analogue parameters (the way libebur128 and FFmpeg
// compute them; at 48 kHz they give the coefficients printed in BS.1770-4).
export function kWeightCoeffs(sr) {
  const fShelf = Math.min(1681.974450955533, sr * 0.45);
  let K = Math.tan((Math.PI * fShelf) / sr);
  let Q = 0.7071752369554196;
  const Vh = 10 ** (3.999843853973347 / 20); const Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const shelf = { b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0], a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  K = Math.tan((Math.PI * Math.min(38.13547087602444, sr * 0.45)) / sr);
  Q = 0.5003270373238773;
  a0 = 1 + K / Q + K * K;
  const highpass = { b: [1, -2, 1], a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  return [shelf, highpass];
}
// The mean square of the K-weighted signal in each 100 ms step (BS.1770's blocks are built from these).
export function kSteps(x, sr) {
  const step = Math.max(1, Math.round(sr / 10));
  const steps = Math.floor(x.length / step);
  const out = new Float64Array(steps);
  const [s, h] = kWeightCoeffs(sr);
  const [b0, b1, b2] = s.b; const [, a1, a2] = s.a;
  const [c0, c1, c2] = h.b; const [, d1, d2] = h.a;
  let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0; let w1 = 0; let w2 = 0; let z1 = 0; let z2 = 0;
  let i = 0;
  for (let k = 0; k < steps; k++) {
    let acc = 0;
    for (const end = i + step; i < end; i++) {
      const v = x[i];
      const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y;
      const z = c0 * y + c1 * w1 + c2 * w2 - d1 * z1 - d2 * z2;
      w2 = w1; w1 = y; z2 = z1; z1 = z;
      acc += z * z;
    }
    out[k] = acc / step;
  }
  return out;
}
// Channel weights: L, R, C 1.0; LFE left out; surrounds 1.41 (5.1 in the usual L R C LFE Ls Rs order).
const channelWeights = (count) => (count === 6 ? [1, 1, 1, 0, 1.41, 1.41] : Array.from({ length: count }, () => 1));
const LUFS = (p) => (p > 0 ? -0.691 + 10 * Math.log10(p) : -Infinity);

// Loudness of a whole sound: integrated (gated), the range, momentary and short-term curves (one value per 100 ms).
export function loudness(ch, sr) {
  const steps = ch.map((x) => kSteps(x, sr));
  const g = channelWeights(ch.length);
  const S = steps.length ? steps[0].length : 0;
  const sum = new Float64Array(S); // weighted channel sum per step
  for (let c = 0; c < steps.length; c++) for (let k = 0; k < S; k++) sum[k] += g[c] * steps[c][k];
  const prefix = new Float64Array(S + 1);
  for (let k = 0; k < S; k++) prefix[k + 1] = prefix[k] + sum[k];
  const windowed = (len) => { const out = new Float64Array(Math.max(0, S - len + 1)); for (let j = 0; j < out.length; j++) out[j] = (prefix[j + len] - prefix[j]) / len; return out; };
  const mBlocks = windowed(4); // 400 ms, every 100 ms (75% overlap)
  const sBlocks = windowed(30); // 3 s
  const gated = (blocks, relative) => {
    let p = 0; let count = 0;
    for (const b of blocks) if (LUFS(b) > -70) { p += b; count++; }
    if (!count) return null;
    const gate = LUFS(p / count) + relative;
    return { gate, keep: [...blocks].filter((b) => LUFS(b) > -70 && LUFS(b) > gate) };
  };
  let integrated = null;
  const gi = gated(mBlocks, -10);
  if (gi?.keep.length) integrated = LUFS(gi.keep.reduce((a, b) => a + b, 0) / gi.keep.length);
  let lra = null;
  const gs = gated(sBlocks, -20);
  if (gs?.keep.length >= 2) {
    const v = gs.keep.map(LUFS).sort((a, b) => a - b);
    const pct = (q) => v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))];
    lra = pct(0.95) - pct(0.1);
  }
  const momentary = Float32Array.from(mBlocks, (b) => Math.max(-120, LUFS(b)));
  const shortTerm = Float32Array.from(sBlocks, (b) => Math.max(-120, LUFS(b)));
  const short100 = Float32Array.from(sum, (b) => Math.max(-120, LUFS(b))); // 100 ms loudness, for sudden starts
  let mMax = -Infinity; let mAt = 0;
  momentary.forEach((v, j) => { if (v > mMax) { mMax = v; mAt = j * 0.1; } });
  let sMax = -Infinity;
  for (const v of shortTerm) if (v > sMax) sMax = v;
  return { integrated, lra, momentary, shortTerm, short100, momentaryMax: Number.isFinite(mMax) ? mMax : null, momentaryAt: mAt, shortTermMax: Number.isFinite(sMax) ? sMax : null };
}

// ---------------------------------------------------------------- peaks and clipping
// A windowed-sinc interpolator, one row of taps per output phase (Kaiser window, each row summing to 1).
const INTERP = new Map();
function interpTaps(L, T) {
  const key = `${L}|${T}`;
  if (INTERP.has(key)) return INTERP.get(key);
  // Centred on a whole tap, so the phases fall on 0, 1/L, 2/L… of the way between two samples (phase 0 is the
  // sample itself).
  const N = L * T; const mid = N / 2; const beta = 7;
  const i0 = (x) => { let s = 1; let t = 1; for (let k = 1; k < 30; k++) { t *= (x / (2 * k)) ** 2; s += t; } return s; };
  const h = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const t = (i - mid) / L;
    const sinc = Math.abs(t) < 1e-12 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const r = (i - mid) / mid;
    h[i] = sinc * (i0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / i0(beta));
  }
  const rows = [];
  for (let p = 0; p < L; p++) {
    const row = new Float64Array(T);
    let s = 0;
    for (let t = 0; t < T; t++) { row[t] = h[p + t * L]; s += row[t]; }
    for (let t = 0; t < T; t++) row[t] /= s;
    rows.push(row);
  }
  INTERP.set(key, rows);
  return rows;
}
// Sample peak and true peak (linear). Only the gaps next to a loudest-so-far sample within 6 dB of the sample peak
// are oversampled: a peak between two samples sits beside a local maximum and isn't far above it.
export function peaks(ch, sr) {
  let sp = 0;
  for (const x of ch) for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > sp) sp = a; }
  const L = sr >= 176400 ? 1 : sr >= 88200 ? 2 : 4;
  let tp = sp;
  if (L > 1 && sp > 0) {
    const T = 16; const rows = interpTaps(L, T); const thr = sp * 0.5;
    for (const x of ch) {
      for (let n = T; n < x.length; n++) {
        const c = n - T / 2;
        const a0 = Math.abs(x[c]); const a1 = Math.abs(x[c + 1]);
        if (a0 < thr && a1 < thr) continue;
        if (!((a0 >= a1 && a0 >= Math.abs(x[c - 1])) || (a1 >= a0 && a1 >= Math.abs(x[c + 2] ?? 0)))) continue;
        for (let p = 0; p < L; p++) {
          const row = rows[p];
          let y = 0;
          for (let t = 0; t < T; t++) y += x[n - t] * row[t];
          const a = Math.abs(y);
          if (a > tp) tp = a;
        }
      }
    }
  }
  return { samplePeak: sp, truePeak: tp, oversampling: L };
}
// Runs of 3+ samples at full scale (merged within 50 ms into one event), and flat tops at a lower peak.
export function clipping(ch, sr, samplePeak) {
  const FULL = 0.9999; const events = []; let runs = 0; let samples = 0;
  const merge = Math.round(sr * 0.05);
  const add = (i) => { const last = events.at(-1); if (last && i - last[1] <= merge) last[1] = i; else events.push([i, i]); };
  for (const x of ch) {
    let run = 0;
    for (let i = 0; i <= x.length; i++) {
      if (i < x.length && Math.abs(x[i]) >= FULL) { run++; continue; }
      if (run >= 3) { runs++; samples += run; add(i - run); }
      run = 0;
    }
  }
  events.sort((a, b) => a[0] - b[0]);
  // Flat tops: the peak is lower than full scale but held for 4+ samples in a row, more than a few times.
  let flat = 0; const flatAt = [];
  if (samplePeak < FULL && samplePeak > 0.2) {
    const thr = samplePeak - 1e-6;
    for (const x of ch) {
      let run = 0;
      for (let i = 0; i <= x.length; i++) {
        if (i < x.length && Math.abs(x[i]) >= thr) { run++; continue; }
        if (run >= 4) { flat++; if (flatAt.length < 8) flatAt.push((i - run) / sr); }
        run = 0;
      }
    }
  }
  const merged = [];
  for (const e of events) { const last = merged.at(-1); if (last && e[0] - last[1] <= merge) last[1] = Math.max(last[1], e[1]); else merged.push([...e]); }
  return { runs, samples, events: merged.map(([a, b]) => [a / sr, b / sr]), flatTops: flat >= 3 ? flat : 0, flatAt: flat >= 3 ? flatAt.sort((a, b) => a - b) : [] };
}

// ---------------------------------------------------------------- quiet parts
// 50 ms frames (power averaged over the channels), the sound's loud level (95th percentile), its noise floor (5th
// percentile of the frames that aren't digital silence), and the gaps of 0.3 s or more under the quiet threshold.
export function quietParts(ch, sr) {
  const fl = Math.max(1, Math.round(sr * 0.05));
  const frames = Math.ceil((ch[0]?.length || 0) / fl);
  const db = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let p = 0; let count = 0;
    for (const x of ch) { const end = Math.min(x.length, (f + 1) * fl); for (let i = f * fl; i < end; i++) p += x[i] * x[i]; count += Math.max(0, end - f * fl); }
    db[f] = powDb(p / Math.max(1, count));
  }
  const sorted = [...db].sort((a, b) => a - b);
  const pct = (arr, q) => (arr.length ? arr[Math.min(arr.length - 1, Math.max(0, Math.round(q * (arr.length - 1))))] : -240);
  const loud95 = pct(sorted, 0.95);
  const live = sorted.filter((v) => v > -90);
  const floor = live.length ? pct(live, 0.05) : -240;
  const threshold = clamp(loud95 - 35, -70, -45);
  const gaps = [];
  let start = -1;
  for (let f = 0; f <= frames; f++) {
    const q = f < frames && db[f] < threshold;
    if (q && start < 0) start = f;
    if (!q && start >= 0) { if ((f - start) * 0.05 >= 0.3 - 1e-9) gaps.push([start * 0.05, Math.min(frames, f) * 0.05]); start = -1; }
  }
  const dur = (ch[0]?.length || 0) / sr;
  const leadIn = gaps.length && gaps[0][0] === 0 ? gaps[0][1] : 0;
  const tail = gaps.length && Math.abs(Math.min(dur, gaps.at(-1)[1]) - dur) < 0.06 ? dur - gaps.at(-1)[0] : 0;
  const inner = gaps.filter((g) => g[0] > 0 && Math.abs(Math.min(dur, g[1]) - dur) >= 0.06);
  return { frameDb: db, frameSec: fl / sr, loud95, floor, threshold, leadIn: Math.min(leadIn, dur), tail: Math.max(0, tail), gaps: inner, silent: loud95 < -90 };
}

// ---------------------------------------------------------------- stereo
export function stereo(ch, sr) {
  if (ch.length < 2) return null;
  const [L, R] = ch; const n = Math.min(L.length, R.length);
  let ll = 0; let rr = 0; let lr = 0; let same = true;
  for (let i = 0; i < n; i++) { const l = L[i]; const r = R[i]; ll += l * l; rr += r * r; lr += l * r; if (same && Math.abs(l - r) > 1e-6) same = false; }
  if (same) return { identical: true };
  const corr = ll > 0 && rr > 0 ? lr / Math.sqrt(ll * rr) : 0;
  const mm = (ll + rr + 2 * lr) / 4; // power of (L+R)/2
  const monoLoss = mm > 1e-20 ? 10 * Math.log10(((ll + rr) / 2) / mm) : Infinity;
  const balance = ll > 0 && rr > 0 ? 10 * Math.log10(ll / rr) : (ll > 0 ? Infinity : -Infinity);
  // 400 ms blocks: how much of the time the channels work against each other, and the longest such stretch.
  const B = Math.max(1, Math.round(sr * 0.4)); let neg = 0; let counted = 0; let run = null; let worst = null;
  for (let b = 0; b * B < n; b++) {
    let a = 0; let c = 0; let d = 0;
    const end = Math.min(n, (b + 1) * B);
    for (let i = b * B; i < end; i++) { a += L[i] * L[i]; c += R[i] * R[i]; d += L[i] * R[i]; }
    if (a + c < (end - b * B) * 1e-7) { run = null; continue; } // too quiet to judge
    counted++;
    const r = d / Math.sqrt(a * c || 1e-30);
    if (r < 0) {
      neg++;
      run = run ? { ...run, e: end / sr, min: Math.min(run.min, r) } : { s: (b * B) / sr, e: end / sr, min: r };
      if (!worst || run.e - run.s > worst.e - worst.s) worst = { ...run };
    } else run = null;
  }
  return { identical: false, corr, monoLoss, balance, negShare: counted ? neg / counted : 0, worst };
}

// ---------------------------------------------------------------- spectrum
export const BANDS = [['sub', 20, 60], ['bass', 60, 250], ['low-mid', 250, 500], ['mid', 500, 2000], ['high-mid', 2000, 6000], ['air', 6000, 20000]];
// The long-term average spectrum (power), from up to 300 frames spread over the parts that aren't quiet; channels
// are added as powers, so channels that cancel when mixed still count.
export function spectrum(ch, sr, quiet) {
  const N = nextPow2(sr / 12); const half = N >> 1;
  const avg = new Float64Array(half + 1); const tmp = new Float64Array(half + 1);
  const re = new Float64Array(N); const im = new Float64Array(N);
  const n = ch[0]?.length || 0;
  if (n < 64) return null;
  const positions = [];
  const want = 300;
  const span = Math.max(0, n - N);
  for (let k = 0; k < want; k++) {
    const s = Math.round((span * (k + 0.5)) / want);
    const f = Math.min(quiet.frameDb.length - 1, Math.floor((s + N / 2) / sr / quiet.frameSec));
    if (quiet.frameDb[f] < quiet.threshold) continue;
    if (positions.at(-1) === s) continue;
    positions.push(s);
  }
  if (!positions.length) positions.push(0);
  const flats = [];
  const fHi = Math.min(16000, sr * 0.45); const kLo = Math.max(1, Math.round((100 * N) / sr)); const kHi = Math.max(kLo + 2, Math.round((fHi * N) / sr));
  for (const s of positions) {
    tmp.fill(0);
    for (const x of ch) {
      const one = framePower((i) => (s + i < n ? x[s + i] : 0), N, new Float64Array(half + 1), re, im);
      for (let k = 0; k <= half; k++) tmp[k] += one[k];
    }
    let lg = 0; let ar = 0; let cnt = 0;
    for (let k = kLo; k <= kHi; k++) { const p = tmp[k] + 1e-20; lg += Math.log(p); ar += p; cnt++; }
    flats.push(Math.exp(lg / cnt) / (ar / cnt) / 0.5615); // white noise reads about 1 (a single frame's flatness averages e^-γ)
    for (let k = 0; k <= half; k++) avg[k] += tmp[k] / positions.length;
  }
  const hz = (k) => (k * sr) / N;
  const top = Math.min(20000, sr / 2);
  let total = 0;
  for (let k = 1; k <= half; k++) if (hz(k) >= 20 && hz(k) <= top) total += avg[k];
  const octaves = (lo, hi) => Math.max(0, Math.log2(Math.min(hi, top) / lo));
  const allOct = BANDS.reduce((a, [, lo, hi]) => a + (lo < top ? octaves(lo, hi) : 0), 0);
  const bands = BANDS.filter(([, lo]) => lo < top).map(([name, lo, hi]) => {
    let p = 0;
    for (let k = 1; k <= half; k++) { const f = hz(k); if (f >= lo && f < Math.min(hi, top)) p += avg[k]; }
    return { name, lo, hi: Math.min(hi, top), share: total > 0 ? p / total : 0, pink: allOct > 0 ? octaves(lo, hi) / allOct : 0 };
  });
  // Centroid (magnitude-weighted), the frequencies under which half and 95% of the power lie.
  let mag = 0; let fm = 0; let acc = 0; let median = 0; let r95 = 0;
  for (let k = 1; k <= half; k++) { const f = hz(k); if (f < 20 || f > top) continue; const m = Math.sqrt(avg[k]); mag += m; fm += m * f; }
  for (let k = 1; k <= half; k++) {
    const f = hz(k); if (f < 20 || f > top) continue;
    acc += avg[k];
    if (!median && acc >= total * 0.5) median = f;
    if (!r95 && acc >= total * 0.95) { r95 = f; break; }
  }
  // The highest frequency with content (within 60 dB of the loudest bin), and whether the spectrum falls off a cliff
  // there (25 dB or more within 500 Hz above it), as a lossy encoder's or a filter's cut does.
  let maxP = 0;
  for (let k = 1; k <= half; k++) if (avg[k] > maxP) maxP = avg[k];
  let topK = 1;
  for (let k = half; k >= 1; k--) if (avg[k] > maxP * 1e-6) { topK = k; break; }
  const smooth = (k) => { let s = 0; let c = 0; for (let j = Math.max(1, k - 2); j <= Math.min(half, k + 2); j++) { s += avg[j]; c++; } return s / c; };
  const above = Math.min(half, topK + Math.round((500 * N) / sr));
  const cliff = topK < half - 3 && hz(topK) > 2000 && hz(topK) < sr / 2 - 600 && powDb(smooth(topK - 3)) - powDb(smooth(above)) >= 25;
  flats.sort((a, b) => a - b);
  return {
    bands,
    centroid: mag > 0 ? fm / mag : 0,
    median,
    rolloff95: r95,
    top: hz(topK),
    cliff,
    noisiness: flats.length ? clamp(flats[Math.floor(flats.length / 2)], 0, 1) : 0,
    curve: avg, binHz: sr / N,
  };
}

// ---------------------------------------------------------------- the analysis rate: one channel at about 11–16 kHz
// for rhythm, key and pitch (a low-pass windowed-sinc filter, then every d-th sample).
export function analysisMono(ch, sr) {
  const d = Math.max(1, Math.floor(sr / 11025));
  const n = ch[0]?.length || 0;
  const out = new Float32Array(Math.floor(n / d));
  if (d === 1) {
    for (let i = 0; i < out.length; i++) { let s = 0; for (const x of ch) s += x[i]; out[i] = s / ch.length; }
    return { x: out, ar: sr };
  }
  const T = 8 * d + 1; const mid = (T - 1) / 2; const fc = 0.45 / d;
  const h = new Float64Array(T); let hs = 0;
  for (let i = 0; i < T; i++) { const t = i - mid; const sinc = t === 0 ? 2 * fc : Math.sin(TAU * fc * t) / (Math.PI * t); h[i] = sinc * (0.5 - 0.5 * Math.cos((TAU * i) / (T - 1))); hs += h[i]; }
  for (let i = 0; i < T; i++) h[i] /= hs * ch.length;
  for (const x of ch) {
    for (let o = 0; o < out.length; o++) {
      const c = o * d - mid; let s = 0;
      if (c >= 0 && c + T <= n) for (let t = 0; t < T; t++) s += x[c + t] * h[t];
      else for (let t = 0; t < T; t++) { const i = c + t; if (i >= 0 && i < n) s += x[i] * h[t]; }
      out[o] += s;
    }
  }
  return { x: out, ar: sr / d };
}

// ---------------------------------------------------------------- frames at the analysis rate
const MEL = (f) => 2595 * Math.log10(1 + f / 700);
const MEL_HZ = (m) => 700 * (10 ** (m / 2595) - 1);
export const melOf = MEL;
export const hzOfMel = MEL_HZ;
function melBank(N, ar, bands = 40, lo = 40, hi = 5000) {
  const top = Math.min(hi, ar / 2 - 50);
  const edges = Array.from({ length: bands + 2 }, (_, i) => MEL_HZ(MEL(lo) + ((MEL(top) - MEL(lo)) * i) / (bands + 1)));
  const bins = (f) => (f * N) / ar;
  return Array.from({ length: bands }, (_, b) => {
    const [a, c, e] = [bins(edges[b]), bins(edges[b + 1]), bins(edges[b + 2])];
    const list = [];
    for (let k = Math.max(1, Math.floor(a)); k <= Math.min(N / 2, Math.ceil(e)); k++) {
      const w = k <= c ? (k - a) / Math.max(1e-9, c - a) : (e - k) / Math.max(1e-9, e - c);
      if (w > 0) list.push([k, w]);
    }
    return list;
  });
}
export const midiOf = (f) => 69 + 12 * Math.log2(f / 440);
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = (midi) => { const m = Math.round(midi); return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`; };
export const pitchClassName = (pc) => NOTE_NAMES[((pc % 12) + 12) % 12];

// One pass over the analysis-rate signal: per frame its energy, log-mel bands (for onsets), spectral flatness (how
// noise-like) and centroid, and the sound's pitch-class energy (for the key). Frame t is centred on t·hop, so its
// time is t·frameSec and a sound at the very start still counts.
export function frameFeatures(x, ar) {
  const N = 1024; const hop = 256; const half = N / 2;
  const F = x.length ? Math.floor((x.length - 1) / hop) + 1 : 0;
  const bank = melBank(N, ar);
  const B = bank.length;
  const energy = new Float32Array(F); const flat = new Float32Array(F); const cent = new Float32Array(F);
  const logmel = new Float32Array(F * B);
  const chromaFrames = [];
  const re = new Float64Array(N); const im = new Float64Array(N); const P = new Float64Array(half + 1);
  const kLo = Math.max(1, Math.round((100 * N) / ar)); const kHi = Math.min(half, Math.round((5000 * N) / ar));
  // Pitch classes of the bins from 100 Hz to 2 kHz (bins too coarse for a semitone below that are left out).
  const pcOf = new Int8Array(half + 1).fill(-1);
  for (let k = 1; k <= half; k++) {
    const f = (k * ar) / N;
    if (f < 100 || f > 2000) continue;
    const m = midiOf(f);
    if (Math.abs(m - Math.round(m)) < 0.4) pcOf[k] = ((Math.round(m) % 12) + 12) % 12;
  }
  for (let t = 0; t < F; t++) {
    const s = t * hop - half;
    framePower((i) => { const j = s + i; return j >= 0 && j < x.length ? x[j] : 0; }, N, P, re, im);
    let e = 0; for (let k = 1; k <= half; k++) e += P[k];
    energy[t] = e;
    for (let b = 0; b < B; b++) { let v = 0; for (const [k, w] of bank[b]) v += P[k] * w; logmel[t * B + b] = 10 * Math.log10(v + 1e-12); }
    let lg = 0; let am = 0; let cm = 0; let fm = 0;
    for (let k = kLo; k <= kHi; k++) { const p = P[k] + 1e-20; lg += Math.log(p); am += p; const m = Math.sqrt(P[k]); cm += m; fm += m * ((k * ar) / N); }
    const cnt = kHi - kLo + 1;
    flat[t] = Math.exp(lg / cnt) / (am / cnt) / 0.5615;
    cent[t] = cm > 0 ? fm / cm : 0;
    const chroma = new Float32Array(12);
    for (let k = 1; k <= half; k++) if (pcOf[k] >= 0) chroma[pcOf[k]] += Math.sqrt(P[k]);
    chromaFrames.push(chroma);
  }
  return { F, hop, N, B, energy, flat, cent, logmel, chromaFrames, frameSec: hop / ar };
}

// ---------------------------------------------------------------- rhythm
export function rhythm(feat, duration) {
  const { F, B, logmel, energy, frameSec } = feat;
  const onset = new Float32Array(F);
  let maxE = 0; for (let t = 0; t < F; t++) if (energy[t] > maxE) maxE = energy[t];
  // Spectral flux on the log-mel bands (each band floored 80 dB under the loudest), only rises counted.
  let top = -Infinity; for (let i = 0; i < logmel.length; i++) if (logmel[i] > top) top = logmel[i];
  const floor = top - 80;
  for (let t = 0; t < F; t++) { // before the first frame counts as silence
    let s = 0;
    for (let b = 0; b < B; b++) { const d = Math.max(logmel[t * B + b], floor) - (t ? Math.max(logmel[(t - 1) * B + b], floor) : floor); if (d > 0) s += d; }
    onset[t] = energy[t] > maxE * 1e-6 ? s / B : 0;
  }
  // Onsets: local maxima (±60 ms) standing out from the curve's local average, at least 50 ms apart.
  const W = Math.max(1, Math.round(0.06 / frameSec)); const A = Math.max(2, Math.round(0.5 / frameSec));
  const prefix = new Float64Array(F + 1); for (let t = 0; t < F; t++) prefix[t + 1] = prefix[t] + onset[t];
  let mean = 0; for (const v of onset) mean += v; mean /= Math.max(1, F);
  let sd = 0; for (const v of onset) sd += (v - mean) ** 2; sd = Math.sqrt(sd / Math.max(1, F));
  const times = [];
  let last = -Infinity;
  for (let t = 0; t < F; t++) {
    const v = onset[t];
    if (v <= 0) continue;
    let isMax = true;
    for (let j = Math.max(0, t - W); j <= Math.min(F - 1, t + W); j++) if (onset[j] > v) { isMax = false; break; }
    if (!isMax) continue;
    const a = Math.max(0, t - A); const b = Math.min(F, t + A + 1);
    const local = (prefix[b] - prefix[a]) / (b - a);
    if (v < local + 0.5 * sd || v < mean * 0.5 + 0.5) continue;
    if ((t - last) * frameSec < 0.05) continue;
    times.push(t * frameSec); last = t;
  }
  // Tempo: autocorrelation of the onset curve (local average taken off) over 40–220 BPM, weighted by a log-normal prior
  // around 120 BPM one octave wide; the confidence is the unweighted correlation at the chosen lag.
  let bpm = null; let conf = 0; const alt = [];
  if (duration >= 6 && times.length >= 6) {
    const o = new Float64Array(F);
    for (let t = 0; t < F; t++) { const a = Math.max(0, t - A); const b = Math.min(F, t + A + 1); o[t] = Math.max(0, onset[t] - (prefix[b] - prefix[a]) / (b - a)); }
    const lagOf = (b) => 60 / (b * frameSec);
    const lo = Math.max(2, Math.floor(lagOf(220))); const hi = Math.min(F - 2, Math.ceil(lagOf(40)));
    let ac0 = 0; for (let t = 0; t < F; t++) ac0 += o[t] * o[t];
    if (ac0 > 0 && hi > lo) {
      const ac = new Float64Array(hi + 2);
      for (let lag = lo - 1; lag <= Math.min(hi + 1, F - 1); lag++) { let s = 0; for (let t = lag; t < F; t++) s += o[t] * o[t - lag]; ac[lag] = s / ac0 * (F / (F - lag)); }
      let best = -1; let bestScore = -Infinity;
      for (let lag = lo; lag <= hi; lag++) {
        if (!(ac[lag] >= ac[lag - 1] && ac[lag] >= ac[lag + 1])) continue;
        const b = 60 / (lag * frameSec);
        const w = Math.exp(-0.5 * Math.log2(b / 120) ** 2);
        if (ac[lag] * w > bestScore) { bestScore = ac[lag] * w; best = lag; }
      }
      if (best > 0) {
        const y0 = ac[best - 1]; const y1 = ac[best]; const y2 = ac[best + 1];
        const den = y0 - 2 * y1 + y2; const delta = Math.abs(den) > 1e-12 ? clamp((0.5 * (y0 - y2)) / den, -0.5, 0.5) : 0;
        bpm = 60 / ((best + delta) * frameSec);
        conf = clamp(ac[best], 0, 1);
        for (const k of [2, 0.5]) {
          const lag = Math.round(best * k);
          if (lag >= 2 && lag < ac.length - 1 && ac[lag] >= conf * 0.85) { const b = bpm / k; if (b >= 30 && b <= 300) alt.push(Math.round(b)); }
        }
      }
    }
  }
  const steady = bpm !== null && conf >= 0.2;
  return { onsetCurve: onset, onsets: times, bpm: steady ? bpm : null, conf, alt: steady ? alt : [], steady };
}

// ---------------------------------------------------------------- key (Krumhansl–Kessler profiles)
const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const pearson = (a, b) => {
  const n = a.length; let ma = 0; let mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n;
  let s = 0; let sa = 0; let sb = 0; for (let i = 0; i < n; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
  return sa > 0 && sb > 0 ? s / Math.sqrt(sa * sb) : 0;
};
// From the spectrum: the pitch-class energy of the frames that are tonal.
export function keyOf(feat, thrEnergy) {
  const sum = new Float64Array(12); let used = 0;
  feat.chromaFrames.forEach((c, t) => { if (feat.energy[t] >= thrEnergy && feat.flat[t] < 0.6) { for (let i = 0; i < 12; i++) sum[i] += c[i]; used++; } });
  if (used < 8) return { reason: 'too little pitched sound' };
  return { ...keyFromChroma(sum), from: 'spectrum' };
}
// From the notes of a single voice (a melody): how long each pitch class sounds. Overtones don't blur it, as they do
// the spectrum's (a note's third harmonic is its fifth).
export function keyOfNotes(notes) {
  const sum = new Float64Array(12);
  for (const n of notes) sum[((Math.round(n.midi) % 12) + 12) % 12] += n.dur;
  return { ...keyFromChroma(sum), from: 'notes' };
}
function keyFromChroma(sum) {
  const max = Math.max(...sum);
  if (!(max > 0)) return { reason: 'too little pitched sound' };
  const strong = [...sum].filter((v) => v >= max * 0.25).length;
  if (strong < 3) return { reason: 'not enough different notes', strong };
  const scores = [];
  for (let k = 0; k < 12; k++) {
    const rot = (p) => Array.from({ length: 12 }, (_, i) => p[(i - k + 12) % 12]);
    scores.push({ tonic: k, mode: 'major', r: pearson(sum, rot(KK_MAJOR)) });
    scores.push({ tonic: k, mode: 'minor', r: pearson(sum, rot(KK_MINOR)) });
  }
  scores.sort((a, b) => b.r - a.r);
  const [best, second] = scores;
  const name = (s) => `${pitchClassName(s.tonic)} ${s.mode}`;
  const relative = (a, b) => (a.mode === 'major' && b.mode === 'minor' && (a.tonic + 9) % 12 === b.tonic) || (a.mode === 'minor' && b.mode === 'major' && (a.tonic + 3) % 12 === b.tonic);
  // How sure: the fit, how far ahead of the best key that isn't its relative (which shares its notes), and how many
  // different notes there are to go on (a chord or a three-note tune fits several keys).
  const rival = scores.slice(1).find((x) => !relative(best, x)) || second;
  const margin = best.r - rival.r;
  let strength = best.r >= 0.75 && margin >= 0.08 ? 'clear' : best.r >= 0.6 && margin >= 0.04 ? 'likely' : best.r >= 0.5 ? 'weak' : null;
  if (strength && strong < 5) strength = 'weak';
  return { name: name(best), r: best.r, second: name(second), secondR: second.r, relative: relative(best, second), strength, notes: strong, reason: strength ? '' : 'no key fits well', chroma: Array.from(sum, (v) => v / max) };
}

// ---------------------------------------------------------------- pitch (YIN)
export function pitchTrack(x, ar, feat, thrEnergy) {
  const W = Math.round(ar * 0.05); const tauMin = Math.max(2, Math.floor(ar / 1400)); const tauMax = Math.floor(ar / 55);
  const { F, hop } = feat;
  const f0 = new Float32Array(F); const aper = new Float32Array(F).fill(1);
  const active = [];
  for (let t = 0; t < F; t++) if (feat.energy[t] >= thrEnergy) active.push(t);
  const stride = Math.max(1, Math.ceil(active.length / 2500));
  const d = new Float64Array(tauMax + 2); const raw = new Float64Array(tauMax + 2);
  for (let a = 0; a < active.length; a += stride) {
    const t = active[a];
    const s0 = Math.round(t * hop - W / 2);
    if (s0 < 0 || s0 + W + tauMax + 1 >= x.length) continue;
    let cum = 0; let found = -1;
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const v = x[s0 + j] - x[s0 + j + tau]; s += v * v; }
      cum += s; raw[tau] = s;
      d[tau] = cum > 0 ? (s * tau) / cum : 1;
    }
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau] < 0.15) { while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++; found = tau; break; }
    }
    let bestTau = found;
    if (found < 0) { let m = Infinity; for (let tau = tauMin; tau <= tauMax; tau++) if (d[tau] < m) { m = d[tau]; bestTau = tau; } }
    if (bestTau < 1) continue;
    // The period between lags from the plain difference function, which is smoother there than the normalised one.
    const y0 = raw[bestTau - 1]; const y1 = raw[bestTau]; const y2 = raw[bestTau + 1];
    const den = y0 - 2 * y1 + y2; const delta = Math.abs(den) > 1e-12 ? clamp((0.5 * (y0 - y2)) / den, -0.5, 0.5) : 0;
    for (let k = 0; k < stride && a + k < active.length; k++) {
      const tt = active[a + k];
      aper[tt] = d[bestTau];
      if (found >= 0) f0[tt] = ar / (bestTau + delta);
    }
  }
  return { f0, aper, frameSec: hop / ar };
}
// Notes from the pitch line: steady stretches of 80 ms or more within half a semitone.
export function notesOf(track) {
  const { f0, frameSec } = track;
  const notes = []; let cur = null;
  const close = () => { if (cur && cur.n * frameSec >= 0.08) notes.push({ t: cur.t0 * frameSec, dur: cur.n * frameSec, midi: cur.sum / cur.n }); cur = null; };
  for (let t = 0; t < f0.length; t++) {
    if (!(f0[t] > 0)) { close(); continue; }
    const m = midiOf(f0[t]);
    if (cur && Math.abs(m - cur.sum / cur.n) < 0.5) { cur.n++; cur.sum += m; continue; }
    close(); cur = { t0: t, n: 1, sum: m };
  }
  close();
  return notes;
}

// ---------------------------------------------------------------- everything
// The whole measurement. Returns { h, track }: h is small and plain (kept with the chat, turned into the Sound
// Sheet); track has the curves the picture draws (not kept).
export function measureSound(pcm) {
  const { ch, sr, n } = soundInput(pcm);
  const duration = n / sr;
  const h = { v: 1, duration: round(duration, 3), sampleRate: sr, channels: ch.length };
  if (!n || !ch.length) return { h: { ...h, silent: true }, track: null };
  const loud = loudness(ch, sr);
  const pk = peaks(ch, sr);
  const clip = clipping(ch, sr, pk.samplePeak);
  const quiet = quietParts(ch, sr);
  h.loud = {
    integrated: loud.integrated !== null ? round(loud.integrated, 1) : null,
    lra: loud.lra !== null ? round(loud.lra, 1) : null,
    momentaryMax: loud.momentaryMax !== null ? round(loud.momentaryMax, 1) : null,
    momentaryAt: round(loud.momentaryAt, 1),
    shortTermMax: loud.shortTermMax !== null ? round(loud.shortTermMax, 1) : null,
    samplePeak: round(toDb(pk.samplePeak), 1),
    truePeak: round(toDb(pk.truePeak), 1),
    oversampling: pk.oversampling,
  };
  h.clip = { runs: clip.runs, samples: clip.samples, at: clip.events.slice(0, 12).map(([a, b]) => [round(a, 2), round(b, 2)]), events: clip.events.length, flatTops: clip.flatTops, flatAt: clip.flatAt.map((t) => round(t, 2)) };
  h.dc = ch.map((x) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i]; return round(s / x.length, 4); });
  h.quiet = { threshold: round(quiet.threshold, 0), floor: round(quiet.floor, 0), loud: round(quiet.loud95, 0), leadIn: round(quiet.leadIn, 2), tail: round(quiet.tail, 2), gaps: quiet.gaps.slice(0, 12).map(([a, b]) => [round(a, 2), round(b, 2)]), gapCount: quiet.gaps.length };
  h.silent = quiet.silent;
  if (quiet.silent) return { h, track: { loud, quiet, clip, onsets: [], f0: null, frameSec: 0.05 } };
  const st = stereo(ch, sr);
  if (st) h.stereo = st.identical ? { identical: true } : { corr: round(st.corr, 2), monoLoss: Number.isFinite(st.monoLoss) ? round(st.monoLoss, 1) : null, balance: Number.isFinite(st.balance) ? round(st.balance, 1) : null, negShare: round(st.negShare, 2), worst: st.worst && st.worst.e - st.worst.s >= 0.8 ? [round(st.worst.s, 1), round(st.worst.e, 1), round(st.worst.min, 2)] : null };
  const sp = spectrum(ch, sr, quiet);
  if (sp) h.spectrum = { bands: sp.bands.map((b) => ({ name: b.name, lo: b.lo, hi: b.hi, share: round(b.share * 100, 1), pink: round(b.pink * 100, 1) })), centroid: Math.round(sp.centroid), median: Math.round(sp.median), rolloff95: Math.round(sp.rolloff95), top: Math.round(sp.top), cliff: sp.cliff, noisiness: round(sp.noisiness, 2) };
  // Rhythm, key and pitch at the analysis rate.
  const mono = analysisMono(ch, sr);
  const feat = frameFeatures(mono.x, mono.ar);
  let maxE = 0; for (let t = 0; t < feat.F; t++) if (feat.energy[t] > maxE) maxE = feat.energy[t];
  const thrE = maxE * 10 ** (-40 / 10); // frames within 40 dB of the loudest
  const rh = rhythm(feat, duration);
  h.rhythm = { onsets: rh.onsets.length, at: rh.onsets.slice(0, 24).map((t) => round(t, 2)), bpm: rh.bpm ? round(rh.bpm, 0) : null, conf: round(rh.conf, 2), alt: rh.alt, steady: rh.steady };
  const track = pitchTrack(mono.x, mono.ar, feat, thrE);
  const notes = notesOf(track);
  let key = keyOf(feat, thrE);
  // A single voice: its notes tell the key better than its spectrum does.
  {
    let act = 0; let v = 0; let poly = 0;
    for (let t = 0; t < feat.F; t++) { if (feat.energy[t] < thrE) continue; act++; if (track.f0[t] > 0) v++; else if (feat.flat[t] < 0.3) poly++; }
    if (act && v / act >= 0.5 && poly / act < 0.2 && notes.length >= 8) { const kn = keyOfNotes(notes); if (kn.name) key = kn; }
  }
  h.key = key.name ? { name: key.name, r: round(key.r, 2), second: key.second, secondR: round(key.secondR, 2), relative: key.relative, strength: key.strength, notes: key.notes, from: key.from, reason: key.reason } : { reason: key.reason };
  let activeN = 0; let voiced = 0; let tonalNoPitch = 0; const mids = [];
  let cents = 0;
  for (let t = 0; t < feat.F; t++) {
    if (feat.energy[t] < thrE) continue;
    activeN++;
    if (track.f0[t] > 0) { voiced++; const m = midiOf(track.f0[t]); mids.push(m); cents += (m - Math.round(m)) * 100; } else if (feat.flat[t] < 0.3) tonalNoPitch++;
  }
  mids.sort((a, b) => a - b);
  const pctM = (q) => mids[Math.min(mids.length - 1, Math.max(0, Math.round(q * (mids.length - 1))))];
  h.pitch = {
    voiced: activeN ? round(voiced / activeN, 2) : 0,
    poly: activeN ? round(tonalNoPitch / activeN, 2) : 0,
    median: mids.length ? round(440 * 2 ** ((pctM(0.5) - 69) / 12), 0) : null,
    low: mids.length ? noteName(pctM(0.05)) : null,
    high: mids.length ? noteName(pctM(0.95)) : null,
    cents: mids.length ? Math.round(cents / mids.length) : null,
    notes: notes.slice(0, 48).map((x) => [round(x.t, 2), round(x.dur, 2), round(x.midi, 1)]),
    noteCount: notes.length,
  };
  // Timeline: up to about 12 parts with their loudest moment, onsets, brightness and the pitch most heard.
  const nice = [1, 2, 5, 10, 15, 20, 30, 60, 120, 300];
  const partLen = nice.find((s) => duration / s <= 12) || 600;
  const parts = [];
  for (let s = 0; s < duration - 1e-6; s += partLen) {
    const e = Math.min(duration, s + partLen);
    let lufs = -Infinity;
    for (let j = Math.floor(s * 10); j < Math.min(loud.momentary.length, Math.ceil(e * 10)); j++) lufs = Math.max(lufs, loud.momentary[j]);
    if (!Number.isFinite(lufs) && loud.short100.length) for (let j = Math.floor(s * 10); j < Math.min(loud.short100.length, Math.ceil(e * 10)); j++) lufs = Math.max(lufs, loud.short100[j]);
    const fs = []; const ms = [];
    for (let t = Math.floor(s / feat.frameSec); t < Math.min(feat.F, Math.ceil(e / feat.frameSec)); t++) {
      if (feat.energy[t] < thrE) continue;
      fs.push(feat.cent[t]);
      if (track.f0[t] > 0) ms.push(midiOf(track.f0[t]));
    }
    fs.sort((a, b) => a - b); ms.sort((a, b) => a - b);
    parts.push({ s: round(s, 1), e: round(e, 1), lufs: Number.isFinite(lufs) ? round(lufs, 0) : null, onsets: rh.onsets.filter((t) => t >= s && t < e).length, centroid: fs.length ? Math.round(fs[Math.floor(fs.length / 2)]) : null, note: ms.length >= 3 ? noteName(ms[Math.floor(ms.length / 2)]) : null, sound: fs.length > 0 });
  }
  h.parts = parts;
  // Sudden starts: a 100 ms step 15 dB or more above the loudest of the half second before it.
  const jumps = [];
  const s100 = loud.short100;
  const base = h.loud.integrated ?? -40;
  for (let j = 5; j < s100.length; j++) {
    let prev = -Infinity; for (let k = j - 5; k < j; k++) prev = Math.max(prev, s100[k]);
    const rise = s100[j] - prev;
    if (rise >= 15 && s100[j] > base - 20 && !(jumps.length && j - jumps.at(-1).j < 5)) jumps.push({ j, t: j * 0.1, rise });
  }
  h.jumps = jumps.sort((a, b) => b.rise - a.rise).slice(0, 8).sort((a, b) => a.t - b.t).map((x) => [round(x.t, 1), round(x.rise, 0)]);
  return { h, track: { loud, quiet, clip, onsets: rh.onsets, f0: track.f0, frameSec: track.frameSec, spectrum: sp } };
}

// ---------------------------------------------------------------- one band only (listen_to_sound's low_hz / high_hz)
// 4th-order Butterworth high-pass and/or low-pass (24 dB per octave), as two biquads each (RBJ's cookbook).
function biquad(type, f0, Q, sr) {
  const w = (TAU * f0) / sr; const c = Math.cos(w); const al = Math.sin(w) / (2 * Q);
  const a0 = 1 + al;
  const b = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  return { b: b.map((v) => v / a0), a: [1, (-2 * c) / a0, (1 - al) / a0] };
}
export function bandFilter(pcm, lo = 0, hi = 0) {
  const { ch, sr } = soundInput(pcm);
  const stages = [];
  for (const Q of [0.5411961, 1.3065630]) {
    if (lo > 0 && lo < sr / 2 - 1) stages.push(biquad('hp', lo, Q, sr));
    if (hi > 0 && hi < sr / 2 - 1) stages.push(biquad('lp', hi, Q, sr));
  }
  if (!stages.length) return { channels: ch, sampleRate: sr };
  return {
    sampleRate: sr,
    channels: ch.map((x) => {
      const y = Float32Array.from(x);
      for (const { b, a } of stages) {
        let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
        for (let i = 0; i < y.length; i++) { const v = y[i]; const o = b[0] * v + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; }
      }
      return y;
    }),
  };
}

// ---------------------------------------------------------------- a listening job (the page's worker and Node)
// The part of a sound one tool call asks for, measured: the window [start, end), the band, and the times kept as in
// the whole sound (h.offset). offset: where pcm itself starts in the whole sound (when it was cut already).
export function measurePart(pcm, { start = 0, end = Infinity, lo = 0, hi = 0, offset = 0 } = {}) {
  const part = bandFilter(cutSound(pcm, start, end), lo, hi);
  const m = measureSound(part);
  const shift = (Number(offset) || 0) + (Number(start) > 0 ? Number(start) : 0);
  if (shift > 0) {
    m.h.offset = Math.round(shift * 1000) / 1000;
    shiftTimes(m.h, shift);
  }
  if (lo || hi) m.h.band = [lo || 0, hi || 0];
  return { part, m };
}
// Times in a part's measurement counted from the start of the whole sound.
function shiftTimes(h, s) {
  const r = (x) => Math.round((x + s) * 100) / 100;
  if (h.clip) { h.clip.at = (h.clip.at || []).map(([a, b]) => [r(a), r(b)]); h.clip.flatAt = (h.clip.flatAt || []).map(r); }
  if (h.quiet) h.quiet.gaps = (h.quiet.gaps || []).map(([a, b]) => [r(a), r(b)]);
  if (h.stereo?.worst) h.stereo.worst = [r(h.stereo.worst[0]), r(h.stereo.worst[1]), h.stereo.worst[2]];
  if (h.rhythm) h.rhythm.at = (h.rhythm.at || []).map(r);
  if (h.pitch) h.pitch.notes = (h.pitch.notes || []).map(([t, d, m]) => [r(t), d, m]);
  if (h.parts) h.parts = h.parts.map((p) => ({ ...p, s: r(p.s), e: r(p.e) }));
  if (h.jumps) h.jumps = h.jumps.map(([t, x]) => [r(t), x]);
}
