// Reads back every file Comedy Harness saves a chat in: the JSON export, the offline HTML page, Markdown, a reasoning
// trace (.jsonl) and a chess game (.pgn). The JSON has all of a chat. The others have what they show, so that is what
// comes back, as a chat of its own with an id made from its content: importing the same file twice changes nothing.
// importFile in lib/chatstore.js writes the chats.
import { createHash } from 'node:crypto';
import { readMarkdownMark } from '../public/chatfile.js';
import * as chess from '../public/chess/game.js';

const NOT_OURS = 'This file isn’t a Comedy Harness export (no chats found).';

// { name, text } -> { sessions, settings? } from a JSON export, or { sessions, once: true } from the others.
export function readChatFile({ name = '', text = '' } = {}) {
  const src = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); const start = src.trimStart();
  if (/^\[Event\s|^\[[A-Z]\w+ "/.test(start) || (/\.pgn$/i.test(name) && start)) return { sessions: [readGame(src)], once: true };
  if (/^<!doctype html|^<html/i.test(start)) return some(readHtml(src));
  const trace = readTrace(start); if (trace) return { sessions: [trace], once: true };
  if (/^[[{]/.test(start)) return readJson(start);
  return some(readMarkdown(src));
}
const some = (sessions) => { if (!sessions.length) throw new Error(NOT_OURS); return { sessions, once: true }; };

function readJson(src) {
  let raw; try { raw = JSON.parse(src); } catch { throw new Error('This file can’t be read: it isn’t whole, or it was changed.'); }
  if (/^comedy-harness-(?:project-)?memory$/.test(raw?.format || '')) throw new Error('This file has memories in it, not chats. Import it in Memory.');
  if (raw && raw.format === 'comedy-harness-export' && Array.isArray(raw.sessions)) return { sessions: raw.sessions, settings: raw.settings };
  if (Array.isArray(raw)) return { sessions: raw };
  if (raw && Array.isArray(raw.messages)) return { sessions: [raw] };
  throw new Error(NOT_OURS);
}

// A chat from what a file shows. at: when it was last changed, if the file says.
function chat({ title, at = 0, model = null, workspace = '', messages }) {
  const id = `imported-${createHash('sha256').update(JSON.stringify([title, messages])).digest('hex').slice(0, 24)}`;
  const when = Number.isFinite(at) && at > 0 ? at : Date.now();
  return {
    id, title: String(title || '').trim().slice(0, 200) || 'Imported chat', created: when, updated: when, mode: 'agent', ...(model ? { model } : {}), workspace, ...(workspace ? {} : { noFolder: true }),
    messages: messages.map((m, i) => ({ id: `${id.slice(9, 17)}${i.toString(36)}`, ...m, ...(m.chess ? { chess: { ...m.chess, id: `c${id.slice(9)}${i}` } } : {}), ts: when })),
    todos: [], artifacts: [], fileChanges: [], subagentLogs: [], allowedTools: [],
  };
}
// Collects messages; a tool call and its result get the same id.
function collector() {
  const messages = []; let calls = 0;
  return {
    messages,
    user: (content, files = []) => messages.push({ role: 'user', content: [String(content).trim(), files.map((f) => `- Attachment: ${f}`).join('\n')].filter(Boolean).join('\n\n') }),
    answer(content, who, tools = [], more = {}) {
      const made = tools.map((t) => ({ ...t, id: `call${++calls}` }));
      messages.push({ role: 'assistant', content: String(content).trim(), ...(who && who !== 'Assistant' ? { model: { name: who } } : {}), toolCalls: made.map((t) => ({ id: t.id, name: t.name, args: t.args })), ...more });
      for (const t of made) if (t.result !== undefined && !NO_RESULT.has(t.result)) messages.push({ role: 'tool', toolCallId: t.id, toolName: t.name, content: t.result, ok: t.ok !== false });
    },
    event: (content, more = {}) => messages.push({ role: 'event', content: String(content).trim(), ...more }),
  };
}
const readArgs = (text) => { try { const o = JSON.parse(text); return o && typeof o === 'object' && !Array.isArray(o) ? o : { value: o }; } catch { return text.trim() ? { arguments: text } : {}; } };

// ---------------------------------------------------------------- the offline page (exportHtml in lib/exporthtml.js)
const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const safeCodePoint = (raw, n) => (Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : raw);
const unesc = (s) => String(s).replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, d, x, w) => (d || x ? safeCodePoint(all, d ? Number(d) : parseInt(x, 16)) : ENTITY[w.toLowerCase()] ?? all));
const words = (html) => unesc(String(html).replace(/<[^>]*>/g, ''));
const TOOL = /<details class="tool(?: tool-bad)?"><summary>Tool: ([\s\S]*?)<\/summary><div class="tool-body"><div class="tool-label">Arguments<\/div><pre>([\s\S]*?)<\/pre><div class="tool-label">Result<\/div>([\s\S]*?)<\/div><\/details>/g;
function readHtml(src) {
  const out = [];
  for (const [, art] of src.matchAll(/<article class="chat">([\s\S]*?)<\/article>/g)) {
    const meta = words(/<p class="meta">([\s\S]*?)<\/p>/.exec(art)?.[1] || '').split(' · '); const c = collector();
    const model = /^([a-z][\w.-]+):(?!\/\/)(.+)$/i.exec(meta.at(-1)); const at = Date.parse(meta[0]); // (a drive letter is one letter, a provider isn't)
    const folder = meta.slice(Number.isFinite(at) ? 1 : 0, model ? -1 : undefined).join(' · ');
    for (const [, side, sec, event] of art.matchAll(/<section class="msg( user| assistant)?">([\s\S]*?)<\/section>|<div class="event">([\s\S]*?)<\/div>/g)) {
      if (event !== undefined) { c.event(words(event)); continue; }
      const tools = [...sec.matchAll(TOOL)].map(([all, label, args, result]) => { const bad = all.startsWith('<details class="tool tool-bad"'); const called = words(label); return { name: bad ? called.replace(/ \(failed\)$/, '') : called, args: readArgs(unesc(args)), result: words(result), ok: !bad }; });
      if (!side) { c.answer('', '', tools); continue; } // (a result without its call)
      const open = /<div class="bubble"(?: data-md="([^"]*)")?>/.exec(sec); if (!open) continue;
      const inner = sec.slice(open.index + open[0].length).replace(/<\/div>\s*$/, '').split('<details class="tool')[0];
      const files = [...inner.matchAll(/<div class="attach">Attachment: ([\s\S]*?)<\/div>/g)].map((m) => words(m[1]));
      const content = open[1] !== undefined ? unesc(open[1]) : toMarkdown(inner.replace(/<div class="attach">[\s\S]*?<\/div>/g, ''));
      if (side === ' user') c.user(content, files); else c.answer(content, words(/<div class="who">([\s\S]*?)<\/div>/.exec(sec)?.[1] || ''), tools);
    }
    out.push(chat({ title: words(/<h1>([\s\S]*?)<\/h1>/.exec(art)?.[1] || ''), at, model: model ? { provider: model[1], name: model[2] } : null, workspace: folder, messages: c.messages }));
  }
  return out;
}

// A drawn message back as Markdown, for the pages of older versions (newer ones carry the text as it was written).
const VOID = new Set(['br', 'hr', 'img', 'input', 'col']);
function tree(html) {
  const root = { tag: '', cls: '', attr: '', kids: [] }; const open = [root];
  for (const [, end, tag, attr, text] of html.matchAll(/<(\/?)([a-z][a-z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)/gi)) {
    if (text !== undefined) { open.at(-1).kids.push(unesc(text)); continue; }
    const t = tag.toLowerCase();
    if (end) { const at = open.findLastIndex((n) => n.tag === t); if (at > 0) open.length = at; continue; }
    const node = { tag: t, attr, cls: /class="([^"]*)"/.exec(attr)?.[1] || '', kids: [] }; open.at(-1).kids.push(node);
    if (!VOID.has(t) && !attr.endsWith('/')) open.push(node);
  }
  return root;
}
const has = (n, c) => ` ${n.cls} `.includes(` ${c} `);
const flat = (n) => (typeof n === 'string' ? n : n.kids.map(flat).join(''));
const find = (n, ok) => { for (const k of n.kids || []) { if (typeof k === 'string') continue; if (ok(k)) return k; const deep = find(k, ok); if (deep) return deep; } return null; };
const tex = (n) => { const a = find(n, (k) => k.tag === 'annotation'); return a ? flat(a).trim() : flat(n); };
const WRAP = { strong: '**', b: '**', em: '*', i: '*', del: '~~', s: '~~' }; const KEEP = new Set(['u', 'sub', 'sup', 'kbd', 'mark', 'small']);
function line(n) {
  if (typeof n === 'string') return n.replace(/\s*\n\s*/g, ' ');
  const inside = () => n.kids.map(line).join('');
  if (n.tag === 'br') return '\n';
  if (n.tag === 'img') return `![${unesc(/alt="([^"]*)"/.exec(n.attr)?.[1] || '')}](${unesc(/src="([^"]*)"/.exec(n.attr)?.[1] || '')})`;
  if (n.tag === 'code') { const t = flat(n); return t.includes('`') ? `\`\` ${t} \`\`` : `\`${t}\``; }
  if (has(n, 'math-inline') || has(n, 'katex')) return `$${tex(n)}$`;
  if (has(n, 'md-box')) return has(n, 'on') ? '[x] ' : '[ ] ';
  if (has(n, 'md-link')) { const url = n.kids.find((k) => k.tag && has(k, 'md-url')); const label = n.kids.filter((k) => k !== url).map(line).join('').trim(); return url && flat(url) !== label ? `[${label}](${flat(url)})` : label; }
  if (WRAP[n.tag]) { const t = inside(); return t.trim() ? `${WRAP[n.tag]}${t}${WRAP[n.tag]}` : t; }
  if (KEEP.has(n.tag) && !n.cls) return `<${n.tag}>${inside()}</${n.tag}>`;
  return ['svg', 'style', 'script', 'button'].includes(n.tag) ? '' : inside();
}
const BLOCK = new Set(['p', 'div', 'ul', 'ol', 'li', 'pre', 'blockquote', 'table', 'details', 'hr', 'dl', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const quoted = (t) => t.split('\n').map((l) => `> ${l}`.trimEnd()).join('\n');
function blocks(n) {
  const out = []; let run = '';
  const flush = () => { if (run.trim()) out.push(run.trim()); run = ''; };
  for (const k of n.kids) {
    if (typeof k === 'string' || !BLOCK.has(k.tag)) { run += line(k); continue; }
    flush(); const t = block(k); if (t) out.push(t);
  }
  flush(); return out.join('\n\n');
}
function block(n) {
  const head = /^h([1-6])$/.exec(n.tag); if (head) return `${'#'.repeat(head[1])} ${n.kids.map(line).join('').trim()}`;
  if (n.tag === 'p') return n.kids.map(line).join('').trim();
  if (n.tag === 'hr') return '---';
  if (n.tag === 'pre') { const t = flat(n).replace(/\n$/, ''); const fence = '`'.repeat(Math.max(3, ...[...t.matchAll(/`{3,}/g)].map((m) => m[0].length + 1))); return `${fence}${has(n, 'mermaid') ? 'mermaid' : ''}\n${t}\n${fence}`; }
  if (n.tag === 'ul' || n.tag === 'ol') return n.kids.filter((k) => k.tag === 'li').map((li, i) => `${n.tag === 'ol' ? `${i + 1}.` : '-'} ${blocks(li).replace(/\n\n(?=\s*(?:[-*]|\d+\.) )/g, '\n').replace(/\n/g, '\n  ')}`).join('\n');
  if (n.tag === 'blockquote') return quoted(blocks(n));
  if (n.tag === 'table') {
    const rows = []; const walk = (x) => { for (const k of x.kids) if (k.tag === 'tr') rows.push(k.kids.filter((c) => c.tag === 'th' || c.tag === 'td').map((c) => c.kids.map(line).join('').trim().replace(/\|/g, '\\|').replace(/\n/g, '<br>'))); else if (k.tag) walk(k); };
    walk(n); return rows.length ? [rows[0], rows[0].map(() => '---'), ...rows.slice(1)].map((r) => `| ${r.join(' | ')} |`).join('\n') : '';
  }
  if (n.tag === 'dl') return n.kids.filter((k) => k.tag).map((k) => (k.tag === 'dd' ? `: ${line(k).trim()}` : line(k).trim())).join('\n');
  if (has(n, 'math-display')) return `$$\n${tex(n)}\n$$`;
  if (has(n, 'callout')) { const title = find(n, (k) => has(k, 'callout-title')); const body = find(n, (k) => has(k, 'callout-body')); return quoted([`[!note] ${title ? line(title).trim() : ''}`.trim(), body ? blocks(body) : ''].filter(Boolean).join('\n')); }
  if (n.tag === 'details') { const sum = n.kids.find((k) => k.tag === 'summary'); return `<details><summary>${sum ? line(sum).trim() : ''}</summary>\n\n${blocks({ kids: n.kids.filter((k) => k !== sum) })}\n\n</details>`; }
  return blocks(n);
}
export const toMarkdown = (html) => blocks(tree(html));

// ---------------------------------------------------------------- Markdown (/md, and the export's Markdown)
// The page writes its Markdown in the language of the app: [you, attachment, tool, no result] in each. Files say which
// word stands for you (public/chatfile.js); this list is for the ones saved before that.
export const MARKDOWN_WORDS = {
  en: ['You', 'Attachment: {0}', 'Tool: {0}', '(no result)'], id: ['Kamu', 'Lampiran: {0}', 'Alat: {0}', '(tidak ada hasil)'], es: ['Tú', 'Adjunto: {0}', 'Herramienta: {0}', '(sin resultado)'],
  fr: ['Vous', 'Pièce jointe : {0}', 'Outil : {0}', '(aucun résultat)'], de: ['Du', 'Anhang: {0}', 'Werkzeug: {0}', '(kein Ergebnis)'], pt: ['Você', 'Anexo: {0}', 'Ferramenta: {0}', '(sem resultado)'],
  ja: ['あなた', '添付：{0}', 'ツール：{0}', '（結果なし）'], ko: ['나', '첨부: {0}', '도구: {0}', '(결과 없음)'], 'zh-CN': ['你', '附件：{0}', '工具：{0}', '（无结果）'], ru: ['Вы', 'Вложение: {0}', 'Инструмент: {0}', '(нет результата)'],
};
const NO_RESULT = new Set(Object.values(MARKDOWN_WORDS).map((w) => w[3]));
const HEAD = /^# ([^\n]*)\n+_([^\n]*Comedy Harness[^\n]*)_\n/;
// What the page puts after a tool's name is its main argument.
const MAIN_ARG = { run_command: 'command', web_search: 'query', web_fetch: 'url', find_files: 'pattern', search_files: 'pattern', read_file: 'path', write_file: 'path', edit_file: 'path', multi_edit: 'path', list_dir: 'path', delete_file: 'path' };
function readMarkdown(src) {
  const out = [];
  for (const part of src.trim().split(/\n+---\n+(?=# [^\n]*\n+_[^\n]*Comedy Harness[^\n]*_\n)/)) {
    const text = `${part}\n`; const head = HEAD.exec(text); if (!head) continue;
    const mark = readMarkdownMark(text); const lines = text.slice(head[0].length).replace(/<!-- comedy-harness \{.*\} -->\s*$/, '').split('\n');
    const all = Object.values(MARKDOWN_WORDS); const told = mark?.you; const lang = all.find((w) => w[0] === told) || all.find((w) => !told && lines.includes(`## ${w[0]}`)) || all[0];
    const you = `## ${told || lang[0]}`; const names = new Set((mark?.models || modelsIn(lines, you)).map((m) => `## ${m}`));
    const starts = (word) => { const at = word.split('{0}')[0]; const ways = [at, at.replace('：', ': ')]; return (l) => { const w = ways.find((x) => l.startsWith(x)); return w === undefined ? null : l.slice(w.length); }; }; // (Japanese files from before December 2026 have the other colon)
    const fileOf = starts(`- ${lang[1]}`); const toolOf = starts(`<details><summary>${lang[2]}`); const c = collector();
    const notes = new Set((mark?.notes || []).map((n) => `> ${n}`)); let now = null; // { who: null (you) or the model's name, lines, tools }
    const close = () => {
      if (!now) return; const body = now.lines;
      if (now.who === null) { const files = []; while (body.length && (!body.at(-1).trim() || fileOf(body.at(-1)) !== null)) { const f = fileOf(body.pop()); if (f) files.unshift(f); } c.user(body.join('\n'), files); } else c.answer(body.join('\n'), now.who, now.tools);
      now = null;
    };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l === you) { close(); now = { who: null, lines: [], tools: [] }; continue; }
      if (names.has(l)) { close(); now = { who: l.slice(3), lines: [], tools: [] }; continue; }
      const tool = now?.who ? toolOf(l) : null;
      if (tool !== null && l.endsWith('</summary>')) { // to the </details> before the next tool, heading, note or the end
        let end = i + 1; while (end < lines.length && !(lines[end] === '</details>' && (end + 1 >= lines.length || !lines[end + 1].trim()))) end++;
        now.tools.push(readTool(tool.slice(0, -'</summary>'.length), lines.slice(i + 1, end).join('\n').trim())); i = end; continue;
      }
      if (l === '```pgn' && !now?.lines.some((x) => x.trim())) { // a chess board of the chat
        const end = lines.indexOf('```', i + 1); const pgn = lines.slice(i + 1, end < 0 ? undefined : end).join('\n');
        try { const game = { ...chess.readPgn(pgn), id: '' }; close(); c.event('Chess game', { kind: 'chess', chess: game }); i = end < 0 ? lines.length : end; continue; } catch { /* a code block like any other */ }
      }
      if (notes.has(l) || (!now && l.startsWith('> '))) { close(); c.event(l.slice(2)); continue; }
      if (now) now.lines.push(l); else if (l.trim() && c.messages.at(-1)?.role === 'event') c.messages.at(-1).content += `\n${l}`; // (a note of several lines)
    }
    close(); const when = Date.parse(mark?.at || / on (\S+)/.exec(head[2])?.[1] || '');
    out.push(chat({ title: head[1], at: when, messages: c.messages }));
  }
  return out;
}
// The headings that are a model's name, in a file that doesn't say: after each of your messages the first one written
// like a model's name (gemma4:e4b, gpt-5, claude-opus-5), or where no heading is, the first one there.
const LIKE_MODEL = /^(?:Assistant|[\w.-]+(?:[:/][\w.:/-]+)+|(?=[^\d]*\d)[a-z][a-z0-9.]*(?:-[a-z0-9.]+)+)$/i;
function modelsIn(lines, you) {
  const like = new Set(); const first = new Set(); let look = 0; let fence = ''; // look: 1 nothing found yet, 2 a first one, 0 done
  for (const l of lines) {
    const f = /^\s*(`{3,}|~{3,})/.exec(l)?.[1]; if (f) { fence = !fence ? f : l.trim() === fence ? '' : fence; continue; }
    if (l === you) { look = 1; fence = ''; } else if (look && !fence && /^## \S/.test(l)) {
      const n = l.slice(3); if (LIKE_MODEL.test(n)) { like.add(n); look = 0; } else if (look === 1) { first.add(n); look = 2; }
    }
  }
  return [...(like.size ? like : first)];
}
// The export writes a call's arguments and its result as two blocks; the page only the result, after its main argument.
function readTool(label, body) {
  const [, called, rest = ''] = /^(\S+)(?: ([\s\S]*))?$/.exec(unesc(label).trim()) || [, 'tool'];
  const inside = body.replace(/^```\n?/, '').replace(/\n?```$/, ''); const at = inside.indexOf('\n```\n\n```\n');
  if (at >= 0) return { name: called, args: readArgs(inside.slice(0, at)), result: inside.slice(at + '\n```\n\n```\n'.length) };
  return { name: called, args: rest && MAIN_ARG[called] ? { [MAIN_ARG[called]]: rest } : {}, result: inside };
}

// ---------------------------------------------------------------- a reasoning trace (traceJsonl in public/react.js)
function readTrace(src) {
  const rows = src.split('\n').filter((l) => l.trim()); let head;
  try { head = JSON.parse(rows[0]); } catch { return null; }
  if (head?.type !== 'trace') return null;
  const c = collector(); const from = typeof head.model === 'string' ? /^([\w.-]+):(.+)$/.exec(head.model) : null;
  const model = from ? { provider: from[1], name: from[2] } : head.model?.name ? { provider: String(head.model.provider || ''), name: String(head.model.name) } : null; let at = 0;
  if (head.task) c.user(head.task);
  let step = null; // { step, thought, tools, final, error }
  const close = () => { if (step && (step.tools.length || step.final || step.error || step.thought)) c.answer(step.final || '', model?.name, step.tools, { ...(step.thought ? { reasoning: step.thought } : {}), ...(step.error ? { error: step.error } : {}) }); step = null; };
  for (const row of rows.slice(1)) {
    let e; try { e = JSON.parse(row); } catch { continue; } // (a line cut off at the end of the file)
    at = Math.max(at, Number(e.at) || 0);
    if (e.kind === 'note' || e.kind === 'user') { close(); c.event(e.text || '', e.kind === 'user' ? { kind: 'steer' } : {}); continue; }
    if (step && step.step !== e.step) close(); step ||= { step: e.step, thought: '', tools: [], final: '', error: '' };
    if (e.kind === 'thought') step.thought = String(e.text || '');
    else if (e.kind === 'action') step.tools.push({ name: String(e.tool || 'tool'), args: e.args && typeof e.args === 'object' ? e.args : {} });
    else if (e.kind === 'observation') { const t = step.tools.find((x) => x.name === e.tool && x.result === undefined); if (t) { t.result = String(e.text || ''); t.ok = e.ok !== false; } }
    else if (e.kind === 'final') step.final = String(e.text || ''); else if (e.kind === 'error') step.error = String(e.text || '');
  }
  close(); return chat({ title: String(head.task || '').replace(/\s+/g, ' ').slice(0, 80) || 'Reasoning Trace', at, model, messages: c.messages });
}

// ---------------------------------------------------------------- a chess game (public/chess/game.js)
function readGame(src) {
  const game = chess.readPgn(src); const names = chess.pgnTags(src);
  return chat({ title: `${names.White || 'White'} vs. ${names.Black || 'Black'}`, at: game.started || 0, messages: [{ role: 'event', kind: 'chess', content: 'Chess game', chess: { ...game, id: '' } }] });
}
