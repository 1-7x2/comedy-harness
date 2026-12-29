// settings.json is one file for the app, a terminal and an editor, and each of them keeps it in memory and writes it whole. So a
// key entered in the terminal was gone as soon as the app saved anything, and the other way round. Before a save, what another
// one changed since this one last read or wrote the file comes in: each setting, key, automation and project by itself. When
// both changed the same thing, the one that saves now stands. (The memories have the same in lib/memoryhistory.js.)
import fs from 'node:fs';
import { isSealed, secretSlots, slotFor, unseal } from './secrets.js';

const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const nameOf = (x) => (plain(x) ? x.id ?? x.path ?? x.name ?? x.url : typeof x === 'object' ? undefined : x);
const byName = (list) => new Map(list.map((x) => [String(nameOf(x)), x]));
// was: what both began with.
export function mergeChanges(was, theirs, mine) {
  if (same(theirs, was)) return mine;
  if (same(mine, was)) return theirs;
  if (plain(theirs) && plain(mine)) {
    const out = {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) { const v = mergeChanges(plain(was) ? was[k] : undefined, theirs[k], mine[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (Array.isArray(theirs) && Array.isArray(mine) && ![...theirs, ...mine].some((x) => nameOf(x) == null)) {
    const [w, t, m] = [Array.isArray(was) ? was : [], theirs, mine].map(byName); const out = [];
    for (const [k, x] of m) { if (t.has(k)) out.push(mergeChanges(w.get(k), t.get(k), x)); else if (!w.has(k) || !same(w.get(k), x)) out.push(x); } // (the rest they took away)
    for (const [k, x] of t) if (!m.has(k) && !w.has(k)) out.push(x);
    return out;
  }
  return mine;
}

const copy = (x) => JSON.parse(JSON.stringify(x));
// normalize(raw): settings as loadSettings makes them. unreadable: sealed keys this user can't open (path -> value). skip: what
// somebody else looks after.
export function createSettingsKeeper({ file, getSettings, normalize, unreadable, skip = [], openKeys = unseal }) {
  const stamp = () => { try { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}`; } catch { return ''; } };
  let was = copy(getSettings()); let seen = stamp();
  // The sealed keys in it, opened. One that can't be opened right now is the one there was.
  async function open(s, had = null) {
    const slots = secretSlots(s).filter(([o, k]) => isSealed(o[k])); if (!slots.length) return s;
    const got = await openKeys(slots.map(([o, k]) => o[k])).catch(() => slots.map(() => null));
    slots.forEach(([o, k, p], i) => {
      if (got[i] != null) { o[k] = got[i]; return; }
      const [ho, hk] = had ? slotFor(had, p) : [null, '']; if (ho?.[hk]) { o[k] = ho[hk]; return; }
      unreadable.set(p, o[k]); delete o[k];
    });
    return s;
  }
  return {
    ready: async () => { was = await open(was); },
    // -> 'same' | 'taken' | 'damaged' (it is there, and nobody can read it)
    async take() {
      const at = stamp(); if (!at || at === seen) return 'same';
      let disk; try { disk = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return 'damaged'; }
      const theirs = copy(normalize(await open(disk, copy(was)))); seen = at; const s = getSettings(); let changed = false;
      for (const k of new Set([...Object.keys(theirs), ...Object.keys(s)])) {
        if (skip.includes(k)) continue; const v = mergeChanges(was[k], theirs[k], s[k]); if (v === s[k]) continue;
        if (v === undefined) delete s[k]; else s[k] = v; changed = true;
      }
      was = theirs; return changed ? 'taken' : 'same';
    },
    written(s) { was = s; seen = stamp(); },
  };
}
