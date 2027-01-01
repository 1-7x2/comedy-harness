// Extra Response Mode (Personalization → Extra Response Mode): every question gets its answer from a real model.
//
// Comedy Harness answers some messages by itself: dice, coins, sums, the colors and the text of a picture, a note it saved,
// "what was my last chat about", and what it has to ask back ("Which die?"). That is exact and there at once, but it is
// always the same few words, and nobody is behind them. With the mode on it still does the work (a model can't roll a die,
// and gets sums wrong), and hands what it found to the model, which writes the reply (extraNote).
//
// Small models misread what they are handed ("Heads" under a card that shows Tails). So what is exact is looked for in the
// reply (missingExact): not there, the model writes it once more (extraRedoNote), and after that Comedy Harness adds its own
// line below (public/turnloop.js). Shared by the app, the terminal and the IDE sessions; no DOM, no Node APIs.
import { normalizePersonalization } from './personalization.js';

export const extraOn = (settings) => { const p = normalizePersonalization(settings?.personalization); return p.on && p.extra; };

// What the model gets beside the message. said: what Comedy Harness would have answered; ask: it is a question back.
// Tried with small models: given a finished sentence they repeat it, and told to answer "what else is in the message" they say
// that there is nothing. So: the plain fact, and what to write.
const plain = (said) => String(said).replace(/\*\*/g, '');
export const extraNote = (said, { ask = false } = {}) => (ask
  ? `[From Comedy Harness, not from the user. Something is missing before this can be done. Write one short, friendly question of your own that asks for it, in the language of the message, and nothing else. This is what to ask:\n${plain(said)}]`
  : `[From Comedy Harness, not from the user. It has done this for the message above, and the result is exact and final:\n${plain(said)}\nWrite the reply to that message: your own sentence with this exact result in it, then one short, friendly remark that fits. Same language as the message.]`);
export const extraRedoNote = (missing) => `[Comedy Harness checked your first draft: the exact result was missing or wrong in it. Write the answer again with this in it, in digits and exactly like this: ${missing.join(', ')}]`;

// What of a finished result (st: public/studio.js studioReply) has to be in the reply, each as the ways it may be written.
// say: the same reply in the chat's language ("**Kopf.**").
export function exactOf(st, say = '') {
  if (st?.kind === 'dice') return [[String(st.total)]];
  if (st?.kind === 'coin') return Array.isArray(st.flips) && st.flips.length === 1 ? [[...new Set([st.outcome, say.replace(/[*.。]/g, '').trim()])].filter(Boolean)] : [[String(st.heads ?? 0)], [String(st.tails ?? 0)]];
  if (st?.kind === 'calc') return [st, ...(st.more || [])].filter((x) => !x.error).map((x) => (x.check ? (x.check.yes ? '' : x.check.left) : x.result)).filter((x) => NUMBERS.test(String(x))).map((x) => [String(x)]);
  return [];
}

const NUMBERS = /\d(?:[\d.,'’\u00a0\u202f]*\d)?/; const digits = (t) => t.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
// The numbers of a text as digits alone, so "3.500", "3,500" and "3 500" are the same one.
const numbersOf = (text) => [NUMBERS, /\d{1,3}(?: \d{3})+/].flatMap((re) => String(text).match(new RegExp(re.source, 'g')) || []).map(digits);
function says(reply, want) {
  const n = String(want).match(NUMBERS)?.[0];
  if (!n) return reply.toLowerCase().includes(String(want).toLowerCase());
  const text = reply.replace(/\b\d*d\d+/gi, ' '); // (the numbers of “2d6” say which dice)
  const exact = digits(n); const long = (/[.,](\d+)$/.exec(n)?.[1] || '').length > 3; // (many places after the point: a rounded one is right too)
  return numbersOf(text).some((x) => x === exact || (long && x.length > 1 && Math.abs(Number(exact.slice(0, x.length)) - Number(x)) <= 1));
}
export const missingExact = (exact, reply) => (exact || []).filter((ways) => !ways.some((w) => says(String(reply || ''), w))).map((ways) => ways[ways.length - 1]);
