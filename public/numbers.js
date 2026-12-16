// Numbers the way people write them. English, Chinese, Japanese and Korean write 1,500.5; Indonesian, Spanish,
// Portuguese and German write 1.500,5; French and Russian write 1 500,5. The calculator (public/calc.js) works in the
// English way, so a message's numbers are read here first and its results are written back here.
//
// "1.500" and "1,500" can each mean 1500 or 1.5. The language decides; when the app's language and the message's
// write numbers differently, three digits behind a point or a comma are thousands (nobody writes 1.500 for 1.5). What
// could have meant the other thing comes back in `unsure`, so the answer can say how it was read.
// No dependencies; shared by the page, the terminal and the server.

const COMMA_DECIMAL = new Set(['id', 'es', 'pt', 'fr', 'de', 'ru', 'it', 'nl', 'tr', 'pl', 'vi', 'uk', 'el']);
const SPACE_GROUPS = { fr: ' ', ru: ' ', uk: ' ', pl: ' ' };
export const baseLang = (code) => String(code || 'en').toLowerCase().split(/[-_]/)[0];
export const commaDecimal = (code) => COMMA_DECIMAL.has(baseLang(code));

// The app's language (Settings → Language), for callers that don't name one. Set by the page, the terminal and the
// server when the language is known.
let appLang = 'en';
export const setNumberLang = (code) => { appLang = baseLang(code); };
export const numberLang = () => appLang;

// A number as it can be written in any of the languages: digits with points, commas, apostrophes or (thin, no-break)
// spaces between them. Plain spaces only join groups of three, and only where a language writes them that way.
const GAP = '[\\u00a0\\u202f\\u2009]';
const START = '(?:(?<![\\p{L}\\d.,_])|(?<=(?<!\\p{L})(?:rp|idr|usd|eur|gbp)\\.?))'; // not inside a word ("mp3"), but right behind a currency ("Rp2.000")
const TOKEN = new RegExp(`${START}\\d(?:[\\d.,'’]|${GAP}(?=\\d{3}(?!\\d)))*`, 'giu');
const TOKEN_SPACED = new RegExp(`${START}(?:\\d{1,3}(?: \\d{3})+(?:[.,]\\d+)?(?![\\d.,]*\\d)|\\d(?:[\\d.,'’]|${GAP}(?=\\d{3}(?!\\d)))*)`, 'giu');

// One token: { value: '1500.5' } (the English way, without thousands marks), with unsure: true when it could have
// meant something else; null when it is no number ("12.05.2026", "1.2.3", a list "3,5,7").
function readToken(raw, { comma, mixed }) {
  const s = raw.replace(/[    '’]/g, '');
  const dots = s.split('.').length - 1; const commas = s.split(',').length - 1;
  if (!dots && !commas) return { value: s };
  if (dots && commas) { // both: the last kind is the decimal one
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ','; const grp = dec === '.' ? ',' : '.';
    const [whole, frac, more] = s.split(dec);
    if (more !== undefined || !new RegExp(`^\\d{1,3}(?:\\${grp}\\d{3})+$`).test(whole)) return null;
    return { value: `${whole.split(grp).join('')}.${frac}` };
  }
  const sep = dots ? '.' : ',';
  const parts = s.split(sep);
  if (parts.length > 2) return /^\d{1,3}$/.test(parts[0]) && parts.slice(1).every((p) => p.length === 3) ? { value: parts.join('') } : null;
  const [a, b] = parts;
  const decimal = { value: `${a}.${b}` };
  // A comma with one, two or four digits behind it is a decimal only where commas are ("3,5"); in English it is a list.
  if (b.length !== 3 || a.length > 3 || /^0/.test(a)) return sep === '.' || comma || mixed ? decimal : null;
  const thousands = { value: a + b };
  if (mixed) return { ...thousands, unsure: true };
  if (comma) return sep === '.' ? thousands : { ...decimal, unsure: true };
  return sep === ',' ? thousands : { ...decimal, unsure: /0$/.test(b) };
}

// The styles in play: the message's language and the app's. A clear sign in the text itself counts too ("1.500 + 3,5").
function styleOf(text, lang, app) {
  const msg = commaDecimal(lang); const ui = commaDecimal(app);
  let comma = msg;
  if (!msg && /(?<![\d.,])\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?(?![\d.,]*\d)/.test(text) && /(?<![\d.,])\d+(?:\.\d{3})*,(?:\d{1,2}|\d{4,})(?![\d,])/.test(text)) comma = true;
  if (/(?<!\p{L})rp\.?\s?\d|(?<!\p{L})r\$\s?\d/iu.test(text)) return { comma: true, mixed: false }; // rupiah and reais
  return { comma, mixed: comma === msg && msg !== ui };
}

// The text with its numbers written the English way and without thousands marks: "1.500,5 + 2.000" → "1500.5 + 2000".
// Returns { text, unsure: [{ raw, value }] }.
export function readNumbers(text, { lang = appLang, app = appLang } = {}) {
  const t = String(text ?? '');
  const style = styleOf(t, lang, app);
  const unsure = [];
  const spaced = style.comma && baseLang(lang) !== 'id';
  const out = t.replace(spaced ? TOKEN_SPACED : TOKEN, (all) => {
    const tail = /[.,'’]+$/.exec(all)?.[0] || ''; // the sentence's own full stop or comma
    const raw = tail ? all.slice(0, -tail.length) : all;
    const r = readToken(raw, style);
    if (!r) return all;
    if (r.unsure && unsure.length < 4 && !unsure.some((u) => u.raw === raw)) unsure.push({ raw, value: r.value.replace(/\.(\d*?)0+$/, (m, d) => (d ? `.${d}` : '')) });
    return r.value + tail;
  });
  return { text: out, unsure, style };
}

// Every value a written number can stand for, whatever the language: "3.500" → [3.5, 3500].
export function numberReadings(raw) {
  const out = new Set();
  for (const style of [{ comma: false, mixed: false }, { comma: true, mixed: false }, { comma: true, mixed: true }]) { const r = readToken(String(raw).trim(), style); if (r) out.add(Number(r.value)); }
  return [...out].filter(Number.isFinite);
}
// All numbers in a text, each with every value it can stand for (and its sign).
export function allNumbers(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(TOKEN_SPACED)) {
    const raw = m[0].replace(/[.,'’]+$/, '');
    const minus = /[-−]\s?$/.test(String(text).slice(Math.max(0, m.index - 2), m.index));
    const vals = numberReadings(raw);
    if (/ /.test(raw)) for (const p of raw.split(' ')) vals.push(...numberReadings(p)); // "10 500" may be two numbers
    out.push(...vals, ...(minus ? vals.map((v) => -v) : []));
  }
  return out;
}

// English numbers in a text ("7,125", "8.04672") written the language's way. Lists ("max(1, 2)") keep their commas.
export function writeNumbers(text, lang = appLang) {
  const l = baseLang(lang);
  const t = String(text ?? '');
  if (!commaDecimal(l)) return t;
  const grp = SPACE_GROUPS[l] || '.';
  return t.replace(/(?<![\p{L}\d.,])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?![\d]|[.,]\d)/gu, (m, whole, frac = '') => {
    const groups = whole.split(',');
    const w = l === 'es' && groups.length === 2 && groups[0].length === 1 ? groups.join('') : groups.join(grp); // (Spanish writes 3500 and 12.500)
    return w + frac.replace('.', ',');
  });
}
