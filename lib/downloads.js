// Everything Comedy Harness downloads or unpacks, in one place (2026-12-07). The download bar above the message box
// (public/downloads.js) shows it while it runs, and logs/downloads.log keeps a line for each start, step and end, so
// a freeze or a crash can be traced to what was running. A download that never finished (the app closed or crashed
// while it ran) is reported once on the next start ("Didn't finish last time").
//
// Any new download goes through here:
//   const d = beginDownload({ name: 'Go 1.27.4', kind: 'code-tools', from: url });
//   const buf = await readBody(res, d);        // bytes as they arrive (and their checksum)
//   d.step('unpack');                          // 'download' | 'verify' | 'unpack' | 'install' | 'build' | 'update'
//   d.done();  /  d.fail(error);  /  d.stop();  (stop: the user stopped it)
// or: await withDownload({ name, kind, step: 'install' }, async (d) => { … }).
//
// The watchdog (watchStalls) writes logs/stalls.log when the event loop is held for more than 2 s, with what was
// downloading then: the server runs in the desktop app's main process, and a held loop is a frozen window.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const STEPS = ['download', 'verify', 'unpack', 'install', 'build', 'update'];
export const KINDS = ['code-tools', 'plugin', 'mcp', 'model', 'update', 'obsidian', 'ide', 'setup'];

let logFile = '';
const active = new Map(); // id → entry
const recent = []; // newest first, finished in this run or interrupted in the last
let version = 1;
let seq = 0;
const waiters = new Set();
let lastBump = 0;
let bumpTimer = null;

const now = () => Date.now();
const hostOf = (u) => { try { return new URL(String(u)).host; } catch { return String(u || '').slice(0, 80); } };
const pub = (e) => ({ id: e.id, name: e.name, kind: e.kind, from: e.from, step: e.step, received: e.received, total: e.total, startedAt: e.startedAt, rate: e.rate, state: e.state, error: e.error || '', finishedAt: e.finishedAt || 0, wasStep: e.wasStep || '' });

function bump({ soon = false } = {}) {
  // Progress changes many times a second: tell the page at most 4 times a second. Starts and ends go at once.
  if (soon && now() - lastBump < 250) { if (!bumpTimer) bumpTimer = setTimeout(() => { bumpTimer = null; bump(); }, 250 - (now() - lastBump)); bumpTimer.unref?.(); return; }
  lastBump = now();
  version++;
  for (const w of waiters) w();
  waiters.clear();
}
function writeLog(ev, e, extra = {}) {
  if (!logFile) return;
  const line = { t: new Date().toISOString(), pid: process.pid, id: e.id, ev, name: e.name, kind: e.kind, ...(e.from ? { from: e.from } : {}), ...extra };
  try {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, `${JSON.stringify(line)}\n`);
    const st = fs.statSync(logFile);
    if (st.size > 512 * 1024) { const b = fs.readFileSync(logFile); fs.writeFileSync(logFile, b.subarray(b.indexOf(10, b.length - 256 * 1024) + 1)); }
  } catch { /* the log is a convenience */ }
}
function keepRecent(e) {
  recent.unshift(e);
  if (recent.length > 20) recent.length = 20;
}

// One download. name: what it is, as people know it ("Go 1.27.4", "gemma4:e4b"); kind: what asked for it (KINDS);
// from: the address or the command it comes from (only its host is kept).
export function beginDownload({ name, kind = 'code-tools', from = '', total = 0, step = 'download' } = {}) {
  const e = { id: `${process.pid.toString(36)}-${(++seq).toString(36)}-${now().toString(36)}`, name: String(name || 'download').slice(0, 120), kind: KINDS.includes(kind) ? kind : 'code-tools',
    from: /^https?:/i.test(from) ? hostOf(from) : String(from || '').slice(0, 80), step: STEPS.includes(step) ? step : 'download',
    received: 0, total: Number(total) || 0, startedAt: now(), rate: 0, state: 'running', samples: [] };
  active.set(e.id, e);
  writeLog('start', e, { step: e.step, ...(e.total ? { total: e.total } : {}) });
  bump();
  let ended = false;
  const end = (state, error = '') => {
    if (ended) return;
    ended = true;
    active.delete(e.id);
    Object.assign(e, { state, error: String(error || '').slice(0, 300), finishedAt: now() });
    writeLog(state === 'done' ? 'done' : state === 'stopped' ? 'stopped' : 'fail', e, { ms: e.finishedAt - e.startedAt, ...(e.received ? { bytes: e.received } : {}), ...(error ? { error: e.error } : {}) });
    keepRecent(e);
    bump();
  };
  return {
    id: e.id,
    progress(received, total) {
      if (ended) return;
      e.received = Math.max(0, Number(received) || 0);
      if (total != null && Number(total) > 0) e.total = Number(total);
      // Speed over the last 3 s.
      const t = now();
      e.samples.push([t, e.received]);
      while (e.samples.length > 2 && t - e.samples[0][0] > 3000) e.samples.shift();
      const [t0, r0] = e.samples[0];
      e.rate = t - t0 > 400 ? Math.max(0, Math.round(((e.received - r0) * 1000) / (t - t0))) : e.rate;
      bump({ soon: true });
    },
    step(s) {
      if (ended || !STEPS.includes(s) || s === e.step) return;
      e.step = s; e.rate = 0; e.samples = [];
      writeLog('step', e, { step: s });
      bump();
    },
    rename(n) { if (!ended && n) { e.name = String(n).slice(0, 120); bump(); } },
    done() { end('done'); },
    fail(err) { end('failed', err?.message || err || 'failed'); },
    stop() { end('stopped'); },
  };
}

// Runs fn(d) as one download: done when it returns, failed when it throws (and the error goes on).
export async function withDownload(info, fn) {
  const d = beginDownload(info);
  try { const r = await fn(d); d.done(); return r; } catch (err) { d.fail(err); throw err; }
}

// A fetch Response's body as a Buffer, with the bar's progress and, when asked, its checksum worked out as it comes
// (hashing hundreds of MB at the end held the app up). hashes: { sha256?, sha512? } → digests in hex on the result.
export async function readBody(res, d, { hashes = [], max = 0 } = {}) {
  const total = Number(res.headers?.get?.('content-length')) || 0;
  const hs = Object.fromEntries(hashes.map((h) => [h, crypto.createHash(h)]));
  const parts = [];
  let got = 0;
  d?.progress(0, total);
  for await (const chunk of res.body || []) {
    got += chunk.length;
    if (max && got > max) throw new Error(`it is larger than ${Math.round(max / 1048576)} MB`);
    for (const h of Object.values(hs)) h.update(chunk);
    parts.push(chunk);
    d?.progress(got);
  }
  const buf = Buffer.concat(parts);
  buf.digests = Object.fromEntries(Object.entries(hs).map(([k, h]) => [k, h.digest('hex')]));
  return buf;
}

// A big fetch Response written straight to a file (Ollama's Windows setup is 2 GB: never all in memory), with the bar's
// progress and its SHA-256 worked out as it comes. A wrong checksum deletes the file and throws.
export async function saveBody(res, file, d, { sha256 = '' } = {}) {
  const total = Number(res.headers?.get?.('content-length')) || 0;
  const h = crypto.createHash('sha256');
  d?.progress(0, total);
  const out = fs.createWriteStream(file);
  // A file that can't be written (a full disk, a folder that went away) ends the download with its error.
  const broke = new Promise((_, reject) => out.once('error', reject));
  broke.catch(() => {});
  let got = 0;
  try {
    for await (const chunk of res.body || []) {
      got += chunk.length;
      h.update(chunk);
      if (!out.write(chunk)) await Promise.race([new Promise((r) => out.once('drain', r)), broke]);
      d?.progress(got);
    }
    await Promise.race([new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve()))), broke]);
  } catch (e) { out.destroy(); fs.rmSync(file, { force: true }); throw e; }
  const digest = h.digest('hex');
  if (sha256 && digest !== String(sha256).toLowerCase()) { fs.rmSync(file, { force: true }); throw new Error('the download didn’t match its checksum'); }
  return { file, size: got, sha256: digest };
}

// A model download through Ollama (its /api/pull), for the proxy that passes the reply on to the page (server.js).
// The reply is a line of JSON for each step: "pulling <digest>" with each layer's total and completed bytes,
// "verifying sha256 digest", "writing manifest", "success", or { error }. end(err, status): err 'stopped' when the
// page let go of it (Cancel), an Error when the connection broke.
export function watchOllamaPull(model) {
  const d = beginDownload({ name: String(model || 'model').slice(0, 120), kind: 'model', from: 'Ollama' });
  const layers = new Map();
  const text = new TextDecoder();
  let rest = '';
  let error = '';
  let ok = false;
  const line = (l) => {
    let j; try { j = JSON.parse(l); } catch { return; }
    if (j?.error) { error = String(j.error); return; }
    const st = String(j?.status || '');
    if (st === 'success') ok = true;
    else if (j.digest && Number(j.total) > 0) {
      layers.set(j.digest, [Number(j.completed) || 0, Number(j.total)]);
      let got = 0; let total = 0;
      for (const [a, b] of layers.values()) { got += a; total += b; }
      d.progress(got, total);
    } else if (/^verifying/i.test(st)) d.step('verify');
    else if (/^writing|^removing/i.test(st)) d.step('install');
  };
  return {
    chunk(c) {
      rest += text.decode(c, { stream: true });
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const l of lines) line(l);
    },
    end(err, status) {
      if (rest) { line(rest); rest = ''; }
      if (error) d.fail(error);
      else if (ok) d.done();
      else if (err === 'stopped') d.stop();
      else if (err) d.fail(err);
      else d.fail(status && status >= 400 ? `HTTP ${status}` : 'it didn’t finish');
    },
  };
}

// What the bar shows: what runs now, and what finished lately (newest first).
export function downloadsState() {
  return { version, active: [...active.values()].map(pub), recent: recent.map(pub), log: logFile };
}
// Waits until something changes after `since` (at most ms), then answers: the bar's long poll.
export function waitDownloads(since, ms = 25000) {
  if (Number(since) !== version) return Promise.resolve(downloadsState());
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); waiters.delete(done); resolve(downloadsState()); };
    const timer = setTimeout(done, Math.max(0, Math.min(ms, 60000)));
    timer.unref?.();
    waiters.add(done);
  });
}
// The bar's ✕ on a finished, failed or interrupted entry.
export function dismissDownload(id) {
  const i = recent.findIndex((e) => e.id === id);
  if (i < 0) return false;
  recent.splice(i, 1);
  bump();
  return true;
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// Where the log goes (<data>/logs/downloads.log), and what the last run left unfinished. settled(entry): true for one that
// doesn't matter any more (the download of an update that is in place now): the log keeps it, the bar doesn't show it.
export function initDownloads(dataDir, { settled = () => false } = {}) {
  if (!dataDir) return;
  const file = path.join(dataDir, 'logs', 'downloads.log');
  if (logFile === file) return;
  logFile = file;
  let text = '';
  try { const b = fs.readFileSync(file); text = b.subarray(Math.max(0, b.length - 256 * 1024)).toString('utf8'); } catch { return; }
  const open = new Map();
  for (const l of text.split('\n')) {
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (!j?.id) continue;
    if (j.ev === 'start') open.set(j.id, { ...j, step: j.step || 'download' });
    else if (j.ev === 'step' && open.has(j.id)) open.get(j.id).step = j.step;
    else if (['done', 'fail', 'stopped', 'interrupted'].includes(j.ev)) open.delete(j.id);
  }
  for (const j of open.values()) {
    if (j.pid === process.pid || alive(j.pid)) continue; // still running in another Comedy Harness (the CLI, a second copy)
    const e = { id: j.id, name: j.name, kind: j.kind, from: j.from || '', step: j.step, wasStep: j.step, received: 0, total: 0, startedAt: Date.parse(j.t) || 0, rate: 0, state: 'interrupted', finishedAt: 0 };
    writeLog('interrupted', e, { step: j.step, since: j.t });
    if (!settled(e)) keepRecent(e);
  }
  if (open.size) bump();
}

// Logs a held event loop (more than limit ms) with what was downloading, to stalls.log through log(text).
let stallTimer = null;
export function watchStalls(log, { every = 500, limit = 2000 } = {}) {
  if (stallTimer) return;
  let last = performance.now();
  stallTimer = setInterval(() => {
    const t = performance.now();
    const held = t - last - every;
    last = t;
    if (held < limit) return;
    const running = [...active.values()].map((e) => `${e.name} (${e.step})`).join(', ');
    log(`The event loop was held for ${(held / 1000).toFixed(1)} s${running ? `; downloading: ${running}` : '; nothing was downloading'}.`);
  }, every);
  stallTimer.unref?.();
}
