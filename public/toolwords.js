// What a tool call looks like and is called on screen: its icon, what the approval card says the agent wants to do, and
// the live words while it runs. The texts here are the app's own (scripts/i18n/en.txt has each of them).
import { hostOf, onlyReads } from './filetools.js';
import { MAKE_TOOL, OWN, isOwn, makeAction, ownName } from './owntools.js';
import { searchList } from './searchwords.js';

// The icon of a tool, on its card and in the trace.
const TOOL_ICONS = {
  list_dir: 'folder', read_file: 'file', read_attachment: 'file', write_file: 'file', edit_file: 'pencil', multi_edit: 'pencil', apply_patch: 'code',
  lsp: 'code', repo_map: 'layers', check_packages: 'shield', run_code: 'code', screen_capture: 'eye', computer: 'monitor', create_image: 'image', create_sound: 'music', create_video: 'film', create_3d: 'box', user_browser: 'globe', run_e2e: 'check', batch_tools: 'zap', manage_task: 'terminal', read_tasks: 'terminal', create_artifact: 'sparkles', use_skill: 'box', find_guide: 'box', find_tool: 'search', create_skill: 'box',
  count_and_sort: 'text', make_password: 'lock', make_qr: 'image', calculate_with_code: 'calc', stop_agent: 'stop',
  roll_dice: 'dice', flip_coin: 'coin', calculate: 'calc', detect_palette: 'palette', read_image_text: 'text', look_at_image: 'eye', pick_color: 'palette', listen_to_sound: 'music', view_chat_image: 'image', create_presentation: 'slides', create_document: 'file', create_spreadsheet: 'table',
  search_files: 'search', find_files: 'search', run_command: 'terminal', web_fetch: 'globe', web_interact: 'compass', web_search: 'search', find_images: 'image', search_chats: 'search', read_chat: 'file', read_chat_notes: 'note',
  inspect_frame: 'eye', scrub_clip: 'film', diff_frames: 'layers', test_copy: 'layers', benchmark: 'clock', rename_branch: 'git-branch', undo_changes: 'undo', sleep_timer: 'clock',
  move_file: 'arrow-right', copy_file: 'copy', delete_file: 'trash', rename_symbol: 'pencil', edit_document: 'file', create_pdf: 'file', edit_image: 'image', edit_media: 'film', read_database: 'table', http_request: 'globe', ask_secret: 'lock', manage_automations: 'clock', zip_files: 'box', download_file: 'download', system_info: 'cpu', app_help: 'help', manage_chats: 'chat', change_setting: 'sliders', remind_me: 'bell',
  remember: 'brain', memory_write: 'brain', memory_list: 'brain', memory_read: 'brain', memory_forget: 'brain', project_memory: 'brain',
};
export const toolIcon = (name) => { const n = String(name || ''); return (Object.hasOwn(TOOL_ICONS, n) && TOOL_ICONS[n]) || (n.startsWith('rea_') ? 'cpu' : isOwn(n) ? 'sliders' : n.startsWith('mcp_') || n === 'manage_mcp' ? 'layers' : 'sliders'); };

// "The agent wants to …": the words after it. mcp: { tool, label } of an MCP server's tool. Every tool that can ask has its words
// here or in BY_ACTION (scripts/checks/tool-texts.test.mjs): "use create_image" tells a person little about what they allow.
const WANTS = {
  write_file: 'write a file', edit_file: 'edit a file', multi_edit: 'apply multiple edits', apply_patch: 'apply a patch',
  run_command: 'run a command', manage_task: 'manage a background task', web_fetch: 'fetch a web page',
  web_interact: 'interact with a web page', create_skill: 'create a skill', make_tool: 'make or change a tool of its own', test_copy: 'make a throwaway copy of the project for testing', benchmark: 'measure how fast something is', rename_branch: 'rename the branch', undo_changes: 'undo its changes',
  read_file: 'read a file', list_dir: 'list a folder', search_files: 'search files', find_files: 'find files',
  create_presentation: 'save a PowerPoint file', create_document: 'save a Word file', create_spreadsheet: 'save an Excel file', read_image_text: 'read an image file', detect_palette: 'read an image file', look_at_image: 'look at an image file', pick_color: 'pick colors from an image file',
  move_file: 'move a file or folder', copy_file: 'copy a file or folder', delete_file: 'delete a file or folder', rename_symbol: 'rename something everywhere in the code',
  create_pdf: 'save a PDF', edit_image: 'change a picture', read_database: 'look into a database file',
  remember: 'change a memory', memory_write: 'change a memory', memory_forget: 'delete a memory', project_memory: 'delete a note about this project', enter_worktree: 'work in a separate Git worktree',
  notebook_edit: 'change a Jupyter notebook', batch_tools: 'read several files and pages at once', monitor: 'wait for something', read_terminal: 'read what your terminal shows',
  run_code: 'run JavaScript that uses its tools', run_e2e: 'test a web app from start to finish', lsp: 'look something up in the code', repo_map: 'look at how the project is laid out', check_packages: 'check the packages of the project', package_app: 'make an installer for an app',
  web_search: 'search the web', find_images: 'find pictures on the web', user_browser: 'use your own browser', github_watch_pr: 'watch a pull request',
  create_image: 'draw a picture', make_qr: 'make a QR code', create_sound: 'make a sound', create_video: 'make a video', create_3d: 'make something in 3D', create_artifact: 'make an artifact',
  note_create: 'make a note in Obsidian', note_append: 'add to a note in Obsidian', note_read: 'read a note in Obsidian', note_search: 'search your Obsidian vault', note_folders: 'list the folders of your Obsidian vault', note_link: 'link notes in Obsidian',
  system_info: 'look at what your computer is', change_setting: 'look at the settings', download_file: 'download a file',
  computer: 'see your screen and use your mouse and keyboard', screen_capture: 'take a screenshot of your screen', open_application: 'open an app, a file or a web address', list_windows: 'list the open windows', read_clipboard: 'read the clipboard', write_clipboard: 'copy text to the clipboard',
  delegate_task: 'give a part of the work to a helper agent', calculate: 'do exact math', roll_dice: 'roll dice', flip_coin: 'flip a coin', start_chess: 'start a game of chess', mcp_resources: 'look at what an MCP server offers',
  preview_start: 'start the project’s dev server', preview_stop: 'stop the project’s dev server', preview_list: 'look at the project’s dev server', preview_logs: 'look at the project’s dev server',
  preview_inspect: 'look at the project’s page', preview_snapshot: 'look at the project’s page', preview_screenshot: 'look at the project’s page', preview_console_logs: 'look at the project’s page', preview_network: 'look at the project’s page', preview_resize: 'look at the project’s page',
  preview_click: 'click and type on the project’s page', preview_fill: 'click and type on the project’s page', preview_eval: 'run its own JavaScript on the project’s page',
};
// A tool that looks at things and changes them too: the words for each action, and _ for the ones that only look.
const PULL_REQUESTS = { create: 'open a pull request', update: 'change a pull request', merge: 'merge a pull request', auto_merge: 'merge a pull request', comment: 'comment on a pull request', review: 'review a pull request', inline_comment: 'comment on a pull request', resolve_thread: 'change a pull request', checkout: 'switch to the branch of a pull request', _: 'look at pull requests' };
const ISSUES = { create: 'open an issue', update: 'change an issue', comment: 'comment on an issue', _: 'look at issues' };
const CHECKS = { rerun_failed: 'run failed checks again', cancel: 'stop checks that are running', trigger: 'start a GitHub workflow', _: 'look at checks' };
const REPOSITORIES = { clone: 'clone a repository', create: 'make a new repository', fork: 'fork a repository', _: 'look for repositories' };
const RELEASES = { create: 'publish a release', update: 'change a release', upload: 'add a file to a release', delete: 'delete a release', _: 'look at releases' };
const INBOX = { read: 'mark your notifications as read', done: 'mark your notifications as read', _: 'look at your notifications' }; const REPO_CODE = { _: 'read a repository' };
const BY_ACTION = {
  manage_chats: { rename: 'rename a chat', tag: 'change the tags of a chat', untag: 'change the tags of a chat', pin: 'pin a chat', unpin: 'unpin a chat', archive: 'archive a chat', unarchive: 'take a chat out of the archive', move: 'move a chat into a project', delete: 'delete a chat', restore: 'bring a deleted chat back', _: 'look at the list of your chats' },
  zip_files: { create: 'make a ZIP file', extract: 'unpack a ZIP file', _: 'look into a ZIP file' },
  note_edit: { rename: 'rename a note in Obsidian', move: 'move a note in Obsidian', delete: 'delete a note in Obsidian', _: 'change a note in Obsidian' },
  manage_automations: { change: 'change an automation', pause: 'pause an automation', resume: 'turn an automation back on', run: 'run an automation now', delete: 'delete an automation', remove: 'delete an automation', _: 'look at your automations' },
  manage_environment: { create: 'add an environment', update: 'change an environment', delete: 'delete an environment', run_setup: 'run an environment’s setup script', set_default: 'change an environment', add_dir: 'read another folder too', _: 'look at your environments' },
  github_prs: PULL_REQUESTS, forge_prs: PULL_REQUESTS, github_issues: ISSUES, forge_issues: ISSUES, github_checks: CHECKS, forge_checks: CHECKS, github_repos: REPOSITORIES, forge_repos: REPOSITORIES,
  github_releases: RELEASES, forge_releases: RELEASES, github_inbox: INBOX, forge_inbox: INBOX, github_code: REPO_CODE, forge_code: REPO_CODE,
};
// With the name of the server: these say what the call does with it.
const MCP_WANTS = { add: (name) => `add and start the MCP server “${name}”`, connect: (name) => `start the MCP server “${name}”`, remove: (name) => `remove the MCP server “${name}”` };
const own = (list, key) => (Object.hasOwn(list, key) ? list[key] : undefined); // (the model names the tool and the action: "constructor" is no entry)
export function wantsTo(name, args = {}, mcp = null) {
  if (name === 'edit_document') return onlyReads(name, args) ? 'read a file' : 'change a document';
  if (name === 'edit_media') return onlyReads(name, args) ? 'read a file' : 'change a sound or video file';
  if (name === 'http_request') return `send a request to ${hostOf(args.url) || 'a website'}`;
  const kinds = own(BY_ACTION, name);
  if (kinds) return own(kinds, String(args.action || '').toLowerCase()) || kinds._;
  if (name === 'monitor' && args.command) return WANTS.run_command; // (watching a command runs it)
  if (name === 'exit_worktree') return args.discard ? 'delete its worktree and everything it changed there' : 'leave its Git worktree';
  if (name === MAKE_TOOL && ownName(args.name)) return own(OWN_WANTS, makeAction(args))?.(`${OWN}${ownName(args.name)}`) || WANTS[name];
  if (own(WANTS, name)) return WANTS[name];
  if (isOwn(name)) return `use the tool “${name}”, which an AI made`;
  if (name.startsWith('rea_')) return `run REA’s ${name.slice(4)}`;
  if (mcp) return `use ${mcp.tool} from the MCP server “${mcp.label}”`;
  if (name === 'manage_mcp') return own(MCP_WANTS, args.action)?.(args.name || '') || 'look at your MCP servers';
  return `use ${name}`;
}
// Tools an AI made, and making one (public/owntools.js).
const OWN_WANTS = { create: (n) => `make the tool “${n}”`, change: (n) => `change the tool “${n}”`, delete: (n) => `delete the tool “${n}”`, undo: (n) => `put the tool “${n}” back to an older version`, try: (n) => `try the tool “${n}”`, on: (n) => `turn on the tool “${n}”`, off: (n) => `turn off the tool “${n}”` };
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
export const onFile = (doing, p) => { const name = baseName(p); return name ? `${doing} ${name}` : ''; }; // "reading shop.js"
export function fileToolDoing(name, a = {}) {
  switch (name) {
    case 'move_file': return ['Working', onFile('moving', a.path)];
    case 'copy_file': return ['Working', onFile('copying', a.path)];
    case 'delete_file': return ['Working', onFile('deleting', a.path)];
    case 'rename_symbol': return ['Working', a.symbol ? `renaming ${a.symbol}` : 'renaming something in the code'];
    case 'edit_document': return onlyReads(name, a) ? ['Analyzing', onFile('reading', a.path)] : ['Working', onFile('editing', a.path)];
    case 'create_pdf': return ['Creating', 'a PDF'];
    case 'edit_image': return ['Working', onFile('editing', a.source)];
    case 'edit_media': return onlyReads(name, a) ? ['Analyzing', onFile('reading', a.source)] : ['Working', onFile('editing', a.source)];
    case 'read_database': return ['Analyzing', onFile('reading', a.path)];
    case 'http_request': return ['Browsing', hostOf(a.url)];
    case 'ask_secret': return ['Waiting', 'for your answer'];
    case 'manage_automations': return ['Working', 'on your automations'];
    case 'download_file': return ['Working', onFile('downloading', String(a.url || '').split(/[?#]/)[0]) || 'downloading a file'];
    case 'zip_files': return onlyReads(name, a) ? ['Analyzing', onFile('reading', a.path)] : ['Working', String(a.action || '').toLowerCase() === 'create' ? 'making a ZIP file' : onFile('unpacking', a.path)];
    default: return null;
  }
}
// The live words of the other tools. Every tool has some, here or in liveStatus of public/app.js (scripts/checks/
// tool-texts.test.mjs): its name in the code ("create_image") tells a person little.
const PULLS = ['Working', 'on pull requests']; const ISSUE = ['Working', 'on issues']; const REPOS = ['Working', 'on repositories']; const RELEASE = ['Working', 'on releases']; const WAITING = ['Looking', 'at your notifications']; const REPO_READ = ['Reading', 'a repository'];
const NOTES = ['Working', 'on your notes']; const MEMORIES = ['Reading', 'its memories']; const REPEATS = ['Working', 'on the prompts that repeat'];
const DOING = {
  create_image: ['Creating', 'a picture'], create_sound: ['Creating', 'a sound'], create_video: ['Creating', 'a video'], create_3d: ['Creating', 'something in 3D'], start_chess: ['Creating', 'a chess board'],
  computer: ['Working', 'on your screen'], screen_capture: ['Looking', 'at your screen'], list_windows: ['Looking', 'at the open windows'], open_application: ['Working', 'opening an app'],
  read_clipboard: ['Reading', 'the clipboard'], write_clipboard: ['Working', 'copying text to the clipboard'], read_terminal: ['Reading', 'your terminal'],
  user_browser: ['Browsing', 'in your browser'], preview_server: ['Working', 'on the project’s dev server'], run_e2e: ['Working', 'testing the app from start to finish'], run_code: ['Working', 'running JavaScript'],
  lsp: ['Analyzing', 'looking something up in the code'], repo_map: ['Analyzing', 'how the project is laid out'], check_packages: ['Checking', 'the packages of the project'], mcp_resources: ['Reading', 'what an MCP server offers'],
  test_copy: ['Working', 'making a copy of the project for testing'], benchmark: ['Working', 'measuring how fast it is'], enter_worktree: ['Working', 'in a separate Git worktree'], exit_worktree: ['Working', 'in a separate Git worktree'], manage_environment: ['Working', 'on your environments'],
  github_prs: PULLS, forge_prs: PULLS, github_watch_pr: PULLS, github_issues: ISSUE, forge_issues: ISSUE, github_repos: REPOS, forge_repos: REPOS,
  github_releases: RELEASE, forge_releases: RELEASE, github_inbox: WAITING, forge_inbox: WAITING, github_code: REPO_READ, forge_code: REPO_READ,
  note_create: NOTES, note_append: NOTES, note_read: NOTES, note_search: NOTES, note_folders: NOTES, note_link: NOTES, note_edit: NOTES,
  app_help: ['Reading', 'the guide of this app'], manage_chats: ['Working', 'on your chats'], change_setting: ['Working', 'on a setting'], remind_me: ['Working', 'on your reminders'], system_info: ['Looking', 'at your computer'],
  memory_list: MEMORIES, memory_read: MEMORIES, memory_forget: ['Working', 'deleting a memory'],
  present_files: ['Working', 'showing you a file'], push_notification: ['Working', 'sending you a notification'], ask_user: ['Waiting', 'for your answer'],
  enter_plan_mode: ['Planning', ''], exit_plan_mode: ['Planning', ''], mark_chapter: ['Planning', ''], wrap_up: ['Working', 'finishing the job'],
  send_message: ['Writing', 'a message to another helper'], task_board: ['Working', 'on the team’s task list'], list_agents: ['Looking', 'at the running helpers'], stop_agent: ['Working', 'stopping a helper'],
  count_and_sort: ['Counting', ''], make_password: ['Creating', 'a password'], make_qr: ['Creating', 'a QR code'], calculate_with_code: ['Calculating', 'with a small program'],
  start_session: ['Working', 'starting another chat'], hand_off_task: ['Working', 'starting another chat'],
  cron_create: ['Scheduling', 'a prompt that repeats'], cron_list: REPEATS, cron_delete: REPEATS,
};
const ON_PAGE = [
  [/^(?:click|hover|type|fill|press|select|check|drag|dialog)$/, 'clicking and typing on the page'], [/^(?:screenshot|zoom|inspect|resize)$/, 'looking at the page'],
  [/^wait$/, 'waiting for the page'], [/^evaluate$/, 'running JavaScript on the page'],
];
export function toolDoing(name, a = {}) {
  if (name === 'web_interact') return ['Browsing', hostOf(a.url) || ON_PAGE.find(([re]) => re.test(a.action))?.[1] || 'reading the page'];
  if (name === 'manage_task') {
    const what = String(a.command || a.task_id || '').split('\n')[0].slice(0, 50);
    const map = { start: `starting ${what}`, status: `reading ${what}`, send_input: `typing into ${what}`, kill: `stopping ${what}` };
    const words = what && own(map, a.action);
    return ['Terminal', words || 'looking at the background programs'];
  }
  if (name === 'notebook_edit') return ['Working', onFile('editing', a.path)];
  if (name === 'web_search') return ['Searching', `the web for “${String(searchList(a)[0] || '').slice(0, 50)}”`];
  if (name === MAKE_TOOL) { const n = ownName(a.name); return [{ create: 'Creating', change: 'Writing' }[makeAction(a)] || 'Reading', n ? `the tool “${n.replace(/_/g, ' ')}”` : 'a tool']; }
  return own(DOING, name) || null;
}
// What the approval card shows of one of these calls: plain lines a person can check, or '' (then: its arguments).
const lines = (...x) => x.filter(Boolean).join('\n');
export function callDetail(name, a = {}) {
  if (name === 'move_file' || name === 'copy_file') return lines(a.path, `→ ${a.to || ''}`);
  if (name === 'delete_file') return lines(...(Array.isArray(a.path) ? a.path : [a.path]).map((p) => `- ${p}`));
  if (name === 'manage_chats') return lines([a.chats, a.chat].flat().filter(Boolean).join(', ') || a.query || '', a.title && `→ ${a.title}`, a.tags && `# ${[a.tags].flat().join(', ')}`, a.project && `→ ${a.project}`, a.older_than && `> ${a.older_than} d`);
  if (name === 'zip_files') return lines(a.path, ...[a.files ?? []].flat().map((f) => `- ${f}`), a.to && `→ ${a.to}`);
  if (name === 'note_edit') return lines(a.note, a.old_text && `- ${String(a.old_text).slice(0, 2000)}`, a.new_text !== undefined && `+ ${String(a.new_text).slice(0, 2000)}`, a.property && `${a.property}: ${a.value ?? ''}`, (a.to || a.folder) && `→ ${a.to || a.folder}`);
  if (name === 'make_qr') return lines(a.text, a.wifi?.name && `Wi-Fi: ${a.wifi.name}`, a.path && `→ ${a.path}`);
  if (name === 'rename_symbol') return lines(`${a.symbol || `${a.path}:${a.line || '?'}`} → ${a.new_name || ''}`, a.symbol && a.path);
  if (name === 'http_request') {
    const data = a.json !== undefined ? JSON.stringify(a.json, null, 2) : a.form ? JSON.stringify(a.form, null, 2) : String(a.body ?? '');
    return lines(`${String(a.method || (data ? 'POST' : 'GET')).toUpperCase()} ${a.url || ''}`, a.query && typeof a.query === 'object' && `? ${JSON.stringify(a.query)}`, ...Object.entries(a.headers && typeof a.headers === 'object' ? a.headers : {}).map(([k, v]) => `${k}: ${v}`), data && `\n${data.slice(0, 4000)}${data.length > 4000 ? '\n…' : ''}`);
  }
  return '';
}
