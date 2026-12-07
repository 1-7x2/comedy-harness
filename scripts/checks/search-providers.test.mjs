// Checks for Step 30.3: the extra web_search providers (lib/searchproviders.js) — SearXNG, Exa, Kagi, Perplexity —
// against local mock servers only (no real network), the sealed-key slots, and server.js webSearch using a
// configured SearXNG instance first. Run: node --test scripts/checks/search-providers.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { searchSearXNG, searchExa, searchKagi, searchPerplexity, searxngSearchUrl } from '../../lib/searchproviders.js';
import { secretSlots } from '../../lib/secrets.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-search-check-'));
const clean = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
// Like server.js searchFetch ({ status, text }); the mock always answers, so no Secure DNS retry is involved.
const fetcher = async (url, { method = 'GET', headers = {}, body, timeout = 8000 } = {}) => {
  const r = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(timeout) });
  return { status: r.status, text: await r.text() };
};
const mocks = [];
async function mock(handler) {
  const s = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => handler(req, res, new URL(req.url, 'http://mock.local'), b));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const m = { base: `http://127.0.0.1:${s.address().port}`, hits: [], close: () => new Promise((r) => s.close(r)) };
  mocks.push(m);
  return m;
}
const json = (res, obj, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

let srv = null;
async function server() {
  if (srv) return srv;
  process.env.COMEDY_NO_LISTEN = '1';
  process.env.COMEDY_DATA = path.join(tmp, 'data');
  process.env.COMEDY_OBSIDIAN_DATA_BASE = path.join(tmp, 'obsidian');
  process.env.COMEDY_PLAIN_KEYS = '1';
  srv = await import(pathToFileURL(path.join(ROOT, 'server.js')).href);
  await srv.ready;
  return srv;
}
test.after(async () => {
  srv?.stopMcp?.(); srv?.stopRea?.();
  for (const m of mocks) await m.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('searxngSearchUrl: base URL with or without /search and trailing slash', () => {
  assert.equal(searxngSearchUrl('http://localhost:8080', 'a b'), 'http://localhost:8080/search?q=a%20b&format=json');
  assert.equal(searxngSearchUrl('http://localhost:8080/', 'x'), 'http://localhost:8080/search?q=x&format=json');
  assert.equal(searxngSearchUrl('https://searx.example.org/search', 'x'), 'https://searx.example.org/search?q=x&format=json');
});

test('SearXNG: JSON results mapped, cleaned, capped; an HTTP error throws', async () => {
  const m = await mock((req, res, url) => {
    m.hits.push(url.pathname + url.search);
    if (url.searchParams.get('format') !== 'json') return json(res, { error: 'no json format' }, 403);
    json(res, { results: [
      { title: '<b>Light reactions</b>', url: 'https://a.example/1', content: 'Photosynthesis  light   reaction text.' },
      { title: 'Second', url: 'https://a.example/2', content: 'more' },
      { title: 'Third', url: 'https://a.example/3', content: 'more' },
      { title: 'No url', content: 'dropped' },
    ] });
  });
  const r = await searchSearXNG('photosynthesis light reaction', m.base, 2, { fetch: fetcher, clean });
  assert.deepEqual(r, [
    { title: 'Light reactions', url: 'https://a.example/1', snippet: 'Photosynthesis light reaction text.', provider: 'SearXNG' },
    { title: 'Second', url: 'https://a.example/2', snippet: 'more', provider: 'SearXNG' },
  ]);
  assert.ok(m.hits[0].startsWith('/search?q='));
  const bad = await mock((req, res) => json(res, {}, 500));
  await assert.rejects(() => searchSearXNG('x', bad.base, 5, { fetch: fetcher, clean }), /HTTP 500/);
});

test('Exa: POST with x-api-key and numResults; results carry the page text', async () => {
  let seen = null;
  const m = await mock((req, res, url, body) => {
    seen = { method: req.method, key: req.headers['x-api-key'], body: JSON.parse(body) };
    json(res, { results: [{ title: 'A', url: 'https://a.example', text: 'the  text' }, { title: 'B', url: 'https://b.example', summary: 'fallback summary' }] });
  });
  const r = await searchExa('quantum computing', 'exa-key-1', 5, { fetch: fetcher, clean, base: m.base });
  assert.equal(seen.method, 'POST');
  assert.equal(seen.key, 'exa-key-1');
  assert.equal(seen.body.query, 'quantum computing');
  assert.equal(seen.body.numResults, 5);
  assert.deepEqual(r.map((x) => [x.provider, x.snippet]), [['Exa', 'the text'], ['Exa', 'fallback summary']]);
});

test('Kagi: Bot token; only web results (t: 0), title and snippet mapped', async () => {
  let auth = '';
  const m = await mock((req, res) => {
    auth = req.headers.authorization || '';
    json(res, { data: [
      { t: 0, u: 'https://a.example', ti: 'Result A', s: 'snippet a' },
      { t: 1, u: 'https://news.example', ti: 'News', s: 'not a web result' },
      { t: 0, u: 'https://b.example', ti: 'Result B', s: 'snippet b' },
    ] });
  });
  const r = await searchKagi('kagi query', 'kagi-token', 5, { fetch: fetcher, clean, base: m.base });
  assert.equal(auth, 'Bot kagi-token');
  assert.deepEqual(r.map((x) => [x.title, x.url, x.provider]), [['Result A', 'https://a.example', 'Kagi'], ['Result B', 'https://b.example', 'Kagi']]);
});

test('Perplexity: citations become results with the answer as snippet; no citations = one answer result', async () => {
  const m = await mock((req, res, url, body) => {
    const b = JSON.parse(body);
    assert.equal(req.headers.authorization, 'Bearer pplx-key');
    assert.equal(b.model, 'sonar');
    if (String(b.messages.at(-1).content).includes('nocites')) return json(res, { choices: [{ message: { content: 'Just  an answer.' } }] });
    if (String(b.messages.at(-1).content).includes('empty')) return json(res, { choices: [{ message: { content: '' } }] });
    json(res, { choices: [{ message: { content: 'The answer about things.' } }], citations: ['https://c.example/1', 'https://c.example/2', 'not-a-url'] });
  });
  const r = await searchPerplexity('things', 'pplx-key', 5, { fetch: fetcher, base: m.base });
  assert.deepEqual(r.map((x) => x.url), ['https://c.example/1', 'https://c.example/2']);
  assert.equal(r[0].snippet, 'The answer about things.');
  assert.equal(r[0].provider, 'Perplexity');
  const one = await searchPerplexity('nocites', 'pplx-key', 5, { fetch: fetcher, base: m.base });
  assert.equal(one.length, 1);
  assert.equal(one[0].snippet, 'Just an answer.');
  assert.deepEqual(await searchPerplexity('empty', 'pplx-key', 5, { fetch: fetcher, base: m.base }), []);
});

test('the new keys are sealed slots like tavily/brave (lib/secrets.js secretSlots)', () => {
  const slots = secretSlots({ searchKeys: { tavily: 't', exa: 'e', kagi: 'k', perplexity: 'p' } });
  assert.deepEqual(slots.map(([, , p]) => p).sort(), ['searchKeys/exa', 'searchKeys/kagi', 'searchKeys/perplexity', 'searchKeys/tavily']);
});

test('webSearch asks a configured SearXNG instance first and returns its results (mock only)', async () => {
  const s = await server();
  const m = await mock((req, res, url) => {
    m.hits.push(url.pathname);
    const q = url.searchParams.get('q') || '';
    json(res, { results: Array.from({ length: 5 }, (_, i) => ({ title: `Photosynthesis light reaction ${i}`, url: `https://p.example/${i}`, content: `About the ${q} in plants.` })) });
  });
  const was = s.settings.searxngUrl;
  s.settings.searxngUrl = m.base;
  try {
    const r = await s.webSearch('photosynthesis light reaction', 5);
    assert.ok(r.results.length >= 5, 'all five mock results kept');
    assert.ok(r.results.every((x) => x.provider === 'SearXNG'), 'SearXNG answered first');
    assert.ok(!r.errors.SearXNG);
    assert.deepEqual(m.hits, ['/search'], 'one request, to the mock only');
  } finally { s.settings.searxngUrl = was; }
});
