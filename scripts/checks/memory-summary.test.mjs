// The Memory Summary (public/memorysummary.js, applyUpdate in lib/memorycenter.js): what a message changes in it, one line
// at a time, checked against what the user really wrote; the small things that go to From Chats; what moves between the two;
// and what is never touched. The answers of the models here are ones real small models gave.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as S from '../../public/memorysummary.js';
import { memoryGate } from '../../public/memory.js';
import { normalizeSaved, savedInfoPrompt } from '../../public/memorykinds.js';
import { createMemoryHistory, createMemoryKeeper } from '../../lib/memoryhistory.js';
import { createProjectMemory } from '../../lib/projectmemory.js';
import { createChatLearner } from '../../lib/learnmemory.js';
import { createMemoryCenter } from '../../lib/memorycenter.js';
import { createMemories } from '../../lib/memories.js';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-summary-')));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Windows may hold a file a moment longer */ } });
const DAY = 864e5; const NOW = Date.UTC(2026, 11, 25, 5); // a Friday, everywhere the checks run
const auto = (id, section, text, more = {}) => ({ id, section, text, by: 'auto', created: NOW - DAY, ...more });

function rig(name, { settings = {}, chats = [], reply = async () => '' } = {}) {
  const dataDir = path.join(tmp, name); fs.mkdirSync(dataDir, { recursive: true }); const file = path.join(dataDir, 'settings.json'); let n = 0; let clock = NOW;
  const s = { memories: [], savedInfo: [], memSaved: true, memChats: true, memProject: true, autoMemory: true, ...settings }; fs.writeFileSync(file, JSON.stringify(s));
  const history = createMemoryHistory({ dataDir, now: () => clock }); const keeper = createMemoryKeeper({ file, getSettings: () => s, history });
  const saveSettings = async (o) => { keeper.beforeSave(o?.memoryBy || 'you'); fs.writeFileSync(file, JSON.stringify(s)); keeper.saved(); }; const newId = () => `n${++n}`;
  const mem = createMemories({ getSettings: () => s, newId, saveSettings, serverLlm: async () => '{}' }); let center = null;
  const learner = createChatLearner({ dataDir, getSettings: () => s, saveSettings, keeper, history, allChats: async () => chats, complete: async (m, msgs) => reply(msgs), newId, summary: () => center, always: true, now: () => clock });
  center = createMemoryCenter({ getSettings: () => s, saveSettings, newId, keeper, history, project: createProjectMemory({ dataDir, history, now: () => clock }), learner, ...mem, now: () => clock });
  // a message, as the page and the terminal do it: the model answers `said`
  const message = async (userText, said, chat = 'c1') => (await center.applyUpdate(await S.readForMemory({ userText, savedInfo: s.savedInfo, memories: s.memories, complete: async () => said, now: clock }), { chat })).done;
  return { s, center, learner, history, message, tick: (ms) => { clock += ms; }, lines: () => s.savedInfo.map((x) => `${S.sectionOf(x)}: ${x.text}`), box: () => s.memories.map((x) => `${x.category}: ${x.text}`) };
}

test('what a model answers: a line for each thing, however it writes it, and JSON too', () => {
  const rows = S.parseUpdate('work | Nurse | 0\n- detail | Has a cat named Miso |\nabout: Lives in Osaka | 1\n<think>hm</think>forget | Has a dog | 2\nnone\nSure, here you go!');
  assert.deepEqual(rows, [{ kind: 'work', text: 'Nurse' }, { kind: 'detail', text: 'Has a cat named Miso' }, { kind: 'about', text: 'Lives in Osaka', replaces: 1 }, { forget: 2, text: 'Has a dog' }]);
  assert.deepEqual(S.parseUpdate('none'), []); assert.deepEqual(S.parseUpdate('[{"text":"Nurse","kind":"work"}]'), [{ text: 'Nurse', kind: 'work' }]);
});

test('the day they mean is worked out here, in every language, and a date a model made up is put right', async () => {
  for (const [t, day] of [['My exam is next Wednesday', '2026-12-30'], ['tomorrow', '2026-12-26'], ['besok ujian', '2026-12-26'], ['am Montag', '2026-12-28'], ['le lundi', '2026-12-28'], ['来週の水曜日', '2026-12-30'], ['в среду', '2026-12-30'], ['mañana', '2026-12-26'], ['every monday', ''], ['last friday', ''], ['por la mañana', ''], ['I sat down', '']]) assert.equal(S.dayMeant(t, NOW), day, t);
  const { message, lines } = rig('dates'); await message('My exam is next Wednesday, quiz me on biology', 'now | Exam on 2026-12-29 | 0'); assert.deepEqual(lines(), ['now: Exam on 2026-12-30'], 'a Tuesday, a 3B model said');
});

test('only what they said about themselves: no questions, no tasks, nobody else’s taste, nothing invented', async () => {
  const known = [auto('a', 'you', 'Lives in Bandung'), auto('b', 'work', 'Building a chess engine in Rust')]; const vet = (userText, line) => S.vetUpdate(S.parseUpdate(line)[0], { userText, known, now: NOW });
  assert.equal(vet('my sister Ana is visiting this weekend and she loves jazz', 'interest | Loves jazz | 0').reason, 'it is about somebody else');
  assert.equal(vet('my sister Ana is visiting this weekend and she loves jazz', 'detail | Sister Ana loves jazz | 0').op.category, 'taste');
  assert.equal(vet('I love jazz and my sister hates it', 'interest | Loves jazz | 0').ok, true);
  for (const [t, line] of [['I’m a nurse and I mostly work night shifts', 'about | Lives in Bandung | 1'], ['I moved to Osaka last week', 'detail | Has a cat named Miso | 0'], ['I love Hollow Knight', 'about | Lives in Tokyo | 0'], ['I use Windows', 'work | Password: hunter2secret | 0']]) assert.equal(vet(t, line).ok, false, line);
  // a question or a task never reaches a model
  for (const t of ['Search the latest Silksong news', 'How do I sort an array in JS?', 'fix this bug: TypeError undefined', 'hey', 'I have a question about CSS', 'Can you explain what a monad is?']) assert.deepEqual(await S.readForMemory({ userText: t, complete: async () => { throw new Error(`asked for: ${t}`); } }), [], t);
  // nor do a few words that could be any language, or a request in another one
  for (const t of ['second plain turn', 'Hallo', 'buatkan aplikasi kalkulator sederhana', 'Schreib ein Gedicht über das Meer', '写一首关于大海的诗', '詩を書いてください', '시 하나 써 줘']) assert.deepEqual(await S.readForMemory({ userText: t, complete: async () => { throw new Error(`asked for: ${t}`); } }), [], t);
  let heard = 0; const mine = ['Ich wohne in Köln.', 'Vivo en Madrid.', 'Moro em Lisboa.', 'Je travaille à Lyon.', 'Saya suka kopi hitam', 'Rumahku di Bandung', 'Я живу в Казани.', '我住在上海。', '東京に住んでいます。', '저는 서울에 살고 있어요.', 'Antworte immer kurz.'];
  for (const t of mine) await S.readForMemory({ userText: t, complete: async () => { heard++; return 'none'; } }); assert.equal(heard, mine.length, 'and in every language they are heard');
  // and what says something does: small things too
  for (const t of ['I can’t stand cilantro btw, give me a taco recipe', 'I have two cats', 'we are getting married in June!', 'I finally finished my chess engine! what should I build next?', 'Saya suka kopi hitam']) assert.equal(memoryGate(t).ok, true, t);
});

test('each thing in its place: the big ones in the summary, by section, the small ones in From Chats', async () => {
  const { message, lines, box, s } = rig('places');
  assert.deepEqual((await message('I’m a nurse and I mostly work night shifts, always answer in short sentences please', 'work | Nurse | 0\nnow | Mostly works night shifts | 0\nanswers | Always short sentences | 0')).map((d) => d.what), ['added', 'added', 'added']);
  await message('I can’t stand cilantro and I have a cat named Miso. My birthday is March 3.', 'detail | Can’t stand cilantro | 0\ndetail | Has a cat named Miso | 0\ndetail | My birthday is March 3 | 0');
  assert.deepEqual(lines(), ['work: Nurse', 'work: Mostly works night shifts', 'answers: Always short sentences'], '“now” with no time in it is work here'); assert.deepEqual(box(), ['taste: Can’t stand cilantro', 'person: Has a cat named Miso', 'date: Birthday is March 3']);
  assert.ok(s.memories.every((x) => x.core === true && x.source === 'auto'), 'Always Include is on from the start');
});

test('it gets better: said again makes a line stronger, something new about the same thing takes its place, and it is only updated by a message', async () => {
  const { message, s, lines, history } = rig('better', { settings: { savedInfo: [auto('a', 'you', 'Lives in Bandung', { chats: ['old'] })], memories: [{ id: 'm', text: 'Learning Japanese', category: 'fact', source: 'auto', created: 1, chats: ['old'] }] } });
  assert.deepEqual(await message('I live in Bandung, what is a good lunch place?', 'about | Lives in Bandung | 0'), [], 'nothing to announce'); assert.deepEqual([s.savedInfo[0].seen, s.savedInfo[0].chats], [2, ['old', 'c1']]);
  // the model forgot the number: a place can only be one place
  assert.deepEqual((await message('I moved to Osaka last week', 'now | Moved to Osaka on 2026-12-18 | 0')).map((d) => [d.what, d.text]), [['updated', 'Lives in Osaka']]); assert.deepEqual(lines(), ['you: Lives in Osaka']); assert.equal(s.savedInfo[0].id, 'a');
  assert.equal((await history.list({ kind: 'saved' })).find((h) => h.what === 'changed').before, 'Lives in Bandung', 'Put Back has the old one');
  // a detail that turns out to matter moves up, and is in one place only
  await message('I work on learning Japanese every day now, I study it at university', 'work | Learning Japanese at university | 1'); assert.ok(lines().includes('work: Learning Japanese at university')); assert.equal(s.memories.length, 0);
});

test('their own words are never rewritten; what they say now, word for word, may take the place of an older line', async () => {
  const own = { id: 'o', text: 'I use Windows 11, no yellow anywhere.', created: 5 }; const { message, s } = rig('own', { settings: { savedInfo: [own] } });
  await message('I use Windows 11 at home', 'work | Uses Windows 11 | 0'); assert.deepEqual(s.savedInfo[0], own); assert.equal(s.savedInfo.length, 1, 'it stands there already');
  const r = rig('own2', { settings: { savedInfo: [{ id: 'o', text: 'I live in Bandung', created: 5 }] } }); await r.message('I live in Osaka now.', 'about | Lives in Osaka | 1'); assert.deepEqual(r.s.savedInfo.map((x) => [x.id, x.text, x.by]), [['o', 'I live in Osaka now.', undefined]]);
  // a line of the app they change by hand is theirs from then on, in the same section
  const e = rig('edit', { settings: { savedInfo: [auto('a', 'work', 'Teacher')] } }); await e.center.changeSaved({ action: 'change', id: 'a', text: 'I teach biology.' }); assert.equal(S.isOwn(e.s.savedInfo[0]), true); assert.equal(S.sectionOf(e.s.savedInfo[0]), 'work');
});

test('short on purpose: a full section gives its weakest line to From Chats, what is over goes, what keeps coming up moves in', async () => {
  const full = Array.from({ length: S.SECTION_MAX }, (_, i) => auto(`l${i}`, 'likes', `Likes game number ${['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][i]} by ${['Ana', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal'][i]}`, { seen: i === 3 ? 1 : 4, last: NOW - i * DAY }));
  const { message, s, tick, lines } = rig('short', { settings: { savedInfo: [...full, auto('n1', 'now', 'Exam on 2026-12-01'), auto('n2', 'now', 'Moving house', { created: NOW - 90 * DAY }), auto('n3', 'now', 'Looking for a flat')], memories: [{ id: 'often', text: 'Plays chess online', category: 'topic', source: 'auto', created: 1, core: true, chats: ['a', 'b', 'c'] }, { id: 'taste', text: 'Likes black tea', category: 'taste', source: 'auto', created: 1, core: true, chats: ['a', 'b', 'c'] }] } });
  await message('I love Hollow Knight, played it like five times', 'interest | Loves Hollow Knight | 0');
  const likes = lines().filter((l) => l.startsWith('likes')); assert.equal(likes.length, S.SECTION_MAX); assert.ok(!likes.some((l) => /four by Di/.test(l)), 'said least'); assert.ok(s.memories.some((x) => /four by Di/.test(x.text)), 'not lost');
  assert.deepEqual(lines().filter((l) => l.startsWith('now')), ['now: Looking for a flat']); assert.ok(s.memories.some((x) => x.id === 'taste'), 'a taste stays a small thing');
  const r = rig('often', { settings: { memories: [{ id: 'often', text: 'Plays chess online', category: 'topic', source: 'auto', created: 1, core: true, chats: ['a', 'b', 'c'] }] } }); await r.message('I love Hollow Knight', 'interest | Loves Hollow Knight | 0'); assert.ok(r.lines().includes('likes: Plays chess online')); assert.equal(r.s.memories.length, 0);
  void tick;
});

test('told to forget, it forgets, also when the number is wrong; and a switch that is off holds', async () => {
  const saved = [auto('a', 'you', 'Lives in Bandung')]; const memories = [{ id: 'c', text: 'Has a cat named Miso', category: 'person', source: 'auto', created: 1 }];
  const { message, s } = rig('forget', { settings: { savedInfo: saved, memories } }); assert.deepEqual((await message('Forget that I have a cat', 'forget | Has a cat named Miso | 1')).map((d) => d.text), ['Has a cat named Miso']); assert.equal(s.memories.length, 0); assert.equal(s.savedInfo.length, 1);
  assert.deepEqual(S.vetUpdate({ forget: 1 }, { userText: 'I love jazz', known: saved }).ok, false, 'not without being asked');
  const on = (o) => S.readForMemory({ userText: 'I’m a nurse and I can’t stand cilantro', on: o, complete: async () => 'work | Nurse | 0\ndetail | Can’t stand cilantro | 0' });
  assert.deepEqual((await on({ saved: false, chats: true })).map((o) => [o.to, o.text]), [['chats', 'Nurse'], ['chats', 'Can’t stand cilantro']]); assert.deepEqual((await on({ saved: true, chats: false })).map((o) => o.text), ['Nurse']); assert.deepEqual(await on({ saved: false, chats: false }), []);
});

test('typed into the box under the summary: done as told, and nothing rewrites what isn’t meant', async () => {
  const { s, center } = rig('told', { settings: { savedInfo: [auto('a', 'you', 'Lives in Bandung'), auto('b', 'likes', 'Loves Deltarune')] } });
  const ops = await S.readForMemory({ userText: 'I speak Japanese now, and remove that I love Deltarune', savedInfo: s.savedInfo, told: true, complete: async (msgs) => { assert.match(msgs[0].content, /typed into the memory itself/); return 'about | Speaks Japanese | 0\nforget | Loves Deltarune | 2'; } });
  const { done } = await center.applyUpdate(ops, { by: 'you' }); assert.deepEqual(done.map((d) => [d.what, d.text]), [['added', 'Speaks Japanese'], ['forgot', 'Loves Deltarune']]); assert.deepEqual(s.savedInfo.map((x) => x.text), ['Lives in Bandung', 'Speaks Japanese']);
});

test('the prompt: sections, the day of what is going on, their own words apart, and paused ones left out', () => {
  const list = [auto('a', 'you', 'Lives in Osaka'), auto('n', 'now', 'Exam on 2026-12-30'), auto('m', 'likes', 'Paused', { muted: true }), { id: 'o', text: 'No yellow, please.', created: 5 }];
  const p = savedInfoPrompt(list); assert.match(p, /^Memory Summary: what you know about the user/); assert.match(p, /Who they are:\n- Lives in Osaka\n/); assert.match(p, /- Exam on 2026-12-30 \(said on 2026-12-2\d\)/); assert.match(p, /In their own words\. Follow it[^\n]*\n- No yellow, please\./); assert.doesNotMatch(p, /Paused/);
  assert.match(S.MEMORY_USE, /good friend/); assert.ok(S.MEMORY_USE_LEAN.length < 200);
  assert.deepEqual(normalizeSaved(JSON.parse(JSON.stringify([{ ...list[0], seen: 3, last: 9, chats: ['x'], junk: 1 }])))[0], { id: 'a', text: 'Lives in Osaka', created: NOW - DAY, by: 'auto', section: 'you', seen: 3, last: 9, chats: ['x'] });
});

test('how did it go: one thing whose day has come, asked about once ever', async () => {
  const list = [auto('a', 'now', 'Exam on 2026-12-20', { created: NOW - 9 * DAY }), auto('b', 'now', 'Trip to Japan on 2027-02-01', { created: NOW - 9 * DAY }), auto('c', 'you', 'Lives in Osaka')];
  assert.equal(S.toAskAbout(list, NOW).id, 'a'); assert.equal(S.toAskAbout(list.map((x) => ({ ...x, askedAt: 1 })), NOW), null); assert.equal(S.toAskAbout([list[1], list[2]], NOW), null, 'not before the day'); assert.match(S.askAboutNote(list[0]), /not typed by the user/);
  const { center, s } = rig('asked', { settings: { savedInfo: list } }); await center.changeSaved({ action: 'asked', id: 'a' }); assert.equal(S.toAskAbout(s.savedInfo, NOW), null);
});

test('a first summary, from the chats and the details there are, once, and only what stands on them', async () => {
  const chats = [{ id: 'c1', title: 'Work', updated: NOW, messages: [{ role: 'user', content: 'I am a nurse at the hospital in Osaka and I work night shifts most weeks.' }] }, { id: 'c2', title: 'More', updated: NOW, messages: [{ role: 'user', content: 'What is the capital of Japan? Please tell me about the city as well.' }] }];
  const said = '[{"text":"Nurse in Osaka","kind":"work","from":[2]},{"text":"Has a cat named Miso","kind":"about","from":[1]},{"text":"Astronaut on Mars","kind":"work","from":[2]}]';
  const { learner, s, lines } = rig('build', { chats, settings: { memories: [{ id: 'm', text: 'Has a cat named Miso', category: 'person', source: 'auto', created: 1, chats: ['c2'] }] }, reply: async (msgs) => (/Write the summary/.test(msgs[0].content) ? said : '[]') });
  assert.equal((await learner.status()).canBuild, true); assert.deepEqual(await learner.build(), { ok: true, added: 2 }); assert.deepEqual(lines(), ['work: Nurse in Osaka', 'you: Has a cat named Miso']); assert.deepEqual(s.savedInfo[0].chats, ['c1']); assert.equal(s.memories.length, 0, 'in one place only'); assert.equal((await learner.status()).canBuild, false);
  // by itself once, while nothing runs; a model that fails is asked again hours later, not at every look
  let n = 0; const r = rig('build2', { chats: [...chats, { ...chats[0], id: 'c3' }], reply: async (msgs) => { if (!/Write the summary/.test(msgs[0].content)) return '[]'; n++; if (n === 1) throw new Error('busy'); return said; } });
  r.tick(11 * 60_000); assert.equal((await r.learner.tick()).ok, false); r.tick(6 * 60_000); assert.deepEqual(await r.learner.tick(), { skipped: 'recent' }); assert.equal(n, 1); r.tick(4 * 3600_000); assert.equal((await r.learner.tick()).added, 1); r.tick(4 * 3600_000); await r.learner.tick(); assert.equal(n, 2, 'never again');
});

test('Export in the window and the export of the terminal write the same lines', async () => {
  const { center, s } = rig('samefile', { settings: { savedInfo: [auto('a', 'now', 'Exam on 2026-12-30', { seen: 4, last: 9, updated: 8, muted: true }), { id: 'o', text: 'No yellow.', created: 5 }] } });
  const app = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8').replaceAll('\r', ''); const body = /async function exportMemories\(\) \{[\s\S]*?\n\}/.exec(app)[0]; let blob = null;
  await new Function('state', 'MEMORY_FORMAT', 'download', 'toast', 'many', `${body}\nreturn exportMemories();`)({ settings: s }, 'm', async (b) => { blob = b; return { saved: false }; }, () => {}, () => '');
  assert.deepEqual(JSON.parse(await blob.text()).savedInfo, JSON.parse(JSON.stringify(center.exportFile().savedInfo)));
});

test('a file takes the sections along, and an older one still reads', async () => {
  const a = rig('fileout', { settings: { savedInfo: [auto('a', 'work', 'Teacher', { seen: 4 }), { id: 'o', text: 'No yellow.', created: 5 }] } }); const file = a.center.exportFile(); const b = rig('filein');
  assert.equal((await b.center.importFiles([{ name: 'm.json', text: JSON.stringify(file) }], {})).added, 2); assert.deepEqual(b.s.savedInfo.map((x) => [x.text, x.by, x.section, x.seen]), [['Teacher', 'auto', 'work', 4], ['No yellow.', undefined, undefined, undefined]]);
});
