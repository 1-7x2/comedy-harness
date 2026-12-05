// Class 10, depth & layer transitions (T.depth and T.mask): subject pop-in, 2.5D parallax with disocclusion fill,
// depth-ordered slice with fog band, and subject-preserving background swap.

function maskCentroid(T, maskTex, probeTarget) {
  T.copy(maskTex, probeTarget);
  const w = probeTarget.width;
  const h = probeTarget.height;
  const px = T.read(probeTarget);
  let sx = 0; let sy = 0; let sw = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const m = px[(y * w + x) * 4];
      if (m > 0.35) { sx += ((x + 0.5) / w) * m; sy += ((y + 0.5) / h) * m; sw += m; }
    }
  }
  if (sw < 1.5) return { cx: 0.5, cy: 0.5, hasMask: 0 };
  return { cx: sx / sw, cy: sy / sw, hasMask: 1 };
}

const POP_PASS = /* glsl */ `
float popCurve(float u, float b) {
  float t = clamp(u, 0.0, 1.0);
  // Smooth spring overshoot peaking above 1.0 then settling to exact 1.0
  float c1 = 1.70158 * (0.4 + b * 2.4);
  float c3 = c1 + 1.0;
  float k = t - 1.0;
  return max(0.02, 1.0 + c3 * k * k * k + c1 * k * k);
}
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  vec3 cA = texture2D(from, vUv).rgb;
  vec3 cB = texture2D(to, vUv).rgb;

  // Phase 2 (0.30..0.98): B's background fills in behind B's popped subject
  // (If scene B has no subject mask, start filling earlier so the transition stays smooth)
  float bgStart = hasMask > 0.5 ? 0.30 : 0.05;
  float bgP = smoothstep(bgStart, 0.98, p);
  float bgMask = 0.0;
  if (fill < 0.5) {
    // 'wipe' along direction
    vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(0.0, 1.0);
    vec2 ap = aspectUv(vUv, ratio);
    float span = abs(d.x) * ratio + abs(d.y);
    float proj = dot(ap, d) / max(span, 0.5) + 0.5;
    float edge = mix(-0.06, 1.06, bgP);
    bgMask = 1.0 - smoothstep(edge - 0.05, edge + 0.05, proj);
  } else if (fill < 1.5) {
    // 'fade'
    bgMask = bgP;
  } else {
    // 'iris' expanding outward from behind the subject center
    vec2 dp = (vUv - center) * vec2(ratio, 1.0);
    float maxR = length(vec2(max(center.x, 1.0 - center.x) * ratio, max(center.y, 1.0 - center.y))) + 0.06;
    float r = bgP * maxR;
    bgMask = 1.0 - smoothstep(r - 0.05, r + 0.05, length(dp));
  }
  // Subtle spotlight dim on A while B's subject pops forward, lifting cleanly as B's background arrives
  float popFocus = smoothstep(0.0, 0.22, p) * (1.0 - bgMask) * 0.16;
  vec3 bg = mix(cA * (1.0 - popFocus), cB, clamp(bgMask, 0.0, 1.0));

  if (hasMask < 0.5) {
    gl_FragColor = vec4(bg, 1.0);
    return;
  }

  // Phase 1 (0..0.46): B's subject pops and bounces into place over A
  float popU = clamp(p / 0.46, 0.0, 1.0);
  float s = popCurve(popU, clamp(bounce, 0.0, 1.0));
  // Ensure exact 1.0 scale once settled
  s = mix(s, 1.0, smoothstep(0.45, 0.60, p));
  float subAlpha = smoothstep(0.0, 0.08, p);

  vec2 subUv = center + (vUv - center) / max(s, 0.02);
  float mSub = inside(subUv) ? smoothstep(0.22, 0.72, texture2D(maskB, subUv).r) : 0.0;
  vec3 subCol = inside(subUv) ? texture2D(to, clamp(subUv, 0.0, 1.0)).rgb : cB;

  // Soft drop shadow cast behind the popped subject, fading cleanly once B's background arrives
  float shEnv = subAlpha * (1.0 - smoothstep(0.55, 0.96, p)) * clamp(shadow, 0.0, 1.2);
  vec2 shBase = center + (vUv - center - vec2(0.014, -0.022) * s) / max(s, 0.02);
  float sh = 0.0;
  if (shEnv > 0.001) {
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 q = shBase + vec2(float(i), float(j)) * 0.012;
        if (inside(q)) sh += texture2D(maskB, q).r;
      }
    }
    sh = (sh / 9.0) * 0.55 * shEnv * (1.0 - mSub);
  }

  bg *= (1.0 - sh);
  vec3 col = mix(bg, subCol, clamp(mSub * subAlpha, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

const PARALLAX_PASS = /* glsl */ `
vec2 foldUv(vec2 st) {
  vec2 m = mod(st, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}

// Forward-occlusion 2.5D depth parallax with disocclusion gap fill by sampling nearer valid pixels
vec3 sampleParallax(sampler2D colTex, sampler2D depTex, vec2 uv, vec2 shift, float zAmt, float nLayers) {
  if (length(shift) < 1e-5 && abs(zAmt) < 1e-5) return texture2D(colTex, uv).rgb;
  int N = int(clamp(floor(nLayers + 0.5), 8.0, 24.0));
  float stepD = 1.0 / float(N);

  bool hit = false;
  vec2 hitUv = uv;
  float hitD = 0.0;
  float hitSampleD = 0.0;

  float bestGap = 9.0;
  vec2 bestUv = uv;
  float bestD = 0.0;

  // March near (d = 1) -> far (d = 0) so foreground surfaces naturally occlude background
  for (int i = 0; i < 24; i++) {
    if (i > N) break;
    float d = 1.0 - float(i) * stepD;
    float scale = 1.0 + zAmt * (0.25 + 0.75 * d);
    vec2 sUv = 0.5 + (uv - 0.5) / max(scale, 0.2) - shift * d;
    vec2 fUv = foldUv(sUv);
    float sD = texture2D(depTex, fUv).r;
    float gap = abs(sD - d);
    if (gap < bestGap) { bestGap = gap; bestUv = fUv; bestD = d; }
    if (sD >= d - stepD * 0.65) {
      // Check whether this is a genuine surface hit vs a foreground silhouette blocking a far disocclusion gap
      if (sD - d < 0.26 || i == 0) {
        hit = true;
        hitUv = fUv;
        hitD = d;
        hitSampleD = sD;
        break;
      }
    }
  }

  vec2 finalUv = hit ? hitUv : bestUv;
  float finalD = hit ? hitD : bestD;

  // Disocclusion gap fill: if no clean depth match was found (exposed area vacated by a moving near object),
  // sample nearby pixels along the parallax axis and favor nearer valid surrounding surfaces
  if (!hit || (hitSampleD - hitD) > 0.22) {
    vec2 dir = length(shift) > 1e-5 ? normalize(shift) : normalize(uv - 0.5 + vec2(1e-4, 0.0));
    vec2 perp = vec2(-dir.y, dir.x);
    vec3 fillCol = vec3(0.0);
    float fillW = 0.0;
    float maxNearD = -1.0;
    vec3 nearestCol = texture2D(colTex, finalUv).rgb;
    for (int k = 1; k <= 6; k++) {
      float r = float(k) * 0.016;
      vec2 offs[4];
      offs[0] = finalUv + dir * r;
      offs[1] = finalUv - dir * r;
      offs[2] = finalUv + perp * r * 0.75;
      offs[3] = finalUv - perp * r * 0.75;
      for (int j = 0; j < 4; j++) {
        vec2 q = foldUv(offs[j]);
        float qd = texture2D(depTex, q).r;
        // Prefer pixels nearer to the camera's uncovered background/neighbor surface without grabbing huge spikes
        float w = (1.0 / float(k)) * (0.35 + 0.65 * qd);
        vec3 qc = texture2D(colTex, q).rgb;
        fillCol += qc * w;
        fillW += w;
        if (qd > maxNearD && abs(qd - finalD) < 0.45) {
          maxNearD = qd;
          nearestCol = qc;
        }
      }
    }
    vec3 filled = fillW > 1e-4 ? mix(fillCol / fillW, nearestCol, 0.4) : texture2D(colTex, finalUv).rgb;
    return filled;
  }

  return texture2D(colTex, finalUv).rgb;
}

void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
  vec2 dirUv = vec2(d.x / max(ratio, 0.25), d.y);
  float amt = clamp(amount, 0.0, 0.35);
  float zm = clamp(zoom, 0.0, 0.75);

  // Smooth cross-dissolve in the middle while A pushes along +direction and B arrives along the same flow
  float mixB = smoothstep(0.18, 0.82, p);
  float tA = p;
  float tB = 1.0 - p;

  vec2 shiftA = dirUv * amt * tA;
  float zA = zm * tA;
  vec2 shiftB = -dirUv * amt * tB;
  float zB = zm * tB;

  vec3 cA = mixB < 0.999 ? sampleParallax(from, depthA, vUv, shiftA, zA, layers) : vec3(0.0);
  vec3 cB = mixB > 0.001 ? sampleParallax(to, depthB, vUv, shiftB, zB, layers) : vec3(0.0);

  gl_FragColor = vec4(mix(cA, cB, mixB), 1.0);
}`;

const DEPTH_SLICE_PASS = /* glsl */ `
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  // Depth map: 1.0 = near, 0.0 = far
  float dA = texture2D(depthA, vUv).r;
  float z = order < 0.5 ? dA : (1.0 - dA);

  float soft = clamp(softness, 0.01, 0.35);
  float fw = clamp(fog_width, 0.02, 0.45);
  float pad = fw * 0.5 + soft + 0.02;
  float plane = mix(-pad, 1.0 + pad, p);

  // Behind the depth plane switches to B; ahead remains A
  float maskB = smoothstep(plane + soft, plane - soft, z);
  vec3 base = mix(texture2D(from, vUv).rgb, texture2D(to, vUv).rgb, maskB);

  // Atmospheric fog colour band traveling along the slicing depth front
  float dist = abs(z - plane);
  float band = exp(-pow(dist / max(fw * 0.55, 0.008), 2.0));
  vec2 ap = aspectUv(vUv, ratio);
  float mist = 0.78 + 0.38 * fbm(ap * 4.5 + vec2(p * 1.4, -p * 0.6));
  float env = smoothstep(0.0, 0.06, p) * smoothstep(1.0, 0.94, p);
  float fogMix = clamp(band * mist * clamp(fog_amount, 0.0, 1.5) * env, 0.0, 0.92);

  gl_FragColor = vec4(mix(base, fog_color, fogMix), 1.0);
}`;

// Clean-plate initializer: keep B's background (outside maskB), mark B's subject as empty (alpha = 0)
const CLEAN_INIT = /* glsl */ `
void main() {
  vec3 c = texture2D(to, vUv).rgb;
  float m = texture2D(maskB, vUv).r;
  // Slightly dilate mask check so subject fringe doesn't bleed into the clean plate
  vec2 px = 1.5 / size;
  m = max(m, texture2D(maskB, clamp(vUv + vec2( px.x, 0.0), 0.0, 1.0)).r);
  m = max(m, texture2D(maskB, clamp(vUv + vec2(-px.x, 0.0), 0.0, 1.0)).r);
  m = max(m, texture2D(maskB, clamp(vUv + vec2(0.0,  px.y), 0.0, 1.0)).r);
  m = max(m, texture2D(maskB, clamp(vUv + vec2(0.0, -px.y), 0.0, 1.0)).r);
  float valid = m < 0.22 ? 1.0 : 0.0;
  gl_FragColor = vec4(c * valid, valid);
}`;

// Fast pull-fill pass to inpaint B's background behind B's subject silhouette
const CLEAN_FILL = /* glsl */ `
void main() {
  vec4 cur = texture2D(src, vUv);
  if (cur.a > 0.5) { gl_FragColor = cur; return; }
  vec2 st = stepPx / size;
  vec3 sum = vec3(0.0);
  float w = 0.0;
  vec2 offs[8];
  offs[0] = vec2( 1.0,  0.0);
  offs[1] = vec2(-1.0,  0.0);
  offs[2] = vec2( 0.0,  1.0);
  offs[3] = vec2( 0.0, -1.0);
  offs[4] = vec2( 0.707,  0.707);
  offs[5] = vec2(-0.707,  0.707);
  offs[6] = vec2( 0.707, -0.707);
  offs[7] = vec2(-0.707, -0.707);
  for (int i = 0; i < 8; i++) {
    vec4 s = texture2D(src, clamp(vUv + offs[i] * st, 0.0, 1.0));
    if (s.a > 0.5) { sum += s.rgb; w += 1.0; }
  }
  if (w > 0.5) gl_FragColor = vec4(sum / w, 1.0);
  else gl_FragColor = cur;
}`;

const BG_SWAP_PASS = /* glsl */ `
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  vec3 cA = texture2D(from, vUv).rgb;
  vec3 cB = texture2D(to, vUv).rgb;
  vec4 clean = texture2D(cleanB, vUv);
  vec3 bgB = clean.a > 0.5 ? clean.rgb : cB;
  float fth = clamp(feather, 0.005, 0.2);

  // Phase 1 (0.0..0.52): swap background from A to B's clean background while A's subject stays in front
  float bgP = smoothstep(0.0, 0.52, p);
  float bgMask = 0.0;
  if (bg_style < 0.5) {
    // 'wipe' along direction
    vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
    vec2 ap = aspectUv(vUv, ratio);
    float span = abs(d.x) * ratio + abs(d.y);
    float proj = dot(ap, d) / max(span, 0.5) + 0.5;
    float edge = mix(-0.08, 1.08, bgP);
    bgMask = 1.0 - smoothstep(edge - 0.06, edge + 0.06, proj);
  } else if (bg_style < 1.5) {
    // 'dissolve'
    bgMask = bgP;
  } else {
    // 'iris' expanding from A's subject center
    vec2 dp = (vUv - centerA) * vec2(ratio, 1.0);
    float maxR = length(vec2(max(centerA.x, 1.0 - centerA.x) * ratio, max(centerA.y, 1.0 - centerA.y))) + 0.08;
    float r = bgP * maxR;
    bgMask = 1.0 - smoothstep(r - 0.06, r + 0.06, length(dp));
  }

  // Softly blend B's clean plate back to true B once B's subject arrives (so p=1 is pixel-exact B everywhere)
  float subInP = smoothstep(0.54, 0.96, p);
  vec3 bLayer = mix(bgB, cB, subInP);
  vec3 col = mix(cA, bLayer, clamp(bgMask, 0.0, 1.0));

  // B's subject arrives in Phase 2 (0.54..0.98)
  if (hasMaskB > 0.5 && p > 0.50) {
    float u = smoothstep(0.52, 0.96, p);
    float bScale = subject_exit > 1.5 ? mix(0.15, 1.0, u) : 1.0;
    vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
    vec2 bOff = (subject_exit > 0.5 && subject_exit < 1.5) ? (-vec2(d.x / max(ratio, 0.25), d.y) * (1.0 - u) * 0.45) : vec2(0.0);
    vec2 uvB = centerB + (vUv - centerB - bOff) / max(bScale, 0.05);
    float mB = inside(uvB) ? smoothstep(0.5 - fth - 0.15, 0.5 + fth + 0.15, texture2D(maskB, uvB).r) : 0.0;
    vec3 subBCol = inside(uvB) ? texture2D(to, clamp(uvB, 0.0, 1.0)).rgb : cB;
    float alphaB = subject_exit < 0.5 ? u : smoothstep(0.0, 0.18, u);
    col = mix(col, subBCol, clamp(mB * alphaB, 0.0, 1.0));
  }

  // A's subject stays intact through Phase 1, then exits in Phase 2 (0.50..0.92)
  if (hasMaskA > 0.5 && p < 0.95) {
    float ex = smoothstep(0.50, 0.92, p);
    vec2 uvA = vUv;
    float alphaA = 1.0;
    if (subject_exit < 0.5) {
      // 'fade'
      alphaA = 1.0 - ex;
    } else if (subject_exit < 1.5) {
      // 'slide' out along direction
      vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
      vec2 shift = vec2(d.x / max(ratio, 0.25), d.y) * (ex * ex) * 1.15;
      uvA = vUv - shift;
      alphaA = 1.0 - smoothstep(0.75, 1.0, ex);
    } else {
      // 'pop' shrink away toward centroid
      float sc = max(0.02, 1.0 - ex * ex);
      uvA = centerA + (vUv - centerA) / sc;
      alphaA = 1.0 - smoothstep(0.72, 1.0, ex);
    }
    float mA = inside(uvA) ? smoothstep(0.5 - fth - 0.15, 0.5 + fth + 0.15, texture2D(maskA, uvA).r) : 0.0;
    vec3 subACol = inside(uvA) ? texture2D(from, clamp(uvA, 0.0, 1.0)).rgb : cA;
    // Slight rim shadow under A's held subject once the background swaps
    float holdShadow = bgMask * (1.0 - ex) * 0.28;
    vec2 shUv = uvA - vec2(0.01, -0.014);
    float mSh = inside(shUv) ? texture2D(maskA, shUv).r * (1.0 - mA) * holdShadow : 0.0;
    col *= (1.0 - mSh);
    col = mix(col, subACol, clamp(mA * alphaA, 0.0, 1.0));
  }

  // Final settle onto exact B
  col = mix(col, cB, smoothstep(0.95, 1.0, p));
  gl_FragColor = vec4(col, 1.0);
}`;

export const transitions = [
  {
    name: 'pop',
    aliases: { 'subject-pop': {}, 'foreground-pop': {}, 'pop-in': {} },
    describe: 'B\'s subject silhouette pops and bounces in over A with a drop shadow first, then B\'s background fills in behind it (options: fill wipe|fade|iris, bounce, shadow, direction).',
    duration: 0.9,
    ease: 'linear',
    options: { fill: 'wipe', bounce: 0.35, shadow: 0.55, direction: 'up' },
    enums: { fill: ['wipe', 'fade', 'iris'] },
    create(T) {
      const probeT = T.target('pop_probe', { width: 32, height: 18, float: false });
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }

          const maskB = t.mask('to');
          const { cx, cy, hasMask } = maskCentroid(t, maskB, probeT);
          const u = t.uniforms();
          t.pass(POP_PASS, {
            from: t.from, to: t.to, maskB,
            progress: p, ratio: t.ratio,
            center: [cx, cy], hasMask,
            fill: u.fill ?? 0,
            bounce: Number(t.options.bounce ?? 0.35),
            shadow: Number(t.options.shadow ?? 0.55),
            direction: u.direction || [0, 1],
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'parallax',
    aliases: { 'depth-parallax': {}, '2.5d': {}, 'dolly-parallax': {} },
    describe: '2.5D depth parallax push: A shifts with near elements moving more than far background along direction while pushing in, crossing smoothly into B with disocclusion gap fill (options: direction, amount, zoom, layers).',
    duration: 0.9,
    ease: 'inOutCubic',
    options: { direction: 'right', amount: 0.12, zoom: 0.25, layers: 16 },
    create(T) {
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }

          const depthA = t.depth('from');
          const depthB = t.depth('to');
          const u = t.uniforms();
          t.pass(PARALLAX_PASS, {
            from: t.from, to: t.to, depthA, depthB,
            progress: p, ratio: t.ratio,
            direction: u.direction || [1, 0],
            amount: Number(t.options.amount ?? 0.12),
            zoom: Number(t.options.zoom ?? 0.25),
            layers: Number(t.options.layers ?? 16),
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'depth-slice',
    aliases: { 'depth-wipe': {}, 'z-wipe': {}, 'depth-fog': {} },
    describe: 'Wipe ordered by depth: far parts of A switch to B first (or near-first) with an atmospheric fog band traveling along the depth front (options: order far-first|near-first, fog_color, fog_width, fog_amount, softness).',
    duration: 0.95,
    ease: 'inOutSine',
    options: { order: 'far-first', fog_color: '#d8e4f0', fog_width: 0.16, fog_amount: 0.78, softness: 0.08 },
    enums: { order: ['far-first', 'near-first'] },
    create(T) {
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }

          const depthA = t.depth('from');
          const u = t.uniforms();
          t.pass(DEPTH_SLICE_PASS, {
            from: t.from, to: t.to, depthA,
            progress: p, ratio: t.ratio,
            order: u.order ?? 0,
            fog_color: u.fog_color || [0.85, 0.89, 0.94],
            fog_width: Number(t.options.fog_width ?? 0.16),
            fog_amount: Number(t.options.fog_amount ?? 0.78),
            softness: Number(t.options.softness ?? 0.08),
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'background-swap',
    aliases: { 'bg-swap': {}, 'scene-swap': {}, 'subject-hold': {} },
    describe: 'A\'s subject stays in the foreground while only the background swaps to B\'s background, then A\'s subject exits as B\'s subject arrives (options: bg_style wipe|dissolve|iris, direction, subject_exit fade|slide|pop, feather).',
    duration: 1.0,
    ease: 'linear',
    options: { bg_style: 'wipe', direction: 'right', subject_exit: 'fade', feather: 0.04 },
    enums: { bg_style: ['wipe', 'dissolve', 'iris'], subject_exit: ['fade', 'slide', 'pop'] },
    create(T) {
      const probeT = T.target('bgs_probe', { width: 32, height: 18, float: false });
      const cw = Math.max(64, Math.round(T.width / 5));
      const ch = Math.max(36, Math.round(T.height / 5));
      const cleanPP = T.pingpong('bgs_clean', { width: cw, height: ch, float: false });
      const steps = [12, 8, 5, 3, 2, 1];
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }

          const maskA = t.mask('from');
          const maskB = t.mask('to');
          const cA = maskCentroid(t, maskA, probeT);
          const cB = maskCentroid(t, maskB, probeT);

          // Inpaint B's background behind B's subject so Phase 1 swaps strictly the background
          t.pass(CLEAN_INIT, { to: t.to, maskB, size: [cw, ch] }, cleanPP.write);
          cleanPP.swap();
          for (const st of steps) {
            t.pass(CLEAN_FILL, { src: cleanPP.read.texture, size: [cw, ch], stepPx: st }, cleanPP.write);
            cleanPP.swap();
          }

          const u = t.uniforms();
          t.pass(BG_SWAP_PASS, {
            from: t.from, to: t.to, maskA, maskB, cleanB: cleanPP.read.texture,
            progress: p, ratio: t.ratio,
            centerA: [cA.cx, cA.cy], hasMaskA: cA.hasMask,
            centerB: [cB.cx, cB.cy], hasMaskB: cB.hasMask,
            bg_style: u.bg_style ?? 0,
            subject_exit: u.subject_exit ?? 0,
            direction: u.direction || [1, 0],
            feather: Number(t.options.feather ?? 0.04),
          }, t.out);
        },
        dispose() {},
      };
    },
  },
];
