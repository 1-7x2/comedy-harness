// What the app says to a model, and a model's answer to it, stay out of the chat (2027-01-01). "hello" and "give me 3 facts about
// cats" got the hidden note "You described the next step but did not take it", and gemma4:e4b argued with it in the chat, three
// times. The app's other notes came back as an answer, and half a mark (">") stood at its end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { justTalk, steerCheck } from '../../public/turnloop.js';
import { TONE_GUIDE } from '../../public/tonetag.js';
import { cleanEcho } from '../../public/steer.js';
import { cleanAnswer, cleanLeaks, leakStream } from '../../public/leaks.js';
import { personalizationNote } from '../../public/personalization.js';
import { brainFix } from '../../public/plugins/bigbrain.js';

const check = (asked, said, st = {}, log = []) => steerCheck({ mode: 'agent', canTools: true, asked, tools: ['run_command', 'write_file', 'web_search'] }, log, { content: said }, st, { workCheck: async () => ({}) });
test('plain talk gets no hidden note, whatever the answer sounds like', async () => {
  for (const [asked, said] of [['hello', 'I guess I should just wait for you to tell me what you want.'], ['tell me a joke', 'Let me think. Why did the scarecrow win an award? Because he was outstanding in his field!'], ['give me 3 facts about cats', 'They purr. Let me tell you more when you like.'], ['halo apa kabar', 'Let me know, I will wait.'], ['thanks!', 'Next, I will take a nap.'], ['write a haiku about rain', 'Well, I\'m going to write a poem for you.\n\nPitter patter drops,\nWashing the dusty green world,\nSweet, fresh scent of earth.']]) assert.equal(await check(asked, said), null, asked);
});
test('a step that was only announced is still asked for: once without a tool call, three times in a job', async () => {
  for (const [asked, said] of [['make a website for my cat', 'I will create index.html now.'], ['why are trees green?', 'Let me look that up for you.']]) { const st = {}; assert.match(await check(asked, said, st), /^SYSTEM:/, asked); assert.equal(await check(asked, said, st), null, 'not again'); }
  const log = [{ name: 'run_command', args: { command: 'ls' }, content: 'a.js\n[exit code 0]', ok: true }]; const st = {};
  for (let i = 0; i < 3; i++) assert.match(await check('fix the bug in a.js', 'Next I will read a.js.', st, log), /^SYSTEM:/); assert.equal(await check('fix the bug in a.js', 'Next I will read a.js.', st, log), null);
  assert.equal(justTalk('draw a red balloon', 'I will draw it'), false);
});
test('the app\'s own notes are no answer', () => {
  for (const t of ['Repeated tool call: this exact call ran 6 times in a row already, with the same arguments. It was not run again.', 'SYSTEM: You called the identical command', '(Comedy Harness: step 2 of 3)', '[From Comedy Harness, not from the user. It has done this]', 'Not run: the user denied write_file earlier in this reply.', '**SYSTEM: You described the next step**']) { assert.equal(cleanEcho(t), '', t); assert.equal(cleanEcho(`Here it is.\n${t}`), 'Here it is.', t); }
  for (const t of ['The system: three parts.', 'Repeated tool calls cost time.', '```\nSYSTEM: x\n```', 'Not running is fine.']) assert.equal(cleanEcho(t), t);
});
test('no ">" that belongs to nothing at the end of an answer', () => {
  for (const [from, to] of [['Hee hee. ~>', 'Hee hee. ~'], ['Did you? ♡ >', 'Did you? ♡'], ['That is all. >', 'That is all.']]) assert.equal(cleanAnswer(from), to);
  for (const t of ['a > b', 'x ->', '=>', 'He said >:3', 'me >.<', '> a quote', 'one\n> two', 'Use `>`', '~>///<']) assert.equal(cleanAnswer(t), t);
  assert.equal(cleanLeaks('Hee hee. ~>', [], { hold: true }), 'Hee hee. ~', 'it waits while it may still become a face');
  for (const t of ['Hee hee. ~> and more. a > b. End ~>', 'x\n> quote\n> two\n\nok', 'Look ~>///< ok']) for (const n of [1, 2, 5]) { let out = ''; const s = leakStream((x) => { out += x; }); for (let i = 0; i < t.length; i += n) s.push(t.slice(i, i + n)); s.end(); assert.equal(out.trimEnd(), cleanAnswer(t)); }
});
test('a tone of your own that names a language doesn\'t change the language of the answer', () => {
  const settings = { personalization: { on: true, style: 'x1', tones: [{ id: 'x1', name: 'Cheerful', text: 'Use japanese kaomoji' }] } };
  assert.match(personalizationNote(settings, { said: 'why are trees green?' }), /Write in English, the language of their message/); assert.match(personalizationNote(settings, { said: 'なぜ空は青いの？' }), /Write in Japanese/); assert.match(personalizationNote(settings, { said: 'ok' }), /Write in the language of their message/);
  assert.doesNotMatch(personalizationNote({ personalization: { style: 'friendly' } }, { said: 'why are trees green?' }), /language of their message/, 'the built-in tones name none');
});

// The user said no to a command, the model said "all right", and the app sent it back three times (found with the pretend model of
// terminal-chat.test.mjs, 2027-01-01).
test('after the user said no, nobody is told to go on', async () => {
  const no = (name, args = {}) => ({ id: 'c1', name, args, content: 'Denied by user. Do not ask for this again; tell the user what is missing.', ok: false, denied: true }); const st = {};
  for (const said of ['All right, I did not run it.', 'Sorry, without that I can\'t check it.', 'I could not run it. I will try another way.']) assert.equal(await check('run the tests', said, st, [no('run_command', { command: 'npm test' })]), null, said); assert.equal(st.nudges || 0, 0);
  const failed = { id: 'c2', name: 'run_command', args: { command: 'npm test' }, content: 'exit code 1\nError: no such file', ok: false }; assert.ok(await check('run the tests', 'The file is missing there.', {}, [failed]), 'a step that failed by itself is still looked at');
});

// "hello" was answered "Hello! How can I help you today? /genq" (gemma4:e4b in the terminal, 2027-01-01): the tone tags the user may write are
// explained to the model, and it wrote them itself.
test('an answer does not end in a tone tag of its own, and one behind a joke stays', () => {
  for (const [from, to] of Object.entries({ 'Hello! How can I help you today? /genq': 'Hello! How can I help you today?', 'Sure 😊 /lh': 'Sure 😊', 'They make up everything! /s': 'They make up everything! /s', 'Open the folder /srs': 'Open the folder /srs', 'Run it with cmd /c': 'Run it with cmd /c' })) assert.equal(cleanLeaks(from), to);
  for (const t of ['Hi! /', 'Hi! /g', 'Hi! /genq']) assert.equal(cleanLeaks(t, [], { hold: true }), 'Hi!', 'not even for a moment'); assert.doesNotMatch(TONE_GUIDE, /you may use a tone tag yourself/);
});

// "The cafeteria closes at 15:40 on Fridays. Worked out exactly by Comedy Harness" (gemma4:e4b, 2027-01-02): the label of a hidden note, behind a sentence.
test('the label of the hidden note goes, also behind a sentence', () => {
  assert.equal(brainFix('when?', 'It closes at 15:40 on Fridays. Worked out exactly by Comedy Harness'), 'It closes at 15:40 on Fridays.'); assert.equal(brainFix('when?', 'It closes at 15:40.\n[Worked out exactly by Comedy Harness (correct)]'), 'It closes at 15:40.'); assert.equal(brainFix('who?', 'I was worked out by you.'), 'I was worked out by you.');
});

// "What is a `<div`> tag?" (gemma4:e4b, 2027-01-02): the code was closed before the tag's own ">", and that stood alone in the text.
test('a tag in code keeps its ">", also while it is written, and everything else stays', () => {
  const T = '`'; for (const [from, to] of [[`A ${T}<div${T}> doesn’t do anything.`, `A ${T}<div>${T} doesn’t do anything.`], [`${T}<a href="x"${T}> and ${T}</p${T}>.`, `${T}<a href="x">${T} and ${T}</p>${T}.`], [`${T}<br/${T}>`, `${T}<br/>${T}`]]) { assert.equal(cleanLeaks(from), to); let out = ''; const s = leakStream((x) => { out += x; }); for (const c of from) s.push(c); s.end(); assert.equal(out, to, 'written letter by letter'); }
  for (const same of [`${T}<div>${T} > ${T}<p>${T}`, `if ${T}a${T}> b`, `> ${T}quote${T}`, `${T.repeat(3)}html\n${T}<div${T}>\n${T.repeat(3)}`]) assert.equal(cleanLeaks(same), same);
});

// An answer has no thinking text with many models: the cleaner got undefined, and no message of that chat was shown (found by the phone's checks, 2027-01-02).
test('no text at all is no text', () => {
  for (const none of [undefined, null, '']) { assert.equal(cleanLeaks(none), ''); assert.equal(cleanLeaks(none, [], { hold: true, plain: true }), ''); assert.equal(cleanAnswer(none), ''); }
});

// "This text has **30 words**." and then all of Big Brain's hidden note, in its brackets (qwen3.5:4b, 2027-01-02). Only the label alone was taken out before.
test('a whole hidden note that a model repeats is never shown, not even while it is written', () => {
  const brain = '[Worked out exactly by Comedy Harness (correct; use as is, do not redo it, and do not mention this note): The text in this message ("The baker … the street.") has 30 words, 122 letters.]'; const live = (t, n) => { let out = ''; const all = []; const s = leakStream((x) => { out += x; all.push(out); }); for (let i = 0; i < t.length; i += n) s.push(t.slice(i, i + n)); s.end(); return [out.trim(), all]; };
  for (const [t, want] of [[`This text has **30 words**.\n\n${brain}`, 'This text has **30 words**.'], [`It closes at 15:40. ${brain}`, 'It closes at 15:40.'], [`${brain}\n\nIt has 30 words.`, 'It has 30 words.'], ['[Comedy Harness: the pictures this message points at. Image 1]\nDone.', 'Done.'], ['[Comedy Chat checked your first reply: it gave away the answer.]\nWhat has keys?', 'What has keys?'], ['[Thinking aid: this is a word problem. Write the numbers.]\n\n42', '42'], ['[Joke guide added by Comedy Harness, not typed by the user: a pun.]\nHa!', 'Ha!']]) {
    assert.equal(cleanAnswer(t), want); for (const n of [1, 3, 8]) { const [out, all] = live(t, n); assert.equal(out, want); assert.ok(all.every((x) => !/Worked out|Comedy|Thinking aid|guide/.test(x)), 'not for a moment'); }
  }
  for (const t of ['See [Comedy Harness](https://x.y) and [The picture](a.png).', 'a[0] and [1, 2]', '```\n[Thinking aid: x]\n```', '- [x] The picture is done\n- [ ] Thinking', '[The user wants tea]', 'Use `[Thinking aid: ]` here.']) { assert.equal(cleanAnswer(t), t); for (const n of [1, 5]) assert.equal(live(t, n)[0], t); }
  assert.equal(brainFix('how many?', 'Worked out exactly by Comedy Harness (correct; use as is): The text has 30 words.'), 'The text has 30 words.', 'in front of the fact, only the label goes');
});
