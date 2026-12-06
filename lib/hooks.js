// Hooks: your own commands (or web addresses) that run at points in the agent's work, for every AI in the app and
// the CLI. They can stop something (a tool call, a message), or hand the AI a note.
//
// Where they are set (JSON):   ~/.comedy/hooks.json          yours, for every project
//                              <project>/.comedy/hooks.json  the project's: they run only after you allow them in
//                                                            Customizations → Rules (a changed file asks again)
// {
//   "hooks": {
//     "PreToolUse":       [{ "matcher": "run_command|write_file", "command": "node .comedy/check.js", "timeout": 30 }],
//     "PostToolUse":      [{ "matcher": "edit_file", "command": "npx prettier --write \"$env:COMEDY_FILE\"" }],
//     "UserPromptSubmit": [{ "command": "node .comedy/context.js" }],
//     "SessionStart":     [{ "command": "git log --oneline -5" }],
//     "Stop":             [{ "url": "http://localhost:9000/done" }],
//     "PreCompact":       [{ "command": "echo compacting >> .comedy/log.txt" }]
//   }
// }
// A hook gets the event as JSON on its standard input (or as the body of a POST to "url"): event, session_id,
// workspace, and tool_name / tool_input / tool_output / prompt as they apply. COMEDY_EVENT, COMEDY_TOOL and
// COMEDY_FILE are set for commands too.
// What it can answer:
//   exit code 2                    stop it (PreToolUse: the tool does not run; UserPromptSubmit: the message is
//                                  not sent); what it printed on stderr says why
//   JSON on stdout (exit 0):       { "decision": "block" | "allow" | "ask", "reason": "...", "additionalContext": "..." }
//   plain text on stdout (exit 0): a note for the AI (UserPromptSubmit, SessionStart, PostToolUse)
// Hooks written for Claude Code answer in its shape, which is read the same way: its hookSpecificOutput
// (permissionDecision, permissionDecisionReason, updatedInput, additionalContext, updatedToolOutput), its older
// "decision": "approve" | "block", and "continue": false with "stopReason". Its tool names in a matcher mean the
// tools here: Bash is run_command, Read is read_file, Write is write_file, Edit is edit_file, Grep is search_files,
// and mcp__github__list_issues is mcp_github_list_issues.
// "matcher" is a regular expression for the tool name (PreToolUse, PostToolUse…); without one, every tool.
//
// The events: SessionStart, SessionEnd, UserPromptSubmit, PreToolUse, PostToolUse, PostToolUseFailure, PostToolBatch,
// PermissionRequest (can answer allow or deny for the user), PermissionDenied, Notification, Stop (block = keep
// working, with the reason as the next instruction), StopFailure, SubagentStart, SubagentStop, PreCompact,
// PostCompact, WorktreeCreate, WorktreeRemove, FileChanged (paths a hook asked to watch), CwdChanged, TaskCreated,
// TaskCompleted.
// The kinds of hook, besides "command" and "url":
//   { "prompt": "Is this command safe for a school laptop?", "model": "ollama:gemma4:e4b" }  a model answers with
//        the same JSON a command would print (decision, reason, additionalContext); the model defaults to the last one used
//   { "agent": "Check that the tests still pass" }   a helper agent runs it (read-only, no window) and its report is a note
//   { "mcp": "github/list_issues", "args": { … } }   an MCP tool's answer is a note (or the JSON a command would print)
// More answers in the JSON: "updatedInput" (PreToolUse: the tool runs with these arguments instead),
// "updatedToolOutput" (PostToolUse: the AI sees this instead of the tool's output), "watchPaths" (files or folders;
// a change runs the FileChanged hooks).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const HOOK_EVENTS = ['SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PostToolBatch', 'PermissionRequest', 'PermissionDenied',
  'Notification', 'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop', 'PreCompact', 'PostCompact', 'WorktreeCreate', 'WorktreeRemove', 'FileChanged', 'CwdChanged', 'TaskCreated', 'TaskCompleted', 'Elicitation', 'ElicitationResult'];
const KINDS = ['command', 'url', 'prompt', 'agent', 'mcp'];
const MAX_OUT = 20000;

function readConfig(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const j = JSON.parse(raw);
    return { raw, hooks: j?.hooks && typeof j.hooks === 'object' ? j.hooks : {} };
  } catch { return null; }
}
const keyOf = (file, raw) => `${path.resolve(file).toLowerCase()}#${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12)}`;

// Every hook for a working folder: [{ event, matcher, command, url, timeout, source: 'user'|'project', file, key, trusted }]
// managedFile: your organization's hooks.json (always run); managedOnly: only those run.
// extra: more hooks files [{ file, source }] (a guide's hooks.json while it is in use: 'skill' runs like yours,
// 'project' waits for your OK like the project's).
export function listHooks(ws, { trusted = [], home = os.homedir(), managedFile = '', managedOnly = false, extra = [], workspaceTrusted = true } = {}) {
  const out = [];
  // root: a plugin's folder, for ${COMEDY_PLUGIN_ROOT} / ${CLAUDE_PLUGIN_ROOT} in its commands.
  const add = (file, source, root = '') => {
    const c = readConfig(file);
    const fill = (v) => (root && typeof v === 'string' ? v.replace(/\$\{(COMEDY|CLAUDE)_PLUGIN_ROOT\}/g, () => root) : v);
    if (!c) return;
    const key = keyOf(file, c.raw);
    const ok = source === 'user' || source === 'managed' || source === 'skill' || (workspaceTrusted && trusted.includes(key));
    for (const ev of HOOK_EVENTS) {
      // Claude Code's files group them under a matcher: { "matcher": "Bash", "hooks": [{ "type": "command", "command": … }] }.
      const flat = (Array.isArray(c.hooks[ev]) ? c.hooks[ev] : []).flatMap((g) => (g && Array.isArray(g.hooks) ? g.hooks.map((x) => (x && typeof x === 'object' ? { ...x, matcher: typeof x.matcher === 'string' ? x.matcher : g.matcher } : x)) : [g]));
      for (const h of flat) {
        const kind = h && KINDS.find((k) => typeof h[k] === 'string' && h[k].trim());
        if (!kind) continue;
        out.push({ event: ev, matcher: typeof h.matcher === 'string' ? h.matcher : '', kind, command: typeof h.command === 'string' ? fill(h.command) : '', url: typeof h.url === 'string' ? h.url : '',
          prompt: typeof h.prompt === 'string' ? h.prompt : '', agent: typeof h.agent === 'string' ? h.agent : '', mcp: typeof h.mcp === 'string' ? h.mcp : '',
          args: h.args && typeof h.args === 'object' ? h.args : {}, model: typeof h.model === 'string' ? h.model : '',
          timeout: Math.min(Math.max(Number(h.timeout) || (kind === 'agent' ? 300 : kind === 'prompt' ? 90 : 30), 1), 900), source, file, key, trusted: ok });
      }
    }
  };
  if (managedFile) add(managedFile, 'managed');
  if (managedOnly) return out;
  add(path.join(home, '.comedy', 'hooks.json'), 'user');
  if (workspaceTrusted && ws && fs.existsSync(ws)) add(path.join(path.resolve(ws), '.comedy', 'hooks.json'), 'project');
  for (const x of extra) if (x?.file) add(x.file, x.source === 'skill' ? 'skill' : 'project', x.root || '');
  return out;
}

// Claude Code's tool names mean the tools here, so a hooks.json written for it matches too. Edit covers the three
// ways a file is changed here; Glob and LS both list and search, as they did there.
const CLAUDE_TOOLS = {
  Bash: 'run_command', PowerShell: 'run_command', Read: 'read_file', Write: 'write_file',
  Edit: 'edit_file|multi_edit|apply_patch', MultiEdit: 'edit_file|multi_edit|apply_patch',
  NotebookEdit: 'notebook_edit', Grep: 'search_files', Glob: 'list_dir|search_files', LS: 'list_dir|search_files',
  WebFetch: 'web_fetch', WebSearch: 'web_search', Task: 'delegate_task', Agent: 'delegate_task',
  TodoWrite: 'todo_write', AskUserQuestion: 'ask_user', ToolSearch: 'find_tool', Skill: 'find_guide',
  LSP: 'lsp', Monitor: 'monitor', EnterWorktree: 'enter_worktree', ExitWorktree: 'exit_worktree',
  EnterPlanMode: 'enter_plan_mode', ExitPlanMode: 'exit_plan_mode', SendMessage: 'send_message',
  CronCreate: 'cron_create', CronList: 'cron_list', CronDelete: 'cron_delete',
  ScheduleWakeup: 'schedule_wakeup', ListAgents: 'list_agents', PushNotification: 'push_notification',
  SendUserFile: 'present_files', ListMcpResourcesTool: 'mcp_resources', ReadMcpResourceTool: 'mcp_resources',
};
// `mcp__github__list_issues` is `mcp_github_list_issues` here.
function claudeMatcher(matcher) {
  let m = String(matcher).replace(/mcp__([A-Za-z0-9_-]+?)__([A-Za-z0-9_*-]*)/g, (_, server, tool) => `mcp_${server.replace(/-/g, '_')}_${tool.replace(/-/g, '_')}`);
  for (const [name, ours] of Object.entries(CLAUDE_TOOLS)) m = m.replace(new RegExp(`\\b${name}\\b`, 'gi'), ours);
  return m;
}

function matches(h, toolName) {
  if (!h.matcher) return true; // no matcher: every tool, and the events that have no tool
  if (!toolName) return false;
  const matcher = claudeMatcher(h.matcher);
  try { return new RegExp(`^(?:${matcher})$`, 'i').test(toolName); } catch { return matcher === toolName; }
}

function runCommand(h, input, ws, shellFor) {
  return new Promise((resolve) => {
    const [cmd, args] = shellFor(h.command);
    const env = { ...process.env, COMEDY_EVENT: input.event, COMEDY_TOOL: input.tool_name || '', COMEDY_FILE: String(input.tool_input?.path || ''), COMEDY_WORKSPACE: ws || '' };
    let child;
    try { child = spawn(cmd, args, { cwd: ws && fs.existsSync(ws) ? ws : os.homedir(), windowsHide: true, env }); } catch (e) { resolve({ code: -1, out: '', err: e.message }); return; }
    let out = ''; let err = ''; let done = false;
    const finish = (r) => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } finish({ code: -1, out, err: `${err}\n(timed out after ${h.timeout}s)` }); }, h.timeout * 1000);
    child.stdout.on('data', (d) => { if (out.length < MAX_OUT) out += d; });
    child.stderr.on('data', (d) => { if (err.length < MAX_OUT) err += d; });
    child.on('error', (e) => finish({ code: -1, out, err: e.message }));
    child.on('close', (code) => finish({ code, out, err }));
    try { child.stdin.end(JSON.stringify(input)); } catch { /* it does not read stdin */ }
  });
}
async function runUrl(h, input) {
  try {
    const r = await fetch(h.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), signal: AbortSignal.timeout(h.timeout * 1000) });
    const text = (await r.text()).slice(0, MAX_OUT);
    return { code: r.ok ? 0 : r.status === 403 || r.status === 409 ? 2 : -1, out: r.ok ? text : '', err: r.ok ? '' : text || `HTTP ${r.status}` };
  } catch (e) { return { code: -1, out: '', err: e.message }; }
}

// A prompt hook: a model reads the event and answers like a command would.
async function runPrompt(h, input, llm) {
  if (!llm) return { code: -1, out: '', err: 'prompt hooks need a model, and none is set up' };
  try {
    const text = await llm(h.model, [
      { role: 'system', content: 'You are a hook in an AI coding harness: you read one event and answer with JSON only: {"decision": "allow" | "block" | "ask" | "", "reason": "...", "additionalContext": "..."}. Leave decision empty when you have nothing to decide; additionalContext is a note for the AI.' },
      { role: 'user', content: `${h.prompt}\n\nThe event:\n${JSON.stringify(input).slice(0, 12000)}` },
    ], { json: true, timeout: h.timeout * 1000 });
    return { code: 0, out: String(text || '').trim(), err: '' };
  } catch (e) { return { code: -1, out: '', err: e.message }; }
}
async function runAgent(h, input, agent) {
  if (!agent) return { code: -1, out: '', err: 'agent hooks need the CLI engine' };
  try { return { code: 0, out: String(await agent(`${h.agent}\n\nThe event that started this (JSON):\n${JSON.stringify(input).slice(0, 8000)}`, h.timeout * 1000) || ''), err: '' }; } catch (e) { return { code: -1, out: '', err: e.message }; }
}
async function runMcp(h, input, mcp) {
  if (!mcp) return { code: -1, out: '', err: 'MCP hooks need the MCP servers' };
  try { return { code: 0, out: String(await mcp(h.mcp, { ...h.args }, input) || ''), err: '' }; } catch (e) { return { code: -1, out: '', err: e.message }; }
}

// Runs the hooks for one event, in order. Returns { decision: 'block'|'allow'|'ask'|'', reason, context, ran, errors,
// updatedInput, updatedOutput, watchPaths }. A hook that fails (any exit code but 0 and 2, or a timeout) does not
// stop anything; its error is reported. helpers: { shellFor, llm(model, messages, opts), agent(prompt, ms), mcp(name, args, input) }
export async function runHooks(event, input, ws, { trusted = [], shellFor, llm, agent, mcp, managedFile = '', managedOnly = false, home = os.homedir(), extra = [], workspaceTrusted = true } = {}) {
  const hooks = listHooks(ws, { trusted, managedFile, managedOnly, home, extra, workspaceTrusted }).filter((h) => h.event === event && h.trusted && matches(h, input.tool_name));
  const res = { decision: '', reason: '', context: [], ran: 0, errors: [], updatedInput: null, updatedOutput: null, watchPaths: [] };
  for (const h of hooks) {
    const ev = { ...input, event };
    const r = h.kind === 'url' ? await runUrl(h, ev) : h.kind === 'prompt' ? await runPrompt(h, ev, llm) : h.kind === 'agent' ? await runAgent(h, ev, agent)
      : h.kind === 'mcp' ? await runMcp(h, ev, mcp) : await runCommand(h, ev, ws, shellFor);
    res.ran++;
    const label = h.command || h.url || (h.prompt && `prompt: ${h.prompt.slice(0, 60)}`) || (h.agent && `agent: ${h.agent.slice(0, 60)}`) || `mcp: ${h.mcp}`;
    if (r.code === 2) { res.decision = 'block'; res.reason = (r.err || r.out || 'a hook stopped it').trim().slice(0, 2000); res.by = label; break; }
    if (r.code !== 0) { res.errors.push(`${label}: ${(r.err || `exit code ${r.code}`).trim().slice(0, 300)}`); continue; }
    const text = String(r.out || '').trim();
    let j = null;
    if (/^\{[\s\S]*\}$/.test(text)) { try { j = JSON.parse(text); } catch { /* plain text */ } }
    if (j) {
      const hso = j.hookSpecificOutput && typeof j.hookSpecificOutput === 'object' ? j.hookSpecificOutput : {};
      const d = String(j.decision || j.permissionDecision || hso.permissionDecision || '').toLowerCase();
      const why = String(j.reason || hso.permissionDecisionReason || '').trim().slice(0, 2000);
      const note = (v) => { if (v) res.context.push(String(v).slice(0, 4000)); };
      note(j.additionalContext); note(hso.additionalContext); note(j.systemMessage);
      if (hso.updatedInput && typeof hso.updatedInput === 'object') res.updatedInput = hso.updatedInput;
      else if (j.updatedInput && typeof j.updatedInput === 'object') res.updatedInput = j.updatedInput;
      const output = hso.updatedToolOutput ?? hso.updatedMCPToolOutput ?? j.updatedToolOutput;
      if (output != null) res.updatedOutput = String(output).slice(0, 200000);
      if (Array.isArray(j.watchPaths)) res.watchPaths.push(...j.watchPaths.map(String).slice(0, 50));
      if (j.continue === false) { res.decision = 'block'; res.reason = String(j.stopReason || why || 'a hook stopped it').slice(0, 2000); res.by = label; break; }
      if (why) res.reason = why;
      if (d === 'block' || d === 'deny') { res.decision = 'block'; res.reason = why || 'a hook stopped it'; res.by = label; break; }
      if ((d === 'allow' || d === 'approve') && !res.decision) res.decision = 'allow';
      if (d === 'ask') res.decision = 'ask';
    } else if (text) res.context.push(text.slice(0, 4000));
  }
  return res;
}
