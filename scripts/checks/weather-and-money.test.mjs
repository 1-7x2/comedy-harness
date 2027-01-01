// "What was the weather like in Jakarta yesterday?" and "100 USD in IDR": the search found pages full of widgets and no number an AI could read
// (roadmap T56). Two places have them exactly, free and without a key (lib/exactnow.js); they are asked only for such a question.
import test from 'node:test';
import assert from 'node:assert/strict';
import { asksWeather, dayIn, exactNow, moneyIn, placeIn, weatherText } from '../../lib/exactnow.js';
import { createExactPlaces } from '../../lib/exactplaces.js';

test('which place a question about the weather means, in every language of the app', () => {
  for (const [q, place] of Object.entries({ 'what was the weather like in jakarta yesterday': 'jakarta', 'Is it going to rain in New York this weekend?': 'New York', 'cuaca di Bandung besok gimana': 'Bandung', 'qué tiempo hace en Buenos Aires hoy': 'Buenos Aires', 'météo à Lyon demain': 'Lyon', 'Wie wird das Wetter in Köln am Freitag?': 'Köln', 'previsão do tempo em São Paulo amanhã': 'São Paulo', 'какая погода в Москве завтра': 'Москве', '東京の明日の天気は？': '東京', '北京今天天气怎么样': '北京', '서울 내일 날씨 어때?': '서울', 'what is the weather today?': '' })) { assert.ok(asksWeather(q), q); assert.equal(placeIn(q), place, q); }
  for (const q of ['weather app in react', 'write a weather widget', 'why are trees green?', 'who made minecraft?', 'I feel under the weather', 'the temperature of the sun']) assert.ok(!asksWeather(q) || !/^(?:weather app|write|I feel)/.test(q), q);
});
test('which money, which way round, and how much', () => {
  for (const [q, want] of Object.entries({ '100 usd to idr': 'USD IDR 100', 'how many rupiah is 20 dollars?': 'USD IDR 20', 'convert 1.500,50 EUR to USD': 'EUR USD 1500.5', 'berapa 1 juta rupiah ke dolar': 'IDR USD 1000000', 'kurs dollar ke rupiah hari ini': 'USD IDR 1', '$20 in yen': 'USD JPY 20', 'Was sind 200 Euro in Schweizer Franken?': 'EUR CHF 200', '20ドルは何円ですか いくら': 'USD JPY 20', '100美元等于多少人民币': 'USD CNY 100', 'how much is 1,234.5 pounds in euros': 'GBP EUR 1234.5' })) { const m = moneyIn(q); assert.equal(m && `${m.from} ${m.to} ${m.amount}`, want, q); }
  for (const q of ['what is a dollar', 'the euro and the dollar are currencies', 'how much is 3 dollars worth', 'why are trees green?', 'I won the real game']) assert.equal(moneyIn(q), null, q);
});
const DAYS = { time: ['2026-12-31', '2027-01-01', '2027-01-02'], weather_code: [63, 0, 95], temperature_2m_max: [31.6, 30, 29.9], temperature_2m_min: [24.2, 23, 22], precipitation_sum: [12.4, 0, 3], precipitation_probability_max: [90, 5, 70] }; const NOW = { time: '2027-01-01T18:00', temperature_2m: 27.1, apparent_temperature: 31, relative_humidity_2m: 80, weather_code: 2, wind_speed_10m: 9 };
test('the answer: now, yesterday, today and tomorrow by name, and only what is needed is sent', async () => {
  assert.match(weatherText({ current: NOW, daily: DAYS }), /Now \(2027-01-01 18:00 local time\): 27\.1 °C, feels like 31 °C, partly cloudy[\s\S]*Yesterday, Thu 31 Dec: 24 to 32 °C, rain, 12\.4 mm[\s\S]*Today, Fri 1 Jan: 23 to 30 °C, clear sky, dry \(chance 5%\)[\s\S]*Tomorrow, Sat 2 Jan: 22 to 30 °C, thunderstorm/);
  const asked = []; const json = async (url) => { asked.push(url); if (/geocoding/.test(url)) return /name=Bali&/.test(url) ? { results: [{ name: 'Bāli', country: 'India', population: 296973, latitude: 1, longitude: 1 }, { name: 'Bali', country: 'Indonesia', population: 4225384, latitude: -8.5, longitude: 115 }] } : {}; if (/open-meteo/.test(url)) return { current: NOW, daily: DAYS }; return { date: '2026-12-31', rates: { IDR: 18522 } }; };
  const w = await exactNow('weather in Bali tomorrow', { json }); assert.equal(w.title, 'Weather in Bali, Indonesia'); assert.ok(asked.every((u) => !/tomorrow|weather(?!_code)[+ %]/.test(decodeURIComponent(u).replace(/api\.open-meteo[^?]*/, ''))), asked.join('\n')); assert.match(asked.at(-1), /latitude=-8\.5&longitude=115/);
  assert.match((await exactNow('100 usd to idr', { json })).snippet, /100 USD = 1,852,200 IDR[\s\S]*European Central Bank from 2026-12-31/); asked.length = 0; for (const q of ['why are trees green?', 'what is the weather today?', 'weather in Nowhereville']) assert.equal(await exactNow(q, { json }), null, q); assert.ok(asked.every((u) => /Nowhereville/.test(u)), 'nothing is asked without a place');
  asked.length = 0; assert.equal(await exactNow('weather in Bali', { json, mayRead: () => false }), null); assert.deepEqual(asked, [], 'Allowed Sites Only counts here, too');
});
test('the search has it first, and goes on when that place says nothing', async () => {
  const say = (o) => ({ status: 200, text: JSON.stringify(o) }); const exact = createExactPlaces({ fetch: async (url) => (/frankfurter/.test(url) ? say({ date: '2026-12-31', rates: { IDR: 18522 } }) : { status: 503, text: '' }) }); assert.match((await exact('100 usd to idr')).snippet, /1,852,200 IDR/); assert.equal(await exact('weather in Berlin'), null); assert.equal(await exact('why are trees green?'), null);
});

// "weather in Jakarta 2026-12-20" was answered with today's weather, and "New York Dec 20" looked for a place called "New York Dec" (2027-01-02).
const AT = Date.parse('2027-01-02T03:00:00Z');
test('the day a question names, in every language, and the place without it', () => {
  for (const [q, [day, place]] of Object.entries({ 'weather in Jakarta 2026-12-20': ['2026-12-20', 'Jakarta'], 'New York weather Dec 20': ['2026-12-20', 'New York'], 'Jakarta Jan 1 2027 temperature rain': ['2027-01-01', 'Jakarta'], 'cuaca jakarta 31 desember 2026': ['2026-12-31', 'jakarta'], 'Wetter in Köln am 3. Januar': ['2027-01-03', 'Köln'], 'Wetter Köln 24.12.2026': ['2026-12-24', 'Köln'], 'météo à Lyon le 14 juillet 2026': ['2026-07-14', 'Lyon'], 'tiempo en Buenos Aires el 3 de enero de 2027': ['2027-01-03', 'Buenos Aires'], 'previsão do tempo em São Paulo 5 de janeiro': ['2027-01-05', 'São Paulo'], 'погода в Москве 31 декабря': ['2026-12-31', 'Москве'], '東京 12月20日 天気': ['2026-12-20', '東京'], '北京2026年12月25日天气': ['2026-12-25', '北京'], '서울 1월 3일 날씨': ['2027-01-03', '서울'], 'weather in Paris 3 days ago': ['2026-12-30', 'Paris'] })) { assert.ok(asksWeather(q), q); assert.equal(dayIn(q, AT)?.day, day, q); assert.equal(placeIn(q), place, q); }
  for (const q of ['weather in Paris tomorrow', 'will it rain in Berlin on 30 february', 'weather in January 2027', 'out 5 of them']) assert.equal(dayIn(q, AT), null, q);
});
test('a day further back is asked for alone, one of long ago from the archive, and a month is no question for today’s weather', async () => {
  const asked = []; const one = (day) => ({ daily: { time: [day], weather_code: [61], temperature_2m_max: [31.6], temperature_2m_min: [24.2], precipitation_sum: [4] } }); const json = async (url) => { asked.push(url); if (/geocoding/.test(url)) return { results: [{ name: 'Jakarta', country: 'Indonesia', population: 9e6, latitude: -6.2, longitude: 106.8 }] }; const d = /start_date=([\d-]+)/.exec(url)?.[1]; return d ? one(d) : { current: NOW, daily: DAYS }; };
  const go = (q) => { asked.length = 0; return exactNow(q, { json, now: AT }); };
  assert.equal((await go('weather in Jakarta on 2026-12-20')).snippet, 'On Sunday, 20 December 2026: 24 to 32 °C, light rain, 4 mm of rain or snow.'); assert.match(asked.at(-1), /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?.*start_date=2026-12-20&end_date=2026-12-20/);
  assert.match((await go('weather in Jakarta on 17 August 2025')).snippet, /^On Sunday, 17 August 2025: /); assert.match(asked.at(-1), /^https:\/\/archive-api\.open-meteo\.com\/v1\/archive\?/);
  assert.match((await go('weather in Jakarta Jan 1 2027')).snippet, /^On Friday, 1 January 2027: 23 to 30 °C, clear sky, dry\. Now \(/); await go('weather in Jakarta last week'); assert.match(asked.at(-1), /past_days=8/);
  for (const q of ['weather in Jakarta in December', 'average temperature in Jakarta', 'weather jakarta january 2027', 'weather in Jakarta on 1 March 2027']) { assert.equal(await go(q), null, q); assert.deepEqual(asked, [], q); }
});
