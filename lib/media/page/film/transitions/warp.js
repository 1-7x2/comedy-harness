// Warp and distortion transitions and effects: liquid displacement, vortex twirl, water ripples, mosaic pixelate,
// directional elastic stretch, heat-haze wobble and fisheye bulge/pinch.
const MIRROR_UV = `vec2 mirrorUv(vec2 p) { vec2 m = mod(p, 2.0); return mix(m, 2.0 - m, step(1.0, m)); }`;

export const transitions = [
  {
    name: 'liquid',
    aliases: { 'liquid-warp': {}, melt: { direction: 'down' }, goo: { scale: 3.0, amount: 0.16 } },
    describe: 'Directional liquid warp with flowing simplex-noise displacement across the boundary; options: direction, amount, scale, softness.',
    duration: 0.9, ease: 'inOutSine',
    options: { direction: 'right', amount: 0.12, scale: 3.8, softness: 0.22 },
    glsl: `${MIRROR_UV}
vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float env = sin(PI * progress);
  vec2 dir = normalize(direction);
  float along = clamp(0.5 + dot(uv - 0.5, dir) / max(abs(dir.x) + abs(dir.y), 1e-4), 0.0, 1.0);
  vec2 q = uv * max(scale, 0.5) * vec2(ratio, 1.0);
  float wave = fbm(q - dir * progress * 1.9);
  vec2 flow = vec2(snoise(q - dir * progress * 2.4), snoise(q + vec2(5.2, 1.3) - dir * progress * 2.4));
  float s = max(softness, 0.01);
  float f = clamp(along + (wave - 0.5) * 0.55 * env, 0.0, 1.0);
  float e = progress * (1.0 + s);
  float m = 1.0 - smoothstep(e - s, e, f);
  vec2 disp = (flow * 0.72 + dir * (0.35 + 0.65 * wave)) * max(amount, 0.0) * env;
  vec2 uvA = mirrorUv(uv - disp * (0.3 + 0.7 * progress));
  vec2 uvB = mirrorUv(uv + disp * (0.3 + 0.7 * (1.0 - progress)));
  vec3 c = mix(getFromColor(uvA).rgb, getToColor(uvB).rgb, m);
  float sheen = m * (1.0 - m) * 4.0 * env * (0.5 + 0.5 * flow.x);
  return vec4(clamp(c + sheen * 0.06, 0.0, 1.0), 1.0);
}`,
  },
  {
    name: 'twirl',
    aliases: { swirl: {}, vortex: {}, whirlpool: { turns: 3.0 } },
    describe: 'Vortex swirl twisting A around center and unwinding into B; options: center, turns (negative spins the other way), radius.',
    duration: 0.85, ease: 'inOutCubic',
    options: { center: [0.5, 0.5], turns: 1.5, radius: 0.8 },
    glsl: `${MIRROR_UV}
vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float env = sin(PI * progress);
  vec2 p = aspectUv(uv, ratio) - aspectUv(center, ratio);
  float d = length(p);
  float fall = pow(smoothstep(max(radius, 0.05), 0.0, d), 1.35);
  float pull = 1.0 + 0.14 * env * fall;
  float angA = turns * TAU * fall * progress;
  float angB = -turns * TAU * fall * (1.0 - progress);
  vec2 pA = rot2(-angA) * (p * pull);
  vec2 pB = rot2(-angB) * (p * pull);
  vec2 uvA = mirrorUv(center + vec2(pA.x / ratio, pA.y));
  vec2 uvB = mirrorUv(center + vec2(pB.x / ratio, pB.y));
  float m = smoothstep(0.18, 0.82, progress);
  return vec4(mix(getFromColor(uvA).rgb, getToColor(uvB).rgb, m), 1.0);
}`,
  },
  {
    name: 'ripple',
    aliases: { 'water-ripple': {}, waves: {}, 'ripple-rings': {} },
    describe: 'Concentric water ripple rings expanding outward from center while revealing B; options: center, waves, amplitude, speed.',
    duration: 0.9, ease: 'inOutSine',
    options: { center: [0.5, 0.5], waves: 10, amplitude: 0.035, speed: 2.0 },
    glsl: `${MIRROR_UV}
vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float env = sin(PI * progress);
  vec2 p = aspectUv(uv, ratio) - aspectUv(center, ratio);
  float d = length(p);
  vec2 dir = p / max(d, 1e-5);
  float maxR = length(vec2(max(center.x, 1.0 - center.x) * ratio, max(center.y, 1.0 - center.y)));
  float front = mix(-0.28, maxR + 0.28, progress);
  float m = 1.0 - smoothstep(front - 0.24, front + 0.14, d);
  float phase = d * waves * TAU - progress * speed * TAU;
  float waveEnv = exp(-abs(d - max(front, 0.0)) * 2.2) * 0.65 + exp(-d * 1.4) * 0.45;
  float disp = sin(phase) * amplitude * env * waveEnv;
  vec2 off = vec2(dir.x / ratio, dir.y) * disp;
  vec2 suv = mirrorUv(uv + off);
  vec3 col = mix(getFromColor(suv).rgb, getToColor(suv).rgb, m);
  float crest = cos(phase) * env * waveEnv * 0.07;
  return vec4(clamp(col + crest, 0.0, 1.0), 1.0);
}`,
  },
  {
    name: 'pixelate',
    aliases: { mosaic: {}, 'pixel-blocks': {}, '8bit': { cells: 12 } },
    describe: 'Mosaic pixelate transition: square blocks grow to max cell size in the middle, cut under it, then shrink back to full resolution; options: cells (vertical blocks at peak).',
    duration: 0.75, ease: 'inOutSine',
    options: { cells: 16 },
    glsl: `vec4 transition(vec2 uv) {
  float env = sin(PI * progress);
  if (env < 1e-3) return progress < 0.5 ? getFromColor(uv) : getToColor(uv);
  float maxPx = max(2.0, resolution.y / max(cells, 2.0));
  float px = pow(maxPx, env);
  vec2 grid = resolution / px;
  vec2 q = (floor((uv - 0.5) * grid) + 0.5) / grid + 0.5;
  float m = smoothstep(0.35, 0.65, progress);
  return mix(getFromColor(q), getToColor(q), m);
}`,
  },
  {
    name: 'stretch',
    aliases: { squeeze: {}, 'elastic-stretch': {}, 'stretch-smear': { blur: 0.7 } },
    describe: 'A squeezes and stretches out along direction while B stretches in with optional directional motion smear; options: direction, amount, blur.',
    duration: 0.6, ease: 'inOutCubic',
    options: { direction: 'right', amount: 1.0, blur: 0.4 },
    glsl: `${MIRROR_UV}
vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float env = sin(PI * progress);
  vec2 dir = normalize(direction);
  float span = max(abs(dir.x) + abs(dir.y), 1e-4);
  float t = clamp(0.5 + dot(uv - 0.5, dir) / span, 0.0, 1.0);
  float curve = 1.0 + 0.45 * max(amount, 0.0) * env;
  bool isB = t < progress;
  float localT = isB
    ? pow(clamp(t / max(progress, 1e-4), 0.0, 1.0), 1.0 / curve)
    : 1.0 - pow(clamp((1.0 - t) / max(1.0 - progress, 1e-4), 0.0, 1.0), 1.0 / curve);
  vec2 baseUv = mirrorUv(uv + dir * ((localT - t) * span));
  float smear = max(blur, 0.0) * 0.055 * env;
  if (smear < 1e-4) return isB ? getToColor(baseUv) : getFromColor(baseUv);
  vec2 stepDir = vec2(dir.x / ratio, dir.y) * smear;
  vec3 sum = vec3(0.0);
  for (int i = -3; i <= 3; i++) {
    vec2 suv = mirrorUv(baseUv + stepDir * (float(i) / 3.0));
    sum += (isB ? getToColor(suv) : getFromColor(suv)).rgb;
  }
  return vec4(sum / 7.0, 1.0);
}`,
  },
];

export const effects = [
  {
    name: 'wobble',
    aliases: { 'heat-haze': { frequency: 14, speed: 3.4, amount: 0.009 }, underwater: { frequency: 6, speed: 1.8, amount: 0.018 }, shimmer: {} },
    describe: 'Heat-haze or underwater refraction wobble driven by flowing waves and simplex noise; options: amount, frequency, speed.',
    options: { amount: 0.014, frequency: 8.0, speed: 2.2 },
    glsl: `${MIRROR_UV}
vec4 effect(vec2 uv) {
  float k = max(amount, 0.0) * strength;
  if (k < 1e-5) return getColor(uv);
  float t = time * speed;
  vec2 p = uv * vec2(ratio, 1.0) * max(frequency, 0.5);
  float wx = sin(p.y * 1.4 + t * 2.1) * 0.45 + snoise(p * 0.45 + vec2(0.0, -t * 0.65)) * 0.55;
  float wy = cos(p.x * 1.2 - t * 1.7) * 0.45 + snoise(p * 0.45 + vec2(4.3, -t * 0.65)) * 0.55;
  vec2 off = vec2(wx / ratio, wy) * k;
  return getColor(mirrorUv(uv + off));
}`,
  },
  {
    name: 'bulge',
    aliases: { fisheye: { amount: 0.65, radius: 0.85 }, pinch: { amount: -0.55 }, magnify: { amount: 0.5, radius: 0.45 } },
    describe: 'Fisheye lens bulge (positive amount) or pinch (negative amount) centered at center within radius; options: center, amount, radius.',
    options: { center: [0.5, 0.5], amount: 0.55, radius: 0.7 },
    glsl: `${MIRROR_UV}
vec4 effect(vec2 uv) {
  float k = clamp(amount * strength, -1.35, 2.5);
  if (abs(k) < 1e-4) return getColor(uv);
  vec2 p = aspectUv(uv, ratio) - aspectUv(center, ratio);
  float r = length(p);
  float rad = max(radius, 0.05);
  if (r >= rad) return getColor(uv);
  float s = 1.0 - r / rad;
  float scale = exp(-k * s * s * 1.2);
  vec2 q = p * scale;
  vec2 suv = center + vec2(q.x / ratio, q.y);
  return getColor(mirrorUv(suv));
}`,
  },
];
