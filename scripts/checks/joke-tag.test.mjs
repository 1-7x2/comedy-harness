// The joke and wordplay plugins only read a message the user tagged /j or /hj (public/plugins/index.js). Untagged
// messages get no joke or pun rules and no reading notes; the model can load the same help itself with find_guide
// (skills/jokes-and-wordplay). Big Brain keeps reading every message.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { jokeTag, readMessage, hiddenRules, fixReply } from '../../public/plugins/index.js';
import { JOKE_RULE, JOKE_GUIDE } from '../../public/plugins/jokes.js';
import { WORDPLAY_RULE } from '../../public/plugins/wordplay.js';

test('only /j or /hj as its own word switches the joke plugins on', () => {
  for (const t of ['why did the chicken cross the road /j', '/j knock knock', 'Knock knock /j 😂', 'tell me one (/hj)', 'lol /J.']) assert.equal(jokeTag(t), true, t);
  for (const t of ['Knock knock', 'Why did the build fail?', 'open C:/j/x.txt', 'the flag is `/j`', 'see /jobs', 'a/j b', '```\n/j\n```']) assert.equal(jokeTag(t), false, t);
});

test('an untagged message gets no joke reading, note or rules', () => {
  for (const t of ['Knock knock', 'Why did the chicken cross the road?', 'Chat Gee Pete is better than Claw Do?']) {
    const r = readMessage(t);
    assert.equal(r.joking, false);
    assert.equal(r.turn, null, t);
    assert.equal(r.note, '', t);
  }
  assert.deepEqual(hiddenRules(), []);
  assert.deepEqual(hiddenRules({ jokeTurn: true }), []);
});

test('a tagged message is read without its tag, with the rules and guide', () => {
  assert.equal(readMessage('/j knock knock').turn?.kind, 'knock-start');
  assert.equal(readMessage('why did the chicken cross the road /j').turn?.kind, 'setup');
  assert.match(readMessage('Chat Gee Pete is better? /j').note, /ChatGPT/);
  const rules = hiddenRules({ joking: true, jokeTurn: true });
  assert.ok(rules.includes(JOKE_RULE) && rules.includes(WORDPLAY_RULE) && rules.includes(JOKE_GUIDE));
});

test('the pun spelling is only swapped back on a tagged message', () => {
  assert.equal(fixReply('Chat Gee Pete is better?', 'Chat Gee Pete is fine'), 'Chat Gee Pete is fine');
  assert.equal(fixReply('Chat Gee Pete is better? /j', 'Chat Gee Pete is fine'), 'ChatGPT is fine');
});

test('the jokes-and-wordplay guide carries the plugins\' own text', () => {
  const md = fs.readFileSync(new URL('../../skills/jokes-and-wordplay/SKILL.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(md, /^---\nname: jokes-and-wordplay\ndescription: /);
  for (const part of [JOKE_RULE, JOKE_GUIDE, WORDPLAY_RULE]) assert.ok(md.includes(part), 'guide is out of date: rebuild it from public/plugins');
});
