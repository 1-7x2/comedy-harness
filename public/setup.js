// The setup, the setup guide and the uninstaller (lib/setup/index.js does the work). One page in three places:
//   ?in=setup       the setup window (electron/setupmode.js): language, folder, checklist, installing, guides, done
//   ?in=app         inside the app (its first start, or Settings → Setup Guide): how to use Ollama, Obsidian and GitHub
//                   from Comedy Harness (public/useguides.js), each installed from there when it is missing
//   ?in=uninstall   the uninstaller: what goes, what you keep, removing, done
// Text is English here and translated on screen by public/i18n.js like the rest of the app.
import { screenPixels, centerInk } from '/center.js';
import { lang, setLanguage, t, tl, tr, dec, byteUnit, LANGS } from '/i18n.js';
import { GUIDES } from '/setupguides.js';
import { USE_GUIDES } from '/useguides.js';
import '/suretoggle.js'; // asks before a checkbox changes
import { guideUrl } from '/guidelink.js';

screenPixels();
centerInk('.btn, .tabs button, .os button, .copy, .tag, .brand-tag, .v-b, .try');

const where = new URLSearchParams(location.search).get('in') || 'setup';
const token = location.hash.slice(1);
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(p, body) {
  const res = await fetch(p, { method: body ? 'POST' : 'GET', headers: { 'x-comedy': '1', 'x-setup': token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
  return j;
}
const size = (n) => (!n ? '' : n >= 1e9 ? `${dec(n / 1e9)} ${byteUnit('GB')}` : n >= 1e6 ? `${Math.round(n / 1e6)} ${byteUnit('MB')}` : `${Math.max(1, Math.round(n / 1e3))} ${byteUnit('KB')}`);
const ICONS = {
  check: '<path d="M5 12.25l4.5 4.5L19 7.25"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', folder: '<path d="M3 7.25a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  note: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>', newfolder: '<path d="M3 7.25a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10.75v5M9.5 13.25h5"/>',
  newnote: '<path d="M6 3h8l4 4v14H6z"/><path d="M12 11v6M9 14h6"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  sort: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
};
const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

let S = null; // the state from /api/setup/state
let plan = null; // the uninstaller's plan
const choice = { dir: '', desktop: true, path: true, apps: new Set(), keep: new Set(), remove: new Set(), sandbox: true, confirm: false };
let at = 0;
let poll = 0;
const os = () => (S?.platform === 'win32' ? 'win' : S?.platform === 'darwin' ? 'mac' : 'linux');
let guideOs = '';
let guideTab = 'ollama';
let useTab = USE_GUIDES[0].id; // the in-app guide's topic

const PAGES = {
  setup: ['welcome', 'where', 'choose', 'install', 'guides', 'done'],
  app: ['use'],
  // The setup window when the app is already in place (opened with --setup, the .deb, a portable copy): no folder step.
  standalone: ['welcome', 'choose', 'install', 'guides', 'done'],
  uninstall: ['what', 'removing', 'gone'],
};
const RAIL = { use: 'How to Use Them', welcome: 'Language', where: 'Where It Goes', choose: 'What to Add', install: 'Installing', guides: 'How to Use Them', done: 'Done', what: 'What Happens', removing: 'Removing', gone: 'Done' };
const flow = () => (where === 'setup' && S && S.mode !== 'install' ? 'standalone' : where);
const pages = () => PAGES[flow()] || PAGES.setup;
const page = () => pages()[at];

// ---------------------------------------------------------------- the frame
function rail() {
  // The guide inside the app: its topics as tabs, to jump between.
  if (flow() === 'app') {
    const tabs = $('#note-head .tabs');
    tabs.innerHTML = USE_GUIDES.map((g) => `<button class="notranslate ${g.id === useTab ? 'on' : ''}" data-topic="${g.id}" aria-current="${g.id === useTab}">${esc(g.name)}</button>`).join('');
    tabs.querySelectorAll('[data-topic]').forEach((b) => { b.onclick = () => { useTab = b.dataset.topic; render(); $('#page').scrollTop = 0; $(`#note-head [data-topic="${useTab}"]`)?.focus(); }; });
    return;
  }
  $('#rail-steps').innerHTML = pages().map((p, i) => `<div class="rail-step ${i === at ? 'on' : i < at ? 'past' : ''}"><span class="dot">${i < at ? ic('check') : `<b>${i + 1}</b>`}</span><span>${esc(RAIL[p])}</span></div>`).join('');
  $('#version').textContent = S?.version ? `Comedy Harness ${S.version}` : '';
}
// A button whose work fails says so on the page (nothing else would).
const tell = (work) => async () => { try { await work(); } catch (e) { alertBox(e.message); } };
function bar(buttons) {
  $('#bar').innerHTML = `${where === 'app' && !['install', 'use'].includes(page()) ? '<button class="btn link" data-b="later">Not Now</button>' : ''}<div class="spacer"></div>${buttons.map((b) => `<button class="btn ${b.kind || ''}" data-b="${b.id}" ${b.off ? 'disabled' : ''}>${esc(b.label)}</button>`).join('')}`;
  for (const b of buttons) { const el = $(`[data-b="${b.id}"]`); if (el && b.on) el.onclick = tell(b.on); }
  const later = $('[data-b=later]'); if (later) later.onclick = closeInApp;
}
function go(i) { at = Math.max(0, Math.min(pages().length - 1, i)); render(); $('#page').scrollTop = 0; }
const next = () => go(at + 1);
const back = () => go(at - 1);
function closeInApp() { api('/api/setup/finish', { launch: false }).catch(() => {}); parent.postMessage({ type: 'ch-setup-close' }, location.origin); }
// Esc closes the guide over the app, as its × does: pressed in here, or in the app around it (public/app.js passes it on).
if (where === 'app') {
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeInApp(); } });
  addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.type === 'ch-setup-esc') closeInApp(); });
}
function setTitle() { document.title = t(where === 'uninstall' ? 'Uninstall Comedy Harness' : 'Comedy Harness Setup'); }
// The setup window ends when it is closed, and so does whatever it is still installing: it asks first (asking), and
// leaving is set once it may close.
let leaving = false;
let asking = null;
let holding = false; // the uninstaller's window was asked to close while it was removing
// What the setup writes itself (an error, the uninstaller's log) in the page's language: the known wordings are in the
// language packs as patterns ("deleted {0}"); a program's own output stays as it wrote it.
const said = (s) => { const x = tr(String(s || '')); return x.charAt(0).toUpperCase() + x.slice(1); };
async function finishSetup(launch, anyway = false) {
  try { await api('/api/setup/finish', { launch, anyway }); leaving = true; } catch (e) {
    if (e.message !== 'busy') throw e;
    asking = { launch };
    if (page() !== 'done') at = pages().indexOf('done');
    render();
  }
}
addEventListener('beforeunload', (e) => {
  if (leaving || !S?.job || S.job.done) return;
  // Closing the uninstaller half-way would leave half of it deleted: the window stays until it is done.
  if (where === 'uninstall') { e.preventDefault(); e.returnValue = ''; holding = true; at = pages().indexOf('removing'); render(); return; }
  if (where !== 'setup') return;
  e.preventDefault(); e.returnValue = '';
  asking = { launch: false }; at = pages().indexOf('done'); render();
});

function render() {
  rail();
  const p = page();
  const el = $('#page');
  if (p === 'welcome') {
    el.innerHTML = `<h1>Welcome to Comedy Harness</h1>
      <p class="lead">An AI agent that works on your PC, with models on this PC or from the cloud. First pick your language; the app uses it too, and you can change it later in Settings.</p>
      <div class="langs">${LANGS.map((l) => `<button class="lang notranslate ${S.language === l.code ? 'on' : ''}" data-lang="${l.code}"><b>${esc(l.native)}</b><span>${esc(l.english)}</span></button>`).join('')}</div>`;
    el.querySelectorAll('[data-lang]').forEach((b) => { b.onclick = async () => {
      S.language = b.dataset.lang;
      const saved = await api('/api/setup/language', { language: S.language }).then(() => true, () => false);
      await setLanguage(S.language); setTitle();
      if (saved && where === 'app') parent.postMessage({ type: 'ch-setup-language', language: S.language }, location.origin); // the app switches too
      render();
    }; });
    bar([{ id: 'next', label: 'Next', kind: 'primary', on: next }]);
  } else if (p === 'where') {
    el.innerHTML = `<h1>Where should Comedy Harness go?</h1>
      <p class="lead">It installs for you only, so it needs no administrator rights.</p>
      <div class="field"><label for="dir">Folder</label><div class="row"><input type="text" id="dir" class="notranslate" value="${esc(choice.dir)}" ${S.install?.canPick ? '' : 'readonly'}>${S.install?.canPick ? '<button class="btn" id="pick">Browse…</button>' : ''}</div>
        <div class="help">A folder that already holds other files gets a Comedy Harness folder inside it, so nothing of yours is replaced.</div></div>
      <div class="list">
        ${S.platform === 'win32' ? `<label class="item"><input type="checkbox" id="desk" ${choice.desktop ? 'checked' : ''}><span class="what"><b>A shortcut on the desktop</b><p>The Start menu always gets one.</p></span></label>` : ''}
        <label class="item"><input type="checkbox" id="cmdline" ${choice.path ? 'checked' : ''}><span class="what"><b>The comedy and gh commands in the terminal</b><p>So you can type comedy (the terminal version of Comedy Harness) and gh in any new terminal. The guides use them.</p></span></label>
      </div>`;
    $('#dir').oninput = (e) => { choice.dir = e.target.value; };
    if ($('#pick')) $('#pick').onclick = async () => { const r = await api('/api/setup/pick-folder', { start: choice.dir }).catch(() => ({})); if (r.dir) { choice.dir = r.dir; $('#dir').value = r.dir; } };
    if ($('#desk')) $('#desk').onchange = (e) => { choice.desktop = e.target.checked; };
    $('#cmdline').onchange = (e) => { choice.path = e.target.checked; };
    bar([{ id: 'back', label: 'Back', on: back }, { id: 'next', label: 'Next', kind: 'primary', on: next }]);
  } else if (p === 'use') renderUse(el);
  else if (p === 'choose') renderChoose(el);
  else if (p === 'install') renderInstall(el);
  else if (p === 'guides') renderGuides(el);
  else if (p === 'done') renderDone(el);
  else if (p === 'what') renderWhat(el);
  else if (p === 'removing') renderRemoving(el);
  else if (p === 'gone') renderGone(el);
}

// ---------------------------------------------------------------- the checklist
const APP_TEXT = {
  ollama: 'Runs AI models on this PC, free and private. Comedy Harness uses it for every local model.',
  obsidian: 'Notes as plain Markdown files in a folder of yours. Every AI in Comedy Harness can write notes there.',
  git: 'Keeps the history of your projects. Comedy Harness uses it for undo, worktrees and the Git tab.',
  gh: 'GitHub from the terminal: sign in once, and Comedy Harness can work with your pull requests, issues and checks.',
};
const INCLUDED = [
  ['Node.js', 'What REA, the language servers and many MCP servers run on, when this PC has none that is new enough.'],
  ['CodeGraph', 'A map of a project’s code, so the AI finds the right place in one go.'],
  ['RTK', 'Makes long command output shorter before the AI reads it, which saves tokens.'],
  ['Language Servers and Formatters', 'Errors, definitions and renames for TypeScript, Python, Rust, Go, C and more, and tidy formatting.'],
];
function renderChoose(el) {
  el.innerHTML = `<h1>What else do you want?</h1>
    <p class="lead">Tick what this PC should get. Each one comes from its maker’s own download and is checked before it is installed.</p>
    <div class="list">${S.apps.map((a) => {
      const howTag = a.found ? '<span class="tag ok">Already on This PC</span>' : a.how === 'page' ? '<span class="tag warn">Download It Yourself</span>' : a.admin ? '<span class="tag">Asks for Your Password</span>' : '';
      return `<label class="item ${a.found ? 'locked' : ''}"><input type="checkbox" data-app="${a.id}" ${a.found ? 'disabled' : choice.apps.has(a.id) ? 'checked' : ''}>
        <span class="what"><b><span class="notranslate">${esc(a.name)}</span>${howTag}</b><p>${esc(APP_TEXT[a.id])}</p></span>
        <span class="side">${a.found ? '' : esc(size(a.size))}</span></label>`;
    }).join('')}</div>
    <h2>Always Included</h2>
    <p class="lead">Comedy Harness’s own copies, in its data folder, so nothing is missing later. Programs you already have are used as they are.</p>
    <div class="list">${INCLUDED.map(([n, d]) => `<div class="item locked"><input type="checkbox" checked disabled><span class="what"><b>${esc(n)}</b><p>${esc(d)}</p></span></div>`).join('')}</div>`;
  el.querySelectorAll('[data-app]').forEach((b) => { b.onchange = () => { if (b.checked) choice.apps.add(b.dataset.app); else choice.apps.delete(b.dataset.app); }; });
  bar([{ id: 'back', label: 'Back', on: back }, { id: 'go', label: flow() === 'setup' ? 'Install' : 'Start', kind: 'primary', on: start }]);
}
async function start() {
  try {
    await api('/api/setup/start', { dir: choice.dir, desktop: choice.desktop, path: choice.path, apps: [...choice.apps] });
    next();
  } catch (e) { alertBox(e.message); }
}
function alertBox(text) { const n = document.createElement('div'); n.className = 'note-box notranslate'; n.textContent = said(text); $('#page').prepend(n); }

// ---------------------------------------------------------------- installing
const STEP_NAME = { files: 'Comedy Harness', tools: 'Its Built-In Tools', commands: 'The comedy command and the code copy for the terminal', 'app:ollama': 'Ollama', 'app:obsidian': 'Obsidian', 'app:git': 'Git', 'app:gh': 'GitHub CLI',
  links: 'Shortcuts, Links and Connections', apps: 'The Programs You Ticked', finish: 'The app’s own folder, once this window closes' };
const STATE = { running: 'Working…', done: 'Done', failed: 'Didn’t work' };
const safeLink = (u) => { try { const parsed = new URL(String(u || '')); return /^https?:$/i.test(parsed.protocol) ? { href: parsed.href, host: parsed.host } : null; } catch { return null; } };
function rowHtml(s, job) {
  const pct = s.total ? Math.min(100, Math.round((s.got / s.total) * 100)) : 0;
  const tools = s.id === 'tools' && job.tools ? `<div class="subtools notranslate">${job.tools.map((x) => `<span class="${x.state === 'ready' ? 'ok' : x.state === 'failed' ? 'bad' : x.state === 'installing' ? 'run' : ''}" title="${esc(x.error)}">${esc(x.name)}</span>`).join('')}</div>` : '';
  const dls = s.id === 'tools' && s.state === 'running' && job.downloads?.length ? job.downloads.map((d) => `<div class="meter ${d.total ? '' : 'wait'}"><i style="width:${d.total ? Math.round((d.got / d.total) * 100) : 30}%"></i></div>`).join('') : '';
  const link = s.page ? safeLink(s.page) : null;
  return `<div class="p-row"><div class="p-head">${s.state === 'running' ? '<span class="spin"></span>' : ''}<b>${esc(STEP_NAME[s.id] || s.id)}</b>
      <span class="p-state ${s.state === 'done' ? 'ok' : s.state === 'failed' ? 'bad' : ''}">${s.state === 'running' && s.total ? esc(t('{0} of {1}', size(s.got), size(s.total))) : esc(s.state === 'waiting' ? tl('waiting') : STATE[s.state] || '')}</span></div>
    ${s.state === 'running' && s.id.startsWith('app:') ? `<div class="meter ${s.total && s.phase !== 'install' ? '' : 'wait'}"><i style="width:${s.total && s.phase !== 'install' ? pct : 30}%"></i></div>` : ''}${dls}${tools}
    ${s.error ? `<div class="p-err"><span class="notranslate">${esc(said(s.error))}</span>${link ? ` <a href="${esc(link.href)}" target="_blank" rel="noopener">${esc(t('Get It from {0}', link.host))}</a>` : ''}</div>` : ''}</div>`;
}
function renderInstall(el) {
  const job = S.job || {};
  const failed = (job.steps || []).some((s) => s.state === 'failed');
  el.innerHTML = `<h1>${!job.done ? 'Setting things up' : failed ? 'Almost everything is in place' : 'All set up'}</h1>
    <p class="lead">${!job.done ? 'This takes a few minutes, longer for big downloads like Ollama. You can read the guides in the meantime.' : failed ? 'What didn’t work says why, with a link to get it yourself.' : 'Everything is installed.'}</p>
    <div class="prog">${(job.steps || []).map((s) => rowHtml(s, job)).join('')}</div>`;
  const filesDone = !(job.steps || []).some((s) => s.id === 'files' && s.state !== 'done');
  bar([{ id: 'next', label: job.done ? 'Next' : 'Read the Guides', kind: 'primary', off: !filesDone, on: next }]);
  follow();
}
function follow() {
  clearTimeout(poll);
  if (S.job?.done) return;
  poll = setTimeout(async () => {
    const j = await api('/api/setup/job').catch(() => null);
    if (j) S.job = j;
    if (['install', 'removing', 'use'].includes(page()) || (page() === 'done' && S.job?.done)) render();
    else if (!S.job?.done) follow();
  }, 900);
}

// ---------------------------------------------------------------- the guides
function cmdFor(c) { return typeof c === 'string' ? c : c?.[guideOs] || ''; }
const modKey = () => (guideOs === 'mac' ? '⌘' : 'Ctrl');
const keyText = (k) => k.replace(/Mod/g, modKey());
function pic(name) {
  if (name === 'terminal' || name === 'ollama-run') {
    const prompt = guideOs === 'win' ? 'PS C:\\Users\\you>' : 'you@pc ~ %';
    const body = name === 'terminal' ? `<span class="p">${prompt}</span> ollama --version\nollama version is 0.x.x\n<span class="p">${prompt}</span> <span class="dim">_</span>`
      : `<span class="p">${prompt}</span> ollama run gemma4:e4b\n&gt;&gt;&gt; Hello! What can you do?\nHi! I can answer questions, write and explain code…\n&gt;&gt;&gt; /bye`;
    return `<div class="pic notranslate"><div class="tb"><i></i><i></i><i></i><span>${guideOs === 'win' ? 'Terminal' : 'Terminal'}</span></div><div class="term">${body}</div></div>`;
  }
  if (name === 'vaults') return `<div class="pic"><div class="tb"><i></i><i></i><i></i><span class="notranslate">Obsidian</span></div><div class="vaults notranslate">
      <span class="v-t">Create new vault</span><span class="v-b hl">Create</span><span class="v-s">Create a new Obsidian vault under a folder.</span>
      <span class="v-t">Open folder as vault</span><span class="v-b">Open</span><span class="v-s">Choose an existing folder of Markdown files.</span></div></div>`;
  if (name === 'folder' || name === 'note') {
    return `<div class="pic"><div class="tb"><i></i><i></i><i></i><span class="notranslate">Obsidian</span></div><div class="obs notranslate">
      <div class="files"><div class="icons"><span class="${name === 'note' ? 'hl' : ''}" title="New note">${ic('newnote')}</span><span class="${name === 'folder' ? 'hl' : ''}" title="New folder">${ic('newfolder')}</span><span>${ic('sort')}</span></div>
        <div class="f notranslate">${ic('folder')} Projects</div><div class="f notranslate on">Shopping</div><div class="f notranslate">Ideas</div></div>
      <div class="note notranslate"><div class="h">Shopping</div>- [ ] Tomatoes<br>- [x] Bread<br>See also <span class="ln">[[Ideas]]</span> <span class="tg">#home</span></div></div></div>`;
  }
  if (name === 'device') return `<div class="pic"><div class="tb"><i></i><i></i><i></i><span class="notranslate">github.com/login/device</span></div><div class="device notranslate"><span>Device activation</span><span class="code notranslate">AB12-C3D4</span></div></div>`;
  return '';
}
const stepNum = (n) => `<span class="step-n notranslate" aria-hidden="true"><b>${n}</b></span>`;
function stepHtml(st, info, n) {
  if (st.only && st.only !== guideOs) return '';
  const text = Array.isArray(st.text) ? st.text : st.text ? [st.text[guideOs]].filter(Boolean) : [];
  const cmd = cmdFor(st.cmd);
  const acts = (st.act || []).map((a) => (a.open ? `<button class="btn small" data-open="${a.open}">${esc(a.label)}</button>`
    : a.link ? `<a class="btn small" href="${esc(a.link)}" target="_blank" rel="noopener">${esc(a.label)} ${ic('ext')}</a>`
      : a.models ? `<div class="models">${S.models.map((m) => modelRow(m, info)).join('')}</div>` : '')).join('');
  return `<li>${stepNum(n)}<h3>${esc(st.title)}</h3>${text.map((x) => `<p>${esc(st.textKeys ? t(x, ...st.textKeys.map(keyText)) : x)}</p>`).join('')}
    ${cmd ? `<div class="cmd ${guideOs}"><code class="notranslate">${esc(cmd)}</code><button class="copy" data-copy="${esc(cmd)}">Copy</button></div>` : ''}
    ${st.answers ? `<ol class="answers">${st.answers.map(([q, a]) => `<li><span class="notranslate">${esc(q)}</span> <b class="notranslate">${esc(a)}</b></li>`).join('')}</ol>` : ''}
    ${st.after ? `<p>${esc(st.after)}</p>` : ''}
    ${st.keys ? `<div class="keys">${st.keys.map(([k, w]) => `<span><kbd class="notranslate">${esc(keyText(k))}</kbd></span><span>${esc(w)}</span>`).join('')}</div>` : ''}
    ${st.pic ? pic(st.pic) : ''}${acts ? `<div class="acts">${acts}</div>` : ''}</li>`;
}
function modelRow(m, info) {
  const have = info?.models?.some((x) => x === m || x === `${m}:latest`);
  const p = info?.pulls?.[m];
  const right = have ? '<span class="tag ok">On This PC</span>'
    : p?.running ? `<div class="meter ${p.total ? '' : 'wait'}"><i style="width:${p.total ? Math.round((p.got / p.total) * 100) : 30}%"></i></div>`
      : p?.error ? `<span class="p-state bad">${esc(p.error)}</span>`
        : `<button class="btn small" data-pull="${esc(m)}" ${info?.running ? '' : 'disabled title="Start Ollama first"'}>Download</button>`;
  return `<div class="model"><code class="notranslate">${esc(m)}</code>${right}</div>`;
}
let ollamaInfo = null; let ghFound = null;
async function renderGuides(el) {
  guideOs ||= os();
  const tabAt = guideTab;
  const g = GUIDES[tabAt];
  if (tabAt === 'ollama') ollamaInfo = await api('/api/setup/ollama').catch(() => null);
  if (page() !== 'guides' || guideTab !== tabAt) return;
  if (guideTab === 'github' && ghFound === null) ghFound = !!S.apps.find((a) => a.id === 'gh')?.found || S.job?.steps?.some((s) => s.id === 'app:gh' && s.state === 'done');
  const status = guideTab === 'ollama' ? `<div class="status ${ollamaInfo?.running ? 'ok' : ''}"><i></i>${ollamaInfo?.running ? esc(t('Ollama is running')) : esc(t('Ollama isn’t running yet'))}</div>`
    : guideTab === 'github' && !choice.path && where === 'setup' ? `<div class="note-box">${esc(t('The commands weren’t added to the terminal, so type gh with its full path: {0}', `${S.bin}${S.platform === 'win32' ? '\\gh.cmd' : '/gh'}`))}</div>` : '';
  el.innerHTML = `<div class="tabs">${Object.entries(GUIDES).map(([k, x]) => `<button class="notranslate ${k === guideTab ? 'on' : ''}" data-tab="${k}">${esc(x.name)}</button>`).join('')}
      <div class="os">${[['win', 'Windows'], ['mac', 'macOS'], ['linux', 'Linux']].map(([k, n]) => `<button class="notranslate ${guideOs === k ? 'on' : ''}" data-os="${k}">${n}</button>`).join('')}</div></div>
    <div class="guide-head"><h1>${esc(t('How to Use {0}', g.name))}</h1></div>
    <p class="lead">${esc(g.lead)}</p>${status}
    <ol class="steps">${g.steps.filter((st) => !st.only || st.only === guideOs).map((st, i) => stepHtml(st, ollamaInfo, i + 1)).join('')}</ol>`;
  el.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { guideTab = b.dataset.tab; render(); }; });
  el.querySelectorAll('[data-os]').forEach((b) => { b.onclick = () => { guideOs = b.dataset.os; render(); }; });
  el.querySelectorAll('[data-copy]').forEach((b) => { b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = t('Copied'); setTimeout(() => { b.textContent = t('Copy'); }, 1500); } catch { /* no clipboard */ } }; });
  el.querySelectorAll('[data-open]').forEach((b) => { b.onclick = async () => { b.disabled = true; try { await api('/api/setup/open', { what: b.dataset.open }); } catch (e) { alertBox(e.message); } setTimeout(() => { b.disabled = false; if (page() === 'guides' && guideTab === 'ollama') render(); }, 2500); }; });
  el.querySelectorAll('[data-pull]').forEach((b) => { b.onclick = tell(async () => { b.disabled = true; try { await api('/api/setup/ollama/pull', { model: b.dataset.pull }); } catch (e) { b.disabled = false; throw e; } watchPulls(); }); });
  if (guideTab === 'ollama' && ollamaInfo && Object.values(ollamaInfo.pulls || {}).some((p) => p.running)) watchPulls();
  const tabs = Object.keys(GUIDES);
  const i = tabs.indexOf(guideTab);
  bar([{ id: 'back', label: 'Back', on: () => (i ? (guideTab = tabs[i - 1], render()) : back()) },
    i < tabs.length - 1 ? { id: 'next', label: t('Next: {0}', GUIDES[tabs[i + 1]].name), kind: 'primary', on: () => { guideTab = tabs[i + 1]; render(); } } : { id: 'next', label: 'Next', kind: 'primary', on: next }]);
}
let pullTimer = 0;
function watchPulls() { clearTimeout(pullTimer); pullTimer = setTimeout(async () => { if (page() === 'guides' && guideTab === 'ollama') await renderGuides($('#page')); else if (page() === 'use' && useTab === 'ollama') await renderUse($('#page')); }, 1500); }

// ---------------------------------------------------------------- the guide inside the app
// What to click and what to ask in Comedy Harness itself. A program that isn't on this PC yet is installed from here
// (the same job as the setup's, for that one program); "Try" puts a question in the app's message box.
const toApp = (msg) => parent.postMessage(msg, location.origin);
function useStepHtml(st, n) {
  const cmd = st.cmd ? `<div class="cmd"><code class="notranslate">${esc(st.cmd)}</code><button class="copy" data-copy="${esc(st.cmd)}">${esc(t('Copy'))}</button></div>` : '';
  const tries = st.tries ? `<div class="tries">${st.tries.map((x) => `<button class="try notranslate" data-try="${esc(t(x))}">${esc(t(x))}</button>`).join('')}</div>` : '';
  const acts = (st.act || []).map((a) => (a.settings ? `<button class="btn small" data-settings="${esc(a.settings)}">${esc(a.label)}</button>`
    : a.models ? `<div class="models">${S.models.map((m) => modelRow(m, ollamaInfo)).join('')}</div>` : '')).join('');
  return `<li>${stepNum(n)}<h3>${esc(st.title)}</h3>${(st.text || []).map((x) => `<p>${esc(x)}</p>`).join('')}${cmd}${tries}${acts ? `<div class="acts">${acts}</div>` : ''}</li>`;
}
async function renderUse(el) {
  const i = Math.max(0, USE_GUIDES.findIndex((g) => g.id === useTab));
  const g = USE_GUIDES[i];
  const prog = S.apps.find((a) => a.id === g.app);
  const job = S.job?.steps?.find((s) => s.id === `app:${g.app}`);
  if (g.id === 'ollama') ollamaInfo = await api('/api/setup/ollama').catch(() => null);
  if (page() !== 'use' || USE_GUIDES[i].id !== useTab) return; // moved on while it was asked
  const missing = prog && !prog.found && job?.state !== 'done';
  // Being installed (or it didn't work: why, and a link): its row. Missing, and nothing installing it: the button.
  const row = job && job.state !== 'done' ? `<div class="prog">${rowHtml(job, S.job)}</div>` : '';
  const offer = !job || (job.state === 'failed' && S.job?.done);
  const status = missing ? row + (offer ? `<div class="note-box">${esc(t('{0} isn’t on this PC yet.', prog.name))} ${prog.how === 'page'
      ? `<a class="btn small" href="${esc(prog.page)}" target="_blank" rel="noopener">${esc(t('Download It Yourself'))} ${ic('ext')}</a>`
      : `<button class="btn small primary" data-install="${esc(prog.id)}" ${S.job && !S.job.done ? 'disabled' : ''}>${esc(t('Install {0}', prog.name))}</button>`}</div>` : '')
      : g.id === 'ollama' ? `<div class="status ${ollamaInfo?.running ? 'ok' : ''}"><i></i>${esc(ollamaInfo?.running ? t('Ollama is running') : t('Ollama isn’t running yet'))}</div>` : '';
  el.innerHTML = `<div class="guide-head"><h1>${esc(t('{0} in Comedy Harness', g.name))}</h1></div>
    <p class="lead">${esc(g.lead)}</p>${status}
    <ol class="steps">${g.steps.map((st, i) => useStepHtml(st, i + 1)).join('')}</ol>`;
  el.querySelectorAll('[data-copy]').forEach((b) => { b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = t('Copied'); setTimeout(() => { b.textContent = t('Copy'); }, 1500); } catch { /* no clipboard */ } }; });
  el.querySelectorAll('[data-try]').forEach((b) => { b.onclick = () => { toApp({ type: 'ch-setup-try', text: b.dataset.try }); closeInApp(); }; });
  el.querySelectorAll('[data-settings]').forEach((b) => { b.onclick = () => { toApp({ type: 'ch-setup-settings', tab: b.dataset.settings }); closeInApp(); }; });
  el.querySelectorAll('[data-pull]').forEach((b) => { b.onclick = tell(async () => { b.disabled = true; try { await api('/api/setup/ollama/pull', { model: b.dataset.pull }); } catch (e) { b.disabled = false; throw e; } watchPulls(); }); });
  el.querySelectorAll('[data-install]').forEach((b) => { b.onclick = tell(async () => {
    b.disabled = true;
    try { await api('/api/setup/start', { apps: [b.dataset.install], path: false, tools: false }); } catch (e) { b.disabled = false; throw e; }
    S.job = { running: true, done: false, steps: [{ id: `app:${b.dataset.install}`, state: 'running' }] };
    render(); follow();
  }); });
  if (g.id === 'ollama' && ollamaInfo && Object.values(ollamaInfo.pulls || {}).some((p) => p.running)) watchPulls();
  const nxt = USE_GUIDES[i + 1];
  bar([...(i ? [{ id: 'back', label: 'Back', on: () => { useTab = USE_GUIDES[i - 1].id; render(); $('#page').scrollTop = 0; } }] : []),
    nxt ? { id: 'next', label: t('Next: {0}', nxt.name), kind: 'primary', on: () => { useTab = nxt.id; render(); $('#page').scrollTop = 0; } } : { id: 'close', label: 'Close', kind: 'primary', on: closeInApp }]);
  if (S.job && !S.job.done) follow();
}

function renderDone(el) {
  const failed = (S.job?.steps || []).filter((s) => s.state === 'failed');
  const running = S.job && !S.job.done;
  if (!running) asking = null;
  el.innerHTML = `<div class="done-mark">${ic('check')}</div><h1>Comedy Harness is ready</h1>
    ${asking ? `<div class="note-box">Some downloads are still running. Closing the setup now stops them. <button class="btn small" id="keep-waiting">Keep Waiting</button> <button class="btn small" id="close-anyway">Close Anyway</button></div>` : ''}
    <p class="lead">${running && where !== 'app' ? 'A few downloads are still running. Wait for them to finish before you close the setup.' : running ? 'A few downloads are still running. If you open Comedy Harness now, it finishes them by itself.' : where === 'setup' ? 'Open it from the Start menu, the desktop or your apps any time.' : 'You can open these guides again from Settings → General → Setup Guide.'}</p>
    <p class="lead">New to it? The guide shows the basics, with a picture for each. It opens in your browser.</p>
    <p><a class="btn" id="web-guide" target="_blank" rel="noopener" href="${guideUrl(lang())}">Open the Guide</a></p>
    ${failed.length ? `<h2>Didn’t work</h2><div class="prog">${failed.map((s) => rowHtml(s, S.job)).join('')}</div>` : ''}`;
  bar(flow() === 'setup' ? [{ id: 'close', label: 'Close', on: () => finishSetup(false) }, { id: 'open', label: 'Open Comedy Harness', kind: 'primary', on: () => finishSetup(true) }]
    : flow() === 'standalone' ? [{ id: 'close', label: 'Close', kind: 'primary', on: () => finishSetup(false) }]
    : [{ id: 'close', label: 'Close', kind: 'primary', on: closeInApp }]);
  if ($('#keep-waiting')) $('#keep-waiting').onclick = () => { asking = null; render(); };
  if ($('#close-anyway')) $('#close-anyway').onclick = tell(() => { const { launch } = asking; asking = null; return finishSetup(launch, true); });
  if (running) follow(); // the page changes once the downloads are done
}

// ---------------------------------------------------------------- the uninstaller
const GROUP = {
  app: ['Comedy Harness Itself', 'The app’s own folder.'],
  tools: ['The Programs and Lists It Downloaded', 'Node.js, REA, CodeGraph, language servers and the like, in its data folder. They come back by themselves if you install it again.'],
  caches: ['Caches and Logs', 'What the app keeps to start faster, and its logs.'],
  setup: ['The Setup File', 'The file you installed it from.'],
  chats: ['Your Chats', 'Every chat, with its drafts, checkpoints and memory.'],
  settings: ['Your Settings and Keys', 'Your providers’ API keys, models, permissions and everything you set.'],
  files: ['Files the AI Made for You', 'Pictures, documents, projects and the copies of your files from before the AI changed them.'],
  own: ['Your Own Skills, Rules and Add-Ons', 'What you wrote for Comedy Harness in your home folder.'],
  worktrees: ['Unfinished Work in Git Worktree Copies', 'Copies of your projects where a helper worked, with changes that may not be in your project yet.'],
};
const APPGONE = { ollama: ['Ollama and Its Models', 'The models you downloaded are deleted too.'], obsidian: ['Obsidian', 'Your vaults and notes stay.'], git: ['Git', 'Your projects and their history stay.'] };
function groupRow(g, { box = '', checked = false } = {}) {
  const [n, d] = GROUP[g.id] || [g.id, ''];
  return `<label class="item">${box ? `<input type="checkbox" data-${box}="${g.id}" ${checked ? 'checked' : ''}>` : `<span class="mark">${ic('x')}</span>`}
    <span class="what"><b>${esc(n)}</b><p>${esc(d)}</p><div class="paths notranslate">${g.paths.slice(0, 4).map(esc).join('<br>')}${g.paths.length > 4 ? '<br>…' : ''}</div></span><span class="side">${esc(size(g.size))}</span></label>`;
}
function renderWhat(el) {
  if (!plan) { el.innerHTML = '<p class="lead">Looking at what Comedy Harness left on this PC…</p>'; bar([]); return; }
  const losing = plan.keep.filter((g) => !choice.keep.has(g.id));
  el.innerHTML = `<h1>Uninstall Comedy Harness</h1>
    <p class="lead">Everything Comedy Harness put on this PC is removed. What you can’t get back once it is deleted is kept, unless you untick it.</p>
    ${plan.others ? `<div class="note-box">${esc(plan.others === 1 ? t('Comedy Harness is still open (1 window or helper). Close it first, or let the uninstaller do it.') : t('Comedy Harness is still open ({0} windows or helpers). Close it first, or let the uninstaller do it.', plan.others))} <button class="btn small" id="close-others">Close It</button></div>` : ''}
    <h2>Goes</h2><div class="list">${plan.remove.map((g) => groupRow(g)).join('')}
      <div class="item"><span class="mark">${ic('x')}</span><span class="what"><b>Shortcuts, Links and Connections</b><p>Its shortcuts and entry in Installed apps, start at login, comedy:// links, its connections in your IDEs and browsers, and the comedy command.</p></span></div>
      ${plan.source ? '<div class="note-box">This copy runs from a source folder with Git, so that folder stays.</div>' : ''}
      ${plan.sandbox ? `<label class="item"><input type="checkbox" id="sandbox" ${choice.sandbox ? 'checked' : ''}><span class="what"><b>The Windows Sandbox Accounts</b><p>The two Windows users and the firewall rule the Sandbox made. Windows asks for administrator rights.</p></span></label>` : ''}</div>
    ${plan.keep.length ? `<h2>Keep</h2><div class="list">${plan.keep.map((g) => groupRow(g, { box: 'keep', checked: choice.keep.has(g.id) })).join('')}</div>
      <div class="acts"><button class="btn small" id="keep-none">Remove All of It Too</button><button class="btn small" id="keep-all">Keep All of It</button></div>` : ''}
    ${plan.apps.length ? `<h2>Programs the Setup Installed</h2><div class="list">${plan.apps.map((a) => `<label class="item"><input type="checkbox" data-gone="${a.id}" ${choice.remove.has(a.id) ? 'checked' : ''}><span class="what"><b>${esc(APPGONE[a.id]?.[0] || a.id)}</b><p>${esc(APPGONE[a.id]?.[1] || '')}</p></span><span class="side">${esc(size(a.size))}</span></label>`).join('')}</div>` : ''}
    ${choice.confirm && losing.length ? `<div class="note-box" style="border-left-color:var(--bad)">${esc(t('This deletes for good: {0}. Press Uninstall again to go ahead.', losing.map((g) => t(GROUP[g.id]?.[0] || g.id)).join(', ')))}</div>` : ''}`;
  el.querySelectorAll('[data-keep]').forEach((b) => { b.onchange = () => { if (b.checked) choice.keep.add(b.dataset.keep); else choice.keep.delete(b.dataset.keep); choice.confirm = false; render(); }; });
  el.querySelectorAll('[data-gone]').forEach((b) => { b.onchange = () => { if (b.checked) choice.remove.add(b.dataset.gone); else choice.remove.delete(b.dataset.gone); }; });
  if ($('#sandbox')) $('#sandbox').onchange = (e) => { choice.sandbox = e.target.checked; };
  if ($('#keep-none')) $('#keep-none').onclick = () => { choice.keep.clear(); choice.confirm = false; render(); };
  if ($('#keep-all')) $('#keep-all').onclick = () => { for (const g of plan.keep) choice.keep.add(g.id); choice.confirm = false; render(); };
  if ($('#close-others')) $('#close-others').onclick = tell(async () => { await api('/api/setup/close-others', {}).catch(() => {}); plan = await api('/api/setup/uninstall'); render(); });
  bar([{ id: 'cancel', label: 'Cancel', on: () => window.close() }, { id: 'go', label: 'Uninstall', kind: 'danger', on: async () => {
    // Still open: the uninstaller closes it first, as its note says (the button used to stay switched off instead).
    if (plan.others) {
      await api('/api/setup/close-others', {}).catch(() => {});
      plan = await api('/api/setup/uninstall');
      if (plan.others) { render(); return; }
    }
    if (losing.length && !choice.confirm) { choice.confirm = true; render(); return; }
    // Its own job from now on (follow() stops when that one is done), running from the moment the server has the request:
    // the window is held from now, not only once the first answer comes.
    S.job = { kind: 'uninstall', running: true, done: false, steps: [], log: [] };
    try { await api('/api/setup/uninstall', { keep: [...choice.keep], apps: [...choice.remove], sandbox: choice.sandbox }); } catch (e) { S.job = null; throw e; }
    next();
  } }]);
}
function renderRemoving(el) {
  const job = S.job || {};
  if (job.done) holding = false;
  el.innerHTML = `<h1>Removing Comedy Harness</h1><p class="lead">This takes a moment.</p>${holding ? '<div class="note-box">Comedy Harness is still being removed. This window can close once that is done.</div>' : ''}<div class="prog">${(job.steps || []).map((s) => rowHtml(s, job)).join('')}</div>`;
  bar([{ id: 'next', label: 'Next', kind: 'primary', off: !job.done, on: next }]);
  follow();
}
function renderGone(el) {
  const kept = (plan?.keep || []).filter((g) => choice.keep.has(g.id));
  el.innerHTML = `<div class="done-mark">${ic('check')}</div><h1>Comedy Harness is uninstalled</h1>
    <p class="lead">${kept.length ? 'What you kept is still here, ready if you install it again:' : 'Nothing of it is left. Its own folder goes as soon as this window closes.'}</p>
    ${kept.length ? `<div class="list">${kept.map((g) => `<div class="item"><span class="mark">${ic('check')}</span><span class="what"><b>${esc(GROUP[g.id]?.[0] || g.id)}</b><div class="paths notranslate">${g.paths.slice(0, 4).map(esc).join('<br>')}</div></span></div>`).join('')}</div>` : ''}
    ${S.job?.log?.length ? `<details><summary class="help">What Was Done</summary><div class="log notranslate">${S.job.log.map((l) => esc(said(l))).join('\n')}</div></details>` : ''}`;
  bar([{ id: 'close', label: 'Close', kind: 'primary', on: () => window.close() }]);
}

// ---------------------------------------------------------------- start
(async () => {
  try {
    S = await api('/api/setup/state');
    S.kind = where === 'uninstall' ? 'uninstall' : 'setup';
    choice.dir = S.install?.dir || '';
    choice.desktop = S.install?.desktop ?? true;
    choice.path = S.pathOn;
    for (const a of S.apps) if (!a.found && a.how !== 'page') choice.apps.add(a.id);
    await setLanguage(S.language || 'en');
    setTitle();
    if (where === 'app') {
      document.body.classList.add('in-app');
      const head = document.createElement('div'); head.id = 'note-head'; head.innerHTML = `<div class="tabs"></div><button class="close-x" title="Close">${ic('x')}</button>`;
      $('.close-x', head).onclick = closeInApp; $('#main').prepend(head);
    }
    if (S.job && !S.job.done && pages().includes('install')) at = pages().indexOf('install');
    render();
    if (where === 'uninstall') { plan = await api('/api/setup/uninstall'); for (const g of plan.keep) choice.keep.add(g.id); render(); }
  } catch (e) {
    document.documentElement.classList.remove('i18n-wait');
    $('#page').innerHTML = `<h1>The setup couldn’t start</h1><p class="lead notranslate">${esc(e.message)}</p>`;
  }
})();
