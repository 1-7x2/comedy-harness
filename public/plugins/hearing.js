// Hidden plugin: hearing. No model here takes sound, so a sound the user attaches (a sound file, or a video's sound
// track) is measured by Comedy Harness and handed over as a Sound Sheet: plain text with the numbers, each with what
// it is compared to, for every model; and one labelled picture of the sound (public/hearing/picture.js) for models
// that see pictures. The measuring is public/hearing/measure.js (loudness to ITU-R BS.1770-4 / EBU R128, true peak,
// clipping, stereo, tone, tempo, key and pitch with how sure each is); the page runs it in a worker
// (public/hearing/worker.js), the CLI and the sound engine in Node (lib/hearing.js).
//
// It does not say what makes a sound (which instrument, whose voice) or which words are said: that takes a
// speech-to-text or sound-recognition model, which is not installed. The sheet says so, so a model doesn't make it up.
// listen_to_sound lets a model look closer: one part again, one frequency band, or two sounds side by side.
// No browser or Node APIs here.

export const SOUND_TOOLS = ['listen_to_sound'];
export const HEARING_VERSION = 1;
// Longer sounds are not measured in the page: decoding takes the whole file into memory at once.
export const MAX_SOUND_SECONDS = 15 * 60;
// The rate the page decodes at: the file's own for a WAV, else 48 kHz; 24 kHz past 6 minutes, to save memory.
export const decodeRate = (seconds, own = 0) => (Number(seconds) > 6 * 60 ? 24000 : own >= 8000 && own <= 96000 ? own : 48000);

const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const signed = (x, d = 1) => `${x > 0 ? '+' : ''}${Number(x).toFixed(d)}`;
export function clock(t, dec = 1) {
  const scale = 10 ** dec;
  const s = Math.round(Math.max(0, Number(t) || 0) * scale) / scale;
  if (s < 60) return `${s.toFixed(dec)} s`;
  const m = Math.floor(s / 60); const rest = Math.max(0, s - m * 60);
  return `${m}:${rest.toFixed(dec).padStart(dec ? 3 + dec : 2, '0')}`;
}
const span = ([a, b]) => `${clock(a)}–${clock(b)}`.replace(/ s–/, '–');
const hz = (f) => (f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)} kHz` : `${Math.round(f)} Hz`);
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteOf = (midi) => { const m = Math.round(midi); return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`; };
const noteOfHz = (f) => noteOf(69 + 12 * Math.log2(f / 440));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pct = (x) => `${Math.round(x * 100)}%`;

// ---- what each number means
function loudWord(i) {
  if (i >= -10) return 'very loud, mastered hot';
  if (i >= -16) return 'loud, like most released music';
  if (i >= -20) return 'moderate, like a podcast';
  if (i >= -28) return 'quiet, like broadcast or film dialogue';
  if (i >= -40) return 'very quiet';
  return 'barely there';
}
function rangeWord(lra) {
  if (lra < 3) return 'very even: hardly any difference between its quiet and loud parts';
  if (lra < 7) return 'even, like most pop music or a podcast';
  if (lra < 15) return 'moderate: clear quiet and loud parts';
  if (lra < 20) return 'wide, like film or classical music';
  return 'very wide';
}
function plrWord(plr) {
  if (plr < 8) return 'dense: its peaks stand little above its body, as heavy compression or limiting leaves it';
  if (plr < 12) return 'compressed, like most modern music';
  if (plr < 18) return 'natural dynamics';
  return 'very dynamic: sharp peaks above a quiet body';
}

// One line for each part of the sheet. h: measureSound's result (h); name: the file's name.
function sheetLines(h, { full = true } = {}) {
  const out = [];
  const L = h.loud || {};
  const chWord = h.channels === 1 ? 'mono' : h.channels === 2 ? 'stereo' : `${h.channels} channels`;
  out.push(`Format: ${clock(h.duration, 2)} long, ${h.decoded ? 'decoded at ' : ''}${(h.sampleRate / 1000).toFixed(h.sampleRate % 1000 ? 1 : 0)} kHz${h.decoded && h.sampleRate < 32000 ? ` to save memory (nothing above ${hz(h.sampleRate / 2)} is measured)` : ''}, ${chWord}${h.cut ? `; only the first ${clock(h.cut, 0)} was measured (of ${clock(h.fullDuration, 0)})` : ''}${h.offset ? `; this is the part from ${clock(h.offset)} on, and every time below counts from the start of the whole sound` : ''}.`);
  if (h.band) out.push(`Only ${h.band[0] && h.band[1] ? `${hz(h.band[0])} to ${hz(h.band[1])}` : h.band[0] ? `above ${hz(h.band[0])}` : `below ${hz(h.band[1])}`} is kept (a 24 dB per octave filter), so every number below is for that band alone.`);
  if (h.silent) { out.push('It is silent: nothing above -90 dBFS.'); return out; }
  // loudness and peaks
  if (L.integrated === null || L.integrated === undefined) out.push('Loudness: too quiet to measure (under -70 LUFS throughout).');
  else {
    const toStream = L.integrated - -14;
    out.push(`Loudness: ${r1(L.integrated)} LUFS integrated (ITU-R BS.1770 / EBU R128), ${loudWord(L.integrated)}. For comparison: broadcast aims at -23 LUFS; streaming services play music at about -14 LUFS${Math.abs(toStream) >= 1 ? `, so they would turn this ${toStream > 0 ? 'down' : 'up (or leave it quieter)'} by about ${Math.abs(toStream).toFixed(0)} dB` : ', which this matches'}.`);
  }
  const extra = [];
  if (L.lra !== null && L.lra !== undefined) extra.push(`loudness range ${r1(L.lra)} LU, ${rangeWord(L.lra)}`);
  else if (h.duration < 4) extra.push('loudness range not measured (needs a few seconds)');
  if (L.momentaryMax !== null && L.momentaryMax !== undefined) extra.push(`loudest moment ${r1(L.momentaryMax)} LUFS (400 ms window) at ${clock(L.momentaryAt + (h.offset || 0))}`);
  if (L.shortTermMax !== null && L.shortTermMax !== undefined && h.duration >= 3) extra.push(`loudest 3 s ${r1(L.shortTermMax)} LUFS`);
  if (extra.length) out.push(`${extra.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()));
  const tp = L.truePeak; const sp = L.samplePeak;
  let peak = `Peaks: true peak ${signed(tp)} dBTP (${L.oversampling > 1 ? `${L.oversampling}× oversampled, ` : ''}between samples too), sample peak ${signed(sp)} dBFS. `;
  if (tp > 0) peak += 'Over 0 dBTP: it will distort when played back or converted to MP3/AAC.';
  else if (tp > -1) peak += 'Above the -1 dBTP that EBU R128 and streaming services ask for: it may distort when converted to MP3/AAC.';
  else peak += 'Below -1 dBTP: enough headroom.';
  if (tp - sp >= 0.5) peak += ` The true peak is ${r1(tp - sp)} dB above the highest sample (inter-sample peaks).`;
  out.push(peak);
  if (L.integrated !== null && L.integrated !== undefined) out.push(`Peak to loudness ratio ${r1(tp - L.integrated)} dB: ${plrWord(tp - L.integrated)}.`);
  // clipping
  const c = h.clip || {};
  if (c.runs > 0) {
    const where = (c.at || []).map(span).join(', ');
    out.push(`Clipping: ${plural(c.runs, 'run')} of 3 or more samples in a row stuck at full scale (${c.samples} samples, ${pct(c.samples / Math.max(1, h.duration * h.sampleRate * h.channels))} of all), in ${plural(c.events, 'place')}${where ? `: ${where}${c.events > (c.at || []).length ? ', …' : ''}` : ''}. That is audible distortion (red in the picture's waveform).`);
  } else if (c.flatTops) out.push(`Clipping: none at full scale, but the peaks are cut flat at ${signed(sp)} dBFS in ${plural(c.flatTops, 'place')} (first at ${(c.flatAt || []).map((t) => clock(t)).join(', ')}): it was probably clipped, then turned down.`);
  else out.push('Clipping: none (no 3 or more samples in a row at full scale).');
  // DC offset
  const dc = (h.dc || []).map((v, i) => [v, i]).filter(([v]) => Math.abs(v) >= 0.005);
  if (dc.length) out.push(`DC offset: ${dc.map(([v, i]) => `${h.channels === 2 ? (i ? 'right' : 'left') : h.channels === 1 ? 'the' : `channel ${i + 1}`} channel sits ${signed(v * 100, 1)}% of full scale off zero`).join(', ')}: a recording fault that wastes headroom and clicks at edits.`);
  // quiet parts
  const q = h.quiet || {};
  const quiet = [];
  if (q.leadIn > 0) quiet.push(`starts with ${clock(q.leadIn, 2)} of quiet`);
  if (q.tail > 0) quiet.push(`ends with ${clock(q.tail, 2)} of quiet`);
  if (q.gapCount) quiet.push(`${plural(q.gapCount, 'quiet gap')} of 0.3 s or more in between: ${(q.gaps || []).map(span).join(', ')}${q.gapCount > (q.gaps || []).length ? ', …' : ''}`);
  if (quiet.length) out.push(`Quiet parts (under ${q.threshold} dBFS, 35 dB below its loud parts): ${quiet.join('; ')}.${q.floor > -200 && q.floor < q.threshold ? ` Background noise in them is about ${q.floor} dBFS.` : ''}`);
  else out.push(`Quiet parts: none (nothing under ${q.threshold} dBFS for 0.3 s or more).`);
  // stereo
  const st = h.stereo;
  if (h.channels === 1) out.push('Stereo: none (one channel).');
  else if (st?.identical) out.push('Stereo: the channels are identical, so it is really mono.');
  else if (st) {
    let s = `Stereo: correlation ${signed(st.corr, 2)} (+1 = the same in both channels, 0 = unrelated, below 0 = working against each other)`;
    if (st.corr >= 0.9) s += ', nearly mono';
    else if (st.corr >= 0.5) s += ', a normal stereo image that is safe in mono';
    else if (st.corr >= 0) s += ', very wide';
    else s += ': the channels cancel each other when mixed to mono, often because one channel\'s polarity is flipped';
    s += `. Mixed to mono it is ${st.monoLoss === null ? 'silent: the channels cancel out completely' : `${r1(st.monoLoss)} dB quieter (0 for identical channels, 3 for unrelated ones; more means cancelling)`}`;
    if (st.balance !== null && Math.abs(st.balance) >= 1) s += `; the ${st.balance > 0 ? 'left' : 'right'} channel is ${r1(Math.abs(st.balance))} dB louder`;
    s += '.';
    if (st.negShare >= 0.1 && st.corr >= 0) s += ` The channels work against each other in ${pct(st.negShare)} of it${st.worst ? `, longest ${span(st.worst)} (correlation ${signed(st.worst[2], 2)})` : ''}.`;
    out.push(s);
  }
  // tone
  const sp2 = h.spectrum;
  if (sp2) {
    const kHz = (f) => (f >= 1000 ? `${Math.round(f / 100) / 10}` : `${Math.round(f)}`);
    const bandName = (b) => `${b.name} ${b.lo >= 1000 ? `${kHz(b.lo)}–${kHz(b.hi)} kHz` : b.hi >= 1000 ? `${b.lo} Hz–${kHz(b.hi)} kHz` : `${b.lo}–${b.hi} Hz`}`;
    const bands = sp2.bands.map((b) => `${bandName(b)} ${b.share < 1 && b.share > 0 ? b.share.toFixed(1) : Math.round(b.share)}% (${Math.round(b.pink)})`);
    out.push(`Tone, share of energy by band (pink noise, which sounds evenly balanced, in brackets): ${bands.join(', ')}.`);
    const strong = sp2.bands.filter((b) => b.pink > 0 && b.share / b.pink >= 2).map((b) => b.name);
    const weak = sp2.bands.filter((b) => b.pink > 0 && b.share / b.pink <= 0.25).map((b) => b.name);
    const words = [];
    if (strong.length) words.push(`strong ${strong.join(' and ')}`);
    if (weak.length) words.push(`little ${weak.join(' or ')}`);
    const highs = sp2.bands.filter((b) => b.lo >= 2000).reduce((a, b) => a + b.share, 0); const highsPink = sp2.bands.filter((b) => b.lo >= 2000).reduce((a, b) => a + b.pink, 0);
    if (highsPink > 0 && highs / highsPink < 0.2) words.push('dull or muffled top');
    else if (highsPink > 0 && highs / highsPink > 1.6) words.push('bright, even harsh top');
    out.push(`${words.length ? `So: ${words.join('; ')}. ` : 'So: fairly balanced. '}Half the energy is under ${hz(sp2.median)}, 95% under ${hz(sp2.rolloff95)}. Noise-like: ${sp2.noisiness.toFixed(2)} (0 = clear tones, 1 = like white noise).`);
    const nyq = h.sampleRate / 2;
    if (sp2.top < nyq * 0.92 && sp2.top < 19000) out.push(`Nothing above ${hz(sp2.top)}${sp2.cliff ? ', and it stops sharply there, as MP3/AAC at a lower bitrate or a low-pass filter leave it' : ''}${sp2.top < 4500 ? ': a narrow band, like a telephone or a heavily filtered recording' : ''}.`);
  }
  // rhythm
  const rh = h.rhythm;
  if (rh) {
    let s = `Rhythm: ${plural(rh.onsets, 'onset')} (starts of notes or hits, ticks along the spectrogram's top)`;
    if (full && rh.onsets && rh.onsets <= 24) s += ` at ${rh.at.map((t) => clock(t, 2)).join(', ')}`;
    if (rh.steady) s += `. Tempo about ${rh.bpm} BPM (a beat every ${(60 / rh.bpm).toFixed(2)} s), confidence ${rh.conf.toFixed(2)} of 1${rh.alt?.length ? `; it could also be counted as ${rh.alt.map((b) => `${b} BPM`).join(' or ')}` : ''}.`;
    else if (h.duration < 6) s += '. Too short to judge a tempo.';
    else s += `. No steady beat (confidence ${rh.conf.toFixed(2)} of 1).`;
    out.push(s);
  }
  // key
  const k = h.key;
  if (k?.name && k.strength) {
    const close = k.secondR >= k.r - 0.03 && !k.relative;
    let s = `Key: ${k.strength === 'clear' ? '' : k.strength === 'likely' ? 'likely ' : 'perhaps '}${k.name} (from ${k.from === 'notes' ? 'the notes of its melody' : 'its spectrum'}, fit ${k.r.toFixed(2)} with the Krumhansl key profiles, 1 = perfect; next ${k.second} ${k.secondR.toFixed(2)}`;
    s += k.relative ? ', its relative key, which uses the same notes)' : ')';
    if (close) s += ', too close to call';
    if (k.notes && k.notes < 5) s += `; only ${k.notes} different notes stand out, so this is a guess`;
    out.push(`${s}.`);
  } else if (k) out.push(`Key: not judged (${k.reason || 'no key fits well'}).`);
  // pitch
  const p = h.pitch;
  if (p) {
    if (p.voiced >= 0.15 && p.median) {
      let s = `Pitch: one clear pitch in ${pct(p.voiced)} of the sounding time (the cyan line in the picture), from ${p.low} to ${p.high}, middle ${Math.round(p.median)} Hz (${noteOfHz(p.median)})`;
      if (p.cents !== null && Math.abs(p.cents) >= 10) s += `; it sits ${Math.abs(p.cents)} cents ${p.cents > 0 ? 'sharp' : 'flat'} of A = 440 Hz tuning`;
      s += '.';
      if (p.poly >= 0.2) s += ` Several notes at once (chords or a mix) in ${pct(p.poly)} of it, where the line follows one voice or breaks off.`;
      out.push(s);
      if (full && p.notes?.length && p.voiced >= 0.3) {
        const max = 32;
        out.push(`Notes held 80 ms or more (start, note, length)${p.noteCount > max ? `, the first ${max} of ${p.noteCount}` : ''}: ${p.notes.slice(0, max).map(([t, d, m]) => `${clock(t, 2)} ${noteOf(m)} ${d.toFixed(2)}s`).join('; ')}.`);
      }
    } else if (p.poly >= 0.2) out.push(`Pitch: tonal, but several notes at once (chords or a mix) in ${pct(p.poly)} of it, so no single pitch line.`);
    else out.push('Pitch: mostly no single pitch (noise, drums, breath, or many sounds at once).');
  }
  // timeline
  if (full && h.parts?.length > 1) {
    const lines = h.parts.map((x) => {
      if (!x.sound) return `${span([x.s, x.e])}: quiet`;
      const bits = [];
      if (x.lufs !== null) bits.push(`${x.lufs} LUFS loudest`);
      bits.push(plural(x.onsets, 'onset'));
      if (x.centroid) bits.push(`brightness ${hz(x.centroid)}`);
      if (x.note) bits.push(`most heard ${x.note}`);
      return `${span([x.s, x.e])}: ${bits.join(', ')}`;
    });
    out.push(`Timeline (brightness = spectral centroid up to 5 kHz):\n${lines.join('\n')}`);
  }
  if (h.jumps?.length) out.push(`Sudden starts (a jump of 15 dB or more within 100 ms): ${h.jumps.map(([t, rise]) => `${clock(t)} (+${rise} dB)`).join(', ')}.`);
  return out;
}

export const SOUND_LIMITS = 'What this can\'t tell: no speech-to-text or sound-recognition model is installed, so which words are said and what makes each sound (which instrument, whose voice, what object) are not measured. Don\'t present them as heard; a careful guess from the numbers and the picture is fine if you say it is a guess.';

// The Sound Sheet for one sound. kind: 'sound' (a sound file) or 'video' (a video's sound track). picture: a
// picture of it comes with this message. canListen: the model can call listen_to_sound.
export function soundSheet(name, h, { kind = 'sound', full = true, picture = false, canListen = false } = {}) {
  const dur = Number(h?.duration) || 0;
  const head = kind === 'video'
    ? `The sound track of this video, measured by Comedy Harness (you can't hear it; this sheet${picture ? ' and the picture of it are' : ' is'} what you have):`
    : `Sound file, measured by Comedy Harness (you can't hear it; this Sound Sheet${picture ? ' and the picture of it are' : ' is'} what you have):`;
  const lines = [head, ...sheetLines(h, { full })];
  if (picture) lines.push('The picture: the waveform on top (left and right lanes for stereo), then the spectrogram (time left to right, frequency up a log scale with Hz written on the left, brighter = louder, the cyan line is the pitch), then loudness over time in LUFS with the -14 and -23 references, and the time along the bottom.');
  lines.push(SOUND_LIMITS);
  if (canListen) lines.push(`To look closer (a part, a frequency band, or comparing two sounds), call listen_to_sound with sound "${name}".`);
  return `<attachment name="${name}" kind="${kind === 'video' ? 'video sound track' : 'sound'}" duration="${dur.toFixed(1)}s">\n${lines.join('\n')}\n</attachment>`;
}

// A short line for a sound in an older message (the whole sheet went with it then).
export function soundSummary(name, h, { kind = 'sound', canListen = false } = {}) {
  const bits = [clock(h?.duration || 0)];
  if (h?.silent) bits.push('silent');
  else {
    if (h?.loud?.integrated !== null && h?.loud?.integrated !== undefined) bits.push(`${r1(h.loud.integrated)} LUFS`);
    if (h?.loud) bits.push(`true peak ${signed(h.loud.truePeak)} dBTP`);
    if (h?.clip?.runs) bits.push('clipped');
    if (h?.rhythm?.steady) bits.push(`about ${h.rhythm.bpm} BPM`);
    if (h?.key?.name) bits.push(h.key.name);
  }
  return `<attachment name="${name}" kind="${kind === 'video' ? 'video sound track' : 'sound'}">[${kind === 'video' ? 'Sound track of this video' : 'Sound file'}, sent earlier: ${bits.join(', ')}. Its whole Sound Sheet went with that message.${canListen ? ' Call listen_to_sound to measure it again.' : ''}]</attachment>`;
}

// A sound that couldn't be measured: say why, plainly.
export function soundUnreadNote(name, reason, kind = 'sound') {
  const what = kind === 'video' ? `The sound track of this video` : 'This sound file';
  return `<attachment name="${name}" kind="${kind === 'video' ? 'video sound track' : 'sound'}">[${what} could not be measured (${reason || 'it could not be decoded'}), so nothing about how it sounds is known. Models here can't hear sound.]</attachment>`;
}

// The text that follows a sound's picture.
export const soundPictureLabel = (name, kind = 'sound') => `[Picture of ${kind === 'video' ? `the sound track of ${name}` : `the sound ${name}`}: waveform, spectrogram with pitch line, loudness over time; times along the bottom]`;

// For the system prompt, when a chat has sounds.
export const HEARING_RULE = 'You can\'t hear sound. A sound the user attaches (a sound file, or a video\'s sound track) comes to you as a Sound Sheet: numbers Comedy Harness measured from it (loudness to EBU R128, true peak, clipping, stereo, tone, tempo, key, pitch, a timeline), and for a model that sees pictures one labelled picture of it. Answer from these: give the numbers with what they are compared to ("-9 LUFS, louder than the -14 streaming level"), say how sure a tempo, key or pitch is, and don\'t claim to know the words or what makes each sound. To check something closer (one part, one frequency band, or two sounds side by side), call listen_to_sound.';

// The listen_to_sound tool, for the app and the CLI.
export const LISTEN_TOOL_DEF = {
  type: 'function',
  function: {
    name: 'listen_to_sound',
    description: 'Look closer at a sound attached to this chat (a sound file, or a video\'s sound track): measure one part of it again, keep only one frequency band, or compare it with another sound. Returns a new Sound Sheet for that part (loudness, peaks, clipping, stereo, tone, tempo, key, pitch, notes) and, for models that see pictures, its labelled picture. You can\'t hear sound; use this to check what you are not sure of, e.g. "is there clipping near 1:02?", "what is in the bass from 0:30 to 0:40?", "is the second take louder?".',
    parameters: {
      type: 'object',
      properties: {
        sound: { type: 'string', description: 'The sound\'s file name as attached (a video\'s name for its sound track), or its number in the chat\'s list of sounds (1 = the first).' },
        start: { type: 'number', description: 'Where the part starts, in seconds from the beginning (default: the beginning).' },
        end: { type: 'number', description: 'Where the part ends, in seconds (default: the end).' },
        low_hz: { type: 'number', description: 'Keep only what is above this frequency, in Hz (e.g. 2000 for the highs).' },
        high_hz: { type: 'number', description: 'Keep only what is below this frequency, in Hz (e.g. 250 for the bass).' },
        compare_with: { type: 'string', description: 'Another sound in this chat to compare with, measured over the same part and band.' },
      },
      required: ['sound'],
    },
  },
};

// Pick the sound a tool call means. sounds: [{ name, kind }] in the chat's order; ref: a name or a number.
export function findSound(sounds, ref) {
  const list = sounds || [];
  const s = String(ref ?? '').trim();
  if (!s) return list.length === 1 ? list[0] : null;
  if (/^#?\d+$/.test(s)) { const i = Number(s.replace('#', '')) - 1; if (list[i]) return list[i]; }
  const low = s.toLowerCase();
  return [...list].reverse().find((x) => String(x.name).toLowerCase() === low)
    || [...list].reverse().find((x) => String(x.name).toLowerCase().includes(low) || low.includes(String(x.name).toLowerCase()))
    || null;
}
// The window and band a tool call asks for, checked against the sound's length.
export function listenWindow(args, duration) {
  const d = Math.max(0, Number(duration) || 0);
  let start = Number(args?.start); let end = Number(args?.end);
  if (!Number.isFinite(start) || start < 0) start = 0;
  if (!Number.isFinite(end) || end <= start) end = d;
  start = Math.min(start, d); end = Math.min(end, d);
  if (end - start < 0.05) { start = Math.max(0, Math.min(start, d - 0.05)); end = Math.min(d, start + 0.05); }
  let lo = Number(args?.low_hz); let hi = Number(args?.high_hz);
  lo = Number.isFinite(lo) && lo > 0 ? lo : 0; hi = Number.isFinite(hi) && hi > 0 ? hi : 0;
  if (lo && hi && hi <= lo) [lo, hi] = [hi, lo];
  return { start, end, lo, hi, whole: start === 0 && Math.abs(end - d) < 1e-6 };
}
// The heading of a tool result: what was measured.
export function listenHeading(name, w, kind = 'sound') {
  const part = w.whole ? 'the whole sound' : `${clock(w.start, 2)} to ${clock(w.end, 2)}`;
  const band = w.lo && w.hi ? `, only ${hz(w.lo)} to ${hz(w.hi)}` : w.lo ? `, only above ${hz(w.lo)}` : w.hi ? `, only below ${hz(w.hi)}` : '';
  return `${kind === 'video' ? `Sound track of ${name}` : name}: ${part}${band}.`;
}
// Two sounds side by side: the main numbers in a small table.
export function compareText(a, b) {
  const row = (label, f) => `${label}: ${f(a.h)} | ${f(b.h)}`;
  const n = (v, d = 1) => (v === null || v === undefined ? 'n/a' : Number(v).toFixed(d));
  return [
    `Compared (first | second): ${a.name} | ${b.name}`,
    row('Length', (h) => clock(h.duration)),
    row('Loudness LUFS', (h) => n(h.loud?.integrated)),
    row('Loudest moment LUFS', (h) => n(h.loud?.momentaryMax)),
    row('Loudness range LU', (h) => n(h.loud?.lra)),
    row('True peak dBTP', (h) => n(h.loud?.truePeak)),
    row('Clipping runs', (h) => String(h.clip?.runs ?? 0)),
    row('Stereo correlation', (h) => (h.stereo?.identical ? 'mono' : h.stereo ? n(h.stereo.corr, 2) : 'mono')),
    row('Half the energy under', (h) => (h.spectrum ? hz(h.spectrum.median) : 'n/a')),
    row('Noise-like', (h) => (h.spectrum ? n(h.spectrum.noisiness, 2) : 'n/a')),
    row('Tempo', (h) => (h.rhythm?.steady ? `${h.rhythm.bpm} BPM (${n(h.rhythm.conf, 2)})` : 'no steady beat')),
    row('Key', (h) => (h.key?.name && h.key.strength ? `${h.key.name} (${n(h.key.r, 2)})` : 'not judged')),
    row('Middle pitch', (h) => (h.pitch?.median && h.pitch.voiced >= 0.15 ? `${Math.round(h.pitch.median)} Hz` : 'none')),
  ].join('\n');
}

// A message asks about a sound (the tool is offered with the first request, like look_at_image for pictures).
export const SOUND_QUESTION = /\b(sound|audio|hear|listen|song|track|music|voice|vocal|beat|tempo|bpm|key|pitch|loud|clip(ping|ped)?|mix|master|bass|treble|noise|recording|podcast|mp3|wav)\b/i;

// ---- the sound engine's check of its own renders (lib/media create_sound): the same measurements, and what to fix.
export function soundProblems(h) {
  const out = [];
  if (!h || h.silent) return ['It is silent.'];
  const L = h.loud || {};
  if (h.clip?.runs) out.push(`It clips in ${plural(h.clip.events, 'place')} (${(h.clip.at || []).map(span).join(', ')}): lower its volume.`);
  else if (L.truePeak > -1) out.push(`Its true peak is ${signed(L.truePeak)} dBTP, above -1: lower it about ${(L.truePeak + 1).toFixed(1)} dB so it doesn't distort when converted to MP3/AAC.`);
  if ((h.dc || []).some((v) => Math.abs(v) >= 0.005)) out.push('It has a DC offset (sits off zero): something in it adds a constant.');
  if (L.integrated !== null && L.integrated !== undefined && L.integrated < -35) out.push(`It is very quiet (${r1(L.integrated)} LUFS): raise it unless that is meant.`);
  if (h.stereo && !h.stereo.identical && h.stereo.corr < 0) out.push(`Left and right cancel when mixed to mono (correlation ${signed(h.stereo.corr, 2)}): check a channel's polarity or an effect that is too wide.`);
  if (h.quiet?.leadIn > 0.5) out.push(`It starts with ${clock(h.quiet.leadIn, 2)} of quiet.`);
  return out;
}
export function soundCheck(h) {
  const problems = soundProblems(h);
  return `${sheetLines(h, { full: false }).join('\n')}\n${problems.length ? `To fix: ${problems.join(' ')}` : 'No problems found: no clipping, true peak at most -1 dBTP, no DC offset.'}`;
}
