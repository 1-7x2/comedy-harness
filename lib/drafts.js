// What is typed, attached, quoted and queued in a chat's message box, kept on disk so it survives the app closing,
// a crash, a restart or the computer shutting down (like Claude's and T3 Code's composers). One file per chat:
// <data>/drafts/<chat id>.json = { id, text, attachments, quotes, queued, at, chat }. chat: the folder, model and mode
// of a chat that has not been sent yet (it has no saved chat file), so the app can open it again as it was.
// The page saves the text often (small) and the attachments only when they change (they can be big).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_DRAFTS = 300;               // the oldest go first
const MAX_TEXT = 200000;              // characters of typed text
const MAX_FILE = 150 * 1024 * 1024;   // a draft bigger than this keeps its text and drops its attachments
const MAX_QUEUED = 20;
const MAX_QUOTES = 8;

let DIR = '';
export function configureDrafts({ dataDir }) { DIR = dataDir ? path.join(dataDir, 'drafts') : ''; }
const fileOf = (id) => path.join(DIR, `${id}.json`);
const okId = (id) => !!DIR && ID.test(String(id || ''));

// Windows refuses a rename for a moment when another program has the file open (antivirus, indexer, OneDrive).
async function atomicWrite(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  await fsp.writeFile(tmp, data);
  for (let i = 0; ; i++) {
    try { await fsp.rename(tmp, file); return; } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 12) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
      await new Promise((r) => setTimeout(r, 40 + i * 25));
    }
  }
}
async function readJson(f) { try { return JSON.parse(await fsp.readFile(f, 'utf8')); } catch { return null; } }

// Saves go one after another per chat, so an older copy never overwrites a newer one.
const chains = new Map();
function locked(id, fn) {
  const p = (chains.get(id) || Promise.resolve()).then(fn, fn);
  chains.set(id, p.catch(() => {}));
  return p;
}

const str = (v, n) => String(v ?? '').slice(0, n);
// What may be kept: plain data only, nothing the page is still reading.
export function cleanDraft(d = {}, before = null) {
  const out = { text: str(d.text, MAX_TEXT), at: Number(d.at) > 0 ? Number(d.at) : Date.now() };
  // attachments left out of a save: the ones saved before stay (the text is saved far more often than files change)
  const atts = Array.isArray(d.attachments) ? d.attachments : before?.attachments;
  out.attachments = (Array.isArray(atts) ? atts : []).filter((a) => a && typeof a === 'object' && !a.loading).map(({ loading, progress, ...a }) => a).slice(0, 50);
  const quotes = Array.isArray(d.quotes) ? d.quotes : before?.quotes;
  out.quotes = (Array.isArray(quotes) ? quotes : []).filter((q) => q && String(q.text || '').trim()).slice(0, MAX_QUOTES).map((q) => ({ text: str(q.text, 4000), ...(q.msg ? { msg: str(q.msg, 80) } : {}), ...(q.role ? { role: q.role === 'user' ? 'user' : 'assistant' } : {}), ...(q.whole ? { whole: true } : {}) }));
  const queued = Array.isArray(d.queued) ? d.queued : before?.queued;
  out.queued = (Array.isArray(queued) ? queued : []).map((t) => str(t, MAX_TEXT)).filter((t) => t.trim()).slice(0, MAX_QUEUED);
  const chat = d.chat && typeof d.chat === 'object' ? d.chat : before?.chat;
  if (chat && typeof chat === 'object') {
    out.chat = {};
    if (typeof chat.workspace === 'string') out.chat.workspace = chat.workspace.slice(0, 1000);
    for (const k of ['noFolder', 'noProject']) if (chat[k]) out.chat[k] = true;
    if (chat.model && typeof chat.model === 'object') out.chat.model = { provider: str(chat.model.provider, 80), name: str(chat.model.name, 200) };
    if (typeof chat.mode === 'string') out.chat.mode = chat.mode.slice(0, 40);
  }
  return out;
}
const empty = (d) => !d.text.trim() && !d.attachments.length && !d.quotes.length && !d.queued.length;

export async function listDrafts() {
  if (!DIR) return [];
  let names = [];
  try { names = (await fsp.readdir(DIR)).filter((n) => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) {
    const d = await readJson(path.join(DIR, n));
    const id = n.slice(0, -5);
    if (d && ID.test(id)) out.push({ ...d, id });
  }
  return out.sort((a, b) => (b.at || 0) - (a.at || 0));
}

export async function getDraft(id) { return okId(id) ? readJson(fileOf(id)) : null; }

// Writes one chat's draft; an empty one is removed. Returns { ok, dropped } (dropped: the attachments were too big).
export async function putDraft(id, d) {
  if (!okId(id)) throw new Error('bad id');
  return locked(id, async () => {
    const before = Array.isArray(d?.attachments) && Array.isArray(d?.quotes) && Array.isArray(d?.queued) && d?.chat && typeof d.chat === 'object' ? null : await readJson(fileOf(id));
    const next = cleanDraft(d, before);
    if (empty(next)) { await fsp.rm(fileOf(id), { force: true }); return { ok: true, removed: true }; }
    let body = JSON.stringify({ id, ...next });
    let dropped = false;
    if (body.length > MAX_FILE) { dropped = true; next.attachments = []; body = JSON.stringify({ id, ...next }); }
    await atomicWrite(fileOf(id), body);
    await prune();
    return { ok: true, dropped };
  });
}

export async function dropDraft(id) {
  if (!okId(id)) return;
  await locked(id, () => fsp.rm(fileOf(id), { force: true }).catch(() => {}));
}

let pruning = null;
async function prune() {
  if (pruning) return pruning;
  pruning = (async () => {
    let names = [];
    try { names = (await fsp.readdir(DIR)).filter((n) => n.endsWith('.json')); } catch { return; }
    if (names.length <= MAX_DRAFTS) return;
    const dated = names.map((n) => { try { return { n, t: fs.statSync(path.join(DIR, n)).mtimeMs }; } catch { return { n, t: 0 }; } }).sort((a, b) => a.t - b.t);
    for (const x of dated.slice(0, dated.length - MAX_DRAFTS)) await fsp.rm(path.join(DIR, x.n), { force: true }).catch(() => {});
  })().finally(() => { pruning = null; });
  return pruning;
}
