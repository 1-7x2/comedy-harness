// Text extraction for document attachments and read_file, using only Node built-ins.
// PDF: the text of each page in order (lib/pdftext.js; not scans, lib/pdfpages.js reads those).
// Word, PowerPoint, Excel and the LibreOffice formats: a tiny ZIP reader and their XML. A table row stays one line, and
// a sheet keeps its columns, its name and the number of each row.
import zlib from 'node:zlib';
import { pdfParts } from './pdftext.js';

export const DOC_TYPES = ['pdf', 'docx', 'pptx', 'xlsx', 'odt', 'odp', 'ods'];

// A document in its own parts: { unit: 'page' | 'slide' | 'sheet' | '', parts: [{ name, text }] }
export async function extractParts(name, buf) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf' || buf.subarray(0, 5).toString('latin1') === '%PDF-') return pdfParts(buf);
  if (DOC_TYPES.includes(ext)) return officeParts(buf, ext);
  throw new Error(`Don't know how to read .${ext} files`);
}
const HEAD = { page: (p, i) => `--- Page ${i} ---`, slide: (p, i) => `--- Slide ${i} ---`, sheet: (p, i, n) => `--- Sheet "${p.name}" (${i} of ${n}${p.range ? `, ${p.range}` : ''}) ---` };
// Its text, with a line in front of each part; `only` picks parts by their number.
export function partsText({ unit, parts }, only = null) {
  const list = parts.map((p, i) => ({ p, i: i + 1 })).filter((x) => !only || only.includes(x.i));
  if (!unit || (unit === 'page' && parts.length === 1)) return list.map((x) => x.p.text).join('\n\n').trim();
  return list.map((x) => `${HEAD[unit](x.p, x.i, parts.length)}\n${x.p.text}`).join('\n\n').trim();
}
export async function extractText(name, buf) { return partsText(await extractParts(name, buf)); }

// ------------------------------------------------------------------ ZIP
export function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a valid ZIP-based document');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let k = 0; k < count; k++) {
    if (off + 46 > buf.length) throw new Error('Not a valid ZIP-based document');
    if (buf.readUInt32LE(off) !== 0x02014b50) break;
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const nlen = buf.readUInt16LE(off + 28), xlen = buf.readUInt16LE(off + 30), clen = buf.readUInt16LE(off + 32);
    const local = buf.readUInt32LE(off + 42);
    if (off + 46 + nlen + xlen + clen > buf.length) throw new Error('Not a valid ZIP-based document');
    const name = buf.subarray(off + 46, off + 46 + nlen).toString('utf8').replace(/\\/g, '/');
    files.set(name, () => {
      if (local + 30 > buf.length) throw new Error('Not a valid ZIP-based document');
      const ln = buf.readUInt16LE(local + 26), lx = buf.readUInt16LE(local + 28);
      const start = local + 30 + ln + lx;
      if (start + csize > buf.length) throw new Error('Not a valid ZIP-based document');
      const data = buf.subarray(start, start + csize);
      return method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: 64 * 1024 * 1024 }) : data;
    });
    off += 46 + nlen + xlen + clen;
  }
  return files;
}

const safeCodePoint = (raw, n) => (Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : raw);
export const decodeEntities = (s) => (s.includes('&') ? s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (m, d) => safeCodePoint(m, Number(d))).replace(/&#x([0-9a-f]+);/gi, (m, h) => safeCodePoint(m, parseInt(h, 16))).replace(/&amp;/g, '&') : s);
const attr = (tag, name) => { const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag); return m ? decodeEntities(m[1] ?? m[2]) : ''; };

// ------------------------------------------------------------------ running text with tables
// One pass over the XML: a paragraph ends a line, a table row becomes "| a | b |". text: the tags whose text counts
// (null: all text inside a paragraph, as in the LibreOffice formats).
function flowText(xml, { para, row, cell, text, tab, br, space }) {
  const stack = [{ out: '' }]; let inPara = 0; let open = '';
  const top = () => stack[stack.length - 1];
  const re = /<(\/?)([A-Za-z][\w:.-]*)([^>]*?)(\/?)>([^<]*)/g; let m;
  while ((m = re.exec(xml))) {
    const [, close, tag, attrs, self, after] = m;
    if (para.includes(tag)) { if (close || self) { top().out += '\n'; if (close) inPara--; } else inPara++; }
    else if (tag === row && !self) { if (!close) stack.push({ out: '', cells: [] }); else if (stack.length > 1 && top().cells) { const r = stack.pop(); if (r.cells.some(Boolean)) top().out += `| ${r.cells.join(' | ')} |\n`; } }
    else if (tag === cell && !self) { if (!close) stack.push({ out: '' }); else if (stack.length > 1) { const c = stack.pop(); const t = c.out.trim().replace(/\n+/g, ' / '); if (top().cells) top().cells.push(t); else top().out += t; } }
    else if (tag === tab) top().out += '\t';
    else if (tag === br) top().out += '\n';
    else if (tag === space) top().out += ' '.repeat(Math.min(200, Number(attr(attrs, 'text:c')) || 1));
    if (text) { open = !close && !self && text.includes(tag) ? tag : close && tag === open ? '' : open; if (open && after) top().out += decodeEntities(after); } else if (inPara > 0 && after) top().out += decodeEntities(after);
  }
  while (stack.length > 1) { const x = stack.pop(); top().out += x.out; }
  return stack[0].out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const WORD = { para: ['w:p'], row: 'w:tr', cell: 'w:tc', text: ['w:t', 'm:t'], tab: 'w:tab', br: 'w:br' };
const SLIDE = { para: ['a:p'], row: 'a:tr', cell: 'a:tc', text: ['a:t', 'm:t'], tab: 'a:tab', br: 'a:br' };
const OPEN = { para: ['text:p', 'text:h'], row: 'table:table-row', cell: 'table:table-cell', text: null, tab: 'text:tab', br: 'text:line-break', space: 'text:s' };

function officeParts(buf, ext) {
  const files = unzip(buf);
  const read = (n) => files.get(n)?.().toString('utf8');
  if (ext === 'docx') {
    const xml = read('word/document.xml');
    if (!xml) throw new Error('This Word file has no document body.');
    return { unit: '', parts: [{ name: '', text: flowText(xml, WORD) }] };
  }
  if (ext === 'odt') return { unit: '', parts: [{ name: '', text: flowText(read('content.xml') || '', OPEN) }] };
  if (ext === 'odp') {
    const pages = (read('content.xml') || '').split(/<draw:page(?=[\s>/])/).slice(1);
    return { unit: 'slide', parts: pages.map((x) => ({ name: attr(x.slice(0, x.indexOf('>')), 'draw:name'), text: flowText(x.slice(x.indexOf('>') + 1), OPEN) })) };
  }
  if (ext === 'pptx') return { unit: 'slide', parts: slideFiles(files, read).map((s) => ({ name: s, text: flowText(read(s) || '', SLIDE) })) };
  if (ext === 'xlsx') return { unit: 'sheet', parts: excelSheets(files, read) };
  if (ext === 'ods') return { unit: 'sheet', parts: openSheets(read('content.xml') || '') };
  throw new Error('Unsupported document');
}

// The files a package names, in its own order (slides and sheets are numbered as they were made, not as they stand).
export function relsOf(read, part) {
  const cut = part.lastIndexOf('/'); const dir = part.slice(0, cut);
  const xml = read(`${dir}/_rels/${part.slice(cut + 1)}.rels`) || '';
  const out = new Map();
  for (const [t] of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    if (/^external$/i.test(attr(t, 'TargetMode'))) continue;
    const id = attr(t, 'Id'); const to = attr(t, 'Target');
    if (!id || !to) continue;
    try { out.set(id, to.startsWith('/') ? to.slice(1) : new URL(to, `http://x/${dir}/`).pathname.slice(1)); } catch { /* malformed target */ }
  }
  return out;
}
export function slideFiles(files, read) {
  const rels = relsOf(read, 'ppt/presentation.xml');
  const listed = [...(read('ppt/presentation.xml') || '').matchAll(/<p:sldId\b[^>]*>/g)].map(([t]) => rels.get(attr(t, 'r:id'))).filter((f) => f && files.has(f));
  if (listed.length) return listed;
  return [...files.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
}

// ------------------------------------------------------------------ sheets
export const colNumber = (letters) => [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
export const colLetters = (n) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const MAX_ROWS = 100_000; const MAX_COLS = 512;
// rows: Map(row number -> Map(column number -> text)). Empty rows are left out; the numbers show the gap.
function sheetText(rows, formulas) {
  let cols = 0; let last = 0;
  for (const [r, cells] of rows) for (const [c, v] of cells) if (v !== '') { cols = Math.max(cols, c); last = Math.max(last, r); }
  if (!cols) return { text: '(empty)', range: '' };
  cols = Math.min(cols, MAX_COLS);
  const lines = [`\t${Array.from({ length: cols }, (_, i) => colLetters(i + 1)).join('\t')}`];
  for (const [r, cells] of [...rows].sort((a, b) => a[0] - b[0])) {
    const line = Array.from({ length: cols }, (_, i) => String(cells.get(i + 1) ?? '').replace(/[\t\r\n]+/g, ' '));
    if (line.some(Boolean)) lines.push(`${r}\t${line.join('\t')}`.replace(/\t+$/, ''));
  }
  if (formulas.length) lines.push(`Formulas: ${formulas.slice(0, 20).map(([ref, f]) => `${ref} =${f}`).join('; ')}${formulas.length > 20 ? `; and ${formulas.length - 20} more` : ''}`);
  return { text: lines.join('\n'), range: `A1:${colLetters(cols)}${last}` };
}

const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
// What each cell style shows its number as: 'date', 'percent' or ''.
function numberKinds(styles) {
  const custom = new Map([...styles.matchAll(/<numFmt\b[^>]*>/g)].map(([t]) => [Number(attr(t, 'numFmtId')), attr(t, 'formatCode')]));
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] || '';
  return [...xfs.matchAll(/<xf\b[^>]*>/g)].map(([t]) => {
    const id = Number(attr(t, 'numFmtId')); const code = (custom.get(id) || '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
    if (DATE_IDS.has(id) || /[ydh]|m{3}|s/i.test(code.replace(/general|e[+-]/gi, ''))) return 'date';
    return id === 9 || id === 10 || code.includes('%') ? 'percent' : '';
  });
}
export function excelDate(n, from1904 = false) {
  const days = Number(n) + (from1904 ? 1462 : 0); if (!Number.isFinite(days) || days < 0 || days > 2_958_465) return String(n);
  const d = new Date(Math.round((days - (days >= 60 ? 25569 : 25568)) * 86400) * 1000); const iso = d.toISOString();
  if (days < 1) return iso.slice(11, 19); // only a time
  return Number.isInteger(days) ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ');
}
export function sheetList(files, read) {
  const rels = relsOf(read, 'xl/workbook.xml');
  const listed = [...(read('xl/workbook.xml') || '').matchAll(/<sheet\b[^>]*>/g)].map(([t]) => ({ name: attr(t, 'name'), file: rels.get(attr(t, 'r:id')) })).filter((s) => s.file && files.has(s.file));
  if (listed.length) return listed;
  return [...files.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0])).map((file, i) => ({ name: `Sheet${i + 1}`, file }));
}
const runsText = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*?(?:\/>|>([^<]*)<\/t>)/g)].map((m) => decodeEntities(m[1] || '')).join('');
export function sharedStrings(read) { return [...(read('xl/sharedStrings.xml') || '').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => runsText(m[1] || '')); }
// Every cell of a sheet's XML: { ref, row, col, tag, body } (an empty one, <c r="B2" s="4"/>, has no body).
export function* cellsOf(xml) {
  const re = /<row\b([^>]*?)(\/?)>|<c\b([^>]*?)(\/?)>/g; let m; let row = 0; let col = 0;
  while ((m = re.exec(xml))) {
    if (m[1] !== undefined) { row = Number(attr(m[1], 'r')) || row + 1; col = 0; continue; }
    const ref = attr(m[3], 'r'); const at = /^([A-Z]+)(\d+)$/i.exec(ref); if (at) { col = colNumber(at[1]); row = Number(at[2]); } else col++;
    let body = ''; const start = m.index; let end = re.lastIndex;
    if (!m[4]) { const close = xml.indexOf('</c>', end); if (close < 0) return; body = xml.slice(end, close); end = close + 4; re.lastIndex = end; }
    yield { ref: ref || `${colLetters(col)}${row}`, row, col, tag: m[3], body, start, end };
  }
}
function excelSheets(files, read) {
  const shared = sharedStrings(read); const kinds = numberKinds(read('xl/styles.xml') || ''); const from1904 = /<workbookPr\b[^>]*date1904\s*=\s*"(?:1|true)"/.test(read('xl/workbook.xml') || '');
  return sheetList(files, read).map(({ name, file }) => {
    const rows = new Map(); const formulas = [];
    for (const c of cellsOf(read(file))) {
      if (rows.size >= MAX_ROWS) break;
      const type = attr(c.tag, 't'); const v = decodeEntities(/<v\b[^>]*>([^<]*)<\/v>/.exec(c.body)?.[1] || '');
      const f = /<f\b[^>]*?(?:\/>|>([^<]*)<\/f>)/.exec(c.body); if (f?.[1]) formulas.push([c.ref, decodeEntities(f[1])]);
      let text = v;
      if (type === 's') text = shared[Number(v)] ?? ''; else if (type === 'inlineStr') text = runsText(c.body); else if (type === 'b') text = v === '1' ? 'TRUE' : 'FALSE';
      else if (v !== '' && !type.replace('n', '')) { const kind = kinds[Number(attr(c.tag, 's')) || 0]; if (kind === 'date') text = excelDate(v, from1904); else if (kind === 'percent') text = `${Number((Number(v) * 100).toFixed(6))}%`; else if (/\d{5}|e/i.test(v)) text = String(Number(Number(v).toPrecision(15))); }
      if (text === '' && f?.[1]) text = `=${decodeEntities(f[1])}`; // never worked out yet (the app's own files): the formula itself
      if (text === '') continue;
      if (!rows.has(c.row)) rows.set(c.row, new Map());
      rows.get(c.row).set(c.col, text);
    }
    return { name, ...sheetText(rows, formulas) };
  });
}

// LibreOffice sheets: repeated cells and rows are written once with a count (the empty rest of a sheet too).
function openSheets(xml) {
  return xml.split(/<table:table(?=[\s>])/).slice(1).map((part) => {
    const head = part.slice(0, part.indexOf('>')); const rows = new Map(); const formulas = []; let row = 0;
    for (const m of part.matchAll(/<table:table-row(?=[\s>/])([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-row>)/g)) {
      const times = Number(attr(m[1], 'table:number-rows-repeated')) || 1; const cells = new Map(); let col = 0;
      for (const c of (m[2] || '').matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
        const n = Number(attr(c[1], 'table:number-columns-repeated')) || 1;
        const text = flowText(c[2] || '', OPEN).replace(/\n+/g, ' / ') || attr(c[1], 'office:value') || attr(c[1], 'office:date-value');
        const f = attr(c[1], 'table:formula'); if (f) formulas.push([`${colLetters(col + 1)}${row + 1}`, f.replace(/^(?:of|oooc|msoxl):?=/, '').replace(/\[\.([A-Z]+\d+)(?::\.([A-Z]+\d+))?\]/g, (_, a, b) => (b ? `${a}:${b}` : a))]);
        if (text) for (let k = 1; k <= Math.min(n, MAX_COLS); k++) cells.set(col + k, text);
        col += n;
      }
      if (cells.size) for (let k = 1; k <= Math.min(times, 1000) && rows.size < MAX_ROWS; k++) rows.set(row + k, new Map(cells));
      row += times;
    }
    return { name: attr(head, 'table:name'), ...sheetText(rows, formulas) };
  });
}
