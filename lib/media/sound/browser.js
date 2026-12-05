// Builds a single self-contained browser JS file from the pure engine sources.
// Zero duplication: reads theory.js, dsp.js, presets.js, and render.js directly.

import { readFileSync } from 'node:fs';

const PURE_MODULES = ['theory.js', 'dsp.js', 'presets.js', 'render.js'];

function loadStrippedEngineSource() {
  const parts = [];
  for (const file of PURE_MODULES) {
    const raw = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    // Strip relative ES module imports and leading export keywords so all 4 files share one IIFE scope.
    const stripped = raw
      .replace(/^import\s+[\s\S]*?from\s+['"]\.\/[^'"]+['"];?\r?\n?/gm, '')
      .replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, '');
    parts.push(`// --- ${file} ---\n${stripped.trim()}`);
  }
  return parts.join('\n\n');
}

const RUNTIME_WRAPPER = `
  let audioCtx = null;
  let unlockBound = false;
  const bufferCache = new Map();
  const MAX_CACHE_ENTRIES = 64;
  const activeSources = new Set();
  const variantCounters = new Map();

  function getContext() {
    if (audioCtx) return audioCtx;
    const Ctor = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext))
      || (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext));
    if (!Ctor) throw new Error('Web Audio API (AudioContext) is not available in this environment');
    audioCtx = new Ctor();
    bindUnlock();
    return audioCtx;
  }

  function bindUnlock() {
    if (unlockBound || typeof window === 'undefined') return;
    unlockBound = true;
    const unlock = () => {
      if (audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        audioCtx.resume().catch(() => {});
      }
      for (const ev of ['pointerdown', 'keydown', 'touchstart', 'click']) {
        window.removeEventListener(ev, unlock, true);
      }
    };
    for (const ev of ['pointerdown', 'keydown', 'touchstart', 'click']) {
      window.addEventListener(ev, unlock, true);
    }
  }

  function resolveInputSpec(nameOrSpec, overrides = {}) {
    let base;
    if (typeof nameOrSpec === 'string') {
      if (Object.prototype.hasOwnProperty.call(EMBEDDED_SOUNDS, nameOrSpec)) {
        const entry = EMBEDDED_SOUNDS[nameOrSpec];
        base = typeof entry === 'string' ? { preset: entry } : { ...entry };
      } else {
        base = { preset: nameOrSpec };
      }
    } else if (nameOrSpec && typeof nameOrSpec === 'object') {
      base = { ...nameOrSpec };
    } else {
      base = {};
    }
    if (overrides.pitch !== undefined && overrides.pitch !== 0) {
      base.pitch = (Number(base.pitch) || 0) + Number(overrides.pitch);
    }
    if (overrides.variation !== undefined) {
      base.variation = overrides.variation;
    }
    if (overrides.seed !== undefined) {
      base.seed = overrides.seed;
    }
    return base;
  }

  function toAudioBuffer(ctx, rendered) {
    const buf = ctx.createBuffer(2, rendered.left.length, rendered.sampleRate);
    if (typeof buf.copyToChannel === 'function') {
      buf.copyToChannel(rendered.left, 0);
      buf.copyToChannel(rendered.right, 1);
    } else {
      buf.getChannelData(0).set(rendered.left);
      buf.getChannelData(1).set(rendered.right);
    }
    return buf;
  }

  function renderToAudioBuffer(nameOrSpec, opts = {}) {
    const ctx = getContext();
    const spec = resolveInputSpec(nameOrSpec, opts);
    const hasExplicitSr = spec.sampleRate !== undefined || spec.sample_rate !== undefined;
    const ctxSr = ctx.sampleRate;
    const renderOpts = {};
    if (!hasExplicitSr && ALLOWED_SAMPLE_RATES.includes(ctxSr)) {
      renderOpts.sampleRate = ctxSr;
    }
    const rendered = renderSound(spec, renderOpts);
    return toAudioBuffer(ctx, rendered);
  }

  function cacheGetOrRender(key, nameOrSpec, opts) {
    if (bufferCache.has(key)) {
      const hit = bufferCache.get(key);
      // Refresh insertion order for simple LRU eviction.
      bufferCache.delete(key);
      bufferCache.set(key, hit);
      return hit;
    }
    const buf = renderToAudioBuffer(nameOrSpec, opts);
    if (bufferCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = bufferCache.keys().next().value;
      bufferCache.delete(oldest);
    }
    bufferCache.set(key, buf);
    return buf;
  }

  const ComedySound = {
    render(nameOrSpec, opts = {}) {
      return renderToAudioBuffer(nameOrSpec, opts);
    },

    renderRaw(nameOrSpec, opts = {}) {
      const spec = resolveInputSpec(nameOrSpec, opts);
      return renderSound(spec);
    },

    async play(nameOrSpec, opts = {}) {
      const ctx = getContext();
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try { await ctx.resume(); } catch (_) {}
      }
      const volume = clamp(Number(opts.volume ?? 1), 0, 4);
      const pitch = Number(opts.pitch ?? 0) || 0;
      const pan = clamp(Number(opts.pan ?? 0) || 0, -1, 1);
      const baseSpec = resolveInputSpec(nameOrSpec, { pitch, variation: opts.variation });
      const variation = clamp(Number(baseSpec.variation) || 0, 0, 1);

      // Cache a small pool of 4 variants when variation > 0 so repeated hits sound organic without unbounded rendering.
      const baseKey = typeof nameOrSpec === 'string'
        ? \`name:\${nameOrSpec}|p:\${pitch}|v:\${variation}\`
        : \`spec:\${JSON.stringify(baseSpec)}\`;
      let seed = baseSpec.seed ?? 1;
      let slot = 0;
      if (variation > 0) {
        slot = (variantCounters.get(baseKey) || 0) % 4;
        variantCounters.set(baseKey, slot + 1);
        seed = ((parseSeedValue(seed) ^ Math.imul(slot + 1, 2654435761)) >>> 0) || 1;
      }
      const cacheKey = \`\${baseKey}#\${slot}\`;
      const audioBuf = cacheGetOrRender(cacheKey, nameOrSpec, { pitch, variation: opts.variation, seed });

      const src = ctx.createBufferSource();
      src.buffer = audioBuf;

      let node = src;
      if (typeof ctx.createGain === 'function') {
        const g = ctx.createGain();
        if (g.gain) g.gain.value = volume;
        node.connect(g);
        node = g;
      }
      if (Math.abs(pan) > 1e-4 && typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        if (p.pan) p.pan.value = pan;
        node.connect(p);
        node = p;
      }
      node.connect(ctx.destination);

      activeSources.add(src);
      src.onended = () => { activeSources.delete(src); };
      src.start(0);
    },

    preload(...names) {
      const list = names.length === 0
        ? Object.keys(EMBEDDED_SOUNDS)
        : names.flat();
      const loaded = [];
      for (const item of list) {
        const key = typeof item === 'string' ? \`name:\${item}|p:0|v:0#0\` : \`spec:\${JSON.stringify(item)}#0\`;
        cacheGetOrRender(key, item, {});
        if (typeof item === 'string') loaded.push(item);
      }
      return loaded;
    },

    list() {
      return Object.keys(EMBEDDED_SOUNDS);
    },

    presets() {
      return listPresets();
    },

    stopAll() {
      for (const src of activeSources) {
        try { src.stop(); } catch (_) {}
        try { src.disconnect(); } catch (_) {}
      }
      activeSources.clear();
    },
  };

  return ComedySound;
`;

// Generates a single self-contained JS module (zero imports) exposing ComedySound.
export function buildBrowserModule({ sounds = {}, format = 'esm' } = {}) {
  const safeSounds = sounds && typeof sounds === 'object' && !Array.isArray(sounds) ? sounds : {};
  const engineSrc = loadStrippedEngineSource();
  // Escape closing script tags safely in case caller embeds the output inside an inline <script>.
  const embeddedJson = JSON.stringify(safeSounds, null, 2).replace(/<\/script/gi, '<\\/script');

  const body = [
    '// Self-contained ComedySound browser audio engine (generated, zero dependencies).',
    'const ComedySound = (() => {',
    engineSrc,
    '',
    `const EMBEDDED_SOUNDS = ${embeddedJson};`,
    RUNTIME_WRAPPER,
    '})();',
    '',
  ].join('\n');

  if (format === 'global') {
    return `${body}if (typeof window !== 'undefined') window.ComedySound = ComedySound;\nglobalThis.ComedySound = ComedySound;\n`;
  }
  return `${body}export default ComedySound;\n`;
}
