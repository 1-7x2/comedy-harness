// "what is the newest version of node.js?" took a small model four searches, and the pages spoke of version 7 (2026-12-31). One place
// knows versions exactly (lib/exactplaces.js). It is asked beside the search engines, only for a question about a version.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { asksVersion, createExactPlaces, packageIn, productIn, versionsText } from '../../lib/exactplaces.js';
import { createWebSearch } from '../../lib/websearch.js';
import { dateNote } from '../../public/datenote.js';

const NODE = [{ cycle: '26', releaseDate: '2026-04-20', lts: '2026-10-20', eol: '2029-04-30', latest: '26.15.1', latestReleaseDate: '2026-12-17' }, { cycle: '25', eol: '2026-06-01', latest: '25.9.0', latestReleaseDate: '2026-04-01' }, { cycle: '24', lts: true, eol: '2028-04-30', latest: '24.24.0', latestReleaseDate: '2026-12-09' }];
const ALL = ['nodejs', 'python', 'ubuntu', 'go', 'windows', 'react', 'next', 'internet-explorer'];
test('which questions are about a version, and of what', () => {
  for (const [q, p] of [['what is the newest version of node.js?', 'nodejs'], ['latest stable version of Python', 'python'], ['ubuntu latest lts release', 'ubuntu'], ['apa versi terbaru nodejs', 'nodejs'], ['Node.js の最新バージョン', 'nodejs'], ['latest version of go', 'go'], ['is windows 11 the latest version', 'windows']]) { assert.ok(asksVersion(q), q); assert.equal(productIn(q, ALL), p, q); }
  for (const q of ['why are trees green', 'who made minecraft', 'the latest news', 'install node']) assert.ok(!asksVersion(q), q);
  assert.equal(productIn('the newest version I can go to', ALL), ''); assert.equal(productIn('what version comes next of the latest game', ALL), '');
  assert.equal(packageIn('newest version of npm package express'), 'express'); assert.equal(packageIn('latest version of @a/b on npm'), '@a/b'); assert.equal(packageIn('current version of npm'), '');
});
test('the answer says the newest one and what still gets updates', async () => {
  assert.equal(versionsText(NODE, new Date('2027-01-01')), 'The newest version is 26.15.1, from 17 December 2026. All that still get updates: 26 (newest: 26.15.1, 17 December 2026), long-term support, updates until 30 April 2029; 24 (newest: 24.24.0, 9 December 2026), long-term support, updates until 30 April 2028.');
  const asked = []; const exact = createExactPlaces({ fetch: async (url) => { asked.push(url); return { status: 200, text: JSON.stringify(/all\.json/.test(url) ? ALL : NODE) }; } });
  assert.match((await exact('newest version of node.js')).snippet, /26\.15\.1/); await exact('newest version of node.js'); assert.equal(asked.filter((u) => /all\.json/.test(u)).length, 1, 'the list is asked for once a day'); asked.length = 0;
  assert.equal(await exact('why is the sky blue'), null); assert.equal(await exact('newest version of node.js', { mayRead: () => false }), null, 'Allowed Sites Only'); assert.deepEqual(asked, []);
  assert.equal(await createExactPlaces({ fetch: async () => { throw new Error('offline'); } })('newest version of node.js'), null);
});
test('it stands first in the results of a search', async (t) => {
  const srv = http.createServer((req, res) => { const u = new URL(req.url, 'http://x').searchParams.get('for') || ''; if (/all\.json/.test(u)) return res.end(JSON.stringify(ALL)); if (/endoflife/.test(u)) return res.end(JSON.stringify(NODE)); if (/www\.bing\.com/.test(u)) return res.end(`<rss><channel>${Array.from({ length: 6 }, (_, i) => `<item><title>Newest version of node.js ${i}</title><link>https://n${i}.example.org/</link><description>node.js version</description></item>`).join('')}</channel></rss>`); res.statusCode = 503; res.end(''); });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); }); t.after(() => { delete process.env.COMEDY_SEARCH_SOURCES; srv.closeAllConnections?.(); srv.close(); }); process.env.COMEDY_SEARCH_SOURCES = `http://127.0.0.1:${srv.address().port}`;
  const { webSearch } = createWebSearch({ getSettings: () => ({ webResults: { min: 3, max: 9 } }) }); const r = await webSearch('newest version of node.js'); assert.equal(r.results.length, 3); assert.equal(r.results[0].provider, 'endoflife.date'); assert.match(r.results[1].url, /example\.org/);
});
test('a word like "yesterday" comes with its date', () => {
  const now = new Date(2027, 0, 1); assert.match(dateNote(now, 'what was the weather like in jakarta yesterday'), /today is Fri Jan 01 2027, yesterday was Thu Dec 31 2026\./); assert.match(dateNote(now, 'cuaca besok'), /tomorrow is Sat Jan 02 2027/); assert.match(dateNote(now), /today is Fri Jan 01 2027\. It/); assert.doesNotMatch(dateNote(now, 'guten Morgen'), /tomorrow/);
});
