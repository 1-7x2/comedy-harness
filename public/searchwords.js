// What to search for (2027-01-01). The app used to put the user's sentence into the search as it was typed, and so did small
// models: "why are trees green?" brought the Australian green tree frog, and "who are the voice actors?" in a chat about Minecraft
// was searched without the word Minecraft. A person looks for what is behind the question, from several sides. So:
//   - what the app searches by itself before an answer is written by the chat's own model first, in one short request with the chat in
//     front of it (writeSearches): "what causes tree leaves to be green", "chlorophyll light absorption", ...
//   - web_search takes a list of searches (`queries`, public/coretools.js), and a model that only repeats the question gets the
//     results for better words with it (searchesFor)
// Measured on small models on 2026-12-29: gemma4:e4b 0.6 s, qwen3.5:4b 0.9 s, qwen2.5:3b 0.5 s. Shared by the page and the terminal.
// Pure: no browser or Node APIs.
import { detectLang } from './plugins/lang.js';

export const MOST_SEARCHES = 4;
const WRITER = `You write web searches. Read the chat and its last message. Write 3 different searches, one on each line, that together find the answer to the last message.
Each search: 3 to 8 key words that a good page about the answer would have in it, not a copy of the message. Each one looks at another side (the cause, the how, the facts or numbers). Names, versions and places exactly. Say what "it", "there" or "the second one" means. The language of the message.
Only the 3 lines, nothing else.`;
const clip = (t, n) => { const s = String(t || '').replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };
// turns: the chat as [{ role, text }], the newest last. -> the messages of that short request.
export function writerMessages(turns, now = new Date()) {
  const list = turns.filter((m) => (m.role === 'user' || m.role === 'assistant') && String(m.text || '').trim()); const last = list.at(-1); if (!last) return null;
  const talk = [...list.slice(-5, -1).map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${clip(m.text, 320)}`), `User: ${clip(last.text, 900)}`].join('\n');
  return [{ role: 'system', content: WRITER }, { role: 'user', content: `${talk}\n\n(Today: ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.) The 3 searches:` }];
}

const wordsOf = (t) => String(t || '').toLowerCase().normalize('NFC').replace(/[’']/g, '').match(/[\p{L}\p{M}\p{N}.+#]+/gu)?.map((w) => w.replace(/^\.+|\.+$/g, '')).filter(Boolean) || [];
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
// The words that say what it is about: without "what is the", "tell me", "please".
const FILLER = /^(?:what|whats|who|whos|whom|whose|which|when|where|why|how|is|are|was|were|be|do|does|did|can|could|would|should|will|the|a|an|of|to|for|in|on|at|me|my|you|your|i|it|its|please|pls|plz|tell|show|give|find|search|google|look|up|about|web|online|and|so|hey|hi|ok|okay|lol|apa|apakah|siapa|kenapa|mengapa|kapan|dimana|berapa|bagaimana|gimana|yang|di|ke|dari|itu|ini|dan|tolong|cari|carikan|qué|que|cuál|cual|quién|quien|cuándo|cuando|dónde|donde|por|cómo|como|es|son|el|la|los|las|un|una|de|warum|wieso|was|wer|wann|wo|wie|ist|sind|der|die|das|ein|eine|pourquoi|quel|quelle|quand|où|comment|est|sont|le|les|une|du|des)$/;
const core = (t) => wordsOf(t).filter((w) => !FILLER.test(w));
// Nothing but the question again? ("why are trees green" for "Why are trees green?", also in another order)
export function isCopy(query, asked) {
  const [q, a] = [wordsOf(query), wordsOf(asked)]; if (!q.length || !a.length) return false;
  if (NO_SPACES.test(asked)) return q.join('') === a.join('');
  const [x, y] = [new Set(core(query)), new Set(core(asked))]; if (!x.size || !y.size) return q.join(' ') === a.join(' ');
  return x.size === y.size && [...x].every((w) => y.has(w));
}
const alike = (a, b) => { const x = new Set(core(a)); const y = new Set(core(b)); if (!x.size || !y.size) return wordsOf(a).join(' ') === wordsOf(b).join(' '); let n = 0; for (const w of x) if (y.has(w)) n++; return n / (x.size + y.size - n) >= 0.8; };

// One search as somebody would type it: no number, no quotes around it, no words glued with dashes, at most twelve words.
export function tidySearch(line) {
  let s = String(line || '').replace(/<[^<>]*>/g, ' ').replace(/^\s*(?:[-*•–>]+|\(?\d{1,2}[.):]|(?:search|query|suche|búsqueda|pencarian|recherche|busca|поиск)(?:\s*\d{1,2})?\s*:)\s*/i, '').replace(/^\s*(?:search|query)\s*\d?\s*:\s*/i, '').replace(/\*\*|`/g, '').trim();
  s = s.replace(/^["“”'«„「]+|["“”'»「」]+$/g, '').replace(/[.。;,]+$/, '').trim();
  if (!/\s/.test(s) && (s.match(/[-_+]/g) || []).length >= 2 && !/[\\/:]/.test(s)) s = s.replace(/[-_+]+/g, ' '); // (why-is-the-sky-blue, qwen2.5:3b)
  return s.replace(/\s+/g, ' ').split(' ').slice(0, 12).join(' ').slice(0, 160);
}
// Names and numbers in a search that nobody in the chat has said: a small model makes some up (qwen3.5:4b invented a composer).
function strangeNames(search, talk) {
  // (a number nobody gave, too: "Season 6 rumors" for "is there a new season?". This year and the ones beside it are fine.)
  const digits = ` ${wordsOf(talk).join(' ')} `; const year = new Date().getFullYear(); const numbers = (search.match(/(?<![\p{L}\d.])\d+(?:\.\d+)*(?![\p{L}\d])/gu) || []).filter((n) => !digits.includes(` ${n} `) && !digits.includes(n) && Math.abs(Number(n) - year) > 2).length; if (numbers) return numbers;
  if (detectLang(search) === 'de') return 0; const w = search.split(/\s+/); const capital = (x) => /^[^\p{L}]*\p{Lu}\p{Ll}/u.test(x);
  if (w.length > 2 && w.filter(capital).length >= w.length - 1) return 0; // (Every Word Like This says nothing about names)
  const said = ` ${wordsOf(talk).join(' ')} `; return w.slice(1).filter((x) => capital(x) && !said.includes(` ${wordsOf(x)[0] || ''} `)).length;
}
// The model's lines as searches, the best first: what repeats the question or another one is out, what has names of its own comes last.
export function readSearches(text, { asked = '', talk = asked, most = 3 } = {}) {
  const lines = String(text || '').split(/\n|(?<=["”])\s*,\s*(?=["“])/).map(tidySearch).filter((s) => s.length > 1 && !/^(?:here (?:are|is)|sure|okay|ok|the 3 searches|searches)\b.{0,40}$|^(?:user|assistant)\s*:/i.test(s) && !/[:：]$/.test(s));
  const out = []; for (const s of lines) if (!out.some((x) => alike(x, s))) out.push(s);
  const own = out.filter((s) => !isCopy(s, asked)); const good = own.length ? own : out; const odd = new Map(good.map((s) => [s, strangeNames(s, `${talk} ${asked}`)]));
  const plain = good.filter((s) => !odd.get(s)); return [...plain, ...good.filter((s) => odd.get(s)).slice(0, plain.length ? 1 : most)].slice(0, most);
}

// The searches for the last message of a chat. ask(messages, { signal }) -> what the model answers; fallback: the words to take when it
// can't, or takes too long. Never throws, except when the turn was stopped.
export async function writeSearches(ask, { turns, fallback = '', signal, ms = 20_000, most = 3, now } = {}) {
  const messages = writerMessages(turns || [], now); const asked = String(turns?.at(-1)?.text || ''); if (!messages) return fallback ? [fallback] : [];
  const over = new AbortController(); const stop = () => over.abort(); signal?.addEventListener('abort', stop, { once: true }); const timer = setTimeout(stop, ms);
  try {
    const said = await Promise.race([ask(messages, { signal: over.signal }), new Promise((_, no) => { over.signal.addEventListener('abort', () => no(new Error('too slow')), { once: true }); })]);
    const list = readSearches(said, { asked, talk: (turns || []).map((m) => m.text).join('\n'), most }); if (list.length) return list;
  } catch (e) { if (signal?.aborted) throw e; } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
  return fallback ? [fallback] : [];
}

// What a model gave to web_search, as a list: `queries`, or `query` (also several in one: a list written as text, lines, "a; b").
export function searchList(args = {}) {
  const from = (v) => (Array.isArray(v) ? v.flatMap(from) : v && typeof v === 'object' ? from(v.query ?? v.q ?? v.text ?? '') : [String(v ?? '')]);
  let list = from(args.queries).concat(from(args.query)).map((s) => s.trim()).filter(Boolean);
  list = list.flatMap((s) => { if (/^\[[\s\S]*\]$/.test(s)) { try { const l = JSON.parse(s); if (Array.isArray(l)) return l.flatMap(from); } catch { /* no list */ } } return s.includes('\n') ? s.split('\n') : [s]; });
  const out = []; for (const s of list.map((x) => x.replace(/^["“”]+(?=[^"“”]*["“”]+$)|(?<=^[^"“”]*)["“”]+$/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean)) if (!out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s.slice(0, 400)); return out.slice(0, MOST_SEARCHES);
}
// What the models read: every result with its number, and from several searches, what each one found under it.
// Nearly the same search once more: the same words in another order, or one word more that asks for nothing else. comedy:4b looked eight
// times for "Minecraft Dungeons voice actors (full list | complete list | cast | Wikipedia …)" and got the same pages every time (2027-01-02).
const SHAPE = /^(?:full|complete|entire|whole|list|all|info|information|detail|official|website|site|page|wiki|wikipedia|online|result|lengkap|daftar|semua|resmi|completa?|completo|lista|todo|oficial|liste|complète?|complet|officielle?|vollständige?|alle|offizielle?)$/;
function sideOf(q) {
  const t = String(q || '').replace(/\b(?:site|inurl|intitle):\S+/gi, ' ').replace(/\b(?:OR|AND)\b/g, ' '); if (NO_SPACES.test(t)) { const c = [...t.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '')]; return new Set(c.slice(1).map((x, i) => c[i] + x)); }
  return new Set(wordsOf(t).filter((w) => !FILLER.test(w)).map((w) => (w.length > 3 ? w.replace(/(?<=[^s])s$/, '') : w)).filter((w) => !SHAPE.test(w)));
}
export function nearSearch(a, b) {
  const A = sideOf(a); const B = sideOf(b); if (!A.size || !B.size) return tidySearch(a).toLowerCase() === tidySearch(b).toLowerCase();
  const more = [...A].filter((w) => !B.has(w)).concat([...B].filter((w) => !A.has(w))); return !more.length || (more.length === 1 && Math.min(A.size, B.size) >= 3 && !/\d|^(?:i[ivx]|[vx]i{0,3}|ii+)$/.test(more[0])); // (a version, a year or part II is another question)
}
// What the third such search is answered with. before: the earlier ones; found: [{ title, url }] of this answer.
export const sameSearchText = (again, before, found) => `Not searched: this answer has looked for nearly the same twice already (${searchesText(before.slice(-3))}), and other words for the same thing bring the same pages. ${found.length ? 'Read one of the pages it found with web_fetch, search' : 'Search'} for something clearly different, or answer with what you have and say plainly what you did not find.${found.length ? `\n\nFound before: ${found.slice(0, 6).map((x) => `${x.title} (${x.url})`).join('; ')}.` : ''}`;
export const resultsText = (results) => { const several = new Set(results.map((x) => x.search || '')).size > 1; return results.map((x, i) => `${several && x.search !== results[i - 1]?.search ? `Search “${x.search}”:\n` : ''}[${i + 1}] ${x.title}${x.date ? ` (${x.date})` : ''}\n${x.url}\n${x.snippet}`).join('\n\n'); }; // (the day the page was published or changed last, where it is known)
// That text again as one part for each search: [{ query, text }]. searches: what was searched, in order.
export function partsOf(text, searches) {
  const src = String(text || ''); if (searches.length < 2) return [{ query: searches[0] || '', text: src }];
  const at = searches.map((q) => { const head = `Search “${q}”:\n`; const i = src.startsWith(head) ? 0 : src.indexOf(`\n${head}`); return i < 0 ? -1 : i; });
  return searches.map((query, i) => { if (at[i] < 0) return { query, text: '' }; const next = at.filter((x) => x > at[i]).sort((a, b) => a - b)[0]; return { query, text: src.slice(at[i], next).replace(/^\n?Search “[^\n]*”:\n/, '').trim() }; });
}
// "“a”, “b” and “c”", for a line in the chat.
export const searchesText = (list) => list.map((q) => `“${q}”`).join(', ');
// A message in the chat's language that is worth a better search than its own words: a question of more than a word or two.
export const worthRewriting = (asked) => { const w = wordsOf(asked); return NO_SPACES.test(asked) ? String(asked).trim().length >= 6 : w.length >= 3 && w.some((x) => FILLER.test(x)); }; // ("Silksong characters" is a search already)
