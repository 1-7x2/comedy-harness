// Finding text in the open chat or on a page (Ctrl+F), moved out of public/app.js.
import { t as T } from '/i18n.js';

export function createChatFind({ $, esc, follow, ic, PAGE_FIND_SKIP, state }) {
  // ---- Find in this chat & Find in page (Ctrl+F): every match is lit with CSS Highlights (never webContents.findInPage
  // or window.find, which steal focus from the search box on the first character and match inside the input itself).
  // In a chat, Ctrl+F searches the open chat (and follows redraws); anywhere else (empty home, a modal or the side panel)
  // it searches the visible page (or open modal). Enter / Shift+Enter / ↑ / ↓ step between matches,
  // opening a folded <details> block when a match is inside it.
  const chatFind = { scope: 'chat', q: '', ranges: [], at: -1, timer: 0 };
  const CHAT_FIND_SKIP = '.meta, .copy-code, .jump-btns, svg, script, style';

  function findRootFor(scope) {
    if (scope === 'chat') return $('#messages');
    const modalOpen = !$('#modal-backdrop')?.classList.contains('hidden');
    return modalOpen ? ($('#modal') || document.body) : document.body;
  }
  function findNodeVisible(el) {
    if (!el) return false;
    const det = el.closest('details:not([open])');
    const target = det || el;
    if (typeof target.checkVisibility === 'function') return target.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true });
    return target.getClientRects().length > 0 && getComputedStyle(target).visibility !== 'hidden';
  }
  function scrollFindMatch(r, scope, root) {
    if (scope === 'chat') {
      const box = $('#messages'); if (!box) return;
      const rect = r.getBoundingClientRect(); const b = box.getBoundingClientRect();
      follow.on = false;
      box.scrollTo({ top: box.scrollTop + rect.top - b.top - box.clientHeight / 2, behavior: 'smooth' });
      return;
    }
    const el = r.startContainer.parentElement;
    for (let sc = el; sc && sc !== document.documentElement; sc = sc.parentElement) {
      const oy = getComputedStyle(sc).overflowY;
      if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && sc.scrollHeight > sc.clientHeight + 1) {
        const rect = r.getBoundingClientRect(); const b = sc.getBoundingClientRect();
        sc.scrollTo({ top: sc.scrollTop + rect.top - b.top - sc.clientHeight / 2, behavior: 'smooth' });
        return;
      }
      if (sc === root) break;
    }
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function chatFindRun(keepAt = false) {
    const scope = chatFind.scope === 'page' ? 'page' : 'chat';
    const root = findRootFor(scope);
    const q = chatFind.q.toLowerCase();
    const prevAt = chatFind.at;
    const was = chatFind.ranges[chatFind.at];
    chatFind.ranges = [];
    if (q && root) {
      const skip = scope === 'chat' ? CHAT_FIND_SKIP : PAGE_FIND_SKIP;
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => {
          const el = n.parentElement;
          if (!el || el.closest(skip)) return NodeFilter.FILTER_REJECT;
          if (scope === 'page' && !findNodeVisible(el)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      for (let n = walk.nextNode(); n && chatFind.ranges.length < 3000; n = walk.nextNode()) {
        const t = n.nodeValue.toLowerCase();
        for (let i = t.indexOf(q); i >= 0 && chatFind.ranges.length < 3000; i = t.indexOf(q, i + q.length)) {
          const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + q.length); chatFind.ranges.push(r);
        }
      }
    }
    const n = chatFind.ranges.length;
    if (!n) chatFind.at = -1;
    else if (keepAt && was) {
      let i = -1;
      if (was.startContainer?.isConnected) {
        try { i = chatFind.ranges.findIndex((r) => r.compareBoundaryPoints(Range.START_TO_START, was) >= 0); } catch { i = -1; }
      } else if (prevAt >= 0) {
        i = Math.min(prevAt, n - 1);
      }
      chatFind.at = i >= 0 ? i : n - 1;
    } else { // the first match from where you are reading
      const top = scope === 'chat' ? root.getBoundingClientRect().top : 0;
      const i = chatFind.ranges.findIndex((r) => r.getBoundingClientRect().top >= top);
      chatFind.at = i >= 0 ? i : 0;
    }
    paintChatFind();
  }
  function paintChatFind() {
    const hl = window.CSS?.highlights;
    if (hl) {
      if (chatFind.ranges.length) hl.set('chat-find', new Highlight(...chatFind.ranges)); else hl.delete('chat-find');
      const on = chatFind.ranges[chatFind.at];
      if (on) hl.set('chat-find-on', new Highlight(on)); else hl.delete('chat-find-on');
    }
    const cnt = $('#find-n');
    if (cnt) cnt.textContent = !chatFind.q ? '' : chatFind.ranges.length ? `${chatFind.at + 1}/${chatFind.ranges.length}` : T('No results');
  }
  function chatFindStep(dir) {
    if (!chatFind.ranges.length && chatFind.q) chatFindRun(true);
    let n = chatFind.ranges.length; if (!n) return;
    let nextAt = (chatFind.at + dir + n) % n;
    if (!chatFind.ranges[nextAt]?.startContainer?.isConnected) {
      chatFindRun(true);
      n = chatFind.ranges.length; if (!n) return;
      nextAt = (chatFind.at + dir + n) % n;
    }
    chatFind.at = nextAt;
    const r = chatFind.ranges[chatFind.at];
    const scope = chatFind.scope === 'page' ? 'page' : 'chat';
    const root = findRootFor(scope);
    // a match inside a folded block (thinking, a tool's output, a details section): open it first
    for (let el = r.startContainer.parentElement; el && el !== root; el = el.parentElement) if (el.tagName === 'DETAILS' && !el.open && !r.startContainer.parentElement.closest('summary')) el.open = true;
    scrollFindMatch(r, scope, root);
    paintChatFind();
  }
  function closeChatFind() {
    clearTimeout(chatFind.timer);
    chatFind.q = ''; chatFind.ranges = []; chatFind.at = -1;
    window.CSS?.highlights?.delete('chat-find'); window.CSS?.highlights?.delete('chat-find-on');
    window.comedyDesktop?.stopFind?.();
  }
  // After the chat redraws, the matches are found again (the old ones pointed at the old text).
  function refreshChatFind() { if ($('#find-bar.chat') && chatFind.q) { clearTimeout(chatFind.timer); chatFind.timer = setTimeout(() => chatFindRun(true), 120); } }
  function openFindBar(scope) {
    const isChat = scope === 'chat';
    const other = $(isChat ? '#find-bar:not(.chat)' : '#find-bar.chat');
    if (other) other.querySelector('[data-find=close]')?.click();
    chatFind.scope = isChat ? 'chat' : 'page';
    let bar = $('#find-bar');
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'find-bar';
      if (isChat) bar.className = 'chat';
      bar.innerHTML = `${isChat ? ic('search', 'inl') : ''}<input type="text" id="find-q" spellcheck="false" placeholder="${esc(isChat ? T('Find in This Chat') : T('Find in Page'))}"><span class="find-count" id="find-n"></span><button class="aux-mini" data-find="prev" title="${esc(T('Previous (Shift+Enter)'))}">↑</button><button class="aux-mini" data-find="next" title="${esc(T('Next (Enter)'))}">↓</button><button class="aux-mini" data-find="close" title="${esc(T('Close (Esc)'))}">✕</button>`;
      document.body.appendChild(bar);
      const q = $('#find-q', bar);
      const close = () => { closeChatFind(); bar.remove(); };
      q.addEventListener('input', () => { chatFind.q = q.value; chatFindRun(); if (chatFind.ranges.length) chatFindStep(0); });
      q.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); chatFindStep(e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      });
      bar.addEventListener('click', (e) => { const b = e.target.closest('[data-find]'); if (!b) return; if (b.dataset.find === 'close') close(); else chatFindStep(b.dataset.find === 'next' ? 1 : -1); });
    }
    const q = $('#find-q', bar); q.focus(); q.select();
    if (q.value) { chatFind.q = q.value; chatFindRun(true); }
  }
  function openChatFind() { openFindBar('chat'); }
  // ---- find in page / chat (Ctrl+F)
  function openFind() {
    const existing = $('#find-bar');
    if (existing && document.activeElement?.closest?.('#find-bar')) {
      openFindBar(existing.classList.contains('chat') ? 'chat' : 'page');
      return;
    }
    const modalOpen = !$('#modal-backdrop')?.classList.contains('hidden');
    const inChat = !modalOpen && !!state.current?.messages?.some((m) => m.role !== 'tool') && !document.activeElement?.closest?.('#side-panel, #modal-backdrop, .modal');
    openFindBar(inChat ? 'chat' : 'page');
  }

  return { openFind, refreshChatFind, scrollFindMatch };
}
