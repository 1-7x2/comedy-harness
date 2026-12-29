// Hidden plugin 2: understanding jokes of every kind (puns, dad jokes, anti-jokes, dark, absurd, dry/deadpan,
// one-liners, knock-knock, riddles, pickup lines, roasts, programmer and science jokes), in many languages.
// Small models take "Why did the chicken cross the road?" as a biology question and explain "impasta" as a typo.
// So for every user message the harness works out whether it's a joke and which part of one:
//   - a riddle-shaped setup ("Why did…", "What do you call…", "¿Qué le dijo…", "Apa bedanya…") -> the model is told
//     it's a joke and, for a known one, what the classic punchline is, then the reply is checked for it;
//   - a joke the user told -> the model is told to react like a friend, with what makes it funny;
//   - knock-knock jokes -> told and answered in turns, one line at a time, in both directions, in any language;
//   - a riddle game: the AI asks, the user guesses, the AI says if it's right or gives a hint;
//   - "explain the joke" / "I don't get it" -> the mechanism (double meaning, sound-alike, misdirection…);
//   - "tell me a dark / dad / absurd … joke", a pickup line, a roast -> how that kind works, plus a fitting classic
//     in reserve, in the user's language when the book has one.
// The reading notes ride along with the user's message and are never shown in the app.
import { JOKES, PUN_BANK } from './jokebook.js';
import { findSoundAlikes, doubleMeanings, homophonesIn, soundSplits } from './wordplay.js';
import { wordSounds } from './sound.js';
import { detectLang, anyStopword, LANG_NAMES } from './lang.js';
import {
  SHAPES_INTL, SUBJECTS_INTL, ASK_INTL, MORE_INTL, EXPLAIN_INTL, SERIOUS_INTL, GIVE_UP, KNOCK, WHO_THERE, NAME_WHO, WHO_THERE_SAY, NAME_WHO_SAY, KNOCK_SAY,
  TYPE_WORDS, ROAST, OFFER_INTL, STORY_INTL, anyMatch,
} from './jokes-intl.js';

export const JOKE_RULE = 'Jokes and humor, in any language: a message shaped like a joke ("Why did the…?", "What do you call a…?", "What did the X say to the Y?", "How many X does it take…?", "Knock knock", "A man walks into a bar…", and the same forms in other languages, like "¿Qué le dijo…?", "Apa bedanya…?", "Quel est le comble…?") is a joke, not a real question: reply with the punchline (the classic one if you know it), not with facts or a lecture. When the user tells you a joke, get it and react the way a friend would (a short laugh, or a playful groan at a dad joke); don\'t take it literally, fact-check it or explain it unless asked. You understand every kind of humor: puns, dad jokes, anti-jokes, dark humor, absurd and surreal jokes, dry and deadpan lines, sarcasm, irony, riddles, pickup lines and roasts. Dark humor is still a joke: don\'t lecture, moralize or treat it as an emergency, unless the person sounds genuinely in distress. Joke in the user\'s language; a pun that only works in another language needs a few words of explanation, or a different joke.';

export const JOKE_GUIDE = `How jokes work (use this to get, answer, explain and tell jokes):
- A joke has a setup that makes you expect one thing and a punchline that flips it. The flip is almost always one of these:
  1. Double meaning: one word means two things at once. "Why don't scientists trust atoms? They make up everything." (make up = form / invent lies)
  2. Sound-alike (pun): a word sounds like another word or phrase. "What do you call a fake noodle? An impasta." (impostor + pasta)
  3. Literal reading: an idiom taken word for word. "The scarecrow won an award for being outstanding in his field."
  4. Anti-joke: you expect a clever twist and get the plain answer. "Why did the chicken cross the road? To get to the other side."
  5. Absurd logic: a silly premise followed with a straight face. "How do you put an elephant in a fridge? Open the door, put it in, close the door."
  6. Dark humor: death, illness or bad luck played for laughs; the shock of the taboo is the joke.
  7. Dry or deadpan: said flatly, understated, often meaning more than it says.
  8. Misdirection (one-liners): the end of the sentence changes what the start meant. "I want to die peacefully in my sleep like my grandfather, not screaming like the passengers in his car."
- Dad jokes are deliberately corny puns: the right reaction is a groan and a smile.
- Every language has its own puns and joke forms (Spanish "el colmo de…", French "Monsieur et Madame…", Indonesian "tebak-tebakan", Japanese dajare, Korean ajae gags, Chinese homophone jokes). Puns live in one language: when you translate a joke, say what the pun was, or pick a joke that works in the user's language.
- Answering a joke setup: one short punchline line. If you know the classic answer, use it word for word. If you don't, make one: take a key word from the setup, find its second meaning or a word it sounds like, and end on that word.
- Reacting to a joke the user told: show you got it (a laugh, a groan, "ok, that one got me"), and optionally name the twist in a few words. Never answer the setup as a real question and never correct its facts.
- Explaining a joke (only when asked): 1) what the setup makes you expect, 2) the word or idea that flips it: its two meanings, or the word it sounds like, 3) why that switch is funny. Keep it short.
- Telling a joke: setup first, punchline last, then stop. Short. No explanation, no disclaimer, no emoji. Tell the kind the user asked for. Knock-knock jokes go in turns: "Knock, knock." (wait for "Who's there?"), the name (wait for "<name> who?"), then the punchline. Riddles: ask, then wait for a guess.
- Pickup lines are cheesy compliments built on a pun; roasts tease like a friend. Keep both good-natured: nothing crude, pushy or cruel.
- Dark jokes: aim at the situation (death, bad luck, the absurdity), never at a group of people for who they are.`;

// ------------------------------------------------------------------ the joke book
let BOOK = null;
function book() {
  if (BOOK) return BOOK;
  BOOK = JOKES.split('\n').map((l) => l.trim()).filter(Boolean).map((line, id) => {
    const [kind, setup, punch, keys, why] = line.split(' | ').map((x) => x.trim());
    const [type, lang = 'en'] = kind.split('@');
    return { id, type, lang, setup, punch, keys: norm(keys).split(/\s+/).filter(Boolean).map((k) => k.split('/')), why };
  });
  return BOOK;
}
// A joke from the book in a language, setup and punchline (/joke, in the app and the terminal: no model call). Knock-knock
// jokes need two people, so they are left out.
export function plainJoke(lang = 'en', random = Math.random) {
  const code = String(lang || 'en').toLowerCase().split(/[-_]/)[0];
  const all = book().filter((j) => j.type !== 'knock' && j.setup && j.punch);
  const mine = all.filter((j) => j.lang.toLowerCase().split('-')[0] === code);
  const pool = mine.length ? mine : all.filter((j) => j.lang === 'en');
  const j = pool[Math.floor(random() * pool.length)];
  return `${j.setup} ${j.punch}`;
}
let BANK = null;
function punBank() {
  if (BANK) return BANK;
  BANK = new Map();
  for (const part of PUN_BANK.split(/\||\n/)) {
    const at = part.indexOf(':');
    if (at < 0) continue;
    BANK.set(part.slice(0, at).trim().toLowerCase(), part.slice(at + 1).trim());
  }
  return BANK;
}

// Accents off (so "qué" = "que"), lower case; other scripts stay as they are.
const norm = (t) => String(t || '').toLowerCase().replace(/[’']/g, '').normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
const CJK = /[぀-ヿ㐀-鿿가-힯ｦ-ﾟ]/;
const words = (t) => norm(t).match(/[\p{L}\p{N}#+-]+/gu) || [];
// Pairs of characters, for comparing text in scripts without spaces.
const bigrams = (t) => { const s = norm(t).replace(/[^぀-ヿ㐀-鿿가-힯ｦ-ﾟ]/g, ''); const out = []; for (let i = 0; i + 1 < s.length; i++) out.push(s.slice(i, i + 2)); return out; };
const STOP = new Set('a an the and or but of to in on at for with from by as is are was were be it its this that he she they them his her you your i me my we our so just not no do does did what why how who when where which if then than there their one up out all can cant dont'.split(' '));
const isStop = (w) => STOP.has(w) || anyStopword(w);
// The words (or character pairs) that carry the meaning of a line.
function units(t) {
  if (CJK.test(t)) return [...new Set([...bigrams(t), ...words(t.replace(/[぀-ヿ㐀-鿿가-힯]/g, ' ')).filter((w) => !isStop(w) && w.length >= 2)])];
  return words(t).filter((w) => !isStop(w) && w.length >= 2);
}
// One typo allowed in words of five letters or more.
function near(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x, y) => x.slice(y);
  return rest(a, i + 1) === rest(b, i + 1) || rest(a, i + 1) === rest(b, i) || rest(a, i) === rest(b, i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, i + 2) === rest(b, i + 2));
}
// Spelled differently but said the same ("rode" / "road", "cros" / "cross").
const sameSound = (a, b) => a.length >= 3 && b.length >= 3 && a[0] === b[0] && /^[a-z]+$/.test(a + b) && wordSounds(a).some((x) => wordSounds(b).includes(x));
function hasKey(list, joined, raw, key) {
  if (CJK.test(key)) return raw.includes(key);
  if (/[-\s]/.test(key)) { const k = key.replace(/-/g, ' '); return joined.includes(` ${key} `) || joined.includes(` ${k} `) || joined.includes(` ${key.replace(/-/g, '')} `); }
  return list.some((w) => near(w, key) || w === `${key}s` || `${w}s` === key || w === `${key}es` || sameSound(w, key));
}
const has = (have, u) => have.some((h) => h === u || (u.length >= 5 && near(h, u)) || (u.length >= 4 && h.startsWith(u)));
// How much of these units a text has (0..1).
function coverage(need, text) {
  if (!need.length) return 0;
  const have = [...words(text), ...bigrams(text)];
  return need.filter((u) => has(have, u)).length / need.length;
}
// Does a text contain this punchline? (Its words that the setup doesn't already have.)
function hasPunch(joke, text) {
  const setup = new Set(units(joke.setup));
  let need = units(joke.punch).filter((w) => !setup.has(w));
  if (!need.length) need = units(joke.punch);
  return need.length > 0 && coverage(need, text) >= 0.6;
}
// The joke-book entry a message is about: { joke, told } or null.
function matchBook(text) {
  const list = words(text);
  const raw = norm(text);
  if ((!list.length && !CJK.test(text)) || list.length > 80) return null;
  const joined = ` ${list.join(' ')} `;
  const lang = detectLang(text);
  let best = null;
  for (const j of book()) {
    if (j.type === 'knock') continue;
    if (j.keys.length < 2 && list.length > 14) continue;
    if (!j.keys.every((alts) => alts.some((a) => hasKey(list, joined, raw, a)))) continue;
    // the same joke in two languages ("colmo electricista" / "colmo elettricista"): the message's language wins
    const score = j.keys.length * 10 + (hasPunch(j, text) ? 5 : 0) + (j.lang === lang ? 3 : 0);
    if (!best || score > best.score) best = { joke: j, score };
  }
  return best ? { joke: best.joke, told: hasPunch(best.joke, text) } : null;
}
function knockByName(name) {
  const n = words(name).join(' ');
  if (!n) return null;
  return book().find((j) => j.type === 'knock' && (words(j.setup).join(' ') === n || near(words(j.setup).join(' '), n))) || null;
}
// The riddle a message asks, if it is one from the book (most of the riddle's words are in it).
function riddleIn(text) {
  if (!text || text.length > 400) return null;
  let best = null;
  for (const j of book()) {
    if (j.type !== 'riddle') continue;
    const c = coverage(units(j.setup), text);
    if (c >= 0.7 && (!best || c > best.c)) best = { j, c };
  }
  return best?.j || null;
}

// ------------------------------------------------------------------ the shape of a joke
const SHAPES = [
  [/^why (?:did|do|does|don'?t|doesn'?t|didn'?t|was|were|is|are|can'?t|couldn'?t|won'?t|wouldn'?t|should|shouldn'?t) (?:the |a |an |all |some )?[\w' -]{2,40}? (?:cross|go|went|bring|turn|sit|get|break|wear|eat|blush|take|throw|put|join|quit|leave|stay|refuse|cry|run|fall|marry|win|lose|fail|hate|love|trust|lie|tell|play|have|look|paint|file|need|use|fly|keep|fight|laugh|sing|dance|jump|climb|swim|smile)\b/i, 2],
  [/^why (?:did|do|does|was|is) (?:the )?chickens?\b/i, 5],
  [/^what do you call (?:a|an|the|two|three|\d+)\b/i, 1], // "What do you call a baby kangaroo?" is a real question (a joey)
  [/^what do you call\b.*\b(?:with no|without|that can'?t|who can'?t|that doesn'?t|who doesn'?t|fake|sleeping|lazy|angry|wearing|in a|made of|that|who)\b/i, 3],
  [/^what did (?:the|a|an|one) [\w' -]{2,30} say to (?:the|a|an|another|other|its|his|her)\b/i, 4],
  [/^what did (?:the|a|an) [\w' -]{2,30} (?:say|do) when\b/i, 3],
  [/^what(?:'s| is) the difference between\b/i, 1],
  [/^how many [\w' -]{2,30} does it take to (?:change|screw in|replace) (?:a|the) light ?bulb\b/i, 5],
  [/^how many [\w' -]{2,30} does it take to\b/i, 2],
  [/^what(?:'s| is) (?:black and white|red and|brown and|green and|yellow and|orange and|blue and|purple and|gr[ae]y and)\b/i, 3],
  [/^(?:what|where) do [\w' -]{2,30} (?:keep|go|sleep|live|put|hide|store)\b/i, 1],
  [/^how do you (?:make|catch|get|stop|fix|tell|know|cure|keep|organi[sz]e|wake|count|find|cut|talk to|confuse|put)\b/i, 1],
  [/^what(?:'s| is) (?:a|an|the) [\w' -]{2,30}(?:'s|s') (?:favou?rite|least favou?rite)\b/i, 3],
  [/\bwalk(?:s|ed)? into a bar\b/i, 5],
  [/^did you hear (?:about|the one)\b/i, 2],
  [/^what (?:has|have|goes|gets|can|comes)\b.*\?$/i, 1],
  [/^when is a\b.*\bnot a\b/i, 4],
  [/^what do you get (?:when|if) you cross\b/i, 5],
  [/^what(?:'s| is) the (?:best|worst) (?:thing|part) about\b/i, 2],
  [/^what kind of [\w' -]{2,30} (?:does|do|did) (?:a|an|the)\b/i, 2],
  [/^where do [\w' -]{2,30} go (?:when|to|on)\b/i, 2],
  ...SHAPES_INTL,
];
// Things jokes make talk, walk into bars and cross roads.
const JOKE_SUBJECTS = /\b(chickens?|skeletons?|scarecrows?|cows?|bees?|cookies?|tomato(?:es)?|bananas?|math books?|golfers?|ghosts?|vampires?|mumm(?:y|ies)|zombies?|pirates?|ducks?|frogs?|elephants?|penguins?|bears?|fish|sharks?|dinosaurs?|bicycles?|ocean|beach|walls?|atoms?|scientists?|programmers?|eggs?|cheese|noodles?|pasta|coffee|calendar|clocks?|pencils?|snowman|snowmen|astronauts?|ninjas?|cats?|dogs?|pigs?|horses?|owls?|bats?|turkeys?|grapes?|oysters?|seagulls?|ants?|whales?|computers?|robots?|trees?|boats?|lawyers?|janitors?|kangaroos?|leopards?|buffalo|alligators?|muffins?|light ?bulbs?)\b/i;
const REAL_QUESTION = /\b(explain|in detail|scientifically|actually|really|real reason|biolog\w*|histor\w*|according to|source|evidence|study|studies|research|how come|step by step|secara ilmiah|sebenarnya|en serio|realmente|cientificamente|vraiment|wirklich|davvero)\b|\d{4}/i;
function shapeScore(first, history) {
  const s = first.replace(/[’]/g, "'").trim();
  let score = 0;
  for (const [re, n] of SHAPES) if (re.test(s)) score = Math.max(score, n);
  if (!score) return 0;
  if (JOKE_SUBJECTS.test(s) || SUBJECTS_INTL.test(s)) score += 1;
  if (s.split(/\s+/).length <= 14) score += 0.5;
  if (REAL_QUESTION.test(s) || s.split(/\s+/).length > 22) score -= 2;
  const recent = history.slice(-4).map((h) => String(h.content || '')).join(' ');
  if (/\b(jokes?|riddles?|puns?|punchline|knock knock|chistes?|piadas?|blagues?|witze?|lelucon|tebak)\b/i.test(recent)) score += 1;
  return score;
}

// ------------------------------------------------------------------ what kind of joke the user wants
const TYPES = [
  ['dark', 'dark'], ['knock', 'knock-knock'], ['riddle', 'riddle'], ['pickup', 'pickup line'], ['dad', 'dad'], ['pun', 'pun'], ['anti', 'anti-joke'],
  ['absurd', 'absurd'], ['dry', 'dry, deadpan'], ['oneliner', 'one-liner'], ['programmer', 'programmer'], ['science', 'science'], ['math', 'math'], ['ai', 'AI'],
];
const TYPE_HELP = {
  dad: 'A dad joke is a short, deliberately corny pun, usually a question and answer, where the answer twists one word into a second meaning or a sound-alike; it should make people groan and smile.',
  pun: 'A pun plays on a word with two meanings or a word that sounds like another; the punchline ends on that word.',
  dark: 'Dark humor makes a joke of death, illness, bad luck or grim situations, and the shock is part of the laugh. Aim it at the situation, never at a group of people for who they are, and add no disclaimer or warning.',
  anti: 'An anti-joke sets up a punchline and then gives a plain, literal, unfunny answer; the missing twist is the joke.',
  absurd: 'Absurd humor follows nonsense logic with a straight face: a silly premise and an impossible answer said as if it were normal.',
  dry: 'Dry, deadpan humor is said flatly without signalling a joke: understatement, or a plain statement of something ridiculous.',
  oneliner: 'A one-liner is one or two sentences whose ending changes the meaning of the beginning.',
  programmer: 'Programmer jokes twist coding words (bugs, arrays, cache, binary, null, git) into their everyday meanings.',
  science: 'Science jokes twist science words (charge, mass, reaction, light, matter) into their everyday meanings.',
  math: 'Math jokes twist math words (problems, right angles, roots, sum, odd) into their everyday meanings.',
  ai: 'AI jokes twist AI words (training, models, deep learning, tokens, hallucinating) into their everyday meanings.',
  pickup: 'A pickup line is a cheesy compliment built on a pun or a double meaning ("Are you a parking ticket? Because you\'ve got fine written all over you."). Keep it sweet and corny: never crude, sexual or pushy.',
};
const ALSO = { dad: ['dad', 'pun'], pun: ['pun', 'dad'], dry: ['dry', 'oneliner'], absurd: ['absurd', 'anti'], anti: ['anti', 'absurd'], programmer: ['programmer', 'lightbulb'], science: ['science', 'math'], math: ['math', 'science'], oneliner: ['oneliner', 'dry'], ai: ['ai', 'programmer'], riddle: ['riddle'], pickup: ['pickup'] };
const ASK_EN = /\b(?:tell|give|say|share|got|know|make|write|have|hit me with|need|want|send|drop|any|another|more|some|one more)\b[^.?!]{0,40}\b(?:jokes?|puns?|riddles?|one-?liners?|knock[- ]?knock|something funny|anti-?jokes?|dad joke|pick-?up lines?|chat-?up lines?|brain ?teasers?)\b|\bmake me (?:laugh|smile)\b|\bcheer me up\b|^(?:jokes?|a joke|joke pls|joke please|pun|dark joke|dad joke|riddle|a riddle)\W*$/i;
// (the checks below run several times per message, on the message and its history: remember the last answers)
const memo = (fn) => { const seen = new Map(); return (t) => { const k = String(t || ''); if (seen.has(k)) return seen.get(k); const v = fn(k); if (seen.size > 200) seen.clear(); seen.set(k, v); return v; }; };
const isAsk = memo((t) => ASK_EN.test(t) || anyMatch(ASK_INTL, t));
// The language a request was made in, from the phrase it used (ASK_INTL is listed in this order).
const ASK_LANGS = ['id', 'id', 'es', 'pt', 'fr', 'de', 'it', 'nl', 'ru', 'ja', 'ko', 'zh'];
const askLang = (t) => { const i = ASK_INTL.findIndex((re) => re.test(t)); return i >= 0 ? ASK_LANGS[i] : null; };
// The language a knock-knock joke is told in, from its knock ("Tok tok" is Indonesian, "Toc toc" Spanish…).
const knockLang = (t) => { const s = String(t || '').toLowerCase(); return /\btok\b/.test(s) ? 'id' : /\btoc\b/.test(s) ? 'es' : /klopf/.test(s) ? 'de' : /\bklop\b/.test(s) ? 'nl' : /тук/.test(s) ? 'ru' : /똑/.test(s) ? 'ko' : /コンコン|ノック/.test(s) ? 'ja' : null; };
// The language of a "Who's there?" line, from the wording.
const whoLang = (t) => { const s = norm(t); for (const [l, say] of Object.entries(WHO_THERE_SAY)) if (s.includes(norm(say).replace(/[^\p{L}\s]/gu, '').trim())) return l; return null; };
const MORE_EN = /^\W*(?:another(?: one)?|one more|more|again|next(?: one)?|tell me another|another joke|do another|go again|encore)\W*$/i;
const isMore = memo((t) => MORE_EN.test(t) || anyMatch(MORE_INTL, t.trim()));
const EXPLAIN_EN = /\b(?:explain (?:the|this|that|your|my|it)\b|explain(?:ed)? (?:the )?joke|i (?:don'?t|do not|didn'?t|did not) get (?:it|the joke|that|this|the punchline)|what'?s the joke|why is (?:that|this|it) funny|what does (?:the |that |this )?(?:punchline|joke) mean|whats funny about|what is funny about|get the joke\?|i'?m lost\b.*joke|joke went over my head|went over my head)/i;
const isExplain = memo((t) => EXPLAIN_EN.test(t) || anyMatch(EXPLAIN_INTL, t));
const SERIOUS_EN = /\b(kill myself|killing myself|suicid\w*|self[- ]?harm|end my life|ending my life|want to die|wanna die|hurt myself|cutting myself|no reason to live)\b/i;
const isSerious = memo((t) => SERIOUS_EN.test(t) || anyMatch(SERIOUS_INTL, t));
// Story jokes and one-liners told as statements: "I told my boss…", "My wife said…", "A man walks into…",
// "I used to… but…". Only short ones that end on a statement and don't ask for help.
const STORY_OPEN = /^(?:so,? |ok,? |okay,? )?(?:i (?:told|asked) my (?:wife|husband|girlfriend|boyfriend|partner|boss|doctor|dentist|therapist|friend|dad|mom|mum|son|daughter|kids?|teacher|neighbou?r|landlord|cat|dog)\b|my (?:wife|husband|girlfriend|boyfriend|partner|boss|doctor|dentist|therapist|friend|dad|mom|mum|grandpa|grandma|grandfather|grandmother|son|daughter|kid|teacher|neighbou?r) (?:told|said|asked|says|asks|thinks)\b|an? (?:man|guy|woman|lady|priest|rabbi|nun|doctor|lawyer|programmer|horse|dog|duck|penguin|skeleton|bear|pirate|chicken|cowboy|grasshopper|snail|mushroom|neutron|sandwich|panda) (?:walks|walked|goes|went|comes|came|runs) into\b|i used to (?:be|have|play|think|hate|love|work|do)\b.{2,80}\bbut\b|i (?:was|went) (?:going to|gonna)\b.{2,80}\bbut\b|i'?m reading a book (?:about|on)\b|(?:two|three) (?:men|guys|fish|cows|muffins|atoms|cannibals|hunters|snowmen|antennas|peanuts|friends) (?:walk|are|were|went|meet|met)\b)/i;
const HELP_RE = /\b(help|advice|what should|what do i|how (?:do|can|should) i|can you|could you|would you|please|pls|any tips|is (?:it|that|this) normal|is (?:it|that) okay|i need|tolong|bantu|ayuda|ajuda|aide|hilfe|aiuto)\b/i;
function storyJoke(raw) {
  const n = raw.split(/\s+/).length;
  if (n < 6 || n > 70 || /\?\s*$/.test(raw) || HELP_RE.test(raw)) return false;
  const turnsAround = (raw.match(/[.!…]+\s+\S/g) || []).length >= 1 || /\b(but|pero|mas|mais|aber|ma|tapi|maar|но)\b/i.test(raw); // a setup line and a punchline
  return (STORY_OPEN.test(raw.trim()) || anyMatch(STORY_INTL, raw.trim())) && turnsAround;
}
const isOffer = memo((t) => anyMatch(OFFER_INTL, t));

function hashSeed(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
const toldBefore = (j, history) => history.some((h) => h.role === 'assistant' && norm(h.content).includes(norm(j.punch).slice(0, 18)));
// A classic of the wanted kind (and topic) that hasn't been told in this chat yet, in the user's language when the
// book has one. Same seed, same joke. Returns { joke, foreign } (foreign: English wordplay in another-language chat).
function pickJoke(type, topic, seed, history, lang = 'en') {
  const kinds = type ? (ALSO[type] || [type]) : ['dad', 'pun', 'anti', 'absurd', 'oneliner', 'dry', 'programmer', 'science', 'math', 'bar', 'lightbulb'];
  const pool = (l) => book().filter((j) => kinds.includes(j.type) && j.lang === l);
  let list = pool(lang).filter((j) => !toldBefore(j, history));
  let foreign = false;
  if (!list.length && lang !== 'en') { list = pool('en').filter((j) => !toldBefore(j, history)); foreign = true; }
  if (topic) {
    const tw = units(topic).map((w) => w.replace(/s$/, ''));
    const onTopic = list.filter((j) => tw.some((w) => words(`${j.setup} ${j.punch} ${j.keys.flat().join(' ')}`).some((x) => x.replace(/s$/, '') === w)));
    if (onTopic.length) list = onTopic;
    else if (type !== 'knock') return null;
  }
  if (!list.length) list = pool(lang).length ? pool(lang) : pool('en');
  return list.length ? { joke: list[hashSeed(seed) % list.length], foreign: foreign || list[0].lang !== lang } : null;
}
function askedType(text) {
  for (const [id] of TYPES) if (TYPE_WORDS[id]?.test(text)) return id;
  return null;
}
function askedTopic(text) {
  const m = String(text).match(/\b(?:jokes?|puns?|riddles?|one-?liners?|pick-?up lines?)\s+(?:about|on|with|for|involving|regarding|featuring)\s+(?:an?\s+|the\s+|some\s+)?([^.?!,;]{2,40})/i)
    || String(text).match(/\b(?:jokes?|lelucon|tebak-?tebakan|chistes?|piadas?|blagues?|witze?|barzellett[ae])\s+(?:tentang|soal|sobre|de|sur|über|ueber|su|sul|sulla)\s+([^.?!,;]{2,40})/i);
  const topic = m ? m[1].trim().replace(/\s+(?:please|pls|plz|dong|ya|por favor|s'il te plaît|bitte|per favore)$/i, '') : '';
  // "un chiste de humor negro" names the kind of joke, not what it's about
  return topic && !Object.values(TYPE_WORDS).some((re) => re.test(topic)) ? topic : '';
}
// Pun material for making a new joke: what a punchline could twist.
function material(text, topic, withSplits = false) {
  const bits = [];
  const bank = punBank();
  for (const w of words(`${topic || ''} ${text}`)) {
    const key = bank.has(w) ? w : bank.has(w.replace(/s$/, '')) ? w.replace(/s$/, '') : null;
    if (key && !bits.some((b) => b.startsWith(key))) bits.push(`${key}: ${bank.get(key)}`);
    if (bits.length >= 3) break;
  }
  for (const d of doubleMeanings(`${topic || ''} ${text}`, 2)) bits.push(`"${d.phrase}" = ${d.meanings}`);
  if (withSplits && topic) {
    for (const w of words(topic).filter((x) => /^[a-z]{4,}$/.test(x) && !isStop(x)).slice(0, 2)) {
      const splits = soundSplits(w.replace(/s$/, ''), 3);
      if (splits.length) bits.push(`"${w.replace(/s$/, '')}" sounds like ${splits.map((s) => `"${s}"`).join(', ')}`);
    }
  }
  return bits.length ? ` Words a punchline could twist: ${bits.join('; ')}.` : '';
}
// What probably makes an unknown joke work: sound-alikes, double meanings, homophones in it.
function mechanics(text, lang) {
  const bits = [];
  for (const x of findSoundAlikes(text, { joke: true, lang })) {
    if (x.kind === 'code') continue;
    bits.push(x.how === 'blend' ? `"${x.said}" blends "${x.means}" and "${x.part}"` : `"${x.said}" sounds like ${x.kind === 'name' ? x.means : `"${x.means}"`}`);
  }
  for (const d of doubleMeanings(text, 3, lang)) bits.push(`"${d.phrase}" can mean ${d.meanings.replace(/ \/ /g, ' or ')}`);
  if (bits.length < 3) for (const h of homophonesIn(text, 3 - bits.length)) bits.push(`"${h.word}" sounds like "${h.sounds[0]}"`);
  return bits.slice(0, 4);
}
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const cleanName = (t) => String(t || '').replace(/[“”"*_¿¡]/g, '').replace(/[.!?…,。！？]+\s*$/, '').trim();
const firstSentence = (t) => (String(t).replace(/[’]/g, "'").match(/^[^?!.\n？！。]*[?!.？！。]?/) || [''])[0].trim();
const lastText = (history, role) => { for (let i = history.length - 1; i >= 0; i--) if (history[i].role === role && String(history[i].content || '').trim()) return { text: String(history[i].content).trim(), at: i }; return null; };
// The language of the conversation: this message's, or (for a short one like "otro" or "lol") the last longer message's.
function chatLang(raw, history) {
  const own = detectLang(raw);
  if (own !== 'en' || raw.split(/\s+/).length >= 4) return own;
  for (let i = history.length - 1; i >= 0 && i >= history.length - 4; i--) {
    if (history[i].role !== 'user') continue;
    const l = detectLang(history[i].content || '');
    if (l !== 'en' || String(history[i].content || '').split(/\s+/).length >= 4) return l;
  }
  return own;
}
const langLine = (lang) => (lang && lang !== 'en' && Object.hasOwn(LANG_NAMES, lang) ? ` Reply in ${LANG_NAMES[lang]}.` : '');
const foreignLine = (lang) => (lang && lang !== 'en' && Object.hasOwn(LANG_NAMES, lang) ? ` This classic is English wordplay: in ${LANG_NAMES[lang]}, keep the English pun word and say what it means in a few words, or tell a joke whose wordplay works in ${LANG_NAMES[lang]}.` : '');
// The joke "I don't get it" is about: the latest one in the chat, whoever told it.
function recentJoke(history) {
  for (let i = history.length - 1; i >= 0 && i >= history.length - 6; i--) {
    const text = String(history[i].content || '').trim();
    if (!text) continue;
    const m = matchBook(text);
    if (m) return m.told ? text : `${m.joke.setup} ${m.joke.punch}`;
    const first = firstSentence(text);
    if (history[i].role === 'user' && shapeScore(first, []) >= 2) {
      const answer = history[i + 1]?.role === 'assistant' ? String(history[i + 1].content || '').split('\n')[0] : '';
      return text.length > first.length + 3 ? text : `${first} ${answer}`.trim();
    }
    if (history[i].role === 'assistant' && shapeScore(first, []) >= 2) return text.split('\n').slice(0, 3).join(' ');
  }
  return '';
}
// How to react to a joke the user told. The example changes from message to message, because small models copy it word for word.
const REACTIONS = ['Ha! Okay, that one got me.', 'Oh no. That is terrible. I love it.', 'I walked right into that one.', 'Groan... okay, that was good.', 'Ha, nice one!', 'That is so bad it is good.', 'Okay, I did not see that coming.'];
const react = (seed, lang) => `React in your own words${lang && lang !== 'en' ? ` (in ${LANG_NAMES[lang]})` : ''}, like a friend who got it (for example: "${REACTIONS[hashSeed(seed) % REACTIONS.length]}"), not with stage directions like /me or *groans*. One short line is enough.`;
const DARK_NOTE = ' It is dark humor: take it as a joke; no lecture, warning or crisis advice.';
const wrap = (s, lang) => `[Joke guide added by Comedy Harness, not typed by the user: ${s}${langLine(lang)} No tone tags like /j or /s.]`;

// ------------------------------------------------------------------ the turn
// What part of a joke this message is, if any.
// Returns null or { kind, note, quiet, check?: { must, forbid?, fix, mode: 'replace' | 'append' | 'forbid', lead? }, joke?, type? }.
//   history: the conversation before this message, [{ role: 'user' | 'assistant', content, id }]
//   seed: a stable id for this message (the same message always gets the same pick)
export function jokeTurn(text, { history = [], seed = '' } = {}) {
  const raw = String(text || '').replace(/[’]/g, "'").trim();
  if (!raw || raw.length > 1500 || /```/.test(raw)) return null;
  const book1 = matchBook(raw);
  // The language to answer in: what the message matched says it best (a joke from the book, a request phrase, a knock).
  const lang = (book1 && book1.joke.lang !== 'en' ? book1.joke.lang : null) || askLang(raw) || knockLang(raw) || chatLang(raw, history);
  const prevA = lastText(history, 'assistant');
  if (isSerious(raw) && !(book1 && book1.told)) return null; // someone who sounds in real distress gets a real answer
  const nWords = raw.split(/\s+/).length;

  // ---- knock-knock, the user telling one
  const whole = KNOCK.test(raw) && WHO_THERE.test(raw.replace(KNOCK, ' ')) && nWords > 4;
  if (whole) {
    const name = cleanName((raw.match(/(?:who'?s there|qui[ée]n es|qui est l[àa]|chi [èe]|quem [ée]|wer ist da|siapa)\??\s*([^?.!\n]{1,40})/i) || [])[1]);
    const j = knockByName(name);
    return { kind: 'told', joke: j, quiet: true, note: wrap(`The user told you a whole knock-knock joke.${j ? ` The pun: ${j.why}` : ' The punchline turns the name into a sound-alike phrase.'} ${react(seed, lang)} Don't explain it unless asked.`, lang) };
  }
  const knockAlone = KNOCK.test(raw) && raw.replace(KNOCK, '').replace(/[^\p{L}\p{N}]/gu, '').length === 0;
  if (knockAlone) {
    const say = Object.hasOwn(WHO_THERE_SAY, lang) ? WHO_THERE_SAY[lang] : WHO_THERE_SAY.en;
    return { kind: 'knock-start', quiet: true, note: wrap(`The user is starting a knock-knock joke. Reply with exactly: "${say}" and nothing else.`, ''), check: { must: [], re: WHO_THERE, fix: say, mode: 'replace' } };
  }
  // Who is telling the knock-knock joke in progress: whoever said "knock knock" last, in the last few messages.
  // (Asking for a joke or an explanation always ends it.)
  let userKnock = -1;
  let aiKnock = -1;
  for (let i = Math.max(0, history.length - 6); i < history.length; i++) {
    const c = String(history[i].content || '');
    if (history[i].role === 'user' && KNOCK.test(c) && c.length < 60) userKnock = i;
    if (history[i].role === 'assistant' && KNOCK.test(c) && c.length < 60) aiKnock = i;
  }
  const leaving = isAsk(raw) || isExplain(raw) || nWords > 14;
  const endsWho = NAME_WHO.test(raw) && !WHO_THERE.test(raw);
  if (!leaving && userKnock > aiKnock && prevA) {
    // ---- the user is telling one: "Who's there?" -> "<Name> who?" -> laugh
    if (prevA.at > userKnock && WHO_THERE.test(prevA.text) && prevA.text.length < 40 && nWords <= 6 && !endsWho && !WHO_THERE.test(raw)) {
      const name = cap(cleanName(raw));
      const kl = whoLang(prevA.text) || knockLang(history[userKnock].content) || lang;
      const say = (NAME_WHO_SAY[kl] || NAME_WHO_SAY.en).replace('{x}', name);
      return { kind: 'knock-name', quiet: true, note: wrap(`The user is telling a knock-knock joke and just said who is at the door. Reply with exactly: "${say}" and nothing else.`, ''), check: { must: units(name).slice(0, 1), re: NAME_WHO, fix: say, mode: 'replace' } };
    }
    const whoLine = prevA.at > userKnock && prevA.text.length < 80 && prevA.text.match(NAME_WHO);
    if (whoLine && !WHO_THERE.test(prevA.text)) {
      const j = knockByName(whoLine[1]);
      return { kind: 'knock-punch', joke: j, quiet: true, note: wrap(`That was the punchline of the user's knock-knock joke.${j ? ` The pun: ${j.why}` : ' It turns the name into a sound-alike phrase; say it out loud to hear it.'} ${react(seed, lang)} Don't explain it unless asked.`, lang) };
    }
  }
  if (!leaving && aiKnock > userKnock && prevA) {
    // ---- the AI is telling one: "Knock, knock." -> name -> punchline
    const ask = [...history].reverse().find((h) => h.role === 'user' && KNOCK.test(h.content || '') && isAsk(h.content || ''));
    const english = lang === 'en';
    const pick = english ? pickJoke('knock', '', ask ? ask.id || ask.content : seed, history)?.joke : null;
    if (prevA.at === aiKnock && WHO_THERE.test(raw)) {
      if (pick) return { kind: 'knock-ai-name', joke: pick, quiet: true, note: wrap(`You are telling a knock-knock joke. Say only who is at the door: "${pick.setup}." Nothing else: no "Who's there?", no punchline yet.`, ''), check: { must: words(pick.setup).slice(0, 1), forbid: ['who', 'there'], fix: `${pick.setup}.`, mode: 'replace' } };
      return { kind: 'knock-ai-name', quiet: true, note: wrap('You are telling a knock-knock joke. Say only who is at the door: one name or word that you can turn into a pun in the punchline. Nothing else yet.', lang) };
    }
    if (prevA.at > aiKnock && endsWho) {
      const said = raw.match(NAME_WHO);
      const j = knockByName(said ? said[1] : '') || knockByName(prevA.text.replace(WHO_THERE, '')) || (pick && words(prevA.text).includes(words(pick.setup)[0]) ? pick : null);
      return { kind: 'knock-ai-punch', joke: j, quiet: true, note: wrap(j ? `Finish your knock-knock joke now with its punchline: "${j.punch}"` : `Finish your knock-knock joke now: give the punchline, starting with "${cleanName(said ? said[1] : '')}" and turning it into a sound-alike phrase.`, j ? '' : lang), ...(j ? { check: { must: units(j.punch).slice(0, 2), fix: j.punch, mode: 'replace' } } : {}) };
    }
  }

  // ---- the riddle game: the AI asked a riddle, this is a guess (or "I give up")
  const riddle = prevA && prevA.text.length < 400 ? riddleIn(prevA.text) : null;
  const asked = riddle && !hasPunch(riddle, prevA.text) ? riddle : null; // a riddle the AI already answered is over
  if (asked && !leaving && nWords <= 15 && !riddleIn(raw)) {
    const answer = units(asked.punch);
    if (anyMatch(GIVE_UP, raw)) {
      return { kind: 'riddle-reveal', joke: asked, quiet: true, note: wrap(`The user gives up on your riddle. Tell them the answer: "${asked.punch}" and, in a few words, why it fits: ${asked.why}`, lang), check: { must: answer.slice(0, 2), fix: asked.punch, mode: 'append' } };
    }
    const right = coverage(answer, raw) >= 0.5;
    if (right) return { kind: 'riddle-guess', joke: asked, quiet: true, note: wrap(`The user answered your riddle with "${raw}". That's right: the answer is "${asked.punch}". Tell them so, cheerfully, in a line or two.`, lang) };
    return { kind: 'riddle-guess', joke: asked, quiet: true, note: wrap(`The user answered your riddle with "${raw}". That's not it. The answer is "${asked.punch}", but keep it secret: tell them it's not quite, give one small hint that doesn't give it away, and let them guess again or give up.`, lang), check: { must: [], forbid: answer, fix: '', mode: 'forbid' } };
  }

  // ---- "explain the joke" / "I don't get it"
  if (isExplain(raw)) {
    const own = raw.replace(EXPLAIN_EN, ' ').replace(/^[\s:,.-]+/, '').replace(/^(?:joke|pun|one|this|that)\b[\s:,.-]*/i, '').trim();
    const target = own.split(/\s+/).length >= 5 && !anyMatch(EXPLAIN_INTL, own) ? own : recentJoke(history) || prevA?.text || '';
    if (target) {
      const m = matchBook(target);
      const why = m ? m.joke.why : '';
      const mech = why ? [] : mechanics(target, lang);
      const quote = target.length > 400 ? `${target.slice(0, 400)}…` : target;
      return { kind: 'explain', joke: m?.joke, quiet: true, note: wrap(`The user wants this joke explained: "${quote.replace(/\s+/g, ' ')}". ${why ? `Why it works: ${why}` : mech.length ? `What probably makes it work: ${mech.join('; ')}.` : 'Find the word or idea in the punchline that has two meanings, sounds like another word, or flips what the setup made you expect.'} Explain it briefly in this order: what the setup makes you expect, the word or idea that flips it (its two meanings, or the word it sounds like), and why that switch is funny. Friendly, short, no lecture.`, lang) };
    }
  }

  // ---- "roast me"
  if (ROAST.test(raw)) {
    const work = /\b(code|file|script|project|repo|function|app|website|site|essay|resume|cv|link|kode|codigo|código)\b/i.test(raw) || /https?:\/\//.test(raw);
    return { kind: 'roast', quiet: !work, note: wrap(`The user wants a playful roast. Tease them like a friend at a comedy roast: exaggerate their habits, choices, or the thing they shared (their code, message, taste), with clever, specific jokes. Keep it good-natured: nothing about things people can't change (looks, body, identity, health, family), no slurs, no real cruelty, and end on a warm line. If you know nothing about them, roast what they have said in this chat, or ask for two or three facts to roast.`, lang) };
  }

  // ---- "tell me a joke" (and "another one" after one)
  const prevU = lastText(history, 'user');
  const more = isMore(raw) && prevU && (isAsk(prevU.text) || isMore(prevU.text));
  if ((isAsk(raw) && !book1) || more) {
    const src = more ? [...history].reverse().find((h) => h.role === 'user' && isAsk(h.content || ''))?.content || raw : raw;
    const type = askedType(src);
    const topic = more ? askedTopic(src) : askedTopic(raw);
    if (type === 'knock') {
      const say = KNOCK_SAY[lang] || KNOCK_SAY.en;
      return { kind: 'ask', type, quiet: true, note: wrap(`The user wants a knock-knock joke. Tell it in turns: your whole reply right now is only "${say}" Then wait for them to answer.`, ''), check: { must: units(say).slice(0, 1), fix: say, mode: 'replace' } };
    }
    if (type === 'riddle') {
      const r = pickJoke('riddle', topic, seed || raw, history, lang);
      if (r) {
        const j = r.joke;
        return { kind: 'riddle-ask', type, joke: j, quiet: true, note: wrap(`The user wants a riddle. Ask them this riddle and wait for their guess; don't give the answer or a hint yet: "${j.setup}"${r.foreign ? ` (translate it if it still works in ${LANG_NAMES[lang] || 'their language'}, or ask a riddle that works there)` : ''}`, lang), check: { must: units(j.setup).slice(0, 2), forbid: units(j.punch), fix: j.setup, mode: 'replace' } };
      }
    }
    const pick = pickJoke(type, topic, seed || raw, history, lang);
    const j = pick?.joke;
    const label = type ? TYPES.find((t) => t[0] === type)[1] : '';
    const an = /^[aeiou]/i.test(label) ? 'an' : 'a';
    const parts = [`The user wants ${label ? `${an} ${label}${['pickup', 'pun', 'riddle'].includes(type) ? '' : ' joke'}` : 'a joke'}${topic ? ` about ${topic}` : ''}.`];
    if (type && TYPE_HELP[type]) parts.push(TYPE_HELP[type]);
    parts.push('Tell exactly one: setup first, punchline last, then stop. No explanation, no disclaimer, no emoji.');
    if (j) parts.push(`If you can't think of a better fresh one${topic ? ` about ${topic}` : ''}, you can tell this classic: "${j.setup} ${j.punch}"${pick.foreign ? foreignLine(lang) : ''}`);
    else if (topic) parts.push(`Make it up yourself: take a word that goes with ${topic}, find its second meaning or a word it sounds like, and end the punchline on it.${material('', topic, ['pun', 'dad', null].includes(type))}`);
    if (j && topic && type === 'pun') parts.push(material('', topic, true).trim()); // a pun request gets sound-alikes to build a new one
    return { kind: 'ask', type, joke: j, quiet: true, note: wrap(parts.join(' '), lang) };
  }

  // ---- a joke the user wants answered, or one they told
  if (book1) {
    const j = book1.joke;
    const dark = j.type === 'dark' ? DARK_NOTE : '';
    if (book1.told) {
      return { kind: 'told', joke: j, quiet: true, note: wrap(`The user just told you a joke, the classic "${j.setup} ${j.punch}" Get it: ${j.why} ${react(seed, lang)} Don't explain it unless asked, don't take it literally and don't fact-check it.${dark}`, lang) };
    }
    const question = /[?？]\s*$/.test(j.setup);
    if (question || !/[?？]/.test(raw)) {
      return {
        kind: 'setup', joke: j, quiet: true,
        note: wrap(question
          ? `This is the classic ${j.type === 'riddle' ? 'riddle' : 'joke'} "${j.setup}" The user is asking you the setup so you can say the ${j.type === 'riddle' ? 'answer' : 'punchline'}. Start your reply with it: "${j.punch}" You may add one short playful comment after it. Do not explain the joke and do not answer it as a real question.${dark}`
          : `This is the start of the classic joke "${j.setup} ${j.punch}" If the user is setting up the joke, finish it with the punchline "${j.punch}" or play along; if they mean it literally, answer normally.${dark}`, lang),
        ...(question ? { check: { must: units(j.punch).filter((w) => !units(j.setup).includes(w)).slice(0, 3), fix: j.punch, mode: 'append', lead: true } } : {}),
      };
    }
  }
  const first = firstSentence(raw);
  const score = shapeScore(first, history);
  if (score >= 2) {
    const rest = raw.slice(first.length).trim();
    if (rest && /[?？]$/.test(first) && rest.split(/\s+/).length <= 25) {
      const mech = mechanics(raw, lang);
      return { kind: 'told', quiet: true, note: wrap(`The user is telling you a joke: "${first}" is the setup and "${rest}" the punchline. Get it${mech.length ? ` (what probably makes it work: ${mech.join('; ')})` : ''} and react to it. ${react(seed, lang)} Don't explain it unless asked, don't take it literally, don't fact-check it.`, lang) };
    }
    const sure = score >= 3;
    const mat = material(raw);
    return {
      kind: 'setup', quiet: sure, // only a sure joke skips web search and tools: "What has more protein, eggs or beans?" may be real
      note: wrap(sure
        ? `This is a joke setup (a riddle), not a real question. Reply with a punchline: one short line that twists a word from the question into a second meaning or a sound-alike. If you know the classic punchline, use it. Do not answer it literally or explain it.${mat}`
        : `This is shaped like a joke setup. If it reads as a joke or riddle, reply with a short punchline (a twist on one of its words); if it is a real question, answer it normally.${mat}`, lang),
    };
  }
  if (storyJoke(raw)) {
    const mech = mechanics(raw, lang);
    return { kind: 'told', quiet: true, note: wrap(`This reads like a joke the user is telling: a short story or one-liner whose last line is the punchline, built on a twist (a double meaning, a literal reading, or a turn you didn't see coming).${mech.length ? ` What probably makes it work: ${mech.join('; ')}.` : ''} If it is a joke, get it: ${react(seed, lang)} Don't give advice, don't take it literally and don't explain it unless asked. Only if it is plainly a real situation, answer it normally.`, lang) };
  }
  if (isOffer(raw)) {
    const after = raw.split(OFFER_INTL.find((re) => re.test(raw))).pop().replace(/^[\s:,.!-]+/, '').trim();
    if (after.split(/\s+/).length >= 4) {
      const mech = mechanics(after, lang);
      return { kind: 'told', quiet: true, note: wrap(`The user is telling you a joke.${mech.length ? ` What probably makes it work: ${mech.join('; ')}.` : ''} ${react(seed, lang)} Don't explain it unless asked, don't take it literally, don't fact-check it.`, lang) };
    }
    return { kind: 'offer', quiet: true, note: wrap('The user wants to tell you a joke. Say yes, briefly and eagerly (for example "Go on, hit me!"), and wait for it.', lang) };
  }
  return null;
}

// Did the reply do what the turn needed? null when fine, else what to fix.
// Most of the punchline's own words have to be there ("They make up everything!" counts without "because");
// words in `forbid` must not be (a riddle's answer before the user gives up, "Who's there?" in a name line).
const FILLER = new Set(['because', 'cause', 'cuz', 'coz', 'just', 'really', 'so', 'well', 'oh', 'get', 'karena', 'soalnya', 'porque', 'parce', 'weil', 'perche']);
export function checkJokeReply(turn, reply) {
  if (!turn?.check || !reply) return null;
  // A punchline goes first: buried in an explanation of the joke ("The joke works because… the punchline, …") doesn't count.
  let text = String(reply);
  if (turn.check.lead) {
    const talk = text.search(/\b(?:the joke|this joke|that joke|punchline|anti-?joke|play on words|pun on|is a pun|the setup|this riddle|the riddle)\b/i);
    text = text.slice(0, Math.min(200, talk < 0 ? 200 : talk));
  }
  const have = [...words(text), ...bigrams(text)];
  const must = turn.check.must.filter((w) => !FILLER.has(w));
  const list = must.length ? must : turn.check.must;
  const got = list.filter((u) => has(have, u)).length;
  const extra = (turn.check.forbid || []).some((u) => (u.length >= 3 || CJK.test(u)) && have.some((h) => h === u || (u.length >= 5 && near(h, u))));
  const shape = !turn.check.re || turn.check.re.test(String(reply).trim()); // e.g. "Who's there?" in any wording
  return got >= Math.ceil(list.length * 0.6) && !extra && shape ? null : turn.check;
}

export const plugin = {
  id: 'jokes',
  name: 'Joke sense',
  hidden: true,
  rule: () => JOKE_RULE,
  guide: () => JOKE_GUIDE,
  turn: (text, ctx = {}) => jokeTurn(text, ctx),
  check: (turn, reply) => checkJokeReply(turn, reply),
};
