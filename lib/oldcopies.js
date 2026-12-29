// A copy of the old file, where the user can find it (2026-12-09). Before an AI tool changes or deletes a file that
// holds the user's own information (notes, documents, data, settings), or any file that nothing else could bring back
// (a folder without Git), Comedy Harness keeps the file as it was in Documents\Comedy Harness\Backups\<date>\, under
// its own name, and the tool's answer says where: "A copy of the old file is at <path> in case you want anything
// back." The AI passes that sentence on in its reply (COPY_RULE), and the end-of-job report adds it when the reply
// left it out (public/report.js copyLines). The rewind checkpoints (lib/checkpoints.js) still keep every change; those
// are for Rewind and Revert, hidden in the data folder under hashed names, while these are plain files to open.
// Code in a Git project is not copied: Git has it. One copy per file per turn (the state before the first change);
// copies older than 30 days go (sweepOldCopies, at start). Shared by the app and the CLI (both run server.js's tools).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { copySentence } from '../public/report.js';

export const BACKUPS_FOLDER = 'Backups';
export const COPY_NOTE = copySentence; // the sentence and the rule for the models are in public/report.js

// The kinds of file that hold the user's own information: notes and writing, Office files, data, settings.
const IMPORTANT_EXT = new Set(('md markdown mdx txt text rtf org adoc asciidoc rst tex bib ltx '
  + 'docx doc docm dotx odt pages pptx ppt pptm potx odp key xlsx xls xlsm xltx ods numbers csv tsv '
  + 'json jsonc json5 yaml yml toml ini cfg conf config env properties plist xml reg '
  + 'ipynb canvas excalidraw drawio opml ics vcf sql sqlite db kdbx enex').split(/\s+/).filter(Boolean));
const MAX_COPY = 25 * 1024 * 1024; // bigger files are changed without a copy (the checkpoint says so too)
const KEEP_DAYS = 30;

export function importantFile(file) {
  const base = path.basename(String(file || '')).toLowerCase();
  if (!base) return false;
  if (/^\.env(\..+)?$/.test(base) || /^(readme|changelog|license|notes?|todo)(\.|$)/.test(base)) return true;
  return IMPORTANT_EXT.has(path.extname(base).slice(1));
}
// Is the file inside a Git work tree (a .git folder or file in it or above it)? A file check, no git process.
export function inGit(file) {
  let dir = path.dirname(path.resolve(String(file || '')));
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(path.join(dir, '.git'))) return true;
    const up = path.dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
  return false;
}
// In an Obsidian vault (a .obsidian folder above it): every note there is the user's own writing.
export function inVault(file) {
  let dir = path.dirname(path.resolve(String(file || '')));
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(path.join(dir, '.obsidian'))) return true;
    const up = path.dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
  return false;
}
const under = (root, p) => { if (!root) return false; const r = path.relative(path.resolve(root), path.resolve(p)); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };

// Should a copy be kept before `file` is changed? skip: folders that never get copies (the chat's scratchpad, the
// Backups folder itself, the app's data folder).
export function wantsCopy(file, { skip = [] } = {}) {
  const f = path.resolve(String(file || ''));
  if (skip.some((d) => d && under(d, f))) return false;
  let st;
  try { st = fs.statSync(f); } catch { return false; } // a new file: nothing old to keep
  if (!st.isFile() || st.size === 0 || st.size > MAX_COPY) return false;
  return importantFile(f) || inVault(f) || !inGit(f);
}

// The same question for a file a command changed or deleted (it may be gone now): by its path alone. Folders that
// tools make again (dist, build, node_modules…) never get copies.
const MADE = /[\\/](?:node_modules|dist|build|out|\.next|\.nuxt|target|bin|obj|coverage|\.cache|__pycache__|\.venv|venv)[\\/]/i;
export function copyWorthy(file, { skip = [] } = {}) {
  const f = path.resolve(String(file || ''));
  if (skip.some((d) => d && under(d, f)) || MADE.test(f)) return false;
  return importantFile(f) || inVault(f) || !inGit(f);
}

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function freeName(to) {
  const ext = path.extname(to); const stem = to.slice(0, to.length - ext.length);
  let out = to;
  for (let n = 2; fs.existsSync(out) && n < 10000; n++) out = `${stem} (${n})${ext}`;
  return out;
}
// Keeps `buf` (the file as it was) as Backups\<date>\<name>; a name that is taken that day gets " (2)". Next to the
// copies, "Where these came from.txt" lists each copy with the file it came from. Returns the copy's path.
export async function keepOldCopy(file, buf, { root, when = new Date() } = {}) {
  if (!root) throw new Error('no backups folder');
  const dir = path.join(root, BACKUPS_FOLDER, dayOf(when));
  await fsp.mkdir(dir, { recursive: true });
  let to = '';
  for (let attempt = 0; ; attempt++) {
    to = freeName(path.join(dir, path.basename(String(file))));
    try { await fsp.writeFile(to, buf, { flag: 'wx' }); break; }
    catch (e) { if (e.code !== 'EEXIST' || attempt >= 20) throw e; }
  }
  try { await fsp.utimes(to, when, when); } catch { /* the date of the copy is a nicety */ }
  const line = `${pad(when.getHours())}:${pad(when.getMinutes())}  ${path.basename(to)}  <-  ${path.resolve(String(file))}\n`;
  await fsp.appendFile(path.join(dir, 'Where these came from.txt'), line, 'utf8').catch(() => {});
  return to;
}
// At start: the days older than KEEP_DAYS go. Returns how many day folders were removed.
export async function sweepOldCopies(root, { days = KEEP_DAYS, now = Date.now() } = {}) {
  const base = path.join(root || '', BACKUPS_FOLDER);
  let ents = [];
  try { ents = await fsp.readdir(base, { withFileTypes: true }); } catch { return 0; }
  let removed = 0;
  for (const e of ents) {
    const m = e.isDirectory() && /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.name);
    if (!m) continue;
    const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
    if (now - t < (days + 1) * 864e5) continue;
    try { await fsp.rm(path.join(base, e.name), { recursive: true, force: true }); removed++; } catch { /* in use */ }
  }
  return removed;
}

// The tool wrapper's side: before the change, read what is there (only for files that get a copy); after it, keep
// the copy once per turn. `seen` remembers "<turn>|<file>" for the turn's later changes.
export function createOldCopies({ root, skip = () => [] }) {
  const seen = new Map(); // "<turn>|<file>" -> copy path
  return {
    // Before: [{ file, buf }] for the files that want a copy and have none in this turn yet.
    async before(files, turn) {
      const out = [];
      for (const f of files) {
        const k = `${turn || ''}|${path.resolve(f).toLowerCase()}`;
        if (turn && seen.has(k)) continue;
        if (!wantsCopy(f, { skip: skip() })) continue;
        try { out.push({ file: f, key: k, buf: await fsp.readFile(f) }); } catch { /* gone */ }
      }
      return out;
    },
    // After a command (server.js run_command, roadmap Step 16): the files it changed or deleted (lib/snapshots.js
    // diffTrees: { path, relPath }), each old version read from the snapshot before it (readOld(relPath)). At most
    // 20 a command. Returns [{ file, copy }].
    async fromSnapshot(changes, readOld, turn) {
      const done = [];
      for (const c of changes || []) {
        if (done.length >= 20) break;
        const f = path.resolve(String(c.path || ''));
        const k = `${turn || ''}|${f.toLowerCase()}`;
        if (turn && seen.has(k)) continue;
        if (!copyWorthy(f, { skip: skip() })) continue;
        let buf = null;
        try { buf = await readOld(c.relPath); } catch { /* not in the snapshot */ }
        if (!buf?.length || buf.length > MAX_COPY) continue;
        try {
          const copy = await keepOldCopy(f, Buffer.from(buf), { root: typeof root === 'function' ? root() : root });
          if (turn) seen.set(k, copy);
          done.push({ file: f, copy });
        } catch { /* no copy: the command's change stands, and /rewind still has it */ }
      }
      return done;
    },
    // After a change that worked: the copies, kept. Returns [{ file, copy }].
    async after(pending, turn) {
      const done = [];
      for (const p of pending) {
        let now = null;
        try { now = await fsp.readFile(p.file); } catch { /* deleted: the copy is all that is left */ }
        if (now && Buffer.compare(now, p.buf) === 0) continue; // nothing changed
        try {
          const copy = await keepOldCopy(p.file, p.buf, { root: typeof root === 'function' ? root() : root });
          if (turn) seen.set(p.key, copy);
          if (seen.size > 4000) seen.delete(seen.keys().next().value);
          done.push({ file: p.file, copy });
        } catch { /* no copy: the change itself stands */ }
      }
      return done;
    },
  };
}
