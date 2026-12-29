// The helpers a 3D scene gets as info.kit (create_3d, lib/media): the things a first try gets wrong, done right once.
// A studio (backdrop, soft key light with shadows, fill, rim), framing the camera on an object, an orbit, 3D text in
// any installed TrueType font, flat text labels, rounded boxes, loading textures and models the scene was given,
// playing a model's animation on the video's clock, bloom and depth of field, and easing.
import { parseTTF } from '/page/ttf.js';

export function makeKit(ctx) {
  const { THREE } = ctx;
  const kit = {};
  const vec = (v, d = [0, 0, 0]) => {
    if (v?.isVector3) return v.clone();
    if (Array.isArray(v)) return new THREE.Vector3(Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0);
    if (v && typeof v === 'object') return new THREE.Vector3(Number(v.x) || 0, Number(v.y) || 0, Number(v.z) || 0);
    return new THREE.Vector3(...d);
  };
  kit.vec = vec;
  kit.lerp = (a, b, t) => a + (b - a) * t;
  kit.clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  kit.smoothstep = (e0, e1, x) => { if (e0 === e1) return x < e0 ? 0 : 1; const t = kit.clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
  // 0 → 1 with a springy overshoot that settles: kit.spring(t / 0.8) for something that lands with a bounce.
  kit.spring = (t, frequency = 1.6, damping = 0.32) => (t <= 0 ? 0 : 1 - Math.exp(-damping * 10 * t) * Math.cos(frequency * 2 * Math.PI * t));
  kit.ease = ctx.ease;
  kit.random = ctx.random;

  // ---- light and backdrop
  // A photo studio's sweep: the floor curves up into a wall far behind (no horizon line anywhere), lit like the rest.
  const sweep = (size) => {
    const front = size * 4; const back = size * 1.6; const R = size * 1.2; const wall = size * 5;
    const arc = (Math.PI / 2) * R; const L = front + back + arc + wall;
    const geo = new THREE.PlaneGeometry(size * 16, L, 1, 192);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const s = p.getY(i) + L / 2; let y; let z;
      if (s <= front + back) { y = 0; z = front - s; }
      else if (s <= front + back + arc) { const a = (s - front - back) / R; y = R * (1 - Math.cos(a)); z = -back - R * Math.sin(a); }
      else { y = R + (s - front - back - arc); z = -back - R; }
      p.setXYZ(i, p.getX(i), y, z);
    }
    geo.computeVertexNormals();
    return geo;
  };
  // A photo studio: a sweep (sweep: false for a flat floor) that fades into the background colour, a soft key light
  // with shadows from the front left, a cool fill from the right, a rim light from behind, and the room's
  // reflections, softer. size: about how big the scene is, in scene units (the shadow area, where the floor fades).
  kit.studio = (o = {}) => {
    const size = Number(o.size) > 0 ? Number(o.size) : 6;
    const color = new THREE.Color(o.color || '#1e2127');
    const y = Number(o.floor_y ?? o.floorY ?? 0);
    const { scene } = ctx;
    const made = {};
    if (!o.transparent) {
      scene.background = color.clone();
      scene.fog = new THREE.Fog(color.clone(), size * 2.2, size * 7);
    }
    if (o.floor !== false) {
      const flat = o.transparent || o.sweep === false;
      const geo = flat ? new THREE.PlaneGeometry(size * 30, size * 30).rotateX(-Math.PI / 2) : sweep(size);
      const floor = new THREE.Mesh(geo,
        o.transparent ? new THREE.ShadowMaterial({ opacity: Number(o.shadow_opacity ?? 0.3) }) : new THREE.MeshStandardMaterial({ color: new THREE.Color(o.floor_color || o.color || '#1e2127'), roughness: 0.92, metalness: 0 }));
      floor.position.y = y; floor.receiveShadow = true; floor.name = 'studio floor'; floor.userData.studio = true;
      scene.add(floor); made.floor = floor;
    }
    const key = new THREE.DirectionalLight(o.key_color || '#fff4e8', Number(o.key ?? 2.4));
    key.position.set(-size * 0.55, size * 1.1, size * 0.8);
    key.castShadow = o.shadows !== false;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.1, far: size * 6 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 6; key.shadow.blurSamples = 16;
    key.name = 'key light';
    const fill = new THREE.DirectionalLight(o.fill_color || '#c9dcff', Number(o.fill ?? 0.55));
    fill.position.set(size * 0.9, size * 0.35, size * 0.6); fill.name = 'fill light';
    const rim = new THREE.DirectionalLight(o.rim_color || '#ffffff', Number(o.rim ?? 1.3));
    rim.position.set(size * 0.25, size * 0.8, -size * 1.1); rim.name = 'rim light';
    for (const l of [key, key.target, fill, rim]) l.userData.studio = true;
    scene.add(key, key.target, fill, rim);
    scene.environmentIntensity = Number(o.environment ?? 0.4);
    ctx.studio = true;
    return Object.assign(made, { key, fill, rim });
  };
  // Only a shadow, on a see-through floor: for a picture with a transparent background.
  kit.shadowCatcher = (o = {}) => kit.studio({ ...o, transparent: true });

  // ---- camera
  // Puts the camera so the object fills the picture (padding 1.15 leaves a margin), looking from direction
  // (default: the way the camera looks now, or from the front, a little above and to the right).
  kit.frame = (object, o = {}) => {
    const cam = o.camera || ctx.camera;
    object.updateWorldMatrix?.(true, true);
    const box = new THREE.Box3().setFromObject(object, true);
    if (box.isEmpty()) throw new Error('kit.frame: the object has nothing in it to frame.');
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getBoundingSphere(new THREE.Sphere()).radius || 1;
    let dir = o.direction ? vec(o.direction) : cam.position.clone().sub(center);
    if (dir.lengthSq() < 1e-9) dir = new THREE.Vector3(0.55, 0.38, 1);
    dir.normalize();
    const pad = Number(o.padding) > 0 ? Number(o.padding) : 1.15;
    const corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
    const fits = (dist) => {
      cam.position.copy(center).addScaledVector(dir, dist);
      cam.lookAt(center); cam.updateMatrixWorld(true);
      if (cam.isPerspectiveCamera) { cam.near = Math.max(0.01, dist / 200); cam.far = Math.max(cam.far, dist + radius * 20); cam.updateProjectionMatrix(); }
      let m = 0;
      for (const c of corners) { const p = c.clone().project(cam); if (p.z > 1) return false; m = Math.max(m, Math.abs(p.x), Math.abs(p.y)); }
      return m <= 1 / pad;
    };
    if (cam.isOrthographicCamera) {
      cam.position.copy(center).addScaledVector(dir, radius * 4); cam.lookAt(center);
      const aspect = (ctx.width / ctx.height) || 1;
      const half = radius * pad;
      Object.assign(cam, { left: -half * aspect, right: half * aspect, top: half, bottom: -half, near: 0.01, far: radius * 10 });
      cam.updateProjectionMatrix();
      return { center, radius, distance: radius * 4 };
    }
    let lo = radius * 0.2; let hi = radius * 2;
    for (let k = 0; k < 60 && !fits(hi); k++) hi *= 2;
    for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    fits(hi);
    return { center, radius, distance: hi };
  };
  // The camera on a circle around target: angle in radians (0 = in front, +z), distance from it, height above it.
  kit.orbit = (o = {}) => {
    const cam = o.camera || ctx.camera;
    const target = vec(o.target);
    const a = Number(o.angle) || 0; const d = Number(o.distance) || 6; const h = Number(o.height ?? 1.5);
    cam.position.set(target.x + Math.sin(a) * d, target.y + h, target.z + Math.cos(a) * d);
    cam.lookAt(target);
    return cam;
  };

  // ---- shapes
  kit.roundedBox = (w = 1, h = 1, d = 1, r = 0.1, segments = 5) => new THREE.RoundedBoxGeometry(w, h, d, segments, Math.min(r, Math.min(w, h, d) / 2 - 1e-4));

  // ---- text
  const fonts = new Map();
  // An installed font by name ("Segoe UI Black", "Arial Bold", "Impact", "Consolas") or file ("seguibl.ttf"), or a
  // .ttf the scene was given in assets. TrueType outlines only.
  kit.font = async (name = 'Segoe UI Bold') => {
    const key = String(name);
    if (!fonts.has(key)) {
      fonts.set(key, (async () => {
        const fromAssets = ctx.assets?.includes?.(key);
        const r = await fetch(fromAssets ? `/assets/${encodeURIComponent(key)}` : `/fonts/${encodeURIComponent(key)}`);
        if (!r.ok) throw new Error(`kit.font: ${(await r.text()) || `"${key}" was not found`}`);
        return parseTTF(await r.arrayBuffer());
      })().catch((e) => { fonts.delete(key); throw e; }));
    }
    return fonts.get(key);
  };
  // 3D text as a geometry, centred on the origin (align: "center" | "left" | "right"; the baseline at y = 0 with
  // center_y: false). size is the height of one em in scene units; depth how thick; bevel rounds the edges.
  kit.textGeometry = async (text, o = {}) => {
    const ttf = await kit.font(o.font || 'Segoe UI Bold');
    const str = String(text ?? '');
    // letter_spacing: extra room after each letter, in ems (0.05 is a little airier, -0.03 tighter)
    const font = new THREE.Font(ttf.fontData(str, Number(o.letter_spacing ?? o.letterSpacing) || 0));
    const size = Number(o.size) > 0 ? Number(o.size) : 1;
    const bevel = Number(o.bevel ?? size * 0.02);
    const shapes = font.generateShapes(str, size);
    const geo = new THREE.ExtrudeGeometry(shapes, {
      depth: Number(o.depth ?? size * 0.25), curveSegments: Number(o.curve_segments ?? 10),
      bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: Number(o.bevel_size ?? bevel * 0.8), bevelSegments: Number(o.bevel_segments ?? 4),
    });
    geo.computeBoundingBox();
    const b = geo.boundingBox; const align = String(o.align || 'center');
    if (b && !b.isEmpty()) {
      const dx = align === 'left' ? -b.min.x : align === 'right' ? -b.max.x : -(b.min.x + b.max.x) / 2;
      const dy = o.center_y === false ? 0 : -(b.min.y + b.max.y) / 2;
      geo.translate(dx, dy, -(b.min.z + b.max.z) / 2);
    }
    geo.computeVertexNormals();
    return geo;
  };
  // 3D text as a mesh that casts and takes shadows (material: any THREE material, or a colour).
  kit.text3d = async (text, o = {}) => {
    const geo = await kit.textGeometry(text, o);
    const mat = o.material?.isMaterial ? o.material : new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color || o.material || '#f2f2f2'), roughness: Number(o.roughness ?? 0.35), metalness: Number(o.metalness ?? 0.1) });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = `text "${String(text).slice(0, 30)}"`;
    return mesh;
  };
  // Flat text on a see-through card (any CSS font, emoji too): a caption, a sign, a name tag. height in scene units.
  kit.label = (text, o = {}) => {
    const px = Number(o.px) || 128;
    const font = o.font || `700 ${px}px "Segoe UI"`;
    const pad = Number(o.padding ?? px * 0.3);
    const c = document.createElement('canvas'); const g = c.getContext('2d');
    g.font = font;
    const lines = String(text ?? '').split('\n');
    const lineH = px * 1.25;
    const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width)) + pad * 2);
    const h = Math.ceil(lineH * lines.length + pad * 2 - (lineH - px));
    c.width = Math.max(2, w); c.height = Math.max(2, h);
    g.font = font; g.textBaseline = 'top'; g.textAlign = 'center';
    if (o.background) {
      const r = Number(o.radius ?? px * 0.35);
      g.fillStyle = o.background; g.beginPath(); g.roundRect(0, 0, c.width, c.height, r); g.fill();
    }
    g.fillStyle = o.color || '#ffffff';
    lines.forEach((l, i) => g.fillText(l, c.width / 2, pad + i * lineH + px * 0.05));
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ctx.renderer.capabilities.getMaxAnisotropy();
    const height = Number(o.height) > 0 ? Number(o.height) : 0.5;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(height * c.width / c.height, height),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide, depthWrite: !!o.background }));
    mesh.name = `label "${String(text).slice(0, 30)}"`;
    return mesh;
  };

  // ---- files the scene was given (assets)
  const assetUrl = (name) => `/assets/${encodeURIComponent(name)}`;
  kit.texture = async (name, o = {}) => {
    const tex = await new THREE.TextureLoader().loadAsync(assetUrl(name));
    tex.colorSpace = o.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.anisotropy = ctx.renderer.capabilities.getMaxAnisotropy();
    if (o.repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; const r = Array.isArray(o.repeat) ? o.repeat : [o.repeat, o.repeat]; tex.repeat.set(r[0], r[1]); }
    return tex;
  };
  // A model: .glb / .gltf (with its animations), .obj or .stl. Returns { scene, animations }.
  kit.model = async (name) => {
    const ext = String(name).split('.').pop().toLowerCase();
    if (ext === 'glb' || ext === 'gltf') { const g = await new THREE.GLTFLoader().loadAsync(assetUrl(name)); g.scene.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return g; }
    if (ext === 'obj') { const s = await new THREE.OBJLoader().loadAsync(assetUrl(name)); s.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return { scene: s, animations: [] }; }
    if (ext === 'stl') { const geo = await new THREE.STLLoader().loadAsync(assetUrl(name)); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#cfd3da', roughness: 0.5 })); m.castShadow = true; m.receiveShadow = true; return { scene: m, animations: [] }; }
    throw new Error(`kit.model: "${name}" is not a .glb, .gltf, .obj or .stl file.`);
  };
  // Lighting from a picture of the world around: an .hdr file the scene was given ("room" is the default studio room,
  // "none" turns reflections off). background: true shows it behind too.
  kit.environment = async (name = 'room', o = {}) => {
    const { scene, renderer } = ctx;
    if (name === 'none') { scene.environment = null; return null; }
    let tex;
    if (name === 'room') tex = ctx.roomEnvironment();
    else {
      const hdr = await new THREE.HDRLoader().loadAsync(assetUrl(name));
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(renderer);
      tex = pm.fromEquirectangular(hdr).texture; pm.dispose();
      if (o.background) { scene.background = hdr; scene.backgroundBlurriness = Number(o.blur ?? 0); }
    }
    scene.environment = tex;
    if (o.intensity != null) scene.environmentIntensity = Number(o.intensity);
    return tex;
  };

  // ---- motion on the video's clock
  // Plays a model's animation clip (by name or number) in time with the video: it is at the right pose at every t.
  kit.play = (gltf, clip = 0, o = {}) => {
    const root = gltf.scene || gltf;
    const clips = gltf.animations || root.animations || [];
    const c = typeof clip === 'string' ? THREE.AnimationClip.findByName(clips, clip) : clips[Number(clip) || 0];
    if (!c) throw new Error(`kit.play: no animation ${JSON.stringify(clip)} (it has ${clips.map((x) => JSON.stringify(x.name)).join(', ') || 'none'}).`);
    const mixer = new THREE.AnimationMixer(root);
    const action = mixer.clipAction(c);
    if (o.loop === false) { action.setLoop(THREE.LoopOnce); action.clampWhenFinished = true; }
    action.timeScale = Number(o.speed ?? 1);
    action.play();
    ctx.mixers.push({ mixer, clip: c, start: Number(o.start ?? 0) });
    return action;
  };

  // ---- the look
  const composer = () => {
    if (!ctx.composer) {
      const c = new THREE.EffectComposer(ctx.renderer, new THREE.WebGLRenderTarget(ctx.width, ctx.height, { type: THREE.HalfFloatType, samples: 4 }));
      c.addPass(new THREE.RenderPass(ctx.scene, ctx.camera));
      ctx.composer = c; ctx.outputPass = new THREE.OutputPass();
    }
    const c = ctx.composer;
    c.removePass(ctx.outputPass);
    return { c, done: () => c.addPass(ctx.outputPass) };
  };
  // A glow around bright things (lights, neon, emissive materials): emissive colours above 1 glow most.
  kit.bloom = (o = {}) => {
    const { c, done } = composer();
    const p = new THREE.UnrealBloomPass(new THREE.Vector2(ctx.width, ctx.height), Number(o.strength ?? 0.6), Number(o.radius ?? 0.4), Number(o.threshold ?? 0.85));
    c.addPass(p); done();
    return p;
  };
  // Depth of field: sharp at focus (a distance from the camera, or an object), soft in front and behind.
  kit.dof = (o = {}) => {
    const { c, done } = composer();
    const focusOf = () => (o.focus?.isObject3D ? ctx.camera.position.distanceTo(o.focus.getWorldPosition(new THREE.Vector3())) : Number(o.focus ?? 5));
    const p = new THREE.BokehPass(ctx.scene, ctx.camera, { focus: focusOf(), aperture: Number(o.aperture ?? 0.004), maxblur: Number(o.max_blur ?? o.maxblur ?? 0.008) });
    c.addPass(p); done();
    if (o.focus?.isObject3D) ctx.beforeRender.push(() => { p.uniforms.focus.value = focusOf(); });
    return p;
  };
  // Cartoon outlines around every mesh (thickness in screen terms, 0.003 to 0.01).
  kit.outline = (o = {}) => {
    ctx.outlineEffect = new THREE.OutlineEffect(ctx.renderer, { defaultThickness: Number(o.thickness ?? 0.004), defaultColor: new THREE.Color(o.color || '#000000').toArray(), defaultAlpha: 1 });
    return ctx.outlineEffect;
  };

  // What the picture, the video's previews or the model file are about (also: return it from setup).
  kit.subject = (object) => { ctx.subject = object; return object; };
  return kit;
}
