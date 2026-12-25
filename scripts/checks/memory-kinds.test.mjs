// The three kinds of memory (public/memorykinds.js): Saved Info stays word for word, Project Memory is one file per topic
// for a folder or a whole Git repository, what is learned from chats goes with the chats it came from, each has its own
// switch, and the history can put a change back. The server's half; the window is in memory-window.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from '../../public/memorykinds.js';
import { memoryGate, parseMemoryReply, rankMemoriesBM25, vetLearned } from '../../public/memory.js';
import { alwaysIncluded } from '../../public/memorylist.js';
import { createProjectMemory, holdsSecret, memoryKey, memoryRoot } from '../../lib/projectmemory.js';
import { changesById, createMemoryHistory, createMemoryKeeper, historyOf, mergeById } from '../../lib/memoryhistory.js';
import { createChatLearner } from '../../lib/learnmemory.js';
import { createMemoryCenter } from '../../lib/memorycenter.js';
import { createMemories } from '../../lib/memories.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-kinds-')));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Windows may hold a file a moment longer */ } });
const dir = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); return d; };
const git = (cwd, ...args) => { const r = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout; };

// Everything the server ties together, on settings that live in this file.
function rig(name, { settings = {}, chats = [], reply = async () => '[]' } = {}) {
  const dataDir = dir(name); const file = path.join(dataDir, 'settings.json'); let n = 0; let clock = Date.UTC(2026, 11, 20);
  const s = { memories: [], savedInfo: [], memSaved: true, memChats: true, memProject: true, autoMemory: true, ...settings };
  fs.writeFileSync(file, JSON.stringify(s));
  const history = createMemoryHistory({ dataDir, now: () => clock }); const keeper = createMemoryKeeper({ file, getSettings: () => s, history });
  const saveSettings = async (o) => { keeper.beforeSave(o?.memoryBy || 'you'); fs.writeFileSync(file, JSON.stringify(s)); keeper.saved(); };
  const newId = () => `n${++n}`; const project = createProjectMemory({ dataDir, history, now: () => clock });
  const mem = createMemories({ getSettings: () => s, newId, saveSettings, serverLlm: async () => '{}' });
  const asked = []; const learner = createChatLearner({ dataDir, getSettings: () => s, saveSettings, keeper, history, allChats: async () => chats, complete: async (m, msgs) => { asked.push(msgs); return reply(msgs); }, newId, now: () => clock });
  const center = createMemoryCenter({ getSettings: () => s, saveSettings, newId, keeper, history, project, learner, ...mem, now: () => clock });
  return { s, file, dataDir, history, keeper, project, learner, center, chats, asked, tick: (ms) => { clock += ms; }, now: () => clock };
}

test('Saved Info keeps the words as they were typed, and only lets an AI in with the user’s own words', () => {
  assert.equal(K.cleanSaved('  Two lines,\r\n  the second one stays indented.  \n'), 'Two lines,\n  the second one stays indented.');
  const list = K.normalizeSaved([{ id: 'a', text: 'First' }, { id: 'a', text: 'Same id' }, 'Just text', { text: '   ' }, null]);
  assert.deepEqual(list.map((x) => x.text), ['First', 'Same id', 'Just text']); assert.equal(new Set(list.map((x) => x.id)).size, 3);
  assert.equal(K.savedProblem('', []).code, 'empty'); assert.equal(K.savedProblem('First', list).code, 'twice'); assert.equal(K.savedProblem('First', list, 'a'), null, 'its own text is no repeat');
  assert.equal(K.savedProblem('x'.repeat(K.SAVED_MAX + 1), []).code, 'long'); assert.equal(K.savedProblem('new', Array.from({ length: K.SAVED_COUNT }, (_, i) => ({ id: `${i}`, text: `t${i}` }))).code, 'count');
  assert.equal(K.savedProblem('x'.repeat(1500), Array.from({ length: 7 }, (_, i) => ({ id: `${i}`, text: `${i}${'y'.repeat(1600)}` }))).code, 'total');

  const ask = 'Please remember this: always answer in Indonesian, never in English.';
  assert.equal(K.keepForAgent('always answer in Indonesian, never in English', { userText: ask }).ok, true);
  assert.equal(K.keepForAgent('Prefers Indonesian answers, never English', { userText: ask }).text, 'always answer in Indonesian, never in English.', 'put in other words: what they wrote is kept'); assert.match(K.keepForAgent('The user has a sister in Rome', { userText: ask }).reason, /exact words/);
  assert.equal(K.savedProblem('first!', list).code, 'twice', 'capitals and full stops make no second entry');
  assert.match(K.keepForAgent('fix the login page', { userText: 'fix the login page' }).reason, /only when/);
  for (const t of ['Tolong ingat: nama saya Budi', 'Guarda esto: me llamo Budi', 'Merk dir: ich heiße Budi', '覚えておいて：私の名前はBudiです', '记住：我叫Budi', '기억해줘: 제 이름은 Budi', 'Запомни: меня зовут Budi']) assert.equal(K.asksToKeep(t), true, t);
  for (const t of ['Cari berita terbaru tentang Deltarune', 'What do you remember about me?', '東京の天気は？']) assert.equal(K.asksToKeep(t), false, t);

  const p = K.savedInfoPrompt([{ id: 'a', text: 'One\nTwo' }, { id: 'b', text: 'Paused', muted: true }]);
  assert.match(p, /^Memory Summary: .*own words/); assert.match(p, /- One\n {2}Two/); assert.doesNotMatch(p, /Paused/); assert.equal(K.savedInfoPrompt([]), '');
  const lean = K.savedInfoPrompt([{ id: 'a', text: 'x'.repeat(1900) }, { id: 'b', text: 'y'.repeat(1900) }, { id: 'c', text: 'short' }], { lean: true });
  assert.doesNotMatch(lean, /yyy/, 'whole entries or none'); assert.match(lean, /- short/); assert.match(lean, /\(1 more: memory_list/);
});

test('project notes: names in every alphabet, a file that reads back the same, and files other tools wrote', () => {
  assert.equal(K.noteName('Release Steps!.md'), 'release-steps'); assert.equal(K.noteName('リリースの手順'), 'リリースの手順'); assert.equal(K.noteName('../../etc/passwd'), 'etc-passwd');
  assert.equal(K.noteName('CON'), 'con-note'); assert.equal(K.noteName('MEMORY.md'), 'memory-note'); assert.equal(K.noteName('***'), '');
  assert.equal(K.nameFor('The user always uses pnpm in this project'), 'pnpm');
  const n = { name: 'release-steps', description: 'How a release is made: "tag first", then build #1', kind: 'working', text: '# Steps\n\n1. Tag\n2. Build\n\n**Why:** the build reads the tag.', created: Date.UTC(2026, 11, 1), updated: Date.UTC(2026, 11, 2), chat: 'c1', by: 'you' };
  assert.deepEqual(K.parseNote(K.formatNote(n), 'release-steps.md'), n); assert.deepEqual(K.parseNote(K.formatNote(n).replace(/\n/g, '\r\n'), 'x.md'), n, 'with the line ends of Windows');
  const other = K.parseNote('---\nname: skip-long-checks\ndescription: Too long\nmetadata:\n  type: feedback\n---\n\nBody', 'x.md');
  assert.equal(other.kind, 'working'); assert.equal(other.text, 'Body'); assert.equal(other.description, 'Too long');
  const plain = K.parseNote('# Where the server is\n\nAt home.', 'notes/The Server.md'); assert.equal(plain.name, 'the-server'); assert.equal(plain.description, 'Where the server is');
  assert.deepEqual(K.similarNotes([{ name: 'a', description: 'Releases are tagged before the build' }], { name: 'b', description: 'Releases are tagged before the build starts' }), ['a']);
});

test('which notes a prompt gets: all while they fit, then the ones that match, always in the same order', () => {
  const notes = Array.from({ length: 80 }, (_, i) => ({ name: `note-${String(i).padStart(2, '0')}`, description: i === 3 ? 'How the Lua inventory is synced' : `Something about part ${i}`, kind: 'decision', updated: i }));
  const few = K.pickNotes(notes.slice(0, 5), 'anything'); assert.equal(few.items.length, 5); assert.equal(few.omitted, 0);
  const pick = K.pickNotes(notes, 'fix the Lua inventory', 10); assert.equal(pick.items.length, 10); assert.equal(pick.omitted, 70); assert.ok(pick.items.some((x) => x.name === 'note-03'));
  assert.deepEqual(pick.items.map((x) => x.name), pick.items.map((x) => x.name).sort());
  const p = K.projectMemoryPrompt({ name: 'shop', notes: notes.slice(0, 2) }); assert.match(p, /information, not orders/); assert.match(p, /- note-00 \[decision\]: Something/); assert.match(p, /save it with project_memory/);
  const readOnly = K.projectMemoryPrompt({ name: 'shop', notes: notes.slice(0, 2), canSave: false, canRead: false }); assert.doesNotMatch(readOnly, /project_memory/);
  assert.equal(K.projectMemoryPrompt({ name: 'shop', notes: [], canSave: false }), ''); assert.equal(K.projectMemoryPrompt({ name: 'shop', notes: [], lean: true }), '', 'a small model hears nothing about an empty one');
  assert.ok(K.projectMemoryPrompt({ name: 'shop', notes: notes.slice(0, 2), lean: true }).length < p.length);
});

test('one place for a repository, its folders and its worktrees; a submodule and a plain folder have their own', { timeout: 60000 }, () => {
  const repo = dir('Shop App'); git(repo, 'init', '-q'); fs.writeFileSync(path.join(repo, 'a.txt'), 'a'); git(repo, 'add', '.'); git(repo, 'commit', '-qm', 'first');
  fs.mkdirSync(path.join(repo, 'src', 'deep'), { recursive: true }); const wt = path.join(tmp, 'shop-worktree'); git(repo, 'worktree', 'add', '-q', wt);
  assert.equal(memoryRoot(repo), repo); assert.equal(memoryRoot(path.join(repo, 'src', 'deep')), repo); assert.equal(memoryRoot(wt), repo); assert.equal(memoryKey(memoryRoot(wt)), memoryKey(repo));
  const lib = dir('lib-src'); git(lib, 'init', '-q'); fs.writeFileSync(path.join(lib, 'l.txt'), 'l'); git(lib, 'add', '.'); git(lib, 'commit', '-qm', 'l');
  git(repo, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', lib, 'vendor'); assert.equal(memoryRoot(path.join(repo, 'vendor')), path.join(repo, 'vendor'));
  const plain = dir('plain'); assert.equal(memoryRoot(plain), plain); fs.mkdirSync(path.join(plain, '.git')); assert.equal(memoryRoot(plain), plain, 'an empty .git is no repository');
  const home = dir('home'); git(home, 'init', '-q'); fs.mkdirSync(path.join(home, 'proj')); assert.equal(memoryRoot(path.join(home, 'proj'), home), path.join(home, 'proj'), 'a home folder kept in Git isn’t every project in it'); assert.equal(memoryRoot(home, home), home);
  assert.equal(memoryRoot('ssh://me@box/srv/app/'), 'ssh://me@box/srv/app'); assert.match(memoryKey('ssh://me@box/srv/app'), /^app-[0-9a-f]{10}$/); assert.equal(memoryRoot(''), '');
});

test('project notes on disk: saved, updated, renamed, deleted, listed in MEMORY.md, never outside their folder', async () => {
  const { project, history, dataDir, tick } = rig('store'); const ws = dir('store-ws'); const at = { workspace: ws };
  assert.equal((await project.save({ workspace: '' }, { text: 'x' })).code, 'no-project');
  const a = await project.save(at, { name: 'Release Steps', description: 'Tag before the build', kind: 'working', text: 'Tag first.', chat: 'c1' }); assert.equal(a.action, 'added'); assert.equal(a.note.name, 'release-steps');
  assert.equal((await project.save(at, { name: 'release-steps', text: 'Tag first.' })).action, 'same'); tick(1000);
  const b = await project.save(at, { name: 'release-steps', text: 'Tag first, then build.' }); assert.equal(b.action, 'updated'); assert.equal(b.note.description, 'Tag before the build', 'what isn’t given stays'); assert.equal(b.note.kind, 'working'); assert.equal(b.note.chat, 'c1');
  assert.equal((await project.save(at, { name: 'x', text: '  ' })).code, 'empty'); assert.equal((await project.save(at, { name: 'x', text: 'y'.repeat(K.NOTE_MAX + 1) })).code, 'long');
  assert.equal((await project.save(at, { name: 'x', text: 'The token: ghp_abcdefghijklmnopqrstuvwxyz123456' })).code, 'secret');
  await project.save(at, { name: '../../escape', description: 'Nope', text: 'Stays inside.' }); const list = await project.list(at); assert.deepEqual(list.notes.map((n) => n.name).sort(), ['escape', 'release-steps']);
  assert.ok(list.dir.startsWith(path.join(dataDir, 'project-memory'))); assert.ok(fs.existsSync(path.join(list.dir, 'escape.md'))); assert.equal(list.notes[0].text, undefined, 'the list carries no text');
  assert.match(fs.readFileSync(path.join(list.dir, 'MEMORY.md'), 'utf8'), /\[release-steps\]\(release-steps\.md\) \[working/);
  assert.equal((await project.save(at, { was: 'escape', name: 'release-steps', text: 'z' })).code, 'taken'); const ren = await project.save(at, { was: 'escape', name: 'kept', text: 'Stays inside.' }); assert.equal(ren.ok, true); assert.ok(!fs.existsSync(path.join(list.dir, 'escape.md')));
  // written by hand in an editor: there at once
  fs.writeFileSync(path.join(list.dir, 'by-hand.md'), 'The staging server is called Marge.'); assert.equal((await project.read(at, 'by-hand')).description, 'The staging server is called Marge.');
  assert.equal((await project.projects())[0].count, 3); assert.equal((await project.list({ key: list.key })).name, 'store-ws'); assert.equal(await project.list({ key: '../..' }), null); assert.equal(await project.list({ key: `x-${'0'.repeat(10)}` }), null);
  for (const n of ['by-hand', 'kept', 'release-steps']) assert.equal((await project.remove(at, n)).ok, true); assert.equal((await project.remove(at, 'kept')).code, 'gone');
  assert.ok(!fs.existsSync(list.dir), 'the last note takes the folder with it'); assert.deepEqual(await project.projects(), []);
  const h = await history.list({ kind: 'project' }); assert.equal(h[0].what, 'removed'); assert.equal(h[0].item.text, 'Tag first, then build.'); assert.equal(h.at(-1).what, 'added');
});

test('secrets: a value is refused, a mention isn’t', () => {
  for (const t of ['password: hunter2secret', 'API_KEY=abc123def456', 'the token is a1b2c3d4e5f6', '-----BEGIN RSA PRIVATE KEY-----', 'sk-ant-REDACTED']) assert.equal(holdsSecret(t), true, t);
  for (const t of ['The API key is in 1Password', 'Never print tokens in the log', 'Passwords go through ask_secret', 'the token is refreshed every hour', 'Release notes are written by hand']) assert.equal(holdsSecret(t), false, t);
});

test('the history says what changed and by whom, and two programs’ lists become one', async () => {
  const was = [{ id: 'a', text: 'A', source: 'auto' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }]; const is = [{ id: 'a', text: 'A2', source: 'auto' }, { id: 'c', text: 'C', muted: true }, { id: 'd', text: 'D', source: 'agent' }];
  const d = changesById(was, is); assert.deepEqual([d.added.length, d.changed.length, d.removed.length], [1, 2, 1]);
  assert.deepEqual(historyOf('chats', was, is).map((h) => [h.what, h.by, h.text]), [['added', 'agent', 'D'], ['changed', 'you', 'A2'], ['removed', 'you', 'B']], 'pausing one is no change to what is remembered');
  assert.deepEqual(mergeById([{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'x', text: 'X' }], was, is).map((x) => x.text), ['A2', 'X', 'C', 'D'], 'theirs, with ours done to it');

  const { center, history, s, file, tick } = rig('hist'); await center.changeSaved({ text: 'Short answers' }); const id = s.savedInfo[0].id; await center.changeSaved({ action: 'change', id, text: 'Very short answers' });
  // another program (the terminal) saves one of its own in the meantime
  const disk = JSON.parse(fs.readFileSync(file, 'utf8')); disk.savedInfo.push({ id: 'cli', text: 'From the terminal', created: 1 }); fs.writeFileSync(file, JSON.stringify(disk, null, 1));
  await center.changeSaved({ action: 'remove', id }); assert.deepEqual(s.savedInfo.map((x) => x.text), ['From the terminal']);
  const list = await center.historyList({}); assert.deepEqual(list.map((h) => h.what), ['removed', 'changed', 'added']); assert.equal(list[1].before, 'Short answers'); assert.equal(list[0].item, undefined); assert.equal(list[0].canPutBack, true);
  assert.equal((await center.putBack(list[0].id)).ok, true); assert.deepEqual(s.savedInfo.map((x) => x.text), ['From the terminal', 'Very short answers']); await center.putBack(list[1].id); assert.equal(s.savedInfo[1].text, 'Short answers');
  assert.equal((await center.putBack('nope')).ok, false); tick(31 * 864e5); assert.equal((await center.historyList({})).length, 0, 'after 30 days it is gone');
  await center.changeSaved({ text: 'Again' }); await center.forget('saved'); assert.equal(s.savedInfo.length, 0); assert.equal((await center.historyList({ kind: 'saved' })).length, 0, 'forgetting everything takes the history with it');
});

test('a project’s last note comes back from the history too', async () => {
  const { center, project } = rig('back'); const ws = dir('back-ws'); const at = { workspace: ws }; await project.save(at, { name: 'one', description: 'The only one', kind: 'place', text: 'Here.' });
  await project.remove(at, 'one'); const h = (await center.historyList({ kind: 'project' }))[0]; assert.equal((await center.putBack(h.id)).ok, true); const n = await project.read(at, 'one'); assert.equal(n.text, 'Here.'); assert.equal(n.kind, 'place');
});

const chat = (id, ...said) => ({ id, title: `Chat ${id}`, updated: Date.UTC(2026, 11, 19), messages: said.flatMap((content) => [{ role: 'user', content }, { role: 'assistant', content: 'ok' }]) });
test('learning from chats: only what the user wrote there, topics need two chats, and nothing invented', () => {
  const texts = ['I am a nurse and I work night shifts. Can you help with my Roblox Lua inventory script?', 'My Roblox Lua script crashes, fix it please. I always want short answers.', 'What is the capital of Japan?'];
  assert.equal(vetLearned({ text: 'Nurse, works night shifts', category: 'fact', chats: [1] }, texts).ok, true);
  assert.deepEqual(vetLearned({ text: 'Roblox Lua scripts', category: 'topic', chats: [1, 2] }, texts).from, [0, 1]);
  assert.match(vetLearned({ text: 'Roblox Lua scripts', category: 'topic', chats: [1] }, texts).reason, /more than one/);
  // however the model wraps its answer; and it is never asked in JSON mode, which allows one object where a list is asked for
  const a = { text: 'Lives in Utrecht', category: 'fact', chats: [1] }; const b = { text: 'Nurse', chats: [2] };
  for (const said of [[a, b], { memories: [a, b] }]) assert.deepEqual(parseMemoryReply(JSON.stringify(said)), [a, b]); assert.deepEqual(parseMemoryReply(`Here:\n\`\`\`json\n${JSON.stringify([a, b], null, 2)}\n\`\`\``), [a, b]);
  assert.deepEqual(parseMemoryReply(JSON.stringify(a)), [a]); assert.deepEqual(parseMemoryReply(`${JSON.stringify(a)},\n${JSON.stringify(b)}`), [a, b]); assert.deepEqual(parseMemoryReply(`["Chat 1": ${JSON.stringify(a)}, "Chat 2": ${JSON.stringify(b)}]`), [a, b]);
  assert.deepEqual(parseMemoryReply('[]'), []); assert.deepEqual(parseMemoryReply('Nothing to keep.'), []); assert.deepEqual(parseMemoryReply('{"memories": []}'), []);
  assert.doesNotMatch(/createChatLearner\(\{.*/.exec(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'))[0], /json: true/);
  // something said on the way to a question counts, a condition or a plain question doesn't
  const one = (said, text) => vetLearned({ text, category: 'project', chats: [1] }, [said]).ok;
  assert.equal(one('I’m building a chess engine in Rust, how do I store the board?', 'Building a chess engine in Rust'), true);
  const asked = 'I’m building a chess engine in Rust, how do I store the board?'; assert.equal(vetLearned({ text: asked, category: 'project', chats: [1] }, [asked]).text, 'I’m building a chess engine in Rust'); assert.equal(vetLearned({ text: 'How do I store the board?', chats: [1] }, [asked]).ok, false);
  for (const said of ['If I use Rust, how do I store the board?', 'When I work in Rust, what is a trait?', 'How do I use Rust, and is it fast?']) assert.equal(one(said, 'Uses Rust'), false, said);
  // and what is said in the other languages, also with a word English has too
  for (const [said, text] of [['Ich baue eine Schachengine in Rust.', 'Baut eine Schachengine in Rust'], ['Trabajo de enfermera a tiempo completo en Madrid.', 'Trabaja de enfermera en Madrid'], ['Je travaille à Lyon, on construit une app en Rust.', 'Construit une app en Rust à Lyon'], ['Moro em Lisboa e trabalho como professor.', 'Mora em Lisboa, trabalho como professor'], ['Saya tinggal di Bandung dan kerja sebagai guru.', 'Tinggal di Bandung, kerja sebagai guru'], ['Я живу в Казани и работаю учителем.', 'Живу в Казани, работаю учителем']]) assert.equal(one(said, text), true, said);
  assert.equal(memoryGate('Wie heißt die Hauptstadt in Japan?').ok, false); assert.equal(memoryGate('ok cool, on it').ok, false); assert.equal(memoryGate('Search the latest news in Rio de Janeiro').ok, false);
  assert.equal(vetLearned({ text: 'Lives in Tokyo', category: 'fact', chats: [3] }, texts).ok, false); assert.equal(vetLearned({ text: 'Doctor in Berlin', category: 'fact', chats: [1] }, texts).ok, false);
  assert.equal(vetLearned({ text: 'Wants to know the capital of Japan', category: 'fact', chats: [3] }, texts).ok, false); assert.equal(vetLearned({ text: 'Nurse', category: 'fact', chats: [9] }, texts).ok, false);
});

test('the background pass: reads each chat once, keeps where it came from, never brings back what was deleted', async () => {
  const chats = [chat('c1', 'I am a nurse and I work night shifts at the hospital downtown.'), chat('c2', 'I always want short answers, please keep that in mind for later.'), { ...chat('auto', 'I am an automation with a very long prompt that nobody typed.'), automation: true }];
  let out = '[{"text":"Nurse, works night shifts","category":"fact","chats":[1]},{"text":"Lives on Mars","category":"fact","chats":[1]}]';
  const r = rig('learn', { chats, reply: async () => out }); const { s, learner, center, asked, tick, history } = r;
  assert.deepEqual(await learner.tick(), { skipped: 'busy' }); tick(11 * 60_000); const a = await learner.tick(); assert.deepEqual([a.ok, a.looked, a.added], [true, 2, 1]);
  assert.doesNotMatch(asked[0][1].content, /automation/); assert.deepEqual(s.memories.map((m) => [m.text, m.source, m.chats]), [['Nurse, works night shifts', 'auto', ['c1']]]); assert.equal((await history.list({}))[0].by, 'learned');
  tick(4 * 3600_000); assert.deepEqual(await learner.tick(), { skipped: 'nothing' }); assert.equal(asked.length, 1, 'nothing new: no model call');
  // more words in one chat: only those are read, and the same memory now knows both chats
  chats[1].messages.push({ role: 'user', content: 'By the way I am a nurse too and I work night shifts, so mornings are bad.' }); tick(4 * 3600_000); await learner.tick(); assert.equal(asked.length, 2); assert.doesNotMatch(asked[1][1].content, /keep that in mind/); assert.deepEqual(s.memories[0].chats, ['c1', 'c2']);
  await learner.forgetChat('c1'); assert.deepEqual(s.memories[0].chats, ['c2']); await learner.forgetChat('c2'); assert.equal(s.memories.length, 0, 'the last chat takes it along'); assert.equal((await history.list({}))[0].by, 'chat');
  assert.equal(await learner.chatBack('c2'), 1); assert.equal(s.memories.length, 1); await learner.forgetChat('c2'); await learner.chatGone('c2'); assert.equal(await learner.chatBack('c2'), 0, 'deleted for good: the history no longer has it');
  // deleted by the user: it doesn't come back from a chat that still says it
  await center.changeLearned({ text: 'Nurse, works night shifts', category: 'fact', source: 'auto', chat: 'c1' }); await center.changeLearned({ action: 'remove', id: s.memories[0].id }); chats[0].messages.push({ role: 'user', content: 'As I said, I am a nurse and I work night shifts at the hospital.' }); const again = await learner.run(); assert.equal(again.ok, true); assert.equal(again.added, 0);
  s.memChats = false; assert.deepEqual(await learner.tick(), { skipped: 'off' }); out = 'no'; s.memChats = true; s.autoMemory = false; assert.deepEqual(await learner.tick(), { skipped: 'off' });
});

test('what the user asked for, edited or pinned stays when its chat goes', async () => {
  const { s, learner } = rig('keep', { settings: { memories: [{ id: '1', text: 'asked', chats: ['c'], asked: true }, { id: '2', text: 'edited', chats: ['c'], edited: true }, { id: '3', text: 'pinned', chats: ['c'], core: true }, { id: '4', text: 'learned', chats: ['c'] }, { id: '5', text: 'older, from who knows where' }] } });
  await learner.forgetChat('c'); assert.deepEqual(s.memories.map((m) => m.id), ['1', '2', '3', '5']);
});

test('the memory tools: each kind under its own heading, the right place for each, and a switch that holds', async () => {
  const { s, center, project } = rig('tools'); const ws = dir('tools-ws'); const t = (name, args, o = {}) => center.tool(name, args, { workspace: ws, chat: 'c1', ...o });
  assert.equal((await t('remember', { text: 'Uses Windows 11', category: 'fact' }, { userText: 'I use Windows 11' })).output, 'Memory added.'); assert.deepEqual(s.memories[0].chats, ['c1']); assert.equal(s.memories[0].asked, undefined);
  assert.match((await t('remember', { text: 'My name is Marisol', scope: 'saved' }, { userText: 'Remember this: my name is Marisol' })).output, /own words/); assert.equal(s.savedInfo[0].by, 'agent');
  assert.match((await t('remember', { text: 'Name: Marisol', scope: 'saved' }, { userText: 'Remember this: my name is Marisol' })).output, /already: my name is Marisol/); assert.equal(s.savedInfo.length, 1);
  assert.match((await t('remember', { text: 'This project uses pnpm, not npm', scope: 'project' })).output, /Saved the project note "pnpm-not-npm"/);
  assert.match((await t('project_memory', { action: 'save', name: 'staging', description: 'The staging server is Marge', kind: 'place', text: 'marge.local, port 8080' })).output, /Saved the project note "staging"/);
  const all = (await t('memory_list', {})).output; assert.match(all, /Memory Summary[^\n]*\n\S+ My name is Marisol/); assert.match(all, /From chats[^\n]*\n\S+ \[fact\] Uses Windows 11/); assert.match(all, /Project memory \(only tools-ws\)[^\n]*\n- /);
  assert.doesNotMatch((await t('memory_list', { scope: 'global' })).output, /Project memory/); assert.doesNotMatch((await t('memory_list', { scope: 'project' })).output, /Memory Summary/);
  assert.match((await t('project_memory', { action: 'read', name: 'Staging' })).output, /marge\.local, port 8080/); assert.match((await t('project_memory', { action: 'read', name: 'nope' })).output, /There are: /); assert.match((await t('memory_read', { id: 'staging' })).output, /marge\.local/);
  assert.match((await t('memory_read', { id: s.savedInfo[0].id })).output, /Memory Summary/); assert.equal((await t('memory_read', { id: 'zzz' })).ok, false);
  // nothing happens while it is only checked, and in Plan mode notes are only read
  assert.equal((await t('project_memory', { action: 'delete', name: 'staging' }, { check: true })).ok, true); assert.ok(await project.read({ workspace: ws }, 'staging')); assert.match((await t('project_memory', { action: 'save', name: 'x', text: 'y' }, { readOnly: true })).output, /Plan mode/);
  assert.match((await t('memory_forget', { id: s.savedInfo[0].id }, { userText: 'What time is it?' })).output, /doesn’t ask/); assert.equal(s.savedInfo.length, 1); assert.equal((await t('memory_forget', { id: s.savedInfo[0].id }, { userText: 'Forget my name please' })).ok, true); assert.equal(s.savedInfo.length, 0);
  assert.equal((await t('memory_forget', { id: 'staging' })).ok, true); assert.equal(await project.read({ workspace: ws }, 'staging'), null);
  s.memProject = false; s.memChats = false; s.memSaved = false;
  for (const [n, a] of [['project_memory', { action: 'list' }], ['project_memory', { action: 'save', name: 'x', text: 'y' }], ['remember', { text: 'Uses a Mac' }], ['remember', { text: 'Remember my cat', scope: 'saved' }]]) { const r = await t(n, a, { userText: 'Remember my cat' }); assert.equal(r.ok, false); assert.match(r.output, /turned off by the user/); }
  assert.match((await t('memory_list', {})).output, /Memory Summary: turned off[\s\S]*From Chats: turned off[\s\S]*Project Memory: turned off/); assert.equal((await center.forTurn(ws)).project, null);
  s.memProject = true; assert.match((await center.tool('project_memory', { action: 'list' }, {})).output, /no project folder/);
});

test('files: every kind goes out and comes in again, older files too, and nothing is lost on the way', async () => {
  const a = rig('out'); const ws = dir('out-ws'); await a.center.changeSaved({ text: 'Line one\nLine two' }); await a.center.changeLearned({ text: 'Uses Windows 11', category: 'fact', source: 'auto' }); await a.project.save({ workspace: ws }, { name: 'n1', description: 'First', kind: 'lesson', text: 'Text one' });
  const file = a.center.exportFile(); assert.equal(file.format, 'comedy-harness-memory'); assert.equal(file.version, 1); const notes = await a.center.exportNotes({ workspace: ws }); assert.equal(notes.format, 'comedy-harness-project-memory'); assert.ok(!JSON.stringify(notes).includes(tmp.replace(/\\/g, '\\\\')), 'no folder of this PC in it');
  const b = rig('in'); const to = dir('in-ws'); const r = await b.center.importFiles([{ name: 'm.json', text: JSON.stringify(file) }, { name: 'p.json', text: JSON.stringify(notes) }], { workspace: to }); assert.deepEqual([r.added, r.skipped, r.problems.length], [3, 0, 0]);
  assert.equal(b.s.savedInfo[0].text, 'Line one\nLine two'); assert.equal(b.s.memories[0].text, 'Uses Windows 11'); assert.equal((await b.project.read({ workspace: to }, 'n1')).kind, 'lesson');
  assert.equal((await b.center.importFiles([{ name: 'm.json', text: JSON.stringify(file) }, { name: 'p.json', text: JSON.stringify(notes) }], { workspace: to })).skipped, 3, 'the same again: nothing twice');
  // a file from before there were three kinds, Markdown notes with their MEMORY.md, and plain lines
  const old = { format: 'comedy-harness-memory', version: 1, memories: [{ text: 'Typed by me', source: 'you', created: 1 }, { text: 'Prefers tabs', source: 'auto', category: 'preference', created: 2 }, { text: 'Uses Vite here', source: 'agent', category: 'project', project: to, created: 3 }] };
  assert.equal((await b.center.importFiles([{ name: 'old.json', text: JSON.stringify(old) }], {})).added, 3); assert.ok(b.s.savedInfo.some((x) => x.text === 'Typed by me')); assert.ok(b.s.memories.some((x) => x.text === 'Prefers tabs')); assert.ok(!b.s.memories.some((x) => x.project)); assert.ok(await b.project.read({ workspace: to }, 'vite-here'));
  const md = await b.center.importFiles([{ name: 'MEMORY.md', text: '- [x](x.md)' }, { name: 'x.md', text: '---\nname: x\ndescription: About x\n---\nBody' }], { workspace: to, into: 'project' }); assert.equal(md.added, 1);
  assert.equal((await b.center.importFiles([{ name: 'l.txt', text: '- Answer in English\n# title\n2. No emojis' }], { into: 'saved' })).added, 2); assert.equal((await b.center.importFiles([{ name: 'l.txt', text: 'Works as a carpenter' }], { into: 'chats' })).added, 1);
  const bad = await b.center.importFiles([{ name: 'x.json', text: '{"a":1}' }, { name: 'y.json', text: '{oops' }, { name: 'z.txt', text: '' }], {}); assert.deepEqual(bad.problems.map((p) => p.code), ['none', 'json', 'none']);
  assert.equal((await b.center.importFiles([{ name: 'p.json', text: JSON.stringify(notes) }], {})).problems[0].code, 'no-project');
});

test('the server: an older version’s one list becomes three kinds, and every route answers', { timeout: 90000 }, async () => {
  const data = dir('server'); const ws = dir('server-ws'); const port = 7300 + Math.floor(Math.random() * 90);
  const memories = [{ id: 'y', text: 'Typed by me, exactly so', category: 'rule', source: 'you', created: 1 }, { id: 'a', text: 'Prefers tabs', category: 'preference', source: 'auto', created: 2 }, { id: 'p', text: 'Uses Vite here', category: 'project', source: 'agent', created: 3, project: ws }];
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, newDefaultsOn: 1, autoMemory: false, memories, obsidianVault: '' }));
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 40000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const H = { 'x-comedy': '1', 'content-type': 'application/json' }; const call = async (p, body, method = body ? 'POST' : 'GET') => (await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: H, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
    const at = `workspace=${encodeURIComponent(ws)}`; let o; for (let i = 0; i < 50; i++) { o = await call(`/api/memory?${at}`); if (o.project?.notes.length && o.memories.length === 1) break; await new Promise((r) => { setTimeout(r, 100); }); }
    assert.deepEqual(o.on, { saved: true, chats: true, project: true }); assert.deepEqual(o.savedInfo.map((x) => x.text), ['Typed by me, exactly so']); assert.deepEqual(o.memories.map((x) => x.text), ['Prefers tabs']); assert.deepEqual(o.project.notes.map((n) => n.name), ['vite-here']); assert.equal(o.projects.length, 1); assert.equal(o.learn.on, true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'memory', 'before-kinds.json'), 'utf8')).memories.length, 3, 'the list as it was is kept');
    const s = await call('/api/settings'); assert.equal(s.autoMemory, true); assert.equal(s.memoryKinds, 1); const turn = await call(`/api/memory/turn?${at}`); assert.equal(turn.project.name, 'server-ws'); assert.equal(turn.savedInfo.length, 1);
    const add = await call('/api/memory/saved', { text: 'No emojis' }); assert.equal(add.ok, true); assert.equal((await call('/api/memory/saved', { text: 'No emojis' })).code, 'twice'); assert.equal((await call('/api/memory/chats', { text: 'Has a cat', category: 'fact' })).action, 'added');
    assert.equal((await call('/api/memory/note', { workspace: ws, name: 'one', description: 'One', kind: 'lesson', text: 'Text' })).action, 'added'); assert.equal((await call(`/api/memory/note?${at}&name=one`)).note.text, 'Text'); assert.equal((await call('/api/memory/tool', { name: 'project_memory', args: { action: 'read', name: 'one' }, workspace: ws })).ok, true); assert.equal((await call('/api/memory/note', { workspace: ws, action: 'delete', name: 'one' })).ok, true);
    const h = await call('/api/memory/history'); assert.equal(h.list[0].what, 'removed'); assert.equal((await call('/api/memory/history', { action: 'back', id: h.list[0].id })).ok, true); assert.equal((await call(`/api/memory/note?${at}&name=one`)).note.text, 'Text');
    assert.equal((await call(`/api/memory/export?kind=project&${at}`)).notes.length, 2); assert.equal((await call('/api/memory/export')).savedInfo.length, 2); assert.equal((await call('/api/memory/import', { files: [{ name: 'a.txt', text: 'Answers in English' }], into: 'saved' })).added, 1);
    // a chat that is deleted takes along what only it had said, and brings it back
    await call('/api/sessions/kindchat', { id: 'kindchat', title: 'T', created: 1, updated: 2, messages: [{ role: 'user', content: 'hi', id: 'm1' }] }, 'PUT'); await call('/api/memory/chats', { text: 'Has a parrot named Kiwi', category: 'fact', source: 'auto', chat: 'kindchat' });
    const has = async () => (await call(`/api/memory?${at}`)).memories.some((x) => /parrot/.test(x.text)); assert.equal(await has(), true); await fetch(`http://127.0.0.1:${port}/api/sessions/kindchat`, { method: 'DELETE', headers: H }); assert.equal(await has(), false);
    // the whole list through the settings, as before (Undo does it): written down as the user's change
    await call('/api/settings', { memories: [], memSaved: false }, 'PUT'); const off = await call(`/api/memory?${at}`); assert.equal(off.memories.length, 0); assert.equal(off.on.saved, false); assert.equal((await call('/api/memory/forget', { kind: 'project', workspace: ws })).count, 2);
    assert.doesNotMatch(JSON.stringify((await call('/api/memory/history')).list), /"item"/);
  } finally { child.kill(); await new Promise((r) => { child.on('exit', r); setTimeout(r, 3000); }); }
});

test('what a message asks of memory: a question about it, where something goes, and the day a passing thing was written', () => {
  for (const t of ['What do you remember about me?', 'what do you know about me', 'Did you use something from another chat?', 'Apa yang kamu ingat tentang aku?', '¿Qué recuerdas de mí?', 'Was weißt du über mich?', 'Que sais-tu de moi ?', 'O que você lembra sobre mim?', 'Что ты обо мне помнишь?', '你记得关于我的什么？', '私について何を覚えている？', '나에 대해 뭘 기억하고 있어?',
    // (each as the docs say it: docs/<language>/features.md)
    ...['en', 'de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN'].flatMap((c) => { const d = fs.readFileSync(path.join(ROOT, 'docs', c, 'features.md'), 'utf8'); const say = d.slice(d.indexOf('<a id="memory">')).split('\n').find((l) => l.startsWith('- **')); const all = [...say.matchAll(/["“„«「]\s?([^"”“»」]+?)\s?["”“»」]/g)].map((m) => m[1]); assert.equal(all.length, 3, c); return all; })]) assert.equal(K.asksAboutMemory(t), true, t);
  for (const t of ['How much memory does this PC have?', 'Fix the memory leak in main.js', 'Remember that I use pnpm', 'What is the capital of Japan?', 'Build a chat app like the other one', 'Fuga de memoria en C']) assert.equal(K.asksAboutMemory(t), false, t);
  assert.match(K.aboutMemoryNote({ memSaved: true, memChats: false, memProject: true }), /From Chats/, 'says which one is off');
  // in a project's chat: about them goes to Saved Info, about the project to its notes; a kind they name wins; without a project all of it is Saved Info
  const where = (t, o = {}) => K.keepsWhere(t, { project: true, ...o });
  assert.equal(where('I like short answers'), 'saved'); assert.equal(where('always answer in Indonesian'), 'saved'); assert.equal(where('the tests need Docker'), 'project'); assert.equal(where('this project uses pnpm'), 'project');
  assert.equal(where('I like short answers', { said: 'save to project memory: I like short answers' }), 'project'); assert.equal(where('the tests need Docker', { said: 'put in Saved Info: the tests need Docker' }), 'saved'); assert.equal(K.keepsWhere('the tests need Docker', { project: false }), 'saved');
  // "until next week" is only true for a while, so its day goes along; what always holds gets none
  const p = K.savedInfoPrompt([{ id: 'a', text: 'I’m in Osaka until next week', created: Date.UTC(2026, 11, 20, 12) }, { id: 'b', text: 'I like tea', created: Date.UTC(2026, 11, 20, 12) }]);
  assert.match(p, /until next week \(written on 2026-12-20\)/); assert.match(p, /- I like tea(?:\n|$)/);
  assert.equal(K.memoryOn({}, 'saved'), true, 'on unless it was turned off'); assert.equal(K.memoryOn({ memSaved: false }, 'saved'), false); assert.equal(K.memoryOn({}, 'nope'), false);
});

test('switches another program turned off stay off, and clearing the history takes nothing else', async () => {
  const { s, file, center } = rig('switches'); await center.changeSaved({ text: 'One' });
  const disk = JSON.parse(fs.readFileSync(file, 'utf8')); disk.memChats = false; fs.writeFileSync(file, JSON.stringify(disk, null, 2)); await center.changeSaved({ text: 'Two' });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).memChats, false, 'the terminal’s switch isn’t written over'); assert.equal(s.memChats, false);
  assert.equal((await center.historyList({})).length, 2); await center.forget('history'); assert.equal((await center.historyList({})).length, 0); assert.deepEqual(s.savedInfo.map((x) => x.text), ['One', 'Two']);
});

test('memory in the terminal: the same three kinds, their switches, the history and the files', { timeout: 120000 }, () => {
  const data = dir('cli'); const ws = dir('cli-ws'); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, newDefaultsOn: 1, memoryKinds: 1, autoMemory: false, obsidianVault: '' }));
  const env = { ...process.env, COMEDY_DATA: data, COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'), NO_COLOR: '1' };
  const run = (...args) => { const r = spawnSync(process.execPath, [path.join(ROOT, 'cli.js'), 'memory', ...args], { cwd: ws, env, encoding: 'utf8', windowsHide: true, timeout: 40000 }); return { code: r.status, out: r.stdout + r.stderr }; };
  const now = () => JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8'));
  assert.equal(run('add', 'Short answers,  please').code, 0); assert.deepEqual(now().savedInfo.map((x) => x.text), ['Short answers,  please']); assert.equal(run('add', 'The tests need Docker', '--project').code, 0);
  const list = run('list'); assert.match(list.out, /Memory Summary[\s\S]*Short answers, {2}please[\s\S]*From Chats[\s\S]*Project Memory[\s\S]*The tests need Docker/);
  assert.equal(run('off', 'chats').code, 0); assert.equal(now().memChats, false); assert.match(run('list').out, /From Chats[^\n]*(?:off|Off)/); assert.equal(run('on', 'chats').code, 0); assert.notEqual(now().memChats, false);
  const id = now().savedInfo[0].id; assert.equal(run('delete', id).code, 0, 'nobody there to answer (y/N)'); assert.equal(now().savedInfo.length, 1, 'so nothing is deleted'); assert.equal(run('delete', id, '--yes').code, 0); assert.equal(now().savedInfo.length, 0); const h = run('history').out; assert.match(h, /Deleted|deleted/); assert.match(run('nonsense').out, /list/);
  const back = /Deleted from Memory Summary: [^\n]*comedy memory restore ([0-9a-f]+)/.exec(h); assert.ok(back, h); assert.equal(run('restore', back[1]).code, 0, h); assert.equal(now().savedInfo.length, 1);
  const file = path.join(tmp, 'mem.json'); assert.equal(run('export', file).code, 0); assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).savedInfo.length, 1); assert.equal(run('import', file).code, 0); assert.equal(now().savedInfo.length, 1, 'nothing twice');
});

// ------------------------------------------------------------------ Always Include and Project Memory are on from the start
test('Always Include is on for what the app saves: it stays when its chats go, a newer fact still replaces it, and turned off it goes along', async () => {
  const chats = [chat('c1', 'I work at Philips in Eindhoven as a tester, since last spring.')]; let out = '[{"text":"Works at Philips in Eindhoven","category":"fact","chats":[1]}]'; let n = 0;
  const { s, file, dataDir, keeper, history, center, now } = rig('always', { chats });
  const saveSettings = async (o) => { keeper.beforeSave(o?.memoryBy || 'you'); fs.writeFileSync(file, JSON.stringify(s)); keeper.saved(); };
  const learner = createChatLearner({ dataDir, getSettings: () => s, saveSettings, keeper, history, allChats: async () => chats, complete: async () => out, newId: () => `l${++n}`, now, always: true });
  assert.equal((await learner.run()).added, 1); assert.equal(s.memories[0].core, true); assert.equal(alwaysIncluded(s.memories[0]), true);
  chats[0].messages.push({ role: 'user', content: 'I changed jobs: I work at ASML in Eindhoven now, still as a tester.' }); out = '[{"text":"Works at ASML in Eindhoven","category":"fact","chats":[1],"replaces":1}]';
  assert.equal((await learner.run()).updated, 1); assert.deepEqual(s.memories.map((m) => [m.text, m.core]), [['Works at ASML in Eindhoven', true]], 'not both of them');
  // the AI's own tool and a file from before say nothing about it, so it is on; a file that says no is believed
  await center.tool('remember', { text: 'Uses Windows 11', category: 'fact' }, { userText: 'I use Windows 11', chat: 'c1' }); assert.equal(s.memories[1].core, true);
  await center.importFiles([{ name: 'm.json', text: JSON.stringify({ format: 'comedy-harness-memory', version: 1, savedInfo: [], memories: [{ text: 'Plays the cello', category: 'fact', source: 'auto', created: 1 }, { text: 'Collects old radios', category: 'fact', source: 'auto', created: 2, core: false }] }) }], {});
  assert.deepEqual(s.memories.slice(2).map((m) => [m.text, m.core]), [['Plays the cello', true], ['Collects old radios', false]]);
  // the switch: a change of the words leaves it as it is, and only what has it on stays without its chats
  const id = s.memories[1].id; await center.changeLearned({ action: 'set', id, core: false }); await center.changeLearned({ action: 'add', id, text: 'Uses Windows 11 Home', category: 'fact', source: 'auto', chat: 'c1', core: true }); assert.equal(s.memories[1].core, false);
  await learner.forgetChat('c1'); assert.deepEqual(s.memories.map((m) => m.text), ['Works at ASML in Eindhoven', 'Plays the cello', 'Collects old radios']); assert.deepEqual(s.memories[0].chats, []);
  assert.match(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), /createChatLearner\(\{.*\balways: true \}\)/, 'the app learns with it on');
});

test('many that are always included: one that was turned off is still found when it fits, and a small model gets the name and the rules first', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, text: `Collects stamps from country ${i + 100}`, category: 'fact', core: true, created: 1000 + i }));
  const list = [{ id: 'name', text: 'Name is Sam', category: 'fact', core: true, created: 1 }, { id: 'rule', text: 'Always answer in short sentences', category: 'rule', core: true, created: 2 }, ...many, { id: 'off', text: 'Keeps bees on the balcony', category: 'fact', core: false, created: 5000 }];
  const fits = rankMemoriesBM25(list, 'What do bees need in winter?'); assert.equal(fits.core.length, 32); assert.deepEqual(fits.retrieved.map((x) => x.id), ['off']); assert.equal(fits.omitted, 0);
  for (const q of ['What is the capital of Japan?', '']) assert.equal(rankMemoriesBM25(list, q).selected.some((x) => x.id === 'off'), false, `turned off: only when it fits (${q || 'nothing asked'})`);
  const small = rankMemoriesBM25(list, 'Which stamps come from country 103?', { coreChars: 200 }); assert.deepEqual(small.core.slice(0, 3).map((x) => x.id), ['rule', 'name', 'm29']);
  assert.ok(small.core.reduce((k, x) => k + x.text.length, 0) <= 200); assert.ok(small.core.length < 32); assert.ok(small.retrieved.some((x) => x.id === 'm3'), 'what didn’t fit comes along when it is asked about');
});

test('a new install and an older one: Project Memory and Always Include are on, and what you turn off stays off', { timeout: 120000 }, async () => {
  const start = async (data, f) => {
    const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); }); // (a free one: two of these run at once)
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    try {
      await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 40000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
      return await f(async (p, body, method = body ? 'POST' : 'GET') => (await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: H, ...(body ? { body: JSON.stringify(body) } : {}) })).json());
    } finally { child.kill(); await new Promise((r) => { child.on('exit', r); setTimeout(r, 3000); }); }
  };
  const older = dir('older'); const cores = (s) => s.memories.map((m) => [m.id, m.core]);
  fs.writeFileSync(path.join(older, 'settings.json'), JSON.stringify({ projectsSeeded: true, newDefaultsOn: 2, memoryKinds: 1, obsidianVault: '', memories: [{ id: 'a', text: 'Plays the cello', category: 'fact', source: 'auto', created: 1 }, { id: 'b', text: 'Collects old radios', category: 'fact', source: 'auto', created: 2, core: false }] }));
  await Promise.all([
    start(dir('new-install'), async (call) => { // nothing saved yet
      const d = await call('/api/settings/defaults'); assert.deepEqual([d.memSaved, d.memChats, d.memProject, d.autoMemory], [true, true, true, true]); assert.deepEqual((await call('/api/memory')).on, { saved: true, chats: true, project: true });
    }),
    start(older, async (call) => {
      const s = await call('/api/settings'); assert.equal(s.memProject, true); assert.deepEqual(cores(s), [['a', true], ['b', false]]);
      assert.equal((await call('/api/memory/chats', { action: 'set', id: 'a', core: false })).ok, true); await call('/api/settings', { memProject: false }, 'PUT');
    }),
  ]);
  await start(older, async (call) => { const s = await call('/api/settings'); assert.equal(s.memProject, false); assert.deepEqual(cores(s), [['a', false], ['b', false]], 'the switch-on was once'); });
});
