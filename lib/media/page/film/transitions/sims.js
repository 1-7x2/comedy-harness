// Stateful simulation transitions: Navier-Stokes stable fluids, Gray-Scott reaction-diffusion coral/maze growth,
// GPU odd-even transposition pixel sorting and cellular automaton growth.

// ---- 1. Stable Fluids (velocity + dye advection, Jacobi pressure projection)
const FLUID_CLEAR = 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }';

const FLUID_FORCE = `
uniform sampler2D vel; uniform vec2 texel; uniform vec2 gridSize;
uniform vec2 direction; uniform float progress; uniform float speed; uniform float swirl;
void main() {
  vec2 v = texture2D(vel, vUv).xy;
  vec2 d = normalize(direction);
  vec2 perp = vec2(-d.y, d.x);
  float span = max(abs(d.x) + abs(d.y), 1e-4);
  float s = clamp(0.5 + dot(vUv - 0.5, d) / span, 0.0, 1.0);
  float t = dot(vUv - 0.5, perp);

  // Three oscillating jet nozzles sweeping gently forward along direction
  float front = 0.05 + progress * 0.55;
  float jets = 0.0;
  for (int i = -1; i <= 1; i++) {
    float off = float(i) * 0.30 + 0.07 * sin(progress * 9.0 + float(i) * 2.1);
    float dist = length(vec2((s - front * 0.35) * 1.4, t - off));
    jets += exp(-dist * dist * 16.0);
  }
  float edgeBand = exp(-pow((s - 0.04) * 5.5, 2.0)) * 0.65;
  float jetGain = (jets + edgeBand) * (1.0 - smoothstep(0.82, 1.0, progress));

  // Curl of simplex noise for organic ink vortices
  vec2 np = vUv * vec2(gridSize.x / max(gridSize.y, 1.0), 1.0) * 3.8 - d * progress * 2.2;
  float eps = 0.05;
  float nx1 = snoise(np + vec2(eps, 0.0));
  float nx0 = snoise(np - vec2(eps, 0.0));
  float ny1 = snoise(np + vec2(0.0, eps));
  float ny0 = snoise(np - vec2(0.0, eps));
  vec2 curl = vec2(ny1 - ny0, -(nx1 - nx0)) / (2.0 * eps);

  vec2 scaleCells = gridSize * (0.014 * max(speed, 0.2));
  vec2 wobble = perp * sin(t * 11.0 + progress * 15.0) * 0.45 * swirl;
  vec2 f = (d * (1.15 * jetGain) + wobble * jetGain + curl * (0.22 * swirl) * (0.35 + 0.65 * jetGain)) * scaleCells;
  v = v * 0.982 + f;
  float mag = length(v);
  if (mag > 12.0) v *= 12.0 / mag;
  gl_FragColor = vec4(v, 0.0, 1.0);
}`;

const FLUID_INJECT_DYE = `
uniform sampler2D dye; uniform vec2 direction; uniform float progress;
void main() {
  float c = texture2D(dye, vUv).r;
  vec2 d = normalize(direction);
  vec2 perp = vec2(-d.y, d.x);
  float span = max(abs(d.x) + abs(d.y), 1e-4);
  float s = clamp(0.5 + dot(vUv - 0.5, d) / span, 0.0, 1.0);
  float t = dot(vUv - 0.5, perp);

  float jets = 0.0;
  for (int i = -1; i <= 1; i++) {
    float off = float(i) * 0.30 + 0.07 * sin(progress * 9.0 + float(i) * 2.1);
    float dist = length(vec2((s - progress * 0.14) * 1.6, t - off));
    jets += exp(-dist * dist * 24.0);
  }
  float n = fbm(vUv * 4.5 - d * progress * 1.6);
  float sourceBand = 1.0 - smoothstep(progress * 0.26 - 0.06, progress * 0.26 + 0.14, s + (n - 0.5) * 0.24);
  float add = max(jets * 0.30, sourceBand * 0.18) * smoothstep(0.0, 0.12, progress);
  c = clamp(max(c, c + add), 0.0, 1.0);
  gl_FragColor = vec4(c, 0.0, 0.0, 1.0);
}`;

const FLUID_ADVECT = `
uniform sampler2D vel; uniform sampler2D field; uniform vec2 texel;
uniform float damp; uniform float clampVal;
void main() {
  vec2 v = texture2D(vel, vUv).xy;
  vec2 prev = clamp(vUv - v * texel, texel * 0.5, 1.0 - texel * 0.5);
  vec4 q = texture2D(field, prev) * damp;
  if (clampVal > 0.5) q = clamp(q, 0.0, 1.0);
  else {
    float mag = length(q.xy);
    if (mag > 14.0) q.xy *= 14.0 / mag;
  }
  gl_FragColor = vec4(q.xyz, 1.0);
}`;

const FLUID_DIV = `
uniform sampler2D vel; uniform vec2 texel;
void main() {
  float vL = texture2D(vel, clamp(vUv - vec2(texel.x, 0.0), 0.0, 1.0)).x;
  float vR = texture2D(vel, clamp(vUv + vec2(texel.x, 0.0), 0.0, 1.0)).x;
  float vB = texture2D(vel, clamp(vUv - vec2(0.0, texel.y), 0.0, 1.0)).y;
  float vT = texture2D(vel, clamp(vUv + vec2(0.0, texel.y), 0.0, 1.0)).y;
  float div = clamp(0.5 * ((vR - vL) + (vT - vB)), -50.0, 50.0);
  gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
}`;

const FLUID_JACOBI = `
uniform sampler2D prs; uniform sampler2D div; uniform vec2 texel;
void main() {
  float pL = texture2D(prs, clamp(vUv - vec2(texel.x, 0.0), 0.0, 1.0)).r;
  float pR = texture2D(prs, clamp(vUv + vec2(texel.x, 0.0), 0.0, 1.0)).r;
  float pB = texture2D(prs, clamp(vUv - vec2(0.0, texel.y), 0.0, 1.0)).r;
  float pT = texture2D(prs, clamp(vUv + vec2(0.0, texel.y), 0.0, 1.0)).r;
  float d = texture2D(div, vUv).r;
  float p = clamp(0.25 * (pL + pR + pB + pT - d), -100.0, 100.0);
  gl_FragColor = vec4(p, 0.0, 0.0, 1.0);
}`;

const FLUID_PROJECT = `
uniform sampler2D vel; uniform sampler2D prs; uniform vec2 texel;
void main() {
  float pL = texture2D(prs, clamp(vUv - vec2(texel.x, 0.0), 0.0, 1.0)).r;
  float pR = texture2D(prs, clamp(vUv + vec2(texel.x, 0.0), 0.0, 1.0)).r;
  float pB = texture2D(prs, clamp(vUv - vec2(0.0, texel.y), 0.0, 1.0)).r;
  float pT = texture2D(prs, clamp(vUv + vec2(0.0, texel.y), 0.0, 1.0)).r;
  vec2 v = texture2D(vel, vUv).xy - 0.5 * vec2(pR - pL, pT - pB);
  float mag = length(v);
  if (mag > 14.0) v *= 14.0 / mag;
  gl_FragColor = vec4(v, 0.0, 1.0);
}`;

const FLUID_COMP = `
uniform sampler2D from; uniform sampler2D to; uniform sampler2D dye; uniform sampler2D vel;
uniform vec2 texel; uniform float progress; uniform float distort;
void main() {
  float p = clamp(progress, 0.0, 1.0);
  float env = sin(PI * p);
  vec2 v = texture2D(vel, vUv).xy;
  vec2 off = clamp(v * texel * max(distort, 0.0) * 6.0 * env, vec2(-0.08), vec2(0.08));
  vec3 a = texture2D(from, clamp(vUv - off * (0.4 + 0.6 * p), 0.0, 1.0)).rgb;
  vec3 b = texture2D(to, clamp(vUv + off * (0.4 + 0.6 * (1.0 - p)), 0.0, 1.0)).rgb;
  float d = texture2D(dye, vUv).r;
  float m = smoothstep(0.14, 0.72, d) * smoothstep(0.0, 0.05, p);
  m = mix(m, 1.0, smoothstep(0.85, 1.0, p));
  gl_FragColor = vec4(clamp(mix(a, b, m), 0.0, 1.0), 1.0);
}`;

// ---- 2. Gray-Scott Reaction-Diffusion
const RD_INIT = `
uniform vec2 center; uniform float ratio;
void main() {
  vec2 p = aspectUv(vUv, ratio) - aspectUv(center, ratio);
  float r = length(p);
  float ang = atan(p.y, p.x);
  float lobe = 0.11 + 0.035 * sin(ang * 5.0 + 0.7) + 0.025 * cos(ang * 3.0 - 1.1);
  float n = hash12(floor(vUv * 96.0));
  // Organic central seed plus a few nearby satellite buds so coral branches spread smoothly across the whole frame
  float sat = 0.0;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 1.5708 + 0.55;
    vec2 sp = vec2(cos(a), sin(a)) * 0.26;
    if (length(p - sp) < 0.045) sat = 1.0;
  }
  bool seed = (r < lobe && n > 0.16) || (r < lobe * 1.45 && n > 0.78) || (sat > 0.5 && n > 0.35);
  float u = seed ? 0.5 : 1.0;
  float v = seed ? 0.28 + 0.24 * n : 0.0;
  gl_FragColor = vec4(u, v, 0.0, 1.0);
}`;

const RD_STEP = `
uniform sampler2D src; uniform vec2 gridSize;
uniform float feed; uniform float kill; uniform float du; uniform float dv;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 lim = ivec2(gridSize) - 1;
  vec4 cur = texelFetch(src, c, 0);
  vec2 uv0 = cur.rg;
  vec2 lap = -uv0;
  lap += 0.2 * (texelFetch(src, clamp(c + ivec2(1, 0), ivec2(0), lim), 0).rg
              + texelFetch(src, clamp(c + ivec2(-1, 0), ivec2(0), lim), 0).rg
              + texelFetch(src, clamp(c + ivec2(0, 1), ivec2(0), lim), 0).rg
              + texelFetch(src, clamp(c + ivec2(0, -1), ivec2(0), lim), 0).rg);
  lap += 0.05 * (texelFetch(src, clamp(c + ivec2(1, 1), ivec2(0), lim), 0).rg
               + texelFetch(src, clamp(c + ivec2(-1, 1), ivec2(0), lim), 0).rg
               + texelFetch(src, clamp(c + ivec2(1, -1), ivec2(0), lim), 0).rg
               + texelFetch(src, clamp(c + ivec2(-1, -1), ivec2(0), lim), 0).rg);
  float u = uv0.x;
  float v = uv0.y;
  float uvv = u * v * v;
  float uNext = clamp(u + du * lap.x - uvv + feed * (1.0 - u), 0.0, 1.0);
  float vNext = clamp(v + dv * lap.y + uvv - (feed + kill) * v, 0.0, 1.0);
  float grown = max(cur.b, smoothstep(0.10, 0.26, vNext));
  gl_FragColor = vec4(uNext, vNext, grown, 1.0);
}`;

const RD_COMP = `
uniform sampler2D from; uniform sampler2D to; uniform sampler2D rd;
uniform float progress; uniform float edge;
void main() {
  float p = clamp(progress, 0.0, 1.0);
  vec3 a = texture2D(from, vUv).rgb;
  vec3 b = texture2D(to, vUv).rgb;
  vec4 state = texture2D(rd, vUv);
  float v = state.g;
  float grown = state.b;
  float w = max(edge, 0.01);
  float coralMask = smoothstep(0.09 - w * 0.5, 0.22 + w * 0.5, v);
  // Coral/maze ridges grow outward first, then swell into full B in the final stretch
  float swell = smoothstep(0.48, 0.88, p);
  float m = mix(coralMask, max(coralMask, grown), swell);
  m *= smoothstep(0.0, 0.06, p);
  m = mix(m, 1.0, smoothstep(0.84, 1.0, p));
  gl_FragColor = vec4(clamp(mix(a, b, m), 0.0, 1.0), 1.0);
}`;

// ---- 3. GPU Odd-Even Transposition Pixel Sort
const SORT_PASS = `
uniform sampler2D src; uniform vec2 gridSize;
uniform float vertical; uniform float dirSign; uniform float parity;
uniform float low; uniform float high;
void main() {
  ivec2 coord = ivec2(gl_FragCoord.xy);
  ivec2 sz = ivec2(gridSize);
  bool vert = vertical > 0.5;
  int idx = vert ? coord.y : coord.x;
  int maxIdx = (vert ? sz.y : sz.x) - 1;
  int par = int(parity);
  bool isLow = ((idx & 1) == par);
  int pIdx = isLow ? (idx + 1) : (idx - 1);
  vec4 self = texelFetch(src, coord, 0);
  if (pIdx < 0 || pIdx > maxIdx) { gl_FragColor = self; return; }
  ivec2 pCoord = vert ? ivec2(coord.x, pIdx) : ivec2(pIdx, coord.y);
  vec4 other = texelFetch(src, pCoord, 0);
  float lSelf = luma(self.rgb);
  float lOther = luma(other.rgb);
  bool okSelf = lSelf >= low && lSelf <= high;
  bool okOther = lOther >= low && lOther <= high;
  if (okSelf && okOther) {
    bool wantOther = isLow
      ? (dirSign > 0.0 ? (lOther < lSelf) : (lOther > lSelf))
      : (dirSign > 0.0 ? (lOther > lSelf) : (lOther < lSelf));
    gl_FragColor = wantOther ? other : self;
  } else {
    gl_FragColor = self;
  }
}`;

const SORT_COMP = `
uniform sampler2D from; uniform sampler2D to; uniform sampler2D sortA; uniform sampler2D sortB;
uniform float progress;
void main() {
  float p = clamp(progress, 0.0, 1.0);
  vec3 origA = texture2D(from, vUv).rgb;
  vec3 origB = texture2D(to, vUv).rgb;
  vec3 sA = texture2D(sortA, vUv).rgb;
  vec3 sB = texture2D(sortB, vUv).rgb;
  vec3 colA = mix(origA, sA, smoothstep(0.0, 0.10, p));
  vec3 colB = mix(sB, origB, smoothstep(0.90, 1.0, p));
  float m = smoothstep(0.32, 0.68, p);
  gl_FragColor = vec4(clamp(mix(colA, colB, m), 0.0, 1.0), 1.0);
}`;

// ---- 4. Cellular Automaton Growth
const CA_SEED = `
uniform vec2 gridSize; uniform float rule; uniform float seed;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(c) + 0.5) / max(gridSize, vec2(1.0));
  float h = hash12(vec2(c) + vec2(seed * 13.7, 5.1));
  float alive = 0.0;
  if (rule > 0.5 && rule < 1.5) {
    // Life: seed 5 compact active Game-of-Life colonies so they expand outward rather than covering all cells immediately
    float nearColony = 0.0;
    for (int i = 0; i < 5; i++) {
      vec2 ctr = hash22(vec2(float(i) * 3.7 + seed * 11.1, float(i) * 7.3 + 2.1)) * 0.72 + 0.14;
      if (length(uv - ctr) < 0.11) nearColony = 1.0;
    }
    alive = (nearColony > 0.5 && h > 0.62) ? 1.0 : 0.0;
  } else if (rule > 2.5) {
    // Crystal: very sparse seed points that bloom into geometric diamonds
    alive = h > 0.992 ? 1.0 : 0.0;
  } else {
    // Growth / coral: ~1.2% sparse nuclei
    alive = h > 0.988 ? 1.0 : 0.0;
  }
  gl_FragColor = vec4(alive, alive, alive, 1.0);
}`;

const CA_STEP = `
uniform sampler2D src; uniform vec2 gridSize;
uniform float rule; uniform float progress; uniform float seed; uniform float stepNum;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 lim = ivec2(gridSize) - 1;
  vec4 self = texelFetch(src, c, 0);
  bool sAlive = self.r > 0.5;
  bool sRev = self.b > 0.5;
  int nAlive = 0;
  int nRev = 0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      if (dx == 0 && dy == 0) continue;
      vec4 nb = texelFetch(src, clamp(c + ivec2(dx, dy), ivec2(0), lim), 0);
      if (nb.r > 0.5) nAlive++;
      if (nb.b > 0.5) nRev++;
    }
  }
  float h = hash12(vec2(c) + vec2(seed * 17.3 + stepNum * 7.1, stepNum * 31.7));
  float h2 = hash12(vec2(c) * 1.37 + vec2(stepNum * 19.1, seed * 43.3));
  bool nextAlive = sAlive;
  bool nextRev = sRev;

  if (rule < 0.5) {
    // Stochastic cellular growth rule paced across 0..1
    float pace = 0.04 + 0.34 * progress * progress;
    bool born = (nAlive >= 4 && h < 0.45 + 0.5 * progress)
             || (nAlive >= 2 && h < pace * 1.45)
             || (nAlive == 1 && h < pace * 0.65)
             || (h2 < 0.004 * progress);
    nextAlive = sAlive || born;
    nextRev = sRev || nextAlive;
  } else if (rule < 1.5) {
    // Conway's Game of Life (B3/S23) expanding from colonies + late colonization
    bool life = sAlive ? (nAlive == 2 || nAlive == 3) : (nAlive == 3);
    bool colonize = (progress > 0.35 && nRev >= 3 && h < (progress - 0.25) * 0.48)
                 || (progress > 0.58 && nRev >= 1 && h < (progress - 0.50) * 0.72)
                 || (h2 < 0.008 * progress);
    nextAlive = life || colonize;
    nextRev = sRev || nextAlive;
  } else if (rule < 2.5) {
    // Coral cellular clusters (B345678 / S2345678 + paced frontier branching)
    float pace = 0.03 + 0.36 * progress * progress;
    bool born = (nAlive >= 3 && h < 0.32 + 0.55 * progress)
             || (nAlive >= 1 && h < pace * 0.95)
             || (h2 < 0.005 * progress);
    bool surv = sAlive && (nAlive >= 2 || progress > 0.35);
    nextAlive = born || surv;
    nextRev = sRev || nextAlive;
  } else {
    // Crystalline odd-neighbor fractal growth paced smoothly
    float pace = 0.14 + 0.58 * progress;
    bool born = ((nAlive == 1 || nAlive == 3 || nAlive == 5) && h < pace)
             || (progress > 0.55 && nAlive >= 2 && h < progress * 0.65);
    nextAlive = sAlive || born;
    nextRev = sRev || nextAlive;
  }

  if (progress > 0.80 && h < smoothstep(0.80, 0.97, progress)) {
    nextAlive = true;
    nextRev = true;
  }
  float age = (nextRev && !sRev) ? 1.0 : self.g * 0.74;
  gl_FragColor = vec4(nextAlive ? 1.0 : 0.0, age, nextRev ? 1.0 : 0.0, 1.0);
}`;

const CA_COMP = `
uniform sampler2D from; uniform sampler2D to; uniform sampler2D ca;
uniform float progress; uniform float glow; uniform vec3 color;
void main() {
  float p = clamp(progress, 0.0, 1.0);
  vec3 a = texture2D(from, vUv).rgb;
  vec3 b = texture2D(to, vUv).rgb;
  vec4 st = texture2D(ca, vUv);
  float m = max(st.b, smoothstep(0.88, 0.99, p));
  vec3 col = mix(a, b, m);
  float rim = st.g * max(glow, 0.0) * sin(PI * p);
  col = mix(col, color, clamp(rim, 0.0, 0.75));
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const RD_PRESETS = [
  { feed: 0.034, kill: 0.0575 }, // coral
  { feed: 0.029, kill: 0.0555 }, // maze
  { feed: 0.030, kill: 0.059 },  // mitosis
  { feed: 0.020, kill: 0.049 },  // waves
];

export const transitions = [
  {
    name: 'fluid',
    aliases: {
      'ink-fluid': { swirl: 1.5, distort: 0.03 },
      'smoke-fluid': { swirl: 1.0, speed: 0.85 },
      'fluid-up': { direction: 'up' },
      'fluid-left': { direction: 'left' },
      'vortex-fluid': { swirl: 2.2 },
    },
    describe: 'Stable-fluids Navier-Stokes dye simulation along direction whose swirling dye field masks A into B; options: direction, speed, swirl, distort, iterations.',
    duration: 1.2, ease: 'linear',
    options: { direction: 'right', speed: 1.0, swirl: 1.2, distort: 0.025, iterations: 20 },
    create(T) {
      const W = 128;
      const H = Math.max(32, Math.round(W / T.ratio));
      const texel = [1 / W, 1 / H];
      const vel = T.pingpong('vel', { width: W, height: H, float: true });
      const dye = T.pingpong('dye', { width: W, height: H, float: true });
      const prs = T.pingpong('prs', { width: W, height: H, float: true });
      const div = T.target('div', { width: W, height: H, float: true });
      return {
        render(t) {
          const p = t.progress;
          if (t.first) {
            t.pass(FLUID_CLEAR, {}, vel.read);
            t.pass(FLUID_CLEAR, {}, dye.read);
            t.pass(FLUID_CLEAR, {}, prs.read);
          }
          if (p <= 1e-4) { t.copy(t.from, t.out); return; }
          if (p >= 1 - 1e-4) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          const dir = u.direction || [1, 0];
          const iters = Math.max(4, Math.min(36, Math.round(Number(u.iterations ?? 20))));

          // 1. Apply jet & curl forces
          t.pass(FLUID_FORCE, {
            vel: vel.read.texture, texel, gridSize: [W, H],
            direction: dir, progress: p, speed: u.speed ?? 1.0, swirl: u.swirl ?? 1.2,
          }, vel.write);
          vel.swap();

          // 2. Inject dye along incoming jets
          t.pass(FLUID_INJECT_DYE, {
            dye: dye.read.texture, direction: dir, progress: p,
          }, dye.write);
          dye.swap();

          // 3. Advect velocity
          t.pass(FLUID_ADVECT, {
            vel: vel.read.texture, field: vel.read.texture, texel, damp: 0.985, clampVal: 0.0,
          }, vel.write);
          vel.swap();

          // 4. Divergence & Jacobi pressure solve
          t.pass(FLUID_DIV, { vel: vel.read.texture, texel }, div);
          for (let i = 0; i < iters; i++) {
            t.pass(FLUID_JACOBI, { prs: prs.read.texture, div: div.texture, texel }, prs.write);
            prs.swap();
          }

          // 5. Subtract pressure gradient
          t.pass(FLUID_PROJECT, { vel: vel.read.texture, prs: prs.read.texture, texel }, vel.write);
          vel.swap();

          // 6. Advect dye field
          t.pass(FLUID_ADVECT, {
            vel: vel.read.texture, field: dye.read.texture, texel, damp: 0.998, clampVal: 1.0,
          }, dye.write);
          dye.swap();

          // 7. Composite A -> B using dye mask + subtle fluid distortion
          t.pass(FLUID_COMP, {
            from: t.from, to: t.to, dye: dye.read.texture, vel: vel.read.texture,
            texel, progress: p, distort: u.distort ?? 0.025,
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'reaction',
    aliases: {
      'reaction-diffusion': {},
      'gray-scott': {},
      coral: { pattern: 'coral' },
      'maze-grow': { pattern: 'maze' },
      mitosis: { pattern: 'mitosis' },
    },
    describe: 'Gray-Scott reaction-diffusion growing from a seed at center into an organic coral or maze pattern that reveals B; options: center, pattern (coral, maze, mitosis, waves), steps, edge.',
    duration: 1.2, ease: 'linear',
    options: { center: [0.5, 0.5], pattern: 'coral', steps: 40, edge: 0.08 },
    enums: { pattern: ['coral', 'maze', 'mitosis', 'waves'] },
    create(T) {
      const W = 96;
      const H = Math.max(32, Math.round(W / T.ratio));
      const rd = T.pingpong('rd', { width: W, height: H, float: true });
      return {
        render(t) {
          const u = t.uniforms();
          if (t.first) {
            t.pass(RD_INIT, { center: u.center || [0.5, 0.5], ratio: t.ratio }, rd.read);
          }
          const p = t.progress;
          if (p <= 1e-4) { t.copy(t.from, t.out); return; }
          if (p >= 1 - 1e-4) { t.copy(t.to, t.out); return; }
          const preset = RD_PRESETS[Math.max(0, Math.min(RD_PRESETS.length - 1, Math.round(Number(u.pattern ?? 0))))];
          const steps = Math.max(4, Math.min(64, Math.round(Number(u.steps ?? 40))));
          for (let i = 0; i < steps; i++) {
            t.pass(RD_STEP, {
              src: rd.read.texture,
              gridSize: [W, H],
              feed: preset.feed,
              kill: preset.kill,
              du: 1.0,
              dv: 0.5,
            }, rd.write);
            rd.swap();
          }
          t.pass(RD_COMP, {
            from: t.from, to: t.to, rd: rd.read.texture,
            progress: p, edge: u.edge ?? 0.08,
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'pixel-sort',
    aliases: {
      pixelsort: {},
      'sort-down': { direction: 'down' },
      'sort-up': { direction: 'up' },
      'sort-right': { direction: 'right' },
      'sort-left': { direction: 'left' },
      'melt-sort': { direction: 'down', low: 0.05, high: 0.95 },
    },
    describe: 'Progressive GPU odd-even pixel sorting by brightness along direction within [low, high] spans, morphing sorted A into sorted B and un-sorting into B; options: direction, low, high, passes.',
    duration: 1.0, ease: 'linear',
    options: { direction: 'down', low: 0.15, high: 0.88, passes: 6 },
    create(T) {
      const SW = 240;
      const SH = Math.max(64, Math.round(SW / T.ratio));
      const sortA = T.pingpong('sortA', { width: SW, height: SH, float: false, nearest: true });
      const sortB = T.pingpong('sortB', { width: SW, height: SH, float: false, nearest: true });
      let stepCounter = 0;
      const runPasses = (buf, n, vert, dirSign, low, high, startParity) => {
        for (let i = 0; i < n; i++) {
          T.pass(SORT_PASS, {
            src: buf.read.texture,
            gridSize: [SW, SH],
            vertical: vert,
            dirSign,
            parity: (startParity + i) & 1,
            low,
            high,
          }, buf.write);
          buf.swap();
        }
      };
      return {
        render(t) {
          const p = t.progress;
          if (t.first) {
            t.copy(t.from, sortA.read);
            t.copy(t.to, sortB.read);
            stepCounter = 0;
          }
          if (p <= 1e-4) { t.copy(t.from, t.out); return; }
          if (p >= 1 - 1e-4) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          const dir = u.direction || [0, -1];
          const vert = Math.abs(dir[1]) >= Math.abs(dir[0]) ? 1.0 : 0.0;
          const dirSign = (vert > 0.5 ? dir[1] : dir[0]) >= 0 ? 1.0 : -1.0;
          const low = Math.max(0, Math.min(0.95, Number(u.low ?? 0.15)));
          const high = Math.max(low + 0.02, Math.min(1.0, Number(u.high ?? 0.88)));
          const perFrame = Math.max(1, Math.min(16, Math.round(Number(u.passes ?? 6))));

          if (p < 0.72) {
            runPasses(sortA, perFrame, vert, dirSign, low, high, stepCounter);
            stepCounter += perFrame;
          }
          if (p > 0.28) {
            t.copy(t.to, sortB.read);
            const maxB = Math.min(72, Math.round(perFrame * 10));
            const frac = Math.max(0, Math.min(1, (1.0 - p) / 0.72));
            const stepsB = Math.round(maxB * frac);
            if (stepsB > 0) runPasses(sortB, stepsB, vert, dirSign, low, high, 0);
          }

          t.pass(SORT_COMP, {
            from: t.from, to: t.to,
            sortA: sortA.read.texture, sortB: sortB.read.texture,
            progress: p,
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'automata',
    aliases: {
      'game-of-life': { rule: 'life' },
      cellular: {},
      'ca-growth': { rule: 'growth' },
      'crystal-growth': { rule: 'crystal' },
    },
    describe: 'Cellular automaton seeded at random cells whose living/claimed blocks reveal B; options: cell (pixel size), rule (growth, life, coral, crystal), seed, glow, color.',
    duration: 1.0, ease: 'linear',
    options: { cell: 8, rule: 'growth', seed: 1, glow: 0.25, color: '#ffffff' },
    enums: { rule: ['growth', 'life', 'coral', 'crystal'] },
    create(T) {
      const cell = Math.max(2, Math.min(64, Math.round(Number(T.options.cell ?? 8))));
      const GW = Math.max(8, Math.round(T.width / cell));
      const GH = Math.max(8, Math.round(T.height / cell));
      const ca = T.pingpong('ca', { width: GW, height: GH, float: true, nearest: true });
      let stepNum = 0;
      let seeded = false;
      return {
        render(t) {
          const p = t.progress;
          if (t.first) {
            t.pass(FLUID_CLEAR, {}, ca.read);
            stepNum = 0;
            seeded = false;
          }
          if (p <= 1e-4) { t.copy(t.from, t.out); return; }
          if (p >= 1 - 1e-4) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          const rule = u.rule ?? 0;
          const seed = Number(u.seed ?? 1);
          if (!seeded) {
            t.pass(CA_SEED, { gridSize: [GW, GH], rule, seed }, ca.read);
            seeded = true;
          }
          const steps = GW > 90 ? 2 : 1;
          for (let i = 0; i < steps; i++) {
            stepNum += 1;
            t.pass(CA_STEP, {
              src: ca.read.texture,
              gridSize: [GW, GH],
              rule,
              progress: p,
              seed,
              stepNum,
            }, ca.write);
            ca.swap();
          }
          t.pass(CA_COMP, {
            from: t.from, to: t.to, ca: ca.read.texture,
            progress: p, glow: u.glow ?? 0.25, color: u.color || [1, 1, 1],
          }, t.out);
        },
        dispose() {},
      };
    },
  },
];
