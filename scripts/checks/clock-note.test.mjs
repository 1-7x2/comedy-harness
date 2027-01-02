// "What time is it?" (roadmap item T66): the AI had the date, never the time: "I cannot tell you the exact time right now" (gemma4:e4b,
// 2026-12-29). Now the time goes along when a message is about it, here and in another place, worked out without the internet, in all
// ten languages. Run: node --test scripts/checks/clock-note.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { asksClock, clockNote, onlyClock, placesIn, saidTime } from '../../public/clocknote.js';
import { dateNote, needsDate } from '../../public/datenote.js';
import { followUpSearch, searchFirstQuery } from '../../public/turnloop.js';

const NOW = new Date('2027-01-02T07:32:00Z'); const say = (q, now = NOW, zone = 'Asia/Jakarta') => clockNote(now, q, zone);

test('the question in ten languages, with a city or a country', () => {
  for (const [q, place] of [
    ['What time is it in Tokyo?', 'Tokyo it is 16:32'], ['time in the US', 'Los Angeles it is 23:32, Fri Jan 01'], ['Wie spät ist es in New York?', 'New York it is 02:32'], ['Wie viel Uhr ist es in der Schweiz?', 'Schweiz it is 08:32'], ['¿Qué hora es en Japón?', 'Japón it is 16:32'], ['que horas são no Brasil', 'Sao Paulo it is 04:32'],
    ['Quelle heure est-il aux États-Unis ?', 'Denver it is 00:32'], ['jam berapa sekarang di Bali', 'Bali it is 15:32'], ['今、ニューヨークは何時ですか', 'ニューヨーク it is 02:32'], ['现在东京几点', '东京 it is 16:32'], ['지금 런던은 몇 시야?', '런던 it is 07:32'], ['Который час в Москве?', 'Москве it is 10:32'], ['Сколько сейчас времени в Японии?', 'Японии it is 16:32'],
  ]) { assert.ok(needsDate(q, { chat: true }), q); assert.match(say(q), /^The time here is 14:32 \(Asia\/Jakarta, UTC\+7\)\./, q); assert.ok(say(q).includes(`In ${place}`), `${q}: ${say(q)}`); assert.ok(onlyClock(q), q); }
  for (const q of ['What time is it?', '¿Qué hora es?', 'Сколько времени?', 'Wie spät ist es?', 'Quelle heure est-il ?', 'Que horas são?', 'jam berapa sekarang', '今何時ですか', '几点了', '지금 몇 시예요?']) { assert.ok(needsDate(q, { chat: true }), q); assert.equal(say(q), 'The time here is 14:32 (Asia/Jakarta, UTC+7).', q); }
});

test('a time somebody names is worked out in both directions, over midnight, in summer and with half hours', () => {
  assert.match(say('If it is 3 pm in New York, what time is it here?'), /15:00 in New York is 03:00 the next day here, and 15:00 here is 03:00 in New York\./); assert.match(say('what time is 9am EST in my time'), /09:00 in New York \(EST\) is 21:00 here/); assert.match(say('What is 15:30 in London in Tokyo time?'), /15:30 in London is 00:30 the next day in Tokyo/);
  const summer = new Date('2026-07-10T07:32:00Z'); assert.match(say('what time is it in London?', summer), /In London it is 08:32, Fri Jul 10 \(UTC\+1\)/); assert.match(say('what time is it in New York?', summer), /03:32, Fri Jul 10 \(UTC-4\)/); assert.match(say('what time is it in India and in Nepal'), /India it is 13:02.*\(UTC\+5:30\).*Nepal it is 13:17.*\(UTC\+5:45\)/);
  assert.match(say('how long until midnight?'), /until 00:00 it is 9 hours and 28 minutes/); assert.match(say('wie lange noch bis 18 Uhr?'), /until 18:00 it is 3 hours and 28 minutes/); assert.match(say('сколько осталось до полуночи'), /9 hours and 28 minutes/); assert.match(say('how long until 6am'), /15 hours and 28 minutes/);
  for (const [t, is] of [['at 3', 180], ['3pm', 900], ['12 am', 0], ['12pm', 720], ['um 18 Uhr', 1080], ['15h30', 930], ['a las 7', 420], ['jam 7', 420], ['午後3時', 900], ['下午3点', 900], ['오후 3시', 900], ['25:00', null], ['3', null], ['1.5 litres', null], ['10:75', null], ['2027-01-02', null], ['version 3.12', 192], ['13 pm', null], ['$3', null]]) assert.equal(saidTime(t), is, t);
});

test('whoever doesn’t ask for the time gets none, and a word is no city', () => {
  for (const q of ['hi', 'I had a great time in Paris', 'this is the last time', 'what is the time complexity of quicksort?', 'Time in Python?', 'Tell me a joke about time', 'write a function that returns 12:30', 'Who made Hollow Knight?', 'x'.repeat(3000) + ' what time is it', '']) assert.equal(say(q), '', q);
  assert.deepEqual(placesIn('tell us what time I should wake up for the reunion at the center').map((p) => p.name), []); assert.equal(say('tell us what time it is'), 'The time here is 14:32 (Asia/Jakarta, UTC+7).'); assert.deepEqual(placesIn('Quelle heure est-il').map((p) => p.name), [], '"est" is no time zone'); assert.equal(onlyClock('What time does the supermarket open in Berlin?'), false); assert.equal(onlyClock('what is the weather at midnight in Rome'), false);
  for (const odd of ['what time is it in Atlantis?', 'what time is it in (((', 'what time is it \u0000', 'what time is it in ' + 'New York '.repeat(60)]) assert.match(say(odd), /^The time here is 14:32/, odd); assert.match(clockNote(NOW, 'what time is it?', 'No/Where'), /^The time here is \d\d:\d\d \(/);
});

test('it goes with the date, and nobody searches the web for it', () => {
  assert.equal(dateNote(new Date(2027, 0, 2), 'hi there'), "[From Comedy Harness, not typed by the user: today is Sat Jan 02 2027. It is only here for when the answer depends on the date. Otherwise don't mention it, and don't say you were told it.]");
  assert.match(dateNote(new Date(2027, 0, 2, 14, 5), 'What time is it?'), /^\[From Comedy Harness, not typed by the user: today is Sat Jan 02 2027\. The time here is 14:05 \([^)]+\)\. It is only here for when the answer depends on the date or the time\./); assert.equal(asksClock('what time is it'), true);
  for (const typed of ['What time is it in Tokyo?', 'current time in London', 'Wie spät ist es in New York?', 'how long until midnight?']) { assert.equal(searchFirstQuery({ typed, local: true }), '', typed); assert.equal(followUpSearch({ typed, prior: true }), false); } assert.notEqual(searchFirstQuery({ typed: 'What time does the Louvre open in Paris?', local: true }), '');
});
