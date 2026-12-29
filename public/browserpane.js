// The Browser tab: a small real browser beside the chat. Each chat has its own tabs (a new chat starts with none),
// sign-ins persist, and the AI drives the same tabs with web_interact while the pane shows it: the tab gets a dot, a
// frame goes round the page and a bar says "The AI is using this tab" with a Stop button.
//
// Where the page comes from (scratchpad contract: GET /api/browser/state, POST /api/browser/cmd, GET /api/browser/frame,
// POST /api/browser/input):
//   desktop app   electron/browser.js puts the real page (a WebContentsView) over the pane's surface: the live page
//                 you click, scroll and type in yourself. A tab the AI works in keeps the AI's own page size
//                 (1280 × 820) and is drawn smaller to fit, so the AI sees the same page with the pane open or not.
//   browser app   with an engine on the server, pictures of the page (about one a second, faster while it loads or
//                 the AI drives), and your clicks, wheel and keys are sent to it.
//   neither       app.js keeps the old one-page view (a picture and the page's text).
//
// The desktop page is drawn above the whole window, so whenever a menu, dialog or the pane's resize handle goes over
// it, it is "frozen": a picture of it takes its place until that is gone. Tooltips in the pane's head open upwards.
//
// Under the address bar, a slim strip: this folder's dev server (start, stop, its logs; lib/previewmcp.js) on the left,
// and in the desktop app the page's viewport size (desktop, tablet, mobile) on the right.
//
// ctx: { api, esc, ic, T, toast, popMenu, confirmDialog, openModal, closeModal, chat(), shown(), openPane(), stop(chatId),
//        searchEngine(), setSearchEngine(id) (what words in the address field search with),
//        putInMessage(text), attachText(name, text), attachImage(name, dataUrl), grants(chat), dropGrants(chat, keys) }

import { BROWSER_SEARCH, searchAddress, searchEngine } from './searchengines.js';
import { MAC, mainKey, keyName, keyCaps } from './keys.js';
import { many, tl as Tl } from './i18n.js';
import { saveFile } from './savefile.js';

let C = null;
const desk = () => window.comedyDesktop;
const chats = new Map(); // chat id -> { chatId, active, tabs: TabInfo[] }
const unseen = new Map(); // chat id -> Set of tab ids the AI used that the user hasn't looked at yet
const reading = new Map(); // chat id -> { title, url, text, words } (the page's text, shown over the page)
let engine = null; // true: tabs and a live page; false: no engine (app.js draws the old view); null: not asked yet
let placed = ''; // what the desktop page shows over now ('' = put away)
let frame = { url: '', ready: false, loading: null, tab: '' }; // the picture used while frozen (desktop app)
let dragging = false;
let pollTimer = 0;
let frameTimer = 0;

const $ = (s, r = document) => r.querySelector(s);
const blank = (u) => !u || u === 'about:blank' || /^about:blank[?#]/.test(u);
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const LOCAL = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\]|::1|0\.0\.0\.0)$|\.localhost$/i;

// What the address field means: an address, or words to search for (the rules a browser's address bar uses).
//   "github.com/x" → https://github.com/x   "localhost:5173" or "127.0.0.1:8080/a" → http://…   "3000" → http://localhost:3000
//   "about:blank", "https://…", "file:///…" stay as they are; anything with a space, or no dot, is a search with the
//   engine you use (public/searchengines.js; DuckDuckGo when none was picked).
export function toAddress(text, engine = C?.searchEngine?.()) {
  const s = String(text || '').trim();
  if (!s) return '';
  const search = () => searchAddress(s, engine);
  if (/\s/.test(s)) return search();
  if (/^\d{2,5}$/.test(s)) return `http://localhost:${s}`;
  if (/^(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[[0-9a-f:]+\])(:\d{1,5})?([/?#]|$)/i.test(s)) return `http://${s}`;
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d{1,5})?([/?#]|$)/.test(s)) return `http://${s}`;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^(about|data|view-source):/i.test(s)) return s;
  if (/^[^\s/?#:]+\.[a-z][a-z0-9-]{1,62}(:\d{1,5})?([/?#].*)?$/i.test(s)) return `https://${s}`;
  return search();
}

// How the connection to a page is: shown by the icon at the start of the address field.
export function siteKind(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:') return 'secure';
    if (u.protocol === 'http:') return LOCAL.test(u.hostname) ? 'local' : 'insecure';
    if (u.protocol === 'file:') return 'file';
  } catch { /* not an address */ }
  return 'other';
}

// The site a web_interact call acts on (for "allow on this site", public/approval.js): its tab's page.
export function browserSite(chatId, args = {}) {
  const st = chats.get(chatId);
  const tab = st?.tabs?.find((t) => t.id === (args.tab || st.active));
  return tab && !blank(tab.url) ? hostOf(tab.url) : '';
}
export const browserEngineOn = () => engine === true;
export const browserStateOf = (chatId) => chats.get(chatId) || null;

// ------------------------------------------------------------------ state
export function initBrowserPane(ctx) {
  C = ctx;
  const d = desk();
  d?.onBrowserState?.((st) => applyState(st));
  d?.onBrowserKey?.((k) => { if (k?.chatId && k.chatId !== C.chat()?.id) return; runKey(k?.key); });
  addEventListener('resize', () => syncBrowserView());
  // menus and viewers are added to <body>; dialogs and the side panel change their class
  new MutationObserver(() => syncBrowserView()).observe(document.body, { childList: true });
  for (const el of [$('#modal-backdrop'), $('#side-panel')]) if (el) new MutationObserver(() => syncBrowserView()).observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncBrowserView(); });
  makeResizer();
}

// Asks the server for a chat's tabs; also tells whether there is an engine at all.
let noEngineAt = 0;
export async function loadBrowserState(chatId) {
  if (!chatId) return null;
  if (engine === false && Date.now() - noEngineAt < 30000) return null; // (asked a moment ago: there is none)
  try {
    const st = await C.api(`/api/browser/state?chat=${encodeURIComponent(chatId)}`);
    if (!st || st.available === false || !Array.isArray(st.tabs)) { engine = false; noEngineAt = Date.now(); return null; }
    engine = true;
    applyState({ ...st, chatId: st.chatId || chatId });
    return st;
  } catch { if (engine !== true) { engine = false; noEngineAt = Date.now(); } return null; }
}

function applyState(st) {
  if (!st?.chatId || !Array.isArray(st.tabs)) return;
  engine = true;
  const prev = chats.get(st.chatId);
  noteClosed(prev, st);
  chats.set(st.chatId, st);
  // The AI started using a tab: it gets a dot until the user looks at it, and the pane opens by itself (like
  // Artifacts do) when that chat is the one on screen.
  const was = new Set((prev?.tabs || []).filter((t) => t.driving).map((t) => t.id));
  const started = st.tabs.filter((t) => t.driving && !was.has(t.id));
  if (started.length) {
    const set = unseen.get(st.chatId) || new Set();
    for (const t of started) set.add(t.id);
    unseen.set(st.chatId, set);
    if (C.chat()?.id === st.chatId && !C.shown()) C.openPane();
  }
  const set = unseen.get(st.chatId);
  if (set) for (const id of set) if (!st.tabs.some((t) => t.id === id)) set.delete(id);
  if (frame.tab && !st.tabs.some((t) => t.id === frame.tab)) dropFrame();
  if (C.chat()?.id === st.chatId) paint();
}

async function cmd(op, args = {}, quiet = false) {
  const chatId = C.chat()?.id; if (!chatId) return null;
  try {
    const r = await C.api('/api/browser/cmd', { method: 'POST', body: JSON.stringify({ chat: chatId, op, args }) });
    if (!desk()?.onBrowserState || ['open', 'close', 'focus', 'navigate', 'back', 'forward', 'reload', 'stop', 'clearData'].includes(op)) loadBrowserState(chatId);
    if (r && r.ok === false && !quiet) C.toast(C.T('Browser: {0}', firstLine(r.text || r.error || C.T('it didn’t work'))), true);
    return r;
  } catch (e) { if (!quiet) C.toast(C.T('Browser: {0}', e.message), true); return null; }
}
const firstLine = (s) => String(s || '').split('\n').find((l) => l.trim() && !/^Tab t\d+ · /.test(l)) || String(s || '');
const activeTab = (st) => st?.tabs?.find((t) => t.id === st.active) || null;
const showsPage = (t) => !!t && !blank(t.url) && !t.crashed && !t.failed;
// Why a page did not open (electron/browser.js and lib/cdpbrowser.js set tab.failed from the browser's error), in
// plain words: a provider's DNS answering with a block page shows as a certificate that does not match.
const FAILED_TEXT = {
  cert: 'The site’s security certificate didn’t match. Your network may be blocking this site.',
  notfound: 'The address couldn’t be found. Check the spelling.',
  offline: 'This PC is offline.',
  refused: 'Nothing answered at this address. If it’s on this PC, start its server first.',
  timeout: 'The site took too long to answer.',
  other: 'Something went wrong while loading it.',
};
const tabTitle = (t) => (t.title && t.title !== t.url ? t.title : blank(t.url) ? C.T('New Tab') : hostOf(t.url) || t.url || C.T('New Tab'));
const favicon = (t) => (/^data:image\//.test(t.favicon || '') ? t.favicon : ''); // the page may only show data: pictures

// ------------------------------------------------------------------ drawing
// The pane's frame is drawn once per chat; paint() updates it as the tabs change (so typing in the address field,
// or a menu, isn't disturbed by a title or a loading bar changing).
export async function renderBrowser(body) {
  const chat = C.chat(); if (!chat) return;
  if (!chats.has(chat.id)) await loadBrowserState(chat.id);
  if (C.chat()?.id !== chat.id) return;
  const { esc, ic } = C;
  if (body.querySelector('.br')?.dataset.chat !== chat.id) {
    body.innerHTML = `<div class="br" data-chat="${esc(chat.id)}">
      <div class="br-head" data-tip-up>
        <div class="br-tabs" role="tablist"></div>
        <div class="br-bar">
          <button class="br-ib" data-op="back" title="Back">${ic('arrow-left')}</button>
          <button class="br-ib" data-op="forward" title="Forward">${ic('arrow-right')}</button>
          <button class="br-ib" data-op="reload" title="Reload (Ctrl+R)">${ic('refresh')}</button>
          <div class="br-addr">
            <button class="br-site" id="br-site" type="button" data-pop title="About This Site">${ic('globe')}</button>
            <div class="br-url-wrap">
              <input class="br-url notranslate" type="text" spellcheck="false" autocomplete="off" placeholder="Search or type a web address" aria-label="Address">
              <div class="br-url-view notranslate" aria-hidden="true"></div>
            </div>
          </div>
          ${desk()?.pickElement ? `<button class="br-ib" data-act="pick" title="Pick an element on the page to put it in your message">${ic('crosshair')}</button>` : ''}
          <button class="br-zoom hidden" data-act="zoom-reset" title="Reset Zoom"></button>
          <button class="br-ib" id="br-more" data-pop title="More">${ic('more')}</button>
          <div class="br-load"></div>
        </div>
        <div class="br-find hidden" role="search">${ic('search')}<input class="br-find-q notranslate" type="text" spellcheck="false" autocomplete="off" placeholder="Find on This Page" aria-label="Find on This Page"><span class="br-find-n" aria-live="polite"></span>
          <button class="br-ib" data-act="find-prev" title="Previous (Shift+Enter)">${ic('chev', 'up')}</button><button class="br-ib" data-act="find-next" title="Next (Enter)">${ic('chev')}</button><button class="br-ib" data-act="find-close" title="Close (Esc)">${ic('x')}</button></div>
        <div class="br-dev hidden"></div>
        <div class="br-drive hidden"><span class="br-drive-dot"></span><span class="br-drive-t">The AI is using this tab</span><button class="aux-mini" data-act="stop-ai" title="Stop the AI’s Reply">Stop</button></div>
      </div>
      <div class="br-surface" id="br-surface" tabindex="-1">
        <img class="br-frame" alt="">
        <div class="br-start"></div>
        <div class="br-read hidden"></div>
      </div>
    </div>`;
    wire(body.querySelector('.br'));
    loadDev(true); // the tab just opened: the dev servers as they are now
  } else loadDev();
  body.classList.add('br-mode');
  $('#side-panel')?.classList.add('br-wide');
  applyWidth();
  paint();
}

function paint() {
  const root = $('#aux-body .br'); const chat = C.chat();
  if (!root || !chat || root.dataset.chat !== chat.id) { syncBrowserView(); return; }
  const { esc, ic } = C;
  const st = chats.get(chat.id) || { tabs: [], active: '' };
  const tab = activeTab(st);
  const seen = unseen.get(chat.id);
  if (tab && C.shown()) seen?.delete(tab.id); // the user is looking at it now
  // tabs
  root.querySelector('.br-tabs').innerHTML = `${st.tabs.map((t) => {
    const fav = favicon(t);
    const dot = t.driving ? '<span class="br-dot drive" title="The AI is using this tab"></span>' : seen?.has(t.id) ? '<span class="br-dot" title="The AI used this tab"></span>' : '';
    return `<div class="br-tab${t.id === st.active ? ' on' : ''}" data-tab="${esc(t.id)}" role="tab" aria-selected="${t.id === st.active}" data-tip="${esc(tabTitle(t))}${blank(t.url) ? '' : `\n${esc(t.url)}`}" data-keep="title data-tip">
      ${t.loading ? '<span class="br-spin"></span>' : fav ? `<img class="br-fav" src="${esc(fav)}" alt="">` : ic('globe', 'br-fav')}
      <span class="br-tab-t notranslate">${esc(tabTitle(t))}</span>${dot}
      <button class="br-tab-x" data-close="${esc(t.id)}" title="Close Tab (Ctrl+W)">${ic('x')}</button></div>`;
  }).join('')}<button class="br-ib br-new" data-act="new" title="New Tab (Ctrl+T)">${ic('plus')}</button>`;
  // toolbar
  const has = !!tab;
  root.querySelector('[data-op="back"]').disabled = !tab?.canGoBack;
  root.querySelector('[data-op="forward"]').disabled = !tab?.canGoForward;
  const rl = root.querySelector('[data-op="reload"], [data-op="stop"]');
  rl.dataset.op = tab?.loading ? 'stop' : 'reload';
  rl.disabled = !showsPage(tab) && !tab?.crashed && !tab?.failed;
  rl.innerHTML = ic(tab?.loading ? 'x' : 'refresh');
  rl.title = tab?.loading ? 'Stop Loading' : 'Reload (Ctrl+R)';
  delete rl.dataset.tip;
  const pick = root.querySelector('[data-act="pick"]'); if (pick) pick.disabled = !showsPage(tab) || !desk();
  const zm = root.querySelector('.br-zoom'); const z = Math.round((tab?.zoom || 1) * 100);
  zm.classList.toggle('hidden', z === 100 || !showsPage(tab)); zm.textContent = `${z}%`;
  // (what was searched for belongs to one tab's page)
  if (finding.on && (finding.tab !== tab?.id || !showsPage(tab))) closeFind(false);
  root.querySelector('.br-find').classList.toggle('hidden', !finding.on);
  root.querySelector('.br-load').classList.toggle('on', !!tab?.loading);
  const input = root.querySelector('.br-url');
  const url = tab && !blank(tab.url) ? tab.url : '';
  if (document.activeElement !== input) input.value = url;
  root.querySelector('.br-url-view').innerHTML = url ? `<span class="br-u">${urlHtml(url)}</span>` : '';
  const kind = url ? siteKind(url) : '';
  const site = root.querySelector('.br-site');
  site.innerHTML = ic(kind === 'secure' ? 'lock' : kind === 'insecure' ? 'alert' : kind === 'local' ? 'laptop' : 'globe');
  site.classList.toggle('bad', kind === 'insecure');
  site.disabled = !url;
  // the AI at work
  const driving = !!tab?.driving;
  root.classList.toggle('driving', driving);
  root.querySelector('.br-drive').classList.toggle('hidden', !driving);
  // what the surface shows when it isn't the page
  const read = reading.get(chat.id);
  const start = root.querySelector('.br-start');
  start.classList.toggle('hidden', showsPage(tab) || !!read);
  start.innerHTML = tab?.crashed
    ? `${ic('alert', 'big')}<b>This tab stopped working</b><span>The page closed unexpectedly.</span><button class="btn small" data-op="reload">Reload</button>`
    : tab?.failed
    ? `${ic('alert', 'big')}<b>This page didn’t open</b><span>${C.esc(FAILED_TEXT[tab.failed.kind] || FAILED_TEXT.other)}</span><code class="br-err notranslate">${C.esc(tab.failed.error || '')}</code><button class="btn small" data-op="reload">Reload</button>`
    : `${ic('globe', 'big')}<b>${has ? 'New Tab' : 'No page open'}</b><span>Type an address or a search above, or ask the AI to open a page.</span>`;
  const rd = root.querySelector('.br-read');
  rd.classList.toggle('hidden', !read);
  if (read && rd.dataset.url !== read.url + read.words) {
    rd.dataset.url = read.url + read.words;
    rd.innerHTML = `<div class="br-read-head"><b>Main Text</b><span class="muted">${esc(many(read.words, '1 word', '{0} words'))}</span><span class="br-grow"></span>
      <button class="aux-mini" data-act="read-copy">Copy</button><button class="aux-mini" data-act="read-add" title="Attach it to your message, so you can ask about it">Add to Chat</button><button class="aux-mini" data-act="read-close" title="Back to the Page View">Close</button></div>
      <div class="br-read-text notranslate">${esc(read.text)}</div>`;
  }
  paintDev();
  if (!desk()?.browserView) paintFrame(tab);
  syncBrowserView();
}

// The address at rest: the site stands out, the rest is quieter (https:// and www. are left out, as browsers do).
function urlHtml(url) {
  const { esc } = C;
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return `<span class="br-u-host">${esc(url)}</span>`;
    const scheme = u.protocol === 'http:' ? 'http://' : '';
    const host = u.host.replace(/^www\./, '');
    const rest = `${u.pathname}${u.search}${u.hash}`;
    return `${scheme ? `<span class="br-u-dim">${scheme}</span>` : ''}<span class="br-u-host">${esc(host)}</span><span class="br-u-dim">${esc(rest === '/' ? '' : rest)}</span>`;
  } catch { return esc(url); }
}

// ------------------------------------------------------------------ controls
function wire(root) {
  const input = root.querySelector('.br-url');
  input.addEventListener('focus', () => { input.select(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const url = toAddress(input.value);
      if (!url) return;
      input.blur();
      go(url);
    } else if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      const tab = activeTab(chats.get(C.chat()?.id));
      input.value = tab && !blank(tab.url) ? tab.url : '';
      input.blur();
    }
  });
  input.addEventListener('blur', () => paint());
  root.addEventListener('click', async (e) => {
    const x = e.target.closest('[data-close]');
    if (x) { e.stopPropagation(); closeTab(x.dataset.close); return; }
    const t = e.target.closest('[data-tab]');
    if (t) { const st = chats.get(C.chat()?.id); if (st?.active !== t.dataset.tab) await cmd('focus', { tab: t.dataset.tab }); return; }
    const op = e.target.closest('[data-op]');
    if (op && !op.disabled) { await cmd(op.dataset.op, { tab: chats.get(C.chat()?.id)?.active }); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'new') newTab();
    else if (act === 'pick') pick();
    else if (act === 'zoom-reset') runKey('zoom-reset');
    else if (act === 'find-prev') findNext(true);
    else if (act === 'find-next') findNext(false);
    else if (act === 'find-close') closeFind();
    else if (act === 'stop-ai') C.stop(C.chat()?.id);
    else if (act === 'read-copy') { const r = reading.get(C.chat()?.id); try { await navigator.clipboard.writeText(r.text); C.toast(many(r.words, 'Copied 1 word', 'Copied {0} words')); } catch { C.toast(C.T('Couldn’t copy here'), true); } }
    else if (act === 'read-add') { const r = reading.get(C.chat()?.id); if (r) C.attachText(`${String(r.title || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'page'}.txt`, `${r.url}\n\n${r.text}`); }
    else if (act === 'read-close') { reading.delete(C.chat()?.id); paint(); }
    if (act) return;
    // the dev server and viewport strip
    const pk = e.target.closest('#br-dev-pick');
    if (pk) { devMenu(pk); return; }
    const dv = e.target.closest('[data-dev]');
    if (dv && !dv.disabled) {
      const k = dv.dataset.dev;
      if (k === 'start') devStart(dev.pick.get(normP(dev.ws)) || devConfigs()[0]?.name || '');
      else if (k === 'stop') { const cur = devCurrent(); if (cur) devStop(cur); }
      else if (k === 'logs') { const last = devLast(); if (last) openLogs(last); }
      return;
    }
    const vp = e.target.closest('[data-vp]');
    if (vp && !vp.disabled) resizeViewport(vp.dataset.vp);
  });
  // middle click closes a tab; the wheel scrolls the tab strip sideways
  root.querySelector('.br-tabs').addEventListener('auxclick', (e) => { const t = e.target.closest('[data-tab]'); if (t && e.button === 1) { e.preventDefault(); closeTab(t.dataset.tab); } });
  root.querySelector('.br-tabs').addEventListener('wheel', (e) => { const s = e.currentTarget; if (s.scrollWidth > s.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { s.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  root.querySelector('#br-more').addEventListener('click', (e) => moreMenu(e.currentTarget));
  root.querySelector('#br-site').addEventListener('click', (e) => siteMenu(e.currentTarget));
  // keys while the pane has the focus (inside the page itself, electron/browser.js sends them: runKey)
  root.addEventListener('keydown', (e) => {
    const k = keyName(e);
    const map = { 'ctrl+l': 'focus-address', 'ctrl+t': 'new-tab', 'ctrl+w': 'close-tab', 'ctrl+r': 'reload', f5: 'reload' };
    const typing = e.target.closest('input, textarea');
    const more = paneKey(e);
    if (more) { e.preventDefault(); e.stopPropagation(); runKey(more); return; }
    if (!typing) Object.assign(map, { 'alt+arrowleft': 'back', 'alt+arrowright': 'forward' }, MAC ? { 'ctrl+[': 'back', 'ctrl+]': 'forward' } : {});
    if (map[k]) { e.preventDefault(); e.stopPropagation(); runKey(map[k]); }
  });
  const q = root.querySelector('.br-find-q');
  let wait = 0;
  q.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => findNext(false, true), 150); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); clearTimeout(wait); findNext(e.shiftKey, finding.text !== q.value); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); }
  });
  const surf = root.querySelector('#br-surface');
  new ResizeObserver(() => syncBrowserView()).observe(surf);
  if (!desk()?.browserView) wireFrameInput(surf);
}

// The pane's keys with more than a letter, as in other browsers. (Ctrl + = is Ctrl + + without Shift.)
function paneKey(e) {
  const k = keyName(e);
  // (Ctrl+Tab is Ctrl on a Mac too, where ⌘Tab switches apps: keys.js calls that key "meta" there)
  if (['ctrl+tab', 'meta+tab'].includes(k)) return 'next-tab';
  if (['ctrl+shift+tab', 'shift+meta+tab'].includes(k)) return 'prev-tab';
  if (!mainKey(e) || e.altKey) return '';
  if (['+', '='].includes(e.key)) return 'zoom-in';
  if (['-', '_'].includes(e.key)) return 'zoom-out';
  if (e.key === '0') return 'zoom-reset';
  return k === 'ctrl+f' ? 'find' : k === 'ctrl+shift+t' ? 'reopen-tab' : '';
}
const ZOOM_STEP = { 'zoom-in': 1, 'zoom-out': -1, 'zoom-reset': 0 };
function runKey(key) {
  const st = chats.get(C.chat()?.id);
  if (key in ZOOM_STEP) { if (showsPage(activeTab(st))) zoomTo({ step: ZOOM_STEP[key] }); return; }
  if (key === 'find') { openFind(); return; }
  if (key === 'reopen-tab') { reopenTab(); return; }
  if (key === 'next-tab' || key === 'prev-tab') {
    const at = st?.tabs.findIndex((t) => t.id === st.active) ?? -1; const n = st?.tabs.length || 0;
    if (n > 1) cmd('focus', { tab: st.tabs[(at + (key === 'next-tab' ? 1 : n - 1)) % n].id });
    return;
  }
  if (key === 'focus-address') { const i = $('#aux-body .br .br-url'); i?.focus(); i?.select(); }
  else if (key === 'new-tab') newTab();
  else if (key === 'close-tab') { if (st?.active) closeTab(st.active); }
  else if (['reload', 'back', 'forward'].includes(key) && st?.active) cmd(key, { tab: st.active }, true);
}

// ------------------------------------------------------------------ zoom, find, PDF, closed tabs
async function zoomTo(args) {
  const st = chats.get(C.chat()?.id); if (!st?.active) return;
  const r = await cmd('pagezoom', { tab: st.active, ...args });
  const t = activeTab(st); if (r?.zoom && t) { t.zoom = r.zoom; paint(); }
  nudgeFrame();
}
const finding = { on: false, tab: '', text: '', seq: 0, job: Promise.resolve() };
function openFind() {
  const tab = activeTab(chats.get(C.chat()?.id)); const q = $('#aux-body .br .br-find-q');
  if (!q || !showsPage(tab) || reading.get(C.chat()?.id)) return;
  Object.assign(finding, { on: true, tab: tab.id, text: '' });
  paint(); q.focus(); q.select();
  if (q.value.trim()) findNext(false, true);
}
// back: to the one before. fresh: other words (counted again, from the top).
async function findNext(back, fresh = !finding.text) {
  const q = $('#aux-body .br .br-find-q'); const n = $('#aux-body .br .br-find-n'); if (!q || !finding.on) return;
  const text = q.value; const seq = ++finding.seq; finding.text = text;
  if (!text.trim()) { n.textContent = ''; n.classList.remove('bad'); cmd('findstop', { tab: finding.tab }, true); return; }
  // (one after the other: two quick presses of Enter are two steps, and words typed over are not looked for any more)
  finding.job = finding.job.then(async () => {
    if (!finding.on || (fresh && seq !== finding.seq)) return;
    const r = await cmd('findtext', { tab: finding.tab, text, back, fresh }, true);
    if (seq !== finding.seq || !finding.on) return;
    const f = r?.found || { count: 0, at: 0 };
    n.textContent = f.count ? C.T('{0} of {1}', f.at, f.count) : C.T('Not Found'); n.classList.toggle('bad', !f.count);
    nudgeFrame();
  }).catch(() => {});
}
function closeFind(back = true) {
  if (!finding.on) return;
  const tab = finding.tab;
  Object.assign(finding, { on: false, tab: '', text: '' }); finding.seq++;
  const n = $('#aux-body .br .br-find-n'); if (n) { n.textContent = ''; n.classList.remove('bad'); }
  $('#aux-body .br .br-find')?.classList.add('hidden');
  cmd('findstop', { tab, focus: back && !!desk()?.browserView }, true); // the keyboard goes back to the page
  if (back) $('#aux-body .br .br-frame')?.focus({ preventScroll: true });
  nudgeFrame();
}
async function savePdf(tab) {
  C.toast(C.T('Making the PDF…'));
  const r = await cmd('pdf', { tab: tab.id });
  if (!r?.pdf) return;
  const blob = new Blob([Uint8Array.from(atob(r.pdf), (c) => c.charCodeAt(0))], { type: 'application/pdf' });
  const name = `${String(tab.title || hostOf(tab.url) || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'page'}.pdf`;
  const res = await saveFile(blob, name);
  if (res.failed) C.toast(C.T('It couldn’t be saved'), true);
}
// The tabs closed in each chat since the app opened, the last one first to come back (Ctrl+Shift+T), whoever closed them.
const closed = new Map(); // chat id -> [{ url, title }]
function noteClosed(prev, st) {
  const gone = (prev?.tabs || []).filter((t) => !blank(t.url) && !st.tabs.some((x) => x.id === t.id));
  if (gone.length) closed.set(st.chatId, [...(closed.get(st.chatId) || []), ...gone.map((t) => ({ url: t.url, title: tabTitle(t) }))].slice(-20));
}
async function reopenTab() {
  const last = closed.get(C.chat()?.id)?.pop();
  if (last) await cmd('open', { url: last.url, focus: true });
}

async function go(url) {
  const st = chats.get(C.chat()?.id);
  const tab = activeTab(st);
  reading.delete(C.chat()?.id);
  if (tab) await cmd('navigate', { url, tab: tab.id });
  else await cmd('open', { url, focus: true });
}
async function newTab() {
  await cmd('open', { focus: true });
  setTimeout(() => runKey('focus-address'), 60);
}
async function closeTab(id) {
  frame.tab === id && dropFrame();
  await cmd('close', { tab: id });
}

async function pick() {
  const chatId = C.chat()?.id;
  C.toast(C.T('Click an element on the page (Esc cancels).'));
  const r = await Promise.resolve(desk()?.pickElement?.(chatId)).catch(() => null);
  if (!r) return;
  C.putInMessage(`[Element on ${r.url}: <${r.tag}> ${r.selector}${r.text ? ` "${r.text}"` : ''}]\n`);
}

function moreMenu(anchor) {
  const { ic } = C;
  const st = chats.get(C.chat()?.id); const tab = activeTab(st);
  const page = showsPage(tab);
  const last = closed.get(C.chat()?.id)?.at(-1);
  const items = [
    page && { key: 'find', label: 'Find on This Page', desc: keyCaps('ctrl+f').join(MAC ? '' : '+'), icon: ic('search') },
    page && { key: 'zoom', label: 'Zoom…', desc: `${Math.round((tab.zoom || 1) * 100)}%`, icon: ic('maximize') },
    page && { key: 'pdf', label: 'Save as PDF', icon: ic('file') },
    page && { sep: true },
    page && { key: 'external', label: 'Open in Your Browser', icon: ic('external') },
    page && { key: 'copy', label: 'Copy Address', icon: ic('copy') },
    page && { key: 'read', label: 'Read the Page’s Text', desc: 'Its main text, without menus, header and footer', icon: ic('text') },
    page && { key: 'shot', label: 'Add a Screenshot to Your Message', icon: ic('camera') },
    page && desk() && { key: 'devtools', label: 'Developer Tools', icon: ic('code') },
    page && { sep: true },
    { key: 'engine', label: 'Search Engine…', desc: searchEngine(C.searchEngine?.()).name, icon: ic('search') },
    { key: 'clear', label: 'Clear Sign-Ins and Site Data…', icon: ic('trash') },
    last && { key: 'reopen', label: C.T('Reopen Closed Tab'), desc: last.title, nt: true, icon: ic('undo') },
    st?.tabs?.length && { key: 'closeAll', label: 'Close All Tabs', icon: ic('x') },
  ].filter(Boolean);
  C.popMenu(anchor, items, async (it) => {
    if (it.key === 'external') { if (/^https?:\/\//i.test(tab.url || '')) window.open(tab.url, '_blank', 'noopener'); }
    else if (it.key === 'copy') { try { await navigator.clipboard.writeText(tab.url); C.toast(C.T('Address copied')); } catch { C.toast(C.T('Couldn’t copy here'), true); } }
    else if (it.key === 'read') readPage(tab);
    else if (it.key === 'engine') setTimeout(() => engineMenu(anchor), 0); // (once this menu is gone)
    else if (it.key === 'zoom') setTimeout(() => zoomMenu(anchor), 0);
    else if (it.key === 'find') openFind();
    else if (it.key === 'pdf') savePdf(tab);
    else if (it.key === 'reopen') reopenTab();
    else if (it.key === 'shot') {
      const r = await cmd('screenshot', { tab: tab.id });
      if (r?.screenshot) { C.attachImage(`${String(tab.title || hostOf(tab.url) || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'page'}.jpg`, r.screenshot); C.toast(C.T('Screenshot added to your message')); }
    } else if (it.key === 'devtools') cmd('devtools', { tab: tab.id });
    else if (it.key === 'clear') {
      if (await C.confirmDialog(C.T('Clear sign-ins and site data?'), C.T('You are signed out of every site in the Browser tab, and its saved data and cache are removed. Open tabs stay open.'), C.T('Clear'))) {
        const r = await cmd('clearData'); if (r?.ok !== false) C.toast(C.T('Sign-ins and site data cleared'));
      }
    } else if (it.key === 'closeAll') { for (const t of [...(st?.tabs || [])]) await cmd('close', { tab: t.id }, true); }
  });
}

// Ctrl + and Ctrl − go through these one by one (lib/browserops.js ZOOMS).
function zoomMenu(anchor) {
  const now = Math.round((activeTab(chats.get(C.chat()?.id))?.zoom || 1) * 100);
  C.popMenu(anchor, [50, 75, 90, 100, 110, 125, 150, 200, 300].map((z) => ({ key: z, label: `${z}%`, nt: true, icon: C.ic('maximize'), sel: z === now })), (it) => zoomTo({ level: it.key / 100 }));
}

// What words typed in the address field search with.
function engineMenu(anchor) {
  const now = searchEngine(C.searchEngine?.()).id;
  C.popMenu(anchor, BROWSER_SEARCH.map((e) => ({ key: e.id, label: e.name, nt: true, desc: e.id === 'duckduckgo' ? C.T('Without AI answers above the results') : '', icon: C.ic('search'), sel: e.id === now })), (it) => {
    C.setSearchEngine(it.key); C.toast(C.T('The Browser tab searches with {0} now', searchEngine(it.key).name));
  });
}

// The icon at the start of the address field: how the page is reached, and what the AI may do on it in this chat.
function siteMenu(anchor) {
  const { ic } = C;
  const chat = C.chat();
  const tab = activeTab(chats.get(chat?.id)); if (!tab || blank(tab.url)) return;
  const host = hostOf(tab.url); const kind = siteKind(tab.url);
  const keys = [`web_interact@${host}`, `web_interact:js@${host}`];
  const allowed = (C.grants(chat) || []).some((g) => keys.includes(g));
  const conn = {
    secure: { label: 'Connection is secure', desc: 'What you send to this site is encrypted on the way.', icon: ic('lock') },
    local: { label: 'A page on this PC', desc: 'Served by a program on this PC.', icon: ic('laptop') },
    insecure: { label: 'Not secure', desc: 'Don’t type passwords or card numbers here: they can be read on the way.', icon: ic('alert') },
  }[kind] || { label: 'Page', desc: tab.url, icon: ic('globe') };
  const items = [
    { ...conn, key: 'info' },
    { sep: true },
    LOCAL.test(host) ? { key: 'info', label: 'The AI can use this page freely', desc: 'Pages on this PC never ask (except with Ask Every Time).', icon: ic('shield') }
      : allowed ? { key: 'info', label: 'The AI may click and type here', desc: C.T('Allowed on {0} in this chat', host), icon: ic('shield') }
        : { key: 'info', label: 'The AI asks before clicking or typing here', desc: 'Reading the page never asks.', icon: ic('shield') },
    allowed && { key: 'revoke', label: 'Ask Again', desc: 'Take back “Allow on this site” for this chat', icon: ic('undo') },
  ].filter(Boolean);
  C.popMenu(anchor, items, (it) => { if (it.key === 'revoke') { C.dropGrants(chat, keys); C.toast(C.T('The AI asks again on {0}.', host)); } });
}

async function readPage(tab) {
  const chatId = C.chat()?.id;
  const r = await cmd('extract', { tab: tab.id });
  if (!r || r.ok === false) return;
  const text = String(r.extracted?.text ?? r.text ?? '')
    .split('\n').filter((l, i) => !(i < 3 && (/^Tab t\d+ · /.test(l) || /^\(page content: /.test(l)))).join('\n').trim();
  reading.set(chatId, { title: r.title || tab.title, url: r.url || tab.url, text, words: r.extracted?.words ?? (text.match(/\S+/g) || []).length });
  paint();
}

// ------------------------------------------------------------------ dev server and viewport (the strip under the bar)
// GET /api/preview-servers?workspace= lists the folder's launch configurations (.comedy/launch.json, or detected from
// package.json) and every managed server; the strip follows the one for this folder. Read again when the tab opens
// or the folder changes, otherwise at most every 15 s.
const dev = { ws: '', at: 0, data: null, loading: null, busy: '', pick: new Map(), vp: new Map() };
const normP = (p) => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const remoteWs = (ws) => /^[a-z][a-z0-9+.-]*:\/\//i.test(ws); // ssh://, wsl:// (the dev server runs on this PC only)
const devWs = () => { const ch = C.chat(); return ch?.noFolder ? '' : ch?.workspace || ''; };
const devConfigs = () => [...(dev.data?.configurations || []), ...(dev.data?.detected || [])];
const devServers = () => (dev.data?.servers || []).filter((x) => normP(x.workspace) === normP(dev.ws));
function devCurrent() {
  const list = devServers(); const id = C.chat()?.id;
  return list.find((x) => x.status === 'running' && x.chatId === id) || list.find((x) => x.status === 'running')
    || list.find((x) => x.status === 'starting') || null;
}
// The server whose logs the Logs button opens: the one running, or the last one that ran (to see why it stopped).
const devLast = () => devCurrent() || devServers().slice().sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))[0] || null;
function loadDev(force = false) {
  const ws = devWs();
  if (!ws || remoteWs(ws)) { dev.ws = ws; dev.data = null; paintDev(); return Promise.resolve(); }
  if (!force && dev.ws === ws && dev.data && Date.now() - dev.at < 15000) { paintDev(); return Promise.resolve(); }
  if (dev.loading && dev.ws === ws) return dev.loading;
  if (dev.ws !== ws) dev.data = null;
  dev.ws = ws;
  dev.loading = C.api(`/api/preview-servers?workspace=${encodeURIComponent(ws)}`)
    .then((r) => { if (dev.ws === ws) dev.data = r || {}; })
    .catch(() => { if (dev.ws === ws) dev.data = { servers: [], configurations: [], detected: [] }; })
    .finally(() => { if (dev.ws === ws) dev.at = Date.now(); dev.loading = null; paintDev(); });
  return dev.loading;
}
const VIEWPORTS = [['desktop', 'monitor', 'Desktop (1280×800)'], ['tablet', 'tablet', 'Tablet (768×1024)'], ['mobile', 'phone', 'Mobile (375×812)'], ['reset', 'undo', 'Reset Viewport']];
function paintDev() {
  const box = $('#aux-body .br .br-dev'); if (!box) return;
  const { esc, ic } = C;
  const ws = devWs();
  const local = !!ws && !remoteWs(ws);
  const vpOk = !!desk()?.browserView && engine === true;
  if (!local && !vpOk) { box.classList.add('hidden'); box.innerHTML = ''; box.dataset.html = ''; return; }
  box.classList.remove('hidden');
  let left = '';
  if (local) {
    const cur = devCurrent(); const cfgs = devConfigs(); const last = devLast();
    const running = cur?.status === 'running';
    const starting = dev.busy === 'start' || cur?.status === 'starting';
    const pickName = dev.pick.get(normP(ws)) || cfgs[0]?.name || '';
    const name = running ? `${cur.name}${cur.port ? `:${cur.port}` : ''}` : pickName;
    left = `<button class="br-dev-btn br-dev-pick${running ? ' on' : ''}" id="br-dev-pick" type="button" data-pop title="Dev Servers for This Folder">${running ? '<span class="br-dev-dot"></span>' : ic('server')}${name ? `<span class="br-dev-name notranslate">${esc(name)}</span>` : '<span class="br-dev-name">Dev Server</span>'}${ic('chev', 'sm')}</button>`
      + (running ? `<button class="br-ib" type="button" data-dev="stop" title="Stop the Dev Server">${ic('square')}</button>`
        : `<button class="br-ib" type="button" data-dev="start" title="${cfgs.length ? 'Start the Dev Server' : 'No dev server found in this folder'}"${!cfgs.length || starting ? ' disabled' : ''}>${starting ? '<span class="br-spin"></span>' : ic('play')}</button>`)
      + (last ? `<button class="br-dev-btn" type="button" data-dev="logs" title="Dev Server Logs">${ic('note')}<span>Logs</span>${last.errorCount ? `<span class="br-dev-err notranslate">${esc(last.errorCount)}</span>` : ''}</button>` : '');
  }
  const vp = dev.vp.get(C.chat()?.id) || '';
  const right = vpOk ? `<div class="br-vp" role="group" aria-label="Viewport">${VIEWPORTS.map(([k, icon, title]) => `<button class="br-ib${vp === k ? ' on' : ''}" type="button" data-vp="${k}" title="${title}"${k === 'reset' && !vp ? ' disabled' : ''}>${ic(icon)}</button>`).join('')}</div>` : '';
  const html = `<div class="br-dev-srv">${left}</div><span class="br-grow"></span>${right}`;
  if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
}
async function devMenu(anchor) {
  const { ic } = C;
  if (!dev.data) await loadDev();
  const cfgs = devConfigs(); const live = devServers().filter((x) => x.status === 'running' || x.status === 'starting');
  const pickName = dev.pick.get(normP(dev.ws)) || cfgs[0]?.name || '';
  const cmdOf = (c) => [c.runtimeExecutable, ...(Array.isArray(c.runtimeArgs) ? c.runtimeArgs : [])].filter(Boolean).join(' ');
  const items = [
    ...live.map((x) => ({ key: 'open', server: x, nt: true, label: `${x.name}${x.port ? `:${x.port}` : ''}`, desc: x.url || '', icon: ic('globe'), sel: true })),
    live.length && { key: 'stop', label: 'Stop the Dev Server', icon: ic('square') },
    live.length && cfgs.length && { sep: true },
    ...cfgs.filter((c) => !live.some((x) => x.name === c.name)).map((c) => ({ key: 'start', name: c.name, nt: true, label: c.name, desc: `${cmdOf(c)}${c.port ? ` · :${c.port}` : ''}`, icon: ic('play'), sel: !live.length && c.name === pickName })),
    !cfgs.length && !live.length && { key: 'none', label: 'No dev server found', desc: 'Add one to .comedy/launch.json, or ask the AI to set it up', icon: ic('server') },
    { sep: true },
    devLast() && { key: 'logs', label: 'Dev Server Logs', icon: ic('note') },
    { key: 'refresh', label: 'Refresh the List', icon: ic('refresh') },
  ].filter(Boolean);
  C.popMenu(anchor, items, (it) => {
    if (it.key === 'open') openDevUrl(it.server.url);
    else if (it.key === 'stop') { const cur = devCurrent(); if (cur) devStop(cur); }
    else if (it.key === 'start') devStart(it.name);
    else if (it.key === 'logs') { const last = devLast(); if (last) openLogs(last); }
    else if (it.key === 'refresh') loadDev(true);
  });
}
async function devStart(name) {
  const ws = devWs(); const chat = C.chat();
  if (!ws || !chat || dev.busy) return;
  if (name) dev.pick.set(normP(ws), name);
  dev.busy = 'start'; paintDev();
  try {
    const r = await C.api('/api/preview-servers/start', { method: 'POST', body: JSON.stringify({ workspace: ws, chatId: chat.id, name: name || '' }) });
    const srv = r?.server;
    dev.busy = ''; await loadDev(true);
    if (srv?.url && C.chat()?.id === chat.id) await openDevUrl(srv.url);
    if (srv) C.toast(C.T(r.reused ? '{0} is already running.' : '{0} is running.', `${srv.name}${srv.port ? `:${srv.port}` : ''}`));
  } catch (e) {
    C.toast(C.T('Dev server: {0}', firstLine(e.message)), true);
    dev.busy = ''; await loadDev(true);
  } finally { dev.busy = ''; paintDev(); }
}
async function devStop(srv) {
  try {
    await C.api('/api/preview-servers/stop', { method: 'POST', body: JSON.stringify({ serverId: srv.serverId }) });
    C.toast(C.T('Stopped {0}', `${srv.name}${srv.port ? `:${srv.port}` : ''}`));
  } catch (e) { C.toast(C.T('Dev server: {0}', e.message), true); }
  await loadDev(true);
}
// The server's page: in the tab on screen when that is empty or already a page on this computer, else a new tab.
async function openDevUrl(url) {
  if (!url) return;
  if (!C.shown()) C.openPane();
  const tab = activeTab(chats.get(C.chat()?.id));
  reading.delete(C.chat()?.id);
  if (tab && (blank(tab.url) || LOCAL.test(hostOf(tab.url)))) await cmd('navigate', { url, tab: tab.id });
  else await cmd('open', { url, focus: true });
}
async function resizeViewport(preset) {
  const chatId = C.chat()?.id; if (!chatId) return;
  try {
    const r = await C.api('/api/preview-servers/resize', { method: 'POST', body: JSON.stringify({ chatId, preset }) });
    if (r?.ok === false) { C.toast(C.T('Browser: {0}', r.error || C.T('it didn’t work')), true); return; }
    if (preset === 'reset') dev.vp.delete(chatId); else dev.vp.set(chatId, preset);
  } catch (e) { C.toast(C.T('Browser: {0}', e.message), true); }
  paintDev();
}
// The dev server's output: all of it, errors only or warnings only, with a search; it follows the server while open.
function openLogs(server) {
  if (!server || !C.openModal) return;
  const { esc } = C;
  let level = 'all'; let q = ''; let timer = 0; let lastText = '';
  const name = `${server.name}${server.port ? `:${server.port}` : ''}`;
  C.openModal(`<div class="br-logs"><h2>Dev Server Logs</h2>
    <p class="sub"><span class="notranslate">${esc(name)}</span> · <span class="br-logs-status"></span></p>
    <div class="br-logs-bar"><div class="seg"><button type="button" data-lv="all" class="on">All</button><button type="button" data-lv="error">Errors</button><button type="button" data-lv="warn">Warnings</button></div>
      <input class="br-logs-search" type="search" placeholder="Search the Logs" spellcheck="false" autocomplete="off"></div>
    <pre class="task-log br-logs-out notranslate"></pre>
    <div class="modal-actions"><button class="btn" type="button" data-x="copy">Copy</button><button class="btn" type="button" data-x="close">Close</button></div></div>`, (el) => {
    el.classList.add('wide');
    const out = el.querySelector('.br-logs-out'); const status = el.querySelector('.br-logs-status');
    const open = () => !!el.querySelector('.br-logs') && !$('#modal-backdrop')?.classList.contains('hidden');
    const load = async () => {
      if (!open()) { clearInterval(timer); return; }
      let r;
      try { r = await C.api(`/api/preview-servers/logs?serverId=${encodeURIComponent(server.serverId)}&level=${level === 'error' ? 'error' : 'all'}&search=${encodeURIComponent(q)}&lines=500`); }
      catch (e) { if (open()) { out.textContent = e.message; status.textContent = C.T('Stopped'); } clearInterval(timer); return; }
      if (!open()) return;
      let lines = Array.isArray(r?.lines) ? r.lines : [];
      if (level === 'warn') lines = lines.filter((l) => /\bwarn(ing)?s?\b/i.test(l.text || ''));
      status.textContent = r?.status === 'running' ? Tl('running') : r?.status === 'starting' ? C.T('Starting…') : C.T('Stopped');
      const text = lines.map((l) => l.text).join('\n');
      if (text === lastText && out.childElementCount) return;
      lastText = text;
      const atEnd = out.scrollTop + out.clientHeight >= out.scrollHeight - 8;
      out.innerHTML = lines.length
        ? lines.map((l) => `<span class="br-log-line${l.level === 'error' ? ' err' : /\bwarn(ing)?s?\b/i.test(l.text || '') ? ' warn' : ''}">${esc(l.text || '')}</span>`).join('\n')
        : `<span class="br-log-empty">${esc(C.T(q || level !== 'all' ? 'No matching lines' : 'No output yet'))}</span>`;
      if (atEnd) out.scrollTop = out.scrollHeight;
    };
    el.querySelectorAll('[data-lv]').forEach((b) => b.onclick = () => {
      level = b.dataset.lv; lastText = null;
      el.querySelectorAll('[data-lv]').forEach((x) => x.classList.toggle('on', x === b));
      load();
    });
    let typing = 0;
    el.querySelector('.br-logs-search').addEventListener('input', (e) => { clearTimeout(typing); typing = setTimeout(() => { q = e.target.value.trim(); lastText = null; load(); }, 250); });
    el.querySelector('[data-x=close]').onclick = () => { clearInterval(timer); C.closeModal(); };
    el.querySelector('[data-x=copy]').onclick = async () => {
      try { await navigator.clipboard.writeText(out.textContent || ''); C.toast(C.T('Copied')); } catch { C.toast(C.T('Couldn’t copy here'), true); }
    };
    load().then(() => { out.scrollTop = out.scrollHeight; });
    timer = setInterval(load, 2000);
  });
}

// ------------------------------------------------------------------ the live page (desktop app)
// Places this chat's tab over the surface, freezes it while something covers it, or puts it away.
const COVERS = '#pop, .menu, #img-viewer, #find-bar, .ctx-menu, .crv-back, #setup-overlay'; // (the last two: the chess review and the setup guide)
function covered(r) {
  if (dragging) return true;
  const back = $('#modal-backdrop'); if (back && !back.classList.contains('hidden')) return true;
  for (const el of document.querySelectorAll(COVERS)) {
    if (el.closest('#aux-body')) continue;
    const b = el.getBoundingClientRect();
    if (b.width && b.height && b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom) return true;
  }
  return false;
}
export function syncBrowserView() {
  const d = desk(); if (!C) return;
  const chat = C.chat(); const st = chat && chats.get(chat.id); const tab = activeTab(st);
  const surf = $('#br-surface');
  const want = d?.browserView && engine && C.shown() && surf?.isConnected && showsPage(tab) && !reading.get(chat.id);
  document.documentElement.style.setProperty('--br-left', `${$('#side-panel')?.getBoundingClientRect().left || innerWidth}px`);
  if (!want) { place(null); if (!surf?.isConnected || !showsPage(tab)) hideFrame(); return; }
  const r = surf.getBoundingClientRect();
  if (r.width < 24 || r.height < 24) { place(null); return; }
  if (covered(r)) {
    if (frame.ready && frame.tab === tab.id) { showFrame(); place(null); } // the picture is in, then the page goes
    else loadFrame(chat.id, tab.id);
    return;
  }
  // whole CSS pixels inside the surface's border (the native view can't sit between pixels, and it covers whatever
  // is under it: the AI's pink frame is the border, so the page stays inside it)
  const cs = getComputedStyle(surf); const bw = (k) => parseFloat(cs[k]) || 0;
  const x = Math.ceil(r.left + bw('borderLeftWidth')), y = Math.ceil(r.top + bw('borderTopWidth'));
  place({ x, y, width: Math.floor(r.right - bw('borderRightWidth')) - x, height: Math.floor(r.bottom - bw('borderBottomWidth')) - y }, chat.id, tab.id);
  if (frame.ready) setTimeout(() => { if (placed) { hideFrame(); frame.ready = false; } }, 160);
}
function place(b, chatId = '', tabId = '') {
  const key = b ? `${chatId}|${tabId}|${b.x},${b.y},${b.width},${b.height}` : '';
  if (key === placed) return;
  placed = key;
  document.body.classList.toggle('br-live', !!b);
  // (where in the pane the page is drawn comes back: the picture that stands in for it goes in the same place)
  try { Promise.resolve(desk()?.browserView?.(b, chatId)).then((at) => { if (at?.width && key === placed) frameAt({ ...at, x: b.x + at.x, y: b.y + at.y }); }, () => {}); } catch { /* the window is closing */ }
}
function frameAt(at) { // at: where the page is in the window
  const surf = $('#br-surface'); const img = surf?.querySelector('.br-frame'); if (!img) return;
  const r = surf.getBoundingClientRect();
  img.style.left = `${at.x - r.left - surf.clientLeft}px`; img.style.top = `${at.y - r.top - surf.clientTop}px`;
  for (const k of ['width', 'height']) img.style[k] = `${at[k]}px`;
}
function loadFrame(chatId, tabId) {
  if (frame.loading) return;
  frame.loading = (async () => {
    try {
      const res = await fetch(`/api/browser/frame?chat=${encodeURIComponent(chatId)}&tab=${encodeURIComponent(tabId)}`, { headers: { 'x-comedy': '1' } });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      const img = $('#br-surface .br-frame');
      if (frame.url) URL.revokeObjectURL(frame.url);
      frame.url = url; frame.tab = tabId;
      if (img) { img.src = url; await img.decode().catch(() => {}); }
      frame.ready = true;
    } catch { frame.ready = true; frame.tab = tabId; } // no picture: the page still has to go
    frame.loading = null;
    syncBrowserView();
  })();
}
const showFrame = () => $('#br-surface .br-frame')?.classList.add('on');
const hideFrame = () => $('#br-surface .br-frame')?.classList.remove('on');
function dropFrame() { if (frame.url) URL.revokeObjectURL(frame.url); frame = { url: '', ready: false, loading: null, tab: '' }; hideFrame(); }

// ------------------------------------------------------------------ pictures of the page (browser version)
// One loop per chat on screen: a new picture about every 1.2 s (0.4 s while the page loads or the AI drives), and the
// tabs asked for every 1.5 s (there is no push without the desktop app). It stops by itself when the pane goes.
let loop = ''; // chat id the loop runs for
let busy = false; // a picture is on its way
let again = false; // ask for the next one as soon as it is in (after a click or a key)
function paintFrame(tab) {
  const img = $('#br-surface .br-frame'); if (!img) return;
  const chatId = C.chat()?.id;
  const on = C.shown() && showsPage(tab) && !reading.get(chatId);
  img.classList.toggle('on', !!on); img.classList.toggle('live', !!on);
  if (!on || loop === chatId) return;
  loop = chatId;
  clearTimeout(frameTimer); clearTimeout(pollTimer);
  const poll = () => { if (!alive()) return; loadBrowserState(chatId); pollTimer = setTimeout(poll, 1500); };
  pollTimer = setTimeout(poll, 1500);
  nextFrame(0);
}
const alive = () => !!loop && C.shown() && C.chat()?.id === loop && !!$('#br-surface .br-frame')?.isConnected;
function nextFrame(ms) { clearTimeout(frameTimer); frameTimer = setTimeout(frameTick, ms); }
async function frameTick() {
  if (!alive()) { loop = ''; return; }
  if (busy) { again = true; return; }
  const chatId = loop; const t = activeTab(chats.get(chatId)); const pic = $('#br-surface .br-frame');
  if (!document.hidden && showsPage(t) && pic.classList.contains('on')) {
    busy = true;
    const surf = $('#br-surface'); const w = Math.round(surf?.clientWidth || 0), h = Math.round(surf?.clientHeight || 0);
    try {
      const res = await fetch(`/api/browser/frame?chat=${encodeURIComponent(chatId)}&tab=${encodeURIComponent(t.id)}&w=${w}&h=${h}`, { headers: { 'x-comedy': '1' } });
      if (res.ok) {
        const blob = await res.blob();
        if (!alive() || !pic.isConnected) { busy = false; loop = ''; return; }
        const url = URL.createObjectURL(blob); const old = pic.src; pic.src = url; await pic.decode().catch(() => {}); if (old.startsWith('blob:')) URL.revokeObjectURL(old);
      }
    } catch { /* again next time */ }
    busy = false;
  }
  const now = activeTab(chats.get(chatId));
  nextFrame(again ? 0 : now?.loading || now?.driving ? 400 : 1200);
  again = false;
}
const nudgeFrame = () => { if (loop) nextFrame(150); };
function wireFrameInput(surf) {
  const img = surf.querySelector('.br-frame');
  img.tabIndex = 0;
  const at = (e) => {
    // (the picture keeps its shape in the surface, from the top left: .br-frame.live)
    const r = img.getBoundingClientRect(); const w = img.naturalWidth || r.width || 1; const h = img.naturalHeight || r.height || 1;
    const s = Math.min(r.width / w, r.height / h) || 1;
    const x = (e.clientX - r.left) / s; const y = (e.clientY - r.top) / s;
    const part = (v) => Math.max(0, Math.min(1, v));
    return { x: Math.round(x), y: Math.round(y), rx: part(x / w), ry: part(y / h) };
  };
  const send = (body) => {
    const st = chats.get(C.chat()?.id); if (!st?.active) return;
    C.api('/api/browser/input', { method: 'POST', body: JSON.stringify({ chat: st.chatId, tab: st.active, ...body }) }).then(nudgeFrame, () => {});
  };
  img.addEventListener('mousedown', (e) => { img.focus(); e.preventDefault(); });
  img.addEventListener('click', (e) => send({ type: 'click', button: 'left', ...at(e) }));
  img.addEventListener('contextmenu', (e) => { e.preventDefault(); send({ type: 'click', button: 'right', ...at(e) }); });
  let wheel = null;
  img.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (wheel) { wheel.deltaX += e.deltaX; wheel.deltaY += e.deltaY; return; }
    wheel = { type: 'wheel', ...at(e), deltaX: e.deltaX, deltaY: e.deltaY };
    setTimeout(() => { send(wheel); wheel = null; }, 60);
  }, { passive: false });
  img.addEventListener('keydown', (e) => {
    if (mainKey(e) && ['l', 't', 'w', 'r'].includes(e.key.toLowerCase()) || paneKey(e)) return; // the pane's own keys
    e.preventDefault(); e.stopPropagation();
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) send({ type: 'text', text: e.key });
    else if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) send({ type: 'key', key: [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && e.key.length > 1 && 'Shift', e.metaKey && 'Meta', e.key].filter(Boolean).join('+') });
  });
}

// ------------------------------------------------------------------ width
// The Browser tab gets a wider side panel (a page needs room); its width is yours to drag and is remembered.
const WKEY = 'ch.browserPaneWidth';
const clampW = (w) => { const room = ($('#workarea')?.getBoundingClientRect().width || innerWidth) - 380; return Math.max(360, Math.min(w, Math.max(360, room))); };
function applyWidth() {
  const p = $('#side-panel'); if (!p) return;
  let w = 0; try { w = Number(localStorage.getItem(WKEY)) || 0; } catch { /* storage off */ }
  if (w) p.style.setProperty('--br-w', `${clampW(w)}px`); else p.style.removeProperty('--br-w');
}
export function leaveBrowserPane() {
  $('#aux-body')?.classList.remove('br-mode');
  $('#side-panel')?.classList.remove('br-wide');
  clearTimeout(frameTimer); clearTimeout(pollTimer); loop = '';
  place(null);
}
function makeResizer() {
  const p = $('#side-panel'); if (!p || $('#br-resize')) return;
  const h = document.createElement('div');
  h.id = 'br-resize'; h.title = 'Drag to resize';
  p.prepend(h);
  h.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); h.setPointerCapture(e.pointerId);
    dragging = true; syncBrowserView(); document.body.classList.add('br-resizing');
    const right = p.getBoundingClientRect().right;
    const move = (ev) => { p.style.setProperty('--br-w', `${clampW(Math.round(right - ev.clientX))}px`); };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      dragging = false; document.body.classList.remove('br-resizing');
      try { localStorage.setItem(WKEY, String(Math.round(p.getBoundingClientRect().width))); } catch { /* storage off */ }
      syncBrowserView();
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
  h.addEventListener('dblclick', () => { try { localStorage.removeItem(WKEY); } catch { /* storage off */ } applyWidth(); syncBrowserView(); });
}
