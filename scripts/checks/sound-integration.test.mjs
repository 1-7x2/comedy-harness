// The new sound engines inside create_sound's spec (render.js): modelled instruments with playing styles and tunings,
// convolution spaces, the rotary speaker, pitch and formant shifts, physical sound layers (footsteps, impacts, liquids,
// friction), characters, the catalog, and the browser module that carries all of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { renderSound, checkSoundSpec, listPresets, buildBrowserModule, analyzeSound, INSTRUMENTS } from '../../lib/media/sound/index.js';

const energy = (a, from = 0, to = a.length) => { let e = 0; for (let i = from; i < to; i++) e += a[i] * a[i]; return e; };
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
// Zero crossings per second over a window: a rough pitch for a near-periodic sound.
function crossingsHz(a, sr, from, to) {
  let n = 0; for (let i = from + 1; i < to; i++) if ((a[i - 1] < 0) !== (a[i] < 0)) n++;
  return (n / 2) / ((to - from) / sr);
}

test('instruments by name: the original patches keep their sound, the modelled ones are new', () => {
  assert.equal(checkSoundSpec({ tracks: [{ instrument: 'piano', notes: 'C4/1' }] }).spec.tracks[0].instrument.engine, 'fm');
  for (const name of ['violin', 'grand_piano', 'sitar', 'guzheng', 'Choir Aah', 'steel-drum', 'tabla_dayan', 'acid_303']) {
    const c = checkSoundSpec({ tracks: [{ instrument: name, notes: 'C4/1' }] });
    assert.equal(c.warnings.length, 0, `${name}: ${c.warnings}`);
    assert.equal(c.spec.tracks[0].instrument.engine, 'model', name);
  }
  // An object names one and changes it; an unknown name says so.
  const o = checkSoundSpec({ tracks: [{ instrument: { preset: 'erhu', brightness: 0.3 }, notes: 'E4/1' }] }).spec.tracks[0].instrument;
  assert.equal(o.engine, 'model');
  assert.equal(o.brightness, 0.3);
  assert.match(checkSoundSpec({ tracks: [{ instrument: 'zzkazoo', notes: 'C4/1' }] }).warnings.join(), /unknown instrument "zzkazoo"/);
  const a = renderSound({ tracks: [{ instrument: 'grand_piano', notes: 'C4/2' }] });
  const b = renderSound({ tracks: [{ instrument: 'piano', notes: 'C4/2' }] });
  assert.ok(a.peak > 0.5 && b.peak > 0.5);
  assert.ok(!same(a.left.slice(0, 4000), b.left.slice(0, 4000)));
  assert.ok(Object.keys(INSTRUMENTS).length >= 17);
});

test('playing styles, per-note articulation and cents, tunings and velocity reach the instrument', () => {
  const base = { tempo: 120, tracks: [{ instrument: 'violin', notes: 'A4/1 C5/1 E5/2' }] };
  const legato = { tempo: 120, tracks: [{ instrument: 'violin', articulation: 'legato', glide: 0.12, notes: 'A4/1 C5/1 E5/2' }] };
  assert.deepEqual(checkSoundSpec(legato).spec.tracks[0].perf, { articulation: 'legato', glide: 0.12 });
  assert.ok(!same(renderSound(base).left, renderSound(legato).left));
  // Written back to back, legato notes join: no gap or new attack where the second one starts (at 1 s here).
  const joined = renderSound({ tempo: 60, tracks: [{ instrument: 'violin', articulation: 'legato', notes: 'A4/1 E5/1' }] }).left;
  const rms = (t) => { const i = Math.round(t * 48000); return Math.sqrt(energy(joined, i, i + 480) / 480); };
  for (const t of [0.98, 1.0, 1.02]) assert.ok(rms(t) > rms(0.8) * 0.7, `level at ${t}s: ${rms(t)} vs ${rms(0.8)}`);

  // A staccato note is shorter than a normal one: less sound in its second half.
  const sr = 48000;
  const norm = renderSound({ tempo: 60, duration: 1.2, tracks: [{ instrument: 'cello', notes: [{ note: 'C3', len: 1 }] }] });
  const stac = renderSound({ tempo: 60, duration: 1.2, tracks: [{ instrument: 'cello', notes: [{ note: 'C3', len: 1, articulation: 'staccato' }] }] });
  assert.ok(energy(stac.left, sr * 0.5, sr * 1.0) < energy(norm.left, sr * 0.5, sr * 1.0) * 0.5);

  // Cents move the pitch (a quarter tone down here), tunings move it too.
  const pitchOf = (spec) => { const r = renderSound(spec); return crossingsHz(r.left, sr, sr * 0.3, sr * 0.9); };
  const plain = pitchOf({ tempo: 60, tracks: [{ instrument: 'pure_sine', notes: [{ note: 'A4', len: 1 }] }] });
  const flat = pitchOf({ tempo: 60, tracks: [{ instrument: 'pure_sine', notes: [{ note: 'A4', len: 1, cents: -50 }] }] });
  assert.ok(Math.abs(plain - 440) < 6, `A4 ${plain}`);
  assert.ok(Math.abs(flat - 440 * 2 ** (-0.5 / 12)) < 6, `A4 -50 cents ${flat}`);
  const eq = renderSound({ tracks: [{ instrument: 'gamelan_saron', notes: 'D4/1 E4/1 F4/1' }] });
  const pelog = renderSound({ tracks: [{ instrument: 'gamelan_saron', tuning: 'pelog', tuning_root: 'D', notes: 'D4/1 E4/1 F4/1' }] });
  assert.equal(checkSoundSpec({ tracks: [{ instrument: 'koto', tuning_root: 'D', notes: 'D4/1' }] }).spec.tracks[0].perf.tuning_root, 2);
  assert.ok(!same(eq.left, pelog.left));

  // Soft notes are darker than hard ones (velocity to timbre), unless switched off.
  const centroid = (spec) => analyzeSound(renderSound(spec)).spectralCentroidHz;
  const soft = centroid({ tracks: [{ instrument: 'grand_piano', notes: 'C4/1@0.2' }] });
  const hard = centroid({ tracks: [{ instrument: 'grand_piano', notes: 'C4/1@1' }] });
  assert.ok(hard > soft, `centroid hard ${hard} soft ${soft}`);
});

test('spaces, the rotary speaker and pitch and formant shifts as effects', () => {
  const fx = (e) => checkSoundSpec({ layers: [{ type: 'pluck' }], effects: [e] }).spec.effects[0];
  assert.deepEqual(fx({ type: 'cathedral', mix: 0.4 }), { type: 'space', kind: 'cathedral', mix: 0.4 });
  assert.equal(fx({ type: 'reverb', kind: 'bathroom' }).type, 'space'); // a reverb that names a room
  assert.equal(fx({ type: 'reverb', mix: 0.2 }).type, 'reverb'); // a plain reverb stays the algorithmic one
  assert.equal(fx({ type: 'cabinet' }).kind, 'amp_4x12');
  assert.equal(fx({ type: 'shower' }).kind, 'bathroom'); // an alias of a space
  assert.deepEqual(fx({ type: 'leslie', speed: 'tremolo' }), { type: 'rotary', speed: 'fast', width: 0.8, drive: 0.2, mix: 1 });
  assert.equal(fx({ type: 'pitch_shift', semitones: '+7' }).semitones, 7);
  assert.equal(fx({ type: 'pitch_shift', semitones: 99 }).semitones, 24);
  assert.equal(fx({ type: 'formant', amount: -4 }).formant_shift, -4);
  assert.match(checkSoundSpec({ effects: [{ type: 'space', kind: 'zzroom' }] }).warnings.join(), /unknown space "zzroom"/);
  // A cathedral rings on: the render grows to hold its tail.
  const dry = renderSound({ layers: [{ type: 'pluck', freq: 'A3', duration: 0.3 }] });
  const big = renderSound({ layers: [{ type: 'pluck', freq: 'A3', duration: 0.3 }], effects: [{ type: 'cathedral', mix: 0.5 }] });
  assert.ok(big.duration > dry.duration + 2, `cathedral ${big.duration}s vs dry ${dry.duration}s`);
  for (const e of [{ type: 'rotary', speed: 'fast' }, { type: 'pitch_shift', semitones: -5 }, { type: 'formant_shift', semitones: 3 }, { type: 'telephone' }]) {
    const r = renderSound({ tracks: [{ instrument: 'hammond_organ', notes: 'C4/2' }], effects: [e] });
    assert.ok(r.peak > 0.5 && r.left.every(Number.isFinite), JSON.stringify(e));
  }
});

test('physical sound layers: footsteps, impacts, liquids and friction, by type or by word', () => {
  const layer = (l) => checkSoundSpec({ layers: [l] }).spec.layers[0];
  assert.equal(layer({ type: 'drip' }).type, 'liquid');
  assert.equal(layer({ type: 'drip' }).material.kind, 'drip');
  assert.equal(layer({ type: 'walk', surface: 'gravel' }).type, 'footsteps');
  assert.equal(layer({ type: 'run', surface: 'gravel' }).material.pace, 'run');
  assert.equal(layer({ surface: 'snow', count: 3 }).type, 'footsteps'); // no type, but a surface
  assert.equal(layer({ material: 'glass' }).type, 'impact');
  assert.equal(layer({ type: 'creak' }).material.kind, 'creak');
  for (const l of [
    { type: 'footsteps', surface: 'metal_plate', shoe: 'boot', count: 4 },
    { type: 'impact', material: 'wood_solid', force: 0.7 },
    { type: 'liquid', kind: 'splash' },
    { type: 'friction', kind: 'scrape', material: 'concrete', duration: 0.8 },
  ]) {
    const r = renderSound({ layers: [l] });
    assert.equal(r.warnings.length, 0, `${l.type}: ${r.warnings}`);
    assert.ok(r.peak > 0.5 && r.left.every(Number.isFinite), l.type);
  }
  // Repeats are new takes, not copies; seeds change the take.
  const sr = 48000;
  const rep = renderSound({ duration: 1.2, layers: [{ type: 'impact', material: 'ceramic', repeat: { count: 2, every: 0.5 } }] });
  assert.ok(!same(rep.left.slice(0, sr * 0.4), rep.left.slice(sr * 0.5, sr * 0.9)));
  const s1 = renderSound({ seed: 1, layers: [{ type: 'footsteps', surface: 'gravel', count: 2 }] });
  const s2 = renderSound({ seed: 2, layers: [{ type: 'footsteps', surface: 'gravel', count: 2 }] });
  assert.ok(!same(s1.left.slice(0, 20000), s2.left.slice(0, 20000)));
  assert.ok(same(s1.left, renderSound({ seed: 1, layers: [{ type: 'footsteps', surface: 'gravel', count: 2 }] }).left)); // deterministic
});

test('characters on the spec, a track or a layer add their effects', () => {
  const plain = checkSoundSpec({ layers: [{ type: 'osc' }] }).spec.effects.length;
  assert.ok(checkSoundSpec({ character: 'underwater', layers: [{ type: 'osc' }] }).spec.effects.length > plain);
  assert.ok(checkSoundSpec({ characters: ['distant', 'telephone'], layers: [{ type: 'osc' }] }).spec.effects.length >= 2);
  assert.ok(checkSoundSpec({ tracks: [{ instrument: 'concert_flute', character: 'cave', notes: 'C5/1' }] }).spec.tracks[0].effects.length > 0);
  assert.ok(checkSoundSpec({ layers: [{ type: 'drip', character: 'cave' }] }).spec.layers[0].effects.length > 0);
  assert.match(checkSoundSpec({ character: 'zzz', layers: [{ type: 'osc' }] }).warnings.join(), /unknown character "zzz"/);
  for (const c of listPresets().characters) {
    const w = checkSoundSpec({ character: c.name, layers: [{ type: 'osc' }] }).warnings;
    assert.equal(w.length, 0, `${c.name}: ${w}`);
  }
});

test('the catalog lists everything, and every recipe renders cleanly', () => {
  const p = listPresets();
  assert.ok(p.instruments.length >= 190, `${p.instruments.length} instruments`);
  assert.ok(p.instruments.some((x) => x.name === 'piano' && x.family === 'classic'));
  assert.ok(p.instruments.some((x) => x.name === 'violin' && x.family === 'bowed_strings'));
  for (const k of ['families', 'articulations', 'tunings', 'spaces', 'materials', 'characters', 'recipes']) assert.ok(p[k].length >= 5, k);
  for (const r of p.recipes) {
    const out = renderSound(r.spec);
    assert.equal(out.warnings.length, 0, `${r.name}: ${out.warnings}`);
    assert.ok(out.peak > 0.1, r.name);
  }
});

test('the browser module carries the new engines and plays them sample for sample', () => {
  const sounds = {
    tune: { seed: 5, tempo: 110, tracks: [{ instrument: 'kalimba_thumb', articulation: 'normal', notes: 'C5/1 E5/1 G5/1' }], effects: [{ type: 'space', kind: 'room', mix: 0.3 }] },
    steps: { seed: 9, layers: [{ type: 'footsteps', surface: 'wood_floor', count: 3 }], character: 'small_room' },
  };
  const code = buildBrowserModule({ sounds, format: 'global' });
  assert.doesNotMatch(code, /^\s*import\s+/m);
  class Buf { constructor(c, len, sr) { this.length = len; this.sampleRate = sr; this._c = [new Float32Array(len), new Float32Array(len)]; } getChannelData(i) { return this._c[i]; } copyToChannel(src, i) { this._c[i].set(src); } }
  class Ctx { constructor() { this.sampleRate = 48000; this.state = 'running'; this.destination = {}; } createBuffer(c, l, s) { return new Buf(c, l, s); } }
  const sandbox = { window: { addEventListener() {}, removeEventListener() {} }, AudioContext: Ctx, Float32Array, Float64Array, Int32Array, Uint32Array, Uint8Array, Int16Array, Uint16Array };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  const CS = sandbox.window.ComedySound;
  for (const name of Object.keys(sounds)) {
    const want = renderSound(sounds[name]);
    const got = CS.render(name);
    assert.equal(got.length, want.left.length, name);
    assert.ok(same(got.getChannelData(0), want.left) && same(got.getChannelData(1), want.right), `${name} differs in the browser module`);
  }
});

test('the browser module leaves out the engines its sounds do not use', () => {
  const size = (sounds, full) => buildBrowserModule({ sounds, full }).length;
  const coin = { coin: { preset: 'coin' } };
  assert.ok(size(coin) < size(coin, true) * 0.5, `coin module ${size(coin)} of ${size(coin, true)}`);
  assert.doesNotMatch(buildBrowserModule({ sounds: { v: { tracks: [{ instrument: 'violin', notes: 'C4/1' }] } } }), /models engine not used/);
  assert.doesNotMatch(buildBrowserModule({ sounds: { w: { preset: 'coin', character: 'wet' } } }), /materials engine not used|space engine not used/);
  assert.match(buildBrowserModule({ sounds: coin }), /space engine not used/);
});
