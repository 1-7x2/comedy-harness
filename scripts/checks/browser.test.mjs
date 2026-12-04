// Checks for page screenshots in the browser version (lib/shot.js: Edge or Chrome headless with a throwaway profile)
// and the words that make the harness take one (public/toolrepair.js SHOT_WORDS). The page is served locally: no
// internet. Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { findBrowser, screenshotUrl } from '../../lib/shot.js';
import { SHOT_WORDS, TOOL_TRIGGERS } from '../../public/toolrepair.js';

test('asking to see a page: screenshot words in a few languages, not look-alikes', () => {
  for (const t of ['Open https://example.com, take a screenshot of it', 'what does the site look like?', 'ss halaman ini dong', 'tangkapan layar situs ini', 'haz una captura de pantalla', 'take a picture of the page'])
    assert.ok(SHOT_WORDS.test(t), t);
  for (const t of ['fix the screen layout', 'add a snapshot test', 'make the page look nicer'])
    assert.ok(!SHOT_WORDS.test(t), t);
  assert.ok(TOOL_TRIGGERS.some(([n, re]) => n === 'web_interact' && re === SHOT_WORDS), 'web_interact loads when a screenshot is asked for');
});

test('a page is photographed with the browser on this PC (headless, own profile)', { skip: !findBrowser() && 'no Edge or Chrome here' }, async () => {
  const server = http.createServer((req, res) => res.end('<!doctype html><title>shot test</title><body style="background:#ed2553"><h1>Comedy Harness</h1></body>'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const r = await screenshotUrl(`http://127.0.0.1:${server.address().port}/`, { width: 640, height: 400 });
    const png = Buffer.from(r.dataUrl.split(',')[1], 'base64');
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), 640); // width from the IHDR chunk
    assert.ok(r.bytes > 500);
  } finally { server.close(); }
});

test('a screenshot in a request counts as an image, not as its base64 text', async () => {
  const { estimateTokens, IMAGE_TOKENS } = await import('../../public/context.js');
  const b64 = 'iVBORw0KGgo'.padEnd(100000, 'A');
  const text = [{ role: 'user', content: 'what does it look like?' }];
  const base = estimateTokens(text);
  assert.equal(estimateTokens([{ ...text[0], images: [b64] }]) - base, IMAGE_TOKENS); // Ollama's images
  const oa = estimateTokens([{ role: 'user', content: [{ type: 'text', text: 'what does it look like?' }, { type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } }] }]);
  assert.ok(oa < base + IMAGE_TOKENS + 40, `image_url counted as ${oa}`);
  assert.equal(estimateTokens({ images: [{ name: 'a.png', text: 'OCR' }] }), Math.ceil(JSON.stringify({ images: [{ name: 'a.png', text: 'OCR' }] }).length / 3)); // other "images" keys untouched
});

test('only web pages are photographed', async () => {
  await assert.rejects(screenshotUrl('file:///C:/Windows/win.ini'), /Only http/);
});
