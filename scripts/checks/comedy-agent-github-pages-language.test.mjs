// The two pages Comedy Agent opens in the browser while it makes its GitHub App, in the app's language (roadmap item
// 100): the start page and the result page, from the app's "GitHub Setup" tab and from the terminal's create-app.
// Every text they show is in the catalog in all 10 languages, GitHub's own names stay as GitHub writes them, the notes
// say only what is true, and with no language asked for the terminal's flow stays English. No network, no real GitHub.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { renderManifestFormHtml, renderResultHtml, configureAppSecretsAndConfig, runCreateAppServer } = await import('../comedy-agent/create-github-app.mjs');
const { createAppServer } = await import('../comedy-agent/app.mjs');
const { translator } = await import('../comedy-agent/language.mjs');

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ca-pages-lang-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const catalog = (code) => new Map(read(`scripts/i18n/${code}.txt`).split(/\r?\n/).map((l) => /^(\d+)\t(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
const offline = async () => { throw new Error('offline'); };
const result = {
  appId: '42', slug: 'comedy-agent', appName: 'Comedy Agent', repo: 'o/r', botLogin: 'comedy-agent[bot]', botEmail: '1+comedy-agent[bot]@users.noreply.github.com',
  installUrl: 'https://github.com/apps/comedy-agent/installations/new', secretsSaved: true, botLoginVarSaved: true, configSaved: false,
  warnings: ['The repository variable COMEDY_AGENT_BOT_LOGIN couldn’t be set (no gh).'],
  warningTexts: [{ text: 'The repository variable {0} couldn’t be set ({1}).', values: ['COMEDY_AGENT_BOT_LOGIN', 'no gh'] }],
};

test('every text of the two pages is in the catalog, in all 10 languages', () => {
  const en = catalog('en'); const byText = new Map([...en].map(([n, t]) => [t, n]));
  const src = read('scripts/comedy-agent/create-github-app.mjs') + read('scripts/comedy-agent/app.mjs');
  const said = new Set([...src.matchAll(/\b(?:pageText\(t, |row\(|(?<![\w.])t\(|translator\(pageLang\(\)\)\()'((?:[^'\\]|\\.)+)'/g)].map((m) => m[1]));
  for (const m of src.matchAll(/pageText\(t, ok \? '([^']+)' : '([^']+)'\)/g)) { said.add(m[1]); said.add(m[2]); }
  for (const m of src.matchAll(/warn\('((?:[^'\\]|\\.)+)'/g)) said.add(m[1]);
  assert.ok(said.size >= 25, `found the page texts (${said.size})`);
  for (const text of said) {
    const n = byText.get(text);
    assert.ok(n, `“${text}” is in scripts/i18n/en.txt`);
    for (const code of ['de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']) assert.ok(catalog(code).get(n), `${code}.txt has #${n} (${text})`);
  }
});

test('the start page in German, and in English when no language is given', () => {
  const manifest = { name: 'Comedy Agent', url: 'https://github.com/o/r' };
  const de = renderManifestFormHtml({ manifest, targetUrl: 'https://github.com/settings/apps/new', repo: 'o/r', nonce: 'n', lang: 'de' });
  assert.match(de, /<html lang="de">/);
  assert.match(de, />Weiter zu GitHub</);
  assert.match(de, /comedy-agent\[bot\]<\/span> auf GitHub Registrieren/);
  assert.match(de, /<strong class="notranslate">Create GitHub App<\/strong>/, 'GitHub’s own button name, as GitHub writes it');
  assert.match(de, /Contents \(write\)/, 'and GitHub’s own permission names');
  const en = renderManifestFormHtml({ manifest, targetUrl: 'https://github.com/settings/apps/new', repo: 'o/r', nonce: 'n' });
  assert.match(en, /<html lang="en">/);
  assert.match(en, />Continue to GitHub</);
  assert.doesNotMatch(en, /Redirecting|pre-filled|Webhooks disabled/, 'the old wording is gone');
});

test('the result page in French: rows, notes and the install step', () => {
  const t = translator('fr');
  const html = renderResultHtml({ ok: true, title: t('{0} is registered', 'Comedy Agent'), message: 'm', result, lang: 'fr' });
  assert.match(html, /<html lang="fr">/);
  assert.match(html, /Comedy Agent est enregistrée/);
  assert.match(html, /Étape 2 : Installer Comedy Agent sur o\/r/);
  assert.match(html, /Compte du Bot:/);
  assert.match(html, /La variable du dépôt <code class="notranslate">COMEDY_AGENT_BOT_LOGIN<\/code> n’a pas pu être définie/, 'a note made here is shown in the page’s language');
  assert.match(html, /<strong class="notranslate">Only select repositories<\/strong>/);
  assert.match(html, />App Enregistrée</);
  const en = renderResultHtml({ ok: true, title: 'x', message: 'm', result });
  assert.match(en, /Step 2: Install Comedy Agent on o\/r/);
  const old = renderResultHtml({ ok: false, title: 'x', message: 'm', result: { warnings: ['<b>raw</b>'] } });
  assert.match(old, /&lt;b&gt;raw&lt;\/b&gt;/, 'a note from elsewhere is shown as it came, escaped');
});

test('the notes say only what is true: secrets that were not saved are not called saved', async () => {
  const fail = () => { throw Object.assign(new Error('gh failed'), { stderr: 'not logged in' }); };
  const fakeFetch = async () => ({ ok: true, json: async () => ({ id: 7 }) });
  const r = await configureAppSecretsAndConfig({ appData: { id: 9, pem: 'k', slug: 'comedy-agent', name: 'Comedy Agent' }, repo: 'o/r', ghExec: fail, fetchImpl: fakeFetch, skipConfigSave: true, apiBase: 'http://127.0.0.1:1' });
  assert.equal(r.secretsSaved, false);
  assert.deepEqual(r.warningTexts.map((w) => w.text), ['The repository secrets couldn’t be saved with the GitHub CLI ({0}). Set {1} and {2} yourself.', 'The repository variable {0} couldn’t be set ({1}).']);
  assert.match(r.warnings[0], /^The repository secrets couldn’t be saved with the GitHub CLI \(not logged in\)\. Set COMEDY_AGENT_APP_ID=9 and COMEDY_AGENT_PRIVATE_KEY yourself\.$/);
  const { resultMessage } = await import('../comedy-agent/create-github-app.mjs');
  assert.equal(resultMessage(translator('en'), r), `Install ${r.botLogin} with the button below.`, 'no “secrets saved” when they weren’t');
  assert.match(resultMessage(translator('en'), { ...r, secretsSaved: true }), /^The secrets are saved in o\/r\. Install /);
});

test('the app’s GitHub Setup tab opens the pages in the app’s language', async () => {
  const configPath = path.join(tmp, 'ko.json');
  fs.writeFileSync(configPath, JSON.stringify({ language: 'ko' }));
  const { server } = createAppServer({ configPath, repoDir: tmp, env: {}, fetchImpl: offline });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const start = await (await fetch(`${base}/github-app/start?name=Comedy%20Agent`)).text();
    assert.match(start, /<html lang="ko">/);
    assert.match(start, /GitHub로 계속/);
    const bad = await fetch(`${base}/github-app/callback?code=x&state=nope`);
    assert.equal(bad.status, 400);
    const page = await bad.text();
    assert.match(page, /이 설정은 더 이상 열려 있지 않습니다/);
    assert.match(page, /GitHub 설정 탭에서 다시 시작하세요/);
  } finally { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); }
});

test('the terminal’s create-app: the app’s language when asked (lang auto), English when not', async () => {
  const configPath = path.join(tmp, 'ja.json');
  fs.writeFileSync(configPath, JSON.stringify({ language: 'ja' }));
  const page = async (lang) => {
    let url = '';
    const done = runCreateAppServer({ repo: 'o/r', openBrowser: false, configPath, env: {}, fetchImpl: offline, ghExec: () => '', timeoutMs: 4000, lang, onReady: ({ startUrl }) => { url = startUrl; } }).catch(() => null);
    while (!url) await new Promise((r) => setTimeout(r, 15));
    const html = await (await fetch(url)).text();
    await done;
    return html;
  };
  const ja = await page('auto');
  assert.match(ja, /<html lang="ja">/);
  assert.match(ja, /GitHub へ進む/);
  const en = await page(undefined);
  assert.match(en, /<html lang="en">/);
  assert.match(en, /Continue to GitHub/);
});
