// Optional AI image and video generation providers (server-side only, so API keys never leave the server).
// Reuses the user's existing provider keys (settings.apiKeys: openai, google, openrouter; or OAuth tokens).
// Off by default; called from lib/media/index.js only when configured, online, and the model passes `prompt`.
import { shapeArgs, nearestRatio } from '../../public/mediaratio.js';
import {
  DEFAULT_MEDIA_GEN,
  MEDIA_GEN_DEFAULTS,
  MEDIA_GEN_KEY_ID,
  MEDIA_GEN_PROVIDERS,
  normalizeMediaGen,
  resolveMediaGenModel,
  hasMediaGenKey,
  mediaGenCaps,
} from '../../public/extra-tools.js';

export {
  DEFAULT_MEDIA_GEN,
  MEDIA_GEN_DEFAULTS,
  MEDIA_GEN_KEY_ID,
  MEDIA_GEN_PROVIDERS,
  normalizeMediaGen,
  resolveMediaGenModel,
  hasMediaGenKey,
  mediaGenCaps,
};

const DEFAULT_IMAGE_TIMEOUT_MS = 120_000;
const DEFAULT_VIDEO_TIMEOUT_MS = 600_000;
const DEFAULT_VIDEO_REQ_TIMEOUT_MS = 60_000;
const DEFAULT_POLL_INITIAL_MS = 3_000;
const DEFAULT_POLL_MAX_MS = 10_000;

const GEMINI_ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '5:4', '21:9'];

function makeAbortError(msg = 'Cancelled') {
  const err = new Error(msg);
  err.name = 'AbortError';
  return err;
}

export function isAbortError(e, signal) {
  return !!(signal?.aborted || e?.name === 'AbortError' || e?.code === 'ABORT_ERR');
}

export function sanitizeErrorMessage(msg, key = '') {
  let out = String(msg ?? '').trim() || 'Unknown error';
  if (key && typeof key === 'string' && key.length >= 6) {
    out = out.split(key).join('[redacted]');
  }
  return out.length > 500 ? `${out.slice(0, 497)}...` : out;
}

function abortableSleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(makeAbortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(makeAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve();
    }, Math.max(0, ms));
    timer.unref?.();
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs, parentSignal) {
  if (parentSignal?.aborted) throw makeAbortError();
  const ac = new AbortController();
  let timedOut = false;
  const onParentAbort = () => ac.abort();
  parentSignal?.addEventListener?.('abort', onParentAbort, { once: true });
  const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; ac.abort(); }, timeoutMs) : null;
  timer?.unref?.();
  try {
    return await fetchImpl(url, { ...init, signal: ac.signal });
  } catch (e) {
    if (parentSignal?.aborted) throw makeAbortError();
    if (timedOut) throw new Error(`Request timed out after ${Math.max(1, Math.round(timeoutMs / 1000))}s.`);
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
    parentSignal?.removeEventListener?.('abort', onParentAbort);
  }
}

// ---- Aspect ratio & size mapping (from public/mediaratio.js)

export function targetAspect(args = {}, kind = 'image') {
  const shape = shapeArgs(args, kind);
  if (shape.width > 0 && shape.height > 0) {
    return {
      aspect: shape.width / shape.height,
      width: shape.width,
      height: shape.height,
      ratio: shape.ratio || nearestRatio(shape.width, shape.height),
    };
  }
  if (kind === 'video') return { aspect: 16 / 9, width: 1280, height: 720, ratio: '16:9' };
  return { aspect: 1, width: 1024, height: 1024, ratio: '1:1' };
}

function nearestByAspect(target, options) {
  let best = options[0];
  let bestDist = Infinity;
  for (const opt of options) {
    const dist = Math.abs(Math.log(target / opt.aspect));
    if (dist < bestDist - 1e-9) {
      best = opt;
      bestDist = dist;
    }
  }
  return best.value;
}

export function mapOpenAiImageSize(args = {}, model = '') {
  const m = String(model || '').toLowerCase();
  if (m === 'dall-e-2') {
    const want = Math.max(Number(args.width) || 0, Number(args.height) || 0) || 1024;
    if (want <= 384) return '256x256';
    if (want <= 768) return '512x512';
    return '1024x1024';
  }
  const { aspect } = targetAspect(args, 'image');
  if (m === 'dall-e-3') {
    return nearestByAspect(aspect, [
      { value: '1024x1024', aspect: 1 },
      { value: '1792x1024', aspect: 1792 / 1024 },
      { value: '1024x1792', aspect: 1024 / 1792 },
    ]);
  }
  // gpt-image-1 (and compatible models)
  return nearestByAspect(aspect, [
    { value: '1024x1024', aspect: 1 },
    { value: '1536x1024', aspect: 1536 / 1024 },
    { value: '1024x1536', aspect: 1024 / 1536 },
  ]);
}

export function mapGeminiAspectRatio(args = {}) {
  const { aspect } = targetAspect(args, 'image');
  const opts = GEMINI_ASPECT_RATIOS.map((id) => {
    const [w, h] = id.split(':').map(Number);
    return { value: id, aspect: w / h };
  });
  return nearestByAspect(aspect, opts);
}

export function mapOpenRouterAspectRatio(args = {}) {
  return mapGeminiAspectRatio(args);
}

export function mapVeoAspectRatio(args = {}) {
  const { aspect } = targetAspect(args, 'video');
  return aspect < 1 ? '9:16' : '16:9';
}

export function mapOpenAiVideoSize(args = {}, model = '') {
  const { aspect } = targetAspect(args, 'video');
  const portrait = aspect < 1;
  const hiRes = /sora-2-pro/i.test(String(model || ''))
    && Math.max(Number(args.width) || 0, Number(args.height) || 0) >= 1600;
  if (hiRes) return portrait ? '1024x1792' : '1792x1024';
  return portrait ? '720x1280' : '1280x720';
}

export function mapVideoDuration(provider, model = '', duration) {
  if (duration == null || duration === '') return undefined;
  const d = Number(duration);
  if (!Number.isFinite(d) || d <= 0) return undefined;
  if (provider === 'openai') {
    const choices = [4, 8, 12];
    const best = choices.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a), choices[0]);
    return String(best);
  }
  if (provider === 'gemini') {
    if (/^veo-2/i.test(String(model || ''))) return Math.max(5, Math.min(8, Math.round(d)));
    const choices = [4, 6, 8];
    return choices.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a), choices[0]);
  }
  return undefined;
}

// ---- Image bytes inspection (PNG / JPEG / WebP / GIF)

export function detectImageMeta(buf, fallbackMime = 'image/png') {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf || []);
  // PNG
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) {
    return { mime: 'image/png', ext: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  // JPEG
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      while (i < b.length && b[i] === 0xff) i++;
      if (i >= b.length) break;
      const marker = b[i];
      if (marker === 0xd9 || marker === 0xda) break;
      if (i + 2 >= b.length) break;
      const segLen = b.readUInt16BE(i + 1);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && i + 7 < b.length) {
        return { mime: 'image/jpeg', ext: 'jpg', width: b.readUInt16BE(i + 6), height: b.readUInt16BE(i + 4) };
      }
      if (segLen < 2) break;
      i += 1 + segLen;
    }
    return { mime: 'image/jpeg', ext: 'jpg', width: 0, height: 0 };
  }
  // WebP
  if (b.length >= 16 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') {
    const chunk = b.subarray(12, 16).toString('latin1');
    if (chunk === 'VP8X' && b.length >= 30) {
      const width = 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
      const height = 1 + (b[27] | (b[28] << 8) | (b[29] << 16));
      return { mime: 'image/webp', ext: 'webp', width, height };
    }
    if (chunk === 'VP8L' && b.length >= 25 && b[20] === 0x2f) {
      const bits = b.readUInt32LE(21);
      return { mime: 'image/webp', ext: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8 ' && b.length >= 30 && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      return { mime: 'image/webp', ext: 'webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    }
    return { mime: 'image/webp', ext: 'webp', width: 0, height: 0 };
  }
  // GIF
  if (b.length >= 10 && (b.subarray(0, 6).toString('latin1') === 'GIF89a' || b.subarray(0, 6).toString('latin1') === 'GIF87a')) {
    return { mime: 'image/gif', ext: 'gif', width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  }
  const cleanMime = String(fallbackMime || 'image/png').split(';')[0].trim().toLowerCase() || 'image/png';
  const ext = cleanMime === 'image/jpeg' || cleanMime === 'image/jpg' ? 'jpg'
    : cleanMime === 'image/webp' ? 'webp'
      : cleanMime === 'image/gif' ? 'gif'
        : 'png';
  return { mime: cleanMime, ext, width: 0, height: 0 };
}

function parseDataUrl(url) {
  const m = /^data:(image\/[a-z0-9+.-]+);base64,([\s\S]+)$/i.exec(String(url || '').trim());
  if (!m) return null;
  const bytes = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  return bytes.length ? { mime: m[1].toLowerCase(), bytes } : null;
}

function extractApiError(status, text, json, key) {
  const raw = json?.error?.message
    || (typeof json?.error === 'string' ? json.error : '')
    || json?.message
    || (json?.error?.status ? `${json.error.status}: ${json.error.message || ''}` : '')
    || text;
  const msg = sanitizeErrorMessage(raw || `HTTP ${status}`, key);
  const safety = /safety|content[_ ]policy|moderation|prohibited|blocked|policy violation|rai/i.test(msg);
  return `${safety ? 'Safety/policy block' : `HTTP ${status}`}: ${msg}`;
}

async function readJsonResponse(res, providerLabel, key) {
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
  if (!res.ok) {
    throw new Error(`${providerLabel} rejected the request (${extractApiError(res.status, text, json, key)}).`);
  }
  if (!json || typeof json !== 'object') {
    throw new Error(`${providerLabel} returned a non-JSON response.`);
  }
  if (json.error) {
    throw new Error(`${providerLabel} error (${extractApiError(res.status, text, json, key)}).`);
  }
  return json;
}

function extractOpenRouterImage(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const pullUrl = (item) => {
    if (!item) return null;
    if (typeof item === 'string') return { url: item };
    if (typeof item.b64_json === 'string' && item.b64_json) return { b64: item.b64_json, mime: item.mime_type || item.mimeType || 'image/png' };
    if (typeof item.image_url === 'string' && item.image_url) return { url: item.image_url };
    if (typeof item.image_url?.url === 'string' && item.image_url.url) return { url: item.image_url.url };
    if (typeof item.url === 'string' && item.url) return { url: item.url };
    if (typeof item.data === 'string' && item.data) return { b64: item.data, mime: item.mime_type || item.mimeType || 'image/png' };
    if (typeof item.source?.data === 'string' && item.source.data) return { b64: item.source.data, mime: item.source.media_type || 'image/png' };
    return null;
  };
  if (Array.isArray(msg.images)) {
    for (const img of msg.images) {
      const hit = pullUrl(img);
      if (hit) return hit;
    }
  }
  if (Array.isArray(msg.content)) {
    for (const part of msg.content) {
      if (part?.type === 'image_url' || part?.type === 'image' || part?.image_url || part?.b64_json) {
        const hit = pullUrl(part);
        if (hit) return hit;
      }
    }
  }
  if (typeof msg.content === 'string') {
    const m = /data:image\/[a-z0-9+.-]+;base64,[A-Za-z0-9+/=]+/i.exec(msg.content);
    if (m) return { url: m[0] };
  }
  return null;
}

// ---- Image generation adapters

export async function generateImage({
  provider,
  model = '',
  prompt,
  args = {},
  target,
  signal,
  fetchImpl,
  downloadFetchImpl,
  timeoutMs = DEFAULT_IMAGE_TIMEOUT_MS,
}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('Prompt is required for AI image generation.');
  const base = String(target?.base || '').trim().replace(/\/+$/, '');
  const key = String(target?.key || '');
  if (!base) throw new Error(`Missing base URL for ${provider}.`);
  const doFetch = fetchImpl || target?.fetch || globalThis.fetch;
  // External image download URLs (e.g. OpenAI presigned URLs) should not receive provider Authorization headers.
  const dlFetch = downloadFetchImpl || fetchImpl || globalThis.fetch;
  const resolvedModel = resolveMediaGenModel('image', provider, model);
  if (!resolvedModel) throw new Error(`No image model configured for provider "${provider}".`);

  if (provider === 'openai') {
    const size = mapOpenAiImageSize(args, resolvedModel);
    const body = { model: resolvedModel, prompt: cleanPrompt, size, n: 1 };
    const reqFmt = String(args.format || '').toLowerCase().replace(/^jpg$/, 'jpeg');
    if ((reqFmt === 'jpeg' || reqFmt === 'webp') && /^gpt-image/i.test(resolvedModel)) {
      body.output_format = reqFmt;
    }
    const headers = { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) };
    const res = await fetchWithTimeout(doFetch, `${base}/images/generations`, {
      method: 'POST', headers, body: JSON.stringify(body),
    }, timeoutMs, signal);
    const json = await readJsonResponse(res, 'OpenAI Images', key);
    const item = json?.data?.[0];
    let bytes = null;
    let fallbackMime = reqFmt === 'jpeg' ? 'image/jpeg' : reqFmt === 'webp' ? 'image/webp' : 'image/png';
    if (item?.b64_json) {
      bytes = Buffer.from(item.b64_json, 'base64');
    } else if (item?.url) {
      const dl = await fetchWithTimeout(dlFetch, item.url, { method: 'GET' }, timeoutMs, signal);
      if (!dl.ok) throw new Error(`Failed to download generated image from OpenAI (HTTP ${dl.status}).`);
      fallbackMime = dl.headers.get('content-type') || fallbackMime;
      bytes = Buffer.from(await dl.arrayBuffer());
    }
    if (!bytes || !bytes.length) throw new Error('OpenAI Images returned no image data.');
    const meta = detectImageMeta(bytes, fallbackMime);
    return {
      bytes, mime: meta.mime, ext: meta.ext, width: meta.width, height: meta.height,
      provider: 'openai', model: resolvedModel, size, revisedPrompt: item?.revised_prompt || '',
    };
  }

  if (provider === 'gemini') {
    const aspectRatio = mapGeminiAspectRatio(args);
    const body = {
      contents: [{ role: 'user', parts: [{ text: cleanPrompt }] }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        ...(aspectRatio ? { imageConfig: { aspectRatio } } : {}),
      },
    };
    const headers = { 'content-type': 'application/json', ...(key ? { 'x-goog-api-key': key } : {}) };
    const url = `${base}/models/${encodeURIComponent(resolvedModel)}:generateContent`;
    const res = await fetchWithTimeout(doFetch, url, {
      method: 'POST', headers, body: JSON.stringify(body),
    }, timeoutMs, signal);
    const json = await readJsonResponse(res, 'Gemini Images', key);
    if (json.promptFeedback?.blockReason) {
      throw new Error(`Gemini blocked the image prompt (Safety/policy block: ${json.promptFeedback.blockReason}).`);
    }
    const cand = json.candidates?.[0];
    const parts = cand?.content?.parts || [];
    let inline = null;
    for (const part of parts) {
      const d = part?.inlineData || part?.inline_data;
      if (d?.data) { inline = d; break; }
    }
    if (!inline) {
      const reason = cand?.finishReason || '';
      const textNote = parts.map((p) => p?.text).filter(Boolean).join(' ').trim().slice(0, 200);
      if (/SAFETY|PROHIBITED|BLOCKLIST|RECITATION|NO_IMAGE/i.test(reason)) {
        throw new Error(`Gemini refused to generate the image (Safety/policy block: ${reason}${textNote ? ` — ${textNote}` : ''}).`);
      }
      throw new Error(`Gemini returned no image${reason ? ` (${reason})` : ''}${textNote ? `: ${textNote}` : ''}.`);
    }
    const bytes = Buffer.from(inline.data, 'base64');
    if (!bytes.length) throw new Error('Gemini returned empty image bytes.');
    const meta = detectImageMeta(bytes, inline.mimeType || inline.mime_type || 'image/png');
    return {
      bytes, mime: meta.mime, ext: meta.ext, width: meta.width, height: meta.height,
      provider: 'gemini', model: resolvedModel, aspectRatio,
    };
  }

  if (provider === 'openrouter') {
    const aspectRatio = mapOpenRouterAspectRatio(args);
    const body = {
      model: resolvedModel,
      messages: [{ role: 'user', content: cleanPrompt }],
      modalities: ['image', 'text'],
      ...(aspectRatio ? { image_config: { aspect_ratio: aspectRatio } } : {}),
    };
    const headers = {
      'content-type': 'application/json',
      'x-title': 'Comedy Harness',
      ...(key ? { authorization: `Bearer ${key}` } : {}),
    };
    const res = await fetchWithTimeout(doFetch, `${base}/chat/completions`, {
      method: 'POST', headers, body: JSON.stringify(body),
    }, timeoutMs, signal);
    const json = await readJsonResponse(res, 'OpenRouter Images', key);
    const choice = json.choices?.[0];
    const hit = extractOpenRouterImage(choice?.message);
    if (!hit) {
      const reason = choice?.finish_reason || '';
      const txt = typeof choice?.message?.content === 'string' ? choice.message.content.trim().slice(0, 200) : '';
      throw new Error(`OpenRouter returned no image${reason ? ` (${reason})` : ''}${txt ? `: ${txt}` : ''}.`);
    }
    let bytes = null;
    let fallbackMime = hit.mime || 'image/png';
    if (hit.b64) {
      bytes = Buffer.from(hit.b64, 'base64');
    } else if (hit.url) {
      const dataHit = parseDataUrl(hit.url);
      if (dataHit) {
        bytes = dataHit.bytes;
        fallbackMime = dataHit.mime;
      } else if (/^https?:\/\//i.test(hit.url)) {
        const dl = await fetchWithTimeout(dlFetch, hit.url, { method: 'GET' }, timeoutMs, signal);
        if (!dl.ok) throw new Error(`Failed to download generated image from OpenRouter (HTTP ${dl.status}).`);
        fallbackMime = dl.headers.get('content-type') || fallbackMime;
        bytes = Buffer.from(await dl.arrayBuffer());
      }
    }
    if (!bytes || !bytes.length) throw new Error('OpenRouter returned empty image data.');
    const meta = detectImageMeta(bytes, fallbackMime);
    return {
      bytes, mime: meta.mime, ext: meta.ext, width: meta.width, height: meta.height,
      provider: 'openrouter', model: resolvedModel, aspectRatio,
    };
  }

  throw new Error(`Unsupported AI image provider "${provider}".`);
}

// ---- Video generation adapters (async start + polling with backoff + download)

export async function generateVideo({
  provider,
  model = '',
  prompt,
  args = {},
  target,
  signal,
  onProgress,
  fetchImpl,
  timeoutMs = DEFAULT_VIDEO_TIMEOUT_MS,
  requestTimeoutMs = DEFAULT_VIDEO_REQ_TIMEOUT_MS,
  pollInitialMs = DEFAULT_POLL_INITIAL_MS,
  pollMaxMs = DEFAULT_POLL_MAX_MS,
}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('Prompt is required for AI video generation.');
  const base = String(target?.base || '').trim().replace(/\/+$/, '');
  const key = String(target?.key || '');
  if (!base) throw new Error(`Missing base URL for ${provider}.`);
  const doFetch = fetchImpl || target?.fetch || globalThis.fetch;
  const resolvedModel = resolveMediaGenModel('video', provider, model);
  if (!resolvedModel) throw new Error(`No video model configured for provider "${provider}".`);

  const startedAt = Date.now();
  const deadline = startedAt + timeoutMs;
  const progress = (line) => { try { onProgress?.(line); } catch { /* never break generation */ } };
  const remainingMs = () => Math.max(1000, Math.min(requestTimeoutMs, deadline - Date.now()));

  if (provider === 'gemini') {
    const aspectRatio = mapVeoAspectRatio(args);
    const durationSeconds = mapVideoDuration('gemini', resolvedModel, args.duration);
    const dims = aspectRatio === '9:16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
    const body = {
      instances: [{ prompt: cleanPrompt }],
      parameters: {
        aspectRatio,
        ...(durationSeconds != null ? { durationSeconds } : {}),
      },
    };
    const headers = { 'content-type': 'application/json', ...(key ? { 'x-goog-api-key': key } : {}) };
    const startUrl = `${base}/models/${encodeURIComponent(resolvedModel)}:predictLongRunning`;
    progress(`Generating video with Gemini (${resolvedModel})…`);
    const startRes = await fetchWithTimeout(doFetch, startUrl, {
      method: 'POST', headers, body: JSON.stringify(body),
    }, remainingMs(), signal);
    let op = await readJsonResponse(startRes, 'Gemini Video', key);
    if (!op.done && !op.name) throw new Error('Gemini Video did not return an operation name to poll.');

    let delay = pollInitialMs;
    const pollHeaders = key ? { 'x-goog-api-key': key } : {};
    while (!op.done) {
      if (signal?.aborted) throw makeAbortError();
      if (Date.now() >= deadline) {
        throw new Error(`Gemini Video timed out after ${Math.max(1, Math.round(timeoutMs / 1000))}s.`);
      }
      const waitMs = Math.min(delay, Math.max(0, deadline - Date.now()));
      await abortableSleep(waitMs, signal);
      delay = Math.min(pollMaxMs, Math.max(pollInitialMs, Math.round(delay * 1.5)));
      const opName = String(op.name || '').replace(/^\/+/, '');
      const pollUrl = /^https?:\/\//i.test(op.name || '')
        ? op.name
        : `${base}/${opName.replace(/^v1beta\//i, (m) => (/\/v1beta$/i.test(base) ? '' : m))}`;
      const pollRes = await fetchWithTimeout(doFetch, pollUrl, { method: 'GET', headers: pollHeaders }, remainingMs(), signal);
      op = await readJsonResponse(pollRes, 'Gemini Video', key);
      if (!op.done) {
        const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        progress(`Waiting for Gemini video… (${secs}s)`);
      }
    }

    if (op.error) {
      throw new Error(`Gemini Video failed (${extractApiError(op.error.code || 500, '', { error: op.error }, key)}).`);
    }
    const gvr = op.response?.generateVideoResponse;
    if (gvr?.raiMediaFilteredCount > 0 || (Array.isArray(gvr?.raiMediaFilteredReasons) && gvr.raiMediaFilteredReasons.length)) {
      const reasons = (gvr.raiMediaFilteredReasons || []).join('; ');
      throw new Error(`Gemini Video blocked by safety filter${reasons ? `: ${sanitizeErrorMessage(reasons, key)}` : ''}.`);
    }
    const videoObj = gvr?.generatedSamples?.[0]?.video
      || op.response?.generatedVideos?.[0]?.video
      || op.response?.videos?.[0];
    let bytes = null;
    let mime = 'video/mp4';
    if (videoObj?.bytesBase64Encoded) {
      bytes = Buffer.from(videoObj.bytesBase64Encoded, 'base64');
      if (videoObj.mimeType) mime = String(videoObj.mimeType).split(';')[0].trim();
    } else if (videoObj?.uri) {
      progress('Downloading generated video…');
      const dl = await fetchWithTimeout(doFetch, videoObj.uri, { method: 'GET', headers: pollHeaders }, remainingMs(), signal);
      if (!dl.ok) throw new Error(`Failed to download Gemini video (HTTP ${dl.status}).`);
      mime = (dl.headers.get('content-type') || 'video/mp4').split(';')[0].trim() || 'video/mp4';
      bytes = Buffer.from(await dl.arrayBuffer());
    }
    if (!bytes || !bytes.length) throw new Error('Gemini Video finished without a video file.');
    return {
      bytes, mime, ext: mime === 'video/webm' ? 'webm' : 'mp4',
      width: dims.width, height: dims.height,
      duration: durationSeconds || Number(args.duration) || 8,
      provider: 'gemini', model: resolvedModel, aspectRatio,
    };
  }

  if (provider === 'openai') {
    const size = mapOpenAiVideoSize(args, resolvedModel);
    const [width, height] = size.split('x').map(Number);
    const seconds = mapVideoDuration('openai', resolvedModel, args.duration);
    const body = {
      model: resolvedModel,
      prompt: cleanPrompt,
      size,
      ...(seconds ? { seconds } : {}),
    };
    const authHeaders = key ? { authorization: `Bearer ${key}` } : {};
    progress(`Generating video with OpenAI (${resolvedModel})…`);
    const startRes = await fetchWithTimeout(doFetch, `${base}/videos`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders },
      body: JSON.stringify(body),
    }, remainingMs(), signal);
    let job = await readJsonResponse(startRes, 'OpenAI Video', key);
    if (!job.id) throw new Error('OpenAI Video did not return a video job id.');

    let delay = pollInitialMs;
    while (job.status && !['completed', 'failed', 'cancelled'].includes(String(job.status).toLowerCase())) {
      if (signal?.aborted) throw makeAbortError();
      if (Date.now() >= deadline) {
        throw new Error(`OpenAI Video timed out after ${Math.max(1, Math.round(timeoutMs / 1000))}s.`);
      }
      const waitMs = Math.min(delay, Math.max(0, deadline - Date.now()));
      await abortableSleep(waitMs, signal);
      delay = Math.min(pollMaxMs, Math.max(pollInitialMs, Math.round(delay * 1.5)));
      const pollRes = await fetchWithTimeout(doFetch, `${base}/videos/${encodeURIComponent(job.id)}`, {
        method: 'GET', headers: authHeaders,
      }, remainingMs(), signal);
      job = await readJsonResponse(pollRes, 'OpenAI Video', key);
      if (!['completed', 'failed', 'cancelled'].includes(String(job.status || '').toLowerCase())) {
        const pct = Number.isFinite(Number(job.progress)) ? ` ${Math.round(Number(job.progress))}%` : '';
        const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        progress(`Waiting for OpenAI video…${pct} (${secs}s)`);
      }
    }

    const st = String(job.status || '').toLowerCase();
    if (st === 'failed' || st === 'cancelled') {
      const msg = sanitizeErrorMessage(job.error?.message || job.error?.code || `job ${st}`, key);
      throw new Error(`OpenAI Video ${st}: ${msg}`);
    }
    progress('Downloading generated video…');
    const dl = await fetchWithTimeout(doFetch, `${base}/videos/${encodeURIComponent(job.id)}/content`, {
      method: 'GET', headers: authHeaders,
    }, remainingMs(), signal);
    if (!dl.ok) throw new Error(`Failed to download OpenAI video (HTTP ${dl.status}).`);
    const mime = (dl.headers.get('content-type') || 'video/mp4').split(';')[0].trim() || 'video/mp4';
    const bytes = Buffer.from(await dl.arrayBuffer());
    if (!bytes.length) throw new Error('OpenAI Video finished with an empty video file.');
    return {
      bytes, mime, ext: mime === 'video/webm' ? 'webm' : 'mp4',
      width, height,
      duration: Number(job.seconds || seconds || args.duration) || 4,
      provider: 'openai', model: resolvedModel, size,
    };
  }

  throw new Error(`Unsupported AI video provider "${provider}".`);
}
