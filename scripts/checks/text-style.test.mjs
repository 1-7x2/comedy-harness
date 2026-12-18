// One set of rules for every text on screen (scripts/i18n/text-rules.md), in all ten languages: which words get a capital,
// where a full stop goes, one word for one thing, short times without a space.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { titleCase } from '../../public/textcase.js';
import { kindOf, isNote, guideProblems, problems, readKinds } from '../i18n/style.mjs';
import { languages } from '../i18n/build.mjs';
import { addPack, usePack, tl, tr, shortTime, spanText } from '../../public/i18n.js';
import { NEW_CHAT, isUnnamed } from '../../public/chattitle.js';

test('every text in every language follows the rules', () => {
  const codes = languages(); assert.equal(codes.length, 9);
  assert.deepEqual(problems(codes).map((p) => `${p.lang}.txt #${p.n} "${p.text}": ${p.why}${p.want ? ` -> ${p.want}` : ''}`), [], 'node scripts/i18n/style.mjs lists them');
});

test('the guides name a button as it is written on it, in every language', () => {
  assert.deepEqual(guideProblems(languages()).map((p) => `${p.file}:${p.line} "${p.text}" -> "${p.want}"`), [], 'node scripts/i18n/style.mjs lists them');
});

test('a label: every word with a capital, small words and names as they are', () => {
  for (const [a, b] of [["Don’t ask", 'Don’t Ask'], ['Extensions & sidecars', 'Extensions & Sidecars'], ['built-in', 'Built-In'], ['Pin to the top', 'Pin to the Top'], ['Sign in to GitHub', 'Sign In to GitHub'], ['Turn on', 'Turn On'], ['Open in', 'Open In'],
    ['Project name (optional)', 'Project Name (optional)'], ['Live: on', 'Live: On'], ['Connect ntfy', 'Connect ntfy'], ['Keep details fresh from models.dev', 'Keep Details Fresh from models.dev'], ['{0} API key{1}', '{0} API Key{1}'], ['REA and MCP', 'REA and MCP']]) assert.equal(titleCase(a), b);
  for (const [lang, a, b] of [['id', 'Tambahkan ke obrolan', 'Tambahkan ke Obrolan'], ['id', 'Hubungkan vault-mu', 'Hubungkan Vault-mu'], ['fr', 'Ouvrir l’onglet dans le navigateur', 'Ouvrir l’Onglet dans le Navigateur'], ['fr', 'Annuler à partir D’Ici', 'Annuler à Partir d’Ici'], ['fr', 'L’IA et l’app', 'L’IA et l’App'], ['de', 'In Obsidian öffnen', 'In Obsidian Öffnen'], ['ru', 'Открыть в новом окне', 'Открыть в Новом Окне'], ['ja', '新しいチャット', '新しいチャット']]) assert.equal(titleCase(a, lang), b);
  for (const s of ['Extensions & Sidecars', 'Sign In to GitHub', 'Project Name (optional)']) assert.equal(titleCase(s), s, 'a label stays one');
});

test('what talks is told from what is a label', () => {
  const none = new Map();
  for (const s of ['Add Folder', 'Models & Keys', 'Don’t Ask']) assert.equal(kindOf(1, s, none), 'label', s);
  for (const s of ['No chats yet', 'What’s the plan, boss?', 'Couldn’t open the chat', 'Loading skills…', 'Every file read, search, edit and command waits']) assert.equal(kindOf(1, s, none), 'talk', s);
  for (const s of ['saved by you', '{0} models', '· {0} files']) assert.equal(kindOf(1, s, none), 'detail', s);
  assert.equal(isNote('No chats yet.'), true); assert.equal(isNote('Nothing is waiting for your OK.'), false, 'a full sentence keeps its full stop');
  assert.ok(readKinds().size > 100);
});

test('a word the code keeps small is a label on a badge, in the app\'s language', () => {
  assert.equal(tl('built-in'), 'Built-In'); assert.equal(tl('needs approval'), 'Needs Approval'); assert.equal(tl('exit {0}', 1), 'Exit 1');
  try { addPack('id', { 'needs approval': 'perlu persetujuan' }); usePack('id'); assert.equal(tl('needs approval'), 'Perlu Persetujuan'); } finally { usePack('en'); }
  const app = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
  assert.deepEqual([...app.matchAll(/class="(?:t-status|cust-badge|badge)[^"]*">([a-z][^<$]*)</g)].map((m) => m[1]), [], 'use Tl(\'…\')');
  assert.match(fs.readFileSync(new URL('../../server.js', import.meta.url), 'utf8'), /name: 'rea', title: 'REA'/, 'REA is a name: never "rea" on its card');
});

test('short times have no space in any language', () => {
  try {
    for (const c of languages()) { addPack(c, { a: 'b' }); usePack(c); for (const u of ['minute', 'hour', 'day', 'week', 'month', 'year']) assert.doesNotMatch(shortTime(3, u), /\s|\.$/, `${c} ${u}`); assert.doesNotMatch(spanText(840) + spanText(1234), /\s/, c); }
    usePack('id'); assert.deepEqual([shortTime(1, 'week'), shortTime(5, 'minute'), spanText(185000)], ['1mgg', '5mnt', '3mnt 5dtk']);
  } finally { usePack('en'); }
});

test('a sentence after a dot is translated whole, not by a pattern that fits a part of it', () => {
  try {
    addPack('id', { '{0} of {1}': '{0} dari {1}', 'Warning: may contain traces of sarcasm.': 'Awas: mungkin mengandung sarkasme.', '{0} models': '{0} model' }); usePack('id');
    assert.equal(tr('· Warning: may contain traces of sarcasm.'), '· Awas: mungkin mengandung sarkasme.');
    assert.equal(tr('2 of 5'), '2 dari 5'); assert.equal(tr('Ollama · 8 models'), 'Ollama · 8 model');
  } finally { usePack('en'); }
});

test('a chat saved without a name, also by an older version, is still one', () => {
  for (const t of [NEW_CHAT, 'New Conversation', 'New chat']) assert.equal(isUnnamed(t), true, t);
  assert.equal(isUnnamed('My trees'), false);
});
