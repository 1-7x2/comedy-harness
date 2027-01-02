// The text of a PDF, page by page and in the order the pages stand (Node built-ins only). The file's objects are read
// (also the packed ones of PDF 1.5 and later), the page tree is followed, and letters that a font only names by number
// are looked up in the font's own table (ToUnicode), as browsers, Word and LibreOffice write them. When the tree can't be
// followed, every text stream is read in the order of the file, without page numbers.
import zlib from 'node:zlib';

const MAX_INFLATE = 64 * 1024 * 1024;
const inflate = (data) => { try { return zlib.inflateSync(data, { maxOutputLength: MAX_INFLATE }); } catch { try { return zlib.inflateSync(data, { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: MAX_INFLATE }); } catch { return null; } } };
const NO_TEXT = 'No extractable text in this PDF (it may be scanned images or use unusual fonts).';

export function pdfParts(buf) {
  const src = buf.toString('latin1');
  let pages = []; try { pages = pageTexts(src, buf); } catch { /* an unusual file: the plain way below */ }
  const flat = streamTexts(src, buf);
  const size = (list) => list.join('').replace(/\s+/g, '').length;
  if (pages.length && size(pages) && size(pages) >= size(flat) * 0.6) return { unit: 'page', parts: pages.map((text) => ({ name: '', text })) };
  const text = tidy(flat.join('\n\n')); if (!text) throw new Error(NO_TEXT);
  return { unit: '', parts: [{ name: '', text }] };
}
const tidy = (s) => s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

function streamTexts(src, buf) {
  const re = /<<((?:[^<>]|<<(?:[^<>]|<<[^<>]*>>)*>>|<[^<>]*>)*)>>\s*stream\r?\n/g; const out = []; let m;
  while ((m = re.exec(src))) {
    const dict = m[1]; const start = m.index + m[0].length; const end = src.indexOf('endstream', start); if (end < 0) break;
    re.lastIndex = end;
    if (/\/Subtype\s*\/Image|\/DCTDecode|\/JPXDecode|\/CCITTFax/.test(dict)) continue;
    const data = decodeStream(dict, buf.subarray(start, end)); if (!data) continue;
    const content = data.toString('latin1'); if (!/\bBT\b/.test(content) || !/\bET\b/.test(content)) continue;
    const text = tidy(parseContent(content)); if (text) out.push(text);
  }
  return out;
}

function decodeStream(dict, data) {
  const filters = [.../\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(dict)?.[1].matchAll(/\/(\w+)/g) || []].map((m) => m[1]);
  let out = data;
  for (const f of filters) {
    if (f === 'FlateDecode' || f === 'Fl') out = inflate(out);
    else if (f === 'ASCIIHexDecode' || f === 'AHx') out = Buffer.from(out.toString('latin1').replace(/>[\s\S]*$/, '').replace(/[^0-9a-f]/gi, ''), 'hex');
    else if (f === 'ASCII85Decode' || f === 'A85') out = ascii85(out.toString('latin1'));
    else return null;
    if (!out) return null;
  }
  return out;
}
function ascii85(s) {
  const out = []; let n = 0; let k = 0;
  for (const ch of s.replace(/^\s*<~/, '').replace(/~>[\s\S]*$/, '').replace(/\s+/g, '')) {
    if (ch === 'z' && !k) { out.push(0, 0, 0, 0); continue; }
    n = n * 85 + (ch.charCodeAt(0) - 33); if (++k === 5) { out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255); n = 0; k = 0; }
  }
  if (k > 1) { for (let i = k; i < 5; i++) n = n * 85 + 84; for (let i = 0; i < k - 1; i++) out.push((n >>> (24 - 8 * i)) & 255); }
  return Buffer.from(out);
}

// Every object: number -> { dict, stream() }. A later one of the same number replaces an earlier one (a saved change).
function objectsOf(src, buf) {
  const objs = new Map(); const packed = []; const re = /(\d{1,10})\s+\d{1,5}\s+obj\b/g; let m;
  while ((m = re.exec(src))) {
    const at = re.lastIndex; const end = src.indexOf('endobj', at); const st = src.indexOf('stream', at);
    if (st > 0 && (end < 0 || st < end) && />>\s*$/.test(src.slice(Math.max(at, st - 12), st))) {
      const dict = src.slice(at, st); const start = src[st + 6] === '\r' ? st + (src[st + 7] === '\n' ? 8 : 7) : st + 7;
      const len = Number(/\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict)?.[1]); let stop = Number.isFinite(len) && /^\s*endstream/.test(src.slice(start + len, start + len + 12)) ? start + len : src.indexOf('endstream', start);
      if (stop < 0) stop = src.length;
      const o = { dict, stream: () => decodeStream(dict, buf.subarray(start, stop)) }; objs.set(Number(m[1]), o); re.lastIndex = stop;
      if (/\/Type\s*\/ObjStm/.test(dict)) packed.push(o);
      continue;
    }
    const stop = end < 0 ? src.length : end; objs.set(Number(m[1]), { dict: src.slice(at, stop), stream: () => null }); re.lastIndex = stop;
  }
  for (const o of packed) {
    const data = o.stream()?.toString('latin1'); if (!data) continue;
    const n = Number(/\/N\s+(\d+)/.exec(o.dict)?.[1]) || 0; const first = Number(/\/First\s+(\d+)/.exec(o.dict)?.[1]) || 0;
    if (first < 0 || first > data.length) continue;
    const head = data.slice(0, first).trim().split(/\s+/).map(Number);
    const count = Math.min(n, Math.floor(head.length / 2));
    for (let i = 0; i < count; i++) { const num = head[2 * i]; const from = first + head[2 * i + 1]; const to = i + 1 < count ? first + head[2 * i + 3] : data.length; if (Number.isFinite(num) && Number.isFinite(from) && from >= first && from <= data.length && !objs.has(num)) objs.set(num, { dict: data.slice(from, Math.max(from, to)), stream: () => null }); }
  }
  return objs;
}
// The value of a key in a dictionary's text: a nested << >>, an array, a reference or a word.
function valueOf(dict, key) {
  const m = new RegExp(`/${key}(?![A-Za-z0-9_])\\s*`).exec(dict); if (!m) return '';
  const s = dict.slice(m.index + m[0].length);
  if (s.startsWith('<<')) { let d = 0; for (let i = 0; i < s.length - 1; i++) { if (s[i] === '<' && s[i + 1] === '<') { d++; i++; } else if (s[i] === '>' && s[i + 1] === '>') { d--; i++; if (!d) return s.slice(0, i + 1); } } return s; }
  if (s[0] === '[') return s.slice(0, s.indexOf(']') + 1);
  return /^(\d+\s+\d+\s+R|\/?[^\s/<>[\]()]+)/.exec(s)?.[0] || '';
}
const refsIn = (s) => [...String(s).matchAll(/(\d+)\s+\d+\s+R/g)].map((m) => Number(m[1]));

function pageTexts(src, buf) {
  const objs = objectsOf(src, buf);
  const resolve = (v) => { for (let i = 0; i < 5; i++) { const m = /^\s*(\d+)\s+\d+\s+R\s*$/.exec(v); if (!m) return v; v = objs.get(Number(m[1]))?.dict || ''; } return v; };
  const catalogs = [...objs.values()].filter((o) => /\/Type\s*\/Catalog/.test(o.dict)); const root = catalogs[catalogs.length - 1]; if (!root) return [];
  const pages = []; const seen = new Set();
  const walk = (num, inherited) => {
    if (seen.has(num) || pages.length > 20000) return; seen.add(num); const o = objs.get(num); if (!o) return;
    const res = valueOf(o.dict, 'Resources') || inherited; const kids = valueOf(o.dict, 'Kids');
    if (kids) { for (const k of refsIn(resolve(kids))) walk(k, res); return; }
    pages.push({ dict: o.dict, res });
  };
  const top = refsIn(valueOf(root.dict, 'Pages'))[0]; if (top === undefined) return []; walk(top, '');
  const fontCache = new Map();
  const fontsOf = (res) => {
    const list = resolve(valueOf(resolve(res), 'Font')); const out = new Map();
    for (const m of list.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) { const n = Number(m[2]); if (!fontCache.has(n)) fontCache.set(n, fontInfo(objs, n)); out.set(m[1], fontCache.get(n)); }
    return out;
  };
  // Text inside form objects (stamps, letterheads, whole pages of some programs) comes where the form is drawn.
  const textOf = (content, res, depth) => {
    const forms = new Map(depth > 3 ? [] : [...resolve(valueOf(resolve(res), 'XObject')).matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)].map((m) => [m[1], Number(m[2])]));
    return parseContent(content, fontsOf(res), (name) => { const o = objs.get(forms.get(name)); if (!o || !/\/Subtype\s*\/Form/.test(o.dict)) return ''; const inner = o.stream()?.toString('latin1'); return inner ? tidy(textOf(inner, valueOf(o.dict, 'Resources') || res, depth + 1)) : ''; });
  };
  return pages.map((p) => {
    const c = valueOf(p.dict, 'Contents'); let refs = refsIn(c); if (refs.length === 1 && !objs.get(refs[0])?.stream()) { const inner = refsIn(objs.get(refs[0])?.dict || ''); if (inner.length) refs = inner; }
    return tidy(textOf(refs.map((n) => objs.get(n)?.stream()?.toString('latin1') || '').join('\n'), p.res, 0));
  });
}

// What a font's codes mean: { size: bytes per letter, map: code -> text (null: none), widths: code -> width / 1000, dw }.
const NAMES = { space: ' ', ff: 'ff', fi: 'fi', fl: 'fl', ffi: 'ffi', ffl: 'ffl', quoteright: '’', quoteleft: '‘', quotedblleft: '“', quotedblright: '”', quotesingle: "'", quotedbl: '"', endash: '–', emdash: '\u2014', hyphen: '-', minus: '−', bullet: '•', ellipsis: '…', period: '.', comma: ',', colon: ':', semicolon: ';', exclam: '!', question: '?', parenleft: '(', parenright: ')', bracketleft: '[', bracketright: ']', braceleft: '{', braceright: '}', slash: '/', backslash: '\\', underscore: '_', ampersand: '&', at: '@', numbersign: '#', dollar: '$', percent: '%', plus: '+', equal: '=', less: '<', greater: '>', asterisk: '*', bar: '|', asciitilde: '~', asciicircum: '^', grave: '`', degree: '°', copyright: '©', registered: '®', trademark: '™', section: '§', euro: '€', Euro: '€', sterling: '£', dotlessi: 'ı', germandbls: 'ß', multiply: '×', divide: '÷', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
const MARKS = { acute: '\u0301', grave: '\u0300', circumflex: '\u0302', dieresis: '\u0308', tilde: '\u0303', cedilla: '\u0327', caron: '\u030c', ring: '\u030a' };
function glyph(name) {
  if (NAMES[name]) return NAMES[name]; if (/^[A-Za-z]$/.test(name)) return name;
  const u = /^u(?:ni)?([0-9A-F]{4,6})$/.exec(name); if (u) return String.fromCodePoint(Math.min(parseInt(u[1], 16), 0x10ffff));
  const m = /^([A-Za-z])(acute|grave|circumflex|dieresis|tilde|cedilla|caron|ring)$/.exec(name); return m ? (m[1] + MARKS[m[2]]).normalize('NFC') : '';
}
function fontInfo(objs, num) {
  const dict = objs.get(num)?.dict || ''; const wide = /\/Subtype\s*\/Type0/.test(dict); const info = { size: wide ? 2 : 1, map: null, widths: new Map(), dw: 0 };
  const deep = (v) => { const r = /^\s*(\d+)\s+\d+\s+R\s*$/.exec(v); return r ? objs.get(Number(r[1]))?.dict || '' : v; };
  const ref = refsIn(valueOf(dict, 'ToUnicode'))[0]; const cmap = ref !== undefined ? objs.get(ref)?.stream()?.toString('latin1') : '';
  if (cmap) readCmap(cmap, info);
  else if (!wide) {
    const list = /\/Differences\s*\[([^\]]*)\]/.exec(deep(valueOf(dict, 'Encoding')))?.[1]; let code = 0;
    if (list) { info.map = new Map(); for (const m of list.matchAll(/(\d+)|\/([^\s/]+)/g)) { if (m[1]) code = Number(m[1]); else { const g = glyph(m[2]); if (g) info.map.set(code, g); code++; } } }
  }
  if (!wide) {
    // (a Type 3 font, which a browser writes for a variable one, says its own scale; everything else counts in thousandths)
    const scale = /\/Subtype\s*\/Type3/.test(dict) ? Math.abs(Number(/-?[\d.]+(?:e-?\d+)?/i.exec(deep(valueOf(dict, 'FontMatrix')))?.[0])) || 0.001 : 0.001;
    const first = Number(valueOf(dict, 'FirstChar')) || 0; (deep(valueOf(dict, 'Widths')).match(/-?[\d.]+/g) || []).forEach((w, i) => info.widths.set(first + i, Number(w) * scale));
    return info;
  }
  const kid = objs.get(refsIn(deep(valueOf(dict, 'DescendantFonts')))[0])?.dict || ''; const dw = valueOf(kid, 'DW'); info.dw = (dw ? Number(dw) : 1000) / 1000;
  const at = kid.search(/\/W\s*[[\d]/); if (at < 0) return info;
  let w = kid.slice(at + 2).trim(); const far = /^(\d+)\s+\d+\s+R/.exec(w); if (far) w = objs.get(Number(far[1]))?.dict || '';
  // [ first [w w w] first last w … ]
  const t = w.match(/\[|\]|-?[\d.]+/g) || []; const flat = []; let i = 1; let depth = 1;
  for (; i < t.length && depth > 0; i++) { if (t[i] === '[') { const c = flat.pop(); i++; for (let k = 0; i < t.length && t[i] !== ']'; i++, k++) info.widths.set(c + k, Number(t[i]) / 1000); } else if (t[i] === ']') depth--; else { flat.push(Number(t[i])); if (flat.length === 3) { const [x, y, v] = flat.splice(0); for (let c = x; c <= Math.min(y, x + 65535); c++) info.widths.set(c, v / 1000); } } }
  return info;
}
function readCmap(cmap, info) {
  const map = new Map(); const hexOf = (s) => s.replace(/\s/g, ''); const num = (s) => parseInt(hexOf(s), 16);
  const uni = (raw) => { const h = hexOf(raw); return Buffer.from(h.padStart(Math.ceil(h.length / 4) * 4, '0'), 'hex').swap16().toString('utf16le'); };
  const space = /begincodespacerange\s*<([0-9a-f\s]+)>/i.exec(cmap)?.[1]; if (space) info.size = Math.min(2, Math.max(1, hexOf(space).length / 2));
  for (const b of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of b[1].matchAll(/<([0-9a-f\s]+)>\s*<([0-9a-f\s]*)>/gi)) map.set(num(m[1]), uni(m[2]));
  for (const b of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of b[1].matchAll(/<([0-9a-f\s]+)>\s*<([0-9a-f\s]+)>\s*(?:<([0-9a-f\s]*)>|\[([\s\S]*?)\])/gi)) {
    const from = num(m[1]); const to = Math.min(num(m[2]), from + 65535);
    if (m[4] !== undefined) { [...m[4].matchAll(/<([0-9a-f\s]*)>/gi)].forEach((x, i) => map.set(from + i, uni(x[1]))); continue; }
    const base = uni(m[3]); const front = base.slice(0, -1); const last = base.charCodeAt(base.length - 1); for (let c = from; c <= to; c++) map.set(c, front + String.fromCharCode(last + c - from));
  }
  // A sign on a page is never a line break, the positions say where a line ends. Fonts on a Mac have one empty sign for space, tab and line break, and the browser
  // there writes down the first of them: "What you need" was three lines (found by the checks on macOS, 2027-01-02).
  const spaced = [...map.values()].includes(' '); for (const [code, t] of map) if (/^[\n\v\f\r\u0085\u2028\u2029]+$/.test(t) || (t === '\t' && !spaced)) map.set(code, ' ');
  if (map.size) info.map = map;
}

const times = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const ONE = [1, 0, 0, 1, 0, 0];
// The text a content stream shows. Where each piece starts and ends on the page decides what stands between two pieces:
// nothing, a space, a tab (a table's next column) or a new line. drawForm(name) gives the text of a form object.
function parseContent(c, fonts = new Map(), drawForm = null) {
  let out = ''; let i = 0; const n = c.length; let args = [];
  let ctm = ONE; const saved = []; let tm = ONE; let line = ONE; let font = null; let size = 1; let lead = 0; let gapLetter = 0; let gapWord = 0; let stretch = 1;
  let last = null; // where the previous piece ended: { x, y, size }
  const put = (raw) => {
    if (!raw) return; let s = ''; let w = 0; const known = !!font && (font.widths.size > 0 || font.dw > 0); const step = font?.size || 1;
    if (font) for (let k = 0; k + step <= raw.length; k += step) {
      const code = step === 1 ? raw.charCodeAt(k) : raw.charCodeAt(k) * 256 + raw.charCodeAt(k + 1);
      s += font.map?.get(code) ?? (step === 1 ? cp1252(raw[k]) : '');
      w += (font.widths.get(code) ?? font.dw) * size + gapLetter + (step === 1 && code === 32 ? gapWord : 0);
    } else { s = decodePdfString(raw); w = s.length * 0.5 * size; }
    if (!known && font) w = s.length * 0.5 * size;
    const at = times(tm, ctm); const high = Math.hypot(at[2], at[3]) * Math.abs(size) || 1; const wide = Math.hypot(at[0], at[1]) || 1;
    // along: how far the piece starts behind the last one's end, up: how far it stands above or below its line (turned text too)
    if (last && s) {
      const dx = at[4] - last.x; const dy = at[5] - last.y; const along = (dx * at[0] + dy * at[1]) / wide / high; const up = Math.abs(dx * at[1] - dy * at[0]) / wide / high;
      if (up > 0.6 || along < -(known ? 1.5 : 4)) out += up > 2.2 && !out.endsWith('\n\n') ? '\n\n' : '\n';
      else if (known ? along > 1.2 : along > 4) out += '\t';
      else if (along > (known ? 0.16 : 0.3) && !/\s$/.test(out) && !/^\s/.test(s)) out += ' ';
    }
    out += s; tm = times([1, 0, 0, 1, w * stretch, 0], tm); const end = times(tm, ctm); if (s) last = { x: end[4], y: end[5] };
  };
  const move = (x, y) => { line = times([1, 0, 0, 1, x, y], line); tm = line; };
  const nums = (k) => { const v = args.filter((x) => typeof x === 'number').slice(-k); return v.length === k ? v : null; };
  const ops = {
    BT() { tm = ONE; line = ONE; }, Tf() { font = fonts.get(args.find((x) => x?.name)?.name) || null; size = nums(1)?.[0] ?? size; }, Tm() { const v = nums(6); if (v) { tm = v; line = v; } },
    Td() { const v = nums(2); if (v) move(...v); }, TD() { const v = nums(2); if (v) { lead = -v[1]; move(...v); } }, TL() { lead = nums(1)?.[0] ?? lead; }, 'T*'() { move(0, -lead); },
    Tc() { gapLetter = nums(1)?.[0] ?? 0; }, Tw() { gapWord = nums(1)?.[0] ?? 0; }, Tz() { stretch = (nums(1)?.[0] ?? 100) / 100; },
    Tj() { put(args.find((x) => x?.raw !== undefined)?.raw); }, "'"() { move(0, -lead); put(args.find((x) => x?.raw !== undefined)?.raw); }, '"'() { const v = nums(2); if (v) [gapWord, gapLetter] = v; move(0, -lead); put(args.find((x) => x?.raw !== undefined)?.raw); },
    TJ() { for (const x of args) { if (x?.raw !== undefined) put(x.raw); else if (typeof x === 'number') tm = times([1, 0, 0, 1, (-x / 1000) * size * stretch, 0], tm); } },
    q() { if (saved.length < 200) saved.push([ctm, font, size, lead, gapLetter, gapWord, stretch]); }, Q() { if (saved.length) [ctm, font, size, lead, gapLetter, gapWord, stretch] = saved.pop(); }, cm() { const v = nums(6); if (v) ctm = times(v, ctm); },
    Do() { const t = drawForm?.(args.find((x) => x?.name)?.name); if (t) { out += (out && !out.endsWith('\n') ? '\n' : '') + t; last = null; if (!out.endsWith('\n')) out += '\n'; } },
  };
  while (i < n) {
    const ch = c[i];
    if (ch === '%') { while (i < n && c[i] !== '\n' && c[i] !== '\r') i++; continue; }
    if (ch === '(') { const [s, j] = readLiteral(c, i); args.push({ raw: s }); i = j; continue; }
    if (ch === '<' && c[i + 1] === '<') { i += 2; continue; }
    if (ch === '<') { const j = c.indexOf('>', i); if (j < 0) break; args.push({ raw: hexBytes(c.slice(i + 1, j)) }); i = j + 1; continue; }
    if (ch === '/') { let j = i + 1; while (j < n && !/[\s/<>[\]()]/.test(c[j])) j++; args.push({ name: c.slice(i + 1, j) }); i = j; continue; }
    if (/[-+.\d]/.test(ch)) { const m = /^[-+]*\d*\.?\d*/.exec(c.slice(i, i + 40)); const v = Number(m[0]); args.push(Number.isFinite(v) ? v : 0); i += m[0].length || 1; continue; }
    if (/[A-Za-z'"]/.test(ch)) {
      let j = i; while (j < n && /[A-Za-z'"*0-9]/.test(c[j])) j++;
      const op = c.slice(i, j); i = j;
      if (op === 'ID') { const e = c.slice(j).search(/\sEI(?=\s|$)/); i = e < 0 ? n : j + e + 3; } else if (Object.hasOwn(ops, op)) ops[op]();
      args = []; continue;
    }
    i++;
  }
  return out;
}
const WIN = new TextDecoder('windows-1252');
const cp1252 = (ch) => { const v = ch.charCodeAt(0); return v > 126 && v < 160 ? WIN.decode(Uint8Array.of(v)) : v < 32 && !/[\t\n\r]/.test(ch) ? '' : ch; };

function readLiteral(c, i) {
  let depth = 0, s = '', j = i;
  for (; j < c.length; j++) {
    const ch = c[j];
    if (ch === '\\') {
      const nx = c[++j];
      const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
      if (nx in map) s += map[nx];
      else if (/[0-7]/.test(nx)) { let oct = nx; while (oct.length < 3 && /[0-7]/.test(c[j + 1])) oct += c[++j]; s += String.fromCharCode(parseInt(oct, 8) & 255); }
      else if (nx === '\r' || nx === '\n') { if (nx === '\r' && c[j + 1] === '\n') j++; }
      else s += nx;
      continue;
    }
    if (ch === '(') { if (depth++ > 0) s += ch; continue; }
    if (ch === ')') { if (--depth === 0) return [s, j + 1]; s += ch; continue; }
    s += ch;
  }
  return [s, j];
}
function hexBytes(h) { h = h.replace(/[^0-9a-f]/gi, ''); if (h.length % 2) h += '0'; return Buffer.from(h, 'hex').toString('latin1'); }
function decodePdfString(s) {
  // UTF-16BE (with BOM, or looks like 2-byte text): decode; otherwise Latin-1.
  if (s.length >= 2 && s.charCodeAt(0) === 0xfe && s.charCodeAt(1) === 0xff) return Buffer.from(s.slice(2 + (s.length % 2)), 'latin1').swap16().toString('utf16le');
  if (s.length >= 4 && s.length % 2 === 0) {
    let zeros = 0;
    for (let k = 0; k < s.length; k += 2) if (s.charCodeAt(k) === 0) zeros++;
    if (zeros / (s.length / 2) > 0.8) return Buffer.from(s, 'latin1').swap16().toString('utf16le');
  }
  return s.replace(/[\x00-\x08\x0b\x0e-\x1f]/g, '');
}
