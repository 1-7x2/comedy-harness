// "Only this website", "only from this week", only news, and how old a page is (roadmap item T54); asking a page a question, and several
// pages in one call (T58). Before, a model that knew allowed_domains or recency from another app heard that they don't exist, the day an
// engine sends was thrown away, and a long manual came with its first 40,000 letters. No check goes online.
// Run: node --test scripts/checks/search-wishes.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createFindingTools, aboutQuestion } from '../../lib/tools/finding.js';
import { createLocalSearch } from '../../lib/localsearch.js';
import { dayIn, pageDate } from '../../lib/pagedate.js';
import { SOURCES, withSites } from '../../lib/searchsources.js';
import { searchExa, searchKagi, searchPerplexity, searchSearXNG } from '../../lib/searchproviders.js';
import { needsApproval } from '../../public/approval.js';
import { CORE } from '../../public/coretools.js';
import { matchRule } from '../../public/permrules.js';
import { daysOf, fitsIn, isNarrow, narrowOf, narrowWords, onSite, siteOf } from '../../public/searchnarrow.js';
import { resultsText } from '../../public/searchwords.js';
import { repairToolCall } from '../../public/toolrepair.js';
import { MOST_PAGES, allUrls, linksToRead, urlsOf } from '../../public/weburls.js';

const closers = []; after(() => closers.forEach((c) => c())); const NOW = Date.parse('2027-01-02T12:00:00Z'); const ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const fix = (name, args) => repairToolCall({ id: '1', name, args }, [{ name, ...CORE[name] }]); const source = (id) => SOURCES.find((s) => s.id === id);

// A website with a long manual (made before the first test: a server made between two of them outlives the clean-up)
const manual = `# File system\n\n${Array.from({ length: 60 }, (_, i) => `- [fs.call${i}](#call${i}) [fs.statfs](#statfs)`).join('\n')}\n\n${Array.from({ length: 300 }, (_, i) => `## fs.call${i}(path)\n\nDoes the work number ${i} for a file. ${'It takes a while and says when it is over. '.repeat(3)}\n`).join('\n')}\n## fs.statfs(path)\n\nSays how much free disk space there is, in blocks.\n\n${'More words. '.repeat(400)}`;
const site = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname === '/gone') { r.writeHead(500); r.end('no'); return; } if (u.pathname === '/slow') return; r.writeHead(200, { 'content-type': u.pathname === '/plain' ? 'text/plain' : 'text/html' }); r.end(u.pathname === '/plain' ? manual : `<html><head><title>${u.pathname}</title><meta name="date" content="2026-12-30"></head><body><p>${`This is the page ${u.pathname} about cats. `.repeat(u.pathname === '/long' ? 2000 : 20)}</p></body></html>`); });
const port = await new Promise((ok) => { site.listen(0, '127.0.0.1', () => ok(site.address().port)); }); closers.push(() => { site.closeAllConnections(); site.close(); });

test('the wishes, under every name a model knows them by', () => {
  for (const args of [{ query: 'x', allowed_domains: ['nodejs.org'], recency: 'week' }, { q: 'x', domains: 'https://www.nodejs.org/', time_range: 'past week' }, { query: 'x', include_domains: '["nodejs.org"]', freshness: 'pw' }, { search_query: 'x', website: 'nodejs.org', days: 7 }, { query: 'x', site: 'nodejs.org', since: 'week' }]) { const c = fix('web_search', args); assert.ok(!c.error && !c.ignored, JSON.stringify(c)); const n = narrowOf(c.args, c.args.queries, NOW); assert.deepEqual([n.sites, n.since, n.days], [['nodejs.org'], 'week', 7], JSON.stringify(args)); }
  assert.deepEqual(fix('web_search', { query: 'x', topic: 'news', blocked_domains: ['a.com'] }).args, { queries: ['x'], type: 'news', not_site: ['a.com'] }); assert.equal(fix('web_search', { query: 'x', topic: 'general' }).args.type, undefined);
  for (const [v, is] of [['day', 1], ['pw', 7], ['7d', 7], ['last 30 days', 30], [30, 30], ['past_year', 366], ['24h', 1], ['3 weeks', 21], ['qdr:m', 31], ['any', 0], ['', 0], [null, 0], ['whenever', 0], ['2026-12-25', 9], ['2031-01-01', 0], [-4, 0]]) assert.equal(daysOf(v, NOW), is, String(v));
  for (const [v, is] of [['https://www.nodejs.org/en/', 'nodejs.org/en'], ['*.python.org', 'python.org'], ['site:a.b.co', 'a.b.co'], ['not a site', ''], ['localhost', ''], ['file:///c:/x', ''], ['', ''], ['javascript:alert(1)', '']]) assert.equal(siteOf(v), is, v);
  const n = narrowOf({}, ['(site:a.com OR site:b.org) cats -site:c.net', 'cats and dogs']); assert.deepEqual([n.queries, n.sites, n.not], [['cats', 'cats and dogs'], ['a.com', 'b.org'], ['c.net']]); assert.deepEqual(narrowOf({}, ['this OR that', 'website: how']).queries, ['this OR that', 'website: how']); assert.equal(isNarrow(narrowOf({}, ['cats'])), false);
  assert.equal(narrowWords(narrowOf({ site: 'a.com, b.org', since: 'month' }, ['x'])), 'from a.com or b.org, not older than a month'); assert.match(narrowOf({ site: 'nowhere', since: 'whenever' }, ['x']).lost.join(), /"nowhere" is no website.*"whenever" is not understood/); assert.deepEqual([onSite('https://docs.nodejs.org/x', ['nodejs.org']), onSite('https://notnodejs.org', ['nodejs.org']), onSite('https://nodejs.org/en', ['nodejs.org/api']), onSite('::', ['a.b'])], [true, false, false, false]);
});

test('each engine is asked in its own words, and one that can’t is left out', async () => {
  const o = { lang: 'en', sites: ['nodejs.org'], since: 'week' }; const url = (id, more = {}) => decodeURIComponent(source(id).ask('fs', 0, { ...o, ...more }).url); assert.match(url('duckduckgo'), /q=fs site:nodejs\.org&df=w$/); assert.match(url('bing'), /q=fs site:nodejs\.org&.*adlt=strict&filters=ex1:"ez2"$/); assert.match(url('yahoo-japan'), /vd=w/); assert.match(url('seznam'), /q=fs site:nodejs\.org&/); assert.match(url('bing-news'), /qft=interval="8"/); assert.match(url('bing', { since: 'year' }), /ez5_\d{5}_\d{5}/);
  assert.equal(withSites('q', { sites: ['a.com', 'b.org'], not: ['c.net'] }), 'q (site:a.com OR site:b.org) -site:c.net'); assert.equal(source('bing-news').when('boil an egg', 'en', { news: true }), true);
  const asked = []; const page = (list) => `<rss>${list.map(([t, u, d]) => `<item><title>${t}</title><link>${u}</link><description>${d || ''}</description></item>`).join('')}</rss>`;
  const local = createLocalSearch({ sources: SOURCES.filter((s) => ['bing', 'mwmbl', 'seznam', 'yahoo-japan'].includes(s.id)), fetch: async (u) => { const id = /mwmbl/.test(u) ? 'mwmbl' : /seznam/.test(u) ? 'seznam' : /yahoo/.test(u) ? 'yahoo' : 'bing'; asked.push(id); return { status: 200, text: id === 'bing' ? page([['File system', 'https://nodejs.org/api/fs.html'], ['Something else', 'https://junk.example.com/1'], ['More', 'https://docs.nodejs.org/x']]) : id === 'yahoo' ? `<script id="__NEXT_DATA__">${JSON.stringify({ props: { pageProps: { initialProps: { pageData: { algos: [{ title: 'Old', url: 'https://nodejs.org/old', bylinedate: 1500000000 }, { title: 'New', url: 'https://nodejs.org/new', bylinedate: Math.floor(Date.now() / 1000) - 86400 }] } } } } })}</script>` : '[]' }; } });
  const got = await local.search('fs', { want: 6, narrow: narrowOf({ site: 'nodejs.org', since: 'week' }, ['fs']) }); assert.deepEqual([...new Set(asked)].sort(), ['bing', 'yahoo'], 'who can’t tell the age isn’t asked'); assert.deepEqual(got.results.map((r) => r.url).sort(), ['https://docs.nodejs.org/x', 'https://nodejs.org/api/fs.html', 'https://nodejs.org/new']); assert.equal(got.results.find((r) => /new$/.test(r.url)).date, ago(1));
  asked.length = 0; await local.search('fs', { want: 6, narrow: narrowOf({ site: 'nodejs.org' }, ['fs']) }); assert.ok(asked.includes('seznam') && !asked.includes('mwmbl')); assert.ok(fitsIn({ url: 'https://a.com/x' }, narrowOf({ since: 'day' }, ['x'])), 'a page without a day may stay'); assert.equal(fitsIn({ url: 'https://a.com/x', date: ago(5) }, narrowOf({ since: 'day' }, ['x'])), false);
});

test('the services with a key get the same wishes', async () => {
  const sent = []; const fetch = async (url, o = {}) => { sent.push([decodeURIComponent(url), o.body ? JSON.parse(o.body) : null]); return { status: 200, text: JSON.stringify({ results: [{ title: 'T', url: 'https://nodejs.org/a', text: 'x', content: 'x', publishedDate: '2026-12-30T01:00:00Z' }], data: [{ t: 0, url: 'https://nodejs.org/a', u: 'https://nodejs.org/a', title: 'T', snippet: 's', published: '2026-12-30' }], choices: [{ message: { content: 'A' } }], citations: ['https://nodejs.org/a'] }) }; };
  const tools = { fetch, clean: (s) => s }; const n = narrowOf({ site: 'nodejs.org/api', not_site: 'x.com', since: 'week' }, ['q']); const list = [await searchSearXNG('q', 'http://s', 3, tools, n), await searchExa('q', 'k', 3, tools, n), await searchKagi('q', 'k', 3, tools, n), await searchPerplexity('q', 'k', 3, tools, n)];
  assert.match(sent[0][0], /q=q site:nodejs\.org\/api -site:x\.com&.*time_range=week/); assert.deepEqual([sent[1][1].includeDomains, sent[1][1].excludeDomains, sent[1][1].startPublishedDate.slice(0, 10)], [['nodejs.org'], ['x.com'], ago(7)]); assert.match(sent[2][0], new RegExp(`site:nodejs.org/api -site:x.com after:${ago(7)}`)); assert.deepEqual([sent[3][1].search_domain_filter, sent[3][1].search_recency_filter], [['nodejs.org', '-x.com'], 'week']); assert.deepEqual(list.slice(0, 3).map((l) => l[0].date), Array(3).fill('2026-12-30')); assert.ok(!('date' in list[3][0]));
  sent.length = 0; await searchExa('q', 'k', 3, tools); assert.deepEqual(Object.keys(sent[0][1]), ['query', 'numResults', 'contents'], 'without a wish nothing changes');
});

test('how old a page is, from what it says about itself', () => {
  const H = (x) => `<html><head>${x}</head><body>In 2019 it was 2019-01-01.</body></html>`;
  for (const [x, is] of [['<meta property="article:published_time" content="2026-12-30T10:00:00+01:00">', '2026-12-30'], ["<meta content='2024-05-01' name='date'><meta property=article:modified_time content=2026-01-09>", '2026-01-09'], ['<script type="application/ld+json">{"datePublished":"Dec 5, 2025","dateModified":"2026-02-03"}</script>', '2026-02-03'], ['<time class="entry-date" datetime="2020-01-02">x</time>', '2020-01-02'], ['<time datetime="2020-01-02">x</time>', ''], ['<meta name="date" content="2031-01-01">', ''], ['<meta name="date" content="soon">', ''], ['<meta name="viewport" content="2020-01-01">', ''], ['', '']]) assert.equal(pageDate(H(x), NOW), is, x);
  assert.equal(pageDate(null), ''); assert.equal(pageDate('<meta '.repeat(20000), NOW), ''); assert.equal(dayIn('20261301', NOW), ''); assert.equal(resultsText([{ title: 'A', url: 'https://a.b', snippet: 's', date: '2026-12-30' }, { title: 'B', url: 'https://c.d', snippet: 't' }]), '[1] A (2026-12-30)\nhttps://a.b\ns\n\n[2] B\nhttps://c.d\nt');
});

const shown = []; const { web_fetch: read } = createFindingTools({ blockedAddress: (u) => (/\/blocked/.test(u) ? 'not that one' : ''), showFetched: (_s, u) => { shown.push(u); return { url: u }; }, getBrowserState: () => ({}), keepWebFile: async () => '', clip: (x) => x, live: {} }); const at = (p) => `http://127.0.0.1:${port}${p}`;

test('a question to a long page brings its parts, with line numbers that offset takes', async () => {
  const c = fix('web_fetch', { url: at('/plain'), prompt: 'how much free disk space is there?' }); assert.equal(c.args.question, 'how much free disk space is there?'); const r = await read(c.args, '', {}); assert.ok(r.text.length < 14000, `${r.text.length}`); assert.match(r.text, /Only the parts about "how much free/); assert.match(r.text, /## fs\.statfs\(path\)\s+Says how much free disk space/); assert.doesNotMatch(r.text, /call5\]\(#/, 'the table of contents is no answer');
  const line = Number(/\[lines (\d+)-/.exec((await read({ url: at('/plain'), question: 'fs.statfs' }, '', {})).text)[1]); assert.match((await read({ url: at('/plain'), offset: line, limit: 1 }, '', {})).text, /## fs\.statfs\(path\)/); const named = await read({ url: at('/plain'), question: 'fs.call17' }, '', {}); assert.match(named.text, /\[lines \d+-\d+\]\n## fs\.call17\(path\)/);
  assert.match((await read({ url: at('/plain'), question: 'zebra crossing' }, '', {})).text, /Nothing on this page has the words of "zebra crossing"[\s\S]*# File system/); assert.match((await read({ url: at('/short'), question: 'cats' }, '', {})).text, /Title: \/short\nDate: 2026-12-30 \(published or last changed\)\n\n[\s\S]*This is the page \/short/); assert.equal(aboutQuestion('x', {}), null); assert.equal(aboutQuestion('x'.repeat(9000), { question: 'y', offset: 2 }), null); assert.match(aboutQuestion('word '.repeat(9000), { question: 'word' }, 3000), /word/);
});

test('several pages at once: each has its part, one that fails doesn’t take the others along', async () => {
  const c = fix('web_fetch', { urls: [at('/a'), at('/b'), at('/gone'), at('/blocked')], query: 'cats' }); assert.ok(!c.error, c.error); assert.equal(c.args.url, at('/a')); shown.length = 0; const r = await read(c.args, '', {}); assert.match(r.text, /=== Page 1 of 4 ===[\s\S]*the page \/a[\s\S]*=== Page 2 of 4 ===[\s\S]*the page \/b[\s\S]*=== Page 4 of 4 ===\n\S+\/blocked\nNot read: .*not that one/); assert.deepEqual(shown, [at('/a')], 'one of them shows in the Browser tab');
  const long = await read({ urls: [at('/long'), at('/long?2'), at('/long?3')] }, '', {}); assert.ok(long.text.length < 41000 && long.text.length > 30000, `${long.text.length}`); await assert.rejects(read({ urls: [at('/blocked/1'), at('/blocked/2')] }, '', {}), /not that one/); await assert.rejects(read({}, '', {}), /url is required/);
  const many = Array.from({ length: 9 }, (_, i) => at(`/n${i}`)); assert.match((await read({ urls: many }, '', {})).text, new RegExp(`Page ${MOST_PAGES} of ${MOST_PAGES}[\\s\\S]*Only ${MOST_PAGES} at once: not read .*/n6.*/n8`)); const stop = new AbortController(); setTimeout(() => stop.abort(), 50); await assert.rejects(read({ urls: [at('/slow'), at('/slow?2')] }, '', { signal: stop.signal }));
  assert.deepEqual(allUrls({ url: 'https://a.com/x,y https://b.org', urls: '["https://c.net","https://a.com/x,y"]' }), ['https://a.com/x,y', 'https://b.org', 'https://c.net']); assert.equal(urlsOf({ urls: many }).length, MOST_PAGES); assert.deepEqual(allUrls({ urls: [{ url: 'https://d.io' }, null, 5] }), ['https://d.io', '5']);
});

test('the last address of a call is held to the rules like the first', () => {
  const args = { url: 'https://good.com/a', urls: ['https://good.com/a', 'https://bad.com/b'] }; assert.equal(matchRule('deny web_fetch(domain:bad.com)', 'web_fetch', args, '')?.decision, 'deny'); assert.equal(matchRule('allow web_fetch(domain:good.com)', 'web_fetch', args, ''), null, 'allowed when all of them are'); assert.equal(matchRule('allow web_fetch(domain:good.com)', 'web_fetch', { url: 'https://good.com/a' }, '')?.decision, 'allow');
  const ctx = { preset: 'workspace', internetAccess: 'allowlist', allowlistDomains: ['good.com'], inside: () => true, grants: [] }; assert.equal(needsApproval({ name: 'web_fetch', args }, ctx), true); assert.equal(needsApproval({ name: 'web_fetch', args: { url: 'https://good.com/a', urls: ['https://good.com/a', 'https://www.good.com/b'] } }, ctx), false); assert.equal(needsApproval({ name: 'web_fetch', args: { url: 'https://bad.com' } }, ctx), true);
});

test('"download this link": a file is not read as a page first; a page that is talked about still is', () => {
  const L = (...u) => u.map((href) => ({ href })); const left = (said, ...u) => linksToRead(L(...u), said).map((l) => l.href);
  assert.deepEqual(left('download https://a.test/manual.pdf', 'https://a.test/manual.pdf'), []); assert.deepEqual(left('Download this', 'https://a.test/x.zip?v=2', 'https://a.test/page.html', 'https://a.test/downloads', 'https://a.test'), ['https://a.test/page.html', 'https://a.test/downloads', 'https://a.test']);
  assert.deepEqual(left('what does https://a.test/manual.pdf say', 'https://a.test/manual.pdf'), ['https://a.test/manual.pdf']);
});
