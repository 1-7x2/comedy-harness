// The meter that shows how full a chat's context is, and a chat that gets too long made shorter by itself. Moved out of
// public/app.js.
import { dec, t as T, num, many } from '/i18n.js';
import {
  untilCompact, API_COMPACT_TOKENS, COMPACT_AT, requestNeed, resultBudget, estimateTokens, planOverflowCompaction,
  planCompaction, COMPACT_TO, mergeSummary, stepCrumbs,
} from '/context.js';

export function createContextMeter({
  $, activeModel, appendMessageEl, attachmentText, buildMessages, compactLimit, contextLimit, draftNotes, dropMessageEl,
  foldTurns, hooks, instrSeen, keepFromFolded, laterTools, modelKey, notesAt, renderAuxPane, runHooksFor,
  scheduleUpdate, shortK, state, summarizeTurns, systemPrompt, toolsFor, touch, uid, usageWords, webOn, wireTools,
}) {
  function renderTokenMeter() {
    const s = state.current; const m = activeModel();
    const last = [...(s?.messages || [])].reverse().find((x) => x.role === 'assistant' && x.usage);
    const used = last ? (last.usage.prompt || 0) + (last.usage.completion || 0) : 0;
    const limit = contextLimit(m);
    const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
    $('#token-fill').style.width = `${pct}%`;
    $('#token-fill').style.background = pct > 90 ? 'var(--bad)' : pct > 70 ? 'var(--warn)' : 'var(--ok)';
    $('#token-label').textContent = used ? `${dec(used / 1000)}k` : '0';
    // "18.2k until auto-compact": what the next request would cost against where compaction starts (80% of the window),
    // the same sum autoCompact makes, so it reaches 0 right when the next request is compacted.
    const est = compactEstimate(s, m);
    const left = est ? untilCompact(est.need, compactLimit(m)) : null;
    $('#compact-left').textContent = left === null ? '' : T('{0} until auto-compact', shortK(left));
    const why = m?.provider === 'ollama' && m.ctxWhy ? T('Window on this PC: {0}', m.ctxWhy) : '';
    $('#token-meter').title = [
      T('Context: {0} / {1} tokens', num(used), num(limit)),
      ...(left === null ? [] : [T('Next request: about {0} tokens.', num(est.need)),
        `${left ? T('{0} more before older messages are compacted automatically', num(left)) : T('No room left before older messages are compacted automatically')} · ${compactLimit(m) < limit ? T('at {0} tokens for API models', num(API_COMPACT_TOKENS)) : T('at {0}% of the window', Math.round(COMPACT_AT * 100))} · ${T('/compact does it now')}`]),
      why, s?.usage?.calls ? `${T('This chat:')} ${usageWords(s.usage)}` : '',
    ].filter(Boolean).join('\n');
  }
  // What this chat's next request would cost, built the way the agent loop builds it. Memoized on what changes it
  // (messages, summary, model, mode, loaded tools), so typing or redrawing never rebuilds it.
  const estMemo = new WeakMap();

  function compactEstimate(s, model) {
    if (!s || !model || !(s.messages || []).some((m) => m.role === 'user')) return null;
    const last = s.messages.at(-1);
    const key = [modelKey(model), contextLimit(model), s.mode, s.messages.length, last?.id, String(last?.content || '').length, (last?.toolCalls || []).length, String(s.summary || '').length, (s.activeTools || []).join(','), webOn()].join('|');
    const hit = estMemo.get(s);
    if (hit?.key === key) return hit.value;
    let value = null;
    try {
      const tools = toolsFor(s, model);
      const later = laterTools(s, model);
      tools.later = later;
      const messages = buildMessages(s, model, systemPrompt(s, model, tools, instrSeen.get(s.id) || null, later));
      value = { need: requestNeed(model, messages, tools.length ? wireTools(tools, model) : []) };
    } catch { value = null; }
    estMemo.set(s, { key, value });
    return value;
  }

  // Called by the agent loop (and helper loops) before each model request, or with { force: true } on overflow recovery.
  // Returns true when it folded something (build the request again).
  async function autoCompact(s, model, run, messages, tools, { force = false, logEntry = null } = {}) {
    if (s.automation && !force) return false;
    const limit = compactLimit(model); // the model's window, or 500k for an API model (compacts at 400k)
    const need = requestNeed(model, messages, tools.length ? wireTools(tools, model) : []); // messages, tools on the wire, room for the reply (the countdown makes the same sum)
    if (!force && need <= limit * COMPACT_AT) return false;
    const vis = s.messages.filter((m) => !m.hidden && m.role !== 'event' && !(m.role === 'assistant' && m.streaming));
    const budget = resultBudget(model, limit);
    const items = vis.map((m) => ({
      role: m.role === 'user' ? 'user' : m.role === 'tool' ? 'tool' : 'assistant',
      harness: !!m.harness,
      calls: (m.toolCalls || []).map((t) => t.id), callId: m.toolCallId,
      tokens: estimateTokens(m.role === 'user' ? attachmentText(m, model) : m.role === 'tool' ? String(m.content || '').slice(0, budget) : `${m.content || ''}${JSON.stringify(m.toolCalls || [])}`),
    }));
    const plan = force
      ? planOverflowCompaction(items, { keepSteps: model.provider === 'ollama' ? 1 : 2 })
      : planCompaction(items, need - limit * COMPACT_TO, { keepSteps: model.provider === 'ollama' ? 3 : 4 });
    if (!plan.fold.length) return false;
    const folded = plan.fold.map((i) => vis[i]);
    const lastUser = items.map((m, i) => (m.role === 'user' && !m.harness ? i : -1)).filter((i) => i >= 0).at(-1) ?? vis.map((m) => m.role).lastIndexOf('user');
    const earlier = folded.filter((m) => vis.indexOf(m) < lastUser);
    const steps = folded.filter((m) => vis.indexOf(m) > lastUser);
    const ev = s.subagent ? null : { id: uid(), role: 'event', kind: 'compact', pending: true, content: 'Compacting', ts: Date.now() };
    if (ev) {
      s.messages.push(ev);
      if (state.current?.id === s.id) appendMessageEl(s, ev);
    }
    let summary = s.summary || ''; let by = 'model';
    // A summary written in advance (precomputeCompaction) for the same starting point is used at once: its messages
    // fold too, and only what came after it is summarized now.
    const pre = !s.subagent && s.precompact?.ids?.length && s.precompact.base === summary ? s.precompact : null;
    const notes = await notesAt(s); // the chat's notes (scratchpad/context.md): the summary keeps their goal
    try {
      if (earlier.length && pre) {
        const ids = new Set(pre.ids);
        for (const m of vis.slice(0, lastUser)) if (ids.has(m.id) && !folded.includes(m)) folded.push(m);
        const extra = earlier.filter((m) => !ids.has(m.id));
        summary = pre.text; by = pre.by;
        if (extra.length) ({ text: summary, by } = await summarizeTurns(model, foldTurns(s, extra, model), summary, run.ac.signal, '', notes, s));
      } else if (earlier.length) ({ text: summary, by } = await summarizeTurns(model, foldTurns(s, earlier, model), summary, run.ac.signal, '', notes, s));
      delete s.precompact;
      if (steps.length) {
        const calls = foldTurns(s, steps, model).flatMap((t) => t.tools || []);
        summary = mergeSummary(summary, `Earlier steps of the task in progress (their output was folded to free the context window; they ran as listed):\n${stepCrumbs(calls).join('\n')}`);
      }
    } catch (e) {
      if (ev) { const idx = s.messages.indexOf(ev); if (idx >= 0) s.messages.splice(idx, 1); dropMessageEl(ev.id); }
      throw e; // stopped by the user
    }
    keepFromFolded(s, folded, model, notes); // the user's own words, rules handed over in tool results, the notes
    if (ev) ev.was = { summary: s.summary || '', hid: folded.filter((m) => !m.hidden).map((m) => m.id) }; // (Rewind to a message before it unfolds them again)
    folded.forEach((m) => { m.hidden = true; m.compacted = 'auto'; });
    s.summary = summary;
    draftNotes(s, notes); // (not waited for)
    const after = Math.max(0, need - plan.freed);
    if (s.subagent) {
      logEntry?.steps?.push(`→ ${many(folded.length, '1 older message was summarized', '{0} older messages were summarized')}`);
      if (state.current?.id === s.id) renderAuxPane();
      return true;
    }
    ev.pending = false;
    ev.content = `Compacted automatically: ${folded.length} older message${folded.length === 1 ? '' : 's'} folded into a summary to free context (about ${Math.round(need / 1000)}k → ${Math.round(after / 1000)}k of ${Math.round(limit / 1000)}k tokens)${by === 'digest' ? '; the model couldn’t write a summary, so it is a plain list of what happened' : ''}`;
    ev.summary = summary;
    hooks.emit('compact', { chat: s, auto: true, folded: folded.length, before: need, after, phase: plan.phase, ...(force ? { overflow: true } : {}) });
    runHooksFor(s, 'PostCompact', { trigger: force ? 'overflow' : 'auto', summary: String(summary || '').slice(0, 8000) }); // (not waited for)
    scheduleUpdate(s, ev); touch(s);
    return true;
  }

  return { autoCompact, renderTokenMeter };
}
