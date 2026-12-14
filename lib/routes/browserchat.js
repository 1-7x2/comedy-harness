// Chat from the browser (lib/browserchat.js). On the app's own port, with the x-comedy header like every other route.
// The extension's side panel (through the bridge's native host, lib/bridgehost.mjs):
//   POST /api/browserchat/send    { chatId, text, page }  a message; no chatId starts a new chat -> { chatId }
//   GET  /api/browserchat/chat?id=                        what the panel shows of that chat; whether the app is open, its port
//   GET  /api/browserchat/chats                           the recent chats, for the panel's list
//   POST /api/browserchat/answer  { askId, answer }       Allow ('once') or Deny ('deny') for an approval
// The app's page:
//   GET  /api/browserchat/inbox                           (long request) the panel's messages, and the chats it follows
//   POST /api/browserchat/view    { chatId, title, running, messages, asks }
//   POST /api/browserchat/list    { chats }
//   GET  /api/browserchat/answer/<askId>                  an answer from the panel, if one came (taken once)
export function createBrowserChatRoutes({ chat, send, readBody, port = () => 0 }) {
  return async function handleBrowserChatRoutes(req, res, url) {
    const p = url.pathname;
    if (!p.startsWith('/api/browserchat/')) return false;
    const m = req.method;
    const body = async (limit) => readBody(req, limit).catch(() => ({}));
    try {
      if (p === '/api/browserchat/send' && m === 'POST') return send(res, 200, chat.send(await body(2 * 1024 * 1024)));
      if (p === '/api/browserchat/chat' && m === 'GET') return send(res, 200, { view: chat.view(url.searchParams.get('id') || ''), ...chat.status(), port: port() });
      if (p === '/api/browserchat/chats' && m === 'GET') return send(res, 200, { chats: chat.chats(), ...chat.status(), port: port() });
      if (p === '/api/browserchat/answer' && m === 'POST') return send(res, 200, chat.answer(await body()));
      if (p === '/api/browserchat/inbox' && m === 'GET') {
        let cancel = null;
        res.on('close', () => cancel?.());
        return send(res, 200, await chat.next((fn) => { cancel = fn; }));
      }
      if (p === '/api/browserchat/view' && m === 'POST') return send(res, 200, { ok: chat.setView(await body(4 * 1024 * 1024)) });
      if (p === '/api/browserchat/list' && m === 'POST') return send(res, 200, { ok: chat.setChats((await body()).chats) });
      const am = p.match(/^\/api\/browserchat\/answer\/([^/]+)$/);
      if (am && m === 'GET') return send(res, 200, { answer: chat.takeAnswer(decodeURIComponent(am[1])) });
    } catch (e) { return send(res, 400, { error: e.message }); }
    return false;
  };
}
