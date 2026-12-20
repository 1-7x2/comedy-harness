// Tools that are in one surface only, and why (roadmap item 93). The app's catalog is TOOL_DEFS in public/app.js
// (with the tools assigned and spread in after it); the terminal's is CLI_TOOL_DEFS in cli.js. The parity check
// (scripts/checks/tool-parity.test.mjs) fails when a tool is in one place only and is not listed here with a reason.
// A tool that needs the app's window is fine here; a tool both surfaces can do belongs in both, not here.

// In the app, not in the terminal.
export const APP_ONLY = {
  use_skill: 'Older name of find_guide: a call by it is repaired to find_guide on both surfaces (TOOL_ALIASES in public/toolrepair.js); the app keeps the definition for that, the terminal needs none of its own.',
  send_message: 'The terminal forms no team of helpers: cli.js gives the turn loop a no-op formTeam, so helpers work alone and report to the agent that sent them (delegate_task). There is no team mailbox to deliver to.',
  task_board: 'The terminal forms no team of helpers: cli.js gives the turn loop a no-op formTeam, so helpers work alone and report to the agent that sent them (delegate_task). There is no shared team board to act on.',
  submit_plan: 'Plan mode in the terminal (/plan, /mode plan) is read-only and the plan is the reply itself; there is no approval card to submit it to. The user approves with their next message.',
  enter_plan_mode: 'The terminal user switches modes with /plan and /mode; the plan is the reply itself, so there is no plan card for the model to enter.',
  exit_plan_mode: 'The terminal user switches modes with /plan and /mode; the plan is the reply itself, so there is no plan card for the model to leave.',
  cron_create: 'Recurring loops of an open chat window (startSessionLoop in public/app.js); the terminal schedules work with schedule_task and schedule_wakeup instead.',
  cron_list: 'Recurring loops of an open chat window (startSessionLoop in public/app.js); the terminal schedules work with schedule_task and schedule_wakeup instead.',
  cron_delete: 'Recurring loops of an open chat window (startSessionLoop in public/app.js); the terminal schedules work with schedule_task and schedule_wakeup instead.',
  list_agents: 'The terminal lists its background agents with comedy agents (the same list the app shows); its helpers report back through delegate_task when they finish, so there is nothing else to list.',
  start_session: 'Starting another chat is the app window’s: the terminal runs one chat at a time and answers a call by name that it needs the app (CLI_TEXT in public/forks.js).',
  hand_off_task: 'Handing the job to another chat is the app window’s: the terminal runs one chat at a time and answers a call by name that it needs the app (HANDOFF_CLI_TEXT in public/turnend.js).',
  start_chess: 'The chess board is the app’s window: a terminal has no board to play on.',
  inspect_frame: 'Looking closer at a video needs the app’s player; the terminal answers a call by name that these need the app (VIDEO_TOOLS_NEED_APP in public/plugins/videotools.js).',
  scrub_clip: 'Looking closer at a video needs the app’s player; the terminal answers a call by name that these need the app (VIDEO_TOOLS_NEED_APP in public/plugins/videotools.js).',
  diff_frames: 'Looking closer at a video needs the app’s player; the terminal answers a call by name that these need the app (VIDEO_TOOLS_NEED_APP in public/plugins/videotools.js).',
};

// In the terminal, not in the app.
export const TERMINAL_ONLY = {};
