// "The chat has been renamed to Garden plans", and nothing was. In Chat Mode of the window, gemma4:e4b did one of five such orders and only claimed
// the others (2027-01-02): a short order was answered without a thinking pass, and nobody noticed that no tool was called. What these checks hold
// on to: which messages are such an order, in ten languages; that the model thinks about one; and that a claim gets one more try, and then the truth.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { NOT_DONE, askedFor, cantNote, onlySaid, onlySaidNote } from '../../public/onlysaid.js';
import { quickAsk } from '../../public/quickask.js';
import { runTurnLoop } from '../../public/turnloop.js';

const ORDERS = {
  remind_me: ['Remind me at 11 pm to call mom', 'Remind me at 5 to fix the bug in app.js', 'At 5 pm remind me to take the pizza out', 'Set a reminder for 5 pm: call mom', 'Could you remind me to call mom at 5?', 'Erinnere mich um 23 Uhr daran, Mama anzurufen', 'Kannst du mich um 17 Uhr an den Zahnarzt erinnern?', 'Erinnerst du mich morgen an den Zahnarzt?', 'Rappelle-moi demain le dentiste', 'Peux-tu me rappeler à 17h d’appeler maman ?', 'Recuérdame llamar a mamá a las 5', '¿Puedes recordarme a las 11 que llame a mamá?', '¿Me recuerdas mañana a las 9 lo del dentista?', 'Me lembre de ligar para a mãe às 17h', 'Você pode me lembrar às 17h de ligar para a mãe?', 'Tolong ingatkan aku besok pagi', 'Напомни мне в 23:00 позвонить маме', 'Можешь напомнить мне завтра про врача?', '17時に歯医者を思い出させて', '17時に知らせて', '오후 5시에 알려줘', '5시에 엄마한테 전화하라고 알려 줄래?', '下午五点提醒我给妈妈打电话'],
  manage_chats: ['Rename this chat to Garden plans', 'Can you archive my old chats?', 'Delete my chat about pizza', 'Tag this chat with travel', 'Rename this chat to API design', 'Benenne diesen Chat in Urlaub um', 'Lösche meinen Chat über Pizza', 'Supprime ma discussion sur la pizza', 'Renomme cette discussion en Jardin', 'Borra mi chat sobre la pizza', 'Apague minha conversa sobre pizza', 'Hapus obrolanku tentang pizza', 'Переименуй этот чат в Сад', 'Удали мой чат про пиццу', 'このチャットの名前を「庭」に変えて', 'ピザについてのチャットを削除して', '把这个聊天重命名为花园', '删除关于披萨的聊天', '이 채팅 이름을 정원으로 바꿔줘', '피자에 대한 채팅을 삭제해줘'],
  change_setting: ['From now on use at most 30 web results per answer', 'Turn off notifications', 'Set the effort of this chat to high', 'Switch this chat to Claude'], note_edit: ['Rename my note Shopping to Groceries'],
};
// A question, something else that has the same words in it, or the other meaning of "erinnern", "rappeler", "recordar"
const NONE = ['Change the notifications component to use a new icon', 'Delete the conversation table from the database', 'Set the language setting in config.json to German', 'Turn off notifications in my app', 'Think harder in this chat', 'How do I rename a chat?', 'What reminders do I have?', 'Write an email to remind us of the deadline', 'Write a script that renames my chats', 'Remind me what we said about Rome', 'Rename the function foo to bar', 'Delete the file a.txt', 'this chat is about how to delete files', 'Wie benenne ich diesen Chat um?', 'Ich kann mich nicht erinnern', 'Kannst du dich an gestern erinnern?', 'Je n’arrive pas à me rappeler son nom', 'Não consigo me lembrar do nome dele', 'No puedo recordar su nombre', '내일 날씨 알려줘', '몇 시에 여는지 알려줘', '何時に開くか教えて', 'Mon chat est malade', 'Hello', ''];

test('an order for one of the app’s own tools, in ten languages, and what only looks like one', () => {
  for (const [name, list] of Object.entries(ORDERS)) for (const q of list) assert.equal(askedFor(q), name, q); for (const q of NONE) assert.equal(askedFor(q), '', q);
});

test('the model thinks about such an order, and still answers small talk at once', () => {
  for (const q of Object.values(ORDERS).flat()) assert.equal(quickAsk(q), false, q); for (const q of ['hi', 'What is the capital of France?', '1+1?']) assert.equal(quickAsk(q), true, q);
});

test('only said: no tool that does anything was called', () => {
  const said = (reply, log = [], names = ['manage_chats']) => onlySaid('Rename this chat to Garden plans', reply, log, names); const call = (name, args = {}, more = {}) => ({ name, args, ok: true, ...more });
  assert.equal(said('The chat has been renamed to Garden plans.'), 'manage_chats'); assert.equal(said('I can’t rename chats.'), 'manage_chats', 'it can'); assert.equal(said('Renamed.', [call('manage_chats', { action: 'list' })]), 'manage_chats', 'it only looked at the list'); assert.equal(said('Renamed.', [call('find_tool', { query: 'rename' })]), 'manage_chats');
  assert.equal(said('Renamed.', [call('manage_chats', { action: 'rename', title: 'Garden plans' })]), ''); assert.equal(said('It didn’t work.', [call('manage_chats', { action: 'rename' }, { ok: false })]), '', 'it tried'); assert.equal(said('Which chat do you mean, this one?'), '', 'it asks back'); assert.equal(said('Renamed.', [], ['web_search']), '', 'there is no such tool, as in Plan Mode'); assert.equal(onlySaid('How are you?', 'Fine.', [], ['manage_chats']), '');
});

// Comedy Chat has no reminders, Plan Mode changes nothing, and some models have no tools at all: each promised it all the same.
test('where there is no tool for it, the model hears that before it answers, and where the user does it', () => {
  const none = () => ['web_search']; assert.match(cantNote('Remind me at 5 pm to call mom', none, 'phone'), /^\[From Comedy Chat, .*you have no tool here that does this.*never that it was done or will happen.*clock or calendar/); assert.match(cantNote('Rename this chat to Garden', none), /^\[From Comedy Harness, .*right click on the chat/); assert.match(cantNote('Turn off notifications', none, 'terminal'), /comedy settings/); assert.match(cantNote('Erinnere mich um 17 Uhr an den Zahnarzt', none, 'terminal'), /comedy schedule remind/);
  assert.equal(cantNote('Rename this chat to Garden', () => ['manage_chats']), '', 'the tool is there'); assert.equal(cantNote('How do I rename a chat?', none), ''); assert.equal(cantNote('Rename my note A to B', none), '', 'without a vault a note is a file'); assert.equal(cantNote('Hello', () => assert.fail('not asked for')), '');
  for (const f of ['public/app.js', 'cli.js']) assert.match(fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), /mode === 'chat' && cantNote\((?:userWords\(m\), its|typed, \(\) =>)/, `${f}: only in Chat Mode, where nobody works on a project`);
});

// The turn loop with replies from a script
function host(replies, tools = { tools: [{ name: 'web_search' }], later: [{ name: 'manage_chats' }] }) {
  const ev = []; const log = []; let n = 0; const none = async () => {};
  return { ev, aborted: () => false, ctx: (ts) => ({ mode: 'chat', tools: ts.map((x) => x.name), canTools: true }), stepStart: async () => true, takeSteer: () => [], hasSteer: () => false, tools: () => tools, stepNotes: none, request: () => [], compact: async () => false, newReply: () => ({ content: '', toolCalls: [] }), replayId: () => '', stream: async (r) => { Object.assign(r, { content: '', toolCalls: [], ...replies[n++] }); }, isLocal: () => true, notice: () => {}, waitNet: none, pause: none, busyBudget: () => 1000, modelKey: () => 'ollama:m', nextModel: async () => null, replyEnded: () => {}, dropReply: (r) => ev.push(['drop', r.content]), leave: () => {}, repair: () => {}, activate: (names) => ev.push(['load', names.join()]), fixNames: (x) => x, evidence: () => '', redo: (kind, v) => ev.push(['redo', kind, v]), recallLatest: () => null, webOn: () => false, localNote: () => '', searched: () => false, lookup: async () => false, commitReply: (r) => ev.push(['reply', r.content, r.toolCalls.map((x) => x.name).join()]), nudge: (x) => ev.push(['nudge', x]), appendNote: () => {}, log: () => log, workspace: () => '', shipInfo: async () => ({ files: [] }), workCheck: async () => null, pageAddress: () => '', openTodos: () => [], readFile: async () => '', review: async () => ({}), preview: async () => '', runHooks: async () => null, finishJob: none, answered: () => false, parallelSafe: () => false, formTeam: () => {}, readOnly: () => false, runTool: async () => ({ ok: true, output: 'Renamed "x" to "Garden plans".' }), toolResult: (tc, r) => log.push({ id: tc.id, name: tc.name, args: tc.args, content: r.output, ok: r.ok }), afterGroup: () => {}, stepLimit: () => {} };
}
const turn = (more = {}) => ({ maxSteps: 6, mode: 'chat', asked: 'Rename this chat to Garden plans', askedPlain: 'Rename this chat to Garden plans', ...more }); const rename = { toolCalls: [{ id: 'c1', name: 'manage_chats', args: { action: 'rename', title: 'Garden plans' } }] };

test('a claim gets one more try, with the tool loaded; a second claim gets the truth under it', async () => {
  const a = host([{ content: 'The chat has been renamed.' }, rename, { content: 'Renamed to Garden plans.' }]); await runTurnLoop(a, turn()); assert.deepEqual(a.ev.filter((e) => ['redo', 'load', 'drop'].includes(e[0])), [['redo', 'said', 'manage_chats'], ['load', 'manage_chats'], ['drop', 'The chat has been renamed.']]); assert.deepEqual(a.ev.filter((e) => e[0] === 'reply').map((e) => e[1]), ['', 'Renamed to Garden plans.'], 'nothing is added when it was done');
  const b = host([{ content: 'The chat has been renamed.' }, { content: 'The chat has been renamed.' }]); await runTurnLoop(b, turn()); assert.equal(b.ev.filter((e) => e[0] === 'redo').length, 1, 'once, not for ever'); assert.equal(b.ev.filter((e) => e[0] === 'reply').at(-1)[1], `The chat has been renamed.\n\n*${NOT_DONE}*`);
  const none = host([{ content: 'Sure, let’s rename this chat. What would you like to plant?' }], { tools: [], later: [] }); await runTurnLoop(none, turn()); assert.deepEqual(none.ev.filter((e) => e[0] === 'redo'), [], 'a model without tools isn’t asked again'); assert.match(none.ev.filter((e) => e[0] === 'reply').at(-1)[1], /This wasn’t done yet\. Send it once more, or try another model\.\*$/);
  const c = host([{ content: 'Paris.' }]); await runTurnLoop(c, turn({ asked: 'What is the capital of France?', askedPlain: 'What is the capital of France?' })); assert.deepEqual(c.ev.filter((e) => ['redo', 'drop'].includes(e[0])), []); assert.match(onlySaidNote('remind_me'), /remind_me was not called, so nothing was done/);
  for (const f of ['public/app.js', 'cli.js']) assert.match(fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), /onlySaidNote\((?:saidRedo\.get|redo\.said)/, `${f} passes the note on`);
});

// "The sum of 12 is rolled 50,911 times out of 100,000 rolls", with the program in the answer (gemma4:e4b in the window, 2027-01-02).
test('a simulation that nobody ran is asked for once more, and an expected number is none', () => {
  const ask = 'Roll two dice 100000 times. How often is the sum 12?'; const names = ['calculate', 'calculate_with_code']; const code = '```javascript\nlet n = 0;\nfor (let i = 0; i < 100000; i++) if (Math.random() < 0.1) n++;\nreturn n;\n```'; const go = (reply, log = [], asked = ask, have = names) => onlySaid(asked, reply, log, have);
  assert.equal(go(`The sum of 12 is rolled 50,911 times, which is 50.91%.\n${code}`), 'calculate_with_code'); assert.equal(go('The simulation shows 2,801 times.'), 'calculate_with_code'); assert.equal(go('Die Simulation ergab 2.801 Mal.', [], 'Wirf zwei Würfel 10000 mal, wie oft ist die Summe 12?'), 'calculate_with_code'); assert.match(onlySaidNote('calculate_with_code'), /No program ran, and the numbers in it are made up/);
  assert.equal(go(`2,761 times.\n${code}`, [{ name: 'calculate_with_code', args: {}, content: '2761', ok: true }]), '', 'it ran'); assert.equal(go('About 2,778 times can be expected, 1 in 36.'), '', 'no run is claimed'); assert.equal(go('I did not run a simulation: 2,778 is the expected number.'), ''); assert.equal(go(code, [], ask, ['calculate']), '', 'no such tool here');
  assert.equal(go(code, [], 'Write a script that simulates 100000 dice rolls'), '', 'the program itself was asked for'); assert.equal(go(code, [], 'How does Math.random work?'), ''); assert.equal(go('The simulation is nice.', [], 'Is SimCity a good simulation?'), '');
});
