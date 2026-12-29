// A long chat made shorter, moved out of public/app.js: older turns become a summary, with the notes and rules kept.
// When it happens is decided in public/app.js (compact) and public/contextmeter.js (autoCompact).
import { turnReportFacts } from '/ui/turnlog.js';
import { taskGoal } from '/steer.js';
import { ruleBlocks, keepRules, keepAsked, notesForSummary, notesDraft, notesFiles, notesState, notesHaveContent, textHash, keepLimits, fitNotes } from '/chatnotes.js';
import { estimateTokens, resultBudget, summaryPrompt, transcriptText, summaryBudget, digestText, cleanSummary, mergeSummary } from '/context.js';

export function createCompaction({
  api, attachmentText, compactLimit, complete, contextLimit, extByWs, isRunning, physicalModelFor, scratchOf, state,
  touch, userWords, wsKey,
}) {
  // ---- compaction (public/context.js). /compact folds everything so far; during a turn, the agent loop folds the
  // oldest part by itself once a request would pass 80% of the model's window. Folded messages stay on screen (dimmed)
  // and in the chat file; only what is sent to the model changes.
  // The chat's notes (scratchpad/context.md, public/chatnotes.js) at a compaction: { text, files, has, mine } or null.
  // has: real content beyond the headings; mine: still exactly what Comedy Harness wrote (no model kept them since).
  async function notesAt(s) {
    if (s.subagent || !scratchOf(s)) return null;
    try {
      const r = await api(`/api/chat-notes?id=${encodeURIComponent(s.id)}`);
      const text = String(r?.text || '');
      return { text, files: (r?.files || []).slice(0, 12), has: notesHaveContent(text), mine: !!s.notesHash && textHash(text) === s.notesHash };
    } catch { return { text: '', files: [], has: false, mine: false }; } // no notes yet (or the chat is not saved yet)
  }
  // What a compaction keeps besides the summary, word for word: what the user wrote in the folded part, the rules
  // handed over in its tool results (a sub-folder's AGENTS.md comes only once: folded, it was gone for good), and the
  // notes the model kept, as they are now. A local model gets smaller shares (keepLimits).
  function keepFromFolded(s, folded, model, notes) {
    const lim = keepLimits(model?.provider === 'ollama');
    s.asked = keepAsked(s.asked || [], folded.filter((m) => m.role === 'user' && !m.harness && !m.shell).map((m) => userWords(m)), lim.asked);
    const found = folded.filter((m) => m.role === 'tool').flatMap((m) => ruleBlocks(m.content));
    if (found.length || s.keptRules?.length) s.keptRules = keepRules(s.keptRules || [], found, lim.rules);
    if (!notes) return;
    if (notes.has && !notes.mine) s.compactNotes = { text: fitNotes(notes.text, lim.notes), files: notes.files.filter((f) => f !== 'context.md'), at: Date.now() };
    else s.compactNotes = notes.files.length ? { text: '', files: notes.files.filter((f) => f !== 'context.md'), at: Date.now() } : null;
  }
  // Notes the model never kept are written by Comedy Harness after a compaction (the goal, the user's words, the
  // summary) and after a job that changed files (jobNotes), so the next compaction and other chats (read_chat_notes)
  // have them; rewritten each time for as long as nobody has changed them. Notes the model keeps itself are never touched.
  async function draftNotes(s, notes, { after = 'compaction', state = '' } = {}) {
    if (!notes || (notes.has && !notes.mine)) return;
    const said = s.messages.filter((m) => m.role === 'user' && !m.harness && !m.shell).map((m) => userWords(m)).filter(Boolean);
    const goal = [said[0], said.length > 1 && taskGoal(said) !== said[0] ? `Latest: ${taskGoal(said)}` : ''].filter(Boolean).join(' | ');
    const asked = after === 'job' ? keepAsked([], said, keepLimits(false).asked) : s.asked || []; // after a job: everything the user said (nothing is folded yet)
    const text = notesDraft({ goal, asked, summary: s.summary || '', files: s.notesFiles || [], state, after });
    try {
      const r = await api('/api/chat-notes', { method: 'POST', body: JSON.stringify({ id: s.id, text, onlyIfMissing: !notes.mine }) });
      if (r?.written) { s.notesHash = textHash(text); touch(s); }
    } catch { /* the summary still has it */ }
  }
  // A job that changed files ends: its files go on the chat's list, and the notes are written when the model kept none
  // (small models seldom do), so another chat finds this work (read_chat_notes) even if this one is never compacted.
  async function jobNotes(s, current) {
    if (s.subagent || s.automation || !scratchOf(s)) return;
    const facts = turnReportFacts(s);
    const files = notesFiles(facts, s.notesFiles || []);
    if (!facts.added.size && !facts.changed.size) return;
    if (files.length) s.notesFiles = files;
    await draftNotes(s, await notesAt(s), { after: 'job', state: notesState(current?.content) });
  }
  // Messages as turns for the summarizer: { role, text, tools: [{ name, args, content, ok }] }.
  function foldTurns(s, msgs, model) {
    const byId = new Map(s.messages.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
    return msgs.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => (m.role === 'user'
      ? { role: 'user', text: attachmentText(m, model) }
      : { role: 'assistant', text: m.content || '', tools: (m.toolCalls || []).map((t) => { const r = byId.get(t.id); return { name: t.name, args: t.args || {}, content: String(r?.content || ''), ok: r?.ok }; }) }));
  }
  // A summary written by the model, merged with the one from before; if that fails or comes back useless, the same
  // turns in brief without a model (digestText), so compaction never loses the thread.
  async function summarizeTurns(model, turns, previous, signal, focus = '', notes = null, session = state.current) {
    const text = transcriptText(turns, summaryBudget(contextLimit(model)));
    const kept = notes?.has && !notes.mine ? notesForSummary({ text: fitNotes(notes.text, keepLimits(model?.provider === 'ollama').notes) }) : ''; // the notes the model kept: their goal carries over
    const ws = session?.workspace || '';
    if (extByWs.get(wsKey(ws))?.compactorsCount > 0) {
      try {
        const extComp = await api('/api/extensions/compact', { method: 'POST', body: JSON.stringify({ workspace: ws, sessionId: session?.id || '', messages: turns, summary: previous || '', focus: focus || '' }), signal });
        if (extComp?.handled && typeof extComp.summary === 'string' && extComp.summary.trim()) {
          return { text: extComp.summary.trim(), by: `extension:${extComp.extension || 'custom'}` };
        }
      } catch (e) { if (e.name === 'AbortError') throw e; }
    }
    try {
      const out = await complete(model, [
        { role: 'system', content: summaryPrompt(focus) },
        { role: 'user', content: `${kept}${previous ? `Summary of what came before (merge it in):\n${previous}\n\n` : ''}The conversation:\n${text}` },
      ], { signal });
      const clean = cleanSummary(out, text.length + String(previous || '').length + kept.length);
      if (clean) return { text: clean, by: 'model' };
    } catch (e) { if (e.name === 'AbortError') throw e; }
    return { text: mergeSummary(previous, digestText(turns)), by: 'digest' };
  }

  // Compaction written in advance: once a turn ends and the chat fills more than 60% of the model's window, the
  // summary of the older turns is written while nothing else runs (and again when more turns pile up), so the
  // compaction at 80% uses it at once instead of stopping the next turn to write it.
  const precomputing = new Set();
  async function precomputeCompaction(s) {
    if (!s || s.subagent || s.automation || precomputing.has(s.id) || isRunning(s.id)) return;
    const model = physicalModelFor(s);
    if (!model) return;
    const vis = s.messages.filter((m) => !m.hidden && m.role !== 'event' && !(m.role === 'assistant' && m.streaming));
    const lastUser = vis.map((m) => m.role).lastIndexOf('user');
    const earlier = vis.slice(0, lastUser);
    if (earlier.filter((m) => m.role === 'user').length < 2) return;
    const budget = resultBudget(model, contextLimit(model));
    const used = vis.reduce((n, m) => n + estimateTokens(m.role === 'user' ? attachmentText(m, model) : m.role === 'tool' ? String(m.content || '').slice(0, budget) : `${m.content || ''}${JSON.stringify(m.toolCalls || [])}`), 4000);
    if (used < compactLimit(model) * 0.6) return;
    const ids = earlier.map((m) => m.id);
    if (s.precompact && s.precompact.ids.length === ids.length && s.precompact.ids.at(-1) === ids.at(-1)) return; // done already
    precomputing.add(s.id);
    try {
      const base = s.summary || '';
      const { text, by } = await summarizeTurns(model, foldTurns(s, earlier, model), base, undefined, '', await notesAt(s), s);
      if (!isRunning(s.id) && (s.summary || '') === base) { s.precompact = { ids, text, by, base, at: Date.now() }; touch(s); }
    } catch { /* it is only a head start: the compaction writes its own */ }
    finally { precomputing.delete(s.id); }
  }

  return { draftNotes, foldTurns, jobNotes, keepFromFolded, notesAt, precomputeCompaction, summarizeTurns };
}
