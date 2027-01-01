// Every "/" command of Comedy Harness, in one list: the app's "/" menu, Skills page and /help (public/app.js), the
// terminal's Tab, /help and commands (cli.js, lib/cli-ui.js), what an IDE is told (lib/acp.js) and the table in the
// docs (scripts/docs/commands.mjs) all read it. A new command is added here once; scripts/checks/commands.test.mjs
// fails when a command works somewhere without being in this list, or is in it without working.
// No browser or Node APIs here.
//
//   c     the command                      also  other names that do the same
//   g     its group (COMMAND_GROUPS)       d     what it does (a text of the app: scripts/i18n)
//   in    where it works: a = the app, t = the terminal, i = an IDE
//   next  what can be typed after it       need  true: it does nothing without that
//   nextT the same in the terminal and IDEs, where it differs (there is no box with attached pictures there)
//   t     what it does in the terminal and IDEs, where the app's text talks about its window
//   find  more words to find it by (English; the description is searched too, in the app's language)
//   skill true: one of the AI's own tools (its badge in the menu)

export const COMMAND_GROUPS = [
  ['chats', 'Chats'], ['modes', 'Modes and Models'], ['code', 'Code'], ['git', 'Git and GitHub'], ['files', 'Files, Pictures and Documents'],
  ['notes', 'Notes and Memory'], ['auto', 'Works by Itself'], ['app', 'App and Terminal'], ['fun', 'Numbers and Fun'],
];

export const COMMANDS = [
  // Chats
  { c: '/new', also: ['/clear'], g: 'chats', in: 'ati', d: 'Start a new chat', find: 'fresh reset empty' },
  { c: '/compact', g: 'chats', in: 'ati', d: 'Summarize older messages to free up context. Add what to keep: /compact <focus>', next: 'what to keep', find: 'shorten tokens full memory' },
  { c: '/handoff', g: 'chats', in: 'ati', d: 'Start a new chat from a short brief of this one: /handoff <next goal>', next: 'the next goal', find: 'continue move' },
  { c: '/tree', g: 'chats', in: 'at', d: 'The branches of this chat: switch to one, or carry a summary over', nextT: 'a number, or summarize and a number', find: 'versions history' },
  { c: '/rewind', g: 'chats', in: 'ati', d: 'Undo the AI’s file changes back to a message', nextT: 'a number from the list', find: 'restore revert back checkpoint' },
  { c: '/retry', g: 'chats', in: 'ati', d: 'Answer the last message again. The old answer stays as a branch', find: 'again redo regenerate' },
  { c: '/edit', g: 'chats', in: 'at', d: 'Change your last message and send it again', next: 'the new text', find: 'correct fix rewrite' },
  { c: '/btw', g: 'chats', in: 'ati', d: 'A side question about this chat (not added to it)', next: 'your question', need: true, find: 'ask quick aside' },
  { c: '/steer', g: 'chats', in: 'at', d: 'While the AI works: it reads this at its next step, no Stop (Ctrl+Enter)', next: 'what to change', need: true, find: 'correct running guide' },
  { c: '/inject', g: 'chats', in: 'at', d: 'Context for the AI’s next step, or your next message, without a turn of its own', next: 'the context', need: true, find: 'add info background' },
  { c: '/recap', g: 'chats', in: 'ati', d: 'A short recap of this chat: what was done and what is left', find: 'summary summarize' },
  { c: '/context', g: 'chats', in: 'ati', d: 'What fills the context window, part by part', find: 'tokens full memory size' },
  { c: '/cost', g: 'chats', in: 'ati', d: 'Tokens used in this chat (and the cost, when the provider reports it)', find: 'price money usage spending' },
  { c: '/status', g: 'chats', in: 'ati', d: 'Model, mode, folder, branch, PR watch and loops', t: 'Model, mode, folder, branch, automations and loops', find: 'info state' },
  { c: '/insights', g: 'chats', in: 'ati', d: 'A report on your chats: activity, tools, models, projects', next: 'days, like 30', find: 'statistics stats usage' },
  { c: '/rename', also: ['/title'], g: 'chats', in: 'ati', d: 'Rename this chat: /rename New name', next: 'the new name', find: 'name' },
  { c: '/tag', g: 'chats', in: 'at', d: 'Tag this chat: /tag work (/tag -work takes it away)', next: 'a tag', find: 'label organize' },
  { c: '/archive', g: 'chats', in: 'at', d: 'Hide this chat from the lists without deleting it', find: 'remove hide' },
  { c: '/unarchive', g: 'chats', in: 'at', d: 'Bring an archived chat back into the lists', find: 'show restore' },
  { c: '/pin', also: ['/unpin'], g: 'chats', in: 't', d: 'Pin or unpin this chat', find: 'star top keep' },
  { c: '/search', g: 'chats', in: 't', d: 'Search chats by words or #tag: /search <query>', next: 'words or #tag', need: true, find: 'find filter tag' },
  { c: '/delete', g: 'chats', in: 't', d: 'Move a chat to Recently Deleted: /delete [id]', find: 'trash remove' },
  { c: '/fork', g: 'chats', in: 'at', d: 'Fork this chat into a new one', find: 'copy duplicate branch' },
  { c: '/copy', g: 'chats', in: 'at', d: 'Copy the last reply', find: 'clipboard' },
  { c: '/export', also: ['/export-html'], g: 'chats', in: 'ati', d: 'Save this chat as a file: /export json (all of it), /export md or /export html', next: 'json, md or html', nextT: 'json, md or html, and a file name', find: 'download backup share' },
  { c: '/md', g: 'chats', in: 'at', d: 'Download this chat as Markdown', nextT: 'a file name', find: 'export save text' },
  { c: '/import', g: 'chats', in: 'ati', d: 'Bring back a chat saved as a file: JSON, HTML, Markdown, a trace or a chess game', nextT: 'the file', find: 'open load restore backup export' },
  { c: '/trace', g: 'chats', in: 'at', d: 'How the last answer was worked out, step by step', nextT: 'save, and a file name', find: 'reasoning thinking steps debug' },
  { c: '/sessions', g: 'chats', in: 't', d: 'List the chats in this folder', t: 'Manage chats: /sessions [all|archived|search <query>|delete <id>|trash|restore <id>|pin <id>|unpin <id>|import <file>]', next: 'all, for every chat', find: 'history previous' },
  { c: '/resume', g: 'chats', in: 't', d: 'Go on with another chat: /resume <id>', next: 'the chat’s id', need: true, find: 'continue open' },
  { c: '/help', g: 'chats', in: 'ati', d: 'Show commands', find: 'list how' },

  // Modes and models
  { c: '/mode', g: 'modes', in: 'ati', d: 'Switch mode, your own ones too: /mode <name>', next: 'agent, plan, goal, boost, chat…', find: 'switch change' },
  { c: '/plan', g: 'modes', in: 'ati', d: 'Switch to Plan Mode', next: 'what to plan', find: 'read only think first' },
  { c: '/agent', g: 'modes', in: 'ati', d: 'Switch to Agent Mode', next: 'what to do', find: 'work tools' },
  { c: '/chat', g: 'modes', in: 'ati', d: 'Switch to Chat Mode (no file edits or commands)', next: 'your message', find: 'talk' },
  { c: '/goal', g: 'modes', in: 'ati', d: 'Switch to Goal Mode: it works step by step until the goal is done', next: 'the goal', find: 'finish everything' },
  { c: '/boost', g: 'modes', in: 'ati', d: 'Switch to Boost Mode: it plans first, thinks longer and checks its own work', next: 'what to do', find: 'careful quality' },
  { c: '/grill-me', g: 'modes', in: 'ati', d: 'Answer questions about your plan until every decision is made', next: 'the subject', find: 'questions plan' },
  { c: '/think', also: ['/effort'], g: 'modes', in: 'ati', d: 'Thinking: /think off|on|low|medium|high', next: 'off, on, low, medium or high', find: 'reasoning smart' },
  { c: '/fast', g: 'modes', in: 'ati', d: 'Fast Mode: the fast model from Settings, or thinking off (again: back)', find: 'speed quick' },
  { c: '/model', g: 'modes', in: 'ati', d: 'Choose the model for this chat: /model <name>', next: 'a model’s name', find: 'switch change ai' },
  { c: '/models', g: 'modes', in: 'at', d: 'Manage local Ollama models', t: 'Manage local Ollama models: /models [pull|delete|unload|use <name>]', find: 'download pull delete' },
  { c: '/keys', g: 'modes', in: 't', d: 'Manage saved API keys: /keys, /keys add <provider>, /keys remove <provider>', find: 'api key provider secret token' },
  { c: '/perm', g: 'modes', in: 'ati', d: 'What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo', next: 'ask, reads, workspace, sandbox, auto, dontask or turbo', find: 'permission approval allow safety' },
  { c: '/style', g: 'modes', in: 'ati', d: 'How answers are written: /style concise, explanatory, learning or default', next: 'concise, explanatory, learning or default', find: 'short long tone writing' },

  // Code
  { c: '/code-review', g: 'code', in: 'ati', d: 'Review the changes for bugs', next: 'what to look at', find: 'check mistakes' },
  { c: '/security-review', g: 'code', in: 'ati', d: 'Audit the changes for security problems', next: 'what to look at', find: 'safety vulnerability' },
  { c: '/simplify', g: 'code', in: 'ati', d: 'Review recently changed code for clarity', next: 'what to look at', find: 'clean refactor' },
  { c: '/verify', g: 'code', in: 'ati', d: 'Verify the project end to end', next: 'what to check', find: 'test works' },
  { c: '/e2e', g: 'code', in: 'ati', d: 'End-to-end tests: /e2e runs them, /e2e what to test writes one', next: 'what to test', find: 'browser test' },
  { c: '/init', g: 'code', in: 'ati', d: 'Create or update the project instructions file', find: 'COMEDY.md AGENTS.md rules start' },
  { c: '/deep-research', g: 'code', in: 'ati', d: 'Research a question in depth: /deep-research topic', next: 'the question', find: 'web search report sources' },
  { c: '/rea', g: 'code', in: 'at', d: 'Reverse Engineer Anything: inspect an app, file or page (no text: the REA tab)', t: 'Reverse Engineer Anything: inspect an app, file or page', next: 'an app, file or page', find: 'decompile analyze' },
  { c: '/ide', g: 'code', in: 'at', d: 'Open this project in your editor or file manager', find: 'vscode cursor editor' },
  { c: '/doctor', g: 'code', in: 'at', d: 'Check your tools, Git, GitHub and environments', find: 'problem broken install' },
  { c: '/env', also: ['/environments'], g: 'code', in: 'at', d: 'Environments: folders, worktrees and remote machines', nextT: 'discover', find: 'ssh wsl docker' },
  { c: '/skill-doctor', g: 'code', in: 'at', d: 'Check every skill: what is wrong or worth knowing', find: 'guides problem' },

  // Git and GitHub
  { c: '/diff', g: 'git', in: 'ati', d: 'Show the changed files (Files tab)', t: 'Show the changed files', find: 'changes git' },
  { c: '/branch', g: 'git', in: 'at', d: 'Git branches: /branch opens them, /branch name switches', next: 'a branch', find: 'checkout switch' },
  { c: '/pr', g: 'git', in: 'at', d: 'GitHub pull requests: /pr, /pr 12, /pr issues|actions|repos', next: 'a number, or issues, actions, repos', find: 'merge review' },
  { c: '/autofix-pr', g: 'git', in: 'ati', d: 'Watch this branch’s PR and fix failing checks by itself: /autofix-pr [number]', next: 'the pull request’s number', find: 'ci tests red' },

  // Files, pictures and documents
  { c: '/folder', g: 'files', in: 'at', d: 'Change the working folder', next: 'a folder', find: 'directory project open cd' },
  { c: '/add-dir', g: 'files', in: 'at', d: 'Let this chat work in another folder too: /add-dir [path]', next: 'a folder', find: 'directory' },
  { c: '/attach', g: 'files', in: 't', d: 'Attach a file to your next message: /attach <file> (/attach clear takes them away)', next: 'a file', find: 'picture image pdf upload' },
  { c: '/browser', g: 'files', in: 'at', d: 'Open the Browser tab, or go to an address', t: 'Read a web page, or search the web: /browser <address or words>', next: 'an address, or words to search for', find: 'web page internet search' },
  { c: '/fetch', g: 'files', in: 't', d: 'Read a web page: /fetch <address>', next: 'an address', need: true, find: 'web internet browser url' },
  { c: '/click', g: 'files', in: 't', d: 'Open a link of the page you read last: /click <number or text>', next: 'a number or text', need: true, find: 'web link' },
  { c: '/terminal', g: 'files', in: 'a', d: 'Open a terminal in the working folder (Terms tab)', find: 'shell command console' },
  { c: '/ocr', also: ['/readtext'], g: 'files', in: 'ati', d: 'Read the text in the attached images', t: 'Read the text in a picture: /ocr photo.png', nextT: 'a picture file', find: 'picture photo scan screenshot image', skill: true },
  { c: '/palette', also: ['/colors', '/colours'], g: 'files', in: 'ati', d: 'Color palette of the attached images', t: 'Color palette of a picture: /palette photo.png', nextT: 'a picture file', find: 'picture photo image hex', skill: true },
  { c: '/ratio', g: 'files', in: 'at', d: 'Picture and video shape for this chat: /ratio 16:9, /ratio 9:16, /ratio default', next: '16:9, 9:16, 1:1… or default', find: 'size aspect portrait landscape image' },
  { c: '/ppt', also: ['/pptx', '/slides', '/presentation'], g: 'files', in: 'ati', d: 'Build a PowerPoint: /ppt topic', next: 'the topic', find: 'slides presentation', skill: true },
  { c: '/doc', also: ['/docx', '/word'], g: 'files', in: 'ati', d: 'Build a Word document: /doc topic', next: 'the topic', find: 'letter report write', skill: true },
  { c: '/sheet', also: ['/xlsx', '/excel'], g: 'files', in: 'ati', d: 'Build an Excel spreadsheet: /sheet what it tracks', next: 'what it tracks', find: 'table numbers budget', skill: true },

  // Notes and memory
  { c: '/note', also: ['/notes', '/obsidian'], g: 'notes', in: 'ati', d: 'Obsidian note: /note topic, /note add "text" to Note, /note link A and B, /note search word', next: 'the topic', find: 'write save vault', skill: true },
  { c: '/vault', g: 'notes', in: 'at', d: 'Choose your Obsidian vault (Settings → Obsidian)', t: 'Show or choose the Obsidian vault: /vault <path|name|off>', find: 'notes folder', skill: true },
  { c: '/about-me', g: 'notes', in: 'at', d: 'How the AI writes to you and what it calls you', t: 'How the AI writes to you and what it calls you: /about-me [show|tone|nickname|instructions|help]', nextT: 'tone, nickname, pronouns, instructions… and what to set', find: 'personalization custom instructions tone style emoji nickname pronouns name' },
  { c: '/memory', g: 'notes', in: 'at', d: 'What is kept from one chat to the next: /memory [summary|chats|project|history], or /memory add <text>', t: 'What is kept from one chat to the next: /memory [summary|chats|project|history], /memory add <text>, /memory help', next: 'add, and what to remember', find: 'remember forget saved info notes export import' },
  { c: '/learn', g: 'notes', in: 'ati', d: 'Save lessons or a skill from this chat', next: 'what to look at', find: 'remember memory' },

  // Works by itself
  { c: '/bg', g: 'auto', in: 'at', d: 'Hand a task to a background agent: it works on its own (see the Agents tab)', t: 'Hand a task to a background agent: it works on its own (comedy agents lists them)', next: 'the task', need: true, find: 'background helper parallel' },
  { c: '/tasks', g: 'auto', in: 'ati', d: 'What runs and ran in this chat, and what it printed (Terms tab)', t: 'What runs and ran in this chat, and what it printed', nextT: 'an id, stop <id> or clear', find: 'background commands processes output log running bash jobs stop' },
  { c: '/loop', g: 'auto', in: 'at', d: 'Repeat a prompt: /loop 5m prompt, /loop list, /loop stop [id|all]', next: '5m and what to do', find: 'every again timer' },
  { c: '/schedule', g: 'auto', in: 'at', d: 'Schedule a recurring automation', t: 'Manage automations: /schedule [on|off|run|delete <id>]', find: 'cron daily every timer' },
  { c: '/benchmark', also: ['/bench'], g: 'code', in: 'ati', d: 'How fast is it? /benchmark node a.js vs node b.js, /benchmark model, /benchmark https://…', next: 'a command, an address or model', find: 'speed time performance tokens per second faster slower measure', skill: true },
  { c: '/workflow', g: 'auto', in: 'ati', d: 'Run a saved workflow: /workflow name (no name: list them)', next: 'a workflow’s name', find: 'script steps' },

  // App and terminal
  { c: '/projects', g: 'app', in: 'at', d: 'Add or manage projects', find: 'folders' },
  { c: '/tools', g: 'app', in: 'at', d: 'Every tool the AI has in this chat, and which it can’t use here', next: 'a word to look for', find: 'abilities functions mcp rea list' },
  { c: '/skills', g: 'app', in: 'at', d: 'Every skill and command you can use', find: 'prompts playbooks guides commands' },
  { c: '/customizations', g: 'app', in: 'a', d: 'Open Customizations (Skills, Rules, REA, MCP)', find: 'settings plugins' },
  { c: '/reload-skills', also: ['/reload'], g: 'app', in: 'ati', d: 'Reload skills and customizations', find: 'refresh extensions' },
  { c: '/focus', g: 'app', in: 'a', d: 'Focus Mode on or off (Alt+Shift+F)', find: 'hide clean screen' },
  { c: '/cli', g: 'app', in: 'a', d: 'Open the terminal CLI in a new window (same chats)', find: 'console' },
  { c: '/settings', g: 'app', in: 'at', d: 'Open Settings, or look for one: /settings web search', t: 'See or change a setting: /settings [<name> [<value>]]', next: 'what you look for', nextT: 'a name, and its new value', find: 'options preferences config change' },
  { c: '/offline', g: 'app', in: 'at', d: 'What won’t work without internet', find: 'wifi connection' },
  { c: '/update', g: 'app', in: 'at', d: 'Update plugins and restart MCP servers', find: 'upgrade version' },
  { c: '/login', g: 'app', in: 't', d: 'Sign in to a provider with your own OAuth app: /login <provider>', next: 'a provider', find: 'account' },
  { c: '/logout', g: 'app', in: 't', d: 'Sign out of a provider: /logout <provider>', next: 'a provider', find: 'account' },
  { c: '/statusline', g: 'app', in: 't', d: 'Show a command’s first line above the prompt: /statusline <command> (or off)', next: 'a command, or off', find: 'bar' },
  { c: '/vim', g: 'app', in: 't', d: 'Vim keys on the input line, on or off', find: 'editor keyboard' },
  { c: '/exit', also: ['/quit'], g: 'app', in: 't', d: 'Leave the terminal chat', find: 'close stop bye' },

  // Numbers and fun
  { c: '/calc', also: ['/calculate', '/math'], g: 'fun', in: 'ati', d: 'Exact calculator: /calc 15% of 240', next: 'a sum, like 15% of 240', need: true, find: 'sum number count percent', skill: true },
  { c: '/roll', also: ['/dice'], g: 'fun', in: 'ati', d: 'Roll dice: /roll d20, /roll 2d6+3 (no type = asks which die)', next: 'd20, 2d6+3…', find: 'random game', skill: true },
  { c: '/flip', also: ['/coin'], g: 'fun', in: 'ati', d: 'Flip a coin: /flip, /flip 5', next: 'how many', find: 'random heads tails', skill: true },
  { c: '/chess', g: 'fun', in: 'at', d: 'Play chess against this chat’s model: /chess, /chess black 5, /chess 3+2, /chess no timer', next: 'black, a level, a clock', find: 'game' },
  { c: '/block-cascade', g: 'fun', in: 'at', d: 'Play Block Cascade (falling blocks), also while a reply is being written', t: 'Play Block Cascade (falling blocks), also while a reply is being written (Ctrl+T then)', find: 'game wait bored blocks' },
  { c: '/joke', g: 'fun', in: 'ati', d: 'Tell a joke (no tokens spent, except in Extra Response Mode)', find: 'funny laugh' },
  { c: '/j', also: ['/hj'], g: 'fun', in: 'ati', d: 'Joking: the joke and pun helper reads this message (/j or /hj anywhere in it)', next: 'your joke', need: true, find: 'pun funny tone' },
];

// What it does and what can follow it, in the words of one place (the app's, or the terminal's and an IDE's).
export const describe = (x, place = 'app') => ({ text: (place !== 'app' && x.t) || x.d || '', next: (place !== 'app' && x.nextT) || x.next || '' });
const PLACE = { app: 'a', terminal: 't', ide: 'i' };
// The commands of one place: 'app', 'terminal' or 'ide' (all of them without one).
export const commandsFor = (place) => (!place ? COMMANDS : Object.hasOwn(PLACE, place) ? COMMANDS.filter((x) => x.in.includes(PLACE[place])) : []);
// Every name a command answers to, with its "/": "/ppt", "/pptx", "/slides"…
export const namesOf = (x) => [x.c, ...(x.also || [])];
// The command a name belongs to ("/slides" → /ppt), or null.
export function findCommand(name, list = COMMANDS) {
  const n = String(name || '').toLowerCase();
  return list.find((x) => namesOf(x).some((y) => y.toLowerCase() === n)) || null; // (an MCP prompt or plugin command can have capitals)
}
// A list of commands as [{ id, title, items }], in the order of COMMAND_GROUPS; groups nobody knows come last.
export function groupCommands(list, titles = COMMAND_GROUPS) {
  const out = titles.map(([id, title]) => ({ id, title, items: list.filter((x) => x.g === id) }));
  for (const x of list) if (!titles.some(([id]) => id === x.g)) { let o = out.find((y) => y.id === x.g); if (!o) out.push(o = { id: x.g, title: x.g, items: [] }); o.items.push(x); }
  return out.filter((o) => o.items.length);
}

// ------------------------------------------------------------------ finding one
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
// Languages written without spaces: a word of one or two characters can stand anywhere in a description (图片, 画像).
const HAN = /\p{Script=Han}/u;
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
// Commands that match what was typed after the "/", best first: the name itself, names that start with it, other names,
// names that contain it, then every word in the description (in the reader's language: tr) or the search words.
export function searchCommands(list, query, { tr = (s) => s, used = {} } = {}) {
  const q = fold(query).replace(/^\//, '').trim();
  if (!q) return [...list];
  const words = q.split(/[\s-]+/).filter(Boolean);
  const rank = (x) => {
    const names = namesOf(x).map((n) => fold(n).slice(1));
    if (names[0] === q) return 0;
    if (names.includes(q)) return 1;
    if (names[0].startsWith(q)) return 2;
    if (names.some((n) => n.startsWith(q))) return 3;
    if (q.length < 2 && !HAN.test(q)) return -1;
    if (names.some((n) => n.includes(q))) return 4;
    const text = ` ${fold(`${tr(x.d || '')} ${x.d || ''} ${x.find || ''}`)} `;
    if (words.every((w) => text.includes(` ${w}`))) return 5;
    return (q.length >= 3 || NO_SPACES.test(q)) && words.every((w) => text.includes(w)) ? 6 : -1;
  };
  return list.map((x, i) => ({ x, i, r: rank(x) })).filter((o) => o.r >= 0)
    .sort((a, b) => a.r - b.r || (used[b.x.c] || 0) - (used[a.x.c] || 0) || a.i - b.i).map((o) => o.x);
}
// How far two words are apart: letters changed, added, left out or swapped.
function distance(a, b, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
// "Did you mean…?": up to three commands whose name is a slip away from an unknown one, else what the word finds.
export function didYouMean(name, list = COMMANDS, opts = {}) {
  if (String(name || '').length > 120) return []; // (no command is that long, so it is no slip of one: a pasted text after a "/" was still looked for in every description)
  const n = fold(name).replace(/^\//, '');
  if (!n) return [];
  const most = n.length <= 3 ? 1 : n.length <= 6 ? 2 : 3;
  const near = list.map((x, i) => ({ x, i, d: Math.min(...namesOf(x).map((y) => distance(n, fold(y).slice(1), most))) })).filter((o) => o.d <= most).sort((a, b) => a.d - b.d || a.i - b.i).map((o) => o.x);
  return [...new Set([...near, ...searchCommands(list, n, opts)])].slice(0, 3);
}
// The command at the start of a message, or null when it doesn't start with one: "/etc/hosts", "/README.md", "/ hello"
// and a date like "/2026" are words, not commands. { name, rest }
export function commandOf(text) {
  const m = /^(\/[a-zA-Z][\w:-]*)(?:\s+([\s\S]*))?$/.exec(String(text || '').trim());
  return m ? { name: m[1], rest: (m[2] || '').trim() } : null;
}
// Internet tone tags ("/s", "/srs", "/gen"; public/app.js TONE_TAGS says what each means): words, not commands.
const TONE = new Set('s sarc j hj srs nsrs lh gen g genq pos neg neu nm nbh nay ay rh rt t ij p r c l ly li m hyp ex f th cb q ot lu nf nbr npa pa pc nc ref'.split(' '));
export const isToneTag = (name) => TONE.has(String(name || '').replace(/^\//, '').toLowerCase());
