// One turn of a model at the board, with a time limit: a model that goes round in circles must not hold up the game.
//   20 seconds   for its move, all tries together. Loading the model into memory is not counted: that is not thinking.
//   8 more       when they are over it is stopped and asked once more, for a move and nothing else
//   then         Comedy Harness's own small engine plays the move (marked in the list), as it does for a model that gives
//                three answers without a legal move
// Pure: the model, its loading and the clock are handed in (public/chessview.js; checks use stand-ins).
import { replay, legalMoves, toSan } from './rules.js';
import { bestMove } from './engine.js';
import { movePrompt, readAnswer, MAX_MODEL_TRIES } from './game.js';

// A model stopped in the middle: a move it had already named counts. Moves it was only thinking about don't.
const named = (text) => /MOVE\**\s*[:：]/i.test(text);

export const MOVE_MS = 20000;
export const LAST_MS = 8000;
const LOAD_MS = 180000; // a big model from a slow disk; after that it is asked all the same

// Runs one request for at most ms. A request that doesn't listen to its signal is left behind, not waited for.
// -> { text } or { late: true }; an error of its own is thrown
async function within(ms, signal, run) {
  const ac = new AbortController(); const stop = () => ac.abort(); let timer = 0;
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
  try {
    const job = Promise.resolve().then(() => run(ac.signal)).then((text) => ({ text }));
    job.catch(() => {}); // (one that fails after it was left behind)
    return await Promise.race([job, new Promise((ok) => { timer = setTimeout(() => ok({ late: true }), Math.max(0, ms)); })]);
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); ac.abort(); }
}

// ask(messages, { signal, reply }): the model's answer; what it has written so far is in reply.content.
// ready(messages, { signal }): loads the model when it isn't in memory (optional). stale(): the board went on without it.
// onPhase(until): when its time is over, for the board to show (0 while it loads).
// -> { move, say, who: 'model' | 'harness', why: '' | 'time' | 'illegal' }, or null when the board went on
export async function modelTurn(g, { ask, ready = null, stale = () => false, onPhase = () => {}, signal, langLine = '', limit = MOVE_MS, last = LAST_MS, now = Date.now } = {}) {
  const prompt = (tries = []) => movePrompt(g, { langLine, tries, seconds: Math.round(limit / 1000) });
  if (ready) { onPhase(0); await within(LOAD_MS, signal, (s) => ready(prompt(), { signal: s })); if (stale()) return null; }
  const tries = []; let say = ''; let late = false; const until = now() + limit; onPhase(until);
  const read = (text) => { const a = readAnswer(g, text); if (a.say) say = a.say; return a; };
  while (tries.length < MAX_MODEL_TRIES) {
    const reply = { content: '' }; const r = await within(until - now(), signal, (s) => ask(prompt(tries), { signal: s, reply }));
    if (stale()) return null;
    if (r.late) { late = true; const a = named(reply.content) ? read(reply.content) : {}; if (a.move) return { move: a.move, say, who: 'model', why: '' }; break; }
    const a = read(r.text); if (a.move) return { move: a.move, say, who: 'model', why: '' };
    tries.push({ text: String(r.text || '').slice(0, 1500), why: a.why });
    if (now() >= until) { late = true; break; }
  }
  const pos = replay(g.fen0, g.sans).pos;
  if (late && last > 0) {
    onPhase(now() + last); const legal = legalMoves(pos); const messages = prompt(); const reply = { content: '' };
    messages.push({ role: 'user', content: `Your ${Math.round(limit / 1000)} seconds are over. Don't think any longer: answer with one line and nothing else, MOVE: and one move from this list: ${legal.map((m) => toSan(pos, m, legal)).join(', ')}` });
    let r = { late: true }; try { r = await within(last, signal, (s) => ask(messages, { signal: s, reply })); } catch (e) { if (stale() || signal?.aborted) throw e; /* else the move below */ }
    if (stale()) return null;
    const a = !r.late ? readAnswer(g, r.text) : named(reply.content) ? readAnswer(g, reply.content) : {}; if (a.move) return { move: a.move, say: a.say || '', who: 'model', why: '' };
  }
  const move = bestMove(pos, { depth: 2, ms: 600 })?.move;
  return move ? { move, say: '', who: 'harness', why: late ? 'time' : 'illegal' } : null;
}
