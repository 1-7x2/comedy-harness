// Durable model streams (roadmap Step 19). A model's reply is kept on the server as it arrives, before it is passed
// on: the bytes go to DATA/runtime/streams/<id>.bin and to every window reading it. The window that asked for it going
// away (a reload, a crash) does not stop it; only Stop does (stop / stopSession), or nobody reading it for a long while.
// A window that comes back reads the reply again from byte 0 with the same parser it used the first time (replay +
// live tail), so the reply carries on where it is now.
//
// A stream the server lost (it closed while a reply came in) is loaded back as "cut": the window reads what arrived
// and its network retry goes on from where the reply stopped (public/netretry.js).
import fs from 'node:fs';
import path from 'node:path';

const ID_RE = /^[A-Za-z0-9_.:-]{1,160}$/;
export const isStreamId = (id) => typeof id === 'string' && ID_RE.test(id);
const fileId = (id) => id.replace(/[:]/g, '_');

export function createStreamStore({
  dir = '',
  keepMs = 60 * 60 * 1000, // finished streams are kept an hour for a window that comes back
  orphanMs = 10 * 60 * 1000, // nobody reading a stream that still runs for this long: it is stopped (it costs money)
  maxBytes = 64 * 1024 * 1024,
  now = () => Date.now(),
  onEvent = () => {},
} = {}) {
  const recs = new Map(); // id -> record
  if (dir) { try { fs.mkdirSync(dir, { recursive: true }); } catch { /* read-only: memory only */ } }

  const metaOf = (r) => ({ id: r.id, sessionId: r.sessionId, messageId: r.messageId, turnId: r.turnId, kind: r.kind, provider: r.provider, status: r.status, statusCode: r.statusCode, contentType: r.contentType, size: r.size, startedAt: r.startedAt, endedAt: r.endedAt || 0, readers: r.readers.size, clientGone: !!r.clientGone });
  const writeMeta = (r) => {
    if (!dir || r.noDisk) return;
    try { fs.writeFileSync(path.join(dir, `${fileId(r.id)}.json`), JSON.stringify(metaOf(r))); } catch { r.noDisk = true; }
  };

  // Streams a previous server left behind: what arrived is kept, and they count as cut off.
  if (dir) {
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { /* none */ }
    for (const n of names) {
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
        if (!isStreamId(meta.id)) continue;
        const ended = meta.endedAt || meta.startedAt || 0;
        const bin = path.join(dir, `${fileId(meta.id)}.bin`);
        if (now() - ended > keepMs || !fs.existsSync(bin)) { try { fs.rmSync(path.join(dir, n), { force: true }); fs.rmSync(bin, { force: true }); } catch { /* gone */ } continue; }
        const data = fs.readFileSync(bin);
        const rec = { ...meta, status: meta.status === 'open' ? 'cut' : meta.status, chunks: data.length ? [data] : [], size: data.length, readers: new Set(), ac: null, fd: null, endedAt: meta.endedAt || now(), restored: true };
        recs.set(rec.id, rec);
      } catch { /* a broken record: skipped */ }
    }
  }

  function open({ id, sessionId = '', messageId = '', turnId = '', kind = 'model', provider = '', ac = null } = {}) {
    if (!isStreamId(id)) throw new Error('bad stream id');
    const old = recs.get(id);
    if (old && old.status === 'open') { try { old.ac?.abort(); } catch { /* gone */ } finish(old, 'stopped'); }
    const rec = { id, sessionId: String(sessionId), messageId: String(messageId), turnId: String(turnId), kind, provider, status: 'open', statusCode: 0, contentType: '', size: 0, chunks: [], readers: new Set(), ac, startedAt: now(), endedAt: 0, fd: null, clientGone: false, orphanTimer: null };
    if (dir) {
      try { rec.fd = fs.openSync(path.join(dir, `${fileId(id)}.bin`), 'w'); } catch { rec.noDisk = true; }
    }
    recs.set(id, rec);
    writeMeta(rec);
    onEvent('stream.opened', metaOf(rec));
    return rec;
  }

  // The reply's status and type, once the provider answered (a replay answers with the same).
  function head(rec, statusCode, contentType) {
    rec.statusCode = statusCode; rec.contentType = contentType || 'application/octet-stream';
    writeMeta(rec);
  }

  // Written at once, not by a stream that writes a moment later: the server could close in that moment, and the last words a
  // window had shown were gone. (About 8 microseconds for a piece of a reply.)
  function toDisk(rec, buf) {
    if (rec.fd === null) return;
    try { for (let at = 0; at < buf.length;) at += fs.writeSync(rec.fd, buf, at); } catch { closeFile(rec); rec.noDisk = true; }
  }
  function closeFile(rec) {
    if (rec.fd === null) return;
    try { fs.closeSync(rec.fd); } catch { /* gone */ }
    rec.fd = null;
  }

  // Kept first (on disk, in memory), then passed to every reader.
  function write(rec, chunk) {
    if (!rec || rec.status !== 'open') return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (rec.size + buf.length > maxBytes) { try { rec.ac?.abort(); } catch { /* gone */ } finish(rec, 'error'); return; }
    toDisk(rec, buf);
    rec.chunks.push(buf);
    rec.size += buf.length;
    for (const r of [...rec.readers]) { try { r.chunk(buf); } catch { rec.readers.delete(r); } }
  }

  function finish(rec, status = 'done') {
    if (!rec || rec.status !== 'open') return;
    rec.status = status;
    rec.endedAt = now();
    clearTimeout(rec.orphanTimer);
    closeFile(rec);
    writeMeta(rec);
    for (const r of [...rec.readers]) { try { r.end(status); } catch { /* gone */ } }
    rec.readers.clear();
    onEvent('stream.ended', metaOf(rec));
  }

  // The window that asked for it went away: the reply goes on, kept here. Nobody coming back for orphanMs stops it.
  function clientGone(rec) {
    if (!rec || rec.status !== 'open') return;
    rec.clientGone = true;
    writeMeta(rec);
    onEvent('stream.detached', metaOf(rec));
    armOrphan(rec);
  }
  function armOrphan(rec) {
    clearTimeout(rec.orphanTimer);
    if (rec.status !== 'open' || rec.readers.size) return;
    rec.orphanTimer = setTimeout(() => { if (rec.status === 'open' && !rec.readers.size) { try { rec.ac?.abort(); } catch { /* gone */ } finish(rec, 'stopped'); } }, orphanMs);
    rec.orphanTimer.unref?.();
  }

  // Everything from byte `from` on, then the rest as it arrives. Returns a function that stops reading.
  function attach(id, { from = 0, chunk, end }) {
    const rec = recs.get(id);
    if (!rec) return null;
    let skip = Math.max(0, Math.floor(Number(from) || 0));
    for (const c of rec.chunks) {
      if (skip >= c.length) { skip -= c.length; continue; }
      chunk(skip ? c.subarray(skip) : c); skip = 0;
    }
    if (rec.status !== 'open') { end(rec.status); return () => {}; }
    const reader = { chunk, end };
    rec.readers.add(reader);
    clearTimeout(rec.orphanTimer);
    return () => { rec.readers.delete(reader); if (rec.clientGone) armOrphan(rec); };
  }

  function stop(id) {
    const rec = recs.get(id);
    if (!rec || rec.status !== 'open') return false;
    try { rec.ac?.abort(); } catch { /* gone */ }
    finish(rec, 'stopped');
    return true;
  }
  function stopSession(sessionId) {
    let n = 0;
    for (const rec of recs.values()) if (rec.sessionId === sessionId && rec.status === 'open' && stop(rec.id)) n++;
    return n;
  }

  const get = (id) => recs.get(id) || null;
  const meta = (id) => (recs.has(id) ? metaOf(recs.get(id)) : null);
  const text = (id) => (recs.has(id) ? Buffer.concat(recs.get(id).chunks).toString('utf8') : '');
  // The newest stream of a message (a network retry makes another one for the same message).
  function latestFor(sessionId, messageId = '') {
    let best = null;
    for (const r of recs.values()) {
      if (r.sessionId !== sessionId || (messageId && r.messageId !== messageId)) continue;
      if (!best || r.startedAt >= best.startedAt) best = r;
    }
    return best ? metaOf(best) : null;
  }
  const list = (sessionId = '') => [...recs.values()].filter((r) => !sessionId || r.sessionId === sessionId).map(metaOf);

  function sweep() {
    const t = now();
    for (const r of [...recs.values()]) {
      if (r.status === 'open' || t - (r.endedAt || r.startedAt) < keepMs) continue;
      recs.delete(r.id);
      if (dir) { try { fs.rmSync(path.join(dir, `${fileId(r.id)}.json`), { force: true }); fs.rmSync(path.join(dir, `${fileId(r.id)}.bin`), { force: true }); } catch { /* gone */ } }
    }
  }
  const sweepTimer = setInterval(sweep, Math.min(keepMs, 5 * 60 * 1000));
  sweepTimer.unref?.();

  function stopAll() {
    clearInterval(sweepTimer);
    for (const r of recs.values()) { clearTimeout(r.orphanTimer); if (r.status === 'open') { try { r.ac?.abort(); } catch { /* gone */ } finish(r, 'stopped'); } }
  }

  return { open, head, write, finish, clientGone, attach, stop, stopSession, get, meta, text, latestFor, list, sweep, stopAll };
}
