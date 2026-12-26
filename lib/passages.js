// The parts of a web page that are about a question: its text without menus and scripts, cut into paragraphs, the
// paragraphs that hold the question's words, best first, up to a length. For the web search on this PC (lib/localsearch.js),
// which reads several whole pages for one question: that is where its time on the processor goes, so the work is done in
// Rust (rust/pages.rs, through lib/fast.js). This is its twin in JavaScript, with the same answer to the last byte; it
// works where WebAssembly can't. A change goes into both (scripts/checks/fast.test.mjs compares them).
//
// Both work on UTF-8 bytes, with whole numbers only, so nothing can come out rounded differently.
import { pagePassages } from './fast.js';

const enc = new TextEncoder(); const dec = new TextDecoder();
const LT = 60; const GT = 62; const AMP = 38; const SPACE = 32;
export const MOST_TERMS = 24;

// Elements whose text nobody reads as part of the page. (Not form: some sites put the whole page into one.)
const SKIP = ['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'select', 'button', 'nav', 'footer', 'aside', 'title', 'canvas', 'textarea'];
const RAW = 2; // the first two end at their own end tag, whatever stands inside
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'li', 'ul', 'ol', 'dl', 'dt', 'dd', 'tr', 'table', 'br', 'hr', 'pre', 'header', 'figure', 'figcaption', 'blockquote', 'body', 'html', 'head', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'address', 'details', 'summary', 'form', 'option']);
const ENTITIES = { amp: 38, lt: 60, gt: 62, quot: 34, apos: 39, nbsp: 32, hellip: 0x2026, mdash: 0x2014, ndash: 0x2013, rsquo: 0x2019, lsquo: 0x2018, rdquo: 0x201d, ldquo: 0x201c, bull: 0x2022, middot: 0xb7, deg: 0xb0, times: 0xd7, euro: 0x20ac, pound: 0xa3, copy: 0xa9, reg: 0xae, trade: 0x2122, eacute: 0xe9, egrave: 0xe8, agrave: 0xe0, uuml: 0xfc, ouml: 0xf6, auml: 0xe4, szlig: 0xdf, ccedil: 0xe7, ntilde: 0xf1 };

const isWs = (c) => c === 32 || (c >= 9 && c <= 13);
const isLetter = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isWord = (c) => isLetter(c) || (c >= 48 && c <= 57);
const low = (c) => (c >= 65 && c <= 90 ? c + 32 : c);

// The tag at i (its "<"): { name, close, end (after its ">") }, or null when it is no tag ("a < b").
function tagAt(h, i) {
  const n = h.length; let p = i + 1; const close = h[p] === 47; if (close) p++;
  if (p >= n || !isLetter(h[p])) return null;
  let name = ''; while (p < n && isWord(h[p])) { if (name.length < 12) name += String.fromCharCode(low(h[p])); p++; }
  let quote = 0;
  while (p < n) { const c = h[p]; if (quote) { if (c === quote) quote = 0; } else if (c === GT) return { name, close, end: p + 1 }; else if ((c === 34 || c === 39) && h[p - 1] === 61) quote = c; p++; }
  return { name, close, end: n };
}
const startsAt = (h, p, name) => { if (p + name.length > h.length) return false; for (let k = 0; k < name.length; k++) if (low(h[p + k]) !== name.charCodeAt(k)) return false; return !(p + name.length < h.length && isWord(h[p + name.length])); };
// Where the element that opened just before `from` is over, or -1 when it never closes.
function elementEnd(h, from, name, raw) {
  let deep = 1;
  for (let p = h.indexOf(LT, from); p >= 0; p = h.indexOf(LT, p + 1)) {
    const close = h[p + 1] === 47;
    if (raw && !close) continue;
    if (!startsAt(h, p + (close ? 2 : 1), name)) continue;
    deep += close ? -1 : 1;
    if (!deep) { const e = h.indexOf(GT, p); return e < 0 ? h.length : e + 1; }
  }
  return -1;
}

class Text { // the page's text, growing
  constructor(n) { this.b = new Uint8Array(n); this.n = 0; }
  byte(c) { if (this.n === this.b.length) { const b = new Uint8Array(this.b.length * 2 + 64); b.set(this.b); this.b = b; } this.b[this.n++] = c; }
  char(cp) {
    if (cp < 0x80) this.byte(cp); else if (cp < 0x800) { this.byte(0xc0 | (cp >> 6)); this.byte(0x80 | (cp & 63)); }
    else if (cp < 0x10000) { this.byte(0xe0 | (cp >> 12)); this.byte(0x80 | ((cp >> 6) & 63)); this.byte(0x80 | (cp & 63)); }
    else { this.byte(0xf0 | (cp >> 18)); this.byte(0x80 | ((cp >> 12) & 63)); this.byte(0x80 | ((cp >> 6) & 63)); this.byte(0x80 | (cp & 63)); }
  }
}

// -> { text, blocks: [{ from, to, link (bytes of it inside links), head (the block that is its heading, or -1), heading }] }
function blocksOf(h) {
  const out = new Text(Math.min(h.length, 1 << 20) + 64); const blocks = [];
  let from = 0; let link = 0; let inLink = false; let heading = false; let head = -1; const never = new Set();
  const space = () => { if (out.n > from && out.b[out.n - 1] !== SPACE) { out.byte(SPACE); if (inLink) link++; } };
  const flush = () => {
    if (out.n > from && out.b[out.n - 1] === SPACE) out.n--;
    if (out.n > from) { blocks.push({ from, to: out.n, link: Math.min(link, out.n - from), head: heading ? -1 : head, heading }); if (heading) head = blocks.length - 1; }
    from = out.n; link = 0;
  };
  const say = (cp) => { if (cp === 0xa0 || cp === SPACE || (cp >= 9 && cp <= 13)) return space(); const was = out.n; out.char(cp); if (inLink) link += out.n - was; };
  let i = 0; const n = h.length;
  while (i < n) {
    const c = h[i];
    if (c === LT) {
      if (h[i + 1] === 33 && h[i + 2] === 45 && h[i + 3] === 45) { let e = i + 4; while (e < n && !(h[e] === 45 && h[e + 1] === 45 && h[e + 2] === GT)) e++; i = Math.min(n, e + 3); continue; }
      if (h[i + 1] === 33 || h[i + 1] === 63) { const e = h.indexOf(GT, i); i = e < 0 ? n : e + 1; continue; }
      const t = tagAt(h, i);
      if (!t) { say(LT); i++; continue; }
      i = t.end; const s = SKIP.indexOf(t.name);
      if (s >= 0) {
        if (t.close || never.has(s)) continue;
        const e = elementEnd(h, i, t.name, s < RAW); if (e < 0) never.add(s); else i = e;
        space(); continue;
      }
      if (t.name === 'a') { inLink = !t.close; continue; }
      if (t.name === 'td' || t.name === 'th') { if (!t.close && out.n > from) { space(); out.byte(124); out.byte(SPACE); } continue; }
      if (BLOCK.has(t.name)) { flush(); if (t.name.length === 2 && t.name[0] === 'h' && t.name[1] >= '1' && t.name[1] <= '6') heading = !t.close; else if (t.name !== 'br') heading = false; }
      continue;
    }
    if (c === AMP) {
      let e = i + 1; while (e < n && e < i + 12 && h[e] !== 59 && (isWord(h[e]) || h[e] === 35)) e++;
      if (h[e] === 59 && e > i + 1) {
        let cp = -1;
        if (h[i + 1] === 35) {
          const hex = low(h[i + 2]) === 120; let v = 0; let ok = false;
          for (let p = i + (hex ? 3 : 2); p < e; p++) { const d = low(h[p]); const x = d >= 48 && d <= 57 ? d - 48 : hex && d >= 97 && d <= 102 ? d - 87 : -1; if (x < 0) { ok = false; break; } v = Math.min(v * (hex ? 16 : 10) + x, 0x110000); ok = true; }
          cp = ok && v > 0 && v < 0x110000 && !(v >= 0xd800 && v < 0xe000) ? v : SPACE;
        } else { let name = ''; for (let p = i + 1; p < e; p++) name += String.fromCharCode(h[p]); if (Object.hasOwn(ENTITIES, name)) cp = ENTITIES[name]; }
        if (cp >= 0) { say(cp); i = e + 1; continue; }
      }
      say(AMP); i++; continue;
    }
    if (isWs(c)) { space(); i++; continue; }
    if (c === 0xc2 && h[i + 1] === 0xa0) { space(); i += 2; continue; }
    out.byte(c); if (inLink) link++; i++;
  }
  flush();
  return { text: out.b.subarray(0, out.n), blocks };
}

// Lower case with every letter where it was: one whose small letter takes another number of bytes stays as it is.
function lowered(b) {
  const o = new Uint8Array(b);
  for (let i = 0; i < b.length;) {
    const c = b[i];
    if (c < 0x80) { o[i++] = low(c); continue; }
    const len = c >= 0xf0 ? 4 : c >= 0xe0 ? 3 : 2;
    let whole = c >= 0xc0 && i + len <= b.length; for (let k = 1; whole && k < len; k++) whole = (b[i + k] & 0xc0) === 0x80;
    if (!whole) { i++; continue; } // (a broken letter: only its first byte is passed over)
    const cp = len === 2 ? ((c & 31) << 6) | (b[i + 1] & 63) : len === 3 ? ((c & 15) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63) : ((c & 7) << 18) | ((b[i + 1] & 63) << 12) | ((b[i + 2] & 63) << 6) | (b[i + 3] & 63);
    if (cp < 0x110000 && !(cp >= 0xd800 && cp < 0xe000)) { const was = String.fromCodePoint(cp); const now = was.toLowerCase(); if (now !== was) { const e = enc.encode(now); if (e.length === len && [...now].length === 1) o.set(e, i); } }
    i += len;
  }
  return o;
}
// How often a word begins in a piece of text (up to 3 times), and where the first time. A word in Latin letters has to
// begin there ("cat" is not in "location"); languages without spaces have no such places.
function times(t, from, to, w) {
  const c = w[0]; const edge = isWord(c); let n = 0; let first = -1; const last = to - w.length;
  for (let p = from; p <= last; p++) {
    if (t[p] !== c || (edge && p > from && isWord(t[p - 1]))) continue;
    let k = 1; while (k < w.length && t[p + k] === w[k]) k++;
    if (k < w.length) continue;
    if (first < 0) first = p; if (++n === 3) break; p += w.length - 1;
  }
  return [n, first];
}
const log2 = (x) => 31 - Math.clz32(Math.max(1, x));

// html: UTF-8 bytes. terms: [[bytes in lower case, weight 1 to 4]]. limit: bytes. -> { bytes, score }
export function passagesJs(html, terms, limit) {
  const { text, blocks } = blocksOf(html); const t = lowered(text); const N = blocks.length;
  const hit = []; const df = new Array(terms.length).fill(0);
  for (const b of blocks) { const row = terms.map(([w]) => times(t, b.from, b.to, w)); hit.push(row); row.forEach(([n], k) => { if (n) df[k]++; }); }
  const idf = df.map((d) => 1 + log2(Math.trunc((N + 1) / (d + 1))));
  const list = [];
  blocks.forEach((b, i) => {
    const size = b.to - b.from; if (b.heading || size < 40 || b.link * 2 >= size) return;
    let sum = 0; let kinds = 0; let first = -1;
    terms.forEach(([, w], k) => {
      const [n, at] = hit[i][k]; const above = b.head >= 0 ? hit[b.head][k][0] : 0;
      if (!n && !above) return;
      kinds++; sum += w * idf[k] * (n ? 3 + n : 2);
      if (n && (first < 0 || at < first)) first = at;
    });
    if (first < 0) return;
    list.push({ i, b, first, score: sum * (kinds + 1) * (64 + Math.min(size, 256)) });
  });
  list.sort((x, y) => y.score - x.score || x.i - y.i);
  const best = list[0]?.score || 0; const picked = []; let room = limit;
  for (const x of list) {
    if (x.score * 4 < best || room < 60) break;
    const h = x.b.head >= 0 && !picked.some((p) => p.b.head === x.b.head) ? blocks[x.b.head] : null; const title = h && h.to - h.from <= 90 ? h : null;
    const used = title ? title.to - title.from + 2 : 0; const size = x.b.to - x.b.from; const left = room - used; if (left < 60) continue;
    let { from, to } = x.b; let front = false; let back = false;
    if (size > left) {
      // The part around the first word that was looked for, from the start of its sentence.
      if (x.first - from > Math.trunc(left / 2)) { let s = x.first; const stop = Math.max(from, x.first - Math.trunc(left / 3)); while (s > stop && !(text[s - 1] === SPACE && (text[s - 2] === 46 || text[s - 2] === 33 || text[s - 2] === 63))) s--; if (s === stop) { while (s < x.first && text[s - 1] !== SPACE) s++; } from = s; front = s > x.b.from; }
      const end = Math.min(x.b.to, from + left - 8);
      if (end < x.b.to) { let e = end; while (e > from + 30 && text[e] !== SPACE) e--; if (text[e] !== SPACE) { e = end; while (e > from && (text[e] & 0xc0) === 0x80) e--; } to = e; back = true; }
    }
    picked.push({ i: x.i, b: x.b, from, to, front, back, title }); room -= used + (to - from) + 8;
  }
  picked.sort((x, y) => x.i - y.i);
  const out = new Text(limit + 64); const put = (a, z) => { for (let p = a; p < z; p++) out.byte(text[p]); };
  picked.forEach((p, k) => { if (k) out.byte(10); if (p.title) { put(p.title.from, p.title.to); out.byte(58); out.byte(SPACE); } if (p.front) { out.char(0x2026); out.byte(SPACE); } put(p.from, p.to); if (p.back) out.char(0x2026); });
  return { bytes: out.b.slice(0, out.n), score: best };
}

// html: a page as text or as UTF-8 bytes. terms: ["tomato", …] or [["tomato", 2], …]. -> { text, score }: '' when no
// paragraph has any of the words.
export function passages(html, terms, limit = 700) {
  const page = typeof html === 'string' ? enc.encode(html) : html;
  const list = terms.slice(0, MOST_TERMS).map((x) => (Array.isArray(x) ? x : [x, 1])).filter(([w]) => w).map(([w, n]) => [lowered(enc.encode(w)), Math.max(1, Math.min(4, n | 0))]);
  if (!page.length || !list.length) return { text: '', score: 0 };
  const r = pagePassages(page, list, limit) || passagesJs(page, list, limit);
  return { text: dec.decode(r.bytes), score: r.score };
}
