// Regression tests for Round 7 bug sweep: public/plugins/* and public/hearing/*
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { kWeightCoeffs, kSteps, measureSound } from '../../public/hearing/measure.js';
import { drawSoundPicture, timeLabel, stackPictures } from '../../public/hearing/picture.js';
import { clock } from '../../public/plugins/hearing.js';
import { tileTime, keyFrames, frameTimes, sheetPlan, videoFramesNote } from '../../public/plugins/videoframes.js';
import { scrubTime } from '../../public/plugins/videotools.js';
import { wordSounds } from '../../public/plugins/sound.js';
import { letterSounds, numberWord, readLatin, soundsIn } from '../../public/plugins/sound-intl.js';
import { isStopword } from '../../public/plugins/lang.js';
import { exactFacts } from '../../public/plugins/bigbrain.js';
import { jokeTurn } from '../../public/plugins/jokes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

test('hearing/measure.js: kWeightCoeffs stays stable at low sample rates (2 kHz)', () => {
  const sr = 2000;
  const [shelf] = kWeightCoeffs(sr);
  assert.ok(shelf.a.every((v) => Number.isFinite(v)));
  // A stable 2nd-order IIR filter requires |a2| < 1
  assert.ok(Math.abs(shelf.a[2]) < 1, `Unstable K-weighting pole at ${sr} Hz: a=${JSON.stringify(shelf.a)}`);
  const x = new Float32Array(sr * 2);
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
  const steps = kSteps(x, sr);
  assert.ok(steps.length > 0);
  for (const v of steps) {
    assert.ok(Number.isFinite(v) && v < 1e6, `kSteps exploded at ${sr} Hz: ${v}`);
  }
});

test('hearing/picture.js: drawSoundPicture uses power-of-2 FFT at 144 kHz, timeLabel avoids :60, stackPictures handles empty', () => {
  // 144 kHz has Math.round(144000 / 48000) === 3 -> non-power-of-2 FFT size before fix!
  const sr = 144000;
  const n = 24000;
  const ch = [new Float32Array(n)];
  for (let i = 0; i < n; i++) ch[0][i] = 0.6 * Math.sin((2 * Math.PI * 1000 * i) / sr);
  const m = measureSound({ channels: ch, sampleRate: sr });
  const pic = drawSoundPicture({ channels: ch, sampleRate: sr }, m, { width: 640, height: 360 });
  // Check spectrogram panel pixels (middle of image) are actually drawn (not all pure black/0 from NaN)
  let nonDark = 0;
  for (let y = 100; y < 220; y++) {
    for (let x = 90; x < 550; x++) {
      const i = (y * pic.width + x) * 4;
      if (pic.data[i] + pic.data[i + 1] + pic.data[i + 2] > 60) nonDark++;
    }
  }
  assert.ok(nonDark > 500, `Spectrogram at 144 kHz corrupted (only ${nonDark} non-dark pixels)`);

  assert.equal(timeLabel(119.96, 0.1), '2:00.0');
  assert.equal(timeLabel(59.96, 0.1), '1:00.0');

  const empty = stackPictures([], []);
  assert.equal(empty.width, 0);
  assert.equal(empty.height, 0);
});

test('hearing/page.js: video decode failure with curly apostrophe maps to no-sound-track message', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'hearing', 'page.js'), 'utf8');
  const m = /hearingError:\s*video\s*&&\s*(\/[^/]+\/[a-z]*)\.test/.exec(src);
  assert.ok(m, 'Expected video hearingError regex in public/hearing/page.js');
  const re = new RegExp(m[1].slice(1, m[1].lastIndexOf('/')), m[1].slice(m[1].lastIndexOf('/') + 1));
  assert.equal(re.test('this sound format couldn’t be decoded here'), true, `Regex ${m[1]} must match decodeSound error`);
});

test('hearing.js, videoframes.js, videotools.js: time formatters never emit :60 and videoframes guards edge inputs', () => {
  assert.equal(clock(119.96, 1), '2:00.0');
  assert.equal(clock(59.96, 1), '1:00.0');
  assert.equal(tileTime(59.96), '1:00.0');
  assert.equal(scrubTime(59.996), '1:00.00');

  assert.deepEqual(keyFrames([], -1), []);
  assert.deepEqual(keyFrames([], 0), []);

  const ft = frameTimes(10, { fps: 0, max: 0 });
  assert.ok(ft.times.length > 0 && Number.isFinite(ft.fps) && ft.fps > 0);

  const manyFrames = Array.from({ length: 30 }, (_, i) => ({ n: i + 1, t: i * 0.2, data: `d${i}` }));
  const plan = sheetPlan({ width: 1280, height: 720, frames: manyFrames }, 0);
  assert.equal(plan.pages.length, 1, 'sheets <= 0 must clamp to 1 sheet, not unlimited');

  const note = videoFramesNote({ name: 'a.mp4', fps: -5 }, plan);
  assert.ok(!note.includes('-0.2 s'), `Negative fps leaked into videoFramesNote: ${note}`);
});

test('sound.js, sound-intl.js, lang.js: prototype key names never leak functions or throw', () => {
  const ts = wordSounds('toString');
  assert.ok(ts.every((v) => typeof v === 'string'), `wordSounds('toString') leaked non-string: ${ts}`);
  const cs = wordSounds('constructor');
  assert.ok(cs.every((v) => typeof v === 'string'), `wordSounds('constructor') leaked non-string: ${cs}`);

  assert.equal(typeof letterSounds('toString'), 'object');
  assert.equal(letterSounds('toString').a, 'E');
  assert.equal(numberWord(2, 'toString'), 'two');
  assert.equal(typeof readLatin('hello', 'toString'), 'string');
  assert.ok(Array.isArray(soundsIn('hello', 'toString')));

  assert.equal(isStopword('the', 'toString'), false);
  assert.equal(isStopword('the', 'constructor'), false);
});

test('bigbrain.js: leap-day countdown finds next real Feb 29 (not March 1) and handles years < 100', () => {
  const facts = exactFacts('how many days until February 29', { now: new Date(2024, 5, 1) });
  assert.equal(facts.length, 1);
  assert.ok(facts[0].text.includes('2028-02-29'), `Expected 2028-02-29, got: ${facts[0].text}`);

  const ancient = exactFacts('what day of the week was 0050-01-01');
  assert.equal(ancient.length, 1);
  assert.ok(ancient[0].text.startsWith('0050-01-01'), `Year 50 rolled to 1950: ${ancient[0].text}`);
});

test('jokes.js: non-ASCII text after knock-knock is not misclassified as knockAlone', () => {
  const r = jokeTurn('Тук-тук, расскажи мне про погоду в Москве сегодня');
  assert.notEqual(r?.kind, 'knock-start', 'Sentence with extra Russian words after Тук-тук must not trigger knock-start');

  const pure = jokeTurn('Тук-тук!');
  assert.equal(pure?.kind, 'knock-start');
});
