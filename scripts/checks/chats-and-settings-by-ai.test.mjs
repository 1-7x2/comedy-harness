// The AI tidies up chats (manage_chats, roadmap item T69) and changes a setting (change_setting, T70). Both used to be things it could only
// tell you where to click. What these checks hold on to: deleting a chat and changing a setting ask in every permission preset, with the names
// and the values in the question; permissions, the sandbox, keys and server addresses can't be changed at all; and a wrong name changes nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askWords, createAppChanged } from '../../public/appchanged.js';
import { createChatTool } from '../../lib/chattool.js';
import { createSettingTool, findModel, findSetting } from '../../lib/settingtool.js';
import { SETTINGS } from '../../lib/cli/settings.js';

const DAY = 864e5; const NOW = Date.parse('2027-01-02T12:00:00');
function pretend({ say = true } = {}) {
  const files = new Map([
    { id: 'here-1', title: 'Helping out', updated: NOW - 1000, messages: [1] }, { id: 'pizza-1', title: 'Pizza dough', updated: NOW - 2 * DAY, tags: ['food'], messages: [1, 2, 3] },
    { id: 'pizza-2', title: 'Pizza oven at home', updated: NOW - 40 * DAY, messages: [1] }, { id: 'old-1', title: 'Trip to Oslo', updated: NOW - 90 * DAY, messages: [1, 2] },
    { id: 'pin-1', title: 'Shopping list', updated: NOW - 80 * DAY, pinned: true, messages: [1] }, { id: 'arch-1', title: 'Taxes', updated: NOW - 200 * DAY, archived: true, messages: [1] },
    { id: 'code-1', title: 'New Chat', updated: NOW - 3 * DAY, workspace: 'C:/work/site', addedFolders: ['C:/more'], messages: [1] },
  ].map((c) => [c.id, c]));
  const bin = new Map(); const asked = []; const PROJECTS = [{ id: 'p1', name: 'Website', path: 'C:/work/site' }, { id: 'p2', name: 'Kitchen', path: 'C:/work/kitchen' }];
  const tool = createChatTool({
    chats: async () => [...files.values()].map(({ messages, ...c }) => ({ ...c, tags: c.tags || [], messageCount: messages.length })), now: () => NOW,
    change: async (id, fn) => { const s = files.get(id); if (!s) return null; fn(s); return s; }, tags: (l) => [...new Set(l.map((t) => t.toLowerCase()))],
    projects: () => PROJECTS, projectOf: (w) => PROJECTS.find((p) => p.path === w) || null,
    put: async (id) => { const s = files.get(id); if (!s) return false; bin.set(id, { ...s, deletedAt: NOW }); files.delete(id); return true; }, back: async (id) => { const s = bin.get(id); bin.delete(id); files.set(id, s); return s; }, gone: async () => [...bin.values()],
    card: async (c) => { asked.push(c); return { action: say ? 'accept' : 'decline' }; },
  }).manage_chats;
  return { files, bin, asked, run: (args, ctx = {}) => tool(args, '', { sessionId: 'here-1', ...ctx }), wrong: async (args, ctx) => { const before = JSON.stringify([...files]); const e = await tool(args, '', { sessionId: 'here-1', ...ctx }).then((r) => assert.fail(`it said: ${r.text}`), (x) => x.message); assert.equal(JSON.stringify([...files]), before, 'a mistake changes nothing'); return e; } };
}

test('the list says what a chat is, leaves the archive out, and narrows by words, age and tag', async () => {
  const p = pretend(); const all = (await p.run({})).text;
  assert.match(all, /^6 chats:/); assert.match(all, /"Helping out": .*this chat/); assert.match(all, /"Pizza dough": 2 days ago, 3 messages; tags: food/); assert.doesNotMatch(all, /pizza-1/, 'an id only when two have the same name'); const two = pretend(); two.files.get('old-1').title = 'Pizza dough'; assert.match((await two.run({})).text, /"Pizza dough" \(id old-1\)/); assert.match(all, /New Chat.*project: Website/); assert.doesNotMatch(all, /Taxes/); assert.match(all, /1 chat more in the archive/);
  assert.match((await p.run({ action: 'list', query: 'pizza' })).text, /^2 chats with "pizza"/); assert.match((await p.run({ action: 'list', older_than: 60 })).text, /^2 chats, not used for 60 days/); assert.match((await p.run({ action: 'list', with_tag: '#food' })).text, /^1 chat/);
  assert.match((await p.run({ action: 'list', archived: true })).text, /Taxes/); assert.match((await p.run({ action: 'list', query: 'dragon' })).text, /^0 chats.*search_chats/);
});

test('this chat, a chat by its name, by a part of it, or by its id', async () => {
  const p = pretend();
  const r = await p.run({ action: 'rename', title: '  Dinner\nplans ' }); assert.equal(p.files.get('here-1').title, 'Dinner plans'); assert.match(r.text, /Renamed "Helping out" to "Dinner plans"/); assert.deepEqual(r.meta.chatsChanged, [{ id: 'here-1', patch: { title: 'Dinner plans' } }], 'the window holds the chat that is open, so it is told');
  await p.run({ action: 'rename', chat: 'trip to oslo', title: 'Norway' }); assert.equal(p.files.get('old-1').title, 'Norway');
  await p.run({ action: 'tag', chat: 'dough', tags: ['#Italian', 'food'] }); assert.deepEqual(p.files.get('pizza-1').tags, ['food', 'italian']);
  await p.run({ action: 'untag', chat: 'pizza-1', tags: 'food' }); assert.deepEqual(p.files.get('pizza-1').tags, ['italian']); await p.run({ action: 'pin', chat: 'this chat' }); assert.equal(p.files.get('here-1').pinned, true);
  assert.match(await p.wrong({ action: 'rename', chat: 'pizza', title: 'x' }), /fits 2 chats: "Pizza dough", "Pizza oven at home"\. Take the one the user means by its full name, or ask them which one, by name\. Nothing changed/); assert.match(await p.wrong({ action: 'archive', chat: 'dragons' }), /no chat "dragons".*Nothing changed/); assert.match(await p.wrong({ action: 'rename' }), /title is required/); assert.match(await p.wrong({ action: 'explode' }), /not one of list, rename/); assert.match(await p.wrong({ action: 'tag', chat: 'dough' }), /tags is required/);
});

// A new chat is called like its first message, so it fits what it asks for itself.
test('"delete my chat about the trip" means the other one, not the chat it is said in', async () => {
  const p = pretend(); p.files.get('here-1').title = 'Delete my chat about the trip to Oslo'; const r = await p.run({ action: 'delete', chat: 'trip' }); assert.deepEqual(r.meta.chatsGone, ['old-1']); assert.deepEqual(p.asked[0].names, ['Trip to Oslo']);
  const twins = pretend(); twins.files.get('old-1').title = 'Pizza dough'; assert.match(await twins.wrong({ action: 'archive', chat: 'dough' }), /"Pizza dough" \(id pizza-1\), "Pizza dough" \(id old-1\)\. Take the one the user means by its full name or id/);
});

// "Tag this chat with pizza" came as { tags: pizza, query: pizza } (gemma4:e4b), and every chat with pizza in its name got the tag.
test('the new tag written down twice doesn’t say which chats: only this one gets it', async () => {
  const p = pretend(); await p.run({ action: 'tag', tags: 'pizza', query: '#pizza' }); assert.deepEqual([...p.files.values()].filter((c) => (c.tags || []).includes('pizza')).map((c) => c.id), ['here-1']); await p.run({ action: 'tag', tags: 'italian', query: 'pizza' }); assert.deepEqual([...p.files.values()].filter((c) => (c.tags || []).includes('italian')).map((c) => c.id).sort(), ['here-1', 'pizza-1', 'pizza-2'], 'other words still say which ones');
});

test('"archive my old chats" takes the old ones, and leaves this chat and the pinned ones alone', async () => {
  const p = pretend(); const r = await p.run({ action: 'archive', older_than: 30 });
  assert.deepEqual([...p.files.values()].filter((c) => c.archived).map((c) => c.id).sort(), ['arch-1', 'old-1', 'pizza-2']); assert.match(r.text, /Archived 2 chats.*pinned ones were left alone/); assert.equal(p.asked.length, 0, 'it can be put back the same way, so nobody is asked');
  await p.run({ action: 'unarchive', chat: 'Trip to Oslo' }); assert.equal(p.files.get('old-1').archived, false); assert.match((await p.run({ action: 'archive', query: 'nothing like it' })).text, /No chat fits/);
});

test('into a project, with its folder, and out again', async () => {
  const p = pretend(); const r = await p.run({ action: 'move', chat: 'code-1', project: 'kitchen' }); const c = p.files.get('code-1');
  assert.equal(c.workspace, 'C:/work/kitchen'); assert.deepEqual(c.addedFolders, [], 'the folders added for the other project stay behind with it'); assert.equal(r.meta.chatsChanged[0].project, 'p2');
  await p.run({ action: 'move', chat: 'code-1', project: 'none' }); assert.equal(p.files.get('code-1').noProject, true); assert.match(await p.wrong({ action: 'move', chat: 'code-1', project: 'Garden' }), /no project "Garden".*Website, Kitchen/);
});

test('deleting asks every time, in every permission preset, says which ones, and can be taken back', async () => {
  for (const preset of ['ask', 'reads', 'workspace', 'sandbox', 'auto', 'all']) { const p = pretend(); await p.run({ action: 'delete', chats: ['dough', 'Trip to Oslo'] }, { preset }); assert.deepEqual(p.asked[0].names, ['Pizza dough', 'Trip to Oslo'], preset); assert.equal(p.asked[0].kind, 'chats'); assert.equal(p.bin.size, 2); assert.equal((await p.run({ action: 'restore', chat: 'dough' })).meta.chatsChanged[0].id, 'pizza-1'); assert.ok(p.files.has('pizza-1')); }
  const no = pretend({ say: false }); assert.match(await no.wrong({ action: 'delete', chat: 'dough' }, { preset: 'all' }), /Nothing was deleted: the user declined it/);
  const quiet = pretend(); assert.match(await quiet.wrong({ action: 'delete', chat: 'dough' }, { preset: 'dontask' }), /nobody was there to say yes/); assert.equal(quiet.asked.length, 0, 'with "Don’t Ask" it is refused instead of asked');
  const term = pretend(); const said = []; await term.run({ action: 'delete', query: 'pizza' }, { confirm: async (q) => { said.push(q); return true; } }); assert.match(said[0].question, /Move these 2 chats to Recently Deleted: “Pizza dough”, “Pizza oven at home”\?/); assert.equal(term.asked.length, 0);
  const own = pretend(); assert.match(await own.wrong({ action: 'delete' }), /the chat you are working in/); assert.equal(own.asked.length, 0); const sweep = pretend(); await sweep.run({ action: 'delete', chat: 'all' }); assert.deepEqual([...sweep.files.keys()].sort(), ['arch-1', 'here-1', 'pin-1'], '"delete all my chats" is never this one, never a pinned one, and never one in the archive, which nobody sees');
});

function desk({ say = true, language = 'en' } = {}) {
  const s = { language, webResults: { min: 5, max: 12, custom: false }, jokes: true, contextLength: 8192, outputStyle: '', permissionPreset: 'reads', permissions: { askBeforeDownload: true }, ollamaUrl: 'http://127.0.0.1:11434', apiKeys: { openai: 'sk-not-real' }, think: 'on', spendCapDaily: 0 }; const first = JSON.parse(JSON.stringify(s)); const asked = [];
  const MODELS = [{ provider: 'ollama', name: 'gemma4:e4b' }, { provider: 'ollama', name: 'qwen3.5:4b' }, { provider: 'ollama', name: 'qwen3.5:9b' }, { provider: 'openai', name: 'gpt-9-mini', label: 'GPT-9 mini' }];
  const tool = createSettingTool({ settings: () => s, put: async (p) => { Object.assign(s, p); }, defaults: async () => first, models: async () => MODELS, chat: async () => ({ model: { provider: 'ollama', name: 'gemma4:e4b' }, think: 'low' }), card: async (c) => { asked.push(c); return { action: say ? 'accept' : 'decline' }; } }).change_setting;
  return { s, asked, run: (args, ctx = {}) => tool(args, '', { sessionId: 'here-1', ...ctx }), wrong: async (args, ctx) => { const before = JSON.stringify(s); const e = await tool(args, '', { sessionId: 'here-1', ...ctx }).then((r) => assert.fail(`it said: ${r.text}`), (x) => x.message); assert.equal(JSON.stringify(s), before); return e; },
    final: async (args) => { const before = JSON.stringify(s); const r = await tool(args, '', { sessionId: 'here-1' }); assert.equal(JSON.stringify(s), before); return r.text; } };
}

test('a setting changes after the yes, and the question and the answer say what it was before', async () => {
  const d = desk(); const r = await d.run({ setting: 'maximum web results', value: '20 results' }); assert.deepEqual(d.s.webResults, { min: 5, max: 20, custom: false }); assert.match(r.text, /Maximum Web Results per Answer: 12 → 20/); assert.deepEqual([d.asked[0].kind, d.asked[0].from, d.asked[0].to], ['setting', '12', '20']); assert.deepEqual(r.meta, { settingsChanged: ['webResults'] });
  for (const [setting, value, key, want] of [['language', 'German', 'language', 'de'], ['Comedy Flavor', false, 'jokes', false], ['context window', '32768', 'contextLength', 32768], ['context', '16k', 'contextLength', 16384], ['output style', 'Concise', 'outputStyle', 'concise'], ['jokes', 'enabled', 'jokes', true], ['daily spending limit', '$5', 'spendCapDaily', 5]]) { await d.run({ action: 'change', setting, value }); assert.equal(d.s[key], want, `${setting} = ${value}`); }
  const n = d.asked.length; assert.match((await d.run({ setting: 'web-max', value: 20 })).text, /is 20 already. Nothing changed/); assert.equal(d.asked.length, n, 'nothing to change, nothing to ask'); await d.run({ action: 'reset', setting: 'web-max' }); assert.equal(d.s.webResults.max, 12);
  const list = (await d.run({})).text; assert.match(list, /web-max \(Maximum Web Results per Answer\): 12/); assert.doesNotMatch(list, /sk-not-real|Download Guard|11434/);
});

test('it asks in every preset, and a no changes nothing', async () => {
  for (const preset of ['ask', 'reads', 'workspace', 'sandbox', 'auto', 'all']) { const d = desk(); await d.run({ setting: 'jokes', value: 'off' }, { preset }); assert.equal(d.asked.length, 1, preset); }
  assert.match(await desk({ say: false }).wrong({ setting: 'jokes', value: 'off' }, { preset: 'all' }), /the user declined it/); const q = desk(); assert.match(await q.wrong({ setting: 'jokes', value: 'off' }, { preset: 'dontask' }), /nobody was there to say yes/); assert.equal(q.asked.length, 0);
});

test('what keeps the user safe is never changed by the AI, not even with a yes', async () => {
  const d = desk(); const guarded = [...SETTINGS.find(([g]) => g === 'Permissions')[1].map((x) => x.id), 'ollama', 'searxng']; assert.ok(guarded.length >= 9);
  for (const id of guarded) for (const action of ['change', 'reset']) assert.match(await d.final({ action, setting: id, value: 'off' }), /^Not changed\. .*never changed by the AI/, `${id} ${action}`);
  for (const [setting, where] of [['turbo mode', /Permissions/], ['sandbox', /Permissions/], ['openai api key', /Keys are never touched/], ['dark mode', /dark only/], ['nickname', /Personalization/]]) assert.match(await d.final({ setting, value: 'on' }), where, setting);
  assert.match(await d.final({ setting: 'permissions.askBeforeDownload', value: false }), /never changed/); assert.match(await d.final({ setting: 'apiKeys', value: 'x' }), /Keys are never touched/); assert.equal(d.asked.length, 0);
});

test('the fast model and the fallback models take the name of a model that is there', async () => {
  const d = desk(); await d.run({ setting: 'fast model', value: 'gemma' }); assert.equal(d.s.fastModel, 'ollama:gemma4:e4b', 'not “gemma4:e4b”, which would be a model e4b of a provider gemma4'); await d.run({ setting: 'fallback-models', value: 'GPT-9 mini, gemma4:e4b' }); assert.equal(d.s.fallbackModels, 'openai:gpt-9-mini, ollama:gemma4:e4b');
  for (const v of ['auto', 'on', 'llama']) assert.match(await d.wrong({ setting: 'fallback-models', value: v }), /no model .* There are: ollama:gemma4:e4b/, v); assert.match(await d.wrong({ setting: 'fast-model', value: 'qwen' }), /fits 2 models: ollama:qwen3\.5:4b, ollama:qwen3\.5:9b/); await d.run({ setting: 'fallback-models', value: 'off' }); assert.equal(d.s.fallbackModels, '');
});

test('a name that fits two, a name that fits none, a value that can’t be', async () => {
  const d = desk(); assert.match(await d.wrong({ setting: 'web results', value: 20 }), /web-min.*web-max.*Say which one/); assert.match(await d.wrong({ setting: 'banana', value: 1 }), /no setting "banana"/); assert.match(await d.wrong({ setting: 'web-max', value: 5000 }), /can't be "5000".*1 to 50|can't be "5000"/); assert.match(await d.wrong({ setting: 'language', value: 'Klingon' }), /can't be "Klingon".*de/); assert.match(await d.wrong({ setting: 'jokes', value: '' , action: 'change' }), /value is required.*on, off/); assert.match(await d.wrong({ action: 'change', value: 3 }), /setting is required/); assert.equal(d.asked.length, 0);
  assert.equal(findSetting('webResults').several.length, 2); for (const [, l] of SETTINGS) for (const x of l) { assert.equal(findSetting(x.id).hit?.id, x.id); assert.equal(findSetting(x.name).hit?.id, x.id, x.name); }
});

test('the model and the effort of the chat: they count from the next answer on', async () => {
  const d = desk(); const r = await d.run({ setting: 'model', value: 'gpt-9 mini' }); assert.deepEqual(r.meta, { chatSet: { model: { provider: 'openai', name: 'gpt-9-mini' } } }); assert.match(r.text, /ollama:gemma4:e4b → openai:gpt-9-mini.*next message/); assert.equal(d.asked[0].to, 'openai:gpt-9-mini');
  assert.match(await d.wrong({ setting: 'model', value: 'qwen' }), /fits 2 models: ollama:qwen3.5:4b, ollama:qwen3.5:9b/); assert.match(await d.wrong({ setting: 'model', value: 'hal-9000' }), /no model "hal-9000" here. There are: ollama:gemma4:e4b/); assert.deepEqual((await d.run({ setting: 'effort', value: 'max' })).meta, { chatSet: { think: 'high' } }); assert.match((await d.run({ setting: 'thinking level', value: 'low' })).text, /Low already/); assert.match((await d.run({ setting: 'model' })).text, /Model of this chat: ollama:gemma4:e4b/);
  assert.equal(findModel('gemma4:e4b', [{ provider: 'ollama', name: 'gemma4:e4b' }, { provider: 'x', name: 'gemma4:e4b-big' }]).hit.provider, 'ollama');
});

// The window holds its own copy of the settings and of every open chat: without this it would write the old name, tags and values back.
test('what a tool changed in the app shows in the window at once', async () => {
  const did = []; const note = (name) => (...a) => { did.push([name, ...a]); }; const open = { id: 'c1', title: 'Old', messages: [1], model: { provider: 'ollama', name: 'a' } }; const state = { settings: { language: 'en', webResults: { max: 50 } }, loaded: new Map([['c1', open]]), current: open };
  const changed = createAppChanged({ api: async () => ({ language: 'en', webResults: { max: 20 } }), chatOf: () => null, countTrash: note('count'), keepBootChoice: note('boot'), loadModels: async () => note('models')(), moveChatOutOfProjects: async (id) => note('out')(id), moveChatToProject: async (id, p) => note('move')(id, p), noteModelPicked: note('picked'), patchChatMeta: note('patch'), refreshSessions: async () => note('list')(), refreshUpdateButton: note('update'), renderAll: note('all'), renderHeader: note('header'), renderModelButton: note('button'), renderStatus: note('status'), state, touch: note('touch'), trashChats: async (ids) => note('trash')(ids), watchAutomations: note('automations') }); const names = () => did.splice(0).map((x) => x[0]);
  await changed(open, { settingsChanged: ['webResults'] }); assert.equal(state.settings.webResults.max, 20); assert.deepEqual(names(), ['header', 'button']);
  await changed(open, { chatSet: { model: { provider: 'openai', name: 'b' }, think: 'high' } }); assert.deepEqual([open.model.name, open.think], ['b', 'high']); assert.deepEqual(names(), ['picked', 'touch', 'button']);
  await changed(open, { chatsChanged: [{ id: 'c1', patch: { title: 'New' } }] }); assert.deepEqual(did[0], ['patch', 'c1', { title: 'New' }]); assert.ok(names().includes('header'), 'the title on top is the open chat’s');
  await changed(open, { chatsChanged: [{ id: 'c1', patch: {}, project: 'p2' }, { id: 'not-open', patch: {}, project: 'p2' }] }); assert.deepEqual(did.filter((x) => x[0] === 'move'), [['move', 'c1', 'p2']], 'one that isn’t open was moved by the server'); names();
  await changed(open, { chatsGone: ['c1'] }); assert.deepEqual(did[0], ['trash', ['c1']], 'the window stops it, closes it, and never saves it again'); names(); await changed(open, { reminders: true }); assert.deepEqual(names(), ['automations']);
});

test('the three questions: the old and the new value, the names of the chats, the website and size of a file', () => {
  const T = (t, ...a) => t.replace(/\{(\d)\}/g, (_, n) => a[n]); const many = (n, one, more) => (n === 1 ? one : T(more, n)); const ask = (e) => askWords(e, T, many);
  assert.match(ask({ kind: 'setting', name: 'Language', from: 'English', to: 'Deutsch' }).body, /from English to Deutsch/); assert.match(ask({ kind: 'setting', name: 'Comedy Flavor', from: 'on', to: 'off' }).body, /from On to Off/);
  const c = ask({ kind: 'chats', names: Array.from({ length: 25 }, (_, i) => `Chat ${i + 1}`) }); assert.equal(c.title, 'Delete 25 chats?'); assert.match(c.body, /“Chat 1”, “Chat 2”.*“Chat 20” …and 5 more.*30 days/); const one = ask({ kind: 'chats', names: ['One'] }); assert.equal(one.title, 'Delete this chat?'); assert.match(one.body, /^“One”\. It waits .*bring it back\.$/);
  const d = ask({ kind: 'download', name: 'setup.exe', host: 'example.com', size: '', folder: 'C:\\x', program: true }); assert.match(d.body, /From example\.com, size not known, into this folder: C:\\x It is a program/); assert.equal(ask({ kind: 'image' }), null);
});
