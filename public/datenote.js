// Today's date for the AI, sent with the newest message only when the answer could need it. It used to come with every
// message as "[Today: …]", so even a "hi" was answered with "you're setting today as Wednesday, December 16, 2026": the
// model took it for something the user had typed. Now it is left out of greetings, thanks and small talk, and where it
// does go along, it says who wrote it and that it is not worth a mention by itself. The time of day goes with it only when
// a message is about that (public/clocknote.js).
import { asksClock, clockNote } from './clocknote.js';
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const SMALL = [
  // longest first, so "how are you today" goes as a whole and "today" isn't left over
  'how (?:are|r) (?:you|u|ya)(?: doing| feeling)?(?: today| now)?', 'how(?:[\'’]?s| is) (?:it going|everything|life|your day)(?: today)?', 'how have you been', 'how do you do', '(?:what[\'’]?s|whats|wass?)\\s?up', 'good (?:morning|afternoon|evening|night|day)', 'nice to meet you', 'thank you(?: so much| very much)?', 'thanks(?: a lot| so much)?', 'many thanks', 'got it', 'i see', 'go (?:on|ahead)', 'never ?mind', 'my bad', 'see (?:you|ya)(?: later| soon| tomorrow)?', 'no problem', 'sounds good', 'well done', 'good (?:job|bot|one)',
  'hi+|hello+|he+y+|hiya|yo|sup|howdy|greetings|morning|gm|gn|thx|ty|tysm|ok(?:ay|ie)?|kk?|cool|nice|great|good|awesome|amazing|perfect|sure|yes|yeah|yep|yup|no|nope|lol|lmao|rofl|(?:ha){2,}h?|(?:he){2,}|wow|bye+|goodbye|cya|please|pls|there|everyone|all|friend|buddy|bro|dude|man|again|test(?:ing)?|continue|sorry|oops|hmm+|so|and|the|a|is|it|that|this|you|too|very|much|just|am|i|im|fine|well',
  'muchas gracias|gracias|buen[oa]s (?:d[ií]as|tardes|noches)|buenas|hola|qu[eé] tal(?: est[aá]s)?|c[oó]mo (?:est[aá]s?|va|te va)(?: hoy)?|vale|bien|genial|s[ií]|adi[oó]s|hasta luego|chao|(?:ja){2,}|contin[uú]a|sigue|por favor',
  'muito obrigad[oa]|obrigad[oa]|bom dia|boa (?:tarde|noite)|tudo (?:bem|bom)(?: com voc[eê])?|como (?:vai|voc[eê] est[aá])(?: hoje)?|ol[aá]|oi+|valeu|beleza|legal|sim|n[aã]o|tchau|at[eé] logo|k{3,}|rs+',
  'merci(?: beaucoup| bien)?|bonjour|bonsoir|salut|coucou|(?:comment )?[cç]a va(?: aujourd[\'’]hui)?|comment (?:vas[ -]tu|allez[ -]vous|tu vas)|d[\'’]accord|super|oui|non|au revoir|[aà] bient[oô]t|mdr|s[\'’]il (?:te|vous) pla[iî]t',
  'большое спасибо|спасибо(?: большое)?|привет(?:ик)?|здравствуй(?:те)?|добр(?:ое утро|ый (?:день|вечер))|как (?:дела|ты|поживаешь)(?: сегодня)?|хорошо|ладно|да|нет|пока|до свидания|(?:ха|ах){2,}а?|продолжай|пожалуйста',
  'vielen dank|danke(?:sch[oö]n)?|guten (?:morgen|tag|abend)|gute nacht|wie geht(?:[\'’]?s| es)(?: dir| ihnen)?(?: heute)?|hallo|moin|servus|gut|toll|prima|ja|nein|tsch[uü]ss?|auf wiedersehen|weiter|bitte',
  'terima kasih(?: banyak)?|(?:ter)?makasih|selamat (?:pagi|siang|sore|malam)|apa kabar(?:mu| kamu)?(?: hari ini)?|gimana kabar(?:nya|mu)?|halo|hai|pagi|oke?|sip|mantap|baik|iya|ya|tidak|nggak|gak|dadah|sampai jumpa|(?:wk){2,}w?|lanjut(?:kan)?|tolong',
];
const SMALL_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${SMALL.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
// (No spaces between words: these are taken out wherever they stand.)
const SMALL_CJK = /早上好|晚上好|下午好|中午好|你好吗|最近怎么样|最近怎麼樣|你好|您好|哈[喽嘍啰]|早安|午安|晚安|谢谢[你您]?|謝謝[你您]?|多[谢謝]|好的|可以|再[见見]|拜拜|[继繼][续續]|在[吗嗎]|[哈呵嘿嗨嗯好对對行是]+|こんにち[はわ]|こんばん[はわ]|おはよう(?:ございます)?|お?元気(?:です)?か?|ありがとう(?:ございます|ございました)?|おやすみ(?:なさい)?|さようなら|了解(?:です)?|よろしく(?:お願いします)?|続けて(?:ください)?|お願いします|はい|いいえ|うん|やあ|笑|[wｗ]{2,}|안녕(?:하세요|히 가세요|히 계세요)?|좋은 아침(?:이에요|입니다)?|(?:잘|어떻게) 지내(?:세요|요|니)?|고마워요?|감사(?:합니다|해요)|알겠(?:어요?|습니다)|잘 자요?|좋아요?|네|응|아니요?|[ㅋㅎ]+|계속(?:해 ?줘|하세요)?/gu;
// A moment for what models read: "Thu Dec 31 2026, 18:05". The system's own way ("1/2/2027, 18.05.00") leaves open which is the month.
export const momentFor = (at) => { const d = new Date(at); return `${d.toDateString()}, ${d.toTimeString().slice(0, 5)}`; };
export function smallTalk(text) {
  const rest = String(text || '').replace(/\p{Extended_Pictographic}|[\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]/gu, ' ').replace(SMALL_CJK, ' ').replace(SMALL_RE, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (!rest) return true;
  return !/\d/.test(rest) && (cjk.test(rest) ? rest.replace(/\s/g, '').length <= 2 : !/\s/.test(rest)) && rest !== String(text).trim().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); // "hi Claude": a name beside a greeting
}
// Words about time, in the app's 10 languages: with one of them the date is always sent.
const TIME = new RegExp([
  '(?<![\\p{L}])(?:today|tonight|tomorrow|yesterday|now(?:adays)?|current(?:ly)?|latest|newest|recent(?:ly)?|date[ds]?|days?|weeks?|weekends?|weekdays?|months?|monthly|years?|hours?|time|when|until|since|ago|age|aged|old(?:er)?|deadlines?|schedules?|calendars?|birthdays?|born|anniversary|holidays?|christmas|season|news|weather|this|next|last|upcoming|still|already|version|releas(?:e[ds]?|ing)|mon|tues?|wednes|thurs?|fri|satur|sun)(?:day)?s?(?![\\p{L}])',
  '(?<![\\p{L}])(?:january|february|march|april|may|june|july|august|september|october|november|december)(?![\\p{L}])',
  'hoy|ma[ñn]ana|ayer|ahora|actual|reciente|[uú]ltim|fecha|semana|\\bmes(?:es)?\\b|\\ba[ñn]os?\\b|cu[aá]ndo|cumplea[ñn]os|edad|noticias|clima|pr[oó]xim|noche',
  'hoje|amanh[aã]|ontem|agora|atual|recente|\\bdatas?\\b|\\bm[eê]s(?:es)?\\b|\\banos?\\b|quando|anivers[aá]rio|idade|not[ií]cias|\\btempo\\b',
  'aujourd|demain|\\bhier\\b|maintenant|actuel|r[eé]cent|derni[eè]r|semaine|\\bmois\\b|\\bans?\\b|ann[eé]e|quand|anniversaire|[aâ]ge|actualit|m[eé]t[eé]o|prochain',
  'сегодня|завтра|вчера|сейчас|теперь|текущ|последн|недавн|дат[аыуе]|недел|месяц|\\sгод|лет(?![\\p{L}])|когда|рожден|возраст|новост|погод|следующ',
  'heute|morgen(?!s?\\s*$)|gestern|jetzt|aktuell|neu(?:e|est)|k[uü]rzlich|datum|\\btage?\\b|woche|monat|\\bjahr|wann|geburtstag|alter|nachrichten|wetter|n[aä]chst|letzt',
  'hari ini|besok|kemarin|sekarang|terbaru|terkini|tanggal|minggu|bulan|tahun|kapan|ulang tahun|umur|berita|cuaca|jadwal|depan|lalu',
  '今天|明天|昨天|今日|明日|昨日|现在|現在|目前|最新|最近|日期|星期|周末|週末|月|年|什么时候|何时|生日|年龄|新闻|天气|下[个週周]|上[个週周]|今|いつ|日付|曜日|先週|来週|今週|誕生日|年齢|ニュース|天気',
  '오늘|내일|어제|지금|현재|최신|최근|날짜|요일|주말|이번|다음|지난|언제|생일|나이|뉴스|날씨|올해|작년|내년',
].join('|'), 'iu');
const ASKS = /[?？]|^\s*(?:who|what|which|where|how|is|are|was|were|did|does|do|has|have|can|will|qui[eé]n|qu[eé]|d[oó]nde|cu[aá]nt|quem|qual|onde|quant|qui|quel|o[uù]|combien|кто|что|где|сколько|wer|was|welche|wo|wie|siapa|apa|mana|berapa)(?![\p{L}])/iu;
// chat: plain talk (chat mode, or a message the light prompt answers), where a joke or a chat needs no date.
export function needsDate(text, { chat = false } = {}) {
  const t = String(text || '');
  if (smallTalk(t)) return false;
  if (!chat) return true; // work on files: a changelog line, a copyright year, a file name may need it
  if (/\d/.test(t) || TIME.test(t) || asksClock(t)) return true;
  return ASKS.test(t) && (cjk.test(t) ? t.length >= 6 : t.trim().split(/\s+/).length >= 4);
}
// Words that mark a message as work on files, code, the web or the PC (not plain talk): shared by the app
// (public/app.js lightTurn / buildMessages) and the terminal (cli.js) when deciding whether today's date may matter.
// Small talk, or a plain question: what it is about is in the message itself. ("turn 2", "the other one" and "go" are not: they may be about a
// job.) For the terminal's light turn (cli.js).
const PLAIN_ASK = /[?？؟]\s*$|^[\s¿¡]*(?:(?:hey|hi|hello|so|and|but|ok|okay|well|pls|please|dan|terus|y|e|et|und|а|и)[\s,]+)*(?:what|whats|why|how|hows|who|whos|when|where|which|is|are|was|were|does|did|can|could|would|should|tell me|explain|define|describe|compare|translate|give me|apa|kenapa|mengapa|bagaimana|gimana|siapa|kapan|di ?mana|berapa|jelaskan|ceritakan|terjemahkan|qu[ée]|por ?qu[ée]|c[óo]mo|qui[ée]n|cu[áa]ndo|d[óo]nde|cu[áa]l|cu[áa]nt[oa]s?|expl[íi]ca\p{L}*|cu[ée]nta\p{L}*|traduce|pourquoi|comment|qui|quand|o[ùu]|quel(?:le)?s?|combien|raconte|traduis|warum|wieso|wie|wer|wann|wo|welche\p{L}*|erkl[äa]r\p{L}*|erz[äa]hl\p{L}*|übersetz\p{L}*|por que|como|quem|quando|onde|qual|quant[oa]s?|explique|conte|traduza|почему|как|кто|когда|где|что|какой|какая|какие|сколько|объясни|расскажи|переведи)(?![\p{L}])|何|なぜ|どう|誰|いつ|どこ|教えて|訳して|什么|为什么|怎么|谁|哪|多少|吗|呢|왜|어떻게|누구|언제|어디|무엇|뭐|알려/iu;
export const plainAsk = (text) => { const s = String(text || '').replace(/[’']/g, '').trim(); return smallTalk(s) || PLAIN_ASK.test(s); };
export const HEAVY_TURN = /```|[\\/][\w.-]+[\\/]|\b[\w-]+\.[a-z]{1,5}\b|@\w|\b(files?|folders?|directory|projects?|repo|code|scripts?|functions?|bugs?|errors?|fix|edit|refactor|implement|build|compile|run|install|commands?|terminal|tests?|commit|git|github|gh|pull requests?|branch(?:es)?|npm|deploy|read|open|write|create|make|generate|save|delete|rename|move|copy|search|find|look|check|scan|analy[sz]e|review|browse|website|url|link|download|tasks?|todo|plan|schedule|remember|skills?|agents?|continue|proceed|go ahead|do it|yes|yeah|yep|ok|okay|sure|again|retry)\b/i;

// "Yesterday" as a date: on January 1, 2027 a small model searched for the weather of January 1, 2026 (qwen3.5:4b).
const NEAR = [
  [-1, /(?<!\p{L})(?:yesterday|last night|ayer|anoche|ontem|hier|gestern|kemarin|вчера)(?!\p{L})|昨日|昨天|어제/iu, 'yesterday was'],
  [1, /(?<!\p{L})(?:tomorrow|mañana|amanhã|demain|besok|завтра)(?!\p{L})|(?<!\p{L})morgen(?!s?\s*$|\p{L})|明日|明天|내일/iu, 'tomorrow is'],
  [-7, /(?<!\p{L})(?:last week|la semana pasada|semana passada|la semaine derni[èe]re|letzte woche|minggu lalu|(?:на )?прошлой неделе)(?!\p{L})|先週|上周|上週|지난주/iu, 'a week ago was'],
];
const nearDays = (said, now) => NEAR.filter(([, re]) => re.test(String(said || ''))).map(([n, , words]) => `, ${words} ${new Date(now.getFullYear(), now.getMonth(), now.getDate() + n).toDateString()}`).join('');
export const dateNote = (now = new Date(), said = '') => { const clock = clockNote(now, said); return `[From Comedy Harness, not typed by the user: today is ${now.toDateString()}${nearDays(said, now)}.${clock ? ` ${clock}` : ''} It is only here for when the answer depends on the date${clock ? ' or the time' : ''}. Otherwise don't mention it, and don't say you were told it.]`; };
