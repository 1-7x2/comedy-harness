// The hidden hearing plugin (public/plugins/hearing.js): the measurements against the standards they follow, the
// Sound Sheet and the picture, what goes to the model, the sound store, and the sound engine's check of its renders.
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import * as M from '../../public/hearing/measure.js';
import { drawSoundPicture, stackPictures, freqRange, timeLabel } from '../../public/hearing/picture.js';
import { soundSheet, soundSummary, soundUnreadNote, soundPictureLabel, findSound, listenWindow, listenHeading, compareText, soundProblems, soundCheck, decodeRate, HEARING_RULE, LISTEN_TOOL_DEF, MAX_SOUND_SECONDS } from '../../public/plugins/hearing.js';
import { buildAttachmentParts, AUDIO_EXT, audioMime } from '../../public/wire.js';
import { videoFramesNote, VIDEO_FRAMES_RULE } from '../../public/plugins/videoframes.js';
import { readWav, readSoundFile, hearPcm, pictureDataUrl, soundStore } from '../../lib/hearing.js';
import { encodeWav } from '../../lib/media/sound/wav.js';
import { READ_TOOLS } from '../../public/approval.js';

const SR = 48000;
const sine = (f, amp, sec, { sr = SR, phase = 0 } = {}) => Float32Array.from({ length: Math.round(sr * sec) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / sr + phase));
const db = (x) => 20 * Math.log10(x);
const noise = (sec, amp, seed = 1) => { let s = seed; return Float32Array.from({ length: Math.round(SR * sec) }, () => { s = (s * 1103515245 + 12345) % 2147483648; return amp * ((s / 2147483648) * 2 - 1); }); };
const cat = (...xs) => { const out = new Float32Array(xs.reduce((a, x) => a + x.length, 0)); let o = 0; for (const x of xs) { out.set(x, o); o += x.length; } return out; };
const harmonicNote = (midi, sec, amp = 0.25) => { const f = 440 * 2 ** ((midi - 69) / 12); const n = Math.round(SR * sec); return Float32Array.from({ length: n }, (_, i) => { let v = 0; for (let h = 1; h <= 4; h++) v += Math.sin((2 * Math.PI * f * h * i) / SR) / h; return amp * v * Math.min(1, i / 300, (n - i) / 300); }); };
const clicks = (bpm, sec) => { const x = new Float32Array(Math.round(SR * sec)); for (let t = 0; t < sec; t += 60 / bpm) { const s0 = Math.round(t * SR); for (let i = 0; i < 1500 && s0 + i < x.length; i++) x[s0 + i] = 0.7 * Math.exp(-i / 180) * Math.sin((2 * Math.PI * 1800 * i) / SR); } return x; };

describe('loudness (ITU-R BS.1770-4, EBU Tech 3341/3342)', () => {
  test('K-weighting at 48 kHz is the table in BS.1770-4', () => {
    const [shelf, hp] = M.kWeightCoeffs(48000);
    const close = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-8, `${v} vs ${b[i]}`));
    close(shelf.b, [1.53512485958697, -2.69169618940638, 1.19839281085285]);
    close(shelf.a, [1, -1.69065929318241, 0.73248077421585]);
    close(hp.b, [1, -2, 1]);
    close(hp.a, [1, -1.99004745483398, 0.99007225036621]);
  });
  test('a 1 kHz sine at -23 dBFS in both channels reads -23 LUFS; in one channel 3 dB less', () => {
    const s = sine(1000, 10 ** (-23 / 20), 10);
    const st = M.loudness([s, s], SR).integrated;
    assert.ok(Math.abs(st + 23) < 0.1, `stereo ${st}`);
    const mono = M.loudness([s], SR).integrated;
    assert.ok(Math.abs(mono + 26.01) < 0.1, `mono ${mono}`);
    const at44 = M.loudness([sine(1000, 10 ** (-23 / 20), 10, { sr: 44100 }), sine(1000, 10 ** (-23 / 20), 10, { sr: 44100 })], 44100).integrated;
    assert.ok(Math.abs(at44 + 23) < 0.1, `44.1 kHz ${at44}`);
  });
  test('the gates leave quiet parts out (Tech 3341: -36/-23/-36 dBFS reads -23 LUFS)', () => {
    const q = sine(1000, 10 ** (-36 / 20), 10); const l = sine(1000, 10 ** (-23 / 20), 20);
    const x = cat(q, l, q);
    const r = M.loudness([x, x], SR).integrated;
    assert.ok(Math.abs(r + 23) < 0.2, `${r}`);
    assert.equal(M.loudness([new Float32Array(SR * 2)], SR).integrated, null, 'silence has no loudness');
  });
  test('loudness range: 20 s at -20 then 20 s at -30 dBFS is about 10 LU (Tech 3342)', () => {
    const x = cat(sine(1000, 10 ** (-20 / 20), 20), sine(1000, 10 ** (-30 / 20), 20));
    const r = M.loudness([x, x], SR).lra;
    assert.ok(Math.abs(r - 10) < 1, `${r}`);
  });
});

describe('peaks and clipping', () => {
  test('true peak finds the peak between samples (a quarter-rate sine at 45°)', () => {
    const x = Float32Array.from({ length: SR }, (_, i) => Math.sin((Math.PI / 2) * i + Math.PI / 4));
    const p = M.peaks([x], SR);
    assert.ok(Math.abs(db(p.samplePeak) + 3.01) < 0.05, `sample ${db(p.samplePeak)}`);
    assert.ok(Math.abs(db(p.truePeak)) < 0.15, `true ${db(p.truePeak)}`);
    assert.equal(p.oversampling, 4);
  });
  test('clipping is runs of samples at full scale, not one loud sample', () => {
    const clipped = Float32Array.from(sine(200, 1.6, 1), (v) => Math.max(-1, Math.min(1, v)));
    const c = M.clipping([clipped], SR, 1);
    assert.ok(c.runs > 100 && c.events.length === 1, JSON.stringify(c).slice(0, 200));
    const one = sine(200, 0.5, 1); one[1000] = 1;
    assert.equal(M.clipping([one], SR, 1).runs, 0);
    const flat = Float32Array.from(clipped, (v) => v * 0.5); // clipped, then turned down
    const f = M.clipping([flat], SR, 0.5);
    assert.equal(f.runs, 0);
    assert.ok(f.flatTops >= 3);
  });
});

describe('stereo, quiet parts, spectrum', () => {
  test('correlation: inverted channels cancel, identical ones are mono, unrelated ones lose 3 dB in mono', () => {
    const n = noise(3, 0.3);
    const inv = M.stereo([n, Float32Array.from(n, (v) => -v)], SR);
    assert.ok(inv.corr < -0.99 && inv.monoLoss === Infinity && inv.negShare === 1);
    assert.equal(M.stereo([n, n.slice()], SR).identical, true);
    const un = M.stereo([n, noise(3, 0.3, 7)], SR);
    assert.ok(Math.abs(un.corr) < 0.05 && Math.abs(un.monoLoss - 3.01) < 0.3, JSON.stringify(un));
  });
  test('quiet parts are judged against the sound\'s own loud parts', () => {
    const x = cat(new Float32Array(SR), sine(440, 0.5, 2), new Float32Array(SR / 2), sine(440, 0.5, 1), new Float32Array(SR));
    const q = M.quietParts([x], SR);
    assert.ok(Math.abs(q.leadIn - 1) < 0.06, `${q.leadIn}`);
    assert.ok(Math.abs(q.tail - 1) < 0.06, `${q.tail}`);
    assert.equal(q.gaps.length, 1);
    assert.ok(Math.abs(q.gaps[0][0] - 3) < 0.06 && Math.abs(q.gaps[0][1] - 3.5) < 0.06, JSON.stringify(q.gaps));
  });
  test('band shares, and a band kept with low_hz/high_hz', () => {
    const x = Float32Array.from(sine(100, 0.3, 3), (v, i) => v + 0.3 * Math.sin((2 * Math.PI * 5000 * i) / SR));
    const h = M.measureSound({ channels: [x], sampleRate: SR }).h;
    const share = (hh, name) => hh.spectrum.bands.find((b) => b.name === name).share;
    assert.ok(share(h, 'bass') > 40 && share(h, 'high-mid') > 40, JSON.stringify(h.spectrum.bands));
    const low = M.measurePart({ channels: [x], sampleRate: SR }, { hi: 500 }).m.h;
    assert.ok(share(low, 'bass') > 99 && share(low, 'high-mid') < 0.5, JSON.stringify(low.spectrum.bands));
    assert.deepEqual(low.band, [0, 500]);
    const white = M.measureSound({ channels: [noise(3, 0.3)], sampleRate: SR }).h;
    assert.ok(white.spectrum.noisiness > 0.8, `${white.spectrum.noisiness}`);
    assert.ok(M.measureSound({ channels: [sine(440, 0.3, 3)], sampleRate: SR }).h.spectrum.noisiness < 0.1);
  });
});

describe('rhythm, key, pitch', () => {
  test('a 120 BPM click track: its onsets and tempo; noise has no steady beat', () => {
    const h = M.measureSound({ channels: [clicks(120, 12)], sampleRate: SR }).h;
    assert.ok(h.rhythm.steady && Math.abs(h.rhythm.bpm - 120) <= 1, JSON.stringify(h.rhythm));
    assert.ok(Math.abs(h.rhythm.onsets - 24) <= 1);
    assert.ok(Math.abs(h.rhythm.at[1] - 0.5) < 0.05);
    const n = M.measureSound({ channels: [noise(10, 0.3)], sampleRate: SR }).h;
    assert.equal(n.rhythm.steady, false);
    assert.equal(n.rhythm.bpm, null);
  });
  test('the key of a C major tune, from its notes; a lone tone or noise gets none', () => {
    const tune = cat(...[60, 62, 64, 65, 67, 69, 71, 72, 67, 64, 60, 65, 69, 72, 67, 60].map((m) => harmonicNote(m, 0.5)));
    const h = M.measureSound({ channels: [tune], sampleRate: SR }).h;
    assert.equal(h.key.name, 'C major');
    assert.equal(h.key.from, 'notes');
    assert.ok(h.key.r > 0.9);
    assert.equal(h.pitch.low, 'C4');
    assert.equal(h.pitch.high, 'C5');
    assert.deepEqual(h.pitch.notes.slice(0, 3).map((n) => Math.round(n[2])), [60, 62, 64]);
    assert.ok(!M.measureSound({ channels: [sine(440, 0.3, 4)], sampleRate: SR }).h.key.name, 'one note is no key');
    assert.ok(!M.measureSound({ channels: [noise(4, 0.3)], sampleRate: SR }).h.key.name);
  });
  test('pitch (YIN) of a 440 Hz tone and a 1 kHz sine, with the tuning in cents', () => {
    const a = M.measureSound({ channels: [harmonicNote(69, 2)], sampleRate: SR }).h.pitch;
    assert.ok(Math.abs(a.median - 440) <= 2 && a.low === 'A4' && a.voiced > 0.9, JSON.stringify(a));
    const k = M.measureSound({ channels: [sine(1000, 0.3, 2)], sampleRate: SR }).h.pitch;
    assert.ok(Math.abs(k.median - 1000) <= 3 && Math.abs(k.cents - 21) <= 3, JSON.stringify(k)); // 1 kHz is B5 + 21 cents
  });
});

describe('a part of a sound', () => {
  test('times stay counted from the start of the whole sound', () => {
    const x = clicks(120, 10);
    const { m } = M.measurePart({ channels: [x], sampleRate: SR }, { start: 4, end: 8 });
    assert.equal(m.h.offset, 4);
    assert.ok(Math.abs(m.h.duration - 4) < 0.01);
    assert.ok(m.h.rhythm.at[0] >= 3.95 && m.h.rhythm.at[0] < 4.1, JSON.stringify(m.h.rhythm.at));
    const pre = M.measurePart({ channels: [x.slice(4 * SR, 8 * SR)], sampleRate: SR }, { offset: 4 }).m;
    assert.deepEqual(pre.h.rhythm.at, m.h.rhythm.at, 'cut before (the page) or here: the same times');
  });
  test('listenWindow keeps the asked part inside the sound', () => {
    assert.deepEqual(listenWindow({}, 10), { start: 0, end: 10, lo: 0, hi: 0, whole: true });
    assert.deepEqual(listenWindow({ start: 8, end: 30, low_hz: 2000, high_hz: 200 }, 10), { start: 8, end: 10, lo: 200, hi: 2000, whole: false });
    const w = listenWindow({ start: 50 }, 10);
    assert.ok(w.end - w.start >= 0.05 && w.end <= 10);
    assert.match(listenHeading('a.wav', { start: 1, end: 2, lo: 0, hi: 250, whole: false }), /1\.00 s to 2\.00 s, only below 250 Hz/);
  });
  test('findSound: by number, by name, the newest of the same name, or the only one', () => {
    const list = [{ name: 'take1.wav' }, { name: 'take2.wav' }, { name: 'clip.mp4', kind: 'video' }];
    assert.equal(findSound(list, '2').name, 'take2.wav');
    assert.equal(findSound(list, 'TAKE1.wav').name, 'take1.wav');
    assert.equal(findSound(list, 'clip').name, 'clip.mp4');
    assert.equal(findSound(list, 'nothing'), null);
    assert.equal(findSound([{ name: 'only.wav' }], '').name, 'only.wav');
  });
});

describe('the Sound Sheet and the picture', () => {
  const tune = cat(...[60, 64, 67, 72, 67, 64, 60, 62, 65, 69, 72, 69].map((m) => harmonicNote(m, 0.4)));
  const pcm = { channels: [tune, Float32Array.from(tune, (v) => v * 0.9)], sampleRate: SR };
  const m = M.measureSound(pcm);
  test('the sheet gives numbers with what they are compared to, and says what it can\'t tell', () => {
    const s = soundSheet('tune.wav', m.h, { picture: true, canListen: true });
    assert.match(s, /^<attachment name="tune\.wav" kind="sound" duration="4\.8s">/);
    for (const re of [/LUFS integrated/, /-23 LUFS/, /-14 LUFS/, /true peak [+-]\d/, /Clipping: none/, /correlation \+1\.00/, /pink noise/, /Tempo|No steady beat|Too short/, /Krumhansl/, /C4|E4|G4/, /The picture:/, /no speech-to-text or sound-recognition model/, /call listen_to_sound with sound "tune\.wav"/]) assert.match(s, re);
    assert.doesNotMatch(soundSheet('tune.wav', m.h), /The picture:|listen_to_sound/);
    assert.match(soundSheet('clip.mp4', m.h, { kind: 'video' }), /kind="video sound track"[\s\S]*The sound track of this video/);
    assert.match(soundSummary('tune.wav', m.h, { canListen: true }), /sent earlier: 4\.8 s, -\d+\.\d LUFS, true peak/);
    assert.match(soundUnreadNote('x.mp3', 'no decoder'), /could not be measured \(no decoder\)[\s\S]*can't hear sound/);
    assert.match(soundPictureLabel('tune.wav'), /waveform, spectrogram/);
  });
  test('loud, clipped, phase-flipped sound is called out', () => {
    const hot = Float32Array.from(sine(220, 1.8, 4), (v) => Math.max(-1, Math.min(1, v)));
    const h = M.measureSound({ channels: [hot, Float32Array.from(hot, (v) => -v)], sampleRate: SR }).h;
    const s = soundSheet('hot.wav', h);
    assert.match(s, /Clipping: \d+ runs/);
    assert.match(s, /cancel each other when mixed to mono/);
    assert.match(s, /Mixed to mono it is silent/);
    const p = soundProblems(h);
    assert.ok(p.some((x) => /clips/.test(x)) && p.some((x) => /cancel when mixed to mono/.test(x)), p.join(' '));
    assert.match(soundCheck(h), /To fix:/);
    assert.match(soundCheck(m.h), /No problems found/);
    assert.deepEqual(soundProblems({ silent: true }), ['It is silent.']);
  });
  test('compareText puts the main numbers side by side', () => {
    const t = compareText({ name: 'a.wav', h: m.h }, { name: 'b.wav', h: M.measureSound({ channels: [clicks(120, 8)], sampleRate: SR }).h });
    assert.match(t, /Compared \(first \| second\): a\.wav \| b\.wav/);
    assert.match(t, /Tempo: .* \| 1(19|20|21) BPM/);
    assert.match(t, /Key: C major \(0\.\d+\) \| not judged/);
  });
  test('the picture: the asked size, the magma colours, labels; two stacked to compare', () => {
    const pic = drawSoundPicture(pcm, m, { width: 1024, height: 576 });
    assert.equal(pic.width, 1024); assert.equal(pic.height, 576);
    assert.equal(pic.data.length, 1024 * 576 * 4);
    const colours = new Set();
    for (let i = 0; i < pic.data.length; i += 4 * 97) colours.add((pic.data[i] << 16) | (pic.data[i + 1] << 8) | pic.data[i + 2]);
    assert.ok(colours.has((64 << 16) | (224 << 8) | 255), 'the cyan pitch line is drawn');
    assert.ok(colours.size > 30, 'a spectrogram, not a blank');
    const two = stackPictures([pic, pic], ['A', 'B']);
    assert.equal(two.width, 1024); assert.ok(two.height > 1152);
    assert.deepEqual(freqRange(48000), [30, 16000]);
    assert.deepEqual(freqRange(16000), [30, 7999]);
    assert.equal(timeLabel(75, 15), '1:15');
    assert.equal(timeLabel(2.5, 0.5), '2.5s');
    assert.equal(timeLabel(0.75, 0.25), '0.75s', 'quarter steps keep both decimals');
  });
});

describe('what the model gets', () => {
  const h = M.measureSound({ channels: [harmonicNote(69, 2)], sampleRate: SR }).h;
  const soundPic = 'data:image/jpeg;base64,/9j/AAAA';
  const seeing = { provider: 'anthropic', name: 'claude-sonnet-4-6', wire: 'anthropic', vision: 1 };
  const blind = { provider: 'deepseek', name: 'deepseek-v4-pro' };
  test('a sound file: its picture (with its label) and its sheet for a model that sees; the sheet alone otherwise', () => {
    const a = { kind: 'audio', name: 'a440.wav', mime: 'audio/wav', hearing: h, soundPic };
    const seen = buildAttachmentParts([a], seeing, { canListen: true });
    assert.equal(seen.parts[0].image_url.url, soundPic);
    assert.match(seen.parts[1].text, /Picture of the sound a440\.wav/);
    assert.match(seen.textNotes[0], /Sound file, measured by Comedy Harness[\s\S]*A4/);
    const notSeen = buildAttachmentParts([a], blind);
    assert.equal(notSeen.parts.length, 0);
    assert.match(notSeen.textNotes[0], /LUFS integrated/);
    assert.doesNotMatch(notSeen.textNotes[0], /The picture:/);
    const older = buildAttachmentParts([a], seeing, { recent: false });
    assert.equal(older.parts.length, 0);
    assert.match(older.textNotes[0], /sent earlier/);
    const ollama = buildAttachmentParts([a, { kind: 'image', name: 'p.png', mime: 'image/png', data: 'iVBORw0=' }], { provider: 'ollama', name: 'gemma4:e4b', vision: 1 }, { perPicture: false, numbers: new Map() });
    assert.match(ollama.textNotes.at(-1), /a440\.wav: sound picture/);
  });
  test('a video\'s sound track follows its frames, and the video note says it is there', () => {
    const v = { kind: 'video', name: 'clip.mp4', mime: 'video/mp4', duration: 2, frames: [{ t: 0, data: 'AAAA' }], hearing: h, soundPic };
    const r = buildAttachmentParts([v], seeing, {});
    assert.match(r.textNotes[0], /its sound track is measured in the Sound Sheet that follows/);
    assert.match(r.textNotes[1], /The sound track of this video, measured/);
    assert.ok(r.parts.some((p) => p.image_url?.url === soundPic));
    assert.match(videoFramesNote({ name: 'c.mp4', fps: 5, hearing: h }, { frames: [], total: 1, unique: 1 }), /Its sound track is measured/);
    assert.match(videoFramesNote({ name: 'c.mp4', fps: 5 }, { frames: [], total: 1, unique: 1 }), /The sound track is not included/);
    assert.match(VIDEO_FRAMES_RULE, /a Sound Sheet for the sound track follows/);
  });
  test('file types, the tool and the rule', () => {
    for (const n of ['a.mp3', 'a.wav', 'a.flac', 'a.m4a', 'a.ogg', 'a.opus', 'a.aiff']) assert.ok(AUDIO_EXT.test(n), n);
    assert.equal(audioMime('x.flac'), 'audio/flac');
    assert.equal(audioMime('x.bin', 'audio/x-foo'), 'audio/x-foo');
    assert.equal(LISTEN_TOOL_DEF.function.name, 'listen_to_sound');
    assert.deepEqual(LISTEN_TOOL_DEF.function.parameters.required, ['sound']);
    assert.ok(READ_TOOLS.has('listen_to_sound'));
    assert.match(HEARING_RULE, /can't hear sound[\s\S]*listen_to_sound/);
    assert.equal(decodeRate(60, 44100), 44100);
    assert.equal(decodeRate(60, 0), 48000);
    assert.equal(decodeRate(MAX_SOUND_SECONDS, 44100), 24000);
  });
});

describe('Node: WAV, the store, the sound engine', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-hearing-'));
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  test('WAV files are read with every channel (mono stays mono), and long ones are cut', async () => {
    const tone = sine(440, 0.4, 1.5);
    const mono = readWav(encodeWav({ left: tone, sampleRate: SR }, { channels: 1 }));
    assert.equal(mono.channels.length, 1);
    assert.equal(mono.sampleRate, SR);
    const st = readWav(encodeWav({ left: tone, right: sine(330, 0.4, 1.5), sampleRate: SR }, { bits: 24 }));
    assert.equal(st.channels.length, 2);
    assert.ok(Math.abs(st.channels[0][1000] - tone[1000]) < 1e-5);
    const cut = readWav(encodeWav({ left: tone, sampleRate: SR }, { channels: 1 }), { maxSeconds: 1 });
    assert.equal(cut.channels[0].length, SR);
    assert.equal(cut.cut, 1);
    const file = path.join(tmp, 'a.wav');
    fs.writeFileSync(file, encodeWav({ left: tone, sampleRate: SR }, { channels: 1 }));
    const pcm = await readSoundFile(file);
    const r = hearPcm(pcm);
    assert.equal(r.h.channels, 1);
    assert.match(pictureDataUrl(r.picture), /^data:image\/png;base64,/);
    assert.throws(() => readWav(Buffer.from('not a wav at all')), /not a WAV/);
  });
  test('without a decoder, other formats say what to do', async () => {
    const file = path.join(tmp, 'b.mp3');
    fs.writeFileSync(file, Buffer.from('ID3 not really'));
    const old = process.env.COMEDY_FFMPEG;
    process.env.COMEDY_FFMPEG = path.join(tmp, 'no-ffmpeg');
    try {
      if (process.platform !== 'darwin') await assert.rejects(readSoundFile(file), /no decoder for this format[\s\S]*ffmpeg/);
      else await assert.rejects(readSoundFile(file));
    } finally { if (old === undefined) delete process.env.COMEDY_FFMPEG; else process.env.COMEDY_FFMPEG = old; }
  });
  test('the store keeps a sound once, by its content, and lets the oldest go past its cap', async () => {
    const store = soundStore(tmp, { cap: 2500 });
    const a = await store.put(Buffer.alloc(1000, 1), 'one.mp3');
    assert.match(a, /^[a-f0-9]{40}\.mp3$/);
    assert.equal(await store.put(Buffer.alloc(1000, 1), 'again.mp3'), a, 'the same bytes, the same id');
    assert.ok(store.file(a));
    await new Promise((r) => setTimeout(r, 20));
    const b = await store.put(Buffer.alloc(1000, 2), 'two.wav');
    await new Promise((r) => setTimeout(r, 20));
    await store.put(Buffer.alloc(1000, 3), 'three.wav');
    assert.equal(store.file(a), null, 'the oldest went');
    assert.ok(store.file(b));
    assert.equal(store.file('../../secret'), null);
    assert.equal(store.file('a'.repeat(40) + '/x'), null);
  });
  test('create_sound checks its render the way an attached sound is checked', async () => {
    const { mediaTools } = await import('../../lib/media/index.js');
    const tools = mediaTools({ resolveIn: (d, p) => path.resolve(d, p), before: async () => {}, after: async () => {}, register: () => {} });
    const r = await tools.create_sound({ spec: { tempo: 120, duration: 3, tracks: [{ instrument: 'piano', notes: 'C4 E4 G4 C5' }] } }, tmp, {});
    assert.match(r.text, /Checked the way an attached sound is \(the Sound Sheet\):[\s\S]*LUFS integrated[\s\S]*(No problems found|To fix:)/);
    assert.match(r.meta.image, /^data:image\/png;base64,/);
  });
});

describe('the terminal CLI, end to end (a stand-in Ollama that sees pictures)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-hearing-cli-'));
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  test('an attached WAV gets its sheet and picture, and listen_to_sound measures a part of it again', { timeout: 120000 }, async () => {
    const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const ws = path.join(tmp, 'ws'); const data = path.join(tmp, 'data'); const home = path.join(tmp, 'home');
    for (const d of [ws, data, home, path.join(tmp, 'appdata', 'obsidian')]) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(tmp, 'appdata', 'obsidian', 'obsidian.json'), '{"vaults":{}}');
    fs.writeFileSync(path.join(ws, 'tune.wav'), encodeWav({ left: cat(harmonicNote(60, 1), harmonicNote(64, 1), harmonicNote(67, 1)), sampleRate: SR }, { channels: 1 }));
    const bodies = [];
    const mock = http.createServer((req, res) => {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'seer:latest', capabilities: ['completion', 'vision', 'tools'] }] }));
        if (req.url === '/api/show') return res.end(JSON.stringify({ capabilities: ['completion', 'vision', 'tools'] }));
        if (req.url !== '/api/chat') { res.statusCode = 404; return res.end('{}'); }
        const j = JSON.parse(body);
        bodies.push(j);
        const msg = j.messages.some((m) => m.role === 'tool') ? { role: 'assistant', content: 'Heard: C E G.' }
          : { role: 'assistant', content: '', tool_calls: [{ function: { name: 'listen_to_sound', arguments: { sound: 'tune.wav', start: 1, end: 2 } } }] };
        res.setHeader('content-type', 'application/x-ndjson');
        res.end(`${JSON.stringify({ message: msg, done: false })}\n${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 10, eval_count: 5 })}\n`);
      });
    });
    await new Promise((r) => mock.listen(0, '127.0.0.1', r));
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${mock.address().port}`, projectsSeeded: true, obsidianVault: '' }));
    try {
      const out = await new Promise((resolve) => {
        const env = { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'appdata') };
        const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'What is this? Listen to the middle.', '--attach', 'tune.wav', '--model', 'ollama:seer:latest', '--perm', 'reads', '--no-save', '--max-turns', '3', '-C', ws], { env, stdio: ['ignore', 'pipe', 'pipe'] });
        let text = '';
        child.stdout.on('data', (d) => { text += d; });
        child.stderr.on('data', (d) => { text += d; });
        const t = setTimeout(() => { child.kill(); resolve(`${text}\n[timeout]`); }, 100000);
        child.on('exit', () => { clearTimeout(t); resolve(text); });
      });
      assert.ok(bodies.length >= 2, `the model was asked twice\n${out.slice(-1500)}`);
      const first = bodies[0].messages.find((m) => m.role === 'user');
      assert.match(first.content, /<attachment name="tune\.wav" kind="sound" duration="3\.0s">/);
      assert.match(first.content, /this Sound Sheet and the picture of it are what you have/);
      assert.equal(first.images?.length, 1, 'a model that sees pictures gets the sound picture');
      assert.ok(bodies[0].tools.some((t) => t.function?.name === 'listen_to_sound'), 'the tool is offered');
      const result = bodies[1].messages.find((m) => m.role === 'tool');
      assert.match(result.content, /tune\.wav: 1\.00 s to 2\.00 s/);
      assert.match(result.content, /this Sound Sheet is what you have/);
      assert.match(result.content, /E4/, 'the part from 1 to 2 s is the E');
      assert.match(out, /Heard: C E G\./);
    } finally {
      mock.close();
    }
  });
});
