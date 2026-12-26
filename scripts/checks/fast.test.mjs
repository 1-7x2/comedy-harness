// The parts written in Rust (rust/, built into public/fast.wasm) give exactly what their JavaScript twins give: opening a
// PNG, another size, the palettes, the chess search. Both stay, because the JavaScript does the work where WebAssembly
// can't run. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import * as image from '../../lib/vision/image.js';
import { colorCounts, medianCut } from '../../lib/vision/colors.js';
import { cleanPaletteOf, plainLoops } from '../../lib/vision/pick.js';
import { decodePng as mediaPng } from '../../lib/media/png.js';
import { decodePng as screenPng } from '../../lib/computer/imaging.js';
import { pngPixels, resized, countColors, cutColors, paletteLoops, pagePassages } from '../../lib/fast.js';
import { passages, passagesJs } from '../../lib/passages.js';
import { analyse as plainAnalyse } from '../../public/chess/search.js';
import * as fastChess from '../../public/chess/fast.js';
import { parseFen, START_FEN, legalMoves, makeMove, replay, status } from '../../public/chess/rules.js';
import { gamePositions, reviewStep, startEval } from '../../public/chess/review.js';

const ROOT = path.join(import.meta.dirname, '..', '..'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-fast-')); const children = [];
after(() => { for (const c of children) { try { c.kill(); } catch { /* gone */ } } fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
let seed = 20261222; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const pick = (l) => l[int(0, l.length - 1)];
// The same call without Rust.
const plain = (run) => { process.env.COMEDY_FAST = '0'; try { return run(); } finally { delete process.env.COMEDY_FAST; } };
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const same = (get, what) => { const a = get(); const b = plain(get); assert.equal(a.constructor.name, b.constructor.name, what); assert.equal(a.length, b.length, what); assert.ok(bytes(a).equals(bytes(b)), `${what}: other pixels`); };
const sameJson = (get, what) => assert.equal(JSON.stringify(get()), JSON.stringify(plain(get)), what);

// Pictures like the ones people send: plain areas with thin lines on them (a screenshot), the same with JPEG noise, a
// gradient, blurred edges, a photo (every pixel its own colour), see-through parts, and tiny ones.
function picture(kind, w = int(20, 200), h = int(20, 150)) {
  const data = new Uint8ClampedArray(w * h * 4); const pal = Array.from({ length: int(2, 7) }, () => [int(0, 255), int(0, 255), int(0, 255)]);
  const set = (x, y, c) => { if (x < w && y < h) { const i = (y * w + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; } };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(x, y, kind === 'photo' ? [int(0, 255), int(0, 255), int(0, 255)] : kind === 'gradient' ? [100 + (x * 60) / w, 120 + (x * 70) / w, 200] : pal[0]);
  if (kind !== 'photo') for (let n = int(2, 12); n > 0; n--) { const c = pick(pal); const x0 = int(0, w); const y0 = int(0, h); const bw = int(1, w); const bh = int(1, rnd() < 0.4 ? 3 : h); for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) set(x, y, c); }
  if (kind === 'text' || kind === 'noise') for (let n = int(50, 400); n > 0; n--) { const c = pick(pal); const x = int(0, w); const y = int(0, h); set(x, y, c); set(x + 1, y, c); }
  if (kind === 'noise') for (let i = 0; i < data.length; i++) if (i % 4 < 3 && rnd() < 0.5) data[i] += int(-7, 7);
  if (kind === 'clear') for (let i = 3; i < data.length; i += 4) if (rnd() < 0.3) data[i] = int(0, 255);
  return { w, h, data };
}
const KINDS = ['screen', 'text', 'noise', 'gradient', 'clear', 'photo'];
const pictures = [...KINDS.flatMap((k) => [picture(k), picture(k)]), picture('photo', 1, 1), picture('screen', 3, 2), picture('text', 1, 40), picture('photo', 240, 170)];

test('public/fast.wasm is the file built from rust/', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'rust', 'build.mjs'), '--check'], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /is built from rust\//);
});

test('a PNG opens the same: every kind of colour, every filter, see-through colours, in all three readers', async () => {
  const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4, 'latin1'); d.copy(o, 8); let c = 0xffffffff; for (const b of o.subarray(4, 8 + d.length)) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } o.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + d.length); return o; };
  const make = (w, h, type, { plte, trns, filter = () => int(0, 4) } = {}) => {
    const row = w * { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]; const raw = Buffer.from(Array.from({ length: (row + 1) * h }, () => (rnd() < 0.5 ? 80 * int(0, 2) : int(0, 255)))); for (let y = 0; y < h; y++) raw[y * (row + 1)] = filter(y);
    const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = type;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...(plte ? [chunk('PLTE', plte)] : []), ...(trns ? [chunk('tRNS', trns)] : []), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  };
  const some = (n) => Buffer.from(Array.from({ length: n }, () => int(0, 255)));
  for (let round = 0; round < 12; round++) for (const type of [0, 2, 3, 4, 6]) {
    const see = round % 2 ? { 0: Buffer.from([0, 80]), 2: Buffer.from([0, 80, 0, 160, 0, 80]), 3: some(int(1, 200)) }[type] : undefined;
    const png = make(round ? int(1, 70) : 1, round ? int(1, 50) : 1, type, { plte: type === 3 ? some(int(1, 256) * 3) : undefined, trns: see }); const what = `type ${type}, round ${round}`;
    same(() => image.decodePng(png).data, `${what}, vision`); same(() => screenPng(png).rgba, `${what}, computer use`);
    if (type !== 3) { const fast = await mediaPng(png); process.env.COMEDY_FAST = '0'; const slow = await mediaPng(png); delete process.env.COMEDY_FAST; assert.ok(bytes(fast.data).equals(bytes(slow.data)), `${what}, media`); assert.deepEqual([fast.width, fast.height, fast.channels], [slow.width, slow.height, slow.channels]); }
  }
  // It really is the Rust that answers here, and not where a line has a filter that doesn't exist, or bytes are missing.
  assert.ok(pngPixels(Buffer.from([0, 1, 2, 3]), 1, 1, 2)); assert.equal(pngPixels(Buffer.from([5, 1, 2, 3]), 1, 1, 2), null); assert.equal(pngPixels(Buffer.from([0, 1, 2]), 1, 1, 2), null);
});

test('another size is the same picture, larger and smaller, grey and in colour', () => {
  for (const img of pictures) for (const kind of ['lanczos', 'bilinear', 'box']) {
    const dw = int(1, img.w * 2); const dh = rnd() < 0.2 ? img.h : int(1, img.h * 2); const what = `${kind} ${img.w}x${img.h} to ${dw}x${dh}`;
    same(() => image.resample(img.data, img.w, img.h, 4, dw, dh, kind), what); same(() => image.resizeGray(image.toGray(img), dw, dh, kind).g, `grey ${what}`); same(() => image.resizeImage(img, dw, dh).data, `picture ${what}`);
  }
  const one = [[0, Float32Array.of(1)]]; assert.deepEqual([...resized(Uint8ClampedArray.of(1, 2, 3, 4), 1, 1, 4, 1, 1, one, one, true)], [1, 2, 3, 4]);
});

test('the colours of a picture are the same: how often each one is there, the palettes, the cleaned one', () => {
  for (const [i, img] of pictures.entries()) {
    for (const limit of [1, 8, 50]) sameJson(() => colorCounts(img, limit), `colorCounts, picture ${i}`);
    for (const [n, most] of [[8, 160000], [2, 999]]) sameJson(() => medianCut(img, n, most), `medianCut, picture ${i}`);
    for (const opts of [{}, { noisy: true, move: 3 }, { count: 4 }]) sameJson(() => cleanPaletteOf(img, opts), `cleanPaletteOf, picture ${i}`);
    // The loops themselves too: every area with its sums, every detail.
    const a = paletteLoops(img); const b = plainLoops(img); assert.ok(a, 'the Rust loops are there');
    const x = a.areas(2, 3); const y = b.areas(2, 3); assert.deepEqual([x.total, x.nFlat], [y.total, y.nFlat]); assert.ok(bytes(x.flat).equals(bytes(y.flat)));
    const facts = (c) => ({ n: c.n, border: c.border, box: [c.x0, c.y0, c.x1, c.y1], ends: c.ends, rgb: c.rgb, sum: c.sum, sq: c.sq }); assert.deepEqual(x.comps.map(facts), y.comps.filter((c) => c.n >= 12).map(facts));
  }
  assert.ok(countColors(pictures[0].data, 8) && cutColors(pictures[0].data, 1, 4));
});

test('the chess search gives the same moves, scores and lines, and so the same review', async () => {
  const games = [START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', '8/P6k/8/8/8/8/p6K/8 w - - 0 1', '8/8/8/8/8/5k2/6q1/7K w - - 98 1', '7k/8/8/8/8/1r6/8/K6Q w - - 0 1'];
  const sans = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7'.split(' '); const review = () => { const { steps } = gamePositions('', sans); const plies = []; steps.forEach((_, i) => { plies[i] = reviewStep(steps, i, plies, { book: 4 }); }); return JSON.stringify([startEval(''), plies]); };
  assert.equal(fastChess.isFast(), false); const pos0 = parseFen(START_FEN); assert.equal(JSON.stringify(fastChess.analyse(pos0, { count: 3000 })), JSON.stringify(plainAnalyse(pos0, { count: 3000 })), 'until it is loaded, search.js answers'); const before = review();
  assert.equal(await fastChess.loadFast(fs.readFileSync(path.join(ROOT, 'public', 'fast.wasm'))), true); assert.equal(fastChess.isFast(), true);
  let looks = 0;
  for (const fen of games) {
    let pos = parseFen(fen); const seen = [];
    for (let ply = 0; ply < 14; ply++) {
      const legal = legalMoves(pos); if (!legal.length || status(pos, []).over) break;
      const opts = { count: pick([500, 3000, 8000]), depth: pick([12, 12, 2]), second: rnd() < 0.6, ms: 60000, seen: rnd() < 0.7 ? [...seen] : [], ...(rnd() < 0.7 ? { played: pick(legal) } : {}) };
      const a = fastChess.analyse(pos, opts); const b = plainAnalyse(pos, opts); assert.equal(JSON.stringify(a), JSON.stringify(b), `${fen}, move ${ply}`); looks++; // (as text: JavaScript has a 0 and a -0)
      const next = rnd() < 0.5 ? legal.find((m) => m.from === b.best.move.from && m.to === b.best.move.to) : pick(legal); seen.push(pos); pos = makeMove(pos, next);
    }
  }
  assert.ok(looks > 50, `${looks} looks`); assert.equal(review(), before, 'the whole review of a game');
});

// The search remembers what it saw. The line it shows after a move once went on with moves left over from an earlier look.
test('the line after a move has nothing left over from an earlier look', async () => {
  const wasm = fs.readFileSync(path.join(ROOT, 'public', 'fast.wasm')); await fastChess.loadFast(wasm);
  const sans = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6'.split(' '); const at = (n) => replay('', sans.slice(0, n)).pos; const look = (engine, n, depth) => engine.analyse(at(n), { depth, count: 30000, ms: 60000 });
  for (const [file, used] of [['search.js', { analyse: plainAnalyse }], ['fast.js', fastChess]]) for (let n = 2; n + 3 <= sans.length; n += 2) {
    for (const later of [2, 3]) look(used, n + later, 5); // deeper, and further on in the same game
    const fresh = await import(`${pathToFileURL(path.join(ROOT, 'public', 'chess', file)).href}?fresh=${n}`); if (fresh.loadFast) assert.equal(await fresh.loadFast(wasm), true); // (one that has looked at nothing yet)
    assert.equal(JSON.stringify(look(used, n, 2)), JSON.stringify(look(fresh, n, 2)), `${file}, after ${n} half-moves`);
  }
});

test('the Hint is answered by the worker, also while a review runs there, and the page gives each Hint a worker of its own', async () => {
  const said = []; const was = globalThis.self; globalThis.self = { postMessage: (m) => said.push(m) };
  try {
    await import(pathToFileURL(path.join(ROOT, 'public', 'chess', 'review-worker.js')).href);
    const sans = 'e4 e5 Bc4 Nc6 Qh5 Nf6'.split(' '); const review = self.onmessage({ data: { id: 1, fen0: '', sans, book: 2 } }); // White can end it: Qxf7
    await self.onmessage({ data: { hint: true, fen0: '', sans } }); const mate = legalMoves(replay('', sans).pos).find((m) => status(makeMove(replay('', sans).pos, m), []).over);
    const hint = said.find((m) => 'move' in m)?.move; assert.deepEqual([hint?.from, hint?.to], [mate.from, mate.to]); assert.ok(!said.some((m) => m.done), 'it did not wait for the review');
    await review; assert.deepEqual(said.filter((m) => m.ply).map((m) => m.i), [0, 1, 2, 3, 4, 5]); assert.equal(said.at(-1).done, true, 'the review went on');
    await self.onmessage({ data: { hint: true, fen0: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', sans: [] } }); assert.equal(said.at(-1).move, null, 'no move left: said so, not left waiting');
  } finally { if (was === undefined) delete globalThis.self; else globalThis.self = was; }
  const view = fs.readFileSync(path.join(ROOT, 'public', 'chessview.js'), 'utf8'); assert.match(view, /w = newWorker\(\); w\.onmessage = \(ev\) => end\(ev\.data\.move\); w\.onerror = \(\) => end\(here\(\)\);/); assert.match(view, /w\?\.terminate\(\); resolve\(move\);/, 'and it is closed again');
});

test('a web page: the same paragraphs, byte for byte, also from broken HTML and in every alphabet', () => {
  const enc = new TextEncoder(); const WORDS = ['tomato', 'Tomatoes', 'BALCONY', 'balconies', 'water', 'the', 'a', 'and', 'sun.', 'pot!', 'why?', 'Île', 'ÉTÉ', 'été', 'Straße', 'İstanbul', 'ΣΟΦΟΣ', 'томат', 'ТОМАТЫ', 'トマト', '栽培方法', '토마토', '🍅', 'x'.repeat(90), '&amp;', '&nbsp;', '&eacute;t&eacute;', '&#233;', '&#x1F345;', '&#xD800;', '&#99999999;', '&bogus;', '&', '< 5', '<', '>', '\u00a0', '|'];
  const TAGS = ['p', 'div', 'li', 'h1', 'h2', 'H3', 'br', 'td', 'th', 'tr', 'b', 'span', 'a href="/x?a=1&b=2"', 'a title=">"', 'nav', 'footer', 'script', 'style', 'svg', 'button', 'aside', 'title', 'form', 'p class=\'q>r\'', 'custom-tag', 'verylongtagname123']; const terms = [['tomato', 2], ['balcon', 1], ['water', 1], ['été', 1], ['томат', 2], ['トマ', 1], ['栽培', 1], ['토마토', 3], ['σοφοσ', 1]];
  const doc = () => { let s = pick(['', '<!DOCTYPE html>', '<?xml version="1.0"?>', '<html><body>']); for (let n = int(0, 160); n > 0; n--) { const r = rnd(); s += r < 0.62 ? `${pick(WORDS)}${pick([' ', ' ', '\n', '\t', ''])}` : r < 0.8 ? `<${pick(TAGS)}>` : r < 0.96 ? `</${pick(TAGS).split(' ')[0]}>` : pick(['<!-- a <p> comment -->', '<!-- never closed', '<!', '</', '<p', '<a href="open']); } return s; };
  const both = (b, limit, what) => { const list = terms.map(([w, n]) => [enc.encode(w), n]); const r = pagePassages(b, list, limit); assert.ok(r, `${what}: Rust answers`); const j = passagesJs(b, list, limit); assert.ok(bytes(r.bytes).equals(bytes(j.bytes)) && r.score === j.score, `${what}: ${JSON.stringify([new TextDecoder().decode(r.bytes), new TextDecoder().decode(j.bytes)])}`); return r; };
  let found = 0; for (let i = 0; i < 1500; i++) { const b = enc.encode(doc()); if (i % 3 === 0) for (let k = int(1, 4); k > 0 && b.length; k--) b[int(0, b.length - 1)] = int(0, 255); if (b.length) found += both(b, pick([60, 120, 300, 700, 5000]), `page ${i}`).bytes.length > 0; }
  assert.ok(found > 300, `only ${found} pages had something in them`);
  const long = `<p>${'Nothing to see here at all. '.repeat(40)}The tomato on the balcony needs water. ${'More words follow. '.repeat(60)}</p>`; both(enc.encode(long), 300, 'a long paragraph');
  assert.match(passages(long, ['tomato', 'balcon'], 300).text, /^… (?:Nothing to see here at all\. )*The tomato on the balcony needs water\..*…$/s); same(() => enc.encode(passages(long, ['tomato'], 200).text), 'without Rust');
  // Nested and never closed: neither may take the rest of the page, or minutes.
  const t0 = performance.now(); both(enc.encode('<nav>'.repeat(20000) + '<p>The tomato on the balcony needs water every day, twice in July.</p>'), 300, 'open for good'); assert.ok(performance.now() - t0 < 4000);
});

test('without WebAssembly everything still works: the JavaScript does it', () => {
  const file = path.join(tmp, 'none.mjs'); const url = (f) => JSON.stringify(pathToFileURL(path.join(ROOT, f)).href);
  fs.writeFileSync(file, `delete globalThis.WebAssembly;
const { pngPixels } = await import(${url('lib/fast.js')}); const { encodePng } = await import(${url('lib/media/png.js')}); const { decodePng, resizeImage } = await import(${url('lib/vision/image.js')}); const { cleanPaletteOf } = await import(${url('lib/vision/pick.js')}); const chess = await import(${url('public/chess/fast.js')}); const { parseFen, START_FEN } = await import(${url('public/chess/rules.js')});
const data = new Uint8Array(60 * 40 * 4).fill(255); const img = decodePng(encodePng({ width: 60, height: 40, data }));
console.log(JSON.stringify([pngPixels(Buffer.from([0, 1, 2, 3]), 1, 1, 2), img.w, resizeImage(img, 30, 20).data[0], cleanPaletteOf(img).groups[0].rgb, await chess.loadFast(Buffer.alloc(8)), chess.analyse(parseFen(START_FEN), { count: 500 }).best.depth > 0]));`);
  const r = spawnSync(process.execPath, [file], { encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, r.stderr); assert.deepEqual(JSON.parse(r.stdout), [null, 60, 255, [255, 255, 255], false, true]);
});

test('the page can use it: the review’s worker is sent without the page’s rules, which would stop WebAssembly', async () => {
  const port = await new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const env = { ...process.env, COMEDY_DATA: path.join(tmp, 'data'), COMEDY_PORT: String(port), COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obsidian'), COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1' };
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env, windowsHide: true, stdio: 'ignore' }); children.push(child); const at = `http://127.0.0.1:${port}`;
  let page = null; for (let i = 0; i < 150 && !page; i++) { page = await fetch(at).catch(() => null); if (!page) await new Promise((r) => setTimeout(r, 200)); }
  assert.match(page.headers.get('content-security-policy'), /script-src/); assert.doesNotMatch(page.headers.get('content-security-policy'), /wasm-unsafe-eval/, 'the page itself stays strict');
  for (const f of ['chess/review-worker.js', 'chess/fast.js']) { const r = await fetch(`${at}/${f}`); assert.equal(r.status, 200, f); assert.equal(r.headers.get('content-security-policy'), null, f); assert.match(r.headers.get('content-type'), /javascript/); }
  const r = await fetch(`${at}/fast.wasm`); assert.equal(r.status, 200); assert.ok(Buffer.from(await r.arrayBuffer()).equals(fs.readFileSync(path.join(ROOT, 'public', 'fast.wasm'))), 'the file arrives whole');
});
