// The calculator in the app's other languages: the simple words people put around a sum ("15% dari 240", "5 km ke mil",
// "wurzel aus 1764", "240の15%は？") swapped for the English the calculator reads (public/calc.js), and its answers
// written for the reader without English words.
//
// Only a message that is nothing but a sum counts: every word in it has to be one of the words below, or it is left to
// the model ("berapa 15% dari 240 dan kenapa?"). Unit names come from the system's own language data (Intl), so every
// language has all of them without a list to keep.
import { detectLang } from './plugins/lang.js';
import { baseLang, writeNumbers } from './numbers.js';

const N = String.raw`(\d+(?:\.\d+)?)`; // a number, already written the English way (public/numbers.js)
const CJK = new Set(['zh', 'ja', 'ko']);

// rules: [what is written, the English for it], longest phrases first. fill: words that add nothing to a sum.
// conv: words between two units. scale: "25 ribu", "3万".
const WORDS = {
  id: {
    scale: [['rb|ribu', 1e3], ['jt|juta', 1e6], ['miliar|milyar', 1e9], ['triliun', 1e12]],
    rules: [['persen(?:nya)?', '%'],
      [`(?:diskon|potongan)(?: harga)?(?: sebesar)? ${N} ?% (?:dari|untuk|atas|buat) ${N}`, '$1% off $2'], [`${N}(?: (?:di|kena|dapat|dapet|dengan|pakai))? ?(?:diskon|potongan)(?: sebesar)? ${N} ?%`, '$2% off $1'],
      ['% ?(?:dari|dr)', '% of '], ['akar (?:pangkat (?:tiga|3)|kubik)(?: dari)?', ' cbrt '], ['akar(?: kuadrat| pangkat (?:dua|2))?(?: dari)?', ' sqrt '],
      ['(?:di)?pangkat(?:kan)? dua|kuadrat', ' ^2 '], ['(?:di)?pangkat(?:kan)?', ' ^ '], ['(?:di)?kali(?:kan)?(?: dengan)?', ' * '], ['(?:di)?bagi(?:kan)?(?: dengan)?', ' / '],
      ['(?:di)?tambah(?:kan|in)?(?: dengan)?|plus', ' + '], ['(?:di)?kurang(?:i|in|kan)?(?: dengan)?|minus', ' - '], ['rata-rata(?: dari)?', 'average of '], ['(?:jumlah|total)(?:kan)?(?: dari)?(?= \\d+(?:\\.\\d+)?(?:\\s*,| dan) )', 'sum of '], ['dan', ' and ']],
    fill: 'berapa(?:kah|an)?|hasil(?:nya)?|hitung(?:kan|lah|in)?|jadi(?:nya)?|sama dengan|itu|tolong|coba|dong|ya|sih|adalah|kalau|harga(?:nya)?|total(?:nya)?|jumlah(?:nya)?|dari',
    conv: 'ke|dalam|berapa|men?jadi|jadi|ubah|konversi(?:kan)?|ada|setara|sama dengan|itu|dengan',
  },
  es: {
    scale: [['mil', 1e3], ['mill[oó]n(?:es)?', 1e6]],
    rules: [['por ciento', '%'], [`${N} ?% de descuento (?:en|sobre|de|a) ${N}`, '$1% off $2'], [`${N} con(?: un| el)? ${N} ?% de descuento`, '$2% off $1'], ['% ?(?:del?)', '% of '],
      ['ra[ií]z c[uú]bica(?: de)?', ' cbrt '], ['ra[ií]z(?: cuadrada)?(?: de)?', ' sqrt '], ['al cuadrado', ' ^2 '], ['al cubo', ' ^3 '], ['elevado a(?: la)?(?: potencia(?: de)?)?', ' ^ '],
      ['dividido (?:por|entre)|entre', ' / '], ['multiplicado por|por|veces', ' * '], ['m[aá]s', ' + '], ['menos', ' - '], ['(?:el )?promedio de|(?:la )?media de', 'average of '], ['(?:la )?suma de', 'sum of '], ['y', ' and ']],
    fill: 'cu[aá]ntos?|cu[aá]l|es|son|da|calcula(?:r|me)?|resultado|el|la|de|igual a|a|ser[ií]an?|por favor',
    conv: 'a|en|convertir|convierte|cu[aá]nt[oa]s|hay|pasar|son|tienen?|es|de|equivalen?',
  },
  pt: {
    scale: [['mil', 1e3], ['milh(?:ão|ao|ões|oes)', 1e6]],
    rules: [['por cento', '%'], [`${N} ?% de desconto (?:em|sobre|de|no|na) ${N}`, '$1% off $2'], [`${N} com ${N} ?% de desconto`, '$2% off $1'], ['% ?(?:de|do|da)', '% of '],
      ['raiz c[uú]bica(?: de)?', ' cbrt '], ['raiz(?: quadrada)?(?: de)?', ' sqrt '], ['ao quadrado', ' ^2 '], ['ao cubo', ' ^3 '], ['elevado [aà](?: potência(?: de)?)?', ' ^ '],
      ['dividido por', ' / '], ['multiplicado por|vezes', ' * '], ['mais', ' + '], ['menos', ' - '], ['(?:a )?média de', 'average of '], ['(?:a )?soma de', 'sum of '], ['e', ' and ']],
    fill: 'quantos?|quanto|qual|é|são|dá|calcul(?:e|a|ar)|resultado|o|a|de|igual a|por favor',
    conv: 'para|em|convert(?:a|er)|quant[oa]s|há|tem|têm|são|é|equivalem?',
  },
  fr: {
    scale: [['mille', 1e3], ['millions?', 1e6]],
    rules: [['pour ?cents?', '%'], [`${N} ?% de (?:réduction|remise|rabais) sur ${N}`, '$1% off $2'], [`${N} avec ${N} ?% de (?:réduction|remise|rabais)`, '$2% off $1'], ["% ?(?:de|du|des|d')", '% of '],
      ['racine cubique(?: de)?', ' cbrt '], ['racine(?: carrée)?(?: de)?', ' sqrt '], ['au carré', ' ^2 '], ['au cube', ' ^3 '], ['(?:à la )?puissance', ' ^ '],
      ['divisé par', ' / '], ['multiplié par|fois', ' * '], ['plus', ' + '], ['moins', ' - '], ['(?:la )?moyenne de', 'average of '], ['(?:la )?somme de', 'sum of '], ['et', ' and ']],
    fill: "combien|font|fait|calcule[rz]?|quel(?:le)?|est|le|la|ça|c'est|résultat|de|égale?|s'il (?:te|vous) plaît",
    conv: "en|à|dans|convert(?:ir|is|issez)|combien|de|d'|y a-t-il|il y a|font|fait",
  },
  de: {
    scale: [['tausend', 1e3], ['mio\\.?|millionen?', 1e6]],
    rules: [['prozent', '%'], [`${N} ?% rabatt auf ${N}`, '$1% off $2'], [`${N} (?:mit|minus|abzüglich) ${N} ?% rabatt`, '$2% off $1'], ['% ?(?:von|vom|der|des)', '% of '],
      ['(?:dritte wurzel|kubikwurzel)(?: aus| von)?', ' cbrt '], ['(?:quadrat)?wurzel(?: aus| von)?', ' sqrt '], ['(?:im|zum) quadrat|hoch zwei', ' ^2 '], ['hoch', ' ^ '],
      ['(?:geteilt|dividiert)(?: durch)?|durch', ' / '], ['mal|multipliziert mit', ' * '], ['plus', ' + '], ['minus|weniger', ' - '], ['(?:der )?(?:durchschnitt|mittelwert) (?:von|aus)', 'average of '], ['(?:die )?summe (?:von|aus)', 'sum of '], ['und', ' and ']],
    fill: 'was|wie ?viel|sind|ist|ergibt|macht|gibt|berechne|rechne|das|der|die|ergebnis|von|gleich|bitte',
    conv: 'in|nach|zu|umrechnen|wie ?viele?|sind|hat|haben|ist|entsprechen',
  },
  ru: {
    scale: [['тыс\\.?|тысяч[аи]?', 1e3], ['млн\\.?|миллион(?:а|ов)?', 1e6]],
    rules: [['процент(?:а|ов)?', '%'], [`скидк[аойуи]+ ${N} ?% (?:от|на|с) ${N}`, '$1% off $2'], [`${N} (?:со скидкой|скидка) ${N} ?%`, '$2% off $1'], ['% ?от', '% of '],
      ['кубический корень(?: из)?', ' cbrt '], ['(?:квадратный )?корень(?: квадратный)?(?: из)?', ' sqrt '], ['в квадрате', ' ^2 '], ['в кубе', ' ^3 '], ['в степени', ' ^ '],
      ['(?:раздел(?:ить|и)|делить|дел[её]нн?ое|поделить)(?: на)?', ' / '], ['(?:умножить|умноженное|умножь|помножить)(?: на)?', ' * '], ['плюс|прибавить', ' + '], ['минус|отнять', ' - '], ['среднее(?: арифметическое)?(?: из| для| чисел)?', 'average of '], ['сумма(?: чисел)?', 'sum of '], ['и', ' and ']],
    fill: 'сколько|будет|это|равно|равняется|чему|посчитай(?:те)?|вычисли(?:те)?|результат|от|пожалуйста',
    conv: 'в|перевести|переведи(?:те)?|сколько|это|равно|будет',
  },
  zh: {
    scale: [['千', 1e3], ['万', 1e4], ['亿', 1e8]],
    rules: [[`百分之\\s*${N}`, '$1%'], [`${N}\\s*(?:元|块)?\\s*打\\s*(\\d{1,2})\\s*折`, (m, a, d) => `${a} * 0.${d}`], [`${N}\\s*的\\s*${N}\\s*%`, '$2% of $1'],
      [`${N}\\s*的立方根`, ' cbrt($1) '], [`${N}\\s*的平方根`, ' sqrt($1) '], ['根号', ' sqrt '], [`的?\\s*(\\d+)\\s*次方`, ' ^$1 '], ['的?平方', ' ^2 '], ['的?立方', ' ^3 '],
      ['除以', ' / '], ['乘以?', ' * '], ['加上?', ' + '], ['减去?', ' - '], ['([\\d.,、和\\s]+)的平均(?:数|值)', (m, l) => `average of ${l.replace(/[、和]/g, ', ')}`]],
    fill: '是|多少|等于|几|计算|算一下|请问?|帮我|结果|呢|吗|一共|总共|的',
    conv: '等于|是|多少|换算?成?|转换?成?|有|几|请|里|中',
  },
  ja: {
    scale: [['千', 1e3], ['万', 1e4], ['億', 1e8]],
    rules: [['パーセント', '%'], [`${N}\\s*の\\s*${N}\\s*%\\s*(?:引き?|オフ|割引き?)`, '$2% off $1'], [`${N}\\s*の\\s*${N}\\s*割引き?`, (m, a, d) => `${Number(d) * 10}% off ${a}`], [`${N}\\s*の\\s*${N}\\s*%`, '$2% of $1'],
      [`${N}\\s*の立方根`, ' cbrt($1) '], [`${N}\\s*の平方根`, ' sqrt($1) '], ['ルート', ' sqrt '], ['の?\\s*(\\d+)\\s*乗', ' ^$1 '], ['の?二乗', ' ^2 '],
      ['割る|わる', ' / '], ['掛ける|かける', ' * '], ['足す|たす|プラス', ' + '], ['引く|ひく|マイナス', ' - '], ['([\\d.,、と\\s]+)の平均', (m, l) => `average of ${l.replace(/[、と]/g, ', ')}`]],
    fill: 'は|いくつ|いくら|何|ですか|でしょうか|計算して(?:ください)?|計算|を|答え|になる|なりますか|教えて|の',
    conv: 'は|を|に|何|変換して(?:ください)?|変換|ですか|で|なん|直すと|の',
  },
  ko: {
    scale: [['천', 1e3], ['만', 1e4], ['억', 1e8]],
    rules: [['퍼센트|프로', '%'], [`${N}\\s*(?:에서|의)?\\s*${N}\\s*%\\s*할인`, '$2% off $1'], [`${N}\\s*의\\s*${N}\\s*%`, '$2% of $1'],
      [`${N}\\s*의\\s*세제곱근`, ' cbrt($1) '], [`${N}\\s*의\\s*제곱근`, ' sqrt($1) '], ['루트', ' sqrt '], ['의?\\s*(\\d+)\\s*(?:제곱|승)', ' ^$1 '], ['의?\\s*제곱', ' ^2 '],
      ['나누기', ' / '], ['곱하기', ' * '], ['더하기|플러스', ' + '], ['빼기|마이너스', ' - '], ['([\\d.,\\s와과]+)의\\s*평균', (m, l) => `average of ${l.replace(/[와과]/g, ', ')}`]],
    fill: '은|는|얼마|몇|계산|해\\s?줘|해|인가요|이야|야|입니까|이에요|예요|의|을|를|이|가',
    conv: '는|은|를|을|으?로|몇|변환|해\\s?줘|에|이|가|인가요|야',
  },
};
const ENGLISH = /(?<![\p{L}])(?:what|whats|how|many|much|is|are|of|off|plus|minus|times|divided|by|to|the|and|calculate|convert|square|root|percent|per|each|with|from|tip|binary|octal|hexadecimal|hex|base|degrees|radians|feet|inches|solve|for)(?![\p{L}])/giu;
// What is left of a message that was only a sum.
const KNOWN = new Set(['of', 'off', 'sqrt', 'cbrt', 'average', 'sum', 'and', 'mod', 'pi', 'sin', 'cos', 'tan', 'log', 'ln', 'x']);

const word = (src, cjk) => new RegExp(cjk ? `(?:${src})` : `(?<![\\p{L}\\p{M}])(?:${src})(?![\\p{L}\\p{M}])`, 'giu');
const made = new Map();
function rulesFor(lang) {
  if (made.has(lang)) return made.get(lang);
  const w = WORDS[lang]; const cjk = CJK.has(lang);
  const any = [...w.rules.map(([src]) => src).filter((src) => /\p{L}{1,}/u.test(src) && !src.includes('\\d')), w.fill, w.conv].join('|');
  const r = {
    // (a rule that begins with "%" or a number has no word edge there)
    rules: w.rules.map(([src, to]) => [cjk || /^(?:%|\(\\d)/.test(src) ? new RegExp(cjk ? src : `${src}(?![\\p{L}\\p{M}])`, 'giu') : word(src, false), to]),
    scale: w.scale.map(([src, n]) => [new RegExp(`${N}\\s*(?:${src})${cjk ? '' : '(?![\\p{L}\\p{M}])'}`, 'giu'), n]),
    fill: word(w.fill, cjk), conv: word(`${w.conv}|${w.fill}`, cjk), any: word(any, cjk),
  };
  made.set(lang, r);
  return r;
}

// ---- units: English name (public/calc.js UNITS) -> the system's name for it
const INTL_UNITS = {
  millimeters: 'millimeter', centimeters: 'centimeter', meters: 'meter', kilometers: 'kilometer', inches: 'inch', feet: 'foot', yards: 'yard', miles: 'mile',
  grams: 'gram', kilograms: 'kilogram', ounces: 'ounce', pounds: 'pound', stone: 'stone', milliliters: 'milliliter', liters: 'liter', gallons: 'gallon', 'fluid ounces': 'fluid-ounce',
  milliseconds: 'millisecond', seconds: 'second', minutes: 'minute', hours: 'hour', days: 'day', weeks: 'week', months: 'month', years: 'year',
  bits: 'bit', bytes: 'byte', kilobytes: 'kilobyte', megabytes: 'megabyte', gigabytes: 'gigabyte', terabytes: 'terabyte',
  'meters per second': 'meter-per-second', 'kilometers per hour': 'kilometer-per-hour', 'miles per hour': 'mile-per-hour', 'feet per second': 'foot-per-second',
  acres: 'acre', hectares: 'hectare', Celsius: 'celsius', Fahrenheit: 'fahrenheit',
};
// The ones Intl has no name for: their symbol, the same everywhere.
const SYMBOLS = { degrees: '°', radians: 'rad', gradians: 'gon', turns: 'tr', micrometers: 'µm', nanometers: 'nm', 'astronomical units': 'au', 'light years': 'ly', petabytes: 'PB', pascals: 'Pa', hectopascals: 'hPa', kilopascals: 'kPa', megapascals: 'MPa', bars: 'bar', atmospheres: 'atm', watts: 'W', kilowatts: 'kW', megawatts: 'MW', horsepower: 'hp', newtons: 'N', kilonewtons: 'kN', 'pounds of force': 'lbf', hertz: 'Hz', kilohertz: 'kHz', megahertz: 'MHz', gigahertz: 'GHz', 'watt hours': 'Wh', kilojoules: 'kJ', electronvolts: 'eV', 'nautical miles': 'nmi', milligrams: 'mg', tonnes: 't', tons: 'short tn', quarts: 'qt', pints: 'pt', cups: 'cup', tablespoons: 'tbsp', teaspoons: 'tsp', 'cubic meters': 'm³', knots: 'kn', 'square meters': 'm²', 'square feet': 'ft²', 'square kilometers': 'km²', 'square miles': 'mi²', 'square inches': 'in²', joules: 'J', kilocalories: 'kcal', 'kilowatt hours': 'kWh', Kelvin: 'K' };
const LATIN = { mm: 'millimeters', cm: 'centimeters', m: 'meters', km: 'kilometers', in: 'inches', ft: 'feet', mg: 'milligrams', g: 'grams', kg: 'kilograms', lb: 'pounds', lbs: 'pounds', oz: 'ounces', ml: 'milliliters', l: 'liters', mph: 'miles per hour', kph: 'kilometers per hour', 'km/h': 'kilometers per hour', 'km/jam': 'kilometers per hour', 'm/s': 'meters per second', kb: 'kilobytes', mb: 'megabytes', gb: 'gigabytes', tb: 'terabytes', kwh: 'kilowatt hours', kcal: 'kilocalories', m2: 'square meters', 'm²': 'square meters', ha: 'hectares', '°c': 'Celsius', '°f': 'Fahrenheit', c: 'Celsius', f: 'Fahrenheit' };
// Forms the system doesn't give (cases, everyday words).
const EVERYWHERE = { celsius: 'Celsius', fahrenheit: 'Fahrenheit', kelvin: 'Kelvin' };
const MORE = {
  id: { inci: 'inches', kilo: 'kilograms', jam: 'hours', menit: 'minutes', detik: 'seconds', hari: 'days', minggu: 'weeks', pekan: 'weeks', bulan: 'months', tahun: 'years', abad: '', ton: 'tonnes' },
  es: { kilos: 'kilograms', kilo: 'kilograms' }, pt: { quilos: 'kilograms', quilo: 'kilograms' }, fr: { kilos: 'kilograms', kilo: 'kilograms' },
  de: { kilo: 'kilograms', tagen: 'days', jahren: 'years', monaten: 'months', metern: 'meters', kilometern: 'kilometers', zentimetern: 'centimeters', litern: 'liters', celsius: 'Celsius', fahrenheit: 'Fahrenheit' },
  ru: { секундах: 'seconds', секунды: 'seconds', минутах: 'minutes', часах: 'hours', часы: 'hours', днях: 'days', дни: 'days', неделях: 'weeks', месяцах: 'months', годах: 'years', километрах: 'kilometers', километры: 'kilometers', милях: 'miles', мили: 'miles', метрах: 'meters', метры: 'meters', дюймах: 'inches', дюймы: 'inches', футах: 'feet', футы: 'feet', фунтах: 'pounds', фунты: 'pounds', килограммах: 'kilograms', килограммы: 'kilograms', граммах: 'grams', граммы: 'grams', литрах: 'liters', литры: 'liters' },
  zh: { 星期: 'weeks', 礼拜: 'weeks', 千米: 'kilometers', 月: 'months', 斤: '' }, ja: { キロ: '', 週: 'weeks', 月: '' }, ko: { 달: 'months', 킬로: '' },
};
const unitTables = new Map();
function unitTable(lang) {
  if (unitTables.has(lang)) return unitTables.get(lang);
  const map = new Map();
  const add = (name, en) => { const k = String(name || '').toLowerCase().replace(/\s+/g, ' ').trim(); if (k && en && !map.has(k)) map.set(k, en); };
  for (const [k, en] of Object.entries(MORE[lang] || {})) { if (en) add(k, en); else map.set(k, ''); }
  for (const [en, unit] of Object.entries(INTL_UNITS)) {
    for (const n of [1, 2, 5, 1.5]) {
      for (const unitDisplay of lang === 'ru' ? ['long', 'short'] : ['long']) { // ("км", "кг": the short ones are not the Latin symbols below)
        try { add(new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay }).formatToParts(n).filter((p) => p.type === 'unit').map((p) => p.value).join(' '), en); } catch { /* not in this system's data */ }
      }
    }
  }
  for (const [k, en] of Object.entries(EVERYWHERE)) add(k, en);
  for (const [k, en] of Object.entries(LATIN)) add(k, en);
  const names = [...map.keys()].filter((k) => map.get(k)).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
  const one = `(${names.join('|')})`;
  const letter = CJK.has(lang) ? 'a-z' : '\\p{L}\\p{M}'; // (no spaces between words there)
  const t = { map, from: new RegExp(`(?<![\\p{L}\\d])(-?\\d+(?:\\.\\d+)?)\\s*${one}(?![${letter}²\\d])`, 'iu'), to: new RegExp(`(?<![${letter}\\d])${one}(?![${letter}²\\d])`, 'giu') };
  unitTables.set(lang, t);
  return t;
}
// "5 km ke mil", "berapa detik dalam 3 minggu": one amount with a unit, one other unit, and only small words around them.
function conversion(text, lang) {
  const u = unitTable(lang);
  const a = u.from.exec(text); if (!a) return '';
  const rest = `${text.slice(0, a.index)} \u0001 ${text.slice(a.index + a[0].length)}`;
  for (const b of rest.matchAll(u.to)) { // ("in" is inches too, so every unit word gets its turn: "5 km in Meilen")
    const left = `${rest.slice(0, b.index)} ${rest.slice(b.index + b[0].length)}`.replace(rulesFor(lang).conv, ' ');
    if (!/[\p{L}\d]/u.test(left)) return `convert ${a[1]} ${u.map.get(a[2].toLowerCase())} to ${u.map.get(b[1].toLowerCase())}`;
  }
  return '';
}

// ---- the language a sum is written in: the one whose words cover most of it; the app's when it has none ("1.500 + 2.000")
const count = (t, re) => (t.match(re) || []).reduce((n, w) => n + w.replace(/[^\p{L}]/gu, '').length, 0);
export function mathLang(text, app = 'en') {
  const t = String(text || '');
  if (/[぀-ヿ]/.test(t)) return 'ja';
  if (/[가-힯]/.test(t)) return 'ko';
  if (/[一-鿿]/.test(t)) return baseLang(app) === 'ja' ? 'ja' : 'zh';
  if (/[Ѐ-ӿ]/.test(t)) return 'ru';
  if (!/\p{L}{2}/u.test(t)) return baseLang(app);
  const scores = { en: count(t, ENGLISH) };
  for (const l of Object.keys(WORDS)) if (!CJK.has(l) && l !== 'ru') scores[l] = count(t, rulesFor(l).any);
  const top = Math.max(...Object.values(scores));
  if (!top) return baseLang(app);
  const tied = Object.keys(scores).filter((l) => scores[l] === top);
  if (tied.length === 1) return tied[0];
  return tied.includes(baseLang(app)) ? baseLang(app) : tied.includes('en') ? 'en' : tied.includes(detectLang(t)) ? detectLang(t) : tied[0];
}

const MONEY_BEFORE = /(?:(?<!\p{L})(?:rp|idr|usd|eur|gbp)\.?|r\$|us\$|[$€£¥₹₩₽])\s*(?=\d)/giu;
const MONEY_AFTER = /(?<=\d)\s*(?:€|₽|円|元|块钱?|원|(?:rupiah|idr|usd|eur|euros?|reais|dólares?|dollars?|руб(?:л(?:ь|я|ей))?\.?)(?!\p{L}))/giu;

// A sum in another language as the English the calculator reads, or '' when the message is more than a sum.
// text: with its numbers already read (public/numbers.js readNumbers).
export function mathInEnglish(text, lang) {
  const l = baseLang(lang);
  if (!Object.hasOwn(WORDS, l)) return '';
  let s = ` ${String(text || '')} `.toLowerCase().replace(/[¿¡]/g, ' ').replace(/[’‘]/g, "'").replace(/％/g, '%').replace(/[？?！!。]+\s*$/u, ' ').replace(/[＋]/g, '+').replace(/[－]/g, '-').replace(/[＝=]+\s*$/u, ' ').replace(/\s+/g, ' ');
  const r = rulesFor(l);
  const conv = conversion(s.trim().replace(/\.$/, ''), l);
  if (conv) return conv;
  s = s.replace(MONEY_BEFORE, ' ').replace(/(?<=\d)\.(?=\s*$)/, ' ');
  for (const [re, n] of r.scale) s = s.replace(re, (m, x) => ` ${Number((Number(x) * n).toPrecision(15))} `);
  s = s.replace(MONEY_AFTER, ' '); // ("3万円", "25 ribu rupiah")
  for (const [re, to] of r.rules) s = s.replace(re, to);
  s = s.replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1 * ').replace(r.fill, (w) => (KNOWN.has(w.toLowerCase()) ? w : ' ')).replace(/\s+/g, ' ').trim().replace(/[=:]\s*$/, '').trim();
  const words = s.match(/\p{L}+/gu) || [];
  const unknown = words.filter((w) => !KNOWN.has(w) && !(w.length === 1 && /[a-z]/.test(w) && /=/.test(s)));
  return unknown.length ? '' : s;
}
// "15% dari 240" inside a longer sentence, as "15% of 240".
export function percentOfInEnglish(text, lang) {
  const l = baseLang(lang);
  if (l === 'en' || !Object.hasOwn(WORDS, l)) return text;
  let s = String(text || '');
  for (const [re, to] of rulesFor(l).rules) if (typeof to === 'string' && /%(?: of|$)/.test(to.trim())) s = s.replace(re, to);
  return s;
}

// ---- answers for the reader
// A result of the calculator in the reader's language: { input, result, steps }. say: the app's dictionary for that language
// (public/i18n.js localize), for what is words ("True", "No solution", the steps).
export function showCalc(r, lang, say = (x) => x) {
  const l = baseLang(lang); const given = (r.steps || []).filter((x) => x !== `${r.input} = ${r.result}`); // (that one is the answer itself)
  if (l === 'en') return { input: r.input, result: r.result, ...(r.check ? { check: r.check } : {}), steps: given };
  const num = (x) => writeNumbers(x, l); const words = (x) => (/\p{L}{2}/u.test(x) ? say(x) : x);
  if (r.unit) {
    const { x, from, y, to, each } = r.unit; const input = unitText(x, from, l); const result = unitText(y, to, l);
    const how = each ? [`${unitText(1, from, l)} = ${unitText(each, to, l)}`] : given.slice(0, -1).map((s) => num(words(s.replace(/ (degrees|radians|gradians|turns?)\b/g, (m, u) => (u === 'degrees' ? '°' : ` ${SYMBOLS[u] || SYMBOLS.turns}`)))));
    return { input, result, steps: [...new Set([...how, `${input} = ${result}`])] };
  }
  const based = /^(-?[0-9A-Z]+) \((\w+(?: \d+)?)\) in (\w+(?: \d+)?)$/.exec(r.input); // "FF (hexadecimal) in decimal": FF₁₆ = 255₁₀
  if (based) return { input: based[1] + baseMark(based[2]), result: r.result + baseMark(based[3]), steps: given.map((s) => s.replace(/^(\w+(?: \d+)?): (.+)$/, (m, name, n) => n + baseMark(name))) };
  let input = String(r.input)
    .replace(/^(.+)% off (.+)$/, '$2 − $1%').replace(/^(.+) (increased|decreased) by (.+)%$/, (m, a, how, p) => `${a} ${how === 'increased' ? '+' : '−'} ${p}%`)
    .replace(/% of /g, '% × ').replace(/^average\((.+)\)$/, (m, x) => `(${x.split(/,\s+/).join(' + ')}) ÷ ${x.split(/,\s+/).length}`).replace(/^sum\((.+)\)$/, (m, x) => x.split(/,\s+/).join(' + ')).replace(/^median\((.+)\)$/, 'median of $1')
    .replace(/\bsqrt ?\(?(\d+(?:\.\d+)?)\)?/g, '√$1').replace(/\bcbrt ?\(?(\d+(?:\.\d+)?)\)?/g, '∛$1').replace(/ \^ ?/g, '^');
  input = input.replace(/(?<![\d.,])\d{4,}(?![\d,])/g, (d) => d.replace(/\B(?=(\d{3})+$)/g, ',')); // long numbers get their thousands marks back
  const result = String(r.result).replace(/^(.+) \(about (.+)\)$/, '$1 ≈ $2').replace(/ or (?=[a-z] = )/g, '; ');
  return { input: num(/\p{L}{3}/u.test(input) ? say(input) : input), result: num(words(result)), ...(r.check ? { check: { ...r.check, left: num(r.check.left), right: num(r.check.right) } } : {}), steps: given.map((s) => num(words(s.replace(/% of /g, '% × ').replace(/ or (?=[a-z] = )/g, '; ')))) };
}
const BASES = { binary: 2, octal: 8, decimal: 10, hexadecimal: 16 };
const baseMark = (name) => { const low = name.toLowerCase(); return String((Object.hasOwn(BASES, low) ? BASES[low] : '') || /\d+/.exec(name)?.[0] || '').replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]); };
function unitText(x, unit, lang) {
  const intl = Object.hasOwn(INTL_UNITS, unit) ? INTL_UNITS[unit] : '';
  if (intl) { try { return new Intl.NumberFormat(lang, { style: 'unit', unit: intl, unitDisplay: 'long', maximumSignificantDigits: 12 }).format(x); } catch { /* below */ } }
  const sym = Object.hasOwn(SYMBOLS, unit) ? SYMBOLS[unit] : unit;
  return `${new Intl.NumberFormat(lang, { maximumSignificantDigits: 12 }).format(x)} ${sym}`.replace(' °', '°');
}
export const CALC_LANGS = ['en', ...Object.keys(WORDS)];
