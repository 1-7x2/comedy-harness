// Small exact things (roadmap item T75): how many words a text has, a list in order, something picked from it at random. Models guess at them:
// gemma4:e4b counted 21 words in a text of 29, and "pick one" is nearly always the same one. The window, the phone and the terminal share this.
//
// The text never has to be copied by a small model, which is where the next mistake would come from: it stands in the user's message, in the AI's
// last answer or in an attached file, and is taken from there. "How many words are in this text?" doesn't even need the tool: Big Brain
// (public/plugins/bigbrain.js) hands every model the count, from countFacts below.
import { rawTexts } from './attachedtext.js';
import { numberLang, readNumbers } from './numbers.js';

export const COUNT_AND_SORT = 'count_and_sort';
export const COUNT_AND_SORT_DESCRIPTION = 'Count exactly, and put a list in order: how many words, letters, characters, sentences and lines a text has; a list sorted, mixed at random or without doubles; one or more picked from it at random, or a random number between two. Always use this instead of counting, sorting or choosing in your head. Leave text out for what stands in the user\'s message, so you never copy it.';
export const COUNT_AND_SORT_PARAMS = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['count', 'sort', 'shuffle', 'unique', 'pick'], description: 'count (words, letters, sentences…), sort, shuffle (mix at random), unique (take doubles out), pick (choose at random)' },
    text: { type: 'string', description: 'The text or the list, one thing a line. Only for a text of your own: what the user sent is taken from their message' },
    of: { type: 'string', description: 'message (what the user sent, the default), answer (your last answer), or the name of an attached file' },
    by: { type: 'string', enum: ['alphabet', 'number', 'length'], description: 'sort: by alphabet (default), by the number in each, or by length' },
    reverse: { type: 'boolean', description: 'sort: the other way round (Z to A, highest first)' },
    count: { type: 'integer', description: 'pick: how many, default 1' },
    from: { type: 'integer', description: 'pick: the lowest number, when it is a number between two' },
    to: { type: 'integer', description: 'pick: the highest number' },
  },
};

// ------------------------------------------------------------------ counting
const seg = (kind) => { try { return new Intl.Segmenter(undefined, { granularity: kind }); } catch { return null; } };
const WORDS = seg('word'); const SIGNS = seg('grapheme');
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u; // languages that write words without spaces between them
export function wordsIn(text) {
  let n = 0;
  for (const part of String(text || '').split(/[\s\u2014]+/)) { if (!/[\p{L}\p{N}]/u.test(part)) continue; if (WORDS && NO_SPACES.test(part)) { for (const s of WORDS.segment(part)) if (s.isWordLike) n++; } else n++; }
  return n;
}
const signsIn = (t) => { if (!SIGNS || t.length > 400000) return [...t].length; let n = 0; for (const s of SIGNS.segment(t)) n += s ? 1 : 0; return n; };
// A full stop that ends no sentence: Dr. Smith, z. B., J. R. R., "1." at the start of a line.
const SHORT = /(?:^|[\s(„“"«])(?:\p{L}|Mrs?|Ms|Dr|Dra|Prof|St|Jr|Sr|Sra|vs|etc|No|Nr|Fig|e\.g|i\.e|ca|bzw|usw|Hr|Fr|Mme|Mlle|art|cf|p\. ?ex|ej|др|ул|т\.\s?[деп]|\d+)\.$/iu;
function sentencesIn(text) {
  let n = 0;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!/[\p{L}\p{N}]/u.test(line)) continue; let from = 0; let here = 0;
    for (const m of line.matchAll(/[.!?…]+["'”’»)\]]*(?=\s|$)|[。！？｡]+[」』”’）]*/gu)) { const end = m.index + m[0].length; const s = line.slice(from, end).trim(); if (m[0][0] === '.' && m[0].length === 1 && end < line.length && SHORT.test(s)) continue; if (/[\p{L}\p{N}]/u.test(s)) here++; from = end; }
    if (/[\p{L}\p{N}]/u.test(line.slice(from)) && (!here || wordsIn(line.slice(from)) > 2)) here++; n += here;
  }
  return n;
}
// Everything there is to count, each exactly (sentences as good as a program can tell where one ends).
export function countAll(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n'); const flat = t.replace(/\n/g, ''); const full = t.split('\n').filter((l) => l.trim());
  return { words: wordsIn(t), letters: (t.match(/\p{L}/gu) || []).length, characters: signsIn(flat), dense: signsIn(flat.replace(/\s+/g, '')), sentences: sentencesIn(t), lines: full.length, paragraphs: t.split(/\n\s*\n/).filter((p) => p.trim()).length };
}

// ------------------------------------------------------------------ "how many words are in this text?", in the app's ten languages
const UNITS = {
  words: 'words?|w[öo]rter|worte|palabras?|mots?|kata|palavras?|слов[оа]?|单词|词语|词|単語|단어', letters: 'letters?|buchstaben|letras?|lettres?|huruf|букв[аы]?|字母',
  characters: 'characters?|chars|zeichen|caracter(?:es)?|caract[èe]res?|karakter|символ(?:ов|а|ы)?|знак(?:ов|а|и)?|字符|文字|字|글자|자', sentences: 'sentences?|s[äa]tze|frases?|oraciones|phrases?|kalimat|предложени[йяе]|句子|句|文|문장',
  lines: 'lines?|zeilen|l[íi]neas|lignes?|baris|linhas?|строк[аи]?|行|줄', paragraphs: 'paragraphs?|abs[äa]tze|p[áa]rrafos|paragraphes?|paragraf|par[áa]grafos|абзац(?:ев|а|ы)?|段落|段|문단',
};
const ANY = Object.values(UNITS).join('|'); const unitOf = (w) => Object.keys(UNITS).find((k) => new RegExp(`^(?:${UNITS[k]})$`, 'iu').test(w)) || '';
const NEAR = '[^.?!:;\\n]{0,40}?'; const L = '(?<![\\p{L}\\p{N}])'; const R = '(?![\\p{L}\\p{N}])';
const ASKS = [
  `${L}(?:how many|wie ?viele?|cu[áa]nt[oa]s|combien de|quant[oa]s|berapa(?: banyak| jumlah| total)?|сколько(?: всего)?)\\s+(?:different |single |total |verschiedene )?(${ANY})${R}`,
  `${L}(?:count|counting|z[äa]hle?n?|cuenta|cu[ée]nta(?:me|r)|contar|compte[rz]?|hitung(?:kan|lah)?|conte|conta|(?:по|под|со)?считай(?:те)?|(?:по|под|со)считать)${R}${NEAR}${L}(${ANY})${R}`,
  `${L}(?:number of|(?:die )?anzahl (?:der|an|von)|n[úu]mero de|cantidad de|nombre de|jumlah|количество|число|contagem de|conteo de)\\s+(?:the |las |los |les |des |die |all )?(${ANY})${R}`,
  `${L}(word|character|letter|sentence|line)[ -]?counts?${R}`, `${L}(wort|zeichen|buchstaben|satz|zeilen)(?:an)?zahl${R}`,
  '何\\s*(文字|単語|行|文|段落)', '(文字|単語|行|文|段落)(?:の)?(?:数|はいくつ|がいくつ|は何|が何|を数え)', '(?:多少|几)\\s*(?:个|行|段|句)?\\s*(单词|词语|词|字符|字母|字|句子|句|行|段落|段)', '(单词|词语|词|字符|字母|字|句子|行|段落)\\s*数', '数[一下数]*[^。？！\\n]{0,16}?(单词|词|字符|字|句子|行)',
  '몇\\s*(글자|단어|자|문장|줄|문단)', '(글자|단어|문장|줄|문단)\\s*(?:수|개수|[가를은는이]?\\s*(?:몇|세|총))',
].map((s) => new RegExp(s, 'iu'));
const GERMAN = { wort: 'words', zeichen: 'characters', buchstaben: 'letters', satz: 'sentences', zeilen: 'lines' };
// The question is about a text that is there: "this", "the following", "the text". ("How many words does a child know?" is another one.)
const HERE = new RegExp(`${L}(?:this|that|these|those|following|below|above|here|(?:the|my|our) (?:text|sentence|paragraph|passage|poem|essay|quote|message|list|article|letter|speech|story)|dies\\w*|folgend\\w*|unten|oben|hier|(?:de[rmns]|im|mein\\w*) (?:text|satz|absatz|gedicht|aufsatz|brief)|est[eao]s?|siguientes?|abajo|arriba|aqu[íi]|(?:el|la|mi|del) (?:texto|frase|oraci[óo]n|p[áa]rrafo|poema)|ce|cet|cette|ces|suivante?s?|ci-dessous|ci-dessus|(?:le|la|mon|ma|du) (?:texte|phrase|paragraphe|po[èe]me)|ini|berikut|(?:teks|kalimat|paragraf|puisi)(?:ku|nya)?|nest[ea]|dest[ea]|ness[ea]|dess[ea]|seguintes?|abaixo|acima|(?:o|a|no|na|do|da|meu|minha) (?:texto|frase|par[áa]grafo|poema)|эт\\p{L}+|следующ\\p{L}+|ниже|выше|(?:текст|стих|абзац)\\p{L}*)${R}|この|次の|以下|下記|上記|文章|テキスト|이\\s|다음|아래|위의|텍스트|[这這]|以下|下面|上面|文本`, 'iu');
const SHOULD = new RegExp(`${L}(?:should|must|may|allowed|at most|at least|maximum|minimum|limit|need(?:s|ed)?|soll(?:te|ten)?|muss|darf|debe(?:r[íi]a)?|doit|devrait|faut|harus|sebaiknya|deve(?:ria)?|долж\\p{L}+|нужно)${R}|べき|必要|해야|应该|需要`, 'iu'); // ("how many words should my essay have?" asks for advice)
const QUOTES = /[“„]([^“”„]{2,}?)[”“]|«\s*([^»]{2,}?)\s*»|「([^」]{2,})」|『([^』]{2,})』|"([^"]{2,}?)"/gu;
const LABEL = /^\s*(?:text|texto|texte|teks|текст|テキスト|文章|텍스트|文本)\s*[:：]\s*/iu;
// The part of a message that is to be counted, with what was asked for: { text, units }, or null when the message asks for no count of a text in it.
export function countAsk(message) {
  const m = String(message || '').replace(/\r\n?/g, '\n'); if (m.length < 12 || m.length > 400000 || !ASKS.some((re) => re.test(m))) return null;
  const quotes = [...m.matchAll(QUOTES)].map((q) => ({ at: q.index, end: q.index + q[0].length, text: q.slice(1).find(Boolean) })); let masked = m; for (const q of quotes) masked = `${masked.slice(0, q.at)}${'\u0001'.repeat(q.end - q.at)}${masked.slice(q.end)}`;
  // The sentences that ask: they aren't part of the text. What stands in quotes in one of them is.
  const units = new Set(); const cut = []; let here = false; let quoted = null;
  for (const s of masked.matchAll(/[^\n.?!:。？！：]+[.?!:。？！：]*/gu)) {
    const hit = ASKS.map((re) => re.exec(s[0])).find(Boolean); if (!hit || SHOULD.test(s[0])) continue; const end = s.index + s[0].length; const q = quotes.filter((x) => x.at >= s.index && x.at < end).sort((a, b) => b.text.length - a.text.length)[0];
    const u = unitOf(hit[1]) || GERMAN[hit[1].toLowerCase()]; if (u) units.add(u); cut.push([s.index, end]); if (q && wordsIn(q.text) > 1 && (!quoted || q.text.length > quoted.length)) quoted = q.text;
    if (HERE.test(s[0]) || /[:：]\s*$/.test(s[0]) || wordsIn(s[0]) <= 4) here = true;
  }
  if (!units.size || cut.length > 6) return null; if (quoted) return { text: quoted.trim(), units: [...units] }; if (!here) return null;
  let rest = ''; let from = 0; for (const [a, b] of cut) { rest += m.slice(from, a); from = b; } rest = (rest + m.slice(from)).trim().replace(LABEL, '').trim();
  const inside = [...rest.matchAll(QUOTES)].map((q) => q.slice(1).find(Boolean)).sort((a, b) => b.length - a.length)[0]; if (inside && inside.length > rest.length * 0.6) rest = inside.trim(); rest = rest.replace(/^["“„«「](?=[^"”»」]*$)|(?<=^[^"“«「]*)["”»」]$/gu, '').trim();
  return wordsIn(rest) >= 3 || (NO_SPACES.test(rest) && rest.length >= 4) ? { text: rest, units: [...units] } : null;
}
const sample = (text) => { const t = String(text).replace(/\s+/g, ' ').trim(); return t.length <= 60 ? t : `${t.slice(0, 28).trim()} … ${t.slice(-24).trim()}`; };
const some = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const inWords = (c) => `${some(c.words, 'word', 'words')}, ${some(c.letters, 'letter', 'letters')}, ${some(c.characters, 'character', 'characters')} with spaces (${c.dense} without), ${some(c.sentences, 'sentence', 'sentences')}, ${some(c.lines, 'line', 'lines')}`;
// For Big Brain: [{ text, check(reply) }], the count next to the message. The reply has to name one of the numbers that were asked for.
export function countFacts(message) {
  const a = countAsk(message); if (!a) return []; const c = countAll(a.text);
  const want = a.units.flatMap((u) => (u === 'characters' ? [c.characters, c.dense, c.letters] : u === 'letters' ? [c.letters, c.dense] : u === 'sentences' ? [] : [c[u]])); // (where a sentence ends is no exact thing: never corrected)
  return [{ text: `The text in this message ("${sample(a.text)}") has ${inWords(c)}.`, check: (r) => !want.length || want.some((n) => new RegExp(`(?<![\\d.,])${String(n).replace(/\B(?=(\d{3})+$)/g, '[.,\\s\u00a0\u202f’]?')}(?![\\d]|[.,]\\d)`, 'u').test(String(r || '')) || (n < 21 && NUMBERS[n].test(String(r || '')))) }];
}
const NUMBERS = ['zero|null|cero|zéro|nol|ноль|零', 'one|eins?|uno|una?|un|satu|um|uma|од\\p{L}+|一', 'two|zwei|dos|deux|dua|dois|duas|дв\\p{L}+|二|两', 'three|drei|tres|trois|tiga|três|тр\\p{L}+|三', 'four|vier|cuatro|quatre|empat|quatro|четыре|四', 'five|fünf|cinco|cinq|lima|пять|五', 'six|sechs|seis|enam|шесть|六', 'seven|sieben|siete|sept|tujuh|sete|семь|七',
  'eight|acht|ocho|huit|delapan|oito|восемь|八', 'nine|neun|nueve|neuf|sembilan|nove|девять|九', 'ten|zehn|diez|dix|sepuluh|dez|десять|十', 'eleven|elf|once|onze|sebelas|одиннадцать|十一', 'twelve|zwölf|doce|douze|dua belas|doze|двенадцать|十二', 'thirteen|dreizehn|trece|treize|tiga belas|treze|тринадцать|十三', 'fourteen|vierzehn|catorce|quatorze|empat belas|catorze|четырнадцать|十四', 'fifteen|fünfzehn|quince|quinze|lima belas|пятнадцать|十五',
  'sixteen|sechzehn|dieciséis|seize|enam belas|dezesseis|шестнадцать|十六', 'seventeen|siebzehn|diecisiete|dix-sept|tujuh belas|dezessete|семнадцать|十七', 'eighteen|achtzehn|dieciocho|dix-huit|delapan belas|dezoito|восемнадцать|十八', 'nineteen|neunzehn|diecinueve|dix-neuf|sembilan belas|dezenove|девятнадцать|十九', 'twenty|zwanzig|veinte|vingt|dua puluh|vinte|двадцать|二十'].map((w) => new RegExp(`(?<!\\p{L})(?:${w})(?!\\p{L})`, 'iu'));

// ------------------------------------------------------------------ lists
const AND = /\s+(?:and|or|und|oder|y|o|et|ou|e|dan|atau|и|или|と|や|和|或|또는|및)\s+(?=[^\s]+(?:\s+[^\s]+){0,5}\s*[.!]?\s*$)/iu;
// The things of a list: one a line, or with commas or semicolons between them. Numbers and dots in front of them go.
export function listOf(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n').trim(); let rows = t.split('\n').map((r) => r.trim()).filter(Boolean);
  if (rows.length < 2) { const sep = /;/.test(t) ? /\s*;\s*/ : /[、，]/.test(t) ? /\s*[、，]\s*/ : /,(?!\d)/.test(t) || /,\s/.test(t) ? /\s*,(?:\s+|(?!\d))/ : null; rows = sep ? t.split(sep) : t.split(/\s+\|\s+/); if (sep && rows.length) { const last = rows.pop(); rows.push(...last.replace(/^(?:and|or|und|oder|y|o|et|ou|e|dan|atau|и|или)\s+/iu, '').split(AND)); } else if (rows.length < 2 && AND.test(t)) rows = t.split(AND); rows = rows.map((r) => r.trim()).filter(Boolean); if (rows.length) rows[rows.length - 1] = rows.at(-1).replace(/[.!]$/, ''); }
  return rows.map((r) => r.replace(/^(?:[-*•·–]|\(?\d{1,4}[.)]|\[[ x]?\])\s+/iu, '').trim()).filter(Boolean);
}
// The list in a message: what stands after "sort this:", or its lines without the one that asks.
const LIST_ASK = /\b(?:sort|order|alphabeti[sz]e|arrange|rank|shuffle|mix|randomi[sz]e|pick|choose|select|draw|decide|duplicates?|doubles?|sortier\w*|ordne\w*|misch\w*|w[äa]hl\w*|zieh\w*|entscheid\w*|doppelte\w*|orden\w*|mezcl\w*|elig\w*|escog\w*|elij\w*|duplicad\w*|tri(?:e[rz]?|és?)|class\w*|m[ée]lang\w*|chois\w*|tire[rz]?|doublons?|urut\w*|acak\w*|pilih\w*|duplikat|embaralh\w*|escolh\w*|sorte\w*)\b|сортир|упоряд|переме[шс]|выбер|дубл|並べ替|ソート|シャッフル|選ん|選択|重複|정렬|섞|골라|뽑|선택|중복|排序|排列|打乱|随机|挑|选|去重|重复/iu;
export function listIn(message) {
  const m = String(message || '').replace(/\r\n?/g, '\n').trim(); const lines = m.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 2) { const rest = lines.filter((l, i) => !(LIST_ASK.test(l) && (i === 0 || i === lines.length - 1 || /[:：?？]$/.test(l))) && !/[:：]$/.test(l)); if (rest.length > 1) return listOf(rest.join('\n')); }
  const quoted = [...m.matchAll(QUOTES)].map((q) => q.slice(1).find(Boolean)).sort((a, b) => b.length - a.length)[0]; if (quoted && listOf(quoted).length > 1) return listOf(quoted);
  const after = /[:：]\s*([\s\S]+)$/.exec(m)?.[1]; if (after && listOf(after).length > 1) return listOf(after); // ("Pick one: pizza, sushi or pasta")
  const only = (m.replace(/[?？]+\s*$/, '').split(/[.!?。！？]\s+|\n/).filter((x) => /[,;、，]|\s(?:or|oder|o|ou|atau|или|または|또는|或)\s/iu.test(x)).sort((a, b) => b.length - a.length)[0] || '').replace(new RegExp(`^.*?(?:${LIST_ASK.source})[^,;、，]{0,40}?\\b(?:from|between|of|out of|these|aus|zwischen|von|entre|de|parmi|dari|antara|из|между)\\s+`, 'iu'), '');
  return listOf(only);
}
// A random whole number from 0 up to (not including) n, each one as likely as the others.
export function rand(n, source = globalThis.crypto) { if (!(n > 1)) return 0; const top = Math.floor(4294967296 / n) * n; const a = new Uint32Array(1); for (;;) { source.getRandomValues(a); if (a[0] < top) return a[0] % n; } }
export function shuffled(list, source) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1, source); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const numberIn = (s, lang) => { const minus = /^[^\d]*[-−]\s?\d/.test(s) ? -1 : 1; try { const r = readNumbers(String(s), { lang, app: lang }); const m = /\d+(?:\.\d+)?/.exec(r.text ?? r); return m ? minus * Number(m[0]) : null; } catch { const m = /\d+(?:\.\d+)?/.exec(s); return m ? minus * Number(m[0]) : null; } };
export function sortedList(list, { by = 'alphabet', reverse = false, lang = numberLang() } = {}) {
  let order; try { order = new Intl.Collator(lang, { numeric: true }); } catch { order = new Intl.Collator('en', { numeric: true }); }
  const rows = list.map((text, i) => ({ text, i, n: by === 'number' ? numberIn(text, lang) : by === 'length' ? signsIn(text) : null }));
  // (one without a number goes to the end, whichever way round; the same twice stay as they were)
  rows.sort((a, b) => { if (by === 'alphabet') return (reverse ? -1 : 1) * order.compare(a.text, b.text) || a.i - b.i; if (a.n === null || b.n === null) return (a.n === null) - (b.n === null) || a.i - b.i; return (reverse ? b.n - a.n : a.n - b.n) || a.i - b.i; });
  return rows.map((r) => r.text);
}
export function uniqueList(list) { const seen = new Set(); return list.filter((x) => { const k = x.normalize('NFC').toLowerCase().replace(/\s+/g, ' '); return !seen.has(k) && seen.add(k); }); }

// Words that bring the tool along (public/toolrepair.js), in the app's ten languages: a count of something that is there, a list to sort or to mix,
// something to pick at random. Code is another matter ("sort the array in cart.js").
const ABOUT_CODE = /```|\b(?:array|function|method|class|algorithm|quicksort|code|script|sql|query|component|css|regex|api|database|column|rows? of the table|\w+\.(?:js|ts|py|java|cs|cpp|go|rs|php|rb|html|css|json))\b/i;
const LISTS = new RegExp([
  `(?<!(?:what|which|this|that|some|any|a|of|every) )${L}sort${R}(?! of| out)|${L}(?:alphabeti[sz]e|shuffle|randomi[sz]e)${R}|${L}(?:alphabetical|random) order${R}|${L}(?:remove|delete|take out|without|find) (?:the |all |any )?(?:duplicates|doubles|repeated)`,
  `${L}(?:pick|choose|select|draw|name|give me)${R}[^.?!\\n]{0,60}${L}(?:at random|random(?:ly)?|winners?|for me)${R}|${L}random (?:number|name|winner|choice|one|item|person|student|card|word from)${R}|${L}(?:pick|choose|decide)(?: one| for me)?\\s*[:：]|${L}(?:pick|choose|decide|draw)${R}[^.?!\\n]{0,24}${L}(?:from|between|out of)${R}`,
  `${L}(?:sortier\\w*|ordne\\w*|misch(?:e|en|t)|alphabetisch\\w*|zuf[äa]llig\\w*|zufall\\w*|lose? aus|doppelte\\w*|duplikate?)${R}|${L}(?:ordena\\w*|alfab[ée]tic\\w*|mezcla\\w*|al azar|aleatori\\w*|duplicad\\w*|sortea\\w*)${R}|${L}(?:trie[rz]?|alphab[ée]tique|m[ée]lange[rz]?|au hasard|al[ée]atoire\\w*|doublons?|tire[rz]? au sort)${R}`,
  `${L}(?:urutkan|urut\\w*|alfabet\\w*|acak\\w*|secara acak|undi\\w*|duplikat)${R}|${L}(?:embaralh\\w*|ordem alfab[ée]tica|aleat[óo]ri\\w*|ao acaso|sorte(?:ie|ar|io))${R}|(?:от)?сортиру|алфавит|переме[шс]|случайн|наугад|дубл|жеребь`,
  '並べ替|並び替|ソート|シャッフル|ランダム|無作為|五十音順|あいうえお順|くじ|重複を|정렬|가나다|섞어|무작위|랜덤|뽑아|골라|중복|排序|排列|按字母|打乱|随机|抽(?:一|个|取)|去重',
].join('|'), 'iu');
const OWN_WORDS = /\b(?:your|the) (?:last |previous )?(?:answer|reply|response|text|poem|story)\b|deine[rs]? (?:letzte[nr]? )?antwort|tu (?:[úu]ltima )?respuesta|ta (?:derni[èe]re )?r[ée]ponse|jawabanmu|sua (?:[úu]ltima )?resposta|твой (?:последний )?ответ|твоём ответе|回答|답변|你的回答/iu;
export function asksExact(text) {
  const t = String(text || ''); if (!t || t.length > 400000) return false; if (countAsk(t)) return true; const head = t.length > 1200 ? `${t.slice(0, 600)}\n${t.slice(-600)}` : t; if (ABOUT_CODE.test(head)) return false;
  return LISTS.test(head) || (ASKS.some((re) => re.test(head)) && !SHOULD.test(head) && (OWN_WORDS.test(head) || HERE.test(head)));
}

// ------------------------------------------------------------------ the tool
const ACTIONS = [['pick', /pick|choose|select|random|draw|decide|number/], ['shuffle', /shuffle|mix|scramble/], ['unique', /uniq|dedup|duplicate|double/], ['sort', /sort|order|alphabet|arrange|rank/], ['count', /count|word|letter|char|length|sentence|line/]];
export const exactAction = (a = {}) => { const s = String(a.action || a.operation || a.mode || '').toLowerCase(); if (/shuffl|randomi[sz]e/.test(s)) return 'shuffle'; const hit = ACTIONS.find(([n]) => n === s)?.[0] || ACTIONS.find(([, re]) => re.test(s))?.[0]; return hit || (a.from != null && a.to != null ? 'pick' : a.by || a.reverse != null ? 'sort' : 'count'); };
const whole = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : null; };
// messages: the chat. card: the result stands in a card above the answer (the window and the phone). -> { ok, output, studio }
export function countAndSort(messages, a = {}, { card = true, lang = numberLang() } = {}) {
  const no = (why) => ({ ok: false, output: `Error: ${why}` }); const action = exactAction(a); const list = messages || [];
  const from = whole(a.from ?? a.min); const to = whole(a.to ?? a.max); const many = Math.max(1, whole(a.count ?? a.n ?? a.amount) || 1);
  if (action === 'pick' && from !== null && to !== null && a.text == null && !a.items) {
    const low = Math.min(from, to); const size = Math.abs(to - from) + 1; if (size > 4294967296) return no('that range is too big: at most 4,294,967,296 numbers.'); if (many > Math.min(size, 1000)) return no(`there are only ${Math.min(size, 1000)} to pick.`);
    const got = new Set(); while (got.size < many) got.add(low + rand(size)); const picked = [...got]; return { ok: true, output: `Picked at random between ${low} and ${low + size - 1}: ${picked.join(', ')}`, studio: { kind: 'list', what: 'pick', items: picked.map(String), range: [low, low + size - 1] } };
  }
  // Where the text is: passed along, the user's message, the last answer, an attached file
  const users = [...list].reverse().filter((m) => m.role === 'user'); const said = (m) => String(m?.content ?? ''); const files = rawTexts(list);
  const given = Array.isArray(a.items ?? a.list) ? (a.items ?? a.list).map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n') : Array.isArray(a.text) ? a.text.map(String).join('\n') : String(a.text ?? a.items ?? a.list ?? ''); const of = String(a.of || a.source || '').trim().toLowerCase();
  let text = ''; let where = ''; let items = null;
  if (given.trim()) { text = given; where = 'the text you passed along'; }
  else if (/^(?:your |the |my |last |previous )*(?:answer|reply|response)s?$/.test(of)) { const m = [...list].reverse().find((x) => x.role === 'assistant' && String(x.content || '').trim() && !x.toolCalls?.length) || [...list].reverse().find((x) => x.role === 'assistant' && String(x.content || '').trim()); if (!m) return no('there is no answer of yours in this chat yet. Pass the text along in text.'); text = String(m.content); where = 'your last answer'; }
  else if (of && !/message|user|chat|text|prompt|input/.test(of)) { const f = files.find((x) => x.name.toLowerCase() === of) || files.find((x) => x.name.toLowerCase().includes(of) || of.includes(x.name.toLowerCase())); if (!f && listIn(String(a.of)).length > 1) { text = String(a.of); where = 'the list you passed along'; } else if (!f) return no(files.length ? `no attached file is called "${a.of}". Attached: ${[...new Set(files.map((x) => x.name))].join(', ')}.` : `no file is attached to this chat. Pass the text along in text${/[.\\/]/.test(of) ? ', or read the file first' : ''}.`); else { text = f.text; where = `the attached file "${f.name}"`; } }
  else {
    for (const m of users.slice(0, 4)) { const t = said(m); if (action === 'count') { const c = countAsk(t); if (c) { text = c.text; break; } if (m !== users[0] && wordsIn(t) > 12) { text = t; break; } } else { const l = listIn(t); if (l.length > 1) { items = l; break; } } } // (the text may have come with the message before)
    where = 'the text in the user\'s message'; if (!text && !items && files.length) { text = files[0].text; where = `the attached file "${files[0].name}"`; }
    if (!text && !items && action === 'count' && wordsIn(said(users[0])) > 12) text = said(users[0]);
    if (!text && !items) return no(action === 'count' ? 'there is no text to count in the user\'s message. Pass it along in text, or of "answer" for your last answer.' : 'there is no list in the user\'s message. Pass it along in text, one thing a line.');
  }
  if (action === 'count') { const c = countAll(text); return { ok: true, output: `Counted exactly in ${where} ("${sample(text)}"): ${inWords(c)}, ${some(c.paragraphs, 'paragraph', 'paragraphs')}. Say the number that was asked for, as it is here.`, studio: { kind: 'count', counts: c, sample: sample(text) } }; }
  items ||= listOf(text); if (items.length > 20000) return no('that list is too long: at most 20,000 things.'); if (items.length < 2) return no(`that is ${items.length ? 'only one thing' : 'no list'}: give one thing a line, or commas between them.`);
  if (action === 'pick') { if (many > items.length) return no(`there are only ${items.length} to pick from.`); const picked = shuffled(items).slice(0, many); return { ok: true, output: `Picked at random from ${items.length}: ${picked.length === 1 ? picked[0] : `\n${picked.map((x, i) => `${i + 1}. ${x}`).join('\n')}`}`, studio: { kind: 'list', what: 'pick', items: picked, of: items.length } }; }
  const by = ['number', 'length'].find((x) => String(a.by || '').toLowerCase().includes(x)) || (/num|value|price|size|amount/.test(String(a.by || '').toLowerCase()) ? 'number' : 'alphabet'); const reverse = a.reverse === true || /^(?:true|desc|z)/i.test(String(a.reverse ?? a.order ?? ''));
  const out = action === 'sort' ? sortedList(items, { by, reverse, lang }) : action === 'shuffle' ? shuffled(items) : uniqueList(items); const gone = items.length - out.length;
  const head = action === 'sort' ? `Sorted ${out.length} by ${by}${reverse ? ', the other way round' : ''}` : action === 'shuffle' ? `${out.length} in a random order` : gone ? `${out.length} left, ${some(gone, 'double', 'doubles')} taken out` : `${out.length}, and no doubles in it`;
  const show = card && out.length > 60 ? out.slice(0, 20) : out.slice(0, 1500); const rest = out.length - show.length;
  return { ok: true, output: `${head}:\n${show.map((x, i) => `${i + 1}. ${x}`).join('\n')}${rest ? `\n… and ${rest} more. ${card ? 'The user sees the whole list above your answer: don\'t write it out.' : ''}` : '\n(Give the user this list in your answer. Write it into a file only when they asked for one.)'}`, studio: { kind: 'list', what: action, items: out, gone } };
}
