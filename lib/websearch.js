// Web search (DuckDuckGo, Wikipedia, Fandom, and keyed search APIs) and Secure DNS (DNS over HTTPS) fallback,
// moved out of server.js.
import http from 'node:http';
import https from 'node:https';
import { keepRelevant, relevance } from '../public/textrules.js';
import { searchSearXNG, searchExa, searchKagi, searchPerplexity } from './searchproviders.js';

export const SEARCH_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
export const decodeEnt = (s) => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
export const cleanHtml = (s) => decodeEnt(String(s || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- web search (DuckDuckGo, then Wikipedia, then fan wikis)
// Every source's results are checked against the question (keepRelevant), so a page that only shares
// one word with it (asking about cute dogs, getting a cartoon called "2 Stupid Dogs") is dropped.
export async function httpText(url, timeout = 6000) {
  const r = await searchFetch(url, { headers: { 'user-agent': SEARCH_UA, 'accept-language': 'en-US,en;q=0.9' }, timeout });
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  return r.text;
}
// Some internet providers (and some countries) answer DNS for search engines and search APIs with the address of
// a block page, or with nothing, even when another DNS server is asked (the lookup is rewritten on the way). The
// connection then fails its certificate check (ERR_SSL...) or finds no such host, while the same site opens fine
// in a browser, because browsers use Secure DNS (DNS over HTTPS). This does what the browser does: look the address
// up over HTTPS, then connect to it with the normal certificate check for the real host name.
const DOH_SERVERS = ['https://1.1.1.1/dns-query', 'https://8.8.8.8/resolve', 'https://1.0.0.1/dns-query', 'https://8.8.4.4/resolve'];
const dohCache = new Map(); // host -> { ip, until }
export async function resolveSecure(host) {
  const hit = dohCache.get(host);
  if (hit && hit.until > Date.now()) return hit.ip;
  for (const doh of DOH_SERVERS) {
    try {
      const r = await fetch(`${doh}?name=${encodeURIComponent(host)}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000) });
      const ip = ((await r.json()).Answer || []).find((a) => a.type === 1 && /^\d+\.\d+\.\d+\.\d+$/.test(a.data))?.data;
      if (ip) { dohCache.set(host, { ip, until: Date.now() + 10 * 60 * 1000 }); return ip; }
    } catch { /* try the next resolver */ }
  }
  throw new Error(`Secure DNS could not find ${host}`);
}
// One request through Secure DNS: { status, text }.
export async function requestSecureDns(url, { method = 'GET', headers = {}, body, timeout = 8000 } = {}) {
  const u = new URL(url);
  const ip = await resolveSecure(u.hostname);
  return new Promise((resolve, reject) => {
    const req = https.request(u, {
      method,
      lookup: (_h, o, cb) => (o?.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)),
      headers: body != null ? { ...headers, 'content-length': Buffer.byteLength(body) } : headers, timeout,
    }, (res) => {
      let text = ''; res.setEncoding('utf8');
      res.on('data', (c) => { text += c; if (text.length > 3e6) req.destroy(new Error('response too large')); });
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
    if (body != null) req.write(body);
    req.end();
  });
}
// Every search request (DuckDuckGo, Wikipedia, fan wikis and the search APIs with the user's keys) goes straight
// first; when the connection itself fails the way a blocked lookup fails, it is sent again through Secure DNS, and
// that host goes through Secure DNS from then on (learned on the first failure, so later searches don't wait for it
// again). An answer from the server (a wrong key, a full quota) is never retried. Returns { status, text }.
const secureDnsHosts = new Set();
const BLOCKED_LOOKUP = /SSL|TLS|CERT|ENOTFOUND|EAI_|ECONNREFUSED|ECONNRESET|ALTNAME|ETIMEDOUT|CONNECT_TIMEOUT|ENETUNREACH|EHOSTUNREACH|TimeoutError|due to timeout/i;
export async function searchFetch(url, { method = 'GET', headers = {}, body, timeout = 8000 } = {}) {
  const host = new URL(url).hostname;
  if (!secureDnsHosts.has(host)) {
    try {
      const r = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(timeout) });
      return { status: r.status, text: await r.text() };
    } catch (e) {
      const why = `${e?.cause?.code || ''} ${e?.code || ''} ${e?.name || ''} ${e?.cause?.message || ''} ${e?.message || ''}`;
      if (!BLOCKED_LOOKUP.test(why)) throw e;
      secureDnsHosts.add(host);
    }
  }
  return requestSecureDns(url, { method, headers, body, timeout: Math.max(timeout, 8000) });
}
// web_fetch through Secure DNS (2026-12-09): the same answer fetch gives, as much of it as web_fetch reads (status,
// headers, text). Used when the provider's DNS sent a public page to a block page (a certificate for another name, no
// such host): the Browser tab does the same since that day (electron/browser.js SECURE_DNS_SERVERS).
export async function fetchSecureDns(u, { method = 'GET', headers = {}, body, timeout = 20000, max = 8e6 } = {}) {
  const ip = await resolveSecure(u.hostname);
  return new Promise((resolve, reject) => {
    const mod = u.protocol === 'http:' ? http : https;
    const req = mod.request(u, { method, headers: body != null ? { ...headers, 'content-length': Buffer.byteLength(body) } : headers, timeout, lookup: (_h, o, cb) => (o?.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)) }, (res) => {
      const chunks = []; let size = 0; let answered = false;
      const answer = (cut) => {
        if (answered) return; answered = true;
        const buf = Buffer.concat(chunks);
        resolve({ status: res.statusCode, body: null, cut, bytes: async () => buf, headers: { get: (k) => { const v = res.headers[String(k).toLowerCase()]; return Array.isArray(v) ? v.join(', ') : v ?? null; } }, text: async () => buf.toString('utf8') });
      };
      // More than the reader wants: it gets the first part, and the rest is not downloaded.
      res.on('data', (c) => { chunks.push(c); size += c.length; if (size > max) { answer(true); req.destroy(); } });
      res.on('end', () => answer(false));
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('timed out'), { name: 'TimeoutError' })));
    req.on('error', reject);
    if (body != null) req.write(body);
    req.end();
  });
}
// A name on the internet (not this PC, not the local network, not an address): only those are looked up again.
const publicHostName = (h) => /\.[a-z]{2,}$/i.test(String(h)) && !/(^|\.)(localhost|local|lan|home|internal|intranet|corp|test|invalid)$/i.test(String(h)) && !/^\d+(\.\d+){3}$|:/.test(String(h));
export async function pageFetch(u, init) {
  const host = u.hostname;
  const { timeout, max, ...plain } = init; const secure = { method: init.method, headers: init.headers, body: init.body, timeout, max };
  if (secureDnsHosts.has(host)) return fetchSecureDns(u, secure);
  try { return await fetch(u, plain); }
  catch (e) {
    const why = `${e?.cause?.code || ''} ${e?.code || ''} ${e?.cause?.message || ''} ${e?.message || ''}`;
    if (!publicHostName(host) || !/SSL|TLS|CERT|ENOTFOUND|EAI_|ALTNAME/i.test(why)) throw e;
    try { const r = await fetchSecureDns(u, secure); secureDnsHosts.add(host); return r; }
    catch { throw e; } // Secure DNS did not help either: the first error is the one to explain
  }
}
let ddgPausedUntil = 0;
export async function searchDuckDuckGo(q, max = 5) {
  if (Date.now() < ddgPausedUntil) throw new Error('paused after a robot check');
  const page = await httpText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, 5000);
  const out = [];
  if (/anomaly-modal|challenge-form/i.test(page)) {
    // DuckDuckGo thinks too many searches came from this connection. It is left alone for a while (the check is never
    // worked around), and the other sources answer in the meantime.
    ddgPausedUntil = Date.now() + 10 * 60 * 1000;
    throw new Error('DuckDuckGo asked for a robot check; pausing it for 10 minutes');
  }
  // Each result is a title link followed by its snippet; pair them by position, so the page's wrapper markup doesn't matter.
  const titles = [...page.matchAll(/<a\b[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*>([\s\S]*?)<\/a>/g)];
  titles.forEach((h, i) => {
    if (out.length >= max) return;
    const href = h[0].match(/href="([^"]+)"/)?.[1];
    const rest = page.slice(h.index + h[0].length, titles[i + 1]?.index ?? page.length);
    const s = rest.match(/class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/);
    if (!href || !s) return;
    let link = decodeEnt(href);
    const u = link.match(/uddg=([^&]+)/);
    if (u) link = decodeURIComponent(u[1]);
    if (link.startsWith('//')) link = `https:${link}`;
    if (/duckduckgo\.com\/y\.js|[?&]ad_domain=/.test(link)) return; // sponsored result
    out.push({ title: cleanHtml(h[1]), url: link, snippet: cleanHtml(s[1]).slice(0, 420), provider: 'DuckDuckGo' });
  });
  return out;
}
// Wikipedia's search matches loose keywords, so it is asked for more hits than needed and only the
// articles that are about the question (focus) are kept, best match first.
export async function searchWikipedia(q, max = 2, focus = q) {
  const data = JSON.parse(await httpText(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=${Math.max(max * 3, 6)}&srsearch=${encodeURIComponent(q)}`));
  const out = [];
  const ranked = (data.query?.search || []).filter((hit) => hit.title)
    .map((hit) => ({ hit, rel: relevance(`${hit.title} ${cleanHtml(hit.snippet)}`, focus, true) }))
    .filter((x) => x.rel.ok).sort((a, b) => b.rel.score - a.rel.score);
  const picks = ranked.slice(0, max + 2).map((x) => x.hit);
  if (!picks.length) return out;
  // One request for the intros of all candidates (Wikipedia rate-limits bursts of per-article requests).
  const intros = new Map();
  try {
    const ex = JSON.parse(await httpText(`https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exlimit=${picks.length}&format=json&titles=${encodeURIComponent(picks.map((h) => h.title).join('|'))}`));
    for (const pg of Object.values(ex.query?.pages || {})) if (pg.title && pg.extract) intros.set(pg.title, pg.extract.replace(/\s+/g, ' ').trim());
  } catch { /* fall back to the search snippets */ }
  for (const hit of picks) {
    if (out.length >= max) break;
    const intro = intros.get(hit.title);
    // The article itself has to be about the question: a passing mention deep in the text is not enough.
    if (intro && !relevance(`${hit.title} ${intro}`, focus, true).ok) continue;
    const extract = intro || cleanHtml(hit.snippet);
    if (extract) out.push({ title: `${hit.title} - Wikipedia`, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`, snippet: extract.slice(0, 1000), provider: 'Wikipedia' });
  }
  return out;
}
const FANDOM_STOP = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'on', 'for', 'info', 'information', 'about', 'what', 'is', 'tell', 'me', 'new', 'latest', 'name', 'list', 'names', 'all', 'some', 'top', 'best', 'who', 'which']);
export async function searchFandom(q, max = 2) {
  const words = (q.match(/[A-Za-z0-9]+/g) || []).filter((w, i, all) => !(FANDOM_STOP.has(w.toLowerCase()) || /^\d+$/.test(w)) || all.length < 2);
  const sub = (words[0] || '').toLowerCase();
  if (words.length < 2 || sub.length < 3 || FANDOM_STOP.has(sub)) return [];
  const rest = words.slice(1).filter((w) => !FANDOM_STOP.has(w.toLowerCase())).join(' ') || q;
  const base = `https://${sub}.fandom.com/api.php`;
  const data = JSON.parse(await httpText(`${base}?action=query&list=search&format=json&srlimit=${max}&srsearch=${encodeURIComponent(rest)}`));
  const out = [];
  for (const hit of (data.query?.search || []).slice(0, max)) {
    if (!hit.title) continue;
    let extract = '';
    try {
      const ex = JSON.parse(await httpText(`${base}?action=query&prop=extracts&exintro=1&explaintext=1&exchars=600&format=json&titles=${encodeURIComponent(hit.title)}`));
      for (const pg of Object.values(ex.query?.pages || {})) extract = pg.extract || extract;
    } catch { /* ignore */ }
    extract = extract.trim() || cleanHtml(hit.snippet);
    if (extract) out.push({ title: `${hit.title} - ${sub[0].toUpperCase()}${sub.slice(1)} Wiki`, url: `https://${sub}.fandom.com/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`, snippet: extract.replace(/\s+/g, ' ').slice(0, 520), provider: 'Fandom' });
  }
  return out;
}
// Optional keyed search APIs, used first when the user saved a key (DuckDuckGo is blocked on some networks).
// They go through searchFetch like DuckDuckGo, so a blocked lookup of the API's address falls back to Secure DNS.
export async function searchTavily(q, key, max) {
  const r = await searchFetch('https://api.tavily.com/search', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify({ query: q, max_results: max }), timeout: 12000 });
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  const j = JSON.parse(r.text);
  return (j.results || []).slice(0, max).map((x) => ({ title: cleanHtml(x.title), url: x.url, snippet: String(x.content || '').replace(/\s+/g, ' ').slice(0, 500), provider: 'Tavily' }));
}
export async function searchBrave(q, key, max) {
  const r = await searchFetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${max}`, { headers: { accept: 'application/json', 'x-subscription-token': key }, timeout: 8000 });
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  const j = JSON.parse(r.text);
  return (j.web?.results || []).slice(0, max).map((x) => ({ title: cleanHtml(x.title), url: x.url, snippet: cleanHtml(x.description).slice(0, 420), provider: 'Brave' }));
}
// Wikipedia's search wants keywords, not a chatty question.
const QUERY_FILLER = /\b(what|whats|what's|who|whom|which|when|where|why|how|is|are|was|were|do|does|did|can|could|would|should|will|the|a|an|of|to|for|in|on|at|me|my|you|your|i|it|its|please|tell|show|give|find|search|look|up|about|right now|currently|current|now|today|keep it short|briefly|quickly|ngl|tbh|fr|lol|lmao|imo|pls|plz)\b/gi;
const keywordQuery = (q) => q.replace(/(^|\s)\/[a-z]{1,5}(?=\s|$)/gi, ' ').replace(QUERY_FILLER, ' ').replace(/[^\p{L}\p{N}.+#\- ]/gu, ' ').replace(/\s+/g, ' ').trim() || q;
// An encyclopedia intro rarely holds the answer to "name the characters of X" or "when did X come out".
// When Wikipedia is the only source, the sections of the best article that match the kind of question
// (plot and characters, release, cast…) are added to its result, so the model has real names to answer from.
const WIKI_SECTIONS = [
  [/\b(characters?|cast|protagonists?|villains?|boss(?:es)?|npcs?|plot|story|lore|endings?|who is|who are)\b/i, /^(plot|synopsis|story|characters?|cast|cast and characters|setting|premise|summary|overview|voice cast|main|recurring)/i],
  [/\b(release|released|came out|comes? out|launch|when|platforms?|version|update|patch|dlc|sequel)\b/i, /^(release|development|development and release|history|post-release|updates?|downloadable content|sequel|legacy)/i],
  [/\b(members?|line-?up|founders?|band|albums?|songs?|tracks?)\b/i, /^(members?|band members|personnel|line-?up|discography|track listing|history)/i],
  [/\b(gameplay|mechanics|weapons?|items?|levels?|maps?|modes?)\b/i, /^(gameplay|mechanics|game modes?|weapons?|items?|levels?)/i],
];
export async function addWikiSections(wiki, q) {
  const want = WIKI_SECTIONS.filter(([ask]) => ask.test(q)).map(([, heading]) => heading);
  if (!want.length) return;
  const title = (r) => r.title.replace(/ - Wikipedia$/, '');
  const best = [...wiki].sort((a, b) => relevance(title(b), q, true).score - relevance(title(a), q, true).score)[0];
  const ex = JSON.parse(await httpText(`https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&format=json&titles=${encodeURIComponent(title(best))}`, 8000));
  const text = Object.values(ex.query?.pages || {})[0]?.extract || '';
  const parts = text.split(/\n(?===+ [^=\n]+ ==+\n?)/); // "== Plot ==" starts a section
  const picked = [];
  for (const part of parts) {
    const head = part.match(/^==+ ([^=\n]+?) ==+/)?.[1]?.trim();
    if (head && want.some((re) => re.test(head))) picked.push(part.replace(/^==+ ([^=\n]+?) ==+\s*/, `${head}: `).replace(/\n==+ ([^=\n]+?) ==+\s*/g, '\n$1: ').replace(/\s+/g, ' ').trim());
  }
  if (picked.length) best.snippet = `${best.snippet}\n${picked.join('\n').slice(0, 3500)}`;
}
export function createWebSearch({ getSettings }) {
  async function webSearch(query, max = 5) {
    const settings = getSettings();
    const q = String(query || '').trim();
    const results = []; const errors = {};
    if (!q || process.env.COMEDY_SEARCH_BROWSER_ONLY === '1') return { results, errors }; // (tests: only the built-in browser searches)
    const keys = settings.searchKeys || {};
    const engines = [
      ['SearXNG', settings.searxngUrl && ((x) => searchSearXNG(x, settings.searxngUrl, max, { fetch: searchFetch, clean: cleanHtml }))],
      ['Tavily', keys.tavily && ((x) => searchTavily(x, keys.tavily, max))],
      ['Brave', keys.brave && ((x) => searchBrave(x, keys.brave, max))],
      ['Exa', keys.exa && ((x) => searchExa(x, keys.exa, max, { fetch: searchFetch, clean: cleanHtml }))],
      ['Kagi', keys.kagi && ((x) => searchKagi(x, keys.kagi, max, { fetch: searchFetch, clean: cleanHtml }))],
      ['Perplexity', keys.perplexity && ((x) => searchPerplexity(x, keys.perplexity, max, { fetch: searchFetch }))],
      ['DuckDuckGo', (x) => searchDuckDuckGo(x, max)],
    ];
    for (const [name, run] of engines) {
      if (!run || results.length) continue;
      try { results.push(...keepRelevant(await run(q), q, 3)); } catch (e) { errors[name] = String(e.cause?.code || e.message).slice(0, 120); }
    }
    let wiki = [];
    if (results.length < max) { try { wiki = await searchWikipedia(keywordQuery(q), results.length ? 2 : 3, q); } catch (e) { errors.Wikipedia = String(e.message).slice(0, 120); } }
    const fiction = /video game|videogame|television series|tv series|web series|animated|anime|manga|franchise|fictional|film series|comic|visual novel|role-playing|webcomic|light novel|streamer|youtuber/i;
    if (results.length < max && wiki.some((w) => fiction.test(w.snippet))) { try { results.push(...keepRelevant(await searchFandom(keywordQuery(q), 2), q)); } catch (e) { errors.Fandom = String(e.message).slice(0, 120); } }
    if (wiki.length && !results.length) { try { await addWikiSections(wiki, q); } catch (e) { errors.WikipediaSections = String(e.message).slice(0, 120); } }
    results.push(...wiki);
    const seen = new Set();
    return { results: results.filter((r) => r.url && !seen.has(r.url) && seen.add(r.url)).slice(0, max + 1), errors };
  }
  return { webSearch };
}
