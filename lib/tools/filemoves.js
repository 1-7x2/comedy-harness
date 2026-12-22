// move_file, copy_file and delete_file on this PC: for files of any kind and whole folders. Nothing is ever written over,
// what is deleted goes to the Recycle Bin (Trash), and undo_changes puts all of it back (lib/checkpoints.js).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { moveToBin, moveTo } from '../recyclebin.js';
import { decodeText } from '../textfile.js';

const KEEP = 2000; // files in one folder that undo remembers one by one
const size = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1000 ? `${Math.round(n / 1000)} KB` : `${n} bytes`);
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
const lstat = async (p) => { try { return await fsp.lstat(p); } catch { return null; } };

// The files in a folder, links not followed. more: there are more than `max`.
async function filesIn(dir, max = KEEP) {
  const files = []; let bytes = 0; let more = false; const todo = [dir];
  while (todo.length && !more) {
    const d = todo.pop();
    for (const e of await fsp.readdir(d, { withFileTypes: true }).catch(() => [])) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) todo.push(p);
      else { if (files.length >= max) { more = true; break; } files.push(p); bytes += (await lstat(p))?.size || 0; }
    }
  }
  return { files, bytes, more };
}

export function createFileMoves({ resolveIn, beforeChange, afterChange, createdFolder = async () => {}, movedAway = async () => {}, changeProblem, makeFileChange, observe, markCreated, createdHere, withFileLocks, keepDir, dataDir = '', allowed = () => '' }) {
  const shown = (ws, f) => { const r = ws ? path.relative(resolveIn(ws, '.'), f) : ''; return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.split(path.sep).join('/') : f; };
  const isRoot = (f) => path.dirname(f) === f;
  // Folders whose loss is never what was meant.
  function vital(f, ws) {
    const same = (a) => a && path.resolve(a).toLowerCase() === f.toLowerCase(); const holds = (a) => a && `${path.resolve(a)}${path.sep}`.toLowerCase().startsWith(`${f}${path.sep}`.toLowerCase());
    if (isRoot(f)) return 'is a whole drive';
    if (same(os.homedir()) || holds(os.homedir())) return 'is the user\'s home folder, or holds it';
    if (ws && (same(resolveIn(ws, '.')) || holds(resolveIn(ws, '.')))) return 'is the working folder itself, or holds it';
    if (path.basename(f).toLowerCase() === '.git') return 'is the project\'s Git history';
    if (dataDir && (same(dataDir) || holds(dataDir) || `${f}${path.sep}`.toLowerCase().startsWith(`${path.resolve(dataDir)}${path.sep}`.toLowerCase())) && !/[\\/]scratchpad([\\/]|$)/i.test(f)) return 'holds Comedy Harness\'s own data';
    return '';
  }
  const want = (v, what) => { const s = String(v ?? '').trim(); if (!s) throw new Error(`${what} is required`); return s; };
  async function source(args, ws, verb) {
    const p = want(args.path, 'path'); if (/[*?]/.test(p) && !(await lstat(resolveIn(ws, p)))) throw new Error(`${p} has a wildcard in it. Name one file or folder (find_files lists them), and call this once for each.`);
    const full = resolveIn(ws, p).replace(/[\\/]+$/, '') || resolveIn(ws, p); const st = await lstat(full);
    if (!st) throw new Error(`${p} does not exist, so there is nothing to ${verb}. find_files finds it by name.`);
    return { p, full, st, folder: st.isDirectory() };
  }
  // Where it goes: an existing folder (or a name that ends in a slash) takes it in, as in every file manager.
  async function target(args, ws, from) {
    const to = want(args.to ?? args.destination ?? args.new_path, 'to'); let full = resolveIn(ws, to); const st = await lstat(full); const samePlace = full.toLowerCase() === from.full.toLowerCase();
    if (!samePlace && (st?.isDirectory() || /[\\/]$/.test(to))) full = path.join(full, path.basename(from.full));
    if (full === from.full) throw new Error(`${to} is where ${from.p} is already.`);
    if (from.folder && `${full}${path.sep}`.toLowerCase().startsWith(`${from.full}${path.sep}`.toLowerCase()) && !samePlace) throw new Error(`${from.p} can't go into itself.`);
    if (!samePlace && await lstat(full)) throw new Error(`${shown(ws, full)} is already there, and nothing is written over. Choose another name, or delete it first if the user wants that.`);
    return full;
  }
  // The folders that have to be made for it: undo takes the empty ones away again.
  async function makeRoom(ctx, full) {
    const made = []; for (let d = path.dirname(full); !fs.existsSync(d); d = path.dirname(d)) made.push(d);
    await fsp.mkdir(path.dirname(full), { recursive: true }); for (const d of made) await createdFolder(ctx, d);
  }
  const listOf = async (x) => (x.folder ? filesIn(x.full) : { files: [x.full], bytes: x.st.size, more: false });
  const textOf = async (f) => { try { const st = await fsp.lstat(f); if (!st.isFile() || st.size > 400_000) return null; return decodeText(await fsp.readFile(f))?.text ?? null; } catch { return null; } };
  const tests = (list, ws, ctx) => { for (const f of list.files) { const why = changeProblem({ id: ctx?.sessionId, ws, turn: ctx?.turn, file: f, kind: 'delete', existed: true }); if (why) throw new Error(why); } };
  // A folder can hold a file that a rule protects: every one of them is looked at.
  const rules = (list, ws, kind) => { for (const f of list.files) { const why = allowed(ws, f, kind); if (why) throw new Error(why); } };
  const noUndo = (list) => (list.more ? ` It holds more than ${plural(KEEP, 'file')}, so undo_changes can't put it back.` : '');
  const what = (x, list) => (x.folder ? ` (a folder with ${list.more ? `more than ${KEEP.toLocaleString('en-US')} files` : plural(list.files.length, 'file')}, ${size(list.bytes)})` : ` (${size(list.bytes)})`);

  async function relocate(args, ws, ctx, copy) {
    const from = await source(args, ws, copy ? 'copy' : 'move'); if (from.p && !copy) { const why = vital(from.full, ws); if (why) throw new Error(`${from.p} ${why}, so it is not moved.`); }
    const to = await target(args, ws, from);
    return withFileLocks([from.full, to], async () => {
      const list = await listOf(from); rules(list, ws, copy ? 'read_file' : 'edit_file'); if (!copy) tests(list, ws, ctx); const dest = (f) => (from.folder ? path.join(to, path.relative(from.full, f)) : to);
      const texts = new Map(); for (const f of list.files.slice(0, 40)) texts.set(f, await textOf(f));
      if (!list.more) for (const f of list.files) { if (!copy) await beforeChange(ctx, f); await beforeChange(ctx, dest(f)); }
      await makeRoom(ctx, to); if (from.folder) await createdFolder(ctx, to);
      if (copy) await fsp.cp(from.full, to, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true }); else await moveTo(from.full, to);
      const changes = [];
      for (const f of list.more ? [] : list.files) {
        const d = dest(f); const mine = createdHere(ctx?.sessionId, f, ws, ctx?.turn); await afterChange(ctx, d); if (!copy) { await afterChange(ctx, f); await movedAway(ctx, f, d); }
        if (copy || mine) markCreated(ctx?.sessionId, d);
        if (!texts.has(f)) continue; const t = texts.get(f); if (t !== null) observe(ctx?.sessionId, d, t);
        if (!copy) changes.push(makeFileChange(f, ws, 'deleted', t || '', '', `Moved to ${shown(ws, d)}`)); changes.push(makeFileChange(d, ws, 'added', '', t || '', `${copy ? 'Copied' : 'Moved'} from ${shown(ws, f)}`));
      }
      return { text: `${copy ? 'Copied' : 'Moved'} ${shown(ws, from.full)}${what(from, list)} to ${shown(ws, to)}.${noUndo(list)}`, meta: { fileChanges: changes.slice(0, 60) } };
    });
  }
  return {
    move_file: (args = {}, ws, ctx) => relocate(args, ws, ctx, false),
    copy_file: (args = {}, ws, ctx) => relocate(args, ws, ctx, true),
    async delete_file(args = {}, ws, ctx) {
      const x = await source(args, ws, 'delete'); const why = vital(x.full, ws); if (why) throw new Error(`${x.p} ${why}, so it is not deleted. If the user really wants that, they can do it themselves.`);
      return withFileLocks([x.full], async () => {
        const list = await listOf(x); rules(list, ws, 'edit_file'); tests(list, ws, ctx); const texts = new Map(); for (const f of list.files.slice(0, 40)) texts.set(f, await textOf(f));
        if (!list.more) for (const f of list.files) await beforeChange(ctx, f);
        const bin = await moveToBin(x.full, { fallback: keepDir() }); if (!list.more) for (const f of list.files) await afterChange(ctx, f);
        const where = bin.place ? `It is in ${bin.place}` : `This drive has no Recycle Bin, so it was moved to ${bin.path}`;
        return { text: `Deleted ${shown(ws, x.full)}${what(x, list)}. ${where}${list.more || !ctx?.turn?.id ? '.' : ', and undo_changes puts it back.'}${noUndo(list)}`, meta: { fileChanges: [...texts].map(([f, t]) => makeFileChange(f, ws, 'deleted', t || '', '', `Deleted ${shown(ws, f)}`)) } };
      });
    },
  };
}
