// Word document builder: turns a title plus Markdown-style content into a formatted .docx file.
// Node built-ins only. Supports headings, paragraphs, bold / italic / code / links, bulleted and numbered
// lists (two levels), tables (with column alignment), quotes and callouts, code blocks, rules, page breaks, a cover page,
// a contents list, a memo / letter header, and a footer with page numbers.
import { zip, xmlEsc } from '../zip.js';
import { mix } from './pptx.js';
import { docLang, specText, labels, langTag, eaFont, longDate, WIDE } from './lang.js';
// The formatting a chat message knows (public/markdown.js), read the same way: crossed out, underlined, marked, small,
// raised and low text, footnotes and aligned table columns too.
import { parseInline, flattenRuns, extractFootnotes, parseTableSeparator, splitTableRow } from '../mdformat.js';

const hex = (c) => String(c || '000000').replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6);
const style = (id, name, o) => ({ id, name, body: 'Calibri', head: 'Calibri', size: 11, accent: 'D81B4A', text: '1F1F1F', muted: '666666', lineH: 1.15, ...o });
export const DOC_STYLES = {
  modern: style('modern', 'Modern', { body: 'Segoe UI', head: 'Segoe UI Semibold', size: 10.5, accent: 'D81B4A' }),
  classic: style('classic', 'Classic', { body: 'Georgia', head: 'Georgia', size: 11, accent: '7C2D12', lineH: 1.25 }),
  business: style('business', 'Business', { body: 'Calibri', head: 'Calibri', size: 11, accent: '1D4ED8' }),
  academic: style('academic', 'Academic', { body: 'Times New Roman', head: 'Times New Roman', size: 12, accent: '111111', lineH: 1.5 }),
  minimal: style('minimal', 'Minimal', { body: 'Segoe UI', head: 'Segoe UI', size: 10.5, accent: '111111', muted: '777777' }),
  friendly: style('friendly', 'Friendly', { body: 'Trebuchet MS', head: 'Trebuchet MS', size: 11, accent: '0E7490' }),
  technical: style('technical', 'Technical', { body: 'Segoe UI', head: 'Consolas', size: 10.5, accent: '15803D' }),
  executive: style('executive', 'Executive', { body: 'Segoe UI', head: 'Georgia', size: 10.5, accent: '1E3A5F', muted: '55637A', lineH: 1.22, headerBand: true }),
  editorial: style('editorial', 'Editorial', { body: 'Cambria', head: 'Georgia', size: 11, accent: '9F1239', muted: '6B5B60', lineH: 1.3, kicker: true }),
  slate: style('slate', 'Slate', { body: 'Segoe UI', head: 'Segoe UI Semibold', size: 10, accent: '334155', muted: '64748B', lineH: 1.18, metaBar: true }),
};
const TYPE_STYLE = {
  report: 'modern', proposal: 'business', memo: 'business', letter: 'classic', essay: 'academic', paper: 'academic', article: 'modern', resume: 'minimal', cv: 'minimal', notes: 'friendly', guide: 'technical', manual: 'technical', readme: 'technical',
  brief: 'executive', whitepaper: 'executive', summary: 'executive', editorial: 'editorial', newsletter: 'editorial', case_study: 'editorial', sop: 'slate', spec: 'slate', minutes: 'slate', plan: 'slate', runbook: 'slate',
};
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
export function pickDocStyle(requested, type, accent) {
  const key = String(requested || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  const tkey = String(type || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  const st = own(DOC_STYLES, key) || own(DOC_STYLES, own(TYPE_STYLE, tkey)) || DOC_STYLES.modern;
  return /^#?[0-9a-f]{6}$/i.test(String(accent || '')) ? { ...st, accent: hex(accent) } : st;
}

// ------------------------------------------------------------------ Markdown -> blocks
function parseBlocks(md) {
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  const out = []; let i = 0;
  const isRow = (l) => /^\s*\|.*\|\s*$/.test(l);
  const cells = splitTableRow; // (a \| in a cell is a |, not the next cell)
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = line.match(/^\s*(```|~~~)\s*(\S*)/);
    if (fence) {
      const code = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i++]);
      i++; out.push({ type: 'code', lines: code }); continue;
    }
    const h = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) { out.push({ type: 'heading', level: Math.min(h[1].length, 3), text: h[2] }); i++; continue; }
    if (/^\s*(\\pagebreak|<pagebreak\s*\/?>|={3,})\s*$/i.test(line)) { out.push({ type: 'pagebreak' }); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push({ type: 'rule' }); i++; continue; }
    if (isRow(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(lines[i + 1])) {
      const rows = [cells(line)]; const align = parseTableSeparator(lines[i + 1], rows[0].length) || []; i += 2;
      while (i < lines.length && isRow(lines[i])) rows.push(cells(lines[i++]));
      out.push({ type: 'table', rows, align }); continue;
    }
    if (/^\s*>/.test(line)) {
      const q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      const text = q.join(' ').trim();
      const call = text.match(/^\*\*([^*]{2,24}?):?\*\*:?\s*(.*)$/) || text.match(/^\[!(\w+)\]\s*(.*)$/);
      out.push(call ? { type: 'callout', label: call[1], text: call[2] } : { type: 'quote', text }); continue;
    }
    const li = line.match(/^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/);
    if (li) {
      const items = []; const ordered = /\d/.test(li[2]);
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/);
        if (m) { items.push({ level: m[1].replace(/\t/g, '  ').length >= 2 ? 1 : 0, text: m[3].replace(/^\[( |x|X)\]\s*/, (_, c) => (c === ' ' ? '☐ ' : '☑ ')) }); i++; continue; }
        if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) { items.at(-1).text += ` ${lines[i].trim()}`; i++; continue; }
        break;
      }
      out.push({ type: 'list', ordered, items }); continue;
    }
    const para = [line.trim()]; i++;
    while (i < lines.length && lines[i].trim() && !/^\s*(#{1,6}\s|>|```|~~~|\||[-*+•]\s|\d{1,3}[.)]\s)/.test(lines[i]) && !/^\s*([-*_])(\s*\1){2,}\s*$/.test(lines[i])) para.push(lines[i++].trim());
    out.push({ type: 'para', text: para.join(' ') });
  }
  return out;
}

// ------------------------------------------------------------------ runs
// o.notes: the document's footnotes ({ ids, ref(id) -> its number }); a reference becomes a raised number.
function runs(text, st, o = {}) {
  const parts = flattenRuns(parseInline(String(text ?? ''), { footnotes: o.notes?.ids }), {}, { showLinkUrl: true });
  return parts.map((r) => {
    if (r.br) return '<w:r><w:br/></w:r>';
    if (r.footnote) { const n = o.notes?.ref(r.footnote); if (!n) return ''; r = { text: String(n), sup: true, link: true }; }
    const t = r.text; const b = o.bold || r.bold; const i = o.italic || r.italic; const code = !!r.code; const link = !!r.link;
    const color = link ? st.accent : o.color;
    const size = r.small ? (o.size || st.size) * 0.85 : o.size;
    const rpr = `${code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : o.font ? `<w:rFonts w:ascii="${xmlEsc(o.font)}" w:hAnsi="${xmlEsc(o.font)}" w:cs="${xmlEsc(o.font)}"/>` : ''}${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${o.caps ? '<w:caps/>' : ''}${r.strike ? '<w:strike/>' : ''}${color ? `<w:color w:val="${hex(color)}"/>` : ''}${o.spacing ? `<w:spacing w:val="${o.spacing}"/>` : ''}${size ? `<w:sz w:val="${Math.round(size * 2)}"/><w:szCs w:val="${Math.round(size * 2)}"/>` : ''}${r.mark ? '<w:highlight w:val="yellow"/>' : ''}${r.underline ? '<w:u w:val="single"/>' : ''}${code ? `<w:shd w:val="clear" w:color="auto" w:fill="${mix(st.accent, 'FFFFFF', 0.9)}"/>` : ''}${r.sup || o.sup ? '<w:vertAlign w:val="superscript"/>' : r.sub ? '<w:vertAlign w:val="subscript"/>' : ''}`;
    return `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${xmlEsc(t)}</w:t></w:r>`;
  }).join('');
}
const para = (inner, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;
const field = (instr, st) => `<w:r><w:rPr><w:color w:val="${st.muted}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:color w:val="${st.muted}"/><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:rPr><w:color w:val="${st.muted}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:color w:val="${st.muted}"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
const border = (side, color, size = 8, space = 4) => `<w:${side} w:val="single" w:sz="${size}" w:space="${space}" w:color="${hex(color)}"/>`;

function tableXml(rows, st, align = [], notes = null) {
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const width = Math.floor(9360 / cols);
  const light = mix(st.accent, 'FFFFFF', 0.93); const line = mix(st.accent, 'FFFFFF', 0.7);
  const dataRows = rows.slice(1);
  const numeric = Array.from({ length: cols }, (_, c) => dataRows.length > 0 && dataRows.some((r) => r[c]) && dataRows.every((r) => !r[c] || /^[-+$€£¥₹(]?\s*[\d.,]+\s*%?\)?\s*\S{0,4}$/.test(r[c])));
  const body = rows.map((r, ri) => `<w:tr>${ri === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${Array.from({ length: cols }, (_, c) => {
    const head = ri === 0;
    const fill = head ? st.accent : ri % 2 === 0 ? light : null;
    return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${para(runs(r[c] ?? '', st, head ? { bold: true, color: 'FFFFFF', notes } : { notes }), `<w:spacing w:before="60" w:after="60"/><w:jc w:val="${align[c] || (numeric[c] ? 'right' : 'left')}"/>`)}</w:tc>`;
  }).join('')}</w:tr>`).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => border(s, line, 4, 0)).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(cols)}</w:tblGrid>${body}</w:tbl>${para('', '<w:spacing w:after="80"/>')}`;
}

// ------------------------------------------------------------------ build
// spec: { title, subtitle, author, date, type, style, accent, cover, toc, content (Markdown), sections [{ heading, content }],
//         summary [..], to, from, subject (memo / letter header) }
export function buildDocx(spec = {}) {
  const st = pickDocStyle(spec.style, spec.type, spec.accent);
  const type = String(spec.type || 'report').toLowerCase().trim().replace(/[\s-]+/g, '_');
  // The words the builder writes itself (cover tag, "Contents", "Page 1 of 3", the date) follow the document's language.
  const lang = docLang(spec.language ?? spec.lang, specText(spec)); const L = labels(lang); const tag = langTag(lang);
  const upper = (t) => String(t).toLocaleUpperCase(tag);
  const title = String(spec.title || L.types.document).replace(/[*#`]/g, '').trim();
  let md = String(spec.content ?? spec.markdown ?? spec.body ?? '');
  for (const s of Array.isArray(spec.sections) ? spec.sections : []) {
    if (!s || typeof s !== 'object') continue;
    const body = Array.isArray(s.content) ? s.content.join('\n\n') : String(s.content ?? s.body ?? s.text ?? '');
    const pts = Array.isArray(s.bullets) ? `\n\n${s.bullets.map((b) => `- ${b}`).join('\n')}` : '';
    md += `\n\n${s.heading || s.title ? `${'#'.repeat(Math.min(Math.max(Number(s.level) || 1, 1), 3))} ${s.heading || s.title}\n\n` : ''}${body}${pts}`;
  }
  // Footnotes ([^1] in the text, "[^1]: …" on a line of its own): raised numbers in the order they are first used,
  // and their texts under a heading at the end, as a chat message shows them.
  const fn = extractFootnotes(md);
  const noteOrder = [];
  const notes = { ids: fn.footnotes, ref: (id) => { if (!fn.footnotes.has(id)) return 0; if (!noteOrder.includes(id)) noteOrder.push(id); return noteOrder.indexOf(id) + 1; } };
  let blocks = parseBlocks(fn.body);
  // A leading "# Title" that repeats the document title is dropped (the title is drawn separately).
  if (blocks[0]?.type === 'heading' && blocks[0].text.replace(/[*_`]/g, '').trim().toLowerCase() === title.toLowerCase()) blocks = blocks.slice(1);
  const headings = blocks.filter((b) => b.type === 'heading' && b.level <= 2);
  const letterish = ['letter', 'memo'].includes(type);
  const cover = spec.cover ?? (!letterish && !['resume', 'cv', 'notes', 'brief', 'editorial', 'newsletter', 'case_study', 'sop', 'spec', 'minutes', 'runbook'].includes(type) && blocks.length > 14);
  const toc = spec.toc ?? (cover && headings.length >= 4);
  const date = String(spec.date || longDate(lang));
  const body = []; const nums = []; // one numbering instance per numbered list, so each restarts at 1
  const light = mix(st.accent, 'FFFFFF', 0.92);
  const summary = (Array.isArray(spec.summary) ? spec.summary : spec.summary ? [spec.summary] : []).map(String).filter(Boolean);

  const typeLabel = own(L.types, type) || type;
  if (cover) {
    body.push(para('', '<w:spacing w:before="2600"/>'));
    body.push(para(runs(upper(typeLabel), st, { bold: true, color: st.accent, size: 10, spacing: 60 }), '<w:spacing w:after="160"/>'));
    body.push(para(runs(title, st, { bold: true, size: 34, font: st.head, color: st.text }), `<w:pBdr>${border('left', st.accent, 36, 14)}</w:pBdr><w:spacing w:after="200" w:line="240" w:lineRule="auto"/>`));
    if (spec.subtitle) body.push(para(runs(spec.subtitle, st, { size: 15, color: st.muted }), '<w:spacing w:after="600"/>'));
    body.push(para(runs([spec.author, date].filter(Boolean).join('   ·   '), st, { size: 10.5, color: st.muted })));
    if (summary.length) {
      body.push(para('', '<w:spacing w:before="900"/>'));
      body.push(para(runs(upper(L.summary), st, { bold: true, color: st.accent, size: 9, spacing: 40 }), `<w:shd w:val="clear" w:color="auto" w:fill="${light}"/><w:spacing w:before="0" w:after="0"/><w:ind w:left="200" w:right="200"/>`));
      summary.forEach((t) => body.push(para(runs(t, st), `<w:shd w:val="clear" w:color="auto" w:fill="${light}"/><w:spacing w:before="60" w:after="60"/><w:ind w:left="200" w:right="200"/>`)));
    }
    body.push(para('<w:r><w:br w:type="page"/></w:r>'));
  } else if (letterish) {
    if (type === 'memo') body.push(para(runs(upper(L.memo), st, { bold: true, size: 26, font: st.head, color: st.accent, spacing: 80 }), '<w:spacing w:after="200"/>'));
    const rows = [[L.to, spec.to], [L.from, spec.from ?? spec.author], [L.date, date], [L.subject, spec.subject ?? (type === 'memo' ? title : '')]].filter(([, v]) => v);
    if (type === 'letter') { if (spec.from ?? spec.author) body.push(para(runs(spec.from ?? spec.author, st, { bold: true }))); body.push(para(runs(date, st, { color: st.muted }), '<w:spacing w:after="240"/>')); if (spec.to) body.push(para(runs(spec.to, st), '<w:spacing w:after="240"/>')); if (spec.subject) body.push(para(runs(`${L.re} ${spec.subject}`, st, { bold: true }), '<w:spacing w:after="240"/>')); }
    else { rows.forEach(([k, v]) => body.push(para(`${runs(`${k}:`, st, { bold: true, color: st.muted })}<w:r><w:tab/></w:r>${runs(v, st)}`, '<w:tabs><w:tab w:val="left" w:pos="1440"/></w:tabs><w:spacing w:after="40"/>'))); body.push(para('', `<w:pBdr>${border('bottom', st.accent, 12, 1)}</w:pBdr><w:spacing w:after="240"/>`)); }
  } else if (st.headerBand) {
    const band = `<w:pBdr>${border('left', st.accent, 30, 12)}</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${light}"/><w:ind w:left="160" w:right="160"/>`;
    const meta = [spec.author, spec.date || date].filter(Boolean).join('   ·   ');
    body.push(para(runs(upper(typeLabel), st, { bold: true, color: st.accent, size: 9, spacing: 60 }), `${band}<w:spacing w:before="80" w:after="40"/>`));
    body.push(para(runs(title, st, { bold: true, size: 24, font: st.head, color: st.text }), `${band}<w:spacing w:before="0" w:after="${spec.subtitle ? 60 : 80}" w:line="240" w:lineRule="auto"/>`));
    if (spec.subtitle) body.push(para(runs(spec.subtitle, st, { size: 12, color: st.muted }), `${band}<w:spacing w:before="0" w:after="80"/>`));
    body.push(para(runs(meta, st, { size: 9.5, color: st.muted }), `${band}<w:spacing w:before="0" w:after="240"/>`));
    if (summary.length) {
      body.push(para(runs(upper(L.summary), st, { bold: true, color: st.accent, size: 9, spacing: 40 }), '<w:spacing w:before="40" w:after="40"/><w:keepNext/>'));
      summary.forEach((t, idx) => body.push(para(runs(t, st, { color: st.text }), `<w:spacing w:before="0" w:after="${idx === summary.length - 1 ? 200 : 60}"/>`)));
    }
  } else if (st.kicker) {
    body.push(para(runs(upper(typeLabel), st, { bold: true, color: st.accent, size: 9.5, spacing: 80 }), '<w:spacing w:after="80"/>'));
    body.push(para(runs(title, st, { bold: true, size: 28, font: st.head, color: st.text }), `<w:spacing w:after="${spec.subtitle ? 80 : 120}" w:line="240" w:lineRule="auto"/>`));
    if (spec.subtitle) body.push(para(runs(spec.subtitle, st, { italic: true, size: 13.5, color: st.muted }), '<w:spacing w:after="120"/>'));
    const meta = [spec.author, spec.date || date].filter(Boolean).join('   ·   ');
    body.push(para(meta ? runs(meta, st, { size: 9.5, color: st.muted }) : '', `<w:pBdr>${border('bottom', st.accent, 14, 8)}</w:pBdr><w:spacing w:after="280"/>`));
  } else if (st.metaBar) {
    body.push(para(runs(upper(typeLabel), st, { bold: true, color: st.accent, size: 9, spacing: 60 }), '<w:spacing w:after="60"/>'));
    body.push(para(runs(title, st, { bold: true, size: 24, font: st.head, color: st.text }), `<w:spacing w:after="${spec.subtitle ? 40 : 120}" w:line="240" w:lineRule="auto"/>`));
    if (spec.subtitle) body.push(para(runs(spec.subtitle, st, { size: 11.5, color: st.muted }), '<w:spacing w:after="140"/>'));
    const rows = [[L.to, spec.to], [L.from, spec.from ?? spec.author], [L.date, spec.date || date], [L.subject, spec.subject]].filter(([, v]) => v);
    if (rows.length) {
      rows.forEach(([k, v], idx) => body.push(para(`${runs(`${k}:`, st, { bold: true, color: st.accent, size: 9.5 })}<w:r><w:tab/></w:r>${runs(v, st, { size: 9.5 })}`, `<w:shd w:val="clear" w:color="auto" w:fill="${light}"/><w:ind w:left="140" w:right="140"/><w:tabs><w:tab w:val="left" w:pos="1440"/></w:tabs><w:spacing w:before="${idx ? 0 : 60}" w:after="${idx === rows.length - 1 ? 60 : 30}"/>`)));
    }
    body.push(para('', `<w:pBdr>${border('bottom', st.accent, 12, 2)}</w:pBdr><w:spacing w:after="220"/>`));
  } else {
    body.push(para(runs(title, st, { bold: true, size: 26, font: st.head }), `<w:spacing w:after="${spec.subtitle ? 60 : 120}" w:line="240" w:lineRule="auto"/>`));
    if (spec.subtitle) body.push(para(runs(spec.subtitle, st, { size: 13, color: st.muted }), '<w:spacing w:after="120"/>'));
    const meta = [spec.author, spec.date].filter(Boolean).join('   ·   ');
    body.push(para(meta ? runs(meta, st, { size: 9.5, color: st.muted }) : '', `<w:pBdr>${border('bottom', st.accent, 12, 6)}</w:pBdr><w:spacing w:after="280"/>`));
  }
  if (toc) {
    body.push(para(runs(L.contents, st, { bold: true, size: 16, font: st.head, color: st.accent }), '<w:spacing w:after="160"/>'));
    headings.forEach((h) => body.push(para(runs(h.text.replace(/[*_`]/g, ''), st, { bold: h.level === 1, color: h.level === 1 ? st.text : st.muted }), `<w:spacing w:after="60"/><w:ind w:left="${(h.level - 1) * 360}"/>`)));
    body.push(para('<w:r><w:br w:type="page"/></w:r>'));
  }
  for (const b of blocks) {
    if (b.type === 'heading') body.push(para(runs(b.text, st, { notes }), `<w:pStyle w:val="Heading${b.level}"/>`));
    else if (b.type === 'para') body.push(para(runs(b.text, st, { notes })));
    else if (b.type === 'pagebreak') body.push(para('<w:r><w:br w:type="page"/></w:r>'));
    else if (b.type === 'rule') body.push(para('', `<w:pBdr>${border('bottom', mix(st.accent, 'FFFFFF', 0.6), 6, 1)}</w:pBdr><w:spacing w:before="120" w:after="200"/>`));
    else if (b.type === 'quote') body.push(para(runs(b.text, st, { italic: true, color: st.muted, notes }), `<w:pBdr>${border('left', st.accent, 18, 10)}</w:pBdr><w:spacing w:before="120" w:after="200"/><w:ind w:left="360" w:right="360"/>`));
    else if (b.type === 'callout') {
      const p = `<w:pBdr>${border('left', st.accent, 24, 8)}</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${light}"/><w:ind w:left="200" w:right="200"/>`;
      body.push(para(runs(b.label.toUpperCase(), st, { bold: true, color: st.accent, size: 9, spacing: 30 }), `${p}<w:spacing w:before="160" w:after="0"/><w:keepNext/>`));
      body.push(para(runs(b.text, st, { notes }), `${p}<w:spacing w:before="40" w:after="200"/>`));
    } else if (b.type === 'code') {
      b.lines.forEach((l, i) => body.push(para(`<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${xmlEsc(l || ' ')}</w:t></w:r>`, `<w:shd w:val="clear" w:color="auto" w:fill="F3F3F3"/><w:spacing w:before="${i ? 0 : 120}" w:after="${i === b.lines.length - 1 ? 200 : 0}" w:line="240" w:lineRule="auto"/><w:ind w:left="200" w:right="200"/>`)));
    } else if (b.type === 'list') {
      let numId = 1;
      if (b.ordered) { numId = 2 + nums.length; nums.push(numId); }
      b.items.forEach((it) => body.push(para(runs(it.text, st, { notes }), `<w:numPr><w:ilvl w:val="${it.level}"/><w:numId w:val="${numId}"/></w:numPr><w:spacing w:after="60"/><w:contextualSpacing/>`)));
      body.push(para('', '<w:spacing w:after="60" w:line="120" w:lineRule="exact"/>'));
    } else if (b.type === 'table') body.push(tableXml(b.rows, st, b.align, notes));
  }
  if (noteOrder.length) { // the footnotes' texts, numbered as they were raised (a note may name another: it joins the end)
    body.push(para(runs(L.types.notes, st, { bold: true, color: st.accent, size: 10 }), `<w:pBdr>${border('top', mix(st.accent, 'FFFFFF', 0.6), 6, 8)}</w:pBdr><w:spacing w:before="360" w:after="80"/><w:keepNext/>`));
    for (let k = 0; k < noteOrder.length; k++) body.push(para(`${runs(`${k + 1}`, st, { color: st.accent, size: 9, sup: true })}<w:r><w:t xml:space="preserve"> </w:t></w:r>${runs(fn.footnotes.get(noteOrder[k]), st, { size: 9, color: st.muted, notes })}`, '<w:spacing w:after="40"/>'));
  }
  if (type === 'letter' && (spec.from ?? spec.author) && !/sincerely|regards|yours|hormat (saya|kami)|salam|atentamente|saludos|cordialement|freundlichen grüßen|atenciosamente|с уважением|敬具|よろしく|드림|올림|此致|敬上/i.test(md.slice(-300))) { body.push(para(runs(L.sincerely, st), '<w:spacing w:before="360" w:after="480"/>')); body.push(para(runs(spec.from ?? spec.author, st, { bold: true }))); }

  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const sz = Math.round(st.size * 2); const line = Math.round(st.lineH * 240);
  const hStyle = (n, size, extra = '') => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${n === 1 ? 400 : n === 2 ? 300 : 220}" w:after="${n === 1 ? 140 : 100}" w:line="240" w:lineRule="auto"/>${extra}<w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:rFonts w:ascii="${xmlEsc(st.head)}" w:hAnsi="${xmlEsc(st.head)}" w:cs="${xmlEsc(st.head)}"/><w:b/><w:color w:val="${n === 3 ? st.text : st.accent}"/><w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/></w:rPr></w:style>`;
  const lvl = (i, fmt, text, left) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="320"/></w:pPr>${fmt === 'bullet' ? `<w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:hint="default"/><w:color w:val="${st.accent}"/></w:rPr>` : `<w:rPr><w:b/><w:color w:val="${st.accent}"/></w:rPr>`}</w:lvl>`;
  const footer = `${XML}<w:ftr ${W}><w:p><w:pPr><w:pBdr>${border('top', 'DDDDDD', 4, 6)}</w:pBdr><w:tabs><w:tab w:val="right" w:pos="9360"/></w:tabs></w:pPr><w:r><w:rPr><w:color w:val="${st.muted}"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${xmlEsc(title.slice(0, 70))}</w:t></w:r><w:r><w:tab/></w:r>${L.page.split(/(\{[01]\})/).filter(Boolean).map((p) => (p === '{0}' ? field('PAGE', st) : p === '{1}' ? field('NUMPAGES', st) : `<w:r><w:rPr><w:color w:val="${st.muted}"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${xmlEsc(p)}</w:t></w:r>`)).join('')}</w:p></w:ftr>`;
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const files = [
    { name: '[Content_Types].xml', data: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: 'docProps/core.xml', data: `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEsc(title)}</dc:title><dc:creator>${xmlEsc(spec.author || 'Comedy Harness')}</dc:creator><dc:language>${tag}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>` },
    { name: 'word/_rels/document.xml.rels', data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="${REL}/footer" Target="footer1.xml"/></Relationships>` },
    { name: 'word/document.xml', data: `${XML}<w:document ${W}><w:body>${body.join('')}<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>${cover ? '<w:titlePg/>' : ''}</w:sectPr></w:body></w:document>` },
    { name: 'word/styles.xml', data: `${XML}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${xmlEsc(st.body)}" w:hAnsi="${xmlEsc(st.body)}" w:cs="${xmlEsc(st.body)}" w:eastAsia="${xmlEsc(eaFont(lang) || st.body)}"/><w:color w:val="${st.text}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="${tag}"${eaFont(lang) ? ` w:eastAsia="${tag}"` : ''}/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="${line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${hStyle(1, Math.round(st.size * 1.7), `<w:pBdr>${border('bottom', mix(st.accent, 'FFFFFF', 0.7), 6, 4)}</w:pBdr>`)}${hStyle(2, Math.round(st.size * 1.35))}${hStyle(3, Math.round(st.size * 1.12))}</w:styles>` },
    { name: 'word/numbering.xml', data: `${XML}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${lvl(0, 'bullet', '•', 560)}${lvl(1, 'bullet', '–', 1000)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${lvl(0, 'decimal', '%1.', 560)}${lvl(1, 'lowerLetter', '%2.', 1000)}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${nums.map((id) => `<w:num w:numId="${id}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride><w:lvlOverride w:ilvl="1"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>` },
    { name: 'word/footer1.xml', data: footer },
  ];
  const plainText = md.replace(/[#*_`>|-]/g, ' ');
  const wide = (plainText.match(new RegExp(WIDE.source, 'g')) || []).length;
  const words = plainText.replace(new RegExp(WIDE.source, 'g'), ' ').split(/\s+/).filter(Boolean).length + wide;
  return { buffer: zip(files), title, style: st.name, words, language: lang, headings: headings.map((h) => h.text.replace(/[*_`]/g, '')) };
}

export const DOC_GUIDE = `content is Markdown: # / ## / ### headings, paragraphs, **bold**, *italic*, \`code\`, ~~crossed out~~, ++underlined++, ==marked==, <small>small</small>, H~2~O and x^2^, footnotes ([^1] in the text and a line "[^1]: the note"), - bullet lists, 1. numbered lists, | tables | (a separator line like |:--|--:| aligns the columns), > quotes, > **Note:** callouts, \`\`\` code blocks, --- rules, and a line with only === for a page break.
type: report | proposal | memo | letter | essay | article | resume | notes | guide | brief | editorial | case_study | newsletter | sop | spec | minutes (memo, letter, sop, spec and minutes also take to, from, subject).
style: ${Object.keys(DOC_STYLES).join(' | ')} (leave it out to have one picked for the type). cover and toc are true / false (picked automatically when left out).`;
