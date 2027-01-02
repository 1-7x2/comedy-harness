// Web search: the user's own search service or key when there is one, else the search that runs on this PC
// (lib/localsearch.js), with Wikipedia and fan wikis beside it; and the way around a blocked lookup (Secure DNS, DNS over
// HTTPS) that every request of it takes.
import http from 'node:http';
import https from 'node:https';
import { keepRelevant, relevance } from '../public/textrules.js';
import { detectLang } from '../public/plugins/lang.js';
import { normalizeWebResults, resultsToBring } from '../public/searchlimits.js';
import { nearSearch } from '../public/searchwords.js';
import { fitsIn, isNarrow, narrowOf } from '../public/searchnarrow.js';
import { searchSearXNG, searchExa, searchKagi, searchPerplexity } from './searchproviders.js';
import { createLocalSearch, createPageReader, pageKey } from './localsearch.js';
import { SOURCES, wikiLang, withSites } from './searchsources.js';
import { dated } from './pagedate.js';
import { cleanHtml, decodeEnt } from './searchtext.js';
import { createExactPlaces } from './exactplaces.js';

export { cleanHtml, decodeEnt };

export const SEARCH_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ---------------------------------------------------------------- Wikipedia, fan wikis and the services with a key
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
// A name on the internet (not this PC, not the local network, not an address): only those are looked up again.
const publicHostName = (h) => /\.[a-z]{2,}$/i.test(String(h)) && !/(^|\.)(localhost|local|lan|home|internal|intranet|corp|test|invalid)$/i.test(String(h)) && !/^\d+(\.\d+){3}$|:/.test(String(h));
// One request through Secure DNS: { status, text }.
export async function requestSecureDns(url, { method = 'GET', headers = {}, body, timeout = 8000, signal } = {}) {
  const u = new URL(url);
  const ip = await resolveSecure(u.hostname);
  return new Promise((resolve, reject) => {
    const mod = u.protocol === 'http:' ? http : https;
    const req = mod.request(u, {
      method, signal,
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
// again). An answer from the server (a wrong key, a full quota) is never retried. signal: the search is over, or was
// stopped. Returns { status, text }.
const secureDnsHosts = new Set();
const BLOCKED_LOOKUP = /SSL|TLS|CERT|ENOTFOUND|EAI_|ECONNREFUSED|ECONNRESET|ALTNAME|ETIMEDOUT|CONNECT_TIMEOUT|ENETUNREACH|EHOSTUNREACH|TimeoutError|due to timeout/i;
export async function searchFetch(url, { method = 'GET', headers = {}, body, timeout = 8000, signal } = {}) {
  const u = new URL(url);
  const host = u.hostname;
  const canDoh = u.protocol === 'https:' && publicHostName(host);
  if (!canDoh || !secureDnsHosts.has(host)) {
    try {
      const r = await fetch(url, { method, headers, body, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout) });
      return { status: r.status, text: await r.text() };
    } catch (e) {
      if (signal?.aborted || !canDoh) throw e;
      const why = `${e?.cause?.code || ''} ${e?.code || ''} ${e?.name || ''} ${e?.cause?.message || ''} ${e?.message || ''}`;
      if (!BLOCKED_LOOKUP.test(why)) throw e;
      secureDnsHosts.add(host);
    }
  }
  // (that way closed, as in many companies' networks: the next one goes straight again. After one lost Wi-Fi nothing was found until a restart.)
  return requestSecureDns(url, { method, headers, body, timeout: Math.max(timeout, 8000), signal }).catch((e) => { if (!signal?.aborted) secureDnsHosts.delete(host); throw e; });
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
export async function pageFetch(u, init) {
  const host = u.hostname;
  const { timeout, max, ...plain } = init; const secure = { method: init.method, headers: init.headers, body: init.body, timeout, max };
  if (secureDnsHosts.has(host)) { try { return await fetchSecureDns(u, secure); } catch (e) { secureDnsHosts.delete(host); if (e?.name === 'TimeoutError') throw e; } }
  try { return await fetch(u, plain); }
  catch (e) {
    const why = `${e?.cause?.code || ''} ${e?.code || ''} ${e?.cause?.message || ''} ${e?.message || ''}`;
    if (!publicHostName(host) || !/SSL|TLS|CERT|ENOTFOUND|EAI_|ALTNAME/i.test(why)) throw e;
    try { const r = await fetchSecureDns(u, secure); secureDnsHosts.add(host); return r; }
    catch { throw e; } // Secure DNS did not help either: the first error is the one to explain
  }
}
// Wikipedia's search matches loose keywords, so it is asked for more hits than needed and only the
// articles that are about the question (focus) are kept, best match first. lang: the language of the question.
export async function searchWikipedia(q, max = 2, focus = q, lang = 'en') {
  const site = `https://${wikiLang(lang)}.wikipedia.org`;
  const data = JSON.parse(await httpText(`${site}/w/api.php?action=query&list=search&format=json&srlimit=${Math.max(max * 3, 6)}&srsearch=${encodeURIComponent(q)}`));
  const out = [];
  const ranked = (data.query?.search || []).filter((hit) => hit.title)
    .map((hit) => ({ hit, rel: relevance(`${hit.title} ${cleanHtml(hit.snippet)}`, focus, true) }))
    .filter((x) => x.rel.ok).sort((a, b) => b.rel.score - a.rel.score);
  const picks = ranked.slice(0, max + 2).map((x) => x.hit);
  if (!picks.length) return out;
  // One request for the intros of all candidates (Wikipedia rate-limits bursts of per-article requests).
  const intros = new Map();
  try {
    const ex = JSON.parse(await httpText(`${site}/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exlimit=${picks.length}&format=json&titles=${encodeURIComponent(picks.map((h) => h.title).join('|'))}`));
    for (const pg of Object.values(ex.query?.pages || {})) if (pg.title && pg.extract) intros.set(pg.title, pg.extract.replace(/\s+/g, ' ').trim());
  } catch { /* fall back to the search snippets */ }
  for (const hit of picks) {
    if (out.length >= max) break;
    const intro = intros.get(hit.title);
    // The article itself has to be about the question: a passing mention deep in the text is not enough.
    if (intro && !relevance(`${hit.title} ${intro}`, focus, true).ok) continue;
    const extract = intro || cleanHtml(hit.snippet);
    if (extract) out.push({ title: `${hit.title} - Wikipedia`, url: `${site}/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`, snippet: extract.slice(0, 1000), provider: 'Wikipedia' });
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
// n: only these websites, not older than, only news (public/searchnarrow.js). Each service has its own words for it.
export async function searchTavily(q, key, max, n = {}) {
  const only = { ...(n.sites?.length ? { include_domains: n.sites.map((s) => s.split('/')[0]) } : {}), ...(n.not?.length ? { exclude_domains: n.not.map((s) => s.split('/')[0]) } : {}), ...(n.since ? { time_range: n.since } : {}), ...(n.news ? { topic: 'news' } : {}) };
  const r = await searchFetch('https://api.tavily.com/search', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify({ query: q, max_results: Math.min(max, 20), ...only }), timeout: 12000 });
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  const j = JSON.parse(r.text);
  return (j.results || []).slice(0, max).map((x) => dated({ title: cleanHtml(x.title), url: x.url, snippet: String(x.content || '').replace(/\s+/g, ' ').slice(0, 500), provider: 'Tavily' }, x.published_date));
}
export async function searchBrave(q, key, max, n = {}) {
  const r = await searchFetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(withSites(q, n))}&count=${Math.min(max, 20)}${n.since ? `&freshness=p${n.since[0]}` : ''}${n.news ? '&result_filter=web,news' : ''}`, { headers: { accept: 'application/json', 'x-subscription-token': key }, timeout: 8000 });
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  const j = JSON.parse(r.text);
  return [...(n.news ? j.news?.results || [] : []), ...(j.web?.results || [])].slice(0, max).map((x) => dated({ title: cleanHtml(x.title), url: x.url, snippet: cleanHtml(x.description).slice(0, 420), provider: 'Brave' }, x.page_age));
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
// ---------------------------------------------------------------- one search
const FICTION = /video game|videogame|television series|tv series|web series|animated|anime|manga|franchise|fictional|film series|comic|visual novel|role-playing|webcomic|light novel|streamer|youtuber/i;
const KEEP_MS = 10 * 60_000; // the same question again: the same results, without asking anybody

// open(url, mayRead) -> a page's HTML (server.js openForSearch). COMEDY_SEARCH_SOURCES (tests): "off", or the address of
// a stand-in that answers for every search engine and every page.
export function createWebSearch({ getSettings, open = async () => '' }) {
  const test = process.env.COMEDY_SEARCH_SOURCES || ''; const stand = /^https?:/.test(test) ? test.replace(/\/+$/, '') : '';
  const ask = stand ? (url, o) => searchFetch(`${stand}/?for=${encodeURIComponent(url)}`, o) : searchFetch;
  const local = createLocalSearch({ fetch: ask, sources: test === 'off' ? [] : SOURCES, headers: { 'user-agent': SEARCH_UA } });
  const openPage = stand ? async (url) => (await ask(url)).text : open; const everyPage = createPageReader({ open: (url) => openPage(url) });
  const exactly = createExactPlaces({ fetch: ask });
  const kept = new Map(); // question, count and language -> { at, answer }
  const answers = new Map(); // chat/turn -> { pages: the web results it has, held: how many running searches may still add }
  function spent(turn) {
    if (!turn) return { pages: new Set(), held: 0, rounds: [], found: new Map() };
    if (!answers.has(turn)) { answers.set(turn, { pages: new Set(), held: 0, rounds: [], found: new Map() }); while (answers.size > 200) answers.delete(answers.keys().next().value); }
    return answers.get(turn);
  }

  // The user's own search service first (SearXNG, or one with a key), in this order; the first that finds something.
  async function withKeys(q, want, settings, errors, n) {
    const keys = settings.searchKeys || {}; const tools = { fetch: searchFetch, clean: cleanHtml };
    const services = [
      ['SearXNG', settings.searxngUrl && (() => searchSearXNG(q, settings.searxngUrl, want, tools, n))],
      ['Tavily', keys.tavily && (() => searchTavily(q, keys.tavily, want, n))],
      ['Brave', keys.brave && (() => searchBrave(q, keys.brave, want, n))],
      ['Exa', keys.exa && (() => searchExa(q, keys.exa, Math.min(want, 100), tools, n))],
      ['Kagi', keys.kagi && (() => searchKagi(q, keys.kagi, want, tools, n))],
      ['Perplexity', keys.perplexity && (() => searchPerplexity(q, keys.perplexity, want, tools, n))],
    ];
    for (const [name, run] of services) {
      if (!run) continue;
      try { const all = (await run()).filter((x) => fitsIn(x, n)); const list = n?.sites?.length ? all : keepRelevant(all, q, 3); if (list.length) return list; } catch (e) { errors[name] = String(e.cause?.code || e.message).slice(0, 120); }
    }
    return [];
  }

  // want results for one question -> { results: [{ title, url, snippet, provider }], errors, from: [names], ms }
  // nth: which of several searches of one call this is (the encyclopedia is asked once, with the first).
  // narrow: only these websites, not older than, only news (public/searchnarrow.js): then the encyclopedia and the exact places stay out.
  async function find(q, want, { signal, mayRead: allowed, nth = 0, narrow = null } = {}) {
    const only = isNarrow(narrow) ? narrow : null;
    // (with a list of allowed sites, a page may not lead to another one either: read apart from the pages kept for everybody)
    const mayRead = allowed || (() => true); const pages = allowed ? createPageReader({ open: (url) => openPage(url, allowed) }) : everyPage;
    const settings = getSettings(); const errors = {}; const began = performance.now(); const lang = detectLang(q); const offline = test === 'off' || stand;
    // A version is known exactly in one place (lib/exactplaces.js): its answer stands first.
    const known = test === 'off' || only ? Promise.resolve(null) : exactly(q, { signal, mayRead: allowed }).catch(() => null);
    const results = await withKeys(q, want, settings, errors, only); const sure = results.length ? await known : null; if (sure) results.unshift(sure); const from = new Set(results.map((r) => r.provider));
    const has = new Set(results.map((r) => pageKey(r.url))); const add = (r) => { const k = pageKey(r.url); if (!k || has.has(k)) return false; has.add(k); from.add(r.provider); return true; };
    if (results.length < want) {
      // Wikipedia is asked at the same time as the search engines, and not waited for much longer than them. The best pages
      // so far are opened while the last lists come in.
      const read = (x) => mayRead(x.url); const opened = new Set();
      const asking = offline || nth || only ? [] : searchWikipedia(keywordQuery(q), want < 5 ? 1 : 2, q, lang).catch((e) => { errors.Wikipedia = String(e.message).slice(0, 120); return []; });
      const found = await local.search(q, { want, lang: settings.language, signal, narrow: only, onList: (list) => { for (const x of list.filter(read).slice(0, 4)) if (opened.size < 8 && !opened.has(x.url)) { opened.add(x.url); pages.start(x.url); } } });
      const wiki = await (found.results.length < want ? asking : Promise.race([asking, new Promise((done) => { setTimeout(done, 120, []); })]));
      Object.assign(errors, found.errors); const list = found.results;
      for (const w of wiki) { const same = list.find((x) => pageKey(x.url) === pageKey(w.url)); if (same) same.text = w.snippet; else { const about = relevance(w.title.replace(/ - Wikipedia$/, ''), q); const at = about.score >= 0.6 ? 2 : list.filter((x) => x.fits).length; list.splice(Math.min(at, list.length), 0, { ...w, text: w.snippet, fits: true, from: ['Wikipedia'] }); } } // (an article that only mentions it comes last)
      // What fits; when that is less than asked for, also what an engine with a good list put in it.
      if (only?.news) list.sort((a, b) => Number(!!b.date) - Number(!!a.date)); // (what has a day is an article, the rest may be a company's front page)
      let more = [...list.filter((x) => x.fits), ...list.filter((x) => !x.fits)].slice(0, want - results.length);
      const each = Math.max(180, Math.min(700, Math.round(6000 / want)));
      await pages.read(more.filter((x) => !x.text && read(x)), q, { most: want >= 20 ? 8 : 6, limit: each, signal });
      if (only?.days) more = more.filter((x) => fitsIn(x, only)); // (the page itself said how old it is)
      if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
      for (const x of more) if (add(x)) { for (const n of x.from) from.add(n); results.push({ title: x.title, url: x.url, snippet: (x.text && x.text.length < 200 && x.snippet && !x.text.includes(x.snippet) ? `${x.snippet}\n${x.text}` : x.text || x.snippet).slice(0, Math.max(each, x.from[0] === 'Wikipedia' ? 1000 : 0)), provider: x.provider, ...(x.date ? { date: x.date } : {}) }); }
      if (!offline && !only && results.length < want && wiki.some((w) => FICTION.test(w.snippet))) { try { for (const x of keepRelevant(await searchFandom(keywordQuery(q), 2), q)) if (add(x)) results.push(x); } catch (e) { errors.Fandom = String(e.message).slice(0, 120); } }
      // Only Wikipedia answered: the parts of its article that match the kind of question, so there are real names in it.
      if (lang === 'en' && wiki.length && results.length === wiki.length && results.every((r) => r.provider === 'Wikipedia')) { try { await addWikiSections(results, q); } catch (e) { errors.WikipediaSections = String(e.message).slice(0, 120); } }
    }
    const first = sure ? null : await known; if (first && !results.some((r) => r.provider === first.provider)) { results.unshift(first); from.add(first.provider); }
    return { results: results.slice(0, want), errors, from: [...from], ms: Math.round(performance.now() - began) };
  }

  // count: how many results the model asks for; turn: "chat/message", the answer it belongs to; mayRead(url): whether the
  // page may be opened (the allowlist). -> { results, errors, from, ms, full (this answer has the most it may), limits }
  // fresh: leave out what this answer has already, and say which (known: [{ title, url }]).
  // narrow: only these websites, not older than, only news (public/searchnarrow.js).
  async function webSearch(query, { count = 0, turn = '', signal, mayRead, fresh = false, narrow = null } = {}) {
    if (!narrow && /(?:^|[\s(-])site:/i.test([query].flat().join(' '))) { const n = narrowOf({}, [query].flat().map(String)); if (isNarrow(n)) { narrow = n; query = n.queries; } } // (written into the search itself)
    const wish = isNarrow(narrow) ? `\n${JSON.stringify([narrow.sites, narrow.not, narrow.days, narrow.news])}` : '';
    if (fresh === true && turn) { // (the tool: what was looked for twice already in this answer is not looked for a third time, public/searchwords.js)
      const asked = [query].flat().map((q) => String(q || '').replace(/\s+/g, ' ').trim()).filter(Boolean); const mine = spent(turn); const near = (q) => mine.rounds.filter((r) => r.wish === wish && r.some((x) => nearSearch(x, q))); const again = asked.filter((q) => near(q).length >= 2); const rest = asked.filter((q) => !again.includes(q));
      const before = [...new Set(again.flatMap((q) => near(q).flat().filter((x) => x !== q && nearSearch(x, q))))]; const limits = normalizeWebResults(getSettings().webResults);
      if (again.length && !rest.length) return { results: [], errors: {}, from: [], ms: 0, limits, same: { again, before, found: [...mine.found.values()] } };
      const r = await webSearch(rest.length > 1 ? rest : rest[0], { count, turn, signal, mayRead, fresh: 'once', narrow }); if (r.results.length || r.known?.length || !Object.keys(r.errors || {}).length) mine.rounds.push(Object.assign(rest, { wish })); // (one that failed doesn't count: the connection may be back)
      for (const x of r.results) mine.found.set(pageKey(x.url), { title: x.title, url: x.url }); return again.length ? { ...r, skipped: again } : r;
    }
    if (Array.isArray(query)) { const list = query.map((q) => String(q || '').replace(/\s+/g, ' ').trim().slice(0, 400)).filter(Boolean); if (list.length > 1) return fromSeveralSides(list.slice(0, 4), { count, turn, signal, mayRead, fresh, narrow, wish }); query = list[0] || ''; }
    const q = String(query || '').replace(/\s+/g, ' ').trim().slice(0, 400); const limits = normalizeWebResults(getSettings().webResults);
    const none = { results: [], errors: {}, from: [], ms: 0, limits };
    if (!q || process.env.COMEDY_SEARCH_BROWSER_ONLY === '1') return none; // (tests: only the built-in browser searches)
    const mine = spent(turn); const want = resultsToBring(limits, { asked: count, used: mine.pages.size + mine.held });
    if (!want) return { ...none, full: true };
    mine.held += want; // (searches that run at the same time share what is left)
    try {
      const key = `${want}\n${getSettings().language || ''}\n${q.toLowerCase()}${wish}`; const had = mayRead ? null : kept.get(key); const good = !!had && Date.now() - had.at < KEEP_MS;
      const answer = good ? had.answer : await find(q, want, { signal, mayRead, narrow });
      if (answer.results.length && !good && !mayRead) { kept.set(key, { at: Date.now(), answer }); while (kept.size > 100) kept.delete(kept.keys().next().value); }
      const known = fresh ? answer.results.filter((r) => mine.pages.has(pageKey(r.url))) : []; const list = answer.results.filter((r) => !known.includes(r));
      for (const r of list) mine.pages.add(pageKey(r.url));
      return { ...answer, results: list.map((r) => ({ ...r })), known: known.map(({ title, url }) => ({ title, url })), limits, full: !!turn && mine.pages.size >= limits.max };
    } finally { mine.held -= want; }
  }
  // Several searches for one answer (public/searchwords.js), each from another side. They start a moment after each other, and the
  // engines that don't like many questions are asked by the first only (lib/localsearch.js). What they find is put together: the best
  // of each in turn, and no page twice, also none that this answer has already. Every result says which search found it.
  async function fromSeveralSides(queries, { count, turn, signal, mayRead, fresh, narrow, wish = '' }) {
    const began = performance.now(); const limits = normalizeWebResults(getSettings().webResults); const none = { results: [], errors: {}, from: [], ms: 0, limits, known: [], searches: queries };
    if (process.env.COMEDY_SEARCH_BROWSER_ONLY === '1') return none;
    const mine = spent(turn); const want = resultsToBring(limits, { asked: Math.max(Number(count) || 0, queries.length * 2 + 1), used: mine.pages.size + mine.held }); if (!want) return { ...none, full: true };
    mine.held += want;
    try {
      const per = Math.min(want, Math.ceil(want / queries.length) + 1); const lang = getSettings().language || '';
      const lists = await Promise.all(queries.map(async (q, nth) => {
        const key = `${per}\n${lang}\n${q.toLowerCase()}${wish}`; const had = mayRead ? null : kept.get(key); if (had && Date.now() - had.at < KEEP_MS) return had.answer;
        if (nth) await new Promise((go) => { setTimeout(go, nth * 220); }); if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
        const answer = await find(q, per, { signal, mayRead, nth, narrow }).catch((e) => { if (e?.name === 'AbortError') throw e; return { results: [], errors: { Search: String(e.message).slice(0, 120) }, from: [] }; });
        if (answer.results.length && !mayRead) { kept.set(key, { at: Date.now(), answer }); while (kept.size > 100) kept.delete(kept.keys().next().value); } return answer;
      }));
      const has = new Set(); const known = new Map(); const picked = queries.map(() => []); let n = 0;
      for (let i = 0; n < want && lists.some((l) => i < l.results.length); i++) for (const [s, l] of lists.entries()) {
        const r = l.results[i]; const k = r && pageKey(r.url); if (!r || !k || n >= want || has.has(k)) continue;
        if (fresh && mine.pages.has(k)) { known.set(k, { title: r.title, url: r.url }); continue; }
        has.add(k); picked[s].push({ ...r, search: queries[s] }); n++;
      }
      for (const k of has) mine.pages.add(k);
      return { results: picked.flat(), known: [...known.values()], searches: queries, empty: queries.filter((_, s) => !lists[s].results.length), errors: Object.assign({}, ...lists.map((l) => l.errors)), from: [...new Set(lists.flatMap((l) => l.from))], ms: Math.round(performance.now() - began), limits, full: !!turn && mine.pages.size >= limits.max };
    } finally { mine.held -= want; }
  }
  return { webSearch };
}
