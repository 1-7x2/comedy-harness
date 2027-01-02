// When a reminder comes up, from the words people use: "17:00", "tomorrow at 9", "in 20 minutes", "friday 3 pm", "2027-01-31 08:30". A small
// model often hands over what the user wrote, in the user's language, so the words of the app's ten languages are known here, too: "morgen um
// 9 Uhr", "demain à 15h", "20分後". Days and months come from the system's own names (Intl). Times are the ones of this computer's clock.
const LANGS = ['en', 'de', 'fr', 'es', 'pt', 'id', 'ru', 'ja', 'ko', 'zh-CN'];
const flat = (t) => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[’`´]/g, "'").replace(/\s+/g, ' ').trim();
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LATIN = /[\p{Script=Latin}\p{Script=Cyrillic}]/u;
// One of these words, as a word of its own where the writing has spaces
const made = new Map(); const re = (key, make) => { let r = made.get(key); if (!r) made.set(key, r = new RegExp(make(), 'u')); return r; }; // (each made once, when it is first needed)
const any = (list) => { const words = [...new Set(list)].sort((a, b) => b.length - a.length); const spaced = words.filter((w) => LATIN.test(w)); const rest = words.filter((w) => !LATIN.test(w)); return `(?:${[spaced.length && `(?<![\\p{L}\\d])(?:${spaced.map(esc).join('|')})(?!\\p{L})`, rest.map(esc).join('|')].filter(Boolean).join('|')})`; }; // (the edges stand there once: for every word of its own, making the pattern took a second)

const names = (part, count, date) => { const map = new Map(); for (const lang of LANGS) for (const width of ['long', 'short']) { const f = new Intl.DateTimeFormat(lang, { [part]: width }); for (let i = 0; i < count; i++) { const n = flat(f.format(date(i))).replace(/\.$/, ''); if (n.length > 1 || !LATIN.test(n)) map.set(n, i); } } return map; };
let WEEKDAYS = null; let MONTHS = null;
function calendar() { // (made when the first reminder needs it: the app's start doesn't wait for it)
  if (WEEKDAYS) return; WEEKDAYS = names('weekday', 7, (i) => new Date(2026, 0, 4 + i)); // (4 January 2026 was a Sunday)
  for (const [w, i] of [['월요일', 1], ['화요일', 2], ['수요일', 3], ['목요일', 4], ['금요일', 5], ['토요일', 6], ['일요일', 0], ['lundi', 1], ['понедельник', 1], ['среду', 3], ['пятницу', 5], ['субботу', 6], ['tues', 2], ['thurs', 4], ['samstag', 6], ['sonnabend', 6]]) WEEKDAYS.set(w, i);
  for (const w of [...WEEKDAYS.keys()]) if (!LATIN.test(w) && w.length === 1) WEEKDAYS.delete(w); // ("日" alone is a day of the month)
  MONTHS = names('month', 12, (i) => new Date(2026, i, 15)); for (const w of [...MONTHS.keys()]) if (/\d/.test(w) || !LATIN.test(w)) MONTHS.delete(w); // ("1月" is read with its number)
  ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'].forEach((w, i) => MONTHS.set(w, i));
}

const DAYS = [
  [0, ['today', 'heute', "aujourd'hui", 'hoy', 'hoje', 'hari ini', 'сегодня', '今日', 'きょう', '오늘', '今天']],
  [2, ['day after tomorrow', 'the day after tomorrow', 'übermorgen', 'après-demain', 'pasado mañana', 'depois de amanhã', 'lusa', 'послезавтра', '明後日', 'あさって', '모레', '后天']],
  [1, ['tomorrow', 'tmrw', 'demain', 'amanhã', 'besok', 'завтра', '明日', 'あした', '내일', '明天']],
];
// Parts of the day: when it is, and whether a small number with it is in the afternoon ("8 in the evening").
const PARTS = [
  ['09:00', false, ['in the morning', 'morning', 'früh', 'vormittag', 'vormittags', 'matin', 'le matin', 'du matin', 'de la mañana', 'por la mañana', 'da manhã', 'de manhã', 'manhã', 'pagi', 'утром', 'утра', '朝', '午前', '아침', '오전', '早上', '上午']],
  ['12:00', true, ['at noon', 'noon', 'midday', 'mittag', 'mittags', 'midi', 'mediodía', 'al mediodía', 'meio-dia', 'siang', 'в полдень', 'полдень', '正午', '昼', '정오', '中午']],
  ['15:00', true, ['in the afternoon', 'afternoon', 'nachmittag', 'nachmittags', 'après-midi', "l'après-midi", "de l'après-midi", 'de la tarde', 'por la tarde', 'da tarde', 'à tarde', 'sore', 'днем', 'днём', 'дня', '午後', '오후', '下午']],
  ['20:00', true, ['tonight', 'this evening', 'in the evening', 'evening', 'at night', 'night', 'heute abend', 'abend', 'abends', 'ce soir', 'soir', 'du soir', 'le soir', 'esta noche', 'de la noche', 'por la noche', 'hoje à noite', 'esta noite', 'da noite', 'à noite', 'malam', 'nanti malam', 'вечером', 'вечера', '今夜', '今晩', '夜', '오늘 밤', '저녁', '밤', '今晚', '晚上']],
  ['00:00', false, ['at midnight', 'midnight', 'mitternacht', 'minuit', 'medianoche', 'meia-noite', 'tengah malam', 'полночь', '真夜中', '자정', '午夜']],
];
const UNITS = [
  [1000, ['s', 'sec', 'secs', 'second', 'seconds', 'sekunde', 'sekunden', 'seconde', 'secondes', 'segundo', 'segundos', 'detik', 'секунд', 'секунду', 'секунды', '秒', '초']],
  [60e3, ['m', 'min', 'mins', 'minute', 'minutes', 'minuten', 'minuto', 'minutos', 'menit', 'мин', 'минут', 'минуту', 'минуты', '分間', '分钟', '分鐘', '分', '분']],
  [36e5, ['h', 'hr', 'hrs', 'hour', 'hours', 'stunde', 'stunden', 'std', 'heure', 'heures', 'hora', 'horas', 'jam', 'час', 'часа', 'часов', '時間', '小时', '小時', '시간']],
  [864e5, ['d', 'day', 'days', 'tag', 'tage', 'tagen', 'jour', 'jours', 'día', 'días', 'dia', 'dias', 'hari', 'день', 'дня', 'дней', '日間', '日', '天', '일']],
  [6048e5, ['w', 'week', 'weeks', 'woche', 'wochen', 'semaine', 'semaines', 'semana', 'semanas', 'minggu', 'неделю', 'недели', 'недель', '週間', '周', '주일', '주']],
  ['month', ['month', 'months', 'monat', 'monate', 'monaten', 'mois', 'mes', 'meses', 'mês', 'bulan', 'месяц', 'месяца', 'месяцев', 'か月', 'ヶ月', '个月', '개월', '달']],
];
const unitOf = (w) => UNITS.find(([, l]) => l.includes(w))?.[0];
const UNIT = UNITS.flatMap(([, l]) => l).sort((a, b) => b.length - a.length).map(esc).join('|');
const ONE = { a: 1, an: 1, one: 1, ein: 1, eine: 1, einer: 1, einem: 1, un: 1, une: 1, una: 1, um: 1, uma: 1, satu: 1, half: 0.5, 'half a': 0.5, 'half an': 0.5, 'a half': 0.5, 'einer halben': 0.5, 'une demi': 0.5, 'une demi-': 0.5, media: 0.5, meia: 0.5, setengah: 0.5, 'пол': 0.5, two: 2, zwei: 2, deux: 2, dos: 2, dois: 2, duas: 2, dua: 2, three: 3, drei: 3, trois: 3, tres: 3, 'três': 3, tiga: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
const NUMBER = `\\d+(?:[.,]\\d+)?|${Object.keys(ONE).sort((a, b) => b.length - a.length).map((w) => `${esc(w)}(?= |$|-)`).join('|')}`;
const SPAN = new RegExp(`(?<![\\p{L}\\d])(${NUMBER})[ -]?(${UNIT})(?![\\p{L}]*[\\p{Script=Latin}\\p{Script=Cyrillic}])`, 'gu');
const AROUND = new RegExp(`^(?:${any(['in', 'after', 'within', 'nach', 'dans', 'en', 'dentro de', 'daqui a', 'em', 'dalam', 'через', 'and', 'und', 'et', 'y', 'e', 'dan', 'и', 'from now', 'lagi', "d'ici", 'time', '後', 'あと', '后', '후', '뒤', '以后', '之后', 'later', 'от сейчас', ',', '+'])}|\\s)*$`, 'u');

// "in 1 hour and 30 minutes" -> the moment, or 0 when it is no span of time
function afterSpan(t, now) {
  let left = t; let ms = 0; let months = 0; let found = false;
  left = left.replace(/(\d+) ?h ?(\d{1,2})(?![\d:])(?: ?(?:m|min|minutes?))?$/u, (_, h, m) => { ms += h * 36e5 + m * 60e3; found = true; return ' '; });
  left = left.replace(SPAN, (_, n, u) => { const many = ONE[n] ?? Number(n.replace(',', '.')); const size = unitOf(u); if (size === 'month') months += many; else ms += many * size; found = true; return ' '; });
  if (!found || !AROUND.test(left)) return 0; const d = new Date(now); if (months) d.setMonth(d.getMonth() + Math.round(months)); return +d + ms;
}
const two = (n) => String(n).padStart(2, '0');

let SMALL = null;
// { at } in ms, or { error } in words for the model. now: ms.
export function momentOf(text, now = Date.now()) {
  calendar(); const said = String(text ?? '').trim(); const bad = (why) => ({ error: `${why} Say it like "17:00", "tomorrow 9:00", "friday 15:00", "in 20 minutes" or "2027-01-31 08:30". It is ${new Date(now).toString().slice(0, 21)} now.` }); if (!said) return bad('when is required: when the reminder comes up.');
  const past = (at, dayOnly) => (at > now ? { at } : dayOnly ? null : bad(`"${said.slice(0, 80)}" is in the past.`));
  if (/^\d{4}-\d{1,2}-\d{1,2}[T ]\d{1,2}:\d{2}.*(?:z|[+-]\d{2}:?\d{2})$/i.test(said)) { const at = Date.parse(said.replace(' ', 'T')); return Number.isFinite(at) ? past(at) : bad(`"${said}" is not a date.`); } // (with a time zone of its own)
  let t = flat(said); const soon = afterSpan(t, now); if (soon) return soon > now ? { at: soon } : bad(`"${said}" is no time from now.`);
  const take = (re) => { const m = re.exec(t); if (m) t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`; return m; };
  // ---- the day
  let day = null; let named = false; const today = new Date(now); today.setHours(0, 0, 0, 0); const plus = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return d; }; let m;
  const dated = (y, mo, d) => { const x = new Date(y ?? today.getFullYear(), mo, d); if (x.getMonth() !== mo || x.getDate() !== d) return null; if (y === undefined && x < today) x.setFullYear(x.getFullYear() + 1); named = true; return x; };
  if ((m = take(/(\d{4})[-/.年] ?(\d{1,2})[-/.月] ?(\d{1,2})(?:日|t(?=\d))?/u))) day = dated(+m[1], m[2] - 1, +m[3]); else if ((m = take(/(\d{1,2}) ?[月월] ?(\d{1,2}) ?[日일]?/u))) day = dated(undefined, m[1] - 1, +m[2]); else if ((m = take(/(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4})?(?!\d)/u))) day = dated(m[3] ? +m[3] : undefined, m[2] - 1, +m[1]);
  const MONTH = () => any([...MONTHS.keys()]); if (!day && !m) { if ((m = take(re('day month', () => `(\\d{1,2})(?:st|nd|rd|th|er|\\.)? ?(?:de |of )?(${MONTH()})\\.?(?:,? ?(?:de )?(\\d{4}))?`)))) day = dated(m[3] ? +m[3] : undefined, MONTHS.get(m[2]), +m[1]); else if ((m = take(re('month day', () => `(${MONTH()})\\.? (\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])(?:,? (\\d{4}))?`)))) day = dated(m[3] ? +m[3] : undefined, MONTHS.get(m[1]), +m[2]); }
  if (m && !day) return bad(`"${said.slice(0, 80)}" has a date that doesn't exist.`);
  if (!day && (m = take(re('in two days', () => any(DAYS[1][1]))))) { day = plus(2); named = true; } if (!day && (m = take(/mañana(?= (?:a|por|de|\d)|$)|^mañana/u))) { day = plus(1); named = true; } // ("de la mañana" is the morning)
  if (!day && /morgen/u.test(t)) { const early = /morgen ?(?:früh|vormittag)|(?:heute|diesen) morgen/u.test(t); if (take(/(?<!\p{L})morgen(?!\p{L})/u)) { day = early && /heute|diesen/.test(t) ? plus(0) : plus(1); named = true; } }
  if (!day) for (const [n, words] of [DAYS[2], DAYS[0]]) if (take(re(`day ${n}`, () => any(words)))) { day = plus(n); named = true; break; }
  if (!day && (m = take(re('weekday', () => `(?:(next|nächsten?|kommenden?|prochain|próximo|следующ\\p{L}*|来週の?|下周?|다음 ?주?) ?)?(${any([...WEEKDAYS.keys()])})`)))) { const n = (WEEKDAYS.get(m[2]) - today.getDay() + 7) % 7; day = plus(n); named = true; day.again = n === 0; }
  // ---- the time
  let part = null; for (const [at, late, words] of PARTS) { if (take(re(`part ${at}`, () => any(words)))) { part = { at, late }; break; } }
  let time = null; let open = false;
  if ((m = take(/(?<!\d)(\d{1,2})[:.h時点시](\d{2})(?:分|분)?(?::\d{2})? ?(a\.?m\.?|p\.?m\.?)?(?![\d])/u)) || (m = take(/(?<!\d)(\d{1,2}) ?[時点시] ?(\d{1,2}) ?[分분]/u)) || (m = take(/(?<!\d)(\d{1,2})()(?: ?(a\.?m\.?|p\.?m\.?)(?!\p{L})| ?(?:uhr|h|heures?|horas?|o'clock|часов|часа|час|時|点|시)(?!\p{L}))/u)) || (m = take(/(?<![\d.:])(?:at |um |à |a las |às |jam |pukul |в )?(\d{1,2})()(?![\d:])/u))) {
    let h = Number(m[1]); const min = Number(m[2] || 0); const half = String(m[3] || '').replace(/\./g, ''); if (h > 24 || min > 59 || (half && (h < 1 || h > 12))) return bad(`"${m[0].trim()}" is no time.`);
    if (half) h = (h % 12) + (half === 'pm' ? 12 : 0); else if (part?.late && h < 12) h += 12; else if (part?.at === '00:00' && h === 12) h = 0; else open = !m[2] && h >= 1 && h <= 11 && !part && !/uhr|h|heure|hora|час|時|点|시/u.test(m[0]); if (h === 24) h = 0; time = [h, min];
  } else if (part) time = part.at.split(':').map(Number);
  const rest = t.replace(SMALL ||= new RegExp(any(['at', 'on', 'by', 'the', 'this', 'next', 'coming', 'am', 'um', 'im', 'den', 'dem', 'der', 'uhr', 'à', 'a', 'le', 'la', 'las', 'los', 'el', 'às', 'as', 'na', 'no', 'em', 'de', 'du', 'pada', 'hari', 'jam', 'pukul', 'в', 'во', 'на', 'に', 'の', 'は', '에', '在', '的', 'hours', 'hrs', 'sharp', "o'clock", 'please']), 'gu'), ' ').replace(/[\s,;.!?()"]+/g, '');
  if (rest || (!day && !time)) return bad(`"${said.slice(0, 80)}" is not a time I know.`);
  const set = (d, h, mi) => { const x = new Date(d); x.setHours(h, mi, 0, 0); return +x; };
  if (!time) { const at = set(day, 9, 0); return past(at, true) || (day.again ? { at: set(plus(7), 9, 0) } : bad(`"${said.slice(0, 80)}" needs a time, too.`)); }
  if (day) { let at = set(day, ...time); if (at <= now && open && time[0] < 12) at = set(day, time[0] + 12, time[1]); if (at <= now && day.again) at = set(plus(7), ...time); return past(at); }
  // Only a time: the next one that comes. "at 5" is the 5 that is next while people are awake.
  const tries = [0, 1].flatMap((n) => (open ? [time[0], time[0] + 12].filter((h) => h >= 7 && h <= 22) : [time[0]]).map((h) => set(plus(n), h, time[1]))).sort((a, b) => a - b); void named; return { at: tries.find((x) => x > now) };
}

// Is a day of the week named in it, in any of the languages?
export const saysWeekday = (text) => { calendar(); return re('a weekday', () => any([...WEEKDAYS.keys()])).test(flat(text)); };

// "every monday", "jeden Tag", "cada mañana", "毎週月曜日" in what the user wrote -> those words, or ''. (Not "every customer".)
const EACH = ['every', 'each', 'jeden', 'jede', 'jedes', 'cada', 'todos los', 'todas las', 'chaque', 'tous les', 'toutes les', 'todo', 'toda', 'todos os', 'todas as', 'setiap', 'tiap', 'каждый', 'каждую', 'каждое', 'каждые'];
export function saysAgain(text) {
  calendar(); const t = flat(text).slice(0, 2000); const m = re('again', () => `(?<![\\p{L}\\d])(?:${EACH.join('|')}) (?:single |other |\\d+ )?(?:${any([...WEEKDAYS.keys(), ...UNITS.slice(1).flatMap(([, l]) => l).filter((w) => LATIN.test(w) && w.length > 2), ...PARTS.flatMap(([, , l]) => l).filter((w) => LATIN.test(w) && !w.includes(' ')), 'weekday', 'weekdays', 'workday', 'noche', 'noite', 'utro', 'утро', 'вечер', 'morgen'])})|(?<![\\p{L}])(?:daily|weekly|monthly|hourly|(?:on )?weekdays|täglich|wöchentlich|monatlich|werktags|diariamente|semanalmente|quotidiennement|ежедневно|еженедельно|ежемесячно)(?!\\p{L})|毎(?:日|週|朝|晩|月)|每(?:天|日|周|週|星期|月|个月|個月|早|晚)|(?:매일|매주|매달)|(?:요일|날|아침|저녁)마다`).exec(t); return m ? m[0].trim() : '';
}

// "every day at 9", "weekdays 7:30", "every monday 8:00": how often, as an automation is told (public/automationtool.js scheduleOf), or null.
export function oftenOf(text) {
  const t = flat(text); const at = /(\d{1,2}[:.h]\d{2}(?: ?[ap]\.?m\.?)?|\d{1,2} ?[ap]\.?m\.?|(?<=\bat )\d{1,2}(?![\d:]))/u.exec(t)?.[1]; const time = at ? { time: /^\d{1,2}$/.test(at) ? `${two(at)}:00` : at.replace(/\./g, at.includes('m') ? '' : ':').replace('h', ':') } : {}; const body = (at ? t.replace(at, ' ') : t).replace(/\b(?:at|on)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const m = /^(?:every|each|daily|hourly|weekly|monthly|weekdays?|weekends?|workdays?)\b ?(.*)$/u.exec(body); if (!m) return null; const head = body.split(' ')[0]; const rest = m[1].trim(); if (head !== 'every' && head !== 'each') return { every: head, ...(rest ? { days: rest } : {}), ...time };
  const often = rest.replace(/^single\s+/u, '') || 'day'; const part = { evening: '20:00', night: '21:00', afternoon: '15:00', noon: '12:00' }[often];
  return { every: part ? 'day' : often, ...(part ? { time: part } : {}), ...time };
}
export const momentText = (at, now = Date.now()) => { const min = Math.round((at - now) / 60e3); const far = min < 1 ? 'in a few seconds' : min < 60 ? `in ${min} minute${min === 1 ? '' : 's'}` : min < 2880 ? `in ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `in ${Math.round(min / 1440)} days`; 
  // "today at 23:00": a small model read "Saturday, 2 January 2027 at 23:00" as tomorrow
  const d = new Date(at); const day = new Date(now); day.setHours(0, 0, 0, 0); const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - day) / 864e5); const date = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); const clock = `${two(d.getHours())}:${two(d.getMinutes())}`;
  return days === 0 ? `today at ${clock} (${date}, ${far})` : days === 1 ? `tomorrow at ${clock} (${date}, ${far})` : `${date} at ${clock} (${far})`; };
