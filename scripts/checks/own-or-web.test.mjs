// What the app itself answers isn't searched on the web first, and everything else still is. "Is there an MCP server for Notion?" got three web
// searches in front of the official list. But the words that call for the app's own tools are everyday words: with them alone, "how much memory
// does the PS5 have?" and "what's the zip code of Beverly Hills?" lost their search (2027-01-02, found before it was released).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { APP_TOOL_NAMES } from '../../public/apptools.js';
import { asksApp, guideNote } from '../../public/ownask.js';
import { intentText } from '../../public/plugins/intents.js';
import { CHAT_MODE_BASE, CHAT_MODE_DESKTOP, CHAT_MODE_MEDIA, CHAT_MODE_WAITS, CHAT_MODE_WEB } from '../../public/toolparity.js';
import { TOOL_TRIGGERS, ownToolAsked } from '../../public/toolrepair.js';
import { searchFirstQuery } from '../../public/turnloop.js';

const own = (q) => ownToolAsked(q, intentText(q)); const searched = (q) => searchFirstQuery({ typed: q, hasSearchTool: true, local: true });
const calls = (q, name) => TOOL_TRIGGERS.some(([n, re]) => n === name && (re.test(q) || re.test(intentText(q))));

test('a question about the world is searched, also with a word of the app in it', () => {
  for (const q of ['How much memory does the PS5 have?', 'What’s the zip code of Beverly Hills?', 'Where can I find good pizza in Berlin?', 'Which GPU is best for gaming in 2027?', 'How many cores does the Ryzen 9 9950X have?', 'Which graphics card do I need for GTA 6?', 'What is the context window of Claude Opus 5?', 'What is the best reminder app for Android?', 'What is the fastest CPU?', 'What is an MCP server?', 'What does the song Reminder by The Weeknd mean?', 'How much RAM do I need for video editing?', 'What is the operating system of the Nintendo Switch?', 'What is the spending limit of a Visa Gold card?', 'Where can I download the latest version of Blender?']) { assert.equal(own(q), false, q); assert.ok(searched(q), q); }
});

test('another product’s chats, settings and notifications are none of this app’s', () => {
  for (const q of ['How do I turn off notifications on Instagram?', 'how do i delete my chats on whatsapp', 'How do I change the language on Netflix?', 'where do i change the language in minecraft', 'How do I archive a chat in Telegram?', 'How do I rename a conversation in ChatGPT?', 'How do I free up space on my iPhone?', 'Can my PC run GTA 6?', 'Wo finde ich gute Pizza in Hamburg?', '¿Cuánta memoria tiene la PS5?']) assert.equal(own(q), false, q);
  for (const q of ['How do I archive a chat in Telegram?', 'Delete my chats on WhatsApp']) assert.equal(calls(q, 'manage_chats'), false, q); assert.equal(calls('What’s the zip code of Beverly Hills?', 'zip_files'), false); assert.equal(calls('Turn off notifications on Instagram', 'change_setting'), false); assert.equal(asksApp('Where can I find good pizza?'), false);
});

test('what this app, its chats, its settings and this computer answer isn’t searched, and the tool for it is there', () => {
  for (const [q, tool] of [['How do I pair my phone with Comedy Harness? Where do I click?', 'app_help'], ['Where do I turn on Turbo?', 'app_help'], ['What does Turbo do?', 'app_help'], ['What is this app?', 'app_help'], ['How do I change the language of this app?', 'app_help'], ['Where do I click to add an API key?', 'app_help'], ['Where do I find my archived chats?', 'app_help'], ['How do I use Agent Mode?', 'app_help'],
    ['How much memory does my PC have, and how full are the disks?', 'system_info'], ['Which GPU do I have?', 'system_info'], ['How much space is left on my disk?', 'system_info'], ['Is my disk full?', 'system_info'], ['How many cores does this CPU have?', 'system_info'], ['Which program uses the most memory?', 'system_info'], ['Wie viel Speicher hat mein PC?', 'system_info'], ['What is the context length of this chat?', 'change_setting'], ['What reminders do I have?', 'remind_me'], ['What automations do I have?', 'manage_automations'], ['Is there an MCP server for Notion?', 'manage_mcp']]) { assert.equal(searched(q), '', q); assert.equal(own(q), true, q); assert.ok(calls(q, tool), `${q} ${tool}`); }
  // (something to do isn't searched anyway; its tool is within reach)
  for (const [q, tool] of [['Rename this chat to Garden plans', 'manage_chats'], ['Remind me at 11 pm to call mom', 'remind_me'], ['From now on use at most 20 web results per answer', 'change_setting'], ['Switch this chat to Claude', 'change_setting'], ['Archive all my chats that I didn’t use for more than 30 days', 'manage_chats'], ['Unzip photos.zip', 'zip_files'], ['Download https://example.com/a.zip', 'download_file'], ['Benenne diesen Chat in Urlaub um', 'manage_chats']]) { assert.equal(searched(q), '', q); assert.ok(calls(q, tool), `${q} ${tool}`); }
});

// "What does Turbo do?" was answered with "is it a car?".
test('a name only this app has comes with a hint where it is explained', () => {
  const its = () => ['app_help']; for (const q of ['What does Turbo do?', 'How do I use Boost Mode?', 'What is Extra Response Mode?', 'Where do I click to add a key?']) assert.match(guideNote(q, its), /^\[From Comedy Harness, not typed by the user: .*app_help looks it up/, q); assert.match(guideNote('What does Turbo do?', its, 'Comedy Chat'), /From Comedy Chat/);
  for (const q of ['Where do I find the settings menu in the code?', 'Make the sidebar wider', 'Fix the bug in Comedy Harness', 'Does the PS5 have a turbo mode?', 'Hello']) assert.equal(guideNote(q, its), '', q); assert.equal(guideNote('What does Turbo do?', () => []), '', 'no such tool there');
  for (const f of ['public/app.js', 'cli.js']) assert.match(fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), /\|\| guideNote\(/, f);
});

// Chat Mode in the window offered the five tools about the app itself, and answered each call with "not available in chat mode": what it offers and
// what it runs were two lists (2027-01-02).
test('what Chat Mode offers, it also runs', () => {
  // The line of the window that refuses a call there, with its own list
  const app = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8'); const line = app.split(/\r?\n/).find((l) => l.includes('if (!TOOL_DEFS[tc.name] ||')); const list = /s\.mode === 'chat' && [^\n]*!(\[[^\]]*\])\.includes\(tc\.name\)/.exec(line)?.[1]; assert.ok(list, 'the window’s list');
  const runs = new Set(new Function('CHAT_MODE_BASE', 'CHAT_MODE_DESKTOP', 'CHAT_MODE_MEDIA', `return ${list}`)(CHAT_MODE_BASE, CHAT_MODE_DESKTOP, CHAT_MODE_MEDIA));
  for (const name of [...CHAT_MODE_BASE, ...CHAT_MODE_DESKTOP, ...CHAT_MODE_MEDIA, ...CHAT_MODE_WAITS, ...APP_TOOL_NAMES].filter((n) => !CHAT_MODE_WEB.includes(n))) assert.ok(runs.has(name), name); for (const name of ['run_command', 'write_file', 'delete_file']) assert.equal(runs.has(name), false, name);
});
