// The language a request is taken for (public/plugins/intents.js): an answer the app writes itself and a file a local model
// writes are in it. "Create a presentation about cheese" was answered in French ("presentation" is a French word too), and
// "a document about the USA" came out in Spanish ("usa" is Spanish for "use").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { intentLang, intentText, writtenIn } from '../../public/plugins/intents.js';
import { docLanguage, coinIntent } from '../../public/studio.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('an English request is English, whatever its words mean somewhere else', () => {
  for (const said of ['Create a presentation', 'Create a presentation about cheese', 'Can you make a presentation?', 'I need a presentation for my boss', 'Build a presentation on climate change with 10 slides',
    'Create a document about the USA', 'Write a letter to Bruce Lee', 'Who is Bruce Lee?', 'Create a spreadsheet of pasta recipes', 'Detect every color palette in the image', 'use the plugin', 'How do I install this?',
    'Create a report about the installation of solar panels', 'What is the application deadline?', 'Create a Word document about my application', 'Is there such a word?', 'He lies all the time', 'How many cores does this CPU have?',
    'Create a presentation about Princess Leia', 'I rode my bike', 'Make a presentation about Mach numbers', 'a note about caring for plants', 'presentation', 'application icon', 'Kali Linux']) {
    assert.deepEqual([intentLang(said), intentText(said), docLanguage(said, 'en')], ['', said, 'en'], said);
  }
  // A foreign name in an English sentence changes nothing either.
  for (const said of ['Create a presentation about Käse', 'Create a document about São Paulo', 'Write a report about Zürich', 'Create a presentation about Curaçao', 'What does サイコロ mean?', 'Create a presentation about 東京']) assert.deepEqual([writtenIn(said), docLanguage(said, 'de')], ['en', 'en'], said);
  assert.equal(coinIntent(intentText('Throw the pieces away')), 0, 'that is no coin');
});

test('a request in another language is still known by its few words', () => {
  const said = { id: ['Buat presentasi tentang keju', 'lempar dadu', 'install plugin ini', 'buat website about me', 'instalkan plugin ini'], es: ['Crea una presentación sobre queso', 'tira un dado', 'lee el texto de la imagen', 'instala el plugin', 'nota sobre tomates', 'cara o cruz'],
    pt: ['Crie uma apresentação sobre queijo', 'jogue um dado', 'slides sobre gatos', 'abra a pasta'], fr: ['Crée une présentation sur le fromage', 'cree une presentation sur le fromage', 'lance un dé', 'presentation sur les chats', 'installer le plugin', 'palette de couleurs de cette image', 'pièce ou face'],
    de: ['Erstelle eine Präsentation über Käse', 'wirf eine Münze', 'Lies den Text im Bild', 'Such im Netz nach Rezepten'], ru: ['брось кубик', 'сделай презентацию о сыре'], ja: ['サイコロを振って', 'プレゼンを作って'], ko: ['주사위 굴려줘'], zh: ['掷骰子', '做一个关于奶酪的演示文稿'] };
  for (const [lang, list] of Object.entries(said)) for (const text of list) assert.deepEqual([intentLang(text), writtenIn(text)], [lang, lang], text);
  assert.equal(coinIntent(intentText('lance une pièce')), 1); assert.equal(intentText('Such im Netz nach Rezepten'), 'search im Netz nach Rezepten');
});

test('no word of our own English texts counts as another language', () => {
  const texts = [fs.readFileSync(path.join(ROOT, 'scripts/i18n/en.txt'), 'utf8'), fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8'), ...fs.readdirSync(path.join(ROOT, 'docs/en')).map((f) => fs.readFileSync(path.join(ROOT, 'docs/en', f), 'utf8'))].join('\n');
  const words = [...new Set(texts.toLowerCase().replace(/’/g, "'").match(/(?<![\p{L}\p{N}`/\\.])[a-z][a-z'-]{2,}/gu))]; assert.ok(words.length > 4000, `${words.length} words`);
  // (theirs: words of another language that our texts quote, "buat catatan" and "wirf 2 würfel")
  const theirs = new Set(['pakai', 'buatkan', 'tulis', 'warna', 'gambar', 'quel', 'verifier']);
  assert.deepEqual(words.filter((w) => intentLang(w) && !theirs.has(w)), []);
});
