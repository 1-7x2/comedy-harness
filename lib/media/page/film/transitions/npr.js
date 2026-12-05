// Non-photorealistic transitions and effects: pencil sketch with Sobel edges and cross-hatching, halftone dots,
// ordered 8x8 Bayer dither, procedural 5x7 ASCII glyphs, high-contrast silhouette threshold and posterize.
const BAYER8 = `
float bayer8(vec2 p) {
  ivec2 c = ivec2(floor(p)) & 7;
  int m = 0;
  for (int i = 0; i < 3; i++) {
    int x = (c.x >> i) & 1;
    int y = (c.y >> i) & 1;
    m = (m << 2) | (((x ^ y) << 1) | y);
  }
  return (float(m) + 0.5) / 64.0;
}`;

const SKETCH_HELPERS = `
float hatchLayer(vec2 p, float angle, float freq, float cutoff, float lum) {
  vec2 rp = rot2(angle) * p;
  float jitter = (noise2(rp * 0.08) - 0.5) * 1.2;
  float wave = sin(rp.y * freq + jitter);
  float line = smoothstep(0.55, 0.92, wave);
  float tone = smoothstep(cutoff, cutoff - 0.22, lum);
  float tooth = 0.65 + 0.35 * noise2(rp * 0.45);
  return line * tone * tooth;
}
float sketchLuma(float lum, float edge, vec2 uv) {
  vec2 hp = aspectUv(uv, ratio) * 145.0;
  float h1 = hatchLayer(hp, 0.7854, 1.35, 0.72, lum) * 0.55;
  float h2 = hatchLayer(hp, -0.7854, 1.35, 0.48, lum) * 0.5;
  float h3 = hatchLayer(hp, 0.22, 1.6, 0.26, lum) * 0.45;
  float h = clamp(h1 + h2 + h3, 0.0, 1.0) * max(hatch, 0.0);
  return clamp(edge + h * (1.0 - 0.35 * edge), 0.0, 1.0);
}`;

// Pack 10 5x7 bitmap glyphs (darkest to brightest) into two 20-bit integer tables for GLSL
const GLYPH_ART = [
  ['.....', '.....', '.....', '.....', '.....', '.....', '.....'], // ' '
  ['.....', '.....', '.....', '.....', '.....', '..#..', '..#..'], // '.'
  ['.....', '..#..', '..#..', '.....', '..#..', '..#..', '.....'], // ':'
  ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'], // '-'
  ['.....', '.....', '.###.', '.....', '.###.', '.....', '.....'], // '='
  ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'], // '+'
  ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'], // '*'
  ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'], // '#'
  ['##..#', '##.#.', '..#..', '.#...', '#..##', '.#.##', '.....'], // '%'
  ['.###.', '#...#', '#.##.', '#.#.#', '#.##.', '#....', '.###.'], // '@'
];
const GLYPH_LO = [];
const GLYPH_HI = [];
for (const rows of GLYPH_ART) {
  let lo = 0; let hi = 0;
  for (let ry = 0; ry < 7; ry++) {
    const row = rows[6 - ry];
    for (let rx = 0; rx < 5; rx++) {
      if (row[rx] !== '#') continue;
      if (ry < 4) lo |= 1 << (ry * 5 + rx);
      else hi |= 1 << ((ry - 4) * 5 + rx);
    }
  }
  GLYPH_LO.push(lo);
  GLYPH_HI.push(hi);
}

const ASCII_FONT = `
const int GLYPH_LO[10] = int[10](${GLYPH_LO.join(', ')});
const int GLYPH_HI[10] = int[10](${GLYPH_HI.join(', ')});
float glyphBit(int idx, int x, int y) {
  if (x < 0 || x >= 5 || y < 0 || y >= 7) return 0.0;
  int bits = y < 4 ? GLYPH_LO[idx] : GLYPH_HI[idx];
  int sh = (y < 4 ? y : y - 4) * 5 + x;
  return float((bits >> sh) & 1);
}`;

export const transitions = [
  {
    name: 'sketch',
    aliases: { pencil: {}, drawing: {}, 'line-art': {}, sketchbook: {} },
    describe: 'A turns into pencil line art with Sobel edges and cross-hatching, redraws into B\'s line art, then fills back in with colour; options: paper, ink, edges, hatch.',
    duration: 1.1, ease: 'inOutSine',
    options: { paper: '#f5f0e1', ink: '#1e1b18', edges: 1.4, hatch: 0.6 },
    glsl: `${SKETCH_HELPERS}
vec3 sobelSketch(bool isB, vec2 uv, vec2 px, vec3 paperCol) {
  float tl = luma((isB ? getToColor(uv + px * vec2(-1.0,  1.0)) : getFromColor(uv + px * vec2(-1.0,  1.0))).rgb);
  float tm = luma((isB ? getToColor(uv + px * vec2( 0.0,  1.0)) : getFromColor(uv + px * vec2( 0.0,  1.0))).rgb);
  float tr = luma((isB ? getToColor(uv + px * vec2( 1.0,  1.0)) : getFromColor(uv + px * vec2( 1.0,  1.0))).rgb);
  float ml = luma((isB ? getToColor(uv + px * vec2(-1.0,  0.0)) : getFromColor(uv + px * vec2(-1.0,  0.0))).rgb);
  float mm = luma((isB ? getToColor(uv)                          : getFromColor(uv)                         ).rgb);
  float mr = luma((isB ? getToColor(uv + px * vec2( 1.0,  0.0)) : getFromColor(uv + px * vec2( 1.0,  0.0))).rgb);
  float bl = luma((isB ? getToColor(uv + px * vec2(-1.0, -1.0)) : getFromColor(uv + px * vec2(-1.0, -1.0))).rgb);
  float bm = luma((isB ? getToColor(uv + px * vec2( 0.0, -1.0)) : getFromColor(uv + px * vec2( 0.0, -1.0))).rgb);
  float br = luma((isB ? getToColor(uv + px * vec2( 1.0, -1.0)) : getFromColor(uv + px * vec2( 1.0, -1.0))).rgb);
  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -tl - 2.0 * tm - tr + bl + 2.0 * bm + br;
  float e = smoothstep(0.12, 0.55, sqrt(gx * gx + gy * gy) * max(edges, 0.1));
  float mark = sketchLuma(mm, e, uv);
  return mix(paperCol, ink, mark);
}
vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  vec2 px = 1.0 / max(resolution, vec2(1.0));
  float grain = (noise2(uv * resolution * 0.35) - 0.5) * 0.07 + (noise2(uv * 18.0 * vec2(ratio, 1.0)) - 0.5) * 0.06;
  vec3 paperCol = clamp(paper + grain, 0.0, 1.0);
  vec3 colA = getFromColor(uv).rgb;
  vec3 colB = getToColor(uv).rgb;
  float sweep = noise2(uv * 5.0 * vec2(ratio, 1.0)) * 0.65 + noise2(uv * 11.0 * vec2(ratio, 1.0) + 3.7) * 0.35;
  if (progress < 0.34) {
    float t = smoothstep(0.0, 0.34, progress);
    vec3 skA = sobelSketch(false, uv, px, paperCol);
    return vec4(mix(colA, skA, t), 1.0);
  }
  if (progress > 0.66) {
    float t = smoothstep(0.66, 1.0, progress);
    vec3 skB = sobelSketch(true, uv, px, paperCol);
    return vec4(mix(skB, colB, t), 1.0);
  }
  float mid = (progress - 0.34) / 0.32;
  float m = smoothstep(0.0, 1.0, clamp((mid * 1.4 - 0.2) + (sweep - 0.5) * 0.5, 0.0, 1.0));
  vec3 skA = sobelSketch(false, uv, px, paperCol);
  vec3 skB = sobelSketch(true, uv, px, paperCol);
  return vec4(mix(skA, skB, m), 1.0);
}`,
  },
  {
    name: 'halftone',
    aliases: { dots: {}, comic: {}, 'screen-tone': {}, 'dot-screen': {} },
    describe: 'Halftone dots grow across A to cover the cut, then shrink away onto B; options: cells, angle, color, softness.',
    duration: 0.85, ease: 'inOutSine',
    options: { cells: 24, angle: 30, color: '#111111', softness: 0.07 },
    glsl: `vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float env = sin(PI * progress);
  vec3 a = getFromColor(uv).rgb;
  vec3 b = getToColor(uv).rgb;
  // the dots never cover the whole frame (that would be a dip to black): at their biggest about a third of each
  // cell still shows the picture, which turns from A into B behind them
  vec3 base = mix(a, b, smoothstep(0.38, 0.62, progress));
  float lum = luma(base);
  vec2 p = rot2(angle * PI / 180.0) * aspectUv(uv, ratio) * max(cells, 4.0);
  vec2 f = fract(p) - 0.5;
  float d = length(f);
  float s = max(softness, 0.005);
  float r = mix(-s, 0.42, pow(env, 0.8)) + (1.0 - lum) * 0.1 * env;
  float dotMask = smoothstep(r + s, r - s, d);
  return vec4(mix(base, color, dotMask), 1.0);
}`,
  },
  {
    name: 'dither',
    aliases: { bayer: {}, '1bit': {}, 'ordered-dither': {}, 'retro-dither': {} },
    describe: 'Ordered 8x8 Bayer dither transition passing through a crisp 1-bit monochrome look in the middle; options: scale, dark, light.',
    duration: 0.75, ease: 'inOutSine',
    options: { scale: 2.0, dark: '#111111', light: '#f4f1ea' },
    glsl: `${BAYER8}
vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float b = bayer8(uv * resolution / max(scale, 1.0));
  float m = step(b, progress);
  vec3 src = mix(getFromColor(uv).rgb, getToColor(uv).rgb, m);
  float bit = step(b, luma(src));
  vec3 oneBit = mix(dark, light, bit);
  float env = smoothstep(0.0, 0.65, sin(PI * progress));
  return vec4(mix(src, oneBit, env), 1.0);
}`,
  },
  {
    name: 'ascii',
    aliases: { terminal: { color: '#33ff66', tinted: true }, matrix: { color: '#00ff55', tinted: true }, glyphs: {} },
    describe: 'Procedural 5x7 ASCII character transition: the frame dissolves into monospace glyphs that flip from A to B; options: cells, background, color, tinted.',
    duration: 0.95, ease: 'inOutSine',
    options: { cells: 34, background: '#0d1015', color: '#33ff66', tinted: false },
    glsl: `${ASCII_FONT}
vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float rows = max(cells, 6.0);
  float cols = max(6.0, floor(rows * ratio * (8.0 / 6.0) + 0.5));
  vec2 grid = vec2(cols, rows);
  vec2 cid = floor(uv * grid);
  vec2 f = fract(uv * grid);
  vec2 cellUv = (cid + 0.5) / grid;
  float flipT = hash12(cid) * 0.54 + 0.23;
  bool isB = progress >= flipT;
  vec3 c0 = (isB ? getToColor(cellUv) : getFromColor(cellUv)).rgb;
  vec2 d = 0.28 / grid;
  vec3 c1 = (isB ? getToColor(cellUv + vec2(d.x, 0.0)) : getFromColor(cellUv + vec2(d.x, 0.0))).rgb;
  vec3 c2 = (isB ? getToColor(cellUv - vec2(d.x, 0.0)) : getFromColor(cellUv - vec2(d.x, 0.0))).rgb;
  vec3 c3 = (isB ? getToColor(cellUv + vec2(0.0, d.y)) : getFromColor(cellUv + vec2(0.0, d.y))).rgb;
  vec3 c4 = (isB ? getToColor(cellUv - vec2(0.0, d.y)) : getFromColor(cellUv - vec2(0.0, d.y))).rgb;
  vec3 cellCol = (c0 * 2.0 + c1 + c2 + c3 + c4) / 6.0;
  float lum = luma(cellCol);
  int idx = clamp(int(floor(lum * 9.99)), 0, 9);
  int gx = int(floor(f.x * 6.0));
  int gy = int(floor(f.y * 8.0));
  float inkBit = glyphBit(idx, gx, gy);
  vec3 glyphCol = tinted ? color * (0.35 + 0.85 * lum) : clamp(cellCol * 1.18 + 0.04, 0.0, 1.0);
  vec3 asciiCol = mix(background, glyphCol, inkBit);
  float amt = smoothstep(0.0, 0.28, progress) * (1.0 - smoothstep(0.72, 1.0, progress));
  vec3 rawCol = mix(getFromColor(uv).rgb, getToColor(uv).rgb, smoothstep(0.35, 0.65, progress));
  return vec4(mix(rawCol, asciiCol, amt), 1.0);
}`,
  },
  {
    name: 'threshold',
    aliases: { 'silhouette-wipe': {}, 'ink-wipe': {}, 'high-contrast': {}, stencil: {} },
    describe: 'Both pictures collapse into stark high-contrast silhouettes while the luminance threshold sweeps across; options: dark, light, softness.',
    duration: 0.8, ease: 'inOutSine',
    options: { dark: '#101014', light: '#f5f2eb', softness: 0.06 },
    glsl: `vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  vec3 a = getFromColor(uv).rgb;
  vec3 b = getToColor(uv).rgb;
  float s = max(softness, 0.005);
  float silA = smoothstep(progress - s, progress + s, luma(a));
  float silB = smoothstep((1.0 - progress) - s, (1.0 - progress) + s, luma(b));
  float sil = mix(silA, silB, smoothstep(0.3, 0.7, progress));
  vec3 graphic = mix(dark, light, sil);
  float amt = smoothstep(0.0, 0.22, progress) * (1.0 - smoothstep(0.78, 1.0, progress));
  vec3 base = mix(a, b, smoothstep(0.35, 0.65, progress));
  return vec4(mix(base, graphic, amt), 1.0);
}`,
  },
];

export const effects = [
  {
    name: 'posterize',
    aliases: { quantize: {}, toon: { levels: 5, outlines: 0.55 }, cel: { levels: 5, outlines: 0.4 } },
    describe: 'Reduces colour tones into flat posterized bands with optional cel outlines; options: levels, outlines.',
    options: { levels: 5, outlines: 0.0 },
    glsl: `vec4 effect(vec2 uv) {
  if (strength < 1e-4) return getColor(uv);
  vec3 src = getColor(uv).rgb;
  float steps = max(1.0, levels - 1.0);
  vec3 q = floor(src * steps + 0.5) / steps;
  if (outlines > 1e-4) {
    vec2 px = 1.0 / max(resolution, vec2(1.0));
    float l = luma(getColor(uv - vec2(px.x, 0.0)).rgb);
    float r = luma(getColor(uv + vec2(px.x, 0.0)).rgb);
    float u = luma(getColor(uv + vec2(0.0, px.y)).rgb);
    float d = luma(getColor(uv - vec2(0.0, px.y)).rgb);
    float e = smoothstep(0.12, 0.35, length(vec2(r - l, u - d)));
    q = mix(q, vec3(0.06), e * clamp(outlines, 0.0, 1.0));
  }
  return vec4(mix(src, q, clamp(strength, 0.0, 1.0)), 1.0);
}`,
  },
  {
    name: 'halftone',
    aliases: { 'comic-look': {}, print: {}, newsprint: { monochrome: true } },
    describe: 'Lasting comic / CMYK offset-print halftone dot screen (or monochrome newsprint); options: cells, angle, paper, ink, monochrome, amount.',
    options: { cells: 42, angle: 30, paper: '#f5f0e6', ink: '#16161a', monochrome: false, amount: 0.85 },
    glsl: `float dotScreen(vec2 auv, float deg, float scale, float val) {
  vec2 p = rot2(deg * PI / 180.0) * auv * scale;
  float d = length(fract(p) - 0.5);
  float r = sqrt(clamp(val, 0.0, 1.0)) * 0.62;
  return smoothstep(r + 0.08, r - 0.08, d);
}
vec4 effect(vec2 uv) {
  float k = clamp(amount, 0.0, 1.0) * clamp(strength, 0.0, 1.0);
  if (k < 1e-4) return getColor(uv);
  vec3 src = getColor(uv).rgb;
  vec2 auv = aspectUv(uv, ratio);
  float sc = max(cells, 6.0);
  vec3 ht;
  if (monochrome) {
    float dotM = dotScreen(auv, angle, sc, 1.0 - luma(src));
    ht = mix(paper, ink, dotM);
  } else {
    vec3 cmy = 1.0 - clamp(src, 0.0, 1.0);
    float blk = min(cmy.r, min(cmy.g, cmy.b));
    cmy = (cmy - blk) / max(1.0 - blk, 1e-4);
    float cD = dotScreen(auv, angle + 15.0, sc, cmy.r);
    float mD = dotScreen(auv, angle + 75.0, sc, cmy.g);
    float yD = dotScreen(auv, angle,        sc, cmy.b);
    float kD = dotScreen(auv, angle + 45.0, sc, blk);
    ht = paper * (1.0 - vec3(cD, mD, yD) * 0.82) * (1.0 - kD * 0.9);
  }
  return vec4(mix(src, clamp(ht, 0.0, 1.0), k), 1.0);
}`,
  },
  {
    name: 'sketch',
    aliases: { 'pencil-look': {}, 'line-art': {}, charcoal: { hatch: 0.85, edges: 1.8 } },
    describe: 'Lasting pencil line-art look with Sobel contours and luma cross-hatching on textured paper; options: paper, ink, edges, hatch, color_mix.',
    options: { paper: '#f5f0e1', ink: '#1e1b18', edges: 1.4, hatch: 0.6, color_mix: 0.0 },
    glsl: `${SKETCH_HELPERS}
vec4 effect(vec2 uv) {
  if (strength < 1e-4) return getColor(uv);
  vec2 px = 1.0 / max(resolution, vec2(1.0));
  vec3 src = getColor(uv).rgb;
  float tl = luma(getColor(uv + px * vec2(-1.0,  1.0)).rgb);
  float tm = luma(getColor(uv + px * vec2( 0.0,  1.0)).rgb);
  float tr = luma(getColor(uv + px * vec2( 1.0,  1.0)).rgb);
  float ml = luma(getColor(uv + px * vec2(-1.0,  0.0)).rgb);
  float mm = luma(src);
  float mr = luma(getColor(uv + px * vec2( 1.0,  0.0)).rgb);
  float bl = luma(getColor(uv + px * vec2(-1.0, -1.0)).rgb);
  float bm = luma(getColor(uv + px * vec2( 0.0, -1.0)).rgb);
  float br = luma(getColor(uv + px * vec2( 1.0, -1.0)).rgb);
  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -tl - 2.0 * tm - tr + bl + 2.0 * bm + br;
  float e = smoothstep(0.12, 0.55, sqrt(gx * gx + gy * gy) * max(edges, 0.1));
  float mark = sketchLuma(mm, e, uv);
  float grain = (noise2(uv * resolution * 0.35) - 0.5) * 0.07 + (noise2(uv * 18.0 * vec2(ratio, 1.0)) - 0.5) * 0.06;
  vec3 basePaper = mix(clamp(paper + grain, 0.0, 1.0), clamp(mix(paper, src, 0.55) + grain, 0.0, 1.0), clamp(color_mix, 0.0, 1.0));
  vec3 sk = mix(basePaper, ink, mark);
  return vec4(mix(src, sk, clamp(strength, 0.0, 1.0)), 1.0);
}`,
  },
  {
    name: 'dither',
    aliases: { '1bit': {}, bayer: {}, gameboy: { dark: '#0f380f', light: '#9bbc0f', levels: 4, scale: 2 } },
    describe: 'Ordered 8x8 Bayer 1-bit (or multi-level retro) dither look; options: scale, dark, light, levels.',
    options: { scale: 2.0, dark: '#111111', light: '#f4f1ea', levels: 2 },
    glsl: `${BAYER8}
vec4 effect(vec2 uv) {
  if (strength < 1e-4) return getColor(uv);
  vec3 src = getColor(uv).rgb;
  float b = bayer8(uv * resolution / max(scale, 1.0)) - 0.5;
  float steps = max(1.0, levels - 1.0);
  float q = floor(clamp(luma(src) + b / steps, 0.0, 1.0) * steps + 0.5) / steps;
  vec3 outCol = mix(dark, light, q);
  return vec4(mix(src, outCol, clamp(strength, 0.0, 1.0)), 1.0);
}`,
  },
];
