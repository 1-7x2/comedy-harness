// Check film transitions or effects by numbers, without watching them (lib/media/page/film/probe.js).
//   node scripts/film-probe.mjs                      every transition
//   node scripts/film-probe.mjs --class wipes        one class (the file lib/media/page/film/transitions/wipes.js)
//   node scripts/film-probe.mjs --names iris,clock   some by name
//   node scripts/film-probe.mjs --effects            effects instead of transitions
//   --options '{"iris":{"shape":"star"}}'  --out sheet.png (a picture of the frames)  --json (all the numbers)
// For each: fromA / fromB = how different the frame is from picture A / B (0 same .. ~0.3 very different) at
// progress 0, 0.25, 0.5, 0.75, 1; nan = share of broken pixels; ms a frame. A transition must start on A (fromA ≈ 0 at
// p=0), end on B (fromB ≈ 0 at p=1) and be neither in the middle. Exit code 1 if any has problems.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const has = (name) => argv.includes(`--${name}`);
const R = await import(pathToFileURL(path.join(root, 'lib/media/renderhost.js')).href);
let code = 0;
try {
  const r = await R.probeFilm({
    class: opt('class'), names: opt('names')?.split(',').map((s) => s.trim()).filter(Boolean), effects: has('effects'),
    options: opt('options') ? JSON.parse(opt('options')) : undefined, width: Number(opt('width')) || undefined, height: Number(opt('height')) || undefined,
  });
  if (opt('out')) fs.writeFileSync(path.resolve(opt('out')), r.sheet);
  if (has('json')) console.log(JSON.stringify({ ...r, sheet: undefined }, null, 1));
  else {
    console.log(`classes loaded: ${r.classes.join(', ')}; A vs B differ by ${r.reference.AvsB}`);
    for (const p of r.libraryProblems) console.log(`LIBRARY: ${p}`);
    for (const x of r.results) {
      const row = x.frames.map((f) => `p${f.progress}: A ${f.fromA.toFixed(3)} B ${f.fromB.toFixed(3)}${f.nan ? ` NaN ${f.nan}` : ''}`).join(' | ');
      console.log(`${x.problems.length ? 'FAIL' : 'ok  '} ${x.class}/${x.name} (${x.msPerFrame} ms/frame) ${row}`);
      for (const p of x.problems) console.log(`     - ${p}`);
    }
    if (!r.results.length) console.log('Nothing matched.');
  }
  for (const e of r.consoleErrors.slice(0, 10)) console.log(`console: ${e}`);
  if (r.results.some((x) => x.problems.length) || r.libraryProblems.length) code = 1;
} catch (err) {
  console.log(`ERROR: ${err.message}`);
  code = 2;
} finally {
  await R.closeRenderHost();
}
process.exit(code);
