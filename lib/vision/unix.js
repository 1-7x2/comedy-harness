// Built-in vision on a Mac and on Linux: opening JPEG, WebP and other pictures, and reading the text in one. (Windows does
// both itself: image.js and ocr.js.) Nothing is downloaded.
//   Pictures  in the desktop app its own Chromium opens them. The terminal and the browser version use the Mac's sips, or
//             on Linux what is there: ImageMagick, GTK's thumbnailer or ffmpeg. (PNG and BMP need none of this, and the page
//             turns an attached picture into a PNG before it sends it: public/topng.js.)
//   Text      Apple's own text recognition (the Vision framework), or Tesseract on Linux when it is installed.
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { decodePng, resizeImage } from './image.js';

const run = (cmd, args, { timeout = 60000, signal, env } = {}) => new Promise((resolve) => {
  execFile(cmd, args, { encoding: 'utf8', maxBuffer: 64e6, timeout, ...(signal ? { signal } : {}), ...(env ? { env: { ...process.env, ...env } } : {}) }, (err, out, errText) => resolve({ missing: err?.code === 'ENOENT', code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(out || ''), err: String(errText || err?.message || '').trim() }));
});
const firstLine = (s) => String(s).split('\n').map((l) => l.trim()).find(Boolean) || '';

// ------------------------------------------------------------------ pictures
// A picture's size from its first bytes, and how it has to be turned (a photo's EXIF orientation, 1 = as it is). null: unknown.
export function headerOf(buf) {
  const valid = (w, h, turn = 1) => (w > 0 && h > 0 ? { w, h, turn } : null);
  if (buf.length > 30 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    const kind = buf.toString('latin1', 12, 16);
    if (kind === 'VP8X') return valid(1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3));
    if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return valid(1 + (b & 0x3fff), 1 + ((b >> 14) & 0x3fff)); }
    if (kind === 'VP8 ') return valid(buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff);
    return null;
  }
  if (buf.length > 10 && buf.toString('latin1', 0, 3) === 'GIF') return valid(buf.readUInt16LE(6), buf.readUInt16LE(8));
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let turn = 1;
  for (let at = 2; at + 9 < buf.length;) {
    if (buf[at] !== 0xff) { at++; continue; }
    const mark = buf[at + 1];
    if (mark === 0xff || mark === 0 || (mark >= 0xd0 && mark <= 0xd8)) { at += mark === 0xff ? 1 : 2; continue; }
    const size = buf.readUInt16BE(at + 2);
    if (size < 2) return null;
    if (mark === 0xe1 && buf.toString('latin1', at + 4, at + 8) === 'Exif') turn = exifTurn(buf.subarray(at + 10, at + 2 + size)) || turn;
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return valid(buf.readUInt16BE(at + 7), buf.readUInt16BE(at + 5), turn);
    if (mark === 0xda || mark === 0xd9) return null;
    at += 2 + size;
  }
  return null;
}
function exifTurn(t) {
  try {
    const order = t.toString('latin1', 0, 2);
    if (order !== 'II' && order !== 'MM') return 1;
    const le = order === 'II'; const u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)); const u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
    const dir = u32(4); const n = u16(dir);
    for (let i = 0; i < n; i++) if (u16(dir + 2 + i * 12) === 0x0112) { const v = u16(dir + 2 + i * 12 + 8); return v >= 1 && v <= 8 ? v : 1; }
  } catch { /* a cut-off or odd EXIF block: as it is */ }
  return 1;
}
// The picture the right way up, by its EXIF orientation.
export function turned(img, turn) {
  if (!(turn > 1 && turn <= 8)) return img;
  const { w, h, data } = img; const W = turn > 4 ? h : w; const H = turn > 4 ? w : h; const out = new Uint8ClampedArray(W * H * 4);
  const src = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + w * h * 4)); const dst = new Uint32Array(out.buffer);
  const from = { 2: (x, y) => [w - 1 - x, y], 3: (x, y) => [w - 1 - x, h - 1 - y], 4: (x, y) => [x, h - 1 - y], 5: (x, y) => [y, x], 6: (x, y) => [y, h - 1 - x], 7: (x, y) => [w - 1 - y, h - 1 - x], 8: (x, y) => [w - 1 - y, x] }[turn];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [a, b] = from(x, y); dst[y * W + x] = src[b * w + a]; }
  return { w: W, h: H, data: out };
}

// What turns a picture into a PNG here, best first: [program, (in, out, longest side or 0) => arguments, does it turn photos itself]
const IN_PNG = {
  darwin: [['/usr/bin/sips', (f, out, max) => ['-s', 'format', 'png', ...(max ? ['-Z', String(max)] : []), f, '--out', out], false]],
  linux: [
    ...['magick', 'convert'].map((name) => [name, (f, out, max) => [`${f}[0]`, '-auto-orient', ...(max ? ['-resize', `${max}x${max}>`] : []), `PNG32:${out}`], true]),
    ['gdk-pixbuf-thumbnailer', (f, out, max, big) => ['-s', String(max || big || 4096), f, out], true],
    ['ffmpeg', (f, out, max) => ['-v', 'error', '-y', '-noautorotate', '-i', f, '-frames:v', '1', ...(max ? ['-vf', `scale='min(${max},iw)':'min(${max},ih)':force_original_aspect_ratio=decrease`] : []), out], false],
  ],
};
export const NO_PICTURES = 'Only PNG and BMP pictures can be opened here. For JPEG, WebP and others, install ImageMagick (Debian and Ubuntu: sudo apt install imagemagick), then try again.';

// Comedy Chat: its server runs in Android's browser, which opens every kind it can show, the right way up. No other program is there.
const PHONE = process.env.COMEDY_PHONE === '1';
export const NO_PICTURES_PHONE = 'This picture can’t be opened on a phone. PNG, JPEG, WebP, GIF, BMP and AVIF work.';
async function phoneDecode(buf, format, maxDim) {
  const b = await createImageBitmap(new Blob([buf], { type: `image/${format || 'jpeg'}` })); const k = Math.min(1, maxDim / Math.max(1, b.width, b.height)); const w = Math.max(1, Math.round(b.width * k)); const h = Math.max(1, Math.round(b.height * k));
  const x = new OffscreenCanvas(w, h).getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, w, h); const r = { ok: true, img: { w, h, data: x.getImageData(0, 0, w, h).data }, origW: b.width, origH: b.height, frames: 1 }; b.close?.(); return r;
}

// list: [{ path?, buf, format }] -> like image.js's Windows decoder: [{ ok, img, origW, origH, frames } | { ok: false, error }]
export async function decodeOnUnix(list, maxDim, { platform = process.platform, exec = run, chromium = process.versions.electron ? chromiumDecode : null } = {}) {
  if (PHONE) return Promise.all(list.map((it) => phoneDecode(it.buf, it.format, maxDim).catch(() => ({ ok: false, error: NO_PICTURES_PHONE }))));
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-see-'));
  try { return await Promise.all(list.map((it, i) => one(it, i).catch((e) => ({ ok: false, error: e.message })))); } finally { await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }

  async function one(it, i) {
    if (chromium) { try { return await chromium(it.buf, it.format, maxDim); } catch { /* a format Chromium does not know (HEIC): the programs below */ } }
    const head = headerOf(it.buf); const big = head ? Math.max(head.w, head.h) : 0; const limit = big > maxDim ? maxDim : 0;
    const file = path.join(dir, `in${i}.${String(it.format || 'img').replace(/[^a-z0-9]/gi, '') || 'img'}`); await fsp.writeFile(file, it.buf);
    let last = '';
    const tools = Object.hasOwn(IN_PNG, platform) ? IN_PNG[platform] : IN_PNG.linux;
    for (const [k, [cmd, args, turns]] of tools.entries()) {
      const out = path.join(dir, `out${i}-${k}.png`); const r = await exec(cmd, args(file, out, limit, big));
      if (r.missing) continue;
      const png = await fsp.readFile(out).catch(() => null);
      if (!png) { last = firstLine(r.err) || `${path.basename(cmd)} could not open it`; continue; }
      let img = decodePng(png); const quarter = head && head.turn > 4;
      // A program that turned the picture already is seen by its shape; for a half turn its name decides.
      const done = turns || (quarter && head.w !== head.h && (img.w > img.h) !== (head.w > head.h));
      if (head && !done) img = turned(img, head.turn);
      const origW = head ? (quarter ? head.h : head.w) : img.w; const origH = head ? (quarter ? head.w : head.h) : img.h;
      const long = Math.max(img.w, img.h); if (long > maxDim) img = resizeImage(img, Math.round(img.w * maxDim / long), Math.round(img.h * maxDim / long));
      return { ok: true, img: { w: img.w, h: img.h, data: img.data }, origW, origH, frames: 1 };
    }
    throw new Error(last || NO_PICTURES);
  }
}

// The desktop app's own Chromium, in a window nobody sees: everything a web page can show, turned the right way up.
let page = null; // { win, timer }
export const inPage = (buf, format, maxDim) => `(async () => {
  const b = await createImageBitmap(new Blob([Uint8Array.from(atob(${JSON.stringify(buf.toString('base64'))}), (c) => c.charCodeAt(0))], { type: ${JSON.stringify(`image/${format || 'jpeg'}`)} }));
  const k = Math.min(1, ${Number(maxDim) || 2400} / Math.max(b.width, b.height)); const c = new OffscreenCanvas(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k)));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height);
  const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return { w: b.width, h: b.height, png: btoa(s) };
})()`;
async function chromiumDecode(buf, format, maxDim) {
  const { BrowserWindow } = await import('electron');
  if (!page || page.win.isDestroyed()) {
    const win = new BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true } });
    page = { win, ready: win.loadURL('data:text/html,<meta charset=utf-8>'), timer: null };
  }
  const p = page; clearTimeout(p.timer);
  try {
    await p.ready;
    const r = await p.win.webContents.executeJavaScript(inPage(buf, format, maxDim));
    const img = decodePng(Buffer.from(r.png, 'base64'));
    return { ok: true, img: { w: img.w, h: img.h, data: img.data }, origW: r.w, origH: r.h, frames: 1 };
  } finally { p.timer = setTimeout(() => { if (!p.win.isDestroyed()) p.win.destroy(); if (page === p) page = null; }, 60000); p.timer.unref?.(); }
}

// ------------------------------------------------------------------ text
export const NO_READER = PHONE ? 'Text in pictures can’t be read on a phone. A model that sees pictures reads it itself.' : 'Reading text in pictures needs Tesseract on Linux. Install it (Debian and Ubuntu: sudo apt install tesseract-ocr, Fedora: sudo dnf install tesseract, Arch: sudo pacman -S tesseract), then try again.';
let tess = null; // { at, langs: '' when it is not here }
async function tesseractLangs(exec = run) {
  if (exec === run && tess && (tess.langs || Date.now() - tess.at < 15000)) return tess.langs; // (asked again soon: you may be installing it)
  const r = await exec('tesseract', ['--list-langs']);
  const all = r.code === 0 ? `${r.out}\n${r.err}`.split('\n').map((l) => l.trim()).filter((l) => /^[a-z]{3}(?:_[a-z]+)*$/i.test(l) && l !== 'osd' && l !== 'equ') : [];
  // The languages whose data you installed, English first; more than four make it slow.
  const langs = [...all.filter((l) => l === 'eng'), ...all.filter((l) => l !== 'eng')].slice(0, 4).join('+');
  if (exec === run) tess = { at: Date.now(), langs };
  return langs;
}
// Can text in pictures be read on this computer?
export const canReadText = async ({ platform = process.platform, exec } = {}) => platform === 'win32' || platform === 'darwin' || !!(await tesseractLangs(exec));

// Lines ({ t, x, y, w, h }, in pixels) in reading order, as text: rows from the top, each from the left, and an empty line
// where there is a gap. Upright Japanese or Chinese: columns from the right. (ocr.js's Windows script does the same.)
export function inOrder(lines) {
  if (!lines.length) return { text: '', boxes: [], layout: 'horizontal' };
  const mid = (list) => [...list].sort((a, b) => a - b)[(list.length - 1) >> 1]; const high = mid(lines.map((l) => l.h)) || 16;
  const vertical = lines.filter((l) => l.h > l.w * 1.4 && [...l.t].length > 1).length > lines.length * 0.4; let order;
  if (vertical) order = [...lines].sort((a, b) => b.x - a.x || a.y - b.y);
  else {
    const rows = []; for (const l of [...lines].sort((a, b) => a.y - b.y)) { const row = rows.at(-1); if (row && Math.abs(l.y - row[0].y) <= Math.max(4, high * 0.45)) row.push(l); else rows.push([l]); }
    order = rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
  }
  const gap = (i) => order[i].y - (order[i - 1].y + order[i - 1].h); const gaps = order.map((_, i) => (i ? gap(i) : 0)).filter((g) => g > 0);
  const para = Math.max(high * 0.65, (gaps.length ? mid(gaps) : 4) * 1.55);
  return { text: order.map((l, i) => (i ? (gap(i) >= para ? '\n\n' : '\n') : '') + l.t).join(''), boxes: order, layout: vertical ? 'vertical' : 'horizontal' };
}

// Tesseract's table of words, as lines. Words it is not sure of are left out.
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
export function tesseractLines(tsv) {
  const rows = new Map();
  for (const line of String(tsv).split('\n').slice(1)) {
    const c = line.split('\t'); const t = (c[11] || '').trim(); if (c[0] !== '5' || !t || Number(c[10]) < 30) continue;
    const key = c.slice(1, 5).join('.'); const [x, y, w, h] = c.slice(6, 10).map(Number); const row = rows.get(key);
    if (!row) { rows.set(key, { t, x, y, r: x + w, b: y + h }); continue; }
    row.t += CJK.test([...row.t].at(-1) || '') && CJK.test([...t][0] || '') ? t : ` ${t}`; row.x = Math.min(row.x, x); row.y = Math.min(row.y, y); row.r = Math.max(row.r, x + w); row.b = Math.max(row.b, y + h);
  }
  return [...rows.values()].map(({ t, x, y, r, b }) => ({ t, x, y, w: r - x, h: b - y }));
}

// Apple's text recognition, through the system's own osascript. It gives each line's place as parts of the picture, from
// the bottom left.
const APPLE = `ObjC.import('Foundation'); ObjC.import('Vision');
function run(argv) {
  var list = JSON.parse(ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(argv[0], $.NSUTF8StringEncoding, null)));
  return JSON.stringify(list.map(function (it) {
    try {
      var ask = $.VNRecognizeTextRequest.alloc.init; ask.recognitionLevel = 0;
      try { ask.automaticallyDetectsLanguage = true; } catch (e) {}
      var on = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(it.path), $.NSDictionary.dictionary); var err = Ref();
      if (!on.performRequestsError($.NSArray.arrayWithObject(ask), err)) return { id: it.id, error: ObjC.unwrap(err[0].localizedDescription) || 'not read' };
      var found = ask.results; var n = found.isNil() ? 0 : Number(found.count); var lines = [];
      for (var i = 0; i < n; i++) {
        var o = found.objectAtIndex(i); var best = o.topCandidates(1); if (!Number(best.count)) continue; var b = o.boundingBox;
        lines.push({ t: ObjC.unwrap(best.objectAtIndex(0).string), x: b.origin.x * it.w, y: (1 - b.origin.y - b.size.height) * it.h, w: b.size.width * it.w, h: b.size.height * it.h });
      }
      return { id: it.id, lines: lines };
    } catch (e) { return { id: it.id, error: String(e.message || e) }; }
  }));
}`;

// batch: [{ id, path, w, h }] (PNG files) -> Map id -> { id, success, text, boxes: [{ t, x, y, w, h }], layout, language, error }
export async function readOnUnix(dir, batch, { signal, platform = process.platform, exec = run } = {}) {
  if (!batch.length) return new Map();
  const good = (id, lines, language) => [id, { id, success: true, ...inOrder(lines), language }]; const bad = (id, error) => [id, { id, success: false, error, text: '', boxes: [] }];
  if (platform === 'darwin') {
    const script = path.join(dir, 'read.js'); const list = path.join(dir, `batch-${batch[0].id}.json`);
    await fsp.writeFile(script, APPLE); await fsp.writeFile(list, JSON.stringify(batch.map(({ id, path: p, w, h }) => ({ id, path: p, w, h }))));
    const r = await exec('/usr/bin/osascript', ['-l', 'JavaScript', script, list], { timeout: 120000, signal });
    if (signal?.aborted) throw new Error('stopped');
    let got; try { got = JSON.parse(r.out); } catch { throw new Error(`macOS could not read the text: ${firstLine(r.err) || `osascript ended with ${r.code}`}`); }
    return new Map(got.map((g) => (g.lines ? good(g.id, g.lines, '') : bad(g.id, g.error || 'not read'))));
  }
  const langs = await tesseractLangs(exec); if (!langs) throw new Error(NO_READER);
  const out = []; const queue = [...batch];
  // One thread each, several at a time: with Tesseract's own threads on top, the copies wait for each other (a small
  // picture took 21 seconds on a PC with 4 cores).
  await Promise.all(Array.from({ length: Math.min(batch.length, Math.max(1, os.availableParallelism?.() || 2), 4) }, async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      if (signal?.aborted) throw new Error('stopped');
      const r = await exec('tesseract', [it.path, 'stdout', '-l', langs, '--psm', '3', 'tsv'], { timeout: 120000, signal, env: { OMP_THREAD_LIMIT: '1' } });
      out.push(r.code === 0 ? good(it.id, tesseractLines(r.out), langs) : bad(it.id, firstLine(r.err) || 'Tesseract could not read it'));
    }
  }));
  if (signal?.aborted) throw new Error('stopped');
  return new Map(out);
}
