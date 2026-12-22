// http_request: one request with the AI's own method, headers and data, for trying out an API. What may be opened and how
// an answer is read is the same as for web_fetch (lib/webread.js).
import { openAddress, readAnswer } from '../webread.js';
import { clipEnds } from '../cmdoutput.js';

const METHODS = ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'];
const has = (h, name) => Object.keys(h).some((k) => k.toLowerCase() === name);
const NOT_YOURS = /^(host|content-length|transfer-encoding|connection|upgrade|proxy-.*)$/i;

// args -> { url, method, headers, body }
export function buildRequest(args = {}) {
  const raw = String(args.url || '').trim(); if (!raw) throw new Error('url is required');
  const local = /^(localhost|127\.|\[::1\])/i.test(raw); const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `${local ? 'http' : 'https'}://${raw}`); if (!/^https?:$/.test(u.protocol)) throw new Error('Only http(s) addresses work here.');
  if (args.query && typeof args.query === 'object') for (const [k, v] of Object.entries(args.query)) for (const x of Array.isArray(v) ? v : [v]) if (x !== undefined && x !== null) u.searchParams.append(k, String(x));
  const headers = {}; for (const [k, v] of Object.entries(args.headers && typeof args.headers === 'object' ? args.headers : {})) { if (!/^[\w!#$%&'*+.^`|~-]+$/.test(k)) throw new Error(`"${k}" is not a header name.`); if (!NOT_YOURS.test(k)) headers[k] = String(v).replace(/[\r\n]+/g, ' '); }
  let body; const give = (type, text) => { if (!has(headers, 'content-type')) headers['Content-Type'] = type; body = text; };
  const given = ['json', 'form', 'body'].filter((k) => args[k] !== undefined && args[k] !== null && args[k] !== ''); if (given.length > 1) throw new Error(`Send the data one way: ${given.join(' or ')}, not both.`);
  if (given[0] === 'json') { let j = args.json; if (typeof j === 'string') { try { j = JSON.parse(j); } catch (e) { throw new Error(`json is not valid JSON: ${e.message}`); } } give('application/json', JSON.stringify(j)); }
  else if (given[0] === 'form') { const p = new URLSearchParams(); for (const [k, v] of Object.entries(args.form)) for (const x of Array.isArray(v) ? v : [v]) p.append(k, String(x)); give('application/x-www-form-urlencoded', p.toString()); }
  else if (given[0] === 'body') { const t = typeof args.body === 'string' ? args.body : JSON.stringify(args.body); give(/^\s*[[{]/.test(t) ? 'application/json' : 'text/plain; charset=utf-8', t); }
  const method = String(args.method || (body === undefined ? 'GET' : 'POST')).toUpperCase(); if (!METHODS.includes(method)) throw new Error(`method "${args.method}" is not one of ${METHODS.join(', ')}.`);
  if (body !== undefined && ['GET', 'HEAD'].includes(method)) throw new Error(`A ${method} request has no body. Use POST, PUT or PATCH to send data, or query for what goes into the address.`);
  return { url: u.href, method, headers, body };
}
const WORDS = { 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict', 415: 'Unsupported Media Type', 422: 'Unprocessable Content', 429: 'Too Many Requests', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout' };
const SHOWN = /^(content-type|location|etag|last-modified|cache-control|retry-after|allow|www-authenticate|link|x-(ratelimit|request-id).*|ratelimit.*|access-control-allow-(origin|methods|headers))$/i;

export async function httpRequest(args, { blocked, signal, userAgent, keep, fetch } = {}) {
  const q = buildRequest(args); if (!has(q.headers, 'user-agent')) q.headers['User-Agent'] = userAgent || 'ComedyHarness'; if (!has(q.headers, 'accept')) q.headers.Accept = '*/*';
  const timeout = Math.min(300, Math.max(1, Number(args.timeout_seconds) || 30)) * 1000; const t0 = Date.now();
  const r = await openAddress(q.url, { blocked, request: q, signal, timeout, ...(fetch ? { fetch } : {}) }); const ms = Date.now() - t0;
  const list = []; r.headers.forEach?.((v, k) => { if (args.all_headers ? !/^set-cookie$/i.test(k) : SHOWN.test(k)) list.push(`${k}: ${v}`); });
  const top = `HTTP ${r.status}${WORDS[r.status] ? ` ${WORDS[r.status]}` : ''} (${q.method} ${r.url}, ${ms} ms, ${r.buf.length.toLocaleString('en-US')} bytes)\n${list.join('\n')}`;
  if (!r.buf.length) return `${top}\n\n(no body)`;
  const got = await readAnswer(r); if (got.kind === 'document') return `${top}\n\n${got.name}${got.head ? ` (${got.head})` : ''}\n${got.text}`; if (got.kind === 'other') return `${top}\n\n${got.note}${await keep?.(got, r) || ''}`;
  let text = got.text; if (/json/i.test(r.type) || /^\s*[[{]/.test(text)) { try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* as it came */ } }
  return `${top}\n\n${clipEnds(text, 40000, 0.8)}${r.cut ? '\n…(the answer goes on; only this much was downloaded)' : ''}`;
}
