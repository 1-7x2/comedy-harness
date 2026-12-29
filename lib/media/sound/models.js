// Physical modelling, modal, formant, additive, electronic, and particle synthesis engines.
// Pure JS ES module with zero Node imports and zero Math.random usage so browser.js can bundle it.
// Non-exported top-level symbols use the mdl/Mdl/MDL_ prefix to prevent collisions in a shared scope.

import { midiToHz } from './theory.js';
import {
  TAU,
  clamp,
  sanitizeSample,
  wrap01,
  equalPowerPan,
  XorShift32,
  polyBlep,
  polyBlamp,
  renderDrumHit,
} from './dsp.js';

export const MODEL_ENGINE_LIST = [
  'plucked_string',
  'bowed_string',
  'reed_wind',
  'air_jet',
  'lip_brass',
  'modal',
  'formant_voice',
  'keyboard',
  'electronic',
  'particle',
];

const MDL_MAX_VOICES = 24;
const MDL_CTRL_STEP = 32;
const MDL_MAX_DELAY = 4096;
const MDL_DELAY_MASK = MDL_MAX_DELAY - 1;

// Cent tables per chromatic step above tuning_root for supported tuning systems.
const MDL_TUNING_CENTS = {
  equal: [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100],
  just: [0, 111.731, 203.91, 315.641, 386.314, 498.045, 590.224, 701.955, 813.686, 884.359, 1017.596, 1088.269],
  pythagorean: [0, 90.225, 203.91, 294.135, 407.82, 498.045, 611.73, 701.955, 792.18, 905.865, 996.09, 1109.775],
  pelog: [0, 128, 272, 398, 542, 612, 678, 796, 876, 956, 1068, 1142],
  slendro: [0, 121, 242, 363, 484, 606, 667, 728, 848, 968, 1052, 1130],
  maqam: [0, 150, 200, 350, 400, 500, 650, 700, 850, 900, 1050, 1100],
};

// Vowel formant definitions [freqHz, Q, linearGain] for male/female vocal tracts.
const MDL_VOWEL_FORMANTS = {
  male: {
    a: [[730, 8.5, 1.0], [1090, 10.5, 0.78], [2440, 14, 0.34], [3400, 16, 0.16]],
    e: [[530, 8.5, 1.0], [1840, 12, 0.65], [2480, 14, 0.35], [3500, 16, 0.14]],
    i: [[270, 9.5, 1.0], [2290, 14, 0.58], [3010, 15, 0.32], [3600, 16, 0.14]],
    o: [[570, 8.5, 1.0], [840, 10, 0.72], [2410, 14, 0.22], [3350, 16, 0.1]],
    u: [[300, 9.5, 1.0], [870, 10.5, 0.52], [2240, 14, 0.16], [3300, 16, 0.08]],
  },
  female: {
    a: [[850, 8.5, 1.0], [1220, 10.5, 0.78], [2810, 14, 0.34], [3900, 16, 0.16]],
    e: [[610, 8.5, 1.0], [2330, 12, 0.65], [2990, 14, 0.35], [4000, 16, 0.14]],
    i: [[310, 9.5, 1.0], [2790, 14, 0.58], [3310, 15, 0.32], [4150, 16, 0.14]],
    o: [[590, 8.5, 1.0], [920, 10, 0.72], [2710, 14, 0.22], [3850, 16, 0.1]],
    u: [[370, 9.5, 1.0], [950, 10.5, 0.52], [2670, 14, 0.16], [3800, 16, 0.08]],
  },
  bass: {
    a: [[620, 8.0, 1.0], [1020, 10, 0.75], [2250, 13, 0.3], [3100, 15, 0.14]],
    e: [[460, 8.0, 1.0], [1680, 11, 0.62], [2320, 13, 0.3], [3200, 15, 0.12]],
    i: [[240, 9.0, 1.0], [2080, 13, 0.54], [2780, 14, 0.28], [3300, 15, 0.12]],
    o: [[490, 8.0, 1.0], [780, 9.5, 0.68], [2200, 13, 0.2], [3050, 15, 0.09]],
    u: [[260, 9.0, 1.0], [790, 10, 0.5], [2050, 13, 0.14], [3000, 15, 0.07]],
  },
  soprano: {
    a: [[900, 8.5, 1.0], [1340, 11, 0.8], [2950, 14, 0.36], [4100, 16, 0.18]],
    e: [[650, 8.5, 1.0], [2480, 12, 0.66], [3120, 14, 0.36], [4200, 16, 0.16]],
    i: [[340, 9.5, 1.0], [2900, 14, 0.6], [3480, 15, 0.34], [4350, 16, 0.15]],
    o: [[620, 8.5, 1.0], [980, 10, 0.72], [2850, 14, 0.24], [4000, 16, 0.11]],
    u: [[390, 9.5, 1.0], [1020, 10.5, 0.52], [2780, 14, 0.18], [3950, 16, 0.09]],
  },
};

const MDL_ARTICULATION_MAP = {
  normal: 'normal',
  default: 'normal',
  legato: 'legato',
  slur: 'legato',
  portamento: 'portamento',
  glide: 'portamento',
  slide: 'portamento',
  staccato: 'staccato',
  spiccato: 'staccato',
  short: 'staccato',
  mute: 'mute',
  muted: 'mute',
  palm_mute: 'mute',
  sordino: 'mute',
  pizzicato: 'pizzicato',
  pizz: 'pizzicato',
  tremolo: 'tremolo',
  trem: 'tremolo',
  flutter: 'flutter',
  flutter_tongue: 'flutter',
  growl: 'flutter',
  harmonics: 'harmonics',
  harmonic: 'harmonics',
  flageolet: 'harmonics',
  overblown: 'harmonics',
  overblow: 'harmonics',
  roll: 'roll',
  buzz_roll: 'roll',
};

const MDL_HAMMOND_RATIOS = [0.5, 1.5, 1, 2, 3, 4, 5, 6, 8];
const MDL_SUPERSAW_DETUNES = [-0.11, -0.06288, -0.01952, 0, 0.01991, 0.06216, 0.10745];
const MDL_SUPERSAW_PANS = [-0.95, -0.62, -0.3, 0, 0.3, 0.62, 0.95];

// Forgiving parameter parsers for untrusted JSON from small models.
function mdlNum(val, def, lo, hi) {
  if (val === undefined || val === null || typeof val === 'boolean') return def;
  let n;
  if (typeof val === 'number') {
    n = val;
  } else if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (!s) return def;
    if (s.endsWith('%')) n = parseFloat(s.slice(0, -1)) * 0.01;
    else if (s.endsWith('ms')) n = parseFloat(s.slice(0, -2)) * 0.001;
    else if (s.endsWith('khz')) n = parseFloat(s.slice(0, -3)) * 1000;
    else if (s.endsWith('hz')) n = parseFloat(s.slice(0, -2));
    else if (s.endsWith('db')) n = parseFloat(s.slice(0, -2));
    else if (s.endsWith('s')) n = parseFloat(s.slice(0, -1));
    else n = parseFloat(s);
  } else {
    return def;
  }
  if (!Number.isFinite(n)) return def;
  return clamp(n, lo, hi);
}

function mdlBool(val, def) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'yes' || s === 'on') return true;
    if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
  }
  if (typeof val === 'number') return val !== 0;
  return def;
}

function mdlStr(val, def) {
  if (typeof val !== 'string') return def;
  const s = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return s || def;
}

function mdlNormArticulation(raw) {
  const key = mdlStr(raw, 'normal');
  return Object.hasOwn(MDL_ARTICULATION_MAP, key) ? MDL_ARTICULATION_MAP[key] : 'normal';
}

function mdlNormTuning(raw) {
  const key = mdlStr(raw, 'equal');
  if (Object.prototype.hasOwnProperty.call(MDL_TUNING_CENTS, key)) return key;
  if (key === 'ji' || key === 'just_intonation') return 'just';
  if (key === 'pyth') return 'pythagorean';
  if (key === 'arabic' || key === 'quarter_tone' || key === 'rast') return 'maqam';
  return 'equal';
}

// Converts fractional MIDI pitch to frequency in Hz using the selected tuning system.
export function midiToTunedHz(pitch, tuning = 'equal', tuningRoot = 0, tuneCents = 0) {
  const p = Number.isFinite(pitch) ? clamp(pitch, -12, 136) : 60;
  const tKey = mdlNormTuning(tuning);
  const root = (((Math.round(Number(tuningRoot) || 0) % 12) + 12) % 12);
  const fine = Number.isFinite(tuneCents) ? clamp(tuneCents, -1200, 1200) : 0;

  if (tKey === 'equal') {
    return midiToHz(p + fine / 100);
  }
  const table = MDL_TUNING_CENTS[tKey];
  const rel = p - root;
  let oct = Math.floor(rel / 12);
  let deg = rel - oct * 12;
  if (deg >= 12) { oct += 1; deg = 0; }
  else if (deg < 0) { deg = 0; }
  const i0 = Math.min(11, Math.floor(deg));
  const frac = deg - i0;
  const c0 = table[i0];
  const c1 = i0 >= 11 ? 1200 : table[i0 + 1];
  const cents = c0 + (c1 - c0) * frac;
  const tunedMidi = root + oct * 12 + cents / 100 + fine / 100;
  return midiToHz(tunedMidi);
}

// Lightweight inline Cytomic TPT SVF for fast per-voice body/formant/tone filtering.
class MdlSvf {
  constructor() {
    this.ic1 = 0;
    this.ic2 = 0;
    this.a1 = 0;
    this.a2 = 0;
    this.a3 = 0;
    this.k = 1.414;
    this.lastFc = -1;
    this.lastQ = -1;
    this.lastSr = -1;
  }

  reset() {
    this.ic1 = 0;
    this.ic2 = 0;
  }

  set(fcHz, qVal, sr) {
    const fc = clamp(fcHz, 20, Math.min(0.45 * sr, 19500));
    const q = clamp(qVal, 0.35, 35);
    if (Math.abs(fc - this.lastFc) < 0.05 && Math.abs(q - this.lastQ) < 1e-4 && sr === this.lastSr) {
      return;
    }
    const g = Math.tan((Math.PI * fc) / sr);
    const k = 1 / q;
    const a1 = 1 / (1 + g * (g + k));
    this.k = k;
    this.a1 = a1;
    this.a2 = g * a1;
    this.a3 = g * this.a2;
    this.lastFc = fc;
    this.lastQ = q;
    this.lastSr = sr;
  }

  lp(x) {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    return v2;
  }

  bp(x) {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    return v1;
  }

  // Bandpass normalized so peak gain at center frequency is ~1.0 regardless of Q.
  bpNorm(x) {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    return v1 * this.k;
  }

  hp(x) {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    return x - this.k * v1 - v2;
  }

  flush() {
    if (!Number.isFinite(this.ic1) || Math.abs(this.ic1) < 1e-24) this.ic1 = 0;
    if (!Number.isFinite(this.ic2) || Math.abs(this.ic2) < 1e-24) this.ic2 = 0;
  }
}

// Fast allocation-free ADSR envelope with smooth linear attack and exponential decay/release.
class MdlEnv {
  constructor() {
    this.stage = 0; // 0=idle, 1=attack, 2=decay, 3=sustain, 4=release
    this.level = 0;
    this.attStep = 0.01;
    this.decMul = 0.999;
    this.sustain = 0.7;
    this.relMul = 0.999;
  }

  trigger(attackS, decayS, sustain, releaseS, sr, keepLevel = false) {
    const att = Math.max(0.0008, attackS);
    const dec = Math.max(0.003, decayS);
    const rel = Math.max(0.005, releaseS);
    this.attStep = 1 / (att * sr);
    this.decMul = Math.exp(-4.6 / (dec * sr));
    this.sustain = clamp(sustain, 0, 1);
    this.relMul = Math.exp(-6.9 / (rel * sr));
    if (!keepLevel) this.level = 0;
    this.stage = 1;
  }

  setRelease(releaseS, sr) {
    this.relMul = Math.exp(-6.9 / (Math.max(0.005, releaseS) * sr));
  }

  release() {
    if (this.stage !== 0) this.stage = 4;
  }

  next() {
    const st = this.stage;
    if (st === 0) return 0;
    if (st === 1) {
      this.level += this.attStep;
      if (this.level >= 1) {
        this.level = 1;
        this.stage = 2;
      }
      return this.level;
    }
    if (st === 2) {
      this.level = this.sustain + (this.level - this.sustain) * this.decMul;
      if (this.level - this.sustain < 1e-4) {
        this.level = this.sustain;
        this.stage = this.sustain > 1e-5 ? 3 : 0;
      }
      return this.level;
    }
    if (st === 3) return this.sustain;
    this.level *= this.relMul;
    if (this.level < 1e-4) {
      this.level = 0;
      this.stage = 0;
    }
    return this.level;
  }
}

// 4-point Lagrange fractional delay read: click-free during pitch glides and low HF loss.
function mdlReadLagrange(buf, writeIdx, delaySamples) {
  const d = clamp(delaySamples, 2, MDL_MAX_DELAY - 5);
  const whole = Math.floor(d);
  const f = d - whole;
  const idx0 = (writeIdx - whole + 1) & MDL_DELAY_MASK;
  const idx1 = (writeIdx - whole) & MDL_DELAY_MASK;
  const idx2 = (writeIdx - whole - 1) & MDL_DELAY_MASK;
  const idx3 = (writeIdx - whole - 2) & MDL_DELAY_MASK;
  const y0 = buf[idx0];
  const y1 = buf[idx1];
  const y2 = buf[idx2];
  const y3 = buf[idx3];
  const c0 = -f * (f - 1) * (f - 2) * (1 / 6);
  const c1 = (f + 1) * (f - 1) * (f - 2) * 0.5;
  const c2 = -(f + 1) * f * (f - 2) * 0.5;
  const c3 = (f + 1) * f * (f - 1) * (1 / 6);
  return c0 * y0 + c1 * y1 + c2 * y2 + c3 * y3;
}

// Fast odd-symmetric Padé approximation to tanh: smooth soft saturation without trig overhead.
function mdlFastTanh(x) {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

// Fast soft clip / saturator (keeps peaks musical and prevents runaway levels).
function mdlSoftClip(x) {
  return mdlFastTanh(x);
}

// Normalizes snake_case & camelCase keys from an instrument spec merged with user overrides.
function mdlNormalizeConfig(rawInst, rawPerf) {
  const src = rawInst && typeof rawInst === 'object' ? rawInst : {};
  const perf = rawPerf && typeof rawPerf === 'object' ? rawPerf : {};
  const o = {};
  for (const [k, v] of Object.entries(src)) {
    const sk = k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[\s-]+/g, '_');
    o[sk] = v;
  }
  const p = {};
  for (const [k, v] of Object.entries(perf)) {
    const sk = k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[\s-]+/g, '_');
    p[sk] = v;
  }

  const rawModel = mdlStr(o.model, 'plucked_string');
  const model = MODEL_ENGINE_LIST.includes(rawModel) ? rawModel : 'plucked_string';

  const bodySize = mdlNum(o.body_size, 1.0, 0.5, 2.0);
  const formantShift = mdlNum(o.formant_shift, 0, -12, 12);
  // Effective formant multiplier: positive formant_shift raises formants; larger body_size lowers them.
  const formantScale = Math.pow(2, formantShift / 12) / bodySize;

  return {
    raw: o,
    model,
    sub: mdlStr(o.sub, ''),
    brightness: mdlNum(o.brightness, 0.55, 0, 1),
    decay: mdlNum(o.decay, 1.0, 0.1, 4.0),
    body_size: bodySize,
    formant_shift: formantShift,
    formant_scale: clamp(formantScale, 0.25, 4.0),
    vibrato: mdlNum(p.vibrato ?? o.vibrato, 0, 0, 1),
    vibrato_rate: mdlNum(p.vibrato_rate ?? o.vibrato_rate, 5.2, 0.1, 20),
    vibrato_delay: mdlNum(o.vibrato_delay, 0.16, 0, 2),
    detune: mdlNum(o.detune, 0, -100, 100),
    stereo_width: mdlNum(o.stereo_width, 0.25, 0, 1),
    gain: mdlNum(o.gain, 0.72, 0, 2.0),
    release: mdlNum(o.release, 0.35, 0.005, 4.5),
    attack: mdlNum(o.attack, 1.0, 0.1, 4.0),
    vowel: mdlStr(o.vowel, 'a').charAt(0) || 'a',
    velocity_sensitive: mdlBool(o.velocity_sensitive, true),
    fixed_velocity: mdlBool(o.fixed_velocity, false),
    vel_drive: mdlNum(o.vel_drive, 0.25, 0, 1),
    slow_attack: mdlBool(o.slow_attack, false),
    // Performance defaults
    articulation: mdlNormArticulation(p.articulation ?? o.default_articulation ?? 'normal'),
    glide: mdlNum(p.glide ?? o.glide, 0.08, 0.005, 2.0),
    velocity_timbre: mdlBool(p.velocity_timbre, true),
    tuning: mdlNormTuning(p.tuning ?? o.tuning ?? 'equal'),
    tuning_root: Math.round(mdlNum(p.tuning_root ?? o.tuning_root, 0, 0, 11)),
    tune: mdlNum(p.tune ?? o.tune, 0, -1200, 1200),
  };
}

// Creates a reusable voice slot with pre-allocated filters and working buffers (zero GC in render loop).
function mdlCreateVoiceSlot() {
  return {
    active: false,
    released: false,
    pitch: 60,
    curPitch: 60,
    targetPitch: 60,
    heldPitches: [],
    vel: 0.85,
    effVel: 0.85,
    timbreVel: 0.85,
    panL: Math.SQRT1_2,
    panR: Math.SQRT1_2,
    width: 0.25,
    age: 0,
    elapsed: 0,
    releaseElapsed: 0,
    quietSamples: 0,
    articulation: 'normal',
    glideTime: 0.08,
    vibDepth: 0,
    vibRate: 5.2,
    vibDelay: 0.16,
    vibPhase: 0,
    tremPhase: 0,
    velTimbreOn: true,
    formantScale: 1,
    vowel: 'a',
    rng: new XorShift32(1),
    env: new MdlEnv(),
    env2: new MdlEnv(),
    // Per-voice filters
    fltA: new MdlSvf(),
    fltB: new MdlSvf(),
    fltC: new MdlSvf(),
    fltD: new MdlSvf(),
    fltTone: new MdlSvf(),
    fltPres: new MdlSvf(),
    fltHarm: new MdlSvf(),
    dcX: 0,
    dcY: 0,
    // Waveguide / delay buffers (allocated lazily once when a string/comb engine uses the slot)
    delayBuf: null,
    delayBuf2: null,
    writeIdx: 0,
    writeIdx2: 0,
    lpState: 0,
    lpState2: 0,
    apState: 0,
    apState2: 0,
    // Coupled-form modal / additive state (up to 12 partials/modes + optional beating twin)
    modeCount: 0,
    mRe: new Float64Array(12),
    mIm: new Float64Array(12),
    mCos: new Float64Array(12),
    mSin: new Float64Array(12),
    mDec: new Float64Array(12),
    mAmp: new Float64Array(12),
    mRatio: new Float64Array(12),
    mTau: new Float64Array(12),
    mRe2: new Float64Array(12),
    mIm2: new Float64Array(12),
    mCos2: new Float64Array(12),
    mSin2: new Float64Array(12),
    // General oscillator phases and engine-specific scalars
    phases: new Float64Array(10),
    sampleBuf: null,
    samplePos: 0,
    eng: {},
  };
}

// ============================================================================
// Engine 1: Plucked & Struck Waveguide Strings
// ============================================================================

function mdlInitPlucked(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  if (!v.delayBuf) v.delayBuf = new Float32Array(MDL_MAX_DELAY);
  const hasCourse = mdlNum(raw.course_mix, 0, 0, 1) > 0.01;
  if (hasCourse && !v.delayBuf2) v.delayBuf2 = new Float32Array(MDL_MAX_DELAY);

  const art = v.articulation;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const bright = clamp(cfg.brightness * (0.55 + 0.65 * tv), 0.04, 0.99);
  const pickPos = art === 'harmonics' ? 0.5 : mdlNum(raw.pick_pos, 0.19, 0.04, 0.48);
  const baseDamp = mdlNum(raw.damping, 0.34, 0.02, 0.94);
  const damp = art === 'mute'
    ? clamp(baseDamp + 0.45, 0.25, 0.95)
    : art === 'harmonics'
      ? clamp(baseDamp * 0.45, 0.015, 0.5)
      : clamp(baseDamp * (1.28 - 0.5 * bright), 0.015, 0.94);

  // Frequency-normalized per-period loss keeps high and low notes ringing naturally.
  const baseDecayS = mdlNum(raw.ring_s, 2.2, 0.08, 9.0) * cfg.decay
    * (art === 'staccato' ? 0.16 : art === 'mute' ? 0.24 : 1.0);
  const period = clamp(sr / Math.max(24, hz), 4, MDL_MAX_DELAY - 8);
  const loopLoss = clamp(Math.pow(0.001, period / (Math.max(0.05, baseDecayS) * sr)), 0.90, 0.9993);

  const bodyFreqs = Array.isArray(raw.body_freqs) ? raw.body_freqs : [110, 225, 920];
  const bodyQs = Array.isArray(raw.body_qs) ? raw.body_qs : [2.8, 3.2, 2.2];
  const bodyMix = mdlNum(raw.body_mix, 0.45, 0, 1);
  const fScale = v.formantScale;

  v.fltA.set(mdlNum(bodyFreqs[0], 110, 40, 6000) * fScale, mdlNum(bodyQs[0], 2.8, 0.6, 14), sr);
  v.fltB.set(mdlNum(bodyFreqs[1], 225, 60, 8000) * fScale, mdlNum(bodyQs[1], 3.2, 0.6, 14), sr);
  v.fltC.set(mdlNum(bodyFreqs[2], 920, 120, 10000) * fScale, mdlNum(bodyQs[2], 2.2, 0.6, 14), sr);

  const isPickup = mdlBool(raw.pickup, false);
  const pickupPeak = mdlNum(raw.pickup_hz, 3200, 400, 9000) * Math.pow(fScale, 0.5);
  v.fltD.set(pickupPeak, mdlNum(raw.pickup_q, 2.0, 0.6, 8), sr);

  v.eng = {
    damp,
    loopLoss,
    stiffness: mdlNum(raw.stiffness, 0.08, 0, 0.65),
    buzz: mdlNum(raw.buzz, 0, 0, 1),
    bodyMix,
    bodyWet1: mdlNum(raw.body_g1, 0.6, 0, 2),
    bodyWet2: mdlNum(raw.body_g2, 0.45, 0, 2),
    bodyWet3: mdlNum(raw.body_g3, 0.3, 0, 2),
    isPickup,
    overdrive: mdlNum(raw.overdrive, 0, 0, 12),
    cabCutoff: mdlNum(raw.cab_hz, 4600, 800, 14000),
    courseMix: mdlNum(raw.course_mix, 0, 0, 1),
    courseRatio: Math.pow(2, mdlNum(raw.course_semi, 0, -12, 12) / 12 + mdlNum(raw.course_cents, 0, -40, 40) / 1200),
    sympMix: mdlNum(raw.sympathetic, 0, 0, 1),
    pedalSwell: mdlBool(raw.pedal_swell, false),
    slapAmt: mdlNum(raw.slap, 0, 0, 1),
    nailSnap: mdlNum(raw.nail_snap, 0, 0, 1),
    barClick: mdlNum(raw.bar_click, 0, 0, 1),
    excType: mdlStr(raw.excitation, 'pluck'),
    tremPick: mdlBool(raw.tremolo_pick, false) || art === 'tremolo',
    tremPickRate: mdlNum(raw.tremolo_rate, 12.5, 4, 22),
    tremAccum: 0,
    cabLp: 0,
    sympLen: 3,
    pickupPos: pickPos,
    baseDecayS,
  };

  if (isGlide) return;

  v.delayBuf.fill(0);
  if (v.delayBuf2) v.delayBuf2.fill(0);
  v.writeIdx = 0;
  v.writeIdx2 = 0;
  v.lpState = 0;
  v.lpState2 = 0;
  v.apState = 0;
  v.apState2 = 0;
  v.fltA.reset();
  v.fltB.reset();
  v.fltC.reset();
  v.fltD.reset();

  // Fill excitation waveform of length one period (zero-mean, filtered by hardness & pick position).
  const len = Math.max(4, Math.min(MDL_MAX_DELAY - 8, Math.round(period)));
  const ex = new Float32Array(len);
  const lpAlpha = clamp(0.08 + bright * 0.88, 0.05, 0.98);
  let lp = 0;
  let lp2 = 0;
  const exc = v.eng.excType;

  for (let i = 0; i < len; i++) {
    const u = i / len;
    let w = v.rng.nextBipolar();
    // Physical plucked-string triangular displacement peaked at pickPos gives natural fundamental weight.
    const triPluck = u < pickPos ? (u / pickPos) : ((1 - u) / Math.max(0.01, 1 - pickPos));
    const triCentered = triPluck * 2 - 1;
    if (exc === 'finger' || exc === 'nylon') {
      w = w * 0.35 + triCentered * 0.65;
    } else if (exc === 'hammer_hard' || exc === 'tap') {
      const h = Math.exp(-Math.pow((u - 0.12) / 0.09, 2));
      w = w * 0.45 + (h * 1.4 - 0.3) * 0.35 + triCentered * 0.35;
    } else if (exc === 'slap') {
      const spike = u < 0.08 ? Math.sin((u / 0.08) * Math.PI) * 1.6 : 0;
      w = w * 0.5 + spike + triCentered * 0.4;
    } else if (exc === 'nail' || exc === 'plectrum') {
      const snap = u < 0.05 ? 1.3 : (u < 0.12 ? -0.8 : 0);
      w = w * 0.52 + snap * 0.38 + triCentered * 0.42;
    } else {
      // Standard steel/pick pluck: triangular string body + crisp pick transient noise.
      w = w * 0.48 + triCentered * 0.52;
    }
    lp += lpAlpha * (w - lp);
    lp2 += clamp(lpAlpha * 1.15, 0.08, 0.99) * (lp - lp2);
    ex[i] = exc === 'finger' || exc === 'nylon' ? lp2 : lp;
  }

  // Apply pick-position comb (or half-period harmonic node cancellation for harmonics articulation).
  const pickOff = Math.max(1, Math.min(len - 1, Math.round(pickPos * len)));
  let mean = 0;
  for (let i = 0; i < len; i++) {
    const j = (i + len - pickOff) % len;
    const val = art === 'harmonics'
      ? 0.5 * (ex[i] + ex[j]) // cancels odd harmonics including fundamental -> pure 2nd/4th harmonic
      : (ex[i] - 0.72 * ex[j]);
    v.delayBuf[i] = val;
    mean += val;
  }
  mean /= len;
  let peak = 1e-4;
  for (let i = 0; i < len; i++) {
    v.delayBuf[i] -= mean;
    const a = Math.abs(v.delayBuf[i]);
    if (a > peak) peak = a;
  }
  const norm = 0.85 / peak;
  for (let i = 0; i < len; i++) v.delayBuf[i] *= norm;
  v.writeIdx = len & MDL_DELAY_MASK;

  if (v.delayBuf2 && v.eng.courseMix > 0.01) {
    const period2 = clamp(sr / Math.max(24, hz * v.eng.courseRatio), 4, MDL_MAX_DELAY - 8);
    const len2 = Math.max(4, Math.min(MDL_MAX_DELAY - 8, Math.round(period2)));
    for (let i = 0; i < len2; i++) {
      v.delayBuf2[i] = v.delayBuf[i % len] * 0.9 + v.rng.nextBipolar() * 0.08;
    }
    v.writeIdx2 = len2 & MDL_DELAY_MASK;
  }

  // Sympathetic string resonators (3 tuned modes: unison, 5th, octave).
  if (v.eng.sympMix > 0.01) {
    const ratios = [1.0, 1.4983, 2.0];
    const sympTau = clamp(2.8 * cfg.decay, 0.4, 5.5);
    for (let m = 0; m < 3; m++) {
      const f = clamp(hz * ratios[m], 40, sr * 0.42);
      const w = (TAU * f) / sr;
      v.mRe[m] = 0;
      v.mIm[m] = 0;
      v.mCos[m] = Math.cos(w);
      v.mSin[m] = Math.sin(w);
      v.mDec[m] = Math.exp(-1 / (sympTau * sr));
    }
  }

  const attS = (v.eng.pedalSwell ? 0.14 : 0.0012) * cfg.attack;
  const relS = Math.min(cfg.release, art === 'staccato' ? 0.04 : cfg.release);
  v.env.trigger(attS, 0.05, 1.0, relS, sr);
}

function mdlRenderPlucked(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  const buf = v.delayBuf;
  const buf2 = v.delayBuf2;
  const period = clamp(sr / Math.max(24, hz), 4, MDL_MAX_DELAY - 8);
  const period2 = buf2 ? clamp(sr / Math.max(24, hz * e.courseRatio), 4, MDL_MAX_DELAY - 8) : period;
  // Recompute loop loss for current pitch if gliding so sustain remains even.
  const loopLoss = clamp(Math.pow(0.001, period / (Math.max(0.05, e.baseDecayS) * sr)), 0.88, 0.9993);
  const relLoss = v.released ? Math.pow(0.001, period / (Math.max(0.02, cfg.release) * sr)) : loopLoss;
  const loss = Math.min(loopLoss, relLoss);
  const damp = e.damp;
  const stiff = e.stiffness * 0.55;
  const buzz = e.buzz;
  const cabAlpha = clamp((TAU * e.cabCutoff) / sr, 0.05, 0.95);
  const hasCourse = buf2 && e.courseMix > 0.01;
  const hasSymp = e.sympMix > 0.01;

  for (let i = 0; i < count; i++) {
    const t = v.elapsed;
    const rawS = mdlReadLagrange(buf, v.writeIdx, period);
    // Frequency-dependent string damping one-pole filter
    const damped = rawS * (1 - damp * 0.5) + v.lpState * (damp * 0.5);
    v.lpState = damped;
    // First-order allpass dispersion simulates wire stiffness
    let loopS = damped;
    if (stiff > 0.001) {
      const apOut = stiff * damped + v.apState;
      v.apState = damped - stiff * apOut;
      loopS = apOut;
    }

    // Periodic re-excitation for mandolin/bouzouki/domra tremolo picking or roll
    let inject = 0;
    if (!v.released && e.tremPick) {
      e.tremAccum += e.tremPickRate / sr;
      if (e.tremAccum >= 1) {
        e.tremAccum -= 1;
        inject = v.rng.nextBipolar() * 0.35;
      }
    }
    // Gentle continuous energy hold for pedal steel swells
    if (!v.released && e.pedalSwell) {
      loopS *= 1.00025;
      if (loopS > 0.9) loopS = 0.9;
      else if (loopS < -0.9) loopS = -0.9;
    }
    buf[v.writeIdx] = sanitizeSample(loopS * loss + inject);
    v.writeIdx = (v.writeIdx + 1) & MDL_DELAY_MASK;

    let sig = rawS;

    // Optional double course / 12-string octave pair
    let side = 0;
    if (hasCourse) {
      const s2 = mdlReadLagrange(buf2, v.writeIdx2, period2);
      const d2 = s2 * (1 - damp * 0.45) + v.lpState2 * (damp * 0.45);
      v.lpState2 = d2;
      buf2[v.writeIdx2] = sanitizeSample(d2 * loss + inject * 0.8);
      v.writeIdx2 = (v.writeIdx2 + 1) & MDL_DELAY_MASK;
      sig = sig * (1 - e.courseMix * 0.4) + s2 * e.courseMix * 0.72;
      side = (rawS - s2) * 0.35;
    }

    // Flat buzzing bridge (jawari / sawari) nonlinearity
    if (buzz > 0.01) {
      const bIn = sig * (1.2 + buzz * 2.4);
      const bOut = bIn + buzz * 0.55 * (bIn * bIn - 0.25 * bIn * bIn * bIn);
      // Simple DC block for asymmetric square term
      const dcOut = bOut - v.dcX + 0.996 * v.dcY;
      v.dcX = bOut;
      v.dcY = dcOut;
      sig = sig * (1 - buzz * 0.45) + mdlSoftClip(dcOut) * (buzz * 0.65);
    }

    // Short physical attack artifacts: nail snap, slap transient, autoharp bar click
    if (t < 0.014) {
      const clickEnv = Math.exp(-t / 0.0028);
      if (e.nailSnap > 0) sig += v.rng.nextBipolar() * clickEnv * e.nailSnap * 0.45;
      if (e.slapAmt > 0) sig += (Math.sin(t * TAU * 1850) * 0.6 + v.rng.nextBipolar() * 0.5) * clickEnv * e.slapAmt * 0.55;
      if (e.barClick > 0) sig += v.rng.nextBipolar() * Math.exp(-t / 0.004) * e.barClick * 0.42;
    }

    // Sympathetic string halo (sitar, kora, zither)
    if (hasSymp) {
      let symp = 0;
      const drive = sig * 0.0055 * e.sympMix;
      for (let m = 0; m < 3; m++) {
        const nr = v.mDec[m] * (v.mRe[m] * v.mCos[m] - v.mIm[m] * v.mSin[m]) + drive;
        const ni = v.mDec[m] * (v.mRe[m] * v.mSin[m] + v.mIm[m] * v.mCos[m]);
        v.mRe[m] = nr;
        v.mIm[m] = ni;
        symp += nr;
      }
      sig += symp * 0.48;
      side += symp * 0.22;
    }

    // Acoustic wooden/skin/gourd body OR electric magnetic pickup + amp overdrive
    if (e.isPickup) {
      const pk = v.fltD.bpNorm(sig);
      sig = sig * 0.72 + pk * 0.42;
      if (e.overdrive > 0.05) {
        const drv = 1 + e.overdrive * (0.5 + 0.8 * v.timbreVel);
        sig = Math.tanh(sig * drv) / Math.tanh(Math.min(drv, 3.2));
        e.cabLp += cabAlpha * (sig - e.cabLp);
        sig = e.cabLp;
      }
    } else if (e.bodyMix > 0.01) {
      const b1 = v.fltA.bpNorm(sig) * e.bodyWet1;
      const b2 = v.fltB.bpNorm(sig) * e.bodyWet2;
      const b3 = v.fltC.bpNorm(sig) * e.bodyWet3;
      sig = sig * (1 - e.bodyMix * 0.55) + (b1 + b2 + b3) * e.bodyMix * 0.55;
    }

    // Smooth swell envelope (pedal steel) and click-free noteOff release fade
    const amp = v.env.next();

    outL[i] = sig * amp + side * amp * v.width;
    outR[i] = sig * amp - side * amp * v.width;
    v.elapsed += 1 / sr;
  }
}

// ============================================================================
// Engine 2: Bowed & Friction Strings
// ============================================================================

function mdlInitBowed(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  const art = v.articulation;

  // Pizzicato on a bowed instrument seamlessly delegates to plucked string physics!
  if (art === 'pizzicato' && !isGlide) {
    v.eng = { usePluck: true };
    mdlInitPlucked(v, hz, {
      ...cfg,
      raw: {
        ...raw,
        excitation: 'finger',
        damping: 0.45,
        ring_s: 0.85,
        body_mix: 0.65,
      },
    }, sr, false);
    v.eng.usePluck = true;
    return;
  }

  const fScale = v.formantScale;
  const bodyF = Array.isArray(raw.body_freqs) ? raw.body_freqs : [285, 495, 2550];
  const bodyQ = Array.isArray(raw.body_qs) ? raw.body_qs : [4.5, 5.0, 3.2];
  const muteScale = art === 'mute' ? 0.72 : 1.0;

  v.fltA.set(mdlNum(bodyF[0], 285, 50, 5000) * fScale, mdlNum(bodyQ[0], 4.5, 0.8, 18), sr);
  v.fltB.set(mdlNum(bodyF[1], 495, 80, 7000) * fScale, mdlNum(bodyQ[1], 5.0, 0.8, 18), sr);
  v.fltC.set(mdlNum(bodyF[2], 2550, 300, 10000) * fScale * muteScale, mdlNum(bodyQ[2], 3.2, 0.8, 18), sr);
  // Rosin scratch bandpass filter
  v.fltD.set(mdlNum(raw.rosin_hz, 2400, 500, 9000), 1.8, sr);

  const bowPos = art === 'harmonics' ? 0.5 : mdlNum(raw.bow_pos, 0.13, 0.04, 0.45);
  const sympMix = mdlNum(raw.sympathetic, 0, 0, 1);
  const droneMix = mdlNum(raw.drone_mix, 0, 0, 1);

  if (!isGlide) {
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.fltD.reset();
    v.phases.fill(0);

    const attBase = mdlNum(raw.bow_attack, 0.045, 0.008, 0.35) * cfg.attack;
    const decBase = mdlNum(raw.bow_decay, 0.25, 0.05, 2.0) * cfg.decay;
    const relBase = Math.min(cfg.release, art === 'staccato' ? 0.05 : cfg.release);
    if (art === 'staccato') {
      v.env.trigger(Math.min(0.015, attBase), 0.11 * cfg.decay, 0.0, 0.045, sr);
    } else {
      v.env.trigger(attBase, decBase, 0.88, relBase, sr);
    }

    // Sympathetic under-strings (Hardanger fiddle, Nyckelharpa, Sarangi, Baryton)
    if (sympMix > 0.01) {
      const sympRatios = [1.0, 1.4983, 2.0, 2.9966];
      const sympTau = clamp(2.4 * cfg.decay, 0.5, 4.5);
      for (let m = 0; m < 4; m++) {
        const f = clamp(hz * sympRatios[m], 60, sr * 0.42);
        const w = (TAU * f) / sr;
        v.mRe[m] = 0;
        v.mIm[m] = 0;
        v.mCos[m] = Math.cos(w);
        v.mSin[m] = Math.sin(w);
        v.mDec[m] = Math.exp(-1 / (sympTau * sr));
      }
    }
  }

  v.eng = {
    usePluck: false,
    bowPos,
    bowPressure: mdlNum(raw.bow_pressure, 0.65, 0.15, 1.0),
    rosinNoise: mdlNum(raw.rosin_noise, 0.14, 0, 0.8),
    bodyG1: mdlNum(raw.body_g1, 0.55, 0, 2),
    bodyG2: mdlNum(raw.body_g2, 0.65, 0, 2),
    bodyG3: mdlNum(raw.body_g3, 0.48, 0, 2) * (art === 'mute' ? 0.35 : 1.0),
    dryBody: mdlNum(raw.dry_mix, 0.25, 0, 1),
    nasalQ: mdlNum(raw.nasal_boost, 0, 0, 1),
    sympMix,
    barytonPluck: mdlNum(raw.baryton_pluck, 0, 0, 1),
    keyClick: mdlNum(raw.key_click, 0, 0, 1),
    droneMix,
    droneSemi: mdlNum(raw.drone_semi, -12, -24, 0),
    trompetteBuzz: mdlNum(raw.trompette_buzz, 0, 0, 1),
    scoopSemi: mdlNum(raw.scoop_semi, 0, -4, 4),
    scoopS: mdlNum(raw.scoop_s, 0.06, 0.01, 0.3),
    lpMem: 0,
  };
}

function mdlRenderBowed(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  if (e.usePluck) {
    mdlRenderPlucked(v, hz, cfg, sr, count, outL, outR);
    return;
  }

  const art = v.articulation;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const press = clamp(e.bowPressure * (0.55 + 0.6 * tv), 0.15, 1.2);
  const brightCutoff = clamp((950 + cfg.brightness * 5500) * (0.55 + 0.7 * tv) * (art === 'mute' ? 0.45 : 1.0), 350, sr * 0.42);
  const lpAlpha = clamp((TAU * brightCutoff) / sr, 0.02, 0.92);
  const beta = e.bowPos;
  const invSr = 1 / sr;
  const hasSymp = e.sympMix > 0.01;
  const hasDrone = e.droneMix > 0.01;
  const droneHz = clamp(hz * Math.pow(2, e.droneSemi / 12), 45, 440);
  const droneHz5 = droneHz * 1.4983;
  const driveBow = 1.1 + press * 1.35;
  const invDriveNorm = 1 / mdlFastTanh(driveBow);

  // Hoist body & rosin SVF states into locals so V8 keeps inner-loop filter math in registers.
  const fa = v.fltA, fb = v.fltB, fc = v.fltC, fd = v.fltD;
  let a1 = fa.ic1, a2 = fa.ic2;
  let b1 = fb.ic1, b2 = fb.ic2;
  let c1 = fc.ic1, c2 = fc.ic2;
  let d1 = fd.ic1, d2 = fd.ic2;
  const fa1 = fa.a1, fa2 = fa.a2, fa3 = fa.a3, fak = fa.k * e.bodyG1;
  const fb1 = fb.a1, fb2 = fb.a2, fb3 = fb.a3, fbk = fb.k * e.bodyG2;
  const fc1 = fc.a1, fc2 = fc.a2, fc3 = fc.a3, fck = fc.k * e.bodyG3;
  const fd1 = fd.a1, fd2 = fd.a2, fd3 = fd.a3;
  let p = v.phases[0];
  let lpMem = e.lpMem;
  let t = v.elapsed;
  const dtConst = e.scoopSemi === 0 ? clamp(hz * invSr, 0, 0.45) : 0;

  for (let i = 0; i < count; i++) {
    const env = v.env.next();

    // Expressive initial pitch scoop (Erhu, Sarangi)
    let dt = dtConst;
    let fNow = hz;
    if (e.scoopSemi !== 0) {
      if (t < e.scoopS * 4) fNow = hz * Math.pow(2, (e.scoopSemi * Math.exp(-t / e.scoopS)) / 12);
      dt = clamp(fNow * invSr, 0, 0.45);
    }

    // Helmholtz bowed-string excitation: difference of two phase-shifted PolyBLEP saws
    // produces exact sin(n*pi*beta)/n harmonic weighting; lowpass yields authentic 1/n^2 rolloff.
    const saw1 = 2 * p - 1 - polyBlep(p, dt);
    let p2 = p + beta;
    if (p2 >= 1) p2 -= 1;
    const saw2 = 2 * p2 - 1 - polyBlep(p2, dt);
    let slip = (saw1 - saw2) * 0.65;

    if (art === 'harmonics') {
      let pH = p * 2;
      if (pH >= 1) pH -= 1;
      slip = Math.sin(pH * TAU) * 0.75 + Math.sin(wrap01(p * 3) * TAU) * 0.25;
    }

    // Subtle stick-slip harmonic richness from bow pressure
    const bowSig = mdlFastTanh(slip * driveBow) * invDriveNorm;
    lpMem += lpAlpha * (bowSig - lpMem);

    // Rosin hair friction noise (stronger during initial bow catch)
    const scratchBoost = t < 0.2 ? (1 + 1.8 * Math.exp(-t / 0.035)) : 1;
    const rn = v.rng.nextBipolar();
    const rd3 = rn - d2;
    const rd1 = fd1 * d1 + fd2 * rd3;
    const rd2 = d2 + fd2 * d1 + fd3 * rd3;
    d1 = 2 * rd1 - d1;
    d2 = 2 * rd2 - d2;
    const rosin = rd1 * e.rosinNoise * scratchBoost * (0.4 + 0.6 * press);
    let sig = lpMem + rosin;

    // Optional Nyckelharpa key click or Baryton sympathetic harp-pluck on attack
    if (e.keyClick > 0 && t < 0.015) {
      sig += v.rng.nextBipolar() * Math.exp(-t / 0.0025) * e.keyClick * 0.38;
    }
    if (e.barytonPluck > 0 && t < 0.35) {
      const pPlk = v.phases[3];
      let np3 = pPlk + fNow * 2 * invSr;
      if (np3 >= 1) np3 -= Math.floor(np3);
      v.phases[3] = np3;
      sig += (Math.sin(pPlk * TAU) * 0.6 + Math.sin(pPlk * 2 * TAU) * 0.3) * Math.exp(-t / 0.09) * e.barytonPluck * 0.42;
    }

    // Hurdy-gurdy drone strings + buzzing trompette bridge
    if (hasDrone) {
      const dp1 = v.phases[1];
      const dp2 = v.phases[2];
      const ddt1 = clamp(droneHz * invSr, 0, 0.4);
      const ddt2 = clamp(droneHz5 * invSr, 0, 0.4);
      let dr1 = 2 * dp1 - 1 - polyBlep(dp1, ddt1);
      const dr2 = 2 * dp2 - 1 - polyBlep(dp2, ddt2);
      if (e.trompetteBuzz > 0) {
        const buzzPulse = 0.65 + 0.35 * Math.sin(t * TAU * 4.5);
        dr1 = mdlFastTanh(dr1 * (1.8 + e.trompetteBuzz * 2.5 * buzzPulse));
      }
      sig += (dr1 * 0.6 + dr2 * 0.4) * e.droneMix * 0.42;
      v.phases[1] = dp1 + ddt1 >= 1 ? dp1 + ddt1 - 1 : dp1 + ddt1;
      v.phases[2] = dp2 + ddt2 >= 1 ? dp2 + ddt2 - 1 : dp2 + ddt2;
    }

    // Wooden / snakeskin / gourd body formant bank (register-hoisted SVFs)
    const va3 = sig - a2;
    const va1 = fa1 * a1 + fa2 * va3;
    const va2 = a2 + fa2 * a1 + fa3 * va3;
    a1 = 2 * va1 - a1;
    a2 = 2 * va2 - a2;

    const vb3 = sig - b2;
    const vb1 = fb1 * b1 + fb2 * vb3;
    const vb2 = b2 + fb2 * b1 + fb3 * vb3;
    b1 = 2 * vb1 - b1;
    b2 = 2 * vb2 - b2;

    const vc3 = sig - c2;
    const vc1 = fc1 * c1 + fc2 * vc3;
    const vc2 = c2 + fc2 * c1 + fc3 * vc3;
    c1 = 2 * vc1 - c1;
    c2 = 2 * vc2 - c2;

    sig = sig * e.dryBody + (va1 * fak + vb1 * fbk + vc1 * fck) * 0.52;

    // Sympathetic under-string halo
    let side = 0;
    if (hasSymp) {
      let symp = 0;
      const sDrive = sig * 0.0045 * e.sympMix;
      for (let m = 0; m < 4; m++) {
        const nr = v.mDec[m] * (v.mRe[m] * v.mCos[m] - v.mIm[m] * v.mSin[m]) + sDrive;
        const ni = v.mDec[m] * (v.mRe[m] * v.mSin[m] + v.mIm[m] * v.mCos[m]);
        v.mRe[m] = nr;
        v.mIm[m] = ni;
        symp += nr;
      }
      sig += symp * 0.45;
      side = symp * 0.3;
    }

    p += dt;
    if (p >= 1) p -= 1;
    outL[i] = (sig + side * v.width) * env;
    outR[i] = (sig - side * v.width) * env;
    t += invSr;
  }

  fa.ic1 = a1; fa.ic2 = a2;
  fb.ic1 = b1; fb.ic2 = b2;
  fc.ic1 = c1; fc.ic2 = c2;
  fd.ic1 = d1; fd.ic2 = d2;
  v.phases[0] = p;
  e.lpMem = lpMem;
  v.elapsed = t;
}

// ============================================================================
// Engine 3: Bore & Free-Reed Woodwinds
// ============================================================================

function mdlInitReed(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  const art = v.articulation;
  const fScale = v.formantScale;
  const formants = Array.isArray(raw.formants) ? raw.formants : [950, 2300];
  const qs = Array.isArray(raw.formant_qs) ? raw.formant_qs : [2.8, 3.2];

  v.fltA.set(mdlNum(formants[0], 950, 120, 7500) * fScale, mdlNum(qs[0], 2.8, 0.7, 16), sr);
  v.fltB.set(mdlNum(formants[1], 2300, 250, 10500) * fScale, mdlNum(qs[1], 3.2, 0.7, 16), sr);
  v.fltC.set(mdlNum(raw.breath_hz, 2600, 400, 9000), 1.4, sr);
  v.fltD.set(clamp(mdlNum(raw.lp_hz, 5200, 600, 14000) * (0.65 + 0.65 * cfg.brightness), 400, sr * 0.44), 0.75, sr);

  if (!isGlide) {
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.fltD.reset();
    v.phases.fill(0);
    const attS = mdlNum(raw.reed_attack, 0.025, 0.004, 0.25) * cfg.attack;
    const relS = Math.min(cfg.release, art === 'staccato' ? 0.035 : cfg.release);
    if (art === 'staccato') {
      v.env.trigger(Math.min(0.012, attS), 0.09 * cfg.decay, 0.0, 0.035, sr);
    } else {
      v.env.trigger(attS, 0.18 * cfg.decay, 0.9, relS, sr);
    }
  }

  v.eng = {
    bore: mdlStr(raw.bore, 'conical'), // 'cylindrical' | 'conical' | 'free_reed'
    evenMix: mdlNum(raw.even_mix, 0.7, 0, 1),
    reedStiff: mdlNum(raw.reed_stiff, 2.2, 0.6, 8.0),
    fundCut: mdlNum(raw.fund_cut, 0, 0, 0.7), // oboe/double-reed attenuates f0 relative to 2nd-4th
    formantMix: mdlNum(raw.formant_mix, 0.55, 0, 1),
    breathNoise: mdlNum(raw.breath_noise, 0.08, 0, 0.5),
    musetteCents: mdlNum(raw.musette_cents, 0, 0, 35),
    musetteVoices: Math.round(mdlNum(raw.musette_voices, 1, 1, 3)),
    octaveReed: mdlNum(raw.octave_reed, 0, 0, 1),
    keyClick: mdlNum(raw.key_click, 0, 0, 1),
    droneMix: mdlNum(raw.drone_mix, 0, 0, 1),
    droneSemi: mdlNum(raw.drone_semi, -12, -24, 0),
    growlRate: mdlNum(raw.growl_rate, 0, 0, 60),
    growlDepth: mdlNum(raw.growl_depth, 0, 0, 1),
    bendOnset: mdlNum(raw.bend_onset, 0, -3, 3),
    reedsGain: 1,
  };
}

function mdlRenderReed(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  const art = v.articulation;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const invSr = 1 / sr;
  const press = clamp((0.65 + 0.7 * tv) * e.reedStiff * (0.65 + 0.65 * cfg.brightness), 0.7, 9.5);
  const normDrive = 1 / Math.tanh(Math.min(press, 4.5));
  const musRatio = e.musetteCents > 0 ? Math.pow(2, e.musetteCents / 1200) : 1;
  const droneHz = clamp(hz * Math.pow(2, e.droneSemi / 12), 45, 500);
  const droneHz5 = droneHz * 1.4983;

  for (let i = 0; i < count; i++) {
    const env = v.env.next();
    const t = v.elapsed;
    let fNow = hz;
    if (e.bendOnset !== 0 && t < 0.25) {
      fNow *= Math.pow(2, (e.bendOnset * Math.exp(-t / 0.045)) / 12);
    }

    // Growl / contrabass reed rattle or flutter-tongue modulation
    let modPress = press;
    if (e.growlDepth > 0 && e.growlRate > 0) {
      modPress *= 1 + e.growlDepth * 0.45 * Math.sin(t * TAU * e.growlRate);
    }
    if (art === 'flutter') {
      modPress *= 1 + 0.48 * Math.sin(t * TAU * 23);
    }

    const dt = clamp(fNow * invSr, 0, 0.45);
    const p0 = v.phases[0];
    let sig = 0;

    if (e.bore === 'cylindrical') {
      // Closed-open cylindrical bore: odd-symmetric reed waveshaper yields strong odd harmonics (1,3,5,7...).
      const s1 = Math.sin(p0 * TAU);
      const oddWave = Math.tanh(s1 * modPress) * normDrive;
      // Optional slight even leak (e.g., duduk warmer wood vs clarinet purer odd spectrum)
      const evenWave = e.evenMix > 0.005 ? (Math.sin(p0 * 2 * TAU) * 0.35 + Math.sin(p0 * 4 * TAU) * 0.12) * e.evenMix : 0;
      sig = oddWave + evenWave;
      if (art === 'harmonics') {
        // Overblown clarinet jumps to the twelfth (3rd harmonic)!
        sig = Math.tanh(Math.sin(p0 * 3 * TAU) * (modPress * 0.7)) * 0.85 + Math.sin(p0 * 5 * TAU) * 0.25;
      }
    } else if (e.bore === 'conical') {
      // Conical bore (sax, oboe, bassoon, shehnai, bagpipes): all harmonics with asymmetric reed pulse.
      const saw = 2 * p0 - 1 - polyBlep(p0, dt);
      const s1 = Math.sin(p0 * TAU);
      const asym = saw * (0.45 + 0.55 * e.evenMix) + s1 * (0.55 - 0.35 * e.evenMix);
      const shaped = Math.tanh((asym + 0.22 * e.evenMix) * (0.7 + modPress * 0.42)) - Math.tanh(0.22 * e.evenMix * (0.7 + modPress * 0.42));
      sig = shaped * 0.95;
      if (e.fundCut > 0.01) {
        // Double reed nasal prominence: subtract part of fundamental to highlight 2nd-5th partials
        sig -= s1 * e.fundCut * 0.48;
      }
      if (art === 'harmonics') {
        const p2 = wrap01(p0 * 2);
        sig = (2 * p2 - 1 - polyBlep(p2, Math.min(0.45, dt * 2))) * 0.6 + Math.sin(p2 * TAU) * 0.45;
      }
    } else {
      // Free reed (harmonica, accordion, bandoneon, concertina, melodica, sheng, khaen, hulusi)
      const pw = clamp(0.32 + 0.14 * (1 - cfg.brightness), 0.18, 0.48);
      const reedWave = (ph, d) => {
        const sq = (ph < pw ? 1 : -1) + polyBlep(ph, d) - polyBlep(wrap01(ph - pw), d);
        const tri = 1 - 4 * Math.abs(ph - 0.5);
        return Math.tanh((sq * 0.52 + tri * 0.48) * (0.9 + modPress * 0.28));
      };
      sig = reedWave(p0, dt);
      if (e.musetteVoices >= 2) {
        const dtHi = clamp(fNow * musRatio * invSr, 0, 0.45);
        sig += reedWave(v.phases[1], dtHi) * 0.72;
        v.phases[1] = wrap01(v.phases[1] + dtHi);
      }
      if (e.musetteVoices >= 3) {
        const dtLo = clamp((fNow / musRatio) * invSr, 0, 0.45);
        sig += reedWave(v.phases[2], dtLo) * 0.72;
        v.phases[2] = wrap01(v.phases[2] + dtLo);
      }
      if (e.musetteVoices > 1) sig /= (1 + 0.62 * (e.musetteVoices - 1));
      if (e.octaveReed > 0.01) {
        const dtOct = clamp(fNow * 2 * invSr, 0, 0.45);
        sig += reedWave(v.phases[3], dtOct) * e.octaveReed * 0.5;
        v.phases[3] = wrap01(v.phases[3] + dtOct);
      }
    }

    v.phases[0] = wrap01(p0 + dt);

    // Continuous harmonic drones (bagpipes, hulusi)
    let side = 0;
    if (e.droneMix > 0.01) {
      const ddt1 = clamp(droneHz * invSr, 0, 0.4);
      const ddt2 = clamp(droneHz5 * invSr, 0, 0.4);
      const d1 = 2 * v.phases[4] - 1 - polyBlep(v.phases[4], ddt1);
      const d2 = 2 * v.phases[5] - 1 - polyBlep(v.phases[5], ddt2);
      v.phases[4] = wrap01(v.phases[4] + ddt1);
      v.phases[5] = wrap01(v.phases[5] + ddt2);
      const dr = (Math.tanh(d1 * 1.4) * 0.65 + Math.tanh(d2 * 1.2) * 0.35) * e.droneMix * 0.42;
      sig += dr;
      side = dr * 0.35;
    }

    // Breath air noise & mechanical button/key clack
    const brBoost = 1 + 1.5 * Math.exp(-t / 0.025) + (art === 'flutter' ? 0.6 : 0);
    const breath = v.fltC.bp(v.rng.nextBipolar()) * e.breathNoise * brBoost;
    sig += breath;

    if (e.keyClick > 0 && t < 0.012) {
      sig += v.rng.nextBipolar() * Math.exp(-t / 0.0022) * e.keyClick * 0.4;
    }

    // Bore & reed vocal formants + upper rolloff
    const f1 = v.fltA.bpNorm(sig);
    const f2 = v.fltB.bpNorm(sig);
    sig = sig * (1 - e.formantMix * 0.65) + (f1 * 0.68 + f2 * 0.48) * e.formantMix;
    sig = v.fltD.lp(sig);

    outL[i] = sig * env + side * env * v.width;
    outR[i] = sig * env - side * env * v.width;
    v.elapsed += invSr;
  }
}

// ============================================================================
// Engine 4: Air-Jet Winds (Flutes, Shakuhachi, Ocarina, Dizi, Didgeridoo)
// ============================================================================

function mdlInitAirJet(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  const art = v.articulation;
  const fScale = v.formantScale;

  // Chiff / breath noise filter centered around air-column resonance
  v.fltA.set(clamp(hz * mdlNum(raw.chiff_mult, 2.4, 1.0, 8.0), 450, 9500), mdlNum(raw.chiff_q, 2.4, 0.7, 10), sr);
  // Continuous breathiness filter
  v.fltB.set(clamp(mdlNum(raw.breath_hz, 2400, 400, 9000) * Math.pow(fScale, 0.4), 300, 11000), 1.2, sr);
  // Dizi vibrating dimo membrane / Didgeridoo vocal formants
  v.fltC.set(mdlNum(raw.formant1_hz, 650, 120, 6000) * fScale, mdlNum(raw.formant1_q, 5.0, 1.0, 16), sr);
  v.fltD.set(mdlNum(raw.formant2_hz, 1650, 300, 9000) * fScale, mdlNum(raw.formant2_q, 6.0, 1.0, 18), sr);

  if (!isGlide) {
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.fltD.reset();
    v.phases.fill(0);
    const attS = mdlNum(raw.jet_attack, 0.032, 0.005, 0.25) * cfg.attack;
    const relS = Math.min(cfg.release, art === 'staccato' ? 0.04 : cfg.release);
    if (art === 'staccato') {
      v.env.trigger(Math.min(0.012, attS), 0.095 * cfg.decay, 0.0, 0.038, sr);
    } else {
      v.env.trigger(attS, 0.2 * cfg.decay, 0.88, relS, sr);
    }
  }

  v.eng = {
    jetDrive: mdlNum(raw.jet_drive, 0.45, 0.02, 1.8),
    h2Amt: mdlNum(raw.h2_amt, 0.24, 0, 1),
    h3Amt: mdlNum(raw.h3_amt, 0.08, 0, 0.8),
    breathNoise: mdlNum(raw.breath_noise, 0.14, 0, 0.9),
    chiffAmt: mdlNum(raw.chiff_amt, 0.35, 0, 1.5),
    chiffDecay: mdlNum(raw.chiff_decay, 0.035, 0.006, 0.15),
    dimoBuzz: mdlNum(raw.dimo_buzz, 0, 0, 1),
    didgMode: mdlBool(raw.didg_mode, false),
    didgRate: mdlNum(raw.didg_rate, 1.8, 0.2, 10),
    scoopSemi: mdlNum(raw.scoop_semi, 0, -4, 4),
    ctrlCnt: 0,
  };
}

function mdlRenderAirJet(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  const art = v.articulation;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const invSr = 1 / sr;
  const overblow = art === 'harmonics';

  for (let i = 0; i < count; i++) {
    const env = v.env.next();
    const t = v.elapsed;
    let fNow = hz;
    if (e.scoopSemi !== 0 && t < 0.22) {
      fNow *= Math.pow(2, (e.scoopSemi * Math.exp(-t / 0.04)) / 12);
    }

    const flutterMod = art === 'flutter' ? (1 + 0.45 * Math.sin(t * TAU * 22)) : 1;
    const dt = clamp(fNow * invSr, 0, 0.45);
    const p = v.phases[0];
    let sig = 0;

    if (e.didgMode) {
      // Didgeridoo: low droning lip-buzz routed through moving vocal-tract vowel formants.
      const fDidg = fNow > 160 ? fNow * 0.25 : fNow; // keeps natural deep drone feel even on C4
      const ddt = clamp(fDidg * invSr, 0, 0.4);
      const saw = 2 * p - 1 - polyBlep(p, ddt);
      const pulse = Math.tanh(saw * (2.2 + tv * 1.8)) + 0.3 * Math.sin(p * TAU);
      if (e.ctrlCnt-- <= 0) {
        e.ctrlCnt = MDL_CTRL_STEP;
        const morph = 0.5 + 0.5 * Math.sin(t * TAU * e.didgRate);
        const f1 = (320 + 430 * morph) * v.formantScale;
        const f2 = (820 + 1350 * (1 - morph * 0.75)) * v.formantScale;
        v.fltC.set(f1, 6.5, sr);
        v.fltD.set(f2, 7.5, sr);
      }
      const circPulse = 0.8 + 0.2 * Math.sin(t * TAU * (e.didgRate * 0.5));
      const v1 = v.fltC.bpNorm(pulse);
      const v2 = v.fltD.bpNorm(pulse);
      sig = (pulse * 0.28 + v1 * 0.72 + v2 * 0.62) * circPulse * flutterMod;
      v.phases[0] = wrap01(p + ddt);
    } else {
      // Cubic air-jet nonlinearity: x - x^3 adds authentic flute overtones with breath pressure.
      const drive = e.jetDrive * (0.55 + 0.65 * tv) * (0.55 + 0.7 * cfg.brightness);
      const s1 = Math.sin(p * TAU);
      const s2 = Math.sin(p * 2 * TAU);
      const s3 = Math.sin(p * 3 * TAU);
      if (overblow) {
        // Overblown flute: suppresses fundamental, rings cleanly on octave + 3rd harmonic with bright air
        sig = s2 * 0.85 + s3 * 0.34 + s1 * 0.06;
      } else {
        const x = clamp(s1 * (0.7 + drive * 0.45), -0.95, 0.95);
        const jet = x - 0.32 * x * x * x;
        sig = jet + s2 * e.h2Amt * (0.45 + 0.8 * tv) + s3 * e.h3Amt * (0.35 + 0.9 * tv);
      }
      sig *= flutterMod;

      // Dizi vibrating dimo membrane buzz
      if (e.dimoBuzz > 0.01) {
        const buzzSrc = Math.tanh(sig * (2.6 + e.dimoBuzz * 3.0)) - sig * 0.7;
        const dimo = v.fltD.bpNorm(buzzSrc) * e.dimoBuzz * 0.85;
        sig += dimo;
      }

      // Chiff attack puff + continuous breath turbulence
      const noise = v.rng.nextBipolar();
      const chiffEnv = Math.exp(-t / e.chiffDecay);
      const chiff = v.fltA.bp(noise) * e.chiffAmt * chiffEnv * (overblow ? 1.5 : 1.0);
      const air = v.fltB.bp(noise) * e.breathNoise * (overblow ? 1.45 : 1.0) * flutterMod;
      sig += chiff + air;
      v.phases[0] = wrap01(p + dt);
    }

    outL[i] = sig * env;
    outR[i] = sig * env;
    v.elapsed += invSr;
  }
}

// ============================================================================
// Engine 5: Lip-Reed Brass & Natural Horns
// ============================================================================

function mdlInitBrass(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  const art = v.articulation;
  const fScale = v.formantScale;
  const muteArt = art === 'mute';

  const bellF1 = mdlNum(raw.bell_f1, 1100, 120, 6000) * fScale;
  const bellF2 = mdlNum(raw.bell_f2, 2400, 260, 9500) * fScale;
  const bellQ1 = mdlNum(raw.bell_q1, 2.2, 0.6, 14);
  const bellQ2 = mdlNum(raw.bell_q2, 2.6, 0.6, 14);

  v.fltA.set(bellF1, bellQ1, sr);
  v.fltB.set(bellF2, bellQ2, sr);
  // Mute bandpass or bell radiation highpass
  const isMutedInst = mdlBool(raw.muted_bell, false) || muteArt;
  v.fltC.set(mdlNum(raw.mute_hz, 2100, 600, 6000) * fScale, mdlNum(raw.mute_q, 3.2, 1.0, 12), sr);
  v.fltD.set(mdlNum(raw.cutoff_hz, 3200, 300, 12000), 0.85, sr);

  if (!isGlide) {
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.fltD.reset();
    v.phases.fill(0);
    const attS = mdlNum(raw.lip_attack, 0.032, 0.006, 0.22) * cfg.attack;
    const relS = Math.min(cfg.release, art === 'staccato' ? 0.04 : cfg.release);
    if (art === 'staccato') {
      v.env.trigger(Math.min(0.012, attS), 0.095 * cfg.decay, 0.0, 0.04, sr);
    } else {
      v.env.trigger(attS, 0.22 * cfg.decay, 0.86, relS, sr);
    }
    // Filter/brass-bloom envelope rises slightly behind amplitude for authentic brass swell!
    v.env2.trigger(attS * 1.35, 0.28 * cfg.decay, 0.72, relS, sr);
  }

  v.eng = {
    isMuted: isMutedInst,
    muteMix: muteArt ? 0.85 : mdlNum(raw.mute_mix, 0, 0, 1),
    buzzAmt: mdlNum(raw.buzz, 0.3, 0, 1.5),
    conicalWarmth: mdlNum(raw.conical, 0.25, 0, 1),
    bellMix: mdlNum(raw.bell_mix, 0.55, 0, 1),
    baseCutoff: mdlNum(raw.cutoff_hz, 3200, 300, 12000),
    naturalHarm: mdlBool(raw.natural_harmonics, false),
    naturalBaseHz: mdlNum(raw.natural_base_hz, 65.41, 32, 220),
    wobble: mdlNum(raw.pitch_wobble, 0, 0, 1),
    vuvuChorus: mdlNum(raw.vuvu_chorus, 0, 0, 1),
    woodBody: mdlNum(raw.wood_body, 0, 0, 1),
    ctrlCnt: 0,
  };
}

function mdlRenderBrass(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  const art = v.articulation;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const invSr = 1 / sr;

  // Natural harmonic series snapping for Alphorn & Shofar
  let baseHz = hz;
  if (e.naturalHarm) {
    const n = Math.max(1, Math.min(16, Math.round(hz / e.naturalBaseHz)));
    baseHz = n * e.naturalBaseHz;
  }

  for (let i = 0; i < count; i++) {
    const env = v.env.next();
    const blm = v.env2.next();
    const t = v.elapsed;

    let fNow = baseHz;
    if (e.wobble > 0) {
      fNow *= 1 + 0.008 * e.wobble * Math.sin(t * TAU * 4.7) + 0.005 * e.wobble * Math.exp(-t / 0.06);
    }

    if (e.ctrlCnt-- <= 0) {
      e.ctrlCnt = MDL_CTRL_STEP;
      // Brass spectral bloom: harder velocity + envelope push cutoff dramatically brighter ("blare").
      const velOpen = 0.35 + 1.15 * tv * tv;
      const fc = clamp(e.baseCutoff * (0.4 + 0.9 * cfg.brightness) * (0.35 + 0.85 * blm) * velOpen, 220, sr * 0.44);
      v.fltD.set(fc, 0.8 + 0.35 * (1 - e.conicalWarmth), sr);
    }

    const fltMod = art === 'flutter' ? (1 + 0.5 * Math.sin(t * TAU * 24)) : 1;
    const dt = clamp(fNow * invSr, 0, 0.45);
    const p = v.phases[0];
    // Lip-reed wave: bright sawtooth blended with warm fundamental + brass buzz nonlinearity.
    const saw = 2 * p - 1 - polyBlep(p, dt);
    const tri = 1 - 4 * Math.abs(p - 0.5);
    let lip = saw * (1 - e.conicalWarmth * 0.45) + tri * (e.conicalWarmth * 0.45);

    if (art === 'harmonics') {
      const p2 = wrap01(p * 2);
      lip = (2 * p2 - 1 - polyBlep(p2, Math.min(0.45, dt * 2))) * 0.65 + Math.sin(p2 * TAU) * 0.35;
    }

    // Lip buzz / cuivré saturation grows with velocity & bloom
    const drive = 1.0 + (e.buzzAmt + 1.2 * tv * tv * blm) * fltMod;
    let sig = Math.tanh(lip * drive) / Math.tanh(Math.min(drive, 3.5));

    // Vuvuzela / crowd-horn buzzing rattle companion
    if (e.vuvuChorus > 0.01) {
      const dt2 = clamp(fNow * 1.007 * invSr, 0, 0.45);
      const s2 = 2 * v.phases[1] - 1 - polyBlep(v.phases[1], dt2);
      v.phases[1] = wrap01(v.phases[1] + dt2);
      sig = sig * 0.65 + Math.tanh(s2 * 3.0) * 0.35 * e.vuvuChorus;
    }

    // Short lip-buzz attack puff
    if (t < 0.028) {
      sig += v.rng.nextBipolar() * Math.exp(-t / 0.008) * 0.14;
    }

    sig = v.fltD.lp(sig);

    // Bell flare formants
    const b1 = v.fltA.bpNorm(sig);
    const b2 = v.fltB.bpNorm(sig);
    sig = sig * (1 - e.bellMix * 0.55) + (b1 * 0.62 + b2 * 0.45) * e.bellMix;

    // Harmon / Cup mute extreme bandpass + metallic buzz
    if (e.isMuted && e.muteMix > 0.01) {
      const mSig = v.fltC.bpNorm(sig);
      const mBuzz = Math.tanh(mSig * (1.8 + e.buzzAmt * 2.2));
      sig = sig * (1 - e.muteMix) + mBuzz * e.muteMix * 1.15;
    }

    v.phases[0] = wrap01(p + dt);
    outL[i] = sig * env;
    outR[i] = sig * env;
    v.elapsed += invSr;
  }
}

// ============================================================================
// Engine 6: Modal Resonator Banks (Mallets, Bells, Drums, Hand Drums, Friction Metal)
// ============================================================================

function mdlUpdateModalRotations(v, hz, sr) {
  const e = v.eng;
  const n = v.modeCount;
  const beatHz = e.beatHz;
  for (let m = 0; m < n; m++) {
    const f = clamp(hz * v.mRatio[m], 22, sr * 0.45);
    const w = (TAU * f) / sr;
    v.mCos[m] = Math.cos(w);
    v.mSin[m] = Math.sin(w);
    if (beatHz > 0) {
      const w2 = (TAU * clamp(f + beatHz * (1 + 0.15 * m), 22, sr * 0.45)) / sr;
      v.mCos2[m] = Math.cos(w2);
      v.mSin2[m] = Math.sin(w2);
    }
  }
}

function mdlExciteModes(v, scale, tv, cfg) {
  const n = v.modeCount;
  const art = v.articulation;
  const brightExp = clamp(1.4 - cfg.brightness * 1.1 - (tv - 0.5) * 0.7, 0.15, 2.2);
  for (let m = 0; m < n; m++) {
    let w = v.mAmp[m] * Math.pow(m + 1, -brightExp * 0.35);
    if (art === 'harmonics' && m === 0) w *= 0.06;
    if (art === 'harmonics' && (m === 1 || m === 2)) w *= 1.8;
    const kick = w * scale * (0.92 + 0.16 * v.rng.nextFloat());
    v.mRe[m] += kick;
    if (v.eng.beatHz > 0) {
      v.mRe2[m] += kick * 0.85;
    }
  }
}

function mdlInitModal(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  const art = v.articulation;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const ratios = Array.isArray(raw.ratios) && raw.ratios.length > 0 ? raw.ratios : [1, 4, 9.2];
  const amps = Array.isArray(raw.amps) ? raw.amps : ratios.map((_, i) => 1 / (i + 1));
  const taus = Array.isArray(raw.taus) ? raw.taus : ratios.map((_, i) => 0.9 / (i + 1));
  const count = Math.min(12, ratios.length);
  const fScale = v.formantScale;
  const modalSub = mdlStr(raw.sub, 'strike'); // 'strike' | 'friction' | 'jaw_harp' | 'rattle'

  const dampMul = (art === 'staccato' ? 0.22 : art === 'mute' ? 0.28 : 1.0) * cfg.decay;
  const pitchOffset = mdlNum(raw.pitch_offset, 0, -36, 36);
  const baseHz = hz * Math.pow(2, pitchOffset / 12);

  v.modeCount = count;
  for (let m = 0; m < count; m++) {
    v.mRatio[m] = mdlNum(ratios[m], m + 1, 0.25, 24);
    v.mAmp[m] = mdlNum(amps[m], 0.5 / (m + 1), 0, 2);
    const tau = clamp(mdlNum(taus[m], 0.6, 0.015, 6.5) * dampMul, 0.012, 6.0);
    v.mTau[m] = tau;
    v.mDec[m] = Math.exp(-1 / (tau * sr));
  }

  v.eng = {
    modalSub,
    baseHz,
    pitchOffsetMul: Math.pow(2, pitchOffset / 12),
    beatHz: mdlNum(raw.beat_hz, 0, 0, 25),
    motorRate: mdlNum(raw.motor_rate, 0, 0, 15),
    motorDepth: mdlNum(raw.motor_depth, 0, 0, 0.8),
    malletAmt: mdlNum(raw.mallet_amt, 0.25, 0, 1.5),
    malletHz: mdlNum(raw.mallet_hz, 2400, 120, 11000) * Math.pow(fScale, 0.35),
    malletDecay: mdlNum(raw.mallet_decay, 0.008, 0.001, 0.08),
    pitchDropRatio: mdlNum(raw.pitch_drop, 0, -0.6, 1.5),
    pitchDropS: mdlNum(raw.pitch_drop_s, 0.055, 0.008, 0.45),
    pitchSwell: mdlBool(raw.pitch_swell, false),
    buzzAmt: mdlNum(raw.buzz, 0, 0, 1),
    snareWire: mdlNum(raw.snare_wire, 0, 0, 1),
    rimAmt: mdlNum(raw.rim_amt, 0, 0, 1),
    handDrum: mdlBool(raw.hand_drum, false),
    bloomS: mdlNum(raw.bloom_s, 0, 0, 0.8),
    rattleRate: mdlNum(raw.rattle_rate, 0, 0, 50),
    rattleDecay: mdlNum(raw.rattle_decay, 0.35, 0.05, 2.0),
    rattleAccum: 0,
    wobbleRate: mdlNum(raw.wobble_rate, 0, 0, 20),
    wobbleSemi: mdlNum(raw.wobble_semi, 0, 0, 8),
    flamS: mdlNum(raw.flam_s, 0, 0, 0.08),
    flamDone: false,
    frictionDrive: mdlNum(raw.friction_drive, 0.015, 0.001, 0.12),
    ctrlCnt: 0,
    curPitchScale: 1,
  };

  // Hand drums (djembe/conga/bongo): velocity selects bass / tone / slap response!
  if (v.eng.handDrum) {
    if (tv > 0.78) {
      v.eng.malletAmt *= 1.85;
      v.eng.malletHz = Math.min(8000, v.eng.malletHz * 1.75);
      v.eng.pitchDropRatio += 0.22;
    } else if (tv < 0.38) {
      v.eng.malletAmt *= 0.45;
      v.eng.malletHz *= 0.55;
    }
  }

  v.fltA.set(v.eng.malletHz, 1.5, sr);
  v.fltB.set(clamp(3800 * Math.pow(fScale, 0.4), 1200, 10000), 1.3, sr); // buzz / snare wire filter
  // Jaw harp / talking drum / waterphone vocal formants
  v.fltC.set(620 * fScale, 7.5, sr);
  v.fltD.set(1750 * fScale, 9.0, sr);

  mdlUpdateModalRotations(v, baseHz, sr);

  if (!isGlide) {
    v.mRe.fill(0);
    v.mIm.fill(0);
    v.mRe2.fill(0);
    v.mIm2.fill(0);
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.fltD.reset();
    v.phases.fill(0);

    if (modalSub === 'friction') {
      const attS = mdlNum(raw.friction_attack, 0.14, 0.015, 0.6) * cfg.attack;
      const relS = Math.min(cfg.release, art === 'staccato' ? 0.06 : cfg.release);
      v.env.trigger(attS, 0.4 * cfg.decay, 0.9, relS, sr);
    } else {
      mdlExciteModes(v, 0.85, tv, cfg);
      const maxTau = Math.max(...Array.from(v.mTau.subarray(0, count)));
      const relS = Math.min(cfg.release, art === 'staccato' ? 0.04 : Math.max(0.08, cfg.release));
      v.env.trigger(0.001, Math.min(6.0, maxTau * 2.2), 0.0005, relS, sr);
    }
  }
}

function mdlRenderModal(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  const n = v.modeCount;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const invSr = 1 / sr;
  const art = v.articulation;
  const fBase = hz * e.pitchOffsetMul;
  const relDamp = v.released ? Math.exp(-3.5 / (Math.max(0.03, cfg.release) * sr)) : 1.0;

  for (let i = 0; i < count; i++) {
    const t = v.elapsed;
    const env = v.env.next();

    // Update modal frequencies at control rate when pitch drops, glides, bends, or wobbles
    if (e.ctrlCnt-- <= 0) {
      e.ctrlCnt = MDL_CTRL_STEP;
      let fNow = fBase;
      if (e.pitchDropRatio !== 0) {
        if (e.pitchSwell) {
          // Tabla bayan / Cuica: expressive upward-then-downward pitch contour
          const contour = Math.sin(clamp(t / (e.pitchDropS * 2.2), 0, 1) * Math.PI);
          fNow *= 1 + e.pitchDropRatio * contour;
        } else {
          fNow *= 1 + e.pitchDropRatio * Math.exp(-t / e.pitchDropS);
        }
      }
      if (e.wobbleRate > 0 && e.wobbleSemi > 0) {
        fNow *= Math.pow(2, (e.wobbleSemi * Math.sin(t * TAU * e.wobbleRate)) / 12);
      }
      if (Math.abs(fNow - e.baseHz) > 0.05) {
        e.baseHz = fNow;
        mdlUpdateModalRotations(v, fNow, sr);
      }
      if (e.modalSub === 'jaw_harp') {
        const morph = 0.5 + 0.5 * Math.sin(t * TAU * 3.1);
        v.fltC.set((420 + 480 * morph) * v.formantScale, 7.5, sr);
        v.fltD.set((950 + 1650 * (1 - morph * 0.65)) * v.formantScale, 10.5, sr);
      }
    }

    // Castanet flam doublet or rattle/angklung/vibraslap/roll re-strikes
    if (e.flamS > 0 && !e.flamDone && t >= e.flamS) {
      e.flamDone = true;
      mdlExciteModes(v, 0.92, tv, cfg);
    }
    if (!v.released && (e.rattleRate > 0 || art === 'roll' || art === 'tremolo')) {
      const rate = e.rattleRate > 0 ? e.rattleRate : (art === 'roll' ? 16.5 : 12.5);
      e.rattleAccum += rate * invSr;
      if (e.rattleAccum >= 1) {
        e.rattleAccum -= 1;
        const rAmp = e.rattleRate > 0 ? Math.exp(-t / (e.rattleDecay * cfg.decay)) : 0.42;
        if (rAmp > 0.03) mdlExciteModes(v, rAmp * 0.6, tv, cfg);
      }
    }

    let sig = 0;
    let side = 0;

    if (e.modalSub === 'jaw_harp') {
      // Plucked flexible tongue: metallic pulse buzz sculpted by resonant mouth formants.
      const dt = clamp(fBase * invSr, 0, 0.42);
      const p = v.phases[0];
      const saw = 2 * p - 1 - polyBlep(p, dt);
      const decayEnv = Math.exp(-t / (0.65 * cfg.decay));
      const twang = Math.tanh(saw * (2.5 + 1.8 * decayEnv)) * decayEnv;
      const m1 = v.fltC.bpNorm(twang);
      const m2 = v.fltD.bpNorm(twang);
      sig = twang * 0.2 + m1 * 0.65 + m2 * 0.85;
      v.phases[0] = wrap01(p + dt);
      if (v.released) sig *= env;
    } else {
      // Friction excitation (singing bowl, glass armonica, musical saw, waterphone, cuica)
      const isFric = e.modalSub === 'friction';
      const fricDrive = isFric && !v.released ? e.frictionDrive * env : 0;

      for (let m = 0; m < n; m++) {
        const dec = v.mDec[m] * relDamp;
        let nr = dec * (v.mRe[m] * v.mCos[m] - v.mIm[m] * v.mSin[m]);
        let ni = dec * (v.mRe[m] * v.mSin[m] + v.mIm[m] * v.mCos[m]);
        if (fricDrive > 0) {
          // Gentle continuous resonant pumping at each mode's phase (like rubbing a glass/bowl rim)
          const mag = Math.hypot(nr, ni);
          const target = v.mAmp[m] * (0.45 + 0.55 * tv);
          if (mag < 1e-6) {
            nr += fricDrive * target;
          } else if (mag < target) {
            const boost = 1 + fricDrive * (target - mag) / (mag + 0.05);
            nr *= boost;
            ni *= boost;
          }
          // Tiny friction grit
          nr += v.rng.nextBipolar() * fricDrive * 0.08 * v.mAmp[m];
        }
        v.mRe[m] = nr;
        v.mIm[m] = ni;
        sig += nr;

        if (e.beatHz > 0) {
          const nr2 = dec * (v.mRe2[m] * v.mCos2[m] - v.mIm2[m] * v.mSin2[m]);
          const ni2 = dec * (v.mRe2[m] * v.mSin2[m] + v.mIm2[m] * v.mCos2[m]);
          v.mRe2[m] = nr2;
          v.mIm2[m] = ni2;
          sig += nr2 * 0.72;
          side += (nr - nr2) * 0.45;
        }
      }
      sig *= 0.65;

      // Blooming nonlinear wash for Tam-Tam / Gong / Thunder sheet
      if (e.bloomS > 0.01) {
        const bloomEnv = 1 - Math.exp(-t / e.bloomS);
        const shimmer = Math.tanh(sig * 2.2) - sig * 0.5;
        sig = sig * (0.45 + 0.55 * bloomEnv) + shimmer * 0.55 * bloomEnv;
      }

      // Mallet / wood / rim / ceramic attack transient
      if (!isFric && e.malletAmt > 0 && t < e.malletDecay * 5) {
        const mEnv = Math.exp(-t / e.malletDecay);
        const knock = v.fltA.bp(v.rng.nextBipolar()) * e.malletAmt * mEnv * (0.55 + 0.75 * tv);
        sig += knock;
      }

      // Taiko wooden rim "ka" strike on high velocity or upper notes
      if (e.rimAmt > 0 && (tv > 0.8 || v.pitch >= 68) && t < 0.03) {
        const rEnv = Math.exp(-t / 0.006);
        sig += (Math.sin(t * TAU * 1580) * 0.4 + v.rng.nextBipolar() * 0.6) * rEnv * e.rimAmt * 0.6;
      }

      // Mbira bottle-cap / Balafon spider-silk membrane buzz
      if (e.buzzAmt > 0.01) {
        const bNoise = v.fltB.bp(v.rng.nextBipolar());
        sig += bNoise * Math.min(1, Math.abs(sig) * 2.8) * e.buzzAmt * 0.9;
      }

      // Cajon snare wires
      if (e.snareWire > 0.01 && t < 0.16) {
        const swEnv = Math.exp(-t / (0.045 * cfg.decay));
        sig += v.fltB.bp(v.rng.nextBipolar()) * swEnv * e.snareWire * (0.45 + 0.85 * tv);
      }

      // Vibraphone motor-driven butterfly valve tremolo
      if (e.motorRate > 0 && e.motorDepth > 0) {
        const mLfo = 1 - e.motorDepth * (0.5 - 0.5 * Math.cos(t * TAU * e.motorRate));
        sig *= mLfo;
      }

      if (isFric) sig *= env;
    }

    outL[i] = sig + side * v.width;
    outR[i] = sig - side * v.width;
    v.elapsed += invSr;
  }
}

// ============================================================================
// Engine 7: Formant-Preserving Voices, Choir, Throat Singing, Beatbox
// ============================================================================

function mdlGetVowelFormants(voiceType, vowelChar) {
  const bank = Object.hasOwn(MDL_VOWEL_FORMANTS, voiceType) ? MDL_VOWEL_FORMANTS[voiceType] : MDL_VOWEL_FORMANTS.male;
  return Object.hasOwn(bank, vowelChar) ? bank[vowelChar] : bank.a;
}

function mdlInitVoiceFormant(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  const art = v.articulation;
  const sub = mdlStr(raw.sub, 'voice'); // 'voice' | 'choir' | 'khoomei' | 'kargyraa' | 'beatbox'
  const voiceType = mdlStr(raw.voice_type, 'male');
  const vowel = v.vowel || cfg.vowel || 'a';
  const fTable = mdlGetVowelFormants(voiceType, vowel);
  const fScale = v.formantScale;

  // Formants DO NOT depend on note pitch -> true formant-preserving pitch!
  if (sub === 'khoomei') {
    // Tuvan Khoomei: low throat formant + razor-narrow high-Q whistle overtone formant!
    v.fltA.set(540 * fScale, 6.0, sr);
    v.fltB.set(mdlNum(raw.whistle_hz, 1950, 900, 4200) * fScale, 26.0, sr);
    v.fltC.set(mdlNum(raw.whistle_hz, 1950, 900, 4200) * 1.48 * fScale, 20.0, sr);
    v.fltD.set(3400 * fScale, 12.0, sr);
  } else {
    v.fltA.set(fTable[0][0] * fScale, fTable[0][1], sr);
    v.fltB.set(fTable[1][0] * fScale, fTable[1][1], sr);
    v.fltC.set(fTable[2][0] * fScale, fTable[2][1], sr);
    v.fltD.set(fTable[3][0] * fScale, fTable[3][1], sr);
  }

  v.eng = {
    sub,
    voiceType,
    g1: sub === 'khoomei' ? 0.55 : fTable[0][2],
    g2: sub === 'khoomei' ? 1.85 : fTable[1][2],
    g3: sub === 'khoomei' ? 0.65 : fTable[2][2],
    g4: sub === 'khoomei' ? 0.2 : fTable[3][2],
    breathiness: mdlNum(raw.breathiness, 0.08, 0, 0.5),
    choirSpread: mdlNum(raw.choir_spread, 9, 0, 30),
    subharmMix: sub === 'kargyraa' ? mdlNum(raw.subharm_mix, 0.72, 0, 1) : 0,
    glottalTilt: mdlNum(raw.glottal_tilt, 0.55, 0.1, 0.95),
    bbKind: 0,
    bbLp: 0,
  };

  if (sub === 'beatbox') {
    // Map MIDI pitches across vocal percussion sounds (GM drums + wrap for any note including C4).
    const p = Math.round(v.pitch);
    const kindMap = { 36: 0, 35: 0, 38: 1, 40: 1, 39: 1, 42: 2, 44: 2, 46: 3, 37: 4, 41: 0, 45: 4, 48: 4 };
    v.eng.bbKind = kindMap[p] !== undefined ? kindMap[p] : (p % 5);
  }

  if (!isGlide) {
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.fltD.reset();
    v.phases.fill(0);
    // Slight deterministic phase offset for choir voices so they don't spike together
    v.phases[1] = v.rng.nextFloat() * 0.5;
    v.phases[2] = v.rng.nextFloat() * 0.5;
    const attS = (sub === 'beatbox' ? 0.002 : mdlNum(raw.voice_attack, 0.065, 0.006, 0.35)) * cfg.attack;
    const relS = Math.min(cfg.release, art === 'staccato' ? 0.045 : cfg.release);
    if (sub === 'beatbox') {
      v.env.trigger(0.0015, 0.16 * cfg.decay, 0, 0.05, sr);
    } else if (art === 'staccato') {
      v.env.trigger(Math.min(0.015, attS), 0.11 * cfg.decay, 0, 0.045, sr);
    } else {
      v.env.trigger(attS, 0.25 * cfg.decay, 0.9, relS, sr);
    }
  }
}

// Polynomial Rosenberg glottal pulse (zero trig/tanh calls, natural -12 dB/oct vocal fold tilt).
function mdlGlottalPulse(p, openEnd, closeEnd) {
  let g;
  if (p < openEnd) {
    const u = p / openEnd;
    g = u * u * (3 - 2 * u);
  } else if (p < closeEnd) {
    const u = (p - openEnd) / (closeEnd - openEnd);
    g = 1 - u * u;
  } else {
    g = 0;
  }
  return g * 1.9 - 0.72;
}

function mdlRenderVoiceFormant(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  const invSr = 1 / sr;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const art = v.articulation;

  if (e.sub === 'beatbox') {
    const k = e.bbKind;
    for (let i = 0; i < count; i++) {
      const t = v.elapsed;
      const env = v.env.next();
      let sig = 0;
      if (k === 0) {
        // Mouth kick ("B-p"): plosive puff + dropping chest sine
        const f = 56 + 165 * Math.exp(-t / 0.018);
        v.phases[0] = wrap01(v.phases[0] + f * invSr);
        const plosive = v.fltA.bp(v.rng.nextBipolar()) * Math.exp(-t / 0.006) * 0.7;
        sig = (Math.sin(v.phases[0] * TAU) * Math.exp(-t / (0.11 * cfg.decay)) + plosive) * 1.1;
      } else if (k === 1) {
        // Mouth snare ("Pf" / "K"): lip burst + oral cavity snap
        const n = v.rng.nextBipolar();
        const burst = (v.fltB.bpNorm(n) * 0.7 + v.fltC.bpNorm(n) * 0.9) * Math.exp(-t / (0.065 * cfg.decay));
        const body = Math.sin(v.phases[0] * TAU) * Math.exp(-t / 0.025) * 0.4;
        v.phases[0] = wrap01(v.phases[0] + 220 * invSr);
        sig = burst + body;
      } else if (k === 2 || k === 3) {
        // Mouth hi-hat ("ts" closed / "tsh" open)
        const tau = (k === 3 ? 0.14 : 0.026) * cfg.decay;
        const n = v.rng.nextBipolar();
        sig = (v.fltD.hp(n) * 0.85 + v.fltC.bpNorm(n) * 0.35) * Math.exp(-t / tau);
      } else {
        // Vocal rim / tongue click
        const f = 520 + 620 * Math.exp(-t / 0.008);
        v.phases[0] = wrap01(v.phases[0] + f * invSr);
        sig = (Math.sin(v.phases[0] * TAU) * 0.7 + v.fltC.bpNorm(v.rng.nextBipolar()) * 0.4) * Math.exp(-t / 0.032);
      }
      sig = mdlSoftClip(sig) * env;
      outL[i] = sig;
      outR[i] = sig;
      v.elapsed += invSr;
    }
    return;
  }

  const isChoir = e.sub === 'choir';
  const spreadMul = Math.pow(2, e.choirSpread / 1200);
  const bright = clamp(cfg.brightness * (0.65 + 0.55 * tv), 0.08, 1);
  // Higher brightness / effort sharpens glottal closing edge for richer upper vocal harmonics.
  const openEnd = 0.54 - 0.14 * bright;
  const closeEnd = openEnd + (0.24 - 0.1 * bright);
  const fNow = art === 'harmonics' ? hz * 2 : hz;
  const dt0 = clamp(fNow * invSr, 0, 0.44);
  const dt1 = isChoir ? clamp(fNow * spreadMul * invSr, 0, 0.44) : 0;
  const dt2 = isChoir ? clamp((fNow / spreadMul) * invSr, 0, 0.44) : 0;
  const hasSub = e.subharmMix > 0.01;
  const dtSub = hasSub ? clamp(fNow * 0.5 * invSr, 0, 0.4) : 0;
  const hasFlutter = art === 'flutter';

  // Hoist the 4 parallel formant SVFs into local variables for fast register execution.
  const fa = v.fltA, fb = v.fltB, fc = v.fltC, fd = v.fltD;
  let a1 = fa.ic1, a2 = fa.ic2;
  let b1 = fb.ic1, b2 = fb.ic2;
  let c1 = fc.ic1, c2 = fc.ic2;
  let d1 = fd.ic1, d2 = fd.ic2;
  const fa1 = fa.a1, fa2 = fa.a2, fa3 = fa.a3, fak = fa.k * e.g1;
  const fb1 = fb.a1, fb2 = fb.a2, fb3 = fb.a3, fbk = fb.k * e.g2;
  const fc1 = fc.a1, fc2 = fc.a2, fc3 = fc.a3, fck = fc.k * e.g3;
  const fd1 = fd.a1, fd2 = fd.a2, fd3 = fd.a3, fdk = fd.k * e.g4;
  let p0 = v.phases[0], p1 = v.phases[1], p2 = v.phases[2], p3 = v.phases[3];
  const brAmt = e.breathiness;
  const width = v.width;
  let t = v.elapsed;

  for (let i = 0; i < count; i++) {
    const env = v.env.next();
    let src = mdlGlottalPulse(p0, openEnd, closeEnd);
    p0 += dt0;
    if (p0 >= 1) p0 -= 1;

    let srcSide = 0;
    if (isChoir) {
      const v1 = mdlGlottalPulse(p1, openEnd, closeEnd);
      const v2 = mdlGlottalPulse(p2, openEnd, closeEnd);
      p1 += dt1;
      if (p1 >= 1) p1 -= 1;
      p2 += dt2;
      if (p2 >= 1) p2 -= 1;
      src = (src + v1 * 0.82 + v2 * 0.82) * 0.48;
      srcSide = (v1 - v2) * 0.32;
    }

    // Kargyraa Tuvan subharmonic vocal-fold growl (f0 / 2)
    if (hasSub) {
      const subWave = mdlFastTanh((2 * p3 - 1 - polyBlep(p3, dtSub)) * 2.4);
      p3 += dtSub;
      if (p3 >= 1) p3 -= 1;
      src = src * (1 - e.subharmMix * 0.4) + subWave * e.subharmMix * 0.85;
    }

    // Aspiration breath noise
    src += v.rng.nextBipolar() * brAmt * (0.6 + 0.6 * env);

    // Parallel 4-formant vocal tract resonator bank (register-hoisted)
    const va3 = src - a2;
    const va1 = fa1 * a1 + fa2 * va3;
    const va2 = a2 + fa2 * a1 + fa3 * va3;
    a1 = 2 * va1 - a1;
    a2 = 2 * va2 - a2;

    const vb3 = src - b2;
    const vb1 = fb1 * b1 + fb2 * vb3;
    const vb2 = b2 + fb2 * b1 + fb3 * vb3;
    b1 = 2 * vb1 - b1;
    b2 = 2 * vb2 - b2;

    const vc3 = src - c2;
    const vc1 = fc1 * c1 + fc2 * vc3;
    const vc2 = c2 + fc2 * c1 + fc3 * vc3;
    c1 = 2 * vc1 - c1;
    c2 = 2 * vc2 - c2;

    const vd3 = src - d2;
    const vd1 = fd1 * d1 + fd2 * vd3;
    const vd2 = d2 + fd2 * d1 + fd3 * vd3;
    d1 = 2 * vd1 - d1;
    d2 = 2 * vd2 - d2;

    let sig = (va1 * fak + vb1 * fbk + vc1 * fck + vd1 * fdk) * 1.08;
    if (hasFlutter) {
      sig *= 0.72 + 0.28 * Math.sin(t * TAU * 20);
    }

    const side = srcSide * 0.55 * width;
    outL[i] = (sig + side) * env;
    outR[i] = (sig - side) * env;
    t += invSr;
  }

  fa.ic1 = a1; fa.ic2 = a2;
  fb.ic1 = b1; fb.ic2 = b2;
  fc.ic1 = c1; fc.ic2 = c2;
  fd.ic1 = d1; fd.ic2 = d2;
  v.phases[0] = p0; v.phases[1] = p1; v.phases[2] = p2; v.phases[3] = p3;
  v.elapsed = t;
}

// ============================================================================
// Engine 8: Keyboards, Pianos, Organs & Early Electro-Mechanical
// ============================================================================

function mdlInitKeyboard(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  const sub = mdlStr(raw.sub, 'piano'); // piano | harpsichord | clavinet | rhodes | wurlitzer | hammond | pipe_organ | celesta | mellotron | ondes | trautonium
  const art = v.articulation;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const fScale = v.formantScale;

  v.eng = {
    sub,
    inharmB: mdlNum(raw.inharm_b, 0.00025, 0, 0.015),
    unisonCents: mdlNum(raw.unison_cents, 1.8, 0, 35),
    hammerHard: mdlNum(raw.hammer_hard, 0.6, 0.1, 1.5),
    barkDrive: mdlNum(raw.bark_drive, 0, 0, 6),
    bellRatio: mdlNum(raw.bell_ratio, 7.0, 2, 16),
    bellAmt: mdlNum(raw.bell_amt, 0.25, 0, 1.5),
    bellDecay: mdlNum(raw.bell_decay, 0.085, 0.01, 0.5),
    drawbars: Array.isArray(raw.drawbars) ? raw.drawbars : [0.8, 0.4, 1.0, 0.6, 0.3, 0.4, 0.15, 0.1, 0.2],
    keyClick: mdlNum(raw.key_click, 0, 0, 1),
    percHarm: Math.round(mdlNum(raw.perc_harm, 0, 0, 4)),
    chiffAmt: mdlNum(raw.chiff_amt, 0, 0, 1),
    relClick: mdlNum(raw.release_click, 0, 0, 1),
    relClickFired: false,
    relClickT: 0,
    tapeCutoffS: mdlNum(raw.tape_cutoff_s, 8.0, 1, 20),
    wowDepth: mdlNum(raw.wow_depth, 0.004, 0, 0.03),
    diffuserMix: mdlNum(raw.diffuser_mix, 0, 0, 1),
    subharmRatio: mdlNum(raw.subharm_ratio, 0.5, 0.2, 0.75),
    boardMix: mdlNum(raw.board_mix, 0.3, 0, 1),
    dampMul: (art === 'staccato' ? 0.2 : art === 'mute' ? 0.25 : 1.0) * cfg.decay,
    ctrlCnt: 0,
    baseHz: hz,
  };

  v.fltA.set(mdlNum(raw.board_f1, 240, 60, 4000) * fScale, 2.2, sr);
  v.fltB.set(mdlNum(raw.board_f2, 1450, 200, 7500) * fScale, 2.4, sr);
  v.fltC.set(clamp(mdlNum(raw.lp_hz, 8500, 600, 16000) * (0.45 + 0.85 * cfg.brightness), 400, sr * 0.45), 0.75, sr);
  v.fltD.set(mdlNum(raw.hp_hz, 40, 20, 1500), 0.75, sr);

  if (!isGlide) {
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.fltD.reset();
    v.phases.fill(0);
    v.mRe.fill(0);
    v.mIm.fill(0);
    v.mRe2.fill(0);
    v.mIm2.fill(0);
  }

  if (sub === 'piano' || sub === 'harpsichord' || sub === 'clavinet' || sub === 'celesta') {
    // Coupled-form stretched partial bank: ultra-fast, zero trig in inner loop!
    const count = sub === 'celesta' ? 6 : (sub === 'harpsichord' ? 12 : 10);
    v.modeCount = count;
    const B = v.eng.inharmB;
    const uniMul = v.eng.unisonCents > 0 ? Math.pow(2, v.eng.unisonCents / 1200) : 1;
    // Piano hammer hardness depends strongly on velocity; harpsichord ignores velocity.
    const velFactor = sub === 'harpsichord' ? 0.85 : tv;
    const slope = sub === 'harpsichord'
      ? 0.48
      : sub === 'clavinet'
        ? (1.0 - 0.45 * velFactor)
        : clamp(2.45 - 1.35 * velFactor - 0.4 * cfg.brightness * v.eng.hammerHard, 0.7, 2.7);

    const baseRing = mdlNum(raw.ring_s, 2.6, 0.25, 7.0) * v.eng.dampMul;
    const pitchDecayScale = Math.pow(261.63 / Math.max(40, hz), 0.42);
    const celRatios = [1.0, 2.0, 2.756, 3.0, 5.404, 8.93];

    for (let m = 0; m < count; m++) {
      const k = m + 1;
      const ratio = sub === 'celesta'
        ? celRatios[m]
        : k * Math.sqrt(1 + B * k * k);
      const f = clamp(hz * ratio, 25, sr * 0.45);
      const w = (TAU * f) / sr;
      v.mRatio[m] = ratio;
      v.mCos[m] = Math.cos(w);
      v.mSin[m] = Math.sin(w);

      // Unison second string for piano/honky-tonk chorus warmth
      if (v.eng.unisonCents > 0.1) {
        const w2 = (TAU * clamp(f * uniMul, 25, sr * 0.45)) / sr;
        v.mCos2[m] = Math.cos(w2);
        v.mSin2[m] = Math.sin(w2);
      }

      // Clavinet pickup notch comb suppresses multiples of ~4th harmonic for funky hollow snap
      let amp = Math.pow(k, -slope);
      if (sub === 'clavinet') amp *= 0.45 + 0.55 * Math.abs(Math.sin(k * Math.PI * 0.23));
      if (sub === 'harpsichord') amp *= 0.55 + 0.45 * Math.abs(Math.sin(k * Math.PI * 0.14));
      if (sub === 'celesta') amp = [1.0, 0.28, 0.34, 0.14, 0.12, 0.06][m];
      if (art === 'harmonics' && m === 0) amp *= 0.05;
      if (art === 'harmonics' && (m === 1 || m === 2)) amp *= 2.0;

      // Higher partials decay faster naturally
      const tau = clamp((baseRing * pitchDecayScale) / Math.pow(k, sub === 'harpsichord' ? 0.55 : 0.72), 0.025, 5.5);
      v.mDec[m] = Math.exp(-1 / (tau * sr));
      if (!isGlide) {
        v.mRe[m] = amp * 0.68;
        v.mIm[m] = 0;
        if (v.eng.unisonCents > 0.1) {
          v.mRe2[m] = amp * 0.52;
          v.mIm2[m] = 0;
        }
      }
    }
    if (!isGlide) {
      const attS = (sub === 'piano' ? (0.008 - 0.006 * velFactor) : 0.0015) * cfg.attack;
      const relS = Math.min(cfg.release, art === 'staccato' ? 0.04 : cfg.release);
      v.env.trigger(Math.max(0.001, attS), 0.05, 1.0, relS, sr);
    }
  } else if (sub === 'ondes') {
    // Metallic diffuser resonator modes for Ondes Martenot
    const dRatios = [1.0, 1.58, 2.34, 3.12];
    v.modeCount = 4;
    for (let m = 0; m < 4; m++) {
      const f = clamp(hz * dRatios[m], 40, sr * 0.43);
      const w = (TAU * f) / sr;
      v.mCos[m] = Math.cos(w);
      v.mSin[m] = Math.sin(w);
      v.mDec[m] = Math.exp(-1 / (0.85 * sr));
    }
    if (!isGlide) {
      v.env.trigger(0.035 * cfg.attack, 0.25 * cfg.decay, 0.9, Math.min(cfg.release, art === 'staccato' ? 0.05 : cfg.release), sr);
    }
  } else if (!isGlide) {
    const isPercKey = sub === 'rhodes' || sub === 'wurlitzer';
    const attS = (isPercKey ? 0.0025 : sub === 'pipe_organ' ? 0.028 : sub === 'mellotron' ? 0.055 : 0.006) * cfg.attack;
    const decS = (isPercKey ? mdlNum(raw.ring_s, 1.9, 0.3, 5.0) : 0.2) * v.eng.dampMul;
    const sus = isPercKey ? (art === 'staccato' ? 0 : 0.14) : (art === 'staccato' ? 0 : 0.92);
    const relS = Math.min(cfg.release, art === 'staccato' ? 0.04 : cfg.release);
    v.env.trigger(attS, decS, sus, relS, sr);
  }
}

function mdlRenderKeyboard(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  const sub = e.sub;
  const invSr = 1 / sr;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const art = v.articulation;

  // Release click on harpsichord jack / clavinet damper
  if (v.released && e.relClick > 0 && !e.relClickFired) {
    e.relClickFired = true;
    e.relClickT = 0.009;
  }

  if (sub === 'piano' || sub === 'harpsichord' || sub === 'clavinet' || sub === 'celesta') {
    const n = v.modeCount;
    const hasUni = e.unisonCents > 0.1;
    const relDamp = v.released ? Math.exp(-4.5 / (Math.max(0.025, cfg.release) * sr)) : 1.0;

    // Update partial rotations if gliding/vibrato moved hz
    if (Math.abs(hz - e.baseHz) > 0.08) {
      e.baseHz = hz;
      const uniMul = hasUni ? Math.pow(2, e.unisonCents / 1200) : 1;
      for (let m = 0; m < n; m++) {
        const f = clamp(hz * v.mRatio[m], 25, sr * 0.45);
        const w = (TAU * f) / sr;
        v.mCos[m] = Math.cos(w);
        v.mSin[m] = Math.sin(w);
        if (hasUni) {
          const w2 = (TAU * clamp(f * uniMul, 25, sr * 0.45)) / sr;
          v.mCos2[m] = Math.cos(w2);
          v.mSin2[m] = Math.sin(w2);
        }
      }
    }

    for (let i = 0; i < count; i++) {
      const t = v.elapsed;
      const env = v.env.next();
      let sig = 0;
      let side = 0;
      for (let m = 0; m < n; m++) {
        const dec = v.mDec[m] * relDamp;
        const nr = dec * (v.mRe[m] * v.mCos[m] - v.mIm[m] * v.mSin[m]);
        const ni = dec * (v.mRe[m] * v.mSin[m] + v.mIm[m] * v.mCos[m]);
        v.mRe[m] = nr;
        v.mIm[m] = ni;
        sig += nr;
        if (hasUni) {
          const nr2 = dec * (v.mRe2[m] * v.mCos2[m] - v.mIm2[m] * v.mSin2[m]);
          const ni2 = dec * (v.mRe2[m] * v.mSin2[m] + v.mIm2[m] * v.mCos2[m]);
          v.mRe2[m] = nr2;
          v.mIm2[m] = ni2;
          sig += nr2 * 0.75;
          side += (nr - nr2) * 0.35;
        }
      }

      // Hammer / quill / rubber-tip strike thump
      if (t < 0.015) {
        const hVel = sub === 'harpsichord' ? 0.85 : tv;
        const thump = v.rng.nextBipolar() * Math.exp(-t / 0.0028) * e.hammerHard * (0.14 + 0.25 * hVel);
        sig += thump;
      }

      // Release jack/damper click
      if (e.relClickT > 0) {
        sig += v.rng.nextBipolar() * (e.relClickT / 0.009) * e.relClick * 0.28;
        e.relClickT -= invSr;
      }

      // Wooden soundboard resonance
      if (e.boardMix > 0.01) {
        const b1 = v.fltA.bpNorm(sig);
        const b2 = v.fltB.bpNorm(sig);
        sig = sig * (1 - e.boardMix * 0.45) + (b1 * 0.6 + b2 * 0.45) * e.boardMix;
      }

      const g = env;
      outL[i] = sig * g * 0.62 + side * g * v.width;
      outR[i] = sig * g * 0.62 - side * g * v.width;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'rhodes' || sub === 'wurlitzer') {
    const isWurli = sub === 'wurlitzer';
    for (let i = 0; i < count; i++) {
      const t = v.elapsed;
      const env = v.env.next();
      const fNow = art === 'harmonics' ? hz * 2 : hz;
      const dt = clamp(fNow * invSr, 0, 0.44);
      const p = v.phases[0];
      const pBell = v.phases[1];

      const s1 = Math.sin(p * TAU);
      const s2 = Math.sin(p * 2 * TAU);
      const s3 = Math.sin(p * 3 * TAU);
      const s5 = Math.sin(p * 5 * TAU);
      const bellEnv = Math.exp(-t / e.bellDecay);
      const bell = Math.sin(pBell * TAU) * bellEnv * e.bellAmt * (0.4 + 0.9 * tv);

      let sig;
      if (isWurli) {
        // Wurlitzer struck metal reed: rich odd/midrange + gritty asymmetric bark on hard notes.
        const reed = s1 * 0.72 + s2 * (0.28 + 0.25 * tv) + s3 * (0.24 + 0.35 * tv) + s5 * 0.14 * tv + bell * 0.55;
        const bark = 1.1 + e.barkDrive * tv * tv * (0.4 + 0.6 * Math.exp(-t / 0.28));
        const asym = Math.tanh((reed + 0.16 * tv) * bark) - Math.tanh(0.16 * tv * bark);
        sig = asym * 0.9;
      } else {
        // Rhodes tine-and-tonebar: pure warm sine sustain, glassy bell attack, gentle bark only when hit hard.
        const body = s1 * 0.88 + s2 * (0.14 + 0.12 * tv * Math.exp(-t / 0.35)) + s3 * 0.06 * tv * Math.exp(-t / 0.2);
        const drv = 1.0 + e.barkDrive * Math.max(0, tv - 0.55) * 1.6;
        sig = Math.tanh((body + bell * 0.45) * drv) / Math.tanh(drv);
      }

      // Gentle built-in stereo auto-pan / tremolo for Rhodes warmth
      const panMod = isWurli ? 0 : Math.sin(t * TAU * 4.2) * 0.18 * v.width;
      v.phases[0] = wrap01(p + dt);
      v.phases[1] = wrap01(pBell + clamp(fNow * e.bellRatio * invSr, 0, 0.47));
      sig = v.fltC.lp(sig) * env;
      outL[i] = sig * (1 - panMod);
      outR[i] = sig * (1 + panMod);
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'hammond' || sub === 'pipe_organ') {
    const db = e.drawbars;
    const isHammond = sub === 'hammond';
    for (let i = 0; i < count; i++) {
      const t = v.elapsed;
      const env = v.env.next();
      let sum = 0;
      let normW = 0;
      const fBase = art === 'harmonics' ? hz * 2 : hz;
      for (let d = 0; d < 9; d++) {
        const lvl = mdlNum(db[d], 0, 0, 1);
        if (lvl <= 0.001) continue;
        const f = fBase * MDL_HAMMOND_RATIOS[d];
        if (f >= sr * 0.45) continue;
        v.phases[d] = wrap01(v.phases[d] + f * invSr);
        let w = Math.sin(v.phases[d] * TAU);
        if (!isHammond) {
          // Organ flue pipe has slight odd harmonic warmth compared to pure tonewheel sine
          w = w * 0.85 + Math.sin(v.phases[d] * 3 * TAU) * 0.15;
        }
        sum += w * lvl;
        normW += lvl;
      }
      let sig = normW > 0 ? sum / (0.65 + 0.55 * normW) : 0;

      // Hammond key-click & percussion 2nd/3rd harmonic ping
      if (isHammond) {
        if (e.keyClick > 0 && t < 0.004) {
          sig += v.rng.nextBipolar() * (1 - t / 0.004) * e.keyClick * 0.35;
        }
        if (e.percHarm > 0 && t < 0.25) {
          const pIdx = Math.min(8, e.percHarm);
          sig += Math.sin(v.phases[pIdx] * TAU) * Math.exp(-t / 0.055) * 0.38;
        }
      } else if (e.chiffAmt > 0 && t < 0.065) {
        // Pipe organ air chiff transient
        const chiff = v.fltB.bp(v.rng.nextBipolar()) * Math.exp(-t / 0.018) * e.chiffAmt * 0.5;
        sig += chiff;
      }

      sig = v.fltC.lp(sig) * env;
      outL[i] = sig;
      outR[i] = sig;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'mellotron') {
    for (let i = 0; i < count; i++) {
      const t = v.elapsed;
      const env = v.env.next();
      // Authentic ~8 s tape strip runs out with a quick mechanical stop
      const tapeAlive = t < e.tapeCutoffS ? 1 : Math.max(0, 1 - (t - e.tapeCutoffS) / 0.03);
      // Tape wow (0.8 Hz) + flutter (6.4 Hz)
      const wow = 1 + e.wowDepth * (0.65 * Math.sin(t * TAU * 0.82) + 0.35 * Math.sin(t * TAU * 6.4));
      const fNow = (art === 'harmonics' ? hz * 2 : hz) * wow;
      const dt = clamp(fNow * invSr, 0, 0.44);
      const p = v.phases[0];
      const p2 = v.phases[1];
      const saw = 2 * p - 1 - polyBlep(p, dt);
      const tri = 1 - 4 * Math.abs(p2 - 0.5);
      // Lo-fi tape choir/flute/strings blend + tape hiss + warm saturation
      const rawSig = saw * 0.42 + tri * 0.48 + Math.sin(p * 2 * TAU) * 0.18 + v.rng.nextBipolar() * 0.035;
      const sat = Math.tanh(rawSig * 1.75) * 0.75;
      const shaped = v.fltC.lp(v.fltD.hp(sat)) + v.fltB.bpNorm(sat) * 0.35;
      v.phases[0] = wrap01(p + dt);
      v.phases[1] = wrap01(p2 + dt * 1.003);
      const out = shaped * env * tapeAlive;
      outL[i] = out;
      outR[i] = out;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'ondes') {
    for (let i = 0; i < count; i++) {
      const env = v.env.next();
      const fNow = art === 'harmonics' ? hz * 2 : hz;
      const dt = clamp(fNow * invSr, 0, 0.44);
      const p = v.phases[0];
      const core = Math.sin(p * TAU) * 0.7 + (1 - 4 * Math.abs(p - 0.5)) * 0.3 + Math.sin(p * 3 * TAU) * 0.14;
      v.phases[0] = wrap01(p + dt);
      // Metallic gong/palme diffuser shimmer
      let diff = 0;
      const drv = core * 0.008 * e.diffuserMix;
      for (let m = 0; m < 4; m++) {
        const nr = v.mDec[m] * (v.mRe[m] * v.mCos[m] - v.mIm[m] * v.mSin[m]) + drv;
        const ni = v.mDec[m] * (v.mRe[m] * v.mSin[m] + v.mIm[m] * v.mCos[m]);
        v.mRe[m] = nr;
        v.mIm[m] = ni;
        diff += nr;
      }
      const sig = (core * 0.8 + diff * 0.55) * env;
      outL[i] = sig + diff * 0.25 * env * v.width;
      outR[i] = sig - diff * 0.25 * env * v.width;
      v.elapsed += invSr;
    }
    return;
  }

  // Trautonium: subharmonic mixture (f0, f0/2, f0/3) + vocal-formant sawtooth
  for (let i = 0; i < count; i++) {
    const env = v.env.next();
    const fNow = art === 'harmonics' ? hz * 2 : hz;
    const dt0 = clamp(fNow * invSr, 0, 0.44);
    const dt1 = clamp((fNow * 0.5) * invSr, 0, 0.44);
    const dt2 = clamp((fNow * e.subharmRatio) * invSr, 0, 0.44);
    const s0 = 2 * v.phases[0] - 1 - polyBlep(v.phases[0], dt0);
    const s1 = 2 * v.phases[1] - 1 - polyBlep(v.phases[1], dt1);
    const s2 = 2 * v.phases[2] - 1 - polyBlep(v.phases[2], dt2);
    v.phases[0] = wrap01(v.phases[0] + dt0);
    v.phases[1] = wrap01(v.phases[1] + dt1);
    v.phases[2] = wrap01(v.phases[2] + dt2);
    const rawSig = s0 * 0.55 + s1 * 0.35 + s2 * 0.25;
    const f1 = v.fltA.bpNorm(rawSig);
    const f2 = v.fltB.bpNorm(rawSig);
    const sig = v.fltC.lp(rawSig * 0.35 + f1 * 0.5 + f2 * 0.45) * env;
    outL[i] = sig;
    outR[i] = sig;
    v.elapsed += invSr;
  }
}

// ============================================================================
// Engine 9: Electronic Core Synths, 808 Boom, 909 Kit & Acoustic Drum Kit
// ============================================================================

function mdlInitElectronic(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  const sub = mdlStr(raw.sub, 'saw'); // sine|saw|square_pwm|triangle|fm_epiano|fm_bell|acid_303|reese|supersaw|white_noise|pink_noise|vinyl_noise|wavetable|theremin|kick_808|kit_909|kit_acoustic
  const art = v.articulation;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;

  v.eng = {
    sub,
    cutoff: mdlNum(raw.cutoff_hz, 6500, 80, 18000),
    resonance: mdlNum(raw.resonance, 1.0, 0.5, 16),
    envMod: mdlNum(raw.env_mod, 0, 0, 8000),
    pwmRate: mdlNum(raw.pwm_rate, 1.4, 0.05, 12),
    pwmDepth: mdlNum(raw.pwm_depth, 0.28, 0, 0.42),
    detuneSpread: mdlNum(raw.detune_spread, 22, 0, 80),
    modRatio: mdlNum(raw.mod_ratio, 14, 0.5, 20),
    modIndex: mdlNum(raw.mod_index, 2.2, 0, 12),
    modDecay: mdlNum(raw.mod_decay, 0.35, 0.02, 4.0) * cfg.decay,
    drive: mdlNum(raw.drive, 1.0, 0.5, 8.0),
    pinkB0: 0, pinkB1: 0, pinkB2: 0, pinkB3: 0,
    prevMod: 0,
    ctrlCnt: 0,
    kitMode: 0,
  };

  if (sub === 'kit_909' && !isGlide) {
    // Reuse dsp.js renderDrumHit with TR-909 punchy parameters mapped via General MIDI notes!
    const p = Math.round(v.pitch);
    const gm909 = {
      35: { kind: 'kick', tune: -2, decay: 1.05, tone: 0.45, snap: 0.78 },
      36: { kind: 'kick', tune: 0, decay: 0.95, tone: 0.55, snap: 0.85 },
      37: { kind: 'rim', tune: 1, decay: 0.75, tone: 0.7, snap: 0.8 },
      38: { kind: 'snare', tune: 1, decay: 0.95, tone: 0.65, snap: 0.85 },
      39: { kind: 'clap', tune: 0, decay: 1.0, tone: 0.62, snap: 0.75 },
      40: { kind: 'snare', tune: 3, decay: 0.85, tone: 0.72, snap: 0.9 },
      41: { kind: 'low_tom', tune: -1, decay: 1.1, tone: 0.5, snap: 0.6 },
      42: { kind: 'closed_hat', tune: 2, decay: 0.85, tone: 0.72, snap: 0.8 },
      44: { kind: 'closed_hat', tune: 1, decay: 0.7, tone: 0.68, snap: 0.7 },
      45: { kind: 'mid_tom', tune: 0, decay: 1.0, tone: 0.55, snap: 0.6 },
      46: { kind: 'open_hat', tune: 2, decay: 1.15, tone: 0.75, snap: 0.8 },
      48: { kind: 'high_tom', tune: 1, decay: 0.9, tone: 0.6, snap: 0.65 },
      49: { kind: 'crash', tune: 1, decay: 1.25, tone: 0.68, snap: 0.7 },
      51: { kind: 'ride', tune: 0, decay: 1.1, tone: 0.62, snap: 0.6 },
    };
    const fallbackOrder = [36, 38, 42, 46, 39, 41, 45, 48, 49, 51, 37];
    const preset = gm909[p] || gm909[fallbackOrder[p % fallbackOrder.length]];
    const hitSeed = (v.rng.nextU32() ^ (p * 2654435761)) >>> 0;
    v.sampleBuf = renderDrumHit({
      ...preset,
      decay: clamp(preset.decay * cfg.decay * (art === 'staccato' ? 0.35 : 1), 0.08, 3.5),
      tone: clamp(preset.tone * (0.65 + 0.7 * cfg.brightness), 0, 1),
      snap: clamp(preset.snap * (0.55 + 0.65 * tv), 0, 1),
    }, sr, hitSeed);
    v.samplePos = 0;
    v.env.trigger(0.0008, v.sampleBuf.length / sr + 0.05, 0, 0.06, sr);
    return;
  }

  if (sub === 'kit_acoustic' && !isGlide) {
    // General MIDI acoustic drum kit with multi-modal shells, natural snare wires & bronze cymbals.
    const p = Math.round(v.pitch);
    const gmAc = {
      35: 0, 36: 0, // acoustic kick
      37: 7, // cross-stick / rim
      38: 1, 40: 1, // acoustic wood snare
      39: 8, // clap
      41: 4, 43: 4, // floor tom
      42: 2, 44: 2, // closed hi-hat
      45: 5, 47: 5, // mid tom
      46: 3, // open hi-hat
      48: 6, 50: 6, // high tom
      49: 9, 57: 9, // crash cymbal
      51: 10, 59: 10, // ride cymbal
    };
    const fallbackOrder = [0, 1, 2, 3, 4, 5, 6, 9, 10, 7, 8];
    v.eng.kitMode = gmAc[p] !== undefined ? gmAc[p] : fallbackOrder[p % fallbackOrder.length];
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.phases.fill(0);
    v.fltA.set(1900, 1.2, sr); // snare wires
    v.fltB.set(6800, 1.0, sr); // hat/cymbal metallic band
    v.fltC.set(3400, 1.4, sr); // crash wash
    const durMap = [0.42, 0.38, 0.09, 0.55, 0.55, 0.45, 0.38, 0.12, 0.32, 1.6, 1.1];
    const d = durMap[v.eng.kitMode] * cfg.decay * (art === 'staccato' ? 0.35 : 1);
    v.env.trigger(0.0008, d, 0, Math.min(cfg.release, 0.18), sr);
    return;
  }

  v.fltA.set(clamp(v.eng.cutoff * (0.4 + 0.9 * cfg.brightness), 80, sr * 0.44), v.eng.resonance, sr);
  v.fltB.set(clamp(v.eng.cutoff * (0.4 + 0.9 * cfg.brightness), 80, sr * 0.44), v.eng.resonance, sr);

  if (!isGlide) {
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.phases.fill(0);
    // Deterministic staggered initial phases for unison saws so attack is lush without huge DC spike
    for (let k = 1; k < 7; k++) v.phases[k] = v.rng.nextFloat();

    const isPerc = sub === 'fm_epiano' || sub === 'fm_bell' || sub === 'kick_808';
    const attS = (sub === 'wavetable' ? 0.18 : sub === 'theremin' ? 0.065 : sub === 'kick_808' ? 0.0012 : 0.004) * cfg.attack;
    const decS = (isPerc ? mdlNum(raw.ring_s, 1.35, 0.15, 5.0) : mdlNum(raw.amp_decay, 0.25, 0.04, 3.0)) * cfg.decay * (art === 'staccato' ? 0.2 : 1);
    const sus = isPerc || art === 'staccato' ? (sub === 'fm_epiano' && art !== 'staccato' ? 0.25 : 0) : mdlNum(raw.sustain, 0.85, 0, 1);
    const relS = Math.min(cfg.release, art === 'staccato' ? 0.04 : cfg.release);
    v.env.trigger(attS, decS, sus, relS, sr);
    v.env2.trigger(0.002, mdlNum(raw.flt_decay, 0.18, 0.02, 2.0) * cfg.decay, mdlNum(raw.flt_sustain, 0.1, 0, 1), relS, sr);
  } else if (sub === 'acid_303') {
    // Accent/slide on 303 keeps amplitude continuous without re-triggering attack
  }
}

function mdlRenderElectronic(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  const sub = e.sub;
  const invSr = 1 / sr;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;
  const art = v.articulation;
  const fNote = art === 'harmonics' ? hz * 2 : hz;

  if (sub === 'kit_909') {
    const sb = v.sampleBuf;
    const len = sb ? sb.length : 0;
    for (let i = 0; i < count; i++) {
      const env = v.env.next();
      let s = 0;
      if (v.samplePos < len) {
        s = sb[v.samplePos++];
        if (v.released) s *= env;
      } else {
        v.env.stage = 0;
      }
      outL[i] = s * 0.92;
      outR[i] = s * 0.92;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'kit_acoustic') {
    const km = e.kitMode;
    const cRatios = [263, 391, 527, 683, 887, 1171];
    for (let i = 0; i < count; i++) {
      const t = v.elapsed;
      const env = v.env.next();
      let sig = 0;
      if (km === 0) {
        // Acoustic kick: wooden beater knock + natural resonant shell drop
        const f = 52 + 118 * Math.exp(-t / 0.022);
        v.phases[0] = wrap01(v.phases[0] + f * invSr);
        const shell = Math.sin(v.phases[0] * TAU) * Math.exp(-t / (0.14 * cfg.decay));
        const beater = v.fltA.bp(v.rng.nextBipolar()) * Math.exp(-t / 0.005) * (0.45 + 0.5 * tv);
        sig = Math.tanh((shell * 1.2 + beater * 0.85) * 1.15);
      } else if (km === 1) {
        // Acoustic snare: dual drumhead modes + natural brass snare wire rattle
        const f1 = 185 + 95 * Math.exp(-t / 0.014);
        v.phases[0] = wrap01(v.phases[0] + f1 * invSr);
        v.phases[1] = wrap01(v.phases[1] + f1 * 1.59 * invSr);
        const head = (Math.sin(v.phases[0] * TAU) * 0.72 + Math.sin(v.phases[1] * TAU) * 0.38) * Math.exp(-t / (0.072 * cfg.decay));
        const wire = (v.fltA.hp(v.rng.nextBipolar()) * 0.7 + v.fltC.bpNorm(v.rng.nextBipolar()) * 0.45) * Math.exp(-t / (0.125 * cfg.decay));
        sig = Math.tanh((head * 0.78 + wire * (0.65 + 0.55 * tv)) * 1.15);
      } else if (km === 2 || km === 3) {
        // Acoustic bronze hi-hat (closed / open)
        const tau = (km === 3 ? 0.24 : 0.032) * cfg.decay;
        let met = 0;
        for (let j = 0; j < 6; j++) {
          v.phases[j] = wrap01(v.phases[j] + cRatios[j] * 1.45 * invSr);
          met += Math.sin(v.phases[j] * TAU) + (v.phases[j] < 0.5 ? 0.4 : -0.4);
        }
        const rawN = met * 0.12 + v.rng.nextBipolar() * 0.55;
        sig = v.fltB.hp(rawN) * Math.exp(-t / tau) * 1.1;
      } else if (km === 4 || km === 5 || km === 6) {
        // Acoustic toms (floor / mid / high)
        const base = km === 4 ? 76 : km === 5 ? 114 : 162;
        const f = base * (1 + 0.55 * Math.exp(-t / 0.038));
        v.phases[0] = wrap01(v.phases[0] + f * invSr);
        v.phases[1] = wrap01(v.phases[1] + f * 1.58 * invSr);
        const head = (Math.sin(v.phases[0] * TAU) * 0.82 + Math.sin(v.phases[1] * TAU) * 0.28) * Math.exp(-t / (0.19 * cfg.decay));
        const stick = v.fltA.bp(v.rng.nextBipolar()) * Math.exp(-t / 0.005) * 0.35;
        sig = Math.tanh((head + stick) * 1.15);
      } else if (km === 7) {
        // Wood rim / cross-stick
        v.phases[0] = wrap01(v.phases[0] + 490 * invSr);
        v.phases[1] = wrap01(v.phases[1] + 1540 * invSr);
        sig = (Math.sin(v.phases[0] * TAU) * 0.5 + Math.sin(v.phases[1] * TAU) * 0.5 + v.rng.nextBipolar() * 0.35) * Math.exp(-t / 0.022);
      } else if (km === 8) {
        // Hand clap
        let b = Math.exp(-t / 0.007);
        if (t > 0.011) b += Math.exp(-(t - 0.011) / 0.007);
        if (t > 0.023) b += Math.exp(-(t - 0.023) / 0.008) + Math.exp(-(t - 0.023) / (0.09 * cfg.decay)) * 0.7;
        sig = v.fltA.bpNorm(v.rng.nextBipolar()) * b * 0.65;
      } else {
        // Acoustic bronze crash / ride cymbal
        const isCrash = km === 9;
        const tau = (isCrash ? 0.62 : 0.42) * cfg.decay;
        let met = 0;
        for (let j = 0; j < 6; j++) {
          v.phases[j] = wrap01(v.phases[j] + cRatios[j] * (isCrash ? 1.12 : 1.38) * invSr);
          met += Math.sin(v.phases[j] * TAU);
        }
        let ping = 0;
        if (!isCrash) {
          v.phases[6] = wrap01(v.phases[6] + 1140 * invSr);
          ping = Math.sin(v.phases[6] * TAU) * Math.exp(-t / 0.08) * 0.38;
        }
        const wash = v.fltC.hp(met * 0.16 + v.rng.nextBipolar() * 0.48) * Math.exp(-t / tau);
        sig = (wash + ping) * 0.95;
      }
      if (v.released) sig *= env;
      outL[i] = sig;
      outR[i] = sig;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'kick_808') {
    // Pitched 808 sub-boom: pitch drops quickly into the played note's fundamental!
    const targetHz = fNote > 180 ? fNote * 0.25 : fNote; // keeps booming bass range even on C4
    for (let i = 0; i < count; i++) {
      const t = v.elapsed;
      const env = v.env.next();
      const f = targetHz * (1 + 2.4 * Math.exp(-t / 0.024));
      v.phases[0] = wrap01(v.phases[0] + clamp(f * invSr, 0, 0.45));
      const body = Math.sin(v.phases[0] * TAU);
      const click = Math.exp(-t / 0.0022) * 0.32 * (0.4 + 0.8 * tv);
      const sig = Math.tanh((body + click) * (1.2 + 0.55 * tv)) * env;
      outL[i] = sig;
      outR[i] = sig;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'sine' || sub === 'triangle' || sub === 'theremin') {
    for (let i = 0; i < count; i++) {
      const env = v.env.next();
      const dt = clamp(fNote * invSr, 0, 0.45);
      const p = v.phases[0];
      let sig;
      if (sub === 'sine') {
        sig = Math.sin(p * TAU);
      } else if (sub === 'triangle') {
        const tri = 1 - 4 * Math.abs(p - 0.5);
        sig = clamp(tri + 8 * polyBlamp(p, dt) - 8 * polyBlamp(wrap01(p - 0.5), dt), -1, 1);
      } else {
        // Theremin: pure sine/triangle blend with subtle electromagnetic harmonic bloom
        const tri = 1 - 4 * Math.abs(p - 0.5);
        sig = Math.sin(p * TAU) * 0.74 + tri * 0.26 + Math.sin(p * 2 * TAU) * 0.05 * tv;
      }
      v.phases[0] = wrap01(p + dt);
      outL[i] = sig * env;
      outR[i] = sig * env;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'saw' || sub === 'square_pwm') {
    for (let i = 0; i < count; i++) {
      const t = v.elapsed;
      const env = v.env.next();
      const dt = clamp(fNote * invSr, 0, 0.45);
      const p = v.phases[0];
      let sig;
      if (sub === 'saw') {
        sig = 2 * p - 1 - polyBlep(p, dt);
      } else {
        const pw = clamp(0.5 + e.pwmDepth * Math.sin(t * TAU * e.pwmRate), 0.08, 0.92);
        sig = (p < pw ? 1 : -1) + polyBlep(p, dt) - polyBlep(wrap01(p - pw), dt);
      }
      v.phases[0] = wrap01(p + dt);
      sig = v.fltA.lp(sig) * env;
      outL[i] = sig;
      outR[i] = sig;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'fm_epiano' || sub === 'fm_bell') {
    const isBell = sub === 'fm_bell';
    for (let i = 0; i < count; i++) {
      const t = v.elapsed;
      const env = v.env.next();
      const modEnv = Math.exp(-t / e.modDecay);
      const dtC = clamp(fNote * invSr, 0, 0.45);
      const dtM = clamp(fNote * e.modRatio * invSr, 0, 0.45);
      const modSig = Math.sin((v.phases[1] + e.prevMod * 0.06) * TAU);
      e.prevMod = modSig;
      const idx = e.modIndex * (0.45 + 0.85 * tv) * modEnv;
      let sig = Math.sin((v.phases[0] + (modSig * idx) / TAU) * TAU);
      if (!isBell) {
        // Layer a 1:1 warm body operator alongside the 1:14 glassy tine
        const bodyMod = Math.sin(v.phases[2] * TAU) * Math.exp(-t / (0.65 * cfg.decay)) * (0.8 + 0.9 * tv);
        const bodyCar = Math.sin((v.phases[0] + bodyMod / TAU) * TAU);
        sig = sig * 0.42 + bodyCar * 0.68;
        v.phases[2] = wrap01(v.phases[2] + dtC);
      } else {
        // Secondary inharmonic DX bell shimmer operator
        const sh = Math.sin(v.phases[2] * TAU) * Math.exp(-t / (e.modDecay * 1.4)) * 0.28;
        sig = sig * 0.82 + sh;
        v.phases[2] = wrap01(v.phases[2] + clamp(fNote * 2.76 * invSr, 0, 0.45));
      }
      v.phases[0] = wrap01(v.phases[0] + dtC);
      v.phases[1] = wrap01(v.phases[1] + dtM);
      outL[i] = sig * env;
      outR[i] = sig * env;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'acid_303') {
    // Classic TB-303 squelch: steep 24 dB/oct resonant sweep + accent drive + slide.
    const accent = tv > 0.78 ? 1.55 : 1.0;
    for (let i = 0; i < count; i++) {
      const env = v.env.next();
      const fEnv = v.env2.next();
      if (e.ctrlCnt-- <= 0) {
        e.ctrlCnt = MDL_CTRL_STEP;
        const fc = clamp((e.cutoff * 0.35 + e.envMod * fEnv * fEnv * accent) * (0.5 + 0.9 * cfg.brightness), 90, sr * 0.43);
        const q = clamp(e.resonance * (accent > 1 ? 1.25 : 1.0), 0.7, 14);
        v.fltA.set(fc, q, sr);
        v.fltB.set(fc, Math.max(0.75, q * 0.65), sr);
      }
      const dt = clamp(fNote * invSr, 0, 0.45);
      const p = v.phases[0];
      const saw = 2 * p - 1 - polyBlep(p, dt);
      v.phases[0] = wrap01(p + dt);
      let sig = v.fltB.lp(v.fltA.lp(saw));
      sig = Math.tanh(sig * e.drive * accent) * env;
      outL[i] = sig;
      outR[i] = sig;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'reese' || sub === 'supersaw') {
    const isSuper = sub === 'supersaw';
    const nOsc = isSuper ? 7 : 4;
    const spread = e.detuneSpread;
    const reeseDet = [-1.0, -0.35, 0.35, 1.0];
    const reesePan = [-0.6, -0.2, 0.2, 0.6];
    const norm = 1 / Math.sqrt(nOsc);

    for (let i = 0; i < count; i++) {
      const env = v.env.next();
      let accL = 0;
      let accR = 0;
      for (let k = 0; k < nOsc; k++) {
        const cents = isSuper ? MDL_SUPERSAW_DETUNES[k] * spread * 6.5 : reeseDet[k] * spread;
        const dt = clamp(fNote * Math.pow(2, cents / 1200) * invSr, 0, 0.45);
        const p = v.phases[k];
        const s = 2 * p - 1 - polyBlep(p, dt);
        v.phases[k] = wrap01(p + dt);
        const panK = (isSuper ? MDL_SUPERSAW_PANS[k] : reesePan[k]) * v.width;
        accL += s * (1 - panK * 0.5);
        accR += s * (1 + panK * 0.5);
      }
      let l = v.fltA.lp(accL * norm);
      let r = v.fltB.lp(accR * norm);
      if (!isSuper) {
        l = Math.tanh(l * e.drive);
        r = Math.tanh(r * e.drive);
      }
      outL[i] = l * env;
      outR[i] = r * env;
      v.elapsed += invSr;
    }
    return;
  }

  if (sub === 'white_noise' || sub === 'pink_noise' || sub === 'vinyl_noise') {
    // Playable noise: MIDI pitch tunes a resonant filter across the spectrum!
    if (e.ctrlCnt <= 0) {
      const fc = clamp(fNote * 3.2, 120, sr * 0.43);
      v.fltA.set(fc, sub === 'vinyl_noise' ? 1.8 : 2.6, sr);
      e.ctrlCnt = 1;
    }
    for (let i = 0; i < count; i++) {
      const env = v.env.next();
      const w = v.rng.nextBipolar();
      let n = w;
      if (sub === 'pink_noise' || sub === 'vinyl_noise') {
        e.pinkB0 = 0.997 * e.pinkB0 + w * 0.06;
        e.pinkB1 = 0.985 * e.pinkB1 + w * 0.12;
        e.pinkB2 = 0.94 * e.pinkB2 + w * 0.24;
        e.pinkB3 = 0.72 * e.pinkB3 + w * 0.42;
        n = (e.pinkB0 + e.pinkB1 + e.pinkB2 + e.pinkB3) * 0.45;
      }
      let sig = sub === 'vinyl_noise'
        ? v.fltA.lp(n) * 0.7 + (v.rng.nextFloat() < 0.0008 ? v.rng.nextBipolar() * 1.4 : 0)
        : (v.fltA.bpNorm(n) * 0.72 + n * 0.28);
      sig = mdlSoftClip(sig * 1.2) * env;
      outL[i] = sig;
      outR[i] = sig;
      v.elapsed += invSr;
    }
    return;
  }

  // Wavetable Digital Pad: smoothly morphs across 4 harmonic frames (glass -> metallic -> vocal -> bright)
  for (let i = 0; i < count; i++) {
    const t = v.elapsed;
    const env = v.env.next();
    const morph = 0.5 + 0.5 * Math.sin(t * TAU * 0.35);
    const dtL = clamp(fNote * 0.9965 * invSr, 0, 0.45);
    const dtR = clamp(fNote * 1.0035 * invSr, 0, 0.45);
    const pL = v.phases[0];
    const pR = v.phases[1];

    const wt = (p) => {
      const f1 = Math.sin(p * TAU) * 0.75 + Math.sin(p * 2 * TAU) * 0.25;
      const f2 = Math.sin(p * TAU) * 0.4 + Math.sin(p * 3 * TAU) * 0.38 + Math.sin(p * 5 * TAU) * 0.24;
      const f3 = Math.sin(p * 2 * TAU) * 0.45 + Math.sin(p * 4 * TAU) * 0.32 + Math.sin(p * 7 * TAU) * 0.22;
      return f1 * (1 - morph) + (f2 * 0.6 + f3 * 0.4) * morph;
    };
    const sL = v.fltA.lp(wt(pL));
    const sR = v.fltB.lp(wt(pR));
    v.phases[0] = wrap01(pL + dtL);
    v.phases[1] = wrap01(pR + dtR);
    outL[i] = sL * env;
    outR[i] = sR * env;
    v.elapsed += invSr;
  }
}

// ============================================================================
// Engine 10: PhISEM Particle Shakers, Guiro, Rainstick & Bullroarer
// ============================================================================

function mdlInitParticle(v, hz, cfg, sr, isGlide) {
  const raw = cfg.raw;
  const sub = mdlStr(raw.sub, 'shaker'); // shaker | guiro | rainstick | bullroarer
  const art = v.articulation;
  const fScale = v.formantScale * Math.pow(hz / 261.63, 0.35);

  const f1 = clamp(mdlNum(raw.res_f1, 2400, 120, 11000) * fScale, 90, sr * 0.44);
  const f2 = clamp(mdlNum(raw.res_f2, 5200, 220, 13000) * fScale, 150, sr * 0.44);
  v.fltA.set(f1, mdlNum(raw.res_q1, 3.5, 0.7, 16), sr);
  v.fltB.set(f2, mdlNum(raw.res_q2, 4.2, 0.7, 16), sr);
  v.fltC.set(clamp(mdlNum(raw.res_f3, 700, 80, 5000) * fScale, 60, sr * 0.42), 2.2, sr);

  if (!isGlide) {
    v.fltA.reset();
    v.fltB.reset();
    v.fltC.reset();
    v.phases.fill(0);

    const durS = mdlNum(raw.shake_s, 0.45, 0.08, 4.0) * cfg.decay * (art === 'staccato' ? 0.25 : 1);
    const attS = mdlNum(raw.shake_attack, 0.015, 0.002, 0.35) * cfg.attack;
    const sus = sub === 'bullroarer' || sub === 'rainstick' ? (art === 'staccato' ? 0 : 0.85) : 0;
    const relS = Math.min(cfg.release, art === 'staccato' ? 0.04 : cfg.release);
    v.env.trigger(attS, durS, sus, relS, sr);
  }

  v.eng = {
    sub,
    density: mdlNum(raw.density, 0.14, 0.005, 0.85),
    gourdMix: mdlNum(raw.gourd_mix, 0.25, 0, 1),
    ridgeRate: mdlNum(raw.ridge_rate, 44, 12, 95),
    ridgeAccum: 0,
    roarRate: mdlNum(raw.roar_rate, 5.2, 1.5, 16),
    grainEnergy: 1.0,
    ctrlCnt: 0,
  };
}

function mdlRenderParticle(v, hz, cfg, sr, count, outL, outR) {
  const e = v.eng;
  const sub = e.sub;
  const invSr = 1 / sr;
  const tv = v.velTimbreOn ? v.timbreVel : 0.75;

  for (let i = 0; i < count; i++) {
    const t = v.elapsed;
    const env = v.env.next();
    let sig = 0;

    if (sub === 'bullroarer') {
      // Whirled wooden slat aerodynamic roar: deep pulsing flutter tone + swirling wind noise
      const fBase = hz > 180 ? hz * 0.35 : hz;
      const pulseHz = e.roarRate * (0.75 + 0.55 * tv);
      const lfo = 0.5 + 0.5 * Math.sin(t * TAU * pulseHz);
      const fNow = fBase * (0.72 + 0.52 * lfo);
      const dt = clamp(fNow * invSr, 0, 0.4);
      const p = v.phases[0];
      const slat = Math.sin(p * TAU) * 0.65 + (2 * p - 1 - polyBlep(p, dt)) * 0.35;
      v.phases[0] = wrap01(p + dt);
      const wind = v.fltC.bpNorm(v.rng.nextBipolar()) * (0.45 + 0.75 * lfo);
      sig = Math.tanh((slat * (0.45 + 0.65 * lfo) + wind * 0.85) * 1.45) * env;
    } else if (sub === 'guiro') {
      // Notched gourd ratchet scrape: accelerating ridge impulses into woody gourd resonances
      const rate = e.ridgeRate * (0.75 + 0.6 * Math.sin(clamp(t * 2.5, 0, Math.PI)));
      e.ridgeAccum += rate * invSr;
      let imp = 0;
      if (e.ridgeAccum >= 1 && !v.released) {
        e.ridgeAccum -= 1;
        imp = (0.65 + 0.35 * v.rng.nextFloat()) * (v.rng.nextBipolar() > 0 ? 1 : -1) * 1.8;
      }
      const r1 = v.fltA.bpNorm(imp);
      const r2 = v.fltB.bpNorm(imp);
      const r3 = v.fltC.bpNorm(imp);
      sig = (r1 * 0.7 + r2 * 0.55 + r3 * 0.4) * env * 3.4;
    } else if (sub === 'rainstick') {
      // Cascading pebbles tumbling inside a hollow bamboo/cactus tube
      const prob = e.density * (0.6 + 0.6 * env);
      let imp = 0;
      if (v.rng.nextFloat() < prob) {
        imp = v.rng.nextBipolar() * (0.4 + 0.8 * v.rng.nextFloat());
      }
      const r1 = v.fltA.bpNorm(imp);
      const r2 = v.fltB.bpNorm(imp);
      const r3 = v.fltC.bpNorm(imp);
      sig = (r1 * 0.55 + r2 * 0.65 + r3 * 0.45 + imp * 0.25) * env * 1.1;
    } else {
      // PhISEM stochastic beaded/maraca shaker
      const prob = e.density * (0.55 + 0.75 * tv) * Math.max(0.15, env);
      let imp = 0;
      if (v.rng.nextFloat() < prob) {
        imp = v.rng.nextBipolar() * 1.4;
      }
      const r1 = v.fltA.bpNorm(imp);
      const r2 = v.fltB.bpNorm(imp);
      const g = v.fltC.bpNorm(imp) * e.gourdMix;
      sig = (r1 * 0.62 + r2 * 0.58 + g * 0.55) * env * 1.25;
    }

    outL[i] = sig;
    outR[i] = sig;
    v.elapsed += invSr;
  }
}

// ============================================================================
// Polyphonic Voice Manager & Public ModelSynth Class
// ============================================================================

function mdlInitEngineVoice(v, hz, cfg, sr, isGlide) {
  const m = cfg.model;
  if (m === 'plucked_string') mdlInitPlucked(v, hz, cfg, sr, isGlide);
  else if (m === 'bowed_string') mdlInitBowed(v, hz, cfg, sr, isGlide);
  else if (m === 'reed_wind') mdlInitReed(v, hz, cfg, sr, isGlide);
  else if (m === 'air_jet') mdlInitAirJet(v, hz, cfg, sr, isGlide);
  else if (m === 'lip_brass') mdlInitBrass(v, hz, cfg, sr, isGlide);
  else if (m === 'modal') mdlInitModal(v, hz, cfg, sr, isGlide);
  else if (m === 'formant_voice') mdlInitVoiceFormant(v, hz, cfg, sr, isGlide);
  else if (m === 'keyboard') mdlInitKeyboard(v, hz, cfg, sr, isGlide);
  else if (m === 'electronic') mdlInitElectronic(v, hz, cfg, sr, isGlide);
  else if (m === 'particle') mdlInitParticle(v, hz, cfg, sr, isGlide);
  else mdlInitPlucked(v, hz, cfg, sr, isGlide);
}

function mdlRenderEngineBlock(v, hz, cfg, sr, count, outL, outR) {
  const m = cfg.model;
  if (m === 'plucked_string') mdlRenderPlucked(v, hz, cfg, sr, count, outL, outR);
  else if (m === 'bowed_string') mdlRenderBowed(v, hz, cfg, sr, count, outL, outR);
  else if (m === 'reed_wind') mdlRenderReed(v, hz, cfg, sr, count, outL, outR);
  else if (m === 'air_jet') mdlRenderAirJet(v, hz, cfg, sr, count, outL, outR);
  else if (m === 'lip_brass') mdlRenderBrass(v, hz, cfg, sr, count, outL, outR);
  else if (m === 'modal') mdlRenderModal(v, hz, cfg, sr, count, outL, outR);
  else if (m === 'formant_voice') mdlRenderVoiceFormant(v, hz, cfg, sr, count, outL, outR);
  else if (m === 'keyboard') mdlRenderKeyboard(v, hz, cfg, sr, count, outL, outR);
  else if (m === 'electronic') mdlRenderElectronic(v, hz, cfg, sr, count, outL, outR);
  else if (m === 'particle') mdlRenderParticle(v, hz, cfg, sr, count, outL, outR);
  else mdlRenderPlucked(v, hz, cfg, sr, count, outL, outR);
}

export class ModelSynth {
  constructor(inst = {}, seed = 1, perf = {}) {
    this.cfg = mdlNormalizeConfig(inst, perf);
    this.baseSeed = ((Number(seed) >>> 0) || 1);
    this.ageCounter = 0;
    this.lastPitch = null;
    this.voices = Array.from({ length: MDL_MAX_VOICES }, () => mdlCreateVoiceSlot());
    // Reusable scratch block buffers (zero allocation during processStereoAdd)
    this.tmpL = new Float32Array(256);
    this.tmpR = new Float32Array(256);
  }

  activeVoices() {
    let n = 0;
    for (let i = 0; i < this.voices.length; i++) {
      if (this.voices[i].active) n++;
    }
    return n;
  }

  _selectVoiceSlot(pitch) {
    // 1. Free slot
    for (let i = 0; i < this.voices.length; i++) {
      if (!this.voices[i].active) return i;
    }
    // 2. Oldest released voice, then quietest/oldest active voice
    let bestIdx = 0;
    let bestRel = false;
    let bestLevel = Infinity;
    let bestAge = Infinity;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      const lvl = v.env.level;
      if (
        (v.released && !bestRel) ||
        (v.released === bestRel && lvl < bestLevel - 1e-4) ||
        (v.released === bestRel && Math.abs(lvl - bestLevel) <= 1e-4 && v.age < bestAge)
      ) {
        bestIdx = i;
        bestRel = v.released;
        bestLevel = lvl;
        bestAge = v.age;
      }
    }
    return bestIdx;
  }

  _findMonoGlideVoice() {
    let newest = null;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (v.active && !v.released) {
        if (!newest || v.age > newest.age) newest = v;
      }
    }
    return newest;
  }

  noteOn(pitch, vel = 0.85, pan = 0, sampleRate = 48000, noteOpts = {}) {
    const p = Number.isFinite(Number(pitch)) ? clamp(Number(pitch), 0, 127) : 60;
    const rawVel = Number.isFinite(Number(vel)) ? clamp(Number(vel), 0, 1) : 0.85;
    if (rawVel <= 0) {
      this.noteOff(p);
      return;
    }

    const sr = clamp(Number(sampleRate) || 48000, 8000, 192000);
    const opts = noteOpts && typeof noteOpts === 'object' ? noteOpts : {};
    const cfg = this.cfg;
    const art = opts.articulation !== undefined ? mdlNormArticulation(opts.articulation) : cfg.articulation;
    const glideTime = opts.glide !== undefined ? mdlNum(opts.glide, cfg.glide, 0.005, 2.0) : cfg.glide;
    const effVel = cfg.fixed_velocity ? 0.85 : rawVel;
    const velTimbreOn = cfg.velocity_sensitive && mdlBool(opts.velocity_timbre, cfg.velocity_timbre);
    const timbreVel = velTimbreOn ? rawVel : 0.75;

    const noteFormantShift = opts.formant_shift !== undefined ? mdlNum(opts.formant_shift, cfg.formant_shift, -12, 12) : cfg.formant_shift;
    const noteBodySize = opts.body_size !== undefined ? mdlNum(opts.body_size, cfg.body_size, 0.5, 2.0) : cfg.body_size;
    const formantScale = clamp(Math.pow(2, noteFormantShift / 12) / noteBodySize, 0.25, 4.0);
    const vowel = opts.vowel !== undefined ? (mdlStr(opts.vowel, cfg.vowel).charAt(0) || cfg.vowel) : cfg.vowel;

    // Monophonic legato / portamento: glide pitch on existing sounding voice without re-attack!
    const isMonoGlide = art === 'legato' || art === 'portamento';
    if (isMonoGlide) {
      const existing = this._findMonoGlideVoice();
      if (existing) {
        existing.pitch = p;
        existing.targetPitch = p;
        existing.heldPitches.push(p);
        existing.glideTime = glideTime;
        existing.vel = rawVel;
        existing.effVel = effVel;
        existing.timbreVel = timbreVel;
        existing.articulation = art;
        existing.vowel = vowel;
        existing.formantScale = formantScale;
        const [panL, panR] = equalPowerPan(pan);
        existing.panL = panL;
        existing.panR = panR;
        const curHz = midiToTunedHz(existing.curPitch, cfg.tuning, cfg.tuning_root, cfg.tune + cfg.detune);
        mdlInitEngineVoice(existing, curHz, cfg, sr, true);
        this.lastPitch = p;
        return;
      }
    }

    const idx = this._selectVoiceSlot(p);
    const v = this.voices[idx];
    this.ageCounter += 1;
    const seed = (this.baseSeed ^ Math.imul(this.ageCounter, 2654435761)) >>> 0;
    const [panL, panR] = equalPowerPan(pan);

    v.active = true;
    v.released = false;
    v.pitch = p;
    v.targetPitch = p;
    // Portamento slides from the previously played note even across a short gap
    v.curPitch = (art === 'portamento' && this.lastPitch !== null) ? this.lastPitch : p;
    v.heldPitches = [p];
    v.vel = rawVel;
    v.effVel = effVel;
    v.timbreVel = timbreVel;
    v.panL = panL;
    v.panR = panR;
    v.width = cfg.stereo_width;
    v.age = this.ageCounter;
    v.elapsed = 0;
    v.releaseElapsed = 0;
    v.quietSamples = 0;
    v.articulation = art;
    v.glideTime = glideTime;
    v.vibDepth = opts.vibrato !== undefined ? mdlNum(opts.vibrato, cfg.vibrato, 0, 1) : cfg.vibrato;
    v.vibRate = opts.vibrato_rate !== undefined ? mdlNum(opts.vibrato_rate, cfg.vibrato_rate, 0.1, 20) : cfg.vibrato_rate;
    v.vibDelay = cfg.vibrato_delay;
    v.vibPhase = 0;
    v.tremPhase = 0;
    v.velTimbreOn = velTimbreOn;
    v.formantScale = formantScale;
    v.vowel = vowel;
    v.rng = new XorShift32(seed || 1);
    v.dcX = 0;
    v.dcY = 0;

    // Velocity-to-timbre per-voice tone/presence filters & harmonics HPF
    v.fltTone.reset();
    v.fltPres.reset();
    v.fltHarm.reset();
    if (velTimbreOn && timbreVel < 0.35) {
      const lpFc = clamp(1100 + (timbreVel / 0.35) * 4200, 650, sr * 0.42);
      v.fltTone.set(lpFc, 0.72, sr);
    } else if (art === 'mute') {
      v.fltTone.set(clamp(1600 * (0.6 + 0.6 * cfg.brightness), 500, 4000), 0.75, sr);
    } else {
      v.fltTone.set(16000, 0.707, sr);
    }
    v.fltPres.set(3200, 1.35, sr);

    const startHz = midiToTunedHz(v.curPitch, cfg.tuning, cfg.tuning_root, cfg.tune + cfg.detune);
    v.fltHarm.set(clamp(startHz * 1.55, 80, sr * 0.42), 0.85, sr);

    mdlInitEngineVoice(v, startHz, cfg, sr, false);
    this.lastPitch = p;
  }

  noteOff(pitch) {
    const p = Number(pitch);
    if (!Number.isFinite(p)) return;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (!v.active || v.released) continue;
      // Check held pitch stack (handles overlapping legato notes cleanly)
      const hIdx = v.heldPitches.findIndex((hp) => Math.abs(hp - p) < 1e-4);
      if (hIdx >= 0) {
        v.heldPitches.splice(hIdx, 1);
        if (v.heldPitches.length > 0) {
          // Glide back to the previous still-held pitch
          const prevP = v.heldPitches[v.heldPitches.length - 1];
          v.pitch = prevP;
          v.targetPitch = prevP;
        } else {
          v.released = true;
          v.releaseElapsed = 0;
          v.env.release();
          v.env2.release();
        }
      } else if (Math.abs(v.pitch - p) < 1e-4) {
        v.released = true;
        v.releaseElapsed = 0;
        v.env.release();
        v.env2.release();
      }
    }
  }

  allNotesOff() {
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (v.active && !v.released) {
        v.heldPitches.length = 0;
        v.released = true;
        v.releaseElapsed = 0;
        v.env.release();
        v.env2.release();
      }
    }
  }

  processStereoAdd(L, R, start, count, sampleRate = 48000) {
    if (!L || !R || count <= 0) return;
    const s0 = Math.max(0, Math.floor(Number(start) || 0));
    const maxLen = Math.min(L.length, R.length);
    const total = Math.min(Math.floor(count), maxLen - s0);
    if (total <= 0) return;

    const sr = clamp(Number(sampleRate) || 48000, 8000, 192000);
    const cfg = this.cfg;
    const masterGain = cfg.gain;

    // Render in small sub-blocks (<= 128 samples) so pitch glide & vibrato stay silky-smooth and fast
    const maxSub = 64;
    const tmpL = this.tmpL;
    const tmpR = this.tmpR;

    for (let vi = 0; vi < this.voices.length; vi++) {
      const v = this.voices[vi];
      if (!v.active) continue;

      let done = 0;
      while (done < total && v.active) {
        const subLen = Math.min(maxSub, total - done);
        const blockSec = subLen / sr;

        // Smooth pitch glide (exponential approach over glideTime)
        if (Math.abs(v.targetPitch - v.curPitch) > 1e-5) {
          const alpha = 1 - Math.exp((-4.0 * blockSec) / Math.max(0.004, v.glideTime));
          v.curPitch += (v.targetPitch - v.curPitch) * alpha;
          if (Math.abs(v.targetPitch - v.curPitch) < 1e-4) v.curPitch = v.targetPitch;
        }

        // Expressive vibrato (delayed smooth onset)
        let vibSemi = 0;
        if (v.vibDepth > 0.001 && v.elapsed >= v.vibDelay) {
          const ramp = Math.min(1, (v.elapsed - v.vibDelay) / 0.25);
          vibSemi = v.vibDepth * 0.42 * ramp * Math.sin(v.vibPhase * TAU);
          v.vibPhase = wrap01(v.vibPhase + v.vibRate * blockSec);
        }

        const hz = midiToTunedHz(v.curPitch + vibSemi, cfg.tuning, cfg.tuning_root, cfg.tune + cfg.detune);
        mdlRenderEngineBlock(v, hz, cfg, sr, subLen, tmpL, tmpR);

        // Post-voice velocity-to-timbre shaping, articulation modulation, panning, and silence detection
        const softVel = v.velTimbreOn && v.timbreVel < 0.35;
        const hardVel = v.velTimbreOn && v.timbreVel > 0.72;
        const hardAmt = hardVel ? (v.timbreVel - 0.72) / 0.28 : 0;
        const useHarmHp = v.articulation === 'harmonics';
        const useMuteLp = v.articulation === 'mute';
        const useTrem = v.articulation === 'tremolo' && cfg.model !== 'plucked_string' && cfg.model !== 'modal';
        const softAttS = softVel ? (0.018 * (1 - v.timbreVel / 0.35)) : 0;
        const baseScale = v.effVel * masterGain;
        const panL = v.panL;
        const panR = v.panR;
        const presBoost = hardAmt * (0.32 + 0.35 * cfg.vel_drive);
        const satDrive = hardVel ? (1 + hardAmt * (0.45 + 1.45 * cfg.vel_drive)) : 1;
        const satNorm = hardVel ? (1 / Math.tanh(satDrive)) : 1;

        if (useHarmHp) {
          v.fltHarm.set(clamp(hz * 1.55, 80, sr * 0.42), 0.85, sr);
        }

        let blockPeak = 0;
        const baseOut = s0 + done;
        const tBlockStart = v.elapsed - blockSec;

        for (let i = 0; i < subLen; i++) {
          let sL = tmpL[i];
          let sR = tmpR[i];
          const mono = 0.5 * (sL + sR);
          const side = 0.5 * (sL - sR);
          let m = mono;

          if (useHarmHp) m = v.fltHarm.hp(m);
          if (softVel || useMuteLp) m = v.fltTone.lp(m);
          if (hardVel) {
            // Presence lift around 2.5-4 kHz + subtle musical saturation on hard velocity
            m += v.fltPres.bpNorm(m) * presBoost;
            m = mdlFastTanh(m * satDrive) * satNorm;
          }

          let mod = 1;
          if (softAttS > 0.001) {
            const tNow = tBlockStart + i / sr;
            if (tNow < softAttS) mod *= tNow / softAttS;
          }
          if (useTrem) {
            v.tremPhase += 12.2 / sr;
            if (v.tremPhase >= 1) v.tremPhase -= 1;
            mod *= 0.42 + 0.58 * (0.5 + 0.5 * Math.cos(v.tremPhase * TAU));
          }

          // Hard safety fade after 7.5 s post-noteOff so activeVoices() always reaches 0 well within 12 s
          if (v.released) {
            v.releaseElapsed += 1 / sr;
            if (v.releaseElapsed > 7.5) {
              const fade = Math.max(0, 1 - (v.releaseElapsed - 7.5) / 0.04);
              mod *= fade;
              if (fade <= 0) {
                v.active = false;
                break;
              }
            }
          }

          const g = baseScale * mod;
          // Apply equal-power pan first, then gentle soft-limit so single voices never clip even at hard pan
          let oL = (m + side) * g * panL * 1.32;
          let oR = (m - side) * g * panR * 1.32;
          if (oL > 0.72) oL = 0.72 + 0.24 * mdlFastTanh((oL - 0.72) * 4.1667);
          else if (oL < -0.72) oL = -0.72 + 0.24 * mdlFastTanh((oL + 0.72) * 4.1667);
          if (oR > 0.72) oR = 0.72 + 0.24 * mdlFastTanh((oR - 0.72) * 4.1667);
          else if (oR < -0.72) oR = -0.72 + 0.24 * mdlFastTanh((oR + 0.72) * 4.1667);

          const absPeak = Math.abs(oL) > Math.abs(oR) ? Math.abs(oL) : Math.abs(oR);
          if (absPeak > blockPeak) blockPeak = absPeak;

          const outIdx = baseOut + i;
          const nextL = L[outIdx] + oL;
          const nextR = R[outIdx] + oR;
          L[outIdx] = Number.isFinite(nextL) ? nextL : 0;
          R[outIdx] = Number.isFinite(nextR) ? nextR : 0;
        }

        // Flush filter denormals once per sub-block instead of every sample
        v.fltA.flush();
        v.fltB.flush();
        v.fltC.flush();
        v.fltD.flush();
        v.fltTone.flush();
        v.fltPres.flush();
        v.fltHarm.flush();

        // Voice auto-termination: end cleanly once envelope finishes or signal stays silent
        if (v.active) {
          if (blockPeak < 1.2e-4) {
            v.quietSamples += subLen;
          } else {
            v.quietSamples = 0;
          }
          const envDone = v.env.stage === 0;
          const minActive = cfg.slow_attack ? 0.35 : 0.04;
          const isDecayOnly = cfg.model === 'plucked_string'
            || (cfg.model === 'modal' && v.eng.modalSub !== 'friction')
            || (cfg.model === 'keyboard' && (v.eng.sub === 'piano' || v.eng.sub === 'harpsichord' || v.eng.sub === 'clavinet' || v.eng.sub === 'celesta'));
          if ((v.released && ((envDone && v.quietSamples >= sr * 0.025) || v.quietSamples >= sr * 0.06)) ||
              (!v.released && (envDone || isDecayOnly) && v.elapsed > minActive && v.quietSamples >= sr * 0.06)) {
            v.active = false;
          }
        }

        done += subLen;
      }
    }
  }
}
