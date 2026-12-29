// Chats a model starts itself, and models that run at the same time (2026-12-09). Shared by the page and the CLI; no
// browser or Node APIs here.
//
// start_session: a model starts a separate chat for a task of its own, in the same folder, that runs at the same time:
// a fork (it gets the conversation so far) or fresh (only the brief). The user sees a "Suggested Task" card with Do it
// here and Start session, unless the chat's permission is Turbo; the started chat shows as a card with its state. A
// chat started this way cannot start more (no chains of chats starting chats: the user's "no big multi-agent system").
//
// othersNote: every model is told, at each step, which other models are running in the same project (lib/runningjobs
// .js), so two chats on one project don't overwrite each other's work.

export const START_SESSION_DESCRIPTION = 'Start a separate chat that works on a task of its own in this project at the same time as you, so it does not wait for your job: a fork (it gets this conversation so far) or fresh (only your brief). Use it for independent work (a separate fix, a side task the user mentioned, something that can run in parallel), not for a step of your own task. Write a complete brief: what to do, which files, what done looks like. The user sees a card and starts it or tells you to do it here, unless the permission lets it start by itself. A chat you start cannot start more.';
export const START_SESSION_PARAMS = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'A short name for the new chat (under 60 characters)' },
    task: { type: 'string', description: 'The complete brief for the new chat' },
    context: { type: 'string', enum: ['fork', 'fresh'], description: 'fork: it gets this conversation so far; fresh: only the brief (default)' },
  },
  required: ['title', 'task'],
};
export const MAX_FORKS = 3; // chats one chat may have running at the same time

const mins = (ms) => { const m = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 60000)); return m < 1 ? 'under a minute' : m === 1 ? '1 minute' : m < 60 ? `${m} minutes` : `${Math.round(m / 6) / 10} hours`; };
// The note a model gets while others run in its project ('' when it runs alone). others: lib/runningjobs.js entries.
export function othersNote(others, { now = Date.now() } = {}) {
  const list = (others || []).filter(Boolean);
  if (!list.length) return '';
  const n = list.length + 1;
  const lines = list.slice(0, 6).map((o) => `- “${o.title || 'a chat'}” (${o.model || 'a model'}${o.by === 'cli' ? ', in the terminal' : o.by === 'automation' ? ', an automation run by Comedy Harness' : ''}${o.startedBy ? `, started by the chat “${o.startedBy}”` : ''}, running for ${mins(now - Number(o.since ?? now))}${o.what ? `; now: ${o.what}` : ''})`);
  return `[Comedy Harness, not typed by the user: ${n} models are currently running in this project: you, and\n${lines.join('\n')}${list.length > 6 ? `\n- and ${list.length - 6} more` : ''}\nThey can change files here while you work. Don't edit a file another one is working on, read a file again right before you change it, and tell the user if your work and theirs clash.]`;
}
// The first message of a started chat: who started it, and the brief.
export function startBrief({ parentTitle = '', task = '', fork = false } = {}) {
  return `[Started by the AI in the chat “${parentTitle || 'another chat'}” as a separate task${fork ? ' (the conversation above is that chat\'s, up to now)' : ''}. Do this task on your own, check your work, and end with a short report; the other chat goes on with its own work.]\n\n${String(task || '').trim()}`;
}
// The answer the model gets back.
export const startedText = (title, context) => `Started the chat “${title}” (${context === 'fork' ? 'a fork of this one' : 'fresh, with your brief'}). It runs in this project at the same time as you; the user can open it from its card, and you are told while it runs and when it finishes. Go on with your own task, and don't do its task too.`;
export const HERE_TEXT = 'The user wants this done here, in this chat: do it yourself now, as part of your task.';
export const DISMISSED_TEXT = 'The user dismissed the suggestion: that chat was not started. Carry on with your own task.';
export const NO_CHAINS_TEXT = 'Not started: this chat was itself started by another chat, and started chats cannot start more. Do the work here, or tell the user it could run separately.';
export const CLI_TEXT = 'start_session needs the Comedy Harness app (the terminal runs one chat at a time). Do the task here, or tell the user it could run in its own chat in the app.';
// Waking the parent (roadmap Step 6, the user's yes on 2026-12-09): when every chat a model started has finished and
// its own chat is idle, that chat goes on once by itself with their last answers, instead of waiting for the user's
// next message. Settings → General (forkWake, on by default). Never while one of them or the chat itself runs, never
// ahead of a message the user queued or is typing, once per finished batch (the answers are used up by it), and a
// wake-up turn starts no chats (no chains: the 'no big multi-agent system' rule). The spend cap holds as for any turn.
// 'wake' | 'wait' (later: something runs, or the user is typing or has messages queued) | 'no'
export function wakeDecision({ on = true, done = 0, started = false, parentRunning = false, childrenRunning = 0, queued = 0, typing = false } = {}) {
  if (!on || started || !done) return 'no';
  if (parentRunning || childrenRunning || queued || typing) return 'wait';
  return 'wake';
}
// The wake-up's message to the model (a harness note in the chat, shown as one line to the user).
export function wakeNote(done = []) {
  const parts = done.map((f) => `- The chat “${f.title}” finished. Its last answer:\n${String(f.output || '').trim() || '(no answer)'}`);
  return `[Comedy Harness, not typed by the user: every chat you started has finished, so you go on by yourself now.\n\n${parts.join('\n\n')}\n\nCarry on with the steps of your task that these results unblock, check them, and end with a short report. Do not start new chats now. If nothing is left to do, say in one or two sentences what those chats did.]`;
}
