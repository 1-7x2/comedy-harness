// Requests to other addresses. A page may only ask its own address; Android may ask any (Net.java). The request goes to Android as a
// number, and what has come in of its answer is asked for (netRead), so a reply streams, and one that says nothing holds up nobody.
import { call } from './phone.js';
import { fromBase64, toBase64 } from './buffer.js';
const timer = globalThis.setTimeout.bind(globalThis); const noTimer = globalThis.clearTimeout.bind(globalThis);
// Android says at once when there is something new (news in MainActivity.java, to the page this frame is in); it is looked at now and
// then all the same. (A stand-in on a PC says nothing: android/dev.mjs.)
const waiting = new Map(); const wake = (id) => waiting.get(Number(id))?.(); if (globalThis.parent && globalThis.parent !== globalThis) globalThis.parent.__comedyNews = wake;
async function next(id, signal) { // -> { head } | { data } | { end } | { error, message }
  for (let ms = 4; ; ms = Math.min(ms * 2, 250)) {
    if (signal?.aborted) throw signal.reason; const r = call('netRead', { id }); if (r) return r;
    await new Promise((ok) => { const t = timer(ok, ms); waiting.set(id, () => { noTimer(t); ok(); }); }); waiting.delete(id);
  }
}
const failed = (code, message) => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(message || code), { code }) });
async function once(url, { method, headers, body: sent, signal, ip, connectTimeout }) {
  if (signal?.aborted) throw signal.reason;
  const id = call('netOpen', { url, method, headers, ...(sent ? { body: toBase64(sent) } : {}), ...(ip ? { ip } : {}), ...(connectTimeout ? { connectTimeout } : {}) }); const stop = () => { try { call('netStop', { id }); } catch { /* over */ } wake(id); };
  signal?.addEventListener('abort', stop, { once: true });
  // First its head: { status, text, headers: [[name, value]…] }, or why there is none. Then the body, piece by piece.
  const done = () => signal?.removeEventListener('abort', stop);
  let first; try { first = await next(id, signal); } catch (e) { done(); stop(); throw e; }
  if (!first.head) { done(); throw failed(first.error || 'ECONNRESET', first.message || 'no answer'); } const said = first.head;
  const body = new ReadableStream({ pull: async (c) => { try { const r = await next(id, signal); if (r.data) { c.enqueue(fromBase64(r.data)); return; } done(); if (r.end) c.close(); else c.error(failed(r.error, r.message)); } catch (e) { done(); c.error(signal?.aborted ? signal.reason : failed('ECONNRESET', e.message)); } }, cancel: () => { done(); stop(); } });
  const h = new Headers(); for (const [k, v] of said.headers) if (!/^(content-encoding|content-length|transfer-encoding)$/i.test(k) || !said.unpacked) { try { h.append(k, v); } catch { /* not a header a page can hold */ } }
  return { status: said.status, text: said.text || '', headers: h, body };
}
export async function outside(input, init = {}) {
  const asked = typeof input === 'object' && 'url' in input ? input : null; let url = new URL(asked ? asked.url : String(input)); const signal = init.signal ?? asked?.signal; const follow = init.redirect || asked?.redirect || 'follow';
  let method = (init.method || asked?.method || 'GET').toUpperCase(); const headers = {}; new Headers(init.headers || asked?.headers || {}).forEach((v, k) => { headers[k] = v; });
  let body; if (init.body != null) { const x = new Response(init.body); if (!headers['content-type'] && x.headers.get('content-type')) headers['content-type'] = x.headers.get('content-type'); body = new Uint8Array(await x.arrayBuffer()); } else if (asked && method !== 'GET' && method !== 'HEAD') body = new Uint8Array(await asked.arrayBuffer());
  let redirected = false; let pinnedIp = init.ip;
  for (let i = 0; ; i++) {
    const r = await once(url.href, { method, headers, body, signal, ip: pinnedIp, connectTimeout: init.connectTimeout }); const to = r.headers.get('location');
    if (follow !== 'manual' && to && [301, 302, 303, 307, 308].includes(r.status)) {
      if (follow === 'error' || i >= 20) throw failed('ERR_REDIRECT', 'redirect count exceeded'); r.body?.cancel().catch(() => {}); const next = new URL(to, url);
      if (next.hostname !== url.hostname) pinnedIp = undefined;
      if (next.origin !== url.origin) for (const k of ['authorization', 'cookie', 'host', 'proxy-authorization']) delete headers[k]; if (r.status === 303 || (r.status < 303 && method === 'POST')) { if (method !== 'HEAD') method = 'GET'; body = undefined; delete headers['content-type']; delete headers['content-length']; } url = next; redirected = true; continue;
    }
    const out = new Response([101, 204, 205, 304].includes(r.status) || method === 'HEAD' ? null : r.body, { status: r.status < 200 ? 200 : r.status, statusText: r.text.replace(/[^\x20-\x7e]/g, ''), headers: r.headers });
    Object.defineProperties(out, { url: { value: url.href }, redirected: { value: redirected } }); return out;
  }
}
