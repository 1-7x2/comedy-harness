// The camera rig (info.rig, lib/media/page/film): the same calls move, shake and punch a 2D canvas scene's view and a
// 3D scene's camera. Every value is a pure function of the time, so a frame can be drawn again at any moment (motion
// blur samples between frames) and gives the same picture.
import { EASE } from '/page/encode.js';

// ---- easing: a name, [x1, y1, x2, y2] (a CSS cubic-bezier) or a function of 0..1
const cubicBezier = (x1, y1, x2, y2) => (x) => {
  if (x <= 0) return 0; if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 8; i++) { const cx = 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3 - x; const d = 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t; if (Math.abs(d) < 1e-6) break; t = Math.min(1, Math.max(0, t - cx / d)); }
  return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
};
const EASES = {
  linear: (t) => t, none: (t) => t, hold: (t) => (t >= 1 ? 1 : 0), step: (t) => (t >= 1 ? 1 : 0),
  in: EASE.in, out: EASE.out, inOut: EASE.inOut, smooth: (t) => t * t * (3 - 2 * t),
  inQuad: (t) => t * t, outQuad: (t) => 1 - (1 - t) ** 2, inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  inCubic: EASE.in, outCubic: EASE.out, inOutCubic: EASE.inOut,
  inQuart: (t) => t ** 4, outQuart: (t) => 1 - (1 - t) ** 4, inOutQuart: (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2),
  inSine: (t) => 1 - Math.cos((t * Math.PI) / 2), outSine: (t) => Math.sin((t * Math.PI) / 2), inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  inExpo: (t) => (t <= 0 ? 0 : 2 ** (10 * t - 10)), outExpo: (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  inOutExpo: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2),
  inBack: (t) => 2.70158 * t ** 3 - 1.70158 * t * t, outBack: EASE.outBack,
  inOutBack: (t) => { const c = 1.70158 * 1.525; return t < 0.5 ? ((2 * t) ** 2 * ((c + 1) * 2 * t - c)) / 2 : ((2 * t - 2) ** 2 * ((c + 1) * (t * 2 - 2) + c) + 2) / 2; },
  outElastic: EASE.outElastic, outBounce: EASE.outBounce,
  whip: cubicBezier(0.7, 0, 0.2, 1), snap: cubicBezier(0.9, 0, 0.1, 1),
};
for (const k of Object.keys(EASES)) EASES[k.toLowerCase()] = EASES[k];
Object.assign(EASES, { 'ease-in': EASES.in, 'ease-out': EASES.out, 'ease-in-out': EASES.inOut, ease: cubicBezier(0.25, 0.1, 0.25, 1) });

export function easeFn(e, fallback = 'inOut') {
  if (typeof e === 'function') return e;
  if (Array.isArray(e) && e.length === 4) return cubicBezier(...e.map(Number));
  if (typeof e === 'string') {
    if (Object.hasOwn(EASES, e)) return EASES[e];
    const norm = e.replace(/[-_\s]/g, '').toLowerCase();
    if (Object.hasOwn(EASES, norm)) return EASES[norm];
  }
  return Object.hasOwn(EASES, fallback) ? EASES[fallback] : EASES.inOut;
}
export const EASE_NAMES = Object.keys(EASES).filter((k) => /[A-Z]/.test(k) || ['linear', 'hold', 'in', 'out', 'smooth', 'whip', 'snap'].includes(k));

// ---- smooth noise, -1..1, different for every seed (a value noise with a smooth curve between random points)
const hash = (n) => { let x = Math.imul(n | 0, 0x27d4eb2d) ^ 0x165667b1; x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
export function noise1(seed, x) {
  const i = Math.floor(x); const f = x - i; const u = f * f * f * (f * (f * 6 - 15) + 10);
  const a = hash(seed * 7919 + i) * 2 - 1; const b = hash(seed * 7919 + i + 1) * 2 - 1;
  return a + (b - a) * u;
}
const wobble = (seed, x) => (noise1(seed, x) * 0.7 + noise1(seed + 101, x * 2.13) * 0.3) / 0.85;

const num = (v, d) => (v == null || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const vec3 = (v) => (Array.isArray(v) ? [num(v[0], 0), num(v[1], 0), num(v[2], 0)] : v && typeof v === 'object' ? [num(v.x, 0), num(v.y, 0), num(v.z, 0)] : null);
const vec2 = (v) => (Array.isArray(v) ? [num(v[0], 0), num(v[1], 0)] : v && typeof v === 'object' ? [num(v.x, 0), num(v.y, 0)] : null);
const lerp = (a, b, t) => a + (b - a) * t;
const lerpArr = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));

// Key frames → a value at any time for each property: keys are {at, ease, ...props}; a property missing from a key
// is carried between the keys that have it. ease is how the move arrives at that key.
function tracks(keys, kinds) {
  const out = {};
  for (const k of keys) {
    for (const [prop, kind] of Object.entries(kinds)) {
      if (k[prop] == null) continue;
      const v = kind === 3 ? vec3(k[prop]) : kind === 2 ? vec2(k[prop]) : num(k[prop], null);
      if (v == null) continue;
      (out[prop] ||= []).push({ at: num(k.at, 0), v, ease: easeFn(k.ease, 'inOutCubic') });
    }
  }
  for (const list of Object.values(out)) list.sort((a, b) => a.at - b.at);
  return out;
}
function sample(list, t) {
  if (!list?.length) return null;
  if (!Number.isFinite(t) || t <= list[0].at) return list[0].v;
  const last = list[list.length - 1];
  if (t >= last.at) return last.v;
  let i = 1; while (list[i].at < t) i++;
  const a = list[i - 1]; const b = list[i];
  const u = b.ease((t - a.at) / Math.max(1e-6, b.at - a.at));
  return Array.isArray(a.v) ? lerpArr(a.v, b.v, u) : lerp(a.v, b.v, u);
}

// What all rigs share: shakes, handheld drift, punches, follows. Each returns offsets at time t.
function common(opts) {
  const shakes = []; const punches = []; const drifts = []; const seen = new Set();
  let seed = 11;
  const once = (kind, o) => { const key = `${kind}:${JSON.stringify(o, (k, v) => (typeof v === 'function' ? String(v) : v))}`; if (seen.has(key)) return false; seen.add(key); return true; };
  const api = {
    // a jolt: strength 0..1 (0.3 a bump, 0.6 a hit, 1 an explosion), fading over duration seconds
    shake(o = {}) {
      if (typeof o === 'number') o = { at: o };
      if (!once('shake', o)) return api;
      shakes.push({ at: num(o.at, 0), strength: Math.max(0, num(o.strength ?? o.amount, 0.5)), duration: Math.max(0.05, num(o.duration, 0.5)), frequency: num(o.frequency, 14), rotation: o.rotation !== false, seed: seed++ });
      return api;
    },
    // a hand-held camera's constant, slow drift (amount 0.1 calm .. 1 running), from..to seconds
    handheld(amount = 0.3, o = {}) {
      if (typeof amount === 'object') { o = amount; amount = o.amount ?? 0.3; }
      if (!once('handheld', { amount, ...o })) return api;
      drifts.push({ amount: num(amount, 0.3), frequency: num(o.frequency, 0.6), from: num(o.from, -Infinity), to: num(o.to, Infinity), seed: seed++ });
      return api;
    },
    // a quick zoom-in that springs back: a beat, a hit, a punchline
    punch(o = {}) {
      if (typeof o === 'number') o = { at: o };
      if (!once('punch', o)) return api;
      punches.push({ at: num(o.at, 0), zoom: num(o.zoom ?? o.amount, 1.12), duration: Math.max(0.05, num(o.duration, 0.35)) });
      return api;
    },
  };
  // shake: x, y (-1..1 scaled by intensity), roll (-1..1), and the largest the shake can be now (to keep edges hidden)
  const shakeAt = (t) => {
    if (!Number.isFinite(t)) return { x: 0, y: 0, r: 0, bound: 0 };
    let x = 0; let y = 0; let r = 0; let bound = 0;
    for (const s of shakes) {
      const u = (t - s.at) / s.duration;
      if (u < 0 || u > 1) continue;
      const trauma = s.strength * (1 - u); const k = trauma * trauma * Math.min(1, (t - s.at) * 60 + 0.25);
      const f = (t - s.at) * s.frequency;
      x += k * wobble(s.seed, f); y += k * wobble(s.seed + 17, f + 31.7); if (s.rotation) r += k * wobble(s.seed + 33, f + 63.1);
      bound += s.strength * s.strength * (1 - Math.max(0, u - 0.05));
    }
    for (const d of drifts) {
      if (t < d.from || t > d.to) continue;
      const f = t * d.frequency; const k = d.amount * 0.35;
      x += k * wobble(d.seed, f); y += k * wobble(d.seed + 17, f + 31.7); r += k * 0.5 * wobble(d.seed + 33, f + 63.1);
      bound += k;
    }
    return { x, y, r, bound };
  };
  const punchAt = (t) => {
    if (!Number.isFinite(t)) return 1;
    let z = 1;
    for (const p of punches) {
      const u = (t - p.at) / p.duration;
      if (u < 0 || u > 1) continue;
      const a = 0.18; const env = u < a ? EASES.outQuad(u / a) : 1 - EASES.inOutSine((u - a) / (1 - a));
      z *= 1 + (p.zoom - 1) * env;
    }
    return z;
  };
  const busy = () => shakes.length + punches.length + drifts.length > 0;
  // the moments worth a look on the contact sheet
  api.hits = () => [...shakes.map((s) => ({ at: s.at, kind: 'shake' })), ...punches.map((p) => ({ at: p.at + p.duration * 0.18, kind: 'punch' }))];
  // keys added by rig.move: the same list again (move called in draw or update every frame) is added once
  const moves = new Set();
  api.addKeys = (list) => { const j = JSON.stringify(list); if (moves.has(j)) return false; moves.add(j); return true; };
  return { api, shakeAt, punchAt, busy, opts };
}

// A smoothed follow: the target's path through a critically damped spring (no overshoot), as the convolution of the
// path with the spring's response, so it needs no state. lag = seconds it trails behind.
function follower(getter, lag, start = 0) {
  const w = 2 / Math.max(0.02, lag); const span = 8 / w; const n = 24;
  return (t) => {
    const now = Number.isFinite(t) ? t : start;
    let sum = null; let total = 0;
    for (let k = 0; k < n; k++) {
      const tau = ((k + 0.5) / n) * span; const weight = tau * Math.exp(-w * tau);
      const v = getter(Math.max(start, now - tau));
      const a = Array.isArray(v) ? v : v && typeof v === 'object' ? ('z' in v ? [v.x, v.y, v.z] : [v.x, v.y]) : [Number(v) || 0];
      sum = sum ? sum.map((s, i) => s + weight * (Number(a[i]) || 0)) : a.map((x) => weight * (Number(x) || 0));
      total += weight;
    }
    return sum.map((s) => s / total);
  };
}

// ---- 2D: the view of a canvas scene. State = [x, y, zoom, rotate(rad)]: the scene point at the middle of the frame,
// how much bigger it looks, and the picture's clockwise turn.
export function makeRig2d({ width, height, start = 0 }) {
  const c = common();
  let keys = []; let follow = null; let fixed = {};
  const rig = c.api;
  rig.kind = '2d';
  rig.cover = true;           // zoom in just enough that the canvas edges never show (on by default)
  rig.blur = 0;               // motion blur of the camera's own movement, 0..1 of a frame (0.5 is a film camera)
  rig.edges = 'black';        // with cover off: 'black', 'mirror' or 'clamp' outside the canvas
  // keys: [{ at, x, y, zoom, rotate, ease }]: x, y in canvas pixels (the point at the middle), rotate in degrees
  rig.move = (list) => { const k = [].concat(list || []); if (c.api.addKeys(k)) { keys = keys.concat(k); tr = null; } return rig; };
  rig.set = (props = {}) => { fixed = { ...fixed, ...props }; return rig; };
  // keep a moving thing in the middle: getter(t) → [x, y] (or {x, y}); lag in seconds
  rig.follow = (getter, o = {}) => { follow = typeof getter === 'function' ? { f: follower(getter, num(o.lag, 0.35), start), offset: vec2(o.offset) || [0, 0], weight: num(o.amount ?? o.weight, 1) } : null; return rig; };
  let tr = null;
  const kinds = { x: 1, y: 1, zoom: 1, rotate: 1, center: 2 };
  rig.state = (t) => {
    tr ||= tracks(keys, kinds);
    const cen = sample(tr.center, t);
    let x = num(sample(tr.x, t), cen ? cen[0] : num(fixed.x, width / 2));
    let y = num(sample(tr.y, t), cen ? cen[1] : num(fixed.y, height / 2));
    let zoom = Math.max(0.05, num(sample(tr.zoom, t), num(fixed.zoom, 1)));
    let rot = (num(sample(tr.rotate, t), num(fixed.rotate, 0)) * Math.PI) / 180;
    if (follow) { const p = follow.f(t); x = lerp(x, p[0] + follow.offset[0], follow.weight); y = lerp(y, (p[1] ?? y) + follow.offset[1], follow.weight); }
    zoom = Math.max(0.05, zoom * c.punchAt(t));
    const s = c.shakeAt(t);
    const m = Math.min(width, height);
    x += s.x * m * 0.05; y += s.y * m * 0.05; rot += s.r * 0.07;
    if (rig.cover) {
      // the smallest zoom at which the turned, moved frame (plus the room the shake may need) stays on the canvas
      const slack = s.bound * m * 0.05; const turn = Math.abs(rot) + s.bound * 0.07;
      const cs = Math.abs(Math.cos(turn)); const sn = Math.abs(Math.sin(Math.min(turn, Math.PI / 2)));
      const ex = (width / 2) * cs + (height / 2) * sn; const ey = (width / 2) * sn + (height / 2) * cs;
      const roomX = Math.min(x, width - x) - slack; const roomY = Math.min(y, height - y) - slack;
      const need = Math.max(roomX > 1 ? ex / roomX : 8, roomY > 1 ? ey / roomY : 8);
      zoom = Math.max(zoom, Math.min(8, need));
    }
    return [x, y, zoom, rot];
  };
  rig.identity = () => !keys.length && !follow && !c.busy() && !Object.keys(fixed).length;
  return rig;
}

// ---- 3D: a Three.js camera. Keys: position, target (or angle/distance/height around the target), fov, roll.
export function makeRig3d({ THREE, start = 0 }) {
  const c = common();
  let keys = []; let follow = null; let fixed = {};
  const rig = c.api;
  rig.kind = '3d';
  rig.blur = 0;
  rig.move = (list) => { const k = [].concat(list || []); if (c.api.addKeys(k)) { keys = keys.concat(k); tr = null; } return rig; };
  rig.set = (props = {}) => { fixed = { ...fixed, ...props }; tr = null; return rig; };
  // keep the camera looking at something that moves: getter(t) → [x, y, z] (or a Vector3 / an object: its position)
  rig.follow = (getter, o = {}) => {
    const g = typeof getter === 'function' ? getter : getter?.isObject3D ? () => getter.getWorldPosition(new THREE.Vector3()) : null;
    follow = g ? { f: follower(g, num(o.lag, 0.3), start), move: !!o.move, offset: vec3(o.offset) || [0, 0, 0] } : null;
    return rig;
  };
  let tr = null;
  const kinds = { position: 3, target: 3, fov: 1, roll: 1, angle: 1, distance: 1, height: 1, zoom: 1 };
  const saved = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 0, zoom: 1, up: new THREE.Vector3() };
  let applied = null;
  // pose the camera for time t (after the scene's own update); restore() puts back what the scene had set
  rig.apply = (camera, t) => {
    tr ||= tracks([...(Object.keys(fixed).length ? [{ at: -1e9, ease: 'linear', ...fixed }] : []), ...keys], kinds);
    saved.position.copy(camera.position); saved.quaternion.copy(camera.quaternion); saved.fov = camera.fov; saved.zoom = camera.zoom; saved.up.copy(camera.up);
    applied = camera;
    const pos = sample(tr.position, t); let target = sample(tr.target, t);
    const angle = sample(tr.angle, t); const distance = sample(tr.distance, t); const height = sample(tr.height, t);
    if (follow) { const p = follow.f(t); target = [p[0] + follow.offset[0], p[1] + follow.offset[1], p[2] + follow.offset[2]]; }
    if (angle != null || distance != null || height != null) {
      const tg = target || [0, 0, 0];
      const cur = camera.position.clone().sub(new THREE.Vector3(...tg));
      const a = angle != null ? (angle * Math.PI) / 180 : Math.atan2(cur.x, cur.z);
      const d = distance ?? Math.hypot(cur.x, cur.z);
      const h = height ?? cur.y;
      camera.position.set(tg[0] + Math.sin(a) * d, tg[1] + h, tg[2] + Math.cos(a) * d);
      target = tg;
    } else if (pos) camera.position.set(...pos);
    if (target) { camera.up.set(0, 1, 0); camera.lookAt(...target); }
    const roll = sample(tr.roll, t);
    if (roll) camera.rotateZ((-roll * Math.PI) / 180);
    const fov = sample(tr.fov, t);
    if (fov != null && camera.isPerspectiveCamera) camera.fov = Math.max(1, Math.min(175, fov));
    // shake and drift turn the camera a little (yaw, pitch, roll) and nudge it sideways
    const s = c.shakeAt(t);
    if (s.x || s.y || s.r) {
      camera.rotateY(-s.x * 0.045); camera.rotateX(s.y * 0.035); camera.rotateZ(s.r * 0.05);
      const dist = target ? camera.position.distanceTo(new THREE.Vector3(...target)) : 5;
      camera.translateX(s.x * dist * 0.012); camera.translateY(-s.y * dist * 0.012);
    }
    const zoom = Math.max(0.05, num(sample(tr.zoom, t), 1) * c.punchAt(t));
    if (zoom !== 1) {
      if (camera.isPerspectiveCamera) camera.fov = (2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) / zoom) * 180) / Math.PI;
      else camera.zoom *= zoom;
    }
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  };
  rig.restore = () => {
    const camera = applied; if (!camera) return;
    camera.position.copy(saved.position); camera.quaternion.copy(saved.quaternion); camera.up.copy(saved.up);
    if (camera.isPerspectiveCamera) camera.fov = saved.fov; camera.zoom = saved.zoom;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    applied = null;
  };
  rig.identity = () => !keys.length && !follow && !c.busy() && !Object.keys(fixed).length;
  return rig;
}
