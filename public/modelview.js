// A 3D model the AI made (create_3d in lib/media: .glb, .stl or .obj), turned around right in the chat: drag to turn
// it, scroll to zoom, double-click to go back to the start. It turns slowly by itself until it is touched, and a .glb's
// first animation plays. Three.js (public/vendor/three.min.js, 1.3 MB) loads the first time a model is opened.
// A viewer outlives a redraw of the chat: keepModelViews() puts it back into the card drawn for the same file.

let three = null;
const loadThree = () => (three ||= new Promise((ok, no) => {
  if (window.THREE) { ok(window.THREE); return; }
  const s = document.createElement('script');
  s.src = '/vendor/three.min.js';
  s.onload = () => { if (window.THREE) ok(window.THREE); else { three = null; s.remove(); no(new Error('Three.js didn’t start.')); } };
  s.onerror = () => { three = null; s.remove(); no(new Error('Three.js couldn’t be loaded.')); };
  document.head.append(s);
}));

const live = new Map(); // the model file's path -> the element holding its viewer

async function parse(THREE, bytes, ext) {
  if (ext === 'glb' || ext === 'gltf') {
    const g = await new Promise((ok, no) => new THREE.GLTFLoader().parse(bytes, '', ok, no));
    return { object: g.scene, animations: g.animations || [] };
  }
  if (ext === 'stl') {
    const geo = new THREE.STLLoader().parse(bytes);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    return { object: new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#cfd3da', roughness: 0.45, metalness: 0.05 })), animations: [] };
  }
  if (ext === 'obj') return { object: new THREE.OBJLoader().parse(new TextDecoder().decode(bytes)), animations: [] };
  throw new Error(`A .${ext} file can’t be shown in 3D here.`);
}

// host: the element to draw in (its content is replaced). bytes: the file (an ArrayBuffer). hint: the tooltip.
export async function openModelView(host, { path, bytes, ext, hint = '' }) {
  const THREE = await loadThree();
  const { object, animations } = await parse(THREE, bytes, String(ext || '').toLowerCase());
  host._stop3d?.();
  if (live.get(path) && live.get(path) !== host) live.get(path)._stop3d?.();
  const canvas = document.createElement('canvas');
  canvas.className = 'md-3dcanvas';
  canvas.title = hint;
  host.replaceChildren(canvas);
  host.classList.add('on');
  live.set(path, host);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.85;
  pm.dispose();
  const key = new THREE.DirectionalLight('#fff4e8', 1.4); key.position.set(-2, 4, 3);
  const rim = new THREE.DirectionalLight('#ffffff', 0.8); rim.position.set(1, 2, -3);
  scene.add(key, rim);

  // The model centred on its middle, inside a pivot that turns.
  const box = new THREE.Box3().setFromObject(object);
  const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  const radius = box.isEmpty() ? 1 : box.getBoundingSphere(new THREE.Sphere()).radius || 1;
  object.position.sub(center);
  const pivot = new THREE.Group(); pivot.add(object); scene.add(pivot);
  const fov = 35;
  const camera = new THREE.PerspectiveCamera(fov, 1, radius / 100, radius * 100);
  const home = { yaw: 0.6, pitch: 0.32, dist: (radius / Math.sin(THREE.MathUtils.degToRad(fov / 2))) * 1.08 };
  const view = { ...home };
  const mixer = animations.length ? new THREE.AnimationMixer(object) : null;
  if (mixer) mixer.clipAction(animations[0]).play();

  let touched = false; let last = performance.now(); let gone = 0; let stopped = false;
  const size = () => {
    const w = Math.max(1, canvas.clientWidth); const h = Math.max(1, canvas.clientHeight);
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    renderer.dispose(); renderer.forceContextLoss?.();
    if (host._stop3d === stop) delete host._stop3d;
    if (live.get(path) === host && !host._stop3d) live.delete(path);
  };
  host._stop3d = stop;
  const frame = (now) => {
    if (stopped) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    // a viewer taken off the page for a while (the chat moved on) lets go of its graphics memory
    if (!canvas.isConnected) { gone ||= now; if (now - gone > 4000) { stop(); return; } requestAnimationFrame(frame); return; }
    gone = 0;
    size();
    if (!touched) view.yaw += dt * 0.35;
    mixer?.update(dt);
    const cp = Math.cos(view.pitch);
    camera.position.set(Math.sin(view.yaw) * cp * view.dist, Math.sin(view.pitch) * view.dist, Math.cos(view.yaw) * cp * view.dist);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    touched = true;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    let x = e.clientX; let y = e.clientY;
    const move = (ev) => {
      view.yaw -= (ev.clientX - x) * 0.01;
      view.pitch = Math.max(-1.45, Math.min(1.45, view.pitch + (ev.clientY - y) * 0.01));
      x = ev.clientX; y = ev.clientY;
    };
    const up = () => { canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); };
    canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); touched = true;
    view.dist = Math.max(radius * 0.4, Math.min(home.dist * 6, view.dist * Math.exp(e.deltaY * 0.0012)));
  }, { passive: false });
  canvas.addEventListener('dblclick', () => { Object.assign(view, home); touched = false; });
}

// After the chat is drawn again: a card for a file whose viewer is open gets that viewer back.
export function keepModelViews(root = document) {
  if (!live.size) return;
  for (const slot of root.querySelectorAll('[data-md-3d]')) {
    const host = live.get(slot.dataset.md3d);
    if (host && host !== slot && !host.isConnected) {
      slot.replaceWith(host);
      host.closest('.md-card')?.classList.add('turning');
    }
  }
}
