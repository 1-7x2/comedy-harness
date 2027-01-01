// Self-contained offline export of a chat: one .html file (or Markdown), nothing fetched from anywhere. Comedy
// Harness's dark/pink theme. A message looks as it does in the app: public/markdown.js draws it (tables, callouts,
// footnotes…). Should that not load, a small safe renderer here does (escape HTML first, then format), with the app's math
// rules: $…$, $$…$$, \(…\), \[…\] and ```math fences become KaTeX from the vendored bundle, drawn here in Node with
// its fonts inlined. ```mermaid is a diagram the app already drew (SVG passed in and scrubbed) or, when there is no
// SVG, its source in <pre class="mermaid"> plus the vendored mermaid.min.js embedded once to draw it on open. The
// only case where the file has a script. A CSP allows nothing but that. Tool calls fold into <details>; diff lines
// are coloured.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { sanitizeText } from './sanitize.js';
import { withoutUi } from '../public/genui.js';
import { pictureLookup, plainPictures } from '../public/webpics.js';
import { EMOJI } from '../public/emoji.js';
import { hideFaces, showFaces } from '../public/faces.js';
import { markdownMark } from '../public/chatfile.js';
import { ownText } from '../public/chattitle.js';

const VENDOR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'vendor');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}\n…[truncated ${s.length - n} characters]` : s);
const textOf = (sanitize) => (sanitize ? (s) => sanitizeText(String(s ?? '')) : (s) => String(s ?? ''));
const safeIso = (v) => { if (!v) return ''; const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toISOString(); };

// ------------------------------------------------------------------ math (KaTeX from the app's own bundle)
// public/vendor/richmd.js is the browser bundle the app draws with (marked + KaTeX + highlight.js). Evaluating its
// IIFE once in a sandbox gives the same KaTeX the live view uses; nothing is downloaded. A read/eval failure caches
// null, and every equation then stays plain text (an export never breaks).
let katexLib;
let reader = null; // public/markdown.js, loaded in the same sandbox
let drawing = null; // that sandbox's window
let now = {}; // the message being drawn: { ctx, diagrams }
function getKatex() {
  if (katexLib !== undefined) return katexLib;
  katexLib = null;
  // (the checks flip this on to prove the fallback; it is not a setting)
  if (process.env.COMEDY_EXPORT_PLAIN_MATH === '1') return katexLib;
  try {
    const noop = () => {};
    const el = () => ({ setAttribute: noop, appendChild: noop, removeChild: noop, style: {}, classList: { add: noop, remove: noop }, querySelector: () => null, querySelectorAll: () => [] });
    const win = {};
    const sandbox = {
      console: { log: noop, warn: noop, error: noop }, setTimeout, clearTimeout, window: win, self: win, navigator: { userAgent: '' },
      document: { addEventListener: noop, removeEventListener: noop, createElement: el, createTextNode: () => ({}), documentElement: {}, head: { appendChild: noop }, body: { appendChild: noop }, querySelectorAll: () => [], compatMode: 'CSS1Compat' },
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(readFileSync(path.join(VENDOR, 'richmd.js'), 'utf8'), sandbox, { filename: 'richmd.js' });
    const k = win.ComedyRich?.katex;
    if (k && typeof k.renderToString === 'function') katexLib = k;
    win.EMOJI_NAMES = EMOJI; win.FACES = { hideFaces, showFaces };
    win.MD_OPTIONS = {
      still: true, // no buttons: a page without scripts
      code: (text, lang) => codeBlock(text, lang),
      diagram: (text) => diagramBlock(text, now.ctx, now.diagrams),
      image: (src, alt) => now.picture?.(src, alt) ?? (/^data:image\/(?:png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/=\s]+$/i.test(src) ? `<img class="md-img" src="${esc(src)}" alt="${esc(alt)}">`
        : `<span class="md-link">${esc(alt || 'Picture')} <span class="md-url">${esc(src)}</span></span>`),
    };
    vm.runInContext(readFileSync(path.join(VENDOR, '..', 'markdown.js'), 'utf8'), sandbox, { filename: 'markdown.js' });
    if (katexLib && typeof win.renderMarkdown === 'function') { reader = win.renderMarkdown; drawing = win; }
  } catch { katexLib = null; }
  return katexLib;
}

// KaTeX's stylesheet with every font as a data: URI (only the .woff2 files are kept; the .woff/.ttf fallbacks are
// dropped), built once. An export without math never pays for it.
let mathCssCache;
function mathCss() {
  if (mathCssCache !== undefined) return mathCssCache;
  mathCssCache = '';
  try {
    const css = readFileSync(path.join(VENDOR, 'katex.min.css'), 'utf8');
    mathCssCache = css.replace(/@font-face\{[^}]*\}/g, (block) => {
      const decl = /(src\s*:\s*)([^;}]+)/i.exec(block);
      if (!decl) return block;
      const kept = decl[2].split(',').map((part) => {
        const m = /url\(\s*["']?([^)"']+)["']?\s*\)/i.exec(part);
        if (!m) return part.trim();
        const file = path.basename(m[1].split(/[?#]/)[0]);
        if (!/\.woff2$/i.test(file)) return ''; // .woff and .ttf fallbacks are not needed
        try {
          const b64 = readFileSync(path.join(VENDOR, 'fonts', file)).toString('base64');
          return part.replace(m[0], `url(data:font/woff2;base64,${b64})`);
        } catch { return ''; }
      }).filter(Boolean);
      return kept.length ? block.replace(decl[2], kept.join(',')) : '';
    });
  } catch { mathCssCache = ''; }
  return mathCssCache;
}

// A formula, exactly as public/markdown.js draws one (same options, same 6000-character cap, same left-aligned short
// display formula). null means KaTeX is not available: the caller keeps the source as plain text.
function tex(expr, display, ctx) {
  const src = String(expr ?? '').trim();
  if (!src) return '';
  const k = getKatex();
  if (!k) return null;
  if (src.length > 6000) return `<code>${esc(src)}</code>`;
  let html;
  try {
    html = k.renderToString(src, { displayMode: display, throwOnError: false, strict: false, trust: false, output: 'htmlAndMathml', errorColor: '#ff5a6a', maxExpand: 500 });
  } catch { return null; }
  ctx.math = true;
  const short = display && src.length <= 40 && !/\\(?:frac|dfrac|tfrac|sum|int|iint|oint|prod|lim|sqrt|begin|over|binom|matrix|cases|underbrace|overbrace|stackrel)\b|\^|_|\\\\/.test(src);
  return display ? `<div class="math-display${short ? ' short' : ''}">${html}</div>` : `<span class="math-inline">${html}</span>`;
}

// The app's math rules (public/markdown.js, mathBlock/mathInline): the closing $ of inline math cannot follow a
// space or come before a digit, so "$5 and $10" is money, not math. Math is lifted out before HTML escaping, never
// inside an inline code span or a fenced block; rendered formulas come back through placeholders.
const MATH_DOLLAR_INLINE = /^\$(?!\$|\s)((?:[^$\n\\]|\\.)+?)(?<!\s)\$(?!\d)/;
function extractMath(line, ctx, subs) {
  const s = String(line);
  let out = '';
  let i = 0;
  while (i < s.length) {
    const at = s[i];
    if (at === '`') {
      const ticks = /^`+/.exec(s.slice(i))[0];
      const close = s.indexOf(ticks, i + ticks.length);
      if (close < 0) { out += s.slice(i); break; }
      out += s.slice(i, close + ticks.length);
      i = close + ticks.length;
      continue;
    }
    const prev = i > 0 ? s[i - 1] : '';
    let m = null;
    let display = false;
    if (at === '\\' && prev !== '\\') {
      m = /^\\\[([\s\S]+?)\\\]/.exec(s.slice(i));
      if (m) display = true;
      else m = /^\\\(([\s\S]+?)\\\)/.exec(s.slice(i));
    } else if (at === '$' && prev !== '\\') {
      m = /^\$\$((?:[^$\\]|\\[\s\S]|\$(?!\$))+?)\$\$/.exec(s.slice(i));
      if (m) display = true;
      else m = MATH_DOLLAR_INLINE.exec(s.slice(i));
    }
    if (!m) { out += at; i += 1; continue; }
    const html = tex(m[1], display, ctx);
    if (html == null) out += m[0]; // fallback: the source, formatted as ordinary text
    else out += `\u0000${subs.push(html) - 1}\u0000`;
    i += m[0].length;
  }
  return out;
}

// A display equation on lines of its own ($$ … $$ or \[ … \]), like the app's mathBlock. null: not a block (then the
// lines go through the normal paragraph path).
function blockMath(lines, i, ctx) {
  const head = /^[ \t]*(\$\$|\\\[)/.exec(lines[i]);
  if (!head) return null;
  const open = head[1];
  const close = open === '$$' ? '$$' : '\\]';
  const rest = lines[i].slice(head[0].length);
  const first = rest.indexOf(close);
  let body;
  let next;
  if (first >= 0) {
    if (rest.slice(first + close.length).trim()) return null;
    body = rest.slice(0, first);
    next = i;
  } else {
    const parts = [rest];
    next = -1;
    for (let j = i + 1; j < lines.length; j++) {
      const at = lines[j].indexOf(close);
      if (at >= 0) {
        if (lines[j].slice(at + close.length).trim()) return null;
        parts.push(lines[j].slice(0, at));
        next = j;
        break;
      }
      parts.push(lines[j]);
      if (parts.join('\n').length > 200000) return null;
    }
    if (next < 0) return null;
    body = parts.join('\n');
  }
  const html = tex(body, true, ctx);
  return html == null ? null : { html, next };
}

// ------------------------------------------------------------------ mermaid (a drawn SVG, or the source + bundle)
// Only #fragment and safe raster data: image URLs may stay in a diagram; scripts, iframes, on* handlers and javascript: go.
function safeAttrUrl(v) {
  const s = String(v || '').trim();
  return /^#/.test(s) || /^data:image\/(?:png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/=\s]+$/i.test(s);
}
function sanitizeSvg(svg) {
  let s = String(svg ?? '');
  // Repeat until stable: removing one dangerous tag or handler can butt two half-tokens together into a new one.
  for (let before = ''; before !== s;) {
    before = s;
    s = s
      .replace(/<(script|iframe|object|embed|applet|meta|base|link)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<(script|iframe|object|embed|applet|meta|base|link)\b[^>]*\/?>/gi, '');
    s = s.replace(/<[a-z](?:"[^"]*"|'[^']*'|[^>"'])*>/gi, (tag) => tag
      .replace(/[\s/]+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s/>]+)/gi, ' ')
      .replace(/[\s/]+(?:xlink:href|href|src|action|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+))/gi, (m, a, b, c) => (safeAttrUrl(a ?? b ?? c) ? m : ' ')));
  }
  // url(...) inside a style attribute (mermaid uses a few): keep fragments and safe raster data: images, drop the rest.
  s = s.replace(/[\s/]+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (_m, a, b) => {
    const v = String(a ?? b ?? '');
    const cleaned = v.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi, (u, x, y, z) => (safeAttrUrl(x ?? y ?? z) ? u : 'none'));
    return ` style="${cleaned.replace(/"/g, '&quot;')}"`;
  });
  // url(...) anywhere else (a <style> element, for instance): same rule.
  s = s.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi, (u, a, b, c) => (safeAttrUrl(String(a ?? b ?? c ?? '').replace(/["']/g, '').trim()) ? u : 'none'));
  s = s.replace(/(?:javascript|vbscript)\s*:/gi, '');
  return s;
}

let mermaidCache;
function mermaidBundle() {
  if (mermaidCache !== undefined) return mermaidCache;
  try { mermaidCache = readFileSync(path.join(VENDOR, 'mermaid.min.js'), 'utf8').replace(/<\/(script)/gi, '<\\/$1'); }
  catch { mermaidCache = ''; }
  return mermaidCache;
}

// Drawn on open, in the page, with the app's own dark/pink setup; a diagram that will not draw leaves its source.
const MERMAID_BOOT = `(function () {
  try {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'dark', fontFamily: 'inherit', themeVariables: { darkMode: true, background: '#1f1f1f', primaryColor: '#2f2f2f', primaryBorderColor: '#ed2553', primaryTextColor: '#e2e2e2', lineColor: '#a3a3a3', secondaryColor: '#343434', tertiaryColor: '#262626', noteBkgColor: '#343434', noteTextColor: '#e2e2e2' } });
  } catch (e) { return; }
  var blocks = document.querySelectorAll('pre.mermaid'), n = 0;
  function next() {
    var el = blocks[n];
    n += 1;
    if (!el) return;
    var src = el.textContent;
    function done(ok, svg) {
      if (ok) { var box = document.createElement('div'); box.className = 'diagram'; box.innerHTML = svg; el.parentNode.replaceChild(box, el); }
      else { var junk = document.getElementById('dch-export-' + n); if (junk && junk.parentNode) junk.parentNode.removeChild(junk); el.className = ''; el.textContent = ''; var c = document.createElement('code'); c.textContent = src; el.appendChild(c); }
      next();
    }
    try { mermaid.render('ch-export-' + n, src).then(function (r) { done(!!(r && r.svg), r && r.svg); }, function () { done(false); }); }
    catch (e) { done(false); }
  }
  next();
})();`;

// Inline formatting on already-escaped text. Links become plain spans: the file never points anywhere. Rendered math
// was swapped for NUL placeholders; it comes back here, after formatting, so its HTML is never touched.
function inline(s, subs = []) {
  const html = s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<span class="md-link">$1 <span class="md-url">$2</span></span>');
  return subs.length ? html.replace(/\u0000(\d+)\u0000/g, (_, n) => subs[+n] ?? '') : html;
}

function codeBlock(text, lang = '') {
  const isDiff = /^diff$/i.test(String(lang).trim()) || /^(\+\+\+ |--- |@@ )/m.test(text);
  if (isDiff) {
    const html = String(text).split(/\r?\n/).map((l) => {
      const cls = /^(\+\+\+|---|@@)/.test(l) ? 'diff-hunk' : /^\+/.test(l) ? 'diff-add' : /^-/.test(l) ? 'diff-del' : '';
      return cls ? `<span class="${cls}">${esc(l)}</span>` : esc(l);
    }).join('\n');
    return `<pre class="diff">${html}</pre>`;
  }
  return `<pre><code>${esc(text)}</code></pre>`;
}

// A ```mermaid block: the app's drawn SVG when the page sent one, otherwise its source for mermaid.min.js to draw.
function diagramBlock(text, ctx, diagrams) {
  const source = String(text ?? '').trim();
  const svg = diagrams && typeof diagrams === 'object' ? diagrams[source] : '';
  if (typeof svg === 'string' && svg.trim()) {
    return `<div class="diagram">${sanitizeSvg(svg)}</div>`;
  }
  ctx.mermaid = true;
  return `<pre class="mermaid">${esc(source)}</pre>`;
}

// A message as the app draws it. Without the app's reader: headings, lists, blockquotes, fenced code, display math, mermaid
// and paragraphs, small on purpose.
function renderMarkdown(src, ctx, diagrams) {
  getKatex();
  if (reader) {
    now = { ctx, diagrams };
    const html = reader(String(src ?? '').replace(/\u0000/g, ''));
    if (html.includes('class="katex')) ctx.math = true;
    return html;
  }
  const lines = String(src ?? '').replace(/\u0000/g, '').split(/\r?\n/);
  const out = [];
  const subs = []; // rendered formulas for this message, by placeholder number
  let para = [];
  let list = null;
  let code = null;
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '), subs)}</p>`); para = []; } };
  const flushList = () => {
    if (list) { out.push(`<${list.type}>${list.items.map((i) => `<li>${inline(i.text, subs)}</li>`).join('')}</${list.type}>`); list = null; }
  };
  const closeCode = () => {
    const text = code.lines.join('\n');
    const lang = String(code.lang || '').trim().split(/\s+/)[0].toLowerCase();
    if (code.closed && ['math', 'latex', 'tex', 'katex'].includes(lang) && !/\\documentclass|\\begin\{document\}/.test(text)) {
      const math = tex(text, true, ctx);
      out.push(math != null ? math : codeBlock(text, code.lang));
    } else if (code.closed && lang === 'mermaid' && text.trim()) out.push(diagramBlock(text, ctx, diagrams));
    else out.push(codeBlock(text, code.lang));
    code = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const fence = /^\s*```(.*)$/.exec(raw);
    if (fence) {
      if (code) { code.closed = true; closeCode(); }
      else { flushPara(); flushList(); code = { lang: fence[1].trim(), lines: [], closed: false }; }
      continue;
    }
    if (code) { code.lines.push(raw); continue; }
    const bm = blockMath(lines, i, ctx);
    if (bm) { flushPara(); flushList(); out.push(bm.html); i = bm.next; continue; }
    const line = esc(extractMath(raw, ctx, subs));
    if (!line.trim()) { flushPara(); flushList(); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { flushPara(); flushList(); out.push(`<h${h[1].length}>${inline(h[2], subs)}</h${h[1].length}>`); continue; }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { flushPara(); flushList(); out.push('<hr>'); continue; }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flushPara();
      const type = ul ? 'ul' : 'ol';
      if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
      list.items.push({ text: (ul || ol)[1] });
      continue;
    }
    flushList();
    const q = /^&gt;\s?(.*)$/.exec(line);
    if (q) { flushPara(); out.push(`<blockquote>${inline(q[1], subs)}</blockquote>`); continue; }
    para.push(line);
  }
  if (code) closeCode();
  flushPara(); flushList();
  return out.join('\n');
}

function toolHtml(t, result, T) {
  const args = clip(JSON.stringify(t.args ?? {}, null, 2), 8000);
  const res = result ? clip(String(result.content ?? ''), 8000) : '(no result)';
  const failed = result ? result.ok === false : false;
  return `<details class="tool${failed ? ' tool-bad' : ''}"><summary>Tool: ${esc(T(t.name || 'tool'))}${failed ? ' (failed)' : ''}</summary><div class="tool-body"><div class="tool-label">Arguments</div><pre>${esc(T(args))}</pre><div class="tool-label">Result</div>${codeBlock(T(res), '')}</div></details>`;
}

const CSS = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; background: #1f1f1f; color: #e2e2e2; font: 15px/1.55 system-ui, sans-serif; }
.wrap { max-width: 860px; margin: 0 auto; padding: 24px 16px 64px; }
header h1 { color: #ed2553; font-size: 22px; margin: 0 0 4px; }
.meta { color: #9a9a9a; font-size: 12px; margin: 0 0 20px; }
.chat { margin-bottom: 40px; }
.msg { margin: 0 0 18px; }
.who { font-size: 12px; color: #9a9a9a; margin-bottom: 4px; }
.user .bubble { border-left: 3px solid #ed2553; padding-left: 12px; }
.bubble p { margin: 6px 0; }
h1, h2, h3, h4, h5, h6 { color: #f0f0f0; margin: 14px 0 6px; line-height: 1.3; }
code { background: #2a2a2a; border: 1px solid #3a3a3a; border-radius: 4px; padding: 1px 5px; font-family: Consolas, Menlo, monospace; font-size: 13px; }
pre { background: #262626; border: 1px solid #3a3a3a; border-radius: 6px; padding: 10px 12px; overflow-x: auto; font-size: 13px; line-height: 1.5; font-family: Consolas, Menlo, monospace; }
pre code { background: none; border: 0; padding: 0; }
blockquote { border-left: 3px solid #3a3a3a; margin: 8px 0; padding: 2px 12px; color: #b9b9b9; }
hr { border: 0; border-top: 1px solid #3a3a3a; margin: 16px 0; }
ul, ol { margin: 6px 0; padding-left: 24px; }
li { margin: 2px 0; }
.table-wrap { margin: 10px 0 14px; overflow-x: auto; }
table { border-collapse: collapse; }
th, td { border-bottom: 1px solid #3a3a3a; padding: 7px 18px 7px 0; text-align: left; vertical-align: top; }
th { color: #f0f0f0; border-bottom-color: #4a4a4a; }
mark { background: rgba(237, 37, 83, .22); color: inherit; border-radius: 3px; padding: 0 2px; }
kbd { background: #2a2a2a; border: 1px solid #3a3a3a; border-bottom-width: 2px; border-radius: 4px; padding: 0 5px; font: 12px Consolas, Menlo, monospace; }
sub, sup { line-height: 0; }
dt { font-weight: 600; margin-top: 8px; }
dd { margin: 2px 0 4px 20px; }
.md-img { max-width: 100%; }
.md-fine, .md-notes { color: #9a9a9a; }
.md-notes { border-top: 1px solid #3a3a3a; margin-top: 14px; font-size: 13px; }
.md-box { display: inline-block; width: 12px; height: 12px; border: 1px solid #6f6f6f; border-radius: 3px; margin-right: 7px; vertical-align: -1px; }
.md-box.on { background: #ed2553; border-color: #ed2553; }
li:has(> .md-box) { list-style: none; margin-left: -20px; }
.md-spoiler input { position: absolute; opacity: 0; }
.md-spoiler span { background: #3a3a3a; color: transparent; border-radius: 4px; padding: 0 4px; cursor: pointer; }
.md-spoiler input:checked + span { background: #2a2a2a; color: inherit; }
.callout { border: 1px solid #3a3a3a; border-left: 3px solid #6f6f6f; border-radius: 6px; margin: 10px 0; background: #262626; }
.callout[data-tone="accent"], .callout[data-tone="bad"], .callout[data-tone="warn"] { border-left-color: #ed2553; }
.callout[data-tone="ok"] { border-left-color: #3fb950; }
.callout-title { display: flex; align-items: center; gap: 8px; padding: 8px 12px; font-weight: 600; list-style: none; }
details.callout > summary { cursor: pointer; }
.callout-icon, .callout-fold { display: inline-flex; line-height: 0; }
.callout-fold { margin-left: auto; }
.callout-body { padding: 0 12px 8px 36px; }
.md-link { color: #ed2553; }
.md-url { color: #9a9a9a; font-size: 12px; }
details.tool { border: 1px solid #3a3a3a; border-radius: 6px; margin: 8px 0; background: #262626; }
details.tool summary { cursor: pointer; padding: 6px 10px; color: #ed2553; font-size: 13px; }
details.tool[open] summary { border-bottom: 1px solid #3a3a3a; }
.tool-body { padding: 8px 10px; }
.tool-label { font-size: 11px; color: #9a9a9a; text-transform: uppercase; letter-spacing: .04em; margin: 6px 0 2px; }
.tool-bad summary { color: #ff6b81; }
.diff-add { color: #3fb950; }
.diff-del { color: #ed2553; }
.diff-hunk { color: #9a9a9a; }
.event { color: #9a9a9a; font-size: 12px; border-left: 3px solid #3a3a3a; padding-left: 10px; margin: 10px 0; }
.attach { color: #9a9a9a; font-size: 12px; }
.diagram { margin: 10px 0 12px; overflow-x: auto; }
.diagram svg { max-width: 100%; height: auto; }
.math-display { margin: 10px 0 12px; overflow-x: auto; overflow-y: hidden; padding: 2px 0; }
.math-display .katex-display { margin: 0; }
.math-display.short { margin: 6px 0 10px; }
.math-display.short .katex-display, .math-display.short .katex-display > .katex { text-align: left; }
.katex { font-size: 1.12em; }
.math-inline .katex { white-space: nowrap; }
footer { color: #9a9a9a; font-size: 12px; border-top: 1px solid #3a3a3a; padding-top: 12px; }
`;

// The text of a message as it was written, next to how it is drawn, so Import brings it back exactly (lib/chatimport.js).
// Left out when a picture is inside it, which would be in the file twice.
const asWritten = (t) => (t && !/data:[\w.+-]+\/[\w.+-]+;base64,[\w+/=]{2000}/.test(t) ? ` data-md="${esc(t).replace(/\n/g, '&#10;')}"` : '');
function sessionHtml(s, T, ctx, diagrams) {
  const msgs = s?.messages || [];
  const results = new Map(msgs.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  const used = new Set();
  const body = [];
  const picture = pictureLookup(msgs);
  const plain = (m) => plainPictures(withoutUi(m.content, (i) => m.ui?.[i]?.values || {}), picture); // interface and web pictures as plain Markdown, with their links
  const title = T(s?.title || 'Chat');
  const when = safeIso(s?.updated);
  const ws = s?.workspace ? T(s.workspace) : '';
  const model = s?.model ? T(`${s.model.provider || ''}:${s.model.name || ''}`) : '';
  body.push(`<header><h1>${esc(title)}</h1><p class="meta">${esc(when)}${ws ? ` · ${esc(ws)}` : ''}${model ? ` · ${esc(model)}` : ''}</p></header>`);
  for (const m of msgs) {
    if (m.hidden) continue;
    if (m.role === 'user') {
      const atts = (m.attachments || []).map((a) => `<div class="attach">Attachment: ${esc(T(a.name || ''))}</div>`).join('');
      body.push(`<section class="msg user"><div class="who">You</div><div class="bubble"${asWritten(T(ownText(m)))}>${renderMarkdown(T(ownText(m)), ctx, diagrams)}${atts}</div></section>`);
    } else if (m.role === 'assistant') {
      const tools = (m.toolCalls || []).map((t) => { used.add(t.id); return toolHtml(t, results.get(t.id), T); }).join('');
      body.push(`<section class="msg assistant"><div class="who">${esc(T(m.model?.name || 'Assistant'))}</div><div class="bubble"${m.content ? asWritten(T(plain(m))) : ''}>${m.content ? renderMarkdown(T(plain(m)), ctx, diagrams) : ''}${tools}</div></section>`);
    } else if (m.role === 'tool' && !used.has(m.toolCallId)) {
      body.push(`<section class="msg">${toolHtml({ id: m.toolCallId, name: m.toolName || 'tool', args: {} }, m, T)}</section>`);
    } else if (m.role === 'event') {
      body.push(`<div class="event">${esc(T(m.content || ''))}</div>`);
    }
  }
  return `<article class="chat">${body.join('\n')}</article>`;
}

// Markdown as a page to print (create_pdf, lib/tools/pdf.js): black on white, formulas and diagrams drawn, links kept.
// picture(src, alt): the HTML of a picture that is not a data: address (null: only its words).
const PRINT_CSS = `
body { font: 11pt/1.55 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif; color: #1a1a1a; background: #fff; margin: 0; overflow-wrap: anywhere; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; margin: 1.3em 0 .5em; break-after: avoid; } h1 { font-size: 1.9em; margin-top: 0; } h2 { font-size: 1.45em; } h3 { font-size: 1.2em; }
p, ul, ol, blockquote, table, pre { margin: 0 0 .8em; } li { margin: .2em 0; } a { color: #a8163a; }
pre { background: #f5f5f5; border: 1px solid #e2e2e2; border-radius: 4px; padding: 8px 10px; white-space: pre-wrap; } code { font: 9.5pt/1.45 Consolas, Menlo, "DejaVu Sans Mono", monospace; } :not(pre) > code { background: #f1f1f1; padding: 1px 4px; border-radius: 3px; }
table { border-collapse: collapse; } th, td { border: 1px solid #c9c9c9; padding: 4px 8px; text-align: left; vertical-align: top; } th { background: #f3f3f3; } tr, img, .diagram, .math-display { break-inside: avoid; }
blockquote, .callout, .md-callout { border-left: 3px solid #cfcfcf; padding-left: 12px; margin-left: 0; color: #444; } hr { border: 0; border-top: 1px solid #cfcfcf; margin: 1.4em 0; }
img, .diagram svg { max-width: 100%; height: auto; } .diagram { margin: 10px 0 14px; } .katex { font-size: 1.1em; } .md-box { display: inline-block; width: .8em; height: .8em; border: 1px solid #777; border-radius: 2px; margin-right: .4em; vertical-align: -1px; } .md-box.on { background: #a8163a; border-color: #a8163a; }
.diff-add { color: #18733a; } .diff-del { color: #b3123c; } .diff-hunk { color: #777; } mark { background: #ffef9e; } details > summary { list-style: none; font-weight: 600; } button { display: none; }
`;
export function documentHtml(markdown, { title = '', css = '', picture = null } = {}) {
  getKatex(); const ctx = { math: false, mermaid: false }; const opts = drawing?.MD_OPTIONS; let body;
  try { if (opts) opts.links = true; now = { ctx, picture }; body = reader ? reader(String(markdown ?? '').replace(/\u0000/g, '')) : renderMarkdown(markdown, ctx, null); } finally { if (opts) opts.links = false; now = {}; }
  body = body.replace(/<details(?![^>]*\sopen\b)/g, '<details open'); // (a folded part would be left out on paper)
  const math = ctx.math || body.includes('class="katex'); const mermaidJs = ctx.mermaid ? mermaidBundle() : '';
  const boot = MERMAID_BOOT.replace(/mermaid\.initialize\(\{[\s\S]*?\}\);/, "mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral', fontFamily: 'inherit' });");
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}${math ? mathCss() : ''}${css}</style></head>
<body>${body}${mermaidJs ? `<script>${mermaidJs}</script><script>${boot}</script>` : ''}</body></html>`;
}

// One self-contained .html for one session or an array of them. sanitize: redact secrets and personal paths first.
// diagrams: { "<mermaid source>": "<svg>" } already drawn by the app (the page sends them with POST /api/export);
// sources without one get the embedded mermaid fallback.
export function exportHtml(sessions, { sanitize = false, diagrams = null } = {}) {
  const list = (Array.isArray(sessions) ? sessions : [sessions]).filter(Boolean);
  const T = textOf(sanitize);
  const ctx = { math: false, mermaid: false };
  const body = list.map((s) => sessionHtml(s, T, ctx, diagrams)).join('\n');
  const first = list[0]?.title || 'Chat';
  const title = list.length === 1 ? first : `Comedy Harness export (${list.length} chats)`;
  const mermaidJs = ctx.mermaid ? mermaidBundle() : '';
  const script = mermaidJs ? `<script>${mermaidJs}</script>\n<script>${MERMAID_BOOT}</script>\n` : '';
  const csp = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; script-src ${script ? "'unsafe-inline'" : "'none'"}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>${esc(T(title))}</title>
<style>${CSS}${ctx.math ? mathCss() : ''}</style>
</head>
<body>
<div class="wrap">
${body}
<footer>Exported from Comedy Harness${sanitize ? ' (sanitized: secrets and personal paths redacted)' : ''}. This file works offline and loads nothing external.</footer>
</div>
${script}</body>
</html>
`;
}

// The same transcript as Markdown (for sharing in issues and notes). One session or many, joined with ---.
export function exportMarkdown(sessions, { sanitize = false } = {}) {
  const list = (Array.isArray(sessions) ? sessions : [sessions]).filter(Boolean);
  const T = textOf(sanitize);
  return list.map((s) => {
    const msgs = s?.messages || [];
    const results = new Map(msgs.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
    const when = safeIso(s?.updated);
    const lines = [`# ${T(s?.title || 'Chat')}`, '', `_Exported from Comedy Harness${when ? ` on ${when}` : ''}${sanitize ? ' (sanitized)' : ''}_`, ''];
    for (const m of msgs) {
      if (m.hidden) continue;
      if (m.role === 'user') lines.push('## You', '', T(ownText(m)), ...(m.attachments || []).map((a) => `- Attachment: ${T(a.name || '')}`), '');
      else if (m.role === 'assistant') {
        lines.push(`## ${T(m.model?.name || 'Assistant')}`, '');
        if (m.content) lines.push(T(m.content), '');
        for (const t of m.toolCalls || []) {
          const r = results.get(t.id);
          lines.push(`<details><summary>Tool: ${T(t.name || 'tool')}</summary>`, '', '```', clip(T(JSON.stringify(t.args ?? {})), 2000), '```', '', '```', clip(T(String(r?.content ?? '(no result)')), 3000), '```', '', '</details>', '');
        }
      } else if (m.role === 'event') lines.push(`> ${T(m.content || '')}`, '');
    }
    lines.push(markdownMark({ messages: msgs, text: T }));
    return lines.join('\n');
  }).join('\n\n---\n\n');
}
