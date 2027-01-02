// Comedy Harness as an ACP agent (Agent Client Protocol, https://agentclientprotocol.com; 2026-12-05).
// An IDE (Zed, JetBrains, VS Code with the ACP Client extension, Obsidian's Agent Client, T3 Code…) starts
// `node cli.js acp` and talks JSON-RPC 2.0 over stdin/stdout, one message per line. stdout carries only protocol
// messages; anything else goes to stderr.
//
// Each ACP session is one Comedy Harness chat, run by `cli.js run --input-format stream-json` (the same agent, tools,
// approvals and saved chats as the app and the terminal). Every session runs in this one process, on its own thread
// (lib/runtime/engine.js, roadmap Step 21); COMEDY_ACP_PROCESSES=1 gives each its own process again. This file only
// translates:
//   session/prompt         → a {"type":"user"} line;    result (turn)      → the prompt's stopReason
//   text/thinking deltas   → agent_message_chunk / agent_thought_chunk
//   tool_use / tool_result → tool_call / tool_call_update (edits as diffs, todo_write as a plan)
//   permission_request     → session/request_permission (Allow once, Always allow, Deny; a request marked each_time,
//                            like a screen capture outside Turbo, has no Always allow: its yes covers that call only)
//   session/cancel         → {"type":"control","subtype":"interrupt"}
//   configOptions          → the model (every model the app can use: `comedy models --json`), thinking effort and
//                            mode pickers; session/set_config_option, session/set_model and session/set_mode change
//                            them for the next turn with a control line, without restarting the chat.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { spawn as nodeSpawn } from 'node:child_process';
import { configKey as mcpConfigKey, slugOf as mcpSlugOf } from './mcpservers.js';
import { createEngine } from './runtime/engine.js';
import { withoutUi } from '../public/genui.js';
import { pictureLookup, plainPictures } from '../public/webpics.js';
import { commandsFor as sharedCommandsFor, describe } from '../public/commands.js';
import { changeSteps, cleanSteps } from '../public/tasklist.js';
import { callFiles, FILE_TOOL_NAMES } from '../public/filetools.js';
import { searchList } from '../public/searchwords.js';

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
// CLI slash commands advertised via `available_commands_update` (without leading `/`, per ACP spec),
// built from the shared list (public/commands.js).
export const ACP_COMMANDS = sharedCommandsFor('ide').map((x) => {
  const { text, next } = describe(x, 'ide');
  return { name: x.c.replace(/^\//, ''), description: text, ...(next ? { input: { hint: next } } : {}) };
});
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
  if (recent.length) groups.push({ group: 'recent', name: 'Recently Used', options: recent.map(choice) });
  const order = [];
  for (const m of models) if (!order.includes(m.provider)) order.push(m.provider);
  for (const prov of order) {
    const options = models.filter((m) => m.provider === prov).map((m) => `${m.provider}:${m.name}`).filter((r) => !used.has(r) && used.add(r)).map(choice);
    if (options.length) groups.push({ group: prov, name: models.find((m) => m.provider === prov)?.providerName || prov, options });
  }
  return groups;
}

const READ = new Set(['read_file', 'list_dir', 'memory_read', 'memory_list', 'note_read', 'read_clipboard', 'look_at_image', 'pick_color', 'read_image_text', 'read_terminal', 'read_tasks', 'screen_capture', 'read_chat', 'read_database', 'app_help', 'system_info', 'count_and_sort', 'list_agents']);
const EDIT = new Set(['edit_file', 'write_file', 'multi_edit', 'apply_patch', 'notebook_edit', 'note_create', 'note_append', 'note_edit', 'zip_files', 'copy_file', 'rename_symbol', 'edit_document', 'edit_image', 'edit_media', 'create_pdf', 'make_qr']);
const SEARCH = new Set(['check_packages', 'search_files', 'find_files', 'find_tool', 'find_guide', 'search_chats', 'lsp', 'note_search', 'batch_tools']);
const EXEC = new Set(['run_command', 'run_code', 'calculate_with_code', 'manage_task', 'run_e2e', 'monitor']);
const FETCH = new Set(['web_fetch', 'web_search', 'find_images', 'web_interact', 'user_browser', 'http_request', 'download_file']);
const DELETE = new Set(['memory_forget', 'delete_file']);

export function toolKind(name) {
  const n = String(name || '');
  if (READ.has(n)) return 'read';
  if (EDIT.has(n)) return 'edit';
  if (SEARCH.has(n) || /^github_/.test(n)) return 'search';
  if (EXEC.has(n)) return 'execute';
  if (FETCH.has(n) || /^preview_/.test(n)) return 'fetch';
  if (DELETE.has(n)) return 'delete';
  if (n === 'move_file') return 'move';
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
    case 'find_files': return `Find ${short(input.pattern, 60)}`;
    case 'run_command': return `Run ${short(input.command, 70)}`;
    case 'run_code': return 'Run code';
    case 'check_packages': return input.package ? `Check the package ${short(input.package, 50)}` : 'Check the packages of the project';
    case 'calculate_with_code': return 'Calculate with a small program';
    case 'count_and_sort': return { sort: 'Sort a list', shuffle: 'Shuffle a list', unique: 'Take doubles out of a list', pick: 'Pick at random' }[String(input.action || '').toLowerCase()] || 'Count a text';
    case 'make_password': return 'Make a password';
    case 'make_qr': return `Make a QR code: ${short(input.text || (input.wifi ? 'Wi-Fi' : ''), 50)}`;
    case 'stop_agent': return `Stop the helper ${short(input.agent, 40)}`.trim();
    case 'move_file': return `Move ${short(p, 50)} to ${short(input.to, 50)}`;
    case 'copy_file': return `Copy ${short(p, 50)} to ${short(input.to, 50)}`;
    case 'delete_file': return `Delete ${p}`;
    case 'rename_symbol': return `Rename ${short(input.symbol || 'a name', 40)} to ${short(input.new_name, 40)}`;
    case 'edit_document': return `Edit ${p}`;
    case 'read_database': return `Read ${p}`;
    case 'http_request': return `${short(input.method || 'Request', 8)} ${short(input.url, 70)}`;
    case 'download_file': return `Download ${short(input.url, 70)}`;
    case 'zip_files': return `${{ create: 'Make', extract: 'Unpack' }[String(input.action || '').toLowerCase()] || 'Look into'} ${short(p || 'a ZIP file', 60)}`;
    case 'app_help': return `Look up in the guide: ${short(input.question, 60)}`;
    case 'manage_chats': return `${short(input.action || 'list', 12)} chats${input.chat ? `: ${short(input.chat, 50)}` : ''}`;
    case 'change_setting': return input.value !== undefined ? `Change ${short(input.setting, 40)} to ${short(input.value, 40)}` : `Look at ${short(input.setting || 'the settings', 40)}`;
    case 'remind_me': return `Reminder: ${short(input.text || input.id || input.action, 60)}`;
    case 'system_info': return 'Look at this computer';
    case 'note_edit': return `${short(input.action || 'change', 12)} note ${short(input.note, 50)}`;
    case 'ask_secret': return `Ask for ${short(input.name, 40)}`;
    case 'web_search': return `Search the web: ${short(searchList(input).join(', '), 90)}`;
    case 'find_images': return `Find pictures: ${short(input.query, 60)}`;
    case 'web_fetch': return `Fetch ${short(input.url, 70)}`;
    case 'read_chat': return `Read earlier chat ${short(input.chat, 40)}`;
    case 'read_tasks': return input.task_id ? `Read what ${short(input.task_id, 40)} printed` : 'Look at what ran before';
    case 'screen_capture': return input.display ? `Look at screen ${Number(input.display) + 1}` : 'Look at the screen';
    case 'rewind': return 'Rewind File Changes';
    case 'handoff': return 'Start handoff chat';
    case 'export': return 'Overwrite export file';
    default: return p ? `${name} ${p}` : String(name || 'tool');
  }
}

function locationsOf(input, cwd, name = '') {
  const own = callFiles(FILE_TOOL_NAMES.find((n) => n === name), input);
  const p = input?.path || input?.file_path || input?.notebook_path || own?.read[0];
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
    const [step] = cleanSteps([t]);
    if (!step) return null;
    const priority = ['high', 'medium', 'low'].includes(t?.priority) ? t.priority : 'medium';
    if (step.status === 'skipped') {
      return {
        content: `${step.content} (skipped${step.reason ? `: ${step.reason}` : ''})`,
        priority,
        status: 'completed',
      };
    }
    return {
      content: step.content,
      priority,
      status: step.status === 'completed' ? 'completed' : step.status === 'in_progress' ? 'in_progress' : 'pending',
    };
  }).filter(Boolean);
}

const EXT_BY_MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/svg+xml': 'svg' };

// Extract both text and image attachments from ACP prompt content blocks.
export function promptParts(blocks = []) {
  const parts = [];
  const images = [];
  let imgIdx = 0;
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (b?.type === 'text') parts.push(String(b.text || ''));
    else if (b?.type === 'resource_link') parts.push(`(file: ${uriPath(b.uri) || b.uri}${b.name && b.name !== path.basename(uriPath(b.uri) || '') ? ` "${b.name}"` : ''})`);
    else if (b?.type === 'resource' && b.resource) {
      const r = b.resource;
      const where = uriPath(r.uri) || r.uri || 'attached';
      if (typeof r.text === 'string') parts.push(`Contents of ${where}:\n\`\`\`\n${r.text}\n\`\`\``);
      else if (typeof r.blob === 'string' && /^image\//i.test(String(r.mimeType || ''))) {
        const mime = String(r.mimeType).toLowerCase();
        const ext = EXT_BY_MIME[mime] || 'png';
        images.push({ name: path.basename(where) || `image-${++imgIdx}.${ext}`, mime, data: r.blob });
      } else parts.push(`(attached: ${where})`);
    } else if (b?.type === 'image') {
      const mime = String(b.mimeType || b.mime || 'image/png').toLowerCase().split(';')[0].trim();
      const ext = EXT_BY_MIME[mime] || 'png';
      let data = String(b.data || '').trim();
      const dm = /^data:([^;]+);base64,(.+)$/i.exec(data);
      const finalMime = dm ? dm[1].toLowerCase() : mime;
      if (dm) data = dm[2];
      const fileUri = b.uri ? uriPath(b.uri) : '';
      if (!data && fileUri) {
        try {
          const st = fs.statSync(fileUri);
          if (st.isFile() && st.size <= 20 * 1024 * 1024) data = fs.readFileSync(fileUri).toString('base64');
        } catch { /* unreadable */ }
      }
      if (data) {
        const name = String(b.name || (fileUri ? path.basename(fileUri) : '') || `image-${++imgIdx}.${EXT_BY_MIME[finalMime] || ext}`);
        images.push({ name, mime: finalMime, data });
      } else {
        parts.push(`(image attachment: ${fileUri || b.uri || finalMime})`);
      }
    }
  }
  return { text: parts.join('\n\n').trim(), images };
}

// The ACP prompt (content blocks) as the text the CLI takes.
export function promptText(blocks = []) {
  return promptParts(blocks).text;
}

// Convert ACP `[{ name, value }]` arrays or plain objects to `{ [name]: value }`.
function kvMap(val) {
  const out = {};
  if (Array.isArray(val)) {
    for (const item of val) {
      if (item && typeof item.name === 'string' && item.name.trim()) out[item.name.trim()] = String(item.value ?? '');
    }
  } else if (val && typeof val === 'object') {
    for (const [k, v] of Object.entries(val)) {
      if (k && typeof k === 'string') out[k] = String(v ?? '');
    }
  }
  return out;
}

// Normalize IDE-provided `mcpServers` from ACP session/new & session/load into Comedy Harness's
// project-sourced ('workspace') server shape with matching trust configKey.
export function normalizeAcpMcpServers(list = [], cwd = '') {
  if (!Array.isArray(list) || !list.length) return [];
  const normWs = cwd ? path.resolve(String(cwd)).replace(/[\\/]+$/, '').toLowerCase() : '';
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const name = String(raw.name || '').trim().slice(0, 80);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const type = String(raw.type || '').toLowerCase();
    const url = String(raw.url || '').trim();
    const isHttp = (type === 'http' || type === 'sse' || (!raw.command && /^https?:\/\//i.test(url))) && !!url;
    if (!isHttp && !String(raw.command || '').trim()) continue;
    const kind = isHttp ? (type === 'sse' ? 'sse' : 'http') : 'stdio';
    const command = isHttp ? '' : String(raw.command || '').trim();
    const args = isHttp ? [] : (Array.isArray(raw.args) ? raw.args.map(String) : []);
    const env = kvMap(raw.env);
    const headers = kvMap(raw.headers);
    const cfg = isHttp
      ? { type: kind, url, headers }
      : { command, args, env, ...(raw.cwd ? { cwd: String(raw.cwd) } : {}) };
    const key = mcpConfigKey({
      source: 'workspace',
      ws: normWs,
      name,
      kind,
      command,
      args,
      url: isHttp ? url : '',
      env,
      headers,
      cwd: cfg.cwd || '',
    });
    out.push({ name, slug: mcpSlugOf(name), kind, command, args, url: isHttp ? url : '', env, headers, cfg, ws: cwd, key });
  }
  return out;
}
function uriPath(uri) {
  const u = String(uri || '');
  if (!u.startsWith('file://')) return '';
  try {
    const parsed = new URL(u);
    const decoded = decodeURIComponent(parsed.pathname);
    if (parsed.hostname && parsed.hostname.toLowerCase() !== 'localhost') return `//${parsed.hostname}${decoded}`;
    return decoded.replace(/^\/([A-Za-z]:)/, '$1');
  } catch { return ''; }
}

// A saved chat's messages as ACP history (session/load).
export function historyUpdates(chat) {
  const out = [];
  const picture = pictureLookup(Array.isArray(chat?.messages) ? chat.messages : []);
  for (const m of Array.isArray(chat?.messages) ? chat.messages : []) {
    const text = typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((c) => c?.text || '').join('') : '';
    if (!text.trim()) continue;
    if (m.role === 'user') out.push({ sessionUpdate: 'user_message_chunk', content: { type: 'text', text } });
    else if (m.role === 'assistant') out.push({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: plainPictures(withoutUi(text, (i) => m.ui?.[i]?.values || {}), picture) } }); // (an IDE draws no ```ui block)
  }
  return out;
}

// The agent. send(obj) writes one JSON-RPC message; returns { handle(line), close() }. Exposed apart from stdio so the
// tests can drive it with a fake CLI (spawnImpl).
// The model list from the CLI (`comedy models --json`: Ollama's models and each cloud provider's with a key).
function cliModelList({ nodePath, cliPath, dataDir, timeout = 45000, spawnImpl = nodeSpawn }) {
  return new Promise((resolve, reject) => {
    if (!cliPath || !fs.existsSync(cliPath)) { reject(new Error('cli.js not found')); return; }
    const child = spawnImpl(nodePath, [cliPath, 'models', '--json'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...(dataDir ? { COMEDY_DATA: dataDir } : {}), COMEDY_ACP: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1' } });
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

export function createAcpAgent({ send, cliPath, nodePath = process.execPath, version = '1.0.0', dataDir = process.env.COMEDY_DATA || '', spawnImpl = nodeSpawn, log = (t) => process.stderr.write(`${t}\n`), initTimeout = 60000, listModels = () => cliModelList({ nodePath, cliPath, dataDir, spawnImpl }), catalogWait = 3000 } = {}) {
  const sessions = new Map();
  const waiting = new Map(); // our requests to the client: id → resolve
  let nextId = 1;
  let clientCaps = {};

  const respond = (id, result) => send({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message, data) => send({ jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } });
  const notify = (method, params) => send({ jsonrpc: '2.0', method, params });
  const request = (method, params) => new Promise((resolve) => { const id = `ch-${nextId++}`; waiting.set(id, resolve); send({ jsonrpc: '2.0', id, method, params }); });
  const update = (s, u) => notify('session/update', { sessionId: s.id, update: u });

  function readTrustedMcpKeys() {
    if (!dataDir) return new Set();
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8').replace(/^\uFEFF/, ''));
      return new Set(Array.isArray(raw?.customizations?.mcpTrusted) ? raw.customizations.mcpTrusted : []);
    } catch { return new Set(); }
  }

  function commandsFor() {
    const out = ACP_COMMANDS.map((c) => ({ ...c }));
    const seen = new Set(out.map((c) => c.name));
    if (dataDir) {
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8').replace(/^\uFEFF/, ''));
        for (const sk of Array.isArray(raw?.skills) ? raw.skills : []) {
          const name = String(sk?.name || '').replace(/^\//, '').trim();
          if (!name || seen.has(name)) continue;
          seen.add(name);
          out.push({ name, description: String(sk.description || 'Custom slash skill') });
        }
      } catch { /* optional */ }
    }
    return out;
  }

  function clientCapsPayload() {
    return {
      fs: {
        readTextFile: !!clientCaps?.fs?.readTextFile,
        writeTextFile: !!clientCaps?.fs?.writeTextFile,
      },
      terminal: !!clientCaps?.terminal,
    };
  }

  function clientCapsEnv() {
    const caps = [];
    if (clientCaps?.fs?.readTextFile) caps.push('fs_read');
    if (clientCaps?.fs?.writeTextFile) caps.push('fs_write');
    if (clientCaps?.terminal) caps.push('terminal');
    return caps.join(',');
  }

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
    const args = [cliPath, 'run', '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--permission-prompt-tool', 'stdio', '--question-prompt-tool', 'stdio', '-C', s.cwd, '--mode', mode];
    if (sessionId) args.push('--session-id', sessionId);
    if (s.model) args.push('--model', s.model);
    if (s.effort) args.push('--effort', s.effort);
    const capsEnv = clientCapsEnv();
    const child = spawnImpl(nodePath, args, {
      cwd: s.cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, ...(dataDir ? { COMEDY_DATA: dataDir } : {}), COMEDY_ACP: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', ...(capsEnv ? { COMEDY_ACP_CAPS: capsEnv } : {}) },
    });
    s.child = child;
    s.mode = mode;
    child.stdin?.on('error', () => { /* it stopped: the exit handler says so */ });
    child.stderr?.on('data', (d) => log(`[cli ${s.id || 'new'}] ${String(d).trimEnd()}`));
    const ready = new Promise((resolve, reject) => {
      let settled = false;
      const failStart = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      };
      const timer = setTimeout(() => {
        try { child.kill(); } catch { /* gone */ }
        if (s.child === child) s.child = null;
        failStart(new Error('Comedy Harness took too long to start.'));
      }, initTimeout);
      s.onInit = (id) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const caps = clientCapsPayload();
        if (caps.fs.readTextFile || caps.fs.writeTextFile || caps.terminal) {
          control(s, { subtype: 'client_caps', ...caps });
        }
        if (s.approvedMcpServers.length) {
          control(s, { subtype: 'set_mcp_servers', servers: s.approvedMcpServers });
        }
        resolve(id);
      };
      child.on('error', (e) => failStart(e));
      child.on('exit', (code) => {
        clearTimeout(timer);
        if (!settled) failStart(new Error(`Comedy Harness stopped before it was ready (exit ${code}). Is a model set up in the app?`));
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
    for (const id of t.also || []) respond(id, { stopReason }); // prompts sent while it worked: the same job answered them
  }

  function onEvent(s, ev) {
    if (ev.type === 'system' && ev.subtype === 'init') { if (isModelRef(ev.model)) s.activeModel = ev.model; s.onInit?.(ev.session_id); return; }
    if (ev.type === 'system' && ev.subtype === 'model') {
      if (isModelRef(ev.model)) {
        const prev = modelOf(s);
        s.activeModel = ev.model;
        if (ev.model !== prev) {
          s.model = ev.model;
          update(s, { sessionUpdate: 'config_option_update', configOptions: configOptionsOf(s) });
        }
      }
      return;
    }
    if (ev.type === 'system' && ev.subtype === 'effort') {
      if (ACP_EFFORTS.some((e) => e.value === ev.effort) && ev.effort !== (s.effort || catalog?.effort || 'on')) {
        s.effort = ev.effort;
        update(s, { sessionUpdate: 'config_option_update', configOptions: configOptionsOf(s) });
      }
      return;
    }
    if (ev.type === 'system' && ev.subtype === 'mode') {
      if (ACP_MODES.some((m) => m.id === ev.mode) && ev.mode !== s.mode) {
        s.mode = ev.mode;
        update(s, { sessionUpdate: 'current_mode_update', currentModeId: s.mode });
        update(s, { sessionUpdate: 'config_option_update', configOptions: configOptionsOf(s) });
      }
      return;
    }
    if (ev.type === 'system' && ev.subtype === 'reloaded') {
      update(s, { sessionUpdate: 'available_commands_update', availableCommands: commandsFor(s) });
      return;
    }
    if (ev.type === 'system' && ev.subtype === 'error') { log(`[cli ${s.id}] ${ev.error}`); if (s.turn) s.turn.error = ev.error; return; }
    if (!s.turn && ev.type !== 'permission_request' && ev.type !== 'question_request' && ev.type !== 'acp_request' && ev.type !== 'acp_cancel') return;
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
      if (ev.name === 'todo_write') {
        const prev = s.plan || [];
        const before = planOf({ todos: prev });
        const args = Array.isArray(input.todos) ? input : Array.isArray(input.tasks) ? { ...input, todos: input.tasks } : input;
        const prio = new Map(prev.map((t) => [t.content, t.priority]));
        for (const t of Array.isArray(args.todos) ? args.todos : []) {
          const content = String(t?.content || t?.text || t?.title || t?.task || '').trim();
          if (content) prio.set(content, ['high', 'medium', 'low'].includes(t?.priority) ? t.priority : 'medium');
        }
        const change = changeSteps(prev, args);
        s.plan = change.steps.map((step) => ({ ...step, priority: prio.get(step.content) || 'medium' }));
        const entries = planOf({ todos: s.plan });
        if (JSON.stringify(entries) !== JSON.stringify(before)) update(s, { sessionUpdate: 'plan', entries });
        s.tools.set(ev.id, { name: ev.name, plan: true });
        return;
      }
      const diffs = diffsOf(ev.name, input, s.cwd);
      s.tools.set(ev.id, { name: ev.name, diffs });
      update(s, { sessionUpdate: 'tool_call', toolCallId: ev.id, title: toolTitle(ev.name, input), kind: toolKind(ev.name), status: 'pending', rawInput: input, locations: locationsOf(input, s.cwd, ev.name), ...(diffs.length ? { content: diffs } : {}) });
      return;
    }
    if (ev.type === 'tool_result') {
      const t = s.tools.get(ev.id);
      if (t?.plan) return;
      const text = String(ev.output || '');
      const content = ev.ok && t?.diffs?.length ? t.diffs : (text || ev.onlyUser ? [{ type: 'content', content: { type: 'text', text: ev.onlyUser || text } }] : []); // (onlyUser: a password, which the AI isn't told)
      update(s, { sessionUpdate: 'tool_call_update', toolCallId: ev.id, status: ev.ok ? 'completed' : 'failed', content, rawOutput: { output: text } });
      return;
    }
    if (ev.type === 'acp_request') { handleChildRequest(s, ev); return; }
    if (ev.type === 'acp_cancel') { cancelChildTerminal(s, ev.id); return; }
    if (ev.type === 'permission_request') { askPermission(s, ev); return; }
    if (ev.type === 'question_request') { askQuestions(s, ev); return; }
    if (ev.type === 'result' && ev.subtype === 'turn') { finishTurn(s, s.cancelled ? 'cancelled' : 'end_turn', s.turn?.error || ''); }
  }

  function writeChildResponse(s, id, payload) {
    try { s.child?.stdin.write(`${JSON.stringify({ type: 'acp_response', id, ...payload })}\n`); } catch { /* gone */ }
  }

  function cancelChildTerminal(s, reqId) {
    const tid = s.activeTerminals.get(reqId);
    if (!tid) return;
    request('terminal/kill', { sessionId: s.id, terminalId: tid }).catch(() => {});
  }

  // Bidirectional ACP client calls requested by the CLI child (`fs/read_text_file`, `fs/write_text_file`, `terminal/*`).
  async function handleChildRequest(s, ev) {
    const id = ev.id;
    const op = String(ev.op || '');
    const p = ev.params || {};
    try {
      if (op === 'fs_read') {
        if (!clientCaps?.fs?.readTextFile) return writeChildResponse(s, id, { ok: false, error: 'Client does not support fs/read_text_file' });
        const req = { sessionId: s.id, path: String(p.path || '') };
        if (p.line != null) req.line = Number(p.line);
        if (p.limit != null) req.limit = Number(p.limit);
        const r = await request('fs/read_text_file', req);
        if (r?._rpcError) return writeChildResponse(s, id, { ok: false, error: r._rpcError.message || 'fs/read_text_file failed' });
        return writeChildResponse(s, id, { ok: true, result: { content: String(r?.content ?? '') } });
      }
      if (op === 'fs_write') {
        if (!clientCaps?.fs?.writeTextFile) return writeChildResponse(s, id, { ok: false, error: 'Client does not support fs/write_text_file' });
        const r = await request('fs/write_text_file', { sessionId: s.id, path: String(p.path || ''), content: String(p.content ?? '') });
        if (r?._rpcError) return writeChildResponse(s, id, { ok: false, error: r._rpcError.message || 'fs/write_text_file failed' });
        return writeChildResponse(s, id, { ok: true, result: {} });
      }
      if (op === 'terminal_run') {
        if (!clientCaps?.terminal) return writeChildResponse(s, id, { ok: false, error: 'Client does not support terminal/*' });
        const commandStr = String(p.command || '');
        const isWin = process.platform === 'win32';
        const createParams = {
          sessionId: s.id,
          command: p.shellCommand || (isWin ? 'powershell.exe' : 'sh'),
          args: Array.isArray(p.shellArgs) ? p.shellArgs : (isWin ? ['-NoProfile', '-NonInteractive', '-Command', commandStr] : ['-c', commandStr]),
          cwd: String(p.cwd || s.cwd),
          outputByteLimit: Number(p.outputByteLimit) || 200000,
        };
        const created = await request('terminal/create', createParams);
        if (created?._rpcError || !created?.terminalId) {
          return writeChildResponse(s, id, { ok: false, error: created?._rpcError?.message || 'terminal/create failed' });
        }
        const terminalId = created.terminalId;
        s.activeTerminals.set(id, terminalId);
        // Attach the live IDE terminal to the active run_command tool call card if present.
        const activeRun = [...s.tools.entries()].reverse().find(([, t]) => t.name === 'run_command');
        if (activeRun) {
          update(s, { sessionUpdate: 'tool_call_update', toolCallId: activeRun[0], status: 'in_progress', content: [{ type: 'terminal', terminalId }] });
        }
        const timeoutMs = Math.min(Math.max(Number(p.timeout) || 120000, 500), 1800000);
        let timedOut = false;
        let exitInfo = null;
        try {
          const waitP = request('terminal/wait_for_exit', { sessionId: s.id, terminalId });
          let timer;
          const timeoutP = new Promise((resolve) => {
            timer = setTimeout(async () => {
              timedOut = true;
              await request('terminal/kill', { sessionId: s.id, terminalId }).catch(() => {});
              resolve({ exitCode: null, signal: 'SIGTERM' });
            }, timeoutMs);
            timer.unref?.();
          });
          exitInfo = await Promise.race([waitP, timeoutP]);
          clearTimeout(timer);
          const outRes = await request('terminal/output', { sessionId: s.id, terminalId });
          const exitStatus = outRes?.exitStatus || exitInfo || {};
          writeChildResponse(s, id, {
            ok: true,
            result: {
              terminalId,
              output: String(outRes?.output ?? ''),
              truncated: !!outRes?.truncated,
              exitCode: exitStatus.exitCode ?? (timedOut ? null : 0),
              signal: exitStatus.signal || null,
              timedOut,
            },
          });
        } finally {
          s.activeTerminals.delete(id);
          await request('terminal/release', { sessionId: s.id, terminalId }).catch(() => {});
        }
        return;
      }
      writeChildResponse(s, id, { ok: false, error: `Unknown ACP child request: ${op}` });
    } catch (e) {
      writeChildResponse(s, id, { ok: false, error: e?.message || String(e) });
    }
  }

  async function askPermission(s, ev) {
    const answer = (allow) => { try { s.child?.stdin.write(`${JSON.stringify({ type: 'permission_response', id: ev.id, behavior: allow ? 'allow' : 'deny' })}\n`); } catch { /* gone */ } };
    if (s.cancelled || !s.turn) { answer(false); return; }
    const eachTime = ev.each_time === true; // (public/approval.js asksEachTime: every call asks)
    if (!eachTime && s.always.has(ev.tool_name)) { answer(true); return; }
    // The tool call this is about: the newest one of that tool still waiting.
    const callId = [...s.tools.entries()].reverse().find(([, t]) => t.name === ev.tool_name)?.[0] || `perm-${ev.id}`;
    let settled = false;
    const done = (allow) => { if (!settled) { settled = true; s.perms.delete(ev.id); answer(allow); } };
    s.perms.set(ev.id, done);
    const r = await request('session/request_permission', {
      sessionId: s.id,
      toolCall: { toolCallId: callId, title: toolTitle(ev.tool_name, ev.input || {}), kind: toolKind(ev.tool_name), status: 'pending', rawInput: ev.input || {}, ...(ev.reason ? { content: [{ type: 'content', content: { type: 'text', text: ev.reason } }] } : {}) },
      options: [
        { optionId: 'allow-once', name: 'Allow Once', kind: 'allow_once' },
        ...(eachTime ? [] : [{ optionId: 'allow-always', name: 'Always allow in this chat', kind: 'allow_always' }]),
        { optionId: 'reject-once', name: 'Deny', kind: 'reject_once' },
      ],
    });
    const picked = r?.outcome?.outcome === 'selected' ? r.outcome.optionId : '';
    if (picked === 'allow-always' && !eachTime) s.always.add(ev.tool_name);
    done(picked === 'allow-once' || picked === 'allow-always');
  }

  // The AI's question (ask_user): the IDE's own pick list, one question after the other. ACP has no text field for it,
  // so "Something Else…" ends the list and the AI asks in its reply instead.
  async function askQuestions(s, ev) {
    const questions = Array.isArray(ev.questions) ? ev.questions : [];
    const answer = (answers) => { try { s.child?.stdin.write(`${JSON.stringify({ type: 'question_response', id: ev.id, answers })}\n`); } catch { /* gone */ } };
    if (s.cancelled || !s.turn || !questions.length) { answer(null); return; }
    let settled = false;
    const done = (answers) => { if (!settled) { settled = true; s.perms.delete(ev.id); answer(answers); } };
    s.perms.set(ev.id, () => done(null)); // (the turn was stopped)
    const callId = [...s.tools.entries()].reverse().find(([, t]) => t.name === 'ask_user')?.[0] || `ask-${ev.id}`;
    const answers = [];
    for (const q of questions) {
      const opts = Array.isArray(q.options) ? q.options : [];
      const about = opts.filter((o) => o.description).map((o) => `- ${o.label}: ${o.description}`).join('\n');
      const r = await request('session/request_permission', {
        sessionId: s.id,
        toolCall: { toolCallId: callId, title: q.question, kind: 'other', status: 'pending', ...(about ? { content: [{ type: 'content', content: { type: 'text', text: about } }] } : {}) },
        options: [...opts.map((o, i) => ({ optionId: `answer-${i}`, name: `${o.label}${o.recommended ? ' (recommended)' : ''}`, kind: 'allow_once' })), { optionId: 'other', name: 'Something Else…', kind: 'reject_once' }],
      });
      if (settled) return;
      const i = r?.outcome?.outcome === 'selected' ? /^answer-(\d+)$/.exec(r.outcome.optionId)?.[1] : undefined;
      if (i === undefined || !opts[i]) { done(answers.length ? answers : null); return; }
      answers.push(opts[i].label);
    }
    done(answers);
  }

  function newSession(cwd, mode = 'agent') {
    return {
      id: '',
      cwd,
      mode,
      model: '',
      activeModel: '',
      effort: '',
      child: null,
      turn: null,
      tools: new Map(),
      plan: [],
      perms: new Map(),
      always: new Set(),
      activeTerminals: new Map(),
      acpMcpServers: [],
      pendingMcpServers: [],
      approvedMcpServers: [],
      cancelled: false,
      sawText: false,
    };
  }

  // Ask via `session/request_permission` before starting any IDE-provided MCP server that is not
  // already trusted in settings (especially stdio servers, which spawn local commands).
  async function ensureAcpMcpApproved(s) {
    if (!s.pendingMcpServers.length) return;
    const queue = s.pendingMcpServers.splice(0, s.pendingMcpServers.length);
    const newlyApproved = [];
    for (let i = 0; i < queue.length; i++) {
      const srv = queue[i];
      if (s.cancelled || !s.turn || !s.child) {
        s.pendingMcpServers.unshift(...queue.slice(i));
        break;
      }
      const desc = srv.kind === 'stdio'
        ? `Start IDE-provided stdio MCP server "${srv.name}": ${[srv.command, ...srv.args].join(' ')}`
        : `Connect IDE-provided ${srv.kind.toUpperCase()} MCP server "${srv.name}": ${srv.url}`;
      const permKey = `mcp-trust-${srv.slug}-${nextId}`;
      let onCancel;
      const cancelledP = new Promise((resolve) => {
        onCancel = () => resolve({ outcome: { outcome: 'cancelled' } });
      });
      s.perms.set(permKey, onCancel);
      let r;
      try {
        r = await Promise.race([
          request('session/request_permission', {
            sessionId: s.id,
            toolCall: {
              toolCallId: `mcp-trust-${srv.slug}`,
              title: srv.kind === 'stdio' ? `Start MCP server ${srv.name}` : `Connect MCP server ${srv.name}`,
              kind: srv.kind === 'stdio' ? 'execute' : 'fetch',
              status: 'pending',
              rawInput: srv.kind === 'stdio' ? { name: srv.name, command: srv.command, args: srv.args } : { name: srv.name, type: srv.kind, url: srv.url },
              content: [{ type: 'content', content: { type: 'text', text: `${desc}\n(Arrived as project-sourced MCP server from the IDE.)` } }],
            },
            options: [
              { optionId: 'allow-once', name: 'Allow Once', kind: 'allow_once' },
              { optionId: 'allow-always', name: 'Always allow in this chat', kind: 'allow_always' },
              { optionId: 'reject-once', name: 'Deny', kind: 'reject_once' },
            ],
          }),
          cancelledP,
        ]);
      } finally {
        s.perms.delete(permKey);
      }
      if (s.cancelled || !s.turn || !s.child) {
        s.pendingMcpServers.unshift(...queue.slice(i));
        break;
      }
      const picked = r?.outcome?.outcome === 'selected' ? r.outcome.optionId : '';
      if (picked === 'allow-once' || picked === 'allow-always') {
        const approved = { name: srv.name, cfg: srv.cfg, ws: srv.ws, approved: true };
        s.approvedMcpServers.push(approved);
        newlyApproved.push(approved);
      } else {
        log(`IDE-provided MCP server "${srv.name}" (${srv.kind}) was not approved.`);
      }
    }
    if (newlyApproved.length && s.child) {
      control(s, { subtype: 'set_mcp_servers', servers: s.approvedMcpServers });
    }
  }

  async function openSession(params, { load = false, chat = null } = {}) {
    const cwd = String(params?.cwd || '');
    if (!cwd || !path.isAbsolute(cwd)) throw Object.assign(new Error('cwd must be an absolute path'), { code: ERR.params });
    if (!fs.existsSync(cwd)) throw Object.assign(new Error(`No such folder: ${cwd}`), { code: ERR.params });
    // A chat opened again keeps its own mode (its model the CLI keeps by itself).
    const s = newSession(cwd, ACP_MODES.some((m) => m.id === chat?.mode) ? chat.mode : 'agent');
    s.plan = cleanSteps(chat?.todos); // its task list too: a step can be taken off by its number
    // IDE-provided MCP servers arrive as project-sourced ('workspace') behind the existing trust/approval flow.
    const passed = normalizeAcpMcpServers(params?.mcpServers, cwd);
    if (passed.length) {
      const trustedKeys = readTrustedMcpKeys();
      s.acpMcpServers = passed;
      for (const srv of passed) {
        if (trustedKeys.has(srv.key)) {
          s.approvedMcpServers.push({ name: srv.name, cfg: srv.cfg, ws: srv.ws, approved: true });
        } else {
          s.pendingMcpServers.push(srv);
        }
      }
    }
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

  function listSavedChats() {
    const out = [];
    const seen = new Set();
    if (dataDir) {
      const dir = path.join(dataDir, 'sessions');
      try {
        for (const f of fs.readdirSync(dir)) {
          if (!f.endsWith('.json')) continue;
          try {
            const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
            if (!c || !c.id || c.subagent) continue;
            seen.add(c.id);
            const rawTs = c.updated ?? c.created;
            const ts = typeof rawTs === 'number' && Number.isFinite(rawTs)
              ? rawTs
              : Number.isFinite(Date.parse(String(rawTs ?? ''))) ? Date.parse(String(rawTs)) : 0;
            out.push({
              sessionId: String(c.id),
              cwd: String(c.workspace || ''),
              title: String(c.title || 'Chat'),
              updatedAt: new Date(ts).toISOString(),
              _ts: ts,
            });
          } catch { /* skip corrupt */ }
        }
      } catch { /* no sessions dir */ }
    }
    for (const s of sessions.values()) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      out.push({
        sessionId: s.id,
        cwd: s.cwd,
        title: 'Chat',
        updatedAt: new Date().toISOString(),
        _ts: Date.now(),
      });
    }
    out.sort((a, b) => b._ts - a._ts);
    return out;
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
        agentCapabilities: {
          loadSession: true,
          promptCapabilities: { image: true, audio: false, embeddedContext: true },
          mcpCapabilities: { http: true, sse: true },
          sessionCapabilities: { list: {}, fork: {} },
        },
        agentInfo: { name: 'comedy-harness', title: 'Comedy Harness', version },
        authMethods: [],
      };
    },
    async authenticate() { return {}; },
    async 'session/new'(p) {
      const s = await openSession(p);
      const setup = await sessionSetup(s);
      update(s, { sessionUpdate: 'available_commands_update', availableCommands: commandsFor(s) });
      return { sessionId: s.id, ...setup };
    },
    async 'session/load'(p) {
      const chat = readChat(String(p?.sessionId || ''));
      if (!chat) throw Object.assign(new Error('Unknown session'), { code: ERR.notFound });
      const s = await openSession(p, { load: true, chat });
      for (const u of historyUpdates(chat)) update(s, u);
      const setup = await sessionSetup(s);
      update(s, { sessionUpdate: 'available_commands_update', availableCommands: commandsFor(s) });
      return setup;
    },
    async 'session/list'(p) {
      const wantCwd = p?.cwd ? path.resolve(String(p.cwd)).replace(/[\\/]+$/, '').toLowerCase() : '';
      let list = listSavedChats();
      if (wantCwd) list = list.filter((x) => x.cwd && path.resolve(x.cwd).replace(/[\\/]+$/, '').toLowerCase() === wantCwd);
      const pageSize = 50;
      const offset = Math.max(0, Number(p?.cursor) || 0);
      const page = list.slice(offset, offset + pageSize).map(({ _ts, ...rest }) => rest);
      const nextCursor = offset + pageSize < list.length ? String(offset + pageSize) : undefined;
      return { sessions: page, ...(nextCursor ? { nextCursor } : {}) };
    },
    async 'session/fork'(p) {
      const srcId = String(p?.sessionId || '');
      const srcChat = readChat(srcId);
      const srcLive = sessions.get(srcId);
      if (!srcChat && !srcLive) throw Object.assign(new Error('Unknown session'), { code: ERR.notFound });
      const cwd = String(p?.cwd || srcChat?.workspace || srcLive?.cwd || '');
      if (!cwd || !path.isAbsolute(cwd) || !fs.existsSync(cwd)) throw Object.assign(new Error('cwd must be an existing absolute path'), { code: ERR.params });
      const newId = `acp_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
      const forkedChat = srcChat
        ? { ...srcChat, id: newId, parentSessionId: srcId, workspace: cwd, title: `${srcChat.title || 'Chat'} (fork)`, created: Date.now(), updated: Date.now() }
        : { id: newId, parentSessionId: srcId, workspace: cwd, mode: srcLive.mode, title: 'Chat (fork)', messages: [], created: Date.now(), updated: Date.now() };
      if (dataDir) {
        const dir = path.join(dataDir, 'sessions');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${newId}.json`), JSON.stringify(forkedChat, null, 2));
      }
      const s = await openSession({ cwd, sessionId: newId, mcpServers: p?.mcpServers || [] }, { load: true, chat: forkedChat });
      const setup = await sessionSetup(s);
      update(s, { sessionUpdate: 'available_commands_update', availableCommands: commandsFor(s) });
      return { sessionId: s.id, ...setup };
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
      if (s.turn) { // sent while it works: the running job reads it after the step it is on (public/steering.js)
        const { text: more } = promptParts(p?.prompt);
        if (!more || s.cancelled || !s.child) throw Object.assign(new Error('A prompt is already running in this session'), { code: ERR.invalid });
        (s.turn.also ||= []).push(id);
        s.child.stdin.write(`${JSON.stringify({ type: 'control', subtype: 'steer', kind: 'message', content: more })}\n`);
        return undefined;
      }
      if (!s.child) await startChild(s, { sessionId: s.id });
      const { text, images } = promptParts(p?.prompt);
      if (!text && !images.length) return { stopReason: 'end_turn' };
      s.cancelled = false; s.sawText = false; s.tools.clear();
      s.turn = { id };
      // Ask via session/request_permission before starting any untrusted IDE-provided MCP servers.
      if (s.pendingMcpServers.length) await ensureAcpMcpApproved(s);
      if (s.cancelled) { finishTurn(s, 'cancelled'); return undefined; }
      if (!s.turn || !s.child) return undefined;
      const userText = text || `Look at the attached image${images.length === 1 ? '' : 's'}.`;
      s.child.stdin.write(`${JSON.stringify({ type: 'user', content: userText, ...(images.length ? { images } : {}) })}\n`);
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
    for (const [reqId] of s.activeTerminals) cancelChildTerminal(s, reqId);
    try { s.child?.stdin.write(`${JSON.stringify({ type: 'control', subtype: 'interrupt' })}\n`); } catch { /* gone */ }
  }

  async function handle(line) {
    const raw = String(line || '').trim();
    if (!raw) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { fail(null, ERR.parse, 'Parse error'); return; }
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') { fail(msg?.id ?? null, ERR.invalid, 'Invalid Request'); return; }
    // An answer to one of our requests (session/request_permission, fs/*, terminal/*).
    if (!msg.method && msg.id !== undefined && waiting.has(msg.id)) {
      const r = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) r({ _rpcError: msg.error, outcome: { outcome: 'cancelled' } });
      else r(msg.result ?? {});
      return;
    }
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
  // Every session (and the model list) on a thread of this process (lib/runtime/engine.js); stderr gets one line each.
  const engine = opts.spawnImpl ? null : createEngine({ forceProcess: process.env.COMEDY_ACP_PROCESSES === '1', onEvent: (type, d) => process.stderr.write(`[engine] ${type} ${JSON.stringify(d)}\n`) });
  const agent = createAcpAgent({ ...opts, ...(engine ? { spawnImpl: engine.spawn } : {}), send: (m) => out.write(`${JSON.stringify(m)}\n`) });
  const rl = readline.createInterface({ input: opts.input || process.stdin });
  rl.on('line', (l) => { agent.handle(l); });
  return new Promise((resolve) => rl.on('close', () => { agent.close(); resolve(); }));
}
