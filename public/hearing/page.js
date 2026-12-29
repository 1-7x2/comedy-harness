// The hearing plugin in the page (public/plugins/hearing.js): a sound file, or a video's sound track, is decoded with
// Web Audio, measured and drawn in a worker (worker.js), and its bytes are kept by the server (/api/sounds) so
// listen_to_sound can decode it again later.
import { MAX_SOUND_SECONDS, decodeRate } from '/plugins/hearing.js';

let worker = null; let seq = 0;
const waiting = new Map();
function hearingWorker() {
  if (worker) return worker;
  worker = new Worker('/hearing/worker.js', { type: 'module' });
  worker.onmessage = (e) => {
    const w = waiting.get(e.data?.id);
    if (!w) return;
    waiting.delete(e.data.id);
    if (e.data.error) w.reject(new Error(e.data.error)); else w.resolve(e.data);
  };
  worker.onerror = (e) => {
    for (const w of waiting.values()) w.reject(new Error(e.message || 'the sound worker stopped'));
    waiting.clear();
    worker?.terminate(); worker = null;
  };
  return worker;
}
const work = (msg, transfer = []) => new Promise((resolve, reject) => {
  const id = ++seq;
  waiting.set(id, { resolve, reject });
  hearingWorker().postMessage({ ...msg, id }, transfer);
});

// How long a sound or video file plays, from its header (nothing decoded); NaN when it can't tell in time.
export function probeDuration(blob, { video = false, timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    const el = document.createElement(video ? 'video' : 'audio');
    const url = URL.createObjectURL(blob);
    let done = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); el.removeAttribute('src'); el.load?.(); URL.revokeObjectURL(url); resolve(v); };
    const timer = setTimeout(() => finish(NaN), timeoutMs);
    el.preload = 'metadata'; el.muted = true;
    el.onloadedmetadata = () => finish(Number.isFinite(el.duration) ? el.duration : NaN);
    el.onerror = () => finish(NaN);
    el.src = url;
  });
}
// A WAV file's own sample rate (so it is measured at its own rate), or 0.
function wavRate(bytes) {
  const v = new DataView(bytes);
  const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (v.byteLength < 36 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return 0;
  for (let p = 12; p + 16 <= v.byteLength;) {
    const size = v.getUint32(p + 4, true);
    if (tag(p) === 'fmt ') return v.getUint32(p + 12, true);
    p += 8 + size + (size & 1);
  }
  return 0;
}
// Decode a sound (or a video's sound track). seconds: its length when known. Returns { channels, sampleRate,
// decoded } (decoded: the rate is Web Audio's, not the file's own).
export async function decodeSound(bytes, { seconds = NaN } = {}) {
  if (Number(seconds) > MAX_SOUND_SECONDS + 1) throw new Error(`longer than ${Math.round(MAX_SOUND_SECONDS / 60)} minutes, too long to measure here`);
  const own = wavRate(bytes);
  const rate = decodeRate(seconds, own);
  const ctx = new OfflineAudioContext(1, 1, rate);
  let buf;
  try { buf = await ctx.decodeAudioData(bytes.slice(0)); } catch { throw new Error('this sound format couldn’t be decoded here'); }
  if (!buf?.length) throw new Error('there is no sound in it');
  if (buf.duration > MAX_SOUND_SECONDS + 1) throw new Error(`longer than ${Math.round(MAX_SOUND_SECONDS / 60)} minutes, too long to measure here`);
  const channels = Array.from({ length: Math.min(6, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i).slice());
  return { channels, sampleRate: buf.sampleRate, decoded: own !== buf.sampleRate };
}
// RGBA to a JPEG data URL.
function toJpeg({ width, height, data }) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.buffer, data.byteOffset, width * height * 4), width, height), 0, 0);
  return c.toDataURL('image/jpeg', 0.86);
}
const PICTURE = { width: 1280, height: 720 };

// Measure (and draw) one part of a decoded sound. w: { start, end, lo, hi }; keep: the channels are used again
// later (they are copied to the worker, not handed over).
export async function hearPcm(pcm, { picture = true, title, keep = false, ...w } = {}) {
  const r = await work(jobMsg(pcm, w, picture, title, keep), keep ? [] : pcm.channels.map((c) => c.buffer));
  return { hearing: r.results[0].h, picture: r.picture ? toJpeg(r.picture) : null };
}
// Two parts side by side (listen_to_sound's compare_with): both sheets, one picture with both stacked.
export async function hearPair(a, b, { picture = true, names = [] } = {}) {
  const ja = jobMsg(a.pcm, a.w, picture, '', true).jobs[0]; const jb = jobMsg(b.pcm, b.w, picture, '', true).jobs[0];
  const r = await work({ jobs: [ja, jb], names }, [...ja.channels, ...jb.channels].map((c) => c.buffer));
  return { hearings: r.results.map((x) => x.h), picture: r.picture ? toJpeg(r.picture) : null };
}
// The worker's job for one part: the window is cut here (only it is copied), and times still count from the start.
function jobMsg(pcm, w = {}, picture, title, keep) {
  const sr = pcm.sampleRate; const n = pcm.channels[0]?.length || 0;
  const a = Math.max(0, Math.min(n, Math.floor((Number(w.start) || 0) * sr)));
  const b = Number.isFinite(Number(w.end)) && Number(w.end) > 0 ? Math.max(a, Math.min(n, Math.ceil(Number(w.end) * sr))) : n;
  const cut = a > 0 || b < n;
  const channels = cut || keep ? pcm.channels.map((c) => c.slice(a, b)) : pcm.channels;
  return { jobs: [{ channels, sampleRate: sr, offset: a / sr, lo: Number(w.lo) || 0, hi: Number(w.hi) || 0, decoded: !!pcm.decoded, picture: picture ? PICTURE : null, title }] };
}

// Keep a sound's bytes on the server for listen_to_sound; its id, or '' when it can't be kept.
export async function keepSound(bytes, name) {
  try {
    const r = await fetch(`/api/sounds?name=${encodeURIComponent(String(name || '').slice(-60))}`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/octet-stream' }, body: bytes });
    if (!r.ok) return '';
    return String((await r.json()).id || '');
  } catch { return ''; }
}
// A kept sound, decoded again (the last two stay decoded while the app is open).
const decodedCache = new Map();
export async function keptSound(id, { seconds = NaN } = {}) {
  if (decodedCache.has(id)) { const v = decodedCache.get(id); decodedCache.delete(id); decodedCache.set(id, v); return v; }
  const r = await fetch(`/api/sounds/${encodeURIComponent(id)}`, { headers: { 'x-comedy': '1' } });
  if (!r.ok) throw new Error('the sound is no longer kept (attach it again)');
  const pcm = await decodeSound(await r.arrayBuffer(), { seconds });
  decodedCache.set(id, pcm);
  while (decodedCache.size > 2) decodedCache.delete(decodedCache.keys().next().value);
  return pcm;
}

// A sound file (or a video file's sound track) attached in the page: measured, drawn and kept. Returns the fields the
// attachment keeps: { hearing, soundPic, soundId } or { hearingError }.
export async function hearFile(file, { video = false, seconds = NaN } = {}) {
  try {
    const dur = Number.isFinite(seconds) && seconds > 0 ? seconds : await probeDuration(file, { video });
    if (dur > MAX_SOUND_SECONDS + 1) return { hearingError: `longer than ${Math.round(MAX_SOUND_SECONDS / 60)} minutes, too long to measure here` };
    const bytes = await file.arrayBuffer();
    const pcm = await decodeSound(bytes, { seconds: dur });
    const [heard, soundId] = await Promise.all([hearPcm(pcm), keepSound(bytes, file.name)]);
    return { hearing: heard.hearing, soundPic: heard.picture, ...(soundId ? { soundId } : {}) };
  } catch (e) {
    return { hearingError: video && /no sound|could(?:n['’]t| not) be decoded/.test(String(e.message)) ? 'the video has no sound track that could be read' : String(e.message || e) };
  }
}
