// /handoff: a focused first prompt for a new linked chat, built from the old one. Deterministic extraction first
// (the tool log and the last messages); an optional short model summary rides along when the caller made one.
// Pure function, shared by the CLI and the app.

import { changedByCall, onlyReads } from './filetools.js';

const cap = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
const oneLine = (s, n) => cap(String(s ?? '').replace(/\s+/g, ' '), n);

export function buildHandoffDraft(session, nextGoal, { summary = '', maxChars = 6000 } = {}) {
  const msgs = session?.messages || [];
  const goal = String(nextGoal || '').trim() || 'Continue the work.';
  const users = msgs.filter((m) => m.role === 'user' && m.content && !m.hidden);
  const assts = msgs.filter((m) => m.role === 'assistant' && m.content && !m.hidden);
  const calls = msgs.flatMap((m) => m.toolCalls || []);
  const toolMsgs = msgs.filter((m) => m.role === 'tool');

  const files = [];
  const seen = new Set();
  const addFile = (p) => { const k = String(p || '').trim().replace(/\\/g, '/'); if (k && !seen.has(k.toLowerCase())) { seen.add(k.toLowerCase()); files.push(k); } };
  const commands = [];
  for (const t of calls) {
    const a = t.args || {};
    if (['write_file', 'edit_file', 'multi_edit', 'notebook_edit'].includes(t.name) && a.path) addFile(a.path);
    if (t.name === 'apply_patch') for (const m of String(a.patch || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)) addFile(m[1]);
    if (!onlyReads(t.name, a)) for (const f of changedByCall(t.name, a)) addFile(f.path);
    if (t.name === 'run_command' && a.command) commands.push(oneLine(a.command, 160));
  }
  const failed = toolMsgs.filter((m) => m.ok === false).slice(-5).map((m) => `- ${m.toolName || 'tool'}: ${oneLine(m.content, 160)}`);
  const decisionRe = /\b(decided|decision|going with|chose|chosen|agreed|settled on|we will use|we'll use|the plan is)\b/i;
  const decisions = [];
  for (const m of assts) for (const line of String(m.content).split(/\r?\n/)) {
    const t = line.trim();
    if (t.length > 12 && decisionRe.test(t)) decisions.push(`- ${oneLine(t, 200)}`);
  }
  const asks = [];
  if (users.length) asks.push(`- First: ${oneLine(users[0].content, 300)}`);
  for (const m of users.slice(-3)) if (m !== users[0]) asks.push(`- ${oneLine(m.content, 300)}`);
  const last = assts.at(-1);

  const parts = [`Continuing work from "${session?.title || 'a previous chat'}"${session?.id ? ` (chat ${session.id})` : ''}.`, `Next goal: ${goal}`, ''];
  if (summary && String(summary).trim()) parts.push('## Summary from the previous chat', cap(String(summary), 1500), '');
  if (asks.length) parts.push('## What was asked', ...asks, '');
  if (decisions.length) parts.push('## Key decisions', ...decisions.slice(-8), '');
  if (files.length) parts.push('## Files touched', ...files.slice(0, 30).map((f) => `- ${f}`), '');
  if (commands.length) parts.push('## Commands run', ...commands.slice(-8).map((c) => `- ${c}`), '');
  if (failed.length) parts.push('## Open problems (failed steps)', ...failed, '');
  if (last) parts.push('## Where it left off', cap(String(last.content), 1200), '');
  parts.push(files.length ? 'Start on the next goal. The files above already exist: read them before changing them.' : 'Start on the next goal.');
  let draft = parts.join('\n');
  if (draft.length > maxChars) draft = `${draft.slice(0, maxChars)}\n…[draft truncated]`;
  return draft;
}
