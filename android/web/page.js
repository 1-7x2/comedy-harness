// The page's side of Comedy Chat, before anything else of the page runs: what it asks its server goes to the server in the
// frame beside it (engine.js), not over a network.
(() => {
  const SERVER = /^\/(?:api|oauth|mods|web-image|export-all)\//; const own = window.fetch.bind(window); let ready; const engine = new Promise((ok) => { ready = ok; });
  window.__comedyEngine = (side, ms) => { window.__engineMs = ms; ready(side); };
  window.__comedyAsk = async (what) => (await engine).ask(what);
  // A picture or another file that a tag on the page asks for (<img src="/web-image/…">): Android can't answer that, the server can.
  window.__comedyGet = async (id, url) => (await engine).give(id, url);
  // Saving a file (public/savefile.js): from the server, or one the page made (blob:). And what else only Android does (public/phoneways.js):
  // file: one the AI made, opened, shared or saved; share: a picture or a text; working, tell: an answer in the background; taken: a file
  // another app shared.
  const does = (what) => async (...a) => { try { return await (await engine)[what](...a); } catch (e) { console.error(e); return { failed: true, why: String(e.message) }; } };
  window.comedyPhone = { save: async (url, name) => { try { return await (await engine).save(name, async () => window.fetch(url)); } catch (e) { console.error(e); return { saved: false, name, path: '', failed: true }; } }, file: does('file'), share: does('share'), working: does('working'), tell: does('tell'), taken: does('taken'), print: does('print'), up: does('up'), language: does('language'), internet: does('internet') };
  document.documentElement.classList.add('phone');
  document.addEventListener('DOMContentLoaded', () => { const t = document.querySelector('.boot-name .tag'); if (t) t.textContent = 'CHAT'; }, { once: true }); // (the loading screen, before anything of the page runs)
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !SERVER.test(url.pathname)) return own(input, init);
    const r = new Request(input, init); const headers = {}; r.headers.forEach((v, k) => { headers[k] = v; }); const signal = init?.signal || (input instanceof Request ? input.signal : null);
    if (signal?.aborted) throw signal.reason;
    const body = r.method === 'GET' || r.method === 'HEAD' ? null : new Uint8Array(await r.arrayBuffer());
    const stopped = signal && new Promise((_, no) => { signal.addEventListener('abort', () => no(signal.reason), { once: true }); }); stopped?.catch(() => {});
    const answer = window.__comedyAsk({ method: r.method, url: url.pathname + url.search, headers, body, signal }); const a = await (stopped ? Promise.race([answer, stopped]) : answer);
    return new Response([204, 304].includes(a.status) ? null : a.body, { status: a.status, headers: a.headers });
  };
  // The server didn't start: the app starts anew instead of waiting for it for ever (stuck in MainActivity.java).
  window.__comedyFailed = (why) => { console.error(`The server didn’t start: ${why}`); setTimeout(() => { if (!window.__engineMs) own('/__failed').catch(() => {}); }, 3000); }; // (3 s: what went wrong may not have been in its way)
  const start = () => { const f = document.createElement('iframe'); f.src = '/__app/engine.html'; f.hidden = true; f.title = 'Comedy Chat'; document.body.append(f); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
