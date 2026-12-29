// Period words in a recall request become a date range (roadmap 96): "what did we do last Tuesday?" looks at the
// chats of that day, not for the word "Tuesday". The app's ten languages: English, Simplified Chinese, Spanish,
// Portuguese, French, Russian, Japanese, German, Korean, Indonesian. Pure module (no browser or Node APIs), with a
// `now` argument so it can be tested; weeks start on Monday. parseRecallDates returns { from, to, rest, matched }:
// local-time bounds (inclusive), the text with the period words taken out, and what was recognized.
const DAY = 86400000;
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }; // setDate: a DST day is not 24 h
const endOfDay = (t) => startOfDay(addDays(t, 1)) - 1;
const mondayOf = (t) => addDays(startOfDay(t), -((new Date(t).getDay() + 6) % 7));
const startOfMonth = (t) => { const d = new Date(t); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime(); };
const wdOf = (t) => (new Date(t).getDay() + 6) % 7; // 0 = Monday … 6 = Sunday
// The most recent day of that weekday: "last Tuesday" is strictly before today (a week back when today is Tuesday);
// a bare "Tuesday" may be today.
const weekdayBack = (now, wd, strict) => { const back = (wdOf(now) - wd + 7) % 7 || (strict ? 7 : 0); return addDays(startOfDay(now), -back); };
const dayRange = (t) => ({ from: startOfDay(t), to: endOfDay(t) });

// Numbers as words, per language (digits work everywhere). Chinese and Japanese also count with 十: 二十三 = 23.
const NUM = {
  en: { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 },
  es: { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 },
  pt: { um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 },
  fr: { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 },
  ru: { 'один': 1, 'одну': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'шесть': 6, 'семь': 7, 'восемь': 8, 'девять': 9, 'десять': 10 },
  de: { ein: 1, eine: 1, einem: 1, einen: 1, zwei: 2, drei: 3, vier: 4, 'fünf': 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10 },
  id: { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10 },
  ko: { '하루': 1, '이틀': 2, '사흘': 3, '나흘': 4, '닷새': 5, '엿새': 6, '이레': 7 },
};
const CJK_DIGITS = { '零': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
const cjkNum = (s) => {
  if (/^\d+$/.test(s)) return Number(s);
  if (s === '十') return 10;
  const m = /^([一二两三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);
  if (m) return (m[1] ? CJK_DIGITS[m[1]] : 1) * 10 + (m[2] ? CJK_DIGITS[m[2]] : 0);
  return CJK_DIGITS[s] ?? NaN;
};
const numOf = (lang, s) => (/^\d+$/.test(s) ? Number(s) : lang === 'zh' || lang === 'ja' ? cjkNum(s) : NUM[lang]?.[String(s).toLowerCase()] ?? NaN);

// Weekday names, 0 = Monday … 6 = Sunday.
const WD = {
  en: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
  es: ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'],
  pt: ['segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo'],
  fr: ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'],
  ru: ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'],
  de: ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag'],
  id: ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu'],
};
const wdIndex = (lang, name) => {
  const raw = String(name).toLowerCase();
  // NFD would take Hangul syllables apart into jamo (화 -> 화): the CJK lookups use the name as it is.
  if (lang === 'zh') return { '一': 0, '二': 1, '三': 2, '四': 3, '五': 4, '六': 5, '日': 6, '天': 6 }[raw] ?? -1;
  if (lang === 'ja') return '月火水木金土日'.indexOf(raw);
  if (lang === 'ko') return '월화수목금토일'.indexOf(raw);
  const n = raw.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '');
  if (lang === 'ru') return WD.ru.indexOf(n) >= 0 ? WD.ru.indexOf(n) : ['понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу', 'воскресенье'].indexOf(n);
  if (lang === 'de' && n === 'sonnabend') return 5;
  if (lang === 'id' && n === 'ahad') return 6;
  if (lang === 'pt') return WD.pt.indexOf(n.replace(/[- ]feira$/, ''));
  return WD[lang]?.indexOf(n) ?? -1;
};

// The rules, most specific first: a longer phrase wins over a word inside it ("kemarin lusa" over "kemarin",
// "vorgestern" over "gestern", "一昨日" over "昨日"). Each match becomes a range; the earliest in the text decides.
const RULES = [];
const rule = (re, range) => RULES.push({ re, range });
const fixed = (re, daysBack) => rule(re, (_m, now) => dayRange(addDays(startOfDay(now), -daysBack)));
// Today, yesterday, the day before yesterday.
fixed(/\bthe day before yesterday\b/gi, 2);
fixed(/\bvorgestern\b/gi, 2);
fixed(/一昨日/g, 2);
fixed(/前天/g, 2);
fixed(/(?:그저께|그제)/g, 2);
fixed(/(?<!\p{L})позавчера(?!\p{L})/giu, 2); // \b is ASCII-only: Cyrillic needs letter lookarounds
fixed(/\b(?:anteayer|antes de ayer)\b/gi, 2);
fixed(/\banteontem\b/gi, 2);
fixed(/\bavant[- ]hier\b/gi, 2);
fixed(/\b(?:kemarin lusa|kemarin dulu)\b/gi, 2);
fixed(/\byesterday\b/gi, 1);
fixed(/\bgestern\b/gi, 1);
fixed(/昨日/g, 1);
fixed(/昨天/g, 1);
fixed(/어제/g, 1);
fixed(/(?<!\p{L})вчера(?!\p{L})/giu, 1);
fixed(/\bayer\b/gi, 1);
fixed(/\bontem\b/gi, 1);
fixed(/\bhier\b/gi, 1);
fixed(/\bkemarin\b/gi, 1);
rule(/\btoday\b/gi, (_m, now) => dayRange(now));
rule(/\bheute\b/gi, (_m, now) => dayRange(now));
rule(/(?:今日|本日)/g, (_m, now) => dayRange(now));
rule(/今天/g, (_m, now) => dayRange(now));
rule(/오늘/g, (_m, now) => dayRange(now));
rule(/(?<!\p{L})сегодня(?!\p{L})/giu, (_m, now) => dayRange(now));
rule(/\bhoy\b/gi, (_m, now) => dayRange(now));
rule(/\bhoje\b/gi, (_m, now) => dayRange(now));
rule(/\baujourd['’]hui\b/gi, (_m, now) => dayRange(now));
rule(/\bhari ini\b/gi, (_m, now) => dayRange(now));
// This / last week (Monday to Sunday), this / last month.
const thisWeek = (_m, now) => ({ from: mondayOf(now), to: endOfDay(now) });
const lastWeek = (_m, now) => ({ from: addDays(mondayOf(now), -7), to: endOfDay(addDays(mondayOf(now), -1)) });
const thisMonth = (_m, now) => ({ from: startOfMonth(now), to: endOfDay(now) });
const lastMonth = (_m, now) => ({ from: startOfMonth(addDays(startOfMonth(now), -1)), to: startOfMonth(now) - 1 });
rule(/\bthis week\b/gi, thisWeek);
rule(/(?:本周|这周|这个星期|这个礼拜|本星期|本礼拜)/g, thisWeek);
rule(/\besta semana\b/gi, thisWeek);
rule(/\bcette semaine\b/gi, thisWeek);
rule(/(?<!\p{L})на (?:этой|текущей) неделе(?!\p{L})/giu, thisWeek);
rule(/今週/g, thisWeek);
rule(/\bdiese Woche\b/gi, thisWeek);
rule(/(?:이번 주|이번주)/g, thisWeek);
rule(/\b(?:minggu|pekan) ini\b/gi, thisWeek);
rule(/\b(?:last|previous|past) week\b/gi, lastWeek);
rule(/(?:上周|上星期|上个星期|上礼拜|上个礼拜)/g, lastWeek);
rule(/\b(?:la )?semana pasada\b/gi, lastWeek);
rule(/\b(?:na )?semana passada\b/gi, lastWeek);
rule(/\b(?:la )?semaine dernière\b/gi, lastWeek);
rule(/(?<!\p{L})на (?:прошлой|предыдущей) неделе(?!\p{L})/giu, lastWeek);
rule(/先週/g, lastWeek);
rule(/\b(?:letzte|letzter|vergangene) Woche\b/gi, lastWeek);
rule(/(?:지난주|지난 주|저번 주|저번주)/g, lastWeek);
rule(/(?<!hari\s)\b(?:minggu|pekan) (?:lalu|kemarin)\b/gi, lastWeek);
rule(/\bthis month\b/gi, thisMonth);
rule(/(?:本月|这个月)/g, thisMonth);
rule(/\beste mes\b/gi, thisMonth);
rule(/\beste m[eê]s\b/gi, thisMonth);
rule(/\bce mois[- ]ci\b/gi, thisMonth);
rule(/(?<!\p{L})в (?:этом|текущем) месяце(?!\p{L})/giu, thisMonth);
rule(/今月/g, thisMonth);
rule(/\b(?:diesen|diesem) Monat\b/gi, thisMonth);
rule(/(?:이번 달|이번달)/g, thisMonth);
rule(/\bbulan ini\b/gi, thisMonth);
rule(/\b(?:last|previous|past) month\b/gi, lastMonth);
rule(/(?:上个月|上月)/g, lastMonth);
rule(/\b(?:el )?mes pasado\b/gi, lastMonth);
rule(/\b(?:no )?m[eê]s passado\b/gi, lastMonth);
rule(/\b(?:le )?mois dernier\b/gi, lastMonth);
rule(/(?<!\p{L})в (?:прошлом|предыдущем) месяце(?!\p{L})/giu, lastMonth);
rule(/先月/g, lastMonth);
rule(/\b(?:letzten|letztem|vergangenen) Monat\b/gi, lastMonth);
rule(/(?:지난달|지난 달|저번 달|저번달)/g, lastMonth);
rule(/\bbulan (?:lalu|kemarin)\b/gi, lastMonth);
// N days / N weeks ago: the day, or the whole Monday-Sunday week, that far back.
const daysAgo = (lang) => (m, now) => { const n = numOf(lang, m[1]); return Number.isFinite(n) && n >= 0 && n <= 3650 ? dayRange(addDays(startOfDay(now), -n)) : null; };
const weeksAgo = (lang) => (m, now) => { const n = numOf(lang, m[1]); if (!Number.isFinite(n) || n < 0 || n > 520) return null; const start = addDays(mondayOf(now), -7 * n); return { from: start, to: endOfDay(addDays(start, 6)) }; };
const EN_N = '(\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten)';
const ES_N = '(\\d+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)';
const PT_N = '(\\d+|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)';
const FR_N = '(\\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)';
const RU_N = '(\\d+|один|одну|два|две|три|четыре|пять|шесть|семь|восемь|девять|десять)';
const DE_N = '(\\d+|ein|eine|einem|einen|zwei|drei|vier|f[uü]nf|sechs|sieben|acht|neun|zehn)';
const ID_N = '(\\d+|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh)';
const CJK_N = '([0-9一二两三四五六七八九十]+)';
rule(new RegExp(`\\b${EN_N}\\s+days?\\s+ago\\b`, 'gi'), daysAgo('en'));
rule(new RegExp(`${CJK_N}\\s*天(?:以)?前`, 'g'), daysAgo('zh'));
rule(new RegExp(`\\bhace\\s+${ES_N}\\s+d[ií]as?\\b`, 'gi'), daysAgo('es'));
rule(new RegExp(`\\b(?:h[aá]|faz)\\s+${PT_N}\\s+dias?\\b`, 'gi'), daysAgo('pt'));
rule(/\b(\d+)\s+dias?\s+atr[aá]s\b/gi, daysAgo('pt'));
rule(new RegExp(`\\bil y a\\s+${FR_N}\\s+jours?\\b`, 'gi'), daysAgo('fr'));
rule(new RegExp(`(?<!\\p{L})${RU_N}\\s+(?:день|дня|дней)\\s+назад(?!\\p{L})`, 'giu'), daysAgo('ru'));
rule(/(?<!\p{L})день\s+назад(?!\p{L})/giu, (_m, now) => dayRange(addDays(startOfDay(now), -1)));
rule(new RegExp(`${CJK_N}\\s*日前`, 'g'), daysAgo('ja'));
rule(new RegExp(`\\bvor\\s+${DE_N}\\s+Tagen?\\b`, 'gi'), daysAgo('de'));
rule(/(\d+)\s*일\s*전/g, daysAgo('ko'));
rule(/(하루|이틀|사흘|나흘|닷새|엿새|이레)\s*전/g, daysAgo('ko'));
rule(new RegExp(`\\b${ID_N}\\s+hari\\s+(?:yang\\s+)?lalu\\b`, 'gi'), daysAgo('id'));
rule(new RegExp(`\\b${EN_N}\\s+weeks?\\s+ago\\b`, 'gi'), weeksAgo('en'));
rule(new RegExp(`${CJK_N}\\s*(?:周|星期|礼拜)(?:以)?前`, 'g'), weeksAgo('zh'));
rule(new RegExp(`\\bhace\\s+${ES_N}\\s+semanas?\\b`, 'gi'), weeksAgo('es'));
rule(new RegExp(`\\b(?:h[aá]|faz)\\s+${PT_N}\\s+semanas?\\b`, 'gi'), weeksAgo('pt'));
rule(/\b(\d+)\s+semanas?\s+atr[aá]s\b/gi, weeksAgo('pt'));
rule(new RegExp(`\\bil y a\\s+${FR_N}\\s+semaines?\\b`, 'gi'), weeksAgo('fr'));
rule(new RegExp(`(?<!\\p{L})${RU_N}\\s+(?:неделю|недели|недель)\\s+назад(?!\\p{L})`, 'giu'), weeksAgo('ru'));
rule(/(?<!\p{L})неделю\s+назад(?!\p{L})/giu, (_m, now) => { const start = addDays(mondayOf(now), -7); return { from: start, to: endOfDay(addDays(start, 6)) }; });
rule(new RegExp(`${CJK_N}\\s*週間前`, 'g'), weeksAgo('ja'));
rule(new RegExp(`\\bvor\\s+${DE_N}\\s+Wochen\\b`, 'gi'), weeksAgo('de'));
rule(/(\d+)\s*주\s*전/g, weeksAgo('ko'));
rule(new RegExp(`\\b${ID_N}\\s+(?:minggu|pekan)\\s+(?:yang\\s+)?lalu\\b`, 'gi'), weeksAgo('id'));
// A weekday with "last" (the most recent one before today), then a bare weekday (the most recent one, maybe today).
const weekday = (lang, strict) => (m, now) => { const wd = wdIndex(lang, m[1]); return wd >= 0 ? { ...dayRange(weekdayBack(now, wd, strict)), wd: true } : null; };
const wdRule = (lang, source, flags, strict) => rule(new RegExp(source, flags), weekday(lang, strict));
wdRule('en', '\\b(?:on\\s+)?(?:last|previous|past)\\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b', 'gi', true);
wdRule('zh', '上(?:个)?(?:星期|周|礼拜)([一二三四五六日天])', 'g', true);
wdRule('es', '\\b(?:el\\s+)?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\\s+pasado\\b', 'gi', true);
wdRule('pt', '\\b(?:(?:na|no)\\s+)?(segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo)(?:[- ]feira)?\\s+passad[oa]\\b', 'gi', true);
wdRule('fr', '\\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\\s+dernier\\b', 'gi', true);
wdRule('ru', '(?<!\\p{L})в\\s+прошл(?:ый|ую|ее)\\s+(понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье)(?!\\p{L})', 'giu', true);
wdRule('ja', '先週の([月火水木金土日])曜?日?', 'g', true);
wdRule('de', '\\b(?:letzten|letzte|letztem)\\s+(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag)\\b', 'gi', true);
wdRule('ko', '지난\\s*(월|화|수|목|금|토|일)요일', 'g', true);
wdRule('id', '\\b(?:hari\\s+)?(senin|selasa|rabu|kamis|jumat|jum[\'’]at|sabtu|minggu|ahad)\\s+(?:lalu|kemarin)\\b', 'gi', true);
wdRule('en', '\\b(?:on\\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b', 'gi', false);
wdRule('zh', '(?:星期|周|礼拜)([一二三四五六日天])', 'g', false);
wdRule('es', '\\b(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\\b', 'gi', false);
wdRule('pt', '\\b(segunda(?:[- ]feira)?|ter[cç]a(?:[- ]feira)?|quarta(?:[- ]feira)?|quinta(?:[- ]feira)?|sexta(?:[- ]feira)?|s[aá]bado|domingo)\\b', 'gi', false);
wdRule('fr', '\\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\\b', 'gi', false);
wdRule('ru', '(?<!\\p{L})(понедельник|вторник|среда|четверг|пятница|суббота|воскресенье)(?!\\p{L})', 'giu', false);
wdRule('ja', '([月火水木金土日])曜日', 'g', false);
wdRule('de', '\\b(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag)\\b', 'gi', false);
wdRule('ko', '(월|화|수|목|금|토|일)요일', 'g', false);
wdRule('id', '\\b(senin|selasa|rabu|kamis|jumat|sabtu|minggu|ahad)\\b', 'gi', false);

// An explicit from/to the model gave (a date like 2026-12-15, or a timestamp): the local day's start, or its end.
export function dateBound(v, end = false) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v).trim());
  const t = (m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(String(v))).getTime();
  return Number.isFinite(t) ? (end ? endOfDay(t) : startOfDay(t)) : null;
}

// Little words left dangling where a period was taken out ("what did we do on" -> "what did we do"). Articles stay:
// "the palette we picked last Tuesday" keeps its "the".
const EDGE = '(?:on|in|at|of|from|and|or|about|untuk|pada|di|en|am|im|в|на|за|の|に|에서|에)';
// "since Tuesday" goes on to now, "before Tuesday" ends there, "Monday to Wednesday" and "yesterday and today" are both and what is
// between. Only the day itself was searched.
const SINCE = [/(?:^|[\s,(])(?:(?:ever )?since|seit(?: dem)?|depuis|desde(?: el| la)?|sejak|с|自从|自|从)\s*$/iu, /^\s*(?:以来|以降|から|以后|开始|부터|이후)/u];
const BEFORE = [/(?:^|[\s,(])(?:before|vor(?: dem)?|avant|antes d[eo]l?|sebelum|до)\s*$/iu, /^\s*(?:以前|より前|之前|이전)/u];
const AND_ON = /^[\s,]*(?:and|or|to|until|till|through|-|–|bis(?: zum)?|und|oder|y|o|a|al|hasta(?: el)?|e|ou|até|et|à|au|jusqu['’]à|sampai|hingga|dan|atau|и|или|по|到|至|和|から|と|부터|에서|과|와)[\s,]*$/iu;
const GERMAN = /(?:^|\s)(?:was|wir|ich|haben|habe|hast|ist|sind|der|das|und|über|von|mit|ein|eine|einen|war|waren|nicht|wie|wo|wer|wann|im|den|dem|steht|gibt)(?=\s|$)/i; // ("hier" is "here" there, and yesterday in French)
export function parseRecallDates(text, { now = Date.now() } = {}) {
  const src = String(text || '');
  const matches = [];
  for (const { re, range } of RULES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src))) {
      const r = /^hier$/i.test(m[0]) && GERMAN.test(src) ? null : range(m, now);
      if (r) matches.push({ start: m.index, end: m.index + m[0].length, text: m[0], ...r });
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  }
  if (!matches.length) return { from: null, to: null, rest: src, matched: [] };
  matches.sort((a, b) => a.start - b.start || b.end - a.end);
  let rest = ''; let pos = 0; const used = []; const taken = [];
  for (const m of matches) {
    if (m.start < pos) continue; // inside a longer phrase already taken out
    const [sb, sa] = SINCE; const [bb, ba] = BEFORE; const front = src.slice(pos, m.start); const back = src.slice(m.end); let hit;
    if (!taken.length || !AND_ON.test(front)) { // (the word goes along with its day)
      if ((hit = sb.exec(front))) { m.start = pos + hit.index; m.to = null; } else if ((hit = sa.exec(back)) && !/^\s*(?:から|부터)/u.test(back)) { m.end += hit[0].length; m.to = null; } else if ((hit = bb.exec(front))) { m.start = pos + hit.index; m.to = m.from - 1; m.from = null; } else if ((hit = ba.exec(back))) { m.end += hit[0].length; m.to = m.from - 1; m.from = null; } else if ((hit = sa.exec(back)) && !matches.some((x) => x.start >= m.end)) { m.end += hit[0].length; m.to = null; }
    } else if (taken.at(-1).to != null && m.from != null) { const a = taken.at(-1); if (a.wd && m.wd && a.from > m.from) { a.from = addDays(a.from, -7); a.to = m.to; } a.from = Math.min(a.from ?? m.from, m.from); a.to = Math.max(a.to, m.to); pos = m.end; used.push(m.text); continue; }
    rest += `${src.slice(pos, m.start)} `;
    pos = m.end;
    used.push(m.text); taken.push(m);
  }
  rest += src.slice(pos);
  rest = rest.replace(/\s+/g, ' ').trim()
    .replace(new RegExp(`^${EDGE}\\s+`, 'i'), '')
    .replace(new RegExp(`\\s+${EDGE}$`, 'i'), '')
    .replace(new RegExp(`^${EDGE}$`, 'i'), '')
    .trim();
  return { from: taken[0].from, to: taken[0].to, rest, matched: used };
}
