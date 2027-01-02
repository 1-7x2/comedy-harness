// What an http address answers, for web_fetch and http_request: redirects one at a time (a page cannot send the AI to an
// address it never opens), a limit on how much is downloaded, the page's own alphabet, and documents read like a file.
import path from 'node:path';
import { pageFetch } from './websearch.js';
import { decodeText } from './textfile.js';
import { isDocument, readDocumentText } from './docread.js';
import { notText, pictureKind, isDatabase } from './filekind.js';

export const MAX_DOWNLOAD = 25e6; // a PDF or an Office file; text is cut long before that by the answer's own limit
const mb = (n) => `${Math.round(n / 1e6)} MB`;
const OFFICE = [['wordprocessingml.document', 'docx'], ['spreadsheetml.sheet', 'xlsx'], ['presentationml.presentation', 'pptx'], ['opendocument.text', 'odt'], ['opendocument.spreadsheet', 'ods'], ['opendocument.presentation', 'odp']];

// Turn Node's bare "fetch failed" into something the model (and the user) can act on.
export function connectError(e, u) {
  const code = String(e?.cause?.code || e?.code || '');
  if (/ENOTFOUND|EAI_AGAIN|EAI_NONAME/.test(code)) return new Error(`${u.hostname} does not exist or can't be found (DNS lookup failed). The link may be mistyped, or the site isn't real.`);
  if (/ECONNREFUSED/.test(code)) return new Error(`${u.hostname} refused the connection.`);
  if (e?.name === 'TimeoutError' || /ETIMEDOUT|CONNECT_TIMEOUT/.test(code)) return new Error(`${u.hostname} took too long to answer (timed out).`);
  if (/CERT|SSL|TLS/i.test(code)) return new Error(`${u.hostname} has a broken or untrusted HTTPS certificate (${code}).`);
  return new Error(`Could not open ${u.href}: ${e?.cause?.message || e?.message}`);
}

// keep: the answer comes back unread, as { response, stop } (a download goes straight into a file: lib/tools/download.js).
// opts: blocked(url) -> why it is not opened or ''; request: { method, headers, body }; timeout: how long it may be
// silent; fetch: a stand-in. -> { url, status, type, headers, buf, cut (stopped at the limit), stream, redirected }
export async function openAddress(address, { blocked = () => '', request = {}, signal, timeout = 20000, max = MAX_DOWNLOAD, fetch = pageFetch, keep = false } = {}) {
  let u = new URL(address); let { method = 'GET', headers = {}, body } = request;
  const stop = new AbortController(); let timer = null;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(Object.assign(new Error('timed out'), { name: 'TimeoutError' })), timeout); };
  const onStop = () => stop.abort(signal.reason); signal?.addEventListener('abort', onStop, { once: true }); if (signal?.aborted) onStop();
  try {
    let r; let hops = 0;
    for (;; hops++) {
      const why = blocked(u.href); if (why) throw Object.assign(new Error(why), { blocked: true });
      alive();
      r = await fetch(u, { method, headers, body, signal: stop.signal, redirect: 'manual', timeout, max });
      const loc = [301, 302, 303, 307, 308].includes(r.status) && r.headers.get('location');
      if (!loc || hops >= 8) break;
      const next = new URL(loc, u);
      if (!/^https?:$/.test(next.protocol)) throw Object.assign(new Error(`The page redirected to ${next.protocol} address, which is not opened.`), { blocked: true });
      try { await r.body?.cancel(); } catch { /* read already */ }
      // As browsers do it: after 303 (and 301/302 for a POST) the next request is a plain GET. A key is never sent on to another site.
      if (r.status === 303 ? method !== 'HEAD' : r.status < 303 && method === 'POST') { method = 'GET'; body = undefined; headers = without(headers, /^content-/i); }
      if (next.origin !== u.origin) headers = without(headers, /^(authorization|cookie|proxy-authorization|x-.*(key|token|secret).*|api-?key)$/i);
      u = next;
    }
    const type = r.headers.get('content-type') || ''; if (keep) return { url: u.href, status: r.status, type, headers: r.headers, response: r, stop, redirected: hops > 0 };
    const stream = type.includes('text/event-stream');
    const { buf, cut } = await bytesOf(r, { max, first: stream, alive });
    return { url: u.href, status: r.status, type, headers: r.headers, buf, cut, stream, redirected: hops > 0 };
  } catch (e) {
    if (e.blocked || signal?.aborted) throw e;
    throw connectError(stop.signal.aborted && stop.signal.reason?.name === 'TimeoutError' ? stop.signal.reason : e, u);
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', onStop); }
}
const without = (headers, re) => Object.fromEntries(Object.entries(headers).filter(([k]) => !re.test(k)));
// first: an event stream stays open for as long as the server lives, so only its first piece is read.
async function bytesOf(r, { max, first, alive }) {
  if (typeof r.bytes === 'function' && !r.body) { const buf = Buffer.from(await r.bytes()); return { buf: buf.subarray(0, max), cut: buf.length > max || !!r.cut }; }
  if (!r.body) return { buf: Buffer.alloc(0), cut: false };
  const reader = r.body.getReader(); const list = []; let size = 0; let cut = false;
  try {
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      alive(); list.push(Buffer.from(value)); size += value.length;
      if (first) break; if (size > max) { cut = true; break; }
    }
  } finally { try { await reader.cancel(); } catch { /* closed */ } }
  return { buf: Buffer.concat(list).subarray(0, max), cut };
}

// The text in the alphabet the page says it uses: its byte order mark, its header, its <meta>, and only then a guess.
export function pageText(buf, type = '') {
  if ((buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) || (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff)) return decodeText(buf)?.text ?? null;
  const top = buf.subarray(0, 4096).toString('latin1');
  const said = /charset\s*=\s*["']?\s*([\w.:-]+)/i.exec(type)?.[1] || /<meta[^>]+charset\s*=\s*["']?\s*([\w.:-]+)/i.exec(top)?.[1] || /^\s*<\?xml[^>]+encoding\s*=\s*["']([\w.:-]+)/i.exec(top)?.[1];
  const loose = decodeText(buf);
  if (said && !/^(utf-?8|utf-?16.*)$/i.test(said)) { try { return new TextDecoder(said).decode(buf); } catch { /* no such alphabet */ } }
  return loose ? loose.text : null; // a page that says UTF-8 and isn't gets the guess
}

export const fileNameOf = (url, type, headers) => nameOf(url, type, headers);
const nameOf = (url, type, headers) => {
  const cd = headers?.get?.('content-disposition') || ''; const given = /filename\*\s*=\s*[\w-]*'[^']*'([^;]+)/i.exec(cd)?.[1] || /filename\s*=\s*"?([^";]+)/i.exec(cd)?.[1];
  let base = given || path.posix.basename(new URL(url).pathname) || 'file'; try { base = decodeURIComponent(base); } catch { /* as it is */ }
  return base.replace(/[\\/\r\n]/g, '_').trim() || 'file';
};
// What was downloaded, sorted: { kind: 'text', text } | { kind: 'document', name, head, text } | { kind: 'other', name,
// note, keep } (keep: a tool can do something with it once it is a file)
export async function readAnswer(a, { pages, sheet, offset, limit, scan, max = 38_000 } = {}) {
  let name = nameOf(a.url, a.type, a.headers); const { buf } = a;
  const ext = buf.subarray(0, 5).toString('latin1') === '%PDF-' ? 'pdf' : buf[0] === 0x50 && buf[1] === 0x4b ? (OFFICE.find(([t]) => a.type.includes(t))?.[1] || (isDocument(name) ? path.extname(name).slice(1).toLowerCase() : '')) : '';
  if (ext) {
    if (path.extname(name).slice(1).toLowerCase() !== ext) name = `${name}.${ext}`;
    if (a.cut) return { kind: 'other', name, note: `${name} is bigger than ${mb(buf.length)}, the most that is downloaded to be read. Tell the user, or download it with run_command (it asks first) and read the file.` };
    const d = await readDocumentText(name, buf, { pages, sheet, offset, limit, max, ...(scan ? { scan } : {}) });
    return { kind: 'document', name, head: d.head, text: d.text };
  }
  const binary = pictureKind(buf) || isDatabase(buf) || (/^(image|audio|video|font)\//i.test(a.type) && !/svg/i.test(a.type)) || /octet-stream|zip|x-(7z|rar|tar|msdownload)/i.test(a.type) && pageText(buf, a.type) === null;
  const text = binary ? null : pageText(buf, a.type);
  if (text === null) {
    const keep = (!!pictureKind(buf) || isDatabase(buf)) && !a.cut && !(a.status >= 400);
    return { kind: 'other', name, keep, note: `${notText(name, buf, buf.length, { remote: !keep })}${a.cut ? ` Only the first ${mb(buf.length)} were downloaded.` : ''}` };
  }
  return { kind: 'text', text };
}
