// Checking transitions and effects without watching them (lib/media/page/film): each runs on two test pictures, A
// (warm: orange, a grid, a circle moving right, the letter A) and B (cool: teal, stripes, a square moving left, the
// letter B), frame by frame as in a video, and is measured at progress 0, 0.25, 0.5, 0.75 and 1: how far the frame is
// from A and from B (mean absolute difference of RGB, 0..1), broken pixels (NaN), brightness, time per frame. Also a
// sheet of the frames, a row per transition.
import { makeCompositor } from '/page/film/compositor.js';
import { loadLibrary } from '/page/film/transitions/index.js';
import { easeFn } from '/page/film/rig.js';
import { keepOutput } from '/page/encode.js';

const SMALL_W = 64; const SMALL_H = 36; const CELL_W = 192; const CELL_H = 108;

function testPicture(which, W, H, t) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, W, H);
  if (which === 'A') { gr.addColorStop(0, '#f6bd60'); gr.addColorStop(1, '#e76f51'); } else { gr.addColorStop(0, '#2a9d8f'); gr.addColorStop(1, '#1d3557'); }
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.strokeStyle = which === 'A' ? 'rgba(60,20,0,0.35)' : 'rgba(255,255,255,0.18)'; g.lineWidth = Math.max(1, W / 240);
  if (which === 'A') { for (let x = 0; x <= W; x += W / 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y <= H; y += H / 7) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } }
  else { g.lineWidth = W / 60; for (let x = -H; x <= W + H; x += W / 10) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + H, H); g.stroke(); } }
  const m = Math.min(W, H);
  if (which === 'A') { g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(W * 0.25 + t * W * 0.2, H * 0.62, m * 0.16, 0, Math.PI * 2); g.fill(); }
  else { g.fillStyle = '#e9c46a'; const s = m * 0.3; g.fillRect(W * 0.7 - t * W * 0.2 - s / 2, H * 0.6 - s / 2, s, s); }
  g.fillStyle = which === 'A' ? '#3d0c02' : '#ffffff'; g.font = `900 ${Math.round(H * 0.42)}px "Segoe UI", "Arial Black", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(which, W * (which === 'A' ? 0.68 : 0.3), H * 0.36);
  return c;
}
// what a depth-aware transition gets: white = near (the circle / the square), grey ground getting nearer at the bottom
function testDepth(which, W, H, t, maskOnly) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (maskOnly) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); } else { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#101010'); gr.addColorStop(1, '#8a8a8a'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  g.fillStyle = '#ffffff'; const m = Math.min(W, H);
  if (which === 'A') { g.beginPath(); g.arc(W * 0.25 + t * W * 0.2, H * 0.62, m * 0.16, 0, Math.PI * 2); g.fill(); }
  else { const s = m * 0.3; g.fillRect(W * 0.7 - t * W * 0.2 - s / 2, H * 0.6 - s / 2, s, s); }
  return c;
}

globalThis.__filmProbe = async (o = {}) => {
  const THREE = globalThis.THREE;
  const W = o.width || 480; const H = o.height || 270; const fps = o.fps || 30;
  const canvas = document.getElementById('c'); canvas.width = W; canvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  let shaderError = null;
  renderer.debug.onShaderError = (gl, program, vs, fs) => { shaderError = [gl.getShaderInfoLog(fs), gl.getShaderInfoLog(vs), gl.getProgramInfoLog(program)].filter(Boolean).join(' | ').slice(0, 1500); };
  const comp = makeCompositor({ THREE, renderer, width: W, height: H, fps });
  const lib = await loadLibrary();
  const tex = (cv) => { const x = new THREE.CanvasTexture(cv); x.colorSpace = THREE.NoColorSpace; x.minFilter = THREE.LinearFilter; x.generateMipmaps = false; x.needsUpdate = true; return x; };
  const small = comp.makeTarget({ width: SMALL_W, height: SMALL_H, float: false });
  const cell = comp.makeTarget({ width: CELL_W, height: CELL_H, float: false });
  const readSmall = (t) => { comp.copy(t, small); const b = new Uint8Array(SMALL_W * SMALL_H * 4); renderer.readRenderTargetPixels(small, 0, 0, SMALL_W, SMALL_H, b); return b; };
  const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (a.length / 4) / 3 / 255; };
  const lum = (a) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2]; return s / (a.length / 4) / 255; };
  const nanCheck = comp.makeTarget({ width: SMALL_W, height: SMALL_H, float: true });
  const NAN = 'uniform sampler2D src; void main() { vec2 px = 1.0 / vec2(' + SMALL_W + '.0, ' + SMALL_H + '.0); float bad = 0.0; for (int j = 0; j < 8; j++) for (int i = 0; i < 8; i++) { vec4 c = texture2D(src, (floor(vUv / px) + (vec2(i, j) + 0.5) / 8.0) * px); if (any(isnan(c)) || any(isinf(c))) bad = 1.0; } gl_FragColor = vec4(bad, 0.0, 0.0, 1.0); }';
  const broken = (t) => { comp.pass(NAN, { src: t }, nanCheck); const f = new Uint16Array(SMALL_W * SMALL_H * 4); renderer.readRenderTargetPixels(nanCheck, 0, 0, SMALL_W, SMALL_H, f); let n = 0; for (let i = 0; i < f.length; i += 4) if (THREE.DataUtils.fromHalfFloat(f[i]) > 0.5) n++; return n / (SMALL_W * SMALL_H); };

  // the pictures at a moment (they move, so temporal transitions see motion)
  const pics = new Map();
  const picAt = (which, t, kind = 'color') => {
    const key = `${which}${kind}${Math.round(t * 1000)}`;
    if (!pics.has(key)) { if (pics.size > 400) { for (const v of pics.values()) v.dispose(); pics.clear(); } pics.set(key, tex(kind === 'color' ? testPicture(which, W, H, t) : testDepth(which, W, H, t, kind === 'mask'))); }
    return pics.get(key);
  };
  const A0 = readSmall(picAt('A', 0)); const B0 = readSmall(picAt('B', 0));

  // each definition with its defaults, or (with names) the definitions and presets named, e.g. names: ['iris', 'wipe']
  const wanted = (def) => !o.class || o.class === def.class;
  const defs = [];
  const map = o.effects ? lib.effects : lib.transitions;
  if (o.names) {
    for (const n of o.names) {
      const e = map.get(String(n).toLowerCase().replace(/[\s_]+/g, '-'));
      if (e && wanted(e.def)) defs.push(e.preset ? { ...e.def, label: n, probe: undefined, options: { ...(e.def.options || {}), ...(e.def.probe || {}), ...e.preset } } : e.def);
    }
  } else for (const [k, e] of map) if (e.def.name.toLowerCase().replace(/[\s_]+/g, '-') === k && wanted(e.def)) defs.push(e.def);
  const checkpoints = o.progress || [0, 0.25, 0.5, 0.75, 1];

  const sheet = document.createElement('canvas');
  const labelW = 150; sheet.width = labelW + checkpoints.length * (CELL_W + 4) + 4; sheet.height = Math.max(1, defs.length) * (CELL_H + 4) + 26;
  const sg = sheet.getContext('2d'); sg.fillStyle = '#111318'; sg.fillRect(0, 0, sheet.width, sheet.height);
  sg.fillStyle = '#c8ccd4'; sg.font = '600 13px Consolas, monospace'; sg.textBaseline = 'middle';
  checkpoints.forEach((p, j) => sg.fillText(`p=${p}`, labelW + j * (CELL_W + 4) + 8, 13));
  const out = comp.makeTarget();
  const results = [];
  for (const [row, def] of defs.entries()) {
    const options = { ...(def.options || {}), ...(def.probe || {}), ...((o.options || {})[def.name] || {}) };
    const duration = Math.max(0.2, Number(def.duration) || 0.6);
    const ease = easeFn(def.ease, 'inOutSine');
    const frames = Math.max(2, Math.round(duration * fps));
    const r = { name: def.label || def.name, class: def.class, frames: [], problems: [], msPerFrame: 0 };
    shaderError = null;
    let inst;
    const hooks = {
      sceneAt: (which, offset) => picAt(which === 'to' ? 'B' : 'A', Math.max(0, hooks.t + offset)),
      depth: (which) => picAt(which === 'to' ? 'B' : 'A', hooks.t, 'depth'),
      mask: (which) => picAt(which === 'to' ? 'B' : 'A', hooks.t, 'mask'),
      t: 0,
    };
    try { inst = comp.startTransition(o.effects ? { ...def, effect: true } : def, options, hooks); } catch (err) { r.problems.push(`start: ${String(err?.message || err).slice(0, 400)}`); results.push(r); continue; }
    const wantFrames = new Map(checkpoints.map((p) => [Math.round(p * (frames - 1)), p]));
    let ms = 0;
    // the frames before this one, newest first, for definitions that ask for history: n (as in a video)
    const keep = Math.min(32, def.history || 0); const past = [];
    const y = 26 + row * (CELL_H + 4);
    sg.fillStyle = '#ffffff'; sg.font = '600 13px Consolas, monospace'; sg.fillText(r.name.slice(0, 18), 8, y + CELL_H / 2 - 8);
    sg.fillStyle = '#8b93a1'; sg.font = '11px Consolas, monospace'; sg.fillText(def.class, 8, y + CELL_H / 2 + 10);
    for (let f = 0; f < frames; f++) {
      const raw = f / (frames - 1); const p = o.effects ? raw : ease(raw); const t = raw * duration;
      hooks.t = t;
      const from = picAt('A', t); const to = o.effects ? from : picAt('B', t);
      const t0 = performance.now();
      try {
        inst.render(from, to, out, raw, p, t, f, past.map((x) => x.texture), o.effects ? Math.sin(Math.PI * raw) : 1);
      } catch (err) { r.problems.push(`frame ${f}: ${String(err?.message || err).slice(0, 400)}`); break; }
      if (keep) { const x = past.length >= keep ? past.pop() : comp.makeTarget({ float: false }); comp.copy(out.texture, x); past.unshift(x); }
      const g = renderer.getContext(); g.finish();
      ms += performance.now() - t0;
      if (shaderError) { r.problems.push(`shader: ${shaderError}`); break; }
      if (!wantFrames.has(f)) continue;
      const cp = wantFrames.get(f);
      const s = readSmall(out.texture);
      const fromNow = readSmall(from); const toNow = readSmall(to);
      const m = { progress: cp, fromA: +diff(s, fromNow).toFixed(4), fromB: +diff(s, toNow).toFixed(4), luma: +lum(s).toFixed(3), nan: +broken(out.texture).toFixed(4) };
      r.frames.push(m);
      comp.copy(out.texture, cell);
      const px = new Uint8Array(CELL_W * CELL_H * 4); renderer.readRenderTargetPixels(cell, 0, 0, CELL_W, CELL_H, px);
      const img = sg.createImageData(CELL_W, CELL_H);
      for (let yy = 0; yy < CELL_H; yy++) img.data.set(px.subarray((CELL_H - 1 - yy) * CELL_W * 4, (CELL_H - yy) * CELL_W * 4), yy * CELL_W * 4);
      sg.putImageData(img, labelW + checkpoints.indexOf(cp) * (CELL_W + 4) + 4, y);
    }
    r.msPerFrame = +(ms / frames).toFixed(1);
    inst.dispose();
    for (const x of past) x.dispose();
    // what a transition must do: start on A, end on B, be something else on the way, never break pixels
    const at = (p) => r.frames.find((x) => x.progress === p);
    if (!r.problems.length) {
      if (r.frames.some((x) => x.nan > 0)) r.problems.push('broken pixels (NaN or infinity) at ' + r.frames.filter((x) => x.nan > 0).map((x) => `p=${x.progress}`).join(', '));
      if (!o.effects) {
        if (at(0) && at(0).fromA > (o.tolerance ?? 0.03)) r.problems.push(`at p=0 it is not the outgoing picture (differs from A by ${at(0).fromA})`);
        if (at(1) && at(1).fromB > (o.tolerance ?? 0.03)) r.problems.push(`at p=1 it is not the incoming picture (differs from B by ${at(1).fromB})`);
        const mid = at(0.5);
        if (mid && def.name !== 'cut' && mid.fromA < 0.01) r.problems.push('at p=0.5 it is still just A (nothing happens)');
        if (mid && def.name !== 'cut' && mid.fromB < 0.01) r.problems.push('at p=0.5 it is already just B (it happens too early)');
      } else {
        const mid = at(0.5);
        if (mid && mid.fromA < 0.004) r.problems.push('at the middle of the effect the frame is unchanged (the effect does nothing)');
      }
      if (r.msPerFrame > (o.slowMs ?? 150)) r.problems.push(`slow: ${r.msPerFrame} ms a frame at ${W}×${H}`);
    }
    results.push(r);
  }
  const blob = await new Promise((res) => sheet.toBlob(res, 'image/png'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const reference = { A: { luma: +lum(A0).toFixed(3) }, B: { luma: +lum(B0).toFixed(3) }, AvsB: +diff(A0, B0).toFixed(4) };
  return { results, reference, classes: lib.classes, libraryProblems: lib.problems, sheet: { id: keepOutput(bytes), length: bytes.length } };
};
