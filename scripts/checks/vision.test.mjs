// Built-in vision (lib/vision/): decoders, the palette, colour names, the OCR scoring and line merge, and the whole
// look at a synthetic screenshot. Nothing here needs Windows: OCR itself is tested live (see the session note).
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { decodePng, decodeBmp, encodeBmp, sniff } from '../../lib/vision/image.js';
import { paletteOf, colorName, colorKind, redmean, backgroundOf } from '../../lib/vision/colors.js';
import { scoreLine, scoreText, stripNoisy, reconcile, looksBroken, lineQuality, mergeByPosition, cascadeStages } from '../../lib/vision/ocr.js';
import { analyze, reportText, companionReportText, parseRegion, parsePoints, exifOf, seeImages, diffImages, diffReportText, tablesOf, layoutOf, zonesOf, clearVisionCache } from '../../lib/vision/see.js';
import { visionRule, visionAttachmentText, visionDiffText, shotVisionText, visionFocus, VISION_PRECISION_WORDS } from '../../public/plugins/vision.js';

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
  assert.match(text, /Colour picture \(64 × \d+ letters/);
  assert.match(text, /\|R{64}\|/); // the red bar across the top, in the colour picture
  assert.match(text, /\|D+Y+D+\|/); // the yellow circle on the dark background
  assert.match(text, /in this picture: D black #1F1F1F, R red #ED2553, Y yellow #FFD700/);
  assert.ok(!/ASCII picture/.test(text), 'the brightness picture comes only with show "ascii"');
  assert.match(reportText(analyze({ name: 'ui.png', ok: true, img, origW: img.w, origH: img.h, format: 'png' }, { show: 'ascii' })), /ASCII picture/);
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

test('OCR scoring handles CJK, Cyrillic, camelCase, hex codes and URLs without losing noise detection', () => {
  assert.ok(scoreLine('設定を保存する') > 40, 'Japanese text scored properly');
  assert.ok(scoreLine('保存更改并继续') > 40, 'Chinese text scored properly');
  assert.ok(scoreLine('설정 저장하기') > 40, 'Korean text scored properly');
  assert.ok(scoreLine('Сохранить изменения') > 30, 'Russian text scored properly');
  assert.ok(!looksBroken('useState GitHub TypeScript #ed2553 https://example.com/a?x=1'));
  assert.ok(!looksBroken('What is the button color?'));
  assert.ok(looksBroken('C0medy Harness Settin s'));
  assert.equal(stripNoisy('設定を保存する\n@#|~ _'), '設定を保存する');
  assert.equal(stripNoisy('Comedy Harness Settings\ngemma4\n32k\nqwen2.5\n16k\n@#|~ _'), 'Comedy Harness Settings\ngemma4\n32k\nqwen2.5\n16k');
});

test('OCR cascade includes adaptive local contrast stage for uneven lighting', () => {
  const W = 80; const H = 40;
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const bg = 80 + Math.round(x * 2); // uneven illumination across x
    const isInk = y >= 15 && y <= 24 && x >= 20 && x <= 60;
    const v = isInk ? Math.max(0, bg - 50) : bg;
    const o = (y * W + x) * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
  }
  const c = cascadeStages({ w: W, h: H, data: d });
  assert.ok(c.order.includes('adaptive'));
  const st = c.stage('adaptive').make();
  assert.ok(st.g && st.w > W && st.h > H);
  // Check both dark ink (0) and white background (255) exist in adaptive output
  let dark = 0; let light = 0;
  for (const v of st.g) { if (v < 128) dark++; else light++; }
  assert.ok(dark > 20 && light > dark);
});

test('PNG decoder reads pHYs DPI and tEXt metadata chunks', () => {
  const img = uiPicture(16, 12);
  const base = encodePng(img.w, img.h, Buffer.from(img.data));
  // Insert pHYs (144 DPI = 5669 px/m) and tEXt (Software\0ComedyHarness) right after IHDR
  const phys = Buffer.alloc(9); phys.writeUInt32BE(5669, 0); phys.writeUInt32BE(5669, 4); phys[8] = 1;
  const txt = Buffer.from('Software\0ComedyHarness', 'latin1');
  const ihdrEnd = 8 + 12 + 13;
  const withMeta = Buffer.concat([base.subarray(0, ihdrEnd), chunk('pHYs', phys), chunk('tEXt', txt), base.subarray(ihdrEnd)]);
  const back = decodePng(withMeta);
  assert.equal(back.dpi, 144);
  assert.equal(back.meta?.Software, 'ComedyHarness');
  const r = analyze({ name: 'meta.png', ok: true, img: back, origW: back.w, origH: back.h, format: 'png', dpi: back.dpi, meta: back.meta });
  const rep = reportText(r);
  assert.match(rep, /144 DPI/);
  assert.match(rep, /PNG metadata: Software: ComedyHarness/);
});

test('EXIF parser reads aperture, shutter speed, ISO and focal length', () => {
  const tiff = Buffer.alloc(160);
  tiff.write('II', 0, 'latin1'); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  // IFD0 at 8: 2 entries (Model + ExifIFD pointer at 40)
  tiff.writeUInt16LE(2, 8);
  tiff.writeUInt16LE(0x0110, 10); tiff.writeUInt16LE(2, 12); tiff.writeUInt32LE(5, 14); tiff.writeUInt32LE(130, 18); // Model -> "Sony\0"
  tiff.writeUInt16LE(0x8769, 22); tiff.writeUInt16LE(4, 24); tiff.writeUInt32LE(1, 26); tiff.writeUInt32LE(40, 30); // ExifIFD at 40
  tiff.write('Sony\u0000', 130, 'latin1');
  // ExifIFD at 40: 4 entries (ExposureTime, FNumber, ISO, FocalLength)
  tiff.writeUInt16LE(4, 40);
  tiff.writeUInt16LE(0x829a, 42); tiff.writeUInt16LE(5, 44); tiff.writeUInt32LE(1, 46); tiff.writeUInt32LE(100, 50); // 1/250
  tiff.writeUInt16LE(0x829d, 54); tiff.writeUInt16LE(5, 56); tiff.writeUInt32LE(1, 58); tiff.writeUInt32LE(108, 62); // 18/10 -> f/1.8
  tiff.writeUInt16LE(0x8827, 66); tiff.writeUInt16LE(3, 68); tiff.writeUInt32LE(1, 70); tiff.writeUInt16LE(400, 74); // ISO 400
  tiff.writeUInt16LE(0x920a, 78); tiff.writeUInt16LE(5, 80); tiff.writeUInt32LE(1, 82); tiff.writeUInt32LE(116, 86); // 35/1 -> 35mm
  tiff.writeUInt32LE(1, 100); tiff.writeUInt32LE(250, 104);
  tiff.writeUInt32LE(18, 108); tiff.writeUInt32LE(10, 112);
  tiff.writeUInt32LE(35, 116); tiff.writeUInt32LE(1, 120);
  const app1 = Buffer.concat([Buffer.from('Exif\u0000\u0000', 'latin1'), tiff]); const len = Buffer.alloc(2); len.writeUInt16BE(app1.length + 2);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), len, app1, Buffer.from([0xff, 0xda, 0, 2])]);
  const ex = exifOf(jpeg);
  assert.equal(ex.model, 'Sony');
  assert.equal(ex.exposure, '1/250 s');
  assert.equal(ex.fNumber, 'f/1.8');
  assert.equal(ex.iso, 400);
  assert.equal(ex.focalLength, '35mm');
});

test('parseRegion supports report x/y ranges, dot-dot ranges, and percentage regions', () => {
  assert.deepEqual(parseRegion('x 300-400, y 200-228', 450, 250), { x: 300, y: 200, w: 100, h: 28 });
  assert.deepEqual(parseRegion('x 300–400, y 200–228', 450, 250), { x: 300, y: 200, w: 100, h: 28 });
  assert.deepEqual(parseRegion('100,50..400,200', 450, 250), { x: 100, y: 50, w: 300, h: 150 });
  assert.deepEqual(parseRegion('10%,20%,50%,40%', 400, 200), { x: 40, y: 40, w: 200, h: 80 });
  assert.deepEqual(parseRegion('top 20%', 400, 200), { x: 0, y: 0, w: 400, h: 40 });
  assert.deepEqual(parseRegion('left 25%', 400, 200), { x: 0, y: 0, w: 100, h: 200 });
});

test('layout structure, button padding/centering, and table reconstruction', () => {
  const img = uiPicture(450, 250);
  // Off-center text inside the button (button is x 300..400, y 200..228; text at x 315..385, y 204..216 -> T 4, B 12)
  const r = analyze({ name: 'ui.png', ok: true, img, origW: img.w, origH: img.h, format: 'png' }, {
    ocr: {
      lines: [
        { text: 'Save changes', x: 315, y: 204, w: 70, h: 12 },
        { text: 'Name', x: 20, y: 50, w: 40, h: 12 }, { text: 'Value', x: 160, y: 50, w: 40, h: 12 },
        { text: 'Alpha', x: 20, y: 74, w: 40, h: 12 }, { text: '100', x: 160, y: 74, w: 30, h: 12 },
        { text: 'Beta', x: 20, y: 98, w: 40, h: 12 }, { text: '250', x: 160, y: 98, w: 30, h: 12 },
      ],
      text: 'Name Value\nAlpha 100\nBeta 250\nSave changes',
      method: 'Standard Clean',
    },
  });
  assert.ok(r.layout.some((l) => /top band/.test(l)), `expected top band in ${JSON.stringify(r.layout)}`);
  const btn = r.areas.find((a) => a.text.includes('Save changes'));
  assert.ok(btn?.margins, 'expected measured text margins inside button');
  assert.ok(btn.margins.bottom > btn.margins.top, `expected shifted up margins: ${JSON.stringify(btn.margins)}`);
  assert.equal(r.tables.length, 1);
  assert.equal(r.tables[0].rows.length, 3);
  const rep = reportText(r);
  assert.match(rep, /Layout structure:.*top band/);
  assert.match(rep, /padding L \d+ \/ R \d+ \/ T \d+ \/ B \d+ px \(vertically off-center/);
  assert.match(rep, /\| Alpha \| 100 \|/);
  // Companion report omits ASCII & Colour map but keeps exact details, layout, margins and tables
  const comp = companionReportText(r);
  assert.ok(!/ASCII picture/.test(comp));
  assert.ok(!/Colour map/.test(comp));
  assert.match(comp, /450 × 250 px/);
  assert.match(comp, /#ED2553/);
  assert.match(comp, /padding L \d+/);
  assert.match(comp, /\| Beta \| 250 \|/);
});

test('visual diff finds changed pixel region, color shift and text edits between two images', async () => {
  clearVisionCache();
  const a = uiPicture(450, 250);
  const b = uiPicture(450, 250);
  // Change the button on image B from pink-red (#ed2553) to green (#22c55e)
  for (let y = 200; y < 228; y++) for (let x = 300; x < 400; x++) {
    const i = (y * 450 + x) * 4; b.data[i] = 34; b.data[i + 1] = 197; b.data[i + 2] = 94;
  }
  const d = diffImages(
    { name: 'before.png', img: a, origW: 450, origH: 250 },
    { name: 'after.png', img: b, origW: 450, origH: 250 },
    { lines: [{ text: 'Save', x: 320, y: 206, w: 60, h: 14 }] },
    { lines: [{ text: 'Saved!', x: 320, y: 206, w: 65, h: 14 }] },
  );
  assert.ok(d.samePct > 0.95 && d.changedPct > 0.01);
  assert.equal(d.regions.length, 1);
  assert.ok(d.regions[0].box.x >= 290 && d.regions[0].box.y >= 190);
  const txt = diffReportText(d);
  assert.match(txt, /#ED2553.*→.*#22C55E/);
  assert.match(txt, /"Save" → "Saved!"/);

  // End-to-end through seeImages in companion mode + cache hit
  const pA = encodePng(a.w, a.h, Buffer.from(a.data)).toString('base64');
  const pB = encodePng(b.w, b.h, Buffer.from(b.data)).toString('base64');
  const res = await seeImages([{ name: 'before.png', data: pA }, { name: 'after.png', data: pB }], { mode: 'companion', compare: true, ocr: false });
  assert.ok(res.diff.includes('Visual comparison'));
  assert.ok(res.companion.includes('Visual comparison'));
  assert.ok(!res.companion.includes('ASCII picture'));
  const res2 = await seeImages([{ name: 'before.png', data: pA }, { name: 'after.png', data: pB }], { mode: 'companion', compare: true, ocr: false });
  assert.equal(res2, res, 'second identical call hits LRU cache');
});

test('photo 3x3 spatial zones detect top-blue / bottom-green layout', () => {
  const W = 90; const H = 90; const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    if (y < 30) { d[o] = 60; d[o + 1] = 140; d[o + 2] = 230; } // sky blue top
    else if (y >= 60) { d[o] = 30; d[o + 1] = 150; d[o + 2] = 50; } // green bottom
    else { d[o] = 180; d[o + 1] = 140; d[o + 2] = 100; }
    d[o + 3] = 255;
  }
  const z = zonesOf({ w: W, h: H, data: d }, null);
  assert.equal(z.zones.length, 9);
  assert.match(z.zones[1].color, /blue/);
  assert.match(z.zones[7].color, /green/);
});

test('vision plugin: secret double-source notes for vision models stay silent and focused', () => {
  const blindRule = visionRule({ native: false });
  const nativeRule = visionRule({ native: true });
  assert.match(blindRule, /You cannot see pictures/);
  assert.match(nativeRule, /You can see pictures directly/);
  assert.match(nativeRule, /Never mention these hidden measurement notes/);

  const att = { name: 'shot.png', sight: 'FULL REPORT\nASCII picture', sightCompanion: 'Details: 450 × 250 px.\nColours, most used first: #ED2553 pinkish red 18%.\n- pinkish red (#ED2553) rectangle, bottom right; padding L 10 / R 10 / T 4 / B 12 px (vertically off-center by 8px)', sightSummary: '450 × 250, screenshot' };
  const nativeMsg = visionAttachmentText(att, { full: true, native: true });
  assert.match(nativeMsg, /Silent pixel measurements for “shot\.png”/);
  assert.match(nativeMsg, /do not mention this note/);
  assert.ok(!nativeMsg.includes('ASCII picture'));
  const nativeOld = visionAttachmentText(att, { full: false, canLook: true, native: true });
  assert.match(nativeOld, /Silent summary of earlier image/);

  const focus = visionFocus('Is the button centered and what is the hex color?', [att], { native: true });
  assert.match(focus, /Silent pixel measurements matching this question/);
  assert.match(focus, /#ED2553/);
  assert.match(focus, /off-center/);

  assert.match(visionDiffText('Pixel similarity: 98.0%', { native: true }), /do not mention this note/);
  assert.match(shotVisionText('Details: 800 × 600 px.', { native: true, source: 'preview_screenshot' }), /Silent pixel measurements of this preview_screenshot/);
  assert.match(shotVisionText('Details: 800 × 600 px.', { native: false, source: 'preview_screenshot' }), /Built-in vision measured this preview_screenshot/);
  assert.ok(VISION_PRECISION_WORDS.test('What exact hex color is that button?'));
  assert.ok(VISION_PRECISION_WORDS.test('Check if the text is centered with pixel margins'));
});
