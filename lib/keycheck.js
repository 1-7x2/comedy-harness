// Before an API key is saved: does the provider take it? Used by Settings → Models & Keys (/api/llm/key-check) and by
// `comedy keys add`. Nothing is generated and nothing is spent: it asks for the provider's model list, and sends an empty
// chat request beside it, because some providers show their list to anybody. A wrong key is refused before the empty
// request is looked at; with a right one the provider only says that the model is missing.
//   -> { state: 'ok' | 'refused' | 'shape' | 'unknown', error }
// 'unknown': nobody could say (no internet, the provider is down, an address that isn't filled in yet). That is no reason
// to throw a key away, so it is saved then, and the app says that it wasn't checked.

// What no provider's key looks like: nothing, spaces or line breaks in it, letters a request header can't carry, a few
// letters only. A server of your own (keyOptional) can have a short one.
export function keyShape(key, { short = false } = {}) {
  const k = String(key ?? '').trim();
  if (!k) return 'empty';
  if (/\s/.test(k)) return 'spaces';
  if (!/^[\x21-\x7e]+$/.test(k)) return 'letters';
  return !short && k.length < 8 ? 'short' : '';
}

const ABOUT_KEY = /api[ _-]?key|access[ _-]?(key|token)|\btoken\b|credential|unauthori[sz]ed|authenticat/i;
const WRONG = /invalid|incorrect|not valid|wrong|malformed|expired|revoked|not found|unauthori[sz]ed|fail/i;
// The key is right, but something else is in the way: its rights, the country, the bill.
const OTHER = /scope|permission|region|country|territor|quota|billing|balance|\bcredits?\b|rate limit|access to model|access model/i;
export function refusesKey(status, text = '') {
  const t = String(text).slice(0, 4000);
  if (OTHER.test(t)) return false;
  if (status === 401) return true;
  return (status === 400 || status === 403) && /^\s*[[{]/.test(t) && ABOUT_KEY.test(t) && WRONG.test(t); // (some say it with 400; a web page is a firewall's answer)
}

export async function checkKey({ p, key = '', base, headers, netError = (e) => e.message, fetchImpl = fetch, timeout = 8000 }) {
  const wrong = key || !p.keyOptional ? keyShape(key, { short: !!p.keyOptional }) : '';
  if (wrong) return { state: 'shape', error: wrong };
  if (!/^https?:\/\//i.test(base) || /\{[A-Z_]+\}/.test(base)) return { state: 'unknown', error: 'address' };
  const root = p.wire === 'anthropic' ? `${base.replace(/\/v1$/, '')}/v1` : base;
  const asks = [];
  if (p.discover !== false) asks.push([`${root}/models`, { method: 'GET' }]);
  if (!p.keyOptional) asks.push([`${root}${p.wire === 'anthropic' ? '/messages' : p.wire === 'responses' ? '/responses' : '/chat/completions'}`, { method: 'POST', body: '{}' }]);
  const said = await Promise.all(asks.map(async ([url, init]) => {
    try {
      const r = await fetchImpl(url, { ...init, headers, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
      return { status: r.status, text: await r.text().catch(() => '') };
    } catch (e) { return { status: 0, error: netError(e, url) }; }
  }));
  if (said.some((x) => refusesKey(x.status, x.text))) return { state: 'refused', error: '' };
  if (said.some((x) => (x.status >= 200 && x.status < 300) || x.status === 400 || x.status === 422)) return { state: 'ok', error: '' };
  return { state: 'unknown', error: said.find((x) => x.error)?.error || `HTTP ${said[0]?.status || 0}` };
}
