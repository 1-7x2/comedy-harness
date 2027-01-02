// Tools that are in one surface only, and why (roadmap item 93). The app's catalog is TOOL_DEFS in public/app.js
// (with the tools assigned and spread in after it); the terminal's is CLI_TOOL_DEFS in cli.js. The parity check
// (scripts/checks/tool-parity.test.mjs) fails when a tool is in one place only and is not listed here with a reason.
// A tool that needs the app's window is fine here; a tool both surfaces can do belongs in both, not here.
import { STUDIO_READ, STUDIO_MAKE, officeIntent } from './studio.js'; // (relative: the terminal imports this file too)
import { TOOL_TRIGGERS } from './toolrepair.js';
import { APP_TOOL_NAMES } from './apptools.js';
import { CALC_CODE } from './codebox.js';
import { EXACT_NAMES } from './exactwords.js';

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
  'make_tool', // and the tools made with it, own_… (public/owntools.js)
  ...APP_TOOL_NAMES, // the app's guide, the chats, a setting, reminders, this computer (public/apptools.js)
  ...EXACT_NAMES, CALC_CODE, // counting, sorting, a password, a QR code; code that only calculates
];
export const CHAT_MODE_VISION = ['look_at_image', 'pick_color'];
// Only when the message is about what is remembered (asksAboutMemory), and the notes only where a project has some: they
// would make every "hello" longer.
export const CHAT_MODE_MEMORY = ['memory_list', 'memory_read', 'memory_forget'];
// (read_tasks the same way: once something ran in the chat, or when the message asks about it: wantsPastTasks.)
export const CHAT_MODE_DESKTOP = ['read_clipboard', 'write_clipboard', 'list_windows', 'open_application', 'push_notification', 'download_file', 'check_packages']; // ("is lodash 4.17.15 safe?" is asked in a chat, too)
// (edit_image and create_pdf: a photo that was attached, and "as a PDF", are wished for in a chat as often as anywhere)
export const CHAT_MODE_MEDIA = ['create_image', 'create_sound', 'create_video', 'create_3d', 'edit_image', 'create_pdf'];

// Chat Mode starts with the everyday ones. These wait: the text of one comes when a message is about it, or when the model calls it by its name,
// which it reads in one line of its prompt. All of them together were 9,400 tokens in front of every "hello" (2027-01-01), more than a third of
// what a model on a PC starts with. Comedy Chat has a shorter list of its own (PHONE_LATER in public/phone.js).
export const CHAT_MODE_WAITS = new Set(['web_interact', 'read_chat_notes', ...STUDIO_READ.filter((n) => n !== 'calculate'), ...STUDIO_MAKE, 'make_tool', ...APP_TOOL_NAMES, ...EXACT_NAMES, CALC_CODE, ...CHAT_MODE_DESKTOP, 'computer', 'screen_capture', ...CHAT_MODE_MEDIA]);
const WITH_PICTURES = new Set(['detect_palette', 'read_image_text']); // (there from the start once the chat has a picture)
export const chatWaits = (names, loaded = []) => names.filter((n) => CHAT_MODE_WAITS.has(n) && !loaded.includes(n) && !(WITH_PICTURES.has(n) && names.includes('look_at_image')));
// Those of them a message calls for. said: the same words in English (intentText); held: what waits (the phone's own list there).
const OFFICE = { pptx: 'create_presentation', docx: 'create_document', xlsx: 'create_spreadsheet' };
// office: the tool for an Office file, when it is known already (public/promptparts.js).
export function chatWants(text, said, names, held = CHAT_MODE_WAITS, office = undefined) {
  if (!text || text.length > 4000) return []; const kind = office === undefined ? officeIntent(text) || officeIntent(said) : ''; const file = office ?? (kind && Object.hasOwn(OFFICE, kind) ? OFFICE[kind] : '');
  return [...new Set([...TOOL_TRIGGERS.filter(([n, re]) => held.has(n) && (re.test(text) || re.test(said))).map(([n]) => n), ...(file ? [file] : [])])].filter((n) => names.includes(n));
}

export function chatModeTools({ web = true, hasImages = false, hasSounds = false, hasPictures = false, screen = true, terminal = false, memory = false, notes = false, tasks = false, texts = false } = {}) {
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
    ...(texts ? ['read_attachment'] : []), // (a long attached file)
  ];
  return terminal ? list.filter((n) => !APP_ONLY[n]) : list;
}
