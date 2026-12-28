// What changed in the memories, when and by whom: the Memory window's History. One line of JSON per change in
// <data>/memory/history.jsonl, for 30 days (like Recently Deleted). A change or a deletion keeps what was there before, so
// "Put Back" can undo it. And createMemoryKeeper: the app, a terminal and an editor each run their own copy of the
// settings, so what another one saved is picked up instead of written over.
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { MEMORY_SYSTEMS } from '../public/memorykinds.js';

export const HISTORY_DAYS = 30; const MAX = 500; const DAY = 864e5;
export const HISTORY_BY = ['you', 'agent', 'auto', 'learned', 'tidy', 'dream', 'chat', 'import', 'move', 'back'];

export function createMemoryHistory({ dataDir, now = Date.now }) {
  const file = path.join(dataDir, 'memory', 'history.jsonl'); let queue = Promise.resolve();
  const next = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };
  async function lines() {
    let raw; try { raw = await fsp.readFile(file, 'utf8'); } catch { return []; }
    const out = []; const all = raw.split('\n').map((l) => { try { return l.trim() ? JSON.parse(l) : null; } catch { return null; } });
    for (const x of all) { if (x?.mark) { for (const y of out) if (y.at >= x.from && !y.chat && x.of?.includes(`${y.kind}|${y.ref || y.name}`)) Object.assign(y, x.mark); } else if (x && x.id && Number(x.at)) out.push(x); }
    return out;
  }
  const fresh = (all) => all.filter((x) => now() - x.at < HISTORY_DAYS * DAY).slice(-MAX);
  async function write(all) {
    if (!all.length) { await fsp.rm(file, { force: true }); return; }
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`; await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(tmp, `${all.map((x) => JSON.stringify(x)).join('\n')}\n`, 'utf8'); await fsp.rename(tmp, file).catch(async (e) => { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; });
  }
  let sinceSweep = 40; // the first change of a run also takes out what is too old
  return {
    file,
    // Whose work the changes since `from` were, for Rewind: of: ["<kind>|<id, or a project note's name>"], back: they take back what
    // came from then on. A line of its own, since another program may be writing into the file, too.
    mark({ chat = '', msg = '', back = 0, from = 0, of = [] }) {
      return chat && of.length ? next(() => fsp.appendFile(file, `${JSON.stringify({ mark: { chat, ...(msg ? { msg } : {}), ...(back ? { back } : {}) }, from, of })}\n`, 'utf8')).catch(() => {}) : Promise.resolve();
    },
    add(entries) {
      const list = (Array.isArray(entries) ? entries : [entries]).filter(Boolean).map((e) => ({ id: crypto.randomBytes(6).toString('hex'), at: now(), ...e, by: HISTORY_BY.includes(e.by) ? e.by : 'you' }));
      if (!list.length) return Promise.resolve();
      return next(async () => {
        await fsp.mkdir(path.dirname(file), { recursive: true }); await fsp.appendFile(file, `${list.map((x) => JSON.stringify(x)).join('\n')}\n`, 'utf8');
        sinceSweep += list.length; if (sinceSweep < 40) return; sinceSweep = 0;
        const all = await lines(); const keep = fresh(all); if (keep.length < all.length) await write(keep);
      }).catch(() => { /* the history is a help: a full disk never stops a memory from being saved */ });
    },
    // Newest first, without the whole text of what was there before (hasItem says it can come back).
    list({ kind = '', key = '', limit = 200 } = {}) { return next(async () => fresh(await lines()).filter((x) => (!kind || x.kind === kind) && (!key || x.key === key)).reverse().slice(0, limit)); },
    get(id) { return next(async () => (await lines()).find((x) => x.id === id) || null); },
    drop(test) { return next(async () => { const all = await lines(); const keep = all.filter((x) => !test(x)); if (keep.length < all.length) await write(keep); return all.length - keep.length; }); },
    settled: () => queue,
  };
}

// ---- two copies of a list, compared by id
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function changesById(before, after) {
  const was = new Map((before || []).map((x) => [x.id, x])); const is = new Map((after || []).map((x) => [x.id, x]));
  return { added: [...is.values()].filter((x) => !was.has(x.id)), changed: [...is.values()].filter((x) => was.has(x.id) && !same(was.get(x.id), x)).map((x) => ({ old: was.get(x.id), now: x })), removed: [...was.values()].filter((x) => !is.has(x.id)) };
}
// What this process changed (before -> after), done to the list another process saved in the meantime.
export function mergeById(theirs, before, after) {
  const { added, changed, removed } = changesById(before, after); const gone = new Set(removed.map((x) => x.id)); const mine = new Map(changed.map((c) => [c.now.id, c.now]));
  const out = theirs.filter((x) => !gone.has(x.id)).map((x) => mine.get(x.id) || x); const have = new Set(out.map((x) => x.id));
  return [...out, ...[...mine.values(), ...added].filter((x) => !have.has(x.id))]; // (one they deleted and we changed stays: a change is newer work than a deletion)
}
// The history's entries for a list that changed. Pausing or pinning one isn't a change to what is remembered.
export function historyOf(kind, before, after, by = 'you') {
  const { added, changed, removed } = changesById(before, after); const who = (x) => (by !== 'you' ? by : x.by === 'agent' || x.source === 'agent' ? 'agent' : x.source === 'auto' ? 'auto' : 'you');
  return [...added.map((x) => ({ kind, what: 'added', by: who(x), ref: x.id, text: x.text })),
    ...changed.filter((c) => c.old.text !== c.now.text || (c.old.category || '') !== (c.now.category || '')).map((c) => ({ kind, what: 'changed', by, ref: c.now.id, text: c.now.text, before: c.old.text, item: c.old })),
    ...removed.map((x) => ({ kind, what: 'removed', by, ref: x.id, text: x.text, item: x }))];
}

const LISTS = { memories: 'chats', savedInfo: 'saved' }; const SWITCHES = MEMORY_SYSTEMS.map((x) => x.key);
const copy = (list) => (list || []).map((x) => ({ ...x }));
export function createMemoryKeeper({ file, getSettings, history }) {
  const stamp = () => { try { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}`; } catch { return ''; } };
  let seen = stamp(); let had = null; const snap = () => { const s = getSettings(); had = Object.fromEntries([...Object.keys(LISTS).map((k) => [k, copy(s[k])]), ...SWITCHES.map((k) => [k, s[k]])]); };
  snap();
  // The lists as they are on disk, when another process wrote the file since; null when it didn't.
  const theirs = () => {
    const at = stamp(); if (at === seen) return null;
    try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); seen = at; return Object.fromEntries([...Object.keys(LISTS).map((k) => [k, Array.isArray(j[k]) ? j[k] : null]), ...SWITCHES.map((k) => [k, j[k]])]); } catch { return null; } // (half written: next time)
  };
  return {
    // Before the memories are read or changed: what another process saved comes in first.
    fresh() {
      const disk = theirs(); if (!disk) return false; const s = getSettings();
      for (const k of Object.keys(LISTS)) if (disk[k]) s[k] = mergeById(disk[k], had[k], s[k] || []);
      for (const k of SWITCHES) if (typeof disk[k] === 'boolean' && disk[k] !== had[k]) { if (s[k] === had[k]) s[k] = disk[k]; had[k] = disk[k]; } // (turned on or off there; ours stands when it was changed here too)
      for (const k of Object.keys(LISTS)) if (disk[k]) had[k] = copy(disk[k]);
      return true;
    },
    // Right before the settings are written: the changes go into the history, with who made them.
    beforeSave(by = 'you') { this.fresh(); const s = getSettings(); history?.add(Object.entries(LISTS).flatMap(([k, kind]) => historyOf(kind, had[k], s[k] || [], by))); },
    saved() { seen = stamp(); snap(); },
  };
}
