// Built-in SFX presets (48) and musical track instruments (18, porting 4P Studio patches).
// Pure JS with no Node imports so it bundles cleanly into browser pages.

import { clamp, XorShift32 } from './dsp.js';
import { noteToHz } from './theory.js';
import { MODEL_INSTRUMENTS, MODEL_FAMILIES, ARTICULATIONS, TUNINGS } from './instruments.js';
import { SPACE_KINDS } from './space.js';
import { MATERIALS, CHARACTERS, SOUND_RECIPES } from './materials.js';

function defSfx(description, fn) {
  fn.description = description;
  return fn;
}

function sfxRng(rng) {
  return rng && typeof rng.nextFloat === 'function' ? rng : new XorShift32(1);
}

function sfxVar(params) {
  return clamp(Number(params?.variation) || 0, 0, 1);
}

function sfxPitchMul(params, rng, varSemitones = 1.5) {
  const semi = (Number(params?.pitch) || 0) + (rng.nextFloat() * 2 - 1) * sfxVar(params) * varSemitones;
  return Math.pow(2, clamp(semi, -36, 36) / 12);
}

function sfxTimeMul(params, rng, varRatio = 0.1) {
  const spd = clamp(Number(params?.speed) || 1, 0.25, 4);
  const jitter = 1 + (rng.nextFloat() * 2 - 1) * sfxVar(params) * varRatio;
  return clamp(jitter / spd, 0.2, 4);
}

function sfxParamHz(val, fallback) {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return clamp(val, 20, 18000);
  if (typeof val === 'string') {
    const s = val.trim();
    const hm = /^(-?\d+(?:\.\d+)?)\s*(k?hz)$/i.exec(s);
    if (hm) return clamp(parseFloat(hm[1]) * (hm[2].toLowerCase() === 'khz' ? 1000 : 1), 20, 18000);
    const nhz = noteToHz(s);
    if (nhz) return clamp(nhz, 20, 18000);
    const num = Number(s);
    if (Number.isFinite(num) && num > 0) return clamp(num, 20, 18000);
  }
  return fallback;
}

function sfxIntensity(params, def = 0.7) {
  const raw = params?.intensity ?? params?.size;
  return raw !== undefined && raw !== null && raw !== '' && Number.isFinite(Number(raw)) ? clamp(Number(raw), 0.1, 1.5) : def;
}

export const SFX = {
  // --- Timers, alarms & clocks ---
  beep: defSfx('Clean pure sine beep with soft anti-click edges', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.0);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const freq = sfxParamHz(params.freq, 880) * pMul;
    const dur = clamp((Number(params.duration) || 0.18) * tMul, 0.03, 5);
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq, start: 0, duration: dur, envelope: { attack: 0.006, decay: 0.01, sustain: 1, release: 0.015 }, gain: 0.9 },
      ],
    };
  }),

  double_beep: defSfx('Two crisp high-pitched confirmation beeps', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.0);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const freq = sfxParamHz(params.freq, 1046.5) * pMul;
    return {
      layers: [
        {
          type: 'osc', wave: 'sine', freq, start: 0, duration: 0.09 * tMul,
          envelope: { attack: 0.004, decay: 0.01, sustain: 0.95, release: 0.015 },
          repeat: { count: 2, every: 0.14 * tMul },
          gain: 0.85,
        },
        {
          type: 'osc', wave: 'triangle', freq: freq * 2, start: 0, duration: 0.08 * tMul,
          envelope: { attack: 0.004, decay: 0.04, sustain: 0.2, release: 0.01 },
          repeat: { count: 2, every: 0.14 * tMul },
          gain: 0.16,
        },
      ],
    };
  }),

  timer_done: defSfx('Pleasant repeating digital timer alarm (3 double-chime groups)', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.05);
    const base = sfxParamHz(params.freq, 1760) * pMul;
    const layers = [];
    for (let g = 0; g < 3; g++) {
      const gStart = g * 0.56 * tMul;
      for (let b = 0; b < 2; b++) {
        const start = gStart + b * 0.13 * tMul;
        layers.push({
          type: 'osc', wave: 'sine', freq: base, start, duration: 0.085 * tMul,
          envelope: { attack: 0.004, decay: 0.02, sustain: 0.85, release: 0.025 },
          gain: 0.78,
        });
        layers.push({
          type: 'osc', wave: 'sine', freq: base * 1.5, start, duration: 0.075 * tMul,
          envelope: { attack: 0.004, decay: 0.04, sustain: 0.25, release: 0.02 },
          gain: 0.22,
        });
      }
    }
    return { layers, effects: [{ type: 'reverb', room_size: 0.35, decay: 0.25, mix: 0.12 }] };
  }),

  alarm_clock: defSfx('Urgent repeating digital alarm clock buzzer', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.06);
    const f1 = sfxParamHz(params.freq, 1180) * pMul;
    const layers = [];
    for (let g = 0; g < 3; g++) {
      const baseT = g * 0.54 * tMul;
      for (let i = 0; i < 4; i++) {
        layers.push({
          type: 'osc', wave: 'square', pulse_width: 0.45,
          freq: i % 2 === 0 ? f1 : f1 * 1.18,
          start: baseT + i * 0.095 * tMul,
          duration: 0.065 * tMul,
          envelope: { attack: 0.003, decay: 0.01, sustain: 0.9, release: 0.01 },
          filter: { type: 'bandpass', cutoff: f1 * 1.6, q: 1.2 },
          gain: 0.75,
        });
      }
    }
    return { layers };
  }),

  countdown_tick: defSfx('Crisp electronic countdown tick', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.2);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const freq = sfxParamHz(params.freq, 1200) * pMul;
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq: freq * 1.25, freq_end: freq, sweep: 'exp', sweep_time: 0.015 * tMul, start: 0, duration: 0.055 * tMul, envelope: { attack: 0.001, decay: 0.045 * tMul, sustain: 0, release: 0.01 }, gain: 0.85 },
        { type: 'noise', noise: 'white', start: 0, duration: 0.012 * tMul, envelope: { attack: 0.0005, decay: 0.01 * tMul, sustain: 0, release: 0.004 }, filter: { type: 'bandpass', cutoff: 3400 * pMul, q: 2.2 }, gain: 0.35 },
      ],
    };
  }),

  clock_tick: defSfx('Dry mechanical clock escapement tick', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.8);
    const tMul = sfxTimeMul(params, rng, 0.1);
    return {
      layers: [
        { type: 'noise', noise: 'white', start: 0, duration: 0.018 * tMul, envelope: { attack: 0.0004, decay: 0.016 * tMul, sustain: 0, release: 0.004 }, filter: { type: 'bandpass', cutoff: 2800 * pMul, q: 3.5 }, gain: 0.85 },
        { type: 'osc', wave: 'triangle', freq: 920 * pMul, freq_end: 420 * pMul, sweep: 'exp', sweep_time: 0.012 * tMul, start: 0, duration: 0.022 * tMul, envelope: { attack: 0.0005, decay: 0.018 * tMul, sustain: 0, release: 0.005 }, gain: 0.45 },
      ],
    };
  }),

  // --- UI & Notifications ---
  click: defSfx('Short tactile UI button click', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 2.0);
    const tMul = sfxTimeMul(params, rng, 0.1);
    return {
      layers: [
        { type: 'noise', noise: 'white', start: 0, duration: 0.014 * tMul, envelope: { attack: 0.0004, decay: 0.012 * tMul, sustain: 0, release: 0.004 }, filter: { type: 'bandpass', cutoff: 2600 * pMul, q: 2.0 }, gain: 0.75 },
        { type: 'osc', wave: 'sine', freq: 1700 * pMul, freq_end: 540 * pMul, sweep: 'exp', sweep_time: 0.012 * tMul, start: 0, duration: 0.02 * tMul, envelope: { attack: 0.0005, decay: 0.018 * tMul, sustain: 0, release: 0.004 }, gain: 0.6 },
      ],
    };
  }),

  ui_pop: defSfx('Soft bubble pop for UI appearance', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.8);
    const tMul = sfxTimeMul(params, rng, 0.1);
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq: 290 * pMul, freq_end: 780 * pMul, sweep: 'exp', sweep_time: 0.045 * tMul, start: 0, duration: 0.065 * tMul, envelope: { attack: 0.003, decay: 0.055 * tMul, sustain: 0, release: 0.01 }, gain: 0.9 },
      ],
    };
  }),

  ui_hover: defSfx('Subtle soft UI hover tick', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.5);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq: 1350 * pMul, freq_end: 1550 * pMul, sweep: 'lin', sweep_time: 0.022 * tMul, start: 0, duration: 0.03 * tMul, envelope: { attack: 0.004, decay: 0.024 * tMul, sustain: 0, release: 0.006 }, gain: 0.65 },
        { type: 'noise', noise: 'pink', start: 0, duration: 0.018 * tMul, envelope: { attack: 0.003, decay: 0.014 * tMul, sustain: 0, release: 0.004 }, filter: { type: 'bandpass', cutoff: 3600 * pMul, q: 1.8 }, gain: 0.18 },
      ],
    };
  }),

  toggle_on: defSfx('Crisp ascending switch toggle on', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.2);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq: 440 * pMul, start: 0, duration: 0.04 * tMul, envelope: { attack: 0.002, decay: 0.035 * tMul, sustain: 0, release: 0.008 }, gain: 0.65 },
        { type: 'osc', wave: 'sine', freq: 660 * pMul, start: 0.035 * tMul, duration: 0.06 * tMul, envelope: { attack: 0.002, decay: 0.055 * tMul, sustain: 0, release: 0.01 }, gain: 0.85 },
      ],
    };
  }),

  toggle_off: defSfx('Soft descending switch toggle off', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.2);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq: 620 * pMul, start: 0, duration: 0.04 * tMul, envelope: { attack: 0.002, decay: 0.035 * tMul, sustain: 0, release: 0.008 }, gain: 0.7 },
        { type: 'osc', wave: 'sine', freq: 390 * pMul, start: 0.035 * tMul, duration: 0.065 * tMul, envelope: { attack: 0.002, decay: 0.06 * tMul, sustain: 0, release: 0.01 }, gain: 0.8 },
      ],
    };
  }),

  notification: defSfx('Warm two-note modern app notification chime', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'fm', freq: 783.99 * pMul, fm: { ratio: 2, index: 1.6, index_end: 0.2 }, start: 0, duration: 0.22 * tMul, envelope: { attack: 0.004, decay: 0.2 * tMul, sustain: 0.05, release: 0.12 }, gain: 0.7 },
        { type: 'fm', freq: 1046.5 * pMul, fm: { ratio: 2, index: 1.8, index_end: 0.2 }, start: 0.11 * tMul, duration: 0.36 * tMul, envelope: { attack: 0.004, decay: 0.32 * tMul, sustain: 0.04, release: 0.18 }, gain: 0.85 },
      ],
      effects: [{ type: 'reverb', room_size: 0.45, decay: 0.38, damping: 0.45, mix: 0.22 }],
    };
  }),

  chime: defSfx('Shimmering major triad glass chime', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const notes = [1046.5, 1318.51, 1567.98];
    const layers = [];
    notes.forEach((f, i) => {
      const st = i * 0.085 * tMul;
      const pan = (i - 1) * 0.35;
      layers.push({
        type: 'fm', freq: f * pMul, fm: { ratio: 3.0, index: 0.85, index_end: 0.05 },
        start: st, duration: 0.55 * tMul,
        envelope: { attack: 0.004, decay: 0.5 * tMul, sustain: 0.02, release: 0.25 },
        pan, gain: 0.72,
      });
    });
    return {
      layers,
      effects: [{ type: 'reverb', room_size: 0.6, decay: 0.52, damping: 0.38, mix: 0.28 }],
    };
  }),

  success: defSfx('Uplifting ascending major arpeggio fanfare', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    return {
      layers: notes.map((f, i) => ({
        type: 'osc', wave: i === 3 ? 'triangle' : 'sine', freq: f * pMul,
        start: i * 0.08 * tMul, duration: (i === 3 ? 0.38 : 0.12) * tMul,
        envelope: { attack: 0.005, decay: (i === 3 ? 0.34 : 0.1) * tMul, sustain: 0.15, release: 0.12 },
        pan: (i - 1.5) * 0.2, gain: i === 3 ? 0.85 : 0.65,
      })),
      effects: [{ type: 'reverb', room_size: 0.45, decay: 0.35, mix: 0.2 }],
    };
  }),

  error: defSfx('Descending muted double-buzz error tone', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.0);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'osc', wave: 'saw', freq: 295 * pMul, start: 0, duration: 0.1 * tMul, envelope: { attack: 0.005, decay: 0.07 * tMul, sustain: 0.55, release: 0.018 }, filter: { type: 'lowpass', cutoff: 950, q: 1.0 }, gain: 0.75 },
        { type: 'osc', wave: 'saw', freq: 205 * pMul, start: 0.15 * tMul, duration: 0.2 * tMul, envelope: { attack: 0.005, decay: 0.16 * tMul, sustain: 0.3, release: 0.04 }, filter: { type: 'lowpass', cutoff: 780, q: 1.0 }, gain: 0.82 },
      ],
    };
  }),

  warning: defSfx('Two-tone attention alert chime', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'osc', wave: 'triangle', freq: 880 * pMul, start: 0, duration: 0.14 * tMul, envelope: { attack: 0.004, decay: 0.08 * tMul, sustain: 0.7, release: 0.03 }, gain: 0.8 },
        { type: 'osc', wave: 'triangle', freq: 659.25 * pMul, start: 0.17 * tMul, duration: 0.22 * tMul, envelope: { attack: 0.004, decay: 0.16 * tMul, sustain: 0.4, release: 0.05 }, gain: 0.8 },
      ],
    };
  }),

  message_sent: defSfx('Light upward pop-swoosh for outgoing messages', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.2);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq: 480 * pMul, freq_end: 920 * pMul, sweep: 'exp', sweep_time: 0.075 * tMul, start: 0, duration: 0.1 * tMul, envelope: { attack: 0.005, decay: 0.085 * tMul, sustain: 0, release: 0.02 }, gain: 0.8 },
        { type: 'noise', noise: 'pink', start: 0, duration: 0.06 * tMul, envelope: { attack: 0.01, decay: 0.045 * tMul, sustain: 0, release: 0.01 }, filter: { type: 'bandpass', cutoff: 1400 * pMul, cutoff_end: 3600 * pMul, q: 1.5 }, gain: 0.22 },
      ],
    };
  }),

  message_received: defSfx('Friendly double-tap bubble chime for incoming messages', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.0);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq: 640 * pMul, freq_end: 720 * pMul, sweep: 'exp', sweep_time: 0.04 * tMul, start: 0, duration: 0.075 * tMul, envelope: { attack: 0.003, decay: 0.065 * tMul, sustain: 0, release: 0.015 }, gain: 0.7 },
        { type: 'osc', wave: 'sine', freq: 960 * pMul, start: 0.075 * tMul, duration: 0.12 * tMul, envelope: { attack: 0.003, decay: 0.11 * tMul, sustain: 0, release: 0.02 }, gain: 0.85 },
      ],
    };
  }),

  // --- Retro & Video Game SFX ---
  coin: defSfx('Classic arcade coin pickup (bright B5 -> E6 square chime)', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.06);
    return {
      layers: [
        { type: 'osc', wave: 'square', pulse_width: 0.5, freq: 987.77 * pMul, start: 0, duration: 0.075 * tMul, envelope: { attack: 0.002, decay: 0.01, sustain: 0.95, release: 0.008 }, filter: { type: 'lowpass', cutoff: 7500, q: 0.7 }, gain: 0.8 },
        { type: 'osc', wave: 'square', pulse_width: 0.5, freq: 1318.51 * pMul, start: 0.075 * tMul, duration: 0.34 * tMul, envelope: { attack: 0.002, decay: 0.3 * tMul, sustain: 0.05, release: 0.04 }, filter: { type: 'lowpass', cutoff: 8200, q: 0.7 }, gain: 0.85 },
      ],
    };
  }),

  jump: defSfx('Bouncy retro game jump sweep', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.5);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'osc', wave: 'pulse', pulse_width: 0.35, freq: 190 * pMul, freq_end: 680 * pMul, sweep: 'exp', sweep_time: 0.15 * tMul, start: 0, duration: 0.17 * tMul, envelope: { attack: 0.003, decay: 0.15 * tMul, sustain: 0.1, release: 0.025 }, filter: { type: 'lowpass', cutoff: 3800, q: 0.8 }, gain: 0.85 },
      ],
    };
  }),

  powerup: defSfx('Rising arcade power-up arpeggio sweep', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
    return {
      layers: notes.map((f, i) => ({
        type: 'osc', wave: 'pulse', pulse_width: 0.4, freq: f * pMul,
        start: i * 0.055 * tMul, duration: (i === notes.length - 1 ? 0.24 : 0.065) * tMul,
        envelope: { attack: 0.002, decay: (i === notes.length - 1 ? 0.2 : 0.05) * tMul, sustain: 0.25, release: 0.03 },
        filter: { type: 'lowpass', cutoff: 6500, q: 0.7 },
        gain: 0.75,
      })),
    };
  }),

  powerdown: defSfx('Descending power-down shutoff sweep', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.0);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        { type: 'osc', wave: 'saw', freq: 720 * pMul, freq_end: 95 * pMul, sweep: 'exp', sweep_time: 0.42 * tMul, start: 0, duration: 0.45 * tMul, envelope: { attack: 0.006, decay: 0.4 * tMul, sustain: 0.05, release: 0.06 }, filter: { type: 'lowpass', cutoff: 3400, cutoff_end: 320, sweep_time: 0.42 * tMul, q: 1.4 }, gain: 0.8 },
        { type: 'osc', wave: 'sine', freq: 360 * pMul, freq_end: 55 * pMul, sweep: 'exp', sweep_time: 0.42 * tMul, start: 0, duration: 0.45 * tMul, envelope: { attack: 0.006, decay: 0.4 * tMul, sustain: 0.05, release: 0.06 }, gain: 0.45 },
      ],
    };
  }),

  level_up: defSfx('Celebratory ascending 5-note level-up fanfare', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.6);
    const tMul = sfxTimeMul(params, rng, 0.06);
    const seq = [
      { f: 523.25, at: 0, dur: 0.09 },
      { f: 659.25, at: 0.09, dur: 0.09 },
      { f: 783.99, at: 0.18, dur: 0.09 },
      { f: 987.77, at: 0.27, dur: 0.1 },
      { f: 1046.5, at: 0.37, dur: 0.42 },
    ];
    return {
      layers: [
        ...seq.map((n, i) => ({
          type: 'fm', freq: n.f * pMul, fm: { ratio: 2, index: 2.2, index_end: 0.3 },
          start: n.at * tMul, duration: n.dur * tMul,
          envelope: { attack: 0.004, decay: n.dur * 0.85 * tMul, sustain: i === 4 ? 0.25 : 0.4, release: i === 4 ? 0.22 : 0.04 },
          gain: i === 4 ? 0.85 : 0.7,
        })),
        { type: 'osc', wave: 'triangle', freq: 523.25 * pMul, start: 0.37 * tMul, duration: 0.42 * tMul, envelope: { attack: 0.01, decay: 0.36 * tMul, sustain: 0.2, release: 0.2 }, gain: 0.4 },
      ],
      effects: [{ type: 'reverb', room_size: 0.5, decay: 0.45, mix: 0.22 }],
    };
  }),

  game_over: defSfx('Descending sad 4-note game over jingle', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.6);
    const tMul = sfxTimeMul(params, rng, 0.06);
    const seq = [
      { f: 392.0, at: 0, dur: 0.2 },
      { f: 369.99, at: 0.22, dur: 0.2 },
      { f: 349.23, at: 0.44, dur: 0.2 },
      { f: 329.63, at: 0.66, dur: 0.48, end: 293.66 },
    ];
    return {
      layers: seq.map((n, i) => ({
        type: 'osc', wave: 'triangle', freq: n.f * pMul,
        freq_end: n.end ? n.end * pMul : undefined, sweep: 'lin', sweep_time: n.dur * tMul,
        start: n.at * tMul, duration: n.dur * tMul,
        envelope: { attack: 0.008, decay: n.dur * 0.7 * tMul, sustain: 0.35, release: i === 3 ? 0.2 : 0.05 },
        vibrato: i === 3 ? { rate: 6.5, depth_semitones: 0.45, delay: 0.08 } : undefined,
        filter: { type: 'lowpass', cutoff: 1800, q: 0.8 },
        gain: 0.8,
      })),
    };
  }),

  laser: defSfx('Fast sci-fi exponential pitch-drop laser zap', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 2.0);
    const tMul = sfxTimeMul(params, rng, 0.12);
    const topHz = sfxParamHz(params.freq, 1900) * pMul;
    return {
      layers: [
        { type: 'osc', wave: 'saw', freq: topHz, freq_end: Math.max(70, topHz * 0.08), sweep: 'exp', sweep_time: 0.15 * tMul, start: 0, duration: 0.18 * tMul, envelope: { attack: 0.001, decay: 0.16 * tMul, sustain: 0, release: 0.025 }, filter: { type: 'bandpass', cutoff: topHz * 1.1, cutoff_end: 260, sweep_time: 0.15 * tMul, q: 1.8 }, gain: 0.8 },
        { type: 'osc', wave: 'sine', freq: topHz * 0.9, freq_end: Math.max(60, topHz * 0.07), sweep: 'exp', sweep_time: 0.14 * tMul, start: 0, duration: 0.16 * tMul, envelope: { attack: 0.001, decay: 0.14 * tMul, sustain: 0, release: 0.02 }, gain: 0.65 },
      ],
    };
  }),

  blip_8bit: defSfx('Crisp retro 8-bit chiptune square blip', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.5);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const f = sfxParamHz(params.freq, 660) * pMul;
    return {
      layers: [
        { type: 'osc', wave: 'square', pulse_width: 0.25, freq: f, freq_end: f * 1.33, sweep: 'lin', sweep_time: 0.05 * tMul, start: 0, duration: 0.065 * tMul, envelope: { attack: 0.001, decay: 0.055 * tMul, sustain: 0, release: 0.008 }, filter: { type: 'lowpass', cutoff: 5800, q: 0.7 }, gain: 0.85 },
      ],
    };
  }),

  // --- Weapons, Impacts & Action ---
  gunshot: defSfx('Punchy pistol gunshot with muzzle crack, low thump and room tail', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 2.2);
    const tMul = sfxTimeMul(params, rng, 0.12);
    const inten = sfxIntensity(params, 0.85);
    const cutVar = 1 + (rng.nextFloat() * 2 - 1) * sfxVar(params) * 0.22;
    return {
      layers: [
        // Sharp supersonic muzzle crack
        { type: 'noise', noise: 'white', start: 0, duration: 0.065 * tMul, envelope: { attack: 0.0005, decay: 0.06 * tMul, sustain: 0, release: 0.015 }, filter: { type: 'lowpass', cutoff: clamp(10500 * cutVar, 2000, 16000), cutoff_end: 1000 * cutVar, sweep_time: 0.06 * tMul, q: 0.8 }, gain: 1.15 * inten },
        // Powder blast midrange body
        { type: 'noise', noise: 'pink', start: 0.001, duration: 0.22 * tMul, envelope: { attack: 0.001, decay: 0.2 * tMul, sustain: 0, release: 0.04 }, filter: { type: 'lowpass', cutoff: clamp(4400 * cutVar, 800, 11000), cutoff_end: 420, sweep_time: 0.2 * tMul, q: 0.7 }, gain: 1.05 * inten },
        // Barrel punch low thump
        { type: 'osc', wave: 'sine', freq: 150 * pMul, freq_end: 48 * pMul, sweep: 'exp', sweep_time: 0.028 * tMul, start: 0, duration: 0.055 * tMul, envelope: { attack: 0.0005, decay: 0.05 * tMul, sustain: 0, release: 0.012 }, gain: 0.42 * inten },
      ],
      effects: [
        { type: 'saturator', mode: 'soft_clip', drive: 2.3, tone: 0.2, mix: 0.7 },
        { type: 'reverb', room_size: 0.32, decay: 0.26, damping: 0.55, pre_delay_ms: 4, mix: 0.2 },
      ],
    };
  }),

  shotgun: defSfx('Heavy wide booming shotgun blast', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.8);
    const tMul = sfxTimeMul(params, rng, 0.1);
    const inten = sfxIntensity(params, 0.95);
    return {
      layers: [
        { type: 'noise', noise: 'white', start: 0, duration: 0.1 * tMul, envelope: { attack: 0.0005, decay: 0.095 * tMul, sustain: 0, release: 0.02 }, filter: { type: 'lowpass', cutoff: 8800, cutoff_end: 850, sweep_time: 0.095 * tMul, q: 0.8 }, pan: -0.15, gain: 1.15 * inten },
        { type: 'noise', noise: 'pink', start: 0.002, duration: 0.36 * tMul, envelope: { attack: 0.001, decay: 0.34 * tMul, sustain: 0, release: 0.08 }, filter: { type: 'lowpass', cutoff: 3800, cutoff_end: 300, sweep_time: 0.34 * tMul, q: 0.75 }, pan: 0.15, gain: 1.05 * inten },
        { type: 'noise', noise: 'brown', start: 0.005, duration: 0.42 * tMul, envelope: { attack: 0.003, decay: 0.38 * tMul, sustain: 0, release: 0.1 }, filter: { type: 'lowpass', cutoff: 950, cutoff_end: 160, sweep_time: 0.38 * tMul, q: 0.7 }, gain: 0.8 * inten },
        { type: 'osc', wave: 'sine', freq: 118 * pMul, freq_end: 36 * pMul, sweep: 'exp', sweep_time: 0.05 * tMul, start: 0, duration: 0.11 * tMul, envelope: { attack: 0.0005, decay: 0.1 * tMul, sustain: 0, release: 0.02 }, gain: 0.46 * inten },
      ],
      effects: [
        { type: 'saturator', mode: 'tube', drive: 2.6, tone: 0.1, mix: 0.75 },
        { type: 'reverb', room_size: 0.48, decay: 0.38, damping: 0.5, pre_delay_ms: 6, mix: 0.24 },
      ],
    };
  }),

  machine_gun: defSfx('Rapid 5-round automatic rifle burst', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.5);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const count = clamp(Math.round(Number(params.count) || 5), 2, 16);
    const rate = 0.085 * tMul;
    const layers = [];
    for (let i = 0; i < count; i++) {
      const jitter = (rng.nextFloat() * 2 - 1) * 0.004;
      const st = Math.max(0, i * rate + jitter);
      const cut = clamp((8800 + (rng.nextFloat() * 2 - 1) * 1400), 3000, 14000);
      layers.push({
        type: 'noise', noise: 'white', start: st, duration: 0.048 * tMul,
        envelope: { attack: 0.0005, decay: 0.045 * tMul, sustain: 0, release: 0.01 },
        filter: { type: 'lowpass', cutoff: cut, cutoff_end: 900, sweep_time: 0.045 * tMul, q: 0.9 },
        gain: 0.92 * (0.9 + rng.nextFloat() * 0.15),
      });
      layers.push({
        type: 'osc', wave: 'sine', freq: 165 * pMul * (0.95 + rng.nextFloat() * 0.1), freq_end: 48 * pMul,
        sweep: 'exp', sweep_time: 0.025 * tMul, start: st, duration: 0.055 * tMul,
        envelope: { attack: 0.0005, decay: 0.05 * tMul, sustain: 0, release: 0.01 },
        gain: 0.55,
      });
    }
    return {
      layers,
      effects: [
        { type: 'saturator', mode: 'soft_clip', drive: 2.0, tone: 0.2, mix: 0.6 },
        { type: 'reverb', room_size: 0.35, decay: 0.28, damping: 0.55, mix: 0.2 },
      ],
    };
  }),

  reload: defSfx('Mechanical magazine click-clack and slide rack', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.5);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        // Mag release click
        { type: 'noise', noise: 'white', start: 0, duration: 0.025 * tMul, envelope: { attack: 0.001, decay: 0.022 * tMul, sustain: 0, release: 0.005 }, filter: { type: 'bandpass', cutoff: 3200 * pMul, q: 4.5 }, gain: 0.7 },
        // Mag insert thump + metallic latch
        { type: 'osc', wave: 'sine', freq: 180 * pMul, freq_end: 75 * pMul, sweep: 'exp', sweep_time: 0.03 * tMul, start: 0.19 * tMul, duration: 0.05 * tMul, envelope: { attack: 0.001, decay: 0.045 * tMul, sustain: 0, release: 0.01 }, gain: 0.6 },
        { type: 'noise', noise: 'white', start: 0.2 * tMul, duration: 0.03 * tMul, envelope: { attack: 0.001, decay: 0.025 * tMul, sustain: 0, release: 0.006 }, filter: { type: 'bandpass', cutoff: 2600 * pMul, q: 5.0 }, gain: 0.85 },
        // Slide pull scrape
        { type: 'noise', noise: 'white', start: 0.42 * tMul, duration: 0.07 * tMul, envelope: { attack: 0.005, decay: 0.06 * tMul, sustain: 0.1, release: 0.015 }, filter: { type: 'bandpass', cutoff: 4200 * pMul, cutoff_end: 5800 * pMul, q: 3.5 }, gain: 0.55 },
        // Slide snap forward lock
        { type: 'fm', freq: 1450 * pMul, fm: { ratio: 2.76, index: 3.5, index_end: 0.4 }, start: 0.53 * tMul, duration: 0.045 * tMul, envelope: { attack: 0.0005, decay: 0.04 * tMul, sustain: 0, release: 0.01 }, gain: 0.65 },
        { type: 'noise', noise: 'white', start: 0.53 * tMul, duration: 0.035 * tMul, envelope: { attack: 0.0005, decay: 0.032 * tMul, sustain: 0, release: 0.008 }, filter: { type: 'bandpass', cutoff: 3800 * pMul, q: 3.2 }, gain: 0.9 },
      ],
    };
  }),

  explosion: defSfx('Cinematic booming explosion with initial crack and rolling debris', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.8);
    const tMul = sfxTimeMul(params, rng, 0.12);
    const inten = sfxIntensity(params, 0.95);
    return {
      layers: [
        // Blast front crack
        { type: 'noise', noise: 'white', start: 0, duration: 0.12 * tMul, envelope: { attack: 0.001, decay: 0.11 * tMul, sustain: 0, release: 0.03 }, filter: { type: 'lowpass', cutoff: 6200, cutoff_end: 950, sweep_time: 0.11 * tMul, q: 0.75 }, gain: 1.05 * inten },
        // Wide rolling blast cloud (stereo pair)
        { type: 'noise', noise: 'pink', start: 0.003, duration: 1.35 * tMul, envelope: { attack: 0.004, decay: 1.25 * tMul, sustain: 0, release: 0.32 }, filter: { type: 'lowpass', cutoff: 3400, cutoff_end: 280, sweep_time: 1.15 * tMul, q: 0.65 }, pan: -0.35, gain: 1.1 * inten },
        { type: 'noise', noise: 'brown', start: 0.005, duration: 1.5 * tMul, envelope: { attack: 0.008, decay: 1.4 * tMul, sustain: 0, release: 0.35 }, filter: { type: 'lowpass', cutoff: 1600, cutoff_end: 170, sweep_time: 1.3 * tMul, q: 0.65 }, pan: 0.35, gain: 1.0 * inten },
        // Sub-bass shockwave thump
        { type: 'osc', wave: 'sine', freq: 88 * pMul, freq_end: 28 * pMul, sweep: 'exp', sweep_time: 0.22 * tMul, start: 0, duration: 0.42 * tMul, envelope: { attack: 0.002, decay: 0.38 * tMul, sustain: 0, release: 0.08 }, gain: 0.45 * inten },
      ],
      effects: [
        { type: 'saturator', mode: 'tube', drive: 2.4, tone: -0.2, mix: 0.75 },
        { type: 'reverb', room_size: 0.72, decay: 0.58, damping: 0.62, pre_delay_ms: 8, mix: 0.28 },
      ],
    };
  }),

  punch: defSfx('Meaty visceral body punch impact', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 2.0);
    const tMul = sfxTimeMul(params, rng, 0.1);
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq: 155 * pMul, freq_end: 42 * pMul, sweep: 'exp', sweep_time: 0.045 * tMul, start: 0, duration: 0.14 * tMul, envelope: { attack: 0.001, decay: 0.12 * tMul, sustain: 0, release: 0.02 }, gain: 0.95 },
        { type: 'noise', noise: 'pink', start: 0, duration: 0.075 * tMul, envelope: { attack: 0.001, decay: 0.07 * tMul, sustain: 0, release: 0.015 }, filter: { type: 'bandpass', cutoff: 650 * pMul, q: 1.1 }, gain: 0.85 },
        { type: 'noise', noise: 'white', start: 0, duration: 0.025 * tMul, envelope: { attack: 0.0005, decay: 0.022 * tMul, sustain: 0, release: 0.005 }, filter: { type: 'lowpass', cutoff: 3200, cutoff_end: 700, q: 0.8 }, gain: 0.55 },
      ],
      effects: [{ type: 'saturator', mode: 'soft_clip', drive: 1.9, tone: -0.2, mix: 0.65 }],
    };
  }),

  hit: defSfx('Snappy game damage impact smack', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 2.2);
    const tMul = sfxTimeMul(params, rng, 0.1);
    return {
      layers: [
        { type: 'noise', noise: 'white', start: 0, duration: 0.055 * tMul, envelope: { attack: 0.0005, decay: 0.05 * tMul, sustain: 0, release: 0.012 }, filter: { type: 'lowpass', cutoff: 4800 * pMul, cutoff_end: 650, sweep_time: 0.05 * tMul, q: 1.0 }, gain: 0.95 },
        { type: 'osc', wave: 'triangle', freq: 230 * pMul, freq_end: 68 * pMul, sweep: 'exp', sweep_time: 0.04 * tMul, start: 0, duration: 0.095 * tMul, envelope: { attack: 0.001, decay: 0.085 * tMul, sustain: 0, release: 0.015 }, gain: 0.78 },
      ],
      effects: [{ type: 'saturator', mode: 'tanh', drive: 1.8, tone: 0.1, mix: 0.5 }],
    };
  }),

  whoosh: defSfx('Airy sweeping Doppler whoosh transition', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.5);
    const tMul = sfxTimeMul(params, rng, 0.1);
    const dur = clamp((Number(params.duration) || 0.48) * tMul, 0.15, 3);
    return {
      layers: [
        { type: 'noise', noise: 'pink', start: 0, duration: dur * 0.55, envelope: { attack: dur * 0.45, decay: dur * 0.12, sustain: 0.2, release: dur * 0.35 }, filter: { type: 'bandpass', cutoff: 240 * pMul, cutoff_end: 1900 * pMul, sweep: 'exp', sweep_time: dur * 0.52, q: 1.8 }, pan: -0.35, gain: 0.85 },
        { type: 'noise', noise: 'white', start: dur * 0.25, duration: dur * 0.55, envelope: { attack: dur * 0.18, decay: dur * 0.4, sustain: 0, release: dur * 0.2 }, filter: { type: 'bandpass', cutoff: 1850 * pMul, cutoff_end: 260 * pMul, sweep: 'exp', sweep_time: dur * 0.55, q: 1.6 }, pan: 0.35, gain: 0.85 },
      ],
    };
  }),

  // --- Foley & Real-World ---
  footstep: defSfx('Dry heel-toe footstep scuff and thud', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 2.5);
    const tMul = sfxTimeMul(params, rng, 0.12);
    return {
      layers: [
        { type: 'osc', wave: 'sine', freq: 115 * pMul, freq_end: 48 * pMul, sweep: 'exp', sweep_time: 0.03 * tMul, start: 0, duration: 0.055 * tMul, envelope: { attack: 0.002, decay: 0.05 * tMul, sustain: 0, release: 0.01 }, gain: 0.72 },
        { type: 'noise', noise: 'pink', start: 0.005 * tMul, duration: 0.065 * tMul, envelope: { attack: 0.004, decay: 0.055 * tMul, sustain: 0, release: 0.015 }, filter: { type: 'bandpass', cutoff: 950 * pMul, q: 1.4 }, gain: 0.85 },
      ],
    };
  }),

  door_knock: defSfx('Three hollow wooden door knocks', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.5);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const layers = [];
    for (let i = 0; i < 3; i++) {
      const st = i * 0.19 * tMul + (i > 0 ? (rng.nextFloat() * 2 - 1) * 0.008 : 0);
      const pv = pMul * (0.97 + rng.nextFloat() * 0.06);
      layers.push({
        type: 'osc', wave: 'sine', freq: 245 * pv, freq_end: 135 * pv, sweep: 'exp', sweep_time: 0.025 * tMul,
        start: st, duration: 0.065 * tMul,
        envelope: { attack: 0.001, decay: 0.06 * tMul, sustain: 0, release: 0.012 },
        gain: i === 0 ? 0.85 : 0.78,
      });
      layers.push({
        type: 'noise', noise: 'pink', start: st, duration: 0.04 * tMul,
        envelope: { attack: 0.0005, decay: 0.035 * tMul, sustain: 0, release: 0.01 },
        filter: { type: 'bandpass', cutoff: 520 * pv, q: 3.5 },
        gain: 0.75,
      });
    }
    return {
      layers,
      effects: [{ type: 'reverb', room_size: 0.3, decay: 0.25, damping: 0.6, mix: 0.2 }],
    };
  }),

  heartbeat: defSfx('Deep lub-dub heartbeat double pulse', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.06);
    const layers = [];
    for (let beat = 0; beat < 2; beat++) {
      const base = beat * 0.85 * tMul;
      // Lub
      layers.push({
        type: 'osc', wave: 'sine', freq: 62 * pMul, freq_end: 34 * pMul, sweep: 'exp', sweep_time: 0.09 * tMul,
        start: base, duration: 0.16 * tMul,
        envelope: { attack: 0.012, decay: 0.13 * tMul, sustain: 0, release: 0.03 },
        filter: { type: 'lowpass', cutoff: 140, q: 0.8 }, gain: 0.95,
      });
      // Dub
      layers.push({
        type: 'osc', wave: 'sine', freq: 76 * pMul, freq_end: 40 * pMul, sweep: 'exp', sweep_time: 0.075 * tMul,
        start: base + 0.22 * tMul, duration: 0.13 * tMul,
        envelope: { attack: 0.01, decay: 0.11 * tMul, sustain: 0, release: 0.025 },
        filter: { type: 'lowpass', cutoff: 170, q: 0.8 }, gain: 0.78,
      });
    }
    return { layers };
  }),

  typing: defSfx('Short burst of crisp mechanical keyboard keystrokes', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 2.0);
    const tMul = sfxTimeMul(params, rng, 0.1);
    const count = clamp(Math.round(Number(params.count) || 6), 2, 24);
    const layers = [];
    let cursor = 0;
    for (let i = 0; i < count; i++) {
      const pv = pMul * (0.85 + rng.nextFloat() * 0.32);
      layers.push({
        type: 'noise', noise: 'white', start: cursor, duration: 0.016 * tMul,
        envelope: { attack: 0.0005, decay: 0.014 * tMul, sustain: 0, release: 0.004 },
        filter: { type: 'bandpass', cutoff: 3800 * pv, q: 2.5 },
        pan: (rng.nextFloat() * 2 - 1) * 0.25,
        gain: 0.72 + rng.nextFloat() * 0.25,
      });
      layers.push({
        type: 'osc', wave: 'triangle', freq: 1150 * pv, freq_end: 500 * pv, sweep: 'exp', sweep_time: 0.01 * tMul,
        start: cursor, duration: 0.018 * tMul,
        envelope: { attack: 0.0005, decay: 0.016 * tMul, sustain: 0, release: 0.004 },
        gain: 0.38,
      });
      cursor += (0.075 + rng.nextFloat() * 0.055) * tMul;
    }
    return { layers };
  }),

  camera_shutter: defSfx('Authentic mechanical SLR camera shutter snap', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.5);
    const tMul = sfxTimeMul(params, rng, 0.08);
    return {
      layers: [
        // Mirror flip up
        { type: 'noise', noise: 'white', start: 0, duration: 0.02 * tMul, envelope: { attack: 0.0005, decay: 0.018 * tMul, sustain: 0, release: 0.005 }, filter: { type: 'bandpass', cutoff: 2200 * pMul, q: 2.4 }, gain: 0.75 },
        // Curtain snap
        { type: 'noise', noise: 'white', start: 0.024 * tMul, duration: 0.032 * tMul, envelope: { attack: 0.0005, decay: 0.028 * tMul, sustain: 0, release: 0.008 }, filter: { type: 'highpass', cutoff: 2800 * pMul, q: 1.5 }, gain: 0.95 },
        // Mirror return click
        { type: 'noise', noise: 'pink', start: 0.09 * tMul, duration: 0.028 * tMul, envelope: { attack: 0.001, decay: 0.025 * tMul, sustain: 0, release: 0.006 }, filter: { type: 'bandpass', cutoff: 1700 * pMul, q: 2.2 }, gain: 0.65 },
        { type: 'osc', wave: 'sine', freq: 420 * pMul, freq_end: 180 * pMul, sweep: 'exp', sweep_time: 0.018 * tMul, start: 0.09 * tMul, duration: 0.025 * tMul, envelope: { attack: 0.001, decay: 0.022 * tMul, sustain: 0, release: 0.005 }, gain: 0.38 },
      ],
    };
  }),

  ding: defSfx('Clear metallic desk or elevator bell ding', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.0);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const base = sfxParamHz(params.freq, 1046.5) * pMul;
    return {
      layers: [
        { type: 'fm', freq: base, fm: { ratio: 2.756, index: 0.95, index_end: 0.05 }, start: 0, duration: 1.0 * tMul, envelope: { attack: 0.001, decay: 0.95 * tMul, sustain: 0, release: 0.2 }, gain: 0.85 },
        { type: 'osc', wave: 'sine', freq: base * 2, start: 0, duration: 0.45 * tMul, envelope: { attack: 0.001, decay: 0.42 * tMul, sustain: 0, release: 0.08 }, gain: 0.2 },
      ],
    };
  }),

  // --- Ambiences & Continuous Textures ---
  rain: defSfx('Steady stereo rainfall ambience bed', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const dur = clamp(Number(params.duration) || 3.0, 0.5, 60);
    const pMul = sfxPitchMul(params, rng, 0.6);
    const fade = Math.min(0.25, dur * 0.15);
    return {
      duration: dur,
      fade_in: fade,
      fade_out: fade,
      layers: [
        // Stereo decorrelated pink rain sheet
        { type: 'noise', noise: 'pink', start: 0, duration: dur, envelope: { attack: 0.01, decay: 0, sustain: 1, release: 0.02 }, filter: { type: 'bandpass', cutoff: 1750 * pMul, q: 0.55 }, pan: -0.65, gain: 0.85 },
        { type: 'noise', noise: 'pink', start: 0, duration: dur, envelope: { attack: 0.01, decay: 0, sustain: 1, release: 0.02 }, filter: { type: 'bandpass', cutoff: 1950 * pMul, q: 0.55 }, pan: 0.65, gain: 0.85 },
        // Soft high shimmer of fine raindrops
        { type: 'noise', noise: 'white', start: 0, duration: dur, envelope: { attack: 0.01, decay: 0, sustain: 1, release: 0.02 }, filter: { type: 'lowpass', cutoff: 4200 * pMul, q: 0.6 }, pan: 0, gain: 0.28 },
      ],
    };
  }),

  wind: defSfx('Howling stereo outdoor wind ambience', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const dur = clamp(Number(params.duration) || 3.0, 0.5, 60);
    const pMul = sfxPitchMul(params, rng, 1.0);
    const fade = Math.min(0.35, dur * 0.18);
    return {
      duration: dur,
      fade_in: fade,
      fade_out: fade,
      layers: [
        { type: 'noise', noise: 'pink', start: 0, duration: dur, envelope: { attack: 0.02, decay: 0, sustain: 1, release: 0.05 }, filter: { type: 'bandpass', cutoff: 340 * pMul, cutoff_end: 780 * pMul, sweep: 'exp', sweep_time: dur, q: 1.8 }, pan: -0.5, gain: 0.82 },
        { type: 'noise', noise: 'brown', start: 0, duration: dur, envelope: { attack: 0.02, decay: 0, sustain: 1, release: 0.05 }, filter: { type: 'bandpass', cutoff: 620 * pMul, cutoff_end: 280 * pMul, sweep: 'exp', sweep_time: dur, q: 1.5 }, pan: 0.5, gain: 0.85 },
      ],
    };
  }),

  engine_hum: defSfx('Steady mechanical engine idle rumble', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const dur = clamp(Number(params.duration) || 2.0, 0.4, 60);
    const base = sfxParamHz(params.freq, 58) * sfxPitchMul(params, rng, 1.0);
    const fade = Math.min(0.18, dur * 0.15);
    return {
      duration: dur,
      fade_in: fade,
      fade_out: fade,
      layers: [
        { type: 'osc', wave: 'saw', freq: base, start: 0, duration: dur, envelope: { attack: 0.02, decay: 0, sustain: 1, release: 0.03 }, filter: { type: 'lowpass', cutoff: base * 4.5, q: 1.2 }, tremolo: { rate: 14, depth: 0.12 }, gain: 0.72 },
        { type: 'osc', wave: 'pulse', pulse_width: 0.35, freq: base * 1.5, start: 0, duration: dur, envelope: { attack: 0.02, decay: 0, sustain: 1, release: 0.03 }, filter: { type: 'lowpass', cutoff: base * 3.8, q: 0.9 }, gain: 0.35 },
        { type: 'noise', noise: 'brown', start: 0, duration: dur, envelope: { attack: 0.02, decay: 0, sustain: 1, release: 0.03 }, filter: { type: 'lowpass', cutoff: 260, q: 0.7 }, gain: 0.45 },
      ],
      effects: [{ type: 'saturator', mode: 'tanh', drive: 1.5, tone: -0.35, mix: 0.5 }],
    };
  }),

  // --- Percussion & Extra Cinematic SFX ---
  drum_roll: defSfx('Crescendoing snare drum roll into a final crash accent', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const tMul = sfxTimeMul(params, rng, 0.06);
    const hits = 18;
    const totalRoll = 1.25 * tMul;
    const layers = [];
    for (let i = 0; i < hits; i++) {
      const frac = i / hits;
      const st = frac * totalRoll;
      const gain = 0.25 + 0.65 * frac * frac;
      layers.push({
        type: 'drum',
        drum: { kind: 'snare', tune: (rng.nextFloat() * 2 - 1) * 0.8, decay: 0.32, tone: 0.45 + frac * 0.15, snap: 0.72 },
        start: st,
        pan: (i % 2 === 0 ? -0.15 : 0.15),
        gain,
      });
    }
    layers.push({ type: 'drum', drum: { kind: 'snare', decay: 0.8, tone: 0.5, snap: 0.85 }, start: totalRoll + 0.03 * tMul, gain: 0.95 });
    layers.push({ type: 'drum', drum: { kind: 'crash', decay: 0.55, tone: 0.4 }, start: totalRoll + 0.03 * tMul, gain: 0.65 });
    return {
      layers,
      effects: [{ type: 'reverb', room_size: 0.4, decay: 0.32, damping: 0.52, mix: 0.2 }],
    };
  }),

  siren: defSfx('Wailing emergency siren sweeping up and down', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 0.8);
    const tMul = sfxTimeMul(params, rng, 0.06);
    return {
      layers: [
        { type: 'osc', wave: 'triangle', freq: 580 * pMul, freq_end: 1180 * pMul, sweep: 'exp', sweep_time: 0.7 * tMul, start: 0, duration: 0.72 * tMul, envelope: { attack: 0.04, decay: 0, sustain: 1, release: 0.04 }, gain: 0.85 },
        { type: 'osc', wave: 'triangle', freq: 1180 * pMul, freq_end: 580 * pMul, sweep: 'exp', sweep_time: 0.7 * tMul, start: 0.7 * tMul, duration: 0.72 * tMul, envelope: { attack: 0.02, decay: 0, sustain: 1, release: 0.06 }, gain: 0.85 },
      ],
      effects: [{ type: 'reverb', room_size: 0.55, decay: 0.45, mix: 0.2 }],
    };
  }),

  splash: defSfx('Water splash with bright spray and bubble pops', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.8);
    const tMul = sfxTimeMul(params, rng, 0.1);
    return {
      layers: [
        { type: 'noise', noise: 'white', start: 0, duration: 0.42 * tMul, envelope: { attack: 0.005, decay: 0.38 * tMul, sustain: 0, release: 0.08 }, filter: { type: 'bandpass', cutoff: 2600 * pMul, cutoff_end: 750 * pMul, sweep_time: 0.4 * tMul, q: 0.9 }, pan: -0.25, gain: 0.88 },
        { type: 'noise', noise: 'pink', start: 0.02 * tMul, duration: 0.5 * tMul, envelope: { attack: 0.015, decay: 0.45 * tMul, sustain: 0, release: 0.1 }, filter: { type: 'lowpass', cutoff: 3400 * pMul, cutoff_end: 550 * pMul, sweep_time: 0.45 * tMul, q: 0.8 }, pan: 0.25, gain: 0.8 },
        { type: 'osc', wave: 'sine', freq: 240 * pMul, freq_end: 620 * pMul, sweep: 'exp', sweep_time: 0.06 * tMul, start: 0.06 * tMul, duration: 0.08 * tMul, envelope: { attack: 0.004, decay: 0.07 * tMul, sustain: 0, release: 0.01 }, gain: 0.35 },
        { type: 'osc', wave: 'sine', freq: 310 * pMul, freq_end: 780 * pMul, sweep: 'exp', sweep_time: 0.05 * tMul, start: 0.14 * tMul, duration: 0.07 * tMul, envelope: { attack: 0.004, decay: 0.06 * tMul, sustain: 0, release: 0.01 }, gain: 0.3 },
      ],
    };
  }),

  magic: defSfx('Sparkling shimmering spell or fairy chime', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const pMul = sfxPitchMul(params, rng, 1.0);
    const tMul = sfxTimeMul(params, rng, 0.08);
    const notes = [1046.5, 1318.51, 1567.98, 1975.53, 2093.0, 2637.02];
    return {
      layers: [
        ...notes.map((f, i) => ({
          type: 'fm', freq: f * pMul, fm: { ratio: 3.0, index: 0.9, index_end: 0.05 },
          start: i * 0.055 * tMul, duration: 0.38 * tMul,
          envelope: { attack: 0.005, decay: 0.34 * tMul, sustain: 0.02, release: 0.18 },
          pan: (i / (notes.length - 1)) * 1.2 - 0.6, gain: 0.62,
        })),
        { type: 'noise', noise: 'white', start: 0.02 * tMul, duration: 0.42 * tMul, envelope: { attack: 0.06, decay: 0.34 * tMul, sustain: 0, release: 0.1 }, filter: { type: 'bandpass', cutoff: 5200, q: 1.4 }, gain: 0.16 },
      ],
      effects: [{ type: 'reverb', room_size: 0.65, decay: 0.55, damping: 0.38, mix: 0.32 }],
    };
  }),

  applause: defSfx('Stereo crowd applause clapping burst', (params = {}, rawRng) => {
    const rng = sfxRng(rawRng);
    const dur = clamp(Number(params.duration) || 1.8, 0.5, 15);
    const claps = Math.min(36, Math.max(12, Math.round(dur * 16)));
    const layers = [
      { type: 'noise', noise: 'pink', start: 0, duration: dur, envelope: { attack: 0.15, decay: 0.3, sustain: 0.75, release: 0.35 }, filter: { type: 'bandpass', cutoff: 1450, q: 0.85 }, pan: -0.4, gain: 0.45 },
      { type: 'noise', noise: 'pink', start: 0, duration: dur, envelope: { attack: 0.15, decay: 0.3, sustain: 0.75, release: 0.35 }, filter: { type: 'bandpass', cutoff: 1650, q: 0.85 }, pan: 0.4, gain: 0.45 },
    ];
    for (let i = 0; i < claps; i++) {
      const st = rng.nextFloat() * Math.max(0.1, dur - 0.18);
      layers.push({
        type: 'noise', noise: 'white', start: st, duration: 0.045,
        envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 },
        filter: { type: 'bandpass', cutoff: 1100 + rng.nextFloat() * 1400, q: 1.6 },
        pan: rng.nextFloat() * 1.6 - 0.8,
        gain: 0.38 + rng.nextFloat() * 0.32,
      });
    }
    return {
      layers,
      effects: [{ type: 'reverb', room_size: 0.55, decay: 0.42, damping: 0.5, mix: 0.25 }],
    };
  }),
};

// Musical instruments for tracks (porting 4P Studio presets + classic staples).
export const INSTRUMENTS = {
  piano: {
    description: 'Bright percussive acoustic-style FM piano',
    engine: 'fm',
    carrierRatio: 1, modulatorRatio: 1, modIndex: 2.4, feedback: 0.18,
    modEnvelope: { delay: 0, attack: 0.002, hold: 0, decay: 0.45, sustain: 0.08, release: 0.18 },
    ampEnvelope: { delay: 0, attack: 0.003, hold: 0, decay: 1.1, sustain: 0.18, release: 0.28 },
    filterMode: 'lowpass', filterCutoff: 7500, filterResonance: 0.08, gain: 0.42,
  },
  epiano: {
    description: 'Electric tine piano ported from 4P Studio (fm-epiano)',
    engine: 'fm',
    carrierRatio: 1, modulatorRatio: 14, modIndex: 1.4, feedback: 0.05,
    modEnvelope: { delay: 0, attack: 0.002, hold: 0, decay: 0.14, sustain: 0.06, release: 0.15 },
    ampEnvelope: { delay: 0, attack: 0.004, hold: 0, decay: 0.85, sustain: 0.45, release: 0.35 },
    filterMode: 'lowpass', filterCutoff: 8500, filterResonance: 0.1, gain: 0.42,
  },
  pluck: {
    description: 'Crisp glassy FM pluck ported from 4P Studio (fm-glass-pluck)',
    engine: 'fm',
    carrierRatio: 1, modulatorRatio: 2, modIndex: 3.2, feedback: 0.15,
    modEnvelope: { delay: 0, attack: 0.002, hold: 0, decay: 0.22, sustain: 0.1, release: 0.12 },
    ampEnvelope: { delay: 0, attack: 0.002, hold: 0, decay: 0.28, sustain: 0.15, release: 0.22 },
    filterMode: 'lowpass', filterCutoff: 9800, filterResonance: 0.18, gain: 0.4,
  },
  guitar: {
    description: 'Acoustic plucked string (Karplus-Strong waveguide)',
    engine: 'pluck',
    damping: 0.32, brightness: 0.75, decay: 0.9965, release: 0.18, gain: 0.6,
  },
  bass: {
    description: 'Warm analog subtractive bass ported from 4P Studio (bass_3x)',
    engine: '3xosc',
    oscs: [
      { waveform: 'sine', coarse: 0, fine: 0, phase: 0, stereoDetune: 0 },
      { waveform: 'analog_saw', coarse: 0, fine: 5, phase: 0.1, stereoDetune: 2 },
      { waveform: 'triangle', coarse: 12, fine: -4, phase: 0, stereoDetune: 0 },
    ],
    osc2Mix: 0.45, osc3Mix: 0.2, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 920, filterResonance: 0.25,
    envelope: { delay: 0, attack: 0.004, hold: 0.02, decay: 0.35, sustain: 0.72, release: 0.12 },
    gain: 0.45,
  },
  sub_bass: {
    description: 'Deep 808 sub bass ported from 4P Studio (3xosc-sub808)',
    engine: '3xosc',
    oscs: [
      { waveform: 'sine', coarse: 0, fine: 0, phase: 0, stereoDetune: 0 },
      { waveform: 'triangle', coarse: 0, fine: 3, phase: 0, stereoDetune: 1 },
      { waveform: 'analog_saw', coarse: 12, fine: 0, phase: 0, stereoDetune: 0 },
    ],
    osc2Mix: 0.35, osc3Mix: 0.12, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 480, filterResonance: 0.2,
    envelope: { delay: 0, attack: 0.003, hold: 0.02, decay: 0.65, sustain: 0.45, release: 0.22 },
    gain: 0.5,
  },
  acid_bass: {
    description: 'Resonant acid squelch bass ported from 4P Studio (3xosc-acid)',
    engine: '3xosc',
    oscs: [
      { waveform: 'square', coarse: 0, fine: 0, phase: 0, stereoDetune: 0 },
      { waveform: 'saw', coarse: -12, fine: 4, phase: 0.2, stereoDetune: 3 },
      { waveform: 'noise', coarse: 0, fine: 0, phase: 0, stereoDetune: 0 },
    ],
    osc2Mix: 0.5, osc3Mix: 0.04, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 1150, filterResonance: 0.68,
    envelope: { delay: 0, attack: 0.002, hold: 0, decay: 0.22, sustain: 0.35, release: 0.09 },
    gain: 0.4,
  },
  lead: {
    description: 'Bright stereo supersaw lead ported from 4P Studio (3xosc-supersaw)',
    engine: '3xosc',
    oscs: [
      { waveform: 'saw', coarse: 0, fine: 0, phase: 0, stereoDetune: 6 },
      { waveform: 'saw', coarse: 0, fine: 7, phase: 0.25, stereoDetune: 10 },
      { waveform: 'sine', coarse: -12, fine: 0, phase: 0, stereoDetune: 0 },
    ],
    osc2Mix: 0.55, osc3Mix: 0.3, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 6500, filterResonance: 0.2,
    envelope: { delay: 0, attack: 0.005, hold: 0, decay: 0.25, sustain: 0.75, release: 0.16 },
    gain: 0.38,
  },
  square_lead: {
    description: 'Punchy detuned square synth lead',
    engine: '3xosc',
    oscs: [
      { waveform: 'square', coarse: 0, fine: 0, phase: 0, stereoDetune: 5, pulseWidth: 0.5 },
      { waveform: 'square', coarse: 0, fine: 6, phase: 0.2, stereoDetune: 8, pulseWidth: 0.35 },
      { waveform: 'triangle', coarse: -12, fine: 0, phase: 0, stereoDetune: 0 },
    ],
    osc2Mix: 0.5, osc3Mix: 0.25, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 5200, filterResonance: 0.18,
    envelope: { delay: 0, attack: 0.004, hold: 0, decay: 0.22, sustain: 0.72, release: 0.14 },
    gain: 0.36,
  },
  pad: {
    description: 'Lush warm stereo chord pad ported from 4P Studio (warm_pad)',
    engine: '3xosc',
    oscs: [
      { waveform: 'analog_saw', coarse: 0, fine: -8, phase: 0, stereoDetune: 16 },
      { waveform: 'saw', coarse: 0, fine: 8, phase: 0.33, stereoDetune: 19 },
      { waveform: 'triangle', coarse: 12, fine: 0, phase: 0.5, stereoDetune: 8 },
    ],
    osc2Mix: 0.85, osc3Mix: 0.4, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 2600, filterResonance: 0.22,
    envelope: { delay: 0, attack: 0.18, hold: 0.05, decay: 0.5, sustain: 0.78, release: 0.55 },
    gain: 0.32,
  },
  strings: {
    description: 'Ensemble synthetic strings with slow swell',
    engine: '3xosc',
    oscs: [
      { waveform: 'saw', coarse: 0, fine: -10, phase: 0, stereoDetune: 18 },
      { waveform: 'saw', coarse: 0, fine: 10, phase: 0.4, stereoDetune: 22 },
      { waveform: 'analog_saw', coarse: 12, fine: 3, phase: 0.2, stereoDetune: 14 },
    ],
    osc2Mix: 0.9, osc3Mix: 0.35, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 4200, filterResonance: 0.12,
    envelope: { delay: 0, attack: 0.22, hold: 0, decay: 0.4, sustain: 0.82, release: 0.5 },
    gain: 0.3,
  },
  bell: {
    description: 'Bright metallic FM tubular bell',
    engine: 'fm',
    carrierRatio: 1, modulatorRatio: 3.5, modIndex: 4.2, feedback: 0.1,
    modEnvelope: { delay: 0, attack: 0.001, hold: 0, decay: 0.75, sustain: 0.05, release: 0.3 },
    ampEnvelope: { delay: 0, attack: 0.002, hold: 0, decay: 1.4, sustain: 0.05, release: 0.45 },
    filterMode: 'lowpass', filterCutoff: 14000, filterResonance: 0.08, gain: 0.36,
  },
  organ: {
    description: 'Drawbar-style harmonic sine organ',
    engine: '3xosc',
    oscs: [
      { waveform: 'sine', coarse: 0, fine: 0, phase: 0, stereoDetune: 2 },
      { waveform: 'sine', coarse: 12, fine: 0, phase: 0, stereoDetune: 4 },
      { waveform: 'sine', coarse: 19, fine: 0, phase: 0, stereoDetune: 4 },
    ],
    osc2Mix: 0.55, osc3Mix: 0.35, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 10000, filterResonance: 0.05,
    envelope: { delay: 0, attack: 0.008, hold: 0, decay: 0.05, sustain: 0.95, release: 0.06 },
    gain: 0.42,
  },
  chip: {
    description: 'Retro 8-bit chiptune square wave',
    engine: '3xosc',
    oscs: [
      { waveform: 'square', coarse: 0, fine: 0, phase: 0, stereoDetune: 0, pulseWidth: 0.25 },
      { waveform: 'square', coarse: 0, fine: 0, phase: 0, stereoDetune: 0, pulseWidth: 0.5 },
      { waveform: 'sine', coarse: 0, fine: 0, phase: 0, stereoDetune: 0 },
    ],
    osc2Mix: 0, osc3Mix: 0, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 14000, filterResonance: 0,
    envelope: { delay: 0, attack: 0.002, hold: 0, decay: 0.14, sustain: 0.65, release: 0.04 },
    gain: 0.36,
  },
  chip_tri: {
    description: 'Retro 8-bit NES triangle bass',
    engine: '3xosc',
    oscs: [
      { waveform: 'triangle', coarse: 0, fine: 0, phase: 0, stereoDetune: 0 },
      { waveform: 'sine', coarse: 0, fine: 0, phase: 0, stereoDetune: 0 },
      { waveform: 'sine', coarse: 0, fine: 0, phase: 0, stereoDetune: 0 },
    ],
    osc2Mix: 0, osc3Mix: 0, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 12000, filterResonance: 0,
    envelope: { delay: 0, attack: 0.002, hold: 0, decay: 0.05, sustain: 0.95, release: 0.03 },
    gain: 0.45,
  },
  brass: {
    description: 'Warm analog synth brass stab and swell',
    engine: '3xosc',
    oscs: [
      { waveform: 'analog_saw', coarse: 0, fine: -4, phase: 0, stereoDetune: 8 },
      { waveform: 'saw', coarse: 0, fine: 5, phase: 0.15, stereoDetune: 10 },
      { waveform: 'saw', coarse: -12, fine: 0, phase: 0, stereoDetune: 4 },
    ],
    osc2Mix: 0.8, osc3Mix: 0.3, amOsc3: false,
    filterMode: 'lowpass', filterCutoff: 2800, filterResonance: 0.25,
    envelope: { delay: 0, attack: 0.055, hold: 0.02, decay: 0.3, sustain: 0.72, release: 0.16 },
    gain: 0.36,
  },
  marimba: {
    description: 'Warm wooden mallet marimba (FM)',
    engine: 'fm',
    carrierRatio: 1, modulatorRatio: 4, modIndex: 1.8, feedback: 0.05,
    modEnvelope: { delay: 0, attack: 0.001, hold: 0, decay: 0.06, sustain: 0, release: 0.05 },
    ampEnvelope: { delay: 0, attack: 0.002, hold: 0, decay: 0.32, sustain: 0, release: 0.12 },
    filterMode: 'lowpass', filterCutoff: 4500, filterResonance: 0.1, gain: 0.48,
  },
  kalimba: {
    description: 'Bright metallic thumb-piano kalimba pluck',
    engine: 'pluck',
    damping: 0.18, brightness: 0.88, decay: 0.994, release: 0.14, gain: 0.58,
  },
};

export const INSTRUMENT_ALIASES = {
  supersaw: 'lead',
  synth: 'lead',
  sub808: 'sub_bass',
  '808': 'sub_bass',
  sub: 'sub_bass',
  '8bit': 'chip',
  chiptune: 'chip',
  keys: 'epiano',
  electric_piano: 'epiano',
  rhodes: 'epiano',
  glass_pluck: 'pluck',
  warm_pad: 'pad',
  chords: 'pad',
  acoustic_guitar: 'guitar',
  mallet: 'marimba',
  acid: 'acid_bass',
};

export function resolveInstrumentPreset(name) {
  const key = String(name || 'lead').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const canon = Object.hasOwn(INSTRUMENT_ALIASES, key) ? INSTRUMENT_ALIASES[key] : key;
  return Object.hasOwn(INSTRUMENTS, canon) ? INSTRUMENTS[canon] : null;
}

export function listPresets() {
  const pairs = (obj) => Object.entries(obj).map(([name, v]) => ({ name, description: typeof v === 'string' ? v : (v?.description || '') }));
  return {
    sfx: Object.entries(SFX).map(([name, fn]) => ({ name, description: fn.description || '' })),
    // The original synth patches first (family "classic"), then the modelled instruments by family.
    instruments: [
      ...Object.entries(INSTRUMENTS).map(([name, cfg]) => ({ name, description: cfg.description || '', family: 'classic' })),
      ...Object.entries(MODEL_INSTRUMENTS).map(([name, cfg]) => ({ name, description: cfg.description || '', family: cfg.family || 'other' })),
    ],
    families: pairs(MODEL_FAMILIES),
    articulations: pairs(ARTICULATIONS),
    tunings: pairs(TUNINGS),
    spaces: pairs(SPACE_KINDS),
    materials: pairs(MATERIALS),
    characters: pairs(CHARACTERS),
    recipes: Object.entries(SOUND_RECIPES).map(([name, r]) => ({ name, description: r.description || '', spec: r.spec_hint || null })),
  };
}
