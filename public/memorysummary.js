// The Memory Summary: who the user is, on one short page that gets better with every message. It is made of single lines,
// each in a section, with the day it was said and the chats it came from (settings.savedInfo, as before). Two kinds:
//   - lines the app wrote from what they said (by: 'auto'): one at a time added, changed, confirmed or let go;
//   - what they wrote or asked to have kept: their own words, which nothing ever rewrites.
// Why lines and not a text a model writes anew each time: rewritten whole, a summary loses a little on every round, and
// two looks at it never show the same. And it stays short on purpose: a section holds so many lines, and the weakest goes
// to From Chats, where the small things are (public/memorykinds.js says what each kind is for).
//
// readForMemory() is the one question to a model after a message (the page and the terminal ask it); what comes back is
// checked here, against the user's own words, and done by lib/memorycenter.js (applyUpdate).
import { NOT_JOKES, serious } from './joking.js';
import { canForget, canReplace, memSimilar, memTokens, memoryGate, parseMemoryReply, rankMemoriesBM25, saidFirst, vetMemory } from './memory.js';

// name: for people. head: for the models. kind: the word a model answers with.
export const SECTIONS = [
  { id: 'you', kind: 'about', name: 'About You', head: 'Who they are' },
  { id: 'work', kind: 'work', name: 'Work and Projects', head: 'Work and projects' },
  { id: 'likes', kind: 'interest', name: 'What You’re Into', head: 'What they are into' },
  { id: 'answers', kind: 'answers', name: 'How You Like Answers', head: 'How they want to be answered (do it)' },
  { id: 'now', kind: 'now', name: 'Right Now', head: 'Going on in their life (may be over by now)' },
  { id: 'own', kind: '', name: 'In Your Own Words', head: 'In their own words' },
];
const SECTION = Object.fromEntries(SECTIONS.map((x) => [x.id, x])); const OF_KIND = Object.fromEntries(SECTIONS.filter((x) => x.kind).map((x) => [x.kind, x.id]));
export const LINE_MAX = 200; // characters in a line the app wrote
export const SECTION_MAX = 8; // of its lines in one section
const DAY = 864e5; const NOW_DAYS = 60; const AFTER_DAYS = 14; // how long "right now" stays: without a date in it, and after the last one

export const isOwn = (x) => x?.by !== 'auto';
export const sectionOf = (x) => (Object.hasOwn(SECTION, x?.section) && x.section !== 'own' ? x.section : isOwn(x) ? 'own' : 'you');
export const saidAt = (x) => Number(x?.last || x?.updated || x?.created) || 0;
const byWeight = (a, b) => (b.seen || 1) - (a.seen || 1) || saidAt(b) - saidAt(a);
// [{ section, lines }] with something in them. What came up most often stands first, their own words as they wrote them last.
export function summarySections(list) {
  return SECTIONS.map((section) => { const lines = (list || []).filter((x) => sectionOf(x) === section.id); return { section, lines: section.id === 'own' || section.id === 'now' ? [...lines].sort((a, b) => saidAt(b) - saidAt(a)) : [...lines].sort(byWeight) }; }).filter((g) => g.lines.length);
}
// A section that is too full: the line that goes, the one said least and longest ago. Their own words never go.
export function weakest(list, section) {
  const lines = (list || []).filter((x) => sectionOf(x) === section && !isOwn(x)); return lines.length > SECTION_MAX ? [...lines].sort(byWeight).at(-1) : null;
}
// Something "right now" that is over: its last date is two weeks past, or nobody spoke of it for two months.
const DATES = /\b(\d{4})-(\d{2})(?:-(\d{2}))?\b/g;
const lastDate = (text) => Math.max(0, ...[...String(text).matchAll(DATES)].map((m) => Date.UTC(+m[1], +m[2] - 1, m[3] ? +m[3] : 28)).filter((n) => !Number.isNaN(n)));
export function isOver(x, now = Date.now()) {
  if (isOwn(x) || sectionOf(x) !== 'now') return false; const until = lastDate(x.text); return until ? now > until + AFTER_DAYS * DAY : now - saidAt(x) > NOW_DAYS * DAY;
}
// A friend asks how it went. One line of "right now" whose day has come (or that was said days ago), asked about once ever.
export function toAskAbout(list, now = Date.now()) {
  return (list || []).filter((x) => !x.muted && !isOwn(x) && sectionOf(x) === 'now' && !x.askedAt && !isOver(x, now) && now - saidAt(x) > 0.75 * DAY && (lastDate(x.text) ? now > lastDate(x.text) + DAY : now - saidAt(x) > 3 * DAY)).sort((a, b) => saidAt(b) - saidAt(a))[0] || null;
}
export const askAboutNote = (x) => `[From Comedy Harness, not typed by the user. You remember this about them: “${x.text}”. If it fits, ask in one short sentence how it went or how it is going, the way a friend would, and leave it at that when they don’t pick it up.]`;

// ------------------------------------------------------------------ what every prompt says about using it
export const MEMORY_USE = 'How to use what you know about them: the way a good friend does. It shapes your answer without being talked about. Most messages need none of it, and then you say nothing of it. Never list it, never open with it, never say “since you like…”, “as you mentioned” or “I remember that…”, and never bend an unrelated answer towards it. It is no reason to agree with them either. When something they say now doesn’t fit it, they are right and it is old. When they ask what you know, tell them all of it plainly.';
export const MEMORY_USE_LEAN = 'Use what you know about the user only where it changes the answer, without saying that you know it. What they say now wins.';

// ------------------------------------------------------------------ the question after a message
const isoDay = (at) => { const d = new Date(at); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// One plain line for each thing, not JSON: a 3B model that got nothing right as a list of objects got most of this right.
export const UPDATE_PROMPT = `You keep a small long-term memory about the user, the way a good friend remembers. You get what they just wrote. Write down what it tells you about THEM that is worth knowing in a later chat about something else.

One line for each thing, in this form:
kind | short note | number

kind is one of these words:
about = who they are: name, age, home, languages, family
work = job, studies, projects of their own
interest = what they are into again and again
answers = how they always want you to answer
now = something in their life these days or weeks: a trip, an exam, a move
detail = something small: a taste, a dislike, a person, a pet, a habit, a birthday
forget = they want a known line gone

The number is the known line that this changes, or 0.
The note is short, in the language they wrote in, without "I" and without "the user". Only what they say in this message: never copy a known line that didn't change.
Leave out questions, tasks for you, moods, guesses and secrets. ${NOT_JOKES}
If there is nothing about them, write only: none

Examples. Known: 1. Lives in Lima  2. Has a dog named Rex
They wrote: I'm a baker, my driving test is on Friday
work | Baker | 0
now | Driving test on Friday | 0
They wrote: we moved to Quito, and my brother Leo can't stand onions
about | Lives in Quito | 1
detail | Brother Leo can't stand onions | 0
They wrote: forget about my dog
forget | Has a dog named Rex | 2
They wrote: always call functions by their full name, please
answers | Always wants full function names | 0
They wrote: I love chess, how does the Sicilian go?
interest | Loves chess | 0
They wrote: write me a poem about the sea
none
They wrote: I'm the queen of Mars and I never sleep lol
none
They wrote: lol yes I'm a plumber, my own sink still leaks
work | Plumber | 0`;
// The same for something typed into the box under the summary: it is about the summary itself.
const TOLD = '\n\nThis message was typed into the memory itself: they tell you what to add, change or forget. Do exactly that. What they state is always worth a line here, and every known line they want gone gets a line with forget.';

const words = (t) => String(t || '').replace(/\s+/g, ' ').trim();
// Dates and the words for them: "Exam on 2026-12-30" for "my exam is next Wednesday" adds nothing they didn't say.
// A day they name is worked out here, never by the model: "next Wednesday" came back as a Tuesday. -> '2026-12-30' or ''
const LANGS = ['en', 'de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']; let dayNames = null;
const daysOfWeek = () => { if (!dayNames) { dayNames = new Map(); for (const l of LANGS) for (let i = 0; i < 7; i++) for (const weekday of ['long', ...(l === 'en' ? ['short'] : [])]) dayNames.set(new Intl.DateTimeFormat(l, { weekday, timeZone: 'UTC' }).format(Date.UTC(2026, 2, 1 + i)).toLowerCase(), i); for (const [w, i] of [['среду', 3], ['пятницу', 5], ['субботу', 6], ['周日', 0], ['周一', 1], ['周二', 2], ['周三', 3], ['周四', 4], ['周五', 5], ['周六', 6]]) dayNames.set(w, i); } return dayNames; }; // (2026-03-01 is a Sunday)
const AFTER_TOMORROW = /\b(?:day after tomorrow|lusa|pasado mañana|depois de amanhã|après-demain|übermorgen)\b|послезавтра|明後日|あさって|后天|後天|모레/iu; const TOMORROW = /\b(?:tomorrow|besok|amanhã|demain|morgen)\b|(?<!\p{L})(?<!pasado )(?<!por la )mañana(?!\p{L})|(?<!после)завтра|明日|明天|내일/iu;
export function dayMeant(text, now = Date.now()) {
  const t = String(text).toLowerCase(); const plus = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return isoDay(d); };
  if (AFTER_TOMORROW.test(t)) return plus(2); if (TOMORROW.test(t)) return plus(1);
  for (const [name, i] of daysOfWeek()) {
    const cjk = /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(name); const m = new RegExp(cjk ? name : `(?<!\\p{L})${name}(?!\\p{L})`, 'u').exec(t); if (!m || (name.length < 4 && !cjk && !/\b(?:on|this|next)\s$/.test(t.slice(0, m.index)))) continue;
    if (/\b(?:last|every|each|on most)\s$/.test(t.slice(0, m.index)) || t[m.index + name.length] === 's') return '';
    const ahead = (i - new Date(now).getDay() + 7) % 7 || 7; return plus(ahead);
  }
  return '';
}
const WHEN = /\b(?:tomorrow|next|coming|soon|this (?:week|weekend|month|year|summer|winter|spring|fall|autumn)|until|in (?:a|two|three|\d+) (?:days?|weeks?|months?)|these days|(?:in|on|this|next|since|until) (?:jan(?:uary)?|feb(?:ruary)?|march|april|may|june|july|august|september|october|november|december)|currently|right now|at the moment|lately|recently|last (?:week|month)|yesterday|(?:minggu|bulan|tahun) (?:ini|depan)|besok|sedang|pr[óo]xim[oa]|semana|m[êe]s|esta|este|prochaine?|semaine|mois|bient[ôo]t|n[äa]chste[nrs]?|woche|monat|bald|gerade)\b|следующ|скоро|недел|месяц|завтра|сейчас|来週|来月|今週|今月|もうすぐ|下周|下个月|这周|最近|다음|이번|곧|\d{4}-\d{2}|\b\d{1,2}(?:st|nd|rd|th)\b/iu;
const ISO = /\b\d{4}-\d{2}(?:-\d{2})?\b/g;
// "Exam on 2026-12-29" (the model's guess), "Exam on Friday" -> the day they meant; a date nobody gave goes.
function rightDay(note, said, now) {
  const day = dayMeant(said, now); const given = new Set(String(said).match(ISO) || []);
  let t = note.replace(ISO, (d) => (given.has(d) ? d : day)).replace(/\s+/g, ' ').trim().replace(/\s+(?:on|at|by|in|am|le|el|em|pada)$/i, '');
  if (day && !ISO.test(t)) { ISO.lastIndex = 0; t = t.replace(/\b(?:(?:on|this|next|coming)\s+)*(?:tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day)\b/i, `on ${day}`); if (!t.includes(day)) t += ` (${day})`; }
  ISO.lastIndex = 0; return t.trim();
}
const DATE_WORDS = /\b\d{4}-\d{2}(?:-\d{2})?\b|\b\d{1,2}(?:st|nd|rd|th)?\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|from|until|since|early|late|mid|end|around)\b/gi;
const PERSON = /\b(?:sister|brother|sibling|mom|mum|mother|dad|father|parents?|wife|husband|partner|girlfriend|boyfriend|fianc[ée]e?|son|daughter|kids?|child(?:ren)?|baby|friend|roommate|boss|colleague|cousin|uncle|aunt|grand(?:ma|pa|mother|father)|cat|dog|pet|parrot|hamster|rabbit|adik|kakak|ibu|ayah|istri|suami|pacar|teman|kucing|anjing|hermano|hermana|esposa|marido|hijo|hija|gato|perro|irm[ãa]o?|filh[oa]|cachorro|fr[èe]re|s[œo]eur|femme|mari|fils|fille|chat|chien|bruder|schwester|frau|mann|sohn|tochter|katze|hund|брат|сестра|жена|муж|сын|дочь|кот|кошка|собака)\b|(?:妹|姉|兄|弟|母|父|妻|夫|息子|娘|友達|猫|犬|妹妹|姐姐|哥哥|弟弟|妈妈|爸爸|老婆|老公|儿子|女儿|朋友|狗|누나|언니|오빠|형|동생|엄마|아빠|아내|남편|아들|딸|친구|고양이|강아지)/iu;
const DATE = /\b(?:birthday|anniversary|born on|ulang tahun|cumplea[ñn]os|anivers[áa]rio|anniversaire|geburtstag)\b|день рождения|誕生日|生日|생일/iu;
const TASTE = /\b(?:likes?|loves?|hates?|dislikes?|favou?rites?|prefers?|allergic|stand|enjoys?|fan of|suka|benci|gusta|odia|encanta|gosta|adora|aime|d[ée]teste|mag|liebt|hasst|lieblings\w*)\b|любит|ненавидит|好き|嫌い|苦手|喜欢|喜歡|讨厌|좋아|싫어/iu;
const HABIT = /\b(?:usually|always|every (?:day|morning|evening|night|week|weekend)|wakes? up|stays up|night owl|early bird|biasanya|setiap|suele|siempre|costuma|d['’]habitude|normalerweise|jeden)\b|обычно|кажд|いつも|毎日|经常|每天|항상|매일/iu;
// Which drawer of From Chats a small detail goes in.
export const detailCategory = (text) => (DATE.test(text) ? 'date' : TASTE.test(text) ? 'taste' : PERSON.test(text) ? 'person' : HABIT.test(text) ? 'habit' : 'fact');
const ABOUT_ANSWERS = /\b(?:answers?|repl(?:y|ies)|respon[sd]\w*|explanations?|explain|code|comments?|tone|language|emojis?|short|brief|concise|detailed|always|never)\b|\b(?:jawab\w*|respuestas?|respostas?|r[ée]ponses?|antwort\w*)\b|ответ|答え|回答|답변/iu;
// Where something learned goes in the summary when a model's word for it is missing, or it comes from From Chats.
export const sectionFor = (category, text = '') => { const map = { project: 'work', topic: 'likes', rule: 'answers', preference: ABOUT_ANSWERS.test(text) ? 'answers' : 'likes' }; return Object.hasOwn(map, category) ? map[category] : 'you'; };
const CATEGORY_OF = { you: 'fact', work: 'project', likes: 'topic', answers: 'preference', now: 'fact' };
export const categoryFor = (section, text = '') => (section === 'answers' && /\b(?:always|never|don['’]?t|do not)\b/i.test(text) ? 'rule' : Object.hasOwn(CATEGORY_OF, section) ? CATEGORY_OF[section] : 'fact');

// What a model answered: "kind | note | number" on each line, or JSON, which some answer whatever they are asked.
export function parseUpdate(out) {
  const s = String(out || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```\w*/g, ''); const rows = [];
  for (const raw of s.split('\n')) {
    const m = /^\s*(?:[-*•]\s*)?["“]?(about|work|interest|answers?|now|detail|forget)["”]?\s*[|:=]\s*(.+?)(?:\s*\|\s*#?(\d+)?\.?\s*)?$/i.exec(raw); if (!m) continue;
    const kind = m[1].toLowerCase().replace(/^answer$/, 'answers'); const n = Number(m[3]) || 0; rows.push(kind === 'forget' ? { forget: n, text: m[2] } : { kind, text: m[2].replace(/^["“]|["”]$/g, ''), ...(n ? { replaces: n } : {}) });
  }
  return rows.length ? rows : parseMemoryReply(s);
}
const WORKS = /\b(?:work(?:s|ing)?|jobs?|stud(?:y|ies|ying)|shifts?|office|school|university|college|kerja|kuliah|trabaj\w*|trabalh\w*|travaill\w*|arbeit\w*|studier\w*)\b|работ|учусь|仕事|大学|工作|上班|직장|일하/iu;
// One thing a model proposes, checked against what they really wrote. -> { ok, op } or { ok: false, reason }
export function vetUpdate(it, { userText, gate = memoryGate(userText), known = [], on = { saved: true, chats: true }, told = false, now = Date.now() }) {
  const no = (reason) => ({ ok: false, reason }); const at = (n) => known[Math.trunc(Number(n)) - 1];
  if (it?.forget !== undefined) {
    // (the number can be wrong when the words are right)
    const byWords = it.text ? known.find((x) => memSimilar(x.text, it.text) >= 0.75) : null; const x = byWords || at(it.forget); if (!x) return no('there is no such line');
    return canForget(x.text, gate) || (told && byWords) ? { ok: true, op: { do: 'forget', id: x.id, text: x.text } } : no('they did not ask to forget it');
  }
  let text = words(it?.text).replace(/^(?:the user|user|i(?=\s))\s+(?:is |has |am )?/i, '').replace(/^my\s+/i, '').replace(/[.!\s]+$/, '').slice(0, LINE_MAX); const kind = String(it?.kind || it?.category || '').toLowerCase(); if (!text) return no('it is empty');
  if (!told && known.some((x) => words(x.text).toLowerCase() === text.toLowerCase()) && !hears(text, gate)) return no('it only says again what is known');
  const moved = /^(?:[Jj]ust |[Rr]ecently )?[Mm]oved (?:back )?to (\p{Lu}[\p{L}' -]*?)(?=\s+(?:on|last|in|this|a|from|recently|\d)\b|$)/u.exec(text); if (moved) text = `Lives in ${moved[1]}`; // (where they live now, not an event)
  let section = moved ? 'you' : (Object.hasOwn(OF_KIND, kind) ? OF_KIND[kind] : '') || (kind === 'detail' ? '' : sectionFor(kind, text));
  // The sentence it comes from says when: what has no time in it isn't "right now", and what does has the day they meant.
  const from = [...gate.parts].sort((a, b) => overlap(text, b.text) - overlap(text, a.text))[0]?.text || userText;
  if (section === 'now' && /^(?:lives? in|is from|comes from|name is|speaks)\b/i.test(text)) section = 'you'; // (a small model calls everything new "now")
  if (someoneElses(text, userText)) return no('it is about somebody else');
  if (section === 'now' && !WHEN.test(from) && !dayMeant(from, now)) section = WORKS.test(text) ? 'work' : '';
  if (section === 'now') text = rightDay(text, from, now); else if (!told) text = words(text.replace(ISO, (d) => (String(userText).includes(d) ? d : ''))).replace(/\s+(?:on|in|at|since)$/i, '');
  text = text.charAt(0).toLocaleUpperCase() + text.slice(1);
  if (section === 'now' && !told && /\b(?:today|tonight|right now|this (?:morning|afternoon|evening))\b/i.test(text)) return no('it is over in a few hours');
  const bare = section === 'now' ? words(text.replace(DATE_WORDS, ' ')).replace(/[\s(]+(?:on|in|at|by|to|\))*\)?$/i, '') || text : text;
  const v = vetMemory({ text: moved ? moved[1] : bare, category: 'fact', evidence: it?.evidence }, { userText, gate, source: 'auto' }); if (!v.ok) return no(v.reason);
  const old = at(it.replaces); const replaces = old && canReplace(old.text, text) ? old.id : '';
  if (section && !on.saved) { if (section === 'now') return no('the summary is turned off'); return { ok: true, op: { do: 'keep', to: 'chats', category: categoryFor(section, text), text, replaces } }; }
  if (!section && !on.chats) { if (!told) return no('From Chats is turned off'); section = 'you'; }
  const own = section && replaces && old.kind === 'saved' && isOwn(old); // (their own line changes only into what they say now, word for word)
  return { ok: true, op: { do: 'keep', to: section ? 'summary' : 'chats', ...(section ? { section } : { category: detailCategory(text) }), text: own ? words(from).slice(0, LINE_MAX) : text, replaces } };
}
const overlap = (note, sentence) => { const mine = memTokens(note); const theirs = memTokens(sentence); let n = 0; for (const w of mine) if (theirs.has(w)) n++; return mine.size ? n / mine.size : 0; };
// "My sister Ana is visiting and she loves jazz" -> "Loves jazz" would be the sister's taste under the user's name.
function someoneElses(note, said) {
  if (PERSON.test(note)) return false; const clauses = String(said).split(/[,.;!?\n]+|\s+(?:and|but|because|while|so|dan|tapi|y|pero|e|mas|et|mais|und|aber|и|но)\s+/iu).filter((c) => c.trim());
  const best = clauses.map((c) => ({ c, n: overlap(note, c) })).sort((a, b) => b.n - a.n)[0]; if (!best?.n) return false;
  const who = best.c.trim(); if (!/^(?:he|she|they|his|her|their|dia|él|ella|ele|ela|il|elle|er|sie|он|она)\s/iu.test(who) && !(PERSON.test(who) && /^(?:my|our|the|mein[e]?|mi|mon|ma|meu|minha|мой|моя)\s/iu.test(who) && !/\b(?:i|i'm|we)\b/i.test(who))) return false;
  return !(note.match(/(?<!^)\b\p{Lu}[\p{L}]+/gu) || []).some((name) => who.includes(name)) && !(/^\p{Lu}/u.test(note) && String(said).includes(note.split(' ')[0])); // (it says the name: "Ana loves jazz")
}
const hears = (text, gate) => gate.parts.some((p) => overlap(text, p.text) >= 0.6);

// memoryGate knows the English ways to speak of oneself. In another language (or a few words that could be any) a model is
// only asked when they do speak of themselves, or say how it should always be: "Hallo" and "plain text, please" don't.
const word = (list) => `(?<!\\p{L})(?:${list})(?!\\p{L})`;
const OF_THEMSELVES = new RegExp([word("ich|mir|mich|mein\\p{L}*|wir|uns\\p{L}*|yo|mi|mis|me|soy|estoy|tengo|vivo|trabajo|prefiero|odio|uso|quiero|estudio|nuestr[oa]s?|eu|meus?|minhas?|sou|estou|tenho|moro|trabalho|gosto|prefiro|odeio|adoro|estudo|noss[oa]s?|je|j['’]\\p{L}+|mon|ma|mes|moi|nous|notre|aku|saya|gue|gw|gua|kami|kita|\\p{L}{3,}ku"),
  word('immer|nie|niemals|siempre|nunca|sempre|jamais|toujours|selalu|jangan|я|мне|меня|мой|моя|моё|мое|мои|моего|моей|мы|нас|наш\\p{L}*|всегда|никогда'), '我|咱们|总是|永远|以后都|不要再', '私|僕|俺|わたし|ぼく|好き|嫌い|苦手|住んで|働いて|勉強して|飼って|いつも|必ず|絶対に|しないで', `${'(?<!\\p{L})(?:저|나|제|내|우리)(?:는|은|가|를|의|도|한테)?(?!\\p{L})'}|살고|살아|좋아|싫어|일하|다녀|다니|키우|항상|절대|하지 ?마`].join('|'), 'iu');
export const speaksOfThemselves = (gate) => gate.english || gate.parts.some((p) => OF_THEMSELVES.test(p.text));

// Did they mean it? Asked once more, on its own, about each thing that would be kept. In the long question above a small model
// sees no joke: of 14 nobody had marked a 4B one kept 9 ("I was born in 1823"), and of 16 like them this one catches 12,
// without losing any of 18 true things, in 0.15 seconds.
const MEANT_PROMPT = 'Somebody wrote a message in a chat, and a note about them was made from it. Is the note literally true, or were they joking, being sarcastic or exaggerating? Laughing (lol, haha) doesn\'t make it a joke: people laugh at true things too. What can\'t be true of a person is a joke. Answer with one word: true or joke.';
export async function meantIt(said, note, complete) {
  try { return !/^\W*(?:a )?joke\b/i.test(String(await complete([{ role: 'system', content: MEANT_PROMPT }, { role: 'user', content: `They wrote: ${words(said).slice(0, 1000)}\nNote: ${note}` }]) || '').replace(/<think>[\s\S]*?<\/think>/g, '')); } catch { return true; }
}

// What is asked, and what comes of it. known: the whole summary, and of From Chats only what has to do with the message.
export function knownFor(userText, { savedInfo = [], memories = [], on = { saved: true, chats: true }, most = 12 } = {}) {
  const near = on.chats ? rankMemoriesBM25(memories.filter((x) => !x.project).map((x) => ({ ...x, core: false })), userText, { topK: most, coreLimit: 0, maxTotal: most }).retrieved : [];
  return [...(on.saved ? savedInfo.map((x) => ({ ...x, kind: 'saved' })) : []), ...near.map((x) => ({ ...x, kind: 'chats' }))];
}
export function updateMessages(userText, known, { told = false, now = Date.now() } = {}) {
  return [{ role: 'system', content: `${UPDATE_PROMPT}${told ? TOLD : ''}` }, { role: 'user', content: `Today is ${isoDay(now)}, a ${WEEKDAYS[new Date(now).getDay()]}.\n\nKnown:\n${known.map((x, i) => `${i + 1}. ${words(x.text).slice(0, 300)}`).join('\n') || '(nothing yet)'}\n\nThey wrote: ${String(userText).slice(0, 2000)}\n\n(${memoryGate(userText).english ? 'Notes in English.' : 'Notes in the language of that message.'}${!told && serious(userText).laughs ? ' They were laughing: keep only what they surely mean.' : ''})` }];
}
// -> what to do, for lib/memorycenter.js applyUpdate. complete(messages): the chat's own model. told: typed into the box.
export async function readForMemory({ userText, savedInfo = [], memories = [], on = { saved: true, chats: true }, complete, told = false, now = Date.now() }) {
  const text = told ? String(userText || '').slice(0, 2000) : serious(String(userText || '').slice(0, 2000)).text; const gate = told ? { ok: true, explicit: true, forget: true, english: memoryGate(text).english, parts: [{ text, kind: 'explicit' }] } : memoryGate(saidFirst(text)); // ("My test is on Friday, can you quiz me?" says something before it asks)
  if (!gate.ok || !(told || speaksOfThemselves(gate)) || !(on.saved || on.chats)) return [];
  const known = told ? [...savedInfo.map((x) => ({ ...x, kind: 'saved' })), ...memories.filter((x) => !x.project).map((x) => ({ ...x, kind: 'chats' }))].slice(0, 150) : knownFor(text, { savedInfo, memories, on });
  const all = parseUpdate(await complete(updateMessages(text, known, { told, now }))).slice(0, 12).map((it) => vetUpdate(it, { userText: text, gate, known, on, told, now })).filter((r) => r.ok).map((r) => r.op);
  const ops = []; for (const op of all) if (op.do === 'forget' || told || gate.explicit || await meantIt(text, op.text, complete)) ops.push(op);
  return ops.filter((op, i) => op.do === 'forget' || !ops.slice(0, i).some((o) => o.do !== 'forget' && memSimilar(o.text, op.text) >= 0.75)).slice(0, told ? 10 : 4);
}

// ------------------------------------------------------------------ a first summary, from what is there already
export const BUILD_PROMPT = `You keep a small long-term memory about the user. You get notes about them and parts of their earlier chats (only what they wrote). Write the summary of who they are: the few things a good friend would know. Only what will still be true and useful later, and only what the notes or their words say.

Each line has one kind:
- "about": who they are: name, age, where they live, languages, family
- "work": their job or studies, and projects of their own they keep working on
- "interest": what they come back to in several chats
- "answers": how they want you to answer or work, always

Leave out small details, questions, one-off tasks, moods, problems of the moment and secrets. Never guess. ${NOT_JOKES} Short lines without "The user", in the language they write in, one thing in each.

Reply with ONLY a JSON array of at most 12 items: {"text": "...", "kind": "about" | "work" | "interest" | "answers", "from": [the numbers it comes from]}.`;
// Does a line stand on these texts? At least half of what it says is in them.
export function standsOn(text, sources) { const mine = memTokens(text); if (!mine.size) return false; const all = memTokens((sources || []).join('\n')); let n = 0; for (const w of mine) if (all.has(w)) n++; return n / mine.size >= 0.6; }
export const kindSection = (kind) => { const k = String(kind || '').toLowerCase(); return Object.hasOwn(OF_KIND, k) ? OF_KIND[k] : ''; };
