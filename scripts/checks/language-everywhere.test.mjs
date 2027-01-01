// The app's language everywhere: no text of a screen that stays English, whole or in part (scripts/i18n/missing.mjs finds
// them), the right words for one of something, numbers, times and Git dates the way a language writes them, jokes and
// costs in it, saved files with their real name, and chess moves without English letters.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { missing, textsIn, purpose } from '../i18n/missing.mjs';
import { LANGS, usePack, t, tr, tIn, num, many, spanText, dateLocale } from '../../public/i18n.js';
import { momentFor } from '../../public/datenote.js';
import { recallAnswer } from '../../public/turnloop.js';
import { traceTime } from '../../public/traceview.js';
import { noteReply } from '../../public/notes.js';
import { plainJoke } from '../../public/plugins/jokes.js';
import { JOKES } from '../../public/plugins/jokebook.js';
import { spendLine } from '../../public/spendcap.js';
import { fileTitle } from '../../public/filename.js';
import { figures } from '../../public/chess/figures.js';
import { replay } from '../../public/chess/rules.js';
import { log, stashList, branches } from '../../lib/git.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const strings = (c) => JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${c}.json`), 'utf8')).strings;
const others = LANGS.map((l) => l.code).filter((c) => c !== 'en');
const inLang = (c, fn) => { usePack(c, c === 'en' ? undefined : strings(c)); try { return fn(); } finally { usePack('en'); } };

test('no text on screen stays English: add a new one to scripts/i18n (or english-on-purpose.tsv, with why)', () => {
  const used = new Set(); const list = missing({ used });
  assert.deepEqual(list.map((x) => `${x.file}:${x.line} ${x.text}${x.left === 'missing' ? '' : ` (stays English: ${x.left})`}`), []);
  assert.deepEqual([...purpose().keys()].filter((k) => !used.has(k)), [], 'in english-on-purpose.tsv, but no longer in the app');
});

test('the finder finds them: messages, tooltips, choices, half sentences, counts; and leaves names and code alone', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-lang-')), 'page.js');
  const find = (src) => { fs.writeFileSync(file, src); return missing({ files: [file] }).map((x) => x.text); };
  try {
    assert.deepEqual(find("toast('The frogs are asleep.')"), ['The frogs are asleep.']);
    assert.deepEqual(find("toast(T('The frogs are asleep.'))"), ['The frogs are asleep.']);
    assert.deepEqual(find('el.innerHTML = `<button title="Feed ${n} frogs">Close</button>`;'), ['Feed {0} frogs'], '"Close" is there');
    assert.deepEqual(find('x = `<div title="${p} (${open ? \'Click to collapse\' : \'Wake the frog\'}. Drag to reorder.)"></div>`;'), ['{0} (Wake the frog. Drag to reorder.)'], 'one half of a sentence');
    assert.deepEqual(find("many(n, '1 frog', '{0} files')"), ['1 frog']);
    assert.deepEqual(find('x = `<b>Ollama</b> <code>npm test me</code> <span class="notranslate">Some name here</span>`;'), []);
    assert.deepEqual(find("const rule = '- Always look at the frogs first with read_file.'; const re = /<b>Not a text<\\/b>/;"), [], 'what only a model reads');
    assert.ok(textsIn("toast('A b')").length === 1);
  } finally { fs.rmSync(path.dirname(file), { recursive: true, force: true }); }
});

// 2026-12-25: some 40 texts were half English because their English half stood in a variable, or behind "||".
test('the finder follows a word into the variable it comes from, and knows a pattern and a file name from a text', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-lang-')), 'page.js');
  const find = (src) => { fs.writeFileSync(file, src); return missing({ files: [file] }).map((x) => x.text); };
  try {
    assert.deepEqual(find("const state = on ? 'The frogs are awake' : 'The frogs are asleep'; el.innerHTML = `<b>${state}</b>`;"), ['The frogs are awake', 'The frogs are asleep']);
    assert.deepEqual(find("const why = 'the frogs are asleep'; toast(`Couldn’t update: ${why}`);"), ['Couldn’t update: the frogs are asleep']);
    assert.deepEqual(find("toast(`Couldn’t update: ${r.error || 'the frogs are asleep'}`);"), ['Couldn’t update: the frogs are asleep'], 'what is said when there is nothing');
    assert.deepEqual(find("const x = `Couldn’t update: ${late ? 'the frogs are asleep' : 'not found'}`;"), ['Couldn’t update: the frogs are asleep'], 'a known sentence with an unknown part, wherever it goes');
    assert.deepEqual(find("toast(`Couldn’t update: ${on ? 'frogs.txt' : 'toads.md'}`);"), [], 'file names are no words');
    assert.deepEqual(find("const re = /it's a (frog|toad) that says \"The frogs are asleep\"/i; toast('Settings');"), [], 'a quote in a pattern opens no text');
  } finally { fs.rmSync(path.dirname(file), { recursive: true, force: true }); }
});

test('one of something has its own words, in every language', () => {
  assert.equal(many(1, '1 file', '{0} files'), '1 file'); assert.equal(many('1', '1 file', '{0} files'), '1 file'); assert.equal(many(0, '1 file', '{0} files'), '0 files'); assert.equal(many(1234, '1 file', '{0} files'), '1,234 files');
  assert.equal(many(1, 'Exported 1 memory → {1}', 'Exported {0} memories → {1}', 'a.json'), 'Exported 1 memory → a.json');
  assert.equal(inLang('de', () => many(1, '1 file', '{0} files')), '1 Datei'); assert.equal(inLang('es', () => many(2, '1 day', '{0} days')), '2 días');
  for (const c of others) for (const k of ['1 file', '1 chat', '1 chat waits for you', '1 word', '1 step', '1 day', '1 frame', 'Deleted 1 chat']) assert.ok(strings(c)[k], `${c}: ${k}`);
  // A count in the page never goes through T('{0} files', n) alone any more.
  const left = []; for (const f of fs.readdirSync(path.join(ROOT, 'public')).filter((x) => x.endsWith('.js'))) { const src = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8'); for (const m of src.matchAll(/(.{0,60})\bT\('((?:Deleted |Delete |Stopped )?\{0\} (?:extra |more )?(?:files|chats|words|steps|days|frames|restarts|loops|lines|folders)\b[^']*)'/g)) if (!/=== 1|> 1|!== 1/.test(m[1])) left.push(`${f}: ${m[2]}`); }
  assert.deepEqual(left, [], 'use many(n, "1 file", "{0} files")');
});

test('numbers and times the way each language writes them', () => {
  assert.deepEqual([num(12345.6), spanText(8.44), spanText(840), spanText(1234), spanText(42000), spanText(185000), spanText(-1)], ['12,345.6', '8.4ms', '840ms', '1.2s', '42s', '3m 5s', '']);
  assert.equal(inLang('id', () => num(12345.6)), '12.345,6'); assert.match(inLang('id', () => traceTime(185000)), /^3mnt 5dtk$/); assert.match(inLang('de', () => spanText(1234)), /^1,2Sek/); assert.match(inLang('ja', () => spanText(185000)), /^3\s?分 5\s?秒$/);
  for (const c of others) assert.doesNotMatch(inLang(c, () => spanText(185000)), /\d(?:m|s)\b/, `${c}: no English letters`);
  assert.deepEqual(dateLocale(), [], 'English follows the PC'); assert.equal(inLang('fr', () => dateLocale()), 'fr');
  for (const f of ['app.js', 'browserpane.js', 'notes.js', 'modelsources.js', 'envpane.js', 'boot.js', 'gitpane.js']) { const src = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').replace(/Comedy Harness has to be running then|continues by itself at \$\{new Date\(at\)\.toLocaleString\(\)\}/g, ''); assert.doesNotMatch(src, /\.toLocale(?:Date|Time)?String\(\)/, `${f}: the language is missing`); }
});

test('Git dates: the page gets the moment, not "2 hours ago"', async (tc) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-gitdate-')); const git = (...a) => spawnSync('git', ['-c', 'user.name=Ada', '-c', 'user.email=a@example.com', ...a], { cwd: dir, encoding: 'utf8' });
  tc.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  if (git('init', '-q', '-b', 'main').status !== 0) return; // (no Git here)
  fs.writeFileSync(path.join(dir, 'a.txt'), '1'); git('add', '-A'); git('commit', '-qm', 'First\tone'); fs.writeFileSync(path.join(dir, 'a.txt'), '2'); git('stash', 'push', '-qm', 'Half done');
  const near = (x) => assert.ok(Math.abs(Date.now() - x) < 120000, String(x));
  const [c] = await log(dir); near(c.at); assert.equal(c.author, 'Ada'); assert.equal(c.subject, 'First\tone'); assert.match(c.when, /ago|now/);
  const [s] = await stashList(dir); near(s.at); assert.match(s.message, /Half done$/); assert.equal(s.ref, 'stash@{0}');
  near((await branches(dir)).local[0].at);
  const pane = fs.readFileSync(path.join(ROOT, 'public', 'gitpane.js'), 'utf8'); for (const v of ['c', 'b', 'x']) assert.match(pane, new RegExp(`ago\\(${v}\\.at\\)`), v);
});

test('/joke uses the joke book, in the app\'s language; /cost and the spending lines are translated', () => {
  const book = JOKES.split('\n').filter((l) => l.includes(' | ')).map((l) => l.split(' | ').map((x) => x.trim()));
  for (const c of LANGS.map((l) => l.code)) {
    const own = book.filter(([kind]) => (kind.split('@')[1] || 'en').toLowerCase().split('-')[0] === c.split('-')[0] && !kind.startsWith('knock')).map(([, a, b]) => `${a} ${b}`);
    assert.ok(own.length >= 3, `${c} has jokes of its own`); for (const r of [0, 0.5, 0.999]) assert.ok(own.includes(plainJoke(c, () => r)), `${c}: ${plainJoke(c, () => r)}`);
  }
  const en = book.filter(([kind]) => !kind.includes('@')); assert.ok(en.length > 200);
  for (const c of others) {
    const s = strings(c); for (const k of ['This chat:', 'Sent to the model: {0} tokens', 'Written by the model: {0} tokens', 'By model:', 'A model on this PC: nothing to pay.', '{0} model calls', '1 model call']) assert.ok(s[k] && s[k] !== k, `${c}: ${k}`);
    assert.doesNotMatch(inLang(c, () => spendLine({ state: 'warn', chat: { cap: 1, spent: 0.5 }, daily: { cap: 2, spent: 1 } }, t)), /\b(?:of|this chat|today|warning)\b/, c);
  }
});

test('what the app says about notes is one language, not two', () => {
  const made = { kind: 'note', action: 'created', title: 'Roses', vaultName: 'Garden', rel: 'Plants/Roses.md', tags: ['flower'], links: ['Soil'] };
  assert.match(noteReply(made), /^Saved \*\*Roses\*\* in your vault \*\*Garden\*\*, in `Plants`, tagged `#flower`, linked to \*\*Soil\*\*\./, 'English as it was');
  for (const c of others) {
    inLang(c, () => {
      for (const st of [made, { ...made, action: 'appended', heading: 'Water', words: 3 }, { ...made, action: 'linked', other: 'Soil.md', changed: [1], both: true }, { kind: 'note-search', vaultName: 'Garden', query: 'x', total: 2, hits: [{ name: 'A', rel: 'A.md' }] }, { kind: 'note-folders', vaultName: 'Garden', total: 1, folders: [{ rel: '', count: 1 }] }]) {
        const out = noteReply(st, tIn(c)); assert.doesNotMatch(out, /\b(?:in your vault|tagged|linked to|above|showing|has|note:|top level)\b|\{\d\}/, `${c}: ${out}`);
      }
      assert.doesNotMatch(tr('C:/x (Click to collapse. Drag to reorder.)'), /Click|Drag/, c);
    });
  }
});

test('a saved file has its title\'s name, in any language', () => {
  assert.deepEqual(['売上レポート', 'Идеи', 'Idées été', '주간 보고', '周报', 'Plan_2'].map((x) => fileTitle(x)), ['売上レポート', 'Идеи', 'Idées été', '주간 보고', '周报', 'Plan_2']);
  assert.equal(fileTitle('a/b\\c: "d" <e> | f? *g*'), 'a b c d e f g'); assert.equal(fileTitle('...'), 'file'); assert.equal(fileTitle('', 'chat'), 'chat'); assert.equal(fileTitle(' .hidden. '), 'hidden');
  assert.equal(fileTitle('CON'), '_CON'); assert.equal(fileTitle('nul.txt'), '_nul.txt'); assert.equal(fileTitle('x\u202egpj.exe'), 'xgpj.exe', 'nothing that turns a name around'); assert.equal([...fileTitle('🎉'.repeat(200))].length, 80);
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8'); assert.equal((app.match(/fileTitle\(/g) || []).length, 3, 'a chat, an artifact and a reply');
});

test('chess moves show a small piece, and a copied game keeps the letters', () => {
  assert.deepEqual(['Nf3', 'e4', 'Qxd5+', 'O-O', 'O-O-O', 'exd8=Q#', 'Rad1', 'N1f3', 'Bb5', 'bxc3', 'Kxe2'].map(figures), ['♞f3', 'e4', '♛xd5+', 'O-O', 'O-O-O', 'exd8=♛#', '♜ad1', '♞1f3', '♝b5', 'bxc3', '♚xe2']);
  const view = fs.readFileSync(path.join(ROOT, 'public', 'chessview.js'), 'utf8'); assert.equal((view.match(/figures\(/g) || []).length, 4);
  const rules = fs.readFileSync(path.join(ROOT, 'public', 'chess', 'game.js'), 'utf8'); assert.doesNotMatch(rules, /figures/, 'the PGN and what the model reads'); assert.ok(replay);
});

// 2026-12-25: a dev server and a side program were "Führt Aus" and "Выполняю" ("I am carrying out"): "Running" is what the AI is doing ("Running
// npm test"), and so is "Waiting" ("Waiting for your answer"). A thing that runs or waits has its own word, said with tl('running').
test('a thing that runs is not said to be doing something: its state has its own word', () => {
  const own = strings('ru'); assert.notEqual(own.running, own.Running.toLowerCase()); assert.notEqual(own.waiting, own.Waiting.toLowerCase());
  const DOING = /return (?:\[|l \? \[)|(?:'\w+'|\w+): \['|case '/; const wrong = [];
  for (const f of [...fs.readdirSync(path.join(ROOT, 'public')).filter((x) => x.endsWith('.js')).map((x) => `public/${x}`), 'scripts/comedy-agent/ui/client.js']) fs.readFileSync(path.join(ROOT, f), 'utf8').split(/\r?\n/).forEach((l, i) => { if (/['`">](?:Running|Waiting)['`"<]/.test(l.replace(/\/\/ .*$/, '')) && !DOING.test(l)) wrong.push(`${f}:${i + 1} ${l.trim().slice(0, 120)}`); });
  assert.deepEqual(wrong, [], "use tl('running') or tl('waiting')");
});

// An English app on a system in another language: "Kam, 31 Des" stood between English words (2027-01-01).
test('English dates are in English words on every system, in the style of its country; what an AI reads is the same everywhere', () => {
  const d = new Date(2026, 11, 31, 18, 5); const at = (locale, hourCycle) => inLang('en', () => d.toLocaleString(dateLocale({ locale, hourCycle }), { dateStyle: 'medium', timeStyle: 'short' }));
  assert.match(at('id-ID', 'h23'), /^31 Dec 2026, 18[.:]05$/); assert.match(at('de-DE', 'h23'), /^31 Dec 2026, 18:05$/); assert.match(at('ko-KR', 'h12'), /^Dec 31, 2026, 6:05\sPM$/); assert.deepEqual(inLang('en', () => dateLocale({ locale: 'en-GB', hourCycle: 'h23' })), []); assert.equal(inLang('id', () => dateLocale({ locale: 'de-DE', hourCycle: 'h23' })), 'id');
  assert.equal(momentFor(d), 'Thu Dec 31 2026, 18:05'); assert.match(recallAnswer([{ title: 'A', updated: d.getTime(), snippet: 'x' }]), /\(Thu, Dec 31\)/); for (const f of ['public/app.js', 'cli.js', 'public/turnloop.js']) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /toLocale(?:Date|Time)?String\((?:\)|\[\]|undefined)/, f);
});
