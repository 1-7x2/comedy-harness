// One set of rules for every text on screen (scripts/i18n/text-rules.md), in all ten languages: which words get a capital,
// where a full stop goes, one word for one thing, short times without a space.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { titleCase } from '../../public/textcase.js';
import { kindOf, isNote, guideProblems, problems, readKinds, readLine, wrongName, otherAddress } from '../i18n/style.mjs';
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

test('a name is written as its owner writes it, except where it is typed', () => {
  for (const [s, want] of [['codegraph isn’t installed', 'CodeGraph'], ['Open Github', 'GitHub'], ['Saved by Comedy Agent', 'ComedyAgent'], ['rea is missing', 'REA'], ['On MacOS', 'macOS'], ['Der Server mcp läuft', 'MCP']]) assert.equal(wrongName(s), want, s);
  for (const s of ['CodeGraph and GitHub', 'npm install -g @colbymchenry/codegraph', 'The .codegraph folder', 'Open github.com/signup', 'Run `codegraph index`', 'obsidian.md/download in your browser', 'rtk-ai.rtk']) assert.equal(wrongName(s), '', s);
  assert.ok(readLine('typed').size > 0, 'texts that show what to type are on a typed line');
});

test('every language speaks to the reader one way', () => {
  for (const [lang, s] of [['fr', 'Tu peux fermer cet onglet'], ['fr', '{0} discussions t’attendent'], ['ru', 'твой браузер ещё не настроен'], ['zh-CN', '登录您的 GitHub 账号'], ['id', '{0} disimpan ke unduhan Anda'], ['ko', '이 브라우저에는 알림이 없어요.'], ['es', 'Usted puede cerrarla'], ['pt', 'Abre a tua conta'], ['de', 'Hier können Sie suchen']]) assert.notEqual(otherAddress(s, lang, 'talk'), '', `${lang} ${s}`);
  for (const [lang, s] of [['fr', 'Vous pouvez fermer cet onglet'], ['fr', 'Traduire un texte en gardant le ton'], ['fr', 'En-têtes nécessaires'], ['ru', 'ваш браузер ещё не настроен'], ['zh-CN', '登录你的 GitHub 账号'], ['ko', '이 브라우저에는 알림이 없습니다.'], ['ko', '업데이트를 다운로드할까요?'], ['ko', '먼저 폴더를 고르세요.'], ['ko', '승인 필요'], ['de', 'Sie wird gelöscht.']]) assert.equal(otherAddress(s, lang, 'talk'), '', `${lang} ${s}`);
  assert.equal(otherAddress('Lass Sie die Checks Beobachten', 'de', 'label'), '', 'a capital in a label says nothing');
});
