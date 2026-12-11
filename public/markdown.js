// Message renderer: full Markdown (GitHub style) with math, code colours, callouts and diagrams, for every reply, the
// thought process, plans, artifacts and helper answers. Ported from the reading view of the user's Comedy Notes app
// (the same libraries, bundled in public/vendor/ by scripts/vendor/build.mjs; nothing is downloaded):
//   - math with KaTeX: $…$, $$…$$, \(…\), \[…\] and ```math blocks ("$1425 \times 5 = 7125$" shows as real math).
//     A dollar amount is not math: "$5 and $10" stays text (the closing $ can't follow a space or come before a digit).
//     Chemistry with \ce{…} (mhchem); copying a formula copies its LaTeX (copy-tex).
//   - code blocks coloured by highlight.js (62 languages), with the Copy button
//   - Obsidian callouts (> [!warning] Title, foldable with + / -), ==highlight==, task lists, tables, footnote-free GFM
//   - ```mermaid diagrams, drawn once the block is complete (mermaid loads only when a reply has one)
//   - ```ui blocks: interactive parts (tabs, cards, sliders, choices…), drawn by public/genuiview.js
//   - ![caption](web:name): a picture find_images found, with its source (public/genuiview.js)
//   - a few HTML tags models use for formatting (<br>, <sub>, <sup>, <kbd>, <mark>, <details>…). Any other HTML is
//     shown as text, as before, so "use the <div> tag" still reads right and nothing can run.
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
    const parts = String(src || '').replace(/\r\n/g, '\n').split(/\n```[^\n]*\n?/);
    return parts.map((p, i) => (i % 2 ? `<pre><code>${esc(p)}</code></pre>` : p.split(/\n{2,}/).filter((x) => x.trim()).map((x) => `<p>${x.split('\n').map(basicInline).join('<br>')}</p>`).join(''))).join('');
  }
  if (!R) {
    window.renderMarkdown = basicRender;
    window.renderInline = (s) => basicInline(String(s ?? '').replace(/\r?\n+/g, ' '));
    window.escapeHtml = esc;
    return;
  }
  const { Marked, katex, hljs } = R;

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
    if (done?.error) return `<div class="diagram-err"><span class="i18n-ui">Could not draw this diagram.</span></div>${codeBlock(src, 'mermaid')}`;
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
  // HTML a model writes: only these formatting tags, without attributes, become real tags; the rest stays text.
  const TAGS = 'br|hr|sub|sup|kbd|mark|u|ins|del|s|small|b|i|strong|em|details|summary|abbr|p|center|q|cite|dfn|var|samp|tt';
  const TAG_RE = new RegExp(`&lt;(/?)(${TAGS})\\s*(/?)&gt;`, 'gi');
  const safeHtml = (raw) => esc(raw).replace(TAG_RE, (_, close, tag, self) => `<${close}${tag.toLowerCase()}${self && !close ? ' /' : ''}>`);
  const safeHref = (href) => { const h = String(href || '').trim(); return /^(https?:|mailto:)/i.test(h) ? h : ''; };

  const ICON = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const CALLOUT = {
    note: ['Note', 'note', '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>'],
    abstract: ['Summary', 'note', '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>'],
    info: ['Info', 'note', '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'],
    todo: ['To-do', 'note', '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>'],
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

  const marked = new Marked({ gfm: true, breaks: true, async: false });
  marked.use({
    extensions: [mathBlock, mathInline, highlight],
    renderer: {
      code({ text, lang, raw }) {
        const language = String(lang || '').trim().split(/\s+/)[0].toLowerCase();
        const closed = /(?:^|\n)[ \t]*(?:`{3,}|~{3,})[ \t]*\n?$/.test(String(raw || '').replace(/\n+$/, '\n')) && /\n/.test(String(raw || '').trim());
        if (['math', 'latex', 'tex', 'katex'].includes(language) && closed && !/\\documentclass|\\begin\{document\}/.test(text)) return tex(text, true);
        if (language === 'mermaid' && closed && text.trim()) return diagramHtml(text.trim());
        const ui = window.renderUi?.(text, lang, closed);
        if (ui != null) return ui;
        return codeBlock(text, language);
      },
      blockquote({ tokens }) {
        const first = tokens[0];
        const m = first?.type === 'paragraph' && String(first.text || '').match(/^\[!([\w-]+)\]([+-])?[ \t]*([^\n]*)(?:\n([\s\S]*))?$/);
        if (!m) return `<blockquote>${this.parser.parse(tokens)}</blockquote>`;
        const type = m[1].toLowerCase();
        const def = CALLOUT[CALLOUT_ALIAS[type] || type] || CALLOUT.note;
        const known = !!CALLOUT[CALLOUT_ALIAS[type] || type];
        const title = m[3].trim() ? marked.parseInline(m[3].trim()) : known ? `<span class="i18n-ui">${def[0]}</span>` : esc(type.charAt(0).toUpperCase() + type.slice(1));
        const body = (m[4]?.trim() ? marked.parse(m[4]) : '') + (tokens.length > 1 ? this.parser.parse(tokens.slice(1)) : '');
        const head = `<span class="callout-icon">${ICON(def[2])}</span><span class="callout-title-text">${title}</span>`;
        if (m[2]) return `<details class="callout" data-tone="${def[1]}"${m[2] === '+' ? ' open' : ''}><summary class="callout-title">${head}<span class="callout-fold">${ICON('<path d="m6 9 6 6 6-6"/>')}</span></summary>${body ? `<div class="callout-body">${body}</div>` : ''}</details>`;
        return `<div class="callout" data-tone="${def[1]}"><div class="callout-title">${head}</div>${body ? `<div class="callout-body">${body}</div>` : ''}</div>`;
      },
      // A line of found pictures is a row (or one large picture), not a paragraph of text.
      paragraph({ tokens }) {
        const pics = tokens.filter((t) => t.type === 'image' && /^web:/i.test(t.href));
        if (pics.length && window.webPictureRow && tokens.every((t) => pics.includes(t) || t.type === 'br' || (t.type === 'text' && !t.text.trim()))) return window.webPictureRow(pics.map((t) => ({ id: t.href, alt: t.text || '' })));
        return `<p>${this.parser.parseInline(tokens)}</p>\n`;
      },
      checkbox({ checked }) { return `<span class="md-box${checked ? ' on' : ''}"></span>`; },
      html({ text }) { return safeHtml(text); },
      link({ href, title, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const h = safeHref(href);
        return h ? `<a href="${esc(h)}"${title ? ` title="${esc(title)}"` : ''} target="_blank" rel="noopener">${inner}</a>` : inner;
      },
      // Pictures: a data: image shows at once; a file of the project is loaded by the app (public/app.js
      // loadMdImages); a picture on the web waits for a click, so an answer cannot make the app call an address by
      // itself (an image link can carry data out).
      image({ href, text }) {
        const raw = String(href || '').trim();
        if (/^data:image\/(png|jpe?g|gif|webp|bmp|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(raw)) return `<img class="md-img" src="${esc(raw)}" alt="${esc(text || '')}" loading="lazy">`;
        if (/^web:/i.test(raw)) return window.webPicture?.(raw, text || '') || esc(text || ''); // a name no search gave: its words
        if (!raw || /^(javascript|vbscript|file):/i.test(raw)) return esc(text || '');
        return `<span class="md-img-wait" data-img="${esc(raw)}" data-alt="${esc(text || '')}">${esc(text || raw)}</span>`;
      },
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
      if (f && (!fence || f[1][0] === fence[0])) { fence = fence ? '' : f[1]; return line; }
      if (fence) return line;
      return line.replace(/^([ \t]*#{1,6})[ \t]+#{1,6}[ \t]+/, '$1 ')
        .replace(/(\*\*[^*\n]{1,60}?:\*\*|\*\*[^*\n]{1,60}?\*\*:)[ \t]+\*\*([^*\n]+?)\*\*(?=[\s.,;:!?)]|$)/g, '$1 $2');
    }).join('\n');
  }
  // Emoji the AI writes are shown as they are, in colour (the user's choice, 2026-11-29; they used to be greyed).
  // The app's own icons stay line icons.
  function render(src) {
    const text = String(src || '').replace(/\r\n/g, '\n');
    if (!text.trim()) return '';
    try { return marked.parse(tidy(text)); } catch (e) { console.warn('Markdown render failed:', e); return basicRender(text); }
  }
  function renderInline(src) {
    const text = String(src ?? '').replace(/\r?\n+/g, ' ');
    try { return marked.parseInline(text); } catch { return basicInline(text); }
  }

  window.renderMarkdown = render;
  window.renderInline = renderInline; // one line: **bold**, *italic*, `code`, $math$, links
  window.escapeHtml = esc;
})();
