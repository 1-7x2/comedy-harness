// app_help (roadmap item T67): "How do I pair my phone with Comedy Harness? Where do I click?" was answered with "are you referring to a
// specific application you installed?", inside Comedy Harness. Now the AI reads the app's own guide, in the user's language.
// Run: node --test scripts/checks/app-help.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appFiles } from '../../android/files.mjs';
import { createAppHelp, piecesOf, piecesOfGuide } from '../../lib/apphelp.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const LANGS = ['de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN'];
const ask = (question, lang = 'en', phone = false) => createAppHelp({ root: ROOT, language: () => lang, phone })({ question }); const heads = (t) => [...t.matchAll(/^## (.+)$/gm)].map((m) => m[1]);

test('everyday questions find their part, with the buttons as they are called in that language', async () => {
  for (const [q, lang, re] of [['How do I pair my phone with Comedy Harness? Where do I click?', 'en', /Approve from Your Phone/], ['how do I change the language?', 'en', /Make it yours[\s\S]*\*\*Settings\*\* has the language/], ['Wie ändere ich die Sprache?', 'de', /\*\*Einstellungen\*\*[\s\S]*Sprache/], ['bagaimana cara mengubah bahasa aplikasi?', 'id', /\*\*Pengaturan\*\*/], ['how do I delete a chat', 'en', /Right-click a chat[\s\S]*delete it/], ['where do I put my OpenAI API key', 'en', /\*\*Models & Keys\*\*/], ['как закрепить чат', 'ru', /Закреп/], ['모델을 어떻게 바꿔?', 'ko', /모델 고르기/], ['怎么撤销 AI 的修改', 'zh-CN', /撤销/], ['ショートカットを教えて', 'ja', /Ctrl\+K/], ['what does Turbo do?', 'en', /\*\*Turbo\*\*/], ['how to use computer use', 'en', /Computer use/], ['comment faire une note dans Obsidian', 'fr', /Obsidian/], ['how do I export everything', 'en', /\*\*Export All\*\*/]]) { const t = await ask(q, lang); assert.match(t, /^From the guide of Comedy Harness, the app you run in:\n/, q); assert.match(t, re, `${q}\n${t.slice(0, 900)}`); assert.ok(t.length < 8000, `${q}: ${t.length}`); assert.doesNotMatch(t, /\(`(?:lib|public|scripts)\//, 'no files of the source'); }
  const other = await ask('what is the recipe for a chocolate cake'); assert.ok(other.startsWith('Nothing in the guide fits') || /What isn't in here you don't know/.test(other)); assert.match(await ask('qqqq zzzz'), /^Nothing in the guide fits "qqqq zzzz"[\s\S]*Its parts: .*Memory/); await assert.rejects(ask(''), /question is required/); await assert.rejects(createAppHelp({ root: path.join(ROOT, 'lib') })({ question: 'x' }), /isn't in this copy/); assert.match(await ask('delete a chat', 'xx'), /Right-click/, 'an unknown language: English');
});

test('the same question in English finds the same parts in every language, because the guide has the same parts', async () => {
  const files = ['install', 'features', 'permissions', 'models', 'tools', 'agents', 'git', 'cli', 'commands', 'plugins', 'extend']; const count = (l) => files.map((f) => piecesOf(fs.readFileSync(path.join(ROOT, 'docs', l, `${f}.md`), 'utf8')).length).concat(piecesOfGuide(fs.readFileSync(path.join(ROOT, 'docs', 'guide', l, 'index.html'), 'utf8')).length); const en = count('en'); assert.ok(en.every((n) => n > 5), en.join()); for (const l of LANGS) assert.deepEqual(count(l), en, `${l}: a part is missing in one of its pages, so app_help would answer in English`);
  for (const l of LANGS) { const t = await ask('how do I delete a chat', l); const right = piecesOfGuide(fs.readFileSync(path.join(ROOT, 'docs', 'guide', l, 'index.html'), 'utf8')).find((p) => p.id === 'right'); assert.ok(heads(t).includes(right.head), `${l}: ${heads(t).join(' | ')}`); assert.doesNotMatch(t, /Right-click a chat/, l); }
});

test('on a phone only what a phone has, and the guide is in every packaged app', async () => {
  const t = await ask('how do I connect my PC?', 'en', true); assert.match(t, /^From the guide of Comedy Chat, the app you run in:/); assert.match(t, /\*\*Find My PC\*\*/); for (const q of ['how do I run a command', 'how do I open a folder', 'what does Turbo do']) for (const h of heads(await ask(q, 'en', true))) assert.match(h, /Comedy Chat|Moving to another device/, q);
  const phone = Object.keys(appFiles(ROOT)).filter((f) => f.startsWith('docs/')); assert.deepEqual(phone.sort(), ['en', ...LANGS].map((l) => `docs/${l}/install.md`).sort()); const scripts = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts;
  for (const s of ['package', 'package:mac', 'package:linux']) { const out = new RegExp(/--ignore="([^"]+)"/.exec(scripts[s])[1]); for (const f of ['/docs', '/docs/de', '/docs/de/tools.md', '/docs/guide', '/docs/guide/de', '/docs/guide/de/index.html', '/public/index.html']) assert.ok(!out.test(f), `${s}: ${f} belongs in the app`); for (const f of ['/docs/de/changelog.md', '/docs/guide/de/allow.webp', '/docs/guide/guide.css', '/docs/wordmark-dark.svg', '/data', '/scripts/x.mjs', '/android', '/index.html', '/node_modules/x']) assert.ok(out.test(f), `${s}: ${f} doesn't`); }
});
