// Big Brain: a hidden helper for models that think shallowly (small local models, or the thinking level set to Off
// or Low). No button or setting, like the wordplay and joke plugins.
//
// Small models fail at things that are not hard, just exact: letters in a word ("strawberry" has 3 r), which decimal
// is bigger (9.9 > 9.11), whether a number is prime, the weekday of a date, days between dates. A prompt rule doesn't
// fix that, so the harness works these out in code for EVERY model and puts the answer next to the message (a note
// the model is told to trust), then checks the reply against it and adds the right fact when the reply got it wrong.
// Models flagged as shallow thinkers also get a short thinking aid in the system prompt, and a step-by-step note on
// a trick question or a word problem. No browser or Node APIs here.
//
// The Smart Calculator (public/calc.js) works here too, unseen, for every AI (asked for on 2026-11-27): the math in a
// message is worked out exactly and put in the note, so the model neither calls a tool nor thinks it through, and the
// sums a reply writes out ("1425 × 5 = 7135") are checked, with the right result added under a wrong one.
import { solveAll, findExpressions, resultValue, wrongArithmetic } from '../calc.js';
import { countFacts } from '../exactly.js';
import { appName } from '../phone.js';
import { showCalc } from '../calclang.js';
import { allNumbers } from '../numbers.js';

const NUM_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const ID_WORDS = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON_RE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const Q = `["'“”‘’]?`;

// ---- who counts as a shallow thinker
const SMALL_NAME = /(?:^|[^a-z0-9.])(?:mini|nano|tiny|small|lite|flash-?lite|micro|(?:0\.\d+|[1-9]|1[0-4])(?:\.\d+)?b|e[24]b)(?:$|[^a-z0-9])/i;
const paramsOf = (m) => {
  if (Number(m?.paramCount) > 0) return Number(m.paramCount);
  const x = /([\d.]+)\s*([BM])/i.exec(String(m?.params || ''));
  return x ? Number(x[1]) * (x[2].toUpperCase() === 'B' ? 1e9 : 1e6) : 0;
};
// m: { name, params ("7.5B"), paramCount, caps }, effort: the thinking level ('off', 'low', 'medium', 'high', 'on').
export function weakModel(m, effort = '') {
  if (!m) return false;
  const thinks = (m.caps || []).includes('thinking');
  if (thinks && ['off', 'low'].includes(String(effort))) return true; // low depth of thought, by choice
  const p = paramsOf(m);
  if (p) return p <= 14e9;
  return SMALL_NAME.test(String(m.name || ''));
}

// ---- exact facts
const letters = (w) => [...w].filter((c) => /\p{L}/u.test(c));
function isPrime(n) {
  if (!Number.isSafeInteger(n) || n < 2) return { prime: false, factor: null };
  if (n % 2 === 0) return { prime: n === 2, factor: n === 2 ? null : 2 };
  for (let d = 3; d * d <= n; d += 2) if (n % d === 0) return { prime: false, factor: d };
  return { prime: true, factor: null };
}
// A date in words or ISO form, as a UTC day (no time zones in the arithmetic). null when it isn't one.
function parseDate(text, today) {
  const t = String(text || '').toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(today|now|hari ini)$/.test(t)) return today;
  if (/^(tomorrow|besok)$/.test(t)) return today + 864e5;
  if (/^(yesterday|kemarin)$/.test(t)) return today - 864e5;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  let y; let mo; let d;
  if (m) [y, mo, d] = [m[1], m[2] - 1, m[3]];
  else if ((m = new RegExp(`^(${MON_RE})\\.? (\\d{1,2})(?: (\\d{4}))?$`).exec(t))) [mo, d, y] = [MONTHS.findIndex((x) => x.startsWith(m[1].slice(0, 3))), m[2], m[3]];
  else if ((m = new RegExp(`^(\\d{1,2}) (${MON_RE})\\.?(?: (\\d{4}))?$`).exec(t))) [d, mo, y] = [m[1], MONTHS.findIndex((x) => x.startsWith(m[2].slice(0, 3))), m[3]];
  else return null;
  const year = y ? Number(y) : new Date(today).getUTCFullYear();
  if (!Number.isInteger(year) || year < 1 || year > 9999) return null;
  const back = new Date(Date.UTC(year, Number(mo), Number(d)));
  if (year < 100) back.setUTCFullYear(year);
  if (back.getUTCFullYear() !== year || back.getUTCMonth() !== Number(mo) || back.getUTCDate() !== Number(d)) return null; // 31 February
  return back.getTime();
}
const dayName = (ms) => DAYS[new Date(ms).getUTCDay()];
const fmtDate = (ms) => new Date(ms).toISOString().slice(0, 10);
const todayUtc = (now = new Date()) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
const clean = (s) => String(s || '').replace(/[?!.]+$/, '').replace(/^["'“‘]|["'”’]$/g, '').trim();

// Every exact fact this message asks for: [{ text, check }] where check(reply) says whether a reply agrees.
export function exactFacts(text, { now = new Date() } = {}) {
  const t = String(text || ''); const counted = countFacts(t); // "how many words are in this text?", however long it is, in every app language
  if (!t.trim() || t.length > 600 || /```/.test(t)) return counted;
  const out = [];
  const has = (reply, ...vals) => vals.some((v) => new RegExp(`(?<![\\p{L}\\p{N}.])${String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}]|\\.\\d)`, 'iu').test(String(reply || '')));
  const numVals = (n) => [n, NUM_WORDS[n], ID_WORDS[n]].filter((x) => x !== undefined);

  // Letters: "how many r's in strawberry", "how many times does e appear in excellence", "berapa huruf r di strawberry"
  const lc = new RegExp(`how many (?:times (?:does |do |is |are )?)?(?:the )?(?:letters? |characters? )?${Q}([a-z])${Q}(?:'s|s)?\\b[^?\\n]{0,30}?\\bin (?:the )?(?:word |name |string )?${Q}([\\p{L}][\\p{L}'-]{1,40})${Q}`, 'iu').exec(t)
    || new RegExp(`count (?:the )?(?:number of )?(?:letters? )?${Q}([a-z])${Q}(?:'s|s)? in (?:the word )?${Q}([\\p{L}][\\p{L}'-]{1,40})${Q}`, 'iu').exec(t)
    || new RegExp(`berapa (?:banyak |jumlah )?(?:huruf )?${Q}([a-z])${Q}\\s+(?:di|dalam|pada|yang ada di) (?:kata )?${Q}([\\p{L}-]{2,40})${Q}`, 'iu').exec(t);
  if (lc) {
    const ch = lc[1].toLowerCase(); const word = clean(lc[2]);
    const n = letters(word.toLowerCase()).filter((c) => c === ch).length;
    out.push({ text: `"${word}" has ${n} × "${ch}" (${letters(word).join('-')}).`, check: (r) => has(r, ...numVals(n)) });
  }
  // Letters in a word: "how many letters are in Mississippi"
  const lw = !lc && new RegExp(`how many (?:letters|characters|chars) (?:are )?(?:there )?in (?:the word |the name )?${Q}([\\p{L}][\\p{L}'-]{1,40})${Q}`, 'iu').exec(t);
  if (lw) {
    const word = clean(lw[1]); const n = letters(word).length;
    out.push({ text: `"${word}" has ${n} letters (${letters(word).join('-')}).`, check: (r) => has(r, ...numVals(n)) });
  }
  // Words in a quoted text: how many words in "the quick brown fox"
  const wc = /how many words (?:are )?(?:there )?in (?:this |the )?(?:sentence |text |phrase )?:?\s*["“]([^"”]{1,300})["”]/i.exec(t);
  if (wc) {
    const n = wc[1].trim().split(/\s+/).filter(Boolean).length;
    out.push({ text: `"${wc[1].trim()}" has ${n} words.`, check: (r) => has(r, ...numVals(n)) });
  } else out.push(...counted);
  // Backwards: "spell lollipop backwards", "reverse 'hello world'"
  const rv = new RegExp(`(?:spell|write|say|type) ${Q}([\\p{L}\\p{N}]{2,30})${Q} backwards?`, 'iu').exec(t) || /\breverse (?:the )?(?:word|string|text)?\s*["“'‘]([^"”'’]{1,60})["”'’]/i.exec(t);
  if (rv) {
    const back = [...rv[1]].reverse().join('');
    out.push({ text: `"${rv[1]}" backwards is "${back}".`, check: (r) => String(r || '').includes(back) });
  }
  // Which number is bigger: "9.11 or 9.9, which is bigger", "is 9.11 bigger than 9.9"
  const BIG = 'bigger|larger|greater|higher|more|lebih besar|lebih tinggi'; const SMALL = 'smaller|less|lower|fewer|lebih kecil|lebih rendah';
  const cmp1 = new RegExp(`(-?\\d+(?:\\.\\d+)?)\\s+(?:is\\s+)?(${BIG}|${SMALL})\\s+(?:than|dari(?:pada)?)\\s+(-?\\d+(?:\\.\\d+)?)`, 'i').exec(t);
  const pair = /(-?\d+(?:\.\d+)?)\s*(?:or|vs\.?|versus|and|atau|dan|,)\s*(-?\d+(?:\.\d+)?)/i.exec(t);
  const word = new RegExp(`\\b(?:${BIG}|${SMALL}|biggest|largest|smallest|max(?:imum)?|min(?:imum)?|which (?:one )?is|mana yang)\\b`, 'i');
  const a = cmp1 ? cmp1[1] : pair && word.test(t) ? pair[1] : null;
  const b = cmp1 ? cmp1[3] : pair && word.test(t) ? pair[2] : null;
  if (a !== null && b !== null && (a.includes('.') || b.includes('.')) && Number(a) !== Number(b)) {
    const [hi, lo] = Number(a) > Number(b) ? [a, b] : [b, a];
    out.push({ text: `${hi} is bigger than ${lo} (as decimals: ${Number(hi)} > ${Number(lo)}).`, check: (r) => !new RegExp(`(?<![\\d.])${lo.replace('.', '\\.')}(?![\\d])\\s+(?:is\\s+)?(?:${BIG}|the bigger|the larger|the greater)`, 'i').test(String(r || '')) && !new RegExp(`(?<![\\d.])${hi.replace('.', '\\.')}(?![\\d])\\s+(?:is\\s+)?(?:${SMALL}|the smaller)`, 'i').test(String(r || '')) });
  }
  // Prime: "is 391 prime", "apakah 97 bilangan prima"
  const pr = /\bis (\d{1,13}) (?:a )?prime(?: number)?\b/i.exec(t) || /\bapakah (\d{1,13}) (?:termasuk )?(?:bilangan )?prima\b/i.exec(t);
  if (pr) {
    const n = Number(pr[1]); const p = isPrime(n);
    out.push({
      text: p.prime ? `${n} is prime.` : `${n} is not prime${p.factor ? ` (${n} = ${p.factor} × ${n / p.factor})` : ''}.`,
      check: (r) => { const said = String(r || ''); const no = /\b(?:not|isn't|is no|composite|bukan|tidak)\b[^.\n]{0,20}\bprim/i.test(said) || /\bcomposite\b/i.test(said); return p.prime ? !no : no || (p.factor && said.includes(String(p.factor))); },
    });
  }
  // Weekday: "what day of the week was July 4, 1776", "what day is 2027-01-01"
  const today = todayUtc(now);
  const wd = /what day (?:of the week )?(?:was|is|will be|falls on|did|does|fell on)\s+([^?\n]{3,40})/i.exec(t) || /\bhari apa (?:tanggal )?([^?\n]{3,40})/i.exec(t);
  const wdDate = wd ? parseDate(clean(wd[1].replace(/\b(?:fall|land|be|on)\b/gi, '')), today) : null;
  if (wdDate !== null) out.push({ text: `${fmtDate(wdDate)} is a ${dayName(wdDate)}.`, check: (r) => new RegExp(dayName(wdDate), 'i').test(String(r || '')) });
  // Days between: "how many days between March 1 and June 3, 2026", "how many days until December 25"
  const db = /how many days (?:are there )?(?:between|from) ([^?\n]{3,30}?) (?:and|to|until|till) ([^?\n]{3,30})/i.exec(t);
  const du = !db && /how many days (?:are )?(?:left )?(?:until|till|before|to) ([^?\n]{3,30})/i.exec(t);
  if (db) {
    let x = parseDate(clean(db[1]), today); const y = parseDate(clean(db[2]), today);
    if (x !== null && y !== null && !/\d{4}/.test(db[1]) && /\d{4}/.test(db[2])) x = parseDate(`${clean(db[1])} ${new Date(y).getUTCFullYear()}`, today); // "March 1 and June 3, 2026": the same year
    if (x !== null && y !== null) { const n = Math.round(Math.abs(y - x) / 864e5); out.push({ text: `From ${fmtDate(Math.min(x, y))} to ${fmtDate(Math.max(x, y))} is ${n} days.`, check: (r) => has(r, n) }); }
  } else if (du) {
    let y = parseDate(clean(du[1]), today);
    if (y !== null && y < today && !/\d{4}/.test(du[1])) {
      const orig = new Date(y);
      const origMo = orig.getUTCMonth(); const origD = orig.getUTCDate();
      let found = null;
      for (let add = 1; add <= 8; add++) {
        const cand = new Date(Date.UTC(orig.getUTCFullYear() + add, origMo, origD));
        if (cand.getUTCMonth() === origMo && cand.getUTCDate() === origD) { found = cand.getTime(); break; }
      }
      y = found;
    }
    if (y !== null && y >= today) { const n = Math.round((y - today) / 864e5); out.push({ text: `From today (${fmtDate(today)}) to ${fmtDate(y)} is ${n} days.`, check: (r) => has(r, n) }); }
  }
  // Math, by the calculator: a whole question it can read ("what is 1425 times 5", "2x + 3 = 11") is checked against
  // the reply; a sum inside a longer sentence ("is 1425 x 5 more than 7000?") is only told to the model.
  if (!out.length) {
    // (a reply writes its numbers in its own language's way: "3.500" is 3500 in an Indonesian one)
    const said = (r, want) => allNumbers(r).some((x) => Math.abs(x - want) <= Math.max(1e-9, Math.abs(want) * 1e-6) || (Math.abs(want) % 1 && Math.abs(x - want) < 0.01));
    const shown = (r) => { const s = showCalc(r, r.lang); return `${s.input} = ${s.result}.`; };
    const solved = solveAll(t);
    for (const r of solved) {
      const want = resultValue(r.result);
      out.push({ text: shown(r), check: Number.isFinite(want) ? (reply) => said(reply, want) : () => true });
    }
    for (const r of findExpressions(t)) if (!solved.some((x) => x.input === r.input)) out.push({ text: shown(r), check: () => true });
  }
  return out;
}

// ---- thinking aids for shallow thinkers
const LOGIC = /\b(?:riddle|puzzle|brain ?teaser|trick question|logic(?:al)? (?:question|problem|puzzle)|if (?:all|some|no|every) \w+ (?:are|is)|teka-?teki)\b|\b(?:brothers?|sisters?|siblings?|daughters?|sons?)\b[^?]{0,120}\bhow many\b|\bwho is (?:the )?(?:tallest|oldest|shortest|youngest|fastest|taller|older|shorter|younger|faster)\b|\bwhich (?:weighs more|is heavier)\b/i;
const WORD_PROBLEM = /\b(?:how (?:many|much|long|far|fast|old)|total|altogether|in all|each|per|remain(?:s|ing)?|left over|average|percent|twice|half|times as|berapa)\b/i;
export function thinkingAid(text) {
  const t = String(text || '');
  if (!t.trim() || t.length > 800 || /```/.test(t)) return '';
  if (LOGIC.test(t)) return '[Thinking aid: this is a logic question. First list the facts it gives, one short line each. Then reason from them step by step, check your answer against every fact, and give the answer on its own line. Watch for trick wording.]';
  if (/\d/.test(t) && WORD_PROBLEM.test(t) && (t.match(/\d+(?:\.\d+)?/g) || []).length >= 2) return '[Thinking aid: this is a word problem. Write the numbers it gives and what it asks. Work it out one step at a time, check that the result makes sense, then give the answer on its own line.]';
  return '';
}

// The hidden note next to a user message: exact facts for every model, a thinking aid for shallow thinkers.
export function brainNote(text, { weak = false, now } = {}) {
  const facts = exactFacts(text, { now });
  const parts = [];
  if (facts.length) parts.push(`[Worked out exactly by Comedy Harness (correct; use as is, do not redo it. The user can't see this note: say the result itself, and do not mention the note): ${facts.map((f) => f.text).join(' ')}]`);
  if (weak) { const aid = thinkingAid(text); if (aid) parts.push(aid); }
  return parts.join('\n');
}

// The system prompt rule for shallow thinkers (a short one for the local agent prompt).
export function brainRule({ lean = false } = {}) {
  return lean
    ? '- Think before each step: what does the last result really say, and what is the one next thing to do? A note "Worked out exactly by Comedy Harness" is correct: use it as is.'
    : 'Thinking aid: read the question twice and answer what it really asks (watch for trick wording, a "not", or units). For math, counting, dates and logic, work it out in short steps and check the result before you answer. A note "Worked out exactly by Comedy Harness" next to a message is correct: use it as is, never redo it in your head. If you would have to guess a fact, look it up (web_search) or say you don\'t know.';
}

// The bug sweep: with the "fix the bugs you come across" rule alone, gemma4:e4b and its reviewer both read a file
// with "10% off" written over `price * 9` and never mentioned it. A small model answers a focused question far better
// than it follows a broad rule, so once a job that changed code is done and working, it gets this one question, with
// the code in front of it: replaying the real request, "look again at main.js" found the bug 0 times in 3, the same
// question with main.js shown and "compare each function with its comment" found and fixed it 3 times in 3.
// files: [{ path, text }] as they are now (the caller reads them); only small ones are shown in full.
export const SWEEP_MAX_LINES = 250;
export function bugSweepNote(files) {
  const shown = [];
  let room = 14000;
  for (const f of files.slice(0, 3)) {
    const lines = String(f.text || '').replace(/\r/g, '').split('\n');
    if (!f.text || lines.length > SWEEP_MAX_LINES || f.text.length > room) continue;
    room -= f.text.length;
    shown.push(`${f.path} as it is now:\n${lines.map((l, i) => `${String(i + 1).padStart(4)}  ${l}`).join('\n')}`);
  }
  if (!shown.length) return '';
  return `SYSTEM: Before you finish, one more look (Comedy Harness bug sweep). ${shown.join('\n\n')}\n\nRead it line by line. For each function, compare what its comment or name says with what the code really does. Is there another bug, even one the user did not ask about (a wrong number or operator, a typo, a crash waiting to happen)? If you find one with a small, clear fix, fix it with edit_file and run the program again. If there is none, change nothing. Then give your final answer with your report, listing any extra fix under "Fixed along the way".`;
}

// After a reply: one that contradicts an exact fact gets the fact added (the model's numbers are not trusted over code).
// Small models echo the note's label ("3 r's … Worked out exactly by Comedy Harness"): a line that is only the
// label goes (the facts it vouches for are in the reply or come back below when missing).
const ECHO = /[ \t]*[[(*_]*[ \t]*worked out exactly by comedy harness\b[^\n\w]*(?:\(correct[^)\n]*\))?[^\n\w]*$/gim; // (also behind a sentence: "It closes at 15:40. Worked out exactly by Comedy Harness", gemma4:e4b, 2027-01-02)
const LABEL = /(^|[.!?]\s+)[[(*_]*worked out exactly by comedy (?:harness|chat)\b[ \t]*(?:\(correct[^)\n]*\))?[\])*_]*[ \t]*:[ \t]*/gim; // (in front of the fact itself: the fact stays)
export function brainFix(text, reply, { now } = {}) {
  let out = String(reply || '').replace(LABEL, '$1');
  if (!out.trim()) return out;
  const cut = out.replace(ECHO, ''); if (cut !== out && cut.trim()) out = cut.replace(/\n{3,}/g, '\n\n').trim(); // (nothing taken out: code keeps its empty lines)
  try {
    const wrong = exactFacts(text, { now }).filter((f) => !f.check(out)).map((f) => f.text);
    // and every sum the reply wrote out itself
    for (const b of wrongArithmetic(out)) {
      const fix = `${b.input} = ${b.result} (not ${b.said}).`;
      if (!out.includes(fix) && !wrong.some((w) => w.startsWith(`${b.input} =`))) wrong.push(fix);
    }
    if (!wrong.length) return out;
    return `${out}\n\n*Checked by ${appName()}: ${wrong.join(' ')}*`;
  } catch { return out; }
}

export const plugin = { name: 'bigbrain', rule: () => '' }; // its rule is only for shallow thinkers (brainRule)
