import test from 'node:test';
import assert from 'node:assert/strict';

import { encodeWav, decodeWav } from '../../lib/media/sound/wav.js';
import { getScaleIntervals, scalePitches, snapPitchToScale, arpeggiateNotes } from '../../lib/media/sound/theory.js';
import { analyzeSound, drawSoundImage } from '../../lib/media/sound/analyze.js';
import { pickVoice, withSpeech, resample, trimVoice } from '../../lib/media/sound/speech.js';
import {
  clamp,
  DrumSynthKit,
  StereoDelay,
  AlgorithmicReverb,
  Bitcrusher,
  StereoChorus,
  KarplusPluck,
  renderDrumHit,
} from '../../lib/media/sound/dsp.js';
import { resolveInstrumentPreset } from '../../lib/media/sound/presets.js';
import { checkSoundSpec, renderSound } from '../../lib/media/sound/render.js';
import { buildBrowserModule } from '../../lib/media/sound/browser.js';
import { renderFootsteps } from '../../lib/media/sound/materials.js';
import { makeImpulseResponse, rotarySpeaker, pitchShift } from '../../lib/media/sound/space.js';
import { ModelSynth, midiToTunedHz } from '../../lib/media/sound/models.js';

test('sound/wav: decodeWav rejects truncated fmt chunk and bad bit depth on 0-frame WAV; encodeWav guards Infinity sampleRate', () => {
  // Craft a WAV with a truncated 4-byte fmt chunk right before a data chunk.
  const badFmt = Buffer.alloc(48);
  badFmt.write('RIFF', 0, 'ascii');
  badFmt.writeUInt32LE(40, 4);
  badFmt.write('WAVE', 8, 'ascii');
  badFmt.write('fmt ', 12, 'ascii');
  badFmt.writeUInt32LE(4, 16); // truncated: < 16 bytes!
  badFmt.writeUInt16LE(1, 20);
  badFmt.writeUInt16LE(1, 22);
  badFmt.write('data', 24, 'ascii');
  badFmt.writeUInt32LE(16, 28);
  // Bytes 34..35 overlap into data payload, so without checking size >= 16 it misreads fmt fields!
  assert.throws(() => decodeWav(badFmt), /fmt|valid|invalid/i);

  // 0-frame WAV with unsupported PCM bit depth (12-bit) must reject instead of silently decoding 0 frames.
  const badBits = Buffer.alloc(44);
  badBits.write('RIFF', 0, 'ascii');
  badBits.writeUInt32LE(36, 4);
  badBits.write('WAVE', 8, 'ascii');
  badBits.write('fmt ', 12, 'ascii');
  badBits.writeUInt32LE(16, 16);
  badBits.writeUInt16LE(1, 20); // PCM
  badBits.writeUInt16LE(1, 22); // mono
  badBits.writeUInt32LE(48000, 24);
  badBits.writeUInt32LE(96000, 28);
  badBits.writeUInt16LE(2, 32);
  badBits.writeUInt16LE(12, 34); // unsupported 12-bit PCM
  badBits.write('data', 36, 'ascii');
  badBits.writeUInt32LE(0, 40);
  assert.throws(() => decodeWav(badBits), /bit depth|unsupported/i);

  // encodeWav with Infinity sampleRate must not throw ERR_OUT_OF_RANGE.
  const wav = encodeWav({ left: new Float32Array([0.1, -0.1]), sampleRate: Infinity });
  const dec = decodeWav(wav);
  assert.equal(dec.sampleRate, 48000);
});

test('sound/theory: getScaleIntervals rejects prototype keys; snapPitchToScale/scalePitches guard NaN; arpeggiateNotes guards Infinity step', () => {
  assert.ok(Array.isArray(getScaleIntervals('constructor')));
  assert.ok(Array.isArray(getScaleIntervals('toString')));
  assert.ok(scalePitches('C4', 'constructor').length > 0);
  assert.equal(typeof snapPitchToScale(61, 'C', 'toString'), 'number');
  assert.ok(Number.isFinite(snapPitchToScale(NaN, NaN)));
  assert.ok(scalePitches(NaN, 'major', 1).length > 0);
  const arped = arpeggiateNotes([{ note: 60, at: 0, len: 2, vel: 0.8 }], Infinity, 1, 'up');
  assert.ok(arped.length >= 2 && arped.every((n) => Number.isFinite(n.len)), 'Infinity stepBeats must fall back to finite step');
});

test('sound/analyze: analyzeSound loudnessOverTime and drawSoundImage sanitize NaN/Infinity samples', () => {
  const left = new Float32Array(2048);
  const right = new Float32Array(2048);
  for (let i = 0; i < left.length; i++) {
    left[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
    right[i] = left[i];
  }
  left[100] = NaN;
  right[500] = Infinity;
  const info = analyzeSound({ left, right, sampleRate: 48000 });
  assert.ok(info.loudnessOverTime.every(Number.isFinite), `loudnessOverTime had non-finite value: ${info.loudnessOverTime}`);

  // drawSoundImage must not poison spectrogram columns when a sample is NaN:
  // A clean 440 Hz tone with a single NaN sample should still produce bright non-background pixels in the spectrogram.
  const img = drawSoundImage({ left, right, sampleRate: 48000 }, { width: 120, height: 100 });
  // Check bottom spectrogram pane around column matching sample 100 (x ~ 6..12, y ~ 60..95) has non-#1f1f1f pixels.
  let lit = 0;
  for (let y = 55; y < 96; y++) {
    for (let x = 4; x < 20; x++) {
      const idx = (y * img.width + x) * 4;
      if (img.data[idx] !== 31 || img.data[idx + 1] !== 31 || img.data[idx + 2] !== 31) lit++;
    }
  }
  assert.ok(lit > 20, `spectrogram column around NaN sample was wiped out (only ${lit} lit pixels)`);
});

test('sound/speech: prototype-key safety in pickVoice, empty say skips TTS, bad start string avoids NaN, resample/trimVoice guard invalid args', async () => {
  const voices = [{ name: 'Zira', lang: 'en-US', gender: 'female', id: 'zira', engine: 'winrt', isDefault: true }];
  assert.doesNotThrow(() => pickVoice(voices, { lang: 'constructor', text: 'hello' }));
  const byProtoVoice = pickVoice(voices, { voice: 'constructor', text: 'hello' });
  assert.match(byProtoVoice.note, /no voice called "constructor"/i);

  let speakCalls = 0;
  const emptyRes = await withSpeech({ say: '' }, { speak: async () => { speakCalls++; return []; } });
  assert.equal(speakCalls, 0, 'empty say must not call OS speech engine');
  assert.deepEqual(emptyRes.lines, []);

  const fakeSpeak = async (lines) => lines.map(() => ({
    pcm: { left: new Float32Array(4800), right: new Float32Array(4800), sampleRate: 48000 },
    duration: 0.1,
    voice: voices[0],
    note: '',
  }));
  const badStart = await withSpeech({ layers: [{ type: 'speech', text: 'hi', start: '..' }, { type: 'speech', text: 'there' }] }, { speak: fakeSpeak });
  assert.ok(Number.isFinite(badStart.lines[0].at), `start ".." produced non-finite at: ${badStart.lines[0].at}`);
  assert.ok(Number.isFinite(badStart.lines[1].at), `second line after ".." got non-finite at: ${badStart.lines[1].at}`);

  assert.deepEqual(resample(new Float32Array([0.5, -0.5]), 0, 48000), new Float32Array([0.5, -0.5]));
  const rawWithNan = new Float32Array(2000);
  for (let i = 0; i < rawWithNan.length; i++) rawWithNan[i] = Math.sin((2 * Math.PI * 300 * i) / 48000) * 0.4;
  rawWithNan[10] = NaN;
  const trimmed = trimVoice(rawWithNan, 48000);
  assert.ok(trimmed.length > 0 && Array.from(trimmed).every(Number.isFinite), 'trimVoice must recover from NaN sample');
});

test('sound/dsp: clamp guards NaN, constructors guard NaN/Infinity, DrumSynthKit rejects prototype keys, aliased L===R not double-mixed', () => {
  assert.ok(Number.isFinite(clamp(NaN, 0, 1)), 'clamp(NaN, 0, 1) must be finite');

  // DrumSynthKit must not mutate Object.prototype.toString!
  const kit = new DrumSynthKit(1);
  try {
    kit.configurePad('toString', { __polluted__: 123 });
    assert.equal(Object.prototype.toString.__polluted__, undefined, 'configurePad("toString") polluted Object.prototype.toString!');
  } finally {
    delete Object.prototype.toString.__polluted__;
  }
  kit.trigger('constructor', 0.9);
  assert.equal(kit.activeVoices(), 0, 'trigger("constructor") must not activate a voice');

  // NaN params & Infinity sampleRate must not throw RangeError or zero-allocate delay buffers.
  assert.doesNotThrow(() => new KarplusPluck(220, Infinity));
  const del = new StereoDelay({ delay_ms: NaN, feedback: NaN, mix: NaN }, Infinity);
  assert.ok(del.bufL.length >= 16);
  const rev = new AlgorithmicReverb({ room_size: NaN, decay: NaN, mix: NaN }, 48000);
  assert.ok(rev.combsL[0].buf.length >= 8);
  const ch = new StereoChorus({ rate: NaN, depth_ms: NaN, delay_ms: NaN }, Infinity);
  assert.ok(ch.bufL.length >= 16);
  const hit = renderDrumHit({ kind: 'kick', tune: NaN, decay: NaN, tone: NaN, snap: NaN }, Infinity);
  assert.ok(hit.length > 10 && Array.from(hit).every(Number.isFinite));

  // Bitcrusher with NaN downsample must not freeze; aliased L === R must match separate buffers.
  const bc = new Bitcrusher({ bits: 4, downsample: NaN, mix: 0.5 });
  const a1 = new Float32Array([0.1, 0.4, 0.7, -0.3]);
  const a2 = new Float32Array(a1);
  bc.processStereo(a1, a2);
  const aliased = new Float32Array([0.1, 0.4, 0.7, -0.3]);
  bc.processStereo(aliased, aliased);
  for (let i = 0; i < a1.length; i++) {
    assert.ok(Math.abs(aliased[i] - a1[i]) < 1e-6, `Bitcrusher double-mixed aliased L===R at [${i}]: ${aliased[i]} vs ${a1[i]}`);
  }
});

test('sound/presets & render: prototype-key safety for presets, layers, effects, drums, paces; Infinity note at capped', () => {
  assert.equal(resolveInstrumentPreset('constructor'), null);
  assert.equal(resolveInstrumentPreset('toString'), null);

  // preset: 'toString' must not throw TypeError, and 'constructor' must warn as unknown preset.
  const rToStr = checkSoundSpec({ preset: 'toString' });
  assert.equal(rToStr.spec.preset, null);
  assert.ok(rToStr.warnings.some((w) => /unknown preset/i.test(w)));

  const rCtor = checkSoundSpec({ preset: 'constructor' });
  assert.equal(rCtor.spec.preset, null);
  assert.ok(rCtor.warnings.some((w) => /unknown preset/i.test(w)));

  // layer type: 'constructor' must warn and fall back to 'osc' WITHOUT setting layer.material!
  const rLayer = checkSoundSpec({ layers: [{ type: 'constructor', freq: 440, duration: 0.1 }] });
  assert.equal(rLayer.spec.layers[0].type, 'osc');
  assert.equal(rLayer.spec.layers[0].material, null);

  // effect type: 'constructor' must warn and be skipped (not turn into 'width'!).
  const rFx = checkSoundSpec({ effects: [{ type: 'constructor' }] });
  assert.equal(rFx.spec.effects.length, 0);

  // footsteps pace: 'constructor' must not produce NaN duration.
  const rFoot = renderSound({ layers: [{ type: 'footsteps', pace: 'constructor', count: 2 }] });
  assert.ok(Number.isFinite(rFoot.duration) && rFoot.duration > 0.2);

  // Note with at: Infinity must be clamped/ignored instead of causing a 600s render!
  const rInf = renderSound({ tracks: [{ instrument: 'piano', notes: [{ note: 'C4', at: Infinity, len: 1 }] }] });
  assert.ok(rInf.duration < 5, `at: Infinity bloated render duration to ${rInf.duration}s`);
});

test('sound/browser: preload() cache key matches play() for variation > 0 sounds', async () => {
  const src = buildBrowserModule({
    sounds: { pop: { preset: 'click', variation: 0.3 } },
    format: 'global',
  });
  let createBufferCalls = 0;
  const fakeWindow = {
    addEventListener() {},
    removeEventListener() {},
    AudioContext: class {
      constructor() { this.sampleRate = 48000; this.state = 'running'; this.destination = {}; }
      createBuffer(ch, len, sr) {
        createBufferCalls++;
        const bufs = [new Float32Array(len), new Float32Array(len)];
        return { copyToChannel(d, i) { bufs[i].set(d); }, getChannelData(i) { return bufs[i]; }, length: len, sampleRate: sr };
      }
      createBufferSource() { return { connect() {}, start() {}, stop() {}, disconnect() {} }; }
      createGain() { return { gain: { value: 1 }, connect() {} }; }
      createStereoPanner() { return { pan: { value: 0 }, connect() {} }; }
    },
  };
  const fn = new Function('window', 'globalThis', `${src}\nreturn window.ComedySound;`);
  const cs = fn(fakeWindow, fakeWindow);
  cs.preload('pop');
  assert.equal(createBufferCalls, 1);
  await cs.play('pop');
  assert.equal(createBufferCalls, 1, `play() missed preload() cache for variation > 0 sound (rendered ${createBufferCalls} times)`);
});

test('sound/materials: renderFootsteps rejects prototype shoe names like "constructor"', () => {
  const out = renderFootsteps({ surface: 'concrete', shoe: 'constructor', count: 2, seed: 1 }, 22050);
  const fallback = renderFootsteps({ surface: 'concrete', shoe: 'sneaker', count: 2, seed: 1 }, 22050);
  assert.equal(out.left.length, fallback.left.length);
  let maxDiff = 0;
  for (let i = 0; i < out.left.length; i++) maxDiff = Math.max(maxDiff, Math.abs(out.left[i] - fallback.left[i]));
  assert.ok(maxDiff < 1e-6, `unknown prototype shoe name diverged from sneaker fallback (maxDiff ${maxDiff})`);
});

test('sound/space: canyon IR with short decay is non-silent, rotary ignores empty speed_change_at, pitchShift handles aliased L===R', () => {
  const ir = makeImpulseResponse('canyon', { decay: 0.1 }, 22050);
  let irPeak = 0;
  for (let i = 0; i < ir.left.length; i++) irPeak = Math.max(irPeak, Math.abs(ir.left[i]), Math.abs(ir.right[i]));
  assert.ok(irPeak > 0.01, `canyon IR with decay: 0.1 was completely silent (peak ${irPeak})`);

  // rotarySpeaker with speed_change_at: '' must stay at 'slow' (identical to omitting speed_change_at).
  const len = 4096;
  const L1 = new Float32Array(len); const R1 = new Float32Array(len);
  const L2 = new Float32Array(len); const R2 = new Float32Array(len);
  for (let i = 0; i < len; i++) { L1[i] = R1[i] = L2[i] = R2[i] = Math.sin((2 * Math.PI * 300 * i) / 22050) * 0.5; }
  rotarySpeaker(L1, R1, 22050, { speed: 'slow' });
  rotarySpeaker(L2, R2, 22050, { speed: 'slow', speed_change_at: '' });
  let maxDiff = 0;
  for (let i = 0; i < len; i++) maxDiff = Math.max(maxDiff, Math.abs(L1[i] - L2[i]));
  assert.ok(maxDiff < 1e-6, `speed_change_at: "" switched rotary speed (maxDiff ${maxDiff})`);

  // pitchShift with aliased L === R and mix < 1 must match separate identical L/R buffers (both fast and good modes).
  for (const quality of ['good', 'fast']) {
    const sL = new Float32Array(2048); const sR = new Float32Array(2048);
    const alias = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) sL[i] = sR[i] = alias[i] = Math.sin((2 * Math.PI * 440 * i) / 22050) * 0.5;
    pitchShift(sL, sR, 22050, { semitones: 5, mix: 0.5, quality });
    pitchShift(alias, alias, 22050, { semitones: 5, mix: 0.5, quality });
    let d = 0;
    for (let i = 0; i < 2048; i++) d = Math.max(d, Math.abs(sL[i] - alias[i]));
    assert.ok(d < 1e-5, `pitchShift(${quality}) double-mixed aliased L===R (maxDiff ${d})`);
  }
});

test('sound/models: midiToTunedHz guards deg===12 IEEE-754 boundary, formant_voice/articulation reject prototype keys, modal handles empty ratios', () => {
  const hzJust = midiToTunedHz(7 - 1e-16, 'just', 7);
  const hzExact = midiToTunedHz(7, 'just', 7);
  assert.ok(Math.abs(hzJust - hzExact) < 0.01, `midiToTunedHz(7 - 1e-16, "just", 7) jumped to ${hzJust} Hz (expected ~${hzExact} Hz)`);

  // voice_type: 'constructor' must not crash with TypeError.
  const vs = new ModelSynth({ model: 'formant_voice', voice_type: 'constructor', vowel: 'toString' }, 1);
  assert.doesNotThrow(() => vs.noteOn(60, 0.8, 0, 22050));

  // articulation: 'constructor' must normalize to 'normal', not Function.
  const ms = new ModelSynth({ model: 'plucked_string' }, 1, { articulation: 'constructor' });
  assert.equal(ms.cfg.articulation, 'normal');

  // modal with empty ratios: [] must fall back to default modes instead of producing -Infinity / silence.
  const mod = new ModelSynth({ model: 'modal', ratios: [] }, 1);
  mod.noteOn(60, 0.85, 0, 22050);
  const L = new Float32Array(2048); const R = new Float32Array(2048);
  mod.processStereoAdd(L, R, 0, 2048, 22050);
  let peak = 0;
  for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]));
  assert.ok(peak > 0.05, `modal with empty ratios produced silent output (peak ${peak})`);
});
