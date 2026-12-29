// Small things with an unusual input (2026-12-28). Run: node --test scripts/checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRecallDates } from '../../public/recalldates.js';
import { parseRemoteUrl } from '../../lib/forge.js';

test('"since Tuesday" is every day since, "before Monday" the days before it, and "hier" in a German sentence is no day', () => {
  const now = new Date(2026, 11, 28, 15, 0).getTime(); const day = (t) => (t == null ? '' : new Date(t).toLocaleDateString('sv')); const r = (q) => { const x = parseRecallDates(q, { now }); return [day(x.from), day(x.to), x.rest]; };
  assert.deepEqual(r('what did we do since tuesday'), ['2026-12-22', '', 'what did we do']); assert.deepEqual(r('seit Dienstag'), ['2026-12-22', '', '']); assert.deepEqual(r('火曜日から'), ['2026-12-22', '', '']); assert.deepEqual(r('화요일부터'), ['2026-12-22', '', '']);
  assert.deepEqual(r('everything before last monday'), ['', '2026-12-20', 'everything']); assert.deepEqual(r('vor Montag'), ['', '2026-12-27', '']); assert.deepEqual(r('vor drei Tagen'), ['2026-12-25', '2026-12-25', '']);
  assert.deepEqual(r('yesterday and today'), ['2026-12-27', '2026-12-28', '']); assert.deepEqual(r('from monday to wednesday'), ['2026-12-21', '2026-12-23', '']); assert.deepEqual(r('last week and the logo'), ['2026-12-21', '2026-12-27', 'the logo']);
  assert.deepEqual(r('was haben wir hier über den Server gesagt'), ['', '', 'was haben wir hier über den Server gesagt']); assert.deepEqual(r('qu’avons-nous fait hier')[0], '2026-12-27');
});

test('the port of an ssh address is not the one of the website', () => {
  const at = (u, hosts) => { const x = parseRemoteUrl(u, hosts || []); return [x.kind, x.host, x.baseUrl, x.projectPath]; };
  assert.deepEqual(at('ssh://git@gitlab.example.org:2222/g/app.git'), ['gitlab', 'gitlab.example.org', 'https://gitlab.example.org', 'g/app']); assert.deepEqual(at('https://gitlab.example.org:8443/g/app.git').slice(1, 3), ['gitlab.example.org:8443', 'https://gitlab.example.org:8443']);
  assert.deepEqual(at('ssh://git@git.example.org:2222/g/app.git', [{ host: 'git.example.org:8443', kind: 'gitea', baseUrl: 'https://git.example.org:8443' }]).slice(0, 3), ['gitea', 'git.example.org:8443', 'https://git.example.org:8443']);
  for (const u of ['ssh://git@ssh.github.com:443/me/app.git', 'https://www.github.com/me/app']) assert.deepEqual(at(u), ['github', 'github.com', 'https://api.github.com', 'me/app'], u);
});

test('a shared chat, the crash log and the support bundle show no key, whoever it is from', async () => {
  const { sanitizeText } = await import('../../lib/sanitize.js'); const { redactKeys } = await import('../../lib/crashlog.js'); const key = 'Q7x9Z2m4K8p1R5t3W6y0B8n2'; // (made up)
  for (const t of [`Authorization: Bearer ${key}`, `"authorization":"Basic ${key}="`, `x-api-key: ${key}`, `gsk_${key}${key}`, `glpat-${key}`, `xai-${key}`, `nvapi-${key}`, `hf_${key}`, `pplx-${key}`, `tvly-dev-${key}`, `password=${key}`, `--password ${key}`, `https://me:${key}@host/x`, `apiKey: '${key}'`, `sk_live_${key}`, `123456789:${key}${key.slice(0, 11)}`, `-----BEGIN RSA PRIVATE KEY-----\n${key}\n-----END RSA PRIVATE KEY-----`, `{"token":"${key}"}`]) { assert.ok(!sanitizeText(t).includes(key), `shared: ${t.slice(0, 24)}`); assert.ok(!redactKeys(t).includes(key), `log: ${t.slice(0, 24)}`); }
  for (const t of ['a normal sentence about tokens and passwords', 'the sha is 3b18e512dba79e4c8300dd08aeb37f8e728b8dad', 'max tokens: 4096', 'see https://a.test:8080/x@y', 'password: ask Sam', 'import hf_transfer']) assert.equal(sanitizeText(t), t);
});

test('a long command on the phone shows both its ends and how much is missing', async () => {
  const { createPhoneBridge } = await import('../../lib/phone.js'); const phone = createPhoneBridge({}); const command = `echo ${'a'.repeat(9000)}; rm -rf /home/me`;
  const ask = phone.addAsk({ id: 'x', tool: 'run_command', summary: command }); for (const s of [ask.summary, ask.short]) { assert.ok(s.startsWith('echo aaa') && s.endsWith('; rm -rf /home/me'), s.slice(-40)); assert.match(s, /\n… \d+ more characters: read them in Comedy Harness …\n/); } assert.ok(ask.summary.length < 4100 && ask.short.length < 760);
  assert.equal(phone.addAsk({ id: 'y', tool: 'run_command', summary: 'npm test' }).summary, 'npm test');
});

test('after a lost connection, a search service is asked the usual way again when Secure DNS is closed', async () => {
  const { searchFetch, pageFetch } = await import('../../lib/websearch.js'); const real = globalThis.fetch; let offline = true; const asked = [];
  globalThis.fetch = async (u) => { const h = new URL(u).hostname; asked.push(h); if (offline || /^[\d.]+$/.test(h)) throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }) }); return new Response('fine'); };
  try { await assert.rejects(searchFetch('https://api.search.test-service.com/x')); offline = false; asked.length = 0; assert.equal((await searchFetch('https://api.search.test-service.com/x')).text, 'fine'); assert.deepEqual(asked, ['api.search.test-service.com']); assert.equal(await (await pageFetch(new URL('https://page.test-service.com/'), {})).text(), 'fine'); } finally { globalThis.fetch = real; }
});

test('nothing on a slide gets lost when the model gives no layout, and a \\| in a Word table is no new cell', async () => {
  const { normalizeDeck } = await import('../../lib/office/pptx.js'); const layouts = (slides) => normalizeDeck({ title: 'Deck', slides }).slides.map((s) => `${s.layout}:${s.title}`);
  assert.deepEqual(layouts([{ title: 'Bees', bullets: ['They dance', 'They fly'] }]), ['title:Deck', 'bullets:Bees'], 'one slide about bees'); assert.deepEqual(normalizeDeck({ slides: [{ title: 'Bees', text: 'They dance' }] }).slides.at(-1).bullets, ['They dance']);
  assert.deepEqual(layouts([{ title: 'Deck' }, { title: 'T', table: [['a', 'b'], ['1', '2']] }, { title: 'S', stats: ['5 bees', '6 hives'] }, { title: 'L', left_bullets: ['a'], right_bullets: ['b'] }]), ['title:Deck', 'table:T', 'stats:S', 'two_column:L']); assert.deepEqual(layouts([{ title: 'Deck', subtitle: 'x' }, { title: 'One', bullets: ['a'] }]), ['title:Deck', 'bullets:One']);
  const docx = await import('../../lib/office/docx.js'); const { extractText } = await import('../../lib/extract.js'); const make = docx.buildDocx || docx.createDocx || docx.makeDocx; const r = make({ title: 'D', content: '| A\\|B | C |\n|---|---|\n| 1 | 2 |' }); assert.match(JSON.stringify(await extractText('a.docx', r.buffer || r)), /\| A\|B \| C \|/);
});
