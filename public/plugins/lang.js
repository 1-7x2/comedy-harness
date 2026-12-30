// Which language a message is in, cheaply and without a dictionary: the writing system first (kana, hangul,
// Chinese characters, Cyrillic…), then the little words every sentence has, for languages written in Latin letters.
// Shared by the hidden plugins and textrules.js, in the page and in Node, so no browser or Node APIs here.

export const LANG_NAMES = {
  en: 'English', id: 'Indonesian', es: 'Spanish', pt: 'Portuguese', fr: 'French', de: 'German', it: 'Italian', nl: 'Dutch',
  tl: 'Tagalog', tr: 'Turkish', pl: 'Polish', vi: 'Vietnamese', ru: 'Russian', uk: 'Ukrainian', el: 'Greek', ja: 'Japanese',
  ko: 'Korean', zh: 'Chinese', ar: 'Arabic', hi: 'Hindi', th: 'Thai',
};

// Little words (and chat spellings) that give a language away. Malay is read as Indonesian: they share most of these.
export const STOPWORDS = {
  en: 'the a an and is are was were you your what why how this that with have has not dont don\'t im i\'m it\'s of to in on for my me be do does did can will just so but if or at by from they we he she there lol pls please thanks',
  id: 'yang dan di ke dari ini itu apa kenapa mengapa gak nggak ga enggak ngga tidak aku saya kamu ada juga dengan untuk bisa mau sudah udah sih dong kok banget lagi kalau kalo karena tapi gimana bagaimana siapa tau tahu deh aja ya yg gk emang kita kami mereka dia lu lo gue gw jadi bikin buat kayak kaya punya lebih paling belum masih pernah harus boleh ayo yuk nih tuh loh lho wkwk wkwkwk anjir mantap bang kak bro gan sis tolong dulu terus bener beneran gitu gini apaan awak tak macam sangat ceritain ceritakan kasih bapak ibu selamat pagi malam siang sore makasih terima pengen ingin dah usah jangan sama banyak sedikit sekarang besok kemarin hari sekali',
  es: 'el la los las que de y es un una por qué porque cómo como para con no se lo le mi tu pero muy está esta este son yo del al cuál quién dónde cuando también hay ser tiene puedo puedes quiero eres soy estoy hola gracias jaja jajaja sí bueno vale oye en a mi su sus más bien ahora aquí puede hacer tengo tienes voy vamos ir ver eso esto ese esa cosa buenas noches días hasta luego amigo amiga cuéntame dime chiste tan',
  pt: 'o os as que de e é um uma por porque como para com não se você vc eu meu minha muito está são do da dos das no na isso isto qual quem onde quando também tem ser sou estou obrigado obrigada olá oi tá né kkkk kkk mano então aqui em seu sua mais bem agora pode fazer tenho vai vamos ver essa esse coisa bom dia boa noite valeu tchau amigo conta piada',
  fr: 'le la les un une des et est que qui de du pour pas je tu il elle c\'est ce cette avec dans sur mais très pourquoi comment quoi où j\'ai au aux on nous vous suis es sont ai avez bonjour salut merci oui non mdr ptdr ça moi toi ils elles en à mon ma mes ton ta tes sa ses plus bien maintenant ici peut faire vais va allons voir cela bonne nuit bisous blague raconte',
  de: 'der die das und ist nicht ich du ein eine zu mit auf für warum wie was wer wo sie es den dem des auch aber sehr bin hast kann sind haben hallo danke ja nein noch schon mal doch mir dir mein dein nicht oder wenn gute guten nacht morgen tag tschüss bitte gerne heute jetzt hier kannst machen gehen sehen witz erzähl',
  it: 'il lo la gli le un una e è che di per non mi ti perché come cosa chi dove con sono ma molto del della questo questa anche ciao grazie sì io tu anche più ancora in mio mia tuo tua suo sua bene adesso ora qui può fare vado andiamo vedere buona notte buongiorno barzelletta raccontami',
  nl: 'de het een en is niet ik je jij wat waarom hoe wie waar met op voor van dat die maar ook zijn heb kan hallo dank ja nee mijn jouw goede nacht morgen dag doei alsjeblieft graag vandaag nu hier kun maken gaan zien mop grap vertel',
  tl: 'ang ng mga sa ay na at ko mo siya ako ikaw bakit ano sino paano hindi po naman lang talaga yung kasi ba din rin',
  tr: 'bir ve bu ne neden nasıl kim için ile değil ben sen çok ama mi mı var yok evet hayır',
  pl: 'i w nie się na to jest że co jak dlaczego kto ja ty z do czy ale tak dla',
  vi: 'là và của có không tôi bạn gì sao như được này cho với một những các anh em chị',
};
const SETS = {};
// (each word also without its accents, so "más" and "mas" both count)
const unaccent = (w) => w.normalize('NFD').replace(/[̀-ͯ]/g, '');
const setOf = (lang) => {
  if (!Object.hasOwn(STOPWORDS, lang)) return new Set();
  if (!Object.hasOwn(SETS, lang)) SETS[lang] = new Set(STOPWORDS[lang].split(/\s+/).filter(Boolean).flatMap((w) => [w, unaccent(w)]));
  return SETS[lang];
};
export const isStopword = (word, lang) => setOf(lang).has(String(word || '').toLowerCase());
let ALL_STOP = null;
// Little words in any of the languages above (for telling content words apart).
export function anyStopword(word) {
  if (!ALL_STOP) { ALL_STOP = new Set(); for (const l of Object.keys(STOPWORDS)) for (const w of setOf(l)) ALL_STOP.add(w); }
  return ALL_STOP.has(String(word || '').toLowerCase());
}

const SCRIPTS = {
  kana: /[぀-ヿㇰ-ㇿｦ-ﾟ]/g,
  hangul: /[가-힯ᄀ-ᇿ㄰-㆏]/g,
  han: /[一-鿿㐀-䶿豈-﫿]/g,
  cyrillic: /[Ѐ-ӿ]/g,
  greek: /[Ͱ-Ͽ]/g,
  arabic: /[؀-ۿݐ-ݿ]/g,
  devanagari: /[ऀ-ॿ]/g,
  thai: /[฀-๿]/g,
  latin: /[A-Za-zÀ-ɏḀ-ỿ]/g,
};
// How many letters of each writing system a text has.
export function scriptCounts(text) {
  const t = String(text || '').slice(0, 3000);
  const out = {};
  for (const [k, re] of Object.entries(SCRIPTS)) out[k] = (t.match(re) || []).length;
  return out;
}
// Letters that only one language uses (or nearly).
const MARKS = [
  ['es', /[ñ¿¡]/i, 3], ['pt', /[ãõ]/i, 3], ['pt', /ç[ãaoõ]/i, 2], ['de', /[ßäöü]/i, 3], ['fr', /[êëâîïôûœ]/i, 2], ['fr', /ç(?![ãaoõ])/i, 1], ['it', /[ìò]/i, 2],
  ['tr', /[ığş]/i, 4], ['pl', /[łąęśźżćń]/i, 4], ['vi', /[ơưđạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i, 5],
];

// The language of a text: one of the LANG_NAMES codes. Defaults to English when there is too little to tell.
export function detectLang(text) {
  const t = String(text || '').slice(0, 3000).replace(/```[\s\S]*?(```|$)/g, ' ').replace(/https?:\/\/\S+/g, ' ');
  const c = scriptCounts(t);
  const letters = Object.values(c).reduce((a, b) => a + b, 0);
  if (!letters) return 'en';
  const share = (k) => c[k] / letters;
  if (c.kana && share('kana') + share('han') >= 0.2) return 'ja';
  if (c.hangul >= 2 && share('hangul') >= 0.2) return 'ko';
  if (c.han >= 2 && share('han') >= 0.2) return 'zh';
  if (share('cyrillic') >= 0.3) return /[ієїґ]/i.test(t) ? 'uk' : 'ru';
  if (share('greek') >= 0.3) return 'el';
  if (share('arabic') >= 0.3) return 'ar';
  if (share('devanagari') >= 0.3) return 'hi';
  if (share('thai') >= 0.3) return 'th';
  const words = t.toLowerCase().replace(/[’]/g, "'").match(/[\p{L}']+/gu) || [];
  if (!words.length) return 'en';
  const score = {};
  for (const l of Object.keys(STOPWORDS)) {
    const s = setOf(l);
    score[l] = words.reduce((n, w) => n + (s.has(w) ? 1 : 0), 0);
  }
  for (const [l, re, n] of MARKS) if (re.test(t)) score[l] = (score[l] || 0) + n;
  let best = 'en';
  for (const l of Object.keys(score)) if (score[l] > score[best]) best = l;
  // Another language has to clearly beat English with at least two little words (or one plus its own letters, like ñ):
  // one word alone proves nothing ("Ti choir" is not Italian).
  if (best !== 'en' && score[best] >= 2 && score[best] > score.en) return best;
  return 'en';
}
