// Synthetic convolution spaces (rooms, wooden instrument bodies, speaker cabinets),
// Leslie rotary speaker, and formant-preserving pitch/formant shifter.
// Pure JS ES module with no Node imports so it bundles cleanly into browser pages.

import { TAU, clamp, sanitizeSample, equalPowerPan, XorShift32 } from './dsp.js';

// ============================================================================
// Public Space Catalog & Aliases
// ============================================================================

export const SPACE_KINDS = {
  // Acoustic rooms & environments
  small_room: 'Tight bedroom or small office with close early reflections and short ~0.35s decay',
  room: 'Medium living or rehearsal room with balanced early reflections and natural ~0.75s tail',
  studio: 'Controlled tracking room with tight damped reflections and focused ~0.45s decay',
  bathroom: 'Small hard-tiled room with bright high end, short ~0.65s decay, and parallel-wall flutter',
  closet: 'Tiny dead enclosed booth with heavily damped ~0.18s reflections',
  car: 'Compact car cabin with boxy low-mid coloration, damped highs, and very short ~0.22s tail',
  stairwell: 'Narrow concrete stairwell with bright slapback flutter and ~1.5s resonant decay',
  hall: 'Medium recital or assembly hall with warm diffusion and ~1.8s tail',
  concert_hall: 'Large symphonic concert hall with spacious pre-delay, lush bloom, and warm ~2.5s tail',
  cathedral: 'Massive stone cathedral with slow blooming build, dark air-damped tail, and >3.5s RT60',
  church: 'Medium stone-and-wood church with warm midrange resonance and ~2.6s decay',
  cave: 'Large irregular stone cavern with dark uneven echoes and ~3.1s rumble',
  tunnel: 'Long concrete tunnel with periodic slapback flutter echoes and hollow midrange boom',
  parking_garage: 'Hard concrete parking structure with bright metallic slap and ~2.3s tail',
  warehouse: 'Vast industrial hall with long pre-delay, bright concrete slap, and ~2.9s tail',
  stadium: 'Huge open-air bowl with distinct distant slapback echoes and airy diffused wash',
  forest: 'Wooded outdoor space with sparse tree-trunk and ground reflections and no dense tail',
  outdoor: 'Open-air exterior with minimal sparse ground bounce and no dense reverberant tail',
  canyon: 'Open rocky canyon with widely spaced discrete late echoes that darken over distance',
  plate: 'Classic EMT-style steel plate reverb with instant dense bright onset and ~2.0s shimmer',
  spring: 'Vintage amplifier spring tank with boingy dispersive chirps and twangy metallic decay',
  chamber: 'Smooth acoustic echo chamber with dense warm midrange reflections (~1.3s)',

  // Instrument wooden bodies (default mix 1.0)
  guitar_body: 'Acoustic steel-string guitar spruce top and Helmholtz air cavity modal resonance',
  violin_body: 'Compact maple/spruce violin body with crisp air/wood modes and ~2.5kHz bridge hill',
  cello_body: 'Deep resonant cello corpus with warm chest modes and woody midrange body',
  piano_soundboard: 'Large grand piano spruce soundboard with dense sympathetic modal resonances',
  wooden_box: 'Hollow wooden crate or cajon cavity with boxy low-mid modes and fast decay',

  // Amplifiers, speaker cabinets & lo-fi devices (default mix 1.0)
  amp_1x12: 'Open-back 1x12 guitar combo speaker cabinet with warm midrange and ~2.4kHz cone presence',
  amp_4x12: 'Closed-back 4x12 rock guitar cabinet with punchy low thump, cone breakup, and comb notches',
  bass_cab: 'Heavy bass amplifier cabinet with deep low-end extension (45Hz-3.2kHz) and smooth rolloff',
  telephone: 'Narrowband landline telephone handset strictly band-limited to ~340Hz-3.2kHz with nasal peak',
  radio: 'Vintage AM/transistor radio speaker with honky midrange resonance and boxy coloration',
  megaphone: 'Horn bullhorn loudspeaker with sharp 500Hz-4.2kHz focus and piercing horn resonances',
  laptop_speaker: 'Tiny thin laptop micro-speakers lacking bass with plastic upper-mid resonances',
  phone_speaker: 'Compact smartphone speaker with steep bass rolloff and crisp presence peak',
};

export const SPACE_ALIASES = {
  // Cathedral / church / hall
  basilica: 'cathedral',
  abbey: 'cathedral',
  dome: 'cathedral',
  chapel: 'church',
  sanctuary: 'church',
  auditorium: 'concert_hall',
  symphony: 'concert_hall',
  theater: 'hall',
  theatre: 'hall',
  ballroom: 'hall',

  // Rooms & interiors
  bedroom: 'small_room',
  office: 'small_room',
  living_room: 'room',
  booth: 'closet',
  vocal_booth: 'closet',
  wardrobe: 'closet',
  shower: 'bathroom',
  tile_room: 'bathroom',
  tiled_room: 'bathroom',
  locker_room: 'bathroom',
  cabin: 'car',
  vehicle: 'car',
  cockpit: 'car',
  stairs: 'stairwell',
  staircase: 'stairwell',
  hallway: 'stairwell',
  corridor: 'stairwell',

  // Large & outdoor spaces
  cavern: 'cave',
  grotto: 'cave',
  mine: 'cave',
  subway: 'tunnel',
  sewer: 'tunnel',
  pipe: 'tunnel',
  underpass: 'tunnel',
  garage: 'parking_garage',
  carpark: 'parking_garage',
  hangar: 'warehouse',
  factory: 'warehouse',
  gym: 'warehouse',
  gymnasium: 'warehouse',
  arena: 'stadium',
  coliseum: 'stadium',
  amphitheater: 'stadium',
  woods: 'forest',
  trees: 'forest',
  outside: 'outdoor',
  open_air: 'outdoor',
  field: 'outdoor',
  street: 'outdoor',
  gorge: 'canyon',
  valley: 'canyon',
  cliff: 'canyon',
  mountains: 'canyon',

  // Mechanical reverbs
  plate_reverb: 'plate',
  emt: 'plate',
  spring_reverb: 'spring',
  tank: 'spring',
  echo_chamber: 'chamber',
  live_room: 'chamber',

  // Wooden instrument bodies
  guitar: 'guitar_body',
  acoustic_guitar: 'guitar_body',
  violin: 'violin_body',
  fiddle: 'violin_body',
  cello: 'cello_body',
  piano: 'piano_soundboard',
  soundboard: 'piano_soundboard',
  box: 'wooden_box',
  crate: 'wooden_box',
  wood_box: 'wooden_box',
  cajon_body: 'wooden_box',

  // Cabinets & speakers
  combo: 'amp_1x12',
  guitar_amp: 'amp_1x12',
  amp: 'amp_1x12',
  '1x12': 'amp_1x12',
  cabinet: 'amp_4x12',
  cab: 'amp_4x12',
  stack: 'amp_4x12',
  '4x12': 'amp_4x12',
  marshall: 'amp_4x12',
  bass_amp: 'bass_cab',
  bass_cabinet: 'bass_cab',
  phone: 'telephone',
  landline: 'telephone',
  handset: 'telephone',
  walkie_talkie: 'radio',
  am_radio: 'radio',
  transistor: 'radio',
  intercom: 'radio',
  cb_radio: 'radio',
  bullhorn: 'megaphone',
  pa: 'megaphone',
  pa_horn: 'megaphone',
  loudspeaker: 'megaphone',
  laptop: 'laptop_speaker',
  tiny_speaker: 'laptop_speaker',
  tv_speaker: 'laptop_speaker',
  smartphone: 'phone_speaker',
  mobile_speaker: 'phone_speaker',
  cell_speaker: 'phone_speaker',
};

// ============================================================================
// Internal Helpers & Cached Fast Radix-2 FFT
// ============================================================================

const SPC_INSERT_KINDS = new Set([
  'guitar_body', 'violin_body', 'cello_body', 'piano_soundboard', 'wooden_box',
  'amp_1x12', 'amp_4x12', 'bass_cab', 'telephone', 'radio', 'megaphone',
  'laptop_speaker', 'phone_speaker',
]);

const SPC_FFT_PLANS = new Map();
const SPC_IR_CACHE = new Map();
const SPC_IR_CACHE_MAX = 48;
const SPC_PART_CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;

// Lookup table for fast phase vocoder cos/sin (4096 entries gives < 0.0015 rad max error).
const SPC_TRIG_SIZE = 4096;
const SPC_TRIG_MASK = SPC_TRIG_SIZE - 1;
const SPC_TRIG_SCALE = SPC_TRIG_SIZE / TAU;
const SPC_COS_LUT = new Float64Array(SPC_TRIG_SIZE);
const SPC_SIN_LUT = new Float64Array(SPC_TRIG_SIZE);
for (let i = 0; i < SPC_TRIG_SIZE; i++) {
  const a = (i * TAU) / SPC_TRIG_SIZE;
  SPC_COS_LUT[i] = Math.cos(a);
  SPC_SIN_LUT[i] = Math.sin(a);
}

function spcNum(val, fallback, min, max) {
  const n = typeof val === 'number' ? val : (val !== undefined && val !== null && val !== '' ? Number(val) : NaN);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

function spcParseSeed(val, fallback = 1) {
  if (typeof val === 'number' && Number.isFinite(val)) return (Math.floor(val) >>> 0) || 1;
  if (typeof val === 'string' && val.trim()) {
    const n = Number(val);
    if (Number.isFinite(n)) return (Math.floor(n) >>> 0) || 1;
    let h = 2166136261;
    for (let i = 0; i < val.length; i++) {
      h ^= val.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) || 1;
  }
  return fallback >>> 0 || 1;
}

function spcNormalizeKey(str) {
  if (typeof str !== 'string') return '';
  return str.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function spcResolveKind(rawKind) {
  const k = spcNormalizeKey(rawKind);
  if (Object.prototype.hasOwnProperty.call(SPACE_KINDS, k)) return k;
  if (Object.prototype.hasOwnProperty.call(SPACE_ALIASES, k)) return SPACE_ALIASES[k];
  return 'room';
}

function spcNextPow2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

// Precomputes bit-reversal indices and packed per-stage radix-4 / radix-2 twiddles for FFT size n.
function spcGetFftPlan(n) {
  let plan = SPC_FFT_PLANS.get(n);
  if (plan) return plan;

  const bits = Math.round(Math.log2(n));
  const bitRev = n <= 65536 ? new Uint16Array(n) : new Array(n);
  for (let i = 0; i < n; i++) {
    let x = i;
    let rev = 0;
    for (let b = 0; b < bits; b++) {
      rev = (rev << 1) | (x & 1);
      x >>= 1;
    }
    bitRev[i] = rev;
  }

  // Radix-4 twiddles per stage: even log2(n) uses len = 16, 64, ...; odd uses len = 8, 32, ...
  const r4Stages = [];
  const startLen = (bits & 1) === 0 ? 16 : 8;
  for (let len = startLen; len <= n; len <<= 2) {
    const q = len >> 2;
    const t1r = new Float64Array(q); const t1i = new Float64Array(q);
    const t2r = new Float64Array(q); const t2i = new Float64Array(q);
    const t3r = new Float64Array(q); const t3i = new Float64Array(q);
    const baseAng = -TAU / len;
    for (let j = 0; j < q; j++) {
      const a = baseAng * j;
      t1r[j] = Math.cos(a); t1i[j] = Math.sin(a);
      t2r[j] = Math.cos(2 * a); t2i[j] = Math.sin(2 * a);
      t3r[j] = Math.cos(3 * a); t3i[j] = Math.sin(3 * a);
    }
    r4Stages.push({ len, q, t1r, t1i, t2r, t2i, t3r, t3i });
  }

  plan = { n, bits, bitRev, r4Stages };
  SPC_FFT_PLANS.set(n, plan);
  return plan;
}

// Fast in-place forward mixed radix-4 / radix-2 Cooley-Tukey FFT.
function spcFftForward(re, im, plan) {
  const n = plan.n;
  const bitRev = plan.bitRev;
  for (let i = 0; i < n; i++) {
    const j = bitRev[i];
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }

  if ((plan.bits & 1) === 0) {
    // Combined len=2 + len=4 radix-4 base stage with zero multiplications.
    for (let i = 0; i < n; i += 4) {
      const r0 = re[i]; const i0 = im[i];
      const r1 = re[i + 1]; const i1 = im[i + 1];
      const r2 = re[i + 2]; const i2 = im[i + 2];
      const r3 = re[i + 3]; const i3 = im[i + 3];
      const a0r = r0 + r1; const a0i = i0 + i1;
      const a1r = r0 - r1; const a1i = i0 - i1;
      const a2r = r2 + r3; const a2i = i2 + i3;
      const a3r = r2 - r3; const a3i = i2 - i3;
      re[i] = a0r + a2r; im[i] = a0i + a2i;
      re[i + 2] = a0r - a2r; im[i + 2] = a0i - a2i;
      re[i + 1] = a1r + a3i; im[i + 1] = a1i - a3r;
      re[i + 3] = a1r - a3i; im[i + 3] = a1i + a3r;
    }
  } else {
    // Leading len=2 radix-2 stage for odd log2(n), then pure radix-4 stages.
    for (let i = 0; i < n; i += 2) {
      const uRe = re[i]; const uIm = im[i];
      const vRe = re[i + 1]; const vIm = im[i + 1];
      re[i] = uRe + vRe; im[i] = uIm + vIm;
      re[i + 1] = uRe - vRe; im[i + 1] = uIm - vIm;
    }
  }

  const stages = plan.r4Stages;
  for (let s = 0; s < stages.length; s++) {
    const st = stages[s];
    const len = st.len;
    const q = st.q;
    const q2 = q << 1;
    const q3 = q + q2;
    const { t1r, t1i, t2r, t2i, t3r, t3i } = st;
    for (let i = 0; i < n; i += len) {
      for (let j = 0; j < q; j++) {
        const k0 = i + j;
        const k1 = k0 + q;
        const k2 = k0 + q2;
        const k3 = k0 + q3;
        const x0r = re[k0]; const x0i = im[k0];
        const r1 = re[k1]; const i1 = im[k1];
        const w2r = t2r[j]; const w2i = t2i[j];
        const b1r = r1 * w2r - i1 * w2i;
        const b1i = r1 * w2i + i1 * w2r;

        const r2 = re[k2]; const i2 = im[k2];
        const w1r = t1r[j]; const w1i = t1i[j];
        const b2r = r2 * w1r - i2 * w1i;
        const b2i = r2 * w1i + i2 * w1r;

        const r3 = re[k3]; const i3 = im[k3];
        const w3r = t3r[j]; const w3i = t3i[j];
        const b3r = r3 * w3r - i3 * w3i;
        const b3i = r3 * w3i + i3 * w3r;

        const s0r = x0r + b1r; const s0i = x0i + b1i;
        const d0r = x0r - b1r; const d0i = x0i - b1i;
        const s1r = b2r + b3r; const s1i = b2i + b3i;
        const d1r = b2r - b3r; const d1i = b2i - b3i;

        re[k0] = s0r + s1r; im[k0] = s0i + s1i;
        re[k2] = s0r - s1r; im[k2] = s0i - s1i;
        re[k1] = d0r + d1i; im[k1] = d0i - d1r;
        re[k3] = d0r - d1i; im[k3] = d0i + d1r;
      }
    }
  }
}

// Packs two real arrays (a, b) into re/im, transforms, and unpacks Hermitian spectra [0..N/2].
function spcRealFftPair(re, im, plan, outARe, outAIm, outBRe, outBIm) {
  const n = plan.n;
  const half = n >> 1;
  spcFftForward(re, im, plan);

  outARe[0] = re[0]; outAIm[0] = 0;
  outBRe[0] = im[0]; outBIm[0] = 0;
  outARe[half] = re[half]; outAIm[half] = 0;
  outBRe[half] = im[half]; outBIm[half] = 0;

  for (let k = 1; k < half; k++) {
    const m = n - k;
    const rk = re[k]; const ik = im[k];
    const rm = re[m]; const imM = im[m];
    outARe[k] = 0.5 * (rk + rm);
    outAIm[k] = 0.5 * (ik - imM);
    outBRe[k] = 0.5 * (ik + imM);
    outBIm[k] = 0.5 * (rm - rk);
  }
}

// Combines Hermitian spectra A and B into conjugated W* = (A + jB)* and runs forward FFT.
// After this call: a[t] = re[t] / N, b[t] = -im[t] / N.
function spcRealIfftPair(inARe, inAIm, inBRe, inBIm, re, im, plan) {
  const n = plan.n;
  const half = n >> 1;

  re[0] = inARe[0];
  im[0] = -inBRe[0];
  re[half] = inARe[half];
  im[half] = -inBRe[half];

  for (let k = 1; k < half; k++) {
    const m = n - k;
    const aR = inARe[k]; const aI = inAIm[k];
    const bR = inBRe[k]; const bI = inBIm[k];
    re[k] = aR - bI;
    im[k] = -(aI + bR);
    re[m] = aR + bI;
    im[m] = aI - bR;
  }

  spcFftForward(re, im, plan);
}

// ============================================================================
// Lightweight Biquad Filter Helper (for IR shaping & rotary crossover)
// ============================================================================

function spcMakeBiquad(kind, freqHz, q, gainDb, sampleRate) {
  const sr = Math.max(8000, sampleRate || 48000);
  const fc = clamp(freqHz, 15, 0.46 * sr);
  const Q = clamp(q || 0.707, 0.2, 24);
  const w0 = (TAU * fc) / sr;
  const cosW = Math.cos(w0);
  const sinW = Math.sin(w0);
  const alpha = sinW / (2 * Q);
  const A = Math.pow(10, clamp(gainDb || 0, -36, 36) / 40);

  let b0 = 1; let b1 = 0; let b2 = 0; let a0 = 1; let a1 = 0; let a2 = 0;
  if (kind === 'lowpass') {
    b0 = (1 - cosW) * 0.5; b1 = 1 - cosW; b2 = b0;
    a0 = 1 + alpha; a1 = -2 * cosW; a2 = 1 - alpha;
  } else if (kind === 'highpass') {
    b0 = (1 + cosW) * 0.5; b1 = -(1 + cosW); b2 = b0;
    a0 = 1 + alpha; a1 = -2 * cosW; a2 = 1 - alpha;
  } else if (kind === 'bandpass') {
    b0 = alpha; b1 = 0; b2 = -alpha;
    a0 = 1 + alpha; a1 = -2 * cosW; a2 = 1 - alpha;
  } else if (kind === 'notch') {
    b0 = 1; b1 = -2 * cosW; b2 = 1;
    a0 = 1 + alpha; a1 = -2 * cosW; a2 = 1 - alpha;
  } else if (kind === 'lowshelf') {
    const tsa = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) - (A - 1) * cosW + tsa);
    b1 = 2 * A * ((A - 1) - (A + 1) * cosW);
    b2 = A * ((A + 1) - (A - 1) * cosW - tsa);
    a0 = (A + 1) + (A - 1) * cosW + tsa;
    a1 = -2 * ((A - 1) + (A + 1) * cosW);
    a2 = (A + 1) + (A - 1) * cosW - tsa;
  } else if (kind === 'highshelf') {
    const tsa = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) + (A - 1) * cosW + tsa);
    b1 = -2 * A * ((A - 1) + (A + 1) * cosW);
    b2 = A * ((A + 1) + (A - 1) * cosW - tsa);
    a0 = (A + 1) - (A - 1) * cosW + tsa;
    a1 = 2 * ((A - 1) - (A + 1) * cosW);
    a2 = (A + 1) - (A - 1) * cosW - tsa;
  } else {
    // Peaking / bell
    b0 = 1 + alpha * A; b1 = -2 * cosW; b2 = 1 - alpha * A;
    a0 = 1 + alpha / A; a1 = -2 * cosW; a2 = 1 - alpha / A;
  }
  const inv = 1 / a0;
  return { b0: b0 * inv, b1: b1 * inv, b2: b2 * inv, a1: a1 * inv, a2: a2 * inv, z1: 0, z2: 0 };
}

function spcApplyBiquadInPlace(buf, bq) {
  const { b0, b1, b2, a1, a2 } = bq;
  let z1 = 0; let z2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = b0 * x + z1;
    z1 = sanitizeSample(b1 * x - a1 * y + z2);
    z2 = sanitizeSample(b2 * x - a2 * y);
    buf[i] = sanitizeSample(y);
  }
}

// ============================================================================
// Synthetic Impulse Response Definitions & Generator
// ============================================================================

const SPC_ROOM_PRESETS = {
  small_room:     { decay: 0.36, size: 0.28, damping: 0.42, predelay: 4,  brightness: 0.62, earlyGain: 0.72, earlySpan: 34,  earlyCount: 16, flutterMs: 0,    flutterGain: 0,    buildMs: 6,  lowCut: 90,  highCut: 11000, tailGain: 0.85 },
  room:           { decay: 0.78, size: 0.45, damping: 0.45, predelay: 10, brightness: 0.58, earlyGain: 0.65, earlySpan: 55,  earlyCount: 22, flutterMs: 0,    flutterGain: 0,    buildMs: 12, lowCut: 75,  highCut: 10500, tailGain: 1.0 },
  studio:         { decay: 0.46, size: 0.35, damping: 0.58, predelay: 6,  brightness: 0.52, earlyGain: 0.58, earlySpan: 38,  earlyCount: 18, flutterMs: 0,    flutterGain: 0,    buildMs: 8,  lowCut: 85,  highCut: 9000,  tailGain: 0.82 },
  bathroom:       { decay: 0.66, size: 0.24, damping: 0.14, predelay: 2,  brightness: 0.86, earlyGain: 0.85, earlySpan: 28,  earlyCount: 20, flutterMs: 13.5, flutterGain: 0.34, buildMs: 4,  lowCut: 140, highCut: 15500, tailGain: 0.95 },
  closet:         { decay: 0.17, size: 0.12, damping: 0.78, predelay: 1,  brightness: 0.32, earlyGain: 0.78, earlySpan: 14,  earlyCount: 12, flutterMs: 0,    flutterGain: 0,    buildMs: 3,  lowCut: 130, highCut: 4800,  tailGain: 0.65 },
  car:            { decay: 0.22, size: 0.16, damping: 0.68, predelay: 2,  brightness: 0.36, earlyGain: 0.88, earlySpan: 18,  earlyCount: 14, flutterMs: 7.5,  flutterGain: 0.22, buildMs: 3,  lowCut: 110, highCut: 5500,  tailGain: 0.72, boxyHz: 320 },
  stairwell:      { decay: 1.55, size: 0.55, damping: 0.22, predelay: 9,  brightness: 0.78, earlyGain: 0.76, earlySpan: 68,  earlyCount: 24, flutterMs: 21.0, flutterGain: 0.38, buildMs: 14, lowCut: 120, highCut: 13500, tailGain: 1.0 },
  hall:           { decay: 1.85, size: 0.68, damping: 0.40, predelay: 18, brightness: 0.56, earlyGain: 0.58, earlySpan: 85,  earlyCount: 28, flutterMs: 0,    flutterGain: 0,    buildMs: 28, lowCut: 65,  highCut: 10000, tailGain: 1.0 },
  concert_hall:   { decay: 2.55, size: 0.82, damping: 0.42, predelay: 26, brightness: 0.55, earlyGain: 0.55, earlySpan: 115, earlyCount: 34, flutterMs: 0,    flutterGain: 0,    buildMs: 48, lowCut: 55,  highCut: 9500,  tailGain: 1.0 },
  cathedral:      { decay: 3.72, size: 0.96, damping: 0.64, predelay: 34, brightness: 0.32, earlyGain: 0.38, earlySpan: 145, earlyCount: 32, flutterMs: 0,    flutterGain: 0,    buildMs: 85, lowCut: 50,  highCut: 6200,  tailGain: 1.0 },
  church:         { decay: 2.65, size: 0.78, damping: 0.50, predelay: 22, brightness: 0.46, earlyGain: 0.50, earlySpan: 105, earlyCount: 28, flutterMs: 0,    flutterGain: 0,    buildMs: 42, lowCut: 60,  highCut: 8200,  tailGain: 1.0 },
  cave:           { decay: 3.10, size: 0.88, damping: 0.62, predelay: 28, brightness: 0.28, earlyGain: 0.70, earlySpan: 220, earlyCount: 26, flutterMs: 47.0, flutterGain: 0.26, buildMs: 55, lowCut: 45,  highCut: 5000,  tailGain: 0.95, irregular: true },
  tunnel:         { decay: 2.25, size: 0.75, damping: 0.38, predelay: 14, brightness: 0.48, earlyGain: 0.72, earlySpan: 140, earlyCount: 24, flutterMs: 31.0, flutterGain: 0.44, buildMs: 22, lowCut: 80,  highCut: 7800,  tailGain: 0.95, boxyHz: 240 },
  parking_garage: { decay: 2.35, size: 0.80, damping: 0.24, predelay: 16, brightness: 0.74, earlyGain: 0.75, earlySpan: 130, earlyCount: 28, flutterMs: 27.5, flutterGain: 0.36, buildMs: 18, lowCut: 95,  highCut: 12500, tailGain: 1.0 },
  warehouse:      { decay: 2.95, size: 0.90, damping: 0.32, predelay: 30, brightness: 0.66, earlyGain: 0.66, earlySpan: 165, earlyCount: 30, flutterMs: 41.0, flutterGain: 0.24, buildMs: 34, lowCut: 70,  highCut: 11200, tailGain: 1.0 },
  stadium:        { decay: 2.15, size: 0.95, damping: 0.52, predelay: 52, brightness: 0.48, earlyGain: 0.78, earlySpan: 340, earlyCount: 18, flutterMs: 0,    flutterGain: 0,    buildMs: 65, lowCut: 85,  highCut: 7500,  tailGain: 0.82, irregular: true },
  forest:         { decay: 0.26, size: 0.50, damping: 0.55, predelay: 6,  brightness: 0.48, earlyGain: 1.0,  earlySpan: 165, earlyCount: 14, flutterMs: 0,    flutterGain: 0,    buildMs: 0,  lowCut: 120, highCut: 7000,  tailGain: 0, isOutdoor: true },
  outdoor:        { decay: 0.18, size: 0.40, damping: 0.50, predelay: 4,  brightness: 0.55, earlyGain: 1.0,  earlySpan: 125, earlyCount: 7,  flutterMs: 0,    flutterGain: 0,    buildMs: 0,  lowCut: 100, highCut: 8500,  tailGain: 0, isOutdoor: true },
  canyon:         { decay: 2.20, size: 0.92, damping: 0.55, predelay: 140, brightness: 0.44, earlyGain: 1.0, earlySpan: 1600, earlyCount: 9, flutterMs: 0,    flutterGain: 0,    buildMs: 0,  lowCut: 90,  highCut: 6500,  tailGain: 0, isCanyon: true },
  plate:          { decay: 2.05, size: 0.62, damping: 0.20, predelay: 1,  brightness: 0.84, earlyGain: 0.25, earlySpan: 18,  earlyCount: 16, flutterMs: 0,    flutterGain: 0,    buildMs: 2,  lowCut: 130, highCut: 16000, tailGain: 1.0 },
  spring:         { decay: 1.40, size: 0.50, damping: 0.36, predelay: 2,  brightness: 0.66, earlyGain: 0.40, earlySpan: 35,  earlyCount: 10, flutterMs: 36.0, flutterGain: 0.55, buildMs: 4,  lowCut: 180, highCut: 5200,  tailGain: 0.80, isSpring: true },
  chamber:        { decay: 1.35, size: 0.56, damping: 0.38, predelay: 8,  brightness: 0.60, earlyGain: 0.55, earlySpan: 50,  earlyCount: 26, flutterMs: 0,    flutterGain: 0,    buildMs: 10, lowCut: 95,  highCut: 10200, tailGain: 1.0 },
};

// Modal resonance tables [freqHz, amplitude, decaySeconds] for wooden instrument bodies.
const SPC_BODY_PRESETS = {
  guitar_body: {
    duration: 0.09,
    directTap: 0.28,
    lowCut: 75,
    highCut: 7500,
    modes: [
      [98, 1.0, 0.024], [196, 0.92, 0.022], [248, 0.62, 0.018], [388, 0.58, 0.017],
      [485, 0.50, 0.015], [615, 0.42, 0.014], [790, 0.36, 0.012], [965, 0.34, 0.011],
      [1190, 0.30, 0.010], [1480, 0.28, 0.009], [1820, 0.24, 0.008], [2240, 0.22, 0.007],
      [2760, 0.18, 0.006], [3350, 0.14, 0.005], [4120, 0.10, 0.004], [5200, 0.06, 0.003],
    ],
  },
  violin_body: {
    duration: 0.06,
    directTap: 0.24,
    lowCut: 190,
    highCut: 9500,
    modes: [
      [278, 0.95, 0.016], [462, 1.0, 0.015], [534, 0.88, 0.014], [715, 0.52, 0.012],
      [940, 0.46, 0.011], [1220, 0.42, 0.010], [1640, 0.38, 0.009], [2180, 0.62, 0.008],
      [2560, 0.70, 0.008], [2980, 0.55, 0.007], [3620, 0.34, 0.006], [4480, 0.22, 0.005],
      [5650, 0.14, 0.004], [7100, 0.08, 0.003],
    ],
  },
  cello_body: {
    duration: 0.105,
    directTap: 0.26,
    lowCut: 65,
    highCut: 6200,
    modes: [
      [128, 1.0, 0.028], [214, 0.95, 0.025], [268, 0.82, 0.022], [395, 0.60, 0.019],
      [520, 0.52, 0.017], [685, 0.46, 0.015], [880, 0.40, 0.013], [1140, 0.36, 0.011],
      [1460, 0.30, 0.010], [1890, 0.24, 0.008], [2380, 0.18, 0.007], [3050, 0.12, 0.005],
      [3900, 0.08, 0.004], [4850, 0.05, 0.003],
    ],
  },
  piano_soundboard: {
    duration: 0.14,
    directTap: 0.30,
    lowCut: 55,
    highCut: 9000,
    modes: [
      [78, 0.85, 0.036], [134, 0.92, 0.034], [212, 0.88, 0.030], [318, 0.78, 0.026],
      [445, 0.72, 0.024], [590, 0.66, 0.021], [765, 0.58, 0.019], [980, 0.52, 0.017],
      [1240, 0.48, 0.015], [1560, 0.44, 0.013], [1940, 0.38, 0.012], [2410, 0.34, 0.010],
      [2980, 0.28, 0.009], [3680, 0.22, 0.007], [4520, 0.16, 0.006], [5600, 0.10, 0.005],
      [6900, 0.06, 0.004],
    ],
  },
  wooden_box: {
    duration: 0.068,
    directTap: 0.35,
    lowCut: 90,
    highCut: 4800,
    modes: [
      [148, 1.0, 0.018], [276, 0.84, 0.015], [418, 0.68, 0.012], [615, 0.52, 0.010],
      [875, 0.38, 0.008], [1280, 0.26, 0.007], [1790, 0.18, 0.005], [2540, 0.11, 0.004],
      [3480, 0.06, 0.003],
    ],
  },
};

// Band-limiting, cone resonance, and baffle comb definitions for speaker cabinets & lo-fi devices.
const SPC_CABINET_PRESETS = {
  amp_1x12: {
    duration: 0.032,
    hp: [88, 88],
    lp: [4600, 5600],
    bells: [[135, 1.4, 4.5], [520, 1.8, -3.0], [2350, 2.2, 6.0], [3800, 3.2, 3.5]],
    combs: [[0.42, -0.24], [1.15, 0.16]],
    taps: [[2.4, 0.16], [4.9, -0.10], [8.2, 0.06]],
  },
  amp_4x12: {
    duration: 0.036,
    hp: [76, 76],
    lp: [4200, 4800, 5400],
    bells: [[112, 1.7, 6.5], [430, 1.5, -4.5], [1850, 2.5, 5.5], [3250, 3.4, 6.0]],
    combs: [[0.34, -0.32], [0.78, -0.24], [1.45, 0.18]],
    taps: [[2.1, 0.18], [4.3, -0.14], [7.6, 0.09], [11.5, -0.05]],
  },
  bass_cab: {
    duration: 0.038,
    hp: [42, 42],
    lp: [2900, 3600],
    bells: [[82, 1.3, 5.5], [175, 1.6, 3.0], [650, 1.4, -3.0], [1600, 2.0, 2.5]],
    combs: [[0.65, -0.20], [1.8, 0.14]],
    taps: [[3.0, 0.15], [6.5, -0.09], [11.0, 0.05]],
  },
  telephone: {
    // 6th-order HPF (~420 Hz) + 6th-order LPF (~2900 Hz) strongly cuts <250 Hz and >4 kHz.
    duration: 0.028,
    hp: [420, 440, 460],
    lp: [2850, 2950, 3050],
    bells: [[1250, 2.4, 5.0], [2250, 3.0, 4.0]],
    combs: [[0.28, -0.18]],
    taps: [[1.6, 0.10], [3.4, -0.05]],
  },
  radio: {
    duration: 0.028,
    hp: [360, 380],
    lp: [3900, 4300],
    bells: [[1450, 2.6, 6.5], [2700, 2.4, 3.0], [720, 2.0, -3.5]],
    combs: [[0.52, -0.25], [1.05, 0.14]],
    taps: [[1.9, 0.15], [4.1, -0.08]],
  },
  megaphone: {
    duration: 0.034,
    hp: [520, 560, 600],
    lp: [3900, 4300],
    bells: [[1320, 3.6, 9.0], [2680, 4.0, 7.5], [880, 2.2, 3.5]],
    combs: [[0.48, 0.34], [1.12, -0.24]],
    taps: [[2.8, 0.22], [5.8, -0.14], [9.4, 0.08]],
  },
  laptop_speaker: {
    duration: 0.024,
    hp: [310, 340],
    lp: [9500, 11500],
    bells: [[920, 3.0, 5.5], [2550, 2.8, 6.0], [5400, 3.2, 4.5], [1600, 2.2, -5.0]],
    combs: [[0.22, -0.28], [0.64, 0.18]],
    taps: [[1.3, 0.12], [2.9, -0.06]],
  },
  phone_speaker: {
    duration: 0.022,
    hp: [440, 480],
    lp: [8500, 10000],
    bells: [[1850, 3.2, 6.5], [3750, 3.5, 5.5], [1050, 2.0, -4.0]],
    combs: [[0.18, -0.26], [0.51, 0.16]],
    taps: [[1.1, 0.10], [2.4, -0.05]],
  },
};

function spcApplyTailFadeAndSanitize(L, R, fadeFrac = 0.06) {
  const n = L.length;
  const fadeLen = Math.max(8, Math.min(n >> 2, Math.round(n * fadeFrac)));
  const start = n - fadeLen;
  for (let i = 0; i < fadeLen; i++) {
    const w = 0.5 * (1 + Math.cos((Math.PI * (i + 1)) / fadeLen));
    L[start + i] *= w;
    R[start + i] *= w;
  }
  for (let i = 0; i < n; i++) {
    L[i] = sanitizeSample(L[i]);
    R[i] = sanitizeSample(R[i]);
  }
}

function spcApplyStereoWidth(L, R, width) {
  const w = clamp(width, 0, 1);
  if (w >= 0.999) return;
  for (let i = 0; i < L.length; i++) {
    const mid = 0.5 * (L[i] + R[i]);
    const side = 0.5 * (L[i] - R[i]) * w;
    L[i] = mid + side;
    R[i] = mid - side;
  }
}

function spcNormalizeRoomIr(L, R, targetEnergy = 0.85) {
  let eL = 0; let eR = 0; let peak = 0;
  for (let i = 0; i < L.length; i++) {
    const a = L[i]; const b = R[i];
    eL += a * a; eR += b * b;
    const m = Math.max(Math.abs(a), Math.abs(b));
    if (m > peak) peak = m;
  }
  const rmsEnergy = Math.sqrt(0.5 * (eL + eR));
  if (rmsEnergy < 1e-12) return;
  let scale = targetEnergy / rmsEnergy;
  if (peak * scale > 0.98) scale = 0.98 / peak;
  for (let i = 0; i < L.length; i++) {
    L[i] = sanitizeSample(L[i] * scale);
    R[i] = sanitizeSample(R[i] * scale);
  }
}

// Normalizes short body/cabinet IRs so passband gain stays near unity without clipping.
function spcNormalizeInsertIr(L, R, sampleRate) {
  const n = L.length;
  const fftN = spcNextPow2(Math.max(512, Math.min(8192, n * 2)));
  const plan = spcGetFftPlan(fftN);
  const re = new Float64Array(fftN);
  const im = new Float64Array(fftN);
  const copyLen = Math.min(n, fftN);
  for (let i = 0; i < copyLen; i++) {
    re[i] = 0.5 * (L[i] + R[i]);
  }
  spcFftForward(re, im, plan);

  const half = fftN >> 1;
  let maxMag = 0;
  let eSum = 0;
  let count = 0;
  const loBin = Math.max(1, Math.round((80 * fftN) / sampleRate));
  const hiBin = Math.min(half, Math.round((12000 * fftN) / sampleRate));
  for (let k = loBin; k <= hiBin; k++) {
    const m = Math.hypot(re[k], im[k]);
    if (m > maxMag) maxMag = m;
    eSum += m * m;
    count++;
  }
  const rmsMag = count > 0 ? Math.sqrt(eSum / count) : 1;
  // Target ~0.95 max passband response and sensible overall energy so tones neither clip nor vanish.
  const ref = Math.max(1e-6, 0.65 * maxMag + 0.35 * rmsMag);
  let scale = 0.92 / ref;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (p > peak) peak = p;
  }
  if (peak * scale > 0.98) scale = 0.98 / peak;
  for (let i = 0; i < n; i++) {
    L[i] = sanitizeSample(L[i] * scale);
    R[i] = sanitizeSample(R[i] * scale);
  }
}

function spcBuildBodyIr(preset, opts, sr, seed) {
  const size = spcNum(opts.size, 0.5, 0, 1);
  const damping = spcNum(opts.damping, 0.3, 0, 1);
  const brightness = spcNum(opts.brightness, 0.55, 0, 1);
  const width = spcNum(opts.width, 0.7, 0, 1);
  const pitchScale = Math.pow(2, (0.5 - size) * 0.7);
  const decayScale = opts.decay !== undefined
    ? clamp(spcNum(opts.decay, preset.duration, 0.02, 1.5) / preset.duration, 0.25, 4)
    : (0.75 + size * 0.5) * (1.25 - damping * 0.65);

  const dur = clamp(preset.duration * decayScale, 0.025, 0.6);
  const len = Math.max(128, Math.round(dur * sr));
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const rng = new XorShift32(seed ^ 0x4b1d2e3f);

  // Direct bridge/top wood tap preserves transient clarity.
  const tapAmp = preset.directTap * (0.7 + 0.6 * brightness);
  L[0] += tapAmp;
  R[0] += tapAmp;
  const tap2 = Math.min(len - 1, Math.max(1, Math.round(0.00045 * sr)));
  L[tap2] += tapAmp * 0.25;
  R[Math.min(len - 1, tap2 + 2)] += tapAmp * 0.25;

  // Modal resonator bank: each wood mode is a damped sinusoid with subtle stereo decorrelation.
  const invSr = 1 / sr;
  for (let m = 0; m < preset.modes.length; m++) {
    const [baseHz, baseAmp, baseTau] = preset.modes[m];
    const freqL = clamp(baseHz * pitchScale * (1 + rng.nextBipolar() * 0.008), 30, 0.44 * sr);
    const freqR = clamp(freqL * (1 + rng.nextBipolar() * 0.006 * width), 30, 0.44 * sr);
    const brightTilt = Math.pow(clamp(freqL / 800, 0.2, 8), (brightness - 0.5) * 0.8);
    const amp = baseAmp * brightTilt;
    // Decay tau chosen so modes fall below -66 dB before buffer end.
    const tau = Math.min(dur * 0.145, Math.max(0.0018, baseTau * decayScale * (1 - damping * 0.45)));
    const decayMul = Math.exp(-invSr / tau);
    const wL = TAU * freqL * invSr;
    const wR = TAU * freqR * invSr;
    const phiL = rng.range(0, 0.35);
    const phiR = phiL + rng.nextBipolar() * 0.9 * width;

    // Fast 2-step recurrence oscillator avoids Math.sin per sample.
    const cosL = Math.cos(wL); const sinL = Math.sin(wL);
    const cosR = Math.cos(wR); const sinR = Math.sin(wR);
    let sL = Math.sin(phiL) * amp; let cL = Math.cos(phiL) * amp;
    let sR = Math.sin(phiR) * amp; let cR = Math.cos(phiR) * amp;
    const stopIdx = Math.min(len, Math.ceil(tau * 8.5 * sr));
    for (let i = 0; i < stopIdx; i++) {
      L[i] += sL;
      R[i] += sR;
      const nsL = (sL * cosL + cL * sinL) * decayMul;
      const ncL = (cL * cosL - sL * sinL) * decayMul;
      sL = nsL; cL = ncL;
      const nsR = (sR * cosR + cR * sinR) * decayMul;
      const ncR = (cR * cosR - sR * sinR) * decayMul;
      sR = nsR; cR = ncR;
    }
  }

  spcApplyBiquadInPlace(L, spcMakeBiquad('highpass', preset.lowCut, 0.707, 0, sr));
  spcApplyBiquadInPlace(R, spcMakeBiquad('highpass', preset.lowCut, 0.707, 0, sr));
  const hiHz = clamp(preset.highCut * (0.55 + brightness * 0.9), 1500, 0.45 * sr);
  spcApplyBiquadInPlace(L, spcMakeBiquad('lowpass', hiHz, 0.707, 0, sr));
  spcApplyBiquadInPlace(R, spcMakeBiquad('lowpass', hiHz, 0.707, 0, sr));

  spcApplyStereoWidth(L, R, width);
  spcApplyTailFadeAndSanitize(L, R, 0.1);
  spcNormalizeInsertIr(L, R, sr);
  return { left: L, right: R };
}

function spcBuildCabinetIr(preset, opts, sr, seed) {
  const brightness = spcNum(opts.brightness, 0.5, 0, 1);
  const width = spcNum(opts.width, 0.5, 0, 1);
  const size = spcNum(opts.size, 0.5, 0, 1);
  const dur = clamp(
    opts.decay !== undefined ? spcNum(opts.decay, preset.duration, 0.01, 0.25) : preset.duration * (0.8 + size * 0.4),
    0.015,
    0.2,
  );
  const len = Math.max(256, Math.round(dur * sr));
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const rng = new XorShift32(seed ^ 0x71c3a5d9);

  // Unit impulse plus subtle stereo cabinet micro-reflections & baffle comb notches.
  L[0] = 1;
  R[0] = 1;
  for (const [ms, gain] of preset.combs) {
    const dL = clamp(Math.round(ms * 0.001 * sr * (0.9 + size * 0.2)), 1, len - 2);
    const dR = clamp(Math.round(dL * (1 + rng.nextBipolar() * 0.08 * width)), 1, len - 2);
    L[dL] += gain;
    R[dR] += gain;
  }
  for (const [ms, gain] of preset.taps) {
    const dL = clamp(Math.round(ms * 0.001 * sr * (0.85 + size * 0.3)), 1, len - 2);
    const dR = clamp(Math.round(dL * (1 + rng.nextBipolar() * 0.12 * width)), 1, len - 2);
    L[dL] += gain * (1 + rng.nextBipolar() * 0.1 * width);
    R[dR] += gain * (1 + rng.nextBipolar() * 0.1 * width);
  }

  const lpScale = 0.72 + brightness * 0.56;
  const filterChannel = (buf, sideSign) => {
    for (const fc of preset.hp) {
      spcApplyBiquadInPlace(buf, spcMakeBiquad('highpass', fc, 0.707, 0, sr));
    }
    for (const fc of preset.lp) {
      spcApplyBiquadInPlace(buf, spcMakeBiquad('lowpass', clamp(fc * lpScale, 400, 0.45 * sr), 0.707, 0, sr));
    }
    for (const [fc, q, gDb] of preset.bells) {
      const fDetuned = fc * (1 + sideSign * 0.015 * width);
      spcApplyBiquadInPlace(buf, spcMakeBiquad('bell', fDetuned, q, gDb, sr));
    }
  };
  filterChannel(L, -1);
  filterChannel(R, 1);

  spcApplyStereoWidth(L, R, width);
  spcApplyTailFadeAndSanitize(L, R, 0.12);
  spcNormalizeInsertIr(L, R, sr);
  return { left: L, right: R };
}

function spcBuildSpringIr(preset, opts, sr, seed) {
  const size = spcNum(opts.size, preset.size, 0, 1);
  const damping = spcNum(opts.damping, preset.damping, 0, 1);
  const brightness = spcNum(opts.brightness, preset.brightness, 0, 1);
  const width = spcNum(opts.width, 0.8, 0, 1);
  const decaySec = opts.decay !== undefined
    ? spcNum(opts.decay, preset.decay, 0.15, 8)
    : clamp(preset.decay * (0.6 + size * 0.8), 0.25, 5);
  const predelaySec = spcNum(opts.predelay ?? opts.pre_delay ?? opts.preDelay ?? opts.pre_delay_ms, preset.predelay, 0, 250) * 0.001;
  const totalDur = clamp(predelaySec + decaySec * 1.15, 0.2, 9);
  const len = Math.max(512, Math.round(totalDur * sr));
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const rng = new XorShift32(seed ^ 0x3a91e5c7);

  // Periodic spring-bounce impulse train with alternating polarity + metallic shimmer.
  const bounceSec = (0.026 + size * 0.022);
  const preSamples = Math.min(len - 1, Math.round(predelaySec * sr));
  const decayRate = 6.9078 / decaySec;
  const bounceCount = Math.min(60, Math.ceil((decaySec * 1.05) / bounceSec));

  for (let b = 0; b < bounceCount; b++) {
    const t = b * bounceSec;
    const amp = Math.exp(-decayRate * t) * (b % 2 === 0 ? 1 : -0.92);
    const idxL = preSamples + Math.round((t + rng.nextBipolar() * 0.0012) * sr);
    const idxR = preSamples + Math.round((t + (0.002 + rng.nextBipolar() * 0.0018) * width) * sr);
    if (idxL >= 0 && idxL < len) L[idxL] += amp;
    if (idxR >= 0 && idxR < len) R[idxR] += amp * 0.96;
  }

  // Add decaying metallic spring noise bed under the bounces.
  for (let i = preSamples; i < len; i++) {
    const t = (i - preSamples) / sr;
    const env = Math.exp(-decayRate * t * (1.05 + damping * 0.25));
    L[i] += rng.nextBipolar() * env * 0.12;
    R[i] += rng.nextBipolar() * env * 0.12;
  }

  // Cascade of 28 first-order dispersive allpass stages creates the signature spring "boing" chirp.
  const applyDispersion = (buf, coeff, stages) => {
    for (let s = 0; s < stages; s++) {
      let xPrev = 0;
      let yPrev = 0;
      for (let i = 0; i < buf.length; i++) {
        const x = buf[i];
        const y = -coeff * x + xPrev + coeff * yPrev;
        xPrev = x;
        yPrev = sanitizeSample(y);
        buf[i] = yPrev;
      }
    }
  };
  applyDispersion(L, 0.68, 26);
  applyDispersion(R, 0.65, 28);

  // Enforce clean exponential decay envelope after dispersion so tail always finishes < -60 dB.
  for (let i = preSamples; i < len; i++) {
    const t = (i - preSamples) / sr;
    const guard = Math.exp(-6.9078 * Math.max(0, t - decaySec * 0.85) / Math.max(0.05, decaySec * 0.25));
    L[i] *= guard;
    R[i] *= guard;
  }

  const hiHz = clamp(2400 + brightness * 4200 * (1 - damping * 0.4), 1200, 9000);
  spcApplyBiquadInPlace(L, spcMakeBiquad('highpass', preset.lowCut, 0.707, 0, sr));
  spcApplyBiquadInPlace(R, spcMakeBiquad('highpass', preset.lowCut, 0.707, 0, sr));
  spcApplyBiquadInPlace(L, spcMakeBiquad('lowpass', hiHz, 0.8, 0, sr));
  spcApplyBiquadInPlace(R, spcMakeBiquad('lowpass', hiHz, 0.8, 0, sr));
  spcApplyBiquadInPlace(L, spcMakeBiquad('bell', 1350, 2.2, 4.5, sr));
  spcApplyBiquadInPlace(R, spcMakeBiquad('bell', 1480, 2.2, 4.5, sr));

  spcApplyStereoWidth(L, R, width);
  spcApplyTailFadeAndSanitize(L, R, 0.07);
  spcNormalizeRoomIr(L, R, 0.85);
  return { left: L, right: R };
}

function spcBuildRoomIr(preset, opts, sr, seed) {
  const size = spcNum(opts.size, preset.size, 0, 1);
  const damping = spcNum(opts.damping, preset.damping, 0, 1);
  const brightness = spcNum(opts.brightness, preset.brightness, 0, 1);
  const width = spcNum(opts.width, 0.85, 0, 1);
  const predelayMs = spcNum(opts.predelay ?? opts.pre_delay ?? opts.preDelay ?? opts.pre_delay_ms, preset.predelay, 0, 250);
  const predelaySec = predelayMs * 0.001;

  // Size scales default decay when caller does not explicitly override decay.
  const sizeRatio = clamp((0.35 + 1.3 * size) / Math.max(0.15, 0.35 + 1.3 * preset.size), 0.35, 2.6);
  const decaySec = opts.decay !== undefined
    ? spcNum(opts.decay, preset.decay, 0.04, 12)
    : clamp(preset.decay * sizeRatio, 0.06, 10);

  // Total buffer runs slightly past RT60 (~1.12x) so tail drops cleanly below -65 dB before fading to 0.
  const totalDur = preset.isOutdoor
    ? clamp(predelaySec + Math.max(0.14, decaySec * 1.2), 0.14, 2.0)
    : preset.isCanyon
      ? clamp(predelaySec + decaySec * 1.08, 0.5, 6.0)
      : clamp(predelaySec + decaySec * 1.12, 0.12, 12.0);
  const len = Math.max(256, Math.round(totalDur * sr));
  const L = new Float32Array(len);
  const R = new Float32Array(len);

  const rngL = new XorShift32(seed ^ 0x9e3779b9);
  const rngR = rngL.fork(0x517cc1b7);
  const preSamples = Math.min(len - 8, Math.round(predelaySec * sr));

  // --- Outdoor / Forest: sparse discrete reflections only, NO dense tail ---
  if (preset.isOutdoor) {
    // Direct ground-plane & sparse distant reflections with air-damped pulse shapes.
    L[0] = 0.78;
    R[0] = 0.78;
    const tapSpan = (preset.earlySpan * 0.001) * (0.6 + size * 0.8);
    for (let t = 0; t < preset.earlyCount; t++) {
      const frac = (t + 0.5) / preset.earlyCount;
      const delaySec = predelaySec + 0.004 + tapSpan * Math.pow(frac, 1.35) * rngL.range(0.82, 1.18);
      const center = Math.round(delaySec * sr);
      if (center >= len - 8) continue;
      const amp = 0.36 * Math.exp(-5.5 * frac) * rngL.range(0.65, 1.15);
      const sign = rngL.nextFloat() < 0.5 ? 1 : -1;
      const pan = rngL.range(-0.9, 0.9) * width;
      const [pL, pR] = equalPowerPan(pan);
      const spreadL = Math.max(0, center + Math.round(rngL.nextBipolar() * 0.0005 * sr));
      const spreadR = Math.max(0, center + Math.round(rngR.nextBipolar() * 0.0015 * sr * width));
      // 3-sample lowpass-smoothed tap simulates soft foliage/ground bounce.
      const k0 = 0.25 * amp * sign;
      const k1 = 0.50 * amp * sign;
      if (spreadL > 0 && spreadL + 1 < len) {
        L[spreadL - 1] += k0 * pL; L[spreadL] += k1 * pL; L[spreadL + 1] += k0 * pL;
      }
      if (spreadR > 0 && spreadR + 1 < len) {
        R[spreadR - 1] += k0 * pR; R[spreadR] += k1 * pR; R[spreadR + 1] += k0 * pR;
      }
    }
    spcApplyStereoWidth(L, R, width);
    spcApplyTailFadeAndSanitize(L, R, 0.08);
    spcNormalizeRoomIr(L, R, 0.82);
    return { left: L, right: R };
  }

  // --- Canyon: widely spaced discrete late echoes that grow darker with distance ---
  if (preset.isCanyon) {
    const echoCount = Math.max(4, preset.earlyCount);
    const maxSpan = Math.min(totalDur - 0.06, Math.max(0.18, predelaySec + decaySec * 0.92));
    let cursor = Math.min(Math.max(0.04, predelaySec), Math.max(0.04, maxSpan - 0.04));
    for (let e = 0; e < echoCount && cursor < maxSpan; e++) {
      const progress = e / Math.max(1, echoCount - 1);
      const echoAmp = Math.exp(-5.2 * progress) * rngL.range(0.75, 1.0);
      const clusterSamples = Math.round((0.012 + progress * 0.022) * sr);
      const baseIdx = Math.round(cursor * sr);
      const pan = (e % 2 === 0 ? -1 : 1) * rngL.range(0.35, 0.85) * width;
      const [pL, pR] = equalPowerPan(pan);
      // One-pole lowpass softens distant rock reflections progressively.
      const lpCut = clamp(5200 * Math.pow(0.28, progress) * (0.5 + brightness), 450, 8000);
      const lpA = 1 - Math.exp((-TAU * lpCut) / sr);
      let lpL = 0; let lpR = 0;
      for (let j = 0; j < clusterSamples && baseIdx + j < len; j++) {
        const u = j / clusterSamples;
        const win = Math.sin(Math.PI * u) * Math.exp(-3.2 * u);
        lpL += lpA * (rngL.nextBipolar() - lpL);
        lpR += lpA * (rngR.nextBipolar() - lpR);
        L[baseIdx + j] += lpL * win * echoAmp * pL;
        R[baseIdx + j] += lpR * win * echoAmp * pR;
      }
      cursor += (0.14 + 0.16 * size) * rngL.range(0.85, 1.25);
    }
    spcApplyBiquadInPlace(L, spcMakeBiquad('highpass', preset.lowCut, 0.707, 0, sr));
    spcApplyBiquadInPlace(R, spcMakeBiquad('highpass', preset.lowCut, 0.707, 0, sr));
    spcApplyStereoWidth(L, R, width);
    spcApplyTailFadeAndSanitize(L, R, 0.07);
    spcNormalizeRoomIr(L, R, 0.85);
    return { left: L, right: R };
  }

  // --- Image-source style early reflections ---
  const earlySpanSec = (preset.earlySpan * 0.001) * clamp(0.45 + size * 0.9, 0.3, 1.8);
  const earlyCount = preset.earlyCount;
  // Virtual shoebox room dimensions in meters (speed of sound = 343 m/s) for realistic early tap timing.
  const dimX = 2.2 + size * 18;
  const dimY = 1.8 + size * 14;
  const dimZ = 2.4 + size * 9;
  const invC = 1 / 343;

  for (let i = 0; i < earlyCount; i++) {
    let tapSec;
    if (i < 6) {
      // First-order 6-wall image reflections.
      const dist = i < 2 ? dimX * (0.65 + i * 0.35) : i < 4 ? dimY * (0.6 + (i - 2) * 0.4) : dimZ * (0.7 + (i - 4) * 0.35);
      tapSec = predelaySec + Math.min(earlySpanSec, dist * invC) * rngL.range(0.88, 1.12);
    } else {
      const frac = (i - 5) / Math.max(1, earlyCount - 5);
      const jitter = preset.irregular ? rngL.range(0.55, 1.45) : rngL.range(0.86, 1.14);
      tapSec = predelaySec + earlySpanSec * Math.pow(frac, 1.15) * jitter;
    }
    const idx = Math.round(tapSec * sr);
    if (idx < 0 || idx >= len - 4) continue;
    const atten = (1 / (1 + tapSec * 8)) * preset.earlyGain * rngL.range(0.6, 1.1);
    const sign = rngL.nextFloat() < 0.5 ? 1 : -1;
    const pan = rngL.range(-0.95, 0.95) * width;
    const [pL, pR] = equalPowerPan(pan);
    const itd = Math.round(pan * 0.00055 * sr); // Interaural time difference up to ~0.55 ms
    const iL = clamp(idx - itd, 0, len - 2);
    const iR = clamp(idx + itd, 0, len - 2);
    L[iL] += atten * sign * pL;
    R[iR] += atten * sign * pR;
    // Slight reflection smearing for natural wall absorption.
    const smear = 0.28 * (1 - brightness * 0.5);
    L[iL + 1] += atten * sign * pL * smear;
    R[iR + 1] += atten * sign * pR * smear;
  }

  // Optional parallel-wall flutter echo (bathroom, stairwell, tunnel, parking_garage, warehouse).
  if (preset.flutterMs > 0 && preset.flutterGain > 0) {
    const fltSec = preset.flutterMs * 0.001 * (0.75 + size * 0.5);
    const fltCount = Math.min(28, Math.floor((decaySec * 0.75) / fltSec));
    for (let f = 1; f <= fltCount; f++) {
      const t = predelaySec + f * fltSec;
      const idx = Math.round(t * sr);
      if (idx >= len - 2) break;
      const amp = preset.flutterGain * Math.exp((-6.0 * t) / decaySec) * (f % 2 === 0 ? 1 : -0.88);
      const rOff = Math.round(rngR.nextBipolar() * 0.0006 * sr * width);
      L[idx] += amp;
      R[clamp(idx + rOff, 0, len - 1)] += amp * 0.95;
    }
  }

  // --- Late Reverberant Tail with 2-band frequency-dependent decay (air absorption) ---
  if (preset.tailGain > 0) {
    const rtLow = decaySec;
    // Higher damping makes high frequencies decay much faster than lows.
    const rtHigh = Math.max(0.05, decaySec * clamp(1.0 - 0.72 * damping, 0.14, 1.0));
    const rateLow = 6.9078 / rtLow;
    const rateHigh = 6.9078 / rtHigh;
    const buildSec = Math.max(0.001, (preset.buildMs * 0.001) * (0.6 + size * 0.7));

    // One-pole crossover splits noise into low (<~1.3 kHz) and high (>~1.3 kHz) bands.
    const splitHz = clamp(900 + brightness * 1100, 600, 2600);
    const splitA = 1 - Math.exp((-TAU * splitHz) / sr);
    const lowW = 0.65 + (1 - brightness) * 0.55;
    const highW = 0.25 + brightness * 0.95;
    const tailGain = preset.tailGain * 0.24;

    // Step-multiplicative exponentials avoid Math.exp in the inner loop (huge speedup on 4s cathedral!).
    const invSr = 1 / sr;
    const stepLow = Math.exp(-rateLow * invSr);
    const stepHigh = Math.exp(-rateHigh * invSr);
    const stepBuild = Math.exp(-invSr / buildSec);

    let envLow = 1;
    let envHigh = 1;
    let buildInv = 1;
    let lpL = 0;
    let lpR = 0;

    // Slight irregular cavern modulation when preset.irregular is set.
    const irregAmp = preset.irregular ? 0.28 : 0;
    const irregW = (TAU * 7.3) * invSr;

    for (let i = preSamples; i < len; i++) {
      const nL = rngL.nextBipolar();
      const nR = rngR.nextBipolar();
      lpL += splitA * (nL - lpL);
      lpR += splitA * (nR - lpR);
      const hiL = nL - lpL;
      const hiR = nR - lpR;

      let bloom = (1 - buildInv) * tailGain;
      if (irregAmp > 0) {
        bloom *= 1 + irregAmp * Math.sin((i - preSamples) * irregW);
      }

      L[i] += (lpL * lowW * envLow + hiL * highW * envHigh) * bloom;
      R[i] += (lpR * lowW * envLow + hiR * highW * envHigh) * bloom;

      envLow *= stepLow;
      envHigh *= stepHigh;
      buildInv *= stepBuild;
    }
  }

  // Final room tonal shaping (band edges + optional boxy cabin/tunnel resonance).
  if (preset.boxyHz) {
    spcApplyBiquadInPlace(L, spcMakeBiquad('bell', preset.boxyHz, 2.2, 5.5, sr));
    spcApplyBiquadInPlace(R, spcMakeBiquad('bell', preset.boxyHz * 1.04, 2.2, 5.5, sr));
  }
  const hiCut = clamp(preset.highCut * (0.45 + brightness * 1.1), 1400, 0.45 * sr);
  spcApplyBiquadInPlace(L, spcMakeBiquad('highpass', preset.lowCut, 0.707, 0, sr));
  spcApplyBiquadInPlace(R, spcMakeBiquad('highpass', preset.lowCut, 0.707, 0, sr));
  spcApplyBiquadInPlace(L, spcMakeBiquad('lowpass', hiCut, 0.707, 0, sr));
  spcApplyBiquadInPlace(R, spcMakeBiquad('lowpass', hiCut, 0.707, 0, sr));

  spcApplyStereoWidth(L, R, width);
  spcApplyTailFadeAndSanitize(L, R, 0.06);
  spcNormalizeRoomIr(L, R, 0.85);
  return { left: L, right: R };
}

export function makeImpulseResponse(kind, opts = {}, sampleRate = 48000) {
  const sr = clamp(Number.isFinite(sampleRate) ? sampleRate : 48000, 8000, 192000);
  const safeOpts = opts && typeof opts === 'object' ? opts : {};
  const resolved = spcResolveKind(kind);
  const seed = spcParseSeed(safeOpts.seed, 1);

  // Cache key includes all parameters that affect IR output so repeated calls are instant.
  const cacheKey = [
    resolved,
    Math.round(sr),
    safeOpts.size ?? '',
    safeOpts.decay ?? '',
    safeOpts.damping ?? '',
    safeOpts.predelay ?? safeOpts.pre_delay ?? safeOpts.preDelay ?? safeOpts.pre_delay_ms ?? '',
    safeOpts.brightness ?? '',
    safeOpts.width ?? '',
    seed,
  ].join('|');

  if (SPC_IR_CACHE.has(cacheKey)) {
    const hit = SPC_IR_CACHE.get(cacheKey);
    SPC_IR_CACHE.delete(cacheKey);
    SPC_IR_CACHE.set(cacheKey, hit);
    return hit;
  }

  let ir;
  if (Object.prototype.hasOwnProperty.call(SPC_BODY_PRESETS, resolved)) {
    ir = spcBuildBodyIr(SPC_BODY_PRESETS[resolved], safeOpts, sr, seed);
  } else if (Object.prototype.hasOwnProperty.call(SPC_CABINET_PRESETS, resolved)) {
    ir = spcBuildCabinetIr(SPC_CABINET_PRESETS[resolved], safeOpts, sr, seed);
  } else {
    const preset = SPC_ROOM_PRESETS[resolved] || SPC_ROOM_PRESETS.room;
    ir = preset.isSpring
      ? spcBuildSpringIr(preset, safeOpts, sr, seed)
      : spcBuildRoomIr(preset, safeOpts, sr, seed);
  }

  if (SPC_IR_CACHE.size >= SPC_IR_CACHE_MAX) {
    const oldest = SPC_IR_CACHE.keys().next().value;
    SPC_IR_CACHE.delete(oldest);
  }
  SPC_IR_CACHE.set(cacheKey, ir);
  return ir;
}

// ============================================================================
// Uniformly Partitioned FFT Stereo Convolution (Overlap-Save, 2-for-1 Real FFT)
// ============================================================================

function spcGetIrPartitions(irL, irR, blockSize) {
  const irLen = Math.min(irL.length, irR.length);
  const fftN = blockSize * 2;
  const half = blockSize;
  const bins = half + 1;
  const numParts = Math.ceil(irLen / blockSize);

  if (SPC_PART_CACHE) {
    let byBlock = SPC_PART_CACHE.get(irL);
    if (byBlock && byBlock.irR === irR && byBlock.map.has(blockSize)) {
      return byBlock.map.get(blockSize);
    }
  }

  const plan = spcGetFftPlan(fftN);
  const re = new Float64Array(fftN);
  const im = new Float64Array(fftN);

  const hLRe = new Array(numParts);
  const hLIm = new Array(numParts);
  const hRRe = new Array(numParts);
  const hRIm = new Array(numParts);

  for (let p = 0; p < numParts; p++) {
    re.fill(0);
    im.fill(0);
    const start = p * blockSize;
    const cnt = Math.min(blockSize, irLen - start);
    for (let i = 0; i < cnt; i++) {
      re[i] = sanitizeSample(irL[start + i]);
      im[i] = sanitizeSample(irR[start + i]);
    }
    const lRe = new Float32Array(bins);
    const lIm = new Float32Array(bins);
    const rRe = new Float32Array(bins);
    const rIm = new Float32Array(bins);
    spcRealFftPair(re, im, plan, lRe, lIm, rRe, rIm);
    hLRe[p] = lRe;
    hLIm[p] = lIm;
    hRRe[p] = rRe;
    hRIm[p] = rIm;
  }

  const parts = { numParts, bins, hLRe, hLIm, hRRe, hRIm };
  if (SPC_PART_CACHE) {
    let byBlock = SPC_PART_CACHE.get(irL);
    if (!byBlock || byBlock.irR !== irR) {
      byBlock = { irR, map: new Map() };
      SPC_PART_CACHE.set(irL, byBlock);
    }
    byBlock.map.set(blockSize, parts);
  }
  return parts;
}

export function convolveStereo(L, R, ir, { mix = 0.3, sampleRate = 48000 } = {}) {
  if (!L || !R || !ir || !ir.left) return;
  const sigLen = Math.min(L.length, R.length);
  const wetGain = spcNum(mix, 0.3, 0, 1);
  if (sigLen === 0 || wetGain <= 0) return;

  const irL = ir.left;
  const irR = ir.right || ir.left;
  const irLen = Math.min(irL.length, irR.length);
  if (irLen === 0) return;

  // Choose partition size to balance FFT count against FDL multiply-accumulate cost.
  let blockSize;
  if (irLen <= 64) {
    blockSize = 64;
  } else if (sigLen >= 500000 && irLen >= 32768) {
    // Large offline render (e.g. 3-minute audio through cathedral IR): 65536-pt FFT minimizes FDL work.
    blockSize = 32768;
  } else if (irLen >= 8192 && sigLen >= 16384) {
    blockSize = 16384;
  } else {
    blockSize = clamp(spcNextPow2(Math.min(irLen, Math.max(256, sigLen))), 64, 16384);
  }

  const fftN = blockSize * 2;
  const bins = blockSize + 1;
  const invN = 1 / fftN;
  const dryGain = 1 - wetGain;
  const plan = spcGetFftPlan(fftN);
  const parts = spcGetIrPartitions(irL, irR, blockSize);
  const numParts = parts.numParts;
  const { hLRe, hLIm, hRRe, hRIm } = parts;

  // Frequency delay line (ring of past input block spectra).
  const fdlLRe = new Array(numParts);
  const fdlLIm = new Array(numParts);
  const fdlRRe = new Array(numParts);
  const fdlRIm = new Array(numParts);
  for (let p = 0; p < numParts; p++) {
    fdlLRe[p] = new Float32Array(bins);
    fdlLIm[p] = new Float32Array(bins);
    fdlRRe[p] = new Float32Array(bins);
    fdlRIm[p] = new Float32Array(bins);
  }

  const accLRe = new Float64Array(bins);
  const accLIm = new Float64Array(bins);
  const accRRe = new Float64Array(bins);
  const accRIm = new Float64Array(bins);
  const fftRe = new Float64Array(fftN);
  const fftIm = new Float64Array(fftN);

  // Rolling 1-block dry history keeps overlap-save exact while writing output in-place.
  const prevDryL = new Float32Array(blockSize);
  const prevDryR = new Float32Array(blockSize);
  const curDryL = new Float32Array(blockSize);
  const curDryR = new Float32Array(blockSize);

  const numBlocks = Math.ceil(sigLen / blockSize);
  let fdlHead = 0;

  for (let m = 0; m < numBlocks; m++) {
    const start = m * blockSize;
    const cnt = Math.min(blockSize, sigLen - start);

    // Overlap-save input frame: [previous dry block, current dry block].
    for (let i = 0; i < blockSize; i++) {
      fftRe[i] = prevDryL[i];
      fftIm[i] = prevDryR[i];
    }
    for (let i = 0; i < cnt; i++) {
      const dl = sanitizeSample(L[start + i]);
      const dr = sanitizeSample(R[start + i]);
      curDryL[i] = dl;
      curDryR[i] = dr;
      fftRe[blockSize + i] = dl;
      fftIm[blockSize + i] = dr;
    }
    if (cnt < blockSize) {
      curDryL.fill(0, cnt);
      curDryR.fill(0, cnt);
      fftRe.fill(0, blockSize + cnt);
      fftIm.fill(0, blockSize + cnt);
    }

    // 2-for-1 real FFT stores current block spectra at fdlHead.
    spcRealFftPair(
      fftRe, fftIm, plan,
      fdlLRe[fdlHead], fdlLIm[fdlHead],
      fdlRRe[fdlHead], fdlRIm[fdlHead],
    );

    // Multiply-accumulate active IR partitions with past input spectra.
    accLRe.fill(0); accLIm.fill(0);
    accRRe.fill(0); accRIm.fill(0);
    const activeParts = m + 1 < numParts ? m + 1 : numParts;

    for (let p = 0; p < activeParts; p++) {
      let slot = fdlHead - p;
      if (slot < 0) slot += numParts;
      const xLr = fdlLRe[slot]; const xLi = fdlLIm[slot];
      const xRr = fdlRRe[slot]; const xRi = fdlRIm[slot];
      const bLr = hLRe[p]; const bLi = hLIm[p];
      const bRr = hRRe[p]; const bRi = hRIm[p];

      for (let k = 0; k < bins; k++) {
        const xlR = xLr[k]; const xlI = xLi[k];
        const hlR = bLr[k]; const hlI = bLi[k];
        accLRe[k] += xlR * hlR - xlI * hlI;
        accLIm[k] += xlR * hlI + xlI * hlR;

        const xrR = xRr[k]; const xrI = xRi[k];
        const hrR = bRr[k]; const hrI = bRi[k];
        accRRe[k] += xrR * hrR - xrI * hrI;
        accRIm[k] += xrR * hrI + xrI * hrR;
      }
    }

    // 2-for-1 inverse FFT; valid linear convolution lives in second half [blockSize .. fftN - 1].
    spcRealIfftPair(accLRe, accLIm, accRRe, accRIm, fftRe, fftIm, plan);

    for (let i = 0; i < cnt; i++) {
      const wetL = fftRe[blockSize + i] * invN;
      const wetR = -fftIm[blockSize + i] * invN;
      L[start + i] = sanitizeSample(dryGain * curDryL[i] + wetGain * wetL);
      R[start + i] = sanitizeSample(dryGain * curDryR[i] + wetGain * wetR);
    }

    // Save unmodified current block as next block's overlap prefix.
    prevDryL.set(curDryL);
    prevDryR.set(curDryR);

    fdlHead += 1;
    if (fdlHead >= numParts) fdlHead = 0;
  }
  void sampleRate;
}

export function applySpace(L, R, sampleRate = 48000, params = {}) {
  if (!L || !R) return;
  const p = params && typeof params === 'object' ? params : {};
  const rawKind = p.kind ?? p.room ?? p.ir ?? (p.type && spcNormalizeKey(p.type) !== 'space' ? p.type : 'room');
  const resolved = spcResolveKind(rawKind);
  const defaultMix = SPC_INSERT_KINDS.has(resolved) ? 1.0 : 0.3;
  const mix = spcNum(p.mix, defaultMix, 0, 1);
  if (mix <= 0) return;

  const ir = makeImpulseResponse(resolved, {
    size: p.size ?? p.room_size ?? p.roomSize,
    decay: p.decay ?? p.decay_s ?? p.decaySeconds,
    damping: p.damping,
    predelay: p.predelay ?? p.pre_delay ?? p.preDelay ?? p.pre_delay_ms ?? p.preDelayMs,
    brightness: p.brightness,
    width: p.width,
    seed: p.seed,
  }, sampleRate);

  convolveStereo(L, R, ir, { mix, sampleRate });
}

// ============================================================================
// Leslie Rotary Speaker (Dual-Rotor Horn + Drum with Inertia & Doppler)
// ============================================================================

function spcRotaryTargets(speedName) {
  const s = spcNormalizeKey(speedName);
  if (s === 'fast' || s === 'tremolo' || s === 'high') return [6.7, 5.8];
  if (s === 'brake' || s === 'stop' || s === 'off') return [0.0, 0.0];
  return [0.8, 0.7]; // 'slow' / 'chorale'
}

export function rotarySpeaker(L, R, sampleRate = 48000, params = {}) {
  if (!L || !R) return;
  const len = Math.min(L.length, R.length);
  if (len === 0) return;

  const sr = clamp(Number.isFinite(sampleRate) ? sampleRate : 48000, 8000, 192000);
  const p = params && typeof params === 'object' ? params : {};
  const mix = spcNum(p.mix, 1.0, 0, 1);
  if (mix <= 0) return;

  const speedName = spcNormalizeKey(p.speed ?? 'slow') || 'slow';
  const [initHornHz, initDrumHz] = spcRotaryTargets(speedName);
  const changeAtSec = p.speed_change_at ?? p.speedChangeAt;
  const hasChange = changeAtSec !== undefined && changeAtSec !== null && changeAtSec !== '' && Number.isFinite(Number(changeAtSec));
  const changeSample = hasChange ? Math.max(0, Math.round(Number(changeAtSec) * sr)) : len + 1;
  const nextSpeedName = p.target_speed ?? p.targetSpeed ?? (speedName === 'fast' || speedName === 'tremolo' ? 'slow' : 'fast');
  const [nextHornHz, nextDrumHz] = hasChange ? spcRotaryTargets(nextSpeedName) : [initHornHz, initDrumHz];

  const crossoverHz = spcNum(p.crossover ?? p.crossover_hz ?? p.crossoverHz, 800, 200, 3000);
  const width = spcNum(p.width, 0.85, 0, 1);
  const drive = spcNum(p.drive, 0.18, 0, 1);

  // Complementary 2nd-order Butterworth crossover splits mono preamp signal into horn (HP) & drum (LP).
  const lpX1 = spcMakeBiquad('lowpass', crossoverHz, 0.7071, 0, sr);
  const hpX1 = spcMakeBiquad('highpass', crossoverHz, 0.7071, 0, sr);

  // Ring delay buffers for Doppler modulation (max ~6 ms).
  const bufSize = spcNextPow2(Math.ceil(0.008 * sr) + 16);
  const bufMask = bufSize - 1;
  const hornBuf = new Float32Array(bufSize);
  const drumBuf = new Float32Array(bufSize);
  let writeIdx = 0;

  // Mechanical rotor inertia time constants: lightweight horn ~1.0s, heavy wooden drum ~4.0s.
  const hornAccel = 1 - Math.exp(-3.0 / (1.0 * sr));
  const drumAccel = 1 - Math.exp(-3.0 / (4.0 * sr));

  let hornHz = initHornHz;
  let drumHz = initDrumHz;
  let hornPhase = 0;
  let drumPhase = 0.7;

  const invSr = 1 / sr;
  const stereoMicAngle = width * 2.4; // Up to ~137 degrees mic separation around cabinet
  const hornBaseDel = 0.0022 * sr;
  const hornModDel = 0.00058 * sr; // ~0.58 ms peak Doppler swing
  const drumBaseDel = 0.0028 * sr;
  const drumModDel = 0.00042 * sr;

  // Off-axis horn cabinet baffle lowpass states for L and R mics.
  let offAxisL = 0;
  let offAxisR = 0;
  const driveAmt = 1 + drive * 3.2;
  const driveNorm = 1 / Math.tanh(driveAmt);
  const dryGain = 1 - mix;

  const readFrac = (buf, wIdx, d) => {
    const di = Math.floor(d);
    const frac = d - di;
    const a = buf[(wIdx - di) & bufMask];
    const b = buf[(wIdx - di - 1) & bufMask];
    return a + (b - a) * frac;
  };

  for (let i = 0; i < len; i++) {
    const dryL = sanitizeSample(L[i]);
    const dryR = sanitizeSample(R[i]);

    // Sum to mono preamp (real Leslie takes a mono feed) + warm asymmetric tube saturation.
    let mono = 0.5 * (dryL + dryR);
    if (drive > 1e-4) {
      const u = mono * driveAmt;
      mono = Math.tanh(u + 0.12 * drive * u * u) * driveNorm;
    }

    // 2nd-order crossover into drum (bass) and horn (treble); invert HP phase so Butterworth sum stays flat.
    const yLp = lpX1.b0 * mono + lpX1.z1;
    lpX1.z1 = sanitizeSample(lpX1.b1 * mono - lpX1.a1 * yLp + lpX1.z2);
    lpX1.z2 = sanitizeSample(lpX1.b2 * mono - lpX1.a2 * yLp);

    const yHp = hpX1.b0 * mono + hpX1.z1;
    hpX1.z1 = sanitizeSample(hpX1.b1 * mono - hpX1.a1 * yHp + hpX1.z2);
    hpX1.z2 = sanitizeSample(hpX1.b2 * mono - hpX1.a2 * yHp);

    drumBuf[writeIdx] = sanitizeSample(yLp);
    hornBuf[writeIdx] = sanitizeSample(-yHp);

    // Update rotor speeds with realistic mechanical inertia.
    const tgtHorn = i >= changeSample ? nextHornHz : initHornHz;
    const tgtDrum = i >= changeSample ? nextDrumHz : initDrumHz;
    hornHz += hornAccel * (tgtHorn - hornHz);
    drumHz += drumAccel * (tgtDrum - drumHz);

    hornPhase += hornHz * TAU * invSr;
    if (hornPhase >= TAU) hornPhase -= TAU;
    drumPhase += drumHz * TAU * invSr;
    if (drumPhase >= TAU) drumPhase -= TAU;

    const hPhiL = hornPhase;
    const hPhiR = hornPhase + stereoMicAngle;
    const dPhiL = drumPhase;
    const dPhiR = drumPhase - stereoMicAngle * 0.85;

    // Modulated Doppler delay taps.
    const hRawL = readFrac(hornBuf, writeIdx, hornBaseDel + hornModDel * Math.sin(hPhiL));
    const hRawR = readFrac(hornBuf, writeIdx, hornBaseDel + hornModDel * Math.sin(hPhiR));
    const dRawL = readFrac(drumBuf, writeIdx, drumBaseDel + drumModDel * Math.sin(dPhiL));
    const dRawR = readFrac(drumBuf, writeIdx, drumBaseDel + drumModDel * Math.sin(dPhiR));

    // Directional dispersion: horn pointing toward mic is brighter and louder; away is darker & softer.
    const hDirL = 0.5 + 0.5 * Math.cos(hPhiL);
    const hDirR = 0.5 + 0.5 * Math.cos(hPhiR);
    const lpCoeffL = clamp(0.16 + 0.72 * hDirL, 0.1, 0.95);
    const lpCoeffR = clamp(0.16 + 0.72 * hDirR, 0.1, 0.95);
    offAxisL = sanitizeSample(offAxisL + lpCoeffL * (hRawL - offAxisL));
    offAxisR = sanitizeSample(offAxisR + lpCoeffR * (hRawR - offAxisR));

    const hAmL = 0.52 + 0.62 * hDirL;
    const hAmR = 0.52 + 0.62 * hDirR;
    const dAmL = 0.72 + 0.36 * (0.5 + 0.5 * Math.cos(dPhiL));
    const dAmR = 0.72 + 0.36 * (0.5 + 0.5 * Math.cos(dPhiR));

    const wetL = offAxisL * hAmL + dRawL * dAmL;
    const wetR = offAxisR * hAmR + dRawR * dAmR;

    L[i] = sanitizeSample(dryGain * dryL + mix * wetL);
    R[i] = sanitizeSample(dryGain * dryR + mix * wetR);
    writeIdx = (writeIdx + 1) & bufMask;
  }
}

// ============================================================================
// Formant-Preserving Phase-Vocoder Pitch Shifter & Formant Shifter
// ============================================================================

// Fast approximation of atan2(y, x) accurate to < 0.004 rad (avoids slow Math.atan2 per peak).
function spcFastAtan2(y, x) {
  if (x === 0) return y > 0 ? Math.PI * 0.5 : (y < 0 ? -Math.PI * 0.5 : 0);
  const absY = y < 0 ? -y : y;
  let angle;
  if (x >= 0) {
    const r = (x - absY) / (x + absY + 1e-30);
    angle = 0.7853981633974483 - 0.7853981633974483 * r + 0.1963 * r * (1 - (r < 0 ? -r : r));
  } else {
    const r = (x + absY) / (absY - x + 1e-30);
    angle = 2.356194490192345 - 0.7853981633974483 * r + 0.1963 * r * (1 - (r < 0 ? -r : r));
  }
  return y < 0 ? -angle : angle;
}

function spcWrapPi(x) {
  let v = x;
  if (v > Math.PI || v <= -Math.PI) {
    v = v - TAU * Math.floor((v + Math.PI) / TAU);
  }
  return v;
}

// Fast O(K) peak-interpolated spectral envelope: connects true harmonic peaks with linear segments
// (rejecting Hann sidelobe micro-peaks) so formant peaks stay razor-sharp with zero peak fattening.
function spcEstimateEnvelope(mag, bins, peakRadius, smoothRadius, envOut, tmpA, pkIdx) {
  let maxMag = 0;
  for (let k = 0; k < bins; k++) {
    const m = mag[k];
    if (m > maxMag) maxMag = m;
  }
  if (maxMag < 1e-12) {
    envOut.fill(1, 0, bins);
    return 0;
  }

  const floor = maxMag * 0.006;
  const r = peakRadius;
  let pkCount = 0;

  // 1. Collect local maxima within +/- peakRadius bins (ignores immediate Hann sidelobes).
  for (let k = 1; k < bins - 1; k++) {
    const mk = mag[k];
    if (mk < floor || mk < mag[k - 1] || mk < mag[k + 1]) continue;
    let isMax = true;
    const lo = k - r > 0 ? k - r : 0;
    const hi = k + r < bins ? k + r : bins - 1;
    for (let j = lo; j <= hi; j++) {
      if (mag[j] > mk) { isMax = false; break; }
    }
    if (isMax) {
      pkIdx[pkCount++] = k;
      // Skip ahead past local neighborhood so flat plateaus only emit one peak.
      k += r;
    }
  }

  // 2. Drop tiny inter-harmonic valley sidelobe bumps (< 22% of both flanking harmonic peaks).
  if (pkCount >= 3) {
    let write = 1;
    for (let i = 1; i < pkCount - 1; i++) {
      const mCur = mag[pkIdx[i]];
      const mPrev = mag[pkIdx[write - 1]];
      const mNext = mag[pkIdx[i + 1]];
      const minFlank = mPrev < mNext ? mPrev : mNext;
      if (mCur >= minFlank * 0.22) {
        pkIdx[write++] = pkIdx[i];
      }
    }
    pkIdx[write++] = pkIdx[pkCount - 1];
    pkCount = write;
  }

  // 3. Piecewise-linear interpolation between peaks (plus floor) builds the exact formant ridge.
  if (pkCount === 0) {
    tmpA.fill(floor, 0, bins);
  } else {
    const firstK = pkIdx[0];
    const firstV = mag[firstK] + floor;
    for (let k = 0; k <= firstK; k++) tmpA[k] = firstV;
    for (let p = 0; p < pkCount - 1; p++) {
      const k0 = pkIdx[p];
      const k1 = pkIdx[p + 1];
      const v0 = mag[k0] + floor;
      const v1 = mag[k1] + floor;
      const step = (v1 - v0) / (k1 - k0);
      let v = v0;
      for (let k = k0; k < k1; k++) {
        tmpA[k] = v;
        v += step;
      }
    }
    const lastK = pkIdx[pkCount - 1];
    const lastV = mag[lastK] + floor;
    for (let k = lastK; k < bins; k++) tmpA[k] = lastV;
  }

  // 4. Gentle symmetric boxcar smooth removes piecewise-linear corners without blurring formants.
  const s = smoothRadius;
  const invW = 1 / (2 * s + 1);
  let sum = tmpA[0] * (s + 1);
  for (let j = 1; j <= s; j++) sum += tmpA[j < bins ? j : bins - 1];
  envOut[0] = sum * invW;
  const lastBin = bins - 1;
  for (let k = 1; k < bins; k++) {
    const rem = k - s - 1;
    const add = k + s;
    sum += tmpA[add < bins ? add : lastBin] - tmpA[rem >= 0 ? rem : 0];
    envOut[k] = sum * invW;
  }
  return maxMag;
}

// Applies shared formant envelope warp in-place on mono or stereo spectra: multiplies by E(k * warpScale) / E(k).
function spcApplyEnvelopeWarpPair(
  spLRe, spLIm, spRRe, spRIm, isMono, magEnv, bins,
  warpScale, maxOutBin, dilateR, smoothR, env, tmpA, deque,
) {
  const maxMag = spcEstimateEnvelope(magEnv, bins, dilateR, smoothR, env, tmpA, deque);
  if (maxMag <= 0) return;

  let energyBefore = 0;
  let energyAfter = 0;
  const maxIdx = bins - 1;
  const limit = maxOutBin + 1 < bins ? maxOutBin + 1 : bins;
  const sidelobeFloor = maxMag * 0.004;

  for (let k = 1; k < limit; k++) {
    const m = magEnv[k];
    energyBefore += m * m;
    const srcPos = k * warpScale;
    let targetEnv;
    if (srcPos >= maxIdx) {
      targetEnv = env[maxIdx];
    } else {
      const idx = srcPos | 0;
      const frac = srcPos - idx;
      targetEnv = env[idx] + (env[idx + 1] - env[idx]) * frac;
    }
    let g = targetEnv / (env[k] + 1e-12);
    if (g < 0.04) g = 0.04;
    else if (g > 20.0) g = 20.0;
    // Never amplify quiet window sidelobes above unity (keeps pure sines artifact-free).
    if (m < sidelobeFloor && g > 1.0) g = 1.0;

    spLRe[k] *= g;
    spLIm[k] *= g;
    if (!isMono) {
      spRRe[k] *= g;
      spRIm[k] *= g;
    }
    const nm = m * g;
    energyAfter += nm * nm;
  }

  // Frame energy preservation prevents single-sine signals from losing amplitude when formants stay fixed.
  if (energyBefore > 1e-18 && energyAfter > 1e-18) {
    let norm = Math.sqrt(energyBefore / energyAfter);
    if (norm < 0.25) norm = 0.25;
    else if (norm > 8.0) norm = 8.0;
    for (let k = 1; k < limit; k++) {
      spLRe[k] *= norm;
      spLIm[k] *= norm;
    }
    if (!isMono) {
      for (let k = 1; k < limit; k++) {
        spRRe[k] *= norm;
        spRIm[k] *= norm;
      }
    }
  }
}

// Identity Phase-Locked Phase Vocoder frame update keeping prevRe/prevIm strictly unrotated.
// Uses magSq (squared magnitude) to avoid unnecessary Math.sqrt calls during peak detection.
function spcProcessPvChannel(re, im, magSq, prevRe, prevIm, prevTheta, bins, fftN, actualHa, actualHs, firstFrame) {
  if (firstFrame) {
    for (let k = 0; k < bins; k++) {
      prevRe[k] = re[k];
      prevIm[k] = im[k];
      prevTheta[k] = 0;
    }
    return;
  }

  const binOmegaStep = TAU / fftN;
  const expStep = (TAU * actualHa) / fftN;
  const invHa = 1 / Math.max(1, actualHa);

  let lastPeak = -1;
  let lastRotRe = 1;
  let lastRotIm = 0;
  let lastTheta = 0;

  for (let k = 1; k < bins - 1; k++) {
    const mk = magSq[k];
    if (mk >= magSq[k - 1] && mk >= magSq[k + 1] && mk > 1e-24) {
      const rk = re[k]; const ik = im[k];
      const pr = prevRe[k]; const pi = prevIm[k];
      const dot = rk * pr + ik * pi;
      const cross = ik * pr - rk * pi;
      const dPhi = spcFastAtan2(cross, dot);
      const dev = spcWrapPi(dPhi - k * expStep);
      const omega = k * binOmegaStep + dev * invHa;
      const theta = spcWrapPi(prevTheta[k] + omega * actualHs - dPhi);

      const lutIdx = Math.round(theta * SPC_TRIG_SCALE) & SPC_TRIG_MASK;
      const rotRe = SPC_COS_LUT[lutIdx];
      const rotIm = SPC_SIN_LUT[lutIdx];

      const mid = lastPeak < 0 ? 1 : ((lastPeak + k) >> 1) + 1;
      if (lastPeak >= 0) {
        for (let b = lastPeak + 1; b < mid; b++) {
          const br = re[b]; const bi = im[b];
          prevRe[b] = br; prevIm[b] = bi;
          re[b] = br * lastRotRe - bi * lastRotIm;
          im[b] = br * lastRotIm + bi * lastRotRe;
          prevTheta[b] = lastTheta;
        }
      }
      for (let b = mid; b <= k; b++) {
        const br = re[b]; const bi = im[b];
        prevRe[b] = br; prevIm[b] = bi;
        re[b] = br * rotRe - bi * rotIm;
        im[b] = br * rotIm + bi * rotRe;
        prevTheta[b] = theta;
      }

      lastPeak = k;
      lastRotRe = rotRe;
      lastRotIm = rotIm;
      lastTheta = theta;
    }
  }

  if (lastPeak >= 0) {
    for (let b = lastPeak + 1; b < bins - 1; b++) {
      const br = re[b]; const bi = im[b];
      prevRe[b] = br; prevIm[b] = bi;
      re[b] = br * lastRotRe - bi * lastRotIm;
      im[b] = br * lastRotIm + bi * lastRotRe;
      prevTheta[b] = lastTheta;
    }
  } else {
    for (let b = 1; b < bins - 1; b++) {
      prevRe[b] = re[b]; prevIm[b] = im[b];
      prevTheta[b] = 0;
    }
  }
  prevRe[0] = re[0]; prevIm[0] = im[0]; prevTheta[0] = 0;
  prevRe[bins - 1] = re[bins - 1]; prevIm[bins - 1] = im[bins - 1]; prevTheta[bins - 1] = 0;
}

export function pitchShift(L, R, sampleRate = 48000, params = {}) {
  if (!L || !R) return;
  const len = Math.min(L.length, R.length);
  if (len === 0) return;

  const sr = clamp(Number.isFinite(sampleRate) ? sampleRate : 48000, 8000, 192000);
  const p = params && typeof params === 'object' ? params : {};
  const mix = spcNum(p.mix, 1.0, 0, 1);
  if (mix <= 0) return;

  const semitones = spcNum(p.semitones ?? p.pitch ?? p.shift, 0, -24, 24);
  const cents = spcNum(p.cents, 0, -100, 100);
  const totalSemi = clamp(semitones + cents / 100, -24, 24);
  const formantSemi = spcNum(p.formant_shift ?? p.formantShift, 0, -12, 12);
  const quality = spcNormalizeKey(p.quality ?? 'good') === 'fast' ? 'fast' : 'good';

  const hasPitch = Math.abs(totalSemi) > 1e-4;
  const preserveFormants = p.preserve_formants !== undefined
    ? Boolean(p.preserve_formants)
    : (p.preserveFormants !== undefined ? Boolean(p.preserveFormants) : hasPitch);

  const pitchRatio = Math.pow(2, totalSemi / 12);
  const formantRatio = Math.pow(2, formantSemi / 12);
  // Pre-resampling envelope warp scale: E(k * warpScale) / E(k).
  const warpScale = preserveFormants ? (pitchRatio / formantRatio) : (1 / formantRatio);
  const doFormant = Math.abs(warpScale - 1) > 1e-3;

  if (!hasPitch && !doFormant) return;

  // Pick FFT size & overlap: 75% Hann overlap for crisp quality, 50% sqrt-Hann streaming for long/fast audio.
  const isLong = len > 480000;
  const fastMode = quality === 'fast' || isLong;
  let fftN;
  if (len < 1536) fftN = 512;
  else if (len < 6144) fftN = 1024;
  else if (fastMode) fftN = 4096;
  else fftN = 2048;

  const plan = spcGetFftPlan(fftN);
  const bins = (fftN >> 1) + 1;
  const halfN = fftN >> 1;
  const invN = 1 / fftN;

  // Hann for 75% overlap (deep -32 dB sidelobes); sqrt-Hann for exact 50% COLA (sin^2 + cos^2 = 1).
  const win = new Float64Array(fftN);
  if (fastMode) {
    for (let i = 0; i < fftN; i++) win[i] = Math.sin((Math.PI * i) / fftN);
  } else {
    for (let i = 0; i < fftN; i++) win[i] = 0.5 * (1 - Math.cos((TAU * i) / fftN));
  }

  // Keep both analysis and synthesis hops bounded so phase unwrapping stays alias-free from -24 to +24 semi.
  const baseHop = fastMode ? halfN : (fftN >> 2);
  let hopA;
  let hopS;
  if (!hasPitch) {
    hopA = baseHop;
    hopS = baseHop;
  } else if (pitchRatio >= 1) {
    hopS = baseHop;
    hopA = hopS / pitchRatio;
  } else {
    hopA = baseHop;
    hopS = hopA * pitchRatio;
  }

  // Sanitize input buffers once up front (checking mono equivalence in the same single pass).
  let isMono = true;
  for (let i = 0; i < len; i++) {
    const lv = L[i];
    const rv = R[i];
    if (!Number.isFinite(lv)) L[i] = 0;
    if (!Number.isFinite(rv)) R[i] = 0;
    if (isMono && L[i] !== R[i]) isMono = false;
  }

  // Peak search radius (~52 Hz) rejects Hann sidelobes while resolving harmonics; light smooth (~35 Hz) preserves formants.
  const binHz = sr / fftN;
  const dilateR = Math.max(2, Math.min(bins >> 3, Math.round(52 / binHz)));
  const smoothR = Math.max(1, Math.min(bins >> 3, Math.round(35 / binHz)));
  // Anti-aliasing ceiling before upward resampling prevents foldback distortion.
  const maxOutBin = hasPitch && pitchRatio > 1 ? Math.min(bins - 1, Math.floor((bins - 1) / pitchRatio)) : (bins - 1);

  const fftRe = new Float64Array(fftN);
  const fftIm = new Float64Array(fftN);
  const spLRe = new Float64Array(bins);
  const spLIm = new Float64Array(bins);
  const spRRe = new Float64Array(bins);
  const spRIm = new Float64Array(bins);
  const magSqL = new Float64Array(bins);
  const magSqR = isMono ? null : new Float64Array(bins);
  const magEnv = doFormant ? new Float64Array(bins) : null;

  const prevLRe = new Float64Array(bins);
  const prevLIm = new Float64Array(bins);
  const prevLTheta = new Float64Array(bins);
  const prevRRe = isMono ? null : new Float64Array(bins);
  const prevRIm = isMono ? null : new Float64Array(bins);
  const prevRTheta = isMono ? null : new Float64Array(bins);

  const envBuf = doFormant ? new Float64Array(bins) : null;
  const tmpA = doFormant ? new Float64Array(bins) : null;
  const deque = doFormant ? new Uint16Array(bins) : null;

  const tsLen = hasPitch ? Math.max(1, Math.round(len * pitchRatio)) : len;
  const dryGain = 1 - mix;
  const useStreaming = fastMode && hasPitch && pitchRatio >= 1 && hopS === halfN;

  // --- Fast L1-cache-resident streaming OLA + resample (zero 140MB buffer allocation for 3-minute audio) ---
  if (useStreaming) {
    const ratio = tsLen / len;
    const olL = new Float32Array(halfN);
    const olR = isMono ? null : new Float32Array(halfN);
    const blkL = new Float32Array(halfN + 1);
    const blkR = isMono ? null : new Float32Array(halfN + 1);
    // Write-behind ring buffer holds newly resampled samples until analysis window moves past them.
    const ringLen = fftN;
    const ringMask = ringLen - 1;
    const pendL = new Float32Array(ringLen);
    const pendR = isMono ? null : new Float32Array(ringLen);
    let writeSample = 0;
    let flushSample = 0;
    let prevInIdx = -halfN;
    let prevOutIdx = -halfN;
    let havePrevTail = false;
    let tailL = 0;
    let tailR = 0;
    const totalFrames = Math.ceil((tsLen + fftN) / halfN) + 1;

    for (let f = 0; f < totalFrames; f++) {
      const outIdx = f * halfN - halfN;
      const inIdx = Math.round(f * hopA) - halfN;
      const actualHa = Math.max(1, inIdx - prevInIdx);
      const actualHs = Math.max(1, outIdx - prevOutIdx);

      // Flush buffered output samples that are now strictly behind inIdx (safe to write in-place).
      const safeLimit = inIdx < writeSample ? inIdx : writeSample;
      const aliased = L === R;
      while (flushSample < safeLimit) {
        const ri = flushSample & ringMask;
        const dL = L[flushSample];
        const dR = R[flushSample];
        L[flushSample] = sanitizeSample(dryGain * dL + mix * pendL[ri]);
        if (!aliased) R[flushSample] = sanitizeSample(dryGain * dR + mix * (isMono ? pendL[ri] : pendR[ri]));
        flushSample++;
      }

      if (inIdx >= 0 && inIdx + fftN <= len) {
        if (isMono) {
          for (let i = 0; i < fftN; i++) {
            fftRe[i] = L[inIdx + i] * win[i];
            fftIm[i] = 0;
          }
        } else {
          for (let i = 0; i < fftN; i++) {
            const w = win[i];
            fftRe[i] = L[inIdx + i] * w;
            fftIm[i] = R[inIdx + i] * w;
          }
        }
      } else {
        for (let i = 0; i < fftN; i++) {
          const si = inIdx + i;
          if (si >= 0 && si < len) {
            const w = win[i];
            fftRe[i] = L[si] * w;
            fftIm[i] = isMono ? 0 : R[si] * w;
          } else {
            fftRe[i] = 0;
            fftIm[i] = 0;
          }
        }
      }

      if (isMono) {
        spcFftForward(fftRe, fftIm, plan);
        for (let k = 0; k < bins; k++) {
          const r = fftRe[k]; const im = fftIm[k];
          spLRe[k] = r; spLIm[k] = im;
          magSqL[k] = r * r + im * im;
        }
      } else {
        spcRealFftPair(fftRe, fftIm, plan, spLRe, spLIm, spRRe, spRIm);
        for (let k = 0; k < bins; k++) {
          const lr = spLRe[k]; const li = spLIm[k];
          const rr = spRRe[k]; const ri = spRIm[k];
          magSqL[k] = lr * lr + li * li;
          magSqR[k] = rr * rr + ri * ri;
        }
      }

      spcProcessPvChannel(spLRe, spLIm, magSqL, prevLRe, prevLIm, prevLTheta, bins, fftN, actualHa, actualHs, f === 0);
      if (!isMono) {
        spcProcessPvChannel(spRRe, spRIm, magSqR, prevRRe, prevRIm, prevRTheta, bins, fftN, actualHa, actualHs, f === 0);
      }

      if (doFormant) {
        if (isMono) {
          for (let k = 0; k < bins; k++) magEnv[k] = Math.sqrt(magSqL[k]);
        } else {
          for (let k = 0; k < bins; k++) magEnv[k] = Math.sqrt(0.5 * (magSqL[k] + magSqR[k]));
        }
        spcApplyEnvelopeWarpPair(spLRe, spLIm, spRRe, spRIm, isMono, magEnv, bins, warpScale, maxOutBin, dilateR, smoothR, envBuf, tmpA, deque);
      }

      if (maxOutBin < bins - 1) {
        for (let k = maxOutBin + 1; k < bins; k++) {
          spLRe[k] = 0; spLIm[k] = 0;
          if (!isMono) { spRRe[k] = 0; spRIm[k] = 0; }
        }
      }

      if (isMono) {
        fftRe[0] = spLRe[0]; fftIm[0] = 0;
        fftRe[halfN] = spLRe[halfN]; fftIm[halfN] = 0;
        for (let k = 1; k < halfN; k++) {
          const m = fftN - k;
          fftRe[k] = spLRe[k]; fftIm[k] = -spLIm[k];
          fftRe[m] = spLRe[k]; fftIm[m] = spLIm[k];
        }
        spcFftForward(fftRe, fftIm, plan);
      } else {
        spcRealIfftPair(spLRe, spLIm, spRRe, spRIm, fftRe, fftIm, plan);
      }

      if (f === 0) {
        // Seed overlap buffer with frame 0's second half [0 .. halfN - 1] of time-stretched signal.
        for (let i = 0; i < halfN; i++) {
          const wInv = win[halfN + i] * invN;
          olL[i] = fftRe[halfN + i] * wInv;
          if (!isMono) olR[i] = -fftIm[halfN + i] * wInv;
        }
      } else {
        // Complete time-stretched block [outIdx .. outIdx + halfN - 1] in blk[1..halfN]; blk[0] holds previous block's last sample.
        blkL[0] = havePrevTail ? tailL : (olL[0] + fftRe[0] * win[0] * invN);
        if (!isMono) blkR[0] = havePrevTail ? tailR : (olR[0] - fftIm[0] * win[0] * invN);
        for (let i = 0; i < halfN; i++) {
          const wInv0 = win[i] * invN;
          const wInv1 = win[halfN + i] * invN;
          blkL[i + 1] = olL[i] + fftRe[i] * wInv0;
          olL[i] = fftRe[halfN + i] * wInv1;
          if (!isMono) {
            blkR[i + 1] = olR[i] - fftIm[i] * wInv0;
            olR[i] = -fftIm[halfN + i] * wInv1;
          }
        }
        const blockStartTs = outIdx;
        const blockEndTs = outIdx + halfN - 1;
        // Resample all output samples whose source position falls within [blockStartTs - 1, blockEndTs).
        while (writeSample < len) {
          const pos = writeSample * ratio;
          if (pos >= blockEndTs) break;
          const rel = pos - (blockStartTs - 1);
          const bi = rel < 0 ? 0 : (rel >= halfN ? halfN - 1 : (rel | 0));
          const fr = rel < 0 ? 0 : rel - bi;
          const ri = writeSample & ringMask;
          pendL[ri] = blkL[bi] + (blkL[bi + 1] - blkL[bi]) * fr;
          if (!isMono) pendR[ri] = blkR[bi] + (blkR[bi + 1] - blkR[bi]) * fr;
          writeSample++;
        }
        tailL = blkL[halfN];
        if (!isMono) tailR = blkR[halfN];
        havePrevTail = true;
      }

      prevInIdx = inIdx;
      prevOutIdx = outIdx;
      if (writeSample >= len) break;
    }

    // Fill any final boundary sample and flush remaining ring buffer entries.
    while (writeSample < len) {
      const ri = writeSample & ringMask;
      pendL[ri] = tailL;
      if (!isMono) pendR[ri] = tailR;
      writeSample++;
    }
    const aliased = L === R;
    while (flushSample < len) {
      const ri = flushSample & ringMask;
      const dL = L[flushSample];
      const dR = R[flushSample];
      L[flushSample] = sanitizeSample(dryGain * dL + mix * pendL[ri]);
      if (!aliased) R[flushSample] = sanitizeSample(dryGain * dR + mix * (isMono ? pendL[ri] : pendR[ri]));
      flushSample++;
    }
    return;
  }

  // --- Standard full-buffer WOLA path (75% Hann overlap for short/normal clips, or downward shift) ---
  const outL = new Float32Array(tsLen);
  const outR = isMono ? outL : new Float32Array(tsLen);
  const winSum = new Float32Array(tsLen);

  const totalFrames = Math.ceil((tsLen + fftN) / hopS);
  let prevInIdx = -halfN;
  let prevOutIdx = -halfN;

  for (let f = 0; f < totalFrames; f++) {
    const outIdx = Math.round(f * hopS) - halfN;
    if (outIdx >= tsLen) break;
    const inIdx = Math.round(f * hopA) - halfN;
    const actualHa = Math.max(1, inIdx - prevInIdx);
    const actualHs = Math.max(1, outIdx - prevOutIdx);

    if (inIdx >= 0 && inIdx + fftN <= len) {
      if (isMono) {
        for (let i = 0; i < fftN; i++) {
          fftRe[i] = L[inIdx + i] * win[i];
          fftIm[i] = 0;
        }
      } else {
        for (let i = 0; i < fftN; i++) {
          const w = win[i];
          fftRe[i] = L[inIdx + i] * w;
          fftIm[i] = R[inIdx + i] * w;
        }
      }
    } else {
      for (let i = 0; i < fftN; i++) {
        const si = inIdx + i;
        if (si >= 0 && si < len) {
          const w = win[i];
          fftRe[i] = L[si] * w;
          fftIm[i] = isMono ? 0 : R[si] * w;
        } else {
          fftRe[i] = 0;
          fftIm[i] = 0;
        }
      }
    }

    if (isMono) {
      spcFftForward(fftRe, fftIm, plan);
      for (let k = 0; k < bins; k++) {
        const r = fftRe[k]; const im = fftIm[k];
        spLRe[k] = r; spLIm[k] = im;
        magSqL[k] = r * r + im * im;
      }
    } else {
      spcRealFftPair(fftRe, fftIm, plan, spLRe, spLIm, spRRe, spRIm);
      for (let k = 0; k < bins; k++) {
        const lr = spLRe[k]; const li = spLIm[k];
        const rr = spRRe[k]; const ri = spRIm[k];
        magSqL[k] = lr * lr + li * li;
        magSqR[k] = rr * rr + ri * ri;
      }
    }

    if (hasPitch) {
      spcProcessPvChannel(spLRe, spLIm, magSqL, prevLRe, prevLIm, prevLTheta, bins, fftN, actualHa, actualHs, f === 0);
      if (!isMono) {
        spcProcessPvChannel(spRRe, spRIm, magSqR, prevRRe, prevRIm, prevRTheta, bins, fftN, actualHa, actualHs, f === 0);
      }
    }

    if (doFormant) {
      if (isMono) {
        for (let k = 0; k < bins; k++) magEnv[k] = Math.sqrt(magSqL[k]);
      } else {
        for (let k = 0; k < bins; k++) magEnv[k] = Math.sqrt(0.5 * (magSqL[k] + magSqR[k]));
      }
      spcApplyEnvelopeWarpPair(spLRe, spLIm, spRRe, spRIm, isMono, magEnv, bins, warpScale, maxOutBin, dilateR, smoothR, envBuf, tmpA, deque);
    }

    if (maxOutBin < bins - 1) {
      for (let k = maxOutBin + 1; k < bins; k++) {
        spLRe[k] = 0; spLIm[k] = 0;
        if (!isMono) { spRRe[k] = 0; spRIm[k] = 0; }
      }
    }

    if (isMono) {
      fftRe[0] = spLRe[0]; fftIm[0] = 0;
      fftRe[halfN] = spLRe[halfN]; fftIm[halfN] = 0;
      for (let k = 1; k < halfN; k++) {
        const m = fftN - k;
        fftRe[k] = spLRe[k]; fftIm[k] = -spLIm[k];
        fftRe[m] = spLRe[k]; fftIm[m] = spLIm[k];
      }
      spcFftForward(fftRe, fftIm, plan);
    } else {
      spcRealIfftPair(spLRe, spLIm, spRRe, spRIm, fftRe, fftIm, plan);
    }

    const iStart = outIdx < 0 ? -outIdx : 0;
    const iEnd = outIdx + fftN > tsLen ? tsLen - outIdx : fftN;
    if (isMono) {
      for (let i = iStart; i < iEnd; i++) {
        const oi = outIdx + i;
        const w = win[i];
        outL[oi] += fftRe[i] * w * invN;
        winSum[oi] += w * w;
      }
    } else {
      for (let i = iStart; i < iEnd; i++) {
        const oi = outIdx + i;
        const w = win[i];
        const wInv = w * invN;
        outL[oi] += fftRe[i] * wInv;
        outR[oi] += -fftIm[i] * wInv;
        winSum[oi] += w * w;
      }
    }

    prevInIdx = inIdx;
    prevOutIdx = outIdx;
  }

  if (isMono) {
    for (let i = 0; i < tsLen; i++) {
      const ws = winSum[i];
      outL[i] = ws > 1e-6 ? outL[i] / ws : 0;
    }
  } else {
    for (let i = 0; i < tsLen; i++) {
      const ws = winSum[i];
      if (ws > 1e-6) {
        const inv = 1 / ws;
        outL[i] *= inv;
        outR[i] *= inv;
      } else {
        outL[i] = 0;
        outR[i] = 0;
      }
    }
  }

  if (!hasPitch) {
    const aliased = L === R;
    for (let i = 0; i < len; i++) {
      const wL = outL[i];
      const wR = isMono ? wL : outR[i];
      const dL = L[i];
      const dR = R[i];
      L[i] = sanitizeSample(dryGain * dL + mix * (Number.isFinite(wL) ? wL : 0));
      if (!aliased) R[i] = sanitizeSample(dryGain * dR + mix * (Number.isFinite(wR) ? wR : 0));
    }
    return;
  }

  const aliased = L === R;
  const last = tsLen - 1;
  const ratio = tsLen / len;
  for (let i = 0; i < len; i++) {
    const pos = i * ratio;
    const base = pos | 0;
    const t = pos - base;
    const i0 = base > 0 ? base - 1 : 0;
    const i1 = base < last ? base : last;
    const i2 = base + 1 < last ? base + 1 : last;
    const i3 = base + 2 < last ? base + 2 : last;

    const y0L = outL[i0]; const y1L = outL[i1]; const y2L = outL[i2]; const y3L = outL[i3];
    const c1L = 0.5 * (y2L - y0L);
    const c2L = y0L - 2.5 * y1L + 2 * y2L - 0.5 * y3L;
    const c3L = 0.5 * (y3L - y0L) + 1.5 * (y1L - y2L);
    const wetL = ((c3L * t + c2L) * t + c1L) * t + y1L;

    let wetR = wetL;
    if (!isMono) {
      const y0R = outR[i0]; const y1R = outR[i1]; const y2R = outR[i2]; const y3R = outR[i3];
      const c1R = 0.5 * (y2R - y0R);
      const c2R = y0R - 2.5 * y1R + 2 * y2R - 0.5 * y3R;
      const c3R = 0.5 * (y3R - y0R) + 1.5 * (y1R - y2R);
      wetR = ((c3R * t + c2R) * t + c1R) * t + y1R;
    }

    const dL = L[i];
    const dR = R[i];
    L[i] = sanitizeSample(dryGain * dL + mix * wetL);
    if (!aliased) R[i] = sanitizeSample(dryGain * dR + mix * wetR);
  }
}

export function formantShift(L, R, sampleRate = 48000, params = {}) {
  const p = params && typeof params === 'object' ? params : {};
  const shift = p.formant_shift ?? p.formantShift ?? p.shift ?? p.semitones ?? 0;
  pitchShift(L, R, sampleRate, {
    ...p,
    semitones: 0,
    cents: 0,
    preserve_formants: false,
    formant_shift: shift,
  });
}
