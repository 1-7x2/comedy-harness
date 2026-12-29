// In-page driver for 3D scenes (create_3d, lib/media): Three.js (window.THREE, public/vendor/three.min.js) with the
// scene's setup(info), which builds it, and update(t, info), which poses it for t seconds. Rendered as a picture
// (supersampled for clean edges), a video (frame by frame through encode.js, so every frame is exact and the speed
// is right at any fps) or a model file (.glb, .stl, .obj) with a sheet of four views to check it.
import { seededRandom, EASE, createVideoEncoderSession, keepOutput } from '/page/encode.js';
import { makeKit } from '/page/three-kit.js';
import { makeRig3d } from '/page/film/rig.js';

function withLine(err) {
  const msg = String(err?.message || err || 'Unknown scene error');
  const m = /\/scene\.js:(\d+)(?::(\d+))?/.exec(String(err?.stack || ''));
  return m && !/line\s+\d+/i.test(msg) ? `${msg} (at line ${m[1]})` : msg;
}

let cfg = null;
let ctx = null;
let user = null;
let session = null;
const warnings = [];

function info(t, i) {
  const frames = cfg.frames || 1;
  return {
    THREE: ctx.THREE, scene: ctx.scene, camera: ctx.camera, renderer: ctx.renderer, kit: ctx.kit, canvas: ctx.canvas,
    width: cfg.width, height: cfg.height, fps: cfg.fps || 30, duration: cfg.duration || 0, frame: i, frames,
    progress: frames > 1 ? i / (frames - 1) : 0, t, random: ctx.random, ease: EASE, rig: ctx.rig,
  };
}

function render(t, i) {
  for (const m of ctx.mixers) m.mixer.setTime(Math.max(0, t - m.start));
  if (user.update) {
    try { user.update(t, info(t, i)); } catch (err) { throw new Error(withLine(err)); }
  }
  for (const f of ctx.beforeRender) f(t);
  // the camera rig (info.rig: moves, shakes, punches) poses the camera for this moment, then lets it go
  ctx.rig.apply(ctx.camera, t);
  try {
    if (ctx.composer) ctx.composer.render();
    else if (ctx.outlineEffect) ctx.outlineEffect.render(ctx.scene, ctx.camera);
    else ctx.renderer.render(ctx.scene, ctx.camera);
  } finally { ctx.rig.restore(); }
}

function resize(w, h) {
  const { renderer, canvas } = ctx;
  canvas.width = w; canvas.height = h;
  renderer.setSize(w, h, false);
  if (ctx.composer) { ctx.composer.setPixelRatio(1); ctx.composer.setSize(w, h); }
}

// What is in the scene, for the result (a model needs to know it made 40,000 triangles, or forgot the lights).
function stats(root = ctx.scene) {
  let meshes = 0; let triangles = 0; let vertices = 0; let lights = 0; let shadows = false;
  const materials = new Set();
  root.traverse((o) => {
    if (o.isLight) { lights++; if (o.castShadow) shadows = true; }
    if (!o.isMesh && !o.isPoints && !o.isLine) return;
    if (o.userData?.studio) return;
    meshes++;
    const g = o.geometry; const n = g?.attributes?.position?.count || 0;
    const inst = o.isInstancedMesh ? o.count : 1;
    vertices += n * inst;
    if (o.isMesh) triangles += Math.round((g.index ? g.index.count : n) / 3) * inst;
    for (const m of [].concat(o.material || [])) materials.add(m);
  });
  return { meshes, triangles, vertices, materials: materials.size, lights, shadows };
}

globalThis.__comedy3dInit = async (opts) => {
  warnings.length = 0;
  cfg = opts;
  const THREE = globalThis.THREE;
  if (!THREE?.WebGLRenderer) throw new Error('Three.js did not load in the render page.');
  user = globalThis.__comedyScene3d || {};
  if (!user.setup && !user.update) {
    throw new Error(user.draw
      ? 'draw(ctx, t, info) is for create_video canvas scenes. In a 3D scene write async function setup(info) to build it and function update(t, info) to move it.'
      : 'A 3D scene needs async function setup(info) (build the scene; info has THREE, scene, camera, renderer and kit) and, to move, function update(t, info).');
  }
  const random = seededRandom(0x12345678);
  Math.random = random;
  const canvas = document.getElementById('c');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  } catch (err) {
    throw new Error(`WebGL is not available in the render browser (${String(err?.message || err).split('\n')[0]}).`);
  }
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, cfg.width / cfg.height, 0.05, 1000);
  camera.position.set(0, 1.6, 7);
  camera.lookAt(0, 0.6, 0);
  let room = null;
  const roomEnvironment = () => {
    if (!room) { const pm = new THREE.PMREMGenerator(renderer); room = pm.fromScene(new THREE.RoomEnvironment(), 0.04).texture; pm.dispose(); }
    return room;
  };
  scene.environment = roomEnvironment(); // soft reflections from a neutral room, so metals and plastics look right at once
  ctx = { THREE, scene, camera, renderer, canvas, width: cfg.width, height: cfg.height, ease: EASE, random, mixers: [], beforeRender: [], composer: null, outputPass: null, outlineEffect: null, subject: null, assets: cfg.assets || [], roomEnvironment };
  ctx.kit = makeKit(ctx);
  ctx.rig = makeRig3d({ THREE });
  // A different camera (an orthographic one, say): kit.useCamera(cam).
  ctx.kit.useCamera = (cam) => {
    if (cam.isPerspectiveCamera) { cam.aspect = cfg.width / cfg.height; cam.updateProjectionMatrix(); }
    ctx.camera = cam;
    for (const p of ctx.composer?.passes || []) if ('camera' in p) p.camera = cam;
    return cam;
  };
  const ss = cfg.mode === 'picture' ? cfg.ss || 1 : 1;
  resize(cfg.width * ss, cfg.height * ss);

  if (user.setup) {
    try {
      const ret = await user.setup(info(0, 0));
      if (ret?.isObject3D) ctx.subject = ret;
    } catch (err) { throw new Error(withLine(err)); }
  }
  resize(cfg.width * ss, cfg.height * ss); // (a composer made in setup gets the size too)
  for (const o of [ctx.subject].filter(Boolean)) if (!o.parent) scene.add(o);
  const opaque = cfg.background && cfg.background !== 'transparent';
  if (opaque) renderer.setClearColor(new THREE.Color(cfg.background), 1);
  else if (cfg.mode === 'video' && !scene.background) {
    renderer.setClearColor(new THREE.Color('#111318'), 1);
    warnings.push('The scene has no background, so the video shows #111318 behind it: set scene.background, or call kit.studio().');
  }
  const s = stats();
  if (!s.meshes) warnings.push('The scene has nothing to see in it: add meshes in setup (scene.add(...)).');
  if (cfg.mode === 'video') session = await createVideoEncoderSession(cfg);
  return { warnings };
};

globalThis.__comedy3dFrame = async (i) => {
  render(i / cfg.fps, i);
  await session.addFrame(i, ctx.canvas);
};
globalThis.__comedy3dFinish = async () => {
  const summary = await session.finish();
  return { ...summary, warnings: [...warnings, ...(summary.warnings || [])], stats: stats() };
};

// A picture at time t: drawn at ss× the size, then scaled down, for edges as clean as a photo's.
globalThis.__comedy3dStill = async ({ t = 0, format = 'png', quality = 0.92 } = {}) => {
  render(t, Math.round(t * (cfg.fps || 30)));
  const out = document.createElement('canvas');
  out.width = cfg.width; out.height = cfg.height;
  const g = out.getContext('2d');
  if (format === 'jpeg') { g.fillStyle = cfg.background && cfg.background !== 'transparent' ? cfg.background : '#ffffff'; g.fillRect(0, 0, out.width, out.height); }
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(ctx.canvas, 0, 0, out.width, out.height);
  const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  const blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode the picture.'))), mime, quality));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { image: { id: keepOutput(bytes), length: bytes.length }, mime, warnings, stats: stats() };
};

// What goes in a model file: the subject (returned from setup, or kit.subject), else everything the scene added
// except the kit's studio (floor, lights) and other lights and cameras.
function modelParts() {
  if (ctx.subject) return [ctx.subject];
  return ctx.scene.children.filter((c) => !c.userData?.studio && !c.isLight && !c.isCamera && !(c.isMesh && c.material?.isShadowMaterial));
}

// A model file of the scene posed at t, and four views of it (front, side, back, top) on a neutral stage.
globalThis.__comedy3dModel = async ({ format = 'glb', t = 0 } = {}) => {
  const THREE = ctx.THREE;
  render(t, 0);
  const parts = modelParts();
  if (!parts.length) throw new Error('There is nothing to save: build the model in setup and return it (or call kit.subject(model)).');
  const group = new THREE.Group();
  group.name = 'model';
  for (const p of parts) { p.updateWorldMatrix(true, false); const c = p.clone(); p.matrixWorld.decompose(c.position, c.quaternion, c.scale); group.add(c); }
  group.updateMatrixWorld(true);
  const animations = [...new Set([...parts.flatMap((p) => p.animations || []), ...ctx.mixers.map((m) => m.clip)])];
  let bytes;
  if (format === 'glb') {
    const ab = await new THREE.GLTFExporter().parseAsync(group, { binary: true, onlyVisible: true, animations, maxTextureSize: 4096 });
    bytes = new Uint8Array(ab);
  } else if (format === 'stl') {
    const dv = new THREE.STLExporter().parse(group, { binary: true });
    bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
  } else if (format === 'obj') {
    bytes = new TextEncoder().encode(new THREE.OBJExporter().parse(group));
  } else throw new Error(`Unknown model format "${format}".`);

  const box = new THREE.Box3().setFromObject(group, true);
  const size = box.getSize(new THREE.Vector3());
  const s = stats(group);
  const sheet = await viewSheet(group, box);
  return {
    model: { id: keepOutput(bytes), length: bytes.length },
    sheet: { id: keepOutput(sheet), length: sheet.length },
    size: [size.x, size.y, size.z].map((v) => Math.round(v * 1000) / 1000),
    animations: animations.map((a) => a.name || 'clip'),
    stats: s,
    warnings,
  };
};

// Four views of a model on a neutral stage, 2 × 2, each labelled.
async function viewSheet(model, box) {
  const THREE = ctx.THREE;
  const cell = 512;
  const stage = new THREE.Scene();
  stage.background = new THREE.Color('#2b2e35');
  stage.environment = ctx.roomEnvironment();
  stage.environmentIntensity = 0.7;
  const size = box.getSize(new THREE.Vector3()).length() || 1;
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(-size, size * 2, size * 1.4);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.01, far: size * 8 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 5;
  key.target.position.copy(box.getCenter(new THREE.Vector3()));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size * 20, size * 20), new THREE.ShadowMaterial({ opacity: 0.3 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = box.min.y - size * 0.002; ground.receiveShadow = true;
  model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  stage.add(model, key, key.target, ground);
  const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
  const was = { w: ctx.canvas.width, h: ctx.canvas.height, comp: ctx.composer, out: ctx.outlineEffect };
  ctx.composer = null; ctx.outlineEffect = null;
  resize(cell, cell);
  const sheet = document.createElement('canvas');
  sheet.width = cell * 2; sheet.height = cell * 2;
  const g = sheet.getContext('2d');
  const views = [['front', [0.55, 0.38, 1]], ['side', [1, 0.22, 0.02]], ['back', [-0.55, 0.38, -1]], ['top', [0.02, 1, 0.12]]];
  views.forEach(([name, dir], k) => {
    ctx.kit.frame(model, { camera: cam, direction: dir, padding: 1.18 });
    ctx.renderer.setClearColor(0x000000, 0);
    ctx.renderer.render(stage, cam);
    const x = (k % 2) * cell; const y = Math.floor(k / 2) * cell;
    g.drawImage(ctx.canvas, x, y, cell, cell);
    g.font = '600 18px "Segoe UI", sans-serif';
    const w = g.measureText(name).width + 16;
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x + 8, y + 8, w, 28);
    g.fillStyle = '#ffffff'; g.textBaseline = 'middle'; g.fillText(name, x + 16, y + 22);
  });
  g.fillStyle = '#111318'; g.fillRect(cell - 1, 0, 2, cell * 2); g.fillRect(0, cell - 1, cell * 2, 2);
  ctx.composer = was.comp; ctx.outlineEffect = was.out;
  resize(was.w, was.h);
  const blob = await new Promise((res, rej) => sheet.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode the view sheet.'))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
