// Which of the tools that do nearly the same a model is shown, for the app and the terminal alike. Each pair has one
// name on offer, and that one also does what the other did. The older names keep working: a chat from before, a custom
// mode that allows only the older one, or a model that knows them from elsewhere can still call them.
const TWINS = {
  memory_write: 'remember', // (with an id it rewrites a memory)
  monitor: 'sleep_timer', // (with a command or a file it looks again and again)
  schedule_wakeup: 'schedule_task', // (with this_chat)
  exit_plan_mode: 'submit_plan', // (the terminal has no submit_plan, so it keeps exit_plan_mode)
  use_skill: 'find_guide',
  preview_list: 'preview_server', preview_start: 'preview_server', preview_stop: 'preview_server', preview_logs: 'preview_server',
  preview_snapshot: 'web_interact', preview_screenshot: 'web_interact', preview_click: 'web_interact', preview_fill: 'web_interact', preview_eval: 'web_interact',
  preview_console_logs: 'web_interact', preview_network: 'web_interact', preview_inspect: 'web_interact', preview_resize: 'web_interact',
};
export const OLD_TOOLS = Object.keys(TWINS);

// GitHub projects get the github_* tools (they do more there), the others forge_*. host: 'github', 'gitlab' or 'gitea';
// '' when the project has no remote yet, or one neither set knows: then both are there.
const HOST_TWIN = { github_watch_pr: 'forge_checks' };
function hostTwin(name, host) {
  if (host === 'github') return /^forge_/.test(name) ? name.replace('forge_', 'github_') : '';
  if (host === 'gitlab' || host === 'gitea') return (Object.hasOwn(HOST_TWIN, name) ? HOST_TWIN[name] : '') || (/^github_/.test(name) ? name.replace('github_', 'forge_') : '');
  return '';
}
// The names out of `names` that are kept back, each with the one that is offered instead (a Map). Only when that one is
// really there: a mode that allows just the older tool still shows it.
// app: the window, which has submit_plan, but only offers it in Plan Mode. Outside of it exit_plan_mode, its older name, stood in the
// Tools window beside it: 118 built-in tools there, 117 on the GitHub page (the user counted them, 2027-01-01).
export function heldBack(names, { host = '', app = false } = {}) {
  const has = new Set(names); const out = new Map(); if (app && has.has('exit_plan_mode') && has.has('enter_plan_mode')) out.set('exit_plan_mode', 'submit_plan');
  for (const n of has) { const twin = (Object.hasOwn(TWINS, n) ? TWINS[n] : '') || hostTwin(n, host); if (twin && has.has(twin)) out.set(n, twin); }
  return out;
}

export const PREVIEW_SERVER = {
  name: 'preview_server',
  description: "The project's dev server: start it (by name from .comedy/launch.json, a detected script, or your own command; it waits for the port, reuses one that runs, and opens the page in the Browser tab), list what runs and what is set up, read its logs, stop it. Look at the page itself with web_interact (snapshot, inspect, console, network, screenshot, resize).",
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['start', 'list', 'logs', 'stop'], description: 'Default start' },
      name: { type: 'string', description: 'start: which configuration (not needed when there is one)' },
      command: { type: 'string', description: 'start: a program to run instead of a saved configuration' }, args: { type: 'array', items: { type: 'string' }, description: 'start: its arguments' },
      port: { type: 'integer', description: 'start: the port it answers on' }, auto_port: { type: 'boolean', description: 'start: pick a free port and set PORT' }, cwd: { type: 'string', description: 'start: the folder, relative to the project' }, save: { type: 'boolean', description: 'start: keep this command in .comedy/launch.json' },
      server_id: { type: 'string', description: 'logs and stop: which server (from start or list)' }, level: { type: 'string', enum: ['all', 'error'], description: 'logs' }, search: { type: 'string', description: 'logs: only lines with this text' }, lines: { type: 'integer', description: 'logs: how many (default 150)' },
    },
  },
};

const without = (args, ...keys) => Object.fromEntries(Object.entries(args).filter(([k]) => !keys.includes(k)));
// A call to the one tool of a pair that means the other one's work, as the call that does it. This happens before the
// permission rules, the modes and the Sandbox look at the call, so they judge what really runs: a sleep_timer with a
// command is a command. known: does this chat have that tool. Returns { name, args } or null (it is what it says), or
// { error }.
export function realCall(name, args, known) {
  args = args && typeof args === 'object' ? args : {};
  if (name === 'sleep_timer' && (args.command || args.path) && known('monitor')) return { name: 'monitor', args: { ...without(args, 'seconds', 'every_seconds', 'reason'), timeout_seconds: args.seconds ?? 600, ...(args.every_seconds ? { interval_seconds: args.every_seconds } : {}) } };
  if (name === 'schedule_task' && args.this_chat === true && known('schedule_wakeup')) {
    const at = args.at ? Date.parse(String(args.at)) : NaN; const minutes = Number(args.minutes) || (Number.isFinite(at) ? Math.ceil((at - Date.now()) / 60000) : 0) || (/^\d+$/.test(String(args.every || '')) ? Number(args.every) : 0);
    if (!Number.isFinite(minutes) || !(minutes >= 1)) return { error: args.at ? `at "${args.at}" is not a time still to come.` : 'this_chat needs minutes: how long from now (or at, a date and time).' };
    return { name: 'schedule_wakeup', args: { minutes, note: args.prompt } };
  }
  if (name === 'preview_server') {
    const action = String(args.action || 'start').toLowerCase(); const to = `preview_${action === 'log' ? 'logs' : action === 'restart' ? 'start' : action}`;
    if (!['preview_start', 'preview_list', 'preview_logs', 'preview_stop'].includes(to)) return { error: `preview_server has no action "${args.action}": start, list, logs or stop.` };
    return known(to) ? { name: to, args: without(args, 'action') } : { error: `preview_server ${action} is not available in this mode.` };
  }
  if (name === 'web_interact' && String(args.action || '').toLowerCase() === 'inspect' && known('preview_inspect')) return { name: 'preview_inspect', args: { selector: args.selector || args.target || '', ...(args.styles ? { styles: args.styles } : {}) } };
  return null;
}
