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
export const READ_TOOLS = new Set(['list_dir', 'read_file', 'search_files', 'web_fetch', 'web_search', 'web_interact', 'batch_tools', 'use_skill', 'find_guide', 'find_tool', 'search_chats', 'roll_dice', 'flip_coin', 'calculate', 'detect_palette', 'read_image_text', 'look_at_image', 'lsp', 'monitor']);
export const NO_ASK_TOOLS = new Set(['todo_write', 'ask_user', 'submit_plan', 'remember', 'schedule_task', 'search_chats', 'find_tool', 'find_guide', 'use_skill', 'memory_list', 'memory_read', 'task_board', 'send_message', 'schedule_wakeup']);
export const PRESETS = ['ask', 'reads', 'workspace', 'sandbox', 'all', 'dontask', 'auto'];
const PATH_TOOLS = ['list_dir', 'read_file', 'search_files', 'write_file', 'edit_file', 'multi_edit', 'notebook_edit'];
const READ_PATH_TOOLS = ['list_dir', 'read_file', 'search_files'];
// (run_code: its own code can reach nothing; each tool it calls is checked by these same rules on the server.)
// (run_e2e: opens the project's own pages in a throwaway headless browser whose network is fenced to this PC, and
// saves screenshots in .comedy/tests/results.)
const EDIT_IN_FOLDER = ['write_file', 'edit_file', 'multi_edit', 'notebook_edit', 'create_artifact', 'package_app', 'memory_write', 'enter_worktree', 'exit_worktree', 'run_code', 'run_e2e'];
const WEB = ['web_fetch', 'web_interact'];
const base = (p) => (p === 'dontask' || p === 'auto' ? 'workspace' : PRESETS.includes(p) ? p : 'reads');
const has = (ctx, k) => (ctx.grants || []).includes(k);
const outside = (ctx, p) => !!p && !ctx.inside(p);
const patchFiles = (patch) => [...String(patch || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$|^\+\+\+ (?:b\/)?(.+)$/gm)].map((m) => (m[1] || m[2] || m[3]).trim());

// What "Always allow in this chat" remembers: the tool, or the tool reaching outside the working folder (when the OK
// was given because of the External files policy), which is what needsApproval checks for.
export function approvalKey(call, ctx) {
  const { name, args = {} } = call;
  const preset = base(ctx.preset);
  if (name.startsWith('rea_')) return preset === 'ask' || ctx.reaRisky?.(name) ? name : 'rea:external';
  if ((ctx.externalFiles || 'ask') !== 'ask') return name;
  if (PATH_TOOLS.includes(name) && args.path && outside(ctx, args.path) && !(READ_PATH_TOOLS.includes(name) && ctx.inAdded?.(args.path))) return `${name}:external`;
  if (name === 'package_app' && args.folder && outside(ctx, args.folder)) return 'package_app:external';
  return name;
}

export function needsApproval(call, ctx) {
  const { name, args = {} } = call;
  if (NO_ASK_TOOLS.has(name)) return false; // looking things up or keeping notes changes nothing outside the chat
  if (name === 'monitor' && args.command) return needsApproval({ name: 'run_command', args: { command: args.command } }, ctx); // watching a command runs it
  const preset = base(ctx.preset);
  const external = ctx.externalFiles || 'ask';
  if (ctx.askBeforeDownload !== false && ctx.download) return true;
  if (ctx.hook === 'ask') return true; // a hook said to ask
  if (ctx.hook === 'allow') return false; // a hook allowed it (downloads still ask, above)
  // Permission rules: "ask" asks even in Turbo, "allow" runs without asking (downloads still ask, above).
  if (ctx.rule?.decision === 'ask') return !has(ctx, name);
  if (ctx.rule?.decision === 'allow') return false;
  // Other MCP servers' tools: Comedy Harness cannot tell what they do, so each asks (Turbo never asks); manage_mcp
  // starts programs, so adding, connecting and removing ask like a command.
  if (name.startsWith('mcp_') && ctx.isMcp?.(name)) return preset !== 'all' && !has(ctx, name);
  // The screen can show anything (mail, passwords on screen): every capture asks, in every preset but Turbo.
  if (name === 'screen_capture') return preset !== 'all' || !has(ctx, name);
  // The user's own browser (signed in to their mail, bank, work): the same, every call asks but in Turbo.
  if (name === 'user_browser') return preset !== 'all' || !has(ctx, name);
  if (name === 'manage_mcp') return String(args.action || 'list') !== 'list' && preset !== 'all' && !has(ctx, name);
  // REA: looking at files and apps is like reading; running or attaching to programs, devices and writing files asks.
  if (name.startsWith('rea_')) {
    if (preset === 'all') return false;
    if (preset === 'ask' || ctx.reaRisky?.(name)) return !has(ctx, name);
    return external === 'ask' && !!ctx.reaOutside?.(args) && !has(ctx, 'rea:external');
  }
  if (PATH_TOOLS.includes(name) && args.path && outside(ctx, args.path) && external === 'ask' && !(READ_PATH_TOOLS.includes(name) && ctx.inAdded?.(args.path))) return !has(ctx, `${name}:external`);
  if (name === 'package_app' && args.folder && outside(ctx, args.folder) && external === 'ask') return !has(ctx, 'package_app:external');
  if (WEB.includes(name) && ctx.internetAccess === 'allowlist' && args.url) {
    try {
      const host = new URL(args.url).hostname.toLowerCase();
      if (!(ctx.allowlistDomains || []).some((d) => host === String(d).toLowerCase() || host.endsWith(`.${String(d).toLowerCase()}`))) return true;
    } catch { return true; }
  }
  if (name === 'run_command' && !ctx.download && preset !== 'ask') {
    const cmd = String(args.command || '').trim().toLowerCase();
    if ((ctx.allowlistCommands || []).some((p) => p && cmd.startsWith(String(p).toLowerCase()))) return false;
  }
  if (has(ctx, name)) return false;
  if (ctx.mode === 'chat' && ['web_search', 'web_fetch', 'web_interact'].includes(name)) return false;
  if (preset === 'all') return false;
  if (READ_TOOLS.has(name)) return preset === 'ask';
  if ((preset === 'workspace' || preset === 'sandbox') && EDIT_IN_FOLDER.includes(name)) return outside(ctx, args.path || args.folder || '.');
  // A patch inside the working folder is an edit like any other there.
  if ((preset === 'workspace' || preset === 'sandbox') && name === 'apply_patch') { const files = patchFiles(args.patch); return !files.length || files.some((f) => outside(ctx, f)); }
  if (name === 'manage_task' && ['list', 'status', 'logs', 'read'].includes(String(args.action || 'list'))) return preset === 'ask';
  return true;
}

// 'run' | 'ask' | 'deny' | 'check'
export function approvalDecision(call, ctx) {
  if (!needsApproval(call, ctx)) return 'run';
  if (ctx.preset === 'dontask') return 'deny';
  // The screen and the user's own browser are the user's to show: the safety check does not decide those.
  if (ctx.preset === 'auto' && !ctx.download && ctx.rule?.decision !== 'ask' && ctx.hook !== 'ask' && !['screen_capture', 'user_browser'].includes(call.name)) return 'check';
  return 'ask';
}
export const DONTASK_DENIED = 'Not run: this chat uses the "Don\'t ask" permission preset, so anything that would need the user\'s OK is refused instead of asked. Do it another way that needs no approval, or tell the user what needs their OK.';
