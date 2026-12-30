// Hidden plugins: the "how does it sound" engine shared by the wordplay and joke plugins.
// Shared by the page (app.js) and the terminal CLI, so it uses no browser or Node APIs.
//
// It turns English spelling into a rough string of sounds, one character per sound:
//   consonants  p b t d k g f v s z m n l r w y h, T = th, S = sh, Z = zh (measure), C = ch, J = j / soft g, N = ng
//   vowels      a (cat, cup, about), e (bed), i (sit), I (see), o (hot, saw), O (go), u (put, food),
//               A (my), W (now), Y (boy), E (day), R (her, teach-er)
// It is not a dictionary, just enough to hear that "Claw Do" ≈ "Claude", "Tea chair" ≈ "teacher" and
// "Chat Gee Pete" ≈ "ChatGPT". Spelling-based readings are kept next to the real pronunciation, because
// people build written puns from how a word looks as much as how it sounds ("Ti choir" for "teacher").

export const VOWELS = new Set('aeiIoOuAWYER');
const isV = (c) => VOWELS.has(c);
const isVL = (c) => !!c && 'aeiou'.includes(c); // vowel letter
const isCL = (c) => !!c && 'bcdfghjklmnpqrstvwxz'.includes(c); // consonant letter

// Letter names, for acronyms said letter by letter ("GPT" = gee-pee-tee, "Elel Em" = L-L-M).
export const LETTER_SOUNDS = { a: 'E', b: 'bI', c: 'sI', d: 'dI', e: 'I', f: 'ef', g: 'JI', h: 'EC', i: 'A', j: 'JE', k: 'kE', l: 'el', m: 'em', n: 'en', o: 'O', p: 'pI', q: 'kyu', r: 'ar', s: 'es', t: 'tI', u: 'yu', v: 'vI', w: 'dabalyu', x: 'eks', y: 'wA', z: 'zI' };

// Common words English spelling gets wrong. The spelling-based reading is still tried next to these.
const EXC = {
  the: 'Ta', a: 'a', of: 'av', to: 'tu', too: 'tu', two: 'tu', do: 'du', does: 'daz', done: 'dan', who: 'hu', whom: 'hum', whose: 'huz',
  you: 'yu', your: 'yor', youre: 'yor', one: 'wan', once: 'wans', said: 'sed', says: 'sez', have: 'hav', give: 'giv', live: 'liv',
  come: 'kam', some: 'sam', love: 'lav', glove: 'glav', dove: 'dav', above: 'abav', move: 'muv', prove: 'pruv', eye: 'A', eyes: 'Az', i: 'A',
  are: 'ar', were: 'wR', was: 'woz', what: 'wot', want: 'wont', where: 'wer', there: 'Ter', their: 'Ter', theyre: 'Ter', here: 'hIr', hear: 'hIr',
  choir: 'kwAR', colonel: 'kRnal', women: 'wimin', busy: 'bizI', been: 'bin', sure: 'SR', sugar: 'SugR', ocean: 'OSan', people: 'pIpal',
  friend: 'frend', any: 'enI', many: 'menI', again: 'agen', laugh: 'laf', cough: 'kof', through: 'Tru', though: 'TO', thought: 'Tot',
  bought: 'bot', brought: 'brot', fought: 'fot', tough: 'taf', enough: 'inaf', rough: 'raf', could: 'kud', would: 'wud', should: 'Sud',
  buy: 'bA', guy: 'gA', aisle: 'Al', island: 'Aland', debt: 'det', doubt: 'dWt', knight: 'nAt', listen: 'lisan', castle: 'kasal',
  often: 'ofan', honest: 'onast', hour: 'WR', our: 'WR', heir: 'er', gone: 'gon', none: 'nan', son: 'san', ton: 'tan', won: 'wan',
  front: 'frant', month: 'manT', money: 'manI', honey: 'hanI', monkey: 'mankI', key: 'kI', police: 'palIs', machine: 'maSIn',
  pizza: 'pItsa', piano: 'pIanO', ski: 'skI', taxi: 'taksI', ballet: 'balE', cafe: 'kafE', sew: 'sO', own: 'On', know: 'nO', known: 'nOn',
  show: 'SO', low: 'lO', slow: 'slO', snow: 'snO', grow: 'grO', flow: 'flO', blow: 'blO', row: 'rO', bowl: 'bOl', soul: 'sOl', shoe: 'Su',
  canoe: 'kanu', door: 'dor', floor: 'flor', poor: 'por', four: 'for', pour: 'por', course: 'kors', source: 'sors', court: 'kort',
  great: 'grEt', break: 'brEk', steak: 'stEk', bear: 'ber', pear: 'per', wear: 'wer', swear: 'swer', heart: 'hart', earth: 'RT',
  learn: 'lRn', early: 'RlI', heard: 'hRd', word: 'wRd', work: 'wRk', world: 'wRld', worm: 'wRm', worth: 'wRT', worse: 'wRs', worst: 'wRst',
  journey: 'JRnI', young: 'yaN', touch: 'taC', country: 'kantrI', double: 'dabal', trouble: 'trabal', cousin: 'kazan', blood: 'blad',
  flood: 'flad', put: 'put', push: 'puS', pull: 'pul', full: 'ful', bull: 'bul', bush: 'buS', answer: 'ansR', sword: 'sord',
  rhythm: 'riTam', rhyme: 'rAm', scissors: 'sizRz', science: 'sAans', muscle: 'masal', muscles: 'masalz', vegetable: 'veJtabal',
  chocolate: 'Coklat', comfortable: 'kamftRbal', wednesday: 'wenzdE', chaos: 'kEos', character: 'karaktR', chemistry: 'kemistrI',
  school: 'skul', stomach: 'stamak', ache: 'Ek', echo: 'ekO', christmas: 'krismas', chorus: 'koras', chord: 'kord', architect: 'arkitekt',
  technology: 'teknolaJI', mechanic: 'makanik', orchestra: 'orkastra', anchor: 'aNkR', chef: 'Sef', champagne: 'SampEn',
  parachute: 'parasut', gift: 'gift', get: 'get', girl: 'gRl', gear: 'gIr', geese: 'gIs', giggle: 'gigal', begin: 'bigin',
  together: 'tageTR', target: 'targat', tiger: 'tAgR', finger: 'fiNgR', anger: 'aNgR', hunger: 'haNgR', danger: 'dEnJR',
  stranger: 'strEnJR', strange: 'strEnJ', change: 'CEnJ', orange: 'orinJ', engine: 'enJin', angel: 'EnJal', range: 'rEnJ',
  singer: 'siNR', gym: 'Jim', giraffe: 'Jiraf', ghost: 'gOst', guest: 'gest', guess: 'ges', guitar: 'gitar', guide: 'gAd', build: 'bild',
  built: 'bilt', juice: 'Jus', fruit: 'frut', suit: 'sut', cruise: 'kruz', biscuit: 'biskit', circuit: 'sRkit', quiet: 'kwAat',
  queue: 'kyu', tongue: 'taN', league: 'lIg', unique: 'yunIk', water: 'wotR', father: 'faTR', mother: 'maTR', brother: 'braTR',
  other: 'aTR', another: 'anaTR', nothing: 'naTiN', something: 'samTiN', oven: 'avan', cover: 'kavR', shovel: 'Saval', only: 'OnlI',
  both: 'bOT', most: 'mOst', post: 'pOst', host: 'hOst', climb: 'klAm', sign: 'sAn', design: 'dizAn', height: 'hAt', either: 'ITR',
  neither: 'nITR', pretty: 'pritI', english: 'iNgliS', minute: 'minit', lettuce: 'letis', iron: 'ARn', tomb: 'tum', womb: 'wum',
  bomb: 'bom', comb: 'kOm', lamb: 'lam', thumb: 'Tam', plumber: 'plamR', receipt: 'risIt', salmon: 'saman', calm: 'kom', palm: 'pom',
  half: 'haf', calf: 'kaf', walk: 'wok', talk: 'tok', chalk: 'Cok', folk: 'fOk', yolk: 'yOk', whistle: 'wisal', honor: 'onR',
  thyme: 'tAm', island: 'Aland', now: 'nW', how: 'hW', cow: 'kW', wow: 'wW', bow: 'bW', vow: 'vW', allow: 'alW', owl: 'Wl',
  lose: 'luz', whose2: 'huz', shoes: 'Suz', blue: 'blu', true: 'tru', clue: 'klu', glue: 'glu', flu: 'flu', tissue: 'tiSu', issue: 'iSu',
  wolf: 'wulf', woman: 'wuman', good: 'gud', book: 'buk', look: 'luk', cook: 'kuk', foot: 'fut', wood: 'wud', wool: 'wul', stood: 'stud',
  took: 'tuk', blood2: 'blad', deer: 'dIr', beer: 'bIr', idea: 'AdIa', area: 'erIa', video: 'vidIO', radio: 'rEdIO', ego: 'IgO',
  cereal: 'sIrIal', serial: 'sIrIal', usual: 'yuZual', visual: 'viZual', measure: 'meZR', pleasure: 'pleZR', treasure: 'treZR',
  television: 'telaviZan', decision: 'disiZan', vision: 'viZan', asia: 'EZa', caught: 'kot', daughter: 'dotR', taught: 'tot',
  dough: 'dO', doe: 'dO', toe: 'tO', foe: 'fO', hoe: 'hO', noel: 'nOel', poet: 'pOat', create: 'krIEt', react: 'rIakt', real: 'rIl',
  idle: 'Adal', title: 'tAtal', tie: 'tA', pie: 'pA', die: 'dA', lie: 'lA', dies: 'dAz', lies: 'lAz', ties: 'tAz', pies: 'pAz',
  eight: 'Et', weight: 'wEt', height2: 'hAt', said2: 'sed', bread: 'bred', head: 'hed', dead: 'ded', read: 'rId', lead: 'lId', instead: 'insted',
  ready: 'redI', heavy: 'hevI', weather: 'weTR', feather: 'feTR', leather: 'leTR', sweater: 'swetR', breakfast: 'brekfast', health: 'helT',
  wealth: 'welT', meant: 'ment', dream: 'drIm', ocean2: 'OSan', special: 'speSal', social: 'sOSal', official: 'afiSal', delicious: 'daliSas',
  ai: 'EA', ok: 'OkE', okay: 'OkE', tv: 'tIvI', pc: 'pIsI', id: 'AdI', ufo: 'yuefO', diy: 'dIAwA',
  nvidia: 'envidIa', qwen: 'kwen', ollama: 'Olama', llama: 'lama', gemma: 'Jema', claude: 'klod', siri: 'sIrI', alexa: 'aleksa',
  gpt: 'JIpItI', llm: 'elelem', llms: 'elelemz', api: 'EpIA', gpu: 'JIpIyu', cpu: 'sIpIyu', github: 'githab', youtube: 'yutub',
};

// Words read with a hard g before e/i ("get", not "jet").
const G_HARD = /^(get|give|gift|girl|gear|geese|giggle|gig|gill|gild|gilt|gimme|gimmick|ginger2|geyser|gecko|giddy|girth|gif)/;

const memo = new Map();
// One word (letters only, lower case) -> its readings: [real pronunciation, spelling-based reading].
export function wordSounds(word) {
  const w = String(word || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z]/g, '');
  if (!w) return [''];
  if (memo.has(w)) return memo.get(w);
  const out = [];
  if (Object.hasOwn(EXC, w)) out.push(EXC[w]);
  const r = rules(w);
  if (!out.includes(r)) out.push(r);
  if (memo.size > 20000) memo.clear();
  memo.set(w, out);
  return out;
}

function rules(w) {
  const out = [];
  const n = w.length;
  const at = (i, s) => w.startsWith(s, i);
  const vowelBefore = (i) => /[aeiouy]/.test(w.slice(0, i));
  const skip = new Set(); // silent letters already decided (the e of a "magic e")
  let i = 0;
  while (i < n) {
    if (skip.has(i)) { i++; continue; }
    const c = w[i];
    const nx = w[i + 1];
    const vowelLetter = isVL(c) || (c === 'y' && i > 0 && !isVL(nx));
    if (vowelLetter) {
      // ---- long vowel spellings
      if (at(i, 'eigh')) { out.push('E'); i += 4; continue; }
      if (at(i, 'augh')) { out.push('o'); i += 4; continue; }
      if (at(i, 'ough')) { out.push('O'); i += 4; continue; }
      if (at(i, 'igh')) { out.push('A'); i += 3; continue; }
      if (at(i, 'eau')) { out.push('O'); i += 3; continue; }
      // ---- r-coloured vowels (the r is followed by a consonant, a final e, or nothing)
      const r2 = w[i + 1] === 'r' && (i + 2 >= n || isCL(w[i + 2]) || (w[i + 2] === 'e' && i + 3 === n));
      if (at(i, 'ear') && (i + 3 >= n || isCL(w[i + 3]))) { if (i + 3 < n) { out.push('R'); } else { out.push('I', 'r'); } i += 3; continue; }
      if (at(i, 'are') && i + 3 === n) { out.push('E', 'r'); i += 3; continue; }
      if (at(i, 'ire') && i + 3 === n) { out.push('A', 'R'); i += 3; continue; }
      if (at(i, 'ure') && i + 3 === n) { out.push('u', 'R'); i += 3; continue; }
      if (at(i, 'ere') && i + 3 === n) { out.push('I', 'r'); i += 3; continue; }
      if (at(i, 'ore') && i + 3 === n) { out.push('o', 'r'); i += 3; continue; }
      if (at(i, 'our')) { out.push('W', 'R'); i += 3; continue; }
      if (at(i, 'air')) { out.push('E', 'r'); i += 3; continue; }
      if (at(i, 'eer')) { out.push('I', 'r'); i += 3; continue; }
      if (at(i, 'oor')) { out.push('o', 'r'); i += 3; continue; }
      // ---- vowel pairs
      const two = w.slice(i, i + 2);
      if (two === 'ai' || two === 'ay') { out.push('E'); i += 2; continue; }
      if (two === 'ei') { out.push(i > 0 && w[i - 1] === 'c' ? 'I' : 'E'); i += 2; continue; }
      if (two === 'ey') { out.push(i + 2 === n && n > 3 ? 'I' : 'E'); i += 2; continue; }
      if (two === 'ee' || two === 'ea') { out.push('I'); i += 2; continue; }
      if (two === 'ie') {
        const fin = i + 2 === n || (i + 3 === n && 'sd'.includes(w[i + 2]));
        out.push(fin && n <= 5 ? 'A' : 'I'); i += 2; continue;
      }
      if (two === 'oa') { out.push('O'); i += 2; continue; }
      if (two === 'oe') { out.push('O'); i += 2; continue; }
      if (two === 'oo') { out.push('u'); i += 2; continue; }
      if (two === 'ou') { out.push('W'); i += 2; continue; }
      if (two === 'ow') { out.push(i + 2 === n || at(i, 'own') && i + 3 === n && /^(gr|sh|bl|kn|thr|fl|m|s)/.test(w) ? 'O' : 'W'); i += 2; continue; }
      if (two === 'oi' || two === 'oy') { out.push('Y'); i += 2; continue; }
      if (two === 'au' || two === 'aw') { out.push('o'); i += 2; continue; }
      if (two === 'ew' || two === 'ue' || two === 'ui' || two === 'eu') { out.push('u'); i += 2; continue; }
      if (two === 'uy') { out.push('A'); i += 2; continue; }
      if (r2) {
        if (c === 'a') { out.push('a', 'r'); i += 2; continue; }
        if (c === 'o') { out.push('o', 'r'); i += 2; continue; }
        if ('eiuy'.includes(c)) { out.push('R'); i += 2; if (w[i] === 'e' && i + 1 === n) i++; continue; }
      }
      // ---- a before ll / lk / lm / lt sounds like "aw" (ball, talk, calm, salt)
      if (c === 'a' && /^(ll|lk|lm|lt)/.test(w.slice(i + 1, i + 3)) && i > 0) { out.push('o'); i += 1; continue; }
      // ---- i before nd / ld, o before ld / lt / st at the end (find, child, cold, bolt, most)
      if (c === 'i' && /^(nd|ld)$/.test(w.slice(i + 1, i + 3)) && i + 3 === n) { out.push('A'); i++; continue; }
      if (c === 'o' && /^(ld|lt)/.test(w.slice(i + 1, i + 3))) { out.push('O'); i++; continue; }
      // ---- endings
      if (c === 'e' && i === n - 1) { if (!vowelBefore(i)) out.push('I'); i++; continue; } // he, me, we / silent e
      if (c === 'e' && i === n - 2 && w[i + 1] === 'd' && vowelBefore(i) && n > 3) { if ('td'.includes(w[i - 1])) out.push('i'); i++; continue; } // -ed
      if (c === 'e' && i === n - 2 && w[i + 1] === 's' && vowelBefore(i) && n > 3) { if (/[sxz]$|ch$|sh$/.test(w.slice(0, i))) out.push('i'); i++; continue; } // -es
      if (i === n - 1) {
        if (c === 'a') out.push('a');
        else if (c === 'i') out.push('I');
        else if (c === 'o') out.push('O');
        else if (c === 'u') out.push('u');
        else if (c === 'y') out.push(vowelBefore(i) ? 'I' : 'A');
        i++; continue;
      }
      // ---- "magic e": vowel + one consonant + final e (or +es / +ed) is long (Pete, ice, cake, home, cute, type)
      const k1 = w[i + 1];
      const magic = isCL(k1) && !'wxy'.includes(k1) && w[i + 2] === 'e' && (i + 3 === n || (i + 4 === n && 'sd'.includes(w[i + 3])));
      if (magic) {
        out.push({ a: 'E', e: 'I', i: 'A', o: 'O', u: 'u', y: 'A' }[c]);
        skip.add(i + 2);
        i++; continue;
      }
      // ---- u in an open syllable (music, super, human) is "oo"
      if (c === 'u' && isCL(k1) && isVL(w[i + 2])) { out.push('u'); i++; continue; }
      out.push({ a: 'a', e: 'e', i: 'i', o: 'o', u: 'a', y: 'i' }[c]);
      i++; continue;
    }
    // ---- consonants
    if (at(i, 'tch')) { out.push('C'); i += 3; continue; }
    if (at(i, 'tion')) { out.push('S', 'a', 'n'); i += 4; continue; }
    if (at(i, 'tial')) { out.push('S', 'a', 'l'); i += 4; continue; }
    if (at(i, 'tious') || at(i, 'cious')) { out.push('S', 'a', 's'); i += 5; continue; }
    if (at(i, 'cian')) { out.push('S', 'a', 'n'); i += 4; continue; }
    if (at(i, 'sion')) { out.push(i > 0 && isVL(w[i - 1]) ? 'Z' : 'S', 'a', 'n'); i += 4; continue; }
    if (at(i, 'ture')) { out.push('C', 'R'); i += 4; continue; }
    if (at(i, 'sch')) { out.push('s', 'k'); i += 3; continue; }
    if (at(i, 'ch')) { out.push(i === 0 && /[rl]/.test(w[2] || '') ? 'k' : 'C'); i += 2; continue; }
    if (at(i, 'ck')) { out.push('k'); i += 2; continue; }
    if (at(i, 'ph')) { out.push('f'); i += 2; continue; }
    if (at(i, 'sh')) { out.push('S'); i += 2; continue; }
    if (at(i, 'th')) { out.push('T'); i += 2; continue; }
    if (at(i, 'gh')) { if (i === 0) out.push('g'); i += 2; continue; }
    if (at(i, 'gn') && (i === 0 || i === n - 2)) { out.push('n'); i += 2; continue; }
    if (at(i, 'gu') && isVL(w[i + 2])) { out.push('g'); i += 2; continue; }
    if (at(i, 'dg')) { out.push('J'); i += 2; continue; }
    if (at(i, 'ng')) { out.push('N'); i += 2; continue; }
    if (at(i, 'nk')) { out.push('N', 'k'); i += 2; continue; }
    if (at(i, 'qu')) { out.push('k', 'w'); i += 2; continue; }
    if (at(i, 'wh')) { out.push('w'); i += 2; continue; }
    if (i === 0 && at(i, 'wr')) { out.push('r'); i += 2; continue; }
    if (i === 0 && at(i, 'kn')) { out.push('n'); i += 2; continue; }
    if (i === 0 && (at(i, 'ps') || at(i, 'pn') || at(i, 'pt'))) { i += 1; continue; }
    if ((at(i, 'mb') || at(i, 'mn')) && i === n - 2) { out.push('m'); i += 2; continue; }
    if (at(i, 'rh')) { out.push('r'); i += 2; continue; }
    if (c === 'l' && nx === 'e' && i === n - 2 && i > 0 && isCL(w[i - 1])) { out.push('a', 'l'); i += 2; continue; } // table, apple
    if (c === nx && isCL(c) && c !== 'c') { i++; continue; } // double letters sound once
    if (c === 'c') { out.push(/[eiy]/.test(nx || '') ? 's' : 'k'); i++; continue; }
    if (c === 'g') { out.push(/[eiy]/.test(nx || '') && !G_HARD.test(w.slice(i)) && w[i - 1] !== 'g' ? 'J' : 'g'); i++; continue; }
    if (c === 'x') { if (i === 0) out.push('z'); else out.push('k', 's'); i++; continue; }
    if (c === 'y') { out.push('y'); i++; continue; }
    if (c === 'w') { if (isVL(nx) || nx === 'y' || nx === 'h') out.push('w'); i++; continue; }
    if (c === 'h') { if (isVL(nx) || nx === 'y') out.push('h'); i++; continue; }
    if (c === 'q') { out.push('k'); i++; continue; }
    if (c === 'j') { out.push('J'); i++; continue; }
    out.push(c); i++;
  }
  return out.join('');
}

// ------------------------------------------------------------------ comparing sounds
const PAIR = new Map();
const pair = (a, b, cost) => { PAIR.set(a + b, cost); PAIR.set(b + a, cost); };
// consonants that are easy to mishear for each other
[['s', 'z', 0.2], ['S', 'Z', 0.3], ['C', 'J', 0.35], ['t', 'd', 0.35], ['p', 'b', 0.4], ['k', 'g', 0.4], ['f', 'v', 0.4],
  ['T', 't', 0.4], ['T', 'd', 0.4], ['T', 'f', 0.5], ['n', 'N', 0.3], ['m', 'n', 0.6], ['s', 'S', 0.5], ['C', 'S', 0.4], ['J', 'Z', 0.4],
  ['J', 'g', 0.6], ['C', 'k', 0.7], ['C', 't', 0.8], ['l', 'r', 0.8], ['w', 'v', 0.7],
  // th said as s or z (many languages have no th), and Spanish j/g said as h
  ['T', 's', 0.5], ['T', 'z', 0.5], ['h', 'k', 0.8]].forEach(([a, b, c]) => pair(a, b, c));
// vowels: every vowel is fairly close to every other one in a pun, some closer than others
[['a', 'e', 0.3], ['a', 'o', 0.3], ['a', 'R', 0.3], ['a', 'i', 0.4], ['a', 'u', 0.4], ['a', 'E', 0.4], ['a', 'A', 0.45], ['a', 'W', 0.45], ['a', 'O', 0.4],
  ['e', 'i', 0.3], ['e', 'E', 0.3], ['e', 'I', 0.4], ['e', 'R', 0.4], ['i', 'I', 0.2], ['i', 'R', 0.45], ['I', 'E', 0.4], ['I', 'A', 0.5],
  ['o', 'O', 0.25], ['o', 'u', 0.35], ['o', 'W', 0.35], ['o', 'R', 0.45], ['o', 'Y', 0.4], ['O', 'u', 0.3], ['O', 'W', 0.35], ['u', 'R', 0.45],
  ['A', 'Y', 0.45], ['A', 'E', 0.45], ['W', 'u', 0.4], ['E', 'R', 0.4], ['Y', 'R', 0.5],
  // a vowel next to its glide
  ['R', 'r', 0.25], ['I', 'y', 0.4], ['u', 'w', 0.4]].forEach(([a, b, c]) => pair(a, b, c));

function sub(a, b) {
  if (a === b) return 0;
  const p = PAIR.get(a + b);
  if (p !== undefined) return p;
  if (isV(a) && isV(b)) return 0.6;
  if (isV(a) !== isV(b)) return 1.2;
  return 1;
}
function indel(s, i) {
  const c = s[i];
  if (isV(c)) return 0.4;
  if (c === 'h') return 0.3;
  if (c === 'w' || c === 'y') return 0.5;
  if (c === 'r') return i > 0 && isV(s[i - 1]) ? 0.35 : 0.7;
  if ((c === 's' || c === 'z') && i === s.length - 1) return 0.5; // a plural
  return 1;
}

// How far apart two sound strings are (0 = the same). Weighted edit distance.
export function soundDistance(a, b) {
  const n = a.length, m = b.length;
  if (!n || !m) return Math.max(n, m);
  let prev = new Array(m + 1);
  let cur = new Array(m + 1);
  prev[0] = 0;
  for (let j = 1; j <= m; j++) prev[j] = prev[j - 1] + indel(b, j - 1);
  for (let i = 1; i <= n; i++) {
    cur[0] = prev[0] + indel(a, i - 1);
    for (let j = 1; j <= m; j++) {
      cur[j] = Math.min(prev[j] + indel(a, i - 1), cur[j - 1] + indel(b, j - 1), prev[j - 1] + sub(a[i - 1], b[j - 1]));
    }
    [prev, cur] = [cur, prev];
  }
  let d = prev[m];
  if (sub(a[0], b[0]) > 0.45) d += 0.4; // a pun nearly always keeps the first sound
  return d;
}
// The most two sound strings may differ and still count as "sounds like".
export const soundLimit = (a, b) => 0.12 * Math.max(a.length, b.length) + 0.3;
export const soundsAlike = (a, b) => soundDistance(a, b) <= soundLimit(a, b);

// The consonant outline of a sound string, used as a quick index ("klod" -> "kld").
// Similar consonants share a letter and the weak ones (h, w, y, an r after a vowel) are left out.
const SKEL = { b: 'p', d: 't', g: 'k', v: 'f', z: 's', Z: 'S', J: 'C', T: 't', N: 'n' };
export function skeleton(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (isV(c) || 'hwy'.includes(c)) continue;
    if (c === 'r' && i > 0 && isV(s[i - 1])) continue;
    const k = SKEL[c] || c;
    if (out[out.length - 1] !== k) out += k;
  }
  return out;
}

// ------------------------------------------------------------------ text -> sounds
// Splits a name or word into parts that are said differently: "ChatGPT" -> Chat + GPT (letters), "LLMs" -> LLM + s.
export function nameParts(text) {
  return String(text).match(/[A-Z]{2,}(?=[A-Z][a-z]|[^A-Za-z]|s\b|$)|[A-Z]?[a-z]+|[A-Z]/g) || [];
}
const spell = (letters) => [...letters.toLowerCase()].map((ch) => LETTER_SOUNDS[ch] || '').join('');
// Sounds of a token as written. Capitals that look like an acronym are said letter by letter.
// shouting: the whole message is in capitals, so capitals are just words.
export function tokenSounds(token, { shouting = false } = {}) {
  const t = String(token).replace(/[’']/g, '');
  if (!/[A-Za-z]/.test(t)) return [''];
  const parts = nameParts(t);
  if (!parts.length) return [''];
  let combos = [''];
  for (const p of parts) {
    let opts;
    if (/^[A-Z]{2,6}$/.test(p) && !shouting && !COMMON_CAPS.has(p)) opts = [spell(p)];
    else if (p === 's' && parts.length > 1) opts = ['z'];
    else if (/^[A-Z]$/.test(p) && parts.length > 1 && !shouting) opts = [spell(p)];
    else opts = wordSounds(p);
    const next = [];
    for (const a of combos) for (const b of opts) next.push(a + b);
    combos = [...new Set(next)].slice(0, 4);
  }
  return combos;
}
// Capitals that are words, not acronyms.
const COMMON_CAPS = new Set(['OK', 'NO', 'YES', 'HI', 'OH', 'AH', 'LOL', 'OMG', 'WOW', 'HEY', 'YO', 'GO', 'SO', 'DO', 'BE', 'ME', 'WE', 'US', 'IT', 'IS', 'IN', 'ON', 'AT', 'TO', 'OF', 'OR', 'AN', 'AS', 'BY', 'MY', 'UP', 'IF', 'THE', 'AND', 'BUT', 'NOT', 'YOU', 'ARE', 'WAS', 'HAHA', 'LMAO', 'BRO', 'NOW', 'WHY', 'HOW', 'WHO', 'WHAT']);
// Two words said together: a sound shared at the seam is heard once ("Ant Tropic" = Anthropic), and
// t/d/s before a y sound run together ("not your" = "nacho", "did you" = "didja").
function join(a, b) {
  if (!a || !b) return [a + b];
  const last = a[a.length - 1];
  if (last === b[0] && !isV(last)) return [a + b.slice(1)];
  const glue = { t: 'C', d: 'J', s: 'S', z: 'Z' }[last];
  if (glue && b[0] === 'y') return [a + b, a.slice(0, -1) + glue + b.slice(1)];
  return [a + b];
}
// Readings of several words said one after the other: each item is the list of readings of one word.
export function combineSounds(lists) {
  let combos = [''];
  for (const opts of lists) {
    const next = [];
    for (const a of combos) for (const b of opts) next.push(...join(a, b));
    combos = [...new Set(next)].slice(0, 6);
  }
  return combos;
}
// Sounds of a phrase: the readings of its words joined together (at most a few combinations).
export function phraseSounds(tokens, opts) {
  return combineSounds(tokens.map((t) => tokenSounds(t, opts)));
}
