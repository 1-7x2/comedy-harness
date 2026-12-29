// The film runner (lib/media/page/film): a video made of scenes, 2D canvas or 3D Three.js, one after the other with
// transitions between them, effects over them, and a camera rig in each. Every scene is drawn into a texture; the
// compositor turns those into the frame; encode.js makes the file. A single scene (draw / setup / update at the top
// of the code) with effects or the rig runs here too.
//
//   const scenes = [
//     { duration: 3, draw(ctx, t, info) { ... } },                                  // 2D
//     { duration: 4, transition: 'whip', setup(info) { ... }, update(t, info) { ... } },  // 3D (kind: '3d')
//   ];
//   const effects = [{ type: 'flash', at: 2.9 }, { type: 'grain', amount: 0.1 }];
import { seededRandom, EASE, createVideoEncoderSession } from '/page/encode.js';
import { makeKit } from '/page/three-kit.js';
import { makeCompositor } from '/page/film/compositor.js';
import { makeRig2d, makeRig3d, easeFn } from '/page/film/rig.js';
import { loadLibrary } from '/page/film/transitions/index.js';

function withLine(err) {
  const msg = String(err?.message || err || 'Unknown scene error');
  const m = /\/scene\.js:(\d+)(?::(\d+))?/.exec(String(err?.stack || ''));
  return m && !/line\s+\d+/i.test(msg) ? `${msg} (at line ${m[1]})` : msg;
}
const r2 = (x) => Math.round(x * 100) / 100;

let cfg = null; let lib = null; let plan = null; let THREE = null; let renderer = null; let comp = null; let session = null;
let random = null; let room = null; let black = null;
const warnings = [];
const warn = (w) => { if (!warnings.includes(w)) warnings.push(w); };
const rt = {};

// ---- the plan: scenes, when each starts, the transitions between them, the effects, how long it all is
function makePlan() {
  const src = globalThis.__comedyFilm || {};
  const defaultKind = cfg.kind === '3d' ? '3d' : '2d';
  let list;
  if (Array.isArray(src.scenes) && src.scenes.length) list = src.scenes;
  else if (src.scenes != null && !Array.isArray(src.scenes)) throw new Error('scenes must be a list: const scenes = [{ duration: 3, draw(ctx, t, info) { ... } }, { duration: 2, transition: \'dissolve\', draw(ctx, t, info) { ... } }].');
  else {
    if (!src.draw && !src.setup && !src.update) throw new Error(cfg.kind === '3d' ? 'A 3D scene needs function setup(info) (and update(t, info) to move), or const scenes = [...].' : 'The code needs function draw(ctx, t, info), or const scenes = [{ duration, draw(ctx, t, info) }, ...].');
    list = [{ setup: src.setup, draw: src.draw, update: src.update, CONTEXT: src.CONTEXT, motion_blur: src.motion_blur, duration: cfg.duration, single: true }];
  }
  const scenes = list.map((s, i) => {
    if (!s || typeof s !== 'object') throw new Error(`scenes[${i}] is not a scene: each is { duration, draw(ctx, t, info) } (2D) or { duration, kind: '3d', setup(info), update(t, info) } (3D).`);
    const kindRaw = String(s.kind || s.type || '').toLowerCase();
    const update = s.update || s.animate || null;
    const kind = kindRaw === '3d' || kindRaw === '2d' ? kindRaw : typeof s.draw === 'function' ? '2d' : update ? '3d' : defaultKind;
    if (kind === '2d' && typeof s.draw !== 'function') throw new Error(`scenes[${i}] is a 2D scene without draw(ctx, t, info)${s.setup ? ' (for a 3D scene add kind: \'3d\')' : ''}.`);
    if (kind === '3d' && typeof s.setup !== 'function' && typeof update !== 'function') throw new Error(`scenes[${i}] is a 3D scene without setup(info) or update(t, info).`);
    const duration = Number(s.duration);
    if (!(duration > 0)) throw new Error(`scenes[${i}] needs a duration in seconds (duration: 3).`);
    let transition = null;
    if (s.transition) {
      try { transition = lib.resolve(s.transition); } catch (err) { throw new Error(`scenes[${i}].transition: ${err.message}`); }
      if (!(transition.duration >= 0)) transition.duration = 0.6;
    }
    return { index: i, name: s.name || `scene ${i + 1}`, kind, src: s, update, duration, transition, single: !!s.single };
  });
  // a transition overlaps the end of the scene before and the start of its own; keep them inside both scenes
  for (let i = 0; i < scenes.length; i++) {
    const tr = scenes[i].transition; if (!tr) continue;
    const room = i === 0 ? scenes[0].duration : Math.min(scenes[i - 1].duration, scenes[i].duration);
    if (tr.duration > room * 0.95) { warn(`The ${tr.name} into ${scenes[i].name} was ${r2(tr.duration)} s, longer than the scenes it joins: made ${r2(room * 0.95)} s.`); tr.duration = room * 0.95; }
  }
  for (let i = 0; i < scenes.length; i++) {
    const a = i > 0 ? scenes[i].transition?.duration || 0 : 0; const b = scenes[i + 1]?.transition?.duration || 0;
    if (a + b > scenes[i].duration * 0.98) { const k = (scenes[i].duration * 0.98) / (a + b); if (i > 0 && scenes[i].transition) scenes[i].transition.duration *= k; if (scenes[i + 1]?.transition) scenes[i + 1].transition.duration *= k; warn(`${scenes[i].name} is shorter than the transitions into and out of it: both shortened.`); }
  }
  let t = 0;
  scenes.forEach((s, i) => {
    const overlap = i > 0 && s.transition ? s.transition.duration : 0;
    s.start = i === 0 ? 0 : t - overlap;
    s.end = s.start + s.duration;
    t = s.end;
  });
  const total = scenes[scenes.length - 1].end;
  const frames = Math.max(1, Math.round(total * cfg.fps));
  if (total > 120) throw new Error(`The scenes add up to ${r2(total)} s; a video can be at most 120 s.`);
  if (frames > 7200) throw new Error(`That is ${frames} frames; at most 7200.`);
  // effects for the whole video, and each scene's own (their times are from the scene's start)
  const effects = [];
  const addEffects = (listIn, offset, scene, where) => {
    for (const [k, e] of [].concat(listIn || []).entries()) {
      if (!e) continue;
      let r;
      try { r = lib.resolveEffect(e); } catch (err) { throw new Error(`${where}[${k}]: ${err.message}`); }
      const rawAt = Number(e.at ?? 0);
      const at = (Number.isFinite(rawAt) ? rawAt : 0) + offset;
      const rawDur = Number(e.duration ?? r.duration ?? 0.5);
      const duration = r.timed ? Math.max(1 / cfg.fps, Number.isFinite(rawDur) ? rawDur : 0.5) : Infinity;
      effects.push({ ...r, at, end: at + duration, duration, scene, hold: e.hold ?? r.options.hold ?? false, envelope: e.envelope || (r.def.duration ? 'none' : 'ramp'), where: `${where}[${k}]` });
    }
  };
  addEffects(src.effects, 0, null, 'effects');
  for (const s of scenes) addEffects(s.src.effects, s.start, s, `scenes[${s.index}].effects`);
  if (Math.abs(total - cfg.duration) > 0.5 / cfg.fps && !scenes[0].single && cfg.durationGiven) warn(`The scenes add up to ${r2(total)} s, so the video is ${r2(total)} s long (duration ${r2(cfg.duration)} was left out).`);
  return { scenes, total, frames, effects };
}

function describePlan(p) {
  const parts = [];
  for (const s of p.scenes) {
    if (s.index > 0 && s.transition) parts.push(`${r2(s.start)}–${r2(s.start + s.transition.duration)} s ${s.transition.type}${s.transition.type !== s.transition.name ? ` (${s.transition.name})` : ''}`);
    else if (s.index > 0) parts.push(`${r2(s.start)} s cut`);
    parts.push(`${r2(s.start)}–${r2(s.end)} s ${s.name} (${s.kind.toUpperCase()})`);
  }
  for (const e of p.effects) parts.push(Number.isFinite(e.end) ? `${r2(e.at)}–${r2(e.end)} s effect ${e.type}` : `effect ${e.type} throughout${e.scene ? ` ${e.scene.name}` : ''}`);
  return parts;
}

globalThis.__filmPlan = async (opts) => {
  cfg = { fps: 30, ...opts };
  THREE = globalThis.THREE;
  if (!THREE?.WebGLRenderer) throw new Error('Three.js did not load in the render page.');
  lib = await loadLibrary();
  for (const p of lib.problems) warn(`Transition library: ${p}`);
  plan = makePlan();
  return { duration: Math.round(plan.total * 1000) / 1000, frames: plan.frames, timeline: describePlan(plan), warnings };
};

// ---- stages: each scene's own canvas (2D) or Three.js scene and camera (3D)
function info2d(st, tl, i) {
  return {
    canvas: st.canvas, width: cfg.width, height: cfg.height, fps: cfg.fps, duration: st.s.duration, frame: i, frames: plan.frames,
    progress: Math.min(1, Math.max(0, tl / st.s.duration)), t: tl, time: st.s.start + tl, random, ease: EASE, rig: st.rig, scene: st.s.index, THREE,
  };
}
function info3d(st, tl, i) {
  const c = st.ctx;
  return {
    THREE, scene: c.scene, camera: c.camera, renderer, kit: c.kit, canvas: renderer.domElement, width: cfg.width, height: cfg.height,
    fps: cfg.fps, duration: st.s.duration, frame: i, frames: plan.frames, progress: Math.min(1, Math.max(0, tl / st.s.duration)), t: tl, time: st.s.start + tl,
    random, ease: EASE, rig: st.rig, sceneIndex: st.s.index,
  };
}
const roomEnvironment = () => {
  if (!room) { const pm = new THREE.PMREMGenerator(renderer); room = pm.fromScene(new THREE.RoomEnvironment(), 0.04).texture; pm.dispose(); }
  return room;
};
const bgColour = (s, fallback) => comp.colour(s.src.background || (cfg.background && cfg.background !== 'transparent' ? cfg.background : fallback));

async function makeStage(s) {
  const st = { s, kind: s.kind, blurSamples: 1, shutter: 0.5 };
  const mb = s.src.motion_blur ?? (s.single ? globalThis.__comedyFilm?.motion_blur : null);
  if (mb) { st.blurSamples = Math.max(2, Math.min(32, Math.round(Number(mb.samples ?? (mb === true ? 8 : Number(mb) > 1 ? Number(mb) : 8))))); st.shutter = Math.max(0.05, Math.min(1, Number(mb.shutter ?? 0.5))); }
  if (s.kind === '2d') {
    st.rig = makeRig2d({ width: cfg.width, height: cfg.height });
    const canvas = document.createElement('canvas'); canvas.width = cfg.width; canvas.height = cfg.height;
    const kind = s.src.CONTEXT || '2d';
    if (!['2d', 'webgl', 'webgl2'].includes(kind)) throw new Error(`${s.name}: CONTEXT is "2d", "webgl" or "webgl2" (not "${kind}").`);
    const ctx = kind === '2d' ? canvas.getContext('2d') : canvas.getContext(kind, { preserveDrawingBuffer: true, alpha: true, antialias: true });
    if (!ctx) throw new Error(`${s.name}: could not make a "${kind}" canvas.`);
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.NoColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    Object.assign(st, { canvas, ctx, tex, bg: bgColour(s, '#000000') });
    if (typeof s.src.setup === 'function') { try { await s.src.setup(info2d(st, 0, 0)); } catch (err) { throw new Error(`${s.name} setup: ${withLine(err)}`); } }
    return st;
  }
  st.rig = makeRig3d({ THREE });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, cfg.width / cfg.height, 0.05, 1000);
  camera.position.set(0, 1.6, 7); camera.lookAt(0, 0.6, 0);
  scene.environment = roomEnvironment();
  const c = { THREE, scene, camera, renderer, canvas: renderer.domElement, width: cfg.width, height: cfg.height, ease: EASE, random, mixers: [], beforeRender: [], composer: null, outputPass: null, outlineEffect: null, subject: null, assets: cfg.assets || [], roomEnvironment };
  c.kit = makeKit(c);
  c.kit.useCamera = (cam) => {
    if (cam.isPerspectiveCamera) { cam.aspect = cfg.width / cfg.height; cam.updateProjectionMatrix(); }
    c.camera = cam;
    for (const p of c.composer?.passes || []) if ('camera' in p) p.camera = cam;
    return cam;
  };
  st.ctx = c;
  if (typeof s.src.setup === 'function') {
    try { const ret = await s.src.setup(info3d(st, 0, 0)); if (ret?.isObject3D) c.subject = ret; } catch (err) { throw new Error(`${s.name} setup: ${withLine(err)}`); }
  }
  if (c.subject && !c.subject.parent) scene.add(c.subject);
  // every 3D scene renders through a composer that ends in the OutputPass (tone mapping, sRGB): display values
  if (!c.composer) {
    const comp3 = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(cfg.width, cfg.height, { type: THREE.HalfFloatType, samples: 4 }));
    comp3.addPass(new THREE.RenderPass(scene, c.camera)); c.outputPass = new THREE.OutputPass(); comp3.addPass(c.outputPass);
    c.composer = comp3;
  }
  if (c.outlineEffect) {
    const fx = c.outlineEffect;
    const outlinePass = { enabled: true, needsSwap: false, clear: false, renderToScreen: false, camera: c.camera, setSize() {}, dispose() {}, render(r, w, read) { r.setRenderTarget(read); r.clear(); fx.render(scene, this.camera); } };
    const i = c.composer.passes.findIndex((p) => p.isRenderPass || p.constructor?.name === 'RenderPass');
    if (i >= 0) c.composer.passes[i] = outlinePass; else c.composer.passes.unshift(outlinePass);
  }
  c.composer.renderToScreen = false;
  c.composer.setPixelRatio(1); c.composer.setSize(cfg.width, cfg.height);
  st.bg = bgColour(s, '#111318');
  if (!scene.background && !(cfg.background && cfg.background !== 'transparent') && !s.src.background) warn(`${s.name} has no background, so it shows #111318 behind it: set scene.background, or call kit.studio().`);
  let meshes = 0; scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && !o.userData?.studio) meshes++; });
  if (!meshes) warn(`${s.name} has nothing to see in it: add meshes in setup (scene.add(...)).`);
  return st;
}

// ---- drawing a stage at its own time into a target
function draw2d(st, tl, i) {
  try { st.s.src.draw(st.ctx, tl, info2d(st, tl, i)); } catch (err) { throw new Error(`${st.s.name}: ${withLine(err)}`); }
  st.tex.needsUpdate = true;
}
function pose3d(st, tl, i) {
  const c = st.ctx;
  for (const m of c.mixers) m.mixer.setTime(Math.max(0, tl - m.start));
  if (st.s.update) { try { st.s.update.call(st.s.src, tl, info3d(st, tl, i)); } catch (err) { throw new Error(`${st.s.name}: ${withLine(err)}`); } }
  for (const f of c.beforeRender) f(tl);
}
function shot3d(st, tl, target) {
  const c = st.ctx;
  renderer.setClearColor(0x000000, 0);
  st.rig.apply(c.camera, tl);
  try { c.composer.render(1 / cfg.fps); } finally { st.rig.restore(); }
  comp.flatten(c.composer.readBuffer.texture, st.bg, target, true);
}
// one picture of the stage (no camera view for 2D yet)
function plain(st, tl, i, target) {
  if (st.kind === '2d') { draw2d(st, tl, i); comp.flatten(st.tex, st.bg, target, false); return; }
  pose3d(st, tl, i); shot3d(st, tl, target);
}
// with motion blur: the average of samples across the shutter (the frame's time is the end of it)
function blurred(st, tl, i, target) {
  const n = st.blurSamples;
  if (n <= 1) { plain(st, tl, i, target); return; }
  const span = st.shutter / cfg.fps;
  let acc = rt.accA; let other = rt.accB;
  for (let k = 0; k < n; k++) {
    const tk = tl - span * (1 - k / (n - 1));
    plain(st, Math.max(0, tk), i, rt.sample);
    if (k === 0) comp.copy(rt.sample.texture, acc);
    else { comp.average(acc.texture, rt.sample.texture, 1 / (k + 1), other); const x = acc; acc = other; other = x; }
  }
  comp.copy(acc.texture, target);
}
function renderStage(st, tl, i, target) {
  if (st.kind === '2d') {
    const rig = st.rig;
    if (rig.identity()) { blurred(st, tl, i, target); return; }
    blurred(st, tl, i, rt.flat);
    const cam = rig.state(tl);
    let prev = cam; let taps = 1;
    if (rig.blur > 0) {
      prev = rig.state(tl - Math.min(1, rig.blur) / cfg.fps);
      const W = cfg.width; const H = cfg.height;
      const move = Math.max(Math.abs(cam[0] - prev[0]) * cam[2], Math.abs(cam[1] - prev[1]) * cam[2], Math.abs(cam[2] - prev[2]) / cam[2] * Math.hypot(W, H) / 2, Math.abs(cam[3] - prev[3]) * Math.hypot(W, H) / 2);
      taps = Math.max(1, Math.min(24, Math.ceil(move / 1.5)));
    }
    const edgeModes = { black: 0, mirror: 1, clamp: 2 };
    comp.view(rt.flat.texture, cam, prev, taps, st.bg, target, rig.cover ? 2 : (Object.hasOwn(edgeModes, rig.edges) ? edgeModes[rig.edges] : 0));
    return;
  }
  // 3D: the rig's own blur (or the scene's motion blur) by rendering across the shutter
  if (st.rig.blur > 0 && st.blurSamples <= 1) { const was = st.shutter; st.blurSamples = 8; st.shutter = Math.min(1, st.rig.blur); blurred(st, tl, i, target); st.blurSamples = 1; st.shutter = was; return; }
  blurred(st, tl, i, target);
}

// ---- effects and transitions, started when first needed and let go after
const running = new Map();
function instance(key, r) {
  if (!running.has(key)) running.set(key, comp.startTransition(r.def, r.options, { sceneAt: hooksSceneAt, depth: (w) => hooksAux(w, 'depth'), mask: (w) => hooksAux(w, 'mask') }));
  return running.get(key);
}
function retire(key) { const x = running.get(key); if (x) { x.dispose(); running.delete(key); } }
let hookCtx = null;
function hooksSceneAt(which, offset) {
  const h = hookCtx; if (!h) throw new Error('sceneAt is only for transitions.');
  const st = which === 'to' ? h.b : h.a; const target = which === 'to' ? rt.peekB : rt.peekA;
  renderStage(st, Math.max(0, h.t - st.s.start + offset), h.i, target);
  return target.texture;
}
// How near each pixel is (white near) or the subject's silhouette (white) for the scene going out or coming in.
// 3D: the scene's own depth (linear between the nearest and farthest things) and its subject (kit.subject, or every
// mesh but the studio). 2D: the scene's depth(ctx, t, info) / mask(ctx, t, info) drawings, else a guess: lower in the
// frame is nearer; the subject is what differs from the colour around the edges.
let depthMat = null; let maskMat = null;
function hooksAux(which, kind) {
  const h = hookCtx; if (!h) throw new Error(`${kind} is only for transitions and effects.`);
  const st = which === 'to' ? h.b : h.a; const tl = Math.max(0, h.t - st.s.start);
  const target = rt[`${kind}${which === 'to' ? 'B' : 'A'}`];
  if (st.kind === '3d') {
    const c = st.ctx;
    depthMat ||= new THREE.ShaderMaterial({
      uniforms: { dmin: { value: 0 }, dmax: { value: 1 } },
      vertexShader: '#include <common>\n#include <skinning_pars_vertex>\n#include <morphtarget_pars_vertex>\nvarying float vDepth;\nvoid main() {\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <morphtarget_vertex>\n#include <skinning_vertex>\n#include <project_vertex>\nvDepth = -mvPosition.z;\n}',
      fragmentShader: 'uniform float dmin; uniform float dmax; varying float vDepth; void main() { float d = clamp((vDepth - dmin) / max(dmax - dmin, 1e-4), 0.0, 1.0); gl_FragColor = vec4(vec3(1.0 - d), 1.0); }',
    });
    maskMat ||= new THREE.MeshBasicMaterial({ color: 0xffffff });
    st.rig.apply(c.camera, tl);
    const hidden = [];
    const bg = c.scene.background;
    const tm = renderer.toneMapping;
    try {
      const subject = c.subject;
      if (kind === 'depth') {
        const box = new THREE.Box3();
        c.scene.traverse((o) => { if ((o.isMesh || o.isPoints) && o.visible && !o.userData?.studio) box.expandByObject(o); });
        const sphere = box.isEmpty() ? new THREE.Sphere(new THREE.Vector3(), 5) : box.getBoundingSphere(new THREE.Sphere());
        const dist = c.camera.position.distanceTo(sphere.center);
        depthMat.uniforms.dmin.value = Math.max(0.01, dist - sphere.radius * 1.1); depthMat.uniforms.dmax.value = dist + sphere.radius * 2.5;
      } else {
        c.scene.traverse((o) => {
          if (!(o.isMesh || o.isPoints || o.isLine) || !o.visible) return;
          let inSubject = false; if (subject) { let p = o; while (p) { if (p === subject) { inSubject = true; break; } p = p.parent; } } else inSubject = !o.userData?.studio && !o.material?.isShadowMaterial;
          if (!inSubject) { o.visible = false; hidden.push(o); }
        });
      }
      c.scene.background = null;
      c.scene.overrideMaterial = kind === 'depth' ? depthMat : maskMat;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(c.scene, c.camera); renderer.setRenderTarget(null);
    } finally { renderer.setRenderTarget(null); renderer.toneMapping = tm; c.scene.overrideMaterial = null; c.scene.background = bg; for (const o of hidden) o.visible = true; st.rig.restore(); }
    return target.texture;
  }
  // 2D: the scene's own drawing of it, else a guess from the frame
  const fn = st.s.src[kind];
  let src;
  if (typeof fn === 'function') {
    st.aux ||= {}; let a = st.aux[kind];
    if (!a) { const cv = document.createElement('canvas'); cv.width = cfg.width; cv.height = cfg.height; const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.NoColorSpace; tx.minFilter = THREE.LinearFilter; tx.generateMipmaps = false; a = st.aux[kind] = { cv, g: cv.getContext('2d'), tx }; }
    a.g.fillStyle = '#000'; a.g.fillRect(0, 0, cfg.width, cfg.height);
    try { fn.call(st.s.src, a.g, tl, info2d(st, tl, h.i)); } catch (err) { throw new Error(`${st.s.name} ${kind}: ${withLine(err)}`); }
    a.tx.needsUpdate = true; comp.flatten(a.tx, [0, 0, 0], rt.flat, false); src = rt.flat;
  } else {
    const frame = which === 'to' ? rt.b : rt.a;
    comp.pass(kind === 'depth' ? GUESS_DEPTH : GUESS_MASK, { src: frame.texture }, target);
    return target.texture; // (the frame already has the camera's view)
  }
  if (st.rig.identity()) comp.copy(src.texture, target);
  else { const cam = st.rig.state(tl); comp.view(src.texture, cam, cam, 1, [0, 0, 0], target, 2); }
  return target.texture;
}
const GUESS_DEPTH = 'uniform sampler2D src; void main() { float l = luma(texture2D(src, vUv).rgb); gl_FragColor = vec4(vec3(clamp(0.15 + 0.6 * (1.0 - vUv.y) + 0.15 * (l - 0.5), 0.0, 1.0)), 1.0); }';
const GUESS_MASK = 'uniform sampler2D src; void main() { vec3 bg = vec3(0.0); for (int i = 0; i < 16; i++) { float k = (float(i) + 0.5) / 16.0; bg += texture2D(src, vec2(k, 0.02)).rgb + texture2D(src, vec2(k, 0.98)).rgb + texture2D(src, vec2(0.02, k)).rgb + texture2D(src, vec2(0.98, k)).rgb; } bg /= 64.0; float d = distance(texture2D(src, vUv).rgb, bg); gl_FragColor = vec4(vec3(smoothstep(0.12, 0.25, d)), 1.0); }';

function envelope(e, p) {
  if (e.envelope === 'bump') return Math.sin(Math.PI * p);
  if (e.envelope === 'none' || !Number.isFinite(e.end)) return 1;
  return Math.min(1, p / 0.15, (1 - p) / 0.15);
}
// apply the effects active at time t (scene: only that scene's; null: the whole video's) to src; returns the result
function applyEffects(scene, src, t, i, spare, st) {
  let cur = src; let a = spare[0]; let b = spare[1];
  const was = hookCtx; if (st) hookCtx = { a: st, b: st, t, i };
  try {
    for (const [k, e] of plan.effects.entries()) {
      if (e.scene !== scene) continue;
      const key = `fx${k}`;
      const inside = t >= e.at - 1e-9 && t < e.end;
      const held = !inside && e.hold && t >= e.end;
      if (!inside && !held) { if (t >= e.end) retire(key); continue; }
      const raw = Number.isFinite(e.end) ? (held ? 1 : (t - e.at) / e.duration) : (t - e.at) / Math.max(1e-6, plan.total);
      const p = Number.isFinite(e.end) ? easeFn(e.ease, 'linear')(Math.min(1, Math.max(0, raw))) : Math.min(1, Math.max(0, raw));
      const inst = instance(key, e);
      inst.render(cur.texture, cur.texture, a, raw, p, t - e.at, i, history(e.def), held ? 1 : envelope(e, Math.min(1, Math.max(0, raw))));
      cur = a; const x = a; a = b; b = x;
    }
  } finally { hookCtx = was; }
  return cur;
}
// the last frames of the video, newest first (for temporal effects that ask for history: n)
const past = [];
let historyWanted = 0;
function history(def) { return def.history ? past.slice(0, def.history).map((r) => r.texture) : []; }
function remember(src) {
  if (!historyWanted) return;
  let r = past.length >= historyWanted ? past.pop() : comp.makeTarget({ float: false });
  comp.copy(src.texture, r); past.unshift(r);
}

// ---- the contact sheet's frames: the start and the end, the middle of every transition, effects and camera hits
// (and the times asked for), then even spacing for the rest
function sheetFrames(stages) {
  const F = plan.frames; const fps = cfg.fps;
  const at = (t) => Math.max(0, Math.min(F - 1, Math.round(t * fps)));
  const wanted = [];
  for (const t of [].concat(cfg.checkAt || [])) if (Number.isFinite(Number(t))) wanted.push({ f: at(Number(t)), label: `${r2(Number(t))}s`, w: 4 });
  for (const s of plan.scenes) if (s.index > 0 && s.transition?.duration > 0) wanted.push({ f: at(s.start + s.transition.duration / 2), label: `${r2(s.start + s.transition.duration / 2)}s ${s.transition.type}`, w: 3 });
  for (const e of plan.effects) if (Number.isFinite(e.end) && e.duration < plan.total) wanted.push({ f: at(e.at + Math.min(e.duration * 0.35, 0.25)), label: `${r2(e.at + Math.min(e.duration * 0.35, 0.25))}s ${e.type}`, w: 2 });
  for (const st of stages) for (const h of st.rig.hits?.() || []) wanted.push({ f: at(st.s.start + h.at + 0.06), label: `${r2(st.s.start + h.at + 0.06)}s ${h.kind}`, w: 1 });
  const chosen = [{ f: 0, label: '0.00s' }, { f: F - 1, label: `${r2((F - 1) / fps)}s` }];
  const near = (f) => chosen.some((c) => Math.abs(c.f - f) < Math.max(2, fps * 0.12));
  for (const w of wanted.sort((x, y) => y.w - x.w)) { if (chosen.length >= 9) break; if (!near(w.f)) chosen.push(w); }
  // fill the biggest gaps
  while (chosen.length < Math.min(9, F)) {
    const fs = chosen.map((c) => c.f).sort((a, b) => a - b);
    let best = -1; let gap = 0;
    for (let k = 1; k < fs.length; k++) if (fs[k] - fs[k - 1] > gap) { gap = fs[k] - fs[k - 1]; best = k; }
    if (gap < 2) break;
    const f = Math.round((fs[best] + fs[best - 1]) / 2);
    chosen.push({ f, label: `${r2(f / fps)}s` });
  }
  return chosen.sort((a, b) => a.f - b.f).map((c) => ({ frame: c.f, label: c.label }));
}

let stages = [];
globalThis.__filmInit = async (opts) => {
  Object.assign(cfg, opts);
  random = seededRandom(0x12345678);
  Math.random = random;
  const canvas = document.getElementById('c');
  canvas.width = cfg.width; canvas.height = cfg.height;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  } catch (err) { throw new Error(`WebGL is not available in the render browser (${String(err?.message || err).split('\n')[0]}).`); }
  renderer.setPixelRatio(1); renderer.setSize(cfg.width, cfg.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  comp = makeCompositor({ THREE, renderer, width: cfg.width, height: cfg.height, fps: cfg.fps });
  for (const k of ['a', 'b', 'mix', 'fx1', 'fx2', 'flat', 'sample', 'accA', 'accB', 'peekA', 'peekB', 'out1', 'out2', 'depthA', 'depthB', 'maskA', 'maskB']) rt[k] = comp.makeTarget(k.startsWith('depth') || k.startsWith('mask') ? { depth: true } : {});
  black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
  for (const s of plan.scenes) stages.push(await makeStage(s));
  for (const e of plan.effects) historyWanted = Math.max(historyWanted, Math.min(32, e.def.history || 0));
  for (const s of plan.scenes) if (s.transition) historyWanted = Math.max(historyWanted, Math.min(32, s.transition.def.history || 0));
  session = await createVideoEncoderSession({ ...cfg, frames: plan.frames, duration: plan.total, sheet: sheetFrames(stages) });
  return { warnings, frames: plan.frames, duration: plan.total };
};

globalThis.__filmFrame = async (i) => {
  const t = Math.min(i / cfg.fps, plan.total - 1e-6);
  // the scene showing now, and the one coming in over it (a transition)
  let bi = -1;
  for (const s of plan.scenes) if (t >= s.start - 1e-9) bi = s.index;
  const b = stages[bi];
  const tr = b.s.transition;
  const inTransition = tr && tr.duration > 0 && t < b.s.start + tr.duration;
  let frame;
  renderStage(b, t - b.s.start, i, rt.b);
  let shown = applyEffects(b.s, rt.b, t, i, [rt.fx1, rt.fx2], b);
  if (inTransition) {
    if (shown !== rt.b) comp.copy(shown.texture, rt.b);
    let fromTex = black;
    let a = null;
    if (bi > 0) {
      a = stages[bi - 1];
      renderStage(a, t - a.s.start, i, rt.a);
      const fa = applyEffects(a.s, rt.a, t, i, [rt.fx1, rt.fx2], a);
      if (fa !== rt.a) comp.copy(fa.texture, rt.a);
      fromTex = rt.a.texture;
    }
    const raw = (t - b.s.start) / tr.duration;
    const p = easeFn(tr.ease, 'inOutSine')(Math.min(1, Math.max(0, raw)));
    hookCtx = { a: a || b, b, t, i };
    try {
      const inst = instance(`tr${bi}`, tr);
      inst.render(fromTex, rt.b.texture, rt.mix, raw, p, t - b.s.start, i, history(tr.def));
    } finally { hookCtx = null; }
    frame = rt.mix;
  } else {
    retire(`tr${bi}`);
    frame = shown;
  }
  const final = applyEffects(null, frame, t, i, [rt.out1, rt.out2], b);
  remember(final);
  comp.copy(final.texture, null);
  await session.addFrame(i, renderer.domElement);
};

globalThis.__filmFinish = async () => {
  const summary = await session.finish();
  for (const k of [...running.keys()]) retire(k);
  return { ...summary, warnings: [...warnings, ...(summary.warnings || [])] };
};
