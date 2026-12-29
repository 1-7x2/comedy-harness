// create_image on a phone (Comedy Chat). A PC draws a picture in a hidden browser of its own (renderhost.js); a phone's server
// already runs in one (android/web/engine.js), so it draws there: the svg, or the html with its css inside an svg, as a picture on
// a canvas. A drawing that is shown as a picture runs no scripts and loads nothing from anywhere, whatever is written in it.
import { MAX_PIXEL_CHECK, analyzeSvgRefs, finalizeChecks, formatSvgDomProblems, imageProblems, pixelStats } from './checks.js';
import { decodePng, encodeIco } from './png.js';

const NS = 'http://www.w3.org/2000/svg'; const TYPES = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', webp: 'image/webp' };
const clean = (s) => String(s).replace(/^\s*<\?xml[^>]*\?>\s*/i, '').replace(/^\s*<!DOCTYPE[^>]*>\s*/i, '');

// The svg as a file that stands by itself, in the size asked for. -> { root } or { problem } (what an XML reader says about it)
function svgRoot(svg, width, height) {
  let text = clean(svg); if (!/<svg[^>]*\sxmlns=/i.test(text)) text = text.replace(/<svg\b/i, `<svg xmlns="${NS}"`); if (/xlink:/.test(text) && !/xmlns:xlink=/.test(text)) text = text.replace(/<svg\b/i, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'); const wrong = doc.querySelector('parsererror'); let root = doc.documentElement; let problem = '';
  if (wrong || root.localName !== 'svg') { // read the way a page reads it, which forgives an open tag
    problem = wrong ? wrong.textContent.replace(/\s+/g, ' ').replace(/^.*?(error on line)/, '$1').replace(/Below is a rendering.*$/, '').trim().slice(0, 160) : 'no svg element';
    root = new DOMParser().parseFromString(clean(svg), 'text/html').querySelector('svg'); if (!root) return { root: null, problem };
  }
  if (!root.hasAttribute('viewBox')) { const w = parseFloat(root.getAttribute('width')); const h = parseFloat(root.getAttribute('height')); root.setAttribute('viewBox', `0 0 ${w > 0 && h > 0 ? `${w} ${h}` : `${width} ${height}`}`); }
  root.setAttribute('width', String(width)); root.setAttribute('height', String(height)); return { root, problem };
}
function pageRoot({ html, css = '', libs = [] }, width, height, warnings) {
  if (libs?.length) throw new Error(`On a phone there are no libraries (${libs.join(', ')}): draw it as svg instead (svg: "<svg viewBox=…>…</svg>").`);
  const doc = new DOMParser().parseFromString(String(html), 'text/html'); if (doc.querySelector('script')) { warnings.push('Scripts don’t run in a picture on a phone, so they were left out: write what they would draw as html or svg.'); doc.querySelectorAll('script').forEach((x) => x.remove()); }
  const style = doc.createElement('style'); style.textContent = `html, body { margin: 0; padding: 0; } html { height: 100%; } body { min-height: 100%; box-sizing: border-box; display: flow-root; } ${css}`; /* (a page's background fills the window, however little is on it) */ doc.head.prepend(style); return new DOMParser().parseFromString(`<svg xmlns="${NS}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject x="0" y="0" width="${width}" height="${height}">${new XMLSerializer().serializeToString(doc.documentElement)}</foreignObject></svg>`, 'image/svg+xml').documentElement;
}

async function draw(root, { width, height, scale = 1, background = 'transparent', format = 'png', quality = 0.92, timeoutMs = 30000, signal }) {
  signal?.throwIfAborted?.();
  const img = new Image(); const text = new XMLSerializer().serializeToString(root);
  await new Promise((ok, no) => {
    const done = (fn, v) => { clearTimeout(late); signal?.removeEventListener?.('abort', onAbort); fn(v); };
    const onAbort = () => done(no, signal.reason || new Error('Render aborted'));
    const late = setTimeout(() => done(no, new Error('The picture took too long to draw: make it simpler.')), timeoutMs);
    signal?.addEventListener?.('abort', onAbort, { once: true });
    img.onload = () => done(ok);
    img.onerror = () => done(no, new Error('The picture could not be drawn: the svg is not one a browser can open.'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  });
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(width * scale)); c.height = Math.max(1, Math.round(height * scale)); const g = c.getContext('2d');
  if (background && background !== 'transparent') { g.fillStyle = '#ffffff'; g.fillStyle = background; g.fillRect(0, 0, c.width, c.height); } g.drawImage(img, 0, 0, c.width, c.height);
  const as = async (type) => { const b = await new Promise((r) => { c.toBlob(r, type, quality); }); if (!b) throw new Error('The picture is too big for this phone: make it smaller.'); return Buffer.from(await b.arrayBuffer()); };
  const mime = Object.hasOwn(TYPES, format) ? TYPES[format] : 'image/png'; const bytes = await as(mime); return { bytes, mime, width: c.width, height: c.height, png: mime === 'image/png' ? bytes : await as('image/png') };
}
async function look(drawn, { svg = '', problem = '', kind, width, height }) {
  const said = []; if (problem) said.push(...formatSvgDomProblems({ hasSvg: problem !== 'no svg element', parserError: problem }, { width, height }).structural);
  if (svg) { try { const r = analyzeSvgRefs(svg); said.push(...r.brokenRefs, ...r.duplicateIds); } catch { /* not one to read */ } } try { if (drawn.width * drawn.height <= MAX_PIXEL_CHECK) said.push(...imageProblems(pixelStats(await decodePng(drawn.png)), { kind })); } catch { /* only the look is missing */ } return finalizeChecks(said);
}
async function one(o, width, height, kind, warnings) {
  const { root, problem = '' } = o.svg ? svgRoot(o.svg, width, height) : { root: pageRoot(o, width, height, warnings) };
  if (!root) throw new Error(`No <svg> element found: wrap the drawing in <svg viewBox="0 0 ${width} ${height}" xmlns="${NS}">...</svg>.`);
  const drawn = await draw(root, { ...o, width, height }); return { ...drawn, checks: async () => look(drawn, { svg: o.svg, problem, kind, width, height }) };
}

export async function renderImage(o = {}) { const warnings = []; const r = await one(o, o.width, o.height, o.svg ? 'svg' : 'html', warnings); o.signal?.throwIfAborted?.(); return { bytes: r.bytes, mime: r.mime, width: r.width, height: r.height, warnings, consoleErrors: [], checks: await r.checks() }; }
export async function renderIcon(o = {}) {
  const rawSizes = o.sizes?.length ? o.sizes.map((n) => Math.round(Number(n))).filter((n) => Number.isInteger(n) && n >= 1 && n <= 256) : [];
  const sizes = rawSizes.length ? rawSizes : [16, 24, 32, 48, 64, 128, 256]; const warnings = []; const pngs = []; let checks = [];
  for (const size of sizes) { o.signal?.throwIfAborted?.(); const r = await one({ ...o, format: 'png' }, size, size, 'icon', warnings); pngs.push({ size, bytes: r.bytes }); if (size === Math.max(...sizes)) checks = await r.checks(); }
  return { ico: encodeIco(pngs.map((p) => ({ size: p.size, png: p.bytes }))), pngs, warnings: [...new Set(warnings)], consoleErrors: [], checks };
}
const onlyOnPc = async () => { throw new Error('Videos and 3D are made in Comedy Harness on a PC, not on a phone. A picture (create_image) works here.'); };
export const renderVideo = onlyOnPc; export const renderFilm = onlyOnPc; export const probeFilm = onlyOnPc; export const render3d = onlyOnPc;
