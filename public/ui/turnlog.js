// What the current turn did, read from a chat's messages (the app's side of the turn log; roadmap Step 19, the split
// of app.js into public/ui/). Every reader looks at the messages since the user's latest one: the tool calls and their
// results, the harness's own searches, opened pages and look-ups of earlier chats. The steps that use them are the
// one turn loop's (public/turnloop.js); the CLI keeps the same log as its tools run.
import { turnCalls as logCalls, pagesText, WRITE_TOOLS } from '../turnloop.js';
import { reportFacts } from '../report.js';
import { searchList } from '../searchwords.js';

const sinceUser = (s) => s.messages.slice(s.messages.map((m) => m.role).lastIndexOf('user') + 1);

// The turn's tool calls in the shape every surface shares: the calls with their results; a call with no result yet
// (a helper still working) comes as pending, with its helpers' calls.
export function turnLog(s) {
  const turn = sinceUser(s);
  const res = new Map(turn.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  const log = [];
  for (const m of turn) {
    for (const t of m.toolCalls || []) {
      const r = res.get(t.id);
      log.push(r
        ? { id: t.id, name: t.name, args: t.args || {}, content: r.content, ok: r.ok, harness: !!t.harness, ...(r.media?.length ? { media: r.media.map((x) => x.path) } : {}), sub: t.subCalls, isolated: !!t.isolated }
        : { id: t.id, name: t.name, args: t.args || {}, content: '', pending: true, harness: !!t.harness, sub: t.subCalls, isolated: !!t.isolated });
    }
  }
  return log;
}
// This turn's tool calls with their results (the harness's own nudges left out).
export const turnCalls = (s) => logCalls(turnLog(s));
// The files this turn looked at (for a job that only read and answered).
export const turnReads = (s) => [...new Set(turnCalls(s).filter((c) => ['read_file', 'list_dir'].includes(c.name) && c.ok !== false).map((c) => String(c.args.path || '').trim()).filter((p) => p && p !== '.'))].slice(0, 12);
// What this turn's calls did, for the report (public/report.js): each edit's diff for its +/− counts; files written by
// helpers count too.
export function turnReportFacts(s) {
  const turn = sinceUser(s);
  const res = new Map(turn.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  const calls = [];
  for (const m of turn) {
    for (const t of m.toolCalls || []) {
      if (t.harness || !res.has(t.id)) continue;
      const r = res.get(t.id);
      calls.push({ name: t.name, args: t.args || {}, content: r.content, ok: r.ok, diff: r.diff });
      for (const c of t.subCalls || []) if (WRITE_TOOLS.includes(c.name) && c.done && c.ok !== false && c.preview) calls.push({ name: 'helper_write', args: { path: String(c.preview).trim() }, content: '', ok: true });
    }
  }
  return reportFacts(calls);
}
// Notes earlier chats in this project kept, found for the chat's first message.
export const turnNotesHint = (s) => sinceUser(s).filter((m) => m.role === 'event' && m.kind === 'notes' && m.ok).map((m) => m.summary).join('\n');
// This turn's look-up of the latest chats ("what's my previous conversation?"), or null; and every look-up's list.
export const turnRecallLatest = (s) => sinceUser(s).find((m) => m.kind === 'recall' && m.ok && m.latest) || null;
export const turnRecall = (s) => sinceUser(s).filter((m) => m.kind === 'recall' && m.ok).map((m) => m.summary).join('\n\n');
// What ran before, looked up for a model that can't call read_tasks or runs on this PC (autoPastTasks in public/autolookup.js).
export const turnPastTasks = (s) => sinceUser(s).filter((m) => m.kind === 'tasks' && m.ok).map((m) => m.summary).join('\n\n');
// Everything this turn's searches and opened pages said: what a factual answer has to rest on.
export const turnEvidence = (s) => sinceUser(s).filter((m) => (m.role === 'tool' && ['web_search', 'web_fetch', 'web_interact'].includes(m.toolName) && m.ok !== false) || (m.role === 'event' && m.ok && ['search', 'fetch'].includes(m.kind)))
  .map((m) => String(m.role === 'tool' ? m.content : m.summary || '')).join('\n\n');
// Did this turn already search for the term (a web_search call, or a search the harness made)?
export function searchedThisTurn(s, term) {
  const t = String(term).toLowerCase();
  return sinceUser(s).some((m) => (m.role === 'event' && m.kind === 'search' && [m.query, ...(m.queries || [])].some((q) => String(q || '').toLowerCase().includes(t)))
    || (m.toolCalls || []).some((c) => c.name === 'web_search' && searchList(c.args).some((q) => q.toLowerCase().includes(t))));
}
// The harness's own search this turn: came back empty (the model is told not to guess), and what it found.
export function turnSearchEmpty(s) {
  const evs = sinceUser(s).filter((m) => m.kind === 'search' && !m.pending);
  return evs.length > 0 && !evs.some((m) => m.ok);
}
export const turnSearchResults = (s) => sinceUser(s).filter((m) => m.kind === 'search' && m.ok).map((m) => m.summary).join('\n\n');
// This turn's opened links, attached to the user's latest message for the model.
export const turnLinkPages = (s) => pagesText(sinceUser(s).filter((m) => m.role === 'event' && m.kind === 'fetch' && !m.pending).map((m) => ({ url: m.url, ok: m.ok, text: m.summary })));
