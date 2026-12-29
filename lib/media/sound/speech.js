// Spoken lines for create_sound, with the computer's own voices: nothing is downloaded and nothing leaves the computer.
//   Windows  the voices in Settings > Time & language > Speech (WinRT), and any older SAPI voice
//   macOS    the voices of `say`
//   Linux    espeak-ng (or espeak), a small package most distributions have
//   Android  the phone's text-to-speech (Comedy Chat: android/web/engine.js gives it as __comedyVoice)
// The engine itself (render.js) stays plain JavaScript that also runs in a browser: the lines are spoken here first,
// and their samples go into the spec as ordinary layers, so effects, characters, pan and timing work on a voice too.
import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { decodeWav } from './wav.js';

const MAX_LINE = 3000; // characters in one line
const MAX_LINES = 64;
const GAP = 0.35; // seconds between lines that give no start
const VOICES_FOR = 10 * 60 * 1000; // how long the list of voices is remembered
// How long the program that speaks may take to start and say its lines. That is a second or two, but on a computer with
// much to do (a model on its processor, GitHub's machines) starting it alone took 12 seconds, and once more than 30, which
// was the limit. Stop ends it at any time.
export const PATIENCE = 120_000;

// ------------------------------------------------------------------ which voice

const SCRIPTS = [['ja', /[぀-ヿ]/], ['ko', /[가-힯ᄀ-ᇿ]/], ['zh', /[㐀-鿿]/], ['ru', /[Ѐ-ӿ]/], ['ar', /[؀-ۿ]/], ['he', /[֐-׿]/], ['hi', /[ऀ-ॿ]/], ['th', /[฀-๿]/], ['el', /[Ͱ-Ͽ]/]];
// The language a text's letters show by themselves ("" for Latin letters, which many languages share).
export const scriptLang = (text) => SCRIPTS.find(([, re]) => re.test(String(text || '')))?.[0] || '';
const LANG_NAMES = { english: 'en', indonesian: 'id', bahasa: 'id', spanish: 'es', french: 'fr', german: 'de', italian: 'it', portuguese: 'pt', dutch: 'nl', russian: 'ru', chinese: 'zh', mandarin: 'zh', cmn: 'zh', japanese: 'ja', korean: 'ko', arabic: 'ar', hindi: 'hi', thai: 'th', vietnamese: 'vi', turkish: 'tr', polish: 'pl', swedish: 'sv', greek: 'el', hebrew: 'he', malay: 'ms', ukrainian: 'uk' };
const tagOf = (l) => {
  const t = String(l || '').trim().toLowerCase().replace(/_/g, '-');
  if (Object.hasOwn(LANG_NAMES, t)) return LANG_NAMES[t];
  const base = t.split('-')[0];
  return Object.hasOwn(LANG_NAMES, base) ? LANG_NAMES[base] : t;
};
const baseOf = (l) => tagOf(l).split('-')[0];
const GENDER = { female: 'female', woman: 'female', girl: 'female', male: 'male', man: 'male', boy: 'male' };
export const ADD_VOICES = {
  win32: 'Windows Settings > Time & language > Speech > Manage voices > Add voices',
  darwin: 'System Settings > Accessibility > Spoken Content > System voice > Manage Voices',
  linux: 'the espeak-ng package (for example: sudo apt install espeak-ng)',
  android: 'Android Settings > search for "text-to-speech" > the gear beside the engine > Install voice data',
};
const phoneVoice = () => globalThis.__comedyVoice || null;
export const howToAdd = (platform = process.platform) => (phoneVoice() ? ADD_VOICES.android : (Object.hasOwn(ADD_VOICES, platform) ? ADD_VOICES[platform] : ADD_VOICES.linux));

// The voice for one line: { voice, note }. Throws when no voice here can read the text at all (Japanese with only an
// English voice comes out silent); a Latin-letter text in another language is read anyway, and the note says so.
export function pickVoice(voices, { voice = '', lang = '', text = '' } = {}, platform = process.platform) {
  if (!voices.length) throw new Error(`This computer has no voice to speak with. Tell the user they can add one: ${howToAdd(platform)}.`);
  const want = String(voice || '').trim().toLowerCase();
  const genderKey = want.replace(/\s*voice$/, '');
  const gender = Object.hasOwn(GENDER, genderKey) ? GENDER[genderKey] : '';
  const script = scriptLang(text);
  const asked = lang ? tagOf(lang) : script;
  const notes = [];
  const readable = (v) => !script || baseOf(v.lang) === script || (script === 'zh' && baseOf(v.lang) === 'ja') || (script === 'ru' && ['uk', 'bg', 'sr', 'be'].includes(baseOf(v.lang)));
  if (want && !gender) {
    const named = voices.filter((v) => v.name.toLowerCase() === want).concat(voices.filter((v) => v.name.toLowerCase().includes(want)));
    if (named.length) {
      const v = named.find((x) => !asked || baseOf(x.lang) === baseOf(asked)) || named[0];
      if (readable(v)) return { voice: v, note: '' };
      notes.push(`the voice ${v.name} cannot read this text`);
    } else notes.push(`there is no voice called "${voice}" here (list_presets: "voices" lists them)`);
  }
  let pool = voices;
  if (asked) {
    const same = voices.filter((v) => baseOf(v.lang) === baseOf(asked));
    if (same.length) pool = same.filter((v) => tagOf(v.lang) === asked).concat(same);
    else if (voices.some(readable)) {
      pool = voices.filter(readable);
      notes.push(`there is no "${asked}" voice on this computer, so a ${pool[0].lang} one reads it with its own accent; the user can add one: ${howToAdd(platform)}`);
    } else throw new Error(`This computer has no "${asked}" voice, so it cannot say this text. Tell the user they can add one (${howToAdd(platform)}), or write the line in a language it has: ${[...new Set(voices.map((v) => v.lang))].slice(0, 12).join(', ')}.`);
  }
  let pick = pool.find((v) => v.isDefault) || pool[0];
  if (gender) {
    const g = pool.find((v) => v.gender === gender);
    if (g) pick = g; else notes.push(`there is no ${gender} ${asked ? `"${asked}" ` : ''}voice here`);
  }
  return { voice: pick, note: notes.join('; ') };
}

// ------------------------------------------------------------------ running the system's own speech

const tooLate = (ms) => Object.assign(new Error(`This computer's speech gave no answer within ${Math.ceil(ms / 1000)} seconds, so nothing was spoken. The computer is very busy, or its speech hangs: try again when less is running.`), { late: true });
const unlessLate = (instead) => (e) => { if (e.late) throw e; return instead; }; // (too late isn't "there is none")
function run(cmd, args, { input, signal, timeout = PATIENCE } = {}) {
  return new Promise((resolve, reject) => {
    let ch;
    try { ch = spawn(cmd, args, { windowsHide: true, signal }); } catch (e) { reject(e); return; }
    let out = ''; let err = ''; let late = false;
    const t = setTimeout(() => { late = true; try { ch.kill(); } catch { /* gone */ } }, timeout);
    ch.stdout.setEncoding('utf8'); ch.stderr.setEncoding('utf8');
    ch.stdout.on('data', (d) => { if (out.length < 2e6) out += d; });
    ch.stderr.on('data', (d) => { if (err.length < 20000) err += d; });
    ch.on('error', (e) => { clearTimeout(t); reject(e); });
    ch.on('close', (code) => { clearTimeout(t); if (late) reject(tooLate(timeout)); else resolve({ code: code ?? 1, out, err: err.trim() }); });
    ch.stdin.on('error', () => {});
    ch.stdin.end(input ?? '');
  });
}

// One job on stdin as base64 JSON, so no text is ever part of a command: {op: "list"} or {op: "speak", lines}.
const WIN_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$job = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())) | ConvertFrom-Json
$winrt = $false
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime] | Out-Null
  $all = @([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices)
  $winrt = $all.Count -gt 0
} catch { $all = @() }
$out = @()
if ($job.op -eq 'list') {
  if ($winrt) {
    $def = ''; try { $def = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::DefaultVoice.Id } catch { }
    foreach ($v in $all) { $out += @{ name = $v.DisplayName; lang = $v.Language; gender = "$($v.Gender)".ToLower(); id = $v.Id; engine = 'winrt'; isDefault = ($v.Id -eq $def) } }
  }
  try {
    Add-Type -AssemblyName System.Speech
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    foreach ($x in $s.GetInstalledVoices()) { if ($x.Enabled) { $i = $x.VoiceInfo; $out += @{ name = $i.Name; lang = "$($i.Culture)"; gender = "$($i.Gender)".ToLower(); id = $i.Name; engine = 'sapi'; isDefault = ((-not $winrt) -and $i.Name -eq $s.Voice.Name) } } }
    $s.Dispose()
  } catch { }
} else {
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
  foreach ($l in @($job.lines)) {
    try {
      if ($l.engine -eq 'winrt') {
        $s = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
        try {
          $s.Voice = $all | Where-Object { $_.Id -eq $l.id } | Select-Object -First 1
          try { $s.Options.SpeakingRate = [double]$l.rate } catch { }
          $t = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($s.SynthesizeTextToStreamAsync([string]$l.text)))
          $t.Wait(-1) | Out-Null
          $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($t.Result)
          $f = [System.IO.File]::Create($l.file)
          try { $net.CopyTo($f) } finally { $f.Dispose(); $net.Dispose() }
        } finally { try { $s.Dispose() } catch { } }
      } else {
        Add-Type -AssemblyName System.Speech
        $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
        try {
          $s.SelectVoice($l.id)
          $s.Rate = [Math]::Max(-10, [Math]::Min(10, [int][Math]::Round(10 * [Math]::Log([double]$l.rate) / [Math]::Log(3))))
          $s.SetOutputToWaveFile($l.file)
          $s.Speak([string]$l.text)
        } finally { $s.Dispose() }
      }
      $out += @{ file = $l.file }
    } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $out += @{ file = $l.file; error = $e.Message } }
  }
}
[Console]::Out.Write((ConvertTo-Json -InputObject @($out) -Compress -Depth 4))
`;
async function winJob(job, opts) {
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(WIN_SCRIPT, 'utf16le').toString('base64')], { ...opts, input: Buffer.from(JSON.stringify(job), 'utf8').toString('base64') });
  try { return JSON.parse(r.out); } catch { throw new Error(`Windows' speech did not answer${r.err ? `: ${r.err.split('\n')[0].slice(0, 200)}` : '.'}`); }
}

// "Samantha            en_US    # Hello! My name is Samantha."
const MAC_MALE = /^(alex|daniel|fred|tom|aaron|arthur|gordon|rishi|thomas|jorge|diego|juan|luca|xander|maged|yuri|otoya|hattori|li-mu|eddy|reed|rocko|grandpa|ralph|albert|junior|nathan|evan|lee|oliver)\b/i;
export function parseSayVoices(text) {
  return String(text || '').split(/\r?\n/).map((l) => /^(.+?)\s+([a-z]{2,3}[_-][A-Za-z0-9]{2,})\s+#/.exec(l)).filter(Boolean)
    .map((m) => ({ name: m[1].trim(), lang: m[2].replace('_', '-'), gender: MAC_MALE.test(m[1]) ? 'male' : 'female', id: m[1].trim(), engine: 'say', isDefault: m[1].trim() === 'Samantha' }));
}
// " 5  id              --/M      Indonesian         poz/id" (one voice a language; +f3 makes it a woman's)
export function parseEspeakVoices(text) {
  const rows = String(text || '').split(/\r?\n/).slice(1).map((l) => /^\s*\d+\s+(\S+)\s+\S+\s+(\S+)\s+(\S+)/.exec(l)).filter(Boolean);
  const one = (m, gender) => ({ name: `${m[2].replace(/_/g, ' ')} ${gender === 'female' ? '(female)' : '(male)'}`, lang: m[1], gender, id: `${m[1]}${gender === 'female' ? '+f3' : ''}`, engine: 'espeak', isDefault: m[1] === 'en-us' && gender === 'male' });
  return rows.flatMap((m) => [one(m, 'male'), one(m, 'female')]);
}
// The command that speaks one line into a WAV file on macOS and Linux; the text comes from a file.
export const speakCommand = (line, textFile) => (line.engine === 'say'
  ? ['say', ['-v', line.id, '-r', String(Math.round(175 * line.rate)), '--file-format=WAVE', '--data-format=LEI16@22050', '-o', line.file, '-f', textFile]]
  : [line.cmd || 'espeak-ng', ['-v', line.id, '-s', String(Math.round(165 * line.rate)), '-w', line.file, '-f', textFile]]);

let known = null; // { at, voices }
let espeak = '';
export async function listVoices({ signal, patience = PATIENCE } = {}) {
  if (known && Date.now() - known.at < VOICES_FOR) return known.voices;
  let voices = [];
  if (phoneVoice()) voices = await phoneVoice().list();
  else if (process.platform === 'win32') {
    voices = await winJob({ op: 'list' }, { signal, timeout: patience });
    // The same voice is often there twice ("Microsoft Zira" and the older "Microsoft Zira Desktop"): the newer one.
    const names = new Set(voices.filter((v) => v.engine === 'winrt').map((v) => v.name.toLowerCase()));
    voices = voices.filter((v) => v.engine === 'winrt' || !names.has(v.name.toLowerCase().replace(/ desktop$/, '')));
  } else if (process.platform === 'darwin') {
    voices = parseSayVoices((await run('say', ['-v', '?'], { signal, timeout: patience }).catch(unlessLate({ out: '' }))).out);
  } else {
    for (const cmd of ['espeak-ng', 'espeak']) {
      const r = await run(cmd, ['--voices'], { signal, timeout: patience }).catch(unlessLate(null));
      if (r?.code === 0 && (voices = parseEspeakVoices(r.out)).length) { espeak = cmd; break; }
    }
  }
  if (voices.length) known = { at: Date.now(), voices }; // (none: look again next time, the user may have added one)
  return voices;
}

// ------------------------------------------------------------------ the samples

// A windowed-sinc resampler: voices come at 16 to 24 kHz, and a plain interpolation would add a metallic hiss on top.
export function resample(x, from, to) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || to <= 0 || from === to || !x?.length) return x;
  const ratio = from / to; const cut = Math.min(1, to / from); const half = Math.min(256, Math.ceil(16 / cut));
  const out = new Float32Array(Math.max(1, Math.round(x.length / ratio)));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio; const c = Math.floor(pos); let sum = 0;
    for (let k = Math.max(0, c - half + 1); k <= Math.min(x.length - 1, c + half); k++) {
      const d = pos - k; const a = Math.PI * d * cut;
      const v = Number.isFinite(x[k]) ? x[k] : 0;
      sum += v * (Math.abs(a) < 1e-9 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (half + 1))) * cut;
    }
    out[i] = sum;
  }
  return out;
}
// The voice without the silence around it (voices add up to a second), at an even level, so "start" is when it starts;
// and without the steady offset under 25 Hz that Windows' voices have (nobody hears it, and it clicks at the ends).
export function trimVoice(raw, rate) {
  if (!raw?.length) return new Float32Array(0);
  const sr = Number.isFinite(rate) && rate > 0 ? Math.max(1000, rate) : 48000;
  const x = new Float32Array(raw.length); const hold = Math.max(0, Math.min(0.9999, 1 - (2 * Math.PI * 25) / sr));
  let was = Number.isFinite(raw[0]) ? raw[0] : 0;
  for (let i = 0, y = 0; i < raw.length; i++) {
    const cur = Number.isFinite(raw[i]) ? raw[i] : 0;
    y = cur - was + hold * y; was = cur; x[i] = y;
  }
  let peak = 0; for (const v of x) if (Math.abs(v) > peak) peak = Math.abs(v);
  if (peak < 1e-4) return new Float32Array(0);
  const quiet = peak * 0.006; let a = 0; let b = x.length - 1;
  while (a < b && Math.abs(x[a]) < quiet) a++;
  while (b > a && Math.abs(x[b]) < quiet) b--;
  const y = x.slice(Math.max(0, a - Math.round(sr * 0.015)), Math.min(x.length, b + Math.round(sr * 0.08)));
  const n = Math.min(Math.round(sr * 0.004), y.length >> 1);
  for (let i = 0; i < y.length; i++) y[i] *= 0.9 / peak;
  for (let i = 0; i < n; i++) { y[i] *= i / n; y[y.length - 1 - i] *= i / n; }
  return y;
}

const spoken = new Map(); // what was said lately, so a video that renders its soundtrack again does not speak again
const SPEED_NAMES = { slow: 0.8, normal: 1, fast: 1.3 };
const rateOf = (v) => { const k = typeof v === 'string' ? v.trim().toLowerCase() : ''; const n = typeof v === 'string' ? (Object.hasOwn(SPEED_NAMES, k) ? SPEED_NAMES[k] : Number.parseFloat(v)) : Number(v); return Number.isFinite(n) && n > 0 ? Math.max(0.5, Math.min(2, n)) : 1; };

// Speaks the lines ({ text, voice, lang, speed }) and returns, for each, { pcm, duration, voice, note }.
export async function speakLines(lines, { sampleRate = 48000, signal, patience = PATIENCE } = {}) {
  const voices = await listVoices({ signal, patience });
  const jobs = lines.map((l) => {
    const text = String(l.text || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim();
    if (!text) throw new Error('A speech line has no text.');
    if (text.length > MAX_LINE) throw new Error(`A speech line is ${text.length} characters long (the most is ${MAX_LINE}): split it into several lines.`);
    const { voice, note } = pickVoice(voices, { voice: l.voice, lang: l.lang, text });
    const rate = rateOf(l.speed);
    return { text, rate, voice, note, engine: voice.engine, id: voice.id, key: JSON.stringify([text, rate, voice.engine, voice.id, sampleRate]) };
  });
  const todo = [...new Map(jobs.filter((j) => !spoken.has(j.key)).map((j) => [j.key, j])).values()];
  if (todo.length) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-voice-'));
    try {
      todo.forEach((j, i) => { j.file = path.join(dir, `line-${i}.wav`); });
      const chars = todo.reduce((n, j) => n + j.text.length, 0);
      const timeout = patience + chars * 40;
      if (phoneVoice()) for (const j of todo) await phoneVoice().say(j);
      else if (process.platform === 'win32') {
        const done = await winJob({ op: 'speak', lines: todo.map(({ text, rate, engine, id, file }) => ({ text, rate, engine, id, file })) }, { signal, timeout });
        const bad = done.find((x) => x.error);
        if (bad) throw new Error(`Windows could not say "${todo.find((j) => j.file === bad.file)?.text.slice(0, 60)}": ${bad.error}`);
      } else {
        for (const j of todo) {
          const textFile = `${j.file}.txt`;
          await fsp.writeFile(textFile, j.text, 'utf8');
          const [cmd, args] = speakCommand({ ...j, cmd: espeak }, textFile);
          const r = await run(cmd, args, { signal, timeout });
          if (r.code !== 0) throw new Error(`${cmd} could not say "${j.text.slice(0, 60)}"${r.err ? `: ${r.err.split('\n')[0].slice(0, 200)}` : ''}.`);
        }
      }
      for (const j of todo) {
        const wav = decodeWav(await fsp.readFile(j.file));
        const left = trimVoice(resample(wav.left, wav.sampleRate, sampleRate), sampleRate);
        if (!left.length) throw new Error(`The voice ${j.voice.name} (${j.voice.lang}) said nothing for "${j.text.slice(0, 60)}": it cannot read that text. Give lang, or another voice.`);
        spoken.set(j.key, { left, right: left, sampleRate });
      }
    } finally { await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  }
  const out = jobs.map((j) => { const pcm = spoken.get(j.key); spoken.delete(j.key); spoken.set(j.key, pcm); return { pcm, duration: pcm.left.length / pcm.sampleRate, voice: j.voice, note: j.note, key: j.key }; });
  const keep = new Set(jobs.map((j) => j.key));
  for (const k of spoken.keys()) { if (spoken.size <= 60) break; if (!keep.has(k)) spoken.delete(k); }
  return out;
}

// ------------------------------------------------------------------ speech in a sound spec

const SPEECH_TYPE = /^(speech|say|voice|voice_?over|spoken|talk|tts|narration|narrator|dialogue)$/i;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isSpeechLayer = (l) => isObj(l) && (SPEECH_TYPE.test(String(l.type || '').replace(/[\s-]+/g, '_')) || (!l.type && (l.say != null || l.text != null)));
export function hasSpeech(spec, depth = 0) {
  if (!isObj(spec) || depth > 4) return false;
  return spec.say != null || (Array.isArray(spec.layers) && spec.layers.some(isSpeechLayer))
    || (Array.isArray(spec.sequence) && spec.sequence.some((i) => isObj(i) && (i.say != null || hasSpeech(i.sound ?? i.spec, depth + 1))));
}

const seconds = (v) => {
  const m = /^\s*(\d+(?:\.\d+)?|\.\d+)\s*(ms|s)?\s*$/i.exec(String(v ?? ''));
  const n = m ? Number(m[1]) * (/^ms$/i.test(m[2] || '') ? 0.001 : 1) : 0;
  return Number.isFinite(n) ? n : 0;
};
// say: "text", ["line", "line"], or [{ text, voice, start }]: as speech layers.
const sayLayers = ({ say, voice, lang, speed }) => (Array.isArray(say) ? say : [say]).filter((x) => x != null && x !== '')
  .map((x) => ({ type: 'speech', voice, lang, speed, ...(isObj(x) ? x : { text: String(x) }) }));

// The spec with every spoken line made into samples: { spec, lines: [{ at, duration, text, voice, lang }], warnings }.
// Lines that give no start follow one another. speak is speakLines (a stand-in in the tests).
export async function withSpeech(input, { signal, speak = speakLines } = {}) {
  if (!hasSpeech(input)) return { spec: input, lines: [], warnings: [] };
  const wanted = [];
  const walk = (src, at, depth) => {
    const s = { ...src };
    let layers = Array.isArray(s.layers) ? s.layers : [];
    if (s.say != null) {
      layers = [...layers, ...sayLayers(s)];
      delete s.say; delete s.voice; delete s.lang;
      if (s.preset == null) delete s.speed;
    }
    if (layers.length) s.layers = layers.map((l) => {
      if (!isSpeechLayer(l)) return l;
      const { text, say, line, voice, lang, language, speed, rate, duration, type, at: at2, start, ...rest } = l;
      const layer = { ...rest, type: 'speech', start: at2 ?? start };
      wanted.push({ text: text ?? say ?? line, voice, lang: lang ?? language, speed: speed ?? rate, layer, at, group: s });
      return layer;
    });
    if (Array.isArray(s.sequence) && depth < 4) s.sequence = s.sequence.map((i) => {
      if (!isObj(i)) return i;
      const when = at + seconds(i.at ?? i.start);
      if (i.say != null) { const { say, voice, lang, speed, ...rest } = i; return { ...rest, sound: walk({ layers: sayLayers({ say, voice, lang, speed }) }, when, depth + 1) }; }
      const key = i.sound != null ? 'sound' : 'spec';
      return isObj(i[key]) && hasSpeech(i[key]) ? { ...i, [key]: walk(i[key], when, depth + 1) } : i;
    });
    return s;
  };
  const spec = walk(input, 0, 0);
  if (!wanted.length) return { spec, lines: [], warnings: [] };
  if (wanted.length > MAX_LINES) throw new Error(`That is ${wanted.length} spoken lines; one sound takes at most ${MAX_LINES}.`);
  const rate = Number(input.sample_rate ?? input.sampleRate);
  const made = await speak(wanted.map(({ text, voice, lang, speed }) => ({ text, voice, lang, speed })), { sampleRate: [22050, 44100, 48000].includes(rate) ? rate : 48000, signal });
  const after = new Map(); // a list of layers -> when its last line ended
  const lines = wanted.map((w, i) => {
    const m = made[i];
    const start = w.layer.start == null || w.layer.start === '' ? (after.has(w.group) ? after.get(w.group) + GAP : 0) : seconds(w.layer.start);
    w.layer.start = start; w.layer.pcm = m.pcm;
    after.set(w.group, start + m.duration);
    return { at: w.at + start, duration: m.duration, text: String(w.text).trim(), voice: m.voice.name, lang: m.voice.lang, note: m.note };
  });
  const warnings = [...new Set(lines.map((l) => l.note).filter(Boolean))].map((n) => `${n[0].toUpperCase()}${n.slice(1)}.`);
  const byTime = [...lines].sort((a, b) => a.at - b.at);
  for (let i = 1; i < byTime.length; i++) if (byTime[i].at < byTime[i - 1].at + byTime[i - 1].duration - 0.05) warnings.push(`Two spoken lines overlap at ${byTime[i].at.toFixed(1)} s: start the second at ${(byTime[i - 1].at + byTime[i - 1].duration + GAP).toFixed(1)} s, or leave start out so it follows.`);
  return { spec, lines, warnings: warnings.slice(0, 6) };
}

// "0.0-2.3 s "Welcome back" (Microsoft Zira, en-US)", for the result.
export const speechNote = (lines) => (lines.length
  ? `Spoken with this computer's own voice: ${lines.slice(0, 20).map((l) => `${l.at.toFixed(1)}-${(l.at + l.duration).toFixed(1)} s "${l.text.length > 60 ? `${l.text.slice(0, 57)}…` : l.text}" (${l.voice}, ${l.lang})`).join('; ')}${lines.length > 20 ? `; and ${lines.length - 20} more` : ''}.`
  : '');
