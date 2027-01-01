// No em dash anywhere in Comedy Harness (the user's wish of 2027-01-01; scripts/i18n/text-rules.md, 5): on the screen, in the guide, in the
// terminal, in what an AI reads, in comments. There were about 750. Code that looks for the sign names it by its number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { cleanAnswer, cleanLeaks, leakStream, plainDashes } from '../../public/leaks.js';

const ROOT = path.join(import.meta.dirname, '..', '..'); const DASH = '\u2014';
// What others wrote, kept as it came: their code draws the sign when somebody asks for it (a formula, a diagram).
const THEIRS = /^public\/vendor\/|^LICENSE/;

test('no file of the project has an em dash', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }).split('\0').filter((f) => f && !THEIRS.test(f)); assert.ok(files.length > 500); const bad = [];
  for (const f of files) { let b; try { b = fs.readFileSync(path.join(ROOT, f)); } catch { continue; } if (b.includes(0) || !b.includes(DASH)) continue; b.toString('utf8').split('\n').forEach((l, i) => { if (l.includes(DASH)) bad.push(`${f}:${i + 1} ${l.trim().slice(0, 90)}`); }); if (/&mdash;|&#8212;/.test(b)) bad.push(f); }
  assert.deepEqual(bad, [], 'write a colon, a comma, brackets or a full stop; code that looks for the sign writes \\u2014');
});

test('what an AI writes has a short dash instead, and code, quotes and what it was asked about stay as they are', () => {
  const d = DASH; for (const [from, to] of [[`Trees are green ${d} it is the chlorophyll.`, 'Trees are green – it is the chlorophyll.'], [`green${d}always`, 'green – always'], [`1990${d}1995`, '1990–1995'], [`| a | ${d} |`, '| a | – |'], [`**Name** ${d} what it does`, '**Name** – what it does'], [`Москва ${d} столица`, 'Москва – столица'], [`静默启动${d}${d}然后`, '静默启动 – 然后']]) assert.equal(cleanAnswer(from), to);
  for (const same of [`\`a ${d} b\``, `\`\`\`\nx ${d} y\n\`\`\``, `Here:\n\n\`\`\`js\n// a ${d} b\n\`\`\`\nDone.`, `The em dash is “${d}” (U+2014).`, `An em dash: ${d}`]) assert.equal(cleanAnswer(same), same); assert.equal(plainDashes(''), '');
  let all = ''; const s = leakStream((t) => { all += t; }); for (const c of `One ${d} two${d}three, \`x ${d} y\`.`) s.push(c); s.end?.(); if (all) assert.equal(all, `One – two – three, \`x ${d} y\`.`); assert.ok(!cleanLeaks(`One ${d}`, [], { hold: true }).includes(d), 'not even while it is written');
});
