// Core audio DSP blocks ported from 4P Studio (crates/daw-dsp/src/).
// Pure JS with no Node imports so it runs identically in Node and browsers.

import { midiToHz } from './theory.js';

export const TAU = Math.PI * 2;
const FRAC_PI_4 = Math.PI * 0.25;
const FRAC_1_SQRT_2 = Math.SQRT1_2;
const ANALOG_SAW_NORM = 1 / Math.tanh(1.25);

export function clamp(x, lo, hi) {
  return x >= lo ? (x <= hi ? x : hi) : lo;
}

function dspNum(v, def, lo, hi) {
  if (v === undefined || v === null) return def;
  const n = Number(v);
  return Number.isFinite(n) ? clamp(n, lo, hi) : def;
}

function dspSr(sampleRate, min = 8000) {
  const n = Number(sampleRate);
  return Number.isFinite(n) && n > 0 ? clamp(n, min, 384000) : 48000;
}

// Flushes NaN, Inf, and subnormals to 0 so recursive filters never blow up or stall.
export function sanitizeSample(x) {
  if (!Number.isFinite(x)) return 0;
  return Math.abs(x) < 1e-24 ? 0 : x;
}

export function wrap01(x) {
  if (!Number.isFinite(x)) return 0;
  const w = x - Math.floor(x);
  return w >= 0 && w < 1 ? w : 0;
}

function wrapUnit(x) {
  return x < 0 ? x + 1 : x;
}

export function dbToLinear(db) {
  if (!Number.isFinite(db)) return db < 0 ? 0 : 1;
  if (db <= -120) return 0;
  return Math.pow(10, clamp(db, -120, 48) / 20);
}

export function linearToDb(lin) {
  if (!Number.isFinite(lin) || lin <= 1e-6) return -120;
  return 20 * Math.log10(lin);
}

// Constant-power stereo pan gains [left, right] for pan in [-1, 1].
export function equalPowerPan(pan) {
  const p = Number.isFinite(pan) ? clamp(pan, -1, 1) : 0;
  const angle = (p + 1) * FRAC_PI_4;
  return [Math.cos(angle), Math.sin(angle)];
}

// Stereo balance pan gains [left, right] for pre-mixed stereo signals.
export function stereoBalancePan(pan) {
  const p = Number.isFinite(pan) ? clamp(pan, -1, 1) : 0;
  return [1 - Math.max(p, 0), 1 + Math.min(p, 0)];
}

// Deterministic XorShift32 PRNG (exact port of osc.rs) — zero Math.random usage.
export class XorShift32 {
  constructor(seed = 0x9e3779b9) {
    const s = (Number(seed) >>> 0);
    this.state = s === 0 ? 0x9e3779b9 : s;
  }

  nextU32() {
    let x = this.state >>> 0;
    x ^= (x << 13) >>> 0;
    x ^= x >>> 17;
    x ^= (x << 5) >>> 0;
    x >>>= 0;
    this.state = x === 0 ? 0x9e3779b9 : x;
    return this.state;
  }

  // Uniform sample in [-1, 1] using top 24 bits.
  nextBipolar() {
    return ((this.nextU32() >>> 8) / 8388607.5) - 1;
  }

  // Uniform float in [0, 1).
  nextFloat() {
    return (this.nextU32() >>> 8) / 16777216;
  }

  // Uniform float in [min, max].
  range(min, max) {
    return min + (max - min) * this.nextFloat();
  }

  // Derives an independent deterministic child generator without consuming parent state.
  fork(salt = 1) {
    const mixed = (Math.imul(this.state ^ (salt >>> 0), 2654435761) ^ 0x85ebca6b) >>> 0;
    return new XorShift32(mixed);
  }
}

// Deterministic colored noise generator (white, Paul Kellet pink, leaky brown).
export class NoiseGenerator {
  constructor(color = 'white', seed = 0x9e3779b9) {
    this.color = color;
    this.rng = new XorShift32(seed);
    this.b0 = 0; this.b1 = 0; this.b2 = 0;
    this.b3 = 0; this.b4 = 0; this.b5 = 0; this.b6 = 0;
    this.brown = 0;
  }

  nextSample() {
    const w = this.rng.nextBipolar();
    if (this.color === 'pink') {
      // Paul Kellet's economical pinking filter (~-3 dB/octave across audio band).
      this.b0 = 0.99886 * this.b0 + w * 0.0555179;
      this.b1 = 0.99332 * this.b1 + w * 0.0750759;
      this.b2 = 0.96900 * this.b2 + w * 0.1538520;
      this.b3 = 0.86650 * this.b3 + w * 0.3104856;
      this.b4 = 0.55000 * this.b4 + w * 0.5329522;
      this.b5 = -0.7616 * this.b5 - w * 0.0168980;
      const pink = (this.b0 + this.b1 + this.b2 + this.b3 + this.b4 + this.b5 + this.b6 + w * 0.5362) * 0.14;
      this.b6 = w * 0.115926;
      return sanitizeSample(clamp(pink, -1, 1));
    }
    if (this.color === 'brown') {
      this.brown = (this.brown + 0.025 * w) / 1.025;
      return sanitizeSample(clamp(this.brown * 3.5, -1, 1));
    }
    return sanitizeSample(w);
  }
}

// Polynomial band-limited step correction (PolyBLEP) for step height 2.
export function polyBlep(t, dt) {
  if (dt <= 0 || dt >= 0.5) return 0;
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

// Polynomial band-limited ramp correction (PolyBLAMP) for triangle corners.
export function polyBlamp(t, dt) {
  if (dt <= 0 || dt >= 0.25) return 0;
  const fade = clamp((0.25 - dt) / 0.05, 0, 1);
  if (t < dt) {
    const x = 1 - t / dt;
    return fade * (dt / 6) * x * x * x;
  }
  if (t > 1 - dt) {
    const x = 1 + (t - 1) / dt;
    return fade * (dt / 6) * x * x * x;
  }
  return 0;
}

// Anti-aliased PolyBLEP/PolyBLAMP oscillator ported from osc.rs.
export class Oscillator {
  constructor(waveform = 'sine', seed = 0x9e3779b9) {
    this.phase = 0;
    this.waveform = waveform === 'pulse' ? 'square' : waveform;
    this.pulseWidth = 0.5;
    this.antiAliased = true;
    this.analogLp = 0;
    this.seed = (seed >>> 0) || 0x9e3779b9;
    this.rng = new XorShift32(this.seed);
  }

  setWaveform(wf) {
    this.waveform = wf === 'pulse' ? 'square' : wf;
  }

  setPulseWidth(pw) {
    this.pulseWidth = Number.isFinite(pw) ? clamp(pw, 0.05, 0.95) : 0.5;
  }

  setPhase(p) {
    this.phase = Number.isFinite(p) ? wrap01(p) : 0;
  }

  reset() {
    this.phase = 0;
    this.analogLp = 0;
    this.rng = new XorShift32(this.seed);
  }

  resetPhase(phase) {
    this.setPhase(phase);
    this.analogLp = 0;
  }

  nextSample(freqHz, sampleRate) {
    return this.nextSamplePm(freqHz, 0, sampleRate);
  }

  nextSamplePm(freqHz, phaseOffsetCycles, sampleRate) {
    const sr = Number.isFinite(sampleRate) ? Math.max(1, sampleRate) : 48000;
    const freq = Number.isFinite(freqHz) ? clamp(freqHz, 0, 0.48 * sr) : 0;
    const dt = clamp(freq / sr, 0, 0.48);
    const offset = Number.isFinite(phaseOffsetCycles) ? phaseOffsetCycles : 0;
    const p = offset === 0 ? this.phase : wrap01(this.phase + offset);

    let out = 0;
    const wf = this.waveform;
    if (wf === 'sine') {
      out = Math.sin(p * TAU);
    } else if (wf === 'triangle') {
      const naive = 1 - 4 * Math.abs(p - 0.5);
      if (this.antiAliased) {
        const corr = 8 * polyBlamp(p, dt) - 8 * polyBlamp(wrapUnit(p - 0.5), dt);
        out = clamp(naive + corr, -1, 1);
      } else {
        out = naive;
      }
    } else if (wf === 'saw') {
      let s = 2 * p - 1;
      if (this.antiAliased) s -= polyBlep(p, dt);
      out = clamp(s, -1, 1);
    } else if (wf === 'square') {
      const pw = this.pulseWidth;
      let s = p < pw ? 1 : -1;
      if (this.antiAliased) {
        s += polyBlep(p, dt);
        s -= polyBlep(wrapUnit(p - pw), dt);
      }
      out = clamp(s, -1, 1);
    } else if (wf === 'analog_saw') {
      let saw = 2 * p - 1;
      if (this.antiAliased) saw -= polyBlep(p, dt);
      const coeff = clamp((TAU * clamp(freq * 6, 400, 0.42 * sr)) / sr, 0.05, 0.9);
      this.analogLp += coeff * (saw - this.analogLp);
      const warm = this.analogLp * 0.88 + Math.sin(p * TAU) * 0.18;
      out = clamp(Math.tanh(warm * 1.25) * ANALOG_SAW_NORM, -1, 1);
    } else if (wf === 'noise') {
      out = clamp(this.rng.nextBipolar(), -1, 1);
    } else {
      out = Math.sin(p * TAU);
    }

    let next = this.phase + dt;
    if (next >= 1) next -= 1;
    this.phase = Number.isFinite(next) ? next : 0;
    return sanitizeSample(out);
  }

  renderBlock(freqHz, sampleRate, out, count = out.length) {
    for (let i = 0; i < count; i++) {
      out[i] = this.nextSamplePm(freqHz, 0, sampleRate);
    }
  }
}

// DAHDSR envelope generator ported from env.rs (quadratic decay & release curves).
const ENV_IDLE = 0;
const ENV_DELAY = 1;
const ENV_ATTACK = 2;
const ENV_HOLD = 3;
const ENV_DECAY = 4;
const ENV_SUSTAIN = 5;
const ENV_RELEASE = 6;

function sanitizeDahdsr(p = {}) {
  const ct = (v, def) => (Number.isFinite(v) ? clamp(v, 0, 60) : def);
  return {
    delay: ct(p.delay ?? p.delay_s, 0),
    attack: ct(p.attack ?? p.attack_s, 0.005),
    hold: ct(p.hold ?? p.hold_s, 0),
    decay: ct(p.decay ?? p.decay_s, 0.2),
    sustain: Number.isFinite(p.sustain) ? clamp(p.sustain, 0, 1) : 0.7,
    release: ct(p.release ?? p.release_s, 0.15),
  };
}

export class DahdsrEnvelope {
  constructor(params = {}) {
    this.params = sanitizeDahdsr(params);
    this.stage = ENV_IDLE;
    this.stageElapsed = 0;
    this.level = 0;
    this.attackStartLevel = 0;
    this.releaseStartLevel = 0;
  }

  setParams(params) {
    this.params = sanitizeDahdsr(params);
  }

  reset() {
    this.stage = ENV_IDLE;
    this.stageElapsed = 0;
    this.level = 0;
    this.attackStartLevel = 0;
    this.releaseStartLevel = 0;
  }

  isActive() {
    return this.stage !== ENV_IDLE;
  }

  noteOn() {
    const p = this.params;
    this.stageElapsed = 0;
    if (this.stage === ENV_IDLE) this.level = 0;
    if (p.delay > 0) {
      this.stage = ENV_DELAY;
      this.level = 0;
    } else if (p.attack > 0) {
      this.attackStartLevel = this.level;
      this.stage = ENV_ATTACK;
    } else {
      this.level = 1;
      if (p.hold > 0) this.stage = ENV_HOLD;
      else if (p.decay > 0) this.stage = ENV_DECAY;
      else {
        this.level = p.sustain;
        this.stage = ENV_SUSTAIN;
      }
    }
  }

  noteOff() {
    if (this.stage === ENV_IDLE) return;
    const p = this.params;
    if (this.stage === ENV_DELAY || p.release <= 0 || this.level <= 1e-6) {
      this.level = 0;
      this.stage = ENV_IDLE;
      this.stageElapsed = 0;
    } else {
      this.releaseStartLevel = this.level;
      this.stageElapsed = 0;
      this.stage = ENV_RELEASE;
    }
  }

  nextSample(sampleRate) {
    if (this.stage === ENV_IDLE) return 0;
    const sr = Number.isFinite(sampleRate) ? Math.max(1, sampleRate) : 48000;
    const p = this.params;
    let remDt = 1 / sr;

    for (let iter = 0; iter < 6; iter++) {
      if (this.stage === ENV_IDLE) {
        this.level = 0;
        return 0;
      }
      if (this.stage === ENV_DELAY) {
        this.stageElapsed += remDt;
        if (this.stageElapsed < p.delay) {
          this.level = 0;
          return 0;
        }
        remDt = this.stageElapsed - p.delay;
        this.stageElapsed = 0;
        if (p.attack > 0) {
          this.attackStartLevel = 0;
          this.stage = ENV_ATTACK;
        } else {
          this.level = 1;
          this.stage = ENV_HOLD;
        }
      } else if (this.stage === ENV_ATTACK) {
        if (p.attack <= 0) {
          this.level = 1;
          this.stageElapsed = 0;
          this.stage = ENV_HOLD;
          continue;
        }
        this.stageElapsed += remDt;
        if (this.stageElapsed < p.attack) {
          const t = clamp(this.stageElapsed / p.attack, 0, 1);
          this.level = this.attackStartLevel + (1 - this.attackStartLevel) * t;
          return this.level;
        }
        remDt = this.stageElapsed - p.attack;
        this.stageElapsed = 0;
        this.level = 1;
        this.stage = ENV_HOLD;
      } else if (this.stage === ENV_HOLD) {
        if (p.hold <= 0) {
          this.stageElapsed = 0;
          this.stage = ENV_DECAY;
          continue;
        }
        this.stageElapsed += remDt;
        if (this.stageElapsed < p.hold) {
          this.level = 1;
          return 1;
        }
        remDt = this.stageElapsed - p.hold;
        this.stageElapsed = 0;
        this.stage = ENV_DECAY;
      } else if (this.stage === ENV_DECAY) {
        if (p.decay <= 0) {
          this.level = p.sustain;
          this.stageElapsed = 0;
          this.stage = ENV_SUSTAIN;
          continue;
        }
        this.stageElapsed += remDt;
        if (this.stageElapsed < p.decay) {
          const t = clamp(this.stageElapsed / p.decay, 0, 1);
          const curve = (1 - t) * (1 - t);
          this.level = p.sustain + (1 - p.sustain) * curve;
          return this.level;
        }
        this.stageElapsed = 0;
        this.level = p.sustain;
        this.stage = ENV_SUSTAIN;
        return this.level;
      } else if (this.stage === ENV_SUSTAIN) {
        this.level = p.sustain;
        return this.level;
      } else if (this.stage === ENV_RELEASE) {
        if (p.release <= 0) {
          this.level = 0;
          this.stage = ENV_IDLE;
          return 0;
        }
        this.stageElapsed += remDt;
        if (this.stageElapsed < p.release) {
          const t = clamp(this.stageElapsed / p.release, 0, 1);
          const curve = (1 - t) * (1 - t);
          this.level = this.releaseStartLevel * curve;
          return this.level;
        }
        this.level = 0;
        this.stageElapsed = 0;
        this.stage = ENV_IDLE;
        return 0;
      }
    }
    return this.level;
  }
}

// Cytomic TPT State Variable Filter ported from filter.rs (unconditionally stable under modulation).
export class StateVariableFilter {
  constructor(mode = 'lowpass', cutoffHz = 12000, resonance = 0.1) {
    this.mode = mode;
    this.cutoffHz = Number.isFinite(cutoffHz) ? clamp(cutoffHz, 20, 20000) : 12000;
    this.resonance = Number.isFinite(resonance) ? clamp(resonance, 0, 0.98) : 0;
    this.ic1eq = 0;
    this.ic2eq = 0;
    this.cachedCutoff = -1;
    this.cachedRes = -1;
    this.cachedSr = -1;
    this.a1 = 0;
    this.a2 = 0;
    this.a3 = 0;
    this.k = 1.8;
    this.updateCoeffs(48000);
  }

  setParams(mode, cutoffHz, resonance) {
    this.mode = mode;
    this.cutoffHz = Number.isFinite(cutoffHz) ? clamp(cutoffHz, 20, 20000) : 12000;
    this.resonance = Number.isFinite(resonance) ? clamp(resonance, 0, 0.98) : 0;
  }

  reset() {
    this.ic1eq = 0;
    this.ic2eq = 0;
  }

  updateCoeffs(sampleRate) {
    const sr = Number.isFinite(sampleRate) ? Math.max(1000, sampleRate) : 48000;
    const cutoff = Number.isFinite(this.cutoffHz)
      ? clamp(this.cutoffHz, 20, Math.min(0.45 * sr, 20000))
      : 12000;
    const res = Number.isFinite(this.resonance) ? clamp(this.resonance, 0, 0.98) : 0;

    if (
      Math.abs(cutoff - this.cachedCutoff) < 1e-4 &&
      Math.abs(res - this.cachedRes) < 1e-5 &&
      Math.abs(sr - this.cachedSr) < 0.5
    ) {
      return;
    }

    const g = Math.tan((Math.PI * cutoff) / sr);
    const k = 2 * (1 - res);
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;

    this.cachedCutoff = cutoff;
    this.cachedRes = res;
    this.cachedSr = sr;
    this.k = k;
    this.a1 = a1;
    this.a2 = a2;
    this.a3 = a3;
  }

  process(input, sampleRate) {
    this.updateCoeffs(sampleRate);
    const v0 = sanitizeSample(input);
    const v3 = v0 - this.ic2eq;
    const v1 = this.a1 * this.ic1eq + this.a2 * v3;
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3;
    this.ic1eq = sanitizeSample(2 * v1 - this.ic1eq);
    this.ic2eq = sanitizeSample(2 * v2 - this.ic2eq);

    let out = v2;
    if (this.mode === 'highpass') out = v0 - this.k * v1 - v2;
    else if (this.mode === 'bandpass') out = v1;
    else if (this.mode === 'notch') out = v0 - this.k * v1;
    return sanitizeSample(out);
  }

  processModulated(input, cutoffHz, resonance, sampleRate) {
    this.cutoffHz = Number.isFinite(cutoffHz) ? clamp(cutoffHz, 20, 20000) : 12000;
    this.resonance = Number.isFinite(resonance) ? clamp(resonance, 0, 0.98) : 0;
    return this.process(input, sampleRate);
  }

  processBlock(buf, sampleRate, count = buf.length) {
    this.updateCoeffs(sampleRate);
    const { a1, a2, a3, k, mode } = this;
    let ic1 = this.ic1eq;
    let ic2 = this.ic2eq;
    for (let i = 0; i < count; i++) {
      const v0 = sanitizeSample(buf[i]);
      const v3 = v0 - ic2;
      const v1 = a1 * ic1 + a2 * v3;
      const v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = sanitizeSample(2 * v1 - ic1);
      ic2 = sanitizeSample(2 * v2 - ic2);
      let out = v2;
      if (mode === 'highpass') out = v0 - k * v1 - v2;
      else if (mode === 'bandpass') out = v1;
      else if (mode === 'notch') out = v0 - k * v1;
      buf[i] = sanitizeSample(out);
    }
    this.ic1eq = ic1;
    this.ic2eq = ic2;
  }
}

export class StereoStateVariableFilter {
  constructor(mode = 'lowpass', cutoffHz = 12000, resonance = 0.1) {
    this.left = new StateVariableFilter(mode, cutoffHz, resonance);
    this.right = new StateVariableFilter(mode, cutoffHz, resonance);
  }

  setParams(mode, cutoffHz, resonance) {
    this.left.setParams(mode, cutoffHz, resonance);
    this.right.setParams(mode, cutoffHz, resonance);
  }

  reset() {
    this.left.reset();
    this.right.reset();
  }

  processFrame(l, r, sampleRate) {
    return [this.left.process(l, sampleRate), this.right.process(r, sampleRate)];
  }

  processBlock(l, r, sampleRate, count = Math.min(l.length, r.length)) {
    this.left.processBlock(l, sampleRate, count);
    this.right.processBlock(r, sampleRate, count);
  }
}

// Convert musical Q (0.5..25) to Cytomic SVF resonance (0..0.98).
export function qToResonance(q) {
  if (!Number.isFinite(q)) return 0.1;
  return clamp(1 - 0.5 / clamp(q, 0.5, 25), 0, 0.98);
}

// Karplus-Strong plucked string voice (deterministic, zero allocations after init).
export class KarplusPluck {
  constructor(freqHz, sampleRate, { damping = 0.35, brightness = 0.7, decay = 0.996, seed = 1 } = {}) {
    const sr = dspSr(sampleRate, 8000);
    const freq = dspNum(freqHz, 220, 25, sr * 0.25);
    const exactLen = sr / freq;
    this.len = Math.max(2, Math.floor(exactLen));
    this.frac = exactLen - this.len;
    this.buf = new Float32Array(this.len);
    this.idx = 0;
    this.prevOut = 0;
    this.apState = 0;
    // Fractional-delay allpass coefficient keeps high notes in tune.
    this.apCoeff = (1 - this.frac) / (1 + this.frac);
    this.damp = dspNum(damping, 0.35, 0.02, 0.95);
    this.decay = dspNum(decay, 0.996, 0.9, 0.9995);

    const rng = new XorShift32(seed);
    const lpCoeff = clamp(0.15 + dspNum(brightness, 0.7, 0, 1) * 0.85, 0.1, 1);
    let lp = 0;
    let sum = 0;
    for (let i = 0; i < this.len; i++) {
      lp += lpCoeff * (rng.nextBipolar() - lp);
      this.buf[i] = lp;
      sum += lp;
    }
    // Remove DC from the initial pluck excitation so the ring stays centered.
    const dc = sum / this.len;
    for (let i = 0; i < this.len; i++) this.buf[i] -= dc;
  }

  nextSample() {
    const cur = this.buf[this.idx];
    const lp = cur * (1 - this.damp * 0.5) + this.prevOut * (this.damp * 0.5);
    this.prevOut = cur;
    const tuned = this.apCoeff * lp + this.apState;
    this.apState = lp - this.apCoeff * tuned;
    this.buf[this.idx] = sanitizeSample(tuned * this.decay);
    this.idx = (this.idx + 1) % this.len;
    return sanitizeSample(cur);
  }
}

// Voice stealing policy ported from osc.rs.
function selectVoiceSlot(voices, pitch, inspect) {
  for (let i = 0; i < voices.length; i++) {
    if (!inspect(voices[i])[0]) return i;
  }
  for (let i = 0; i < voices.length; i++) {
    const info = inspect(voices[i]);
    if (info[0] && info[2] === pitch) return i;
  }
  let bestIdx = 0;
  let bestRel = false;
  let bestLevel = Infinity;
  let bestAge = Infinity;
  for (let i = 0; i < voices.length; i++) {
    const [, released, , level, age] = inspect(voices[i]);
    if (
      (released && !bestRel) ||
      (released === bestRel && level < bestLevel) ||
      (released === bestRel && Math.abs(level - bestLevel) < 1e-6 && age < bestAge)
    ) {
      bestIdx = i;
      bestRel = released;
      bestLevel = level;
      bestAge = age;
    }
  }
  return bestIdx;
}

// 13 synthesized drum voice engines ported from drums.rs.
export const DRUM_KINDS = [
  'kick', 'snare', 'clap', 'closed_hat', 'open_hat', 'rim',
  'low_tom', 'mid_tom', 'high_tom', 'crash', 'ride', 'perc', 'sub808',
];

const HAT_RATIOS = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
const CYMBAL_RATIOS = [243.0, 357.0, 489.0, 617.0, 791.0, 1043.0];

function initDrumFilter(filter, kind, tone = 0.5) {
  const toneScale = Math.pow(2, (clamp(tone, 0, 1) - 0.5) * 1.6);
  if (kind === 'snare') filter.setParams('highpass', clamp(1800 * toneScale, 300, 12000), 0.2);
  else if (kind === 'clap') filter.setParams('bandpass', clamp(1250 * toneScale, 400, 6000), 0.55);
  else if (kind === 'closed_hat' || kind === 'open_hat') filter.setParams('highpass', clamp(7200 * toneScale, 2500, 16000), 0.25);
  else if (kind === 'crash') filter.setParams('highpass', clamp(4200 * toneScale, 1500, 14000), 0.2);
  else if (kind === 'ride') filter.setParams('bandpass', clamp(5600 * toneScale, 2000, 14000), 0.35);
  else if (kind === 'rim') filter.setParams('bandpass', clamp(1650 * toneScale, 500, 6000), 0.45);
  else filter.setParams('lowpass', 18000, 0);
}

// Renders one sample of a synthesized drum voice; returns [sample, stillAlive].
function synthDrumSample(v, tuneRatio, decayScale, snap, t, dt, sr) {
  const k = v.kind;
  if (k === 'kick') {
    const maxT = 0.45 * decayScale;
    if (t > maxT) return [0, false];
    const pitchEnv = Math.exp(-t / 0.028);
    const freq = (48 + 135 * pitchEnv) * tuneRatio;
    v.phase = wrap01(v.phase + freq * dt);
    const body = Math.sin(v.phase * TAU);
    const clickAmt = 0.35 * clamp(snap * 2, 0, 2);
    const click = (1 - Math.min(t / 0.004, 1)) * v.rng.nextBipolar() * clickAmt;
    const amp = Math.exp(-t / (0.14 * decayScale));
    return [Math.tanh((body * amp + click) * 1.45), amp > 1e-4];
  }
  if (k === 'sub808') {
    const maxT = 1.4 * decayScale;
    if (t > maxT) return [0, false];
    const pitchEnv = Math.exp(-t / 0.022);
    const freq = (46 + 90 * pitchEnv) * tuneRatio;
    v.phase = wrap01(v.phase + freq * dt);
    const sub = Math.sin(v.phase * TAU);
    const click = Math.exp(-t / 0.002) * 0.25 * clamp(snap * 2, 0, 2);
    const amp = Math.exp(-t / (0.48 * decayScale));
    return [Math.tanh((sub * amp + click) * 1.3), amp > 1e-4];
  }
  if (k === 'snare') {
    const maxT = 0.4 * decayScale;
    if (t > maxT) return [0, false];
    const pitchEnv = Math.exp(-t / 0.025);
    const freq = (175 + 140 * pitchEnv) * tuneRatio;
    v.phase = wrap01(v.phase + freq * dt);
    const body = Math.sin(v.phase * TAU) * Math.exp(-t / (0.075 * decayScale));
    const noiseEnv = Math.exp(-t / (0.11 * decayScale));
    const noise = v.filter.process(v.rng.nextBipolar(), sr) * noiseEnv;
    const wireAmt = 0.85 * clamp(0.4 + snap * 1.2, 0.2, 1.8);
    return [Math.tanh((body * 0.65 + noise * wireAmt) * 1.25), t < maxT && noiseEnv > 1e-4];
  }
  if (k === 'clap') {
    const maxT = 0.45 * decayScale;
    if (t > maxT) return [0, false];
    let burst = 0;
    if (t >= 0) burst += Math.exp(-t / 0.008);
    if (t >= 0.011) burst += Math.exp(-(t - 0.011) / 0.008);
    if (t >= 0.022) burst += Math.exp(-(t - 0.022) / 0.008);
    if (t >= 0.033) burst += Math.exp(-(t - 0.033) / 0.008);
    const tail = t >= 0.033 ? Math.exp(-(t - 0.033) / (0.11 * decayScale)) : 0;
    const filtered = v.filter.process(v.rng.nextBipolar(), sr);
    const out = clamp(filtered * (burst * 0.45 + tail * 0.7), -1, 1);
    return [out, (burst + tail) > 1e-4 || t < 0.04];
  }
  if (k === 'closed_hat' || k === 'open_hat') {
    const isOpen = k === 'open_hat';
    const tau = (isOpen ? 0.24 : 0.032) * decayScale;
    if (t > tau * 5) return [0, false];
    let metal = 0;
    for (let j = 0; j < 6; j++) {
      v.hatPhases[j] = wrap01(v.hatPhases[j] + HAT_RATIOS[j] * tuneRatio * dt);
      metal += v.hatPhases[j] < 0.5 ? 1 : -1;
    }
    metal /= 6;
    const raw = metal * 0.65 + v.rng.nextBipolar() * 0.35;
    const filtered = v.filter.process(raw, sr);
    const amp = Math.exp(-t / tau);
    return [clamp(filtered * amp * 0.9, -1, 1), amp > 1e-4];
  }
  if (k === 'rim') {
    const maxT = 0.09 * decayScale;
    if (t > maxT) return [0, false];
    v.phase = wrap01(v.phase + 440 * tuneRatio * dt);
    v.phaseB = wrap01(v.phaseB + 1680 * tuneRatio * dt);
    const tone = Math.sin(v.phase * TAU) * 0.5 + Math.sin(v.phaseB * TAU) * 0.5;
    const snapSig = v.filter.process(v.rng.nextBipolar(), sr) * Math.exp(-t / 0.008);
    const amp = Math.exp(-t / (0.022 * decayScale));
    return [Math.tanh((tone * amp + snapSig * 0.5) * 1.2), amp > 1e-4];
  }
  if (k === 'low_tom' || k === 'mid_tom' || k === 'high_tom') {
    const base = k === 'low_tom' ? 82 : k === 'mid_tom' ? 122 : 172;
    const maxT = 0.65 * decayScale;
    if (t > maxT) return [0, false];
    const pitchEnv = Math.exp(-t / 0.045);
    const freq = base * (1 + 0.85 * pitchEnv) * tuneRatio;
    v.phase = wrap01(v.phase + freq * dt);
    const body = Math.sin(v.phase * TAU);
    const attack = v.rng.nextBipolar() * Math.exp(-t / 0.006) * 0.18 * clamp(snap * 2, 0, 2);
    const amp = Math.exp(-t / (0.18 * decayScale));
    return [Math.tanh((body * amp + attack) * 1.2), amp > 1e-4];
  }
  if (k === 'crash' || k === 'ride') {
    const isCrash = k === 'crash';
    const tau = (isCrash ? 0.55 : 0.35) * decayScale;
    if (t > tau * 5) return [0, false];
    let metal = 0;
    for (let j = 0; j < 6; j++) {
      v.hatPhases[j] = wrap01(v.hatPhases[j] + CYMBAL_RATIOS[j] * tuneRatio * dt);
      metal += v.hatPhases[j] < 0.5 ? 1 : -1;
    }
    metal /= 6;
    let ping = 0;
    if (!isCrash) {
      v.phase = wrap01(v.phase + 920 * tuneRatio * dt);
      ping = Math.sin(v.phase * TAU) * Math.exp(-t / 0.06) * 0.35;
    }
    const filtered = v.filter.process(metal * 0.5 + v.rng.nextBipolar() * 0.5, sr);
    const amp = Math.exp(-t / tau);
    return [clamp((filtered * amp + ping) * 0.85, -1, 1), amp > 1e-4];
  }
  // Perc (FM woodblock/bongo ping)
  const maxT = 0.25 * decayScale;
  if (t > maxT) return [0, false];
  v.phaseB = wrap01(v.phaseB + 510 * tuneRatio * dt);
  const modSig = Math.sin(v.phaseB * TAU) * Math.exp(-t / 0.025) * 1.5;
  v.phase = wrap01(v.phase + 330 * tuneRatio * dt);
  const sig = Math.sin((v.phase + modSig / TAU) * TAU);
  const amp = Math.exp(-t / (0.075 * decayScale));
  return [clamp(sig * amp, -1, 1), amp > 1e-4];
}

// Standalone mono drum render helper for layer.type === 'drum'.
export function renderDrumHit(params, sampleRate, seed = 1) {
  const sr = dspSr(sampleRate, 8000);
  const p = params && typeof params === 'object' ? params : {};
  const kind = DRUM_KINDS.includes(p.kind) ? p.kind : 'kick';
  const tuneRatio = Math.pow(2, dspNum(p.tune, 0, -24, 24) / 12);
  const decayScale = dspNum(p.decay, 1, 0.05, 4);
  const tone = dspNum(p.tone, 0.5, 0, 1);
  const snap = dspNum(p.snap, 0.5, 0, 1);

  // Conservative upper bound on hit duration; loop breaks once voice dies.
  const maxS = Math.min(8, Math.max(0.25, 3.0 * decayScale));
  const maxSamples = Math.ceil(maxS * sr);
  const out = new Float32Array(maxSamples);

  const v = {
    kind,
    phase: 0,
    phaseB: 0,
    hatPhases: [0, 0, 0, 0, 0, 0],
    rng: new XorShift32(seed),
    filter: new StateVariableFilter(),
  };
  initDrumFilter(v.filter, kind, tone);

  const dt = 1 / sr;
  let written = 0;
  for (let i = 0; i < maxSamples; i++) {
    const [s, alive] = synthDrumSample(v, tuneRatio, decayScale, snap, i * dt, dt, sr);
    if (!alive) break;
    out[i] = sanitizeSample(s);
    written = i + 1;
  }
  return out.subarray(0, Math.max(1, written));
}

// Polyphonic choke-capable drum kit ported from DrumSynthKit in drums.rs.
export class DrumSynthKit {
  constructor(seed = 1) {
    this.masterGain = 1;
    this.ageCounter = 0;
    this.baseSeed = (seed >>> 0) || 1;
    this.padConfigs = {};
    for (const kind of DRUM_KINDS) {
      this.padConfigs[kind] = {
        kind,
        level: 0.85,
        pan: 0,
        tune: 0,
        decay: 1,
        tone: 0.5,
        snap: 0.5,
        chokeGroup: (kind === 'closed_hat' || kind === 'open_hat') ? 1 : null,
      };
    }
    this.voices = Array.from({ length: 32 }, (_, i) => ({
      active: false,
      kind: 'kick',
      velocity: 0,
      level: 0.85,
      panL: FRAC_1_SQRT_2,
      panR: FRAC_1_SQRT_2,
      tuneRatio: 1,
      decayScale: 1,
      snap: 0.5,
      chokeGroup: null,
      choking: false,
      chokeGain: 1,
      age: 0,
      elapsed: 0,
      phase: 0,
      phaseB: 0,
      hatPhases: [0, 0, 0, 0, 0, 0],
      rng: new XorShift32((this.baseSeed + (i + 1) * 7919) >>> 0),
      filter: new StateVariableFilter(),
    }));
  }

  configurePad(kind, cfg = {}) {
    if (!Object.hasOwn(this.padConfigs, kind) || !cfg || typeof cfg !== 'object') return;
    Object.assign(this.padConfigs[kind], cfg);
  }

  activeVoices() {
    let n = 0;
    for (const v of this.voices) if (v.active) n++;
    return n;
  }

  trigger(kind, velocity = 0.85, panOffset = 0, overrides = null) {
    if (!Object.hasOwn(this.padConfigs, kind)) return;
    const pad = this.padConfigs[kind];
    const vel = clamp(Number.isFinite(velocity) ? velocity : 0.85, 0, 1);
    if (vel <= 0) return;

    if (pad.chokeGroup !== null) {
      for (const v of this.voices) {
        if (v.active && v.chokeGroup === pad.chokeGroup && v.kind !== kind) {
          v.choking = true;
        }
      }
    }

    let idx = this.voices.findIndex((v) => !v.active);
    if (idx < 0) {
      let oldest = Infinity;
      idx = 0;
      for (let i = 0; i < this.voices.length; i++) {
        if (this.voices[i].age < oldest) {
          oldest = this.voices[i].age;
          idx = i;
        }
      }
    }

    this.ageCounter += 1;
    const pan = clamp(pad.pan + (panOffset || 0), -1, 1);
    const [panL, panR] = equalPowerPan(pan);
    const tune = overrides?.tune ?? pad.tune;
    const decay = overrides?.decay ?? pad.decay;
    const tone = overrides?.tone ?? pad.tone;
    const snap = overrides?.snap ?? pad.snap;

    const v = this.voices[idx];
    v.active = true;
    v.kind = kind;
    v.velocity = vel;
    v.level = clamp(overrides?.level ?? pad.level, 0, 2);
    v.panL = panL;
    v.panR = panR;
    v.tuneRatio = Math.pow(2, clamp(tune, -24, 24) / 12);
    v.decayScale = clamp(decay, 0.05, 4);
    v.snap = clamp(snap, 0, 1);
    v.chokeGroup = pad.chokeGroup;
    v.choking = false;
    v.chokeGain = 1;
    v.age = this.ageCounter;
    v.elapsed = 0;
    v.phase = 0;
    v.phaseB = 0;
    v.hatPhases.fill(0);
    v.rng = new XorShift32((this.baseSeed ^ Math.imul(this.ageCounter, 2654435761)) >>> 0);
    v.filter.reset();
    initDrumFilter(v.filter, kind, tone);
  }

  processStereoAdd(left, right, startIdx, count, sampleRate) {
    const sr = Number.isFinite(sampleRate) ? Math.max(1000, sampleRate) : 48000;
    const dt = 1 / sr;
    const chokeStep = 1 / Math.max(1, 0.004 * sr);
    const master = clamp(this.masterGain, 0, 2);

    for (const v of this.voices) {
      if (!v.active) continue;
      for (let i = 0; i < count; i++) {
        if (v.choking) {
          v.chokeGain = Math.max(0, v.chokeGain - chokeStep);
          if (v.chokeGain <= 0) {
            v.active = false;
            break;
          }
        }
        const [s, alive] = synthDrumSample(v, v.tuneRatio, v.decayScale, v.snap, v.elapsed, dt, sr);
        if (!alive) {
          v.active = false;
          break;
        }
        const out = sanitizeSample(s) * v.velocity * v.level * master * v.chokeGain;
        const pos = startIdx + i;
        left[pos] = sanitizeSample(left[pos] + out * v.panL);
        right[pos] = sanitizeSample(right[pos] + out * v.panR);
        v.elapsed += dt;
      }
    }
  }
}

// 3-oscillator stereo polyphonic synth ported from ThreeXOscSynth in synth.rs.
const DEFAULT_3XOSC_SLOT = {
  waveform: 'saw',
  coarse: 0,
  fine: 0,
  phase: 0,
  stereoDetune: 0,
  pulseWidth: 0.5,
};

export class ThreeXOscSynth {
  constructor(params = {}, seed = 1) {
    const slots = params.oscs || [params.osc1, params.osc2, params.osc3];
    this.params = {
      oscs: [0, 1, 2].map((i) => ({ ...DEFAULT_3XOSC_SLOT, ...(slots[i] || {}) })),
      osc2Mix: clamp(params.osc2Mix ?? params.osc2_mix ?? 0.5, 0, 1),
      osc3Mix: clamp(params.osc3Mix ?? params.osc3_mix ?? 0.35, 0, 1),
      amOsc3: Boolean(params.amOsc3 ?? params.am_osc3 ?? false),
      filterMode: params.filterMode ?? params.filter_mode ?? 'lowpass',
      filterCutoff: clamp(params.filterCutoff ?? params.filter_cutoff_hz ?? params.cutoff_hz ?? 8500, 20, 20000),
      filterResonance: clamp(params.filterResonance ?? params.filter_resonance ?? params.resonance ?? 0.15, 0, 0.98),
      envelope: sanitizeDahdsr(params.envelope || params.dahdsr || {}),
      gain: clamp(params.gain ?? 0.35, 0, 2),
    };
    this.ageCounter = 0;
    const baseSeed = (seed >>> 0) || 1;
    this.voices = Array.from({ length: 32 }, (_, i) => {
      const sb = (baseSeed + (i + 1) * 1009) >>> 0;
      return {
        active: false,
        released: false,
        pitch: 60,
        velocity: 0,
        panL: FRAC_1_SQRT_2,
        panR: FRAC_1_SQRT_2,
        age: 0,
        oscsL: [new Oscillator('saw', sb + 1), new Oscillator('saw', sb + 2), new Oscillator('triangle', sb + 3)],
        oscsR: [new Oscillator('saw', sb + 101), new Oscillator('saw', sb + 102), new Oscillator('triangle', sb + 103)],
        filter: new StereoStateVariableFilter(),
        env: new DahdsrEnvelope(this.params.envelope),
      };
    });
  }

  activeVoices() {
    let n = 0;
    for (const v of this.voices) if (v.active) n++;
    return n;
  }

  noteOn(pitch, vel = 0.85, pan = 0) {
    const velocity = Number.isFinite(vel) ? clamp(vel, 0, 1) : 0;
    if (velocity <= 0) {
      this.noteOff(pitch);
      return;
    }
    const idx = selectVoiceSlot(this.voices, pitch, (v) => [v.active, v.released, v.pitch, v.env.level, v.age]);
    this.ageCounter += 1;
    const [panL, panR] = equalPowerPan(pan);
    const v = this.voices[idx];
    v.active = true;
    v.released = false;
    v.pitch = pitch;
    v.velocity = velocity;
    v.panL = panL;
    v.panR = panR;
    v.age = this.ageCounter;

    for (let s = 0; s < 3; s++) {
      const slot = this.params.oscs[s];
      v.oscsL[s].setWaveform(slot.waveform);
      v.oscsR[s].setWaveform(slot.waveform);
      v.oscsL[s].setPulseWidth(slot.pulseWidth ?? 0.5);
      v.oscsR[s].setPulseWidth(slot.pulseWidth ?? 0.5);
      v.oscsL[s].resetPhase(slot.phase || 0);
      v.oscsR[s].resetPhase(slot.phase || 0);
    }
    v.filter.reset();
    v.filter.setParams(this.params.filterMode, this.params.filterCutoff, this.params.filterResonance);
    v.env.setParams(this.params.envelope);
    v.env.noteOn();
  }

  noteOff(pitch) {
    for (const v of this.voices) {
      if (v.active && !v.released && v.pitch === pitch) {
        v.released = true;
        v.env.noteOff();
      }
    }
  }

  allNotesOff() {
    for (const v of this.voices) {
      if (v.active) {
        v.released = true;
        v.env.noteOff();
      }
    }
  }

  processStereoAdd(left, right, startIdx, count, sampleRate) {
    const sr = Number.isFinite(sampleRate) ? Math.max(1000, sampleRate) : 48000;
    const { oscs, osc2Mix, osc3Mix, amOsc3, gain } = this.params;
    const normAdd = 1 / (1 + osc2Mix + osc3Mix);
    const norm12 = 1 / (1 + osc2Mix);

    for (const v of this.voices) {
      if (!v.active) continue;
      const freqsL = [0, 0, 0];
      const freqsR = [0, 0, 0];
      for (let s = 0; s < 3; s++) {
        const slot = oscs[s];
        const fine = clamp(slot.fine || 0, -100, 100);
        const detune = clamp(slot.stereoDetune ?? slot.stereo_detune ?? 0, -50, 50);
        const center = v.pitch + (slot.coarse || 0) + fine / 100;
        freqsL[s] = midiToHz(center - (detune * 0.5) / 100);
        freqsR[s] = midiToHz(center + (detune * 0.5) / 100);
      }
      const ampScale = v.velocity * gain;
      for (let i = 0; i < count; i++) {
        const env = v.env.nextSample(sr);
        if (!v.env.isActive()) {
          v.active = false;
          break;
        }
        let sL = v.oscsL[0].nextSample(freqsL[0], sr);
        let sR = v.oscsR[0].nextSample(freqsR[0], sr);
        const o2L = osc2Mix > 0 ? v.oscsL[1].nextSample(freqsL[1], sr) : 0;
        const o2R = osc2Mix > 0 ? v.oscsR[1].nextSample(freqsR[1], sr) : 0;
        const o3L = osc3Mix > 0 ? v.oscsL[2].nextSample(freqsL[2], sr) : 0;
        const o3R = osc3Mix > 0 ? v.oscsR[2].nextSample(freqsR[2], sr) : 0;
        if (amOsc3) {
          const m12L = (sL + osc2Mix * o2L) * norm12;
          const m12R = (sR + osc2Mix * o2R) * norm12;
          sL = m12L * ((1 - osc3Mix) + osc3Mix * (0.5 + 0.5 * o3L));
          sR = m12R * ((1 - osc3Mix) + osc3Mix * (0.5 + 0.5 * o3R));
        } else {
          sL = (sL + osc2Mix * o2L + osc3Mix * o3L) * normAdd;
          sR = (sR + osc2Mix * o2R + osc3Mix * o3R) * normAdd;
        }
        const [fL, fR] = v.filter.processFrame(sL, sR, sr);
        const amp = env * ampScale;
        const pos = startIdx + i;
        left[pos] = sanitizeSample(left[pos] + fL * amp * v.panL);
        right[pos] = sanitizeSample(right[pos] + fR * amp * v.panR);
      }
    }
  }
}

// 2-operator FM synth with modulator envelope and self-feedback ported from FmSynth in synth.rs.
export class FmSynth {
  constructor(params = {}) {
    const modEnvSrc = params.modEnvelope || params.mod_envelope || {
      delay: 0,
      attack: 0.002,
      hold: 0,
      decay: params.modDecay ?? params.mod_decay_s ?? 0.35,
      sustain: params.modSustain ?? 0.15,
      release: 0.15,
    };
    this.params = {
      carrierRatio: clamp(params.carrierRatio ?? params.carrier_ratio ?? 1, 0.125, 16),
      modulatorRatio: clamp(params.modulatorRatio ?? params.mod_ratio ?? params.ratio ?? 2, 0.125, 16),
      modIndex: clamp(params.modIndex ?? params.mod_index ?? params.index ?? 2.5, 0, 24),
      feedback: clamp(params.feedback ?? 0.12, 0, 1),
      modEnvelope: sanitizeDahdsr(modEnvSrc),
      ampEnvelope: sanitizeDahdsr(params.ampEnvelope || params.amp_envelope || params.envelope || params.dahdsr || {}),
      filterMode: params.filterMode ?? params.filter_mode ?? 'lowpass',
      filterCutoff: clamp(params.filterCutoff ?? params.filter_cutoff_hz ?? params.cutoff_hz ?? 14000, 20, 20000),
      filterResonance: clamp(params.filterResonance ?? params.filter_resonance ?? params.resonance ?? 0.1, 0, 0.98),
      gain: clamp(params.gain ?? 0.38, 0, 2),
    };
    this.ageCounter = 0;
    this.voices = Array.from({ length: 32 }, () => ({
      active: false,
      released: false,
      pitch: 60,
      velocity: 0,
      panL: FRAC_1_SQRT_2,
      panR: FRAC_1_SQRT_2,
      age: 0,
      carrier: new Oscillator('sine'),
      modulator: new Oscillator('sine'),
      prevMod: 0,
      prevMod2: 0,
      modEnv: new DahdsrEnvelope(this.params.modEnvelope),
      ampEnv: new DahdsrEnvelope(this.params.ampEnvelope),
      filter: new StereoStateVariableFilter(),
    }));
  }

  activeVoices() {
    let n = 0;
    for (const v of this.voices) if (v.active) n++;
    return n;
  }

  noteOn(pitch, vel = 0.85, pan = 0) {
    const velocity = Number.isFinite(vel) ? clamp(vel, 0, 1) : 0;
    if (velocity <= 0) {
      this.noteOff(pitch);
      return;
    }
    const idx = selectVoiceSlot(this.voices, pitch, (v) => [v.active, v.released, v.pitch, v.ampEnv.level, v.age]);
    this.ageCounter += 1;
    const [panL, panR] = equalPowerPan(pan);
    const v = this.voices[idx];
    v.active = true;
    v.released = false;
    v.pitch = pitch;
    v.velocity = velocity;
    v.panL = panL;
    v.panR = panR;
    v.age = this.ageCounter;
    v.carrier.reset();
    v.modulator.reset();
    v.prevMod = 0;
    v.prevMod2 = 0;
    v.modEnv.setParams(this.params.modEnvelope);
    v.ampEnv.setParams(this.params.ampEnvelope);
    v.modEnv.noteOn();
    v.ampEnv.noteOn();
    v.filter.reset();
    v.filter.setParams(this.params.filterMode, this.params.filterCutoff, this.params.filterResonance);
  }

  noteOff(pitch) {
    for (const v of this.voices) {
      if (v.active && !v.released && v.pitch === pitch) {
        v.released = true;
        v.modEnv.noteOff();
        v.ampEnv.noteOff();
      }
    }
  }

  allNotesOff() {
    for (const v of this.voices) {
      if (v.active) {
        v.released = true;
        v.modEnv.noteOff();
        v.ampEnv.noteOff();
      }
    }
  }

  processStereoAdd(left, right, startIdx, count, sampleRate) {
    const sr = Number.isFinite(sampleRate) ? Math.max(1000, sampleRate) : 48000;
    const { carrierRatio, modulatorRatio, modIndex, gain } = this.params;
    const feedback = this.params.feedback * 0.35;

    for (const v of this.voices) {
      if (!v.active) continue;
      const baseHz = midiToHz(v.pitch);
      const carHz = baseHz * carrierRatio;
      const modHz = baseHz * modulatorRatio;
      const ampScale = v.velocity * gain;

      for (let i = 0; i < count; i++) {
        const ampEnv = v.ampEnv.nextSample(sr);
        if (!v.ampEnv.isActive()) {
          v.active = false;
          break;
        }
        const modEnv = v.modEnv.nextSample(sr);
        const fbCycles = (v.prevMod + v.prevMod2) * 0.5 * feedback;
        const modSig = v.modulator.nextSamplePm(modHz, fbCycles, sr);
        v.prevMod2 = v.prevMod;
        v.prevMod = modSig;
        const pmCycles = (modSig * modIndex * modEnv) / TAU;
        const carSig = v.carrier.nextSamplePm(carHz, pmCycles, sr);
        const [fL, fR] = v.filter.processFrame(carSig, carSig, sr);
        const amp = ampEnv * ampScale;
        const pos = startIdx + i;
        left[pos] = sanitizeSample(left[pos] + fL * amp * v.panL);
        right[pos] = sanitizeSample(right[pos] + fR * amp * v.panR);
      }
    }
  }
}

// Polyphonic Karplus-Strong plucked-string instrument for tracks.
export class PluckSynth {
  constructor(params = {}, seed = 1) {
    this.params = {
      damping: clamp(params.damping ?? 0.35, 0.02, 0.95),
      brightness: clamp(params.brightness ?? 0.72, 0, 1),
      decay: clamp(params.decay ?? 0.996, 0.92, 0.9994),
      release: clamp(params.release ?? 0.15, 0.01, 2),
      gain: clamp(params.gain ?? 0.55, 0, 2),
    };
    this.baseSeed = (seed >>> 0) || 1;
    this.ageCounter = 0;
    this.voices = [];
  }

  activeVoices() {
    return this.voices.length;
  }

  noteOn(pitch, vel = 0.85, pan = 0, sampleRate = 48000) {
    const velocity = clamp(Number.isFinite(vel) ? vel : 0.85, 0, 1);
    if (velocity <= 0) return;
    if (this.voices.length >= 24) this.voices.shift();
    this.ageCounter += 1;
    const [panL, panR] = equalPowerPan(pan);
    const hz = midiToHz(pitch);
    const seed = (this.baseSeed ^ Math.imul(this.ageCounter, 2654435761)) >>> 0;
    this.voices.push({
      pitch,
      velocity,
      panL,
      panR,
      released: false,
      releaseGain: 1,
      quietCount: 0,
      string: new KarplusPluck(hz, sampleRate, { ...this.params, seed }),
    });
  }

  noteOff(pitch) {
    for (const v of this.voices) {
      if (!v.released && v.pitch === pitch) v.released = true;
    }
  }

  allNotesOff() {
    for (const v of this.voices) v.released = true;
  }

  processStereoAdd(left, right, startIdx, count, sampleRate) {
    const sr = Math.max(1000, sampleRate || 48000);
    const relMul = Math.exp(-1 / (this.params.release * sr));
    const gain = this.params.gain;

    for (let vi = this.voices.length - 1; vi >= 0; vi--) {
      const v = this.voices[vi];
      let dead = false;
      for (let i = 0; i < count; i++) {
        const s = v.string.nextSample();
        if (v.released) {
          v.releaseGain *= relMul;
          if (v.releaseGain < 1e-4) {
            dead = true;
            break;
          }
        }
        const out = s * v.velocity * gain * v.releaseGain;
        if (Math.abs(out) < 1e-5) {
          v.quietCount += 1;
          if (v.quietCount > sr * 0.08) {
            dead = true;
            break;
          }
        } else {
          v.quietCount = 0;
        }
        const pos = startIdx + i;
        left[pos] = sanitizeSample(left[pos] + out * v.panL);
        right[pos] = sanitizeSample(right[pos] + out * v.panR);
      }
      if (dead) this.voices.splice(vi, 1);
    }
  }
}

// ============================================================================
// Stereo Audio Effects ported from delay.rs, reverb.rs, dynamics.rs, saturator.rs, eq.rs, utility.rs
// ============================================================================

function readDelayFrac(buf, writeIdx, delaySamples, bufLen) {
  const d = clamp(delaySamples, 0, bufLen - 1);
  const whole = Math.floor(d);
  const frac = d - whole;
  let newer = writeIdx + bufLen - whole;
  if (newer >= bufLen) newer -= bufLen;
  const older = newer === 0 ? bufLen - 1 : newer - 1;
  return buf[newer] + (buf[older] - buf[newer]) * frac;
}

export class StereoDelay {
  constructor(params = {}, sampleRate = 48000) {
    const sr = dspSr(sampleRate, 8000);
    this.delayMs = dspNum(params.delay_ms ?? params.delayMs ?? params.time_ms ?? params.time, 375, 1, 2000);
    this.stereoOffsetMs = dspNum(params.stereo_offset_ms ?? params.stereoOffsetMs, 0, -100, 100);
    this.feedback = dspNum(params.feedback, 0.45, 0, 0.95);
    this.pingPong = Boolean(params.ping_pong ?? params.pingPong ?? false);
    this.feedbackLpHz = dspNum(params.feedback_lp_hz ?? params.feedbackLpHz ?? params.lp_cutoff_hz, 6500, 150, 0.45 * sr);
    this.saturation = dspNum(params.saturation, 0.15, 0, 1);
    this.mix = dspNum(params.mix, 0.35, 0, 1);

    const maxMs = Math.max(this.delayMs + Math.abs(this.stereoOffsetMs) + 10, 50);
    const bufLen = Math.ceil((maxMs / 1000) * sr) + 8;
    this.bufL = new Float32Array(bufLen);
    this.bufR = new Float32Array(bufLen);
    this.writeIdx = 0;
    this.lpL = 0;
    this.lpR = 0;
  }

  processStereo(left, right, sampleRate) {
    const len = Math.min(left.length, right.length);
    if (len === 0 || this.mix <= 0) return;
    const sr = Math.max(1000, sampleRate || 48000);
    const bufLen = this.bufL.length;
    const maxDel = bufLen - 2;
    const targetL = clamp(Math.max(1, this.delayMs - this.stereoOffsetMs * 0.5) * 0.001 * sr, 1, maxDel);
    const targetR = clamp(Math.max(1, this.delayMs + this.stereoOffsetMs * 0.5) * 0.001 * sr, 1, maxDel);
    const lpCoeff = Math.exp((-TAU * clamp(this.feedbackLpHz, 150, 0.45 * sr)) / sr);
    const sat = this.saturation;
    const satDrive = 1 + sat * 2.5;
    const fb = this.feedback;
    const mix = this.mix;

    for (let i = 0; i < len; i++) {
      const wetL = readDelayFrac(this.bufL, this.writeIdx, targetL, bufLen);
      const wetR = readDelayFrac(this.bufR, this.writeIdx, targetR, bufLen);

      this.lpL = sanitizeSample(wetL * (1 - lpCoeff) + this.lpL * lpCoeff);
      this.lpR = sanitizeSample(wetR * (1 - lpCoeff) + this.lpR * lpCoeff);

      const fbL = sat > 0 ? (Math.tanh(this.lpL * satDrive) / satDrive) * fb : this.lpL * fb;
      const fbR = sat > 0 ? (Math.tanh(this.lpR * satDrive) / satDrive) * fb : this.lpR * fb;

      const dryL = sanitizeSample(left[i]);
      const dryR = sanitizeSample(right[i]);

      if (this.pingPong) {
        const monoIn = 0.5 * (dryL + dryR);
        this.bufL[this.writeIdx] = sanitizeSample(monoIn + fbR);
        this.bufR[this.writeIdx] = sanitizeSample(fbL);
      } else {
        this.bufL[this.writeIdx] = sanitizeSample(dryL + fbL);
        this.bufR[this.writeIdx] = sanitizeSample(dryR + fbR);
      }

      this.writeIdx += 1;
      if (this.writeIdx >= bufLen) this.writeIdx = 0;

      left[i] = sanitizeSample(dryL * (1 - mix) + wetL * mix);
      right[i] = sanitizeSample(dryR * (1 - mix) + wetR * mix);
    }
  }
}

// Freeverb/Schroeder 8-comb + 4-allpass stereo reverb ported from reverb.rs.
const COMB_TUNINGS_44K = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASS_TUNINGS_44K = [556, 441, 341, 225];
const STEREO_SPREAD_44K = 23;

export class AlgorithmicReverb {
  constructor(params = {}, sampleRate = 48000) {
    const sr = dspSr(sampleRate, 8000);
    this.roomSize = dspNum(params.room_size ?? params.roomSize ?? params.size, 0.65, 0, 1);
    this.decay = dspNum(params.decay, 0.65, 0, 1);
    this.damping = dspNum(params.damping, 0.4, 0, 1);
    this.preDelayMs = dspNum(params.pre_delay_ms ?? params.preDelayMs ?? params.pre_delay, 12, 0, 250);
    this.width = dspNum(params.width, 1, 0, 1);
    this.mix = dspNum(params.mix, 0.28, 0, 1);

    const srScale = sr / 44100;
    const sizeScale = (0.55 + 0.45 * this.roomSize) * srScale;

    this.combsL = COMB_TUNINGS_44K.map((t) => ({
      buf: new Float32Array(Math.max(8, Math.round(t * sizeScale))),
      idx: 0,
      store: 0,
    }));
    this.combsR = COMB_TUNINGS_44K.map((t) => ({
      buf: new Float32Array(Math.max(8, Math.round((t + STEREO_SPREAD_44K) * sizeScale))),
      idx: 0,
      store: 0,
    }));
    this.allpassL = ALLPASS_TUNINGS_44K.map((t) => ({
      buf: new Float32Array(Math.max(8, Math.round(t * srScale))),
      idx: 0,
    }));
    this.allpassR = ALLPASS_TUNINGS_44K.map((t) => ({
      buf: new Float32Array(Math.max(8, Math.round((t + STEREO_SPREAD_44K) * srScale))),
      idx: 0,
    }));
    const pdLen = Math.max(8, Math.ceil(0.25 * sr) + 4);
    this.preDelayL = new Float32Array(pdLen);
    this.preDelayR = new Float32Array(pdLen);
    this.preDelayIdx = 0;
  }

  processStereo(left, right, sampleRate) {
    const len = Math.min(left.length, right.length);
    if (len === 0 || this.mix <= 0) return;
    const sr = clamp(sampleRate || 48000, 8000, 192000);

    const rtFactor = clamp(0.4 * this.roomSize + 0.6 * this.decay, 0, 1);
    const feedback = 0.68 + rtFactor * 0.275;
    const damp1 = this.damping * 0.65;
    const damp2 = 1 - damp1;
    const wet1 = 0.5 * (1 + this.width);
    const wet2 = 0.5 * (1 - this.width);
    const inputGain = 0.015;
    const mix = this.mix;

    const pdLen = this.preDelayL.length;
    const pdSamples = Math.min(Math.round(this.preDelayMs * 0.001 * sr), pdLen - 1);

    for (let i = 0; i < len; i++) {
      const dryL = sanitizeSample(left[i]);
      const dryR = sanitizeSample(right[i]);

      this.preDelayL[this.preDelayIdx] = dryL;
      this.preDelayR[this.preDelayIdx] = dryR;
      let readIdx = this.preDelayIdx + pdLen - pdSamples;
      if (readIdx >= pdLen) readIdx -= pdLen;
      const feedIn = (this.preDelayL[readIdx] + this.preDelayR[readIdx]) * inputGain;
      this.preDelayIdx += 1;
      if (this.preDelayIdx >= pdLen) this.preDelayIdx = 0;

      let accL = 0;
      let accR = 0;
      for (let c = 0; c < 8; c++) {
        const cl = this.combsL[c];
        const outL = cl.buf[cl.idx];
        cl.store = sanitizeSample(outL * damp2 + cl.store * damp1);
        cl.buf[cl.idx] = sanitizeSample(feedIn + cl.store * feedback);
        cl.idx = cl.idx + 1 >= cl.buf.length ? 0 : cl.idx + 1;
        accL += outL;

        const cr = this.combsR[c];
        const outR = cr.buf[cr.idx];
        cr.store = sanitizeSample(outR * damp2 + cr.store * damp1);
        cr.buf[cr.idx] = sanitizeSample(feedIn + cr.store * feedback);
        cr.idx = cr.idx + 1 >= cr.buf.length ? 0 : cr.idx + 1;
        accR += outR;
      }

      for (let a = 0; a < 4; a++) {
        const al = this.allpassL[a];
        const boL = al.buf[al.idx];
        al.buf[al.idx] = sanitizeSample(accL + boL * 0.5);
        accL = -accL + boL;
        al.idx = al.idx + 1 >= al.buf.length ? 0 : al.idx + 1;

        const ar = this.allpassR[a];
        const boR = ar.buf[ar.idx];
        ar.buf[ar.idx] = sanitizeSample(accR + boR * 0.5);
        accR = -accR + boR;
        ar.idx = ar.idx + 1 >= ar.buf.length ? 0 : ar.idx + 1;
      }

      const wetL = accL * wet1 + accR * wet2;
      const wetR = accR * wet1 + accL * wet2;

      left[i] = sanitizeSample(dryL * (1 - mix) + wetL * mix);
      right[i] = sanitizeSample(dryR * (1 - mix) + wetR * mix);
    }
  }
}

// Soft-knee compressor + soft-clipper + brickwall limiter ported from dynamics.rs.
export class CompressorLimiter {
  constructor(params = {}) {
    this.thresholdDb = dspNum(params.threshold_db ?? params.thresholdDb ?? params.threshold, -12, -60, 0);
    this.ratio = dspNum(params.ratio, 4, 1, 100);
    this.kneeDb = dspNum(params.knee_db ?? params.kneeDb ?? params.knee, 3, 0, 24);
    this.attackMs = dspNum(params.attack_ms ?? params.attackMs ?? params.attack, 5, 0.05, 500);
    this.releaseMs = dspNum(params.release_ms ?? params.releaseMs ?? params.release, 80, 1, 3000);
    this.makeupDb = dspNum(params.makeup_db ?? params.makeupDb ?? params.makeup, 0, -24, 36);
    this.ceilingDb = dspNum(params.ceiling_db ?? params.ceilingDb ?? params.ceiling, -0.3, -36, 0);
    this.limiterEnabled = params.limiter_enabled ?? params.limiterEnabled ?? true;
    this.softClip = typeof params.soft_clip === 'boolean'
      ? (params.soft_clip ? 0.5 : 0)
      : dspNum(params.soft_clip ?? params.softClip, 0, 0, 1);
    this.mix = dspNum(params.mix, 1, 0, 1);
    this.compGrDb = 0;
    this.limGain = 1;
  }

  processStereo(left, right, sampleRate) {
    const len = Math.min(left.length, right.length);
    if (len === 0 || this.mix <= 0) return;
    const sr = Math.max(1000, sampleRate || 48000);

    const thresholdDb = this.thresholdDb;
    const ratio = this.ratio;
    const kneeDb = this.kneeDb;
    const makeupDb = this.makeupDb;
    const ceilingLin = Math.max(1e-4, dbToLinear(this.ceilingDb));
    const softClip = this.softClip;
    const mix = this.mix;

    const attCoeff = Math.exp(-1 / (this.attackMs * 0.001 * sr));
    const relCoeff = Math.exp(-1 / (this.releaseMs * 0.001 * sr));
    const limRelCoeff = Math.exp(-1 / (0.045 * sr));
    const slope = 1 - 1 / ratio;
    const halfKnee = 0.5 * kneeDb;
    const kneeOn = kneeDb > 0.01;
    const kneeStartLin = Math.max(1e-6, dbToLinear(thresholdDb - (kneeOn ? halfKnee : 0)));
    const makeupLin = dbToLinear(makeupDb);
    const satDrive = 1 + softClip * 1.5;
    const satNorm = ceilingLin / Math.tanh(satDrive);
    const satIn = satDrive / ceilingLin;

    let compGrDb = this.compGrDb;
    let limGain = this.limGain;

    for (let i = 0; i < len; i++) {
      const dryL = sanitizeSample(left[i]);
      const dryR = sanitizeSample(right[i]);
      const inPeak = Math.max(Math.abs(dryL), Math.abs(dryR));

      let targetGr = 0;
      if (inPeak > kneeStartLin) {
        const overDb = linearToDb(inPeak) - thresholdDb;
        if (!kneeOn) targetGr = Math.max(0, overDb * slope);
        else if (overDb >= halfKnee) targetGr = overDb * slope;
        else {
          const x = Math.max(0, overDb + halfKnee);
          targetGr = (slope * x * x) / (2 * kneeDb);
        }
      }

      const coeff = targetGr > compGrDb ? attCoeff : relCoeff;
      compGrDb = Math.max(0, targetGr + coeff * (compGrDb - targetGr));
      if (compGrDb < 1e-5) compGrDb = 0;

      const compGain = compGrDb === 0 ? makeupLin : dbToLinear(makeupDb - compGrDb);
      let wetL = dryL * compGain;
      let wetR = dryR * compGain;

      if (softClip > 0) {
        const shL = satNorm * Math.tanh(wetL * satIn);
        const shR = satNorm * Math.tanh(wetR * satIn);
        wetL = wetL * (1 - softClip) + shL * softClip;
        wetR = wetR * (1 - softClip) + shR * softClip;
      }

      if (this.limiterEnabled) {
        const postPeak = Math.max(Math.abs(wetL), Math.abs(wetR));
        const targetLim = postPeak > ceilingLin && postPeak > 1e-9 ? ceilingLin / postPeak : 1;
        if (targetLim < limGain) limGain = targetLim;
        else limGain = targetLim + limRelCoeff * (limGain - targetLim);
        limGain = clamp(limGain, 1e-5, 1);
        wetL = clamp(wetL * limGain, -ceilingLin, ceilingLin);
        wetR = clamp(wetR * limGain, -ceilingLin, ceilingLin);
      }

      left[i] = sanitizeSample(dryL * (1 - mix) + wetL * mix);
      right[i] = sanitizeSample(dryR * (1 - mix) + wetR * mix);
    }

    this.compGrDb = Number.isFinite(compGrDb) ? compGrDb : 0;
    this.limGain = Number.isFinite(limGain) ? limGain : 1;
  }
}

// Soft clipper / harmonic saturator with tilt EQ ported from saturator.rs.
function cubicSoftClip(x) {
  const u = clamp(x / 1.5, -1, 1);
  return 1.5 * (u - (u * u * u) / 3);
}

export class SoftSaturator {
  constructor(params = {}) {
    this.drive = dspNum(params.drive, 1.8, 0.1, 20);
    this.tone = dspNum(params.tone, 0, -1, 1);
    const m = String(params.mode || 'tanh').toLowerCase().replace(/[\s_-]+/g, '');
    this.mode = m === 'softclip' ? 'soft_clip' : m === 'tube' ? 'tube' : 'tanh';
    this.outputGainDb = dspNum(params.output_gain_db ?? params.outputGainDb ?? params.gain, 0, -24, 24);
    this.mix = dspNum(params.mix, 1, 0, 1);
    this.lpL = 0; this.lpR = 0;
    this.dcXL = 0; this.dcYL = 0;
    this.dcXR = 0; this.dcYR = 0;
  }

  processStereo(left, right, sampleRate) {
    const len = Math.min(left.length, right.length);
    if (len === 0 || this.mix <= 0) return;
    const sr = Math.max(1000, sampleRate || 48000);
    const lpCoeff = Math.exp((-TAU * 1000) / sr);
    const lowGain = 1 - this.tone * 0.5;
    const highGain = 1 + this.tone * 0.5;
    const dcR = 1 - Math.min((TAU * 12) / sr, 0.05);
    const outGain = dbToLinear(this.outputGainDb);
    const drive = this.drive;
    const mix = this.mix;

    for (let i = 0; i < len; i++) {
      const dryL = sanitizeSample(left[i]);
      const dryR = sanitizeSample(right[i]);
      this.lpL = sanitizeSample(dryL * (1 - lpCoeff) + this.lpL * lpCoeff);
      this.lpR = sanitizeSample(dryR * (1 - lpCoeff) + this.lpR * lpCoeff);

      const tL = this.lpL * lowGain + (dryL - this.lpL) * highGain;
      const tR = this.lpR * lowGain + (dryR - this.lpR) * highGain;

      let wetL;
      let wetR;
      if (this.mode === 'soft_clip') {
        wetL = cubicSoftClip(tL * drive);
        wetR = cubicSoftClip(tR * drive);
      } else if (this.mode === 'tube') {
        const uL = tL * drive;
        const uR = tR * drive;
        const nL = Math.tanh(uL + 0.18 * uL * uL);
        const nR = Math.tanh(uR + 0.18 * uR * uR);
        wetL = nL - this.dcXL + dcR * this.dcYL;
        this.dcXL = nL;
        this.dcYL = sanitizeSample(wetL);
        wetR = nR - this.dcXR + dcR * this.dcYR;
        this.dcXR = nR;
        this.dcYR = sanitizeSample(wetR);
      } else {
        wetL = Math.tanh(tL * drive);
        wetR = Math.tanh(tR * drive);
      }

      wetL *= outGain;
      wetR *= outGain;
      left[i] = sanitizeSample(dryL * (1 - mix) + wetL * mix);
      right[i] = sanitizeSample(dryR * (1 - mix) + wetR * mix);
    }
  }
}

// Multi-band RBJ cookbook parametric EQ ported from eq.rs.
function computeRbjCoeffs(band, sampleRate) {
  const sr = dspSr(sampleRate, 1000);
  const fc = dspNum(band.freq ?? band.freq_hz, 1000, 10, 0.48 * sr);
  const q = dspNum(band.q, 1, 0.1, 24);
  const gainDb = dspNum(band.gain ?? band.gain_db, 0, -36, 36);
  const kind = String(band.kind || band.type || 'bell').toLowerCase().replace(/[\s_-]+/g, '');

  const w0 = (TAU * fc) / sr;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * q);
  const A = Math.pow(10, gainDb / 40);

  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (kind === 'lowpass' || kind === 'lp') {
    b0 = (1 - cosW0) * 0.5;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else if (kind === 'highpass' || kind === 'hp') {
    b0 = (1 + cosW0) * 0.5;
    b1 = -(1 + cosW0);
    b2 = (1 + cosW0) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else if (kind === 'lowshelf' || kind === 'low') {
    const tsa = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) - (A - 1) * cosW0 + tsa);
    b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
    b2 = A * ((A + 1) - (A - 1) * cosW0 - tsa);
    a0 = (A + 1) + (A - 1) * cosW0 + tsa;
    a1 = -2 * ((A - 1) + (A + 1) * cosW0);
    a2 = (A + 1) + (A - 1) * cosW0 - tsa;
  } else if (kind === 'highshelf' || kind === 'high') {
    const tsa = 2 * Math.sqrt(A) * alpha;
    b0 = A * ((A + 1) + (A - 1) * cosW0 + tsa);
    b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
    b2 = A * ((A + 1) + (A - 1) * cosW0 - tsa);
    a0 = (A + 1) - (A - 1) * cosW0 + tsa;
    a1 = 2 * ((A - 1) - (A + 1) * cosW0);
    a2 = (A + 1) - (A - 1) * cosW0 - tsa;
  } else {
    // Bell / peaking
    b0 = 1 + alpha * A;
    b1 = -2 * cosW0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosW0;
    a2 = 1 - alpha / A;
  }

  const inv = 1 / a0;
  return { b0: b0 * inv, b1: b1 * inv, b2: b2 * inv, a1: a1 * inv, a2: a2 * inv };
}

export class ParametricEq {
  constructor(params = {}) {
    this.mix = clamp(params.mix ?? 1, 0, 1);
    if (Array.isArray(params.bands)) {
      this.bands = params.bands.slice(0, 12);
    } else {
      // Allow quick 3-band shorthand: { low, mid, high, mid_freq } in dB.
      this.bands = [];
      if (params.low !== undefined) this.bands.push({ kind: 'low_shelf', freq: params.low_freq ?? 120, q: 0.707, gain: params.low });
      if (params.mid !== undefined) this.bands.push({ kind: 'bell', freq: params.mid_freq ?? 1000, q: params.mid_q ?? 1, gain: params.mid });
      if (params.high !== undefined) this.bands.push({ kind: 'high_shelf', freq: params.high_freq ?? 6000, q: 0.707, gain: params.high });
      if (params.freq !== undefined && params.gain !== undefined) {
        this.bands.push({ kind: params.kind || 'bell', freq: params.freq, q: params.q ?? 1, gain: params.gain });
      }
    }
  }

  processStereo(left, right, sampleRate) {
    const len = Math.min(left.length, right.length);
    if (len === 0 || this.mix <= 0 || this.bands.length === 0) return;
    const mix = this.mix;

    const wetL = Float64Array.from(left.subarray(0, len));
    const wetR = Float64Array.from(right.subarray(0, len));

    for (const band of this.bands) {
      if (band.enabled === false) continue;
      const kind = String(band.kind || band.type || 'bell').toLowerCase().replace(/[\s_-]+/g, '');
      const gainDb = Number(band.gain ?? band.gain_db ?? 0);
      if ((kind === 'bell' || kind === 'lowshelf' || kind === 'highshelf' || kind === 'low' || kind === 'high') && Math.abs(gainDb) < 1e-4) {
        continue;
      }
      const c = computeRbjCoeffs(band, sampleRate);
      let z1L = 0, z2L = 0, z1R = 0, z2R = 0;
      for (let i = 0; i < len; i++) {
        const inL = wetL[i];
        const outL = c.b0 * inL + z1L;
        z1L = sanitizeSample(c.b1 * inL - c.a1 * outL + z2L);
        z2L = sanitizeSample(c.b2 * inL - c.a2 * outL);
        wetL[i] = outL;

        const inR = wetR[i];
        const outR = c.b0 * inR + z1R;
        z1R = sanitizeSample(c.b1 * inR - c.a1 * outR + z2R);
        z2R = sanitizeSample(c.b2 * inR - c.a2 * outR);
        wetR[i] = outR;
      }
    }

    const aliased = left === right;
    for (let i = 0; i < len; i++) {
      const dryL = left[i];
      const dryR = right[i];
      left[i] = sanitizeSample(dryL * (1 - mix) + wetL[i] * mix);
      if (!aliased) right[i] = sanitizeSample(dryR * (1 - mix) + wetR[i] * mix);
    }
  }
}

// Utility effects ported from utility.rs (Bitcrusher, Flanger, StereoEnhancer, BassBooster) + Chorus.
export class Bitcrusher {
  constructor(params = {}) {
    this.bits = dspNum(params.bits, 8, 1, 16);
    this.downsample = dspNum(params.downsample ?? params.rate_divide, 1, 1, 32);
    this.driveDb = dspNum(params.drive_db ?? params.driveDb, 0, -24, 24);
    this.mix = dspNum(params.mix, 1, 0, 1);
  }

  processStereo(left, right) {
    const len = Math.min(left.length, right.length);
    if (len === 0 || this.mix <= 0) return;
    const levels = Math.pow(2, this.bits - 1);
    const step = this.downsample;
    const drive = dbToLinear(this.driveDb);
    const wet = this.mix;
    const dry = 1 - wet;
    const aliased = left === right;
    let holdL = 0, holdR = 0, count = 0;

    for (let i = 0; i < len; i++) {
      const inL = sanitizeSample(left[i]);
      const inR = sanitizeSample(right[i]);
      if (count <= 0) {
        holdL = Math.round(clamp(inL * drive, -1, 1) * levels) / levels;
        holdR = Math.round(clamp(inR * drive, -1, 1) * levels) / levels;
        count += step;
      }
      count -= 1;
      left[i] = sanitizeSample(dry * inL + wet * holdL);
      if (!aliased) right[i] = sanitizeSample(dry * inR + wet * holdR);
    }
  }
}

export class StereoChorus {
  constructor(params = {}, sampleRate = 48000) {
    const sr = dspSr(sampleRate, 8000);
    this.rateHz = dspNum(params.rate ?? params.rate_hz, 1.2, 0.05, 10);
    this.depthMs = dspNum(params.depth_ms ?? params.depth, 3.5, 0.1, 15);
    this.delayMs = dspNum(params.delay_ms ?? params.delay, 12, 1, 30);
    this.feedback = dspNum(params.feedback, 0.15, -0.85, 0.85);
    this.mix = dspNum(params.mix, 0.4, 0, 1);

    const maxSamples = Math.ceil(((this.delayMs + this.depthMs + 5) / 1000) * sr) + 8;
    const len = 1 << Math.ceil(Math.log2(Math.max(16, maxSamples)));
    this.bufL = new Float32Array(len);
    this.bufR = new Float32Array(len);
    this.mask = len - 1;
    this.write = 0;
    this.phase = 0;
    this.fbL = 0;
    this.fbR = 0;
  }

  processStereo(left, right, sampleRate) {
    const len = Math.min(left.length, right.length);
    if (len === 0 || this.mix <= 0) return;
    const sr = Math.max(1000, sampleRate || 48000);
    const inc = this.rateHz / sr;
    const maxDel = this.mask - 2;
    const base = Math.min(this.delayMs * 0.001 * sr, maxDel);
    const depth = Math.min(this.depthMs * 0.001 * sr, Math.max(0, maxDel - base));
    const fbk = this.feedback;
    const wet = this.mix;
    const dry = 1 - wet;
    const mask = this.mask;

    const readRing = (buf, write, d) => {
      const dd = Math.max(1, d);
      const di = Math.floor(dd);
      const frac = dd - di;
      const a = buf[(write - di) & mask];
      const b = buf[(write - di - 1) & mask];
      return a + (b - a) * frac;
    };

    const aliased = left === right;
    for (let i = 0; i < len; i++) {
      const inL = sanitizeSample(left[i]);
      const inR = sanitizeSample(right[i]);
      const lfoL = 0.5 + 0.5 * Math.sin(this.phase * TAU);
      const lfoR = 0.5 + 0.5 * Math.sin((this.phase + 0.25) * TAU);
      this.phase += inc;
      if (this.phase >= 1) this.phase -= 1;

      this.bufL[this.write] = sanitizeSample(inL + this.fbL * fbk);
      this.bufR[this.write] = sanitizeSample(inR + this.fbR * fbk);
      const dL = readRing(this.bufL, this.write, base + depth * lfoL);
      const dR = readRing(this.bufR, this.write, base + depth * lfoR);
      this.fbL = dL;
      this.fbR = dR;
      this.write = (this.write + 1) & mask;

      left[i] = sanitizeSample(dry * inL + wet * 0.5 * (inL + dL));
      if (!aliased) right[i] = sanitizeSample(dry * inR + wet * 0.5 * (inR + dR));
    }
  }
}

export class StereoEnhancer {
  constructor(params = {}, sampleRate = 48000) {
    const sr = dspSr(sampleRate, 8000);
    this.width = dspNum(params.width, 1, 0, 2);
    this.haas = dspNum(params.haas, 0, 0, 1);
    this.mix = dspNum(params.mix, 1, 0, 1);
    const maxSamples = Math.ceil(0.025 * sr) + 8;
    const len = 1 << Math.ceil(Math.log2(Math.max(16, maxSamples)));
    this.buf = new Float32Array(len);
    this.mask = len - 1;
    this.write = 0;
  }

  processStereo(left, right, sampleRate) {
    const len = Math.min(left.length, right.length);
    if (len === 0 || this.mix <= 0) return;
    const sr = Math.max(1000, sampleRate || 48000);
    const w = this.width;
    const haas = this.haas;
    const wet = this.mix;
    const dry = 1 - wet;
    const delay = clamp(haas * 0.02 * sr, 1, this.mask - 2);
    const di = Math.floor(delay);
    const frac = delay - di;
    const mask = this.mask;

    for (let i = 0; i < len; i++) {
      const lIn = sanitizeSample(left[i]);
      const rIn = sanitizeSample(right[i]);
      const mid = 0.5 * (lIn + rIn);
      let side = 0.5 * (lIn - rIn) * w;
      if (haas > 0) {
        this.buf[this.write] = mid;
        const a = this.buf[(this.write - di) & mask];
        const b = this.buf[(this.write - di - 1) & mask];
        side += haas * 0.7 * (a + (b - a) * frac);
        this.write = (this.write + 1) & mask;
      }
      left[i] = sanitizeSample(dry * lIn + wet * (mid + side));
      right[i] = sanitizeSample(dry * rIn + wet * (mid - side));
    }
  }
}

export class BassBooster {
  constructor(params = {}) {
    this.freqHz = dspNum(params.freq ?? params.freq_hz, 90, 20, 400);
    this.gain = dspNum(params.gain, 2.0, 0, 10);
    this.ratio = dspNum(params.ratio, 2.0, 0.1, 10);
    this.mix = dspNum(params.mix, 1, 0, 1);
  }

  processStereo(left, right, sampleRate) {
    const len = Math.min(left.length, right.length);
    if (len === 0 || this.mix <= 0) return;
    const sr = dspSr(sampleRate, 1000);
    const a = 1 - Math.exp((-TAU * this.freqHz) / sr);
    const norm = 1 / Math.max(1e-3, Math.tanh(this.ratio));
    const wet = this.mix;
    const dry = 1 - wet;
    const aliased = left === right;
    let lpL = 0, lpR = 0;
    for (let i = 0; i < len; i++) {
      const inL = sanitizeSample(left[i]);
      const inR = sanitizeSample(right[i]);
      lpL = sanitizeSample(lpL + a * (inL - lpL));
      lpR = sanitizeSample(lpR + a * (inR - lpR));
      const bL = Math.tanh(lpL * this.ratio) * norm * this.gain;
      const bR = Math.tanh(lpR * this.ratio) * norm * this.gain;
      left[i] = sanitizeSample(dry * inL + wet * (inL + bL));
      if (!aliased) right[i] = sanitizeSample(dry * inR + wet * (inR + bR));
    }
  }
}

// Catmull-Rom cubic stereo resampler ported from sampler.rs.
function catmullRom(y0, y1, y2, y3, t) {
  const c0 = y1;
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + c0;
}

export function resampleStereo(left, right, speedRatio) {
  const n = Math.min(left.length, right.length);
  if (n === 0) return { left: new Float32Array(0), right: new Float32Array(0) };
  const ratio = clamp(Number.isFinite(speedRatio) ? speedRatio : 1, 0.125, 8);
  if (Math.abs(ratio - 1) < 1e-6) return { left, right };
  const outLen = Math.max(1, Math.round(n / ratio));
  const outL = new Float32Array(outLen);
  const outR = new Float32Array(outLen);
  const last = n - 1;
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const base = Math.floor(pos);
    const t = pos - base;
    const i0 = clamp(base - 1, 0, last);
    const i1 = clamp(base, 0, last);
    const i2 = clamp(base + 1, 0, last);
    const i3 = clamp(base + 2, 0, last);
    outL[i] = sanitizeSample(catmullRom(left[i0], left[i1], left[i2], left[i3], t));
    outR[i] = sanitizeSample(catmullRom(right[i0], right[i1], right[i2], right[i3], t));
  }
  return { left: outL, right: outR };
}
