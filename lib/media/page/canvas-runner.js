// In-page driver for canvas mode video rendering.
import { seededRandom, EASE, createVideoEncoderSession } from '/page/encode.js';

function formatErrorWithLine(err) {
  const msg = String(err?.message || err || 'Unknown scene error');
  const stack = String(err?.stack || '');
  const m = /\/scene\.js:(\d+)(?::(\d+))?/.exec(stack);
  if (m && !/line\s+\d+/i.test(msg)) {
    return `${msg} (at line ${m[1]})`;
  }
  return msg;
}

let session = null;
let scene = null;
let canvas = null;
let ctx = null;
let cfg = null;
let prng = null;

globalThis.__comedyCanvasInit = async (opts) => {
  cfg = opts;
  prng = seededRandom(0x12345678);
  Math.random = prng;

  scene = globalThis.__comedyScene;
  if (!scene || typeof scene.draw !== 'function') {
    throw new Error('Scene code must define function draw(ctx, t, info).');
  }

  const kind = scene.CONTEXT || '2d';
  if (kind !== '2d' && kind !== 'webgl' && kind !== 'webgl2') {
    throw new Error(`Unsupported CONTEXT "${kind}". Expected "2d", "webgl", or "webgl2".`);
  }

  canvas = document.getElementById('c');
  canvas.width = cfg.width;
  canvas.height = cfg.height;
  ctx = kind === '2d'
    ? canvas.getContext('2d')
    : canvas.getContext(kind, { preserveDrawingBuffer: true, alpha: true, antialias: true });
  if (!ctx) {
    throw new Error(`Failed to acquire "${kind}" canvas context.`);
  }

  if (typeof scene.setup === 'function') {
    const setupInfo = {
      canvas,
      width: cfg.width,
      height: cfg.height,
      fps: cfg.fps,
      duration: cfg.duration,
      frame: 0,
      frames: cfg.frames,
      progress: 0,
      random: prng,
      ease: EASE,
    };
    try {
      await scene.setup(setupInfo);
    } catch (err) {
      throw new Error(formatErrorWithLine(err));
    }
  }

  session = await createVideoEncoderSession(cfg);
  return true;
};

globalThis.__comedyCanvasStep = async (i) => {
  const t = i / cfg.fps;
  const info = {
    canvas,
    width: cfg.width,
    height: cfg.height,
    fps: cfg.fps,
    duration: cfg.duration,
    frame: i,
    frames: cfg.frames,
    progress: cfg.frames > 1 ? i / (cfg.frames - 1) : 0,
    random: prng,
    ease: EASE,
  };
  try {
    await scene.draw(ctx, t, info);
  } catch (err) {
    throw new Error(formatErrorWithLine(err));
  }
  await session.addFrame(i, canvas);
};

globalThis.__comedyCanvasFinish = async () => session.finish();
