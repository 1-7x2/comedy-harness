// ReAct for every model: a built-in thought process and reasoning trace on top of the one turn loop
// (public/turnloop.js: runTurnLoop, runCalls, guardedRun, finishChecks), shared by the page (public/app.js) and the
// terminal (cli.js). There is no second loop here and no second guard: this module adds what a model needs to think
// out loud and be read afterwards.
// - traceOf builds the events of ONE turn from the chat's own saved messages, so nothing is stored twice and old
//   chats have traces too; traceSummary, renderTrace and traceJsonl read, draw and export them.
// - reactSystem / reactMessages / parseReact / reactStreamView: the JSON decision protocol for a model that cannot
//   call tools natively. Its decision becomes a normal reply (reasoning = thought, toolCalls, or content = final),
//   so approvals, guards, cards and checks all work unchanged.
// - REACT_RULE: a one-line rule that makes a tool-calling model with no thinking mode say what each step is for.
// - reflectNote: a cheap critic (no model call) for what steer.js, failStreakNote and repeatSeen do not cover.
// - FORCED_FINAL_NOTE: the last call without tools when the step budget runs out, so a turn ends with an answer.
// Pure: no browser or Node APIs, so the page and the terminal share it.
import { parseLooseJson, TOOL_ALIASES } from './toolrepair.js';
import { intentText } from './plugins/intents.js';
import { LINE_TOOLS, sitesIn, pageRead } from './thoughtline.js';
import { onlyReads } from './filetools.js';

// The small everyday set a model without native tool calling gets (the JSON protocol is one action per reply, so a
// long catalog only confuses it). The hosts filter their own tool list by these names.
export const REACT_TOOLS = ['list_dir', 'read_file', 'search_files', 'find_files', 'write_file', 'edit_file', 'run_command', 'manage_task', 'sleep_timer', 'web_search', 'web_fetch', 'ask_user', 'calculate'];
export const reactTools = (mode) => (mode === 'goal' ? [...REACT_TOOLS, 'todo_write'] : REACT_TOOLS); // (Goal mode asks for a task list; elsewhere small models only rewrite it again and again)
// ...and what joins it once the user's words or the harness call for it (undo, the branch's name, a pull request).
export const REACT_MORE = ['make_tool', 'undo_changes', 'rename_branch', 'github_prs', 'github_checks', 'multi_edit', 'package_app', 'web_interact', 'find_images', 'read_tasks', 'read_attachment'];

// Thinking out loud for a model that calls tools but has no thinking mode turned on: one short sentence before a
// call, never the same one twice, no filler. (A model with a thinking capability on already thinks; it gets nothing.)
export const REACT_RULE = 'Before each tool call, write one short sentence saying what the last result showed and what this step is for. Never repeat the same sentence twice; no filler ("Let me…", "I will now…").';
export const REACT_RULE_LEAN = 'Before a tool call, one short sentence: what the last result showed and what this step is for. Never the same sentence twice; no filler.';

// The step budget is used up: one last call without tools (runTurnLoop), so the turn ends with an answer that says
// plainly what is not done instead of stopping silently.
export const FORCED_FINAL_NOTE = 'The step budget is used up. Answer now from what you have; say plainly what is not done.';
// One repair request for a reply the JSON protocol could not read; after it, the text is taken as the answer.
export const REACT_REPAIR_NOTE = 'Your last reply was not a readable JSON decision. Reply again with ONE JSON object only: {"thought": "...", "action": {"tool": "name", "args": {...}}} or {"thought": "...", "final": "the answer"}. No code fences, no other text.';

// Going in circles: this many calls were refused as repeats ("not run again") since anything last changed, so more
// steps would only go round again and the turn ends with an answer.
export const STUCK_AFTER = 5;
export const STUCK_FINAL_NOTE = 'You keep making the same calls and they change nothing, so no more tools run in this turn. Answer now from what you have: say plainly what is done and what is not done.';

// Added to either note for a model on the JSON protocol: without it, it answers with one more action.
export const REACT_FINAL_FORM = ' Use this form: {"thought": "...", "final": "your answer"}. An "action" is not run any more.';

// What the turn's log says about files, for that last answer: small models claim an edit that never went through.
// '' when nothing was to be changed.
const FILE_WRITES = new Set(['write_file', 'edit_file', 'multi_edit', 'apply_patch', 'notebook_edit', 'move_file', 'copy_file', 'delete_file', 'rename_symbol', 'edit_document']);
export function fileOutcome(log) {
  const changed = new Set(); const failed = new Set();
  for (const c of log || []) {
    if (c.harness || c.pending || !FILE_WRITES.has(c.name) || onlyReads(c.name, c.args)) continue;
    const p = String(c.args?.path || '').replace(/\\/g, '/').replace(/^\.\//, '') || 'a file';
    (c.ok === false ? failed : changed).add(p);
  }
  const never = [...failed].filter((p) => ![...changed].some((x) => x === p || x.endsWith(`/${p}`) || p.endsWith(`/${x}`)));
  return { changed: [...changed], never };
}
export function finalFacts(log) {
  const { changed, never } = fileOutcome(log);
  if (!changed.length && !never.length) return '';
  return ` Facts from the tool log: files changed: ${changed.join(', ') || 'none'}.${never.length ? ` Every change to ${never.join(', ')} failed, so it is as it was before.` : ''} Claim nothing else as done.`;
}

const clip = (t, n) => (String(t).length > n ? `${String(t).slice(0, n)}…` : String(t));
const oneLine = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const withMs = (e, ms) => (typeof ms === 'number' && ms >= 0 ? { ...e, ms } : e);

// ---------------------------------------------------------------- the trace
// A turn's events from the chat's own messages. App shape: assistant { content, reasoning, toolCalls: [{ id, name,
// args, harness? }], nudge?, ship?, team?, error?, forcedFinal?, ms? }, tool { toolCallId, toolName, content, ok,
// skipped?, ms? }, event { kind, content, summary }. CLI wire shape (tool_calls / tool_call_id / tool_name) is
// converted first (wireToApp); durations ride along as ms when the host recorded them, and are left out otherwise.
// from / to: message indices or ids delimiting the turn (default: after the last user message, to the end).
const isWire = (msgs) => (msgs || []).some((m) => m && (m.tool_calls || m.tool_call_id || m.tool_name));
const msgText = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (p?.type === 'text' ? p.text : '')).join('\n') : String(c ?? ''));

// CLI wire messages -> the app shape traceOf reads. metaOf(m) may return { name, args, ok, ms } the CLI keeps off the
// wire (its toolMeta WeakMap and reply durations); without it, ok is read from the result's own words.
const STEER_HEADS = /^\[(?:New message from the user, sent while you worked|Mid-turn steering from the user|More context from the user)[^\]]*\]:\n?/gm; // public/steering.js steerNote
const STEER_HEAD = new RegExp(STEER_HEADS.source);
export function wireToApp(messages, metaOf = () => null) {
  const out = [];
  const byId = new Map();
  const byName = [];
  for (const m of messages || []) {
    if (!m) continue;
    const meta = metaOf(m) || {};
    if (m.role === 'assistant') {
      const calls = (m.tool_calls || []).map((tc, i) => {
        let args = tc.function?.arguments ?? tc.args ?? {};
        if (typeof args === 'string') args = parseLooseJson(args) ?? { _raw: args };
        const c = { id: tc.id || `w${out.length}.${i}`, name: tc.function?.name || tc.name || '', args: args && typeof args === 'object' && !Array.isArray(args) ? args : {} };
        byId.set(c.id, c); byName.push(c);
        return c;
      });
      const a = { role: 'assistant', content: msgText(m.content), reasoning: meta.reasoning || m.reasoning || '', toolCalls: calls, ts: m.ts };
      if (m.error) a.error = m.error;
      if (m.forcedFinal || meta.forced) a.forcedFinal = true;
      out.push(withMs(a, meta.ms ?? m.ms));
    } else if (m.role === 'tool') {
      let call = m.tool_call_id ? byId.get(m.tool_call_id) : null;
      if (!call && m.tool_name) { const i = byName.findIndex((c) => c.name === m.tool_name); if (i >= 0) call = byName.splice(i, 1)[0]; }
      const content = msgText(m.content);
      const ok = meta.ok != null ? meta.ok : !/^(Error|Denied|Not run|SYSTEM:|Repeated tool call)/.test(content);
      const t = { role: 'tool', toolCallId: call?.id || m.tool_call_id || '', toolName: meta.name || call?.name || m.tool_name || '', content, ok, ts: m.ts };
      out.push(withMs(t, meta.ms ?? m.ms));
    } else if (m.role === 'user') {
      // The CLI sends the harness's own notes and what the user wrote meanwhile as user messages: they are steps of the
      // turn, not the start of a new one.
      const text = msgText(m.content); const steer = STEER_HEAD.exec(text);
      if (steer) out.push({ role: 'event', kind: 'steer', content: text.replace(STEER_HEADS, '').trim(), ts: m.ts });
      else if (m.harness) out.push({ role: 'event', kind: 'harness', content: text, ts: m.ts });
      else out.push({ role: 'user', content: text, ts: m.ts });
    } else if (m.role === 'event') {
      out.push(m);
    }
  }
  return out;
}

// The sites a web call used, for the trace (nothing for any other tool).
const webSites = (name, args, text) => {
  if (!LINE_TOOLS.has(name)) return {};
  const sites = name === 'web_search' ? sitesIn(text) : pageRead(args?.url, text);
  return sites.length ? { sites } : {};
};
const obsText = (r) => clip(String(r.content ?? '').trim().split('\n')[0], 600);

// A thought's event -> all of it, with its lines: the events keep it short and on one line (they are copied and saved).
export const wholeThought = new WeakMap();
export function traceOf(messages, { from, to, task } = {}) {
  const msgs = isWire(messages) ? wireToApp(messages) : (messages || []);
  let start = 0;
  if (typeof from === 'number') start = from;
  else if (typeof from === 'string') { const i = msgs.findIndex((m) => m.id === from); start = i >= 0 ? i : 0; }
  else { const i = msgs.map((m) => m.role).lastIndexOf('user'); start = i >= 0 ? i + 1 : 0; }
  let end = msgs.length;
  if (typeof to === 'number') end = to;
  else if (typeof to === 'string') { const i = msgs.findIndex((m) => m.id === to); end = i >= 0 ? i + 1 : msgs.length; }
  const turn = msgs.slice(Math.max(0, start), Math.max(0, end));
  const results = new Map(turn.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]));
  const events = [];
  let seq = 0; let step = 0;
  const push = (e, whole = '') => { events.push({ seq: ++seq, step, ...e }); if (whole) wholeThought.set(events.at(-1), whole); };
  const all = (...t) => t.map((x) => String(x || '').trim()).filter(Boolean).join('\n\n');
  for (const m of turn) {
    if (m.role === 'assistant') {
      const harness = m.nudge || m.ship || m.team || (m.toolCalls || []).some((c) => c.harness);
      if (harness) { // a harness note (a check, a teammate's message, search results): its text is in the tool result
        const note = (m.toolCalls || []).map((c) => results.get(c.id)?.content).filter(Boolean).join('\n');
        // (A message sent meanwhile is a line of its own, from its event.)
        if (note && !/^\[(?:Mid-turn steering|New message from the user, sent while you worked)/.test(note)) push({ kind: 'note', text: clip(oneLine(note), 600), auto: true, at: m.ts });
        continue;
      }
      step++;
      const reason = oneLine(m.reasoning);
      if (m.error) { push(withMs({ kind: 'error', text: String(m.error), ok: false, at: m.ts }, m.ms)); continue; }
      if (m.toolCalls?.length) {
        const thought = [reason, String(m.content || '').trim()].filter(Boolean).join('\n');
        if (thought) push(withMs({ kind: 'thought', text: clip(thought, 600), at: m.ts }, m.ms), all(m.reasoning, m.content));
        for (const c of m.toolCalls) {
          push({ kind: 'action', tool: c.name, args: c.args || {}, text: '', at: m.ts });
          const r = results.get(c.id);
          if (r) push(withMs({ kind: 'observation', tool: c.name, text: obsText(r), ok: r.ok !== false, at: r.ts, ...(r.skipped ? { skipped: true } : {}), ...webSites(c.name, c.args, r.content) }, r.ms));
        }
      } else {
        if (reason) push({ kind: 'thought', text: clip(reason, 600), at: m.ts }, all(m.reasoning));
        if (String(m.content || '').trim() || m.forcedFinal) push(withMs({ kind: 'final', text: String(m.content || ''), at: m.ts, ...(m.forcedFinal ? { forced: true } : {}) }, m.ms));
      }
    } else if (m.role === 'event') {
      const text = m.content || m.summary || '';
      if (text && m.kind === 'steer') push({ kind: 'user', text: clip(oneLine(text), 600), at: m.ts });
      else if (text) push({ kind: 'note', text: clip(oneLine(text), 600), auto: true, at: m.ts, ...(m.kind ? { event: m.kind } : {}), ...(m.ok === false ? { ok: false } : {}), ...(m.kind === 'search' ? webSites('web_search', {}, m.summary) : m.kind === 'fetch' ? webSites('web_fetch', { url: m.url }, m.summary) : {}) });
    } else if (m.role === 'tool' && !turn.some((a) => (a.toolCalls || []).some((c) => c.id === m.toolCallId))) {
      push(withMs({ kind: 'observation', tool: m.toolName, text: obsText(m), ok: m.ok !== false, at: m.ts }, m.ms)); // an orphan result
    }
  }
  return events;
}

// { steps, actions, failed, ms, status }. ms: the sum of the durations recorded, else the span of the timestamps.
// status: finished (a final answer), out of steps (a forced final), running (a call with no result yet), error, stopped.
export function traceSummary(events) {
  const ev = events || [];
  const steps = new Set(ev.filter((e) => ['thought', 'action', 'final', 'error'].includes(e.kind)).map((e) => e.step)).size;
  const actions = ev.filter((e) => e.kind === 'action').length;
  const obs = ev.filter((e) => e.kind === 'observation').length;
  const failed = ev.filter((e) => e.kind === 'observation' && e.ok === false).length;
  const known = ev.reduce((a, e) => a + (typeof e.ms === 'number' ? e.ms : 0), 0);
  const ats = ev.map((e) => e.at).filter((t) => typeof t === 'number');
  const ms = known > 0 ? known : (ats.length ? Math.max(...ats) - Math.min(...ats) : 0);
  const final = ev.findLast((e) => e.kind === 'final'); // (a check can send the model back to work after its first answer)
  const error = ev.find((e) => e.kind === 'error');
  const status = final ? (final.forced ? 'out of steps' : 'finished') : actions > obs ? 'running' : error ? 'error' : 'stopped';
  return { steps, actions, failed, ms, status };
}

const fmtMs = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : ms >= 10 ? `${Math.round(ms)}ms` : `${Number(ms.toFixed(2))}ms`);

// The readable rendering: a header per step, then think / act / obs / DONE / note / ERR lines, and the summary.
// ANSI colours only when asked (color: true); width is the line width (default 80).
export function renderTrace(events, { color = false, width = 80 } = {}) {
  const ev = events || [];
  const C = color
    ? { dim: '\x1b[2m', reset: '\x1b[0m', think: '\x1b[38;2;244;103;138m', act: '\x1b[33m', ok: '\x1b[32m', bad: '\x1b[31m', bold: '\x1b[1m', note: '\x1b[2m' } // (the app's own pink; no blue or purple)
    : { dim: '', reset: '', think: '', act: '', ok: '', bad: '', bold: '', note: '' };
  const w = Math.max(40, Number(width) || 80);
  const lines = [];
  let lastStep = 0;
  const body = (label, col, text) => {
    const avail = Math.max(20, w - 8);
    const out = [];
    for (const raw of String(text ?? '').split('\n')) {
      let cur = '';
      for (const word of raw.split(/\s+/)) {
        if (!word) continue;
        if (cur && (cur.length + 1 + word.length) > avail) { out.push(cur); cur = word; }
        else cur = cur ? `${cur} ${word}` : word;
        while (cur.length > avail) { out.push(cur.slice(0, avail)); cur = cur.slice(avail); }
      }
      out.push(cur);
    }
    if (!out.length) out.push('');
    out.forEach((l, i) => lines.push(i === 0 ? `${col}${label}${C.reset} │ ${l}` : `      │ ${l}`));
  };
  for (const e of ev) {
    if (e.step !== lastStep && ['thought', 'action', 'final', 'error'].includes(e.kind)) {
      lastStep = e.step;
      const head = `── step ${e.step} `;
      lines.push(`${C.dim}${head}${'─'.repeat(Math.max(0, w - head.length))}${C.reset}`);
    }
    if (e.kind === 'thought') body('think', C.think, e.text);
    else if (e.kind === 'action') body('act  ', C.act, `${e.tool} ${JSON.stringify(e.args || {})}`);
    else if (e.kind === 'observation') body('obs  ', e.ok === false ? C.bad : C.ok, `${e.text}${typeof e.ms === 'number' ? `  (${fmtMs(e.ms)})` : ''}`);
    else if (e.kind === 'final') body('DONE ', C.bold + C.ok, e.text);
    else if (e.kind === 'error') body('ERR  ', C.bad, e.text);
    else if (e.kind === 'user') body('you  ', C.bold, e.text);
    else body('note ', C.note, e.text);
  }
  const s = traceSummary(ev);
  lines.push(`${C.dim}status=${s.status}  steps=${s.steps}  elapsed=${fmtMs(s.ms)}${C.reset}`);
  return lines.join('\n');
}

// JSONL export: the first line the task and meta, then one event per line.
export function traceJsonl(task, events, meta = {}) {
  return [JSON.stringify({ type: 'trace', task: String(task || ''), ...meta }), ...(events || []).map((e) => JSON.stringify(e))].join('\n') + '\n';
}

// ---------------------------------------------------------------- the JSON decision protocol (no native tools)
const defOf = (t) => (t.function ? { name: t.function.name, description: t.function.description, parameters: t.function.parameters } : { name: t.name, description: t.description, parameters: t.parameters });

// One-line signature from a tool's JSON schema: name(required: type, optional?: type): a short description.
export function toolSignature(tool) {
  const d = defOf(tool);
  const props = d.parameters?.properties || {};
  const req = new Set(d.parameters?.required || []);
  const args = Object.entries(props).map(([k, v]) => `${k}${req.has(k) ? '' : '?'}: ${v.enum ? v.enum.join('|') : v.type || 'any'}`).join(', ');
  const desc = oneLine(d.description);
  return `${d.name}(${args})${desc ? `: ${clip(desc, 90)}` : ''}`;
}

// The compact prompt section for a model that cannot call tools natively: the tool list, the JSON decision format,
// and the rules (one action per turn, never invent observations, change the call on an error, stop when supported).
export function reactSystem(tools) {
  const list = (tools || []).map((t) => `- ${toolSignature(t)}`).join('\n');
  return `TOOLS you can call (you have no native tool calling; call them by writing one JSON decision):
${list || '(none)'}

Reply with ONE JSON object and nothing else:
{"thought": "what the last result showed and what this step is for", "action": {"tool": "name", "args": { ... }}}
or, when the observations support the answer:
{"thought": "...", "final": "the answer for the user"}

Rules: one action per reply. Never write an Observation yourself: the harness runs the tool and gives you the real result. On an error, change the call (read the file, fix the arguments) instead of repeating it. Stop with a final when the observations support the answer. Plain JSON, no code fences.`;
}

// Earlier tool calls and results as plain Thought / Action / Observation text for the request: such a model must not
// get role "tool" messages or a tools array. System and user messages stay; an answer stays as it is.
export function reactMessages(messages) {
  const out = [];
  for (const m of messages || []) {
    if (m.role === 'tool') {
      out.push({ role: 'user', content: `Observation: ${msgText(m.content)}` });
    } else if (m.role === 'assistant' && (m.tool_calls?.length || m.toolCalls?.length)) {
      const calls = m.tool_calls || (m.toolCalls || []).map((c) => ({ id: c.id, function: { name: c.name, arguments: c.args || {} } }));
      const lines = [];
      const thought = oneLine(m.reasoning || m.content);
      if (thought) lines.push(`Thought: ${thought}`);
      for (const tc of calls) {
        let args = tc.function?.arguments ?? tc.args ?? {};
        if (typeof args === 'string') args = parseLooseJson(args) ?? args;
        lines.push(`Action: ${tc.function?.name || tc.name}`);
        lines.push(`Action Input: ${JSON.stringify(args && typeof args === 'object' ? args : {})}`);
      }
      out.push({ role: 'assistant', content: lines.join('\n') });
    } else {
      out.push(m);
    }
  }
  return out;
}

// A reply as a decision: { thought, calls: [{ name, args }], final } or { problem }. Tolerant of code fences, prose
// around the JSON, several objects (the first wins), a missing thought, the classic Thought: / Action: / Action
// Input: / Final Answer: lines, and an invented Observation: (cut there). Reuses the JSON repair in toolrepair.js.
export function parseReact(text, toolNames = []) {
  let t = String(text || '').trim();
  if (!t) return { problem: 'empty reply' };
  const obs = t.search(/(?:^|\n)\s*Observation\s*:/i);
  if (obs >= 0) t = t.slice(0, obs).trim(); // an observation the model made up: the real one comes from the harness
  t = t.replace(/^```[a-z]*\s*/i, '').replace(/\s*```\s*$/, '').trim();
  // Another harness's name for a tool (bash, read) is mapped like everywhere else (public/toolrepair.js). A name nobody
  // knows is a problem once; after that the call goes through as it is, and the model gets the error as its result.
  const known = (name) => { const k = String(name).toLowerCase().replace(/[\s-]+/g, '_'); return !toolNames.length || toolNames.includes(name) || (Object.hasOwn(TOOL_ALIASES, k) && toolNames.includes(TOOL_ALIASES[k])); };
  const thoughtOf = (s) => (/(?:^|\n)\s*Thought\s*:\s*([^\n]*)/i.exec(s)?.[1] || '').trim();
  const finalM = /(?:^|\n)\s*Final Answer\s*:\s*([\s\S]*)$/i.exec(t);
  if (finalM) return { thought: thoughtOf(t), calls: [], final: finalM[1].trim() };
  const actionM = /(?:^|\n)\s*Action\s*:\s*([^\n]+?)\s*\n\s*Action Input\s*:\s*([\s\S]*?)(?=\n\s*(?:Thought|Action|Observation|Final Answer)\s*:|$)/i.exec(t);
  if (actionM) {
    const name = actionM[1].trim();
    const args = parseLooseJson(actionM[2].trim());
    return { ...(known(name) ? {} : { problem: `unknown tool "${name}"` }), thought: thoughtOf(t), calls: [{ name, args: args && typeof args === 'object' && !Array.isArray(args) ? args : {} }], final: null };
  }
  const i = t.indexOf('{');
  if (i >= 0) {
    const j = parseLooseJson(t.slice(i));
    if (j && typeof j === 'object' && !Array.isArray(j)) {
      const thought = String(j.thought ?? j.thinking ?? '').trim();
      if (j.final != null && typeof j.final !== 'object') return { thought, calls: [], final: String(j.final) };
      const act = j.action || (j.tool ? { tool: j.tool, args: j.args ?? j.arguments ?? j.input } : null);
      if (act && (act.tool || act.name)) {
        const name = act.tool || act.name;
        let args = act.args ?? act.arguments ?? act.input ?? {};
        if (typeof args === 'string') args = parseLooseJson(args) ?? {};
        return { ...(known(name) ? {} : { problem: `unknown tool "${name}"` }), thought, calls: [{ name, args: args && typeof args === 'object' && !Array.isArray(args) ? args : {} }], final: null };
      }
      if (thought) return { problem: 'decision has no action or final' };
    }
    if (/["']?(thought|action|final|tool)["']?\s*:/.test(t)) return { problem: 'unreadable JSON decision' };
  }
  return { thought: '', calls: [], final: t }; // plain prose: the answer
}

// What can be shown while a decision streams, so the person never sees raw JSON: the thought so far, or the final
// answer once it appears. Partial strings are unescaped as they come.
export function reactStreamView(textSoFar) {
  const t = String(textSoFar || '');
  const unesc = (s) => { try { return JSON.parse(`"${s}"`); } catch { return s.replace(/\\([nrt"\\])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\' }[c])); } };
  const partial = (key) => { const m = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`).exec(t); return m ? unesc(m[1]) : null; };
  const fin = partial('final');
  const thought = partial('thought') ?? partial('thinking');
  if (fin != null) return { thought: thought || '', final: fin };
  if (thought != null) return { thought, final: '' };
  const fm = /(?:^|\n)\s*Final Answer\s*:\s*([\s\S]*)$/i.exec(t);
  if (fm) return { thought: '', final: fm[1] };
  const tm = /(?:^|\n)\s*Thought\s*:\s*([^\n]*)/i.exec(t);
  if (tm) return { thought: tm[1], final: '' };
  if (!/^\s*[{[]/.test(t) && !/["']?(thought|action|final|tool)["']?\s*:/.test(t)) return { thought: '', final: t }; // plain prose answer
  return { thought: '', final: '' };
}

// ---------------------------------------------------------------- the cheap critic (no model call)
// At most 3 times a turn and at least 6 steps apart (state keeps reflectCount and lastReflectStep; the loop passes
// its turn object, which has step and asked). Covers what steer.js, failStreakNote and repeatSeen do not: the last
// two calls both failing, the same read tool again and again with nothing new, and many reads with no change although
// the user asked for one. Returns a quiet nudge, or ''.
// How many calls at the end of the turn's log were the same one again (toolrepair.js repeatSeen says so in the result;
// sleep_timer never gets that note: calling it again is how it waits).
const AGAIN = /^(?:\(You made exactly this call again|Repeated tool call:)/;
export function repeatsAtEnd(log) {
  const calls = (log || []).filter((c) => !c.harness && !c.pending);
  let n = 0;
  while (n < calls.length && AGAIN.test(String(calls[calls.length - 1 - n].content ?? ''))) n++;
  return n;
}
// How many calls were not run because they only repeated an earlier one (toolrepair.js repeatNote, sameAttemptNote and
// repeatSeen), or that ran again and printed the same, counted back to the last call that can have changed something.
// clears: the names of those tools. Looking at a background task again (manage_task) is waiting, not a circle.
const printed = (c) => String(c?.content ?? '').replace(/^\(You made exactly this call again[^)]*\)\s*/, '').replace(/\d+(?:\.\d+)*/g, '#').trim(); // (times and counts differ from run to run)
const sameOutputAgain = (c, before) => /^\(You made exactly this call again/.test(String(c.content ?? '')) && before?.name === c.name && printed(before) === printed(c);
const REFUSED = /^(?:Repeated tool call:|SYSTEM: You called the identical command|SYSTEM: This is the same attempt)/;
export function refusedSinceChange(log, clears) {
  const calls = (log || []).filter((c) => !c.harness && !c.pending);
  let n = 0;
  for (let i = calls.length - 1; i >= 0; i--) {
    const c = calls[i];
    if (REFUSED.test(String(c.content ?? '')) || (c.name === 'run_command' && sameOutputAgain(c, calls[i - 1]))) n++;
    else if (c.ok !== false && (c.name === 'sleep_timer' || clears.has(c.name))) break;
  }
  return n;
}
const READ_AGAIN = new Set(['read_file', 'list_dir', 'search_files', 'find_files', 'web_search', 'web_fetch']);
const CHANGE_ASKED = /\b(write|create|make|build|edit|change|fix|add|implement|rename|refactor|update|modify|delete|remove)\b/i;
export function reflectNote(events, state) {
  state.reflectCount ||= 0;
  if (state.reflectCount >= 3) return '';
  const step = state.step || 0;
  if (state.lastReflectStep != null && step - state.lastReflectStep < 6) return '';
  const ev = events || [];
  const acts = ev.filter((e) => e.kind === 'action');
  const obs = ev.filter((e) => e.kind === 'observation');
  if (!acts.length) return '';
  let note = '';
  const last2 = obs.slice(-2);
  if (last2.length === 2 && last2.every((o) => o.ok === false)) {
    note = 'SYSTEM: Your last two tool calls both failed. Read the errors above, inspect the file or folder involved (read_file / list_dir), and change your approach instead of trying the same kind of call again.';
    if (last2.some((o) => ['edit_file', 'multi_edit'].includes(o.tool))) note += ' For an edit: old_string is text that is in the file now, copied from read_file, not the text you want. To add lines, use one existing line as old_string, and that same line plus the new lines as new_string.';
  }
  const again = repeatsAtEnd(obs.map((e) => ({ content: e.text })));
  if (!note && again >= 2) {
    note = `SYSTEM: You made the same ${acts.at(-1).tool} call ${again + 1} times and it changes nothing: that step is done. Do the next step that is still missing with a different tool, or finish with your answer.`;
  }
  if (!note) {
    const recent = acts.slice(-5);
    if (recent.length >= 4 && recent.every((a) => a.tool === recent[0].tool) && READ_AGAIN.has(recent[0].tool)) {
      note = `SYSTEM: You have called ${recent[0].tool} ${recent.length} times in a row without moving on. Use what those results already show, take a different step, or finish if you have what you need.`;
    }
  }
  if (!note) {
    const reads = acts.filter((a) => ['read_file', 'list_dir', 'search_files', 'find_files'].includes(a.tool)).length;
    const writes = acts.filter((a) => ['write_file', 'edit_file', 'multi_edit', 'apply_patch'].includes(a.tool)).length;
    const asked = String(state.asked || '');
    if (reads >= 6 && writes === 0 && (CHANGE_ASKED.test(asked) || CHANGE_ASKED.test(intentText(asked)))) {
      note = 'SYSTEM: You have read many files but changed none, and the user asked for a change. Make the edit now with write_file or edit_file, then check it; do not keep reading.';
    }
  }
  if (!note) return '';
  state.reflectCount++;
  state.lastReflectStep = step;
  return note;
}

// The turn log (public/turnloop.js) as action / observation events, for reflectNote inside the loop.
export function logEvents(log) {
  const out = [];
  for (const c of log || []) {
    if (c.harness || c.pending) continue;
    out.push({ kind: 'action', tool: c.name, args: c.args || {} });
    out.push({ kind: 'observation', tool: c.name, ok: c.ok !== false, text: String(c.content ?? '') });
  }
  return out;
}
