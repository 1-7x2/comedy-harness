// Two indexes that keep big folders and long chat histories quick:
//  - the chat index: the words of every saved chat (DATA/chat-index.json), so finding an earlier conversation
//    reads only the chats that contain the words asked for, not all of them;
//  - the file index: the files of a working folder, listed once and kept up to date by watching the folder, for @
//    mentions and file-name lookups.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { stem } from '../public/textrules.js';

// Words as the index keeps them: lower case, accents off, letters and digits.
export const wordsIn = (text) => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[\p{L}\p{N}]{2,}/gu) || [];

// ---------------------------------------------------------------- chats
// file: where the index is kept; dir: the chats folder (one <id>.json each).
export function createChatIndex(file, dir) {
  let docs = {}; // id -> { mtime, size, updated, title, hidden, words }
  try { docs = JSON.parse(fs.readFileSync(file, 'utf8')).docs || {}; } catch { docs = {}; }
  let saveTimer = null;
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { fsp.writeFile(file, JSON.stringify({ v: 1, docs })).catch(() => {}); }, 2000); saveTimer.unref?.(); };
  const inverted = new Map(); // word -> Set(id)
  const addWords = (id, words) => { for (const w of words) (inverted.get(w) || inverted.set(w, new Set()).get(w)).add(id); };
  const dropWords = (id) => { for (const w of docs[id]?.words || []) inverted.get(w)?.delete(id); };
  for (const [id, d] of Object.entries(docs)) addWords(id, d.words || []);
  // Read again only the chats whose file changed since the last look.
  async function refresh() {
    let names = [];
    try { names = (await fsp.readdir(dir)).filter((f) => f.endsWith('.json')); } catch { return; }
    const seen = new Set();
    let changed = false;
    await Promise.all(names.map(async (f) => {
      const id = f.slice(0, -5); seen.add(id);
      let st; try { st = await fsp.stat(path.join(dir, f)); } catch { return; }
      const d = docs[id];
      if (d && d.mtime === st.mtimeMs && d.size === st.size) return;
      let s; try { s = JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8')); } catch { return; }
      const text = [s.title || '', ...(Array.isArray(s.messages) ? s.messages : []).filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.hidden && typeof m.content === 'string').map((m) => m.content)].join('\n');
      dropWords(id);
      docs[id] = { mtime: st.mtimeMs, size: st.size, updated: s.updated || 0, title: s.title || '', hidden: !!(s.subagent || s.automation), user: Array.isArray(s.messages) && s.messages.some((m) => m.role === 'user'), words: [...new Set(wordsIn(text).flatMap((w) => { const st = stem(w); return st === w ? [w] : [w, st]; }))].slice(0, 30000) }; // stems too ("inventories" is found as "inventory")
      addWords(id, docs[id].words);
      changed = true;
    }));
    for (const id of Object.keys(docs)) if (!seen.has(id)) { dropWords(id); delete docs[id]; changed = true; }
    if (changed) save();
  }
  return {
    refresh,
    // The chats that may match: every term (or a word it starts, or a longer word it is part of) appears in them.
    // More than the exact matches is fine: the caller scores them.
    candidates(terms, { anyOf = false } = {}) {
      const sets = [...terms].map((t) => {
        const want = wordsIn(t)[0] || String(t).toLowerCase();
        const ids = new Set(inverted.get(want) || []);
        for (const [w, s] of inverted) if (w !== want && (w.startsWith(want) || (want.length >= 5 && w.includes(want)))) for (const id of s) ids.add(id);
        return ids;
      });
      if (!sets.length) return [];
      if (anyOf) return [...new Set(sets.flatMap((s) => [...s]))];
      return [...sets.reduce((a, b) => new Set([...a].filter((x) => b.has(x))))];
    },
    latest(n = 5, exclude = '') { return Object.entries(docs).filter(([id, d]) => id !== exclude && !d.hidden && d.user).sort((a, b) => b[1].updated - a[1].updated).slice(0, n).map(([id]) => id); },
    get size() { return Object.keys(docs).length; },
  };
}

// ---------------------------------------------------------------- files
// list(root): { files: [rel], folders: [rel/] } from the cache; the first call walks the folder, and a change in it
// (seen by a watcher) or 2 minutes make the next call walk it again. skipDir(dir, name): folders not worth listing.
// A watcher starts after the first walk and can miss what changes in its first moments (on a Mac it starts late), so a
// list from before SETTLE_MS of watching is not trusted: the next call walks again, at most every RECHECK_MS.
const SETTLE_MS = 2000;
const RECHECK_MS = 250;
export function createFileIndex({ skipDir = () => '', maxFiles = 20000, maxDepth = 10 } = {}) {
  const cache = new Map(); // root -> { at, since, files, folders, stale, watcher }
  async function walk(root) {
    const files = []; const folders = [];
    async function go(dir, depth) {
      if (depth > maxDepth || files.length >= maxFiles) return;
      let entries; try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (files.length >= maxFiles) return;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (e.name.startsWith('.') || skipDir(dir, e.name)) continue;
          folders.push(`${path.relative(root, full).split(path.sep).join('/')}/`);
          await go(full, depth + 1);
        } else if (e.isFile()) files.push(path.relative(root, full).split(path.sep).join('/'));
      }
    }
    await go(root, 0);
    return { files, folders };
  }
  function watch(root, entry) {
    try {
      entry.watcher = fs.watch(root, { recursive: true }, (ev, name) => {
        // Changing a file's text does not change the list; adding, removing or renaming does.
        if (ev === 'rename' || !name) entry.stale = true;
      });
      entry.watcher.on('error', () => { entry.stale = true; try { entry.watcher.close(); } catch { /* gone */ } entry.watcher = null; });
      entry.watcher.unref?.();
    } catch { entry.watcher = null; }
  }
  return {
    async list(root) {
      const key = path.resolve(root).toLowerCase();
      let e = cache.get(key);
      const early = e?.watcher && e.at < e.since + SETTLE_MS && Date.now() - e.at > RECHECK_MS;
      if (!e || e.stale || early || Date.now() - e.at > (e.watcher ? 120000 : 15000)) {
        const fresh = await walk(path.resolve(root));
        if (!e) { e = { at: 0, since: Date.now(), files: [], folders: [], stale: false, watcher: null }; cache.set(key, e); watch(path.resolve(root), e); }
        Object.assign(e, fresh, { at: Date.now(), stale: false });
        while (cache.size > 12) { const [k, old] = cache.entries().next().value; try { old.watcher?.close(); } catch { /* gone */ } cache.delete(k); }
      }
      return { files: e.files, folders: e.folders };
    },
    forget(root) { const k = path.resolve(root).toLowerCase(); const e = cache.get(k); if (e) e.stale = true; },
    close() { for (const e of cache.values()) try { e.watcher?.close(); } catch { /* gone */ } cache.clear(); },
  };
}
