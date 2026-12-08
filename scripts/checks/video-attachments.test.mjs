// Video attachment checks: every model that sees pictures gets still frames (no provider gets the video itself),
// non-vision text notes, Ollama frame extraction, token estimation, router signals, sound files refused, PDFs as
// text, and CLI E2E against a local mock server.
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
  VIDEO_EXT,
  videoMime,
  videoFrameTimestamps,
  fitFrameSize,
  supportsVision,
  buildAttachmentParts,
  toAnthropic,
  toResponses,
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

test('no native video for any provider: Gemini and OpenRouter models get still frames like the others', () => {
  const frames = makeFrames(6);
  const videoAtt = { kind: 'video', name: 'clip.mp4', mime: 'video/mp4', size: 1_000_000, duration: 6, data: SAMPLE_VIDEO_B64, frames };
  for (const model of [
    { provider: 'google', name: 'gemini-2.5-flash', wire: 'openai', vision: 1 },
    { provider: 'openrouter', name: 'google/gemini-2.5-flash', wire: 'openai', vision: 1 },
    { provider: 'dashscope', name: 'qwen-vl-max', wire: 'openai', vision: 1 },
  ]) {
    const built = buildAttachmentParts([videoAtt], model);
    assert.equal(built.parts.length, frames.length);
    assert.ok(built.parts.every((p) => p.type === 'image_url'), 'frames only, no video_url or inline video');
    assert.ok(!JSON.stringify(built).includes(SAMPLE_VIDEO_B64), 'the video bytes themselves are never sent');
  }
});

test('sound files are not taken; old chats with a PDF or a sound file get text notes', () => {
  assert.equal(AUDIO_EXT.test('voice.mp3'), true);
  assert.equal(AUDIO_EXT.test('clip.wav'), true);
  assert.equal(AUDIO_EXT.test('clip.mp4'), false);
  const claude = { provider: 'anthropic', name: 'claude-sonnet-4-6', wire: 'anthropic', vision: 1 };
  const built = buildAttachmentParts([{ kind: 'pdf', name: 'report.pdf', data: 'JVBERi0xLjQK', text: 'PDF text' }, { kind: 'audio', name: 'memo.mp3', mime: 'audio/mpeg', data: 'SUQzBAAAAAA=' }], claude);
  assert.equal(built.parts.length, 0);
  assert.ok(built.textNotes[0].includes('PDF text'));
  assert.match(built.textNotes[1], /can't hear sound/);
  const antWire = toAnthropic([{ role: 'user', content: [{ type: 'text', text: 'Inspect' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0=' } }] }]);
  assert.equal(antWire.messages[0].content[1].type, 'image', 'pictures are unchanged');
});

test('still frames with a note for Anthropic, OpenAI, and Ollama vision models', () => {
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

  // OpenAI GPT-5 -> image_url (input_image on Responses) + note
  const gpt5 = { provider: 'openai', name: 'gpt-5', wire: 'openai', vision: 1 };
  const oaiBuilt = buildAttachmentParts([videoAtt], gpt5, 'openai');
  assert.equal(oaiBuilt.parts.length, 8);
  const oaiMsgs = [{ role: 'user', content: [{ type: 'text', text: oaiBuilt.textNotes[0] }, ...oaiBuilt.parts] }];
  assert.ok(oaiBuilt.parts.every((c) => c.type === 'image_url'));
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

test('router sends a video turn to a model that sees pictures (the video goes as still frames)', () => {
  const sig = classifyTurn({ text: 'Summarize this', attachments: [{ kind: 'video', name: 'clip.mp4' }], mode: 'chat' });
  assert.equal(sig.needsVideo, true);
  assert.equal(sig.needsVision, true);
  assert.equal(sig.tier, 'vision');
  assert.equal(sig.isQuick, false);

  const candidates = [
    { provider: 'deepseek', name: 'deepseek-v4-pro', caps: ['completion', 'tools'] },
    { provider: 'anthropic', name: 'claude-sonnet-4-6', vision: 1, caps: ['completion', 'tools', 'vision'] },
    { provider: 'google', name: 'gemini-2.5-flash', vision: 1, caps: ['completion', 'tools', 'vision'] },
  ];
  const pick1 = routeTurn({ text: 'What happened?', attachments: [{ kind: 'video', name: 'clip.mp4' }], candidates, online: true });
  assert.notEqual(pick1.provider, 'deepseek');
  assert.equal(pick1.reason, 'vision attachment');

  // Prefers a vision model over a blind one
  const pick2 = routeTurn({ text: 'What happened?', attachments: [{ kind: 'video', name: 'clip.mp4' }], candidates: candidates.slice(0, 2), online: true });
  assert.equal(pick2.provider, 'anthropic');
});

test('CLI E2E: --attach video sends no video bytes to Gemini, OpenRouter or DeepSeek, only a note', async (t) => {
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
    if (req.url.endsWith('/chat/completions')) {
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

  // 1. Gemini (through its OpenAI-compatible address) and 2. OpenRouter: no video bytes, a note instead
  for (const [model, file, name] of [['google:gemini-2.5-flash', mp4Path, 'gemini-2.5-flash'], ['openrouter:google/gemini-2.5-flash', webmPath, 'google/gemini-2.5-flash']]) {
    const r = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--model', model, '--attach', file, '--output-format', 'json', 'Describe clip'], { COMEDY_DATA: dataDir });
    assert.equal(r.code, 0, r.stderr);
    const req = mock.requests.find((x) => x.url.endsWith('/chat/completions') && x.body?.model === name);
    assert.ok(req, `${model} endpoint hit`);
    const json = JSON.stringify(req.body.messages);
    assert.ok(!json.includes('"type":"video_url"') && !json.includes('inline_data') && !json.includes(SAMPLE_VIDEO_B64), 'no video sent');
    assert.ok(json.includes(path.basename(file)) && json.includes('kind=\\"video\\"'), 'the note names the video');
  }

  // 3. DeepSeek non-vision model -> text-only fallback note
  const rDs = await runCli(['run', '--bare', '--mode', 'chat', '--dir', ws, '--model', 'deepseek:deepseek-v4-pro', '--attach', mp4Path, '--output-format', 'json', 'Describe clip'], { COMEDY_DATA: dataDir });
  assert.equal(rDs.code, 0, rDs.stderr);
  const dsReq = mock.requests.find((x) => x.url.endsWith('/chat/completions') && x.body?.model === 'deepseek-v4-pro');
  assert.ok(dsReq, 'DeepSeek endpoint hit');
  const dsJson = JSON.stringify(dsReq.body.messages);
  assert.ok(!dsJson.includes('"type":"video_url"'), 'no video_url sent to DeepSeek');
  assert.ok(!dsJson.includes('"type":"image_url"'), 'no image_url sent to non-vision DeepSeek');
  assert.ok(dsJson.includes('sample.mp4') && dsJson.includes('cannot see video or images'), 'text fallback note included');
});
