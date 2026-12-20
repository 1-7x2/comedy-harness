// Checks for period words in recall (roadmap 96): public/recalldates.js turns "last Tuesday", "上周二", "Selasa lalu"…
// into a date range in the app's ten languages, with a fixed `now` (Wednesday 16 December 2026, local time), and
// takes the words out of the search. recallChats filters by the range, one project, one tag, or the archive; the
// /api/recall route takes the same parameters, and a period with no other words lists that period's chats.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseRecallDates, dateBound } from '../../public/recalldates.js';
import { recallChats } from '../../public/textrules.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-recalldates-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a server just stopped may still hold a file (Windows) */ } });

const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime(); // a Wednesday
const day = (m, d) => new Date(2026, m - 1, d).getTime();
const endOf = (m, d) => new Date(2026, m - 1, d + 1).getTime() - 1;

// [language, the words, from (month, day), to (month, day)] — the whole day, local time.
const CASES = [
  ['en', 'today', 12, 16, 12, 16],
  ['en', 'yesterday', 12, 15, 12, 15],
  ['en', 'the day before yesterday', 12, 14, 12, 14],
  ['en', 'this week', 12, 14, 12, 16],
  ['en', 'last week', 12, 7, 12, 13],
  ['en', 'this month', 12, 1, 12, 16],
  ['en', 'last month', 11, 1, 11, 30],
  ['en', '3 days ago', 12, 13, 12, 13],
  ['en', 'two weeks ago', 11, 30, 12, 6],
  ['en', 'a week ago', 12, 7, 12, 13],
  ['en', 'last Tuesday', 12, 15, 12, 15],
  ['en', 'last Wednesday', 12, 9, 12, 9],
  ['en', 'Tuesday', 12, 15, 12, 15],
  ['en', 'Wednesday', 12, 16, 12, 16],
  ['zh', '今天', 12, 16, 12, 16],
  ['zh', '昨天', 12, 15, 12, 15],
  ['zh', '前天', 12, 14, 12, 14],
  ['zh', '本周', 12, 14, 12, 16],
  ['zh', '这周', 12, 14, 12, 16],
  ['zh', '上周', 12, 7, 12, 13],
  ['zh', '本月', 12, 1, 12, 16],
  ['zh', '这个月', 12, 1, 12, 16],
  ['zh', '上个月', 11, 1, 11, 30],
  ['zh', '三天前', 12, 13, 12, 13],
  ['zh', '两周前', 11, 30, 12, 6],
  ['zh', '上周二', 12, 15, 12, 15],
  ['zh', '上星期二', 12, 15, 12, 15],
  ['zh', '上个礼拜天', 12, 13, 12, 13],
  ['zh', '星期二', 12, 15, 12, 15],
  ['es', 'hoy', 12, 16, 12, 16],
  ['es', 'ayer', 12, 15, 12, 15],
  ['es', 'anteayer', 12, 14, 12, 14],
  ['es', 'esta semana', 12, 14, 12, 16],
  ['es', 'la semana pasada', 12, 7, 12, 13],
  ['es', 'este mes', 12, 1, 12, 16],
  ['es', 'el mes pasado', 11, 1, 11, 30],
  ['es', 'hace 3 días', 12, 13, 12, 13],
  ['es', 'hace dos semanas', 11, 30, 12, 6],
  ['es', 'el martes pasado', 12, 15, 12, 15],
  ['es', 'martes', 12, 15, 12, 15],
  ['pt', 'hoje', 12, 16, 12, 16],
  ['pt', 'ontem', 12, 15, 12, 15],
  ['pt', 'anteontem', 12, 14, 12, 14],
  ['pt', 'esta semana', 12, 14, 12, 16],
  ['pt', 'semana passada', 12, 7, 12, 13],
  ['pt', 'este mês', 12, 1, 12, 16],
  ['pt', 'mês passado', 11, 1, 11, 30],
  ['pt', 'há 3 dias', 12, 13, 12, 13],
  ['pt', 'faz duas semanas', 11, 30, 12, 6],
  ['pt', '2 dias atrás', 12, 14, 12, 14],
  ['pt', 'na terça passada', 12, 15, 12, 15],
  ['pt', 'terça-feira', 12, 15, 12, 15],
  ['fr', "aujourd'hui", 12, 16, 12, 16],
  ['fr', 'hier', 12, 15, 12, 15],
  ['fr', 'avant-hier', 12, 14, 12, 14],
  ['fr', 'cette semaine', 12, 14, 12, 16],
  ['fr', 'la semaine dernière', 12, 7, 12, 13],
  ['fr', 'ce mois-ci', 12, 1, 12, 16],
  ['fr', 'le mois dernier', 11, 1, 11, 30],
  ['fr', 'il y a 3 jours', 12, 13, 12, 13],
  ['fr', 'il y a deux semaines', 11, 30, 12, 6],
  ['fr', 'mardi dernier', 12, 15, 12, 15],
  ['fr', 'mardi', 12, 15, 12, 15],
  ['ru', 'сегодня', 12, 16, 12, 16],
  ['ru', 'вчера', 12, 15, 12, 15],
  ['ru', 'позавчера', 12, 14, 12, 14],
  ['ru', 'на этой неделе', 12, 14, 12, 16],
  ['ru', 'на прошлой неделе', 12, 7, 12, 13],
  ['ru', 'в этом месяце', 12, 1, 12, 16],
  ['ru', 'в прошлом месяце', 11, 1, 11, 30],
  ['ru', '3 дня назад', 12, 13, 12, 13],
  ['ru', 'две недели назад', 11, 30, 12, 6],
  ['ru', 'неделю назад', 12, 7, 12, 13],
  ['ru', 'в прошлый вторник', 12, 15, 12, 15],
  ['ru', 'в прошлую пятницу', 12, 11, 12, 11],
  ['ru', 'вторник', 12, 15, 12, 15],
  ['ja', '今日', 12, 16, 12, 16],
  ['ja', '昨日', 12, 15, 12, 15],
  ['ja', '一昨日', 12, 14, 12, 14],
  ['ja', '今週', 12, 14, 12, 16],
  ['ja', '先週', 12, 7, 12, 13],
  ['ja', '今月', 12, 1, 12, 16],
  ['ja', '先月', 11, 1, 11, 30],
  ['ja', '3日前', 12, 13, 12, 13],
  ['ja', '二週間前', 11, 30, 12, 6],
  ['ja', '先週の火曜日', 12, 15, 12, 15],
  ['ja', '火曜日', 12, 15, 12, 15],
  ['de', 'heute', 12, 16, 12, 16],
  ['de', 'gestern', 12, 15, 12, 15],
  ['de', 'vorgestern', 12, 14, 12, 14],
  ['de', 'diese Woche', 12, 14, 12, 16],
  ['de', 'letzte Woche', 12, 7, 12, 13],
  ['de', 'diesen Monat', 12, 1, 12, 16],
  ['de', 'letzten Monat', 11, 1, 11, 30],
  ['de', 'vor 3 Tagen', 12, 13, 12, 13],
  ['de', 'vor zwei Wochen', 11, 30, 12, 6],
  ['de', 'letzten Dienstag', 12, 15, 12, 15],
  ['de', 'Dienstag', 12, 15, 12, 15],
  ['ko', '오늘', 12, 16, 12, 16],
  ['ko', '어제', 12, 15, 12, 15],
  ['ko', '그저께', 12, 14, 12, 14],
  ['ko', '이번 주', 12, 14, 12, 16],
  ['ko', '지난주', 12, 7, 12, 13],
  ['ko', '이번 달', 12, 1, 12, 16],
  ['ko', '지난달', 11, 1, 11, 30],
  ['ko', '3일 전', 12, 13, 12, 13],
  ['ko', '2주 전', 11, 30, 12, 6],
  ['ko', '이틀 전', 12, 14, 12, 14],
  ['ko', '지난 화요일', 12, 15, 12, 15],
  ['ko', '화요일', 12, 15, 12, 15],
  ['id', 'hari ini', 12, 16, 12, 16],
  ['id', 'kemarin', 12, 15, 12, 15],
  ['id', 'kemarin lusa', 12, 14, 12, 14],
  ['id', 'minggu ini', 12, 14, 12, 16],
  ['id', 'minggu lalu', 12, 7, 12, 13],
  ['id', 'bulan ini', 12, 1, 12, 16],
  ['id', 'bulan lalu', 11, 1, 11, 30],
  ['id', '3 hari yang lalu', 12, 13, 12, 13],
  ['id', 'dua minggu lalu', 11, 30, 12, 6],
  ['id', 'Selasa lalu', 12, 15, 12, 15],
  ['id', 'hari Selasa lalu', 12, 15, 12, 15],
  ['id', 'Selasa', 12, 15, 12, 15],
];

test('every language: the period words become the right date range (fixed now: Wednesday 16 December 2026)', () => {
  for (const [lang, text, fm, fd, tm, td] of CASES) {
    const r = parseRecallDates(text, { now: NOW });
    assert.equal(r.from, day(fm, fd), `${lang}: ${text} (from)`);
    assert.equal(r.to, endOf(tm, td), `${lang}: ${text} (to)`);
    assert.ok(r.matched.length, `${lang}: ${text} (matched)`);
  }
});

test('the period words leave the search words; a request without them is unchanged', () => {
  const r = parseRecallDates('the palette we picked last Tuesday', { now: NOW });
  assert.equal(r.rest, 'the palette we picked');
  assert.equal(r.from, day(12, 15));
  const on = parseRecallDates('what did we do on last Tuesday about the menu', { now: NOW });
  assert.equal(on.rest, 'what did we do about the menu');
  const zh = parseRecallDates('上周二的奶酪网站颜色', { now: NOW });
  assert.equal(zh.rest, '的奶酪网站颜色');
  assert.equal(zh.from, day(12, 15));
  const plain = parseRecallDates('the lua inventory script we made', { now: NOW });
  assert.equal(plain.from, null);
  assert.equal(plain.to, null);
  assert.equal(plain.rest, 'the lua inventory script we made');
  assert.deepEqual(plain.matched, []);
  // The earliest period in the text decides; every period phrase is taken out (a dangling "and" too).
  const two = parseRecallDates('yesterday and last Tuesday', { now: NOW });
  assert.equal(two.from, day(12, 15));
  assert.equal(two.rest, '');
});

test('explicit from/to: a date becomes the local day\'s start or end', () => {
  assert.equal(dateBound('2026-12-15'), day(12, 15));
  assert.equal(dateBound('2026-12-15', true), endOf(12, 15));
  assert.equal(dateBound(day(12, 15)), day(12, 15));
  assert.equal(dateBound(''), null);
  assert.equal(dateBound(null), null);
  assert.equal(dateBound('not a date'), null);
});

test('recallChats: the range, one project, one tag, the archive; a period alone lists its chats', () => {
  const mk = (id, updated, more = {}) => ({ id, title: `Chat ${id}`, updated, workspace: '', messages: [{ role: 'user', content: 'the cheese website colors', ts: updated }], ...more });
  const inRange = mk('in', day(12, 15));
  const outRange = mk('out', day(12, 10));
  const byMsg = { id: 'msg', title: 'By message', updated: day(12, 1), workspace: '', messages: [{ role: 'user', content: 'the cheese website colors', ts: day(12, 15) }] };
  const range = { from: day(12, 15), to: endOf(12, 15) };
  assert.deepEqual(recallChats([inRange, outRange, byMsg], 'cheese website colors', range).map((r) => r.id).sort(), ['in', 'msg']);
  // Only a period, no other words: the chats of that period, newest first.
  const listed = recallChats([outRange, inRange, byMsg], '', range);
  assert.deepEqual(listed.map((r) => r.id), ['in', 'msg']);
  assert.ok(listed.every((r) => r.latest));
  // One project: by folder, by its last part, or by project id.
  const here = mk('here', day(12, 15), { workspace: 'C:\\Work\\Cheese' });
  const there = mk('there', day(12, 15), { workspace: 'C:\\Other\\Garden' });
  assert.deepEqual(recallChats([here, there], 'cheese website colors', { project: 'c:/work/cheese' }).map((r) => r.id), ['here']);
  assert.deepEqual(recallChats([here, there], 'cheese website colors', { project: 'Cheese' }).map((r) => r.id), ['here']);
  const byId = mk('byid', day(12, 15), { projectId: 'p1' });
  assert.deepEqual(recallChats([byId, there], 'cheese website colors', { project: 'p1' }).map((r) => r.id), ['byid']);
  // One tag (capital letters do not matter).
  const tagged = mk('tagged', day(12, 15), { tags: ['Recipe', 'warm'] });
  assert.deepEqual(recallChats([tagged, inRange], 'cheese website colors', { tag: 'recipe' }).map((r) => r.id), ['tagged']);
  // The archive: true only archived, false only the rest, nothing said keeps both.
  const archived = mk('archived', day(12, 15), { archived: true });
  assert.deepEqual(recallChats([archived, inRange], 'cheese website colors', { archived: true }).map((r) => r.id), ['archived']);
  assert.deepEqual(recallChats([archived, inRange], 'cheese website colors', { archived: false }).map((r) => r.id), ['in']);
  assert.equal(recallChats([archived, inRange], 'cheese website colors').length, 2);
});

test('server: /api/recall takes the period words and the filters; a period alone lists its chats', { timeout: 90000 }, async () => {
  const port = 8300 + Math.floor(Math.random() * 100);
  const data = path.join(tmp, `srv-${port}`);
  const ws = path.join(tmp, 'cheese-project');
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  // The most recent Tuesday before today, wherever "today" is when this runs.
  const now = Date.now();
  const back = ((new Date(now).getDay() + 6) % 7 - 1 + 7) % 7 || 7;
  const tue = new Date(now); tue.setDate(tue.getDate() - back); tue.setHours(12, 0, 0, 0);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const put = (s) => fs.writeFileSync(path.join(data, 'sessions', `${s.id}.json`), JSON.stringify(s));
  put({ id: 'tuechat', title: 'Tuesday cheese', updated: tue.getTime(), workspace: ws, tags: ['recipe'], messages: [{ role: 'user', content: 'the zanzibar marmalade cheese website', ts: tue.getTime() }] });
  put({ id: 'nowchat', title: 'Today cheese', updated: now, workspace: ws, messages: [{ role: 'user', content: 'the zanzibar marmalade cheese website', ts: now }] });
  put({ id: 'archchat', title: 'Archived cheese', updated: tue.getTime(), workspace: path.join(tmp, 'other'), archived: true, messages: [{ role: 'user', content: 'the zanzibar marmalade cheese website', ts: tue.getTime() }] });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_OLLAMA_START: '1',
      COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ready = new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 30000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
  const recall = async (body) => (await fetch(`http://127.0.0.1:${port}/api/recall`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  try {
    await ready;
    // "last Tuesday" is a date filter, not a search word: only the Tuesday chats match (the archived one counts too).
    const words = await recall({ query: 'zanzibar last Tuesday' });
    assert.deepEqual(words.results.map((r) => r.id).sort(), ['archchat', 'tuechat']);
    // Explicit from/to do the same.
    const bounds = await recall({ query: 'zanzibar', from: iso(tue), to: iso(tue) });
    assert.deepEqual(bounds.results.map((r) => r.id).sort(), ['archchat', 'tuechat']);
    // Only a period: the chats of that day are listed.
    const period = await recall({ query: 'last Tuesday' });
    assert.deepEqual(period.results.map((r) => r.id).sort(), ['archchat', 'tuechat']);
    // One tag, the archive, one project.
    assert.deepEqual((await recall({ query: 'zanzibar', tag: 'recipe' })).results.map((r) => r.id), ['tuechat']);
    assert.deepEqual((await recall({ query: 'zanzibar', archived: true })).results.map((r) => r.id), ['archchat']);
    assert.deepEqual((await recall({ query: 'zanzibar', archived: false })).results.map((r) => r.id).sort(), ['nowchat', 'tuechat']);
    assert.deepEqual((await recall({ query: 'zanzibar', project: 'cheese-project' })).results.map((r) => r.id).sort(), ['nowchat', 'tuechat']);
  } finally { child.kill(); }
});

test('the app and the CLI pass the filters through (their search_chats definitions and handlers)', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const cli = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');
  for (const [src, marker] of [[app, 'search_chats: { description:'], [cli, "{ name: 'search_chats',"]]) {
    const i = src.indexOf(marker);
    assert.ok(i >= 0, 'the search_chats definition is there');
    const def = src.slice(i, src.indexOf('\n', i));
    for (const k of ['project', 'tag', 'archived', 'from', 'to']) assert.ok(def.includes(`${k}:`), `search_chats offers ${k}`);
  }
  assert.match(app, /project: a\.project, tag: a\.tag, archived: a\.archived, from: a\.from, to: a\.to/);
  assert.match(cli, /srv\.recallFromIndex\(String\(a\.query \|\| ''\)\.slice\(0, 500\), rec\?\.id, workspace, \{ project: a\.project, tag: a\.tag, archived: a\.archived, from: a\.from, to: a\.to \}\)/);
});
