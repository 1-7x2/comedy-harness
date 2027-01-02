// "Remind me at 5 pm to call mom" (remind_me, roadmap item T68): a text, a time, and then a notification, without any AI. What these checks
// hold on to: the words for a time in the app's ten languages, one ring and not two when the app and a terminal are both open, a missed one
// that still comes, and nothing that comes up in the past.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { noteCommand } from '../../lib/osnotify.js';
import { createReminders, remindAt } from '../../lib/reminders.js';
import { momentOf, oftenOf, saysAgain } from '../../lib/remindwhen.js';

const NOON = +new Date(2027, 0, 2, 12, 0); // a Saturday
const at = (...x) => +new Date(...x); const ms = (t, now = NOON) => momentOf(t, now).at;

test('a time as people say it', () => {
  const today = (h, m = 0) => at(2027, 0, 2, h, m); const tomorrow = (h, m = 0) => at(2027, 0, 3, h, m);
  for (const [said, want] of [['17:00', today(17)], ['5 pm', today(17)], ['at 5', today(17)], ['5:30pm', today(17, 30)], ['9:00', tomorrow(9)], ['tonight', today(20)], ['tonight at 8', today(20)], ['tomorrow', tomorrow(9)], ['tomorrow at 9', tomorrow(9)], ['tomorrow evening at 7', tomorrow(19)], ['noon', tomorrow(12)], ['in 20 minutes', NOON + 20 * 60e3], ['in 1 hour and 30 minutes', NOON + 90 * 60e3], ['in half an hour', NOON + 30 * 60e3], ['in 2 days', NOON + 2 * 864e5], ['in a month', at(2027, 1, 2, 12)], ['friday 15:00', at(2027, 0, 8, 15)], ['saturday 10:00', at(2027, 0, 9, 10)], ['saturday 15:00', today(15)], ['5 January 15:00', at(2027, 0, 5, 15)], ['Jan 5th at 3 pm', at(2027, 0, 5, 15)], ['1 January', at(2028, 0, 1, 9)], ['2027-01-31 08:30', at(2027, 0, 31, 8, 30)], ['2027-01-31', at(2027, 0, 31, 9)], ['5pm tomorrow', tomorrow(17)]]) assert.equal(ms(said), want, said);
  for (const said of ['', 'soon', 'banana', '25:00', '31 February', 'today 9:00', '2020-01-01 10:00', 'in 0 minutes', 'call mom at 5']) { const r = momentOf(said, NOON); assert.ok(r.error && !r.at, said); assert.match(r.error, /Say it like "17:00".*It is Sat Jan 02 2027 12:00 now/); }
});

test('in the app’s other nine languages, because a small model hands over what the user wrote', () => {
  const nine = at(2027, 0, 3, 9); const three = at(2027, 0, 4, 15); const twenty = NOON + 20 * 60e3;
  for (const [tomorrow, monday, soon] of [['morgen um 9 Uhr', 'am Montag um 15 Uhr', 'in 20 Minuten'], ['demain à 9h', 'lundi à 15h', 'dans 20 minutes'], ['mañana a las 9', 'el lunes a las 15:00', 'en 20 minutos'], ['amanhã às 9h', 'segunda-feira às 15:00', 'em 20 minutos'], ['besok jam 9', 'senin jam 15:00', 'dalam 20 menit'], ['завтра в 9', 'в понедельник в 15:00', 'через 20 минут'], ['明日9時', '月曜日15時', '20分後'], ['내일 9시', '월요일 15시', '20분 후'], ['明天9点', '星期一15点', '20分钟后']]) { assert.equal(ms(tomorrow), nine, tomorrow); assert.equal(ms(monday), three, monday); assert.equal(ms(soon), twenty, soon); }
  for (const said of ['mañana por la mañana', 'morgen früh']) assert.equal(ms(said), nine, said); for (const said of ['heute Abend um 8', 'ce soir à 8h', 'nanti malam jam 8', '今晚8点']) assert.equal(ms(said), at(2027, 0, 2, 20), said); for (const said of ['am 5. Januar um 15 Uhr', '5 janvier à 15h', '5 de enero a las 15:00', '5 января в 15:00', '1月5日15時', '1월 5일 15시']) assert.equal(ms(said), at(2027, 0, 5, 15), said);
});

test('again and again: every day, on weekdays, every Monday', () => {
  for (const [said, every, time] of [['every day at 9', 'daily', '09:00'], ['daily 8:15', 'daily', '08:15'], ['every evening', 'daily', '20:00']]) assert.deepEqual([remindAt({ when: said }, NOON).every, remindAt({ when: said }, NOON).time], [every, time], said);
  assert.equal(remindAt({ when: 'every monday 8:00' }, NOON).cron, '0 8 * * 1'); assert.equal(remindAt({ every: 'weekdays', when: '7:30' }, NOON).cron, '30 7 * * 1,2,3,4,5'); assert.equal(remindAt({ every: 'weekly', days: 'mon, thu', when: '17:30' }, NOON).cron, '30 17 * * 1,4'); assert.equal(remindAt({ every: 'every 30 minutes' }, NOON).every, '30'); assert.equal(remindAt({ every: 'once', when: '17:00' }, NOON).every, 'once');
  for (const a of [{ every: 'weekly', when: 'monday 8:00' }, { every: 'monday', when: 'Monday 08:00' }, { every: 'every monday', when: '8 am' }, { every: 'weekly', days: 'mon', when: 'at 8' }, { every: 'weekdays', when: 'Monday 8:00' }, { when: 'every monday 8:00' }, { every: 'monday', when: 'every monday at 8:00' }]) assert.equal(remindAt(a, NOON).cron, '0 8 * * 1', JSON.stringify(a)); assert.match(remindAt({ every: 'daily', when: 'banana' }, NOON).error, /no time of day/);
  assert.equal(oftenOf('17:00'), null); assert.match(remindAt({ every: 'blue moon' }, NOON).error, /blue moon/);
});

// One program: the app, or a terminal. They share the list (a file in real life) and the folder for the small files.
function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-remind-')); const w = { now: NOON, disk: [], rung: [], dir, waits: [] };
  w.program = (name, opts = {}) => { let list = structuredClone(w.disk); return createReminders({ list: () => list, save: async (l) => { list = l; w.disk = structuredClone(l); }, take: async () => { list = structuredClone(w.disk); }, newId: () => `r${w.disk.length + 1}`, ring: async (x) => { w.rung.push({ by: name, ...x }); }, claims: path.join(dir, 'running'), now: () => w.now, later: (fn, ms) => { const t = { fn, ms, unref() {} }; w.waits.push(t); if (ms === opts.slow) setTimeout(fn, 60); return t; }, ...opts }); };
  w.done = () => fs.rmSync(dir, { recursive: true, force: true }); return w;
}

test('it comes up once, at its time, and then it is done', async () => {
  const w = world(); const app = w.program('app'); const r = await app.remind_me({ text: '"call mom"', when: '5 pm' }, '', { sessionId: 'chat-1' }); assert.match(r.text, /Reminder set: "call mom", today at 17:00 \(Saturday,? 2 January 2027, in 5 h\)/); assert.match(r.text, /A notification comes up then/); assert.equal(w.disk[0].remind, true); assert.equal(w.disk[0].chat, 'chat-1');
  await app.check(); assert.equal(w.rung.length, 0, 'not before its time'); w.now = at(2027, 0, 2, 17, 0, 1); await app.check(); await app.check(); assert.deepEqual(w.rung.map((x) => [x.text, x.was, x.chat]), [['call mom', null, 'chat-1']]); assert.equal(w.disk[0].enabled, false); assert.match((await app.remind_me({ action: 'list' })).text, /"call mom".*done/);
  w.now += 6 * 864e5; await app.check(); assert.equal(w.disk.length, 1, 'it stays in the list for a week'); w.now += 2 * 864e5; await app.check(); assert.equal(w.disk.length, 0, 'and then it goes by itself'); w.done();
});

test('the app and a terminal are both open: one of them rings, and the app goes first', async () => {
  for (let i = 0; i < 5; i++) { const w = world(); const app = w.program('app'); await app.remind_me({ text: 'tea', when: 'in 5 minutes' }); const second = w.program('second app'); const term = w.program('terminal', { slow: 4000 }); w.now += 5 * 60e3; await Promise.all([term.check(), app.check(), second.check()]); await term.check(); assert.equal(w.rung.length, 1, 'never twice'); assert.notEqual(w.rung[0].by, 'terminal'); w.done(); }
  const w = world(); await w.program('app').remind_me({ text: 'tea', when: 'in 5 minutes' }); w.now += 5 * 60e3; await w.program('terminal', { slow: 4000 }).check(); assert.deepEqual(w.rung.map((x) => x.by), ['terminal'], 'with no app running, the terminal does it'); w.done();
});

test('one that was missed comes up at the next start, and says when it was for; a daily one comes up once, not once for every day', async () => {
  const w = world(); const app = w.program('app'); await app.remind_me({ text: 'call mom', when: '17:00' }); await app.remind_me({ text: 'pills', when: 'every day at 9' }); w.now = at(2027, 0, 6, 10); const next = w.program('app'); await next.check();
  assert.deepEqual(w.rung.map((x) => x.text).sort(), ['call mom', 'pills']); assert.equal(+w.rung.find((x) => x.text === 'call mom').was, at(2027, 0, 2, 17)); await next.check(); assert.equal(w.rung.length, 2); w.now = at(2027, 0, 7, 9, 0, 2); await next.check(); assert.equal(w.rung.length, 3, 'and the next morning again'); w.done();
});

// "remind me every monday at 8 to take out the trash" came as when "Monday at 8:00 AM" (qwen3.5:4b): it was set once, and the answer said "every Monday".
test('the user wants it again and again, and the model left that out: nothing is set, and it is told how', async () => {
  for (const t of ['remind me every monday at 8', 'remind me daily at 9', 'each morning', 'every 30 minutes', 'Erinnere mich jeden Montag um 8', 'Recuérdame cada lunes a las 8', 'tous les jours à 9h', 'toda segunda-feira às 8h', 'setiap hari jam 7', 'каждый день в 9', '毎週月曜日の8時に', '每天九点提醒我', '매주 월요일 8시에']) assert.ok(saysAgain(t), t); for (const t of ['remind me on monday at 8', 'remind me to call every customer tomorrow', 'Erinnere mich am Montag', 'toda a família', '']) assert.equal(saysAgain(t), '', t);
  const w = world(); const app = w.program('app'); const ctx = { turn: { asked: 'remind me every monday at 8 to take out the trash' } }; await assert.rejects(app.remind_me({ text: 'trash', when: 'Monday at 8:00 AM' }, '', ctx), /The user wrote "every monday", and this reminder would come up only once\. .*every monday 8:00.*Nothing was set/); assert.equal(w.disk.length, 0);
  await app.remind_me({ text: 'trash', when: 'every monday 8:00' }, '', ctx); assert.equal(w.disk[0].cron, '0 8 * * 1'); await app.remind_me({ text: 'bins', when: 'Monday 8:00', every: 'once' }, '', ctx); assert.equal(w.disk[1].every, 'once'); await app.remind_me({ text: 'call mom', when: '17:00' }, '', { turn: { asked: 'remind me at 5 to call mom' } }); assert.equal(w.disk.length, 3); w.done();
});

test('list, change, delete; the same one twice is kept once; mistakes say what to do', async () => {
  const w = world(); const app = w.program('app'); await app.remind_me({ text: 'call mom', when: '17:00' }); assert.match((await app.remind_me({ text: 'call mom', when: '5 pm' })).text, /there already/); await app.remind_me({ text: 'call the dentist', when: 'monday 9:00' }); assert.match((await app.remind_me({})).text, /^2 reminders:\n- "call mom": .*in 5 h/);
  assert.match((await app.remind_me({ action: 'change', id: 'dentist', when: 'tuesday 10:00' })).text, /Changed the reminder "call the dentist".*Tuesday/); assert.equal(Date.parse(w.disk[1].at), at(2027, 0, 5, 10)); const err = (a) => app.remind_me(a).then(() => assert.fail(), (e) => e.message);
  assert.match(await err({ action: 'delete', id: 'call' }), /fits 2 reminders/); assert.match(await err({ action: 'delete', id: 'plants' }), /no reminder "plants"/); assert.match(await err({ text: 'x', when: 'yesterday' }), /not a time I know/); assert.match(await err({ when: '17:00' }), /text is required/); assert.match(await err({ text: 'x' }), /when is required/); assert.match(await err({ action: 'explode' }), /not one of create, list/); assert.equal(w.disk.length, 2);
  assert.match((await app.remind_me({ action: 'delete', id: 'call mom' })).text, /Deleted/); assert.deepEqual(w.disk.map((x) => x.name), ['call the dentist']); w.now = at(2027, 0, 2, 17, 1); await app.check(); assert.equal(w.rung.length, 0, 'a deleted one stays quiet'); w.done();
});

test('a notification: the words go along as data, on each system its own way, and the desktop app has what the server asks it for', async () => {
  const evil = '"; rm -rf ~ $(whoami) `id` <b>&'; for (const [platform, file] of [['win32', /powershell/], ['darwin', /osascript/], ['linux', /notify-send/]]) { const c = noteCommand('Reminder', evil, { platform }); assert.match(c.file, file); if (platform === 'win32') { assert.ok(!Buffer.from(c.args.at(-1), 'base64').toString('utf16le').includes('whoami')); assert.equal(c.env.COMEDY_NOTE_BODY, evil); } else assert.ok(c.args.includes(evil), 'one argument of its own, never a part of the command'); }
  // electronNotify was called in five places of the server and never existed in electron/: none of those notifications ever showed (found 2027-01-02)
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const all = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(`${dir}/${e.name}`) : /\.(?:m?js|cjs)$/.test(e.name) ? [`${dir}/${e.name}`] : [])); const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const ours = ['server.js', ...all('lib')]; const given = new Set([...all('electron'), ...ours].flatMap((f) => [...read(f).matchAll(/global(?:This)?\.(electron\w+)\s*=(?!=)/g)].map((m) => m[1]))); const asked = new Set(ours.flatMap((f) => [...read(f).matchAll(/global(?:This)?\.(electron\w+)/g)].map((m) => m[1]))); assert.ok(asked.has('electronNotify') && asked.size > 3);
  assert.deepEqual([...asked].filter((n) => !given.has(n)), [], 'the server asks the desktop app for it, and nothing in electron/ sets it');
});
