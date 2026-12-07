// Self-contained offline export of a chat: one .html file (or Markdown), no external resources at all — no scripts,
// no fonts, no links out. Comedy Harness's dark/pink theme. A small safe Markdown renderer (escape HTML first, then
// format); tool calls fold into <details>; diff lines are coloured. KaTeX/mermaid stay plain text on purpose.
import { sanitizeText } from './sanitize.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}\n…[truncated ${s.length - n} characters]` : s);
const textOf = (sanitize) => (sanitize ? (s) => sanitizeText(String(s ?? '')) : (s) => String(s ?? ''));

// Inline formatting on already-escaped text. Links become plain spans: the file never points anywhere.
function inline(s) {
  return s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<span class="md-link">$1 <span class="md-url">$2</span></span>');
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

// Block-level Markdown: headings, lists, blockquotes, fenced code, paragraphs. Small on purpose.
function renderMarkdown(src) {
  const lines = String(src ?? '').split(/\r?\n/);
  const out = [];
  let para = [];
  let list = null;
  let code = null;
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.type}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.type}>`); list = null; } };
  for (const raw of lines) {
    const fence = /^\s*```(.*)$/.exec(raw);
    if (fence) {
      if (code) { out.push(codeBlock(code.lines.join('\n'), code.lang)); code = null; }
      else { flushPara(); flushList(); code = { lang: fence[1].trim(), lines: [] }; }
      continue;
    }
    if (code) { code.lines.push(raw); continue; }
    const line = esc(raw);
    if (!line.trim()) { flushPara(); flushList(); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { flushPara(); flushList(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { flushPara(); flushList(); out.push('<hr>'); continue; }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flushPara();
      const type = ul ? 'ul' : 'ol';
      if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
      list.items.push((ul || ol)[1]);
      continue;
    }
    flushList();
    const q = /^&gt;\s?(.*)$/.exec(line);
    if (q) { flushPara(); out.push(`<blockquote>${inline(q[1])}</blockquote>`); continue; }
    para.push(line);
  }
  if (code) out.push(codeBlock(code.lines.join('\n'), code.lang));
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
footer { color: #9a9a9a; font-size: 12px; border-top: 1px solid #3a3a3a; padding-top: 12px; }
`;

function sessionHtml(s, T) {
  const msgs = s?.messages || [];
  const results = new Map(msgs.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  const used = new Set();
  const body = [];
  const title = T(s?.title || 'Chat');
  const when = s?.updated ? new Date(s.updated).toISOString() : '';
  const ws = s?.workspace ? T(s.workspace) : '';
  const model = s?.model ? T(`${s.model.provider || ''}:${s.model.name || ''}`) : '';
  body.push(`<header><h1>${esc(title)}</h1><p class="meta">${esc(when)}${ws ? ` · ${esc(ws)}` : ''}${model ? ` · ${esc(model)}` : ''}</p></header>`);
  for (const m of msgs) {
    if (m.hidden) continue;
    if (m.role === 'user') {
      const atts = (m.attachments || []).map((a) => `<div class="attach">Attachment: ${esc(T(a.name || ''))}</div>`).join('');
      body.push(`<section class="msg user"><div class="who">You</div><div class="bubble">${renderMarkdown(T(m.content || ''))}${atts}</div></section>`);
    } else if (m.role === 'assistant') {
      const tools = (m.toolCalls || []).map((t) => { used.add(t.id); return toolHtml(t, results.get(t.id), T); }).join('');
      body.push(`<section class="msg assistant"><div class="who">${esc(T(m.model?.name || 'Assistant'))}</div><div class="bubble">${m.content ? renderMarkdown(T(m.content)) : ''}${tools}</div></section>`);
    } else if (m.role === 'tool' && !used.has(m.toolCallId)) {
      body.push(`<section class="msg">${toolHtml({ id: m.toolCallId, name: m.toolName || 'tool', args: {} }, m, T)}</section>`);
    } else if (m.role === 'event') {
      body.push(`<div class="event">${esc(T(m.content || ''))}</div>`);
    }
  }
  return `<article class="chat">${body.join('\n')}</article>`;
}

// One self-contained .html for one session or an array of them. sanitize: redact secrets and personal paths first.
export function exportHtml(sessions, { sanitize = false } = {}) {
  const list = (Array.isArray(sessions) ? sessions : [sessions]).filter(Boolean);
  const T = textOf(sanitize);
  const first = list[0]?.title || 'Chat';
  const title = list.length === 1 ? first : `Comedy Harness export (${list.length} chats)`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(T(title))}</title>
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
${list.map((s) => sessionHtml(s, T)).join('\n')}
<footer>Exported from Comedy Harness${sanitize ? ' (sanitized: secrets and personal paths redacted)' : ''}. This file works offline and loads nothing external.</footer>
</div>
</body>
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
    const lines = [`# ${T(s?.title || 'Chat')}`, '', `_Exported from Comedy Harness${s?.updated ? ` on ${new Date(s.updated).toISOString()}` : ''}${sanitize ? ' (sanitized)' : ''}_`, ''];
    for (const m of msgs) {
      if (m.hidden) continue;
      if (m.role === 'user') lines.push('## You', '', T(m.content || ''), ...(m.attachments || []).map((a) => `- Attachment: ${T(a.name || '')}`), '');
      else if (m.role === 'assistant') {
        lines.push(`## ${T(m.model?.name || 'Assistant')}`, '');
        if (m.content) lines.push(T(m.content), '');
        for (const t of m.toolCalls || []) {
          const r = results.get(t.id);
          lines.push(`<details><summary>Tool: ${T(t.name || 'tool')}</summary>`, '', '```', clip(T(JSON.stringify(t.args ?? {})), 2000), '```', '', '```', clip(T(String(r?.content ?? '(no result)')), 3000), '```', '', '</details>', '');
        }
      } else if (m.role === 'event') lines.push(`> ${T(m.content || '')}`, '');
    }
    return lines.join('\n');
  }).join('\n\n---\n\n');
}
