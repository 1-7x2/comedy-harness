// Text and icons in the exact middle of their boxes, for every page of Comedy Harness: the app (app.js), the setup with its
// guide and the uninstaller (setup.js), and Comedy Agent's app (scripts/comedy-agent/ui/client.js).
// Up and down is done by the styles: public/style.css says how ("Exact centring on the screen-pixel grid"). They need the
// size of one screen pixel (screenPixels); left and right needs the letters themselves (centerInk).

// Whole-screen-pixel gaps. At 125% display scaling a 2px gap is 2.5 screen pixels, which gets rounded to 3 on
// one side of a box and 2 on the other. --g2 is the nearest whole number of screen pixels at or below 2px
// (100%: 2px, 125%: 1.6px = 2 screen px, 150%: 2px = 3 screen px), so gaps using it are identical on every side.
// It updates if the display scaling changes.
// --dp is one screen pixel and --dp2 two, in CSS px (125%: 0.8px and 1.6px): icon buttons round their sizes to
// --dp2 so the button and its icon are both an even number of screen pixels and the icon has equal margins.
export function screenPixels() {
  const dpr = window.devicePixelRatio || 1;
  const root = document.documentElement.style;
  root.setProperty('--g2', `${Math.max(1, Math.floor(2 * dpr + 0.001)) / dpr}px`);
  root.setProperty('--dp', `${1 / dpr}px`);
  root.setProperty('--dp2', `${2 / dpr}px`);
  matchMedia(`(resolution: ${dpr}dppx)`).addEventListener('change', screenPixels, { once: true });
}

// Left and right: letters have uneven empty space beside them ("R" starts a pixel in, "y" ends flush) and icons don't fill
// their boxes. For every centred control the ink is measured (the letters on a canvas, an icon by its drawing) and the
// padding is shifted so the ink itself is in the middle. The box keeps its size, rounded up to whole screen pixels: a tab
// 106.3 of them wide would start the next one between two pixels, and its edge and its letters round to different sides.
// Runs for new and changed elements. controls: a CSS selector of every button, tab, pill and badge with a centred label.
const inkCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const iconInk = new Map(); // what is drawn -> share of the viewBox width it covers (stroke included)
const iconKey = (svg) => svg.querySelector('use')?.getAttribute('href') || svg.innerHTML;
function iconSideGap(svg) {
  // From the page's sprite (<use href="#i-x">), or drawn right there.
  const href = svg.querySelector('use')?.getAttribute('href'); const key = iconKey(svg);
  if (!iconInk.has(key)) {
    const from = href ? document.querySelector(href) : svg; const vb = from?.viewBox?.baseVal; let share = 1;
    if (from && vb?.width) {
      const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); host.style.cssText = 'position:absolute;left:-999px;width:0;height:0';
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); for (const c of from.children) g.append(c.cloneNode(true));
      host.append(g); document.body.append(host);
      const stroked = [...from.children].some((c) => c.getAttribute('stroke') !== 'none');
      share = Math.min(1, (g.getBBox().width + (stroked ? parseFloat(getComputedStyle(svg).strokeWidth) || 1.8 : 0)) / vb.width);
      host.remove();
    }
    iconInk.set(key, share);
  }
  const w = parseFloat(getComputedStyle(svg).width) || 0;
  return (w * (1 - iconInk.get(key))) / 2;
}
// Where the letters' ink starts and ends inside the text's advance width. measureText's ink bounds are rounded
// outwards by about a pixel, so the text is drawn 8× larger and the pixels are scanned instead (cached per label).
const textInkCache = new Map();
function textInk(node) {
  const cs = getComputedStyle(node.parentElement);
  let t = node.data.replace(/\s+/g, ' ').trim();
  if (cs.textTransform === 'uppercase') t = t.toUpperCase();
  const S = 8, size = parseFloat(cs.fontSize) || 13, ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0;
  const key = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}|${ls}|${t}`;
  if (!textInkCache.has(key)) {
    inkCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${size * S}px ${cs.fontFamily}`;
    inkCtx.letterSpacing = `${ls * S}px`;
    const m = inkCtx.measureText(t), pad = 4 * S;
    const W = Math.ceil(m.width + 2 * pad), H = Math.ceil(size * S * 2);
    const cv = inkCtx.canvas; if (cv.width < W) cv.width = W; if (cv.height < H) cv.height = H;
    inkCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${size * S}px ${cs.fontFamily}`; inkCtx.letterSpacing = `${ls * S}px`; // reset by resizing
    inkCtx.clearRect(0, 0, cv.width, cv.height); inkCtx.fillStyle = '#000'; inkCtx.textBaseline = 'middle';
    inkCtx.fillText(t, pad, H / 2);
    const px = inkCtx.getImageData(0, 0, W, H).data;
    let lo = -1, hi = -1;
    for (let x = 0; x < W && lo < 0; x++) for (let y = 0; y < H; y++) if (px[(y * W + x) * 4 + 3] > 40) { lo = x; break; }
    for (let x = W - 1; x >= 0 && hi < 0; x--) for (let y = 0; y < H; y++) if (px[(y * W + x) * 4 + 3] > 40) { hi = x + 1; break; }
    textInkCache.set(key, lo < 0 ? { start: 0, end: 0 } : { start: (lo - pad) / S, end: (m.width - (hi - pad)) / S });
  }
  return { ...textInkCache.get(key), key };
}
function opticalCentre(el) {
  // the first and last visible things inside, in order: text runs and icons
  const items = [];
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.data.trim()) items.push(c); }
      else if (c.nodeType === 1) {
        if (c.matches('svg')) { if (getComputedStyle(c).display !== 'none') items.push(c); }
        else if (getComputedStyle(c).display !== 'none') walk(c);
      }
    }
  };
  walk(el);
  if (!items.length) return null;
  const first = items[0], last = items[items.length - 1];
  let left, right, key = '';
  if (first.nodeType === 3) { const k = textInk(first); left = k.start; key += k.key; } else { left = iconSideGap(first); key += iconKey(first); }
  if (last.nodeType === 3) { const k = textInk(last); right = k.end; key += k.key; } else { right = iconSideGap(last); key += iconKey(last); }
  if (el.dataset.ok === key) return null;
  el.dataset.ok = key;
  const s = (right - left) / 2; // positive: the ink sits left of centre, move it right
  if (el.dataset.opl == null) { const cs = getComputedStyle(el); el.dataset.opl = parseFloat(cs.paddingLeft) || 0; el.dataset.opr = parseFloat(cs.paddingRight) || 0; }
  const pl = +el.dataset.opl, pr = +el.dataset.opr;
  let l = pl, r = pr;
  if (Math.abs(s) < 0.05) { /* in the middle already */ }
  else if (pl >= Math.abs(s) && pr >= Math.abs(s)) { l += s; r -= s; }
  else if (s > 0) l += 2 * s; // fixed-size box without padding
  else r -= 2 * s;
  const put = () => { el.style.paddingLeft = l === pl ? '' : `${l}px`; el.style.paddingRight = r === pr ? '' : `${r}px`; };
  put();
  return { el, widen: (by) => { l += by / 2; r += by / 2; put(); } };
}
export function centerInk(controls) {
  let queue = new Set(), frame = 0;
  function add(root) {
    if (root.nodeType !== 1) root = root.parentElement; if (!root) return;
    queue.add(root);
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0; const roots = queue; queue = new Set();
      const els = new Set();
      for (const r of roots) { if (!r.isConnected) continue; const own = r.closest(controls); if (own) els.add(own); for (const e of r.querySelectorAll(controls)) els.add(e); }
      const moved = []; // written first, then measured together: one layout for all of them
      for (const e of els) { try { const m = opticalCentre(e); if (m) moved.push(m); } catch { /* never break the page over a pixel */ } }
      const dpr = window.devicePixelRatio || 1; const widths = moved.map((m) => m.el.getBoundingClientRect().width * dpr);
      moved.forEach((m, i) => {
        const w = widths[i]; if (!w) { delete m.el.dataset.ok; return; } // not shown yet: again when it is
        const by = Math.ceil(w - 0.02) - w; if (by > 0.02) m.widen(by / dpr);
      });
    });
  }
  new MutationObserver((list) => { for (const m of list) { if (m.type === 'attributes' && m.attributeName === 'style') continue; add(m.target); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  document.fonts?.ready.then(() => add(document.body));
  add(document.body);
}
