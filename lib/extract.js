// Text extraction for document attachments using only Node built-ins.
// PDF: best-effort content-stream text (works for most text PDFs, not scans).
// DOCX / PPTX / XLSX / ODT: tiny ZIP reader + XML text.
import zlib from 'node:zlib';

export async function extractText(name, buf) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf' || buf.subarray(0, 5).toString('latin1') === '%PDF-') return pdfText(buf);
  if (['docx', 'pptx', 'xlsx', 'odt', 'odp'].includes(ext)) return officeText(buf, ext);
  throw new Error(`Don't know how to read .${ext} files`);
}

// ------------------------------------------------------------------ PDF
function pdfText(buf) {
  const src = buf.toString('latin1');
  const re = /<<((?:[^<>]|<<(?:[^<>]|<<[^<>]*>>)*>>|<[^<>]*>)*)>>\s*stream\r?\n/g;
  const pages = [];
  let m;
  while ((m = re.exec(src))) {
    const dict = m[1];
    const start = m.index + m[0].length;
    const end = src.indexOf('endstream', start);
    if (end < 0) break;
    re.lastIndex = end;
    if (/\/Subtype\s*\/Image|\/DCTDecode|\/JPXDecode|\/CCITTFax/.test(dict)) continue;
    let data = buf.subarray(start, end);
    if (/\/FlateDecode/.test(dict)) {
      try { data = zlib.inflateSync(data); }
      catch { try { data = zlib.inflateSync(data, { finishFlush: zlib.constants.Z_SYNC_FLUSH }); } catch { continue; } }
    } else if (/\/Filter/.test(dict)) continue;
    const content = data.toString('latin1');
    if (!/\bBT\b/.test(content) || !/\bET\b/.test(content)) continue;
    const text = parseContent(content).trim();
    if (text) pages.push(text);
  }
  const out = pages.join('\n\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!out) throw new Error('No extractable text in this PDF (it may be scanned images or use unusual fonts).');
  return out;
}

function parseContent(c) {
  let out = '';
  let pending = [];
  let i = 0;
  const n = c.length;
  const flush = () => { out += pending.join(''); pending = []; };
  while (i < n) {
    const ch = c[i];
    if (ch === '%') { while (i < n && c[i] !== '\n' && c[i] !== '\r') i++; continue; }
    if (ch === '(') { const [s, j] = readLiteral(c, i); pending.push(s); i = j; continue; }
    if (ch === '<' && c[i + 1] !== '<') { const j = c.indexOf('>', i); pending.push(decodeHex(c.slice(i + 1, j))); i = j + 1; continue; }
    if (ch === '[') {
      i++;
      while (i < n && c[i] !== ']') {
        if (c[i] === '(') { const [s, j] = readLiteral(c, i); pending.push(s); i = j; }
        else if (c[i] === '<') { const j = c.indexOf('>', i); pending.push(decodeHex(c.slice(i + 1, j))); i = j + 1; }
        else if (/[-\d.]/.test(c[i])) { const mm = /^-?\d*\.?\d+/.exec(c.slice(i, i + 20)); if (mm) { if (Number(mm[0]) < -200) pending.push(' '); i += mm[0].length; } else i++; }
        else i++;
      }
      i++; continue;
    }
    if (/[A-Za-z'"*]/.test(ch)) {
      let j = i; while (j < n && /[A-Za-z'"*0-9]/.test(c[j])) j++;
      const op = c.slice(i, j);
      if (op === 'Tj' || op === 'TJ') flush();
      else if (op === "'" || op === '"') { out += '\n'; flush(); }
      else if (op === 'T*' || op === 'ET') { pending = []; out += '\n'; }
      else if (op === 'Td' || op === 'TD') { pending = []; const nums = out.length; if (nums) out += /\n$/.test(out) ? '' : ' '; }
      else if (op === 'Tm') { pending = []; if (out && !/\n$/.test(out)) out += '\n'; }
      else pending = [];
      i = j; continue;
    }
    i++;
  }
  return out;
}

function readLiteral(c, i) {
  let depth = 0, s = '', j = i;
  for (; j < c.length; j++) {
    const ch = c[j];
    if (ch === '\\') {
      const nx = c[++j];
      const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
      if (nx in map) s += map[nx];
      else if (/[0-7]/.test(nx)) { let oct = nx; while (oct.length < 3 && /[0-7]/.test(c[j + 1])) oct += c[++j]; s += String.fromCharCode(parseInt(oct, 8)); }
      else if (nx === '\r' || nx === '\n') { if (nx === '\r' && c[j + 1] === '\n') j++; }
      else s += nx;
      continue;
    }
    if (ch === '(') { if (depth++ > 0) s += ch; continue; }
    if (ch === ')') { if (--depth === 0) return [decodePdfString(s), j + 1]; s += ch; continue; }
    s += ch;
  }
  return [decodePdfString(s), j];
}

function decodeHex(h) {
  h = h.replace(/\s+/g, '');
  if (h.length % 2) h += '0';
  const bytes = Buffer.from(h, 'hex');
  return decodePdfString(bytes.toString('latin1'));
}

function decodePdfString(s) {
  // UTF-16BE (with BOM, or looks like 2-byte text): decode; otherwise Latin-1.
  if (s.length >= 2 && s.charCodeAt(0) === 0xfe && s.charCodeAt(1) === 0xff) return Buffer.from(s.slice(2), 'latin1').swap16().toString('utf16le');
  if (s.length >= 4 && s.length % 2 === 0) {
    let zeros = 0;
    for (let k = 0; k < s.length; k += 2) if (s.charCodeAt(k) === 0) zeros++;
    if (zeros / (s.length / 2) > 0.8) return Buffer.from(s, 'latin1').swap16().toString('utf16le');
  }
  return s.replace(/[\x00-\x08\x0b\x0e-\x1f]/g, '');
}

// ------------------------------------------------------------------ ZIP + Office
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a valid ZIP-based document');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) break;
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const nlen = buf.readUInt16LE(off + 28), xlen = buf.readUInt16LE(off + 30), clen = buf.readUInt16LE(off + 32);
    const local = buf.readUInt32LE(off + 42);
    const name = buf.subarray(off + 46, off + 46 + nlen).toString('utf8').replace(/\\/g, '/');
    files.set(name, () => {
      const ln = buf.readUInt16LE(local + 26), lx = buf.readUInt16LE(local + 28);
      const data = buf.subarray(local + 30 + ln + lx, local + 30 + ln + lx + csize);
      return method === 8 ? zlib.inflateRawSync(data) : data;
    });
    off += 46 + nlen + xlen + clen;
  }
  return files;
}

const decodeEntities = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');

function xmlText(xml, paraTag) {
  return decodeEntities(xml
    .replace(new RegExp(`</${paraTag}>`, 'g'), '\n')
    .replace(/<w:tab\/>|<a:tab\/>/g, '\t').replace(/<w:br\/>|<a:br\/>/g, '\n')
    .replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
}

function officeText(buf, ext) {
  const files = unzip(buf);
  const read = (n) => files.get(n)?.().toString('utf8');
  if (ext === 'docx') {
    const xml = read('word/document.xml');
    if (!xml) throw new Error('This Word file has no document body.');
    return xmlText(xml, 'w:p');
  }
  if (ext === 'odt' || ext === 'odp') return xmlText(read('content.xml') || '', 'text:p');
  if (ext === 'pptx') {
    const slides = [...files.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
    return slides.map((s, i) => `--- Slide ${i + 1} ---\n${xmlText(read(s), 'a:p')}`).join('\n\n');
  }
  if (ext === 'xlsx') {
    const shared = [...(read('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((x) => decodeEntities(x[1].replace(/<[^>]+>/g, '')));
    const sheets = [...files.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
    return sheets.map((s) => {
      const rows = [...read(s).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) =>
        [...r[1].matchAll(/<c([^>]*)>(?:[\s\S]*?<v>([\s\S]*?)<\/v>)?[\s\S]*?<\/c>/g)].map((c) => (/t="s"/.test(c[1]) ? shared[+c[2]] : decodeEntities(c[2] || ''))).join('\t'));
      return `--- ${s.split('/').pop()} ---\n${rows.join('\n')}`;
    }).join('\n\n');
  }
  throw new Error('Unsupported document');
}
