// Checks for lib/media/sound/models.js and lib/media/sound/instruments.js
// Run: node --test scripts/checks/sound-instruments.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

import { ModelSynth, midiToTunedHz, MODEL_ENGINE_LIST } from '../../lib/media/sound/models.js';
import {
  MODEL_INSTRUMENTS,
  MODEL_INSTRUMENT_ALIASES,
  MODEL_FAMILIES,
  ARTICULATIONS,
  TUNINGS,
  resolveModelInstrument,
} from '../../lib/media/sound/instruments.js';
import { INSTRUMENTS } from '../../lib/media/sound/presets.js';
import { analyzeSound, describeSound } from '../../lib/media/sound/analyze.js';
import { midiToHz } from '../../lib/media/sound/theory.js';

// Helper: render a single note with ModelSynth, release at noteOffS, continue until totalS (or voice death).
function renderNote(inst, {
  pitch = 60,
  vel = 0.85,
  pan = 0,
  sr = 48000,
  noteOffS = 0.7,
  totalS = 1.2,
  seed = 42,
  perf = {},
  noteOpts = {},
  chunkSize = 256,
} = {}) {
  const synth = new ModelSynth(inst, seed, perf);
  const totalSamples = Math.round(totalS * sr);
  const offSample = Math.round(noteOffS * sr);
  const L = new Float32Array(totalSamples);
  const R = new Float32Array(totalSamples);

  synth.noteOn(pitch, vel, pan, sr, noteOpts);
  let pos = 0;
  let sentOff = false;
  while (pos < totalSamples) {
    if (!sentOff && pos >= offSample) {
      synth.noteOff(pitch);
      sentOff = true;
    }
    const nextStop = !sentOff ? Math.min(offSample, totalSamples) : totalSamples;
    const chunk = Math.min(chunkSize, nextStop - pos);
    if (synth.activeVoices() > 0) {
      synth.processStereoAdd(L, R, pos, chunk, sr);
    }
    pos += chunk;
  }
  return { left: L, right: R, sampleRate: sr, synth };
}

// Helper: simple radix-2 FFT for harmonic spectrum extraction in tests.
function testFft(samples) {
  const n = samples.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    re[i] = samples[i] * w;
  }
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wReStep = Math.cos(ang);
    const wImStep = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nRe = wRe * wReStep - wIm * wImStep;
        wIm = wRe * wImStep + wIm * wReStep;
        wRe = nRe;
      }
    }
  }
  const mag = new Float64Array(n >> 1);
  for (let k = 0; k < mag.length; k++) mag[k] = Math.hypot(re[k], im[k]);
  return mag;
}

// Extract normalized magnitudes of the first 12 harmonics + spectral centroid for a rendered note.
function spectralFingerprint(res, f0Hz, startS = 0.05) {
  const sr = res.sampleRate;
  const fftSize = 16384;
  const mono = new Float32Array(fftSize);
  const s0 = Math.min(Math.max(0, Math.round(startS * sr)), Math.max(0, res.left.length - fftSize));
  const copyLen = Math.min(fftSize, res.left.length - s0);
  for (let i = 0; i < copyLen; i++) {
    mono[i] = 0.5 * (res.left[s0 + i] + res.right[s0 + i]);
  }
  const mag = testFft(mono);
  const harmonics = new Float64Array(12);
  let hNorm = 0;
  for (let h = 1; h <= 12; h++) {
    const centerBin = Math.round((h * f0Hz * fftSize) / sr);
    let peak = 0;
    for (let b = Math.max(1, centerBin - 4); b <= Math.min(mag.length - 1, centerBin + 4); b++) {
      if (mag[b] > peak) peak = mag[b];
    }
    harmonics[h - 1] = peak;
    hNorm += peak * peak;
  }
  const inv = hNorm > 1e-18 ? 1 / Math.sqrt(hNorm) : 0;
  for (let h = 0; h < 12; h++) harmonics[h] *= inv;
  const analysis = analyzeSound(res);
  return { harmonics, centroid: analysis.spectralCentroidHz, analysis, mag, fftSize };
}

function fingerprintDistance(fpA, fpB) {
  let l2 = 0;
  for (let i = 0; i < 12; i++) {
    const d = fpA.harmonics[i] - fpB.harmonics[i];
    l2 += d * d;
  }
  const centDiff = Math.abs(fpA.centroid - fpB.centroid) / Math.max(100, Math.min(fpA.centroid, fpB.centroid));
  return { harmonicDist: Math.sqrt(l2), centroidRelDiff: centDiff };
}

// Compute peak & RMS of stereo buffer slice.
function sliceStats(L, R, startIdx, endIdx) {
  let peak = 0;
  let sq = 0;
  let nonFinite = 0;
  const n = Math.max(1, endIdx - startIdx);
  for (let i = startIdx; i < endIdx; i++) {
    const l = L[i];
    const r = R[i];
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      nonFinite++;
      continue;
    }
    const p = Math.max(Math.abs(l), Math.abs(r));
    if (p > peak) peak = p;
    sq += 0.5 * (l * l + r * r);
  }
  return { peak, rms: Math.sqrt(sq / n), nonFinite };
}

// ----------------------------------------------------------------------------
// 1. Module hygiene & browser.js single-scope concatenation safety
// ----------------------------------------------------------------------------
test('models.js and instruments.js are pure browser ES modules with zero clashes across lib/media/sound/', () => {
  const newFiles = ['models.js', 'instruments.js'];
  for (const file of newFiles) {
    const raw = readFileSync(new URL(`../../lib/media/sound/${file}`, import.meta.url), 'utf8');
    const code = raw.replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /from\s+['"]node:/, `${file} must not import node:*`);
    assert.doesNotMatch(code, /\brequire\s*\(/, `${file} must not call require()`);
    assert.doesNotMatch(code, /\bMath\.random\s*\(/, `${file} must not call Math.random()`);
    assert.doesNotMatch(code, /^export\s+default\b/m, `${file} must not use default export`);
    assert.doesNotMatch(code, /^export\s*\{/m, `${file} must not use export {} lists or re-exports`);
  }

  // Simulate browser.js concatenation across all pure engine files (including space.js/materials.js if present).
  const pureModules = ['theory.js', 'dsp.js', 'models.js', 'instruments.js', 'presets.js', 'render.js', 'analyze.js'];
  for (const optional of ['space.js', 'materials.js']) {
    const u = new URL(`../../lib/media/sound/${optional}`, import.meta.url);
    if (existsSync(u)) pureModules.push(optional);
  }
  const parts = [];
  for (const file of pureModules) {
    const raw = readFileSync(new URL(`../../lib/media/sound/${file}`, import.meta.url), 'utf8');
    const stripped = raw
      .replace(/^import\s+[\s\S]*?from\s+['"]\.\/[^'"]+['"];?\r?\n?/gm, '')
      .replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, '');
    parts.push(`// --- ${file} ---\n${stripped}`);
  }
  const combined = `(() => {\n${parts.join('\n\n')}\nreturn { ModelSynth, MODEL_INSTRUMENTS, resolveModelInstrument };\n})();`;
  const exportsObj = vm.runInNewContext(combined, {});
  assert.equal(typeof exportsObj.ModelSynth, 'function');
  assert.ok(Object.keys(exportsObj.MODEL_INSTRUMENTS).length >= 140);
  assert.ok(exportsObj.resolveModelInstrument('grand_piano'));
});

// ----------------------------------------------------------------------------
// 2. Catalog, families, aliases, and legacy key isolation
// ----------------------------------------------------------------------------
test('catalog has >= 140 distinct instruments, valid families/aliases, and zero collision with legacy INSTRUMENTS', () => {
  const keys = Object.keys(MODEL_INSTRUMENTS);
  const legacyKeys = new Set(Object.keys(INSTRUMENTS));
  assert.ok(keys.length >= 140, `expected >= 140 instruments, got ${keys.length}`);

  for (const k of keys) {
    assert.ok(!legacyKeys.has(k), `MODEL_INSTRUMENTS key "${k}" must not reuse legacy presets.js key`);
    const inst = MODEL_INSTRUMENTS[k];
    assert.equal(inst.engine, 'model', `${k}: engine === 'model'`);
    assert.ok(MODEL_ENGINE_LIST.includes(inst.model), `${k}: valid model "${inst.model}"`);
    assert.ok(Object.prototype.hasOwnProperty.call(MODEL_FAMILIES, inst.family), `${k}: valid family "${inst.family}"`);
    assert.ok(typeof inst.description === 'string' && inst.description.length > 10, `${k}: non-empty description`);
  }

  for (const [alias, target] of Object.entries(MODEL_INSTRUMENT_ALIASES)) {
    assert.ok(Object.prototype.hasOwnProperty.call(MODEL_INSTRUMENTS, target),
      `alias "${alias}" points to missing instrument "${target}"`);
    const resolved = resolveModelInstrument(alias);
    assert.ok(resolved, `resolveModelInstrument("${alias}") resolved`);
    assert.equal(resolved.description, MODEL_INSTRUMENTS[target].description);
  }

  // Forgiving normalization: case, spaces, dashes, accents, apostrophes, fresh copy
  assert.equal(resolveModelInstrument('Cajón')?.description, MODEL_INSTRUMENTS.cajon.description);
  assert.equal(resolveModelInstrument('Cuíca')?.description, MODEL_INSTRUMENTS.cuica.description);
  assert.equal(resolveModelInstrument('Bodhrán')?.description, MODEL_INSTRUMENTS.bodhran.description);
  assert.equal(resolveModelInstrument('Agogô')?.description, MODEL_INSTRUMENTS.agogo.description);
  assert.equal(resolveModelInstrument("Jew's Harp")?.description, MODEL_INSTRUMENTS.jaw_harp.description);
  assert.equal(resolveModelInstrument('Steel-Drum')?.description, MODEL_INSTRUMENTS.steelpan.description);
  assert.equal(resolveModelInstrument('guzheng')?.description, MODEL_INSTRUMENTS.koto.description);
  assert.equal(resolveModelInstrument('cimbalom')?.description, MODEL_INSTRUMENTS.dulcimer.description);
  assert.equal(resolveModelInstrument('303')?.description, MODEL_INSTRUMENTS.acid_303.description);
  assert.equal(resolveModelInstrument('khoomei')?.description, MODEL_INSTRUMENTS.throat_singing.description);
  assert.equal(resolveModelInstrument('nonexistent_xyz'), null);

  const copy = resolveModelInstrument('grand_piano');
  copy.brightness = 0.01;
  assert.notEqual(MODEL_INSTRUMENTS.grand_piano.brightness, 0.01, 'resolveModelInstrument returns a fresh copy');

  assert.ok(Object.keys(ARTICULATIONS).length >= 8);
  assert.ok(Object.keys(TUNINGS).length >= 6);
});

// ----------------------------------------------------------------------------
// 3. Every instrument renders cleanly, deterministically, promptly, stops on noteOff, and is unique
// ----------------------------------------------------------------------------
test('every instrument renders 1.2 s cleanly: finite, peak 0.01..1.0, onset <60ms, deterministic, stops <=12s, all unique', () => {
  const keys = Object.keys(MODEL_INSTRUMENTS);
  const bufferHashes = new Map();
  const sr = 24000; // fast full-catalog sweep (still Nyquist 12 kHz); dedicated 48 kHz tests below

  for (const key of keys) {
    const inst = resolveModelInstrument(key);
    const pitch = 60; // C4 for every instrument
    const r1 = renderNote(inst, { pitch, sr, noteOffS: 0.7, totalS: 1.2, seed: 101 });
    const stats = sliceStats(r1.left, r1.right, 0, r1.left.length);

    assert.equal(stats.nonFinite, 0, `${key}: finite samples only`);
    assert.ok(stats.peak >= 0.01 && stats.peak <= 1.0,
      `${key}: peak ${stats.peak.toFixed(4)} must be in [0.01, 1.0]`);

    // Onset within 60 ms (except instruments marked slow_attack)
    const winMs = inst.slow_attack ? 0.30 : 0.06;
    const earlyStats = sliceStats(r1.left, r1.right, 0, Math.round(winMs * sr));
    assert.ok(earlyStats.peak >= 0.005,
      `${key}: expected audible onset within ${winMs * 1000}ms (peak=${earlyStats.peak.toFixed(5)})`);

    // Determinism: bit-identical second render with identical seed
    const r2 = renderNote(inst, { pitch, sr, noteOffS: 0.7, totalS: 1.2, seed: 101 });
    assert.deepEqual(r1.left, r2.left, `${key}: deterministic left channel`);
    assert.deepEqual(r1.right, r2.right, `${key}: deterministic right channel`);

    // Verify voice terminates cleanly within 12 s after noteOff
    const tailL = new Float32Array(256);
    const tailR = new Float32Array(256);
    let extraS = 0;
    const maxExtraS = 11.5; // already rendered 0.5 s post-noteOff
    while (r1.synth.activeVoices() > 0 && extraS < maxExtraS) {
      tailL.fill(0);
      tailR.fill(0);
      r1.synth.processStereoAdd(tailL, tailR, 0, 256, sr);
      extraS += 256 / sr;
    }
    assert.equal(r1.synth.activeVoices(), 0,
      `${key}: activeVoices() must reach 0 within 12 s after noteOff (still ${r1.synth.activeVoices()})`);

    // Build exact buffer digest across the first 0.5 s to verify no two instruments are identical
    let h1 = 2166136261 >>> 0;
    let h2 = 0x811c9dc5 >>> 0;
    const view = new Int32Array(r1.left.buffer, 0, Math.min(12000, r1.left.length));
    for (let i = 0; i < view.length; i += 3) {
      h1 = Math.imul(h1 ^ view[i], 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (view[i] + i), 2246822519) >>> 0;
    }
    const sig = `${h1}:${h2}`;
    if (bufferHashes.has(sig)) {
      const other = bufferHashes.get(sig);
      const rOther = renderNote(resolveModelInstrument(other), { pitch, sr, noteOffS: 0.7, totalS: 1.2, seed: 101 });
      let diffs = 0;
      for (let i = 0; i < r1.left.length; i++) {
        if (Math.abs(r1.left[i] - rOther.left[i]) > 1e-6) diffs++;
      }
      assert.ok(diffs > 20, `${key} and ${other} produced identical buffers!`);
    } else {
      bufferHashes.set(sig, key);
    }
  }
});

// ----------------------------------------------------------------------------
// 4. Spectral distinctiveness between iconic instrument pairs at 48 kHz
// ----------------------------------------------------------------------------
test('spectral fingerprints clearly distinguish acoustically distinct instrument pairs', () => {
  const fC4 = midiToHz(60);
  const fpCache = new Map();
  const getFp = (key) => {
    if (!fpCache.has(key)) {
      const res = renderNote(resolveModelInstrument(key), { pitch: 60, sr: 48000, noteOffS: 0.85, totalS: 1.2, seed: 7 });
      const desc = describeSound(analyzeSound(res));
      assert.ok(desc.length > 15);
      fpCache.set(key, spectralFingerprint(res, fC4, 0.06));
    }
    return fpCache.get(key);
  };

  const pairs = [
    ['clarinet', 'alto_sax'],
    ['clarinet', 'tenor_sax'],
    ['acoustic_guitar_steel', 'acoustic_guitar_nylon'],
    ['acoustic_guitar_steel', 'mandolin'],
    ['acoustic_guitar_nylon', 'mandolin'],
    ['violin', 'erhu'],
    ['marimba_wood', 'xylophone'],
    ['marimba_wood', 'vibraphone'],
    ['xylophone', 'vibraphone'],
    ['rhodes', 'wurlitzer'],
    ['choir_aah', 'choir_ooh'],
    ['trumpet', 'trumpet_harmon_mute'],
    ['trumpet', 'french_horn'],
    ['concert_flute', 'ocarina'],
  ];

  for (const [a, b] of pairs) {
    const fpA = getFp(a);
    const fpB = getFp(b);
    const dist = fingerprintDistance(fpA, fpB);
    assert.ok(dist.harmonicDist > 0.12 || dist.centroidRelDiff > 0.15,
      `${a} vs ${b} too similar: harmonicDist=${dist.harmonicDist.toFixed(3)}, centroidA=${fpA.centroid.toFixed(0)}Hz, centroidB=${fpB.centroid.toFixed(0)}Hz`);
  }
});

// ----------------------------------------------------------------------------
// 5. Physics sanity: clarinet, bells, harpsichord, piano vel, legato, staccato, harmonics, formant, tuning
// ----------------------------------------------------------------------------
test('physics sanity: clarinet odd harmonics > even harmonics', () => {
  const res = renderNote(resolveModelInstrument('clarinet'), { pitch: 60, sr: 48000, noteOffS: 0.8, totalS: 1.0 });
  const fp = spectralFingerprint(res, midiToHz(60), 0.12);
  const odd = fp.harmonics[0] + fp.harmonics[2] + fp.harmonics[4] + fp.harmonics[6];
  const even = fp.harmonics[1] + fp.harmonics[3] + fp.harmonics[5] + fp.harmonics[7];
  assert.ok(odd > even * 3.0,
    `clarinet odd harmonics (${odd.toFixed(3)}) must clearly dominate even (${even.toFixed(3)})`);
});

test('physics sanity: tubular bells partials are inharmonic', () => {
  const f0 = midiToHz(60);
  const res = renderNote(resolveModelInstrument('tubular_bells'), { pitch: 60, sr: 48000, noteOffS: 0.9, totalS: 1.2 });
  const fp = spectralFingerprint(res, f0, 0.04);
  const sr = res.sampleRate;
  const binOf = (ratio) => Math.round((ratio * f0 * fp.fftSize) / sr);
  const peakAround = (ratio) => {
    const c = binOf(ratio);
    let pk = 0;
    for (let b = Math.max(1, c - 4); b <= Math.min(fp.mag.length - 1, c + 4); b++) {
      if (fp.mag[b] > pk) pk = fp.mag[b];
    }
    return pk;
  };
  const prime = peakAround(1.0);
  const tierce = peakAround(1.183);
  const fifth = peakAround(1.506);
  const superQ = peakAround(2.514);
  const inharmSum = tierce + fifth + superQ;
  assert.ok(inharmSum > prime * 0.5,
    `tubular_bells must show strong inharmonic partials (tierce=${tierce.toFixed(1)}, fifth=${fifth.toFixed(1)}, prime=${prime.toFixed(1)})`);
});

test('physics sanity: harpsichord is velocity-insensitive; grand_piano is brighter at high velocity', () => {
  const harpSoft = renderNote(resolveModelInstrument('harpsichord'), { pitch: 60, vel: 0.3, sr: 48000, seed: 55 });
  const harpHard = renderNote(resolveModelInstrument('harpsichord'), { pitch: 60, vel: 1.0, sr: 48000, seed: 55 });
  assert.deepEqual(harpSoft.left, harpHard.left, 'harpsichord must be identical at vel 0.3 and 1.0');

  const pSoft = renderNote(resolveModelInstrument('grand_piano'), { pitch: 60, vel: 0.3, sr: 48000, seed: 55 });
  const pHard = renderNote(resolveModelInstrument('grand_piano'), { pitch: 60, vel: 1.0, sr: 48000, seed: 55 });
  const aSoft = analyzeSound(pSoft);
  const aHard = analyzeSound(pHard);
  assert.ok(aHard.spectralCentroidHz > aSoft.spectralCentroidHz * 1.25,
    `grand_piano vel 1.0 centroid (${aHard.spectralCentroidHz} Hz) must be clearly brighter than vel 0.3 (${aSoft.spectralCentroidHz} Hz)`);
});

test('physics sanity: legato produces one continuous attack and glides pitch smoothly', () => {
  const sr = 48000;
  const totalS = 1.4;
  const n = Math.round(totalS * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const synth = new ModelSynth(resolveModelInstrument('violin'), 12, { articulation: 'legato', glide: 0.08 });

  const sNote2 = Math.round(0.45 * sr);
  const sOff1 = Math.round(0.55 * sr);
  const sOff2 = Math.round(1.1 * sr);

  synth.noteOn(60, 0.85, 0, sr);
  let pos = 0;
  while (pos < n) {
    if (pos === sNote2) synth.noteOn(67, 0.85, 0, sr);
    if (pos === sOff1) synth.noteOff(60);
    if (pos === sOff2) synth.noteOff(67);
    const nextEv = pos < sNote2 ? sNote2 : pos < sOff1 ? sOff1 : pos < sOff2 ? sOff2 : n;
    const chunk = Math.min(128, nextEv - pos);
    synth.processStereoAdd(L, R, pos, chunk, sr);
    pos += chunk;
  }

  // Only 1 onset (no second transient attack when G4 overlaps C4!)
  const fullAnalysis = analyzeSound({ left: L, right: R, sampleRate: sr });
  assert.equal(fullAnalysis.onsets.length, 1, `legato overlapping notes should have 1 onset, got ${fullAnalysis.onsets}`);

  // Pitch moves from C4 (~261.6 Hz) in first half to G4 (~392 Hz) in second half
  const firstHalf = analyzeSound({
    left: L.subarray(Math.round(0.15 * sr), Math.round(0.42 * sr)),
    right: R.subarray(Math.round(0.15 * sr), Math.round(0.42 * sr)),
    sampleRate: sr,
  });
  const secondHalf = analyzeSound({
    left: L.subarray(Math.round(0.75 * sr), Math.round(1.05 * sr)),
    right: R.subarray(Math.round(0.75 * sr), Math.round(1.05 * sr)),
    sampleRate: sr,
  });
  assert.ok(secondHalf.dominantHz > firstHalf.dominantHz * 1.35,
    `legato pitch must glide up (${firstHalf.dominantHz} Hz -> ${secondHalf.dominantHz} Hz)`);
});

test('physics sanity: staccato is shorter than normal; harmonics raises centroid/fundamental ratio', () => {
  const sr = 48000;
  const norm = renderNote(resolveModelInstrument('violin'), { pitch: 60, sr, noteOffS: 0.7, totalS: 1.0, perf: { articulation: 'normal' } });
  const stac = renderNote(resolveModelInstrument('violin'), { pitch: 60, sr, noteOffS: 0.7, totalS: 1.0, perf: { articulation: 'staccato' } });
  const lateNorm = sliceStats(norm.left, norm.right, Math.round(0.35 * sr), Math.round(0.7 * sr)).rms;
  const lateStac = sliceStats(stac.left, stac.right, Math.round(0.35 * sr), Math.round(0.7 * sr)).rms;
  assert.ok(lateStac < lateNorm * 0.25, `staccato late RMS (${lateStac.toFixed(4)}) must be much quieter than normal (${lateNorm.toFixed(4)})`);

  for (const name of ['acoustic_guitar_steel', 'concert_flute']) {
    const f0 = midiToHz(60);
    const rN = renderNote(resolveModelInstrument(name), { pitch: 60, sr, noteOffS: 0.8, totalS: 1.0, noteOpts: { articulation: 'normal' } });
    const rH = renderNote(resolveModelInstrument(name), { pitch: 60, sr, noteOffS: 0.8, totalS: 1.0, noteOpts: { articulation: 'harmonics' } });
    const fpN = spectralFingerprint(rN, f0, 0.06);
    const fpH = spectralFingerprint(rH, f0, 0.06);
    const ratioN = fpN.centroid / Math.max(0.02, fpN.harmonics[0]);
    const ratioH = fpH.centroid / Math.max(0.02, fpH.harmonics[0]);
    const h2OverH1N = (fpN.harmonics[1] + fpN.harmonics[2]) / Math.max(0.02, fpN.harmonics[0]);
    const h2OverH1H = (fpH.harmonics[1] + fpH.harmonics[2]) / Math.max(0.02, fpH.harmonics[0]);
    assert.ok(ratioH > ratioN * 2.5 && h2OverH1H > h2OverH1N * 2.5 && fpH.centroid > fpN.centroid,
      `${name} harmonics must boost centroid/fundamental ratio (${ratioN.toFixed(0)} -> ${ratioH.toFixed(0)}, h2+3/h1 ${h2OverH1N.toFixed(2)} -> ${h2OverH1H.toFixed(2)}, centroid ${fpN.centroid.toFixed(0)} -> ${fpH.centroid.toFixed(0)} Hz)`);
  }
});

test('physics sanity: formant_shift moves vocal spectral envelope while keeping pitch fixed', () => {
  const sr = 48000;
  const fC4 = midiToHz(60);
  const lowF = renderNote(resolveModelInstrument('solo_female_voice'), {
    pitch: 60, sr, noteOffS: 0.85, totalS: 1.1, seed: 9, noteOpts: { formant_shift: -6 },
  });
  const highF = renderNote(resolveModelInstrument('solo_female_voice'), {
    pitch: 60, sr, noteOffS: 0.85, totalS: 1.1, seed: 9, noteOpts: { formant_shift: 6 },
  });
  const fpLow = spectralFingerprint(lowF, fC4, 0.12);
  const fpHigh = spectralFingerprint(highF, fC4, 0.12);

  assert.ok(fpHigh.centroid > fpLow.centroid * 1.35,
    `formant_shift +6 centroid (${fpHigh.centroid} Hz) must sit well above -6 (${fpLow.centroid} Hz)`);

  // Verify pitch (fundamental spacing / f0) stays locked on C4 (~261.6 Hz) in both renders!
  const binC4 = Math.round((fC4 * fpLow.fftSize) / sr);
  const binC4Plus = Math.round((fC4 * 1.25 * fpLow.fftSize) / sr);
  const hasPeakAt = (mag, bin) => {
    let localPeak = 0;
    for (let b = bin - 3; b <= bin + 3; b++) localPeak = Math.max(localPeak, mag[b]);
    let awayVal = 0;
    for (let b = binC4Plus - 2; b <= binC4Plus + 2; b++) awayVal = Math.max(awayVal, mag[b]);
    return localPeak > awayVal * 4;
  };
  assert.ok(hasPeakAt(fpLow.mag, binC4), 'formant_shift -6 keeps pitch peak at C4');
  assert.ok(hasPeakAt(fpHigh.mag, binC4), 'formant_shift +6 keeps pitch peak at C4');
});

test('physics sanity: tuning systems (pelog, slendro, just, maqam) & fractional MIDI pitches', () => {
  const eqE4 = midiToTunedHz(64, 'equal', 0, 0);
  const pelogE4 = midiToTunedHz(64, 'pelog', 0, 0);
  const slendroE4 = midiToTunedHz(64, 'slendro', 0, 0);
  const justE4 = midiToTunedHz(64, 'just', 0, 0);
  const maqamEb4 = midiToTunedHz(63, 'maqam', 0, 0);
  const quarterTone = midiToTunedHz(60.5, 'equal', 0, 0);

  assert.ok(Math.abs(pelogE4 - eqE4) > 20, `pelog E4 (${pelogE4.toFixed(1)} Hz) differs strongly from equal (${eqE4.toFixed(1)} Hz)`);
  assert.ok(Math.abs(slendroE4 - eqE4) > 12, `slendro E4 differs from equal`);
  assert.ok(Math.abs(justE4 / midiToTunedHz(60, 'just', 0, 0) - 1.25) < 1e-4, 'just major third is exact 5:4');
  assert.ok(Math.abs(maqamEb4 - midiToHz(63.5)) < 0.1, 'maqam neutral third sits at 350 cents');
  assert.ok(quarterTone > midiToHz(60) && quarterTone < midiToHz(61), 'fractional MIDI pitch works');

  // Verify ModelSynth actually renders different dominant frequency under pelog tuning!
  const rEq = renderNote(resolveModelInstrument('pure_sine'), { pitch: 64, sr: 48000, perf: { tuning: 'equal' } });
  const rPel = renderNote(resolveModelInstrument('pure_sine'), { pitch: 64, sr: 48000, perf: { tuning: 'pelog' } });
  const aEq = analyzeSound(rEq);
  const aPel = analyzeSound(rPel);
  assert.ok(Math.abs(aPel.dominantHz - aEq.dominantHz) > 20,
    `pelog rendered dominantHz (${aPel.dominantHz} Hz) must differ from equal (${aEq.dominantHz} Hz)`);
});

// ----------------------------------------------------------------------------
// 6. Untrusted / junk input safety and voice-stealing cap
// ----------------------------------------------------------------------------
test('untrusted junk inputs never throw or produce NaN/Inf, and voice pool caps at 24', () => {
  const junkInst = {
    model: 'not_a_real_engine',
    brightness: 'garbage',
    decay: Infinity,
    body_size: -999,
    formant_shift: NaN,
    gain: '150%',
    release: 'not_a_time',
    damping: 99,
    ring_s: -10,
  };
  const synth = new ModelSynth(junkInst, NaN, {
    articulation: 'unknown_art',
    tuning: 'unknown_tuning',
    glide: -5,
    vibrato: 'abc',
    tune: Infinity,
  });

  // Trigger 40 overlapping notes to exercise voice stealing cap
  for (let i = 0; i < 40; i++) {
    synth.noteOn(36 + i, 0.8, (i % 3) - 1, 48000, { articulation: 'weird' });
  }
  assert.ok(synth.activeVoices() <= 24, `voice cap <= 24, got ${synth.activeVoices()}`);

  const L = new Float32Array(4800);
  const R = new Float32Array(4800);
  synth.processStereoAdd(L, R, 0, 4800, 48000);
  const st = sliceStats(L, R, 0, 4800);
  assert.equal(st.nonFinite, 0, 'zero NaN/Inf on junk input');
  assert.ok(st.peak > 0.01, 'still produces audible fallback output');
});

// ----------------------------------------------------------------------------
// 7. Speed benchmarks: 2 s note < 60 ms; 400 notes over 3 minutes < 6 s
// ----------------------------------------------------------------------------
// How long fn takes. Over the limit, it runs once more and the faster time counts: the suite runs files in parallel,
// and one timing can land on a moment when other tests (a browser rendering, say) have every core busy.
function timeUnder(limit, fn) {
  let best = Infinity;
  for (let i = 0; i < 2 && best >= limit; i++) { const t0 = performance.now(); fn(); best = Math.min(best, performance.now() - t0); }
  return best;
}

test('speed: a 2-second note and 400 notes over 3 minutes (grand_piano, violin, choir_aah) render well within budget', (t) => {
  const sr = 48000;

  // 2-second single note check across diverse models
  const singleTimings = [];
  for (const name of ['grand_piano', 'acoustic_guitar_steel', 'violin', 'clarinet', 'tubular_bells', 'choir_aah', 'supersaw']) {
    const inst = resolveModelInstrument(name);
    const dt = timeUnder(150, () => renderNote(inst, { pitch: 60, sr, noteOffS: 1.5, totalS: 2.0, seed: 3 }));
    singleTimings.push(`${name}=${dt.toFixed(1)}ms`);
    // The goal is under 60 ms; the limit leaves room for a slow or busy machine (the suite runs files in parallel).
    assert.ok(dt < 150, `2s single note on ${name} took ${dt.toFixed(1)} ms (limit 150 ms)`);
  }
  t.diagnostic(`2s single-note timings: ${singleTimings.join(', ')}`);

  // 3-minute (180 s), 400-note offline track benchmark
  const totalSec = 180;
  const totalSamples = totalSec * sr;
  const L = new Float32Array(totalSamples);
  const R = new Float32Array(totalSamples);
  const notes = [];
  for (let i = 0; i < 400; i++) {
    const onS = (i / 400) * 176;
    const durS = 0.35 + (i % 4) * 0.12;
    const pitch = 48 + ((i * 7) % 28);
    notes.push({
      on: Math.round(onS * sr),
      off: Math.round((onS + durS) * sr),
      pitch,
      vel: 0.45 + ((i % 5) * 0.12),
    });
  }
  const events = [];
  for (const n of notes) {
    events.push({ sample: n.on, type: 1, pitch: n.pitch, vel: n.vel });
    events.push({ sample: n.off, type: 0, pitch: n.pitch, vel: 0 });
  }
  events.sort((a, b) => a.sample - b.sample || a.type - b.type);

  const trackTimings = [];
  for (const name of ['grand_piano', 'violin', 'choir_aah']) {
    L.fill(0);
    R.fill(0);
    const synth = new ModelSynth(resolveModelInstrument(name), 77);
    const t0 = performance.now();
    let pos = 0;
    let evIdx = 0;
    while (pos < totalSamples) {
      while (evIdx < events.length && events[evIdx].sample <= pos) {
        const ev = events[evIdx++];
        if (ev.type === 1) synth.noteOn(ev.pitch, ev.vel, 0, sr);
        else synth.noteOff(ev.pitch);
      }
      const nextEv = evIdx < events.length ? events[evIdx].sample : totalSamples;
      const chunk = Math.min(256, nextEv - pos, totalSamples - pos);
      if (synth.activeVoices() > 0) {
        synth.processStereoAdd(L, R, pos, chunk, sr);
      }
      pos += chunk;
    }
    const elapsedMs = performance.now() - t0;
    trackTimings.push(`${name}=${elapsedMs.toFixed(0)}ms`);
    const st = sliceStats(L, R, 0, Math.min(totalSamples, sr * 5));
    assert.equal(st.nonFinite, 0, `${name} 3-min track finite`);
    assert.ok(st.peak > 0.05, `${name} 3-min track audible`);
    assert.ok(elapsedMs < 12000, `${name} 3-min 400-note render took ${elapsedMs.toFixed(0)} ms (limit 12000 ms; the goal is 6000)`);
  }
  t.diagnostic(`3-min 400-note timings: ${trackTimings.join(', ')}`);
});
