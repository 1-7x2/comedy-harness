// Deterministic offline sound synthesizer & music renderer.
// Pure JS with no Node imports so it runs identically in Node and browser pages.
//
// SPEC FORMAT (all keys accept snake_case or camelCase; units like "440Hz", "250ms", "-6dB", "50%" and note names "A4" work):
// {
//   sample_rate: 48000,               // 22050 | 44100 | 48000 (default 48000)
//   seed: 1,                          // integer PRNG seed for determinism (default 1)
//   duration: 2.0,                    // optional seconds; auto-sized & trimmed if omitted (max 600s)
//   gain: 0,                          // master gain in dB (applied after normalize)
//   normalize: true,                  // normalize peak to -1 dBFS before master gain & limiter
//   fade_in: 0, fade_out: 0,          // master fade times in seconds
//   tempo: 120,                       // BPM for tracks & tempo-synced effects (20..400)
//   preset: 'gunshot',                // optional SFX preset name (see presets.js)
//   variation: 0,                     // 0..1 seeded pitch/tone/timing variation for presets
//   pitch: 0, speed: 1, intensity: 0.7, freq: 880, // optional preset params
//   layers: [                         // raw synthesis layers (max 64)
//     { type: 'osc'|'noise'|'fm'|'drum'|'pluck', wave, pulse_width, freq, freq_end, sweep, sweep_time,
//       start, duration, envelope, gain, pan, filter, noise, fm, drum, vibrato, tremolo, repeat, effects }
//     { type: 'impact'|'footsteps'|'liquid'|'friction', material|surface|kind, ... }  // physical SFX (materials.js)
//   ],
//   character: 'wet' | ['distant', 'underwater'],  // ready-made effect sets (materials.js CHARACTERS); also on tracks/layers
//   tracks: [                         // musical tracks (notes + chords + arp + drums)
//     { instrument: 'piano'|'violin'|{ preset: 'violin', brightness: 0.4 }|{...}, notes: [...] | "C4/1 E4/1 G4/2 r/1",
//       articulation: 'legato'|'staccato'|'tremolo'|..., glide, vibrato, tuning: 'pelog', tune (cents),
//       chords: [...] | "Am7/4 F/4 C/4 G/4", arp: { mode, rate, octaves },
//       drums: { kick: 'x...x...', snare: '....x...', hat: 'x.x.x...', steps_per_beat: 4, bars: 4, swing: 0 },
//       gain, pan, effects }
//   ],
//   sequence: [                       // timeline of nested specs or preset names
//     { at: 0.0, sound: 'countdown_tick' | {...}, gain: 1, pan: 0, pitch: 0, variation: 0 }
//   ],
//   effects: [                        // stereo effect chain (reverb, delay, eq, compressor, limiter,
//     { type: 'reverb', ... }         // saturator, filter, bitcrush, chorus, flanger, bass_boost, gain, pan, width,
//                                     // space (convolution: rooms, halls, bodies, cabinets), rotary, pitch_shift, formant_shift)
//   ]
// }

import { noteToMidi, midiToHz, noteToHz, parseChord, arpeggiateNotes } from './theory.js';
import {
  TAU, clamp, sanitizeSample, dbToLinear, linearToDb, equalPowerPan, stereoBalancePan, resampleStereo,
  XorShift32, NoiseGenerator, Oscillator, DahdsrEnvelope, StateVariableFilter,
  StereoStateVariableFilter, qToResonance, KarplusPluck, DRUM_KINDS, renderDrumHit,
  DrumSynthKit, ThreeXOscSynth, FmSynth, PluckSynth, StereoDelay, AlgorithmicReverb,
  CompressorLimiter, SoftSaturator, ParametricEq, Bitcrusher, StereoChorus,
  StereoEnhancer, BassBooster,
} from './dsp.js';
import { SFX, INSTRUMENTS, resolveInstrumentPreset } from './presets.js';
import { ModelSynth } from './models.js';
import { resolveModelInstrument } from './instruments.js';
import { applySpace, rotarySpeaker, pitchShift, formantShift, SPACE_KINDS, SPACE_ALIASES } from './space.js';
import { renderMaterialLayer, characterEffects } from './materials.js';

const ALLOWED_SAMPLE_RATES = [22050, 44100, 48000];
const MAX_DURATION_DEFAULT = 600;
const MAX_LAYERS = 64;
const MAX_NOTES = 2000;
const MAX_TRACKS = 32;
const MAX_SEQUENCE_ITEMS = 512;
const MAX_REPEATS = 256;
const MAX_EFFECTS = 16;
const MAX_SEQ_DEPTH = 4;

const WAVE_ALIASES = {
  sin: 'sine', sine: 'sine',
  tri: 'triangle', triangle: 'triangle',
  saw: 'saw', sawtooth: 'saw',
  sq: 'square', sqr: 'square', square: 'square',
  pulse: 'pulse', pwm: 'pulse', rect: 'pulse',
  analog: 'analog_saw', analogsaw: 'analog_saw', analog_saw: 'analog_saw',
  noise: 'noise', white: 'noise', pink: 'noise', brown: 'noise',
};

const FILTER_ALIASES = {
  lp: 'lowpass', lpf: 'lowpass', lowpass: 'lowpass', low_pass: 'lowpass', low: 'lowpass',
  hp: 'highpass', hpf: 'highpass', highpass: 'highpass', high_pass: 'highpass', high: 'highpass',
  bp: 'bandpass', bpf: 'bandpass', bandpass: 'bandpass', band_pass: 'bandpass',
  notch: 'notch', br: 'notch', bandreject: 'notch', band_reject: 'notch',
};

const DRUM_ALIASES = {
  kick: 'kick', bd: 'kick', bassdrum: 'kick', bass_drum: 'kick',
  snare: 'snare', sd: 'snare', snare_drum: 'snare',
  clap: 'clap', cp: 'clap', handclap: 'clap',
  closed_hat: 'closed_hat', hat: 'closed_hat', ch: 'closed_hat', hh: 'closed_hat', hihat: 'closed_hat', hi_hat: 'closed_hat', closedhat: 'closed_hat',
  open_hat: 'open_hat', oh: 'open_hat', openhat: 'open_hat', open_hihat: 'open_hat',
  rim: 'rim', rs: 'rim', rimshot: 'rim',
  low_tom: 'low_tom', lt: 'low_tom', floor_tom: 'low_tom', tom_low: 'low_tom',
  mid_tom: 'mid_tom', mt: 'mid_tom', tom: 'mid_tom', tom_mid: 'mid_tom',
  high_tom: 'high_tom', ht: 'high_tom', tom_high: 'high_tom',
  crash: 'crash', cr: 'crash', cymbal: 'crash',
  ride: 'ride', rd: 'ride',
  perc: 'perc', woodblock: 'perc', bongo: 'perc',
  sub808: 'sub808', '808': 'sub808', sub_808: 'sub808', sub: 'sub808',
};

const EFFECT_ALIASES = {
  reverb: 'reverb', verb: 'reverb', hall: 'reverb', room: 'reverb',
  delay: 'delay', echo: 'delay',
  eq: 'eq', parametric_eq: 'eq',
  compressor: 'compressor', comp: 'compressor',
  limiter: 'limiter', lim: 'limiter',
  saturator: 'saturator', sat: 'saturator', saturation: 'saturator', distortion: 'saturator', overdrive: 'saturator', clip: 'saturator',
  filter: 'filter', svf: 'filter', lp: 'filter', hp: 'filter', bp: 'filter',
  bitcrush: 'bitcrush', bitcrusher: 'bitcrush', crush: 'bitcrush', lofi: 'bitcrush',
  chorus: 'chorus',
  flanger: 'flanger', flange: 'flanger',
  bass_boost: 'bass_boost', bassboost: 'bass_boost',
  gain: 'gain', volume: 'gain',
  pan: 'pan',
  width: 'width', stereo: 'width', stereo_width: 'width', enhancer: 'width',
  space: 'space', convolution: 'space', convolve: 'space', convolution_reverb: 'space', ir: 'space', impulse_response: 'space',
  cabinet: 'space', cab: 'space', amp: 'space', amp_sim: 'space', speaker: 'space', body: 'space',
  rotary: 'rotary', leslie: 'rotary', rotary_speaker: 'rotary', rotor: 'rotary',
  pitch_shift: 'pitch_shift', pitchshift: 'pitch_shift', pitch_shifter: 'pitch_shift', transpose: 'pitch_shift', pitch: 'pitch_shift',
  formant_shift: 'formant_shift', formant: 'formant_shift', formants: 'formant_shift', formant_shifter: 'formant_shift',
};

// A room, hall, body or cabinet by name (space.js), or null.
function soundSpaceKind(name) {
  if (typeof name !== 'string') return null;
  const k = name.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (Object.hasOwn(SPACE_KINDS, k)) return k;
  const a = Object.hasOwn(SPACE_ALIASES, k) ? SPACE_ALIASES[k] : null;
  return a && Object.hasOwn(SPACE_KINDS, a) ? a : null;
}
// The kind a bare type means when it names no room: {type: "cabinet"} is a guitar amp's cabinet.
const SOUND_SPACE_DEFAULTS = { cabinet: 'amp_4x12', cab: 'amp_4x12', amp: 'amp_4x12', amp_sim: 'amp_4x12', speaker: 'laptop_speaker', body: 'guitar_body' };
// About how long each space rings, for sizing the render (the silence after is trimmed).
const SOUND_SPACE_TAILS = { cathedral: 7, church: 5, cave: 5, canyon: 4.5, stadium: 4, concert_hall: 3.5, hall: 3.2, warehouse: 3, parking_garage: 3, tunnel: 3, stairwell: 2.5, plate: 3, spring: 2.5, chamber: 2, room: 1, small_room: 0.7, studio: 0.6, bathroom: 1.2, closet: 0.4, car: 0.4, forest: 1.2, outdoor: 1.2 };

// Characters ("wet", "underwater", "telephone"...) as the effects they stand for, for spec, track or layer.
function soundCharacterFx(val, warnings, ctx) {
  if (val === undefined || val === null || val === '' || val === false) return [];
  const names = Array.isArray(val) ? val : String(val).split(/[,+&]/);
  const out = [];
  for (const raw of names.slice(0, 4)) {
    const name = String(raw || '').trim();
    if (!name) continue;
    const fx = characterEffects(name);
    if (fx) out.push(...fx);
    else warnings.push(`${ctx}: unknown character "${name}" skipped`);
  }
  return out;
}

// Playing style for model instruments (models.js ModelSynth perf).
function soundTrackPerf(t) {
  const p = {};
  let art = t.articulation ?? t.style ?? t.technique;
  if (art === undefined && (t.legato === true || t.portamento === true)) art = t.portamento === true ? 'portamento' : 'legato';
  if (art !== undefined && art !== null) p.articulation = String(art).trim().toLowerCase().replace(/[\s-]+/g, '_');
  const glide = typeof t.glide === 'number' || typeof t.glide === 'string' ? t.glide : (typeof t.portamento === 'number' || typeof t.portamento === 'string' ? t.portamento : undefined);
  if (glide !== undefined) p.glide = parseSecondsValue(glide, 0.08, 0, 2);
  if (t.vibrato !== undefined) {
    if (t.vibrato && typeof t.vibrato === 'object') {
      const v = normalizeObjectKeys(t.vibrato, null, [], '');
      p.vibrato = parseUnitValue(v.depth ?? v.amount, 0.4, 0, 1);
      if (v.rate !== undefined) p.vibrato_rate = parseUnitValue(parseFloat(v.rate), 5.5, 0.1, 15);
    } else p.vibrato = t.vibrato === true ? 0.4 : parseUnitValue(t.vibrato, 0, 0, 1);
  }
  if (t.vibrato_rate !== undefined) p.vibrato_rate = parseUnitValue(parseFloat(t.vibrato_rate), 5.5, 0.1, 15);
  if (t.velocity_timbre !== undefined) p.velocity_timbre = !(t.velocity_timbre === false || t.velocity_timbre === 'false' || t.velocity_timbre === 0);
  if (t.tuning !== undefined) p.tuning = String(t.tuning).trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (t.tuning_root !== undefined) {
    const n = typeof t.tuning_root === 'number' ? t.tuning_root : noteToMidi(`${String(t.tuning_root).trim()}4`) ?? Number(t.tuning_root);
    if (Number.isFinite(n)) p.tuning_root = ((Math.round(n) % 12) + 12) % 12;
  }
  if (t.tune !== undefined) p.tune = parseUnitValue(t.tune, 0, -1200, 1200);
  return p;
}

// --- Forgiving key & unit parsers ---

function toSnakeKey(k) {
  return String(k)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toLowerCase();
}

function normalizeObjectKeys(obj, knownKeys, warnings, ctx) {
  const out = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    const sk = toSnakeKey(k);
    if (knownKeys && !knownKeys.has(sk)) {
      warnings.push(`${ctx}: ignored unknown key "${k}"`);
    }
    out[sk] = v;
  }
  return out;
}

function parseSeedValue(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return (Math.floor(val) >>> 0) || 1;
  if (typeof val === 'string' && val.trim()) {
    const n = Number(val);
    if (Number.isFinite(n)) return (Math.floor(n) >>> 0) || 1;
    // FNV-1a hash for deterministic string seeds.
    let h = 2166136261;
    for (let i = 0; i < val.length; i++) {
      h ^= val.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) || 1;
  }
  return 1;
}

function parseHzValue(val, fallback) {
  if (typeof val === 'number') return Number.isFinite(val) ? clamp(val, 10, 22000) : fallback;
  if (typeof val === 'string') {
    const s = val.trim();
    if (!s) return fallback;
    const m = /^(-?\d+(?:\.\d+)?)\s*(khz|hz|k)$/i.exec(s);
    if (m) {
      const unit = m[2].toLowerCase();
      const hz = parseFloat(m[1]) * (unit === 'khz' || unit === 'k' ? 1000 : 1);
      return Number.isFinite(hz) ? clamp(hz, 10, 22000) : fallback;
    }
    const nhz = noteToHz(s);
    if (nhz !== null) return clamp(nhz, 10, 22000);
    const n = Number(s);
    if (Number.isFinite(n)) return clamp(n, 10, 22000);
  }
  return fallback;
}

function parseSecondsValue(val, fallback, min = 0, max = 600) {
  if (typeof val === 'number') return Number.isFinite(val) ? clamp(val, min, max) : fallback;
  if (typeof val === 'string') {
    const s = val.trim();
    if (!s) return fallback;
    const m = /^(-?\d+(?:\.\d+)?)\s*(ms|msec|s|sec|secs|seconds?)?$/i.exec(s);
    if (m) {
      let n = parseFloat(m[1]);
      const u = (m[2] || '').toLowerCase();
      if (u === 'ms' || u === 'msec') n *= 0.001;
      return Number.isFinite(n) ? clamp(n, min, max) : fallback;
    }
  }
  return fallback;
}

function parseMsValue(val, fallback, min = 0, max = 5000) {
  if (typeof val === 'number') return Number.isFinite(val) ? clamp(val, min, max) : fallback;
  if (typeof val === 'string') {
    const s = val.trim();
    const m = /^(-?\d+(?:\.\d+)?)\s*(ms|msec|s|sec|secs)?$/i.exec(s);
    if (m) {
      let n = parseFloat(m[1]);
      const u = (m[2] || '').toLowerCase();
      if (u === 's' || u === 'sec' || u === 'secs') n *= 1000;
      return Number.isFinite(n) ? clamp(n, min, max) : fallback;
    }
  }
  return fallback;
}

function parseDbValue(val, fallback, min = -96, max = 36) {
  if (typeof val === 'number') return Number.isFinite(val) ? clamp(val, min, max) : fallback;
  if (typeof val === 'string') {
    const s = val.trim();
    const m = /^([+-]?\d+(?:\.\d+)?)\s*(db)?$/i.exec(s);
    if (m) return clamp(parseFloat(m[1]), min, max);
    const pm = /^(\d+(?:\.\d+)?)\s*%$/.exec(s);
    if (pm) return clamp(linearToDb(parseFloat(pm[1]) / 100), min, max);
  }
  return fallback;
}

function parseUnitValue(val, fallback, min = 0, max = 1) {
  if (typeof val === 'number') return Number.isFinite(val) ? clamp(val, min, max) : fallback;
  if (typeof val === 'string') {
    const s = val.trim();
    const pm = /^([+-]?\d+(?:\.\d+)?)\s*%$/.exec(s);
    if (pm) return clamp(parseFloat(pm[1]) / 100, min, max);
    const n = Number(s);
    if (Number.isFinite(n)) return clamp(n, min, max);
  }
  return fallback;
}

function parseGainLinear(val, fallback = 1) {
  if (val === undefined || val === null) return fallback;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return fallback;
    return val < 0 ? dbToLinear(val) : clamp(val, 0, 4);
  }
  if (typeof val === 'string') {
    const s = val.trim();
    const dbm = /^([+-]?\d+(?:\.\d+)?)\s*db$/i.exec(s);
    if (dbm) return dbToLinear(parseFloat(dbm[1]));
    const pm = /^(\d+(?:\.\d+)?)\s*%$/.exec(s);
    if (pm) return clamp(parseFloat(pm[1]) / 100, 0, 4);
    const n = Number(s);
    if (Number.isFinite(n)) return n < 0 ? dbToLinear(n) : clamp(n, 0, 4);
  }
  return fallback;
}

function parseEnvelope(rawEnv, duration) {
  const dur = Math.max(0.01, duration || 0.25);
  if (typeof rawEnv === 'string') {
    const shape = rawEnv.trim().toLowerCase();
    if (shape === 'perc' || shape === 'percussive') {
      return { delay: 0, attack: 0.002, hold: 0, decay: dur, sustain: 0, release: Math.min(0.05, dur * 0.3) };
    }
    if (shape === 'pluck') {
      return { delay: 0, attack: 0.001, hold: 0, decay: dur * 0.85, sustain: 0.08, release: Math.min(0.12, dur * 0.3) };
    }
    if (shape === 'pad') {
      return { delay: 0, attack: Math.min(0.35, dur * 0.35), hold: 0, decay: dur * 0.2, sustain: 0.8, release: Math.min(0.5, dur * 0.4) };
    }
    if (shape === 'swell') {
      return { delay: 0, attack: dur * 0.75, hold: 0, decay: dur * 0.25, sustain: 0.1, release: Math.min(0.15, dur * 0.25) };
    }
    if (shape === 'gate' || shape === 'flat') {
      return { delay: 0, attack: 0.004, hold: 0, decay: 0, sustain: 1, release: 0.008 };
    }
  }
  if (rawEnv && typeof rawEnv === 'object') {
    const e = {};
    for (const [k, v] of Object.entries(rawEnv)) e[toSnakeKey(k)] = v;
    return {
      delay: parseSecondsValue(e.delay ?? e.delay_s, 0, 0, 30),
      attack: parseSecondsValue(e.attack ?? e.attack_s, 0.005, 0, 30),
      hold: parseSecondsValue(e.hold ?? e.hold_s, 0, 0, 30),
      decay: parseSecondsValue(e.decay ?? e.decay_s, 0.15, 0, 60),
      sustain: parseUnitValue(e.sustain, 0.7, 0, 1),
      release: parseSecondsValue(e.release ?? e.release_s, 0.06, 0, 30),
    };
  }
  return { delay: 0, attack: 0.005, hold: 0, decay: 0.1, sustain: 0.8, release: 0.04 };
}

function parseFilterSpec(raw, warnings, ctx) {
  if (!raw || typeof raw !== 'object') return null;
  const known = new Set(['type', 'mode', 'cutoff', 'freq', 'frequency', 'cutoff_end', 'freq_end', 'q', 'resonance', 'res', 'sweep_time', 'sweep', 'mix']);
  const f = normalizeObjectKeys(raw, known, warnings, ctx);
  const rawType = String(f.type ?? f.mode ?? 'lowpass').toLowerCase().replace(/[\s-]+/g, '_');
  const type = Object.hasOwn(FILTER_ALIASES, rawType) ? FILTER_ALIASES[rawType] : 'lowpass';
  const cutoff = parseHzValue(f.cutoff ?? f.freq ?? f.frequency, 4000);
  const cutoffEnd = (f.cutoff_end !== undefined || f.freq_end !== undefined)
    ? parseHzValue(f.cutoff_end ?? f.freq_end, cutoff)
    : null;
  let resonance = 0.1;
  if (f.resonance !== undefined || f.res !== undefined) {
    resonance = parseUnitValue(f.resonance ?? f.res, 0.1, 0, 0.98);
  } else if (f.q !== undefined) {
    resonance = qToResonance(parseUnitValue(f.q, 0.707, 0.5, 25));
  }
  return {
    type,
    cutoff,
    cutoff_end: cutoffEnd,
    resonance,
    sweep: String(f.sweep || 'exp').toLowerCase() === 'lin' ? 'lin' : 'exp',
    sweep_time: f.sweep_time !== undefined ? parseSecondsValue(f.sweep_time, 0.25, 0.001, 60) : null,
    mix: parseUnitValue(f.mix, 1, 0, 1),
  };
}

function parseEffectSpec(raw, tempo, warnings, ctx) {
  if (!raw || typeof raw !== 'object') return null;
  const e = {};
  for (const [k, v] of Object.entries(raw)) e[toSnakeKey(k)] = v;
  const rawType = String(e.type || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  let type = Object.hasOwn(EFFECT_ALIASES, rawType) ? EFFECT_ALIASES[rawType] : undefined;
  // A space named as the type ({type: "cathedral"}), or a reverb given a kind of room: the convolution space.
  const named = e.kind ?? e.space ?? e.ir ?? e.room_type ?? e.preset;
  if (!type && soundSpaceKind(rawType)) type = 'space';
  else if (type === 'reverb' && soundSpaceKind(named)) type = 'space';
  if (!type) {
    warnings.push(`${ctx}: unknown effect type "${e.type}" skipped`);
    return null;
  }

  if (type === 'space') {
    const defKind = Object.hasOwn(SOUND_SPACE_DEFAULTS, rawType) ? SOUND_SPACE_DEFAULTS[rawType] : 'room';
    const out = { type, kind: soundSpaceKind(named) || soundSpaceKind(rawType) || defKind };
    if (named !== undefined && !soundSpaceKind(named)) warnings.push(`${ctx}: unknown space "${named}", using "${out.kind}"`);
    if (e.mix !== undefined) out.mix = parseUnitValue(e.mix, 0.3, 0, 1);
    if (e.size !== undefined || e.room_size !== undefined) out.size = parseUnitValue(e.size ?? e.room_size, 0.5, 0, 1);
    if (e.decay !== undefined) out.decay = parseSecondsValue(e.decay, 2, 0.05, 12);
    if (e.damping !== undefined) out.damping = parseUnitValue(e.damping, 0.5, 0, 1);
    if (e.predelay !== undefined || e.pre_delay !== undefined || e.pre_delay_ms !== undefined) out.predelay = parseMsValue(e.predelay ?? e.pre_delay ?? e.pre_delay_ms, 0, 0, 500);
    if (e.brightness !== undefined) out.brightness = parseUnitValue(e.brightness, 0.5, 0, 1);
    if (e.width !== undefined) out.width = parseUnitValue(e.width, 1, 0, 1);
    if (e.seed !== undefined) out.seed = parseSeedValue(e.seed);
    return out;
  }
  if (type === 'rotary') {
    const sp = String(e.speed ?? e.mode ?? 'slow').trim().toLowerCase();
    const rotarySpeeds = { slow: 'slow', chorale: 'slow', fast: 'fast', tremolo: 'fast', brake: 'brake', stop: 'brake', off: 'brake' };
    const speed = Object.hasOwn(rotarySpeeds, sp) ? rotarySpeeds[sp] : 'slow';
    const out = { type, speed, width: parseUnitValue(e.width, 0.8, 0, 1), drive: parseUnitValue(e.drive, 0.2, 0, 1), mix: parseUnitValue(e.mix, 1, 0, 1) };
    if (e.speed_change_at !== undefined || e.switch_at !== undefined) out.speed_change_at = parseSecondsValue(e.speed_change_at ?? e.switch_at, 0, 0, 600);
    return out;
  }
  if (type === 'pitch_shift' || type === 'formant_shift') {
    const isF = type === 'formant_shift';
    const amount = isF ? (e.semitones ?? e.formant_shift ?? e.shift ?? e.amount ?? e.pitch) : (e.semitones ?? e.shift ?? e.amount ?? e.pitch ?? e.transpose);
    const out = {
      type,
      semitones: parseUnitValue(amount, 0, isF ? -12 : -24, isF ? 12 : 24),
      cents: parseUnitValue(e.cents, 0, -100, 100),
      mix: parseUnitValue(e.mix, 1, 0, 1),
      quality: String(e.quality || 'good').toLowerCase() === 'fast' ? 'fast' : 'good',
    };
    if (isF) out.formant_shift = out.semitones;
    else {
      if (e.preserve_formants !== undefined) out.preserve_formants = !(e.preserve_formants === false || e.preserve_formants === 'false' || e.preserve_formants === 0);
      if (e.formant_shift !== undefined) out.formant_shift = parseUnitValue(e.formant_shift, 0, -12, 12);
    }
    return out;
  }

  if (type === 'reverb') {
    return {
      type,
      room_size: parseUnitValue(e.room_size ?? e.size, 0.65, 0, 1),
      decay: parseUnitValue(e.decay, 0.65, 0, 1),
      damping: parseUnitValue(e.damping, 0.4, 0, 1),
      pre_delay_ms: parseMsValue(e.pre_delay_ms ?? e.pre_delay, 12, 0, 250),
      width: parseUnitValue(e.width, 1, 0, 1),
      mix: parseUnitValue(e.mix, 0.28, 0, 1),
    };
  }
  if (type === 'delay') {
    let delayMs = parseMsValue(e.delay_ms ?? e.time_ms ?? e.time ?? e.delay, 375, 1, 2000);
    if (e.beats !== undefined) {
      delayMs = clamp((60000 / tempo) * parseUnitValue(e.beats, 0.5, 0.0625, 8), 1, 2000);
    } else if (e.steps_16th !== undefined || e.sync_steps_16th !== undefined) {
      const steps = parseUnitValue(e.steps_16th ?? e.sync_steps_16th, 3, 0.25, 32);
      delayMs = clamp(((60000 / tempo) / 4) * steps, 1, 2000);
    }
    return {
      type,
      delay_ms: delayMs,
      stereo_offset_ms: parseMsValue(e.stereo_offset_ms ?? e.offset_ms, 0, -100, 100),
      feedback: parseUnitValue(e.feedback, 0.42, 0, 0.92),
      ping_pong: Boolean(e.ping_pong),
      feedback_lp_hz: parseHzValue(e.feedback_lp_hz ?? e.lp_cutoff_hz ?? e.damping_hz, 6500),
      saturation: parseUnitValue(e.saturation, 0.15, 0, 1),
      mix: parseUnitValue(e.mix, 0.35, 0, 1),
    };
  }
  if (type === 'compressor' || type === 'limiter') {
    const isLim = type === 'limiter';
    return {
      type,
      threshold_db: parseDbValue(e.threshold_db ?? e.threshold, isLim ? -3 : -12, -60, 0),
      ratio: parseUnitValue(e.ratio, isLim ? 20 : 4, 1, 100),
      knee_db: parseDbValue(e.knee_db ?? e.knee, isLim ? 0 : 3, 0, 24),
      attack_ms: parseMsValue(e.attack_ms ?? e.attack, isLim ? 0.5 : 5, 0.05, 500),
      release_ms: parseMsValue(e.release_ms ?? e.release, isLim ? 50 : 80, 1, 3000),
      makeup_db: parseDbValue(e.makeup_db ?? e.makeup, 0, -24, 36),
      ceiling_db: parseDbValue(e.ceiling_db ?? e.ceiling, -0.3, -36, 0),
      limiter_enabled: e.limiter_enabled !== undefined ? Boolean(e.limiter_enabled) : isLim,
      soft_clip: typeof e.soft_clip === 'boolean' ? (e.soft_clip ? 0.5 : 0) : parseUnitValue(e.soft_clip, 0, 0, 1),
      mix: parseUnitValue(e.mix, 1, 0, 1),
    };
  }
  if (type === 'saturator') {
    return {
      type,
      drive: parseUnitValue(e.drive, 2.0, 0.1, 20),
      tone: parseUnitValue(e.tone, 0, -1, 1),
      mode: String(e.mode || 'tanh').toLowerCase(),
      output_gain_db: parseDbValue(e.output_gain_db ?? e.gain, 0, -24, 24),
      mix: parseUnitValue(e.mix, 1, 0, 1),
    };
  }
  if (type === 'eq') {
    const out = { type, mix: parseUnitValue(e.mix, 1, 0, 1) };
    if (Array.isArray(e.bands)) {
      out.bands = e.bands.slice(0, 12).map((b) => {
        const nb = {};
        for (const [bk, bv] of Object.entries(b || {})) nb[toSnakeKey(bk)] = bv;
        return {
          enabled: nb.enabled !== false,
          kind: String(nb.kind || nb.type || 'bell'),
          freq: parseHzValue(nb.freq ?? nb.freq_hz, 1000),
          q: parseUnitValue(nb.q, 1, 0.1, 24),
          gain: parseDbValue(nb.gain ?? nb.gain_db, 0, -36, 36),
        };
      });
    } else {
      if (e.low !== undefined) out.low = parseDbValue(e.low, 0, -24, 24);
      if (e.mid !== undefined) out.mid = parseDbValue(e.mid, 0, -24, 24);
      if (e.high !== undefined) out.high = parseDbValue(e.high, 0, -24, 24);
      if (e.low_freq !== undefined) out.low_freq = parseHzValue(e.low_freq, 120);
      if (e.mid_freq !== undefined) out.mid_freq = parseHzValue(e.mid_freq, 1000);
      if (e.high_freq !== undefined) out.high_freq = parseHzValue(e.high_freq, 6000);
      if (e.freq !== undefined) {
        out.freq = parseHzValue(e.freq, 1000);
        out.gain = parseDbValue(e.gain ?? e.gain_db, 0, -24, 24);
        out.q = parseUnitValue(e.q, 1, 0.1, 24);
        out.kind = String(e.kind || 'bell');
      }
    }
    return out;
  }
  if (type === 'filter') {
    const modeHint = Object.hasOwn(FILTER_ALIASES, rawType) ? FILTER_ALIASES[rawType] : undefined;
    const filterInput = { ...e, type: modeHint || e.mode || e.filter_type || 'lowpass' };
    delete filterInput.filter_type;
    const parsed = parseFilterSpec(filterInput, warnings, ctx);
    return { ...parsed, mode: parsed.type, type: 'filter' };
  }
  if (type === 'bitcrush') {
    return {
      type,
      bits: parseUnitValue(e.bits, 8, 1, 16),
      downsample: parseUnitValue(e.downsample ?? e.rate_divide, 1, 1, 32),
      drive_db: parseDbValue(e.drive_db ?? e.drive, 0, -24, 24),
      mix: parseUnitValue(e.mix, 1, 0, 1),
    };
  }
  if (type === 'chorus' || type === 'flanger') {
    const isFlange = type === 'flanger';
    return {
      type,
      rate: parseHzValue(e.rate ?? e.rate_hz, isFlange ? 0.5 : 1.2),
      depth_ms: parseMsValue(e.depth_ms ?? e.depth, isFlange ? 2.5 : 3.5, 0.1, 15),
      delay_ms: parseMsValue(e.delay_ms ?? e.delay, isFlange ? 2.0 : 12, 0.2, 30),
      feedback: parseUnitValue(e.feedback, isFlange ? 0.5 : 0.15, -0.85, 0.85),
      mix: parseUnitValue(e.mix, isFlange ? 0.5 : 0.4, 0, 1),
    };
  }
  if (type === 'bass_boost') {
    return {
      type,
      freq: parseHzValue(e.freq ?? e.freq_hz, 90),
      gain: parseUnitValue(e.gain, 1.8, 0, 10),
      ratio: parseUnitValue(e.ratio, 2.0, 0.1, 10),
      mix: parseUnitValue(e.mix, 1, 0, 1),
    };
  }
  if (type === 'gain') {
    return { type, gain: parseGainLinear(e.gain ?? e.db ?? e.amount, 1) };
  }
  if (type === 'pan') {
    return { type, pan: parseUnitValue(e.pan, 0, -1, 1) };
  }
  // width / stereo enhancer
  return {
    type: 'width',
    width: parseUnitValue(e.width ?? e.amount, 1.3, 0, 2),
    haas: parseUnitValue(e.haas, 0, 0, 1),
    mix: parseUnitValue(e.mix, 1, 0, 1),
  };
}

function parseEffectsList(rawList, tempo, warnings, ctx) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  if (rawList.length > MAX_EFFECTS) {
    warnings.push(`${ctx}: effects capped at ${MAX_EFFECTS}`);
  }
  for (let i = 0; i < Math.min(rawList.length, MAX_EFFECTS); i++) {
    const fx = parseEffectSpec(rawList[i], tempo, warnings, `${ctx}.effects[${i}]`);
    if (fx) out.push(fx);
  }
  return out;
}

function parseLayerSpec(raw, tempo, warnings, ctx) {
  const known = new Set([
    'type', 'wave', 'waveform', 'pulse_width', 'pw', 'freq', 'frequency', 'note',
    'freq_end', 'note_end', 'sweep', 'sweep_time', 'detune', 'phase',
    'start', 'at', 'duration', 'len', 'length', 'envelope', 'env',
    'gain', 'volume', 'level', 'pan', 'filter', 'noise', 'color',
    'fm', 'ratio', 'carrier_ratio', 'index', 'index_end', 'feedback',
    'drum', 'kind', 'tune', 'decay', 'tone', 'snap', 'velocity',
    'damping', 'brightness', 'vibrato', 'tremolo', 'repeat', 'effects', 'character',
    'material', 'surface', 'shoe', 'pace', 'count', 'weight', 'wetness', 'travel', 'force', 'size', 'hardness',
    'ring', 'intensity', 'speed', 'pressure', 'seed', 'steps', 'pcm',
  ]);
  const l = normalizeObjectKeys(raw, known, warnings, ctx);

  let type = String(l.type || (l.surface || l.shoe ? 'footsteps' : l.material ? 'impact' : l.drum || l.kind ? 'drum' : l.fm ? 'fm' : l.noise ? 'noise' : 'osc')).toLowerCase().replace(/[\s-]+/g, '_');
  if (type === 'synth' || type === 'tone' || type === 'wave') type = 'osc';
  // Physical sound effects (materials.js): a type of their own, or a word for one ("drip" is a liquid of kind drip).
  const matType = Object.hasOwn(SOUND_MATERIAL_TYPES, type) ? SOUND_MATERIAL_TYPES[type] : null;
  let matKind = null;
  if (matType) { matKind = matType[1]; type = matType[0]; }
  // A spoken line: speech.js has the computer's voice say it and puts the samples here, before the render.
  const pcm = type === 'speech' && l.pcm?.left?.length ? l.pcm : null;
  if (type === 'speech' && !pcm) warnings.push(`${ctx}: speech has no voice here (only create_sound and a video's soundtrack can speak)`);
  if (!['osc', 'noise', 'fm', 'drum', 'pluck', 'impact', 'footsteps', 'liquid', 'friction', 'speech'].includes(type)) {
    warnings.push(`${ctx}: unknown layer type "${l.type}", defaulting to "osc"`);
    type = 'osc';
  }

  let wave = 'sine';
  let noiseColor = String(l.noise ?? l.color ?? 'white').toLowerCase();
  if (l.wave !== undefined || l.waveform !== undefined) {
    const rw = String(l.wave ?? l.waveform).toLowerCase().replace(/[\s-]+/g, '_');
    if (rw === 'white' || rw === 'pink' || rw === 'brown') {
      type = 'noise';
      noiseColor = rw;
    } else if (Object.hasOwn(WAVE_ALIASES, rw)) {
      wave = WAVE_ALIASES[rw];
    } else {
      warnings.push(`${ctx}: unknown wave "${l.wave ?? l.waveform}", defaulting to "sine"`);
    }
  }
  if (!['white', 'pink', 'brown'].includes(noiseColor)) noiseColor = 'white';

  const start = parseSecondsValue(l.start ?? l.at, 0, 0, MAX_DURATION_DEFAULT);
  const defaultDur = type === 'drum' ? 0.5 : type === 'pluck' ? 0.6 : 0.25;
  const duration = parseSecondsValue(l.duration ?? l.len ?? l.length, defaultDur, 0.002, MAX_DURATION_DEFAULT);

  let freq = 440;
  if (l.freq !== undefined || l.frequency !== undefined) {
    freq = parseHzValue(l.freq ?? l.frequency, 440);
  } else if (l.note !== undefined) {
    freq = noteToHz(l.note) ?? 440;
  }
  const freqEnd = (l.freq_end !== undefined || l.note_end !== undefined)
    ? (l.freq_end !== undefined ? parseHzValue(l.freq_end, freq) : (noteToHz(l.note_end) ?? freq))
    : null;

  let fm = null;
  if (type === 'fm') {
    const fmSrc = l.fm && typeof l.fm === 'object' ? normalizeObjectKeys(l.fm, null, warnings, `${ctx}.fm`) : {};
    const idx = parseUnitValue(fmSrc.index ?? fmSrc.mod_index ?? l.index, 3, 0, 24);
    const idxEndRaw = fmSrc.index_end ?? l.index_end;
    fm = {
      carrier_ratio: parseUnitValue(fmSrc.carrier_ratio ?? l.carrier_ratio, 1, 0.125, 16),
      ratio: parseUnitValue(fmSrc.ratio ?? fmSrc.mod_ratio ?? fmSrc.modulator_ratio ?? l.ratio, 2, 0.125, 16),
      index: idx,
      index_end: idxEndRaw !== undefined ? parseUnitValue(idxEndRaw, idx, 0, 24) : null,
      feedback: parseUnitValue(fmSrc.feedback ?? l.feedback, 0, 0, 1),
    };
  }

  let drum = null;
  if (type === 'drum') {
    const dSrc = l.drum && typeof l.drum === 'object' ? normalizeObjectKeys(l.drum, null, warnings, `${ctx}.drum`) : {};
    const rk = String(dSrc.kind ?? l.kind ?? 'kick').toLowerCase().replace(/[\s-]+/g, '_');
    const kind = Object.hasOwn(DRUM_ALIASES, rk) ? DRUM_ALIASES[rk] : 'kick';
    drum = {
      kind,
      tune: parseUnitValue(dSrc.tune ?? dSrc.tune_semitones ?? l.tune, 0, -24, 24),
      decay: parseUnitValue(dSrc.decay ?? l.decay, 1, 0.05, 4),
      tone: parseUnitValue(dSrc.tone ?? l.tone, 0.5, 0, 1),
      snap: parseUnitValue(dSrc.snap ?? l.snap, 0.5, 0, 1),
      velocity: parseUnitValue(dSrc.velocity ?? l.velocity, 0.9, 0, 1),
    };
  }

  let vibrato = null;
  if (l.vibrato && typeof l.vibrato === 'object') {
    const vb = normalizeObjectKeys(l.vibrato, null, warnings, `${ctx}.vibrato`);
    vibrato = {
      rate: parseHzValue(vb.rate ?? vb.freq, 5),
      depth_semitones: parseUnitValue(vb.depth_semitones ?? vb.depth, 0.3, 0, 12),
      delay: parseSecondsValue(vb.delay, 0, 0, 10),
    };
  }

  let tremolo = null;
  if (l.tremolo && typeof l.tremolo === 'object') {
    const tr = normalizeObjectKeys(l.tremolo, null, warnings, `${ctx}.tremolo`);
    tremolo = {
      rate: parseHzValue(tr.rate ?? tr.freq, 6),
      depth: parseUnitValue(tr.depth, 0.5, 0, 1),
    };
  }

  let repeat = null;
  if (l.repeat && typeof l.repeat === 'object') {
    const rp = normalizeObjectKeys(l.repeat, null, warnings, `${ctx}.repeat`);
    let count = Math.round(parseUnitValue(rp.count, 1, 1, MAX_REPEATS + 1));
    if (count > MAX_REPEATS) {
      warnings.push(`${ctx}.repeat.count clamped to ${MAX_REPEATS}`);
      count = MAX_REPEATS;
    }
    repeat = {
      count,
      every: parseSecondsValue(rp.every ?? rp.interval, 0.15, 0.01, 30),
      gain_decay: parseUnitValue(rp.gain_decay, 1, 0.1, 1.2),
      pitch_step: parseUnitValue(rp.pitch_step, 0, -24, 24),
    };
  }

  let material = null;
  if (matType) {
    material = {};
    for (const [k, v] of Object.entries(l)) if (!SOUND_LAYER_OWN_KEYS.has(k)) material[k] = v;
    if (matKind && type === 'footsteps') { if (material.pace === undefined) material.pace = matKind; } else if (matKind && material.kind === undefined) material.kind = matKind;
  }

  return {
    type,
    material,
    pcm,
    wave,
    pulse_width: parseUnitValue(l.pulse_width ?? l.pw, 0.5, 0.05, 0.95),
    freq,
    freq_end: freqEnd,
    sweep: String(l.sweep || 'exp').toLowerCase() === 'lin' ? 'lin' : 'exp',
    sweep_time: l.sweep_time !== undefined ? parseSecondsValue(l.sweep_time, duration, 0.001, 60) : duration,
    detune: parseUnitValue(l.detune, 0, -100, 100),
    phase: parseUnitValue(l.phase, 0, 0, 1),
    start,
    duration,
    envelope: parseEnvelope(l.envelope ?? l.env, duration),
    gain: parseGainLinear(l.gain ?? l.volume ?? l.level, 1),
    pan: parseUnitValue(l.pan, 0, -1, 1),
    filter: parseFilterSpec(l.filter, warnings, `${ctx}.filter`),
    noise: noiseColor,
    fm,
    drum,
    damping: parseUnitValue(l.damping, 0.35, 0.02, 0.95),
    brightness: parseUnitValue(l.brightness, 0.72, 0, 1),
    decay: parseUnitValue(l.decay, 0.996, 0.9, 0.9994),
    vibrato,
    tremolo,
    repeat,
    effects: parseEffectsList([...soundCharacterFx(l.character, warnings, ctx), ...(Array.isArray(l.effects) ? l.effects : [])], tempo, warnings, ctx),
  };
}

// --- Track note, chord & drum pattern parsers ---

function parseBeatLen(str, fallback = 1) {
  if (!str) return fallback;
  if (str.includes('/')) {
    const parts = str.split('/');
    const num = parseFloat(parts[0]);
    const den = parseFloat(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return clamp(num / den, 0.03125, 64);
  }
  const n = parseFloat(str);
  return Number.isFinite(n) ? clamp(n, 0.03125, 64) : fallback;
}

function parseNotesInput(rawNotes, warnings, ctx) {
  const out = [];
  if (typeof rawNotes === 'string') {
    const tokens = rawNotes.replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean);
    let beat = 0;
    for (const tok of tokens) {
      let body = tok;
      let vel = 0.85;
      const atIdx = body.indexOf('@');
      if (atIdx >= 0) {
        vel = parseUnitValue(body.slice(atIdx + 1), 0.85, 0.01, 1);
        body = body.slice(0, atIdx);
      }
      const sepMatch = /^([^/:]+)(?:[/:](.+))?$/.exec(body);
      if (!sepMatch) continue;
      const sym = sepMatch[1];
      const len = parseBeatLen(sepMatch[2], 1);
      if (/^(r|rest|-|_)$/i.test(sym)) {
        beat += len;
        continue;
      }
      const midi = noteToMidi(sym);
      if (midi === null) {
        warnings.push(`${ctx}: invalid note "${tok}" ignored`);
        beat += len;
        continue;
      }
      out.push({ note: midi, at: beat, len, vel, pan: 0 });
      beat += len;
    }
    return out;
  }
  if (Array.isArray(rawNotes)) {
    let cursor = 0;
    for (let i = 0; i < rawNotes.length; i++) {
      const item = rawNotes[i];
      if (typeof item === 'string') {
        const sub = parseNotesInput(item, warnings, `${ctx}[${i}]`);
        for (const n of sub) {
          out.push({ ...n, at: cursor + n.at });
        }
        if (sub.length > 0) cursor = out[out.length - 1].at + out[out.length - 1].len;
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const o = {};
      for (const [k, v] of Object.entries(item)) o[toSnakeKey(k)] = v;
      const midi = noteToMidi(o.note ?? o.pitch);
      if (midi === null) {
        warnings.push(`${ctx}[${i}]: invalid note "${o.note ?? o.pitch}" skipped`);
        continue;
      }
      const rawAt = o.at !== undefined || o.start !== undefined ? Number(o.at ?? o.start) : cursor;
      const at = Number.isFinite(rawAt) ? clamp(rawAt, 0, 100000) : cursor;
      const rawLen = Number(o.len ?? o.duration ?? o.length);
      const len = Number.isFinite(rawLen) && rawLen > 0 ? clamp(rawLen, 0.03125, 64) : 1;
      let vel = o.vel ?? o.velocity ?? 0.85;
      vel = Number(vel);
      if (!Number.isFinite(vel)) vel = 0.85;
      if (vel > 1) vel = clamp(vel / 127, 0.01, 1);
      else vel = clamp(vel, 0.01, 1);
      const pan = parseUnitValue(o.pan, 0, -1, 1);
      const nn = { note: midi, at, len, vel, pan };
      const art = o.articulation ?? o.art ?? o.style;
      if (art !== undefined && art !== null && art !== '') nn.art = String(art).trim().toLowerCase().replace(/[\s-]+/g, '_');
      const cents = Number(o.cents ?? o.bend ?? o.detune);
      if (Number.isFinite(cents) && cents !== 0) nn.cents = clamp(cents, -1200, 1200);
      out.push(nn);
      cursor = Math.max(cursor, at + len);
    }
  }
  return out;
}

function parseChordsInput(rawChords, defaultOctave, warnings, ctx) {
  const out = [];
  const defOct = clamp(Math.round(Number(defaultOctave) || 4), 1, 7);

  const pushChord = (sym, at, len, oct, vel) => {
    if (/^(r|rest|-|_)$/i.test(sym)) return;
    const parsed = parseChord(sym, oct);
    if (!parsed || parsed.notes.length === 0) {
      warnings.push(`${ctx}: unknown chord "${sym}" skipped`);
      return;
    }
    out.push({ symbol: sym, notes: parsed.notes, at, len, vel });
  };

  if (typeof rawChords === 'string') {
    const tokens = rawChords.replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean);
    let beat = 0;
    for (const tok of tokens) {
      // Split off trailing /<number> length while keeping slash-chord bass like "C/G".
      const m = /^(.+?)(?:\/(\d+(?:\.\d+)?))$/.exec(tok);
      const sym = m ? m[1] : tok;
      const len = m ? clamp(parseFloat(m[2]), 0.0625, 64) : 4;
      pushChord(sym, beat, len, defOct, 0.72);
      beat += len;
    }
    return out;
  }

  if (Array.isArray(rawChords)) {
    let cursor = 0;
    for (let i = 0; i < rawChords.length; i++) {
      const item = rawChords[i];
      if (!item || typeof item !== 'object') continue;
      const o = {};
      for (const [k, v] of Object.entries(item)) o[toSnakeKey(k)] = v;
      const sym = String(o.chord ?? o.name ?? o.symbol ?? '').trim();
      const rawAt = o.at !== undefined || o.start !== undefined ? Number(o.at ?? o.start) : cursor;
      const at = Number.isFinite(rawAt) ? clamp(rawAt, 0, 100000) : cursor;
      const rawLen = Number(o.len ?? o.duration ?? o.length);
      const len = Number.isFinite(rawLen) && rawLen > 0 ? clamp(rawLen, 0.0625, 64) : 4;
      const oct = clamp(Math.round(Number(o.octave ?? defOct)), 1, 7);
      let vel = Number(o.vel ?? o.velocity ?? 0.72);
      if (!Number.isFinite(vel)) vel = 0.72;
      if (vel > 1) vel = clamp(vel / 127, 0.01, 1);
      else vel = clamp(vel, 0.01, 1);
      pushChord(sym, at, len, oct, vel);
      cursor = Math.max(cursor, at + len);
    }
  }
  return out;
}

function parseDrumsTrack(rawDrums, warnings, ctx) {
  if (!rawDrums || typeof rawDrums !== 'object') return null;
  const d = {};
  for (const [k, v] of Object.entries(rawDrums)) d[toSnakeKey(k)] = v;

  const stepsPerBeat = clamp(Math.round(Number(d.steps_per_beat) || 4), 1, 16);
  const swing = parseUnitValue(d.swing, 0, 0, 0.75);
  const bars = d.bars !== undefined ? clamp(Math.round(Number(d.bars) || 1), 1, 256) : null;
  const patterns = {};
  let maxSteps = 0;

  for (const [k, v] of Object.entries(d)) {
    if (k === 'steps_per_beat' || k === 'bars' || k === 'swing' || k === 'kit' || k === 'gain' || k === 'pan') continue;
    const kind = Object.hasOwn(DRUM_ALIASES, k) ? DRUM_ALIASES[k] : undefined;
    if (!kind) {
      warnings.push(`${ctx}.drums: unknown drum lane "${k}" ignored`);
      continue;
    }
    if (typeof v === 'string') {
      const cleaned = v.replace(/[\s|]/g, '');
      const hits = [];
      for (let i = 0; i < cleaned.length; i++) {
        const ch = cleaned[i];
        if (ch === 'X' || ch === '!') hits.push(1.0);
        else if (ch === 'x' || ch === 'o') hits.push(0.85);
        else if (ch === 'g') hits.push(0.45);
        else if (ch >= '1' && ch <= '9') hits.push(parseInt(ch, 10) / 9);
        else hits.push(0);
      }
      patterns[kind] = hits;
      if (hits.length > maxSteps) maxSteps = hits.length;
    } else if (Array.isArray(v)) {
      const hits = v.map((x) => {
        if (x === true) return 0.85;
        if (typeof x === 'number' && x > 0) return x > 1 ? clamp(x / 127, 0.01, 1) : clamp(x, 0.01, 1);
        return 0;
      });
      patterns[kind] = hits;
      if (hits.length > maxSteps) maxSteps = hits.length;
    }
  }

  const totalSteps = bars !== null ? bars * 4 * stepsPerBeat : maxSteps;
  const events = [];
  for (const [kind, hits] of Object.entries(patterns)) {
    if (hits.length === 0) continue;
    for (let step = 0; step < totalSteps; step++) {
      const vel = hits[step % hits.length];
      if (vel > 0) {
        let beat = step / stepsPerBeat;
        if (swing > 0 && step % 2 === 1) {
          beat += (swing * 0.5) / stepsPerBeat;
        }
        events.push({ kind, beat, vel });
      }
    }
  }
  events.sort((a, b) => a.beat - b.beat);
  return {
    steps_per_beat: stepsPerBeat,
    swing,
    total_beats: totalSteps / stepsPerBeat,
    events,
    kit: d.kit && typeof d.kit === 'object' ? d.kit : null,
  };
}

// An instrument by name: the original 17 by their own keys first, then the modelled ones (and their aliases), then
// the original aliases ("rhodes" is now the modelled Rhodes, not the plain electric piano).
function resolveAnyInstrument(name) {
  const key = String(name || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!key) return null;
  if (Object.prototype.hasOwnProperty.call(INSTRUMENTS, key)) return { ...INSTRUMENTS[key] };
  const model = resolveModelInstrument(key);
  if (model) return model;
  const old = resolveInstrumentPreset(key);
  return old ? { ...old } : null;
}

function resolveTrackInstrument(rawInst, warnings, ctx) {
  if (typeof rawInst === 'string') {
    const preset = resolveAnyInstrument(rawInst);
    if (!preset) {
      warnings.push(`${ctx}: unknown instrument "${rawInst}", defaulting to "lead"`);
      return { ...INSTRUMENTS.lead };
    }
    return { ...preset };
  }
  if (rawInst && typeof rawInst === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(rawInst)) o[toSnakeKey(k)] = v;
    // An instrument named inside the object ({preset: "violin", brightness: 0.4}): its settings, changed by the rest.
    const byName = [o.preset, o.instrument, o.name, String(o.engine || '').toLowerCase() === 'model' ? o.model : null]
      .find((x) => typeof x === 'string' && x.trim() && resolveAnyInstrument(x));
    if (byName) {
      const base = resolveAnyInstrument(byName);
      return { ...base, ...o, engine: base.engine, ...(base.model ? { model: base.model } : {}) };
    }
    if (o.preset && typeof o.preset === 'string') {
      warnings.push(`${ctx}: unknown instrument "${o.preset}", defaulting to "lead"`);
      return { ...INSTRUMENTS.lead, ...o };
    }
    if (String(o.engine || '').toLowerCase() === 'model') return { ...o, engine: 'model' };
    const eng = String(o.engine || (o.mod_index !== undefined || o.mod_ratio !== undefined ? 'fm' : o.damping !== undefined ? 'pluck' : '3xosc')).toLowerCase();
    if (eng === 'fm') {
      return {
        engine: 'fm',
        carrierRatio: parseUnitValue(o.carrier_ratio, 1, 0.125, 16),
        modulatorRatio: parseUnitValue(o.modulator_ratio ?? o.mod_ratio ?? o.ratio, 2, 0.125, 16),
        modIndex: parseUnitValue(o.mod_index ?? o.index, 2.5, 0, 24),
        feedback: parseUnitValue(o.feedback, 0.12, 0, 1),
        modEnvelope: parseEnvelope(o.mod_envelope ?? { attack: 0.002, decay: o.mod_decay ?? 0.3, sustain: 0.15, release: 0.15 }, 0.4),
        ampEnvelope: parseEnvelope(o.amp_envelope ?? o.envelope ?? o.dahdsr, 0.5),
        filterMode: (() => { const fk = String(o.filter_mode || 'lowpass').toLowerCase(); return Object.hasOwn(FILTER_ALIASES, fk) ? FILTER_ALIASES[fk] : 'lowpass'; })(),
        filterCutoff: parseHzValue(o.filter_cutoff ?? o.cutoff_hz ?? o.cutoff, 12000),
        filterResonance: parseUnitValue(o.filter_resonance ?? o.resonance, 0.1, 0, 0.98),
        gain: parseUnitValue(o.gain, 0.4, 0, 2),
      };
    }
    if (eng === 'pluck') {
      return {
        engine: 'pluck',
        damping: parseUnitValue(o.damping, 0.35, 0.02, 0.95),
        brightness: parseUnitValue(o.brightness, 0.72, 0, 1),
        decay: parseUnitValue(o.decay, 0.996, 0.9, 0.9994),
        release: parseSecondsValue(o.release, 0.15, 0.01, 2),
        gain: parseUnitValue(o.gain, 0.55, 0, 2),
      };
    }
    // 3xOsc (also supports simple { wave, cutoff, envelope } shorthand)
    const wfKey = String(o.wave ?? o.waveform ?? 'saw').toLowerCase();
    const wf = Object.hasOwn(WAVE_ALIASES, wfKey) ? WAVE_ALIASES[wfKey] : 'saw';
    const baseOscs = Array.isArray(o.oscs) && o.oscs.length >= 1
      ? [0, 1, 2].map((i) => {
          const s = o.oscs[i] || {};
          const swKey = String(s.waveform ?? s.wave ?? wf).toLowerCase();
          return {
            waveform: Object.hasOwn(WAVE_ALIASES, swKey) ? WAVE_ALIASES[swKey] : wf,
            coarse: clamp(Number(s.coarse ?? s.coarse_semitones) || 0, -24, 24),
            fine: clamp(Number(s.fine ?? s.fine_cents) || 0, -100, 100),
            phase: parseUnitValue(s.phase, 0, 0, 1),
            stereoDetune: clamp(Number(s.stereo_detune ?? s.stereoDetune) || 0, -50, 50),
            pulseWidth: parseUnitValue(s.pulse_width ?? s.pulseWidth, 0.5, 0.05, 0.95),
          };
        })
      : [
          { waveform: wf, coarse: 0, fine: 0, phase: 0, stereoDetune: 4, pulseWidth: parseUnitValue(o.pulse_width, 0.5, 0.05, 0.95) },
          { waveform: wf, coarse: 0, fine: 6, phase: 0.25, stereoDetune: 6, pulseWidth: 0.5 },
          { waveform: 'sine', coarse: -12, fine: 0, phase: 0, stereoDetune: 0, pulseWidth: 0.5 },
        ];
    const fmKey = String(o.filter_mode ?? o.filter?.type ?? 'lowpass').toLowerCase();
    return {
      engine: '3xosc',
      oscs: baseOscs,
      osc2Mix: parseUnitValue(o.osc2_mix, Array.isArray(o.oscs) ? 0.5 : 0.35, 0, 1),
      osc3Mix: parseUnitValue(o.osc3_mix, Array.isArray(o.oscs) ? 0.3 : 0, 0, 1),
      amOsc3: Boolean(o.am_osc3),
      filterMode: Object.hasOwn(FILTER_ALIASES, fmKey) ? FILTER_ALIASES[fmKey] : 'lowpass',
      filterCutoff: parseHzValue(o.filter_cutoff ?? o.cutoff_hz ?? o.cutoff ?? o.filter?.cutoff, 6500),
      filterResonance: parseUnitValue(o.filter_resonance ?? o.resonance ?? o.filter?.resonance, 0.15, 0, 0.98),
      envelope: parseEnvelope(o.envelope ?? o.dahdsr, 0.4),
      gain: parseUnitValue(o.gain, 0.38, 0, 2),
    };
  }
  return { ...INSTRUMENTS.lead };
}

function parseTrackSpec(raw, tempo, warnings, ctx, noteBudget) {
  const known = new Set(['instrument', 'synth', 'notes', 'chords', 'arp', 'drums', 'gain', 'volume', 'pan', 'effects', 'octave', 'swing',
    'articulation', 'style', 'technique', 'legato', 'portamento', 'glide', 'vibrato', 'vibrato_rate', 'velocity_timbre', 'tuning', 'tuning_root', 'tune', 'character']);
  const t = normalizeObjectKeys(raw, known, warnings, ctx);

  const drums = t.drums ? parseDrumsTrack(t.drums, warnings, ctx) : null;
  const instrument = t.instrument !== undefined || t.synth !== undefined || t.notes !== undefined || t.chords !== undefined
    ? resolveTrackInstrument(t.instrument ?? t.synth ?? 'lead', warnings, ctx)
    : null;

  let notes = t.notes !== undefined ? parseNotesInput(t.notes, warnings, `${ctx}.notes`) : [];
  const chords = t.chords !== undefined ? parseChordsInput(t.chords, t.octave ?? 4, warnings, `${ctx}.chords`) : [];

  if (t.arp && typeof t.arp === 'object') {
    const arp = normalizeObjectKeys(t.arp, null, warnings, `${ctx}.arp`);
    const rate = clamp(Number(arp.rate ?? arp.step ?? 0.5) || 0.5, 0.0625, 4);
    const octaves = clamp(Math.round(Number(arp.octaves) || 1), 1, 4);
    const mode = String(arp.mode || 'up');
    const gate = parseUnitValue(arp.gate, 0.85, 0.1, 1);

    if (chords.length > 0) {
      for (const ch of chords) {
        const seedNotes = ch.notes.map((midi) => ({ note: midi, at: ch.at, len: ch.len, vel: ch.vel, pan: 0 }));
        const arped = arpeggiateNotes(seedNotes, rate, octaves, mode);
        for (const an of arped) notes.push({ ...an, len: an.len * gate });
      }
    } else if (notes.length > 0) {
      notes = arpeggiateNotes(notes, rate, octaves, mode).map((an) => ({ ...an, len: an.len * gate }));
    }
  } else if (chords.length > 0) {
    for (const ch of chords) {
      for (const midi of ch.notes) {
        notes.push({ note: midi, at: ch.at, len: ch.len, vel: ch.vel, pan: 0 });
      }
    }
  }

  if (notes.length > noteBudget.remaining) {
    warnings.push(`${ctx}: note count capped at ${MAX_NOTES} total notes`);
    notes = notes.slice(0, noteBudget.remaining);
  }
  noteBudget.remaining -= notes.length;

  return {
    instrument,
    perf: soundTrackPerf(t),
    notes,
    drums,
    gain: parseGainLinear(t.gain ?? t.volume, 1),
    pan: parseUnitValue(t.pan, 0, -1, 1),
    effects: parseEffectsList([...soundCharacterFx(t.character, warnings, ctx), ...(Array.isArray(t.effects) ? t.effects : [])], tempo, warnings, ctx),
  };
}

// --- Public Spec Validation & Normalization ---

export function checkSoundSpec(rawSpec, opts = {}) {
  const warnings = [];
  const maxDuration = clamp(Number(opts.maxDuration) || MAX_DURATION_DEFAULT, 0.1, MAX_DURATION_DEFAULT);
  const inputObj = typeof rawSpec === 'string'
    ? { preset: rawSpec }
    : (rawSpec && typeof rawSpec === 'object' && !Array.isArray(rawSpec) ? rawSpec : {});

  if (rawSpec !== undefined && typeof rawSpec !== 'string' && (!rawSpec || typeof rawSpec !== 'object' || Array.isArray(rawSpec))) {
    warnings.push('spec must be an object or preset name string');
  }

  const topKnown = new Set([
    'sample_rate', 'seed', 'duration', 'gain', 'normalize', 'fade_in', 'fade_out', 'tempo',
    'preset', 'variation', 'pitch', 'speed', 'intensity', 'size', 'freq', 'count',
    'layers', 'tracks', 'sequence', 'effects', 'character', 'characters',
  ]);
  const s = normalizeObjectKeys(inputObj, topKnown, warnings, 'spec');

  let sampleRate = Number(opts.sampleRate ?? s.sample_rate ?? 48000);
  if (!Number.isFinite(sampleRate)) sampleRate = 48000;
  if (!ALLOWED_SAMPLE_RATES.includes(sampleRate)) {
    // Snap to closest supported rate so small models never crash on typos like 44000.
    let best = 48000;
    let bestDist = Infinity;
    for (const r of ALLOWED_SAMPLE_RATES) {
      const d = Math.abs(r - sampleRate);
      if (d < bestDist) { bestDist = d; best = r; }
    }
    warnings.push(`sample_rate ${sampleRate} not in [22050, 44100, 48000]; snapped to ${best}`);
    sampleRate = best;
  }

  const seed = parseSeedValue(opts.seed ?? s.seed ?? 1);
  const tempo = parseUnitValue(s.tempo, 120, 20, 400);

  let duration = null;
  if (s.duration !== undefined && s.duration !== null) {
    const rawDur = parseSecondsValue(s.duration, 1, 0.01, 1e9);
    if (rawDur > maxDuration) {
      warnings.push(`duration ${rawDur}s clamped to max ${maxDuration}s`);
      duration = maxDuration;
    } else {
      duration = rawDur;
    }
  }

  const gainDb = parseDbValue(s.gain, 0, -96, 36);
  const normalize = s.normalize !== false;
  const fadeIn = parseSecondsValue(s.fade_in, 0, 0, 30);
  const fadeOut = parseSecondsValue(s.fade_out, 0, 0, 30);

  // Expand preset if given (combinable with extra layers, tracks, effects).
  let presetName = null;
  let presetLayers = [];
  let presetEffects = [];
  let presetFadeIn = 0;
  let presetFadeOut = 0;
  let presetDuration = null;

  if (s.preset !== undefined && s.preset !== null) {
    const pKey = String(s.preset).trim().toLowerCase().replace(/[\s-]+/g, '_');
    const builder = Object.hasOwn(SFX, pKey) ? SFX[pKey] : null;
    if (!builder) {
      warnings.push(`unknown preset "${s.preset}"`);
    } else {
      presetName = pKey;
      const presetRng = new XorShift32((seed ^ 0x517cc1b7) >>> 0);
      const frag = builder({
        variation: parseUnitValue(s.variation, 0, 0, 1),
        pitch: parseUnitValue(s.pitch, 0, -36, 36),
        speed: parseUnitValue(s.speed, 1, 0.25, 4),
        intensity: s.intensity !== undefined ? parseUnitValue(s.intensity, 0.7, 0.1, 1.5) : undefined,
        size: s.size !== undefined ? parseUnitValue(s.size, 0.5, 0.1, 1.5) : undefined,
        freq: s.freq,
        duration: duration ?? undefined,
        count: s.count,
      }, presetRng);
      if (frag && typeof frag === 'object') {
        if (Array.isArray(frag.layers)) presetLayers = frag.layers;
        if (Array.isArray(frag.effects)) presetEffects = frag.effects;
        if (frag.fade_in) presetFadeIn = frag.fade_in;
        if (frag.fade_out) presetFadeOut = frag.fade_out;
        if (frag.duration && duration === null) presetDuration = Math.min(frag.duration, maxDuration);
      }
    }
  }

  const combinedRawLayers = [...presetLayers, ...(Array.isArray(s.layers) ? s.layers : [])];
  if (combinedRawLayers.length > MAX_LAYERS) {
    warnings.push(`layers count ${combinedRawLayers.length} capped to ${MAX_LAYERS}`);
  }
  const layers = combinedRawLayers
    .slice(0, MAX_LAYERS)
    .map((l, i) => parseLayerSpec(l, tempo, warnings, `layers[${i}]`));

  const noteBudget = { remaining: MAX_NOTES };
  const rawTracks = Array.isArray(s.tracks) ? s.tracks : [];
  if (rawTracks.length > MAX_TRACKS) {
    warnings.push(`tracks count ${rawTracks.length} capped to ${MAX_TRACKS}`);
  }
  const tracks = rawTracks
    .slice(0, MAX_TRACKS)
    .map((t, i) => parseTrackSpec(t, tempo, warnings, `tracks[${i}]`, noteBudget));

  const rawSeq = Array.isArray(s.sequence) ? s.sequence : [];
  if (rawSeq.length > MAX_SEQUENCE_ITEMS) {
    warnings.push(`sequence count ${rawSeq.length} capped to ${MAX_SEQUENCE_ITEMS}`);
  }
  const sequence = rawSeq.slice(0, MAX_SEQUENCE_ITEMS).map((item, i) => {
    const si = normalizeObjectKeys(item, new Set(['at', 'start', 'sound', 'spec', 'preset', 'gain', 'volume', 'pan', 'pitch', 'variation', 'seed']), warnings, `sequence[${i}]`);
    const at = parseSecondsValue(si.at ?? si.start, 0, 0, maxDuration);
    const sound = si.sound ?? si.spec ?? si.preset;
    return {
      at,
      sound,
      gain: parseGainLinear(si.gain ?? si.volume, 1),
      pan: parseUnitValue(si.pan, 0, -1, 1),
      pitch: si.pitch !== undefined ? parseUnitValue(si.pitch, 0, -36, 36) : undefined,
      variation: si.variation !== undefined ? parseUnitValue(si.variation, 0, 0, 1) : undefined,
      seed: si.seed !== undefined ? parseSeedValue(si.seed) : undefined,
    };
  }).filter((item) => item.sound !== undefined && item.sound !== null);

  const effects = parseEffectsList([...soundCharacterFx(s.character ?? s.characters, warnings, 'spec'), ...presetEffects, ...(Array.isArray(s.effects) ? s.effects : [])], tempo, warnings, 'spec');

  const normalized = {
    sample_rate: sampleRate,
    seed,
    duration: duration ?? presetDuration,
    explicit_duration: duration !== null,
    gain_db: gainDb,
    normalize,
    fade_in: fadeIn || presetFadeIn,
    fade_out: fadeOut || presetFadeOut,
    tempo,
    preset: presetName,
    layers,
    tracks,
    sequence,
    effects,
  };

  return { spec: normalized, warnings };
}

// --- Effect Chain Application ---

function estimateEffectsTailSeconds(effects) {
  let tail = 0;
  for (const fx of effects) {
    if (fx.type === 'reverb' && fx.mix > 0) {
      tail = Math.max(tail, 0.4 + (0.4 * fx.room_size + 0.6 * fx.decay) * 2.2 + fx.pre_delay_ms * 0.001);
    } else if (fx.type === 'delay' && fx.mix > 0) {
      const fb = Math.min(0.92, fx.feedback);
      const echoes = fb > 0.05 ? Math.min(12, Math.ceil(Math.log(0.002) / Math.log(fb))) : 1;
      tail = Math.max(tail, (fx.delay_ms * 0.001) * echoes);
    }
  }
  tail = Math.min(tail, 5);
  for (const fx of effects) {
    const spaceTail = Object.hasOwn(SOUND_SPACE_TAILS, fx.kind) ? SOUND_SPACE_TAILS[fx.kind] : 0.25;
    if (fx.type === 'space' && (fx.mix ?? 1) > 0) tail = Math.max(tail, Math.min(12, (fx.decay ?? spaceTail) * 1.1 + (fx.predelay || 0) * 0.001));
    else if (fx.type === 'pitch_shift' || fx.type === 'formant_shift') tail = Math.max(tail, 0.1);
  }
  return tail;
}

function applyEffectsChain(left, right, effects, sampleRate) {
  for (const fx of effects) {
    if (fx.type === 'reverb') {
      new AlgorithmicReverb(fx, sampleRate).processStereo(left, right, sampleRate);
    } else if (fx.type === 'delay') {
      new StereoDelay(fx, sampleRate).processStereo(left, right, sampleRate);
    } else if (fx.type === 'compressor' || fx.type === 'limiter') {
      new CompressorLimiter(fx).processStereo(left, right, sampleRate);
    } else if (fx.type === 'saturator') {
      new SoftSaturator(fx).processStereo(left, right, sampleRate);
    } else if (fx.type === 'eq') {
      new ParametricEq(fx).processStereo(left, right, sampleRate);
    } else if (fx.type === 'bitcrush') {
      new Bitcrusher(fx).processStereo(left, right);
    } else if (fx.type === 'chorus' || fx.type === 'flanger') {
      new StereoChorus(fx, sampleRate).processStereo(left, right, sampleRate);
    } else if (fx.type === 'bass_boost') {
      new BassBooster(fx).processStereo(left, right, sampleRate);
    } else if (fx.type === 'gain') {
      const g = fx.gain;
      const aliased = left === right;
      for (let i = 0; i < left.length; i++) {
        left[i] = sanitizeSample(left[i] * g);
        if (!aliased) right[i] = sanitizeSample(right[i] * g);
      }
    } else if (fx.type === 'pan') {
      const [bL, bR] = stereoBalancePan(fx.pan);
      const aliased = left === right;
      for (let i = 0; i < left.length; i++) {
        left[i] = sanitizeSample(left[i] * bL);
        if (!aliased) right[i] = sanitizeSample(right[i] * bR);
      }
    } else if (fx.type === 'width') {
      new StereoEnhancer(fx, sampleRate).processStereo(left, right, sampleRate);
    } else if (fx.type === 'space') {
      applySpace(left, right, sampleRate, fx);
    } else if (fx.type === 'rotary') {
      rotarySpeaker(left, right, sampleRate, fx);
    } else if (fx.type === 'pitch_shift') {
      pitchShift(left, right, sampleRate, fx);
    } else if (fx.type === 'formant_shift') {
      formantShift(left, right, sampleRate, fx);
    } else if (fx.type === 'filter') {
      const mode = Object.hasOwn(FILTER_ALIASES, fx.mode) ? FILTER_ALIASES[fx.mode] : 'lowpass';
      const svf = new StereoStateVariableFilter(mode, fx.cutoff, fx.resonance);
      const wet = fx.mix ?? 1;
      const dry = 1 - wet;
      const sweepDur = fx.sweep_time || (left.length / sampleRate);
      for (let i = 0; i < left.length; i++) {
        if (fx.cutoff_end !== null && fx.cutoff_end !== undefined) {
          const u = clamp((i / sampleRate) / Math.max(1e-4, sweepDur), 0, 1);
          const fc = fx.sweep === 'lin'
            ? fx.cutoff + (fx.cutoff_end - fx.cutoff) * u
            : fx.cutoff * Math.pow(Math.max(20, fx.cutoff_end) / Math.max(20, fx.cutoff), u);
          svf.setParams(mode, fc, fx.resonance);
        }
        const [wL, wR] = svf.processFrame(left[i], right[i], sampleRate);
        left[i] = sanitizeSample(dry * left[i] + wet * wL);
        right[i] = sanitizeSample(dry * right[i] + wet * wR);
      }
    }
  }
}

// --- Layer Renderer ---

// Layer words for the physical sound effects: [type, kind].
const SOUND_MATERIAL_TYPES = {
  impact: ['impact', null], hit: ['impact', null], collision: ['impact', null], knock: ['impact', null], strike: ['impact', null], thud: ['impact', null], clang: ['impact', null],
  footsteps: ['footsteps', null], footstep: ['footsteps', null], steps: ['footsteps', null], walk: ['footsteps', null], walking: ['footsteps', null], run: ['footsteps', 'run'], running: ['footsteps', 'run'],
  liquid: ['liquid', null], water: ['liquid', null], drip: ['liquid', 'drip'], drops: ['liquid', 'drops'], splash: ['liquid', 'splash'], bubbles: ['liquid', 'bubbles'], pour: ['liquid', 'pour'], stream: ['liquid', 'stream'], rain: ['liquid', 'rain'], boil: ['liquid', 'boil'], gulp: ['liquid', 'gulp'],
  friction: ['friction', null], scrape: ['friction', 'scrape'], slide: ['friction', 'slide'], creak: ['friction', 'creak'], squeak: ['friction', 'squeak'], rub: ['friction', 'rub'], zipper: ['friction', 'zipper'], tear: ['friction', 'tear'],
};
// Layer keys render.js handles itself; the rest go to the material renderer.
const SOUND_LAYER_OWN_KEYS = new Set(['type', 'start', 'at', 'gain', 'volume', 'level', 'pan', 'filter', 'repeat', 'effects', 'character', 'envelope', 'env']);
// How long a physical one-shot can last, for sizing the render (the silence after it is trimmed).
function soundMaterialLen(layer) {
  const m = layer.material || {};
  const dur = Number.parseFloat(m.duration ?? m.len ?? m.length);
  if (layer.type === 'footsteps') {
    const paceWords = { sneak: 1.2, walk: 1.9, jog: 2.6, run: 3.2, sprint: 3.8 };
    const paceKey = String(m.pace ?? m.kind ?? '').toLowerCase();
    const paceNum = Number.parseFloat(m.pace);
    const pace = (Number.isFinite(paceNum) && paceNum > 0 ? paceNum : 0) || (Object.hasOwn(paceWords, paceKey) ? paceWords[paceKey] : 1.9);
    const countRaw = Number.parseFloat(m.count ?? m.steps);
    const count = Number.isFinite(countRaw) ? clamp(countRaw, 0, 200) : 0;
    const span = count > 0 ? count / clamp(pace, 0.3, 8) : (Number.isFinite(dur) ? dur : 4);
    return Math.min(MAX_DURATION_DEFAULT, span + 1.5);
  }
  if (layer.type === 'impact') return 3.5;
  return Math.min(MAX_DURATION_DEFAULT, (Number.isFinite(dur) ? clamp(dur, 0, 120) : 2) + 2.5);
}

function estimateLayerEnd(layer) {
  const repCount = layer.repeat ? layer.repeat.count : 1;
  const repSpan = layer.repeat ? (repCount - 1) * layer.repeat.every : 0;
  let singleLen;
  if (layer.material) {
    singleLen = soundMaterialLen(layer);
  } else if (layer.type === 'speech') {
    const pSr = Number(layer.pcm?.sampleRate);
    singleLen = layer.pcm && Number.isFinite(pSr) && pSr > 0 ? layer.pcm.left.length / pSr : 0;
  } else if (layer.type === 'drum') {
    singleLen = Math.max(0.25, 2.2 * (layer.drum?.decay ?? 1));
  } else {
    const env = layer.envelope;
    singleLen = env.delay + layer.duration + env.release;
  }
  return layer.start + repSpan + singleLen + estimateEffectsTailSeconds(layer.effects);
}

function renderSingleLayerHit(layer, hitIdx, hitStart, sampleRate, totalSamples, outL, outR, seed) {
  const startSample = Math.floor(hitStart * sampleRate);
  if (startSample >= totalSamples) return;

  const repGain = layer.repeat ? Math.pow(layer.repeat.gain_decay, hitIdx) : 1;
  const repPitchMul = layer.repeat ? Math.pow(2, (layer.repeat.pitch_step * hitIdx) / 12) : 1;
  const [panL, panR] = equalPowerPan(layer.pan);
  const gain = layer.gain * repGain;

  if (layer.material || layer.type === 'speech') {
    let res;
    let bal = [1, 1];
    if (layer.material) {
      // A physical one-shot (materials.js): it is stereo and panned already; each repeat is a new take.
      const m = layer.material;
      const userSeed = m.seed !== undefined ? parseSeedValue(m.seed) : null;
      res = renderMaterialLayer({ ...m, type: layer.type, pan: layer.pan, seed: userSeed !== null ? (userSeed + hitIdx) >>> 0 : seed }, sampleRate);
    } else if (layer.pcm) {
      res = resampleStereo(layer.pcm.left, layer.pcm.right, layer.pcm.sampleRate / sampleRate);
      bal = stereoBalancePan(layer.pan);
    }
    if (!res || !res.left) return;
    const n = Math.min(res.left.length, totalSamples - startSample);
    const svf = layer.filter ? new StereoStateVariableFilter(layer.filter.type, layer.filter.cutoff, layer.filter.resonance) : null;
    for (let j = 0; j < n; j++) {
      let a = (res.left[j] || 0) * gain * bal[0];
      let b = (res.right?.[j] ?? res.left[j] ?? 0) * gain * bal[1];
      if (svf) [a, b] = svf.processFrame(a, b, sampleRate);
      const pos = startSample + j;
      outL[pos] = sanitizeSample(outL[pos] + a);
      outR[pos] = sanitizeSample(outR[pos] + b);
    }
    return;
  }

  if (layer.type === 'drum') {
    const drumParams = {
      ...layer.drum,
      tune: (layer.drum.tune || 0) + (layer.repeat ? layer.repeat.pitch_step * hitIdx : 0),
    };
    const mono = renderDrumHit(drumParams, sampleRate, seed);
    const vel = layer.drum.velocity ?? 0.9;
    const end = Math.min(totalSamples, startSample + mono.length);
    const svf = layer.filter ? new StateVariableFilter(layer.filter.type, layer.filter.cutoff, layer.filter.resonance) : null;
    for (let i = startSample, j = 0; i < end; i++, j++) {
      let s = mono[j] * vel;
      if (svf) s = svf.process(s, sampleRate);
      const v = sanitizeSample(s * gain);
      outL[i] = sanitizeSample(outL[i] + v * panL);
      outR[i] = sanitizeSample(outR[i] + v * panR);
    }
    return;
  }

  const env = new DahdsrEnvelope(layer.envelope);
  env.noteOn();
  const noteOffSamples = Math.max(1, Math.round((layer.envelope.delay + layer.duration) * sampleRate));
  const maxHitSamples = Math.min(
    totalSamples - startSample,
    Math.ceil((layer.envelope.delay + layer.duration + layer.envelope.release + 0.05) * sampleRate),
  );
  if (maxHitSamples <= 0) return;

  const detuneMul = Math.pow(2, (layer.detune || 0) / 1200) * repPitchMul;
  const f0 = clamp(layer.freq * detuneMul, 10, sampleRate * 0.45);
  const f1 = layer.freq_end !== null ? clamp(layer.freq_end * detuneMul, 10, sampleRate * 0.45) : f0;
  const sweepT = Math.max(1e-4, layer.sweep_time || layer.duration);

  let osc = null;
  let modOsc = null;
  let noiseGen = null;
  let pluck = null;
  let prevMod = 0;
  let prevMod2 = 0;

  if (layer.type === 'osc') {
    osc = new Oscillator(layer.wave, seed);
    osc.setPulseWidth(layer.pulse_width);
    osc.setPhase(layer.phase);
  } else if (layer.type === 'noise') {
    noiseGen = new NoiseGenerator(layer.noise, seed);
  } else if (layer.type === 'fm') {
    osc = new Oscillator('sine', seed);
    modOsc = new Oscillator('sine', (seed ^ 0x9e3779b9) >>> 0);
  } else if (layer.type === 'pluck') {
    pluck = new KarplusPluck(f0, sampleRate, {
      damping: layer.damping,
      brightness: layer.brightness,
      decay: layer.decay,
      seed,
    });
  }

  const flt = layer.filter;
  const svf = flt ? new StateVariableFilter(flt.type, flt.cutoff, flt.resonance) : null;
  const fltSweepT = flt ? Math.max(1e-4, flt.sweep_time || layer.duration) : 1;

  for (let j = 0; j < maxHitSamples; j++) {
    if (j === noteOffSamples) env.noteOff();
    const envVal = env.nextSample(sampleRate);
    if (!env.isActive() && j >= noteOffSamples) break;

    const t = j / sampleRate;
    let freq = f0;
    if (f1 !== f0) {
      const u = clamp(t / sweepT, 0, 1);
      freq = layer.sweep === 'lin' ? f0 + (f1 - f0) * u : f0 * Math.pow(f1 / f0, u);
    }
    if (layer.vibrato && t >= layer.vibrato.delay) {
      const vibSemi = layer.vibrato.depth_semitones * Math.sin(TAU * layer.vibrato.rate * (t - layer.vibrato.delay));
      freq *= Math.pow(2, vibSemi / 12);
    }

    let s = 0;
    if (layer.type === 'osc') {
      s = osc.nextSample(freq, sampleRate);
    } else if (layer.type === 'noise') {
      s = noiseGen.nextSample();
    } else if (layer.type === 'fm') {
      const fm = layer.fm;
      let idx = fm.index;
      if (fm.index_end !== null) {
        const u = clamp(t / sweepT, 0, 1);
        idx = fm.index + (fm.index_end - fm.index) * u;
      }
      const fbCycles = (prevMod + prevMod2) * 0.5 * fm.feedback * 0.35;
      const modSig = modOsc.nextSamplePm(freq * fm.ratio, fbCycles, sampleRate);
      prevMod2 = prevMod;
      prevMod = modSig;
      s = osc.nextSamplePm(freq * fm.carrier_ratio, (modSig * idx) / TAU, sampleRate);
    } else if (layer.type === 'pluck') {
      s = pluck.nextSample();
    }

    if (svf) {
      let fc = flt.cutoff;
      if (flt.cutoff_end !== null) {
        const u = clamp(t / fltSweepT, 0, 1);
        fc = flt.sweep === 'lin'
          ? flt.cutoff + (flt.cutoff_end - flt.cutoff) * u
          : flt.cutoff * Math.pow(Math.max(20, flt.cutoff_end) / Math.max(20, flt.cutoff), u);
      }
      s = svf.processModulated(s, fc, flt.resonance, sampleRate);
    }

    let amp = envVal * gain;
    if (layer.tremolo) {
      amp *= 1 - layer.tremolo.depth * (0.5 - 0.5 * Math.cos(TAU * layer.tremolo.rate * t));
    }

    const out = sanitizeSample(s * amp);
    const pos = startSample + j;
    outL[pos] = sanitizeSample(outL[pos] + out * panL);
    outR[pos] = sanitizeSample(outR[pos] + out * panR);
  }
}

function renderLayerIntoMix(layer, sampleRate, totalSamples, mixL, mixR, layerSeed) {
  const hasFx = layer.effects && layer.effects.length > 0;
  const targetL = hasFx ? new Float32Array(totalSamples) : mixL;
  const targetR = hasFx ? new Float32Array(totalSamples) : mixR;

  const repCount = layer.repeat ? layer.repeat.count : 1;
  const repEvery = layer.repeat ? layer.repeat.every : 0;
  for (let h = 0; h < repCount; h++) {
    const hitSeed = (layerSeed ^ Math.imul(h + 1, 2654435761)) >>> 0;
    renderSingleLayerHit(layer, h, layer.start + h * repEvery, sampleRate, totalSamples, targetL, targetR, hitSeed);
  }

  if (hasFx) {
    applyEffectsChain(targetL, targetR, layer.effects, sampleRate);
    for (let i = 0; i < totalSamples; i++) {
      mixL[i] = sanitizeSample(mixL[i] + targetL[i]);
      mixR[i] = sanitizeSample(mixR[i] + targetR[i]);
    }
  }
}

// --- Track Renderer ---

function estimateTrackEnd(track, tempo) {
  const secPerBeat = 60 / tempo;
  let end = 0;
  if (track.notes.length > 0) {
    const rel = track.instrument?.engine === 'model'
      ? clamp(Number.parseFloat(track.instrument.release) || 0.3, 0, 10) + 4
      : track.instrument?.envelope?.release ?? track.instrument?.ampEnvelope?.release ?? track.instrument?.release ?? 0.25;
    for (const n of track.notes) {
      const e = (n.at + n.len) * secPerBeat + rel + 0.05;
      if (e > end) end = e;
    }
  }
  if (track.drums && track.drums.events.length > 0) {
    const drumContent = track.drums.total_beats * secPerBeat + 0.4;
    if (drumContent > end) end = drumContent;
  }
  return end + estimateEffectsTailSeconds(track.effects);
}

function renderTrackIntoMix(track, tempo, sampleRate, totalSamples, mixL, mixR, trackSeed) {
  const secPerBeat = 60 / tempo;
  const trackL = new Float32Array(totalSamples);
  const trackR = new Float32Array(totalSamples);

  // Melodic / chord synth voice events
  if (track.notes.length > 0 && track.instrument) {
    const inst = track.instrument;
    let synth;
    if (inst.engine === 'fm') synth = new FmSynth(inst);
    else if (inst.engine === 'model') synth = new ModelSynth(inst, trackSeed, track.perf || {});
    else if (inst.engine === 'pluck') synth = new PluckSynth(inst, trackSeed);
    else synth = new ThreeXOscSynth(inst, trackSeed);
    const isModel = inst.engine === 'model';

    const events = [];
    for (const n of track.notes) {
      const onSample = Math.max(0, Math.round(n.at * secPerBeat * sampleRate));
      const offSample = Math.max(onSample + 1, Math.round((n.at + n.len) * secPerBeat * sampleRate));
      if (onSample < totalSamples) {
        const pitch = isModel && n.cents ? n.note + n.cents / 100 : n.note;
        events.push({ sample: onSample, type: 1, pitch, vel: n.vel, pan: n.pan || 0, art: n.art });
        if (offSample < totalSamples) {
          events.push({ sample: offSample, type: 0, pitch, vel: 0, pan: 0 });
        }
      }
    }
    // Process note-offs before note-ons at the exact same sample for clean retriggering. Played legato (or with
    // portamento), a note that starts as the last one ends takes over from it instead: the modelled instrument glides
    // there without a new attack, as written "A4/1 C5/1" means. The same pitch again is still a new note.
    const glides = (art) => art === 'legato' || art === 'portamento' || art === 'slur' || art === 'glide';
    const offsAt = new Set(events.filter((e) => e.type === 0).map((e) => `${e.sample}:${e.pitch}`));
    for (const e of events) {
      e.order = e.type === 0 ? 0 : (isModel && glides(e.art ?? track.perf?.articulation) && !offsAt.has(`${e.sample}:${e.pitch}`) ? -1 : 1);
    }
    events.sort((a, b) => a.sample - b.sample || a.order - b.order);

    let pos = 0;
    let evIdx = 0;
    while (pos < totalSamples) {
      while (evIdx < events.length && events[evIdx].sample <= pos) {
        const ev = events[evIdx++];
        if (ev.type === 1) {
          if (isModel) synth.noteOn(ev.pitch, ev.vel, ev.pan, sampleRate, ev.art ? { articulation: ev.art } : {});
          else synth.noteOn(ev.pitch, ev.vel, ev.pan, sampleRate);
        }
        else synth.noteOff(ev.pitch);
      }
      const nextEv = evIdx < events.length ? events[evIdx].sample : totalSamples;
      const chunk = Math.min(256, nextEv - pos, totalSamples - pos);
      if (synth.activeVoices() > 0) {
        synth.processStereoAdd(trackL, trackR, pos, chunk, sampleRate);
      }
      pos += chunk;
    }
  }

  // Drum kit events
  if (track.drums && track.drums.events.length > 0) {
    const kit = new DrumSynthKit((trackSeed ^ 0x27d4eb2d) >>> 0);
    if (track.drums.kit) {
      for (const [k, cfg] of Object.entries(track.drums.kit)) {
        const dk = toSnakeKey(k);
        const kind = Object.hasOwn(DRUM_ALIASES, dk) ? DRUM_ALIASES[dk] : undefined;
        if (kind && cfg && typeof cfg === 'object') kit.configurePad(kind, cfg);
      }
    }
    const events = track.drums.events
      .map((ev) => ({ sample: Math.max(0, Math.round(ev.beat * secPerBeat * sampleRate)), kind: ev.kind, vel: ev.vel }))
      .filter((ev) => ev.sample < totalSamples);

    let pos = 0;
    let evIdx = 0;
    while (pos < totalSamples) {
      while (evIdx < events.length && events[evIdx].sample <= pos) {
        const ev = events[evIdx++];
        kit.trigger(ev.kind, ev.vel, 0);
      }
      const nextEv = evIdx < events.length ? events[evIdx].sample : totalSamples;
      const chunk = Math.min(256, nextEv - pos, totalSamples - pos);
      if (kit.activeVoices() > 0) {
        kit.processStereoAdd(trackL, trackR, pos, chunk, sampleRate);
      }
      pos += chunk;
    }
  }

  if (track.effects.length > 0) {
    applyEffectsChain(trackL, trackR, track.effects, sampleRate);
  }

  const [bL, bR] = stereoBalancePan(track.pan);
  const gL = track.gain * bL;
  const gR = track.gain * bR;
  for (let i = 0; i < totalSamples; i++) {
    mixL[i] = sanitizeSample(mixL[i] + trackL[i] * gL);
    mixR[i] = sanitizeSample(mixR[i] + trackR[i] * gR);
  }
}

// --- Master Output Rendering ---

function renderSoundInternal(rawSpec, opts, depth) {
  const { spec, warnings } = checkSoundSpec(rawSpec, opts);
  const maxDuration = clamp(Number(opts.maxDuration) || MAX_DURATION_DEFAULT, 0.1, MAX_DURATION_DEFAULT);
  const sr = spec.sample_rate;

  // Pre-render sequence children so we know exact lengths before allocating parent buffer.
  const renderedChildren = [];
  if (spec.sequence.length > 0) {
    if (depth >= MAX_SEQ_DEPTH) {
      warnings.push(`sequence nesting depth exceeded max ${MAX_SEQ_DEPTH}`);
    } else {
      for (let i = 0; i < spec.sequence.length; i++) {
        const item = spec.sequence[i];
        const childSpec = typeof item.sound === 'string'
          ? { preset: item.sound }
          : (item.sound && typeof item.sound === 'object' ? { ...item.sound } : null);
        if (!childSpec) continue;
        if (item.pitch !== undefined && childSpec.pitch === undefined) childSpec.pitch = item.pitch;
        if (item.variation !== undefined && childSpec.variation === undefined) childSpec.variation = item.variation;
        const childSeed = item.seed ?? ((spec.seed ^ Math.imul(i + 1, 2654435761)) >>> 0);
        const childRes = renderSoundInternal(
          childSpec,
          { sampleRate: sr, seed: childSeed, maxDuration: Math.max(0.1, maxDuration - item.at) },
          depth + 1,
        );
        for (const w of childRes.warnings) warnings.push(`sequence[${i}]: ${w}`);
        renderedChildren.push({ item, res: childRes });
      }
    }
  }

  let estEnd = 0;
  for (const layer of spec.layers) estEnd = Math.max(estEnd, estimateLayerEnd(layer));
  for (const track of spec.tracks) estEnd = Math.max(estEnd, estimateTrackEnd(track, spec.tempo));
  for (const ch of renderedChildren) estEnd = Math.max(estEnd, ch.item.at + ch.res.duration);

  const masterTail = estimateEffectsTailSeconds(spec.effects);
  let targetDuration;
  if (spec.duration !== null) {
    targetDuration = clamp(spec.duration, 0.01, maxDuration);
  } else if (estEnd > 0) {
    const total = estEnd + masterTail;
    if (total > maxDuration) {
      warnings.push(`rendered duration ${total.toFixed(2)}s clamped to max ${maxDuration}s`);
      targetDuration = maxDuration;
    } else {
      targetDuration = Math.max(0.02, total);
    }
  } else {
    targetDuration = 0.1;
  }

  const totalSamples = Math.max(1, Math.round(targetDuration * sr));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  for (let i = 0; i < spec.layers.length; i++) {
    const layerSeed = (spec.seed ^ Math.imul(i + 1, 1597334677)) >>> 0;
    renderLayerIntoMix(spec.layers[i], sr, totalSamples, left, right, layerSeed);
  }

  for (let i = 0; i < spec.tracks.length; i++) {
    const trackSeed = (spec.seed ^ Math.imul(i + 101, 2246822519)) >>> 0;
    renderTrackIntoMix(spec.tracks[i], spec.tempo, sr, totalSamples, left, right, trackSeed);
  }

  for (const { item, res } of renderedChildren) {
    const offset = Math.floor(item.at * sr);
    const [bL, bR] = stereoBalancePan(item.pan);
    const gL = item.gain * bL;
    const gR = item.gain * bR;
    const count = Math.min(res.left.length, totalSamples - offset);
    for (let j = 0; j < count; j++) {
      left[offset + j] = sanitizeSample(left[offset + j] + res.left[j] * gL);
      right[offset + j] = sanitizeSample(right[offset + j] + res.right[j] * gR);
    }
  }

  if (spec.effects.length > 0) {
    applyEffectsChain(left, right, spec.effects, sr);
  }

  // Trim trailing silence when duration was not explicitly fixed by the caller.
  let finalLen = totalSamples;
  if (!spec.explicit_duration && spec.duration === null) {
    const thresh = 2.5e-4; // ~-72 dBFS
    let lastNonSilent = -1;
    for (let i = totalSamples - 1; i >= 0; i--) {
      if (Math.abs(left[i]) > thresh || Math.abs(right[i]) > thresh) {
        lastNonSilent = i;
        break;
      }
    }
    if (lastNonSilent >= 0) {
      const cushion = Math.round(0.015 * sr);
      finalLen = Math.min(totalSamples, Math.max(Math.round(0.02 * sr), lastNonSilent + cushion));
    }
  }

  const outL = finalLen < totalSamples ? left.slice(0, finalLen) : left;
  const outR = finalLen < totalSamples ? right.slice(0, finalLen) : right;

  // Apply master fade_in and fade_out (plus a tiny 2 ms end anti-click ramp if un-faded).
  if (spec.fade_in > 0) {
    const n = Math.min(finalLen, Math.round(spec.fade_in * sr));
    for (let i = 0; i < n; i++) {
      const w = i / n;
      outL[i] *= w;
      outR[i] *= w;
    }
  }
  const fadeOutSamples = spec.fade_out > 0
    ? Math.min(finalLen, Math.round(spec.fade_out * sr))
    : Math.min(finalLen, Math.round(0.002 * sr));
  if (fadeOutSamples > 1) {
    const start = finalLen - fadeOutSamples;
    for (let i = 0; i < fadeOutSamples; i++) {
      const w = 1 - i / fadeOutSamples;
      outL[start + i] *= w;
      outR[start + i] *= w;
    }
  }

  // Normalize to -1 dBFS by default before applying user master gain.
  let rawPeak = 0;
  for (let i = 0; i < finalLen; i++) {
    const p = Math.max(Math.abs(outL[i]), Math.abs(outR[i]));
    if (p > rawPeak) rawPeak = p;
  }

  const targetNorm = dbToLinear(-1.0); // ~0.89125 (-1 dBFS)
  const normScale = spec.normalize && rawPeak > 1e-7 ? targetNorm / rawPeak : 1;
  const masterScale = normScale * dbToLinear(spec.gain_db);
  if (Math.abs(masterScale - 1) > 1e-6) {
    for (let i = 0; i < finalLen; i++) {
      outL[i] = sanitizeSample(outL[i] * masterScale);
      outR[i] = sanitizeSample(outR[i] * masterScale);
    }
  }

  // Final master brickwall limiter so output never clips above 1.0 even with hot user gain.
  let preLimPeak = 0;
  for (let i = 0; i < finalLen; i++) {
    const p = Math.max(Math.abs(outL[i]), Math.abs(outR[i]));
    if (p > preLimPeak) preLimPeak = p;
  }
  if (preLimPeak > 0.99) {
    new CompressorLimiter({
      threshold_db: 0,
      ratio: 100,
      knee_db: 0,
      attack_ms: 0.1,
      release_ms: 45,
      makeup_db: 0,
      ceiling_db: -0.1,
      limiter_enabled: true,
      soft_clip: 0,
      mix: 1,
    }).processStereo(outL, outR, sr);
  }

  let peak = 0;
  for (let i = 0; i < finalLen; i++) {
    const l = sanitizeSample(clamp(outL[i], -1, 1));
    const r = sanitizeSample(clamp(outR[i], -1, 1));
    outL[i] = l;
    outR[i] = r;
    const p = Math.max(Math.abs(l), Math.abs(r));
    if (p > peak) peak = p;
  }

  return {
    left: outL,
    right: outR,
    sampleRate: sr,
    duration: finalLen / sr,
    peak,
    warnings,
  };
}

export function renderSound(spec, opts = {}) {
  return renderSoundInternal(spec, opts, 0);
}
