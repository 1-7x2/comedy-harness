// Languages: every pack builds, every language in the picker has one, and the translator only swaps the app's own
// words (chat titles, model names and other user data inside a sentence stay exactly as written).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LANGS, usePack, tr, t, tl, localize, addPack, normLang, aiLanguageLine, inBrackets, semicolon, byteUnit, dec } from '../../public/i18n.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(ROOT, 'public', 'i18n');
const enCount = fs.readFileSync(path.join(ROOT, 'scripts', 'i18n', 'en.txt'), 'utf8').split('\n').filter((l) => /^\d+\t/.test(l)).length;
const raw = (c) => JSON.parse(fs.readFileSync(path.join(DIR, `${c}.json`), 'utf8'));
const strings = (c) => { const p = raw(c); return p.base ? { ...raw(p.base).strings, ...p.strings } : p.strings; };
const others = LANGS.map((l) => l.code).filter((c) => c !== 'en');

test('the app offers exactly its ten languages, each with a built pack', () => {
  assert.deepEqual(LANGS.map((l) => l.code).sort(), ['de', 'en', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']);
  const built = fs.readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'packs.json').map((f) => f.slice(0, -5)).sort();
  assert.deepEqual(built, [...others].sort(), 'no pack for a language the app does not offer, none missing');
  const sources = fs.readdirSync(path.join(ROOT, 'scripts', 'i18n')).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).sort();
  assert.deepEqual(sources, ['en', ...others].sort());
});

test('choices saved by earlier builds still work: regional Spanish/Portuguese map over, removed languages fall back', () => {
  assert.equal(normLang('es-419'), 'es');
  assert.equal(normLang('pt-BR'), 'pt');
  assert.equal(normLang('zh-TW'), 'zh-CN');
  assert.equal(aiLanguageLine('th'), '', 'a removed language adds nothing to the prompt');
  assert.equal(aiLanguageLine('ar'), '');
  assert.match(aiLanguageLine('es-ES'), /Spanish/);
});

test('the language sources build without a problem (placeholders, numbers, duplicates)', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'i18n', 'build.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('every pack covers nearly the whole catalog', () => {
  for (const c of others) {
    const n = Object.keys(strings(c)).length;
    assert.ok(n >= enCount - 20, `${c} covers only ${n} of ${enCount} strings`);
  }
});

test('the app\'s words are translated, user data inside them is not', () => {
  for (const c of others) {
    usePack(c, strings(c));
    assert.notEqual(tr('Close'), 'Close', `${c}: "Close"`);
    // Model and skill badges are the app's words too.
    // (French "vision" is French too, so each badge only has to have its own entry.)
    for (const badge of ['tools', 'thinking', 'vision', 'audio', 'insert', 'embedding', 'skill', 'or', 'project', 'yours']) assert.ok(strings(c)[badge], `${c}: no entry for badge "${badge}"`);
    assert.notEqual(tr('16 available'), '16 available', `${c}: "16 available"`);
    const moved = tr('Moved “My Tomato Plan” to Chats');
    assert.ok(moved.includes('My Tomato Plan'), `${c}: chat title changed in "${moved}"`);
    assert.notEqual(moved, 'Moved “My Tomato Plan” to Chats', `${c}: sentence not translated`);
    for (const keep of ['deepseek-r1:7b', 'C:\\Users\\me\\notes.md', 'Obsidian', '32k ctx']) assert.equal(tr(keep), keep, `${c}: ${keep}`); // "ctx" stays as written (the user's call)
    const opened = t('Opening {0}', 'report.docx');
    assert.ok(opened.includes('report.docx') && !/\{\d\}/.test(opened), `${c}: ${opened}`);
  }
  usePack('en');
  assert.equal(tr('Close'), 'Close');
});

// "Added 12 words to …": the count, "words" and the heading line are all in the reader's language.
test('word counts are said in the app\'s language', () => {
  for (const c of others) {
    addPack(c, strings(c));
    const reply = localize('Added 12 words to **Garden Plan** under “Pruning”. Use **Open in Obsidian** above to see it.', c);
    assert.ok(reply.includes('12') && reply.includes('Garden Plan') && reply.includes('Pruning'), `${c}: ${reply}`);
    assert.ok(!/\bwords\b|\bunder\b|\bAdded\b/.test(reply), `${c}: English left in "${reply}"`);
    usePack(c, strings(c));
    assert.ok(!/\bwords\b/.test(tr('1,234 words')), `${c}: ${tr('1,234 words')}`);
  }
  usePack('en');
});

// Requests in the app's languages read as the English the harness's own checks understand (dice and coins go to the
// real tools instead of a model inventing a roll).
test('requests in other languages reach the same tools', async () => {
  const { intentText, INTENT_LANGS } = await import('../../public/plugins/intents.js');
  assert.deepEqual([...INTENT_LANGS].sort(), ['de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh']);
  const cases = [
    ['サイコロを振って', /dice.*throw/], ['lance un dé', /throw.*dice/], ['wirf eine Münze', /throw.*coin/],
    ['lempar koin', /throw coin/], ['tira una moneda', /throw.*coin/], ['jogue um dado', /throw.*dice/],
    ['掷骰子', /throw.*dice|dice/], ['주사위 굴려', /dice.*throw/], ['подбрось монетку', /coin/], ['брось кубик', /dice/],
  ];
  for (const [said, want] of cases) assert.match(intentText(said), want, said);
});

// 2026-12-24: the Tools window said "in diesem Chat nutzen kann, rein Agent". The app had translated the sentence, and the page
// translator read its pieces as English once more ("{0} in" is tokens in). Hundreds of texts were hit like that, "3 modeloos" too.
test('what the app already said in its language is left alone by the page translator, in every language', () => {
  const given = [['calls:7b', 'README.md', '12', '3', '4', '5', '6'], ['3', '12', 'README.md', 'main', '7', '8', '9']];
  for (const c of others) {
    const texts = strings(c); usePack(c, texts); const wrong = [];
    const once = (shown, en) => { const again = tr(shown); if (again !== shown) wrong.push(`${en}: “${shown}” became “${again}”`); };
    for (const k of Object.keys(texts)) {
      const en = k.replace(/:t\}/g, '}');
      if (!/\{\d+\}/.test(en)) { once(t(en), en); once(tl(en), en); continue; }
      for (const g of given) once(t(en, ...g), en);
      for (const piece of t(en, ...given[0].map((x) => `<b class="notranslate">${x}</b>`)).split(/<[^>]*>/)) if (!given[0].includes(piece)) once(piece, en); // around a bold name
    }
    assert.deepEqual(wrong.slice(0, 5), [], c);
  }
  usePack('es', strings('es'));
  const counted = t('{0} models', 3); assert.equal(tr(`Ollama · ${counted}`), `Ollama · ${counted}`, 'also as one of several pieces'); assert.notEqual(tr('Close'), 'Close', 'plain English is still translated');
  assert.notEqual(tr(`${counted} · Close`), `${counted} · Close`, 'and so is the piece beside it that is still English');
  const busy = t('Working'); assert.ok(!/Esc to stop/.test(tr(`${busy}… · Esc to stop`)) && tr(`${busy}… · Esc to stop`).startsWith(busy), 'also when only the whole line is known');
  t('Auto'); assert.equal(tr('Auto · Safety Check'), strings('es')['Auto · Safety Check'], 'a line that has its own translation gets that one');
  usePack('en');
});

// 2026-12-24: "Couldn’t get the plugin: This isn’t a plugin…" was half German, half English: what the server says stood in it as it came.
test('the reason inside a sentence is said in the same language, and a name in it is left alone', () => {
  for (const c of others) {
    usePack(c, strings(c)); const why = 'This isn’t a .zip file.'; const own = strings(c)[why]; assert.ok(own && own !== why, c);
    assert.ok(t('Couldn’t get the plugin: {0}', why).endsWith(own), `${c}: ${t('Couldn’t get the plugin: {0}', why)}`);
    assert.ok(tr(`Couldn’t remove the project: ${why}`).endsWith(own), `${c}: written plainly, the page translator does it`);
    assert.ok(t('Couldn’t get the plugin: {0}', 'Close.zip').endsWith('Close.zip'), 'a file name stays'); assert.ok(t('Moved “{0}” to {1}', 'Close', 'Search').includes('Close'), 'a chat called Close stays Close');
  }
  usePack('en');
});

// "{0} of {1}" and "Use {0}" fit nearly every English sentence, so one the app has no text for (a plugin's description) came out
// half translated: "A set von tools for…".
test('a sentence the app doesn\'t know stays whole, and is not cut up by a pattern of one small word', () => {
  for (const c of others) {
    usePack(c, strings(c));
    for (const s of ['A collection of tools for writing code at home with friends and family', 'Use this skill when somebody asks for a picture of a cat on a mat', 'Read a very long story about the history of the world in ten chapters']) assert.equal(tr(s), s, c);
    for (const s of ['2 of 5', '12 of 40 done', 'Copied My holiday pictures from the long summer in the old house.jpg', 'Moved “My notes about the garden and all of the trees in it” to Trash', 'Save to C:\\Program Files\\A long folder with many words in its name']) assert.notEqual(tr(s), s, `${c}: ${s}`);
  }
  usePack('en');
});

// "Click to copy" stood in English on every result: the page translator leaves code, names and answers alone, and so their tooltips.
test('a tooltip on a part the page translator leaves alone is said by the code, in the app\'s language', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'); const pages = fs.readdirSync(path.join(ROOT, 'public'), { recursive: true }).map((f) => path.join('public', String(f))).filter((f) => /\.(?:js|html)$/.test(f));
  const left = read('public/i18n.js').match(/const SKIP = \[([\s\S]*?)\]\.join/)[1]; const classes = [...left.matchAll(/'\.([\w-]+)'/g)].map((m) => m[1]); assert.ok(classes.length > 20);
  const plain = [];
  for (const f of pages) { const src = read(f);
    for (const m of src.matchAll(/<(\w+)\b((?:[^<>`]|\$\{[^}]*\})*)>/g)) {
      const cls = (/class="([^"]*)"/.exec(m[2])?.[1] || '').split(/\s+/); if (/^(?:input|textarea)$/.test(m[1])) continue; // (what a box says is the app's: it is translated)
      if (!['pre', 'code', 'kbd', 'samp', 'svg'].includes(m[1]) && !cls.some((c) => classes.includes(c))) continue;
      for (const a of m[2].matchAll(/\b(?:title|data-tip|aria-label|placeholder|alt)="([^"$]*[A-Za-z]{2}[^"$]*)"/g)) plain.push(`${f}:${src.slice(0, m.index).split('\n').length}: ${a[1]}`);
    } }
  assert.deepEqual(plain, [], 'write title="${esc(T(\'…\'))}"');
});

// 2026-12-25: "Stopped · not set up" became "· nicht eingerichtet gestoppt", two messages on two lines stayed English, "Release notes" was
// "Release Notizen", and a note behind a name had Western brackets in Japanese and Chinese.
test('pieces joined with a dot stay pieces, two lines are two texts, and a note, a size and a number are written the language\'s way', () => {
  const NOTE = { ja: '（fork）', 'zh-CN': '（fork）', ko: '(fork)' }; const GB = { fr: 'Go', ru: 'ГБ' }; const COMMA = new Set(['de', 'es', 'fr', 'id', 'pt', 'ru']);
  assert.equal(inBrackets('fork'), ' (fork)'); assert.equal(semicolon(), '; '); assert.equal(byteUnit('GB'), 'GB'); assert.equal(dec(12.34), '12.3');
  for (const c of others) {
    usePack(c, strings(c)); const own = (s) => { assert.ok(strings(c)[s], `${c}: ${s}`); return strings(c)[s]; };
    assert.equal(tr('Stopped · not set up'), `${own('Stopped')} · ${own('not set up')}`, c);
    assert.equal(tr('Settings\nStopped'), `${own('Settings')}\n${own('Stopped')}`, c); assert.equal(tr('Settings\nThe frogs are asleep'), 'Settings\nThe frogs are asleep', `${c}: half a text is worse than an English one`);
    for (const s of ['Release notes', 'Harvest notes']) assert.equal(tr(s), s, `${c}: this counts nothing`); assert.notEqual(tr('3 files'), '3 files', c);
    assert.equal(inBrackets('fork'), NOTE[c] || ' (fork)', c); assert.equal(semicolon(), { fr: ' ; ', ja: ' / ', 'zh-CN': '；' }[c] || '; ', c); assert.equal(byteUnit('GB'), GB[c] || 'GB', c); assert.equal(dec(12.34), COMMA.has(c) ? '12,3' : '12.3', c);
  }
  usePack('en');
});
