import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  closeRenderHost,
  mediaBrowser,
  renderIcon,
  renderImage,
  renderVideo,
} from '../../lib/media/renderhost.js';
import { decodeIco, encodePng, pngSize } from '../../lib/media/png.js';
import { decodePng } from '../../lib/vision/image.js';

const browser = mediaBrowser();

function sinePcm(seconds, hz = 440, sampleRate = 48000) {
  const n = Math.round(seconds * sampleRate);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = 0.25 * Math.sin((2 * Math.PI * hz * i) / sampleRate);
    left[i] = v;
    right[i] = v;
  }
  return { left, right, sampleRate };
}

// Walk GIF89a blocks cleanly so LZW bytes cannot produce false frame-count matches.
function countGifFrames(buf) {
  if (buf.toString('latin1', 0, 6) !== 'GIF89a') return 0;
  let pos = 10;
  const packed = buf[pos];
  pos += 3;
  if (packed & 0x80) {
    const gctSize = 3 * (1 << ((packed & 0x07) + 1));
    pos += gctSize;
  }
  let frames = 0;
  while (pos < buf.length) {
    const b = buf[pos++];
    if (b === 0x3b) break; // Trailer
    if (b === 0x21) {
      pos++; // Extension label
      while (pos < buf.length) {
        const len = buf[pos++];
        if (len === 0) break;
        pos += len;
      }
    } else if (b === 0x2c) {
      frames++;
      const lPacked = buf[pos + 8];
      pos += 9;
      if (lPacked & 0x80) {
        pos += 3 * (1 << ((lPacked & 0x07) + 1));
      }
      pos++; // LZW minimum code size
      while (pos < buf.length) {
        const len = buf[pos++];
        if (len === 0) break;
        pos += len;
      }
    } else {
      break;
    }
  }
  return frames;
}

describe('media renderhost', { skip: !browser.ok ? browser.reason : false }, () => {
  after(async () => {
    await closeRenderHost();
  });

  test('mediaBrowser reports an installed browser', () => {
    assert.equal(browser.ok, true);
    assert.ok(browser.path);
    assert.ok(browser.name);
  });

  test('renderImage renders SVG on transparent background with exact pixels', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><circle cx="100" cy="100" r="70" fill="#ff0000"/></svg>';
    const res = await renderImage({ svg, width: 200, height: 200, background: 'transparent', format: 'png' });
    assert.equal(res.mime, 'image/png');
    assert.equal(res.width, 200);
    assert.equal(res.height, 200);

    const img = decodePng(res.bytes);
    assert.equal(img.w, 200);
    assert.equal(img.h, 200);

    // Center pixel (100, 100) must be opaque red.
    const center = (100 * 200 + 100) * 4;
    assert.ok(img.data[center] > 230, `expected red R, got ${img.data[center]}`);
    assert.ok(img.data[center + 1] < 20, `expected low G, got ${img.data[center + 1]}`);
    assert.ok(img.data[center + 2] < 20, `expected low B, got ${img.data[center + 2]}`);
    assert.equal(img.data[center + 3], 255);

    // Corner pixel (2, 2) must be fully transparent.
    const corner = (2 * 200 + 2) * 4;
    assert.equal(img.data[corner + 3], 0);
  });

  test('renderImage renders HTML+CSS, scale 2, jpeg, and webp', async () => {
    const html = '<div class="box">Hello</div>';
    const css = '.box { width: 100vw; height: 100vh; display: grid; place-items: center; background: #1e40af; color: #fff; font: 700 32px sans-serif; }';

    const scaled = await renderImage({ html, css, width: 200, height: 200, scale: 2, format: 'png' });
    assert.equal(scaled.width, 400);
    assert.equal(scaled.height, 400);
    const decoded = decodePng(scaled.bytes);
    assert.equal(decoded.w, 400);
    assert.equal(decoded.h, 400);

    const jpg = await renderImage({ html, css, width: 160, height: 120, format: 'jpeg', quality: 0.9 });
    assert.equal(jpg.mime, 'image/jpeg');
    assert.equal(jpg.bytes[0], 0xff);
    assert.equal(jpg.bytes[1], 0xd8);
    assert.equal(jpg.bytes[2], 0xff);

    const webp = await renderImage({ html, css, width: 160, height: 120, format: 'webp', quality: 0.9 });
    assert.equal(webp.mime, 'image/webp');
    assert.equal(webp.bytes.toString('latin1', 0, 4), 'RIFF');
    assert.equal(webp.bytes.toString('latin1', 8, 12), 'WEBP');
  });

  test('renderImage serves declared local assets and blocks traversal', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-asset-'));
    const assetPath = path.join(dir, 'green.png');
    const px = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < px.length; i += 4) { px[i] = 0; px[i + 1] = 220; px[i + 2] = 0; px[i + 3] = 255; }
    fs.writeFileSync(assetPath, encodePng({ width: 16, height: 16, data: px }));

    try {
      const res = await renderImage({
        html: '<img src="assets/green.png" style="width:100px;height:100px;display:block">',
        width: 100,
        height: 100,
        assets: { 'green.png': assetPath },
      });
      const decoded = decodePng(res.bytes);
      const mid = (50 * 100 + 50) * 4;
      assert.ok(decoded.data[mid + 1] > 180);

      await assert.rejects(
        () => renderImage({ html: '<div>x</div>', width: 50, height: 50, assets: { '../bad.png': assetPath } }),
        /Invalid asset name/,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('renderIcon produces valid ICO and per-size crisp PNGs', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="12" fill="#2563eb"/></svg>';
    const sizes = [16, 24, 32, 48, 64, 128, 256];
    const res = await renderIcon({ svg, sizes });
    assert.equal(res.pngs.length, sizes.length);
    for (let i = 0; i < sizes.length; i++) {
      assert.equal(res.pngs[i].size, sizes[i]);
      const sz = pngSize(res.pngs[i].bytes);
      assert.deepEqual(sz, { width: sizes[i], height: sizes[i] });
    }
    const entries = decodeIco(res.ico);
    assert.equal(entries.length, sizes.length);
    for (let i = 0; i < sizes.length; i++) {
      assert.equal(entries[i].width, sizes[i]);
      assert.equal(entries[i].height, sizes[i]);
      assert.ok(entries[i].png);
      const sz = pngSize(entries[i].png);
      assert.deepEqual(sz, { width: sizes[i], height: sizes[i] });
    }
  });

  test('renderVideo canvas mode produces MP4 with avc1 + mp4a, poster, and contact sheet', async () => {
    const code = `
      function draw(ctx, t, info) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, info.width, info.height);
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(40 + info.progress * 240, 120, 30, 0, Math.PI * 2);
        ctx.fill();
      }
    `;
    const res = await renderVideo({
      mode: 'canvas',
      code,
      width: 320,
      height: 240,
      fps: 10,
      duration: 1,
      format: 'mp4',
      audio: sinePcm(1, 440, 44100),
    });

    assert.equal(res.ext, 'mp4');
    assert.equal(res.mime, 'video/mp4');
    assert.equal(res.frames, 10);
    assert.equal(res.bytes.toString('latin1', 4, 8), 'ftyp');
    const txt = res.bytes.toString('latin1');
    assert.ok(txt.includes('avc1'), 'expected avc1 track box in MP4');
    if (process.platform === 'linux' && res.audioCodec === 'opus') assert.ok(txt.includes('Opus') && txt.includes('dOps'), 'Chrome on Linux has no AAC: the sound is Opus'); else assert.ok(txt.includes('mp4a'), 'expected mp4a audio track box in MP4');

    const posterSz = pngSize(res.poster);
    assert.deepEqual(posterSz, { width: 320, height: 240 });
    const sheetSz = pngSize(res.sheet);
    assert.ok(sheetSz && sheetSz.width <= 1200);
  });

  test('renderVideo canvas mode produces WebM with EBML magic and A_OPUS audio', async () => {
    const code = `
      function draw(ctx, t, info) {
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, info.width, info.height);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(20 + info.progress * 200, 80, 60, 60);
      }
    `;
    const res = await renderVideo({
      mode: 'canvas',
      code,
      width: 320,
      height: 240,
      fps: 10,
      duration: 1,
      format: 'webm',
      audio: sinePcm(1, 440, 48000),
    });

    assert.equal(res.ext, 'webm');
    assert.equal(res.mime, 'video/webm');
    assert.equal(res.bytes[0], 0x1a);
    assert.equal(res.bytes[1], 0x45);
    assert.equal(res.bytes[2], 0xdf);
    assert.equal(res.bytes[3], 0xa3);
    assert.ok(res.bytes.toString('latin1').includes('A_OPUS'), 'expected A_OPUS track in WebM');
  });

  test('renderVideo canvas mode produces GIF89a with exact frame count', async () => {
    const code = `
      function draw(ctx, t, info) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, info.width, info.height);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(Math.round(info.progress * 120), 40, 40, 40);
      }
    `;
    const res = await renderVideo({
      mode: 'canvas',
      code,
      width: 160,
      height: 120,
      fps: 10,
      duration: 1,
      format: 'gif',
    });

    assert.equal(res.ext, 'gif');
    assert.equal(res.mime, 'image/gif');
    assert.equal(res.bytes.toString('latin1', 0, 6), 'GIF89a');
    assert.equal(countGifFrames(res.bytes), 10);
  });

  test('renderVideo html mode advances CSS animation deterministically across contact sheet', async () => {
    const html = '<div class="stage"><div class="mover"></div></div>';
    const css = `
      .stage { width: 320px; height: 180px; background: #000; position: relative; overflow: hidden; }
      .mover {
        position: absolute; top: 60px; left: 0px; width: 40px; height: 60px;
        background: #ff0000;
        animation: slide 1s linear forwards;
      }
      @keyframes slide {
        from { transform: translateX(0px); }
        to { transform: translateX(280px); }
      }
    `;
    const res = await renderVideo({
      mode: 'html',
      html,
      css,
      width: 320,
      height: 180,
      fps: 10,
      duration: 1,
      format: 'mp4',
    });

    const sheet = decodePng(res.sheet);
    // 3x3 grid with pad = 8, cellW = 320, cellH = 180.
    const pad = 8;
    const cellW = 320;
    const cellH = 180;
    const meanRedX = (col, row) => {
      const x0 = pad + col * (cellW + pad);
      const y0 = pad + row * (cellH + pad);
      let sumX = 0;
      let count = 0;
      // Sample middle vertical band (y = 70..110) inside the cell, avoiding the top-left label.
      for (let y = 70; y < 110; y++) {
        for (let x = 0; x < cellW; x++) {
          const o = ((y0 + y) * sheet.w + (x0 + x)) * 4;
          if (sheet.data[o] > 180 && sheet.data[o + 1] < 60 && sheet.data[o + 2] < 60) {
            sumX += x;
            count++;
          }
        }
      }
      assert.ok(count > 20, `expected red box pixels in cell (${col},${row}), found ${count}`);
      return sumX / count;
    };

    const startX = meanRedX(0, 0);
    const endX = meanRedX(2, 2);
    assert.ok(startX < 60, `expected box near left at t=0, got x=${startX.toFixed(1)}`);
    assert.ok(endX > 240, `expected box near right at end, got x=${endX.toFixed(1)}`);
  });

  test('renderVideo reports line numbers when scene throws', async () => {
    const code = [
      'function draw(ctx, t, info) {',
      '  const x = 1;',
      '  throw new Error("intentional boom");',
      '}',
    ].join('\n');

    await assert.rejects(
      () => renderVideo({ mode: 'canvas', code, width: 160, height: 120, fps: 5, duration: 0.4, format: 'gif' }),
      (err) => /intentional boom/i.test(err.message) && /line\s*3\b/i.test(err.message),
    );
  });

  test('renderImage blocks external network fetch inside sandbox', async () => {
    const res = await renderImage({
      html: `<div id="out">waiting</div>
        <script>
          fetch('https://example.com/data.json')
            .then(() => console.error('UNEXPECTED_SUCCESS'))
            .catch((e) => console.error('BLOCKED:' + e.message));
        </script>`,
      width: 120,
      height: 80,
    });
    assert.ok(
      res.consoleErrors.some((e) => e.includes('BLOCKED:')),
      `expected blocked fetch error in consoleErrors, got ${JSON.stringify(res.consoleErrors)}`,
    );
    assert.ok(!res.consoleErrors.some((e) => e.includes('UNEXPECTED_SUCCESS')));
  });

  test('renderVideo Math.random is deterministic across runs', async () => {
    const code = `
      function draw(ctx, t, info) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, info.width, info.height);
        for (let i = 0; i < 12; i++) {
          ctx.fillStyle = 'rgb(' + Math.floor(Math.random()*255) + ',' + Math.floor(Math.random()*255) + ',200)';
          ctx.fillRect(Math.random() * info.width, Math.random() * info.height, 20, 20);
        }
      }
    `;
    const a = await renderVideo({ mode: 'canvas', code, width: 160, height: 120, fps: 6, duration: 0.5, format: 'gif' });
    const b = await renderVideo({ mode: 'canvas', code, width: 160, height: 120, fps: 6, duration: 0.5, format: 'gif' });
    assert.equal(Buffer.compare(a.poster, b.poster), 0);
  });

  test('renderVideo canvas mode supports WebGL2 and rounds odd MP4 dimensions with warning', async () => {
    const code = `
      const CONTEXT = 'webgl2';
      function draw(gl, t, info) {
        gl.viewport(0, 0, info.width, info.height);
        gl.clearColor(0.0, 0.9, 0.2, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
    `;
    const phases = [];
    const res = await renderVideo({
      mode: 'canvas',
      code,
      width: 161,
      height: 121,
      fps: 5,
      duration: 0.4,
      format: 'mp4',
      onProgress: (p) => phases.push(p),
    });
    assert.equal(res.width, 162);
    assert.equal(res.height, 122);
    assert.ok(res.warnings.some((w) => /Rounded odd width/i.test(w)));
    assert.ok(res.warnings.some((w) => /Rounded odd height/i.test(w)));
    assert.ok(phases.some((p) => p.phase === 'init'));
    assert.ok(phases.some((p) => p.phase === 'encode' && p.frame === 2));
    assert.ok(phases.some((p) => p.phase === 'finalize'));

    const poster = decodePng(res.poster);
    const mid = (61 * 162 + 81) * 4;
    assert.ok(poster.data[mid] < 30);
    assert.ok(poster.data[mid + 1] > 200);
    assert.ok(poster.data[mid + 2] < 80);
  });

  test('renderImage loads local vendor libs (chart, katex) without network', async () => {
    const res = await renderImage({
      html: `<canvas id="ch" width="200" height="100"></canvas><div id="ok"></div>
        <script>
          if (typeof Chart === 'function') document.getElementById('ok').textContent = 'ready';
        </script>`,
      libs: ['chart', 'katex'],
      width: 220,
      height: 140,
    });
    assert.equal(res.consoleErrors.length, 0);
    assert.ok(res.bytes.length > 100);
  });

  test('renderVideo reports line numbers on syntax errors and supports AbortSignal', async () => {
    const badSyntax = 'const a = 1;\nconst b = (;\nfunction draw() {}';
    await assert.rejects(
      () => renderVideo({ mode: 'canvas', code: badSyntax, width: 160, height: 120, fps: 5, duration: 0.4, format: 'gif' }),
      (err) => /line\s*2\b/i.test(err.message),
    );

    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
      () => renderVideo({
        mode: 'canvas',
        code: 'function draw(ctx) {}',
        width: 160,
        height: 120,
        fps: 5,
        duration: 0.4,
        format: 'gif',
        signal: ac.signal,
      }),
      (err) => err.name === 'AbortError',
    );
  });
});
