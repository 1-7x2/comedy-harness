// Tool call repair, shared by the app (app.js) and the terminal CLI (cli.js).
//
// What OpenCode does (mapped with Reverse Engineer Anything from OpenCode Desktop's opencode-cli.exe): a tool call
// that names no tool, or whose arguments do not fit the tool, is not dropped and does not end the turn. It goes back
// to the model as a clear, retryable error ("Tool 'x' not found. Available tools: ...", "Invalid parameters for tool
// 'x': ..."), and the model fixes its own call. Comedy Harness does that too, and first repairs the common slips:
// models trained on other harnesses call tools by those names (bash, read, write, edit, grep, ls) and with their
// argument names (filePath, oldString, cmd), and small models send numbers or booleans as text.

import { searchList } from './searchwords.js';
import { sameWishes } from './searchnarrow.js';
import { APP_TOOL_NAMES, fitAppCall } from './apptools.js';
import { wantsPackages } from './packagetool.js';
import { CALC_CODE, looksProgram, wantsBox } from './codebox.js';
import { pictureNames } from './drawnpictures.js';
import { asksExact } from './exactly.js';
import { wantsPassword, wantsPdf, wantsPhotoEdit, wantsQr } from './exactwords.js';
import { oneOrMore } from './weburls.js';
import { MAKE_TOOL, OWN_ASK, makeAction, nameOf } from './owntools.js';
import { wantsPictures } from './webpics.js';
import { undoAsked } from './undo.js';
import { realCall } from './toolchoice.js';
import { asksAboutMemory } from './memorykinds.js';
import { asksAboutTasks } from './pasttasks.js';
import { editsNote } from './noteask.js';
import { aboutElsewhere, asksApp, ownAnswer } from './ownask.js';

// Other harnesses' tool names -> Comedy Harness's tools.
export const TOOL_ALIASES = {
  bash: 'run_command', shell: 'run_command', sh: 'run_command', zsh: 'run_command', powershell: 'run_command', pwsh: 'run_command',
  cmd: 'run_command', terminal: 'run_command', exec: 'run_command', execute: 'run_command', execute_command: 'run_command',
  run: 'run_command', run_shell_command: 'run_command', run_terminal_cmd: 'run_command', run_in_terminal: 'run_command', command: 'run_command',
  read: 'read_file', cat: 'read_file', view: 'read_file', open: 'read_file', open_file: 'read_file', view_file: 'read_file', get_file: 'read_file', readfile: 'read_file', file_read: 'read_file',
  write: 'write_file', create_file: 'write_file', save_file: 'write_file', new_file: 'write_file', writefile: 'write_file', file_write: 'write_file', write_to_file: 'write_file',
  edit: 'edit_file', str_replace: 'edit_file', str_replace_editor: 'edit_file', str_replace_based_edit_tool: 'edit_file', replace: 'edit_file',
  replace_in_file: 'edit_file', search_replace: 'edit_file', update_file: 'edit_file', modify_file: 'edit_file', file_edit: 'edit_file', editfile: 'edit_file',
  ls: 'list_dir', list: 'list_dir', dir: 'list_dir', list_files: 'list_dir', list_directory: 'list_dir', listdir: 'list_dir', glob: 'find_files',
  grep: 'search_files', rg: 'search_files', search: 'search_files', find: 'find_files', find_file: 'find_files', search_code: 'search_files',
  codebase_search: 'search_files', grep_search: 'search_files', file_search: 'find_files', search_by_name: 'find_files', find_by_name: 'find_files',
  todo: 'todo_write', todowrite: 'todo_write', todo_list: 'todo_write', todos: 'todo_write', update_todos: 'todo_write', write_todos: 'todo_write', update_plan: 'todo_write',
  question: 'ask_user', ask: 'ask_user', ask_question: 'ask_user', ask_followup_question: 'ask_user',
  webfetch: 'web_fetch', fetch: 'web_fetch', fetch_url: 'web_fetch', browse: 'web_fetch', open_url: 'web_fetch',
  image_search: 'find_images', search_images: 'find_images', search_image: 'find_images', find_image: 'find_images', picture_search: 'find_images', find_pictures: 'find_images', web_images: 'find_images',
  websearch: 'web_search', google: 'web_search', search_web: 'web_search', internet_search: 'web_search',
  skill: 'find_guide', use_skill: 'find_guide', load_skill: 'find_guide', guide: 'find_guide', get_guide: 'find_guide', load_guide: 'find_guide', search_guides: 'find_guide', find_skill: 'find_guide', read_skill: 'find_guide',
  tool_search: 'find_tool', search_tools: 'find_tool', load_tool: 'find_tool', get_tool: 'find_tool', find_tools: 'find_tool', list_tools: 'find_tool', list_all_tools: 'find_tool', available_tools: 'find_tool', tools: 'find_tool',
  replace_lines: 'edit_file', edit_lines: 'edit_file',
  task: 'delegate_task', agent: 'delegate_task', subagent: 'delegate_task',
  multiedit: 'multi_edit', patch: 'apply_patch', applypatch: 'apply_patch', package: 'package_app', ship: 'package_app',
  ask_user_question: 'ask_user', askuserquestion: 'ask_user',
  enter_worktree: 'enter_worktree', enterworktree: 'enter_worktree', exit_worktree: 'exit_worktree', exitworktree: 'exit_worktree',
  enter_plan_mode: 'enter_plan_mode', enterplanmode: 'enter_plan_mode', exit_plan_mode: 'exit_plan_mode', exitplanmode: 'exit_plan_mode',
  cron_create: 'cron_create', croncreate: 'cron_create', cron_list: 'cron_list', cronlist: 'cron_list', cron_delete: 'cron_delete', crondelete: 'cron_delete',
  list_agents: 'list_agents', listagents: 'list_agents', list_peers: 'list_agents', listpeers: 'list_agents',
  schedule_wakeup: 'schedule_wakeup', schedulewakeup: 'schedule_wakeup',
  sleep: 'sleep_timer', wait: 'sleep_timer', timer: 'sleep_timer', set_timer: 'sleep_timer', settimer: 'sleep_timer', sleeptimer: 'sleep_timer', sleep_timer: 'sleep_timer', go_to_sleep: 'sleep_timer',
  list_mcp_resources: 'mcp_resources', read_mcp_resource: 'mcp_resources', list_mcp_resources_tool: 'mcp_resources', read_mcp_resource_tool: 'mcp_resources',
  send_user_file: 'present_files', senduserfile: 'present_files',
  push_notification: 'push_notification', pushnotification: 'push_notification',
  kill_shell: 'manage_task', kill_bash: 'manage_task', task_stop: 'manage_task',
  task_output: 'read_tasks', bash_output: 'read_tasks', shell_output: 'read_tasks', command_output: 'read_tasks', get_task_output: 'read_tasks', read_task: 'read_tasks', list_tasks: 'read_tasks', background_tasks: 'read_tasks', task_history: 'read_tasks', command_history: 'read_tasks',
  audit_packages: 'check_packages', audit_dependencies: 'check_packages', check_dependencies: 'check_packages', dependency_check: 'check_packages', dependency_audit: 'check_packages', npm_audit: 'check_packages', npm_outdated: 'check_packages', pip_audit: 'check_packages', security_audit: 'check_packages', check_vulnerabilities: 'check_packages', scan_dependencies: 'check_packages', outdated_packages: 'check_packages', package_check: 'check_packages', check_package: 'check_packages',
  bench: 'benchmark', measure: 'benchmark', measure_time: 'benchmark', measure_speed: 'benchmark', measure_performance: 'benchmark', time_command: 'benchmark', hyperfine: 'benchmark', performance_test: 'benchmark', speed_test: 'benchmark', profile: 'benchmark', token_speed: 'benchmark', tokens_per_second: 'benchmark',
  github_pr: 'github_prs', pull_request: 'github_prs', pull_requests: 'github_prs',
  github_issue: 'github_issues', github_ci: 'github_checks', github_actions: 'github_checks',
  get_file_contents: 'github_code', search_code: 'github_code', list_commits: 'github_code', get_commit: 'github_code', get_repository: 'github_code', read_repo: 'github_code', read_repository: 'github_code', github_read: 'github_code', github_file: 'github_code', github_search: 'github_code', gitlab_code: 'forge_code',
  github_release: 'github_releases', create_release: 'github_releases', list_releases: 'github_releases', get_latest_release: 'github_releases', get_release_by_tag: 'github_releases', gitlab_releases: 'forge_releases', github_notifications: 'github_inbox', list_notifications: 'github_inbox', create_repository: 'github_repos', fork_repository: 'github_repos', search_repositories: 'github_repos',
  watch_pr: 'github_watch_pr', watch_pull_request: 'github_watch_pr',
  environment: 'manage_environment', environments: 'manage_environment',
  mv: 'move_file', move: 'move_file', rename: 'move_file', rename_file: 'move_file', move_folder: 'move_file', rename_folder: 'move_file', movefile: 'move_file', file_move: 'move_file',
  cp: 'copy_file', copy: 'copy_file', copyfile: 'copy_file', duplicate_file: 'copy_file', copy_folder: 'copy_file',
  rm: 'delete_file', rmdir: 'delete_file', del: 'delete_file', unlink: 'delete_file', delete: 'delete_file', remove: 'delete_file', remove_file: 'delete_file', deletefile: 'delete_file', delete_folder: 'delete_file', remove_folder: 'delete_file', delete_directory: 'delete_file', trash: 'delete_file', file_delete: 'delete_file',
  mkdir: 'write_file', create_folder: 'write_file', create_directory: 'write_file', make_directory: 'write_file', touch: 'write_file',
  tree: 'list_dir', directory_tree: 'list_dir', list_folder: 'list_dir', read_many_files: 'batch_tools', multi_tool_use: 'batch_tools', parallel: 'batch_tools',
  rename_refactoring: 'rename_symbol', refactor_rename: 'rename_symbol', find_references: 'lsp', go_to_definition: 'lsp', goto_definition: 'lsp', diagnostics: 'lsp', get_errors: 'lsp', get_diagnostics: 'lsp', read_lints: 'lsp',
  curl: 'http_request', http: 'http_request', api_request: 'http_request', fetch_api: 'http_request', sqlite: 'read_database', sql: 'read_database', query_database: 'read_database', db_query: 'read_database',
  pdf: 'create_pdf', export_pdf: 'create_pdf', resize_image: 'edit_image', crop_image: 'edit_image', convert_image: 'edit_image', ffmpeg: 'edit_media', trim_video: 'edit_media', edit_video: 'edit_media', edit_audio: 'edit_media',
  edit_docx: 'edit_document', edit_excel: 'edit_document', edit_spreadsheet: 'edit_document', edit_presentation: 'edit_document',
  save_memory: 'remember', update_memory: 'remember', add_memory: 'remember', memory: 'remember', delete_memory: 'memory_forget', forget: 'memory_forget', recall: 'memory_list', list_memories: 'memory_list', read_memory: 'memory_read',
  project_notes: 'project_memory', save_note: 'project_memory', write_memory: 'project_memory', update_project_memory: 'project_memory', save_project_memory: 'project_memory', read_project_memory: 'project_memory',
  list_automations: 'manage_automations', automations: 'manage_automations', schedule: 'schedule_task', automation_create: 'schedule_task',
  reminder: 'remind_me', reminders: 'remind_me', set_reminder: 'remind_me', create_reminder: 'remind_me', add_reminder: 'remind_me', new_reminder: 'remind_me', make_reminder: 'remind_me', remind: 'remind_me', list_reminders: 'remind_me', delete_reminder: 'remind_me', set_alarm: 'remind_me', alarm: 'remind_me',
  rename_chat: 'manage_chats', archive_chat: 'manage_chats', delete_chat: 'manage_chats', pin_chat: 'manage_chats', tag_chat: 'manage_chats', move_chat: 'manage_chats', list_chats: 'manage_chats', chats: 'manage_chats', manage_conversations: 'manage_chats', list_conversations: 'manage_chats', rename_conversation: 'manage_chats', delete_conversation: 'manage_chats',
  settings: 'change_setting', setting: 'change_setting', set_setting: 'change_setting', update_setting: 'change_setting', update_settings: 'change_setting', change_settings: 'change_setting', get_settings: 'change_setting', list_settings: 'change_setting', set_model: 'change_setting', switch_model: 'change_setting', change_model: 'change_setting', set_effort: 'change_setting', configure: 'change_setting',
  help: 'app_help', get_help: 'app_help', app_guide: 'app_help', search_docs: 'app_help', read_docs: 'app_help', documentation: 'app_help', manual: 'app_help',
  get_system_info: 'system_info', system_information: 'system_info', sysinfo: 'system_info', hardware_info: 'system_info', pc_info: 'system_info', computer_info: 'system_info', get_disk_space: 'system_info', disk_usage: 'system_info', memory_usage: 'system_info', gpu_info: 'system_info', battery: 'system_info', system_status: 'system_info',
  zip: 'zip_files', unzip: 'zip_files', unzip_file: 'zip_files', zip_file: 'zip_files', extract_zip: 'zip_files', create_zip: 'zip_files', extract_archive: 'zip_files', create_archive: 'zip_files', unpack: 'zip_files', compress: 'zip_files', archive: 'zip_files', list_zip: 'zip_files', extract: 'zip_files',
  download: 'download_file', wget: 'download_file', save_url: 'download_file', download_url: 'download_file', file_download: 'download_file', save_from_web: 'download_file', download_image: 'download_file',
  edit_note: 'note_edit', update_note: 'note_edit', rename_note: 'note_edit', delete_note: 'note_edit', move_note: 'note_edit', note_rename: 'note_edit', note_delete: 'note_edit', note_move: 'note_edit', note_update: 'note_edit', set_note_property: 'note_edit',
  finish_plan: 'submit_plan', present_plan: 'submit_plan', plan_exit: 'submit_plan', submit_plan: 'exit_plan_mode', monitor_task: 'sleep_timer', wait_for: 'sleep_timer', await: 'sleep_timer', watch: 'sleep_timer',
  dev_server: 'preview_server', start_server: 'preview_server', browser: 'web_interact', browser_action: 'web_interact', screenshot: 'web_interact', notify: 'push_notification', clipboard: 'read_clipboard', get_password: 'ask_secret', request_secret: 'ask_secret',
  count_words: 'count_and_sort', word_count: 'count_and_sort', count: 'count_and_sort', count_characters: 'count_and_sort', sort_list: 'count_and_sort', sort: 'count_and_sort', shuffle: 'count_and_sort', shuffle_list: 'count_and_sort', random_choice: 'count_and_sort', pick_random: 'count_and_sort', random_number: 'count_and_sort', random: 'count_and_sort',
  generate_password: 'make_password', create_password: 'make_password', password: 'make_password', password_generator: 'make_password', random_password: 'make_password', generate_qr: 'make_qr', generate_qr_code: 'make_qr', create_qr: 'make_qr', create_qr_code: 'make_qr', make_qr_code: 'make_qr', qr_code: 'make_qr', qrcode: 'make_qr',
  run_code: 'calculate_with_code', python: 'calculate_with_code', run_python: 'calculate_with_code', code_interpreter: 'calculate_with_code', execute_code: 'calculate_with_code', code_execution: 'calculate_with_code', run_javascript: 'calculate_with_code', javascript: 'calculate_with_code', calculate_code: 'calculate_with_code',
  cancel_agent: 'stop_agent', kill_agent: 'stop_agent', stop_helper: 'stop_agent', stop_subagent: 'stop_agent', task_stop: 'stop_agent',
  undo: 'undo_changes', revert: 'undo_changes', revert_changes: 'undo_changes', rollback: 'undo_changes', roll_back: 'undo_changes', rewind: 'undo_changes',
};
// Other harnesses' argument names -> ours. Used only when the tool has the target and not the alias itself.
export const ARG_ALIASES = {
  file_path: 'path', filePath: 'path', filepath: 'path', file: 'path', filename: 'path', file_name: 'path', target_file: 'path',
  absolute_path: 'path', relative_path: 'path', dir: 'path', directory: 'path', dir_path: 'path', folder: 'path',
  oldString: 'old_string', old_str: 'old_string', old: 'old_string', old_text: 'old_string', search: 'old_string', find: 'old_string',
  newString: 'new_string', new_str: 'new_string', new: 'new_string', new_text: 'new_string', replace: 'new_string', replacement: 'new_string',
  '-A': 'context', '-B': 'context', '-C': 'context', context_lines: 'context', lines_around: 'context', caseSensitive: 'case_sensitive', case: 'case_sensitive', output_mode: 'output', head_limit: 'limit', max_results: 'limit', name_pattern: 'pattern', include: 'glob',
  replaceAll: 'replace_all', contents: 'content', text: 'content', data: 'content', body: 'content', code: 'content', file_text: 'content', content: 'text', memory_name: 'name',
  cmd: 'command', script: 'command', commandLine: 'command', command_line: 'command', shell_command: 'command',
  query: 'pattern', regex: 'pattern', search_term: 'pattern', url_to_fetch: 'url', link: 'url', question_text: 'question',
  name: 'query', skill: 'query', topic: 'query', tool: 'query', keywords: 'query',
  src: 'path', source_path: 'path', from: 'path', old_path: 'path', destination: 'to', dest: 'to', destination_path: 'to', target_path: 'to', new_path: 'to', dst: 'to',
  working_directory: 'cwd', workdir: 'cwd', working_dir: 'cwd', timeout: 'timeout_seconds', timeout_s: 'timeout_seconds', old_name: 'symbol', newName: 'new_name', db_path: 'path', database: 'path', statement: 'sql',
  taskId: 'task_id', bash_id: 'task_id', shell_id: 'task_id', id: 'task_id',
  startLine: 'start_line', line_start: 'start_line', from_line: 'start_line',
  endLine: 'end_line', line_end: 'end_line', to_line: 'end_line',
  element: 'target',
};

// Playwright-MCP-style browser tool names models often invent -> web_interact with the right action and arguments.
// Each entry maps the invented call's arguments onto web_interact's (ref/target/text/key/...). Applied only when
// web_interact is on offer and the invented name is not a real tool here.
export const BROWSER_TOOL_ACTIONS = {
  browser_navigate: (a) => ({ action: 'navigate', url: a.url }),
  browser_navigate_back: () => ({ action: 'back' }),
  browser_click: (a) => ({ action: 'click', ref: a.ref, target: a.element ?? a.target, button: a.button, double: a.doubleClick ?? a.double }),
  browser_hover: (a) => ({ action: 'hover', ref: a.ref, target: a.element ?? a.target }),
  browser_type: (a) => ({ action: 'type', ref: a.ref, target: a.element ?? a.target, text: a.text ?? a.value, submit: a.submit }),
  browser_press_key: (a) => ({ action: 'press', key: a.key }),
  browser_select_option: (a) => ({ action: 'select', ref: a.ref, target: a.element ?? a.target, value: Array.isArray(a.values) ? a.values[0] : a.value, label: a.label }),
  browser_snapshot: () => ({ action: 'snapshot' }),
  browser_take_screenshot: (a) => ({ action: 'screenshot', full: a.fullPage ?? a.full }),
  browser_wait_for: (a) => ({ action: 'wait', text: a.text, selector: a.selector, ms: a.time ?? a.ms, timeout_ms: a.timeout ?? a.timeout_ms }),
  browser_tabs: (a) => ({ action: a.action === 'new' ? 'open' : a.action === 'select' ? 'focus' : a.action === 'close' ? 'close' : 'tabs', url: a.url, tab: a.tab ?? (a.index != null ? `t${Number(a.index) + 1}` : undefined) }),
  browser_evaluate: (a) => ({ action: 'evaluate', js: a.function ?? a.js ?? a.expression }),
  browser_console_messages: () => ({ action: 'console' }),
  browser_network_requests: () => ({ action: 'network' }),
  browser_handle_dialog: (a) => ({ action: 'dialog', accept: a.accept, text: a.promptText ?? a.text }),
  browser_close: () => ({ action: 'close' }),
  browser_drag: (a) => ({ action: 'drag', ref: a.startRef ?? a.ref, to_ref: a.endRef ?? a.to_ref, x: a.x, y: a.y, to_x: a.to_x ?? a.endX, to_y: a.to_y ?? a.endY }),
  browser_resize: (a) => ({ action: 'resize', width: a.width, height: a.height, preset: a.preset }),
};

const MAKES_EMPTY = /^(?:mkdir|touch|(?:create|make)_?(?:folder|directory))$/i;
const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined);
const snake = (s) => String(s).replace(/^(functions|tools?)[.:]/i, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[\s.-]+/g, '_').replace(/_tool$/, '');

// tc: { id, name, args }. defs: the tools on offer, each { name, parameters } (a JSON schema). later: tools this
// mode allows that are not loaded yet (found with find_tool). A call to one of those is not an error: it comes back
// with `activate` set, the harness loads that tool for the chat, and the call runs.
// Returns the call with a repaired name and arguments, plus `error` when it still cannot run: the error text goes back
// to the model as that call's result.
export function repairToolCall(tc, defs, later = []) {
  const byName = new Map(defs.map((d) => [d.name, d]));
  const lazy = new Map(later.filter((d) => !byName.has(d.name)).map((d) => [d.name, d]));
  const known = (x) => byName.has(x) || lazy.has(x);
  const available = () => [...byName.keys()].join(', ');
  let name = String(tc?.name || '').trim();
  if (!known(name)) {
    const n = snake(name);
    const a1 = own(TOOL_ALIASES, n);
    const pick = [n, a1, own(TOOL_ALIASES, n.replace(/_/g, '')), a1 && own(TOOL_ALIASES, a1)].find((x) => x && known(x));
    if (pick) name = pick;
  }
  if (!known(name) && known(`rea_${snake(name)}`)) name = `rea_${snake(name)}`; // REA's own names (open_binary) are rea_open_binary here
  if (!known(name)) name = mcpName(name, [...byName.keys(), ...lazy.keys()]) || name; // an MCP tool by its own name, or written mcp__server__tool
  // A Playwright-MCP browser name (browser_click, browser_type, …) becomes web_interact with the matching action.
  let browserFix = null;
  const bAction = own(BROWSER_TOOL_ACTIONS, snake(name));
  if (!known(name) && known('web_interact') && bAction) { browserFix = bAction; name = 'web_interact'; }
  // A whole program given to "calculate" runs where programs run (public/codebox.js): gemma4:e4b wrote a good one, and got "Unexpected /" for it.
  if (name === 'calculate' && known(CALC_CODE) && looksProgram(tc.args?.expression ?? tc.args?.code)) { name = CALC_CODE; tc = { ...tc, args: { code: String(tc.args.expression ?? tc.args.code) } }; }
  const activate = !byName.has(name) && lazy.has(name) && !lazy.get(name).old ? name : undefined; // (an older name of a pair runs, but isn't loaded)
  const def = byName.get(name) || lazy.get(name);
  // Errors are one line with the exact call to make: small models act on a signature, not on an essay.
  if (!def) { const more = [...lazy.values()].filter((d) => !d.old).map((d) => d.name); return { ...tc, error: `Tool '${tc?.name || ''}' not found. Use one of: ${available()}${more.length ? `, ${more.join(', ')}` : ''}.` }; }
  if (activate) tc = { ...tc, activate };
  let raw = tc.args;
  if (typeof raw === 'string') raw = { _raw: raw };
  if (raw && typeof raw === 'object' && typeof raw._raw === 'string' && Object.keys(raw).length === 1) {
    const fixed = parseLooseJson(raw._raw);
    if (fixed && typeof fixed === 'object' && !Array.isArray(fixed)) raw = fixed;
    else return { ...tc, name, error: `Invalid call: the arguments were not valid JSON. Expected: ${signature(def)}` };
  }
  const args = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
  const props = def.parameters?.properties || {};
  // A model that wraps everything in one object ({"arguments": {...}} or {"input": {...}}) gets it unwrapped.
  const wrapped = Object.keys(args).length === 1 && ['arguments', 'args', 'input', 'parameters', 'params'].includes(Object.keys(args)[0]) && !own(props, Object.keys(args)[0]);
  if (wrapped) { const inner = args[Object.keys(args)[0]]; delete args[Object.keys(args)[0]]; Object.assign(args, typeof inner === 'string' ? (parseLooseJson(inner) || {}) : inner || {}); }
  for (const k of Object.keys(args)) args[k] = outOfFields(args[k], own(props, k));
  if (name === 'write_file' && MAKES_EMPTY.test(tc.name) && args.content === undefined) { args.content = ''; const k = ['path', ...Object.keys(args)].find((x) => typeof args[x] === 'string' && args[x]); if (k && !/^touch$/i.test(tc.name)) args[k] = `${args[k].replace(/[\\/]+$/, '')}/`; } // (a folder is made by writing nothing to its name)
  if (browserFix) { const mapped = browserFix(args); for (const k of Object.keys(args)) delete args[k]; Object.assign(args, mapped); }
  if (name === 'web_interact' && !args.action && args.url) args.action = 'navigate'; // (an address alone: open it)
  if (name === 'web_interact' && String(args.action || '').trim().toLowerCase() === 'press' && !args.key && (args.value || args.text)) {
    args.key = args.value ?? args.text;
    delete args.value;
    delete args.text;
  }
  if (name === 'computer') {
    const fixComp = (a) => {
      if (!a || typeof a !== 'object') return;
      const act = String(a.action || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (/^(?:open_?application|openapp|launch_?app(?:lication)?|start_?app)$/.test(act)) a.action = 'open_app';
      if (a.action === 'open_app' && !a.text && !a.target) {
        const app = a.app ?? a.app_name ?? a.application;
        if (app) { a.text = app; delete a.app; delete a.app_name; delete a.application; }
      }
      if (Array.isArray(a.then)) a.then.forEach(fixComp);
    };
    fixComp(args);
  }
  if (name === 'edit_image') { const s = pictureNames(typeof args.source === 'string' ? args.source : typeof args.image === 'string' ? args.image : ''); if (s.length > 1) { delete args.image; args.source = s[0]; args.join = [...s.slice(1), ...(Array.isArray(args.join) ? args.join : args.join ? [args.join] : [])]; } if (typeof args.join === 'string' && !/^\s*\[/.test(args.join)) args.join = pictureNames(args.join); }
  if (Object.hasOwn(BOX, name)) boxed(args, props, ...BOX[name]);
  if (name === MAKE_TOOL) { if (!args.action) args.action = makeAction(args); if (!args.name) { const n = nameOf(args); if (n) args.name = n; } } // (the card names the tool, so it has a name from here on)
  // One search or several, under whatever name a model knows from elsewhere: always the list (public/searchwords.js).
  if (name === 'web_search' && own(props, 'queries')) {
    const list = searchList({ queries: args.queries, query: args.query ?? args.q ?? args.search_query ?? args.search_queries ?? args.search ?? args.searches ?? args.search_term ?? args.keywords ?? args.question });
    if (list.length) { args.queries = list; for (const k of ['query', 'q', 'search_query', 'search_queries', 'search', 'searches', 'search_term', 'keywords', 'question']) delete args[k]; }
    sameWishes(args); // (allowed_domains, recency … -> site, since)
  }
  if (name === 'web_fetch') oneOrMore(args); // (url, urls, a question)
  { const fit = fitAppCall(name, args); for (const k of Object.keys(args)) delete args[k]; Object.assign(args, fit); } // (the tools about the app itself: public/apptools.js)
  for (const k of Object.keys(args)) {
    if (own(props, k)) continue;
    const to = own(ARG_ALIASES, k) || own(ARG_ALIASES, snake(k)) || (own(props, snake(k)) ? snake(k) : null);
    if (to && own(props, to) && args[to] === undefined) { args[to] = to === 'timeout_seconds' && Number(args[k]) >= 1000 ? Math.round(Number(args[k]) / 1000) : args[k]; delete args[k]; } // (elsewhere a timeout is in milliseconds)
  }
  // Lines given as start and end where the tool takes a first line and how many (read_file).
  if (props.offset && props.limit && !props.start_line && !props.end_line) {
    const from = Number(args.start_line ?? args.startLine); const to = Number(args.end_line ?? args.endLine);
    if (from >= 1 && args.offset === undefined) args.offset = from;
    if (to >= 1 && args.limit === undefined) args.limit = Math.max(1, to - (Number(args.offset) || 1) + 1);
    if (from >= 1 || to >= 1) for (const k of ['start_line', 'startLine', 'end_line', 'endLine']) delete args[k];
  }
  // One required argument missing, and exactly one argument the tool does not know, holding text: that is it
  // (gemma4:e4b called open_application with {"app_name": "Discord"} and was told it "needs target").
  const req = def.parameters?.required || [];
  const unknown = Object.keys(args).filter((k) => !own(props, k));
  const lacking = req.filter((k) => args[k] === undefined || args[k] === null || args[k] === '');
  if (lacking.length === 1 && unknown.length === 1 && own(props, lacking[0])?.type === 'string' && ['string', 'number'].includes(typeof args[unknown[0]])) {
    args[lacking[0]] = args[unknown[0]]; delete args[unknown[0]];
  }
  for (const [k, spec] of Object.entries(props)) {
    const v = args[k];
    if (v === undefined || v === null) continue;
    args[k] = coerce(v, spec, k);
  }
  if ('attached' in args && !Object.hasOwn(props, 'attached')) delete args.attached; // (what the chat has attached comes from the app, never from a model: drawnpictures.js, codebox.js)
  const missing = (def.parameters?.required || []).filter((k) => args[k] === undefined || args[k] === null || (args[k] === '' && k !== 'new_string' && k !== 'content'));
  if (missing.length) return { ...tc, name, args, error: `Invalid call: ${name} needs ${missing.map((k) => `"${k}"`).join(' and ')}. Expected: ${signature(def)}` };
  const ignored = MCP_LIKE.test(name) || def.server || def.parameters?.additionalProperties === true ? [] : Object.keys(args).filter((k) => !own(props, k) && !SAID_ASIDE.test(k) && !own(TAKES_TOO, name)?.includes(k) && said(args[k]));
  const real = realCall(name, args, known); // one name of a pair that means the other one's work (public/toolchoice.js)
  if (real?.error) return { ...tc, name, args, error: `Invalid call: ${real.error}` };
  return { ...tc, name, args, ...real, ...(ignored.length ? { ignored: ignoredNote(name, ignored, props) } : {}) };
}
// Settings a tool doesn't have are not dropped in silence: the answer starts with this, so the model does not believe
// that its command ran in the folder it named (public/turnloop.js). What models only say beside a call is left alone.
// Settings a tool takes although its description leaves them out (scripts/checks/toolcalls.test.mjs compares this with the tools).
// A part too deep to spell out stands in a small model's definition as "fields: a, b" (public/schema.js), and gemma4:e4b sent { "fields": { "a": …, "b": … } } in ten of ten answers (2027-01-02).
function outOfFields(v, sc, n = 0) {
  if (!v || typeof v !== 'object' || !sc || typeof sc !== 'object' || n > 8) return v;
  if (Array.isArray(v)) return sc.items ? v.map((x) => outOfFields(x, sc.items, n + 1)) : v;
  const props = sc.properties; if (!props) return v; const f = Array.isArray(v.fields) && v.fields.length === 1 ? v.fields[0] : v.fields;
  if (f && typeof f === 'object' && !Array.isArray(f) && !own(props, 'fields') && Object.keys(f).some((k) => own(props, k))) { const { fields, ...rest } = v; v = { ...f, ...rest }; }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, outOfFields(x, own(props, k), n + 1)]));
}
export const TAKES_TOO = {
  web_search: ['query', 'not_site'], web_fetch: ['pages', 'sheet'], roll_dice: ['expression'], calculate: ['expressions', 'question'], look_at_image: ['findText'], pick_color: ['findText'], create_presentation: ['filename'], create_document: ['filename'], create_spreadsheet: ['filename'],
  github_prs: ['branch', 'commit_title', 'commit_message', 'comments', 'side'], github_issues: ['limit', 'assignees'], github_checks: ['status', 'limit', 'inputs'], github_repos: ['limit', 'org', 'readme'], github_code: ['branch', 'query', 'sha', 'author', 'since'], github_releases: ['version', 'limit'], github_inbox: ['limit'], forge_code: ['forge', 'remote_url', 'branch', 'query', 'sha', 'author', 'since'], forge_releases: ['forge', 'remote_url', 'version', 'limit'], forge_inbox: ['forge', 'remote_url', 'limit'], forge_prs: ['branch', 'commit_title', 'commit_message'], forge_issues: ['limit'], forge_checks: ['status', 'limit'], forge_repos: ['limit', 'org', 'readme', 'description'],
  manage_environment: ['internet_policy', 'default_permission', 'new_name', 'archived', 'path'], preview_stop: ['serverId'], preview_logs: ['serverId'], preview_resize: ['mobile', 'reset'], preview_fill: ['target', 'text'], preview_eval: ['code', 'expression'],
  read_terminal: ['id'], read_tasks: ['query'], open_application: ['path', 'app', 'name', 'application'], present_files: ['path'], push_notification: ['message'], find_guide: ['name'],
  // The editing tools of public/filetools.js know other spellings of theirs (callFiles).
  note_edit: ['title', 'name', 'old_string', 'new_string', 'find', 'replace', 'content', 'replace_all', 'new_name', 'new_title'], zip_files: ['sources', 'source', 'folder'], download_file: ['to'], manage_chats: ['with_tag'], remind_me: ['every', 'days'],
  count_and_sort: ['items', 'list', 'source', 'order', 'min', 'max', 'n', 'amount', 'operation', 'mode'], make_password: ['type', 'words', 'digits', 'size'], make_qr: ['url', 'content', 'data', 'ssid', 'password'], list_agents: ['name'], stop_agent: ['name', 'id'], calculate_with_code: ['script', 'javascript', 'attached'],
  move_file: ['destination', 'new_path'], copy_file: ['destination', 'new_path'], edit_document: ['edits', 'change'], create_pdf: ['file', 'url'], edit_image: ['image'], edit_media: ['sources', 'files'],
};
const MCP_LIKE = /^(?:mcp|rea)_/; const SAID_ASIDE = /^(?:_.*|description|explanation|reason|reasoning|rationale|thoughts?|thinking|purpose|intent|comment|summary|tool_?(?:action|summary|name|call_id)|requires_?approval|safe_?to_?auto_?run)$/i;
const said = (v) => v !== undefined && v !== null && v !== '' && v !== false && !(typeof v === 'object' && !Object.keys(v).length);
// A whole workbook, document or deck without the box around it: { title, sheets: […] }. And what stands beside the box belongs into it. (qwen3.5:4b gave
// title and sheets beside workbook: the file was made, it heard "this was done without them", wrote over it, and deleted it in the end, 2027-01-02.)
const BOX = { create_spreadsheet: ['workbook', ['sheets', 'columns', 'rows', 'data']], create_document: ['document', ['content', 'markdown', 'text', 'sections', 'body']], create_presentation: ['deck', ['slides']] };
const opened = (v) => { if (typeof v !== 'string' || !/^\s*[{[]/.test(v)) return v; const o = parseLooseJson(v); return o && typeof o === 'object' ? o : v; };
function boxed(args, props, box, holds) {
  if (!Object.hasOwn(props, box)) return; const out = Object.keys(args).filter((k) => k !== box && !Object.hasOwn(props, k)); let in1 = opened(args[box]); if (Array.isArray(in1)) in1 = { [holds[0]]: in1 };
  if (!in1 || typeof in1 !== 'object' || !Object.keys(in1).length) { if (!out.some((k) => holds.includes(k)) || (in1 && typeof in1 === 'string')) return; in1 = {}; }
  args[box] = { ...in1 }; for (const k of ['sheets', 'slides', 'rows', 'columns', 'data']) args[box][k] = opened(args[box][k]); for (const k of Object.keys(args[box])) if (args[box][k] === undefined) delete args[box][k]; for (const k of out) { const v = opened(args[k]); if (args[box][k] === undefined || args[box][k] === '') args[box][k] = v; delete args[k]; }
}
const ignoredNote = (name, keys, props) => `(${name} has no setting ${keys.map((k) => `"${k}"`).join(' or ')}: this was done without ${keys.length === 1 ? 'it' : 'them'}. It takes ${Object.keys(props).join(', ') || 'no settings'}.)`;

// The call as one line: edit_file(path, new_string, old_string?, replace_all?: boolean, start_line?: integer).
export function signature(def) {
  const props = def?.parameters?.properties || {};
  const req = new Set(def?.parameters?.required || []);
  const parts = Object.entries(props).sort(([a], [b]) => (req.has(b) ? 1 : 0) - (req.has(a) ? 1 : 0))
    .map(([k, v]) => `${k}${req.has(k) ? '' : '?'}${v.type && v.type !== 'string' ? `: ${v.type}${v.type === 'array' && v.items?.type ? ` of ${v.items.type}` : ''}` : ''}${v.enum ? ` (${v.enum.join('|')})` : ''}`);
  return `${def?.name || 'tool'}(${parts.join(', ')})`;
}

// One value made to fit its schema type: the slips small models make with types.
function coerce(v, spec, key) {
  const t = spec?.type;
  if (t === 'string') {
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) return v.every((x) => typeof x !== 'object' || x === null) ? v.join(key === 'command' ? ' ' : '\n') : JSON.stringify(v, null, 2); // content sent as a list of lines
    if (v && typeof v === 'object') return JSON.stringify(v, null, 2); // package.json content sent as an object
    if (typeof v === 'string' && ['path', 'url', 'folder', 'file'].includes(key)) return v.trim().replace(/^[`'"]+|[`'"]+$/g, ''); // `calc.js`, 'calc.js'
    return v;
  }
  if (t === 'boolean') {
    if (typeof v === 'string') return /^(true|yes|y|1|on)$/i.test(v.trim());
    if (typeof v === 'number') return v !== 0;
    return v;
  }
  if (t === 'integer' || t === 'number') {
    if (typeof v === 'string') { const m = /-?\d+(\.\d+)?/.exec(v); if (m) return t === 'integer' ? Math.round(Number(m[0])) : Number(m[0]); }
    if (Array.isArray(v) && typeof v[0] === 'number') return v[0];
    return v;
  }
  if (t === 'array') {
    if (Array.isArray(v)) return v.map((x) => (spec.items ? coerce(x, spec.items) : x));
    if (typeof v === 'string') {
      const p = parseLooseJson(v);
      if (Array.isArray(p)) return p;
      if (p && typeof p === 'object' && spec.items?.type === 'object') return [p];
      if (spec.items?.type === 'object') return [v];
      return v.split(/\s*[,\n]\s*/).map((x) => x.trim()).filter(Boolean); // "a.js, b.js" -> ["a.js", "b.js"]
    }
    if (v && typeof v === 'object') return [v]; // one edit sent without its list
    return [v];
  }
  if (t === 'object' && typeof v === 'string') { const p = parseLooseJson(v); return p && typeof p === 'object' ? p : v; }
  return v;
}

// ---------------------------------------------------------------- JSON repair
// Broken JSON from a small model, repaired before it is parsed: code fences and text around the object, trailing
// commas, comments, single quotes, unquoted keys, Python True/False/None, raw line breaks and tabs inside strings,
// Windows paths with single backslashes (C:\Users), quotes inside strings that were not escaped, and closing quotes
// and brackets left off at the end. Returns the parsed value, or null.
export function parseLooseJson(text) {
  if (text && typeof text === 'object') return text;
  let s = String(text ?? '').trim();
  if (!s) return null;
  try { return JSON.parse(s); } catch { /* repair below */ }
  s = s.replace(/^```[a-z]*\s*/i, '').replace(/\s*```\s*$/, '').replace(/<\/?tool_call>/g, '').trim();
  const first = s.search(/[{[]/);
  if (first > 0) s = s.slice(first);
  const fixed = repairJsonText(s);
  try { return JSON.parse(fixed); } catch { /* try cutting trailing junk */ }
  let tries = 0;
  for (let end = fixed.length - 1; end > 1 && tries < 40; end--) {
    if (fixed[end] !== '}' && fixed[end] !== ']') continue;
    tries++;
    try { return JSON.parse(fixed.slice(0, end + 1)); } catch { /* keep looking */ }
  }
  return null;
}
export function repairJsonText(src) {
  let out = '';
  const stack = [];
  let inStr = false; let q = '"';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (c === '\\') {
        const n = src[i + 1];
        if (n === undefined) { out += '\\\\'; continue; }
        if ('"\\/bfnrtu'.includes(n) && !(n === 'u' && !/^[0-9a-fA-F]{4}$/.test(src.slice(i + 2, i + 6)))) { out += c + n; i++; continue; }
        if (n === "'" ) { out += "'"; i++; continue; }
        out += '\\\\'; continue; // C:\Users -> C:\\Users
      }
      if (c === q) {
        // A quote followed by something that cannot come after a string was meant as text: escape it.
        let k = i + 1; while (k < src.length && /\s/.test(src[k])) k++;
        const nx = src[k];
        if (nx === undefined || nx === ',' || nx === '}' || nx === ']' || nx === ':') { out += '"'; inStr = false; continue; }
        out += '\\"'; continue;
      }
      if (c === '"' && q === "'") { out += '\\"'; continue; }
      if (c === '\n') { out += '\\n'; continue; }
      if (c === '\r') { out += '\\r'; continue; }
      if (c === '\t') { out += '\\t'; continue; }
      out += c; continue;
    }
    if (c === '"' || c === "'") { inStr = true; q = c; out += '"'; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 1; continue; }
    if (c === '{' || c === '[') { stack.push(c === '{' ? '}' : ']'); out += c; continue; }
    if (c === '}' || c === ']') {
      out = out.replace(/,\s*$/, ''); // trailing comma
      while (stack.length && stack.at(-1) !== c) out += stack.pop(); // a bracket closed too early: close the inner ones
      if (stack.length) stack.pop();
      out += c; continue;
    }
    if (/[A-Za-z_$]/.test(c)) { // a bare word: a key without quotes, or True/False/None
      let k = i; while (k < src.length && /[\w$-]/.test(src[k])) k++;
      const word = src.slice(i, k);
      let j = k; while (j < src.length && /\s/.test(src[j])) j++;
      if (src[j] === ':' && stack.at(-1) === '}') out += JSON.stringify(word);
      else out += own({ True: 'true', False: 'false', None: 'null', undefined: 'null', NaN: 'null' }, word) ?? word;
      i = k - 1; continue;
    }
    out += c;
  }
  if (inStr) out += '"';
  out = out.replace(/,\s*$/, '');
  while (stack.length) out += stack.pop();
  return out;
}

// Desktop apps people name. With a verb that opens one ("open my Discord", "launch Spotify") they load
// open_application; with something to do in it ("…and write test", "type hello in Notepad") the computer tool too.
const APP_NAMES = 'discord|spotify|steam|whats ?app|telegram|slack|teams|microsoft teams|zoom|skype|signal|messenger|notepad|paint|calculator|calc|settings|control panel|task manager|file explorer|explorer|chrome|google chrome|edge|microsoft edge|firefox|brave|opera|word|excel|powerpoint|outlook|onenote|obs|obs studio|vlc|photoshop|blender|unity|vs ?code|visual studio( code)?|windows terminal|command prompt|epic games|roblox|minecraft|notion|obsidian|figma|canva|audacity|gimp|krita|snipping tool|camera|photos|microsoft store|xbox|itunes|netflix|bluestacks|wechat|viber|thunderbird|libreoffice|premiere|davinci resolve|capcut|clipchamp';
const OPEN_VERB = '(?:open|launch|start|start up|run|fire up|bring up|switch to|go to|restart|reopen|re-open)';
export const OPEN_APP = new RegExp(`\\b${OPEN_VERB}\\s+(?:up\\s+)?(?:(?:my|the)\\s+)?(?:(?:${APP_NAMES})\\b|(?!(?:files?|folders?|projects?|repo|code|tests?|server|script|terminal|command|build|app|website|site|page|link|url|pr|issue|branch|notes?|vault|tab|window)\\b)[\\w.-]+\\s+(?:app|application|program)\\b)|\\bopen\\s+(?:up\\s+)?my\\s+(?!(?:files?|folders?|projects?|repo|code|notes?|vault|tests?|pr|branch)\\b)[\\w.-]{3,}`, 'i');
export const APP_WORK = new RegExp(`(?:${OPEN_APP.source})[^.!?\\n]{0,80}\\b(?:and|then|to)\\b[^.!?\\n]{0,60}\\b(?:write|type|send|message|text|post|reply|click|press|play|pause|skip|search|join|call|select|scroll|draw|fill|enter|log ?in|sign ?in|chat|tell|say|record|stream|watch|listen|change|turn|set)\\b|\\b(?:close|quit|exit|minimi[sz]e|maximi[sz]e)\\s+(?:my\\s+|the\\s+)?(?:${APP_NAMES})\\b|\\b(?:write|type|send|post|message|play|search|draw)\\b[^.!?\\n]{0,60}\\b(?:in|on|into|with)\\s+(?:my\\s+|the\\s+)?(?:${APP_NAMES})\\b`, 'i');

// A message that asks to see a page: a screenshot, or what a page or site looks like (a few languages).
export const SHOT_WORDS = /(?<![\p{L}\p{N}])(screen ?shots?|screen ?caps?|screen ?grabs?|snapshots? of|capture (it|this|that|the (page|site|website|screen))|take a (picture|photo|pic) of|what (does )?(it|this|that|the (page|site|website)) looks? like|how (it|the (page|site|website)) looks?|tangkapan layar|ss-?in|ss (web|page|halaman|situs)|captura de pantalla|bildschirmfoto|capture d['’]écran|スクリーンショット|截图)(?![\p{L}\p{N}])/iu;
// A message that says MCP (Model Context Protocol).
const MCP_SAID = /(?<![\p{L}\p{N}])(?:MCP|model context protocol)(?![\p{L}\p{N}])/iu;
// A link that looks like an MCP server's address: its path ends in /mcp or /sse, or its host starts with mcp.
// Pasting one is asking to connect it, even when the message never says "MCP" (small models don't).
export const MCP_URL_RE = /https?:\/\/(?:mcp\.[^\s<>"']+|[^\s<>"']+?\/(?:mcp|sse)\/?(?=[\s<>"')\]},;!?]|$))/i;
const MCP_ASKED = new RegExp(`${MCP_SAID.source}|${MCP_URL_RE.source}`, 'iu');
// Messages about REA (Reverse Engineer Anything): its name, or what it is for.
export const REA_WORDS = /\b(rea|reverse[- ]?engineer\w*|decompil\w*|disassembl\w*|ghidra|frida|\.asar|\.apk|\.ipa|\.dll|\.exe file|binary (file|analysis))\b/i;
// Tools the user's own words clearly call for, loaded before the model starts (app and CLI), since small models seldom
// go looking: gemma4:e4b ran "start this as a background task" with run_command and sat on it for 120 s instead of
// finding manage_task. Everything else stays one find_tool away.
// "draw me a dragon", "paint a sunset": a picture asked for without naming one (not "draw a diagram", "draw attention").
export const DRAW_WORDS = /\b(draw|paint|sketch|illustrate)\s+(me\s+|us\s+)?(an?\s+|the\s+|some\s+|my\s+)?(?!(diagram|chart|graph|flowchart|table|line|border|box|attention|conclusion|blood|card|lot|straw|breath|near|back|up|out|on|from|upon)s?\b)[a-z]{3,}/i;
const ours = (re) => ({ test: (t) => re.test(t) && !aboutElsewhere(t) }); // ("archive a chat in Telegram" is none of this app's: public/ownask.js)
export const TOOL_TRIGGERS = [
  // "make yourself a tool that …", "connect Home Assistant to Comedy Harness", "fix the tool own_x" (public/owntools.js)
  ['make_tool', new RegExp(`${OWN_ASK.source}|${/\b(?:make|create|build|write|add|give|invent|need|fix|repair|change|improve)\b[^.!?\n]{0,40}\b(?:own|new|custom|missing|ai|made|better) tools?\b(?![ -]?(?:bars?|kits?|tips?|box|sheds?|belts?|chains?))|\b(?:make|create|build|give)\b (?:me |us |you |it |yourself )?(?:an? |your own )?tools? (?:that|to|for|which|called|named)\b/.source}`, 'i')],
  ['manage_task', /\b(background (task|process|job)s?|in the background|long[- ]running|keep (it|them) running|watch mode|daemon)\b/i],
  ['read_tasks', { test: asksAboutTasks }], // "what did the build print?", "the earlier commands" (public/pasttasks.js, in every app language)
  ['sleep_timer', /\b(wait|timer|sleep)\b/i], // "wait for the build", "set a timer", "go to sleep while it runs"
  ['apply_patch', /\b(patch|unified diff|\.diff|\.patch)\b/i],
  ['multi_edit', /\b(rename|replace)\b[^.!?\n]{0,40}\b(everywhere|every (place|occurrence)|all (places|occurrences|uses))\b/i],
  ['rename_symbol', /\brename\b[^.!?\n]{0,60}\b(everywhere|function|class|method|variable|symbol|every (place|occurrence)|all (places|occurrences|uses))\b/i],
  ['run_e2e', /\b(e2e|end[- ]to[- ]end|run_e2e)\b|\.test\.md\b/i],
  ['manage_automations', /\b(my|the|which|what|list|show|pause|stop|delete|change)\b[^.!?\n]{0,20}\bautomations?\b/i],
  // The tools about the app itself (public/apptools.js). "Remind me what we decided" asks for an earlier chat, not for a bell.
  ['remind_me', ours(/\b(?:set|make) (?:me )?an alarm (?:for|at|in)\b|\bremind (?:me|us)\b(?! (?:what|how|why|who|where|which|whether|when (?:we|i|did|was|is))\b)|\breminders?\b/i)],
  ['note_edit', { test: editsNote }], // (public/noteask.js)
  ['app_help', { test: asksApp }], // (public/ownask.js)
  ['manage_chats', ours(/\b(?:this chat|my chats)\s+(?:bitte\s+)?(?:rename|delete|archive)\b|(?=[^\n]*[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af])[^\n]*(?:\bthis chat\b|\bmy chats\b)[^.!?\n]{0,40}\b(?:rename|delete|archive)\b|\b(?:rename|re-?title|tag|untag|pin|unpin|archive|unarchive|delete|remove|clean up|tidy(?: up)?|organi[sz]e|sort|restore|bring back|list|show)\b[^.!?\n]{0,40}\b(?:chats?|conversations?)\b|\bmove\b[^.!?\n]{0,40}\b(?:chats?|conversations?)\b|\b(?:title|name) (?:of|for) (?:this|the|my) (?:chat|conversation)\b|\b(?:name|call) (?:this|the) (?:chat|conversation)\b/i)],
  ['edit_media', /\b(?:gif|mp3|audio|sound|frame|still)s?\b[^.!?\n]{0,20}\b(?:from|out of|of)\b[^.!?\n]{0,20}\b(?:videos?|clips?|movies?|recordings?|mp4|webm)\b|\b(?:turn|convert|change|make|save)\b[^.!?\n]{0,40}\b(?:videos?|clips?|movies?|mp[34]|mov|webm|mkv|avi|wav|m4a|recordings?)\b[^.!?\n]{0,12}\b(?:to|into|as)\b[^.!?\n]{0,12}\b(?:gif|mp[34]|webm|wav|ogg|flac|mov)\b/i],
  ['change_setting', ours(/\b(?:change|edit|set|turn (?:on|off)|switch|enable|disable|increase|decrease|lower|raise|reset|adjust|use)\b[^.!?\n]{0,60}\b(?:settings?|turbo(?: mode)?|permission (?:preset|mode)|web results?|search results?|app language|language of (?:the|this) app|notifications?|context (?:length|window|size)|output style|thinking(?: level| effort)?|reasoning effort|effort|(?:spending|daily|per-chat) (?:cap|limit)|comedy flavou?r|loading screen|fast model|fallback models?)\b|\b(?:change|switch|set)\b (?:to )?(?:the |my |your |this )?(?:ai |chat'?s? )?(?:model|llm)\b|\bthink (?:harder|more|less|longer|deeper)\b|\b(?:switch|change|move|set)(?: (?:this|the|my) chat| it| me| over)* to (?:the )?(?:gemma|qwen|llama|mistral|deepseek|gpt|claude|gemini|phi|granite|grok|glm|kimi|sonnet|opus|haiku)|\buse (?:the )?(?:gemma|qwen|llama|mistral|deepseek|gpt|claude|gemini|phi|granite|grok|glm|kimi)\S*(?: \S+){0,3} (?:in|for) (?:this|the) chat\b|\bwhat(?:['’]s| is)\b[^.!?\n]{0,24}\b(?:my|our|this chat['’]?s?|the current|set)\b[^.!?\n]{0,24}\b(?:settings?|turbo(?: mode)?|permission (?:preset|mode)|web results?|search results?|app language|language of (?:the|this) app|notifications?|context (?:length|window|size)|output style|thinking(?: level| effort)?|reasoning effort|effort|(?:spending|daily|per-chat) (?:cap|limit)|comedy flavou?r|loading screen|fast model|fallback models?)\b|\bwhat(?:['’]s| is)\b[^.!?\n]{0,24}\b(?:settings?|turbo(?: mode)?|permission (?:preset|mode)|web results?|search results?|app language|language of (?:the|this) app|notifications?|context (?:length|window|size)|output style|thinking(?: level| effort)?|reasoning effort|effort|(?:spending|daily|per-chat) (?:cap|limit)|comedy flavou?r|loading screen|fast model|fallback models?)\b[^.!?\n]{0,16}\b(?:set to|of this chat|in this chat|right now|at the moment|here)\b/i)],
  ['system_info', /\b(?:how (?:much|many|full|fast|old)|what|which|is|are)\b[^.!?\n]{0,40}\b(?:ram|vram|memory|disks?|ssd|storage|drives?|space|cores?|cpu|processor|gpu|graphics card|operating system|hardware|specs?|battery)\b[^.!?\n]{0,24}\b(?:do i have|have i got|i have|is (?:this|free|left|used|full|in (?:here|this|my))|are (?:free|left|used|full)|free|left|full|does (?:this|my|the) (?:pc|computer|laptop|machine))\b|\buses? (?:the |so )?(?:most |much )?(?:ram|memory)\b|\b(?:pc|computer|system|laptop|machine)['’]?s? (?:specs?|info(?:rmation)?|hardware)\b|\b(?:specs?|hardware) of (?:my|this|the) (?:pc|computer|laptop|machine)\b|\b(?:free|left)\b[^.!?\n]{0,20}\b(?:disk|storage|memory|ram|space)\b|\b(?:disk|storage) space\b|\b(?:my|this) (?:pc|computer|laptop)\b[^.!?\n]{0,30}\b(?:slow|hot|old|good enough|strong enough|run|ram|memory|disks?|storage|space|cores?|cpu|processor|gpu|graphics card|battery)\b|\b(?:memory|ram|disks?|storage|gpu|graphics card|cpu|processor|cores?|battery|operating system)\b[^.!?\n]{0,30}\b(?:my|this) (?:pc|computer|laptop|machine)\b|\b(?:my|this) (?:disks?|ssd|hard drive|ram|gpu|graphics card|cpu|processor|battery)\b/i],
  // Counting, lists and chance, a password, a QR code, and what takes a small program (public/exactly.js, exactwords.js, codebox.js)
  ['count_and_sort', { test: asksExact }], ['make_password', { test: wantsPassword }], ['make_qr', { test: wantsQr }], ['calculate_with_code', { test: wantsBox }],
  ['edit_image', { test: (t) => wantsPhotoEdit(t) }], ['create_pdf', { test: wantsPdf }],
  ['stop_agent', /\b(?:stop|cancel|end|kill|abort)\b[^.!?\n]{0,30}\b(?:helpers?|sub-?agents?|agents?)\b/i],
  ['zip_files', /\b(?:un)?zip(?:ped|s|ping)?\b(?![ -]?(?:codes?|ties?|lines?|lining|drives?|hoodies?|up|plus)\b)|\.zip\b|\bunpack\b|\b(?:extract|compress|pack)\b[^.!?\n]{0,30}\b(?:archive|folders?|files?)\b/i],
  ['download_file', /\bdownload\b(?! (?:folder|guard|speed|page|link|button|manager)\b)[^.!?\n]{0,80}(?:https?:|\bwww\.|\b(?:files?|zip|pdf|pictures?|images?|photos?|installer|program|dataset|csv|it|this|that|from)\b)|\bsave\b[^.!?\n]{0,30}https?:\/\/\S+\.(?:zip|pdf|png|jpe?g|csv|json|mp3|mp4|exe|msi|dmg|txt)\b/i],
  ['package_app', /\b(installer|setup\.exe|update\.bat|package (it|the app)|ship it)\b/i],
  ['web_interact', /\b(click|fill( in| out)?|log ?in|sign ?in|submit|scroll)\b[^.!?\n]{0,40}\b(page|site|form|button|website|link)\b/i],
  ['create_artifact', /\b(artifact|mermaid|flowchart|diagram|html (page|prototype|report|mockup))\b/i],
  ['schedule_task', /\b(every (day|morning|evening|hour|week|\d+ ?min(ute)?s?)|on a schedule|recurring|daily at)\b/i],
  ['remember', /\bremember (that|this|me|my)\b/i],
  ['project_memory', /\bproject(?:'s)? (?:memory|memories|notes?)\b|\b(?:remember|note|keep in mind)\b[^.!?\n]{0,80}\b(?:for|in|about) this (?:project|repo(?:sitory)?|codebase|folder)\b/i],
  ...['memory_list', 'memory_forget'].map((n) => [n, { test: asksAboutMemory }]), // "what do you know about me?", "forget that I moved" (public/memorykinds.js, in every app language)
  ['find_tool', /\b(?:what|which|list|show|all|how many)\b[^.!?\n]{0,40}\btools?\b|\btools?\b[^.!?\n]{0,20}\b(?:do you have|available|can you use)\b/i], // "what tools do you have?": the whole list (public/toollist.js)
  ['undo_changes', { test: undoAsked }], // "undo that", "put it back the way it was" (public/undo.js, every language)
  ['manage_mcp', MCP_ASKED], // add, connect or list MCP servers: the words, or an MCP-looking link
  ['web_interact', SHOT_WORDS], // take a screenshot of a page
  ['find_images', { test: wantsPictures }], // "show me a frog wearing a hat" (public/webpics.js, in every app language)
  ['check_packages', { test: wantsPackages }], ['benchmark', /\bbenchmark|\btokens? ?(?:per|a|\/) ?s(?:ec(?:ond)?)?\b|\btok\/s\b|\bhow (?:fast|slow|quick|long)\b(?:[^.?!\n]|\.(?=\w)){0,60}\b(?:scripts?|apps?|pages?|(?:web)?sites?|programs?|models?|functions?|code|builds?|tests?|commands?|servers?|games?|quer(?:y|ies)|algorithms?|node|python3?|npm|npx|pnpm|yarn|deno|bun|cargo|dotnet|\w+\.(?:js|mjs|cjs|py|ts|exe|sh|ps1|bat|rb|go|rs|com|org|net|io|dev))\b|\b(?:speed|performance) (?:of|test|comparison)\b|\b(?:faster|slower|quicker)\b(?:[^.?!\n]|\.(?=\w)){0,40}\b(?:than|before|now|or|version|after)\b|\b(?:measure|time|compare)\b(?:[^.?!\n]|\.(?=\w)){0,40}\b(?:speed|time|performance|fast(?:er)?|slow(?:er)?|before|after)\b|\b(?:seberapa cepat|berapa lama)\b(?:[^.?!\n]|\.(?=\w)){0,60}\b(?:scripts?|apps?|pages?|(?:web)?sites?|programs?|models?|functions?|code|builds?|tests?|commands?|servers?|games?|quer(?:y|ies)|algorithms?|node|python3?|npm|npx|pnpm|yarn|deno|bun|cargo|dotnet|\w+\.(?:js|mjs|cjs|py|ts|exe|sh|ps1|bat|rb|go|rs|com|org|net|io|dev)|skrip|aplikasi|situs|kode)\b|\blebih (?:cepat|lambat)\b/i],
  ['github_prs', /github\.com\/\S+\/pull\/\d+|\b(pull request|pr\s*#?\d+|open a pr|create a pr|merge (the )?pr|auto[- ]?merge|review comment|github pr)\b/i],
  ['github_checks', /\b(ci checks?|github actions?|workflow runs?|failing checks?|check runs?|job logs?|auto[- ]?fix)\b/i],
  ['github_issues', /github\.com\/\S+\/issues\/\d+|\b(github issues?|issue\s*#?\d+|file an issue|create an issue|open issues?)\b/i],
  ['github_watch_pr', /\b(watch (this |the )?pr|autofix[- ]?pr|auto[- ]?fix ci|auto[- ]?archive)\b/i],
  ['github_repos', /\b(clone (a |the )?(github )?repo|list (my )?(github )?repos|(?:fork|create|make|new) (?:a |an |the )?(?:new |private |public )*(?:github )?repo(?:sitory)?)\b/i],
  ['github_code', /github\.com\/[\w.-]+\/[\w.-]+|\b(?:readme|source(?: code)?|code|files|commits?|repo(?:sitory)?|branches|tags) (?:of|on|from|in) (?:github|the (?:\S+ )?repo(?:sitory)?)\b|\b(?:what(?:'s| is| has)? (?:changed|new)|differences?)\b[^.?!\n]{0,40}\b(?:between|since|from) (?:the )?(?:(?:last |old |new )?(?:version|release|tag|commit)|v?\d+\.\d)|\bcompare\b[^.?!\n]{0,40}\b(?:versions|releases|tags|branches|commits)\b|\bon github\b/i],
  ['github_releases', /\b(?:release notes?|changelog|(?:make|create|publish|draft|write|cut|do|prepare) (?:a |an |the )?(?:new |next |first )?release|(?:latest|newest|last) release|releases? (?:of|on) |github releases?)\b/i],
  ['github_inbox', /\bgithub (?:notifications?|inbox)\b|\b(?:notifications?|inbox|waiting (?:for me )?)\b[^.?!\n]{0,20}\bon github\b|\b(?:review requests?|reviews? (?:is|are) (?:asked|requested))\b/i],
  ['forge_code', /(?:gitlab|codeberg|gitea|forgejo)[\w.-]*\/[\w.-]+\/[\w.-]+|\bon (?:gitlab|codeberg|gitea|forgejo)\b/i], ['forge_releases', /\breleases?\b[^.?!\n]{0,40}\b(?:gitlab|codeberg|gitea|forgejo)\b/i], ['forge_inbox', /\b(?:gitlab|codeberg|gitea|forgejo)\b[^.?!\n]{0,20}\b(?:notifications?|inbox|to-?dos?)\b/i],
  ['manage_environment', /\b(environment(s| vars?| variables?)?|setup script|wsl distro|ssh (host|config|environment)|add[- ]?dir)\b/i],
  ['preview_server', /\b(launch\.json|dev server|preview server|preview_start|start (the )?preview|responsive (view|layout))\b/i],
  ['web_interact', /\b(inspect element|computed styles?|bounding box|preview_inspect|preview_resize)\b/i],
  ['read_clipboard', /\b(clipboard|what I copied|paste from clipboard)\b/i],
  ['write_clipboard', /\b(copy (this |that |it )?to (my )?clipboard|put on clipboard)\b/i],
  ['list_windows', /\b(open windows|running windows|list windows)\b/i],
  ['open_application', OPEN_APP],
  ['screen_capture', /\b(?:take|make|grab|get|show me) (?:a |an |another |me a )?screen ?(?:shot|capture)s?\b(?![^.!?\n]{0,40}\b(?:pages?|(?:web)?sites?|url|localhost|component)\b|[^.!?\n]{0,40}https?:)|\bon (?:my|the) screen\b|\b(?:look|see|check|watch|read)\b[^.!?\n]{0,12}\b(?:my|the|this) (?:screen|desktop|monitor)\b(?!\s+(?:app|application|version|program|shortcut|icon|file|folder|build|client|size|reader)s?\b)/i], // (of a page: web_interact, below)
  ['push_notification', /\b(?:notify me|(?:send|show) (?:me )?a (?:desktop )?notification)\b/i],
  ['computer', APP_WORK],
  // Computer use and the media tools (lib/computer, lib/media): small models rarely think of them on their own.
  ['computer', /\b(computer use|use my (computer|pc|laptop|mouse|keyboard)|control my (computer|pc|laptop|mouse)|on my (screen|desktop|pc|computer|laptop)|(look at|check|see) my screen|what'?s on my screen|click (on )?(the )?(start menu|taskbar|desktop))\b/i],
  ['create_image', /\b(logo|app icon|favicon|\.ico|icon (set|pack|for)|(make|create|generate|draw|design|render) (me )?(an? |the |some )?([a-z]+ )?(image|picture|logo|icon|banner|poster|wallpaper|thumbnail|illustration|sticker)(?![ -]?(upload|uploader|picker|gallery|viewer|component|field|input|tag|element|slider|carousel|player|editor|button|page)s?\b))\b/i],
  ['create_image', DRAW_WORDS],
  ['create_image', /\b(make|create|draw|design|generate|export|save)\b[^.!?\n]{0,60}\bsvgs?\b(?![ -]?(parser|loader|component|sprite|upload|uploader|viewer|editor|library|support|export)s?\b)/i], // a drawing as a real .svg file
  ['create_image', /\b(change|recolou?r|redraw|resize|rotate|animate|tweak|touch up|convert|turn|show)\b[^.!?\n]{0,80}[\w-]\.svg\b/i], // a part of one changed, or one shown or saved as a PNG
  ['create_sound', /\b(sound effects?|sfx|gunshot|beep|alarm sound|timer sound|chime|jingle|soundtrack|background music|(make|create|compose|generate|write) (me )?(an? |the |some )?([a-z]+ )?(sound|music|song|melody|tune|beat|audio|ringtone)(?![ -]?(upload|uploader|picker|gallery|viewer|component|field|input|tag|element|slider|carousel|player|editor|button|page)s?\b))\b/i],
  // A line to speak with the computer's own voice (not an app's speech feature, nor "say it in French").
  ['create_sound', /\b(voice[- ]?overs?|voice lines?|narrat(e|ion)|spoken (line|lines|words?|message|audio)|(say|read|speak) (it|this|that|[^.!?\n]{1,80}?) (out loud|aloud)|(text[- ]to[- ]speech|tts) (file|audio|clip|wav|of|for this))\b/i],
  ['create_video', /\b(animated gif|\.mp4|\.webm|video with (sound|music)|(make|create|render|generate|animate) (me )?(an? |the |some )?([a-z]+ )?(video|animation|gif|mp4|clip|intro|outro|trailer)(?! (?:from|out of|of) (?:an? |the |my |this |that )?(?:video|clip|movie|recording|mp4))(?![ -]?(upload|uploader|picker|gallery|viewer|component|field|input|tag|element|slider|carousel|player|editor|button|page)s?\b))\b/i],
  // 3D: a model file, or a picture or video that is 3D (not a 3D-looking button in an app's CSS, nor a 3D game).
  ['create_3d', /(\.glb|\.gltf|\.stl)\b|\b(three\.?js scene|(3d|three[ -]dimensional)[ -]?(model|render|rendering|printable|print|scene|logo|title|text|animation|character|creature|object|asset|mesh|sculpture|figure|shot|video|picture|image)s?(?![ -]?(upload|uploader|picker|gallery|viewer|loader|component|field|input|element|editor|button|page|library|engine)s?\b)|(make|create|render|generate|model|build|design|sculpt) (me )?(an? |the |some )?([a-z]+ )?(3d|three[ -]dimensional)\b(?![ -]?(button|card|effect|css|transform|hover|shadow|flip|carousel|looking|style|game|engine|website|site|app)s?\b)|(model|file) (for|to) (3d[ -]?print|my 3d printer|blender|unity|godot|unreal))\b/i],
  ['cron_create', /\b(\/loop|every \d+\s*(s|sec|m|min|h|hr)|keep checking every|recurring loop)\b/i],
  // REA (Reverse Engineer Anything): its documentation search and the usual first steps for an app or a file.
  ...['rea_search_guidance', 'rea_inspect_desktop_application', 'rea_open_binary', 'rea_analyze_javascript_application'].map((n) => [n, REA_WORDS]),
];

// Short small talk on a local model gets only the web tools, so its first word comes fast (app.js lightTurn). Words that
// clearly call for another tool keep the full set: "draw a red balloon" got no create_image, and the model pasted the
// svg into the chat instead. said is the text in English (intentText).
const LIGHT_HAS = new Set(['web_search', 'web_fetch', 'web_interact', 'find_images', 'search_chats', 'remember', 'memory_list', 'memory_forget']);
// "Take a screenshot", "remind me in 5 minutes", "is my PC slow?" are short, too, but words alone don't do them: with only the web tools the
// model said that it can't (2027-01-01, in the window and the terminal).
const PC_WORDS = /\bscreen ?(?:shots?|captures?)\b|\bon (?:my|the) screen\b|\bremind(?:er)?s?\b|\bnotif(?:y|ications?)\b|\b(?:my|this) (?:pc|computer|laptop|machine|disk|drive|battery|cpu|gpu|ram|wi-?fi)\b|\bport \d{2,5}\b|\b(?:close|minimi[sz]e|maximi[sz]e|move|switch to) (?:the |this |that |my )?(?:window|app)\b|\b(?:volume|brightness) (?:up|down)\b|\bturn (?:up|down) the (?:volume|brightness)\b|\bturn the (?:volume|brightness)\b/i;
// A message that one of the app's own tools answers: how the app works, a setting, the chats, a reminder, this computer, MCP servers, a ZIP. The
// web is not searched before the model starts then: "is there an MCP server for Notion?" got three web searches in front of the official list.
const ANSWERS_ITSELF = new Set([...APP_TOOL_NAMES, 'check_packages', 'manage_mcp', 'manage_automations', 'zip_files', 'download_file', 'note_edit']);
// A tool the user names ("use run_code to …") is there from the start.
export const namedTools = (text, names) => [...new Set(String(text || '').match(/(?<![\w./\\-])[a-z][a-z0-9]*(?:_[a-z0-9]+)+(?![\w/\\(-]|\.\w)/g) || [])].filter((n) => names.includes(n));
export const ownToolAsked = (text, said = '') => ownAnswer(text, said, () => TOOL_TRIGGERS.some(([n, re]) => ANSWERS_ITSELF.has(n) && (re.test(text) || (!!said && re.test(said)))));
export const wordsNeedTool = (text, said = '') => PC_WORDS.test(text) || (!!said && PC_WORDS.test(said)) || TOOL_TRIGGERS.some(([n, re]) => !LIGHT_HAS.has(n) && (re.test(text) || (!!said && re.test(said))));

// A picture, a video or 3D asked for: the guides that teach how to make it look good (skills/picture-craft,
// skills/video-craft, skills/3d-craft). 3D has its own light, camera and motion, so "a 3D logo" reads only 3d-craft.
export const CRAFT_GUIDES = [['create_image', 'picture-craft'], ['create_video', 'video-craft'], ['create_3d', '3d-craft']];
// A video with shots, transitions, effects or camera moves also reads skills/film-craft (2D and 3D alike).
export const FILM_WORDS = /\b(transitions?|scenes|shots|cut (to|between)|cross[- ]?fade|cross[- ]dissolve|dissolves?|wipes?|whip[- ]?pan|camera (shake|move|moves|movement|pan|zoom|rig|work)|screen[- ]?shake|shak(e|es|ing)|zoom(s|ing)? (in|out)|dolly|parallax|glitch(es|y)?|page[- ]curl|iris|vhs|light leaks?|film grain|speed[- ]?ramp|rotat(e|es|ing) the (camera|screen|view|frame))\b/i;
export const craftGuidesFor = (...texts) => {
  const g = CRAFT_GUIDES.filter(([tool]) => TOOL_TRIGGERS.some(([n, re]) => n === tool && texts.some((x) => x && re.test(x)))).map(([, name]) => name);
  const out = g.includes('3d-craft') ? ['3d-craft'] : g;
  if (out.some((n) => n === 'video-craft' || n === '3d-craft') && texts.some((x) => x && FILM_WORDS.test(x))) out.push('film-craft');
  return out;
};

// ---------------------------------------------------------------- REA tools
// REA's tools as Comedy Harness offers them: rea_<name>, with descriptions and parameter notes shortened so a few
// loaded tools fit a small model's context (REA still checks the complete input itself).
const cut = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); if (t.length <= n) return t; const i = t.lastIndexOf('. ', n); return `${t.slice(0, i > n * 0.5 ? i + 1 : n).trim()}${i > n * 0.5 ? '' : '…'}`; };
function slimSchema(sc, depth = 0) {
  if (!sc || typeof sc !== 'object' || Array.isArray(sc)) return sc;
  const out = {};
  for (const [k, v] of Object.entries(sc)) {
    if (k === '$schema' || (k === 'description' && depth === 0)) continue;
    if (k === 'description') out[k] = cut(v, 160);
    else if (k === 'properties' && v && typeof v === 'object') out[k] = Object.fromEntries(Object.entries(v).map(([p, s]) => [p, slimSchema(s, depth + 1)]));
    else if (v && typeof v === 'object') out[k] = Array.isArray(v) ? v.map((x) => slimSchema(x, depth + 1)) : slimSchema(v, depth + 1);
    else out[k] = v;
  }
  return out;
}
export function reaDefs(list) {
  return (list || []).map((t) => ({
    name: `rea_${t.name}`,
    description: `REA: ${cut(t.description, 520)}`,
    parameters: slimSchema(t.inputSchema && typeof t.inputSchema === 'object' ? { type: 'object', properties: {}, ...t.inputSchema } : { type: 'object', properties: {} }),
    risky: !!t.risky,
  }));
}

// ---------------------------------------------------------------- other MCP servers
// A tool of an MCP server the user (or an AI) added: mcp_<server>_<tool>. Its name as the server's README writes it
// (list_items, listItems), or the way other clients write it (mcp__pantry__list_items), finds it when only one
// server has a tool by that name.
export function mcpName(name, names) {
  const n = snake(name).replace(/_+/g, '_');
  if (names.includes(n)) return n;
  const bare = n.replace(/^mcp_/, '');
  const hits = names.filter((x) => x.startsWith('mcp_') && (x === `mcp_${bare}` || x.endsWith(`_${bare}`)));
  return hits.length === 1 ? hits[0] : '';
}
// servers: what /api/mcp/tools answers. Each tool as the model sees it, its description saying which server it is from.
export function mcpDefs(servers) {
  return (servers || []).flatMap((sv) => (sv.toolDefs || []).map((t) => ({
    name: t.name,
    description: `${sv.label || sv.name} (MCP server): ${cut(t.description || t.tool, 520)}`,
    parameters: slimSchema(t.inputSchema && typeof t.inputSchema === 'object' ? { type: 'object', properties: {}, ...t.inputSchema } : { type: 'object', properties: {} }),
    server: sv.name, label: sv.label || sv.name, tool: t.tool, readOnly: !!t.readOnly,
  })));
}
// The tools to load before the model starts: every tool of a server the message names (or, when it names none but
// says "MCP", of the only server there is), up to max each, the ones whose names share words with the message first.
const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function mcpWanted(text, servers, max = 4) {
  const t = String(text || '');
  if (!t || t.length > 4000) return [];
  const live = (servers || []).filter((sv) => (sv.toolDefs || []).length);
  const words = new Set(t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  const says = (sv) => new RegExp(`(?<![\\p{L}\\p{N}])${escRe(sv.name).replace(/[-_\s]+/g, '[-_\\s]?')}(?![\\p{L}\\p{N}])`, 'iu').test(t);
  let named = live.filter(says);
  if (!named.length && live.length === 1 && MCP_SAID.test(t)) named = live;
  const out = [];
  for (const sv of named) {
    const score = (d) => d.name.split('_').filter((p) => words.has(p)).length * 2 + String(d.description || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => words.has(w)).length * 0.1;
    out.push(...[...sv.toolDefs].sort((a, b) => score(b) - score(a)).slice(0, max).map((d) => d.name));
  }
  return out.slice(0, max * 2);
}

// Gemma's own way of writing calls, a "tool_code" block: print(read_file(path="a.js")), list_dir(), read_file("a.js").
// Taken only when every line of the reply is such a call to a known tool (or the block's markers), so an example in
// a sentence never runs. A positional value only for a look-up's one text parameter, as for the bare calls below.
// (gemma4:e4b's reviewer once answered with just such a block, and it was passed on as the problems it found.)
const PY_MARK = /^(?:```\s*(?:tool_code|python|py)?|\$?\{?tool_code\}?|<\/?tool_code>)$/i;
const PY_ARG = /^(?:(\w+)\s*=\s*)?("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+(?:\.\d+)?|True|False|true|false|None|null)\s*(?:,|$)/;
function pyValue(v) {
  if (v[0] === '"') { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
  if (v[0] === "'") return v.slice(1, -1).replace(/\\(['\\])/g, '$1');
  if (/^(True|true)$/.test(v)) return true;
  if (/^(False|false)$/.test(v)) return false;
  if (/^(None|null)$/.test(v)) return null;
  return Number(v);
}
function pythonCalls(text, defs, later, newId) {
  const all = [...defs, ...later];
  const calls = [];
  for (const raw of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (PY_MARK.test(raw)) continue;
    const line = raw.replace(/;$/, '').replace(/^print\s*\((.*)\)$/, '$1').trim();
    const m = /^([A-Za-z_]\w*)\s*\((.*)\)$/.exec(line);
    if (!m) return null;
    const probe = repairToolCall({ id: newId(), name: m[1], args: {} }, defs, later);
    const def = all.find((d) => d.name === probe.name);
    if (!def) return null;
    const args = {}; const pos = [];
    let rest = m[2].trim();
    while (rest) {
      const a = PY_ARG.exec(rest);
      if (!a) return null;
      if (a[1]) args[a[1]] = pyValue(a[2]); else pos.push(pyValue(a[2]));
      rest = rest.slice(a[0].length).trim();
    }
    if (pos.length) {
      const req = def.parameters?.required || [];
      const key = req.length === 1 && def.parameters?.properties?.[req[0]]?.type === 'string' && ['query', 'path', 'url', 'pattern'].includes(req[0]) ? req[0] : null;
      if (!key || pos.length > 1 || typeof pos[0] !== 'string' || key in args) return null;
      args[key] = pos[0];
    }
    const call = repairToolCall({ id: newId(), name: def.name, args }, defs, later);
    if (/^Tool '/.test(call.error || '')) return null;
    calls.push(call);
  }
  return calls.length ? calls : null;
}

// Small local models often write a tool call as text instead of using the tool API: a JSON object
// ({"name": "...", "arguments": {...}}, fenced or bare, maybe inside <tool_call> tags), or, for a tool with one text
// parameter, just the tool's name and the value ("find_guide honest-testing", "read_file(calc.js)"). Both become
// real calls. Returns { calls, text } (text: the reply with the calls taken out), or null when there are none.
export function rescueTextCalls(content, defs, later = [], newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`) {
  const text = String(content || '');
  const found = [];
  let i = 0;
  while ((i = text.indexOf('{', i)) >= 0) {
    let depth = 0; let inStr = false; let end = -1;
    for (let k = i; k < text.length; k++) {
      const c = text[k];
      if (inStr) { if (c === '\\') k++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) { end = k; break; }
    }
    const cut = end < 0; // the model stopped before closing it: repair what is there (once, and only for a call)
    if (cut) {
      if (!/["']?(name|tool|function)["']?\s*:/.test(text.slice(i, i + 400))) break;
      end = text.length - 1;
    }
    try {
      const j = parseLooseJson(text.slice(i, end + 1));
      if (!j || typeof j !== 'object') throw new Error('not json');
      // The one-line signature the harness itself shows ("Call it with: list_dir({path?: string})"), written out:
      // `list_dir{path: "src"}` or read_file({"path": "a.js"}). The name right before the braces is the tool, and
      // the object is its arguments (even when one of them is called "name", as in package_app).
      const lead = /([A-Za-z_][\w.]*)[ \t]*\(?[ \t]*$/.exec(text.slice(Math.max(0, i - 60), i));
      const signed = lead ? repairToolCall({ id: newId(), name: lead[1], args: j }, defs, later) : null;
      if (signed && !/^Tool '/.test(signed.error || '')) {
        const close = /^[ \t]*\)/.exec(text.slice(end + 1))?.[0].length || 0;
        found.push({ start: i - lead[0].length, end: end + 1 + close, call: signed }); i = end + 1; continue;
      }
      const name = j.name || j.function?.name || j.tool;
      let args = j.arguments ?? j.parameters ?? j.function?.arguments ?? j.args ?? j.input ?? {};
      if (typeof args === 'string') args = parseLooseJson(args) ?? { _raw: args };
      const call = name ? repairToolCall({ id: newId(), name, args }, defs, later) : null;
      if (call && !/^Tool '/.test(call.error || '')) { found.push({ start: i, end: end + 1, call }); i = end + 1; continue; }
    } catch { /* not a tool call */ }
    if (cut) break;
    i++;
  }
  if (!found.length) {
    const py = pythonCalls(text, defs, later, newId);
    if (py) return { calls: py, text: '' };
    // A command written out for run_command in backticks ("run_command `node main.js`", often inside a code block):
    // the command is explicit, so it runs (the usual approval rules still apply). A sentence never does.
    const cmd = /(?:^|\n)\s*(?:```\w*\s*\n\s*)?(?:run_command|bash|shell)\s*[:(]?\s*`([^`\n]{2,300})`/.exec(text);
    if (cmd && [...defs, ...later].some((d) => d.name === 'run_command')) {
      const call = repairToolCall({ id: newId(), name: 'run_command', args: { command: cmd[1].trim() } }, defs, later);
      if (!call.error) return { calls: [call], text: text.slice(0, cmd.index).trim() };
    }
    // The whole reply is one bare call: name, then the value of its only required text parameter.
    const m = /^\s*[`[]*\s*([A-Za-z_][\w.]*)\s*(?:\(\s*["'`]?([^"'`()\n\]]{1,300}?)["'`]?\s*\)|[:\s]\s*["'`]?([^"'`\n\],]{1,300}?)["'`]?)\s*[`\]]*\s*$/.exec(text); // also "[read_file utils.js]"
    if (m) {
      const all = [...defs, ...later];
      const probe = repairToolCall({ id: newId(), name: m[1], args: {} }, defs, later);
      const def = all.find((d) => d.name === probe.name);
      const req = def?.parameters?.required || [];
      const props = def?.parameters?.properties || {};
      // Only look-ups: a bare "run_command start the server" must never run a sentence as a command.
      const key = req.length === 1 && props[req[0]]?.type === 'string' && ['query', 'path', 'url', 'pattern'].includes(req[0]) ? req[0] : null;
      const value = (m[2] ?? m[3] ?? '').trim();
      if (def && key && value && (key === 'query' || key === 'pattern' || !/\s/.test(value))) {
        const call = repairToolCall({ id: newId(), name: def.name, args: { [key]: value } }, defs, later);
        if (!call.error) return { calls: [call], text: '' };
      }
    }
    return null;
  }
  let out = text;
  for (const f of [...found].reverse()) out = out.slice(0, f.start) + out.slice(f.end);
  return { calls: found.map((f) => f.call), text: out.replace(/```(?:json)?\s*```/g, '').replace(/`[ \t]*`/g, '').replace(/<\/?tool_call>/g, '').trim() };
}

// OpenCode's "doom loop" guard: the same call failing twice in a row will fail a third time. key() names a call;
// the harness keeps the last failure and answers an identical retry with this instead of running it again.
// (description: the words a command is listed under. The same command under other words is the same call.)
export const callKey = (tc) => `${tc.name}:${JSON.stringify(['run_command', 'manage_task'].includes(tc.name) && tc.args?.description !== undefined ? { ...tc.args, description: undefined } : tc.args || {})}`;
export const repeatNote = (failure) => `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first. It was not run again. The earlier error: ${String(failure).replace(/\s+/g, ' ').slice(0, 300)}`;
// The same attempt in other words: the same old_string in the same file, the same command, the same path.
// Two failures of one of these and the third is stopped, even when other arguments changed.
export function failKey(tc) {
  const a = tc.args || {};
  if (['edit_file', 'multi_edit'].includes(tc.name) && a.path) return `${tc.name}:${a.path}:${a.old_string ?? JSON.stringify(a.edits || '').slice(0, 400)}`;
  if (['run_command'].includes(tc.name)) return `run:${String(a.command || '').replace(/\s+/g, ' ').trim()}`;
  if (['read_file', 'list_dir'].includes(tc.name)) return `${tc.name}:${String(a.path || '.').replace(/\\/g, '/').replace(/^\.\//, '')}`;
  return null;
}
export const sameAttemptNote = (tc, times, failure) => `SYSTEM: This is the same attempt that already failed ${times} times (${tc.name}${tc.args?.path ? ` on ${tc.args.path}` : ''}). It was not run again. ${tc.name === 'edit_file' ? 'Read the file with read_file and copy old_string exactly from it, or use start_line and end_line.' : tc.name === 'run_command' ? 'Read the error, fix its cause in the files first, or try a different command.' : 'Check the path with list_dir first.'} The last error: ${String(failure).replace(/\s+/g, ' ').slice(0, 240)}`;
export const failStreakNote = (n) => `SYSTEM: The last ${n} tool calls failed. Stop guessing: inspect first (read_file the file involved, or list_dir the folder), then make one careful change, or switch to a different way of doing it.`;

// DeepSeek Harness's repeat-tool reminder (dsh-repeat-tool-reminder): the same successful call made again in a row
// gets a gentle reminder the second time; a read-only call repeated a third time is not run again (its result is
// already above). holder keeps the last successful call; readOnly: the call changes nothing.
// Returns null (first time), { note } (run it, with the note in front) or { skip, note } (do not run it).
export function repeatSeen(holder, key, readOnly) {
  const last = holder.lastOk;
  if (!last || last.key !== key) { holder.lastOk = { key, count: 1 }; return null; }
  last.count++;
  if (readOnly && last.count >= 3) {
    return { skip: true, note: `Repeated tool call: this exact call ran ${last.count - 1} times in a row already, with the same arguments (${key.slice(0, 160)}). It was not run again. Its result is above: use it, change the arguments, try a different step, or finish if you have what you need.` };
  }
  return { note: '(You made exactly this call again with the same arguments, and the last one worked. Use the result you already have; if the task is not done, take a different step or change the arguments.)' };
}
