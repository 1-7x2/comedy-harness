// Builds a single self-contained browser JS file from the pure engine sources.
// Zero duplication: reads the pure engine files (PURE_MODULES) directly, in dependency order.

import { readFileSync } from 'node:fs';
import { checkSoundSpec } from './render.js';

const PURE_MODULES = ['theory.js', 'dsp.js', 'models.js', 'instruments.js', 'space.js', 'materials.js', 'presets.js', 'render.js'];

// The bigger engines and what stands in for each when no embedded sound uses it. The stand-ins answer the way the
// real engine would for a sound that does not use it (no modelled instrument, space, material or character), so the
// rest renders sample for sample the same.
const OPTIONAL_ENGINES = {
  models: {
    files: ['models.js', 'instruments.js'],
    stub: 'class ModelSynth { noteOn() {} noteOff() {} activeVoices() { return 0; } processStereoAdd() {} }\n'
      + 'function resolveModelInstrument() { return null; }\n'
      + 'const MODEL_INSTRUMENTS = {}; const MODEL_FAMILIES = {}; const ARTICULATIONS = {}; const TUNINGS = {};',
  },
  space: {
    files: ['space.js'],
    stub: 'const SPACE_KINDS = {}; const SPACE_ALIASES = {};\n'
      + 'function applySpace() {} function rotarySpeaker() {} function pitchShift() {} function formantShift() {}',
  },
  materials: {
    files: ['materials.js'],
    stub: 'const MATERIALS = {}; const CHARACTERS = {}; const SOUND_RECIPES = {};\n'
      + 'function renderMaterialLayer() { return null; } function characterEffects() { return null; }',
  },
};
const SPACE_EFFECTS = new Set(['space', 'rotary', 'pitch_shift', 'formant_shift']);

// Which optional engines the sounds need: modelled instruments, spaces and pitch effects, materials and characters.
function enginesNeeded(sounds) {
  const need = { models: false, space: false, materials: false };
  const fx = (list) => { for (const e of list || []) if (SPACE_EFFECTS.has(e.type)) need.space = true; };
  const visit = (raw, depth) => {
    if (depth > 4 || raw === undefined || raw === null) return;
    const src = typeof raw === 'string' ? { preset: raw } : raw;
    if (typeof src !== 'object') return;
    if (/"characters?"\s*:/i.test(JSON.stringify(src))) need.materials = true; // characters are looked up while parsing
    const { spec } = checkSoundSpec(src);
    fx(spec.effects);
    for (const l of spec.layers) { if (l.material) need.materials = true; fx(l.effects); }
    for (const t of spec.tracks) { if (t.instrument?.engine === 'model') need.models = true; fx(t.effects); }
    for (const item of spec.sequence) visit(item.sound, depth + 1);
  };
  for (const sp of Object.values(sounds)) visit(sp, 0);
  return need;
}

function loadStrippedEngineSource(need = { models: true, space: true, materials: true }) {
  const parts = [];
  const skip = new Map();
  for (const [name, eng] of Object.entries(OPTIONAL_ENGINES)) if (!need[name]) eng.files.forEach((file, i) => skip.set(file, i === 0 ? `// --- ${name} engine not used by these sounds ---\n${eng.stub}` : null));
  for (const file of PURE_MODULES) {
    if (skip.has(file)) { if (skip.get(file)) parts.push(skip.get(file)); continue; }
    const raw = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    // Strip relative ES module imports and leading export keywords so all the files share one IIFE scope.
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
    const remove = () => {
      for (const ev of ['pointerdown', 'keydown', 'touchstart', 'click']) {
        window.removeEventListener(ev, unlock, true);
      }
    };
    const unlock = () => {
      if (!audioCtx || audioCtx.state === 'running') { remove(); return; }
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        audioCtx.resume().then(() => { if (audioCtx && audioCtx.state === 'running') remove(); }).catch(() => {});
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
      const p = Number(overrides.pitch);
      if (Number.isFinite(p)) {
        const bp = Number(base.pitch);
        base.pitch = (Number.isFinite(bp) ? bp : 0) + p;
      }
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

  function variantSlotSeed(baseSeed, slot, variation) {
    if (variation <= 0) return baseSeed;
    return ((parseSeedValue(baseSeed) ^ Math.imul(slot + 1, 2654435761)) >>> 0) || 1;
  }

  function variantBaseKey(nameOrSpec, baseSpec, pitch, variation) {
    return typeof nameOrSpec === 'string'
      ? \`name:\${nameOrSpec}|p:\${pitch}|v:\${variation}\`
      : \`spec:\${JSON.stringify(baseSpec)}\`;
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
      const volRaw = Number(opts.volume ?? 1);
      const volume = Number.isFinite(volRaw) ? clamp(volRaw, 0, 4) : 1;
      const pitchRaw = Number(opts.pitch ?? 0);
      const pitch = Number.isFinite(pitchRaw) ? clamp(pitchRaw, -36, 36) : 0;
      const panRaw = Number(opts.pan ?? 0);
      const pan = Number.isFinite(panRaw) ? clamp(panRaw, -1, 1) : 0;
      const baseSpec = resolveInputSpec(nameOrSpec, { pitch, variation: opts.variation });
      const varRaw = Number(baseSpec.variation);
      const variation = Number.isFinite(varRaw) ? clamp(varRaw, 0, 1) : 0;

      // Cache a small pool of 4 variants when variation > 0 so repeated hits sound organic without unbounded rendering.
      const baseKey = variantBaseKey(nameOrSpec, baseSpec, pitch, variation);
      let slot = 0;
      if (variation > 0) {
        slot = (variantCounters.get(baseKey) || 0) % 4;
        variantCounters.set(baseKey, slot + 1);
      }
      const seed = variantSlotSeed(baseSpec.seed ?? 1, slot, variation);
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
        const baseSpec = resolveInputSpec(item, {});
        const varRaw = Number(baseSpec.variation);
        const variation = Number.isFinite(varRaw) ? clamp(varRaw, 0, 1) : 0;
        const baseKey = variantBaseKey(item, baseSpec, 0, variation);
        const seed = variantSlotSeed(baseSpec.seed ?? 1, 0, variation);
        cacheGetOrRender(\`\${baseKey}#0\`, item, { seed });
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

// Generates a single self-contained JS module (zero imports) exposing ComedySound. Only the engines the sounds use
// are included (full: true includes every one, for an app that makes new specs at run time).
export function buildBrowserModule({ sounds = {}, format = 'esm', full = false } = {}) {
  const safeSounds = sounds && typeof sounds === 'object' && !Array.isArray(sounds) ? sounds : {};
  const engineSrc = loadStrippedEngineSource(full ? undefined : enginesNeeded(safeSounds));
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
