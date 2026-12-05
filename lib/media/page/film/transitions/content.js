// Class 8, content-aware transitions: optical-flow morph, anchor-point match cut, time-remapped speed ramp, and
// subject-silhouette reveal.

const DOWNSAMPLE = /* glsl */ `
void main() {
  vec2 px = 1.0 / size;
  vec3 c = texture2D(src, vUv).rgb * 0.4;
  c += texture2D(src, clamp(vUv + vec2( px.x,  px.y), 0.0, 1.0)).rgb * 0.15;
  c += texture2D(src, clamp(vUv + vec2(-px.x,  px.y), 0.0, 1.0)).rgb * 0.15;
  c += texture2D(src, clamp(vUv + vec2( px.x, -px.y), 0.0, 1.0)).rgb * 0.15;
  c += texture2D(src, clamp(vUv + vec2(-px.x, -px.y), 0.0, 1.0)).rgb * 0.15;
  gl_FragColor = vec4(c, 1.0);
}`;

// Coarse bidirectional block matching: xy = flow A->B, zw = flow B->A (in UV units)
const BLOCK_MATCH = /* glsl */ `
float patchCost(sampler2D sa, sampler2D sb, vec2 uvA, vec2 uvB, vec2 stepPx) {
  float err = 0.0;
  vec3 da0 = texture2D(sa, clamp(uvA, 0.0, 1.0)).rgb;
  vec3 db0 = texture2D(sb, clamp(uvB, 0.0, 1.0)).rgb;
  err += dot(abs(da0 - db0), vec3(0.35, 0.40, 0.25)) * 1.4;
  vec2 offs[4];
  offs[0] = vec2(stepPx.x, 0.0);
  offs[1] = vec2(-stepPx.x, 0.0);
  offs[2] = vec2(0.0, stepPx.y);
  offs[3] = vec2(0.0, -stepPx.y);
  for (int i = 0; i < 4; i++) {
    vec3 a = texture2D(sa, clamp(uvA + offs[i], 0.0, 1.0)).rgb;
    vec3 b = texture2D(sb, clamp(uvB + offs[i], 0.0, 1.0)).rgb;
    err += dot(abs(a - b), vec3(0.35, 0.40, 0.25));
    // Structure difference (local contrast) helps lock shapes with different palettes
    err += 0.45 * abs((luma(a) - luma(da0)) - (luma(b) - luma(db0)));
  }
  return err / 5.4;
}
vec2 findFlow(sampler2D sa, sampler2D sb, vec2 uv, vec2 maxR, vec2 stepPx) {
  vec2 best = vec2(0.0);
  float bestCost = patchCost(sa, sb, uv, uv, stepPx);
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      if (i == 0 && j == 0) continue;
      vec2 d = (vec2(float(i), float(j)) / 2.0) * maxR;
      vec2 q = uv + d;
      if (q.x < -0.05 || q.x > 1.05 || q.y < -0.05 || q.y > 1.05) continue;
      float reg = 0.035 * length(vec2(float(i), float(j))) / 2.8284;
      float c = patchCost(sa, sb, uv, q, stepPx) + reg;
      if (c < bestCost) { bestCost = c; best = d; }
    }
  }
  return best;
}
void main() {
  vec2 maxR = vec2(radius / max(ratio, 0.25), radius);
  vec2 stepPx = 1.5 / size;
  vec2 ab = findFlow(imgA, imgB, vUv, maxR, stepPx);
  vec2 ba = findFlow(imgB, imgA, vUv, maxR, stepPx);
  gl_FragColor = vec4(ab, ba);
}`;

// Lucas-Kanade gradient refinement pass on higher-res pyramid level
const LK_REFINE = /* glsl */ `
vec2 refineOne(sampler2D sa, sampler2D sb, vec2 uv, vec2 u0, vec2 px, vec2 maxR) {
  vec2 u = u0;
  for (int it = 0; it < 2; it++) {
    float ia = luma(texture2D(sa, clamp(uv, 0.0, 1.0)).rgb);
    vec2 q = clamp(uv + u, 0.0, 1.0);
    float ib = luma(texture2D(sb, q).rgb);
    float ix = (luma(texture2D(sb, clamp(q + vec2(px.x, 0.0), 0.0, 1.0)).rgb) - luma(texture2D(sb, clamp(q - vec2(px.x, 0.0), 0.0, 1.0)).rgb)) * 0.5;
    float iy = (luma(texture2D(sb, clamp(q + vec2(0.0, px.y), 0.0, 1.0)).rgb) - luma(texture2D(sb, clamp(q - vec2(0.0, px.y), 0.0, 1.0)).rgb)) * 0.5;
    float denom = ix * ix + iy * iy + 0.035;
    float diff = ia - ib;
    vec2 stepU = vec2(ix, iy) * (diff / denom) * px * 1.25;
    u = clamp(u + clamp(stepU, -px * 2.5, px * 2.5), -maxR, maxR);
  }
  return u;
}
void main() {
  vec4 f = texture2D(flow, vUv);
  vec2 px = 1.0 / size;
  vec2 maxR = vec2(radius / max(ratio, 0.25), radius);
  vec2 ab = refineOne(imgA, imgB, vUv, f.xy, px, maxR);
  vec2 ba = refineOne(imgB, imgA, vUv, f.zw, px, maxR);
  gl_FragColor = vec4(ab, ba);
}`;

// Separable Gaussian blur for smooth, fold-free warp fields
const FLOW_BLUR = /* glsl */ `
void main() {
  vec2 stepUv = dir / size;
  vec4 sum = texture2D(src, vUv) * 0.227027;
  sum += (texture2D(src, clamp(vUv + stepUv * 1.0, 0.0, 1.0)) + texture2D(src, clamp(vUv - stepUv * 1.0, 0.0, 1.0))) * 0.1945946;
  sum += (texture2D(src, clamp(vUv + stepUv * 2.0, 0.0, 1.0)) + texture2D(src, clamp(vUv - stepUv * 2.0, 0.0, 1.0))) * 0.1216216;
  sum += (texture2D(src, clamp(vUv + stepUv * 3.0, 0.0, 1.0)) + texture2D(src, clamp(vUv - stepUv * 3.0, 0.0, 1.0))) * 0.054054;
  sum += (texture2D(src, clamp(vUv + stepUv * 4.0, 0.0, 1.0)) + texture2D(src, clamp(vUv - stepUv * 4.0, 0.0, 1.0))) * 0.016216;
  gl_FragColor = sum;
}`;

const MORPH_COMPOSITE = /* glsl */ `
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }
  // 1-step advected midpoint lookup keeps moving shapes locked together through the middle
  vec4 f0 = texture2D(flow, vUv);
  vec2 u0 = f0.xy * amount;
  vec2 v0 = f0.zw * amount;
  vec2 u1 = texture2D(flow, clamp(vUv - p * u0 * 0.5, 0.0, 1.0)).xy * amount;
  vec2 v1 = texture2D(flow, clamp(vUv - (1.0 - p) * v0 * 0.5, 0.0, 1.0)).zw * amount;
  vec2 u = mix(u0, u1, 0.6);
  vec2 v = mix(v0, v1, 0.6);
  // Symmetric forward/backward displacement so endpoints match exact A and B
  vec2 uvA = clamp(vUv - u * p, 0.0, 1.0);
  vec2 uvB = clamp(vUv - v * (1.0 - p), 0.0, 1.0);
  vec3 cA = texture2D(from, uvA).rgb;
  vec3 cB = texture2D(to, uvB).rgb;
  float blend = smoothstep(0.0, 1.0, p);
  gl_FragColor = vec4(mix(cA, cB, blend), 1.0);
}`;

const SPEED_RAMP_PASS = /* glsl */ `
vec2 foldUv(vec2 st) {
  vec2 m = mod(st, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}
vec3 smear(sampler2D s0, sampler2D s1, sampler2D s2, vec2 uv, vec2 dir, float amt, float z) {
  vec2 cUv = 0.5 + (uv - 0.5) / (1.0 + z);
  vec3 acc = vec3(0.0);
  float wSum = 0.0;
  for (int i = -4; i <= 4; i++) {
    float f = float(i) / 4.0;
    float w = 1.0 - 0.65 * abs(f);
    vec2 rad = (cUv - 0.5) * (f * z * 0.25);
    vec2 q = foldUv(cUv + dir * (f * amt) + rad);
    // Combine temporal sub-samples along the smear trajectory
    vec3 tap = f < -0.25 ? texture2D(s2, q).rgb : (f < 0.25 ? texture2D(s0, q).rgb : texture2D(s1, q).rgb);
    acc += tap * w;
    wSum += w;
  }
  return acc / max(wSum, 1e-4);
}
void main() {
  float v = clamp(vel, 0.0, 1.0);
  vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
  vec2 dirUv = vec2(d.x / max(ratio, 0.25), d.y);
  float smearAmt = blur * 0.065 * v;
  float z = zoom * v;
  if (mixB <= 0.0001) {
    vec3 c = smear(a0, a1, a2, vUv, dirUv, smearAmt, z);
    // Subtle RGB streak at peak velocity
    float ca = smearAmt * 0.22;
    if (ca > 0.001) {
      c.r = mix(c.r, texture2D(a0, foldUv(0.5 + (vUv - 0.5) / (1.0 + z) + dirUv * ca)).r, 0.35 * v);
      c.b = mix(c.b, texture2D(a0, foldUv(0.5 + (vUv - 0.5) / (1.0 + z) - dirUv * ca)).b, 0.35 * v);
    }
    gl_FragColor = vec4(c, 1.0);
  } else if (mixB >= 0.9999) {
    vec3 c = smear(b0, b1, b2, vUv, dirUv, smearAmt, z);
    float ca = smearAmt * 0.22;
    if (ca > 0.001) {
      c.r = mix(c.r, texture2D(b0, foldUv(0.5 + (vUv - 0.5) / (1.0 + z) + dirUv * ca)).r, 0.35 * v);
      c.b = mix(c.b, texture2D(b0, foldUv(0.5 + (vUv - 0.5) / (1.0 + z) - dirUv * ca)).b, 0.35 * v);
    }
    gl_FragColor = vec4(c, 1.0);
  } else {
    vec3 ca = smear(a0, a1, a2, vUv, dirUv, smearAmt, z);
    vec3 cb = smear(b0, b1, b2, vUv, dirUv, smearAmt, z);
    gl_FragColor = vec4(mix(ca, cb, mixB), 1.0);
  }
}`;

const REVEAL_MASK_BLUR = /* glsl */ `
void main() {
  vec2 px = dir / size;
  float s = texture2D(src, vUv).r * 0.227027;
  s += (texture2D(src, clamp(vUv + px * 1.0, 0.0, 1.0)).r + texture2D(src, clamp(vUv - px * 1.0, 0.0, 1.0)).r) * 0.1945946;
  s += (texture2D(src, clamp(vUv + px * 2.0, 0.0, 1.0)).r + texture2D(src, clamp(vUv - px * 2.0, 0.0, 1.0)).r) * 0.1216216;
  s += (texture2D(src, clamp(vUv + px * 3.0, 0.0, 1.0)).r + texture2D(src, clamp(vUv - px * 3.0, 0.0, 1.0)).r) * 0.054054;
  s += (texture2D(src, clamp(vUv + px * 4.0, 0.0, 1.0)).r + texture2D(src, clamp(vUv - px * 4.0, 0.0, 1.0)).r) * 0.016216;
  gl_FragColor = vec4(s, s, s, 1.0);
}`;

const REVEAL_COMPOSITE = /* glsl */ `
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }
  vec3 cA = texture2D(from, vUv).rgb;
  vec3 cB = texture2D(to, vUv).rgb;
  float soft = clamp(softness, 0.005, 0.35);
  float m = 0.0;
  if (hasMask > 0.5) {
    // Phase 1 (0..0.30): subject silhouette grows from 0 to 1x; Phase 2 (0.30..1): expands outward to fill frame
    float scale;
    if (p < 0.30) {
      float u = p / 0.30;
      scale = mix(0.03, 1.0, 1.0 - (1.0 - u) * (1.0 - u));
    } else {
      float u = clamp((p - 0.30) / 0.68, 0.0, 1.0);
      scale = pow(max(maxScale, 8.0), pow(u, 1.65));
    }
    vec2 sampleUv = center + (vUv - center) / max(scale, 0.01);
    float rawM = inside(sampleUv) ? texture2D(maskSoft, sampleUv).r : 0.0;
    // Gently pull open any thin silhouette radially near the end so all corners fill smoothly
    vec2 dp = (vUv - center) * vec2(ratio, 1.0);
    float maxDist = length(vec2(max(center.x, 1.0 - center.x) * ratio, max(center.y, 1.0 - center.y)));
    float radU = smoothstep(0.45, 0.98, p);
    float radFill = 1.0 - smoothstep(maxDist * radU - soft, maxDist * radU + soft, length(dp));
    float silM = smoothstep(0.5 - soft, 0.5 + soft, rawM);
    // Fade in smoothly from zero right at p = 0
    silM *= smoothstep(0.0, 0.06, p);
    m = max(silM, radFill * smoothstep(0.65, 0.96, p));
    m = mix(m, 1.0, smoothstep(0.94, 0.998, p));
  } else {
    // Graceful fallback when scene B has no foreground mask
    vec2 dp = (vUv - vec2(0.5)) * vec2(ratio, 1.0);
    float maxDist = length(vec2(0.5 * ratio, 0.5));
    float r = p * (maxDist + soft);
    m = 1.0 - smoothstep(r - soft, r + soft, length(dp));
  }
  float edge = 4.0 * m * (1.0 - m);
  float env = smoothstep(0.0, 0.08, p) * smoothstep(1.0, 0.92, p);
  vec3 outCol = mix(cA, cB, clamp(m, 0.0, 1.0));
  outCol = mix(outCol, color, clamp(edge * glow * env, 0.0, 0.85));
  gl_FragColor = vec4(outCol, 1.0);
}`;

// Locate an interior anchor pixel of a subject mask via low-res readback
function findMaskCenter(T, maskTex, probeTarget) {
  T.copy(maskTex, probeTarget);
  const w = probeTarget.width;
  const h = probeTarget.height;
  const px = T.read(probeTarget);
  let sx = 0; let sy = 0; let sw = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const m = px[(y * w + x) * 4];
      if (m > 0.35) { sx += (x + 0.5) / w * m; sy += (y + 0.5) / h * m; sw += m; }
    }
  }
  if (sw < 1.5) return { cx: 0.5, cy: 0.5, hasMask: 0, maxScale: 16 };
  let cx = sx / sw;
  let cy = sy / sw;
  // Ensure the anchor itself lies strictly inside the mask (handles hollow or split silhouettes)
  const ix = Math.min(w - 1, Math.max(0, Math.floor(cx * w)));
  const iy = Math.min(h - 1, Math.max(0, Math.floor(cy * h)));
  if (px[(iy * w + ix) * 4] < 0.5) {
    let bestD = 1e9;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4] < 0.5) continue;
        const ux = (x + 0.5) / w; const uy = (y + 0.5) / h;
        const d = (ux - cx) * (ux - cx) + (uy - cy) * (uy - cy);
        if (d < bestD) { bestD = d; cx = ux; cy = uy; }
      }
    }
  }
  // Estimate inscribed radius around (cx, cy) so scaling is guaranteed to cover corners
  let minEdge = 0.5;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4] > 0.45) continue;
      const dx = ((x + 0.5) / w - cx) * T.ratio;
      const dy = (y + 0.5) / h - cy;
      const d = Math.hypot(dx, dy);
      if (d < minEdge) minEdge = d;
    }
  }
  const cornerDist = Math.hypot(Math.max(cx, 1 - cx) * T.ratio, Math.max(cy, 1 - cy));
  const maxScale = Math.min(48, Math.max(10, (cornerDist * 1.35) / Math.max(minEdge, 0.04)));
  return { cx, cy, hasMask: 1, maxScale };
}

export const transitions = [
  {
    name: 'morph',
    aliases: { 'morph-cut': {}, 'flow-morph': {}, 'optical-morph': {} },
    describe: 'Morph cut: estimates coarse optical flow from A to B, warps A forward and B backward along the flow and cross-dissolves so shapes slide into each other (options: amount, radius, smoothness).',
    duration: 0.75,
    ease: 'inOutSine',
    options: { amount: 1.0, radius: 0.16, smoothness: 0.65 },
    create(T) {
      const w2 = Math.max(24, Math.round(T.width / 10));
      const h2 = Math.max(14, Math.round(T.height / 10));
      const w1 = Math.max(48, Math.round(T.width / 5));
      const h1 = Math.max(27, Math.round(T.height / 5));
      const a2 = T.target('morph_a2', { width: w2, height: h2, float: false });
      const b2 = T.target('morph_b2', { width: w2, height: h2, float: false });
      const a1 = T.target('morph_a1', { width: w1, height: h1, float: false });
      const b1 = T.target('morph_b1', { width: w1, height: h1, float: false });
      const flowCoarse = T.target('morph_fc', { width: w2, height: h2, float: true });
      const flowFine = T.pingpong('morph_ff', { width: w1, height: h1, float: true });
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }
          const amount = Number(t.options.amount ?? 1.0);
          const radius = Math.max(0.03, Math.min(0.35, Number(t.options.radius ?? 0.16)));
          const smooth = Math.max(0, Math.min(1, Number(t.options.smoothness ?? 0.65)));

          // Build 2-level pyramid
          t.pass(DOWNSAMPLE, { src: t.from, size: [t.width, t.height] }, a1);
          t.pass(DOWNSAMPLE, { src: t.to, size: [t.width, t.height] }, b1);
          t.pass(DOWNSAMPLE, { src: a1.texture, size: [w1, h1] }, a2);
          t.pass(DOWNSAMPLE, { src: b1.texture, size: [w1, h1] }, b2);

          // Coarse block matching A<->B
          t.pass(BLOCK_MATCH, { imgA: a2.texture, imgB: b2.texture, size: [w2, h2], ratio: t.ratio, radius }, flowCoarse);

          // Fine Lucas-Kanade refinement at mid level
          t.pass(LK_REFINE, { imgA: a1.texture, imgB: b1.texture, flow: flowCoarse.texture, size: [w1, h1], ratio: t.ratio, radius }, flowFine.write);
          flowFine.swap();

          // Smooth the flow field so warps glide cleanly without tearing
          const passes = smooth > 0.6 ? 2 : smooth > 0.15 ? 1 : 0;
          const blurScale = 0.8 + smooth * 1.4;
          for (let i = 0; i < passes; i++) {
            t.pass(FLOW_BLUR, { src: flowFine.read.texture, size: [w1, h1], dir: [blurScale, 0] }, flowFine.write);
            flowFine.swap();
            t.pass(FLOW_BLUR, { src: flowFine.read.texture, size: [w1, h1], dir: [0, blurScale] }, flowFine.write);
            flowFine.swap();
          }

          t.pass(MORPH_COMPOSITE, { from: t.from, to: t.to, flow: flowFine.read.texture, progress: p, amount }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'match',
    aliases: { 'match-cut': {}, 'anchor-cut': {}, 'match-move': {} },
    describe: 'Match cut on anchor points: A moves and zooms so from_point aligns onto to_point at scale, dissolves quickly at the matched moment, and B settles back to rest (options: from_point, to_point, scale, rotate, dissolve, blur).',
    duration: 0.75,
    ease: 'linear',
    options: { from_point: [0.5, 0.5], to_point: [0.5, 0.5], scale: 1.5, rotate: 0, dissolve: 0.24, blur: 0.35 },
    probe: { from_point: [0.32, 0.62], to_point: [0.62, 0.60], scale: 1.55 },
    glsl: /* glsl */ `
vec2 foldUv(vec2 st) {
  vec2 m = mod(st, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}
vec2 mapMatch(vec2 uv, vec2 anchor, vec2 screenPos, float z, float ang) {
  vec2 d = (uv - screenPos) * vec2(ratio, 1.0);
  d = rot2(-ang) * d / max(z, 0.1);
  return anchor + d / vec2(ratio, 1.0);
}
vec3 sampleBlurred(sampler2D tex, vec2 uv, vec2 anchor, vec2 pos0, float z0, float a0, vec2 pos1, float z1, float a1, float blurK) {
  if (blurK < 0.002) return texture2D(tex, foldUv(mapMatch(uv, anchor, pos0, z0, a0))).rgb;
  vec3 acc = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    float s = float(i) * 0.25 * blurK;
    vec2 pos = mix(pos0, pos1, s);
    float z = mix(z0, z1, s);
    float a = mix(a0, a1, s);
    acc += texture2D(tex, foldUv(mapMatch(uv, anchor, pos, z, a))).rgb;
  }
  return acc / 5.0;
}
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);
  float S = clamp(scale, 0.35, 5.0);
  float rotRad = rotate * PI / 180.0;
  float dWin = clamp(dissolve, 0.04, 0.6);

  // Phase 1 (0..0.5): A accelerates so from_point lands on to_point at scale S
  float uA = clamp(p * 2.0, 0.0, 1.0);
  float kA = uA * uA * (3.0 - 2.0 * uA);
  float carryA = max(0.0, (p - 0.5) * 2.0) * 0.18;
  vec2 posA = mix(from_point, to_point, kA + carryA);
  float zA = pow(S, kA + carryA * 0.4);
  float angA = rotRad * (kA + carryA * 0.3);

  // Phase 2 (0.5..1): B starts matched at to_point & scale S, settling smoothly back to rest
  float uB = clamp((p - 0.5) * 2.0, 0.0, 1.0);
  float kB = 1.0 - (1.0 - uB) * (1.0 - uB) * (1.0 - uB); // outCubic settle
  float preB = max(0.0, (0.5 - p) * 2.0) * 0.15;
  vec2 posB = to_point - (to_point - from_point) * preB;
  float zB = pow(S, (1.0 - kB) + preB * 0.3);
  float angB = -rotRad * 0.35 * (1.0 - kB);

  float speed = sin(PI * p);
  float blurK = clamp(blur, 0.0, 1.5) * speed * 0.55;
  float mixB = smoothstep(0.5 - dWin * 0.5, 0.5 + dWin * 0.5, p);

  vec3 cA = mixB < 0.999 ? sampleBlurred(from, uv, from_point, posA, zA, angA, mix(from_point, to_point, kA + 0.12), zA * mix(1.0, S, 0.08), angA + rotRad * 0.06, blurK) : vec3(0.0);
  vec3 cB = mixB > 0.001 ? sampleBlurred(to, uv, to_point, posB, zB, angB, to_point, mix(zB, 1.0, 0.15), angB * 0.85, blurK) : vec3(0.0);
  return vec4(mix(cA, cB, mixB), 1.0);
}`,
  },
  {
    name: 'speed-ramp',
    aliases: { 'speed-cut': {}, ramp: {}, 'time-ramp': {}, 'fast-forward': {} },
    describe: 'Time-remapped speed ramp: A accelerates rapidly using sceneAt with directional motion smear, cuts at peak speed, and B decelerates smoothly back to normal speed (options: speed, blur, direction, zoom).',
    duration: 0.8,
    ease: 'linear',
    options: { speed: 4.0, blur: 0.85, direction: 'right', zoom: 0.2 },
    create(T) {
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }

          const u = t.uniforms();
          const spd = Math.max(1.2, Math.min(12, Number(t.options.speed ?? 4.0)));
          const blur = Math.max(0, Math.min(2, Number(t.options.blur ?? 0.85)));
          const zoom = Math.max(0, Math.min(0.6, Number(t.options.zoom ?? 0.2)));
          const dir = u.direction || [1, 0];

          // Smooth speed envelope: 0 at endpoints, 1 at the cut (p = 0.5)
          const half = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0;
          const vel = half * half * (3.0 - 2.0 * half);
          const timeSpan = (spd - 1.0) * 0.32;
          const dtTap = (0.025 + 0.045 * vel) * (spd * 0.25);

          // Narrow micro-dissolve right at peak speed (p = 0.44..0.56)
          const mixB = p <= 0.44 ? 0 : p >= 0.56 ? 1 : (p - 0.44) / 0.12;
          const smoothMixB = mixB * mixB * (3 - 2 * mixB);

          let a0 = t.from; let a1 = t.from; let a2 = t.from;
          let b0 = t.to; let b1 = t.to; let b2 = t.to;

          if (smoothMixB < 0.999) {
            const uA = Math.min(1, p * 2.0);
            const offA = timeSpan * uA * uA * uA;
            a0 = t.sceneAt('from', offA);
            a1 = t.sceneAt('from', offA + dtTap);
            a2 = t.sceneAt('from', Math.max(0, offA - dtTap));
          }
          if (smoothMixB > 0.001) {
            const uB = Math.min(1, (1.0 - p) * 2.0);
            const offB = timeSpan * uB * uB * uB;
            b0 = t.sceneAt('to', -offB);
            b1 = t.sceneAt('to', -offB + dtTap);
            b2 = t.sceneAt('to', -offB - dtTap);
          }

          t.pass(SPEED_RAMP_PASS, {
            a0, a1, a2, b0, b1, b2,
            mixB: smoothMixB, vel, blur, zoom,
            direction: dir, ratio: t.ratio,
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'reveal',
    aliases: { 'object-reveal': {}, 'subject-reveal': {}, 'silhouette-reveal': {} },
    describe: 'Object reveal: B emerges through its subject silhouette scaling outward from the subject until it covers the frame, with a soft glowing edge (options: softness, glow, color).',
    duration: 0.85,
    ease: 'linear',
    options: { softness: 0.06, glow: 0.22, color: '#ffffff' },
    create(T) {
      const probeT = T.target('rev_probe', { width: 32, height: 18, float: false });
      const bw = Math.max(64, Math.round(T.width / 2));
      const bh = Math.max(36, Math.round(T.height / 2));
      const blurPP = T.pingpong('rev_blur', { width: bw, height: bh, float: false });
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }

          const maskB = t.mask('to');
          const { cx, cy, hasMask, maxScale } = findMaskCenter(t, maskB, probeT);

          // Soften the silhouette mask slightly for clean scaling at high magnification
          t.pass(REVEAL_MASK_BLUR, { src: maskB, size: [bw, bh], dir: [1.5, 0] }, blurPP.write);
          blurPP.swap();
          t.pass(REVEAL_MASK_BLUR, { src: blurPP.read.texture, size: [bw, bh], dir: [0, 1.5] }, blurPP.write);
          blurPP.swap();

          const u = t.uniforms();
          t.pass(REVEAL_COMPOSITE, {
            from: t.from, to: t.to, maskSoft: blurPP.read.texture,
            progress: p, ratio: t.ratio,
            center: [cx, cy], hasMask, maxScale,
            softness: Number(t.options.softness ?? 0.06),
            glow: Number(t.options.glow ?? 0.22),
            color: u.color || [1, 1, 1],
          }, t.out);
        },
        dispose() {},
      };
    },
  },
];
