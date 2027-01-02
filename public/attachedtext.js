// A text file attached to a message, as a model gets it. A long one went along with its first 120,000 letters, more than a small model can read
// at once: there was no answer, only "the prompt is longer than the context length". And what came after those letters was gone, for every model
// (2026-12-30). Now the chat keeps all of it, the model gets what fits (the beginning, and the places the message is about, with their line
// numbers), and it reads or searches the rest with read_attachment. For the window, the phone and the terminal.
import { MAX_TEXT } from './cuttext.js';
import { isStopword } from './plugins/lang.js';

export const READ_ATTACHMENT = 'read_attachment';
export const READ_ATTACHMENT_DESCRIPTION = 'Read more of a long text file the user attached to this chat (you were shown only what fits). query: words to find in it: the places that fit best, with their line numbers, and how often the words occur. offset and limit: read on from that line.';
export const READ_ATTACHMENT_PARAMS = { type: 'object', properties: { name: { type: 'string', description: 'The attached file, when there are several' }, query: { type: 'string', description: 'Words as they stand in the file, e.g. "notice period" or "page 200"' }, offset: { type: 'integer', description: 'Start at this line (in a file that is one long line: at this letter)' }, limit: { type: 'integer', description: 'How many lines' } } };
const answerOf = (limit) => Math.max(3000, Math.min(12000, Math.round(limit * 0.36))); // letters one call brings (an eighth of what the model can read)

// How many letters of attached text a request may carry: two fifths of what the model can read, about three letters to a token; less with a small
// window, where the rules and tools alone take a third.
export const attachedRoom = (limit) => { const n = Number(limit) || 8192; return Math.max(4000, Math.min(MAX_TEXT, Math.round(n * (n < 40000 ? 0.3 : 0.4) * 3))); };
// Fairly shared: what a short one doesn't need goes to the long ones.
function shares(lengths, room) {
  const out = lengths.map(() => 0); let left = room; let open = lengths.map((n, i) => [n, i]).sort((a, b) => a[0] - b[0]);
  while (open.length) { const [n, i] = open[0]; const each = Math.floor(left / open.length); out[i] = Math.min(n, each); left -= out[i]; open = open.slice(1); } return out;
}
const textsOf = (m) => (m?.attachments || []).filter((a) => (a.kind === 'text' || a.kind === 'folder') && typeof a.text === 'string');
// Every text file of a chat as it is, newest first: for what counts and calculates (public/exactly.js, public/codebox.js).
export const rawTexts = (messages) => [...(messages || [])].reverse().filter((m) => m.role === 'user').flatMap((m) => textsOf(m).filter((a) => a.kind === 'text').map((a) => ({ name: a.name, text: a.text })));

// ---- the places a question is about
const WORDS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]+|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])[\p{L}\p{M}\p{N}])+/gu;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u; const LANGS = ['en', 'de', 'es', 'fr', 'id', 'pt', 'ru'];
const ASKING = new Set('file document attached attachment page pages line lines text tell show find give please summarize summary explain datei dokument seite seiten zeile archivo documento página fichier dokumen halaman berkas arquivo файл документ страница'.split(' '));
// "page 200", "Seite 200", "halaman 200", "200ページ", "slide 12": documents have a line of their own for that (lib/extract.js: "--- Page 200 ---").
const MARKS = [['page', /(?:\bpages?|\bp\.|\bseiten?|\bp[aá]ginas?|\bhalaman|\bhal\.?|(?<!\p{L})страниц\p{L}*|(?<!\p{L})стр\.?)\s*(\d+)|第?\s*(\d+)\s*(?:ページ|頁|页|페이지|쪽)/giu], ['slide', /(?:\bslides?|\bfolien?|\bdiapositivas?|\bdiapositives?|\bsalindia|(?<!\p{L})слайд\p{L}*)\s*(\d+)|(\d+)\s*(?:枚目のスライド|번째 슬라이드)|第?\s*(\d+)\s*(?:张幻灯片|張投影片)/giu]];
const marksOf = (ask) => MARKS.flatMap(([kind, re]) => [...String(ask || '').matchAll(re)].map((m) => `${kind} ${m.slice(1).find(Boolean)}`));
function termsOf(ask) {
  const out = new Map(marksOf(ask).map((m) => [m, 4])); const low = String(ask || '').toLowerCase().normalize('NFKC'); const all = low.match(WORDS) || [];
  all.forEach((w, i) => {
    if (CJK.test(w)) { for (let k = 0; k < Math.max(1, w.length - 1); k++) out.set(w.slice(k, k + 2), 1); return; }
    if (/^\d+/.test(w) && out.size && [...out.keys()].some((k) => k.endsWith(` ${w.replace(/\D+$/, '')}`))) return; if (/^\d+$/.test(w)) { const named = all[i - 1]; out.set(named && /^\p{L}{3,}$/u.test(named) ? `${named} ${w}` : w, named ? 3 : 1); return; } // ("page 200" is one thing)
    if (w.length < 3 || ASKING.has(w) || LANGS.some((l) => isStopword(w, l))) return; out.set(w.length > 5 && !/\d/.test(w) ? w.slice(0, Math.max(5, w.length - 3)) : w, 1); // (the beginning of a long word: "refunds" finds "refund"; "call17" is not "call1")
  });
  return [...out].slice(0, 24);
}
// Every place of a word in the text, where a word begins (letters without spaces between words: anywhere)
function placesOf(low, term) {
  const at = []; const free = CJK.test(term); const digits = /\d$/.test(term); const isWord = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  for (let i = low.indexOf(term); i >= 0 && at.length < 20000; i = low.indexOf(term, i + term.length)) if ((free || !isWord(low[i - 1])) && !(digits && /\d/.test(low[i + term.length] || ''))) at.push(i); return at;
}
const onlyLinks = (line) => /\]\(/.test(line) && line.replace(/\[[^\]]*\]\([^)]*\)/g, '').replace(/[-*\s|·•,:;]+/g, '').length < line.replace(/\s+/g, '').length * 0.25;
function withoutLinks(text, at) { let end = -1; let bad = false; return at.filter((p) => { if (p > end) { const a = text.lastIndexOf('\n', p - 1) + 1; end = text.indexOf('\n', p); if (end < 0) end = text.length; bad = onlyLinks(text.slice(a, Math.min(end, a + 4000))); } return !bad; }); }
const isTitle = (text, p) => /^(?:#{1,6} |={2,} )/.test(text.slice(text.lastIndexOf('\n', p - 1) + 1, p + 1)); // "## fs.statfs(path)"
function linesOf(text) { const starts = [0]; for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1); return starts; }
const lineAt = (starts, pos) => { let a = 0; let b = starts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (starts[m] <= pos) a = m; else b = m - 1; } return a; };

// Pieces of about `size` letters, whole lines where there are lines, the best first: [{ from, to, score }] (places in the text).
// titles: a word in a heading counts three times (in a long manual, the part about fs.statfs is the one that is called so). links: false: a line
// that is only links (a table of contents, a menu) has all the words and says nothing.
export function bestPlaces(text, ask, { size = 1200, skip = 0, titles = false, links = true } = {}) {
  const terms = termsOf(ask); if (!terms.length) return []; const low = text.toLowerCase().normalize('NFC'); const src = low.length === text.length ? low : text.toLowerCase(); const count = Math.ceil(text.length / size); const found = new Map(); let sure = 0;
  for (const [term, weight] of terms) {
    const at = links ? placesOf(src, term) : withoutLinks(text, placesOf(src, term)); if (!at.length) continue; sure++; const per = new Map(); for (const p of at) { const k = Math.floor(p / size); const e = per.get(k) || { n: 0, first: p }; e.n++; if (titles && !e.title && isTitle(text, p)) { e.title = true; e.first = p; } per.set(k, e); }
    const rare = Math.log(1 + count / per.size); for (const [k, e] of per) { const f = found.get(k) || { score: 0, first: e.first, hits: 0 }; f.score += weight * rare * (1 + Math.log(e.n)) * (e.title ? 3 : 1); f.hits += weight > 2 || e.title ? 2 : 1; f.first = e.title ? e.first : f.title ? f.first : Math.min(f.first, e.first); f.title ||= !!e.title; found.set(k, f); }
  }
  const need = terms.length >= 4 && sure >= 2 ? 2 : 1; // (one word of a long question alone says little)
  return [...found.values()].filter((f) => f.hits >= need && f.first >= skip).map((f) => {
    const top = text.lastIndexOf('\n', f.first) + 1; if (text.startsWith('--- ', top)) { const next = text.indexOf('\n--- ', f.first); return { from: top, to: Math.min(next < 0 ? text.length : next, top + 6000), score: f.score }; } // (a whole page)
    let from = titles && f.title ? top : text.lastIndexOf('\n', Math.max(0, f.first - size * 0.25)) + 1; if (f.first - from > size) from = Math.max(0, f.first - Math.round(size * 0.25)); let to = text.indexOf('\n', from + size); if (to < 0 || to - from > size * 2) to = Math.min(text.length, from + size); return { from, to, score: f.score };
  }).sort((a, b) => b.score - a.score || a.from - b.from);
}
// The best places that fit into `room` letters, in the order of the text, each under its line numbers.
function placesText(text, places, room, starts) {
  const took = []; let left = room; for (const p of places) { const n = p.to - p.from + 24; if (n > left) { if (took.length) continue; p.to = p.from + Math.max(200, left - 24); } if (took.some((x) => p.from < x.to && x.from < p.to)) continue; took.push(p); left -= p.to - p.from + 24; if (left < 300) break; }
  took.sort((a, b) => a.from - b.from); return took.map((p) => `[${starts.length > 3 ? `lines ${lineAt(starts, p.from) + 1}-${lineAt(starts, Math.max(p.from, p.to - 1)) + 1}` : `letters ${p.from + 1}-${p.to}`}]\n${text.slice(p.from, p.to).replace(/\s+$/, '')}`).join('\n…\n');
}
const n = (x) => Number(x).toLocaleString('en-US');
// The parts of a long page or document that a question is about, each under its line numbers, in the order of the text ('' when none fits).
// What fits far less than the best place is left out.
export function partsAbout(text, ask, room = 9000) {
  let places = bestPlaces(text, ask, { titles: true, links: false }); if (!places.length) places = bestPlaces(text, ask, { titles: true });
  places = places.filter((p) => p.score >= places[0].score * 0.35); return places.length ? placesText(text, places, room, linesOf(text)) : '';
}

// What of a text goes along: all of it, or what fits. ask: the message it is for. canRead: the model has read_attachment.
export function fitText(text, room, { ask = '', canRead = false } = {}) {
  if (text.length <= room) return text; const starts = linesOf(text); const places = bestPlaces(text, ask); let end = Math.floor(places.length ? room * 0.4 : room * 0.94); const line = text.lastIndexOf('\n', end); if (line > end * 0.6) end = line;
  const after = places.filter((p) => p.from >= end); const rest = after.length ? placesText(text, after, room * 0.55, starts) : ''; const more = Math.min(rest ? Math.min(...after.map((p) => p.from)) : text.length, Math.floor(room * 0.94) - rest.length); if (more > end) { const at = text.lastIndexOf('\n', more); end = at > end ? at : line > 0 ? end : more; } // (what the places leave over goes to the beginning)
  const size = `${starts.length > 3 ? `${n(starts.length)} lines, ` : ''}${n(text.length)} letters`;
  return `${text.slice(0, end)}\n…${rest ? `\n${rest}\n…` : ''}\n[This file is longer than you can read at once (${size}). Above: its beginning, to ${starts.length > 3 ? `line ${n(lineAt(starts, end - 1) + 1)}` : `letter ${n(end)}`}${rest ? ', and the places that fit this message' : ''}. ${canRead ? `The rest is not lost: ${READ_ATTACHMENT} finds words in it (query) or reads on from a line (offset). Use it before you say that something isn't in the file.` : 'If the answer could be in a part you have not seen, say so.'}]`;
}
// The texts of one message: [[attachment, what goes along], …]
export function attachedTexts(m, limit, { canRead = false, ask = m?.content || '' } = {}) { const list = textsOf(m); const room = shares(list.map((a) => a.text.length), attachedRoom(limit)); return list.map((a, i) => [a, fitText(a.text, Math.max(1500, room[i]), { ask, canRead: canRead && a.kind === 'text' })]); }
// The long ones of a chat, newest first: those that a model with this limit wasn't shown whole. They bring read_attachment along.
// (also every one a summary took the place of: hidden)
export function longTexts(messages, limit) { const out = []; for (const m of [...(messages || [])].reverse()) { if (m.role !== 'user') continue; const list = textsOf(m); const room = shares(list.map((a) => a.text.length), attachedRoom(limit)); list.forEach((a, i) => { if (a.kind === 'text' && (m.hidden || a.text.length > Math.max(1500, room[i]))) out.push(a); }); } return out; }

// A later question about a file from before: the places that fit it, for the newest message (a small model rarely looks by itself). '' when none do.
export function laterPlaces(messages, limit, ask) {
  const long = longTexts(messages, limit); const out = []; let room = Math.min(8000, Math.round(attachedRoom(limit) / 4));
  for (const a of long.slice(0, 3)) { const places = bestPlaces(a.text, ask); if (!places.length || places[0].score < 3 || room < 600) continue; const t = placesText(a.text, places, room, linesOf(a.text)); room -= t.length; out.push(`From the attached file “${a.name}”, the places that fit this message:\n${t}`); }
  return out.length ? `[${out.join('\n\n')}\n(Looked up by Comedy Harness. ${READ_ATTACHMENT} finds more.)]` : '';
}

// Is this message about something the chat has (it brings a file, a picture or a sound, or its words fit a text from before)? Then the web isn't
// asked first.
export const asksAttached = (messages, m, ask, limit = 32768) => !/\b(?:web|online|internet|google|search (?:for|the)|latest|news)\b/i.test(ask) && ((m?.attachments || []).length > 0 || !!laterPlaces((messages || []).filter((x) => x !== m), limit, ask));
// read_file for a name that is no file but attached here: where it is. '' otherwise.
export const attachedHint = (messages, file) => { const name = String(file || '').split(/[\\/]/).pop().toLowerCase(); const a = name && (messages || []).flatMap(textsOf).find((x) => x.kind === 'text' && x.name.toLowerCase() === name); return a ? ` “${a.name}” is attached to this chat, not in the folder: ${READ_ATTACHMENT} reads it.` : ''; };
// The tool itself. list: every attached text of the chat, newest first.
export function readAttachment(messages, a = {}, limit = 32768) {
  const ANSWER = answerOf(limit);
  const list = [...(messages || [])].reverse().filter((m) => m.role === 'user').flatMap((m) => textsOf(m).filter((x) => x.kind === 'text')); if (!list.length) return { ok: false, output: 'No text file is attached to this chat.' };
  const want = String(a.name || '').trim().toLowerCase().replace(/^.*[\\/]/, ''); const pick = want ? list.find((x) => x.name.toLowerCase() === want) || list.find((x) => x.name.toLowerCase().includes(want) || want.includes(x.name.toLowerCase())) : [...list].sort((x, y) => y.text.length - x.text.length)[0];
  if (!pick) return { ok: false, output: `No attached file is called "${a.name}". Attached: ${list.map((x) => x.name).join(', ')}.` }; const { text } = pick; const starts = linesOf(text); const query = String(a.query || '').trim(); const head = `${pick.name} (${n(starts.length)} lines, ${n(text.length)} letters)`;
  const q = query.toLowerCase().replace(/^["“„]|["”]$/g, '').trim();
  if (q) {
    const low = text.toLowerCase(); const flat = starts.length <= 3; let times = 0; const on = []; const hits = []; for (let i = low.indexOf(q); i >= 0; i = low.indexOf(q, i + q.length)) { times++; const l = flat ? i + 1 : lineAt(starts, i) + 1; if (on.at(-1) !== l && on.length < 40) { on.push(l); hits.push(i); } }
    const around = (p) => { const l = lineAt(starts, p); const near = starts[Math.max(0, l - 2)]; const from = p - near > 600 ? p - 400 : near; return { from, to: Math.min(text.length, Math.max(p + 200, Math.min(starts[l + 4] ?? text.length, from + 1200))) }; }; const exact = times ? hits.slice(0, 12).map(around) : bestPlaces(text, query);
    if (!exact.length) return { ok: true, output: `${head}: nothing in it fits "${query}". Try other words, in the language of the file, or read on with offset.` };
    return { ok: true, output: `${head}. ${times ? `"${q}" occurs ${n(times)} time${times === 1 ? '' : 's'}, ${flat ? 'at letter' : 'on line'} ${on.map(n).join(', ')}${on.length >= 40 ? ' and more' : ''}.` : `"${q}" is not in it word for word; these places fit best:`}\n\n${placesText(text, exact, ANSWER, starts)}` };
  }
  const from = Math.max(1, Math.round(Number(a.offset)) || 1); if (starts.length <= 3 && from <= text.length) { const end = Math.min(text.length, from - 1 + ANSWER); return { ok: true, output: `${head}, one long line, from letter ${n(from)}:\n${text.slice(from - 1, end)}${end < text.length ? `\n…(read on with offset ${end + 1}, or find words with query)` : '\n(the end of the file)'}` }; } if (from > starts.length) return { ok: false, output: `${head}: there is nothing at line ${n(from)}.` };
  const most = Math.max(1, Math.round(Number(a.limit)) || 2000); const out = []; let size = 0; let i = from - 1; for (; i < starts.length && out.length < most && size < ANSWER; i++) { const l = text.slice(starts[i], (starts[i + 1] ?? text.length + 1) - 1).replace(/\r$/, ''); const row = `${String(i + 1).padStart(5)}  ${l.length > 3000 ? `${l.slice(0, 3000)} …[line cut]` : l}`; out.push(row); size += row.length + 1; }
  return { ok: true, output: `${head}, from line ${n(from)}:\n${out.join('\n')}${i < starts.length ? `\n…(read on with offset ${i + 1})` : '\n(the end of the file)'}` };
}
