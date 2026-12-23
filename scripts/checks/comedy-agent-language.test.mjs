// The Comedy Agent app speaks the same 10 languages as Comedy Harness (roadmap item 86): its page loads the app's
// translator and dictionaries from its own server, every text on it is in scripts/i18n/en.txt (and so in every
// language), and it shows the language picked in its Settings, else Comedy Harness's, else this PC's.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { missing } from '../i18n/missing.mjs';
import { knownLanguage, uiLanguage, harnessLanguage, translatorFile, languageChoices } from '../comedy-agent/language.mjs';
import { sanitizeConfig } from '../comedy-agent/config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const UI = path.join(ROOT, 'scripts/comedy-agent/ui');

test('every text of the Comedy Agent page is in the catalog, whole', () => {
  // The page as the translator sees it: its HTML (without the drawings and comments) and its script.
  const html = fs.readFileSync(path.join(UI, 'index.html'), 'utf8').replace(/\r\n/g, '\n').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<head>[\s\S]*?<\/head>/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!doctype html>/i, '');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-ca-lang-'));
  try {
    const page = path.join(dir, 'page.js');
    fs.writeFileSync(page, `const page = \`${html.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\`;\n`);
    // Names, addresses and examples that are the same in every language.
    const same = new Set(['PC', 'Comedy Agent', 'Strata', 'Windows', 'Linux', 'comedy-agent[bot]', '41898282+github-actions[bot]@users.noreply.github.com', '@{0}', '@{0} ({1})', '{0} (saved)', '{0} · busy · {1}', 'English']);
    const left = [...missing({ files: [page] }), ...missing({ files: [path.join(UI, 'client.js')] })]
      .filter((x) => !same.has(x.text) && !/^\d{1,3}(?:,\d{3})* tokens$/.test(x.text) && !/~\/\.comedy-agent\/config\.json|@comedy-agent comments/.test(x.text));
    assert.deepEqual(left.map((x) => `${path.basename(x.file)}:${x.line} ${x.text}`), [], 'add them to scripts/i18n/en.txt and the nine other languages');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the page loads the translator, says its language, and has the Language setting', () => {
  const client = fs.readFileSync(path.join(UI, 'client.js'), 'utf8');
  const html = fs.readFileSync(path.join(UI, 'index.html'), 'utf8');
  assert.match(client, /import \{ setLanguage, num, t \} from '\/i18n\.js';/);
  assert.match(client, /await applyLanguage\(state\.data\.language\?\.code\)/);
  assert.match(client, /language: \$\('cfg-language'\)\.value/);
  assert.match(html, /<html lang="en" class="i18n-wait">/, 'hidden until it is in its language');
  assert.match(html, /<select id="cfg-language"><\/select>/);
  assert.match(fs.readFileSync(path.join(UI, 'style.css'), 'utf8'), /html\.i18n-wait body \{ visibility: hidden; \}/);
  assert.match(client, /setTimeout\(\(\) => document\.documentElement\.classList\.remove\('i18n-wait'\), 2500\)/, 'never hidden for longer than 2.5 seconds');
});

test('the server hands out the translator and its dictionaries, and nothing else of the app', () => {
  assert.ok(translatorFile('i18n.js').endsWith(path.join('public', 'i18n.js')));
  assert.ok(translatorFile('/i18n/de.json').endsWith(path.join('public', 'i18n', 'de.json')));
  for (const f of ['textcase.js', 'numbers.js', 'keys.js']) assert.ok(translatorFile(f), `${f}: i18n.js imports it`);
  for (const f of ['app.js', '../server.js', 'i18n/../app.js', 'index.html', 'i18n/de.txt']) assert.equal(translatorFile(f), '', f);
  const app = fs.readFileSync(path.join(ROOT, 'scripts/comedy-agent/app.mjs'), 'utf8');
  assert.match(app, /const shared = rel === 'center\.js' \? CENTER_JS : translatorFile\(rel\);/);
  assert.match(app, /language: uiLanguage\(config, \{ env: fullEnv\(\) \}\),\s+languages: languageChoices\(\),/);
  assert.equal(languageChoices().length, 10);
});

test('which language: Settings, else Comedy Harness’s, else this PC’s, else English', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-ca-home-'));
  try {
    const opts = (lang, extra = {}) => ({ env: { LANG: lang, APPDATA: path.join(home, 'AppData', 'Roaming'), ...extra }, platform: 'win32', home });
    assert.deepEqual(uiLanguage({ language: 'de' }, opts('fr_FR.UTF-8')), { code: 'de', from: 'settings' });
    const data = path.join(home, 'AppData', 'Roaming', 'Comedy Harness', 'data');
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'id' }));
    assert.equal(harnessLanguage(opts('fr_FR.UTF-8')), 'id');
    assert.deepEqual(uiLanguage({}, opts('fr_FR.UTF-8')), { code: 'id', from: 'harness' });
    fs.rmSync(data, { recursive: true, force: true });
    // (the copy next to the code may say one too: that one counts when the desktop app's folder has none)
    if (!harnessLanguage(opts('fr_FR.UTF-8'))) assert.deepEqual(uiLanguage({}, opts('fr_FR.UTF-8')), { code: 'fr', from: 'system' });
    for (const [raw, want] of [['id-ID', 'id'], ['pt_BR', 'pt'], ['zh-TW', 'zh-CN'], ['zh-Hans-CN', 'zh-CN'], ['C.UTF-8', ''], ['xx', ''], ['', ''], ['ko', 'ko']]) assert.equal(knownLanguage(raw), want, raw);
    // The setting only keeps a language the app has.
    assert.equal(sanitizeConfig({ language: 'ja' }).language, 'ja');
    assert.equal(sanitizeConfig({ language: 'klingon' }).language, '');
    assert.equal(sanitizeConfig({}).language, '');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('Comedy Agent knows the same 10 languages as the app, and loads without the rest of the repository', async () => {
  const { LANGS } = await import('../../public/i18n.js');
  const mine = (await import('../comedy-agent/language.mjs')).LANGS;
  assert.deepEqual(mine.map(({ code, native }) => `${code} ${native}`).sort(), LANGS.map(({ code, native }) => `${code} ${native}`).sort());
  // The GitHub jobs run scripts/comedy-agent from one folder: config.mjs and language.mjs import nothing outside it.
  for (const f of ['config.mjs', 'language.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, 'scripts/comedy-agent', f), 'utf8');
    assert.doesNotMatch(src, /^import[^;]*from '\.\.\//m, `${f} imports from outside its folder`);
  }
});
