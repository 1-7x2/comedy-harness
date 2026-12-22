// A document for read_file: its text, or only the pages, slides or sheet that were asked for. A long one is shown up to
// the end of a line and says how to read on; a scanned PDF's pages are read as pictures (lib/pdfpages.js).
import { DOC_TYPES, extractParts, partsText } from './extract.js';
import { countPages, MAX_PAGES, scannedPdf } from './pdfpages.js';

const n = (x) => x.toLocaleString('en-US');
export const isDocument = (name) => DOC_TYPES.includes((/\.([^.\\/]+)$/.exec(String(name))?.[1] || '').toLowerCase());

// "3", 3, "2-5", "1,4-6", "10-" or [1, 2] -> [numbers], within 1..total
export function pageList(v, total) {
  if (v === undefined || v === null || v === '') return null;
  const out = new Set();
  for (const part of (Array.isArray(v) ? v : String(v).split(/[,;]/)).map((x) => String(x).trim()).filter(Boolean)) {
    const m = /^(\d+)\s*(?:(-|–|to|\.\.)\s*(\d+)?)?$/i.exec(part); if (!m) throw new Error(`pages "${part}" is not a page: write one ("3"), a range ("2-5") or several ("1,4-6").`);
    const a = Number(m[1]); const b = m[3] ? Number(m[3]) : m[2] ? total : a; for (let i = Math.max(1, Math.min(a, b)); i <= Math.min(total, Math.max(a, b)); i++) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}
const ranges = (list) => { const out = []; for (const p of list) { const l = out.at(-1); if (l && l[1] === p - 1) l[1] = p; else out.push([p, p]); } return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', '); };

// max: the most characters of text. scan: how scanned pages are read (the checks use a stand-in).
export async function readDocumentText(name, buf, { pages, sheet, offset, limit, max = 58_000, scan = scannedPdf } = {}) {
  const isPdf = buf.subarray(0, 5).toString('latin1') === '%PDF-'; let doc = null;
  try { doc = await extractParts(name, buf); } catch (e) { if (!isPdf) throw e; }
  let text = ''; let head = ''; const only = pages ?? '';
  if (!doc || (isPdf && !doc.parts.some((p) => p.text.trim()))) {
    const total = countPages(buf); const want = pageList(only, total || 1e6);
    if (want && !want.length) throw new Error(`${name} has ${n(total)} page${total === 1 ? '' : 's'}: there is no page ${only}.`);
    const from = want?.[0] || 1; const last = Math.min(want?.at(-1) || from + MAX_PAGES - 1, from + MAX_PAGES - 1);
    const r = await scan(buf, { pictures: 0, maxPages: last - from + 1, ...(from > 1 ? { from } : {}) }); text = r.text;
    if (r.scan.pages > last) text += `\n\n…(${n(r.scan.pages)} pages in all; read on with pages "${last + 1}-${Math.min(r.scan.pages, last + MAX_PAGES)}")`;
  } else {
    const { unit, parts } = doc; let list = null;
    if (unit === 'sheet' && sheet !== undefined && sheet !== null && sheet !== '') {
      const w = String(sheet).trim(); let i = parts.findIndex((p) => p.name.toLowerCase() === w.toLowerCase()); if (i < 0 && /^\d+$/.test(w)) i = Number(w) - 1;
      if (!parts[i]) throw new Error(`No sheet "${w}" in ${name}. Its sheets: ${parts.map((p) => p.name).join(', ')}.`);
      list = [i + 1];
    } else if (unit) {
      list = pageList(only, parts.length); if (list && !list.length) throw new Error(`${name} has ${n(parts.length)} ${unit}${parts.length === 1 ? '' : 's'}: there is no ${unit} ${only}.`);
    }
    text = partsText(doc, list);
    if (unit) head = `${n(parts.length)} ${unit}${parts.length === 1 ? '' : 's'}${unit === 'sheet' ? `: ${parts.map((p) => p.name).join(', ')}` : ''}${list && list.length < parts.length ? `; ${unit} ${ranges(list)} here` : ''}`;
  }
  if (!text.trim()) throw new Error(`No text could be read from ${name}.`);
  // Lines, so a long document can be read on from where it stopped.
  const lines = text.split('\n'); const start = Math.max(1, Math.round(Number(offset)) || 1); const count = Math.max(1, Math.round(Number(limit)) || Infinity); const out = []; let size = 0;
  if (start > lines.length) throw new Error(`This text has ${n(lines.length)} lines: there is nothing at line ${n(start)}.`);
  for (let i = start - 1; i < lines.length && out.length < count; i++) {
    let l = lines[i];
    if (out.length && size + l.length > max) break; if (l.length > max) l = `${l.slice(0, max)} …[line cut at ${n(max)} characters]`;
    out.push(l); size += l.length + 1;
  }
  const to = start - 1 + out.length;
  return { head, text: `${start > 1 ? `(from line ${n(start)})\n` : ''}${out.join('\n')}${to < lines.length ? `\n…(${n(lines.length)} lines of text; this ends at line ${n(to)}, read on with offset ${to + 1}${doc?.unit ? `, or ask for ${doc.unit === 'sheet' ? 'one sheet with sheet' : `some ${doc.unit}s with pages`}` : ''})` : ''}`, all: start === 1 && to === lines.length };
}
