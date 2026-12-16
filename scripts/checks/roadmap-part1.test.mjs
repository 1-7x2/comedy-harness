// The gaps roadmap of 2026-12-16, part 1 and item 89: wrong answers and lost work. Numbers read and written the way each
// language does (public/numbers.js, public/calclang.js), sums that never go to the web, artifacts and memories in every
// alphabet, one entry per paired phone, wide letters in the terminal, and the rules of the pop-ups, deletes and resets.
// Run: node --test scripts/checks/roadmap-part1.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readNumbers, writeNumbers, allNumbers, numberReadings } from '../../public/numbers.js';
import { solveAll, wrongArithmetic, readAsNote, calculateEach, findExpressions } from '../../public/calc.js';
import { showCalc, mathLang, CALC_LANGS } from '../../public/calclang.js';
import { brainNote, brainFix } from '../../public/plugins/bigbrain.js';
import { needsFacts, sumOnly } from '../../public/textrules.js';
import { searchFirstQuery } from '../../public/turnloop.js';
import { reactTools } from '../../public/react.js';
import { studioCard, studioReply } from '../../public/studio.js';
import { asksEachTime } from '../../public/approval.js';
import { rankMemoriesBM25, memSimilar, projectSlug, topicForMemory } from '../../public/memory.js';
import { artifactSlug, isArtifactSlug } from '../../lib/artifactkit.js';
import { createPhoneBridge, phoneKind } from '../../lib/phone.js';
import { studioTools } from '../../lib/studio.js';
import { Term, charWidth } from '../../public/term.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-part1-'));
const stops = [];
after(async () => { for (const s of stops) await s(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); });
const say = (q, app) => solveAll(q, { app }).map((r) => { const s = showCalc(r, r.lang); return `${s.input} = ${s.result}`; }).join(' | ').replace(/[\u00a0\u202f]/g, ' ');

test('1: numbers are read the way each language writes them', () => {
  assert.equal(say('1.500 + 2.000', 'id'), '1.500 + 2.000 = 3.500');
  assert.equal(say('1.500 + 2.000', 'de'), '1.500 + 2.000 = 3.500');
  assert.equal(say('1 500 + 2 000', 'fr'), '1 500 + 2 000 = 3 500');
  assert.equal(say('1,500 + 2,000', 'en'), '1500 + 2000 = 3,500');
  assert.equal(say('1,500 + 2,000', 'ja'), '1,500 + 2,000 = 3,500');
  assert.equal(say('3,5 * 2', 'es'), '3,5 × 2 = 7');
  assert.equal(say('12.500 / 8', 'es'), '12.500 ÷ 8 = 1562,5', 'Spanish writes four digits without a mark');
  assert.equal(say('Rp1.250.000 / 4', 'en'), '1250000 ÷ 4 = 312,500', 'rupiah are always written the Indonesian way');
  assert.equal(say('Rp1.500 + Rp2.000', 'id'), '1.500 + 2.000 = 3.500'); assert.equal(say('R$ 1.500 + R$ 250,50', 'pt'), '1.500 + 250,50 = 1.750,5');
  assert.equal(say('1.500.000 * 2', 'en'), '1500000 × 2 = 3,000,000', 'two points are never a decimal');
  assert.equal(say('0,125 * 8', 'id'), '0,125 × 8 = 1');
  const text = (t, lang) => readNumbers(t, { lang, app: lang }).text;
  assert.equal(text('am 12.05.2026, Version 1.2.3, 3,5,7', 'de'), 'am 12.05.2026, Version 1.2.3, 3,5,7', 'dates, versions and lists are left alone');
  assert.equal(text('Es kostet 1.234,56.', 'de'), 'Es kostet 1234.56.');
});

test('1: a number that could mean two things says how it was read', () => {
  const note = (q, app) => readAsNote(solveAll(q, { app }), app);
  assert.equal(note('1,500 + 2', 'id'), 'Read as: 1,500 → 1,5');
  assert.equal(note('1.500 + 2.000', 'en'), 'Read as: 1.500 → 1.5; 2.000 → 2');
  assert.equal(note('1.500 + 2.000', 'id'), '', 'nothing to say when it is the usual way');
  assert.equal(note('1.5 + 2.25', 'en'), '');
  assert.equal(say('berapa 1.500 + 2.000', 'en'), '1.500 + 2.000 = 3.500', 'an Indonesian question in an English app');
  assert.match(note('berapa 1.500 + 2.000', 'en'), /1\.500 → 1500/);
});

test('1: simple words around a sum, in every language of the app', () => {
  for (const [app, q, want] of [
    ['id', '15% dari 240', '15% × 240 = 36'], ['id', '5 km ke mil', /^5 kilometer = 3,10685596119 mil$/], ['id', 'berapa detik dalam 3 minggu?', '3 minggu = 1.814.400 detik'], ['id', 'Harga 350.000 diskon 20% jadi berapa?', '350.000 − 20% = 280.000'], ['id', '25rb x 3', '25.000 × 3 = 75.000'], ['id', 'akar dari 1764', '√1.764 = 42'],
    ['es', '¿cuánto es 15% de 240?', '15% × 240 = 36'], ['es', '12 por 12', '12 × 12 = 144'], ['pt', 'raiz quadrada de 1764', '√1.764 = 42'], ['pt', '5 km em milhas', /milhas$/],
    ['fr', 'combien font 12 fois 12 ?', '12 × 12 = 144'], ['fr', 'racine carrée de 1764', '√1 764 = 42'], ['de', '5 km in Meilen', /^5 Kilometer = 3,10685596119 Meilen$/], ['de', 'was ist 100 geteilt durch 8?', '100 ÷ 8 = 12,5'],
    ['ru', 'сколько будет 15% от 240?', '15% × 240 = 36'], ['ru', '5 км в мили', /^5 километров = 3,10685596119/], ['zh-CN', '240的15%是多少？', '15% × 240 = 36'], ['zh-CN', '350打8折', '350 × 0.8 = 280'],
    ['ja', '3万円の20%引き', '30,000 − 20% = 24,000'], ['ja', '12かける12は？', '12 × 12 = 144'], ['ko', '240의 15%는 얼마?', '15% × 240 = 36'], ['ko', '3주는 몇 초', /1,814,400초$/],
    ['en', '5 km to miles', '5 kilometers to miles = 3.10685596119 miles'],
  ]) { const got = say(q, app); if (want instanceof RegExp) assert.match(got, want, q); else assert.equal(got, want, q); }
  assert.equal(CALC_LANGS.length, 10);
});

test('1: more than a sum is left to the model', () => {
  for (const [app, q] of [['id', 'berapa 15% dari 240 dan kenapa itu penting?'], ['id', 'baca halaman 10-12 ya'], ['id', 'ada 3 apel'], ['de', 'Seite 3-5 lesen'], ['es', 'tengo 2 gatos y 3 perros'], ['ja', '第3章を読んで'], ['en', 'chapter 3 to 5 please'], ['id', 'jam 10.30 besok']]) assert.equal(say(q, app), '', q);
  assert.deepEqual(solveAll('A shirt costs $47.90 and is 35% off. With 11% tax on top, what do I pay?'), [], '"11% = 11%" is no sum');
  assert.equal(mathLang('raiz quadrada de 1764', 'en'), 'pt');
  assert.equal(mathLang('15 + 3', 'ru'), 'ru');
});

test('1: Big Brain reads a reply\'s numbers in any style', () => {
  for (const app of ['en', 'id']) {
    assert.deepEqual(wrongArithmetic('Jadi 2.500 + 500 = 3.000', { app }), [], app);
    assert.deepEqual(wrongArithmetic('1.500.000 + 250.000 = 1.750.000', { app }), [], app);
    assert.deepEqual(wrongArithmetic('12,5 * 4 = 50 und 2,500 + 500 = 3,000', { app }), [], app);
  }
  assert.deepEqual(wrongArithmetic('12,5 * 4 = 51', { app: 'de' }), [{ input: '12,5 × 4', result: '50', said: '51' }]);
  assert.equal(brainFix('1425 x 5 berapa?', 'Hasilnya 7.125.'), 'Hasilnya 7.125.');
  assert.match(brainFix('1425 x 5 berapa?', 'Hasilnya 7.225.'), /7\.125/);
  assert.match(brainNote('berapa 15% dari 240?'), /15% × 240 = 36/);
  assert.deepEqual(findExpressions('is 1425 x 5 more than 7000?').map((r) => r.result), ['7,125']);
  assert.deepEqual(numberReadings('3.500').sort((a, b) => a - b), [3.5, 3500]);
  assert.ok(allNumbers('totalnya Rp312.187,50').includes(312187.5));
  assert.equal(writeNumbers('max(1, 2) = 1,234.5', 'de'), 'max(1, 2) = 1.234,5');
});

test('2: the coin\'s sides are pictures with words, no English letters', () => {
  const html = studioCard({ kind: 'coin', flips: ['Heads', 'Tails', 'Heads'], heads: 2, tails: 1, outcome: 'Heads' });
  assert.match(html, /#i-coin-heads/); assert.match(html, /#i-coin-tails/); assert.match(html, /<small>Heads<\/small>/);
  assert.doesNotMatch(html, />\s*[HT]\s*</); assert.doesNotMatch(html, /\d (?:heads|tails)/);
  for (const id of ['i-coin-heads', 'i-coin-tails']) assert.ok(read('public/index.html').includes(`id="${id}"`), id);
  assert.doesNotMatch(studioCard({ kind: 'dice', rolls: [17], dropped: [], sides: 20, total: 17, expression: '1d20', min: 1, max: 20, modifier: 0 }), /total<|>total/, 'one die has no total');
  assert.ok(studioCard({ kind: 'coin', flips: Array(30).fill('Tails'), heads: 0, tails: 30, outcome: 'Tails' }).split('<small>').length === 1, 'many coins: the totals say it');
});

test('89: a sum never goes to the web; a missing number still does', () => {
  for (const q of ['how much is 250 USD with 11% tax?', 'berapa harga 3 baju @ Rp85.000?', 'how much is 3 nights at 120 EUR plus 10% service?', 'how old is someone born in 1987 in 2026?', 'cuánto es 250 USD con 21% de IVA?', 'split $87.50 between 4 people with a 10% tip']) {
    assert.equal(sumOnly(q), true, q);
    for (const hasSearchTool of [true, false]) assert.equal(searchFirstQuery({ typed: q, hasSearchTool }), '', q);
  }
  for (const q of ['how much is 100 USD in IDR?', 'berapa harga iPhone 17 ditambah pajak 11%?', 'how much does 2 kg of gold cost with 11% tax?', 'what is the exchange rate today, 100 USD x 3?', 'who won the 2022 World Cup?', 'how much is an RTX 4090 with 11% tax and 10% off?']) { assert.equal(sumOnly(q), false, q); assert.notEqual(searchFirstQuery({ typed: q }), '', q); }
  assert.equal(needsFacts('Name 5 Silksong characters'), true);
});

test('89: every model has the calculator at hand, and it takes several sums at once', () => {
  const app = read('public/app.js'); const cli = read('cli.js');
  assert.match(app, /const CORE_TOOLS = new Set\(\[[^\]]*'calculate'/); assert.match(cli, /const CLI_CORE = new Set\(\[[^\]]*'calculate'/);
  assert.match(app, /model\.provider === 'ollama'\) names = names\.filter\(\(n\) => [^\n]*n === 'calculate'/, 'local models keep it');
  assert.ok(reactTools('agent').includes('calculate'), 'and models without tool calling');
  for (const src of [app, cli]) assert.match(src, /CALC_RULE_LEAN/);
  assert.deepEqual(calculateEach('250 * 1.11\n3 * 85000; 2 + 2').map((r) => r.result), ['277.5', '255,000', '4']);
  const t = studioTools({ resolveIn: (w, p) => path.join(w, p) });
  const many = t.calculate({ expression: '250 * 1.11\nnonsense here\n3 * 85000' });
  assert.match(many.text, /250 × 1\.11 = 277\.5\nnonsense here: could not calculate/); assert.equal(many.meta.studio.more.length, 2);
  assert.match(studioCard(many.meta.studio), /calc-line/); assert.match(studioReply(many.meta.studio), /\*\*277\.5\*\*/);
  assert.equal(t.calculate({ expression: '17 * 23' }).meta.studio.result, '391');
  assert.throws(() => t.calculate({ expression: 'hello' }));
});

test('4: artifacts and memories keep their own name in every alphabet', () => {
  assert.equal(artifactSlug('売上レポート'), '売上レポート'); assert.equal(artifactSlug('Отчёт за май'), 'отчёт-за-май'); assert.equal(artifactSlug('Sales Report!'), 'sales-report');
  assert.notEqual(artifactSlug('🎉'), artifactSlug('🚀')); assert.match(artifactSlug('🎉'), /^artifact-[0-9a-f]{8}$/);
  assert.equal(artifactSlug('NUL'), 'nul-artifact', 'a name Windows keeps for itself');
  for (const t of ['売上レポート', 'Отчёт', '🎉', 'x'.repeat(200), '각 나라', 'हिन्दी रिपोर्ट']) assert.ok(isArtifactSlug(artifactSlug(t)), t);
  for (const bad of ['../x', 'a/b', 'a\\b', 'a.b', '']) assert.equal(isArtifactSlug(bad), false, bad);
});

test('17: memories are found in Chinese, Japanese and Korean, and every project has its own group', () => {
  const mem = (text, i) => ({ id: `m${i}`, text, category: 'note', created: i + 1 });
  const find = (list, q) => rankMemoriesBM25(list.map(mem), q, { coreLimit: 0, topK: 1 }).retrieved[0]?.text;
  assert.equal(find(['東京に住んでいます', '猫を二匹飼っています', '毎朝コーヒーを飲みます'], '東京でおすすめの店は？'), '東京に住んでいます');
  assert.equal(find(['他在北京工作', '喜欢喝咖啡', '有两只猫'], '推荐一家咖啡店'), '喜欢喝咖啡');
  assert.equal(find(['고양이를 두 마리 키웁니다', '서울에서 일합니다'], '고양이 사료 추천해줘'), '고양이를 두 마리 키웁니다');
  assert.equal(find(['Prefers short replies', 'Uses Ubuntu'], 'which ubuntu version?'), 'Uses Ubuntu', 'English as before');
  assert.ok(memSimilar('東京に住んでいます', '東京に住んでいます。') >= 0.75);
  assert.ok(memSimilar('東京に住んでいます', '猫を二匹飼っています') < 0.75);
  assert.equal(projectSlug('C:\\work\\売上ツール'), '売上ツール'); assert.notEqual(projectSlug('/home/a/Проект'), projectSlug('/home/a/Сайт'));
  assert.equal(topicForMemory({ text: 'x', project: 'C:\\work\\売上ツール', topic: 'project/general' }), 'project/売上ツール', 'one saved under "general" before moves to its own');
});

test('16: one entry per phone, a readable name, rename, and Forget on both sides', async () => {
  const chrome = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
  const samsung = chrome.replace('Chrome/', 'SamsungBrowser/28.0 Chrome/');
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  assert.deepEqual([phoneKind(chrome).name, phoneKind(samsung).name, phoneKind(iphone).name], ['Android phone', 'Samsung phone', 'iPhone']);
  assert.equal(phoneKind('Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A) AppleWebKit/537.36 Mobile Safari/537.36').name, 'Samsung SM-A546E');
  assert.equal(phoneKind('Mozilla/5.0 (Linux; Android 11; en-US; SM-A546F Build/T123; wv) AppleWebKit/537.36 Mobile').name, 'Samsung SM-A546F', 'a language before the model, its build after it');
  assert.equal(phoneKind('node', 'Linux armv81').kind, '');
  let t = Date.now(); const clock = () => t;
  const make = () => createPhoneBridge({ dataDir: tmp, addresses: () => [{ ip: '127.0.0.1', rank: 0 }], now: clock });
  const PORT = 48910; // (start takes the next free one when it is busy)
  let phone = make(); await phone.start(PORT, '127.0.0.1'); stops.push(() => phone.stop());
  const pair = async (ua, name = '') => (await fetch(`http://127.0.0.1:${phone.port}/p/pair`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': ua }, body: JSON.stringify({ code: phone.newPairing().pairing.code, name, platform: 'Linux armv81' }) })).json();
  const asks = (tok, ua) => fetch(`http://127.0.0.1:${phone.port}/p/asks`, { headers: { 'x-comedy-phone': tok, 'user-agent': ua } }).then((r) => r.status);
  const one = await pair(chrome); const again = await pair(samsung); const other = await pair(iphone);
  assert.deepEqual(phone.status().devices.map((d) => d.name), ['Android phone', 'iPhone'], 'the same phone from another browser stays one entry');
  assert.equal(await asks(one.token, chrome), 200); assert.equal(await asks(again.token, samsung), 200);
  const id = phone.status().devices[0].id;
  assert.equal(phone.renameDevice(id, '  My <b>Galaxy</b> ').devices[0].name, 'My bGalaxyb');
  assert.equal(phone.renameDevice(id, '   ').devices[0].name, 'My bGalaxyb', 'an empty name changes nothing');
  t += 3 * 3600 * 1000; await asks(one.token, chrome); const seen = phone.status().devices[0].lastSeen; await phone.stop();
  phone = make(); assert.equal(phone.status().devices[0].lastSeen, seen, 'last seen survives a restart'); assert.equal(phone.status().devices[0].name, 'My bGalaxyb');
  await phone.start(PORT + 20, '127.0.0.1'); // another port: fetch would reuse its connection to the bridge that just stopped
  assert.equal((await fetch(`http://127.0.0.1:${phone.port}/p/forget`, { method: 'POST', headers: { 'x-comedy-phone': other.token, 'user-agent': iphone }, body: '{}' })).status, 200);
  assert.deepEqual(phone.status().devices.map((d) => d.id), [id], 'gone from the PC too');
  assert.equal(await asks(other.token, iphone), 401);
});

// A terminal without a page: only its cells.
const term = (cols = 10, rows = 3) => { const t = Object.create(Term.prototype); Object.assign(t, { cols, rows, back: [], maxBack: 50, st: { fg: null, bg: null, b: false, d: false, i: false, u: false, inv: false }, state: 0, buf: '', schedule() {}, onInput() {} }); t.reset(); return t; };
const line = (t, y = 0) => t.lines[y].map((c) => c.ch).join('').trimEnd();
test('18: Chinese, Japanese and Korean letters take two columns in the terminal', () => {
  assert.deepEqual(['a', 'é', '漢', 'カ', '한', '🎉', 'ｱ', '─', '\u0301', '\u200d'].map(charWidth), [1, 1, 2, 2, 2, 2, 1, 1, 0, 0]);
  const t = term(); t.write('漢字ab'); assert.equal(t.x, 6); assert.equal(line(t), '漢字ab');
  t.write('\x1b[1;3H'); t.write('X'); assert.equal(line(t), '漢X ab', 'half of a letter written over: the other half goes'); assert.equal(t.x, 3);
  const w = term(5); w.write('abcd漢'); assert.equal(line(w), 'abcd'); assert.equal(line(w, 1), '漢', 'no room for both halves: the next line'); assert.equal(w.x, 2);
  const e = term(6); e.write('漢字漢'); assert.equal(e.wrapNext, true); e.write('x'); assert.equal(line(e, 1), 'x');
  const k = term(); k.write('漢字'); k.write('\x1b[1;2H\x1b[K'); assert.equal(line(k), '', 'erasing from the second half takes the letter');
  const a = term(); a.write('e\u0301x'); assert.equal(a.x, 2); assert.equal(a.lines[0][0].ch, 'e\u0301');
});

test('11: "Always allow" only where it works', () => {
  for (const p of ['ask', 'reads', 'workspace', 'sandbox', 'auto']) for (const n of ['screen_capture', 'user_browser']) assert.equal(asksEachTime(n, p), true, `${n} ${p}`);
  assert.equal(asksEachTime('user_browser', 'all'), false); assert.equal(asksEachTime('run_command', 'reads'), false);
  assert.match(read('public/app.js'), /asksEachTime\(tc\.name, permOf\(s\)\) \? '' : `<button class="btn small" data-approve="always">/);
});

test('3, 7, 8, 9, 10, 12 to 15, 19: the rules in the page and the server', () => {
  const app = read('public/app.js'); const server = read('server.js');
  assert.doesNotMatch(app, /text\.startsWith\('\/'\) && !boxAtts\.length/, '3: a command with a file attached runs');
  // 15: Reset puts back everything the General page saves, except your name
  const saves = app.slice(app.indexOf("if (tab === 'general') Object.assign(patch, {")).split('\n')[0];
  const keys = [...saves.matchAll(/([a-zA-Z]+): (?:\()?v\('s-/g)].map((m) => m[1]).filter((k) => k !== 'userName');
  const reset = /general: \[([^\]]+)\]/.exec(app)[1];
  assert.ok(keys.length >= 19, String(keys.length)); for (const k of keys) assert.ok(reset.includes(`'${k}'`), k); assert.ok(!reset.includes('userName'));
  // 12: every dialog can be closed; nothing sets the backdrop's click by hand without the question for unsaved text
  assert.match(app, /function openModal\(html, onMount, \{ onClose = null \} = \{\}\) \{[\s\S]{0,260}\$\('#modal-backdrop'\)\.onclick = onOutside/);
  assert.match(app, /const unsavedText = /);
  assert.match(app, /async function deleteWithUndo\(/); assert.equal((app.match(/deleteWithUndo\('(?:skills|memories)'/g) || []).length, 2);
  for (const [what, re] of [['MCP server', /\[data-mcp-del\][\s\S]{0,120}confirmDialog/], ['marketplace', /\[data-market-remove\][^\n]*confirmDialog/]]) assert.match(app, re, `8: deleting a ${what} asks`);
  assert.match(read('public/modelsources.js'), /leRemove\);\n[^\n]*confirmDialog/);
  assert.doesNotMatch(app.slice(app.indexOf("case '/learn':"), app.indexOf("case '/learn':") + 300), /reverse-engineer/, '10');
  assert.match(app, /!terminalsOpen\.size && !state\.auxPinned\)/, '13: any tab you opened stays');
  assert.match(read('public/browserpane.js'), /const COVERS = '[^']*\.crv-back[^']*#setup-overlay/, '14');
  assert.match(server, /const gone = automationFolderGone\(a\);\n\s+if \(gone\) \{/, '9: no folder, no run');
  assert.match(read('electron/desktop.js'), /quick\.setBounds\(quickPlace\(\)\)/, '19'); assert.match(server, /electronLanguageChanged/);
});

test('every new text is in all ten languages', () => {
  const texts = ['total', 'Read as: {0}', 'What you typed is not saved yet.', 'Close without saving', 'Keep writing', 'Deleted “{0}”', 'The folder is gone, so it does not run:', 'Pick a folder…', 'Android phone', 'arithmetic'];
  for (const l of ['zh-CN', 'es', 'pt', 'fr', 'ru', 'ja', 'de', 'ko', 'id']) { const { strings } = JSON.parse(read(`public/i18n/${l}.json`)); for (const t of texts) assert.ok(strings[t], `${l}: ${t}`); }
});
