// Checks for lib/media/sound/ (run: node --test scripts/checks/sound.test.mjs). Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import {
  renderSound,
  checkSoundSpec,
  SFX,
  INSTRUMENTS,
  listPresets,
  midiToNoteName,
  noteToMidi,
  midiToHz,
  noteToHz,
  parseChord,
  scalePitches,
  snapPitchToScale,
  generateEuclideanSteps,
  encodeWav,
  decodeWav,
  analyzeSound,
  describeSound,
  drawSoundImage,
  buildBrowserModule,
} from '../../lib/media/sound/index.js';

function assertCleanAudio(res, label = 'audio') {
  assert.ok(res.left instanceof Float32Array, `${label}: left is Float32Array`);
  assert.ok(res.right instanceof Float32Array, `${label}: right is Float32Array`);
  assert.equal(res.left.length, res.right.length, `${label}: stereo lengths match`);
  assert.ok(res.left.length > 0, `${label}: non-empty`);
  assert.ok(res.peak <= 1.00001, `${label}: peak ${res.peak} <= 1`);
  for (let i = 0; i < res.left.length; i++) {
    const l = res.left[i];
    const r = res.right[i];
    assert.ok(Number.isFinite(l) && Number.isFinite(r), `${label}: finite sample at ${i}`);
    assert.ok(Math.abs(l) <= 1.00001 && Math.abs(r) <= 1.00001, `${label}: bounded sample at ${i}`);
  }
}

test('pure browser modules have zero Node imports and zero Math.random calls', () => {
  const pureFiles = ['theory.js', 'dsp.js', 'presets.js', 'render.js', 'analyze.js'];
  for (const file of pureFiles) {
    const raw = readFileSync(new URL(`../../lib/media/sound/${file}`, import.meta.url), 'utf8');
    const code = raw.replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /from\s+['"]node:/, `${file} must not import node:*`);
    assert.doesNotMatch(code, /\brequire\s*\(/, `${file} must not call require()`);
    assert.doesNotMatch(code, /\bMath\.random\s*\(/, `${file} must not call Math.random()`);
  }
});

test('music theory: notes, MIDI, Hz, scales, chords, Euclidean rhythms', () => {
  assert.equal(noteToMidi('C4'), 60);
  assert.equal(noteToMidi('A4'), 69);
  assert.equal(noteToMidi('C#3'), 49);
  assert.equal(noteToMidi('Eb5'), 75);
  assert.equal(midiToNoteName(60), 'C4');
  assert.equal(midiToNoteName(69), 'A4');
  assert.ok(Math.abs(midiToHz(69) - 440) < 1e-6);
  assert.ok(Math.abs(noteToHz('A4') - 440) < 1e-6);

  const am7 = parseChord('Am7');
  assert.deepEqual(am7.pitchClasses, ['A', 'C', 'E', 'G']);
  assert.deepEqual(am7.notes, [69, 72, 76, 79]);

  assert.deepEqual(parseChord('C').pitchClasses, ['C', 'E', 'G']);
  assert.deepEqual(parseChord('Am').pitchClasses, ['A', 'C', 'E']);
  assert.deepEqual(parseChord('F#m7b5').pitchClasses, ['F#', 'A', 'C', 'E']);
  assert.deepEqual(parseChord('Gsus4').pitchClasses, ['G', 'C', 'D']);
  assert.deepEqual(parseChord('Cmaj7').pitchClasses, ['C', 'E', 'G', 'B']);
  assert.deepEqual(parseChord('Bdim').pitchClasses, ['B', 'D', 'F']);
  assert.deepEqual(parseChord('Eaug').pitchClasses, ['E', 'G#', 'C']);

  const slash = parseChord('C/G', 4);
  assert.deepEqual(slash.pitchClasses, ['G', 'C', 'E', 'G']);
  assert.ok(slash.notes[0] < slash.notes[1], 'slash bass sits below root');

  const cMaj = scalePitches('C4', 'major', 1);
  assert.deepEqual(cMaj, [60, 62, 64, 65, 67, 69, 71]);
  assert.equal(snapPitchToScale(61, 0, 'major'), 62);

  const tresillo = generateEuclideanSteps(3, 8, 0);
  assert.equal(tresillo.length, 8);
  assert.equal(tresillo.filter(Boolean).length, 3);
});

test('determinism: identical seed produces bit-identical buffers; different seed varies presets', () => {
  const specA = { preset: 'gunshot', variation: 0.6, seed: 1234 };
  const r1 = renderSound(specA);
  const r2 = renderSound(specA);
  assertCleanAudio(r1, 'gunshot-1');
  assert.deepEqual(r1.left, r2.left);
  assert.deepEqual(r1.right, r2.right);

  const r3 = renderSound({ preset: 'gunshot', variation: 0.6, seed: 5678 });
  assertCleanAudio(r3, 'gunshot-diff-seed');
  let diffs = 0;
  const n = Math.min(r1.left.length, r3.left.length);
  for (let i = 0; i < n; i++) {
    if (r1.left[i] !== r3.left[i]) diffs++;
  }
  assert.ok(diffs > 100, 'different seed with variation must change output');
});

test('every required SFX preset renders non-silent, clean, sensible length and passes plausibility checks', () => {
  const required = [
    'beep', 'double_beep', 'timer_done', 'alarm_clock', 'countdown_tick', 'clock_tick',
    'click', 'ui_pop', 'ui_hover', 'toggle_on', 'toggle_off', 'notification', 'chime',
    'success', 'error', 'warning', 'message_sent', 'message_received', 'coin', 'jump',
    'powerup', 'powerdown', 'level_up', 'game_over', 'laser', 'gunshot', 'shotgun',
    'machine_gun', 'reload', 'explosion', 'punch', 'hit', 'whoosh', 'footstep',
    'door_knock', 'heartbeat', 'typing', 'camera_shutter', 'ding', 'rain', 'wind',
    'engine_hum', 'blip_8bit', 'drum_roll',
  ];
  const presetList = listPresets();
  assert.ok(presetList.sfx.length >= 40, `expected >= 40 SFX, got ${presetList.sfx.length}`);
  assert.ok(presetList.instruments.length >= 14, `expected >= 14 instruments, got ${presetList.instruments.length}`);

  for (const name of required) {
    assert.equal(typeof SFX[name], 'function', `SFX.${name} is a function`);
    assert.ok(SFX[name].description && SFX[name].description.length > 5, `SFX.${name} has description`);
  }

  for (const name of Object.keys(SFX)) {
    const res = renderSound({ preset: name, seed: 42, sampleRate: 22050 });
    assertCleanAudio(res, `sfx:${name}`);
    assert.equal(res.warnings.length, 0, `sfx:${name} unexpected warnings: ${res.warnings.join('; ')}`);
    const a = analyzeSound(res);
    assert.ok(a.peakDb > -25, `sfx:${name} non-silent (peakDb=${a.peakDb})`);
    assert.ok(a.duration > 0.01 && a.duration < 15, `sfx:${name} sensible duration (${a.duration}s)`);
    assert.equal(a.clipping, 0, `sfx:${name} has no clipping`);
    const desc = describeSound(a);
    assert.ok(desc.length > 20, `sfx:${name} description non-empty`);
  }

  // Targeted acoustic plausibility checks at full 48 kHz
  const beep440 = analyzeSound(renderSound({ preset: 'beep', freq: 440 }));
  assert.ok(Math.abs(beep440.dominantHz - 440) / 440 < 0.03, `beep 440 Hz dominant=${beep440.dominantHz}`);
  assert.equal(beep440.pitchNote, 'A4');
  assert.ok(beep440.noisiness < 0.15, `beep tonal (noisiness=${beep440.noisiness})`);

  const gun = analyzeSound(renderSound({ preset: 'gunshot' }));
  assert.ok(gun.noisiness >= 0.45, `gunshot noisy (${gun.noisiness})`);
  assert.equal(gun.envelope, 'percussive');

  const boom = analyzeSound(renderSound({ preset: 'explosion' }));
  assert.ok(boom.noisiness >= 0.45, `explosion noisy (${boom.noisiness})`);
  assert.equal(boom.envelope, 'percussive');

  const coin = analyzeSound(renderSound({ preset: 'coin' }));
  assert.ok(coin.noisiness < 0.15, `coin tonal (${coin.noisiness})`);
  assert.ok(coin.brightness === 'bright' || coin.spectralCentroidHz >= 2500, `coin bright (${coin.brightness}, ${coin.spectralCentroidHz}Hz)`);

  const rain = analyzeSound(renderSound({ preset: 'rain' }));
  assert.ok(rain.noisiness >= 0.5, `rain noisy (${rain.noisiness})`);
  assert.equal(rain.envelope, 'sustained');

  const whoosh = analyzeSound(renderSound({ preset: 'whoosh' }));
  assert.ok(whoosh.noisiness >= 0.45, `whoosh noisy (${whoosh.noisiness})`);
  assert.equal(whoosh.envelope, 'swelling');

  const timer = analyzeSound(renderSound({ preset: 'timer_done' }));
  assert.equal(timer.envelope, 'repeating');
  assert.ok(timer.onsets.length >= 4, `timer_done repeating onsets=${timer.onsets.length}`);
});

test('tracks: 4-bar song with notes, chords, arp, and drums matches tempo length', () => {
  const makeSong = (tempo) => ({
    tempo,
    seed: 11,
    sampleRate: 22050,
    tracks: [
      {
        drums: {
          kick: 'x...x...x...x...',
          snare: '....x.......x...',
          hat: 'x.x.x.x.x.x.x.x.',
          bars: 4,
          swing: 0.1,
        },
        gain: 0.85,
      },
      {
        instrument: 'bass',
        notes: 'A2/2 A2/2 F2/2 F2/2 C2/2 C2/2 G2/2 G2/2',
        gain: 0.75,
      },
      {
        instrument: 'pad',
        chords: 'Am7/4 F/4 C/4 G/4',
        octave: 4,
        gain: 0.45,
      },
      {
        instrument: 'pluck',
        chords: [{ chord: 'Am7', at: 0, len: 4, octave: 5 }],
        arp: { mode: 'updown', rate: 0.5, octaves: 1 },
        gain: 0.5,
      },
    ],
  });

  const slow = renderSound(makeSong(120)); // 4 bars = 16 beats = 8.0s (+ release tail)
  assertCleanAudio(slow, 'song-120');
  assert.ok(slow.duration >= 7.8 && slow.duration <= 9.6, `120 BPM 4-bar duration=${slow.duration}s`);

  const fast = renderSound(makeSong(160)); // 4 bars = 16 beats = 6.0s (+ release tail)
  assertCleanAudio(fast, 'song-160');
  assert.ok(fast.duration >= 5.8 && fast.duration <= 7.5, `160 BPM 4-bar duration=${fast.duration}s`);
  assert.ok(fast.duration < slow.duration - 1.2, 'faster tempo produces shorter song');

  // Every built-in instrument renders clean non-silent audio
  for (const name of Object.keys(INSTRUMENTS)) {
    const r = renderSound({
      tempo: 120,
      sampleRate: 22050,
      tracks: [{ instrument: name, notes: 'C4/1 E4/1' }],
    });
    assertCleanAudio(r, `inst:${name}`);
    assert.ok(r.peak > 0.1, `instrument ${name} audible`);
  }
});

test('sequence places sounds accurately on timeline', () => {
  const res = renderSound({
    sampleRate: 22050,
    sequence: [
      { at: 0.0, sound: 'countdown_tick' },
      { at: 0.5, sound: 'countdown_tick' },
      { at: 1.0, sound: 'countdown_tick', pitch: 5 },
    ],
  });
  assertCleanAudio(res, 'sequence');
  const a = analyzeSound(res);
  assert.equal(a.onsets.length, 3, `expected 3 onsets, got ${a.onsets}`);
  assert.ok(Math.abs(a.onsets[1] - 0.5) < 0.05, `2nd onset near 0.5s: ${a.onsets[1]}`);
  assert.ok(Math.abs(a.onsets[2] - 1.0) < 0.05, `3rd onset near 1.0s: ${a.onsets[2]}`);
});

test('forgiving input parsing: units, note names, aliases, camelCase & snake_case', () => {
  const spec = {
    sampleRate: 48000,
    fadeIn: '10ms',
    fadeOut: '20ms',
    gain: '-6dB',
    layers: [
      {
        type: 'osc',
        wave: 'sawtooth',
        freq: '440Hz',
        freqEnd: 'C#4',
        sweepTime: '250ms',
        duration: '0.35s',
        gain: '50%',
        envelope: 'pluck',
        filter: { type: 'lp', cutoff: '1.8kHz', q: 1.2 },
      },
      {
        type: 'osc',
        wave: 'sin',
        freq: 'A4',
        duration: '200ms',
        gain: '-3dB',
      },
    ],
    effects: [
      { type: 'reverb', roomSize: '40%', mix: '20%' },
      { type: 'delay', delayMs: '120ms', feedback: '30%', pingPong: true, mix: '20%' },
      { type: 'eq', low: '+2dB', mid: '-1dB', high: '+2dB' },
      { type: 'compressor', thresholdDb: '-14dB', ratio: 3, mix: '80%' },
      { type: 'saturator', drive: 1.5, mode: 'tube', mix: '30%' },
      { type: 'filter', mode: 'hp', cutoff: '60Hz', q: 0.707 },
      { type: 'bitcrush', bits: 12, downsample: 1, mix: '20%' },
      { type: 'chorus', rate: '1.5Hz', depthMs: '3ms', mix: '25%' },
      { type: 'width', width: 1.2 },
    ],
  };

  const checked = checkSoundSpec(spec);
  assert.equal(checked.warnings.length, 0, `unexpected warnings: ${checked.warnings.join('; ')}`);
  assert.equal(checked.spec.layers[0].wave, 'saw');
  assert.equal(checked.spec.layers[0].freq, 440);
  assert.ok(Math.abs(checked.spec.layers[0].freq_end - noteToHz('C#4')) < 0.01);
  assert.equal(checked.spec.layers[0].sweep_time, 0.25);
  assert.equal(checked.spec.layers[0].filter.type, 'lowpass');
  assert.equal(checked.spec.layers[0].filter.cutoff, 1800);
  assert.equal(checked.spec.layers[1].wave, 'sine');
  assert.equal(checked.spec.gain_db, -6);

  const res = renderSound(spec);
  assertCleanAudio(res, 'forgiving');
  const a = analyzeSound(res);
  // Normalized to -1 dBFS, then master gain -6 dB -> peak near -7 dBFS
  assert.ok(Math.abs(a.peakDb - (-7.0)) < 0.5, `expected peak near -7 dBFS, got ${a.peakDb}`);
});

test('limits, safety clamping, NaN sanitization, unknown keys collect warnings', () => {
  const checked = checkSoundSpec({
    sampleRate: 96000,
    duration: 99999,
    bogusTopKey: 123,
    layers: Array.from({ length: 80 }, () => ({ type: 'osc', freq: NaN, duration: 0.1, unknownLayerProp: true })),
    tracks: [{ instrument: 'lead', notes: Array.from({ length: 2100 }, (_, i) => ({ note: 60, at: i * 0.25, len: 0.1 })) }],
  });
  assert.equal(checked.spec.sample_rate, 48000);
  assert.equal(checked.spec.duration, 600);
  assert.equal(checked.spec.layers.length, 64);
  assert.equal(checked.spec.tracks[0].notes.length, 2000);
  assert.ok(checked.warnings.some((w) => w.includes('clamped')), 'duration clamp warning');
  assert.ok(checked.warnings.some((w) => w.includes('bogusTopKey')), 'unknown top key warning');
  assert.ok(checked.warnings.some((w) => w.includes('layers count')), 'layer cap warning');
  assert.ok(checked.warnings.some((w) => w.includes('note count')), 'note cap warning');

  // Extreme hot un-normalized render must still be brickwall-limited <= 1.0 with zero NaNs
  const hot = renderSound({
    normalize: false,
    gain: '+30dB',
    layers: [
      { type: 'osc', wave: 'saw', freq: 220, duration: 0.15, gain: 4 },
      { type: 'osc', wave: 'square', freq: Infinity, duration: 0.15, gain: 4 },
    ],
  });
  assertCleanAudio(hot, 'hot-limited');
});

test('WAV encode -> decode round-trip at 16, 24, and 32-bit float + mono duplication', () => {
  const src = renderSound({ preset: 'notification', sampleRate: 44100 });
  for (const [bits, tol] of [[16, 2e-4], [24, 2e-5], [32, 1e-6]]) {
    const wav = encodeWav(src, { bits });
    assert.ok(Buffer.isBuffer(wav));
    const dec = decodeWav(wav);
    assert.equal(dec.sampleRate, 44100);
    assert.equal(dec.left.length, src.left.length);
    assert.equal(dec.right.length, src.right.length);
    let maxErr = 0;
    for (let i = 0; i < src.left.length; i++) {
      maxErr = Math.max(maxErr, Math.abs(dec.left[i] - src.left[i]), Math.abs(dec.right[i] - src.right[i]));
    }
    assert.ok(maxErr < tol, `${bits}-bit WAV max error ${maxErr} >= ${tol}`);
  }

  // Mono WAV decodes into identical left and right channels
  const monoWav = encodeWav(src, { bits: 16, channels: 1 });
  const decMono = decodeWav(monoWav);
  assert.deepEqual(decMono.left, decMono.right);

  // Decoder skips extra RIFF chunks (e.g. JUNK) cleanly before data
  const junk = Buffer.from([0x4a, 0x55, 0x4e, 0x4b, 4, 0, 0, 0, 1, 2, 3, 4]);
  const withJunk = Buffer.concat([monoWav.subarray(0, 36), junk, monoWav.subarray(36)]);
  withJunk.writeUInt32LE(withJunk.length - 8, 4);
  const decJunk = decodeWav(withJunk);
  assert.deepEqual(decJunk.left, decMono.left);
});

test('drawSoundImage returns exact RGBA dimensions with expected palette', () => {
  const sound = renderSound({ preset: 'coin', sampleRate: 22050 });
  const img = drawSoundImage(sound, { width: 400, height: 180 });
  assert.equal(img.width, 400);
  assert.equal(img.height, 180);
  assert.ok(img.data instanceof Uint8ClampedArray);
  assert.equal(img.data.length, 400 * 180 * 4);

  let bgCount = 0;
  let accentCount = 0;
  let specLitCount = 0;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * 4;
      const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2], a = img.data[i + 3];
      assert.equal(a, 255);
      if (r === 31 && g === 31 && b === 31) bgCount++;
      if (y < img.height / 2 && r >= 230 && g <= 95 && b >= 75) accentCount++;
      if (y > img.height * 0.55 && (r > 60 || g > 40 || b > 45)) specLitCount++;
    }
  }
  assert.ok(bgCount > 1000, 'has dark #1f1f1f background');
  assert.ok(accentCount > 50, 'has #ed2553 waveform pixels');
  assert.ok(specLitCount > 100, 'has rendered spectrogram energy');
});

test('buildBrowserModule runs in node:vm and matches renderSound samples identically', async () => {
  const testSpec = { preset: 'coin', seed: 77, sampleRate: 48000 };
  const expected = renderSound(testSpec);

  const esmCode = buildBrowserModule({ sounds: { coin: testSpec }, format: 'esm' });
  assert.doesNotMatch(esmCode, /^\s*import\s+/m, 'ESM bundle has zero imports');
  assert.match(esmCode, /export default ComedySound;\s*$/);

  const globalCode = buildBrowserModule({
    sounds: { coin: testSpec, shot: { preset: 'gunshot', variation: 0.4 } },
    format: 'global',
  });
  assert.doesNotMatch(globalCode, /^\s*import\s+/m, 'global bundle has zero imports');

  // Minimal fake Web Audio API inside an isolated vm context
  let createBufferCalls = 0;
  let startedSources = 0;
  let stoppedSources = 0;
  let resumed = false;

  class FakeAudioBuffer {
    constructor(channels, length, sampleRate) {
      this.numberOfChannels = channels;
      this.length = length;
      this.sampleRate = sampleRate;
      this._ch = Array.from({ length: channels }, () => new Float32Array(length));
    }
    getChannelData(c) { return this._ch[c]; }
    copyToChannel(src, c) { this._ch[c].set(src); }
  }

  class FakeAudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.state = 'suspended';
      this.destination = { kind: 'dest' };
    }
    async resume() { this.state = 'running'; resumed = true; }
    createBuffer(ch, len, sr) {
      createBufferCalls++;
      return new FakeAudioBuffer(ch, len, sr);
    }
    createBufferSource() {
      return {
        buffer: null,
        onended: null,
        connect() {},
        disconnect() {},
        start() { startedSources++; },
        stop() { stoppedSources++; },
      };
    }
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    createStereoPanner() { return { pan: { value: 0 }, connect() {} }; }
  }

  const sandbox = {
    window: { addEventListener() {}, removeEventListener() {} },
    AudioContext: FakeAudioContext,
    Float32Array,
    Float64Array,
    Uint8Array,
    Uint16Array,
    Uint8ClampedArray,
    Math,
    Number,
    String,
    Object,
    Array,
    Map,
    Set,
    JSON,
    Error,
    RegExp,
    Boolean,
    Promise,
    parseFloat,
    parseInt,
    isFinite,
  };
  sandbox.globalThis = sandbox;

  vm.runInNewContext(globalCode, sandbox);
  const CS = sandbox.window.ComedySound;
  assert.ok(CS, 'window.ComedySound exposed');
  assert.deepEqual(CS.list(), ['coin', 'shot']);

  // Exact sample match between ComedySound.render() and Node renderSound()
  const buf = CS.render('coin');
  assert.equal(buf.sampleRate, expected.sampleRate);
  assert.equal(buf.length, expected.left.length);
  assert.deepEqual(buf.getChannelData(0), expected.left);
  assert.deepEqual(buf.getChannelData(1), expected.right);

  // Caching: playing same non-variant sound twice renders only once into cache
  const beforePlay = createBufferCalls;
  await CS.play('coin', { volume: 0.8, pan: -0.2 });
  await CS.play('coin', { volume: 0.8, pan: 0.2 });
  assert.equal(resumed, true, 'suspended AudioContext resumed on play');
  assert.equal(createBufferCalls - beforePlay, 1, 'cached AudioBuffer reused on repeat play');
  assert.equal(startedSources, 2);

  // Variation pool: repeated plays with variation render at most 4 cached variants
  const beforeVar = createBufferCalls;
  for (let i = 0; i < 6; i++) {
    await CS.play('shot', { variation: 0.4 });
  }
  assert.equal(createBufferCalls - beforeVar, 4, 'variation pool caches 4 variants and reuses them');

  // Preload & stopAll
  CS.preload('coin');
  CS.stopAll();
  assert.equal(stoppedSources, 8, 'stopAll stopped all active sources');
});
