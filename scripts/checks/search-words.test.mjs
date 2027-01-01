// What is searched for (2027-01-01). "why are trees green?" was put into the search word for word, by the app and by small models,
// and brought the Australian green tree frog; "who are the voice actors?" in a chat about Minecraft was searched without Minecraft.
// Now the chat's own model writes several searches, each from another side (public/searchwords.js), and web_search takes a list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isCopy, nearSearch, partsOf, readSearches, resultsText, sameSearchText, searchList, tidySearch, worthRewriting, writerMessages, writeSearches } from '../../public/searchwords.js';
import { followUpSearch, isWorking, runTurnLoop, searchFirstQuery } from '../../public/turnloop.js';
import { CORE } from '../../public/coretools.js';
import { compactTool } from '../../public/schema.js';
import { repairToolCall } from '../../public/toolrepair.js';
import { matchRule } from '../../public/permrules.js';
import { messageSteps } from '../../public/thoughtline.js';
import { createWebSearch } from '../../lib/websearch.js';
import { createLocalSearch, listFits, mostlyAbout } from '../../lib/localsearch.js';
import { summarizeToolArgs } from '../../lib/cli-ui.js';
import http from 'node:http';

const HK = [{ role: 'user', text: 'Who made Hollow Knight?' }, { role: 'assistant', text: 'Team Cherry, a small studio from Adelaide.' }];
test('the searches are not the question again, and no made-up name comes first', () => {
  assert.ok(isCopy('why are trees green', 'Why are trees green?')); assert.ok(isCopy('trees green why', 'why are trees green?')); assert.ok(isCopy('空はなぜ青い', '空はなぜ青い？')); assert.ok(!isCopy('what causes tree leaves to be green', 'why are trees green?'));
  assert.deepEqual(readSearches('1. "what causes tree leaves to be green"\n2. chlorophyll light absorption\n3. why are trees green', { asked: 'why are trees green?' }), ['what causes tree leaves to be green', 'chlorophyll light absorption']);
  assert.deepEqual(readSearches('- Hollow Knight soundtrack by Marcin Przybylowicz\n- Hollow Knight music composer', { asked: 'who composed the music in it?', talk: HK.map((x) => x.text).join(' ') }), ['Hollow Knight music composer', 'Hollow Knight soundtrack by Marcin Przybylowicz']);
  assert.deepEqual(readSearches('why are trees green', { asked: 'Why are trees green?' }), ['why are trees green'], 'better than nothing');
  assert.equal(tidySearch('why-is-the-sky-blue'), 'why is the sky blue'); assert.equal(tidySearch('**Search 2:** `a b`.'), 'a b'); assert.equal(tidySearch('site:nodejs.org release schedule'), 'site:nodejs.org release schedule');
});
test('the chat goes along, and when the model can\'t help, the question itself is searched', async () => {
  const m = writerMessages([...HK, { role: 'user', text: 'and when did the second one come out?' }], new Date(2027, 0, 1)); assert.match(m[1].content, /User: Who made Hollow Knight\?\nAssistant: Team Cherry[\s\S]*User: and when did the second one come out\?\n\n\(Today: 1 January 2027\.\) The 3 searches:$/);
  const turns = [{ role: 'user', text: 'why are trees green?' }];
  assert.deepEqual(await writeSearches(async () => 'tree leaves green cause\nchlorophyll reflects light', { turns, fallback: 'x' }), ['tree leaves green cause', 'chlorophyll reflects light']);
  assert.deepEqual(await writeSearches(async () => { throw new Error('no model'); }, { turns, fallback: 'why are trees green' }), ['why are trees green']); assert.deepEqual(await writeSearches(async () => '', { turns }), []);
  const t0 = Date.now(); assert.deepEqual(await writeSearches(() => new Promise(() => {}), { turns, fallback: 'y', ms: 60 }), ['y']); assert.ok(Date.now() - t0 < 2000);
  const ac = new AbortController(); setTimeout(() => ac.abort(), 30); await assert.rejects(writeSearches(() => new Promise(() => {}), { turns, fallback: 'y', signal: ac.signal }), undefined, 'Stop stops it');
});
test('follow-up questions are searched with what they are about; what isn\'t about the web isn\'t searched', () => {
  for (const q of ['and when did the second one come out?', 'who owns it now?', 'how many people live there?', 'dan siapa pembuatnya?']) { assert.ok(followUpSearch({ typed: q, prior: true }), q); assert.ok(!followUpSearch({ typed: q, prior: false }), q); assert.ok(!followUpSearch({ typed: q, prior: true, working: true }), q); }
  for (const q of ['can you explain it again?', 'what does it mean?', 'make it shorter', 'who are you?', 'when will you be done with it?', 'thanks for that']) assert.ok(!followUpSearch({ typed: q, prior: true }), q);
  assert.ok(isWorking(['web_search', 'edit_file'])); assert.ok(!isWorking(['web_search', 'web_fetch', '']));
  // Whole sentences with "that", "there" or "it" in them were no longer searched since 1.0.72.
  for (const q of ['search the web for the best pizza that is open now', 'how many episodes are there in breaking bad', 'is there a new season of severance?']) assert.ok(searchFirstQuery({ typed: q, raw: q, hasSearchTool: false, prior: false }), q);
  assert.ok(worthRewriting('why are trees green?')); assert.ok(!worthRewriting('Silksong characters')); assert.ok(!worthRewriting('weather jakarta'));
});
test('web_search takes a list, and every older way to write it', () => {
  const def = { name: 'web_search', ...CORE.web_search }; const args = (a) => repairToolCall({ id: '1', name: 'web_search', args: a }, [def]).args.queries;
  for (const [a, want] of [[{ query: 'a b' }, ['a b']], [{ queries: ['a', 'b', 'A'] }, ['a', 'b']], [{ q: 'x' }, ['x']], [{ queries: 'one\ntwo' }, ['one', 'two']], [{ query: '["a","b"]' }, ['a', 'b']], [{ queries: [{ query: 'x' }] }, ['x']]]) assert.deepEqual(args(a), want, JSON.stringify(a));
  assert.deepEqual(searchList({ query: '"exact phrase" site:x.y' }), ['"exact phrase" site:x.y']); assert.match(repairToolCall({ id: '1', name: 'web_search', args: {} }, [def]).error, /needs "queries"/);
  const tiny = compactTool(def, 'tiny').parameters.properties.queries; assert.match(tiny.description, /Example: "Why is my bread so dense\?" -> \["dense bread causes underproofed"/, 'the example reaches small models whole'); assert.ok(!('x-whole' in tiny)); assert.ok(!('x-whole' in compactTool(def, 'full').parameters.properties.queries));
  assert.equal(matchRule(['deny web_search(*secret*)'], 'web_search', { queries: ['cats', 'my secret plan'] })?.decision, 'deny', 'a rule holds for every one of them');
  assert.equal(summarizeToolArgs('web_search', { queries: ['a', 'b'] }), '"a", "b"'); assert.equal(summarizeToolArgs('web_search', { query: 'a' }), '"a"');
});

const R = (s, n) => ({ title: `${s} ${n}`, url: `https://${s}${n}.example.org/`, snippet: `About ${s}.` });
test('several searches are shown each with what it found', () => {
  const text = `${resultsText([{ ...R('one', 1), search: 'first side' }, { ...R('one', 2), search: 'first side' }, { ...R('two', 3), search: 'second “side”' }])}\n\n(Use only the results…)`;
  assert.match(text, /^Search “first side”:\n\[1\] one 1\nhttps:\/\/one1[\s\S]*\n\nSearch “second “side””:\n\[3\] two 3\n/); assert.deepEqual(partsOf(text, ['first side', 'second “side”', 'nothing']).map((p) => (p.text.match(/^\[\d\]/gm) || []).length), [2, 1, 0]);
  const steps = messageSteps({ role: 'assistant', toolCalls: [{ id: 'a', name: 'web_search', args: { queries: ['first side', 'second “side”'] } }] }, { result: () => ({ ok: true, content: text }) }); assert.deepEqual(steps.map((s) => [s.query, s.sites.length]), [['first side', 2], ['second “side”', 1]]);
  assert.equal(resultsText([R('one', 1)]), '[1] one 1\nhttps://one1.example.org/\nAbout one.');
});

const rss = (list) => `<?xml version="1.0"?><rss><channel>${list.map(([t, u, d]) => `<item><title>${t}</title><link>${u}</link><description>${d}</description></item>`).join('')}</channel></rss>`;
test('the server: the best of each side, no page twice, and no page again in the same answer', async (t) => {
  const asked = []; const stand = http.createServer((req, res) => { const u = new URL(new URL(req.url, 'http://x').searchParams.get('for')); asked.push(u.hostname); const q = u.searchParams.get('q') || ''; if (u.hostname === 'www.bing.com') return res.end(rss([[`${q} shared`, 'https://shared.example.org/', q], ...Array.from({ length: 6 }, (_, i) => [`${q} ${i}`, `https://${q.replace(/\W+/g, '')}${i}.example.org/`, q])])); res.statusCode = 503; res.end(''); });
  await new Promise((r) => { stand.listen(0, '127.0.0.1', r); }); t.after(() => { delete process.env.COMEDY_SEARCH_SOURCES; stand.closeAllConnections?.(); stand.close(); }); process.env.COMEDY_SEARCH_SOURCES = `http://127.0.0.1:${stand.address().port}`;
  const { webSearch } = createWebSearch({ getSettings: () => ({ webResults: { min: 5, max: 20 } }) });
  const a = await webSearch(['tree leaf green', 'chlorophyll light plant'], { turn: 'c/1', fresh: true }); const urls = a.results.map((r) => r.url); assert.equal(new Set(urls).size, urls.length); assert.equal(urls.filter((u) => /shared/.test(u)).length, 1); assert.ok(a.results.length >= 5); assert.deepEqual([...new Set(a.results.map((r) => r.search))], ['tree leaf green', 'chlorophyll light plant']);
  const b = await webSearch(['tree leaf green', 'green leaf color reason'], { turn: 'c/1', fresh: true }); assert.ok(b.results.every((r) => !urls.includes(r.url)), 'what it has already is not sent again'); assert.ok(b.known.some((x) => /shared/.test(x.url)), 'but named');
  const c = await webSearch('tree leaf green', { turn: 'c/2' }); assert.ok(c.results.some((r) => /shared/.test(r.url)), 'another answer gets everything');
  assert.equal((await webSearch(['a only one'], { turn: 'c/3' })).results[0].search, undefined);
});
test('a list that is mostly about the named thing counts; engines that want peace are asked by the first search only', async () => {
  const q = 'Minecraft settings to lower CPU GPU usage and heat'; const list = Array.from({ length: 10 }, (_, i) => ({ title: `Minecraft page ${i}`, snippet: 'Blocks and biomes', url: `https://m${i}.example.org`, fit: { ok: false, score: 0.2 } }));
  assert.ok(!listFits(list)); assert.ok(mostlyAbout(list, q)); assert.ok(listFits(list)); assert.ok(!mostlyAbout(list.map((x) => ({ ...x, title: 'Windows control panel', fit: { ok: false, score: 0 } })), q));
  const asked = []; const src = (id, easy) => ({ id, name: id, weight: 1, pages: 1, ...(easy ? { easy } : {}), ask: (x, n) => (n ? null : { url: `https://${id}.test/?q=${x}` }), read: () => Array.from({ length: 8 }, (_, i) => ({ title: `cat food ${i}`, url: `https://${id}${i}.example.org`, snippet: 'cat food' })) });
  const s = createLocalSearch({ fetch: async (u) => { asked.push(new URL(u).hostname); return { status: 200, text: 'x' }; }, sources: [src('shy', 60_000), src('one'), src('two')] });
  await s.search('cat food', { want: 5 }); await s.search('cat food brands', { want: 5 }); assert.deepEqual(asked.filter((h) => h === 'shy.test').length, 1); assert.equal(asked.filter((h) => h === 'one.test').length, 2);
});

test('a model that only repeats the question gets better words for it, and the call keeps them', async () => {
  const ran = []; const host = (asked, query) => { const log = []; let n = 0; return { log, aborted: () => false, tools: () => ({ tools: [], later: [] }), stepStart: async () => true, takeSteer: () => [], stepNotes: async () => {}, request: async () => [], compact: async () => false, newReply: () => ({ content: '', toolCalls: [] }), replayId: () => '', stream: async (r) => { if (n++) r.content = 'Because of chlorophyll.'; else r.toolCalls = [{ id: '1', name: 'web_search', args: { queries: [query] } }]; }, replyEnded() {}, noteFallback() {}, repair() {}, activate() {}, fixNames: (x) => x, evidence: () => '', recallLatest: () => null, webOn: () => false, commitReply: async () => {}, hasSteer: () => false, answered: () => false, parallelSafe: () => true, readOnly: () => true, formTeam() {}, afterGroup() {}, runHooks: async () => null, finishJob: async () => {}, openTodos: () => [], ctx: () => ({ mode: 'chat', canTools: true, tools: [], asked }), leave() {}, appendNote() {}, nudge() {}, stepLimit() {}, isLocal: () => true, notice() {}, writeSearches: async () => ['what causes tree leaves to be green', 'chlorophyll light'], runTool: async (tc) => { ran.push(tc.args.queries); return { ok: true, output: '[1] x\nhttps://x.example.org/\ny' }; }, toolResult: async (tc, r) => { log.push({ name: tc.name, args: tc.args, content: r.output, ok: true }); } }; };
  const go = async (asked, query) => { const h = host(asked, query); await runTurnLoop(new Proxy({ ...h, log: () => h.log }, { get: (o, k) => (k in o ? o[k] : () => undefined) }), { maxSteps: 3, asked, askedPlain: asked }); };
  await go('why are trees green?', 'why are trees green'); await go('why are trees green?', 'chlorophyll absorption spectrum'); assert.deepEqual(ran, [['what causes tree leaves to be green', 'chlorophyll light'], ['chlorophyll absorption spectrum']]);
});

// comedy:4b looked eight times for the voice actors of Minecraft Dungeons, each time in another order, and got the same pages (2027-01-02).
test('nearly the same search is known as the same, another question is not', () => {
  for (const [a, b] of [['Minecraft Dungeons voice actors cast', 'Minecraft Dungeons voice cast full list actors'], ['Minecraft Dungeons voice actors cast', 'Minecraft Dungeons voice actors complete list'], ['cats', 'Cat'], ['how to knead bread dough', 'bread dough knead'], ['木の葉 緑 理由', '木の葉緑理由']]) assert.ok(nearSearch(a, b) && nearSearch(b, a), a + ' | ' + b);
  for (const [a, b] of [['Minecraft Dungeons voice actors', 'Minecraft Dungeons II voice actors'], ['node 24 release date', 'node 22 release date'], ['node.js release date', 'node.js 24 release date'], ['population of Canberra 2025', 'population of Canberra 2024'], ['python list sort', 'python sort by key'], ['東京 天気', '大阪 天気'], ['severance season 3 release date', 'severance season 3 filming']]) assert.ok(!nearSearch(a, b), a + ' | ' + b);
});
test('the third search for the same is not made: the pages found before are named, and anything else is still searched', async (t) => {
  let n = 0; const stand = http.createServer((req, res) => { const u = new URL(new URL(req.url, 'http://x').searchParams.get('for')); const q = u.searchParams.get('q') || ''; if (u.hostname === 'www.bing.com') { n++; return res.end(rss(Array.from({ length: 6 }, (_, i) => [q + ' ' + i, 'https://' + q.replace(/\W+/g, '') + i + '.example.org/', q]))); } res.statusCode = 503; res.end(''); });
  await new Promise((r) => { stand.listen(0, '127.0.0.1', r); }); t.after(() => { delete process.env.COMEDY_SEARCH_SOURCES; stand.closeAllConnections?.(); stand.close(); }); process.env.COMEDY_SEARCH_SOURCES = 'http://127.0.0.1:' + stand.address().port;
  const { webSearch } = createWebSearch({ getSettings: () => ({ webResults: { min: 5, max: 20 } }) }); const go = (q, turn = 'v/1') => webSearch(q, { turn, fresh: true });
  const a = await go('Dungeons voice actors cast'); await go(['Dungeons voice cast full list actors', 'Dungeons voice actors complete list']); const was = n; const c = await go('voice actors cast of Dungeons'); assert.equal(n, was, 'no engine was asked'); assert.deepEqual(c.results, []); assert.ok(c.same.before.length >= 2);
  const text = sameSearchText(c.same.again, c.same.before, c.same.found); assert.match(text, /^Not searched: this answer has looked for nearly the same twice already \(“/); assert.ok(text.includes(a.results[0].url)); assert.match(text, /web_fetch/);
  const d = await go(['Dungeons voice actors cast list', 'Dungeons composer soundtrack']); assert.ok(d.results.length && d.results.every((r) => /composer/.test(r.url))); assert.deepEqual(d.skipped, ['Dungeons voice actors cast list']);
  assert.ok((await go('Dungeons voice actors cast', 'v/2')).results.length, 'the next answer searches again'); assert.equal((await webSearch('Dungeons voice actors cast', { turn: 'v/1' })).same, undefined, 'the app’s own search before an answer is not stopped');
});
