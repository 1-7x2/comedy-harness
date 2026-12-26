// Comedy Chat, the Android app: this same page, with Chat Mode only (android/README.md). Everything that differs on a phone
// is decided here: which commands and tools there are, what isn't shown, and what a text says instead of "this PC".
// android/web/page.js marks the page (html.phone) before anything else of it runs. On a PC nothing here does anything.

export const onPhone = () => !!globalThis.document?.documentElement?.classList.contains('phone');

// The "/" commands that work there. The others are about folders, Git, the terminal, or the agent modes.
export const PHONE_COMMANDS = new Set(['/new', '/compact', '/handoff', '/tree', '/retry', '/edit', '/btw', '/steer', '/inject', '/recap', '/context', '/cost', '/insights', '/rename', '/tag', '/archive', '/unarchive', '/fork', '/copy',
  '/export', '/md', '/import', '/trace', '/help', '/think', '/fast', '/model', '/style', '/palette', '/about-me', '/memory', '/skills', '/settings',
  '/calc', '/roll', '/flip', '/chess', '/block-cascade', '/joke', '/j']);
export const phoneCommands = (list) => (onPhone() ? list.filter((x) => PHONE_COMMANDS.has(x.c)) : list);
// Saved prompts about a folder of code (/review, /fix, /commit … come with the app) have nothing to work on there.
const NEEDS_FOLDER = /working folder|the code named below|this project|Read the project|relevant files/;
export const phonePrompts = (list) => (onPhone() ? list.filter((x) => !NEEDS_FOLDER.test(x.prompt || '')) : list);

// Chat Mode's tools that need a PC: its screen, its programs, a browser that draws pictures and videos, or files made on it.
const NEEDS_PC = new Set(['web_interact', 'read_clipboard', 'write_clipboard', 'list_windows', 'open_application', 'push_notification', 'computer', 'screen_capture', 'read_tasks',
  'create_image', 'create_sound', 'create_video', 'create_3d', 'create_presentation', 'create_document', 'create_spreadsheet', 'read_image_text', 'inspect_frame', 'scrub_clip', 'diff_frames']);
export const phoneTools = (names) => (onPhone() ? names.filter((n) => !NEEDS_PC.has(n)) : names);

// A chat on a phone is always in Chat Mode, also one that comes from a PC (Import All): it has no folder there.
export function chatOnPhone(s) {
  if (!onPhone() || !s) return s;
  Object.assign(s, { mode: 'chat', checkoutMode: 'local', noProject: true }); delete s.environmentId; delete s.extraFolders; return s;
}

// What the AI is told about where it is. (On a PC: envLine and abilityNote.)
export const PHONE_NOTE = 'You are in Comedy Chat, the Android app of Comedy Harness, on the user\'s phone. You talk, look things up on the web and remember. You can\'t open or change files on the phone or on a PC, run commands or use other apps; for that there is Comedy Harness on a PC. Keep answers easy to read on a small screen: short paragraphs, and tables with few columns.';
export const PHONE_ABILITIES = `About yourself (the user is asking what you can do): you are the AI inside Comedy Chat, the Android app of Comedy Harness, on the user's phone. Answer from this list in your own words, briefly. Never say you lack something listed here, and do not claim anything that is not.
- Earlier chats: you CAN look through the user's earlier chats on this phone (it finds them for you; search_chats).
- Memory: what the user asks you to remember, and what is learned about them from their chats. They see, edit, export and turn off all of it in Memory in the sidebar.
- The web: search the web and read pages; links the user pastes are opened for you; find real pictures by description and show them with their source (find_images).
- Pictures and files the user attaches: you can read them, and pick_color reads exact colours.
- Exact tools: dice and coins, an exact calculator, colour palettes, chess against you.
- Not here: files and folders, commands, other apps, Agent, Goal, Boost and Plan Mode. Comedy Harness on a PC has them.
- Models: cloud models with an API key, or the models on the user's own PC, over the same Wi-Fi (Settings → Your PC). Chats stay on this phone.
If the message also asks you to do something, do it.`;

// The settings a phone has no use for: hidden, not left out, because Save reads every field of a page.
const PC_SETTINGS = ['s-ws', 's-workfolder-open', 's-forkwake', 's-ai-branches', 's-pty', 's-ide-auto', 's-keys', 's-storage', 's-webhooks', 's-desktop', 's-vframes', 's-ghost', 's-ghost-local', 's-boot', 's-notify', 's-ollama', 's-ms-local', 's-ms-signin', 's-setup', 's-lsp', 's-ubrowser', 's-support', 's-uninstall'];
const PC_FIELDS = ['s-gh-cli', 's-ide-auto', 's-ollama', 's-ws'];
export const PHONE_TABS = ['general', 'models', 'pc', 'about'];
export function phoneSettings(root) {
  if (!onPhone()) return;
  for (const id of PC_SETTINGS) { const x = root.querySelector(`#${id}`); if (!x) continue; const row = x.closest('label.check') || (x.matches('button') && !x.closest('.wf-line') ? x : x.closest('.field')) || x; row.hidden = true; row.dataset.pcOnly = ''; }
  for (const id of PC_FIELDS) { const f = root.querySelector(`#${id}`)?.closest('.field'); if (f) f.dataset.pcOnly = ''; }
}
export const phoneAbout = ({ T, esc, version }) => `<p><b class="notranslate">Comedy Chat ${esc(version)}</b></p><p>${esc(T('The Android app of Comedy Harness, for chats: with cloud models and an API key, or with the models on your own PC.'))}</p><p class="muted">${esc(T('No accounts. Your chats, memory and settings are kept on this phone only. Removing the app deletes them: Export All saves them in one file first.'))}</p>`;
export const phoneStarters = () => [['Explain Something', 'Explain this to me in simple words:'], ['Look Something Up', 'Search the web and tell me what is new about'], ['Write a Message', 'Write a short, friendly message about'], ['Play Chess', '/chess']];

// The same sentence with the phone in it. Both are texts of the app (scripts/i18n), so both are there in every language.
export const PHONE_WORDS = new Map([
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
  ['Personalization, instructions, projects, automations, plugins, your own agents and hooks', 'Personalization, custom instructions and what you chose in Settings'],
  ['Memory Summary, From Chats and Project Memory', 'Memory Summary and From Chats'],
  ['Comedy Harness loads again when you press Done, so you see all of it.', 'Comedy Chat loads again when you press Done, so you see all of it.'],
  ['While the AI works: it reads this at its next step, no Stop (Ctrl+Enter)', 'While the AI works: it reads this at its next step, no Stop'],
  ['← → ↓ move · ↑ turn · Space drop · C keep · P pause', 'Tap: turn · Drag: move · Flick down: drop · Tap Kept: keep'],
  ['Local Models', 'Models on Your PC'],
  ['Local Ollama Models', 'Models on Your PC'],
  ['No local models installed', 'No models on your PC yet'],
  ['Runs on this PC', 'Runs on your PC'],
  ['on this PC', 'on your PC'],
  ["Start Ollama, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.", 'Add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**, or connect your PC in Settings → Your PC.'],
  ["Ollama is running but has no models. Open **Local Models** to get one, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.", 'Your PC has no models yet. Get one there, or add an API key (DeepSeek, OpenAI, Anthropic, Gemini, OpenRouter and {0} more) in **Settings → Models & Keys**.'],
  ["Runs on this PC, without a key and with nothing to install: it asks several search engines at once (DuckDuckGo, Bing, Yahoo Japan, Seznam, Mwmbl and others), leaves out what doesn’t fit, and reads the best pages itself. Your search words go to these engines. More results take longer and use more of the model’s context window.", "Runs on this phone, without a key and with nothing to install: it asks several search engines at once (DuckDuckGo, Bing, Yahoo Japan, Seznam, Mwmbl and others), leaves out what doesn’t fit, and reads the best pages itself. Your search words go to these engines. More results take longer and use more of the model’s context window."],
]);

const $ = (q) => document.querySelector(q);
// An address for the browser: Android hands a link that leaves the app over to it (MainActivity.java).
export function openOutside(url) { const a = document.createElement('a'); a.href = url; a.rel = 'noopener'; a.target = '_blank'; document.body.append(a); a.click(); a.remove(); }
// The grey text in an empty field says what it is for, and a field gives it one line only. Where it doesn't fit, it gets smaller;
// when that isn't enough, it stands below the field, all of it.
const ruler = globalThis.document?.createElement('canvas').getContext('2d');
export function fitHint(i) {
  if (!i.placeholder || !i.getClientRects().length) return; const c = getComputedStyle(i); const room = i.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
  const wide = (px) => { ruler.font = `${c.fontWeight} ${px}px ${c.fontFamily}`; return ruler.measureText(i.placeholder).width > room; }; if (!wide(parseFloat(c.fontSize))) { i.classList.remove('small-hint'); return; }
  if (!wide(13)) { i.classList.add('small-hint'); return; }
  const below = document.createElement('div'); below.className = 'help hint-below'; below.textContent = i.placeholder; if (!i.getAttribute('aria-label')) i.setAttribute('aria-label', i.placeholder); i.placeholder = '';
  const row = i.parentElement; if (/flex/.test(getComputedStyle(row).display) && getComputedStyle(row).flexWrap === 'nowrap') row.after(below); else i.after(below);
}
// Once, when the page starts: a few buttons go where a thumb finds them, and Android's Back closes what is on top.
export function setUpPhone({ T, topLayer, newChat }) {
  if (!onPhone()) return;
  const foot = $('#open-settings').parentElement; foot.append($('#import-all'), $('#export-all'));
  const plus = document.createElement('button'); plus.className = 'icon-btn'; plus.id = 'new-chat-top'; plus.title = T('New Chat'); plus.setAttribute('aria-label', T('New Chat')); plus.innerHTML = '<svg class="ic"><use href="#i-plus"/></svg>'; plus.onclick = () => newChat(); $('#topbar').append(plus);
  for (const tag of document.querySelectorAll('.brand-name .tag:not(.offline), .boot-name .tag')) tag.textContent = 'CHAT';
  const side = $('#sidebar'); document.addEventListener('pointerdown', (e) => { if (side.classList.contains('open') && !side.contains(e.target) && !e.target.closest('#open-sidebar, #modal-backdrop, .menu')) { side.classList.remove('open'); e.preventDefault(); } }, true);
  // On the start screen the message box stands in the middle of what is left, so mostly between two of the screen's pixels,
  // and what is in it a pixel too high. It moves onto the nearest one. (.composer: what is in it sits on whole pixels.)
  const wrap = $('#composer-wrap'); const box = wrap.querySelector('.composer'); let was = 0;
  const onPixels = () => { const y = (box.getBoundingClientRect().top - was) * devicePixelRatio; const next = (Math.round(y) - y) / devicePixelRatio; if (Math.abs(next - was) > 0.005) { was = next; wrap.style.top = `${next}px`; } };
  const watch = new ResizeObserver(onPixels); for (const el of [$('#main'), $('#content'), $('#messages'), wrap]) if (el) watch.observe(el);
  // A model's name that doesn't fit the button in one line gets two (phone.css). Asked in one line first, so it goes back to one.
  const btn = $('#model-btn'); const label = $('#model-label'); const lines = () => { btn.classList.remove('two-lines'); if (label.scrollWidth > label.clientWidth + 1) btn.classList.add('two-lines'); };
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
    return false;
  };
}
