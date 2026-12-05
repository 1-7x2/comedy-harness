// Class 1, alpha blends and dissolves: how much of each picture, everywhere at once (or by a brightness map).
export const transitions = [
  {
    name: 'cut', describe: 'A straight cut: the next scene simply starts (no overlap).',
    duration: 0, ease: 'linear', options: {},
    glsl: 'vec4 transition(vec2 uv) { return progress < 0.5 ? getFromColor(uv) : getToColor(uv); }',
  },
  {
    name: 'dissolve', aliases: { crossfade: {}, 'cross-dissolve': {}, fade: {}, mix: {} },
    describe: 'A cross dissolve: one picture fades into the other.',
    duration: 0.6, ease: 'inOutSine', options: {},
    glsl: 'vec4 transition(vec2 uv) { return mix(getFromColor(uv), getToColor(uv), progress); }',
  },
  {
    name: 'additive', aliases: { 'film-dissolve': { mode: 'film' }, 'linear-dissolve': { mode: 'linear' }, 'additive-dissolve': {} },
    describe: 'A dissolve in light, not in pixel values: additive (bright parts flare through the middle), film (the old optical-printer look) or linear (an even mix of light).',
    duration: 0.7, ease: 'linear', options: { mode: 'additive' }, enums: { mode: ['additive', 'film', 'linear'] },
    glsl: `vec4 transition(vec2 uv) {
  vec3 a = toLinear(getFromColor(uv).rgb); vec3 b = toLinear(getToColor(uv).rgb); vec3 c;
  if (mode < 0.5) c = a * min(1.0, 2.0 * (1.0 - progress)) + b * min(1.0, 2.0 * progress);
  else if (mode < 1.5) { float p = smoothstep(0.0, 1.0, progress); c = a * (1.0 - p * p) + b * (1.0 - (1.0 - p) * (1.0 - p)); c = c / (1.0 + 0.35 * c * sin(PI * p)); }
  else c = mix(a, b, progress);
  return vec4(toSRGB(c), 1.0);
}`,
  },
  {
    name: 'dip', aliases: { 'dip-to-black': { color: '#000000' }, 'dip-to-white': { color: '#ffffff' }, 'fade-black': { color: '#000000' }, 'fade-white': { color: '#ffffff' }, 'fade-through': {} },
    describe: 'Out to a colour (black by default), then in from it; hold is how long it stays on the colour (share of the transition).',
    duration: 1.0, ease: 'linear', options: { color: '#000000', hold: 0.1 },
    glsl: `vec4 transition(vec2 uv) {
  float h = clamp(hold, 0.0, 0.9); float half1 = (1.0 - h) * 0.5;
  vec3 c = color;
  if (progress < half1) return vec4(mix(getFromColor(uv).rgb, c, smoothstep(0.0, 1.0, progress / max(half1, 1e-4))), 1.0);
  if (progress > 1.0 - half1) return vec4(mix(c, getToColor(uv).rgb, smoothstep(0.0, 1.0, (progress - 1.0 + half1) / max(half1, 1e-4))), 1.0);
  return vec4(c, 1.0);
}`,
  },
  {
    name: 'luma', aliases: { 'luma-fade': {}, 'gradient-fade': { pattern: 'linear' }, 'luma-burn': { pattern: 'from', invert: true }, 'brightness-fade': { pattern: 'from' }, 'radial-fade': { pattern: 'radial' }, 'noise-fade': { pattern: 'noise' } },
    describe: 'A fade along a brightness map: pattern linear (a soft gradient sweeping across), radial (from the middle out), noise (clouds), from (the outgoing picture\'s own darks go first) or to (the incoming picture\'s brights come first). softness 0..1.',
    duration: 1.0, ease: 'inOutSine', options: { pattern: 'linear', direction: 'right', softness: 0.25, invert: false, scale: 3 },
    enums: { pattern: ['linear', 'radial', 'noise', 'from', 'to'] },
    glsl: `float field(vec2 uv) {
  if (pattern < 0.5) { vec2 d = normalize(direction); return clamp(0.5 + dot(uv - 0.5, d) / (abs(d.x) + abs(d.y)), 0.0, 1.0); }
  if (pattern < 1.5) { vec2 p = aspectUv(uv, ratio); return clamp(length(p) / length(vec2(0.5 * ratio, 0.5)), 0.0, 1.0); }
  if (pattern < 2.5) return clamp(fbm(uv * scale * vec2(ratio, 1.0)) * 1.25 - 0.12, 0.0, 1.0);
  if (pattern < 3.5) return luma(getFromColor(uv).rgb);
  return 1.0 - luma(getToColor(uv).rgb);
}
vec4 transition(vec2 uv) {
  float f = field(uv); if (invert) f = 1.0 - f;
  float s = max(softness, 0.001); float e = progress * (1.0 + s);
  float m = 1.0 - smoothstep(e - s, e, f);
  return mix(getFromColor(uv), getToColor(uv), m);
}`,
  },
];
