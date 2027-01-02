// What time is it, here and in another place? Worked out on this device, without the internet, and sent with the date (public/datenote.js)
// when a message is about the time of day. Before, a model only had the date: "I cannot tell you the exact time right now" (gemma4:e4b,
// 2026-12-29), and a small one that looked it up on the web read a page from yesterday. What the sums need is in the device's own time
// zone list; the names of countries come from it in all ten languages (Intl.DisplayNames), those of cities where they differ stand here.

// ---------------------------------------------------------------- is it about the time of day?
const ASKS_CLOCK = new RegExp([
  "(?<!\\p{L})(?:what(?:['’]?s| is| was| will be)? (?:the )?(?:current |exact |local |right |correct )?time(?! of (?:year|the year)| (?:frame|limit|complexity|period|signature))|(?:current|local|exact) time|time (?:is it|now|right now|there|difference|zones?)|o['’]?clock|time ?zones?|how (?:many (?:hours|minutes)|much time|long) (?:is (?:it )?|are )?(?:left |there )?(?:until|till|before)|(?:too|so|this|how) late|late is it|hours? (?:ahead|behind)|midnight|noon)(?!\\p{L})",
  '(?<!\\p{L})(?:wie ?viel uhr|wie sp[aä]t|uhrzeit|zeitverschiebung|zeitzone|mitternacht|wie lange (?:ist es )?(?:noch )?bis)(?!\\p{L})|(?<!\\p{L})um wie ?viel uhr',
  '(?<!\\p{L})(?:quelle heure|heure (?:est|actuelle|locale|exacte|qu[’\']il)|d[eé]calage horaire|fuseau|minuit|combien de temps (?:avant|jusqu))(?!\\p{L})|(?<!\\p{L})l[’\']heure(?!\\p{L})',
  '(?<!\\p{L})(?:qu[eé] hora|hora (?:es|actual|local|exacta)|la hora|diferencia horaria|zona horaria|medianoche|cu[aá]nto (?:falta|queda) para)(?!\\p{L})',
  '(?<!\\p{L})(?:que horas?|horas? (?:s[aã]o|atual|local|certa)|fuso|meia[- ]noite|quanto (?:tempo )?falta para)(?!\\p{L})',
  '(?<!\\p{L})(?:(?:jam|pukul) berapa|jam (?:sekarang|segini)|waktu (?:sekarang|setempat|di)|zona waktu|selisih waktu|perbedaan waktu|tengah malam|berapa (?:lama|jam) lagi)(?!\\p{L})',
  'который час|сколько (?:сейчас )?времени|сколько время|котор(?:ом|ый) часу|часовой пояс|разниц\\p{L}* во времени|сколько (?:осталось )?до|пол(?:ноч|уноч)',
  '何時|なんじ|時差|時刻|現在時刻|零時|真夜中',
  '几点|幾點|几點|时间是|時間是|当地时间|時差|时差|时区|時區|午夜|现在时间|現在時間',
  '몇 ?시|시차|시간대|현재 ?시각|현재 ?시간|자정',
].join('|'), 'iu');
const TIME_IN = /(?:^|[.!?:]\s*)(?:(?:hey|hi|so|and|ok|okay|please)[\s,]+)*(?:the )?time in (?!(?:seconds?|minutes?|hours?|ms|python|java|my|his|her|our|their|which|history)(?!\p{L}))/iu; // ("time in the US", not "I had a great time in Paris")
const UNTIL = /(?<!\p{L})(?:until|till|before|bis|jusqu[’'aàe]*|avant|hasta|para|até|sampai|menuju|до)(?!\p{L})|まで|까지|距离|離|离|到/iu; const MIDNIGHT = /midnight|mitternacht|minuit|medianoche|meia[- ]noite|tengah malam|пол(?:ноч|уноч)|真夜中|零時|午夜|자정/iu; const NOON = /(?<!\p{L})(?:noon|midday|mittag|midi|mediod[ií]a|meio[- ]dia|полдень|полудня)(?!\p{L})|正午|中午|정오/iu;
// "at 3 pm", "15:30", "um 18 Uhr", "jam 7": a time of day somebody wrote. -> minutes since midnight, or null
const SAID = /(?<![\d:.,/-])(\d{1,2})(?:[:.](\d{2})|h(\d{2})?(?!\p{L}))?\s?(a\.?m\.?(?!\p{L})|p\.?m\.?(?!\p{L})|uhr(?!\p{L})|o['’]?clock|時|点|點|시)?(?![\d:,/%]|\.\d)/giu;
const LEADS = /(?:(?<!\p{L})(?:at|um|gegen|[aà] las?|[aà]s|jam|pukul|в|until|till|before|by|bis|hasta|até|sampai|до)\s*)$/iu;
export function saidTime(text) {
  for (const m of String(text || '').matchAll(SAID)) {
    const before = String(text).slice(Math.max(0, m.index - 12), m.index); const half = String(m[4] || '').toLowerCase().replace(/\./g, ''); const french = m[2] === undefined && /h/i.test(m[0]);
    if (!half && !french && m[2] === undefined && !LEADS.test(before)) continue; let h = Number(m[1]); const min = Number(m[2] || m[3] || 0); if (min > 59 || h > 24 || (/^[ap]m$/.test(half) && (h > 12 || h < 1))) continue;
    if (half === 'pm' && h < 12) h += 12; if (half === 'am' && h === 12) h = 0; if (/午後|下午|晚上|오후|저녁/.test(before) && h < 12) h += 12; return (h % 24) * 60 + min;
  }
  return null;
}

// ---------------------------------------------------------------- places
// Cities that are no time zone of their own, and names that differ in the ten languages
const CITIES = {
  'America/New_York': 'new york|nyc|washington|boston|miami|atlanta|philadelphia|orlando|florida|new jersey|eastern time|nueva york|nova york|nova iorque|нью йорк|вашингтон|майами|ニューヨーク|ワシントン|纽约|紐約|华盛顿|뉴욕|워싱턴',
  'America/Chicago': 'houston|dallas|austin|texas|new orleans|minneapolis|st louis|central time|чикаго|シカゴ|芝加哥|시카고', 'America/Denver': 'colorado|salt lake city|mountain time', 'America/Phoenix': 'arizona',
  'America/Los_Angeles': 'los angeles|san francisco|seattle|san diego|las vegas|california|silicon valley|hollywood|portland|pacific time|лос анджелес|сан франциско|ロサンゼルス|サンフランシスコ|洛杉矶|洛杉磯|旧金山|舊金山|로스앤젤레스|샌프란시스코', 'Pacific/Honolulu': 'hawaii|hawai|гавайи|ハワイ|夏威夷|하와이', 'America/Anchorage': 'alaska',
  'America/Toronto': 'montreal|ottawa|quebec|торонто|トロント|多伦多|토론토', 'America/Vancouver': 'british columbia|ванкувер|バンクーバー|温哥华|밴쿠버', 'America/Edmonton': 'calgary', 'America/Mexico_City': 'mexico city|ciudad de mexico|cdmx|guadalajara|mexiko stadt|мехико|メキシコシティ|墨西哥城|멕시코시티', 'America/Sao_Paulo': 'rio de janeiro|rio|brasilia|сан паулу|サンパウロ|圣保罗|상파울루', 'America/Argentina/Buenos_Aires': 'буэнос айрес|ブエノスアイレス',
  'Europe/London': 'manchester|liverpool|edinburgh|glasgow|england|scotland|wales|great britain|britain|londres|londra|лондон|англи|ロンドン|イギリス|伦敦|倫敦|英国|런던|영국|inggris', 'Europe/Paris': 'lyon|marseille|nice|parigi|париж|パリ|巴黎|파리', 'Europe/Berlin': 'munich|munchen|hamburg|frankfurt|cologne|koln|stuttgart|dusseldorf|берлин|мюнхен|ベルリン|ミュンヘン|柏林|慕尼黑|베를린|뮌헨',
  'Europe/Madrid': 'barcelona|valencia|sevilla|мадрид|барселон|マドリード|バルセロナ|马德里|巴塞罗那|마드리드|바르셀로나', 'Europe/Rome': 'milan|milano|naples|napoli|roma|рим|милан|ローマ|ミラノ|罗马|米兰|로마|밀라노', 'Europe/Amsterdam': 'rotterdam|holland|амстердам|アムステルダム|阿姆斯特丹|암스테르담', 'Europe/Zurich': 'geneva|geneve|genf|bern|basel|zurich|цюрих|チューリッヒ|苏黎世|취리히', 'Europe/Vienna': 'wien|viena|vienne|вена|ウィーン|维也纳|빈', 'Europe/Lisbon': 'lisboa|porto|lissabon|лиссабон|リスボン|里斯本|리스본', 'Europe/Athens': 'athen|atenas|athenes|афин|アテネ|雅典|아테네', 'Europe/Kiev': 'kyiv|kiev|kiew|киев|キーウ|キエフ|基辅|키이우',
  'Europe/Moscow': 'moskau|moscou|moscu|moskwa|moskow|saint petersburg|st petersburg|sankt petersburg|москв|петербург|питер|モスクワ|莫斯科|모스크바', 'Europe/Istanbul': 'ankara|estambul|стамбул|イスタンブール|伊斯坦布尔|이스탄불', 'Asia/Dubai': 'abu dhabi|дубай|дубае|ドバイ|迪拜|두바이', 'Asia/Jerusalem': 'tel aviv', 'Africa/Cairo': 'kairo|le caire|каир|カイロ|开罗|카이로', 'Africa/Johannesburg': 'cape town|kapstadt|pretoria|кейптаун', 'Africa/Casablanca': 'marrakech|rabat',
  'Asia/Calcutta': 'kolkata|mumbai|delhi|new delhi|bangalore|bengaluru|chennai|hyderabad|bombay|мумбаи|дели|ムンバイ|デリー|孟买|新德里|뭄바이|델리', 'Asia/Shanghai': 'beijing|peking|pekin|pequim|shenzhen|guangzhou|chengdu|wuhan|пекин|шанха|北京|上海|深圳|广州|廣州|ペキン|シャンハイ|베이징|상하이', 'Asia/Hong_Kong': 'hong kong|hongkong|гонконг|香港|홍콩', 'Asia/Taipei': 'тайбэй|台北|타이베이', 'Asia/Tokyo': 'osaka|kyoto|tokio|toquio|токио|東京|东京|大阪|京都|도쿄|동경|오사카', 'Asia/Seoul': 'busan|seul|сеул|ソウル|首尔|首爾|서울|부산', 'Asia/Singapore': 'singapur|singapour|cingapura|singapura|сингапур|シンガポール|新加坡|싱가포르',
  'Asia/Bangkok': 'phuket|бангкок|バンコク|曼谷|방콕', 'Asia/Saigon': 'ho chi minh|saigon|hanoi|ханой|ハノイ|ホーチミン|河内|胡志明|하노이|호찌민', 'Asia/Manila': 'cebu|マニラ|马尼拉|마닐라', 'Asia/Jakarta': 'bandung|yogyakarta|semarang|medan|palembang|джакарт|ジャカルタ|雅加达|자카르타', 'Asia/Makassar': 'bali|denpasar|ubud|бали|バリ島|巴厘岛|발리', 'Asia/Jayapura': 'papua',
  'Australia/Sydney': 'canberra|sidney|сидне|シドニー|悉尼|시드니', 'Australia/Melbourne': 'мельбурн|メルボルン|墨尔本|멜버른', 'Pacific/Auckland': 'wellington|окленд|オークランド|奥克兰|오클랜드',
};
// Countries where it isn't the same time everywhere: the places people mean
const MANY = { US: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'], CA: ['America/Toronto', 'America/Winnipeg', 'America/Edmonton', 'America/Vancouver'], RU: ['Europe/Moscow', 'Asia/Yekaterinburg', 'Asia/Novosibirsk', 'Asia/Vladivostok'], AU: ['Australia/Sydney', 'Australia/Adelaide', 'Australia/Perth'], BR: ['America/Sao_Paulo', 'America/Manaus'], MX: ['America/Mexico_City', 'America/Tijuana'], ID: ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'], ES: ['Europe/Madrid'], PT: ['Europe/Lisbon'], CN: ['Asia/Shanghai'], CL: ['America/Santiago'], NZ: ['Pacific/Auckland'], EC: ['America/Guayaquil'], KZ: ['Asia/Almaty'], UA: ['Europe/Kiev'], GB: ['Europe/London'], FR: ['Europe/Paris'] };
const SHORT = { USA: 'US', US: 'US', UK: 'GB', UAE: 'AE', EUA: 'US', EEUU: 'US', AS: '' }; // only in capitals: "tell us"
const LETTERS = { EST: 'America/New_York', EDT: 'America/New_York', ET: 'America/New_York', CDT: 'America/Chicago', MST: 'America/Denver', MDT: 'America/Denver', PST: 'America/Los_Angeles', PDT: 'America/Los_Angeles', PT: 'America/Los_Angeles', GMT: 'UTC', UTC: 'UTC', BST: 'Europe/London', CET: 'Europe/Berlin', CEST: 'Europe/Berlin', MEZ: 'Europe/Berlin', EET: 'Europe/Athens', MSK: 'Europe/Moscow', IST: 'Asia/Calcutta', WIB: 'Asia/Jakarta', WITA: 'Asia/Makassar', WIT: 'Asia/Jayapura', SGT: 'Asia/Singapore', HKT: 'Asia/Hong_Kong', JST: 'Asia/Tokyo', KST: 'Asia/Seoul', AEST: 'Australia/Sydney', AEDT: 'Australia/Sydney', NZST: 'Pacific/Auckland', NZDT: 'Pacific/Auckland', BRT: 'America/Sao_Paulo' };
const NO_PLACE = new Set('wake,center,easter,midway,troll,davis,casey,palmer,nome,knox,truk,currie,creston,male,mahe,reunion,petersburg,marengo,monticello,beulah,new salem,tell city,vevay,winamac,vincennes,factory,chatham,vostok,rothera,mawson,syowa,johnston,pacific,general'.split(',')); // (names of zones that are words, or nobody means)

const plain = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, (c, i, all) => (/\p{Script=Latin}/u.test(all[i - 1] || '') ? '' : c)).normalize('NFC').toLowerCase().replace(/[-_]/g, ' ').replace(/[’']/g, ' '); // (ü is u here; ド stays ド)
const real = (zone) => { try { return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone; } catch { return ''; } };
let cities = null; const countries = new Map();
function cityNames() {
  if (cities) return cities; cities = new Map(); let zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch { /* an old browser: the list above */ }
  for (const z of zones) { const name = plain(z.split('/').pop()); if (/\//.test(z) && !NO_PLACE.has(name)) cities.set(name, z); } for (const [z, names] of Object.entries(CITIES)) for (const n of names.split('|')) cities.set(n, z); return cities;
}
// Every country in one language: its name -> its code
function countryNames(lang) {
  if (countries.has(lang)) return countries.get(lang); const all = new Map(); countries.set(lang, all);
  try { const names = new Intl.DisplayNames([lang], { type: 'region', fallback: 'none' }); for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const code = String.fromCharCode(a, b); const n = names.of(code); if (n && !['EU', 'EZ', 'UN', 'ZZ', 'XA', 'XB', 'QO'].includes(code) && !NO_PLACE.has(plain(n))) all.set(plain(n), code); } } catch { /* none */ } return all;
}
const LANGS = ['en', 'de', 'fr', 'es', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']; const NOSPACE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u; const ENDS = /\p{Script=Cyrillic}/u;
function zonesOf(code) { if (MANY[code]) return MANY[code]; try { const l = new Intl.Locale(`und-${code}`); return l.getTimeZones?.() || l.timeZones || []; } catch { return []; } }

const partsOf = (zone, at) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((p) => [p.type, Number(p.value)]));
const offset = (zone, at) => { const p = partsOf(zone, at); return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(at.getTime() / 60000) * 60000) / 60000); };
const two = (n) => String(n).padStart(2, '0'); const clock = (min) => { const m = ((min % 1440) + 1440) % 1440; return `${two(Math.floor(m / 60))}:${two(m % 60)}`; };
const utc = (min) => `UTC${min < 0 ? '-' : '+'}${Math.floor(Math.abs(min) / 60)}${min % 60 ? `:${two(Math.abs(min) % 60)}` : ''}`;
const dayOf = (at, min) => new Date(at.getTime() + min * 60000).toUTCString().replace(/^(\w+), (\d+) (\w+).*$/, '$1 $3 $2');
const label = (zone) => (zone === 'UTC' ? 'UTC' : zone.split('/').pop().replace(/_/g, ' ').replace(/^Calcutta$/, 'India').replace(/^Saigon$/, 'Vietnam').replace(/^Kiev$/, 'Kyiv'));

// The places a message names: [{ name: as it was written, zones }], longest names first, at most 4
export function placesIn(text) {
  const raw = String(text || ''); let t = ` ${plain(raw)} `; const all = t.length; const found = []; const add = (name, zones, at) => { const list = [...new Set(zones.map(real).filter(Boolean))]; if (list.length && !found.some((f) => f.zones.join() === list.join())) found.push({ name, zones: list, at }); }; const asWritten = (name, at) => (raw.length + 2 === all ? raw.slice(at - 1, at - 1 + name.length) : name);
  const look = (names, zonesFor) => { for (const [n, v] of [...names].sort((a, b) => b[0].length - a[0].length)) { const at = find(n); if (at) { add(asWritten(at[0], at.index), zonesFor(v), at.index); t = t.slice(0, at.index) + ' '.repeat(at[0].length) + t.slice(at.index + at[0].length); } } };
  const find = (n) => { if (!t.includes(ENDS.test(n) && n.length > 4 ? n.slice(0, -1) : n)) return null; if (NOSPACE.test(n)) { const i = t.indexOf(n); return i < 0 ? null : Object.assign([n], { index: i }); } const word = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return new RegExp(ENDS.test(n) && n.length > 4 ? `(?<!\\p{L})${word.slice(0, -1)}\\p{L}{0,3}(?!\\p{L})` : `(?<!\\p{L})${word}(?!\\p{L})`, 'u').exec(t); };
  look(cityNames(), (z) => [z]); for (const l of LANGS) { const before = found.length; look(countryNames(l), zonesOf); if (found.length > before || found.length > 3) break; }
  for (const m of raw.matchAll(/(?<![\p{L}\p{N}])[A-Z]{2,4}(?![\p{L}\p{N}])/gu)) { if (SHORT[m[0]]) add(m[0], zonesOf(SHORT[m[0]]), m.index); else if (Object.hasOwn(LETTERS, m[0])) add(LETTERS[m[0]] === 'UTC' ? 'UTC' : `${label(LETTERS[m[0]])} (${m[0]})`, [LETTERS[m[0]]], m.index); }
  return found.sort((a, b) => a.at - b.at).slice(0, 4);
}
export const asksClock = (text) => { const t = String(text || ''); return t.length < 2000 && (ASKS_CLOCK.test(t) || TIME_IN.test(t) || (saidTime(t) !== null && /[?？]/.test(t))); };
// Only the clock is asked for, nothing else: it is answered from here, and a search on the web would only bring an old page
export const onlyClock = (text) => { const t = String(text || ''); return t.length < 160 && (ASKS_CLOCK.test(t) || TIME_IN.test(t)) && !/(?<!\p{L})(?:weather|news|flight|open(?:s|ing)?|clos(?:e[sd]?|ing)|store|shop|movie|match|game|train|bus|sunset|sunrise|wetter|clima|meteo|m[eé]t[eé]o|cuaca|buka|tutup|abre|cierra|fecha|ouvre|ferme|öffnet|schließt|погода|открыва\p{L}*|закрыва\p{L}*|史|天气|天気|날씨)(?!\p{L})/iu.test(t); };

// What goes beside the date: "The time here is 14:32 (Asia/Jakarta, UTC+7). In Tokyo it is 16:32, Sat Jan 02 (UTC+9)." '' when the message isn't about it.
export function clockNote(now = new Date(), said = '', zone = '') {
  if (!asksClock(said)) return ''; let here = real(zone); if (!here) { try { here = new Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { here = 'UTC'; } }
  const mine = offset(here, now); const time = (z) => { const o = offset(z, now); return `${clock(now.getUTCHours() * 60 + now.getUTCMinutes() + o)}, ${dayOf(now, o)} (${utc(o)})`; };
  const places = placesIn(said).map((p) => ({ ...p, zones: p.zones.filter((z, i, all) => all.findIndex((x) => offset(x, now) === offset(z, now)) === i).slice(0, 4) }));
  const out = [`The time here is ${clock(now.getUTCHours() * 60 + now.getUTCMinutes() + mine)} (${here}, ${utc(mine)}).`]; const shown = [];
  for (const p of places) for (const z of p.zones) if (shown.length < 6) { const name = p.zones.length > 1 ? label(z) : p.name.replace(/(^|\s)(\p{L})/gu, (x) => x.toUpperCase()); shown.push([name, z]); out.push(`In ${name} it is ${time(z)}.`); }
  let at = saidTime(said); const list = shown.slice(0, 2); if (at === null && UNTIL.test(said)) at = MIDNIGHT.test(said) ? 0 : NOON.test(said) ? 720 : null; const far = (a, za, b, zb) => { const d = offset(zb, now) - offset(za, now); const m = at + d; return `${clock(at)} ${a} is ${clock(m)}${m >= 1440 ? ' the next day' : m < 0 ? ' the day before' : ''} ${b}`; };
  if (at !== null && UNTIL.test(said) && !list.length) { const left = ((at - (now.getUTCHours() * 60 + now.getUTCMinutes() + mine)) % 1440 + 2880) % 1440; out.push(`From now until ${clock(at)} it is ${Math.floor(left / 60)} hours and ${left % 60} minutes.`); }
  const mineToo = list.length < 2 || /(?<!\p{L})(?:here|my|me|i|we|our|us|hier|ich|mein|ici|moi|aqu[ií]|yo|m[ií]|aqui|eu|sini|aku|saya|здесь|у нас|я)(?!\p{L})|ここ|こちら|这里|這裡|我|여기|나/iu.test(said);
  if (at !== null && list.length) { if (mineToo) for (const [n, z] of list) if (offset(z, now) !== mine) out.push(`${far(`in ${n}`, z, 'here', here)}, and ${far('here', here, `in ${n}`, z)}.`); if (list.length > 1) out.push(`${far(`in ${list[0][0]}`, list[0][1], `in ${list[1][0]}`, list[1][1])}, and ${far(`in ${list[1][0]}`, list[1][1], `in ${list[0][0]}`, list[0][1])}.`); }
  return out.join(' ');
}
