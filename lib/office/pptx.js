// Presentation builder: turns a plain deck description (JSON) into a 16:9 .pptx file.
// Node built-ins only. Everything is drawn with native PowerPoint shapes (and tables), so every chart, card and label
// stays editable and follows the deck's theme. 34 layouts, many with variants.
// Design rules every layout follows: one content area under the title, dark-only themes with soft card borders,
// accents drawn inside the cards (never stuck on an edge), header bands that share the card's rounded
// corners, numbers in a font with even-height figures, and the words the builder writes itself in the deck's language.
import { zip, xmlEsc, imageSize } from '../zip.js';
import { docLang, specText, labels, langTag, eaFont, fill, WIDE } from './lang.js';
import { parseInline, flattenRuns } from '../mdformat.js'; // the formatting a chat message knows (public/markdown.js)

const W = 13.333; const H = 7.5; // inches
const emu = (inch) => Math.round(inch * 914400);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
const hex = (c) => {
  const s = String(c || '').replace(/^#/, '').replace(/[^0-9a-f]/gi, '').toUpperCase();
  return (s || '000000').padStart(6, '0').slice(0, 6);
};
export function mix(a, b, t) {
  const k = clamp(Number(t) || 0, 0, 1);
  const p = (c) => [0, 2, 4].map((i) => parseInt(hex(c).slice(i, i + 2), 16) || 0);
  const [x, y] = [p(a), p(b)];
  return x.map((v, i) => clamp(Math.round(v + (y[i] - v) * k), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
// Relative luminance, and the text colour that reads on a fill.
function lum(c) {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex(c).slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ink = (c) => (lum(c) > 0.32 ? '1A1A1A' : 'FFFFFF');
const inkOn = (c, T) => (hex(c) === hex(T.primary) ? T.onPrimary : ink(c));
// Deepen a fill toward bg so white text on top stays crisp and consistent across themes.
function whiteReady(c, bg, maxLum = 0.195) {
  if (lum(c) <= maxLum) return hex(c);
  let lo = 0; let hi = 1;
  for (let k = 0; k < 16; k++) {
    const mid = (lo + hi) / 2;
    if (lum(mix(c, bg, mid)) > maxLum) lo = mid; else hi = mid;
  }
  return mix(c, bg, hi);
}

// ------------------------------------------------------------------ themes (dark only)
const theme = (id, name, o) => ({ id, name, fontTitle: 'Segoe UI Semibold', fontBody: 'Segoe UI', dark: true, onPrimary: 'FFFFFF', ...o });
export const THEMES = {
  comedy_noir: theme('comedy_noir', 'Comedy Noir', { bg: '1F1F1F', bg2: '141414', surface: '2A2A2A', surface2: '3A3A3A', primary: 'ED2553', secondary: 'F7A8B8', secondFill: 'B83260', text: 'F5F5F5', muted: 'A3A3A3' }),
  midnight: theme('midnight', 'Midnight Executive', { bg: '0F172A', bg2: '0A0F1D', surface: '1B2538', surface2: '2C3A52', primary: '0284C7', secondary: '818CF8', secondFill: '5B67CA', text: 'F1F5F9', muted: '94A3B8' }),
  evergreen: theme('evergreen', 'Evergreen', { bg: '0B1F17', bg2: '06140F', surface: '133024', surface2: '1F4A38', primary: '058A5F', secondary: '6EE7B7', secondFill: '0D7A6E', text: 'ECFDF5', muted: '9FCDB9' }),
  ocean: theme('ocean', 'Deep Ocean', { bg: '06202B', bg2: '03141B', surface: '0D3140', surface2: '17485C', primary: '0783A3', secondary: '5EEAD4', secondFill: '0E8078', text: 'ECFEFF', muted: '8FC1CC' }),
  ember: theme('ember', 'Ember', { bg: '1C1210', bg2: '120B0A', surface: '2A1C19', surface2: '402B26', primary: 'D94E0A', secondary: 'FBBF24', secondFill: 'B45309', text: 'FFF7ED', muted: 'C7A99B' }),
  amethyst: theme('amethyst', 'Amethyst', { bg: '171226', bg2: '0E0A19', surface: '231B3A', surface2: '352A57', primary: '9B42F5', secondary: 'F472B6', secondFill: 'C23685', text: 'F5F3FF', muted: 'B3A6D6' }),
  terminal: theme('terminal', 'Terminal', { bg: '0B0F0C', bg2: '050806', surface: '121A14', surface2: '1F2E24', primary: '149243', secondary: 'A3E635', secondFill: '4D8A1A', text: 'E7F5EA', muted: '7FA08A', fontTitle: 'Consolas', fontBody: 'Consolas' }),
};
// Each hint: whole-word keywords (must end at a word boundary) | prefix keywords (stems like "financ").
const hint = (whole, prefix) => new RegExp(`\\b(?:(?:${whole})\\b${prefix ? `|(?:${prefix})` : ''})`, 'i');
const THEME_HINTS = [
  [hint('q[1-4]', 'financ|revenue|profit|quarter|invest|budget|sales|market|kpi|board|earnings|forecast|corporate|enterprise|consult|strategy|proposal|business plan|stakeholder'), 'midnight'],
  [hint('(?!)', 'nature|environment|climate|sustainab|green|forest|agricultur|plant|garden|ecolog'), 'evergreen'],
  [hint('ocean|sea|marine|water|cloud computing|network|data center|research|thesis|academic|history|literature|philosoph|study|paper|universit|science'), 'ocean'],
  [hint('code|coding|program|developer|software|api|devops|linux|hacker|cyber|terminal|git'), 'terminal'],
  [hint('startup|pitch|launch|energy|fire|sport|fitness', 'food|coffee|restaurant|recipe|cook|bak|autumn|craft|wood|cheese|keju|queso|fromage|käse'), 'ember'],
  [hint('ai|space|galaxy|future|magic|fantasy|dream'), 'amethyst'],
  [hint('kids?|children|school|classroom|fun|party|birthday|game night|design|fashion|beauty|wedding|art|music|creative|brand|minimal|black and white|monochrome|simple|clean'), 'comedy_noir'],
];
export function pickTheme(requested, topicText = '') {
  const key = String(requested || '').toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '');
  if (own(THEMES, key)) return THEMES[key];
  const byName = Object.values(THEMES).find((t) => key && (t.name.toLowerCase().replace(/[^a-z]+/g, '_') === key || key.includes(t.id)));
  if (byName) return byName;
  if (/\b(dark|black|night|light|white|bright)\b/i.test(requested || '')) return THEMES.comedy_noir;
  for (const [re, id] of THEME_HINTS) if (re.test(topicText)) return THEMES[id];
  return THEMES.comedy_noir;
}
// The theme as one deck uses it: derived colours, the font for numbers, and the deck's language.
function deckTheme(base, lang) {
  const T = { ...base };
  // Georgia draws old-style figures (a short "1", a dropping "5"): numbers use the body font there.
  T.fontNum = /Georgia/i.test(base.fontTitle) ? (/Georgia/i.test(base.fontBody) ? 'Cambria' : base.fontBody) : base.fontTitle;
  T.titleBold = /Calibri|Trebuchet|Consolas|Cambria/i.test(base.fontTitle);
  T.line = T.dark ? mix(T.surface, T.text, 0.1) : mix(T.bg, T.text, 0.12);
  T.rule = T.dark ? mix(T.bg, T.text, 0.18) : mix(T.bg, T.text, 0.14);
  T.shadow = !T.dark;
  T.soft = mix(T.primary, T.surface, T.dark ? 0.8 : 0.88); // a quiet tint of the main colour, for tiles and panels
  T.second = lum(T.secondary) > 0.75 && !T.dark ? mix(T.secondary, T.text, 0.4) : T.secondary;
  T.secondFill = base.secondFill || whiteReady(T.second, T.bg, 0.195);
  T.mutedFill = mix(T.surface2, T.text, 0.12);
  T.lang = lang; T.tag = langTag(lang); T.ea = eaFont(lang); T.L = labels(lang);
  return T;
}
// Series colours: the two theme colours, then lighter and deeper versions of each (never a muddy mix of the two).
const chartColors = (T) => [T.primary, T.second, mix(T.primary, T.bg, 0.45), mix(T.second, T.bg, 0.45), mix(T.primary, T.text, 0.35), mix(T.second, T.text, 0.35), mix(T.text, T.bg, 0.5), mix(T.primary, T.bg, 0.7)];
// Steps of one colour, from full strength to a lighter (or, on dark themes, deeper) tone.
const ramp = (T, i, n) => mix(T.primary, T.bg, n > 1 ? (i / (n - 1)) * 0.5 : 0);

// ------------------------------------------------------------------ text helpers
const plain = (v) => String(v ?? '').replace(/\r/g, '').replace(/^\s*(?:[-*•▪◦·–]|\d{1,2}[.)])\s+/, '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
// "**bold** rest" -> runs (only the marked part is bold; the rest follows the paragraph), read as a chat message reads
// it: also *italic*, ~~crossed out~~, ++underlined++, ==marked==, <small>, raised x^2^ and low H~2~O, `code`.
function runsOf(text) {
  const out = flattenRuns(parseInline(String(text ?? '')), {}, { showLinkUrl: true }) // a link keeps its address: a slide has nothing to click
    .map((r) => (r.br ? { text: ' ' } : r))
    .filter((r) => r.text)
    .map((r) => ({
      text: r.text,
      ...(r.bold ? { bold: true } : {}), ...(r.italic ? { italic: true } : {}), ...(r.strike ? { strike: true } : {}),
      ...(r.underline || r.link ? { underline: true } : {}), ...(r.mark ? { mark: true } : {}), ...(r.small ? { small: true } : {}),
      ...(r.sup ? { baseline: 30000 } : r.sub ? { baseline: -25000 } : {}), ...(r.code ? { font: 'Consolas' } : {}),
    }));
  return out.length ? out : [{ text: '' }];
}
const stripMd = (t) => runsOf(plain(t)).map((r) => r.text).join('');
// Rough text measuring (no font metrics here): an average glyph width as a share of the font size; Chinese, Japanese
// and Korean characters take a full square each and may break anywhere.
const glyph = (bold) => (bold ? 0.6 : 0.53);
const TOKENS = new RegExp(`${WIDE.source}|[^\\s${WIDE.source.slice(1, -1)}]+|\\s+`, 'g');
function emWidth(word, bold) { let w = 0; for (const ch of word) w += WIDE.test(ch) ? 1 : glyph(bold); return w; }
function linesFor(text, widthIn, pt, bold) {
  const cap = Math.max(2, (widthIn * 72) / pt);
  let lines = 0;
  for (const para of String(text).split('\n')) {
    let cur = 0; let n = 1;
    for (const tok of para.match(TOKENS) || []) {
      if (/^\s+$/.test(tok)) { if (cur) cur += glyph(bold); continue; }
      const w = emWidth(tok, bold);
      if (cur + w > cap && cur > 0) { n++; cur = 0; }
      cur += w;
      while (cur > cap) { n++; cur -= cap; }
    }
    lines += n;
  }
  return lines;
}
// Largest font size (between max and min) at which the text fits the box.
function fit(text, widthIn, heightIn, max, min = 10, bold = false, lineH = 1.2) {
  for (let pt = max; pt > min; pt -= pt > 28 ? 2 : 1) {
    if (linesFor(text, widthIn, pt, bold) * pt * lineH <= heightIn * 72) return pt;
  }
  return min;
}
const units = (s) => { let u = 0; for (const ch of String(s)) u += WIDE.test(ch) ? 2 : 1; return u; };
const cut = (t, n) => {
  const s = stripMd(t);
  if (units(s) <= n) return s;
  let u = 0; let i = 0;
  for (const ch of s) { u += WIDE.test(ch) ? 2 : 1; if (u > n - 1) break; i += ch.length; }
  return `${s.slice(0, i).replace(/[\s,;:.]+\S*$/, '')}…`;
};

// ------------------------------------------------------------------ numbers
export function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v ?? '').replace(/,/g, '').trim();
  const m = s.match(/(-?\d+(?:\.\d+)?)\s*(k|thousand|m|mn|million|b|bn|billion|t|trillion)?\b/i);
  if (!m) return 0;
  const mult = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 }[(m[2] || '').toLowerCase()] || 1;
  const n = Number(m[1]) * mult;
  return Number.isFinite(n) ? n : 0;
}
function fmtNum(v, pre = '', unit = '') {
  if (v === 0) return '0';
  const a = Math.abs(v);
  const r = (x, d) => String(Number(x.toFixed(d)));
  const body = a >= 1e12 ? `${r(v / 1e12, 1)}T` : a >= 1e9 ? `${r(v / 1e9, 1)}B` : a >= 1e6 ? `${r(v / 1e6, 1)}M` : a >= 1e4 ? `${r(v / 1e3, 1)}K` : a >= 100 ? r(v, 0) : r(v, a < 10 ? 2 : 1);
  const sep = unit && /^[\p{L}]/u.test(unit) && unit.length > 1 ? ' ' : '';
  return `${pre}${body}${sep}${unit}`;
}
function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
// 1, 2, 2.5, 5 times a power of ten
function roundStep(v) { if (v <= 0) return false; const m = v / 10 ** Math.floor(Math.log10(v) + 1e-9); return [1, 2, 2.5, 5, 10].some((x) => Math.abs(m - x) < 1e-6); }
// "+12%" -> "▲ 12%", "-3%" -> "▼ 3%"
const trendText = (t) => (/^\s*\+/.test(t) ? `▲ ${t.replace(/^\s*\+\s*/, '')}` : /^\s*[-−–]\s*\d/.test(t) ? `▼ ${t.replace(/^\s*[-−–]\s*/, '')}` : t);

const BODY = 1.22; // body text scale: readable from the back of a room
// Rendered height (pt) of a bulleted list in PowerPoint (lineH 1.1 × ~1.33 em font line-box ≈ 1.46 × pt).
const bulletsPt = (list, w, pt) => list.reduce((n, t, i) => n + linesFor(t, Math.max(0.5, w - 0.34), pt, false) * pt * 1.46 + (i < list.length - 1 ? pt * 0.55 : 0), 0);
function bulletFitSize(items, w, h, baseSize = 20, minSize = 11) {
  const list = items.map(stripMd).filter(Boolean);
  let size = Math.round(baseSize * BODY);
  const floor = Math.round(minSize * 1.1);
  while (size > floor && bulletsPt(list, w, size) > h * 72) size -= 1;
  return size;
}
// Card body height (inches) needed for the tallest wrapped bullet list, with balanced top/bottom padding.
function listH(lists, textW, baseSize, topPad = 0.32, botPad = 0.38) {
  const pt = Math.round(baseSize * BODY);
  const maxIn = Math.max(...lists.map((l) => {
    const clean = l.slice(0, 6).map(stripMd).filter(Boolean);
    return clean.length ? bulletsPt(clean, textW, pt) / 72 : 0;
  }), 0.6);
  return topPad + maxIn + botPad;
}
// A block of height h inside an area, a little above the middle.
const seat = (a, h, k = 0.3) => ({ ...a, y: a.y + (a.h - h) * k, h });
// Shared font size for s.label() across sibling cards so every card in a row/grid matches.
function sharedLabelSize(texts, w, h, o = {}) {
  const list = texts.map(stripMd).filter(Boolean);
  const max = Math.round((o.size ?? 16) * BODY);
  const min = Math.round((o.min ?? 9) * 1.15);
  const iw = Math.max(0.2, w - 2 * (o.inset ?? 0)); const ih = Math.max(0.15, h - 2 * (o.inset ?? 0));
  return list.length ? Math.min(...list.map((t) => fit(t, iw, ih, max, min, o.bold, o.lineH ?? 1.15))) : max;
}
// Width of a rounded chip label (inches), shared by chip() and callers reserving space beside it.
const chipWidth = (text, size = 11) => (emWidth(stripMd(text), true) * size) / 72 + 0.34;

// ------------------------------------------------------------------ shape writer
class Slide {
  constructor(T) { this.T = T; this.xml = []; this.id = 2; this.media = []; }
  fillXml(o) {
    if (o.grad) return `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${hex(o.grad[0])}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${hex(o.grad[1])}"/></a:gs></a:gsLst><a:lin ang="${Math.round((o.grad[2] ?? 90) * 60000)}" scaled="0"/></a:gradFill>`;
    if (!o.fill) return '<a:noFill/>';
    return `<a:solidFill><a:srgbClr val="${hex(o.fill)}">${o.alpha != null && o.alpha < 1 ? `<a:alpha val="${Math.round(o.alpha * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>`;
  }
  lineXml(o) {
    if (!o.line) return '<a:ln><a:noFill/></a:ln>';
    return `<a:ln w="${Math.round((o.lineW ?? 1) * 12700)}"${o.cap ? ' cap="rnd"' : ''}><a:solidFill><a:srgbClr val="${hex(o.line)}">${o.lineAlpha != null ? `<a:alpha val="${Math.round(o.lineAlpha * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>${o.dash ? `<a:prstDash val="${o.dash === true ? 'dash' : o.dash}"/>` : ''}${o.cap ? '<a:round/>' : ''}${o.arrow ? '<a:tailEnd type="triangle" w="med" len="med"/>' : ''}</a:ln>`;
  }
  effectXml(o) {
    if (!o.shadow) return '';
    return `<a:effectLst><a:outerShdw blurRad="${emu(0.16)}" dist="${emu(0.035)}" dir="5400000" algn="t" rotWithShape="0"><a:srgbClr val="000000"><a:alpha val="${o.shadow === 'strong' ? 16000 : 8000}"/></a:srgbClr></a:outerShdw></a:effectLst>`;
  }
  sp(x, y, w, h, geom, o = {}, body = '') {
    const id = this.id++;
    const rot = o.rot ? ` rot="${Math.round(o.rot * 60000)}"` : '';
    this.xml.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm${rot}><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${Math.max(1, emu(w))}" cy="${Math.max(1, emu(h))}"/></a:xfrm>${geom}${this.fillXml(o)}${this.lineXml(o)}${this.effectXml(o)}</p:spPr>${body || `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="${this.T.tag}"/></a:p></p:txBody>`}</p:sp>`);
  }
  // A preset shape; adj: { adj: n } or { adj1: n, adj2: n, ... } in the preset's own units.
  shape(x, y, w, h, prst, o = {}, adj = {}) {
    const gd = Object.entries(adj).map(([k, v]) => `<a:gd name="${k}" fmla="val ${Math.round(v)}"/>`).join('');
    this.sp(x, y, w, h, `<a:prstGeom prst="${prst}"><a:avLst>${gd}</a:avLst></a:prstGeom>`, o);
  }
  rect(x, y, w, h, o = {}) {
    if (o.r) this.shape(x, y, w, h, 'roundRect', o, { adj: clamp((o.r / Math.min(w, h)) * 100000, 0, 50000) });
    else this.shape(x, y, w, h, 'rect', o);
  }
  // A band whose top corners match a card's rounded corners (radius r) and whose bottom is square.
  topRound(x, y, w, h, r, o = {}) { this.shape(x, y, w, h, 'round2SameRect', o, { adj1: clamp((r / Math.min(w, h)) * 100000, 0, 50000), adj2: 0 }); }
  oval(x, y, w, h, o = {}) { this.shape(x, y, w, h, 'ellipse', o); }
  // A freeform through points (inches). closed: filled polygon; open: a stroked line.
  poly(pts, o = {}, closed = true) {
    const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs); const y0 = Math.min(...ys);
    const w = Math.max(Math.max(...xs) - x0, 0.001); const h = Math.max(Math.max(...ys) - y0, 0.001);
    const pt = (p) => `<a:pt x="${emu(p[0] - x0)}" y="${emu(p[1] - y0)}"/>`;
    const path = `<a:moveTo>${pt(pts[0])}</a:moveTo>${pts.slice(1).map((p) => `<a:lnTo>${pt(p)}</a:lnTo>`).join('')}${closed ? '<a:close/>' : ''}`;
    const geom = `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${Math.max(1, emu(w))}" h="${Math.max(1, emu(h))}"${closed ? '' : ' fill="none"'}>${path}</a:path></a:pathLst></a:custGeom>`;
    this.sp(x0, y0, w, h, geom, o);
  }
  line(x1, y1, x2, y2, o = {}) { this.poly([[x1, y1], [x2, y2]], { lineW: 1, ...o, line: o.line ?? this.T.rule }, false); }
  rPr(o) {
    const T = this.T; const font = o.font ?? T.fontBody;
    return `<a:rPr lang="${T.tag}" sz="${Math.round(o.size * 100)}" b="${o.bold ? 1 : 0}" i="${o.italic ? 1 : 0}"${o.strike ? ' strike="sngStrike"' : ''}${o.underline ? ' u="sng"' : ''}${o.baseline ? ` baseline="${o.baseline}"` : ''}${o.caps ? ' cap="all"' : ''}${o.spacing ? ` spc="${Math.round(o.spacing * 100)}"` : ''} dirty="0"><a:solidFill><a:srgbClr val="${hex(o.color ?? T.text)}">${o.alpha != null && o.alpha < 1 ? `<a:alpha val="${Math.round(o.alpha * 100000)}"/>` : ''}</a:srgbClr></a:solidFill>${o.mark ? '<a:highlight><a:srgbClr val="FFF59D"/></a:highlight>' : ''}<a:latin typeface="${xmlEsc(font)}"/>${T.ea ? `<a:ea typeface="${xmlEsc(T.ea)}"/>` : ''}<a:cs typeface="${xmlEsc(font)}"/></a:rPr>`;
  }
  runsXml(runs, base) { return runs.map((r) => `<a:r>${this.rPr({ ...base, bold: r.bold ?? base.bold, italic: r.italic ?? base.italic, strike: r.strike ?? base.strike, underline: r.underline, baseline: r.baseline, mark: r.mark, color: r.mark ? '1F1F1F' : r.color ?? base.color, size: r.size ?? (r.small && base.size ? base.size * 0.85 : base.size), font: r.font ?? base.font, alpha: r.alpha ?? base.alpha })}<a:t>${xmlEsc(r.text)}</a:t></a:r>`).join(''); }
  // paras: string | { text | runs, ... } | [{ text, runs, size, bold, color, align, bullet, after, font, italic, caps, spacing }]
  text(x, y, w, h, paras, o = {}) {
    const T = this.T;
    const list = (Array.isArray(paras) ? paras : [paras && typeof paras === 'object' ? paras : { text: paras }]).filter((p) => p && (p.runs?.length || String(p.text ?? '').length));
    if (!list.length) return;
    const inset = o.inset ?? 0;
    const ALIGNS = { left: 'l', center: 'ctr', right: 'r' };
    const ANCHORS = { top: 't', middle: 'ctr', bottom: 'b' };
    const ps = list.map((p) => {
      const align = own(ALIGNS, p.align ?? o.align ?? 'left') || 'l';
      const bullet = p.bullet ? `<a:buClr><a:srgbClr val="${hex(p.bulletColor ?? T.primary)}"/></a:buClr><a:buFont typeface="${xmlEsc(p.bulletFont ?? 'Arial')}"/><a:buChar char="${typeof p.bullet === 'string' ? xmlEsc(p.bullet) : '•'}"/>` : '<a:buNone/>';
      const ind = p.bullet ? ` marL="${emu(0.3)}" indent="${-emu(0.3)}"` : '';
      const base = { size: p.size ?? o.size ?? 16, bold: p.bold ?? o.bold, italic: p.italic ?? o.italic, color: p.color ?? o.color ?? T.text, font: p.font ?? o.font ?? T.fontBody, caps: p.caps ?? o.caps, spacing: p.spacing ?? o.spacing, strike: p.strike ?? o.strike, alpha: p.alpha ?? o.alpha };
      return `<a:p><a:pPr algn="${align}"${ind}><a:lnSpc><a:spcPct val="${Math.round((p.lineH ?? o.lineH ?? 1.08) * 100000)}"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="${Math.round((p.after ?? o.after ?? 0) * 100)}"/></a:spcAft>${bullet}</a:pPr>${this.runsXml(p.runs || runsOf(p.text), base)}</a:p>`;
    }).join('');
    const anchor = own(ANCHORS, o.valign ?? 'top') || 't';
    const body = `<p:txBody><a:bodyPr wrap="square"${o.vert ? ` vert="${o.vert}"` : ''} lIns="${emu(inset)}" tIns="${emu(inset)}" rIns="${emu(inset)}" bIns="${emu(inset)}" anchor="${anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${ps}</p:txBody>`;
    this.sp(x, y, w, h, '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>', {}, body);
  }
  // One line (or a few) sized to fit its box.
  label(x, y, w, h, text, o = {}) {
    const t = stripMd(text);
    if (!t) return;
    const size = o.fixedSize ?? fit(t, w - 2 * (o.inset ?? 0), h - 2 * (o.inset ?? 0), Math.round((o.size ?? 16) * BODY), Math.round((o.min ?? 9) * 1.15), o.bold, o.lineH ?? 1.15);
    // Measured without its marks; drawn with them (runsOf: bold, crossed out, raised…), unless keepMd is false.
    this.text(x, y, w, h, [{ text: o.keepMd === false ? t : plain(text) }], { ...o, size });
  }
  // A picture cropped to fill its frame.
  image(buf, x, y, w, h, r = 0) {
    const dim = imageSize(buf);
    if (!dim || !dim.w || !dim.h || w <= 0 || h <= 0) return false;
    const rid = `rId${this.media.length + 10}`;
    this.media.push({ rid, buf, ext: dim.ext });
    const boxRatio = w / h; const imgRatio = dim.w / dim.h;
    let l = 0; let t = 0;
    if (imgRatio > boxRatio) l = (1 - boxRatio / imgRatio) / 2; else t = (1 - imgRatio / boxRatio) / 2;
    const id = this.id++;
    const adj = r ? clamp((r / Math.min(w, h)) * 100000, 0, 50000) : 0;
    this.xml.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:srcRect l="${Math.round(l * 100000)}" t="${Math.round(t * 100000)}" r="${Math.round(l * 100000)}" b="${Math.round(t * 100000)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="${r ? 'roundRect' : 'rect'}"><a:avLst>${r ? `<a:gd name="adj" fmla="val ${Math.round(adj)}"/>` : ''}</a:avLst></a:prstGeom></p:spPr></p:pic>`);
    return true;
  }
  // A card. accent: a slim bar inside the left padding; top: a short bar inside the top padding.
  card(x, y, w, h, o = {}) {
    const T = this.T;
    this.rect(x, y, w, h, { fill: o.fill ?? T.surface, r: o.r ?? 0.14, line: o.line === undefined ? T.line : o.line, lineW: o.lineW ?? 0.75, shadow: o.shadow ?? T.shadow });
    if (o.accent) this.rect(x + 0.22, y + 0.24, 0.06, Math.max(0.12, h - 0.48), { fill: o.accent === true ? T.primary : o.accent, r: 0.03 });
    if (o.top) this.rect(x + 0.36, y + 0.26, 0.5, 0.06, { fill: o.top === true ? T.primary : o.top, r: 0.03 });
  }
  // A filled circle with a number or letter in it.
  badge(x, y, d, text, o = {}) {
    const T = this.T; const fillC = o.fill ?? T.primary;
    this.oval(x, y, d, d, { fill: fillC, alpha: o.alpha, line: o.line, lineW: o.lineW });
    this.text(x, y, d, d, [{ text: String(text) }], { size: o.size ?? d * 30, bold: true, color: o.color ?? inkOn(fillC, T), align: 'center', valign: 'middle', font: o.font ?? T.fontNum, lineH: 1.0 });
  }
  // A rounded square tile with a number or letter, for grids.
  tile(x, y, d, text, o = {}) {
    const T = this.T; const fillC = o.fill ?? T.soft;
    this.rect(x, y, d, d, { fill: fillC, r: d * 0.28 });
    this.text(x, y, d, d, [{ text: String(text) }], { size: o.size ?? d * 26, bold: true, color: o.color ?? (o.fill ? inkOn(fillC, T) : T.primary), align: 'center', valign: 'middle', font: o.font ?? T.fontNum, lineH: 1.0 });
  }
  // A small rounded label ("▲ 12%", "Recommended"). Returns its width.
  chip(x, y, text, o = {}) {
    const T = this.T; const size = o.size ?? 11; const t = stripMd(text);
    const w = chipWidth(t, size); const h = (size / 72) * 2.0;
    const xx = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    this.rect(xx, y, w, h, { fill: o.fill ?? T.soft, r: h / 2 });
    this.text(xx, y, w, h, [{ text: t }], { size, bold: true, color: o.color ?? T.primary, align: 'center', valign: 'middle', lineH: 1.0 });
    return w;
  }
  // A bulleted list sized to fit.
  bullets(x, y, w, h, items, o = {}) {
    const T = this.T;
    const raw = items.filter((t) => stripMd(t));
    if (!raw.length) return;
    const size = o.fixedSize ?? bulletFitSize(raw, w, h, o.size ?? 20, o.min ?? 11);
    this.text(x, y, w, h, raw.map((t, i) => ({ text: plain(t), bullet: o.bullet ?? true, bulletColor: o.bulletColor, bulletFont: o.bulletFont, after: i < raw.length - 1 ? size * 0.55 : 0 })), { size, color: o.color ?? T.text, lineH: 1.1, valign: o.valign });
  }
  // A real PowerPoint table (editable as a table). rows: [{ h, cells: [{ text, size, bold, color, fill, align, bottom }] }]
  table(x, y, widths, rows) {
    const T = this.T; const id = this.id++;
    const tw = widths.reduce((a, b) => a + b, 0); const th = rows.reduce((a, r) => a + r.h, 0);
    const ln = (side, c, w = 0.75) => (c ? `<a:${side} w="${Math.round(w * 12700)}"><a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill></a:${side}>` : `<a:${side} w="0"><a:noFill/></a:${side}>`);
    const trs = rows.map((r) => `<a:tr h="${emu(r.h)}">${r.cells.map((c) => {
      const base = { size: c.size ?? 14, bold: c.bold, color: c.color ?? T.text, font: c.font ?? T.fontBody };
      const AL = { left: 'l', center: 'ctr', right: 'r' };
      const al = own(AL, c.align || 'left') || 'l';
      return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="${al}"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc></a:pPr>${this.runsXml(runsOf(c.text ?? ''), base)}<a:endParaRPr lang="${T.tag}" sz="${Math.round(base.size * 100)}"/></a:p></a:txBody><a:tcPr marL="${emu(0.16)}" marR="${emu(0.16)}" marT="${emu(0.04)}" marB="${emu(0.04)}" anchor="ctr">${ln('lnL')}${ln('lnR')}${ln('lnT', c.top)}${ln('lnB', c.bottom, c.bottomW)}${c.fill ? `<a:solidFill><a:srgbClr val="${hex(c.fill)}"/></a:solidFill>` : '<a:noFill/>'}</a:tcPr></a:tc>`;
    }).join('')}</a:tr>`).join('');
    this.xml.push(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(tw)}" cy="${emu(th)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${widths.map((w) => `<a:gridCol w="${emu(w)}"/>`).join('')}</a:tblGrid>${trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
  }
}

// ------------------------------------------------------------------ slide content normalizing
const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const strs = (v) => arr(v).map((x) => (typeof x === 'object' && x ? (x.text ?? x.title ?? x.label ?? x.name ?? Object.values(x).filter((y) => typeof y === 'string').join(': ')) : x)).map(plain).filter(Boolean);
// "Title: explanation" -> { title, desc }
function items(v, titleKeys = ['title', 'name', 'label', 'heading', 'step', 'phase', 'level', 'stage'], descKeys = ['desc', 'description', 'text', 'detail', 'details', 'body', 'bio', 'summary']) {
  return arr(v).map((x) => {
    if (x && typeof x === 'object') {
      const title = plain(titleKeys.map((k) => x[k]).find((y) => y != null && y !== '' && typeof y !== 'object') ?? '');
      const desc = plain(descKeys.map((k) => x[k]).find((y) => y != null && y !== '' && typeof y !== 'object') ?? '');
      return { ...x, title: title || desc, desc: title ? desc : '' };
    }
    const s = stripMd(x);
    const m = s.match(/^(.{2,42}?)(?::| [-–\u2014] |：)\s*(.{4,})$/);
    // Split on what it shows; keep the formatting marks of the detail (and of a whole item) for runsOf to draw.
    const raw = plain(x);
    if (!m) return { title: stripMd(raw) === s ? raw : s, desc: '' };
    for (const sp of raw.matchAll(/:|：| [-–\u2014] /g)) {
      const left = raw.slice(0, sp.index); const right = raw.slice(sp.index + sp[0].length).replace(/^[*_]+\s*/, '').trim();
      if (stripMd(left).replace(/^[*_]+|[*_]+$/g, '').trim() === m[1].trim() && stripMd(right) === m[2]) return { title: m[1], desc: right };
    }
    return { title: m[1], desc: m[2] };
  }).filter((x) => x.title);
}
const LAYOUT_ALIAS = {
  cover: 'title', intro: 'title', title_slide: 'title', divider: 'section', section_header: 'section', chapter: 'section', toc: 'agenda', contents: 'agenda', outline: 'agenda',
  bullet: 'bullets', list: 'bullets', content: 'bullets', text: 'bullets', two_columns: 'two_column', columns: 'two_column', compare: 'comparison', versus: 'comparison', vs: 'comparison', pros_cons: 'comparison',
  kpi: 'stats', kpis: 'stats', metrics: 'stats', numbers: 'stats', metric: 'big_number', hero_number: 'big_number', number: 'big_number',
  chart_bar: 'chart', bar_chart: 'chart', chart_column: 'chart', column_chart: 'chart', chart_line: 'chart', line_chart: 'chart', chart_pie: 'chart', pie_chart: 'chart', chart_donut: 'chart', donut_chart: 'chart', chart_area: 'chart', graph: 'chart',
  analytics: 'dashboard', overview: 'dashboard', scorecard: 'dashboard', data_table: 'table', grid_table: 'table', process: 'steps', how_it_works: 'steps', workflow: 'steps', milestones: 'timeline', history: 'timeline',
  plan: 'roadmap', phases: 'roadmap', features: 'features_grid', grid: 'features_grid', pillars: 'features_grid', cards: 'features_grid', quadrant: 'matrix', quadrants: 'matrix', two_by_two: 'matrix',
  pipeline: 'funnel', conversion: 'funnel', progress_bars: 'progress', ranking: 'progress', scores: 'progress', plans: 'pricing', tiers: 'pricing', people: 'team', testimonial: 'quote', split_media: 'spotlight', highlight: 'spotlight',
  key_message: 'statement', big_idea: 'statement', picture: 'image', photo: 'image', todo: 'checklist', next_steps: 'checklist', faq: 'qa', questions: 'qa', q_and_a: 'qa', end: 'closing', thanks: 'closing', thank_you: 'closing', summary: 'closing', conclusion: 'closing',
  circle: 'cycle', circular: 'cycle', loop: 'cycle', lifecycle: 'cycle', life_cycle: 'cycle', triangle: 'pyramid', hierarchy_pyramid: 'pyramid', levels: 'pyramid', overlap: 'venn', intersection: 'venn', venn_diagram: 'venn',
  schedule: 'gantt', project_plan: 'gantt', gantt_chart: 'gantt', before: 'before_after', after: 'before_after', transformation: 'before_after', then_now: 'before_after',
  org_chart: 'hierarchy', org: 'hierarchy', organization: 'hierarchy', organisation: 'hierarchy', tree: 'hierarchy', structure: 'hierarchy',
};
export const LAYOUTS = ['title', 'section', 'agenda', 'bullets', 'two_column', 'comparison', 'stats', 'big_number', 'chart', 'dashboard', 'table', 'steps', 'timeline', 'roadmap', 'features_grid', 'swot', 'matrix', 'funnel', 'progress', 'pricing', 'team', 'quote', 'spotlight', 'statement', 'checklist', 'qa', 'image', 'closing', 'cycle', 'pyramid', 'venn', 'gantt', 'before_after', 'hierarchy'];

function normChart(d, L) {
  const raw = d.chart && typeof d.chart === 'object' ? d.chart : d;
  const asked = String(raw.type || d.chart_type || d.layout || '').toLowerCase();
  const type = /donut|doughnut/.test(asked) ? 'donut' : /pie/.test(asked) ? 'pie' : /area/.test(asked) ? 'area' : /line/.test(asked) ? 'line' : /stack/.test(asked) ? 'stacked' : /horizontal|^bar$|bar_h|hbar/.test(asked) && !/chart_bar|bar_chart/.test(asked) ? 'bar' : 'column';
  let categories = strs(raw.categories || raw.labels || raw.x);
  let series = arr(raw.series).map((s) => (Array.isArray(s) ? { values: s } : s)).filter((s) => s && typeof s === 'object').map((s, i) => ({ name: plain(s.name ?? s.label ?? fill(L.series, i + 1)), values: arr(s.values ?? s.data).map(parseNum) }));
  if (!series.length && arr(raw.values).length) series = [{ name: plain(raw.series_name || raw.label || ''), values: arr(raw.values).map(parseNum) }];
  // [{ label, value }] form
  const pts = arr(raw.data || raw.points || raw.items).filter((p) => p && typeof p === 'object' && !Array.isArray(p));
  if (!series.length && pts.length) {
    categories = pts.map((p) => plain(p.label ?? p.name ?? p.category ?? p.x ?? ''));
    series = [{ name: plain(raw.series_name || ''), values: pts.map((p) => parseNum(p.value ?? p.y ?? p.amount)) }];
  }
  const n = Math.max(0, ...series.map((s) => s.values.length));
  if (!n) return null;
  while (categories.length < n) categories.push(String(categories.length + 1));
  const max = ['pie', 'donut'].includes(type) ? 8 : 12;
  categories = categories.slice(0, Math.min(n, max));
  series = series.slice(0, 4).map((s) => ({ ...s, values: categories.map((_, i) => s.values[i] ?? 0) }));
  const sample = String(arr(raw.series)[0]?.values?.[0] ?? arr(raw.values)[0] ?? pts[0]?.value ?? '');
  const prefix = plain(raw.prefix ?? (sample.match(/^\s*([$€£¥₹]|Rp)/)?.[1] || ''));
  const unit = plain(raw.unit ?? raw.suffix ?? (/%\s*$/.test(sample) ? '%' : ''));
  return { type, categories, series, prefix, unit: unit.length > 4 ? '' : unit, axisLabel: unit.length > 4 ? unit : plain(raw.y_label || '') };
}
function normStats(v) {
  return arr(v).map((x) => {
    if (x && typeof x === 'object') return { value: plain(x.value ?? x.number ?? x.metric ?? ''), label: plain(x.label ?? x.title ?? x.name ?? ''), desc: plain(x.desc ?? x.description ?? x.note ?? ''), trend: plain(x.trend ?? x.change ?? x.delta ?? '') };
    const m = plain(x).match(/^([^\s:]+(?:\s?[%xX+])?)\s*[:\-–\u2014]?\s*(.*)$/);
    return m ? { value: m[1], label: m[2], desc: '', trend: '' } : null;
  }).filter((x) => x && x.value);
}
// "Q2", 2 or "Feb" -> a period index (0-based), or -1.
function periodIndex(v, periods) {
  if (v == null || v === '') return -1;
  if (typeof v === 'number' || /^\d+$/.test(String(v).trim())) { const n = Number(v); return n >= 1 && n <= periods.length ? n - 1 : n === 0 ? 0 : -1; }
  const s = plain(v).toLowerCase();
  const i = periods.findIndex((p) => p.toLowerCase() === s);
  return i >= 0 ? i : periods.findIndex((p) => p.toLowerCase().startsWith(s) || s.startsWith(p.toLowerCase()));
}

// Does this slide carry what its layout needs? If not it becomes a plain bullets slide (or is dropped).
function normSlide(raw, index, total, L) {
  const d = { ...raw };
  let layout = String(d.layout || d.type || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  const asked = layout;
  layout = own(LAYOUT_ALIAS, layout) || layout;
  d.title = stripMd(d.title ?? d.heading ?? d.name ?? '');
  d.subtitle = stripMd(d.subtitle ?? d.kicker ?? d.tagline ?? '');
  d.notes = plain(d.notes ?? d.speaker_notes ?? '');
  d.variant = String(d.variant || d.style || '').toLowerCase();
  d.bullets = strs(d.bullets ?? d.points ?? d.content ?? d.items ?? d.takeaways ?? d.text ?? d.body ?? d.description);
  // No layout given: the one for what the slide holds. The first one is only a title when it has nothing else ("one slide about bees"
  // was a heading, and its points were gone), and a table or a chart further on was a heading, too.
  if (!LAYOUTS.includes(layout)) {
    const has = (v) => v != null && v !== '' && (!Array.isArray(v) || v.length > 0);
    const holds = [['table', raw.table ?? raw.rows], ['chart', raw.chart ?? raw.series], ['stats', raw.stats ?? raw.kpis ?? raw.metrics], ['steps', raw.steps], ['timeline', raw.timeline ?? raw.milestones], ['roadmap', raw.phases ?? raw.roadmap], ['two_column', raw.left_bullets ?? raw.left], ['comparison', raw.pros ?? raw.compare ?? raw.options], ['swot', raw.swot], ['features_grid', raw.features], ['pricing', raw.pricing ?? raw.plans], ['team', raw.team], ['qa', raw.qa ?? raw.faq], ['quote', raw.quote], ['image', d.image]].find(([, v]) => has(v))?.[0];
    layout = holds || (index === 0 && !d.bullets.length ? 'title' : index === total - 1 && total > 2 ? 'closing' : 'bullets');
  }
  const side = (v, title) => (Array.isArray(v) ? { title, points: strs(v) } : v && typeof v === 'object' ? { title: stripMd(v.title ?? v.name ?? title), points: strs(v.points ?? v.bullets ?? v.items) } : { title, points: [] });
  const need = {
    agenda: () => (d.items = items(raw.items ?? raw.agenda ?? raw.topics ?? raw.bullets)).length,
    two_column: () => {
      d.left = { title: stripMd(raw.left_title ?? raw.left?.title ?? ''), bullets: strs(raw.left_bullets ?? raw.left?.bullets ?? raw.left?.points ?? (Array.isArray(raw.left) ? raw.left : [])) };
      d.right = { title: stripMd(raw.right_title ?? raw.right?.title ?? ''), bullets: strs(raw.right_bullets ?? raw.right?.bullets ?? raw.right?.points ?? (Array.isArray(raw.right) ? raw.right : [])) };
      return d.left.bullets.length && d.right.bullets.length;
    },
    comparison: () => {
      let cols = arr(raw.columns ?? raw.options ?? raw.compare).filter((c) => c && typeof c === 'object').map((c) => ({ title: stripMd(c.title ?? c.name ?? ''), points: strs(c.points ?? c.bullets ?? c.items ?? c.features), highlight: !!(c.highlight ?? c.recommended ?? c.winner) }));
      if (!cols.length && (raw.pros || raw.cons)) { cols = [{ title: L.pros, points: strs(raw.pros) }, { title: L.cons, points: strs(raw.cons) }]; d.variant ||= 'pros_cons'; }
      if (!cols.length && (raw.left_bullets || raw.right_bullets)) cols = [{ title: stripMd(raw.left_title || 'A'), points: strs(raw.left_bullets) }, { title: stripMd(raw.right_title || 'B'), points: strs(raw.right_bullets) }];
      if (asked === 'pros_cons') d.variant ||= 'pros_cons';
      d.columns = cols.filter((c) => c.points.length).slice(0, 3);
      return d.columns.length >= 2;
    },
    stats: () => (d.stats = normStats(raw.stats ?? raw.kpis ?? raw.metrics ?? raw.numbers).slice(0, 6)).length >= 2,
    big_number: () => {
      const one = normStats(raw.stat ? [raw.stat] : raw.stats ?? (raw.value != null ? [{ value: raw.value, label: raw.label, desc: raw.desc ?? raw.description }] : []))[0];
      d.stat = one; return !!one;
    },
    chart: () => { d.chart = normChart(raw, L); d.insights = strs(raw.insights ?? raw.bullets ?? raw.takeaways).slice(0, 4); return !!d.chart; },
    dashboard: () => { d.chart = normChart(raw, L); d.stats = normStats(raw.stats ?? raw.kpis ?? raw.metrics).slice(0, 4); d.insights = strs(raw.insights ?? raw.bullets ?? raw.takeaways).slice(0, 4); return d.stats.length >= 2 && (d.chart || d.insights.length); },
    table: () => {
      const t = raw.table && typeof raw.table === 'object' && !Array.isArray(raw.table) ? raw.table : raw;
      const rows = arr(t.rows ?? (Array.isArray(raw.table) ? raw.table : [])).map((r) => (Array.isArray(r) ? r : r && typeof r === 'object' ? Object.values(r) : [r]).map((c) => plain(c))); // the marks stay: the table draws them (runsOf)
      let cols = strs(t.columns ?? t.headers ?? t.header);
      if (!cols.length && rows.length > 1) cols = rows.shift();
      d.columns = cols.slice(0, 7); d.rows = rows.slice(0, 9).map((r) => d.columns.map((_, i) => r[i] ?? ''));
      d.highlight = Number.isInteger(t.highlight_row) ? t.highlight_row : -1;
      return d.columns.length >= 2 && d.rows.length;
    },
    steps: () => (d.steps = items(raw.steps ?? raw.process ?? raw.stages).slice(0, 6)).length >= 2,
    timeline: () => (d.timeline = arr(raw.timeline ?? raw.milestones ?? raw.events).map((x) => (x && typeof x === 'object' ? { when: plain(x.year ?? x.date ?? x.when ?? x.period ?? ''), title: stripMd(x.title ?? x.name ?? x.event ?? ''), desc: plain(x.desc ?? x.description ?? '') } : (() => { const it = items([x])[0]; return it ? { when: it.title, title: it.desc || it.title, desc: '' } : null; })())).filter((x) => x && (x.title || x.when)).slice(0, 6)).length >= 2,
    roadmap: () => (d.phases = arr(raw.phases ?? raw.roadmap ?? raw.lanes).filter((x) => x && typeof x === 'object').map((x) => ({ name: stripMd(x.name ?? x.title ?? x.phase ?? ''), period: stripMd(x.period ?? x.when ?? x.date ?? x.quarter ?? ''), items: strs(x.items ?? x.goals ?? x.bullets ?? x.tasks ?? (x.desc ? [x.desc] : [])) })).filter((x) => x.name).slice(0, 5)).length >= 2,
    features_grid: () => (d.features = items(raw.features ?? raw.cards ?? raw.pillars ?? raw.items).slice(0, 6)).length >= 2,
    swot: () => {
      const s = raw.swot && typeof raw.swot === 'object' ? raw.swot : raw;
      d.swot = { strengths: strs(s.strengths), weaknesses: strs(s.weaknesses), opportunities: strs(s.opportunities), threats: strs(s.threats) };
      return Object.values(d.swot).filter((x) => x.length).length >= 3;
    },
    matrix: () => { d.quadrants = items(raw.quadrants ?? raw.matrix ?? raw.cells).slice(0, 4); d.xAxis = stripMd(raw.x_axis ?? raw.xAxis ?? ''); d.yAxis = stripMd(raw.y_axis ?? raw.yAxis ?? ''); return d.quadrants.length === 4; },
    funnel: () => (d.stages = arr(raw.stages ?? raw.funnel ?? raw.steps).map((x) => (x && typeof x === 'object' ? { label: stripMd(x.label ?? x.name ?? x.title ?? x.stage ?? ''), value: plain(x.value ?? x.count ?? ''), desc: plain(x.desc ?? x.description ?? '') } : { label: stripMd(x), value: '', desc: '' })).filter((x) => x.label).slice(0, 6)).length >= 3,
    progress: () => (d.bars = arr(raw.bars ?? raw.progress ?? raw.items ?? raw.scores).filter((x) => x && typeof x === 'object').map((x) => ({ label: stripMd(x.label ?? x.name ?? x.title ?? ''), value: parseNum(x.value ?? x.percent ?? x.score), display: plain(x.display ?? ''), note: plain(x.note ?? x.desc ?? '') })).filter((x) => x.label).slice(0, 7)).length >= 2,
    pricing: () => (d.tiers = arr(raw.pricing ?? raw.tiers ?? raw.plans).filter((x) => x && typeof x === 'object').map((x) => ({ name: stripMd(x.name ?? x.title ?? ''), price: plain(x.price ?? ''), period: plain(x.period ?? ''), desc: plain(x.desc ?? x.description ?? ''), features: strs(x.features ?? x.bullets), highlight: !!(x.highlight ?? x.recommended ?? x.popular) })).filter((x) => x.name).slice(0, 4)).length >= 2,
    team: () => (d.team = arr(raw.team ?? raw.members ?? raw.people).filter((x) => x && typeof x === 'object').map((x) => ({ name: stripMd(x.name ?? ''), role: stripMd(x.role ?? x.title ?? ''), bio: plain(x.bio ?? x.desc ?? x.description ?? '') })).filter((x) => x.name).slice(0, 6)).length >= 2,
    quote: () => {
      const q = raw.quote && typeof raw.quote === 'object' ? raw.quote : { quote: raw.quote ?? raw.text, author: raw.author, role: raw.role };
      d.quote = { text: stripMd(q.quote ?? q.text ?? ''), author: stripMd(q.author ?? q.name ?? ''), role: stripMd(q.role ?? q.source ?? ''), takeaways: strs(q.takeaways ?? raw.takeaways).slice(0, 3) };
      return !!d.quote.text;
    },
    spotlight: () => { d.mediaTitle = stripMd(raw.media_title ?? raw.statement ?? raw.highlight ?? raw.headline ?? ''); d.points = strs(raw.media_bullets ?? raw.bullets ?? raw.points).slice(0, 5); return d.points.length >= 2; },
    statement: () => { d.statement = stripMd(raw.statement ?? raw.message ?? raw.text ?? raw.quote ?? d.title); d.support = stripMd(raw.support ?? raw.desc ?? raw.description ?? d.subtitle); return !!d.statement; },
    checklist: () => (d.checks = arr(raw.checklist ?? raw.items ?? raw.tasks ?? raw.bullets).map((x) => (x && typeof x === 'object' ? { text: stripMd(x.text ?? x.title ?? x.task ?? ''), done: !!(x.done ?? x.checked ?? (x.status === 'done')), owner: stripMd(x.owner ?? x.who ?? x.due ?? '') } : { text: stripMd(x), done: false, owner: '' })).filter((x) => x.text).slice(0, 8)).length >= 2,
    qa: () => (d.qa = arr(raw.qa ?? raw.faq ?? raw.questions).filter((x) => x && typeof x === 'object').map((x) => ({ q: stripMd(x.q ?? x.question ?? ''), a: plain(x.a ?? x.answer ?? '') })).filter((x) => x.q).slice(0, 4)).length >= 2,
    image: () => !!d.image,
    cycle: () => { d.stages = items(raw.stages ?? raw.cycle ?? raw.steps ?? raw.items ?? raw.bullets).slice(0, 6); d.center = stripMd(raw.center ?? raw.hub ?? ''); return d.stages.length >= 3; },
    pyramid: () => (d.levels = items(raw.levels ?? raw.pyramid ?? raw.tiers ?? raw.layers ?? raw.items ?? raw.bullets).slice(0, 5)).length >= 3,
    venn: () => { d.sets = items(raw.sets ?? raw.circles ?? raw.groups ?? raw.items).slice(0, 3); d.overlap = stripMd(raw.overlap ?? raw.center ?? raw.intersection ?? raw.shared ?? ''); return d.sets.length >= 2; },
    gantt: () => {
      d.periods = strs(raw.periods ?? raw.columns ?? raw.months ?? raw.quarters ?? raw.weeks).slice(0, 12);
      d.tasks = arr(raw.tasks ?? raw.rows ?? raw.items).filter((x) => x && typeof x === 'object').map((x) => {
        const s = periodIndex(x.start ?? x.from ?? x.begin, d.periods); const e = periodIndex(x.end ?? x.to ?? x.until ?? x.finish ?? x.start ?? x.from, d.periods);
        return { name: stripMd(x.name ?? x.title ?? x.task ?? ''), owner: stripMd(x.owner ?? x.who ?? x.label ?? ''), start: s, end: Math.max(s, e) };
      }).filter((x) => x.name && x.start >= 0).slice(0, 8);
      return d.periods.length >= 2 && d.tasks.length >= 2;
    },
    before_after: () => { d.before = side(raw.before ?? raw.then ?? raw.old, L.before); d.after = side(raw.after ?? raw.now ?? raw.new, L.after); return d.before.points.length && d.after.points.length; },
    hierarchy: () => {
      const r = raw.root ?? raw.top ?? raw.head;
      d.root = r && typeof r === 'object' ? { title: stripMd(r.title ?? r.name ?? ''), desc: plain(r.desc ?? r.role ?? r.description ?? '') } : { title: stripMd(r ?? d.title), desc: '' };
      d.children = arr(raw.children ?? raw.branches ?? raw.teams ?? raw.items).map((x) => (x && typeof x === 'object' ? { title: stripMd(x.title ?? x.name ?? ''), desc: plain(x.desc ?? x.role ?? x.description ?? ''), items: strs(x.items ?? x.children ?? x.members ?? x.bullets).slice(0, 4) } : { title: stripMd(x), desc: '', items: [] })).filter((x) => x.title).slice(0, 5);
      return !!d.root.title && d.children.length >= 2;
    },
  }[layout];
  if (need && !need()) layout = d.bullets.length ? 'bullets' : (d.title ? 'statement' : null);
  if (layout === 'statement' && !d.statement) { d.statement = d.title; d.support = d.subtitle; }
  if (layout === 'bullets' && !d.bullets.length) { layout = d.title ? 'section' : null; }
  // Small models often leave a slide's title out: give it a plain one that fits its layout.
  if (layout && !d.title && !['title', 'section', 'quote', 'statement', 'image', 'closing'].includes(layout)) {
    const t = L.titles;
    d.title = { big_number: d.stat?.label, chart: d.chart?.series.length === 1 && d.chart.series[0].name ? d.chart.series[0].name : t.chart, comparison: d.columns?.map((c) => c.title).filter(Boolean).join(` ${L.vs.toLowerCase()} `) || t.comparison, two_column: [d.left?.title, d.right?.title].filter(Boolean).join(` ${L.and} `) || t.two_column, spotlight: d.mediaTitle, hierarchy: d.root?.title }[layout] || t[layout] || t.fallback;
  }
  d.layout = layout;
  return layout ? d : null;
}

export function normalizeDeck(spec = {}) {
  const rawSlides = arr(spec.slides).filter((s) => s && typeof s === 'object');
  const lang = docLang(spec.language ?? spec.lang, specText(spec));
  const L = labels(lang);
  const title = stripMd(spec.title ?? spec.topic ?? rawSlides[0]?.title ?? L.presentation) || L.presentation;
  const slides = rawSlides.slice(0, 40).map((s, i) => normSlide(s, i, rawSlides.length, L)).filter(Boolean);
  if (!slides.length || slides[0].layout !== 'title') slides.unshift({ layout: 'title', title, subtitle: stripMd(spec.subtitle ?? ''), bullets: [], notes: '', variant: '' });
  if (slides.length > 40) slides.length = 40;
  if (slides.length > 2 && slides.at(-1).layout !== 'closing' && spec.closing !== false && slides.at(-1).layout === 'bullets' && /thank|summary|conclusion|takeaway|next step|q ?& ?a|questions|terima kasih|kesimpulan|gracias|merci|danke|obrigad|спасибо|ありがとう|감사|谢谢/i.test(slides.at(-1).title)) slides.at(-1).layout = 'closing';
  const topicText = `${title} ${spec.subtitle ?? ''} ${slides.map((s) => s.title).join(' ')}`;
  return { title, subtitle: stripMd(spec.subtitle ?? ''), author: stripMd(spec.author ?? ''), date: stripMd(spec.date ?? ''), theme: pickTheme(spec.theme, topicText), slides, lang };
}

// ------------------------------------------------------------------ slide frame
const MX = 0.75; const TOP = 1.95; const BOT = H - 0.8; // side margin, content top and bottom
function background(s, T, strong = false) {
  s.rect(0, 0, W, H, strong ? { grad: [T.bg, T.bg2, 60] } : { fill: T.bg });
}
function footer(s, ctx, o = {}) {
  const T = s.T; const c = o.color ?? T.muted;
  if (!o.noTitle) s.text(MX, H - 0.55, 8, 0.3, [{ text: cut(ctx.deck.title, 80) }], { size: 10, color: c });
  s.text(W - MX - 2, H - 0.55, 2, 0.3, [{ text: `${ctx.index + 1} / ${ctx.total}` }], { size: 10, color: c, align: o.align ?? 'right', font: T.fontNum });
}
// The heading every content slide shares: a kicker (or a short accent bar), the title, the footer.
function frame(s, d, ctx) {
  const T = s.T; const w = W - 2 * MX;
  background(s, T);
  if (d.subtitle) s.text(MX, 0.5, w, 0.32, [{ text: cut(d.subtitle, 110) }], { size: 12, bold: true, color: T.primary, caps: !T.ea, spacing: T.ea ? 0 : 1.4 });
  else s.rect(MX, 0.62, 0.5, 0.06, { fill: T.primary, r: 0.03 });
  const size = fit(d.title, w, 0.98, 34, 20, true, 1.04);
  s.text(MX, 0.84, w, 1.02, [{ text: d.title }], { size, bold: T.titleBold, font: T.fontTitle, lineH: 1.0 });
  footer(s, ctx);
  return { x: MX, y: TOP, w, h: BOT - TOP };
}

// ------------------------------------------------------------------ charts (drawn with shapes)
function legend(s, x, y, w, names, colors) {
  const T = s.T;
  let cx = x;
  names.forEach((n, i) => {
    const label = cut(n, 22);
    const lw = 0.32 + (emWidth(label, false) * 13) / 72;
    if (cx + lw > x + w) return;
    s.rect(cx, y + 0.08, 0.16, 0.16, { fill: colors[i], r: 0.04 });
    s.text(cx + 0.24, y, lw, 0.32, [{ text: label }], { size: 13, color: T.muted, valign: 'middle' });
    cx += lw + 0.3;
  });
}
function drawChart(s, c, x, y, w, h) {
  const T = s.T; const colors = chartColors(T); const L = T.L;
  const grid = T.dark ? mix(T.surface, T.text, 0.12) : mix(T.surface, T.text, 0.1);
  const fmt = (v) => fmtNum(v, c.prefix, c.unit);
  if (c.type === 'pie' || c.type === 'donut') {
    const vals = c.series[0].values.map((v) => Math.max(0, v));
    const sum = vals.reduce((a, b) => a + b, 0) || 1;
    const dia = Math.min(h, w * 0.46); const cx = x + dia / 2 + 0.1; const cy = y + h / 2; const r = dia / 2;
    let ang = -Math.PI / 2;
    vals.forEach((v, i) => {
      if (v <= 0) return;
      const sweep = (v / sum) * Math.PI * 2;
      const steps = Math.max(2, Math.ceil(sweep / 0.05));
      const pts = [[cx, cy]];
      for (let k = 0; k <= steps; k++) { const a = ang + (sweep * k) / steps; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
      s.poly(pts, { fill: colors[i % colors.length], line: T.surface, lineW: 2 });
      ang += sweep;
    });
    const pctOnly = c.unit === '%';
    if (c.type === 'donut') {
      s.oval(cx - r * 0.6, cy - r * 0.6, r * 1.2, r * 1.2, { fill: T.surface });
      // a share chart says its biggest part in the middle; an amount chart says its total
      const top = vals.indexOf(Math.max(...vals));
      const big = pctOnly ? `${Math.round((vals[top] / sum) * 100)}%` : fmt(sum);
      s.text(cx - r * 0.56, cy - 0.46, r * 1.12, 0.56, [{ text: big }], { size: clamp(r * 14, 16, 34), bold: true, align: 'center', valign: 'middle', font: T.fontNum });
      s.label(cx - r * 0.5, cy + 0.08, r, 0.34, pctOnly ? c.categories[top] : L.total, { size: 10, min: 8, color: T.muted, align: 'center' });
    }
    const lx = x + dia + 0.6; const lw = x + w - lx;
    const rowH = Math.min(0.6, h / c.categories.length);
    const ly = y + (h - rowH * c.categories.length) / 2;
    c.categories.forEach((cat, i) => {
      const yy = ly + i * rowH; const size = clamp(rowH * 28, 12, 17);
      s.rect(lx, yy + rowH / 2 - 0.1, 0.2, 0.2, { fill: colors[i % colors.length], r: 0.05 });
      s.text(lx + 0.34, yy, lw - 1.8, rowH, [{ text: cut(cat, 34) }], { size, valign: 'middle' });
      const pct = `${Math.round((vals[i] / sum) * 100)}%`;
      s.text(lx + lw - 1.6, yy, 1.6, rowH, [{ runs: [{ text: pct, bold: true }, ...(pctOnly ? [] : [{ text: `  ${fmt(vals[i])}`, color: T.muted, size: size - 3 }])] }], { size, align: 'right', valign: 'middle', font: T.fontNum });
      if (i < c.categories.length - 1) s.rect(lx, yy + rowH - 0.005, lw, 0.01, { fill: grid });
    });
    return;
  }
  const multi = c.series.length > 1;
  if (multi) { legend(s, x, y, w, c.series.map((z) => z.name), colors); y += 0.45; h -= 0.45; }
  const stacked = c.type === 'stacked';
  const all = stacked ? c.categories.map((_, i) => c.series.reduce((a, z) => a + Math.max(0, z.values[i]), 0)) : c.series.flatMap((z) => z.values);
  const hi = niceMax(Math.max(...all, 0)); const lo = stacked ? 0 : Math.min(0, ...all) < 0 ? -niceMax(-Math.min(...all)) : 0;
  const ticks = [4, 5, 6, 3, 2].find((g) => roundStep((hi - lo) / g)) || 4;
  const n = c.categories.length;
  if (c.type === 'bar') { // horizontal bars
    const labW = Math.min(3, Math.max(1.2, Math.max(...c.categories.map((t) => emWidth(t, false))) * 0.2));
    const px = x + labW + 0.2; const pw = w - labW - 1.1;
    const rowH = h / n; const bh = Math.min(0.46, (rowH * 0.62) / c.series.length);
    c.categories.forEach((cat, i) => {
      const yy = y + i * rowH;
      s.text(x, yy, labW, rowH, [{ text: cut(cat, 30) }], { size: clamp(rowH * 24, 11, 16), align: 'right', valign: 'middle', color: T.muted });
      c.series.forEach((z, k) => {
        const v = Math.max(0, z.values[i]); const bw = Math.max(bh, (v / hi) * pw);
        const by = yy + (rowH - bh * c.series.length) / 2 + k * bh;
        s.rect(px, by, pw, bh - 0.05, { fill: grid, r: (bh - 0.05) / 2 });
        s.rect(px, by, bw, bh - 0.05, { fill: colors[k], r: (bh - 0.05) / 2 });
        s.text(px + bw + 0.1, by - 0.03, 0.95, bh, [{ text: fmt(z.values[i]) }], { size: clamp(bh * 32, 11, 15), bold: true, valign: 'middle', font: T.fontNum });
      });
    });
    return;
  }
  const axisW = 0.8; const catH = 0.42;
  const px = x + axisW; const pw = w - axisW; const py = y + 0.25; const ph = h - catH - 0.25;
  const yOf = (v) => py + ((hi - v) / (hi - lo)) * ph;
  for (let g = 0; g <= ticks; g++) {
    const v = lo + ((hi - lo) * g) / ticks; const gy = yOf(v);
    s.rect(px, gy, pw, 0.01, { fill: grid });
    s.text(x, gy - 0.15, axisW - 0.14, 0.3, [{ text: fmt(v) }], { size: 11, color: T.muted, align: 'right', valign: 'middle', font: T.fontNum });
  }
  const gw = pw / n;
  c.categories.forEach((cat, i) => s.text(px + i * gw, py + ph + 0.08, gw, catH - 0.08, [{ text: cut(cat, Math.max(6, Math.floor(gw * 11))) }], { size: n > 8 ? 10 : 13, color: T.muted, align: 'center' }));
  if (c.type === 'line' || c.type === 'area') {
    c.series.forEach((z, k) => {
      const pts = z.values.map((v, i) => [px + gw * (i + 0.5), yOf(v)]);
      if (c.type === 'area' || !multi) s.poly([[pts[0][0], yOf(Math.max(lo, 0))], ...pts, [pts.at(-1)[0], yOf(Math.max(lo, 0))]], { fill: colors[k], alpha: c.type === 'area' ? 0.3 : 0.12 });
      if (pts.length > 1) s.poly(pts, { line: colors[k], lineW: 2.75, cap: true }, false);
      pts.forEach((p, i) => {
        s.oval(p[0] - 0.08, p[1] - 0.08, 0.16, 0.16, { fill: T.surface, line: colors[k], lineW: 2.25 });
        if (!multi && n <= 10) s.text(p[0] - 0.6, p[1] - 0.42, 1.2, 0.28, [{ text: fmt(z.values[i]) }], { size: 12, bold: true, align: 'center', font: T.fontNum });
      });
    });
    return;
  }
  const k = stacked ? 1 : c.series.length;
  const bw = Math.min(1.1, (gw * 0.66) / k);
  c.categories.forEach((_, i) => {
    let base = 0;
    c.series.forEach((z, j) => {
      const v = z.values[i];
      const bx = px + i * gw + (gw - bw * k) / 2 + (stacked ? 0 : j * bw);
      const top = stacked ? yOf(base + Math.max(0, v)) : yOf(Math.max(v, 0));
      const bot = stacked ? yOf(base) : yOf(Math.min(v, 0));
      const hh = Math.max(0.02, bot - top); const bwi = bw - (k > 1 ? 0.06 : 0.04);
      const last = stacked && j === c.series.length - 1;
      if ((!stacked || last) && v >= 0 && hh > 0.1) s.topRound(bx + 0.02, top, bwi, hh, Math.min(0.08, bwi / 4), { fill: colors[j] });
      else s.rect(bx + 0.02, top, bwi, hh, { fill: colors[j] });
      if (!stacked && n * k <= 14) s.text(bx - 0.3, (v >= 0 ? top : bot) - (v >= 0 ? 0.3 : -0.02), bw + 0.6, 0.28, [{ text: fmt(v) }], { size: 12, bold: true, align: 'center', font: T.fontNum });
      if (stacked) base += Math.max(0, v);
    });
    if (stacked && n <= 12) s.text(px + i * gw, yOf(base) - 0.3, gw, 0.28, [{ text: fmt(base) }], { size: 12, bold: true, align: 'center', font: T.fontNum });
  });
  s.rect(px, yOf(Math.max(lo, 0)), pw, 0.015, { fill: T.muted });
}

// Shared layout metrics for a row/grid of KPI stat tiles so all sibling numbers, labels, descriptions, and chips align.
function statRowLayout(stats, w, h, o = {}) {
  const pad = 0.34; const iw = w - 2 * pad; const big = h > 2.4;
  const hasLabel = stats.some((st) => st.label);
  const hasDesc = stats.some((st) => st.desc);
  const hasTrend = stats.some((st) => st.trend);
  const cSize = big ? 11 : 10;
  const ch = hasTrend ? (cSize / 72) * 2.0 : 0;
  const thChip = ch ? ch + 0.08 : 0;
  const topPad = o.top ? 0.44 : (big ? 0.24 : 0.2);
  const botPad = big ? 0.24 : 0.18;
  const tight = hasDesc && hasTrend;
  const vh = big ? (tight ? 0.68 : 0.84) : (tight ? 0.56 : 0.64);
  const lh = hasLabel ? (big ? (tight ? 0.48 : 0.56) : 0.36) : 0;
  const maxDh = Math.max(0, h - topPad - botPad - vh - 0.05 - lh - thChip - 0.06);
  const dh = hasDesc && maxDh >= 0.24 ? Math.min(big ? 0.64 : 0.44, maxDh) : 0;
  const valSize = Math.min(...stats.map((st) => fit(st.value, iw * 0.96, vh, big ? 44 : 34, 16, true, 1.0)));
  const labelSize = hasLabel ? sharedLabelSize(stats.map((st) => st.label), iw, lh, { size: big ? 16 : 14, min: 10, bold: true }) : 0;
  const descSize = dh ? sharedLabelSize(stats.map((st) => st.desc), iw, dh, { size: big ? 12 : 11, min: 9 }) : 0;
  const block = vh + 0.05 + lh + (dh ? dh + 0.05 : 0) + thChip;
  const yOff = Math.max(topPad, (h - block) / 2);
  return { pad, iw, big, cSize, ch, vh, lh, dh, valSize, labelSize, descSize, yOff };
}
// A KPI tile: big number, label, a line of detail and a trend chip, aligned uniformly with sibling tiles.
function statTile(s, st, x, y, w, h, o = {}, lay = statRowLayout([st], w, h, o)) {
  const T = s.T;
  s.card(x, y, w, h, { top: o.top });
  let ty = y + lay.yOff;
  s.text(x + lay.pad, ty, lay.iw, lay.vh, [{ text: st.value }], { size: lay.valSize, bold: true, color: T.primary, font: T.fontNum, valign: 'middle', lineH: 1.0 });
  ty += lay.vh + 0.05;
  if (lay.lh) {
    if (st.label) s.label(x + lay.pad, ty, lay.iw, lay.lh, st.label, { fixedSize: lay.labelSize, bold: true });
    ty += lay.lh;
  }
  if (lay.dh) {
    if (st.desc) s.label(x + lay.pad, ty + 0.05, lay.iw, lay.dh, st.desc, { fixedSize: lay.descSize, color: T.muted });
    ty += lay.dh + 0.05;
  }
  if (lay.ch && st.trend) s.chip(x + lay.pad, ty + 0.08, cut(trendText(st.trend), 26), { size: lay.cSize });
}
function kpiValFit(st, w) {
  const pad = 0.28;
  const trend = st.trend ? cut(trendText(st.trend), 14) : '';
  const cw = trend ? chipWidth(trend, 10) : 0;
  const vw = trend ? Math.max(0.85, w - 2 * pad - cw - 0.14) : w - 2 * pad;
  return { pad, trend, vw, size: fit(st.value, vw * 0.9, 0.66, 34, 15, true, 1.0) };
}
// A compact KPI for dashboards: number and label on the left, trend chip on the right.
function kpi(s, st, x, y, w, h, maxSize = 34, labelSize) {
  const T = s.T;
  s.card(x, y, w, h);
  const { pad, trend, vw, size } = kpiValFit(st, w);
  s.text(x + pad, y + 0.18, vw, 0.66, [{ text: st.value }], { size: Math.min(size, maxSize), bold: true, color: T.primary, font: T.fontNum, valign: 'middle', lineH: 1.0 });
  if (st.label) s.label(x + pad, y + 0.86, w - 2 * pad, h - 1.0, st.label, { size: 12, min: 9, fixedSize: labelSize, bold: true, color: T.muted });
  if (trend) s.chip(x + w - pad, y + 0.37, trend, { size: 10, align: 'right' });
}
// The "what it means" panel next to a chart: a tinted card with numbered points.
function insightsPanel(s, x, y, w, h, list, head) {
  const T = s.T;
  s.card(x, y, w, h, { fill: T.soft, line: null, shadow: false });
  s.text(x + 0.36, y + 0.3, w - 0.72, 0.32, [{ text: head }], { size: 12, bold: true, color: T.primary, caps: !T.ea, spacing: T.ea ? 0 : 1.2 });
  const top = y + 0.82; const rh = Math.min(1.3, (h - 1.0) / list.length);
  list.forEach((t, i) => {
    const yy = top + i * rh;
    s.badge(x + 0.36, yy, 0.38, i + 1, { size: 12 });
    s.label(x + 0.92, yy - 0.01, w - 1.26, rh - 0.12, t, { size: 15, min: 10, keepMd: true });
  });
}

// ------------------------------------------------------------------ layouts
const R = {};
R.title = (s, d, ctx) => {
  const T = s.T; const v = d.variant;
  const meta = [ctx.deck.author, ctx.deck.date].filter(Boolean).join('   ·   ');
  if (/center/.test(v)) {
    background(s, T, true);
    s.oval(W / 2 - 5, -6.7, 10, 10, { fill: T.primary, alpha: T.dark ? 0.15 : 0.09 });
    s.oval(W / 2 - 3.3, -4.9, 6.6, 6.6, { line: T.primary, lineW: 1.25, lineAlpha: 0.45 });
    s.rect(W / 2 - 0.45, 2.3, 0.9, 0.08, { fill: T.primary, r: 0.04 });
    s.text(1.4, 2.55, W - 2.8, 1.95, [{ text: d.title }], { size: fit(d.title, W - 2.8, 1.95, 58, 28, true, 1.08), bold: T.titleBold, align: 'center', valign: 'middle', font: T.fontTitle, lineH: 1.02 });
    if (d.subtitle) s.label(2.2, 4.6, W - 4.4, 0.9, d.subtitle, { size: 22, min: 14, color: T.muted, align: 'center' });
    if (meta) s.text(2, H - 1.05, W - 4, 0.35, [{ text: meta }], { size: 13, color: T.muted, align: 'center' });
    return;
  }
  if (/split|panel/.test(v)) {
    background(s, T);
    s.rect(0, 0, 5.6, H, { grad: [T.primary, mix(T.primary, '000000', 0.35), 60] });
    s.oval(1.5, 4.7, 3.9, 3.9, { fill: T.onPrimary, alpha: 0.08 });
    s.oval(-1.2, -1.4, 3.4, 3.4, { line: T.onPrimary, lineW: 1.25, lineAlpha: 0.3 });
    s.text(0.75, 1.2, 4.2, 4.6, [{ text: d.title }], { size: fit(d.title, 4.2, 4.6, 46, 24, true, 1.1), bold: T.titleBold, color: T.onPrimary, valign: 'middle', font: T.fontTitle, lineH: 1.04 });
    if (d.subtitle) s.label(6.4, 1.9, 6.1, 1.5, d.subtitle, { size: 26, min: 15, bold: true, valign: 'bottom' });
    s.rect(6.4, 3.62, 0.7, 0.07, { fill: T.primary, r: 0.035 });
    if (d.bullets.length) s.bullets(6.4, 3.95, 6.1, 2.3, d.bullets.slice(0, 4), { size: 17, color: T.muted });
    if (meta) s.text(6.4, H - 1.0, 6.1, 0.35, [{ text: meta }], { size: 13, color: T.muted });
    return;
  }
  background(s, T, true);
  // a soft disc, a crisp ring and a dot: the same motif in every theme's colours
  s.oval(8.7, -1.9, 7.6, 7.6, { fill: T.primary, alpha: T.dark ? 0.15 : 0.09 });
  s.oval(9.7, 2.4, 4.9, 4.9, { line: T.primary, lineW: 1.5, lineAlpha: 0.55 });
  s.oval(9.45, 5.55, 0.42, 0.42, { fill: T.primary });
  if (meta) s.text(0.9, 0.75, 7.6, 0.32, [{ text: meta }], { size: 12, bold: true, color: T.muted });
  s.rect(0.9, 2.0, 0.9, 0.09, { fill: T.primary, r: 0.045 });
  s.text(0.9, 2.25, 7.6, 2.35, [{ text: d.title }], { size: fit(d.title, 7.6, 2.35, 60, 28, true, 1.08), bold: T.titleBold, valign: 'middle', font: T.fontTitle, lineH: 1.02 });
  if (d.subtitle) s.label(0.9, 4.75, 7.4, 1.0, d.subtitle, { size: 22, min: 14, color: T.muted });
};
R.section = (s, d, ctx) => {
  const T = s.T; const pw = 4.6;
  background(s, T);
  s.rect(0, 0, pw, H, { grad: [T.primary, mix(T.primary, '000000', 0.35), 70] });
  s.oval(-1.3, H - 2.5, 4.6, 4.6, { fill: T.onPrimary, alpha: 0.07 });
  const num = String(d.number ?? ctx.sectionNo).padStart(2, '0');
  s.text(0.4, 1.5, pw - 0.8, 3.4, [{ text: num }], { size: 150, bold: true, color: T.onPrimary, font: T.fontNum, align: 'center', valign: 'middle', lineH: 0.9 });
  const tw = W - pw - 1.6; const size = fit(d.title, tw, 2.4, 46, 24, true, 1.08);
  const th = linesFor(d.title, tw, size, true) * size * 1.1 / 72 + 0.08;
  const subSize = d.subtitle ? fit(d.subtitle, tw, 1.1, 24, 15, false, 1.15) : 0;
  const sh = d.subtitle ? linesFor(d.subtitle, tw, subSize, false) * subSize * 1.2 / 72 + 0.06 : 0;
  const y = (H - (0.33 + th + (sh ? sh + 0.22 : 0))) / 2;
  s.rect(pw + 0.8, y, 0.9, 0.08, { fill: T.primary, r: 0.04 });
  s.text(pw + 0.8, y + 0.33, tw, th, [{ text: d.title }], { size, bold: T.titleBold, font: T.fontTitle, lineH: 1.02 });
  if (d.subtitle) s.text(pw + 0.8, y + 0.33 + th + 0.22, tw, sh, [{ text: d.subtitle }], { size: subSize, color: T.muted, lineH: 1.1 });
  footer(s, ctx, { noTitle: true });
};
R.agenda = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx);
  const list = d.items.slice(0, 10); const cols = list.length > 5 ? 2 : 1;
  const per = Math.ceil(list.length / cols); const gap = 0.6;
  const cw = (a.w - gap * (cols - 1)) / cols; const hasDesc = list.some((it) => it.desc);
  const rh = Math.min(hasDesc ? 0.96 : 0.8, a.h / per);
  const y0 = a.y + (a.h - rh * per) * 0.25;
  list.forEach((it, i) => {
    const x = a.x + Math.floor(i / per) * (cw + gap); const y = y0 + (i % per) * rh;
    s.text(x, y, 0.95, rh, [{ text: String(i + 1).padStart(2, '0') }], { size: clamp(rh * 32, 18, 30), bold: true, color: T.primary, font: T.fontNum, valign: 'middle', lineH: 1.0 });
    if (i % per < per - 1 && i < list.length - 1) s.rect(x + 1.05, y + rh - 0.006, cw - 1.05, 0.012, { fill: T.rule });
    if (it.desc) {
      s.label(x + 1.05, y + 0.06, cw - 1.1, rh * 0.48, it.title, { size: 18, min: 12, bold: true, valign: 'bottom' });
      s.label(x + 1.05, y + rh * 0.56, cw - 1.1, rh * 0.38, it.desc, { size: 13, min: 10, color: T.muted });
    } else s.label(x + 1.05, y, cw - 1.1, rh, it.title, { size: 19, min: 12, bold: true, valign: 'middle' });
  });
};
R.bullets = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx);
  const img = ctx.images.get(d.image);
  const w = img ? a.w * 0.56 : a.w;
  if (img) s.image(img, a.x + w + 0.4, a.y, a.w - w - 0.4, a.h, 0.16);
  const list = d.bullets.slice(0, 8); const its = items(list);
  const auto = !d.variant && list.length >= 3 && list.length <= 4 && list.every((b) => b.length < 150) && !img && ctx.index % 2 === 1;
  if (/card/.test(d.variant) || auto) {
    const n = its.length; const gap = 0.24; const hasDesc = its.some((it) => it.desc);
    const rh = Math.min(hasDesc ? 1.18 : 0.92, (a.h - gap * (n - 1)) / n);
    const y0 = a.y + (a.h - (rh * n + gap * (n - 1))) * 0.3;
    its.forEach((it, i) => {
      const y = y0 + i * (rh + gap); const tx = a.x + 0.52; const tw = w - 0.85;
      s.card(a.x, y, w, rh, { accent: true });
      if (it.desc) {
        s.label(tx, y + 0.12, tw, rh * 0.44, it.title, { size: 18, min: 12, bold: true, valign: 'bottom' });
        s.label(tx, y + rh * 0.54, tw, rh * 0.38, it.desc, { size: 14, min: 10, color: T.muted });
      } else s.label(tx, y + 0.06, tw, rh - 0.12, it.title, { size: 18, min: 11, valign: 'middle' });
    });
    return;
  }
  if (/number/.test(d.variant)) {
    const n = list.length; const rh = Math.min(1.0, a.h / n); const y0 = a.y + (a.h - rh * n) * 0.25;
    list.forEach((b, i) => {
      const y = y0 + i * rh;
      s.badge(a.x, y + (rh - 0.52) / 2, 0.52, i + 1, { size: 16 });
      s.label(a.x + 0.82, y, w - 0.82, rh, b, { size: 19, min: 11, valign: 'middle', keepMd: true });
      if (i < n - 1) s.rect(a.x + 0.82, y + rh - 0.006, w - 0.82, 0.012, { fill: T.rule });
    });
    return;
  }
  // a plain list; "Label: detail" points get a bold label
  const labelled = its.filter((it) => it.desc).length >= Math.ceil(its.length / 2);
  s.bullets(a.x, a.y + 0.05, w, a.h - 0.05, labelled ? its.map((it) => (it.desc ? `**${it.title}:** ${it.desc}` : it.title)) : list, { size: 22, min: 12 });
};
R.two_column = (s, d, ctx) => {
  const T = s.T; const full = frame(s, d, ctx); const gap = 0.4; const cw = (full.w - gap) / 2;
  const head = d.left.title || d.right.title ? 0.82 : 0;
  const lists = [d.left.bullets.slice(0, 6), d.right.bullets.slice(0, 6)];
  const a = seat(full, Math.min(full.h, head + listH(lists, cw - 0.8, 18, 0.32, 0.38)));
  const bh = a.h - head - 0.7;
  const bSize = Math.min(...lists.map((l) => bulletFitSize(l, cw - 0.8, bh, 18, 11)));
  [d.left, d.right].forEach((c, i) => {
    const x = a.x + i * (cw + gap); const fillC = i ? T.secondFill : T.primary; const bulletC = i ? T.second : T.primary;
    s.card(x, a.y, cw, a.h);
    if (head) {
      s.topRound(x, a.y, cw, head, 0.14, { fill: fillC });
      s.label(x + 0.4, a.y, cw - 0.8, head, c.title, { size: 19, min: 12, bold: true, color: inkOn(fillC, T), valign: 'middle' });
    }
    s.bullets(x + 0.4, a.y + head + 0.32, cw - 0.8, bh, lists[i], { fixedSize: bSize, bulletColor: bulletC });
  });
};
R.comparison = (s, d, ctx) => {
  const T = s.T; const full = frame(s, d, ctx); const n = d.columns.length; const gap = n === 2 ? 0.6 : 0.35; const cw = (full.w - gap * (n - 1)) / n;
  const pros = /pros/.test(d.variant); const head = 0.82;
  const lists = d.columns.map((c) => c.points.slice(0, 6));
  const a = seat(full, Math.min(full.h, head + listH(lists, cw - 0.8, 17, 0.32, 0.38)));
  const bh = a.h - head - 0.7;
  const bSize = Math.min(...lists.map((l) => bulletFitSize(l, cw - 0.8, bh, 17, 11)));
  d.columns.forEach((c, i) => {
    const x = a.x + i * (cw + gap);
    const col = pros ? (i === 0 ? T.primary : T.mutedFill) : c.highlight ? T.primary : null;
    s.card(x, a.y, cw, a.h, c.highlight && !pros ? { line: T.primary, lineW: 2 } : {});
    const band = col || T.soft;
    s.topRound(x, a.y, cw, head, 0.14, { fill: band });
    const name = c.title || fill(T.L.option, i + 1);
    s.label(x + 0.35, a.y, cw - 0.7, head, name, { size: 19, min: 12, bold: true, align: 'center', valign: 'middle', color: col ? inkOn(col, T) : T.text });
    s.bullets(x + 0.4, a.y + head + 0.32, cw - 0.8, bh, lists[i], { fixedSize: bSize, bullet: pros ? (i === 0 ? '✓' : '✕') : true, bulletFont: pros ? 'Segoe UI Symbol' : undefined, bulletColor: pros ? (i === 0 ? T.primary : T.muted) : T.primary });
  });
  if (n === 2 && !pros) {
    const cx = a.x + cw + gap / 2; const cy = a.y + a.h / 2;
    s.oval(cx - 0.34, cy - 0.34, 0.68, 0.68, { fill: T.bg, line: T.primary, lineW: 1.5 });
    s.text(cx - 0.34, cy - 0.34, 0.68, 0.68, [{ text: T.L.vs }], { size: 13, bold: true, color: T.primary, align: 'center', valign: 'middle', lineH: 1.0 });
  }
};
R.stats = (s, d, ctx) => {
  const a = frame(s, d, ctx); const n = d.stats.length; const gap = 0.3;
  const rows = n > 4 ? 2 : 1; const per = Math.ceil(n / rows);
  const withList = rows === 1 && d.bullets.length > 0;
  const th = rows === 2 ? (a.h - gap) / 2 : withList ? Math.min(d.bullets.length <= 2 ? 2.95 : 2.7, a.h * (d.bullets.length <= 2 ? 0.64 : 0.58)) : Math.min(3.1, a.h);
  const y0 = rows === 2 || withList ? a.y : a.y + (a.h - th) * 0.35;
  const cw = (a.w - gap * (per - 1)) / per;
  const opt = { top: /accent/.test(d.variant) };
  const lay = statRowLayout(d.stats, cw, th, opt);
  d.stats.forEach((st, i) => statTile(s, st, a.x + (i % per) * (cw + gap), y0 + Math.floor(i / per) * (th + gap), cw, th, opt, lay));
  if (withList) s.bullets(a.x, y0 + th + 0.36, a.w, a.h - th - 0.36, d.bullets.slice(0, 3), { size: 17, min: 11 });
};
R.big_number = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const st = d.stat; const has = d.bullets.length;
  const lw = has ? a.w * 0.46 : a.w;
  s.rect(a.x, a.y, lw, a.h, { grad: [T.primary, mix(T.primary, '000000', 0.3), 50], r: 0.2, shadow: T.shadow ? 'strong' : false });
  s.text(a.x + 0.4, a.y + 0.3, lw - 0.8, a.h * 0.54, [{ text: st.value }], { size: fit(st.value, lw - 0.8, a.h * 0.54, has ? 100 : 130, 36, true, 1.0), bold: true, color: T.onPrimary, align: 'center', valign: 'middle', font: T.fontNum, lineH: 1.0 });
  if (st.label) s.label(a.x + 0.5, a.y + a.h * 0.6, lw - 1, 0.72, st.label, { size: 24, min: 14, bold: true, color: T.onPrimary, align: 'center', valign: 'middle' });
  const tail = [st.trend && trendText(st.trend), st.desc].filter(Boolean).join('  ·  ');
  if (tail) s.label(a.x + 0.6, a.y + a.h * 0.6 + 0.76, lw - 1.2, a.h * 0.4 - 0.95, tail, { size: 15, min: 10, color: T.onPrimary, alpha: 0.8, align: 'center' });
  if (has) s.bullets(a.x + lw + 0.6, a.y + 0.2, a.w - lw - 0.6, a.h - 0.4, d.bullets.slice(0, 5), { size: 20, min: 12, valign: 'middle' });
};
R.chart = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const ins = d.insights; const side = ins.length && !/full/.test(d.variant);
  const gap = 0.32; const cw = side ? a.w * 0.65 : a.w;
  s.card(a.x, a.y, cw, a.h);
  if (d.chart.axisLabel) s.text(a.x + 0.36, a.y + 0.2, cw - 0.72, 0.28, [{ text: d.chart.axisLabel }], { size: 11, color: T.muted });
  drawChart(s, d.chart, a.x + 0.36, a.y + (d.chart.axisLabel ? 0.55 : 0.36), cw - 0.72, a.h - (d.chart.axisLabel ? 0.8 : 0.62));
  if (side) insightsPanel(s, a.x + cw + gap, a.y, a.w - cw - gap, a.h, ins, T.L.keyInsights);
};
R.dashboard = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const gap = 0.28; const n = d.stats.length;
  const th = 1.36; const cw = (a.w - gap * (n - 1)) / n;
  const sharedSize = Math.max(18, Math.min(...d.stats.map((st) => kpiValFit(st, cw).size)));
  const sharedLab = sharedLabelSize(d.stats.map((st) => st.label), cw - 0.56, th - 1.0, { size: 12, min: 9, bold: true });
  d.stats.forEach((st, i) => kpi(s, st, a.x + i * (cw + gap), a.y, cw, th, sharedSize, sharedLab));
  const y = a.y + th + gap; const h = a.h - th - gap;
  const ins = d.insights; const lw = d.chart ? (ins.length ? a.w * 0.62 : a.w) : 0;
  if (d.chart) { s.card(a.x, y, lw, h); drawChart(s, d.chart, a.x + 0.32, y + 0.26, lw - 0.64, h - 0.46); }
  if (ins.length) insightsPanel(s, a.x + (lw ? lw + gap : 0), y, a.w - (lw ? lw + gap : 0), h, ins, T.L.whatItMeans);
};
R.table = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const nr = d.rows.length;
  const shown = d.rows.map((r) => r.map((cell) => stripMd(cell))); // what a cell shows, for measuring
  const numeric = d.columns.map((_, c) => shown.every((r) => !r[c] || /^[-+$€£¥₹(]?\s*[\d.,]+\s*[%kKmMbB)]?\s*\S{0,4}$/.test(r[c])));
  const lens = d.columns.map((h, c) => Math.max(units(h), ...shown.map((r) => Math.min(40, units(r[c] || ''))), 4));
  const total = lens.reduce((x, y) => x + y, 0);
  const widths = lens.map((l) => (l / total) * a.w);
  const hh = 0.66; const rh = clamp((a.h - hh) / nr, 0.42, 0.78);
  // one text size for the whole table: the largest at which every cell fits its row
  let size = nr <= 5 ? 19 : 17;
  while (size > 10 && shown.some((r) => r.some((cell, c) => linesFor(cell, widths[c] - 0.34, size, c === 0) * size * 1.15 / 72 > rh - 0.1))) size--;
  const hSize = Math.min(16, size);
  const rows = [{ h: hh, cells: d.columns.map((h, c) => ({ text: h, size: hSize, bold: true, color: T.onPrimary, fill: T.primary, align: numeric[c] ? 'right' : 'left' })) }];
  d.rows.forEach((r, i) => {
    const hl = i === d.highlight; const band = i % 2 === 1;
    rows.push({ h: rh, cells: r.map((cell, c) => ({ text: cell, size, bold: c === 0 || hl, color: c === 0 || hl ? T.text : mix(T.text, T.muted, 0.35), fill: hl ? T.soft : band ? T.surface : null, align: numeric[c] ? 'right' : 'left', bottom: T.line, font: numeric[c] ? T.fontNum : T.fontBody })) });
  });
  s.table(a.x, a.y, widths, rows);
};
R.steps = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const n = d.steps.length; const hasDesc = d.steps.some((x) => x.desc);
  if (/vertical|list/.test(d.variant) || n > 6) {
    const rh = Math.min(1.15, a.h / n); const y0 = a.y + (a.h - rh * n) * 0.3;
    s.rect(a.x + 0.29, y0 + rh / 2, 0.03, rh * (n - 1), { fill: T.rule });
    d.steps.forEach((st, i) => {
      const y = y0 + i * rh; const cx = a.x + 0.95; const cw = a.w - 0.95;
      s.badge(a.x, y + (rh - 0.6) / 2, 0.6, i + 1, { size: 17 });
      s.card(cx, y + 0.07, cw, rh - 0.14);
      const tw = hasDesc ? cw * 0.3 : cw - 0.7;
      s.label(cx + 0.35, y + 0.07, tw - 0.35, rh - 0.14, st.title, { size: 18, min: 11, bold: true, valign: 'middle' });
      if (st.desc) s.label(cx + tw + 0.2, y + 0.07, cw - tw - 0.55, rh - 0.14, st.desc, { size: 15, min: 10, color: T.muted, valign: 'middle' });
    });
    return;
  }
  // a row of arrows (a pentagon, then chevrons), each step's detail under its arrow
  const tip = 0.36; const gap = 0.08; const ch = 1.5;
  const cw = (a.w + (n - 1) * (tip - gap)) / n;
  const dSize = Math.round(15 * BODY);
  const need = Math.max(0, ...d.steps.map((st) => (st.desc ? linesFor(st.desc, cw - tip - 0.05, dSize, false) * dSize * 1.15 / 72 + 0.1 : 0)));
  const descH = hasDesc ? Math.min(a.h - ch - 0.3, Math.max(0.6, need)) : 0;
  const y = a.y + (a.h - ch - (descH ? descH + 0.3 : 0)) * 0.4;
  d.steps.forEach((st, i) => {
    const x = a.x + i * (cw - tip + gap); const col = ramp(T, i, n); const txt = inkOn(col, T);
    s.shape(x, y, cw, ch, i === 0 ? 'homePlate' : 'chevron', { fill: col }, { adj: (tip / ch) * 100000 });
    const tx = x + (i === 0 ? 0.3 : tip + 0.12); const tw = cw - (i === 0 ? 0.3 : tip + 0.12) - tip - 0.06;
    s.text(tx, y + 0.2, tw, 0.34, [{ text: String(i + 1).padStart(2, '0') }], { size: 15, bold: true, color: txt, alpha: 0.75, font: T.fontNum, lineH: 1.0 });
    s.label(tx, y + 0.56, tw, ch - 0.7, st.title, { size: 17, min: 10, bold: true, color: txt });
    if (st.desc) s.label(x + (i === 0 ? 0.05 : tip), y + ch + 0.3, cw - tip - 0.05, descH, st.desc, { size: 15, min: 9, color: T.muted });
  });
};
R.timeline = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const n = d.timeline.length; const cw = a.w / n;
  const alt = n >= 5 || /alternat/.test(d.variant); const hasDesc = d.timeline.some((m) => m.desc);
  if (!alt) {
    const block = 0.95 + 0.42 + 0.7 + (hasDesc ? 1.3 : 0); const y0 = a.y + (a.h - block) * 0.42; const ly = y0 + 0.95;
    s.rect(a.x, ly - 0.02, a.w, 0.04, { fill: T.rule });
    d.timeline.forEach((m, i) => {
      const x = a.x + i * cw; const cx = x + cw / 2;
      s.label(x + 0.1, y0, cw - 0.2, 0.75, m.when, { size: 22, min: 12, bold: true, color: T.primary, align: 'center', valign: 'bottom', font: T.fontNum });
      s.oval(cx - 0.15, ly - 0.15, 0.3, 0.3, { fill: T.primary, line: T.bg, lineW: 3 });
      s.label(x + 0.15, ly + 0.42, cw - 0.3, 0.68, m.title, { size: 18, min: 11, bold: true, align: 'center' });
      if (m.desc) s.label(x + 0.2, ly + 1.12, cw - 0.4, 1.25, m.desc, { size: 14, min: 9, color: T.muted, align: 'center' });
    });
    return;
  }
  const ly = a.y + a.h / 2; const bh = a.h / 2 - 0.5; const bw = Math.min(cw * 1.75, 3.4);
  s.rect(a.x, ly - 0.02, a.w, 0.04, { fill: T.rule });
  d.timeline.forEach((m, i) => {
    const cx = a.x + i * cw + cw / 2; const up = i % 2 === 0; const bx = clamp(cx - bw / 2, a.x, a.x + a.w - bw);
    s.line(cx, up ? ly - 0.4 : ly + 0.12, cx, up ? ly - 0.12 : ly + 0.4, { line: T.rule, lineW: 1.25 });
    s.oval(cx - 0.13, ly - 0.13, 0.26, 0.26, { fill: T.primary, line: T.bg, lineW: 3 });
    const paras = [m.when && { text: m.when, size: 21, bold: true, color: T.primary, font: T.fontNum, after: 3 }, m.title && { text: m.title, size: 18, bold: true, after: 3 }, m.desc && { text: cut(m.desc, 90), size: 15, color: T.muted }].filter(Boolean);
    s.text(bx, up ? ly - 0.45 - bh : ly + 0.45, bw, bh, paras, { align: 'center', valign: up ? 'bottom' : 'top', lineH: 1.05 });
  });
};
R.roadmap = (s, d, ctx) => {
  const T = s.T; const full = frame(s, d, ctx); const n = d.phases.length; const gap = 0.24; const cw = (full.w - gap * (n - 1)) / n;
  const hh = 0.92; const tip = 0.3;
  const lists = d.phases.map((p) => p.items.slice(0, 6));
  const a = seat(full, Math.min(full.h, hh + 0.2 + listH(lists, cw - 0.5, 15, 0.26, 0.34)));
  const bh = a.h - hh - 0.8;
  const bSize = Math.min(...lists.map((l) => bulletFitSize(l, cw - 0.5, bh, 15, 10)));
  d.phases.forEach((p, i) => {
    const x = a.x + i * (cw + gap); const col = ramp(T, i, n); const txt = inkOn(col, T);
    s.shape(x, a.y, cw, hh, 'homePlate', { fill: col }, { adj: (tip / hh) * 100000 });
    s.label(x + 0.26, a.y + 0.08, cw - tip - 0.4, p.period ? 0.46 : hh - 0.16, p.name, { size: 16, min: 10, bold: true, color: txt, valign: p.period ? 'bottom' : 'middle' });
    if (p.period) s.label(x + 0.26, a.y + 0.54, cw - tip - 0.4, 0.3, p.period, { size: 11, min: 9, color: txt, alpha: 0.8 });
    s.card(x, a.y + hh + 0.2, cw, a.h - hh - 0.2);
    s.bullets(x + 0.26, a.y + hh + 0.46, cw - 0.5, bh, lists[i], { fixedSize: bSize });
  });
};
R.features_grid = (s, d, ctx) => {
  const T = s.T; const full = frame(s, d, ctx); const n = d.features.length; const gap = 0.3;
  const cols = n <= 3 ? n : n === 4 ? 2 : 3; const rows = Math.ceil(n / cols);
  const cw = (full.w - gap * (cols - 1)) / cols;
  const a = rows === 1 ? seat(full, Math.min(full.h, 3.7)) : full; const ch = (a.h - gap * (rows - 1)) / rows;
  const tall = ch > 2.4;
  const tSize = sharedLabelSize(d.features.map((f) => f.title), tall ? cw - 0.72 : cw - 1.55, tall ? 0.74 : 0.72, { size: tall ? 20 : 18, min: tall ? 12 : 11, bold: true });
  const dSize = sharedLabelSize(d.features.map((f) => f.desc), cw - 0.72, tall ? ch - 2.24 : ch - 1.4, { size: tall ? 15 : 14, min: tall ? 10 : 9 });
  d.features.forEach((f, i) => {
    const x = a.x + (i % cols) * (cw + gap); const y = a.y + Math.floor(i / cols) * (ch + gap);
    s.card(x, y, cw, ch);
    s.tile(x + 0.36, y + 0.34, 0.64, plain(f.num ?? '').slice(0, 2) || String(i + 1).padStart(2, '0'), { size: 16 });
    if (tall) {
      s.label(x + 0.36, y + 1.2, cw - 0.72, 0.74, f.title, { fixedSize: tSize, bold: true, valign: 'middle' });
      if (f.desc) s.label(x + 0.36, y + 1.98, cw - 0.72, ch - 2.24, f.desc, { fixedSize: dSize, color: T.muted });
    } else {
      s.label(x + 1.2, y + 0.3, cw - 1.55, 0.72, f.title, { fixedSize: tSize, bold: true, valign: 'middle' });
      if (f.desc) s.label(x + 0.36, y + 1.16, cw - 0.72, ch - 1.4, f.desc, { fixedSize: dSize, color: T.muted });
    }
  });
};
R.swot = (s, d, ctx) => {
  const T = s.T; const L = T.L; const a = frame(s, d, ctx); const gap = 0.24; const cw = (a.w - gap) / 2; const ch = (a.h - gap) / 2;
  [[L.strengths, 'strengths', T.primary, T.primary], [L.weaknesses, 'weaknesses', T.secondFill, T.second], [L.opportunities, 'opportunities', mix(T.primary, T.bg, 0.3), mix(T.primary, T.text, 0.35)], [L.threats, 'threats', mix(T.secondFill, T.bg, 0.3), mix(T.second, T.text, 0.35)]].forEach(([name, key, tileC, bulletC], i) => {
    const x = a.x + (i % 2) * (cw + gap); const y = a.y + Math.floor(i / 2) * (ch + gap);
    s.card(x, y, cw, ch);
    s.tile(x + 0.3, y + 0.26, 0.56, Array.from(name)[0].toUpperCase(), { fill: tileC, size: 17 });
    s.text(x + 1.04, y + 0.26, cw - 1.3, 0.56, [{ text: name }], { size: 16, bold: true, valign: 'middle', caps: !T.ea, spacing: T.ea ? 0 : 0.8 });
    s.bullets(x + 0.36, y + 1.02, cw - 0.66, ch - 1.3, d.swot[key].slice(0, 4), { size: 15, min: 9, bulletColor: bulletC });
  });
};
R.matrix = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const ax = d.yAxis ? 0.6 : 0.1; const bx = d.xAxis ? 0.55 : 0.05;
  const x0 = a.x + ax; const w = a.w - ax; const h = a.h - bx; const gap = 0.16; const cw = (w - gap) / 2; const ch = (h - gap) / 2;
  const tSize = sharedLabelSize(d.quadrants.map((q) => q.title), cw - 0.68, 0.6, { size: 19, min: 12, bold: true });
  const dSize = sharedLabelSize(d.quadrants.map((q) => q.desc), cw - 0.68, ch - 1.14, { size: 14, min: 10 });
  d.quadrants.forEach((q, i) => {
    const x = x0 + (i % 2) * (cw + gap); const y = a.y + Math.floor(i / 2) * (ch + gap); const hot = i === 1;
    if (hot) s.rect(x, y, cw, ch, { fill: T.primary, r: 0.14, shadow: T.shadow ? 'strong' : false }); else s.card(x, y, cw, ch);
    s.label(x + 0.34, y + 0.24, cw - 0.68, 0.6, q.title, { fixedSize: tSize, bold: true, color: hot ? T.onPrimary : T.text, valign: 'middle' });
    if (q.desc) s.label(x + 0.34, y + 0.9, cw - 0.68, ch - 1.14, q.desc, { fixedSize: dSize, color: hot ? T.onPrimary : T.muted, alpha: hot ? 0.9 : undefined });
  });
  if (d.yAxis) {
    s.line(a.x + ax - 0.2, a.y + h, a.x + ax - 0.2, a.y + 0.05, { line: T.muted, lineW: 1.25, arrow: true });
    s.text(a.x - 0.08, a.y, 0.34, h, [{ text: cut(d.yAxis, 40) }], { size: 12, bold: true, color: T.muted, align: 'center', valign: 'middle', vert: 'vert270', caps: !T.ea, spacing: T.ea ? 0 : 1 });
  }
  if (d.xAxis) {
    s.line(x0, a.y + h + 0.2, x0 + w - 0.05, a.y + h + 0.2, { line: T.muted, lineW: 1.25, arrow: true });
    s.text(x0, a.y + h + 0.24, w, 0.32, [{ text: cut(d.xAxis, 60) }], { size: 12, bold: true, color: T.muted, align: 'center', caps: !T.ea, spacing: T.ea ? 0 : 1 });
  }
};
R.funnel = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const n = d.stages.length; const fw = a.w * 0.5; const rh = a.h / n; const cx = a.x + fw / 2;
  d.stages.forEach((st, i) => {
    const top = fw * (1 - (i / n) * 0.72); const bot = fw * (1 - ((i + 1) / n) * 0.72); const y = a.y + i * rh;
    const c = ramp(T, i, n);
    s.poly([[cx - top / 2, y], [cx + top / 2, y], [cx + bot / 2, y + rh - 0.07], [cx - bot / 2, y + rh - 0.07]], { fill: c });
    s.label(cx - bot / 2, y, bot, rh - 0.07, st.value || st.label, { size: 18, min: 10, bold: true, color: inkOn(c, T), align: 'center', valign: 'middle', font: st.value ? T.fontNum : T.fontBody });
    const x = a.x + fw + 0.45; const w = a.w - fw - 0.45;
    s.rect(cx + (top + bot) / 4 + 0.12, y + rh / 2 - 0.04, x - (cx + (top + bot) / 4) - 0.25, 0.012, { fill: T.rule });
    s.label(x, y + 0.02, w, st.desc ? rh * 0.46 : rh - 0.1, st.value ? st.label : '', { size: 17, min: 11, bold: true, valign: st.desc ? 'bottom' : 'middle' });
    if (st.desc) s.label(x, y + (st.value ? rh * 0.5 : 0.02), w, st.value ? rh * 0.44 : rh - 0.1, st.desc, { size: 13, min: 9, color: T.muted, valign: st.value ? 'top' : 'middle' });
  });
};
R.progress = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const n = d.bars.length; const rh = Math.min(1.0, a.h / n);
  const max = Math.max(...d.bars.map((b) => b.value), 0); const scale = max <= 100 ? 100 : niceMax(max);
  const y0 = a.y + (a.h - rh * n) / 2; const track = T.dark ? T.surface2 : mix(T.bg, T.text, 0.08);
  d.bars.forEach((b, i) => {
    const y = y0 + i * rh; const lw = a.w * 0.28; const bx = a.x + lw + 0.25; const bw = a.w - lw - 1.55;
    s.label(a.x, y, lw, rh, b.label, { size: 16, min: 10, bold: true, valign: 'middle' });
    s.rect(bx, y + rh / 2 - 0.13, bw, 0.26, { fill: track, r: 0.13 });
    s.rect(bx, y + rh / 2 - 0.13, Math.max(0.26, bw * clamp(b.value / scale, 0, 1)), 0.26, { fill: T.primary, r: 0.13 });
    s.text(bx + bw + 0.15, y, 1.15, rh, [{ text: b.display || (scale === 100 ? `${Number(b.value.toFixed(1))}%` : fmtNum(b.value)) }], { size: 20, bold: true, color: T.primary, valign: 'middle', align: 'right', font: T.fontNum });
    if (b.note && rh > 0.75) s.label(bx, y + rh / 2 + 0.17, bw, rh / 2 - 0.2, b.note, { size: 11, min: 9, color: T.muted });
  });
};
R.pricing = (s, d, ctx) => {
  const T = s.T; const full = frame(s, d, ctx); const n = d.tiers.length; const gap = 0.32; const cw = Math.min(3.8, (full.w - gap * (n - 1)) / n);
  const lists = d.tiers.map((t) => t.features.slice(0, 6));
  const a = seat(full, Math.min(full.h - 0.3, 2.36 + listH(lists, cw - 0.64, 14, 0.2, 0.34)), 0.5);
  const bSize = Math.min(...lists.map((l) => bulletFitSize(l, cw - 0.64, a.h - 2.9, 14, 10)));
  const x0 = a.x + (a.w - (cw * n + gap * (n - 1))) / 2;
  d.tiers.forEach((t, i) => {
    const x = x0 + i * (cw + gap); const hl = t.highlight; const y = hl ? a.y - 0.15 : a.y; const h = hl ? a.h + 0.3 : a.h;
    if (hl) s.rect(x, y, cw, h, { fill: T.primary, r: 0.18, shadow: T.shadow ? 'strong' : false }); else s.card(x, y, cw, h, { r: 0.18 });
    const c = hl ? T.onPrimary : T.text; const m = hl ? T.onPrimary : T.muted;
    const rw = hl ? s.chip(x + cw - 0.3, y + 0.28, T.L.recommended, { size: 10, align: 'right', fill: T.onPrimary, color: T.primary }) : 0;
    s.label(x + 0.32, y + 0.26, Math.max(0.8, cw - 0.64 - (rw ? rw + 0.14 : 0)), 0.42, t.name, { size: 15, min: 10, bold: true, color: hl ? T.onPrimary : T.primary, caps: !T.ea, spacing: T.ea ? 0 : 1 });
    s.text(x + 0.32, y + 0.78, cw - 0.64, 0.85, [{ runs: [{ text: t.price || '–', bold: true }, { text: t.period ? ` ${t.period}` : '', color: m, size: 15 }] }], { size: fit(`${t.price} ${t.period}`, cw - 0.64, 0.85, 38, 18, true), color: c, valign: 'middle', font: T.fontNum });
    if (t.desc) s.label(x + 0.32, y + 1.68, cw - 0.64, 0.58, t.desc, { size: 13, min: 9, color: m, alpha: hl ? 0.85 : undefined });
    s.rect(x + 0.32, y + 2.36, cw - 0.64, 0.012, { fill: hl ? T.onPrimary : T.rule, alpha: hl ? 0.35 : 1 });
    s.bullets(x + 0.32, y + 2.56, cw - 0.64, h - 2.9, lists[i], { fixedSize: bSize, color: c, bullet: '✓', bulletFont: 'Segoe UI Symbol', bulletColor: hl ? T.onPrimary : T.primary });
  });
};
R.team = (s, d, ctx) => {
  const T = s.T; const full = frame(s, d, ctx); const n = d.team.length; const gap = 0.3;
  const cols = n <= 4 ? n : 3; const rows = Math.ceil(n / cols);
  const cw = (full.w - gap * (cols - 1)) / cols; const a = rows === 1 ? seat(full, Math.min(full.h, d.team.some((p) => p.bio) ? 4.2 : 3.2)) : full; const ch = (a.h - gap * (rows - 1)) / rows;
  const dia = Math.min(1.25, cw * 0.4);
  const nSize = sharedLabelSize(d.team.map((p) => p.name), rows === 1 ? cw - 0.4 : cw - 1.5, rows === 1 ? 0.5 : 0.48, { size: rows === 1 ? 19 : 17, min: rows === 1 ? 12 : 11, bold: true });
  const rSize = sharedLabelSize(d.team.map((p) => p.role), rows === 1 ? cw - 0.4 : cw - 1.5, rows === 1 ? 0.38 : 0.36, { size: rows === 1 ? 13 : 12, min: rows === 1 ? 10 : 9, bold: true });
  const bSize = sharedLabelSize(d.team.map((p) => p.bio), rows === 1 ? cw - 0.56 : cw - 0.6, rows === 1 ? ch - 1.78 - dia : ch - 1.48, { size: rows === 1 ? 13 : 12, min: 9 });
  d.team.forEach((p, i) => {
    const x = a.x + (i % cols) * (cw + gap); const y = a.y + Math.floor(i / cols) * (ch + gap);
    s.card(x, y, cw, ch);
    const initials = p.name.split(/\s+/).map((w) => Array.from(w)[0] || '').slice(0, 2).join('').toUpperCase();
    if (rows === 1) {
      const cx = x + cw / 2;
      s.oval(cx - dia / 2 - 0.09, y + 0.3, dia + 0.18, dia + 0.18, { fill: T.soft });
      s.badge(cx - dia / 2, y + 0.39, dia, initials, { size: dia * 20, font: T.fontBody });
      s.label(x + 0.2, y + 0.62 + dia, cw - 0.4, 0.5, p.name, { fixedSize: nSize, bold: true, align: 'center', valign: 'middle' });
      if (p.role) s.label(x + 0.2, y + 1.12 + dia, cw - 0.4, 0.38, p.role, { fixedSize: rSize, bold: true, color: T.primary, align: 'center' });
      if (p.bio) s.label(x + 0.28, y + 1.56 + dia, cw - 0.56, ch - 1.78 - dia, p.bio, { fixedSize: bSize, color: T.muted, align: 'center' });
    } else {
      s.badge(x + 0.3, y + 0.3, 0.8, initials, { size: 17, font: T.fontBody });
      s.label(x + 1.3, y + 0.24, cw - 1.5, 0.48, p.name, { fixedSize: nSize, bold: true, valign: 'bottom' });
      if (p.role) s.label(x + 1.3, y + 0.74, cw - 1.5, 0.36, p.role, { fixedSize: rSize, bold: true, color: T.primary });
      if (p.bio) s.label(x + 0.3, y + 1.28, cw - 0.6, ch - 1.48, p.bio, { fixedSize: bSize, color: T.muted });
    }
  });
};
R.quote = (s, d, ctx) => {
  const T = s.T; const q = d.quote;
  background(s, T, true);
  s.oval(W - 4.2, -2.2, 6.4, 6.4, { fill: T.primary, alpha: T.dark ? 0.1 : 0.06 });
  s.text(0.85, 0.35, 3, 2.2, [{ text: '“' }], { size: 190, bold: true, color: T.primary, font: 'Georgia', lineH: 1.0 });
  const has = q.takeaways.length; const w = has ? W * 0.56 : W - 2.6;
  s.text(1.3, 1.95, w, 3.15, [{ text: q.text }], { size: fit(q.text, w, 3.15, 36, 16, false, 1.25), valign: 'middle', lineH: 1.18, italic: /Georgia|Cambria/.test(T.fontBody), font: /Georgia|Cambria/.test(T.fontBody) ? T.fontBody : T.fontTitle });
  s.rect(1.3, 5.3, 0.6, 0.06, { fill: T.primary, r: 0.03 });
  if (q.author) s.text(1.3, 5.46, w, 0.45, [{ text: q.author }], { size: 18, bold: true });
  if (q.role) s.text(1.3, 5.9, w, 0.4, [{ text: q.role }], { size: 14, color: T.muted });
  if (has) {
    const x = 1.3 + w + 0.6; const cw = W - x - 0.75; const rh = 3.6 / q.takeaways.length;
    q.takeaways.forEach((t, i) => { s.card(x, 1.9 + i * rh, cw, rh - 0.22, { accent: true }); s.label(x + 0.5, 1.95 + i * rh, cw - 0.75, rh - 0.32, t, { size: 15, min: 10, valign: 'middle' }); });
  }
  footer(s, ctx, { noTitle: true });
};
R.spotlight = (s, d, ctx) => {
  const T = s.T; const right = /right/.test(d.variant) || ctx.index % 2 === 0;
  background(s, T);
  const pw = 5.3; const px = right ? W - pw : 0;
  const img = ctx.images.get(d.image);
  if (!(img && s.image(img, px, 0, pw, H))) {
    s.rect(px, 0, pw, H, { grad: [T.primary, mix(T.primary, '000000', 0.4), 70] });
    s.oval(px + pw - 3.7, H - 2.9, 3.5, 3.5, { fill: T.onPrimary, alpha: 0.07 });
    const big = d.mediaTitle || d.title;
    s.rect(px + 0.6, 1.25, 0.7, 0.07, { fill: T.onPrimary, r: 0.035, alpha: 0.8 });
    s.text(px + 0.6, 1.5, pw - 1.2, H - 2.5, [{ text: big }], { size: fit(big, pw - 1.2, H - 2.5, 40, 20, true, 1.12), bold: T.titleBold, color: T.onPrimary, valign: 'middle', font: T.fontTitle, lineH: 1.06 });
  }
  const x = right ? 0.8 : pw + 0.7; const w = W - pw - 1.5;
  if (d.subtitle) s.text(x, 0.7, w, 0.3, [{ text: cut(d.subtitle, 70) }], { size: 12, bold: true, color: T.primary, caps: !T.ea, spacing: T.ea ? 0 : 1.2 });
  s.text(x, 1.05, w, 1.3, [{ text: d.title }], { size: fit(d.title, w, 1.3, 32, 18, true, 1.1), bold: T.titleBold, font: T.fontTitle, valign: 'middle' });
  const n = d.points.length; const rh = Math.min(1.0, 4.1 / n);
  d.points.forEach((p, i) => {
    const y = 2.6 + i * rh;
    s.badge(x, y + (rh - 0.46) / 2, 0.46, i + 1, { size: 14 });
    s.label(x + 0.7, y, w - 0.7, rh - 0.08, p, { size: 17, min: 11, valign: 'middle', keepMd: true });
  });
  s.text(right ? 0.8 : W - 2.75, H - 0.55, 2, 0.3, [{ text: `${ctx.index + 1} / ${ctx.total}` }], { size: 10, color: T.muted, align: right ? 'left' : 'right', font: T.fontNum });
};
R.statement = (s, d, ctx) => {
  const T = s.T; const on = /accent|bold|color/.test(d.variant);
  if (on) { s.rect(0, 0, W, H, { grad: [T.primary, mix(T.primary, '000000', 0.4), 60] }); s.oval(W - 4.6, H - 4.4, 7, 7, { fill: T.onPrimary, alpha: 0.06 }); } else background(s, T, true);
  s.rect(1.2, 1.7, 1.0, 0.09, { fill: on ? T.onPrimary : T.primary, r: 0.045, alpha: on ? 0.85 : undefined });
  s.text(1.2, 1.95, W - 2.4, 3.0, [{ text: d.statement }], { size: fit(d.statement, W - 2.4, 3.0, 54, 22, true, 1.12), bold: T.titleBold, color: on ? T.onPrimary : T.text, valign: 'middle', font: T.fontTitle, lineH: 1.06 });
  if (d.support && d.support !== d.statement) s.label(1.2, 5.05, W - 2.4, 1.1, d.support, { size: 20, min: 13, color: on ? T.onPrimary : T.muted, alpha: on ? 0.85 : undefined });
  footer(s, ctx, { noTitle: true, color: on ? T.onPrimary : T.muted });
};
R.checklist = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const n = d.checks.length; const cols = n > 5 ? 2 : 1; const per = Math.ceil(n / cols);
  const gap = 0.3; const cw = (a.w - gap * (cols - 1)) / cols; const rh = Math.min(1.0, a.h / per);
  d.checks.forEach((c, i) => {
    const x = a.x + Math.floor(i / per) * (cw + gap); const y = a.y + (i % per) * rh;
    s.card(x, y, cw, rh - 0.14);
    const by = y + (rh - 0.14 - 0.36) / 2;
    s.rect(x + 0.28, by, 0.36, 0.36, { fill: c.done ? T.primary : null, line: c.done ? T.primary : T.muted, lineW: 1.5, r: 0.08 });
    if (c.done) s.poly([[x + 0.36, by + 0.19], [x + 0.43, by + 0.26], [x + 0.56, by + 0.11]], { line: T.onPrimary, lineW: 2.2, cap: true }, false);
    const owner = c.owner ? cut(c.owner, 18) : '';
    const ow = owner ? chipWidth(owner, 12) + 0.18 : 0;
    s.label(x + 0.86, y, Math.max(1.2, cw - 1.06 - ow), rh - 0.14, c.text, { size: 16, min: 10, valign: 'middle', color: c.done ? T.muted : T.text });
    if (owner) s.chip(x + cw - 0.25, y + (rh - 0.14 - (12 / 72) * 2.0) / 2, owner, { size: 12, align: 'right' });
  });
};
R.qa = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const n = d.qa.length; const cols = n > 2 ? 2 : 1; const rows = Math.ceil(n / cols);
  const gap = 0.3; const cw = (a.w - gap * (cols - 1)) / cols; const ch = (a.h - gap * (rows - 1)) / rows;
  const qSize = sharedLabelSize(d.qa.map((p) => p.q), cw - 1.3, 0.68, { size: 17, min: 11, bold: true });
  const aSize = sharedLabelSize(d.qa.map((p) => p.a), cw - 1.3, ch - 1.24, { size: 14, min: 10 });
  d.qa.forEach((p, i) => {
    const x = a.x + (i % cols) * (cw + gap); const y = a.y + Math.floor(i / cols) * (ch + gap);
    s.card(x, y, cw, ch);
    s.badge(x + 0.3, y + 0.3, 0.5, T.L.q, { size: 15, font: T.fontBody });
    s.label(x + 1.0, y + 0.22, cw - 1.3, 0.68, p.q, { fixedSize: qSize, bold: true, valign: 'middle' });
    if (p.a) s.label(x + 1.0, y + 1.0, cw - 1.3, ch - 1.24, p.a, { fixedSize: aSize, color: T.muted });
  });
};
R.image = (s, d, ctx) => {
  const T = s.T; const img = ctx.images.get(d.image);
  background(s, T);
  if (!img || !s.image(img, 0, 0, W, H)) return R.statement(s, { ...d, statement: d.title, support: d.subtitle }, ctx);
  s.rect(0, H - 1.7, W, 1.7, { fill: '000000', alpha: 0.62 });
  s.text(0.7, H - 1.5, W - 1.4, 0.8, [{ text: d.title }], { size: fit(d.title, W - 1.4, 0.8, 30, 16, true), bold: T.titleBold, color: 'FFFFFF', font: T.fontTitle, valign: 'middle' });
  if (d.subtitle || d.caption) s.label(0.7, H - 0.72, W - 1.4, 0.45, d.subtitle || d.caption, { size: 15, min: 10, color: 'DDDDDD' });
  return undefined;
};
R.closing = (s, d, ctx) => {
  const T = s.T; const L = T.L; const list = d.bullets.slice(0, 4); const cta = stripMd(d.cta ?? d.contact ?? d.call_to_action ?? '');
  background(s, T, true);
  if (!list.length) {
    s.oval(-2.4, 4.4, 5.6, 5.6, { fill: T.primary, alpha: T.dark ? 0.14 : 0.08 });
    s.oval(W - 2.6, -2.2, 4.6, 4.6, { line: T.primary, lineW: 1.25, lineAlpha: 0.45 });
    const t = d.title || L.thankYou;
    s.rect(W / 2 - 0.5, 2.35, 1, 0.08, { fill: T.primary, r: 0.04 });
    s.text(1.5, 2.6, W - 3, 1.6, [{ text: t }], { size: fit(t, W - 3, 1.6, 58, 28, true), bold: T.titleBold, align: 'center', valign: 'middle', font: T.fontTitle });
    if (d.subtitle) s.label(2.2, 4.3, W - 4.4, 0.9, d.subtitle, { size: 22, min: 14, color: T.muted, align: 'center' });
    if (cta) { const cw = Math.min(6, Math.max(3, (emWidth(cta, true) * 19) / 72 + 1)); s.rect(W / 2 - cw / 2, 5.45, cw, 0.72, { fill: T.primary, r: 0.36, shadow: T.shadow }); s.label(W / 2 - cw / 2 + 0.2, 5.45, cw - 0.4, 0.72, cta, { size: 16, min: 10, bold: true, color: T.onPrimary, align: 'center', valign: 'middle' }); }
    return;
  }
  s.oval(-2.6, 5.2, 5.2, 5.2, { fill: T.primary, alpha: T.dark ? 0.14 : 0.08 });
  s.oval(-1.6, 5.9, 3.6, 3.6, { line: T.primary, lineW: 1.25, lineAlpha: 0.45 });
  const t = d.title || L.keyTakeaways;
  s.rect(0.9, 0.95, 0.9, 0.09, { fill: T.primary, r: 0.045 });
  s.text(0.9, 1.15, 5.0, 2.6, [{ text: t }], { size: fit(t, 5.0, 2.6, 46, 22, true, 1.15), bold: T.titleBold, font: T.fontTitle, valign: 'bottom', lineH: 1.04 });
  if (d.subtitle) s.label(0.9, 3.9, 5.0, 1.2, d.subtitle, { size: 18, min: 12, color: T.muted });
  if (cta) { const cy = d.subtitle ? 5.25 : 4.1; const cw = Math.min(4.6, Math.max(2.6, (emWidth(cta, true) * 18) / 72 + 1)); s.rect(0.9, cy, cw, 0.7, { fill: T.primary, r: 0.35, shadow: T.shadow }); s.label(1.0, cy, cw - 0.2, 0.7, cta, { size: 15, min: 10, bold: true, color: T.onPrimary, align: 'center', valign: 'middle' }); }
  const x = 6.5; const w = W - x - 0.8; const rh = Math.min(1.35, 5.4 / list.length); const y0 = (H - rh * list.length) / 2;
  list.forEach((tk, i) => {
    const y = y0 + i * rh;
    s.card(x, y, w, rh - 0.2);
    s.badge(x + 0.3, y + (rh - 0.2 - 0.52) / 2, 0.52, i + 1, { size: 16 });
    s.label(x + 1.05, y + 0.05, w - 1.3, rh - 0.3, tk, { size: 17, min: 11, valign: 'middle', keepMd: true });
  });
};
// ---- added layouts
R.cycle = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const n = d.stages.length;
  const dia = Math.min(a.h - 0.1, 4.7); const cx = a.x + dia / 2 + 0.3; const cy = a.y + a.h / 2; const r = dia / 2; const thick = 0.5;
  const step = 360 / n; const gapDeg = 5;
  const norm = (deg) => ((deg % 360) + 360) % 360;
  d.stages.forEach((_, i) => {
    const st = -90 + i * step + gapDeg / 2; const en = st + step - gapDeg;
    s.shape(cx - r, cy - r, dia, dia, 'blockArc', { fill: ramp(T, i, n) }, { adj1: norm(st) * 60000, adj2: norm(en) * 60000, adj3: (thick / dia) * 100000 });
  });
  d.stages.forEach((_, i) => {
    const mid = ((-90 + i * step + step / 2) * Math.PI) / 180; const rr = r - thick / 2;
    const bx = cx + rr * Math.cos(mid); const by = cy + rr * Math.sin(mid);
    s.badge(bx - 0.3, by - 0.3, 0.6, i + 1, { fill: T.bg, line: ramp(T, i, n), lineW: 2.5, color: T.text, size: 16 });
  });
  if (d.center) s.label(cx - r * 0.55, cy - 0.6, r * 1.1, 1.2, d.center, { size: 18, min: 11, bold: true, align: 'center', valign: 'middle' });
  const lx = cx + r + 0.9; const lw = a.x + a.w - lx; const rh = Math.min(1.05, a.h / n); const y0 = a.y + (a.h - rh * n) / 2;
  d.stages.forEach((it, i) => {
    const y = y0 + i * rh;
    s.badge(lx, y + 0.06, 0.44, i + 1, { fill: ramp(T, i, n), size: 13 });
    if (it.desc) {
      s.label(lx + 0.68, y, lw - 0.68, 0.48, it.title, { size: 17, min: 11, bold: true, valign: 'middle' });
      s.label(lx + 0.68, y + 0.48, lw - 0.68, rh - 0.56, it.desc, { size: 13, min: 9, color: T.muted });
    } else s.label(lx + 0.68, y, lw - 0.68, 0.56, it.title, { size: 18, min: 11, bold: true, valign: 'middle' });
  });
};
R.pyramid = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const n = d.levels.length;
  const pw = Math.min(5.8, a.w * 0.46); const ph = a.h; const apex = a.x + pw / 2; const gap = 0.08; const lh = (ph - gap * (n - 1)) / n;
  const half = (y) => ((y - a.y) / ph) * (pw / 2);
  const lx = a.x + pw + 0.7; const lw = a.x + a.w - lx;
  d.levels.forEach((lv, i) => {
    const yt = a.y + i * (lh + gap); const yb = yt + lh; const c = ramp(T, i, n);
    s.poly([[apex - half(yt), yt], [apex + half(yt), yt], [apex + half(yb), yb], [apex - half(yb), yb]], { fill: c });
    s.text(apex - 0.5, i === 0 ? yb - Math.min(0.62, lh * 0.55) : yt, 1.0, i === 0 ? Math.min(0.62, lh * 0.55) : lh, [{ text: String(i + 1) }], { size: clamp(lh * 22, 13, 22), bold: true, color: inkOn(c, T), align: 'center', valign: 'middle', font: T.fontNum, lineH: 1.0 });
    const mid = yt + lh / 2;
    s.line(apex + half(mid) + 0.12, mid, lx - 0.18, mid, { line: T.rule, lineW: 1, dash: 'sysDot' });
    s.oval(lx - 0.22, mid - 0.05, 0.1, 0.1, { fill: c });
    if (lv.desc) {
      s.label(lx, yt, lw, lh * 0.48, lv.title, { size: 18, min: 11, bold: true, valign: 'bottom' });
      s.label(lx, yt + lh * 0.5, lw, lh * 0.48, lv.desc, { size: 13, min: 9, color: T.muted });
    } else s.label(lx, yt, lw, lh, lv.title, { size: 18, min: 11, bold: true, valign: 'middle' });
  });
};
R.venn = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const n = d.sets.length; const colors = [T.primary, T.second, mix(T.text, T.bg, T.dark ? 0.4 : 0.5)];
  const vw = a.w * 0.56; const cx = a.x + vw / 2; const cy = a.y + a.h / 2;
  const dia = n === 2 ? Math.min(a.h * 0.95, vw * 0.62) : Math.min(a.h * 0.68, vw * 0.5); const r = dia / 2;
  const centers = n === 2 ? [[cx - r * 0.6, cy], [cx + r * 0.6, cy]] : [[cx - r * 0.55, cy - r * 0.36], [cx + r * 0.55, cy - r * 0.36], [cx, cy + r * 0.6]];
  const out = n === 2 ? [[-0.48, 0], [0.48, 0]] : [[-0.42, -0.3], [0.42, -0.3], [0, 0.48]];
  centers.forEach(([x, y], i) => s.oval(x - r, y - r, dia, dia, { fill: colors[i], alpha: T.dark ? 0.42 : 0.3, line: colors[i], lineW: 1.5 }));
  centers.forEach(([x, y], i) => {
    const tx = x + out[i][0] * r; const ty = y + out[i][1] * r; const bw = r * 0.95;
    s.label(tx - bw / 2, ty - 0.45, bw, 0.9, d.sets[i].title, { size: 17, min: 10, bold: true, align: 'center', valign: 'middle' });
  });
  if (d.overlap) {
    const oy = n === 2 ? cy : cy - r * 0.04;
    s.label(cx - r * 0.42, oy - 0.4, r * 0.84, 0.8, d.overlap, { size: 14, min: 9, bold: true, align: 'center', valign: 'middle', color: T.text });
  }
  const lx = a.x + vw + 0.5; const lw = a.x + a.w - lx; const rh = Math.min(1.25, a.h / n); const y0 = a.y + (a.h - rh * n) / 2;
  d.sets.forEach((st, i) => {
    const y = y0 + i * rh;
    s.oval(lx, y + 0.12, 0.3, 0.3, { fill: colors[i], alpha: T.dark ? 0.7 : 0.55, line: colors[i], lineW: 1.25 });
    s.label(lx + 0.5, y, lw - 0.5, 0.52, st.title, { size: 17, min: 11, bold: true, valign: 'middle' });
    if (st.desc) s.label(lx + 0.5, y + 0.52, lw - 0.5, rh - 0.62, st.desc, { size: 13, min: 9, color: T.muted });
  });
};
R.gantt = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const np = d.periods.length; const nt = d.tasks.length;
  const lw = Math.min(3.4, a.w * 0.28); const gx = a.x + lw; const gw = a.w - lw; const pw = gw / np;
  const hh = 0.52; const rh = Math.min(0.66, (a.h - hh) / nt); const gy = a.y + hh; const gh = rh * nt;
  s.rect(a.x, a.y, a.w, hh, { fill: T.soft, r: 0.1 });
  d.periods.forEach((p, i) => s.label(gx + i * pw, a.y, pw, hh, p, { size: 12, min: 8, bold: true, color: T.primary, align: 'center', valign: 'middle' }));
  d.tasks.forEach((t, i) => { if (i % 2 === 1) s.rect(a.x, gy + i * rh, a.w, rh, { fill: T.surface, alpha: T.dark ? 1 : 0.8 }); });
  for (let i = 0; i <= np; i++) s.rect(gx + i * pw - 0.004, gy, 0.008, gh, { fill: T.line });
  d.tasks.forEach((t, i) => {
    const y = gy + i * rh; const c = i % 2 === 0 ? T.primary : T.secondFill;
    s.label(a.x + 0.2, y, lw - 0.35, rh, t.name, { size: 15, min: 9, bold: true, valign: 'middle' });
    const bx = gx + t.start * pw + 0.07; const bw = (t.end - t.start + 1) * pw - 0.14; const bh = rh * 0.54;
    s.rect(bx, y + (rh - bh) / 2, bw, bh, { fill: c, r: bh / 2 });
    if (t.owner && bw > 0.9) s.label(bx + 0.14, y + (rh - bh) / 2, bw - 0.28, bh, t.owner, { size: 11, min: 8, bold: true, color: inkOn(c, T), valign: 'middle' });
  });
  s.rect(a.x, gy + gh, a.w, 0.012, { fill: T.rule });
};
R.before_after = (s, d, ctx) => {
  const T = s.T; const full = frame(s, d, ctx); const gap = 1.1; const cw = (full.w - gap) / 2; const head = 0.82;
  const lists = [d.before.points.slice(0, 6), d.after.points.slice(0, 6)];
  const a = seat(full, Math.min(full.h, head + listH(lists, cw - 0.8, 17, 0.32, 0.38)));
  const bh = a.h - head - 0.7;
  const bSize = Math.min(...lists.map((l) => bulletFitSize(l, cw - 0.8, bh, 17, 11)));
  const muted = T.mutedFill;
  [[d.before, muted], [d.after, T.primary]].forEach(([c, col], i) => {
    const x = a.x + i * (cw + gap);
    s.card(x, a.y, cw, a.h, i ? { line: T.primary, lineW: 1.5 } : {});
    s.topRound(x, a.y, cw, head, 0.14, { fill: col });
    s.label(x + 0.4, a.y, cw - 0.8, head, c.title, { size: 19, min: 12, bold: true, color: inkOn(col, T), valign: 'middle' });
    s.bullets(x + 0.4, a.y + head + 0.32, cw - 0.8, bh, lists[i], { fixedSize: bSize, bulletColor: i ? T.primary : T.muted, color: i ? T.text : mix(T.text, T.muted, 0.4) });
  });
  s.shape(a.x + cw + 0.22, a.y + a.h / 2 - 0.36, gap - 0.44, 0.72, 'rightArrow', { fill: T.primary }, { adj1: 50000, adj2: 50000 });
};
R.hierarchy = (s, d, ctx) => {
  const T = s.T; const a = frame(s, d, ctx); const kids = d.children; const n = kids.length;
  const rootW = Math.min(4.2, a.w * 0.36); const rootH = d.root.desc ? 1.0 : 0.82; const rx = a.x + a.w / 2 - rootW / 2;
  s.rect(rx, a.y, rootW, rootH, { fill: T.primary, r: 0.14, shadow: T.shadow ? 'strong' : false });
  s.label(rx + 0.25, a.y + 0.06, rootW - 0.5, d.root.desc ? 0.54 : rootH - 0.12, d.root.title, { size: 18, min: 11, bold: true, color: T.onPrimary, align: 'center', valign: 'middle' });
  if (d.root.desc) s.label(rx + 0.25, a.y + 0.58, rootW - 0.5, 0.36, d.root.desc, { size: 12, min: 9, color: T.onPrimary, alpha: 0.85, align: 'center' });
  const gap = 0.28; const cw = (a.w - gap * (n - 1)) / n; const busY = a.y + rootH + 0.36; const ky = busY + 0.36; const kh = kids.some((k) => k.desc) ? 1.0 : 0.78;
  const lineC = T.rule;
  s.line(a.x + a.w / 2, a.y + rootH, a.x + a.w / 2, busY, { line: lineC, lineW: 1.5 });
  s.line(a.x + cw / 2, busY, a.x + (n - 1) * (cw + gap) + cw / 2, busY, { line: lineC, lineW: 1.5 });
  const most = Math.max(0, ...kids.map((k) => k.items.length));
  const room = a.y + a.h - (ky + kh + 0.22); const ih = most ? Math.min(0.52, room / most - 0.1) : 0;
  kids.forEach((k, i) => {
    const x = a.x + i * (cw + gap); const mx = x + cw / 2;
    s.line(mx, busY, mx, ky, { line: lineC, lineW: 1.5 });
    s.card(x, ky, cw, kh, { top: false });
    s.rect(x + cw / 2 - 0.3, ky + 0.14, 0.6, 0.05, { fill: T.primary, r: 0.025 });
    s.label(x + 0.2, ky + 0.2, cw - 0.4, k.desc ? 0.44 : kh - 0.28, k.title, { size: 16, min: 10, bold: true, align: 'center', valign: 'middle' });
    if (k.desc) s.label(x + 0.2, ky + 0.62, cw - 0.4, kh - 0.7, k.desc, { size: 12, min: 8, color: T.muted, align: 'center' });
    if (ih > 0.25) k.items.forEach((it, j) => {
      const y = ky + kh + 0.22 + j * (ih + 0.1);
      s.rect(x + 0.18, y, cw - 0.36, ih, { fill: T.soft, r: Math.min(0.12, ih / 2) });
      s.label(x + 0.32, y, cw - 0.64, ih, it, { size: 13, min: 8, align: 'center', valign: 'middle' });
    });
  });
};

// ------------------------------------------------------------------ package
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rels = (list) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
const EMPTY_TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const CLR_MAP = 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"';
function themeXml(T) {
  const c = (v) => `<a:srgbClr val="${hex(v)}"/>`;
  const cc = chartColors(T);
  const fillX = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const ln = (w) => `<a:ln w="${w}"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>`;
  return `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${xmlEsc(T.name)}"><a:themeElements><a:clrScheme name="${xmlEsc(T.name)}"><a:dk1>${c(T.dark ? T.bg : T.text)}</a:dk1><a:lt1>${c(T.dark ? T.text : T.bg)}</a:lt1><a:dk2>${c(T.dark ? T.surface : T.muted)}</a:dk2><a:lt2>${c(T.dark ? T.muted : T.surface)}</a:lt2><a:accent1>${c(cc[0])}</a:accent1><a:accent2>${c(cc[1])}</a:accent2><a:accent3>${c(cc[2])}</a:accent3><a:accent4>${c(cc[3])}</a:accent4><a:accent5>${c(cc[4])}</a:accent5><a:accent6>${c(cc[5])}</a:accent6><a:hlink>${c(T.primary)}</a:hlink><a:folHlink>${c(T.secondary)}</a:folHlink></a:clrScheme><a:fontScheme name="${xmlEsc(T.name)}"><a:majorFont><a:latin typeface="${xmlEsc(T.fontTitle)}"/><a:ea typeface="${xmlEsc(T.ea || '')}"/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="${xmlEsc(T.fontBody)}"/><a:ea typeface="${xmlEsc(T.ea || '')}"/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${fillX}${fillX}${fillX}</a:fillStyleLst><a:lnStyleLst>${ln(6350)}${ln(12700)}${ln(19050)}</a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>${fillX}${fillX}${fillX}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

// One chart on its own, as shapes: lib/slidehtml.js draws the charts of other people's decks with it, in their colors (look).
export function chartShapes(raw, w, h, { primary, second, text, bg, dark }) {
  const T = deckTheme(theme('own', 'Own', { bg, bg2: bg, surface: bg, surface2: mix(bg, text, 0.1), primary, secondary: second, secondFill: second, text, muted: mix(text, bg, 0.35), dark }), ''); const c = normChart(raw, T.L); if (!c) return '';
  const s = new Slide(T); drawChart(s, c, 0, 0, w, h); return s.xml.join('');
}

// images: { name: Buffer } for slides that reference a picture by name.
export function buildPptx(spec, images = {}) {
  const deck = normalizeDeck(spec);
  const T = deckTheme(deck.theme, deck.lang);
  const imgMap = new Map(images && typeof images === 'object' ? Object.entries(images) : []);
  const files = []; const slideRels = []; const overrides = [];
  let mediaNo = 0; let sectionNo = 0; const exts = new Set();
  const summary = [];
  deck.slides.forEach((d, i) => {
    const s = new Slide(T);
    if (d.layout === 'section') sectionNo++;
    const ctx = { deck, index: i, total: deck.slides.length, images: imgMap, sectionNo };
    (own(R, d.layout) || R.bullets)(s, d, ctx);
    summary.push({ layout: d.layout, title: d.title || d.statement || '' });
    const n = i + 1;
    const rl = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']];
    for (const m of s.media) { mediaNo++; exts.add(m.ext); files.push({ name: `ppt/media/image${mediaNo}.${m.ext}`, data: m.buf }); rl.push([m.rid, 'image', `../media/image${mediaNo}.${m.ext}`]); }
    if (d.notes) {
      rl.push(['rId2', 'notesSlide', `../notesSlides/notesSlide${n}.xml`]);
      files.push({ name: `ppt/notesSlides/notesSlide${n}.xml`, data: `${XML}<p:notes ${NS}><p:cSld><p:spTree>${EMPTY_TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="${T.tag}" dirty="0"/><a:t>${xmlEsc(d.notes)}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>` });
      files.push({ name: `ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, data: rels([['rId1', 'notesMaster', '../notesMasters/notesMaster1.xml'], ['rId2', 'slide', `../slides/slide${n}.xml`]]) });
      overrides.push(`<Override PartName="/ppt/notesSlides/notesSlide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`);
    }
    files.push({ name: `ppt/slides/slide${n}.xml`, data: `${XML}<p:sld ${NS}><p:cSld><p:spTree>${EMPTY_TREE}${s.xml.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>` });
    files.push({ name: `ppt/slides/_rels/slide${n}.xml.rels`, data: rels(rl) });
    overrides.push(`<Override PartName="/ppt/slides/slide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
    slideRels.push(n);
  });
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const mime = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif' };
  files.push(
    { name: '[Content_Types].xml', data: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...exts].map((e) => `<Default Extension="${e}" ContentType="${mime[e]}"/>`).join('')}<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>${overrides.join('')}</Types>` },
    { name: '_rels/.rels', data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>` },
    { name: 'docProps/core.xml', data: `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEsc(deck.title)}</dc:title><dc:creator>${xmlEsc(deck.author || 'Comedy Harness')}</dc:creator><dc:language>${T.tag}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>` },
    { name: 'docProps/app.xml', data: `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Comedy Harness</Application><Slides>${deck.slides.length}</Slides></Properties>` },
    { name: 'ppt/presentation.xml', data: `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${slideRels.map((n) => `<p:sldId id="${255 + n}" r:id="rId${n + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${emu(W)}" cy="${emu(H)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>` },
    { name: 'ppt/_rels/presentation.xml.rels', data: rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'notesMaster', 'notesMasters/notesMaster1.xml'], ['rId3', 'theme', 'theme/theme1.xml'], ...slideRels.map((n) => [`rId${n + 3}`, 'slide', `slides/slide${n}.xml`])]) },
    { name: 'ppt/theme/theme1.xml', data: themeXml(T) },
    { name: 'ppt/theme/theme2.xml', data: themeXml(T) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex(T.bg)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMap ${CLR_MAP}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>` },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>` },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]) },
    { name: 'ppt/notesMasters/notesMaster1.xml', data: `${XML}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${EMPTY_TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln></p:spPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr lvl="0"/><a:r><a:rPr lang="${T.tag}"/><a:t>Notes</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMap ${CLR_MAP}/><p:notesStyle><a:lvl1pPr marL="0" algn="l"><a:defRPr sz="1200"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:latin typeface="${xmlEsc(T.fontBody)}"/>${T.ea ? `<a:ea typeface="${xmlEsc(T.ea)}"/>` : ''}</a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>` },
    { name: 'ppt/notesMasters/_rels/notesMaster1.xml.rels', data: rels([['rId1', 'theme', '../theme/theme2.xml']]) },
  );
  // [Content_Types].xml must come first in the package.
  files.sort((a, b) => (a.name === '[Content_Types].xml' ? -1 : b.name === '[Content_Types].xml' ? 1 : 0));
  return { buffer: zip(files), title: deck.title, theme: T.name, slides: summary, language: deck.lang };
}

// What the model is told about each layout (kept next to the renderers so they can't drift apart).
export const LAYOUT_GUIDE = `Layouts (pick the one that fits each slide's content; never repeat one layout many times in a row):
- title: title, subtitle. variant: left | center | split (split also takes bullets)
- section: title, subtitle (a chapter divider)
- agenda: items [{title, desc}] or strings
- bullets: bullets [3-6 strings; "Label: detail" works]. variant: list | cards | numbered
- two_column: left_title, left_bullets, right_title, right_bullets
- comparison: columns [{title, points[], highlight}] (2-3 columns), or pros[] and cons[]
- before_after: before {title, points[]}, after {title, points[]} (how things change)
- stats: stats [{value, label, desc, trend}] (2-6), optional bullets
- big_number: value, label, desc, optional bullets
- chart: chart {type: column | bar | stacked | line | area | pie | donut, categories[], series [{name, values[]}], unit, prefix}, insights[]
- dashboard: stats [2-4], chart {...}, insights[] (one slide with KPIs, a chart and what it means)
- table: columns[], rows[][] (up to 9 rows, 7 columns), highlight_row
- steps: steps [{title, desc}] (2-6). variant: horizontal | vertical
- timeline: timeline [{year, title, desc}] (2-6)
- roadmap: phases [{name, period, items[]}] (2-5)
- gantt: periods [labels like "Jan".."Jun" or "Q1".."Q4"], tasks [{name, start, end, owner}] (2-8; start and end are period labels or numbers from 1)
- cycle: stages [{title, desc}] (3-6, a repeating loop), center (optional short label)
- pyramid: levels [{title, desc}] (3-5, the top level first)
- venn: sets [{title, desc}] (2-3), overlap (what they share)
- hierarchy: root {title, desc}, children [{title, desc, items[]}] (2-5; an org chart or a structure)
- features_grid: features [{title, desc}] (2-6)
- swot: swot {strengths[], weaknesses[], opportunities[], threats[]}
- matrix: quadrants [4 x {title, desc}], x_axis, y_axis (a 2x2 grid)
- funnel: stages [{label, value, desc}] (3-6, widest first)
- progress: bars [{label, value (0-100 or any number), note}] (2-7)
- pricing: pricing [{name, price, period, desc, features[], highlight}] (2-4)
- team: team [{name, role, bio}] (2-6)
- quote: quote {quote, author, role, takeaways[]}
- spotlight: title, media_title (a short bold statement), bullets [2-5]
- statement: statement (one big sentence), support. variant: plain | accent
- checklist: checklist [{text, done, owner}] (2-8)
- qa: qa [{q, a}] (2-4)
- image: title, subtitle, image (a picture file in the workspace, shown full-slide)
- closing: title, subtitle, bullets [up to 4 takeaways], cta
Every slide may also have "notes" (speaker notes) and "subtitle" (a short tag above the title).
Themes: ${Object.values(THEMES).map((t) => t.id).join(', ')} (leave theme out to have one picked for the topic).`;
