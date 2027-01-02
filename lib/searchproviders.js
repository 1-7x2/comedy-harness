// More web_search providers (Step 30.3): SearXNG (a self-hosted metasearch instance the user runs, base URL in
// Settings: searxngUrl), Exa, Kagi and Perplexity (keys in settings.searchKeys, sealed at rest like Tavily/Brave).
// Each one is handed the server's searchFetch ({ status, text }) and cleanHtml, so a blocked lookup falls back to
// Secure DNS and results are cleaned exactly like the existing providers'. Nothing here decides policy: the caller
// (server.js webSearch) already runs under the Internet policy and the provider order/fallback it always had.

import { dated } from './pagedate.js';
import { withSites } from './searchsources.js';

const asJson = (r) => {
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  return JSON.parse(r.text);
};
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// n: only these websites, not older than, only news (public/searchnarrow.js)
const hosts = (list) => list.map((s) => s.split('/')[0]); const back = (days) => new Date(Date.now() - days * 864e5).toISOString();

// SearXNG answers JSON at <base>/search?q=…&format=json (the instance must have the json format enabled).
// The base URL may be written with or without its /search path and trailing slash.
export function searxngSearchUrl(baseUrl, q) {
  let base = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!/\/search$/i.test(base)) base += '/search';
  return `${base}?q=${encodeURIComponent(q)}&format=json`;
}
export async function searchSearXNG(q, baseUrl, max, { fetch, clean }, n = null) {
  const j = asJson(await fetch(`${searxngSearchUrl(baseUrl, n ? withSites(q, n) : q)}${n?.since ? `&time_range=${n.since}` : ''}${n?.news ? '&categories=news' : ''}`, { headers: { accept: 'application/json' }, timeout: 8000 }));
  return (j.results || []).filter((x) => x && x.url).slice(0, max).map((x) => dated({ title: clean(x.title || x.url), url: x.url, snippet: clean(x.content || '').slice(0, 420), provider: 'SearXNG' }, x.publishedDate));
}

// Exa: POST /search with the key in x-api-key; contents.text asks for a short page extract as the snippet.
// base overrides the API address (tests use a local mock server).
export async function searchExa(q, key, max, { fetch, clean, base = 'https://api.exa.ai' }, n = null) {
  const only = n ? { ...(n.sites.length ? { includeDomains: hosts(n.sites) } : {}), ...(n.not.length ? { excludeDomains: hosts(n.not) } : {}), ...(n.days ? { startPublishedDate: back(n.days) } : {}), ...(n.news ? { category: 'news' } : {}) } : {};
  const j = asJson(await fetch(`${base.replace(/\/+$/, '')}/search`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key }, body: JSON.stringify({ query: q, numResults: max, contents: { text: { maxCharacters: 500 } }, ...only }), timeout: 12000 }));
  return (j.results || []).filter((x) => x && x.url).slice(0, max).map((x) => dated({ title: clean(x.title || x.url), url: x.url, snippet: flat(x.text || x.summary || '').slice(0, 500), provider: 'Exa' }, x.publishedDate));
}

// Kagi Search API v0: a Bot token in Authorization; data holds typed entries (t: 0 is a web result).
export async function searchKagi(q, key, max, { fetch, clean, base = 'https://kagi.com' }, n = null) {
  const j = asJson(await fetch(`${base.replace(/\/+$/, '')}/api/v0/search?q=${encodeURIComponent(n ? `${withSites(q, n)}${n.days ? ` after:${back(n.days).slice(0, 10)}` : ''}` : q)}&limit=${max}`, { headers: { accept: 'application/json', authorization: `Bot ${key}` }, timeout: 10000 }));
  return (j.data || []).filter((x) => x && x.u && (x.t === undefined || x.t === 0)).slice(0, max).map((x) => dated({ title: clean(x.ti || x.title || x.u), url: x.u, snippet: clean(x.s || x.snippet || '').slice(0, 420), provider: 'Kagi' }, x.published));
}

// Perplexity answers with prose plus citations (sonar model): each cited page becomes a result carrying the answer
// as its snippet; with no citations the answer itself is the one result.
export async function searchPerplexity(q, key, max, { fetch, base = 'https://api.perplexity.ai' }, n = null) {
  const only = n ? { ...(n.sites.length || n.not.length ? { search_domain_filter: [...hosts(n.sites), ...hosts(n.not).map((h) => `-${h}`)] } : {}), ...(n.since ? { search_recency_filter: n.since } : {}) } : {};
  const j = asJson(await fetch(`${base.replace(/\/+$/, '')}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify({ ...only, model: 'sonar', messages: [{ role: 'system', content: 'Answer with the key facts, briefly. Be precise and concise.' }, { role: 'user', content: q }], max_tokens: 400 }), timeout: 20000 }));
  const text = flat(j.choices?.[0]?.message?.content || '');
  const cites = (j.citations || []).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
  if (!text && !cites.length) return [];
  const out = cites.slice(0, max).map((url) => ({ title: url, url, snippet: text.slice(0, 500), provider: 'Perplexity' }));
  if (!out.length) out.push({ title: 'Perplexity answer', url: 'https://www.perplexity.ai', snippet: text.slice(0, 500), provider: 'Perplexity' });
  return out;
}
