// What edit_image writes on a picture, hides in it, and puts together (roadmap item T89): the arguments read, and the places found. The drawing is
// in the picture page (lib/media/renderhost.js editPicture). Something that should be hidden and isn't found is an error, never a picture that
// looks as if it were safe to share.
import { decodePng } from '../vision/image.js';

const num = (v) => { const n = Number(v); return v !== '' && v !== null && v !== undefined && Number.isFinite(n) ? n : NaN; };
const asJson = (v, what) => { if (typeof v !== 'string' || !/^\s*[{[]/.test(v)) return v; try { return JSON.parse(v); } catch { throw new Error(`${what} is not valid JSON.`); } };
const list = (v) => (v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? v : [v]);

// ---- words on the picture: "Happy Birthday", or [{ text, at, size, color }]
const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%/]+\))$/i;
// "white with dark edge", "#FFFFFF with #000000 edge", "bright red": the first color that is named there (qwen3.5:4b)
const NAMED = /#[0-9a-f]{3,8}\b|rgba?\([\d\s.,%/]+\)|\b(?:white|black|red|green|blue|yellow|orange|pink|purple|brown|gr[ae]y|gold|silver|navy|teal|lime|cyan|magenta|maroon|olive|beige|turquoise|violet|indigo|crimson|coral|salmon)\b/i; const oneColor = (v) => { const s = String(v ?? '').trim(); return !s || COLOR.test(s) ? s : NAMED.exec(s)?.[0] || s; };
function place(at, what) {
  if (at && typeof at === 'object') at = `${at.x},${at.y}`; const s = String(at ?? '').toLowerCase().trim(); if (!s) return { v: 'bottom', h: 'center' };
  const xy = /^(-?\d+(?:\.\d+)?)\s*(%|px)?\s*[,;x ]\s*(-?\d+(?:\.\d+)?)\s*(%|px)?$/.exec(s); if (xy) return { x: Number(xy[1]), xp: xy[2] === '%', y: Number(xy[3]), yp: (xy[4] || xy[2]) === '%' };
  const v = /top|upper|above|oben/.test(s) ? 'top' : /bottom|lower|below|under|unten/.test(s) ? 'bottom' : 'center'; const h = /left|links/.test(s) ? 'left' : /right|rechts/.test(s) ? 'right' : 'center';
  if (v === 'center' && h === 'center' && !/center|centre|middle|mid|mitte/.test(s)) throw new Error(`${what}: "${at}" is no place. Use top, center, bottom, top left, bottom right…, or "x,y" in pixels or percent.`); return { v, h };
}
export function textsOf(args) {
  const all = list(asJson(args.text ?? args.texts ?? args.caption, 'text')); const out = [];
  for (const t of all) {
    const o = t && typeof t === 'object' ? t : { text: t }; const text = String(o.text ?? o.words ?? '').replace(/\\n/g, '\n').replace(/\r\n?/g, '\n').trim(); if (!text) continue; if (text.length > 2000) throw new Error('text is too long for a picture: at most 2,000 characters.');
    const color = oneColor(o.color ?? args.text_color); if (color && !COLOR.test(color)) throw new Error(`text_color "${color}" is no color, such as "white" or "#e02030".`); const plate = oneColor(o.background ?? args.text_background); if (plate && !COLOR.test(plate)) throw new Error(`text_background "${plate}" is no color.`);
    const s = String(o.size ?? args.text_size ?? '').trim(); const m = /^(\d+(?:\.\d+)?)\s*(%|px|pt)?$/i.exec(s); if (s && (!m || !(Number(m[1]) > 0))) throw new Error(`text_size "${s}" is a number of pixels, or a part of the picture's height such as "10%".`);
    out.push({ text, at: place(o.at ?? o.position ?? args.text_at ?? args.text_position, 'text_at'), color, plate, size: m ? { n: Number(m[1]), part: m[2] === '%' } : null });
  }
  return out;
}

// ---- what is to be hidden: "faces", "number plates", words as they stand in the picture, or areas
const FACES = /^(?:the |all |every )?(?:faces?|heads?|persons?|people|everyone|everybody|gesichter?)\.?$/i; const PLATES = /^(?:the |all |every )?(?:(?:number|licen[cs]e|car|registration)[ -]?plates?|plates?|kennzeichen)\.?$/i;
export function hidesOf(args) {
  const given = asJson(args.hide ?? args.blur ?? args.censor, 'hide'); const all = Array.isArray(given) && given.length === 4 && given.every((x) => !Number.isNaN(num(x))) ? [given] : list(given); const out = [];
  for (const h of all) {
    if (Array.isArray(h)) { out.push({ box: { x: h[0], y: h[1], width: h[2], height: h[3] } }); continue; }
    if (h && typeof h === 'object') { if (h.text !== undefined) out.push({ text: String(h.text) }); else if (h.faces) out.push({ faces: true }); else out.push({ box: h }); continue; }
    const s = String(h ?? '').trim(); if (!s) continue; if (FACES.test(s)) { out.push({ faces: true }); continue; } if (PLATES.test(s)) { out.push({ plates: true }); continue; }
    const four = s.split(/\s*,\s*/); if (four.length === 4 && four.every((x) => /^-?\d+(?:\.\d+)?\s*(?:%|px)?$/i.test(x))) { out.push({ box: { x: four[0], y: four[1], width: four[2], height: four[3] } }); continue; }
    if (/[,;]/.test(s) && s.split(/\s*[,;]\s*(?:and )?/).every((x) => FACES.test(x) || PLATES.test(x))) { for (const x of s.split(/\s*[,;]\s*(?:and )?/)) out.push(FACES.test(x) ? { faces: true } : { plates: true }); continue; }
    out.push({ text: s.replace(/^(?:the )?(?:text|words?|name)\s*[:=]\s*/i, '').replace(/^["“']([\s\S]*)["”']$/, '$1') });
  }
  return out;
}
export const hideWay = (v) => { const s = String(v ?? '').toLowerCase(); if (!s) return 'blur'; if (/blur|soft/.test(s)) return 'blur'; if (/pix|mosaic|block/.test(s)) return 'pixels'; if (/black|bar|solid|fill|cover|box/.test(s)) return 'black'; throw new Error('hide_with is "blur", "pixels" or "black".'); };

// Words in what was read from the picture: every place where they stand, a little wider on each side. Spaces and dots don't count, and a 0 is an O.
const like = (c) => ({ o: '0', i: '1', l: '1', '|': '1' }[c] || c); const signs = (s) => { const out = []; [...String(s)].forEach((c, i) => { const l = c.toLowerCase().normalize('NFKC'); if (/[\p{L}\p{N}|]/u.test(l)) out.push([like(l), i]); }); return out; };
// A piece of a line, from a to b along it, as an upright box with some room around it: a line that slopes needs more of it.
function piece(l, a, b, more) { const k = ((l.tilt || 0) * Math.PI) / 180; const w = b - a + l.h * more; const h = l.h * (1 + more); const d = (a + b) / 2 - l.w / 2; const cx = l.x + l.w / 2 + d * Math.cos(k); const cy = l.y + l.h / 2 + d * Math.sin(k); const W = w * Math.cos(k) + h * Math.abs(Math.sin(k)); const H = w * Math.abs(Math.sin(k)) + h * Math.cos(k); return { x: cx - W / 2, y: cy - H / 2, width: W, height: H }; }
export function wordsAt(lines, words) {
  const want = signs(words).map(([c]) => c).join(''); const out = []; if (!want) return out;
  for (const l of lines) { if (l.x === undefined) continue; const have = signs(l.text); const all = have.map(([c]) => c).join(''); const n = [...l.text].length || 1; for (let at = all.indexOf(want); at >= 0; at = all.indexOf(want, at + 1)) { const a = have[at][1]; const b = have[at + want.length - 1][1] + 1; const one = l.w / n; out.push(piece(l, Math.max(0, (a - 0.7) * one), Math.min(l.w, (b + 0.7) * one), 0.5)); } }
  return out;
}
// A line that looks like a number plate: 4 to 9 letters and digits, never more than three letters in a row, and wider than high. (What is read
// has small letters now and then: "B xy 1234".)
export const plateLines = (lines) => lines.filter((l) => { const t = l.text.trim(); const n = (t.match(/[\p{L}\d]/gu) || []).length; return l.x !== undefined && l.w > l.h * 1.8 && l.w < l.h * 9 && n >= 4 && n <= 9 && /\d/.test(t) && /\p{L}/u.test(t) && /^[\p{L}\d](?:[\p{L}\d]|[ .·:•-]{1,2}(?=[\p{L}\d]))*$/u.test(t) && !/\p{L}{4,}/u.test(t) && !/^\d{1,2}[:.]\d{2}/.test(t); });

// The same place read by several passes counts once (all of their boxes are covered).
const apart = (list) => { const kept = []; for (const b of list) { const w = b.width ?? b.w; const h = b.height ?? b.h; if (!kept.some((k) => { const ix = Math.min(k.x + (k.width ?? k.w), b.x + w) - Math.max(k.x, b.x); const iy = Math.min(k.y + (k.height ?? k.h), b.y + h) - Math.max(k.y, b.y); return ix > 0.3 * Math.min(w, k.width ?? k.w) && iy > 0.3 * Math.min(h, k.height ?? k.h); })) kept.push(b); } return kept; };
// Where everything is. look(): the picture as PNG bytes and how much smaller it is; the boxes come back in the picture's own pixels.
export async function findHides(hides, { width, height, look, boxOf, signal, faces, read }) {
  const out = []; const said = []; let seen = null; let lines = null; let every = []; const shot = async () => { if (!seen) { const r = await look(3000); seen = { png: r.png, k: width / r.width }; } return seen; }; const big = (b, k) => ({ x: b.x * k, y: b.y * k, width: b.width * k, height: b.height * k });
  const words = async () => { if (!lines) { const { png, k } = await shot(); const img = decodePng(png); const [r] = await read([{ name: 'picture', img: { w: img.w, h: img.h, data: img.data } }], { signal }); if (!r.ok) throw new Error(`The text in the picture could not be read (${r.error}), so nothing was hidden.`); const full = (l) => (l.x === undefined ? l : { ...l, x: l.x * k, y: l.y * k, w: l.w * k, h: l.h * k }); lines = r.lines.map(full); every = [...lines, ...(r.seen || []).map(full)]; } return every; };
  for (const h of hides) {
    if (h.box) { out.push(boxOf(h.box)); said.push('an area'); continue; }
    if (h.faces) { const { png, k } = await shot(); const found = await faces(png, { signal }); if (!found.length) throw new Error('No face was found in this picture, so nothing was saved. If you see one, give its place: hide "x,y,width,height" in pixels or percent.'); out.push(...found.map((f) => ({ ...big(f, k), round: true }))); said.push(`${found.length} face${found.length === 1 ? '' : 's'}`); continue; }
    const all = await words(); if (h.plates) { const p = plateLines(all); if (!p.length) throw new Error('No number plate could be read in this picture, so nothing was saved. Give its place: hide "x,y,width,height" in pixels or percent, or the letters that stand on it.'); out.push(...p.map((l) => piece(l, 0, l.w, 0.9))); said.push([...new Set(apart(p).map((l) => `the number plate ${l.text.trim()}`))].join(', ')); continue; }
    const at = wordsAt(all, h.text); if (!at.length) { const read1 = lines.map((l) => l.text).join(' / ').slice(0, 300); throw new Error(`"${h.text}" was not found in the text of this picture, so nothing was saved. ${read1 ? `What was read: ${read1}` : 'No text could be read in it'}. Give its place instead: hide "x,y,width,height" in pixels or percent.`); }
    const places = apart(at).length; out.push(...at); said.push(`"${h.text}"${places > 1 ? ` (${places} times)` : ''}`);
  }
  return { boxes: out.map((b) => { const x = Math.max(0, Math.floor(b.x)); const y = Math.max(0, Math.floor(b.y)); return { x, y, width: Math.min(width, Math.ceil(b.x + b.width)) - x, height: Math.min(height, Math.ceil(b.y + b.height)) - y, round: !!b.round }; }).filter((b) => b.width > 0 && b.height > 0), said };
}
