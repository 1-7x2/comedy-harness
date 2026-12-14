// The side panel: a chat with Comedy Harness. Every request goes through the bridge (background.js → the native
// host → the app's /api/browserchat/* routes); the turns run in the app, which posts back what this panel shows.
const t = (k, ...s) => chrome.i18n.getMessage(k, s) || k;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let chatId = '';
let view = null;
let chats = [];
let pending = null; // { text, pages, after }: sent, not in the chat yet (after: the chat's last message of yours before it)
let shown = '';
let appPort = 0;
let timer = 0;
const answered = new Set();

async function call(method, path, body) {
  try { return (await chrome.runtime.sendMessage({ type: 'chat', method, path, body })) || { ok: false, status: 0, body: {} }; }
  catch (e) { return { ok: false, status: 0, body: { error: String(e?.message || e) } }; }
}

// A small, safe Markdown: code blocks, lists, headings (as bold lines), inline code, bold, italics and http(s)
// links; everything else is text.
function inline(s) {
  let x = esc(s);
  x = x.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  x = x.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:]|$)/g, '$1<i>$2</i>');
  return x.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}
function blocks(text) {
  let h = ''; let para = []; let list = null;
  const endPara = () => { if (para.length) h += `<p>${para.join('\n')}</p>`; para = []; };
  const endList = () => { if (list) h += `<${list.tag}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.tag}>`; list = null; };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const li = /^\s*([-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (li) {
      endPara();
      const tag = /\d/.test(li[1]) ? 'ol' : 'ul';
      if (list?.tag !== tag) { endList(); list = { tag, items: [] }; }
      list.items.push(inline(li[2]));
      continue;
    }
    endList();
    if (!line.trim()) { endPara(); continue; }
    const hd = /^#{1,6}\s+(.*)$/.exec(line);
    para.push(hd ? `<b>${inline(hd[1])}</b>` : inline(line));
  }
  endPara(); endList();
  return h;
}
function md(text) {
  const parts = String(text || '').split(/```[^\n]*\n?([\s\S]*?)(?:```|$)/);
  return parts.map((p, i) => (i % 2 ? `<pre><code>${esc(p.replace(/\n$/, ''))}</code></pre>` : blocks(p))).join('');
}

function notice(html) { const n = $('notice'); n.hidden = !html; n.innerHTML = html || ''; }

function renderChats() {
  const sel = $('chats');
  const list = chats.map((c) => (c.id === chatId && view?.title ? { ...c, title: view.title } : c)); // (the open chat’s own title is newer)
  if (chatId && !list.some((c) => c.id === chatId)) list.unshift({ id: chatId, title: view?.title || t('thisChat') });
  const html = `<option value="">${esc(t('newChat'))}</option>${list.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('')}`;
  if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html; }
  sel.value = chatId;
}

function render() {
  const log = $('log');
  const msgs = view?.messages || [];
  const mine = !!pending;
  let h = '';
  for (const m of msgs) {
    if (m.role === 'user') h += `<div class="msg user">${esc(m.text)}${(m.pages || []).map((p) => `<div><span class="chip">${esc(t('pageChip', p))}</span></div>`).join('')}</div>`;
    else if (m.role === 'note') h += `<div class="msg note">${esc(m.text)}</div>`;
    else {
      const body = m.text ? md(m.text) : m.streaming ? `<p class="wait">${esc(t('thinking'))}</p>` : '';
      const tools = m.tools?.length ? `<div class="meta">${esc(t('used', m.tools.join(', ')))}</div>` : '';
      const err = m.error ? `<div class="err">${esc(m.error)}</div>` : '';
      if (body || tools || err) h += `<div class="msg assistant">${body ? `<div class="body">${body}</div>` : ''}${tools}${err}</div>`;
    }
  }
  if (mine) h += `<div class="msg user">${esc(pending.text)}${pending.pages.map((p) => `<div><span class="chip">${esc(t('pageChip', p))}</span></div>`).join('')}</div><div class="msg assistant"><p class="wait">${esc(t('waiting'))}</p></div>`;
  else if (view?.running && !msgs.some((m) => m.streaming) && msgs.at(-1)?.role === 'user') h += `<div class="msg assistant"><p class="wait">${esc(t('thinking'))}</p></div>`;
  for (const a of view?.asks || []) {
    if (answered.has(a.id)) continue;
    h += `<div class="ask"><b>${esc(t('askUse', a.tool))}</b>${a.summary ? `<div class="sum">${esc(a.summary)}</div>` : ''}${a.inApp ? `<div class="meta">${esc(t('answerInApp'))}</div>`
      : `<div class="row"><button data-ask="${esc(a.id)}" data-a="deny">${esc(t('deny'))}</button><button class="primary" data-ask="${esc(a.id)}" data-a="once">${esc(t('allow'))}</button></div>`}</div>`;
  }
  if (!h) h = `<div class="empty">${esc(t('emptyChat'))}</div>`;
  if (h === shown) return;
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  shown = h;
  log.innerHTML = h;
  if (atEnd || mine) log.scrollTop = log.scrollHeight;
}

async function poll() {
  clearTimeout(timer);
  const st = await chrome.runtime.sendMessage({ type: 'status' }).catch(() => null);
  const r = chatId ? await call('GET', `/api/browserchat/chat?id=${encodeURIComponent(chatId)}`) : await call('GET', '/api/browserchat/chats');
  const dot = $('dot');
  if (!st?.connected || r.status === 0) {
    dot.className = 'dot off';
    notice(esc(st?.connected ? t('appNotRunning') : t('notConnected')));
  } else {
    appPort = r.body.port || appPort;
    dot.className = `dot ${r.body.page ? 'on' : 'off'}`;
    notice(r.body.page ? '' : `${esc(t('appClosed'))}${appPort ? `<div><button id="openApp">${esc(t('openApp'))}</button></div>` : ''}`);
    const ob = $('openApp');
    if (ob) ob.onclick = () => chrome.tabs.create({ url: `http://127.0.0.1:${appPort}/` });
    if (chatId) {
      if (r.body.view) {
        view = r.body.view;
        const last = view.messages.filter((m) => m.role === 'user').at(-1);
        if (pending && last && last.id !== pending.after && last.text === pending.text) pending = null;
      }
    } else if (Array.isArray(r.body.chats)) chats = r.body.chats;
  }
  renderChats();
  render();
  const busy = pending || view?.running || view?.asks?.length;
  timer = setTimeout(poll, busy ? 900 : 3000);
}
// The chats list now and then, while a chat is open.
setInterval(async () => { if (!chatId) return; const r = await call('GET', '/api/browserchat/chats'); if (Array.isArray(r.body?.chats)) { chats = r.body.chats; renderChats(); } }, 15000);

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab && !tab.url?.startsWith(chrome.runtime.getURL('')) ? tab : null;
}
async function showTab() {
  const tab = await activeTab().catch(() => null);
  $('tab').textContent = tab ? `· ${tab.title || tab.url || ''}` : '';
  $('tab').title = tab?.url || '';
}
function readPage(max) {
  return { title: document.title, url: location.href, text: (document.body?.innerText || '').replace(/\n{3,}/g, '\n\n').slice(0, max) };
}
async function pageNow() {
  const tab = await activeTab();
  if (!tab || !/^(https?|file):/i.test(tab.url || '')) throw new Error(t('cantRead'));
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage, args: [60000] });
    if (!r?.result) throw new Error();
    return r.result;
  } catch { throw new Error(t('cantRead')); }
}

function setError(text) { const e = $('err'); e.hidden = !text; e.textContent = text || ''; }

async function sendNow() {
  const box = $('text');
  const text = box.value.trim();
  if (!text) return;
  setError('');
  let page = null;
  if ($('page').checked) { try { page = await pageNow(); } catch (e) { setError(e.message); return; } }
  $('send').disabled = true;
  const r = await call('POST', '/api/browserchat/send', { chatId, text, page });
  $('send').disabled = false;
  if (!r.ok) { setError(r.body?.error || t('appNotRunning')); return; }
  box.value = ''; grow();
  $('page').checked = false;
  if (!chatId) view = null;
  chatId = r.body.chatId;
  chrome.storage.local.set({ chatId });
  pending = { text, pages: page ? [String(page.title || page.url).slice(0, 120)] : [], after: (view?.messages || []).filter((m) => m.role === 'user').at(-1)?.id || '' };
  render();
  poll();
}

function grow() { const b = $('text'); b.style.height = 'auto'; b.style.height = `${Math.min(160, b.scrollHeight + 2)}px`; b.style.overflowY = b.scrollHeight > 160 ? 'auto' : 'hidden'; }

function pick(id) {
  chatId = id; view = null; pending = null; shown = '';
  chrome.storage.local.set({ chatId });
  render(); poll();
  $('text').focus();
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ask]');
  if (!b) return;
  answered.add(b.dataset.ask);
  render();
  const r = await call('POST', '/api/browserchat/answer', { askId: b.dataset.ask, answer: b.dataset.a });
  if (!r.ok) { answered.delete(b.dataset.ask); setError(r.body?.error || t('appNotRunning')); render(); }
});

$('new').textContent = '+';
$('new').title = t('newChat');
$('new').onclick = () => pick('');
$('chats').onchange = (e) => pick(e.target.value);
$('send').textContent = t('send');
$('send').onclick = sendNow;
$('pageLabel').textContent = t('includePage');
$('text').placeholder = t('placeholder');
$('text').addEventListener('input', grow);
$('text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendNow(); } });
chrome.tabs.onActivated.addListener(showTab);
chrome.tabs.onUpdated.addListener((_id, info) => { if (info.title || info.status === 'complete') showTab(); });
chrome.windows?.onFocusChanged?.addListener(showTab);
grow();
chrome.storage.local.get('chatId').then((x) => { chatId = String(x.chatId || ''); showTab(); poll(); $('text').focus(); });
