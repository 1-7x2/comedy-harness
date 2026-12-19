// The end of a turn and what goes with it (2026-12-09, roadmap Rounds A to C). Shared by the page (public/app.js) and
// the terminal CLI (cli.js); no browser or Node APIs here.
//
// - wrap_up: the "next step" box under the last answer of a job: a recap of what is now true and what is not done or
//   not checked, and, when the user has a decision to make, one question with one or two answers to click. A model
//   that gives none (small local models) gets a recap the harness writes from the turn's tool log (harnessRecap).
// - The heartbeat: after about two minutes or 15 tool calls without a word to the user, the model is asked for one
//   short status line.
// - ask_user with details: up to four options, each with what it means and an optional preview (a code snippet or a
//   text mock-up), one marked as recommended, several picks allowed.
// - mark_chapter: a divider in the chat and a row in the prompt rail when the work moves to a new phase.
// - hand_off_task: the job in progress moves to its own chat (a fork with the remaining plan and open tasks) so the
//   user's new, unrelated question can be answered here.
// - File references: "src/app.js:42" in an answer opens that file at that line.

import { isOpen } from './tasklist.js';

const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const fill = (s, args) => String(s).replace(/\{(\d+)(?::t)?\}/g, (m, i) => (args[+i] ?? m));

// ------------------------------------------------------------------ wrap_up: the next-step box
export const WRAP_UP_DESCRIPTION = 'Fill the "next step" box Comedy Harness draws under your final answer. Call it once the job is done, before your closing message. recap: two or three short sentences (about 40 words) of what is now true or changed and where it stands, including what is not done or not checked. ask: only when the user has a decision to make or a step to take, one short question (the decision alone, no options listed in it), with actions: one or two short answers (1 to 4 words each) the user can click, your recommendation first. Leave ask and actions out when nothing waits on the user. Then write your closing message as usual: the box never replaces it.';
export const WRAP_UP_PARAMS = {
  type: 'object',
  properties: {
    recap: { type: 'string', description: 'Two or three short sentences: what is now true, and what is not done or not checked' },
    ask: { type: 'string', description: 'Optional: one question for a decision only the user can make (at most 100 characters)' },
    actions: { type: 'array', items: { type: 'string' }, description: 'Optional: one or two answers to the question, 1 to 4 words each, your recommendation first' },
  },
  required: ['recap'],
};
export const WRAP_UP_DONE = 'Shown under your final answer. Now write your closing message: your answer to the user in full (the box does not replace it).';
export const WRAP_RULE = '- When a job in which you used tools is done, call wrap_up: a short recap, and a question with one or two answers only when the user has a decision to make. Then write your closing message.';
// The model's box, cleaned: { recap, ask, actions } or null when there is nothing to show.
export function normalizeWrapUp(a = {}) {
  const recap = clean(a.recap, 600);
  const ask = clean(a.ask, 160);
  const actions = (Array.isArray(a.actions) ? a.actions : typeof a.actions === 'string' ? a.actions.split(/\s*[|,;]\s*/) : [])
    .map((x) => clean(typeof x === 'object' && x ? x.label : x, 40)).filter(Boolean);
  const uniq = [...new Set(actions)].slice(0, 2);
  if (!recap && !ask) return null;
  return { by: 'model', recap, ask, actions: ask ? uniq : [] }; // (a question with no answers to click is answered by typing)
}
const base = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop();
const names = (list, n = 4) => { const b = [...new Set(list.map(base).filter(Boolean))]; return b.length > n ? `${b.slice(0, n).join(', ')} +${b.length - n}` : b.join(', '); };
// The box the harness writes from the turn's report facts (public/report.js reportFacts) when the model gave none:
// what changed, what ran and how it went, and what was not checked. null when the turn did nothing to report.
export function harnessRecap(f) {
  if (!f) return null;
  const changed = [...(f.changed?.keys?.() || [])];
  const added = [...(f.added?.keys?.() || [])];
  const removed = [...(f.removed || [])];
  const ran = (f.ran || []).filter((r) => !r.bg);
  if (!changed.length && !added.length && !removed.length && !ran.length) return null;
  const failedCmds = ran.filter((r) => !r.ok).map((r) => r.command);
  const tests = ran.map((r) => r.checks).filter(Boolean).at(-1) || null;
  const wrote = changed.length || added.length || removed.length;
  return {
    by: 'harness',
    changed: names(changed), added: names(added), removed: names(removed),
    ran: ran.length, failed: failedCmds.slice(-3).map((c) => clean(c, 60)).join(', '),
    tests: tests ? { passed: tests.passed, failed: tests.failed, pending: tests.pending } : null,
    unchecked: !!wrote && !ran.length && !(f.checked || []).length,
  };
}
// The harness recap's sentences. tr(text, ...args): the page's T(), or plain English for the CLI.
export function recapSentences(r, tr = (s, ...a) => fill(s, a)) {
  if (!r || r.by !== 'harness') return [];
  const out = [];
  if (r.changed) out.push(tr('Changed: {0}.', r.changed));
  if (r.added) out.push(tr('Added: {0}.', r.added));
  if (r.removed) out.push(tr('Deleted: {0}.', r.removed));
  if (r.tests) out.push(tr('Tests: {0} passing, {1} failing, {2} pending.', r.tests.passed, r.tests.failed, r.tests.pending));
  else if (r.ran) out.push(r.failed ? tr('Commands run: {0}. Failed: {1}.', r.ran, r.failed) : tr('Commands run: {0}, all worked.', r.ran));
  if (r.unchecked) out.push(tr('Not checked: nothing was run after the last change.'));
  return out;
}

// ------------------------------------------------------------------ the heartbeat
export const HEARTBEAT_MS = 120000;
export const HEARTBEAT_CALLS = 15;
export const HEARTBEAT_NOTE = '[Comedy Harness, not typed by the user: the user has not heard from you in a while. In your next reply, first say in one short sentence what you are doing now, then go on with the task with your tool calls in that same reply.]';
export const HEARTBEAT_ONWARD = 'SYSTEM: The user saw your status line. Go on with the task now.';
// hb: { since (when the user last saw words from the model), calls (tool calls since then), at (when it was last asked) }
export const newHeartbeat = (now = Date.now()) => ({ since: now, calls: 0, at: 0 });
export function heartbeatDue(hb, now = Date.now()) {
  if (!hb) return false;
  const quietFor = now - Math.max(hb.since, hb.at || 0);
  const calls = hb.calls;
  return quietFor >= HEARTBEAT_MS || calls >= HEARTBEAT_CALLS;
}
// After each reply: words reset the count, a reply of only tool calls adds them.
export function heartbeatAfter(hb, { text = '', calls = 0 } = {}, now = Date.now()) {
  if (!hb) return;
  if (String(text || '').trim()) { hb.since = now; hb.calls = 0; } else hb.calls += calls;
}
export function heartbeatAsked(hb, now = Date.now()) { if (hb) { hb.at = now; hb.calls = 0; hb.since = now; } }
// Time asleep in sleep_timer is waiting, not silence: the heartbeat's clock moves past it, so a long sleep does not
// trigger the "say what you are doing" nudge.
export function heartbeatSlept(hb, ms, now = Date.now()) {
  if (!hb || !(ms > 0)) return;
  hb.since = Math.min(now, (hb.since || now) + ms);
  if (hb.at) hb.at = Math.min(now, hb.at + ms);
}

// ------------------------------------------------------------------ ask_user with details
export const ASK_USER_DESCRIPTION = 'Ask the user a question when you truly need their decision (never for something you can find out yourself). options: short answers to pick from. For a real choice between approaches (up to 4 options), add descriptions (what each one means or does, in the same order) and, when it helps to compare, previews (a short code snippet or a plain-text mock-up of each, same order). recommended: the option you recommend. multi_select: true when several options can be picked together. The user can always type an answer of their own. Several related decisions at once (2 to 4): put them in questions instead, each with its own header (a 1-2 word label), question and options; the user answers them in one card.';
// Flat lists of strings rather than a list of objects: every provider and every small model fills those. Only the
// optional questions list holds objects (one per question, the same fields), for models that ask several at once.
const ASK_ONE = {
  question: { type: 'string', description: 'The question, complete on its own' },
  options: { type: 'array', items: { type: 'string' }, description: 'Short answers to pick from (1 to 5 words each)' },
  descriptions: { type: 'array', items: { type: 'string' }, description: 'Optional: one line per option, same order: what it means or what happens' },
  previews: { type: 'array', items: { type: 'string' }, description: 'Optional: per option, same order: a short code snippet or text mock-up shown beside it' },
  recommended: { type: 'string', description: 'Optional: the option you recommend' },
  multi_select: { type: 'boolean', description: 'Optional: true when several options can be picked together' },
};
export const ASK_USER_PARAMS = {
  type: 'object',
  properties: {
    ...ASK_ONE,
    questions: { type: 'array', description: 'Optional, instead of question: 2 to 4 related questions answered together in one card', items: { type: 'object', properties: { header: { type: 'string', description: 'A 1-2 word label for the question (shown as its tab)' }, ...ASK_ONE }, required: ['question'] } },
  },
};
export const MAX_ASK_QUESTIONS = 4;
// The question as the card and the CLI show it: { question, options: [{ label, description, preview, recommended }],
// multi, rich }. Plain options keep working (up to 6); options with details are kept to 4. Options sent as objects
// ({ label, description, preview }, the way some models write them) are read too.
export function askSpec(a = {}) {
  const raw = Array.isArray(a.options) ? a.options : typeof a.options === 'string' ? a.options.split(/\s*[|;]\s*/) : [];
  const descs = Array.isArray(a.descriptions) ? a.descriptions : [];
  const pics = Array.isArray(a.previews) ? a.previews : [];
  const text = (v, n) => String(v ?? '').replace(/\r\n/g, '\n').slice(0, n).replace(/\s+$/, '');
  let options = raw.map((o, i) => (o && typeof o === 'object'
    ? { label: clean(o.label ?? o.title ?? o.name ?? o.value, 80), description: clean(o.description ?? o.detail ?? descs[i], 300), preview: text(o.preview ?? pics[i], 2000) }
    : { label: clean(o, 80), description: clean(descs[i], 300), preview: text(pics[i], 2000) })).filter((o) => o.label);
  const seen = new Set(); options = options.filter((o) => (seen.has(o.label.toLowerCase()) ? false : seen.add(o.label.toLowerCase())));
  const rich = options.some((o) => o.description || o.preview) || !!a.multi_select;
  options = options.slice(0, rich ? 4 : 6);
  let rec = a.recommended;
  if (typeof rec === 'number' || /^\d+$/.test(String(rec ?? ''))) rec = options[Number(rec) - 1]?.label;
  const recKey = clean(rec, 80).toLowerCase();
  for (const o of options) {
    // "(Recommended)" written into a label is a recommendation too.
    const m = /\s*\((?:recommended|rekomendasi|empfohlen|recomendad[oa]|recommandée?)\)\s*$/i.exec(o.label);
    if (m) { o.label = o.label.slice(0, m.index).trim(); o.recommended = true; }
    if (recKey && o.label.toLowerCase() === recKey) o.recommended = true;
  }
  return { question: clean(a.question, 600), options, multi: !!a.multi_select && options.length > 1, rich };
}
// What the model reads back: the picked labels (in the order shown) and anything the user typed.
export function askAnswerText(spec, picks = [], typed = '') {
  const labels = (spec?.options || []).map((o) => o.label).filter((l) => picks.includes(l));
  const note = clean(typed, 2000);
  if (!labels.length) return note;
  if (spec?.multi) return `${labels.length === 1 ? 'Picked' : 'Picked these'}: ${labels.join('; ')}${note ? `\nAlso: ${note}` : ''}`;
  return note ? `${labels[0]}\nAlso: ${note}` : labels[0];
}
// "1,3" or "1 3" at the terminal -> the labels; anything else is the user's own answer.
export function askPicksFrom(spec, text) {
  const t = String(text || '').trim();
  if (!/^\d+(?:\s*[, ]\s*\d+)*$/.test(t)) return null;
  const nums = [...new Set(t.split(/[\s,]+/).map(Number))];
  const picks = nums.map((n) => spec.options[n - 1]?.label).filter(Boolean);
  if (!picks.length || (!spec.multi && picks.length > 1)) return null;
  return picks;
}

// Several questions in one card (questions: [{ header, question, options… }], up to 4): each as askSpec gives it,
// with its header (the tab's label: the model's, or the question's first words). One question, or a questions list
// of one, is a list of one; nothing to ask is an empty list. A questions list sent as a JSON string is read too.
export function askSpecs(a = {}) {
  let qs = a?.questions;
  if (typeof qs === 'string') { try { qs = JSON.parse(qs); } catch { qs = null; } }
  const list = Array.isArray(qs) && qs.length ? qs.filter((q) => q && typeof q === 'object').slice(0, MAX_ASK_QUESTIONS) : [a];
  return list.map((q, i) => {
    const spec = askSpec(q);
    const words = spec.question.replace(/[?¿!.:]+$/, '').split(/\s+/).filter(Boolean);
    spec.header = clean(q.header, 24) || (list.length > 1 ? (words.length <= 2 ? words.join(' ') : `${words.slice(0, 2).join(' ')}…`) || `Q${i + 1}` : '');
    return spec;
  }).filter((sp) => sp.question);
}
// What the model reads back from a card of several: each question with its answer, in order (one unanswered: said so).
export function askAnswersText(specs, answers = []) {
  if (specs.length === 1) return answers[0] || '';
  return specs.map((sp, i) => `${i + 1}. ${sp.question}\n   Answer: ${answers[i] ? answers[i].replace(/\n/g, '\n   ') : '(not answered)'}`).join('\n');
}

// ------------------------------------------------------------------ chapters
export const MARK_CHAPTER_DESCRIPTION = 'Mark the start of a new phase of the work, when it moves to something meaningfully different: after looking around you start the fix, after the fix you check it, the user switches to another request. The user sees a divider in the chat and can jump between chapters from the rail beside it. title: a short noun phrase (under 40 characters, like "Exploration", "Login bug fix", "Verification"). Use it sparingly: about 3 to 8 in a long job, not for the first message and not for every tool call.';
export const MARK_CHAPTER_PARAMS = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'A short noun phrase for the new phase' },
    summary: { type: 'string', description: 'Optional: one line on what this chapter covers' },
  },
  required: ['title'],
};
export const chapterTitle = (a = {}) => clean(a.title, 60).replace(/[.:]+$/, '');
export const chapterSummary = (a = {}) => clean(a.summary, 160);
export const CHAPTER_DONE = (title) => `Chapter “${title}” marked. Go on with the work.`;

// ------------------------------------------------------------------ handing the job over
export const HAND_OFF_DESCRIPTION = 'Move the job you are in the middle of into its own chat (a fork of this conversation, with your remaining plan and your open task list) so you can answer the user\'s new message here. Use it only when the user, while you work, asks about something unrelated to the job; not for a small correction or a follow-up to the job itself. remaining_plan: what is left to do, which files, what done looks like. After it, answer the new message here and do not go on with the job in this chat.';
export const HAND_OFF_PARAMS = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'A short name for the job (under 60 characters)' },
    remaining_plan: { type: 'string', description: 'What is left of the job: steps, files, what done looks like' },
  },
  required: ['title', 'remaining_plan'],
};
// The new chat's first message: carry on with the job, from its plan and its open tasks.
export function handOffBrief({ parentTitle = '', plan = '', todos = [] } = {}) {
  const open = (todos || []).filter((t) => t && isOpen(t)).map((t) => `- ${t.status === 'in_progress' ? '(in progress) ' : ''}${clean(t.content, 200)}`);
  return `[Handed over by the AI in the chat “${parentTitle || 'another chat'}”: the user asked something else there, so this job moved here. The conversation above is that chat's, up to the moment it moved. Carry on with the job from where it stopped, check your work, and end with a short report.]\n\nRemaining plan:\n${String(plan || '').trim()}${open.length ? `\n\nOpen tasks:\n${open.join('\n')}` : ''}`;
}
export const HANDED_TEXT = (title) => `Moved your job to the chat “${title}”: it carries on there with your remaining plan and open tasks, and the user can open it from its card. Stop working on the job here. Answer the user's new message now, then end your turn.`;
export const KEPT_TEXT = 'The user wants to keep the job in this chat: answer their new message briefly, then go on with the job here.';
export const STEER_HANDOFF_HINT = 'If this message is about something unrelated to your current job, you can move the job to its own chat with hand_off_task and answer the message here. A small correction or more detail about the job is not a reason to move it.';
export const HANDOFF_CLI_TEXT = 'hand_off_task needs the Comedy Harness app (the terminal runs one chat at a time). Answer the new message briefly, then go on with your job here.';

// ------------------------------------------------------------------ proof at the end
export const PROOF_RULE = '- Share proof instead of asking the user to check: the screenshot you took of what you changed is shown under your answer, so say what it shows; quote the test result line or the request you made. Never write "please check" for something you could check yourself.';

// ------------------------------------------------------------------ file references
// "src/app.js:42", "app.js:42:7", "app.js:42-50", "app.js#L42", "C:\\x\\y.js:42", "./lib/a.ts:7". The extension
// starts with a letter, so "127.0.0.1:8080" is not one; "example.com:443" is, until the server says no such file.
export const FILE_REF_RE = /(?<![\w/\\.:@-])((?:[A-Za-z]:[\\/]|\.{1,2}[\\/]|[\\/])?(?:[\w.@+-]+[\\/])*[\w@+-][\w.@+-]*\.[A-Za-z][A-Za-z0-9]{0,9})(?::(\d{1,7})(?:[:-](\d{1,7}))?|#L(\d{1,7})(?:-L?(\d{1,7}))?)(?![\w:/\\])/g;
export function parseFileRef(text) {
  FILE_REF_RE.lastIndex = 0;
  const m = FILE_REF_RE.exec(String(text || '').trim());
  if (!m || m.index !== 0 || m[0].length !== String(text || '').trim().length) return null;
  return refOf(m);
}
function refOf(m) {
  const line = Number(m[2] || m[4]);
  if (!line) return null;
  const second = Number(m[3] || m[5]) || 0;
  const colon = !!m[2];
  // "a.js:42:7" is line 42 column 7; "a.js:42-50" and "a.js#L42-L50" are lines 42 to 50.
  const range = colon ? /-/.test(m[0].slice(m[1].length)) : true;
  return { path: m[1], line, col: colon && !range ? second : 0, end: range && second > line ? second : 0, text: m[0] };
}
// Every reference in a piece of text, with where it starts.
export function findFileRefs(text) {
  const out = [];
  const s = String(text || '');
  FILE_REF_RE.lastIndex = 0;
  for (const m of s.matchAll(FILE_REF_RE)) { const r = refOf(m); if (r) out.push({ ...r, index: m.index }); }
  return out;
}
// A reference's path made whole: relative ones are inside the chat's folder (with its own separators).
export function resolveRef(p, workspace = '') {
  const raw = String(p || '');
  if (/^[A-Za-z]:[\\/]/.test(raw) || (/^[\\/]/.test(raw) && !/^[A-Za-z]:/.test(workspace || ''))) return raw;
  if (!workspace || raw.split(/[\\/]/).includes('..')) return '';
  const win = /\\/.test(workspace) || /^[A-Za-z]:/.test(workspace);
  const sep = win ? '\\' : '/';
  const rel = raw.replace(/^\.[\\/]/, '').replace(/^[\\/]+/, '').replace(/[\\/]+/g, sep);
  return `${String(workspace).replace(/[\\/]+$/, '')}${sep}${rel}`;
}
