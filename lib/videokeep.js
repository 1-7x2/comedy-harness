// The videos the app keeps for the hidden video tools (public/plugins/videotools.js: inspect_frame, scrub_clip and
// diff_frames). The page reads a video's frames when it is attached and sends the file here when the message is sent;
// the tools read it again later, in the page, from here.
//   Where: the chat's scratchpad (lib/workfolders.js), Scratchpad\<chat id>\attachments\<12 hex of its SHA-256>-<name>,
//   so it goes when the chat is deleted (or a week after, for a chat deleted while the app was closed), and the same
//   file sent twice is kept once. The scratchpad's list of drafts leaves the folder out (listScratch).
//   How much: at most 200 MB a video (the app's limit for attaching one) and 2 GB for every chat's kept videos
//   together; past that, the ones used longest ago go first (reading one counts as using it).
// Routes (header x-comedy: 1, like every API call):
//   POST /api/videos/keep?chat=<id>&name=<file name>  the file's bytes      -> { file, size }
//   GET  /api/videos/kept?chat=<id>&file=<file>       the bytes, or 404 { error, gone: true }
//   POST /api/videos/compare { a: { name, data }, b: { name, data }, offset, scale } -> lib/vision compareFrames
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { scratchDir, scratchRoot } from './workfolders.js';
import { KEPT_FOLDER, KEEP_FILE_MAX, KEEP_ALL_MAX } from '../public/plugins/videotools.js';
import { compareFrames } from './vision/index.js';

// <12 hex>-<name>: a name with nothing that could leave the folder or trip Windows, macOS or Linux.
const FILE_RE = /^[a-f0-9]{12}-[^\\/:*?"<>|\x00-\x1f]{1,100}$/;
export const keptDir = (dataDir, chatId) => path.join(scratchDir(dataDir, chatId), KEPT_FOLDER);
export function safeName(name) {
  const base = String(name || '').replace(/^.*[\\/]/, '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/^[.\s]+|[.\s]+$/g, '');
  return (base.length > 100 ? base.slice(-100).replace(/^[.\s]+/, '') : base) || 'video';
}
const bad = (msg, status) => Object.assign(new Error(msg), { status });

// Keeps one video for a chat. source: a Buffer, or chunks to read (the request). -> { file, size, path }
export async function keepVideo(dataDir, chatId, name, source, { fileMax = KEEP_FILE_MAX, allMax = KEEP_ALL_MAX } = {}) {
  if (!String(chatId || '').trim()) throw bad('which chat?', 400);
  const dir = keptDir(dataDir, chatId);
  await fsp.mkdir(dir, { recursive: true });
  const part = path.join(dir, `.part-${crypto.randomBytes(6).toString('hex')}`);
  const hash = crypto.createHash('sha256');
  let size = 0;
  const out = fs.createWriteStream(part);
  const write = (c) => new Promise((resolve, reject) => { out.write(c, (e) => (e ? reject(e) : resolve())); });
  try {
    for await (const chunk of Buffer.isBuffer(source) ? [source] : source) {
      const c = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += c.length;
      if (size > fileMax) throw bad(`video over ${Math.round(fileMax / 1048576)} MB`, 413);
      hash.update(c);
      await write(c);
    }
    await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
    if (!size) throw bad('empty file', 400);
  } catch (e) {
    out.destroy();
    await fsp.rm(part, { force: true }).catch(() => {});
    throw e;
  }
  const file = `${hash.digest('hex').slice(0, 12)}-${safeName(name)}`;
  const full = path.join(dir, file);
  if (fs.existsSync(full)) { await fsp.rm(part, { force: true }).catch(() => {}); const now = new Date(); await fsp.utimes(full, now, now).catch(() => {}); }
  else await fsp.rename(part, full);
  await pruneKeptVideos(dataDir, allMax, { keep: full });
  return { file, size, path: full };
}

// The kept file's full path, or null (a bad name, or it is gone). Reading it marks it used.
export function keptVideoPath(dataDir, chatId, file, { touch = false } = {}) {
  if (!String(chatId || '').trim() || !FILE_RE.test(String(file || ''))) return null;
  const dir = keptDir(dataDir, chatId);
  const full = path.join(dir, String(file));
  if (path.dirname(full) !== dir || !fs.existsSync(full)) return null;
  if (touch) { const now = new Date(); fsp.utimes(full, now, now).catch(() => {}); }
  return full;
}

// Every chat's kept videos: [{ path, size, mtime }].
export async function listKeptVideos(dataDir) {
  const root = scratchRoot(dataDir);
  const out = [];
  let chats = [];
  try { chats = await fsp.readdir(root, { withFileTypes: true }); } catch { return out; }
  for (const c of chats) {
    if (!c.isDirectory()) continue;
    const dir = path.join(root, c.name, KEPT_FOLDER);
    let names = [];
    try { names = await fsp.readdir(dir); } catch { continue; }
    for (const n of names) {
      if (!FILE_RE.test(n)) continue;
      try { const st = await fsp.stat(path.join(dir, n)); if (st.isFile()) out.push({ path: path.join(dir, n), size: st.size, mtime: st.mtimeMs }); } catch { /* gone */ }
    }
  }
  return out;
}
// Keeps every chat's kept videos under `cap` bytes: the ones used longest ago go first (never `keep`). -> removed paths
export async function pruneKeptVideos(dataDir, cap = KEEP_ALL_MAX, { keep = '' } = {}) {
  const files = await listKeptVideos(dataDir);
  let total = files.reduce((n, f) => n + f.size, 0);
  const removed = [];
  for (const f of files.sort((a, b) => a.mtime - b.mtime)) {
    if (total <= cap) break;
    if (keep && path.resolve(f.path) === path.resolve(keep)) continue;
    try { await fsp.rm(f.path, { force: true }); total -= f.size; removed.push(f.path); } catch { /* in use */ }
  }
  return removed;
}

async function readJson(req, max = 64 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > max) throw bad('request too large', 413); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw bad('bad JSON', 400); }
}
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };

// The routes. Returns true when it answered the request.
export function videoKeepRoutes(dataDir, { fileMax = KEEP_FILE_MAX, allMax = KEEP_ALL_MAX } = {}) {
  return async (req, res, url) => {
    const p = url.pathname;
    if (!p.startsWith('/api/videos/')) return false;
    const chat = url.searchParams.get('chat') || '';
    try {
      if (p === '/api/videos/keep' && req.method === 'POST') {
        const declared = Number(req.headers['content-length']);
        if (Number.isFinite(declared) && declared > fileMax) { req.resume(); throw bad(`video over ${Math.round(fileMax / 1048576)} MB`, 413); }
        const kept = await keepVideo(dataDir, chat, url.searchParams.get('name') || 'video', req, { fileMax, allMax });
        json(res, 200, { file: kept.file, size: kept.size });
        return true;
      }
      if (p === '/api/videos/kept' && req.method === 'GET') {
        const full = keptVideoPath(dataDir, chat, url.searchParams.get('file') || '', { touch: true });
        if (!full) { json(res, 404, { error: 'that video is no longer kept', gone: true }); return true; }
        const st = await fsp.stat(full);
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        fs.createReadStream(full).pipe(res);
        return true;
      }
      if (p === '/api/videos/compare' && req.method === 'POST') {
        const { a, b, offset, scale } = await readJson(req);
        if (!a?.data || !b?.data) throw bad('two frames are needed', 400);
        json(res, 200, await compareFrames({ name: String(a.name || 'first'), data: String(a.data).replace(/^data:[^,]*,/, '') }, { name: String(b.name || 'second'), data: String(b.data).replace(/^data:[^,]*,/, '') }, { offset, scale }));
        return true;
      }
    } catch (e) {
      if (!res.headersSent) json(res, e.status || 400, { error: e.message });
      return true;
    }
    return false;
  };
}
