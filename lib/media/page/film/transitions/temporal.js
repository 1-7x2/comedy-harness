// Temporal buffer transitions and effects: slit-scan time-slicing (T.sceneAt), onion-skin history echoes, recursive
// Droste feedback zoom, stutter-strobe frame-hold and feedback motion trails.

const SLIT_STEP = `
uniform sampler2D acc; uniform sampler2D srcA; uniform sampler2D srcB;
uniform vec2 direction; uniform float progress; uniform float softness;
uniform float sliceIdx; uniform float maxIdx; uniform bool firstPass;
void main() {
  vec2 d = normalize(direction);
  float span = max(abs(d.x) + abs(d.y), 1e-4);
  float s = clamp(0.5 + dot(vUv - 0.5, d) / span, 0.0, 1.0);
  float e = progress * (1.0 + softness);
  float m = 1.0 - smoothstep(e - softness, e, s);
  float uA = s * maxIdx;
  float uB = (1.0 - s) * maxIdx;
  float wA = max(0.0, 1.0 - abs(uA - sliceIdx));
  float wB = max(0.0, 1.0 - abs(uB - sliceIdx));
  vec3 prev = firstPass ? vec3(0.0) : texture2D(acc, vUv).rgb;
  vec3 add = texture2D(srcA, vUv).rgb * (wA * (1.0 - m)) + texture2D(srcB, vUv).rgb * (wB * m);
  gl_FragColor = vec4(clamp(prev + add, 0.0, 1.0), 1.0);
}`;

const SAMPLE_HIST = `
vec3 sampleHist(int k, vec2 uv) {
  if (k == 0) return texture2D(h0, uv).rgb;
  if (k == 1) return texture2D(h1, uv).rgb;
  if (k == 2) return texture2D(h2, uv).rgb;
  if (k == 3) return texture2D(h3, uv).rgb;
  if (k == 4) return texture2D(h4, uv).rgb;
  if (k == 5) return texture2D(h5, uv).rgb;
  if (k == 6) return texture2D(h6, uv).rgb;
  return texture2D(h7, uv).rgb;
}`;

const ECHO_TRANS = `
uniform sampler2D from; uniform sampler2D to;
uniform sampler2D h0; uniform sampler2D h1; uniform sampler2D h2; uniform sampler2D h3;
uniform sampler2D h4; uniform sampler2D h5; uniform sampler2D h6; uniform sampler2D h7;
uniform float progress; uniform float histCount; uniform float echoes;
uniform float decay; uniform float amount; uniform float mode;
${SAMPLE_HIST}
void main() {
  vec3 a = texture2D(from, vUv).rgb;
  vec3 b = texture2D(to, vUv).rgb;
  if (progress <= 1e-4) { gl_FragColor = vec4(a, 1.0); return; }
  if (progress >= 1.0 - 1e-4) { gl_FragColor = vec4(b, 1.0); return; }
  vec3 base = mix(a, b, smoothstep(0.05, 0.95, progress));
  float n = min(clamp(echoes, 1.0, 8.0), histCount);
  float env = sin(PI * progress) * clamp(amount, 0.0, 1.0);
  if (n < 0.5 || env < 1e-4) { gl_FragColor = vec4(base, 1.0); return; }
  float d = clamp(decay, 0.05, 0.96);
  vec3 acc = vec3(0.0);
  float wSum = 0.0;
  float w = d;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= n) break;
    acc += sampleHist(i, vUv) * w;
    wSum += w;
    w *= d;
  }
  vec3 trail = acc / max(wSum, 1e-5);
  vec3 col;
  if (mode < 0.5) col = mix(base, trail, env * 0.78);
  else if (mode < 1.5) col = mix(base, 1.0 - (1.0 - base) * (1.0 - trail * 0.85), env);
  else col = mix(base, max(base, trail), env);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const DROSTE_PASS = `
uniform sampler2D from; uniform sampler2D to; uniform sampler2D prev;
uniform float progress; uniform float ratio; uniform vec2 resolution;
uniform vec2 center; uniform float scale; uniform float twist;
uniform float zoom; uniform float border; uniform vec3 color;
void main() {
  float p = clamp(progress, 0.0, 1.0);
  vec2 c = mix(center, vec2(0.5), smoothstep(0.5, 0.94, p));
  float zoomA = 1.0 + max(zoom, 0.0) * 1.45 * p;
  vec2 aUv = clamp((vUv - c) / zoomA + c, 0.0, 1.0);
  vec3 colA = texture2D(from, aUv).rgb;

  float portal = mix(0.14, 1.0, smoothstep(0.0, 0.96, p));
  float portalFade = smoothstep(0.0, 0.08, p);
  vec2 pUv = (vUv - c) / max(portal, 1e-4) + 0.5;
  vec2 px = 1.5 / max(resolution, vec2(1.0));
  float aa = max(px.x, px.y) / max(portal, 0.05);
  float dPortal = sdBox(pUv - 0.5, vec2(0.5));
  float inPortal = (1.0 - smoothstep(-aa, aa, dPortal)) * portalFade;

  vec3 colB = texture2D(to, clamp(pUv, 0.0, 1.0)).rgb;

  float sc = clamp(scale, 0.2, 0.88);
  vec2 rp = pUv - 0.5;
  rp.x *= ratio;
  rp = rot2(twist) * rp;
  rp.x /= ratio;
  vec2 fbUv = rp / sc + 0.5;
  float dFb = sdBox(fbUv - 0.5, vec2(0.5));
  float aaFb = aa / sc;
  float inFb = 1.0 - smoothstep(-aaFb, aaFb, dFb);
  float recAlpha = smoothstep(0.02, 0.14, p) * (1.0 - smoothstep(0.80, 0.98, p));
  vec3 prevCol = texture2D(prev, clamp(fbUv, 0.0, 1.0)).rgb;
  vec3 inner = mix(colB, prevCol, inFb * recAlpha);

  float bw = max(border, 0.0);
  float env = sin(PI * p);
  if (bw > 1e-4) {
    float rim1 = (1.0 - smoothstep(0.0, bw + aa, abs(dPortal))) * env * portalFade;
    float rim2 = (1.0 - smoothstep(0.0, bw / sc + aaFb, abs(dFb))) * recAlpha * inPortal;
    inner = mix(inner, color, clamp(rim2 * 0.75, 0.0, 1.0));
    colA = mix(colA, color, clamp(rim1 * 0.75, 0.0, 1.0));
  }
  vec3 col = mix(colA, inner, inPortal);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const STROBE_TRANS = `
uniform sampler2D heldA; uniform sampler2D heldB;
uniform float showB; uniform float bleed; uniform float flashAmt; uniform vec3 color;
void main() {
  vec3 a = texture2D(heldA, vUv).rgb;
  vec3 b = texture2D(heldB, vUv).rgb;
  vec3 primary = mix(a, b, showB);
  vec3 secondary = mix(b, a, showB);
  vec3 base = mix(primary, secondary, bleed);
  vec3 lin = toLinear(clamp(base, 0.0, 1.0));
  vec3 fc = toLinear(clamp(color, 0.0, 1.0));
  vec3 col;
  if (luma(color) < 0.15) {
    col = mix(base, color, clamp(flashAmt, 0.0, 1.0));
  } else {
    vec3 lit = lin + fc * flashAmt * 1.35;
    col = toSRGB(lit / (1.0 + 0.25 * lit));
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const ECHO_EFFECT = `
uniform sampler2D from;
uniform sampler2D h0; uniform sampler2D h1; uniform sampler2D h2; uniform sampler2D h3;
uniform sampler2D h4; uniform sampler2D h5; uniform sampler2D h6; uniform sampler2D h7;
uniform float histCount; uniform float echoes; uniform float decay;
uniform float amount; uniform float mode; uniform float strength;
${SAMPLE_HIST}
void main() {
  vec3 cur = texture2D(from, vUv).rgb;
  float k = clamp(amount, 0.0, 1.0) * clamp(strength, 0.0, 1.0);
  float n = min(clamp(echoes, 1.0, 8.0), histCount);
  if (k < 1e-4 || n < 0.5) { gl_FragColor = vec4(cur, 1.0); return; }
  float d = clamp(decay, 0.1, 0.98);
  vec3 acc = vec3(0.0);
  float wSum = 0.0;
  float w = d;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= n) break;
    acc += sampleHist(i, vUv) * w;
    wSum += w;
    w *= d;
  }
  vec3 trail = acc / max(wSum, 1e-5);
  vec3 col;
  if (mode < 0.5) col = mix(cur, trail, k * 0.88);
  else if (mode < 1.5) col = mix(cur, 1.0 - (1.0 - cur) * (1.0 - trail * 0.92), k);
  else col = mix(cur, max(cur, trail), k);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const STROBE_CAPTURE = `
uniform sampler2D cur; uniform sampler2D prev; uniform float smear;
void main() {
  vec3 c = texture2D(cur, vUv).rgb;
  vec3 p = texture2D(prev, vUv).rgb;
  gl_FragColor = vec4(mix(c, p, clamp(smear, 0.0, 0.85)), 1.0);
}`;

const STROBE_EFFECT = `
uniform sampler2D cur; uniform sampler2D held;
uniform float strength; uniform float flashAmt; uniform vec3 color;
void main() {
  vec3 c = texture2D(cur, vUv).rgb;
  vec3 h = texture2D(held, vUv).rgb;
  vec3 col = mix(c, h, clamp(strength, 0.0, 1.0));
  if (flashAmt > 1e-4) {
    vec3 lin = toLinear(clamp(col, 0.0, 1.0)) + toLinear(clamp(color, 0.0, 1.0)) * flashAmt;
    col = toSRGB(lin / (1.0 + 0.25 * lin));
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const TRAILS_EFFECT = `
uniform sampler2D cur; uniform sampler2D prev;
uniform float decay; uniform float mode; uniform float zoom; uniform vec2 drift;
void main() {
  vec3 c = texture2D(cur, vUv).rgb;
  vec2 pUv = (vUv - 0.5) / max(1.0 + zoom, 0.5) + 0.5 - drift;
  vec3 p = inside(pUv) ? texture2D(prev, pUv).rgb : c;
  float d = clamp(decay, 0.0, 0.98);
  vec3 col;
  if (mode < 0.5) col = mix(c, p, d);
  else if (mode < 1.5) col = max(c, p * d);
  else col = min(c, mix(vec3(1.0), p, d));
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const TRAILS_COMP = `
uniform sampler2D cur; uniform sampler2D trail; uniform float strength;
void main() {
  vec3 c = texture2D(cur, vUv).rgb;
  vec3 tr = texture2D(trail, vUv).rgb;
  gl_FragColor = vec4(mix(c, tr, clamp(strength, 0.0, 1.0)), 1.0);
}`;

function historyUniforms(t) {
  const h = t.history || [];
  const fb = t.from;
  return {
    h0: h[0] || fb, h1: h[1] || fb, h2: h[2] || fb, h3: h[3] || fb,
    h4: h[4] || fb, h5: h[5] || fb, h6: h[6] || fb, h7: h[7] || fb,
    histCount: h.length,
  };
}

export const transitions = [
  {
    name: 'slit-scan',
    aliases: {
      'slit-scan-left': { direction: 'left' },
      'slit-scan-up': { direction: 'up' },
      'slit-scan-down': { direction: 'down' },
      'time-slice': { bands: 8, softness: 0.04 },
      'rolling-shutter': { direction: 'down', spread: 0.5 },
    },
    describe: 'Slit-scan temporal smear where each row or column along direction shows a different lagged moment as A smears into B; options: direction, spread (seconds of lag), bands (2..8), softness.',
    duration: 1.0, ease: 'inOutSine',
    options: { direction: 'right', spread: 0.45, bands: 8, softness: 0.14 },
    create(T) {
      const acc = T.pingpong('acc', { float: true });
      return {
        render(t) {
          const p = t.progress;
          if (p <= 1e-4) { t.copy(t.from, t.out); return; }
          if (p >= 1 - 1e-4) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          const M = Math.max(1, Math.min(7, Math.round(Number(u.bands ?? 8)) - 1));
          const spread = Math.max(0, Number(u.spread ?? 0.45));
          const soft = Math.max(0.005, Math.min(0.8, Number(u.softness ?? 0.14)));
          const env = Math.sin(Math.PI * p);
          const span = spread * env;
          for (let k = 0; k <= M; k++) {
            const frac = k / M;
            const texA = k === 0 || span < 1e-4 ? t.from : t.sceneAt('from', -span * frac);
            const texB = k === 0 || span < 1e-4 ? t.to : t.sceneAt('to', span * frac);
            const target = k === M ? t.out : acc.write;
            t.pass(SLIT_STEP, {
              acc: k === 0 ? t.from : acc.read.texture,
              srcA: texA,
              srcB: texB,
              direction: u.direction || [1, 0],
              progress: p,
              softness: soft,
              sliceIdx: k,
              maxIdx: M,
              firstPass: k === 0,
            }, target);
            if (k < M) acc.swap();
          }
        },
        dispose() {},
      };
    },
  },
  {
    name: 'echo',
    aliases: {
      'onion-skin': {},
      'ghost-dissolve': { mode: 'screen', decay: 0.78 },
      afterimage: { decay: 0.84, echoes: 8 },
    },
    describe: 'Onion-skin temporal dissolve leaving fading ghost trails of past frames while A gives way to B; options: echoes (1..8), decay, amount, mode (blend, screen, lighten).',
    duration: 0.9, ease: 'inOutSine',
    history: 8,
    options: { echoes: 6, decay: 0.75, amount: 0.78, mode: 'blend' },
    enums: { mode: ['blend', 'screen', 'lighten'] },
    create() {
      return {
        render(t) {
          const u = t.uniforms();
          t.pass(ECHO_TRANS, {
            from: t.from,
            to: t.to,
            ...historyUniforms(t),
            progress: t.progress,
            echoes: u.echoes ?? 6,
            decay: u.decay ?? 0.75,
            amount: u.amount ?? 0.78,
            mode: u.mode ?? 0,
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'droste',
    aliases: {
      'infinite-zoom': {},
      'recursive-zoom': { twist: 0.12 },
      'droste-spiral': { twist: 0.18, scale: 0.68 },
      'tunnel-feedback': { scale: 0.72 },
    },
    describe: 'Recursive Droste feedback zoom: B opens inside A while each previous output nests scaled down inside itself and zooms in; options: center, scale, twist, zoom, border, color.',
    duration: 1.1, ease: 'inOutSine',
    options: { center: [0.5, 0.5], scale: 0.62, twist: 0.06, zoom: 0.8, border: 0.012, color: '#ffffff' },
    create(T) {
      const fb = T.pingpong('fb', { float: false });
      return {
        render(t) {
          const p = t.progress;
          if (t.first || p <= 1e-4) {
            t.copy(t.from, fb.write);
            fb.swap();
            t.copy(t.from, t.out);
            return;
          }
          if (p >= 1 - 1e-4) {
            t.copy(t.to, fb.write);
            fb.swap();
            t.copy(t.to, t.out);
            return;
          }
          const u = t.uniforms();
          t.pass(DROSTE_PASS, {
            from: t.from,
            to: t.to,
            prev: fb.read.texture,
            progress: p,
            ratio: t.ratio,
            resolution: [t.width, t.height],
            center: u.center || [0.5, 0.5],
            scale: u.scale ?? 0.62,
            twist: u.twist ?? 0.06,
            zoom: u.zoom ?? 0.8,
            border: u.border ?? 0.012,
            color: u.color || [1, 1, 1],
          }, fb.write);
          fb.swap();
          t.copy(fb.read.texture, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'strobe',
    aliases: {
      'stutter-strobe': {},
      'flash-cut': { hold: 2, flash: 0.75, flashes: 8 },
      'shutter-strobe': { hold: 3, flash: 0.35, color: '#000000' },
    },
    describe: 'Stutter-strobe cut alternating rapidly between held snapshots of A and B with beat flashes; options: hold (frames per snapshot), flashes, flash, color.',
    duration: 0.7, ease: 'linear',
    options: { hold: 3, flashes: 6, flash: 0.5, color: '#ffffff' },
    create(T) {
      const heldA = T.target('heldA', { float: false });
      const heldB = T.target('heldB', { float: false });
      return {
        render(t) {
          const u = t.uniforms();
          const holdN = Math.max(1, Math.round(Number(u.hold ?? 3)));
          if (t.first) {
            t.copy(t.from, heldA);
            t.copy(t.to, heldB);
          } else {
            if (t.frame % holdN === 0) t.copy(t.from, heldA);
            if ((t.frame + Math.floor(holdN / 2)) % holdN === 0) t.copy(t.to, heldB);
          }
          const p = t.progress;
          if (p <= 1e-4) { t.copy(t.from, t.out); return; }
          if (p >= 1 - 1e-4) { t.copy(t.to, t.out); return; }
          const beats = Math.max(2, Number(u.flashes ?? 6));
          const phase = p * beats;
          const sub = phase - Math.floor(phase);
          const showB = sub < p ? 1.0 : 0.0;
          const dEdge = Math.min(sub, 1.0 - sub, Math.abs(sub - p));
          const pulse = Math.exp(-dEdge * 10.0);
          const env = Math.sin(Math.PI * p);
          const flashAmt = Math.max(0, Number(u.flash ?? 0.5)) * env * (0.22 + 0.78 * pulse);
          const bleed = 0.14 * env;
          t.pass(STROBE_TRANS, {
            heldA: heldA.texture,
            heldB: heldB.texture,
            showB,
            bleed,
            flashAmt,
            color: u.color || [1, 1, 1],
          }, t.out);
        },
        dispose() {},
      };
    },
  },
];

export const effects = [
  {
    name: 'echo',
    aliases: {
      'onion-skin': {},
      'ghost-trails': { mode: 'screen', decay: 0.85, amount: 0.85 },
    },
    describe: 'Lasting onion-skin ghost trails blended from the past output frames; options: echoes (1..8), decay, amount, mode (blend, screen, lighten).',
    history: 8,
    options: { echoes: 8, decay: 0.92, amount: 0.9, mode: 'blend' },
    enums: { mode: ['blend', 'screen', 'lighten'] },
    create() {
      return {
        render(t) {
          const u = t.uniforms();
          t.pass(ECHO_EFFECT, {
            from: t.from,
            ...historyUniforms(t),
            echoes: u.echoes ?? 8,
            decay: u.decay ?? 0.92,
            amount: u.amount ?? 0.9,
            mode: u.mode ?? 0,
            strength: t.strength,
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'strobe',
    aliases: {
      'step-print': { hold: 4, smear: 0.45 },
      'frame-hold': { hold: 5, smear: 0.0 },
      stutter: { hold: 5, smear: 0.2 },
    },
    describe: 'Step-printing frame hold effect that freezes each captured frame for hold frames with optional shutter smear and flash; options: hold (frames), smear (0..0.85), flash, color.',
    options: { hold: 5, smear: 0.35, flash: 0, color: '#ffffff' },
    create(T) {
      const held = T.target('held', { float: false });
      const prev = T.target('prev', { float: false });
      return {
        render(t) {
          const u = t.uniforms();
          const holdN = Math.max(1, Math.round(Number(u.hold ?? 5)));
          const smear = Math.max(0, Math.min(0.85, Number(u.smear ?? 0.35)));
          const onBeat = t.first || t.frame % holdN === 0;
          if (t.first) {
            t.copy(t.from, held);
            t.copy(t.from, prev);
          } else if (onBeat) {
            t.pass(STROBE_CAPTURE, { cur: t.from, prev: prev.texture, smear }, held);
            t.copy(held.texture, prev);
          }
          const sub = (t.frame % holdN) / holdN;
          const flashAmt = Math.max(0, Number(u.flash ?? 0)) * Math.exp(-sub * 5.0) * t.strength;
          t.pass(STROBE_EFFECT, {
            cur: t.from,
            held: held.texture,
            strength: t.strength,
            flashAmt,
            color: u.color || [1, 1, 1],
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'trails',
    aliases: {
      'motion-trails': {},
      'light-trails': { mode: 'lighten', decay: 0.92 },
      'feedback-trails': { decay: 0.9, zoom: 0.015 },
    },
    describe: 'Persistent feedback motion trails blending each frame into an exponentially decaying buffer; options: decay (0..0.98), mode (blend, lighten, darken), zoom, drift ([dx, dy]).',
    options: { decay: 0.91, mode: 'blend', zoom: 0, drift: [0, 0] },
    enums: { mode: ['blend', 'lighten', 'darken'] },
    create(T) {
      const fb = T.pingpong('fb', { float: true });
      return {
        render(t) {
          if (t.first) {
            t.copy(t.from, fb.write);
            fb.swap();
            t.copy(t.from, t.out);
            return;
          }
          const u = t.uniforms();
          const d = Math.max(0, Math.min(0.98, Number(u.decay ?? 0.91)));
          t.pass(TRAILS_EFFECT, {
            cur: t.from,
            prev: fb.read.texture,
            decay: d,
            mode: u.mode ?? 0,
            zoom: Number(u.zoom ?? 0),
            drift: Array.isArray(u.drift) ? [u.drift[0], u.drift[1]] : [0, 0],
          }, fb.write);
          fb.swap();
          t.pass(TRAILS_COMP, { cur: t.from, trail: fb.read.texture, strength: t.strength }, t.out);
        },
        dispose() {},
      };
    },
  },
];
