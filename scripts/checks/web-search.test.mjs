// The web search that runs on this PC (lib/localsearch.js, lib/searchsources.js, lib/passages.js, lib/websearch.js) and
// how many results an answer brings in (public/searchlimits.js). No check goes online: a stand-in answers for every
// search engine and every page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES } from '../../lib/searchsources.js';
import { REST, createLocalSearch, createPageReader, fitOf, listFits, pageKey, readable, searchTerms } from '../../lib/localsearch.js';
import { passages } from '../../lib/passages.js';
import { CUSTOM_MOST, SLIDER, WEB_RESULTS, normalizeWebResults, resultsToBring } from '../../public/searchlimits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (id) => SOURCES.find((s) => s.id === id);
const rss = (list) => `<?xml version="1.0"?><rss><channel>${list.map(([t, u, d]) => `<item><title>${t}</title><link>${u}</link><description>${d}</description></item>`).join('')}</channel></rss>`;
const ok = (text) => ({ status: 200, text });
const about = (n, site = 'garden') => Array.from({ length: n }, (_, i) => [`Growing tomatoes on a balcony ${i}`, `https://${site}${i}.example.org/tomatoes`, 'Pots, sun and water for balcony tomatoes']);
const JUNK = [['Recover your account', 'https://a.example.com/1', 'Password help'], ['Best phone wallpapers', 'https://b.example.com/2', 'Free download'], ['Forum index', 'https://c.example.com/3', 'Threads']];

test('how many results: whole numbers from 1 on, never 0, the minimum never above the maximum', () => {
  assert.deepEqual(normalizeWebResults(undefined), WEB_RESULTS);
  assert.deepEqual(normalizeWebResults({ min: 0, max: 0 }), { min: 1, max: 1, custom: false });
  assert.deepEqual(normalizeWebResults({ min: -4, max: 900 }), { min: 1, max: SLIDER.most, custom: false });
  assert.deepEqual(normalizeWebResults({ min: 60, max: 120, custom: true }), { min: 60, max: 120, custom: true });
  assert.deepEqual(normalizeWebResults({ min: 1, max: 9999, custom: true }), { min: 1, max: CUSTOM_MOST, custom: true });
  assert.deepEqual(normalizeWebResults({ min: 30, max: 10 }), { min: 10, max: 30, custom: false });
  assert.deepEqual(normalizeWebResults({ min: '7', max: 'x' }), { min: 7, max: 50, custom: false });
  const w = { min: 5, max: 12 };
  assert.equal(resultsToBring(w), 5); assert.equal(resultsToBring(w, { asked: 2 }), 5); assert.equal(resultsToBring(w, { asked: 9 }), 9); assert.equal(resultsToBring(w, { asked: 99 }), 12);
  assert.equal(resultsToBring(w, { used: 10 }), 2); assert.equal(resultsToBring(w, { asked: 5, used: 12 }), 0); assert.equal(resultsToBring(w, { used: 40 }), 0);
});

test('every engine is read: title, address and description of a result', () => {
  const ddg = source('duckduckgo').read('<div><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fa.example.org%2Fx%3Fy%3D1&amp;rut=1">One <b>&amp;</b> two</a><a class="result__snippet" href="#">What it <b>says</b></a></div><div><a class="result__a" href="https://duckduckgo.com/y.js?ad_domain=z">Ad</a></div>');
  assert.deepEqual(ddg[0], { title: 'One & two', url: 'https://a.example.org/x?y=1', snippet: 'What it says' }); assert.equal(ddg[1].url, '', 'an advertisement is none');
  assert.deepEqual(source('bing').read(rss([['A &amp; B', 'https://a.example.org/?p=1&amp;q=2', 'Says &lt;b&gt;this&lt;/b&gt;']])), [{ title: 'A & B', url: 'https://a.example.org/?p=1&q=2', snippet: 'Says this' }]);
  const next = { props: { pageProps: { initialProps: { pageData: { algos: [{ title: '<b>T</b>', url: 'https://j.example.org/', description: 'D &hellip;' }] } } } } };
  assert.deepEqual(source('yahoo-japan').read(`<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(next)}</script></html>`), [{ title: 'T', url: 'https://j.example.org/', snippet: 'D …' }]);
  assert.deepEqual(source('yahoo-japan').read('<html>nothing</html>'), []);
  const sz = source('seznam').read('<h3 class="x1"><a tabindex="0" title="t" data-e-a="heading" href="https://s.example.org/p"><span><b class=sec>How</b> to</span></a></h3><div><span>s.example.org</span><span>/p</span></div><div><span>A description that is <b class=sec>long</b> enough to be the one we want.</span></div><h3 title="Videa">Videa</h3>');
  assert.deepEqual(sz, [{ title: 'How to', url: 'https://s.example.org/p', snippet: 'A description that is long enough to be the one we want.' }]);
  assert.deepEqual(source('mwmbl').read(JSON.stringify([{ url: 'https://m.example.org', title: [{ value: 'My', is_bold: true }, { value: ' page' }], extract: [{ value: 'Text' }] }])), [{ title: 'My page', url: 'https://m.example.org', snippet: 'Text' }]);
  assert.deepEqual(source('mwmbl').read('<html>down</html>'), []);
  assert.deepEqual(source('right-dao').read('<div class="item" >\n<div class="title"><a href="https://r.example.org/" target="_blank"><div class="ellipsis-lg" ><span class="em">how</span> to<s></s></div></a></div><div class="description"><span class="date"></span>Words</div></div>'), [{ title: 'how to', url: 'https://r.example.org/', snippet: 'Words' }]);
  assert.equal(source('bing-news').read(rss([['N', 'http://www.bing.com/news/apiclick.aspx?ref=1&amp;url=https%3a%2f%2fn.example.org%2fa', 'x']]))[0].url, 'https://n.example.org/a');
});

test('the next page is asked for the way each engine wants it', () => {
  assert.match(source('bing').ask('q', 2, { lang: 'de' }).url, /first=21/); assert.match(source('bing').ask('q', 0, { lang: 'de' }).url, /setlang=de&cc=DE&adlt=strict$/);
  assert.match(source('yahoo-japan').ask('q', 1).url, /&b=11$/); assert.match(source('seznam').ask('q', 3).url, /&from=30$/); assert.equal(source('mwmbl').ask('q', 1), null);
  const form = '<div class="nav-link"><form action="/html/" method="post"><input type="submit" value="Next" /><input type="hidden" name="q" value="a &amp; b" /><input type="hidden" name="s" value="10" /><input name="kl" value="wt-wt" type="hidden" /></form></div>';
  const r = source('duckduckgo').ask('a & b', 1, { before: form }); assert.equal(r.method, 'POST'); assert.equal(r.body, 'q=a+%26+b&s=10&kl=wt-wt');
  assert.equal(source('duckduckgo').ask('q', 1, { before: '<p>the last page</p>' }), null);
  assert.equal(source('naver').when('x', 'en'), false); assert.equal(source('bing-news').when('latest news about Mars'), true); assert.equal(source('bing-news').when('how to boil an egg'), false);
});

test('a result has to be about the question, in every alphabet', () => {
  const x = (title) => ({ title, snippet: '', url: 'https://x.example.org/' });
  assert.equal(fitOf(x('How to grow tomatoes on a balcony'), 'how to grow tomatoes on a balcony').ok, true); assert.equal(fitOf(x('Recover your Instagram account'), 'how to grow tomatoes on a balcony').ok, false);
  assert.equal(fitOf(x('東京の天気 - 週間天気予報'), '東京の天気').ok, true); assert.equal(fitOf(x('ログインできない場合'), '東京の天気').ok, false);
  assert.equal(fitOf(x('Лучшие ноутбуки 2026 года'), 'лучший ноутбук 2026').ok, true); assert.equal(fitOf(x('Рецепт борща'), 'лучший ноутбук 2026').ok, false);
  assert.equal(fitOf(x('서울 날씨 예보'), '서울 날씨').ok, true); assert.equal(fitOf(x('로그인 도움말'), '서울 날씨').ok, false);
  assert.deepEqual(searchTerms('how to grow tomatoes on a balcony').map(([w]) => w), ['grow', 'tomato', 'balcon']);
  assert.equal(listFits([{ fit: { ok: true } }, { fit: { ok: false } }]), true); assert.equal(listFits(Array(9).fill({ fit: { ok: false } })), false); assert.equal(listFits([]), false);
});

test('one page under two addresses is one result', () => {
  assert.equal(pageKey('https://www.example.org/a/?utm_source=x#top'), pageKey('http://example.org/a')); assert.notEqual(pageKey('https://example.org/?p=1'), pageKey('https://example.org/?p=2')); assert.equal(pageKey('javascript:alert(1)'), '');
});

test('the lists are put together: what several engines found comes first, a list about something else is thrown away', async () => {
  const seen = []; const fetch = async (url) => {
    seen.push(url); const h = new URL(url).hostname;
    if (h === 'one.test') return ok(rss([...about(6), ['Tomatoes everybody lists', 'https://www.both.example.org/a', 'Balcony tomatoes']]));
    if (h === 'two.test') return ok(rss([['Tomatoes everybody lists', 'https://both.example.org/a/', 'Balcony tomatoes, and how to grow them'], ...about(3, 'other')]));
    return ok(rss(JUNK));
  };
  const make = (id, more = {}) => ({ id, name: id.toUpperCase(), weight: 1, pages: 1, ask: (q, n) => (n ? null : { url: `https://${id}.test/` }), read: source('bing').read, ...more });
  let t = 1e6; const s = createLocalSearch({ fetch, sources: [make('one'), make('two'), make('three')], clock: () => t }); const lists = [];
  const r = await s.search('grow tomatoes balcony', { want: 5, onList: (l) => lists.push(l.length) });
  assert.equal(r.results[0].url, 'https://www.both.example.org/a'); assert.deepEqual(r.results[0].from.sort(), ['ONE', 'TWO']); assert.match(r.results[0].snippet, /how to grow/, 'the longer description');
  assert.equal(r.results.length, 10); assert.ok(r.results.every((x) => !/account|wallpaper|Forum/.test(x.title))); assert.match(r.errors.THREE, /something else/); assert.ok(lists.length >= 1);
  // The engine that sent junk has a rest, then it is asked again.
  assert.deepEqual(s.resting().map((x) => x.id), ['three']); seen.length = 0; await s.search('grow tomatoes balcony', { want: 5 }); assert.ok(!seen.some((u) => u.includes('three')));
  t += REST.junk + 1; seen.length = 0; await s.search('grow tomatoes balcony', { want: 5 }); assert.ok(seen.some((u) => u.includes('three')));
});

test('a robot check is never answered: the engine is left alone, longer each time', async () => {
  let t = 1e6; let asked = 0; const fetch = async () => { asked++; return ok('<div class="anomaly-modal">Are you a robot?</div>'); };
  const s = createLocalSearch({ fetch, sources: [source('duckduckgo')], clock: () => t }); const q = 'grow tomatoes';
  const r = await s.search(q); assert.deepEqual(r.results, []); assert.equal(r.errors.DuckDuckGo, 'a robot check'); assert.equal(asked, 1);
  assert.match((await s.search(q)).errors.DuckDuckGo, /resting after a robot check/); assert.equal(asked, 1);
  t += REST.robot + 1; await s.search(q); assert.equal(asked, 2); t += REST.robot + 1; await s.search(q); assert.equal(asked, 2, 'twice as long the second time');
  for (const status of [403, 429]) { const b = createLocalSearch({ fetch: async () => ({ status, text: '' }), sources: [source('seznam')] }); assert.equal((await b.search(q)).errors.Seznam, `HTTP ${status}`); assert.equal(b.resting().length, 1); }
});

test('more pages are read when more is wanted, and nobody waits for a slow engine', async () => {
  const pages = []; const fast = { id: 'fast', name: 'Fast', weight: 1, pages: 4, ask: (q, n) => ({ url: `https://fast.test/?n=${n}` }), read: source('bing').read };
  const slow = { ...fast, id: 'slow', name: 'Slow', ask: () => ({ url: 'https://slow.test/' }) }; const stopped = [];
  const fetch = (url, { signal }) => new Promise((yes, no) => { if (url.includes('slow')) { signal.addEventListener('abort', () => { stopped.push(1); no(signal.reason); }); return; } const n = +new URL(url).searchParams.get('n'); pages.push(n); yes(ok(rss(about(10, `p${n}x`)))); });
  const s = createLocalSearch({ fetch, sources: [fast, slow] }); let t0 = performance.now();
  let r = await s.search('grow tomatoes balcony', { want: 5 }); assert.deepEqual(pages, [0]); assert.ok(r.results.length === 10 && performance.now() - t0 < 3000); assert.equal(stopped.length, 1, 'the slow one is let go');
  pages.length = 0; r = await s.search('grow tomatoes balcony', { want: 35 }); assert.deepEqual(pages, [0, 1, 2]); assert.equal(r.results.length, 30);
  const ac = new AbortController(); setTimeout(() => ac.abort(), 50); t0 = performance.now(); await assert.rejects(createLocalSearch({ fetch, sources: [slow] }).search('tomatoes', { signal: ac.signal }), { name: 'AbortError' }); assert.ok(performance.now() - t0 < 1000);
});

test('only public pages are read by themselves', () => {
  for (const u of ['http://localhost:7777/', 'http://127.0.0.1/', 'http://192.168.1.1/admin', 'http://[::1]/', 'http://router.lan/', 'http://printer/', 'file:///C:/x', 'https://a.example.org:8443/', 'https://www.youtube.com/watch?v=1', 'https://a.example.org/book.pdf']) assert.equal(readable(u), false, u);
  for (const u of ['https://a.example.org/x', 'http://example.org', 'https://xn--p1ai.xn--p1ai/']) assert.equal(readable(u), true, u);
});

test('the pages are read and the paragraphs that answer take the place of the line', async () => {
  const page = `<html><head><title>x</title><style>p{}</style></head><body><nav><a href="/">tomato menu tomato menu tomato menu tomato</a></nav><h2>Watering</h2><p>Balcony tomatoes need water every single day in summer, best in the morning &amp; at the root.</p><p>Our newsletter comes once a month and is free of charge for everybody.</p><script>var tomato = "tomato balcony water";</script></body></html>`;
  const opened = []; const r = createPageReader({ open: async (u) => { opened.push(u); if (u.includes('slow')) return new Promise(() => {}); if (u.includes('gone')) throw new Error('404'); return page; } });
  const list = ['https://a.example.org/1', 'https://slow.example.org/2', 'https://gone.example.org/3', 'http://192.168.0.1/'].map((url) => ({ url, snippet: 'line' })); const t0 = performance.now();
  assert.equal(await r.read(list, 'water tomatoes on a balcony', { ms: 400, fair: 50 }), 1); assert.ok(performance.now() - t0 < 1500);
  assert.equal(list[0].text, 'Watering: Balcony tomatoes need water every single day in summer, best in the morning & at the root.'); assert.ok(!list[1].text && !list[2].text); assert.ok(!opened.some((u) => u.includes('192.168')));
  await r.read([{ url: 'https://a.example.org/1' }], 'tomatoes'); assert.equal(opened.filter((u) => u.includes('a.example')).length, 1, 'read once');
  assert.equal(passages('', ['x']).text, ''); assert.equal(passages('<p>Nothing about it in this paragraph, however long it gets.</p>', ['tomato']).text, '');
});

// ---------------------------------------------------------------- as the server uses it
const standIn = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x').searchParams.get('for') || ''; standIn.asked.push(url); const h = new URL(url).hostname; res.setHeader('content-type', 'text/html');
  if (h === 'www.bing.com') { const n = Number(new URL(url).searchParams.get('first') || 1); return res.end(rss(about(10, `b${n}x`))); }
  if (h === 'search.yahoo.co.jp') return res.end('<html></html>');
  if (/example\.org$/.test(h)) return res.end('<h1>Tomatoes</h1><p>A long paragraph about balcony tomatoes: which pots, how much sun and when to water them.</p>');
  res.statusCode = 503; res.end('');
});
standIn.asked = [];
test('one answer: at least the minimum, at most the maximum over all its searches, and a new answer starts anew', async (t) => {
  await new Promise((r) => { standIn.listen(0, '127.0.0.1', r); }); t.after(() => { delete process.env.COMEDY_SEARCH_SOURCES; standIn.closeAllConnections?.(); standIn.close(); });
  process.env.COMEDY_SEARCH_SOURCES = `http://127.0.0.1:${standIn.address().port}`; const { createWebSearch } = await import('../../lib/websearch.js');
  const settings = { webResults: { min: 3, max: 8 } }; const { webSearch } = createWebSearch({ getSettings: () => settings });
  const q = 'grow tomatoes balcony'; const a = await webSearch(q, { turn: 'answer-1' }); assert.equal(a.results.length, 3); assert.equal(a.full, false); assert.match(a.results[0].snippet, /which pots/); assert.deepEqual(a.from, ['Bing']);
  const b = await webSearch(`${q} sun`, { turn: 'answer-1', count: 50 }); assert.equal(b.results.length, 5, 'what is left of 8'); 
  const c = await webSearch(`${q} water`, { turn: 'answer-1' }); assert.ok(c.results.length <= 3);
  // Two at the same time share what is left.
  const two = await Promise.all([webSearch(`${q} pots`, { turn: 'answer-2', count: 6 }), webSearch(`${q} shade`, { turn: 'answer-2', count: 6 })]); assert.equal(two[0].results.length + two[1].results.length, 8);
  settings.webResults = { min: 1, max: 1 }; const one = await webSearch(`${q} seeds`, { turn: 'answer-3' }); assert.equal(one.results.length, 1); assert.equal(one.full, true);
  standIn.asked.length = 0; const none = await webSearch(`${q} soil`, { turn: 'answer-3' }); assert.deepEqual([none.results.length, none.full, standIn.asked.length], [0, true, 0], 'not even asked');
  assert.equal((await webSearch(`${q} soil`, { turn: 'answer-4' })).results.length, 1);
  // The same question again within minutes: nobody is asked.
  standIn.asked.length = 0; assert.equal((await webSearch(`${q} soil`, { turn: 'answer-5' })).results.length, 1); assert.equal(standIn.asked.length, 0);
  // Custom numbers go past the slider.
  settings.webResults = { min: 24, max: 80, custom: true }; assert.equal((await webSearch(`${q} many`, { turn: 'answer-6' })).results.length, 24);
  // With "Allowed Sites Only", pages of other sites are not opened.
  settings.webResults = { min: 3, max: 9 }; standIn.asked.length = 0; const shut = await webSearch(`${q} allowed`, { turn: 'answer-7', mayRead: () => false }); assert.equal(shut.results.length, 3); assert.ok(!standIn.asked.some((u) => /example\.org/.test(u))); assert.match(shut.results[0].snippet, /Pots, sun and water/);
});

test('the tool, the settings and the terminal know about it', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  assert.match(read('public/coretools.js'), /web_search: tool\([\s\S]{0,900}?count: whole\(/); assert.match(read('server.js'), /webResults: WEB_RESULTS/); assert.match(read('server.js'), /k === 'webResults' \? normalizeWebResults\(v\)/);
  // Everything that searches says for which answer: else its results would not be counted.
  assert.doesNotMatch(read('cli.js'), /srv\.webSearch\((?:query|gap\.\w+)\)/); assert.equal((read('public/app.js').match(/'\/api\/search'/g) || []).length, 1, 'only searchWeb asks');
});
