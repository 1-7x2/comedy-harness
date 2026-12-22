// Project Memory: the notes the AI keeps while it works in one folder or Git repository, one Markdown file per topic in
// <data>/project-memory/<name>-<hash>/, with MEMORY.md as their list (rebuilt from the files, so it never lies). The app,
// the terminal, the editors and every worktree of the repository share them. They stay out of the repository itself: what
// is in a cloned project can't put words into them. The rules (names, kinds, the prompt) are in public/memorykinds.js.
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { projectKey } from './projectpanel.js';
import { REDACTED, sanitizeText } from './sanitize.js';
import { NOTE_COUNT, NOTE_LINE, NOTE_MAX, formatNote, nameFor, noteFromMemory, noteKind, noteLine, noteName, parseNote, similarNotes } from '../public/memorykinds.js';

export const PROJECT_MEMORY_FORMAT = 'comedy-harness-project-memory';
const REMOTE = /^(?:ssh|wsl|docker|devcontainer):\/\//i;
const KEY = /^[\p{L}\p{M}\p{N}_-]{1,60}-[0-9a-f]{10}$/u;
const read = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } };
const kindOf = (f) => { try { const s = fs.statSync(f); return s.isDirectory() ? 'dir' : s.isFile() ? 'file' : ''; } catch { return ''; } };
const real = (d) => { try { return fs.realpathSync.native(d); } catch { return d; } };

// The folder a project's notes belong to: a Git repository's main checkout, so its worktrees and sub-folders share one
// place; else the folder itself (what projectRoot in lib/projectpanel.js answers). It is asked before every message, and
// starting Git takes 0.1 to 0.2 s, so it is read from Git's own files.
export function memoryRoot(ws, home = os.homedir()) {
  const raw = String(ws || '').trim(); if (!raw) return '';
  if (REMOTE.test(raw)) return raw.replace(/[\\/]+$/, '');
  const dir = real(path.resolve(raw));
  for (let d = dir; ; d = path.dirname(d)) {
    const git = path.join(d, '.git'); const kind = d === home && d !== dir ? '' : kindOf(git); // (a home folder kept in Git isn't every project in it)
    if (kind === 'dir' && kindOf(path.join(git, 'HEAD')) === 'file') return d;
    const link = kind === 'file' ? /^gitdir:\s*(.+)$/m.exec(read(git))?.[1] : '';
    if (link) {
      const own = path.resolve(d, link.trim()); const common = path.resolve(own, read(path.join(own, 'commondir')) || '.'); // (a worktree; a submodule has no commondir and is its own project)
      return path.basename(common).toLowerCase() === '.git' ? real(path.dirname(common)) : d;
    }
    if (path.dirname(d) === d) return dir;
  }
}
const baseName = (root) => root.split(/[\\/]/).filter(Boolean).pop() || root;
export function memoryKey(root) {
  const slug = noteName(baseName(root)).slice(0, 40).replace(/-+$/, '') || 'project';
  return `${slug}-${crypto.createHash('sha256').update(REMOTE.test(root) ? root : projectKey(root)).digest('hex').slice(0, 10)}`;
}

// A key or password written out. Naming one is fine ("the token is in GitHub's secrets"); its value is not.
const VALUE = /\b(?:password|passwd|passphrase|passcode|secret|token|api[ _-]?key|kata sandi|contrase[nñ]a|senha|mot de passe|passwort|пароль)\b\s*(?:is|=|:|→)\s*["'`]?(?=[^\s"'`]*\d)[^\s"'`]{8,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
const count = (t) => t.split(REDACTED).length;
export const holdsSecret = (text) => { const t = String(text || ''); return VALUE.test(t) || count(sanitizeText(t)) > count(t); };

// Written whole or not at all; another program that has the file open for a moment (a virus scanner, a backup) is waited for.
async function write(file, text) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fsp.writeFile(tmp, text, 'utf8');
  for (let i = 0; ; i++) {
    try { await fsp.rename(tmp, file); return; } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 12) { await fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
      await new Promise((r) => { setTimeout(r, 40 + i * 25); });
    }
  }
}

export function createProjectMemory({ dataDir, history = null, now = Date.now, home = os.homedir() }) {
  const base = path.join(dataDir, 'project-memory');
  const roots = new Map(); // folder -> { root, at }: looked up again after a minute (a folder can become a repository)
  const known = new Map(); // file -> { stamp, note }
  const queues = new Map(); // one change at a time in each project
  const queued = (key, fn) => { const p = (queues.get(key) || Promise.resolve()).then(fn, fn); queues.set(key, p.catch(() => {})); return p; };
  const fileOf = (at, name) => path.join(at.dir, `${name}.md`);

  // ref: { workspace } (a chat's folder), or { key } (a project the window lists; with root when its last note is gone and
  // one comes back). null: no folder, so no notes.
  function placeOf(ref) {
    const { workspace = '', key = '', root: was = '' } = typeof ref === 'string' ? { workspace: ref } : ref || {};
    if (key) {
      if (!KEY.test(key)) return null;
      if (kindOf(path.join(base, key)) !== 'dir') return was && memoryKey(was) === key ? { key, dir: path.join(base, key), root: was, name: baseName(was) } : null;
      const about = info(path.join(base, key)); return { key, dir: path.join(base, key), root: about.root || '', name: about.name || key.replace(/-[0-9a-f]{10}$/, '') };
    }
    if (!String(workspace).trim()) return null;
    const had = roots.get(workspace); const root = had && now() - had.at < 60_000 ? had.root : memoryRoot(workspace, home);
    if (!had || had.root !== root || now() - had.at >= 60_000) roots.set(workspace, { root, at: now() });
    const k = memoryKey(root); return { key: k, dir: path.join(base, k), root, name: baseName(root) };
  }
  const info = (dir) => { try { const j = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')); return { name: String(j.name || ''), root: String(j.root || '') }; } catch { return {}; } };

  async function notesOf(at) {
    let files; try { files = (await fsp.readdir(at.dir)).filter((f) => f.endsWith('.md') && f !== 'MEMORY.md').sort(); } catch { return []; }
    const all = await Promise.all(files.map(async (f) => {
      const file = path.join(at.dir, f);
      try {
        const st = await fsp.stat(file); const stamp = `${st.mtimeMs}:${st.size}`; const had = known.get(file);
        if (had?.stamp === stamp) return had.note;
        const n = parseNote(await fsp.readFile(file, 'utf8'), f); const name = f.slice(0, -3);
        const note = { ...n, name, created: n.created || st.birthtimeMs || st.mtimeMs, updated: n.updated || st.mtimeMs, file };
        known.set(file, { stamp, note }); return note;
      } catch { return null; }
    }));
    return all.filter((n) => n && n.text).sort((a, b) => b.updated - a.updated);
  }
  async function index(at) {
    const notes = (await notesOf(at)).sort((a, b) => a.name.localeCompare(b.name));
    if (!notes.length) { await fsp.rm(at.dir, { recursive: true, force: true }).catch(() => {}); return; } // the last note took the project's place with it
    await write(path.join(at.dir, 'MEMORY.md'), `# Project Memory: ${at.name}\n\nNotes the AI keeps about this project, one file each. Comedy Harness writes this list from the files.\n\n${notes.map((n) => noteLine(n).replace(/^- (\S+)/, `- [$1](${encodeURI(n.name)}.md)`)).join('\n')}\n`);
  }
  const bare = ({ text, file, ...n }) => ({ ...n, size: text.length });

  // -> { ok, action: added | updated | same, note, similar } or { ok: false, code, error (for the model), … }
  async function saveNow(at, input, { by = 'agent', keepDates = false } = {}) {
    const notes = await notesOf(at); const was = noteName(input.was || '');
    const text = input.text === undefined || input.text === null ? undefined : String(input.text).replace(/\r\n?/g, '\n').trim();
    const name = noteName(input.name || '') || nameFor(input.description || text || '');
    const old = notes.find((n) => n.name === (was || name)) || null;
    const body = text ?? old?.text ?? ''; const no = (code, error, more = {}) => ({ ok: false, code, error, ...more });
    const first = body.split('\n').map((l) => l.replace(/^#+\s*|^[-*>]\s+/, '').replace(/[*_`]/g, '').trim()).find(Boolean) || '';
    const description = String(input.description || old?.description || first).replace(/\s+/g, ' ').trim().slice(0, NOTE_LINE);
    if (!name) return no('name', 'the note needs a name: a few words with dashes, like "release-steps"');
    if (!body) return no('empty', 'the note needs text');
    if (body.length > NOTE_MAX) return no('long', `the note is ${body.length} characters long and one holds ${NOTE_MAX}: keep what matters, leave out what the code says, or make two notes`, { n: body.length, max: NOTE_MAX });
    if (holdsSecret(`${description}\n${body}`)) return no('secret', 'it holds what looks like a password, key or token. Say where it is kept instead');
    if (was && was !== name && notes.some((n) => n.name === name)) return no('taken', `there is a note called ${name} already`);
    if (!old && notes.length >= NOTE_COUNT) return no('count', `this project has ${NOTE_COUNT} notes, the most it can hold: merge or delete some first`, { max: NOTE_COUNT });
    const kind = input.kind ? noteKind(input.kind) : old?.kind || noteKind('');
    if (old && old.name === name && old.text === body && old.description === description && old.kind === kind) return { ok: true, action: 'same', note: old, similar: [] };
    const note = { name, description, kind, text: body, created: (keepDates && input.created) || old?.created || now(), updated: (keepDates && input.updated) || now(), ...((old ? old.by : by) === 'you' ? { by: 'you' } : {}), ...(input.chat || old?.chat ? { chat: input.chat || old.chat } : {}) };
    await fsp.mkdir(at.dir, { recursive: true });
    if (kindOf(path.join(at.dir, 'project.json')) !== 'file') await write(path.join(at.dir, 'project.json'), JSON.stringify({ version: 1, name: at.name, root: at.root, created: now() }, null, 2));
    await write(fileOf(at, name), formatNote(note));
    if (old && old.name !== name) await fsp.rm(fileOf(at, old.name), { force: true });
    await index(at);
    await history?.add({ kind: 'project', what: old ? 'changed' : 'added', by, key: at.key, root: at.root, project: at.name, name, text: description, ...(old ? { before: old.description, item: { ...bare(old), text: old.text } } : {}) });
    return { ok: true, action: old ? 'updated' : 'added', note: { ...note, file: fileOf(at, name) }, similar: old ? [] : similarNotes(notes, note) };
  }

  const NO_PROJECT = { ok: false, code: 'no-project', error: 'this chat has no project folder, so it has no project memory' };
  const api = {
    placeOf,
    async list(ref) { const at = placeOf(ref); return at ? { key: at.key, name: at.name, root: at.root, dir: at.dir, notes: (await notesOf(at)).map(bare) } : null; },
    async read(ref, name) { const at = placeOf(ref); if (!at) return null; const n = noteName(name); return (await notesOf(at)).find((x) => x.name === n) || null; },
    async save(ref, input = {}, opts = {}) { const at = placeOf(ref); return at ? queued(at.key, () => saveNow(at, input, opts)) : NO_PROJECT; },
    async remove(ref, name, { by = 'agent' } = {}) {
      const at = placeOf(ref); if (!at) return NO_PROJECT;
      return queued(at.key, async () => {
        const n = noteName(name); const old = (await notesOf(at)).find((x) => x.name === n);
        if (!old) return { ok: false, code: 'gone', error: `there is no note called ${n || name}. action list shows them` };
        await fsp.rm(fileOf(at, old.name), { force: true }); await index(at);
        await history?.add({ kind: 'project', what: 'removed', by, key: at.key, root: at.root, project: at.name, name: old.name, text: old.description, item: { ...bare(old), text: old.text } });
        return { ok: true, note: old };
      });
    },
    // Every note of the project (the window's Forget Everything). Its history goes too: it holds their text.
    async clear(ref) {
      const at = placeOf(ref); if (!at) return NO_PROJECT;
      return queued(at.key, async () => { const n = (await notesOf(at)).length; await fsp.rm(at.dir, { recursive: true, force: true }); await history?.drop((h) => h.kind === 'project' && h.key === at.key); return { ok: true, count: n }; });
    },
    // The projects that have notes, the one written to last first.
    async projects() {
      let dirs; try { dirs = (await fsp.readdir(base, { withFileTypes: true })).filter((d) => d.isDirectory() && KEY.test(d.name)).map((d) => d.name).sort(); } catch { return []; }
      const all = await Promise.all(dirs.map(async (key) => { const at = placeOf({ key }); const notes = at ? await notesOf(at) : []; return { key, name: at?.name || key, root: at?.root || '', count: notes.length, updated: notes[0]?.updated || 0 }; }));
      return all.filter((p) => p.count).sort((a, b) => b.updated - a.updated);
    },
    async exportNotes(ref) {
      const at = placeOf(ref); if (!at) return null;
      return { format: PROJECT_MEMORY_FORMAT, version: 1, exported: new Date(now()).toISOString(), project: { name: at.name }, notes: (await notesOf(at)).map(({ file, ...n }) => n) };
    },
    // items: notes ({ name, description, kind, text, … }). Nothing is removed; a note of the same name is replaced by a
    // newer one only. -> { added, updated, skipped }
    async importNotes(ref, items, { by = 'import' } = {}) {
      const at = placeOf(ref); const totals = { added: 0, updated: 0, skipped: 0 }; if (!at) return { ...totals, error: NO_PROJECT.error, code: NO_PROJECT.code };
      return queued(at.key, async () => {
        for (const it of (Array.isArray(items) ? items : []).slice(0, NOTE_COUNT)) {
          const name = noteName(it?.name || '') || nameFor(it?.description || it?.text || ''); const old = (await notesOf(at)).find((n) => n.name === name);
          if (old && !(Number(it.updated || it.created) > old.updated)) { totals.skipped++; continue; }
          const r = await saveNow(at, { name, description: it?.description, kind: it?.kind, text: it?.text, created: Number(it?.created) || 0, updated: Number(it?.updated || it?.created) || 0 }, { by, keepDates: true });
          if (!r.ok || r.action === 'same') totals.skipped++; else totals[r.action]++;
        }
        return totals;
      });
    },
    // Memories of an older version (or of an older file) that were saved for one folder: a note each. -> the ids it took over
    async adopt(memories, { by = 'move' } = {}) {
      const done = [];
      for (const m of memories || []) {
        const at = placeOf({ workspace: m.project }); if (!at || !String(m.text || '').trim()) continue;
        const r = await queued(at.key, async () => {
          const note = noteFromMemory(m); const notes = await notesOf(at); if (notes.some((n) => n.text === note.text)) return { ok: true };
          let name = note.name; for (let i = 2; name && notes.some((n) => n.name === name); i++) name = noteName(`${note.name.slice(0, 55)}-${i}`);
          return saveNow(at, { ...note, name }, { by: m.source === 'you' ? 'you' : by, keepDates: true });
        }).catch(() => null);
        if (r?.ok) done.push(m.id);
      }
      return done;
    },
  };
  return api;
}
