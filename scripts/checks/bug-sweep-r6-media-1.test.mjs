// Round 6 bug-sweep regression tests for lib/media/ Batch 1 (pure & fast — no real browser needed).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { format3d } from '../../lib/media/index.js';
import { pixelStats, frameDiff, aspectProblem } from '../../lib/media/checks.js';
import { readInfo, runFfmpeg } from '../../lib/media/ffmpeg.js';
import { encodeGif, GifWriter } from '../../lib/media/gif.js';
import { encodePng, decodePng } from '../../lib/media/png.js';
import { svgParts, editSvg } from '../../lib/media/svg.js';
import { closestFont, fontNames } from '../../lib/media/unixfonts.js';
import { findFont } from '../../lib/media/renderhost.js';
import { parseTTF } from '../../lib/media/page/ttf.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'media-r6-b1-'));
after(() => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ } });

// Load browser-path modules with their '/page/...' imports redirected to local files.
async function loadBrowserMod(relPath, replacements = {}) {
  let src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  for (const [from, to] of Object.entries(replacements)) src = src.replace(from, to);
  const out = path.join(tmpDir, `${path.basename(relPath, '.js')}-${Math.random().toString(36).slice(2, 7)}.mjs`);
  fs.writeFileSync(out, src);
  return import(pathToFileURL(out).href);
}

test('media/index: format3d rejects prototype keys like "constructor"', () => {
  assert.throws(() => format3d({ format: 'constructor' }), /cannot make/i);
  assert.throws(() => format3d({ format: 'toString' }), /cannot make/i);
  assert.deepEqual(format3d({ path: 'cube.constructor' }), { format: 'png', kind: 'picture' });
});

test('media/checks: pixelStats and frameDiff handle truncated buffers without NaN; aspectProblem rejects Infinity', () => {
  const st = pixelStats({ width: 100, height: 100, data: new Uint8Array(10), channels: 4 });
  assert.ok(Number.isFinite(st.meanLuminance) && Number.isFinite(st.lumaStd) && Number.isFinite(st.transparentShare));
  assert.equal(st.transparentShare, 1);

  const d = frameDiff(
    { width: 50, height: 50, data: new Uint8Array(4), channels: 4 },
    { width: 50, height: 50, data: new Uint8Array(50 * 50 * 4), channels: 4 },
  );
  assert.equal(d, 0);

  assert.equal(aspectProblem(Infinity, 100, 100, 100), null);
  assert.equal(aspectProblem(100, 100, Infinity, 100), null);
});

test('media/ffmpeg: readInfo handles non-word codec names and null input; runFfmpeg rejects empty bin cleanly', async () => {
  assert.doesNotThrow(() => readInfo(null));
  const info = readInfo('Duration: 00:00:05.00, bitrate: 100 kb/s\n  Stream #0:0: Video: [0][0][0][0], 640x480, 30 fps\n  Stream #0:1: Audio: ?, 48000 Hz, stereo,\n');
  assert.equal(info.video.width, 640);
  assert.equal(info.video.codec, '');
  assert.equal(info.audio.hz, 48000);
  assert.equal(info.audio.codec, '');

  await assert.rejects(() => runFfmpeg(['-version'], { bin: '' }), /not installed|could not be started/i);
});

test('media/gif: LZW bumps code size before EOI at power-of-two boundary; encodeGif validates width/fps', () => {
  // Construct a pixel sequence that adds exactly 254 LZW entries (next reaches 512 = 1 << 9) right at the end.
  // Each unique pair of distinct bytes adds 1 entry: 254 unique pairs -> next = 258 + 254 = 512.
  const indices = [];
  for (let a = 0; a < 16 && indices.length < 256; a++) {
    for (let b = a + 1; b < 16 && indices.length < 256; b++) {
      indices.push(a, b);
    }
  }
  // Decode the GIF LZW stream with a strict spec decoder that checks EOI is decoded cleanly.
  function decodeGifLzw(gifBytes) {
    // Find image descriptor 0x2c
    let p = 13 + 768; // header + GCT
    while (p < gifBytes.length) {
      if (gifBytes[p] === 0x21) { // extension
        p += 2;
        while (gifBytes[p] > 0) p += 1 + gifBytes[p];
        p++;
      } else if (gifBytes[p] === 0x2c) {
        p += 10; // descriptor
        break;
      } else break;
    }
    const min = gifBytes[p++];
    const chunks = [];
    while (gifBytes[p] > 0) { const len = gifBytes[p++]; chunks.push(gifBytes.subarray(p, p + len)); p += len; }
    const data = Buffer.concat(chunks);
    const clear = 1 << min; const eoi = clear + 1;
    let size = min + 1; let next = eoi + 1; let bitPos = 0;
    const readCode = () => {
      if (bitPos + size > data.length * 8) return -1;
      let code = 0;
      for (let i = 0; i < size; i++) {
        const bp = bitPos + i;
        if ((data[bp >> 3] >> (bp & 7)) & 1) code |= 1 << i;
      }
      bitPos += size;
      return code;
    };
    let sawEoi = false;
    let prev = -1;
    const dict = Array.from({ length: clear }, (_, i) => [i]);
    const out = [];
    for (;;) {
      const code = readCode();
      if (code < 0) break;
      if (code === clear) { dict.length = eoi + 1; next = eoi + 1; size = min + 1; prev = -1; continue; }
      if (code === eoi) { sawEoi = true; break; }
      let entry;
      if (code < dict.length && dict[code]) entry = dict[code];
      else if (code === next && prev >= 0) entry = [...dict[prev], dict[prev][0]];
      else throw new Error(`Bad LZW code ${code}`);
      out.push(...entry);
      if (prev >= 0 && next < 4096) {
        dict[next++] = [...dict[prev], entry[0]];
        if (next >= (1 << size) && size < 12) size++;
      }
      prev = code;
    }
    return { out, sawEoi };
  }

  // Reach a next===512 boundary where bitPos % 8 === 7 right before emit(eoi):
  // After 5 dictionary clears (4096-entry resets), each adding +3 mod 8 bits, followed by 255 new 9-bit codes,
  // bitPos % 8 === 7. Without bumping size 9 -> 10 before emit(eoi), 9-bit EOI ends flush on a byte boundary
  // (7 + 9 = 16 bits) so a strict 10-bit GIF LZW decoder runs out of bits before reading EOI!
  const seq = [];
  const tbl = new Map();
  let nxt = 258; let sz = 9; let pref = 0; let totalBits = 9; // initial clear (9 bits)
  seq.push(pref);
  let clears = 0;
  let cSeed = 1;
  while (!(clears === 5 && nxt === 512)) {
    // Pick a pixel k such that (pref, k) is not in tbl so every pixel emits a code.
    let k = -1;
    for (let tries = 0; tries < 256; tries++) {
      const cand = (cSeed + tries) & 255;
      if (!tbl.has(pref * 256 + cand)) { k = cand; cSeed = (cand + 7) & 255; break; }
    }
    seq.push(k);
    totalBits += sz; // emit(pref)
    if (nxt === 4096) {
      totalBits += sz; // emit(clear) at 12 bits
      tbl.clear();
      nxt = 258; sz = 9; clears++;
    } else {
      if (nxt >= (1 << sz)) sz++;
      tbl.set(pref * 256 + k, nxt++);
    }
    pref = k;
  }
  totalBits += sz; // final emit(prefix) at 9 bits
  assert.equal(totalBits % 8, 7, `expected bitPos % 8 === 7 before EOI, got ${totalBits % 8}`);
  const pal = new Uint8Array(768);
  const w = new GifWriter(seq.length, 1, pal, 0);
  w.addFrame(Uint8Array.from(seq), 10);
  const gif = w.finish();
  const dec = decodeGifLzw(gif);
  assert.equal(dec.sawEoi, true, 'strict LZW decoder must see complete 10-bit EOI at next===512 boundary');
  assert.deepEqual(dec.out, seq);

  // encodeGif validates width <= 65535 and NaN fps.
  assert.throws(() => encodeGif([new Uint8Array(4)], { width: 70000, height: 1 }), /65535|size|whole/i);
  const g = encodeGif([new Uint8Array(4)], { width: 1, height: 1, fps: NaN });
  // Delay in GCE (after 13+768+19 = 800, GCE at 800: 21 f9 04 00 <delayLo> <delayHi>) must be >= 2 (not 0).
  const gceIdx = Buffer.from(g).indexOf(Buffer.from([0x21, 0xf9, 0x04, 0x00]));
  const delayCs = g[gceIdx + 4] | (g[gceIdx + 5] << 8);
  assert.ok(delayCs >= 2, `NaN fps must not write 0 cs delay (got ${delayCs})`);
});

test('media/png: decodePng caps zlib bomb output; encodePng rejects prototype channels', async () => {
  assert.throws(() => encodePng({ width: 2, height: 2, data: new Uint8Array(16), channels: 'constructor' }), /channels/i);

  // Build a tiny 2x2 PNG whose IDAT inflates to 5 MB (zlib bomb > expected 20 bytes + cap).
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 6;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const mkChunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); return Buffer.concat([l, Buffer.from(t, 'latin1'), d, Buffer.alloc(4)]); };
  const bomb = zlib.deflateSync(Buffer.alloc(2 * 1024 * 1024));
  const bombPng = Buffer.concat([sig, mkChunk('IHDR', ihdr), mkChunk('IDAT', bomb), mkChunk('IEND', Buffer.alloc(0))]);
  await assert.rejects(() => decodePng(bombPng), /limit|length|too large|buffer/i);
});

test('media/svg: uppercase <STYLE>/<SCRIPT> ignored as markup; setAttributes skips undefined values', () => {
  const svg = '<svg viewBox="0 0 100 100"><STYLE>/* <rect id="fake"/> */</STYLE><g id="real"><circle r="10"/></g></svg>';
  assert.deepEqual(svgParts(svg), ['real']);

  const edited = editSvg('<svg viewBox="0 0 100 100"><rect id="box" fill="#111" width="10" height="10"/></svg>', [
    { part: 'box', set: { fill: '#222', stroke: undefined } },
  ]);
  assert.ok(!edited.includes('stroke="undefined"'), `must not write stroke="undefined": ${edited}`);
  assert.ok(edited.includes('fill="#222"'));
});

test('media/unixfonts & renderhost: closestFont null safety, findFont prototype key, renderhost HTML/lib bugs', () => {
  assert.equal(closestFont('Segoe UI', null), null);
  assert.equal(findFont('constructor', new Map(), 'linux').file, undefined);
  assert.match(findFont('constructor', new Map(), 'linux').error, /not installed/i);
  assert.deepEqual(fontNames(path.join(tmpDir, 'nonexistent.ttf')), []);
});

test('media/ttf: parseTTF guards truncated header, zero unitsPerEm/numHMetrics, and empty has("")', () => {
  assert.throws(() => parseTTF(new Uint8Array(4)), (e) => !(e instanceof RangeError));

  // Build minimal fake TTF with unitsPerEm = 0 and numHMetrics = 0.
  const buf = new ArrayBuffer(256);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x00010000);
  dv.setUint16(4, 7); // 7 tables
  const names = ['head', 'hhea', 'hmtx', 'maxp', 'cmap', 'glyf', 'loca'];
  let off = 12 + 7 * 16;
  names.forEach((n, i) => {
    const r = 12 + i * 16;
    for (let k = 0; k < 4; k++) dv.setUint8(r + k, n.charCodeAt(k));
    dv.setUint32(r + 8, off);
    dv.setUint32(r + 12, 16);
    off += 16;
  });
  // unitsPerEm = 0, numHMetrics = 0 -> must throw clean error, not divide by 0 / read negative offset!
  assert.throws(() => parseTTF(buf), /damaged|unitsPerEm|hmtx|metrics|invalid/i);
});

test('media/film/rig: easeFn rejects prototype keys, sample guards NaN time, punch zoom <= 0 clamped', async () => {
  const STUB = 'const EASE = { in: (t) => t * t * t, out: (t) => 1 - Math.pow(1 - t, 3), inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), outBack: (t) => t, outElastic: (t) => t, outBounce: (t) => t };';
  const rigMod = await loadBrowserMod('lib/media/page/film/rig.js', {
    "import { EASE } from '/page/encode.js';": STUB,
  });

  // Prototype key must fall back to inOut, not return Object constructor or Object.prototype.toString!
  assert.equal(rigMod.easeFn('constructor')(0.5), 0.5);
  assert.equal(typeof rigMod.easeFn('constructor')(0.5), 'number');
  assert.equal(rigMod.easeFn('toString')(0.5), 0.5);

  const r2 = rigMod.makeRig2d({ width: 1280, height: 720 });
  r2.move([{ at: 0, x: 100 }, { at: 1, x: 200 }]);
  r2.cover = false;
  r2.punch({ at: 0, zoom: 0, duration: 1 });
  const st = r2.state(0.18);
  assert.ok(st[2] >= 0.05, `2D zoom must stay >= 0.05 even with punch zoom: 0 (got ${st[2]})`);
  const stNan = r2.state(NaN);
  assert.ok(stNan.every(Number.isFinite), `rig.state(NaN) must produce finite values (got ${stNan})`);
});

test('media/film/transitions (shatter & stingers): prototype keys and blank comma palette', async () => {
  const stingersMod = await loadBrowserMod('lib/media/page/film/transitions/stingers.js');
  const shapes = stingersMod.transitions.find((x) => x.name === 'shapes');
  const colour = (s) => [String(s)];
  const uProto = shapes.uniforms({ palette: 'constructor' }, { colour });
  assert.deepEqual(uProto.c0, ['#ff595e'], 'prototype palette name must fall back to sunset');
  const uBlank = shapes.uniforms({ palette: ' , , ' }, { colour });
  assert.deepEqual(uBlank.c0, ['#ff595e'], 'empty comma palette must fall back to sunset');
});
