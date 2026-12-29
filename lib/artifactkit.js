// Artifact pages beyond plain HTML: a chart (Chart.js), a table (Grid.js), a slide deck (Markdown slides with a
// presenter), and a document page for printing to PDF. The libraries come from public/vendor (no network: these
// pages are served with a policy that allows none). HTML artifacts get a small runtime (window.comedy): data kept
// for the artifact, asking the AI (the app asks you first), and a comment for the AI; it talks to the app only by
// postMessage, and the app decides.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseInline, extractFootnotes, matchTableStart, isTableBodyRow, splitTableRow, normalizeRow } from './mdformat.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const vendorCache = new Map();
const vendor = (root, f) => { if (!vendorCache.has(f)) vendorCache.set(f, fs.readFileSync(path.join(root, 'public', 'vendor', f), 'utf8')); return vendorCache.get(f); };
const noClose = (s) => String(s).replace(/<\/script/gi, '<\\/script'); // inline script text that cannot end its tag
const PAGE_CSS = 'html,body{margin:0;background:#1b1b1b;color:#e6e6e6;font:14px/1.5 system-ui,"Segoe UI",sans-serif}body{padding:14px}a{color:#7ab7ff}';

// A small Markdown → HTML for slides and printed documents (headings, lists, quotes, code, images, links), with the
// formatting a chat message knows (lib/mdformat.js, read as public/markdown.js reads it): bold, italic, crossed out,
// underlined, marked, small, raised and low text, footnotes, and tables with aligned columns.
const TAG = { bold: 'b', italic: 'i', strike: 's', underline: 'u', mark: 'mark', small: 'small', sub: 'sub', sup: 'sup' };
function inlineHtml(nodes, fn) {
  return nodes.map((n) => {
    if (n.type === 'text') return esc(n.text);
    if (n.type === 'br') return '<br>';
    if (n.type === 'code' || n.type === 'kbd') return `<${n.type}>${esc(n.text)}</${n.type}>`;
    if (n.type === 'image') return /^(https?:|data:image\/)/i.test(n.url) ? `<img alt="${esc(n.alt)}" src="${esc(n.url)}">` : '';
    if (n.type === 'link') return /^https?:/i.test(n.url) ? `<a href="${esc(n.url)}" target="_blank" rel="noopener">${inlineHtml(n.children, fn)}</a>` : inlineHtml(n.children, fn);
    if (n.type === 'footnote') { const k = fn.ref(n.id); return k ? `<sup class="fn">${k}</sup>` : ''; }
    return TAG[n.type] ? `<${TAG[n.type]}>${inlineHtml(n.children || [], fn)}</${TAG[n.type]}>` : inlineHtml(n.children || [], fn);
  }).join('');
}
export function miniMarkdown(md) {
  // Footnotes ([^1] and "[^1]: text"): raised numbers in the order they are used, their texts at the end.
  const { body, footnotes } = extractFootnotes(md);
  const used = [];
  const fn = { ref: (id) => { if (!footnotes.has(id)) return 0; if (!used.includes(id)) used.push(id); return used.indexOf(id) + 1; } };
  const inline = (t) => inlineHtml(parseInline(t, { images: true, footnotes }), fn);
  const out = []; const lines = String(body || '').replace(/\r/g, '').split('\n');
  let list = null; let code = null; let para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
  for (let at = 0; at < lines.length; at++) {
    const l = lines[at];
    if (code) { if (/^```/.test(l)) { out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); code = null; } else code.push(l); continue; }
    if (/^```/.test(l)) { flushPara(); flushList(); code = []; continue; }
    const table = matchTableStart(lines, at);
    if (table) { // a GitHub table: its header, a separator line that sets each column's alignment, its rows
      flushPara(); flushList();
      const cols = table.header.length; const al = (c) => (table.align[c] ? ` style="text-align:${table.align[c]}"` : '');
      const rows = [];
      for (at += 2; at < lines.length && isTableBodyRow(lines[at]); at++) rows.push(normalizeRow(splitTableRow(lines[at]), cols));
      at--;
      out.push(`<table><thead><tr>${table.header.map((h, c) => `<th${al(c)}>${inline(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, c) => `<td${al(c)}>${inline(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) { flushPara(); flushList(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    const li = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(l);
    if (li) { flushPara(); const tag = li[1] ? 'ul' : 'ol'; if (list && list.tag !== tag) flushList(); list ||= { tag, items: [] }; list.items.push(li[3]); continue; }
    if (/^>\s?/.test(l)) { flushPara(); flushList(); out.push(`<blockquote>${inline(l.replace(/^>\s?/, ''))}</blockquote>`); continue; }
    if (!l.trim()) { flushPara(); flushList(); continue; }
    flushList(); para.push(l);
  }
  if (code) out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
  flushPara(); flushList();
  // A note may name another one: it joins the end of the list while the list is written.
  const notes = [];
  for (let k = 0; k < used.length; k++) notes.push(`<li>${inline(footnotes.get(used[k]))}</li>`);
  if (notes.length) out.push(`<ol class="fns">${notes.join('')}</ol>`);
  return out.join('\n');
}

// An artifact's file name from its title, in any language ("売上レポート", "Отчёт"): letters, digits and dashes. A title
// with none of those ("🎉") gets a name of its own from its characters, so two of them are never taken for versions of
// one artifact. Not a name Windows keeps for itself (con, nul…).
export function artifactSlug(title) {
  const t = String(title || '').normalize('NFC').toLowerCase();
  const slug = [...t.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '')].slice(0, 50).join('').replace(/-$/, '');
  if (!slug) return `artifact-${crypto.createHash('sha1').update(t).digest('hex').slice(0, 8)}`;
  return /^(?:con|prn|aux|nul|com\d|lpt\d)$/.test(slug) ? `${slug}-artifact` : slug;
}
export const isArtifactSlug = (s) => /^[\p{L}\p{M}\p{N}-]{1,60}$/u.test(String(s || ''));
// window.comedy for HTML artifacts.
export const ARTIFACT_RUNTIME = `<script>(function(){var n=0,w={};function ask(t,p){if(parent===window)return Promise.reject(new Error('window.comedy works in the Artifacts pane of Comedy Harness'));return new Promise(function(res,rej){var i=++n;w[i]=[res,rej];parent.postMessage({comedyArtifact:1,id:i,type:t,params:p||{}},'*');});}
addEventListener('message',function(e){var m=e.data||{};if(!m.comedyArtifactReply||!w[m.id])return;var f=w[m.id];delete w[m.id];if(m.error)f[1](new Error(m.error));else f[0](m.value);});
window.comedy={store:{get:function(k){return ask('store.get',{key:String(k)});},set:function(k,v){return ask('store.set',{key:String(k),value:v});},all:function(){return ask('store.all');}},ask:function(q){return ask('ask',{prompt:String(q)});},comment:function(t){return ask('comment',{text:String(t)});}};})();</script>`;
// Inline widgets (create_artifact placement "inline", roadmap Step 29): shown inside the chat, at most INLINE_MAX px
// tall. The page gets the app's colours as CSS variables (--ch-*), before its own CSS so the page can still change
// them, and tells the app its height (postMessage { comedyInlineHeight }), so the frame fits it and nothing scrolls
// twice. The app serves it with a policy that reaches no network (server.js, /api/artifact-view with inline).
export const INLINE_MAX = 450;
export const INLINE_THEME = '<style>:root{color-scheme:dark;--ch-bg:#1f1f1f;--ch-panel:#2a2a2a;--ch-text:#e2e2e2;--ch-muted:#a3a3a3;--ch-faint:#6f6f6f;--ch-line:rgba(255,255,255,.08);--ch-line-2:rgba(255,255,255,.15);--ch-accent:#ed2553;--ch-accent-2:#f4678a;--ch-accent-soft:rgba(237,37,83,.16);--ch-ok:#3ccf82;--ch-bad:#ff5a6a;--ch-font:system-ui,"Segoe UI",sans-serif;--ch-mono:Consolas,Menlo,monospace;accent-color:#ed2553}html,body{margin:0;background:transparent;color:var(--ch-text);font:14px/1.5 var(--ch-font)}body{padding:12px}a{color:var(--ch-accent-2)}::selection{background:var(--ch-accent-soft)}</style>';
const INLINE_HEIGHT = '<script>(function(){var last=-1;function size(){var d=document.documentElement,b=document.body;if(!b)return;var cs=getComputedStyle(b),h=b.getBoundingClientRect().height+parseFloat(cs.marginTop||0)+parseFloat(cs.marginBottom||0);if(d.scrollHeight>d.clientHeight+1)h=Math.max(h,d.scrollHeight);h=Math.ceil(h);if(h!==last){last=h;parent.postMessage({comedyInlineHeight:1,h:h},"*");}}addEventListener("load",size);addEventListener("DOMContentLoaded",function(){size();if(window.ResizeObserver){var r=new ResizeObserver(size);r.observe(document.body);r.observe(document.documentElement);}});setTimeout(size,60);setTimeout(size,600);})();</script>';
export function inlineWidget(html) {
  // Without a doctype the page is in quirks mode, where the body fills the whole frame and the height can't shrink.
  const s = /^\s*<!doctype/i.test(String(html)) ? String(html) : `<!doctype html>${String(html)}`;
  const inject = `${INLINE_THEME}${INLINE_HEIGHT}`;
  if (/<head[^>]*>/i.test(s)) return s.replace(/<head[^>]*>/i, (m) => `${m}${inject}`);
  if (/<html[^>]*>/i.test(s)) return s.replace(/<html[^>]*>/i, (m) => `${m}<head>${inject}</head>`);
  return s.replace(/^\s*<!doctype[^>]*>/i, (m) => `${m}${inject}`);
}

export function withRuntime(html) {
  const s = String(html);
  if (/<head[^>]*>/i.test(s)) return s.replace(/<head[^>]*>/i, (m) => `${m}${ARTIFACT_RUNTIME}`);
  return `${ARTIFACT_RUNTIME}${s}`;
}

// A chart whose data has no colours gets these (Chart.js would draw it black on the dark page). print: on white, for a PDF.
const CHART_COLORS = "var P=['#ed2553','#8d99a8','#3ccf82','#f7a1b5','#56616f','#a5e8c6','#9c1638','#c9d1da'];((cfg.data||{}).datasets||[]).forEach(function(d,i){if(d.backgroundColor||d.borderColor)return;var t=d.type||cfg.type,many=t==='pie'||t==='doughnut'||t==='polarArea';d.backgroundColor=many?(d.data||[]).map(function(_,k){return P[k%P.length];}):t==='radar'?P[i%P.length]+'40':P[i%P.length];if(!many)d.borderColor=P[i%P.length];});";
export function chartPage(root, content, title, { print = false } = {}) {
  let cfg;
  try { cfg = typeof content === 'string' ? JSON.parse(content) : content; } catch (e) { return errorPage(`The chart is not valid JSON: ${e.message}`); }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return errorPage('The chart must be a JSON object.');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${print ? '@page{size:landscape;margin:12mm}body{margin:0;font-family:system-ui,"Segoe UI",sans-serif}#w{position:relative;width:1000px;height:640px}' : `${PAGE_CSS}#w{position:relative;height:calc(100vh - 28px)}`}</style></head><body><div id="w"><canvas id="c"${print ? ' width="1000" height="640"' : ''}></canvas></div>
<script>${noClose(vendor(root, 'chart.umd.min.js'))}</script>
<script>var cfg=${noClose(JSON.stringify(cfg))};Chart.defaults.color='${print ? '#333' : '#c8c8c8'}';Chart.defaults.borderColor='${print ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.1)'}';${CHART_COLORS}cfg.options=Object.assign({responsive:${!print},maintainAspectRatio:false},cfg.options||{}${print ? ',{animation:false,devicePixelRatio:2}' : ''});new Chart(document.getElementById('c'),cfg);</script></body></html>`;
}

// rows: CSV text, or JSON (an array of objects, or { columns, rows }).
export function tablePage(root, content, title, { print = false } = {}) {
  let columns = []; let rows = [];
  const text = String(content || '').trim();
  try {
    const j = JSON.parse(text);
    if (Array.isArray(j) && j.some((r) => r && typeof r === 'object' && !Array.isArray(r))) { columns = [...new Set(j.flatMap((r) => (r && typeof r === 'object' && !Array.isArray(r) ? Object.keys(r) : [])))]; rows = j.map((r) => columns.map((c) => (r && typeof r === 'object' ? (r[c] ?? '') : ''))); }
    else if (Array.isArray(j?.rows)) { columns = (j.columns || []).map(String); rows = j.rows; }
    else if (Array.isArray(j) && Array.isArray(j[0])) { columns = j[0].map(String); rows = j.slice(1); }
  } catch {
    const splitDelim = (line, delim) => { const out = []; let cur = ''; let q = false; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === delim) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const header = lines[0] || '';
    const delim = [',', '\t', ';'].reduce((best, d) => (splitDelim(header, d).length > splitDelim(header, best).length ? d : best), ',');
    columns = splitDelim(header, delim); rows = lines.slice(1).map((l) => splitDelim(l, delim));
  }
  if (!columns.length) return errorPage('The table has no columns: give CSV with a header line, or JSON rows.');
  if (print) return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:9.5pt/1.4 system-ui,"Segoe UI",sans-serif;color:#1a1a1a;margin:0}table{border-collapse:collapse;width:100%}th,td{border:1px solid #c9c9c9;padding:3px 7px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#f0f0f0}thead{display:table-header-group}tr{break-inside:avoid}</style></head><body><h2>${esc(title)}</h2><table><thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 20000).map((r) => `<tr>${columns.map((_, i) => `<td>${esc(r?.[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PAGE_CSS}${vendor(root, 'gridjs-mermaid.min.css')}
.gridjs-container{color:#e6e6e6}.gridjs-wrapper,.gridjs-footer{background:#222;border-color:#333;box-shadow:none}th.gridjs-th{background:#2a2a2a;color:#e6e6e6;border-color:#333}td.gridjs-td{background:#1f1f1f;border-color:#333}.gridjs-search-input,.gridjs-pagination .gridjs-pages button{background:#262626;color:#e6e6e6;border-color:#3a3a3a}.gridjs-pagination{color:#aaa}</style></head><body><div id="g"></div>
<script>${noClose(vendor(root, 'gridjs.umd.js'))}</script>
<script>new gridjs.Grid({columns:${noClose(JSON.stringify(columns))},data:${noClose(JSON.stringify(rows.slice(0, 20000)))},search:true,sort:true,pagination:{limit:25},resizable:true}).render(document.getElementById('g'));</script></body></html>`;
}

// Slides: Markdown, one slide per part between lines with only --- (outside fenced code blocks). Arrows, space or a click go on; F is full screen.
export function slidesPage(content, title) {
  const slides = [];
  let cur = []; let fence = '';
  for (const line of String(content || '').replace(/\r/g, '').split('\n')) {
    const fm = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fm) {
      if (!fence) fence = fm[1][0].repeat(fm[1].length);
      else if (line.trimStart().startsWith(fence)) fence = '';
    }
    if (!fence && /^-{3,}\s*$/.test(line)) {
      const s = cur.join('\n').trim(); if (s) slides.push(s); cur = [];
    } else {
      cur.push(line);
    }
  }
  const last = cur.join('\n').trim(); if (last) slides.push(last);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
html,body{margin:0;height:100%;background:#111;color:#eee;font-family:system-ui,"Segoe UI",sans-serif;overflow:hidden}
.deck{position:absolute;inset:0;display:grid;place-items:center}
section{display:none;box-sizing:border-box;width:min(100vw,177.78vh);height:min(56.25vw,100vh);padding:5% 7%;background:linear-gradient(160deg,#1e1e24,#17171b);border-radius:0;overflow:hidden;font-size:min(2.6vw,4.6vh)}
section.on{display:flex;flex-direction:column;justify-content:center}
h1{font-size:2.2em;margin:.2em 0;color:#fff}h2{font-size:1.6em;margin:.2em 0;color:#ff8a9a}h3{font-size:1.2em}
li{margin:.25em 0}pre{background:#0d0d10;padding:.6em;border-radius:.3em;font-size:.6em;overflow:auto}code{font-size:.9em}blockquote{border-left:.2em solid #e84a5f;margin:.4em 0;padding-left:.6em;color:#ccc}img{max-width:100%;max-height:60%;object-fit:contain}
table{border-collapse:collapse;margin:.4em 0;font-size:.8em}th,td{border-bottom:1px solid #3a3a42;padding:.3em .7em;text-align:left}th{color:#fff;border-bottom-color:#e84a5f}
mark{background:#ffe066;color:#111;padding:0 .1em}sup.fn{color:#ff8a9a}ol.fns{margin-top:auto;font-size:.55em;color:#aaa;border-top:1px solid #3a3a42;padding-top:.4em}
.bar{position:fixed;bottom:8px;right:12px;font-size:12px;color:#888;font-family:monospace}
@page{size:1280px 720px;margin:0}@media print{html,body{height:auto;overflow:visible;-webkit-print-color-adjust:exact;print-color-adjust:exact}.deck{position:static;display:block}section{display:flex;flex-direction:column;justify-content:center;width:1280px;height:720px;font-size:33px;break-after:page;break-inside:avoid}section:last-child{break-after:auto}.bar{display:none}}
</style></head><body><div class="deck">${slides.map((s, i) => `<section data-i="${i}">${miniMarkdown(s)}</section>`).join('')}</div><div class="bar" id="bar"></div>
<script>var s=[].slice.call(document.querySelectorAll('section')),i=0;function show(n){if(!s.length){document.getElementById('bar').textContent='0 / 0';return;}i=Math.max(0,Math.min(s.length-1,n));s.forEach(function(x,k){x.classList.toggle('on',k===i);});document.getElementById('bar').textContent=(i+1)+' / '+s.length;}
addEventListener('keydown',function(e){if(['ArrowRight','ArrowDown','PageDown',' ','Enter'].indexOf(e.key)>=0){e.preventDefault();show(i+1);}else if(['ArrowLeft','ArrowUp','PageUp','Backspace'].indexOf(e.key)>=0){e.preventDefault();show(i-1);}else if(e.key==='Home')show(0);else if(e.key==='End')show(s.length-1);else if(e.key==='f'||e.key==='F'){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(function(){});}});
addEventListener('click',function(e){show(e.clientX<innerWidth/3?i-1:i+1);});show(0);</script></body></html>`;
}

// A printable page for Markdown (DocumentFunnel's PDF): the app hands over the HTML it already rendered.
export function documentPage(html, title) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
body{font:11pt/1.55 Georgia,"Times New Roman",serif;color:#111;background:#fff;max-width:720px;margin:0 auto;padding:28px}
h1,h2,h3{font-family:system-ui,"Segoe UI",sans-serif;line-height:1.25}pre,code{font-family:Consolas,monospace;font-size:9.5pt}pre{background:#f4f4f4;padding:8px;border-radius:4px;white-space:pre-wrap}
table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:4px 7px}img{max-width:100%}blockquote{border-left:3px solid #ccc;margin:0;padding-left:10px;color:#444}
@page{margin:18mm}</style></head><body>${html}</body></html>`;
}
const errorPage = (msg) => `<!doctype html><html><head><meta charset="utf-8"><style>${PAGE_CSS}</style></head><body><p style="color:#ff8a9a">${esc(msg)}</p></body></html>`;
