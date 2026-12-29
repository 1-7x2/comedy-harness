// Round 6 bug sweep — lib/vision/ (index.js, image.js, unix.js, colors.js, ocr.js, pick.js, see.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { visionTools, detectPalette, compareFrames } from '../../lib/vision/index.js';
import { decodePng, decodeBmp, encodeBmp, resample, nearestResize, takeEndFrame } from '../../lib/vision/image.js';
import { headerOf, decodeOnUnix, readOnUnix, tesseractLines } from '../../lib/vision/unix.js';
import { hexOf, allColorFormats, backgroundOf } from '../../lib/vision/colors.js';
import { mergeByPosition } from '../../lib/vision/ocr.js';
import { parsePoints, jpegSteps } from '../../lib/vision/pick.js';
import { exifOf, seeImages, diffImages, analyze, summaryLine, clearVisionCache } from '../../lib/vision/see.js';

function crc32(buf) {
  let c; const t = [];
  for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  let crc = 0xffffffff;
  for (const b of buf) crc = t[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h, rgba, { depth = 8, ctype = 6, rawOverride = null, extraChunks = [] } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = depth; ihdr[9] = ctype;
  let raw = rawOverride;
  if (!raw) {
    const stride = w * 4;
    raw = Buffer.alloc((stride + 1) * h);
    for (let y = 0; y < h; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    ...extraChunks,
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

test('vision/index: visionTools enforces resolveIn and IMAGE_EXT on args.images[].path', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-vis-sec-'));
  try {
    const ws = path.join(tmp, 'ws');
    fs.mkdirSync(ws);
    const outsidePng = path.join(tmp, 'secret.png');
    const px = Buffer.alloc(4 * 4 * 4, 255);
    fs.writeFileSync(outsidePng, makePng(4, 4, px));
    const resolveIn = (root, p) => {
      const full = path.resolve(root, p);
      if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error('outside workspace');
      return full;
    };
    const tools = visionTools({ resolveIn });
    for (const name of ['look_at_image', 'pick_color', 'detect_palette']) {
      await assert.rejects(
        tools[name]({ images: [{ name: 'secret.png', path: outsidePng }] }, ws),
        /outside workspace/i,
        `${name} must reject out-of-workspace path inside args.images`,
      );
    }
    const insideTxt = path.join(ws, 'notes.txt');
    fs.writeFileSync(insideTxt, 'secret');
    await assert.rejects(
      tools.detect_palette({ images: [{ name: 'notes.txt', path: 'notes.txt' }] }, ws),
      /not an image file/i,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('vision/index: detectPalette strips newlines from GPL header and compareFrames rejects Infinity scale', async () => {
  const px = Buffer.alloc(16 * 16 * 4);
  for (let i = 0; i < px.length; i += 4) { px[i] = 200; px[i + 1] = 40; px[i + 2] = 60; px[i + 3] = 255; }
  const b64 = makePng(16, 16, px).toString('base64');
  const pal = await detectPalette([{ name: 'evil\n0 0 0\tINJECTED.png', data: b64 }]);
  const gplLines = pal.studio.formats.gpl.split('\n');
  assert.match(gplLines[1], /^Name: evil/);
  assert.match(gplLines[2], /^Columns: 1$/);
  assert.doesNotMatch(pal.studio.formats.gpl, /\n0 0 0\tINJECTED/);

  const cmp = await compareFrames(
    { name: 'a.png', data: b64 },
    { name: 'b.png', data: b64 },
    { scale: Infinity, ocr: false },
  );
  assert.equal(cmp.diff.width, 16);
  assert.equal(cmp.diff.height, 16);
});

test('vision/image: corrupt PNG/BMP bounds, decompression bomb cap, resample filter fallback, nearestResize clamp', () => {
  // Invalid PNG bit depth (0) must throw clean error, not divide by zero
  const badDepth = makePng(2, 2, null, { depth: 0, ctype: 6, rawOverride: Buffer.alloc(10) });
  assert.throws(() => decodePng(badDepth), /bit depth|unsupported/i);

  // Truncated IDAT must throw instead of silently reading undefined
  const truncIdat = makePng(8, 8, null, { depth: 8, ctype: 2, rawOverride: Buffer.alloc(5) });
  assert.throws(() => decodePng(truncIdat), /truncated|short|corrupt/i);

  // PNG decompression bomb (1x1 header with 20 MB of zeroes in IDAT) must be capped
  const bombRaw = Buffer.alloc(20 * 1024 * 1024);
  const bombPng = makePng(1, 1, null, { depth: 8, ctype: 6, rawOverride: bombRaw });
  assert.throws(() => decodePng(bombPng), /larger than|too large|ERR_BUFFER_TOO_LARGE/i);

  // Truncated tRNS chunk must not crash with RangeError
  const shortTrns = makePng(2, 2, Buffer.alloc(2 * 2 * 4, 255), {
    ctype: 2,
    rawOverride: Buffer.alloc((2 * 3 + 1) * 2),
    extraChunks: [pngChunk('tRNS', Buffer.from([0, 1]))], // needs 6 bytes for RGB
  });
  assert.doesNotThrow(() => decodePng(shortTrns));

  // Corrupt BMP: 12-byte stub, negative width, unsupported bpp=16
  assert.throws(() => decodeBmp(Buffer.from('BM0123456789', 'latin1')), /short|header|BMP/i);
  const negBmp = encodeBmp(2, 2, { rgba: Buffer.alloc(16, 255) });
  negBmp.writeInt32LE(-2, 18);
  assert.throws(() => decodeBmp(negBmp), /unusable BMP size/i);
  const bpp16 = encodeBmp(2, 2, { rgba: Buffer.alloc(16, 255) });
  bpp16.writeUInt16LE(16, 28);
  assert.throws(() => decodeBmp(bpp16), /unsupported|bit depth|BMP/i);

  // resample prototype-key kind fallback & nearestResize zero dimension clamp
  const img = { w: 4, h: 4, data: new Uint8ClampedArray(64).fill(128) };
  assert.doesNotThrow(() => resample(img.data, 4, 4, 4, 2, 2, 'constructor', true));
  const nr = nearestResize(img, 0, 0);
  assert.equal(nr.w, 1);
  assert.equal(nr.h, 1);
});

test('vision/unix: empty darwin batch, prototype platform, zero-dim header, surrogate-pair CJK tesseractLines', async () => {
  const empty = await readOnUnix(os.tmpdir(), [], { platform: 'darwin', exec: async () => ({ code: 0, out: '[]', err: '' }) });
  assert.equal(empty.size, 0);

  // Prototype platform must not throw TypeError on IN_PNG['constructor']
  const res = await decodeOnUnix(
    [{ buf: Buffer.from('not-a-real-pic'), format: 'webp' }],
    1000,
    { platform: 'constructor', chromium: null, exec: async () => ({ missing: true, code: 1, out: '', err: '' }) },
  );
  assert.equal(res[0].ok, false);

  // Zero-dimension GIF header must not cause origW=0 / origH=0
  const zeroGif = Buffer.from('GIF89a\x00\x00\x00\x00\x00\x00', 'latin1');
  assert.equal(headerOf(zeroGif), null);

  // Surrogate-pair CJK characters (𠮷 + 野) must join without an inserted space
  const tsv = [
    'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
    '5\t1\t1\t1\t1\t1\t10\t10\t20\t20\t95\t𠮷',
    '5\t1\t1\t1\t1\t2\t30\t10\t20\t20\t95\t野',
  ].join('\n');
  const lines = tesseractLines(tsv);
  assert.equal(lines[0].t, '𠮷野');
});

test('vision/colors: hexOf NaN safety, allColorFormats clamping, backgroundOf empty image', () => {
  assert.equal(hexOf(NaN, 0, 255), '#0000ff');
  const fmt = Object.fromEntries(allColorFormats([300, -10, 128.6], 128.7));
  assert.equal(fmt.HEX, '#FF0081');
  assert.equal(fmt['HEX with alpha'], '#FF008181');
  assert.equal(fmt.RGB, 'rgb(255, 0, 129)');
  assert.equal(fmt.Decimal, String((255 << 16) | 129));
  assert.deepEqual(backgroundOf({ w: 0, h: 0, data: new Uint8ClampedArray(0) }, [{ rgb: [0, 0, 0], kind: 'Black' }]), { verdict: 'unknown' });
});

test('vision/ocr: takeEndFrame ignores <<end>> inside JSON payload and splits only on its own delimiter line', () => {
  const inline = '[{"id":"0__standard","success":true,"text":"marker <<end>> inside text"}]\r\n';
  assert.equal(takeEndFrame(inline), null, '<<end>> inside JSON line must not prematurely terminate frame');
  const full = `${inline}<<end>>\r\nNEXT`;
  const frame = takeEndFrame(full);
  assert.ok(frame);
  assert.deepEqual(JSON.parse(frame.text)[0].text, 'marker <<end>> inside text');
  assert.equal(frame.rest, 'NEXT');
  assert.ok(mergeByPosition([{ text: 'Keep', x: 10, y: 10, w: 60, h: 16 }], []).length === 1);
});

test('vision/pick: parsePoints skips null entries and jpegSteps handles truncated 16-bit DQT safely', () => {
  assert.deepEqual(parsePoints([null, undefined, [10, 20], { x: 30, y: 40 }]), [[10, 20], [30, 40]]);
  // Truncated 16-bit DQT (pq=1, tq=0, only 1 byte after header before end) must return null, not throw RangeError
  const truncDqt = Buffer.from([0xFF, 0xD8, 0xFF, 0xDB, 0x00, 0x04, 0x10, 0x05]);
  assert.doesNotThrow(() => jpegSteps(truncDqt));
  assert.equal(jpegSteps(truncDqt), null);
});

test('vision/see: EXIF after standalone marker and 0-numerator exposure, error cache isolation, duplicate removed text, transparent image', async () => {
  // EXIF preceded by 0xFF 0x01 standalone marker & exposure [0, 10]
  const tiff = Buffer.alloc(128);
  tiff.write('II', 0, 'latin1'); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(2, 8);
  tiff.writeUInt16LE(0x0110, 10); tiff.writeUInt16LE(2, 12); tiff.writeUInt32LE(5, 14); tiff.writeUInt32LE(100, 18); // Model
  tiff.writeUInt16LE(0x8769, 22); tiff.writeUInt16LE(4, 24); tiff.writeUInt32LE(1, 26); tiff.writeUInt32LE(40, 30); // ExifIFD
  tiff.write('Fuji\u0000', 100, 'latin1');
  tiff.writeUInt16LE(1, 40);
  tiff.writeUInt16LE(0x829a, 42); tiff.writeUInt16LE(5, 44); tiff.writeUInt32LE(1, 46); tiff.writeUInt32LE(80, 50); // Exposure 0/10
  tiff.writeUInt32LE(0, 80); tiff.writeUInt32LE(10, 84);
  const app1 = Buffer.concat([Buffer.from('Exif\u0000\u0000', 'latin1'), tiff]);
  const len = Buffer.alloc(2); len.writeUInt16BE(app1.length + 2);
  const jpeg = Buffer.concat([
    Buffer.from([0xFF, 0xD8, 0xFF, 0x01, 0xFF, 0xFF, 0xE1]),
    len,
    app1,
    Buffer.from([0xFF, 0xDA, 0x00, 0x02]),
  ]);
  const ex = exifOf(jpeg);
  assert.equal(ex?.model, 'Fuji');
  assert.equal(ex?.exposure, '0 s');

  // seeImages must not cache failed opens under name:err across different failures
  clearVisionCache();
  const r1 = await seeImages([{ name: 'same.png', data: Buffer.from('not-png').toString('base64') }], { ocr: false });
  const r2 = await seeImages([{ name: 'same.png', path: path.join(os.tmpdir(), 'definitely-missing-file-r6.png') }], { ocr: false });
  assert.equal(r1.results[0].ok, false);
  assert.equal(r2.results[0].ok, false);
  assert.notEqual(r2.results[0].error, r1.results[0].error, 'failed open must not return stale cached error');

  // diffImages: two removed lines with identical text, only one replaced -> the other must stay in pureRemoved
  const blank = { w: 200, h: 100, data: new Uint8ClampedArray(200 * 100 * 4).fill(255) };
  const diff = diffImages(
    { name: 'a.png', img: blank, origW: 200, origH: 100 },
    { name: 'b.png', img: blank, origW: 200, origH: 100 },
    { lines: [{ text: 'Draft', x: 10, y: 10, w: 40, h: 12 }, { text: 'Draft', x: 10, y: 70, w: 40, h: 12 }] },
    { lines: [{ text: 'Final', x: 10, y: 10, w: 40, h: 12 }] },
  );
  assert.equal(diff.textDiff.changed.length, 1);
  assert.equal(diff.textDiff.removed.length, 1);
  assert.equal(diff.textDiff.removed[0].y, 70);

  // Fully transparent image: analyze + summaryLine must not crash or leave trailing "mostly "
  const clearImg = { w: 16, h: 16, data: new Uint8ClampedArray(16 * 16 * 4) };
  const res = analyze({ name: 'clear.png', ok: true, img: clearImg, origW: 16, origH: 16, format: 'png' });
  const sum = summaryLine(res);
  assert.doesNotMatch(sum, /mostly\s*$/);
});
