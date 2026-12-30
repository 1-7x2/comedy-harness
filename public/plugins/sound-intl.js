// Hidden plugins: reading words aloud in languages other than English, with the same sound letters as sound.js
// (consonants p b t d k g f v s z m n l r w y h, T th, S sh, Z zh, C ch, J j, N ng; vowels a e i I o O u A W Y E R).
//   - Latin-script languages (Indonesian/Malay, Spanish, Portuguese, French, German, Italian, Dutch, Tagalog,
//     Turkish, Polish, Vietnamese) are read with their own spelling rules: "Ge Pe Te" is G-P-T in Indonesian,
//     "chat, j'ai pété" sounds like "ChatGPT" said the French way.
//   - Japanese kana, Korean hangul, Cyrillic and Greek are turned into sounds letter by letter, and so are the
//     Chinese characters used to spell foreign names (克劳德 = Claude). Loanwords add vowels English doesn't have
//     ("ku-ro-o-do"), so a second reading without those vowels is kept too.
// Pure functions, no browser or Node APIs.
import { wordSounds, LETTER_SOUNDS } from './sound.js';

const VOWEL_LETTERS = 'aeiouyàáâãäåèéêëìíîïòóôõöùúûüýœæøąęıươăâêô';
const isVowelLetter = (c) => !!c && VOWEL_LETTERS.includes(c);
const SOUND_VOWELS = 'aeiIoOuAWYER';

// ------------------------------------------------------------------ spoken letters and numbers
// How each language says its letters (for "Ge Pe Te" = GPT and friends). Others say them the English way.
const LETTER_TABLE = {
  id: 'a:a b:be c:Ce d:de e:e f:ef g:ge h:ha i:I j:Je k:ka l:el m:em n:en o:o p:pe q:kI r:er s:es t:te u:u v:fe w:we x:eks y:ye z:zet',
  es: 'a:a b:be c:se d:de e:e f:efe g:he h:aCe i:I j:hota k:ka l:ele m:eme n:ene o:o p:pe q:ku r:ere s:ese t:te u:u v:ube w:ubedoble x:ekIs y:ye z:seta',
  pt: 'a:a b:be c:se d:de e:e f:efI g:Ze h:aga i:I j:Zota k:ka l:elI m:emI n:enI o:o p:pe q:ke r:erI s:esI t:te u:u v:ve w:dabliu x:SIs y:Ipsilon z:ze',
  fr: 'a:a b:be c:se d:de e:e f:ef g:Ze h:aS i:I j:ZI k:ka l:el m:em n:en o:O p:pe q:ku r:er s:es t:te u:u v:ve w:dublave x:Iks y:Igrek z:zed',
  de: 'a:a b:be c:tse d:de e:e f:ef g:ge h:ha i:I j:yot k:ka l:el m:em n:en o:O p:pe q:ku r:er s:es t:te u:u v:fW w:ve x:Iks y:Ipsilon z:tset',
  it: 'a:a b:bI c:CI d:dI e:e f:effe g:JI h:akka i:I j:Ilunga k:kappa l:elle m:emme n:enne o:o p:pI q:ku r:erre s:esse t:tI u:u v:vu w:doppiavu x:Iks y:Ipsilon z:tseta',
  nl: 'a:a b:bE c:sE d:dE e:E f:ef g:hE h:ha i:I j:yE k:ka l:el m:em n:en o:O p:pE q:kI r:er s:es t:tE u:I v:fE w:vE x:Iks y:Ipsilon z:zet',
};
const LETTERS = {};
export function letterSounds(lang) {
  if (Object.hasOwn(LETTERS, lang)) return LETTERS[lang];
  const t = Object.hasOwn(LETTER_TABLE, lang) ? LETTER_TABLE[lang] : '';
  const map = t ? Object.fromEntries(t.split(' ').map((p) => p.split(':'))) : LETTER_SOUNDS;
  if (t) LETTERS[lang] = map;
  return map;
}
// Number words, for "salu2" (saludos), "n8" (Nacht), "gr8" (great).
export const NUMBER_WORDS = {
  en: 'zero one two three four five six seven eight nine', id: 'nol satu dua tiga empat lima enam tujuh delapan sembilan',
  es: 'cero uno dos tres cuatro cinco seis siete ocho nueve', pt: 'zero um dois três quatro cinco seis sete oito nove',
  fr: 'zéro un deux trois quatre cinq six sept huit neuf', de: 'null eins zwei drei vier fünf sechs sieben acht neun',
  it: 'zero uno due tre quattro cinque sei sette otto nove', nl: 'nul een twee drie vier vijf zes zeven acht negen',
};
export const numberWord = (digit, lang) => (Object.hasOwn(NUMBER_WORDS, lang) ? NUMBER_WORDS[lang] : NUMBER_WORDS.en).split(' ')[Number(digit)] || '';

// ------------------------------------------------------------------ Latin-script languages
// [letters, sound, when]. when: front (before e/i/y), end, endLong (end of a word of 4+ letters), start,
// betweenV, beforeV, notV (before a consonant or the end), afterV, notStart.
const RULES = {
  id: [['ngg', 'Ng'], ['ng', 'N'], ['ny', 'ny'], ['sy', 'S'], ['kh', 'h'], ['dj', 'J'], ['tj', 'C'], ['oe', 'u'], ['sh', 'S'], ['ch', 'C'], ['ph', 'f'], ['th', 't'],
    ['ai', 'A', 'notV'], ['au', 'W', 'notV'], ['oi', 'Y', 'notV'], ['ei', 'E', 'notV'], ['c', 'C'], ['j', 'J'], ['v', 'f'], ['q', 'k'], ['x', 'ks'], ['y', 'y', 'beforeV'], ['y', 'I']],
  es: [['ch', 'C'], ['ll', 'y'], ['ñ', 'ny'], ['rr', 'r'], ['qu', 'k', 'front'], ['gü', 'gw'], ['gu', 'g', 'front'], ['c', 's', 'front'], ['g', 'h', 'front'], ['j', 'h'], ['z', 's'],
    ['v', 'b'], ['h', ''], ['x', 'ks'], ['y', 'I', 'end'], ['y', 'y'], ['ai', 'A'], ['ay', 'A'], ['au', 'W'], ['ei', 'E'], ['ey', 'E'], ['oi', 'Y'], ['oy', 'Y']],
  pt: [['ções', 'sYns'], ['ção', 'sWn'], ['ãos', 'Wns'], ['ão', 'Wn'], ['ães', 'Ans'], ['ãe', 'An'], ['õe', 'Yn'], ['ch', 'S'], ['lh', 'ly'], ['nh', 'ny'], ['rr', 'h'], ['ss', 's'],
    ['qu', 'k', 'front'], ['gu', 'g', 'front'], ['ç', 's'], ['c', 's', 'front'], ['g', 'Z', 'front'], ['j', 'Z'], ['x', 'S'], ['s', 'z', 'betweenV'], ['h', ''],
    ['os', 'us', 'end'], ['o', 'u', 'endLong'], ['es', 'Is', 'end'], ['e', 'I', 'endLong'], ['ou', 'O'], ['ei', 'E'], ['ai', 'A'], ['au', 'W'], ['oi', 'Y']],
  fr: [['eaux', 'O'], ['eau', 'O'], ['aux', 'O', 'end'], ['aient', 'e', 'end'], ['ais', 'e', 'end'], ['ait', 'e', 'end'], ['oin', 'wen'], ['oi', 'wa'], ['oy', 'way'], ['où', 'u'], ['ou', 'u'],
    ['œu', 'e'], ['eu', 'e'], ['ain', 'en', 'notV'], ['ein', 'en', 'notV'], ['in', 'en', 'notV'], ['un', 'en', 'notV'], ['on', 'on', 'notV'], ['an', 'an', 'notV'], ['en', 'an', 'notV'],
    ['ai', 'e'], ['ei', 'e'], ['au', 'O'], ['ch', 'S'], ['gn', 'ny'], ['ph', 'f'], ['th', 't'], ['qu', 'k'], ['gu', 'g', 'front'], ['ill', 'Iy', 'notStart'], ['ç', 's'], ['c', 's', 'front'],
    ['g', 'Z', 'front'], ['j', 'Z'], ['h', ''], ['er', 'e', 'endLong'], ['ez', 'e', 'end'], ['et', 'e', 'endLong'], ['ent', '', 'endLong'], ['es', '', 'endLong'], ['e', '', 'endLong'],
    ['x', '', 'end'], ['s', '', 'end'], ['t', '', 'end'], ['d', '', 'end'], ['z', '', 'end'], ['p', '', 'end'], ['s', 'z', 'betweenV'], ['y', 'I']],
  de: [['dsch', 'J'], ['tsch', 'C'], ['sch', 'S'], ['sp', 'Sp', 'start'], ['st', 'St', 'start'], ['chs', 'ks'], ['ch', 'h'], ['ck', 'k'], ['ph', 'f'], ['th', 't'], ['tz', 'ts'], ['qu', 'kv'],
    ['ei', 'A'], ['ai', 'A'], ['ey', 'A'], ['ie', 'I'], ['eu', 'Y'], ['äu', 'Y'], ['au', 'W'], ['ä', 'e'], ['ö', 'e'], ['ü', 'I'], ['ß', 's'], ['z', 'ts'], ['w', 'v'], ['v', 'f'], ['j', 'y'],
    ['h', '', 'afterV'], ['er', 'R', 'end'], ['e', 'a', 'endLong'], ['y', 'I'], ['s', 'z', 'beforeV']],
  it: [['sci', 'S', 'beforeV'], ['sc', 'S', 'front'], ['gli', 'ly'], ['gn', 'ny'], ['ch', 'k'], ['gh', 'g'], ['ci', 'C', 'beforeV'], ['c', 'C', 'front'], ['gi', 'J', 'beforeV'], ['g', 'J', 'front'],
    ['qu', 'kw'], ['z', 'ts'], ['h', ''], ['j', 'y'], ['y', 'I']],
  nl: [['sch', 'sh'], ['tje', 'Ca'], ['ch', 'h'], ['g', 'h'], ['ij', 'A'], ['ei', 'A'], ['oe', 'u'], ['ui', 'Y'], ['eu', 'e'], ['ou', 'W'], ['au', 'W'], ['ie', 'I'], ['aa', 'a'], ['ee', 'E'],
    ['oo', 'O'], ['uu', 'I'], ['sj', 'S'], ['w', 'v'], ['v', 'f'], ['j', 'y'], ['y', 'A']],
  tl: [['ng', 'N'], ['ny', 'ny'], ['ts', 'C'], ['ay', 'A', 'notV'], ['aw', 'W', 'notV'], ['oy', 'Y', 'notV'], ['c', 'k'], ['j', 'J'], ['y', 'y']],
  tr: [['ç', 'C'], ['ş', 'S'], ['c', 'J'], ['ğ', ''], ['ı', 'i'], ['ö', 'e'], ['ü', 'u'], ['j', 'Z'], ['y', 'y']],
  pl: [['szcz', 'SC'], ['cz', 'C'], ['sz', 'S'], ['rz', 'Z'], ['ż', 'Z'], ['ź', 'Z'], ['ś', 'S'], ['ć', 'C'], ['ch', 'h'], ['dż', 'J'], ['dź', 'J'], ['ł', 'w'], ['w', 'v'], ['j', 'y'],
    ['ą', 'on'], ['ę', 'en'], ['ó', 'u'], ['ń', 'ny'], ['c', 'ts'], ['y', 'i']],
  vi: [['ngh', 'N'], ['ng', 'N'], ['nh', 'ny'], ['ph', 'f'], ['th', 't'], ['tr', 'C'], ['ch', 'C'], ['gi', 'z'], ['kh', 'h'], ['qu', 'kw'], ['đ', 'd'], ['d', 'z'], ['x', 's'],
    ['ư', 'u'], ['ơ', 'a'], ['â', 'a'], ['ă', 'a'], ['ê', 'e'], ['ô', 'o']],
};
for (const k of Object.keys(RULES)) RULES[k].sort((a, b) => b[0].length - a[0].length);
const BASE = { a: 'a', e: 'e', i: 'I', o: 'o', u: 'u', y: 'I', c: 'k', q: 'k', x: 'ks', j: 'y', ñ: 'ny', ç: 's', ß: 's', œ: 'e', æ: 'e', ø: 'e', å: 'o' };
function baseSound(ch) {
  if (Object.hasOwn(BASE, ch)) return BASE[ch];
  if (/[a-z]/.test(ch)) return ch;
  const plain = ch.normalize('NFD')[0];
  if (plain !== ch && /[a-z]/.test(plain)) return Object.hasOwn(BASE, plain) ? BASE[plain] : plain;
  return '';
}
function when(cond, w, i, len) {
  const next = w[i + len];
  const prev = w[i - 1];
  switch (cond) {
    case 'front': return !!next && 'eiyéèêëíìîï'.includes(next);
    case 'end': return i + len === w.length;
    case 'endLong': return i + len === w.length && w.length >= 4;
    case 'start': return i === 0;
    case 'notStart': return i > 0;
    case 'betweenV': return isVowelLetter(prev) && isVowelLetter(next);
    case 'beforeV': return isVowelLetter(next);
    case 'notV': return !isVowelLetter(next);
    case 'afterV': return isVowelLetter(prev);
    default: return true;
  }
}
const collapse = (s) => s.replace(/([^aeiIoOuAWYER])\1+/g, '$1');
// One word in a Latin-script language -> its sound string.
export function readLatin(word, lang) {
  const w = String(word || '').toLowerCase().replace(/[’']/g, '').normalize('NFC');
  const rules = Object.hasOwn(RULES, lang) ? RULES[lang] : null;
  if (!rules) return collapse([...w].map(baseSound).join(''));
  let out = '';
  for (let i = 0; i < w.length;) {
    const hit = rules.find(([p, , c]) => w.startsWith(p, i) && (!c || when(c, w, i, p.length)));
    if (hit) { out += hit[1]; i += hit[0].length; continue; }
    out += baseSound(w[i]);
    i++;
  }
  return collapse(out);
}

// ------------------------------------------------------------------ Japanese kana
const KANA1 = 'ア:a イ:I ウ:u エ:e オ:o カ:ka キ:kI ク:ku ケ:ke コ:ko サ:sa シ:SI ス:su セ:se ソ:so タ:ta チ:CI ツ:tsu テ:te ト:to ナ:na ニ:nI ヌ:nu ネ:ne ノ:no '
  + 'ハ:ha ヒ:hI フ:fu ヘ:he ホ:ho マ:ma ミ:mI ム:mu メ:me モ:mo ヤ:ya ユ:yu ヨ:yo ラ:ra リ:rI ル:ru レ:re ロ:ro ワ:wa ヰ:I ヱ:e ヲ:o ン:n ガ:ga ギ:gI グ:gu ゲ:ge ゴ:go '
  + 'ザ:za ジ:JI ズ:zu ゼ:ze ゾ:zo ダ:da ヂ:JI ヅ:zu デ:de ド:do バ:ba ビ:bI ブ:bu ベ:be ボ:bo パ:pa ピ:pI プ:pu ペ:pe ポ:po ヴ:vu ァ:a ィ:I ゥ:u ェ:e ォ:o ャ:ya ュ:yu ョ:yo ヮ:wa ヵ:ka ヶ:ke';
const KANA2 = 'キャ:kya キュ:kyu キョ:kyo シャ:Sa シュ:Su ショ:So シェ:Se チャ:Ca チュ:Cu チョ:Co チェ:Ce ニャ:nya ニュ:nyu ニョ:nyo ヒャ:hya ヒュ:hyu ヒョ:hyo ミャ:mya ミュ:myu ミョ:myo '
  + 'リャ:rya リュ:ryu リョ:ryo ギャ:gya ギュ:gyu ギョ:gyo ジャ:Ja ジュ:Ju ジョ:Jo ジェ:Je ビャ:bya ビュ:byu ビョ:byo ピャ:pya ピュ:pyu ピョ:pyo ファ:fa フィ:fI フェ:fe フォ:fo フュ:fyu '
  + 'ティ:tI ディ:dI トゥ:tu ドゥ:du デュ:dyu テュ:tyu ウィ:wI ウェ:we ウォ:wo ヴァ:va ヴィ:vI ヴェ:ve ヴォ:vo ツァ:tsa ツィ:tsI ツェ:tse ツォ:tso イェ:ye クァ:kwa クィ:kwI クェ:kwe クォ:kwo グァ:gwa';
const K1 = Object.fromEntries(KANA1.split(' ').map((p) => p.split(':')));
const K2 = Object.fromEntries(KANA2.split(' ').map((p) => p.split(':')));
const toKatakana = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
// The vowels Japanese adds to English words (ku-ro-o-do for Claude, cha-tto for chat) left out.
const dropAddedVowels = (s) => s.replace(/([^aeiIoOuAWYER])u(?=[^aeiIoOuAWYER]|$)/g, '$1').replace(/([td])o(?=[^aeiIoOuAWYER]|$)/g, '$1').replace(/([CJS])I$/, '$1');
function kanaSounds(text) {
  const t = toKatakana(text);
  let out = '';
  for (let i = 0; i < t.length;) {
    const two = t.slice(i, i + 2);
    if (K2[two]) { out += K2[two]; i += 2; continue; }
    const c = t[i];
    if (K1[c]) out += K1[c];
    i++; // ッ (a doubled consonant) and ー (a long vowel) add nothing here
  }
  return variants(collapse(out), dropAddedVowels);
}
// Every reading with r and with l (Japanese and Korean don't tell them apart), with and without added vowels.
function variants(s, reduce) {
  const out = new Set();
  for (const x of [s, collapse(reduce(s))]) { out.add(x); out.add(collapse(x.replace(/r/g, 'l'))); }
  return [...out].filter(Boolean);
}

// ------------------------------------------------------------------ Korean hangul
const INI = ['g', 'k', 'n', 'd', 't', 'r', 'm', 'b', 'p', 's', 's', '', 'J', 'C', 'C', 'k', 't', 'p', 'h'];
const MED = ['a', 'e', 'ya', 'ye', 'a', 'e', 'ya', 'ye', 'o', 'wa', 'we', 'we', 'yo', 'u', 'wa', 'we', 'wI', 'yu', '~', 'I', 'I'];
const FIN = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'N', 't', 't', 'k', 't', 'p', ''];
function hangulSounds(text) {
  let out = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) continue;
    out += INI[Math.floor(code / 588)] + MED[Math.floor((code % 588) / 28)] + FIN[code % 28];
  }
  // ㅡ (written here as ~) is the vowel Korean adds to English words (keul-lo-deu for Claude).
  const s = out.replace(/~/g, 'u');
  const set = new Set([...variants(collapse(s), (x) => x), ...variants(collapse(out.replace(/~/g, '')), (x) => x)]);
  return [...set];
}

// ------------------------------------------------------------------ Cyrillic and Greek
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'Z', з: 'z', и: 'I', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'ts', ч: 'C', ш: 'S', щ: 'SC', ъ: '', ы: 'I', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'I', ї: 'yI', є: 'ye', ґ: 'g', ў: 'w', ј: 'y', љ: 'ly', њ: 'ny', ћ: 'C', ђ: 'J', џ: 'J' };
function cyrillicSounds(text, lang) {
  const t = text.toLowerCase().replace(/дж/g, '\u0001');
  let out = '';
  [...t].forEach((c, i, all) => {
    if (c === '\u0001') { out += 'J'; return; }
    if (c === 'е' && (i === 0 || 'аеёиоуыэюяьъ'.includes(all[i - 1]))) { out += 'ye'; return; }
    if (c === 'г' && lang === 'uk') { out += 'h'; return; }
    out += CYR[c] ?? '';
  });
  return [collapse(out)];
}
const GRK2 = { ου: 'u', αι: 'e', ει: 'I', οι: 'I', υι: 'I', μπ: 'b', ντ: 'd', γκ: 'g', γγ: 'Ng', τσ: 'ts', τζ: 'dz', αυ: 'av', ευ: 'ev' };
const GRK = { α: 'a', β: 'v', γ: 'g', δ: 'T', ε: 'e', ζ: 'z', η: 'I', θ: 'T', ι: 'I', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'ks', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'I', φ: 'f', χ: 'h', ψ: 'ps', ω: 'o' };
function greekSounds(text) {
  const t = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  let out = '';
  for (let i = 0; i < t.length;) {
    const two = t.slice(i, i + 2);
    if (GRK2[two]) { out += GRK2[two]; i += 2; continue; }
    out += GRK[t[i]] ?? '';
    i++;
  }
  return [collapse(out)];
}

// ------------------------------------------------------------------ Chinese characters used to spell foreign names
// Pinyin for the characters that show up in transliterations (克劳德 Claude, 杰米尼 Gemini) and in a few famous puns.
const HAN = `阿a 埃ai 艾ai 爱ai 安an 昂ang 奥ao 巴ba 拜bai 班ban 邦bang 鲍bao 宝bao 包bao 贝bei 本ben 比bi 必bi 宾bin 波bo 伯bo 博bo 布bu 查cha 柴chai 车che 楚chu 茨ci 达da 戴dai 丹dan 道dao
德de 登deng 迪di 蒂di 帝di 丁ding 东dong 动dong 杜du 度du 顿dun 多duo 俄e 恩en 尔er 法fa 凡fan 范fan 菲fei 费fei 飞fei 芬fen 丰feng 冯feng 弗fu 福fu 夫fu 盖gai 甘gan 冈gang 高gao 戈ge 格ge 歌ge
根gen 贡gong 古gu 谷gu 瓜gua 圭gui 果guo 管guan 哈ha 海hai 汉han 豪hao 赫he 亨heng 洪hong 胡hu 华hua 怀huai 惠hui 混hun 火huo 霍huo 基ji 吉ji 机ji 加jia 贾jia 杰jie 捷jie 节jie 金jin 京jing 久jiu
卡ka 凯kai 坎kan 康kang 考kao 柯ke 科ke 克ke 肯ken 孔kong 库ku 夸kua 奎kui 昆kun 拉la 莱lai 来lai 兰lan 朗lang 劳lao 勒le 雷lei 蕾lei 冷leng 黎li 李li 里li 理li 利li 莉li 丽li 力li 梨li 列lie
林lin 琳lin 刘liu 留liu 龙long 卢lu 鲁lu 路lu 伦lun 罗luo 洛luo 马ma 玛ma 迈mai 麦mai 曼man 芒mang 毛mao 梅mei 美mei 门men 蒙meng 孟meng 米mi 密mi 敏min 明ming 摩mo 莫mo 默mo 姆mu 穆mu 木mu
纳na 娜na 奈nai 南nan 内nei 尼ni 妮ni 你ni 宁ning 纽niu 努nu 诺nuo 欧ou 帕pa 派pai 潘pan 庞pang 佩pei 彭peng 皮pi 平ping 珀po 普pu 谱pu 奇qi 齐qi 器qi 恰qia 千qian 乔qiao 切qie 琴qin 丘qiu 求qiu
让rang 热re 人ren 瑞rui 若ruo 撒sa 萨sa 塞sai 赛sai 桑sang 瑟se 森sen 沙sha 莎sha 山shan 尚shang 绍shao 舍she 深shen 圣sheng 施shi 史shi 舒shu 书shu 斯si 思si 松song 苏su 索suo 塔ta 泰tai 太tai
坦tan 汤tang 唐tang 陶tao 特te 腾teng 提ti 天tian 汀ting 通tong 图tu 托tuo 驼tuo 瓦wa 万wan 王wang 威wei 韦wei 维wei 微wei 温wen 文wen 问wen 沃wo 乌wu 伍wu 武wu 西xi 希xi 锡xi 夏xia 肖xiao
小xiao 谢xie 辛xin 欣xin 心xin 兴xing 星xing 休xiu 修xiu 许xu 讯xun 雅ya 亚ya 鸭ya 压ya 扬yang 杨yang 羊yang 耶ye 叶ye 伊yi 依yi 一yi 义yi 因yin 音yin 英ying 应ying 尤you 油you 有you 于yu
宇yu 元yuan 约yue 月yue 云yun 扎zha 詹zhan 章zhang 哲zhe 珍zhen 之zhi 智zhi 朱zhu 卓zhuo 兹zi 子zi 字zi 宗zong 佐zuo 座zuo 双shuang 跳tiao 抖dou 豆dou 推tui 脸lian 软ruan 苹ping 聊liao 稀xi
饭fan 喜xi 欢huan 蜀shu 黍shu 叔shu 酱jiang 紫zi 肿zhong 童tong 鞋xie 杯bei 具ju 围wei 脖bo 炒chao 超chao 级ji 神shen 瘦shou 香xiang 菇gu 蓝lan 恰qia 乐le 奥ao`;
const PINYIN = Object.fromEntries(HAN.split(/\s+/).filter(Boolean).map((p) => [p[0], p.slice(1)]));
// Characters that only stand for a consonant in a transliteration (克 = k, 斯 = s), so their vowel can drop.
const BARE = new Set([...'克德特格勒斯兹茨夫弗布普姆图库古鲁苏穆赫瑟思什']);
const PY_INI = [['zh', 'J'], ['ch', 'C'], ['sh', 'S'], ['b', 'b'], ['p', 'p'], ['m', 'm'], ['f', 'f'], ['d', 'd'], ['t', 't'], ['n', 'n'], ['l', 'l'], ['g', 'g'], ['k', 'k'], ['h', 'h'],
  ['j', 'J'], ['q', 'C'], ['x', 'S'], ['r', 'r'], ['z', 'z'], ['c', 'ts'], ['s', 's'], ['y', 'y'], ['w', 'w']];
const PY_FIN = { a: 'a', o: 'o', e: 'a', i: 'I', u: 'u', v: 'u', ai: 'A', ei: 'E', ao: 'W', ou: 'O', an: 'an', en: 'an', ang: 'aN', eng: 'aN', ong: 'oN', er: 'R', ia: 'ya', ie: 'ye',
  iao: 'yW', iu: 'yO', ian: 'yen', in: 'In', iang: 'yaN', ing: 'IN', iong: 'yoN', ua: 'wa', uo: 'wo', uai: 'wA', ui: 'wE', uan: 'wan', un: 'wan', uang: 'waN', ue: 'ye', ve: 'ye' };
function pinyinSounds(py, bare) {
  let ini = '';
  let rest = py;
  for (const [p, s] of PY_INI) if (py.startsWith(p)) { ini = s; rest = py.slice(p.length); break; }
  if (ini === 'y' && /^i/.test(rest)) ini = '';
  if (ini === 'w' && rest === 'u') ini = '';
  let fin = Object.hasOwn(PY_FIN, rest) ? PY_FIN[rest] : rest;
  if (bare && ['a', 'I', 'u'].includes(fin)) fin = '~';
  return ini + fin;
}
// A run of Chinese characters -> its readings, or null when a character isn't in the table.
export function hanSounds(text) {
  let out = '';
  for (const ch of text) {
    const py = PINYIN[ch];
    if (!py) return null;
    out += pinyinSounds(py, BARE.has(ch));
  }
  return [...new Set([collapse(out.replace(/~/g, 'a')), collapse(out.replace(/~/g, ''))])];
}

// ------------------------------------------------------------------ any token, any language
export const SCRIPT_OF = (tok) => (/[぀-ヿ]/.test(tok) ? 'kana' : /[가-힯]/.test(tok) ? 'hangul' : /[一-鿿]/.test(tok) ? 'han'
  : /[Ѐ-ӿ]/.test(tok) ? 'cyrillic' : /[Ͱ-Ͽ]/.test(tok) ? 'greek' : 'latin');
const CONSONANT_ONLY = { c: 'k', q: 'k', x: 'ks', j: 'J', y: 'y', w: 'w', h: 'h' };
// Readings of one token in a language: acronyms with that language's letter names, digits as its number words.
export function soundsIn(token, lang = 'en', { shouting = false } = {}) {
  const t = String(token || '').replace(/[’']/g, '');
  const script = SCRIPT_OF(t);
  if (script === 'kana') return kanaSounds(t);
  if (script === 'hangul') return hangulSounds(t);
  if (script === 'han') return hanSounds(t) || [];
  if (script === 'cyrillic') return cyrillicSounds(t, lang);
  if (script === 'greek') return greekSounds(t);
  const letters = letterSounds(lang);
  const read = (w) => (lang === 'en' || !Object.hasOwn(RULES, lang) ? wordSounds(w) : [readLatin(w, lang)]);
  // Pieces: capitals said as letters ("GPT"), digits said as numbers ("gr8", "salu2"), the rest read as words.
  const parts = t.match(/\p{Lu}{2,}(?=\p{Lu}\p{Ll}|[^\p{L}]|s(?!\p{L})|$)|\d|\p{Lu}?\p{Ll}+|\p{Lu}/gu) || [];
  let combos = [''];
  for (const p of parts) {
    let opts;
    if (/^\d$/.test(p)) opts = read(numberWord(p, lang));
    else if (/^[A-Z]{2,6}$/.test(p) && !shouting && parts.length >= 1 && !/^(OK|NO|YES|LOL|OMG|WOW|HAHA|SI|JA|NEIN|OUI|NON)$/.test(p)) opts = [[...p.toLowerCase()].map((c) => (Object.hasOwn(letters, c) ? letters[c] : '')).join('')];
    else if (!/[aeiouyàáâãäåèéêëìíîïòóôõöùúûüý]/i.test(p) && parts.length > 1) opts = [[...p.toLowerCase()].map((c) => (Object.hasOwn(CONSONANT_ONLY, c) ? CONSONANT_ONLY[c] : c)).join('')];
    else opts = read(p);
    const next = [];
    for (const a of combos) for (const b of opts) next.push(a + b);
    combos = [...new Set(next)].slice(0, 4);
  }
  return combos.map(collapse).filter(Boolean);
}
// Is this sound string mostly vowels-and-consonants we can compare (not empty, not one sound)?
export const usable = (s) => !!s && s.length >= 2 && [...s].some((c) => !SOUND_VOWELS.includes(c));
