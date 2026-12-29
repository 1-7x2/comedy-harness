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

// Up and down in flowing text: a box in an answer starts wherever the lines above it end, mostly between two screen pixels. Its
// letters are then painted on one of them and its icon on the other, a pixel apart. So the box itself starts on a whole one: it is moved by
// the part of a pixel, in the same moment it is drawn (an answer that is being typed is drawn many times a second).
export function onWholeRows(boxes) {
  let rest = 0;
  const put = () => {
    const dpr = window.devicePixelRatio || 1; const els = [...document.querySelectorAll(boxes)].filter((el) => !el.parentElement?.closest(boxes)); if (!els.length) return;
    const at = els.map((el) => el.getBoundingClientRect().top - (parseFloat(el.style.top) || 0)); // (where it would be by itself)
    els.forEach((el, i) => { const by = (Math.round(at[i] * dpr) - at[i] * dpr) / dpr; const top = Math.abs(by) < 0.01 ? '' : `${by}px`; if (el.style.top !== top) { el.style.position = top ? 'relative' : ''; el.style.top = top; } });
  };
  const later = () => { put(); clearTimeout(rest); rest = setTimeout(put, 320); }; // (a new message rises into its place first)
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); addEventListener('resize', later); later();
}

// Left and right: letters have uneven empty space beside them ("R" starts a pixel in, "y" ends flush) and icons don't fill
// their boxes. For every centred control the ink is measured (the letters on a canvas, an icon by its drawing) and the
// padding is shifted so the ink itself is in the middle. The box keeps its size, rounded up to whole screen pixels: a tab
// 106.3 of them wide would start the next one between two pixels, and its edge and its letters round to different sides.
// Runs for new and changed elements. controls: a CSS selector of every button, tab, pill and badge with a centred label. A number alone in a
// round shape needs no name in it (numbersIn).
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
// number: the label is a number and nothing else. A "1" is a thin flag on the left and a thick stroke on the right: with the same gap on
// both sides the stroke, which an eye takes for the "1", stands too far right. So a "1" has the middle of its weight in the middle of its
// shape, and 10 to 19 stand halfway between that and the same gap on both sides.
const textInkCache = new Map();
function textInk(node, number) {
  const cs = getComputedStyle(node.parentElement);
  let t = node.data.replace(/\s+/g, ' ').trim();
  if (cs.textTransform === 'uppercase') t = t.toUpperCase();
  const S = 8, size = parseFloat(cs.fontSize) || 13, ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0;
  const key = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}|${ls}|${t}${number ? '|number' : ''}`;
  if (!inkCtx) return { start: 0, end: 0, key };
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
    if (number && t[0] === '1' && lo >= 0) {
      let sum = 0, at = 0; for (let y = 0; y < H; y++) for (let x = lo; x < hi; x++) { const a = px[(y * W + x) * 4 + 3]; sum += a; at += a * (x + 0.5); }
      lo = hi = t === '1' ? at / sum : (at / sum + (lo + hi) / 2) / 2;
    }
    textInkCache.set(key, lo < 0 ? { start: 0, end: 0 } : { start: (lo - pad) / S, end: (m.width - (hi - pad)) / S });
  }
  return { ...textInkCache.get(key), key };
}
// A number alone in a circle, a pill or a box with round corners is found by itself: the next one somebody adds stands in the middle too.
// Its shape is added to els, unless one of the controls is that number already.
const NUMBER = /^\s*\d{1,3}\s*$/;
function numbersIn(root, controls, els) {
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t; (t = texts.nextNode());) {
    if (t.length > 20 || !NUMBER.test(t.data)) continue;
    const n = t.data.trim(); if (t.parentElement.closest(controls)?.textContent.trim() === n) continue;
    for (let el = t.parentElement, up = 0; up < 2 && el?.textContent.trim() === n; el = el.parentElement, up++) {
      const cs = getComputedStyle(el); if (cs.display === 'inline' || !(parseFloat(cs.borderTopLeftRadius) > 0)) continue;
      const range = document.createRange(); range.selectNodeContents(t); const a = range.getBoundingClientRect(), b = el.getBoundingClientRect();
      const middle = Math.abs(a.left + a.right - b.left - b.right) < 4; // the styles put it in the middle, to the pixel
      if (middle && b.width && b.width <= 64 && b.height <= 64 && !el.querySelector('svg, img')) els.add(el);
      break;
    }
  }
}
// Windows lights the red, the green and the blue third of a screen pixel one after the other, which shows red digits 0.35 of a pixel too
// far right, and white and gray ones 0.15.
function lean(color) {
  const [r, g, b] = /^Win/.test(navigator.platform) ? (String(color || '').match(/[\d.]+/g) || []).map(Number) : [];
  return r === undefined ? 0 : (r > 2 * Math.max(g, b) ? 0.35 : 0.15) / (window.devicePixelRatio || 1);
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
  const first = items[0], last = items[items.length - 1]; const number = first === last && first.nodeType === 3 && NUMBER.test(first.data);
  let left, right, key = '';
  if (first.nodeType === 3) { const k = textInk(first, number); left = k.start; key += k.key; } else { left = iconSideGap(first); key += iconKey(first); }
  if (last.nodeType === 3) { const k = textInk(last, number); right = k.end; key += k.key; } else { right = iconSideGap(last); key += iconKey(last); }
  if (el.dataset.ok === key) return null;
  el.dataset.ok = key;
  const cs = getComputedStyle(el); const shape = number && parseFloat(cs.borderTopLeftRadius) > 0; // a number, and the control is the shape around it
  if (shape) first.parentElement.style.fontVariantNumeric = 'normal'; // (what is measured on a canvas: it can't draw digits of one width)
  const s = (right - left) / 2 - (shape ? lean(getComputedStyle(first.parentElement).color) : 0); // positive: the ink sits left of centre, move it right
  if (el.dataset.opl == null) { el.dataset.opl = parseFloat(cs.paddingLeft) || 0; el.dataset.opr = parseFloat(cs.paddingRight) || 0; }
  const pl = +el.dataset.opl, pr = +el.dataset.opr;
  const moved = (a, b, by) => (Math.min(a, b) >= Math.abs(by) ? [a + by, b - by] : by > 0 ? [a + 2 * by, b] : [a, b - 2 * by]); // (the last two: a fixed-size box without padding)
  let [l, r] = Math.abs(s) < 0.05 ? [pl, pr] /* in the middle already */ : moved(pl, pr, s);
  const put = (a, b) => { el.style.paddingLeft = a === pl ? '' : `${a}px`; el.style.paddingRight = b === pr ? '' : `${b}px`; };
  put(l, r);
  return { el, widen: (by) => { l += by / 2; r += by / 2; put(l, r); }, along: shape ? (by) => put(...moved(l, r, by)) : null };
}
// How wide a control is laid out. Not its rectangle on the screen: a dialog opens with a short zoom, and what was rounded up while it was
// 2% smaller ended on a part of a pixel, with its letters beside the middle.
function widthOf(el) {
  const seen = el.getBoundingClientRect().width; if (!seen) return 0; // not shown
  const cs = getComputedStyle(el); return (cs.boxSizing === 'border-box' && parseFloat(cs.width)) || seen;
}
export function centerInk(controls) {
  let queue = new Set(), frame = 0, rest = 0;
  // The shape around a number is painted on whole screen pixels, its digits are not. Where a shape starts between two pixels (a tab behind
  // a label, a card in a narrower window) the digits go along with it: right away, and once more when the page has come to rest,
  // because a dialog opens with a short zoom and nothing has its real place until then.
  const numbers = new Map(); // shape -> along
  function goAlong() {
    const dpr = window.devicePixelRatio || 1; for (const el of numbers.keys()) if (!el.isConnected) numbers.delete(el);
    const all = [...numbers]; const boxes = all.map(([el]) => el.getBoundingClientRect());
    all.forEach(([, along], i) => { if (!boxes[i].width) return; const at = boxes[i].left * dpr + 0.002; along((Math.round(at) - at) / dpr); });
  }
  const later = () => { if (numbers.size) { clearTimeout(rest); rest = setTimeout(goAlong, 300); } };
  addEventListener('resize', later);
  function add(root) {
    if (root.nodeType !== 1) root = root.parentElement; if (!root) return;
    queue.add(root);
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0; const roots = queue; queue = new Set();
      const els = new Set();
      for (const r of roots) { if (!r.isConnected) continue; const own = r.closest(controls); if (own) els.add(own); for (const e of r.querySelectorAll(controls)) els.add(e); numbersIn(r, controls, els); }
      const moved = []; // written first, then measured together: one layout for all of them
      for (const e of els) { try { const m = opticalCentre(e); if (m) moved.push(m); } catch { /* never break the page over a pixel */ } }
      const dpr = window.devicePixelRatio || 1; const widths = moved.map((m) => widthOf(m.el) * dpr);
      moved.forEach((m, i) => {
        const w = widths[i]; if (!w) { delete m.el.dataset.ok; return; } // not shown yet: again when it is
        const by = Math.ceil(w - 0.02) - w; if (by > 0.02) m.widen(by / dpr);
      });
      for (const m of moved) if (m.along) numbers.set(m.el, m.along); else numbers.delete(m.el);
      if (moved.some((m) => m.along)) goAlong();
      later();
    });
  }
  new MutationObserver((list) => { for (const m of list) { if (m.type === 'attributes' && m.attributeName === 'style') continue; add(m.target); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  document.fonts?.ready.then(() => add(document.body));
  add(document.body);
}
