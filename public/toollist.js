// The whole list of tools a model has, in one answer: find_tool with no words (or "all"). Every built-in tool in groups,
// then REA, each MCP server (a plugin's too) and each extension, with what isn't connected or isn't available in this
// chat and why. "all github", "all rea android" or a server's name after "all" gives one part in full. Before this, a
// model could only search, and got three tools at a time. The app (public/app.js) and the terminal (cli.js) both use it.
export const TOOL_GROUPS = [
  ['files', 'Files', ['list_dir', 'read_file', 'find_files', 'search_files', 'write_file', 'edit_file', 'multi_edit', 'apply_patch', 'move_file', 'copy_file', 'delete_file', 'notebook_edit', 'undo_changes', 'batch_tools', 'present_files', 'read_attachment', 'zip_files']],
  ['code', 'Commands and code', ['run_command', 'manage_task', 'read_tasks', 'monitor', 'sleep_timer', 'read_terminal', 'run_code', 'run_e2e', 'lsp', 'rename_symbol', 'repo_map', 'check_packages', 'read_database', 'benchmark', 'test_copy', 'package_app', 'enter_worktree', 'exit_worktree', 'rename_branch', 'manage_environment', 'ask_secret']],
  ['web', 'Web and browser', ['web_search', 'web_fetch', 'http_request', 'download_file', 'find_images', 'web_interact', 'user_browser', /^preview_/]],
  ['github', 'GitHub and other code hosts', [/^github_/, /^forge_/]],
  ['media', 'Pictures, sound, video and Office files', ['create_image', 'create_sound', 'create_video', 'create_3d', 'create_presentation', 'create_document', 'create_spreadsheet', 'edit_document', 'create_pdf', 'edit_image', 'edit_media', 'create_artifact', 'look_at_image', 'view_chat_image', 'pick_color', 'read_image_text', 'detect_palette', 'listen_to_sound', 'inspect_frame', 'scrub_clip', 'diff_frames', 'make_qr']],
  ['notes', 'Notes, memory and earlier chats', [/^note_/, 'remember', /^memory_/, 'project_memory', 'search_chats', 'read_chat', 'read_chat_notes']],
  ['computer', 'This computer', ['computer', 'screen_capture', 'open_application', 'list_windows', 'read_clipboard', 'write_clipboard', 'push_notification', 'system_info']],
  ['app', 'Comedy Harness itself', ['app_help', 'manage_chats', 'change_setting', 'remind_me']],
  ['plan', 'Planning, helpers and timing', ['todo_write', 'ask_user', 'submit_plan', 'enter_plan_mode', 'exit_plan_mode', 'delegate_task', 'send_message', 'task_board', 'list_agents', 'stop_agent', 'start_session', 'hand_off_task', 'wrap_up', 'mark_chapter', 'schedule_task', 'manage_automations', 'schedule_wakeup', /^cron_/]],
  ['fun', 'Sums and games', ['calculate', 'calculate_with_code', 'count_and_sort', 'make_password', 'roll_dice', 'flip_coin', 'start_chess']],
  ['tools', 'Tools and guides', ['find_tool', 'find_guide', 'use_skill', 'create_skill', 'make_tool', 'manage_mcp', 'mcp_resources']],
];
export const groupOf = (name) => TOOL_GROUPS.find(([, , list]) => list.some((x) => (typeof x === 'string' ? x === name : x.test(name))))?.[0] || 'other';

const FILLER = /\b(?:all|every|everything|list|show|of|the|my|your|me|available|tools?|servers?|mcp|plugins?|extensions?|group|have|you|i|do|what|which|are|there|can|use|in|from|for|with)\b/g;
// What is asked for: null when it is a search ("make an installer"), '' for everything, or the words after "all".
export function listAsked(query) {
  const q = String(query ?? '').trim().toLowerCase().replace(/[?!.*"'“”]+/g, ' ').trim();
  if (!q) return '';
  if (!/^(?:(?:all|every|everything)\b|(?:list|show)(?: me)?(?: (?:all|every|everything|the|my|your|available|tools?)\b|$)|(?:what|which)\b)/.test(q) || (/^(?:what|which)\b/.test(q) && !/\btools?\b/.test(q))) return null;
  return q.replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
}

const first = (text, max) => { const s = String(text || '').replace(/^[^:]{1,60} \(MCP server\): /, '').replace(/\s+/g, ' ').trim(); const end = s.search(/[.:;](?:\s|$)/); const one = end > 12 ? s.slice(0, end) : s; return one.length > max ? `${one.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : one; };
const HOW = 'Call any of them by name: one that is not marked (ready) loads by itself.';
const count = (n) => `${n} tool${n === 1 ? '' : 's'}`;

// tools: [{ name, description, hint, loaded, source }]: the ones this chat can use. source: undefined (built in), or
//   { kind: 'mcp' | 'extension' | 'rea', name, plugin }.
// off: [{ name, why }] built-in tools this chat can't use now. servers: [{ name, plugin, state, error }] MCP servers with
// no tools now. lean: only the names (a small local model's context). ask: what listAsked gave.
export function toolListing({ tools, off = [], servers = [], lean = false, ask = '' }) {
  const parts = TOOL_GROUPS.map(([key, title]) => ({ key, title, list: [] })); const other = { key: 'other', title: 'Other', list: [] }; const outside = new Map();
  for (const t of tools) {
    if (!t.source) { (parts.find((g) => g.key === groupOf(t.name)) || other).list.push(t); continue; }
    const id = `${t.source.kind} ${t.source.name || ''}`; const s = t.source;
    const title = s.kind === 'rea' ? 'REA, Reverse Engineer Anything (apps, binaries, packages, web pages)' : s.kind === 'extension' ? `Extension "${s.name}"` : `MCP server "${s.name}"${s.plugin ? ` (from the plugin "${s.plugin}")` : ''}`;
    (outside.get(id) || outside.set(id, { key: s.kind === 'rea' ? 'rea' : s.name, title, list: [], plugin: s.plugin || '' }).get(id)).list.push(t);
  }
  const order = (g) => (g.key === 'rea' ? 1 : 0);
  const groups = [...parts, other, ...[...outside.values()].sort((a, b) => order(a) - order(b) || a.title.localeCompare(b.title))].filter((g) => g.list.length);
  const line = (t, max) => `- ${t.name}${t.loaded ? ' (ready)' : ''}${max && (t.hint || t.description) ? `: ${t.hint || first(t.description, max)}` : ''}`;

  if (ask) { // one part: a group, a server, REA, or the tools with these words in them
    const words = ask.split(' '); const named = (g) => { const own = `${g.key} ${g.title} ${g.plugin || ''}`.toLowerCase(); return words.filter((w) => own.split(/[^\p{L}\p{N}]+/u).some((x) => x === w || (w.length > 3 && x.startsWith(w)) || (x.length > 3 && w.startsWith(x)))); };
    const down = servers.filter((x) => `${x.name} ${x.plugin || ''}`.toLowerCase().includes(ask));
    const exact = groups.filter((g) => [g.key, g.plugin].some((x) => x && x.toLowerCase() === ask)); if (exact.length || down.length) return [...exact.map((g) => `${g.title}: ${count(g.list.length)}\n${g.list.map((t) => line(t, lean && g.list.length > 40 ? 0 : 90)).join('\n')}`), ...down.map(offLine), ...(exact.length ? [HOW] : [])].join('\n\n');
    const best = Math.max(...groups.map((g) => named(g).length), 0); const hit = best ? groups.filter((g) => named(g).length === best) : groups;
    const rest = best ? words.filter((w) => !named(hit[0]).includes(w)) : words;
    const has = (t) => rest.every((w) => `${t.name} ${t.hint || ''} ${t.description || ''}`.toLowerCase().includes(w.length > 4 ? w.replace(/s$/, '') : w));
    const shown = hit.map((g) => ({ ...g, all: g.list.length, list: g.list.filter(has) })).filter((g) => g.list.length);
    if (!shown.length) return ''; // nothing like it: the caller searches instead
    return [...shown.map((g) => `${g.title}: ${g.list.length === g.all ? count(g.all) : `${g.list.length} of ${count(g.all)}`}\n${g.list.map((t) => line(t, lean && g.list.length > 40 ? 0 : 90)).join('\n')}`), HOW].join('\n\n');
  }
  const inside = groups.filter((g) => !outside.size || ![...outside.values()].includes(g)); const from = groups.filter((g) => !inside.includes(g)); const sum = (l) => l.reduce((n, g) => n + g.list.length, 0);
  const brief = (g) => { // a long one is cut to names, with how to see all of it
    const many = g.list.length > 40; const names = g.list.slice(0, many ? (g.key === 'rea' ? 0 : 20) : undefined).map((t) => t.name);
    const more = many ? `${names.length ? ', … ' : ''}(all of them: find_tool with "all ${g.key}", or "all ${g.key}" and a word${g.key === 'rea' ? ', like "all rea android"' : ''})` : '';
    return many || lean ? `${g.title} (${g.list.length}): ${names.join(', ')}${more}` : `${g.title} (${g.list.length})\n${g.list.map((t) => line(t, 70)).join('\n')}`;
  };
  return [
    `You have ${count(tools.length)}: ${sum(inside)} built in${from.length ? `, and ${sum(from)} from ${from.map((g) => (g.key === 'rea' ? 'REA' : g.key)).join(', ')}` : ''}. Call any of them by name: ${lean ? 'one that is not loaded yet loads by itself' : 'one that is not marked (ready) loads by itself'}.${lean ? ' "all" and a group\'s name says what each does.' : ''}`,
    ...groups.map(brief), ...servers.map(offLine),
    ...(off.length ? [`Not available in this chat right now: ${[...new Set(off.map((x) => x.why))].map((why) => `${off.filter((x) => x.why === why).map((x) => x.name).join(', ')} (${why})`).join('; ')}.`] : []),
  ].join(lean ? '\n' : '\n\n');
}
// Under what a search found: how to see the rest of that group.
export function moreLike(picks, tools) {
  const t = tools.find((x) => x.name === picks[0]); if (!t) return '';
  const same = tools.filter((x) => (t.source ? x.source?.kind === t.source.kind && x.source?.name === t.source.name : !x.source && groupOf(x.name) === groupOf(t.name))); const key = t.source ? (t.source.kind === 'rea' ? 'rea' : t.source.name) : groupOf(t.name);
  return same.length > picks.length && key !== 'other' ? `\n\n(There are ${same.length} tools in this group: find_tool with "all ${key}" lists them.)` : '';
}
const STATE = { 'needs-auth': 'the user has to sign in first', 'needs-ok': 'the user has not allowed it yet', off: 'turned off by the user', 'not-connected': 'not connected yet (its first start downloads it)', 'not-started': 'not started yet', starting: 'still starting', failed: 'it did not start' };
const offLine = (x) => `MCP server "${x.name}"${x.plugin ? ` (from the plugin "${x.plugin}")` : ''}: no tools now, ${(Object.hasOwn(STATE, x.state) ? STATE[x.state] : x.state) || 'not connected'}${x.error ? ` (${String(x.error).replace(/\s+/g, ' ').slice(0, 120)})` : ''}. manage_mcp connects it, or the user does in Customizations → MCP.`;
