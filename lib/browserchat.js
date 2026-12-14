// Chat from the browser: the Comedy Harness Bridge extension's side panel (extension/panel.*). The panel never
// reaches this server itself: the bridge's native host (lib/bridgehost.mjs) passes its /api/browserchat/* requests
// on, and nothing else. The turns run in the app's own page, like every chat's: the page takes the panel's messages
// from here (a long request) and posts back what the panel shows of the chats it follows. createBrowserChat() is
// that meeting point (routes: lib/routes/browserchat.js).
//   panel: send({ chatId, text, page }) -> { chatId }   a message (no chatId: a new chat, whose id is made here)
//          view(chatId) -> the chat as the page last posted it (and the page follows that chat for a while)
//          chats() -> the page's recent chats; answer({ askId, answer }) -> an OK ('once') or a no ('deny')
//   page:  next() -> { items, wanted }   the messages to run, and the chats the panel looks at
//          setView(view), setChats(list), takeAnswer(askId)
const PAGE_MS = 45000; // a page that asked for work within this long is open
const WANT_MS = 20000; // a chat the panel looked at within this long is followed by the page
const WAIT_MS = 20000; // the page's long request
const MAX_VIEWS = 30;

const clip = (s, n) => String(s ?? '').slice(0, n);
// The page the user is on, when they send it along ("Include this page"): its address, title and text.
export function cleanPage(page) {
  if (!page || typeof page !== 'object') return null;
  const url = clip(page.url, 2000);
  if (!/^https?:\/\//i.test(url) && !/^file:\/\//i.test(url)) return null;
  return { url, title: clip(page.title, 300).trim(), text: clip(page.text, 60000) };
}
// The same shape as the page's own chat ids (public/app.js uid), so a chat made here is like any other.
export const newChatId = (now = Date.now()) => `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function createBrowserChat({ now = () => Date.now(), wait = WAIT_MS } = {}) {
  const inbox = [];
  const waiters = [];
  const views = new Map(); // chat id -> view
  const wanted = new Map(); // chat id -> when the panel last looked at it
  const answers = new Map(); // ask id -> { answer, at }
  let pageAt = 0;
  let chats = [];
  let seq = 0;
  const wantedIds = () => {
    const t = now();
    for (const [id, at] of wanted) if (t - at > WANT_MS) wanted.delete(id);
    return [...wanted.keys()];
  };
  const take = () => ({ items: inbox.splice(0), wanted: wantedIds() });
  const wake = () => { while (waiters.length) { const w = waiters.shift(); clearTimeout(w.timer); w.resolve(take()); } };
  const pageOpen = () => pageAt > 0 && now() - pageAt < PAGE_MS;
  return {
    // ---- the panel
    send({ chatId = '', text = '', page = null } = {}) {
      const words = clip(text, 20000).trim();
      if (!words) throw new Error('Write a message first.');
      const fresh = !chatId;
      const id = fresh ? newChatId(now()) : clip(chatId, 80);
      inbox.push({ id: `b${now().toString(36)}${(++seq).toString(36)}`, chatId: id, fresh, text: words, page: cleanPage(page), at: now() });
      wanted.set(id, now());
      wake();
      return { ok: true, chatId: id, page: pageOpen() };
    },
    view(chatId) {
      const id = clip(chatId, 80);
      if (!id) return null;
      const known = wanted.has(id);
      wanted.set(id, now());
      if (!known) wake(); // the page starts following it now, not at its next long request
      return views.get(id) || null;
    },
    chats: () => chats,
    answer({ askId = '', answer = '' } = {}) {
      if (!['once', 'deny'].includes(answer)) throw new Error('The answer is once or deny.');
      const id = clip(askId, 200);
      if (!id) throw new Error('Which approval?');
      answers.set(id, { answer, at: now() });
      for (const [k, a] of answers) if (now() - a.at > 10 * 60000) answers.delete(k);
      return { ok: true };
    },
    status: () => ({ page: pageOpen() }),
    // ---- the page
    next(onClose) {
      pageAt = now();
      if (inbox.length) return Promise.resolve(take());
      return new Promise((resolve) => {
        const w = { resolve };
        w.timer = setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) waiters.splice(i, 1); resolve(take()); }, wait);
        w.timer.unref?.();
        waiters.push(w);
        onClose?.(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); clearTimeout(w.timer); } });
      });
    },
    setView(v = {}) {
      pageAt = now();
      const id = clip(v.chatId, 80);
      if (!id) return false;
      const messages = (Array.isArray(v.messages) ? v.messages : []).slice(-40).map((m) => ({
        id: clip(m.id, 80), role: ['user', 'assistant', 'note'].includes(m.role) ? m.role : 'note', text: clip(m.text, 12000),
        ...(m.tools?.length ? { tools: m.tools.slice(0, 20).map((t) => clip(t, 60)) } : {}),
        ...(m.pages?.length ? { pages: m.pages.slice(0, 4).map((t) => clip(t, 200)) } : {}),
        ...(m.streaming ? { streaming: true } : {}), ...(m.error ? { error: clip(m.error, 400) } : {}),
      }));
      const asks = (Array.isArray(v.asks) ? v.asks : []).slice(0, 5).map((a) => ({ id: clip(a.id, 200), tool: clip(a.tool, 60), summary: clip(a.summary, 600), ...(a.inApp ? { inApp: true } : {}) }));
      views.delete(id);
      views.set(id, { chatId: id, title: clip(v.title, 200), running: !!v.running, model: clip(v.model, 120), messages, asks, at: now() });
      while (views.size > MAX_VIEWS) views.delete(views.keys().next().value);
      return true;
    },
    setChats(list = []) {
      pageAt = now();
      chats = (Array.isArray(list) ? list : []).slice(0, 30).map((c) => ({ id: clip(c.id, 80), title: clip(c.title, 200), updated: Number(c.updated) || 0 })).filter((c) => c.id);
      return true;
    },
    takeAnswer(askId) {
      const a = answers.get(String(askId || ''));
      if (!a) return '';
      answers.delete(String(askId));
      return a.answer;
    },
  };
}
