// Optical transitions and effects: camera lenses, light leaks, lens flares, optical defocus bokeh, prism chromatic
// dispersion, bloom and chromatic aberration.
export const transitions = [
  {
    name: 'light-leak',
    aliases: { 'film-burn': {}, 'light-burn': {}, 'sun-burn': { color: '#ffaa44' } },
    describe: 'Warm procedural light leaks and film burn sweeping across the cut and flaring toward white; options: color, intensity, direction, scale.',
    duration: 0.9, ease: 'inOutSine',
    options: { color: '#ff7b29', intensity: 1.4, direction: 'right', scale: 2.2 },
    glsl: `vec4 transition(vec2 uv) {
  float env = sin(PI * progress);
  if (env < 1e-4) return progress < 0.5 ? getFromColor(uv) : getToColor(uv);
  vec2 dir = normalize(direction);
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 p = uv - 0.5;
  float along = dot(p, dir);
  float across = dot(p, perp);
  float sweep = along - (progress - 0.5) * 1.45;
  vec2 nUv = vec2(along * 0.9 - progress * 1.35, across * 1.35) * scale * vec2(ratio * 0.65, 1.0);
  float n1 = fbm(nUv + vec2(1.7, 3.1));
  float n2 = fbm(nUv * 1.9 + vec2(n1 * 1.4, -progress * 2.1));
  float band = exp(-pow((sweep + (n1 - 0.5) * 0.65) * 2.6, 2.0));
  float edgeGlow = exp(-pow((sweep - 0.35 + (n2 - 0.5) * 0.5) * 2.1, 2.0)) * 0.7;
  float streak = exp(-abs(across + (n2 - 0.5) * 0.55) * 3.2) * (0.45 + 0.55 * n1);
  float cut = smoothstep(0.28, 0.72, progress + (n1 - 0.5) * 0.25 * env);
  vec3 base = mix(toLinear(clamp(getFromColor(uv).rgb, 0.0, 1.0)), toLinear(clamp(getToColor(uv).rgb, 0.0, 1.0)), cut);
  vec3 tintLin = toLinear(clamp(color, 0.0, 1.0));
  vec3 warmCore = mix(tintLin, vec3(1.0, 0.95, 0.85), clamp(0.35 + 0.65 * pow(env, 1.6), 0.0, 1.0));
  float field = (band * (0.65 + 0.75 * n2) + edgeGlow + streak * 0.4) * env;
  float flare = pow(env, 2.2) * (0.28 + 0.95 * band);
  vec3 leak = tintLin * field * 1.45 + warmCore * flare * 1.55;
  leak *= max(intensity, 0.0);
  vec3 lin = (base + leak) / (1.0 + 0.55 * leak);
  return vec4(toSRGB(clamp(lin, 0.0, 1.0)), 1.0);
}`,
  },
  {
    name: 'flare',
    aliases: { 'lens-flare': {}, 'anamorphic-flare': { streak: 1.6 }, 'flash-flare': { intensity: 1.7 } },
    describe: 'A bright lens-flare flash from point (top-left fractions) with anamorphic streak, starburst, ghosts and bloom hiding the cut; options: point, color, intensity, streak, ghosts.',
    duration: 0.75, ease: 'inOutSine',
    options: { point: [0.5, 0.5], color: '#ffdf9e', intensity: 1.35, streak: 1.0, ghosts: 1.0 },
    glsl: `vec4 transition(vec2 uv) {
  float env = sin(PI * progress);
  if (env < 1e-4) return progress < 0.5 ? getFromColor(uv) : getToColor(uv);
  float peak = pow(env, 1.45);
  float cut = smoothstep(0.42, 0.58, progress);
  vec3 base = mix(toLinear(clamp(getFromColor(uv).rgb, 0.0, 1.0)), toLinear(clamp(getToColor(uv).rgb, 0.0, 1.0)), cut);
  vec2 cPos = aspectUv(point, ratio);
  vec2 p = aspectUv(uv, ratio) - cPos;
  float d = length(p);
  float ang = atan(p.y, p.x + 1e-6);
  vec3 colLin = toLinear(clamp(color, 0.0, 1.0));
  vec3 coolTint = mix(colLin, vec3(0.45, 0.75, 1.0), 0.45);
  float core = exp(-d * (6.2 - 2.8 * peak)) * 2.8 + exp(-d * 2.2) * 0.75;
  float rays = pow(0.5 + 0.5 * cos(ang * 6.0 + progress * 1.4), 14.0) * exp(-d * 2.8) * 1.1;
  float horz = exp(-abs(p.y) * (32.0 - 16.0 * peak)) * exp(-abs(p.x) * (1.8 - 0.7 * peak)) * max(streak, 0.0);
  vec3 light = mix(colLin, vec3(1.0, 0.98, 0.94), clamp(core * 0.45 + peak * 0.35, 0.0, 1.0)) * (core + rays)
             + mix(coolTint, vec3(1.0), exp(-abs(p.x) * 4.0)) * horz * 1.75;
  // Optical ghosts reflected across the lens axis
  vec2 axis = length(cPos) > 0.03 ? -cPos : vec2(0.32, -0.16);
  vec2 auv = aspectUv(uv, ratio);
  vec3 ghostSum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float f = 0.45 + fi * 0.48;
    vec2 gp = cPos + axis * (f * (0.75 + 0.5 * progress));
    float rad = 0.045 + fi * 0.028;
    float gd = length(auv - gp);
    float ring = smoothstep(rad, rad * 0.65, gd) * (0.35 + 0.65 * smoothstep(rad * 0.2, rad * 0.9, gd));
    vec3 gCol = hue2rgb(fract(0.08 + fi * 0.21));
    ghostSum += gCol * ring * (0.45 - fi * 0.05);
  }
  light += ghostSum * max(ghosts, 0.0);
  float veil = pow(env, 2.8) * 0.55;
  vec3 added = (light * peak + mix(colLin, vec3(1.0), 0.7) * veil) * max(intensity, 0.0);
  vec3 lin = (base + added) / (1.0 + 0.58 * added);
  return vec4(toSRGB(clamp(lin, 0.0, 1.0)), 1.0);
}`,
  },
  {
    name: 'blur',
    aliases: { defocus: {}, bokeh: {}, 'cross-blur': {}, 'defocus-dissolve': {} },
    describe: 'An optical defocus dissolve using a golden-angle bokeh disc: A blurs out while B comes into focus; options: radius, taps, highlights.',
    duration: 0.85, ease: 'inOutSine',
    options: { radius: 0.045, taps: 48, highlights: 0.35 },
    glsl: `vec3 bokehSample(bool isTo, vec2 uv, float rad, int n) {
  if (rad < 1e-4) return toLinear(clamp((isTo ? getToColor(uv) : getFromColor(uv)).rgb, 0.0, 1.0));
  vec3 sum = vec3(0.0);
  float wSum = 0.0;
  float fn = float(n);
  for (int i = 0; i < 96; i++) {
    if (i >= n) break;
    float r = sqrt((float(i) + 0.5) / fn) * rad;
    float a = float(i) * 2.39996323;
    vec2 suv = uv + vec2(cos(a) / ratio, sin(a)) * r;
    vec3 c = toLinear(clamp((isTo ? getToColor(suv) : getFromColor(suv)).rgb, 0.0, 1.0));
    float w = 1.0 + max(highlights, 0.0) * pow(luma(c), 2.2) * 3.5;
    sum += c * w;
    wSum += w;
  }
  return sum / max(wSum, 1e-5);
}
vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  int n = clamp(int(taps), 8, 96);
  float rA = max(radius, 0.0) * min(1.0, pow(progress, 0.65) * 1.25);
  float rB = max(radius, 0.0) * min(1.0, pow(1.0 - progress, 0.65) * 1.25);
  float m = smoothstep(0.08, 0.92, progress);
  vec3 colA = m < 0.999 ? bokehSample(false, uv, rA, n) : vec3(0.0);
  vec3 colB = m > 0.001 ? bokehSample(true, uv, rB, n) : vec3(0.0);
  return vec4(toSRGB(clamp(mix(colA, colB, m), 0.0, 1.0)), 1.0);
}`,
  },
  {
    name: 'chroma',
    aliases: { prism: {}, 'rgb-dissolve': {}, 'chromatic-dissolve': {} },
    describe: 'Prism dispersion transition: RGB colour channels separate along direction and recombine onto B; options: direction, amount, softness.',
    duration: 0.65, ease: 'inOutSine',
    options: { direction: 'right', amount: 0.075, softness: 0.5 },
    glsl: `vec3 prismSample(bool isTo, vec2 uv, vec2 shift, float soft) {
  vec3 acc = vec3(0.0);
  vec3 wTot = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float t = float(i) / 6.0; // 0..1 across spectrum
    float s = (t - 0.5) * 2.0;
    vec2 suv = uv + shift * s;
    vec3 c = toLinear(clamp((isTo ? getToColor(suv) : getFromColor(suv)).rgb, 0.0, 1.0));
    float spread = mix(0.22, 0.42, clamp(soft, 0.0, 1.0));
    vec3 w = vec3(
      exp(-pow((t - 0.12) / spread, 2.0)),
      exp(-pow((t - 0.50) / spread, 2.0)),
      exp(-pow((t - 0.88) / spread, 2.0))
    );
    acc += c * w;
    wTot += w;
  }
  return acc / max(wTot, vec3(1e-5));
}
vec4 transition(vec2 uv) {
  float env = sin(PI * progress);
  if (env < 1e-4) return progress < 0.5 ? getFromColor(uv) : getToColor(uv);
  vec2 dir = normalize(direction);
  vec2 stepDir = vec2(dir.x / ratio, dir.y) * max(amount, 0.0);
  vec2 shiftA = stepDir * env;
  vec2 shiftB = -stepDir * env;
  vec2 driftA = -stepDir * (progress * 0.45 * env);
  vec2 driftB = stepDir * ((1.0 - progress) * 0.45 * env);
  vec3 a = prismSample(false, uv + driftA, shiftA, softness);
  vec3 b = prismSample(true, uv + driftB, shiftB, softness);
  float m = smoothstep(0.12, 0.88, progress);
  return vec4(toSRGB(clamp(mix(a, b, m), 0.0, 1.0)), 1.0);
}`,
  },
];

const BLOOM_EXTRACT = `
uniform sampler2D src; uniform float threshold; uniform float knee;
void main() {
  vec3 c = toLinear(clamp(texture2D(src, vUv).rgb, 0.0, 1.0));
  float br = max(c.r, max(c.g, c.b));
  float k = max(knee, 0.01);
  float soft = clamp(br - threshold + k, 0.0, 2.0 * k);
  soft = (soft * soft) / (4.0 * k + 1e-5);
  float contrib = max(soft, br - threshold) / max(br, 1e-5);
  gl_FragColor = vec4(c * max(contrib, 0.0), 1.0);
}`;

const BLOOM_BLUR = `
uniform sampler2D src; uniform vec2 stepUv;
void main() {
  vec3 s = texture2D(src, vUv).rgb * 0.227027;
  s += (texture2D(src, clamp(vUv + stepUv * 1.3846, 0.0, 1.0)).rgb + texture2D(src, clamp(vUv - stepUv * 1.3846, 0.0, 1.0)).rgb) * 0.316216;
  s += (texture2D(src, clamp(vUv + stepUv * 3.2308, 0.0, 1.0)).rgb + texture2D(src, clamp(vUv - stepUv * 3.2308, 0.0, 1.0)).rgb) * 0.070270;
  gl_FragColor = vec4(s, 1.0);
}`;

const BLOOM_COMP = `
uniform sampler2D src; uniform sampler2D glow1; uniform sampler2D glow2;
uniform vec3 color; uniform float amount; uniform float strength;
void main() {
  vec3 orig = clamp(texture2D(src, vUv).rgb, 0.0, 1.0);
  float k = max(amount, 0.0) * strength;
  if (k < 1e-4) { gl_FragColor = vec4(orig, 1.0); return; }
  vec3 base = toLinear(orig);
  vec3 g = (texture2D(glow1, vUv).rgb * 0.55 + texture2D(glow2, vUv).rgb * 0.95) * toLinear(clamp(color, 0.0, 1.0)) * k;
  vec3 lin = (base + g) / (1.0 + 0.16 * g);
  gl_FragColor = vec4(toSRGB(clamp(lin, 0.0, 1.0)), 1.0);
}`;

export const effects = [
  {
    name: 'bloom',
    aliases: { glow: {}, halation: { color: '#ff8866', threshold: 0.62, radius: 0.04 } },
    describe: 'Soft optical glow radiating from bright parts of the frame; options: threshold, amount, radius, knee, color.',
    options: { threshold: 0.65, amount: 0.9, radius: 0.035, knee: 0.25, color: '#ffffff' },
    create(T) {
      const hw = Math.max(2, Math.round(T.width / 2)); const hh = Math.max(2, Math.round(T.height / 2));
      const qw = Math.max(2, Math.round(T.width / 4)); const qh = Math.max(2, Math.round(T.height / 4));
      const hA = T.target('hA', { width: hw, height: hh });
      const hB = T.target('hB', { width: hw, height: hh });
      const qA = T.target('qA', { width: qw, height: qh });
      const qB = T.target('qB', { width: qw, height: qh });
      return {
        render(t) {
          const u = t.uniforms();
          const rad = Math.max(0.002, Number(u.radius ?? 0.035));
          const sx1 = (rad * 0.24) / t.ratio; const sy1 = rad * 0.24;
          const sx2 = (rad * 0.55) / t.ratio; const sy2 = rad * 0.55;
          t.pass(BLOOM_EXTRACT, { src: t.from, threshold: u.threshold ?? 0.65, knee: u.knee ?? 0.25 }, hA);
          t.pass(BLOOM_BLUR, { src: hA.texture, stepUv: [sx1, 0] }, hB);
          t.pass(BLOOM_BLUR, { src: hB.texture, stepUv: [0, sy1] }, hA);
          t.pass(BLOOM_BLUR, { src: hA.texture, stepUv: [sx2, 0] }, qB);
          t.pass(BLOOM_BLUR, { src: qB.texture, stepUv: [0, sy2] }, qA);
          t.pass(BLOOM_COMP, { src: t.from, glow1: hA.texture, glow2: qA.texture, color: u.color ?? [1, 1, 1], amount: u.amount ?? 0.9, strength: t.strength }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'chromatic',
    aliases: { 'chromatic-aberration': {}, aberration: {}, ca: {}, fringe: {} },
    describe: 'Lens lateral chromatic aberration fringing away from center; options: amount, center, falloff.',
    options: { amount: 0.018, center: [0.5, 0.5], falloff: 1.4 },
    glsl: `vec4 effect(vec2 uv) {
  float k = amount * strength;
  if (abs(k) < 1e-5) return getColor(uv);
  vec2 d = uv - center;
  float r = length(aspectUv(uv, ratio) - aspectUv(center, ratio));
  vec2 shift = d * (k * (0.35 + 2.4 * pow(max(r, 0.0), max(falloff, 0.2))));
  vec3 acc = vec3(0.0);
  vec3 wTot = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float t = float(i) / 4.0;
    float s = (t - 0.5) * 2.0;
    vec3 c = toLinear(clamp(getColor(uv + shift * s).rgb, 0.0, 1.0));
    vec3 w = vec3(
      exp(-pow((t - 0.1) / 0.34, 2.0)),
      exp(-pow((t - 0.5) / 0.34, 2.0)),
      exp(-pow((t - 0.9) / 0.34, 2.0))
    );
    acc += c * w;
    wTot += w;
  }
  return vec4(toSRGB(clamp(acc / max(wTot, vec3(1e-5)), 0.0, 1.0)), 1.0);
}`,
  },
  {
    name: 'leak',
    aliases: { 'light-leak': {}, 'film-leak': {}, 'warm-leak': { color: '#ff8833' } },
    describe: 'A lasting soft analog film light-leak overlay drifting gently along the frame edges; options: amount, color, accent, speed, edge.',
    options: { amount: 0.55, color: '#ff7b29', accent: '#ffd066', speed: 0.4, edge: 'left' },
    enums: { edge: ['left', 'right', 'both'] },
    glsl: `vec4 effect(vec2 uv) {
  float k = max(amount, 0.0) * strength;
  if (k < 1e-4) return getColor(uv);
  float t = time * speed;
  float n1 = fbm(vec2(uv.x * 1.8 * ratio, uv.y * 2.2) + vec2(t * 0.45, -t * 0.3));
  float n2 = fbm(vec2(uv.x * 3.1 * ratio, uv.y * 1.5) + vec2(-t * 0.3, t * 0.55) + 4.2);
  float mLeft = smoothstep(0.68, -0.08, uv.x + (n1 - 0.5) * 0.42);
  float mRight = smoothstep(0.32, 1.08, uv.x + (n2 - 0.5) * 0.42);
  float mask = edge < 0.5 ? mLeft : edge < 1.5 ? mRight : max(mLeft, mRight);
  float breath = 0.72 + 0.28 * sin(t * 2.3 + n1 * 3.0);
  vec3 c1 = toLinear(clamp(color, 0.0, 1.0));
  vec3 c2 = toLinear(clamp(accent, 0.0, 1.0));
  vec3 wash = mix(c1, c2, clamp(n2 * 1.2 - 0.1, 0.0, 1.0)) * mask * (0.55 + 0.7 * n1) * breath * k;
  vec3 base = toLinear(clamp(getColor(uv).rgb, 0.0, 1.0));
  vec3 lin = (base + wash) / (1.0 + 0.25 * wash);
  return vec4(toSRGB(clamp(lin, 0.0, 1.0)), 1.0);
}`,
  },
];
