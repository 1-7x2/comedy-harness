// Comedy Chat, the Android app: this same page, with Chat Mode only (android/README.md). Everything that differs on a phone
// is decided here: which commands and tools there are, what isn't shown, and what a text says instead of "this PC".
// android/web/page.js marks the page (html.phone) before anything else of it runs. On a PC nothing here does anything.
import { useWords } from './i18n.js';
import { APP_TOOL_NAMES, PHONE_APP_TOOLS } from './apptools.js';
import { CALC_CODE } from './codebox.js';
import { EXACT_NAMES } from './exactwords.js';

export const onPhone = () => !!globalThis.document?.documentElement?.classList.contains('phone');

// The "/" commands that work there. The others are about folders, Git, the terminal, or the agent modes.
export const PHONE_COMMANDS = new Set(['/new', '/compact', '/handoff', '/tree', '/retry', '/edit', '/btw', '/steer', '/inject', '/recap', '/context', '/cost', '/insights', '/rename', '/tag', '/archive', '/unarchive', '/fork', '/copy',
  '/export', '/md', '/import', '/trace', '/help', '/think', '/fast', '/model', '/style', '/palette', '/about-me', '/memory', '/skills', '/tools', '/settings',
  '/doc', '/sheet', '/ppt', '/calc', '/roll', '/flip', '/chess', '/block-cascade', '/joke', '/j']);
export const phoneCommands = (list) => (onPhone() ? list.filter((x) => PHONE_COMMANDS.has(x.c)) : list);
// Saved prompts about a folder of code (/review, /fix, /commit … come with the app) have nothing to work on there.
const NEEDS_FOLDER = /working folder|the code named below|this project|Read the project|relevant files/;
export const phonePrompts = (list) => (onPhone() ? list.filter((x) => !NEEDS_FOLDER.test(x.prompt || '')) : list);
// The guides that come with the app are about work on a PC (pull requests, apps, 3D models); your own stay.
export const phoneSkills = (list) => (onPhone() ? list.filter((k) => k.source !== 'builtin') : list);

// Chat Mode's tools that need a PC: its screen, its programs, a browser that draws pictures and videos, or files made on it.
// (Word, Excel and PowerPoint files, sounds and pictures it makes itself: lib/media/renderphone.js.)
const NEEDS_PC = new Set([...APP_TOOL_NAMES.filter((n) => !PHONE_APP_TOOLS.includes(n)), 'download_file', 'check_packages', 'web_interact', 'read_clipboard', 'write_clipboard', 'list_windows', 'open_application', 'push_notification', 'computer', 'screen_capture', 'read_tasks',
  'create_video', 'create_3d', 'read_image_text', 'edit_image', 'create_pdf']);
// What makes files: told to the AI in full only for a message that asks for one, or once it calls one by name. The five are 16,000
// characters, more than all its other tools there, and on a phone most people pay a provider for each of them, with every message.
// (And make_tool, the sixth: for a message that asks for a tool.)
export const PHONE_LATER = new Set(['create_presentation', 'create_document', 'create_spreadsheet', 'create_image', 'create_sound', 'make_tool', ...PHONE_APP_TOOLS, ...EXACT_NAMES, CALC_CODE]);
export const phoneLater = (s, names) => (onPhone() ? names.filter((n) => PHONE_LATER.has(n) && !(s.activeTools || []).includes(n)) : []);
// In its Tools window: of what the AI can't use now, only what it could have on a phone, too (web search that is off, a chat without a video).
export const phoneOff = (off) => (onPhone() ? off.filter((t) => !NEEDS_PC.has(t.name) && /^(web search is off|only while the chat has|the app does these itself)/.test(t.why)) : off);
export const phoneTools = (names) => (onPhone() ? names.filter((n) => !NEEDS_PC.has(n)) : names);

// A chat on a phone is always in Chat Mode, also one that comes from a PC (Import All): it has no folder there.
export function chatOnPhone(s) {
  if (!onPhone() || !s) return s;
  Object.assign(s, { mode: 'chat', checkoutMode: 'local', noProject: true, permission: 'workspace' }); delete s.environmentId; delete s.extraFolders; return s;
}

// What the AI is told about where it is. (On a PC: envLine and abilityNote.)
export const PHONE_NOTE = 'You are in Comedy Chat, the Android app of Comedy Harness, on the user\'s phone. You talk, look things up on the web, remember, and make files when asked, by calling create_document (Word), create_spreadsheet (Excel), create_presentation (PowerPoint), create_image (svg, or html with css only) or create_sound: call it by name, and it loads. Never say that a file was made unless a tool result says so. A file you make gets a card in the chat with Open, Save As and Share: say that it is there, and never name its folder. You can\'t open or change other files on the phone or on a PC, run commands or use other apps, and videos and 3D need Comedy Harness on a PC. Keep answers easy to read on a small screen: short paragraphs, and tables with few columns.';
// (On a PC: "Web & Interactive Browser".)
export const PHONE_WEB = 'Web: you can search with web_search and read pages and links with web_fetch. There is no browser to click in. When you need to SEE something (what a thing looks like, a style, a reference picture), search pictures with web_search type images: you get a picture of the results when you can see. Cite sources as Markdown links.';
// The app's rules for a model, without what a phone doesn't have, and with the app's name here. p: the pieces so far, all of them the app's.
export function phonePrompt(p) {
  for (let i = 0; i < p.length; i++) if (p[i] !== PHONE_NOTE && p[i] !== PHONE_ABILITIES && typeof p[i] === 'string') p[i] = p[i].replaceAll('Comedy Harness', 'Comedy Chat').replace(' read_image_text to read text in an image;', '').replace(', then say where it was saved', ', then say in one line what is in it').replace('(create_image, create_video, create_3d)', '(create_image)').replace('shown on a click', 'shown on a tap').replace('web pages, files, command output, search results, MCP and REA results, issues, pull requests and screenshots', 'web pages, files and search results');
}
export const PHONE_ABILITIES = `About yourself (the user is asking what you can do): you are the AI inside Comedy Chat, the Android app of Comedy Harness, on the user's phone. Answer from this list in your own words, briefly. Never say you lack something listed here, and do not claim anything that is not.
- Earlier chats: you CAN look through the user's earlier chats on this phone (it finds them for you; search_chats).
- Memory: what the user asks you to remember, and what is learned about them from their chats. They see, edit, export and turn off all of it in Memory in the sidebar.
- The web: search the web and read pages; links the user pastes are opened for you; find real pictures by description and show them with their source (find_images).
- Pictures and files the user attaches: you can read them, and measure exact colours in them.
- Videos and sounds the user attaches: you get a video's frames (and can look closer at one), and measured facts about a sound.
- Files you make: Word, Excel and PowerPoint files, pictures and sounds, also a spoken line with the phone's own voice. Each gets a card with Open, Save As and Share.
- Exact tools: dice and coins, an exact calculator, colour palettes, chess against you.
- Not here: the phone's other files, commands, other apps, videos and 3D made by you, Agent, Goal, Boost and Plan Mode. Comedy Harness on a PC has them.
- Models: cloud models with an API key, or the models on the user's own PC, over the same Wi-Fi (Settings → Your PC). Chats stay on this phone.
If the message also asks you to do something, do it.`;

// Holding a finger on something: true where Android's own bar for highlighted text comes up (Copy, Share, Ask About This), so the app
// shows no menu of its own on top of it. A chat, a model, a picture, a link and the chat's name have one.
export const phoneOwnMenu = (t) => onPhone() && !t.closest?.('.session-item, #model-menu .m-item[data-key], #chat-title, a[href], img');

// The settings a phone has no use for: hidden, not left out, because Save reads every field of a page.
const PC_SETTINGS = ['s-ws', 's-workfolder-open', 's-forkwake', 's-ai-branches', 's-pty', 's-ide-auto', 's-keys', 's-storage', 's-webhooks', 's-desktop', 's-ghost', 's-ghost-local', 's-boot', 's-ollama', 's-ms-local', 's-ms-signin', 's-setup', 's-lsp', 's-ubrowser', 's-support', 's-uninstall'];
const PC_FIELDS = ['s-gh-cli', 's-ide-auto', 's-ollama', 's-ws'];
export const PHONE_TABS = ['general', 'models', 'pc', 'about'];
export function phoneSettings(root) {
  if (!onPhone()) return;
  for (const id of PC_SETTINGS) { const x = root.querySelector(`#${id}`); if (!x) continue; const row = x.closest('label.check') || (x.matches('button') && !x.closest('.wf-line') ? x : x.closest('.field')) || x; row.hidden = true; row.dataset.pcOnly = ''; }
  for (const id of PC_FIELDS) { const f = root.querySelector(`#${id}`)?.closest('.field'); if (f) f.dataset.pcOnly = ''; }
}
// (the search in Settings doesn't find them either)
export const phoneFinds = (list) => (onPhone() ? list.filter((x) => !PC_SETTINGS.includes(x.id) && !PC_FIELDS.includes(x.id)) : list);
export const phoneAbout = ({ T, esc, version }) => `<p><b class="notranslate">Comedy Chat ${esc(version)}</b></p><p>${esc(T('The Android app of Comedy Harness, for chats: with cloud models and an API key, or with the models on your own PC.'))}</p><p class="muted">${esc(T('No accounts. Your chats, memory and settings are kept on this phone only. Removing the app deletes them: Export All saves them in one file first.'))}</p>`;
export const phoneStarters = () => [['Explain Something', 'Explain this to me in simple words:'], ['Look Something Up', 'Search the web and tell me what is new about'], ['Write a Message', 'Write a short, friendly message about'], ['Play Chess', '/chess']];

// The same sentence with the phone in it. Both are texts of the app (scripts/i18n), so both are there in every language.
export const PHONE_WORDS = new Map([
  ['What the AI made for you, in {0}', 'What the AI made for you'],
  ['Into the Comedy Harness folder in Documents', 'What the AI made for you'],
  ['Comedy Harness Itself', 'Comedy Chat Itself'],
  ['{0} on this PC', '{0} on your PC'],
  ['App and Terminal', 'App'],
  ['Click to copy', 'Tap to copy'],
  ['{0} image{1} · click a color to copy', '{0} image{1} · tap a color to copy'],
  ['The main colors are {0}. Overall it reads as {1}. Click a color above to copy its code, or copy the whole palette as CSS, JSON or a GIMP palette.', 'The main colors are {0}. Overall it reads as {1}. Tap a color above to copy its code, or copy the whole palette as CSS, JSON or a GIMP palette.'],
  ['Click again to reset', 'Tap again to reset'],
  ['Not open in this window', 'Not on this phone'],
  ['No internet connection. Local models still work.', 'No internet connection'],
  ['“{0}”: not a model server on this PC anymore (Settings → Models & Keys → Model Servers on This PC).', '“{0}”: not a model server on your PC anymore.'],
  ['Changed afterwards by you or a command (overwritten too): {0}.', 'Changed afterwards (overwritten too): {0}.'],
  ['Goes back to before this message: the chat, the files, and everything the AI started after it. You are asked first.', 'Goes back to before this message: the chat, the files the AI made, and what it remembered. You are asked first.'],
  ['What should the agent do?', 'What should the AI do?'],
  ['Include settings (instructions, permissions, skills, memory). API keys and provider URLs are never exported.', 'Include settings (instructions, skills, memory). API keys and provider URLs are never exported.'],
  ['JSON (to import here or on another PC)', 'JSON (to import here, on another phone or on your PC)'],
  ['No {0} API key yet. Add one in Settings → Models & Keys (it stays on this PC).', 'No {0} API key yet. Add one in Settings → Models & Keys (it stays on this phone).'],
  ['Leave this window open until it is done.', 'Keep Comedy Chat open until it is done.'],
  ['There isn’t enough space on this PC: it needs {0}, and {1} are free.', 'There isn’t enough space on this phone: it needs {0}, and {1} are free.'],
  ['Notify me when a reply or an automation finishes, or something needs my OK, while Comedy Harness is in the background', 'Notify me when a reply is done while I’m in another app. It goes on there, too.'],
  ['Add keys for as many providers as you like; their models show up in the model picker. Keys stay in this PC’s data folder, are only sent to that provider, and are never exported.', 'Add keys for as many providers as you like; their models show up in the model picker. Keys stay on this phone, locked by Android, and are only sent to that provider.'],
  ['Web search works without a key. With one, that service is asked first, and the search on this PC fills up what is missing. Free tiers at tavily.com and brave.com/search/api.', 'Web search works without a key. With one, that service is asked first, and the search on this phone fills up what is missing. Free tiers at tavily.com and brave.com/search/api.'],
  ['Saved on this PC', 'Saved on this phone'],
  ['Comedy Harness {0} is ready on GitHub Releases', 'Comedy Chat {0} is ready on GitHub Releases'],
  ['Check GitHub for a newer release of Comedy Harness. The Update button shows only when every check on that release passed.', 'Check GitHub for a newer version of Comedy Chat. The Update button shows at the top when there is one.'],
  ['Everything Comedy Harness has on this PC, in one file. Take it to another PC and open it there with Import All.', 'Everything Comedy Chat has on this phone, in one file. Open it with Import All on another phone, or in Comedy Harness on your PC.'],
  ['On the other PC, open Comedy Harness and pick Import All in the bar at the top.', 'On the other phone, or in Comedy Harness on your PC, pick Import All.'],
  ['No model available yet. Add an API key in Settings → Models & Keys, or start Ollama.', 'No model available yet. Add an API key in Settings → Models & Keys, or connect your PC in Settings → Your PC.'],
  ['Ollama isn’t running. Start the Ollama app and try again.', 'Your PC doesn’t answer. Comedy Harness has to be open on it, and the phone on the same Wi-Fi.'],
  ['Drop the file here, or click to choose', 'Tap to choose the file'],
  ['Drop the files here, or click to choose', 'Tap to choose the files'],
  ['Personalization, instructions, projects, automations, plugins, your own agents and hooks', 'Personalization, instructions and what you chose in Settings'],
  ['Brings in a file from Export All. What you have stays: a file with the same name is put beside yours, and of two versions of a chat the newer one wins.', 'Brings in a file from Export All. What you have stays, and of two versions of a chat the newer one wins.'],
  ['An AI is still working. Import when it is done, because Comedy Harness loads again afterwards.', 'An AI is still working. Import when it is done, because Comedy Chat loads again afterwards.'],
  ['A newer Comedy Harness made this file. Update this one first.', 'A newer version made this file. Update Comedy Chat first.'],
  ['Memory Summary, From Chats and Project Memory', 'Memory Summary and From Chats'],
  ['Comedy Harness loads again when you press Done, so you see all of it.', 'Comedy Chat loads again when you press Done, so you see all of it.'],
  ['While the AI works: it reads this at its next step, no Stop (Ctrl+Enter)', 'While the AI works: it reads this at its next step, no Stop'],
  ['← → ↓ move · ↑ turn · Space drop · C keep · P pause', 'Tap: turn · Drag: move · Flick down: drop · Tap Kept: keep'],
  ['Local Models', 'Models on Your PC'],
  ['Local Ollama Models', 'Models on Your PC'],
  ['No local models installed', 'No models on your PC yet'],
  ['Runs on this PC', 'Runs on your PC'],
  ['Comedy Harness does this itself for models on this PC, when you ask for it', 'Comedy Chat does this itself for models on your PC, when you ask for it'],
  ['on this PC', 'on your PC'],
  ["Start Ollama, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.", 'Add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**, or connect your PC in Settings → Your PC.'],
  ["Ollama is running but has no models. Open **Local Models** to get one, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.", 'Your PC has no models yet. Get one there, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.'],
  ["Runs on this PC, without a key and with nothing to install: it asks several search engines at once (DuckDuckGo, Bing, Yahoo Japan, Seznam, Mwmbl and others), leaves out what doesn’t fit, and reads the best pages itself. Your search words go to these engines. More results take longer and use more of the model’s context window.", "Runs on this phone, without a key and with nothing to install: it asks several search engines at once (DuckDuckGo, Bing, Yahoo Japan, Seznam, Mwmbl and others), leaves out what doesn’t fit, and reads the best pages itself. Your search words go to these engines. More results take longer and use more of the model’s context window."],
  ['What stopped Comedy Harness: when, on which system and where in the code. It stays on this PC.', 'What stopped Comedy Chat: when, on which system and where in the code. It stays on this phone.'],
  ['Deleted chats wait here for 30 days, on this PC. Then they are gone for good.', 'Deleted chats wait here for 30 days, on this phone. Then they are gone for good.'],
  ['Kept as files on this PC.', 'Kept as files on this phone.'],
  ['Keeps lasting things you say about yourself: right after a reply, and every few hours from the chats that changed, while nothing runs. Questions and one-off tasks are never kept. It asks your chat’s own model, and one on this PC only while it is loaded.', 'Keeps lasting things you say about yourself: right after a reply, and every few hours from the chats that changed, while nothing runs. Questions and one-off tasks are never kept. It asks your chat’s own model, and one on your PC only while it is loaded.'],
  ['Its saved API key, base URL and extra models are deleted from this PC. Chats that used its models stay.', 'Its saved API key, base URL and extra models are deleted from this phone. Chats that used its models stay.'],
  ['/steer or Ctrl+Enter: the AI reads it at its next step. /inject: context only.', '/steer: the AI reads it at its next step. /inject: context only.'],
  ['Chess board: the arrow keys move over it, Enter picks a piece up and puts it down.', 'Chess board: tap a piece, then the square it goes to.'],
  ['Your queued message is in the box: press Enter to send it.', 'Your queued message is in the box: tap the arrow to send it.'],
  ['Files and quotes go along once this reply is done. Your message stays in the box: press Enter again then, or remove them to send only the text now.', 'Files and quotes go along once this reply is done. Your message stays in the box: tap the arrow again then, or remove them to send only the text now.'],
  ['A report on your chats: activity, tools, models, projects', 'A report on your chats: activity, tools and models'],
  ['What is kept from one chat to the next: /memory [summary|chats|project|history], or /memory add <text>', 'What is kept from one chat to the next: /memory [summary|chats|history], or /memory add <text>'],
  ['e.g. Answer briefly. I use {0} and VS Code. Puns are mandatory.', 'e.g. Answer briefly. I’m learning to cook. Puns are mandatory.'],
  ['{0} is a command of the terminal chat, not of this window.', '{0} is a command of Comedy Harness on a PC, not of this app.'],
  ['A model on this PC: nothing to pay.', 'A model on your PC: nothing to pay.'],
  ['Window on this PC: {0}', 'Window on your PC: {0}'],
  ['Pictures, diagrams and things to click inside a reply', 'Pictures, diagrams and things to tap inside a reply'],
  ['Keys, tokens, passwords, emails and your user folder are replaced before the file is saved.', 'Keys, tokens, passwords and emails are replaced before the file is saved.'],
  ['Ask it like this: /btw what does this function return?', 'Ask it like this: /btw what does this word mean?'],
  ['Recap this chat for me: what I asked for, what was done (files changed, commands run), what is finished and what is still open. A few short bullets.', 'Recap this chat for me: what I asked for, what came out of it, and what is still open. A few short bullets.'],
  ['A new chat in the same folder starts from a short brief of this one. Edit it before it is sent.', 'A new chat starts from a short brief of this one. Edit it before it is sent.'],
  ['Found notes from earlier chats in this project', 'Found notes from earlier chats'],
  ['Where each chat’s window starts (Ollama’s {0}), never past what the model itself supports. It grows by itself as a chat gets longer, up to what fits on this PC for each model; set it higher to go past that. Bigger remembers more but uses more memory and is slower.', 'Where each chat’s window starts (Ollama’s {0}), never past what the model itself supports. It grows by itself as a chat gets longer, up to what fits on your PC for each model; set it higher to go past that. Bigger remembers more but uses more memory and is slower.'],
  ['This PC: {0}{1}, {2} GB RAM.{3}', 'Your PC: {0}{1}, {2} GB RAM.{3}'],
]);
// A text as it reads on a phone: its own words from the list above, and no key names ("Search Chats (Ctrl+K)" is "Search Chats").
const KEYS = / \((?:(?:Ctrl|Alt|Shift|Cmd)\+[^()]+|Enter|Esc)\)$/;
export const phoneWord = (en) => PHONE_WORDS.get(en) ?? (KEYS.test(en) ? en.replace(KEYS, '') : undefined);
// The app's own name. Every text that says "Comedy Harness" says "Comedy Chat" here, in every language ("Comedy-Harness-Ordner" in
// German, too), so none can be forgotten. A text about the program on the PC says "PC", or is about its code: it keeps the name.
export const appName = () => (onPhone() ? 'Comedy Chat' : 'Comedy Harness');
const MEANS_PC = /\bPC\b|^The code is wrong or has run out|pair it again in Comedy Harness|code shown in Comedy Harness/;
export const phoneName = (en, said) => (MEANS_PC.test(en) || typeof said !== 'string' ? said : said.replace(/Comedy([ -])Harness/g, 'Comedy$1Chat'));
if (onPhone()) useWords({ get: phoneWord, name: phoneName }); // (before the loading screen says its first word: android/files.mjs starts with this file)

const $ = (q) => document.querySelector(q);
// An address for the browser: Android hands a link that leaves the app over to it (MainActivity.java).
export function openOutside(url) { const a = document.createElement('a'); a.href = url; a.rel = 'noopener'; a.target = '_blank'; document.body.append(a); a.click(); a.remove(); }
// The grey text in an empty field says what it is for, and a field gives it one line only. Where it doesn't fit, it gets smaller;
// when that isn't enough, it stands below the field, all of it.
const ruler = globalThis.document?.createElement('canvas').getContext('2d');
export function fitHint(i) {
  if (!ruler || !i.placeholder || !i.getClientRects().length) return; const c = getComputedStyle(i); const room = i.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
  const wide = (px) => { ruler.font = `${c.fontWeight} ${px}px ${c.fontFamily}`; return ruler.measureText(i.placeholder).width > room; }; if (!wide(parseFloat(c.fontSize))) { i.classList.remove('small-hint'); return; }
  if (!wide(13)) { i.classList.add('small-hint'); return; }
  const below = document.createElement('div'); below.className = 'help hint-below'; below.textContent = i.placeholder; if (!i.getAttribute('aria-label')) i.setAttribute('aria-label', i.placeholder); i.placeholder = '';
  const row = i.parentElement; if (/flex/.test(getComputedStyle(row).display) && getComputedStyle(row).flexWrap === 'nowrap') row.after(below); else i.after(below);
}
// Once, when the page starts: a few buttons go where a thumb finds them, and Android's Back closes what is on top.
export function setUpPhone({ T, topLayer, newChat, stopEditing, openTools, toolCount }) {
  if (!onPhone()) return;
  const foot = $('#open-settings').parentElement; foot.append($('#import-all'), $('#export-all'));
  // The + under the message box: Photos and Videos opens Android's own photo picker, Files its file window (MainActivity.java tells them
  // apart by what the field accepts). There is no folder and no picture to give a shape here.
  const files = $('#attach-menu [data-attach=files]'); const photos = files.cloneNode(true); photos.dataset.attach = 'photos'; photos.querySelector('use').setAttribute('href', '#i-image'); photos.querySelector('span').textContent = T('Photos and Videos'); files.querySelector('span').textContent = T('Files'); files.before(photos); $('#attach-btn').title = T('Add Files or Photos');
  const pick = $('#file-input').cloneNode(); pick.id = 'photo-input'; pick.accept = 'image/*,video/*'; pick.onchange = (e) => $('#file-input').onchange(e); $('#file-input').after(pick);
  // Tools, below Memory: what the AI can use in this chat, and how many. (On a PC it is a row of the side panel, which a phone doesn't have.)
  const tools = $('#open-memory').cloneNode(true); tools.id = 'open-tools-nav'; tools.querySelector('use').setAttribute('href', '#i-hammer'); tools.lastChild.textContent = ` ${T('Tools')}`; tools.onclick = () => openTools(); $('#open-memory').after(tools);
  const count = document.createElement('span'); count.className = 'nav-n notranslate'; tools.append(count); const counted = () => { count.textContent = toolCount() || ''; };
  new MutationObserver(counted).observe($('#sidebar'), { attributes: true, attributeFilter: ['class'] }); new MutationObserver(counted).observe($('#model-btn'), { childList: true, subtree: true, characterData: true }); // (the sidebar opens; the models are there, or another one was picked)
  // Slash Skills, below Tools: every command there is. (On a PC it is a small button at the bottom.) The sidebar closes, as Use puts
  // the command into the message box.
  const skills = $('#open-memory').cloneNode(true); skills.id = 'open-skills-nav'; skills.querySelector('use').setAttribute('href', '#i-zap'); skills.lastChild.textContent = ` ${T('Slash Skills')}`; skills.onclick = () => { $('#sidebar').classList.remove('open'); $('#open-skills').click(); }; tools.after(skills);
  const plus = document.createElement('button'); plus.className = 'icon-btn'; plus.id = 'new-chat-top'; plus.title = T('New Chat'); plus.setAttribute('aria-label', T('New Chat')); plus.innerHTML = '<svg class="ic"><use href="#i-plus"/></svg>'; plus.onclick = () => newChat(); $('#topbar').append(plus);
  for (const tag of document.querySelectorAll('.brand-name .tag:not(.offline), .boot-name .tag')) tag.textContent = 'CHAT';
  const side = $('#sidebar'); document.addEventListener('pointerdown', (e) => { if (side.classList.contains('open') && !side.contains(e.target) && !e.target.closest('#open-sidebar, #modal-backdrop, .menu')) { side.classList.remove('open'); e.preventDefault(); } }, true);
  // On the start screen the message box stands in the middle of what is left, so mostly between two of the screen's pixels,
  // and what is in it a pixel too high. It moves onto the nearest one. (.composer: what is in it sits on whole pixels.)
  const wrap = $('#composer-wrap'); const box = wrap.querySelector('.composer'); let was = 0;
  const onPixels = () => { const y = (box.getBoundingClientRect().top - was) * devicePixelRatio; const next = (Math.round(y) - y) / devicePixelRatio; if (Math.abs(next - was) > 0.005) { was = next; wrap.style.top = `${next}px`; } };
  const watch = new ResizeObserver(onPixels); for (const el of [$('#main'), $('#content'), $('#messages'), wrap]) if (el) watch.observe(el);
  // A model's name that doesn't fit the button in one line gets two (phone.css). Asked in one line first, so it goes back to one.
  const btn = $('#model-btn'); const label = $('#model-label'); const lines = () => { btn.classList.remove('two-lines', 'three-lines'); if (label.scrollWidth > label.clientWidth + 1) btn.classList.add('two-lines'); if (label.scrollHeight > label.clientHeight + 1) btn.classList.add('three-lines'); }; // (three: a long name beside the camera, with wide letters)
  new MutationObserver(lines).observe(label, { childList: true, characterData: true, subtree: true }); new ResizeObserver(lines).observe(box); lines();
  const title = $('#chat-title'); const twice = () => { title.classList.remove('two-lines'); if (title.scrollWidth > title.clientWidth + 1) title.classList.add('two-lines'); };
  new MutationObserver(twice).observe(title, { childList: true, characterData: true, subtree: true }); new ResizeObserver(twice).observe($('#topbar')); twice();
  let asked = 0; const hints = () => { if (!asked) asked = requestAnimationFrame(() => { asked = 0; for (const i of document.querySelectorAll('input[placeholder]')) fitHint(i); }); };
  new MutationObserver(hints).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['placeholder', 'hidden'] }); window.addEventListener('resize', hints); hints();
  // -> true: something was open and is closed now; false: the app goes to the background (MainActivity.java).
  window.__comedyBack = () => {
    const menu = [...document.querySelectorAll('.menu')].some((m) => m.getClientRects().length); const find = $('#find-bar');
    if (menu || find || topLayer()) { (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })); return true; }
    if (side.classList.contains('open')) { side.classList.remove('open'); return true; }
    const marked = getSelection(); if (marked && !marked.isCollapsed) { marked.removeAllRanges(); return true; } // (highlighted text, and Android's bar with it)
    if (document.documentElement.classList.contains('editing-message')) { stopEditing(); return true; }
    return false;
  };
}
