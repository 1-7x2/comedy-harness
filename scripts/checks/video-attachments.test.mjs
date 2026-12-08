// Video attachment checks: capability checks, Gemini native inline_data, OpenRouter/DashScope video_url,
// 20 MB inline cap, vision-model frames fallback, non-vision text fallback, Ollama frame extraction,
// token estimation, router signals, audio/PDF/image regressions, and CLI E2E against a local mock server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  AUDIO_EXT,
  audioFormat,
  audioMime,
  VIDEO_EXT,
  VIDEO_INLINE_MAX_BYTES,
  videoMime,
  videoFrameTimestamps,
  fitFrameSize,
  videoByteSize,
  supportsVision,
  supportsNativePdf,
  supportsNativeAudio,
  supportsNativeVideo,
  hasNativePdfParts,
  hasNativeAudioParts,
  hasNativeVideoParts,
  resolveWire,
  buildAttachmentParts,
  toAnthropic,
  toResponses,
  toOpenAI,
  toGemini,
} from '../../public/wire.js';
import { estimateTokens, VIDEO_TOKENS } from '../../public/context.js';
import { classifyTurn, routeTurn } from '../../lib/router.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const SAMPLE_VIDEO_B64 = Buffer.from('00000018667479706d703432', 'hex').toString('base64');
const SAMPLE_FRAME_B64 = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////';

function makeFrames(duration = 12.4) {
  return videoFrameTimestamps(duration, 8).map((t, i) => ({
    t: Math.round(t * 10) / 10,
    data: `${SAMPLE_FRAME_B64}${i}`,
  }));
}

function startMockServer(handler) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = null;
      try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
      requests.push({ method: req.method, url: req.url, headers: req.headers, body });
      try {
        await handler({ method: req.method, url: req.url, headers: req.headers, body }, res, requests.length);
      } catch (err) {
        if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: err.message } }));
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function runCli(args, envExtra = {}) {
  return new Promise((resolve) => {
    const env = { ...process.env, ...envExtra };
    delete env.NO_COLOR;
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), ...args], {
      cwd: ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test('video extension, MIME, timestamp spacing and frame dimension helpers', () => {
  for (const name of ['a.mp4', 'b.WEBM', 'c.mov', 'd.m4v', 'e.mkv', 'f.avi', 'g.mpeg', 'h.mpg', 'i.3gp']) {
    assert.equal(VIDEO_EXT.test(name), true, `VIDEO_EXT matches ${name}`);
  }
  for (const name of ['a.mp3', 'b.wav', 'c.png', 'd.pdf', 'e.txt', 'f.m4a']) {
    assert.equal(VIDEO_EXT.test(name), false, `VIDEO_EXT rejects ${name}`);
  }

  assert.equal(videoMime('clip.mp4'), 'video/mp4');
  assert.equal(videoMime('clip.webm'), 'video/webm');
  assert.equal(videoMime('clip.mov'), 'video/quicktime');
  assert.equal(videoMime('clip.m4v'), 'video/mp4');
  assert.equal(videoMime('clip.mkv'), 'video/x-matroska');
  assert.equal(videoMime('clip.avi'), 'video/x-msvideo');
  assert.equal(videoMime('clip.mpg'), 'video/mpeg');
  assert.equal(videoMime('clip.3gp'), 'video/3gpp');
  assert.equal(videoMime('clip.mp4', 'video/mp4; codecs="avc1.42E01E"'), 'video/mp4');
  assert.equal(videoMime('unknown.bin', 'video/ogg'), 'video/ogg');

  // Evenly spaced timestamps up to 8 frames
  const ts12 = videoFrameTimestamps(12.4, 8);
  assert.equal(ts12.length, 8);
  assert.equal(ts12[0], 0);
  assert.equal(Number(ts12[1].toFixed(1)), 1.6);
  assert.ok(ts12.at(-1) < 12.4);
  for (let i = 1; i < ts12.length; i++) assert.ok(ts12[i] > ts12[i - 1]);

  assert.deepEqual(videoFrameTimestamps(0.3, 8), [0]);
  assert.deepEqual(videoFrameTimestamps(0, 8), [0]);
  assert.deepEqual(videoFrameTimestamps(NaN, 8), [0]);

  // Longest side <= 768 px, no upscaling
  assert.deepEqual(fitFrameSize(1920, 1080, 768), { width: 768, height: 432 });
  assert.deepEqual(fitFrameSize(1080, 1920, 768), { width: 432, height: 768 });
  assert.deepEqual(fitFrameSize(640, 480, 768), { width: 640, height: 480 });
  assert.deepEqual(fitFrameSize(0, 0, 768), { width: 0, height: 0 });
});

test('supportsNativeVideo is conservative across providers and models', () => {
  // Supported families
  assert.equal(supportsNativeVideo({ provider: 'google', name: 'gemini-2.5-flash' }), true);
  assert.equal(supportsNativeVideo({ provider: 'google', name: 'gemini-2.5-pro' }), true);
  assert.equal(supportsNativeVideo({ provider: 'google', name: 'gemini-3-flash-preview' }), true);
  assert.equal(supportsNativeVideo({ provider: 'openrouter', name: 'google/gemini-2.5-flash' }), true);
  assert.equal(supportsNativeVideo({ provider: 'openrouter', name: '~google/gemini-flash-latest' }), true);
  assert.equal(supportsNativeVideo({ provider: 'openrouter', name: 'qwen/qwen2.5-vl-72b-instruct' }), true);
  assert.equal(supportsNativeVideo({ provider: 'openrouter', name: 'qwen/qwen3-vl-235b-a22b-instruct' }), true);
  assert.equal(supportsNativeVideo({ provider: 'openrouter', name: 'qwen/qwen2.5-omni-7b' }), true);
  assert.equal(supportsNativeVideo({ provider: 'dashscope', name: 'qwen-vl-max' }), true);
  assert.equal(supportsNativeVideo({ provider: 'qwen-token-plan', name: 'qwen3-vl-plus' }), true);
  assert.equal(supportsNativeVideo({ provider: 'qwen-token-plan-cn', name: 'qwen2.5-omni-7b' }), true);
  assert.equal(supportsNativeVideo({ provider: 'custom', name: 'my-video-vlm', video: true }), true);

  // Non-video / conservative exclusions
  assert.equal(supportsNativeVideo({ provider: 'anthropic', name: 'claude-sonnet-4-6', vision: 1 }), false);
  assert.equal(supportsNativeVideo({ provider: 'openai', name: 'gpt-5', vision: 1 }), false);
  assert.equal(supportsNativeVideo({ provider: 'ollama', name: 'gemma4:e4b', caps: ['completion', 'tools', 'vision'] }), false);
  assert.equal(supportsNativeVideo({ provider: 'deepseek', name: 'deepseek-v4-pro' }), false);
  assert.equal(supportsNativeVideo({ provider: 'deepseek', name: 'deepseek-v4.1-flash', vision: 1 }), false);
  assert.equal(supportsNativeVideo({ provider: 'google', name: 'gemma-4-31b-it', vision: 1 }), false);
  assert.equal(supportsNativeVideo({ provider: 'google', name: 'gemini-3.1-flash-lite-image', vision: 1 }), false);
  assert.equal(supportsNativeVideo({ provider: 'google', name: 'gemini-2.5-flash', noGeminiNative: true }), false);
  assert.equal(supportsNativeVideo({ provider: 'google', name: 'gemini-2.5-flash', video: false }), false);
  assert.equal(supportsNativeVideo({ provider: 'openrouter', name: 'anthropic/claude-sonnet-4.5', vision: 1 }), false);
  assert.equal(supportsNativeVideo({ provider: 'openrouter', name: 'google/gemini-2.5-flash-image' }), false);
  assert.equal(supportsNativeVideo({ provider: 'qwen-token-plan', name: 'deepseek-v4-pro' }), false);
  assert.equal(supportsNativeVideo({ provider: 'qwen-token-plan', name: 'qwen3.6-plus', vision: 1 }), false);
});

test('native Gemini video -> inline_data and resolveWire switches to gemini', () => {
  const gemini = { provider: 'google', name: 'gemini-2.5-flash', wire: 'openai', vision: 1 };
  const videoAtt = {
    kind: 'video',
    name: 'demo.mp4',
    mime: 'video/mp4',
    size: 4_200_000,
    duration: 12.4,
    width: 1280,
    height: 720,
    data: SAMPLE_VIDEO_B64,
    frames: makeFrames(12.4),
  };

  const built = buildAttachmentParts([videoAtt], gemini, 'openai');
  assert.equal(built.parts.length, 1);
  assert.equal(built.textNotes.length, 0);
  assert.deepEqual(built.parts[0], {
    type: 'video',
    name: 'demo.mp4',
    mime: 'video/mp4',
    data: SAMPLE_VIDEO_B64,
  });

  const msgs = [{ role: 'user', content: [{ type: 'text', text: 'What happens in this clip?' }, ...built.parts] }];
  assert.equal(hasNativeVideoParts(msgs), true);
  assert.equal(resolveWire(gemini, msgs, 'openai'), 'gemini');

  const gemWire = toGemini(msgs);
  assert.deepEqual(gemWire.contents[0].parts[1], {
    inline_data: { mime_type: 'video/mp4', data: SAMPLE_VIDEO_B64 },
  });
});

test('OpenRouter and DashScope native video -> video_url data URI', () => {
  const videoAtt = {
    kind: 'video',
    name: 'clip.webm',
    mime: 'video/webm',
    size: 3_000_000,
    duration: 6.0,
    data: SAMPLE_VIDEO_B64,
    frames: makeFrames(6.0),
  };

  for (const model of [
    { provider: 'openrouter', name: 'google/gemini-2.5-flash', wire: 'openai', vision: 1 },
    { provider: 'openrouter', name: 'qwen/qwen2.5-vl-72b-instruct', wire: 'openai', vision: 1 },
    { provider: 'dashscope', name: 'qwen-vl-max', wire: 'openai', vision: 1 },
    { provider: 'qwen-token-plan', name: 'qwen3-vl-plus', wire: 'openai', vision: 1 },
  ]) {
    const built = buildAttachmentParts([videoAtt], model, 'openai');
    assert.equal(built.parts.length, 1, `${model.provider}:${model.name} emits 1 native part`);
    assert.equal(built.textNotes.length, 0);
    const msgs = [{ role: 'user', content: [{ type: 'text', text: 'Describe the video' }, ...built.parts] }];
    assert.equal(resolveWire(model, msgs, 'openai'), 'openai');
    const wireMsgs = toOpenAI(msgs, model);
    assert.deepEqual(wireMsgs[0].content[1], {
      type: 'video_url',
      video_url: { url: `data:video/webm;base64,${SAMPLE_VIDEO_B64}` },
    });
  }
});

test('20 MB inline cap: videos over 20 MB fall back to frames even on Gemini and OpenRouter', () => {
  const frames = makeFrames(12.4);
  const gemini = { provider: 'google', name: 'gemini-2.5-flash', wire: 'openai' };
  const orGemini = { provider: 'openrouter', name: 'google/gemini-2.5-flash', wire: 'openai' };

  // At exact 20 MB cap -> still native
  const atCap = { kind: 'video', name: 'exact.mp4', mime: 'video/mp4', size: VIDEO_INLINE_MAX_BYTES, duration: 12.4, data: SAMPLE_VIDEO_B64, frames };
  assert.equal(videoByteSize(atCap), VIDEO_INLINE_MAX_BYTES);
  const atCapBuilt = buildAttachmentParts([atCap], gemini, 'openai');
  assert.equal(atCapBuilt.parts.length, 1);
  assert.equal(atCapBuilt.parts[0].type, 'video');

  // Over 20 MB cap -> falls back to frames (even if raw data was passed)
  const overCap = { kind: 'video', name: 'big.mp4', mime: 'video/mp4', size: VIDEO_INLINE_MAX_BYTES + 1, duration: 12.4, data: SAMPLE_VIDEO_B64, frames };
  for (const model of [gemini, orGemini]) {
    const built = buildAttachmentParts([overCap], model, 'openai');
    assert.equal(built.parts.length, frames.length, 'sends extracted frames instead of raw video');
    assert.ok(built.parts.every((p) => p.type === 'image_url'));
    assert.equal(built.textNotes.length, 1);
    assert.match(built.textNotes[0], /<attachment name="big\.mp4" kind="video" duration="12\.4s">Shown as 8 still frames at 0\.0s, 1\.6s,/);
    assert.match(built.textNotes[0], /sound track is not included/);
    const msgs = [{ role: 'user', content: [{ type: 'text', text: built.textNotes[0] }, ...built.parts] }];
    assert.equal(hasNativeVideoParts(msgs), false);
    assert.equal(resolveWire(model, msgs, 'openai'), 'openai');
  }

  // Over 20 MB with NO frames decoded -> clear text note
  const overCapNoFrames = { kind: 'video', name: 'huge.mkv', mime: 'video/x-matroska', size: 45_000_000, duration: 30 };
  const noFrameBuilt = buildAttachmentParts([overCapNoFrames], gemini, 'openai');
  assert.equal(noFrameBuilt.parts.length, 0);
  assert.equal(noFrameBuilt.textNotes.length, 1);
  assert.match(noFrameBuilt.textNotes[0], /20 MB inline limit/);
  assert.match(noFrameBuilt.textNotes[0], /45\.0 MB/);
});

test('frames fallback with note for Anthropic, OpenAI, and Ollama vision models', () => {
  const frames = makeFrames(12.4);
  const videoAtt = {
    kind: 'video',
    name: 'clip.mp4',
    mime: 'video/mp4',
    size: 5_000_000,
    duration: 12.4,
    data: SAMPLE_VIDEO_B64,
    frames,
  };

  // Anthropic Claude -> image blocks + note
  const claude = { provider: 'anthropic', name: 'claude-sonnet-4-6', wire: 'anthropic', caps: ['completion', 'tools', 'vision'] };
  const antBuilt = buildAttachmentParts([videoAtt], claude, 'anthropic');
  assert.equal(antBuilt.parts.length, 8);
  assert.equal(antBuilt.textNotes.length, 1);
  assert.match(antBuilt.textNotes[0], /^<attachment name="clip\.mp4" kind="video" duration="12\.4s">Shown as 8 still frames at 0\.0s, 1\.6s, .+; the sound track is not included\.<\/attachment>$/);
  const antWire = toAnthropic([{ role: 'user', content: [{ type: 'text', text: `Check this\n\n${antBuilt.textNotes[0]}` }, ...antBuilt.parts] }]);
  const antImages = antWire.messages[0].content.filter((b) => b.type === 'image');
  assert.equal(antImages.length, 8);
  assert.equal(antImages[0].source.media_type, 'image/jpeg');

  // OpenAI GPT-5 -> image_url (or input_image on Responses) + note
  const gpt5 = { provider: 'openai', name: 'gpt-5', wire: 'openai', vision: 1 };
  const oaiBuilt = buildAttachmentParts([videoAtt], gpt5, 'openai');
  assert.equal(oaiBuilt.parts.length, 8);
  const oaiMsgs = [{ role: 'user', content: [{ type: 'text', text: oaiBuilt.textNotes[0] }, ...oaiBuilt.parts] }];
  assert.equal(toOpenAI(oaiMsgs, gpt5)[0].content.filter((c) => c.type === 'image_url').length, 8);
  assert.equal(toResponses(oaiMsgs).input[0].content.filter((c) => c.type === 'input_image').length, 8);

  // Ollama gemma4:e4b (vision-capable local model) -> frames + note
  const gemma4 = { provider: 'ollama', name: 'gemma4:e4b', caps: ['completion', 'tools', 'vision', 'thinking'] };
  assert.equal(supportsVision(gemma4), true);
  const ollamaBuilt = buildAttachmentParts([videoAtt], gemma4);
  assert.equal(ollamaBuilt.parts.length, 8);
  assert.ok(ollamaBuilt.parts.every((p) => p.type === 'image_url' && p.image_url.url.startsWith('data:image/jpeg;base64,')));
  assert.equal(ollamaBuilt.textNotes.length, 1);

  // Vision model with undecodable container (no frames) -> short note, no parts
  const undecodable = { kind: 'video', name: 'raw.avi', mime: 'video/x-msvideo', size: 8_000_000, frames: [] };
  const noDec = buildAttachmentParts([undecodable], claude, 'anthropic');
  assert.equal(noDec.parts.length, 0);
  assert.equal(noDec.textNotes.length, 1);
  assert.match(noDec.textNotes[0], /raw\.avi/);
  assert.match(noDec.textNotes[0], /No preview frames/);
});

test('text-only fallback for non-vision models includes name, duration, size and cannot-see notice', () => {
  const frames = makeFrames(12.4);
  const videoAtt = {
    kind: 'video',
    name: 'clip.mp4',
    mime: 'video/mp4',
    size: 4_200_000,
    duration: 12.4,
    data: SAMPLE_VIDEO_B64,
    frames,
  };

  for (const model of [
    { provider: 'deepseek', name: 'deepseek-v4-pro', wire: 'openai', caps: ['completion', 'tools', 'thinking'] },
    { provider: 'ollama', name: 'qwen2.5:3b', caps: ['completion', 'tools'] },
    { provider: 'openai', name: 'o3-mini', wire: 'openai' },
  ]) {
    assert.equal(supportsVision(model), false);
    const built = buildAttachmentParts([videoAtt], model, model.wire || '');
    assert.equal(built.parts.length, 0, 'non-vision model receives zero image/video parts');
    assert.equal(built.textNotes.length, 1);
    assert.match(built.textNotes[0], /name="clip\.mp4"/);
    assert.match(built.textNotes[0], /kind="video"/);
    assert.match(built.textNotes[0], /12\.4s/);
    assert.match(built.textNotes[0], /4\.2 MB/);
    assert.match(built.textNotes[0], /cannot see video or images/i);
  }
});

test('estimateTokens treats inline video data as fixed VIDEO_TOKENS, not raw base64 characters', () => {
  const bigBase64 = 'A'.repeat(2_000_000);
  const gemMsg = [{ role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'video', mime: 'video/mp4', data: bigBase64 }] }];
  const urlMsg = [{ role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'video_url', video_url: { url: `data:video/mp4;base64,${bigBase64}` } }] }];
  const gemEst = estimateTokens(gemMsg);
  const urlEst = estimateTokens(urlMsg);
  assert.ok(gemEst >= VIDEO_TOKENS && gemEst < VIDEO_TOKENS + 200, `expected ~${VIDEO_TOKENS}, got ${gemEst}`);
  assert.ok(urlEst >= VIDEO_TOKENS && urlEst < VIDEO_TOKENS + 200, `expected ~${VIDEO_TOKENS}, got ${urlEst}`);
});

test('router classifies video attachments and prefers native video then vision models', () => {
  const sig = classifyTurn({ text: 'Summarize this', attachments: [{ kind: 'video', name: 'clip.mp4' }], mode: 'chat' });
  assert.equal(sig.needsVideo, true);
  assert.equal(sig.tier, 'video');
  assert.equal(sig.isQuick, false);

  const candidates = [
    { provider: 'deepseek', name: 'deepseek-v4-pro', caps: ['completion', 'tools'] },
    { provider: 'anthropic', name: 'claude-sonnet-4-6', vision: 1, caps: ['completion', 'tools', 'vision'] },
    { provider: 'google', name: 'gemini-2.5-flash', vision: 1, caps: ['completion', 'tools', 'vision'] },
  ];
  const pick1 = routeTurn({ text: 'What happened?', attachments: [{ kind: 'video', name: 'clip.mp4' }], candidates, online: true });
  assert.equal(pick1.provider, 'google');
  assert.equal(pick1.reason, 'video attachment');

  // Without a native video model, prefers vision model over blind model
  const pick2 = routeTurn({ text: 'What happened?', attachments: [{ kind: 'video', name: 'clip.mp4' }], candidates: candidates.slice(0, 2), online: true });
  assert.equal(pick2.provider, 'anthropic');
});

test('existing audio, PDF and image wire behaviour is unchanged', () => {
  const claude = { provider: 'anthropic', name: 'claude-sonnet-4-6', wire: 'anthropic', vision: 1 };
  const gemini = { provider: 'google', name: 'gemini-2.5-flash', wire: 'openai', vision: 1 };
  const gpt5 = { provider: 'openai', name: 'gpt-5', wire: 'openai', vision: 1 };
  const gptAudio = { provider: 'openai', name: 'gpt-4o-audio-preview', wire: 'openai', vision: 1 };
  const ollama = { provider: 'ollama', name: 'gemma4:e4b', caps: ['completion', 'tools', 'vision'] };

  assert.equal(AUDIO_EXT.test('voice.mp3'), true);
  assert.equal(AUDIO_EXT.test('clip.wav'), true);
  assert.equal(audioFormat('audio/wav', 'clip.wav'), 'wav');
  assert.equal(audioMime('voice.mp3'), 'audio/mpeg');

  assert.equal(supportsNativePdf(claude), true);
  assert.equal(supportsNativePdf(gemini), true);
  assert.equal(supportsNativePdf(gpt5), true);
  assert.equal(supportsNativePdf(ollama), false);

  assert.equal(supportsNativeAudio(gemini), true);
  assert.equal(supportsNativeAudio(gptAudio), true);
  assert.equal(supportsNativeAudio(claude), false);
  assert.equal(supportsNativeAudio(ollama), false);

  const pdfAtt = { kind: 'pdf', name: 'report.pdf', mime: 'application/pdf', data: 'JVBERi0xLjQK', text: 'PDF text' };
  const audioAtt = { kind: 'audio', name: 'memo.mp3', mime: 'audio/mpeg', format: 'mp3', data: 'SUQzBAAAAAA=' };

  // Anthropic PDF + image
  const antBuilt = buildAttachmentParts([pdfAtt], claude, 'anthropic');
  assert.equal(antBuilt.parts.length, 1);
  const antMsgs = [{ role: 'user', content: [{ type: 'text', text: 'Inspect' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0=' } }, ...antBuilt.parts] }];
  assert.equal(hasNativePdfParts(antMsgs), true);
  const antWire = toAnthropic(antMsgs);
  assert.equal(antWire.messages[0].content[1].type, 'image');
  assert.equal(antWire.messages[0].content[2].type, 'document');

  // OpenAI Responses PDF
  const oaiBuilt = buildAttachmentParts([pdfAtt], gpt5, 'openai');
  const oaiMsgs = [{ role: 'user', content: [{ type: 'text', text: 'Inspect' }, ...oaiBuilt.parts] }];
  assert.equal(resolveWire(gpt5, oaiMsgs, 'openai'), 'responses');
  assert.equal(toResponses(oaiMsgs).input[0].content[1].type, 'input_file');

  // Gemini PDF + audio
  const gemBuilt = buildAttachmentParts([pdfAtt, audioAtt], gemini, 'openai');
  const gemMsgs = [{ role: 'user', content: [{ type: 'text', text: 'Check' }, ...gemBuilt.parts] }];
  assert.equal(hasNativeAudioParts(gemMsgs), true);
  assert.equal(resolveWire(gemini, gemMsgs, 'openai'), 'gemini');
  const gemWire = toGemini(gemMsgs);
  assert.equal(gemWire.contents[0].parts[1].inline_data.mime_type, 'application/pdf');
  assert.equal(gemWire.contents[0].parts[2].inline_data.mime_type, 'audio/mpeg');

  // OpenAI audio
  const audBuilt = buildAttachmentParts([audioAtt], gptAudio, 'openai');
  const audWire = toOpenAI([{ role: 'user', content: [{ type: 'text', text: 'Listen' }, ...audBuilt.parts] }], gptAudio);
  assert.equal(audWire[0].content[1].type, 'input_audio');

  // Local Ollama fallback for PDF + audio
  const localBuilt = buildAttachmentParts([pdfAtt, audioAtt], ollama);
  assert.equal(localBuilt.parts.length, 0);
  assert.equal(localBuilt.textNotes.length, 2);
  assert.ok(localBuilt.textNotes[0].includes('PDF text'));
  assert.ok(localBuilt.textNotes[1].includes('not supported by this model'));
});

test('CLI E2E: --attach video sends Gemini inline_data, OpenRouter video_url, and DeepSeek text fallback', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-video-cli-'));
  const dataDir = path.join(tmp, 'data');
  const ws = path.join(tmp, 'ws');
  fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });

  const mp4Path = path.join(ws, 'sample.mp4');
  fs.writeFileSync(mp4Path, Buffer.from('00000018667479706d703432', 'hex'));
  const webmPath = path.join(ws, 'clip.webm');
  fs.writeFileSync(webmPath, Buffer.from('1a45dfa3', 'hex'));

  const mock = await startMockServer(async (req, res) => {
    if (req.url.startsWith('/models/') && req.url.includes(':streamGenerateContent')) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Gemini saw video.' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 5 } })}\n\n`);
      return res.end();
    }
    if (req.url === '/chat/completions') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'OpenAI-compat OK.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 5 } })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    res.writeHead(404);
    res.end();
  });

  t.after(async () => {
    await mock.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    apiKeys: { google: 'k-gem', openrouter: 'k-or', deepseek: 'k-ds' },
    providerUrls: { google: `${mock.url}/openai`, openrouter: mock.url, deepseek: mock.url },
    ollamaUrl: 'http://127.0.0.1:1',
  }), 'utf8');

  // 1. Gemini native video inline_data
  const rGem = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--model', 'google:gemini-2.5-flash', '--attach', mp4Path, '--output-format', 'json', 'Describe clip'], { COMEDY_DATA: dataDir });
  assert.equal(rGem.code, 0, rGem.stderr);
  const gemReq = mock.requests.find((x) => x.url.includes(':streamGenerateContent'));
  assert.ok(gemReq, 'Gemini native GenerateContent endpoint hit');
  const gemParts = gemReq.body.contents.flatMap((c) => c.parts || []);
  assert.ok(gemParts.some((p) => p.inline_data?.mime_type === 'video/mp4' && p.inline_data?.data === SAMPLE_VIDEO_B64));

  // 2. OpenRouter Gemini video_url (with .webm treated as video)
  const rOr = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--model', 'openrouter:google/gemini-2.5-flash', '--attach', webmPath, '--output-format', 'json', 'Describe clip'], { COMEDY_DATA: dataDir });
  assert.equal(rOr.code, 0, rOr.stderr);
  const orReq = mock.requests.find((x) => x.url === '/chat/completions' && x.body?.model === 'google/gemini-2.5-flash');
  assert.ok(orReq, 'OpenRouter endpoint hit');
  const orVideo = orReq.body.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).find((c) => c.type === 'video_url');
  assert.ok(orVideo, 'OpenRouter received video_url part');
  assert.ok(orVideo.video_url.url.startsWith('data:video/webm;base64,'));

  // 3. DeepSeek non-vision model -> text-only fallback note
  const rDs = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--model', 'deepseek:deepseek-v4-pro', '--attach', mp4Path, '--output-format', 'json', 'Describe clip'], { COMEDY_DATA: dataDir });
  assert.equal(rDs.code, 0, rDs.stderr);
  const dsReq = mock.requests.find((x) => x.url === '/chat/completions' && x.body?.model === 'deepseek-v4-pro');
  assert.ok(dsReq, 'DeepSeek endpoint hit');
  const dsJson = JSON.stringify(dsReq.body.messages);
  assert.ok(!dsJson.includes('"type":"video_url"'), 'no video_url sent to DeepSeek');
  assert.ok(!dsJson.includes('"type":"image_url"'), 'no image_url sent to non-vision DeepSeek');
  assert.ok(dsJson.includes('sample.mp4') && dsJson.includes('cannot see video or images'), 'text fallback note included');
});
