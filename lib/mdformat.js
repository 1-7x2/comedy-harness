// Shared Markdown inline & block helpers for Word (.docx), PowerPoint (.pptx) and Artifacts slides (lib/artifactkit.js).
// Mirrors the exact syntax and guards of public/markdown.js (chat messages) so every output format understands the same
// formatting: **bold**, *italic*, ~~strike~~, ~strike~, ==mark==, ++underline++, <u>, <small>, -# small line, H~2~O,
// x^2^, `code`, [links](url), footnotes ([^1] + [^1]: text), and GitHub tables with column alignment.
// Node built-ins only.

import { hideFaces, showFaces } from '../public/faces.js';

const WORD = /[\p{L}\p{N}]/u;
const ESCAPABLE = /^[\\`*_{}[\]()#+\-.!|~=^<>]/;

const HTML_MAP = {
  b: 'bold', strong: 'bold',
  i: 'italic', em: 'italic',
  s: 'strike', del: 'strike', strike: 'strike',
  u: 'underline', ins: 'underline',
  mark: 'mark',
  small: 'small',
  sub: 'sub',
  sup: 'sup',
  code: 'code',
  kbd: 'kbd',
  a: 'link',
};

export const isSafeHref = (href) => /^(https?:|mailto:)/i.test(String(href || '').trim());
export const isSafeImageSrc = (src) => {
  const raw = String(src || '').trim();
  if (/^https?:\/\/[^\s<>"']+$/i.test(raw)) return true;
  return /^data:image\/(png|jpe?g|gif|webp|bmp|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(raw);
};

// Find matching closing </tag> from `from`, handling nested tags of the same name.
function findCloseTag(src, tag, from) {
  const re = new RegExp(`<(\\/?)${tag}(?=[\\s>/])[^>]*>`, 'gi');
  re.lastIndex = from;
  let depth = 1;
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) {
      depth--;
      if (depth === 0) return { start: m.index, end: m.index + m[0].length };
    } else if (!m[0].endsWith('/>')) {
      depth++;
    }
  }
  return null;
}

// Parse inline Markdown + safe formatting HTML tags into an AST.
// opts: { footnotes?: Map|Set, images?: boolean, links?: boolean }
export function parseInline(src, opts = {}) {
  const s = String(src ?? ''); const t = hideFaces(s); // (a kaomoji is no formatting: public/faces.js)
  const back = (nodes) => nodes.map((n) => ({ ...n, ...(typeof n.text === 'string' ? { text: showFaces(n.text) } : {}), ...(n.children ? { children: back(n.children) } : {}) }));
  return t === s ? parse(s, opts, 0) : back(parse(t, opts, 0));
}
function parse(src, opts, depth) {
  const s = String(src ?? '');
  if (!s) return [];
  if (depth >= 12) return [{ type: 'text', text: s }];

  const out = [];
  const pushText = (t) => {
    if (!t) return;
    const last = out.at(-1);
    if (last && last.type === 'text') last.text += t;
    else out.push({ type: 'text', text: t });
  };

  // Precompute last positions of closing tokens so unclosed delimiters skip in O(1).
  const lastAt = {
    '`': s.lastIndexOf('`'),
    '*': s.lastIndexOf('*'),
    '_': s.lastIndexOf('_'),
    '~': s.lastIndexOf('~'),
    '=': s.lastIndexOf('=='),
    '+': s.lastIndexOf('++'),
    '^': s.lastIndexOf('^'),
    ']': s.lastIndexOf(']'),
    '>': s.lastIndexOf('>'),
  };

  let i = 0;
  const n = s.length;
  while (i < n) {
    const ch = s[i];
    const prev = i > 0 ? s[i - 1] : '';

    // 1. Backslash escape for Markdown punctuation
    if (ch === '\\' && i + 1 < n && ESCAPABLE.test(s[i + 1])) {
      pushText(s[i + 1]);
      i += 2;
      continue;
    }

    // 2. Inline code (`...` or ``...``): contents are completely literal
    if (ch === '`' && lastAt['`'] > i) {
      let ticks = 1;
      while (i + ticks < n && s[i + ticks] === '`') ticks++;
      const closeRe = new RegExp(`(?<!\`)\`{${ticks}}(?!\`)`, 'g');
      closeRe.lastIndex = i + ticks;
      const cm = closeRe.exec(s);
      if (cm && !s.slice(i + ticks, cm.index).includes('\n')) {
        let code = s.slice(i + ticks, cm.index);
        if (ticks > 1 && code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim()) {
          code = code.slice(1, -1);
        }
        if (code.length) {
          out.push({ type: 'code', text: code });
          i = cm.index + ticks;
          continue;
        }
      }
      pushText(s.slice(i, i + ticks));
      i += ticks;
      continue;
    }

    // 3. HTML comments and allowed inline formatting tags (all attributes stripped except validated href on <a>)
    if (ch === '<' && lastAt['>'] > i) {
      if (s.startsWith('<!--', i)) {
        const end = s.indexOf('-->', i + 4);
        i = end < 0 ? n : end + 3;
        continue;
      }
      const rest = s.slice(i);
      const br = /^<br\s*\/?>/i.exec(rest);
      if (br) {
        out.push({ type: 'br' });
        i += br[0].length;
        continue;
      }
      const open = /^<(b|strong|i|em|s|del|strike|u|ins|mark|small|sub|sup|code|kbd|a)((?:\s(?:"[^"]*"|'[^']*'|[^<>"'])*)?)>/i.exec(rest);
      if (open) {
        const tag = open[1].toLowerCase();
        const close = findCloseTag(s, tag, i + open[0].length);
        if (close) {
          const inner = s.slice(i + open[0].length, close.start);
          if (tag === 'code' || tag === 'kbd') {
            out.push({ type: tag, text: inner });
            i = close.end;
            continue;
          }
          if (tag === 'a') {
            const hrefM = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(open[2] || '');
            if (hrefM) {
              const url = (hrefM[1] ?? hrefM[2] ?? hrefM[3] ?? '').trim();
              out.push({ type: 'link', url, children: parse(inner, opts, depth + 1) });
              i = close.end;
              continue;
            }
          } else {
            out.push({ type: HTML_MAP[tag], children: parse(inner, opts, depth + 1) });
            i = close.end;
            continue;
          }
        }
      }
      pushText(ch);
      i++;
      continue;
    }

    // 4. Image ![alt](url) (when enabled, e.g. artifactkit slides)
    if (ch === '!' && opts.images && s[i + 1] === '[' && lastAt[']'] > i + 1) {
      const m = /^!\[([^\]]*)\]\(([^)\s]+)\)/.exec(s.slice(i));
      if (m) {
        out.push({ type: 'image', alt: m[1], url: m[2] });
        i += m[0].length;
        continue;
      }
    }

    // 5. Footnote reference [^id] and Markdown link [label](url)
    if (ch === '[' && lastAt[']'] > i) {
      const rest = s.slice(i);
      if (s[i + 1] === '^' && opts.footnotes) {
        const fn = /^\[\^([^\]\s^]{1,60})\]/.exec(rest);
        if (fn && opts.footnotes.has(fn[1])) {
          out.push({ type: 'footnote', id: fn[1] });
          i += fn[0].length;
          continue;
        }
      }
      if (opts.links !== false) {
        const lm = /^\[((?:[^\]\n\\]|\\.)+)\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)/.exec(rest);
        if (lm) {
          out.push({ type: 'link', url: lm[2], children: parse(lm[1], opts, depth + 1) });
          i += lm[0].length;
          continue;
        }
      }
    }

    // 6. Bold / italic with *
    if (ch === '*' && lastAt['*'] > i) {
      const rest = s.slice(i);
      if (s[i + 1] === '*' && s[i + 2] === '*') {
        const m = /^\*\*\*([^\s*](?:[^*\n]*?[^\s*])?)\*\*\*/.exec(rest);
        if (m) {
          out.push({ type: 'bold', children: [{ type: 'italic', children: parse(m[1], opts, depth + 1) }] });
          i += m[0].length;
          continue;
        }
      }
      if (s[i + 1] === '*') {
        const m = /^\*\*(?!\s)((?:[^*\n]|\*(?!\*))+?)(?<!\s)\*\*/.exec(rest);
        if (m) {
          out.push({ type: 'bold', children: parse(m[1], opts, depth + 1) });
          i += m[0].length;
          continue;
        }
      } else {
        const m = /^\*(?!\s|\*)((?:[^*\n]|\*\*[^*\n]+?\*\*)+?)(?<!\s)\*(?!\*)/.exec(rest);
        if (m) {
          out.push({ type: 'italic', children: parse(m[1], opts, depth + 1) });
          i += m[0].length;
          continue;
        }
      }
    }

    // 7. Bold / italic with _ (never inside words like snake_case_name)
    if (ch === '_' && lastAt['_'] > i && !WORD.test(prev)) {
      const rest = s.slice(i);
      if (s[i + 1] === '_' && s[i + 2] === '_') {
        const m = /^___([^\s_](?:[^_\n]*?[^\s_])?)___(?![\p{L}\p{N}_])/u.exec(rest);
        if (m) {
          out.push({ type: 'bold', children: [{ type: 'italic', children: parse(m[1], opts, depth + 1) }] });
          i += m[0].length;
          continue;
        }
      }
      if (s[i + 1] === '_') {
        const m = /^__(?!\s)((?:[^_\n]|_(?!_))+?)(?<!\s)__(?![\p{L}\p{N}_])/u.exec(rest);
        if (m) {
          out.push({ type: 'bold', children: parse(m[1], opts, depth + 1) });
          i += m[0].length;
          continue;
        }
      } else {
        const m = /^_(?!\s|_)([^_\n]+?)(?<!\s)_(?![\p{L}\p{N}_])/u.exec(rest);
        if (m) {
          out.push({ type: 'italic', children: parse(m[1], opts, depth + 1) });
          i += m[0].length;
          continue;
        }
      }
    }

    // 8. Crossed out (~~x~~ or ~x~) and low/subscript (H~2~O, SO~4~): exact public/markdown.js rules
    if (ch === '~' && lastAt['~'] > i) {
      const rest = s.slice(i);
      if (s[i + 1] === '~') {
        const m = /^~~(?!\s)((?:[^~\n]|~(?!~))+?)(?<!\s)~~/.exec(rest);
        if (m) {
          out.push({ type: 'strike', children: parse(m[1], opts, depth + 1) });
          i += m[0].length;
          continue;
        }
      } else {
        // Subscript right after a letter, Greek letter, digit or closing bracket; ranges like 3~5 stay plain text.
        if (/[A-Za-zΑ-ω\d)\]]/.test(prev)) {
          const m = /^~([\d+\-−]{1,6}|[A-Za-z\dΑ-ω]{1,4})~(?!~)/.exec(rest);
          if (m && !(/\d/.test(prev) && /^\d+$/.test(m[1]))) {
            out.push({ type: 'sub', children: [{ type: 'text', text: m[1] }] });
            i += m[0].length;
            continue;
          }
        }
        // Single-tilde strikethrough (~one~), never attached to a word or range.
        if (!WORD.test(prev)) {
          const m = /^~([^\s~](?:[^~\n]*?[^\s~])?)~(?!~)(?![\p{L}\p{N}~])/u.exec(rest);
          if (m) {
            out.push({ type: 'strike', children: parse(m[1], opts, depth + 1) });
            i += m[0].length;
            continue;
          }
        }
      }
    }

    // 9. Marked / highlighted ==text==
    if (ch === '=' && s[i + 1] === '=' && lastAt['='] > i) {
      const m = /^==(?!\s)((?:[^=\n]|=(?!=))+?)(?<!\s)==/.exec(s.slice(i));
      if (m) {
        out.push({ type: 'mark', children: parse(m[1], opts, depth + 1) });
        i += m[0].length;
        continue;
      }
    }

    // 10. Underlined ++text++ ("C++ and C++" and "use ++i or i++" stay code)
    if (ch === '+' && s[i + 1] === '+' && lastAt['+'] > i && !WORD.test(prev)) {
      const m = /^\+\+(?=[^\s+])([^\n]{0,400}?[^\s+])\+\+(?![\p{L}\p{N}+])/u.exec(s.slice(i));
      if (m) {
        const words = m[1].split(/\s+/);
        if (!(words.length > 1 && words[0] === words.at(-1))) {
          out.push({ type: 'underline', children: parse(m[1], opts, depth + 1) });
          i += m[0].length;
          continue;
        }
      }
    }

    // 11. Raised / superscript x^2^, 1^st^, Ca^2+^, SO~4~^2-^ ("x^2+y^2" stays plain text)
    if (ch === '^' && lastAt['^'] > i && /[\p{L}\p{N})\]>~]/u.test(prev)) {
      const m = /^\^([+\-−]?[\p{L}\p{N}]{1,8}[+\-−]?)\^(?![\p{L}\p{N}^])/u.exec(s.slice(i));
      if (m) {
        out.push({ type: 'sup', children: [{ type: 'text', text: m[1] }] });
        i += m[0].length;
        continue;
      }
    }

    pushText(ch);
    i++;
  }

  return out;
}

export function plainText(nodes) {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text' || n.type === 'code' || n.type === 'kbd') out += n.text;
    else if (n.type === 'br') out += ' ';
    else if (n.type === 'image') out += n.alt || '';
    else if (n.children) out += plainText(n.children);
  }
  return out;
}

// Flatten an inline AST into styled text runs for Word (<w:r>) and PowerPoint (<a:r>).
// opts: { showLinkUrl?: boolean }
export function flattenRuns(nodes, base = {}, opts = {}) {
  const out = [];
  const walk = (list, fmt) => {
    for (const node of list) {
      if (node.type === 'text') {
        if (node.text) out.push({ ...fmt, text: node.text });
      } else if (node.type === 'br') {
        out.push({ ...fmt, br: true, text: '' });
      } else if (node.type === 'code' || node.type === 'kbd') {
        if (node.text) out.push({ ...fmt, code: true, text: node.text });
      } else if (node.type === 'footnote') {
        out.push({ ...fmt, footnote: node.id, text: '' });
      } else if (node.type === 'bold') {
        walk(node.children, { ...fmt, bold: true });
      } else if (node.type === 'italic') {
        walk(node.children, { ...fmt, italic: true });
      } else if (node.type === 'strike') {
        walk(node.children, { ...fmt, strike: true });
      } else if (node.type === 'underline') {
        walk(node.children, { ...fmt, underline: true });
      } else if (node.type === 'mark') {
        walk(node.children, { ...fmt, mark: true });
      } else if (node.type === 'small') {
        walk(node.children, { ...fmt, small: true });
      } else if (node.type === 'sup') {
        walk(node.children, { ...fmt, sup: true, sub: false });
      } else if (node.type === 'sub') {
        walk(node.children, { ...fmt, sub: true, sup: false });
      } else if (node.type === 'link') {
        const safe = isSafeHref(node.url);
        const label = plainText(node.children);
        walk(node.children, safe ? { ...fmt, link: true, url: node.url } : fmt);
        if (safe && opts.showLinkUrl && label !== node.url) {
          out.push({ ...fmt, link: true, url: node.url, text: ` (${node.url})` });
        }
      } else if (node.type === 'image') {
        if (node.alt) out.push({ ...fmt, text: node.alt });
      }
    }
  };
  walk(nodes, base);
  return out;
}

// ------------------------------------------------------------------ Footnote definitions (outside fenced code blocks)
// Matches public/markdown.js: "[^id]: text" plus optional indented continuation lines ("  more").
export function extractFootnotes(md) {
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  const footnotes = new Map();
  const body = [];
  let fence = '';
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fm = /^[ \t]*(`{3,}|~{3,})/.exec(line);
    if (fm && (!fence || (fm[1][0] === fence[0] && fm[1].length >= fence.length && !line.slice(fm[0].length).trim()))) {
      fence = fence ? '' : fm[1];
      body.push(line);
      i++;
      continue;
    }
    if (!fence) {
      const m = /^\[\^([^\]\s^]{1,60})\]:[ \t]*(.*)$/.exec(line);
      if (m) {
        const id = m[1];
        const parts = [m[2]];
        i++;
        while (i < lines.length && /^[ \t]{2,}[^\s]/.test(lines[i])) {
          parts.push(lines[i].trim());
          i++;
        }
        const text = parts.join('\n').trim();
        if (!footnotes.has(id)) footnotes.set(id, text);
        continue;
      }
    }
    body.push(line);
    i++;
  }
  return { body: body.join('\n'), footnotes };
}

// ------------------------------------------------------------------ GitHub tables with column alignment
export function splitTableRow(line) {
  const s = String(line || '').trim();
  const stripped = s.replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return stripped.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

export function parseTableSeparator(line, colCount) {
  const s = String(line || '').trim();
  if (!s || !/^[\s|:-]+$/.test(s) || !s.includes('-')) return null;
  if (colCount === 1 && !s.includes('|')) return null;
  const cells = splitTableRow(s);
  if (cells.length !== colCount) return null;
  const align = [];
  for (const c of cells) {
    if (!/^:?-+:?$/.test(c)) return null;
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    align.push(left && right ? 'center' : right ? 'right' : left ? 'left' : null);
  }
  return align;
}

export function matchTableStart(lines, i) {
  if (i + 1 >= lines.length) return null;
  const head = lines[i];
  if (!head || !head.includes('|')) return null;
  const header = splitTableRow(head);
  if (!header.length) return null;
  const align = parseTableSeparator(lines[i + 1], header.length);
  if (!align) return null;
  return { header, align };
}

export function isTableBodyRow(line) {
  if (!line || !line.trim() || !line.includes('|')) return false;
  if (/^\s*(?:#{1,6}\s|>|```|~~~|-#\s)/.test(line)) return false;
  return true;
}

export function normalizeRow(cells, cols) {
  return Array.from({ length: cols }, (_, i) => cells[i] ?? '');
}
