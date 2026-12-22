// Questions to other programs ("python --version", "npm root -g") without holding Comedy Harness up.
//
// spawnSync waits until the other program has ended, and until then nothing else happens in this process: in the desktop
// app the window stands still too. The functions that look for programs are written that way, because many places need
// their answer at once. They ask with ask(). Where there is time to wait, `await answered(() => thatFunction())` gets
// the same answer while everything else goes on: at a question without an answer the function stops, all that was asked
// there is asked in the background at the same time, and then the function runs again, with the answers.
//
// So a function used with answered() only looks (running it twice changes nothing), is not async, and remembers an answer
// only once ask() has given it: ask() itself never fails, it only stops the function there while answered() runs it.
import { spawn, spawnSync } from 'node:child_process';

const NOTHING = { status: null, stdout: '', stderr: '' };
const optsOf = ({ file, args, ...opts }) => ({ windowsHide: true, timeout: 5000, ...opts });
const keyOf = (q) => JSON.stringify([q.file, q.args || [], !!q.shell]);
let known = null; // while answered() runs a function: { answers (question -> answer), missing (questions without one) }

// { file, args, timeout, env, shell, … } -> { status, stdout, stderr }, as spawnSync gives them. status null: it isn't
// there, or it didn't end in time.
export const ask = (question) => askAll([question])[0];
// Several that don't depend on each other: in the background they are asked at the same time.
export function askAll(questions) {
  if (!known) return questions.map(now);
  const missing = questions.filter((q) => !known.answers.has(keyOf(q)));
  if (missing.length) { known.missing.push(...missing); throw new Error('Asked in the background (lib/ask.js)'); }
  return questions.map((q) => known.answers.get(keyOf(q)));
}

export async function answered(fn) {
  const answers = new Map();
  for (let round = 0; round < 60; round++) {
    const before = known; const missing = []; let result; let failed = null; known = { answers, missing };
    try { result = fn(); } catch (e) { failed = { e }; } finally { known = before; }
    if (!missing.length) { if (failed) throw failed.e; return result; }
    await Promise.all(missing.map(async (q) => { answers.set(keyOf(q), await soon(q)); })); // (also when a catch on the way kept the stop to itself)
  }
  return fn(); // (it never stops asking something new: then the way that waits)
}

function now(q) {
  try {
    const r = spawnSync(q.file, q.args || [], { encoding: 'utf8', ...optsOf(q) });
    return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
  } catch { return NOTHING; }
}

const asking = new Map(); // the same question twice at the same time is asked once
function soon(q) {
  const key = keyOf(q);
  if (!asking.has(key)) asking.set(key, start(q).finally(() => asking.delete(key)));
  return asking.get(key);
}
const start = (q) => new Promise((resolve) => {
  const { timeout, ...opts } = optsOf(q); let stdout = ''; let stderr = ''; let child; let late;
  const end = (answer) => { clearTimeout(late); resolve(answer); };
  try { child = spawn(q.file, q.args || [], { stdio: ['ignore', 'pipe', 'pipe'], ...opts }); } catch { end(NOTHING); return; }
  late = setTimeout(() => { try { child.kill(); } catch { /* gone */ } end(NOTHING); }, timeout);
  child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  child.on('error', () => end(NOTHING));
  child.on('close', (status) => end({ status, stdout, stderr }));
});
