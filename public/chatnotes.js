// What a chat keeps when it is compacted, and its notes file: shared by the page (app.js) and the terminal CLI
// (cli.js). No browser or Node APIs here.
//
// Compaction folds the oldest part of a chat into a summary the model writes. Three things used to slip through it:
// - the user's own instructions: a summary of a summary rewords and shortens them a little more each time;
// - rules handed over inside a tool result (a sub-folder's AGENTS.md, path-scoped rules, the Comedy Harness folder's
//   AGENTS.md for a chat working above it, lib/guard.js folderRules): they come once, so after the result that
//   carried them was folded they were never handed over again;
// - the chat's own notes (scratchpad/context.md), which the model keeps while it works.
// So compaction keeps them beside the summary, word for word: what the user wrote in the folded part, the rules
// blocks, and the notes file as it was at the compaction (with the names of the other files in the scratchpad).
// They go in the system prompt, which only changes at a compaction, so a provider's prompt cache keeps hitting.
import { CONTINUE_RE } from './steer.js';

export const NOTES_FILE = 'context.md';
export const NOTES_PATH = 'scratchpad/context.md';
// The model's side (short: small local models pay for every word).
export const NOTES_RULE_SELF = 'Chat notes: keep this chat\'s goal and context in scratchpad/context.md, with the headings Goal, What the user wants (key requirements in their own words), Decisions, Where things are, State and next steps. Write it when a job takes several steps, update it when the goal changes, a decision is made or a step is done, and read it again after the conversation was compacted.';
export const NOTES_RULE = `${NOTES_RULE_SELF} When the user refers to earlier work (the same project, "last time", "the thing we made"), read the notes other chats kept with read_chat_notes before you answer, and say which chat it came from.`;
export const NOTES_RULE_LEAN = '- A job with several steps: keep its goal, the user\'s requirements, decisions and next steps in scratchpad/context.md, update it as you go, and read it again after a compaction.';

export const READ_NOTES_DESCRIPTION = 'Read the notes other chats kept in their scratchpad (context.md): the goal, what the user wanted, decisions, where things are, and where the work stopped. Use it when the user refers to earlier work that is not in this chat (the same project, "last time", "continue the game we made"). Without chat: lists the chats that kept notes, the same project first (query narrows it). With chat (an id from the list or from search_chats): that chat\'s notes in full and the files in its scratchpad. Notes can be out of date: what the user says now wins.';

// The notes a chat starts from (the same headings as lib/workfolders.js NOTES_TEMPLATE).
export const NOTES_HEADINGS = ['Goal', 'What the user wants', 'Decisions', 'Where things are', 'State and next steps'];

// A short, stable hash (djb2): whether the notes on disk are still the ones Comedy Harness wrote.
export function textHash(text) {
  let h = 5381;
  const s = String(text || '').replace(/\r\n/g, '\n').trim();
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// Real content beyond the headings (and HTML comments).
export function notesHaveContent(text) {
  return String(text || '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).some((l) => l.trim() && !/^#{1,6}\s/.test(l.trim()));
}

// ---------------------------------------------------------------- rules handed over in tool results
// lib/guard.js folderRules writes "[Folder rules from x/AGENTS.md: they apply to …\n<the file>\n]" and
// "[Rules from .comedy/rules/api.md: they apply to files matching …\n<the rule>\n]".
const RULE_BLOCK = /\[(?:Folder rules|Rules) from ([^\n:]+?): [^\n]*\n[\s\S]*?\n\](?=\r?\n|$)/g;
export function ruleBlocks(text) {
  const out = [];
  for (const m of String(text || '').matchAll(RULE_BLOCK)) out.push({ key: m[1].trim(), block: m[0].replace(/\r\n/g, '\n') });
  return out;
}
// The rules kept so far plus the new ones (a newer copy of the same file replaces the old), within max characters
// in all: when they do not fit, each gets an even share (its start), with a note to read the file for the rest.
export function keepRules(kept = [], found = [], max = 9000) {
  const map = new Map((kept || []).filter((r) => r?.key && r.block).map((r) => [r.key, { key: r.key, block: r.full || r.block, full: r.full || r.block }]));
  for (const r of found || []) if (r?.key && r.block) { map.delete(r.key); map.set(r.key, { key: r.key, block: r.block, full: r.block }); }
  const list = [...map.values()].slice(-12);
  const total = list.reduce((n, r) => n + r.full.length, 0);
  if (total <= max) return list.map((r) => ({ key: r.key, block: r.full }));
  const share = Math.max(400, Math.floor(max / list.length));
  return list.map((r) => (r.full.length <= share ? { key: r.key, block: r.full, full: r.full }
    : { key: r.key, block: `${r.full.slice(0, share).replace(/\n[^\n]*$/, '')}\n… (cut to save room: read ${r.key} for the rest)\n]`, full: r.full }));
}

// ---------------------------------------------------------------- the user's own words
// The user's messages from the part being folded, word for word: short ones whole, a long one its start and its end.
// "go on", "yes" and the like say nothing new and are left out. The first message of the chat (the original goal)
// is never dropped; past max characters the oldest after it give way.
export function keepAsked(kept = [], texts = [], { each = 400, max = 3600 } = {}) {
  const clip = (t) => {
    const s = String(t || '').replace(/\s+/g, ' ').trim();
    if (s.length <= each) return s;
    const head = Math.floor(each * 0.7);
    return `${s.slice(0, head)} … ${s.slice(s.length - (each - head - 3))}`;
  };
  const list = [...(kept || [])];
  for (const t of texts || []) {
    const c = clip(t);
    if (!c || c.length < 2 || CONTINUE_RE.test(c) || list.includes(c)) continue;
    list.push(c);
  }
  const size = () => list.reduce((n, x) => n + x.length + 6, 0);
  while (list.length > 2 && size() > max) list.splice(1, 1);
  return list;
}

// ---------------------------------------------------------------- what goes beside the summary
// notes: { text, files } as read at the compaction (only notes the model wrote itself).
export function compactExtras({ asked = [], rules = [], notes = null } = {}) {
  const p = [];
  if (asked.length) p.push(`What the user wrote in the compacted part, word for word (oldest first; it still applies unless they changed it later):\n${asked.map((t) => `- "${t}"`).join('\n')}`);
  if (notes?.text) p.push(`Your notes for this chat (${NOTES_PATH}, as they were when the conversation was compacted; read the file for the latest):\n${notes.text}${notes.files?.length ? `\nOther files in your scratchpad: ${notes.files.slice(0, 12).join(', ')}` : ''}`);
  else if (notes?.files?.length) p.push(`Files in your scratchpad (drafts from earlier in this chat): ${notes.files.slice(0, 12).join(', ')}`);
  if (rules.length) p.push(`Rules handed over earlier in this chat (they still apply; the user's direct instructions come first):\n${rules.map((r) => r.block).join('\n\n')}`);
  return p.join('\n\n');
}
// What the summarizer reads before the conversation: the notes the model kept, so their goal and requirements
// carry over even when the turns that set them are summarized badly.
export const notesForSummary = (notes) => (notes?.text ? `The chat's own notes (${NOTES_PATH}), kept during the chat. Keep their goal and the user's requirements in the summary:\n${notes.text}\n\n` : '');

// The notes Comedy Harness writes itself when the model kept none: the goal, the user's words, the files and the
// summary (or, after a job, where its reply left the work), under the same headings, so the next compaction and other
// chats (read_chat_notes) have them too. after: 'compaction' or 'job' (a job that changed files, written when it ends:
// small models seldom keep notes, and a chat that is never compacted would leave nothing for other chats to find).
export function notesDraft({ goal = '', asked = [], summary = '', files = [], state = '', after = 'compaction', when = new Date() } = {}) {
  const day = when.toISOString().slice(0, 10);
  const how = after === 'job' ? 'after a job' : 'when the conversation was compacted';
  const lines = ['# Chat context', `<!-- Comedy Harness wrote this ${how} (${day}). The AI keeps it up to date. -->`, '', '## Goal', goal ? `- ${String(goal).replace(/\s+/g, ' ').trim().slice(0, 600)}` : '', ''];
  if (asked.length) lines.push('## What the user wants', ...asked.map((t) => `- "${t}"`), '');
  if (files.length && !summary) lines.push('## Where things are', ...files.map((f) => `- ${f}`), ''); // a summary has its own
  const st = [String(summary || '').trim(), state ? `${summary ? 'Latest job: ' : ''}${String(state).trim()}` : ''].filter(Boolean).join('\n\n'); // after a compaction, the summary and then where the last job stopped
  if (st) lines.push('## State and next steps', st, '');
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
// The files a job made or changed (public/report.js reportFacts: { added, changed }), this job's first, then the ones
// from earlier jobs; the scratchpad's own files are not the work. At most max.
export function notesFiles(facts, before = [], max = 20) {
  const now = [...(facts?.added?.keys?.() || []), ...(facts?.changed?.keys?.() || [])]
    .map((p) => String(p || '').trim().replace(/\\/g, '/')).filter((p) => p && !/^(?:\.\/)?scratchpad\//i.test(p));
  return [...new Set([...now, ...(before || [])])].slice(0, max);
}
// Where a job's reply left the work, for the notes: its text on one line without code (or the arithmetic check's
// "Checked by Comedy Harness" line, public/plugins/bigbrain.js), cut at a word.
export function notesState(reply, max = 700) {
  const t = String(reply || '').replace(/```[\s\S]*?```/g, ' ').replace(/^[ \t]*\*Checked by Comedy Harness:[^\n]*$/gm, '').replace(/^[ \t]*(?:#{1,6}|[-*+]|\d+[.)])[ \t]+/gm, '').replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')} …` : t;
}

// How big each part may be: a local model's window is small.
export const keepLimits = (local) => (local ? { asked: { each: 240, max: 1500 }, rules: 3000, notes: 1500 } : { asked: { each: 400, max: 3600 }, rules: 9000, notes: 4000 });
// The notes as they go in the prompt: cut to max characters, keeping the start (the goal is at the top).
export const fitNotes = (text, max) => { const t = String(text || '').trim(); return t.length > max ? `${t.slice(0, max).replace(/\n[^\n]*$/, '')}\n… (cut: read ${NOTES_PATH} for the rest)` : t; };
