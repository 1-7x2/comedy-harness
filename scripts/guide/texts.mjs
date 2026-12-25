// The guide's words of one language: scripts/guide/texts/<code>.txt, one "key<tab>text" per line.
import fs from 'node:fs';
import path from 'node:path';
export function textsOf(code) {
  const lines = fs.readFileSync(path.join(import.meta.dirname, 'texts', `${code}.txt`), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  return Object.fromEntries(lines.map((l) => { const at = l.indexOf('\t'); if (at < 1) throw new Error(`${code}.txt: no tab in “${l}”`); return [l.slice(0, at), l.slice(at + 1)]; }));
}
