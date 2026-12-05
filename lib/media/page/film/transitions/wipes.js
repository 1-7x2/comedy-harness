// Class 2, geometric wipes and masks: a field threshold sweeps 0..1 across the frame, switching A to B with a soft
// edge and optional glowing border line. All shapes are aspect-correct and reach the farthest corner by progress = 1.
export const transitions = [
  {
    name: 'wipe',
    aliases: {
      'wipe-left': { shape: 'line', direction: 'left' },
      'wipe-right': { shape: 'line', direction: 'right' },
      'wipe-up': { shape: 'line', direction: 'up' },
      'wipe-down': { shape: 'line', direction: 'down' },
      'diagonal-wipe': { shape: 'line', direction: 'down-right' },
      clock: { shape: 'clock' },
      'clock-wipe': { shape: 'clock' },
      'radial-wipe': { shape: 'iris' },
      iris: { shape: 'iris', invert: false },
      'iris-in': { shape: 'iris', invert: false },
      'iris-out': { shape: 'iris', invert: true },
      'iris-wipe': { shape: 'iris', invert: false },
      circle: { shape: 'iris', invert: false },
      'circle-wipe': { shape: 'iris', invert: false },
      'diamond-wipe': { shape: 'diamond' },
      'star-wipe': { shape: 'star' },
      'heart-wipe': { shape: 'heart' },
      'box-wipe': { shape: 'box' },
      'barn-doors': { shape: 'barn', direction: 'right' },
      'barn-door': { shape: 'barn', direction: 'right' },
      'barn-doors-vertical': { shape: 'barn', direction: 'up' },
      'split-wipe': { shape: 'barn', direction: 'right' },
      'split-vertical': { shape: 'barn', direction: 'up' },
      blinds: { shape: 'blinds', direction: 'right' },
      'venetian-blinds': { shape: 'blinds', direction: 'down' },
      checkerboard: { shape: 'checker' },
      'checker-wipe': { shape: 'checker' },
      'noise-wipe': { shape: 'noise', softness: 0.08 },
      'burn-wipe': { shape: 'noise', softness: 0.06, border: 0.04, border_color: '#ff6a00' },
    },
    describe: 'A geometric wipe along a shape field: shape line, clock (start angle in degrees), iris (or radial), diamond, star (points), heart, box, barn (splits from middle along direction), blinds (count strips), checker (count cells) or noise (scale). Options: direction, center [x, y], softness, invert (grow out vs close in), border width and border_color.',
    duration: 0.7,
    ease: 'inOutSine',
    options: {
      shape: 'line',
      direction: 'right',
      center: [0.5, 0.5],
      softness: 0.04,
      count: 8,
      points: 5,
      angle: 0,
      scale: 4,
      invert: false,
      border: 0,
      border_color: '#ffffff',
    },
    enums: { shape: ['line', 'clock', 'iris', 'radial', 'diamond', 'star', 'heart', 'box', 'barn', 'blinds', 'checker', 'noise'] },
    glsl: `vec2 safeDir(vec2 d) {
  float len = length(d);
  return len > 1e-4 ? d / len : vec2(1.0, 0.0);
}
float starR(vec2 p, float n, float k) {
  float d2 = dot(p, p);
  if (d2 < 1e-10) return 0.0;
  float an = PI / n;
  float bn = mod(atan(p.x, p.y), 2.0 * an) - an;
  vec2 q = sqrt(d2) * vec2(cos(bn), abs(sin(bn)));
  float sa = sin(an); float ca = cos(an);
  return (q.x * sa + q.y * (k - ca)) / max(k * sa, 1e-5);
}
float heartR(vec2 p) {
  float px = abs(p.x); float py = p.y;
  if (py <= -0.2 * px) return (px - py) / 0.96;
  float a = px * px + py * py;
  float b = 0.25 * px + 0.15 * py;
  return max(0.0, sqrt(b * b + 0.04 * a) - b) / 0.064;
}
float field(vec2 uv) {
  vec2 d = safeDir(direction);
  vec2 p = vec2((uv.x - center.x) * ratio, uv.y - center.y);
  float rx0 = -center.x * ratio; float rx1 = (1.0 - center.x) * ratio;
  float ry0 = -center.y; float ry1 = (1.0 - center.y);
  vec2 c0 = vec2(rx0, ry0); vec2 c1 = vec2(rx1, ry0);
  vec2 c2 = vec2(rx0, ry1); vec2 c3 = vec2(rx1, ry1);
  vec2 far = vec2(max(abs(rx0), abs(rx1)), max(abs(ry0), abs(ry1)));

  if (shape < 0.5) { // line
    vec2 ap = aspectUv(uv, ratio);
    float span = max(abs(d.x) * ratio + abs(d.y), 1e-4);
    return clamp(0.5 + dot(ap, d) / span, 0.0, 1.0);
  }
  if (shape < 1.5) { // clock
    float a = (dot(p, p) < 1e-10) ? 0.0 : atan(p.x, p.y);
    return mod(a - radians(angle), TAU) / TAU;
  }
  if (shape < 3.5) { // iris / radial
    return clamp(length(p) / max(length(far), 1e-4), 0.0, 1.0);
  }
  if (shape < 4.5) { // diamond
    return clamp((abs(p.x) + abs(p.y)) / max(far.x + far.y, 1e-4), 0.0, 1.0);
  }
  if (shape < 5.5) { // star
    float n = clamp(floor(points + 0.5), 3.0, 24.0);
    float an = PI / n;
    float k = min(0.42, 0.58 * cos(an));
    float rMax = max(max(starR(c0, n, k), starR(c1, n, k)), max(starR(c2, n, k), starR(c3, n, k)));
    for (int i = 0; i < 24; i++) {
      if (float(i) >= n) break;
      float th = (2.0 * float(i) + 1.0) * an;
      vec2 vDir = vec2(sin(th), cos(th));
      float tx = vDir.x > 1e-5 ? rx1 / vDir.x : (vDir.x < -1e-5 ? rx0 / vDir.x : 1e9);
      float ty = vDir.y > 1e-5 ? ry1 / vDir.y : (vDir.y < -1e-5 ? ry0 / vDir.y : 1e9);
      rMax = max(rMax, max(0.0, min(tx, ty)) / k);
    }
    return clamp(starR(p, n, k) / max(rMax, 1e-4), 0.0, 1.0);
  }
  if (shape < 6.5) { // heart
    float rMax = max(max(heartR(c0), heartR(c1)), max(heartR(c2), heartR(c3)));
    rMax = max(rMax, heartR(vec2(clamp(0.0, rx0, rx1), ry1)));
    return clamp(heartR(p) / max(rMax, 1e-4), 0.0, 1.0);
  }
  if (shape < 7.5) { // box
    return clamp(max(abs(p.x), abs(p.y)) / max(max(far.x, far.y), 1e-4), 0.0, 1.0);
  }
  if (shape < 8.5) { // barn
    float m0 = max(abs(dot(c0, d)), abs(dot(c1, d)));
    float m1 = max(abs(dot(c2, d)), abs(dot(c3, d)));
    return clamp(abs(dot(p, d)) / max(max(m0, m1), 1e-4), 0.0, 1.0);
  }
  if (shape < 9.5) { // blinds
    vec2 ap = aspectUv(uv, ratio);
    float span = max(abs(d.x) * ratio + abs(d.y), 1e-4);
    float t = clamp(0.5 + dot(ap, d) / span, 0.0, 0.99999);
    float n = max(1.0, floor(count + 0.5));
    return fract(t * n);
  }
  if (shape < 10.5) { // checker
    float rows = max(1.0, floor(count + 0.5));
    vec2 grid = vec2(max(1.0, floor(rows * ratio + 0.5)), rows);
    vec2 cell = floor(clamp(uv, 0.0, 0.99999) * grid);
    vec2 cellUv = cell / max(grid - 1.0, vec2(1.0));
    vec2 cp = aspectUv(cellUv, ratio);
    float span = max(abs(d.x) * ratio + abs(d.y), 1e-4);
    float sweep = clamp(0.5 + dot(cp, d) / span, 0.0, 1.0);
    float parity = mod(cell.x + cell.y, 2.0);
    float jitter = hash12(cell + 13.7);
    return clamp(sweep * 0.52 + parity * 0.30 + jitter * 0.18, 0.0, 1.0);
  }
  // noise
  float n = fbm(aspectUv(uv, ratio) * max(scale, 0.25) + vec2(3.7, 1.9));
  return clamp((n - 0.15) / 0.70, 0.0, 1.0);
}
vec4 transition(vec2 uv) {
  if (progress <= 0.0) return getFromColor(uv);
  if (progress >= 1.0) return getToColor(uv);
  float f = field(uv);
  if (invert) f = 1.0 - f;
  float s = max(softness, 0.002);
  float bw = max(border, 0.0);
  float halfB = 0.5 * bw;
  float bSoft = max(0.003, 0.35 * s);
  float pad = bw > 0.0001 ? max(0.5 * s, halfB + bSoft) : 0.5 * s;
  float front = mix(-pad, 1.0 + pad, progress);
  float m = 1.0 - smoothstep(front - 0.5 * s, front + 0.5 * s, f);
  vec3 col = mix(getFromColor(uv).rgb, getToColor(uv).rgb, m);
  if (bw > 0.0001) {
    float dist = abs(f - front);
    float bCore = 1.0 - smoothstep(halfB, halfB + bSoft, dist);
    float bGlow = 1.0 - smoothstep(0.0, pad, dist);
    vec3 edgeCol = toSRGB(toLinear(border_color) * (1.0 + 0.35 * bCore));
    col = mix(col, clamp(edgeCol, 0.0, 1.0), clamp(bCore + 0.25 * bGlow * bGlow, 0.0, 1.0));
  }
  return vec4(col, 1.0);
}`,
  },
];
