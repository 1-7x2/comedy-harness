// Whether a tool call waits for the user's OK. One set of rules for the page, the server's tool route and the
// terminal CLI (it used to be the page's needsApproval, with a looser copy in cli.js and none on the server).
//
// The presets: ask (every action), reads (Auto-Read: reading runs, the rest asks), workspace (edits inside the
// working folder run too), sandbox (workspace, kept inside the folder by server.js), all (Turbo: runs everything but
// downloads), and two more:
//   dontask  Workspace's rules, but anything that would ask is refused instead (for runs with nobody to ask)
//   auto     Workspace's rules, but anything that would ask goes to the safety check first (public/classify.js):
//            safe runs, dangerous is refused, unsure asks the user. Downloads always ask.
//
// approvalDecision(call, ctx) answers 'run' | 'ask' | 'deny' | 'check' (auto: ask the safety check first).
// ctx: { preset, externalFiles ('ask'|'allow'), internetAccess, allowlistDomains, allowlistCommands, askBeforeDownload,
//        rule (permrules.js matchRule result or null), grants (the chat's "always allow" keys), hook ('allow'|'ask'|''),
//        mode, download (is it a download), inside(path), inAdded(path), isMcp(name), reaRisky(name), reaOutside(args) }
import { FILE_TOOL_NAMES, addressOf, callFiles, harmlessRequest, hostOf, onlyReads } from './filetools.js';
import { projectAction } from './memorykinds.js';
import { parseShell, subcommandStrings } from './shellast.js';
import { MAKE_TOOL, isOwn, ownAsks } from './owntools.js';
import { benchCalls } from './benchtool.js';
import { urlsOf } from './weburls.js';

export const READ_TOOLS = new Set(['list_dir', 'read_file', 'search_files', 'find_files', 'repo_map', 'check_packages', 'web_fetch', 'web_search', 'find_images', 'web_interact', 'batch_tools', 'use_skill', 'find_guide', 'find_tool', 'search_chats', 'read_chat', 'roll_dice', 'flip_coin', 'start_chess', 'calculate', 'detect_palette', 'read_image_text', 'look_at_image', 'pick_color', 'listen_to_sound', 'view_chat_image', 'read_attachment', 'count_and_sort', 'calculate_with_code', 'lsp', 'monitor', 'sleep_timer', 'preview_list', 'preview_logs', 'preview_console_logs', 'preview_network', 'preview_snapshot', 'preview_screenshot', 'preview_inspect', 'preview_resize', 'list_windows', 'read_terminal', 'read_tasks', 'mcp_resources', 'read_database', 'system_info']);
export const NO_ASK_TOOLS = new Set(['listen_to_sound', 'ask_secret', 'view_chat_image', 'read_attachment', 'todo_write', 'ask_user', 'submit_plan', 'remember', 'schedule_task', 'search_chats', 'read_chat', 'read_tasks', 'find_tool', 'find_guide', 'use_skill', 'memory_list', 'memory_read', 'task_board', 'send_message', 'schedule_wakeup', 'sleep_timer', 'list_agents', 'enter_plan_mode', 'exit_plan_mode', 'cron_create', 'cron_list', 'cron_delete', 'present_files', 'push_notification', 'wrap_up', 'mark_chapter', 'app_help', 'remind_me', 'count_and_sort', 'make_password', 'calculate_with_code', 'stop_agent']);
export const PRESETS = ['ask', 'reads', 'workspace', 'sandbox', 'all', 'dontask', 'auto'];
const PATH_TOOLS = ['list_dir', 'read_file', 'search_files', 'find_files', 'repo_map', 'check_packages', 'write_file', 'edit_file', 'multi_edit', 'notebook_edit'];
const READ_PATH_TOOLS = ['list_dir', 'read_file', 'search_files', 'find_files', 'repo_map', 'check_packages'];
// (run_code: its own code can reach nothing; each tool it calls is checked by these same rules on the server.)
// (run_e2e: opens the project's own pages in a throwaway headless browser whose network is fenced to this PC, and
// saves screenshots in .comedy/tests/results.)
const EDIT_IN_FOLDER = ['write_file', 'edit_file', 'multi_edit', 'notebook_edit', 'create_artifact', 'package_app', 'memory_write', 'remember', 'project_memory', 'enter_worktree', 'exit_worktree', 'run_code', 'run_e2e', 'create_image', 'create_sound', 'create_video', 'create_3d', 'make_qr', 'undo_changes'];
const WEB = ['web_fetch', 'web_interact'];
// The Browser tab (web_interact): reading pages, opening them and moving between them runs like web_fetch, and so does acting on
// one (clicking, typing, keys, choices, answering its dialogs). Uploading a file and running the AI's own JavaScript on a page ask
// once per site in each chat. In "Ask Every Time" all of them do. Pages on this computer (the user's dev server) never ask.
// Turbo never asks. ctx.siteOf(args) is the host the call acts on (its tab's page).
export const WEB_ACTS = new Set(['click', 'double_click', 'dblclick', 'right_click', 'type', 'fill', 'press', 'key', 'select', 'check', 'uncheck', 'dialog', 'drag', 'upload', 'evaluate', 'eval', 'js']);
const WEB_JS = new Set(['evaluate', 'eval', 'js']);
const LOCAL_HOST = /^(localhost|127(?:\.\d{1,3}){3}|\[?::1\]?|0\.0\.0\.0)$|\.localhost$/i;
export const webAction = (args) => String(args?.action || '').toLowerCase();
export const isWebAct = (name, args) => name === 'web_interact' && WEB_ACTS.has(webAction(args));
export function webSite(args, ctx) {
  try { return String(ctx.siteOf?.(args) || '').toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}
// The grant "Allow on this site in this chat" saves: web_interact@github.com, or web_interact:js@github.com.
export const webGrant = (args, host) => `web_interact${WEB_JS.has(webAction(args)) ? ':js' : ''}@${host || '?'}`;
export const isLocalSite = (host) => !!host && LOCAL_HOST.test(host);
// "Auto-Allowed Command Prefixes": every command in the line has to begin with one of them, not only the first ("git status; rm x"
// began like "git status"). What only picks lines out of an output may stand behind a pipe; a file written with > never may.
const PICKS_LINES = /^(?:head|tail|grep|wc|findstr|select-string|sls|select-object|measure-object|out-string)(?:\.exe)?(?=\s|$)(?!.*[{(`$])/i;
export function commandListed(command, prefixes) {
  const list = (prefixes || []).map((p) => String(p || '').trim().toLowerCase()).filter(Boolean); if (!list.length) return false;
  const begins = (s) => { const c = String(s || '').trim().toLowerCase(); return !!c && list.some((p) => c.startsWith(p)); };
  if (!begins(command)) return false; const ast = parseShell(String(command)); const subs = subcommandStrings(ast); if (!ast.complete || !subs.length) return false;
  return subs.every((s) => !(s.redirections || []).some((r) => /^([1*]?>>?|&>>?)$/.test(r.op)) && (begins(s.text) || begins(s.raw) || begins(s.canonicalText) || PICKS_LINES.test(String(s.raw || s.text).trim())));
}
const base = (p) => (p === 'dontask' || p === 'auto' ? 'workspace' : PRESETS.includes(p) ? p : 'reads');
const has = (ctx, k) => (ctx.grants || []).includes(k);
const outside = (ctx, p) => !!p && !ctx.inside(p);
// The files a call writes to or reads its drawing from: create_image with source and no path changes the source itself;
// undo_changes with a file writes only that file.
const editTargets = (name, args) => [args.path || args.folder || (name === 'undo_changes' && args.file) || (name === 'create_image' && args.source) || '.', ...(name === 'create_image' && args.source ? [args.source] : [])];
const patchFiles = (patch) => [...String(patch || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$|^\+\+\+ (?:b\/)?(.+)$/gm)].map((m) => (m[1] || m[2] || m[3]).trim());

// move_file, edit_document, create_pdf and the like (public/filetools.js): a file of the call outside the working folder.
const filesOutside = (ctx, name, args) => { const f = callFiles(name, args); return !!f && (f.write.some((p) => outside(ctx, p)) || f.read.some((p) => outside(ctx, p) && !ctx.inAdded?.(p))); };
// "Always allow" for a request covers the one site it goes to.
const requestGrant = (args) => `http_request@${hostOf(args?.url) || '?'}`;

// What "Always allow in this chat" remembers: the tool, or the tool reaching outside the working folder (when the OK
// was given because of the External files policy), which is what needsApproval checks for.
export function approvalKey(call, ctx) {
  const { name, args = {} } = call;
  const preset = base(ctx.preset);
  if (name.startsWith('rea_')) return preset === 'ask' || ctx.reaRisky?.(name) ? name : 'rea:external';
  if (isWebAct(name, args)) return webGrant(args, webSite(args, ctx));
  if (name === 'http_request') return requestGrant(args);
  if ((ctx.externalFiles || 'ask') !== 'ask') return name;
  if (PATH_TOOLS.includes(name) && args.path && outside(ctx, args.path) && !(READ_PATH_TOOLS.includes(name) && ctx.inAdded?.(args.path))) return `${name}:external`;
  if (name === 'package_app' && args.folder && outside(ctx, args.folder)) return 'package_app:external';
  if (filesOutside(ctx, name, args)) return `${name}:external`;
  return name;
}

// The tools for GitHub and other code hosts: does this call only look? null: it is none of them.
const HOST_READS = { prs: ['list', 'status', 'get', 'for_branch'], issues: ['list', 'get', 'labels'], checks: ['pr_checks', 'wait', 'workflows', 'runs', 'jobs', 'job_logs'], repos: ['list', 'search'], code: [], releases: ['list', 'latest', 'get', 'notes'], inbox: ['list'] }; // (without an action it is the first)
export function hostOnlyReads(name, args = {}) { const kind = /^(?:github|forge)_(prs|issues|checks|repos|code|releases|inbox)$/.exec(name)?.[1]; if (!kind) return null; return kind === 'code' || HOST_READS[kind].includes(String(args?.action || HOST_READS[kind][0]).toLowerCase()); }
// Plan Mode only looks. Of the tools that can do both, what changes something waits until the plan is approved, whatever the
// permissions are: with Turbo it could merge a pull request while it was planning (2027-01-01).
export function planProblem(name, args = {}) { const changes = hostOnlyReads(name, args) === false || (name === 'manage_environment' && !['list', 'get', 'discover', 'test'].includes(String(args?.action || 'list').toLowerCase())); return changes ? `Plan Mode only looks: ${name} with action ${args?.action} waits until the plan is approved. Put it into the plan.` : ''; }

// What stays inside Comedy Harness and changes nothing on the PC asks nobody, but in "Ask Every Time" ("make sure everything that only run
// inside Comedy Harness and won't affect user PC like built-in browser require no need to ask user for permission", the user, 2027-01-01):
//   its browser (below), its memory, its automations, helpers, code in the closed box and tests in a browser of their own (each tool they call
//   is asked about itself), a program it started itself and now stops, and a new picture, sound or document in its own folder.
// Still asked: a tool an AI made (above), what can't be undone (deleting an automation), and whatever tells it how to work from now on (skills, MCP servers).
// These ask by themselves, in every permission preset, Turbo too, because only they know what a person has to see first: the old and the new
// value of a setting, the names of the chats that go to Recently Deleted, a file's website and size. Asked here as well, it would be asked twice.
const deletesChats = (name, args) => name === 'manage_chats' && /^(?:delete|remove|trash)$/i.test(String(args?.action || ''));
const asksItself = (name, args, ctx) => (name === 'change_setting' && !onlyReads(name, args)) || deletesChats(name, args) || (name === 'download_file' && ctx.askBeforeDownload !== false);
const STAYS_INSIDE = new Set(['remember', 'memory_write', 'memory_forget', 'read_chat_notes', 'delegate_task', 'hand_off_task', 'inspect_frame', 'scrub_clip', 'diff_frames', 'run_code', 'run_e2e']);
const MAKES_NEW = new Set(['create_image', 'make_qr', 'create_sound', 'create_video', 'create_3d', 'create_presentation', 'create_document', 'create_spreadsheet', 'create_pdf', 'create_artifact']);
export function staysInside(name, args = {}, ctx = {}) {
  if (STAYS_INSIDE.has(name)) return !(name === 'run_e2e' && args.headed);
  const act = String(args.action || '').toLowerCase(); if (name === 'manage_automations') return !['delete', 'remove'].includes(act); if (name === 'manage_task') return ['stop', 'clear'].includes(act); if (name === 'manage_chats') return true; // (renamed, tagged, archived: it can be put back the same way)
 
  if (name === 'edit_image' && !callFiles(name, args).read.length) return !!ctx.ownFolder && !args.path; // (pictures of the chat, and it always makes a new file)
  return MAKES_NEW.has(name) && !!ctx.ownFolder && !args.changes && (!args.path || /^scratchpad[\\/]/i.test(String(args.path)));
}
export function needsApproval(call, ctx) {
  const { name, args = {} } = call;
  // A tool that an AI made, and making or changing one (public/owntools.js): the user is asked every time, in every preset, Turbo too,
  // whatever it touches. No rule, no hook and no "always allow" stands above this.
  if (ownAsks(name, args)) return true;
  if (NO_ASK_TOOLS.has(name) && !(name === 'remember' && args.id)) return false; // looking things up or keeping notes changes nothing outside the chat
  // A browser action that always needs a yes (public/safety.js browserActRisk: sending, deleting for good, accepting
  // terms, buying, a new account, a form): it asks in every preset, Turbo too, and no "allow on this site" covers it.
  if (ctx.webRisk === 'ask') return true;
  if (name === 'monitor' && args.command) return needsApproval({ name: 'run_command', args: { command: args.command } }, ctx); // watching a command runs it
  const preset = base(ctx.preset);
  // A benchmark is what it measures: these commands, this website, this program. A model on this PC costs nothing, one of a provider does.
  if (name === 'benchmark') return benchCalls(args).some((c) => (c.name === 'paid' ? preset !== 'all' : needsApproval(c, ctx))) || (preset === 'ask' && !has(ctx, name));
  const external = ctx.externalFiles || 'ask';
  if (ctx.askBeforeDownload !== false && ctx.download) return true;
  if (ctx.hook === 'ask') return true; // a hook said to ask
  if (ctx.hook === 'allow') return false; // a hook allowed it (downloads still ask, above)
  // Permission rules: "ask" asks even in Turbo, "allow" runs without asking (downloads still ask, above).
  if (ctx.rule?.decision === 'ask') return !has(ctx, name);
  // A command that runs in a folder outside the project: an allowed command ("npm test") was allowed for the project.
  const awayCommand = (name === 'run_command' || (name === 'manage_task' && args.action === 'start')) && !!args.cwd && outside(ctx, args.cwd) && external === 'ask';
  if (ctx.rule?.decision === 'allow' && !awayCommand) return false;
  // A new memory is a note the chat shows; rewriting or deleting one changes what was kept, so it follows the edits' rules.
  if (name === 'memory_write' && !args.id) return false;
  // The AI's notes about the project: reading and keeping them is its own notebook (each change can be put back in the
  // Memory window's history); deleting one follows the edits' rules.
  if (name === 'project_memory' && projectAction(args) !== 'delete') return false;
  // Throwing a worktree away deletes all the work in it: asked about every time, in every permission but Turbo.
  if (name === 'exit_worktree' && args.discard) return preset !== 'all';
  // CodeGraph's explore only reads the project's index: a read like READ_TOOLS, so it asks only in the ask preset.
  if (name === 'mcp_codegraph_explore') return preset === 'ask' && !has(ctx, name);
  // A throwaway copy for testing (lib/testcopy.js) reads the project and writes only in the chat's own scratchpad.
  if (name === 'test_copy') return preset === 'ask' && !has(ctx, name);
  // Other MCP servers' tools: Comedy Harness cannot tell what they do, so each asks (Turbo never asks); manage_mcp
  // starts programs, so adding, connecting and removing ask like a command.
  if (name.startsWith('mcp_') && name !== 'mcp_resources' && ctx.isMcp?.(name)) return preset !== 'all' && !has(ctx, name);
  // The screen can show anything (mail, passwords on screen): every capture asks, in every preset but Turbo.
  if (name === 'screen_capture') return preset !== 'all' || !has(ctx, name);
  // Computer use (lib/computer): the AI moves the user's mouse and keyboard and sees everything on the screen. It asks
  // the first time in each chat, in every preset, Turbo too ("Always allow in this chat" covers the rest of the chat);
  // done only gives the screen back.
  if (name === 'computer') return String(args.action || '').toLowerCase() !== 'done' && !has(ctx, name);
  // The user's own browser (signed in to their mail, bank, work): the same, every call asks but in Turbo.
  if (name === 'user_browser') return preset !== 'all' || !has(ctx, name);
  if (['read_clipboard', 'write_clipboard', 'open_application'].includes(name)) return preset !== 'all' && !has(ctx, name);
  if (name === 'manage_mcp') return !['list', 'find', 'search'].includes(String(args.action || 'list').toLowerCase()) && preset !== 'all' && !has(ctx, name);
  // Renaming a local branch changes nothing outside the repo and runs freely; a pushed one needs the user's OK
  // (ctx.renamePushed, set by the server's approvalCtx from the origin remote).
  if (name === 'rename_branch') return !!ctx.renamePushed && preset !== 'all' && !has(ctx, name);
  // Built-in GitHub, Multi-Forge & Environment tools: read actions follow READ_TOOLS; writes ask unless granted or Turbo.
  const reads = hostOnlyReads(name, args); if (reads !== null) return (reads ? preset === 'ask' : preset !== 'all') && !has(ctx, name);
  if (name === 'github_watch_pr') {
    const a = String(args.action || 'status').toLowerCase();
    if (['status', 'check_now', 'unwatch'].includes(a) || (a === 'watch' && !args.auto_fix)) return preset === 'ask' && !has(ctx, name);
    return preset !== 'all' && !has(ctx, name);
  }
  if (name === 'manage_environment') {
    const a = String(args.action || 'list').toLowerCase();
    if (['list', 'get', 'discover', 'test'].includes(a)) return preset === 'ask' && !has(ctx, name);
    return preset !== 'all' && !has(ctx, name);
  }
  // Preview interaction on a local dev server runs freely outside Ask every time (matches web_interact on localhost).
  if (['preview_click', 'preview_fill', 'preview_eval'].includes(name)) {
    if (preset === 'all') return false;
    return preset === 'ask' && !has(ctx, name);
  }
  // REA: looking at files and apps is like reading; running or attaching to programs, devices and writing files asks.
  if (name.startsWith('rea_')) {
    if (preset === 'all') return false;
    if (preset === 'ask' || ctx.reaRisky?.(name)) return !has(ctx, name);
    return external === 'ask' && !!ctx.reaOutside?.(args) && !has(ctx, 'rea:external');
  }
  if (PATH_TOOLS.includes(name) && args.path && outside(ctx, args.path) && external === 'ask' && !(READ_PATH_TOOLS.includes(name) && ctx.inAdded?.(args.path))) return !has(ctx, `${name}:external`);
  if (name === 'package_app' && args.folder && outside(ctx, args.folder) && external === 'ask') return !has(ctx, 'package_app:external');
  if (external === 'ask' && !asksItself(name, args, ctx) && filesOutside(ctx, name, args)) return !has(ctx, `${name}:external`);
  const addresses = name === 'web_fetch' ? urlsOf(args) : [WEB.includes(name) ? args.url : addressOf(name, args)].filter(Boolean);
  if (ctx.internetAccess === 'allowlist') for (const address of addresses) {
    try {
      const host = new URL(address).hostname.toLowerCase();
      if (!(ctx.allowlistDomains || []).some((d) => host === String(d).toLowerCase() || host.endsWith(`.${String(d).toLowerCase()}`))) return true;
    } catch { return true; }
  }
  if (asksItself(name, args, ctx)) return false;
  if (name === 'note_edit' && /^(?:delete|remove|trash)$/i.test(String(args.action || ''))) return preset !== 'all'; // (a yes for one note says nothing about the next)
  if (isWebAct(name, args)) {
    if (preset === 'all') return false;
    // The built-in browser is a part of the app. What reaches past it still asks: buying, sending, deleting, accepting, signing up (webRisk,
    // above), a file of the user's that goes up to a website, and JavaScript of the AI's own, which could do any of that unseen.
    if (preset !== 'ask' && !WEB_JS.has(webAction(args)) && webAction(args) !== 'upload') return false;
    const host = webSite(args, ctx);
    if (!host) return true; // a page we can't name: every action asks, and no "allow on this site" is offered
    if (isLocalSite(host) && preset !== 'ask') return false;
    return !has(ctx, webGrant(args, host));
  }
  // A request to a server on this PC that only looks runs like reading; every other one can change something on the
  // other side, so it asks, once per site in each chat.
  if (name === 'http_request') return harmlessRequest(args) ? preset === 'ask' && !has(ctx, requestGrant(args)) : preset !== 'all' && !has(ctx, requestGrant(args));
  if (name === 'manage_automations') return onlyReads(name, args) || staysInside(name, args, ctx) ? preset === 'ask' && !has(ctx, name) : preset !== 'all' && !has(ctx, name);
  if (name === 'run_command' && !ctx.download && preset !== 'ask' && !awayCommand) {
    if (commandListed(args.command, ctx.allowlistCommands)) return false;
  }
  // Code mode: code that calls MCP servers' tools (servers.<server>.<tool> or tools.mcp_…/rea_…) asks once for the
  // whole run, so the user sees which tools it names; that OK lets this run call them (lib/codecalls.js codeTool).
  if (name === 'run_code' && preset !== 'all' && /\bservers\s*[.[]|\btools\s*(?:\.\s*|\[\s*['"`])(?:mcp_(?!codegraph_explore\b)|rea_)/.test(String(args.code || ''))) return !has(ctx, name);
  if (preset !== 'ask' && staysInside(name, args, ctx)) return false;
  // undo_changes follows edit_file's rules (it writes the files back), except that the user's own latest message
  // asking for the undo is already a yes: it runs without asking. Listing the turns changes nothing, so it is a read.
  if (name === 'undo_changes') {
    const act = String(args.action || 'undo').toLowerCase();
    if (act === 'list') return preset === 'ask' && !has(ctx, name);
    // force writes over what someone else changed since: that is their work, so it is asked about every time.
    if (args.force === true || args.force === 'true') return preset !== 'all';
    if (act !== 'redo' && ctx.wantsUndo) return false;
  }
  if (has(ctx, name)) return false;
  if (ctx.mode === 'chat' && ['web_search', 'web_fetch', 'web_interact', 'find_images'].includes(name)) return false;
  if (preset === 'all') return false;
  if (READ_TOOLS.has(name) || onlyReads(name, args)) return preset === 'ask';
  if ((preset === 'workspace' || preset === 'sandbox') && EDIT_IN_FOLDER.includes(name)) return editTargets(name, args).some((p) => outside(ctx, p));
  // A patch inside the working folder is an edit like any other there.
  if ((preset === 'workspace' || preset === 'sandbox') && name === 'apply_patch') { const files = patchFiles(args.patch); return !files.length || files.some((f) => outside(ctx, f)); }
  if ((preset === 'workspace' || preset === 'sandbox') && FILE_TOOL_NAMES.includes(name)) return filesOutside(ctx, name, args);
  if (name === 'manage_task' && ['list', 'status', 'logs', 'read'].includes(String(args.action || 'list'))) return preset === 'ask';
  return true;
}

// 'run' | 'ask' | 'deny' | 'check'
export function approvalDecision(call, ctx) {
  if (!needsApproval(call, ctx)) return 'run';
  if (ownAsks(call.name, call.args)) return ctx.preset === 'dontask' ? 'deny' : 'ask'; // the user's yes, never the safety check's
  if (ctx.webRisk === 'ask') return ctx.preset === 'dontask' ? 'deny' : 'ask'; // the user's yes, never the safety check's
  if (ctx.preset === 'dontask') return 'deny';
  // The screen and the user's own browser are the user's to show: the safety check does not decide those.
  if (ctx.preset === 'auto' && !ctx.download && ctx.rule?.decision !== 'ask' && ctx.hook !== 'ask' && !['screen_capture', 'computer', 'user_browser', 'read_clipboard', 'write_clipboard', 'open_application'].includes(call.name)) return 'check';
  return 'ask';
}
// A yes that covers only this one call: the screen and the user's own browser ask every time outside Turbo, so "Always
// allow" is not offered for them there, in the app or in an IDE (lib/acp.js).
export const asksEachTime = (name, preset) => (['screen_capture', 'user_browser', 'benchmark'].includes(name) && base(preset) !== 'all') || isOwn(name) || name === MAKE_TOOL; // (benchmark: a yes for these commands says nothing about the next)
// Throwing a worktree away: a yes for one says nothing about the next.
export const oneCallOnly = (name, args) => (name === 'exit_worktree' && !!args?.discard) || (name === 'note_edit' && /^(?:delete|remove|trash)$/i.test(String(args?.action || '')));
export const DONTASK_DENIED = 'Not run: this chat uses the "Don’t Ask" permission preset, so anything that would need the user\'s OK is refused instead of asked. Do it another way that needs no approval, or tell the user what needs their OK.';
