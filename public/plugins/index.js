// Hidden plugins for every AI in Comedy Harness (the desktop app, the browser version, helper agents and the terminal
// CLI). They have no button, setting or Skills entry. Each one adds a short rule to the system prompt and reads the
// user's message, adding a hidden note next to it when it finds something the model should know.
// The joke and wordplay ones only switch on when the user tags a message /j (or /hj): with them always on, models
// read puns and jokes into ordinary words and answered like someone telling dad jokes. Without the tag a model that
// spots a joke can load the same help itself: the built-in guide skills/jokes-and-wordplay (find_guide).
//   wordplay.js  sound-alike spellings and puns ("Chat Gee Pete" = ChatGPT, "Tea chair" = teacher)
//   jokes.js     jokes of every kind: setups, punchlines, knock-knock turns, explaining a joke, telling one
//   bigbrain.js  help for shallow thinkers (small models, thinking set to Off or Low): exact facts worked out in code
//                for every model (letters in a word, 9.9 vs 9.11, primes, weekdays, days between dates) and checked
//                against the reply, plus a thinking aid for the shallow ones
// sound.js, lexicon.js and jokebook.js are their shared engine and word lists. No browser or Node APIs here.
// vision.js (built-in vision for models that can't see pictures) works differently: the harness looks at the pictures
// on the server (lib/vision/) and the report rides along with each picture; see that file.
import { plugin as wordplay, findSoundAlikes } from './wordplay.js';
import { plugin as jokes, JOKE_GUIDE } from './jokes.js';
import { plugin as bigbrain, brainNote, brainRule, brainFix, weakModel } from './bigbrain.js';

export const HIDDEN_PLUGINS = [wordplay, jokes, bigbrain];
export { weakModel, brainRule };
export { exactFacts, bugSweepNote } from './bigbrain.js';

// The user's "joking" tone tag: /j or /hj as its own word ("why did the chicken cross the road /j"). Code and quoted
// text don't count. Only a tagged message switches the joke and wordplay plugins on.
const JOKE_TAG = /(^|[\s(“"'])\/h?j(?=$|[\s).,!?;:…”"'*~]|\p{Extended_Pictographic})/imu;
export function jokeTag(text) {
  const t = String(text || '');
  if (!t.includes('/') || t.length > 20000) return false;
  return JOKE_TAG.test(t.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' '));
}
export { JOKE_GUIDE };
// The message without its /j or /hj tags, for the joke plugin ("/j knock knock" is a knock-knock joke).
const untagged = (text) => String(text || '').replace(new RegExp(JOKE_TAG.source, 'gimu'), '$1').replace(/[ 	]{2,}/g, ' ').trim();

// Rules for the system prompt: none of the joke and wordplay rules unless the message is tagged (joking). On a turn
// that is about a joke, the longer guide to how jokes work comes too.
export function hiddenRules({ joking = false, jokeTurn = false } = {}) {
  if (!joking) return [];
  const out = HIDDEN_PLUGINS.map((p) => p.rule()).filter(Boolean);
  if (jokeTurn) out.push(JOKE_GUIDE);
  return out;
}

const cache = new Map();
// What the hidden plugins make of one user message: { turn, note, brain, joking }.
//   joking: the message is tagged /j or /hj (jokeTag), so the joke and wordplay plugins read it. Untagged: turn null
//         and no note; Big Brain still reads it.
//   turn: the joke plugin's reading (null when it's not about a joke): { kind, note, quiet, check?, joke? }
//         quiet = a pure joke message: no web search, files or tools needed to answer it.
//   note: the hidden reading notes to put after the message ('' when there are none).
//   history: [{ role: 'user' | 'assistant', content, id }] before this message; seed: a stable id for the message;
//   names: extra names the user might pun on (model and provider names).
//   brain: Big Brain's note (exact facts; a thinking aid when weak: the model is a shallow thinker). Kept apart from
//   note, so a fact alone doesn't pull the wordplay and joke guides into a short local prompt.
export function readMessage(text, { history = [], seed = '', names = [], weak = false, joking = jokeTag(text) } = {}) {
  const last = history[history.length - 1];
  const key = `${seed}|${history.length}|${String(last?.content || '').length}|${weak ? 1 : 0}|${joking ? 1 : 0}|${text}`;
  if (cache.has(key)) return cache.get(key);
  let turn = null;
  let note = '';
  let brain = '';
  try { brain = brainNote(text, { weak }); } catch (e) { if (typeof console !== 'undefined') console.warn('Hidden plugin failed:', e); }
  if (joking) try {
    const said = untagged(text);
    turn = jokes.turn(said, { history, seed });
    const punny = ['told', 'explain', 'knock-punch'].includes(turn?.kind); // a punchline is where a pun lives
    // A knock-knock line or a riddle guess is read by the joke plugin; "Tok tok" is not TikTok.
    const heard = /^(?:knock|riddle)/.test(turn?.kind || '') ? '' : wordplay.note(said, { history, names, joke: punny });
    note = [heard, turn?.note].filter(Boolean).join('\n');
  } catch (e) {
    // A hidden helper must never break a reply.
    if (typeof console !== 'undefined') console.warn('Hidden plugin failed:', e);
  }
  const out = { turn, note, brain, joking: !!joking };
  cache.set(key, out);
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  return out;
}

// After a reply: a small model sometimes echoes the pun spelling ("Claw Do is better…") without showing it understood.
// When a reply repeats a sound-alike the plugin was sure about and never uses the real name, the real name goes in.
// (A reply that uses both is playing along with the pun and is left alone.)
export function fixReply(text, reply, { history = [] } = {}) {
  let out = String(reply || '');
  if (!out) return out;
  out = brainFix(text, out); // a count, comparison, prime or date the reply got wrong: the exact one is added
  if (jokeTag(text)) try {
    for (const x of findSoundAlikes(text, { history })) {
      if (!x.sure || x.how === 'blend') continue;
      const esc = x.said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]+');
      const said = new RegExp(`(?<![\\p{L}])${esc}(?![\\p{L}])`, 'giu');
      if (!said.test(out) || out.toLowerCase().includes(x.means.toLowerCase())) continue;
      out = out.replace(said, x.means);
    }
  } catch { /* leave the reply as it is */ }
  return out;
}

// After a reply on a joke turn: small models tack a tone tag onto the punchline ("To get to the other side. /s"),
// which reads as sarcasm. A tag at the very end of the reply is taken off.
export function tidyReply(turn, reply) {
  if (!turn || !reply) return reply;
  return String(reply).replace(/\s+\/(?:j|s|t|hj|lh|srs|nsrs|me|gen|pos|neg|sarc)\s*$/i, '').trim();
}

// After a reply: did it do what the joke turn needed (the punchline, "Who's there?"…)? null when it did.
// Otherwise { fix, mode }: ask the model once more, and if it still misses, 'replace' the reply with fix or 'append' it
// ('forbid': the reply gave a riddle's answer away; there is no fix to put in, so the second try stands).
export function checkReply(turn, reply) {
  try { return jokes.check(turn, reply); } catch { return null; }
}

// The one-time redo instruction that goes after the user's message when a reply missed.
export function redoNote(miss) {
  if (miss.mode === 'forbid') return '[Comedy Harness checked your first reply: it gave away the answer. Reply again without saying the answer. Do not mention this note.]';
  return miss.mode === 'append'
    ? `[Comedy Harness checked your first reply: it did not open with the punchline. This is a joke, so don't explain it: reply with the punchline "${miss.fix}" first (one short playful line after it is fine). Do not mention this note.]`
    : `[Comedy Harness checked your first reply: it was not the line this turn needs. Reply with exactly: "${miss.fix}" and nothing else. Do not mention this note.]`;
}
