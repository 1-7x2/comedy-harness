// Hidden plugin 1: wordplay, sound-alike spellings and chat slang, in any language.
// People write words the way they sound, as a joke or on purpose: "Chat Gee Pete" (ChatGPT), "Claw Do" (Claude),
// "Tea chair" / "Teach her" / "Ti choir" (teacher), "Elel Em-ice" (LLMs). In Indonesian it's "Cet Ge Pe Te", in French
// ChatGPT sounds like "chat, j'ai pété"; Japanese writes Claude as クロード, Korean as 클로드, Russian as Клод.
// Chat has its own shorthand too: "wkwk", "mdr", "salu2", "ㅋㅋ", and number puns like Chinese 520 (I love you).
// Big models usually get these; small local ones read them literally. So the harness listens for them itself: every
// user message is read "out loud" with the sound engine in its own language, phrases that sound like a known name or
// word are found, and the model gets a short hidden note saying what a person would hear. The model still decides.
//
// Always on, never shown in the app (no Skills entry, no setting). Used by app.js and cli.js through ./index.js.
import { phraseSounds, tokenSounds, soundDistance, soundLimit, skeleton, wordSounds, VOWELS, combineSounds } from './sound.js';
import { soundsIn, NUMBER_WORDS, numberWord } from './sound-intl.js';
import { detectLang, isStopword, LANG_NAMES } from './lang.js';
import { NAMES, COMMON, COMMON_MORE, HOMOPHONES, DOUBLE } from './lexicon.js';
import { SLANG, ALIASES, DOUBLE_INTL } from './lexicon-intl.js';

export const WORDPLAY_RULE = 'Wordplay, sound-alike spelling and chat slang, in any language: people often write a word the way it sounds instead of how it is spelled, as a joke, a pun or a nickname. Read odd-looking phrases out loud in your head, in the language they are written in, before deciding what they mean. Split words join up ("Tea chair" or "Teach her" = teacher), letters can be written as their names ("Gee Pete" = G-P-T, so "Chat Gee Pete" = ChatGPT; in Indonesian "Cet Ge Pe Te"; "Elel Em-ice" = LLMs), near-rhymes stand in for names ("Claw Do" = Claude), names are spelled in other scripts (クロード, 클로드, Клод, 克劳德 = Claude), and digits stand for sounds ("gr8" = great, "salu2" = saludos, Chinese 520 = I love you). When the literal words make little sense but the sound points to a real word or name, go with the real one and answer about it (it is wordplay, not a spelling of the name to copy). If it was clearly a deliberate pun, you may enjoy it in a few words; never lecture about spelling. You can make puns like this yourself, in the user\'s language, when they ask for wordplay.';

// ------------------------------------------------------------------ word lists
const STOP = new Set(('a an the and or but of to in on at for with from by as is are was were be been am i im me my we our us you your it its this that '
  + 'these those they them their he she his her him so just also now then very there here what which who whom when where why how will would can could '
  + 'should do does did not no yes if than like some any about into over more most much many get got go oh ok okay hey hi yo well too all up out').split(' '));
let LEX = null;
const syllables = (w) => (String(w).toLowerCase().match(/[aeiouy]+/g) || []).length;
function targetSounds(text, say) {
  if (say) return phraseSounds(say.split('_'));
  return phraseSounds(text.split('_'));
}
function addTarget(index, t) {
  for (const s of t.sounds) {
    const sk = skeleton(s);
    const keys = new Set([sk]);
    for (let i = 0; i < sk.length; i++) keys.add(sk.slice(0, i) + sk.slice(i + 1));
    for (const k of keys) { if (!index.has(k)) index.set(k, []); index.get(k).push(t); }
  }
}
function lexicon() {
  if (LEX) return LEX;
  const known = new Set();
  for (const w of `${COMMON} ${COMMON_MORE}`.split(/\s+/)) if (w) known.add(w.toLowerCase().replace(/[’']/g, ''));
  const targets = [];
  const seen = new Set();
  for (const raw of NAMES.split(/\s+/)) {
    if (!raw) continue;
    const [name, say] = raw.split('=');
    if (seen.has(name)) continue;
    seen.add(name);
    targets.push({ text: name.replace(/_/g, ' '), letters: name.toLowerCase().replace(/[^a-z]/g, ''), kind: 'name', say: !!say, sounds: targetSounds(name, say) });
  }
  for (const w of known) {
    if (w.length < 5 || syllables(w) < 2 || seen.has(w)) continue;
    targets.push({ text: w, letters: w, kind: 'word', sounds: wordSounds(w) });
  }
  const index = new Map();
  for (const t of targets) addTarget(index, t);
  LEX = { known, targets, index };
  return LEX;
}
// Names read the way another language says them (its letter names and spelling), next to the English reading.
const NAME_INDEX = new Map();
function nameIndex(lang) {
  if (NAME_INDEX.has(lang)) return NAME_INDEX.get(lang);
  const index = new Map();
  for (const t of lexicon().targets) {
    if (t.kind !== 'name') continue;
    const sounds = new Set(t.sounds);
    if (lang !== 'en' && !t.say) for (const s of combineSounds(t.text.split(/\s+/).map((p) => soundsIn(p, lang)))) sounds.add(s);
    addTarget(index, { ...t, sounds: [...sounds] });
  }
  NAME_INDEX.set(lang, index);
  return index;
}

// A real word? Checks the list, then common endings (running -> run, tried -> try, teachers -> teacher).
const ENDINGS = [['ies', 'y'], ['ied', 'y'], ['ying', 'y'], ['ing', ''], ['ing', 'e'], ['ed', ''], ['ed', 'e'], ['d', ''], ['es', ''], ['s', ''],
  ['er', ''], ['er', 'e'], ['ers', ''], ['est', ''], ['ly', ''], ['ily', 'y'], ['ness', ''], ['ful', ''], ['less', ''], ['ment', ''], ['y', '']];
export function isKnownWord(word, extra) {
  const w = String(word || '').toLowerCase().replace(/[’']/g, '');
  const { known } = lexicon();
  if (!w || known.has(w) || STOP.has(w) || extra?.has(w)) return true;
  for (const [suf, rep] of ENDINGS) {
    if (!w.endsWith(suf) || w.length - suf.length < 3) continue;
    const stem = w.slice(0, -suf.length);
    if (suf === 'd' && !stem.endsWith('e')) continue; // "used" is use + d, but "clawd" is not claw + d
    if (known.has(stem + rep) || extra?.has(stem + rep)) return true;
    if (/(.)\1$/.test(stem) && known.has(stem.slice(0, -1))) return true; // running -> run
  }
  return false;
}

// ------------------------------------------------------------------ reading a message
const QUOTE_OPEN = /["“‘'「『«]/;
const QUOTE_CLOSE = /["”’'」』»]/;
// Letters said by their names, in English and the other languages read here.
const LETTER_WORDS = new Set(('ay bee see sea dee ee eff gee aitch eye jay kay el elle em en oh pee cue queue ar are ess tee tea you vee ex why zee zed pete elel '
  + 'be ce de ef ge ha je ka er es te ve we ye zet ji pi ti si di bi ai ei ou ze pe ke ku efe ele eme ene ese ube jota hota').split(' '));
// Words that say "this is wordplay / I'm laughing", in several languages.
const CONTEXT = /(?<![\p{L}])(puns?|wordplay|word play|sounds? like|say it (?:out loud|aloud)|said (?:out )?loud|out loud|read (?:it )?aloud|homophones?|get it|geddit|lol|lmao|lmfao|haha\w*|hehe\w*|xd|nickname|misspell\w*|spelled|spelt|wkwk\w*|awokwok\w*|plesetan|pelesetan|jaja\w*|jeje\w*|juego de palabras|kkk+|rsrs\w*|trocadilho|mdr|ptdr|jeu de mots|calembour|wortspiel|wortwitz|gioco di parole|ahah\w*|woordgrap|ахах\w*|хаха\w*|каламбур|лол)(?![\p{L}])|www|ｗｗ|草|ダジャレ|駄洒落|ㅋㅋ|ㅎㅎ|말장난|哈哈|谐音|笑死|梗/iu;
const ASKED_BEFORE = /(?:(?:what|who)(?:'s|’s|s| is| are| was)|apa itu|apaan|siapa|qu[ée] es|qui[ée]n es|o que [ée]|quem [ée]|c'est quoi|qui est|qu'est-ce que|was ist|wer ist|che cos'?[èe]|cos'?[èe]|chi [èe]|wat is|wie is|что такое|кто такой|кто такая)\s*$/iu;
const ASKED_AFTER = /^\s*(?:itu apa|itu siapa|apaan|apa sih|siapa sih|って何|ってなに|とは|は何|って誰|은 뭐|는 뭐|가 뭐|이 뭐|是什么|是谁|是啥|là gì|là ai|это что|это кто)/iu;
const HIRA = /[぀-ゟ]/;
const KATA = /[゠-ヿㇰ-ㇿｦ-ﾟ]/;
const scriptOfChar = (c) => (HIRA.test(c) ? 'hira' : KATA.test(c) ? 'kata' : /[가-힯]/.test(c) ? 'hangul' : /[一-鿿㐀-䶿]/.test(c) ? 'han'
  : /[Ѐ-ӿ]/.test(c) ? 'cyrillic' : /[Ͱ-Ͽ]/.test(c) ? 'greek' : /[\p{L}\p{N}]/u.test(c) ? 'latin' : 'other');

// Splits a message into runs of words without punctuation between them. Code, links and file paths are skipped.
// A change of writing system splits a word ("チャットGPT" -> チャット + GPT) but keeps the run.
function readTokens(text) {
  const clean = String(text || '').slice(0, 2500)
    .replace(/```[\s\S]*?(```|$)/g, (m) => ' '.repeat(m.length))
    .replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length))
    .replace(/https?:\/\/\S+|www\.\S+\.\S+|\S+\.(?:js|ts|py|md|json|html|css|txt|exe|png|jpg)\b|[A-Za-z]:\\\S*/g, (m) => ' '.repeat(m.length));
  const letters = clean.replace(/[^A-Za-z]/g, '');
  const shouting = letters.length > 12 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.6;
  const runs = [];
  let run = [];
  let sentenceStart = true;
  const re = /[\p{L}\p{N}][\p{L}\p{N}\p{M}’']*|-|[^\s\p{L}\p{N}-]/gu;
  let m;
  let lastEnd = 0;
  while ((m = re.exec(clean))) {
    const tok = m[0];
    const gap = clean.slice(lastEnd, m.index);
    if (/\n/.test(gap) && run.length) { runs.push(run); run = []; sentenceStart = true; }
    if (tok === '-') { if (run.length) run[run.length - 1].hyphen = true; lastEnd = m.index + 1; continue; }
    if (!/[\p{L}\p{N}]/u.test(tok)) {
      if (run.length) runs.push(run);
      run = [];
      if (/[.!?…。！？]/.test(tok)) sentenceStart = true;
      lastEnd = m.index + tok.length;
      continue;
    }
    // split at changes of writing system
    let from = 0;
    const word = tok.replace(/[’']+$/, '');
    for (let k = 1; k <= word.length; k++) {
      if (k < word.length && (scriptOfChar(word[k]) === scriptOfChar(word[from]) || scriptOfChar(word[k]) === 'other')) continue; // j'ai stays one word
      const piece = word.slice(from, k);
      const start = m.index + from;
      run.push({ text: piece, lower: piece.toLowerCase().replace(/[’']/g, ''), start, end: start + piece.length, cap: /^\p{Lu}/u.test(piece), sentenceStart, hyphen: false,
        script: scriptOfChar(piece[0]), ascii: /^[A-Za-z0-9’']+$/.test(piece), digits: /\d/.test(piece) && /\p{L}/u.test(piece) });
      sentenceStart = false;
      from = k;
    }
    lastEnd = m.index + tok.length;
  }
  if (run.length) runs.push(run);
  return { runs, clean, shouting, count: runs.reduce((n, r) => n + r.length, 0) };
}
// Runs made only of tokens a reader can handle (a token it can't read ends the run).
const subRuns = (runs, ok) => runs.flatMap((r) => { const out = []; let cur = []; for (const t of r) { if (ok(t)) cur.push(t); else { if (cur.length) out.push(cur); cur = []; } } if (cur.length) out.push(cur); return out; });
// A candidate's signals that it is deliberate wordplay.
function signals(toks, run, clean, shouting) {
  const n = toks.length;
  const mid = toks.some((x) => x.cap && !x.sentenceStart && !shouting);
  const allCap = n >= 2 && toks.every((x) => x.cap) && !shouting;
  const before = clean[toks[0].start - 1] || '';
  const after = clean[toks[n - 1].end] || '';
  const quoted = QUOTE_OPEN.test(before) && QUOTE_CLOSE.test(after);
  const hyphened = n >= 2 && toks.slice(0, -1).every((x) => x.hyphen);
  const whole = n === run.length && n <= 4; // the phrase is all there is between two punctuation marks
  const asked = ASKED_BEFORE.test(clean.slice(Math.max(0, toks[0].start - 16), toks[0].start)) || ASKED_AFTER.test(clean.slice(toks[n - 1].end, toks[n - 1].end + 8));
  return { mid, allCap, quoted, hyphened, whole, asked };
}
// Candidates from an index: targets whose consonant outline is within one change of the phrase's.
function lookup(index, sounds) {
  const cands = new Set();
  for (const s of sounds) {
    const sk = skeleton(s);
    if (!sk) continue;
    const keys = [sk];
    for (let k = 0; k < sk.length; k++) keys.push(sk.slice(0, k) + sk.slice(k + 1));
    for (const key of keys) for (const t of index.get(key) || []) cands.add(t);
  }
  return cands;
}
function closest(cands, sounds, letters, n) {
  let best = null;
  for (const t of cands) {
    // The name or word itself, just written apart ("Deep Seek") or with words around it ("Comedy Harness is"): not a pun.
    if (t.letters && t.letters === letters) return { literal: true };
    if (t.letters && letters && (letters.includes(t.letters) || (n === 1 && (t.letters.startsWith(letters) || letters.startsWith(t.letters) || (t.kind === 'name' && t.letters.includes(letters)))))) continue;
    for (const a of sounds) for (const b of t.sounds) {
      if (b.length < 3 && !(t.kind === 'name' && n >= 2)) continue;
      const d = soundDistance(a, b);
      if (d > soundLimit(a, b)) continue;
      const norm = d / Math.max(a.length, b.length);
      if (!best || norm < best.norm) best = { t, d, norm, a, b };
    }
  }
  return best;
}

// ---- English (and English words inside other languages)
// foreign: the message is in another language, so words missing from the English list aren't "made up".
function englishPass(text, opts, foreign) {
  const { index } = lexicon();
  const { runs, clean, shouting, count } = readTokens(text);
  if (!count) return [];
  // Words the assistant used normally are real words; names from the conversation and the caller are extra targets.
  const userWordsSet = new Set();
  const extraKnown = new Set();
  const extraTargets = [];
  const seenExtra = new Set();
  for (const h of (opts.history || []).slice(-12)) {
    const words = String(h.content || '').slice(0, 4000).match(/[A-Za-z][A-Za-z’']+/g) || [];
    if (h.role === 'user') words.forEach((w) => userWordsSet.add(w.toLowerCase()));
  }
  for (const h of (opts.history || []).slice(-12)) {
    const words = String(h.content || '').slice(0, 4000).match(/[A-Za-z][A-Za-z’']+/g) || [];
    for (const w of words) {
      const lw = w.toLowerCase().replace(/[’']/g, '');
      if (h.role === 'assistant' && !userWordsSet.has(lw)) extraKnown.add(lw);
      if (/^[A-Z][a-z]+[A-Z]|^[A-Z][a-z]{3,}$/.test(w) && w.length >= 5 && !seenExtra.has(lw) && h.role === 'assistant') { seenExtra.add(lw); extraTargets.push(w); }
    }
  }
  for (const n of opts.names || []) if (n && !seenExtra.has(String(n).toLowerCase())) { seenExtra.add(String(n).toLowerCase()); extraTargets.push(String(n)); }
  const extra = extraTargets.slice(0, 60).map((w) => ({ text: w, letters: w.toLowerCase().replace(/[^a-z]/g, ''), kind: 'name', sounds: phraseSounds(w.split(/\s+/)) }));

  const ctxSignal = CONTEXT.test(clean) || !!opts.joke;
  const read = (t) => (t.digits ? soundsIn(t.text, 'en') : tokenSounds(t.text, { shouting }));
  const found = [];
  for (const run of subRuns(runs, (t) => t.ascii && /[A-Za-z]/.test(t.text))) {
    for (let i = 0; i < run.length; i++) {
      for (let n = 1; n <= 4 && i + n <= run.length; n++) {
        const toks = run.slice(i, i + n);
        if (toks.every((t) => STOP.has(t.lower) && !LETTER_WORDS.has(t.lower))) continue;
        // A hyphenated word is one unit: never cut "Em-ice" in half.
        if (toks[n - 1].hyphen || (i > 0 && run[i - 1].hyphen)) continue;
        const letters = toks.map((t) => t.lower).join('').replace(/[^a-z]/g, '');
        if (letters.length < 2 || (letters.length < 3 && !toks.some((t) => t.digits))) continue;
        const knownAll = toks.every((t) => !t.digits && isKnownWord(t.lower, extraKnown));
        if (n === 1 && knownAll) continue;
        const sounds = combineSounds(toks.map(read));
        const cands = lookup(index, sounds);
        for (const t of extra) cands.add(t);
        const best = closest(cands, sounds, letters, n);
        if (!best || best.literal) continue;
        const { t } = best;
        if (skeleton(best.b).length < 2 && !(best.d === 0 && n >= 2)) continue;
        // Is it worth saying? Real words need a hint that they're wordplay (odd capitals, quotes, hyphens, the phrase
        // standing on its own, "what is…", "lol", "pun", a joke); a made-up word doesn't.
        const unknown = !foreign && toks.some((x) => x.digits || !isKnownWord(x.lower, extraKnown));
        const { mid, allCap, quoted, hyphened, whole, asked } = signals(toks, run, clean, shouting);
        const signal = mid || allCap || quoted || hyphened || whole || asked || ctxSignal;
        // A lower-case real word with an ordinary ending ("clawed", "gems") is that word, not a name.
        const plainForm = n === 1 && !toks[0].cap && /(?:ed|ing|s|er|ly)$/.test(toks[0].lower);
        const digits = toks.some((x) => x.digits); // "gr8", "l8r": a spelling with digits is always on purpose
        let ok;
        // (A single word here is always a made-up one. A capital alone doesn't make it a pun on a common word: "Japan" is a name.)
        if (n === 1) ok = letters.length >= 2 && (digits || (letters.length >= 4 && (foreign ? t.kind === 'name' && (mid || quoted || asked) : t.kind === 'name' ? !plainForm || mid || quoted : quoted || ctxSignal || asked)));
        // A made-up word in the phrase is a strong hint, but not with a little word glued on ("a programar") or a loose match.
        else if (unknown && !STOP.has(toks[0].lower) && !STOP.has(toks[n - 1].lower) && best.norm <= 0.12) ok = true;
        else if (unknown && !(mid || allCap || quoted || hyphened || whole || asked)) ok = false;
        // Only a "this is a joke / lol" hint: not enough for a phrase with little words in it ("call a" is not "koala").
        else if (!(mid || allCap || quoted || hyphened || whole || asked)) ok = signal && !toks.some((x) => STOP.has(x.lower)) && best.norm <= 0.1;
        else ok = true;
        // "harness is" is just "harnesses" said out loud: grammar, not a pun.
        if (ok && n >= 2 && ['s', 'es', 'ed', 'd', 'ing'].some((e) => t.letters === toks[0].lower + e || t.letters === toks[0].lower.replace(/e$/, '') + e)) ok = false;
        if (!ok) continue;
        const how = toks.some((x) => LETTER_WORDS.has(x.lower) || /^[A-Z]{2,6}$/.test(x.text)) && /[A-Z]{2,}/.test(t.text) ? 'letters' : 'sounds';
        const sure = t.kind === 'name' || unknown || quoted || hyphened || mid || allCap || digits;
        found.push({ start: toks[0].start, end: toks[n - 1].end, said: clean.slice(toks[0].start, toks[n - 1].end), means: t.text, kind: t.kind, how, norm: best.norm, span: n, core: toks.filter((x) => !STOP.has(x.lower) || LETTER_WORDS.has(x.lower)).length, sure });
      }
    }
  }
  return found;
}

// ---- the message's own language, for languages written in Latin letters ("Cet Ge Pe Te", "chat, j'ai pété")
function languagePass(text, lang, opts) {
  const index = nameIndex(lang);
  const { runs, clean, shouting } = readTokens(text);
  const ctxSignal = CONTEXT.test(clean) || !!opts.joke;
  const found = [];
  for (const run of subRuns(runs, (t) => t.script === 'latin')) {
    for (let i = 0; i < run.length; i++) {
      for (let n = 1; n <= 4 && i + n <= run.length; n++) {
        const toks = run.slice(i, i + n);
        if (toks.every((t) => isStopword(t.lower, lang) && !LETTER_WORDS.has(t.lower))) continue;
        if (toks[n - 1].hyphen || (i > 0 && run[i - 1].hyphen)) continue;
        const letters = toks.map((t) => t.lower).join('').normalize('NFD').replace(/[^a-z]/g, '');
        if (letters.length < 3) continue;
        const sounds = combineSounds(toks.map((t) => soundsIn(t.text, lang, { shouting })));
        const best = closest(lookup(index, sounds), sounds, letters, n);
        if (!best || best.literal) continue;
        if (skeleton(best.b).length < 2 && !(best.d === 0 && n >= 2)) continue;
        const { mid, allCap, quoted, hyphened, whole, asked } = signals(toks, run, clean, shouting);
        const spelled = n >= 2 && toks.every((x) => LETTER_WORDS.has(x.lower) || /^\p{Lu}{1,6}$/u.test(x.text) || x.cap);
        const ok = n === 1
          ? ((best.norm === 0 && letters.length >= 4) || mid || quoted || asked) && !isStopword(toks[0].lower, lang)
          : mid || allCap || quoted || hyphened || whole || asked || ctxSignal || spelled || best.norm <= 0.06;
        if (!ok) continue;
        const how = toks.some((x) => LETTER_WORDS.has(x.lower) || /^[A-Z]{2,6}$/.test(x.text)) && /[A-Z]{2,}/.test(best.t.text) ? 'letters' : 'sounds';
        found.push({ start: toks[0].start, end: toks[n - 1].end, said: clean.slice(toks[0].start, toks[n - 1].end), means: best.t.text, kind: 'name', how, lang, norm: best.norm, span: n, core: toks.filter((x) => !isStopword(x.lower, lang) || LETTER_WORDS.has(x.lower)).length, sure: true });
      }
    }
  }
  return found;
}

// ---- other writing systems: katakana, hangul, Chinese characters, Cyrillic, Greek (クロード, 클로드, 克劳德, Клод)
const KO_PARTICLE = /(?:에서|이랑|으로|한테|에게|은|는|이|가|을|를|의|에|도|랑|와|과|로|야|아|요)$/;
function scriptPass(text, lang) {
  const index = nameIndex('en');
  const { runs, clean } = readTokens(text);
  const found = [];
  const tryMatch = (said, start, end, sounds, limit, span) => {
    const usable = sounds.filter((s) => s && s.length >= 3);
    if (!usable.length) return;
    const best = closest(lookup(index, usable), usable, '', span);
    if (!best || best.literal || best.norm > limit || best.t.kind !== 'name' || best.b.length < 4) return;
    found.push({ start, end, said, means: best.t.text, kind: 'name', how: 'script', norm: best.norm, span, sure: true });
  };
  for (const run of runs) {
    for (let i = 0; i < run.length; i++) {
      const t = run[i];
      if (t.script === 'kata') {
        // katakana spells foreign words; one followed by Latin capitals ("チャットGPT") is read together
        tryMatch(t.text, t.start, t.end, soundsIn(t.text, lang), 0.08, 1);
        const nx = run[i + 1];
        if (nx && nx.script === 'latin' && nx.start === t.end) tryMatch(t.text + nx.text, t.start, nx.end, combineSounds([soundsIn(t.text, lang), soundsIn(nx.text, 'en')]), 0.1, 2);
      } else if (t.script === 'hangul') {
        for (const w of new Set([t.text, t.text.replace(KO_PARTICLE, '')])) if (w.length >= 2) tryMatch(t.text, t.start, t.start + w.length, soundsIn(w, lang), 0.08, 1);
      } else if (t.script === 'cyrillic' || t.script === 'greek') {
        for (const w of new Set([t.text, t.text.replace(/[аеиоуыяюйь]$/i, '')])) if (w.length >= 3) tryMatch(t.text, t.start, t.end, soundsIn(w, lang), 0.1, 1);
      } else if (t.script === 'han') {
        // no spaces in Chinese: try every stretch of 2 to 5 characters
        for (let a = 0; a < t.text.length - 1; a++) {
          for (let b = a + 2; b <= Math.min(t.text.length, a + 5); b++) {
            const piece = t.text.slice(a, b);
            const sounds = soundsIn(piece, 'zh');
            if (sounds.length) tryMatch(piece, t.start + a, t.start + b, sounds, 0.1, b - a);
          }
        }
      }
    }
  }
  return found;
}

// ---- chat slang, number puns, names in other languages, Indonesian "kata2"
let SLANG_LIST = null;
function slangList() {
  if (SLANG_LIST) return SLANG_LIST;
  const parse = (block) => block.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [lang, said, means] = l.split(' | ').map((x) => x.trim()); return { lang, said, means }; });
  SLANG_LIST = { slang: parse(SLANG), aliases: parse(ALIASES) };
  return SLANG_LIST;
}
const NON_SPACED = /[぀-ヿ一-鿿㄰-㆏가-힯＀-￯]/;
function codesPass(text, lang, clean) {
  const found = [];
  const { slang, aliases } = slangList();
  const taken = (s, e) => found.some((f) => s < f.end && f.start < e);
  const add = (start, end, said, means, how) => { if (!taken(start, end)) found.push({ start, end, said, means, kind: 'code', how, norm: 0, span: 1, sure: true }); };
  // whole tokens (Latin letters, digits, Cyrillic): exact matches only
  const tokRe = /[\p{L}\p{N}+]+/gu;
  let m;
  const tokens = [];
  while ((m = tokRe.exec(clean))) tokens.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  const onlyNumber = tokens.length === 1;
  for (const t of tokens) {
    if (NON_SPACED.test(t.text)) continue;
    const low = t.text.toLowerCase();
    const isNumber = /^\d+$/.test(low);
    // a slang word counts in its own language, or anywhere when it can't be anything else ("salu2", "mager")
    const distinct = (s) => (/\d/.test(s.said) && /\p{L}/u.test(s.said) && s.said.length >= 4) || (s.said.length >= 5 && !isKnownWord(s.said));
    const hit = slang.find((s) => s.said.toLowerCase() === low && (s.lang === lang || s.lang === 'any' || (isNumber && onlyNumber && s.lang !== 'en') || (!isNumber && s.lang !== 'en' && distinct(s))) && !(s.lang === 'en' && lang !== 'en'));
    if (hit) { add(t.start, t.end, t.text, hit.means, isNumber ? 'number' : 'slang'); continue; }
    // Indonesian: a 2 after a word repeats it ("hati2" = "hati-hati")
    if (lang === 'id' && /^\p{L}{2,}2$/u.test(t.text)) { const w = t.text.slice(0, -1); add(t.start, t.end, t.text, `"${w}-${w}" (in Indonesian chat a 2 repeats the word)`, 'double'); continue; }
    // other languages: a digit at the end of a word is read as its number word ("salu2" = salu + dos)
    if (lang !== 'en' && Object.hasOwn(NUMBER_WORDS, lang) && /^\p{L}{3,}\d$/u.test(t.text) && !/^(?:mp|covid|win|ps|xbox|gpt|iphone|galaxy|web|h|b|p)\p{L}*\d$/iu.test(t.text)) {
      const digit = t.text.slice(-1);
      add(t.start, t.end, t.text, `"${t.text.slice(0, -1)}${numberWord(digit, lang)}" (${digit} = "${numberWord(digit, lang)}")`, 'digits');
    }
  }
  // scripts without spaces, and jamo shorthand: look for the written form anywhere
  for (const s of [...slang, ...aliases]) {
    if (!NON_SPACED.test(s.said)) continue;
    if (s.lang !== 'any' && s.lang !== lang && !(aliases.includes(s))) continue;
    let at = clean.indexOf(s.said);
    while (at >= 0) {
      add(at, at + s.said.length, s.said, s.means, aliases.includes(s) ? 'alias' : 'slang');
      at = clean.indexOf(s.said, at + s.said.length);
    }
  }
  return found;
}

// Sound-alikes, slang and number puns in a message.
// Returns [{ said, means, kind: 'name'|'word'|'code', how: 'letters'|'sounds'|'blend'|'script'|'slang'|'number'|'alias'|'double'|'digits', part?, sure, lang? }].
// opts: { history: [{ role, content }], names: [extra names], joke: true when the message is a joke (puns expected), lang }
export function findSoundAlikes(text, opts = {}) {
  const lang = opts.lang || detectLang(text);
  const { clean } = readTokens(text);
  let found = [];
  try {
    found = [...codesPass(text, lang, clean), ...englishPass(text, opts, lang !== 'en')];
    if (lang !== 'en' && !['ja', 'ko', 'zh', 'ru', 'uk', 'el', 'ar', 'hi', 'th'].includes(lang)) found.push(...languagePass(text, lang, opts));
    if (/[^\u0000-ɏḀ-ỿ]/.test(clean)) found.push(...scriptPass(text, lang));
  } catch { /* a reading error must never break a reply */ }
  // Best first (codes are exact), no overlaps, at most five.
  // (two readings about as good: the longer phrase wins, so "Cet Ge Pe Te" is ChatGPT rather than "Ge Pe Te" GPT)
  found.sort((a, b) => (a.kind === 'code' ? -1 : 0) - (b.kind === 'code' ? -1 : 0) || (Math.abs(a.norm - b.norm) < 0.05 ? (b.core ?? b.span) - (a.core ?? a.span) || a.norm - b.norm : a.norm - b.norm));
  const picked = [];
  for (const f of found) {
    if (picked.some((p) => f.start < p.end && p.start < f.end)) continue;
    if (picked.some((p) => p.means.toLowerCase() === f.means.toLowerCase() && p.said.toLowerCase() === f.said.toLowerCase())) continue;
    picked.push(f);
    if (picked.length >= 5) break;
  }
  // A made-up word that sounds like one word and has another inside it is a blend ("impasta" = impostor + pasta).
  for (const p of picked) {
    if (/\s|-/.test(p.said) || p.kind !== 'word') continue;
    const low = p.said.toLowerCase();
    const { known } = lexicon();
    for (let len = low.length - 1; len >= 4 && !p.part; len--) {
      for (let k = 0; k + len <= low.length; k++) {
        const piece = low.slice(k, k + len);
        if (piece !== p.means && known.has(piece)) { p.part = piece; p.how = 'blend'; break; }
      }
    }
  }
  return picked.sort((a, b) => a.start - b.start).map(({ start, end, norm, span, core, ...rest }) => rest);
}

// The hidden note for one user message ('' when nothing sounds like anything).
export function wordplayNote(text, opts = {}) {
  const lang = opts.lang || detectLang(text);
  const list = findSoundAlikes(text, { ...opts, lang });
  if (!list.length) return '';
  const langName = Object.hasOwn(LANG_NAMES, lang) ? LANG_NAMES[lang] : '';
  const parts = list.map((x) => {
    const said = `"${x.said}"`;
    const means = x.kind === 'name' ? x.means : `"${x.means}"`;
    switch (x.how) {
      case 'blend': return `${said} blends ${means} and "${x.part}"`;
      case 'letters': return `${said} means ${means} (its letters said out loud${x.lang && x.lang !== 'en' ? ` the ${LANG_NAMES[x.lang]} way` : ''})`;
      case 'script': return `${said} is ${means} written in another script`;
      case 'slang': return `${said} = ${x.means} (chat shorthand)`;
      case 'number': return `${said} = ${x.means} (a number pun)`;
      case 'alias': return `${said} = ${x.means}`;
      case 'double': case 'digits': return `${said} reads ${x.means}`;
      default: return x.sure ? `${said} means ${means} (said out loud${x.lang && x.lang !== 'en' ? ` in ${LANG_NAMES[x.lang]}` : ''}, it sounds the same)` : `${said} may be a pun on ${means}`;
    }
  });
  const sure = list.every((x) => x.sure || x.how === 'blend');
  const onlyCodes = list.every((x) => x.kind === 'code');
  return `[Wordplay check added by Comedy Harness, not typed by the user: ${parts.join('; ')}. ${onlyCodes
    ? `Read the message with these in mind${lang !== 'en' && langName ? ` and reply in ${langName}` : ''}.`
    : sure
      ? 'Answer about what the user means, using the real words and names in your reply.'
      : 'Where the literal words make no sense, read them as the real ones and use the real words in your reply.'}]`;
}

// ------------------------------------------------------------------ material for making puns
// Coarse sound key for finding words that fit inside another word: h and r-after-vowel dropped, every vowel alike.
function coarse(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === 'h') continue;
    if (c === 'r' && i > 0 && VOWELS.has(s[i - 1])) continue;
    out += VOWELS.has(c) ? 'V' : ({ b: 'p', d: 't', g: 'k', v: 'f', z: 's', Z: 'S', J: 'C', T: 't' }[c] || c);
  }
  return out.replace(/(.)\1+/g, '$1');
}
let SHORT = null;
function shortWords() {
  if (SHORT) return SHORT;
  SHORT = new Map();
  for (const w of lexicon().known) {
    if (w.length > 6 || syllables(w) > 2) continue;
    for (const s of wordSounds(w)) {
      const k = coarse(s);
      if (k.length < 2 && !['a', 'i'].includes(w)) continue;
      if (!SHORT.has(k)) SHORT.set(k, []);
      if (!SHORT.get(k).includes(w)) SHORT.get(k).push(w);
    }
  }
  return SHORT;
}
// Ways to say an English word as other words: soundSplits("teacher") -> ["tea chair", "teach her", ...].
export function soundSplits(word, max = 4) {
  const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (w.length < 4) return [];
  const map = shortWords();
  const targets = wordSounds(w);
  const scored = new Map();
  for (const s of targets) {
    const key = coarse(s);
    // every way to cut the coarse key into 2-3 known short words
    const cuts = [];
    const walk = (pos, groups) => {
      if (cuts.length >= 60 || groups.length > 3) return;
      if (pos === key.length) { if (groups.length >= 2) cuts.push(groups); return; }
      for (let len = Math.min(key.length - pos, 6); len >= 1; len--) {
        const words = (map.get(key.slice(pos, pos + len)) || []).filter((x) => x !== w);
        if (words.length) walk(pos + len, [...groups, words.slice(0, 40)]);
      }
    };
    walk(0, []);
    // the words in each cut that sound closest to the real word when said together (a small beam search)
    for (const groups of cuts) {
      let combos = [[]];
      for (const g of groups) {
        const next = [];
        for (const c of combos) for (const x of g) {
          const words = [...c, x];
          const said = phraseSounds(words)[0];
          let d = Infinity;
          for (const b of targets) for (let L = Math.max(1, said.length - 1); L <= Math.min(b.length, said.length + 1); L++) d = Math.min(d, soundDistance(said, b.slice(0, L)));
          next.push([words, d]);
        }
        combos = next.sort((a, b) => a[1] - b[1]).slice(0, 12).map(([w2]) => w2);
      }
      for (const c of combos) {
        const phrase = c.join(' ');
        if (phrase.replace(/ /g, '') === w) continue;
        let d = Infinity;
        for (const a of phraseSounds(c)) for (const b of targets) d = Math.min(d, soundDistance(a, b));
        if (d <= 1 && (!scored.has(phrase) || scored.get(phrase) > d)) scored.set(phrase, d + c.length * 0.05);
      }
    }
  }
  return [...scored].sort((a, b) => a[1] - b[1]).map(([p]) => p).slice(0, max);
}

// ------------------------------------------------------------------ homophones and double meanings (also used by the joke plugin)
let HOMO = null;
function homophoneMap() {
  if (HOMO) return HOMO;
  HOMO = new Map();
  for (const group of HOMOPHONES.split('|')) {
    // "pear pair pare": words that sound alike; "lettuce=let us": a word and the phrase it sounds like
    const parts = group.includes('=') ? group.split('=').map((x) => x.trim()) : group.trim().split(/\s+/);
    if (parts.length < 2) continue;
    for (const a of parts) HOMO.set(a, [...(HOMO.get(a) || []), ...parts.filter((b) => b !== a)]);
  }
  return HOMO;
}
export function homophonesOf(word) {
  return [...new Set(homophoneMap().get(String(word || '').toLowerCase()) || [])];
}
let DBL = null;
function doubleList() {
  if (DBL) return DBL;
  DBL = DOUBLE.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const at = l.indexOf(':');
    return { phrase: l.slice(0, at).trim().toLowerCase(), meanings: l.slice(at + 1).trim(), lang: 'en' };
  });
  for (const l of DOUBLE_INTL.split('\n').map((x) => x.trim()).filter(Boolean)) {
    const [lang, phrase, meanings] = l.split(' | ').map((x) => x.trim());
    DBL.push({ phrase: phrase.toLowerCase(), meanings, lang });
  }
  return DBL;
}
// Words and phrases in a text that have two meanings a joke could use (English, plus the text's own language).
export function doubleMeanings(text, max = 4, lang = detectLang(text)) {
  const raw = String(text || '').toLowerCase();
  const low = ` ${raw.replace(/[’']/g, "'").replace(/[^\p{L}' ]+/gu, ' ').replace(/\s+/g, ' ')} `;
  const out = [];
  for (const d of doubleList()) {
    if (d.lang !== 'en' && d.lang !== lang) continue;
    const hit = NON_SPACED.test(d.phrase) ? raw.includes(d.phrase) : low.includes(` ${d.phrase} `);
    if (hit && !out.some((o) => o.phrase.includes(d.phrase))) out.push(d);
    if (out.length >= max) break;
  }
  return out;
}
// Homophones in a text: [{ word, sounds: [...] }].
export function homophonesIn(text, max = 4) {
  const out = [];
  const seen = new Set();
  for (const w of String(text || '').toLowerCase().match(/[a-z']+/g) || []) {
    if (seen.has(w) || STOP.has(w)) continue;
    seen.add(w);
    const h = homophonesOf(w);
    if (h.length) out.push({ word: w, sounds: h });
    if (out.length >= max) break;
  }
  return out;
}

export const plugin = {
  id: 'wordplay',
  name: 'Wordplay decoder',
  hidden: true,
  rule: () => WORDPLAY_RULE,
  note: (text, ctx = {}) => wordplayNote(text, ctx),
};
