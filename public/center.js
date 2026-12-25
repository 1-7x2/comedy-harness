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
// A Mac's own font has more or less room between its letters depending on the size in the styles, not on the size on the
// screen: two digits at 10.5px are wider than half of the same two at 21px. So there a canvas gets the size of the styles and
// draws it larger. Elsewhere a canvas at the size on the screen has the page's letters exactly.
const MAC = /^(Mac|iP(hone|ad|od))/i.test(navigator.platform || '');
// A piece of text as it stands on the page: its letters, its font, and how to give a canvas that font, times as large. on()
// returns how much the canvas enlarges what it draws: widths come out that much smaller, and places are given that much smaller.
function wording(node, cs = getComputedStyle(node.parentElement)) {
  const t = node.data.replace(/\s+/g, ' ').trim(); const size = parseFloat(cs.fontSize) || 13; const ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0;
  return { text: cs.textTransform === 'uppercase' ? t.toUpperCase() : t, size, font: `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}|${ls}`,
    on: (ctx, times) => { const by = MAC ? times : 1, own = times / by; ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${size * own}px ${cs.fontFamily}`; ctx.letterSpacing = `${ls * own}px`; ctx.setTransform(by, 0, 0, by, 0, 0); return by; } };
}
const keep = (map, key, value) => { if (map.size > 3000) map.clear(); map.set(key, value); return value; };
// Where the letters' ink starts and ends inside the text's advance width. measureText's ink bounds are rounded
// outwards by about a pixel, so the text is drawn 8× larger and the pixels are scanned instead (cached per label).
const textInkCache = new Map();
function textInk(node) {
  const { text, size, font, on } = wording(node); const key = `${font}|${text}`; const hit = textInkCache.get(key); if (hit) return hit;
  const S = 8, by = on(inkCtx, S);
  const wide = inkCtx.measureText(text).width * by, pad = 4 * S;
  const W = Math.ceil(wide + 2 * pad), H = Math.ceil(size * S * 2);
  const cv = inkCtx.canvas; if (cv.width < W) cv.width = W; if (cv.height < H) cv.height = H;
  on(inkCtx, S); // reset by resizing
  inkCtx.clearRect(0, 0, cv.width, cv.height); inkCtx.fillStyle = '#000'; inkCtx.textBaseline = 'middle';
  inkCtx.fillText(text, pad / by, H / 2 / by);
  const px = inkCtx.getImageData(0, 0, W, H).data;
  let lo = -1, hi = -1;
  for (let x = 0; x < W && lo < 0; x++) for (let y = 0; y < H; y++) if (px[(y * W + x) * 4 + 3] > 40) { lo = x; break; }
  for (let x = W - 1; x >= 0 && hi < 0; x--) for (let y = 0; y < H; y++) if (px[(y * W + x) * 4 + 3] > 40) { hi = x + 1; break; }
  return keep(textInkCache, key, lo < 0 ? { start: 0, end: 0 } : { start: (lo - pad) / S, end: (wide - (hi - pad)) / S });
}
// The visible things inside a control, in order: text runs and icons.
function contents(el) {
  const items = [];
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.data.trim()) items.push(c); }
      else if (c.nodeType === 1 && getComputedStyle(c).display !== 'none') { if (c.matches('svg')) items.push(c); else walk(c); }
    }
  };
  walk(el);
  return items;
}
const isText = (n) => n.nodeType === 3;
const pads = new WeakMap(); // control -> its paddings: l and r from the styles, nl and nr with the shift; grown: made one pixel wider
const shift = (p, s) => { // by s CSS pixels, to the right when positive
  if (Math.min(p.nl, p.nr) >= Math.abs(s)) { p.nl += s; p.nr -= s; } else if (s > 0) p.nl += 2 * s; else p.nr -= 2 * s; // (else: a fixed-size box without padding)
};
// The browser cuts a padding down to a 64th of a screen pixel. So it gets a hair more, or the last digit of a measurement would cost one.
const lay = ({ el, p }) => { const css = (v, own) => (v === own ? '' : `${v + 0.0002}px`); el.style.paddingLeft = css(p.nl, p.l); el.style.paddingRight = css(p.nr, p.r); };
// Only reads, so that every control can be read before the first one is written.
function opticalCentre(el) {
  const items = contents(el); if (!items.length) return null; const only = items.length === 1 && isText(items[0]);
  // Everything inside counts: another name between the same two icons makes the button wider too. A label that is only text
  // is placed by its colour as well (sameSides below).
  const key = items.map((n) => { if (!isText(n)) return iconKey(n); const cs = getComputedStyle(n.parentElement); const w = wording(n, cs); return `${w.font}|${only ? cs.color : ''}|${w.text}`; }).join('\n');
  if (el.dataset.ok === key) return null;
  el.dataset.ok = key;
  let p = pads.get(el); if (!p) { const cs = getComputedStyle(el); pads.set(el, p = { l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0 }); }
  const first = items[0], last = items.at(-1); p.nl = p.l; p.nr = p.r;
  const s = ((isText(last) ? textInk(last).end : iconSideGap(last)) - (isText(first) ? textInk(first).start : iconSideGap(first))) / 2; // positive: the ink sits left of centre
  if (Math.abs(s) >= 0.05) shift(p, s);
  return { el, p, text: only ? first : null };
}

// ---- The last step, for a label that is only text: what the screen really shows (2026-12-24). The shapes of the letters
// are not enough for that. The browser starts a letter at one of only four places inside a screen pixel and leaves out its
// faintest edges, and Windows' ClearType lights the red, green and blue third of a pixel one after the other. In red text
// only the red third shows, so the "1" beside Automations stood a third of a pixel to the right in its pill: 11 empty
// pixels on its left, 10 on its right. A canvas that can't be see-through paints text exactly like the page. So the label is
// painted there at its real size, in its own colours, at all four places, and it starts where both sides look the same.
// On a Mac the page's letters have grey edges (style.css asks for them with -webkit-font-smoothing, which only counts there).
// So there the canvas is part of the page, to be told the same, and may be see-through, which never has coloured edges.
const realCanvas = document.createElement('canvas');
if (MAC) { realCanvas.style.cssText = 'position:fixed;width:0;height:0;visibility:hidden'; document.documentElement.append(realCanvas); }
const realCtx = realCanvas.getContext('2d', { alpha: MAC, willReadFrequently: true });
const sideCache = new Map();
// The colours behind a text, from the first one that isn't see-through up to the nearest.
function behind(el) {
  const list = []; for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c === 'rgba(0, 0, 0, 0)') continue; list.unshift(c); if (!/^rgba|\//.test(c)) return list; }
  return ['#000', ...list];
}
// For each of the four starts: the first and the last screen column with ink, and how strong they are (0 to 1).
function paintedSides(node, dpr) {
  const cs = getComputedStyle(node.parentElement); const back = behind(node.parentElement); const { text, size, font, on } = wording(node, cs); const key = `${dpr}|${font}|${cs.color}|${back}|${text}`;
  const hit = sideCache.get(key); if (hit) return hit;
  const by = on(realCtx, dpr); const wide = realCtx.measureText(text).width * by; const W = Math.ceil(wide) + 12, H = Math.ceil(size * dpr * 2); const cv = realCtx.canvas;
  if (cv.width < W) cv.width = W; if (cv.height < 4 * H) cv.height = 4 * H;
  realCtx.resetTransform(); for (const c of back) { realCtx.fillStyle = c; realCtx.fillRect(0, 0, W, 4 * H); }
  on(realCtx, dpr); realCtx.textBaseline = 'alphabetic'; realCtx.fillStyle = cs.color; for (let k = 0; k < 4; k++) realCtx.fillText(text, (6 + k / 4) / by, (k * H + Math.round(size * dpr * 1.5)) / by);
  realCtx.resetTransform(); realCtx.fillRect(0, 0, 1, 1); // the text's colour itself, to compare with
  const px = realCtx.getImageData(0, 0, W, 4 * H).data; const [r0, g0, b0] = px.subarray(4, 7);
  const light = (i) => 0.299 * Math.abs(px[i] - r0) + 0.587 * Math.abs(px[i + 1] - g0) + 0.114 * Math.abs(px[i + 2] - b0); const full = light(0) || 1;
  const lit = (x, k) => { let most = 0; for (let y = k * H + 1; y < (k + 1) * H; y++) most = Math.max(most, light((y * W + x) * 4)); return Math.min(1, most / full); };
  return keep(sideCache, key, { wide, starts: [0, 1, 2, 3].map((k) => { let l = 1, r = W - 1; while (l < r && lit(l, k) < 0.05) l++; while (r > l && lit(r, k) < 0.05) r--; return { l: l - 6, r: r - 5, first: lit(l, k), last: lit(r, k) }; }) });
}
// Where the text has to start in a box from left to right (screen pixels), near where it starts now: the place where the empty
// space on both sides differs least. A column that is half lit counts as half empty.
function sameSides(ink, left, right, now) {
  let best = null; const at = Math.round(now * 4);
  for (let step = 0; step <= 8; step++) for (const q of step ? [at - step, at + step] : [at]) {
    const x = Math.floor(q / 4); const { l, r, first, last } = ink.starts[q - x * 4]; const off = Math.abs((x + l - left - first) - (right - x - r - last));
    if (!best || off < best.off - 0.01) best = { start: q / 4, off };
  }
  return best;
}
function fineTune(list) {
  const dpr = window.devicePixelRatio || 1; const range = document.createRange();
  const seen = list.map(({ el, text }) => { const box = el.getBoundingClientRect(); if (!box.width) return null; range.setStart(text, text.data.search(/\S/)); range.setEnd(text, text.data.trimEnd().length); return { box, run: range.getBoundingClientRect(), ink: paintedSides(text, dpr) }; });
  list.forEach((m, i) => {
    if (!seen[i]) return; const { box, run, ink } = seen[i]; const px = (v) => Math.round(v * dpr + 0.002); // (an edge halfway between two pixels goes to the right one, but 241.2 * 1.25 can come out a hair below)
    const left = px(box.left), right = px(box.right), now = run.left * dpr; m.at = box.left * dpr;
    // More than one line, digits of a fixed width, or not a label in the middle: left as it is.
    if (Math.abs(run.width * dpr - ink.wide) > 0.3 || Math.abs(now + ink.wide / 2 - (left + right) / 2) > 2.5) return;
    let best = sameSides(ink, left, right, now), grow = 0;
    // A number in a pill: an odd number of empty pixels can't be the same on two sides. In a box this narrow one pixel shows, so
    // the pill may be one wider (a circle stays a circle).
    if (right - left <= 48 && right - left > Math.round(box.height * dpr) + 1) { const wider = sameSides(ink, left, right + 1, now + 0.5); if (wider.off < best.off - 0.1) { best = wider; grow = 1; } }
    shift(m.p, (best.start - now - grow / 2) / dpr); lay(m);
    if (grow) { m.el.style.minWidth = `${(right - left + 1) / dpr}px`; m.p.grown = true; }
  });
}

export function centerInk(controls) {
  let queue = new Set(), frame = 0, quiet = 0, scale = window.devicePixelRatio; const placed = new Map(); // control -> what its last step was made with
  const forget = (els) => { for (const e of els) { delete e.dataset.ok; if (e.isConnected) add(e); } };
  const lastStep = (list) => { const there = list.filter((m) => m.el.isConnected && m.text.isConnected); try { fineTune(there); } catch { /* never break the page over a pixel */ } for (const m of there) placed.set(m.el, m); };
  // Boxes move later on too (a scroll bar comes, a column gets wider, the window changes size). When nothing has changed for a
  // moment, the labels that now start somewhere else between two pixels than when they were placed get their last step again.
  const later = (ms) => { clearTimeout(quiet); quiet = setTimeout(() => {
    const dpr = window.devicePixelRatio; if (dpr !== scale) { scale = dpr; forget(document.querySelectorAll('[data-ok]')); return; } // another zoom: a pixel has another size
    const off = []; for (const [el, m] of placed) { if (!el.isConnected || !m.text.isConnected) { placed.delete(el); continue; } const b = el.getBoundingClientRect(); if (b.width && Math.abs((((b.left * dpr - m.at) % 1) + 1.5) % 1 - 0.5) > 0.04) off.push(m); }
    if (off.length) lastStep(off);
  }, ms); };
  function add(root) {
    if (root.nodeType !== 1) root = root.parentElement; if (!root) return;
    queue.add(root);
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0; const roots = queue; queue = new Set(); later(400);
      const els = new Set();
      for (const r of roots) { if (!r.isConnected) continue; const own = r.closest(controls); if (own) els.add(own); for (const e of r.querySelectorAll(controls)) els.add(e); }
      let moved = []; // read first, then written, then measured together: one layout for all of them
      for (const e of els) { try { const m = opticalCentre(e); if (m) moved.push(m); } catch { /* the same */ } }
      if (!moved.length) return;
      for (const m of moved) { lay(m); if (m.p.grown) { m.el.style.minWidth = ''; m.p.grown = false; } }
      // A dialog opens with a short zoom, and a width read meanwhile is a zoomed one: rounding that made nearly every button of a
      // dialog a broken number of pixels wide. What moves (or changes its colour) is measured when it has come to rest.
      const busy = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.target && !a.effect.pseudoElement && a.effect.getComputedTiming().endTime !== Infinity);
      const moving = busy.filter((a) => moved.some((m) => a.effect.target.contains(m.el)));
      if (moving.length) { const late = moved.filter((m) => moving.some((a) => a.effect.target.contains(m.el))).map((m) => m.el); Promise.allSettled(moving.map((a) => a.finished)).then(() => forget(late)); moved = moved.filter((m) => !late.includes(m.el)); }
      const dpr = window.devicePixelRatio || 1; const widths = moved.map((m) => m.el.getBoundingClientRect().width * dpr);
      moved = moved.filter((m, i) => {
        const w = widths[i]; if (!w) { delete m.el.dataset.ok; return false; } // not shown yet: again when it is
        const by = Math.ceil(w - 0.02) - w, half = Math.round(by * 32) / 64; if (by > 0.02) { m.p.nl += half / dpr; m.p.nr += (by - half) / dpr; lay(m); } // (each side in whole 64ths, see lay)
        return m.text;
      });
      if (moved.length) requestAnimationFrame(() => lastStep(moved)); // the next frame has every box in its place
    });
  }
  new MutationObserver((list) => { for (const m of list) { if (m.type === 'attributes' && m.attributeName === 'style') continue; add(m.target); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  addEventListener('resize', () => later(150));
  // A font that came later: its letters have another shape than the ones measured so far.
  document.fonts?.addEventListener('loadingdone', () => { textInkCache.clear(); sideCache.clear(); forget(document.querySelectorAll('[data-ok]')); });
  add(document.body);
}
