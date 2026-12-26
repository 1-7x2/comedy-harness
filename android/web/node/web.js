// Requests to other addresses. A page may only ask its own address; Android may ask any (Net in Phone.java). The request
// goes to Android as a number, and its answer comes back from /__net/<number> as it arrives, so a reply streams.
import { call } from './phone.js';
import { toBase64 } from './buffer.js';
const own = globalThis.fetch.bind(globalThis);
const failed = (code, message) => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(message || code), { code }) });
async function once(url, { method, headers, body: sent, signal, ip, connectTimeout }) {
  if (signal?.aborted) throw signal.reason;
  const id = call('netOpen', { url, method, headers, ...(sent ? { body: toBase64(sent) } : {}), ...(ip ? { ip } : {}), ...(connectTimeout ? { connectTimeout } : {}) }); const stop = () => { try { call('netStop', { id }); } catch { /* over */ } };
  signal?.addEventListener('abort', stop, { once: true });
  let r; try { r = await own(`/__net/${id}`, { signal, cache: 'no-store' }); } catch (e) { if (signal?.aborted) throw signal.reason; throw failed('ECONNRESET', e.message); }
  // Four bytes with the length of the head, the head as JSON, then the body: { status, text, headers: [[name, value]…] }
  const from = r.body.getReader(); let got = new Uint8Array(0); let need = 4; let said = null;
  while (!said) { let x; try { x = await from.read(); } catch (e) { if (signal?.aborted) throw signal.reason; throw failed('ECONNRESET', e.message); } if (x.done) throw failed('ECONNRESET', 'no answer'); const more = new Uint8Array(got.length + x.value.length); more.set(got); more.set(x.value, got.length); got = more; if (need === 4 && got.length >= 4) need = 4 + new DataView(got.buffer).getUint32(0); if (need > 4 && got.length >= need) said = JSON.parse(new TextDecoder().decode(got.subarray(4, need))); }
  if (said.error) { signal?.removeEventListener('abort', stop); from.cancel().catch(() => {}); throw failed(said.error, said.message); }
  const rest = got.subarray(need); const body = new ReadableStream({ start: (c) => { if (rest.length) c.enqueue(rest); }, pull: async (c) => { try { const { done, value } = await from.read(); if (done) { signal?.removeEventListener('abort', stop); c.close(); } else c.enqueue(value); } catch (e) { c.error(signal?.aborted ? signal.reason : failed('ECONNRESET', e.message)); } }, cancel: () => { stop(); return from.cancel().catch(() => {}); } });
  const h = new Headers(); for (const [k, v] of said.headers) if (!/^(content-encoding|content-length|transfer-encoding)$/i.test(k) || !said.unpacked) { try { h.append(k, v); } catch { /* not a header a page can hold */ } }
  return { status: said.status, text: said.text || '', headers: h, body };
}
export async function outside(input, init = {}) {
  const asked = typeof input === 'object' && 'url' in input ? input : null; let url = new URL(asked ? asked.url : String(input)); const signal = init.signal ?? asked?.signal; const follow = init.redirect || asked?.redirect || 'follow';
  let method = (init.method || asked?.method || 'GET').toUpperCase(); const headers = {}; new Headers(init.headers || asked?.headers || {}).forEach((v, k) => { headers[k] = v; });
  let body; if (init.body != null) { const x = new Response(init.body); if (!headers['content-type'] && x.headers.get('content-type')) headers['content-type'] = x.headers.get('content-type'); body = new Uint8Array(await x.arrayBuffer()); } else if (asked && method !== 'GET' && method !== 'HEAD') body = new Uint8Array(await asked.arrayBuffer());
  let redirected = false;
  for (let i = 0; ; i++) {
    const r = await once(url.href, { method, headers, body, signal, ip: init.ip, connectTimeout: init.connectTimeout }); const to = r.headers.get('location');
    if (follow !== 'manual' && to && [301, 302, 303, 307, 308].includes(r.status)) {
      if (follow === 'error' || i >= 20) throw failed('ERR_REDIRECT', 'redirect count exceeded'); r.body?.cancel().catch(() => {}); const next = new URL(to, url);
      if (next.origin !== url.origin) for (const k of ['authorization', 'cookie', 'host', 'proxy-authorization']) delete headers[k]; if (r.status === 303 || (r.status < 303 && method === 'POST')) { if (method !== 'HEAD') method = 'GET'; body = undefined; delete headers['content-type']; delete headers['content-length']; } url = next; redirected = true; continue;
    }
    const out = new Response([101, 204, 205, 304].includes(r.status) || method === 'HEAD' ? null : r.body, { status: r.status < 200 ? 200 : r.status, statusText: r.text.replace(/[^\x20-\x7e]/g, ''), headers: r.headers });
    Object.defineProperties(out, { url: { value: url.href }, redirected: { value: redirected } }); return out;
  }
}
