// Unit and browser-integration checks for lib/media/png.js (decodePng), lib/media/checks.js,
// and renderhost.js diagnostics (`checks: string[]`).
//   node --test scripts/checks/media-checks.test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { encodePng, decodePng } from '../../lib/media/png.js';
import {
  svgRefProblems,
  aspectProblem,
  pixelStats,
  imageProblems,
  frameProblems,
  finalizeChecks,
  formatFontProblems,
} from '../../lib/media/checks.js';
import {
  closeRenderHost,
  mediaBrowser,
  render3d,
  renderIcon,
  renderImage,
  renderVideo,
} from '../../lib/media/renderhost.js';

// ---- PNG helpers for building raw PNGs with specific filter types and headers ----

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(zlib.crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function buildFilteredPng({ width, height, channels, colorType, rowFilters, pixels, bitDepth = 8, interlace = 0 }) {
  const rowBytes = width * channels;
  const raw = Buffer.alloc((rowBytes + 1) * height);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  let rp = 0;
  for (let y = 0; y < height; y++) {
    const f = rowFilters[y];
    raw[rp++] = f;
    const row = y * rowBytes;
    const up = row - rowBytes;
    for (let i = 0; i < rowBytes; i++) {
      const x = pixels[row + i];
      const a = i >= channels ? pixels[row + i - channels] : 0;
      const b = y > 0 ? pixels[up + i] : 0;
      const c = y > 0 && i >= channels ? pixels[up + i - channels] : 0;
      let pred = 0;
      if (f === 1) pred = a;
      else if (f === 2) pred = b;
      else if (f === 3) pred = (a + b) >> 1;
      else if (f === 4) pred = paeth(a, b, c);
      raw[rp++] = (x - pred) & 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = interlace;

  return Buffer.concat([
    PNG_SIG,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function solidRgba(w, h, r, g, b, a = 255) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return { width: w, height: h, data, channels: 4 };
}

function variedRgba(w, h, shift = 0) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = ((x + shift) * 9) & 255;
      data[i + 1] = (y * 13) & 255;
      data[i + 2] = ((x ^ y) + shift * 5) & 255;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data, channels: 4 };
}

// ---- Unit tests ----

describe('decodePng', () => {
  test('round-trips RGBA and RGB from encodePng', async () => {
    const w = 47;
    const h = 31;
    const rgba = variedRgba(w, h).data;
    const rgbaPng = encodePng({ width: w, height: h, data: rgba, channels: 4 });
    const backRgba = await decodePng(rgbaPng);
    assert.equal(backRgba.width, w);
    assert.equal(backRgba.height, h);
    assert.equal(backRgba.channels, 4);
    assert.deepEqual(Buffer.from(backRgba.data), Buffer.from(rgba));

    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      rgb[i * 3] = (i * 17) & 255;
      rgb[i * 3 + 1] = (i * 31) & 255;
      rgb[i * 3 + 2] = (i * 73) & 255;
    }
    const rgbPng = encodePng({ width: w, height: h, data: rgb, channels: 3 });
    const backRgb = await decodePng(rgbPng);
    assert.equal(backRgb.width, w);
    assert.equal(backRgb.height, h);
    for (let i = 0; i < w * h; i++) {
      assert.equal(backRgb.data[i * 4], rgb[i * 3]);
      assert.equal(backRgb.data[i * 4 + 1], rgb[i * 3 + 1]);
      assert.equal(backRgb.data[i * 4 + 2], rgb[i * 3 + 2]);
      assert.equal(backRgb.data[i * 4 + 3], 255);
    }
  });

  test('decodes hand-built PNG using filter types 0, 1, 2, 3, and 4 across colour types 0, 2, 4, 6', async () => {
    // 5 rows so every filter type (0=None, 1=Sub, 2=Up, 3=Average, 4=Paeth) is exercised.
    const w = 7;
    const h = 5;
    const filters = [0, 1, 2, 3, 4];

    // Colour type 6 (RGBA)
    const rgbaPixels = variedRgba(w, h).data;
    const png6 = buildFilteredPng({ width: w, height: h, channels: 4, colorType: 6, rowFilters: filters, pixels: rgbaPixels });
    const dec6 = await decodePng(png6);
    assert.deepEqual(Buffer.from(dec6.data), Buffer.from(rgbaPixels));

    // Colour type 2 (RGB)
    const rgbPixels = new Uint8Array(w * h * 3);
    for (let i = 0; i < rgbPixels.length; i++) rgbPixels[i] = (i * 29 + 5) & 255;
    const png2 = buildFilteredPng({ width: w, height: h, channels: 3, colorType: 2, rowFilters: [1, 2, 3, 4, 1], pixels: rgbPixels });
    const dec2 = await decodePng(png2);
    for (let i = 0; i < w * h; i++) {
      assert.equal(dec2.data[i * 4], rgbPixels[i * 3]);
      assert.equal(dec2.data[i * 4 + 1], rgbPixels[i * 3 + 1]);
      assert.equal(dec2.data[i * 4 + 2], rgbPixels[i * 3 + 2]);
      assert.equal(dec2.data[i * 4 + 3], 255);
    }

    // Colour type 4 (Greyscale + Alpha)
    const gaPixels = new Uint8Array(w * h * 2);
    for (let i = 0; i < w * h; i++) {
      gaPixels[i * 2] = (i * 19) & 255;
      gaPixels[i * 2 + 1] = (i * 41) & 255;
    }
    const png4 = buildFilteredPng({ width: w, height: h, channels: 2, colorType: 4, rowFilters: [1, 3, 2, 4, 0], pixels: gaPixels });
    const dec4 = await decodePng(png4);
    for (let i = 0; i < w * h; i++) {
      assert.equal(dec4.data[i * 4], gaPixels[i * 2]);
      assert.equal(dec4.data[i * 4 + 1], gaPixels[i * 2]);
      assert.equal(dec4.data[i * 4 + 2], gaPixels[i * 2]);
      assert.equal(dec4.data[i * 4 + 3], gaPixels[i * 2 + 1]);
    }

    // Colour type 0 (Greyscale)
    const gPixels = new Uint8Array(w * h);
    for (let i = 0; i < gPixels.length; i++) gPixels[i] = (i * 23) & 255;
    const png0 = buildFilteredPng({ width: w, height: h, channels: 1, colorType: 0, rowFilters: [4, 3, 2, 1, 0], pixels: gPixels });
    const dec0 = await decodePng(png0);
    for (let i = 0; i < w * h; i++) {
      assert.equal(dec0.data[i * 4], gPixels[i]);
      assert.equal(dec0.data[i * 4 + 1], gPixels[i]);
      assert.equal(dec0.data[i * 4 + 2], gPixels[i]);
      assert.equal(dec0.data[i * 4 + 3], 255);
    }
  });

  test('throws on non-PNG, unsupported colour type, 16-bit, or interlaced PNGs', async () => {
    await assert.rejects(() => decodePng(Buffer.from('not a png')), /not a PNG/);
    const px = new Uint8Array(4 * 4 * 4);
    const badDepth = buildFilteredPng({ width: 4, height: 4, channels: 4, colorType: 6, rowFilters: [0, 0, 0, 0], pixels: px, bitDepth: 16 });
    await assert.rejects(() => decodePng(badDepth), /bit depth/i);
    const indexed = buildFilteredPng({ width: 4, height: 4, channels: 1, colorType: 3, rowFilters: [0, 0, 0, 0], pixels: new Uint8Array(16) });
    await assert.rejects(() => decodePng(indexed), /colour type/i);
    const interlaced = buildFilteredPng({ width: 4, height: 4, channels: 4, colorType: 6, rowFilters: [0, 0, 0, 0], pixels: px, interlace: 1 });
    await assert.rejects(() => decodePng(interlaced), /Interlaced/i);
  });
});

describe('svgRefProblems', () => {
  test('catches missing gradient, missing filter, href="#x" on use, style url(#), and duplicate ids', () => {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
        <defs>
          <linearGradient id="okGrad"><stop offset="0%" stop-color="#000"/></linearGradient>
          <rect id="dup" width="10" height="10"/>
          <rect id="dup" width="10" height="10"/>
        </defs>
        <style>.s { clip-path: url('#missingClip'); }</style>
        <rect fill="url(#skyGrad)" filter="url(#glow)" style="stroke: url(#missingStroke)" />
        <rect fill="url(#okGrad)" />
      </svg>
    `;
    const problems = svgRefProblems(svg);
    const joined = problems.join('\n');
    assert.match(joined, /#skyGrad/);
    assert.match(joined, /#glow/);
    assert.match(joined, /#missingStroke/);
    assert.match(joined, /#missingClip/);
    assert.match(joined, /Duplicate id "dup" appears 2 times/);
    assert.equal(problems.length, 5);
  });

  test('caps broken refs at 4 and duplicate ids at 3, and catches href="#x" on use', () => {
    const svg = `
      <svg>
        <defs>
          <g id="d1"/><g id="d1"/>
          <g id="d2"/><g id="d2"/>
          <g id="d3"/><g id="d3"/>
          <g id="d4"/><g id="d4"/>
        </defs>
        <use href="#missingIcon"/>
        <use xlink:href="#missingXlink"/>
        <rect fill="url(#m3)" stroke="url(#m4)" filter="url(#m5)"/>
      </svg>
    `;
    const problems = svgRefProblems(svg);
    const broken = problems.filter((p) => /not defined/.test(p));
    const dups = problems.filter((p) => /Duplicate id/.test(p));
    assert.equal(broken.length, 4);
    assert.match(broken[0], /href="#missingIcon".*#missingIcon/);
    assert.match(broken[1], /xlink:href="#missingXlink"/);
    assert.equal(dups.length, 3);
  });

  test('returns [] for a valid SVG (including forward refs, single quotes, and comments)', () => {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
        <!-- <rect fill="url(#commentedOut)"/> -->
        <rect x="0" y="0" width="100" height="100" fill='url("#skyGrad")' filter="url(#soft)" />
        <use href="#badge" x="10" y="10" />
        <defs>
          <linearGradient id="skyGrad"><stop offset="0%" stop-color="#1e3a8a"/></linearGradient>
          <filter id="soft"><feGaussianBlur stdDeviation="2"/></filter>
          <circle id='badge' r='8'/>
        </defs>
      </svg>
    `;
    assert.deepEqual(svgRefProblems(svg), []);
  });
});

describe('aspectProblem', () => {
  test('reports 1:1 viewBox in 16:9 picture and reverse', () => {
    const msg = aspectProblem(1024, 1024, 1600, 900);
    assert.ok(msg);
    assert.match(msg, /1024×1024 \(1:1\)/);
    assert.match(msg, /1600×900 \(16:9\)/);
    assert.match(msg, /at the sides/);
    assert.match(msg, /viewBox 0 0 1600 900/);

    const tall = aspectProblem(1600, 900, 1024, 1024);
    assert.ok(tall);
    assert.match(tall, /at the top and bottom/);
  });

  test('omits ratio label when not close to a standard ratio and skips <= 2% difference', () => {
    const msg = aspectProblem(100, 100, 1200, 630);
    assert.ok(msg);
    assert.match(msg, /100×100 \(1:1\)/);
    assert.match(msg, /1200×630,/);
    assert.equal(aspectProblem(1000, 1000, 1010, 1000), null);
  });
});

describe('pixelStats and imageProblems', () => {
  test('flags flat single-colour and fully transparent images, and passes varied images', () => {
    const flat = solidRgba(64, 64, 0x1b, 0x10, 0x36, 255);
    const flatStats = pixelStats(flat);
    assert.equal(flatStats.dominantColor, '#1b1036');
    assert.equal(flatStats.dominantShare, 1);
    assert.equal(flatStats.transparentShare, 0);
    assert.equal(flatStats.distinctColors, 1);
    const flatProbs = imageProblems(flatStats, { kind: 'svg' });
    assert.equal(flatProbs.length, 1);
    assert.match(flatProbs[0], /almost one flat colour \(#1b1036, 100% of it\)/);

    const empty = solidRgba(64, 64, 0, 0, 0, 0);
    const emptyStats = pixelStats(empty);
    assert.equal(emptyStats.transparentShare, 1);
    const emptyProbs = imageProblems(emptyStats, { kind: 'svg' });
    assert.equal(emptyProbs.length, 1);
    assert.match(emptyProbs[0], /empty \(fully transparent\)/);

    const varied = variedRgba(64, 64);
    const variedStats = pixelStats(varied);
    assert.ok(variedStats.distinctColors > 20);
    assert.ok(variedStats.lumaStd > 0.05);
    assert.deepEqual(imageProblems(variedStats, { kind: 'svg' }), []);
  });

  test('flags 3D black and blown-out white scenes', () => {
    const black = pixelStats(solidRgba(64, 64, 3, 3, 3, 255));
    const blackProbs = imageProblems(black, { kind: '3d' });
    assert.equal(blackProbs.length, 1);
    assert.match(blackProbs[0], /almost black/);

    const white = pixelStats(solidRgba(64, 64, 252, 252, 252, 255));
    const whiteProbs = imageProblems(white, { kind: '3d' });
    assert.equal(whiteProbs.length, 1);
    assert.match(whiteProbs[0], /blown out to white/);
  });
});

describe('frameProblems and helpers', () => {
  test('flags all-flat, non-moving, and empty-ending videos', () => {
    const flatFrames = [solidRgba(32, 32, 20, 20, 40), solidRgba(32, 32, 20, 20, 40)];
    const flatMsgs = frameProblems(flatFrames, { duration: 2, kind: '2d' });
    assert.equal(flatMsgs.length, 1);
    assert.match(flatMsgs[0], /Every frame is \(almost\) one flat colour/);

    const staticFrames = [variedRgba(32, 32, 0), variedRgba(32, 32, 0), variedRgba(32, 32, 0)];
    assert.deepEqual(frameProblems(staticFrames, { duration: 1, kind: '2d' }), []);
    const staticMsgs = frameProblems(staticFrames, { duration: 2.5, kind: '2d' });
    assert.equal(staticMsgs.length, 1);
    assert.match(staticMsgs[0], /Nothing moves/);

    const emptyEnd = [variedRgba(32, 32, 0), variedRgba(32, 32, 5), solidRgba(32, 32, 0, 0, 0, 255)];
    const endMsgs = frameProblems(emptyEnd, { duration: 2, kind: '2d' });
    assert.equal(endMsgs.length, 1);
    assert.match(endMsgs[0], /ends on an empty frame/);

    const good = [variedRgba(32, 32, 0), variedRgba(32, 32, 4), variedRgba(32, 32, 8)];
    assert.deepEqual(frameProblems(good, { duration: 2, kind: '2d' }), []);
  });

  test('enforces <= 6 checks and <= 300 chars per check', () => {
    const long = 'A'.repeat(400);
    const out = finalizeChecks([long, 'b', 'c', 'd', 'e', 'f', 'g']);
    assert.equal(out.length, 6);
    assert.equal(out[0].length, 300);

    const fontMsgs = formatFontProblems(['NoSuchFont'], ['Segoe UI', 'Georgia', 'Impact', 'Arial', 'Verdana', 'Trebuchet MS', 'Times New Roman', 'Courier New', 'Consolas', 'Comic Sans MS', 'Palatino Linotype', 'Bahnschrift', 'Calibri', 'Cambria', 'Segoe UI Variable Display']);
    assert.equal(fontMsgs.length, 1);
    assert.ok(fontMsgs[0].length <= 300);
    assert.match(fontMsgs[0], /Fonts that are here:/);
  });
});

// ---- Integration tests with headless browser ----

const browser = mediaBrowser();
describe('renderhost diagnostic checks', { skip: !browser.ok ? browser.reason : false }, () => {
  after(async () => {
    await closeRenderHost();
  });

  test('SVG checks catch missing gradient id, aspect mismatch, flat colour, broken XML, cut-off text, missing font, and http image', async () => {
    const missingGrad = await renderImage({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="10" y="10" width="180" height="180" fill="url(#skyGrad)"/></svg>',
      width: 200,
      height: 200,
    });
    assert.ok(missingGrad.checks.some((c) => /#skyGrad/.test(c)), JSON.stringify(missingGrad.checks));

    const mismatch = await renderImage({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect x="40" y="40" width="944" height="944" fill="#2563eb"/><circle cx="512" cy="512" r="240" fill="#fbbf24"/></svg>',
      width: 1600,
      height: 900,
    });
    assert.ok(mismatch.checks.some((c) => /1024×1024 \(1:1\).*1600×900 \(16:9\)/.test(c)), JSON.stringify(mismatch.checks));

    const flatSvg = await renderImage({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="0" y="0" width="200" height="200" fill="#1b1036"/></svg>',
      width: 200,
      height: 200,
    });
    assert.ok(flatSvg.checks.some((c) => /almost one flat colour \(#1b1036/.test(c)), JSON.stringify(flatSvg.checks));

    const emptySvg = await renderImage({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="-500" cy="-500" r="20" fill="#ff0000"/></svg>',
      width: 200,
      height: 200,
      background: 'transparent',
    });
    assert.ok(emptySvg.checks.some((c) => /empty \(fully transparent\)/.test(c)), JSON.stringify(emptySvg.checks));

    const brokenXml = await renderImage({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="10" y="10" width="180" height="180" fill="#ef4444"></svg>',
      width: 200,
      height: 200,
    });
    assert.ok(brokenXml.checks.some((c) => /not well-formed.*line \d+/i.test(c)), JSON.stringify(brokenXml.checks));

    const cutText = await renderImage({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120"><rect width="300" height="120" fill="#0f172a"/><text x="210" y="70" font-size="36" fill="#fff" font-family="NoSuchTestFontXYZ, sans-serif">LUMEN LIGHTS OVERFLOW</text></svg>',
      width: 300,
      height: 120,
    });
    assert.ok(cutText.checks.some((c) => /Text "LUMEN LIGHTS OVERFLOW" runs past the right edge/.test(c)), JSON.stringify(cutText.checks));
    assert.ok(cutText.checks.some((c) => /Font "NoSuchTestFontXYZ" is not on this PC.*Fonts that are here:/.test(c)), JSON.stringify(cutText.checks));

    const netImg = await renderImage({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#1e293b"/><image href="https://example.com/pic.png" width="100" height="100"/></svg>',
      width: 200,
      height: 200,
    });
    assert.ok(netImg.checks.some((c) => /offline/i.test(c)), JSON.stringify(netImg.checks));
  });

  test('good SVG and good icon return checks: []', async () => {
    const goodSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
        <defs>
          <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0ea5e9"/>
            <stop offset="100%" stop-color="#1e3a8a"/>
          </linearGradient>
        </defs>
        <rect width="400" height="300" fill="url(#skyGrad)"/>
        <circle cx="200" cy="140" r="60" fill="#fbbf24"/>
        <text x="200" y="250" text-anchor="middle" font-size="24" font-family="sans-serif" fill="#ffffff">SUNRISE</text>
      </svg>
    `;
    const res = await renderImage({ svg: goodSvg, width: 400, height: 300 });
    assert.deepEqual(res.checks, []);

    const iconRes = await renderIcon({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="#2563eb"/><circle cx="32" cy="32" r="14" fill="#fff"/></svg>',
      sizes: [16, 64],
    });
    assert.deepEqual(iconRes.checks, []);
  });

  test('HTML checks catch overflow, flat colour (including JPEG/WebP), and pass clean HTML', async () => {
    const overflow = await renderImage({
      html: '<div class="wrap">Big Overflowing Card</div>',
      css: '.wrap { width: 420px; height: 260px; background: linear-gradient(135deg,#0f172a,#1d4ed8); color: #fff; font: 700 28px sans-serif; display: flex; align-items: center; justify-content: center; }',
      width: 240,
      height: 160,
    });
    assert.ok(overflow.checks.some((c) => /overflows the 240×160 px picture/.test(c)), JSON.stringify(overflow.checks));

    const flatJpg = await renderImage({
      html: '<div style="width:100vw;height:100vh;background:#1b1036"></div>',
      width: 200,
      height: 150,
      format: 'jpeg',
    });
    assert.ok(flatJpg.checks.some((c) => /almost one flat colour \(#1b1036/.test(c)), JSON.stringify(flatJpg.checks));

    const flatWebp = await renderImage({
      html: '<div style="width:100vw;height:100vh;background:#1b1036"></div>',
      width: 200,
      height: 150,
      format: 'webp',
    });
    assert.ok(flatWebp.checks.some((c) => /almost one flat colour \(#1b1036/.test(c)), JSON.stringify(flatWebp.checks));

    const brokenInline = await renderImage({
      html: '<div style="width:100vw;height:100vh;background:#0f172a"><img src="assets/missing.png"><svg viewBox="0 0 80 80"><rect width="80" height="80" fill="url(#nope)"/></svg></div>',
      width: 160,
      height: 160,
    });
    assert.ok(brokenInline.checks.some((c) => /missing\.png.*failed to load/.test(c)), JSON.stringify(brokenInline.checks));
    assert.ok(brokenInline.checks.some((c) => /#nope/.test(c)), JSON.stringify(brokenInline.checks));

    const goodHtml = await renderImage({
      html: '<div class="card">Ready</div>',
      css: '.card { width: 100vw; height: 100vh; display: grid; place-items: center; background: linear-gradient(90deg, #1e3a8a, #db2777); color: #fff; font: 700 28px sans-serif; }',
      width: 240,
      height: 160,
    });
    assert.deepEqual(goodHtml.checks, []);
  });

  test('renderVideo catches non-moving canvas/HTML videos, empty ending, and returns [] when animated', async () => {
    const staticCanvas = await renderVideo({
      mode: 'canvas',
      code: `
        function draw(ctx, t, info) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, info.width, info.height);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(80, 60, 28, 0, Math.PI * 2);
          ctx.fill();
        }
      `,
      width: 160,
      height: 120,
      fps: 5,
      duration: 1.4,
      format: 'gif',
    });
    assert.ok(staticCanvas.checks.some((c) => /Nothing moves/.test(c)), JSON.stringify(staticCanvas.checks));

    const endEmpty = await renderVideo({
      mode: 'canvas',
      code: `
        function draw(ctx, t, info) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, info.width, info.height);
          if (info.frame < info.frames - 1) {
            ctx.fillStyle = '#f97316';
            ctx.fillRect(20 + info.progress * 80, 30, 40, 40);
          }
        }
      `,
      width: 160,
      height: 120,
      fps: 5,
      duration: 1.4,
      format: 'gif',
    });
    assert.ok(endEmpty.checks.some((c) => /ends on an empty frame/.test(c)), JSON.stringify(endEmpty.checks));

    const movingCanvas = await renderVideo({
      mode: 'canvas',
      code: `
        function draw(ctx, t, info) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, info.width, info.height);
          ctx.fillStyle = '#f97316';
          ctx.fillRect(10 + info.progress * 100, 35, 40, 40);
        }
      `,
      width: 160,
      height: 120,
      fps: 5,
      duration: 1.4,
      format: 'gif',
    });
    assert.deepEqual(movingCanvas.checks, []);

    const staticHtml = await renderVideo({
      mode: 'html',
      html: '<div class="box">Still</div>',
      css: '.box { width: 100vw; height: 100vh; display: grid; place-items: center; background: linear-gradient(45deg, #1d4ed8, #9333ea); color: #fff; font: 700 20px sans-serif; }',
      width: 160,
      height: 120,
      fps: 4,
      duration: 1.5,
      format: 'gif',
    });
    assert.ok(staticHtml.checks.some((c) => /Nothing moves/.test(c)), JSON.stringify(staticHtml.checks));
  });

  test('render3d returns checks on picture and video, and omits checks on model', async () => {
    const black3d = await render3d({
      kind: 'picture',
      code: `
        async function setup({ THREE, scene }) {
          scene.background = new THREE.Color('#000000');
          scene.environment = null;
          scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#ff0000' })));
        }
      `,
      width: 160,
      height: 120,
    });
    assert.ok(black3d.checks.some((c) => /almost black/.test(c)), JSON.stringify(black3d.checks));

    const lit3d = await render3d({
      kind: 'picture',
      code: `
        async function setup({ THREE, scene, kit }) {
          kit.studio({ color: '#24303a', size: 3 });
          const box = new THREE.Mesh(kit.roundedBox(1, 1, 1, 0.1), new THREE.MeshStandardMaterial({ color: '#ed2553' }));
          box.position.y = 0.5;
          scene.add(box);
          kit.frame(box, { padding: 1.5 });
        }
      `,
      width: 160,
      height: 120,
    });
    assert.deepEqual(lit3d.checks, []);

    const staticVideo3d = await render3d({
      kind: 'video',
      code: `
        async function setup({ THREE, scene, kit }) {
          kit.studio({ color: '#24303a', size: 3 });
          const box = new THREE.Mesh(kit.roundedBox(1, 1, 1, 0.1), new THREE.MeshStandardMaterial({ color: '#ed2553' }));
          box.position.y = 0.5;
          scene.add(box);
          kit.frame(box, { padding: 1.5 });
        }
      `,
      width: 160,
      height: 120,
      fps: 5,
      duration: 1.4,
      format: 'gif',
    });
    assert.ok(staticVideo3d.checks.some((c) => /Nothing moves/.test(c)), JSON.stringify(staticVideo3d.checks));

    const model3d = await render3d({
      kind: 'model',
      format: 'glb',
      code: `
        async function setup({ THREE, scene }) {
          const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#ed2553' }));
          scene.add(box);
          return box;
        }
      `,
    });
    assert.equal('checks' in model3d, false);
  });
});
