// Languages: every pack builds, every language in the picker has one, and the translator only swaps the app's own
// words (chat titles, model names and other user data inside a sentence stay exactly as written).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LANGS, usePack, tr, t, localize, addPack, normLang, aiLanguageLine } from '../../public/i18n.js';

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
    const moved = tr('Moved “My Tomato Plan” to Conversations');
    assert.ok(moved.includes('My Tomato Plan'), `${c}: chat title changed in "${moved}"`);
    assert.notEqual(moved, 'Moved “My Tomato Plan” to Conversations', `${c}: sentence not translated`);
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
