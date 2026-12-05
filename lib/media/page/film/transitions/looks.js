// Effects that change the look of a stretch of the video (or all of it): fades in and out, flashes, a vignette,
// film grain, letterbox bars, colour grading. Each has strength (0 → 1 → 0 over a timed effect, 1 when it lasts)
// and progress (0..1 through the effect).
export const effects = [
  {
    name: 'fade-in', aliases: { 'fade-from-black': {}, 'fade-from-white': { color: '#ffffff' } },
    describe: 'Fades in from a colour (black) over duration seconds from at.', duration: 1, options: { color: '#000000' },
    glsl: 'vec4 effect(vec2 uv) { return vec4(mix(color, getColor(uv).rgb, smoothstep(0.0, 1.0, progress)), 1.0); }',
  },
  {
    name: 'fade-out', aliases: { 'fade-to-black': {}, 'fade-to-white': { color: '#ffffff' } },
    describe: 'Fades out to a colour (black) over duration seconds from at (at: the end − duration for an ending).', duration: 1, options: { color: '#000000', hold: true },
    glsl: 'vec4 effect(vec2 uv) { return vec4(mix(getColor(uv).rgb, color, smoothstep(0.0, 1.0, progress)), 1.0); }',
  },
  {
    name: 'flash', aliases: { 'white-flash': {}, 'camera-flash': { color: '#ffffff', decay: 6 } },
    describe: 'A flash of light that blooms and fades (a hit, a photo, a cut on the beat). Strength: amount.', duration: 0.35, options: { color: '#ffffff', amount: 1, decay: 4 },
    glsl: `vec4 effect(vec2 uv) {
  float k = amount * (progress < 0.12 ? smoothstep(0.0, 0.12, progress) : exp(-decay * (progress - 0.12)));
  vec3 lin = toLinear(getColor(uv).rgb) + toLinear(color) * k * 1.4;
  return vec4(toSRGB(lin / (1.0 + 0.25 * lin)), 1.0);
}`,
  },
  {
    name: 'vignette', describe: 'Darker corners: amount 0..1, size (where it starts, 0.2 small .. 0.8 only the corners).', options: { amount: 0.5, size: 0.45, color: '#000000' },
    glsl: `vec4 effect(vec2 uv) {
  float d = length(aspectUv(uv, ratio) / vec2(0.5 * ratio, 0.5) * 0.7071);
  float v = smoothstep(size, size + 0.65, d) * amount * strength;
  return vec4(mix(getColor(uv).rgb, color, v), 1.0);
}`,
  },
  {
    name: 'grain', aliases: { 'film-grain': {}, noise: {} }, describe: 'Film grain that moves every frame: amount 0..1 (0.15 is subtle), size of a grain in pixels.', options: { amount: 0.15, size: 1.5 },
    glsl: `vec4 effect(vec2 uv) {
  vec3 c = getColor(uv).rgb;
  vec2 g = floor(uv * resolution / max(size, 1.0));
  float n = hash12(g + fract(time * 24.0) * 913.0) + hash12(g * 1.7 + fract(time * 24.0) * 371.0) - 1.0;
  float k = amount * strength * (1.0 - 0.6 * abs(luma(c) - 0.5) * 2.0);
  return vec4(clamp(c + n * k * 0.5, 0.0, 1.0), 1.0);
}`,
  },
  {
    name: 'letterbox', aliases: { cinematic: { aspect: 2.39 }, bars: {} }, describe: 'Black bars top and bottom to a wider shape (aspect 2.39 is cinema); timed, they slide in and out.', options: { aspect: 2.39, color: '#000000' },
    glsl: `vec4 effect(vec2 uv) {
  float h = clamp(0.5 * (1.0 - ratio / max(aspect, 0.1)), 0.0, 0.5) * strength;
  return abs(uv.y - 0.5) > 0.5 - h ? vec4(color, 1.0) : getColor(uv);
}`,
  },
  {
    name: 'grade', aliases: { 'color-grade': {}, look: {}, tint: { tint_amount: 0.25 } },
    describe: 'Colour grading: exposure (stops), contrast, saturation (0 grey .. 2 vivid), temperature (−1 cool .. 1 warm), tint colour with tint_amount, lift (raise the blacks).',
    options: { exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: '#ffffff', tint_amount: 0, lift: 0 },
    probe: { saturation: 0.4, temperature: 0.7, contrast: 1.2 },
    glsl: `vec4 effect(vec2 uv) {
  vec3 src = getColor(uv).rgb; vec3 c = toLinear(src) * exp2(exposure);
  c *= vec3(1.0 + 0.12 * temperature, 1.0, 1.0 - 0.14 * temperature);
  c = toSRGB(c);
  c = (c - 0.5) * contrast + 0.5;
  c = mix(vec3(luma(c)), c, saturation);
  c = mix(c, c * tint * 1.6, tint_amount);
  c = lift + c * (1.0 - lift);
  return vec4(mix(src, clamp(c, 0.0, 1.0), strength), 1.0);
}`,
  },
  {
    name: 'invert', describe: 'Turns the picture into its negative (a hit, a dream).', duration: 0.2, options: {},
    glsl: 'vec4 effect(vec2 uv) { vec3 c = getColor(uv).rgb; return vec4(mix(c, 1.0 - c, strength), 1.0); }',
  },
];
