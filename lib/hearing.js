// The hearing plugin in Node (public/plugins/hearing.js): the CLI's sound attachments and listen_to_sound, the sound
// engine's check of its own renders (lib/media create_sound), and the store that keeps the app's attached sounds (and videos) for
// listen_to_sound and the video tools (/api/sounds).
//
// Decoding: WAV is read here in plain JS. Other formats need a decoder on this computer: ffmpeg when it is on the
// PATH (Windows, macOS, Linux), or macOS's own afconvert. Without one, the sound is not measured and the note says
// why. Nothing is downloaded.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { measurePart } from '../public/hearing/measure.js';
import { drawSoundPicture, stackPictures, freqRange } from '../public/hearing/picture.js';
import { MAX_SOUND_SECONDS } from '../public/plugins/hearing.js';
import { encodePng } from './media/png.js';

// ---------------------------------------------------------------- WAV, every channel
export function readWav(buf, { maxSeconds = MAX_SOUND_SECONDS } = {}) {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let fmt = null; let start = -1; let size = 0;
  for (let pos = 12; pos + 8 <= buf.length;) {
    const id = buf.toString('ascii', pos, pos + 4); const len = buf.readUInt32LE(pos + 4); const body = pos + 8;
    if (id === 'fmt ' && body + 16 <= buf.length) {
      fmt = { tag: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
      if (fmt.tag === 0xfffe && len >= 40 && body + 26 <= buf.length) fmt.tag = buf.readUInt16LE(body + 24);
    } else if (id === 'data') { start = body; size = len === 0xffffffff || len === 0 ? buf.length - body : Math.min(len, buf.length - body); break; }
    pos = body + len + (len & 1);
  }
  if (!fmt || start < 0 || !fmt.channels || !fmt.rate) throw new Error('the WAV file has no sound data');
  if (![1, 3].includes(fmt.tag)) throw new Error(`WAV format ${fmt.tag} is not plain PCM or float`);
  const bytes = Math.ceil(fmt.bits / 8); const stride = bytes * fmt.channels;
  let frames = Math.floor(size / stride);
  const fullDuration = frames / fmt.rate;
  frames = Math.min(frames, Math.floor(maxSeconds * fmt.rate));
  const read = fmt.tag === 3
    ? fmt.bits === 32 ? (o) => buf.readFloatLE(o) : fmt.bits === 64 ? (o) => buf.readDoubleLE(o) : null
    : fmt.bits === 8 ? (o) => (buf[o] - 128) / 128 : fmt.bits === 16 ? (o) => buf.readInt16LE(o) / 32768
      : fmt.bits === 24 ? (o) => { let v = buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16); if (v & 0x800000) v |= ~0xffffff; return v / 8388608; }
        : fmt.bits === 32 ? (o) => buf.readInt32LE(o) / 2147483648 : null;
  if (!read) throw new Error(`${fmt.bits}-bit WAV is not supported`);
  const chCount = Math.min(6, fmt.channels);
  const channels = Array.from({ length: chCount }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) {
    const base = start + i * stride;
    for (let c = 0; c < chCount; c++) { const v = read(base + c * bytes); channels[c][i] = Number.isFinite(v) ? v : 0; }
  }
  return { channels, sampleRate: fmt.rate, fullDuration, cut: fullDuration > maxSeconds + 0.01 ? maxSeconds : 0 };
}

// ---------------------------------------------------------------- other formats, with a decoder on this computer
const run = (cmd, args, timeoutMs = 120000) => new Promise((resolve) => {
  let err = '';
  let child;
  try { child = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { resolve({ code: -1, err: e.message, missing: true }); return; }
  const timer = setTimeout(() => child.kill(), timeoutMs);
  child.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
  child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, err: e.message, missing: e.code === 'ENOENT' }); });
  child.on('close', (code) => { clearTimeout(timer); resolve({ code, err }); });
});
const ffmpegBin = () => process.env.COMEDY_FFMPEG || 'ffmpeg';
// A sound or video file's sound as WAV, through ffmpeg (or afconvert on macOS). Returns { channels, sampleRate, … }
// or throws with what to do.
async function decodeWithTool(file, { maxSeconds = MAX_SOUND_SECONDS } = {}) {
  const out = path.join(os.tmpdir(), `comedy-hear-${process.pid}-${crypto.randomBytes(5).toString('hex')}.wav`);
  try {
    let r = await run(ffmpegBin(), ['-v', 'error', '-nostdin', '-y', '-i', file, '-vn', '-t', String(maxSeconds), '-acodec', 'pcm_f32le', '-f', 'wav', out]);
    if (r.missing && process.platform === 'darwin') r = await run('afconvert', ['-f', 'WAVE', '-d', 'LEF32', file, out]);
    if (r.missing) throw new Error('no decoder for this format on this computer: WAV is read without one; for MP3, M4A, OGG, FLAC and the rest install ffmpeg (or convert the file to WAV)');
    if (r.code !== 0) throw new Error(`the decoder could not read it${r.err ? `: ${String(r.err).trim().split('\n').slice(-1)[0].slice(0, 200)}` : ''}`);
    const pcm = readWav(await fsp.readFile(out), { maxSeconds });
    return { ...pcm, decoded: true };
  } finally { fsp.rm(out, { force: true }).catch(() => {}); }
}

// A sound file's (or a video file's sound track's) samples.
export async function readSoundFile(file, opts = {}) {
  const fd = await fsp.open(file, 'r');
  const head = Buffer.alloc(12);
  try { await fd.read(head, 0, 12, 0); } finally { await fd.close(); }
  if (head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WAVE') return readWav(await fsp.readFile(file), opts);
  return decodeWithTool(file, opts);
}

// ---------------------------------------------------------------- measuring and drawing
// The Sound Sheet's numbers for pcm (and its picture as a PNG data URL). w: { start, end, lo, hi }.
export function hearPcm(pcm, { picture = true, width = 1280, height = 720, title, ...w } = {}) {
  const { part, m } = measurePart(pcm, w);
  if (pcm.decoded) m.h.decoded = true;
  if (pcm.cut) { m.h.cut = pcm.cut; m.h.fullDuration = pcm.fullDuration; }
  let pic = null;
  if (picture) {
    const band = w.lo || w.hi ? freqRange(pcm.sampleRate, [w.lo ? w.lo / 1.5 : 0, w.hi ? w.hi * 1.5 : 0]) : null;
    pic = drawSoundPicture(part, m, { width, height, offset: m.h.offset || 0, band, title });
  }
  return { h: m.h, picture: pic, track: m.track };
}
export const pictureDataUrl = (pic) => (pic ? `data:image/png;base64,${encodePng({ width: pic.width, height: pic.height, data: pic.data }).toString('base64')}` : null);
export const stackDataUrl = (pics, names) => pictureDataUrl(stackPictures(pics, names));

// ---------------------------------------------------------------- the app's store of attached sounds and videos
// The page measures a sound when it is attached; listen_to_sound decodes it again later, so its bytes are kept here
// (DATA/sounds/<sha-256>.<ext>), at most 200 MB a file and 2 GB in all (the least recently used go first). The hidden
// video tools (public/plugins/videotools.js) read attached videos again from here too: one with a sound track is kept
// when its sound is measured, one without when it is attached (app.js keepVideo).
export const SOUND_FILE_MAX = 200 * 1024 * 1024;
export const SOUND_STORE_MAX = 2 * 1024 * 1024 * 1024;
const ID_RE = /^[a-f0-9]{40}(\.[a-z0-9]{1,5})?$/;
export function soundStore(dataDir, { cap = SOUND_STORE_MAX } = {}) {
  const dir = path.join(dataDir, 'sounds');
  const prune = async () => {
    const names = await fsp.readdir(dir).catch(() => []);
    const files = (await Promise.all(names.filter((n) => ID_RE.test(n)).map(async (n) => { const st = await fsp.stat(path.join(dir, n)).catch(() => null); return st ? { n, size: st.size, t: st.mtimeMs } : null; }))).filter(Boolean);
    let total = files.reduce((a, f) => a + f.size, 0);
    for (const f of files.sort((a, b) => a.t - b.t)) { if (total <= cap) break; await fsp.rm(path.join(dir, f.n), { force: true }).catch(() => {}); total -= f.size; }
  };
  return {
    dir,
    async put(buf, name = '') {
      if (!buf?.length) throw new Error('empty sound');
      if (buf.length > SOUND_FILE_MAX) throw new Error('sound over 200 MB');
      const ext = (/\.([a-z0-9]{1,5})$/i.exec(String(name))?.[1] || '').toLowerCase();
      const id = `${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 40)}${ext ? `.${ext}` : ''}`;
      await fsp.mkdir(dir, { recursive: true });
      const file = path.join(dir, id);
      if (!fs.existsSync(file)) {
        const part = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.part`;
        try { await fsp.writeFile(part, buf); await fsp.rename(part, file); }
        catch (e) { await fsp.rm(part, { force: true }).catch(() => {}); if (!fs.existsSync(file)) throw e; }
      }
      else { const now = new Date(); await fsp.utimes(file, now, now).catch(() => {}); }
      await prune();
      return id;
    },
    file(id) {
      if (!ID_RE.test(String(id))) return null;
      const file = path.join(dir, id);
      return fs.existsSync(file) ? file : null;
    },
    prune,
  };
}
// The routes: POST /api/sounds?name=… (the file's bytes) → { id }; GET /api/sounds/<id> → the bytes.
export function hearingRoutes(dataDir) {
  const store = soundStore(dataDir);
  return async (req, res, url) => {
    if (url.pathname === '/api/sounds' && req.method === 'POST') {
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > SOUND_FILE_MAX) { res.writeHead(413, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'sound over 200 MB' })); return true; } chunks.push(c); }
      try {
        const id = await store.put(Buffer.concat(chunks), url.searchParams.get('name') || '');
        res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id }));
      } catch (e) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); }
      return true;
    }
    const m = /^\/api\/sounds\/([^/]+)$/.exec(url.pathname);
    if (m && req.method === 'GET') {
      let id = '';
      try { id = decodeURIComponent(m[1]); } catch { id = ''; }
      const file = id ? store.file(id) : null;
      if (!file) { res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'that sound is no longer kept' })); return true; }
      const now = new Date(); fsp.utimes(file, now, now).catch(() => {});
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      fs.createReadStream(file).pipe(res);
      return true;
    }
    return false;
  };
}
