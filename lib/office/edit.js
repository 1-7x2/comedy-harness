// Changes in a Word, Excel or PowerPoint file that is there already (edit_document). Only what is asked for is written:
// the package is opened, the text, cell or slide is changed in its XML, and every other part goes back byte for byte, so
// styles, pictures, comments, macros and charts stay.
import { countsItself, fileFormula, filled } from '../sheetformulas.js';
import { zip, xmlEsc } from '../zip.js';
import { unzip, decodeEntities, relsOf, slideFiles, sheetList, sharedStrings, cellsOf, colNumber, colLetters } from '../extract.js';

const KIND = { docx: 'word', docm: 'word', dotx: 'word', dotm: 'word', xlsx: 'excel', xlsm: 'excel', xltx: 'excel', xltm: 'excel', pptx: 'slides', pptm: 'slides', potx: 'slides', ppsx: 'slides' };
export const editKind = (ext) => { const k = String(ext || '').toLowerCase().replace(/^\./, ''); return Object.hasOwn(KIND, k) ? KIND[k] : ''; };
const UNSAFE_FORMULA = /\||\b(DDE|CALL|REGISTER|EXEC|WEBSERVICE|FILTERXML|RTD|HYPERLINK|INDIRECT)\b|!\s*['"]?cmd/i;
const REL_TAG = /<Relationship\b[^>]*?(?:\/>|>[\s\S]*?<\/Relationship>)/g;
const OVERRIDE_TAG = /<Override\b[^>]*?(?:\/>|>[\s\S]*?<\/Override>)/g;
const attr = (tag, name) => { const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`).exec(tag); return m ? decodeEntities(m[1]) : ''; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------- the package
export function openPackage(buf) {
  const files = unzip(buf); const changed = new Map(); const gone = new Set();
  const p = {
    names: () => [...[...files.keys()].filter((n) => !gone.has(n)), ...[...changed.keys()].filter((n) => !files.has(n))],
    has: (n) => changed.has(n) || (files.has(n) && !gone.has(n)),
    bytes: (n) => (changed.has(n) ? Buffer.from(changed.get(n)) : files.has(n) && !gone.has(n) ? files.get(n)() : undefined),
    read: (n) => (changed.has(n) ? String(changed.get(n)) : files.has(n) && !gone.has(n) ? files.get(n)().toString('utf8') : undefined),
    write(n, data) { gone.delete(n); changed.set(n, data); },
    drop(n) { changed.delete(n); if (files.has(n)) gone.add(n); },
    save: () => zip(p.names().map((n) => ({ name: n, data: changed.has(n) ? changed.get(n) : files.get(n)() }))),
  };
  return p;
}
const relsFile = (part) => { const cut = part.lastIndexOf('/'); return `${part.slice(0, cut + 1)}_rels/${part.slice(cut + 1)}.rels`; };
const TYPES = '[Content_Types].xml';
function dropType(p, part) { const x = p.read(TYPES); if (x) p.write(TYPES, x.replace(OVERRIDE_TAG, (t) => (attr(t, 'PartName') === `/${part}` ? '' : t))); }
function addType(p, part, type) { const x = p.read(TYPES); if (x && type && !x.includes(`PartName="/${part}"`)) p.write(TYPES, x.replace('</Types>', () => `<Override PartName="/${xmlEsc(part)}" ContentType="${xmlEsc(type)}"/></Types>`)); }
const typeOf = (p, part) => { for (const [t] of (p.read(TYPES) || '').matchAll(OVERRIDE_TAG)) if (attr(t, 'PartName') === `/${part}`) return attr(t, 'ContentType'); return ''; };
// Parts nothing points to any more (the pictures of a slide that was taken out, for instance).
function sweep(p) {
  const seen = new Set(); const todo = []; for (const [t] of (p.read('_rels/.rels') || '').matchAll(/<Relationship\b[^>]*>/g)) todo.push(attr(t, 'Target').replace(/^\//, ''));
  while (todo.length) { const n = todo.pop(); if (seen.has(n) || !p.has(n)) continue; seen.add(n); if (p.has(relsFile(n))) todo.push(...relsOf(p.read, n).values()); }
  for (const n of p.names()) if (n !== TYPES && n !== '_rels/.rels' && !/\/$/.test(n) && !n.endsWith('.rels') && !seen.has(n)) { p.drop(n); p.drop(relsFile(n)); dropType(p, n); }
}

// ---------------------------------------------------------------- paragraphs (Word and slides)
const W = { p: 'w:p', t: 'w:t', r: 'w:r', pPr: 'w:pPr', rPr: 'w:rPr', cell: 'w:tc', row: 'w:tr', table: 'w:tbl', holder: 'w:tc', fixed: /<w:(tab|br|cr)\b[^>]*?\/>/g, tag: '<w:t xml:space="preserve">' };
const A = { p: 'a:p', t: 'a:t', r: 'a:r', pPr: 'a:pPr', rPr: 'a:rPr', cell: 'a:tc', row: 'a:tr', table: 'a:tbl', holder: 'p:txBody', fixed: /<a:br\b[^>]*?(?:\/>|>[\s\S]*?<\/a:br>)/g, tag: '<a:t>' };
const MARK = / chN="\d+"/g;

// Every element with this name, nested ones too: { start, end, open: end of its opening tag, close: start of its closing one }.
function elements(xml, tag, from = 0, to = xml.length) {
  const re = new RegExp(`<(/?)${tag}(?=[\\s/>])[^>]*?(/?)>`, 'g'); re.lastIndex = from; const stack = []; const out = []; let m;
  while ((m = re.exec(xml)) && m.index < to) {
    if (m[1]) { const e = stack.pop(); if (e) { e.close = m.index; e.end = re.lastIndex; out.push(e); } } else if (m[2]) out.push({ start: m.index, open: re.lastIndex, close: re.lastIndex, end: re.lastIndex, empty: true }); else stack.push({ start: m.index, open: re.lastIndex });
  }
  return out.sort((a, b) => a.start - b.start);
}
const within = (list, e) => list.filter((x) => x.start < e.start && x.end >= e.end);
// The paragraphs get a number each that stays with them while others come and go. (A text box is written twice, the second
// time for old programs: that copy has no number, but find and replace changes it too.)
function mark(xml, k) {
  const old = elements(xml, 'mc:Fallback'); let n = 0; let out = ''; let at = 0;
  for (const p of elements(xml, k.p)) { if (within(old, p).length) continue; const cut = p.start + 1 + k.p.length; out += `${xml.slice(at, cut)} chN="${++n}"`; at = cut; }
  return out + xml.slice(at);
}
function paragraph(xml, k, n) { const i = xml.indexOf(` chN="${n}"`); return i < 0 ? null : elements(xml, k.p, xml.lastIndexOf('<', i)).find((e) => e.start === xml.lastIndexOf('<', i)) || null; }
// The pieces of text of one paragraph (not of a text box inside it), with tabs and line breaks as pieces of their own.
function pieces(xml, k, e) {
  const nested = elements(xml, k.p, e.open, e.close); const mine = (i) => !nested.some((x) => i >= x.start && i < x.end); const out = [];
  for (const t of elements(xml, k.t, e.open, e.close)) if (mine(t.start) && !t.empty) out.push({ start: t.start, end: t.end, text: decodeEntities(xml.slice(t.open, t.close)) });
  for (const m of xml.slice(e.open, e.close).matchAll(k.fixed)) if (mine(e.open + m.index)) out.push({ start: e.open + m.index, end: e.open + m.index + m[0].length, text: /^<w:tab/.test(m[0]) ? '\t' : '\n', fixed: true });
  return out.sort((a, b) => a.start - b.start);
}
const textOf = (xml, k, e) => pieces(xml, k, e).map((x) => x.text).join('');
// Text as XML in the place of a <t>: a new line inside it becomes a line break.
function textXml(k, text, rPr = '') {
  const lines = String(text).split(/\r\n|\r|\n/).map(xmlEsc);
  if (k === W) return lines.map((l) => `${k.tag}${l.replace(/\t/g, `</w:t><w:tab/>${k.tag}`)}</w:t>`).join('<w:br/>');
  return lines.map((l) => `${k.tag}${l}</a:t>`).join(`</a:r><a:br>${rPr}</a:br><a:r>${rPr}`);
}
const runLook = (xml, k, piece) => { const r = elements(xml, k.r).filter((x) => x.start < piece.start && x.end >= piece.end).pop(); if (!r) return ''; const pr = elements(xml, k.rPr, r.open, r.close)[0]; return pr && pr.start === r.open ? xml.slice(pr.start, pr.end) : ''; };
const splice = (xml, list) => { let s = xml; for (const x of [...list].sort((a, b) => b.start - a.start)) s = s.slice(0, x.start) + x.xml + s.slice(x.end); return s; };
// Quotes, dashes and spaces as a keyboard writes them: Word puts others in by itself.
const simple = (s) => s.replace(/[\u2018\u2019\u201a\u02bc]/g, "'").replace(/[\u201c\u201d\u201e\u00ab\u00bb]/g, '"').replace(/[\u00a0\u202f\u2007]/g, ' ').replace(/[\u2010\u2011\u2013\u2014]/g, '-');
function replaceIn(xml, k, e, find, put) {
  if (!find) return { xml, n: 0 };
  const list = pieces(xml, k, e); const all = list.map((x) => x.text).join(''); let hay = all; let needle = find; if (!hay.includes(needle)) { hay = simple(all); needle = simple(find); }
  if (!needle) return { xml, n: 0 };
  const hits = []; for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) hits.push([i, i + needle.length]); if (!hits.length) return { xml, n: 0 };
  let at = 0; for (const x of list) { x.from = at; at += x.text.length; x.to = at; }
  // The new text goes into the first piece the old one stood in; a tab or line break inside the old text goes with it.
  const good = hits.filter((h) => { h.home = list.find((x) => !x.fixed && x.to > h[0] && x.from < h[1]); return h.home; }); const edits = [];
  for (const x of list) {
    const mine = good.filter(([a, b]) => b > x.from && a < x.to); if (!mine.length) continue; let out = ''; let i = x.from;
    for (const h of mine) { out += all.slice(i, Math.max(x.from, h[0])); if (h.home === x) out += put; i = Math.min(x.to, h[1]); }
    out += all.slice(i, x.to); edits.push({ start: x.start, end: x.end, xml: x.fixed ? '' : textXml(k, out, k === A ? runLook(xml, k, x) : '') });
  }
  return { xml: splice(xml, edits), n: good.length };
}
function newRun(k, look, text) { return `<${k.r}>${look}${textXml(k, text, look)}</${k.r}>`; }
// The whole text of a paragraph: it goes where most of the old text was, so it looks like the paragraph did.
function setText(xml, k, e, text) {
  const list = pieces(xml, k, e); const main = list.filter((x) => !x.fixed).sort((a, b) => b.text.length - a.text.length)[0];
  if (main) return splice(xml, list.map((x) => ({ start: x.start, end: x.end, xml: x === main ? textXml(k, text, k === A ? runLook(xml, k, x) : '') : x.fixed ? '' : `${k.tag}</${k.t}>` })));
  const pr = elements(xml, k.pPr, e.open, e.close)[0]; const look = pr ? /<w:rPr\b[\s\S]*?<\/w:rPr>/.exec(xml.slice(pr.start, pr.end))?.[0] || '' : ''; const run = newRun(k, k === W ? look : '', text);
  if (e.empty) return `${xml.slice(0, e.start)}${xml.slice(e.start, e.end).replace(/\s*\/>$/, '>')}${run}</${k.p}>${xml.slice(e.end)}`;
  const at = pr && pr.start === e.open ? pr.end : e.open; return xml.slice(0, at) + run + xml.slice(at);
}
// A new paragraph that looks like the one it follows (or like another one, named by its number).
function paragraphLike(xml, k, e, text) {
  const pr = elements(xml, k.pPr, e.open, e.close)[0]; const own = pr && pr.start === e.open ? xml.slice(pr.start, pr.end).replace(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g, '') : ''; const main = pieces(xml, k, e).filter((x) => !x.fixed).sort((a, b) => b.text.length - a.text.length)[0];
  return String(text).split(/\n\s*\n/).map((t) => `<${k.p}>${own}${newRun(k, main ? runLook(xml, k, main) : '', t)}</${k.p}>`).join('');
}
function removeParagraph(xml, k, e) {
  const box = within(elements(xml, k === W ? 'w:tc' : '(?:p:txBody|a:txBody)'), e).pop(); const all = box ? elements(xml, k.p, box.open, box.close) : []; const last = box && all.filter((x) => !within(all, x).length).length <= 1;
  if (last || /<w:sectPr\b/.test(xml.slice(e.start, e.end))) return setText(xml, k, e, ''); // (a table cell and a text box keep one, and the end of a section holds its page layout)
  return xml.slice(0, e.start) + xml.slice(e.end);
}
function addRow(xml, k, table, values, where) {
  const tables = elements(xml, k.table); const t = tables[table - 1]; if (!t) throw new Error(tables.length ? `there is no table ${table}${where}: it has ${tables.length}` : `there is no table${where}`);
  const rows = elements(xml, k.row, t.open, t.close).filter((r) => within(tables, r).pop() === t); const last = rows[rows.length - 1]; if (!last) throw new Error(`table ${table} has no rows`);
  let row = xml.slice(last.start, last.end).replace(MARK, '').replace(/ w14:(?:paraId|textId)="[^"]*"/g, ''); const inner = () => { const own = elements(row, k.table); return elements(row, k.cell).filter((c) => !within(own, c).length); };
  const n = inner().length; if (values.length > n) throw new Error(`table ${table} has ${plural(n, 'column')}, and the new row has ${values.length} values`);
  for (let i = n - 1; i >= 0; i--) { const c = inner()[i]; const ps = elements(row, k.p, c.open, c.close); for (let j = ps.length - 1; j >= 0; j--) row = setText(row, k, ps[j], j === 0 ? values[i] ?? '' : ''); }
  return xml.slice(0, last.end) + row + xml.slice(last.end);
}

// One change to a text part (the Word document, or a slide). Returns [xml, what was done].
function changeText(xml, k, c, where) {
  const find = c.find ?? c.old_text; const num = c.paragraph ?? c.after ?? c.insert_after; const text = c.text ?? c.new_text ?? c.value;
  if (typeof c.table !== 'undefined' || Array.isArray(c.row)) { if (!Array.isArray(c.row)) throw new Error('a table takes row: ["first cell", "second cell"]'); return [addRow(xml, k, Number(c.table) || 1, c.row, where), `a row added to table ${Number(c.table) || 1}${where}`]; }
  const n = Number(num); if (!Number.isInteger(n) || n < 0) throw new Error(`"${num}" is not a paragraph number`);
  const isAfter = c.paragraph === undefined; const e = paragraph(xml, k, Math.max(1, n)); if (!e) throw new Error(`there is no paragraph ${n}${where} (or an earlier change took it out). edit_document without changes lists them`);
  if (find !== undefined) { const needle = String(find); if (!needle) throw new Error('find is empty'); const r = replaceIn(xml, k, e, needle, String(c.replace ?? '')); if (!r.n) throw new Error(`"${needle.slice(0, 60)}" is not in paragraph ${n}${where}`); return [r.xml, `paragraph ${n}${where} changed`]; }
  if (c.delete === true) return [removeParagraph(xml, k, e), `paragraph ${n}${where} taken out`];
  if (text === undefined) throw new Error(isAfter ? 'after needs text: the new paragraph' : 'paragraph needs text, find and replace, or delete: true');
  if (!isAfter) return [setText(xml, k, e, text), `paragraph ${n}${where} changed`];
  const like = c.like === undefined ? e : paragraph(xml, k, Number(c.like)); if (!like) throw new Error(`like: there is no paragraph ${c.like}${where}`);
  const add = paragraphLike(xml, k, like, text); const at = n === 0 ? e.start : e.end; return [xml.slice(0, at) + add + xml.slice(at), `a paragraph added ${n === 0 ? 'at the start' : `after paragraph ${n}`}${where}`];
}
// From the last paragraph to the first, so the places before stay right (one that holds a text box is measured again).
function replaceAll(xml, k, find, put) { let s = xml; let n = 0; const list = elements(s, k.p); for (let i = list.length - 1; i >= 0; i--) { const e = n && list[i + 1]?.start < list[i].end ? elements(s, k.p)[i] : list[i]; const r = replaceIn(s, k, e, find, put); s = r.xml; n += r.n; } return [s, n]; }
const wordParts = (p) => ['word/document.xml', ...p.names().filter((n) => /^word\/(header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n))];

function listText(xml, k, { offset = 0, limit = 250 } = {}) {
  const marked = mark(xml, k); const tables = elements(marked, k.table); const rows = elements(marked, k.row); const cells = elements(marked, k.cell); const lines = []; let n = 0; let more = 0;
  for (const e of elements(marked, k.p)) {
    if (!/ chN="/.test(marked.slice(e.start, e.open))) continue; n++; const text = textOf(marked, k, e).replace(/\n/g, ' ⏎ ').trim(); if (!text || n <= offset) continue; if (lines.length >= limit) { more++; continue; }
    const style = k === W ? /<w:pStyle\b[^>]*w:val="([^"]*)"/.exec(marked.slice(e.open, e.close))?.[1] || '' : ''; const t = within(tables, e).pop(); let place = '';
    if (t) { const r = within(rows, e).pop(); const c = within(cells, e).pop(); place = ` (table ${tables.indexOf(t) + 1}, row ${rows.filter((x) => x.start > t.start && x.end < t.end && within(tables, x).pop() === t).indexOf(r) + 1}, cell ${cells.filter((x) => r && x.start > r.start && x.end < r.end && within(rows, x).pop() === r).indexOf(c) + 1})`; }
    lines.push(`${n}${style ? ` [${style}]` : ''}${place} ${text.length > 300 ? `${text.slice(0, 300)}…` : text}`);
  }
  return `${lines.join('\n') || '(no text)'}${more ? `\n…(${more} more paragraphs with text: offset ${lines.length ? Number(/^\d+/.exec(lines[lines.length - 1])[0]) : offset} goes on)` : ''}`;
}

// ---------------------------------------------------------------- slides
const DECK = 'ppt/presentation.xml';
const slideRel = (p, file) => [...relsOf(p.read, DECK)].find(([, f]) => f === file)?.[0];
function dropSlide(p, file) {
  const id = slideRel(p, file); let x = p.read(DECK) || ''; const tag = [...x.matchAll(/<p:sldId\b[^>]*?(?:\/>|>[\s\S]*?<\/p:sldId>)/g)].map((m) => m[0]).find((t) => attr(t, 'r:id') === id); const own = attr(tag || '', 'id');
  if (tag) x = x.replace(tag, '');
  if (own) x = x.replace(/<p14:sldId\b[^>]*?\/>/g, (t) => (attr(t, 'id') === own ? '' : t));
  if (id) x = x.replace(/<p:sld\b[^>]*?\/>/g, (t) => (attr(t, 'r:id') === id ? '' : t));
  if (x) p.write(DECK, x);
  const rels = p.read(relsFile(DECK));
  if (rels && id) p.write(relsFile(DECK), rels.replace(REL_TAG, (t) => (attr(t, 'Id') === id ? '' : t)));
  sweep(p);
}
function moveSlide(p, file, to) {
  const id = slideRel(p, file); const x = p.read(DECK) || ''; const list = [...x.matchAll(/<p:sldId\b[^>]*?(?:\/>|>[\s\S]*?<\/p:sldId>)/g)].map((m) => m[0]); const tag = list.find((t) => attr(t, 'r:id') === id); if (!tag) throw new Error('this slide is missing from the deck list'); const rest = list.filter((t) => t !== tag); rest.splice(to - 1, 0, tag);
  p.write(DECK, x.replace(/(<p:sldIdLst\b[^>]*>)[\s\S]*?(<\/p:sldIdLst>)/, (_, a, b) => a + rest.join('') + b));
}
// A part with everything only it uses; layouts, pictures and films are shared.
function copyPart(p, part, done = new Map()) {
  if (done.has(part)) return done.get(part); const m = /^(.*?)(\d*)(\.[^./]+)$/.exec(part); const base = m ? m[1] : part; const ext = m ? m[3] : ''; let n = 1; while (p.has(`${base}${n}${ext}`)) n++; const to = `${base}${n}${ext}`; done.set(part, to); p.write(to, p.bytes(part)); addType(p, to, typeOf(p, part));
  const rels = p.read(relsFile(part)); if (!rels) return to; const targets = relsOf(p.read, part);
  p.write(relsFile(to), rels.replace(REL_TAG, (t) => {
    const type = attr(t, 'Type').split('/').pop(); if (type === 'notesSlide' || /comments?/i.test(type)) return ''; if (attr(t, 'TargetMode') === 'External' || /^(slideLayout|slideMaster|theme|image|media|video|audio|hyperlink|slide|tags)$/.test(type)) return t;
    const from = targets.get(attr(t, 'Id')); if (!from || !p.has(from)) return t; const made = copyPart(p, from, done); return t.replace(/Target="[^"]*"/, () => `Target="/${xmlEsc(made)}"`);
  }));
  return to;
}
function copySlide(p, file) {
  const x = p.read(DECK) || ''; const id = slideRel(p, file); const rels = p.read(relsFile(DECK)); const tag = [...x.matchAll(/<p:sldId\b[^>]*?(?:\/>|>[\s\S]*?<\/p:sldId>)/g)].map((m) => m[0]).find((t) => attr(t, 'r:id') === id);
  if (!rels || !tag) throw new Error('this slide is missing from the deck list');
  const to = copyPart(p, file); let r = 1; while (rels.includes(`"rId${r}"`)) r++;
  p.write(relsFile(DECK), rels.replace('</Relationships>', () => `<Relationship Id="rId${r}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/${to.split('/').pop()}"/></Relationships>`));
  const next = Math.max(255, ...[...x.matchAll(/<p:sldId\b[^>]*?(?:\/>|>[\s\S]*?<\/p:sldId>)/g)].map(([t]) => Number(attr(t, 'id')) || 0)) + 1; const own = attr(tag, 'id');
  p.write(DECK, x.replace(tag, () => `${tag}<p:sldId id="${next}" r:id="rId${r}"/>`).replace(/<p14:sldId\b[^>]*?\/>/g, (t) => (attr(t, 'id') === own ? `${t}<p14:sldId id="${next}"/>` : t))); return to;
}

// ---------------------------------------------------------------- cells
function openSheet(xml) {
  const m = /<sheetData\b[^>]*?(?:\/>|>([\s\S]*?)<\/sheetData>)/.exec(xml); if (!m) throw new Error('this sheet has no cells (a chart sheet?)'); const rows = new Map(); let last = 0;
  for (const r of (m[1] || '').matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) { const n = Number(attr(r[1], 'r')) || last + 1; last = n; rows.set(n, { attrs: / r="/.test(r[1]) ? r[1] : ` r="${n}"${r[1]}`, inner: r[2] || '' }); }
  return { before: xml.slice(0, m.index), after: xml.slice(m.index + m[0].length), rows };
}
const cellsIn = (row, n) => { row.cells ||= new Map([...cellsOf(`<row r="${n}">${row.inner}</row>`)].map((c) => [c.col, { attrs: c.tag, body: c.body }])); return row.cells; };
const rowXml = (row, n) => { const inner = row.cells ? [...row.cells].sort((a, b) => a[0] - b[0]).map(([c, x]) => `<c r="${colLetters(c)}${n}"${x.attrs.replace(/(?:^|\s)r="[^"]*"/, '').trim() ? ` ${x.attrs.replace(/(?:^|\s)r="[^"]*"/, '').trim()}` : ''}${x.body ? `>${x.body}</c>` : '/>'}`).join('') : row.inner; return `<row${row.attrs}${inner ? `>${inner}</row>` : '/>'}`; };
const sheetXml = (s) => `${s.before}<sheetData>${[...s.rows].sort((a, b) => a[0] - b[0]).map(([n, r]) => rowXml(r, n)).join('')}</sheetData>${s.after}`;
const area = (ref) => {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/i.exec(String(ref || '').trim());
  if (!m) return null;
  const a = colNumber(m[1]); const b = colNumber(m[3] || m[1]); const r1 = Number(m[2]); const r2 = Number(m[4] || m[2]);
  if (a < 1 || b < 1 || r1 < 1 || r2 < 1) return null;
  return { c1: Math.min(a, b), r1: Math.min(r1, r2), c2: Math.max(a, b), r2: Math.max(r1, r2) };
};
const styleNo = (x) => Number(attr(x?.attrs || '', 's')) || 0;
const serial = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (!m) return null;
  const y = +m[1]; const mo = +m[2] - 1; const day = +m[3]; const hh = +(m[4] || 0); const mm = +(m[5] || 0); const ss = +(m[6] || 0);
  const ms = Date.UTC(y, mo, day, hh, mm, ss);
  const d = new Date(ms);
  if (Number.isNaN(ms) || d.getUTCFullYear() !== y || d.getUTCMonth() !== mo || d.getUTCDate() !== day || d.getUTCHours() !== hh || d.getUTCMinutes() !== mm || d.getUTCSeconds() !== ss) return null;
  return ms / 864e5 + 25569;
};

function workbook(p) {
  const sheets = sheetList({ keys: () => p.names(), has: p.has }, p.read); const styles = p.read('xl/styles.xml') || ''; let strings; let raw;
  const xfs = [...(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] || '').matchAll(/<xf\b[^>]*>/g)].map(([t]) => Number(attr(t, 'numFmtId'))); const custom = new Map([...styles.matchAll(/<numFmt\b[^>]*>/g)].map(([t]) => [Number(attr(t, 'numFmtId')), attr(t, 'formatCode').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')]));
  const open = new Map(); let formulaGone = false; const from1904 = /<workbookPr\b[^>]*date1904\s*=\s*"(?:1|true)"/.test(p.read('xl/workbook.xml') || '');
  const isDate = (s) => { const id = xfs[s] ?? 0; return (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || /[yd]|m{3}/i.test((custom.get(id) || '').replace(/general|red/gi, '')); }; const isPercent = (s) => { const id = xfs[s] ?? 0; return id === 9 || id === 10 || (custom.get(id) || '').includes('%'); };
  // "A = Name, B = Price", for a formula that meant another column
  const namesOf = (s) => { for (const [n, r] of [...s.rows].sort((a, b) => a[0] - b[0])) { const t = [...cellsIn(r, n)].map(([c, cell]) => [colLetters(c), wb.text(cell)]).filter(([, x]) => x); if (t.length > 1) return ` The columns: ${t.slice(0, 12).map(([c, x]) => `${c} = ${x.slice(0, 40)}`).join(', ')}.`; } return ''; };
  const wb = {
    sheets,
    sheet(name) {
      if (!sheets.length) throw new Error('this workbook has no sheets');
      const s = name === undefined || name === '' ? sheets[0] : sheets.find((x) => x.name === String(name)) || sheets.find((x) => x.name.toLowerCase() === String(name).trim().toLowerCase()) || (/^\d+$/.test(String(name)) ? sheets[Number(name) - 1] : null); if (!s) throw new Error(`there is no sheet "${name}". The sheets are: ${sheets.map((x) => x.name).join(', ')}`);
      if (!open.has(s.file)) { const o = openSheet(p.read(s.file)); o.name = s.name; o.file = s.file; o.merged = [...o.after.matchAll(/<mergeCell\b[^>]*>/g)].map(([t]) => { const ref = attr(t, 'ref'); const a = area(ref); return a ? { ...a, ref } : null; }).filter(Boolean); o.cols = [...o.before.matchAll(/<col\b[^>]*>/g)].map(([t]) => [Number(attr(t, 'min')), Number(attr(t, 'max')), attr(t, 'style')]); open.set(s.file, o); }
      return open.get(s.file);
    },
    text(cell) { if (!cell) return ''; const t = attr(cell.attrs, 't'); const v = /<v\b[^>]*>([^<]*)<\/v>/.exec(cell.body)?.[1] || ''; if (t === 's') { strings ||= sharedStrings(p.read); return strings[Number(v)] ?? ''; } if (t === 'inlineStr') return [...cell.body.matchAll(/<t\b[^>]*?(?:\/>|>([^<]*)<\/t>)/g)].map((m) => decodeEntities(m[1] || '')).join(''); return null; },
    // The text of a cell with formatting inside it (one bold word), as XML; '' when it is plain.
    rich(cell) { if (attr(cell.attrs, 't') === 'inlineStr') return /<r\b/.test(cell.body) ? cell.body.replace(/^<is>|<\/is>$/g, '') : ''; raw ||= [...(p.read('xl/sharedStrings.xml') || '').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => m[1] || ''); const x = raw[Number(/<v\b[^>]*>([^<]*)<\/v>/.exec(cell.body)?.[1])] || ''; return /<r\b/.test(x) ? x : ''; },
    // look: the style of a cell that is not there yet (the row above, the row or the column has one).
    set(s, col, n, value, look = null) {
      const ref = `${colLetters(col)}${n}`; const box = s.merged.find((m) => col >= m.c1 && col <= m.c2 && n >= m.r1 && n <= m.r2); if (box && (col !== box.c1 || n !== box.r1)) throw new Error(`${ref} is inside the merged cells ${box.ref}: write to ${colLetters(box.c1)}${box.r1}`);
      if (!s.rows.has(n)) s.rows.set(n, { attrs: ` r="${n}"`, inner: '', cells: new Map() }); const row = s.rows.get(n); const cells = cellsIn(row, n); const old = cells.get(col); const f = /<f\b([^>]*?)(?:\/>|>([^<]*)<\/f>)/.exec(old?.body || '');
      if (f && /t="(shared|array|dataTable)"/.test(f[1]) && / ref="/.test(f[1]) && f[2]) { const a = area(attr(f[1], 'ref')); if (a && (a.r2 > a.r1 || a.c2 > a.c1)) throw new Error(`${ref} holds the formula that ${attr(f[1], 'ref')} share, so it can't be changed alone. Write all of ${attr(f[1], 'ref')} anew`); }
      if (f) formulaGone = true; const st = old ? attr(old.attrs, 's') : look !== null ? look : attr(row.attrs, 's') || s.cols.find(([a, b]) => col >= a && col <= b)?.[2] || ''; const base = st && st !== '0' ? ` s="${st}"` : '';
      let t = ''; let body = ''; let v = value; const style = Number(st) || 0;
      if (typeof v === 'string') { const d = isDate(style) ? serial(v.trim()) : null; const pc = isPercent(style) && /^-?\d+(?:\.\d+)?\s*%$/.exec(v.trim()); if (d !== null) v = d - (from1904 ? 1462 : 0); else if (pc) v = Number((parseFloat(v) / 100).toPrecision(12)); else if (xfs[style] !== 49 && /^-?(?:0|[1-9]\d{0,14})(?:\.\d+)?$/.test(v.trim())) v = Number(v); }
      if (v === null || v === undefined || v === '') body = ''; else if (typeof v === 'number' && Number.isFinite(v)) body = `<v>${v}</v>`; else if (typeof v === 'boolean') { t = ' t="b"'; body = `<v>${v ? 1 : 0}</v>`; } else if (typeof v === 'string' && /^=./.test(v)) { if (UNSAFE_FORMULA.test(v)) throw new Error('unsafe external formula is not allowed'); const fExpr = fileFormula(v, { row: n, sheets: sheets.map((x) => x.name) }); if (!fExpr) throw new Error(`Excel can't read the formula "${v.slice(0, 100)}", and then it would not open the file at all. Look at its brackets, its quotes and the number of arguments (English function names, a comma between arguments)`); if (countsItself(fExpr, ref, s.name) && !/<calcPr\b[^>]*\siterate="(?:1|true)"/.test(p.read('xl/workbook.xml') || '')) throw new Error(`"${v.slice(0, 100)}" in ${ref} uses ${ref} itself, so Excel can't work it out.${namesOf(s)}`); body = `<f>${xmlEsc(fExpr)}</f>`; } else { t = ' t="inlineStr"'; body = `<is><t xml:space="preserve">${xmlEsc(String(v).replace(/^'(?==)/, ''))}</t></is>`; }
      cells.set(col, { attrs: `${base}${t}`, body }); row.attrs = row.attrs.replace(/\s+spans="[^"]*"/, ''); s.dirty = true; return ref;
    },
    lastRow(s) { let last = 0; for (const [n, r] of s.rows) if (n > last && [...cellsIn(r, n).values()].some((c) => c.body)) last = n; return last; },
    // A new row under the last one, in the look of the row above it.
    append(s, values) {
      const last = wb.lastRow(s); const n = last + 1; const above = last ? cellsIn(s.rows.get(last), last) : new Map(); const start = last ? Math.min(...[...above].filter(([, c]) => c.body).map(([c]) => c)) : 1;
      const table = p.has(relsFile(s.file)) ? [...relsOf(p.read, s.file).values()].filter((f) => /tables\/[^/]+$/.test(f) && p.has(f)).map((f) => { const xml = p.read(f) || ''; const tag = /<table\b[^>]*>/.exec(xml)?.[0] || ''; return { f, xml, tag, a: area(attr(tag, 'ref')) }; }).find((x) => x.a && x.a.r2 === last) : null;
      const total = (table && Number(attr(table.tag, 'totalsRowCount')) > 0) || [...above.values()].some((c) => /<f\b[^>]*>\s*(?:SUM|SUBTOTAL|AVERAGE|COUNTA?)\s*\(/i.test(c.body)); if (total) throw new Error(`row ${last} of "${s.name}" is a total, so a new row can't simply go under it. Write the total again one row lower first ({ "cell": "A${n}", "value": [[…]] }), then the new row into row ${last}`);
      const first = table ? table.a.c1 : start; values.forEach((v, i) => wb.set(s, first + i, n, v, attr(above.get(first + i)?.attrs || '', 's')));
      if (table && first + values.length - 1 <= table.a.c2) { const ref = `${colLetters(table.a.c1)}${table.a.r1}:${colLetters(table.a.c2)}`; p.write(table.f, table.xml.replaceAll(`ref="${ref}${last}"`, `ref="${ref}${n}"`)); } return n;
    },
    save() {
      for (const s of open.values()) {
        if (!s.dirty) continue;
        const used = [...s.rows].flatMap(([n, r]) => (r.cells ? [...r.cells.keys()].map((c) => [c, n]) : [])); const d = /<dimension\b[^>]*ref="([^"]*)"[^>]*?\/>/.exec(s.before); const a = d && area(d[1]);
        if (a && used.length) { for (const [c, n] of used) { a.c1 = Math.min(a.c1, c); a.c2 = Math.max(a.c2, c); a.r1 = Math.min(a.r1, n); a.r2 = Math.max(a.r2, n); } s.before = s.before.replace(d[0], () => d[0].replace(d[1], () => `${colLetters(a.c1)}${a.r1}:${colLetters(a.c2)}${a.r2}`)); }
        p.write(s.file, sheetXml(s));
      }
      let x = p.read('xl/workbook.xml') || ''; // Excel works every formula out again when it opens the file.
      if (/<calcPr\b/.test(x)) x = x.replace(/<calcPr\b([^>]*?)(\/>|>)/, (_, a, end) => `<calcPr${a.replace(/\s*fullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${end}`); else for (const end of ['</definedNames>', '</externalReferences>', '</functionGroups>', '</sheets>']) if (x.includes(end)) { x = x.replace(end, `${end}<calcPr fullCalcOnLoad="1"/>`); break; }
      if (x) p.write('xl/workbook.xml', x);
      if (formulaGone && p.has('xl/calcChain.xml')) { p.drop('xl/calcChain.xml'); dropType(p, 'xl/calcChain.xml'); const r = 'xl/_rels/workbook.xml.rels'; const rels = p.read(r); if (rels) p.write(r, rels.replace(REL_TAG, (t) => (/calcChain/.test(attr(t, 'Type')) ? '' : t))); }
    },
  };
  return wb;
}

function changeCells(wb, c) {
  if (c.find !== undefined && c.cell === undefined) {
    const find = String(c.find); const put = String(c.replace ?? ''); let n = 0; const names = c.sheet === undefined ? wb.sheets.map((s) => s.name) : [c.sheet]; if (!find) throw new Error('find is empty');
    for (const name of names) { let s; try { s = wb.sheet(name); } catch (e) { if (c.sheet !== undefined) throw e; continue; } for (const [r, row] of s.rows) for (const cell of cellsIn(row, r).values()) { if (/<f\b/.test(cell.body)) continue; const t = wb.text(cell); if (t === null || !t.includes(find)) continue; n += t.split(find).length - 1; const rich = wb.rich(cell); let one = 0; const parts = rich && rich.replace(/<t\b[^>]*>([^<]*)<\/t>/g, (m, x) => { const y = decodeEntities(x); one += y.split(find).length - 1; return `<t xml:space="preserve">${xmlEsc(y.split(find).join(put))}</t>`; }); const next = t.split(find).join(put); s.dirty = true; cell.attrs = `${attr(cell.attrs, 's') ? ` s="${attr(cell.attrs, 's')}"` : ''} t="inlineStr"`; cell.body = rich && one === t.split(find).length - 1 ? `<is>${parts}</is>` : `<is><t xml:space="preserve">${xmlEsc(next)}</t></is>`; } }
    if (!n) throw new Error(`"${find.slice(0, 60)}" is in no cell${c.sheet === undefined ? '' : ` of "${c.sheet}"`} (numbers and formulas are changed with cell and value)`); return `"${find.slice(0, 40)}" replaced in ${plural(n, 'place')}`;
  }
  const s = wb.sheet(c.sheet);
  if (Array.isArray(c.row) || Array.isArray(c.rows)) { const rows = c.rows || [c.row]; const at = rows.map((r) => wb.append(s, Array.isArray(r) ? r : [r])); return `${s.name}: row${at.length === 1 ? '' : 's'} ${at[0]}${at.length > 1 ? `–${at[at.length - 1]}` : ''} added`; }
  const a = area(c.cell ?? c.range); if (!a) throw new Error(`"${c.cell ?? c.range ?? ''}" is not a cell like B3`); if (a.r2 > 1048576 || a.c2 > 16384) throw new Error(`${c.cell} is outside a sheet`); let v = c.value ?? c.values ?? c.text; if (c.formula !== undefined) v = `=${String(c.formula).replace(/^=/, '')}`; if (v === undefined) throw new Error(`${c.cell ?? c.range} needs value (a number, a text, "=A1*2", or "" to empty it)`);
  const grid = Array.isArray(v) ? (Array.isArray(v[0]) ? v : [v]) : null;
  if (grid) {
    let last = '';
    grid.forEach((r, i) => (Array.isArray(r) ? r : [r]).forEach((x, j) => {
      if (a.r1 + i > 1048576 || a.c1 + j > 16384) throw new Error(`${c.cell ?? c.range} grid extends outside a sheet`);
      last = wb.set(s, a.c1 + j, a.r1 + i, x);
    }));
    if (!last) throw new Error(`${c.cell ?? c.range} value is an empty grid`);
    return `${s.name}!${colLetters(a.c1)}${a.r1}:${last} written`;
  }
  for (let r = a.r1; r <= a.r2; r++) for (let col = a.c1; col <= a.c2; col++) wb.set(s, col, r, typeof v === 'string' && /^=./.test(v) ? filled(v, r - a.r1, col - a.c1) : v); return `${s.name}!${c.cell ?? c.range} ${v === '' || v === null ? 'emptied' : `= ${String(v).slice(0, 60)}`}`;
}

// ---------------------------------------------------------------- the two ways in
// What can be changed, with the numbers edit_document takes.
export function listDocument(ext, buf, { slide, offset, limit } = {}) {
  const kind = editKind(ext); if (!kind) throw new Error(`unsupported document format: ${ext}`); const p = openPackage(buf); const from = Math.max(0, Number(offset) || 0); const max = Math.min(1000, Math.max(1, Number(limit) || 250));
  if (kind === 'word') { const x = p.read('word/document.xml'); if (!x) throw new Error('This Word file has no document body.'); return `Paragraphs (number, [style], text):\n${listText(x, W, { offset: from, limit: max })}`; }
  if (kind === 'excel') { const wb = workbook(p); return `Sheets:\n${wb.sheets.map((s, i) => { let a = null; try { const o = wb.sheet(s.name); a = wb.lastRow(o); } catch { /* a chart sheet */ } return `${i + 1}. ${s.name}${a === null ? ' (no cells)' : `: used to row ${a}`}`; }).join('\n')}\nread_file with sheet shows the cells with their letters and numbers.`; }
  const files = slideFiles({ keys: () => p.names(), has: p.has }, p.read); const one = Number(slide) || 0; if (one && !files[one - 1]) throw new Error(`There is no slide ${one}: the file has ${files.length}.`);
  return files.map((f, i) => (one && one !== i + 1 ? '' : `Slide ${i + 1}:\n${listText(p.read(f), A, { offset: one ? from : 0, limit: one ? max : 60 }).replace(/^/gm, '  ')}`)).filter(Boolean).join('\n');
}

// All of the changes, in their order, or none: an error names the change that does not fit. Paragraph and slide numbers
// are those of the file as it was, whatever the changes before did.
export function changeDocument(ext, buf, changes) {
  const kind = editKind(ext); if (!kind) throw new Error(`unsupported document format: ${ext}`); if (!Array.isArray(changes)) throw new Error('changes must be an array'); const p = openPackage(buf); const done = []; let k = null; const files = kind === 'word' ? ['word/document.xml'] : kind === 'slides' ? slideFiles({ keys: () => p.names(), has: p.has }, p.read) : [];
  if (kind === 'word' && !p.has('word/document.xml')) throw new Error('This Word file has no document body.'); const wb = kind === 'excel' ? workbook(p) : null; if (!wb) { k = kind === 'word' ? W : A; for (const f of files) p.write(f, mark(p.read(f), k)); } const taken = new Set(); let liveSlides = files.length;
  changes.forEach((c, i) => {
    try {
      if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Error('it is not an object');
      if (wb) { done.push(changeCells(wb, c)); return; }
      const loose = c.find !== undefined && c.paragraph === undefined; let file = files[0]; let where = '';
      if (kind === 'slides' && !(loose && c.slide === undefined)) { const n = Number(c.slide); if (!Number.isInteger(n) || !files[n - 1]) throw new Error(`${c.slide === undefined ? 'slide is missing' : `there is no slide ${c.slide}`}: the file has ${plural(files.length, 'slide')}`); file = files[n - 1]; where = ` on slide ${n}`; if (taken.has(file)) throw new Error(`slide ${n} was taken out by an earlier change`); }
      if (kind === 'slides' && c.paragraph === undefined && c.after === undefined && !loose) {
        const n = Number(c.slide); if (c.delete === true) { if (liveSlides < 2) throw new Error('the last slide can\'t be taken out'); taken.add(file); liveSlides--; dropSlide(p, file); done.push(`slide ${n} taken out`); return; }
        if (c.move_to !== undefined) { const to = Number(c.move_to); if (!Number.isInteger(to) || to < 1 || to > liveSlides) throw new Error(`move_to is a place from 1 to ${liveSlides}`); moveSlide(p, file, to); done.push(`slide ${n} moved to place ${to}`); return; } if (c.copy === true) { const made = copySlide(p, file); liveSlides++; p.write(made, p.read(made).replace(MARK, '')); done.push(`slide ${n} copied: the copy comes right after it`); return; }
      }
      if (loose) { const find = String(c.find); if (!find) throw new Error('find is empty'); let n = 0; for (const f of kind === 'word' ? wordParts(p) : c.slide === undefined ? files.filter((x) => !taken.has(x)) : [file]) { const [x, m] = replaceAll(p.read(f), k, find, String(c.replace ?? '')); if (m) { p.write(f, x); n += m; } } if (!n) throw new Error(`"${find.slice(0, 60)}" is not in the text${where}. It has to stand in one paragraph, as it is written there`); done.push(`"${find.slice(0, 40)}" replaced in ${plural(n, 'place')}${where}`); return; }
      const [x, what] = changeText(p.read(file), k, c, where); p.write(file, x); done.push(what);
    } catch (e) { throw new Error(`Change ${i + 1} of ${changes.length} does not fit (nothing was changed): ${e.message}.`); }
  });
  if (wb) wb.save(); else for (const f of files) if (p.has(f)) p.write(f, p.read(f).replace(MARK, '')); const signed = p.names().some((n) => /^_xmlsignatures\//.test(n));
  return { buffer: p.save(), done, notes: [...(wb ? ['Formulas are worked out again when the file is opened.'] : []), ...(signed ? ['The file had a digital signature, which a changed file no longer fits.'] : [])] };
}
