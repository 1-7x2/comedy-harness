// The page's side of Comedy Chat, before anything else of the page runs: what it asks its server goes to the server in the
// frame beside it (engine.js), not over a network.
(() => {
  const SERVER = /^\/(?:api|oauth|mods|web-image|export-all)\//; const own = window.fetch.bind(window); let ready; const engine = new Promise((ok) => { ready = ok; });
  window.__comedyEngine = (ask, ms) => { window.__engineMs = ms; ready(ask); };
  window.__comedyAsk = async (what) => (await engine)(what);
  document.documentElement.classList.add('phone');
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
  const start = () => { const f = document.createElement('iframe'); f.src = '/__app/engine.html'; f.hidden = true; f.title = 'Comedy Chat'; document.body.append(f); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
