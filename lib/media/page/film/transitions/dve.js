// Class 4, 3D DVE (digital video effects): cube turns, card flips, page curls, doorways and paper folds.
// Every transition renders in display sRGB space so p = 0 matches the outgoing frame (A) and p = 1 matches the
// incoming frame (B) exactly.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Parse a cardinal direction string ('left' | 'right' | 'up' | 'down').
function cardinalDir(v, fallback = 'left') {
  const s = String(v || fallback).toLowerCase().replace(/[\s_]+/g, '-');
  if (s === 'left' || s === 'right' || s === 'up' || s === 'down') return s;
  if (s.includes('left')) return 'left';
  if (s.includes('right')) return 'right';
  if (s.includes('up')) return 'up';
  if (s.includes('down')) return 'down';
  return fallback;
}

// Parse an optional background colour: empty string -> darkened blurred mix of A and B; colour string -> solid RGB.
function parseBg(T, v) {
  if (typeof v === 'string' && v.trim()) return { use: 1, rgb: T.colour(v.trim()) };
  return { use: 0, rgb: [0, 0, 0] };
}

// Full-screen background quad drawn AFTER opaque 3D geometry (depthTest: true at z = 0.9999) so covered pixels are
// skipped by early-Z. Draws either a solid display-space colour or a darkened 9-tap blurred mix of A and B.
function makeBackdropMesh(THREE, ratio, bgInfo) {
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
      uRatio: { value: ratio },
      uUseBg: { value: bgInfo.use },
      uBg: { value: new THREE.Vector3(...bgInfo.rgb) },
    },
    vertexShader: /* glsl */ `
      out vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }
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
        if (uUseBg > 0.5) {
          fragColor = vec4(uBg, 1.0);
          return;
        }
        // a wide two-ring blur that turns from A to B quickly around the middle, so the two pictures' details never
        // sit on top of each other behind the card
        vec2 uv0 = (vUv - 0.5) / 1.08 + 0.5;
        float m = smoothstep(0.35, 0.65, uMix);
        vec3 acc = mix(texture(uFrom, clamp(uv0, 0.0, 1.0)).rgb, texture(uTo, clamp(uv0, 0.0, 1.0)).rgb, m) * 0.12;
        for (int ring = 1; ring <= 2; ring++) {
          vec2 r = vec2(0.032 / uRatio, 0.032) * float(ring);
          for (int i = 0; i < 8; i++) {
            float a = (float(i) + 0.5 * float(ring)) * 0.78539816;
            vec2 su = clamp(uv0 + vec2(cos(a), sin(a)) * r, 0.0, 1.0);
            acc += mix(texture(uFrom, su).rgb, texture(uTo, su).rgb, m) * 0.055;
          }
        }
        vec2 d = vUv - 0.5;
        float vig = clamp(1.0 - 0.7 * dot(d, d), 0.55, 1.0);
        fragColor = vec4(acc * 0.34 * vig, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return { mesh, geo, mat };
}

// Lit single-sided textured plane shader: exact 1.0 brightness when facing camera (normal.z == 1), darkening smoothly
// as the face turns away.
function makeFaceMaterial(THREE, shadowAmount) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.FrontSide,
    toneMapped: false,
    uniforms: {
      uMap: { value: null },
      uShadow: { value: shadowAmount },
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
      uniform sampler2D uMap;
      uniform float uShadow;
      in vec2 vUv;
      in vec3 vNormal;
      out vec4 fragColor;
      void main() {
        vec3 col = texture(uMap, clamp(vUv, 0.0, 1.0)).rgb;
        float ndotl = clamp(vNormal.z, 0.0, 1.0);
        float shade = mix(1.0 - uShadow * 0.68, 1.0, pow(ndotl, 0.85));
        fragColor = vec4(col * shade, 1.0);
      }
    `,
  });
}

export const transitions = [
  {
    name: 'cube',
    aliases: {
      'cube-left': { direction: 'left' },
      'cube-right': { direction: 'right' },
      'cube-up': { direction: 'up' },
      'cube-down': { direction: 'down' },
      '3d-cube': {},
      'box-turn': {},
    },
    describe: 'A 3D cube turn: the outgoing scene sits on the front face and turns 90° toward direction (left, right, up or down) to bring the incoming scene into full frame; perspective (fov degrees), shadow (edge shading 0..1), zoom (mid-turn pull-back) and bg (colour, or empty for a darkened blurred mix).',
    duration: 0.9,
    ease: 'inOutCubic',
    options: { direction: 'left', perspective: 40, shadow: 0.7, zoom: 0.25, bg: '' },
    create(T) {
      const { THREE, ratio } = T;
      const opt = T.options;
      const dir = cardinalDir(opt.direction, 'left');
      const vertical = dir === 'up' || dir === 'down';
      const fov = clamp(Number(opt.perspective) || 40, 15, 75);
      const shadow = clamp(Number(opt.shadow ?? 0.7), 0, 1);
      const zoom = clamp(Number(opt.zoom ?? 0.25), 0, 1.5);
      const bgInfo = parseBg(T, opt.bg);

      const { camera, distance } = T.planeCamera(fov);
      const scene = new THREE.Scene();
      const rt = T.target('scene', { depth: true, float: false });

      const half = vertical ? 0.5 : ratio * 0.5;
      const pivot = new THREE.Group();
      pivot.position.set(0, 0, -half);
      scene.add(pivot);

      const faceGeo = new THREE.PlaneGeometry(ratio, 1);
      const matA = makeFaceMaterial(THREE, shadow);
      const matB = makeFaceMaterial(THREE, shadow);

      const meshA = new THREE.Mesh(faceGeo, matA);
      meshA.position.set(0, 0, half);
      pivot.add(meshA);

      const meshB = new THREE.Mesh(faceGeo, matB);
      if (dir === 'left') {
        meshB.position.set(half, 0, 0);
        meshB.rotation.y = Math.PI / 2;
      } else if (dir === 'right') {
        meshB.position.set(-half, 0, 0);
        meshB.rotation.y = -Math.PI / 2;
      } else if (dir === 'up') {
        meshB.position.set(0, -half, 0);
        meshB.rotation.x = Math.PI / 2;
      } else {
        meshB.position.set(0, half, 0);
        meshB.rotation.x = -Math.PI / 2;
      }
      pivot.add(meshB);

      const backdrop = makeBackdropMesh(THREE, ratio, bgInfo);
      scene.add(backdrop.mesh);

      // Compute exact pull-back so the protruding shared corner stays inside the viewport at mid-turn.
      const cornerProtrude = half * (Math.SQRT2 - 1);
      const widthNeed = Math.max(0, (Math.SQRT2 - 1) * distance - half);
      const basePush = Math.max(cornerProtrude, widthNeed) * 1.15;

      return {
        render(t) {
          const p = clamp(t.progress, 0, 1);
          const angle = p * (Math.PI / 2);
          pivot.rotation.set(0, 0, 0);
          if (dir === 'left') pivot.rotation.y = -angle;
          else if (dir === 'right') pivot.rotation.y = angle;
          else if (dir === 'up') pivot.rotation.x = -angle;
          else pivot.rotation.x = angle;

          const bell = Math.sin(Math.PI * p);
          camera.position.z = distance + (basePush + zoom * distance * 0.45) * bell;
          camera.lookAt(0, 0, 0);

          matA.uniforms.uMap.value = t.from;
          matB.uniforms.uMap.value = t.to;
          backdrop.mat.uniforms.uFrom.value = t.from;
          backdrop.mat.uniforms.uTo.value = t.to;
          backdrop.mat.uniforms.uMix.value = p;

          T.render(scene, camera, rt, 0x000000, 1);
          T.copy(rt.texture, t.out);
        },
        dispose() {
          faceGeo.dispose();
          matA.dispose();
          matB.dispose();
          backdrop.geo.dispose();
          backdrop.mat.dispose();
        },
      };
    },
  },

  {
    name: 'flip',
    aliases: {
      'card-flip': {},
      'flip-left': { direction: 'left' },
      'flip-right': { direction: 'right' },
      'flip-up': { direction: 'up' },
      'flip-down': { direction: 'down' },
    },
    describe: 'A 3D card flip: the frame turns 180° around its vertical or horizontal axis (direction left, right, up or down) with the outgoing scene on the front and incoming scene on the back; perspective (fov degrees), shadow (edge-on shading 0..1), zoom (mid-flip pull-back) and bg (colour, or empty for a darkened blurred mix).',
    duration: 0.85,
    ease: 'inOutCubic',
    options: { direction: 'left', perspective: 40, shadow: 0.7, zoom: 0.25, bg: '' },
    create(T) {
      const { THREE, ratio } = T;
      const opt = T.options;
      const dir = cardinalDir(opt.direction, 'left');
      const vertical = dir === 'up' || dir === 'down';
      const fov = clamp(Number(opt.perspective) || 40, 15, 75);
      const shadow = clamp(Number(opt.shadow ?? 0.7), 0, 1);
      const zoom = clamp(Number(opt.zoom ?? 0.25), 0, 1.5);
      const bgInfo = parseBg(T, opt.bg);

      const { camera, distance } = T.planeCamera(fov);
      const scene = new THREE.Scene();
      const rt = T.target('scene', { depth: true, float: false });

      const cardGeo = new THREE.PlaneGeometry(ratio, 1);
      const cardMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: {
          uFrom: { value: null },
          uTo: { value: null },
          uVertical: { value: vertical ? 1.0 : 0.0 },
          uShadow: { value: shadow },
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
          uniform sampler2D uTo;
          uniform float uVertical;
          uniform float uShadow;
          in vec2 vUv;
          in vec3 vNormal;
          out vec4 fragColor;
          void main() {
            vec3 col;
            if (gl_FrontFacing) {
              col = texture(uFrom, clamp(vUv, 0.0, 1.0)).rgb;
            } else {
              vec2 buv = uVertical > 0.5 ? vec2(vUv.x, 1.0 - vUv.y) : vec2(1.0 - vUv.x, vUv.y);
              col = texture(uTo, clamp(buv, 0.0, 1.0)).rgb;
            }
            float ndotl = clamp(abs(vNormal.z), 0.0, 1.0);
            float shade = mix(1.0 - uShadow * 0.74, 1.0, pow(ndotl, 0.78));
            fragColor = vec4(col * shade, 1.0);
          }
        `,
      });

      const card = new THREE.Mesh(cardGeo, cardMat);
      scene.add(card);

      const backdrop = makeBackdropMesh(THREE, ratio, bgInfo);
      scene.add(backdrop.mesh);

      const halfEdge = vertical ? 0.5 : ratio * 0.5;

      return {
        render(t) {
          const p = clamp(t.progress, 0, 1);
          const angle = p * Math.PI;
          card.rotation.set(0, 0, 0);
          if (dir === 'left') card.rotation.y = -angle;
          else if (dir === 'right') card.rotation.y = angle;
          else if (dir === 'up') card.rotation.x = -angle;
          else card.rotation.x = angle;

          const bell = Math.sin(Math.PI * p);
          camera.position.z = distance + (halfEdge * 0.9 + zoom * distance * 0.55) * bell;
          camera.lookAt(0, 0, 0);

          cardMat.uniforms.uFrom.value = t.from;
          cardMat.uniforms.uTo.value = t.to;
          backdrop.mat.uniforms.uFrom.value = t.from;
          backdrop.mat.uniforms.uTo.value = t.to;
          backdrop.mat.uniforms.uMix.value = p;

          T.render(scene, camera, rt, 0x000000, 1);
          T.copy(rt.texture, t.out);
        },
        dispose() {
          cardGeo.dispose();
          cardMat.dispose();
          backdrop.geo.dispose();
          backdrop.mat.dispose();
        },
      };
    },
  },

  {
    name: 'page-curl',
    aliases: {
      'page-turn': { direction: 'left', radius: 0.16 },
      'page-peel': { direction: 'up-left' },
      'book-turn': { direction: 'left', radius: 0.18 },
      'curl-left': { direction: 'up-left' },
      'curl-right': { direction: 'up-right' },
    },
    describe: 'A 3D page curl: the outgoing scene peels off in a smooth cylindrical roll along direction (up-left from the bottom-right corner by default, or any cardinal/diagonal direction), showing a lighter mirrored back face and a soft cast shadow over the incoming scene; radius (curl size 0.04..0.35), shadow (0..1) and back (image visibility on back of page 0..1).',
    duration: 1.0,
    ease: 'linear',
    options: { direction: 'up-left', radius: 0.15, shadow: 0.65, back: 0.55 },
    glsl: /* glsl */ `
vec2 uvFromAspect(vec2 q) { return vec2(q.x / ratio + 0.5, q.y + 0.5); }

vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 1e-5) return getFromColor(uv);
  if (p >= 1.0 - 1e-5) return getToColor(uv);

  float R = clamp(radius, 0.03, 0.42);
  float shAmt = clamp(shadow, 0.0, 1.0);
  float backAmt = clamp(back, 0.0, 1.0);
  vec2 dir = normalize(direction);
  float extent = 0.5 * (abs(dir.x) * ratio + abs(dir.y));

  // Roll tangent line sweeps from the starting corner (-extent) past the far corner so the entire curled flap exits.
  float cStart = -extent;
  float cEnd = extent + (0.5 * PI + 0.14) * R;
  float c = mix(cStart, cEnd, p);

  vec2 P = aspectUv(uv, ratio);
  float s = dot(P, dir);
  float dx = s - c;
  float edgeEnv = smoothstep(0.0, 0.05, p) * smoothstep(1.0, 0.94, p);

  // Region 1: ahead of the roll tangent (dx >= 0): flattened curled-over back flap over still-flat A.
  if (dx >= 0.0) {
    float sFlatBack = c - dx - PI * R;
    vec2 uvBack = uvFromAspect(P + (sFlatBack - s) * dir);
    float sdFlap = sdBox(uvBack - 0.5, vec2(0.5));
    if (sdFlap <= 0.0) {
      vec3 aBack = getFromColor(uvBack).rgb;
      vec3 paper = mix(vec3(0.95, 0.94, 0.91), aBack, backAmt);
      float flapShade = mix(1.0, 0.91 + 0.09 * exp(-dx / max(R * 1.4, 0.02)), shAmt);
      return vec4(paper * flapShade, 1.0);
    }
    vec3 aCol = getFromColor(uv).rgb;
    float flapSh = exp(-sdFlap / max(R * 0.45, 0.02)) * shAmt * 0.52 * edgeEnv;
    // Slight crease shadow right beside the roll edge when the flap has passed this lateral position.
    float creaseSh = exp(-dx / max(R * 0.35, 0.02)) * exp(-sdFlap * 6.0) * shAmt * 0.22 * edgeEnv;
    return vec4(aCol * (1.0 - clamp(flapSh + creaseSh, 0.0, 0.72)), 1.0);
  }

  // Region 2: across the cylinder overhang (-R <= dx < 0): upper half is back of A, lower half is front of A, else B.
  if (dx > -R) {
    float u = clamp(-dx / R, 0.0, 1.0);
    float a1 = asin(u);
    float a2 = PI - a1;

    vec2 uvBack = uvFromAspect(P + (c - R * a2 - s) * dir);
    if (inside(uvBack)) {
      vec3 aBack = getFromColor(uvBack).rgb;
      vec3 paper = mix(vec3(0.95, 0.94, 0.91), aBack, backAmt);
      float nz = sqrt(max(0.0, 1.0 - u * u));
      float cylShade = mix(1.0, 0.46 + 0.54 * pow(nz, 0.65), shAmt);
      float spec = pow(max(0.0, sin(a2 - 0.52)), 8.0) * 0.16 * shAmt;
      return vec4(clamp(paper * cylShade + spec, 0.0, 1.0), 1.0);
    }

    vec2 uvFront = uvFromAspect(P + (c - R * a1 - s) * dir);
    if (inside(uvFront)) {
      vec3 aFront = getFromColor(uvFront).rgb;
      float nz = sqrt(max(0.0, 1.0 - u * u));
      float frontShade = mix(1.0, 0.65 + 0.35 * nz, shAmt);
      return vec4(aFront * frontShade, 1.0);
    }
  }

  // Region 3: revealed B underneath, with a soft cast shadow hugging the rolling page.
  vec3 bCol = getToColor(uv).rgb;
  float peeled = max(0.0, c + extent);
  float rimArc = min(peeled / R, 0.5 * PI);
  float sRim = c - R * sin(rimArc);
  float behindDist = max(0.0, sRim - s);
  vec2 uvNear = uvFromAspect(P + (max(-extent, c - R * rimArc) - s) * dir);
  float latDist = max(0.0, sdBox(uvNear - 0.5, vec2(0.5)));
  float bDist = length(vec2(behindDist, latDist));
  float bSh = exp(-bDist / max(R * 0.95, 0.03)) * shAmt * 0.60 * edgeEnv;
  return vec4(bCol * (1.0 - bSh), 1.0);
}
`,
  },

  {
    name: 'door',
    aliases: {
      doorway: {},
      doors: {},
      'saloon-doors': {},
      'door-vertical': { axis: 'vertical' },
      'door-in': { swing: 'in' },
    },
    describe: 'A 3D doorway: the outgoing scene splits down the middle into two doors that swing open in perspective to reveal the incoming scene zooming smoothly toward the viewer; axis (horizontal or vertical), swing (out toward camera or in away), zoom (starting scale of incoming scene 0.5..1), perspective (fov) and shadow (0..1).',
    duration: 0.9,
    ease: 'inOutSine',
    options: { axis: 'horizontal', swing: 'out', zoom: 0.86, perspective: 40, shadow: 0.65 },
    enums: { axis: ['horizontal', 'vertical'], swing: ['out', 'in'] },
    create(T) {
      const { THREE, ratio } = T;
      const opt = T.options;
      const vertical = String(opt.axis || 'horizontal').toLowerCase() === 'vertical';
      const swingIn = String(opt.swing || 'out').toLowerCase() === 'in';
      const startZoom = clamp(Number(opt.zoom ?? 0.8), 0.45, 1.0);
      const fov = clamp(Number(opt.perspective) || 40, 15, 60);
      const shadow = clamp(Number(opt.shadow ?? 0.65), 0, 1);

      const { camera, distance } = T.planeCamera(fov);
      const scene = new THREE.Scene();
      const rt = T.target('scene', { depth: true, float: false });

      // Helper to build a door half-plane with remapped UVs and local offset from its outer hinge.
      function makeDoorGeo(w, h, u0, u1, v0, v1, ox, oy) {
        const g = new THREE.PlaneGeometry(w, h);
        g.translate(ox, oy, 0);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
          uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
        }
        uv.needsUpdate = true;
        return g;
      }

      const matA = makeFaceMaterial(THREE, shadow);
      const halfSpan = vertical ? 0.5 : ratio * 0.5;
      const pivot1 = new THREE.Group();
      const pivot2 = new THREE.Group();
      let geo1;
      let geo2;

      if (!vertical) {
        pivot1.position.set(-halfSpan, 0, 0);
        pivot2.position.set(halfSpan, 0, 0);
        geo1 = makeDoorGeo(halfSpan, 1, 0, 0.5, 0, 1, halfSpan * 0.5, 0);
        geo2 = makeDoorGeo(halfSpan, 1, 0.5, 1, 0, 1, -halfSpan * 0.5, 0);
      } else {
        pivot1.position.set(0, 0.5, 0);
        pivot2.position.set(0, -0.5, 0);
        geo1 = makeDoorGeo(ratio, 0.5, 0, 1, 0.5, 1, 0, -0.25);
        geo2 = makeDoorGeo(ratio, 0.5, 0, 1, 0, 0.5, 0, 0.25);
      }

      pivot1.add(new THREE.Mesh(geo1, matA));
      pivot2.add(new THREE.Mesh(geo2, matA));
      scene.add(pivot1, pivot2);

      // Exact screen-exit angle so doors sweep completely clear of the frame at p = 1 without hitting the near plane.
      const exitOut = Math.atan2(distance, halfSpan);
      const maxAngle = swingIn ? Math.PI - exitOut + 0.06 : exitOut + 0.06;

      // Incoming scene B rendered behind the doors (depth-tested last at z = 0.9999) zooming smoothly toward 1.0.
      const bgGeo = new THREE.PlaneGeometry(2, 2);
      const bgMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uTo: { value: null },
          uScale: { value: startZoom },
          uBright: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
          out vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.9999, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D uTo;
          uniform float uScale;
          uniform float uBright;
          in vec2 vUv;
          out vec4 fragColor;
          void main() {
            vec2 bUv = (vUv - 0.5) / max(uScale, 0.01) + 0.5;
            if (bUv.x < 0.0 || bUv.x > 1.0 || bUv.y < 0.0 || bUv.y > 1.0) {
              fragColor = vec4(vec3(0.03, 0.035, 0.045), 1.0);
              return;
            }
            fragColor = vec4(texture(uTo, bUv).rgb * uBright, 1.0);
          }
        `,
      });
      const bgMesh = new THREE.Mesh(bgGeo, bgMat);
      bgMesh.frustumCulled = false;
      bgMesh.renderOrder = 10;
      scene.add(bgMesh);

      return {
        render(t) {
          const p = clamp(t.progress, 0, 1);
          const theta = p * maxAngle;
          const sgn = swingIn ? 1 : -1;

          pivot1.rotation.set(0, 0, 0);
          pivot2.rotation.set(0, 0, 0);
          if (!vertical) {
            pivot1.rotation.y = sgn * theta;
            pivot2.rotation.y = -sgn * theta;
          } else {
            pivot1.rotation.x = sgn * theta;
            pivot2.rotation.x = -sgn * theta;
          }

          matA.uniforms.uMap.value = t.from;
          bgMat.uniforms.uTo.value = t.to;
          bgMat.uniforms.uScale.value = startZoom + (1 - startZoom) * p;
          bgMat.uniforms.uBright.value = 1 - shadow * 0.38 * (1 - p);

          T.render(scene, camera, rt, 0x000000, 1);
          T.copy(rt.texture, t.out);
        },
        dispose() {
          geo1.dispose();
          geo2.dispose();
          matA.dispose();
          bgGeo.dispose();
          bgMat.dispose();
        },
      };
    },
  },

  {
    name: 'fold',
    aliases: {
      'paper-fold': {},
      accordion: { folds: 4 },
      'card-flop': { folds: 1 },
      'fold-left': { direction: 'left' },
      'fold-right': { direction: 'right' },
      'fold-up': { direction: 'up' },
      'fold-down': { direction: 'down' },
    },
    describe: 'A 3D paper fold: the outgoing scene creases and folds away toward direction (left, right, up or down) into the incoming scene behind — set folds to 1 for a single card flop on its edge, 2 (default) for a crisp bi-fold, or 3..6 for an accordion pleat; perspective (fov) and shadow (crease lighting 0..1).',
    duration: 0.9,
    ease: 'inOutSine',
    options: { direction: 'left', folds: 2, perspective: 40, shadow: 0.72 },
    create(T) {
      const { THREE, ratio } = T;
      const opt = T.options;
      const dir = cardinalDir(opt.direction, 'left');
      const vertical = dir === 'up' || dir === 'down';
      const folds = Math.round(clamp(Number(opt.folds ?? 2), 1, 8));
      const fov = clamp(Number(opt.perspective) || 40, 15, 65);
      const shadow = clamp(Number(opt.shadow ?? 0.72), 0, 1);

      const { camera, distance } = T.planeCamera(fov);
      const scene = new THREE.Scene();
      const rt = T.target('scene', { depth: true, float: false });

      const span = vertical ? 1.0 : ratio;
      const halfSpan = span * 0.5;
      const panelW = span / folds;
      // Anchor edge coordinate along the fold axis (where the folded stack gathers).
      const anchorSign = dir === 'left' || dir === 'down' ? -1 : 1;
      const stepDir = -anchorSign; // direction from anchor toward free edge (+1 for left/down, -1 for right/up)

      // Build N dedicated non-shared quads so each folded panel has a sharp flat normal.
      const positions = new Float32Array(folds * 4 * 3);
      const normals = new Float32Array(folds * 4 * 3);
      const uvs = new Float32Array(folds * 4 * 2);
      const indices = [];
      for (let i = 0; i < folds; i++) {
        const b = i * 4;
        // Static UVs computed once for each panel slice along the fold axis.
        const t0 = i / folds;
        const t1 = (i + 1) / folds;
        const a0 = anchorSign < 0 ? t0 : 1 - t0;
        const a1 = anchorSign < 0 ? t1 : 1 - t1;
        if (!vertical) {
          // 0: (edge0, bottom), 1: (edge1, bottom), 2: (edge1, top), 3: (edge0, top)
          uvs.set([a0, 0, a1, 0, a1, 1, a0, 1], b * 2);
        } else {
          // 0: (left, edge0), 1: (right, edge0), 2: (right, edge1), 3: (left, edge1)
          uvs.set([0, a0, 1, a0, 1, a1, 0, a1], b * 2);
        }
        // Maintain outward (+Z) CCW winding regardless of anchorSign.
        if (stepDir > 0) indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
        else indices.push(b, b + 2, b + 1, b, b + 3, b + 2);
      }

      const foldGeo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      const normAttr = new THREE.BufferAttribute(normals, 3);
      foldGeo.setAttribute('position', posAttr);
      foldGeo.setAttribute('normal', normAttr);
      foldGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      foldGeo.setIndex(indices);

      const foldMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: {
          uFrom: { value: null },
          uShadow: { value: shadow },
          uFoldAmt: { value: 0 },
          uPanelW: { value: panelW },
        },
        vertexShader: /* glsl */ `
          out vec2 vUv;
          out vec3 vNormal;
          out float vDepth;
          void main() {
            vUv = uv;
            vNormal = normalize(normalMatrix * normal);
            vDepth = max(0.0, -position.z);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform sampler2D uFrom;
          uniform float uShadow;
          uniform float uFoldAmt;
          uniform float uPanelW;
          in vec2 vUv;
          in vec3 vNormal;
          in float vDepth;
          out vec4 fragColor;
          void main() {
            vec3 col = texture(uFrom, clamp(vUv, 0.0, 1.0)).rgb;
            vec3 N = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
            vec3 L = normalize(vec3(0.45, 0.28, 1.0));
            // Normalize by L.z so a flat front-facing panel (N = (0,0,1)) is always exactly 1.0.
            float ndl = dot(N, L) / L.z;
            float light = clamp(mix(1.0, 0.30 + 0.70 * max(0.0, ndl), uShadow * uFoldAmt), 0.16, 1.16);
            float ao = mix(1.0, 0.72, clamp(vDepth / max(uPanelW, 0.05), 0.0, 1.0) * uShadow * uFoldAmt);
            fragColor = vec4(clamp(col * light * ao, 0.0, 1.0), 1.0);
          }
        `,
      });
      const foldMesh = new THREE.Mesh(foldGeo, foldMat);
      foldMesh.frustumCulled = false;
      scene.add(foldMesh);

      // Exact B background (depth-tested last).
      const bgGeo = new THREE.PlaneGeometry(2, 2);
      const bgMat = new THREE.ShaderMaterial({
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
      const bgMesh = new THREE.Mesh(bgGeo, bgMat);
      bgMesh.frustumCulled = false;
      bgMesh.renderOrder = 10;
      scene.add(bgMesh);

      // For folds === 1 (card flop), rotate cleanly past the frustum wall so it exits completely at p = 1.
      const exitSingle = Math.PI - Math.atan2(distance, span) + 0.06;
      // For folds >= 2 (accordion), tuck the collapsed stack behind the edge by p = 1.
      const tuckOffset = (halfSpan * panelW) / distance + 0.04;

      function updateGeometry(p) {
        const alpha = folds === 1 ? p * exitSingle : p * (Math.PI * 0.5);
        const ca = Math.cos(alpha);
        const sa = Math.sin(alpha);
        const slide = folds === 1 ? 0 : tuckOffset * Math.pow(p, 1.6);

        let curA = anchorSign * (halfSpan + slide);
        let curZ = 0;
        const hw = ratio * 0.5;
        const hh = 0.5;

        for (let i = 0; i < folds; i++) {
          const zSign = i % 2 === 0 ? -1 : 1; // even panels fold into -Z, odd panels return toward z = 0
          const nextA = curA + stepDir * panelW * ca;
          const nextZ = curZ + zSign * panelW * sa;

          // Outward normal for this panel (pointing +Z at alpha = 0).
          const nAxis = -stepDir * zSign * sa;
          const nZ = ca;
          const b = i * 4;

          if (!vertical) {
            positions.set([curA, -hh, curZ, nextA, -hh, nextZ, nextA, hh, nextZ, curA, hh, curZ], b * 3);
            normals.set([nAxis, 0, nZ, nAxis, 0, nZ, nAxis, 0, nZ, nAxis, 0, nZ], b * 3);
          } else {
            positions.set([-hw, curA, curZ, hw, curA, curZ, hw, nextA, nextZ, -hw, nextA, nextZ], b * 3);
            normals.set([0, nAxis, nZ, 0, nAxis, nZ, 0, nAxis, nZ, 0, nAxis, nZ], b * 3);
          }
          curA = nextA;
          curZ = nextZ;
        }
        posAttr.needsUpdate = true;
        normAttr.needsUpdate = true;
      }

      return {
        render(t) {
          const p = clamp(t.progress, 0, 1);
          updateGeometry(p);
          foldMat.uniforms.uFrom.value = t.from;
          foldMat.uniforms.uFoldAmt.value = Math.sin(Math.min(p, 1) * Math.PI * 0.5);
          bgMat.uniforms.uTo.value = t.to;

          T.render(scene, camera, rt, 0x000000, 1);
          T.copy(rt.texture, t.out);
        },
        dispose() {
          foldGeo.dispose();
          foldMat.dispose();
          bgGeo.dispose();
          bgMat.dispose();
        },
      };
    },
  },
];
