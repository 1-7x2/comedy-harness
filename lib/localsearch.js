// The web search that runs on this PC, without a key and without an account (Settings → Models & Keys → Web Search). What
// SearXNG does, built in: it asks several search engines at the same time (lib/searchsources.js), checks what each one
// sends, puts the lists together into one, and then reads the best pages itself and takes out the paragraphs that answer
// the question (lib/passages.js). SearXNG needs Python, and Linux: on Windows it only runs in WSL. This is a part of the
// app like any other, the same on Windows, macOS and Linux, with nothing to install.
//
// What makes it fast: nobody is waited for one after the other. The answer goes out as soon as enough engines agree, a slow
// one is left behind, and the first pages are already being read while the last lists come in.
//
// What it is careful about: an engine that doesn't trust a program sometimes sends it a list about something else instead of
// a refusal (Bing answered "best hiking trails in Slovenia" with adult sites). So a list has to be about the question as a
// whole before one line of it counts, and an engine that sends such lists, asks for a robot check or refuses gets a rest.
import { keyTerms, relevance, stem } from '../public/textrules.js';
import { detectLang } from '../public/plugins/lang.js';
import { SOURCES, hostOf } from './searchsources.js';
import { passages } from './passages.js';
import { pageDate } from './pagedate.js';
import { fitsIn, isNarrow } from '../public/searchnarrow.js';

const MINUTE = 60_000;
export const REST = { robot: 10 * MINUTE, refused: 10 * MINUTE, junk: 3 * MINUTE, silent: 2 * MINUTE };
const plain = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
const wordsIn = (t) => String(t).toLowerCase().replace(/[’']/g, '').match(/[\p{L}\p{M}\p{N}]+/gu) || [];
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const latin = (q) => !/[^\u0000-\u024f\u2000-\u206f]/.test(q);

// ---------------------------------------------------------------- is it about the question?
// "tomatoes" and "balcony" as "tomato" and "balcon", which begin tomatoes, tomato, balconies and balcony.
const beginning = (w) => (/[^aeiou]oes$/.test(w) ? w.slice(0, -2) : /[^aeiou](y|ies)$/.test(w) && w.length > 5 ? w.replace(/(y|ies)$/, '') : stem(w));
// The words to look for in a page, each with a weight: as people write them there (with accents), shortened where a word
// changes its ending. In languages without spaces: every two letters that stand together.
export function searchTerms(query) {
  const q = String(query || ''); const lang = detectLang(q); const out = new Map();
  const add = (w, n) => { if (w && !out.has(w)) out.set(w, n); };
  if (latin(q)) {
    const keys = keyTerms(q);
    for (const w of wordsIn(q)) { if (!keys.has(plain(lang === 'en' ? stem(w) : w))) continue; const n = w.length >= 8 || /\d/.test(w) ? 2 : 1; const s = lang === 'en' ? beginning(w) : w; add(s, n); if (plain(s) !== s) add(plain(s), n); }
    if (!out.size) for (const w of wordsIn(q)) add(w, 1);
  } else {
    for (const w of wordsIn(q)) {
      if (!NO_SPACES.test(w)) { if (w.length > 2 || /\d/.test(w) || /\p{Script=Hangul}{2}/u.test(w)) add(w.length > 5 && /[^\u0000-\u024f]/.test(w) ? w.slice(0, Math.ceil(w.length * 0.7)) : w, w.length >= 8 ? 2 : 1); continue; }
      const letters = [...w]; // (two letters of hiragana alone are endings and little words: they say nothing)
      for (let i = 0; i + 1 < letters.length; i++) { const two = letters[i] + letters[i + 1]; if (!/^\p{Script=Hiragana}+$/u.test(two)) add(two, 1); }
      if (letters.length === 1) add(w, 1);
    }
  }
  return [...out].slice(0, 24);
}
// How well one result fits: { score (0 to 1), ok }. The rules of public/textrules.js for Latin letters, which can't split
// other scripts into words; for those, how many of the question's pieces it has.
export function fitOf(result, query, terms = searchTerms(query)) {
  const text = `${result.title || ''} ${result.snippet || ''} ${result.url || ''}`;
  if (latin(query)) return relevance(text, query);
  if (!terms.length) return { score: 0.5, ok: true };
  const t = text.toLowerCase(); let got = 0; let all = 0;
  for (const [w, n] of terms) { all += n; if (t.includes(w)) got += n; }
  return { score: got / all, ok: got / all >= (terms.length > 6 ? 0.25 : 0.34) };
}
// A list that is about the question: a third of it fits (or three results, on a long one). A short list needs one.
export const listFits = (list) => { const n = list.filter((x) => x.fit.ok).length; return n > 0 && (n >= list.length / 3 || n >= 3); };
// The more exact a search is, the fewer results have all of its words: ten pages about Minecraft for "Minecraft settings to lower CPU
// GPU usage and heat" were thrown away as "something else" (T78). So a list is also about the question when most of it has the name in
// it, or, when there is no name, two of its words. What has them counts as fitting from then on.
const NAMED = /^[^\p{L}\p{N}]*(?:\p{Lu}[\p{L}\p{N}]{2,}|\p{L}+\d[\p{L}\p{N}]*|\p{Ll}+\p{Lu}\p{L}*)/u;
export function mostlyAbout(list, query, terms = searchTerms(query)) {
  if (list.length < 3 || terms.length < 4) return false; const words = String(query).split(/\s+/);
  const names = detectLang(query) === 'de' || words.every((w) => NAMED.test(w)) ? [] : words.slice(1).concat(words.slice(0, 1).filter((w) => /\p{Ll}\p{Lu}|\d/u.test(w) || (words.length > 3 && NAMED.test(w) && !/^(?:what|how|why|who|when|where|which|best|the|is|are|does|can)$/i.test(w)))).filter((w) => NAMED.test(w)).map((w) => wordsIn(w)[0]).filter(Boolean);
  const has = (x) => { const t = `${x.title || ''} ${x.snippet || ''} ${x.url || ''}`.toLowerCase(); return names.length ? names.some((n) => t.includes(n)) : terms.filter(([w]) => t.includes(w)).length >= 2; };
  const about = list.filter(has); if (about.length < 3 || about.length < list.length * (names.length ? 0.6 : 0.7)) return false;
  for (const x of about) x.fit = { ...x.fit, ok: true }; return true;
}

// The same page under two addresses is one result.
export function pageKey(url) {
  try {
    const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_\w+|fbclid|gclid|msclkid|ref|ref_src|srsltid)$/i.test(k)) u.searchParams.delete(k);
    return `${u.hostname.toLowerCase().replace(/^(www|m|amp)\./, '')}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch { return ''; }
}

// ---------------------------------------------------------------- the engines
export function createLocalSearch({ fetch, sources = SOURCES, clock = () => Date.now(), headers = {} } = {}) {
  const resting = new Map(); // engine -> { until, why, times }
  const rest = (s, kind, why) => { const had = resting.get(s.id); const times = had && clock() - had.until < 30 * MINUTE ? had.times + 1 : 1; resting.set(s.id, { until: clock() + REST[kind] * Math.min(8, 2 ** (times - 1)), why, times }); };
  const awake = (s) => !((resting.get(s.id)?.until || 0) > clock());
  const askedAt = new Map(); const strikes = new Map(); // engine -> when it was asked last; lists about something else in a row

  // One page of one engine -> its results, or an error that says why there are none.
  async function page(s, q, n, before, lang, signal, narrow) {
    const ask = s.ask(q, n, { ...narrow, lang, before }); if (!ask) return null;
    let r;
    try { r = await fetch(ask.url, { method: ask.method || 'GET', headers: { ...headers, 'accept-language': lang === 'en' ? 'en-US,en;q=0.9' : `${lang},en;q=0.7`, ...(ask.headers || {}) }, body: ask.body, timeout: 6000, signal }); }
    catch (e) { if (!signal?.aborted) rest(s, 'silent', 'no answer'); throw e; }
    if (s.robot?.test(r.text)) { rest(s, 'robot', 'a robot check'); throw new Error('a robot check'); }
    if (r.status === 429 || r.status === 403) { rest(s, 'refused', `HTTP ${r.status}`); throw new Error(`HTTP ${r.status}`); }
    if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
    return { text: r.text, list: s.read(r.text).filter((x) => x.title && /^https?:\/\//i.test(x.url)) };
  }

  // want: how many results are needed. onList(results): called when an engine's first good list is in, best first.
  // narrow: only these websites, not older than, only news (public/searchnarrow.js).
  // -> { results: [{ title, url, snippet, provider, from }], errors: { name: why }, asked, ms }
  async function search(query, { want = 8, lang = '', signal, onList, narrow = null } = {}) {
    const q = String(query || '').trim(); const terms = searchTerms(q); const errors = {}; const began = performance.now();
    // A question that is clearly English is one, also in a German app; two words that could be either go by the app.
    const said = detectLang(q); const english = !lang || /\b(the|a|an|of|to|in|is|are|was|do|does|did|how|what|who|why|when|where|which|best|for|with|and)\b/i.test(q); const tongue = said !== 'en' || english ? said : lang === 'zh-CN' ? 'zh' : lang;
    const only = isNarrow(narrow) ? narrow : null; const can = (s) => !only || !((only.sites.length && s.no?.includes('sites')) || (only.since && s.no?.includes('since')));
    const all = sources.filter((s) => (!s.when || s.when(q, said, only || undefined)) && can(s)); const up = all.filter(awake);
    // One that must not be asked often is left out when it was asked just now, as long as another good one is there.
    const turnOf = up.filter((s) => !s.easy || clock() - (askedAt.get(s.id) ?? -Infinity) >= s.easy); const use = turnOf.some((s) => !s.loose) ? turnOf : up; const later = up.filter((s) => !use.includes(s)); for (const s of use) askedAt.set(s.id, clock());
    for (const s of all) if (!awake(s)) errors[s.name] = `resting after ${resting.get(s.id).why}`;
    const found = new Map(); const answered = []; const junked = []; let clear = false; // key -> result; clear: a good engine was nearly only about it
    const deep = want <= 9 ? 1 : want <= 18 ? 2 : want <= 32 ? 3 : Math.min(8, Math.ceil(want / 12));
    const stop = new AbortController(); const onStop = () => stop.abort(signal.reason); signal?.addEventListener('abort', onStop, { once: true }); if (signal?.aborted) onStop();
    // (one that only an engine that guesses has counts a quarter: with 50 wanted, the good ones get the time for their next pages)
    const fits = () => { let n = 0; for (const x of found.values()) if (x.fits) n += x.sure ? 1 : 0.25; return n; };

    const run = async (s) => {
      let before = ''; let place = 0;
      for (let n = 0; n < Math.min(deep, s.pages); n++) {
        const got = await page(s, q, n, before, tongue, stop.signal, only); if (!got || stop.signal.aborted) return;
        // (what isn't from the wanted website, or too old, never counts, whatever the engine says; from a website that was asked for, its order is enough)
        const list = got.list.filter((x) => !only || fitsIn(x, only)).map((x) => { const fit = fitOf(x, q, terms); return { ...x, fit: only?.sites.length ? { score: Math.max(fit.score, 0.3), ok: true } : fit }; }); before = got.text;
        if (!list.length) { if (only?.sites.length && got.list.length > 3 && !n && !s.loose) { junked.push(s); throw new Error('results about something else'); } return; }
        if (!listFits(list) && !mostlyAbout(list, q, terms)) { if (n) return; if (!s.loose) junked.push(s); throw new Error('results about something else'); }
        strikes.delete(s.id); if (!s.loose && !n && list.filter((x) => x.fit.ok).length >= list.length * 0.7 && list.reduce((sum, x) => sum + x.fit.score, 0) >= list.length * 0.5) clear = true;
        let fresh = 0;
        for (const x of list) {
          const key = pageKey(x.url); if (!key || (s.loose && !x.fit.ok)) continue; // (an engine that guesses counts only where it is right)
          place++; const points = (s.weight / (12 + place)) * (0.35 + x.fit.score); const had = found.get(key);
          if (!had) { fresh++; found.set(key, { title: x.title.slice(0, 200), url: x.url, snippet: x.snippet.slice(0, 600), provider: s.name, from: [s.name], fits: x.fit.ok, sure: !s.loose, score: points, ...(x.date ? { date: x.date } : {}) }); continue; }
          if (!had.from.includes(s.name)) { had.from.push(s.name); had.score += points; }
          had.fits ||= x.fit.ok; had.sure ||= !s.loose; if (x.date) had.date ||= x.date; if (x.snippet.length > had.snippet.length) had.snippet = x.snippet.slice(0, 600);
        }
        if (!n) { answered.push(s); onList?.(ranked(found)); }
        settle?.(); if (!fresh) return;
      }
    };
    // Over when everybody is done, or when there is enough: a few more than needed that fit, from three engines, or from two
    // once the others had a moment longer; and from one alone when nobody else answers.
    const STEPS = [700, 1600];
    let settle; let timer;
    await new Promise((done) => {
      const end = () => { clearTimeout(timer); stop.signal.removeEventListener('abort', end); settle = null; done(); };
      settle = () => {
        const ms = performance.now() - began; const n = fits(); const big = answered.filter((s) => !s.loose).length;
        if (n >= Math.max(want + 2, want * 1.25) && (big >= 3 || (big >= 2 && ms > STEPS[0]))) return end();
        if (n >= want && big >= 1 && ms > STEPS[1]) return end();
        clearTimeout(timer); const limit = 5000 + (deep - 1) * 900; if (ms >= limit) return end();
        timer = setTimeout(() => settle?.(), Math.max(20, (STEPS.find((x) => ms <= x) ?? limit) - ms + 5));
      };
      stop.signal.addEventListener('abort', end, { once: true }); settle();
      const ask = (list) => Promise.all(list.map((s) => run(s).catch((e) => { if (!stop.signal.aborted) errors[s.name] = String(e?.cause?.code || e?.message || e).slice(0, 120); })));
      ask(use).then(async () => { if (later.length && !stop.signal.aborted && fits() < Math.min(want, 4)) { for (const s of later) askedAt.set(s.id, clock()); await ask(later); } end(); }); // (too little: then the ones left in peace after all)
    });
    stop.abort(); signal?.removeEventListener('abort', onStop); if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
    // Only rest engines for returning off-topic results when at least one other engine found fitting results for the
    // same query: a vague query where no engine matches is the query's fault, not every engine's (T50).
    // And one that only guesses proves nothing, nor does a single list of which a few fit by chance: then it takes two such lists in a row.
    const sure = answered.filter((s) => !s.loose).length;
    if (sure) for (const s of junked) { const n = (strikes.get(s.id) || 0) + 1; strikes.set(s.id, n); if (clear || sure >= 2 || n >= 2) rest(s, 'junk', 'results about something else'); }
    return { results: ranked(found), errors, asked: answered.map((s) => s.name), ms: Math.round(performance.now() - began) };
  }
  return { search, resting: () => [...resting].filter(([, r]) => r.until > clock()).map(([id, r]) => ({ id, why: r.why, until: r.until })) };
}
// Best first: what fits before what may not, then by points. More than two of one site go behind the others.
export function ranked(found) {
  const list = [...found.values()].sort((a, b) => b.fits - a.fits || b.score - a.score); const sites = new Map(); const front = []; const back = [];
  for (const x of list) { const h = hostOf(x.url); const n = (sites.get(h) || 0) + 1; sites.set(h, n); (x.fits && n > 2 ? back : front).push(x); }
  const weak = front.findIndex((x) => !x.fits); return weak < 0 ? [...front, ...back] : [...front.slice(0, weak), ...back, ...front.slice(weak)];
}

// ---------------------------------------------------------------- reading the pages
// Sites that show a program nothing to read, and files that are no pages: their line from the search engine has to do.
const NOT_READ = /(^|\.)(youtube\.com|youtu\.be|facebook\.com|instagram\.com|tiktok\.com|x\.com|twitter\.com|linkedin\.com|pinterest\.[a-z.]+)$/i;
const FILE = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z|exe|dmg|apk|mp[34]|mov|jpe?g|png|gif|webp)$/i;
const PUBLIC = (h) => /\.[a-z][a-z0-9-]+$/i.test(h) && !/(^|\.)(localhost|local|lan|home|internal|intranet|corp|test|invalid)$/i.test(h);
export const readable = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) && (!u.port || ['80', '443'].includes(u.port)) && PUBLIC(u.hostname) && !NOT_READ.test(u.hostname) && !FILE.test(u.pathname); } catch { return false; } };

// open(url, { signal }) -> the page's HTML, or '' / an error. Pages are read once and kept for a quarter of an hour.
// room: how many letters of them may stay in memory.
export function createPageReader({ open, clock = () => Date.now(), room = 12e6 } = {}) {
  const pages = new Map(); // url -> { at, job, size }
  function start(url) {
    const had = pages.get(url); if (had && clock() - had.at < 15 * MINUTE) return had.job;
    const job = Promise.resolve().then(() => open(url)).then((x) => (typeof x === 'string' ? x : ''), () => '');
    const page = { at: clock(), job, size: 0 }; pages.delete(url); pages.set(url, page);
    job.then((html) => {
      page.size = html.length; if (!html && pages.get(url) === page) pages.delete(url);
      let all = 0; for (const p of pages.values()) all += p.size;
      for (const [k, p] of pages) { if (all <= room || p === page) break; all -= p.size; pages.delete(k); }
    });
    return job;
  }
  // The paragraphs about the question, put into each result as `text`. It is over when every page has answered, when
  // half of them have and the others had `fair` ms, or after `ms`: a page that takes longer, or lets no program in, keeps
  // the engine's line.
  async function read(results, query, { ms = 1400, fair = 450, most = 6, limit = 700, signal } = {}) {
    const terms = searchTerms(query); const list = results.filter((x) => readable(x.url)).slice(0, most); const began = performance.now(); let got = 0; let done = 0; let over;
    const soon = () => { if (done * 2 >= list.length && got && performance.now() - began >= fair) over(); };
    const enough = new Promise((yes) => { over = yes; signal?.addEventListener('abort', yes, { once: true }); }); const timers = [setTimeout(soon, fair), setTimeout(over, ms)];
    await Promise.race([enough, Promise.all(list.map(async (x) => {
      const html = await start(x.url); if (signal?.aborted) return; done++;
      if (html && !x.date) { const at = pageDate(html); if (at) x.date = at; }
      const p = html ? passages(html, terms, limit) : null; if (p?.text.length >= 60) { x.text = p.text; got++; }
      soon();
    }))]);
    timers.forEach(clearTimeout); return got;
  }
  return { start: (url) => { if (readable(url)) start(url); }, read };
}
