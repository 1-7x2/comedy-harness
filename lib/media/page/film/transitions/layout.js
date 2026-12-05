// Class 15, multi-viewport & typography transitions: typography portal (CPU flood-fill letter counter zoom),
// 35mm filmstrip, split-screen panels & collage grid, mechanical camera shutter, app window, and browser tab swap.

function makePortalAssets(T, str, fontOpt) {
  // Render crisp high-resolution text via T.text
  const tw = Math.min(1280, Math.max(640, T.width * 2));
  const th = Math.max(360, Math.round(tw / T.ratio));
  const fStr = String(fontOpt || '').trim();
  let textObj;
  const basePx = Math.round(th * 0.78);
  if (!fStr) {
    textObj = T.text(str, { width: tw, height: th, color: '#ffffff', px: basePx, fit: 0.88 });
  } else if (/\d+\s*(px|pt|em|rem)/i.test(fStr)) {
    textObj = T.text(str, { width: tw, height: th, color: '#ffffff', font: fStr, fit: 0.88 });
  } else {
    const tmp = document.createElement('canvas');
    const tg = tmp.getContext('2d');
    let px = basePx;
    tg.font = `900 ${Math.round(px)}px ${fStr}`;
    while (px > 16 && tg.measureText(str).width > tw * 0.88) { px *= 0.92; tg.font = `900 ${Math.round(px)}px ${fStr}`; }
    textObj = T.text(str, { width: tw, height: th, color: '#ffffff', font: `900 ${Math.round(px)}px ${fStr}`, fit: 0.88 });
  }

  // Downsample onto a fast analysis grid for CPU flood fill of enclosed letter counters (holes)
  const fw = 240;
  const fh = Math.max(96, Math.round(fw / T.ratio));
  const ac = document.createElement('canvas');
  ac.width = fw; ac.height = fh;
  const ag = ac.getContext('2d');
  ag.drawImage(textObj.canvas, 0, 0, fw, fh);
  const img = ag.getImageData(0, 0, fw, fh).data;
  const N = fw * fh;
  const solid = new Uint8Array(N);
  for (let i = 0; i < N; i++) solid[i] = img[i * 4 + 3] > 110 ? 1 : 0;

  // Step 1: BFS flood fill from all outer borders to label exterior background (= 1)
  const label = new Uint8Array(N);
  const queue = new Int32Array(N);
  let qh = 0; let qt = 0;
  const push = (idx) => { if (!solid[idx] && !label[idx]) { label[idx] = 1; queue[qt++] = idx; } };
  for (let x = 0; x < fw; x++) { push(x); push((fh - 1) * fw + x); }
  for (let y = 1; y < fh - 1; y++) { push(y * fw); push(y * fw + (fw - 1)); }
  while (qh < qt) {
    const cur = queue[qh++];
    const x = cur % fw; const y = (cur - x) / fw;
    if (x > 0) push(cur - 1);
    if (x < fw - 1) push(cur + 1);
    if (y > 0) push(cur - fw);
    if (y < fh - 1) push(cur + fw);
  }

  // Step 2: Find all enclosed background regions (letter counters/holes) and pick the largest
  const holeId = new Int32Array(N);
  let bestId = 0;
  let bestCount = 0;
  let nextId = 1;
  for (let i = 0; i < N; i++) {
    if (solid[i] || label[i] || holeId[i]) continue;
    const id = nextId++;
    qh = 0; qt = 0;
    holeId[i] = id; queue[qt++] = i;
    while (qh < qt) {
      const cur = queue[qh++];
      const x = cur % fw; const y = (cur - x) / fw;
      if (x > 0 && !solid[cur - 1] && !label[cur - 1] && !holeId[cur - 1]) { holeId[cur - 1] = id; queue[qt++] = cur - 1; }
      if (x < fw - 1 && !solid[cur + 1] && !label[cur + 1] && !holeId[cur + 1]) { holeId[cur + 1] = id; queue[qt++] = cur + 1; }
      if (y > 0 && !solid[cur - fw] && !label[cur - fw] && !holeId[cur - fw]) { holeId[cur - fw] = id; queue[qt++] = cur - fw; }
      if (y < fh - 1 && !solid[cur + fw] && !label[cur + fw] && !holeId[cur + fw]) { holeId[cur + fw] = id; queue[qt++] = cur + fw; }
    }
    if (qt > bestCount) { bestCount = qt; bestId = id; }
  }

  const foundHole = bestCount >= 14;
  // Step 3: Distance transform inside the portal region (largest hole if found, else solid text center) to find deepest interior pole
  const dist = new Int32Array(N);
  dist.fill(-1);
  qh = 0; qt = 0;
  const inTarget = (idx) => (foundHole ? holeId[idx] === bestId : solid[idx] === 1);
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const idx = y * fw + x;
      if (!inTarget(idx)) continue;
      const onEdge = x === 0 || x === fw - 1 || y === 0 || y === fh - 1
        || !inTarget(idx - 1) || !inTarget(idx + 1) || !inTarget(idx - fw) || !inTarget(idx + fw);
      if (onEdge) { dist[idx] = 1; queue[qt++] = idx; }
    }
  }
  while (qh < qt) {
    const cur = queue[qh++];
    const dNext = dist[cur] + 1;
    const x = cur % fw; const y = (cur - x) / fw;
    const visit = (nb) => { if (inTarget(nb) && dist[nb] < 0) { dist[nb] = dNext; queue[qt++] = nb; } };
    if (x > 0) visit(cur - 1);
    if (x < fw - 1) visit(cur + 1);
    if (y > 0) visit(cur - fw);
    if (y < fh - 1) visit(cur + fw);
  }

  let maxD = 0;
  for (let i = 0; i < N; i++) if (dist[i] > maxD) maxD = dist[i];
  let poleX = fw * 0.5; let poleY = fh * 0.5;
  if (maxD > 0) {
    // Among deepest interior pixels, pick closest to frame center (keeps fallback centered in the word)
    let bestScore = -1e9;
    const thresh = Math.max(1, maxD - 1);
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const d = dist[y * fw + x];
        if (d < thresh) continue;
        const dc = Math.hypot((x + 0.5) / fw - 0.5, (y + 0.5) / fh - 0.5);
        const score = d * 2.0 - dc * 6.0;
        if (score > bestScore) { bestScore = score; poleX = x + 0.5; poleY = y + 0.5; }
      }
    }
  }

  // Paint smooth portal hole mask texture (R = primary hole, G = any enclosed hole) matching CanvasTexture flipY
  const mc = document.createElement('canvas');
  mc.width = fw; mc.height = fh;
  const mg = mc.getContext('2d');
  const mImg = mg.createImageData(fw, fh);
  for (let i = 0; i < N; i++) {
    const p = i * 4;
    mImg.data[p] = foundHole && holeId[i] === bestId ? 255 : 0;
    mImg.data[p + 1] = holeId[i] > 0 ? 255 : 0;
    mImg.data[p + 2] = solid[i] ? 255 : 0;
    mImg.data[p + 3] = 255;
  }
  mg.putImageData(mImg, 0, 0);
  const holeTex = new T.THREE.CanvasTexture(mc);
  holeTex.colorSpace = T.THREE.NoColorSpace;
  holeTex.minFilter = T.THREE.LinearFilter;
  holeTex.magFilter = T.THREE.LinearFilter;
  holeTex.needsUpdate = true;

  const targetUv = [poleX / fw, 1.0 - poleY / fh];
  const inscribedR = Math.max(0.014, maxD / fh);
  const maxCorner = Math.hypot(Math.max(targetUv[0], 1 - targetUv[0]) * T.ratio, Math.max(targetUv[1], 1 - targetUv[1]));
  const needZoom = Math.min(95, Math.max(16, (maxCorner * 1.55) / inscribedR));

  return { textTex: textObj.texture, holeTex, targetUv, foundHole: foundHole ? 1.0 : 0.0, needZoom };
}

const PORTAL_PASS = /* glsl */ `
float easeOutCubic(float t) { float u = 1.0 - clamp(t, 0.0, 1.0); return 1.0 - u * u * u; }
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  // Phase 1 (0..0.24): giant typography pops onto A; Phase 2 (0.20..0.95): exponential zoom through the letter hole into B
  float intro = smoothstep(0.0, 0.24, p);
  float introScale = mix(0.68, 1.0, easeOutCubic(intro));
  float zoomU = clamp((p - 0.18) / 0.77, 0.0, 1.0);
  // Smooth accelerating camera fly-through curve
  float zCurve = zoomU * zoomU * (2.2 - 1.2 * zoomU);
  float zoom = introScale * pow(max(finalZoom, 6.0), zCurve);

  // Camera center glides smoothly from frame center (0.5, 0.5) onto the letter hole targetUv as zoom starts
  float aim = smoothstep(0.10, 0.36, p);
  vec2 camCenter = mix(vec2(0.5), targetUv, aim);
  vec2 tUv = camCenter + (vUv - camCenter) / max(zoom, 0.05);

  // Sample A with matching camera push-in so the word feels locked in A's world
  vec2 aUv = clamp(camCenter + (vUv - camCenter) / max(mix(1.0, zoom, 0.45), 0.1), 0.0, 1.0);
  vec3 cA = texture2D(from, aUv).rgb;

  // B seen through the portal settles softly into exact 1:1 as we pass through
  float bScale = mix(0.86, 1.0, easeOutCubic(smoothstep(0.16, 0.96, p)));
  vec2 bUv = clamp(0.5 + (vUv - 0.5) / bScale, 0.0, 1.0);
  vec3 cB = texture2D(to, bUv).rgb;

  float letterAlpha = inside(tUv) ? texture2D(textTex, tUv).a : 0.0;
  vec3 hSample = inside(tUv) ? texture2D(holeTex, tUv).rgb : vec3(0.0);

  vec3 col = cA;
  if (foundHole > 0.5) {
    // Letter counter mode: hole shows B, letter strokes show bold colour typography over A
    float holeMask = smoothstep(0.28, 0.68, hSample.r) * smoothstep(0.06, 0.24, p);
    // Secondary enclosed holes also preview B cleanly
    float otherHoles = smoothstep(0.32, 0.72, hSample.g) * smoothstep(0.08, 0.26, p);
    float portalMask = max(holeMask, otherHoles);
    // Subtle drop shadow behind the giant lettering
    vec2 shUv = tUv + vec2(-0.006, 0.010);
    float sh = inside(shUv) ? texture2D(textTex, shUv).a * (1.0 - letterAlpha) * (1.0 - portalMask) : 0.0;
    col *= (1.0 - sh * 0.42 * intro);
    // Show B through the enclosed counter hole(s)
    col = mix(col, cB, portalMask);
    // Draw the bold typography strokes on top (slightly receding to reveal B cleanly at extreme zoom)
    float bevel = clamp(0.92 + 0.14 * (tUv.y - 0.5), 0.8, 1.08);
    col = mix(col, clamp(color * bevel, 0.0, 1.0), letterAlpha * intro);
  } else {
    // Fallback mode (words with no enclosed counters, e.g. 'HI'): B shines directly through the thick letters
    // with a coloured typographic outline/rim around the letters as we fly into the word center
    float px = 2.0 / max(resolution.y * sqrt(zoom), 1.0);
    float dil = letterAlpha;
    dil = max(dil, inside(tUv + vec2( px,  0.0)) ? texture2D(textTex, tUv + vec2( px,  0.0)).a : 0.0);
    dil = max(dil, inside(tUv + vec2(-px,  0.0)) ? texture2D(textTex, tUv + vec2(-px,  0.0)).a : 0.0);
    dil = max(dil, inside(tUv + vec2( 0.0,  px)) ? texture2D(textTex, tUv + vec2( 0.0,  px)).a : 0.0);
    dil = max(dil, inside(tUv + vec2( 0.0, -px)) ? texture2D(textTex, tUv + vec2( 0.0, -px)).a : 0.0);
    float rim = clamp(dil - letterAlpha, 0.0, 1.0);
    col = mix(col, color, rim * intro * 0.92);
    float bReveal = smoothstep(0.08, 0.34, p);
    vec3 fillCol = mix(color, cB, bReveal);
    col = mix(col, fillCol, letterAlpha * intro);
  }

  // Final safety settle so ultra-thin letter strokes always clear completely to exact B at p = 1
  col = mix(col, texture2D(to, vUv).rgb, smoothstep(0.92, 0.995, p));
  gl_FragColor = vec4(col, 1.0);
}`;

function makeWindowTitleTexture(T, title, dark) {
  const cw = Math.max(320, T.width);
  const ch = Math.max(36, Math.round(T.height * 0.12));
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  const px = Math.max(12, Math.round(ch * 0.48));
  g.font = `600 ${px}px "Segoe UI", system-ui, sans-serif`;
  g.fillStyle = dark ? '#d8dde8' : '#2c303a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(title || 'Preview'), cw / 2, ch * 0.52);
  const tex = new T.THREE.CanvasTexture(c);
  tex.colorSpace = T.THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const WINDOW_PASS = /* glsl */ `
float easeOutCubic(float t) { float u = 1.0 - clamp(t, 0.0, 1.0); return 1.0 - u * u * u; }
float easeInCubic(float t) { float u = clamp(t, 0.0, 1.0); return u * u * u; }
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  vec2 d = length(direction) > 1e-4 ? normalize(direction) : normalize(vec2(0.7071, 0.7071));
  float tiltRad = tilt * PI / 180.0;

  // Phase 1 (0..0.42): A shrinks into an app window; Phase 2 (0.42..0.52): hover beat; Phase 3 (0.50..0.98): flies off
  float s = 0.60;
  float chrome = 1.0;
  vec2 offset = vec2(0.0);
  float rot = 0.0;
  float shAlpha = 1.0;

  if (p < 0.42) {
    float u = easeOutCubic(p / 0.42);
    s = mix(1.0, 0.60, u);
    chrome = smoothstep(0.02, 0.32, p);
    offset = vec2(0.0, -0.025 * u);
    shAlpha = chrome;
  } else if (p < 0.52) {
    float u = (p - 0.42) / 0.10;
    s = 0.60;
    chrome = 1.0;
    offset = vec2(0.0, -0.025 + sin(u * PI) * 0.005);
  } else {
    float u = easeInCubic(clamp((p - 0.52) / 0.45, 0.0, 1.0));
    s = mix(0.60, 0.30, u);
    chrome = 1.0;
    float flyDist = length(vec2(ratio, 1.0)) * 1.15;
    offset = vec2(0.0, -0.025) + d * (u * flyDist);
    rot = tiltRad * u;
    shAlpha = 1.0 - smoothstep(0.75, 1.0, u);
  }

  vec2 ap = aspectUv(vUv, ratio);
  vec2 lp = rot2(-rot) * (ap - offset) / max(s, 0.05);

  // Content pane is exact [-0.5*ratio..0.5*ratio] x [-0.5..0.5] so at s=1, chrome=0 it is pixel-exact A
  vec2 bodyHalf = vec2(0.5 * ratio, 0.5);
  float barH = 0.095 * chrome;
  float rad = 0.028 * chrome;
  vec2 winCenter = vec2(0.0, barH * 0.5);
  vec2 winHalf = bodyHalf + vec2(0.0, barH * 0.5);

  float px = 1.5 / max(resolution.y * s, 1.0);
  float dWin = sdBox(lp - winCenter, winHalf - vec2(rad)) - rad;

  // Soft desktop drop shadow cast on B behind the floating app window
  vec2 sp = rot2(-rot) * (ap - offset - vec2(0.022, -0.036)) / max(s, 0.05);
  float dSh = sdBox(sp - winCenter, winHalf - vec2(rad)) - rad;
  float shadow = (1.0 - smoothstep(-0.02, 0.16, dSh)) * 0.52 * shAlpha;
  vec3 col = texture2D(to, vUv).rgb * (1.0 - shadow);

  float inWin = 1.0 - smoothstep(-px, px, dWin);
  if (inWin > 0.001) {
    vec3 barBg = dark > 0.5 ? vec3(0.13, 0.145, 0.18) : vec3(0.92, 0.93, 0.95);
    vec3 borderCol = dark > 0.5 ? vec3(0.28, 0.30, 0.36) : vec3(0.74, 0.76, 0.80);
    vec3 divCol = dark > 0.5 ? vec3(0.07, 0.08, 0.10) : vec3(0.80, 0.82, 0.86);

    vec3 winCol;
    if (lp.y > bodyHalf.y && barH > 0.002) {
      // Title bar with subtle gradient, 3 traffic-light window controls, and centered title text
      float barY = (lp.y - bodyHalf.y) / max(barH, 1e-4); // 0..1 bottom..top
      winCol = barBg * (0.94 + 0.10 * barY);

      // Centered title text
      vec2 tUv = vec2(lp.x / max(ratio, 1e-4) + 0.5, barY);
      if (inside(tUv)) {
        vec4 txt = texture2D(titleTex, tUv);
        winCol = mix(winCol, txt.rgb, txt.a * chrome);
      }

      // 3 traffic-light buttons on top-left of title bar
      float dotR = barH * 0.20;
      float dotY = bodyHalf.y + barH * 0.5;
      float startX = -bodyHalf.x + barH * 0.58;
      float gapX = barH * 0.62;
      float dR = 1.0 - smoothstep(-px, px, sdCircle(lp - vec2(startX, dotY), dotR));
      float dY = 1.0 - smoothstep(-px, px, sdCircle(lp - vec2(startX + gapX, dotY), dotR));
      float dG = 1.0 - smoothstep(-px, px, sdCircle(lp - vec2(startX + gapX * 2.0, dotY), dotR));
      winCol = mix(winCol, vec3(1.0, 0.37, 0.34), dR);
      winCol = mix(winCol, vec3(1.0, 0.74, 0.18), dY);
      winCol = mix(winCol, vec3(0.15, 0.79, 0.25), dG);

      // Divider line between title bar and content
      float divLine = 1.0 - smoothstep(0.0, px * 2.0, abs(lp.y - bodyHalf.y));
      winCol = mix(winCol, divCol, divLine);
    } else {
      vec2 aUv = vec2(lp.x / max(ratio, 1e-4) + 0.5, lp.y + 0.5);
      winCol = texture2D(from, clamp(aUv, 0.0, 1.0)).rgb;
    }
    // Crisp 1px window outline highlight
    float rim = 1.0 - smoothstep(0.0, px * 2.4, abs(dWin));
    winCol = mix(winCol, borderCol, rim * 0.7 * chrome);
    col = mix(col, winCol, inWin);
  }

  gl_FragColor = vec4(col, 1.0);
}`;

function drawBrowserChrome(T, activeIdx, fromTitle, toTitle, dark) {
  const w = T.width;
  const barH = Math.max(44, Math.round(T.height * 0.17));
  const tabH = Math.round(barH * 0.54);
  const urlH = barH - tabH;
  const c = document.createElement('canvas');
  c.width = w; c.height = barH;
  const g = c.getContext('2d');

  const stripBg = dark ? '#16181f' : '#d8dde6';
  const activeBg = dark ? '#262a35' : '#ffffff';
  const inactiveBg = dark ? '#1d2029' : '#e6e9ef';
  const urlBg = dark ? '#1b1e26' : '#f1f3f7';
  const txtActive = dark ? '#eef1f7' : '#1b1e26';
  const txtInactive = dark ? '#8a92a4' : '#5e6678';
  const borderCol = dark ? '#343948' : '#c6ccd6';

  // Tab strip backdrop
  g.fillStyle = stripBg;
  g.fillRect(0, 0, w, tabH);

  // 3 window dots on left
  const dotY = tabH * 0.52;
  const dotR = Math.max(3, Math.round(tabH * 0.17));
  const dotX0 = Math.round(tabH * 0.65);
  const dotCols = ['#ff5f56', '#ffbd2e', '#27c93f'];
  for (let i = 0; i < 3; i++) {
    g.fillStyle = dotCols[i];
    g.beginPath();
    g.arc(dotX0 + i * dotR * 3.1, dotY, dotR, 0, Math.PI * 2);
    g.fill();
  }

  // Draw two browser tabs (Tab 0 = fromTitle, Tab 1 = toTitle)
  const tabStartX = Math.round(dotX0 + dotR * 10.5);
  const tabW = Math.min(Math.round(w * 0.34), Math.round((w - tabStartX - 24) * 0.48));
  const titles = [String(fromTitle || 'Scene A'), String(toTitle || 'Scene B')];
  const favCols = ['#f6bd60', '#2a9d8f'];
  const rad = Math.max(4, Math.round(tabH * 0.25));

  const drawTab = (i) => {
    const x = tabStartX + i * (tabW + 4);
    const y = Math.round(tabH * 0.14);
    const h = tabH - y;
    const isAct = i === activeIdx;
    g.fillStyle = isAct ? activeBg : inactiveBg;
    g.beginPath();
    g.moveTo(x, tabH);
    g.lineTo(x, y + rad);
    g.quadraticCurveTo(x, y, x + rad, y);
    g.lineTo(x + tabW - rad, y);
    g.quadraticCurveTo(x + tabW, y, x + tabW, y + rad);
    g.lineTo(x + tabW, tabH);
    g.closePath();
    g.fill();

    // Favicon circle
    const favR = Math.max(3, Math.round(h * 0.21));
    g.fillStyle = favCols[i];
    g.beginPath();
    g.arc(x + favR * 2.2, y + h * 0.52, favR, 0, Math.PI * 2);
    g.fill();

    // Tab title
    const fpx = Math.max(9, Math.round(h * 0.46));
    g.font = `${isAct ? '600' : '500'} ${fpx}px "Segoe UI", system-ui, sans-serif`;
    g.fillStyle = isAct ? txtActive : txtInactive;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const maxW = tabW - favR * 6.2;
    g.fillText(titles[i], x + favR * 4.0, y + h * 0.54, Math.max(20, maxW));

    // Close 'x' icon
    g.strokeStyle = txtInactive;
    g.lineWidth = Math.max(1, Math.round(h * 0.06));
    const cx = x + tabW - favR * 2.0;
    const cy = y + h * 0.52;
    const cr = favR * 0.55;
    g.beginPath();
    g.moveTo(cx - cr, cy - cr); g.lineTo(cx + cr, cy + cr);
    g.moveTo(cx + cr, cy - cr); g.lineTo(cx - cr, cy + cr);
    g.stroke();
  };
  // Draw inactive tab first, active tab on top
  drawTab(activeIdx === 0 ? 1 : 0);
  drawTab(activeIdx);

  // Toolbar / address bar row underneath tabs
  g.fillStyle = activeBg;
  g.fillRect(0, tabH, w, urlH);
  // Subtle URL pill
  const pillX = Math.round(w * 0.14);
  const pillW = Math.round(w * 0.72);
  const pillY = tabH + Math.round(urlH * 0.16);
  const pillH = Math.max(8, urlH - Math.round(urlH * 0.32));
  const pillR = pillH * 0.5;
  g.fillStyle = urlBg;
  g.beginPath();
  g.moveTo(pillX + pillR, pillY);
  g.lineTo(pillX + pillW - pillR, pillY);
  g.quadraticCurveTo(pillX + pillW, pillY, pillX + pillW, pillY + pillR);
  g.quadraticCurveTo(pillX + pillW, pillY + pillH, pillX + pillW - pillR, pillY + pillH);
  g.lineTo(pillX + pillR, pillY + pillH);
  g.quadraticCurveTo(pillX, pillY + pillH, pillX, pillY + pillR);
  g.quadraticCurveTo(pillX, pillY, pillX + pillR, pillY);
  g.closePath();
  g.fill();

  // Mini URL label inside pill
  const upx = Math.max(8, Math.round(pillH * 0.56));
  g.font = `500 ${upx}px "Consolas", monospace`;
  g.fillStyle = txtInactive;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const slug = titles[activeIdx].toLowerCase().replace(/[^a-z0-9]+/g, '-');
  g.fillText(`app.local/${slug}`, pillX + pillR + 4, pillY + pillH * 0.53);

  // Bottom border line separating chrome from page viewport
  g.fillStyle = borderCol;
  g.fillRect(0, barH - 1, w, 1);

  const tex = new T.THREE.CanvasTexture(c);
  tex.colorSpace = T.THREE.NoColorSpace;
  tex.needsUpdate = true;
  return { tex, barFrac: barH / T.height };
}

const TAB_PASS = /* glsl */ `
float easeOutCubic(float t) { float u = 1.0 - clamp(t, 0.0, 1.0); return 1.0 - u * u * u; }
float easeInCubic(float t) { float u = clamp(t, 0.0, 1.0); return u * u * u; }
float easeIO(float t) { float u = clamp(t, 0.0, 1.0); return u < 0.5 ? 4.0 * u * u * u : 1.0 - pow(-2.0 * u + 2.0, 3.0) / 2.0; }
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0); return; }
  if (p >= 0.9999) { gl_FragColor = vec4(texture2D(to, vUv).rgb, 1.0); return; }

  // Phase 1 (0..0.24): tab bar slides down; Phase 2 (0.24..0.76): active tab swaps & page slides; Phase 3 (0.76..1): bar retracts
  float barIn = easeOutCubic(clamp(p / 0.24, 0.0, 1.0));
  float barOut = easeInCubic(clamp((p - 0.76) / 0.24, 0.0, 1.0));
  float barSlide = barIn * (1.0 - barOut);
  float curBarH = barFrac * barSlide;
  float splitY = 1.0 - curBarH;

  if (vUv.y >= splitY && curBarH > 0.0005) {
    // Browser tab chrome sliding down from the top
    float barV = (vUv.y - splitY) / max(barFrac, 1e-4); // maps bottom of bar -> 0, slides down cleanly
    vec2 bUv = vec2(vUv.x, clamp(barV, 0.0, 1.0));
    float tabSwitch = smoothstep(0.32, 0.42, p);
    vec3 cBar = mix(texture2D(barA, bUv).rgb, texture2D(barB, bUv).rgb, tabSwitch);
    // Subtle click highlight flash over the newly selected tab right as it activates
    float clickFlash = exp(-pow((p - 0.37) / 0.055, 2.0)) * 0.14;
    cBar = clamp(cBar + clickFlash, 0.0, 1.0);
    gl_FragColor = vec4(cBar, 1.0);
    return;
  }

  // Page viewport below the tab bar (maps [0..splitY] cleanly to [0..1] page Y)
  float pageY = vUv.y / max(splitY, 0.05);
  float slideP = easeIO(clamp((p - 0.26) / 0.48, 0.0, 1.0));
  float dirSign = direction.x >= 0.0 ? 1.0 : -1.0;

  // Slide pages smoothly horizontally along direction
  float seam = dirSign < 0.0 ? (1.0 - slideP) : slideP;
  vec3 col;
  if (dirSign < 0.0) {
    // Sliding left: A moves left out, B enters from right
    if (vUv.x < seam) {
      col = texture2D(from, vec2(clamp(vUv.x + slideP, 0.0, 1.0), pageY)).rgb;
    } else {
      col = texture2D(to, vec2(clamp(vUv.x - seam, 0.0, 1.0), pageY)).rgb;
    }
  } else {
    // Sliding right: A moves right out, B enters from left
    if (vUv.x < seam) {
      col = texture2D(to, vec2(clamp(vUv.x + (1.0 - slideP), 0.0, 1.0), pageY)).rgb;
    } else {
      col = texture2D(from, vec2(clamp(vUv.x - slideP, 0.0, 1.0), pageY)).rgb;
    }
  }

  // Subtle shadow directly under the browser bar & along the sliding page seam
  float topSh = exp(-max(0.0, splitY - vUv.y) * 55.0) * 0.22 * barSlide;
  float seamVis = smoothstep(0.0, 0.08, slideP) * (1.0 - smoothstep(0.92, 1.0, slideP));
  float seamSh = exp(-abs(vUv.x - seam) * 60.0) * 0.26 * seamVis;
  col *= (1.0 - topSh) * (1.0 - seamSh);

  gl_FragColor = vec4(col, 1.0);
}`;

export const transitions = [
  {
    name: 'portal',
    aliases: { 'text-portal': {}, 'type-portal': {}, 'letter-zoom': {}, 'word-zoom': {} },
    describe: 'Typography portal: draws a giant word (default "GO") over A and zooms the camera straight through the largest enclosed letter counter/hole (falling back to text center) with B revealed inside (options: text, color, font, max_zoom).',
    duration: 1.1,
    ease: 'linear',
    options: { text: 'GO', color: '#111118', font: '', max_zoom: 26 },
    create(T) {
      const label = String(T.options.text || 'GO');
      const assets = makePortalAssets(T, label, T.options.font);
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }

          const u = t.uniforms();
          const finalZoom = Math.max(Number(t.options.max_zoom ?? 26), assets.needZoom);
          t.pass(PORTAL_PASS, {
            from: t.from, to: t.to,
            textTex: assets.textTex, holeTex: assets.holeTex,
            targetUv: assets.targetUv, foundHole: assets.foundHole, finalZoom,
            progress: p, ratio: t.ratio, resolution: [t.width, t.height],
            color: u.color || [0.07, 0.07, 0.1],
          }, t.out);
        },
        dispose() {
          assets.textTex.dispose();
          assets.holeTex.dispose();
        },
      };
    },
  },
  {
    name: 'filmstrip',
    aliases: { 'film-strip': {}, celluloid: {}, reel: {}, sprocket: {} },
    describe: '35mm filmstrip: A shrinks into a frame on a dark celluloid strip with backlit sprocket holes, the strip slides past along direction with motion blur, and B\'s frame grows back to full screen (options: direction, film_color, frames, blur).',
    duration: 1.0,
    ease: 'linear',
    options: { direction: 'left', film_color: '#141312', frames: 3, blur: 0.45 },
    glsl: /* glsl */ `
float easeOutCubic(float t) { float u = 1.0 - clamp(t, 0.0, 1.0); return 1.0 - u * u * u; }
float easeInOutCubic(float t) { float u = clamp(t, 0.0, 1.0); return u < 0.5 ? 4.0 * u * u * u : 1.0 - pow(-2.0 * u + 2.0, 3.0) / 2.0; }
vec3 evalStrip(vec2 uv, float s, float posFrames, float nSpan, bool horiz, float dirSign, float chrome) {
  // Map screen UV into continuous strip coordinates where Frame 0 (A) fills [0,1]x[0,1] at s=1, posFrames=0
  vec2 centered = (uv - 0.5) / max(s, 0.1);
  float pitch = 1.12;
  vec2 st = centered + 0.5;
  float axis = horiz ? st.x : st.y;
  float perp = horiz ? st.y : st.x;

  // Slide along strip axis by posFrames * pitch
  float shifted = axis - 0.5 + posFrames * pitch * dirSign;
  float slotF = floor((shifted + pitch * 0.5) / pitch);
  float localA = (shifted - slotF * pitch) + 0.5; // 0..1 inside the slot's picture window
  float localP = perp;

  // Frame window bounds (0..1 along both axes with subtle rounded aperture corners)
  float cornerR = 0.025 * chrome;
  vec2 frameP = vec2(localA - 0.5, localP - 0.5);
  float dWin = sdBox(frameP, vec2(0.5 - cornerR)) - cornerR;
  float px = 1.6 / max(resolution.y * s, 1.0);
  float inWin = 1.0 - smoothstep(-px, px, dWin);

  // Dark celluloid strip rails extend beyond the frame on the sprocket sides
  float railHalf = 0.72;
  float inStrip = 1.0 - smoothstep(railHalf - px, railHalf + px, abs(localP - 0.5));
  vec3 bgDark = film_color * 0.42;
  vec3 stripCol = film_color * (0.94 + 0.10 * hash12(floor(vec2(shifted * 120.0, localP * 120.0))));

  // Backlit rounded sprocket holes running evenly along both sprocket rails
  if (inStrip > 0.01 && abs(localP - 0.5) > 0.51) {
    float holeFreq = 7.0;
    float hCell = fract(shifted * holeFreq) - 0.5;
    float railDist = abs(localP - 0.5) - 0.615;
    float dHole = sdBox(vec2(hCell / holeFreq, railDist), vec2(0.036, 0.044)) - 0.012;
    float hole = 1.0 - smoothstep(-px, px, dHole);
    vec3 holeGlow = vec3(0.76, 0.72, 0.64) * (0.8 + 0.2 * (1.0 - abs(railDist) * 10.0));
    stripCol = mix(stripCol, holeGlow, hole * chrome);
    // Subtle warm edge-code tick marks along the outer edge
    float tick = step(0.92, fract(shifted * 3.5)) * smoothstep(0.67, 0.70, abs(localP - 0.5));
    stripCol = mix(stripCol, vec3(0.88, 0.52, 0.16), tick * 0.55 * chrome);
  }

  vec3 col = mix(bgDark, stripCol, inStrip);
  if (inWin > 0.001) {
    vec2 picUv = horiz ? vec2(localA, localP) : vec2(localP, localA);
    picUv = clamp(picUv, 0.0, 1.0);
    // Slot 0 = A, Slot nSpan = B, intermediate slots = stylized celluloid bridge frames
    vec3 pic;
    if (abs(slotF) < 0.5) {
      pic = getFromColor(picUv).rgb;
    } else if (abs(slotF - nSpan) < 0.5) {
      pic = getToColor(picUv).rgb;
    } else {
      float frac = clamp(slotF / max(nSpan, 1.0), 0.0, 1.0);
      pic = mix(getFromColor(picUv).rgb, getToColor(picUv).rgb, frac);
      // Warm celluloid tint on transient middle frames
      pic = mix(pic, vec3(luma(pic)) * vec3(1.06, 0.96, 0.80), 0.35);
    }
    col = mix(col, pic, inWin);
  }
  return col;
}
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  bool horiz = abs(direction.x) >= abs(direction.y);
  float dirSign = horiz ? (direction.x <= 0.0 ? 1.0 : -1.0) : (direction.y <= 0.0 ? 1.0 : -1.0);
  float nSpan = clamp(floor(frames + 0.5) - 1.0, 1.0, 4.0);

  // Pull back (0..0.24), slide strip (0.20..0.80), push back in (0.76..1.0)
  float pullOut = easeOutCubic(clamp(p / 0.24, 0.0, 1.0));
  float pushIn = easeInOutCubic(clamp((p - 0.76) / 0.24, 0.0, 1.0));
  float s = mix(1.0, 0.66, pullOut * (1.0 - pushIn));
  float chrome = smoothstep(0.0, 0.16, p) * smoothstep(1.0, 0.84, p);

  float slideU = clamp((p - 0.20) / 0.60, 0.0, 1.0);
  float posFrames = easeInOutCubic(slideU) * nSpan;
  float speed = sin(PI * slideU) * step(0.20, p) * step(p, 0.80);

  // Subtle multi-tap directional motion blur while the strip zips along
  float bAmt = clamp(blur, 0.0, 1.2) * speed * 0.14 * nSpan;
  if (bAmt < 0.002) {
    return vec4(evalStrip(uv, s, posFrames, nSpan, horiz, dirSign, chrome), 1.0);
  }
  vec3 acc = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    acc += evalStrip(uv, s, posFrames + float(i) * bAmt * 0.35, nSpan, horiz, dirSign, chrome);
  }
  return vec4(acc / 5.0, 1.0);
}`,
  },
  {
    name: 'split',
    aliases: { 'split-screen': {}, panels: {}, collage: { mode: 'collage', cols: 3, rows: 2 } },
    describe: 'Split-screen panels sliding in with stagger along vertical or horizontal strips, or a collage alias where A shrinks into a grid of tiles that swap to B and expand back (options: mode panels|collage, count, orientation vertical|horizontal, direction, stagger, gap, gap_color, cols, rows).',
    duration: 0.9,
    ease: 'linear',
    options: { mode: 'panels', count: 4, orientation: 'vertical', direction: 'up', stagger: 0.45, gap: 0.008, gap_color: '#101218', cols: 3, rows: 2 },
    enums: { mode: ['panels', 'collage'], orientation: ['vertical', 'horizontal'] },
    glsl: /* glsl */ `
float easeIO(float t) { float u = clamp(t, 0.0, 1.0); return u < 0.5 ? 4.0 * u * u * u : 1.0 - pow(-2.0 * u + 2.0, 3.0) / 2.0; }
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  float env = smoothstep(0.0, 0.10, p) * smoothstep(1.0, 0.90, p);
  float gW = clamp(gap, 0.0, 0.04) * env;
  float stag = clamp(stagger, 0.0, 0.72);

  if (mode < 0.5) {
    // 'panels': staggered vertical or horizontal split-screen panels pushing A out and sliding B in
    float n = clamp(floor(count + 0.5), 2.0, 10.0);
    bool vert = orientation < 0.5;
    float sliceCoord = vert ? uv.x : uv.y;
    float slideCoord = vert ? uv.y : uv.x;
    float idx = clamp(floor(sliceCoord * n), 0.0, n - 1.0);
    float localSlice = fract(sliceCoord * n);

    // Hairline divider between strips (vanishes at p=0 and p=1)
    float edgeDist = min(localSlice, 1.0 - localSlice) / n;
    if (gW > 0.0005 && edgeDist < gW * 0.5) return vec4(gap_color, 1.0);

    float delay = (idx / max(n - 1.0, 1.0)) * stag;
    float t = easeIO(clamp((p - delay) / max(1.0 - stag, 0.12), 0.0, 1.0));

    // Alternate opposing slide directions per panel (starting from direction option)
    float baseDir = vert ? (direction.y >= 0.0 ? 1.0 : -1.0) : (direction.x >= 0.0 ? 1.0 : -1.0);
    float dirSign = mod(idx, 2.0) < 0.5 ? baseDir : -baseDir;

    float seam = dirSign > 0.0 ? t : (1.0 - t);
    vec3 col;
    if (dirSign > 0.0) {
      if (slideCoord < seam) {
        vec2 bUv = vert ? vec2(uv.x, clamp(slideCoord + (1.0 - t), 0.0, 1.0)) : vec2(clamp(slideCoord + (1.0 - t), 0.0, 1.0), uv.y);
        col = getToColor(bUv).rgb;
      } else {
        vec2 aUv = vert ? vec2(uv.x, clamp(slideCoord - t, 0.0, 1.0)) : vec2(clamp(slideCoord - t, 0.0, 1.0), uv.y);
        col = getFromColor(aUv).rgb;
      }
    } else {
      if (slideCoord > seam) {
        vec2 bUv = vert ? vec2(uv.x, clamp(slideCoord - (1.0 - t), 0.0, 1.0)) : vec2(clamp(slideCoord - (1.0 - t), 0.0, 1.0), uv.y);
        col = getToColor(bUv).rgb;
      } else {
        vec2 aUv = vert ? vec2(uv.x, clamp(slideCoord + t, 0.0, 1.0)) : vec2(clamp(slideCoord + t, 0.0, 1.0), uv.y);
        col = getFromColor(aUv).rgb;
      }
    }
    // Crisp seam shadow where incoming panel meets outgoing panel
    float seamVis = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.94, 1.0, t));
    col *= (1.0 - exp(-abs(slideCoord - seam) * 70.0) * 0.25 * seamVis);
    return vec4(col, 1.0);
  }

  // 'collage': A shrinks into a cols x rows grid of tiles, tiles swap with stagger to B, grid expands back to full B
  float C = clamp(floor(cols + 0.5), 2.0, 6.0);
  float R = clamp(floor(rows + 0.5), 2.0, 5.0);
  vec2 grid = vec2(C, R);
  vec2 cell = clamp(floor(uv * grid), vec2(0.0), grid - 1.0);
  vec2 cellUv = fract(uv * grid); // 0..1 inside this tile

  // Phase 1 (0..0.30): shrink into collage tiles; Phase 3 (0.70..1.0): expand back seamlessly to 1:1
  float gridOut = easeIO(clamp(p / 0.30, 0.0, 1.0));
  float gridBack = easeIO(clamp((p - 0.70) / 0.30, 0.0, 1.0));
  float gridAmt = gridOut * (1.0 - gridBack);

  // Per-tile staggered swap from A's tile to B's tile across p = 0.18..0.82
  float order = (cell.x + (R - 1.0 - cell.y) * 1.15) / max(C + R * 1.15 - 2.0, 1.0);
  float tileT = easeIO(clamp((p - 0.16 - order * stag * 0.45) / max(0.38, 0.64 - stag * 0.45), 0.0, 1.0));

  // Scale each tile down slightly inside its grid cell to open crisp collage gutters
  float tileScale = mix(1.0, 0.86, gridAmt);
  // Subtle horizontal flip-squeeze as each tile swaps A -> B around tileT = 0.5
  float flipCos = abs(cos(tileT * PI));
  vec2 local = (cellUv - 0.5) / vec2(max(tileScale * max(flipCos, 0.04), 0.02), tileScale) + 0.5;

  if (!inside(local) || flipCos < 0.04) {
    return vec4(gap_color, 1.0);
  }
  // Map tile local UV back to the full picture's UV (so at gridAmt=0, tileScale=1 it is exact 1:1!)
  vec2 picUv = clamp((cell + local) / grid, 0.0, 1.0);
  vec3 col = tileT < 0.5 ? getFromColor(picUv).rgb : getToColor(picUv).rgb;
  // Subtle lighting shade as the tile turns edge-on during flip
  col *= (0.72 + 0.28 * flipCos);
  return vec4(col, 1.0);
}`,
  },
  {
    name: 'shutter',
    aliases: { aperture: {}, 'iris-blades': {}, 'camera-shutter': {}, diaphragm: {} },
    describe: 'Mechanical camera shutter / iris aperture blades spiral closed over A with machined metallic seams, cut underneath, and open back out onto B (options: blades, color, edge_color, spin).',
    duration: 0.75,
    ease: 'linear',
    options: { blades: 7, color: '#14161b', edge_color: '#3c4352', spin: 0.55 },
    glsl: /* glsl */ `
float easeInQuad(float t) { float u = clamp(t, 0.0, 1.0); return u * u; }
float easeOutQuad(float t) { float u = 1.0 - clamp(t, 0.0, 1.0); return 1.0 - u * u; }
vec4 transition(vec2 uv) {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 0.0001) return getFromColor(uv);
  if (p >= 0.9999) return getToColor(uv);

  float n = clamp(floor(blades + 0.5), 4.0, 12.0);
  // Inscribed radius of N-gon only needs to clear the corner distance (dot(corner, u_k) <= length(corner))
  float rMax = length(vec2(0.5 * ratio, 0.5)) + 0.03;

  // Close crisply (0..0.46), mechanical hold closed (0.46..0.54), open crisply (0.54..1.0)
  float openNorm;
  if (p < 0.46) openNorm = 1.0 - easeInQuad(p / 0.46);
  else if (p < 0.54) openNorm = 0.0;
  else openNorm = easeOutQuad((p - 0.54) / 0.46);

  float rOpen = openNorm * rMax;
  float twist = spin * (1.0 - openNorm);
  vec2 pos = rot2(twist) * aspectUv(uv, ratio);
  float px = 1.6 / max(resolution.y, 1.0);

  // Exact N-sided regular polygonal aperture opening formed by N straight blades
  float dPoly = -1e9;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    if (fi >= n) break;
    float a = fi * TAU / n;
    dPoly = max(dPoly, dot(pos, vec2(cos(a), sin(a))) - rOpen);
  }

  vec3 img = p < 0.5 ? getFromColor(uv).rgb : getToColor(uv).rgb;
  // Soft inner vignette shadow cast by the closing blades onto the picture
  float innerSh = (1.0 - smoothstep(0.0, 0.045, -dPoly)) * step(dPoly, 0.0) * 0.35 * (1.0 - openNorm);
  img *= (1.0 - innerSh);

  float onBlade = smoothstep(-px, px, dPoly);
  if (onBlade < 0.001) return vec4(img, 1.0);

  // Overlapping tangent blade seam lines radiating spirally from the aperture perimeter
  float r = length(pos);
  float bladeColShade = 1.0;
  float seamHi = 0.0;
  float seamSh = 0.0;
  if (r > 1e-4) {
    float baseAng = atan(pos.y, pos.x);
    float tangentShift = acos(clamp(rOpen / max(r, rOpen + 1e-4), 0.0, 1.0));
    float spiralAng = mod(baseAng - tangentShift + TAU * 2.0, TAU);
    float stepAng = TAU / n;
    float sector = floor(spiralAng / stepAng);
    float localAng = fract(spiralAng / stepAng);
    float arcDist = min(localAng, 1.0 - localAng) * stepAng * max(r, 0.04);

    // Subtle brushed-metal sheen varying per overlapping diaphragm blade
    float brush = snoise(vec2(spiralAng * 12.0, r * 35.0)) * 0.06;
    bladeColShade = 0.88 + 0.22 * (sector / max(n - 1.0, 1.0)) + brush;
    // Highlight on the upper overlapping blade bevel + drop shadow onto the blade beneath
    seamHi = 1.0 - smoothstep(0.001, 0.006 + px, arcDist);
    seamSh = (1.0 - smoothstep(0.0, 0.022, localAng * stepAng * max(r, 0.04))) * 0.48;
  }

  // Machined inner cutting lip highlight right along the polygon opening
  float lipHi = 1.0 - smoothstep(0.0, 0.008 + px, abs(dPoly));
  vec3 metal = color * bladeColShade * (1.0 - seamSh);
  metal = mix(metal, edge_color, clamp(max(seamHi * 0.72, lipHi * 0.9), 0.0, 1.0));
  // Subtle dark pin at the very center when blades fully close
  float centerPin = (1.0 - smoothstep(0.008, 0.016, r)) * (1.0 - smoothstep(0.0, 0.04, openNorm));
  metal = mix(metal, color * 0.5, centerPin);

  return vec4(mix(img, clamp(metal, 0.0, 1.0), onBlade), 1.0);
}`,
  },
  {
    name: 'window',
    aliases: { 'app-window': {}, minimize: {}, 'window-close': {}, 'desktop-window': {} },
    describe: 'A shrinks smoothly into a rounded desktop app window with title bar, traffic-light buttons, and drop shadow, then flies away along direction revealing B behind (options: direction, title, theme dark|light, tilt).',
    duration: 0.9,
    ease: 'linear',
    options: { direction: 'up-right', title: 'Preview', theme: 'dark', tilt: 12 },
    enums: { theme: ['dark', 'light'] },
    create(T) {
      const dark = String(T.options.theme || 'dark').toLowerCase() !== 'light';
      const titleTex = makeWindowTitleTexture(T, T.options.title, dark);
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          t.pass(WINDOW_PASS, {
            from: t.from, to: t.to, titleTex,
            progress: p, ratio: t.ratio, resolution: [t.width, t.height],
            direction: u.direction || [0.7071, 0.7071],
            dark: dark ? 1.0 : 0.0,
            tilt: Number(t.options.tilt ?? 12),
          }, t.out);
        },
        dispose() {
          titleTex.dispose();
        },
      };
    },
  },
  {
    name: 'tab',
    aliases: { 'browser-tab': {}, 'tab-swap': {}, 'tab-switch': {} },
    describe: 'Browser tab swap: a browser tab bar slides down over A, switches the active tab from from_title to to_title while the page slides to B, then retracts back up (options: from_title, to_title, theme dark|light, direction).',
    duration: 1.0,
    ease: 'linear',
    options: { from_title: 'Scene A', to_title: 'Scene B', theme: 'dark', direction: 'left' },
    enums: { theme: ['dark', 'light'] },
    create(T) {
      const dark = String(T.options.theme || 'dark').toLowerCase() !== 'light';
      const barA = drawBrowserChrome(T, 0, T.options.from_title, T.options.to_title, dark);
      const barB = drawBrowserChrome(T, 1, T.options.from_title, T.options.to_title, dark);
      return {
        render(t) {
          const p = Math.max(0, Math.min(1, t.progress));
          if (p <= 0.0001) { t.copy(t.from, t.out); return; }
          if (p >= 0.9999) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          t.pass(TAB_PASS, {
            from: t.from, to: t.to, barA: barA.tex, barB: barB.tex,
            barFrac: barA.barFrac, progress: p,
            direction: u.direction || [-1, 0],
          }, t.out);
        },
        dispose() {
          barA.tex.dispose();
          barB.tex.dispose();
        },
      };
    },
  },
];
