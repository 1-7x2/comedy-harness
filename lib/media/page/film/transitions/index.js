// The transition and effect library (lib/media/page/film/transitions). One file per class of transition (blends,
// wipes, kinetic, dve, ...); each exports `transitions` (and may export `effects`), a list of definitions:
//
//   { name: 'dissolve',                 // what the scene code writes: transition: 'dissolve' or { type: 'dissolve', ... }
//     aliases: { crossfade: {} },       // other names, each with option presets ({ 'wipe-left': { direction: 'left' } })
//     describe: 'one line for the docs',
//     duration: 0.6, ease: 'inOutSine', // defaults (the scene can change both)
//     options: { color: '#000000' },    // every option with its default: numbers, booleans, [x, y] (positions are
//                                       // fractions of the frame from the top left), colours ('#rrggbb'), names
//     enums: { shape: ['circle', 'star'] },  // a name option sent to GLSL as its index (a float)
//     glsl: `vec4 transition(vec2 uv) { ... }`,  // one pass: getFromColor(uv), getToColor(uv), progress (eased 0..1),
//                                       // ratio (width / height), resolution, time, and every option as a uniform
//     uniforms(options, T, THREE) { return { ... } },  // instead of the automatic option uniforms, when needed
//     create(T) { return { render(T) { ... }, dispose(T) { ... } } },  // many passes, geometry, state (see compositor.js)
//     history: 8,                       // how many past output frames T.history needs (temporal transitions)
//   }
//
// Effects are the same with `vec4 effect(vec2 uv)` and getColor(uv), progress (0..1 through the effect) and
// strength (0 → 1 → 0 over a timed effect, 1 for one that lasts). A transition used as an effect gets the frame as
// both its from and its to.
export const CLASSES = ['blends', 'wipes', 'kinetic', 'dve', 'optical', 'warp', 'glitch', 'content', 'stingers', 'depth', 'shatter', 'temporal', 'sims', 'npr', 'layout', 'spectral', 'looks'];

let loaded = null;

export async function loadLibrary() {
  if (loaded) return loaded;
  const transitions = new Map(); const effects = new Map(); const problems = [];
  const classes = [];
  for (const c of CLASSES) {
    let mod;
    try { mod = await import(`/page/film/transitions/${c}.js`); } catch (err) { if (!/Failed to fetch|404|Cannot find|error loading/i.test(String(err?.message))) problems.push(`${c}.js: ${String(err?.message || err).split('\n')[0]}`); continue; }
    classes.push(c);
    for (const def of mod.transitions || []) add(transitions, { class: c, ...def }, problems);
    for (const def of mod.effects || []) add(effects, { class: c, ...def, effect: true }, problems);
  }
  loaded = { transitions, effects, problems, classes, resolve, resolveEffect, list };
  return loaded;

  function add(map, def, probs) {
    if (!def.name || (!def.glsl && !def.create)) { probs.push(`${def.class}: a definition without a name or glsl/create`); return; }
    const entry = { def, preset: {} };
    for (const n of [def.name, ...Object.keys(def.aliases || {})]) {
      const key = norm(n);
      if (map.has(key)) { probs.push(`${def.class}: "${n}" is defined twice`); continue; }
      map.set(key, n === def.name ? entry : { def, preset: def.aliases[n] || {} });
    }
  }
  // 'dissolve' or { type: 'wipe', direction: 'left', duration: 0.8, ease: 'outCubic' } → what to run
  function resolve(spec, where = 'transition') {
    const o = typeof spec === 'string' ? { type: spec } : spec && typeof spec === 'object' ? { ...spec } : null;
    if (!o) return null;
    const type = String(o.type || o.name || '');
    const hit = transitions.get(norm(type));
    if (!hit) throw new Error(`Unknown ${where} "${type}". Some that exist: ${suggest(type, transitions)}.`);
    const { def, preset } = hit;
    const options = { ...(def.options || {}), ...preset };
    for (const [k, v] of Object.entries(o)) if (!['type', 'name', 'duration', 'ease', 'at'].includes(k)) options[k] = v;
    return { def, options, name: def.name, type, duration: Number(o.duration ?? preset.duration ?? def.duration ?? 0.6), ease: o.ease ?? preset.ease ?? def.ease ?? 'inOutSine' };
  }
  // an effect by name: an effect definition, else a transition run from the frame to itself
  function resolveEffect(spec) {
    const o = typeof spec === 'string' ? { type: spec } : spec && typeof spec === 'object' ? { ...spec } : null;
    if (!o) return null;
    const type = String(o.type || o.name || '');
    const hit = effects.get(norm(type));
    if (!hit) {
      if (transitions.has(norm(type))) { const r = resolve(o, 'effect'); return { ...r, asTransition: true, at: o.at, timed: o.duration != null || o.at != null, ease: o.ease ?? 'linear' }; }
      throw new Error(`Unknown effect "${type}". Some that exist: ${suggest(type, effects)}.`);
    }
    const { def, preset } = hit;
    const options = { ...(def.options || {}), ...preset };
    for (const [k, v] of Object.entries(o)) if (!['type', 'name', 'duration', 'ease', 'at'].includes(k)) options[k] = v;
    const timed = o.duration != null || (o.at != null && def.duration != null);
    return { def, options, name: def.name, type, at: o.at, timed, duration: Number(o.duration ?? def.duration ?? 0), ease: o.ease ?? def.ease ?? 'linear' };
  }
  function list() {
    const out = { transitions: {}, effects: {} };
    for (const [k, { def }] of transitions) if (norm(def.name) === k) (out.transitions[def.class] ||= []).push(def.name);
    for (const [k, { def }] of effects) if (norm(def.name) === k) (out.effects[def.class] ||= []).push(def.name);
    return out;
  }
}

const norm = (s) => String(s).toLowerCase().replace(/[\s_]+/g, '-');
function suggest(type, map) {
  const names = [...new Set([...map.values()].map((e) => e.def.name))];
  const t = norm(type);
  const close = names.filter((n) => n.includes(t) || t.includes(n) || n.split('-')[0] === t.split('-')[0]);
  return (close.length ? close : names).slice(0, 14).join(', ');
}
