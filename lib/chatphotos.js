// On a phone, the photos of a chat have files of their own. A phone's photo is about 6 MB, and a chat was written whole with it about
// four times for one answer, each time through Android (2027-01-02). Now a photo is written once, into <data>/chat-photos/<chat>/, and
// the chat keeps only its number.
//
// Whoever reads a chat through lib/chatstore.js gets it whole, to the last letter, and so do Export All, a saved chat and Recently
// Deleted. A chat from before stays as it is until it is saved again. On a PC a chat stays one file, as every version knows it; one
// with numbers in it can be read there, too.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { bigPart } from '../public/photosonce.js';

const KEY = '\u0002photo'; // { KEY: its number, head: 'data:image/png;base64,' } stands where the picture was: no person and no model writes that letter
const numberIn = (v) => (v && typeof v === 'object' && typeof v[KEY] === 'string' && /^[0-9a-f]{32}-\d+$/.test(v[KEY]) ? v[KEY] : '');

// Four sums over all of its letters, and how many there are. Worked out here, because asking Android for a checksum takes as long as writing the file.
export function numberOf(text) {
  const n = text.length; let a = 0x9e3779b1 ^ n; let b = 0x85ebca77; let c = 0xc2b2ae3d; let d = 0x27d4eb2f;
  for (let i = 0; i < n; i += 2) {
    const x = text.charCodeAt(i) | (i + 1 < n ? text.charCodeAt(i + 1) << 16 : 0);
    a = Math.imul(a ^ x, 0x9e3779b1); a ^= a >>> 15; b = Math.imul(b ^ x, 0x85ebca77); b ^= b >>> 13; c = Math.imul(c ^ x, 0xc2b2ae3d); c ^= c >>> 16; d = Math.imul(d + x, 0x27d4eb2f); d ^= d >>> 14;
  }
  const last = (x, y) => { let h = Math.imul(x ^ (x >>> 16) ^ y, 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0).toString(16).padStart(8, '0'); };
  return `${last(a, b)}${last(b, c)}${last(c, d)}${last(d, a)}-${n}`;
}

// dir: <data>/chat-photos. write: atomicWrite, so that a file that is there is there whole.
export function createChatPhotos({ dir, write }) {
  const folder = (id) => path.join(dir, String(id)); const file = (id, n) => path.join(folder(id), `${n}.json`);
  const names = async (id) => { try { return await fsp.readdir(folder(id)); } catch { return []; } };

  // The chat as it is written to the disk. The new photos are there first; done() takes away the ones it has no more, after the chat itself is written.
  async function apart(s) {
    const mine = new Map(); const used = new Set();
    const text = JSON.stringify(s, function one(key, v) {
      const known = numberIn(v); if (known) { used.add(known); return v; }
      const big = bigPart(v, key, this); if (!big) return v; const n = numberOf(big.text); mine.set(n, big.text); used.add(n); return { [KEY]: n, ...(big.head ? { head: big.head } : {}) };
    });
    const there = new Set(await names(s.id)); if (mine.size) await fsp.mkdir(folder(s.id), { recursive: true });
    for (const [n, t] of mine) if (!there.has(`${n}.json`)) await write(file(s.id, n), JSON.stringify(t)); // (as JSON: half a letter of a cut text stays what it is)
    const done = async () => { const old = [...there].filter((f) => !used.has(f.replace(/\.json$/, ''))); if (!used.size) { if (there.size) await drop(s.id); } else for (const f of old) await fsp.rm(path.join(folder(s.id), f), { force: true }).catch(() => {}); };
    return { text, done };
  }

  // Every place with a number in a chat that was just read: [where, its name there, the number, its head]
  function places(s) {
    const found = []; const walk = (o) => { for (const k of Object.keys(o)) { const v = o[k]; if (!v || typeof v !== 'object') continue; const n = numberIn(v); if (n) found.push([o, k, n, typeof v.head === 'string' ? v.head : '']); else walk(v); } };
    if (s && typeof s === 'object') walk(s); return found;
  }
  // Puts the photos back into it. -> how many are missing (one is, when the chat was saved again while it was read: then it is read once more)
  async function whole(s, id = s?.id) {
    const all = places(s); if (!all.length) return 0; const texts = new Map(); let gone = 0;
    for (const [, , n] of all) if (!texts.has(n)) { let t = null; try { t = JSON.parse(await fsp.readFile(file(id, n), 'utf8')); } catch { gone++; } texts.set(n, typeof t === 'string' ? t : null); }
    for (const [o, k, n, head] of all) { const t = texts.get(n); o[k] = t === null ? '' : head + t; } return gone;
  }
  // The same without reading them: for the list, the search and everything else that only needs the words. -> how many there are
  function light(s) { const all = places(s); for (const [o, k] of all) o[k] = ''; return all.length; }

  const drop = (id) => fsp.rm(folder(id), { recursive: true, force: true }).catch(() => {});
  // Photos of chats that aren't there any more: the app was closed between the two. A new chat's photos are there before the chat is, so
  // only what has been lying there for an hour goes. isThere(id): is the chat still there?
  async function sweep(isThere, now = Date.now()) {
    let n = 0; for (const id of await fsp.readdir(dir).catch(() => [])) { try { if (now - (await fsp.stat(folder(id))).mtimeMs < 3600e3 || await isThere(id)) continue; } catch { continue; } await drop(id); n++; } return n;
  }
  const size = async (id) => { let sum = 0; for (const f of await names(id)) { try { sum += (await fsp.stat(path.join(folder(id), f))).size; } catch { /* just went */ } } return sum; };
  return { apart, drop, light, size, sweep, whole };
}
