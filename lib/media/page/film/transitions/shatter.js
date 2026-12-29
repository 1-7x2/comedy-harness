// Class 11, mesh shatter, tiles, cloth & particles: 3D Voronoi glass shards, staggered 3D tile flips, particle dust
// disintegration and a 3D Verlet cloth sheet peel. Every transition starts exactly on A (p = 0) and ends exactly on B
// (p = 1) in display sRGB space.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const DIRS = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, 1],
  down: [0, -1],
  'up-left': [-Math.SQRT1_2, Math.SQRT1_2],
  'up-right': [Math.SQRT1_2, Math.SQRT1_2],
  'down-left': [-Math.SQRT1_2, -Math.SQRT1_2],
  'down-right': [Math.SQRT1_2, -Math.SQRT1_2],
};

function parseDir(v, fallback = 'right') {
  const k = String(v || fallback).toLowerCase().replace(/[\s_]+/g, '-');
  return Object.hasOwn(DIRS, k) ? DIRS[k] : DIRS[fallback];
}

// Fast deterministic PRNG (Mulberry32) so shard shapes and particle scatter are repeatable frame-to-frame.
function makeRng(seed) {
  let a = (Math.imul(Math.round(Number(seed) || 1), 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sutherland-Hodgman clip of a CCW 2D polygon against half-plane dot(P - M, D) >= 0.
function clipHalfPlane(poly, mx, my, dx, dy) {
  const n = poly.length;
  if (n < 3) return [];
  const out = [];
  let a = poly[n - 1];
  let da = (a[0] - mx) * dx + (a[1] - my) * dy;
  for (let i = 0; i < n; i++) {
    const b = poly[i];
    const db = (b[0] - mx) * dx + (b[1] - my) * dy;
    if (db >= 0) {
      if (da < 0) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      out.push(b);
    } else if (da >= 0) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    a = b;
    da = db;
  }
  return out;
}

// Clean consecutive near-duplicate vertices from a clipped polygon.
function cleanPoly(poly) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5) out.push(p);
  }
  return out;
}

// Depth-tested-last background mesh showing exact B (used behind opaque 3D geometry).
function makeToBackdrop(THREE) {
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uTo: { value: null } },
    vertexShader: /* glsl */ `
      out vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uTo;
      in vec2 vUv;
      out vec4 fragColor;
      void main() { fragColor = vec4(texture(uTo, vUv).rgb, 1.0); }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return { mesh, geo, mat };
}

// Optional colour or darkened blurred mix backdrop (for gaps between flipping tiles).
function makeBlurBackdrop(THREE, T, bgStr) {
  const useBg = typeof bgStr === 'string' && bgStr.trim() ? 1 : 0;
  const rgb = useBg ? T.colour(bgStr.trim()) : [0, 0, 0];
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uFrom: { value: null },
      uTo: { value: null },
      uMix: { value: 0 },
      uRatio: { value: T.ratio },
      uUseBg: { value: useBg },
      uBg: { value: new THREE.Vector3(...rgb) },
    },
    vertexShader: /* glsl */ `
      out vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uFrom;
      uniform sampler2D uTo;
      uniform float uMix;
      uniform float uRatio;
      uniform float uUseBg;
      uniform vec3 uBg;
      in vec2 vUv;
      out vec4 fragColor;
      void main() {
        if (uUseBg > 0.5) { fragColor = vec4(uBg, 1.0); return; }
        vec2 uv0 = (vUv - 0.5) / 1.08 + 0.5;
        vec2 r = vec2(0.022 / uRatio, 0.022);
        vec3 acc = mix(texture(uFrom, clamp(uv0, 0.0, 1.0)).rgb, texture(uTo, clamp(uv0, 0.0, 1.0)).rgb, uMix) * 0.2;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.78539816;
          vec2 su = clamp(uv0 + vec2(cos(a), sin(a)) * r, 0.0, 1.0);
          acc += mix(texture(uFrom, su).rgb, texture(uTo, su).rgb, uMix) * 0.1;
        }
        fragColor = vec4(acc * 0.30, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return { mesh, geo, mat };
}

export const transitions = [
  {
    name: 'shatter',
    aliases: {
      'glass-shatter': {},
      shards: {},
      'voronoi-shatter': {},
      fracture: { force: 0.7, gravity: 2.0 },
      'shatter-burst': { force: 1.6, gravity: 0.8 },
    },
    describe: 'The outgoing scene cracks into 3D Voronoi glass shards that burst outward, tumble and fall with gravity in perspective to reveal the incoming scene behind; count (shards 8..160), center ([x, y] impact point), force (outward burst), gravity (fall speed), spin (tumbling speed), thickness (glass bevel) and seed.',
    duration: 1.0,
    ease: 'linear',
    options: { count: 48, center: [0.5, 0.5], force: 1.0, gravity: 1.6, spin: 1.0, thickness: 0.018, seed: 1 },
    create(T) {
      const { THREE, ratio } = T;
      const opt = T.options;
      const count = Math.round(clamp(Number(opt.count ?? 48), 6, 180));
      const cArr = Array.isArray(opt.center) ? opt.center : [0.5, 0.5];
      const cxImpact = (clamp(Number(cArr[0] ?? 0.5), 0, 1) - 0.5) * ratio;
      const cyImpact = 0.5 - clamp(Number(cArr[1] ?? 0.5), 0, 1); // top-left y -> y-up
      const force = clamp(Number(opt.force ?? 1.0), 0, 4);
      const gravity = clamp(Number(opt.gravity ?? 1.6), 0, 5);
      const spinAmt = clamp(Number(opt.spin ?? 1.0), 0, 4);
      const thickness = clamp(Number(opt.thickness ?? 0.018), 0, 0.08);
      const rng = makeRng(opt.seed ?? 1);

      const { camera, distance } = T.planeCamera(40);
      const scene = new THREE.Scene();
      const rt = T.target('scene', { depth: true, float: false });

      const hw = ratio * 0.5;
      const hh = 0.5;

      // Jittered grid sites slightly attracted toward impact center so shards cluster organically around the hit.
      const cols = Math.max(2, Math.round(Math.sqrt(count * ratio)));
      const rows = Math.max(2, Math.round(count / cols));
      const sites = [];
      const cw = ratio / cols;
      const ch = 1.0 / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          let sx = -hw + (c + 0.14 + rng() * 0.72) * cw;
          let sy = -hh + (r + 0.14 + rng() * 0.72) * ch;
          const d = Math.hypot(sx - cxImpact, sy - cyImpact);
          const pull = 0.14 * Math.exp(-d * 1.6);
          sx += (cxImpact - sx) * pull;
          sy += (cyImpact - sy) * pull;
          sites.push([sx, sy]);
        }
      }

      // Compute exact Voronoi polygon for each site by half-plane clipping the frame rectangle.
      const baseRect = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
      const posArr = [];
      const normArr = [];
      const uvArr = [];
      const origArr = [];
      const velArr = [];
      const spinArr = [];
      const metaArr = []; // (delay, isEdge)

      const pushVert = (lx, ly, lz, nx, ny, nz, u, v, ox, oy, vx, vy, vz, rx, ry, rz, delay, isEdge) => {
        posArr.push(lx, ly, lz);
        normArr.push(nx, ny, nz);
        uvArr.push(u, v);
        origArr.push(ox, oy);
        velArr.push(vx, vy, vz);
        spinArr.push(rx, ry, rz);
        metaArr.push(delay, isEdge);
      };

      for (let i = 0; i < sites.length; i++) {
        const si = sites[i];
        let poly = baseRect;
        for (let j = 0; j < sites.length; j++) {
          if (i === j) continue;
          const sj = sites[j];
          const dx = si[0] - sj[0];
          const dy = si[1] - sj[1];
          const mx = 0.5 * (si[0] + sj[0]);
          const my = 0.5 * (si[1] + sj[1]);
          poly = clipHalfPlane(poly, mx, my, dx, dy);
          if (poly.length < 3) break;
        }
        poly = cleanPoly(poly);
        if (poly.length < 3) continue;

        let ox = 0;
        let oy = 0;
        for (const p of poly) { ox += p[0]; oy += p[1]; }
        ox /= poly.length;
        oy /= poly.length;

        let rx = ox - cxImpact;
        let ry = oy - cyImpact;
        const rd = Math.hypot(rx, ry);
        let ux;
        let uy;
        if (rd < 1e-4) {
          const a = rng() * Math.PI * 2;
          ux = Math.cos(a);
          uy = Math.sin(a);
        } else {
          ux = rx / rd;
          uy = ry / rd;
        }

        const near = Math.exp(-rd * 1.45);
        const burst = Math.max(0.2, force);
        const vx = (ux * (0.34 + 0.58 * near) + (rng() - 0.5) * 0.34) * burst;
        const vy = (uy * (0.28 + 0.44 * near) + 0.14 * near + (rng() - 0.5) * 0.28) * burst;
        const vz = (0.18 + 0.62 * near + rng() * 0.28) * force;

        // Tumble axis biased perpendicular to radial direction so shards peel backward/outward naturally.
        let ax = -uy + (rng() - 0.5) * 0.9;
        let ay = ux + (rng() - 0.5) * 0.9;
        let az = (rng() - 0.5) * 1.1;
        const al = Math.hypot(ax, ay, az) || 1;
        const rate = (2.4 + rng() * 4.2) * spinAmt;
        ax = (ax / al) * rate;
        ay = (ay / al) * rate;
        az = (az / al) * rate;

        const delay = clamp(rd * 0.18 + rng() * 0.08, 0, 0.28);
        const m = poly.length;

        const uvOf = (p) => [(p[0] + hw) / ratio, p[1] + hh];
        const v0 = poly[0];
        const uv0 = uvOf(v0);

        // Front face (CCW, normal +Z) and back face (CW, normal -Z) triangulated as fans.
        for (let k = 1; k < m - 1; k++) {
          const v1 = poly[k];
          const v2 = poly[k + 1];
          const uv1 = uvOf(v1);
          const uv2 = uvOf(v2);

          pushVert(v0[0] - ox, v0[1] - oy, 0, 0, 0, 1, uv0[0], uv0[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 0);
          pushVert(v1[0] - ox, v1[1] - oy, 0, 0, 0, 1, uv1[0], uv1[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 0);
          pushVert(v2[0] - ox, v2[1] - oy, 0, 0, 0, 1, uv2[0], uv2[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 0);

          pushVert(v0[0] - ox, v0[1] - oy, -1, 0, 0, -1, uv0[0], uv0[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 0);
          pushVert(v2[0] - ox, v2[1] - oy, -1, 0, 0, -1, uv2[0], uv2[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 0);
          pushVert(v1[0] - ox, v1[1] - oy, -1, 0, 0, -1, uv1[0], uv1[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 0);
        }

        // Glass bevel edge quads around the shard perimeter (scaled from 0 at p=0 to thickness when flying).
        if (thickness > 0) {
          for (let k = 0; k < m; k++) {
            const pa = poly[k];
            const pb = poly[(k + 1) % m];
            const ex = pb[0] - pa[0];
            const ey = pb[1] - pa[1];
            const el = Math.hypot(ex, ey) || 1;
            const nx = ey / el;
            const ny = -ex / el;
            const uva = uvOf(pa);
            const uvb = uvOf(pb);

            pushVert(pa[0] - ox, pa[1] - oy, 0, nx, ny, 0, uva[0], uva[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 1);
            pushVert(pa[0] - ox, pa[1] - oy, -1, nx, ny, 0, uva[0], uva[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 1);
            pushVert(pb[0] - ox, pb[1] - oy, -1, nx, ny, 0, uvb[0], uvb[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 1);

            pushVert(pa[0] - ox, pa[1] - oy, 0, nx, ny, 0, uva[0], uva[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 1);
            pushVert(pb[0] - ox, pb[1] - oy, -1, nx, ny, 0, uvb[0], uvb[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 1);
            pushVert(pb[0] - ox, pb[1] - oy, 0, nx, ny, 0, uvb[0], uvb[1], ox, oy, vx, vy, vz, ax, ay, az, delay, 1);
          }
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
      geo.setAttribute('aOrigin', new THREE.Float32BufferAttribute(origArr, 2));
      geo.setAttribute('aVel', new THREE.Float32BufferAttribute(velArr, 3));
      geo.setAttribute('aSpin', new THREE.Float32BufferAttribute(spinArr, 3));
      geo.setAttribute('aMeta', new THREE.Float32BufferAttribute(metaArr, 2));

      const mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.FrontSide,
        toneMapped: false,
        uniforms: {
          uFrom: { value: null },
          uProgress: { value: 0 },
          uGravity: { value: gravity },
          uThickness: { value: thickness },
          uMaxZ: { value: distance * 0.72 },
        },
        vertexShader: /* glsl */ `
          in vec2 aOrigin;
          in vec3 aVel;
          in vec3 aSpin;
          in vec2 aMeta;
          uniform float uProgress;
          uniform float uGravity;
          uniform float uThickness;
          uniform float uMaxZ;
          out vec2 vUv;
          out vec3 vNormal;
          out float vFlight;
          out float vEdge;

          vec3 rotAxis(vec3 v, vec3 k, float a) {
            float c = cos(a);
            float s = sin(a);
            return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
          }

          void main() {
            vUv = uv;
            vEdge = aMeta.y;
            float delay = aMeta.x;
            float t = clamp((uProgress - delay) / max(1.0 - delay, 0.2), 0.0, 1.0);
            // Brief crack-open anticipation (0..0.14) before accelerating into ballistic flight.
            float crack = smoothstep(0.0, 0.14, t) * 0.04;
            float fly = max(0.0, (t - 0.10) / 0.90);
            float fl = crack + pow(fly, 1.45);
            vFlight = t;

            float thick = uThickness * smoothstep(0.0, 0.06, uProgress);
            // Smooth tail shrink only at the very end guarantees clean exit even if user sets force & gravity near 0.
            float shrink = 1.0 - smoothstep(0.88, 0.995, t);
            vec3 localP = vec3(position.x, position.y, position.z * thick) * shrink;
            vec3 localN = normal;

            float spinLen = length(aSpin);
            if (spinLen > 1e-5 && fl > 0.0) {
              vec3 axis = aSpin / spinLen;
              float ang = spinLen * fl;
              localP = rotAxis(localP, axis, ang);
              localN = rotAxis(localN, axis, ang);
            }

            vec3 disp = aVel * fl;
            disp.y -= 0.5 * (uGravity * 2.1) * fly * fly;
            disp.z = min(disp.z, uMaxZ);

            vec3 worldP = vec3(aOrigin, 0.0) + disp + localP;
            vNormal = normalize(normalMatrix * localN);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(worldP, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D uFrom;
          in vec2 vUv;
          in vec3 vNormal;
          in float vFlight;
          in float vEdge;
          out vec4 fragColor;
          void main() {
            vec3 col = texture(uFrom, clamp(vUv, 0.0, 1.0)).rgb;
            vec3 N = normalize(vNormal);
            float env = smoothstep(0.0, 0.07, vFlight);
            if (vEdge > 0.5) {
              vec3 rim = mix(col * 0.7, vec3(0.86, 0.94, 1.0), 0.48);
              float edgeL = 0.55 + 0.45 * abs(dot(N, normalize(vec3(0.4, 0.6, 0.7))));
              fragColor = vec4(clamp(rim * edgeL, 0.0, 1.0), 1.0);
              return;
            }
            float ndotl = clamp(abs(N.z), 0.0, 1.0);
            float shade = mix(1.0, 0.45 + 0.55 * pow(ndotl, 0.8), env);
            vec3 L = normalize(vec3(0.32, 0.48, 1.0));
            float spec = pow(max(0.0, dot(N, L)), 24.0) * 0.36 * env * (1.0 - ndotl * 0.75);
            fragColor = vec4(clamp(col * shade + spec, 0.0, 1.0), 1.0);
          }
        `,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);

      const backdrop = makeToBackdrop(THREE);
      scene.add(backdrop.mesh);

      return {
        render(t) {
          const p = clamp(t.progress, 0, 1);
          mat.uniforms.uFrom.value = t.from;
          mat.uniforms.uProgress.value = p;
          backdrop.mat.uniforms.uTo.value = t.to;
          mesh.visible = p < 1 - 1e-5;

          T.render(scene, camera, rt, 0x000000, 1);
          T.copy(rt.texture, t.out);
        },
        dispose() {
          geo.dispose();
          mat.dispose();
          backdrop.geo.dispose();
          backdrop.mat.dispose();
        },
      };
    },
  },

  {
    name: 'tiles',
    aliases: {
      'tile-flip': {},
      'flip-grid': {},
      'grid-flip': {},
      'checker-flip': { pattern: 'random' },
      'mosaic-flip': { cols: 12, rows: 7 },
      'radial-tiles': { pattern: 'radial' },
    },
    describe: 'A 3D grid of tiles flipping 180° in a staggered wave to reveal the incoming scene on their backs; cols and rows (grid dimensions), direction (wave travel for linear pattern), pattern (linear, radial or random), axis (horizontal or vertical tile spin), stagger (wave spread 0..0.85), shadow (0..1) and bg (colour or empty for blurred mix).',
    duration: 1.0,
    ease: 'linear',
    options: { cols: 8, rows: 5, direction: 'right', pattern: 'linear', axis: 'horizontal', stagger: 0.55, perspective: 40, shadow: 0.65, bg: '' },
    enums: { pattern: ['linear', 'radial', 'random'], axis: ['horizontal', 'vertical'] },
    create(T) {
      const { THREE, ratio } = T;
      const opt = T.options;
      const cols = Math.round(clamp(Number(opt.cols ?? 8), 1, 40));
      const rows = Math.round(clamp(Number(opt.rows ?? 5), 1, 30));
      const dir = parseDir(opt.direction, 'right');
      const pattern = String(opt.pattern || 'linear').toLowerCase();
      const vertical = String(opt.axis || 'horizontal').toLowerCase() === 'vertical';
      const stagger = clamp(Number(opt.stagger ?? 0.55), 0, 0.85);
      const fov = clamp(Number(opt.perspective) || 40, 15, 70);
      const shadow = clamp(Number(opt.shadow ?? 0.65), 0, 1);
      const rng = makeRng(cols * 31 + rows * 97 + 7);

      const { camera } = T.planeCamera(fov);
      const scene = new THREE.Scene();
      const rt = T.target('scene', { depth: true, float: false });

      const tileW = ratio / cols;
      const tileH = 1.0 / rows;
      const total = cols * rows;

      const cells = new Float32Array(total * 2);
      const rawDelays = new Float32Array(total);
      let dMin = Infinity;
      let dMax = -Infinity;

      let idx = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          cells[idx * 2] = c;
          cells[idx * 2 + 1] = r;
          const x = ((c + 0.5) / cols - 0.5) * ratio;
          const y = (r + 0.5) / rows - 0.5;
          let d = 0;
          if (pattern === 'radial') d = Math.hypot(x, y) + (rng() - 0.5) * 0.06;
          else if (pattern === 'random') d = rng();
          else d = x * dir[0] + y * dir[1] + (-x * dir[1] + y * dir[0]) * 0.14 + (rng() - 0.5) * 0.12;
          rawDelays[idx] = d;
          if (d < dMin) dMin = d;
          if (d > dMax) dMax = d;
          idx++;
        }
      }

      const delays = new Float32Array(total);
      const span = dMax - dMin;
      for (let i = 0; i < total; i++) delays[i] = span > 1e-6 ? (rawDelays[i] - dMin) / span : 0;

      const baseGeo = new THREE.PlaneGeometry(tileW, tileH);
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = baseGeo.index;
      geo.attributes.position = baseGeo.attributes.position;
      geo.attributes.normal = baseGeo.attributes.normal;
      geo.attributes.uv = baseGeo.attributes.uv;
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
      geo.setAttribute('aDelay', new THREE.InstancedBufferAttribute(delays, 1));
      geo.instanceCount = total;

      // Flip sign matches wave travel direction naturally.
      const spinSign = vertical ? (dir[1] < 0 ? 1 : -1) : (dir[0] < 0 ? -1 : 1);

      const mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: {
          uFrom: { value: null },
          uTo: { value: null },
          uProgress: { value: 0 },
          uGrid: { value: new THREE.Vector2(cols, rows) },
          uTileSize: { value: new THREE.Vector2(tileW, tileH) },
          uRatio: { value: ratio },
          uStagger: { value: stagger },
          uVertical: { value: vertical ? 1.0 : 0.0 },
          uSpinSign: { value: spinSign },
          uShadow: { value: shadow },
        },
        vertexShader: /* glsl */ `
          in vec2 aCell;
          in float aDelay;
          uniform float uProgress;
          uniform vec2 uGrid;
          uniform vec2 uTileSize;
          uniform float uRatio;
          uniform float uStagger;
          uniform float uVertical;
          uniform float uSpinSign;
          out vec2 vCell;
          out vec2 vLocalUv;
          out vec3 vNormal;

          void main() {
            vCell = aCell;
            vLocalUv = uv;

            float tp = clamp((uProgress - aDelay * uStagger) / max(1.0 - uStagger, 0.05), 0.0, 1.0);
            float e = tp < 0.5 ? 4.0 * tp * tp * tp : 1.0 - pow(-2.0 * tp + 2.0, 3.0) * 0.5;
            float ang = e * 3.14159265359 * uSpinSign;
            float ca = cos(ang);
            float sa = sin(ang);

            float midSin = sin(3.14159265359 * e);
            // Slight gap shrinkage while mid-flip reveals crisp individual tile edges, zero gap at e = 0 and e = 1.
            vec3 p = position * (1.0 - 0.06 * midSin);
            vec3 n = normal;
            if (uVertical < 0.5) {
              p = vec3(p.x * ca + p.z * sa, p.y, -p.x * sa + p.z * ca);
              n = vec3(n.x * ca + n.z * sa, n.y, -n.x * sa + n.z * ca);
            } else {
              p = vec3(p.x, p.y * ca - p.z * sa, p.y * sa + p.z * ca);
              n = vec3(n.x, n.y * ca - n.z * sa, n.y * sa + n.z * ca);
            }

            // Slight Z pullback while mid-flip keeps neighboring tile corners from clipping in front of the camera.
            float zPull = -0.14 * max(uTileSize.x, uTileSize.y) * midSin;
            vec2 center = vec2(-uRatio * 0.5 + (aCell.x + 0.5) * uTileSize.x, -0.5 + (aCell.y + 0.5) * uTileSize.y);
            vec3 worldP = vec3(center, zPull) + p;

            vNormal = normalize(normalMatrix * n);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(worldP, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D uFrom;
          uniform sampler2D uTo;
          uniform vec2 uGrid;
          uniform float uVertical;
          uniform float uShadow;
          in vec2 vCell;
          in vec2 vLocalUv;
          in vec3 vNormal;
          out vec4 fragColor;

          void main() {
            vec3 col;
            if (gl_FrontFacing) {
              vec2 uvA = (vCell + vLocalUv) / uGrid;
              col = texture(uFrom, clamp(uvA, 0.0, 1.0)).rgb;
            } else {
              vec2 localB = uVertical > 0.5 ? vec2(vLocalUv.x, 1.0 - vLocalUv.y) : vec2(1.0 - vLocalUv.x, vLocalUv.y);
              vec2 uvB = (vCell + localB) / uGrid;
              col = texture(uTo, clamp(uvB, 0.0, 1.0)).rgb;
            }
            float ndotl = clamp(abs(vNormal.z), 0.0, 1.0);
            float shade = mix(1.0 - uShadow * 0.72, 1.0, pow(ndotl, 0.8));
            fragColor = vec4(col * shade, 1.0);
          }
        `,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);

      const backdrop = makeBlurBackdrop(THREE, T, opt.bg);
      scene.add(backdrop.mesh);

      return {
        render(t) {
          const p = clamp(t.progress, 0, 1);
          mat.uniforms.uFrom.value = t.from;
          mat.uniforms.uTo.value = t.to;
          mat.uniforms.uProgress.value = p;
          backdrop.mat.uniforms.uFrom.value = t.from;
          backdrop.mat.uniforms.uTo.value = t.to;
          backdrop.mat.uniforms.uMix.value = p;

          T.render(scene, camera, rt, 0x000000, 1);
          T.copy(rt.texture, t.out);
        },
        dispose() {
          geo.dispose();
          baseGeo.dispose();
          mat.dispose();
          backdrop.geo.dispose();
          backdrop.mat.dispose();
        },
      };
    },
  },

  {
    name: 'disintegrate',
    aliases: {
      dust: {},
      thanos: { direction: 'up-right', spread: 0.52, turbulence: 1.2 },
      'dust-away': { direction: 'right' },
      vaporize: { direction: 'up', turbulence: 1.3 },
      ash: { direction: 'up-left', drift: 1.25 },
    },
    describe: 'Particle disintegration (dust effect): the outgoing scene erodes in a turbulent wave along direction into thousands of coloured dust grains drifting away in 3D to reveal the incoming scene behind; direction (drift direction), density (particle density 0.3..1.5), turbulence (swirl), spread (active wave width 0.2..0.7), drift (travel distance) and size (grain scale).',
    duration: 1.1,
    ease: 'linear',
    options: { direction: 'up-right', density: 1.0, turbulence: 1.0, spread: 0.30, drift: 1.0, size: 1.0 },
    create(T) {
      const { THREE, ratio, height } = T;
      const opt = T.options;
      const dir = parseDir(opt.direction, 'up-right');
      const density = clamp(Number(opt.density ?? 1.0), 0.25, 1.5);
      const turbulence = clamp(Number(opt.turbulence ?? 1.0), 0, 3);
      const spread = clamp(Number(opt.spread ?? 0.30), 0.16, 0.65);
      const drift = clamp(Number(opt.drift ?? 1.0), 0.2, 3);
      const size = clamp(Number(opt.size ?? 1.0), 0.3, 3);
      const rng = makeRng(1337);

      const { camera, distance } = T.planeCamera(40);
      const scene = new THREE.Scene();
      const rt = T.target('scene', { depth: false, float: false });

      // Shared GLSL erosion field used by both the full-res base layer and the particle emitter so dust spawns right
      // at the crumbling boundary.
      const ERODE_GLSL = /* glsl */ `
        ${T.glsl}
        float erodeMask(vec2 uv, vec2 dir, float r) {
          vec2 p = aspectUv(uv, r);
          float ext = max(0.5 * (abs(dir.x) * r + abs(dir.y)), 0.001);
          float grad = clamp(0.5 - dot(p, dir) / (2.0 * ext), 0.0, 1.0);
          float n = fbm(uv * vec2(r, 1.0) * 4.5 + vec2(3.1, 7.4));
          return clamp(grad * 0.72 + n * 0.28, 0.0, 1.0);
        }
      `;

      // Layer 1: full-resolution base plane showing crisp A where intact and crisp B where eroded.
      const baseGeo = new THREE.PlaneGeometry(2, 2);
      const baseMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uFrom: { value: null },
          uTo: { value: null },
          uProgress: { value: 0 },
          uDir: { value: new THREE.Vector2(dir[0], dir[1]) },
          uRatio: { value: ratio },
          uSpread: { value: spread },
        },
        vertexShader: /* glsl */ `
          out vec2 vUv;
          void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D uFrom;
          uniform sampler2D uTo;
          uniform float uProgress;
          uniform vec2 uDir;
          uniform float uRatio;
          uniform float uSpread;
          in vec2 vUv;
          out vec4 fragColor;
          ${ERODE_GLSL}
          void main() {
            if (uProgress <= 1e-5) { fragColor = vec4(texture(uFrom, vUv).rgb, 1.0); return; }
            if (uProgress >= 1.0 - 1e-5) { fragColor = vec4(texture(uTo, vUv).rgb, 1.0); return; }
            float pad = 0.025;
            float span = max(1.0 - uSpread - 2.0 * pad, 0.1);
            float m = erodeMask(vUv, uDir, uRatio);
            float grain = (hash12(floor(vUv * vec2(160.0 * uRatio, 160.0))) - 0.5) * 0.05;
            float t0 = pad + m * span;
            float age = (uProgress - t0) / uSpread + grain;
            float gone = smoothstep(-0.04, 0.025, age);
            vec3 a = texture(uFrom, vUv).rgb;
            vec3 b = texture(uTo, vUv).rgb;
            // Subtle crumbling darkening right along the breaking edge.
            float edge = smoothstep(-0.06, -0.01, age) * (1.0 - gone);
            a *= 1.0 - 0.18 * edge;
            fragColor = vec4(mix(a, b, gone), 1.0);
          }
        `,
      });
      const baseMesh = new THREE.Mesh(baseGeo, baseMat);
      baseMesh.frustumCulled = false;
      baseMesh.renderOrder = -10;
      scene.add(baseMesh);

      // Layer 2: jittered 3D dust grains (strictly <= 18,000 particles for software GPU speed).
      const targetCount = Math.min(18000, Math.max(1500, Math.round(density * 12000)));
      const pCols = Math.max(20, Math.round(Math.sqrt(targetCount * ratio)));
      const pRows = Math.max(12, Math.min(Math.floor(18000 / pCols), Math.round(targetCount / pCols)));
      const pTotal = pCols * pRows;

      const pPos = new Float32Array(pTotal * 3);
      const pUv = new Float32Array(pTotal * 2);
      const pRand = new Float32Array(pTotal * 4);
      let pi = 0;
      for (let r = 0; r < pRows; r++) {
        for (let c = 0; c < pCols; c++) {
          const u = clamp((c + 0.1 + rng() * 0.8) / pCols, 0.001, 0.999);
          const v = clamp((r + 0.1 + rng() * 0.8) / pRows, 0.001, 0.999);
          pPos[pi * 3] = (u - 0.5) * ratio;
          pPos[pi * 3 + 1] = v - 0.5;
          pPos[pi * 3 + 2] = 0;
          pUv[pi * 2] = u;
          pUv[pi * 2 + 1] = v;
          pRand[pi * 4] = rng();
          pRand[pi * 4 + 1] = rng();
          pRand[pi * 4 + 2] = rng();
          pRand[pi * 4 + 3] = rng();
          pi++;
        }
      }

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('aUv', new THREE.BufferAttribute(pUv, 2));
      pGeo.setAttribute('aRand', new THREE.BufferAttribute(pRand, 4));

      const pMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uFrom: { value: null },
          uProgress: { value: 0 },
          uDir: { value: new THREE.Vector2(dir[0], dir[1]) },
          uRatio: { value: ratio },
          uSpread: { value: spread },
          uDrift: { value: drift },
          uTurb: { value: turbulence },
          uSize: { value: size },
          uDistance: { value: distance },
          uResY: { value: height },
        },
        vertexShader: /* glsl */ `
          in vec2 aUv;
          in vec4 aRand;
          uniform sampler2D uFrom;
          uniform float uProgress;
          uniform vec2 uDir;
          uniform float uRatio;
          uniform float uSpread;
          uniform float uDrift;
          uniform float uTurb;
          uniform float uSize;
          uniform float uDistance;
          uniform float uResY;
          out vec3 vColor;
          out float vAlpha;
          out float vAge;
          ${ERODE_GLSL}
          void main() {
            float pad = 0.025;
            float span = max(1.0 - uSpread - 2.0 * pad, 0.1);
            float m = erodeMask(aUv, uDir, uRatio);
            float t0 = pad + m * span + (aRand.x - 0.5) * 0.02;
            float age = (uProgress - t0) / uSpread;

            if (age <= -0.02 || age >= 1.0) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              gl_PointSize = 0.0;
              vColor = vec3(0.0);
              vAlpha = 0.0;
              vAge = 0.0;
              return;
            }

            float a = clamp((age + 0.02) / 1.02, 0.0, 1.0);
            vAge = a;
            vColor = textureLod(uFrom, aUv, 0.0).rgb;

            float speed = (0.40 + 0.72 * aRand.x) * uDrift;
            vec2 perp = vec2(-uDir.y, uDir.x);
            float ph1 = aUv.x * 9.0 + aUv.y * 6.5 + a * 4.8 + aRand.z * TAU;
            float ph2 = aUv.x * 15.0 - aUv.y * 12.0 + a * 7.4 + aRand.y * TAU;
            vec2 swirl = vec2(
              sin(ph1) * 0.65 + cos(ph2) * 0.35,
              cos(ph1 * 1.13) * 0.65 - sin(ph2 * 0.91) * 0.35
            ) * uTurb * a * (0.12 + 0.24 * a);

            vec2 dxy = uDir * (pow(a, 1.25) * 0.76 * speed) + perp * ((aRand.y - 0.5) * 0.30 * a * speed) + swirl;
            float dz = ((aRand.z - 0.35) * 0.50 * a + sin(ph1) * 0.08 * a * uTurb) * uDrift;

            vec3 pos = vec3(position.x + dxy.x, position.y + dxy.y, clamp(dz, -0.75, uDistance * 0.62));
            float persp = uDistance / max(0.25, uDistance - pos.z);
            float scaleY = uResY / 270.0;
            float env = smoothstep(0.0, 0.05, a) * (1.0 - 0.42 * a);
            gl_PointSize = clamp(scaleY * (2.1 + 3.0 * aRand.w) * uSize * persp * env, 0.0, 24.0 * scaleY);
            vAlpha = smoothstep(0.0, 0.06, a) * pow(1.0 - a, 0.95);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          in vec3 vColor;
          in float vAlpha;
          in float vAge;
          out vec4 fragColor;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float r2 = dot(c, c);
            if (r2 > 0.25) discard;
            float soft = smoothstep(0.25, 0.04, r2);
            float alpha = vAlpha * soft;
            if (alpha <= 0.004) discard;
            fragColor = vec4(vColor * (1.0 - 0.12 * vAge), alpha);
          }
        `,
      });

      const points = new THREE.Points(pGeo, pMat);
      points.frustumCulled = false;
      points.renderOrder = 1;
      scene.add(points);

      return {
        render(t) {
          const p = clamp(t.progress, 0, 1);
          baseMat.uniforms.uFrom.value = t.from;
          baseMat.uniforms.uTo.value = t.to;
          baseMat.uniforms.uProgress.value = p;
          pMat.uniforms.uFrom.value = t.from;
          pMat.uniforms.uProgress.value = p;
          points.visible = p > 1e-5 && p < 1 - 1e-5;

          T.render(scene, camera, rt, 0x000000, 1);
          T.copy(rt.texture, t.out);
        },
        dispose() {
          baseGeo.dispose();
          baseMat.dispose();
          pGeo.dispose();
          pMat.dispose();
        },
      };
    },
  },

  {
    name: 'cloth',
    aliases: {
      peel: {},
      'cloth-peel': {},
      'sheet-peel': {},
      'curtain-pull': { direction: 'right', billow: 1.2 },
      drape: { gravity: 1.3 },
    },
    describe: 'A 3D Verlet cloth sheet peel: the outgoing scene detaches from a corner or edge and billows away with realistic fabric folds, ripples and a dynamic cast shadow over the incoming scene; direction (pull direction, up-left by default), ripples (fabric flutter), gravity (sag), billow (3D lift) and shadow (fold lighting & cast shadow 0..1).',
    duration: 1.05,
    ease: 'linear',
    options: { direction: 'up-left', ripples: 1.0, gravity: 0.7, billow: 1.0, shadow: 0.7 },
    create(T) {
      const { THREE, ratio } = T;
      const opt = T.options;
      const dir = parseDir(opt.direction, 'up-left');
      const ripples = clamp(Number(opt.ripples ?? 1.0), 0, 3);
      const gravity = clamp(Number(opt.gravity ?? 0.7), 0, 3);
      const billow = clamp(Number(opt.billow ?? 1.0), 0, 2.5);
      const shadow = clamp(Number(opt.shadow ?? 0.7), 0, 1);

      const { camera, distance } = T.planeCamera(40);
      const scene = new THREE.Scene();
      const rt = T.target('scene', { depth: true, float: false });

      // Verlet cloth grid: 32 x 18 quads (627 vertices) — smooth 3D fabric creases and fast CPU relaxation.
      const nx = 32;
      const ny = 18;
      const nx1 = nx + 1;
      const ny1 = ny + 1;
      const vCount = nx1 * ny1;
      const hw = ratio * 0.5;
      const hh = 0.5;
      const dxStep = ratio / nx;
      const dyStep = 1.0 / ny;
      const diagStep = Math.hypot(dxStep, dyStep);
      const ext = 0.5 * (Math.abs(dir[0]) * ratio + Math.abs(dir[1]));
      // Use the actual frame span along dir (2 * ext) so cardinal up/down and left/right peel at the same balanced pace.
      const totalTravel = (2.0 * ext) * 2.32;

      const rest = new Float32Array(vCount * 3);
      const cur = new Float32Array(vCount * 3);
      const prev = new Float32Array(vCount * 3);
      const uvs = new Float32Array(vCount * 2);
      const sNorm = new Float32Array(vCount);
      const release = new Float32Array(vCount);
      const isGrabbed = new Uint8Array(vCount);

      for (let j = 0; j < ny1; j++) {
        const v = j / ny;
        const y = -hh + v;
        for (let i = 0; i < nx1; i++) {
          const u = i / nx;
          const x = -hw + u * ratio;
          const k = j * nx1 + i;
          rest[k * 3] = x;
          rest[k * 3 + 1] = y;
          rest[k * 3 + 2] = 0;
          uvs[k * 2] = u;
          uvs[k * 2 + 1] = v;

          const s = x * dir[0] + y * dir[1];
          const sn = clamp((s + ext) / Math.max(2 * ext, 1e-5), 0, 1);
          sNorm[k] = sn;
          // Grab the leading corner/edge; slight pinch for cardinal directions gives organic curtain ripples.
          const cross = Math.abs(-x * dir[1] + y * dir[0]);
          const isDiag = Math.abs(dir[0]) > 0.1 && Math.abs(dir[1]) > 0.1;
          isGrabbed[k] = sn <= (isDiag ? 0.11 : 0.06) && (isDiag || cross <= 0.46 * Math.max(ratio, 1)) ? 1 : 0;
          release[k] = sn * 0.58;
        }
      }

      // Structural + diagonal shear distance constraints: flat arrays for GC-free tight inner loop.
      const cA = [];
      const cB = [];
      const cLen = [];
      const cStiff = [];
      const addConstraint = (a, b, len, stiff) => { cA.push(a); cB.push(b); cLen.push(len); cStiff.push(stiff); };
      for (let j = 0; j < ny1; j++) {
        for (let i = 0; i < nx1; i++) {
          const k = j * nx1 + i;
          if (i < nx) addConstraint(k, k + 1, dxStep, 0.96);
          if (j < ny) addConstraint(k, k + nx1, dyStep, 0.96);
          if (i < nx && j < ny) {
            addConstraint(k, k + nx1 + 1, diagStep, 0.65);
            addConstraint(k + 1, k + nx1, diagStep, 0.65);
          }
        }
      }
      const nConstraints = cA.length;

      const indices = [];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const k = j * nx1 + i;
          indices.push(k, k + 1, k + nx1 + 1, k, k + nx1 + 1, k + nx1);
        }
      }

      const clothGeo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(cur, 3);
      clothGeo.setAttribute('position', posAttr);
      clothGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      clothGeo.setIndex(indices);

      // Layer 1: exact incoming scene B background (drawn first, depthWrite: false).
      const bgGeo = new THREE.PlaneGeometry(2, 2);
      const bgMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: { uTo: { value: null } },
        vertexShader: /* glsl */ `
          out vec2 vUv;
          void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D uTo;
          in vec2 vUv;
          out vec4 fragColor;
          void main() { fragColor = vec4(texture(uTo, vUv).rgb, 1.0); }
        `,
      });
      const bgMesh = new THREE.Mesh(bgGeo, bgMat);
      bgMesh.frustumCulled = false;
      bgMesh.renderOrder = -10;
      scene.add(bgMesh);

      // Layer 2: dynamic projected shadow of the cloth mesh onto the z = 0 plane over B.
      const shadowMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.DoubleSide,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uShadow: { value: shadow },
          uEnv: { value: 0 },
        },
        vertexShader: /* glsl */ `
          out float vLift;
          void main() {
            vLift = max(0.0, position.z);
            vec3 proj = vec3(position.x - vLift * 0.16, position.y - vLift * 0.22, 0.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(proj, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform float uShadow;
          uniform float uEnv;
          in float vLift;
          out vec4 fragColor;
          void main() {
            float a = smoothstep(0.002, 0.14, vLift) * 0.28 * uShadow * uEnv;
            if (a <= 0.002) discard;
            fragColor = vec4(0.0, 0.0, 0.0, a);
          }
        `,
      });
      const shadowMesh = new THREE.Mesh(clothGeo, shadowMat);
      shadowMesh.frustumCulled = false;
      shadowMesh.renderOrder = -5;
      scene.add(shadowMesh);

      // Layer 3: double-sided lit 3D cloth mesh (front: A with fold lighting, back: lighter linen reverse of A).
      const clothMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: {
          uFrom: { value: null },
          uShadow: { value: shadow },
          uEnv: { value: 0 },
        },
        vertexShader: /* glsl */ `
          out vec2 vUv;
          out vec3 vNormal;
          void main() {
            vUv = uv;
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D uFrom;
          uniform float uShadow;
          uniform float uEnv;
          in vec2 vUv;
          in vec3 vNormal;
          out vec4 fragColor;
          void main() {
            vec3 tex = texture(uFrom, clamp(vUv, 0.0, 1.0)).rgb;
            vec3 N = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
            vec3 L = normalize(vec3(0.35, 0.45, 1.0));
            // Divided by L.z so flat front-facing cloth (N = (0,0,1)) is exactly 1.0 at p = 0.
            float ndl = dot(N, L) / L.z;
            float shade = clamp(mix(1.0, 0.36 + 0.64 * max(0.0, ndl), uShadow * uEnv), 0.22, 1.16);
            float sheen = pow(max(0.0, 1.0 - abs(N.z)), 2.5) * 0.08 * uShadow * uEnv;
            vec3 base = gl_FrontFacing ? tex : mix(tex, vec3(0.93, 0.92, 0.90), 0.38);
            fragColor = vec4(clamp(base * shade + sheen, 0.0, 1.0), 1.0);
          }
        `,
      });
      const clothMesh = new THREE.Mesh(clothGeo, clothMat);
      clothMesh.frustumCulled = false;
      clothMesh.renderOrder = 0;
      scene.add(clothMesh);

      let simP = -1;
      const maxZ = distance * 0.46;

      function resetCloth() {
        cur.set(rest);
        prev.set(rest);
        simP = 0;
      }

      function stepSub(q, dq) {
        const pull = totalTravel * Math.pow(q, 1.24);
        const liftBase = billow * 0.34 * Math.sin(Math.PI * Math.min(q * 1.08, 1.0));
        const dtScale = clamp(dq / 0.012, 0.2, 1.8);
        const damp = Math.pow(0.91, dtScale);
        const tailSweep = q > 0.88 ? Math.pow((q - 0.88) / 0.12, 2) : 0;

        for (let k = 0; k < vCount; k++) {
          const i3 = k * 3;
          if (isGrabbed[k]) {
            const u = uvs[k * 2];
            const v = uvs[k * 2 + 1];
            const flut = ripples * 0.04 * Math.sin(q * 16 + u * 8 + v * 6) * Math.sin(Math.PI * q);
            const tx = rest[i3] + dir[0] * pull;
            const ty = rest[i3 + 1] + dir[1] * pull - gravity * 0.12 * q * q;
            const tz = clamp(liftBase + flut, 0, maxZ);
            cur[i3] = prev[i3] = tx;
            cur[i3 + 1] = prev[i3 + 1] = ty;
            cur[i3 + 2] = prev[i3 + 2] = tz;
            continue;
          }
          if (q <= release[k]) {
            cur[i3] = prev[i3] = rest[i3];
            cur[i3 + 1] = prev[i3 + 1] = rest[i3 + 1];
            cur[i3 + 2] = prev[i3 + 2] = 0;
            continue;
          }

          const x = cur[i3];
          const y = cur[i3 + 1];
          const z = cur[i3 + 2];
          let vx = (x - prev[i3]) * damp;
          let vy = (y - prev[i3 + 1]) * damp;
          let vz = (z - prev[i3 + 2]) * damp;
          prev[i3] = x;
          prev[i3 + 1] = y;
          prev[i3 + 2] = z;

          const u = uvs[k * 2];
          const v = uvs[k * 2 + 1];
          const w1 = Math.sin(u * 10.5 - q * 16.0 + v * 5.2);
          const w2 = Math.cos(u * 15.0 + v * 11.5 - q * 21.0);
          const wave = w1 * 0.62 + w2 * 0.38;

          vx += (dir[0] * (0.0018 + 0.014 * tailSweep)) * dtScale;
          vy += (dir[1] * (0.0018 + 0.014 * tailSweep) - gravity * 0.0020 * (1 - 0.8 * tailSweep)) * dtScale;
          vz += (ripples * wave * 0.0026 + billow * 0.0014 * Math.sin(Math.PI * q)) * dtScale;

          cur[i3] = x + vx;
          cur[i3 + 1] = y + vy;
          cur[i3 + 2] = clamp(z + vz, 0.002, maxZ);
        }

        // Gauss-Seidel constraint relaxation.
        for (let iter = 0; iter < 5; iter++) {
          for (let c = 0; c < nConstraints; c++) {
            const a = cA[c];
            const b = cB[c];
            const wA = isGrabbed[a] || q <= release[a] ? 0 : 1;
            const wB = isGrabbed[b] || q <= release[b] ? 0 : 1;
            const wSum = wA + wB;
            if (wSum === 0) continue;

            const a3 = a * 3;
            const b3 = b * 3;
            const dx = cur[b3] - cur[a3];
            const dy = cur[b3 + 1] - cur[a3 + 1];
            const dz = cur[b3 + 2] - cur[a3 + 2];
            const dist = Math.hypot(dx, dy, dz);
            if (dist < 1e-6) continue;

            const corr = ((dist - cLen[c]) / dist) * (cStiff[c] / wSum);
            if (wA) {
              cur[a3] += dx * corr;
              cur[a3 + 1] += dy * corr;
              cur[a3 + 2] = clamp(cur[a3 + 2] + dz * corr, 0.002, maxZ);
            }
            if (wB) {
              cur[b3] -= dx * corr;
              cur[b3 + 1] -= dy * corr;
              cur[b3 + 2] = clamp(cur[b3 + 2] - dz * corr, 0.002, maxZ);
            }
          }
        }
      }

      resetCloth();
      clothGeo.computeVertexNormals();

      return {
        render(t) {
          const p = clamp(t.progress, 0, 1);
          if (p <= 1e-5 || simP < 0 || p < simP - 1e-4) {
            resetCloth();
            if (p > 1e-5) {
              const steps = Math.max(1, Math.ceil(p / 0.012));
              const dq = p / steps;
              for (let s = 1; s <= steps; s++) stepSub(s * dq, dq);
              simP = p;
            }
          } else if (p > simP) {
            const dp = p - simP;
            const steps = Math.max(1, Math.ceil(dp / 0.012));
            const dq = dp / steps;
            for (let s = 1; s <= steps; s++) stepSub(simP + s * dq, dq);
            simP = p;
          }

          posAttr.needsUpdate = true;
          clothGeo.computeVertexNormals();

          const env = clamp(p / 0.06, 0, 1);
          bgMat.uniforms.uTo.value = t.to;
          clothMat.uniforms.uFrom.value = t.from;
          clothMat.uniforms.uEnv.value = env;
          shadowMat.uniforms.uEnv.value = env * clamp((1 - p) / 0.06, 0, 1);

          const active = p < 1 - 1e-5;
          clothMesh.visible = active;
          shadowMesh.visible = active && p > 1e-5;

          T.render(scene, camera, rt, 0x000000, 1);
          T.copy(rt.texture, t.out);
        },
        dispose() {
          clothGeo.dispose();
          clothMat.dispose();
          shadowMat.dispose();
          bgGeo.dispose();
          bgMat.dispose();
        },
      };
    },
  },
];
