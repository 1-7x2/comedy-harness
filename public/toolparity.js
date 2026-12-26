// Tools that are in one surface only, and why (roadmap item 93). The app's catalog is TOOL_DEFS in public/app.js
// (with the tools assigned and spread in after it); the terminal's is CLI_TOOL_DEFS in cli.js. The parity check
// (scripts/checks/tool-parity.test.mjs) fails when a tool is in one place only and is not listed here with a reason.
// A tool that needs the app's window is fine here; a tool both surfaces can do belongs in both, not here.
import { STUDIO_READ, STUDIO_MAKE } from './studio.js'; // (relative: the terminal imports this file too)

// In the app, not in the terminal.
export const APP_ONLY = {
  use_skill: 'Older name of find_guide: a call by it is repaired to find_guide on both surfaces (TOOL_ALIASES in public/toolrepair.js); the app keeps the definition for that, the terminal needs none of its own.',
  send_message: 'The terminal forms no team of helpers: cli.js gives the turn loop a no-op formTeam, so helpers work alone and report to the agent that sent them (delegate_task). There is no team mailbox to deliver to.',
  task_board: 'The terminal forms no team of helpers: cli.js gives the turn loop a no-op formTeam, so helpers work alone and report to the agent that sent them (delegate_task). There is no shared team board to act on.',
  submit_plan: 'Plan mode in the terminal (/plan, /mode plan) is read-only and uses exit_plan_mode for plan approval; there is no app approval card for submit_plan.',
  start_session: 'Starting another chat is the app window’s: the terminal runs one chat at a time and answers a call by name that it needs the app (CLI_TEXT in public/forks.js).',
  hand_off_task: 'Handing the job to another chat is the app window’s: the terminal runs one chat at a time and answers a call by name that it needs the app (HANDOFF_CLI_TEXT in public/turnend.js).',
  start_chess: 'In the app a model puts a board into the chat. In the terminal a game takes over the input line, so only the user starts it, with /chess; a model that is asked for a game says so (public/chess/words.js).',
  inspect_frame: 'Looking closer at a video needs the app’s player; the terminal answers a call by name that these need the app (VIDEO_TOOLS_NEED_APP in public/plugins/videotools.js).',
  scrub_clip: 'Looking closer at a video needs the app’s player; the terminal answers a call by name that these need the app (VIDEO_TOOLS_NEED_APP in public/plugins/videotools.js).',
  diff_frames: 'Looking closer at a video needs the app’s player; the terminal answers a call by name that these need the app (VIDEO_TOOLS_NEED_APP in public/plugins/videotools.js).',
};

// In the terminal, not in the app.
export const TERMINAL_ONLY = {};

// "/" commands (public/commands.js) and settings that only the app's window has, and why. A new one works in the terminal
// too, or is written down here (scripts/checks/cli-like-app.test.mjs).
export const APP_ONLY_COMMANDS = {
  '/terminal': 'It opens a terminal in the window; whoever types it in a terminal has one.',
  '/cli': 'It opens the terminal chat from the window; here it is open already.',
  '/focus': 'It hides the window’s sidebar and panels, which a terminal doesn’t have.',
  '/customizations': 'Its window is one place for what the terminal has as commands: comedy skills, mcp, plugin and trust.',
};
export const APP_ONLY_SETTINGS = {
  providerUrls: 'The address of a provider is asked for together with its key: comedy providers add <provider>.',
  extraModels: 'In the terminal any model can be named directly: --model provider:name, or /model provider:name.',
};

// Chat mode's tools, shared by the app (toolCatalog in public/app.js) and the terminal (cliModeTools in cli.js).
// In the terminal, tools in APP_ONLY are omitted because a terminal cannot run them: start_chess needs the app's
// chess board, and inspect_frame / scrub_clip / diff_frames need the app's video player. Web tools need web search
// on, screen_capture needs a display, look_at_image / pick_color join when the chat has pictures, and
// listen_to_sound / view_chat_image join when the chat has sounds or pictures.
export const CHAT_MODE_WEB = ['web_search', 'web_fetch', 'web_interact', 'find_images'];
export const CHAT_MODE_BASE = [
  'search_chats', 'read_chat', 'read_chat_notes', 'remember',
  ...STUDIO_READ, 'start_chess', ...STUDIO_MAKE, // the studio's tools (public/studio.js), the same lists the app spreads
];
export const CHAT_MODE_VISION = ['look_at_image', 'pick_color'];
// Only when the message is about what is remembered (asksAboutMemory), and the notes only where a project has some: they
// would make every "hello" longer.
export const CHAT_MODE_MEMORY = ['memory_list', 'memory_read', 'memory_forget'];
// (read_tasks the same way: once something ran in the chat, or when the message asks about it: wantsPastTasks.)
export const CHAT_MODE_DESKTOP = ['read_clipboard', 'write_clipboard', 'list_windows', 'open_application', 'push_notification'];
export const CHAT_MODE_MEDIA = ['create_image', 'create_sound', 'create_video', 'create_3d'];

export function chatModeTools({ web = true, hasImages = false, hasSounds = false, hasPictures = false, screen = true, terminal = false, memory = false, notes = false, tasks = false } = {}) {
  const list = [
    ...(web ? CHAT_MODE_WEB : []),
    ...CHAT_MODE_BASE,
    ...(memory ? CHAT_MODE_MEMORY : []),
    ...(notes ? ['project_memory'] : []),
    ...(tasks ? ['read_tasks'] : []),
    ...(hasImages ? CHAT_MODE_VISION : []),
    ...CHAT_MODE_DESKTOP,
    'computer',
    ...(screen ? ['screen_capture'] : []),
    ...CHAT_MODE_MEDIA,
    ...(hasSounds ? ['listen_to_sound'] : []),
    ...(hasPictures ? ['view_chat_image'] : []),
  ];
  return terminal ? list.filter((n) => !APP_ONLY[n]) : list;
}
