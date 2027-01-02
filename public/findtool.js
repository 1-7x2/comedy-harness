// Finding the right tool, for the app and the terminal alike: a few words about each tool, the words people use for what
// it does, and the search behind find_tool. scripts/checks/findtool.test.mjs asks it for about 70 usual jobs, so a new
// tool that gets in the way of another one is noticed.
import { FILE_TOOL_HINTS } from './filetools.js';
import { APP_TOOL_HINTS } from './apptools.js';
import { paramList } from './coretools.js';
import { mcpName, REA_WORDS, TOOL_ALIASES, TOOL_TRIGGERS } from './toolrepair.js';
import { intentText } from './plugins/intents.js';

// name: [a few words for the catalog line in the prompt, other words people use for the job (only the search reads them)]
const ABOUT = {
  list_dir: ['folders and files', 'directory tree show what is in folder ls dir'],
  read_file: ['read a file or document', 'open view show pdf word docx excel xlsx powerpoint pptx text code log contents'],
  find_files: ['find files by name', 'glob locate where search filename newest'],
  search_files: ['search inside files', 'grep regex text code string find occurrences ripgrep'],
  write_file: ['make a new file', 'create save'],
  edit_file: ['change one place in a file', 'modify fix replace line text'],
  run_command: ['run a command', 'shell terminal powershell bash script program execute npm install python'],
  web_search: ['search the web', 'google internet online look up news latest facts'],
  web_fetch: ['read a web page', 'open url link website download page article address'],
  todo_write: ['your task list', 'todo checklist steps plan'],
  ask_user: ['ask the user a question', 'question choose choice clarify confirm'],
  delegate_task: ['give a part to a helper agent', 'subagent helper parallel team delegate'],
  submit_plan: ['show the user your plan', 'plan approval'],
  find_guide: ['load a guide', 'skill playbook how to instructions'],
  multi_edit: ['several places in one file', 'edits replace many changes same file'],
  apply_patch: ['change, move or add several files at once', 'patch diff hunks unified many files'],
  notebook_edit: ['Jupyter notebook cells', 'ipynb python cell'],
  batch_tools: ['several reads at once', 'parallel together many files compare difference between'],
  manage_task: ['background programs: start, output, stop', 'background process server running long job kill stop restart log output daemon watcher'],
  read_tasks: ['what ran before in this chat (or another one) and what it printed', 'earlier previous past finished commands background tasks history output log result build test run again'],
  undo_changes: ['undo or redo what this chat changed (put files back)', 'revert restore rollback rewind back before'],
  package_app: ['update.bat and an installer for an app', 'installer setup exe ship package release distribute windows'],
  create_artifact: ['HTML page, diagram, chart, table or report in the app', 'mermaid flowchart graph chart dashboard slides report visualize widget'],
  make_tool: ['make a new tool', 'create build custom tool own bridge connect program service api integration missing no tool repair fix change tool'],
  create_skill: ['save a guide', 'skill playbook reusable instructions'],
  schedule_task: ['run a prompt later or again and again, or go on in this chat later', 'automation automations schedule recurring every day daily weekly monthly reminder remind wake up wakeup later tomorrow tonight hour cron morning continue resume'],
  web_interact: ['the built-in browser: open, click, fill in and look at pages', 'browser click button form fill type login log in sign in website screenshot scroll navigate inspect element css computed styles responsive mobile tablet phone size console network page javascript'],
  find_images: ['real pictures from the web, shown in your answer with their source', 'photo image picture meme show what looks like'],
  search_chats: ['earlier chats', 'conversation history past before talked discussed previous'],
  read_chat: ['read an earlier chat around a search_chats hit', 'conversation history previous'],
  read_chat_notes: ['notes other chats kept (goal, decisions, state)', 'handoff progress'],
  remember: ['save a memory, or change one', 'memory fact preference note about the user update correct rewrite'],
  memory_list: ['the saved memories', 'what do you know about me remember list show'],
  memory_read: ['one saved memory', 'when saved'],
  memory_forget: ['delete a memory', 'forget remove memories'],
  project_memory: ['your notes about this project, kept for later chats here', 'project notes notebook knowledge decisions lessons conventions why how repository'],
  count_and_sort: ['count words, letters or lines of a text, sort or shuffle a list, pick from it at random', 'how many word count characters sentences alphabetical alphabet order randomize draw winner choose random number between duplicates doubles unique'],
  make_password: ['a strong password, passphrase or PIN that only the user sees', 'generate random secure passwords passcode'], make_qr: ['a QR code for a link, a text or the Wi-Fi', 'qrcode barcode scan phone wifi'],
  calculate_with_code: ['calculate with a small JavaScript program: statistics, chances, simulations, a table', 'average median standard deviation probability simulate simulation combinations python code compute csv numbers percentile correlation'],
  roll_dice: ['dice', 'roll die d20 random number'], flip_coin: ['coin', 'heads tails toss random'], start_chess: ['play chess', 'game board'],
  calculate: ['exact math, and converting units', 'sum percent percentage convert calculator equation add multiply miles kilometers km meters feet inches cm pounds kg ounces celsius fahrenheit cups ml liters gallons hours minutes euros dollars currency'],
  detect_palette: ['the main colors of a picture', 'palette colour scheme'], read_image_text: ['text in a picture', 'ocr read scan extract words screenshot'],
  look_at_image: ['see or measure a picture: built-in vision, zoom, compare', 'describe analyze picture photo image look png jpg screenshot what is in'],
  read_attachment: ['more of a long file attached to this chat: words in it, or from a line on', 'attached document pdf book search read rest page'],
  view_chat_image: ['see a picture from earlier in this chat again (Image 3, Shot 2)', 'previous'],
  pick_color: ['exact colors in a picture (HEX, RGB, cleaned of compression)', 'colour eyedropper pixel'],
  listen_to_sound: ['look closer at an attached sound: a part, a band, or two compared', 'audio hear analyze loudness frequency'],
  inspect_frame: ['one frame of an attached video at full size, or a region of it', ''], scrub_clip: ['a short stretch of an attached video, up to 30 frames a second', ''], diff_frames: ['what changed between two frames of an attached video', ''],
  computer: ["use the user's computer (Windows, macOS, Linux): screenshot, click, type, keys, windows; zoom and measure to check UI", 'mouse keyboard desktop control app window press'],
  screen_capture: ['see the screen: one screenshot (asks every time)', 'monitor desktop'],
  open_application: ['open an app by name (one already open comes to the front), a file or a URL', 'launch start program spotify discord notepad'],
  create_image: ['draw a picture, logo, .svg file or app icon (.ico) from SVG or HTML, or change a part of one', 'icon banner poster illustration design favicon png'],
  create_sound: ['make a sound effect, alarm, song or spoken line as .wav, or a sound module for an app', 'music audio beep melody voice speech speak tts narration'],
  create_video: ['make an animation or video (mp4, webm, gif) with a soundtrack', 'animate clip movie intro'],
  create_3d: ['make 3D with Three.js: a 3D picture or video, or a model file (.glb, .stl, .obj)', 'model render printable mesh'],
  create_presentation: ['PowerPoint', 'slides pptx deck presentation make'], create_document: ['Word', 'docx letter report resume document make'], create_spreadsheet: ['Excel', 'xlsx sheet table spreadsheet make'],
  manage_mcp: ['add or connect MCP servers', 'server connector integration'], mcp_resources: ['list or read what an MCP server offers', 'resource'],
  user_browser: ["the user's own signed-in browser (tabs, read, click, type)", 'chrome edge my browser logged in account tab'],
  run_e2e: ['end-to-end tests of a web app (plain-language specs)', 'e2e test browser ui'],
  lsp: ['errors, definitions, uses and types in code', 'diagnostics warnings compiler compile typecheck lint go to definition references where is used hover type symbols outline language server'],
  check_packages: ['find old packages and known security holes in the dependencies of a project', 'audit vulnerable outdated dependency library npm pip cargo composer cve osv update newest version safe lodash'],
  repo_map: ['outline of an unfamiliar project: main files and what each defines', 'overview structure codebase map architecture understand'],
  run_code: ['many steps in one go (JavaScript), workflows', 'code mode loop script workflow process many'],
  benchmark: ['measure how fast a command, a model (tokens per second), a website or a program is; before and after a change', 'speed time performance faster slower compare duration latency startup load how long profile'],
  test_copy: ['a throwaway copy of the project for risky tests', 'sandbox safe experiment try break temporary'],
  enter_worktree: ['work you want to keep, in a separate Git copy of the project', 'worktree branch isolated separate'],
  exit_worktree: ['leave the Git copy: its changes go on a branch', 'worktree back'],
  rename_branch: ['name the branch the harness made, in the repo\'s style, before a pull request', 'git'],
  github_prs: ['GitHub pull requests (list, get, create, merge, auto-merge, review, inline comments, resolve)', 'pr open request review merge comment'],
  github_issues: ['GitHub issues (list, get, create, update, comment)', 'bug report ticket label'],
  github_checks: ['GitHub CI checks: wait for the result, Actions runs, failed job logs, rerun', 'workflow build failing failed ci pipeline wait'],
  github_watch_pr: ['watch PR checks and reviews with auto-fix CI and auto-archive', 'monitor'],
  github_repos: ['list, search, clone, create or fork GitHub repos', 'repository new'],
  github_code: ['read a GitHub repository without cloning it: files, one file, code search, commits, compare versions', 'readme source remote online what changed between diff tags branches'], github_releases: ['GitHub releases: list, latest, write the notes, publish, add a file', 'release notes changelog version publish download latest'], github_inbox: ['what is waiting on GitHub: notifications, reviews asked for', 'inbox unread mentions'],
  forge_code: ['read a repository on GitLab, Gitea, Forgejo or Codeberg without cloning it', 'readme source commits compare files'], forge_releases: ['releases on GitLab, Gitea or Forgejo', 'release notes changelog version publish'], forge_inbox: ['what is waiting on GitLab, Gitea or Forgejo: to-dos, notifications', 'inbox unread mentions'],
  forge_prs: ['pull or merge requests on GitLab, Gitea, Forgejo or GitHub', 'mr merge request pr codeberg'], forge_issues: ['issues on GitLab, Gitea, Forgejo or GitHub', 'ticket bug codeberg'], forge_checks: ['pipelines and checks on GitLab, Gitea, Forgejo or GitHub', 'ci pipeline build job codeberg'], forge_repos: ['repositories on GitLab, Gitea, Forgejo or GitHub', 'clone codeberg'],
  manage_environment: ['Local, Worktree, SSH, WSL and Docker environments, variables, setup scripts, add_dir', 'environment variable env remote container server folder'],
  start_session: ['start a separate chat for an independent task, running at the same time as you', 'new conversation'],
  wrap_up: ['the next-step box under your final answer: recap, and a question with one or two answers', 'finish summary'],
  mark_chapter: ['a divider when the work moves to a new phase (Exploration, Fix, Verification)', ''], hand_off_task: ['move your job to its own chat to answer an unrelated question here', ''],
  preview_server: ['the project\'s dev server: start, logs, stop', 'preview dev development server localhost launch run website vite npm'],
  read_clipboard: ['read the clipboard', 'copied paste'], write_clipboard: ['copy text to the clipboard', 'copy paste'], list_windows: ['the open windows', 'programs running apps window desktop'],
  read_terminal: ['what the user\'s terminal shows', 'console output terms pane'],
  present_files: ['show clickable files in chat', 'give deliver send file result user'], push_notification: ['desktop notification', 'notify alert toast tell me when'],
  cron_create: ['a loop in this chat while it is open (/loop)', 'repeat again every minutes recurring interval check'], cron_list: ['the loops running in this chat', 'active'], cron_delete: ['stop a loop of this chat', 'cancel end'],
  list_agents: ['running helpers and background agents, and how far one is', 'subagents team progress status'], stop_agent: ['stop a helper that works in the background', 'end cancel kill abort subagent agent'], send_message: ['message a teammate or the lead agent', 'team helper tell'], task_board: ['the team\'s shared task list', 'claim'], enter_plan_mode: ['switch to read-only Plan mode', 'planning'], exit_plan_mode: ['show your plan and leave Plan mode', 'planning'],
  sleep_timer: ['wait: for a task, a time, a command\'s output or a file; wakes at once when it is there', 'sleep timer pause until finish monitor watch poll build ready appears'],
  note_edit: ['correct, rename, move or delete an Obsidian note, or set a property', 'note notes vault fix typo replace change edit property frontmatter remove trash'],
  note_create: ['make an Obsidian note', 'vault markdown'], note_append: ['add to an Obsidian note', 'vault'], note_read: ['read an Obsidian note', 'vault'], note_search: ['search the Obsidian vault', 'notes'], note_folders: ['the folders of the Obsidian vault', ''], note_link: ['link Obsidian notes', ''],
};
// More words for the tools of public/filetools.js, whose hints are there.
const SAYS = {
  move_file: 'mv relocate put into folder organize', copy_file: 'cp duplicate backup', delete_file: 'rm remove trash bin erase clean up',
  rename_symbol: 'refactor method every occurrence', edit_document: 'docx xlsx pptx update cell slide paragraph modify existing', create_pdf: 'export print convert save as',
  edit_image: 'resize crop rotate flip compress shrink smaller convert jpg png webp photo screenshot thumbnail', edit_media: 'cut trim join merge convert compress shrink audio mp3 mp4 wav clip extract song recording ffmpeg mute gif from video turn into',
  read_database: 'sqlite sql query db tables select rows', http_request: 'api post put rest endpoint curl headers json webhook call', ask_secret: 'credential token login api key',
  manage_automations: 'automation automations list show change edit pause resume stop delete scheduled my jobs',
  download_file: 'download save get file from web internet url zip pdf picture installer dataset wget curl', zip_files: 'zip unzip unpack extract compress archive pack packed rar tar folder',
  app_help: 'help guide manual documentation comedy harness app how button menu click where feature explain pair phone turbo permission permissions preset sidebar', manage_chats: 'chat chats conversation title name rename tag label pin archive unarchive organize tidy clean up delete remove trash recently deleted restore project move',
  change_setting: 'setting settings option options preference preferences configure configuration language model effort thinking reasoning context length web results notifications spending cap limit switch turn on off', remind_me: 'remind reminder reminders alarm bell alert later tomorrow tonight appointment dentist medicine birthday call clock',
  system_info: 'pc computer system hardware specs ram memory vram gpu graphics card cpu processor cores disk drive storage space free full battery operating windows version slow process processes',
};
export const TOOL_HINTS = { ...Object.fromEntries(Object.entries(ABOUT).map(([n, [hint]]) => [n, hint])), ...FILE_TOOL_HINTS, ...APP_TOOL_HINTS };
const hintOf = (n) => (Object.hasOwn(TOOL_HINTS, n) ? TOOL_HINTS[n] : '');
const extraWords = (n) => (Object.hasOwn(ABOUT, n) ? ABOUT[n][1] : Object.hasOwn(SAYS, n) ? SAYS[n] : '');

// ---- the search
const SMALL = new Set('the and for with tool tools want need some that this a an my me to of in on it its is are be how can could do does i you from into please use using something anything user users have has would like get got make so then there what which when was will at by or as if out up let lets one two help why did does'.split(' '));
// A word in its plain form: images -> imag, resizing -> resiz, queries -> query, running -> run.
export function stem(word) {
  let w = String(word).toLowerCase(); if (w.length < 4) return w;
  w = w.replace(/ies$/, 'y'); const cut = w.replace(/(?:ings?|ed|es|s)$/, ''); if (cut.length > 2) w = cut;
  return w.replace(/([^aeiou])\1$/, '$1').replace(/e$/, '');
}
const wordsOf = (text) => String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1).map(stem);
const NAMED = 4; const SAID = 3; const TOLD = 1; // a word in the tool's name; in its hint or the words above; only in its description

// query: what the model wrote. items: the tools it may be given: [{ name, description, hint, source }]; source as in
// public/toollist.js. held: tools kept back for a newer one (public/toolchoice.js): found only by their own name.
// Returns { picks, near }: the tools to load (at most 3), or, when nothing fits, the nearest ones to name.
export function searchTools(query, items, o = {}) {
  const r = searchWords(query, items, o); if (r.picks.length) return r;
  const said = intentText(String(query || '')); return said && said !== query ? searchWords(said, items, o) : r; // (asked in another language)
}
function searchWords(query, items, { held = new Map() } = {}) {
  const names = items.map((t) => t.name); const has = new Set(names); const q = String(query || '').trim();
  const known = (x) => { const n = x.toLowerCase(); if (has.has(x)) return x; if (has.has(n)) return n; const to = Object.hasOwn(TOOL_ALIASES, n) ? TOOL_ALIASES[n] : ''; if (to && has.has(to)) return to; if (has.has(`rea_${x}`)) return `rea_${x}`; return mcpName(x, names); };
  // Names: "select:a,b", "a, b", one word, or a name with _ in a sentence. A plain word in a sentence ("open a file",
  // "list my automations") is a word, not the tool other programs call "open" or "list".
  const parts = q.replace(/^select:/i, '').split(/[\s,]+/).filter(Boolean); const byName = parts.map((p) => (parts.length === 1 || /^select:/i.test(q) || /_/.test(p) || (parts.some((x) => has.has(x)) && parts.every((x) => known(x))) ? known(p) : '')).filter(Boolean);
  if (byName.length) return { picks: [...new Set(byName.map((n) => (parts.includes(n) ? n : held.get(n) || n)))], near: [] };

  const words = [...new Set(q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !SMALL.has(w)).map(stem))]; if (!words.length) return { picks: [], near: [] };
  const shown = items.filter((t) => !held.has(t.name)); const sheets = shown.map((t) => ({ t, name: new Set(wordsOf(t.name)), said: new Set(wordsOf(`${t.hint || hintOf(t.name)} ${extraWords(t.name)}`)), told: new Set(wordsOf(t.description)) }));
  const rare = (w) => { const n = sheets.filter((s) => s.name.has(w) || s.said.has(w)).length; return Math.log(1 + sheets.length / (n + 0.5)) / Math.log(1 + sheets.length / 0.5); }; // 1: no tool is about it, near 0: all are
  const weight = new Map(words.map((w) => [w, rare(w)])); const all = [...weight.values()].reduce((a, b) => a + b, 0); const low = q.toLowerCase(); const rea = REA_WORDS.test(q); const first = new Set(TOOL_TRIGGERS.filter(([n, re]) => (n.startsWith('rea_') ? rea && re === REA_WORDS : re.test(q))).map(([n]) => n)); // (the words that call for a tool in a message call for it here, too)
  const scored = sheets.map(({ t, name, said, told }) => {
    let score = 0; let strong = 0; const server = String(t.source?.name || '').toLowerCase(); const named = server.length > 2 && low.includes(server);
    for (const w of words) {
      const k = weight.get(w); const v = name.has(w) ? NAMED : said.has(w) ? SAID : told.has(w) ? TOLD : 0; score += v * k;
      if (v > TOLD || (v && (named || t.source))) strong += k; // (a tool from a server is only known by its description)
    }
    if (named) score += 2; if (first.has(t.name)) score += 6; else if (t.name.startsWith('rea_') && !rea) score *= 0.6; // (REA's many tools don't push the everyday ones aside)
    return { name: t.name, score, share: (strong / all) + (first.has(t.name) ? 1 : 0) };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  const best = scored[0]?.score || 0; const fits = scored.filter((x) => x.share >= 0.45 && x.score >= best * 0.55);
  return { picks: fits.slice(0, 3).map((x) => x.name), near: fits.length ? [] : scored.filter((x) => x.share > 0).slice(0, 3).map((x) => x.name) };
}
// What find_tool answers for what searchTools gave. def(name): its { description, parameters }; loaded: names loaded
// already; elsewhere: names that exist but not in this mode.
export function foundText(q, { picks, near }, { def, loaded = new Set(), elsewhere = [], mode = '' }) {
  const away = elsewhere.length ? `${elsewhere.join(', ')} ${elsewhere.length === 1 ? 'is' : 'are'} not available in ${mode} mode.` : '';
  if (picks.length) return `${picks.map((n) => `${n} (${loaded.has(n) ? 'already loaded' : 'loaded now'}): ${def(n)?.description || ''}\n  Call it with: ${n}({${paramList(def(n))}})`).join('\n\n')}${away ? `\n\n(${away})` : ''}`;
  return `There is no tool for "${String(q).slice(0, 200)}".${away ? ` ${away}` : ''}${near.length ? ` The nearest: ${near.map((n) => `${n}${hintOf(n) ? ` (${hintOf(n)})` : ''}`).join(', ')}.` : ''} Say it in other words, call find_tool with no query for the whole list, do it with a command, or make the tool yourself: make_tool (code, a program on this PC, or a service's address; the user is asked). If none of that works, tell the user that you can't do it.`;
}
