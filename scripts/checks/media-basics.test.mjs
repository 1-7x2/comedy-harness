// Checks for the media helpers: PNG/ICO writing, the GIF writer ported from FloraLeaf,
// and the vendored WebM/MP4 muxers. Run: node --test scripts/checks/media-basics.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import fs from 'node:fs';
import { encodePng, pngSize, encodeIco, decodeIco } from '../../lib/media/png.js';
import { buildPalette, samplePixels, Quantizer, GifWriter, encodeGif } from '../../lib/media/gif.js';
import { decodePng } from '../../lib/vision/image.js';

// ---------------------------------------------------------------- helpers

function rgbaGradient(w, h) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    d[i] = (x * 7 + y * 3) & 255;
    d[i + 1] = (x * 3 + y * 11) & 255;
    d[i + 2] = (x ^ y) & 255;
    d[i + 3] = (x * 5 + y * 13 + 17) & 255;
  }
  return d;
}

function rgbGradient(w, h) {
  const d = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3;
    d[i] = (x * 9 + y) & 255;
    d[i + 1] = (x + y * 5) & 255;
    d[i + 2] = (x * 3 + y * 7) & 255;
  }
  return d;
}

function grayGradient(w, h) {
  const d = new Uint8Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = (i * 37 + 11) & 255;
  return d;
}

function solidRgba(w, h, r, g, b, a = 255) {
  const d = new Uint8Array(w * h * 4);
  for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; }
  return d;
}

function pngChunks(png) {
  const out = [];
  let pos = 8;
  while (pos + 12 <= png.length) {
    const len = png.readUInt32BE(pos);
    const type = png.toString('latin1', pos + 4, pos + 8);
    out.push({ type, data: png.subarray(pos + 8, pos + 8 + len), crc: png.readUInt32BE(pos + 8 + len), crcInput: png.subarray(pos + 4, pos + 8 + len) });
    pos += 12 + len;
    if (type === 'IEND') break;
  }
  return out;
}

// Walk GIF blocks properly. A plain search for 0x2c would also hit compressed pixel data.
function parseGif(buf) {
  assert.equal(buf.toString('latin1', 0, 6), 'GIF89a');
  const width = buf.readUInt16LE(6);
  const height = buf.readUInt16LE(8);
  const packed = buf[10];
  let pos = 13;
  let gct = null;
  if (packed & 0x80) {
    const n = 3 * (1 << ((packed & 7) + 1));
    gct = buf.subarray(pos, pos + n);
    pos += n;
  }
  const frames = [];
  const delays = [];
  let loop = null;
  while (pos < buf.length) {
    const marker = buf[pos++];
    if (marker === 0x3b) return { width, height, gct, frames, delays, loop, trailer: true };
    if (marker === 0x21) {
      const label = buf[pos++];
      if (label === 0xf9) {
        const size = buf[pos++];
        assert.equal(size, 4);
        delays.push(buf.readUInt16LE(pos + 1));
        pos += size;
        assert.equal(buf[pos++], 0);
      } else if (label === 0xff) {
        const size = buf[pos++];
        const app = buf.toString('latin1', pos, pos + size);
        pos += size;
        const blocks = [];
        while (buf[pos] !== 0) { const n = buf[pos++]; blocks.push(buf.subarray(pos, pos + n)); pos += n; }
        pos++;
        if (app === 'NETSCAPE2.0' && blocks.length && blocks[0][0] === 1) loop = blocks[0][1] | (blocks[0][2] << 8);
      } else {
        while (buf[pos] !== 0) { const n = buf[pos++]; pos += n; }
        pos++;
      }
      continue;
    }
    if (marker === 0x2c) {
      const left = buf.readUInt16LE(pos);
      const top = buf.readUInt16LE(pos + 2);
      const fw = buf.readUInt16LE(pos + 4);
      const fh = buf.readUInt16LE(pos + 6);
      const ipacked = buf[pos + 8];
      pos += 9;
      let lct = null;
      if (ipacked & 0x80) {
        const n = 3 * (1 << ((ipacked & 7) + 1));
        lct = buf.subarray(pos, pos + n);
        pos += n;
      }
      const minCode = buf[pos++];
      const parts = [];
      while (buf[pos] !== 0) { const n = buf[pos++]; parts.push(buf.subarray(pos, pos + n)); pos += n; }
      pos++;
      frames.push({ left, top, width: fw, height: fh, lct, minCode, data: Buffer.concat(parts) });
      continue;
    }
    throw new Error(`unexpected GIF block 0x${marker.toString(16)} at ${pos - 1}`);
  }
  throw new Error('GIF has no trailer');
}

// A tiny GIF LZW decoder, just for the tests. It follows the usual decoder rule:
// add one table entry per code after the first, and widen the code when the next
// entry no longer fits.
function lzwDecode(minCode, data, count) {
  const clear = 1 << minCode;
  const eoi = clear + 1;
  let size = minCode + 1;
  let next = eoi + 1;
  let dict;
  let prev = null;
  const reset = () => {
    dict = new Array(4096);
    for (let i = 0; i < clear; i++) dict[i] = [i];
    dict[clear] = null;
    dict[eoi] = null;
    next = eoi + 1;
    size = minCode + 1;
    prev = null;
  };
  reset();
  const out = new Uint8Array(count);
  let o = 0, bit = 0;
  const read = () => {
    let code = 0;
    for (let i = 0; i < size; i++, bit++) {
      const byte = data[bit >> 3];
      if (byte === undefined) return -1;
      code |= ((byte >> (bit & 7)) & 1) << i;
    }
    return code;
  };
  for (;;) {
    const code = read();
    if (code < 0 || code === eoi) break;
    if (code === clear) { reset(); continue; }
    let entry;
    if (code < next && dict[code]) entry = dict[code];
    else if (code === next && prev) entry = [...prev, prev[0]];
    else throw new Error(`bad LZW code ${code} (next ${next}, size ${size})`);
    for (const v of entry) { if (o < out.length) out[o++] = v; }
    if (prev && next < 4096) {
      dict[next++] = [...prev, entry[0]];
      if (next === (1 << size) && size < 12) size++;
    }
    prev = entry;
  }
  return out;
}

// ---------------------------------------------------------------- PNG

test('PNG: RGBA gradient round-trips pixel for pixel', () => {
  const w = 97, h = 61;
  const data = rgbaGradient(w, h);
  const png = encodePng({ width: w, height: h, data });
  assert.deepEqual(pngSize(png), { width: w, height: h });
  const back = decodePng(png);
  assert.equal(back.w, w);
  assert.equal(back.h, h);
  assert.deepEqual(Buffer.from(back.data), Buffer.from(data));
});

test('PNG: RGB and grey round-trip through the existing decoder', () => {
  const w = 53, h = 29;
  const rgb = rgbGradient(w, h);
  const rgbPng = encodePng({ width: w, height: h, data: rgb, channels: 3 });
  const rgbBack = decodePng(rgbPng);
  assert.equal(rgbBack.w, w);
  assert.equal(rgbBack.h, h);
  for (let i = 0; i < w * h; i++) {
    assert.equal(rgbBack.data[i * 4], rgb[i * 3], `red at ${i}`);
    assert.equal(rgbBack.data[i * 4 + 1], rgb[i * 3 + 1], `green at ${i}`);
    assert.equal(rgbBack.data[i * 4 + 2], rgb[i * 3 + 2], `blue at ${i}`);
    assert.equal(rgbBack.data[i * 4 + 3], 255, `alpha at ${i}`);
  }

  const grey = grayGradient(w, h);
  const greyPng = encodePng({ width: w, height: h, data: grey, channels: 1 });
  const greyBack = decodePng(greyPng);
  for (let i = 0; i < w * h; i++) {
    assert.equal(greyBack.data[i * 4], grey[i], `grey red at ${i}`);
    assert.equal(greyBack.data[i * 4 + 1], grey[i], `grey green at ${i}`);
    assert.equal(greyBack.data[i * 4 + 2], grey[i], `grey blue at ${i}`);
    assert.equal(greyBack.data[i * 4 + 3], 255, `grey alpha at ${i}`);
  }
});

test('PNG: 1x1 and odd sizes stay exact', () => {
  const one = encodePng({ width: 1, height: 1, data: new Uint8Array([12, 34, 56, 78]) });
  const back = decodePng(one);
  assert.deepEqual([...back.data], [12, 34, 56, 78]);

  const odd = encodePng({ width: 1, height: 7, data: rgbaGradient(1, 7) });
  const oddBack = decodePng(odd);
  assert.deepEqual(Buffer.from(oddBack.data), Buffer.from(rgbaGradient(1, 7)));
});

test('PNG: 1000x700 encodes and decodes correctly, quickly', () => {
  const w = 1000, h = 700;
  const data = rgbaGradient(w, h);
  const t0 = Date.now();
  const png = encodePng({ width: w, height: h, data });
  const encodeMs = Date.now() - t0;
  assert.ok(encodeMs < 10000, `encode took ${encodeMs} ms`);
  assert.deepEqual(pngSize(png), { width: w, height: h });
  const back = decodePng(png);
  assert.deepEqual(Buffer.from(back.data), Buffer.from(data));
  assert.ok(png.length < data.length, 'a gradient should compress');
});

test('PNG: every chunk CRC matches zlib.crc32', { skip: typeof zlib.crc32 !== 'function' && 'this Node has no zlib.crc32' }, () => {
  const png = encodePng({ width: 31, height: 17, data: rgbaGradient(31, 17) });
  assert.deepEqual(png.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const chunks = pngChunks(png);
  assert.deepEqual(chunks.map((c) => c.type), ['IHDR', 'IDAT', 'IEND']);
  assert.equal(chunks[0].data.length, 13);
  assert.equal(chunks[0].data[8], 8); // bit depth
  assert.equal(chunks[0].data[9], 6); // RGBA
  assert.equal(chunks[0].data[12], 0); // not interlaced
  assert.equal(chunks[2].data.length, 0);
  for (const c of chunks) {
    assert.equal(zlib.crc32(c.crcInput), c.crc, `${c.type} CRC`);
  }
});

test('PNG: pngSize rejects things that are not PNGs', () => {
  assert.equal(pngSize(Buffer.from('not a png at all')), null);
  assert.equal(pngSize(Buffer.from([0x89, 0x50, 0x4e, 0x47])), null);
  const png = encodePng({ width: 4, height: 4, data: rgbaGradient(4, 4) });
  assert.equal(pngSize(png.subarray(0, 20)), null);
});

test('PNG: bad arguments are refused', () => {
  assert.throws(() => encodePng({ width: 0, height: 1, data: new Uint8Array(0) }), /whole pixels/);
  assert.throws(() => encodePng({ width: 2, height: 2, data: new Uint8Array(3), channels: 2 }), /channels/);
  assert.throws(() => encodePng({ width: 2, height: 2, data: new Uint8Array(3) }), /16 bytes/);
});

// ---------------------------------------------------------------- ICO

test('ICO: 16/32/48/256 round-trip, 256 stored as a zero byte', () => {
  const sizes = [256, 16, 48, 32]; // deliberately unsorted: encodeIco must sort
  const images = sizes.map((size, k) => ({ size, png: encodePng({ width: size, height: size, data: solidRgba(size, size, 20 + k * 40, 60, 200 - k * 30) }) }));
  const ico = encodeIco(images);
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 4);
  assert.deepEqual([0, 1, 2, 3].map((i) => ico[6 + i * 16]), [16, 32, 48, 0]);
  assert.deepEqual([0, 1, 2, 3].map((i) => ico[6 + i * 16 + 1]), [16, 32, 48, 0]);
  for (let i = 0; i < 4; i++) {
    assert.equal(ico.readUInt16LE(6 + i * 16 + 4), 1, 'planes');
    assert.equal(ico.readUInt16LE(6 + i * 16 + 6), 32, 'bits per pixel');
  }

  const back = decodeIco(ico);
  assert.deepEqual(back.map((e) => [e.width, e.height]), [[16, 16], [32, 32], [48, 48], [256, 256]]);
  for (const entry of back) {
    assert.ok(entry.png, 'PNG entry');
    const png = decodePng(entry.png);
    assert.deepEqual([png.w, png.h], [entry.width, entry.height]);
  }
  // The 16px image was the second one we passed in, so its red is 20 + 40.
  assert.equal(decodePng(back[0].png).data[0], 60);
  // Offsets follow the directory and point at real PNG signatures.
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (let i = 0; i < 4; i++) {
    const off = ico.readUInt32LE(6 + i * 16 + 12);
    assert.deepEqual(ico.subarray(off, off + 8), signature);
  }
});

test('ICO: an old BMP entry reports its size with png null', () => {
  const dib = Buffer.alloc(40);
  dib.writeUInt32LE(40, 0);
  dib.writeInt32LE(24, 4);
  dib.writeInt32LE(48, 8); // twice the height, for the XOR and AND masks
  dib.writeUInt16LE(1, 12);
  dib.writeUInt16LE(32, 14);
  const ico = Buffer.alloc(6 + 16 + dib.length);
  ico.writeUInt16LE(0, 0);
  ico.writeUInt16LE(1, 2);
  ico.writeUInt16LE(1, 4);
  ico[6] = 24; ico[7] = 24;
  ico.writeUInt16LE(1, 6 + 4);
  ico.writeUInt16LE(32, 6 + 6);
  ico.writeUInt32LE(dib.length, 6 + 8);
  ico.writeUInt32LE(22, 6 + 12);
  dib.copy(ico, 22);
  assert.deepEqual(decodeIco(ico).map((e) => [e.width, e.height, e.png]), [[24, 24, null]]);
});

test('ICO: junk is refused', () => {
  assert.throws(() => encodeIco([]), /at least one/);
  assert.throws(() => encodeIco([{ size: 300, png: Buffer.alloc(4) }]), /1\.\.256/);
  assert.throws(() => encodeIco([{ size: 32, png: encodePng({ width: 16, height: 16, data: solidRgba(16, 16, 1, 2, 3) }) }]), /32x32 PNG/);
  assert.throws(() => decodeIco(Buffer.from('hello')), /not an ICO/);
});

// ---------------------------------------------------------------- GIF

test('GIF: header, screen size, loop, one frame, trailer, red pixels', () => {
  const w = 8, h = 8;
  const gif = Buffer.from(encodeGif([solidRgba(w, h, 255, 0, 0)], { width: w, height: h, fps: 10, dither: false }));
  assert.equal(gif.toString('latin1', 0, 6), 'GIF89a');
  assert.equal(gif.readUInt16LE(6), w);
  assert.equal(gif.readUInt16LE(8), h);
  assert.equal(gif[gif.length - 1], 0x3b);

  const parsed = parseGif(gif);
  assert.equal(parsed.frames.length, 1);
  assert.equal(parsed.loop, 0);
  assert.deepEqual(parsed.delays, [10]); // 100 / 10 fps, in centiseconds
  const indices = lzwDecode(parsed.frames[0].minCode, parsed.frames[0].data, w * h);
  const pal = parsed.frames[0].lct || parsed.gct;
  for (let i = 0; i < w * h; i++) {
    const o = indices[i] * 3;
    assert.ok(pal[o] > 240 && pal[o + 1] < 16 && pal[o + 2] < 16, `pixel ${i} is red`);
  }
});

test('GIF: three frames are counted from the image descriptors', () => {
  const w = 6, h = 4;
  const frames = [
    solidRgba(w, h, 255, 0, 0),
    solidRgba(w, h, 0, 255, 0),
    solidRgba(w, h, 0, 0, 255),
  ];
  const gif = Buffer.from(encodeGif(frames, { width: w, height: h, fps: 25, dither: false }));
  const parsed = parseGif(gif);
  assert.equal(parsed.frames.length, 3);
  assert.deepEqual(parsed.delays, [4, 4, 4]);
  const wanted = [[255, 0, 0], [0, 255, 0], [0, 0, 255]];
  parsed.frames.forEach((frame, k) => {
    const indices = lzwDecode(frame.minCode, frame.data, w * h);
    const pal = frame.lct || parsed.gct;
    for (let i = 0; i < w * h; i++) {
      const o = indices[i] * 3;
      for (let c = 0; c < 3; c++) {
        assert.ok(Math.abs(pal[o + c] - wanted[k][c]) < 16, `frame ${k} pixel ${i} channel ${c}`);
      }
    }
  });
});

test('GIF: LZW survives a full dictionary and emits a clear code', () => {
  const w = 256, h = 256;
  const palette = new Uint8Array(768);
  for (let i = 0; i < 256; i++) {
    palette[i * 3] = i;
    palette[i * 3 + 1] = (i * 37) & 255;
    palette[i * 3 + 2] = (i * 91) & 255;
  }
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const indices = new Uint8Array(w * h);
  for (let i = 0; i < indices.length; i++) indices[i] = Math.floor(rnd() * 256);

  const writer = new GifWriter(w, h, palette);
  writer.addFrame(indices, 7);
  const bytes = writer.finish();
  const parsed = parseGif(Buffer.from(bytes));
  // Random pixel data almost certainly contains 0x2c bytes; structural parsing still finds one frame.
  assert.equal(parsed.frames.length, 1);
  assert.equal(parsed.frames[0].width, w);
  assert.equal(parsed.frames[0].height, h);
  assert.deepEqual(Buffer.from(lzwDecode(parsed.frames[0].minCode, parsed.frames[0].data, w * h)), Buffer.from(indices));
});

test('GIF: palette sampling and nearest-colour mapping', () => {
  const rgba = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < 16; i++) { rgba[i * 4] = i; rgba[i * 4 + 3] = 255; }
  const samples = [];
  samplePixels(rgba, 2, samples);
  assert.equal(samples.length, 8 * 3);
  assert.deepEqual(samples.slice(0, 6), [0, 0, 0, 2, 0, 0]);

  const pal = buildPalette(Uint8Array.from([255, 0, 0, 0, 0, 255]));
  assert.equal(pal.length, 768);
  const first = [...pal.subarray(0, 3)].join(',');
  const second = [...pal.subarray(3, 6)].join(',');
  assert.deepEqual([first, second].sort(), ['0,0,255', '255,0,0']);
  for (let i = 6; i < 768; i++) assert.equal(pal[i], 0, 'unused palette entries are zero');

  const redIndex = first === '255,0,0' ? 0 : 1;
  const blueIndex = 1 - redIndex;
  const q = new Quantizer(pal, false);
  const indices = q.map(new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]), 2, 1);
  assert.deepEqual([...indices], [redIndex, blueIndex]);
});

test('GIF: bad arguments are refused', () => {
  assert.throws(() => encodeGif([], { width: 2, height: 2 }), /at least one/);
  assert.throws(() => encodeGif([new Uint8Array(3)], { width: 2, height: 2 }), /16 bytes/);
});

// ---------------------------------------------------------------- vendored muxers

test('vendored muxers are self-contained ESM with Muxer and ArrayBufferTarget', async () => {
  const dir = new URL('../../lib/media/vendor/', import.meta.url);
  for (const [name, version] of [['webm-muxer', '5.1.4'], ['mp4-muxer', '5.2.2']]) {
    const file = new URL(`${name}.mjs`, dir);
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /^\s*import\s/m, `${name} has no imports`);
    assert.match(text, new RegExp(`${name} ${version.replace('.', '\\.')}`), `${name} header names its version`);
    assert.match(text, /MIT License/);
    assert.match(text, /Vanilagy/);

    const mod = await import(file.href);
    assert.equal(typeof mod.Muxer, 'function', `${name}.Muxer`);
    assert.equal(typeof mod.ArrayBufferTarget, 'function', `${name}.ArrayBufferTarget`);

    // The constructor works in Node; finalising needs real encoded chunks, which the app
    // supplies through WebCodecs, so the smoke test stops at the public methods.
    const target = new mod.ArrayBufferTarget();
    const muxer = new mod.Muxer({
      target,
      video: { codec: name === 'webm-muxer' ? 'V_VP9' : 'avc', width: 64, height: 64 },
      ...(name === 'mp4-muxer' ? { fastStart: 'in-memory' } : {}),
    });
    assert.equal(typeof muxer.addVideoChunk, 'function', `${name} can take video chunks`);
    assert.equal(typeof muxer.addAudioChunk, 'function', `${name} can take audio chunks`);
    assert.equal(typeof muxer.finalize, 'function', `${name} can finalise`);
  }

  const licences = fs.readFileSync(new URL('LICENSES.txt', dir), 'utf8');
  assert.match(licences, /webm-muxer 5\.1\.4/);
  assert.match(licences, /mp4-muxer 5\.2\.2/);
  assert.match(licences, /Copyright \(c\) 2022 Vanilagy/);
  assert.match(licences, /Copyright \(c\) 2023 Vanilagy/);
  assert.match(licences, /MIT License/);
});
