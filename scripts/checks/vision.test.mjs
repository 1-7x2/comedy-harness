// Built-in vision (lib/vision/): decoders, the palette, colour names, the OCR scoring and line merge, and the whole
// look at a synthetic screenshot. Nothing here needs Windows: OCR itself is tested live (see the session note).
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { decodePng, decodeBmp, encodeBmp, sniff } from '../../lib/vision/image.js';
import { paletteOf, colorName, colorKind, redmean, backgroundOf } from '../../lib/vision/colors.js';
import { scoreLine, scoreText, stripNoisy, reconcile, looksBroken, lineQuality, mergeByPosition } from '../../lib/vision/ocr.js';
import { analyze, reportText, parseRegion, parsePoints, exifOf, seeImages } from '../../lib/vision/see.js';

// ---- a tiny PNG writer (each row with a different filter, so every unfilter path runs)
function crc32(buf) { let c; const t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let crc = 0xffffffff; for (const b of buf) crc = t[(crc ^ b) & 255] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function encodePng(w, h, rgba) {
  const stride = w * 4; const raw = Buffer.alloc((stride + 1) * h);
  const paeth = (a, b, c) => { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  for (let y = 0; y < h; y++) {
    const f = y % 5; raw[y * (stride + 1)] = f;
    for (let i = 0; i < stride; i++) {
      const x = rgba[y * stride + i]; const a = i >= 4 ? rgba[y * stride + i - 4] : 0; const b = y ? rgba[(y - 1) * stride + i] : 0; const c = y && i >= 4 ? rgba[(y - 1) * stride + i - 4] : 0;
      raw[y * (stride + 1) + 1 + i] = (x - [0, a, b, (a + b) >> 1, paeth(a, b, c)][f]) & 255;
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---- a synthetic screenshot: dark page, pink-red bar on top, a yellow circle, a pink-red button
function uiPicture(W = 450, H = 250) {
  const d = new Uint8ClampedArray(W * H * 4);
  const set = (x, y, [r, g, b]) => { const i = (y * W + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c = [31, 31, 31];
    if (y < 30) c = [237, 37, 83];
    if ((x - 365) ** 2 + (y - 115) ** 2 <= 40 * 40) c = [255, 215, 0];
    if (x >= 300 && x < 400 && y >= 200 && y < 228) c = [237, 37, 83];
    set(x, y, c);
  }
  return { w: W, h: H, data: d };
}

test('PNG: every filter type decodes back to the same pixels', () => {
  const img = uiPicture(37, 23);
  const png = encodePng(img.w, img.h, Buffer.from(img.data));
  assert.equal(sniff(png), 'png');
  const back = decodePng(png);
  assert.equal(back.w, 37); assert.equal(back.h, 23);
  assert.deepEqual(Buffer.from(back.data), Buffer.from(img.data));
});

test('BMP: a 24-bit and an 8-bit grey picture round-trip', () => {
  const img = uiPicture(13, 7);
  const back = decodeBmp(encodeBmp(13, 7, { rgba: img.data }));
  for (let i = 0; i < img.data.length; i++) if (i % 4 !== 3) assert.equal(back.data[i], img.data[i]);
  const g = Float32Array.from({ length: 13 * 7 }, (_, i) => i * 2);
  const gb = decodeBmp(encodeBmp(13, 7, { gray: g }));
  assert.equal(gb.data[4 * 10], 20);
});

test('palette: a flat picture gives its exact colours and shares, nothing muddy', () => {
  const pal = paletteOf(uiPicture(), { count: 8 });
  const hexes = pal.map((c) => c.hex);
  assert.deepEqual(hexes.slice(0, 3), ['#1f1f1f', '#ed2553', '#ffd700']);
  assert.ok(Math.abs(pal[0].share - 0.81) < 0.02, `dark share ${pal[0].share}`);
  // a noisy copy (like a JPEG): the refined median cut stays near the real colours
  const noisy = uiPicture(); let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < noisy.data.length; i++) if (i % 4 !== 3) noisy.data[i] += Math.round((rnd() - 0.5) * 12);
  const dom = paletteOf(noisy, { count: 8, method: 'dominant' });
  for (const real of [[31, 31, 31], [237, 37, 83], [255, 215, 0]]) assert.ok(dom.some((c) => redmean(c.rgb, real) < 8), `no palette colour near ${real}`);
  for (const c of dom.filter((x) => x.share > 0.05)) assert.ok([[31, 31, 31], [237, 37, 83], [255, 215, 0]].some((r) => redmean(c.rgb, r) < 12), `muddy colour ${c.hex} ${c.share}`);
});

test('colour names a small model can use', () => {
  const n = (h) => colorName([parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  assert.equal(n('#1f1f1f'), 'very dark gray');
  assert.equal(n('#ed2553'), 'pinkish red');
  assert.equal(n('#ffd700'), 'yellow');
  assert.equal(n('#000080'), 'navy');
  assert.equal(n('#ffffff'), 'white');
  assert.equal(n('#808080'), 'gray');
  assert.equal(n('#8b4513'), 'brown');
  assert.equal(n('#00ff00'), 'green');
  assert.equal(colorKind([250, 250, 250]), 'White');
  assert.equal(colorKind([20, 200, 40]), 'Green');
});

test('OCR scoring: EveryInk\'s scores, and broken lines are spotted', () => {
  assert.ok(scoreLine('Pick a model for new chats') > 60);
  assert.equal(scoreLine(''), 0);
  assert.ok(scoreLine('C L-49_4 uns') < 14);
  assert.equal(stripNoisy('Clara Moss\n1841 - 1897\n@#|~ _'), 'Clara Moss\n1841 - 1897');
  assert.ok(scoreText('Clara Moss\n1841 - 1897') > scoreText('Clara Moss'));
  // EveryInk's reconcile: one pass read the name better, another the dates (same number of lines)
  assert.equal(reconcile(['Clara\n1841 - 1897', 'Clara Moss\n1841']), 'Clara Moss\n1841 - 1897');
  assert.ok(looksBroken('Harness Settin s'));
  assert.ok(!looksBroken('Pick a model for new chats\nSave changes'));
  assert.ok(lineQuality('Comedy Harness Settings') > lineQuality('Comed Harness Settin s'));
});

test('OCR merge by position keeps the best reading of each line and adds lines only one pass saw', () => {
  const first = [{ text: 'Comed', x: 26, y: 20, w: 96, h: 22 }, { text: 'Harness Settin s', x: 152, y: 20, w: 233, h: 22 }, { text: 'Save changes', x: 634, y: 418, w: 114, h: 19 }];
  const pixel = [{ text: 'Comedy Harness Settings', x: 26, y: 20, w: 359, h: 29 }, { text: 'Save changes', x: 634, y: 418, w: 114, h: 19 }, { text: 'Context length: 32k tokens', x: 44, y: 166, w: 225, h: 19 }];
  const merged = mergeByPosition(first, [first, pixel]);
  assert.deepEqual(merged.map((l) => l.text), ['Comedy Harness Settings', 'Context length: 32k tokens', 'Save changes']);
});

test('the whole look at a synthetic screenshot: background, shapes, subject, maps', () => {
  const img = uiPicture();
  const r = analyze({ name: 'ui.png', ok: true, img, origW: img.w, origH: img.h, format: 'png' }, { ocr: { lines: [{ text: 'Save changes', x: 310, y: 206, w: 80, h: 14 }], text: 'Save changes', method: 'Standard Clean' } });
  assert.ok(['plain', 'solid'].includes(r.background.verdict));
  assert.equal(colorName(r.background.color.rgb), 'very dark gray');
  assert.ok(r.subject.ok, r.subject.reason);
  const b = r.subject.box; assert.ok(b.x > 290 && b.x + b.w < 420 && b.y > 60 && b.y + b.h < 170, `subject box ${JSON.stringify(b)}`);
  const circle = r.areas.find((a) => colorName(a.color.rgb) === 'yellow');
  assert.ok(circle && /circle/.test(circle.shape), JSON.stringify(r.areas.map((a) => a.shape)));
  const button = r.areas.find((a) => a.text.includes('Save changes'));
  assert.ok(button && /rectangle|bar/.test(button.shape));
  const text = reportText(r);
  assert.match(text, /Colour map \(40 × \d+ cells/);
  assert.match(text, /\|B{40}\|/); // the bar across the top, in the colour map
  assert.match(text, /ASCII picture/);
  assert.match(text, /"Save changes" at x 310–390, y 206–220\n/); // no letters drawn in this box: no text colour claimed
  assert.ok(!/horizontal line or bar/.test(text), 'a blended edge turned into a bar');
});

test('zoom and points: positions stay in the whole picture\'s pixels', () => {
  const img = uiPicture();
  assert.deepEqual(parseRegion('top half', 450, 250), { x: 0, y: 0, w: 450, h: 125 });
  assert.deepEqual(parseRegion('bottom-right', 450, 250), { x: 225, y: 125, w: 225, h: 125 });
  assert.deepEqual(parseRegion('300,60,120,120', 450, 250), { x: 300, y: 60, w: 120, h: 120 });
  assert.equal(parseRegion('whatever', 450, 250), null);
  assert.deepEqual(parsePoints('365,115; (10, 10)'), [[365, 115], [10, 10]]);
  const r = analyze({ name: 'ui.png', ok: true, img, origW: img.w, origH: img.h }, { region: '280,50,170,140', points: '365,115; 10,10' });
  assert.deepEqual(r.zone, { x: 280, y: 50, w: 170, h: 140 });
  assert.ok(r.subject.ok && r.subject.box.x >= 280, JSON.stringify(r.subject.box));
  assert.equal(colorName(r.points[0].rgb), 'yellow');
  assert.equal(colorName(r.points[1].rgb), 'pinkish red');
  assert.match(reportText(r), /zoomed in on x 280–450, y 50–190/);
});

test('EXIF: camera and date from a JPEG header', () => {
  const tiff = Buffer.alloc(64); tiff.write('II', 0, 'latin1'); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8); tiff.writeUInt16LE(0x0110, 10); tiff.writeUInt16LE(2, 12); tiff.writeUInt32LE(8, 14); tiff.writeUInt32LE(26, 18); tiff.writeUInt32LE(0, 22);
  tiff.write('Pixel 9\u0000', 26, 'latin1');
  const app1 = Buffer.concat([Buffer.from('Exif\u0000\u0000', 'latin1'), tiff]); const len = Buffer.alloc(2); len.writeUInt16BE(app1.length + 2);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), len, app1, Buffer.from([0xff, 0xda, 0, 2])]);
  assert.deepEqual(exifOf(jpeg), { model: 'Pixel 9' });
  assert.equal(exifOf(Buffer.from([1, 2, 3])), null);
});

test('seeImages: a PNG from the chat (base64) gives a report with the honesty preamble', async () => {
  const img = uiPicture();
  const data = encodePng(img.w, img.h, Buffer.from(img.data)).toString('base64');
  const r = await seeImages([{ name: 'shot.png', data }, { name: 'broken.png', data: Buffer.from('not a picture').toString('base64') }], { ocr: false });
  assert.equal(r.results[0].ok, true);
  assert.equal(r.results[1].ok, false);
  assert.match(r.text, /^Comedy Harness's built-in vision measured this picture/);
  assert.match(r.text, /cannot recognise what objects, people, animals or places are/);
  assert.match(r.results[0].summary, /^450 × 250, a flat graphic/);
  assert.equal(r.results[0].card.colors[0].hex, '#1f1f1f');
});
