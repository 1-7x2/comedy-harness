// Class 9, organic & stinger overlays: each covers the frame at some point and the cut happens underneath
// (ink, brush, smoke, paper-burn, paint-drip, paper-tear, tape, leader, polaroid, vhs-osd, logo, shapes).

const PALETTES = {
  sunset: ['#ff595e', '#ff924c', '#ffca3a', '#6a4c93'],
  neon: ['#ff007f', '#00f5d4', '#9b5de5', '#fee440'],
  pastel: ['#ffadad', '#ffd6a5', '#a0c4ff', '#bdb2ff'],
  bold: ['#e63946', '#1d3557', '#ffb703', '#2a9d8f'],
  mono: ['#14161a', '#353a45', '#8d96a6', '#e6eaf0'],
};

function resolvePalette(palette, colour) {
  let cols;
  if (Array.isArray(palette) && palette.length) {
    cols = palette;
  } else if (typeof palette === 'string' && palette.includes(',')) {
    cols = palette.split(',').map((s) => s.trim()).filter(Boolean);
    if (!cols.length) cols = PALETTES.sunset;
  } else {
    const key = String(palette || 'sunset').toLowerCase();
    cols = Object.hasOwn(PALETTES, key) ? PALETTES[key] : PALETTES.sunset;
  }
  const out = [];
  for (let i = 0; i < 4; i++) out.push(colour(cols[i % cols.length]));
  return { c0: out[0], c1: out[1], c2: out[2], c3: out[3] };
}

function makeTextWithFont(T, str, opts = {}) {
  const fontOpt = String(opts.font || '').trim();
  const basePx = opts.px || Math.round(T.height * 0.42);
  if (!fontOpt) return T.text(str, { color: opts.color || '#ffffff', px: basePx, fit: opts.fit ?? 0.8 });
  if (/\d+\s*(px|pt|em|rem)/i.test(fontOpt)) return T.text(str, { color: opts.color || '#ffffff', font: fontOpt, fit: opts.fit ?? 0.8 });
  // Font family name without px: measure to fit cleanly, then render via T.text
  const tmp = document.createElement('canvas');
  const g = tmp.getContext('2d');
  let px = basePx;
  g.font = `900 ${Math.round(px)}px ${fontOpt}`;
  while (px > 10 && g.measureText(str).width > T.width * (opts.fit ?? 0.8)) {
    px *= 0.92;
    g.font = `900 ${Math.round(px)}px ${fontOpt}`;
  }
  return T.text(str, { color: opts.color || '#ffffff', font: `900 ${Math.round(px)}px ${fontOpt}`, fit: opts.fit ?? 0.8 });
}

const LEADER_PASS = /* glsl */ `
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  // Subtle projector gate weave
  float fTick = floor(p * 30.0);
  vec2 weave = (hash22(vec2(fTick, 3.7)) - 0.5) * vec2(0.004, 0.007);
  vec2 uv = vUv + weave;
  vec2 pos = aspectUv(uv, ratio);
  float r = length(pos);

  // Vintage film leader card with subtle radial vignette
  float vig = smoothstep(0.95, 0.25, r);
  vec3 card = color * (0.74 + 0.28 * vig);

  // Radar sweep sector (clockwise from 12 o'clock)
  float ang = r > 1e-4 ? mod(atan(pos.x, pos.y), TAU) : 0.0;
  float sweepAng = clamp(sweep, 0.0, 1.0) * TAU;
  float inPie = step(ang, sweepAng);
  card = mix(card, card * 0.78, inPie * 0.75);

  // Concentric Academy rings & crosshairs
  float px = 1.4 / max(resolution.y, 1.0);
  float ring1 = 1.0 - smoothstep(0.004, 0.004 + px, abs(r - 0.36));
  float ring2 = 1.0 - smoothstep(0.003, 0.003 + px, abs(r - 0.29));
  float crossH = 1.0 - smoothstep(0.0022, 0.0022 + px, abs(pos.y));
  float crossV = 1.0 - smoothstep(0.0022, 0.0022 + px, abs(pos.x));
  float lines = max(max(ring1, ring2 * 0.85), max(crossH, crossV) * 0.65);

  // Rotating sweep arm line
  vec2 armDir = vec2(sin(sweepAng), cos(sweepAng));
  float along = dot(pos, armDir);
  float perp = abs(dot(pos, vec2(armDir.y, -armDir.x)));
  float arm = along >= 0.0 ? (1.0 - smoothstep(0.0035, 0.0035 + px, perp)) : 0.0;

  vec3 col = mix(card, accent, clamp(max(lines, arm), 0.0, 1.0));

  // Crisp centered countdown digit
  float glyph = texture2D(digitTex, clamp(uv, 0.0, 1.0)).a;
  col = mix(col, accent, glyph * 0.95);

  // Film grain, vertical hairline scratches & dust specks
  float grain = (hash12(floor(uv * resolution * 0.5) + fTick * 17.3) - 0.5) * 0.09;
  col += grain;
  if (scratches > 0.001) {
    float sAmt = clamp(scratches, 0.0, 2.0);
    float s1 = smoothstep(0.996, 1.0, noise2(vec2(uv.x * 160.0 + hash11(fTick * 1.9) * 30.0, fTick * 0.7)));
    float s2 = smoothstep(0.997, 1.0, noise2(vec2(uv.x * 260.0 + 41.0 + hash11(fTick * 3.1) * 20.0, fTick * 1.1)));
    float dust = step(0.9975, hash12(floor(uv * 110.0) + fTick * 19.1));
    col = mix(col, vec3(0.06), clamp((s1 * 0.7 + dust * 0.85) * sAmt, 0.0, 0.85));
    col = mix(col, vec3(0.95), clamp(s2 * 0.55 * sAmt, 0.0, 0.7));
  }
  // Tick flash right when each number changes
  col = mix(col, vec3(1.0), tickFlash * 0.35);

  // Quick vertical film-gate splice entry from A (0..0.07) and exit to B (0.93..1.0)
  if (p < 0.07) {
    float u = p / 0.07;
    float e = u * u * (3.0 - 2.0 * u);
    float splitY = 1.0 - e;
    float bar = 1.0 - smoothstep(0.012, 0.025, abs(vUv.y - splitY));
    vec3 res = vUv.y > splitY ? col : texture2D(from, vec2(vUv.x, clamp(vUv.y + (1.0 - splitY), 0.0, 1.0))).rgb;
    col = mix(res, vec3(0.04), bar * smoothstep(0.0, 0.15, u));
  } else if (p > 0.93) {
    float u = (p - 0.93) / 0.07;
    float e = u * u * (3.0 - 2.0 * u);
    float splitY = 1.0 - e;
    float bar = 1.0 - smoothstep(0.012, 0.025, abs(vUv.y - splitY));
    vec3 res = vUv.y > splitY ? texture2D(to, vec2(vUv.x, clamp(vUv.y - splitY, 0.0, 1.0))).rgb : col;
    col = mix(res, vec3(0.04), bar * smoothstep(1.0, 0.85, u));
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const POLAROID_PASS = /* glsl */ `
float easeOutBack(float t) {
  float c1 = 1.70158;
  float c3 = c1 + 1.0;
  float u = t - 1.0;
  return 1.0 + c3 * u * u * u + c1 * u * u;
}
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  float baseScale = 0.56;
  float angRad = angle * PI / 180.0;
  float s = baseScale;
  float rot = angRad;
  vec2 offset = vec2(0.0);
  float dimA = 0.0;
  float shadowVis = 1.0;
  float devBloom = 0.0;

  if (p < 0.36) {
    // Phase 1: Polaroid drops in from above with damped bounce
    float u = p / 0.36;
    float eb = easeOutBack(u);
    offset = vec2(0.0, (1.0 - eb) * 1.48);
    s = mix(baseScale * 1.18, baseScale, clamp(u, 0.0, 1.0));
    rot = angRad * (0.4 + 0.6 * clamp(u, 0.0, 1.0));
    dimA = smoothstep(0.05, 0.36, p) * 0.28;
    shadowVis = smoothstep(0.0, 0.14, p);
    devBloom = (1.0 - smoothstep(0.10, 0.36, p)) * 0.45;
  } else if (p < 0.54) {
    // Phase 2: settle beat over A
    float u = (p - 0.36) / 0.18;
    offset = vec2(0.0, sin(u * PI) * -0.008);
    s = baseScale;
    rot = angRad;
    dimA = 0.28;
  } else {
    // Phase 3: straighten and expand B's inner photo cleanly to 1:1 full screen
    float u = (p - 0.54) / 0.46;
    float e = u < 0.5 ? 4.0 * u * u * u : 1.0 - pow(-2.0 * u + 2.0, 3.0) / 2.0;
    s = mix(baseScale, 1.0, e);
    rot = angRad * (1.0 - e);
    offset = vec2(0.0);
    dimA = 0.28 * (1.0 - e);
    shadowVis = 1.0 - smoothstep(0.7, 0.98, u);
  }

  // Transform pixel into Polaroid local coordinates (aspect-preserving, inner photo = [-0.5*ratio..0.5*ratio] x [-0.5..0.5] * s)
  vec2 pos = aspectUv(vUv, ratio) - offset;
  vec2 lp = rot2(-rot) * pos / max(s, 0.05);

  // Inner photo half-extents are exactly (0.5 * ratio, 0.5) so at s=1, rot=0 it maps 1:1 to vUv
  vec2 photoHalf = vec2(0.5 * ratio, 0.5);
  float sidePad = 0.068;
  float topPad = 0.068;
  float botPad = 0.22; // classic thick Polaroid chin
  vec2 cardCenter = vec2(0.0, (topPad - botPad) * 0.5);
  vec2 cardHalf = photoHalf + vec2(sidePad, (topPad + botPad) * 0.5);

  float px = 1.5 / max(resolution.y * s, 1.0);
  float dCard = sdBox(lp - cardCenter, cardHalf - vec2(0.012)) - 0.012;
  float dPhoto = sdBox(lp, photoHalf);

  // Drop shadow on A behind the Polaroid
  vec2 sp = rot2(-rot) * (pos - vec2(0.025, -0.032)) / max(s, 0.05);
  float dShadow = sdBox(sp - cardCenter, cardHalf);
  float shadow = (1.0 - smoothstep(-0.02, 0.14, dShadow)) * 0.55 * shadowVis;

  vec3 bg = texture2D(from, vUv).rgb * (1.0 - dimA) * (1.0 - shadow);

  // Subtle paper grain + gentle shading on the Polaroid border
  float grain = (hash12(floor(lp * 220.0)) - 0.5) * 0.025;
  float bevel = smoothstep(0.0, 0.014, dPhoto) * (1.0 - smoothstep(0.014, 0.03, dPhoto));
  vec3 paper = clamp(border_color + grain - bevel * 0.06, 0.0, 1.0);

  // Optional handwritten-style caption rendered on the bottom chin
  if (hasCaption > 0.5 && lp.y < -photoHalf.y && lp.y > -photoHalf.y - botPad && abs(lp.x) < photoHalf.x) {
    vec2 capUv = vec2((lp.x / photoHalf.x) * 0.5 + 0.5, (lp.y - (-photoHalf.y - botPad)) / botPad);
    vec4 cap = texture2D(captionTex, clamp(capUv, 0.0, 1.0));
    paper = mix(paper, cap.rgb, cap.a);
  }

  // Sample B inside the photo window
  vec2 photoUv = vec2(lp.x / max(ratio, 1e-4) + 0.5, lp.y + 0.5);
  vec3 photoCol = texture2D(to, clamp(photoUv, 0.0, 1.0)).rgb;
  // Subtle instant-photo develop fade as it lands
  photoCol = mix(photoCol, vec3(0.95, 0.94, 0.88), devBloom * 0.55);

  float inCard = 1.0 - smoothstep(-px, px, dCard);
  float inPhoto = 1.0 - smoothstep(-px, px, dPhoto);
  vec3 cardCol = mix(paper, photoCol, inPhoto);
  vec3 col = mix(bg, cardCol, inCard);

  // Brief camera flash right as the Polaroid begins dropping in
  float flashAmt = clamp(flash, 0.0, 1.5) * smoothstep(0.0, 0.05, p) * exp(-18.0 * max(0.0, p - 0.05)) * step(p, 0.35);
  col = mix(col, vec3(1.0), clamp(flashAmt * 0.72, 0.0, 0.85));

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const VHS_OSD_PASS = /* glsl */ `
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  float tStep = floor(p * 36.0);
  float sAmt = clamp(static_noise, 0.0, 1.5);

  // Envelopes: burst on A (0..0.18), blue screen + OSD (0.18..0.62), settle onto B (0.62..1.0)
  float env = smoothstep(0.0, 0.06, p) * smoothstep(1.0, 0.92, p);
  float blueMix = smoothstep(0.14, 0.21, p) * (1.0 - smoothstep(0.58, 0.65, p));
  float showB = smoothstep(0.58, 0.64, p);
  float osdAlpha = smoothstep(0.18, 0.24, p) * (1.0 - smoothstep(0.78, 0.86, p));

  // Tracking jitter + rolling horizontal static bar
  float burst = max(
    exp(-pow((p - 0.16) / 0.07, 2.0)),
    exp(-pow((p - 0.62) / 0.08, 2.0))
  );
  float barY = fract(0.88 - p * 1.45);
  float barBand = exp(-pow((vUv.y - barY) / 0.045, 2.0)) * (0.45 + 0.55 * burst) * env;
  float lineRand = hash12(vec2(floor(vUv.y * resolution.y * 0.5), tStep)) - 0.5;
  float hJitter = lineRand * (0.012 * burst + 0.028 * barBand) * sAmt;

  // Chroma-shifted video sample
  vec2 jUv = vec2(fract(vUv.x + hJitter), vUv.y);
  float ca = (0.004 + 0.01 * burst) * env * sAmt;
  vec3 vidA = vec3(
    texture2D(from, clamp(jUv + vec2(ca, 0.0), 0.0, 1.0)).r,
    texture2D(from, clamp(jUv, 0.0, 1.0)).g,
    texture2D(from, clamp(jUv - vec2(ca, 0.0), 0.0, 1.0)).b
  );
  vec3 vidB = vec3(
    texture2D(to, clamp(jUv + vec2(ca, 0.0), 0.0, 1.0)).r,
    texture2D(to, clamp(jUv, 0.0, 1.0)).g,
    texture2D(to, clamp(jUv - vec2(ca, 0.0), 0.0, 1.0)).b
  );
  vec3 vid = mix(vidA, vidB, showB);

  // Classic VCR blue screen with slight scanline ripple
  float scan = 0.94 + 0.06 * sin(vUv.y * resolution.y * PI);
  vec3 blueScreen = color * (0.92 + 0.08 * (1.0 - length(vUv - 0.5))) * scan;
  vec3 col = mix(vid, blueScreen, blueMix);

  // Subtle CRT scanlines during active VHS window
  col *= mix(1.0, scan, env * 0.55);

  // VHS snow noise & white horizontal tracking streaks
  float snow = hash12(floor(vUv * resolution * vec2(0.65, 0.85)) + tStep * 29.1);
  float streak = step(0.92 - 0.25 * barBand, hash12(vec2(floor(vUv.x * 28.0), floor(vUv.y * resolution.y * 0.5) + tStep * 11.0)));
  float staticMix = clamp((snow * (0.14 * blueMix + 0.35 * burst) + barBand * (0.45 + 0.5 * streak)) * sAmt * env, 0.0, 0.9);
  col = mix(col, vec3(0.82 + 0.18 * snow), staticMix);

  // Crisp VCR 'PLAY ▶' OSD overlay (jittered very slightly during tracking bursts)
  vec2 osdUv = clamp(vUv + vec2(hJitter * 0.25, 0.0), 0.0, 1.0);
  vec4 osd = texture2D(osdTex, osdUv);
  col = mix(col, osd.rgb, osd.a * osdAlpha);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const LOGO_PASS = /* glsl */ `
float easeOutCubic(float t) { float u = 1.0 - clamp(t, 0.0, 1.0); return 1.0 - u * u * u; }
float easeInCubic(float t) { float u = clamp(t, 0.0, 1.0); return u * u * u; }
float easeOutBack(float t) {
  float c1 = 1.70158; float c3 = c1 + 1.0; float u = clamp(t, 0.0, 1.0) - 1.0;
  return 1.0 + c3 * u * u * u + c1 * u * u;
}
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
  vec2 perp = vec2(-d.y, d.x);
  vec2 ap = aspectUv(vUv, ratio);

  // Coordinate along wipe direction with dynamic slant
  float slant = dot(ap, perp) * 0.22;
  float maxProj = abs(d.x) * 0.5 * ratio + abs(d.y) * 0.5 + abs(perp.x) * 0.5 * ratio * 0.22 + abs(perp.y) * 0.5 * 0.22 + 0.06;
  float proj = (dot(ap, d) + slant) / (2.0 * maxProj) + 0.5; // 0..1 across screen

  // Leading accent stripe + main colour panel enter (0..0.38), hold (0.38..0.62), exit (0.62..1.0)
  float enterAcc = easeOutCubic(clamp(p / 0.30, 0.0, 1.0));
  float enterMain = easeOutCubic(clamp((p - 0.05) / 0.31, 0.0, 1.0));
  float exitMain = easeInCubic(clamp((p - 0.64) / 0.31, 0.0, 1.0));
  float exitAcc = easeInCubic(clamp((p - 0.70) / 0.30, 0.0, 1.0));

  float px = 1.5 / max(resolution.y, 1.0);
  float inAcc = smoothstep(exitAcc - px, exitAcc + px, proj) * (1.0 - smoothstep(enterAcc - px, enterAcc + px, proj));
  float inMain = smoothstep(exitMain - px, exitMain + px, proj) * (1.0 - smoothstep(enterMain - px, enterMain + px, proj));

  // Cut from A to B happens invisibly underneath the main panel at p = 0.5
  vec3 base = p < 0.5 ? texture2D(from, vUv).rgb : texture2D(to, vUv).rgb;
  vec3 col = mix(base, accent, inAcc);

  // Main brand panel with decorative geometric shapes inside it
  vec3 panel = color * (0.94 + 0.1 * (0.5 - ap.y));
  float shapePhase = smoothstep(0.14, 0.36, p) * (1.0 - smoothstep(0.64, 0.84, p));
  if (inMain > 0.001 && shapePhase > 0.001) {
    float drift = (p - 0.5) * 0.22;
    // Floating accent rings, diagonal pills, and graphic dots
    vec2 c1 = ap - vec2(-0.56 * ratio * 0.5 + drift, 0.28);
    float ring = 1.0 - smoothstep(0.012, 0.012 + px, abs(sdCircle(c1, 0.14 * shapePhase)));
    vec2 c2 = ap - vec2(0.58 * ratio * 0.5 - drift, -0.27);
    float dotC = 1.0 - smoothstep(-px, px, sdCircle(c2, 0.11 * shapePhase));
    vec2 b1 = rot2(0.45) * (ap - vec2(0.42 * ratio * 0.5 + drift * 0.6, 0.30));
    float bar1 = 1.0 - smoothstep(-px, px, sdBox(b1, vec2(0.16 * shapePhase, 0.022)) - 0.01);
    vec2 b2 = rot2(0.45) * (ap - vec2(-0.44 * ratio * 0.5 - drift * 0.6, -0.31));
    float bar2 = 1.0 - smoothstep(-px, px, sdBox(b2, vec2(0.14 * shapePhase, 0.018)) - 0.01);
    float sMask = clamp(max(max(ring * 0.75, dotC * 0.45), max(bar1, bar2) * 0.65), 0.0, 1.0);
    panel = mix(panel, accent, sMask);
    // Crisp dark subtle accent outline strip on panel edge
    float edgeStripe = smoothstep(0.035, 0.0, abs(proj - enterMain)) + smoothstep(0.035, 0.0, abs(proj - exitMain));
    panel = mix(panel, accent, clamp(edgeStripe * 0.35, 0.0, 0.5));
  }
  col = mix(col, panel, inMain);

  // Brand text scales in with punchy overshoot (0.16..0.38), breathes (0.38..0.64), zips out (0.64..0.82)
  float textScale = 0.0;
  float textAlpha = 0.0;
  if (p > 0.15 && p < 0.84) {
    if (p < 0.38) {
      float u = (p - 0.15) / 0.23;
      textScale = mix(0.35, 1.0, easeOutBack(u));
      textAlpha = smoothstep(0.0, 0.25, u);
    } else if (p < 0.64) {
      float u = (p - 0.38) / 0.26;
      textScale = mix(1.0, 1.06, u);
      textAlpha = 1.0;
    } else {
      float u = (p - 0.64) / 0.20;
      textScale = mix(1.06, 0.3, easeInCubic(u));
      textAlpha = 1.0 - smoothstep(0.55, 1.0, u);
    }
  }
  if (textAlpha > 0.001 && inMain > 0.001) {
    vec2 tUv = 0.5 + (vUv - 0.5) / max(textScale, 0.05);
    vec2 shUv = tUv + vec2(-0.008, 0.014);
    float sh = inside(shUv) ? texture2D(textTex, shUv).a : 0.0;
    float tx = inside(tUv) ? texture2D(textTex, tUv).a : 0.0;
    col = mix(col, color * 0.25, sh * 0.55 * textAlpha * inMain);
    col = mix(col, text_color, tx * textAlpha * inMain);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export const transitions = [
  {
    name: 'ink',
    aliases: { 'ink-blot': {}, 'ink-bleed': {}, 'ink-spread': {}, 'ink-drop': {} },
    describe: 'Organic ink blots spread with fractal fbm bleeding edges to cover the cut, then recede to reveal B (options: color, drops, bleed, seed).',
    duration: 0.9,
    ease: 'linear',
    options: { color: '#0d0d14', drops: 5, bleed: 0.35, seed: 1 },
    glsl: /* glsl */ `
float blotField(vec2 p, float cnt, float sd) {
  float dMin = 9.0;
  for (int i = 0; i < 9; i++) {
    if (float(i) >= cnt) break;
    vec2 r = hash22(vec2(float(i) * 13.7 + sd * 3.1, float(i) * 7.3 + sd * 11.7));
    vec2 c = vec2((r.x - 0.5) * ratio * 0.82, (r.y - 0.5) * 0.78);
    float lag = hash11(float(i) * 5.9 + sd) * 0.22;
    dMin = min(dMin, length(p - c) + lag);
  }
  return dMin;
}
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  vec2 ap = aspectUv(uv, ratio);
  float cnt = clamp(drops, 1.0, 9.0);
  float bl = clamp(bleed, 0.05, 0.75);

  // Domain-warped fractal paper bleed
  vec2 warp = vec2(fbm(ap * 4.2 + seed * 3.1), fbm(ap * 4.2 + vec2(5.2, 1.3) + seed * 2.7)) - 0.5;
  float fine = fbm(ap * 14.0 + warp * 2.2) - 0.5;
  float maxD = 0.62 + 0.52 / sqrt(cnt) + bl * 0.25;

  // Phase 1 (0..0.48): ink expands from drops to cover frame; Phase 2 (0.52..1): ink recedes organically
  float inP = smoothstep(0.0, 0.48, p);
  float outP = smoothstep(0.52, 1.0, p);

  float fIn = blotField(ap + warp * bl * 0.55, cnt, seed) + fine * bl * 0.42;
  float fOut = blotField(ap + warp * bl * 0.55, cnt, seed + 19.4) + fine * bl * 0.42;

  float edgeW = 0.035;
  float rIn = mix(-0.14, maxD, inP * inP * (2.0 - inP));
  float rOut = mix(-0.14, maxD, outP * outP * (2.0 - outP));
  float covIn = 1.0 - smoothstep(rIn - edgeW, rIn + edgeW, fIn);
  float covOut = smoothstep(rOut - edgeW, rOut + edgeW, fOut);
  float inkMask = clamp(covIn * covOut, 0.0, 1.0);

  // Cut from A to B underneath the opaque ink at p = 0.5
  vec3 base = p < 0.5 ? getFromColor(uv).rgb : getToColor(uv).rgb;

  // Subtle wet-paper pigment variation that stays faithful to any ink color (including white)
  float rim = 4.0 * inkMask * (1.0 - inkMask);
  float paperTex = fbm(ap * 18.0 + seed);
  vec3 inkCol = mix(color * (0.91 + 0.14 * paperTex), color * 0.82, rim * 0.55);
  // Darken underlying image slightly just at the wet soaking edge
  vec3 soaked = mix(base, base * 0.82, rim * 0.35);

  return vec4(mix(soaked, clamp(inkCol, 0.0, 1.0), inkMask), 1.0);
}`,
  },
  {
    name: 'brush',
    aliases: { 'paint-brush': {}, 'brush-stroke': {}, 'paint-wipe': {} },
    describe: 'Thick paint brush strokes sweep across in staggered overlapping bands with dry-bristle texture to cover the cut, then sweep off to reveal B (options: color, bands, direction, bristles).',
    duration: 0.85,
    ease: 'linear',
    options: { color: '#e63946', bands: 4, direction: 'right', bristles: 0.7 },
    glsl: /* glsl */ `
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
  vec2 perp = vec2(-d.y, d.x);
  vec2 ap = aspectUv(uv, ratio);
  float spanX = abs(d.x) * ratio + abs(d.y);
  float spanY = abs(perp.x) * ratio + abs(perp.y);
  // Coordinates aligned with brush stroke: along in 0..1, across in 0..1
  float along = dot(ap, d) / max(spanX, 0.5) + 0.5;
  float across = dot(ap, perp) / max(spanY, 0.5) + 0.5;

  float n = clamp(floor(bands + 0.5), 2.0, 8.0);
  float br = clamp(bristles, 0.0, 1.2);
  float paintAlpha = 0.0;
  float ridgeSum = 0.0;
  float shadowSum = 0.0;

  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float centerY = (fi + 0.5) / n + (hash11(fi * 7.13) - 0.5) * (0.16 / n);
    float halfH = 0.88 / n;
    // Slight organic brush wobble along the stroke
    float wobble = (snoise(vec2(along * 3.5, fi * 4.7)) * 0.032);
    float dy = abs(across + wobble - centerY);

    // Alternating stroke direction per band gives lively hand-painted coverage
    float dirSign = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    float coord = dirSign > 0.0 ? along : 1.0 - along;

    // Staggered enter (0..0.48) and exit (0.52..1.0)
    float stag = (fi / max(n - 1.0, 1.0)) * 0.16;
    float tIn = clamp((p - stag) / 0.30, 0.0, 1.0);
    tIn = tIn * tIn * (3.0 - 2.0 * tIn);
    float tOut = clamp((p - 0.52 - stag) / 0.30, 0.0, 1.0);
    tOut = tOut * tOut * (3.0 - 2.0 * tOut);

    // High-frequency bristles stretched along stroke axis
    float bristle = fbm(vec2(coord * 2.8, (across + fi * 1.7) * 58.0));
    float tipNoise = (bristle - 0.5) * 0.24 * br;
    float edgeNoise = (bristle - 0.5) * (0.28 / n) * br;

    float head = mix(-0.18, 1.22, tIn) + tipNoise;
    float tail = mix(-0.22, 1.18, tOut) + tipNoise;

    float inStrokeX = smoothstep(tail - 0.035, tail + 0.035, coord) * (1.0 - smoothstep(head - 0.035, head + 0.035, coord));
    float inStrokeY = 1.0 - smoothstep(halfH - 0.02 + edgeNoise, halfH + 0.025 + edgeNoise, dy);
    float stroke = inStrokeX * inStrokeY;

    // Shadow slightly below each paint band
    float shY = 1.0 - smoothstep(halfH + 0.01, halfH + 0.055, abs(across + wobble - (centerY - 0.018)));
    shadowSum = max(shadowSum, inStrokeX * shY * (1.0 - stroke) * 0.32);

    if (stroke > 0.001) {
      float ridge = fbm(vec2(coord * 4.0 + fi, across * 85.0));
      paintAlpha = max(paintAlpha, stroke);
      ridgeSum = mix(ridgeSum, ridge, stroke);
    }
  }

  vec3 base = p < 0.5 ? getFromColor(uv).rgb : getToColor(uv).rgb;
  base *= (1.0 - shadowSum);
  vec3 paintCol = color * (0.86 + 0.24 * ridgeSum);
  return vec4(mix(base, clamp(paintCol, 0.0, 1.0), clamp(paintAlpha, 0.0, 1.0)), 1.0);
}`,
  },
  {
    name: 'smoke',
    aliases: { 'smoke-wipe': {}, 'cloud-wipe': {}, 'mist-wipe': {} },
    describe: 'Billowing volumetric smoke cloud rolls across the frame along direction, hiding the cut inside its dense core before clearing to B (options: color, direction, density, turbulence).',
    duration: 1.0,
    ease: 'linear',
    options: { color: '#d8dee9', direction: 'right', density: 1.0, turbulence: 1.0 },
    glsl: /* glsl */ `
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
  vec2 ap = aspectUv(uv, ratio);
  float span = abs(d.x) * ratio + abs(d.y);
  float along = dot(ap, d) / max(span, 0.5) + 0.5;

  float turb = clamp(turbulence, 0.2, 2.2);
  // Scrolling domain-warped billowing puffs
  vec2 flow = -d * p * 1.45;
  vec2 q = ap * (2.6 * turb) + flow;
  vec2 warp = vec2(fbm(q + vec2(1.7, 9.2)), fbm(q + vec2(8.3, 2.8))) - 0.5;
  float billow1 = fbm(q + warp * 1.6 + vec2(0.0, p * 0.4));
  float billow2 = fbm(ap * (5.5 * turb) + flow * 1.6 - warp * 1.1);
  float cloud = billow1 * 0.65 + billow2 * 0.35;

  // Smoke wall sweeps from -0.55 to 1.55 so endpoints are completely clear
  float front = mix(-0.52, 1.52, p);
  float dist = along - front + (cloud - 0.5) * 0.44;
  // Thick opaque core centered at dist = 0, soft wisps ahead & trailing behind
  float wall = exp(-pow(dist / 0.30, 2.0));
  float wisp = smoothstep(0.18, 0.82, cloud + wall * 0.55) * exp(-pow(dist / 0.48, 2.0));
  float env = smoothstep(0.0, 0.08, p) * smoothstep(1.0, 0.92, p);
  float smokeAlpha = clamp((wall * 1.15 + wisp * 0.45) * clamp(density, 0.3, 1.5) * env, 0.0, 1.0);

  // Underlying A->B wipe occurs right inside the thickest core of the smoke wall
  float cutMask = 1.0 - smoothstep(-0.16, 0.16, dist);
  vec3 base = mix(getFromColor(uv).rgb, getToColor(uv).rgb, cutMask);

  // Directional self-shadowing across the smoke puffs for 3D billowing depth
  float lightSample = fbm(q + warp * 1.6 + vec2(-0.18, 0.22));
  float shade = clamp(0.66 + 0.52 * (billow1 - lightSample) + 0.18 * billow2, 0.45, 1.18);
  vec3 smokeCol = clamp(color * shade, 0.0, 1.0);

  return vec4(mix(base, smokeCol, smokeAlpha), 1.0);
}`,
  },
  {
    name: 'paper-burn',
    aliases: { burn: {}, 'fire-burn': {}, 'burn-away': {}, 'flame-wipe': {}, scorch: {} },
    describe: 'Paper burning away: a ragged glowing orange ember front with a charred rim eats through A to reveal B (options: style edge|center|holes, edge_color, direction, origin, roughness).',
    duration: 1.0,
    ease: 'inOutSine',
    options: { style: 'edge', edge_color: '#ff6a00', direction: 'right', origin: [0.5, 0.5], roughness: 0.35 },
    enums: { style: ['edge', 'center', 'holes'] },
    glsl: /* glsl */ `
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  vec2 ap = aspectUv(uv, ratio);
  float rough = clamp(roughness, 0.05, 0.8);
  float n1 = fbm(ap * 5.2 + vec2(2.1, 4.7));
  float n2 = fbm(ap * 15.0 + vec2(time * 0.4, -time * 0.3));
  float jag = (n1 - 0.5) * rough + (n2 - 0.5) * rough * 0.28;

  float field = 0.0;
  if (style < 0.5) {
    // 'edge': burns across along direction
    vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
    float span = abs(d.x) * ratio + abs(d.y);
    field = dot(ap, d) / max(span, 0.5) + 0.5 + jag;
  } else if (style < 1.5) {
    // 'center': ignites from origin outward
    vec2 orig = vec2((origin.x - 0.5) * ratio, origin.y - 0.5);
    float maxR = length(vec2(max(origin.x, 1.0 - origin.x) * ratio, max(origin.y, 1.0 - origin.y)));
    field = length(ap - orig) / max(maxR, 0.25) + jag;
  } else {
    // 'holes': multiple ember holes ignite and expand
    float dMin = 9.0;
    for (int i = 0; i < 6; i++) {
      vec2 r = hash22(vec2(float(i) * 9.7 + 1.3, float(i) * 4.1 + 5.7));
      vec2 c = vec2((r.x - 0.5) * ratio * 0.85, (r.y - 0.5) * 0.82);
      dMin = min(dMin, length(ap - c) / (0.48 * ratio) + hash11(float(i) * 3.7) * 0.18);
    }
    field = clamp(dMin, 0.0, 1.2) + jag;
  }

  float emberW = 0.044;
  float charW = 0.115;
  float thresh = mix(-charW - rough * 0.36 - 0.02, 1.06 + rough * 0.38 + 0.04, p);
  float dist = field - thresh;

  vec3 cA = getFromColor(uv).rgb;
  vec3 cB = getToColor(uv).rgb;

  // Already burned away -> reveal B with subtle scorched paper drop shadow right beside edge
  if (dist < 0.0) {
    float sh = exp(dist * 24.0) * 0.42 * smoothstep(1.0, 0.92, p);
    return vec4(cB * (1.0 - sh), 1.0);
  }

  // Charred paper darkening eating into A ahead of the flame
  float charAmt = 1.0 - smoothstep(emberW * 0.6, charW, dist);
  float heatTint = 1.0 - smoothstep(charW * 0.5, charW * 1.7, dist);
  vec3 scorchedA = mix(cA, cA * vec3(0.72, 0.52, 0.32), heatTint * 0.55);
  scorchedA = mix(scorchedA, vec3(0.06, 0.03, 0.02), clamp(charAmt * 0.92, 0.0, 0.95));

  // Incandescent flickering ember band right along dist = 0..emberW
  float flicker = 0.75 + 0.5 * n2;
  float emberT = 1.0 - smoothstep(0.0, emberW, dist);
  float core = 1.0 - smoothstep(0.0, emberW * 0.35, dist);
  vec3 flame = mix(edge_color * 0.85, vec3(1.0, 0.96, 0.72), clamp(core * 1.15, 0.0, 1.0)) * flicker;

  vec3 outCol = mix(scorchedA, clamp(flame, 0.0, 1.0), clamp(emberT * 1.15, 0.0, 1.0));
  // Smooth anti-aliased edge right at dist = 0
  float edgeAA = smoothstep(0.0, 0.008, dist);
  return vec4(mix(cB, outCol, edgeAA), 1.0);
}`,
  },
  {
    name: 'paint-drip',
    aliases: { drip: {}, 'liquid-fill': {}, 'liquid-drip': {}, slime: {} },
    describe: 'Glossy liquid paint pours down from the top with rounded hanging drips to cover the cut, then drains off the bottom to reveal B (options: color, drips, wobble, gloss).',
    duration: 0.95,
    ease: 'linear',
    options: { color: '#2ec4b6', drips: 7, wobble: 0.35, gloss: 0.55 },
    glsl: /* glsl */ `
float dripWave(float x, float n, float wob, float sd) {
  float a = sin(x * PI * n + sd) * 0.5 + 0.5;
  float b = sin(x * PI * (n * 1.63) + sd * 2.3) * 0.5 + 0.5;
  float c = snoise(vec2(x * n * 0.9, sd)) * 0.5 + 0.5;
  // Sharper bulbous hanging fingers
  float finger = pow(a, 1.4) * 0.55 + pow(b, 1.8) * 0.3 + c * 0.15;
  return finger * wob;
}
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  float n = clamp(drips, 2.0, 16.0);
  float wob = clamp(wobble, 0.05, 0.65);

  // Phase 1 (0..0.5): paint pours from y=1 down past y=0; Phase 2 (0.5..1): top edge drains downward off screen
  float pIn = smoothstep(0.0, 0.48, p);
  float pOut = smoothstep(0.52, 1.0, p);

  float wIn = dripWave(uv.x, n, wob, 1.7);
  float wOut = dripWave(uv.x, n * 0.85, wob * 0.85, 6.4);

  // Leading front moves from 1.04 + wob down to -0.06
  float frontY = mix(1.04 + wob, -0.08, pIn) - wIn * (1.0 - 0.5 * pIn);
  // Trailing top edge drains from 1.06 + wob down to -0.06
  float backY = mix(1.06 + wob, -0.08, pOut) - wOut * (0.35 + 0.65 * pOut);

  float px = 2.0 / max(resolution.y, 1.0);
  float belowBack = 1.0 - smoothstep(backY - px, backY + px, uv.y);
  float aboveFront = smoothstep(frontY - px, frontY + px, uv.y);
  float mask = clamp(belowBack * aboveFront, 0.0, 1.0);

  vec3 base = p < 0.5 ? getFromColor(uv).rgb : getToColor(uv).rgb;
  // Soft contact shadow directly under the hanging paint bulbs
  float sh = (1.0 - smoothstep(0.0, 0.045, frontY - uv.y)) * step(uv.y, frontY) * belowBack * 0.35;
  base *= (1.0 - sh);

  // Glossy bulbous liquid shading + rim specular highlights near the rounded drip tips
  float eps = 0.008;
  float dx = dripWave(uv.x + eps, n, wob, 1.7) - dripWave(uv.x - eps, n, wob, 1.7);
  float distTip = max(0.0, uv.y - frontY);
  float bulb = exp(-distTip * 18.0);
  float spec = pow(clamp(1.0 - abs(dx * 5.0 - 0.35), 0.0, 1.0), 6.0) * bulb * clamp(gloss, 0.0, 1.5);
  float sheen = smoothstep(0.015, 0.045, distTip) * (1.0 - smoothstep(0.045, 0.11, distTip)) * clamp(gloss, 0.0, 1.5) * 0.35;
  vec3 liqCol = color * (0.9 + 0.12 * (uv.y - 0.5)) + vec3(1.0) * (spec * 0.55 + sheen);

  return vec4(mix(base, clamp(liqCol, 0.0, 1.0), mask), 1.0);
}`,
  },
  {
    name: 'paper-tear',
    aliases: { tear: {}, rip: {}, 'paper-rip': {} },
    describe: 'A is torn in two along a jagged line with ragged paper fibre edges and drop shadows as the halves pull apart to reveal B (options: direction, paper_color, jagged, angle).',
    duration: 0.85,
    ease: 'inOutSine',
    options: { direction: 'right', paper_color: '#f2ece1', jagged: 0.5, angle: 0 },
    glsl: /* glsl */ `
float tearProfile(float y, float jag) {
  float n = snoise(vec2(y * 7.5, 2.3)) * 0.55
          + snoise(vec2(y * 21.0, 7.1)) * 0.28
          + snoise(vec2(y * 52.0, 13.7)) * 0.17;
  return n * 0.048 * jag;
}
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  float jag = clamp(jagged, 0.1, 1.5);
  vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
  float baseAng = atan(d.y, d.x) + angle * PI / 180.0;
  vec2 sepDir = vec2(cos(baseAng), sin(baseAng)); // direction the two halves pull apart
  vec2 tearAxis = vec2(-sepDir.y, sepDir.x);

  float sep = smoothstep(0.02, 1.0, p);
  float maxHalf = abs(sepDir.x) * 0.5 * ratio + abs(sepDir.y) * 0.5 + 0.24;
  float shift = pow(sep, 1.25) * maxHalf * 1.15;
  float tilt = sep * 0.15;

  vec2 ap = aspectUv(uv, ratio);
  vec3 col = getToColor(uv).rgb;
  float px = 1.6 / max(resolution.y, 1.0);

  // Render shadow first, then both torn paper halves (left/negative half and right/positive half)
  for (int side = -1; side <= 1; side += 2) {
    float s = float(side);
    // Inverse rigid motion of this torn paper sheet
    vec2 pivot = sepDir * (s * maxHalf * 0.65);
    vec2 shifted = ap - sepDir * (s * shift);
    vec2 localP = pivot + rot2(-s * tilt) * (shifted - pivot);
    vec2 srcUv = vec2(localP.x / max(ratio, 1e-4) + 0.5, localP.y + 0.5);

    float alongTear = dot(localP, tearAxis);
    float acrossTear = dot(localP, sepDir) * s; // > 0 is inside this paper half
    float jagLine = tearProfile(alongTear, jag) * s;
    float fibreWidth = (0.014 + 0.016 * fbm(vec2(alongTear * 32.0, s * 5.0))) * (0.4 + 0.6 * jag) * smoothstep(0.0, 0.12, p);

    // Paper sheet bounds (within original A rectangle + jagged torn inner boundary)
    float dOuter = sdBox(localP, vec2(0.5 * ratio, 0.5));
    float dPaper = max(dOuter, jagLine - fibreWidth - acrossTear);
    float dInk = max(dOuter, jagLine - acrossTear);

    // Drop shadow cast by this paper sheet onto B
    vec2 shP = ap - vec2(0.018, -0.022) * smoothstep(0.0, 0.25, p) - sepDir * (s * shift);
    vec2 shLocal = pivot + rot2(-s * tilt) * (shP - pivot);
    float shAcross = dot(shLocal, sepDir) * s;
    float shAlong = dot(shLocal, tearAxis);
    float dSh = max(sdBox(shLocal, vec2(0.5 * ratio, 0.5)), tearProfile(shAlong, jag) * s - fibreWidth - shAcross);
    float shadow = (1.0 - smoothstep(-0.005, 0.055, dSh)) * 0.45 * smoothstep(0.0, 0.15, p);
    col *= (1.0 - shadow);

    float paperMask = 1.0 - smoothstep(-px, px, dPaper);
    if (paperMask > 0.001) {
      float inkMask = 1.0 - smoothstep(-px, px, dInk);
      float fibTex = 0.88 + 0.18 * fbm(localP * 45.0);
      vec3 fibreCol = clamp(paper_color * fibTex, 0.0, 1.0);
      vec3 imgCol = getFromColor(clamp(srcUv, 0.0, 1.0)).rgb;
      // Subtle edge highlight along the freshly torn crease
      float curl = exp(-max(0.0, acrossTear - jagLine) * 14.0) * 0.1 * smoothstep(0.0, 0.2, p);
      vec3 sheetCol = mix(fibreCol, clamp(imgCol + curl, 0.0, 1.0), inkMask);
      col = mix(col, sheetCol, paperMask);
    }
  }
  return vec4(col, 1.0);
}`,
  },
  {
    name: 'tape-rip',
    aliases: { 'tape-strip': {}, 'duct-tape': {}, 'masking-tape': { color: '#e6d8ad' } },
    describe: 'Overlapping adhesive tape strips slap rapidly across the frame with woven texture and jagged torn ends to cover the cut, then rip off to reveal B (options: color, strips, angle, weave).',
    duration: 0.85,
    ease: 'linear',
    options: { color: '#c8cdd4', strips: 4, angle: -10, weave: 0.6 },
    glsl: /* glsl */ `
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  vec2 ap = aspectUv(uv, ratio);
  float n = clamp(floor(strips + 0.5), 2.0, 8.0);
  float baseAng = angle * PI / 180.0;
  float wAmt = clamp(weave, 0.0, 1.2);
  float px = 1.6 / max(resolution.y, 1.0);

  vec3 col = p < 0.5 ? getFromColor(uv).rgb : getToColor(uv).rgb;

  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float jitterAng = (hash11(fi * 9.3 + 2.1) - 0.5) * 0.16;
    vec2 lp = rot2(-(baseAng + jitterAng)) * ap;
    float halfW = 0.5 * ratio * 1.35 + 0.22;
    float bandY = ((fi + 0.5) / n - 0.5) * 1.12;
    float halfH = 0.82 / n;

    // Alternating slap/rip direction per strip
    float dirSign = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    float x = lp.x * dirSign;

    float stag = (fi / max(n - 1.0, 1.0)) * 0.20;
    float tIn = clamp((p - stag) / 0.24, 0.0, 1.0);
    tIn = 1.0 - (1.0 - tIn) * (1.0 - tIn) * (1.0 - tIn); // snappy outCubic slap
    float tOut = clamp((p - 0.52 - stag) / 0.26, 0.0, 1.0);
    tOut = tOut * tOut; // accelerating rip off

    // Jagged serrated torn tape ends
    float saw = abs(fract((lp.y - bandY) * 28.0 + fi * 1.7) - 0.5) * 0.045 + snoise(vec2(lp.y * 40.0, fi * 3.1)) * 0.018;
    float head = mix(-halfW - 0.12, halfW + 0.12, tIn) + saw;
    float tail = mix(-halfW - 0.14, halfW + 0.14, tOut) + saw;

    float dy = abs(lp.y - bandY);
    float inY = 1.0 - smoothstep(halfH - px, halfH + px, dy);
    float inX = smoothstep(tail - px, tail + px, x) * (1.0 - smoothstep(head - px, head + px, x));
    float stripMask = inX * inY;

    // Contact drop shadow beneath each overlapping strip
    float shY = 1.0 - smoothstep(halfH - 0.005, halfH + 0.032, abs(lp.y - (bandY - 0.014)));
    float shMask = inX * shY * (1.0 - stripMask);
    col *= (1.0 - shMask * 0.34);

    if (stripMask > 0.001) {
      // Woven duct/masking tape cloth mesh + glossy lengthwise highlight
      float meshX = sin(lp.x * 180.0) * 0.5 + 0.5;
      float meshY = sin((lp.y - bandY) * 210.0) * 0.5 + 0.5;
      float cloth = ((meshX * 0.5 + meshY * 0.5) - 0.5) * 0.09 * wAmt;
      float gloss = exp(-pow(((lp.y - bandY) / max(halfH, 0.05)) - 0.25, 2.0) * 6.0) * 0.11;
      float edgeBevel = smoothstep(halfH * 0.72, halfH, dy) * 0.08;
      // Bright curled adhesive highlight right at the peeling edge during rip-off
      float peelCrease = tOut > 0.01 && tOut < 0.99 ? exp(-max(0.0, x - tail) * 24.0) * 0.24 : 0.0;
      vec3 stripCol = color * (0.94 + 0.12 * hash11(fi * 4.7) + cloth - edgeBevel) + vec3(gloss + peelCrease);
      col = mix(col, clamp(stripCol, 0.0, 1.0), stripMask);
    }
  }
  return vec4(col, 1.0);
}`,
  },
  {
    name: 'leader',
    aliases: { 'film-leader': {}, countdown: {}, 'academy-leader': {} },
    describe: 'Vintage film-leader countdown (3-2-1) with concentric rings, 360-degree radar sweep arm, vertical scratches, and film-gate splices from A and into B (options: count, color, accent, scratches).',
    duration: 1.2,
    ease: 'linear',
    options: { count: 3, color: '#d8d2c0', accent: '#1e1c18', scratches: 0.7 },
    create(T) {
      const n = Math.max(1, Math.min(5, Math.round(Number(T.options.count ?? 3))));
      const digits = [];
      for (let k = n; k >= 1; k--) {
        digits.push(T.text(String(k), { color: '#ffffff', px: Math.round(T.height * 0.44), fit: 0.4 }));
      }
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }

          const active = Math.max(0, Math.min(0.9999, (p - 0.06) / 0.88));
          const scaled = active * digits.length;
          const idx = Math.min(digits.length - 1, Math.floor(scaled));
          const sweep = scaled - idx;
          const tickFlash = sweep < 0.12 ? (1.0 - sweep / 0.12) : 0.0;

          const u = t.uniforms();
          t.pass(LEADER_PASS, {
            from: t.from, to: t.to, digitTex: digits[idx].texture,
            progress: p, ratio: t.ratio, resolution: [t.width, t.height],
            sweep, tickFlash,
            color: u.color || [0.85, 0.82, 0.75],
            accent: u.accent || [0.12, 0.11, 0.09],
            scratches: Number(t.options.scratches ?? 0.7),
          }, t.out);
        },
        dispose() {
          for (const d of digits) d.texture.dispose();
        },
      };
    },
  },
  {
    name: 'polaroid',
    aliases: { 'polaroid-drop': {}, 'instant-photo': {}, snapshot: {} },
    describe: 'B drops in over A as a tilted Polaroid photo with a white border, camera flash, and drop shadow, then straightens and expands to fill the frame (options: border_color, angle, flash, caption).',
    duration: 1.0,
    ease: 'linear',
    options: { border_color: '#f8f6f0', angle: -9, flash: 0.5, caption: '' },
    create(T) {
      const capStr = String(T.options.caption || '').trim();
      let capTex = null;
      if (capStr) {
        const cw = Math.max(256, T.width);
        const ch = Math.max(48, Math.round(T.height * 0.22));
        const c = document.createElement('canvas'); c.width = cw; c.height = ch;
        const g = c.getContext('2d');
        let px = Math.round(ch * 0.54);
        const mkFont = (s) => `600 ${Math.round(s)}px "Comic Sans MS", "Segoe Print", "Segoe UI", sans-serif`;
        g.font = mkFont(px);
        while (px > 10 && g.measureText(capStr).width > cw * 0.84) { px *= 0.92; g.font = mkFont(px); }
        g.fillStyle = '#25262b'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(capStr, cw / 2, ch * 0.52);
        capTex = new T.THREE.CanvasTexture(c);
        capTex.colorSpace = T.THREE.NoColorSpace;
        capTex.needsUpdate = true;
      }
      // 1x1 clear fallback texture so uniform layout is constant
      const blank = T.dataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, { nearest: true });
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          t.pass(POLAROID_PASS, {
            from: t.from, to: t.to,
            captionTex: capTex || blank,
            hasCaption: capTex ? 1.0 : 0.0,
            progress: p, ratio: t.ratio, resolution: [t.width, t.height],
            border_color: u.border_color || [0.97, 0.96, 0.94],
            angle: Number(t.options.angle ?? -9),
            flash: Number(t.options.flash ?? 0.5),
          }, t.out);
        },
        dispose() {
          capTex?.dispose();
          blank.dispose();
        },
      };
    },
  },
  {
    name: 'vhs-osd',
    aliases: { 'vhs-play': {}, osd: {}, 'tape-play': {}, 'blue-screen': {} },
    describe: 'VHS on-screen-display stinger: tracking noise bursts into a classic VCR blue screen with "PLAY ▶" text, scanlines, and static before snapping into B (options: text, color, text_color, static_noise).',
    duration: 0.85,
    ease: 'linear',
    options: { text: 'PLAY \u25B6', color: '#1432c8', text_color: '#f2f5ff', static_noise: 0.65 },
    create(T) {
      const c = document.createElement('canvas');
      c.width = T.width;
      c.height = T.height;
      const g = c.getContext('2d');
      const label = String(T.options.text ?? 'PLAY \u25B6');
      const textCol = String(T.options.text_color || '#f2f5ff');
      const px = Math.max(16, Math.round(T.height * 0.11));
      const padX = Math.round(T.width * 0.08);
      const padY = Math.round(T.height * 0.11);
      g.font = `700 ${px}px "Consolas", "Courier New", monospace`;
      g.textBaseline = 'top';
      g.textAlign = 'left';
      // Classic blocky VCR OSD shadow + crisp foreground glyph
      const sh = Math.max(2, Math.round(px * 0.1));
      g.fillStyle = 'rgba(0, 0, 0, 0.85)';
      g.fillText(label, padX + sh, padY + sh);
      g.fillStyle = textCol;
      g.fillText(label, padX, padY);

      // Authentic small SP indicator & tape counter
      const sm = Math.max(12, Math.round(T.height * 0.068));
      g.font = `700 ${sm}px "Consolas", "Courier New", monospace`;
      g.textAlign = 'right';
      g.fillStyle = 'rgba(0, 0, 0, 0.85)';
      g.fillText('SP', T.width - padX + sh, padY + sh);
      g.fillStyle = textCol;
      g.fillText('SP', T.width - padX, padY);

      g.textAlign = 'left';
      g.textBaseline = 'bottom';
      g.fillStyle = 'rgba(0, 0, 0, 0.85)';
      g.fillText('0:00:00', padX + sh, T.height - padY + sh);
      g.fillStyle = textCol;
      g.fillText('0:00:00', padX, T.height - padY);

      const osdTex = new T.THREE.CanvasTexture(c);
      osdTex.colorSpace = T.THREE.NoColorSpace;
      osdTex.needsUpdate = true;

      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          t.pass(VHS_OSD_PASS, {
            from: t.from, to: t.to, osdTex,
            progress: p, resolution: [t.width, t.height],
            color: u.color || [0.08, 0.2, 0.78],
            static_noise: Number(t.options.static_noise ?? 0.65),
          }, t.out);
        },
        dispose() {
          osdTex.dispose();
        },
      };
    },
  },
  {
    name: 'logo',
    aliases: { 'brand-stinger': {}, 'title-stinger': {}, bumper: {} },
    describe: 'Brand bumper stinger: a bold word (set text to the brand or title; none by default) punches in over a sweeping colour panel with animated geometric shapes, then clears out to B (options: text, font, color, accent, text_color, direction).',
    duration: 0.95,
    ease: 'linear',
    options: { text: '', font: '', color: '#ff3b5c', accent: '#ffd166', text_color: '#ffffff', direction: 'right' },
    probe: { text: 'LOGO' },
    create(T) {
      const label = String(T.options.text ?? '').trim();
      const rendered = label ? makeTextWithFont(T, label, { font: T.options.font, color: '#ffffff', px: Math.round(T.height * 0.34), fit: 0.76 }) : T.text('', {});
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          t.pass(LOGO_PASS, {
            from: t.from, to: t.to, textTex: rendered.texture,
            progress: p, ratio: t.ratio, resolution: [t.width, t.height],
            color: u.color || [1, 0.23, 0.36],
            accent: u.accent || [1, 0.82, 0.4],
            text_color: u.text_color || [1, 1, 1],
            direction: u.direction || [1, 0],
          }, t.out);
        },
        dispose() {
          rendered.texture.dispose();
        },
      };
    },
  },
  {
    name: 'shapes',
    aliases: { 'shape-wipe': {}, geometric: {}, 'color-blocks': { style: 'bars' }, 'diagonal-panels': { style: 'diagonal' } },
    describe: 'Geometric motion-graphics stinger: layered diagonal panels, interlocking bars, or expanding circles in a colour palette sweep across to hide the cut (options: style diagonal|bars|circles, palette sunset|neon|pastel|bold|mono or hex array, direction, count).',
    duration: 0.85,
    ease: 'linear',
    options: { style: 'diagonal', palette: 'sunset', direction: 'right', count: 4 },
    enums: { style: ['diagonal', 'bars', 'circles'] },
    uniforms(o, T) {
      return resolvePalette(o.palette, T.colour);
    },
    glsl: /* glsl */ `
vec3 pickColor(float i) {
  float k = mod(floor(i + 0.5), 4.0);
  if (k < 0.5) return c0;
  if (k < 1.5) return c1;
  if (k < 2.5) return c2;
  return c3;
}
float easeIO(float t) {
  float u = clamp(t, 0.0, 1.0);
  return u < 0.5 ? 4.0 * u * u * u : 1.0 - pow(-2.0 * u + 2.0, 3.0) / 2.0;
}
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  vec2 d = length(direction) > 1e-4 ? normalize(direction) : vec2(1.0, 0.0);
  vec2 perp = vec2(-d.y, d.x);
  vec2 ap = aspectUv(uv, ratio);
  float px = 1.6 / max(resolution.y, 1.0);
  float n = clamp(floor(count + 0.5), 2.0, 6.0);

  vec3 col = p < 0.5 ? getFromColor(uv).rgb : getToColor(uv).rgb;

  if (style < 0.5) {
    // 'diagonal': staggered slanted geometric panels sweeping across
    float slant = dot(ap, perp) * 0.35;
    float maxProj = abs(d.x) * 0.5 * ratio + abs(d.y) * 0.5 + (abs(perp.x) * 0.5 * ratio + abs(perp.y) * 0.5) * 0.35 + 0.04;
    float proj = (dot(ap, d) + slant) / (2.0 * maxProj) + 0.5;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      if (fi >= n) break;
      float stag = (fi / max(n, 1.0)) * 0.16;
      float tIn = easeIO((p - stag) / 0.36);
      float tOut = easeIO((p - 0.50 - stag) / 0.36);
      float mask = smoothstep(tOut - px, tOut + px, proj) * (1.0 - smoothstep(tIn - px, tIn + px, proj));
      float sh = (1.0 - smoothstep(0.0, 0.025, proj - tIn)) * step(tIn, proj) * step(tOut, proj) * 0.2 * smoothstep(0.0, 0.08, tIn) * (1.0 - smoothstep(0.92, 1.0, tIn));
      col *= (1.0 - sh);
      col = mix(col, pickColor(fi), mask);
    }
  } else if (style < 1.5) {
    // 'bars': alternating interlocking bars sliding in from opposite sides
    float spanX = abs(d.x) * ratio + abs(d.y);
    float spanY = abs(perp.x) * ratio + abs(perp.y);
    float along = dot(ap, d) / max(spanX, 0.5) + 0.5;
    float across = dot(ap, perp) / max(spanY, 0.5) + 0.5;
    float band = clamp(floor(across * n), 0.0, n - 1.0);
    float dirSign = mod(band, 2.0) < 0.5 ? 1.0 : -1.0;
    float coord = dirSign > 0.0 ? along : 1.0 - along;
    float stag = (band / max(n - 1.0, 1.0)) * 0.14;
    // Two layered passes per bar (accent lead + primary body)
    for (int layer = 0; layer < 2; layer++) {
      float fl = float(layer);
      float tIn = easeIO((p - stag - fl * 0.06) / 0.30);
      float tOut = easeIO((p - 0.54 - stag - fl * 0.05) / 0.30);
      float mask = smoothstep(tOut - px, tOut + px, coord) * (1.0 - smoothstep(tIn - px, tIn + px, coord));
      col = mix(col, pickColor(band + fl * 2.0), mask);
    }
  } else {
    // 'circles': staggered concentric + offset bold circles blooming across the frame
    float maxR = length(vec2(0.5 * ratio, 0.5)) + 0.35;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      if (fi >= n) break;
      vec2 ctr = i == 0 ? vec2(0.0) : (hash22(vec2(fi * 5.7, fi * 11.3)) - 0.5) * vec2(ratio * 0.45, 0.42);
      float stag = (fi / max(n, 1.0)) * 0.14;
      float rIn = easeIO((p - stag) / 0.36) * maxR;
      float rOut = easeIO((p - 0.50 - stag) / 0.36) * maxR;
      float dist = length(ap - ctr);
      float mask = (1.0 - smoothstep(rIn - px, rIn + px, dist)) * smoothstep(rOut - px, rOut + px, dist);
      col = mix(col, pickColor(fi), mask);
    }
  }

  return vec4(col, 1.0);
}`,
  },
];
