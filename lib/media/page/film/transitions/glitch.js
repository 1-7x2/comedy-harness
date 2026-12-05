// Glitch and digital transitions and effects: horizontal slice stutter, RGB block glitch, VHS tape tracking,
// stateful optical-flow datamosh, digital glitch hit, lasting VHS look and CRT scanlines.
const DATAMOSH_MV = `
uniform sampler2D prevTex; uniform sampler2D currTex; uniform vec2 lowSize; uniform vec2 gridSize;
void main() {
  vec2 blk = floor(vUv * gridSize);
  vec2 origin = blk * 8.0;
  vec2 invLow = 1.0 / lowSize;
  float bestScore = 1e9;
  vec2 bestOff = vec2(0.0);
  for (int dy = -4; dy <= 4; dy++) {
    for (int dx = -4; dx <= 4; dx++) {
      vec2 off = vec2(float(dx), float(dy));
      float sad = 0.0;
      for (int iy = 0; iy < 4; iy++) {
        for (int ix = 0; ix < 4; ix++) {
          vec2 tap = vec2(float(ix) * 2.0 + 1.0, float(iy) * 2.0 + 1.0);
          vec2 uvC = clamp((origin + tap) * invLow, 0.0, 1.0);
          vec2 uvP = clamp((origin + tap + off) * invLow, 0.0, 1.0);
          sad += dot(abs(texture2D(currTex, uvC).rgb - texture2D(prevTex, uvP).rgb), vec3(1.0));
        }
      }
      sad = sad / 48.0 + 0.008 * length(off);
      if (sad < bestScore) { bestScore = sad; bestOff = off; }
    }
  }
  gl_FragColor = vec4(0.5 + bestOff / 8.0, clamp(length(bestOff) / 5.7, 0.0, 1.0), clamp(bestScore * 4.0, 0.0, 1.0));
}`;

const DATAMOSH_ADVECT = `
uniform sampler2D prevMosh; uniform sampler2D currTo; uniform sampler2D prevTo; uniform sampler2D mvTex;
uniform vec2 lowSize; uniform vec2 gridSize; uniform float amount; uniform float residual; uniform float progress;
void main() {
  vec4 mv = texture2D(mvTex, vUv);
  vec2 offPx = (mv.rg - 0.5) * 8.0;
  vec2 offUv = offPx / lowSize;
  // When B barely moves (a still or slow shot) there are no motion vectors to mosh with, so A's pixels are pushed
  // along B's edges instead, with a little drift per macroblock: B's shapes surface in A's colours.
  vec2 px = 1.0 / lowSize;
  vec2 g = vec2(luma(texture2D(currTo, vUv + vec2(px.x * 2.0, 0.0)).rgb) - luma(texture2D(currTo, vUv - vec2(px.x * 2.0, 0.0)).rgb),
                luma(texture2D(currTo, vUv + vec2(0.0, px.y * 2.0)).rgb) - luma(texture2D(currTo, vUv - vec2(0.0, px.y * 2.0)).rgb));
  float still = 1.0 - smoothstep(0.3, 1.5, length(offPx));
  vec2 blk = floor(vUv * gridSize);
  vec2 drift = (hash22(blk + 5.7) - 0.5) * px * 1.5;
  vec2 synth = (g * px * 3.0 + drift) * still * smoothstep(0.05, 0.45, progress);
  vec2 advUv = clamp(vUv + (offUv + synth) * max(amount, 0.0), 0.0, 1.0);
  vec3 adv = texture2D(prevMosh, advUv).rgb;
  vec3 cNow = texture2D(currTo, vUv).rgb;
  vec3 cPrev = texture2D(prevTo, clamp(vUv + offUv, 0.0, 1.0)).rgb;
  vec3 res = cNow - cPrev;
  vec3 col = clamp(adv + res * clamp(residual, 0.0, 1.5), 0.0, 1.0);
  // macroblock refresh: more and more blocks of B arrive as the mosh goes on, sooner where B moves
  float rnd = hash12(blk + floor(progress * 18.0) * 7.3);
  float moving = step(0.06, mv.b + mv.a * 0.5);
  float refresh = step(0.95 - 0.3 * smoothstep(0.3, 0.95, progress), rnd) * mix(0.55, 1.0, moving) * smoothstep(0.15, 0.6, progress);
  col = mix(col, cNow, refresh * 0.6);
  gl_FragColor = vec4(col, 1.0);
}`;

const DATAMOSH_OUT = `
uniform sampler2D moshTex; uniform sampler2D toTex; uniform float progress;
void main() {
  float endMix = smoothstep(0.72, 1.0, progress);
  vec3 c = mix(texture2D(moshTex, vUv).rgb, texture2D(toTex, vUv).rgb, endMix);
  gl_FragColor = vec4(c, 1.0);
}`;

export const transitions = [
  {
    name: 'stutter',
    aliases: { 'glitch-cut': {}, 'slice-glitch': {}, 'digital-stutter': {}, 'scan-tear': {} },
    describe: 'Horizontal line slices displaced and repeated with abrupt block jumps between A and B; options: slices, amount, blocks, seed.',
    duration: 0.55, ease: 'linear',
    options: { slices: 18, amount: 0.14, blocks: 8, seed: 1 },
    glsl: `vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float env = sin(PI * progress);
  float clk = floor(progress * 16.0) + seed * 37.0;
  float row1 = floor(uv.y * max(slices, 2.0));
  float row2 = floor(uv.y * max(slices, 2.0) * 2.7);
  float r1 = hash12(vec2(row1, clk));
  float r2 = hash12(vec2(row2, clk + 13.7));
  float activeRow = step(1.0 - 0.68 * env, r1);
  float dx = (r2 - 0.5) * 2.0 * max(amount, 0.0) * env * (0.3 + 0.7 * activeRow);
  // Some slices freeze/repeat a nearby horizontal scanline
  float repeatMask = step(1.0 - 0.35 * env, hash12(vec2(row1, clk + 51.3)));
  float sy = mix(uv.y, (row1 + 0.5) / max(slices, 2.0), repeatMask);
  vec2 suv = vec2(fract(uv.x + dx), clamp(sy, 0.0, 1.0));
  vec2 blk = floor(vec2(uv.x * max(blocks, 2.0) * ratio, uv.y * max(blocks, 2.0)));
  float bHash = hash12(blk + vec2(clk * 0.73, row1 * 0.19));
  float pickB = step(bHash * 0.86 + 0.07, progress);
  vec2 chromaOff = vec2(dx * 0.32 * env, 0.0);
  vec3 c;
  if (pickB > 0.5) {
    c = vec3(getToColor(suv + chromaOff).r, getToColor(suv).g, getToColor(suv - chromaOff).b);
  } else {
    c = vec3(getFromColor(suv + chromaOff).r, getFromColor(suv).g, getFromColor(suv - chromaOff).b);
  }
  return vec4(c, 1.0);
}`,
  },
  {
    name: 'rgb',
    aliases: { 'rgb-split': {}, 'rgb-glitch': {}, 'channel-glitch': {}, 'chromatic-glitch': {} },
    describe: 'RGB channel split glitch with stepped block offsets tearing A into B; options: amount, blocks, seed.',
    duration: 0.55, ease: 'inOutQuad',
    options: { amount: 0.08, blocks: 12, seed: 3 },
    glsl: `vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float env = sin(PI * progress);
  float clk = floor(progress * 18.0) + seed * 19.0;
  vec2 blk = floor(uv * vec2(max(blocks, 2.0) * ratio, max(blocks, 2.0)));
  vec2 band = vec2(0.0, floor(uv.y * max(blocks, 2.0) * 2.5));
  vec2 jitter = (hash22(blk + clk) - 0.5) * 2.0;
  float bShift = (hash12(band + clk * 1.3) - 0.5) * 2.0;
  float mag = max(amount, 0.0) * env;
  vec2 offR = vec2(mag * (0.75 + 0.65 * jitter.x + 0.45 * bShift), mag * 0.16 * jitter.y);
  vec2 offG = vec2(mag * (0.25 * bShift), -mag * 0.08 * jitter.y);
  vec2 offB = vec2(-mag * (0.75 - 0.65 * jitter.x + 0.45 * bShift), -mag * 0.16 * jitter.y);
  float h = hash12(blk + clk * 0.51);
  float mR = smoothstep(0.18, 0.68, progress + (h - 0.5) * 0.35 * env);
  float mG = smoothstep(0.28, 0.78, progress + (h - 0.5) * 0.35 * env);
  float mB = smoothstep(0.36, 0.86, progress + (h - 0.5) * 0.35 * env);
  vec2 uvR = clamp(uv + offR, 0.0, 1.0);
  vec2 uvG = clamp(uv + offG, 0.0, 1.0);
  vec2 uvB = clamp(uv + offB, 0.0, 1.0);
  float r = mix(getFromColor(uvR).r, getToColor(uvR).r, mR);
  float g = mix(getFromColor(uvG).g, getToColor(uvG).g, mG);
  float b = mix(getFromColor(uvB).b, getToColor(uvB).b, mB);
  return vec4(r, g, b, 1.0);
}`,
  },
  {
    name: 'tape',
    aliases: { 'vhs-transition': {}, tracking: {}, vcr: {}, 'analog-glitch': {} },
    describe: 'VHS tape tracking loss: sweeping tracking noise bars, static snow, chroma bleed and sync wobble revealing B; options: amount, snow, bars.',
    duration: 0.85, ease: 'linear',
    options: { amount: 1.0, snow: 0.6, bars: 2 },
    glsl: `vec3 sampleVhs(bool isB, vec2 uv, float bleed) {
  vec3 c = (isB ? getToColor(uv) : getFromColor(uv)).rgb;
  if (bleed < 1e-4) return c;
  float y = luma(c);
  vec3 chr = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    vec2 suv = clamp(uv + vec2(float(i) * bleed * 0.009 + bleed * 0.008, 0.0), 0.0, 1.0);
    vec3 s = (isB ? getToColor(suv) : getFromColor(suv)).rgb;
    chr += s - vec3(luma(s));
  }
  return clamp(vec3(y) + chr * 0.2, 0.0, 1.0);
}
vec4 transition(vec2 uv) {
  if (progress <= 1e-4) return getFromColor(uv);
  if (progress >= 1.0 - 1e-4) return getToColor(uv);
  float env = sin(PI * progress);
  float k = max(amount, 0.0) * env;
  float tFrame = floor(progress * 30.0);
  float lineN = hash12(vec2(floor(uv.y * resolution.y * 0.5), tFrame));
  // Main tracking bar sweeps downward revealing B, with extra tracking interference bars
  float wipeY = 1.0 - progress;
  float dMain = abs(uv.y - wipeY);
  float barMain = smoothstep(0.14 * env + 0.02, 0.0, dMain);
  float extraBar = 0.0;
  float nBars = max(bars, 1.0);
  for (int i = 0; i < 4; i++) {
    if (float(i) >= nBars) break;
    float by = fract(1.0 - progress * (1.2 + 0.35 * float(i)) + 0.37 * float(i));
    extraBar = max(extraBar, smoothstep(0.065 * env + 0.01, 0.0, abs(uv.y - by)));
  }
  float bar = max(barMain, extraBar * 0.8);
  float wobbleX = (sin(uv.y * 36.0 + progress * 24.0) * 0.008 + (lineN - 0.5) * 0.032 * (0.25 + 1.8 * bar)) * k;
  vec2 suv = vec2(fract(uv.x + wobbleX), uv.y);
  bool isB = uv.y > wipeY + (lineN - 0.5) * 0.06 * env;
  vec3 col = sampleVhs(isB, suv, k);
  // Static snow and horizontal white tracking streaks concentrated in the bars
  float pxSnow = hash12(floor(uv * resolution * vec2(0.7, 1.0)) + tFrame * 13.7);
  float streak = step(0.84, hash12(vec2(floor(uv.x * 28.0 + tFrame), floor(uv.y * resolution.y * 0.5)))) * bar;
  float staticAmt = clamp((bar * 0.78 + 0.16 * env) * max(snow, 0.0) * env, 0.0, 0.92);
  vec3 staticCol = vec3(pxSnow * 0.85 + 0.15);
  col = mix(col, staticCol, staticAmt);
  col = clamp(col + streak * 0.55 * env, 0.0, 1.0);
  float scan = 1.0 - 0.14 * env * (0.5 + 0.5 * cos(uv.y * resolution.y * PI));
  return vec4(col * scan, 1.0);
}`,
  },
  {
    name: 'datamosh',
    aliases: { mosh: {}, 'p-frame': {}, 'data-mosh': {} },
    describe: 'Stateful datamosh: estimates block motion of the incoming picture B and advects A\'s pixels along B\'s movement before resolving into B; options: amount, residual.',
    duration: 1.0, ease: 'linear',
    options: { amount: 1.5, residual: 0.75 },
    create(T) {
      const gridW = 24;
      const gridH = Math.max(8, Math.round(gridW / T.ratio));
      const lowW = gridW * 8;
      const lowH = gridH * 8;
      const lowPrev = T.target('lowPrev', { width: lowW, height: lowH, float: false });
      const lowCurr = T.target('lowCurr', { width: lowW, height: lowH, float: false });
      const prevFallback = T.target('prevFallback', { width: lowW, height: lowH, float: false });
      const mv = T.target('mv', { width: gridW, height: gridH, nearest: true, float: true });
      const mosh = T.pingpong('mosh', { float: false });
      return {
        render(t) {
          if (t.first || t.progress <= 1e-4) {
            t.copy(t.from, mosh.read);
            t.copy(t.to, prevFallback);
            t.copy(t.from, t.out);
            return;
          }
          if (t.progress >= 1.0 - 1e-4) {
            t.copy(t.to, t.out);
            return;
          }
          const u = t.uniforms();
          let prevTex = prevFallback.texture;
          try { prevTex = t.sceneAt('to', -t.dt) || prevTex; } catch { /* use previous frame fallback */ }
          t.copy(prevTex, lowPrev);
          t.copy(t.to, lowCurr);
          t.pass(DATAMOSH_MV, { prevTex: lowPrev.texture, currTex: lowCurr.texture, lowSize: [lowW, lowH], gridSize: [gridW, gridH] }, mv);
          t.pass(DATAMOSH_ADVECT, {
            prevMosh: mosh.read.texture, currTo: t.to, prevTo: prevTex, mvTex: mv.texture,
            lowSize: [lowW, lowH], gridSize: [gridW, gridH],
            amount: u.amount ?? 1.5, residual: u.residual ?? 0.75, progress: t.progress,
          }, mosh.write);
          mosh.swap();
          t.pass(DATAMOSH_OUT, { moshTex: mosh.read.texture, toTex: t.to, progress: t.progress }, t.out);
          t.copy(t.to, prevFallback);
        },
        dispose() {},
      };
    },
  },
];

export const effects = [
  {
    name: 'glitch',
    aliases: { 'digital-glitch': {}, 'glitch-hit': {}, corrupt: {} },
    describe: 'A short digital glitch hit with horizontal slices, RGB split and block corruption, scaled by strength; options: amount, slices, blocks, seed.',
    duration: 0.35,
    options: { amount: 0.65, slices: 20, blocks: 10, seed: 1 },
    glsl: `vec4 effect(vec2 uv) {
  float k = max(amount, 0.0) * strength;
  if (k < 1e-4) return getColor(uv);
  float clk = floor(time * 22.0) + seed * 17.0;
  float row = floor(uv.y * max(slices, 2.0));
  float rRow = hash12(vec2(row, clk));
  float hitRow = step(1.0 - 0.55 * clamp(k, 0.0, 1.0), rRow);
  float dx = (hash12(vec2(row, clk + 9.1)) - 0.5) * 0.16 * k * hitRow;
  vec2 blk = floor(uv * vec2(max(blocks, 2.0) * ratio, max(blocks, 2.0)));
  float bHit = step(1.0 - 0.28 * clamp(k, 0.0, 1.0), hash12(blk + clk * 0.7));
  vec2 bOff = (hash22(blk + clk * 1.3) - 0.5) * 0.14 * k * bHit;
  vec2 baseUv = vec2(fract(uv.x + dx + bOff.x), clamp(uv.y + bOff.y, 0.0, 1.0));
  float split = (0.012 + 0.032 * hitRow + 0.025 * bHit) * k;
  float r = getColor(vec2(fract(baseUv.x + split), baseUv.y)).r;
  float g = getColor(baseUv).g;
  float b = getColor(vec2(fract(baseUv.x - split), baseUv.y)).b;
  vec3 c = vec3(r, g, b);
  float tintPop = step(0.86, hash12(blk + clk * 2.1)) * bHit;
  c = mix(c, vec3(c.b, c.r, c.g), tintPop * 0.55);
  return vec4(c, 1.0);
}`,
  },
  {
    name: 'vhs',
    aliases: { 'retro-vhs': {}, 'tape-look': {}, analog: {} },
    describe: 'Lasting analog VHS tape look with scanlines, horizontal chroma bleed, tape snow and slight sync wobble; options: amount, bleed, snow, scanlines, wobble.',
    options: { amount: 0.75, bleed: 0.65, snow: 0.18, scanlines: 0.25, wobble: 0.35 },
    glsl: `vec4 effect(vec2 uv) {
  float k = max(amount, 0.0) * strength;
  if (k < 1e-4) return getColor(uv);
  float tFrame = floor(time * 24.0);
  float lineN = hash12(vec2(floor(uv.y * resolution.y * 0.5), tFrame));
  // Subtle horizontal sync wobble plus bottom head-switching bend
  float headSwitch = smoothstep(0.045, 0.0, uv.y) * 0.028;
  float wx = (sin(uv.y * 22.0 + time * 7.0) * 0.0025 + (lineN - 0.5) * 0.004 + headSwitch) * max(wobble, 0.0) * k;
  vec2 suv = clamp(vec2(uv.x + wx, uv.y), 0.0, 1.0);
  vec3 src = getColor(suv).rgb;
  float y = luma(src);
  float bAmt = max(bleed, 0.0) * k;
  vec3 chr = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    vec2 cuv = clamp(suv + vec2(float(i) * bAmt * 0.0065 + bAmt * 0.005, 0.0), 0.0, 1.0);
    vec3 s = getColor(cuv).rgb;
    chr += s - vec3(luma(s));
  }
  vec3 col = clamp(vec3(y) + chr * 0.2, 0.0, 1.0);
  // Subtle tape snow and occasional thin tracking speck
  float n = hash12(floor(uv * resolution * vec2(0.75, 1.0)) + tFrame * 31.3) - 0.5;
  float speck = step(0.992, hash12(vec2(floor(uv.x * 16.0 + tFrame), floor(uv.y * resolution.y * 0.5)))) * 0.4;
  col = clamp(col + (n * max(snow, 0.0) + speck * max(snow, 0.0)) * k, 0.0, 1.0);
  // Scanlines + lifted analog blacks
  float scan = 1.0 - clamp(scanlines, 0.0, 1.0) * 0.45 * k * (0.5 + 0.5 * cos(uv.y * resolution.y * PI));
  col = col * scan + vec3(0.02, 0.012, 0.022) * k * (1.0 - y);
  return vec4(mix(getColor(uv).rgb, clamp(col, 0.0, 1.0), clamp(strength, 0.0, 1.0)), 1.0);
}`,
  },
  {
    name: 'scanlines',
    aliases: { crt: { curvature: 0.14, amount: 0.55 }, tv: { curvature: 0.1, amount: 0.45 }, monitor: {} },
    describe: 'CRT television scanlines with gentle screen curvature and subtle corner vignette; options: amount, density, curvature, vignette.',
    options: { amount: 0.45, density: 1.0, curvature: 0.1, vignette: 0.25 },
    glsl: `vec4 effect(vec2 uv) {
  if (strength < 1e-4) return getColor(uv);
  vec2 p = uv * 2.0 - 1.0;
  float bend = max(curvature, 0.0) * strength;
  vec2 warped = p * (1.0 + bend * dot(p, p));
  vec2 cuv = warped * 0.5 + 0.5;
  if (!inside(cuv)) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 c = getColor(cuv).rgb;
  float k = max(amount, 0.0) * strength;
  float scan = 1.0 - clamp(k * 0.55, 0.0, 0.85) * (0.5 + 0.5 * cos(cuv.y * resolution.y * PI * max(density, 0.2)));
  float grille = 1.0 - clamp(k * 0.12, 0.0, 0.25) * (0.5 + 0.5 * sin(cuv.x * resolution.x * PI));
  vec2 edge = smoothstep(0.0, 0.025 * (0.3 + bend * 4.0), cuv) * smoothstep(0.0, 0.025 * (0.3 + bend * 4.0), 1.0 - cuv);
  float vig = 1.0 - clamp(vignette, 0.0, 1.0) * strength * smoothstep(0.45, 1.35, length(p));
  vec3 outCol = c * (1.0 + 0.14 * clamp(k, 0.0, 1.0)) * scan * grille * vig * edge.x * edge.y;
  return vec4(clamp(outCol, 0.0, 1.0), 1.0);
}`,
  },
];
