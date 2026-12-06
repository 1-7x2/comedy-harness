// Comedy Harness as an ACP agent (Agent Client Protocol, https://agentclientprotocol.com; 2026-12-05).
// An IDE (Zed, JetBrains, VS Code with the ACP Client extension, Obsidian's Agent Client, T3 Code…) starts
// `node cli.js acp` and talks JSON-RPC 2.0 over stdin/stdout, one message per line. stdout carries only protocol
// messages; anything else goes to stderr.
//
// Each ACP session is one Comedy Harness chat, run by its own `cli.js run --input-format stream-json` process (the
// same agent, tools, approvals and saved chats as the app and the terminal). This file only translates:
//   session/prompt         → a {"type":"user"} line;    result (turn)      → the prompt's stopReason
//   text/thinking deltas   → agent_message_chunk / agent_thought_chunk
//   tool_use / tool_result → tool_call / tool_call_update (edits as diffs, todo_write as a plan)
//   permission_request     → session/request_permission (Allow once, Always allow, Deny)
//   session/cancel         → {"type":"control","subtype":"interrupt"}
//   configOptions          → the model (every model the app can use: `comedy models --json`), thinking effort and
//                            mode pickers; session/set_config_option, session/set_model and session/set_mode change
//                            them for the next turn with a control line, without restarting the chat.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn as nodeSpawn } from 'node:child_process';

export const ACP_PROTOCOL_VERSION = 1;
export const ACP_MODES = [
  { id: 'agent', name: 'Agent', description: 'Reads, writes and runs commands under the permission preset' },
  { id: 'plan', name: 'Plan', description: 'Looks only, then hands in a plan' },
  { id: 'chat', name: 'Chat', description: 'Just talking, plus web lookups' },
  { id: 'goal', name: 'Goal', description: 'Keeps working until every task checks out' },
  { id: 'boost', name: 'Boost', description: 'Slower, more careful work' },
];
// Thinking effort, as the app and the CLI name it ('on' is Auto: think when the question needs it).
export const ACP_EFFORTS = [
  { value: 'on', name: 'Auto', description: 'Thinks when the question needs it' },
  { value: 'off', name: 'Off', description: 'Answers straight away' },
  { value: 'low', name: 'Low' },
  { value: 'medium', name: 'Medium' },
  { value: 'high', name: 'High' },
];
const ERR = { parse: -32700, invalid: -32600, method: -32601, params: -32602, internal: -32603, auth: -32000, notFound: -32002 };
const isModelRef = (r) => typeof r === 'string' && r.trim().length > 0 && r.length <= 300 && !/[\r\n]/.test(r);

// The model picker's choices, grouped: recently used first, then Ollama's, then each cloud provider's, each model once
// (clients that flatten the groups, like T3 Code, keep the first 256).
export function modelGroups(catalog, current = '') {
  const models = Array.isArray(catalog?.models) ? catalog.models : [];
  const byRef = new Map(models.map((m) => [`${m.provider}:${m.name}`, m]));
  const choice = (ref) => {
    const m = byRef.get(ref);
    if (!m) { const i = ref.indexOf(':'); return { value: ref, name: ref.slice(i + 1) || ref, description: ref }; }
    return { value: ref, name: `${m.label || m.name} (${m.providerName || m.provider})`, description: [ref, m.info].filter(Boolean).join(' · ') };
  };
  const used = new Set();
  const groups = [];
  const recent = [current, ...(Array.isArray(catalog?.recent) ? catalog.recent : [])].filter((r) => isModelRef(r) && !used.has(r) && used.add(r));
  if (recent.length) groups.push({ group: 'recent', name: 'Recently used', options: recent.map(choice) });
  const order = [];
  for (const m of models) if (!order.includes(m.provider)) order.push(m.provider);
  for (const prov of order) {
    const options = models.filter((m) => m.provider === prov).map((m) => `${m.provider}:${m.name}`).filter((r) => !used.has(r) && used.add(r)).map(choice);
    if (options.length) groups.push({ group: prov, name: models.find((m) => m.provider === prov)?.providerName || prov, options });
  }
  return groups;
}

const READ = new Set(['read_file', 'list_dir', 'memory_read', 'memory_list', 'note_read', 'read_clipboard', 'look_at_image', 'read_image_text']);
const EDIT = new Set(['edit_file', 'write_file', 'multi_edit', 'apply_patch', 'notebook_edit', 'note_create', 'note_append']);
const SEARCH = new Set(['search_files', 'find_tool', 'find_guide', 'search_chats', 'lsp', 'note_search', 'batch_tools']);
const EXEC = new Set(['run_command', 'run_code', 'manage_task', 'run_e2e', 'monitor']);
const FETCH = new Set(['web_fetch', 'web_search', 'web_interact', 'user_browser']);
const DELETE = new Set(['memory_forget']);

export function toolKind(name) {
  const n = String(name || '');
  if (READ.has(n)) return 'read';
  if (EDIT.has(n)) return 'edit';
  if (SEARCH.has(n) || /^github_/.test(n)) return 'search';
  if (EXEC.has(n)) return 'execute';
  if (FETCH.has(n) || /^preview_/.test(n)) return 'fetch';
  if (DELETE.has(n)) return 'delete';
  if (n === 'delegate_task' || n === 'submit_plan') return 'think';
  return 'other';
}

const short = (s, n = 80) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export function toolTitle(name, input = {}) {
  const p = input.path || input.file_path || input.notebook_path || '';
  switch (name) {
    case 'read_file': return `Read ${p}`;
    case 'list_dir': return `List ${p || '.'}`;
    case 'write_file': return `Write ${p}`;
    case 'edit_file': case 'multi_edit': return `Edit ${p}`;
    case 'apply_patch': return 'Apply a patch';
    case 'search_files': return `Search ${short(input.pattern || input.query, 60)}`;
    case 'run_command': return `Run ${short(input.command, 70)}`;
    case 'run_code': return 'Run code';
    case 'web_search': return `Search the web: ${short(input.query, 60)}`;
    case 'web_fetch': return `Fetch ${short(input.url, 70)}`;
    default: return p ? `${name} ${p}` : String(name || 'tool');
  }
}

function locationsOf(input, cwd) {
  const p = input?.path || input?.file_path || input?.notebook_path;
  if (!p || typeof p !== 'string') return [];
  const abs = path.isAbsolute(p) ? p : path.resolve(cwd || '.', p);
  const line = Number(input.start_line || input.line || input.offset) || undefined;
  return [{ path: abs, ...(line ? { line } : {}) }];
}

function diffsOf(name, input, cwd) {
  const p = input?.path || input?.file_path;
  if (!p) return [];
  const abs = path.isAbsolute(p) ? p : path.resolve(cwd || '.', p);
  if (name === 'write_file') return [{ type: 'diff', path: abs, oldText: null, newText: String(input.content ?? '') }];
  if (name === 'edit_file' && typeof input.old_string === 'string') return [{ type: 'diff', path: abs, oldText: input.old_string, newText: String(input.new_string ?? '') }];
  if (name === 'multi_edit' && Array.isArray(input.edits)) return input.edits.filter((e) => typeof e?.old_string === 'string').map((e) => ({ type: 'diff', path: abs, oldText: e.old_string, newText: String(e.new_string ?? '') }));
  return [];
}

// todo_write's list → an ACP plan.
export function planOf(input) {
  const list = Array.isArray(input?.todos) ? input.todos : Array.isArray(input?.tasks) ? input.tasks : [];
  return list.map((t) => {
    const st = String(t?.status || '').toLowerCase();
    return {
      content: String(t?.content || t?.text || t?.title || t?.task || ''),
      priority: ['high', 'medium', 'low'].includes(t?.priority) ? t.priority : 'medium',
      status: st === 'completed' || st === 'done' ? 'completed' : st === 'in_progress' || st === 'active' ? 'in_progress' : 'pending',
    };
  }).filter((e) => e.content);
}

// The ACP prompt (content blocks) as the text the CLI takes.
export function promptText(blocks = []) {
  const parts = [];
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (b?.type === 'text') parts.push(String(b.text || ''));
    else if (b?.type === 'resource_link') parts.push(`(file: ${uriPath(b.uri) || b.uri}${b.name && b.name !== path.basename(uriPath(b.uri) || '') ? ` "${b.name}"` : ''})`);
    else if (b?.type === 'resource' && b.resource) {
      const r = b.resource;
      const where = uriPath(r.uri) || r.uri || 'attached';
      if (typeof r.text === 'string') parts.push(`Contents of ${where}:\n\`\`\`\n${r.text}\n\`\`\``);
      else parts.push(`(attached: ${where})`);
    } else if (b?.type === 'image') parts.push('(an image was attached, but this connection passes text only)');
  }
  return parts.join('\n\n').trim();
}
function uriPath(uri) {
  const u = String(uri || '');
  if (!u.startsWith('file://')) return '';
  try { return decodeURIComponent(new URL(u).pathname).replace(/^\/([A-Za-z]:)/, '$1'); } catch { return ''; }
}

// A saved chat's messages as ACP history (session/load).
export function historyUpdates(chat) {
  const out = [];
  for (const m of Array.isArray(chat?.messages) ? chat.messages : []) {
    const text = typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((c) => c?.text || '').join('') : '';
    if (!text.trim()) continue;
    if (m.role === 'user') out.push({ sessionUpdate: 'user_message_chunk', content: { type: 'text', text } });
    else if (m.role === 'assistant') out.push({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });
  }
  return out;
}

// The agent. send(obj) writes one JSON-RPC message; returns { handle(line), close() }. Exposed apart from stdio so the
// tests can drive it with a fake CLI (spawnImpl).
// The model list from the CLI (`comedy models --json`: Ollama's models and each cloud provider's with a key).
function cliModelList({ nodePath, cliPath, dataDir, timeout = 45000 }) {
  return new Promise((resolve, reject) => {
    if (!cliPath || !fs.existsSync(cliPath)) { reject(new Error('cli.js not found')); return; }
    const child = nodeSpawn(nodePath, [cliPath, 'models', '--json'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...(dataDir ? { COMEDY_DATA: dataDir } : {}), COMEDY_ACP: '1' } });
    let out = '';
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } reject(new Error('the model list took too long')); }, timeout);
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('exit', () => {
      clearTimeout(timer);
      const line = out.trim().split('\n').reverse().find((l) => l.trim().startsWith('{'));
      try { resolve(JSON.parse(line)); } catch { reject(new Error('the model list was not JSON')); }
    });
  });
}

export function createAcpAgent({ send, cliPath, nodePath = process.execPath, version = '1.0.0', dataDir = process.env.COMEDY_DATA || '', spawnImpl = nodeSpawn, log = (t) => process.stderr.write(`${t}\n`), initTimeout = 60000, listModels = () => cliModelList({ nodePath, cliPath, dataDir }), catalogWait = 3000 } = {}) {
  const sessions = new Map();
  const waiting = new Map(); // our requests to the client: id → resolve
  let nextId = 1;
  let clientCaps = {};

  const respond = (id, result) => send({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message, data) => send({ jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } });
  const notify = (method, params) => send({ jsonrpc: '2.0', method, params });
  const request = (method, params) => new Promise((resolve) => { const id = `ch-${nextId++}`; waiting.set(id, resolve); send({ jsonrpc: '2.0', id, method, params }); });
  const update = (s, u) => notify('session/update', { sessionId: s.id, update: u });

  // Every model the app can use, for the model picker. Asked when the IDE connects (in parallel with starting the
  // chat) and kept for 10 minutes; a copy in the data folder answers at once next time while a fresh list comes.
  // When the list arrives or changes, open sessions get config_option_update.
  const catFile = dataDir ? path.join(dataDir, 'acp-models.json') : '';
  let catalog = null; let catalogAt = 0; let catalogRun = null;
  try { if (catFile && fs.existsSync(catFile)) catalog = JSON.parse(fs.readFileSync(catFile, 'utf8')); } catch { catalog = null; }
  function loadCatalog() {
    if (catalogRun) return catalogRun;
    if (catalog && Date.now() - catalogAt < 10 * 60000) return Promise.resolve(catalog);
    catalogRun = Promise.resolve().then(() => listModels()).then((c) => {
      if (!c || !Array.isArray(c.models)) return catalog;
      const changed = JSON.stringify(c.models) !== JSON.stringify(catalog?.models) || JSON.stringify(c.recent) !== JSON.stringify(catalog?.recent);
      catalog = c; catalogAt = Date.now();
      if (catFile) { try { fs.writeFileSync(catFile, JSON.stringify(c)); } catch { /* read-only data folder */ } }
      if (changed) for (const s of sessions.values()) update(s, { sessionUpdate: 'config_option_update', configOptions: configOptionsOf(s) });
      return catalog;
    }).catch((e) => { log(`Model list: ${e.message}`); return catalog; }).finally(() => { catalogRun = null; });
    return catalogRun;
  }
  const modelOf = (s) => s.model || s.activeModel || catalog?.current || '';
  function configOptionsOf(s) {
    const out = [];
    const current = modelOf(s);
    const groups = modelGroups(catalog, current);
    if (groups.length) out.push({ id: 'model', name: 'Model', description: 'The model Comedy Harness answers with', category: 'model', type: 'select', currentValue: current || groups[0].options[0].value, options: groups });
    out.push({ id: 'effort', name: 'Thinking', description: 'How much the model thinks before it answers', category: 'thought_level', type: 'select', currentValue: s.effort || catalog?.effort || 'on', options: ACP_EFFORTS });
    out.push({ id: 'mode', name: 'Mode', description: 'How Comedy Harness works', category: 'mode', type: 'select', currentValue: s.mode, options: ACP_MODES.map(({ id, name, description }) => ({ value: id, name, description })) });
    return out;
  }
  // The older, unstable model list (session/set_model), for clients without config options.
  function modelsOf(s) {
    const groups = modelGroups(catalog, modelOf(s));
    if (!groups.length) return {};
    return { models: { currentModelId: modelOf(s) || groups[0].options[0].value, availableModels: groups.flatMap((g) => g.options).map((o) => ({ modelId: o.value, name: o.name, ...(o.description ? { description: o.description } : {}) })) } };
  }
  // A change for the next turn, sent to the running chat (lib: cli.js stream-json controls). Without a running chat
  // it is used when the chat starts (startChild).
  const control = (s, msg) => { try { s.child?.stdin.write(`${JSON.stringify({ type: 'control', ...msg })}\n`); } catch { /* gone */ } };

  function startChild(s, { sessionId = '', mode = s.mode } = {}) {
    const args = [cliPath, 'run', '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--permission-prompt-tool', 'stdio', '-C', s.cwd, '--mode', mode];
    if (sessionId) args.push('--session-id', sessionId);
    if (s.model) args.push('--model', s.model);
    if (s.effort) args.push('--effort', s.effort);
    const child = spawnImpl(nodePath, args, { cwd: s.cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, ...(dataDir ? { COMEDY_DATA: dataDir } : {}), COMEDY_ACP: '1' } });
    s.child = child;
    s.mode = mode;
    child.stderr?.on('data', (d) => log(`[cli ${s.id || 'new'}] ${String(d).trimEnd()}`));
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Comedy Harness took too long to start.')), initTimeout);
      s.onInit = (id) => { clearTimeout(timer); resolve(id); };
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('exit', (code) => {
        clearTimeout(timer);
        if (!s.id) reject(new Error(`Comedy Harness stopped before it was ready (exit ${code}). Is a model set up in the app?`));
        if (s.child === child) { s.child = null; finishTurn(s, s.cancelled ? 'cancelled' : 'end_turn', code ? `The agent stopped (exit ${code}).` : ''); }
      });
    });
    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => { let ev; try { ev = JSON.parse(line); } catch { return; } onEvent(s, ev); });
    return ready;
  }

  function finishTurn(s, stopReason, error = '') {
    const t = s.turn;
    if (!t) return;
    s.turn = null;
    for (const [, r] of s.perms) r(false);
    s.perms.clear();
    if (error && stopReason !== 'cancelled') update(s, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `\n\n${error}` } });
    respond(t.id, { stopReason });
  }

  function onEvent(s, ev) {
    if (ev.type === 'system' && ev.subtype === 'init') { if (isModelRef(ev.model)) s.activeModel = ev.model; s.onInit?.(ev.session_id); return; }
    if (ev.type === 'system' && ev.subtype === 'model') { if (isModelRef(ev.model)) s.activeModel = ev.model; return; }
    if (ev.type === 'system' && ev.subtype === 'error') { log(`[cli ${s.id}] ${ev.error}`); if (s.turn) s.turn.error = ev.error; return; }
    if (!s.turn && ev.type !== 'permission_request') return;
    if (ev.type === 'stream_event') {
      const e = ev.event || {};
      if (e.type === 'text_delta' && e.text) { s.sawText = true; update(s, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: e.text } }); }
      else if (e.type === 'thinking_delta' && e.text) update(s, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: e.text } });
      return;
    }
    if (ev.type === 'assistant') {
      // A model that doesn't stream: its whole reply at once.
      if (!s.sawText && ev.text) update(s, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: ev.text } });
      s.sawText = false;
      return;
    }
    if (ev.type === 'tool_use') {
      const input = ev.input || {};
      if (ev.name === 'todo_write') { const entries = planOf(input); if (entries.length) update(s, { sessionUpdate: 'plan', entries }); s.tools.set(ev.id, { name: ev.name, plan: true }); return; }
      const diffs = diffsOf(ev.name, input, s.cwd);
      s.tools.set(ev.id, { name: ev.name, diffs });
      update(s, { sessionUpdate: 'tool_call', toolCallId: ev.id, title: toolTitle(ev.name, input), kind: toolKind(ev.name), status: 'pending', rawInput: input, locations: locationsOf(input, s.cwd), ...(diffs.length ? { content: diffs } : {}) });
      return;
    }
    if (ev.type === 'tool_result') {
      const t = s.tools.get(ev.id);
      if (t?.plan) return;
      const text = String(ev.output || '');
      const content = ev.ok && t?.diffs?.length ? t.diffs : (text ? [{ type: 'content', content: { type: 'text', text } }] : []);
      update(s, { sessionUpdate: 'tool_call_update', toolCallId: ev.id, status: ev.ok ? 'completed' : 'failed', content, rawOutput: { output: text } });
      return;
    }
    if (ev.type === 'permission_request') { askPermission(s, ev); return; }
    if (ev.type === 'result' && ev.subtype === 'turn') { finishTurn(s, s.cancelled ? 'cancelled' : 'end_turn', s.turn?.error || ''); }
  }

  async function askPermission(s, ev) {
    const answer = (allow) => { try { s.child?.stdin.write(`${JSON.stringify({ type: 'permission_response', id: ev.id, behavior: allow ? 'allow' : 'deny' })}\n`); } catch { /* gone */ } };
    if (s.cancelled || !s.turn) { answer(false); return; }
    if (s.always.has(ev.tool_name)) { answer(true); return; }
    // The tool call this is about: the newest one of that tool still waiting.
    const callId = [...s.tools.entries()].reverse().find(([, t]) => t.name === ev.tool_name)?.[0] || `perm-${ev.id}`;
    let settled = false;
    const done = (allow) => { if (!settled) { settled = true; s.perms.delete(ev.id); answer(allow); } };
    s.perms.set(ev.id, done);
    const r = await request('session/request_permission', {
      sessionId: s.id,
      toolCall: { toolCallId: callId, title: toolTitle(ev.tool_name, ev.input || {}), kind: toolKind(ev.tool_name), status: 'pending', rawInput: ev.input || {}, ...(ev.reason ? { content: [{ type: 'content', content: { type: 'text', text: ev.reason } }] } : {}) },
      options: [
        { optionId: 'allow-once', name: 'Allow once', kind: 'allow_once' },
        { optionId: 'allow-always', name: 'Always allow in this chat', kind: 'allow_always' },
        { optionId: 'reject-once', name: 'Deny', kind: 'reject_once' },
      ],
    });
    const picked = r?.outcome?.outcome === 'selected' ? r.outcome.optionId : '';
    if (picked === 'allow-always') s.always.add(ev.tool_name);
    done(picked === 'allow-once' || picked === 'allow-always');
  }

  function newSession(cwd, mode = 'agent') {
    return { id: '', cwd, mode, model: '', activeModel: '', effort: '', child: null, turn: null, tools: new Map(), perms: new Map(), always: new Set(), cancelled: false, sawText: false };
  }

  async function openSession(params, { load = false, chat = null } = {}) {
    const cwd = String(params?.cwd || '');
    if (!cwd || !path.isAbsolute(cwd)) throw Object.assign(new Error('cwd must be an absolute path'), { code: ERR.params });
    if (!fs.existsSync(cwd)) throw Object.assign(new Error(`No such folder: ${cwd}`), { code: ERR.params });
    if (Array.isArray(params?.mcpServers) && params.mcpServers.length) log(`Comedy Harness uses its own MCP servers (Customizations → MCP); the ${params.mcpServers.length} the client passed are not added.`);
    // A chat opened again keeps its own mode (its model the CLI keeps by itself).
    const s = newSession(cwd, ACP_MODES.some((m) => m.id === chat?.mode) ? chat.mode : 'agent');
    const want = load ? String(params.sessionId || '') : '';
    if (load && !/^[\w.-]{4,80}$/.test(want)) throw Object.assign(new Error('Unknown session'), { code: ERR.notFound });
    const open = want && sessions.get(want);
    if (open) { // loaded again: one process per chat
      if (open.turn) throw Object.assign(new Error('That session is still answering'), { code: ERR.invalid });
      const old = open.child; open.child = null;
      try { old?.stdin.end(); old?.kill(); } catch { /* gone */ }
      sessions.delete(want);
    }
    const id = await startChild(s, { sessionId: want });
    s.id = id || want;
    sessions.set(s.id, s);
    return s;
  }

  function readChat(id) {
    const dir = dataDir || '';
    if (!dir || !/^[\w.-]{4,80}$/.test(id)) return null;
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'sessions', `${id}.json`), 'utf8')); } catch { return null; }
  }

  const modesOf = (s) => ({ currentModeId: s.mode, availableModes: ACP_MODES.map(({ id, name, description }) => ({ id, name, description })) });
  // What session/new and session/load answer with: the modes, the pickers, and the model list. The first time (no
  // saved list yet) it waits a little for the list; if it comes later, config_option_update brings it.
  async function sessionSetup(s) {
    if (!catalog) await Promise.race([loadCatalog(), new Promise((r) => { setTimeout(r, catalogWait).unref?.(); })]);
    return { modes: modesOf(s), configOptions: configOptionsOf(s), ...modelsOf(s) };
  }
  const sessionFor = (p) => {
    const s = sessions.get(String(p?.sessionId || ''));
    if (!s) throw Object.assign(new Error('Unknown session'), { code: ERR.notFound });
    return s;
  };
  function setModel(s, ref) {
    if (!isModelRef(ref)) throw Object.assign(new Error(`Not a model: ${ref}`), { code: ERR.params });
    s.model = ref.trim(); s.activeModel = s.model;
    control(s, { subtype: 'set_model', model: s.model });
  }
  function setEffort(s, value) {
    if (!ACP_EFFORTS.some((e) => e.value === value)) throw Object.assign(new Error(`Unknown thinking effort: ${value}`), { code: ERR.params });
    s.effort = value;
    control(s, { subtype: 'set_effort', effort: value });
  }
  function setMode(s, mode) {
    if (!ACP_MODES.some((m) => m.id === mode)) throw Object.assign(new Error(`Unknown mode: ${mode}`), { code: ERR.params });
    if (s.turn) throw Object.assign(new Error('Wait for the answer to finish first'), { code: ERR.invalid });
    if (mode === s.mode) return false;
    s.mode = mode;
    control(s, { subtype: 'set_mode', mode });
    return true;
  }

  const methods = {
    async initialize(p) {
      clientCaps = p?.clientCapabilities || {};
      loadCatalog(); // the model list, while the IDE goes on to open a session
      return {
        protocolVersion: Math.min(Number(p?.protocolVersion) || ACP_PROTOCOL_VERSION, ACP_PROTOCOL_VERSION),
        agentCapabilities: { loadSession: true, promptCapabilities: { image: false, audio: false, embeddedContext: true }, mcpCapabilities: { http: false, sse: false } },
        agentInfo: { name: 'comedy-harness', title: 'Comedy Harness', version },
        authMethods: [],
      };
    },
    async authenticate() { return {}; },
    async 'session/new'(p) {
      const s = await openSession(p);
      return { sessionId: s.id, ...(await sessionSetup(s)) };
    },
    async 'session/load'(p) {
      const chat = readChat(String(p?.sessionId || ''));
      if (!chat) throw Object.assign(new Error('Unknown session'), { code: ERR.notFound });
      const s = await openSession(p, { load: true, chat });
      for (const u of historyUpdates(chat)) update(s, u);
      return sessionSetup(s);
    },
    async 'session/set_config_option'(p) {
      const s = sessionFor(p);
      const id = String(p?.configId || '');
      if (id === 'model') setModel(s, String(p?.value ?? ''));
      else if (id === 'effort') setEffort(s, String(p?.value ?? ''));
      else if (id === 'mode') { if (setMode(s, String(p?.value ?? ''))) update(s, { sessionUpdate: 'current_mode_update', currentModeId: s.mode }); }
      else throw Object.assign(new Error(`Unknown option: ${id}`), { code: ERR.params });
      return { configOptions: configOptionsOf(s) };
    },
    async 'session/set_model'(p) {
      setModel(sessionFor(p), String(p?.modelId ?? ''));
      return {};
    },
    async 'session/prompt'(p, id) {
      const s = sessionFor(p);
      if (s.turn) throw Object.assign(new Error('A prompt is already running in this session'), { code: ERR.invalid });
      if (!s.child) await startChild(s, { sessionId: s.id });
      const text = promptText(p?.prompt);
      if (!text) return { stopReason: 'end_turn' };
      s.cancelled = false; s.sawText = false; s.tools.clear();
      s.turn = { id };
      s.child.stdin.write(`${JSON.stringify({ type: 'user', content: text })}\n`);
      return undefined; // answered when the turn ends (finishTurn)
    },
    async 'session/set_mode'(p) {
      const s = sessionFor(p);
      if (setMode(s, String(p?.modeId || ''))) {
        update(s, { sessionUpdate: 'current_mode_update', currentModeId: s.mode });
        update(s, { sessionUpdate: 'config_option_update', configOptions: configOptionsOf(s) });
      }
      return {};
    },
  };

  function cancel(p) {
    const s = sessions.get(String(p?.sessionId || ''));
    if (!s?.turn) return;
    s.cancelled = true;
    for (const [, r] of s.perms) r(false);
    s.perms.clear();
    try { s.child?.stdin.write(`${JSON.stringify({ type: 'control', subtype: 'interrupt' })}\n`); } catch { /* gone */ }
  }

  async function handle(line) {
    const raw = String(line || '').trim();
    if (!raw) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { fail(null, ERR.parse, 'Parse error'); return; }
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') { fail(msg?.id ?? null, ERR.invalid, 'Invalid Request'); return; }
    // An answer to one of our requests (session/request_permission).
    if (!msg.method && msg.id !== undefined && waiting.has(msg.id)) { const r = waiting.get(msg.id); waiting.delete(msg.id); r(msg.result || { outcome: { outcome: 'cancelled' } }); return; }
    if (msg.method === 'session/cancel') { cancel(msg.params); return; }
    const isRequest = msg.id !== undefined && msg.id !== null;
    const fn = methods[msg.method];
    if (!fn) { if (isRequest) fail(msg.id, ERR.method, `Method not found: ${msg.method}`); return; }
    try {
      const result = await fn(msg.params || {}, msg.id);
      if (isRequest && result !== undefined) respond(msg.id, result);
    } catch (e) {
      if (isRequest) fail(msg.id, e.code || ERR.internal, e.message || String(e));
    }
  }

  function close() {
    for (const s of sessions.values()) { try { s.child?.stdin.end(); s.child?.kill(); } catch { /* gone */ } }
    sessions.clear();
    for (const [, r] of waiting) r({ outcome: { outcome: 'cancelled' } });
    waiting.clear();
  }

  return { handle, close, sessions, loadCatalog, get clientCapabilities() { return clientCaps; } };
}

// `comedy acp`: the agent on this process's stdin/stdout until the client closes stdin.
export function runAcpStdio(opts = {}) {
  const out = opts.output || process.stdout;
  const agent = createAcpAgent({ ...opts, send: (m) => out.write(`${JSON.stringify(m)}\n`) });
  const rl = readline.createInterface({ input: opts.input || process.stdin });
  rl.on('line', (l) => { agent.handle(l); });
  return new Promise((resolve) => rl.on('close', () => { agent.close(); resolve(); }));
}
