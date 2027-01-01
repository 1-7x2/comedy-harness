// Message renderer: full Markdown (GitHub style) with math, code colours, callouts and diagrams, for every reply, the
// thought process, plans, artifacts and helper answers. Ported from the reading view of the user's Comedy Notes app
// (the same libraries, bundled in public/vendor/ by scripts/vendor/build.mjs; nothing is downloaded):
//   - math with KaTeX: $…$, $$…$$, \(…\), \[…\] and ```math blocks ("$1425 \times 5 = 7125$" shows as real math).
//     A dollar amount is not math: "$5 and $10" stays text (the closing $ can't follow a space or come before a digit).
//     Chemistry with \ce{…} (mhchem); copying a formula copies its LaTeX (copy-tex).
//   - code blocks coloured by highlight.js (62 languages), with the Copy button
//   - Obsidian callouts (> [!warning] Title, foldable with + / -), ==highlight==, task lists, tables (GitHub style)
//   - ```mermaid diagrams, drawn once the block is complete (mermaid loads only when a reply has one)
//   - ```ui blocks: interactive parts (tabs, cards, sliders, choices…), drawn by public/genuiview.js
//   - ![caption](web:name): a picture find_images found, with its source (public/genuiview.js)
//   - what chats and notes add to Markdown: footnotes ([^1]), H~2~O, x^2^, ++underlined++, a small line ("-# …"),
//     ||spoilers||, definition lists ("Term" and ": meaning"), abbreviations (*[HTML]: …), :emoji: names
//     (public/emoji.js), ":::tip" boxes and links to a heading of the same message (#heading)
//   - the HTML models use for formatting (<br>, <small>, <sub>, <kbd>, <details>…), and colours, sizes, centred text,
//     links, pictures and tables in HTML, with only the attributes listed below. Any other HTML is shown as text, so
//     "use the <div> tag" still reads right and nothing can run.
// lib/exporthtml.js draws an exported chat with this same file (window.MD_OPTIONS: its own code blocks, links, pictures).
// Links open only for http(s) and mailto. If the bundle is missing, the small built-in renderer below is used.
(function () {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const R = window.ComedyRich;

  // ------------------------------------------------------------------ small fallback (no bundle)
  function basicInline(s) {
    const codes = [];
    s = s.replace(/`([^`\n]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
    s = esc(s);
    s = s.replace(/\[([^\]]+)\]\(((?:https?:|mailto:)[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[+i])}</code>`);
  }
  function basicRender(src) {
    const parts = `\n${String(src || '').replace(/\r\n/g, '\n')}`.split(/\n```[^\n]*\n?/);
    parts[0] = parts[0].replace(/^\n/, '');
    return parts.map((p, i) => (i % 2 ? `<pre><code>${esc(p)}</code></pre>` : p.split(/\n{2,}/).filter((x) => x.trim()).map((x) => `<p>${x.split('\n').map(basicInline).join('<br>')}</p>`).join(''))).join('');
  }
  if (!R) {
    window.renderMarkdown = basicRender;
    window.renderInline = (s) => basicInline(String(s ?? '').replace(/\r?\n+/g, ' '));
    window.escapeHtml = esc;
    return;
  }
  const { Marked, katex, hljs } = R;
  // For an exported chat: { still: true (a page where nothing can be clicked), code, diagram, image: drawn its own way,
  // links: true (a PDF: a link to the web stays one) }
  const OPT = window.MD_OPTIONS || {};

  // ------------------------------------------------------------------ caches (a streaming reply is drawn many times a second)
  const lru = (max) => { const m = new Map(); return { get: (k) => { if (!m.has(k)) return undefined; const v = m.get(k); m.delete(k); m.set(k, v); return v; }, set: (k, v) => { m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); return v; } }; };
  const mathCache = lru(600);
  const codeCache = lru(120);

  function tex(expr, display) {
    const src = String(expr || '').trim();
    if (!src) return '';
    const key = `${display ? 'D' : 'I'}${src}`;
    const hit = mathCache.get(key);
    if (hit !== undefined) return hit;
    let html;
    try {
      html = src.length > 6000 ? `<code>${esc(src)}</code>` : katex.renderToString(src, { displayMode: display, throwOnError: false, strict: false, trust: false, output: 'htmlAndMathml', errorColor: '#ff5a6a', maxExpand: 500 });
    } catch { html = `<code class="math-error">${esc(src)}</code>`; }
    // A short, flat formula on its own line ($$7125$$, $$x = 4$$) sits at the left like text: centred, a lone number
    // ended up far from the sentence that introduced it. Real formulas (fractions, sums, roots…) stay centred.
    const short = display && src.length <= 40 && !/\\(?:frac|dfrac|tfrac|sum|int|iint|oint|prod|lim|sqrt|begin|over|binom|matrix|cases|underbrace|overbrace|stackrel)\b|\^|_|\\\\/.test(src);
    return mathCache.set(key, display ? `<div class="math-display${short ? ' short' : ''}">${html}</div>` : `<span class="math-inline">${html}</span>`);
  }

  function colour(text, lang) {
    const key = `${lang}\u0000${text}`;
    const hit = codeCache.get(key);
    if (hit !== undefined) return hit;
    let html;
    try { html = lang && hljs.getLanguage(lang) ? hljs.highlight(text, { language: lang, ignoreIllegals: true }).value : esc(text); } catch { html = esc(text); }
    return codeCache.set(key, html);
  }
  const LANG_ALIAS = { js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', sh: 'bash', zsh: 'bash', console: 'bash', ps: 'powershell', ps1: 'powershell', pwsh: 'powershell', bat: 'dos', cmd: 'dos', batch: 'dos', html: 'xml', htm: 'xml', svg: 'xml', vue: 'xml', yml: 'yaml', toml: 'ini', cs: 'csharp', 'c#': 'csharp', 'c++': 'cpp', hpp: 'cpp', h: 'c', rs: 'rust', rb: 'ruby', kt: 'kotlin', md: 'markdown', tex: 'latex', text: 'plaintext', txt: 'plaintext', jsonc: 'json', json5: 'json', docker: 'dockerfile', golang: 'go', vb: 'vbnet', objc: 'objectivec', hs: 'haskell', ex: 'elixir', exs: 'elixir', ino: 'arduino' };

  // ------------------------------------------------------------------ diagrams (mermaid, loaded on first use)
  const diagrams = lru(60); // source -> { svg } | { error }
  const waiting = new Set();
  let mermaidReady = null;
  let drawTimer = 0;
  let diagramN = 0;
  const loadMermaid = () => mermaidReady || (mermaidReady = new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = '/vendor/mermaid.min.js';
    s.onload = () => {
      try {
        window.mermaid.initialize({
          startOnLoad: false, securityLevel: 'strict', theme: 'dark', fontFamily: 'inherit',
          themeVariables: { darkMode: true, background: '#1f1f1f', primaryColor: '#2f2f2f', primaryBorderColor: '#ed2553', primaryTextColor: '#e2e2e2', lineColor: '#a3a3a3', secondaryColor: '#343434', tertiaryColor: '#262626', noteBkgColor: '#343434', noteTextColor: '#e2e2e2' },
        });
        ok(window.mermaid);
      } catch (e) { fail(e); }
    };
    s.onerror = () => fail(new Error('mermaid did not load'));
    document.head.appendChild(s);
  }));
  const diagramKey = (src) => { let h = 0; for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) | 0; return `d${(h >>> 0).toString(36)}${src.length}`; };
  function diagramHtml(src) {
    const done = diagrams.get(src);
    const key = diagramKey(src);
    if (done?.svg) return `<div class="diagram" data-diagram="${key}">${done.svg}</div>`;
    if (done?.error) return `<div class="diagram-err"><span class="i18n-ui">Couldn’t draw this diagram</span></div>${codeBlock(src, 'mermaid')}`;
    waiting.add(src);
    clearTimeout(drawTimer);
    drawTimer = setTimeout(drawDiagrams, 60);
    return `<div class="diagram pending" data-diagram="${key}"><span class="i18n-ui">Rendering diagram…</span></div>`;
  }
  // Models write flowchart labels mermaid can't read: brackets or slashes inside a box ("F[Vote (Chamber 1)]",
  // "K{Conference (if needed)}" made gemma4:e4b's flowchart fail). When a diagram doesn't draw, every plain node label
  // is put in quotes ("F["Vote (Chamber 1)"]") and it is tried once more.
  const OPEN = { '[': ']', '{': '}', '(': ')' };
  const AFTER_NODE = /^\s*(?:$|;|&|:::|-->|---|-\.|==>|==|--|<-->|<--|~~~|\|)/;
  function fixMermaid(src) {
    const lines = String(src).split('\n');
    if (!/^\s*(?:graph|flowchart)\b/i.test(lines[0] || '')) return src;
    return lines.map((line, n) => {
      if (!n || /^\s*(?:%%|classDef|class |style |linkStyle|click |subgraph|end\b)/.test(line)) return line;
      // Text on an arrow (-->|yes (sure)| or -- Approved (maybe) -->) is left as it is.
      const kept = [];
      line = line.replace(/\|[^|\n]*\||(?<=\s)(?:--|==)\s(?:(?!-->|---|==>).)+?\s(?=--[->]|==>)/g, (x) => `\u0000${kept.push(x) - 1}\u0000`);
      const back = (s) => s.replace(/\u0000(\d+)\u0000/g, (_, k) => kept[+k]);
      let out = ''; let i = 0;
      const re = /([A-Za-z0-9_][\w-]*)([[{(])/g;
      let m;
      while ((m = re.exec(line))) {
        const open = m[2]; const close = OPEN[open]; const start = m.index + m[0].length;
        if (/["[{(/\\>]/.test(line[start] || '')) continue; // already quoted, or a shape like ([..]) [[..]] {{..}} [/../]
        let end = -1;
        for (let j = start; j < line.length; j++) if (line[j] === close && AFTER_NODE.test(line.slice(j + 1))) { end = j; break; }
        if (end < 0) continue;
        const label = line.slice(start, end).replace(/"/g, '#quot;');
        out += `${line.slice(i, start)}"${label}"${close}`;
        i = end + 1; re.lastIndex = end + 1;
      }
      return back(out + line.slice(i));
    }).join('\n');
  }
  window.fixMermaid = fixMermaid; // (for the checks)
  async function drawDiagrams() {
    const list = [...waiting]; waiting.clear();
    let mm;
    try { mm = await loadMermaid(); } catch (e) { for (const src of list) diagrams.set(src, { error: e.message }); mermaidReady = null; }
    for (const src of list) {
      if (mm && !diagrams.get(src)) {
        let error = '';
        for (const code of [...new Set([src, fixMermaid(src)])]) {
          try { const { svg } = await mm.render(`ch-diagram-${++diagramN}`, code); diagrams.set(src, { svg }); error = ''; break; }
          catch (e) { error = e?.message || String(e); document.getElementById(`dch-diagram-${diagramN}`)?.remove(); }
        }
        if (error) diagrams.set(src, { error });
      }
      // Swap the placeholders already on screen (the message is not redrawn for this).
      const html = diagramHtml(src);
      for (const el of document.querySelectorAll(`.diagram.pending[data-diagram="${diagramKey(src)}"]`)) el.outerHTML = html;
    }
  }

  // ------------------------------------------------------------------ diagrams for the offline export
  // lib/exporthtml.js makes one .html with no downloads. The page hands it the diagrams it has already drawn (and
  // draws the rest first, best effort) so the file carries pictures instead of a 5 MB renderer. A source that cannot
  // be drawn is left out and gets the file's own mermaid fallback.
  function withTimeout(promise, ms) {
    return new Promise((ok, fail) => {
      const t = setTimeout(() => fail(new Error('timed out')), Math.max(1, ms));
      promise.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); fail(e); });
    });
  }
  function diagramSvgs(sources) {
    const out = {};
    for (const raw of sources || []) {
      const src = String(raw ?? '').trim();
      const done = diagrams.get(src);
      if (done?.svg) out[src] = done.svg;
    }
    return out;
  }
  async function drawDiagramSources(sources, timeoutMs = 8000) {
    const list = [...new Set((sources || []).map((s) => String(s ?? '').trim()).filter(Boolean))];
    const out = {};
    const todo = [];
    for (const src of list) {
      const done = diagrams.get(src);
      if (done?.svg) out[src] = done.svg;
      else if (!done) todo.push(src);
    }
    if (!todo.length) return out;
    const start = Date.now();
    const left = () => timeoutMs - (Date.now() - start);
    let mm;
    try { mm = await withTimeout(loadMermaid(), Math.max(500, left())); } catch { mermaidReady = null; return out; }
    for (const src of todo) {
      if (left() < 250) break;
      let error = '';
      for (const code of [...new Set([src, fixMermaid(src)])]) {
        try {
          const id = `ch-export-${++diagramN}`;
          const { svg } = await withTimeout(mm.render(id, code), Math.max(250, left()));
          diagrams.set(src, { svg }); out[src] = svg; error = ''; break;
        } catch (e) {
          error = e?.message || String(e);
          document.getElementById(`dch-export-${diagramN}`)?.remove();
        }
      }
      if (error) diagrams.set(src, { error });
    }
    return out;
  }
  window.diagramSvgs = diagramSvgs; // (for the offline export)
  window.drawDiagramSources = drawDiagramSources; // (for the offline export)

  // ------------------------------------------------------------------ pieces
  // Text that only needs its spacing kept (ASCII art, a tree, an arrow diagram, output) is a plain rounded box with the
  // Copy button showing on hover, like Gemini and Claude draw it; code in a language gets the header with its name.
  const PLAIN = new Set(['', 'text', 'plaintext', 'plain', 'txt', 'ascii', 'art', 'diagram', 'tree', 'output', 'nohighlight']);
  function codeBlock(text, lang) {
    if (PLAIN.has(lang)) return `<div class="code-wrap plain"><button class="icon-btn copy-code i18n-ui" title="Copy">Copy</button><pre><code>${esc(text)}</code></pre></div>`;
    return `<div class="code-wrap"><div class="code-head"><span>${esc(lang || 'code')}</span><button class="icon-btn copy-code i18n-ui" title="Copy">Copy</button></div><pre><code class="hljs${lang ? ` language-${esc(lang)}` : ''}">${colour(text, LANG_ALIAS[lang] || lang)}</code></pre></div>`;
  }
  // HTML a model writes. These become real tags; the rest stays text. Attributes are dropped, but for the few below.
  const TAGS = new Set('br hr wbr sub sup kbd mark u ins del s strike small big b i strong em details summary abbr p center q cite dfn var samp tt ruby rt rp'.split(' '));
  const STYLED = new Set(['span', 'font', 'div', 'a', 'img']); // only when an attribute gives them something to do
  // Only in a block of HTML, and only when every one of them is closed: "use the <table> tag" stays a sentence.
  const BLOCKS = ['table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'code'];
  const VOID = new Set(['br', 'hr', 'wbr', 'img']);
  // What one message keeps while it is drawn: its open tags, the block tags it closes, footnotes and abbreviations.
  let msg; const fresh = (src = '') => { msg = { src, has: new Map(), open: [], whole: new Set(src.includes('</') ? BLOCKS.filter((x) => { const n = (re) => (src.match(new RegExp(re, 'gi')) || []).length; const o = n(`<${x}(?=[\\s>])`); return o > 0 && o === n(`</${x}\\s*>`); }) : []), notes: new Map(), drawn: new Map(), order: [], abbr: new Map() }; };
  fresh();
  const COLOUR = /^(?!transparent$|inherit$|initial$|unset$|revert)(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|[a-z]{3,20}|(?:rgb|hsl)a?\([\d\s.,%/-]{3,40}\))$/i;
  const SIZE = { 'xx-small': 0.7, 'x-small': 0.75, small: 0.85, smaller: 0.85, medium: 1, large: 1.2, larger: 1.2, 'x-large': 1.5, 'xx-large': 2, 1: 0.7, 2: 0.85, 3: 1, 4: 1.15, 5: 1.35, 6: 1.6, 7: 2 };
  // The colours, sizes and places a model may give text. A colour too dark for this dark page is drawn lighter, and
  // text on a background of its own is black or white, whichever can be read.
  function styleOf(tag, at) {
    const css = {}; for (const d of String(at.style || '').split(';')) { const i = d.indexOf(':'); if (i > 0) css[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).replace(/!important/i, '').trim(); }
    const out = []; const colour = (v) => (COLOUR.test(v || '') ? v : '');
    const ink = colour(css.color) || (tag === 'font' && colour(at.color)); const paper = colour(css['background-color']) || colour(css.background) || colour(at.bgcolor);
    if (paper) out.push(`background:${paper}`, `color:${ink || `oklch(from ${paper} clamp(0, (.62 - l) * 1000, 1) 0 0 / 1)`}`);
    else if (ink) out.push(`color:oklch(from ${ink} max(l, .68) c h / 1)`);
    const sizeKey = (css['font-size'] || '').toLowerCase();
    const px = /^(\d*\.?\d+)(px|pt|r?em|%)$/i.exec(css['font-size'] || ''); const em = px ? px[1] / { px: 15, pt: 11, em: 1, rem: 1, '%': 100 }[px[2].toLowerCase()] : (Object.hasOwn(SIZE, sizeKey) ? SIZE[sizeKey] : (tag === 'font' && Object.hasOwn(SIZE, at.size) ? SIZE[at.size] : 0));
    if (em) out.push(`font-size:${Math.min(2, Math.max(0.7, em)).toFixed(2)}em`);
    for (const [k, ok] of [['font-weight', /^(?:bold|bolder|normal|lighter|[1-9]00)$/], ['font-style', /^(?:italic|oblique|normal)$/], ['text-decoration', /^(?:underline|line-through|overline|none)$/], ['font-variant', /^small-caps$/], ['text-transform', /^(?:uppercase|lowercase|capitalize)$/]]) if (ok.test((css[k] || '').toLowerCase())) out.push(`${k}:${css[k].toLowerCase()}`);
    const side = (css['text-align'] || at.align || '').toLowerCase(); if (/^(?:left|center|right|justify)$/.test(side) && !['span', 'font', 'img', 'a'].includes(tag)) out.push(`text-align:${side}`);
    return out.join(';');
  }
  function tagHtml(close, name, attrs, block) {
    const tag = name.toLowerCase(); const usual = TAGS.has(tag);
    if (!usual && !STYLED.has(tag) && !(msg.whole.has(tag) && (block || tag === 'code'))) return null;
    if (close) {
      const i = msg.open.map((x) => x.tag).lastIndexOf(tag);
      if (i < 0) return tag === 'br' ? '<br>' : usual ? '' : null;
      return msg.open.splice(i, 1)[0].end;
    }
    const at = {}; for (const m of attrs.matchAll(/([a-z][\w:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gi)) at[m[1].toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? '';
    if (tag === 'img') return at.src ? imageHtml(at.src, at.alt || at.title || '') : null;
    const push = (start, end = `</${tag}>`) => { msg.open.push({ tag, end }); return start; };
    if (tag === 'a') {
      if (!Object.keys(at).length) return null;
      const [start, end] = linkTags(at.href, at.title); return push(start, end);
    }
    const style = styleOf(tag, at); if (!usual && STYLED.has(tag) && !style) return null;
    const num = (k, max) => (/^\d{1,3}$/.test(at[k] || '') && +at[k] <= max ? ` ${k}="${at[k]}"` : '');
    const more = `${style ? ` style="${style}"` : ''}${at.title && !['p', 'div'].includes(tag) ? ` title="${esc(at.title)}"` : ''}`
      + (tag === 'details' && 'open' in at ? ' open' : tag === 'td' || tag === 'th' ? num('colspan', 50) + num('rowspan', 200) : tag === 'ol' ? num('start', 999) : tag === 'li' ? num('value', 999) : '');
    if (VOID.has(tag)) return `<${tag}>`;
    if (tag === 'p' && style) return push(`<div${more}>`, '</div>'); // (a paragraph cannot hold the paragraphs inside it)
    if (tag === 'table') return push(`<div class="table-wrap"><table${more}>`, '</table></div>');
    return push(`<${tag}${more}>`);
  }
  // (text around the tags is escaped, and &nbsp; and the like stay what they are)
  const escText = (s) => s.replace(/&(?!(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z]\w{1,30});)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const TAG = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][a-z0-9]*)((?:\s(?:"[^"]*"|'[^']*'|[^<>"'])*)?)\/?>/gi;
  function safeHtml(raw, block) {
    let out = ''; let at = 0;
    // Words in a block of HTML have their own Markdown (<p align="center">**Title**</p>), but not in <pre> and <code>.
    const words = (s) => { const x = block && !msg.open.some((o) => o.tag === 'pre' || o.tag === 'code') && /^(\s*)(\S[\s\S]*?)(\s*)$/.exec(s); return x ? x[1] + marked.parseInline(x[2]) + x[3] : escText(s); };
    for (const m of raw.matchAll(TAG)) {
      out += words(raw.slice(at, m.index)); at = m.index + m[0].length;
      if (m[2]) out += tagHtml(!!m[1], m[2], m[3], block) ?? esc(m[0]); // (a <!-- comment --> is not shown)
    }
    return out + words(raw.slice(at));
  }
  // What the message left open is closed at its end, so it never reaches the page around it.
  const closeTags = () => msg.open.splice(0).reverse().map((x) => (x.tag === 'p' && x.end === '</p>' ? '' : x.end)).join('');
  const safeHref = (href) => { const h = String(href || '').trim(); return /^(https?:|mailto:)/i.test(h) ? h : ''; };
  // A link's tags: to the web, or to a heading of the same message ("#getting-started"). Anything else is only its words.
  function linkTags(href, title) {
    const h = safeHref(href); if (h && OPT.still && OPT.links) return [`<a href="${esc(h)}">`, '</a>']; if (h && OPT.still) return ['<span class="md-link">', ` <span class="md-url">${esc(h)}</span></span>`];
    if (h) return [`<a href="${esc(h)}"${title ? ` title="${esc(title)}"` : ''} target="_blank" rel="noopener">`, '</a>'];
    const jump = /^#([^\s]+)$/.exec(String(href || '').trim()); return jump && !OPT.still ? [`<button type="button" class="md-jump" data-jump="${esc(jump[1])}">`, '</button>'] : ['', ''];
  }

  const ICON = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const CALLOUT = {
    note: ['Note', 'note', '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>'],
    abstract: ['Summary', 'note', '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>'],
    info: ['Info', 'note', '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'],
    todo: ['To-Do', 'note', '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>'],
    tip: ['Tip', 'accent', '<path d="M9 18h6M10 22h4M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/>'],
    important: ['Important', 'accent', '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>'],
    success: ['Success', 'ok', '<path d="M20 6 9 17l-5-5"/>'],
    question: ['Question', 'note', '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>'],
    warning: ['Warning', 'warn', '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>'],
    failure: ['Failure', 'bad', '<path d="M18 6 6 18M6 6l12 12"/>'],
    danger: ['Danger', 'bad', '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>'],
    bug: ['Bug', 'bad', '<path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4"/>'],
    example: ['Example', 'violet', '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'],
    quote: ['Quote', 'note', '<path d="M3 21c3 0 7-1 7-8V5c0-1.25-.76-2-2-2H4c-1.25 0-2 .75-2 1.97V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .01-1 1.03V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.76-2-2-2h-4c-1.25 0-2 .75-2 1.97V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/>'],
  };
  const TITLE_MAX = 60; // longer than this is no title any more, it is the text
  const CALLOUT_ALIAS = { summary: 'abstract', tldr: 'abstract', hint: 'tip', check: 'success', done: 'success', help: 'question', faq: 'question', caution: 'warning', attention: 'warning', fail: 'failure', missing: 'failure', error: 'danger', cite: 'quote' };

  // ------------------------------------------------------------------ the Markdown reader
  // The closing $ of inline math: not after a space, not before a digit ("$5 and $10" is money, not math).
  const INLINE_DOLLAR = /^\$(?!\$|\s)((?:[^$\n\\]|\\.)+?)(?<!\s)\$(?!\d)/;
  const mathBlock = {
    name: 'mathBlock', level: 'block',
    start: (src) => src.match(/(?:^|\n)[ \t]*(?:\$\$|\\\[)/)?.index,
    tokenizer(src) {
      const m = src.match(/^[ \t]*\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/) || src.match(/^[ \t]*\\\[([\s\S]+?)\\\][ \t]*(?:\n|$)/);
      if (m) return { type: 'mathBlock', raw: m[0], text: m[1] };
      return undefined;
    },
    renderer: (t) => tex(t.text, true),
  };
  const mathInline = {
    name: 'mathInline', level: 'inline',
    start(src) {
      const m = src.match(/\$|\\\(|\\\[/);
      return m ? m.index : undefined;
    },
    tokenizer(src) {
      let m = src.match(/^\$\$((?:[^$\\]|\\[\s\S]|\$(?!\$))+?)\$\$/);
      if (m) return { type: 'mathInline', raw: m[0], text: m[1], display: true };
      m = src.match(/^\\\[([\s\S]+?)\\\]/);
      if (m) return { type: 'mathInline', raw: m[0], text: m[1], display: true };
      m = src.match(/^\\\(([\s\S]+?)\\\)/);
      if (m) return { type: 'mathInline', raw: m[0], text: m[1], display: false };
      m = src.match(INLINE_DOLLAR);
      if (m) return { type: 'mathInline', raw: m[0], text: m[1], display: false };
      return undefined;
    },
    renderer: (t) => tex(t.text, t.display),
  };
  const highlight = {
    name: 'highlight', level: 'inline',
    start: (src) => { const i = src.indexOf('=='); return i < 0 ? undefined : i; },
    tokenizer(src) {
      const m = src.match(/^==(?!\s)((?:[^=\n]|=(?!=))+?)(?<!\s)==/);
      if (m) return { type: 'highlight', raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1]) };
      return undefined;
    },
    renderer(t) { return `<mark>${this.parser.parseInline(t.tokens)}</mark>`; },
  };

  // ------------------------------------------------------------------ what chats and notes add to Markdown
  const inlineText = (m, name, text, lexer) => ({ type: name, raw: m[0], text, tokens: lexer.inlineTokens(text) });
  const before = (tokens) => tokens?.at(-1)?.raw.at(-1) || ''; // the character before this piece of text
  const WORD = /[\p{L}\p{N}]/u;
  // Where a piece could begin: `mark` as it is written, then `re` from there. A message without the mark costs nothing.
  const at = (mark, re) => (src) => {
    if (!msg.has.has(mark)) msg.has.set(mark, msg.src.includes(mark)); if (!msg.has.get(mark)) return undefined;
    for (let i = src.indexOf(mark), n = 0; i >= 0 && n < 400; i = src.indexOf(mark, i + 1), n++) { re.lastIndex = i; if (re.test(src)) return i; }
    return undefined;
  };
  // H~2~O and SO~4~: a short low part right after a letter. "3~5 days" and "10~20~30" are ranges.
  const low = {
    name: 'low', level: 'inline', start: at('~', /~[^\s~]/y),
    tokenizer(src, tokens) { const m = /^~([\d+\-−]{1,6}|[A-Za-z\dΑ-ω]{1,4})~(?!~)/.exec(src); const b = before(tokens); return m && /[A-Za-zΑ-ω\d)\]]/.test(b) && !(/\d/.test(b) && /^\d+$/.test(m[1])) ? { type: 'low', raw: m[0], text: m[1] } : undefined; },
    renderer: (t) => `<sub>${esc(t.text)}</sub>`,
  };
  // x^2^, 1^st^, Ca^2+^. "x^2+y^2" is a sum, not a raised "2+y".
  const high = {
    name: 'high', level: 'inline', start: at('^', /\^[^\s^]/y),
    tokenizer(src, tokens) { const m = /^\^([+\-−]?[\p{L}\p{N}]{1,8}[+\-−]?)\^(?![\p{L}\p{N}^])/u.exec(src); return m && /[\p{L}\p{N})\]>~]/u.test(before(tokens)) ? { type: 'high', raw: m[0], text: m[1] } : undefined; },
    renderer: (t) => `<sup>${esc(t.text)}</sup>`,
  };
  // ++underlined++. "C++ and C++" and "use ++i or i++" are code.
  const under = {
    name: 'under', level: 'inline', start: at('++', /\+\+[^\s+]/y),
    tokenizer(src, tokens) {
      const m = /^\+\+(?=[^\s+])([^\n]{0,400}?[^\s+])\+\+(?![\p{L}\p{N}+])/u.exec(src); if (!m || WORD.test(before(tokens))) return undefined;
      const words = m[1].split(/\s+/); return words.length > 1 && words[0] === words.at(-1) ? undefined : inlineText(m, 'under', m[1], this.lexer);
    },
    renderer(t) { return `<u>${this.parser.parseInline(t.tokens)}</u>`; },
  };
  // ||hidden until you click it|| and >!the same!<. "||v||" (a length in maths) and "a || b" stay text.
  const spoilerHtml = (html) => `<label class="md-spoiler"><input type="checkbox" class="i18n-ui" title="Show the Hidden Text"><span>${html}</span></label>`;
  const hid = at('||', /\|\|[^\s|]/y); const hid2 = at('>!', />!\S/y);
  const spoiler = {
    name: 'spoiler', level: 'inline', start: (src) => { const i = hid(src); const j = hid2(src); return i == null ? j : j == null ? i : Math.min(i, j); },
    tokenizer(src, tokens) {
      const m = /^\|\|(?=[^\s|])((?:[^|\n]|\|(?!\|)){0,600}?[^\s|])\|\|(?!\|)/.exec(src) || /^>!(?=\S)([^\n]{0,600}?\S)!</.exec(src);
      return m && !WORD.test(before(tokens)) && /\p{L}{3}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(m[1]) ? inlineText(m, 'spoiler', m[1], this.lexer) : undefined;
    },
    renderer(t) { return spoilerHtml(this.parser.parseInline(t.tokens)); },
  };
  // :warning: by name (public/emoji.js). A name that is not there, and 10:30:45, stay as they are.
  const named = {
    name: 'named', level: 'inline', start: at(':', /:[a-z0-9_+-]{1,40}:/y),
    tokenizer(src, tokens) { const m = /^:([a-z0-9_+-]{1,40}):/.exec(src); const all = window.EMOJI_NAMES; return m && all && Object.hasOwn(all, m[1]) && !WORD.test(before(tokens)) ? { type: 'named', raw: m[0], text: all[m[1]] } : undefined; },
    renderer: (t) => esc(t.text),
  };
  // "-# a side note": a small line, as on Discord.
  const small = {
    name: 'small', level: 'block', start: at('\n-# ', /\n/y),
    tokenizer(src) {
      const m = /^-# [^\n]+(?:\n-# [^\n]+)*(?:\n|$)/.exec(src); if (!m) return undefined;
      const tokens = []; this.lexer.inline(m[0].replace(/(^|\n)-# +/g, '$1').trim(), tokens); return { type: 'small', raw: m[0], tokens };
    },
    renderer(t) { return `<p class="md-fine"><small>${this.parser.parseInline(t.tokens)}</small></p>\n`; },
  };
  // "[^1]" in the text and "[^1]: where it is from" below it: a small number, and the notes at the end. One that has no
  // note stays as it was written (a pattern like [^a]).
  const noteRef = {
    name: 'noteRef', level: 'inline', start: at('[^', /\[/y),
    tokenizer(src) { const m = /^\[\^([^\]\s^]{1,60})\]/.exec(src); return m ? { type: 'noteRef', raw: m[0], text: m[1] } : undefined; },
    renderer(t) {
      if (!msg.notes.has(t.text)) return esc(t.raw);
      if (!msg.order.includes(t.text)) msg.order.push(t.text);
      const n = msg.order.indexOf(t.text) + 1; return `<sup class="md-ref">${OPT.still ? n : `<button type="button" class="md-fn" data-fn="${esc(t.text)}" title="${esc(msg.notes.get(t.text))}">${n}</button>`}</sup>`;
    },
  };
  const noteText = {
    name: 'noteText', level: 'block', start: at('\n[^', /\n\[\^[^\]\s^]{1,60}\]:/y),
    tokenizer(src) {
      const m = /^\[\^([^\]\s^]{1,60})\]:[ \t]*([^\n]*(?:\n[ \t]{2,}[^\s][^\n]*)*)(?:\n|$)/.exec(src); if (!m) return undefined;
      const text = m[2].replace(/\n[ \t]+/g, '\n').trim(); const tokens = []; this.lexer.inline(text, tokens);
      if (!msg.notes.has(m[1])) msg.notes.set(m[1], text.replace(/[*_`]|\[([^\]]*)\]\([^)]*\)/g, '$1').slice(0, 300));
      return { type: 'noteText', raw: m[0], text: m[1], tokens };
    },
    renderer(t) { if (!msg.drawn.has(t.text)) msg.drawn.set(t.text, this.parser.parseInline(t.tokens)); return ''; },
  };
  const notesHtml = () => {
    const ids = [...msg.order, ...[...msg.drawn.keys()].filter((x) => !msg.order.includes(x))].filter((x) => msg.drawn.has(x)); if (!ids.length) return '';
    const back = (id) => (OPT.still || !msg.order.includes(id) ? '' : ` <button type="button" class="md-back i18n-ui" data-fn="${esc(id)}" title="Back to the Text">↩</button>`);
    return `<section class="md-notes"><ol>${ids.map((id) => `<li data-note="${esc(id)}">${msg.drawn.get(id)}${back(id)}</li>`).join('')}</ol></section>`;
  };
  // "Term" and under it ": what it means" (one or more).
  const meaning = at('\n:', /\n:[ \t]+\S/y);
  const terms = {
    name: 'terms', level: 'block', start: (src) => { const i = meaning(src); const j = i > 0 ? src.lastIndexOf('\n', i - 1) : -1; return j >= 0 && i - j > 1 ? j : undefined; },
    tokenizer(src) {
      const m = /^(?![ \t]*(?:[-*+>|#`~]|\d+[.)][ \t]|:::|\$\$|\[\^))(?:[^\n]+\n(?::[ \t]+[^\n]+(?:\n|$))+(?:\n(?=[^\n]+\n:[ \t]+\S))?)+/.exec(src); if (!m) return undefined;
      const items = m[0].split('\n').filter((l) => l.trim()).map((l) => { const d = /^:[ \t]+(.*)$/.exec(l); const tokens = []; this.lexer.inline((d ? d[1] : l).trim(), tokens); return { tag: d ? 'dd' : 'dt', tokens }; });
      return { type: 'terms', raw: m[0], items };
    },
    renderer(t) { return `<dl>${t.items.map((x) => `<${x.tag}>${this.parser.parseInline(x.tokens)}</${x.tag}>`).join('')}</dl>\n`; },
  };
  // "*[HTML]: HyperText Markup Language": the words show what they stand for when you point at them.
  const short = {
    name: 'short', level: 'block', start: at('\n*[', /\n\*\[[^\]\n]{1,40}\]:/y),
    tokenizer(src) { const m = /^\*\[([^\]\n]{1,40})\]:[ \t]*([^\n]+)(?:\n|$)/.exec(src); if (!m) return undefined; msg.abbr.set(m[1], m[2].trim()); return { type: 'short', raw: m[0] }; },
    renderer: () => '',
  };
  // ":::tip Title" … ":::", as on many documentation sites: the same boxes as "> [!tip]".
  const box = {
    name: 'box', level: 'block', start: at('\n:::', /\n:::+[ \t]*[a-z]/iy),
    tokenizer(src) {
      const m = /^(:{3,})[ \t]*([a-z][\w-]*)[ \t]*([^\n]*)(?:\n|$)/i.exec(src); if (!m) return undefined;
      const lines = src.slice(m[0].length).split('\n'); const end = lines.findIndex((l) => l.trim() === m[1]);
      const body = (end < 0 ? lines : lines.slice(0, end)).join('\n'); const raw = end < 0 ? src : m[0] + lines.slice(0, end + 1).join('\n') + (end + 1 < lines.length ? '\n' : '');
      return { type: 'box', raw, kind: m[2].toLowerCase(), title: m[3].replace(/^\[(.*)\]$/, '$1').replace(/^\{.*\}$/, '').trim(), tokens: this.lexer.blockTokens(body) };
    },
    renderer(t) { return calloutHtml(t.kind === 'details' ? 'note' : t.kind, t.kind === 'details' ? '-' : '', t.title, this.parser.parse(unquoted(t.tokens))); },
  };
  // One look for every box, however a model writes it: a short title, and the text below it.
  // Text that is quoted once more inside the box ("> > like this") is the box's text, not a quote in it.
  function unquoted(tokens) {
    const real = tokens.filter((t) => t.type !== 'space');
    return real.length && real.every((t) => t.type === 'blockquote' && !/^\s*>\s*\[!/.test(t.raw || '')) ? real.flatMap((t) => t.tokens) : tokens;
  }
  // The whole tip on the title's line ("> [!tip] **Pro tip:** let it rest for five minutes, then…"): its bold start is the
  // title, or the box's own name, and the rest is its text.
  function titleAndText(line) {
    const lead = /^\*\*([^*\n]{1,60})\*\*[ \t]*[:：]?[ \t]*(\S[\s\S]*)$/.exec(line);
    if (lead && (/[:：.!?。！？]$/.test(lead[1].trim()) || /^\*\*[^*\n]+\*\*[ \t]*[:：]/.test(line) || line.length > TITLE_MAX)) return [lead[1].trim().replace(/[:：.]$/, ''), lead[2]];
    return line.length > TITLE_MAX ? ['', line] : [line, ''];
  }
  function calloutHtml(type, fold, title, body) {
    const alias = Object.hasOwn(CALLOUT_ALIAS, type) ? CALLOUT_ALIAS[type] : type;
    const known = Object.hasOwn(CALLOUT, alias);
    const def = known ? CALLOUT[alias] : CALLOUT.note;
    const name = title ? marked.parseInline(title) : known ? `<span class="i18n-ui">${def[0]}</span>` : esc(type.charAt(0).toUpperCase() + type.slice(1));
    const head = `<span class="callout-icon">${ICON(def[2])}</span><span class="callout-title-text">${name}</span>`;
    if (fold) return `<details class="callout" data-tone="${def[1]}"${fold === '+' ? ' open' : ''}><summary class="callout-title">${head}<span class="callout-fold">${ICON('<path d="m6 9 6 6 6-6"/>')}</span></summary>${body ? `<div class="callout-body">${body}</div>` : ''}</details>`;
    return `<div class="callout" data-tone="${def[1]}"><div class="callout-title">${head}</div>${body ? `<div class="callout-body">${body}</div>` : ''}</div>`;
  }
  // Pictures: a data: image shows at once; a file of the project is loaded by the app (public/app.js
  // loadMdImages); a picture on the web waits for a click, so an answer cannot make the app call an address by
  // itself (an image link can carry data out).
  function imageHtml(href, text) {
    const raw = String(href || '').trim();
    if (OPT.image) return OPT.image(raw, text || '');
    if (/^data:image\/(png|jpe?g|gif|webp|bmp|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(raw)) return `<img class="md-img" src="${esc(raw)}" alt="${esc(text || '')}" loading="lazy">`;
    if (/^web:/i.test(raw)) return window.webPicture?.(raw, text || '') || esc(text || ''); // a name no search gave: its words
    if (!raw || /^(javascript|vbscript|file|data|blob):/i.test(raw)) return esc(text || '');
    return `<span class="md-img-wait" data-img="${esc(raw)}" data-alt="${esc(text || '')}">${esc(text || raw)}</span>`;
  }

  const marked = new Marked({ gfm: true, breaks: true, async: false });
  marked.use({
    extensions: [mathBlock, mathInline, highlight, low, high, under, spoiler, named, small, noteRef, noteText, terms, short, box],
    tokenizer: {
      // ~one~ is struck through, as on GitHub, but "3~5 days, then 6~8" and "3~5일, 6~8일" are ranges.
      del(src, _masked, prev) { return /^~(?!~)/.test(src) && (WORD.test(prev || '') || !/^~[^\s~](?:[^~\n]*[^\s~])?~(?![\p{L}\p{N}~])/u.test(src)) ? undefined : false; },
    },
    renderer: {
      code({ text, lang, raw }) {
        const language = String(lang || '').trim().split(/\s+/)[0].toLowerCase();
        const closed = /(?:^|\n)[ \t]*(?:`{3,}|~{3,})[ \t]*\n?$/.test(String(raw || '').replace(/\n+$/, '\n')) && /\n/.test(String(raw || '').trim());
        if (['math', 'latex', 'tex', 'katex'].includes(language) && closed && !/\\documentclass|\\begin\{document\}/.test(text)) return tex(text, true);
        if (language === 'mermaid' && closed && text.trim()) return OPT.diagram ? OPT.diagram(text) : diagramHtml(text.trim());
        if (OPT.code) return OPT.code(text, lang);
        const ui = window.renderUi?.(text, lang, closed);
        if (ui != null) return ui;
        return codeBlock(text, language);
      },
      blockquote({ tokens, raw }) {
        const first = tokens[0];
        const hidden = /^>!\s*([\s\S]*\S)\s*!<\s*$/.exec(raw || ''); if (hidden) return `<p>${spoilerHtml(marked.parseInline(hidden[1]))}</p>\n`; // >!a spoiler on a line of its own!<
        const m = first?.type === 'paragraph' && String(first.text || '').match(/^\[!([\w-]+)\]([+-])?[ \t]*([^\n]*)(?:\n([\s\S]*))?$/);
        if (!m) return `<blockquote>${this.parser.parse(tokens)}</blockquote>`;
        const [title, text] = titleAndText(m[3].trim());
        const body = [text, m[4]].map((x) => (x?.trim() ? marked.parse(x) : '')).join('') + (tokens.length > 1 ? this.parser.parse(unquoted(tokens.slice(1))) : '');
        return calloutHtml(m[1].toLowerCase(), m[2], title, body);
      },
      // A line of found pictures is a row (or one large picture), not a paragraph of text.
      paragraph({ tokens }) {
        const pics = tokens.filter((t) => t.type === 'image' && /^web:/i.test(t.href));
        if (pics.length && window.webPictureRow && tokens.every((t) => pics.includes(t) || t.type === 'br' || (t.type === 'text' && !t.text.trim()))) return window.webPictureRow(pics.map((t) => ({ id: t.href, alt: t.text || '' })));
        return `<p>${this.parser.parseInline(tokens)}</p>\n`;
      },
      checkbox({ checked }) { return `<span class="md-box${checked ? ' on' : ''}"></span>`; },
      html({ text, block }) { return safeHtml(text, block); },
      link({ href, title, tokens, text }) {
        const [start, end] = linkTags(href, title); const inner = this.parser.parseInline(tokens);
        return OPT.still && !OPT.links && text === href ? `${start}${inner}</span>` : `${start}${inner}${end}`; // (an address is not written twice)
      },
      text(t) {
        if (!msg.abbr.size || t.tokens) return false;
        const words = [...msg.abbr.keys()].sort((x, y) => y.length - x.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
        return String(t.text).split(new RegExp(`(?<![\\p{L}\\p{N}])(${words})(?![\\p{L}\\p{N}])`, 'u')).map((x, i) => (i % 2 ? `<abbr title="${esc(msg.abbr.get(x))}">${esc(x)}</abbr>` : t.escaped ? x : escText(x))).join('');
      },
      image({ href, text }) { return imageHtml(href, text); },
      table(t) {
        const cell = (c, tag) => `<${tag}${c.align ? ` style="text-align:${c.align}"` : ''}>${this.parser.parseInline(c.tokens)}</${tag}>`;
        return `<div class="table-wrap"><table><thead><tr>${t.header.map((c) => cell(c, 'th')).join('')}</tr></thead>${t.rows.length ? `<tbody>${t.rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('')}</tbody>` : ''}</table></div>`;
      },
    },
  });

  // Small models' slips, tidied where they are drawn (the saved reply stays as written; code blocks are left alone):
  // a heading marked twice ("### ### Python", gemma4:e4b), and a bold lead-in followed by more bold words
  // ("**Speed:** **It is fast**" reads as one long bold run).
  function tidy(text) {
    let fence = '';
    return text.split('\n').map((line) => {
      const f = line.match(/^[ \t]*(`{3,}|~{3,})/);
      if (f) {
        if (!fence) { fence = f[1]; return line; }
        if (f[1][0] === fence[0] && f[1].length >= fence.length && !line.slice(f[0].length).trim()) { fence = ''; return line; }
      }
      if (fence) return line;
      return line.replace(/^([ \t]*#{1,6})[ \t]+#{1,6}[ \t]+/, '$1 ').replace(/`(<\/?[a-z][\w-]*)`>/gi, '`$1>`')
        .replace(/(\*\*[^*\n]{1,60}?:\*\*|\*\*[^*\n]{1,60}?\*\*:)[ \t]+\*\*([^*\n]+?)\*\*(?=[\s.,;:!?)]|$)/g, '$1 $2');
    }).join('\n');
  }
  // Kaomoji and a singing "~" stay as they were written: (>_<) is no italics, >///< no quote (public/faces.js).
  const hidden = (text) => window.FACES?.hideFaces(text) ?? text;
  const shown = (html) => window.FACES?.showFaces(html, esc) ?? html;
  // Emoji the AI writes are shown as they are, in colour (the user's choice, 2026-11-29; they used to be greyed).
  // The app's own icons stay line icons.
  function render(src) {
    const text = String(src || '').replace(/\r\n/g, '\n');
    if (!text.trim()) return '';
    const outer = msg; fresh(text); // (a ```ui block in a message draws its own texts while the message is being drawn)
    try { const html = marked.parse(tidy(hidden(text))); return shown(html + closeTags() + notesHtml()); } catch (e) { console.warn('Markdown render failed:', e); return basicRender(text); } finally { msg = outer; }
  }
  function renderInline(src) {
    const text = String(src ?? '').replace(/\r?\n+/g, ' ');
    const outer = msg; fresh(text);
    try { const html = marked.parseInline(hidden(text)); return shown(html + closeTags()); } catch { return basicInline(text); } finally { msg = outer; }
  }

  // A footnote's number goes to its note and back, and a link to "#heading" goes to that heading, inside the same message.
  const slug = (s) => String(s).toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s+/g, '-');
  document.addEventListener?.('click', (e) => {
    const b = e.target.closest?.('.md-fn, .md-back, .md-jump'); if (!b) return;
    const all = [...(b.closest('.md') || document).querySelectorAll(b.matches('.md-jump') ? 'h1, h2, h3, h4, h5, h6, dt, summary' : b.matches('.md-fn') ? '[data-note]' : '.md-fn')];
    let want = b.dataset.jump || ''; try { want = decodeURIComponent(want); } catch { /* not encoded */ }
    const to = all.find((x) => (b.matches('.md-jump') ? slug(x.textContent) === slug(want) : (x.dataset.note ?? x.dataset.fn) === b.dataset.fn)); if (!to) return;
    e.preventDefault(); to.scrollIntoView({ block: 'center', behavior: 'smooth' });
    to.classList.remove('md-here'); void to.offsetWidth; to.classList.add('md-here'); setTimeout(() => to.classList.remove('md-here'), 1600);
  });

  window.renderMarkdown = render;
  window.renderInline = renderInline; // one line: **bold**, *italic*, `code`, $math$, links
  window.escapeHtml = esc;
})();
