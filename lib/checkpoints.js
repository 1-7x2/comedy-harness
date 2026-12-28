// File checkpoints: before an AI tool changes a file, its old content is kept, so the changes can be undone later:
// everything since a message (rewind), or one file (revert). Kept next to the chats, per chat and per turn (the
// user message that started it):
//   <data>/checkpoints/<chat>/<turn>.json   { turn, at, files: { "<full path>": { existed, blob, after } } }
//   <data>/checkpoints/<chat>/blobs/<sha1>  the content before the first change in that turn (any bytes)
// "after" is the content's hash after the tool's last change, so a rewind can tell whether someone changed the file
// since (then it asks before overwriting it). Only the file tools are covered (write_file, edit_file, multi_edit,
// apply_patch, notebook_edit, package_app); what a command changes joins the record at the end of the turn, from the
// workspace snapshots (lib/snapshots.js turnChanges, recordShellChanges below), when Git is there to take them.
// A message you send while the AI works (public/steering.js) can be gone back to, too: from then on a change goes into a second
// record as well, by that message ({ kind: 'mid', of: <turn> }). It is listed only when asked for ({ mid: true }).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const MAX_FILE = 8 * 1024 * 1024; // bigger files are changed without a copy (and the rewind says so)
const MAX_TURNS = 80;             // per chat; the oldest go first
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const sha = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
const key = (f) => path.resolve(f);
const same = (a, b) => key(a).toLowerCase() === key(b).toLowerCase();

let ROOT = '';
export function configureCheckpoints({ dataDir }) { ROOT = path.join(dataDir, 'checkpoints'); }
const chatDir = (chat) => path.join(ROOT, chat);
const turnFile = (chat, turn) => path.join(chatDir(chat), `${turn}.json`);
const ok = (chat, turn) => ROOT && ID.test(String(chat || '')) && ID.test(String(turn || ''));

async function readJson(f) { try { return JSON.parse(await fsp.readFile(f, 'utf8')); } catch { return null; } }
async function writeJson(f, v) { await fsp.mkdir(path.dirname(f), { recursive: true }); const tmp = `${f}.${process.pid}.tmp`; await fsp.writeFile(tmp, JSON.stringify(v)); await fsp.rename(tmp, f); }
const locks = new Map(); // one change at a time per turn record
async function locked(k, fn) {
  const prev = locks.get(k) || Promise.resolve();
  let done; const mine = new Promise((r) => { done = r; });
  const chain = prev.then(() => mine);
  locks.set(k, chain);
  await prev;
  try { return await fn(); } finally { done(); if (locks.get(k) === chain) locks.delete(k); }
}

// The records a change goes into. ctx.turn: { chat, id, mid (the last message sent while it worked) }, or { chat, id, of } for one of those itself.
function recordsOf(ctx) {
  const { chat, id, mid, of } = ctx?.turn || {}; if (!ok(chat, id)) return [];
  return [{ chat, turn: id, of }, ...(ok(chat, mid) && mid !== id ? [{ chat, turn: mid, of: id }] : [])];
}
const recordAt = async ({ chat, turn, of }) => (await readJson(turnFile(chat, turn))) || { turn, at: Date.now(), ...(of ? { kind: 'mid', of } : {}), files: {} };

// Before a tool changes (or deletes) a file. ctx: { turn: { chat, id } } from the app or the CLI.
export async function beforeChange(ctx, file) { for (const r of file ? recordsOf(ctx) : []) await keepBefore(r, file); }
async function keepBefore(r, file) {
  const { chat, turn } = r;
  await locked(`${chat}/${turn}`, async () => {
    const rec = await recordAt(r);
    if (Object.keys(rec.files).some((f) => same(f, file))) return; // the first state in this turn is the one kept
    let existed = false; let blob = null; let big = false;
    try {
      const st = await fsp.stat(file);
      if (st.isFile()) {
        existed = true;
        if (st.size > MAX_FILE) big = true;
        else {
          const buf = await fsp.readFile(file);
          blob = sha(buf);
          const bf = path.join(chatDir(chat), 'blobs', blob);
          if (!fs.existsSync(bf)) { await fsp.mkdir(path.dirname(bf), { recursive: true }); await fsp.writeFile(bf, buf); }
        }
      }
    } catch { /* not there yet: a new file */ }
    rec.files[key(file)] = { existed, blob, big };
    await writeJson(turnFile(chat, turn), rec);
  });
  await prune(chat);
}
// Files a command changed during the turn (lib/snapshots.js turnChanges): each one the file tools did not already
// record goes in with its content from before the turn, so it is undone with the rest. entries: [{ file, existed,
// before (Buffer when it existed) }]. Returns how many were added.
export async function recordShellChanges(ctx, entries = []) {
  const [r] = recordsOf(ctx); if (!r || !entries.length) return 0;
  const { chat, turn } = r; let added = 0;
  await locked(`${chat}/${turn}`, async () => {
    const rec = await recordAt(r);
    for (const e of entries) {
      if (!e?.file || Object.keys(rec.files).some((f) => same(f, e.file))) continue; // a file tool's copy is older
      let blob = null; let big = false;
      if (e.existed) {
        const buf = Buffer.isBuffer(e.before) ? e.before : null;
        if (!buf) continue; // no copy of it, so it cannot be put back
        if (buf.length > MAX_FILE) big = true;
        else {
          blob = sha(buf);
          const bf = path.join(chatDir(chat), 'blobs', blob);
          if (!fs.existsSync(bf)) { await fsp.mkdir(path.dirname(bf), { recursive: true }); await fsp.writeFile(bf, buf); }
        }
      }
      let after = null;
      try { after = sha(await fsp.readFile(e.file)); } catch { /* deleted by the command */ }
      rec.files[key(e.file)] = { existed: !!e.existed, blob, big, after, by: 'command' };
      added++;
    }
    if (added) await writeJson(turnFile(chat, turn), rec);
  });
  if (added) await prune(chat);
  return added;
}
// After the tool changed it: what it looks like now.
export async function afterChange(ctx, file) {
  for (const { chat, turn } of file ? recordsOf(ctx) : []) await locked(`${chat}/${turn}`, async () => {
    const rec = await readJson(turnFile(chat, turn));
    const k = rec && Object.keys(rec.files).find((f) => same(f, file));
    if (!k) return;
    try { rec.files[k].after = sha(await fsp.readFile(file)); } catch { rec.files[k].after = null; } // deleted
    await writeJson(turnFile(chat, turn), rec);
  });
}

// Folders a tool made for a file, and where it moved one to: an undo takes the empty folders away again, and moves a file
// back that was too big to be copied.
async function noteIn(ctx, change) {
  for (const r of recordsOf(ctx)) await locked(`${r.chat}/${r.turn}`, async () => {
    const rec = await recordAt(r);
    change(rec); await writeJson(turnFile(r.chat, r.turn), rec);
  });
}
export const createdFolder = (ctx, dir) => noteIn(ctx, (rec) => { rec.dirs = [...new Set([...(rec.dirs || []), key(dir)])]; });
export const movedAway = (ctx, from, to) => noteIn(ctx, (rec) => { const k = Object.keys(rec.files).find((f) => same(f, from)); if (k) rec.files[k].movedTo = key(to); });

async function turnsOf(chat) {
  if (!ROOT || !ID.test(String(chat || ''))) return [];
  let names = [];
  try { names = (await fsp.readdir(chatDir(chat))).filter((n) => n.endsWith('.json')); } catch { return []; }
  const list = [];
  for (const n of names) { const r = await readJson(path.join(chatDir(chat), n)); if (r?.files) list.push(r); }
  list.sort((a, b) => a.at - b.at); const mids = list.filter((r) => r.kind === 'mid'); if (!mids.length) return list;
  const turns = list.filter((r) => r.kind !== 'mid'); // (each of those behind its turn, whichever was written first)
  return [...turns.flatMap((r) => [r, ...mids.filter((x) => x.of === r.turn)]), ...mids.filter((x) => !turns.some((r) => r.turn === x.of))];
}
async function prune(chat) {
  const list = await turnsOf(chat);
  for (const r of list.slice(0, Math.max(0, list.length - MAX_TURNS))) await fsp.rm(turnFile(chat, r.turn), { force: true });
}

// The turns of a chat that changed files: [{ turn, at, kind, by, files: [{ path, existed, big }] }], oldest first.
// by: who made a rewind record (undo_changes), so a redo finds its own undo and not the page's. mid: with the ones of messages sent while it worked.
export async function listCheckpoints(chat, { mid = false } = {}) {
  return (await turnsOf(chat)).filter((r) => mid || r.kind !== 'mid').map((r) => ({ turn: r.turn, at: r.at, kind: r.kind || 'turn', by: r.by || '', ...(r.of ? { of: r.of } : {}), files: Object.entries(r.files).map(([p, f]) => ({ path: p, existed: f.existed, big: !!f.big })) }));
}

// What each file was before the given turn (or before the chat's first change, for one file): its earliest copy in
// that turn or any later one. A rewind record is the state before an undo (what a redo puts back): it is only used
// when it is the record asked for, or undoing "all" would include states no turn ever left behind.
async function planBack(chat, { turn, file } = {}) {
  const list = await turnsOf(chat);
  const from = turn ? list.findIndex((r) => r.turn === turn) : 0;
  if (from < 0) return null;
  const single = !!turn && list[from].kind === 'rewind';
  const used = single ? [list[from]] : list.slice(from).filter((r) => r.kind !== 'rewind');
  const plan = new Map(); // path -> { existed, blob, big, after }
  for (const r of used) {
    for (const [p, f] of Object.entries(r.files)) {
      if (file && !same(p, file)) continue;
      const k = [...plan.keys()].find((x) => same(x, p)) || p;
      if (!plan.has(k)) plan.set(k, { ...f });
      plan.get(k).after = f.after; // the newest change decides whether someone touched it since
      if (f.movedTo) plan.get(k).movedTo = f.movedTo; else delete plan.get(k).movedTo;
    }
  }
  return { plan, turns: used, mid: !!turn && list[from].kind === 'mid' };
}
// Where a file that was too big to be copied is now, when a move took it there: undo moves it back.
function movedCopy(plan, p) {
  let at = plan.get(p)?.movedTo;
  for (let i = 0; at && i < 20; i++) { if (fs.existsSync(at)) return at; const k = [...plan.keys()].find((x) => same(x, at)); at = k ? plan.get(k).movedTo : ''; }
  return '';
}
async function hashNow(file) { try { return sha(await fsp.readFile(file)); } catch { return null; } }

// Puts the files back. dryRun: only says what would happen. A file changed since the AI's last change (by the user
// or a command) is a conflict, left alone unless force. The current state is kept first as a checkpoint of its own
// ("before the rewind"), so a rewind can be undone too. by: who asked (undo_changes), kept on that record.
export async function restore(chat, { turn, file, dryRun = false, force = false, by = '' } = {}) {
  const got = await planBack(chat, { turn, file });
  if (!got) throw new Error('That checkpoint isn’t there anymore.');
  const items = [];
  const back = new Map(); // big file -> where it is now
  for (const [p, f] of got.plan) if (f.big && f.movedTo && !fs.existsSync(p)) { const at = movedCopy(got.plan, p); if (at) back.set(p, at); }
  const leaving = (p) => [...back.values()].some((x) => same(x, p));
  for (const [p, f] of got.plan) {
    if (leaving(p)) continue; // moved back by the file it belongs to
    if (back.has(p)) { items.push({ path: p, action: 'move-back', changedSince: false, existsNow: false }); continue; }
    const now = await hashNow(p);
    const changedSince = f.after !== undefined && now !== f.after;
    items.push({ path: p, action: f.big ? 'skip-big' : f.existed ? 'restore' : 'delete', changedSince, existsNow: now !== null });
  }
  if (dryRun) return { items, turns: got.turns.length };
  const conflicts = items.filter((x) => x.changedSince && x.action !== 'skip-big');
  if (conflicts.length && !force) return { items, conflicts, done: false };
  // Keep what is there now, so this can be undone.
  const safeId = `rewind-${Date.now().toString(36)}`;
  const keep = { turn: safeId, at: Date.now(), kind: 'rewind', files: {} };
  if (by) keep.by = by;
  for (const x of items) {
    if (x.action === 'skip-big' || x.action === 'move-back') continue;
    let existed = false; let blob = null;
    try { const buf = await fsp.readFile(x.path); existed = true; blob = sha(buf); const bf = path.join(chatDir(chat), 'blobs', blob); if (!fs.existsSync(bf)) { await fsp.mkdir(path.dirname(bf), { recursive: true }); await fsp.writeFile(bf, buf); } } catch { /* gone */ }
    keep.files[x.path] = { existed, blob, big: false };
  }
  const restored = []; const failed = [];
  for (const x of items) {
    const f = got.plan.get(x.path);
    try {
      if (x.action === 'skip-big') { failed.push({ path: x.path, why: 'too big to have been copied' }); continue; }
      if (x.action === 'move-back') { await fsp.mkdir(path.dirname(x.path), { recursive: true }); await fsp.rename(back.get(x.path), x.path); restored.push(x.path); continue; }
      if (x.action === 'delete') { await fsp.rm(x.path, { force: true }); restored.push(x.path); continue; }
      const buf = await fsp.readFile(path.join(chatDir(chat), 'blobs', f.blob));
      await fsp.mkdir(path.dirname(x.path), { recursive: true });
      await fsp.writeFile(x.path, buf);
      restored.push(x.path);
    } catch (e) { failed.push({ path: x.path, why: e.message }); }
  }
  if (!file) for (const d of [...new Set(got.turns.flatMap((r) => r.dirs || []))].sort((a, b) => b.length - a.length)) await fsp.rmdir(d).catch(() => {}); // only an empty one goes
  // The undone turns are gone from the list (rewinding twice does nothing); the copy of before the rewind stays.
  // Except for a file that could not be written (open in another program, read-only): its old content is still wanted, for a second try.
  const stuck = failed.filter((x) => got.plan.get(x.path)?.blob || !got.plan.get(x.path)?.big).map((x) => x.path);
  if (!file) for (const r of got.turns) {
    const left = Object.entries(r.files).filter(([p]) => stuck.some((x) => same(x, p)));
    if (left.length) await writeJson(turnFile(chat, r.turn), { ...r, files: Object.fromEntries(left), dirs: [] }); else await fsp.rm(turnFile(chat, r.turn), { force: true });
  }
  // Back to the middle of a turn: its own record stays, and knows the files as they are now (or the next undo would say that somebody
  // changed them since). A file that is as it was before the turn again is none of its changes any more.
  if (got.mid) for (const { turn: t, kind } of await turnsOf(chat)) if (kind !== 'rewind') await locked(`${chat}/${t}`, async () => {
    const rec = await readJson(turnFile(chat, t)); let changed = false;
    for (const p of restored) { const k = rec && Object.keys(rec.files).find((f) => same(f, p)); if (!k) continue; const was = got.plan.get(p); changed = true; if (rec.files[k].existed === was.existed && rec.files[k].blob === was.blob) delete rec.files[k]; else rec.files[k].after = await hashNow(p); }
    if (changed && !Object.keys(rec.files).length && !rec.dirs?.length) await fsp.rm(turnFile(chat, t), { force: true }); else if (changed) await writeJson(turnFile(chat, t), rec);
  });
  if (Object.keys(keep.files).length) { for (const x of items) if (keep.files[x.path]) keep.files[x.path].after = await hashNow(x.path); await writeJson(turnFile(chat, safeId), keep); }
  return { items, restored, failed, done: true, undoId: safeId };
}

// What a file was before this chat first changed it, for one-hunk revert without a snapshot: { existed, text } or null.
export async function beforeContent(chat, file) {
  if (!ROOT || !ID.test(String(chat || '')) || !file) return null;
  const got = await planBack(chat, { file });
  const f = got && [...got.plan.entries()].find(([p]) => same(p, file))?.[1];
  if (!f || f.big) return null;
  if (!f.existed) return { existed: false, text: '' };
  try { return { existed: true, text: await fsp.readFile(path.join(chatDir(chat), 'blobs', f.blob), 'utf8') }; } catch { return null; }
}

// A chat's checkpoints go with it when what was said moves to another chat (an IDE chat that starts over, cli.js).
export async function moveCheckpoints(from, to) {
  if (!ROOT || !ID.test(String(from || '')) || !ID.test(String(to || ''))) return;
  await fsp.rename(chatDir(from), chatDir(to)).catch(() => {}); // (none: nothing changed in that chat)
}
export async function dropCheckpoints(chat) {
  if (!ROOT || !ID.test(String(chat || ''))) return;
  await fsp.rm(chatDir(chat), { recursive: true, force: true }).catch(() => {});
}
