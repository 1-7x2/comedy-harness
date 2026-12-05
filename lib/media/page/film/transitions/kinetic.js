// Class 3, kinetic and camera-motion transitions: pushes, slides, whip pans, crash/cross zooms, rotational spins, and
// an impact shake-cut. Mirror/clamped sampling keeps every frame filled with zero empty borders.
export const transitions = [
  {
    name: 'push',
    aliases: {
      'push-left': { direction: 'left' },
      'push-right': { direction: 'right' },
      'push-up': { direction: 'up' },
      'push-down': { direction: 'down' },
    },
    describe: 'The incoming picture pushes the outgoing one out of the frame along direction (left, right, up, down or diagonals).',
    duration: 0.6,
    ease: 'inOutCubic',
    options: { direction: 'left' },
    glsl: `vec2 mirrorUv(vec2 st) {
  vec2 m = mod(st, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}
vec2 dirStep(vec2 d) {
  vec2 s = vec2(abs(d.x) > 0.1 ? sign(d.x) : 0.0, abs(d.y) > 0.1 ? sign(d.y) : 0.0);
  return dot(s, s) < 0.5 ? vec2(-1.0, 0.0) : s;
}
vec4 transition(vec2 uv) {
  if (progress <= 0.0) return getFromColor(uv);
  if (progress >= 1.0) return getToColor(uv);
  vec2 sd = dirStep(direction);
  vec2 uvA = uv - sd * progress;
  vec2 uvB = uvA + sd;
  vec2 mid = vec2(0.5) + sd * (progress - 0.5);
  float side = dot(uv - mid, sd);
  return side >= 0.0 ? getFromColor(mirrorUv(uvA)) : getToColor(mirrorUv(uvB));
}`,
  },
  {
    name: 'slide',
    aliases: {
      'slide-in': { mode: 'in' },
      'slide-out': { mode: 'out' },
      cover: { mode: 'in' },
      uncover: { mode: 'out' },
      'slide-left': { direction: 'left', mode: 'in' },
      'slide-right': { direction: 'right', mode: 'in' },
      'slide-up': { direction: 'up', mode: 'in' },
      'slide-down': { direction: 'down', mode: 'in' },
      'slide-out-left': { direction: 'left', mode: 'out' },
      'slide-out-right': { direction: 'right', mode: 'out' },
      'slide-out-up': { direction: 'up', mode: 'out' },
      'slide-out-down': { direction: 'down', mode: 'out' },
    },
    describe: 'One picture slides over or off the other along direction: mode in (B slides over stationary A) or out (A slides off revealing stationary B). shadow softens the moving edge.',
    duration: 0.6,
    ease: 'inOutCubic',
    options: { direction: 'left', mode: 'in', shadow: 0.3 },
    enums: { mode: ['in', 'out'] },
    glsl: `vec2 dirStep(vec2 d) {
  vec2 s = vec2(abs(d.x) > 0.1 ? sign(d.x) : 0.0, abs(d.y) > 0.1 ? sign(d.y) : 0.0);
  return dot(s, s) < 0.5 ? vec2(-1.0, 0.0) : s;
}
vec4 transition(vec2 uv) {
  if (progress <= 0.0) return getFromColor(uv);
  if (progress >= 1.0) return getToColor(uv);
  vec2 sd = dirStep(direction);
  float shEnv = clamp(shadow, 0.0, 1.0) * sin(PI * progress);
  if (mode < 0.5) { // in: B slides over stationary A
    vec2 uvB = uv - sd * (progress - 1.0);
    if (inside(uvB)) return getToColor(uvB);
    float dOut = length(max(max(-uvB, uvB - 1.0), 0.0));
    float shade = 1.0 - shEnv * 0.55 * exp(-dOut * 28.0);
    return vec4(getFromColor(uv).rgb * shade, 1.0);
  }
  // out: A slides off revealing stationary B
  vec2 uvA = uv - sd * progress;
  if (inside(uvA)) return getFromColor(uvA);
  float dOut = length(max(max(-uvA, uvA - 1.0), 0.0));
  float shade = 1.0 - shEnv * 0.55 * exp(-dOut * 28.0);
  return vec4(getToColor(uv).rgb * shade, 1.0);
}`,
  },
  {
    name: 'whip',
    aliases: {
      'whip-pan': {},
      'whip-left': { direction: 'left' },
      'whip-right': { direction: 'right' },
      'whip-up': { direction: 'up' },
      'whip-down': { direction: 'down' },
      'swish-pan': {},
      swish: {},
    },
    describe: 'A fast whip pan along direction with heavy directional motion blur peaking across the middle; blur adjusts the streak length.',
    duration: 0.45,
    ease: 'whip',
    options: { direction: 'left', blur: 1 },
    glsl: `vec2 mirrorUv(vec2 st) {
  vec2 m = mod(st, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}
vec2 dirStep(vec2 d) {
  vec2 s = vec2(abs(d.x) > 0.1 ? sign(d.x) : 0.0, abs(d.y) > 0.1 ? sign(d.y) : 0.0);
  return dot(s, s) < 0.5 ? vec2(-1.0, 0.0) : s;
}
vec3 sampleStrip(vec2 uv, vec2 sd, float p) {
  vec2 uvA = uv - sd * p;
  vec2 uvB = uvA + sd;
  vec2 mid = vec2(0.5) + sd * (p - 0.5);
  float side = dot(uv - mid, sd);
  vec3 c = side >= 0.0 ? getFromColor(mirrorUv(uvA)).rgb : getToColor(mirrorUv(uvB)).rgb;
  return toLinear(c);
}
vec4 transition(vec2 uv) {
  if (progress <= 0.0) return getFromColor(uv);
  if (progress >= 1.0) return getToColor(uv);
  vec2 sd = dirStep(direction);
  float span = max(blur, 0.0) * 0.22 * sin(PI * progress);
  if (span < 1e-4) return vec4(toSRGB(sampleStrip(uv, sd, progress)), 1.0);
  vec3 sum = vec3(0.0);
  float wSum = 0.0;
  for (int i = -12; i <= 12; i++) {
    float t = float(i) / 12.0;
    float w = 1.0 - 0.45 * t * t;
    sum += sampleStrip(uv, sd, progress + t * span) * w;
    wSum += w;
  }
  return vec4(toSRGB(sum / wSum), 1.0);
}`,
  },
  {
    name: 'zoom',
    aliases: {
      'zoom-in': { mode: 'in' },
      'crash-zoom': { mode: 'in', scale: 3.2, blur: 0.55 },
      'zoom-out': { mode: 'out' },
      'pull-out': { mode: 'out' },
      'cross-zoom': { mode: 'cross' },
      'zoom-blur': { mode: 'cross' },
    },
    describe: 'A camera zoom transition around center [x, y]: mode in (crash zoom into A, then B lands from big), out (A pulls away small revealing B), or cross (CrossZoom radial blur). scale and blur control depth and streak.',
    duration: 0.55,
    ease: 'inOutCubic',
    options: { mode: 'in', center: [0.5, 0.5], scale: 2.4, blur: 0.45 },
    enums: { mode: ['in', 'out', 'cross'] },
    glsl: `vec2 mirrorUv(vec2 st) {
  vec2 m = mod(st, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}
vec3 sampleIn(vec2 uv, float p, float zMax) {
  float t1 = clamp(p * 2.0, 0.0, 1.0);
  float t2 = clamp((p - 0.5) * 2.0, 0.0, 1.0);
  float zA = mix(1.0, zMax, t1 * t1);
  float zB = mix(zMax, 1.0, 1.0 - (1.0 - t2) * (1.0 - t2));
  float m = smoothstep(0.38, 0.62, p);
  vec3 cA = m < 0.999 ? toLinear(getFromColor(mirrorUv(center + (uv - center) / zA)).rgb) : vec3(0.0);
  vec3 cB = m > 0.001 ? toLinear(getToColor(mirrorUv(center + (uv - center) / zB)).rgb) : vec3(0.0);
  return mix(cA, cB, m);
}
vec3 sampleOut(vec2 uv, float p, float zMax) {
  float t1 = clamp(p * 1.65, 0.0, 1.0);
  float scaleA = mix(1.0, 1.0 / zMax, t1 * t1);
  float zB = mix(1.0 + 0.45 * (zMax - 1.0), 1.0, smoothstep(0.0, 1.0, p));
  vec2 uvA = center + (uv - center) / max(scaleA, 0.05);
  vec2 uvB = center + (uv - center) / max(zB, 0.05);
  vec3 cB = toLinear(getToColor(mirrorUv(uvB)).rgb);
  float edge = min(min(uvA.x, 1.0 - uvA.x), min(uvA.y, 1.0 - uvA.y));
  float aMask = smoothstep(0.0, 0.025, edge) * (1.0 - smoothstep(0.45, 0.70, p));
  if (aMask <= 0.001) return cB;
  vec3 cA = toLinear(getFromColor(clamp(uvA, 0.0, 1.0)).rgb);
  return mix(cB, cA, aMask);
}
vec4 transition(vec2 uv) {
  if (progress <= 0.0) return getFromColor(uv);
  if (progress >= 1.0) return getToColor(uv);
  float zMax = max(1.15, scale);
  float bEnv = max(blur, 0.0) * sin(PI * progress);

  if (mode < 0.5) { // in: crash zoom into A, B lands from big
    float rSpan = bEnv * 0.24;
    if (rSpan < 1e-4) return vec4(toSRGB(sampleIn(uv, progress, zMax)), 1.0);
    vec3 sum = vec3(0.0); float wSum = 0.0;
    for (int i = 0; i < 18; i++) {
      float t = float(i) / 17.0;
      float w = 1.0 - 0.5 * t;
      vec2 suv = mix(uv, center, t * rSpan);
      sum += sampleIn(suv, progress, zMax) * w;
      wSum += w;
    }
    return vec4(toSRGB(sum / wSum), 1.0);
  }
  if (mode < 1.5) { // out: A pulls away small revealing B
    float rSpan = bEnv * 0.20;
    if (rSpan < 1e-4) return vec4(toSRGB(sampleOut(uv, progress, zMax)), 1.0);
    vec3 sum = vec3(0.0); float wSum = 0.0;
    for (int i = 0; i < 18; i++) {
      float t = float(i) / 17.0;
      float w = 1.0 - 0.5 * t;
      vec2 suv = mix(uv, center, t * rSpan);
      sum += sampleOut(suv, progress, zMax) * w;
      wSum += w;
    }
    return vec4(toSRGB(sum / wSum), 1.0);
  }
  // cross: gl-transitions CrossZoom style radial zoom blur
  float dissolve = progress < 0.5
    ? 0.5 * pow(2.0, 16.0 * (progress - 0.5))
    : 1.0 - 0.5 * pow(2.0, -16.0 * (progress - 0.5));
  float st = max(blur, 0.15) * 0.85 * sin(PI * progress);
  float zPulse = 1.0 + 0.18 * (zMax - 1.0) * sin(PI * progress);
  vec2 baseUv = center + (uv - center) / zPulse;
  vec3 sum = vec3(0.0); float wSum = 0.0;
  for (int i = 0; i < 24; i++) {
    float t = (float(i) + 0.5) / 24.0;
    float w = 4.0 * (t - t * t) + 0.05;
    vec2 suv = mirrorUv(mix(baseUv, center, t * st));
    vec3 cA = dissolve < 0.999 ? toLinear(getFromColor(suv).rgb) : vec3(0.0);
    vec3 cB = dissolve > 0.001 ? toLinear(getToColor(suv).rgb) : vec3(0.0);
    sum += mix(cA, cB, dissolve) * w;
    wSum += w;
  }
  return vec4(toSRGB(sum / wSum), 1.0);
}`,
  },
  {
    name: 'spin',
    aliases: {
      'spin-cw': { direction: 'cw' },
      'spin-ccw': { direction: 'ccw' },
      'spin-left': { direction: 'ccw' },
      'spin-right': { direction: 'cw' },
      'spin-blur': {},
      'whirl-spin': { turns: 1 },
    },
    describe: 'A spins away as B spins into place around center [x, y] with rotational motion blur. turns sets revolutions (0.5 = half turn), direction is cw or ccw, blur scales the rotational smear.',
    duration: 0.55,
    ease: 'inOutCubic',
    options: { turns: 0.5, direction: 'cw', center: [0.5, 0.5], blur: 1, zoom: 0.2 },
    enums: { direction: ['cw', 'ccw', 'clockwise', 'counterclockwise', 'right', 'left'] },
    glsl: `vec2 mirrorUv(vec2 st) {
  vec2 m = mod(st, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}
vec2 rotAround(vec2 uv, vec2 c, float a, float z) {
  vec2 p = vec2((uv.x - c.x) * ratio, uv.y - c.y) / max(z, 0.1);
  p = rot2(-a) * p;
  return vec2(p.x / ratio + c.x, p.y + c.y);
}
vec4 transition(vec2 uv) {
  if (progress <= 0.0) return getFromColor(uv);
  if (progress >= 1.0) return getToColor(uv);
  float dirSign = mod(direction + 0.5, 2.0) < 1.0 ? 1.0 : -1.0;
  float totalAngle = turns * TAU * dirSign;
  float bell = sin(PI * progress);
  float z = 1.0 + max(zoom, 0.0) * bell;
  float angA = totalAngle * progress;
  float angB = totalAngle * (progress - 1.0);
  float bAngle = min(0.55, max(blur, 0.0) * 0.26 * max(0.5, abs(turns))) * bell;
  float m = smoothstep(0.35, 0.65, progress);

  if (bAngle < 1e-4) {
    vec3 cA = m < 0.999 ? toLinear(getFromColor(mirrorUv(rotAround(uv, center, angA, z))).rgb) : vec3(0.0);
    vec3 cB = m > 0.001 ? toLinear(getToColor(mirrorUv(rotAround(uv, center, angB, z))).rgb) : vec3(0.0);
    return vec4(toSRGB(mix(cA, cB, m)), 1.0);
  }
  vec3 sum = vec3(0.0); float wSum = 0.0;
  for (int i = -10; i <= 10; i++) {
    float t = float(i) / 10.0;
    float w = 1.0 - 0.45 * t * t;
    float da = t * bAngle;
    vec3 cA = m < 0.999 ? toLinear(getFromColor(mirrorUv(rotAround(uv, center, angA + da, z))).rgb) : vec3(0.0);
    vec3 cB = m > 0.001 ? toLinear(getToColor(mirrorUv(rotAround(uv, center, angB + da, z))).rgb) : vec3(0.0);
    sum += mix(cA, cB, m) * w;
    wSum += w;
  }
  return vec4(toSRGB(sum / wSum), 1.0);
}`,
  },
  {
    name: 'shake-cut',
    aliases: {
      'impact-cut': {},
      'hit-cut': {},
      jolt: {},
      'punch-cut': {},
      'slam-cut': {},
    },
    describe: 'An impact hard cut at the midpoint with a decaying camera-shake jolt, punch zoom, and brief RGB chromatic split. amount scales the shake, rgb scales the colour split, frequency sets the shake speed.',
    duration: 0.5,
    ease: 'linear',
    options: { amount: 1, rgb: 1, frequency: 18 },
    glsl: `vec2 mirrorUv(vec2 st) {
  vec2 m = mod(st, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}
vec2 transformUv(vec2 uv, vec2 shift, float roll, float z) {
  vec2 p = vec2((uv.x - 0.5) * ratio, uv.y - 0.5) / max(z, 0.1);
  p = rot2(-roll) * p;
  return vec2(p.x / ratio + 0.5, p.y + 0.5) + shift;
}
vec4 transition(vec2 uv) {
  if (progress <= 0.0) return getFromColor(uv);
  if (progress >= 1.0) return getToColor(uv);
  float amt = max(amount, 0.0);
  float freq = max(frequency, 1.0);
  bool after = progress >= 0.5;
  vec2 shift = vec2(0.0);
  float roll = 0.0;
  float z = 1.0;
  vec2 rgbOff = vec2(0.0);

  if (!after) {
    // Brief anticipation tremor and punch-in into the impact cut
    float v = progress * 2.0;
    float env = v * v * v * 0.45;
    float ph = (1.0 - v) * freq * 0.8;
    shift = vec2(-cos(ph + 0.4), -sin(ph * 1.3 + 0.9)) * (0.028 * amt * env);
    roll = -0.025 * amt * env;
    z = 1.0 + 0.12 * amt * env;
    rgbOff = vec2(0.010, -0.004) * max(rgb, 0.0) * env;
  } else {
    // Heavy jolt at the cut (u = 0) decaying smoothly to 0 by progress = 1
    float u = (progress - 0.5) * 2.0;
    float env = exp(-3.2 * u) * (1.0 - u);
    float ph = u * freq;
    float sx = cos(ph + 0.3) * 0.70 + cos(ph * 2.13 + 1.1) * 0.30;
    float sy = cos(ph * 1.27 - 0.5) * 0.70 + sin(ph * 2.41 + 0.8) * 0.30;
    float sr = cos(ph * 0.93 + 0.7) * 0.75 + sin(ph * 1.87) * 0.25;
    shift = vec2(sx, sy) * (0.055 * amt * env);
    roll = sr * (0.055 * amt * env);
    z = 1.0 + 0.14 * amt * env;
    float rgbEnv = exp(-4.8 * u) * (1.0 - u);
    rgbOff = vec2(sx * 0.022 + 0.010, sy * 0.010) * max(rgb, 0.0) * rgbEnv;
  }

  vec2 base = transformUv(uv, shift, roll, z);
  vec2 uvR = mirrorUv(base + rgbOff);
  vec2 uvG = mirrorUv(base);
  vec2 uvB = mirrorUv(base - rgbOff);
  if (!after) {
    return vec4(getFromColor(uvR).r, getFromColor(uvG).g, getFromColor(uvB).b, 1.0);
  }
  return vec4(getToColor(uvR).r, getToColor(uvG).g, getToColor(uvB).b, 1.0);
}`,
  },
];
