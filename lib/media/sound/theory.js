// Music theory utilities ported from 4P Studio (crates/daw-core/src/theory.rs).
// Pure JS with no Node imports so it bundles cleanly into browser pages.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  natural_minor: [0, 2, 3, 5, 7, 8, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  melodic_minor: [0, 2, 3, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  pentatonic_major: [0, 2, 4, 7, 9],
  pentatonic_minor: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

// Base chord interval tables (semitones above root).
export const CHORD_INTERVALS = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dom7: [0, 4, 7, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  aug: [0, 4, 8],
  aug7: [0, 4, 8, 10],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '69': [0, 4, 7, 9, 14],
  mmaj7: [0, 3, 7, 11],
  '7sus4': [0, 5, 7, 10],
  '7sus2': [0, 2, 7, 10],
  '9': [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  min9: [0, 3, 7, 10, 14],
  '9sus4': [0, 5, 7, 10, 14],
  '11': [0, 4, 7, 10, 14, 17],
  min11: [0, 3, 7, 10, 14, 17],
  maj11: [0, 4, 7, 11, 14, 17],
  '13': [0, 4, 7, 10, 14, 21],
  min13: [0, 3, 7, 10, 14, 21],
  maj13: [0, 4, 7, 11, 14, 21],
};

// Exact quality symbol aliases (case-sensitive check runs before case-insensitive fallback
// so 'M7' = maj7 and 'm7' = min7 never collide).
const CHORD_QUALITY_CASE_SENSITIVE = {
  '': 'maj',
  M: 'maj',
  maj: 'maj',
  m: 'min',
  min: 'min',
  '-': 'min',
  M7: 'maj7',
  maj7: 'maj7',
  'Δ': 'maj7',
  'Δ7': 'maj7',
  m7: 'min7',
  min7: 'min7',
  '-7': 'min7',
  '7': 'dom7',
  dom7: 'dom7',
  M9: 'maj9',
  maj9: 'maj9',
  m9: 'min9',
  min9: 'min9',
  '-9': 'min9',
  '9': '9',
  M11: 'maj11',
  maj11: 'maj11',
  m11: 'min11',
  min11: 'min11',
  '-11': 'min11',
  '11': '11',
  M13: 'maj13',
  maj13: 'maj13',
  m13: 'min13',
  min13: 'min13',
  '-13': 'min13',
  '13': '13',
  mM7: 'mmaj7',
  mmaj7: 'mmaj7',
  'm(maj7)': 'mmaj7',
  'm(M7)': 'mmaj7',
  '-M7': 'mmaj7',
  minmaj7: 'mmaj7',
  m6: 'm6',
  min6: 'm6',
  '-6': 'm6',
  M6: '6',
  '6': '6',
  '6/9': '69',
  '69': '69',
  '5': '5',
  sus2: 'sus2',
  sus4: 'sus4',
  sus: 'sus4',
  '7sus4': '7sus4',
  '7sus': '7sus4',
  '7sus2': '7sus2',
  '9sus4': '9sus4',
  dim: 'dim',
  o: 'dim',
  '°': 'dim',
  dim7: 'dim7',
  o7: 'dim7',
  '°7': 'dim7',
  m7b5: 'm7b5',
  min7b5: 'm7b5',
  '-7b5': 'm7b5',
  'ø': 'm7b5',
  'ø7': 'm7b5',
  aug: 'aug',
  '+': 'aug',
  aug7: 'aug7',
  '+7': 'aug7',
  '7#5': 'aug7',
  add9: 'add9',
  add2: 'add9',
  madd9: 'madd9',
  minadd9: 'madd9',
};

// Formats a MIDI pitch in standard scientific notation (60 -> "C4", 69 -> "A4").
export function midiToNoteName(midi) {
  const p = Math.max(0, Math.min(127, Math.round(Number(midi) || 0)));
  const name = NOTE_NAMES[p % 12];
  const octave = Math.floor(p / 12) - 1;
  return `${name}${octave}`;
}

// Parses a pitch class letter + optional accidentals ("C#", "Eb", "F##") into 0..11, or null.
export function parsePitchClass(str) {
  if (typeof str !== 'string') return null;
  const m = /^([A-Ga-g])([#♯b♭x]*)$/.exec(str.trim());
  if (!m) return null;
  let pc = LETTER_PC[m[1].toUpperCase()];
  for (const ch of m[2]) {
    if (ch === '#' || ch === '♯') pc += 1;
    else if (ch === 'b' || ch === '♭') pc -= 1;
    else if (ch === 'x') pc += 2;
  }
  return ((pc % 12) + 12) % 12;
}

// Converts a note name ("A4", "C#3", "Eb5") or MIDI number (60, "60") to a MIDI number 0..127.
export function noteToMidi(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return Math.max(0, Math.min(127, Math.round(input)));
  }
  if (typeof input !== 'string') return null;
  const s = input.trim();
  if (!s) return null;
  if (/^-?\d+$/.test(s)) {
    const n = parseInt(s, 10);
    return Math.max(0, Math.min(127, n));
  }
  const m = /^([A-Ga-g])([#♯b♭x]*)(-?\d+)$/.exec(s);
  if (!m) return null;
  let pc = LETTER_PC[m[1].toUpperCase()];
  for (const ch of m[2]) {
    if (ch === '#' || ch === '♯') pc += 1;
    else if (ch === 'b' || ch === '♭') pc -= 1;
    else if (ch === 'x') pc += 2;
  }
  const octave = parseInt(m[3], 10);
  const midi = (octave + 1) * 12 + pc;
  if (midi < 0 || midi > 127) return null;
  return midi;
}

// Converts MIDI note (integer or fractional, 69 = A4 = 440 Hz) to frequency in Hz.
export function midiToHz(midi) {
  const m = Number.isFinite(midi) ? Math.max(-24, Math.min(140, midi)) : 69;
  return 440 * Math.pow(2, (m - 69) / 12);
}

// Converts frequency in Hz to fractional MIDI note number.
export function hzToMidi(hz) {
  if (!Number.isFinite(hz) || hz <= 0) return null;
  return 69 + 12 * Math.log2(hz / 440);
}

// Converts a note name ("A4") or MIDI number (69) to frequency in Hz.
export function noteToHz(note) {
  if (typeof note === 'number') return Number.isFinite(note) ? midiToHz(note) : null;
  const midi = noteToMidi(note);
  return midi === null ? null : midiToHz(midi);
}

// Nearest note name (e.g. "A4") for a frequency in Hz, or null outside MIDI range.
export function hzToNoteName(hz) {
  const m = hzToMidi(hz);
  if (m === null) return null;
  const rounded = Math.round(m);
  if (rounded < 0 || rounded > 127) return null;
  return midiToNoteName(rounded);
}

// Looks up a scale interval array by name (forgiving of spaces/hyphens/case).
export function getScaleIntervals(scaleName) {
  const key = String(scaleName || 'major').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return Object.hasOwn(SCALES, key) ? SCALES[key] : SCALES.major;
}

// Generates all MIDI pitches (<= 127) in `scale` starting at `root` across `octaves`.
export function scalePitches(root, scale = 'major', octaves = 1) {
  const rootMidi = typeof root === 'number'
    ? (Number.isFinite(root) ? Math.max(0, Math.min(127, Math.round(root))) : 60)
    : (noteToMidi(root) ?? 60);
  const intervals = Array.isArray(scale) ? scale : getScaleIntervals(scale);
  const octRaw = Number(octaves);
  const octCount = Number.isFinite(octRaw) ? Math.max(1, Math.min(10, Math.round(octRaw))) : 1;
  const out = [];
  for (let oct = 0; oct < octCount; oct++) {
    const base = rootMidi + oct * 12;
    for (const iv of intervals) {
      const p = base + iv;
      if (p <= 127) out.push(p);
    }
  }
  return out;
}

// Snaps `pitch` (0..127) to the nearest pitch belonging to `scale` rooted at `rootPitchClass` (0..11).
export function snapPitchToScale(pitch, rootPitchClass, scale = 'major') {
  const pNum = Number(pitch);
  const p = Number.isFinite(pNum) ? Math.max(0, Math.min(127, Math.round(pNum))) : 60;
  const rNum = Number(rootPitchClass);
  const rootPc = typeof rootPitchClass === 'string'
    ? (parsePitchClass(rootPitchClass) ?? 0)
    : (Number.isFinite(rNum) ? (((Math.round(rNum) % 12) + 12) % 12) : 0);
  const intervals = Array.isArray(scale) ? scale : getScaleIntervals(scale);
  const has = (x) => intervals.includes((x + 12 - rootPc) % 12);
  if (has(p)) return p;
  for (let dist = 1; dist <= 6; dist++) {
    if (p + dist <= 127 && has(p + dist)) return p + dist;
    if (p - dist >= 0 && has(p - dist)) return p - dist;
  }
  return p;
}

function resolveChordIntervals(rawQual) {
  const q = rawQual.trim();
  if (Object.prototype.hasOwnProperty.call(CHORD_QUALITY_CASE_SENSITIVE, q)) {
    const canon = CHORD_QUALITY_CASE_SENSITIVE[q];
    return { quality: canon, intervals: [...CHORD_INTERVALS[canon]] };
  }
  const lower = q.toLowerCase().replace(/\s+/g, '');
  if (Object.prototype.hasOwnProperty.call(CHORD_QUALITY_CASE_SENSITIVE, lower)) {
    const canon = CHORD_QUALITY_CASE_SENSITIVE[lower];
    return { quality: canon, intervals: [...CHORD_INTERVALS[canon]] };
  }

  // Fallback parser for compound/altered jazz symbols like "maj7#11", "7b9", "m9b5".
  let rest = q.replace(/[()]/g, '');
  let baseKey = 'maj';
  const prefixes = [
    ['maj13', 'maj13'], ['M13', 'maj13'], ['maj11', 'maj11'], ['M11', 'maj11'],
    ['maj9', 'maj9'], ['M9', 'maj9'], ['maj7', 'maj7'], ['M7', 'maj7'],
    ['mmaj7', 'mmaj7'], ['minmaj7', 'mmaj7'],
    ['min13', 'min13'], ['m13', 'min13'], ['min11', 'min11'], ['m11', 'min11'],
    ['min9', 'min9'], ['m9', 'min9'], ['min7', 'min7'], ['m7', 'min7'],
    ['dim7', 'dim7'], ['dim', 'dim'], ['aug7', 'aug7'], ['aug', 'aug'],
    ['sus4', 'sus4'], ['sus2', 'sus2'], ['sus', 'sus4'],
    ['min', 'min'], ['maj', 'maj'], ['m', 'min'],
    ['13', '13'], ['11', '11'], ['9', '9'], ['7', 'dom7'], ['6', '6'],
  ];
  for (const [pfx, key] of prefixes) {
    if (rest.startsWith(pfx)) {
      baseKey = key;
      rest = rest.slice(pfx.length);
      break;
    }
  }
  const ivs = new Set(CHORD_INTERVALS[baseKey]);
  const altRe = /(add|no)?([#♯b♭]?)(\d+)/gi;
  let matchedAll = '';
  let am;
  while ((am = altRe.exec(rest)) !== null) {
    matchedAll += am[0];
    const kind = (am[1] || '').toLowerCase();
    const acc = am[2];
    const deg = parseInt(am[3], 10);
    const degMap = { 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 10, 9: 14, 11: 17, 13: 21 };
    if (degMap[deg] === undefined) return null;
    let semi = degMap[deg];
    if (acc === '#' || acc === '♯') semi += 1;
    else if (acc === 'b' || acc === '♭') semi -= 1;
    if (kind === 'no') {
      ivs.delete(degMap[deg]);
    } else {
      if (deg === 5 && acc) ivs.delete(7);
      ivs.add(semi);
    }
  }
  if (rest.length > 0 && matchedAll.length !== rest.length) return null;
  return { quality: q || 'maj', intervals: Array.from(ivs).sort((a, b) => a - b) };
}

// Parses chord symbols ('C', 'Am', 'F#m7b5', 'Gsus4', 'Cmaj7', 'Bdim', 'Eaug', 'C/G').
export function parseChord(chordStr, defaultOctave = 4) {
  if (typeof chordStr !== 'string') return null;
  const s = chordStr.trim();
  if (!s) return null;
  const m = /^([A-Ga-g])([#♯b♭]?)(.*?)(?:\/([A-Ga-g][#♯b♭]?))?$/.exec(s);
  if (!m) return null;

  const rootStr = m[1].toUpperCase() + (m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2]);
  const rootPc = parsePitchClass(rootStr);
  if (rootPc === null) return null;

  const resolved = resolveChordIntervals(m[3]);
  if (!resolved) return null;

  const oct = Number.isFinite(defaultOctave) ? Math.max(0, Math.min(8, Math.round(defaultOctave))) : 4;
  const rootMidi = (oct + 1) * 12 + rootPc;
  const notes = [];

  let bassPc = null;
  if (m[4]) {
    bassPc = parsePitchClass(m[4]);
    if (bassPc === null) return null;
    // Place slash bass strictly below the chord root so voicing reads naturally.
    const drop = ((rootPc - bassPc) % 12 + 12) % 12 || 12;
    const bassMidi = rootMidi - drop;
    if (bassMidi >= 0 && bassMidi <= 127) notes.push(bassMidi);
  }

  for (const iv of resolved.intervals) {
    const p = rootMidi + iv;
    if (p >= 0 && p <= 127) notes.push(p);
  }

  return {
    symbol: s,
    root: NOTE_NAMES[rootPc],
    rootPc,
    quality: resolved.quality,
    intervals: resolved.intervals,
    bassPc,
    notes,
    noteNames: notes.map(midiToNoteName),
    pitchClasses: notes.map((n) => NOTE_NAMES[n % 12]),
  };
}

// Bjorklund's Euclidean rhythm generator ported from theory.rs.
export function generateEuclideanSteps(pulses, steps, rotation = 0) {
  const n = Math.max(0, Math.round(steps || 0));
  if (n === 0) return [];
  const k = Math.max(0, Math.min(n, Math.round(pulses || 0)));
  if (k === 0) return new Array(n).fill(false);
  if (k === n) return new Array(n).fill(true);

  let groups = Array.from({ length: k }, () => [true]);
  let remainder = Array.from({ length: n - k }, () => [false]);

  while (remainder.length > 1) {
    const pairCount = Math.min(groups.length, remainder.length);
    const nextGroups = [];
    for (let i = 0; i < pairCount; i++) {
      nextGroups.push(groups[i].concat(remainder[i]));
    }
    const nextRemainder = groups.length > pairCount
      ? groups.slice(pairCount)
      : remainder.slice(pairCount);
    groups = nextGroups;
    remainder = nextRemainder;
  }

  const pattern = [];
  for (const g of groups) pattern.push(...g);
  for (const r of remainder) pattern.push(...r);

  const rot = ((Math.round(rotation || 0) % n) + n) % n;
  if (rot > 0) {
    return pattern.slice(n - rot).concat(pattern.slice(0, n - rot));
  }
  return pattern;
}

// Arpeggiates note objects { note, at, len, vel } across their combined span.
export function arpeggiateNotes(notes, stepBeats = 0.5, octaves = 1, mode = 'up', rng = null) {
  if (!Array.isArray(notes) || notes.length === 0) return [];
  const stepRaw = Number(stepBeats);
  const step = Number.isFinite(stepRaw) && stepRaw > 0 ? Math.max(0.03125, stepRaw) : 0.5;
  const octRaw = Number(octaves);
  const octCount = Number.isFinite(octRaw) ? Math.max(1, Math.min(4, Math.round(octRaw))) : 1;
  const arpMode = String(mode || 'up').toLowerCase().replace(/[\s_-]+/g, '');

  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (const n of notes) {
    if (n.at < minStart) minStart = n.at;
    const end = n.at + n.len;
    if (end > maxEnd) maxEnd = end;
  }
  if (!Number.isFinite(minStart)) return [];
  maxEnd = Math.max(maxEnd, minStart + step);

  const base = notes.map((n) => ({ ...n }));
  if (arpMode === 'up' || arpMode === 'updown') {
    base.sort((a, b) => a.note - b.note || a.at - b.at);
  } else if (arpMode === 'down') {
    base.sort((a, b) => b.note - a.note || a.at - b.at);
  } else {
    base.sort((a, b) => a.at - b.at || a.note - b.note);
  }

  const expanded = [];
  const octOrder = arpMode === 'down'
    ? Array.from({ length: octCount }, (_, i) => octCount - 1 - i)
    : Array.from({ length: octCount }, (_, i) => i);

  for (const oct of octOrder) {
    for (const tpl of base) {
      const p = tpl.note + oct * 12;
      if (p >= 0 && p <= 127) {
        expanded.push({ ...tpl, note: p });
      }
    }
  }
  if (expanded.length === 0) return [];

  if (arpMode === 'updown' && expanded.length > 2) {
    const back = expanded.slice(1, expanded.length - 1).reverse();
    expanded.push(...back);
  }

  // Deterministic fallback PRNG when caller doesn't pass one.
  let state = 0x9e3779b9;
  for (const n of notes) {
    state = Math.imul(state ^ n.note, 2654435761) >>> 0;
  }
  const nextRand = () => {
    if (rng && typeof rng.nextU32 === 'function') return rng.nextU32();
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state || 1;
  };

  const out = [];
  let t = minStart;
  let idx = 0;
  const maxSteps = 2000;
  while (t < maxEnd - 1e-6 && out.length < maxSteps) {
    const pick = arpMode === 'random'
      ? nextRand() % expanded.length
      : idx % expanded.length;
    const tpl = expanded[pick];
    out.push({
      ...tpl,
      at: t,
      len: Math.min(step, maxEnd - t),
    });
    t += step;
    idx += 1;
  }
  return out;
}
