// Spoken lines in create_sound (lib/media/sound/speech.js): which voice reads what, the macOS and Linux commands, how
// lines become layers of a sound, and, on a computer that has a voice, a real line from the tool to the WAV.
//   node --test scripts/checks/speech.test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PATIENCE, hasSpeech, listVoices, parseEspeakVoices, parseSayVoices, pickVoice, resample, scriptLang, speakCommand, speakLines, speechNote, trimVoice, withSpeech } from '../../lib/media/sound/speech.js';
import { renderSound } from '../../lib/media/sound/index.js';
import { mediaTools } from '../../lib/media/index.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { TOOL_TRIGGERS } from '../../public/toolrepair.js';

const VOICES = [
  { name: 'Microsoft David', lang: 'en-US', gender: 'male', isDefault: true },
  { name: 'Microsoft Zira', lang: 'en-US', gender: 'female' },
  { name: 'Microsoft Hazel', lang: 'en-GB', gender: 'female' },
  { name: 'Microsoft Andika', lang: 'id-ID', gender: 'male' },
];
const name = (o) => pickVoice(VOICES, o, 'win32').voice.name;

describe('picking a voice', () => {
  test('by name, gender and language, else the default one', () => {
    assert.equal(name({ text: 'hi' }), 'Microsoft David');
    assert.equal(name({ text: 'hi', voice: 'zira' }), 'Microsoft Zira');
    assert.equal(name({ text: 'hi', voice: 'female' }), 'Microsoft Zira');
    assert.equal(name({ text: 'hi', voice: 'female', lang: 'en-GB' }), 'Microsoft Hazel');
    assert.equal(name({ text: 'halo', lang: 'id' }), 'Microsoft Andika');
    assert.equal(name({ text: 'halo', lang: 'Indonesian' }), 'Microsoft Andika');
  });

  test('a language with no voice: Latin letters are read with a note, other letters are refused with the way out', () => {
    const r = pickVoice(VOICES, { text: 'Guten Tag', lang: 'de' }, 'win32');
    assert.equal(r.voice.name, 'Microsoft David');
    assert.match(r.note, /no "de" voice.*Add voices/);
    assert.throws(() => pickVoice(VOICES, { text: 'こんにちは' }, 'win32'), /no "ja" voice.*Windows Settings.*en-US/s);
    assert.throws(() => pickVoice([], { text: 'hi' }, 'linux'), /no voice to speak with.*espeak-ng/);
    assert.throws(() => pickVoice([], { text: 'hi' }, 'darwin'), /System Settings/);
    assert.match(pickVoice(VOICES, { text: 'hi', voice: 'Morgan' }, 'win32').note, /no voice called "Morgan"/);
  });

  test('the letters of a text say its language when they can', () => {
    assert.deepEqual(['こんにちは', '你好', '안녕', 'Привет', 'hola'].map(scriptLang), ['ja', 'zh', 'ko', 'ru', '']);
  });
});

describe('macOS and Linux', () => {
  test('the voice lists are read', () => {
    const mac = parseSayVoices("Alex                en_US    # Most people recognize me by my voice.\nBad News            en_US    # Hello!\nKyoko               ja_JP    # こんにちは\n");
    assert.deepEqual(mac.map((v) => [v.name, v.lang, v.gender]), [['Alex', 'en-US', 'male'], ['Bad News', 'en-US', 'female'], ['Kyoko', 'ja-JP', 'female']]);
    const lin = parseEspeakVoices('Pty Language       Age/Gender VoiceName          File                 Other Languages\n 5  id              --/M      Indonesian         poz/id\n 2  en-us           --/M      English_(America)  gmw/en-US            (en 3)\n');
    assert.deepEqual(lin.map((v) => [v.id, v.lang, v.gender, v.isDefault]), [['id', 'id', 'male', false], ['id+f3', 'id', 'female', false], ['en-us', 'en-us', 'male', true], ['en-us+f3', 'en-us', 'female', false]]);
  });

  test('the text is read from a file, never put in the command', () => {
    const [cmd, args] = speakCommand({ engine: 'say', id: 'Alex', rate: 2, file: 'o.wav', text: 'secret' }, 't.txt');
    assert.equal(cmd, 'say');
    assert.deepEqual(args, ['-v', 'Alex', '-r', '350', '--file-format=WAVE', '--data-format=LEI16@22050', '-o', 'o.wav', '-f', 't.txt']);
    assert.deepEqual(speakCommand({ engine: 'espeak', cmd: 'espeak', id: 'id+f3', rate: 1, file: 'o.wav', text: 'x' }, 't.txt'), ['espeak', ['-v', 'id+f3', '-s', '165', '-w', 'o.wav', '-f', 't.txt']]);
  });
});

describe('the samples', () => {
  const tone = (hz, rate, secs, off = 0) => Float32Array.from({ length: Math.round(rate * secs) }, (_, i) => 0.4 * Math.sin((2 * Math.PI * hz * i) / rate) + off);
  const power = (x, hz, rate) => { let a = 0; let b = 0; for (let i = 0; i < x.length; i++) { a += x[i] * Math.cos((2 * Math.PI * hz * i) / rate); b += x[i] * Math.sin((2 * Math.PI * hz * i) / rate); } return (2 * Math.hypot(a, b)) / x.length; };

  test('16 kHz becomes 48 kHz without a mirror image of the voice above it', () => {
    const y = resample(tone(3000, 16000, 0.5), 16000, 48000);
    assert.equal(y.length, 24000);
    assert.ok(Math.abs(power(y, 3000, 48000) - 0.4) < 0.01);
    assert.ok(power(y, 13000, 48000) < 0.004, `${power(y, 13000, 48000)}`);
  });

  test('silence around a line and a steady offset are taken off', () => {
    const rate = 48000; const x = new Float32Array(rate * 2).fill(0.02);
    x.set(tone(300, rate, 0.5, 0.02), rate * 0.6);
    const y = trimVoice(x, rate);
    assert.ok(y.length / rate > 0.5 && y.length / rate < 0.7, `${y.length / rate} s`);
    assert.ok(Math.abs(y.reduce((a, v) => a + v, 0) / y.length) < 0.003);
    assert.equal(trimVoice(new Float32Array(1000), rate).length, 0);
  });
});

describe('speech in a spec', () => {
  // Each line takes 1 s: a tone, so the render can be measured.
  const speak = async (lines, { sampleRate }) => lines.map((l) => ({ pcm: { left: new Float32Array(sampleRate).fill(0.5), right: new Float32Array(sampleRate).fill(0.5), sampleRate }, duration: 1, voice: { name: l.voice || 'V', lang: l.lang || 'en' }, note: '' }));

  test('say, layers and sequences are all found; other sounds are left alone', async () => {
    assert.ok(hasSpeech({ say: 'hi' }));
    assert.ok(hasSpeech({ layers: [{ type: 'speech', text: 'hi' }] }));
    assert.ok(hasSpeech({ sequence: [{ at: 1, say: 'hi' }] }));
    assert.ok(hasSpeech({ sequence: [{ at: 1, sound: { layers: [{ type: 'speech', text: 'hi' }] } }] }));
    const plain = { layers: [{ type: 'osc', freq: 440 }], sequence: [{ at: 0, sound: 'coin' }] };
    assert.ok(!hasSpeech(plain));
    assert.equal((await withSpeech(plain, { speak })).spec, plain);
  });

  test('lines with no start follow one another, and the given spec is not changed', async () => {
    const spec = { say: ['one', { text: 'two', voice: 'B' }], voice: 'A', effects: [] };
    const was = JSON.stringify(spec);
    const r = await withSpeech(spec, { speak });
    assert.equal(JSON.stringify(spec), was);
    assert.deepEqual(r.lines.map((l) => [l.at, l.duration, l.voice]), [[0, 1, 'A'], [1.35, 1, 'B']]);
    assert.deepEqual(r.warnings, []);
    assert.match(speechNote(r.lines), /0\.0-1\.0 s "one" \(A, en\); 1\.4-2\.4 s "two"/);
  });

  test('a sequence counts from its own start, and lines over each other are pointed out', async () => {
    const r = await withSpeech({ sequence: [{ at: 2, say: 'go' }, { at: '2500ms', sound: { layers: [{ type: 'speech', text: 'now', start: 0.1 }] } }] }, { speak });
    assert.deepEqual(r.lines.map((l) => l.at), [2, 2.6]);
    assert.match(r.warnings.join(), /overlap at 2\.6 s: start the second at 3\.4 s/);
  });

  test('the engine renders the line where it belongs, with pan and effects, at any sample rate', async () => {
    for (const sample_rate of [48000, 22050]) {
      const { spec } = await withSpeech({ sample_rate, layers: [{ type: 'speech', text: 'hi', start: 1, pan: -1 }] }, { speak });
      const r = renderSound(spec);
      assert.deepEqual(r.warnings, []);
      const at = (t) => Math.abs(r.left[Math.round(t * r.sampleRate)]);
      assert.ok(at(0.5) < 1e-6 && at(1.5) > 0.5, `${sample_rate}: ${at(0.5)} ${at(1.5)}`);
      assert.ok(Math.abs(r.right[Math.round(1.5 * r.sampleRate)]) < 0.01);
      assert.ok(Math.abs(r.duration - 2) < 0.05, `${r.duration}`);
    }
    const { spec } = await withSpeech({ say: 'hi', character: 'cathedral' }, { speak });
    assert.ok(renderSound(spec).duration > 1.2); // the room rings on
  });

  test('without a voice (a module, the engine alone) a speech layer is silent and says why', () => {
    assert.match(renderSound({ layers: [{ type: 'speech', text: 'hi' }] }).warnings.join(), /speech has no voice here/);
  });
});

describe('create_sound', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-speech-'));
  after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const tools = mediaTools({ resolveIn: (dir, p) => path.resolve(dir, p) });

  test('a sound module cannot speak', async () => {
    await assert.rejects(tools.create_sound({ sounds: { hi: { say: 'hi' } } }, ws, {}), /"hi" speaks.*\.wav/s);
  });

  test('the tool offers say, voice, lang and speed, and the words for it load the tool', () => {
    const p = EXTRA_TOOL_DEFS.find((d) => d.name === 'create_sound').parameters.properties;
    for (const k of ['say', 'voice', 'lang', 'speed']) assert.ok(p[k], k);
    const hit = (s) => TOOL_TRIGGERS.some(([n, re]) => n === 'create_sound' && re.test(s));
    for (const s of ['make a voice over for this', 'say hello out loud', 'read this aloud', 'record a spoken message', 'narrate the intro']) assert.ok(hit(s), s);
    for (const s of ['how do you say hello in French', 'build a text to speech app', 'read this file']) assert.ok(!hit(s), s);
  });

  // Seen on GitHub's Windows machine on 2026-12-27: starting PowerShell took longer than the 30 seconds it had, and the tool
  // said only that Windows' speech did not answer. On macOS and Linux it said then that there is no voice to speak with.
  test('a busy computer gets time to start its voice, and one that is too slow is not called one without a voice', async (t) => {
    assert.ok(PATIENCE >= 120_000, `${PATIENCE}`);
    const slow = /gave no answer within 1 seconds?.*very busy.*try again/;
    const first = await import(`../../lib/media/sound/speech.js?${Date.now()}`); // (as after a start: no list of voices yet)
    if (!(await listVoices().catch(() => [])).length) return t.skip('no voice on this computer');
    await assert.rejects(first.listVoices({ patience: 1 }), slow);
    await assert.rejects(speakLines([{ text: 'too slow' }], { patience: 1 - 'too slow'.length * 40 }), slow);
  });

  test('a real line on this computer', async (t) => {
    const voices = await listVoices().catch(() => []);
    const en = voices.find((v) => /^en/i.test(v.lang));
    if (!en) return t.skip('no English voice on this computer');
    const r = await tools.create_sound({ say: `Hello. '; exit 1 $(exit 1) "quotes"`, lang: 'en' }, ws, {});
    assert.equal(r.meta.media[0].path, path.join(ws, 'media', 'sounds', 'voice.wav'));
    assert.match(r.text, /Spoken with this computer's own voice: 0\.0-\d/);
    assert.match(r.text, /saved, not played/); // gemma4:e4b told the user it had played the line
    assert.ok(r.meta.media[0].duration > 0.5 && r.meta.media[0].duration < 20, `${r.meta.media[0].duration} s`);
    assert.doesNotMatch(r.text, /DC offset: (left|right) channel/);
  });
});
