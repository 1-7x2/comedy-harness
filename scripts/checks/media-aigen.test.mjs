// Optional AI image and video generation (lib/media/aigen.js, lib/media/index.js, public/extra-tools.js, server.js):
// default-off byte-for-byte schemas, dynamic `prompt` schema when configured+online+keyed, ratio mapping,
// every provider adapter against local 127.0.0.1 mock servers, offline->studio behavior, helpful errors & key
// redaction, Stop aborting a polling video job, and end-to-end server settings/tool route integration.
//   node --test scripts/checks/media-aigen.test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  EXTRA_TOOL_DEFS,
  DEFAULT_MEDIA_GEN,
  MEDIA_GEN_DEFAULTS,
  MEDIA_GEN_KEY_ID,
  normalizeMediaGen,
  resolveMediaGenModel,
  hasMediaGenKey,
  mediaGenCaps,
  applyMediaGenDef,
} from '../../public/extra-tools.js';
import { compactTool } from '../../public/schema.js';
import { RATIOS, chatShape } from '../../public/mediaratio.js';
import { encodePng, pngSize } from '../../lib/media/png.js';
import { mediaTools } from '../../lib/media/index.js';
import { mediaBrowser, closeRenderHost } from '../../lib/media/renderhost.js';
import {
  mapOpenAiImageSize,
  mapGeminiAspectRatio,
  mapOpenRouterAspectRatio,
  mapVeoAspectRatio,
  mapOpenAiVideoSize,
  mapVideoDuration,
  detectImageMeta,
  isAbortError,
} from '../../lib/media/aigen.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function samplePng(width = 16, height = 12) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = 230;
    data[i * 4 + 1] = 60;
    data[i * 4 + 2] = 90;
    data[i * 4 + 3] = 255;
  }
  return encodePng({ width, height, data });
}

function sampleMp4() {
  // Minimal ftyp box bytes (enough to verify exact binary persistence without external codecs).
  return Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
    0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x31,
  ]);
}

function startMockServer(handler) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
    const entry = { method: req.method, url: req.url, headers: req.headers, body };
    requests.push(entry);
    await handler(entry, res, requests.length);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise((r) => {
          server.closeAllConnections?.();
          server.close(r);
        }),
      });
    });
  });
}

const baseImageDef = EXTRA_TOOL_DEFS.find((d) => d.name === 'create_image');
const baseVideoDef = EXTRA_TOOL_DEFS.find((d) => d.name === 'create_video');

describe('settings defaults, normalization & schemas', () => {
  test('default-off settings and schema are byte-for-byte unchanged', () => {
    assert.deepEqual(DEFAULT_MEDIA_GEN, {
      image: { provider: 'off', model: '' },
      video: { provider: 'off', model: '' },
    });
    assert.deepEqual(normalizeMediaGen(undefined), DEFAULT_MEDIA_GEN);
    assert.deepEqual(normalizeMediaGen({ image: { provider: 'bogus', model: ' x ' }, video: { provider: 'google', model: '' } }), {
      image: { provider: 'off', model: 'x' },
      video: { provider: 'gemini', model: '' },
    });
    assert.equal(MEDIA_GEN_KEY_ID.gemini, 'google');
    assert.equal(resolveMediaGenModel('image', 'openai', ''), MEDIA_GEN_DEFAULTS.image.openai);
    assert.equal(resolveMediaGenModel('image', 'openai', 'dall-e-3'), 'dall-e-3');

    const baseImgJson = JSON.stringify(baseImageDef);
    const baseVidJson = JSON.stringify(baseVideoDef);
    const baseImgTiny = JSON.stringify(compactTool(baseImageDef, 'tiny'));

    // Default off -> exact same object reference & bytes
    const offCaps = mediaGenCaps({ mediaGen: DEFAULT_MEDIA_GEN, apiKeys: { openai: 'sk-test' } });
    assert.deepEqual(offCaps, { image: false, video: false });
    assert.strictEqual(applyMediaGenDef('create_image', baseImageDef, offCaps), baseImageDef);
    assert.strictEqual(applyMediaGenDef('create_video', baseVideoDef, offCaps), baseVideoDef);
    assert.equal(JSON.stringify(applyMediaGenDef('create_image', baseImageDef, offCaps)), baseImgJson);
    assert.equal(JSON.stringify(applyMediaGenDef('create_video', baseVideoDef, offCaps)), baseVidJson);
    assert.equal(JSON.stringify(compactTool(applyMediaGenDef('create_image', baseImageDef, offCaps), 'tiny')), baseImgTiny);
    assert.equal('prompt' in baseImageDef.parameters.properties, false);
    assert.equal('prompt' in baseVideoDef.parameters.properties, false);
  });

  test('configured + online + key adds optional prompt; missing key or offline removes it', () => {
    const cfg = {
      mediaGen: { image: { provider: 'gemini', model: '' }, video: { provider: 'gemini', model: '' } },
    };
    // No key -> off
    assert.deepEqual(mediaGenCaps(cfg, { online: true }), { image: false, video: false });
    // Page key hint (`keys.google`) -> active when online, off when offline
    const pageSettings = { ...cfg, keys: { google: '…9999' } };
    assert.equal(hasMediaGenKey(pageSettings, 'gemini'), true);
    const onCaps = mediaGenCaps(pageSettings, { online: true });
    assert.deepEqual(onCaps, { image: true, video: true });
    assert.deepEqual(mediaGenCaps(pageSettings, { online: false }), { image: false, video: false });

    // OAuth sign-in also satisfies key check
    assert.equal(hasMediaGenKey({ oauthStatus: { openai: { signedIn: true } } }, 'openai'), true);
    assert.equal(hasMediaGenKey({ oauthTokens: { openrouter: { access_token: 'tok' } } }, 'openrouter'), true);

    const augImg = applyMediaGenDef('create_image', baseImageDef, onCaps);
    const augVid = applyMediaGenDef('create_video', baseVideoDef, onCaps);
    assert.notStrictEqual(augImg, baseImageDef);
    assert.notStrictEqual(augVid, baseVideoDef);
    assert.equal(augImg.parameters.properties.prompt.type, 'string');
    assert.equal(augVid.parameters.properties.prompt.type, 'string');
    assert.ok(augVid.parameters.properties.duration, 'create_video retains optional duration');
    assert.match(augImg.description, /prompt.*configured AI image generator.*svg and html still work offline/i);
    assert.match(augVid.description, /prompt.*configured AI video generator.*code and html still work offline/i);

    // Original EXTRA_TOOL_DEFS remain untouched
    assert.equal('prompt' in baseImageDef.parameters.properties, false);
    assert.equal('prompt' in baseVideoDef.parameters.properties, false);

    // Offline restores exact base reference
    assert.strictEqual(applyMediaGenDef('create_image', baseImageDef, mediaGenCaps(pageSettings, { online: false })), baseImageDef);
    assert.strictEqual(applyMediaGenDef('create_video', baseVideoDef, mediaGenCaps(pageSettings, { online: false })), baseVideoDef);
  });
});

describe('ratio and size mapping', () => {
  test('maps every public/mediaratio.js ratio cleanly for each provider', () => {
    assert.equal(mapOpenAiImageSize({ ratio: '1:1' }, 'gpt-image-1'), '1024x1024');
    assert.equal(mapOpenAiImageSize({ ratio: '16:9' }, 'gpt-image-1'), '1536x1024');
    assert.equal(mapOpenAiImageSize({ ratio: '9:16' }, 'gpt-image-1'), '1024x1536');
    assert.equal(mapOpenAiImageSize({ ratio: '4:3' }, 'gpt-image-1'), '1536x1024');
    assert.equal(mapOpenAiImageSize({ ratio: '3:4' }, 'gpt-image-1'), '1024x1536');
    assert.equal(mapOpenAiImageSize({ ratio: '4:5' }, 'gpt-image-1'), '1024x1536');
    assert.equal(mapOpenAiImageSize({ ratio: '21:9' }, 'gpt-image-1'), '1536x1024');
    assert.equal(mapOpenAiImageSize({ ratio: '16:9' }, 'dall-e-3'), '1792x1024');
    assert.equal(mapOpenAiImageSize({ ratio: '9:16' }, 'dall-e-3'), '1024x1792');
    assert.equal(mapOpenAiImageSize({ width: 512, height: 512 }, 'dall-e-2'), '512x512');

    // Gemini & OpenRouter support all 9 named RATIOS verbatim
    for (const r of RATIOS) {
      assert.equal(mapGeminiAspectRatio({ ratio: r.id }), r.id);
      assert.equal(mapOpenRouterAspectRatio({ ratio: r.id }), r.id);
    }

    // Veo & OpenAI Video
    assert.equal(mapVeoAspectRatio({ ratio: '16:9' }), '16:9');
    assert.equal(mapVeoAspectRatio({ ratio: '9:16' }), '9:16');
    assert.equal(mapVeoAspectRatio({ ratio: '4:5' }), '9:16');
    assert.equal(mapVeoAspectRatio({}), '16:9');

    assert.equal(mapOpenAiVideoSize({ ratio: '16:9' }, 'sora-2'), '1280x720');
    assert.equal(mapOpenAiVideoSize({ ratio: '9:16' }, 'sora-2'), '720x1280');
    assert.equal(mapOpenAiVideoSize({ ratio: '16:9', width: 1920, height: 1080 }, 'sora-2-pro'), '1792x1024');

    assert.equal(mapVideoDuration('openai', 'sora-2', 5), '4');
    assert.equal(mapVideoDuration('openai', 'sora-2', 7), '8');
    assert.equal(mapVideoDuration('openai', 'sora-2', 11), '12');
    assert.equal(mapVideoDuration('gemini', 'veo-3.0-generate-001', 5), 4);
    assert.equal(mapVideoDuration('gemini', 'veo-3.0-generate-001', 6), 6);
    assert.equal(mapVideoDuration('gemini', 'veo-2.0-generate-001', 3), 5);
    assert.equal(mapVideoDuration('gemini', 'veo-3.0-generate-001', undefined), undefined);

    // chatShape passes user-chosen ratio into prompt calls without SVG viewBox error
    const shaped = chatShape('create_image', { prompt: 'a red fox in snow' }, { ratio: '9:16' });
    assert.equal(shaped.error, undefined);
    assert.equal(shaped.args.ratio, '9:16');
    assert.equal(mapOpenAiImageSize(shaped.args, 'gpt-image-1'), '1024x1536');
  });

  test('detectImageMeta reads PNG, JPEG and WebP headers cleanly', () => {
    const png = samplePng(32, 18);
    assert.deepEqual(detectImageMeta(png), { mime: 'image/png', ext: 'png', width: 32, height: 18 });

    // Minimal JPEG with SOF0 marker (height=24, width=40)
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x18, 0x00, 0x28, 0x03, 0x01, 0x11, 0x00, 0xff, 0xd9]);
    assert.deepEqual(detectImageMeta(jpeg), { mime: 'image/jpeg', ext: 'jpg', width: 40, height: 24 });

    // Minimal VP8X WebP header (width=300, height=200 -> stored minus 1 as 24-bit LE)
    const webp = Buffer.alloc(30);
    webp.write('RIFF', 0, 'latin1');
    webp.write('WEBP', 8, 'latin1');
    webp.write('VP8X', 12, 'latin1');
    const wm1 = 300 - 1;
    const hm1 = 200 - 1;
    webp[24] = wm1 & 0xff; webp[25] = (wm1 >> 8) & 0xff; webp[26] = (wm1 >> 16) & 0xff;
    webp[27] = hm1 & 0xff; webp[28] = (hm1 >> 8) & 0xff; webp[29] = (hm1 >> 16) & 0xff;
    assert.deepEqual(detectImageMeta(webp), { mime: 'image/webp', ext: 'webp', width: 300, height: 200 });
  });
});

describe('provider adapters against local mock HTTP servers', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-aigen-'));
  after(() => fs.rmSync(ws, { recursive: true, force: true }));

  function makeTools({ settings, baseByKeyId, online = true, videoOpts = { pollInitialMs: 15, pollMaxMs: 30, timeoutMs: 3000 } }) {
    const hooks = { before: [], after: [], registered: [] };
    const t = mediaTools({
      resolveIn: (dir, p) => path.resolve(dir, p),
      before: async (ctx, f) => hooks.before.push(f),
      after: async (ctx, f, created) => hooks.after.push([f, created]),
      register: (f) => hooks.registered.push(f),
      mediaGen: {
        getSettings: () => settings,
        isOnline: (_ws, ctx) => (typeof online === 'function' ? online(ctx) : online && ctx?.online !== false),
        resolveTarget: (provider) => {
          const keyId = MEDIA_GEN_KEY_ID[provider];
          const key = settings.apiKeys?.[keyId] || '';
          if (!key) return { error: `No ${provider} API key configured.` };
          return { provider, keyId, key, base: baseByKeyId[keyId] };
        },
        videoOpts,
      },
    });
    return { tools: t, hooks };
  }

  test('OpenAI image adapter (b64_json) sends expected request and saves PNG + card', async () => {
    const png = samplePng(24, 16);
    const mock = await startMockServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
    });
    try {
      const settings = {
        apiKeys: { openai: 'sk-openai-mock-key-1234' },
        mediaGen: { image: { provider: 'openai', model: '' }, video: { provider: 'off', model: '' } },
      };
      const { tools, hooks } = makeTools({ settings, baseByKeyId: { openai: `${mock.url}/v1` } });
      const res = await tools.create_image({ prompt: 'a tiny red lighthouse', ratio: '16:9', name: 'lighthouse' }, ws, {});
      assert.equal(mock.requests.length, 1);
      const [r] = mock.requests;
      assert.equal(r.method, 'POST');
      assert.equal(r.url, '/v1/images/generations');
      assert.equal(r.headers.authorization, 'Bearer sk-openai-mock-key-1234');
      assert.deepEqual(r.body, {
        model: MEDIA_GEN_DEFAULTS.image.openai,
        prompt: 'a tiny red lighthouse',
        size: '1536x1024',
        n: 1,
      });

      const file = path.join(ws, 'media', 'images', 'lighthouse.png');
      assert.equal(res.meta.media[0].path, file);
      assert.equal(res.meta.media[0].kind, 'image');
      assert.equal(res.meta.media[0].width, 24);
      assert.equal(res.meta.media[0].height, 16);
      assert.deepEqual(pngSize(fs.readFileSync(file)), { width: 24, height: 16 });
      assert.match(res.meta.image, /^data:image\/png;base64,/);
      assert.equal(hooks.registered.at(-1), file);
      assert.deepEqual(hooks.after.at(-1), [file, true]);
    } finally {
      await mock.close();
    }
  });

  test('OpenAI image adapter downloads url response without forwarding API key', async () => {
    const png = samplePng(20, 20);
    let urlBase = '';
    const mock = await startMockServer((req, res) => {
      if (req.url === '/v1/images/generations') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ data: [{ url: `${urlBase}/cdn/pic.png` }] }));
        return;
      }
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(png);
    });
    urlBase = mock.url;
    try {
      const settings = {
        apiKeys: { openai: 'sk-openai-secret-5678' },
        mediaGen: { image: { provider: 'openai', model: 'dall-e-3' }, video: { provider: 'off', model: '' } },
      };
      const { tools } = makeTools({ settings, baseByKeyId: { openai: `${mock.url}/v1` } });
      const res = await tools.create_image({ prompt: 'a ceramic mug', path: 'assets/mug.png' }, ws, {});
      assert.equal(mock.requests.length, 2);
      assert.equal(mock.requests[0].body.model, 'dall-e-3');
      assert.equal(mock.requests[0].body.size, '1024x1024');
      assert.equal(mock.requests[1].url, '/cdn/pic.png');
      assert.equal(mock.requests[1].headers.authorization, undefined, 'external download must not carry Bearer key');
      assert.equal(res.meta.media[0].path, path.join(ws, 'assets', 'mug.png'));
      assert.deepEqual(pngSize(fs.readFileSync(path.join(ws, 'assets', 'mug.png'))), { width: 20, height: 20 });
    } finally {
      await mock.close();
    }
  });

  test('Gemini image adapter sends generateContent with IMAGE modality + aspectRatio and saves inlineData', async () => {
    const png = samplePng(18, 32);
    const mock = await startMockServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        candidates: [{
          finishReason: 'STOP',
          content: {
            parts: [{ inlineData: { mimeType: 'image/png', data: png.toString('base64') } }],
          },
        }],
      }));
    });
    try {
      const settings = {
        apiKeys: { google: 'AIza-mock-gemini-key' },
        mediaGen: { image: { provider: 'gemini', model: '' }, video: { provider: 'off', model: '' } },
      };
      const { tools } = makeTools({ settings, baseByKeyId: { google: `${mock.url}/v1beta` } });
      const res = await tools.create_image({ prompt: 'a tall pine tree', ratio: '9:16', name: 'pine' }, ws, {});
      assert.equal(mock.requests.length, 1);
      const [r] = mock.requests;
      assert.equal(r.method, 'POST');
      assert.equal(r.url, `/v1beta/models/${MEDIA_GEN_DEFAULTS.image.gemini}:generateContent`);
      assert.equal(r.headers['x-goog-api-key'], 'AIza-mock-gemini-key');
      assert.deepEqual(r.body, {
        contents: [{ role: 'user', parts: [{ text: 'a tall pine tree' }] }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio: '9:16' },
        },
      });
      const file = path.join(ws, 'media', 'images', 'pine.png');
      assert.equal(res.meta.media[0].path, file);
      assert.deepEqual(pngSize(fs.readFileSync(file)), { width: 18, height: 32 });
    } finally {
      await mock.close();
    }
  });

  test('OpenRouter image adapter sends chat completions with modalities [image, text] and saves data URL', async () => {
    const png = samplePng(16, 20);
    const mock = await startMockServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{
          finish_reason: 'stop',
          message: {
            role: 'assistant',
            content: 'Here is your image.',
            images: [{ type: 'image_url', image_url: { url: `data:image/png;base64,${png.toString('base64')}` } }],
          },
        }],
      }));
    });
    try {
      const settings = {
        apiKeys: { openrouter: 'sk-or-mock-key-9999' },
        mediaGen: { image: { provider: 'openrouter', model: '' }, video: { provider: 'off', model: '' } },
      };
      const { tools } = makeTools({ settings, baseByKeyId: { openrouter: `${mock.url}/api/v1` } });
      const res = await tools.create_image({ prompt: 'neon coffee cup', ratio: '4:5', name: 'coffee' }, ws, {});
      assert.equal(mock.requests.length, 1);
      const [r] = mock.requests;
      assert.equal(r.method, 'POST');
      assert.equal(r.url, '/api/v1/chat/completions');
      assert.equal(r.headers.authorization, 'Bearer sk-or-mock-key-9999');
      assert.equal(r.headers['x-title'], 'Comedy Harness');
      assert.deepEqual(r.body, {
        model: MEDIA_GEN_DEFAULTS.image.openrouter,
        messages: [{ role: 'user', content: 'neon coffee cup' }],
        modalities: ['image', 'text'],
        image_config: { aspect_ratio: '4:5' },
      });
      const file = path.join(ws, 'media', 'images', 'coffee.png');
      assert.equal(res.meta.media[0].path, file);
      assert.deepEqual(pngSize(fs.readFileSync(file)), { width: 16, height: 20 });
    } finally {
      await mock.close();
    }
  });

  test('Gemini video (Veo) adapter starts predictLongRunning, polls with backoff, reports progress, downloads with key', async () => {
    const mp4 = sampleMp4();
    let polls = 0;
    let base = '';
    const mock = await startMockServer((req, res) => {
      if (req.method === 'POST' && req.url.endsWith(':predictLongRunning')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ name: 'models/veo-3.0-generate-001/operations/op-42' }));
        return;
      }
      if (req.method === 'GET' && req.url === '/v1beta/models/veo-3.0-generate-001/operations/op-42') {
        polls++;
        res.writeHead(200, { 'content-type': 'application/json' });
        if (polls < 2) {
          res.end(JSON.stringify({ name: 'models/veo-3.0-generate-001/operations/op-42', done: false }));
        } else {
          res.end(JSON.stringify({
            name: 'models/veo-3.0-generate-001/operations/op-42',
            done: true,
            response: {
              generateVideoResponse: {
                generatedSamples: [{ video: { uri: `${base}/v1beta/files/vid42:download?alt=media` } }],
              },
            },
          }));
        }
        return;
      }
      if (req.method === 'GET' && req.url.startsWith('/v1beta/files/vid42:download')) {
        res.writeHead(200, { 'content-type': 'video/mp4' });
        res.end(mp4);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    base = mock.url;
    try {
      const settings = {
        apiKeys: { google: 'AIza-veo-mock-key' },
        mediaGen: { image: { provider: 'off', model: '' }, video: { provider: 'gemini', model: '' } },
      };
      const { tools } = makeTools({ settings, baseByKeyId: { google: `${mock.url}/v1beta` } });
      const chunks = [];
      const res = await tools.create_video(
        { prompt: 'ocean waves at sunset', ratio: '9:16', duration: 6, name: 'waves' },
        ws,
        { onChunk: (c) => chunks.push(c) },
      );

      assert.equal(mock.requests.length, 4); // start + 2 polls + download
      assert.equal(mock.requests[0].url, `/v1beta/models/${MEDIA_GEN_DEFAULTS.video.gemini}:predictLongRunning`);
      assert.equal(mock.requests[0].headers['x-goog-api-key'], 'AIza-veo-mock-key');
      assert.deepEqual(mock.requests[0].body, {
        instances: [{ prompt: 'ocean waves at sunset' }],
        parameters: { aspectRatio: '9:16', durationSeconds: 6 },
      });
      assert.equal(mock.requests[3].headers['x-goog-api-key'], 'AIza-veo-mock-key');

      const file = path.join(ws, 'media', 'videos', 'waves.mp4');
      assert.equal(res.meta.media[0].path, file);
      assert.equal(res.meta.media[0].kind, 'video');
      assert.equal(res.meta.media[0].width, 720);
      assert.equal(res.meta.media[0].height, 1280);
      assert.equal(res.meta.media[0].duration, 6);
      assert.deepEqual(fs.readFileSync(file), mp4);
      assert.ok(chunks.some((c) => /Generating video with Gemini/i.test(c)));
      assert.ok(chunks.some((c) => /Waiting for Gemini video/i.test(c)));
      assert.ok(chunks.some((c) => /Downloading generated video/i.test(c)));
    } finally {
      await mock.close();
    }
  });

  test('OpenAI video (Sora) adapter posts /v1/videos, polls /v1/videos/:id, downloads /content', async () => {
    const mp4 = sampleMp4();
    let polls = 0;
    const mock = await startMockServer((req, res) => {
      if (req.method === 'POST' && req.url === '/v1/videos') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 'video_abc', status: 'queued', progress: 0 }));
        return;
      }
      if (req.method === 'GET' && req.url === '/v1/videos/video_abc') {
        polls++;
        res.writeHead(200, { 'content-type': 'application/json' });
        if (polls < 2) {
          res.end(JSON.stringify({ id: 'video_abc', status: 'in_progress', progress: 50 }));
        } else {
          res.end(JSON.stringify({ id: 'video_abc', status: 'completed', progress: 100, seconds: '8' }));
        }
        return;
      }
      if (req.method === 'GET' && req.url === '/v1/videos/video_abc/content') {
        res.writeHead(200, { 'content-type': 'video/mp4' });
        res.end(mp4);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    try {
      const settings = {
        apiKeys: { openai: 'sk-sora-mock-key' },
        mediaGen: { image: { provider: 'off', model: '' }, video: { provider: 'openai', model: '' } },
      };
      const { tools } = makeTools({ settings, baseByKeyId: { openai: `${mock.url}/v1` } });
      const chunks = [];
      const res = await tools.create_video(
        { prompt: 'paper boat gliding across a puddle', ratio: '16:9', duration: 8, name: 'boat' },
        ws,
        { onChunk: (c) => chunks.push(c) },
      );

      assert.equal(mock.requests.length, 4);
      assert.equal(mock.requests[0].headers.authorization, 'Bearer sk-sora-mock-key');
      assert.deepEqual(mock.requests[0].body, {
        model: MEDIA_GEN_DEFAULTS.video.openai,
        prompt: 'paper boat gliding across a puddle',
        size: '1280x720',
        seconds: '8',
      });
      assert.equal(mock.requests[3].url, '/v1/videos/video_abc/content');
      assert.equal(mock.requests[3].headers.authorization, 'Bearer sk-sora-mock-key');

      const file = path.join(ws, 'media', 'videos', 'boat.mp4');
      assert.equal(res.meta.media[0].path, file);
      assert.equal(res.meta.media[0].width, 1280);
      assert.equal(res.meta.media[0].height, 720);
      assert.equal(res.meta.media[0].duration, 8);
      assert.deepEqual(fs.readFileSync(file), mp4);
      assert.ok(chunks.some((c) => /50%/.test(c)));
    } finally {
      await mock.close();
    }
  });

  test('offline blocks AI generation with zero requests and points back to studio', async () => {
    const mock = await startMockServer((_req, res) => {
      res.writeHead(500);
      res.end('should never be reached offline');
    });
    try {
      const settings = {
        apiKeys: { openai: 'sk-offline-test', google: 'AIza-offline-test' },
        mediaGen: { image: { provider: 'openai', model: '' }, video: { provider: 'gemini', model: '' } },
      };
      const { tools } = makeTools({ settings, baseByKeyId: { openai: `${mock.url}/v1`, google: `${mock.url}/v1beta` }, online: false });
      await assert.rejects(
        tools.create_image({ prompt: 'a cat' }, ws, {}),
        /Offline.*Retry create_image using svg or html/i,
      );
      await assert.rejects(
        tools.create_video({ prompt: 'a running cat' }, ws, {}),
        /Offline.*Retry create_video using code .* or html/i,
      );
      assert.equal(mock.requests.length, 0, 'no network requests made while offline');
    } finally {
      await mock.close();
    }
  });

  const browser = mediaBrowser();
  test('svg studio path stays offline and untouched even when AI provider is configured', { skip: !browser.ok ? browser.reason : false }, async () => {
    const mock = await startMockServer((_req, res) => {
      res.writeHead(500);
      res.end('studio svg must not hit AI provider');
    });
    try {
      const settings = {
        apiKeys: { openai: 'sk-studio-check' },
        mediaGen: { image: { provider: 'openai', model: '' }, video: { provider: 'off', model: '' } },
      };
      const { tools } = makeTools({ settings, baseByKeyId: { openai: `${mock.url}/v1` }, online: false });
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2244aa"/></svg>';
      const res = await tools.create_image({ svg, width: 64, name: 'studio-offline' }, ws, {});
      assert.equal(mock.requests.length, 0, 'SVG path never calls AI provider');
      assert.ok(fs.existsSync(res.meta.media[0].path));
      assert.deepEqual(pngSize(fs.readFileSync(res.meta.media[0].path)), { width: 64, height: 64 });
    } finally {
      await closeRenderHost();
      await mock.close();
    }
  });

  test('failures (no key, 4xx/5xx, safety block, timeout) return helpful studio retry errors without leaking keys', async () => {
    let mode = 'http500';
    const secret = 'sk-super-secret-leak-check-9999';
    const mock = await startMockServer(async (req, res) => {
      if (mode === 'http500') {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: `Upstream error for key ${secret}` } }));
        return;
      }
      if (mode === 'safety') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }));
        return;
      }
      if (mode === 'veo-safety') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          name: 'models/veo-3.0-generate-001/operations/op-blocked',
          done: true,
          response: { generateVideoResponse: { raiMediaFilteredCount: 1, raiMediaFilteredReasons: ['Blocked by safety'] } },
        }));
        return;
      }
      if (mode === 'timeout') {
        await new Promise((r) => setTimeout(r, 400));
        if (!res.writableEnded) { res.writeHead(200); res.end('{}'); }
      }
    });
    try {
      // 1. Missing key
      const noKey = makeTools({
        settings: { apiKeys: {}, mediaGen: { image: { provider: 'openai', model: '' }, video: { provider: 'off', model: '' } } },
        baseByKeyId: { openai: `${mock.url}/v1` },
      });
      await assert.rejects(
        noKey.tools.create_image({ prompt: 'clouds' }, ws, {}),
        /No openai API key.*Retry create_image using svg or html/i,
      );

      // 2. HTTP 500 + key redaction
      const openaiTools = makeTools({
        settings: { apiKeys: { openai: secret }, mediaGen: { image: { provider: 'openai', model: '' }, video: { provider: 'off', model: '' } } },
        baseByKeyId: { openai: `${mock.url}/v1` },
      });
      await assert.rejects(openaiTools.tools.create_image({ prompt: 'clouds' }, ws, {}), (err) => {
        assert.match(err.message, /HTTP 500.*Retry create_image with svg or html/i);
        assert.equal(err.message.includes(secret), false, 'API key must never appear in tool error');
        assert.match(err.message, /\[redacted\]/);
        return true;
      });

      // 3. Gemini safety block
      mode = 'safety';
      const geminiTools = makeTools({
        settings: { apiKeys: { google: 'AIza-safe-test' }, mediaGen: { image: { provider: 'gemini', model: '' }, video: { provider: 'gemini', model: '' } } },
        baseByKeyId: { google: `${mock.url}/v1beta` },
      });
      await assert.rejects(
        geminiTools.tools.create_image({ prompt: 'blocked prompt' }, ws, {}),
        /Safety\/policy block.*SAFETY.*Retry create_image with svg or html/i,
      );

      // 4. Gemini Veo RAI safety filter
      mode = 'veo-safety';
      await assert.rejects(
        geminiTools.tools.create_video({ prompt: 'blocked clip' }, ws, {}),
        /safety filter.*Retry create_video with code .* or html/i,
      );

      // 5. Timeout
      mode = 'timeout';
      const fastTimeoutTools = mediaTools({
        resolveIn: (dir, p) => path.resolve(dir, p),
        mediaGen: {
          getSettings: () => ({ apiKeys: { openai: 'sk-t' }, mediaGen: { image: { provider: 'openai', model: '' }, video: { provider: 'off', model: '' } } }),
          resolveTarget: () => ({ provider: 'openai', keyId: 'openai', key: 'sk-t', base: `${mock.url}/v1` }),
          isOnline: () => true,
          imageOpts: { timeoutMs: 80 },
        },
      });
      await assert.rejects(
        fastTimeoutTools.create_image({ prompt: 'slow prompt' }, ws, {}),
        /timed out.*Retry create_image with svg or html/i,
      );
    } finally {
      await mock.close();
    }
  });

  test('Stop (AbortSignal) immediately aborts a polling video job', async () => {
    let pollCount = 0;
    const mock = await startMockServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      if (req.method === 'POST') {
        res.end(JSON.stringify({ name: 'models/veo-3.0-generate-001/operations/op-slow' }));
        return;
      }
      pollCount++;
      res.end(JSON.stringify({ name: 'models/veo-3.0-generate-001/operations/op-slow', done: false }));
    });
    try {
      const settings = {
        apiKeys: { google: 'AIza-abort-test' },
        mediaGen: { image: { provider: 'off', model: '' }, video: { provider: 'gemini', model: '' } },
      };
      // Long poll interval (5s) proves abort wakes sleep immediately instead of waiting out the timer.
      const { tools } = makeTools({
        settings,
        baseByKeyId: { google: `${mock.url}/v1beta` },
        videoOpts: { pollInitialMs: 5000, pollMaxMs: 10000, timeoutMs: 30000 },
      });
      const ac = new AbortController();
      const t0 = Date.now();
      setTimeout(() => ac.abort(), 60);
      await assert.rejects(
        tools.create_video({ prompt: 'endless clouds' }, ws, { signal: ac.signal }),
        (err) => isAbortError(err, ac.signal),
      );
      const elapsed = Date.now() - t0;
      assert.ok(elapsed < 1000, `expected immediate abort, took ${elapsed}ms`);
      assert.equal(pollCount, 0, 'aborted before polling timer elapsed');
    } finally {
      await mock.close();
    }
  });
});

describe('server.js settings & /api/tools/create_image integration', () => {
  test('settings keys persist without leaking API keys, and /api/tools/create_image routes via server proxy', async () => {
    const png = samplePng(16, 16);
    const mock = await startMockServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
    });
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-srv-data-'));
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-srv-ws-'));
    const port = await new Promise((resolve) => {
      const s = http.createServer();
      s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    });
    const env = {
      ...process.env,
      COMEDY_DATA: dataDir,
      COMEDY_PORT: String(port),
      COMEDY_LSP_AUTO: '0',
      COMEDY_CODETOOLS_AUTO: '0',
      COMEDY_PLAIN_KEYS: '1',
      COMEDY_NO_OLLAMA_START: '1',
    };
    delete env.NO_COLOR;
    const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let errText = '';
    child.stderr.on('data', (d) => { errText += d.toString('utf8'); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    let ready = false;
    for (const end = Date.now() + 15000; Date.now() < end;) {
      try { if ((await fetch(`${base}/api/info`, { headers: H })).ok) { ready = true; break; } } catch { /* starting */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    if (!ready) { child.kill(); throw new Error(`server did not start: ${errText.slice(-600)}`); }

    try {
      // 1. Default settings and /api/settings/defaults have mediaGen off
      const st0 = await (await fetch(`${base}/api/settings`, { headers: H })).json();
      assert.deepEqual(st0.mediaGen, DEFAULT_MEDIA_GEN);
      const defs0 = await (await fetch(`${base}/api/settings/defaults`, { headers: H })).json();
      assert.deepEqual(defs0.mediaGen, DEFAULT_MEDIA_GEN);

      // 2. PUT /api/settings saves mediaGen + existing provider key + mock URL; GET never exposes key
      const rawKey = 'sk-server-test-key-4321';
      await fetch(`${base}/api/settings`, {
        method: 'PUT',
        headers: H,
        body: JSON.stringify({
          apiKeys: { openai: rawKey },
          providerUrls: { openai: `${mock.url}/v1` },
          mediaGen: { image: { provider: 'openai', model: '' } },
        }),
      });
      const st1 = await (await fetch(`${base}/api/settings`, { headers: H })).json();
      assert.deepEqual(st1.mediaGen, { image: { provider: 'openai', model: '' }, video: { provider: 'off', model: '' } });
      assert.equal(st1.keys.openai, '…4321');
      assert.equal(JSON.stringify(st1).includes(rawKey), false, 'raw API key never leaves the server');

      // 3. POST /api/tools/create_image with prompt runs server-side and returns standard card
      const toolRes = await (await fetch(`${base}/api/tools/create_image`, {
        method: 'POST',
        headers: H,
        body: JSON.stringify({
          args: { prompt: 'golden compass', ratio: '1:1', name: 'compass' },
          workspace: ws,
          preset: 'workspace',
          mode: 'agent',
          online: true,
        }),
      })).json();
      assert.equal(toolRes.ok, true, toolRes.output);
      assert.equal(mock.requests.length, 1);
      assert.equal(mock.requests[0].headers.authorization, `Bearer ${rawKey}`);
      const savedPath = path.join(ws, 'media', 'images', 'compass.png');
      assert.equal(toolRes.meta.media[0].path, savedPath);
      assert.ok(fs.existsSync(savedPath));

      // 4. Registered media file is served by /api/media/file
      const fileRes = await fetch(`${base}/api/media/file`, {
        method: 'POST',
        headers: H,
        body: JSON.stringify({ path: savedPath }),
      });
      assert.equal(fileRes.status, 200);
      assert.deepEqual(Buffer.from(await fileRes.arrayBuffer()), png);

      // 5. online: false refuses AI generation with zero additional mock requests
      const offRes = await (await fetch(`${base}/api/tools/create_image`, {
        method: 'POST',
        headers: H,
        body: JSON.stringify({
          args: { prompt: 'silver compass' },
          workspace: ws,
          preset: 'workspace',
          mode: 'agent',
          online: false,
        }),
      })).json();
      assert.equal(offRes.ok, false);
      assert.match(offRes.output, /Offline.*svg or html/i);
      assert.equal(mock.requests.length, 1);
    } finally {
      child.kill();
      await new Promise((r) => child.once('exit', r));
      await mock.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
      fs.rmSync(ws, { recursive: true, force: true });
    }
  });
});
