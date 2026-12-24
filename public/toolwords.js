// What a tool call looks like and is called on screen: its icon, what the approval card says the agent wants to do, and
// the live words while it runs. The texts here are the app's own (scripts/i18n/en.txt has each of them).
import { hostOf, onlyReads } from './filetools.js';

// The icon of a tool, on its card and in the trace.
const TOOL_ICONS = {
  list_dir: 'folder', read_file: 'file', write_file: 'file', edit_file: 'pencil', multi_edit: 'pencil', apply_patch: 'code',
  lsp: 'code', repo_map: 'layers', run_code: 'code', screen_capture: 'eye', computer: 'monitor', create_image: 'image', create_sound: 'music', create_video: 'film', create_3d: 'box', user_browser: 'globe', run_e2e: 'check', batch_tools: 'zap', manage_task: 'terminal', read_tasks: 'terminal', create_artifact: 'sparkles', use_skill: 'box', find_guide: 'box', find_tool: 'search', create_skill: 'box',
  roll_dice: 'dice', flip_coin: 'coin', calculate: 'calc', detect_palette: 'palette', read_image_text: 'text', look_at_image: 'eye', pick_color: 'palette', listen_to_sound: 'music', view_chat_image: 'image', create_presentation: 'slides', create_document: 'file', create_spreadsheet: 'table',
  search_files: 'search', find_files: 'search', run_command: 'terminal', web_fetch: 'globe', web_interact: 'compass', web_search: 'search', find_images: 'image', search_chats: 'search', read_chat: 'file', read_chat_notes: 'note',
  inspect_frame: 'eye', scrub_clip: 'film', diff_frames: 'layers', test_copy: 'layers', rename_branch: 'git-branch', undo_changes: 'undo', sleep_timer: 'clock',
  move_file: 'arrow-right', copy_file: 'copy', delete_file: 'trash', rename_symbol: 'pencil', edit_document: 'file', create_pdf: 'file', edit_image: 'image', edit_media: 'film', read_database: 'table', http_request: 'globe', ask_secret: 'lock', manage_automations: 'clock',
  remember: 'brain', memory_write: 'brain', memory_list: 'brain', memory_read: 'brain', memory_forget: 'brain', project_memory: 'brain',
};
export const toolIcon = (name) => TOOL_ICONS[name] || (name.startsWith('rea_') ? 'cpu' : name.startsWith('mcp_') || name === 'manage_mcp' ? 'layers' : 'sliders');

// "The agent wants to …": the words after it. mcp: { tool, label } of an MCP server's tool.
const WANTS = {
  write_file: 'write a file', edit_file: 'edit a file', multi_edit: 'apply multiple edits', apply_patch: 'apply a patch',
  run_command: 'run a command', manage_task: 'manage a background task', web_fetch: 'fetch a web page',
  web_interact: 'interact with a web page', create_skill: 'create a skill', test_copy: 'make a throwaway copy of the project for testing', rename_branch: 'rename the branch', undo_changes: 'undo its changes',
  read_file: 'read a file', list_dir: 'list a folder', search_files: 'search files', find_files: 'find files',
  create_presentation: 'save a PowerPoint file', create_document: 'save a Word file', create_spreadsheet: 'save an Excel file', read_image_text: 'read an image file', detect_palette: 'read an image file', look_at_image: 'look at an image file', pick_color: 'pick colors from an image file',
  move_file: 'move a file or folder', copy_file: 'copy a file or folder', delete_file: 'delete a file or folder', rename_symbol: 'rename something everywhere in the code',
  create_pdf: 'save a PDF', edit_image: 'change a picture', read_database: 'look into a database file',
  remember: 'change a memory', memory_write: 'change a memory', memory_forget: 'delete a memory', project_memory: 'delete a note about this project', enter_worktree: 'work in a separate Git worktree',
};
const AUTOMATION_WANTS = { change: 'change an automation', pause: 'pause an automation', resume: 'turn an automation back on', run: 'run an automation now', delete: 'delete an automation', remove: 'delete an automation' };
export function wantsTo(name, args = {}, mcp = null) {
  if (name === 'edit_document') return onlyReads(name, args) ? 'read a file' : 'change a document';
  if (name === 'edit_media') return onlyReads(name, args) ? 'read a file' : 'change a sound or video file';
  if (name === 'http_request') return `send a request to ${hostOf(args.url) || 'a website'}`;
  if (name === 'manage_automations') return AUTOMATION_WANTS[String(args.action || '').toLowerCase()] || 'look at your automations';
  if (name === 'exit_worktree') return args.discard ? 'delete its worktree and everything it changed there' : 'leave its Git worktree';
  if (WANTS[name]) return WANTS[name];
  if (name.startsWith('rea_')) return `run REA’s ${name.slice(4)}`;
  if (mcp) return `use ${mcp.tool} from the MCP server “${mcp.label}”`;
  if (name === 'manage_mcp') return `${{ add: 'add and start', connect: 'start', remove: 'remove' }[args.action] || args.action} the MCP server “${args.name || ''}”`;
  return `use ${name}`;
}
// What a step on the computer does, for its card: "click Save", "type Ada → First name", "key ctrl+s". "+ 3": that many
// more steps in the same call.
export function computerPreview(a = {}) {
  const short = (x) => { const s = String(x ?? '').replace(/\s+/g, ' ').trim(); return s.length > 60 ? `${s.slice(0, 59)}…` : s; };
  const act = String(a.action || '');
  const where = a.target || (a.ref != null && a.ref !== '' ? `[${a.ref}]` : Array.isArray(a.coordinate) ? a.coordinate.join(', ') : '');
  const said = act === 'window' ? `${a.op || ''} ${a.window || ''}` : ['focus_window', 'elements'].includes(act) ? a.window : /click$|^move$|^drag$/.test(act) ? (where ? '' : a.text) : a.text;
  const more = Array.isArray(a.then) ? a.then.length : 0;
  return [act, [said, where].map(short).filter(Boolean).join(' → '), more ? `+ ${more}` : ''].filter(Boolean).join(' ');
}
// What the card shows of a command: the folder it runs in first, when that isn't the working folder.
export const shownCommand = (a = {}) => `${a.cwd ? `> cd ${a.cwd}\n` : ''}> ${a.command}`;

// The live words of the tools for files and data (public/filetools.js) while one runs: [what, detail], or null.
const baseName = (p) => String((Array.isArray(p) ? p[0] : p) || '').split(/[\\/]/).filter(Boolean).pop() || '';
export function fileToolDoing(name, a = {}) {
  switch (name) {
    case 'move_file': return ['Working', `moving ${baseName(a.path)}`];
    case 'copy_file': return ['Working', `copying ${baseName(a.path)}`];
    case 'delete_file': return ['Working', `deleting ${baseName(a.path)}`];
    case 'rename_symbol': return ['Working', `renaming ${a.symbol || ''}`.trim()];
    case 'edit_document': return onlyReads(name, a) ? ['Analyzing', `reading ${baseName(a.path)}`] : ['Working', `editing ${baseName(a.path)}`];
    case 'create_pdf': return ['Creating', 'a PDF'];
    case 'edit_image': return ['Working', `editing ${baseName(a.source)}`];
    case 'edit_media': return onlyReads(name, a) ? ['Analyzing', `reading ${baseName(a.source)}`] : ['Working', `editing ${baseName(a.source)}`];
    case 'read_database': return ['Analyzing', `reading ${baseName(a.path)}`];
    case 'http_request': return ['Browsing', hostOf(a.url)];
    case 'ask_secret': return ['Waiting', 'for your answer'];
    case 'manage_automations': return ['Working', 'on your automations'];
    default: return null;
  }
}
// What the approval card shows of one of these calls: plain lines a person can check, or '' (then: its arguments).
const lines = (...x) => x.filter(Boolean).join('\n');
export function callDetail(name, a = {}) {
  if (name === 'move_file' || name === 'copy_file') return lines(a.path, `→ ${a.to || ''}`);
  if (name === 'delete_file') return lines(...(Array.isArray(a.path) ? a.path : [a.path]).map((p) => `- ${p}`));
  if (name === 'rename_symbol') return lines(`${a.symbol || `${a.path}:${a.line || '?'}`} → ${a.new_name || ''}`, a.symbol && a.path);
  if (name === 'http_request') {
    const data = a.json !== undefined ? JSON.stringify(a.json, null, 2) : a.form ? JSON.stringify(a.form, null, 2) : String(a.body ?? '');
    return lines(`${String(a.method || (data ? 'POST' : 'GET')).toUpperCase()} ${a.url || ''}`, a.query && typeof a.query === 'object' && `? ${JSON.stringify(a.query)}`, ...Object.entries(a.headers && typeof a.headers === 'object' ? a.headers : {}).map(([k, v]) => `${k}: ${v}`), data && `\n${data.slice(0, 4000)}${data.length > 4000 ? '\n…' : ''}`);
  }
  return '';
}
