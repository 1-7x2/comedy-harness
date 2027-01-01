// What somebody writes and doesn't mean never becomes a memory: "I'm the queen of Mars jk" is no fact about them.
//   - marks that say so ("jk", "/s", "just kidding", "es broma", "冗談だよ"…) are found here, without a model, in the ten
//     languages of the app: what they stand behind is taken out before anybody reads the message for the memory;
//   - "jk" as the next message takes back what the one before it brought in (back);
//   - a laugh alone (lol, haha, wkwk, 😂) decides nothing, since people laugh at true things too: it is passed on as a
//     hint to the model that reads the message (laughs), which also has to see the jokes nobody marked.
import { findToneTags } from './tonetag.js';

const TAGS = new Set(['s', 'sarc', 'j', 'hj', 'nsrs', 'hyp', 'ex', 'f', 'c', 'l', 'ly', 'ij', 'q', 't', 'm']); // (public/tonetag.js says what each means)
const L = '(?<![\\p{L}\\p{N}])'; const R = '(?![\\p{L}\\p{N}])';
const LAUGH = `(?:${L}(?:lo+l|lulz?|lel|kek+|lmf?ao+|roflm?a?o?|(?:ha){2,}h?|(?:he){2,}|xd+|(?:wk){2,}w?|(?:ja){2,}j?|k{4,}|(?:rs){2,}|mdr+|ptdr|(?:ха){2,}х?|а?(?:хах)+а?)${R}|ㅋ{2,}|ㅎ{2,}|哈{2,}|笑死|[(（]笑[)）]|[wｗ]{2,}(?=$|[\\s。！!])|[😂🤣😹😜🤪😝😆])`;
// "Not joking", "kein Scherz", "sin broma": meant, and no mark.
const MEANT = new RegExp(`${L}(?:(?:all |no )?(?:jok(?:es?|ing)|kidding) aside|unironically|(?:not|never|isn['’]?t|wasn['’]?t|no|zero) (?:even |just |a |an? )*(?:joking|kidding|jokes?|sarcas(?:m|tic))|(?:gak|ga|nggak|ngga|enggak|tidak|tanpa|bukan) (?:lagi )?(?:ber|be)?canda\\p{L}*|(?:no|sin|fuera de|sem|não|nao) (?:es |era |é |está |estou |estoy |to |tô )*(?:una |uma |de |en )?(?:bromas?|bromeando|brincadeiras?|brincando|zoeira|coña)|blague [àa] part|sans (?:blague|rire)|(?:kein|ohne) (?:Scherz|Spa(?:ß|ss)|Witz)|(?:не|без) (?:шучу|шут(?:ка|ки|ок)))${R}|冗談(?:じゃ|では|抜き|ぬき)|농담 ?아니|(?:不是|没有?|不)(?:在)?开(?:个)?玩笑`, 'giu');
const SAID = [
  "j\\/?k(?=[\\s)!.…,;:\\p{Extended_Pictographic}\\u{FE0F}-]*$|\\s*[,;:!.…)–\u2014-])(?!\\.? ?rowling)", 'jk(?:jk)+|jks|jkin[g’\']?', "^j\\/?k(?= (?:i|im|i['’]m|no|not|but|we|my|lol|haha)\\b)", "s[iy]ke(?=[\\s!.…]*$)", '^(?:s[iy]ke|psych)(?=[\\s!.…,]*$|[!,.…])', "(?:that|this)(?:['’]?s| is| was) cap", 'kappa(?=[\\s!.)]*$)', '(?:source:? )?trust me,? bro', 'source:? (?:i made it up|my (?:ass|dreams?))', "(?:i['’]?m |just |only |was )+(?:memeing|shitposting|baiting|being silly|playing(?= with (?:you|u|ya))|pulling your leg)", '(?:shitpost|ragebait|copypasta|joke post)(?=[\\s)!.]*$)', 'tongue[ -]in[ -]cheek', '(?:in|on) minecraft(?=[\\s)!.]*$)', "(?:just|only|totally|obviously|clearly) (?:kidding|joking|messing(?: with (?:you|u|ya))?|trolling)", "(?:i['’]?m|i am|i was|was) (?:just |only |totally |obviously |clearly )*(?:kidding|joking|trolling|being (?:sarcastic|ironic)|messing with (?:you|u|ya))", "(?:that|this|it)(?:['’]?s| is| was) (?:just |only |all |obviously |clearly |meant as )*(?:a )?(?:joke|sarcasm|satire)", 'said no one ever', '#?sarcasm(?=[\\s)!.]*$)', "yeah,? right(?=[\\s!.…]*$)", 'kidding(?=[\\s!.]*$)',
  '(?:cuma|cuman|hanya|cm|lagi|sekadar|sekedar) (?:ber|be)?canda\\p{L}*', '(?:ber|be)canda (?:doang|aja|kok|ya|deh|lho)', '^(?:ber|be)?canda(?=[\\s!.]*$)', // Indonesian
  '(?:es|era|fue|solo es|solo era) (?:una |de |en |pura )*(?:broma|coña)', '(?:estoy|estaba) (?:de broma|bromeando)', '^(?:es )?broma(?=[\\s!.]*$)', // Spanish
  '(?:é|foi|era) (?:só |uma )*(?:brincadeira|zoeira)', '(?:t[ôo]|estou|estava|tava|só) (?:só )?(?:brincando|zoando)', '^(?:só )?brincadeira(?=[\\s!.]*$)', // Portuguese
  "je (?:plaisante|rigole|déconne|plaisantais|rigolais|déconnais)(?! (?:pas|jamais|plus))", "c['’](?:est|était) (?:juste |que )?(?:une |pour |de l['’])*(?:blague|rire|plaisanterie|ironie)", // French
  '(?:war|ist) (?:doch |ja |natürlich )*(?:nur |bloß |ironisch )(?:ein |ne |eine )?(?:Scherz|Spa(?:ß|ss)|Witz|gemeint)', '(?:kleiner|nur ein|nur) (?:Scherz|Witz)', '^(?:Scherz|Spa(?:ß|ss))(?=[\\s!.]*$)', 'ich (?:mache|mach) (?:doch |ja )?(?:nur |bloß )(?:Spa(?:ß|ss)|Witze)', 'ich scherze', // German
  '(?:я )?(?:просто )?(?:шучу|пошутил[аи]?)', '(?:это )?(?:была )?(?:просто )?шутка(?=[\\s)!.]*$)', // Russian
].map((x) => `${/^\^/.test(x) ? '' : L}${x}${/\(\?=/.test(x) ? '' : R}`).concat([
  '冗談(?:です|だよ|だって|だから|でした|だった)', '^(?:なんて|うそ|嘘)?冗談(?:です|だよ|だって)?(?=[\\s。！!ｗw笑]*$)', 'なんてね', 'なーんちゃって', '(?:嘘|うそ|ウソ)(?:だよ|です)(?=[\\s。！!ｗw笑]*$)', // Japanese
  '농담(?:이야|이에요|입니다|이었어|이었어요|임)', '장난(?:이야|이에요|이었어)', '뻥이야', // Korean
  '开(?:个|了个)?玩笑(?:的|啦|而已)', '(?:只是|就是|我在|是在|跟你|和你)+开(?:个|了个)?玩笑', '^开(?:个|了个)?玩笑(?=[\\s。！!]*$)', '🧢', '(?:逗你(?:玩)?|骗你)(?:的|呢|啦)', '開(?:個|了個)?玩笑的', // Chinese
]).join('|');
const JOKED = new RegExp(`\\uE001|${SAID}`, 'iu');
// The mark stands first ("jk, I'm a nurse", "haha just kidding"): it is about what was said before it.
const FIRST = new RegExp(`^(?:[\\s,.!…(（]|${LAUGH}|${L}(?:no|nah|nope|ok|okay|wait|sorry|oh|omg|and|but|btw|eh|ups|perdón|desculpa|pardon|sorry)${R})*(?:\\uE001|${SAID})(?: about [^,.;!]*)?(?=$|[\\s,.;:!…)）、。！–\u2014-]|${LAUGH}|笑)`, 'iu');
// Love for what nobody loves: "I just love it when the build breaks".
const IRONY = /\b(?:love|enjoy|adore)s? (?:it )?when\b.*\b(?:breaks?|broke|crash\w*|fails?|failed|dies|died|errors?|bugs?|freez\w*|los(?:e|es|t|ing)|delet\w*|ignor\w*|yell\w*|hangs?|slow|again|stops? working|(?:doesn|won|can|don)['’]?t)\b|\b(?:just|absolutely|so) (?:love|enjoy|adore) (?:waiting|having to|sitting (?:in|through)|getting (?:yelled|paged|woken|stuck|ignored)|being (?:ignored|yelled|woken|late|stuck))\b/iu;
const HAS_WORDS = /[\p{L}\p{N}]/u; const LAUGHS = new RegExp(LAUGH, 'iu'); const ALL_LAUGHS = new RegExp(LAUGH, 'giu');

// -> { text: what is left to take seriously, joked: [the sentences that aren't meant], back: it takes back the message
//      before this one, laughs: they laugh somewhere in what is left }
export function serious(message) {
  const all = String(message || ''); let t = all;
  for (const x of findToneTags(all).reverse()) t = `${t.slice(0, x.start)}${TAGS.has(x.tag) ? '\uE001' : x.tag === 'srs' || x.tag === 'gen' ? '\uE002' : ' '}${t.slice(x.end)}`;
  const left = []; const joked = []; let back = false;
  for (const piece of t.split(/(?<=[.!?…])\s+|(?<=[。！？])|\n+/)) {
    let s = piece; const plain = () => s.replace(MEANT, (m) => '\uE002'.repeat(m.length)); if (s.includes('\uE002')) { left.push(s); continue; }
    const first = FIRST.exec(plain());
    if (first) { if (left.some((x) => HAS_WORDS.test(x.replace(ALL_LAUGHS, ' ')))) joked.push(...left.splice(0)); else if (!joked.length) back = true; s = s.slice(first[0].length).replace(/^[\s,.;:!…)）、。！–\u2014笑-]+/, ''); }
    if (JOKED.test(plain()) || IRONY.test(s)) joked.push(s); else left.push(s);
  }
  const clean = (x) => x.replace(/[\uE001\uE002]/g, '').trim(); const text = joked.length || back ? left.map(clean).filter(Boolean).join('\n') : all;
  return { text: HAS_WORDS.test(text.replace(ALL_LAUGHS, ' ')) ? text : '', joked: joked.map(clean).filter(Boolean), back, laughs: !!text && LAUGHS.test(text) };
}
// The messages of a chat, one after the other: what is left of each, and nothing of one that the next one takes back.
export function seriousAll(messages) {
  const out = [];
  for (const m of messages) { const r = serious(m); if (r.back && out.length) out[out.length - 1] = ''; out.push(r.text); }
  return out.filter(Boolean);
}
// For the models.
export const NOT_JOKES = 'Never write down a joke, sarcasm, an exaggeration, a role they play or a story as if it were true, even when it says “I”. When you can’t tell whether they mean it, leave it out.';
