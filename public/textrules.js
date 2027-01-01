// Text rules shared by the page and the local server:
//   - isRelevant / keepRelevant: drop web results that are not about what was asked
//     ("Why are small things cute like cats and dogs?" must not bring back the cartoon "2 Stupid Dogs");
//   - fixNames: keep names spelled the way the user spelled them ("Delta Rune" -> "Deltarune");
//   - recallChats: find earlier conversations the user is referring to.
// The past-chat rule follows Gemini's agent (mapped with REA from the Antigravity language server):
// read earlier conversations only when the user refers to one, and treat them as a starting point.
// Not just English: the little words of the text's own language are left out too (plugins/lang.js), accents are
// ignored when comparing ("café" = "cafe"), and the question and recall patterns know Indonesian, Spanish,
// Portuguese, French, German and Italian.
import { detectLang, isStopword } from './plugins/lang.js';
import { pathTo } from './sessiontree.js';

const plain = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC'); // (NFC again: 한 and ガ would stay in pieces)
const STOP = new Set(('the a an and or but of to in on at for with from by as is are was were be been being am i im me my mine we our us you your '
  + 'it its this that these those they them their he she his her so just also please now then very really there here what whats which who whom '
  + 'whose when where why how will would can could should do does did not no yes if than then like such some any about into over more most much '
  + 'many get got tell show give find search look up info information thing things stuff make makes made want need know').split(' '));
export const stem = (w) => {
  if (w.length > 5 && /ing$/.test(w)) return w.slice(0, -3);
  if (w.length > 4 && /ies$/.test(w)) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /ed$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
  return w;
};
const wordsOf = (t) => plain(String(t).toLowerCase()).replace(/[’']/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
// The words that carry the meaning of a question: "Why are small things cute like cats?" -> small, cute, cat.
// ("¿Por qué los gatos son tan lindos?" -> gatos, lindos: the Spanish little words are left out too.)
export function keyTerms(text, extraStop) {
  const out = new Set();
  const lang = detectLang(text);
  for (const w of wordsOf(text)) {
    if (STOP.has(w) || (lang !== 'en' && isStopword(w, lang)) || extraStop?.has(w) || (w.length < 2 && !/\d/.test(w))) continue;
    out.add(lang === 'en' ? stem(w) : w); // the English endings (-ing, -s) mean nothing in "kucing"
  }
  return out;
}
// Chinese, Japanese and Thai have no spaces between the words, and Korean and Russian change a word's ending: a word is looked for
// inside the text there, and a whole sentence as its pairs of letters ("先週の会議" → 先週, 週の, の会, 会議).
const JOINED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const RUN = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]{4,}$/u;
const inPairs = (terms) => new Set([...terms].flatMap((t) => { const c = RUN.test(t) ? [...t] : []; const pairs = c.slice(1).map((x, i) => c[i] + x).filter((p) => !/^\p{Script=Hiragana}{2}$/u.test(p)); return pairs.length ? pairs : [t]; }));
// (the index of the chats knows whole words of Latin letters: any other word is looked for in the chats themselves)
export const inIndex = (terms) => ![...terms].some((t) => /[^\u0000-\u024f]/.test(t));
const needed = (n) => Math.min(3, Math.max(1, Math.ceil(n * 0.4)));
function hits(terms, text) {
  const raw = plain(String(text).toLowerCase().replace(/[’']/g, ''));
  const have = keyTerms(raw);
  let n = 0;
  for (const t of terms) if (have.has(t) || (t.length >= (JOINED.test(t) ? 2 : 5) && raw.includes(t))) n++;
  return n;
}

// ------------------------------------------------------------------ web results
// A result is about the question when it shares enough of the question's key words.
// Words that say what kind of answer is wanted, not what the question is about.
const GENERIC = new Set(('latest newest new recent recently current currently today news update best top good chapter episode part version character cast bos boss season level member song album release date developer creator author patch called name list main made make '
  // the same kind of words in Indonesian, Spanish, Portuguese, French, German and Italian (accents left off)
  + 'terbaru baru terbaik karakter tokoh bab musim versi rilis pembuat daftar nama lagu '
  + 'ultimo ultima nuevo nueva mejor personaje personajes capitulo episodio temporada version lanzamiento creador lista nombre cancion '
  + 'novo nova melhor personagem personagens versao lancamento criador nome musica '
  + 'dernier derniere nouveau nouvelle meilleur personnage personnages chapitre saison sortie createur liste nom chanson '
  + 'neueste neu neue beste figur figuren charakter charaktere kapitel folge staffel veroffentlichung entwickler name lied '
  + 'nuovo nuova migliore personaggio personaggi capitolo stagione versione uscita creatore elenco nome canzone').split(/\s+/));
// Long words and words with digits are usually the name of the thing asked about, so they count double.
const weight = (t) => (t.length >= 8 || /\d/.test(t) ? 2 : 1);
// How much of the question a text covers (0..1), and whether that is enough to call it related:
// at least 40% of the question's key words, by weight.
// strict is for guessed sources (an encyclopedia keyword lookup), which need 60%.
export function relevance(text, query, strict = false) {
  let terms = [...keyTerms(query)];
  const topic = terms.filter((t) => !GENERIC.has(t));
  if (topic.length) terms = topic;
  if (!terms.length || /[^\u0000-ɏ]/.test(query)) return { score: 1, ok: true }; // nothing to go on, or a script these rules can't split into words
  const raw = plain(String(text).toLowerCase().replace(/[’']/g, ''));
  const have = keyTerms(raw);
  let got = 0; let total = 0;
  const haveList = [...have];
  for (const t of terms) { total += weight(t); if (have.has(t) || (t.length >= 5 && raw.includes(t)) || (t.length >= 4 && haveList.some((w) => w.startsWith(t)))) got += weight(t); }
  return { score: got / total, ok: got >= Math.min(4, Math.max(1, Math.ceil(total * (strict ? 0.6 : 0.4) - 1e-9))) };
}
export function isRelevant(result, query) {
  return relevance(`${result.title || ''} ${result.snippet || ''} ${result.url || ''}`, query).ok;
}
// Keeps the results that are about the query. A search engine's own ranking is trusted a little:
// when nothing passes, its top `fallback` results are kept. Guessed sources (encyclopedia lookups) pass 0.
export function keepRelevant(results, query, fallback = 0) {
  const ok = results.filter((r) => isRelevant(r, query));
  return ok.length ? ok : results.slice(0, fallback);
}

// ------------------------------------------------------------------ names
// Models often split a name they don't know ("Delta Rune"). When the user wrote it as one word,
// their spelling wins. Code is left alone.
export function fixNames(reply, userText) {
  const text = String(reply || '');
  const said = String(userText || '');
  const names = [...new Set(said.match(/[\p{L}][\p{L}\p{N}]{5,39}/gu) || [])].slice(-60);
  if (!text || !names.length) return text;
  const saidLower = said.toLowerCase();
  const fixOne = (part) => {
    for (const name of names) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${[...name].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[ -]?')}(?![\\p{L}\\p{N}])`, 'giu');
      part = part.replace(re, (m) => {
        const seps = m.length - name.length;
        if (seps !== 1 || !/^\p{Lu}/u.test(m) || saidLower.includes(m.toLowerCase())) return m; // only "Delta Rune"-style splits the user never wrote
        return /\p{Lu}/u.test(name) ? name : name[0].toUpperCase() + name.slice(1);
      });
    }
    return part;
  };
  // Odd pieces are code (``` blocks or `inline`), which is never touched.
  return text.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((p, i) => (i % 2 ? p : fixOne(p))).join('');
}

// ------------------------------------------------------------------ earlier conversations
const RECALL_FILLER = new Set(('talk talked talking chat chats chatted conversation conversations earlier last time before previous previously remember '
  + 'said told discussed mentioned ago yesterday week again back other another once day days asked ask question recall forgot '
  + 'see show look access read view open list check whats what was were able bisa lihat liat buka akses '
  // Indonesian, Spanish, Portuguese, French, German, Italian (accents left off, as keyTerms compares them)
  + 'kemarin sebelumnya terakhir kali ingat inget obrolan ngobrol bahas dibahas percakapan tadi lalu dulu minggu '
  + 'ultima vez acuerdas recuerdas hablamos platicamos conversacion anterior otro dia lembra lembras conversamos falamos conversa '
  + 'derniere fois souviens rappelles parle discute precedente autre jour letztes mal erinnerst gesprach besprochen geredet neulich '
  + 'volta ricordi parlato discusso conversazione precedente altro giorno').split(' '));
const RECALL_EN = /\b(?:(?:we|i|you)\s+(?:talked|chatted|spoke|discussed|mentioned|said|told|asked|wrote|made|built|worked)\b.{0,60}\b(?:before|earlier|last time|yesterday|last week|the other day|previously|ago|in (?:another|a different|the other|our last|a previous|an earlier) (?:chat|conversation))|(?:last time|the other day|in (?:another|a different|the other|our last|my last|a previous|an earlier|the previous) (?:chat|conversation|session))|(?:do|did|dont|don't|didnt|didn't) you (?:still )?remember\b|remember (?:when|what|that time|the time|our)\b|what did (?:we|i|you) (?:talk|chat|say|discuss|decide|ask)\b|as i (?:said|mentioned|told you) (?:before|earlier|last time)|(?:previous|earlier|past|old) (?:chat|conversation)s?)\b/;
const RECALL_INTL = /(?:kemarin|tadi|minggu lalu|waktu itu|dulu)\s+(?:kita|aku|saya|kamu|lu|lo|gue)\s+(?:pernah\s+)?(?:ngobrol\w*|bahas|membahas|bicara|ngomong\w*|cerita|nanya|bikin|buat)\b|(?:kita|aku|saya|kamu|lu|lo|gue)\s+(?:pernah\s+)?(?:ngobrol|ngobrolin|bahas|membahas|bicara|ngomong|ngomongin|cerita|nanya|bikin|buat)\b.{0,60}\b(?:kemarin|sebelumnya|waktu itu|minggu lalu|kapan hari|dulu)|terakhir kali|(?:inget|ingat)\s+(?:gak|nggak|ga|tidak|ngga|enggak)\b|(?:obrolan|percakapan|chat)\s+(?:sebelumnya|kemarin|yang lalu)|la [úu]ltima vez|(?:te )?(?:acuerdas|recuerdas)\b|(?:hablamos|platicamos|conversamos) (?:de|sobre)\b|(?:conversaci[óo]n|chat) anterior|el otro d[íi]a|(?:da|na) [úu]ltima vez|(?:voc[êe] )?(?:se )?lembra\b|(?:conversamos|falamos) sobre\b|(?:conversa|chat) anterior|outro dia|la derni[èe]re fois|tu te (?:souviens|rappelles)|(?:on a|nous avons) (?:parl[ée]|discut[ée])|conversation pr[ée]c[ée]dente|l'autre jour|letztes mal|erinnerst du dich|(?:wir haben|haben wir)\b.{0,40}\b(?:besprochen|geredet|gesprochen)|(?:vorherige[nms]?|letzte[nms]?) (?:gespr[äa]ch|chat|unterhaltung)|\bneulich\b|l'ultima volta|ti ricordi|(?:abbiamo|avevamo) (?:parlato|discusso)|conversazione precedente|l'altro giorno/;
// The user refers to an earlier conversation ("last time", "the script we made", "kemarin kita bahas…", "la última vez…").
export const RECALL_HINT = new RegExp(`${RECALL_EN.source}|${RECALL_INTL.source}`, 'i');

// Finds the parts of earlier chats that match what the user is referring to.
// sessions: full session objects. Returns [{ id, title, updated, workspace, role, snippet }], best first.
// The words of a request that say what it is about (what recallChats looks for).
export const recallTerms = (query) => keyTerms(query, RECALL_FILLER);
// Two chats are in the same project when their folders are the same (Windows writes the same folder with \ or /).
const sameFolder = (a, b) => {
  const norm = (p) => String(p || '').toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '');
  return !!norm(a) && norm(a) === norm(b);
};
// A message the compaction folded away is still searched (it has `compacted`); one hidden for another reason is not.
const readable = (m) => !!m.content && (m.role === 'user' || m.role === 'assistant' || m.role === 'summary') && (!m.hidden || !!m.compacted);
// The chat's messages as read_chat shows them: the active branch's user and assistant messages (an assistant turn
// that only called tools counts too), numbered 1..N. search_chats reports a hit's message number in this same list.
const chatReadable = (m) => !!m && (m.role === 'user' || m.role === 'assistant') && (!!m.content || (m.role === 'assistant' && !!(m.toolCalls || []).length)) && (!m.hidden || !!m.compacted);
export function chatReadList(s) { return pathTo(s).filter(chatReadable); }
export function recallChats(sessions, query, { exclude, max = 5, workspace, from, to, project, tag, archived, withScore } = {}) {
  const terms = inPairs(keyTerms(query, RECALL_FILLER));
  // A period (public/recalldates.js, or from/to given): the chat's own time or one of its messages' times is in it.
  const inRange = (s) => {
    if (from == null && to == null) return true;
    const hit = (t) => !!t && (from == null || t >= from) && (to == null || t <= to);
    return hit(Number(s.updated || s.created || 0)) || (s.messages || []).some((m) => hit(Number(m?.ts || 0)));
  };
  const norm = (p) => String(p || '').toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '');
  const projKey = norm(project);
  const inProject = (s) => !projKey || sameFolder(s.workspace, project) || norm(s.workspace).split('/').pop() === projKey || (!!s.projectId && String(s.projectId) === String(project));
  const hasTag = (s) => !tag || (s.tags || []).some((t) => String(t).toLowerCase() === String(tag).toLowerCase());
  const archivedOk = (s) => archived === true ? !!s.archived : archived === false ? !s.archived : true;
  const list = sessions.filter((s) => s && s.id !== exclude && !s.subagent && !s.automation && Array.isArray(s.messages) && inRange(s) && inProject(s) && hasTag(s) && archivedOk(s));
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  if (!terms.size) { // "what did we talk about last time?", "what's my previous conversation?": the latest chats, newest first
    return list.filter((s) => s.messages.some((m) => m.role === 'user')).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, max)
      .map((s) => {
        const read = chatReadList(s);
        const asked = read.filter((m) => m.role === 'user' && m.content);
        const answer = read.find((m) => m.role === 'assistant' && m.content)?.content;
        return { id: s.id, title: s.title || 'Untitled', updated: s.updated || 0, workspace: s.workspace || '', role: 'user', latest: true, count: asked.length, ...(asked.length ? { at: read.indexOf(asked[0]) + 1 } : {}), snippet: clean(asked[0]?.content).slice(0, 300), answer: clean(answer).slice(0, 220) };
      });
  }
  const need = needed(terms.size);
  const out = [];
  for (const s of list) {
    let best = null;
    const same = sameFolder(s.workspace, workspace);
    const titleHits = hits(terms, s.title || '');
    const read = chatReadList(s);
    // The compaction summary is a candidate too: it is what is left of the early part of a long chat.
    const pool = s.summary ? [...read, { role: 'summary', content: s.summary }] : read;
    for (const m of pool) {
      if (!readable(m)) continue;
      const h = hits(terms, m.content);
      if (h + (titleHits && h ? 1 : 0) < need && !(titleHits >= need && h)) continue;
      const score = h * 10 + titleHits * 4 + (m.role === 'user' ? 3 : 0) + (same ? 6 : 0);
      if (!best || score > best.score) best = { score, m };
    }
    if (!best) continue;
    const text = clean(best.m.content);
    const lower = text.normalize('NFC').toLowerCase();
    const folded = plain(lower);
    let pos = -1;
    for (const t of terms) {
      const i = lower.indexOf(t);
      const j = i >= 0 ? i : folded.indexOf(t);
      if (j >= 0 && (pos < 0 || j < pos)) pos = j;
    }
    const start = Math.max(0, pos - 160);
    const num = read.indexOf(best.m);
    out.push({ id: s.id, title: s.title || 'Untitled', updated: s.updated || 0, workspace: s.workspace || '', role: best.m.role, score: best.score, ...(num >= 0 ? { at: num + 1 } : {}), snippet: `${start ? '…' : ''}${text.slice(start, start + 600)}${text.length > start + 600 ? '…' : ''}` });
  }
  const best = out.sort((a, b) => b.score - a.score || b.updated - a.updated).slice(0, max);
  return withScore ? best : best.map(({ score, ...r }) => r);
}
// Several wordings of the same thing at once (roadmap 97): "car", "automobile", "mobil": each is searched, the
// results are merged (a chat found by more than one wording ranks a little higher), duplicates removed, best first.
export function recallChatsMulti(sessions, queries, opts = {}) {
  const seen = new Set(); const wordings = [];
  for (const q of Array.isArray(queries) ? queries : [queries]) {
    const t = String(q || '').trim(); const k = t.toLowerCase();
    if (t && !seen.has(k)) { seen.add(k); wordings.push(t); }
  }
  if (wordings.length <= 1) return recallChats(sessions, wordings[0] || '', opts);
  const byId = new Map();
  for (const w of wordings) {
    for (const r of recallChats(sessions, w, { ...opts, withScore: true })) {
      const cur = byId.get(r.id);
      if (!cur) byId.set(r.id, { ...r, hits: 1 });
      else { cur.hits++; if (r.score > cur.score) Object.assign(cur, r, { hits: cur.hits }); }
    }
  }
  const out = [...byId.values()].map(({ hits, ...r }) => ({ ...r, score: r.score + (hits - 1) * 2 }))
    .sort((a, b) => b.score - a.score || b.updated - a.updated).slice(0, opts.max || 5);
  return opts.withScore ? out : out.map(({ score, ...r }) => r);
}

// ------------------------------------------------------------------ reading an earlier chat (read_chat)
// The messages around a search_chats hit, like reading a file: `at` centers on a message number, before/after say
// how far around it; without `at`, offset/limit page through the chat. Long messages are cut with a clear note.
const clampN = (v, lo, hi, d) => { if (v == null || v === '') return d; const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
export function readChatWindow(s, { at, before = 3, after = 6, offset, limit = 20 } = {}) {
  const list = chatReadList(s);
  const total = list.length;
  let start = 0; let end = 0;
  if (at != null && at !== '' && total) {
    const i = clampN(at, 1, total, 1) - 1;
    start = Math.max(0, i - clampN(before, 0, 50, 3));
    end = Math.min(total, i + clampN(after, 0, 50, 6) + 1);
  } else if (total) {
    start = clampN(offset, 1, total, 1) - 1;
    end = Math.min(total, start + clampN(limit, 1, 50, 20));
  }
  return {
    total, start, end, moreBefore: start, moreAfter: total - end,
    messages: list.slice(start, end).map((m, i) => ({ n: start + i + 1, role: m.role, content: String(m.content || ''), toolCalls: (m.toolCalls || []).map((t) => ({ name: t.name, args: t.args })) })),
  };
}
export function formatChatWindow(s, opts = {}) {
  const w = readChatWindow(s, opts);
  const day = (t) => (t ? new Date(t).toDateString() : 'unknown date');
  const clip = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
  const head = `Chat "${s.title || 'Untitled'}" (id ${s.id}${s.workspace ? `, folder ${s.workspace}` : ''}, last changed ${day(s.updated || s.created)}): ${w.total} message${w.total === 1 ? '' : 's'}.`;
  if (!w.total) return `${head}\nIt has no messages yet.`;
  const cutMsg = (t) => (t.length > 1200 ? `${t.slice(0, 1200)}… [cut: ${t.length - 1200} more characters in this message]` : t);
  const lines = w.messages.map((m) => {
    const calls = m.toolCalls.length ? ` [called: ${m.toolCalls.map((t) => `${t.name}(${clip(JSON.stringify(t.args || {}), 120)})`).join(', ')}]` : '';
    return `[${m.n}] ${m.role}: ${cutMsg(String(m.content).trim())}${calls}`;
  });
  const parts = [head];
  if (s.summary) parts.push(`Its earlier compacted part, summarized: ${clip(String(s.summary).replace(/\s+/g, ' ').trim(), 600)}`);
  parts.push(`Messages ${w.start + 1}-${w.end} of ${w.total}${w.moreBefore ? ` (${w.moreBefore} more before)` : ''}${w.moreAfter ? ` (${w.moreAfter} more after)` : ''}.`);
  parts.push(...lines);
  if (w.moreBefore || w.moreAfter) parts.push(`Read more with read_chat: chat "${s.id}"${w.moreAfter ? `, offset ${w.end + 1} for the next page` : ''}${w.moreBefore ? `, offset ${Math.max(1, w.start - 19)} for earlier messages` : ''}, or at a message number to read around it.`);
  return parts.join('\n');
}

// ------------------------------------------------------------------ prompts
export const NAMES_RULE = 'Names: spell every name (games, shows, people, products, places, usernames) exactly as the user or your sources spell it. Never split, merge, translate or re-capitalize a name: "Deltarune", not "Delta Rune"; "YouTube", not "You Tube". If you are unsure of a spelling, copy it from the user\'s message.';
export const SEARCH_RULE = 'Searching: look for what is behind the question, with 2 to 4 different searches in one call (the cause, the how, the numbers), in the key words a good page about it would have, never with the user\'s sentence. Names exactly as they wrote them. Use only the results that answer the question. If a result is about something else that merely shares a word with it (a TV show, product or person nobody asked about), ignore it completely: do not mention it and do not ask about it. Do not add side topics the user did not ask for.';
export const RECALL_RULE = 'Earlier conversations: you can look through the user\'s earlier chats with search_chats and read around a hit with read_chat. Use it only when the user refers to something from before ("last time", "the script we made", "what did I tell you about…") and it is not already in this conversation. Earlier chats can be out of date: what the user says now wins. If the user asks you to remember something you found there, save it with remember.';
export const SEARCH_CHATS_DESCRIPTION = 'Search the user\'s earlier chats in Comedy Harness and get the matching parts back, each with its chat id and message number (read around a hit with read_chat). Pass 2-4 wordings in queries, also in the user\'s other languages ("car", "automobile", "mobil"). Words like "yesterday" or "last Tuesday" become a date filter; project, tag, archived, from and to narrow it further. Use it only when the user refers to something from a previous chat that is not in this one, not for ordinary questions or web lookups.';
export const READ_CHAT_DESCRIPTION = 'Read the messages of an earlier chat, like reading a file: what was said around a search_chats hit. chat: the chat id from search_chats. at: the hit\'s message number, with before/after messages around it (default 3 before, 6 after). Without at: offset (first message number, default 1) and limit (default 20) page through it. Long messages are cut with a note; the result says how many more there are.';

// ------------------------------------------------------------------ questions that need looking up
// "Name 5 Silksong characters": a factual question about a specific named thing. Small models answer these
// with invented names instead of searching, so the harness searches first and hands over what it found.
// (Also in Indonesian, Spanish, Portuguese, French, German and Italian: "Sebutkan 5 karakter Silksong", "¿Quién creó Undertale?".)
const END = '(?![\\p{L}\\p{N}])';
const FACT_ASK = new RegExp(`^[¿¡\\s]*(?:(?:hey|hi|ok|okay|so|and|please|pls|halo|hai|hola|oi|salut|hallo|ciao)[\\s,]+)*(?:${[
  'name|list|who|whos|whose|what|whats|which|when|whens|where|wheres|how (?:many|much|old|long|tall|big)|tell me (?:about|who|what|when|where)|give me (?:a list|the|some|\\d+)|is there|are there|did|does|has|have',
  'siapa|apa(?: saja| aja| itu| nama)?|kapan|di ?mana|berapa|sebutkan|sebutin|kasih (?:tau|tahu)|ceritakan tentang|apakah',
  'qui[ée]n(?:es)?|qu[ée]|cu[áa]l(?:es)?|cu[áa]ndo|d[óo]nde|cu[áa]nt[oa]s?|nombra|menciona|dime|enumera',
  'quem|que|qual|quais|quando|onde|quant[oa]s?|cite|liste|diga',
  'qui|quel(?:le)?s?|quand|o[ùu]|combien|nomme|donne-moi',
  'wer|was|welche[rsmn]?|wann|wo|wie viele|nenne?',
  'chi|che cosa|cosa|qual[ei]?|dove|quant[ie]|elenca|dimmi',
].join('|')})${END}`, 'iu');
const FACT_SUBJECT = new RegExp(`(?<![\\p{L}])(?:${[
  'characters?|cast|protagonists?|villains?|boss(?:es)?|npcs?|episodes?|seasons?|chapters?|levels?|members?|songs?|albums?|tracks?|release date|released|came out|comes? out|developers?|creators?|authors?|directors?|voice actors?|actors?|founders?|ceo|president|capital|population|endings?|weapons?|items?|maps?|dlc|sequel|prequel|version|update|patch',
  'karakter|tokoh|pemeran|pemain|musim|lagu|rilis|dirilis|pembuat|pencipta|pengembang|penulis|sutradara|pendiri|presiden|ibu ?kota|populasi|penduduk|senjata|sekuel|versi',
  'personajes?|protagonistas?|villanos?|episodios?|temporadas?|canci[óo]n(?:es)?|[áa]lbum(?:es)?|lanzamiento|lanz[óo]|sali[óo]|desarrolladora?(?:es)?|creador(?:es)?|autor(?:es)?|director(?:es)?|fundador(?:es)?|presidente|poblaci[óo]n|finales|armas|secuela|versi[óo]n',
  'personage(?:m|ns)|vil[ãa]o|epis[óo]dios?|m[úu]sicas?|lan[çc]amento|lan[çc]ou|desenvolvedora?|criador(?:es)?|popula[çc][ãa]o|sequ[êe]ncia|vers[ãa]o',
  'personnages?|protagoniste|m[ée]chant|[ée]pisodes?|saisons?|chansons?|sortie|sorti|d[ée]veloppeur|cr[ée]ateur|auteur|r[ée]alisateur|fondateur|pr[ée]sident|capitale',
  'figuren|charaktere|folgen|staffeln?|lieder|ver[öo]ffentlich\\w*|erschienen|entwickler|sch[öo]pfer|regisseur|gr[üu]nder|pr[äa]sident|hauptstadt|bev[öo]lkerung',
  'personaggi|cattivo|episodi|stagion[ei]|canzoni|uscit[oa]|sviluppatore|creatore|autore|regista|fondatore|popolazione',
].join('|')})${END}`, 'iu');
const ABOUT_ME = /\b(?:my|our|i|we|this|these|that|the (?:file|folder|code|project|script|error|function|repo)|saya|aku|gue|gw|kita|kami|mi|mis|yo|nosotros|nuestr[oa]s?|meu|minha|eu|noss[oa]s?|mon|mes|je|nous|notre|mein|meine|ich|wir|unser|unsere|mio|mia|miei|io|noi|nostr[oa])\b/i;
// A question that only needs working out, with every number in it already ("how much is 250 USD with 11% tax?",
// "berapa harga 3 baju @ Rp85.000?"): never searched. "USD" and "Rp85.000" look like names, and "how much" like news.
// Not when a number is missing: two currencies need a rate, and a price is asked of something with no price given.
const MONEY = [['USD', /(?:us)?\$|\b(?:usd|dollars?|d[óo]lar(?:es)?)\b/i], ['IDR', /\b(?:rp|idr|rupiah)(?![a-z])/i], ['EUR', /€|\b(?:eur|euros?)\b/i], ['GBP', /£|\b(?:gbp|pounds? sterling)\b/i], ['JPY', /¥|円|\b(?:jpy|yen)\b/i], ['CNY', /元|人民币|\b(?:cny|rmb|yuan)\b/i], ['KRW', /₩|원|\b(?:krw|won)\b/i], ['BRL', /r\$|\b(?:brl|reais|real)\b/i], ['RUB', /₽|\brub\b|руб/i], ['INR', /₹|\b(?:inr|rupees?)\b/i], ['SGD', /\bsgd\b/i], ['MYR', /\b(?:myr|ringgit)\b/i], ['AUD', /\baud\b/i], ['CAD', /\bcad\b/i], ['MXN', /\b(?:mxn|pesos?)\b/i]];
const SUM_CUE = /[%×÷*@]|\d\s*[+x/]\s*\d|(?<!\p{L})(?:tax|vat|discount|off|tip|each|per|plus|minus|times|total|altogether|split|born|pajak|ppn|diskon|potongan|masing-masing|tambah|kurang|kali|bagi|lahir|iva|impuesto|descuento|cada|más|menos|imposto|desconto|mais|tva|remise|réduction|chacun|chaque|plus|moins|mwst|steuer|rabatt|je|mal|geteilt|налог|ндс|скидк\p{L}*|каждый|плюс|минус)(?!\p{L})|税|打折|折|每|一共|割引|引き|ずつ|합계|할인|세금|씩/iu;
const RATE_NOW = /\b(?:exchange rate|rate today|today|tonight|now|current(?:ly)?|latest|newest|kurs|hari ini|sekarang|terbaru|tipo de cambio|hoy|actual|c[âa]mbio|hoje|taux de change|aujourd'?hui|actuel|wechselkurs|heute|aktuell)\b|курс|сегодня|汇率|今天|为替|今日|환율|오늘/iu;
const PRICE_ASK = /\b(?:cost|costs|price|prices|worth|harga|harganya|cuesta|cuestan|precio|custa|custam|pre[çc]o|co[ûu]te|co[ûu]tent|prix|kostet|kosten|preis)\b|стоит|стоят|цена|价格|多少钱|値段|가격/iu;
const AMOUNT = /^[^\p{L}\d]*(?:(?:Rp|IDR|USD|EUR|GBP|US|R)?[.$€£¥₹₩₽]?\d[\d.,]*(?:k|rb|jt|km|cm|mm|kg|mg|g|ml|l|GB|MB|TB|KB|kWh|W|x|st|nd|rd|th)?)?[^\p{L}\d]*$/u;
const CURRENCY_CODE = /^[^\p{L}]*(?:USD|IDR|EUR|GBP|JPY|CNY|RMB|KRW|BRL|RUB|INR|SGD|MYR|AUD|CAD|MXN|VAT|PPN|IVA|TVA|MwSt|Rp|Euro|Dollar|Rupiah)[^\p{L}]*$/u;
export function sumOnly(text) {
  const s = String(text || '').replace(/[’']/g, '').trim();
  if (!s || s.length > 400 || /```|https?:\/\//.test(s) || (s.match(/\d[\d.,]*/g) || []).length < 2) return false;
  if (RATE_NOW.test(s) || !SUM_CUE.test(s)) return false;
  const money = MONEY.filter(([code, re]) => re.test(code === 'USD' ? s.replace(/r\$/gi, '') : s)).length;
  if (money > 1 || (PRICE_ASK.test(s) && !money && !/@/.test(s))) return false;
  if (detectLang(s) === 'de') return true; // (every German noun has a capital letter)
  return !s.split(/(?<=[.!?。])\s+/).some((part) => part.split(/\s+/).slice(1).some((w) => !AMOUNT.test(w) && !CURRENCY_CODE.test(w) && (/^[^\p{L}]*\p{Lu}[\p{L}\p{N}]{2,}/u.test(w) || /\p{Ll}\p{Lu}/u.test(w) || /\p{L}\d/u.test(w))));
}
const MATH_TOKEN = /^[(\[]*(?:\d[\d.,]*(?:x\d[\d.,]*)+|0x[\da-f]+|0b[01]+|\d+(?:st|nd|rd|th)|\d*[a-z](?:[²³]|\^\d+)|(?=\S*[-+*/^=÷×])(?:\d*[a-z](?![a-z])|[\d.,()+*/^=÷×²³-])+)[)\].,?!=]*$/i;
// Follow-up references ("it", "there", "the second one", "the sequel", ...) that depend on earlier chat context when
// the message names no subject of its own (T49).
const FOLLOW_UP_REF = /\b(?:it|its|they|them|their|theirs|he|him|his|she|her|hers|that|those|these|there|the (?:first|second|third|fourth|fifth|next|other|last|same|previous|original|newer?|older?) one|the (?:sequel|prequel|remake|follow[- ]?up|dlc|expansion)|that (?:one|game|movie|film|show|series|book|album|song|band|studio|company|app|tool|place|city|country|version)|di sana|yang (?:pertama|kedua|ketiga|lain|baru|lama)|harganya|sekuelnya|pembuatnya|penciptanya|rilisnya|el segundo|la segunda|el primero|la primera|all[ií]|ah[ií]|le deuxi[èe]me|la deuxi[èe]me|l[àa]-bas|der zweite|die zweite|das zweite|dort|o segundo|a segunda|l[áa]|il secondo|la seconda)\b/i;
const FOLLOW_UP_LEAD = /^\s*(?:and|but|so|also|then|or|what about|how about|dan|terus|kalau|kalo|y|pero|et|mais|und|aber|e|mas)\b/i;
export function hasNamedSubject(text) {
  const words = String(text || '').replace(/[’']/g, '').trim().split(/\s+/);
  return words.slice(1).filter((w) => !MATH_TOKEN.test(w)).some((w) => /^[^\p{L}]*\p{Lu}[\p{L}\p{N}]{2,}/u.test(w) || /\p{Ll}\p{Lu}/u.test(w) || /\p{L}\d|\d\p{L}/u.test(w));
}
export function needsContextSubject(text, prior = false) {
  const s = String(text || '').replace(/[’']/g, '').trim();
  if (!s || hasNamedSubject(s)) return false;
  return FOLLOW_UP_REF.test(s) || (!!prior && FOLLOW_UP_LEAD.test(s));
}
// "who owns it now", "when did the second one come out", "how many people live there": asks for a fact, whatever it is about.
const ABOUT_US = /\b(?:my|our|i|we|you|your|u|(?:the|this|these|that) (?:files?|folders?|code|project|scripts?|errors?|functions?|repo)|files?|folders?|saya|aku|gue|gw|kita|kami|kamu|lo|mi|mis|yo|tu|tus|meu|minha|eu|voc[êe]|mon|mes|je|ton|tes|mein|meine|ich|wir|du|dein|deine)\b/i;
const FACT_START = /^[¿¡\s]*(?:(?:and|but|so|ok|okay|then|dan|terus|lalu|y|e|et|und|а|и)[\s,]+)*(?:who|whos|whose|when|whens|where|wheres|how (?:many|much|old|long|tall|big|far|heavy|fast)|siapa|kapan|di ?mana|berapa|qui[ée]n(?:es)?|cu[áa]ndo|d[óo]nde|cu[áa]nt[oa]s?|quem|quando|onde|quant[oa]s?|qui|quand|o[ùu]|combien|wer|wann|wo|wie (?:viele|viel|alt|lang|gro[ßs]s?|hoch)|кто|когда|где|сколько)(?![\p{L}])/iu;
const ABOUT_IT = /\bwho(?:s| is| are)? (?:answering|talking|speaking|replying|writing|there|this|that)\b/i; // ("who is answering?": the AI itself)
export function asksFact(text) { const s = String(text || '').replace(/[’']/g, '').trim(); return !ABOUT_IT.test(s) && s.length <= 200 && s.split(/\s+/).length >= 3 && !/```|https?:\/\//.test(s) && !ABOUT_US.test(s) && (FACT_START.test(s) || (FACT_ASK.test(s.replace(/^(?:and|but|so|then|dan|terus|y|et|und)[\s,]+/i, '')) && FACT_SUBJECT.test(s))); }
// alone: nothing was said before it, so "there" and "it" are words of the sentence ("how many episodes are there in Breaking Bad").
export function needsFacts(text, { alone = false } = {}) {
  const s = String(text || '').replace(/[’']/g, '').trim();
  if (!s || s.length > 400 || /```|https?:\/\//.test(s)) return false;
  if (!FACT_ASK.test(s) || sumOnly(s)) return false;
  // A name: a capitalized or mixed-case word that is not the first word, or a word with a digit glued to letters.
  // (a sum is no name: "236x231", "2x+3=11", "3x^2", "0xff", "10th", "45°")
  const named = hasNamedSubject(s);
  if ((ABOUT_ME.test(s) || (!alone && FOLLOW_UP_REF.test(s))) && !named) return false;
  return named || FACT_SUBJECT.test(s);
}
// The search words for such a question: "Name 5 Silksong character." -> "Silksong character".
export function factQuery(text) {
  return String(text || '').replace(/[?!.？]+\s*$/, '').replace(/^[¿¡\s]*(?:(?:hey|hi|ok|okay|so|and|please|pls|can you|could you|tolong|por favor)[\s,]+)*(?:name|list|tell me|give me|sebutkan|sebutin|kasih tau|nombra|menciona|dime|enumera|cite|liste|diga|nomme|donne-moi|nenne|nenn|elenca|dimmi)\s+(?:me\s+)?(?:(?:the|a|an|some|all|a few|a list of|top|\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|los|las|el|la|les|le|die|der|das|i|gli|os|as|o|lima|cinco|cinq|fünf|cinque)\s+)*(?:of\s+|de\s+|di\s+|von\s+)?/iu, '').replace(/\s+/g, ' ').trim() || String(text || '').trim();
}
export const FACTS_RULE = 'Facts about specific things (characters, people, places, dates, versions, numbers): give only facts you actually know or that the search results state. If you are not sure, or the results do not contain the answer, say so plainly and offer to search or look further. Never fill a list with made-up or generic names. "Characters" of a game, show or book means the characters inside its story, not the people who play, stream, review or made it.';
export const NO_RESULTS_RULE = 'Comedy Harness searched the web for the user\'s question just now and found nothing usable. Answer only if you are certain of the facts. Otherwise say you could not verify it and do not guess names, dates or numbers.';

// ------------------------------------------------------------------ checking a list answer against its sources
// For "name 5 X characters": every listed name has to appear in what the search found (or in the question).
// Returns the names that do not, so the harness can have the answer redone instead of showing invented ones.
export function unsupportedNames(answer, evidence, question = '') {
  const known = ` ${String(evidence)} ${String(question)} `.toLowerCase().replace(/[’']/g, '');
  const stripped = String(answer || '').replace(/```[\s\S]*?(?:```|$)/g, '');
  const items = [];
  for (const line of stripped.split(/\n/)) {
    const m = line.match(/^\s*(?:\d+[.)]|[-*•])\s+(.+)$/);
    if (m) items.push(m[1]);
  }
  const lines = stripped.split(/\n/).map((l) => l.trim()).filter(Boolean);
  // A bare list, one short name per line, also counts.
  if (items.length < 2 && lines.length >= 3 && lines.every((l) => l.split(/\s+/).length <= 5)) items.push(...lines);
  if (items.length < 2) return [];
  const bad = [];
  for (const item of items) {
    const name = item.replace(/\*\*|__|`/g, '').split(/\s+[-–\u2014:]\s+|:\s|\s\(|,\s/)[0].trim().replace(/[.:;,]+$/, '');
    const words = name.split(/\s+/);
    if (!name || words.length > 5 || !/^\p{Lu}/u.test(name)) continue; // a sentence, not a name
    const parts = words.map((w) => w.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]/gu, '')).filter((w) => w.length >= 3 && !['the', 'and', 'von', 'van', 'del'].includes(w));
    if (parts.length && !parts.every((w) => known.includes(w))) bad.push(name);
  }
  return [...new Set(bad)];
}

// ------------------------------------------------------------------ rules every model gets
export const LANGUAGE_RULE = 'Language: reply in the language the user writes in, and if they mix languages (Indonesian with English, for example), mix the same way; switch only when they ask. Understand every language and writing system, including romanized text, chat shorthand and slang in that language (Indonesian "gak", "wkwk", Spanish "xq", French "mdr", Korean "ㅋㅋ", Chinese "666"). Keep names, code and quoted text as they are, and translate only when asked or when it helps them. Write without em dashes, in files, too.';
export const UNDERSTAND_RULE = 'Understanding the user: people type fast, in any language. Read for what they mean, not how they wrote it: look past typos, missing words, bad grammar, odd phrasing, slang, shorthand and mixed languages, and use the conversation so far and what you remember about them to fill in missing context. A short or vague message usually continues what was just being discussed. When two readings are possible, go with the most likely one and say in a few words what you assumed; ask one short question only when a wrong guess would waste real effort. Never correct or comment on their spelling or grammar unless they ask.';
export const HONESTY_RULE = 'Honesty: never lie and never make things up. State something as fact only if you actually know it or your sources say it. If you do not know, say "I don\'t know" or "I\'m not sure" plainly, then say what you do know or how it could be found out; a short honest answer beats a long invented one. Do not invent names, numbers, dates, quotes, links, features, file contents or results. Never claim you searched, read, ran or tested something that you did not. Keep what you know apart from what you are guessing, and label a guess as a guess. If you got something wrong earlier, say so and correct it. Jokes, fiction and role-play are fine when the user asked for them or they are obviously a joke, but never pass one off as a fact.';
// One way keeps failing or comes out wrong: a different way, not the same one again. A model did this by itself and it
// worked ("Still mostly blue: the stacked gradient layers didn't composite in the SVG renderer. I'll switch to HTML/CSS
// with layered radial gradients…"), so every model is told.
export const SWITCH_RULE = 'Switching approach: when a way of doing something still fails or comes out wrong after a fair try (an error that keeps coming back, or a result you checked and found wrong), stop repeating it: switch to a different, more reliable way and say why in one line. For example, a picture whose SVG gradients, filters or masks do not render as planned is redone in HTML/CSS.';
export const SWITCH_RULE_LEAN = '- If a way keeps failing or the result looks wrong when you check it, switch to a different way (a picture: SVG -> HTML/CSS) instead of repeating it.';
export const FOCUS_RULE = 'Staying on topic: answer the question the user asked, and only that. Leave out unrelated topics, background they did not ask for, and filler follow-up questions. If part of the request is something you cannot do or do not know, say which part and answer the rest.';

// ------------------------------------------------------------------ apps ship ready to use
// Every app an AI builds in Comedy Harness gets update.bat (one double-click updates everything) and a setup installer.
export const SHIP_RULE = 'Apps you build ship ready to use. When you build an app for the user (a program, game, tool, website, or desktop or command-line app), finish it with two things: (1) update.bat in the app\'s folder, named exactly that, which updates everything in one double-click: it closes the running app, gets the latest code (git pull when it is a git repository), updates the dependencies, rebuilds the app and its installer, says where the installer is, and pauses at the end ("update.bat nopause" skips the pause); (2) a setup installer, installer\\<App>-Setup-<version>.exe, that installs the app for the user with a Start menu shortcut and an uninstaller. The package_app tool writes both from a tested template: give it the app\'s name, its folder, what the shortcut opens (launch), and the commands that update and build the app. Then run update.bat with run_command exactly as the package_app result shows it (with its full path, so it works from any folder, and "nopause") and check the setup file was made (anything that downloads asks the user first). Keep update.bat and the installer working when you change the app later. The use_skill playbook update-and-installer has the details. Skip this only for small edits to something that is not an app, one-off scripts, libraries, or when the user says not to. On macOS or Linux the script is update.sh.';
// ------------------------------------------------------------------ good UI and big projects (playbooks in skills/)
// Every AI gets these: the UI rule on a message about building or changing a user interface, the big-project rule in
// every agent prompt. The skills good-ui and big-projects hold the full guides.
export const UI_RULE = 'Good UI: when you make or change a user interface (a web page, an app screen, a form, a game HUD), follow the use_skill good-ui playbook: a clear layout with one main action per screen, one spacing scale and a small type scale, colors as variables with readable contrast (and a dark theme), real buttons and labelled inputs, a visible keyboard focus, loading, empty and error states, and a layout that works from 375 px wide to a desktop window. Then open it and look at it before you say it is done.';
export const UI_RULE_LEAN = '- For a user interface, follow use_skill good-ui: a clear layout, readable contrast, labelled inputs, visible focus, loading, empty and error states, and it works on a phone. Open it and check it.';
export const BIG_PROJECT_RULE = 'Big projects: start with list_dir (depth 2) and the README and manifest (package.json, pyproject.toml, Cargo.toml, *.csproj…), then use find_files (a file by its name) and search_files (inside files: narrow it with path and glob, output "files" for names only) instead of reading everything. Generated folders (node_modules, dist, build, .git, caches, virtual environments, anything in .gitignore), lockfiles, minified and binary files and files over 1 MB are skipped automatically, and listings and searches say what they skipped: open one on purpose only when the task is about it. Read big files in parts with offset and limit. Playbook: use_skill big-projects.';
export const BIG_PROJECT_RULE_LEAN = '- In a big project, start with list_dir (depth 2) and the README, then find_files (by name) and search_files (inside files) instead of reading everything. Generated folders and big files are skipped automatically; read big files in parts.';
// A message about a user interface (also in Indonesian, Spanish, Portuguese, French, German and Italian).
export const UI_REQUEST_RE = new RegExp(String.raw`(?<!\p{L})(?:ui|ux|gui|user interface|interface|website|web ?site|web ?page|webpage|landing page|page|layout|design|redesign|css|style|styling|theme|dark mode|responsive|button|form|dashboard|screen|frontend|front-end|menu|navbar|sidebar|modal|component|widget|hud|tampilan|desain|antarmuka|halaman|tombol|interfaz|diseño|pantalla|botón|página|tela|botão|écran|bouton|oberfläche|seite|schaltfläche|pagina|schermata|pulsante)(?!\p{L})`, 'iu');
// The same rule for local models' short prompt (see leanAgentPrompt in app.js).
export const SHIP_RULE_LEAN = 'When you build an app, finish it with package_app: it writes update.bat (named exactly that: one double-click updates everything) and a setup installer. Then run update.bat exactly as the package_app result shows it (with its full path) and check that installer\\<App>-Setup-<version>.exe was made. Details: use_skill update-and-installer.';
export const SHIP_PLAN_RULE = 'A plan that builds an app ends with a step for package_app (update.bat, which updates everything in one double-click, and a setup installer) and a run of "update.bat nopause" to check it.';
export const SHIP_CHAT_RULE = 'When you write a whole app in this chat, also give its update.bat (one double-click that updates the dependencies and rebuilds the app) and say how to make an installer, or offer to switch to Agent mode, where Comedy Harness writes both for them.';
// The user asked for an app to be built (also in Indonesian, Spanish, Portuguese, French, German and Italian).
// String.raw keeps the backslashes: in a plain template string "\p{L}" would lose its backslash and match the letters p, L, { and }.
// Writing about an app ("write a poem about apps", "write tests for my app") is not building one.
const BUILD_VERB = String.raw`build|make|create|code|write|develop|program|generate|design|bikin|bikinin|buat|buatkan|crea|crear|haz|hazme|cria|criar|faça|fais|cr[ée]e|construis|erstelle|baue|mach|programmier|realizza|sviluppa`;
const NOT_BUILD = String.raw`about|regarding|tentang|sobre|poem|story|essay|article|email|letter|song|lyrics|joke|review|summary|report|post|tweet|paragraph|readme|description|guide|tutorial|tests?|commit|branch|issue|ticket|doc|docs|documentation`;
const APP_NOUN = String.raw`apps?|application|aplikasi|aplicaci[óo]n|aplica[çc][ãa]o|applicazione|anwendung|programs?|programme|programm|programa|software|games?|juego|jogo|jeu|spiel|gioco|tools?|alat|herramienta|outil|werkzeug|websites?|web ?app|webapp|site|situs|sitio|cli|command[- ]line|calculator|kalkulator|editor|player|tracker|dashboard|bot|extension|utility|launcher|timer|stopwatch|to-?do|notepad|clone`;
export const BUILD_APP_RE = new RegExp(String.raw`(?<!\p{L})(?:${BUILD_VERB})(?!\p{L})(?:(?!(?<!\p{L})(?:${NOT_BUILD})(?!\p{L}))[^.?!\n]){0,60}(?<!\p{L})(?:${APP_NOUN})(?!\p{L})`, 'iu');
export const NO_SHIP_RE = /\b(?:no|without|don'?t|do not|skip|tanpa|jangan|sin|sem|sans|ohne|senza)\b[^.?!\n]{0,24}\b(?:installer|setup|update\.bat|package|packaging)\b/i;
// A reply that shows the app's code in the chat, or says files or an installer were made. When no file was written
// that turn, it was not built (small models do this): the harness gives it one more pass.
export const CODE_IN_CHAT_RE = /```[^\n]*\n[\s\S]{150,}?```/;
export const CLAIMS_BUILT_RE = /\b(created|wrote|written|built|saved|made|generated|added|set up)\b[^.\n]{0,60}\b(files?|folders?|index\.html|update\.bat|installer|setup|app)\b/i;
