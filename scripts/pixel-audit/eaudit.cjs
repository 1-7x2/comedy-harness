// Pixel audit in Electron at 125% scaling (the user's display; AU_SCALE=1.5 for another). Usage: electron eaudit.cjs <job.cjs>
// auditAll(): finds every visible one-line "box" (button, pill, tab, badge, chip, icon button...) and, one at a time,
// paints it a flat test colour with white content and captures it in screen pixels. Text is measured with every
// letter replaced by "H" (capital height) and icons hidden; icons are measured with the text made invisible.
// off = (rows above ink − rows below ink) / 2 in screen px: 0 = exact, ±0.5 = one extra row on one side.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
app.commandLine.appendSwitch('force-device-scale-factor', process.env.AU_SCALE || '1.25');
app.setPath('userData', fs.mkdtempSync(path.join(require('os').tmpdir(), 'ch-audit-'))); // a profile of its own, so several can run side by side
const jobFile = path.resolve(process.argv[process.argv.length - 1]);
const BG = [0, 90, 140];

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: Number(process.env.AU_W || 1280), height: Number(process.env.AU_H || 820), x: 40, y: 40, show: false, paintWhenInitiallyHidden: true, webPreferences: { backgroundThrottling: false } });
  const exec = (js) => win.webContents.executeJavaScript(js, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const load = async (url) => { await win.loadURL(url); await win.webContents.insertCSS(STYLE); /* (a page with a strict policy refuses the style element below) */ await win.webContents.insertCSS('*, *::before, *::after { animation: none !important; transition: none !important; }'); await sleep(1500); };

  async function capture(rc) {
    const img = await win.webContents.capturePage(rc);
    const sf = Math.max(...(img.getScaleFactors ? img.getScaleFactors() : [1.25]));
    const size = img.getSize(sf);
    return { buf: img.toBitmap({ scaleFactor: sf }), W: size.width, H: size.height, sf, img };
  }
  function analyze(cap) {
    const { buf, W, H } = cap;
    const at = (x, y) => { const i = (y * W + x) * 4; return [buf[i + 2], buf[i + 1], buf[i]]; };
    const isBg = (c) => Math.abs(c[0] - BG[0]) < 30 && Math.abs(c[1] - BG[1]) < 30 && Math.abs(c[2] - BG[2]) < 30;
    const rows = new Array(H).fill(0), cols = new Array(W).fill(0);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (isBg(at(x, y))) { rows[y]++; cols[x]++; }
    const mr = Math.max(...rows), mc = Math.max(...cols);
    if (!mr) return null;
    // box = the largest connected patch of the test colour (letters can't split it; a neighbour's leftover edge is a separate patch)
    const lab = new Int32Array(W * H).fill(-1); let bestN = 0, bestBox = null, comp = 1, bestComp = 0;
    for (let sy = 0; sy < H; sy++) for (let sx = 0; sx < W; sx++) {
      if (lab[sy * W + sx] >= 0 || !isBg(at(sx, sy))) continue;
      comp++; const st = [sy * W + sx]; lab[sy * W + sx] = comp; let n = 0, y0 = sy, y1 = sy, x0 = sx, x1 = sx;
      while (st.length) { const p = st.pop(); const x = p % W, y = (p - x) / W; n++; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const q = ny * W + nx; if (lab[q] >= 0) continue; if (isBg(at(nx, ny))) { lab[q] = comp; st.push(q); } else lab[q] = 0; } }
      if (n > bestN) { bestN = n; bestBox = [y0, y1, x0, x1]; bestComp = comp; }
    }
    const [top, bottom, left, right] = bestBox;
    const bgL = 0.299 * BG[0] + 0.587 * BG[1] + 0.114 * BG[2];
    let it = 1e9, ib = -1, il = 1e9, ir = -1;
    for (let y = top; y <= bottom; y++) { let rl = -1, rr = -1; for (let x = left; x <= right; x++) if (lab[y * W + x] === bestComp) { if (rl < 0) rl = x; rr = x; } if (rl < 0) continue; for (let x = rl; x <= rr; x++) {
      const c = at(x, y); const L = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      if ((L - bgL) / (255 - bgL) > 0.15) { it = Math.min(it, y); ib = Math.max(ib, y); il = Math.min(il, x); ir = Math.max(ir, x); }
    } }
    if (ib < 0) return { boxH: bottom - top + 1, boxW: right - left + 1, t: null };
    return { boxH: bottom - top + 1, boxW: right - left + 1, t: it - top, b: bottom - ib, l: il - left, r: right - ir, inkH: ib - it + 1, inkW: ir - il + 1 };
  }
  const STYLE = `[data-au]{background:rgb(${BG}) !important;background-image:none !important;border-color:rgb(${BG}) !important;box-shadow:none !important;color:#fff !important;opacity:1 !important;filter:none !important;outline:none !important;transition:none !important;animation:none !important;text-decoration:none !important;transform:none !important}
[data-au] *{color:#fff !important;background:transparent !important;box-shadow:none !important;opacity:1 !important;text-decoration:none !important;transition:none !important;animation:none !important}
[data-au]::before,[data-au]::after,[data-au] *::before,[data-au] *::after{display:none !important}
[data-au].au-text svg, [data-au].au-text img{visibility:hidden !important}
[data-au].au-text{white-space:nowrap !important}
[data-au].au-icons, [data-au].au-icons *{-webkit-text-fill-color:transparent !important}`;
  const PICK = `(() => {
    const visible = (el) => { const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return false; for (let p = el; p && p !== document.documentElement; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.05) return false; if (p !== el && cs.overflowY !== 'visible') { const pr = p.getBoundingClientRect(); if (r.top < pr.top - 0.5 || r.bottom > pr.bottom + 0.5) return false; } } return true; };
    const BOXSEL = 'button, [role=button], summary, a.btn, .pill-btn, .badge, .chip, .count, .tag, .cust-badge, .skill-tag, .pp-rec, .conf, .rv-chip, .task-num, .die, .coin-face, kbd, .md code, .proj-closed-pill, .diff-badge, .file-pill, .m-item, .studio-head, .made-ic, .task-ring > span, .tip.show, .starter, .proj-head, .session-item, .proj-chat, .pp-ico, .skill-ico, .aux-section, .mm-row, select, .t-status, .ev-open, .attach-chip, [data-au-box], .brand-tag, .dot, .step-n, .v-b, .subtools span, .close-x, .done-mark, .icons span, .tt-mark, .rail-step, .seg, .pill-count, .status-row, .copy, .try, .tb, .mark';
    const isBox = (el) => el.matches(BOXSEL) && !el.matches('[data-au-skip]'); // a job can add or leave out boxes
    const scope = document.querySelector(ROOT) || document.body;
    const boxes = [scope, ...scope.querySelectorAll('*')].filter((el) => !el.closest('svg') && isBox(el) && visible(el));
    const set = new Set(boxes);
    const owner = (n) => { let p = n.parentElement; while (p && !set.has(p)) p = p.parentElement; return p; };
    const out = [];
    for (const el of boxes) {
      const texts = []; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
      while ((n = tw.nextNode())) if (n.data.trim() && owner(n) === el && visible(n.parentElement)) texts.push(n);
      const icons = [...el.querySelectorAll('svg, img')].filter((s) => owner(s) === el && visible(s));
      if (!texts.length && !icons.length) continue;
      // one line only
      const tops = new Set(); for (const t of texts) { const r = document.createRange(); r.selectNodeContents(t); for (const q of r.getClientRects()) if (q.width > 1) tops.add(Math.round(q.bottom)); }
      if ([...tops].some((a) => [...tops].some((b) => Math.abs(a - b) > 6))) continue;
      const rr = el.getBoundingClientRect(); if (rr.height > 70) continue;
      const i = out.length; el.setAttribute('data-auc', i);
      const cs = getComputedStyle(el);
      // a row with only a divider line above it (no fill, no side borders): its line and the gap under it sit on top
      // of the row, so the row below them is what gets measured (whole screen pixels: borders snap down)
      const bare = cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.backgroundImage === 'none' && !parseFloat(cs.borderLeftWidth) && !parseFloat(cs.borderRightWidth);
      const divT = bare && parseFloat(cs.borderTopWidth) > 0 ? Math.floor(parseFloat(cs.borderTopWidth) * devicePixelRatio) + Math.round(parseFloat(cs.paddingTop) * devicePixelRatio) : 0;
      // a key cap: the darker lip along its bottom (an inner shadow, or a thicker border) is the key's side, so only the
      // face above it counts. One pixel is a divider line, not a lip.
      const px = (v) => Math.round((parseFloat(v) || 0) * devicePixelRatio);
      const inner = px(/ 0px -([\\d.]+)px 0px 0px inset/.exec(cs.boxShadow)?.[1]); const edge = px(cs.borderTopWidth) && px(cs.borderBottomWidth) - px(cs.borderTopWidth);
      const lip = inner > 1 ? inner : Math.max(0, edge);
      out.push({ i, x: rr.left, y: rr.top, w: rr.width, h: rr.height, divT, lip, hasText: texts.length > 0, hasIcon: icons.length > 0, center: (/flex/.test(cs.display) && cs.justifyContent === 'center') || (/grid/.test(cs.display) && (cs.justifyItems === 'center' || cs.justifyContent === 'center')) || (!/flex|grid/.test(cs.display) && cs.textAlign === 'center') || (/inline-flex/.test(cs.display) && el.matches('.ctx-btn, .starter, .msg .meta button')),
        label: (el.id ? '#' + el.id : el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')) + ' "' + texts.map((t) => t.data.trim()).join(' ').slice(0, 18) + '"' + (icons[0] ? ' [' + (icons[0].querySelector('use')?.getAttribute('href') || 'svg').replace('#i-', '') + ']' : '') });
    }
    return out;
  })()`;
  // The test colour shows the shapes of the letters, not what is on screen: ClearType paints red letters a third of a pixel
  // further right than white ones (the "1" beside Automations, 2026-12-24). So a label that is only text is measured as it
  // is too, in its own colours, all in one picture: the empty space on its left and right, a half-lit column counting half.
  async function realSides(list) {
    // a hidden window runs the page's own frames only when a picture is asked for, and public/center.js needs three of them
    for (let i = 0; i < 4; i++) { win.webContents.invalidate(); await sleep(60); await capture({ x: 0, y: 0, width: 4, height: 4 }); }
    const now = await exec("Object.fromEntries([...document.querySelectorAll('[data-auc]')].map((e) => { const b = e.getBoundingClientRect(); return [e.dataset.auc, [b.left, b.top, b.right, b.bottom]]; }))");
    const { buf, W, H } = await capture(); const sf = await exec('devicePixelRatio'); const light = (x, y) => { const i = (y * W + x) * 4; return [buf[i + 2], buf[i + 1], buf[i]]; };
    for (const r of list) {
      if (!now[r.i]) continue; const [x0, y0, x1, y1] = now[r.i].map((v) => Math.round(v * sf + 0.002)); if (x1 > W || y1 > H || x1 - x0 < 12) continue; const m = y1 - y0 <= 20 ? 4 : Math.min(8, Math.floor((y1 - y0 - 10) / 2)); // (round corners are no ink, the bar of a T is)
      const back = light(x0 + 3, Math.floor((y0 + y1) / 2)); const cols = [];
      for (let x = x0 + 3; x < x1 - 3; x++) { let most = 0; for (let y = y0 + m; y < y1 - m; y++) { const c = light(x, y); most = Math.max(most, 0.299 * Math.abs(c[0] - back[0]) + 0.587 * Math.abs(c[1] - back[1]) + 0.114 * Math.abs(c[2] - back[2])); } cols.push(most); }
      const full = Math.max(...cols); if (full < 12) continue; const seen = cols.map((v) => v / full); const a = seen.findIndex((v) => v >= 0.15), b = seen.findLastIndex((v) => v >= 0.15);
      r.real = { l: Math.round((a + 4 - seen[a]) * 100) / 100, r: Math.round((cols.length - b + 3 - seen[b]) * 100) / 100 };
    }
  }
  async function auditAll(root = 'body', opts = {}) {
    await exec(`(() => { document.querySelectorAll('[data-auc]').forEach((e) => e.removeAttribute('data-auc')); let st = document.getElementById('au-style'); if (!st) { st = document.createElement('style'); st.id = 'au-style'; document.head.append(st); } st.textContent = ${JSON.stringify(STYLE)}; })()`);
    const list = await exec(PICK.replace('ROOT', JSON.stringify(root)));
    // the first capture after the page changed can return an old frame: take one to throw away
    win.webContents.invalidate(); await sleep(200); await capture({ x: 0, y: 0, width: 4, height: 4 });
    const res = [];
    const one = async (r0, mode) => {
      const now = await exec(`(() => { document.querySelectorAll('[data-au]').forEach((e) => { e.removeAttribute('data-au'); e.classList.remove('au-text', 'au-icons', 'au-both'); }); const e = document.querySelector('[data-auc="${r0.i}"]'); if (!e) return; e.setAttribute('data-au', '1'); e.classList.add('au-${mode}'); const q = e.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height }; })()`);
      // a hidden window can stop producing frames after the page changes (seen in the keys-edited state), so ask for one
      win.webContents.invalidate();
      await sleep(160);
      const r = { ...r0, ...(now || {}) };
      // whole screen pixels only (multiples of 4 CSS px at 125%), so the capture is never resampled
      const g4 = (v) => Math.floor(v / 4) * 4, x0 = Math.max(0, g4(r.x - 3)), y0 = Math.max(0, g4(r.y - 3));
      const rc = { x: x0, y: y0, width: Math.ceil((r.x + r.w + 3 - x0) / 4) * 4, height: Math.ceil((r.y + r.h + 3 - y0) / 4) * 4 };
      const cap = await capture(rc); if (process.env.AU_SAVE && r.label.includes(process.env.AU_SAVE)) fs.writeFileSync(path.join(path.dirname(jobFile), `cap-${mode}-${r.i}.png`), cap.img.toPNG({ scaleFactor: cap.sf })); return analyze(cap);
    };
    await realSides(list.filter((r) => r.hasText && !r.hasIcon && r.center));
    if (opts.real || process.env.AU_REAL) return list; // AU_REAL=1: only this pass, a second or two per screen
    for (const r of list) if (r.hasIcon) r.icon = await one(r, 'icons');
    for (const r of list) if (r.hasText && r.center) r.orig = await one(r, 'both');
    // the text pass: one box at a time, its letters swapped for capitals and put back after, so wider "H" labels
    // elsewhere never reflow the page (a starter pushed into a scroll area's clipped edge lost a row that way)
    const swapH = (i, back) => exec(`(() => { const e = document.querySelector('[data-auc="${i}"]'); if (!e) return;
      if (${back}) { for (const [n, d] of e.__auOrig || []) n.data = d; delete e.__auOrig; if (e.__auStyle == null) e.removeAttribute('style'); else e.setAttribute('style', e.__auStyle); delete e.__auStyle; return; }
      e.__auStyle = e.getAttribute('style'); const w = e.getBoundingClientRect().width; e.style.width = w + 'px'; e.style.minWidth = w + 'px'; e.style.maxWidth = w + 'px'; e.style.overflow = 'hidden';
      const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; e.__auOrig = [];
      while ((n = tw.nextNode())) if (n.data.trim()) e.__auOrig.push([n, n.data]);
      for (const [n] of e.__auOrig) n.data = n.data.replace(/\\S/g, 'H'); })()`);
    for (const r of list) if (r.hasText) { await swapH(r.i, false); r.text = await one(r, 'text'); await swapH(r.i, true); }
    await exec(`document.querySelectorAll('[data-au]').forEach((e) => e.removeAttribute('data-au'))`);
    for (const r of list) {
      if (r.divT) for (const m of [r.text, r.icon, r.orig]) if (m && m.t != null) { m.t -= r.divT; m.boxH -= r.divT; }
      if (r.lip) for (const m of [r.text, r.icon, r.orig]) if (m && m.t != null) { m.b -= r.lip; m.boxH -= r.lip; }
      const o = (m) => (m && m.t != null ? (m.t - m.b) / 2 : null);
      const oh = (m) => (m && m.t != null ? (m.l - m.r) / 2 : null);
      r.tOff = o(r.text); r.iOff = o(r.icon); r.iOffX = r.hasText ? null : oh(r.icon); r.tOffX = r.orig ? oh(r.orig) : null;
      // the icon beside text: centre of icon vs centre of capitals
      r.align = r.text && r.icon && r.text.t != null && r.icon.t != null ? ((r.icon.t + (r.icon.boxH - r.icon.b)) - (r.text.t + (r.text.boxH - r.text.b))) / 2 : null;
      res.push(r);
    }
    return res;
  }
  const uneven = (r) => !!r.real && Math.abs(r.real.l - r.real.r) > 0.6;
  const strict = (r) => uneven(r) || (r.orig && r.orig.t != null && Math.abs(r.orig.l - r.orig.r) >= 2) || (r.text && r.text.t != null && r.text.t !== r.text.b) || (r.icon && r.icon.t != null && (r.icon.t !== r.icon.b || (r.iOffX != null && r.icon.l !== r.icon.r)));
  const fmt = (res, all = false) => res.filter((r) => all || (process.env.AU_STRICT ? strict(r) : false) || [r.tOff, r.iOff, r.iOffX, r.tOffX, r.align].some((v) => v != null && Math.abs(v) > 0.5) || (r.text && r.text.t == null) ).map((r) => {
    const p = [];
    if (r.text) p.push(r.text.t == null ? 'text:none' : `text t${r.text.t} b${r.text.b}${r.orig && r.orig.t != null ? ` l${r.orig.l} r${r.orig.r}` : ''} (box ${r.text.boxH})`);
    if (r.icon) p.push(r.icon.t == null ? 'icon:none' : `icon t${r.icon.t} b${r.icon.b}${r.iOffX != null ? ` l${r.icon.l} r${r.icon.r}` : ''}`);
    if (r.real) p.push(`real l${r.real.l} r${r.real.r}`);
    if (r.align != null) p.push(`iconVsText ${r.align > 0 ? '+' : ''}${r.align}`);
    return `#${r.i} ${r.label.padEnd(34)} ${p.join('  ')}`;
  }).join('\n');
  async function shot(file, rc) { win.webContents.invalidate(); await sleep(200); await capture({ x: 0, y: 0, width: 4, height: 4 }); const cap = await capture(rc); fs.writeFileSync(file, cap.img.toPNG({ scaleFactor: cap.sf })); }
  try {
    await require(jobFile)({ win, exec, sleep, load, auditAll, fmt, shot, capture, analyze });
  } catch (e) { console.error('JOB ERROR', e); }
  app.exit(0);
});
