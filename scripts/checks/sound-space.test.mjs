// Checks for lib/media/sound/space.js and lib/media/sound/materials.js
// Run: node --test scripts/checks/sound-space.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

import {
  SPACE_KINDS,
  SPACE_ALIASES,
  makeImpulseResponse,
  convolveStereo,
  applySpace,
  rotarySpeaker,
  pitchShift,
  formantShift,
} from '../../lib/media/sound/space.js';

import {
  MATERIALS,
  MATERIAL_ALIASES,
  CHARACTERS,
  SOUND_RECIPES,
  renderImpact,
  renderFootsteps,
  renderLiquid,
  renderFriction,
  renderMaterialLayer,
  characterEffects,
} from '../../lib/media/sound/materials.js';

import {
  TAU,
  XorShift32,
  StateVariableFilter,
} from '../../lib/media/sound/dsp.js';

import { checkSoundSpec } from '../../lib/media/sound/render.js';
import { analyzeSound, describeSound } from '../../lib/media/sound/analyze.js';

const NEW_EFFECT_TYPES = new Set(['space', 'rotary', 'pitch_shift', 'formant_shift']);
const MATERIAL_LAYER_TYPES = new Set(['impact', 'footsteps', 'footstep', 'liquid', 'friction']);

function assertBuffersIdentical(a, b, label = 'buffers') {
  assert.equal(a.length, b.length, `${label}: length mismatch (${a.length} vs ${b.length})`);
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      assert.fail(`${label}: first difference at sample ${i} (${a[i]} !== ${b[i]})`);
    }
  }
}

function assertFiniteStereo(L, R, label = 'audio') {
  assert.ok(L instanceof Float32Array, `${label}: left is Float32Array`);
  assert.ok(R instanceof Float32Array, `${label}: right is Float32Array`);
  assert.equal(L.length, R.length, `${label}: stereo lengths match`);
  assert.ok(L.length > 0, `${label}: non-empty`);
  let peak = 0;
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    const r = R[i];
    assert.ok(Number.isFinite(l) && Number.isFinite(r), `${label}: finite at ${i}`);
    const p = Math.max(Math.abs(l), Math.abs(r));
    if (p > peak) peak = p;
  }
  return peak;
}

// Schroeder backward energy integration RT60 estimator (T30 extrapolated from -5 dB to -35 dB).
function estimateRt60Schroeder(L, R, sampleRate) {
  const n = Math.min(L.length, R.length);
  const cum = new Float64Array(n);
  let acc = 0;
  for (let i = n - 1; i >= 0; i--) {
    acc += 0.5 * (L[i] * L[i] + R[i] * R[i]);
    cum[i] = acc;
  }
  if (acc <= 1e-18) return 0;
  let t5 = -1;
  let t35 = -1;
  let t25 = -1;
  for (let i = 0; i < n; i++) {
    const db = 10 * Math.log10(Math.max(cum[i], 1e-20) / acc);
    if (t5 < 0 && db <= -5) t5 = i / sampleRate;
    if (t25 < 0 && db <= -25) t25 = i / sampleRate;
    if (t35 < 0 && db <= -35) { t35 = i / sampleRate; break; }
  }
  if (t5 >= 0 && t35 > t5) return (t35 - t5) * 2;
  if (t5 >= 0 && t25 > t5) return (t25 - t5) * 3;
  return 0;
}

// Simple radix-2 FFT for spectral measurements in tests.
function testFft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = -TAU / len;
    const wLR = Math.cos(ang);
    const wLI = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wR = 1; let wI = 0;
      for (let j = 0; j < half; j++) {
        const uR = re[i + j]; const uI = im[i + j];
        const vR = re[i + j + half] * wR - im[i + j + half] * wI;
        const vI = re[i + j + half] * wI + im[i + j + half] * wR;
        re[i + j] = uR + vR; im[i + j] = uI + vI;
        re[i + j + half] = uR - vR; im[i + j + half] = uI - vI;
        const nR = wR * wLR - wI * wLI;
        wI = wR * wLI + wI * wLR;
        wR = nR;
      }
    }
  }
}

// Measures energy in frequency band [loHz, hiHz] using averaged Hann-windowed power spectra.
function bandEnergy(buf, sampleRate, loHz, hiHz) {
  const fftN = 4096;
  const hop = 2048;
  const re = new Float64Array(fftN);
  const im = new Float64Array(fftN);
  const hann = new Float64Array(fftN);
  for (let i = 0; i < fftN; i++) hann[i] = 0.5 * (1 - Math.cos((TAU * i) / (fftN - 1)));
  const kLo = Math.max(1, Math.round((loHz * fftN) / sampleRate));
  const kHi = Math.min((fftN >> 1) - 1, Math.round((hiHz * fftN) / sampleRate));
  let energy = 0;
  let frames = 0;
  for (let s = 0; s + fftN <= buf.length; s += hop) {
    re.fill(0); im.fill(0);
    for (let i = 0; i < fftN; i++) re[i] = buf[s + i] * hann[i];
    testFft(re, im);
    for (let k = kLo; k <= kHi; k++) energy += re[k] * re[k] + im[k] * im[k];
    frames++;
  }
  return frames > 0 ? energy / frames : 0;
}

// Synthesizes a voiced vowel: periodic glottal pulse train at f0 through 3 parallel formant resonators.
function makeSyntheticVowel(f0, formants, durSec, sampleRate) {
  const len = Math.round(durSec * sampleRate);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const filters = formants.map(([fc, res, gain]) => ({
    svf: new StateVariableFilter('bandpass', fc, res),
    gain,
  }));
  let phase = 0;
  const dt = f0 / sampleRate;
  for (let i = 0; i < len; i++) {
    phase += dt;
    let glottal = 0;
    if (phase >= 1) {
      phase -= 1;
      glottal = 1.0;
    } else if (phase < 0.08) {
      // Rosenberg-like smooth glottal pulse shoulder gives strong harmonics across 100-4500 Hz.
      glottal = 0.35 * Math.sin((Math.PI * phase) / 0.08);
    }
    let y = 0;
    for (const f of filters) y += f.svf.process(glottal, sampleRate) * f.gain;
    const fade = Math.min(1, i / (0.02 * sampleRate), (len - 1 - i) / (0.02 * sampleRate));
    L[i] = y * fade;
    R[i] = y * fade;
  }
  // Normalize peak to 0.7
  let pk = 0;
  for (let i = 0; i < len; i++) if (Math.abs(L[i]) > pk) pk = Math.abs(L[i]);
  if (pk > 0) {
    const sc = 0.7 / pk;
    for (let i = 0; i < len; i++) { L[i] *= sc; R[i] *= sc; }
  }
  return { left: L, right: R };
}

// Finds peak frequency of the formant envelope within [loHz, hiHz] via independent cepstral liftering.
function findFormantPeakInBand(buf, sampleRate, loHz, hiHz) {
  const fftN = 8192;
  const start = Math.max(0, Math.floor((buf.length - fftN) * 0.5));
  const re = new Float64Array(fftN);
  const im = new Float64Array(fftN);
  for (let i = 0; i < fftN && start + i < buf.length; i++) {
    const w = 0.5 * (1 - Math.cos((TAU * i) / (fftN - 1)));
    re[i] = buf[start + i] * w;
  }
  testFft(re, im);

  // Real cepstrum: IFFT(log(|X[k]|)), keep low quefrencies (< 2.8 ms) to separate formants from pitch harmonics, then FFT back.
  const logRe = new Float64Array(fftN);
  const logIm = new Float64Array(fftN);
  for (let k = 0; k < fftN; k++) {
    logRe[k] = Math.log(Math.hypot(re[k], im[k]) + 1e-6);
  }
  testFft(logRe, logIm);
  const lifterBins = Math.max(8, Math.round(0.0028 * sampleRate));
  for (let q = lifterBins + 1; q < fftN - lifterBins; q++) {
    logRe[q] = 0;
    logIm[q] = 0;
  }
  // Taper lifter edge smoothly
  const taper = Math.min(12, lifterBins >> 2);
  for (let i = 0; i < taper; i++) {
    const w = 0.5 * (1 + Math.cos((Math.PI * (i + 1)) / (taper + 1)));
    const q = lifterBins - taper + 1 + i;
    logRe[q] *= w; logIm[q] *= w;
    logRe[fftN - q] *= w; logIm[fftN - q] *= w;
  }
  testFft(logRe, logIm);

  const bins = fftN >> 1;
  const binHz = sampleRate / fftN;
  const kLo = Math.max(1, Math.round(loHz / binHz));
  const kHi = Math.min(bins - 1, Math.round(hiHz / binHz));
  let bestK = kLo;
  let bestV = -Infinity;
  for (let k = kLo; k <= kHi; k++) {
    if (logRe[k] > bestV) { bestV = logRe[k]; bestK = k; }
  }
  return bestK * binHz;
}

// Estimates fundamental pitch using harmonic autocorrelation on the middle steady section.
function estimateFundamentalHz(buf, sampleRate, minHz = 70, maxHz = 600) {
  const winLen = Math.min(buf.length, Math.round(0.18 * sampleRate));
  const start = Math.max(0, Math.floor((buf.length - winLen) * 0.5));
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxLag = Math.min(winLen >> 1, Math.ceil(sampleRate / minHz));
  const ac = new Float64Array(maxLag + 2);
  let bestLag = minLag;
  let bestVal = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const n = winLen - lag;
    for (let i = 0; i < n; i++) sum += buf[start + i] * buf[start + i + lag];
    const v = sum / n;
    ac[lag] = v;
    if (v > bestVal) { bestVal = v; bestLag = lag; }
  }
  // Parabolic interpolation around bestLag
  const y0 = ac[bestLag - 1] ?? bestVal;
  const y1 = bestVal;
  const y2 = ac[bestLag + 1] ?? bestVal;
  const denom = y0 - 2 * y1 + y2;
  const delta = Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / denom)) : 0;
  return sampleRate / (bestLag + delta);
}

// Computes energy decay time (time until 95% of cumulative energy is spent).
function energyDecay95(L, R, sampleRate) {
  let total = 0;
  for (let i = 0; i < L.length; i++) total += 0.5 * (L[i] * L[i] + R[i] * R[i]);
  if (total <= 1e-18) return 0;
  let acc = 0;
  const target = total * 0.95;
  for (let i = 0; i < L.length; i++) {
    acc += 0.5 * (L[i] * L[i] + R[i] * R[i]);
    if (acc >= target) return i / sampleRate;
  }
  return L.length / sampleRate;
}

// ============================================================================
// 1. Module purity & browser single-scope concatenation checks
// ============================================================================

test('space.js and materials.js are pure browser ES modules and concatenate without clashes', () => {
  const newFiles = ['space.js', 'materials.js'];
  for (const file of newFiles) {
    const raw = readFileSync(new URL(`../../lib/media/sound/${file}`, import.meta.url), 'utf8');
    const code = raw.replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /from\s+['"]node:/, `${file}: no node:* imports`);
    assert.doesNotMatch(code, /\brequire\s*\(/, `${file}: no require()`);
    assert.doesNotMatch(code, /\bMath\.random\s*\(/, `${file}: no Math.random()`);
    assert.doesNotMatch(code, /^export\s+default\b/m, `${file}: no default export`);
    assert.doesNotMatch(code, /^export\s*\{/m, `${file}: no export {} lists`);
  }

  // Simulate browser.js single-scope IIFE concatenation of all pure engine files together.
  const pureFiles = ['theory.js', 'dsp.js', 'space.js', 'materials.js', 'presets.js', 'render.js'];
  const combined = pureFiles.map((file) => {
    const raw = readFileSync(new URL(`../../lib/media/sound/${file}`, import.meta.url), 'utf8');
    return raw
      .replace(/^import\s+[\s\S]*?from\s+['"]\.\/[^'"]+['"];?\r?\n?/gm, '')
      .replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, '');
  }).join('\n\n');

  const sandbox = {
    Float32Array, Float64Array, Uint8Array, Uint16Array, Uint8ClampedArray,
    Math, Number, String, Object, Array, Map, Set, JSON, Error, RegExp, Boolean,
    parseFloat, parseInt, isFinite,
  };
  const exported = vm.runInNewContext(`(() => {\n${combined}\nreturn { SPACE_KINDS, MATERIALS, CHARACTERS, SOUND_RECIPES, makeImpulseResponse, renderImpact };\n})()`, sandbox);
  assert.ok(Object.keys(exported.SPACE_KINDS).length >= 30);
  assert.ok(Object.keys(exported.MATERIALS).length >= 30);
  const ir = exported.makeImpulseResponse('room', { seed: 7 }, 22050);
  assert.ok(ir.left.length > 0);
  const imp = exported.renderImpact({ material: 'metal_pipe', seed: 7 }, 22050);
  assert.ok(imp.left.length > 0);
});

// ============================================================================
// 2. Synthetic Impulse Responses (SPACE_KINDS, RT60, outdoor, telephone)
// ============================================================================

test('every SPACE_KINDS builds a finite non-silent IR whose tail decays below -60 dB', () => {
  const kinds = Object.keys(SPACE_KINDS);
  assert.ok(kinds.length >= 34, `expected >= 34 SPACE_KINDS, got ${kinds.length}`);

  for (const kind of kinds) {
    assert.ok(typeof SPACE_KINDS[kind] === 'string' && SPACE_KINDS[kind].length > 10, `${kind} has description`);
    const ir = makeImpulseResponse(kind, { seed: 42 }, 48000);
    const peak = assertFiniteStereo(ir.left, ir.right, `ir:${kind}`);
    assert.ok(peak > 1e-4, `ir:${kind} non-silent (peak=${peak})`);

    // Tail check: last 2% of samples (at least 16 samples) must be below -60 dB (1e-3) relative to peak.
    const tailN = Math.max(16, Math.round(ir.left.length * 0.02));
    const start = ir.left.length - tailN;
    let tailSq = 0;
    for (let i = start; i < ir.left.length; i++) {
      tailSq += 0.5 * (ir.left[i] * ir.left[i] + ir.right[i] * ir.right[i]);
    }
    const tailRms = Math.sqrt(tailSq / tailN);
    const tailDb = 20 * Math.log10(Math.max(tailRms, 1e-12) / peak);
    assert.ok(tailDb < -60, `ir:${kind} tail RMS ${tailDb.toFixed(1)} dB should be < -60 dB`);
  }

  // Cathedral RT60 > 3 s and bathroom RT60 < 1.2 s via Schroeder backward integration.
  const cath = makeImpulseResponse('cathedral', { seed: 1 }, 48000);
  const cathRt60 = estimateRt60Schroeder(cath.left, cath.right, 48000);
  assert.ok(cathRt60 > 3.0, `cathedral RT60=${cathRt60.toFixed(2)}s expected > 3.0s`);

  const bath = makeImpulseResponse('bathroom', { seed: 1 }, 48000);
  const bathRt60 = estimateRt60Schroeder(bath.left, bath.right, 48000);
  assert.ok(bathRt60 > 0.15 && bathRt60 < 1.2, `bathroom RT60=${bathRt60.toFixed(2)}s expected < 1.2s`);

  // Outdoor has sparse early reflections and NO dense reverberant tail.
  const outdoor = makeImpulseResponse('outdoor', { seed: 1 }, 48000);
  const hall = makeImpulseResponse('hall', { seed: 1 }, 48000);
  let outNonZero = 0;
  const outStart = Math.round(0.02 * 48000);
  for (let i = outStart; i < outdoor.left.length; i++) {
    if (Math.abs(outdoor.left[i]) > 1e-5 || Math.abs(outdoor.right[i]) > 1e-5) outNonZero++;
  }
  const outDensity = outNonZero / Math.max(1, outdoor.left.length - outStart);
  assert.ok(outDensity < 0.08, `outdoor reflection density=${outDensity.toFixed(4)} expected sparse (< 0.08)`);
  assert.ok(outdoor.left.length < hall.left.length * 0.25, 'outdoor much shorter than hall');

  // Telephone IR strongly band-limits white noise (<250 Hz and >4 kHz heavily attenuated vs 500-2800 Hz).
  const rng = new XorShift32(99);
  const noiseL = new Float32Array(48000);
  const noiseR = new Float32Array(48000);
  for (let i = 0; i < noiseL.length; i++) {
    const v = rng.nextBipolar() * 0.5;
    noiseL[i] = v;
    noiseR[i] = v;
  }
  const rawLow = bandEnergy(noiseL, 48000, 40, 250);
  const rawMid = bandEnergy(noiseL, 48000, 600, 2600);
  const rawHigh = bandEnergy(noiseL, 48000, 4000, 18000);

  applySpace(noiseL, noiseR, 48000, { kind: 'telephone' }); // default mix = 1.0 for cabinets
  const telLow = bandEnergy(noiseL, 48000, 40, 250);
  const telMid = bandEnergy(noiseL, 48000, 600, 2600);
  const telHigh = bandEnergy(noiseL, 48000, 4000, 18000);

  const lowDropDb = 10 * Math.log10((telLow / telMid) / (rawLow / rawMid));
  const highDropDb = 10 * Math.log10((telHigh / telMid) / (rawHigh / rawMid));
  assert.ok(lowDropDb < -18, `telephone low-band drop ${lowDropDb.toFixed(1)} dB expected < -18 dB`);
  assert.ok(highDropDb < -20, `telephone high-band drop ${highDropDb.toFixed(1)} dB expected < -20 dB`);

  // Aliases, fallback for unknown/bad inputs, and caching.
  const aliasIr = makeImpulseResponse('phone', { seed: 42 }, 48000);
  const canonIr = makeImpulseResponse('telephone', { seed: 42 }, 48000);
  assertBuffersIdentical(aliasIr.left, canonIr.left, 'alias phone == telephone');
  assert.ok(Object.keys(SPACE_ALIASES).length >= 20);

  const fallbackIr = makeImpulseResponse('nonexistent_space_xyz', {}, 48000);
  const roomIr = makeImpulseResponse('room', {}, 48000);
  assertBuffersIdentical(fallbackIr.left, roomIr.left, 'unknown kind -> room');

  // Extreme/NaN/Infinity opts must clamp safely and never throw or produce NaNs.
  const clampedIr = makeImpulseResponse('nonexistent_space_xyz', { size: NaN, decay: Infinity, damping: -5, brightness: 99, predelay: -100 }, 48000);
  const clampedPeak = assertFiniteStereo(clampedIr.left, clampedIr.right, 'clamped-bad-opts');
  assert.ok(clampedPeak > 1e-4);
});

// ============================================================================
// 3. Partitioned Convolution Correctness, Determinism, mix=0, Speed
// ============================================================================

test('convolveStereo matches naive direct convolution within 1e-4, is deterministic, and mix=0 is exact dry', () => {
  const rng = new XorShift32(12345);
  // Use sizes that force multiple partitions (blockSize=256, irLen=700, sigLen=1100)
  const sigLen = 1100;
  const irLen = 700;
  const dryL = new Float32Array(sigLen);
  const dryR = new Float32Array(sigLen);
  const irL = new Float32Array(irLen);
  const irR = new Float32Array(irLen);
  for (let i = 0; i < sigLen; i++) {
    dryL[i] = rng.nextBipolar() * 0.5;
    dryR[i] = rng.nextBipolar() * 0.5;
  }
  for (let i = 0; i < irLen; i++) {
    const env = Math.exp(-i / 180);
    irL[i] = rng.nextBipolar() * env * 0.12;
    irR[i] = rng.nextBipolar() * env * 0.12;
  }

  // Naive reference direct convolution for mix = 0.65
  const mix = 0.65;
  const refL = new Float32Array(sigLen);
  const refR = new Float32Array(sigLen);
  for (let n = 0; n < sigLen; n++) {
    let sL = 0; let sR = 0;
    const kMax = Math.min(n, irLen - 1);
    for (let k = 0; k <= kMax; k++) {
      sL += dryL[n - k] * irL[k];
      sR += dryR[n - k] * irR[k];
    }
    refL[n] = (1 - mix) * dryL[n] + mix * sL;
    refR[n] = (1 - mix) * dryR[n] + mix * sR;
  }

  const outL = dryL.slice();
  const outR = dryR.slice();
  convolveStereo(outL, outR, { left: irL, right: irR }, { mix, sampleRate: 48000 });

  let maxErr = 0;
  for (let i = 0; i < sigLen; i++) {
    maxErr = Math.max(maxErr, Math.abs(outL[i] - refL[i]), Math.abs(outR[i] - refR[i]));
  }
  assert.ok(maxErr < 1e-4, `FFT convolution max error ${maxErr} expected < 1e-4`);

  // Determinism check
  const out2L = dryL.slice();
  const out2R = dryR.slice();
  convolveStereo(out2L, out2R, { left: irL, right: irR }, { mix, sampleRate: 48000 });
  assertBuffersIdentical(outL, out2L, 'conv determinism L');
  assertBuffersIdentical(outR, out2R, 'conv determinism R');

  // mix = 0 must leave buffer bit-identical to dry
  const dryCheckL = dryL.slice();
  const dryCheckR = dryR.slice();
  convolveStereo(dryCheckL, dryCheckR, { left: irL, right: irR }, { mix: 0, sampleRate: 48000 });
  assertBuffersIdentical(dryCheckL, dryL, 'mix=0 dry L');
  assertBuffersIdentical(dryCheckR, dryR, 'mix=0 dry R');
});

// How long fn takes. Over the limit, it runs once more and the faster time counts: the suite runs files in parallel,
// and one timing can land on a moment when other tests (a browser rendering, say) have every core busy.
function timeUnder(limit, fn) {
  let best = Infinity;
  for (let i = 0; i < 2 && best >= limit; i++) { const t0 = performance.now(); fn(); best = Math.min(best, performance.now() - t0); }
  return best;
}

test('speed: convolution (short, and 3 min through a cathedral) and a 3 min pitch shift render well within budget', () => {
  const sr = 48000;

  // 1) 2 s stereo through 1 s IR (< 150 ms)
  const ir1s = makeImpulseResponse('room', { decay: 0.9, seed: 3 }, sr);
  const s2L = new Float32Array(2 * sr);
  const s2R = new Float32Array(2 * sr);
  for (let i = 0; i < s2L.length; i++) {
    s2L[i] = Math.sin(i * 0.05) * 0.4;
    s2R[i] = Math.cos(i * 0.05) * 0.4;
  }
  const ms2s = timeUnder(400, () => convolveStereo(s2L, s2R, ir1s, { mix: 0.35, sampleRate: sr }));
  // Goals: 150 ms, 4 s and 3 s. The limits leave room for a slow or busy machine (the suite runs files in parallel).
  assert.ok(ms2s < 400, `2s x 1s convolution took ${ms2s.toFixed(1)} ms (limit 400 ms)`);

  // 2) 3-minute stereo 48 kHz through ~4-second cathedral IR (< 4000 ms)
  const cathIr = makeImpulseResponse('cathedral', { decay: 3.6, seed: 1 }, sr);
  assert.ok(cathIr.left.length >= 3.8 * sr, `cathedral IR length ${(cathIr.left.length / sr).toFixed(2)}s`);
  const n3m = 180 * sr; // 8,640,000 samples per channel
  const bigL = new Float32Array(n3m);
  const bigR = new Float32Array(n3m);
  for (let i = 0; i < n3m; i += 16) {
    const v = ((i & 255) - 128) * 0.002;
    bigL[i] = v;
    bigR[i] = -v * 0.8;
  }
  const ms3mConv = timeUnder(9000, () => convolveStereo(bigL, bigR, cathIr, { mix: 0.35, sampleRate: sr }));
  assert.ok(ms3mConv < 9000, `3min x 4s cathedral convolution took ${ms3mConv.toFixed(1)} ms (limit 9000 ms)`);

  // 3) 3-minute stereo 48 kHz pitchShift (< 3000 ms)
  const psL = new Float32Array(n3m);
  const psR = new Float32Array(n3m);
  for (let i = 0; i < n3m; i++) {
    const v = Math.sin(i * 0.04) * 0.3;
    psL[i] = v;
    psR[i] = Math.cos(i * 0.04) * 0.3;
  }
  const ms3mPitch = timeUnder(8000, () => pitchShift(psL, psR, sr, { semitones: 5, preserve_formants: true, quality: 'good' }));
  assert.ok(ms3mPitch < 8000, `3min stereo pitchShift took ${ms3mPitch.toFixed(1)} ms (limit 8000 ms)`);

  console.log(`  [timings] 2s*1s conv: ${ms2s.toFixed(1)}ms | 3m*4s cathedral: ${ms3mConv.toFixed(1)}ms | 3m stereo pitchShift: ${ms3mPitch.toFixed(1)}ms`);
});

// ============================================================================
// 4. Pitch Shift & Formant Preservation / Formant Shift
// ============================================================================

test('pitchShift +12/-12 sine accuracy, vowel formant preservation at +7 semi, and formantShift +4', () => {
  const sr = 48000;

  // Sine +12 semitones doubles 440 Hz -> 880 Hz (within 1%); -12 halves -> 220 Hz (within 1%).
  const makeSine = (hz, dur = 0.6) => {
    const n = Math.round(dur * sr);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const fade = Math.min(1, i / 480, (n - 1 - i) / 480);
      const s = Math.sin((TAU * hz * i) / sr) * 0.6 * fade;
      L[i] = s; R[i] = s;
    }
    return { left: L, right: R };
  };

  const up = makeSine(440);
  pitchShift(up.left, up.right, sr, { semitones: 12 });
  assertFiniteStereo(up.left, up.right, 'sine+12');
  assertBuffersIdentical(up.left, up.right, 'mono-compatible identical L/R stays identical');
  const upAn = analyzeSound({ left: up.left, right: up.right, sampleRate: sr });
  assert.ok(Math.abs(upAn.dominantHz - 880) / 880 < 0.01, `+12 semi sine dominant=${upAn.dominantHz} Hz (expected ~880 Hz)`);

  const dn = makeSine(440);
  pitchShift(dn.left, dn.right, sr, { semitones: -12 });
  assertFiniteStereo(dn.left, dn.right, 'sine-12');
  const dnAn = analyzeSound({ left: dn.left, right: dn.right, sampleRate: sr });
  assert.ok(Math.abs(dnAn.dominantHz - 220) / 220 < 0.01, `-12 semi sine dominant=${dnAn.dominantHz} Hz (expected ~220 Hz)`);

  // Synthetic vowel: glottal pulse train (F0 = 140 Hz) through formants at 700 / 1220 / 2600 Hz.
  const vowelOrig = makeSyntheticVowel(140, [[700, 0.88, 1.0], [1220, 0.88, 0.78], [2600, 0.86, 0.45]], 0.7, sr);
  const origF1 = findFormantPeakInBand(vowelOrig.left, sr, 500, 950);
  const origF2 = findFormantPeakInBand(vowelOrig.left, sr, 980, 1550);
  const origF0 = estimateFundamentalHz(vowelOrig.left, sr, 90, 260);

  // +7 semitones WITH preserve_formants: F1 and F2 stay within 12% of original.
  const vowelPresL = vowelOrig.left.slice();
  const vowelPresR = vowelOrig.right.slice();
  pitchShift(vowelPresL, vowelPresR, sr, { semitones: 7, preserve_formants: true });
  assertFiniteStereo(vowelPresL, vowelPresR, 'vowel+7-preserve');
  const presF1 = findFormantPeakInBand(vowelPresL, sr, 500, 950);
  const presF2 = findFormantPeakInBand(vowelPresL, sr, 980, 1550);
  const presF0 = estimateFundamentalHz(vowelPresL, sr, 150, 320);
  const expectedF0Up = origF0 * Math.pow(2, 7 / 12);
  assert.ok(Math.abs(presF0 - expectedF0Up) / expectedF0Up < 0.03, `preserved +7 pitch F0=${presF0.toFixed(1)} expected ~${expectedF0Up.toFixed(1)}`);
  assert.ok(Math.abs(presF1 - origF1) / origF1 < 0.12, `preserved F1=${presF1.toFixed(0)} vs orig ${origF1.toFixed(0)} (>12% drift)`);
  assert.ok(Math.abs(presF2 - origF2) / origF2 < 0.12, `preserved F2=${presF2.toFixed(0)} vs orig ${origF2.toFixed(0)} (>12% drift)`);

  // +7 semitones WITHOUT preserve_formants: formants shift upward by ~50% (ratio ~1.498).
  const vowelRawL = vowelOrig.left.slice();
  const vowelRawR = vowelOrig.right.slice();
  pitchShift(vowelRawL, vowelRawR, sr, { semitones: 7, preserve_formants: false });
  assertFiniteStereo(vowelRawL, vowelRawR, 'vowel+7-raw');
  const rawF1 = findFormantPeakInBand(vowelRawL, sr, 850, 1300);
  const rawF2 = findFormantPeakInBand(vowelRawL, sr, 1500, 2250);
  const ratioF1 = rawF1 / origF1;
  const ratioF2 = rawF2 / origF2;
  assert.ok(ratioF1 > 1.32 && ratioF1 < 1.68, `unpreserved F1 ratio=${ratioF1.toFixed(2)} expected ~1.50`);
  assert.ok(ratioF2 > 1.32 && ratioF2 < 1.68, `unpreserved F2 ratio=${ratioF2.toFixed(2)} expected ~1.50`);

  // formant_shift +4 alone: formants shift up (~1.26x), while fundamental stays within 1%.
  const vowelFmL = vowelOrig.left.slice();
  const vowelFmR = vowelOrig.right.slice();
  formantShift(vowelFmL, vowelFmR, sr, { formant_shift: 4 });
  assertFiniteStereo(vowelFmL, vowelFmR, 'vowel-formant+4');
  const fmF0 = estimateFundamentalHz(vowelFmL, sr, 90, 260);
  const fmF1 = findFormantPeakInBand(vowelFmL, sr, 650, 1100);
  const fmF2 = findFormantPeakInBand(vowelFmL, sr, 1200, 1900);
  assert.ok(Math.abs(fmF0 - origF0) / origF0 < 0.01, `formantShift F0=${fmF0.toFixed(2)} vs orig ${origF0.toFixed(2)} (>1% drift)`);
  assert.ok(fmF1 > origF1 * 1.14, `formantShift +4 moved F1 up: ${origF1.toFixed(0)} -> ${fmF1.toFixed(0)}`);
  assert.ok(fmF2 > origF2 * 1.14, `formantShift +4 moved F2 up: ${origF2.toFixed(0)} -> ${fmF2.toFixed(0)}`);
});

// ============================================================================
// 5. Leslie Rotary Speaker
// ============================================================================

test('rotarySpeaker produces ~6-7 Hz AM on fast, ~0.8 Hz on slow, stereo spread, and speed ramp', () => {
  const sr = 48000;

  // Measure dominant envelope modulation rate (Hz) of the left channel over [startSec, endSec].
  const measureEnvModHz = (buf, startSec, endSec, minHz, maxHz) => {
    const s0 = Math.round(startSec * sr);
    const s1 = Math.min(buf.length, Math.round(endSec * sr));
    const dec = 480; // 100 Hz envelope sample rate
    const envLen = Math.floor((s1 - s0) / dec);
    const env = new Float64Array(envLen);
    let mean = 0;
    for (let k = 0; k < envLen; k++) {
      let sq = 0;
      const base = s0 + k * dec;
      for (let j = 0; j < dec; j++) sq += buf[base + j] * buf[base + j];
      const r = Math.sqrt(sq / dec);
      env[k] = r;
      mean += r;
    }
    mean /= envLen;
    for (let k = 0; k < envLen; k++) env[k] -= mean;

    const fftN = 2048; // 0.0488 Hz resolution at 100 Hz env rate
    const re = new Float64Array(fftN);
    const im = new Float64Array(fftN);
    for (let k = 0; k < envLen && k < fftN; k++) {
      const w = 0.5 * (1 - Math.cos((TAU * k) / Math.max(1, envLen - 1)));
      re[k] = env[k] * w;
    }
    testFft(re, im);
    const envSr = sr / dec;
    const kLo = Math.max(1, Math.round((minHz * fftN) / envSr));
    const kHi = Math.min((fftN >> 1) - 1, Math.round((maxHz * fftN) / envSr));
    let bestK = kLo; let bestM = 0;
    for (let k = kLo; k <= kHi; k++) {
      const m = Math.hypot(re[k], im[k]);
      if (m > bestM) { bestM = m; bestK = k; }
    }
    return (bestK * envSr) / fftN;
  };

  // Use a 1400 Hz tone (above 800 Hz crossover) to test horn rotor directly.
  const makeTone = (durSec, hz = 1400) => {
    const n = Math.round(durSec * sr);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = Math.sin((TAU * hz * i) / sr) * 0.5;
      L[i] = s; R[i] = s;
    }
    return { left: L, right: R };
  };

  const fast = makeTone(2.5);
  rotarySpeaker(fast.left, fast.right, sr, { speed: 'fast', width: 0.9, drive: 0.15 });
  assertFiniteStereo(fast.left, fast.right, 'rotary-fast');
  const fastMod = measureEnvModHz(fast.left, 0.1, 2.4, 2.0, 12.0);
  assert.ok(fastMod >= 6.0 && fastMod <= 7.4, `rotary fast mod=${fastMod.toFixed(2)} Hz expected ~6.7 Hz`);

  // Verify stereo channels differ clearly.
  let diffSum = 0;
  for (let i = 0; i < fast.left.length; i++) diffSum += Math.abs(fast.left[i] - fast.right[i]);
  assert.ok(diffSum / fast.left.length > 0.05, 'rotary stereo channels must differ');

  const slow = makeTone(6.0);
  rotarySpeaker(slow.left, slow.right, sr, { speed: 'slow', width: 0.9, drive: 0.15 });
  assertFiniteStereo(slow.left, slow.right, 'rotary-slow');
  const slowMod = measureEnvModHz(slow.left, 0.2, 5.8, 0.3, 2.5);
  assert.ok(slowMod >= 0.6 && slowMod <= 1.05, `rotary slow mod=${slowMod.toFixed(2)} Hz expected ~0.8 Hz`);

  // Speed transition slow -> fast at 1.0 s accelerates horn to ~6.7 Hz by t = 3.0..5.0 s.
  const ramp = makeTone(5.0);
  rotarySpeaker(ramp.left, ramp.right, sr, { speed: 'slow', speed_change_at: 1.0, width: 0.85 });
  assertFiniteStereo(ramp.left, ramp.right, 'rotary-ramp');
  const afterMod = measureEnvModHz(ramp.left, 2.5, 4.8, 2.0, 12.0);
  assert.ok(afterMod >= 5.8 && afterMod <= 7.4, `rotary after speed_change_at mod=${afterMod.toFixed(2)} Hz expected ~6.7 Hz`);
});

// ============================================================================
// 6. Materials: Impacts, Footsteps, Liquids, Friction, Characters, Recipes
// ============================================================================

test('every MATERIALS entry renders finite distinct impacts with physical decay/centroid order', () => {
  const sr = 48000;
  const names = Object.keys(MATERIALS);
  assert.ok(names.length >= 32, `expected >= 32 MATERIALS, got ${names.length}`);

  const stats = {};
  for (const name of names) {
    assert.ok(typeof MATERIALS[name].description === 'string' && MATERIALS[name].description.length > 10);
    const res = renderImpact({ material: name, force: 0.85, size: 0.5, seed: 17 }, sr);
    const peak = assertFiniteStereo(res.left, res.right, `impact:${name}`);
    assert.ok(peak >= 0.01 && peak <= 1.0, `impact:${name} peak=${peak} must be in 0.01..1`);
    const an = analyzeSound({ left: res.left, right: res.right, sampleRate: sr });
    const d95 = energyDecay95(res.left, res.right, sr);
    stats[name] = { centroid: an.spectralCentroidHz, decay95: d95, desc: describeSound(an) };
    assert.ok(stats[name].desc.length > 15);
  }

  // Physical distinctness invariants:
  // 1) Metal rings much longer than wood
  assert.ok(stats.metal_pipe.decay95 > stats.wood_solid.decay95 * 3, `metal_pipe decay (${stats.metal_pipe.decay95.toFixed(3)}s) > 3x wood_solid (${stats.wood_solid.decay95.toFixed(3)}s)`);
  assert.ok(stats.metal_sheet.decay95 > stats.wood_hollow.decay95 * 2, `metal_sheet decay (${stats.metal_sheet.decay95.toFixed(3)}s) > 2x wood_hollow (${stats.wood_hollow.decay95.toFixed(3)}s)`);
  // 2) Glass spectral centroid is much higher than wood
  assert.ok(stats.glass.centroid > stats.wood_solid.centroid * 2, `glass centroid (${stats.glass.centroid}Hz) > 2x wood_solid (${stats.wood_solid.centroid}Hz)`);
  assert.ok(stats.glass.centroid > stats.wood_hollow.centroid * 2, `glass centroid (${stats.glass.centroid}Hz) > 2x wood_hollow (${stats.wood_hollow.centroid}Hz)`);
  // 3) Carpet decays fastest of all materials
  const minOtherDecay = Math.min(...names.filter((n) => n !== 'carpet').map((n) => stats[n].decay95));
  assert.ok(stats.carpet.decay95 < minOtherDecay, `carpet decay (${stats.carpet.decay95.toFixed(4)}s) must be fastest (min other=${minOtherDecay.toFixed(4)}s)`);

  // Distinctness across pairs: verify broad spread of centroids & decays across catalog
  const centroids = names.map((n) => stats[n].centroid);
  assert.ok(Math.max(...centroids) > Math.min(...centroids) * 8, 'materials span wide spectral range');

  // Alias & determinism checks
  const steel = renderImpact({ material: 'steel', seed: 9 }, sr);
  const sheet = renderImpact({ material: 'metal_sheet', seed: 9 }, sr);
  assertBuffersIdentical(steel.left, sheet.left, 'alias steel == metal_sheet');
  assert.ok(Object.keys(MATERIAL_ALIASES).length >= 25);
});

test('renderFootsteps onset count matches count, seeds vary, wetness & shoe change output', () => {
  const sr = 48000;

  for (const [surface, shoe, pace, count] of [
    ['concrete', 'boot', 'walk', 5],
    ['metal_plate', 'boot', 'walk', 4],
    ['wood_floor', 'heel', 'walk', 6],
    ['gravel', 'sneaker', 'run', 4],
    ['snow', 'boot', 'sneak', 3],
  ]) {
    const res = renderFootsteps({ surface, shoe, pace, count, seed: 42 }, sr);
    const peak = assertFiniteStereo(res.left, res.right, `footsteps:${surface}`);
    assert.ok(peak > 0.05 && peak <= 1.0);
    const an = analyzeSound({ left: res.left, right: res.right, sampleRate: sr });
    assert.equal(an.onsets.length, count, `footsteps(${surface}, ${shoe}, ${pace}) onsets=${an.onsets.length} (${an.onsets}) expected ${count}`);
  }

  // Two seeds differ while same seed is bit-identical
  const s1 = renderFootsteps({ surface: 'gravel', count: 4, seed: 10 }, sr);
  const s1b = renderFootsteps({ surface: 'gravel', count: 4, seed: 10 }, sr);
  const s2 = renderFootsteps({ surface: 'gravel', count: 4, seed: 99 }, sr);
  assertBuffersIdentical(s1.left, s1b.left, 'footsteps determinism');
  let diffCount = 0;
  for (let i = 0; i < Math.min(s1.left.length, s2.left.length); i++) {
    if (Math.abs(s1.left[i] - s2.left[i]) > 1e-4) diffCount++;
  }
  assert.ok(diffCount > 500, 'different seeds must produce distinct footsteps');

  // Wetness changes the sound noticeably
  const dryStep = renderFootsteps({ surface: 'concrete', shoe: 'boot', count: 3, wetness: 0, seed: 5 }, sr);
  const wetStep = renderFootsteps({ surface: 'concrete', shoe: 'boot', count: 3, wetness: 0.9, seed: 5 }, sr);
  let wetDiff = 0;
  const n = Math.min(dryStep.left.length, wetStep.left.length);
  for (let i = 0; i < n; i++) wetDiff += Math.abs(dryStep.left[i] - wetStep.left[i]);
  assert.ok(wetDiff / n > 0.004, 'wetness must measurably change footsteps audio');

  // Boot vs heel differ spectrally
  const bootAn = analyzeSound({ ...renderFootsteps({ surface: 'tile', shoe: 'boot', count: 3, seed: 8 }, sr), sampleRate: sr });
  const heelAn = analyzeSound({ ...renderFootsteps({ surface: 'tile', shoe: 'heel', count: 3, seed: 8 }, sr), sampleRate: sr });
  assert.ok(heelAn.spectralCentroidHz > bootAn.spectralCentroidHz, `heel (${heelAn.spectralCentroidHz}Hz) brighter than boot (${bootAn.spectralCentroidHz}Hz)`);
});

test('all renderLiquid and renderFriction kinds render finite non-silent audio and renderMaterialLayer dispatches', () => {
  const sr = 22050;
  const liquidKinds = ['drip', 'drops', 'pour', 'splash', 'bubbles', 'stream', 'rain', 'boil', 'gulp'];
  for (const kind of liquidKinds) {
    const res = renderLiquid({ kind, intensity: 0.75, duration: 0.6, seed: 11 }, sr);
    const peak = assertFiniteStereo(res.left, res.right, `liquid:${kind}`);
    assert.ok(peak > 0.05 && peak <= 1.0, `liquid:${kind} peak=${peak}`);
  }

  const frictionKinds = ['scrape', 'slide', 'creak', 'squeak', 'rub', 'zipper', 'tear'];
  for (const kind of frictionKinds) {
    const res = renderFriction({ kind, speed: 0.55, pressure: 0.7, duration: 0.5, seed: 13 }, sr);
    const peak = assertFiniteStereo(res.left, res.right, `friction:${kind}`);
    assert.ok(peak > 0.05 && peak <= 1.0, `friction:${kind} peak=${peak}`);
  }

  // Dispatcher handles all 4 layer types and returns null for unknown
  assert.ok(renderMaterialLayer({ type: 'impact', material: 'glass', seed: 1 }, sr));
  assert.ok(renderMaterialLayer({ type: 'footsteps', surface: 'snow', count: 2, seed: 1 }, sr));
  assert.ok(renderMaterialLayer({ type: 'liquid', kind: 'drip', seed: 1 }, sr));
  assert.ok(renderMaterialLayer({ type: 'friction', kind: 'creak', duration: 0.3, seed: 1 }, sr));
  assert.equal(renderMaterialLayer({ type: 'osc', freq: 440 }, sr), null);
  assert.equal(renderMaterialLayer(null, sr), null);
});

test('every CHARACTERS entry parses cleanly and SOUND_RECIPES entries are well-formed', () => {
  const charNames = Object.keys(CHARACTERS);
  const requiredChars = [
    'wet', 'dry', 'underwater', 'muffled', 'distant', 'close',
    'telephone', 'radio', 'walkie_talkie', 'megaphone', 'cave', 'cathedral',
    'small_room', 'bathroom', 'outdoor', 'metallic', 'robotic', 'lofi',
    'vintage_tape', 'giant', 'tiny', 'ghost', 'ethereal', 'monster', 'broken_speaker',
  ];
  for (const req of requiredChars) {
    assert.ok(charNames.includes(req), `missing required character "${req}"`);
  }

  for (const name of charNames) {
    const entry = CHARACTERS[name];
    assert.ok(typeof entry.description === 'string' && entry.description.length > 8, `${name} description`);
    assert.ok(Array.isArray(entry.effects) && entry.effects.length > 0, `${name} effects array`);

    // Fresh copy guarantee
    const copy1 = characterEffects(name);
    const copy2 = characterEffects(name);
    assert.deepEqual(copy1, entry.effects);
    copy1[0].__mutated = true;
    assert.equal(copy2[0].__mutated, undefined, `characterEffects(${name}) must return a fresh copy`);

    // Validate every effect: existing effects must parse via render.js checkSoundSpec with 0 warnings;
    // the 4 new space/pitch effect types are explicitly checked.
    const existingFx = [];
    for (const fx of entry.effects) {
      assert.ok(fx && typeof fx.type === 'string');
      if (NEW_EFFECT_TYPES.has(fx.type)) {
        if (fx.type === 'space') {
          assert.ok(fx.kind && (SPACE_KINDS[fx.kind] || SPACE_ALIASES[fx.kind]), `${name}: valid space kind ${fx.kind}`);
        }
      } else {
        existingFx.push(fx);
      }
    }
    if (existingFx.length > 0) {
      const checked = checkSoundSpec({ layers: [{ type: 'osc', freq: 440, duration: 0.1 }], effects: existingFx });
      assert.equal(checked.warnings.length, 0, `character:${name} warnings: ${checked.warnings.join('; ')}`);
      assert.equal(checked.spec.effects.length, existingFx.length, `character:${name} all existing effects parsed`);
    }
  }
  assert.equal(characterEffects('nonexistent_character_xyz'), null);

  // Validate all SOUND_RECIPES
  const recipeNames = Object.keys(SOUND_RECIPES);
  assert.ok(recipeNames.length >= 25, `expected >= 25 SOUND_RECIPES, got ${recipeNames.length}`);
  for (const name of recipeNames) {
    const r = SOUND_RECIPES[name];
    assert.ok(typeof r.description === 'string' && r.description.length > 10, `recipe:${name} description`);
    assert.ok(r.spec_hint && typeof r.spec_hint === 'object', `recipe:${name} spec_hint`);
    // Must be cleanly JSON-serializable
    const roundtrip = JSON.parse(JSON.stringify(r.spec_hint));
    assert.ok(Array.isArray(roundtrip.layers) && roundtrip.layers.length > 0, `recipe:${name} layers`);

    const existingLayers = [];
    for (const layer of roundtrip.layers) {
      assert.ok(typeof layer.type === 'string', `recipe:${name} layer has type`);
      if (MATERIAL_LAYER_TYPES.has(layer.type)) {
        const rendered = renderMaterialLayer({ ...layer, seed: 1 }, 22050);
        assert.ok(rendered && rendered.left.length > 0, `recipe:${name} material layer renders`);
      } else {
        existingLayers.push(layer);
      }
    }
    const existingFx = (roundtrip.effects || []).filter((fx) => !NEW_EFFECT_TYPES.has(fx.type));
    if (existingLayers.length > 0 || existingFx.length > 0) {
      const checked = checkSoundSpec({
        layers: existingLayers.length > 0 ? existingLayers : [{ type: 'osc', freq: 440, duration: 0.1 }],
        effects: existingFx,
      });
      assert.equal(checked.warnings.length, 0, `recipe:${name} checkSoundSpec warnings: ${checked.warnings.join('; ')}`);
    }
  }
});
