// SVG as text, for create_image (lib/media/index.js): make a drawing a proper .svg file, find its named parts, and
// change one of them without sending the whole drawing again. No DOM: the text is scanned tag by tag, and what is not
// changed stays exactly as it was written.
import { planEdit } from '../edit.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
// A comment, CDATA, <?xml ... ?>, <!DOCTYPE ...>, or a tag whose quoted attributes may hold a ">".
const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:"[^"]*"|'[^']*'|[^"'<>])*?)(\/?)>/g;
const unescapeXml = (s) => String(s).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const escapeAttr = (s) => String(s).replace(/&(?!#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const ID = /\sid\s*=\s*(?:"([^"]*)"|'([^']*)')/;
// Elements that only define things for others to use: not parts of the picture someone would name.
const DEFINES = new Set(['defs', 'linearGradient', 'radialGradient', 'stop', 'filter', 'clipPath', 'mask', 'pattern', 'marker', 'symbol', 'style', 'script', 'title', 'desc', 'metadata', 'animate', 'animateTransform', 'animateMotion', 'set', 'mpath']);

// Every element, in document order: { tag, id, start, openEnd, closeStart, end, empty, defines, depth }.
function elements(svg) {
  const out = []; const stack = [];
  TOKEN.lastIndex = 0;
  let m;
  while ((m = TOKEN.exec(svg))) {
    const tag = m[2];
    if (!tag) continue;
    if (m[1]) { // a closing tag: it ends the nearest open element of that name
      let i = stack.length - 1;
      while (i >= 0 && stack[i].tag !== tag) i--;
      if (i < 0) continue;
      for (const el of stack.splice(i)) { el.closeStart = m.index; el.end = el.tag === tag ? TOKEN.lastIndex : m.index; }
      continue;
    }
    const id = ID.exec(` ${m[3]}`);
    const el = { tag, id: id ? unescapeXml(id[1] ?? id[2]) : '', start: m.index, openEnd: TOKEN.lastIndex, closeStart: TOKEN.lastIndex, end: TOKEN.lastIndex, empty: !!m[4], defines: DEFINES.has(tag) || stack.some((x) => x.defines), depth: stack.length };
    out.push(el);
    if (!el.empty) {
      stack.push(el);
      const lowerTag = tag.toLowerCase();
      if (lowerTag === 'style' || lowerTag === 'script') { // their text is not markup
        const closeRe = new RegExp(`</${lowerTag}(?=[\\s>])`, 'i');
        closeRe.lastIndex = 0;
        const mClose = closeRe.exec(svg.slice(TOKEN.lastIndex));
        if (mClose) TOKEN.lastIndex += mClose.index;
      }
    }
  }
  for (const el of stack) { el.closeStart = svg.length; el.end = svg.length; }
  return out;
}

export const looksLikeSvg = (s) => /<svg[\s>]/i.test(String(s || ''));

// The ids of the parts of the picture itself (not its gradients and filters), in drawing order.
export function svgParts(svg) {
  return [...new Set(elements(String(svg || '')).filter((e) => e.id && !e.defines && e.tag !== 'svg').map((e) => e.id))];
}

// A drawing as the text of a .svg file: it says it is SVG (a browser shows a file without the namespace as plain
// text), and ends with a new line.
export function tidySvg(svg) {
  let s = String(svg ?? '').replace(/^﻿/, '').trim();
  const open = /<svg\b(?:"[^"]*"|'[^']*'|[^"'>])*>/i.exec(s);
  if (!open) return `${s}\n`;
  let add = '';
  if (!/\sxmlns\s*=/.test(open[0])) add += ` xmlns="${SVG_NS}"`;
  if (/\sxlink:/.test(s) && !/\sxmlns:xlink\s*=/.test(open[0])) add += ` xmlns:xlink="${XLINK_NS}"`;
  if (add) s = `${s.slice(0, open.index + 4)}${add}${s.slice(open.index + 4)}`;
  return `${s}\n`;
}

// The drawing's own size: { width, height } from its viewBox, else its width and height; null when it has neither.
export function svgSize(svg) {
  const open = /<svg\b(?:"[^"]*"|'[^']*'|[^"'>])*>/i.exec(String(svg || ''))?.[0] || '';
  const vb = /\sviewBox\s*=\s*["']\s*[-+\d.eE]+[\s,]+[-+\d.eE]+[\s,]+([\d.eE+]+)[\s,]+([\d.eE+]+)/.exec(open);
  const attr = (n) => Number(new RegExp(`\\s${n}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`).exec(open)?.[1]) || 0;
  const width = vb ? Number(vb[1]) : attr('width'); const height = vb ? Number(vb[2]) : attr('height');
  return width > 0 && height > 0 ? { width, height } : null;
}

// How long one round of the drawing's animation lasts, in seconds (0: nothing in it moves).
export function svgAnimationSeconds(svg) {
  const s = String(svg || '');
  const secs = [];
  const time = (v) => { const m = /^([\d.]+)(ms|s|min)?$/.exec(v); return m ? Number(m[1]) * (m[2] === 'ms' ? 0.001 : m[2] === 'min' ? 60 : 1) : 0; };
  for (const tag of s.matchAll(/<(?:animate|animateTransform|animateMotion|set)\b(?:"[^"]*"|'[^']*'|[^"'>])*>/g)) {
    const dur = time(/\sdur\s*=\s*["']\s*([^"']+?)\s*["']/.exec(tag[0])?.[1] || '');
    const begin = time(/\sbegin\s*=\s*["']\s*([^"';]+?)\s*["';]/.exec(tag[0])?.[1] || '');
    secs.push((dur || 1) + begin);
  }
  if (/@keyframes\b/.test(s)) {
    for (const d of s.matchAll(/\banimation(?:-duration)?\s*:\s*([^;}"']+)/g)) {
      for (const one of d[1].split(',')) { const t = [...one.matchAll(/(?:^|\s)([\d.]+(?:ms|s))\b/g)].map((x) => time(x[1])); if (t.length) secs.push((t[0] || 1) + (t[1] || 0)); }
    }
  }
  return secs.length ? Math.max(...secs) : 0;
}

const quoteList = (names, n = 24) => `${names.slice(0, n).join(', ')}${names.length > n ? `, and ${names.length - n} more` : ''}`;

// Finds a part by its id ("svg" is the whole drawing when nothing has that id).
function findPart(svg, name, n) {
  const all = elements(svg);
  const want = String(name).trim().replace(/^#/, '');
  const hits = all.filter((e) => e.id === want);
  if (hits.length > 1) throw new Error(`changes[${n}]: ${hits.length} elements have the id "${want}". Give each its own id first (find and replace), then change one.`);
  if (hits.length) return hits[0];
  if (want.toLowerCase() === 'svg') { const root = all.find((e) => e.tag === 'svg'); if (root) return root; }
  const names = svgParts(svg);
  throw new Error(`changes[${n}]: no element has the id "${want}". ${names.length ? `The parts with an id: ${quoteList(names)}.` : 'Nothing in this drawing has an id.'} For anything else use {"find": "exact text from the svg", "replace": "new text"}.`);
}

function setAttributes(open, attrs, n) {
  let tag = open;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined) continue;
    if (!/^[A-Za-z_][\w:.-]*$/.test(k)) throw new Error(`changes[${n}]: "${k}" is not an attribute name.`);
    const re = new RegExp(`(\\s)${k.replace(/[.]/g, '\\.')}\\s*=\\s*(?:"[^"]*"|'[^']*')`);
    const text = v === null || v === false ? '' : `${k}="${escapeAttr(v)}"`;
    if (re.test(tag)) tag = tag.replace(re, (_, sp) => (text ? `${sp}${text}` : ''));
    else if (text) tag = tag.replace(/\s*(\/?)>$/, (_, slash) => ` ${text}${slash}>`);
  }
  return tag;
}

// Applies the changes in order and returns the new text; the first one that cannot be made throws, with what to do.
//   { part: "wing", svg: "<g id=\"wing\">...</g>" }    the part drawn again ("" or remove: true takes it out)
//   { part: "wing", set: { fill: "#c33" } }             its attributes (null takes one off)
//   { part: "head", add: "after", svg: "<g id=\"hat\">" }  something new: before (behind it), after (in front), inside
//   { find: "#ff0000", replace: "#c03030", all: true }  any text in the drawing
export function editSvg(text, changes) {
  let svg = String(text ?? '');
  const list = Array.isArray(changes) ? changes : changes && typeof changes === 'object' ? [changes] : [];
  if (!list.length) throw new Error('changes is empty. Give a list like [{"part": "wing", "set": {"fill": "#c33"}}] or [{"find": "old text", "replace": "new text"}].');
  list.forEach((c, n) => {
    if (!c || typeof c !== 'object') throw new Error(`changes[${n}] is not an object.`);
    const part = c.part ?? c.id;
    if (part != null && String(part).trim()) {
      const el = findPart(svg, part, n);
      const fresh = typeof c.svg === 'string' ? c.svg.trim() : null;
      if (fresh && looksLikeSvg(fresh) && el.tag !== 'svg') throw new Error(`changes[${n}]: svg is the new part only (like <g id="${el.id}">…</g>), not a whole <svg> document.`);
      if (c.set && typeof c.set === 'object') svg = `${svg.slice(0, el.start)}${setAttributes(svg.slice(el.start, el.openEnd), c.set, n)}${svg.slice(el.openEnd)}`;
      else if (c.add) {
        const where = String(c.add).toLowerCase();
        if (!fresh) throw new Error(`changes[${n}]: add needs svg, the new element.`);
        if (!['before', 'after', 'inside'].includes(where)) throw new Error(`changes[${n}]: add is "before" (behind the part), "after" (in front of it) or "inside" (its last child).`);
        if (el.tag === 'svg' && where !== 'inside') throw new Error(`changes[${n}]: add to the whole drawing with "inside".`);
        if (where === 'inside' && el.empty) throw new Error(`changes[${n}]: <${el.tag} id="${el.id}"> holds nothing. Use add: "after", or draw the part again as a <g>.`);
        const at = where === 'before' ? el.start : where === 'after' ? el.end : el.closeStart;
        svg = `${svg.slice(0, at)}${where === 'after' ? `\n${fresh}` : `${fresh}\n`}${svg.slice(at)}`;
      } else if (c.remove === true || fresh === '') {
        if (el.tag === 'svg') throw new Error(`changes[${n}]: that is the whole drawing. Send a new one with svg instead.`);
        svg = `${svg.slice(0, el.start)}${svg.slice(el.end)}`;
      } else if (fresh) svg = `${svg.slice(0, el.start)}${fresh}${svg.slice(el.end)}`;
      else throw new Error(`changes[${n}]: say what to do with "${part}": svg (draw it again), set (its attributes), add with svg (something new next to it), or remove: true.`);
      return;
    }
    const find = c.find ?? c.old_string;
    if (find == null || find === '') throw new Error(`changes[${n}] needs part (an element's id) or find (exact text from the svg).`);
    try { svg = planEdit(svg, { old_string: String(find), new_string: String(c.replace ?? c.new_string ?? ''), replace_all: c.all === true || c.replace_all === true }, 'the svg').next; } catch (e) {
      throw new Error(`changes[${n}]: ${String(e.message).replace(/old_string/g, 'find').replace(/new_string/g, 'replace').replace(/replace_all/g, 'all')}`);
    }
  });
  if (!looksLikeSvg(svg)) throw new Error('After these changes there is no <svg> left. Nothing was saved.');
  return svg;
}
