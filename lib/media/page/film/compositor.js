// The film compositor (lib/media/page/film): full-screen shader passes on Three.js, render targets, the 2D camera's
// view (with motion blur along the camera's path), and running transitions and effects. Every texture holds display
// values (sRGB-encoded, opaque), like the frames of a video file.
import { GLSL_COMMON } from '/page/film/glsl.js';

const VERT = 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const NL = String.fromCharCode(10);

export function makeCompositor({ THREE, renderer, width, height, fps }) {
  const ratio = width / height;
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  quadScene.add(quad);
  const cache = new Map();
  const floatOk = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');

  // GLSL type of a uniform value: numbers, booleans, textures, vectors ([x, y] too), colours, matrices, number arrays.
  const typeOf = (v) => {
    if (typeof v === 'number') return 'float';
    if (typeof v === 'boolean') return 'bool';
    if (v?.isDataArrayTexture || v?.isArrayTexture) return 'sampler2DArray';
    if (v?.isTexture) return 'sampler2D';
    if (v?.isVector2) return 'vec2';
    if (v?.isVector3 || v?.isColor) return 'vec3';
    if (v?.isVector4) return 'vec4';
    if (v?.isMatrix3) return 'mat3';
    if (v?.isMatrix4) return 'mat4';
    if (Array.isArray(v) && v.length && v.every((n) => typeof n === 'number')) return v.length <= 4 && v.length >= 2 ? `vec${v.length}` : `float[${v.length}]`;
    if (Array.isArray(v) && v.length && v.every((n) => n?.isVector2)) return `vec2[${v.length}]`;
    if (Array.isArray(v) && v.length && v.every((n) => n?.isVector3)) return `vec3[${v.length}]`;
    if (Array.isArray(v) && v.length && v.every((n) => n?.isVector4)) return `vec4[${v.length}]`;
    return null;
  };
  const valueOf = (v, type) => {
    if (Array.isArray(v) && /^vec\d$/.test(type)) return v.length === 2 ? new THREE.Vector2(...v) : v.length === 3 ? new THREE.Vector3(...v) : new THREE.Vector4(...v);
    return v;
  };

  // A full-screen fragment shader: body has void main() and writes gl_FragColor; uniforms are declared from their
  // values; vUv is 0..1 (y up) and GLSL_COMMON's helpers are there. Compiled once per body and uniform layout.
  function material(body, uniforms) {
    const types = {};
    const decl = [];
    for (const [k, v] of Object.entries(uniforms)) {
      const t = typeOf(v);
      if (!t) continue;
      types[k] = t;
      if (new RegExp(`\\buniform\\s+(?:(?:lowp|mediump|highp)\\s+)?\\w+\\s+${k}\\b`).test(body)) continue; // declared by the body itself
      const arr = /^(\w+)\[(\d+)\]$/.exec(t);
      decl.push(arr ? `uniform ${arr[1]} ${k}[${arr[2]}];` : `uniform ${t} ${k};`);
    }
    const key = decl.join(NL) + NL + body;
    let mat = cache.get(key);
    if (!mat) {
      // (three.js's GLSL 3 prefix already turns texture2D into texture; gl_FragColor is ours to declare)
      mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VERT,
        fragmentShader: ['precision highp float;', 'precision highp sampler2DArray;', 'layout(location = 0) out highp vec4 pc_fragColor;', '#define gl_FragColor pc_fragColor', ...decl, 'in vec2 vUv;', GLSL_COMMON, body].join(NL),
        uniforms: {}, depthTest: false, depthWrite: false, toneMapped: false, transparent: false,
      });
      cache.set(key, mat);
    }
    for (const [k, t] of Object.entries(types)) (mat.uniforms[k] ||= { value: null }).value = valueOf(uniforms[k], t);
    return mat;
  }

  function pass(body, uniforms = {}, target = null) {
    quad.material = material(body, uniforms);
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(null);
  }

  function makeTarget(o = {}) {
    const w = Math.max(1, Math.round(o.width || width)); const h = Math.max(1, Math.round(o.height || height));
    const filter = o.nearest ? THREE.NearestFilter : THREE.LinearFilter;
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: (o.float ?? true) && floatOk ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: o.mipmaps ? THREE.LinearMipmapLinearFilter : filter, magFilter: filter, generateMipmaps: !!o.mipmaps,
      depthBuffer: !!o.depth, wrapS: o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, wrapT: o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping,
      samples: o.samples || 0,
    });
    rt.texture.colorSpace = THREE.NoColorSpace;
    return rt;
  }

  const COPY = 'uniform sampler2D src; void main() { gl_FragColor = vec4(texture2D(src, vUv).rgb, 1.0); }';
  const copy = (tex, target) => pass(COPY, { src: tex }, target);
  // A frame with see-through parts, made solid over bg (a 2D canvas that was not painted everywhere, a 3D scene
  // without a background). A canvas's pixels are not premultiplied; a 3D render's are.
  const FLATTEN = 'uniform sampler2D src; uniform vec3 bg; uniform bool premultiplied; void main() { vec4 c = texture2D(src, vUv); vec3 rgb = premultiplied ? c.rgb : c.rgb * c.a; gl_FragColor = vec4(rgb + bg * (1.0 - c.a), 1.0); }';
  const flatten = (tex, bg, target, premultiplied = false) => pass(FLATTEN, { src: tex, bg, premultiplied }, target);
  // Running average for motion blur: out = mix(acc, frame, weight)
  const AVERAGE = 'uniform sampler2D acc; uniform sampler2D src; uniform float weight; void main() { gl_FragColor = vec4(mix(texture2D(acc, vUv).rgb, texture2D(src, vUv).rgb, weight), 1.0); }';
  const average = (acc, src, weight, target) => pass(AVERAGE, { acc, src, weight }, target);

  // The 2D camera: cam = [x, y, zoom, rotate] (the point it looks at in canvas pixels, zoom, the picture's clockwise
  // turn in radians), prev = the same a shutter earlier; taps > 1 average the path between them (motion blur).
  // edges: 0 shows bg outside the canvas, 1 mirrors the canvas, 2 stretches its edge pixels.
  const VIEW = `
uniform sampler2D src; uniform vec2 size; uniform vec4 cam; uniform vec4 prev; uniform float taps; uniform vec3 bg; uniform float edges;
vec2 fold(vec2 st) { if (edges > 1.5) return clamp(st, 0.0, 1.0); vec2 m = mod(st, 2.0); return mix(m, 2.0 - m, step(1.0, m)); }
vec3 look(vec2 uv, vec4 c) {
  vec2 p = (vec2(uv.x, 1.0 - uv.y) - 0.5) * size / c.z;            // screen pixels from the middle, y down
  float s = sin(-c.w); float k = cos(-c.w);
  vec2 w = c.xy + vec2(k * p.x - s * p.y, s * p.x + k * p.y);      // where that is in the scene
  vec2 st = vec2(w.x / size.x, 1.0 - w.y / size.y);
  return inside(st) ? texture2D(src, st).rgb : edges > 0.5 ? texture2D(src, fold(st)).rgb : bg;
}
void main() {
  vec3 sum = vec3(0.0); float n = max(1.0, taps);
  for (int i = 0; i < 24; i++) { if (float(i) >= n) break; float s = n > 1.0 ? float(i) / (n - 1.0) : 1.0; sum += look(vUv, mix(prev, cam, s)); }
  gl_FragColor = vec4(sum / n, 1.0);
}`;
  const view = (tex, cam, prev, taps, bg, target, edges = 0) => pass(VIEW, { src: tex, size: [width, height], cam, prev: prev || cam, taps, bg, edges }, target);

  // Options as uniforms: numbers, booleans, [x, y...] vectors, colours ('#rrggbb', 'rgb(...)', names for colour
  // options), directions ('left', 'up-right' → which way things move), positions ([x, y] fractions from the top left,
  // for options named ...center / ...point / ...origin / ...focus / ...position → uv), names listed in def.enums
  // (→ their index). Then the definition's own uniforms(options, T, THREE), merged over these.
  const DIRS = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1], 'up-left': [-0.7071, 0.7071], 'up-right': [0.7071, 0.7071], 'down-left': [-0.7071, -0.7071], 'down-right': [0.7071, -0.7071] };
  const colour = (v) => { const c = new THREE.Color(); c.setStyle(String(v), THREE.SRGBColorSpace); const o = {}; c.getRGB(o, THREE.SRGBColorSpace); return [o.r, o.g, o.b]; };
  const isColour = (k, v) => typeof v === 'string' && (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) || /^(rgb|hsl)a?\(/i.test(v) || (/colou?r|tint|ink|background|bg$/i.test(k) && /^[a-z]+$/i.test(v)));
  function uniformsFor(def, o, T) {
    const u = {};
    for (const [k, v] of Object.entries(o || {})) {
      if (['type', 'name', 'duration', 'ease', 'at'].includes(k) || v == null) continue;
      if (def.enums && Object.hasOwn(def.enums, k)) {
        const list = def.enums[k]; const i = typeof v === 'number' ? v : list.indexOf(String(v).toLowerCase());
        if (i < 0) throw new Error(`${def.name}: ${k} is one of ${list.join(', ')} (not "${v}").`);
        u[k] = i;
      } else if (typeof v === 'number' || typeof v === 'boolean') u[k] = v;
      else if (typeof v === 'string' && /direction$/i.test(k)) {
        const dk = v.toLowerCase().replace(/[\s_]+/g, '-');
        const d = Object.hasOwn(DIRS, dk) ? DIRS[dk] : null;
        if (!d) throw new Error(`${def.name}: ${k} is left, right, up, down, up-left, up-right, down-left or down-right (not "${v}").`);
        u[k] = d;
      } else if (Array.isArray(v) && v.length === 2 && /(center|centre|point|origin|focus|position)$/i.test(k)) {
        const px = Number(v[0]); const py = Number(v[1]);
        u[k] = [Number.isFinite(px) ? px : 0.5, Number.isFinite(py) ? 1 - py : 0.5];
      } else if (Array.isArray(v) && v.length === 2 && /direction$/i.test(k) && v.every((n) => typeof n === 'number')) {
        u[k] = (v[0] * v[0] + v[1] * v[1]) > 1e-8 ? v : [1, 0];
      } else if (Array.isArray(v) && v.length >= 2 && v.length <= 4 && v.every((n) => typeof n === 'number')) u[k] = v;
      else if (isColour(k, v)) u[k] = colour(v);
      else if (v?.isTexture) u[k] = v;
    }
    if (def.uniforms) Object.assign(u, def.uniforms(o, T, THREE) || {});
    return u;
  }

  // Running one transition (or an effect: a transition from a frame to itself).
  function startTransition(def, options, hooks = {}) {
    const store = new Map();
    const T = {
      THREE, renderer, width, height, ratio, fps, dt: 1 / fps, options, state: {}, def,
      from: null, to: null, out: null, progress: 0, raw: 0, time: 0, frame: 0, first: true, history: [], strength: 1,
      pass, copy, glsl: GLSL_COMMON, colour, uniforms: (o = options) => uniformsFor(def, o, T),
      // a render target kept for this transition (o: width, height, float, nearest, mipmaps, depth, repeat, samples)
      target(name, o = {}) { if (!store.has(name)) store.set(name, makeTarget(o)); return store.get(name); },
      // two targets that swap: read the last state, write the next, swap()
      pingpong(name, o = {}) {
        if (!store.has(name)) { const a = makeTarget(o); const b = makeTarget(o); store.set(name, { read: a, write: b, swap() { const x = this.read; this.read = this.write; this.write = x; }, dispose() { a.dispose(); b.dispose(); } }); }
        return store.get(name);
      },
      // a Three.js scene into a target (geometry transitions: cubes, cards, shards, particles, cloth); colours come
      // out as they are in the materials (no tone mapping, no colour conversion), so a MeshBasicMaterial with map: from
      // shows the frame exactly
      render(scene, camera, target, clear = 0x000000, alpha = 1) {
        const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
        renderer.setRenderTarget(target); renderer.setClearColor(clear, alpha); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
        renderer.toneMapping = tm;
      },
      // a camera that sees a plane of ratio × 1 at z = 0 exactly filling the frame
      planeCamera(fov = 35) {
        const distance = 0.5 / Math.tan(THREE.MathUtils.degToRad(fov / 2));
        const camera = new THREE.PerspectiveCamera(fov, ratio, distance / 50, distance * 50);
        camera.position.set(0, 0, distance); camera.lookAt(0, 0, 0);
        return { camera, distance };
      },
      // the scene going out ('from') or coming in ('to') offset seconds from now, as a texture (drawn again: fine for
      // scenes whose frames depend only on the time)
      sceneAt(which, offset = 0) { if (!hooks.sceneAt) throw new Error('sceneAt is not available here.'); return hooks.sceneAt(which, offset); },
      // how near each pixel is (white near, black far) and the subject's silhouette (white), for 'from' or 'to': a 3D
      // scene's own depth and its subject; a 2D scene's depth(ctx, t, info) / mask(ctx, t, info) drawings if it has
      // them, else a guess (lower is nearer; the mask: brighter than the background)
      depth(which = 'from') { if (!hooks.depth) throw new Error('depth is not available here.'); return hooks.depth(which); },
      mask(which = 'from') { if (!hooks.mask) throw new Error('mask is not available here.'); return hooks.mask(which); },
      // pixels of a target, RGBA floats 0..1, rows from the bottom
      read(target) {
        const w = target.width; const h = target.height;
        if (target.texture.type === THREE.HalfFloatType) {
          const buf = new Uint16Array(w * h * 4); renderer.readRenderTargetPixels(target, 0, 0, w, h, buf);
          const out = new Float32Array(buf.length); for (let i = 0; i < buf.length; i++) out[i] = THREE.DataUtils.fromHalfFloat(buf[i]); return out;
        }
        if (target.texture.type === THREE.FloatType) { const out = new Float32Array(w * h * 4); renderer.readRenderTargetPixels(target, 0, 0, w, h, out); return out; }
        const buf = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(target, 0, 0, w, h, buf);
        const out = new Float32Array(buf.length); for (let i = 0; i < buf.length; i++) out[i] = buf[i] / 255; return out;
      },
      // a texture from numbers (RGBA, rows from the bottom): a Float32Array or a Uint8Array
      dataTexture(data, w, h, o = {}) {
        const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, data instanceof Float32Array ? THREE.FloatType : THREE.UnsignedByteType);
        tex.minFilter = tex.magFilter = o.nearest ? THREE.NearestFilter : THREE.LinearFilter; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
        return tex;
      },
      // a canvas texture (white text on clear unless color / background are given): words for portals and stingers.
      // o: px, font, color, background, fit (share of the width), dy, width, height
      text(str, o = {}) {
        const textStr = String(str ?? '');
        const c = document.createElement('canvas'); c.width = o.width || width; c.height = o.height || height;
        const g = c.getContext('2d');
        if (o.background) { g.fillStyle = o.background; g.fillRect(0, 0, c.width, c.height); }
        let size = o.px || Math.round(c.height * 0.5);
        const font = (px) => o.font || `900 ${Math.round(px)}px "Segoe UI", "Arial Black", sans-serif`;
        g.font = font(size);
        while (size > 8 && g.measureText(textStr).width > c.width * (o.fit ?? 0.92)) { size *= 0.94; g.font = font(size); }
        g.fillStyle = o.color || '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(textStr, c.width / 2, c.height / 2 + (o.dy || 0));
        const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
        return { texture: tex, canvas: c, ctx: g, px: size };
      },
      dispose() { for (const v of store.values()) v.dispose?.(); store.clear(); },
    };
    let inst = null;
    if (def.glsl) {
      // (from, to, progress and the rest are declared from the uniforms passed, like the options)
      const body = def.effect && /\beffect\s*\(/.test(def.glsl)
        ? ['vec4 getColor(vec2 uv) { return texture2D(from, clamp(uv, 0.0, 1.0)); }', def.glsl, 'void main() { gl_FragColor = vec4(effect(vUv).rgb, 1.0); }'].join(NL)
        : ['vec4 getFromColor(vec2 uv) { return texture2D(from, clamp(uv, 0.0, 1.0)); }', 'vec4 getToColor(vec2 uv) { return texture2D(to, clamp(uv, 0.0, 1.0)); }', def.glsl, 'void main() { gl_FragColor = vec4(transition(vUv).rgb, 1.0); }'].join(NL);
      inst = {
        render(t) {
          const u = { from: t.from, to: t.to, progress: t.progress, strength: t.strength, ratio, resolution: [width, height], time: t.time, ...uniformsFor(def, t.options, t) };
          pass(body, u, t.out);
        },
      };
    } else if (def.create) {
      inst = def.create(T) || {};
      if (typeof inst.render !== 'function') throw new Error(`The transition "${def.name}" create(T) must return { render(T) }.`);
    } else throw new Error(`The transition "${def.name}" has neither glsl nor create.`);
    return {
      T,
      render(from, to, out, rawP, progress, time, frame, history, strength = 1) {
        Object.assign(T, { from, to, out, raw: rawP, progress, time, frame, history: history || [], strength });
        inst.render(T);
        T.first = false;
      },
      dispose() { try { inst.dispose?.(T); } catch { /* */ } T.dispose(); },
    };
  }

  return { THREE, renderer, width, height, ratio, pass, copy, flatten, average, view, makeTarget, startTransition, material, colour, uniformsFor };
}
