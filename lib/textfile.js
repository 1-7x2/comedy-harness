// Text files in the format they are saved in. Most are UTF-8; Windows PowerShell's > writes UTF-16, and older Windows
// programs save in the PC's own code page (é is one byte, not two). Read as UTF-8, the first kind looks binary and the
// second loses its letters, and an edit would write that loss back. decodeText says what a file is; encodeText writes
// it back the same way.
const LEGACY = {
  'windows-1252': null, 'windows-1251': /[\u0400-\u045f]/g, 'windows-1250': null, 'windows-1253': /[\u0370-\u03ff]/g, 'windows-1255': /[\u05d0-\u05ea]/g, 'windows-1256': /[\u0620-\u06ff]/g,
  shift_jis: /[\u3040-\u30ff\u4e00-\u9fff]/g, 'euc-kr': /[\uac00-\ud7a3]/g, gb18030: /[\u4e00-\u9fff]/g, big5: /[\u4e00-\u9fff]/g,
};
const NAMES = { utf8: 'UTF-8', 'utf-16le': 'UTF-16', 'utf-16be': 'UTF-16 (big-endian)', 'windows-1252': 'Windows-1252 (Western)', 'windows-1251': 'Windows-1251 (Cyrillic)', 'windows-1250': 'Windows-1250 (Central European)', 'windows-1253': 'Windows-1253 (Greek)', 'windows-1255': 'Windows-1255 (Hebrew)', 'windows-1256': 'Windows-1256 (Arabic)', shift_jis: 'Shift_JIS (Japanese)', 'euc-kr': 'EUC-KR (Korean)', gb18030: 'GBK (Chinese)', big5: 'Big5 (Chinese)' };
export const encodingName = (enc) => NAMES[enc] || enc;
// The code page a PC in this language uses for its older files.
const BY_LANGUAGE = { ru: 'windows-1251', uk: 'windows-1251', be: 'windows-1251', bg: 'windows-1251', sr: 'windows-1251', mk: 'windows-1251', pl: 'windows-1250', cs: 'windows-1250', sk: 'windows-1250', hu: 'windows-1250', ro: 'windows-1250', hr: 'windows-1250', sl: 'windows-1250', el: 'windows-1253', he: 'windows-1255', ar: 'windows-1256', fa: 'windows-1256', ja: 'shift_jis', ko: 'euc-kr', zh: 'gb18030' };
const systemLocale = () => { try { return Intl.DateTimeFormat().resolvedOptions().locale || ''; } catch { return ''; } };
const homePage = (locale) => (/^zh-(tw|hk|mo|hant)/i.test(locale) ? 'big5' : BY_LANGUAGE[String(locale).slice(0, 2).toLowerCase()] || 'windows-1252');

const strict = (enc, buf) => { try { return new TextDecoder(enc, { fatal: true, ignoreBOM: true }).decode(buf); } catch { return null; } };
const maps = new Map(); // encoding -> letter -> bytes
function lettersOf(enc) {
  if (maps.has(enc)) return maps.get(enc);
  const map = new Map(); const d = new TextDecoder(enc); const add = (bytes) => { const s = d.decode(Uint8Array.from(bytes)); if ([...s].length === 1 && s !== '\ufffd' && !map.has(s)) map.set(s, Buffer.from(bytes)); };
  for (let a = 0; a < 256; a++) add([a]);
  if (!enc.startsWith('windows-')) for (let a = 0x81; a < 0xff; a++) for (let b = 0x40; b < 0xff; b++) add([a, b]);
  maps.set(enc, map); return map;
}
function encodeLegacy(text, enc) {
  const map = lettersOf(enc); const out = []; const missing = new Set();
  for (const ch of text) { const b = map.get(ch); if (b) out.push(b); else missing.add(ch); }
  if (missing.size) throw Object.assign(new Error(`This file is saved as ${encodingName(enc)}, which has no ${[...missing].slice(0, 5).map((c) => `"${c}"`).join(', ')}. Write it with letters this format has. Turning the file into UTF-8 is the user's choice: ask first.`), { code: 'NO_SUCH_LETTER' });
  return Buffer.concat(out);
}

// How a file that is not UTF-8 is most likely saved. In Western text the special letters stand alone between plain
// ones; in Cyrillic, Greek, Japanese… whole words are made of them.
export function guessLegacy(buf, locale = systemLocale()) {
  let runs = 0; let high = 0; for (let i = 0; i < buf.length; i++) if (buf[i] >= 0x80) { high++; if (!i || buf[i - 1] < 0x80) runs++; }
  const own = homePage(locale); const wordy = high / Math.max(1, runs) >= 2.5;
  const good = (enc) => { const t = strict(enc, buf); if (t === null || /[\u0080-\u009f]/.test(t)) return -1; try { if (!encodeLegacy(t, enc).equals(buf)) return -1; } catch { return -1; } return LEGACY[enc] ? (t.match(LEGACY[enc]) || []).length / Math.max(1, [...t].filter((c) => c > '\u007f').length) : 0.5; };
  if (!wordy) return own.startsWith('windows-125') && LEGACY[own] === null && good(own) >= 0 ? own : 'windows-1252';
  if (LEGACY[own] && good(own) > 0.8) return own;
  let best = 'windows-1252'; let score = 0.8;
  for (const enc of ['shift_jis', 'windows-1251', 'euc-kr', 'gb18030', 'big5', 'windows-1253', 'windows-1255', 'windows-1256']) {
    let s = good(enc); if (enc === 'shift_jis' && s > 0) s = /[\u3040-\u309f]/.test(strict(enc, buf)) ? s + 0.2 : s - 0.3; // Japanese has kana in it
    if (enc === 'windows-1251' && s > 0) { const t = strict(enc, buf); const low = (t.match(/[а-яё]/g) || []).length; s = low > (t.match(/[А-ЯЁ]/g) || []).length ? s + 0.1 : s - 0.3; } // words are mostly small letters
    if (s > score) { best = enc; score = s; }
  }
  return best;
}

const utf16 = (buf, swap) => { const b = Buffer.from(buf.length % 2 ? buf.subarray(0, buf.length - 1) : buf); return (swap ? b.swap16() : b).toString('utf16le'); };
// -> { text, enc, bom } or null for a file that is no text. bom: the file starts with a byte order mark; it is not part
// of the text (nobody can see it, so an edit of the first line would lose it) and encodeLike puts it back.
export function decodeText(buf, { locale } = {}) {
  const d = decodeAll(buf, locale); if (!d) return null;
  return d.text.charCodeAt(0) === 0xfeff ? { ...d, text: d.text.slice(1), bom: true } : { ...d, bom: false };
}
function decodeAll(buf, locale) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe && !(buf[2] === 0 && buf[3] === 0 && buf.length >= 4)) return { text: utf16(buf, false), enc: 'utf-16le' };
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return { text: utf16(buf, true), enc: 'utf-16be' };
  const n = Math.min(buf.length, 8000); for (let i = 0; i < n; i++) if (buf[i] === 0) return null;
  const text = strict('utf-8', buf); if (text !== null) return { text, enc: 'utf8' };
  // A few broken bytes in a file that is UTF-8 otherwise (a cut log, a bad copy): still UTF-8, so the good letters stay.
  const loose = buf.toString('utf8'); const bad = (loose.match(/\ufffd/g) || []).length; const fine = (loose.match(/[\u0080-\ufffc]/g) || []).length;
  if (fine > bad * 4) return { text: loose, enc: 'utf8', broken: bad };
  const enc = guessLegacy(buf, locale);
  return { text: new TextDecoder(enc, { ignoreBOM: true }).decode(buf), enc };
}
export function encodeText(text, enc = 'utf8') {
  const s = String(text ?? '');
  if (!enc || enc === 'utf8') return Buffer.from(s, 'utf8');
  if (enc === 'utf-16le') return Buffer.from(s, 'utf16le');
  if (enc === 'utf-16be') return Buffer.from(s, 'utf16le').swap16();
  return encodeLegacy(s, enc);
}
// Text written back the way a file was: the same format, with its byte order mark if it had one. like: what decodeText gave.
export const encodeLike = (text, like) => encodeText(`${like?.bom ? '\ufeff' : ''}${text ?? ''}`, like?.enc);
export const formatNote = (enc) => (enc && enc !== 'utf8' ? ` (saved as ${encodingName(enc)}, kept that way)` : '');
