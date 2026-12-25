// Jokes and sarcasm never become a memory (public/joking.js): what the marks for them take out in ten languages, what stays,
// "jk" taking back what the message before it brought in, and the short question "did they mean it?".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serious, seriousAll } from '../../public/joking.js';
import { LEARN_PROMPT, REMEMBER_TOOL_DESCRIPTION, askedToKeep, wasJoked } from '../../public/memory.js';
import { BUILD_PROMPT, UPDATE_PROMPT, meantIt, readForMemory } from '../../public/memorysummary.js';
import { createMemoryHistory, createMemoryKeeper } from '../../lib/memoryhistory.js';
import { createProjectMemory } from '../../lib/projectmemory.js';
import { createChatLearner } from '../../lib/learnmemory.js';
import { createMemoryCenter } from '../../lib/memorycenter.js';
import { createMemories } from '../../lib/memories.js';
import { createCliMemory } from '../../lib/cli/memory.js';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-jokes-')));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Windows may hold a file a moment longer */ } });

const JOKES = [
  'I’m the queen of Mars jk', 'I’m the queen of Mars, just kidding', 'I am 900 years old /s', 'im a professional vampire /j', 'I run NASA /hj', 'I am the pope/j', 'I sleep 2 hours a year /hyp', 'I own a dragon, sike!', 'I eat rocks jkjk', 'I am a billionaire 🧢', 'I invented the internet, trust me bro',
  'I am 7 feet tall (source: I made it up)', 'I will rule the world in minecraft', 'I just love it when my build breaks', 'I love waiting, said no one ever', 'I’m a billionaire yeah right', 'I own three moons. I was born on Jupiter. jk', 'I’m Batman (it was a joke)', 'I’m basically god lol jk 💀',
  'Aku presiden Amerika, cuma bercanda', 'aku alien, bercanda kok', 'Soy el rey de España, es broma', 'Eu sou o Batman, tô brincando', 'Je suis le roi de France, je plaisante', 'Ich bin der Kaiser von China, war nur ein Scherz', 'Я царь горы, шучу', '私は宇宙人です、冗談だよ', '나는 외계인이야 농담이야', '我是外星人，开玩笑的',
];
const MEANT = [
  'I’m a nurse lol', 'I have a dog 😂', 'I love telling jokes', 'I use vim and I map jk to escape', 'I love JK Rowling books', 'jk is my initials', 'I’m not joking, I have 12 cats', 'all jokes aside, I have 12 cats', 'I have 12 cats /srs', 'I unironically love Comic Sans', 'I play Minecraft every day', 'I wear a cap every day', 'I love it when the code is clean',
  'I love how Rust handles errors', 'Ich habe 12 Katzen, kein Scherz', 'Programmieren macht mir Spaß', 'No es broma, tengo 12 gatos', 'Me gustan las bromas', 'je ne plaisante pas, j’ai 12 chats', 'aku gak bercanda, aku punya 12 kucing', 'aku suka bercanda', 'Я не шучу, у меня 12 кошек', '冗談じゃない、猫が12匹いる', '我喜欢开玩笑',
];

test('marks for a joke take out what they stand behind, in ten languages; a laugh alone doesn’t', () => {
  for (const t of JOKES) assert.equal(serious(t).text, '', t);
  for (const t of MEANT) assert.equal(serious(t).text, t, t);
  assert.equal(serious('I live in Rome. I own the moon jk').text, 'I live in Rome.'); assert.equal(serious('I’m a nurse lol').laughs, true); assert.equal(serious('I’m a nurse').laughs, false);
  for (const t of ['jk', 'lol jk', 'sike', 'haha just kidding!', 'I was joking lol', 'bercanda', 'es broma jaja', 'war nur Spaß', '冗談です笑', 'ㅋㅋ 농담이야', '哈哈开玩笑的', 'шучу)', 'nah im just messing with you']) { const r = serious(t); assert.equal(r.back, true, t); assert.equal(r.text, '', t); }
  assert.deepEqual([serious('jk, I’m a nurse').back, serious('jk, I’m a nurse').text], [true, 'I’m a nurse']); assert.equal(serious('thanks!').back, false);
  assert.deepEqual(seriousAll(['I live on the moon', 'jk', 'I am a nurse', 'I love tea lol']), ['I am a nurse', 'I love tea lol']);
});

test('the question after a message: marked jokes never reach a model, and what it proposes is asked about once more', async () => {
  let asked = []; const model = (answers) => async (msgs) => { asked.push(msgs); return answers[Math.min(asked.length, answers.length) - 1]; };
  for (const t of JOKES) assert.deepEqual(await readForMemory({ userText: t, complete: async () => { throw new Error(`asked about: ${t}`); } }), [], t);
  assert.deepEqual(await readForMemory({ userText: 'I was born in 1823 and I still don’t get CSS', complete: model(['about | Born in 1823 | 0', 'joke']) }), []); assert.equal(asked.length, 2); assert.match(asked[1][0].content, /true or joke/); assert.match(asked[1][1].content, /They wrote: I was born in 1823[\s\S]*Note: Born in 1823/);
  asked = []; assert.deepEqual((await readForMemory({ userText: 'I’m a nurse lol', complete: model(['work | Nurse | 0', 'true']) })).map((o) => o.text), ['Nurse']); assert.match(asked[0][1].content, /They were laughing: keep only what they surely mean/);
  asked = []; assert.deepEqual((await readForMemory({ userText: 'I’m a nurse', complete: model(['none']) })), []); assert.equal(asked.length, 1, 'nothing to keep: no second question'); assert.doesNotMatch(asked[0][1].content, /laughing/);
  // typed into the memory itself, or asked for in so many words: done without that question
  asked = []; assert.equal((await readForMemory({ userText: 'I speak Japanese now', told: true, complete: model(['about | Speaks Japanese | 0', 'joke']) })).length, 1); assert.equal(asked.length, 1);
  assert.equal(await meantIt('x', 'y', async () => { throw new Error('gone'); }), true, 'no answer is no reason to lose it');
  for (const p of [UPDATE_PROMPT, BUILD_PROMPT, LEARN_PROMPT]) assert.match(p, /Never write down a joke, sarcasm/); assert.match(REMEMBER_TOOL_DESCRIPTION, /jokes, sarcasm/);
  assert.deepEqual(askedToKeep('Remember that I am Batman jk'), []); assert.deepEqual(askedToKeep('Remember that I prefer tabs lol').length, 1);
});

function rig(name, { settings = {}, chats = [], reply = async () => '', askMeant = null } = {}) {
  const dataDir = path.join(tmp, name); fs.mkdirSync(dataDir, { recursive: true }); const file = path.join(dataDir, 'settings.json'); let n = 0; let clock = Date.UTC(2026, 11, 25, 5);
  const s = { memories: [], savedInfo: [], memSaved: true, memChats: true, memProject: true, autoMemory: true, ...settings }; fs.writeFileSync(file, JSON.stringify(s));
  const history = createMemoryHistory({ dataDir, now: () => clock }); const keeper = createMemoryKeeper({ file, getSettings: () => s, history }); const newId = () => `n${++n}`;
  const saveSettings = async (o) => { keeper.beforeSave(o?.memoryBy || 'you'); fs.writeFileSync(file, JSON.stringify(s)); keeper.saved(); }; const mem = createMemories({ getSettings: () => s, newId, saveSettings, serverLlm: async () => '{}' }); let center = null;
  const learner = createChatLearner({ dataDir, getSettings: () => s, saveSettings, keeper, history, allChats: async () => chats, complete: async (m, msgs) => reply(msgs), askMeant, newId, summary: () => center, always: true, now: () => clock });
  center = createMemoryCenter({ getSettings: () => s, saveSettings, newId, keeper, history, project: createProjectMemory({ dataDir, history, now: () => clock }), learner, ...mem, now: () => clock }); return { s, center, learner, history, tick: (ms) => { clock += ms; } };
}
const keep = (text, more = {}) => ({ do: 'keep', to: 'summary', section: 'you', text, replaces: '', ...more });

test('“jk” takes back what the message before it brought in, and nothing else', async () => {
  const old = { id: 'a', section: 'you', text: 'Lives in Bandung', by: 'auto', created: 1 }; const { s, center } = rig('back', { settings: { savedInfo: [old] } }); const texts = () => [...s.savedInfo, ...s.memories].map((x) => x.text);
  await center.applyUpdate([keep('Works as a nurse')], { chat: 'c', msg: 'm1' });
  await center.applyUpdate([keep('Lives on the moon', { replaces: 'a' }), keep('Has a pet dragon', { to: 'chats', category: 'person' })], { chat: 'c', msg: 'm2' }); await center.tool('remember', { text: 'Speaks fluent dolphin', scope: 'global' }, { chat: 'c', msg: 'm2', userText: 'I live on the moon, speak fluent dolphin and have a pet dragon' });
  assert.deepEqual(texts(), ['Lives on the moon', 'Works as a nurse', 'Has a pet dragon', 'Speaks fluent dolphin']);
  assert.deepEqual(await center.takeBack({ chat: 'c', msg: 'm1' }), { forgot: [] }, 'only the last message that brought something'); assert.deepEqual(await center.takeBack({ chat: 'other', msg: 'm2' }), { forgot: [] });
  assert.deepEqual((await center.takeBack({ chat: 'c', msg: 'm2' })).forgot.sort(), ['Has a pet dragon', 'Lives on the moon', 'Speaks fluent dolphin']); assert.deepEqual(texts(), ['Lives in Bandung', 'Works as a nurse']); assert.deepEqual(await center.takeBack({ chat: 'c', msg: 'm2' }), { forgot: [] }, 'once');
  // changed by hand in the meantime: theirs stays
  await center.applyUpdate([keep('Owns a castle')], { chat: 'c', msg: 'm3' }); await center.changeSaved({ action: 'change', id: s.savedInfo.at(-1).id, text: 'Owns a small castle' }); assert.deepEqual(await center.takeBack({ chat: 'c', msg: 'm3' }), { forgot: [] }); assert.ok(texts().includes('Owns a small castle'));
});

test('the AI’s own tools don’t save what was a joke', async () => {
  const { s, center } = rig('tools'); const say = 'I’m a baker. I own the moon jk'; assert.equal(wasJoked('Owns the moon', say), true); assert.equal(wasJoked('Is a baker', say), false);
  const no = await center.tool('remember', { text: 'Owns the moon' }, { userText: say, chat: 'c', msg: 'm' }); assert.equal(no.ok, false); assert.match(no.output, /joking/); assert.equal((await center.tool('remember', { text: 'Is a baker', scope: 'global' }, { userText: say, chat: 'c', msg: 'm' })).ok, true);
  assert.deepEqual(await center.keepAsked('Remember that I am the king of France jk', { chat: 'c', msg: 'm' }), []); assert.deepEqual(s.memories.map((x) => x.text), ['Is a baker']);
});

test('learning from earlier chats reads no jokes, and asks whether the rest was meant', async () => {
  const said = (...list) => ({ id: 'c1', title: 'A chat', updated: 1, messages: list.map((content, i) => ({ id: `${i}`, role: 'user', content })) }); const seen = []; const judged = [];
  const { s, learner } = rig('learn', { chats: [said('I live on the moon in a big house', 'jk', 'I am a nurse and I work night shifts', 'I was born in 1823 and still work nights')],
    reply: async (msgs) => { seen.push(msgs.at(-1).content); return '[{"text":"Nurse, works night shifts","category":"fact","chats":[1]},{"text":"Born in 1823","category":"fact","chats":[1]}]'; }, askMeant: async (m, msgs) => { judged.push(msgs[1].content); return /1823/.test(msgs[1].content.split('Note:')[1]) ? 'joke' : 'true'; } });
  await learner.run(); assert.doesNotMatch(seen[0], /moon|jk/); assert.match(seen[0], /night shifts/); assert.deepEqual(s.memories.map((x) => x.text), ['Nurse, works night shifts']); assert.equal(judged.length, 2); assert.match(judged[1], /^They wrote: I was born in 1823 and still work nights\nNote: Born in 1823$/, 'about its own line');
});

test('the terminal takes it back too, and the page and the server hand over which message it was', async () => {
  const { s, center } = rig('cli'); let words = 'I live on the moon'; const srv = { settings: s, memoryCenter: center, saveSettings: async () => {} };
  const src = fs.readFileSync(new URL('../../lib/cli/memory.js', import.meta.url), 'utf8'); const where = /const center = \(\) => ([\w.]+)/.exec(src)?.[1]; assert.ok(where, 'where the terminal has it from'); assert.match(where, /srv\./); srv[where.split('.')[1]] = center;
  const mem = createCliMemory({ srv, askOn: () => {}, realStdout: () => {}, said: () => words }); mem.nextTurn();
  assert.deepEqual(await mem.learn({ chat: 'c', complete: async (m) => (/true or joke/.test(m[0].content) ? 'true' : 'about | Lives on the moon | 0') }), ['Remembered: Lives on the moon']); assert.equal(s.savedInfo.length, 1);
  words = 'jk'; mem.nextTurn(); assert.deepEqual(await mem.takenBack({ chat: 'c' }), ['Forgot: Lives on the moon']); assert.equal(s.savedInfo.length, 0); mem.nextTurn(); assert.deepEqual(await mem.takenBack({ chat: 'c' }), []);
  const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'); assert.match(read('public/memoryturn.js'), /serious\(userText\)\.back[\s\S]{0,400}\/api\/memory\/takeback/); assert.match(read('lib/routes/memory.js'), /'\/api\/memory\/takeback'/); assert.match(read('cli.js'), /cliMem\.nextTurn\(\)/); assert.match(read('server.js'), /createChatLearner\(\{[^\n]*askMeant:/);
});
