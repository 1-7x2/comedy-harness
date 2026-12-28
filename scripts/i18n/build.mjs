// Builds the app's language dictionaries: public/i18n/<code>.json from scripts/i18n/<code>.txt and en.txt, and
// public/i18n/packs.json (the languages the picker lists, with how many strings each has).
//   node scripts/i18n/build.mjs          build everything
//   node scripts/i18n/build.mjs --check  only check, write nothing (exit 1 on a problem)
//
// A language file has "N<TAB>translation" lines, N being the string's number in en.txt ("\n" = a line break, lines
// starting with # are comments). A file that starts with "#base <code>" lists only what differs from that
// language. Checks: every N exists, every {n} in a translation is one the English has, and the English's
// placeholders are all used except word endings ("model{1}" → "models": a language without plurals drops {1}).
// A string missing from a language stays English on screen.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(DIR, '../../public/i18n');
const unescape = (s) => s.replace(/\\n/g, '\n');
// ({0:t} in the English marks a slot holding the app's own words; translations write it {0})
const holders = (s) => [...s.matchAll(/\{(\d+)(?::t)?\}/g)].map((m) => ({ n: m[1], ending: /\p{L}$/u.test(s.slice(0, m.index)) }));

export function readCatalog(lang = 'en') { // number -> text; of another language the way its file has it
  const en = new Map();
  for (const line of fs.readFileSync(path.join(DIR, `${lang}.txt`), 'utf8').split(/\r?\n/)) {
    const m = /^(\d+)\t(.*)$/.exec(line);
    if (m) en.set(Number(m[1]), unescape(m[2]));
  }
  return en;
}

export function readLanguage(code, en) {
  const file = path.join(DIR, `${code}.txt`);
  const problems = [];
  const strings = {};
  let base = null;
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const b = /^#base\s+(\S+)/.exec(line); if (b) { base = b[1]; continue; }
    if (line.startsWith('#')) continue;
    const m = /^(\d+)\t(.*)$/.exec(line);
    if (!m) { problems.push(`${code}.txt:${i + 1}: not "N<tab>text"`); continue; }
    const n = Number(m[1]); const tr = unescape(m[2]).trim();
    const src = en.get(n);
    if (src === undefined) { problems.push(`${code}.txt:${i + 1}: no string ${n} in en.txt`); continue; }
    if (!tr) continue;
    const want = holders(src); const got = holders(tr);
    const extra = got.filter((h) => !want.some((w) => w.n === h.n));
    const lost = want.filter((w) => !w.ending && !got.some((h) => h.n === w.n));
    if (extra.length) problems.push(`${code}.txt:${i + 1} (#${n}): {${extra.map((h) => h.n).join('},{')}} is not in the English`);
    if (lost.length) problems.push(`${code}.txt:${i + 1} (#${n}): {${lost.map((h) => h.n).join('},{')}} is missing`);
    if (strings[src] !== undefined) problems.push(`${code}.txt:${i + 1}: #${n} given twice`);
    strings[src] = tr;
  }
  return { code, base, strings, problems };
}

export function languages() {
  return fs.readdirSync(DIR).filter((f) => /^[a-z]{2,3}(-[A-Za-z0-9]+)?\.txt$/.test(f) && f !== 'en.txt').map((f) => f.slice(0, -4));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  if (!check) fs.mkdirSync(OUT, { recursive: true });
  const en = readCatalog();
  let bad = 0;
  const packs = {};
  const built = new Map();
  for (const code of languages()) built.set(code, readLanguage(code, en));
  for (const [code, lang] of built) {
    for (const p of lang.problems) { console.error(p); bad++; }
    const own = Object.keys(lang.strings).length;
    const total = lang.base ? Object.keys({ ...(built.get(lang.base)?.strings || {}), ...lang.strings }).length : own;
    packs[code] = total;
    console.log(`${code.padEnd(7)} ${String(total).padStart(5)} / ${en.size}${lang.base ? ` (${own} own, the rest from ${lang.base})` : ''}`);
    if (!check) fs.writeFileSync(path.join(OUT, `${code}.json`), JSON.stringify({ code, ...(lang.base ? { base: lang.base } : {}), strings: lang.strings }));
  }
  if (!check) {
    fs.writeFileSync(path.join(OUT, 'packs.json'), JSON.stringify(packs));
    for (const f of fs.readdirSync(OUT)) if (f.endsWith('.json') && f !== 'packs.json' && !packs[f.slice(0, -5)]) fs.unlinkSync(path.join(OUT, f)); // a language file that was removed
  }
  if (bad) { console.error(`${bad} problem(s)`); process.exit(1); }
}
