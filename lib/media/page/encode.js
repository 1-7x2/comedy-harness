// Shared in-page WebCodecs + muxer + GIF encoder + poster/contact-sheet generator.
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from '/lib/mp4-muxer.mjs';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from '/lib/webm-muxer.mjs';
import { encodeGif } from '/lib/gif.js';

const SAMPLE_RATE = 48000;
const outputs = [];

export function seededRandom(initialSeed = 0x12345678) {
  let seed = initialSeed | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const EASE = {
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
  outBounce: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) { const u = t - 1.5 / d1; return n1 * u * u + 0.75; }
    if (t < 2.5 / d1) { const u = t - 2.25 / d1; return n1 * u * u + 0.9375; }
    const u = t - 2.625 / d1;
    return n1 * u * u + 0.984375;
  },
};

function uint8ToBase64(u8) {
  if (typeof u8.toBase64 === 'function') return u8.toBase64();
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < u8.length; i += step) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + step));
  }
  return btoa(bin);
}

export function base64ToUint8(b64) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(b64);
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

// Keeps bytes for Node to read (a picture, a model file): returns their id for __comedyReadChunk.
export function keepOutput(bytes) {
  return outputs.push(bytes) - 1;
}

// Node reads finished binary buffers in small slices to avoid giant JSON messages over CDP.
globalThis.__comedyReadChunk = (id, offset, length) => {
  const buf = outputs[id];
  if (!buf) throw new Error(`Missing output buffer ${id}`);
  return uint8ToBase64(buf.subarray(offset, offset + length));
};

async function canvasToPngBytes(canvas) {
  const blob = await new Promise((res, rej) => {
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('Failed to encode PNG frame'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

// Can the browser encode this? Asked with a time limit: the system's own encoder can stop answering. On a virtual Mac (all of
// GitHub's are) it does when the browser's graphics part stops in the middle of a video: macOS's encoder then waits in Apple's
// driver for the computer the Mac runs on, can't end, and no program on that Mac gets a video from it any more, with or without a
// browser (measured on 2026-12-28; a real Mac doesn't have that driver). Once it is late, only the browser's own encoders are asked.
const LATE_MS = 6000; // (the first question to a graphics card takes up to 3 seconds on an ordinary PC)
const encoders = { system: true };
async function canEncode(Encoder, config) {
  const system = config.hardwareAcceleration === 'prefer-hardware'; if (system && !encoders.system) return false;
  let timer; const late = new Promise((r) => { timer = setTimeout(() => r('late'), LATE_MS); });
  const res = await Promise.race([Encoder.isConfigSupported(config).catch(() => null), late]); clearTimeout(timer);
  if (res === 'late' && system) encoders.system = false;
  return res !== 'late' && !!res?.supported;
}

async function pickVideoCodec({ format, width, height, fps, videoBitrate, warnings }) {
  if (format === 'mp4') {
    const h264 = width * height > 1920 * 1088
      ? ['avc1.640033', 'avc1.4d0033', 'avc1.42e033', 'avc1.640028', 'avc1.4d0028', 'avc1.42e01f']
      : ['avc1.640028', 'avc1.4d0028', 'avc1.42e01f', 'avc1.640033', 'avc1.4d0033', 'avc1.42e033'];
    for (const codec of h264) {
      for (const hardwareAcceleration of ['prefer-hardware', 'prefer-software']) {
        const config = { codec, width, height, bitrate: videoBitrate, framerate: fps, hardwareAcceleration };
        if (await canEncode(VideoEncoder, config)) return { format: 'mp4', config };
      }
    }
    warnings.push(`H.264/MP4 is unsupported at ${width}x${height}; falling back to WebM.`);
  }

  const webmCodecs = ['vp09.00.41.08', 'vp09.00.40.08', 'vp09.00.10.08', 'vp8'];
  for (const codec of webmCodecs) {
    for (const hardwareAcceleration of ['prefer-hardware', 'prefer-software']) {
      const config = { codec, width, height, bitrate: videoBitrate, framerate: fps, hardwareAcceleration };
      if (await canEncode(VideoEncoder, config)) return { format: 'webm', config };
    }
  }
  throw new Error(`This browser cannot encode MP4 or WebM video at ${width}x${height}.`);
}

// In that state AAC says yes and then never comes, too: so a moment of silence is made first.
async function reallyMakes(config) {
  let timer; const late = new Promise((r) => { timer = setTimeout(() => r(false), LATE_MS); });
  const enc = new AudioEncoder({ output: () => {}, error: () => {} });
  try {
    enc.configure(config);
    const data = new AudioData({ format: 'f32-planar', sampleRate: SAMPLE_RATE, numberOfFrames: 4800, numberOfChannels: 2, timestamp: 0, data: new Float32Array(9600) });
    enc.encode(data); data.close();
    return await Promise.race([enc.flush().then(() => true, () => false), late]);
  } catch { return false; } finally { clearTimeout(timer); if (enc.state !== 'closed') enc.close(); }
}
async function pickAudioCodec(format, audioBitrate) {
  if (typeof AudioEncoder === 'undefined') return null;
  // An MP4 has AAC sound. Chrome and Chromium on Linux can't make that, and the video came out silent: there it is Opus, which
  // an MP4 may hold too.
  for (const codec of format === 'mp4' ? ['mp4a.40.2', 'opus'] : ['opus']) {
    const config = { codec, sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: audioBitrate };
    if (await canEncode(AudioEncoder, config) && (encoders.system || codec === 'opus' || await reallyMakes(config))) return config;
  }
  return null;
}

async function fetchAudioPcm(audioChunks, audioLength) {
  const parts = [];
  let totalBytes = 0;
  for (let i = 0; i < audioChunks; i++) {
    const resp = await fetch(`/__audio/${i}`);
    if (!resp.ok) throw new Error(`Failed to load audio chunk ${i}`);
    const ab = await resp.arrayBuffer();
    parts.push(new Uint8Array(ab));
    totalBytes += ab.byteLength;
  }
  const merged = new Uint8Array(totalBytes);
  let off = 0;
  for (const p of parts) {
    merged.set(p, off);
    off += p.byteLength;
  }
  const floats = new Float32Array(merged.buffer, merged.byteOffset, Math.floor(merged.byteLength / 4));
  return {
    left: floats.subarray(0, audioLength),
    right: floats.subarray(audioLength, audioLength * 2),
  };
}

async function encodeAudio(pcm, encoder, getFailure) {
  const chunkFrames = 4800;
  const total = pcm.left.length;
  for (let i = 0; i < total; i += chunkFrames) {
    const err = getFailure();
    if (err) throw err;
    const n = Math.min(chunkFrames, total - i);
    const planar = new Float32Array(n * 2);
    planar.set(pcm.left.subarray(i, i + n), 0);
    planar.set(pcm.right.subarray(i, i + n), n);
    const data = new AudioData({
      format: 'f32-planar',
      sampleRate: SAMPLE_RATE,
      numberOfFrames: n,
      numberOfChannels: 2,
      timestamp: Math.round((i / SAMPLE_RATE) * 1e6),
      data: planar,
    });
    encoder.encode(data);
    data.close();
    while (encoder.encodeQueueSize > 20 && !getFailure() && encoder.state !== 'closed') await new Promise((r) => setTimeout(r, 1));
  }
}

export async function createVideoEncoderSession(opts) {
  const { width, height, fps, frames, format, videoBitrate, audioBitrate = 192000, hasAudio, audioChunks, audioLength } = opts;
  const warnings = [];
  let actualFormat = format;
  let vconf = null;
  let aconf = null;
  let muxer = null;
  let target = null;
  let venc = null;
  let aenc = null;
  let failure = null;
  let gifFrames = null;
  let gifReadCanvas = null;
  let gifReadCtx = null;

  if (format === 'gif') {
    if (hasAudio) warnings.push('GIF format does not support audio; audio track omitted.');
    gifFrames = [];
    gifReadCanvas = document.createElement('canvas');
    gifReadCanvas.width = width;
    gifReadCanvas.height = height;
    gifReadCtx = gifReadCanvas.getContext('2d', { willReadFrequently: true });
  } else {
    if (typeof VideoEncoder === 'undefined') {
      throw new Error('WebCodecs VideoEncoder is unavailable in this browser context.');
    }
    const picked = await pickVideoCodec({ format, width, height, fps, videoBitrate, warnings });
    actualFormat = picked.format;
    vconf = picked.config;

    if (hasAudio) {
      aconf = await pickAudioCodec(actualFormat, audioBitrate);
      if (!aconf) warnings.push(`Audio encoder for ${actualFormat.toUpperCase()} is unavailable; output will be silent.`);
    }

    target = actualFormat === 'mp4' ? new Mp4Target() : new WebmTarget();
    muxer = actualFormat === 'mp4'
      ? new Mp4Muxer({
        target,
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset',
        video: { codec: 'avc', width, height, frameRate: fps },
        ...(aconf ? { audio: { codec: aconf.codec === 'opus' ? 'opus' : 'aac', numberOfChannels: 2, sampleRate: SAMPLE_RATE } } : {}),
      })
      : new WebmMuxer({
        target,
        firstTimestampBehavior: 'offset',
        video: { codec: vconf.codec.startsWith('vp8') ? 'V_VP8' : 'V_VP9', width, height, frameRate: fps },
        ...(aconf ? { audio: { codec: 'A_OPUS', numberOfChannels: 2, sampleRate: SAMPLE_RATE } } : {}),
      });

    const onError = (e) => { failure = e instanceof Error ? e : new Error(String(e?.message || e)); };
    venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: onError });
    venc.configure(vconf);

    if (aconf) {
      aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: onError });
      aenc.configure(aconf);
      const pcm = await fetchAudioPcm(audioChunks, audioLength);
      await encodeAudio(pcm, aenc, () => failure);
    }
  }

  // Poster at 1/3 duration + 3x3 contact sheet (total width <= 1200 px) captured during the encode pass.
  const posterIndex = Math.min(frames - 1, Math.floor(frames / 3));
  const posterCanvas = document.createElement('canvas');
  posterCanvas.width = width;
  posterCanvas.height = height;
  const posterCtx = posterCanvas.getContext('2d');

  const cols = 3;
  const rows = 3;
  const pad = 8;
  const cellW = Math.max(1, Math.min(width, Math.floor((1200 - pad * (cols + 1)) / cols)));
  const cellH = Math.max(1, Math.round((cellW * height) / width));
  const sheetW = pad + cols * (cellW + pad);
  const sheetH = pad + rows * (cellH + pad);
  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = sheetW;
  sheetCanvas.height = sheetH;
  const sheetCtx = sheetCanvas.getContext('2d');
  sheetCtx.fillStyle = '#111318';
  sheetCtx.fillRect(0, 0, sheetW, sheetH);

  // which frame each of the 9 cells shows: evenly spaced, or opts.sheet = [{ frame, label }] (the moments that matter)
  const sheetMap = new Map();
  const sheetLabels = new Map();
  const chosen = Array.isArray(opts.sheet) && opts.sheet.length ? opts.sheet.slice(0, 9) : null;
  for (let k = 0; k < (chosen ? chosen.length : 9); k++) {
    const idx = chosen ? Math.max(0, Math.min(frames - 1, Math.round(Number(chosen[k].frame) || 0))) : frames === 1 ? 0 : Math.round((k * (frames - 1)) / 8);
    if (chosen?.[k]?.label) sheetLabels.set(k, String(chosen[k].label).slice(0, 40));
    if (!sheetMap.has(idx)) sheetMap.set(idx, []);
    sheetMap.get(idx).push(k);
  }

  const keyEvery = Math.max(1, Math.round(fps * 2));

  async function addFrame(i, source) {
    if (i === posterIndex) {
      posterCtx.clearRect(0, 0, width, height);
      posterCtx.drawImage(source, 0, 0, width, height);
    }

    const cells = sheetMap.get(i);
    if (cells) {
      const fontSize = Math.max(10, Math.min(16, Math.round(cellH * 0.1)));
      sheetCtx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Consolas, monospace`;
      for (const k of cells) {
        const label = sheetLabels.get(k) || `${(i / fps).toFixed(2)}s`;
        const textW = Math.ceil(sheetCtx.measureText(label).width);
        const cx = pad + (k % cols) * (cellW + pad);
        const cy = pad + Math.floor(k / cols) * (cellH + pad);
        sheetCtx.drawImage(source, cx, cy, cellW, cellH);
        const boxW = Math.min(cellW, textW + 10);
        const boxH = fontSize + 8;
        sheetCtx.fillStyle = 'rgba(0, 0, 0, 0.72)';
        sheetCtx.fillRect(cx + 4, cy + 4, boxW, boxH);
        sheetCtx.fillStyle = '#ffffff';
        sheetCtx.textBaseline = 'top';
        sheetCtx.fillText(label, cx + 9, cy + 8);
      }
    }

    if (actualFormat === 'gif') {
      gifReadCtx.clearRect(0, 0, width, height);
      gifReadCtx.drawImage(source, 0, 0, width, height);
      gifFrames.push(gifReadCtx.getImageData(0, 0, width, height).data);
      return;
    }

    if (failure) throw failure;
    const vf = new VideoFrame(source, {
      timestamp: Math.round((i / fps) * 1e6),
      duration: Math.round(1e6 / fps),
    });
    venc.encode(vf, { keyFrame: i % keyEvery === 0 });
    vf.close();
    while (venc.encodeQueueSize > 8 && !failure && venc.state !== 'closed') await new Promise((r) => setTimeout(r, 2));
    if (failure) throw failure;
  }

  async function finish() {
    let videoBytes;
    try {
      if (actualFormat === 'gif') {
        videoBytes = encodeGif(gifFrames, { width, height, fps, dither: true });
        gifFrames.length = 0;
      } else {
        await venc.flush();
        if (aenc) await aenc.flush();
        if (failure) throw failure;
        muxer.finalize();
        videoBytes = new Uint8Array(target.buffer);
      }
    } finally {
      if (venc && venc.state !== 'closed') venc.close();
      if (aenc && aenc.state !== 'closed') aenc.close();
    }

    const posterBytes = await canvasToPngBytes(posterCanvas);
    const sheetBytes = await canvasToPngBytes(sheetCanvas);

    const videoId = outputs.push(videoBytes) - 1;
    const posterId = outputs.push(posterBytes) - 1;
    const sheetId = outputs.push(sheetBytes) - 1;

    return {
      ext: actualFormat,
      mime: actualFormat === 'mp4' ? 'video/mp4' : actualFormat === 'webm' ? 'video/webm' : 'image/gif',
      videoCodec: actualFormat === 'gif' ? 'gif' : vconf.codec,
      audioCodec: aconf ? aconf.codec : 'none',
      warnings,
      video: { id: videoId, length: videoBytes.byteLength },
      poster: { id: posterId, length: posterBytes.byteLength },
      sheet: { id: sheetId, length: sheetBytes.byteLength },
    };
  }

  return { addFrame, finish };
}
