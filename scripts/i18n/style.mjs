// Checks that the app's texts follow one set of rules (scripts/i18n/text-rules.md): which words get a capital, where a full
// stop goes, one word for one thing, no space in short times, names as their owners write them, one way to speak to you.
//   node scripts/i18n/style.mjs          lists what doesn't fit, with how to write it (exit 1 when there is something)
// Each text is one of four kinds: a label ("Add Folder"), talk ("No chats yet"), a detail ("3 models") or a name that is
// someone else's. kindOf works it out from the text; scripts/i18n/kinds.tsv says it where the text alone doesn't show it.
// The guides (README, docs/) are checked too, for the names of buttons. scripts/checks/text-style.test.mjs runs this.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { titleCase, SMALL as SMALL_WORDS } from '../../public/textcase.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const lines = (f) => fs.readFileSync(path.join(DIR, f), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
export const readTexts = (code) => new Map(lines(`${code}.txt`).map((l) => /^(\d+)\t(.*)$/.exec(l)).filter(Boolean).map((m) => [Number(m[1]), m[2].trim()]));
export function readKinds() {
  const kinds = new Map();
  for (const l of lines('kinds.tsv')) { const m = /^(talk|label|name)\s+([\d\s]+)$/.exec(l); if (m) for (const n of m[2].trim().split(/\s+/)) kinds.set(Number(n), m[1]); }
  return kinds;
}
// The texts on the other lines of kinds.tsv: "typed" (it shows what to type: "ollama pull"), "theirs" (it names another
// program's buttons, as that program writes them) and "free" (a joke, or what you say to the AI, speaks its own way).
export const readLine = (word) => new Set(lines('kinds.tsv').flatMap((l) => { const m = new RegExp(`^${word}\\s+([\\d\\s]+)$`).exec(l); return m ? m[1].trim().split(/\s+/).map(Number) : []; }));

export const LABEL_WORDS = 6; // a longer text explains something
const bare = (s) => s.replace(/\([^()]*\)?|\{\d+(?::t)?\}/g, ' ');
export const wordCount = (s) => (bare(s).match(/[\p{L}\p{N}][^\s]*/gu) || []).length;
const TALKS = /[.?!]\*{0,2}$|[.?!]\s|\\n|^\W*(?:No|Nothing|Couldn’t|Can’t|Didn’t|Click|Drag)\b(?! Timer)|^\p{L}+ing\b[^·]*…$|^(?:\W*)\*\*/u;
export function kindOf(n, text, kinds = readKinds()) {
  if (kinds.has(n)) return kinds.get(n);
  const first = /\p{L}/u.exec(text.replace(/\{\d+(?::t)?\}/g, ''));
  if (!first) return 'detail';
  if (first[0] !== first[0].toUpperCase()) return 'detail';
  if (/^[·{(,…]/.test(text) && !/^\{\d+\} \p{Lu}/u.test(text)) return 'detail';
  return TALKS.test(text.replace(/\s*\([^()]*\)/g, '') || text) || wordCount(text) > LABEL_WORDS ? 'talk' : 'label'; // (what is in brackets always talks)
}

// Words and signs written one way only, in English: [what is wrong, how to write it].
const ONE_WAY = [
  [/\p{L}'\p{L}|\p{L}'(?=\s|$)/u, 'the apostrophe ’'],
  [/\b(?:[Cc]ould|[Dd]id|[Dd]oes|[Dd]o|[Ii]s|[Aa]re|[Ww]as|[Ww]ere|[Hh]as|[Hh]ave|[Hh]ad|[Ww]ould|[Ss]hould|[Ww]ill) not\b|\b[Cc]annot\b/, 'the short form (couldn’t, didn’t, can’t)'],
  [/\b(?:colour|grey|favourite|behaviour|centre)/i, 'the American spelling (color, gray)'],
  [/\bconversations?\b/i, '“chat”'], [/\bthis computer\b/i, '“this PC”'], [/\bsub-?agents?\b/i, '“helper”'],
  [/(?:n’t|\bno(?:t|body|thing)?)\b[^.]*\bany more\b(?! \p{L})/u, '“anymore” (the time; “any more” is an amount)'],
];
// "1 file(s)": a text for one and a text for more instead (`many` in public/i18n.js picks the right one).
const EITHER = /(?<!http)(?<=\p{L})[(（](?:e?s|e|e?n|er|x|nen|[аиыя]|ов)[)）]/u;
// Names, and how they are written wrong. Where a person reads them, so not inside a command, an address or a file name.
const NAMES = {
  Anthropic: 'anthropic', CodeGraph: 'codegraph|Codegraph|Code Graph', 'Comedy Agent': 'ComedyAgent|Comedyagent|comedyagent|Comedy agent|comedy agent', 'Comedy Harness': 'ComedyHarness|Comedy harness|comedy harness', DeepSeek: 'Deepseek|deepseek',
  Forgejo: 'forgejo', Gemini: 'gemini', Gitea: 'gitea', GitHub: 'Github|github|Git Hub', GitLab: 'gitlab|Gitlab|Git Lab', 'Hugging Face': 'HuggingFace|Huggingface', JavaScript: 'Javascript|javascript', 'LM Studio': 'lmstudio|LMStudio|Lm Studio', 'llama.cpp': 'llamacpp|Llama\\.cpp|LLaMA\\.cpp', macOS: 'MacOS|Mac OS|Macos|macos', MCP: 'Mcp|mcp', MiniMax: 'minimax|Minimax', NVIDIA: 'Nvidia|nvidia', Obsidian: 'obsidian', Ollama: 'ollama', OpenAI: 'OpenAi|Openai|openai', OpenCode: 'opencode|Opencode|Open Code', 'OpenCode Go': 'opencode-go|Opencode-go', 'OpenCode Zen': 'opencode-zen|Opencode-zen', OpenRouter: 'openrouter|Openrouter|Open Router',
  PowerPoint: 'Powerpoint|Power Point', PowerShell: 'Powershell|Power Shell', REA: 'Rea|rea', RTK: 'Rtk|rtk', Strata: 'strata', TypeScript: 'Typescript|typescript', vLLM: 'vllm|Vllm|VLLM', 'VS Code': 'VSCode|Vscode|VS code|Vs Code', 'Wi-Fi': 'Wifi|WiFi|wifi|Wi-fi|wi-fi', xAI: 'xai|Xai|XAI', YouTube: 'Youtube', 'Z.AI': 'z\\.ai|Z\\.ai',
};
const WRONG_NAMES = Object.entries(NAMES).map(([name, wrong]) => [new RegExp(`(?<![\\p{L}\\p{N}_./@:\\\\-])(?:${wrong})(?![\\p{L}\\p{N}_/@:\\\\-]|\\.\\p{L})`, 'u'), name]);
export const wrongName = (text) => WRONG_NAMES.find(([re]) => re.test(text.replace(/`[^`]*`/g, '')))?.[1] || '';
// One word for one thing in the other languages as well: [another word for it, the one that language uses, and in the English what
// makes the other one right after all]. In Spanish, "borrar" is Clear and "eliminar" is Delete.
const SKILL = '(?<![./@])skills?(?![\\p{L}:./])'; const THEIRS = /Installed apps|from Applications/; // (pages of Windows and macOS)
const TYPED = /issues, actions, repos|issues\|actions|Repository permissions/; const GIT_MERGE = /git merge|merge or rebase/; // (what to type, and GitHub's own page)
const ONE_WORD = {
  // (the keys too: public/keys.js draws them with the same words)
  de: [['Ctrl(?!\\p{L})', 'Strg'], ['Shift(?!\\p{L})', 'Umschalt'], ['Eingabetaste', 'Enter'], [SKILL, 'Fähigkeit'], ['(?<![./@<-])tools?(?![\\p{L}:./>])', 'Werkzeug'], ['bildschirmfoto', 'Screenshot'], ['tresor', 'Vault'], ['language[ -]?server', 'Sprachserver'], ['(?<!-)checks?(?!\\p{L})', 'Prüfung']],
  es: [['Mayús(?!\\p{L})', 'Shift'], ['Intro(?!\\p{L})', 'Enter'], ['añad', 'agregar'], ['borr(?!ador)', 'eliminar', /\bclear/i], ['claves? API', 'clave de API'], ['ajustes', 'configuración', /adjust/i], ['aplicaci', 'app', THEIRS], ['apag|encend', 'activar, desactivar', /\bPC on\b/], ['videos?(?!\\p{L})', 'vídeo'], [SKILL, 'habilidad'],
    ['presion', 'pulsar'], ['por defecto', 'de forma predeterminada'], ['costes?(?!\\p{L})', 'costo'], ['issues?(?!\\p{L})', 'incidencia', TYPED], ['vigil', 'seguir']],
  fr: [['Enter(?!\\p{L})', 'Entrée'], ['Esc(?!\\p{L})', 'Échap'], ['Shift(?!\\p{L})', 'Maj'], ['réglage', 'paramètre'], ['clés? d’API', 'clé API'], ['applis?(?!\\p{L})', 'application'], [SKILL, 'compétence'], ['issues?(?!\\p{L})', 'ticket', TYPED], ['surveill', 'suivre'], ['étiquet', 'tag', /label/i], ['utilisateur du sandbox', 'bac à sable']],
  id: [['ingatan', 'memori'], ['berkas', 'file'], ['(?<![./])branch(?!\\p{L})', 'cabang'], ['restart', 'mulai ulang'], ['(?:di)?nonaktif', 'mati'], [SKILL, 'keahlian'], ['otomasi', 'otomatisasi'],
    ['issues?(?!\\p{L})', 'isu', TYPED], ['alur kerja', 'workflow'], ['galat', 'kesalahan, bug'], ['daring|luring', 'online, offline'], ['(?:meny|s)aring', 'filter'], ['aksi(?!\\p{L})', 'tindakan'], ['penghapus instalasi', 'pencopot pemasangan'], ['(?:di-)?merge(?!\\p{L})', 'gabung', GIT_MERGE]],
  ja: [['記憶', 'メモリー', /rememb/i], ['自動化', 'オートメーション'], ['索引', 'インデックス'], ['目標', 'ゴール'], ['issues?(?![a-z])', 'イシュー', TYPED]],
  ko: [['그림|사진', '이미지', /photo|portrait/i], ['제공자|공급자', '제공업체'], ['아티팩트', '결과물'], ['비디오', '동영상'], ['내려받', '다운로드'], ['색인', '인덱싱'], ['라벨', '레이블'], ['리뷰', '검토'], ['일시 ?중지', '일시 정지']],
  pt: [['apag', 'excluir'], ['busc(?:ar|ando|as?)(?!\\p{L})', 'pesquisar', /fetch|review|audit|facts/i], ['aplicativ', 'app', THEIRS], ['desativ', 'desligar'], [SKILL, 'habilidade'],
    ['issues?(?!\\p{L})', 'problema', TYPED], ['embutid', 'integrado'], ['(?:às?|(?:[dn]|pel)?as?|uma|novas?|outras?|n?est?s?as?|própria|sua|minha|nenhuma|todas) branch', 'o branch'], ['merge(?!\\p{L})', 'mesclar', GIT_MERGE], ['monitora', 'acompanhar']],
  ru: [['поставщик', 'провайдер'], ['ключ\\p{L}* API', 'API-ключ'], ['скриншот', 'снимок экрана'], ['отключ', 'выключить', /disconnect|for good/i], ['промпт', 'запрос'], ['учётн\\p{L}* запис', 'аккаунт', /sandbox|only your account can read/i]],
  'zh-CN': [['服务商|提供方', '提供商'], ['账户|帐户', '账号', /windows/i], ['智能体', '代理'], ['工件|作品', '产物'], ['沙盒', '沙箱'], ['与密钥', '和密钥']],
};
export const otherWord = (text, lang, en = '') => (ONE_WORD[lang] || []).find(([other, , fits]) => !fits?.test(en) && new RegExp(/^(?:ja|ko|zh)/.test(lang) ? other : `(?<![\\p{L}\\p{N}_])(?:${other})`, 'iu').test(text.replace(/`[^`]*`/g, '')))?.[1] || '';
// A word in capitals that the English doesn't have: it shouts, or it is an abbreviation nobody knows.
const SHORT_FORMS = new Set(['WLAN', 'IBAN', 'ZIP', 'MOD']);
export const shouted = (text, en = '') => (text.replace(/`[^`]*`/g, '').match(/(?<![\p{L}\p{N}_$./{-])\p{Lu}{3,}(?![\p{L}\p{N}_./])/gu) || []).find((w) => !SHORT_FORMS.has(w) && !en.includes(w)) || '';
// How each language speaks to the person who reads: one way, everywhere. [the other way, the one to use].
const ADDRESS = {
  de: [/(?<=\p{Ll}[,;]? )(?:Sie|Ihnen|Ihr(?:e[mnrs]?)?)(?!\p{L})/u, 'du, dein'], es: [/(?<!\p{L})(?:usted|ustedes)(?!\p{L})/iu, 'tú, tu'], fr: [/(?<![\p{L}’-])(?:tu|toi|te|tes)(?![\p{L}’])|(?<!\p{L})t’\p{L}|(?<!\p{L})(?!(?:re)?faites-|dites-)\p{L}+(?:es?|s)-(?:le|la|les|en|y|moi)(?!\p{L})|(?:^|[.!?:;]\s)(?:Définis|Choisis|Saisis|Remplis|Écris|Lis|Mets|Fais|Dis|Réponds|Attends|Prends|Reviens|Résous)(?!\p{L})/iu, 'vous, votre'],
  id: [/(?<!\p{L})Anda(?!\p{L})/u, 'kamu, -mu'], ko: [/(?:(?![세까나가])[가-힣]요)(?=[.!]|\s*$|\s*[·(:,)])/u, 'the formal ending (-습니다)'], pt: [/(?<!\p{L})(?:tu|teu|tua|teus|tuas)(?!\p{L})/iu, 'você, seu'],
  ru: [/(?<!\p{L})(?:ты|тебя|тебе|тобой|тво\p{L}{1,3})(?!\p{L})/iu, 'вы, ваш'], 'zh-CN': [/您/, '你'],
};
const KO_NOUNS = /(?:필|중|주|수)요|아니요/g; // "필요" (need), "중요" (important), "아니요" (no): they end like the casual form
export const otherAddress = (text, lang, kind) => { const a = ADDRESS[lang]; return a && !(lang === 'de' && kind === 'label') && a[0].test(lang === 'ko' ? text.replace(KO_NOUNS, '') : text) ? a[1] : ''; };
// Russian: "нажми" where the app says "нажмите" everywhere else. polite: the verbs of all its texts, as they are without -те.
export const politeVerbs = (texts) => new Set([...texts].flatMap((t) => [...t.matchAll(/(?<!\p{L})(\p{L}+[ийь])те(?:сь)?(?!\p{L})/giu)].map((m) => m[1].toLowerCase())));
export const familiar = (text, polite) => (text.match(/\p{L}+/gu) || []).find((w) => polite.has(w.toLowerCase())) || '';
// A short note about a state or a result ("No chats yet", "Thread resolved") has no full stop.
export const isNote = (text) => /^(?:No|Nothing|Couldn’t|Not)\b[^.?!:]*\.$/.test(text) && !/^(?:No|Nothing)\b.*\b(?:is|are|was|were|has|could|can)\b/.test(text) && wordCount(text) <= LABEL_WORDS;
// Short times have no space ("5m", "5mnt"); a size does ("10 MB").
const UNITS = { en: 's|ms|m|h|d|w|mo|y|min|sec', id: 'dtk|md|mnt|j|hr|mgg|bln|thn', de: 'ms|Sek|Min|Std|Tg', es: 'seg|s|ms|min|h', fr: 'sec|s|ms|min|h', pt: 'seg|s|ms|min|h', ru: 'с|мс|мин|ч', ja: '秒|分|ms', ko: '초|분|ms', 'zh-CN': '秒|分钟|毫秒' };
const spacedUnit = (lang) => new RegExp(`\\{(\\d+)\\}[ \\u00a0\\u202f](${UNITS[lang] || UNITS.en})(?![\\p{L}’'])`, 'gu');
// ("с" in Russian is a second, and also "with" and "from": a time only where the English has one)
export const spacedTime = (text, lang, en = '') => (en && /^(?:ja|zh)/.test(lang) ? false : [...text.matchAll(spacedUnit(lang))].some(([, n, unit]) => unit !== 'с' || new RegExp(`\\{${n}(?::t)?\\} ?s(?:ec(?:ond)?s?)?(?!\\p{L})`, 'u').test(en)));
// Japanese and Chinese have one word for "5m" and "5 minutes", so the English says which it is: no space where it is short, one
// where it is written out. Gives what is wrong, or ''.
export function timeSpace(text, lang, en) {
  for (const [, n, gap] of /^(?:ja|zh)/.test(lang) ? text.matchAll(/\{(\d+)\}( ?)(?:毫秒|秒|分钟|分(?!の)|小时|時間)/gu) : []) {
    const [, unit = ''] = new RegExp(`\\{${n}(?::t)?\\} ?(\\p{L}+)`, 'u').exec(en) || [];
    if (gap && /^(?:s|ms|m|h|min|sec)$/.test(unit)) return 'no space between a number and a short time';
    if (!gap && /^(?:second|minute|hour)s?$/.test(unit)) return 'a space between the number and a time that is written out in English';
  }
  return '';
}
// "60MB", "{0}MB": a size keeps its space in every language.
export const gluedSize = (text) => (text.replace(/`[^`]*`/g, '').match(/(?:\d|\{\d+\})(?:[KMGT]B|[KMG]o|[КМГ]Б)(?![A-Za-zА-я])/u) || [''])[0];
// "Dateiänderungen Rückgängig Machen (rewind)": a word in brackets that is still English in every language was forgotten.
const AS_IT_IS = new Set(['cron', 'localhost', 'strata', 'libsecret', 'user']); // names, and what is typed
export const leftInBrackets = (en, texts) => (texts.length ? [...en.matchAll(/\(([a-z]{3,}(?: [a-z]+)*)\)/g)].map((m) => m[1]) : []).find((w) => !AS_IT_IS.has(w) && texts.every((x) => new RegExp(`[(（]${w}[)）]`).test(x))) || '';
// "{0}с origin": the space between {0} and the next word is gone, though the English has one. A time is written like that ("{0}ч").
export function gluedSlot(text, lang, en = '') {
  if (/^(?:ja|ko|zh)/.test(lang)) return '';
  for (const [all, before, n, after] of text.matchAll(/(\p{L}?)\{(\d+)\}(\p{L}*)/gu)) {
    const [, left, right] = new RegExp(`(.?)\\{${n}(?::t)?\\}(.{0,9})`, 'u').exec(en) || ['', '', ''];
    if ((after && /^ \p{L}/u.test(right) && !/^ (?:ms|sec|min|h|day|week|month|year)/.test(right)) || (before && left === ' ')) return all;
  }
  return '';
}
const STOP = /[.。]$/;

// The signs a language writes with: its own quote marks, full-width ones in Chinese and Japanese, and in Korean a bracket right
// behind the word. Gives the text as it should be. Code in `…`, TODO(user), provider:model and JSON stay as they are typed.
const QUOTES = { de: ['„', '“'], es: ['“', '”'], fr: ['« ', ' »'], id: ['“', '”'], ja: ['「', '」'], ko: ['“', '”'], pt: ['“', '”'], ru: ['«', '»'], 'zh-CN': ['“', '”'] };
const OWN = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー'; const END = `${OWN}）」”}\uE000`;
const re = (s) => new RegExp(s, 'gu');
// "この PCで": Japanese and Chinese keep a space between their own letters and Latin ones ("この PC で"). Gives the two letters.
export const gluedLatin = (text, lang) => (/^(?:ja|zh)/.test(lang) ? (text.replace(/`[^`]*`|\\n/g, ' ').match(new RegExp(`[A-Za-z][${OWN}]|[${OWN}][A-Za-z]`, 'u')) || [''])[0] : '');
const WIDE = [ // [half-width, how it is written] in Chinese and Japanese
  [re(`(?: |(?<![A-Za-z0-9_.*/\\]]))\\((?=[^()]*[\\p{L}\\p{N}{%@←→\uE000])([^()]*(?:\\([^()]*\\)[^()]*)*)\\) ?(?=(\\S?))`), (all, inside, next) => `（${inside}）${/ $/.test(all) && /[·\u2014–→|/+&]/.test(next) ? ' ' : ''}`],
  [re(`(?<=[${END}]) ?: (?=\\S)|(?<=[${END}]) ?:$|(?<=[A-Za-z0-9]): (?=[${OWN}「“（{])|(?<=[${OWN}]):(?=\\\\n|\\*\\*|[{「“])`), '：'],
  [re(`(?<=[${END}])\\?(?: (?=[${OWN}]))?`), '？'], [re(`(?<=[${END}])!`), '！'],
];
export function ownSigns(text, lang, en = '') {
  const [open, close] = QUOTES[lang] || []; if (!open) return text;
  const code = []; let s = text.replace(/`[^`]*`/g, (c) => `\uE000${code.push(c) - 1}\uE001`);
  if (!en.includes('"')) s = s.replace(/"([^"]*)"/g, `${open}$1${close}`);
  if (lang === 'es') s = s.replace(/«\s*([^«»]*?)\s*»/g, '“$1”');
  if (lang === 'ko') s = s.replace(/(?<=[\p{L}\p{N}}”%)\uE001]) \((?=[^()]*[\p{L}\p{N}{%@←→\uE000])/gu, '(');
  if (/^(?:ja|zh)/.test(lang)) {
    if (!en.includes('"')) for (const [half, wide] of WIDE) s = s.replace(half, wide);
    const [comma, gaps] = lang === 'ja' ? ['、', '「」'] : ['，', '“”'];
    s = s.replace(re(`(?<=[${OWN}）」”}]), ?(?=[${OWN}{「“])`), comma).replace(re(`(?<=[${OWN}]) (?=${gaps[0]})|(?<=${gaps[1]}) (?=[${OWN}])`), '');
  }
  return s.replace(/\uE000(\d+)\uE001/g, (all, i) => code[i]);
}

// Without what somebody else wrote: code, bold, quotes, {0}, a path or an address.
const ownWords = (s) => s.replace(/`[^`]*`|\*\*[^*]*\*\*|“[^”]*”|„[^“]*“|«[^»]*»/g, ' _ ').replace(/\{\d+(?::t)?\}|\S*[_=/\\]\S*/g, ' _ ');
// The words of a sentence, without the first one of each part (that one has a capital anyway).
const wordsInside = (s) => s.split(/(?<=[.!?:…])\s+|\s[·\u2014–→]\s|\\n|[()]/).flatMap((p) => (p.match(/[\p{L}\p{N}_@#][\p{L}\p{N}’'_-]*/gu) || []).slice(1)).map((w) => w.replace(/[’'-]+$/, '')).filter((w) => /^\p{L}/u.test(w));
const buttonName = (s) => s.replace(/…$/, '').replace(/ ?[(（][^)）]*[)）]:?$|:$/g, '').replace(/^\+ /, '');
// The names of buttons of two words or more in a text, however their letters are written: { at, said, want }.
function buttonsIn(text, names, most) {
  const out = []; const words = [...text.matchAll(/[\p{L}\p{N}][^\s,.;:!?()…]*/gu)];
  for (let i = 0; i < words.length; i++) for (let k = Math.min(most, words.length - i); k > (words[i][0].includes('-') ? 0 : 1); k--) {
    const last = words[i + k - 1]; const said = text.slice(words[i].index, last.index + last[0].length); const want = names.get(said.toLowerCase());
    if (want) { out.push({ at: words[i].index, said, want }); i += k - 1; break; }
  }
  return out;
}
// Names that begin a phrase which is no button: "Git worktree", "a Word document".
const NAME_WORDS = new Set([...Object.keys(NAMES).flatMap((n) => n.split(' ')), 'Git', 'Word', 'Excel', 'Windows', 'Linux', 'Markdown']);
// Pages that are called the same in every language, so they aren't in the lists.
const SAME_EVERYWHERE = ['GitHub', 'MCP', 'Obsidian', 'REA'];

// What only shows when the whole language is known: a sentence written like a name ("Search Tools by Name or by What They Do"), and
// a button that a sentence calls something else than what stands on it ("press Try again"). texts: number -> text, kindsOf(number) as
// kindOf says it. Gives { n, text, why, want }.
export function capitals(texts, code, kindsOf, { typed = readLine('typed'), theirs = readLine('theirs') } = {}) {
  const out = []; const names = new Map(); const cjk = /^(?:zh|ja|ko)\b/.test(code); // those three have no capitals
  for (const [n, s] of texts) if (kindsOf(n) === 'label') { const b = buttonName(s); if (b && !/[{}]/.test(b)) names.set(b.toLowerCase(), b); }
  const most = Math.max(2, ...[...names.keys()].map((s) => s.split(' ').length)); const own = [...names.values(), ...SAME_EVERYWHERE].filter((l) => l.length > 1);
  const talk = [...texts].filter(([n]) => /^(?:talk|detail)$/.test(kindsOf(n))).map(([n, text]) => { const plain = ownWords(text); return { n, text, plain, buttons: cjk ? [] : buttonsIn(plain, names, most) }; });
  const low = new Map(); const up = new Map(); // how often a word stands inside a sentence with a small letter, and with a capital
  const rest = ({ plain, buttons }) => { let s = ''; let at = 0; for (const b of buttons) if (b.said === b.want) { s += plain.slice(at, b.at) + ' _ '; at = b.at + b.said.length; } return wordsInside(s + plain.slice(at)); };
  if (!cjk) for (const t of talk) { t.words = rest(t); for (const w of t.words) { const m = /^\p{Ll}/u.test(w) ? low : up; m.set(w.toLowerCase(), (m.get(w.toLowerCase()) || 0) + 1); } }
  const usuallySmall = (w) => (low.get(w.toLowerCase()) || 0) >= (up.get(w.toLowerCase()) || 0);
  const isSmallWord = (w) => SMALL_WORDS[code]?.has(w.toLowerCase());
  for (const { n, text, plain, buttons, words } of talk) {
    if (words && kindsOf(n) === 'talk' && !typed.has(n)) {
      const all = words.filter((w) => !isSmallWord(w)); const caps = all.filter((w) => /^\p{Lu}[\p{Ll}’'-]*$/u.test(w) && usuallySmall(w));
      if (caps.length > 2 && caps.length > all.length / 2) out.push({ n, text, why: 'this explains something, so only its first word and names have a capital', want: caps.reduce((t, w) => t.replace(new RegExp(`(?<=[^\\p{L}])${w}(?!\\p{L})`, 'u'), w.toLowerCase()), text) });
    }
    if (theirs.has(n)) continue;
    for (const { at, said, want } of buttons) {
      const first = said.split(/[ -]/)[0]; // a German noun has its capital anyway
      if (said !== want && /^\p{Lu}\p{Ll}+$/u.test(first) && !NAME_WORDS.has(first) && /[\p{L},→] $/u.test(plain.slice(0, at)) && (code !== 'de' || usuallySmall(first))) out.push({ n, text, why: `“${said}” is not written as on its button`, want });
    }
    for (const m of text.matchAll(/(?<=→ )([^→().,;:（）。，；：“”„«»「」*]+)/gu)) {
      const name = m[1].trim(); if (/^\p{L}/u.test(name) && !out.some((p) => p.n === n && p.why.startsWith(`“${name}”`)) && !own.some((l) => name === l || name.startsWith(`${l} `) || (cjk && name.startsWith(l)))) out.push({ n, text, why: `“${name}” is not written as on its button`, want: '' });
    }
  }
  return out;
}

// A text that names a tab ("the Browser tab") calls it what stands on that tab in this language. en, texts: number -> text.
export function tabNames(en, texts) {
  const out = []; const numbers = new Map(); for (const [n, s] of en) numbers.set(s, [...(numbers.get(s) || []), n]); // (a name can be in the list more than once)
  for (const [n, s] of en) for (const m of texts.has(n) ? s.matchAll(/\b(\p{Lu}[\p{L}&]*(?: \p{Lu}[\p{L}&]*)*) tab\b/gu) : []) {
    const names = (numbers.get(m[1]) || []).map((i) => texts.get(i) || m[1]); // (one that isn't translated is the same word in both)
    if (names.length && !names.some((name) => texts.get(n).toLowerCase().includes(name.toLowerCase()))) out.push({ n, text: texts.get(n), why: `the ${m[1]} tab is called what stands on it`, want: names[0] });
  }
  return out;
}

// Every problem, as { lang, n, text, want, why }.
export function problems(codes) {
  const kinds = readKinds(); const en = readTexts('en'); const out = []; const typed = readLine('typed'); const free = readLine('free'); const theirs = readLine('theirs');
  const add = (lang, n, text, why, want = '') => out.push({ lang, n, text, why, want });
  const all = codes.map((code) => readTexts(code));
  const polite = codes.includes('ru') ? politeVerbs(readTexts('ru').values()) : new Set();
  const labels = new Set([...en].filter(([n, s]) => kindOf(n, s, kinds) === 'label').map(([, s]) => s.replace(/\s*\([^)]*\)$|…$/g, '')));
  for (const n of [...kinds.keys(), ...typed, ...free, ...readLine('theirs')]) if (!en.has(n)) add('en', n, '', 'kinds.tsv names a text that is not in en.txt');
  for (const [n, s] of en) {
    const kind = kindOf(n, s, kinds); if (kind === 'name') continue;
    if (kind === 'label' && s !== titleCase(s)) add('en', n, s, 'a label starts every word with a capital; if it tells or explains something, add its number to a talk line of kinds.tsv', titleCase(s));
    for (const [re, want] of ONE_WAY) if (re.test(s.replace(/`[^`]*`/g, ''))) add('en', n, s, `write ${want}`);
    if (!typed.has(n) && wrongName(s)) add('en', n, s, `a name is written as its owner writes it; a text that shows what to type goes on a typed line of kinds.tsv`, wrongName(s));
    if (isNote(s)) add('en', n, s, 'a short note has no full stop', s.slice(0, -1));
    if (spacedTime(s, 'en')) add('en', n, s, 'no space between a number and a short time');
    if (EITHER.test(s)) add('en', n, s, 'one text for 1 and one for more, not “(s)”');
    if (gluedSize(s)) add('en', n, s, `a size keeps its space: ${gluedSize(s)}`);
    const left = typed.has(n) ? '' : leftInBrackets(s, all.map((t) => t.get(n)).filter(Boolean)); if (left) add('en', n, s, `“(${left})” is still English in every language: translate it, or leave it out`);
    for (const m of theirs.has(n) ? [] : s.matchAll(/(?:Settings|Customizations) → ([^→().,;:]+)/g)) {
      const name = m[1].trim(); if (![...labels].some((l) => name === l || name.startsWith(`${l} `) || name.startsWith(`${l}”`))) add('en', n, s, `“${name}” is not written as on its button`);
    }
  }
  for (const code of ['en', ...codes]) for (const [n, s] of code === 'en' ? en : readTexts(code)) if (s.includes('\u2014')) add(code, n, s, 'no em dash: a colon, a comma, brackets or a full stop');
  const kindsOf = (n) => (en.has(n) ? kindOf(n, en.get(n), kinds) : '');
  for (const code of ['en', ...codes]) for (const p of capitals(code === 'en' ? en : readTexts(code), code, kindsOf)) if (!out.some((x) => x.lang === code && x.n === p.n && x.why === p.why)) out.push({ lang: code, ...p });
  for (const code of codes) for (const p of tabNames(en, readTexts(code))) out.push({ lang: code, ...p });
  for (const code of codes) for (const [n, tr] of readTexts(code)) {
    const s = en.get(n); if (!s) continue;
    const kind = kindOf(n, s, kinds); if (kind === 'name') continue;
    if (kind === 'label' && tr !== titleCase(tr, code)) add(code, n, tr, 'a label is written like the English one, every word with a capital', titleCase(tr, code));
    if (STOP.test(tr) && !s.includes('.') && kind !== 'detail' && !/\p{L}\.$/u.test(s) && !/(?:^|\s)\p{L}{1,4}\.$/u.test(tr)) add(code, n, tr, 'the English has no full stop');
    if (spacedTime(tr, code, s) || timeSpace(tr, code, s)) add(code, n, tr, timeSpace(tr, code, s) || 'no space between a number and a short time');
    if (gluedSize(tr)) add(code, n, tr, `a size keeps its space: ${gluedSize(tr)}`);
    if (gluedSlot(tr, code, s) || gluedLatin(tr, code)) add(code, n, tr, `a space is missing at ${gluedSlot(tr, code, s) || gluedLatin(tr, code)}`);
    if (!typed.has(n) && wrongName(tr)) add(code, n, tr, 'a name is written as its owner writes it', wrongName(tr));
    if (code === 'ru' && !free.has(n) && familiar(tr, polite)) add(code, n, tr, `speak to the reader one way: ${familiar(tr, polite)}те (what you say to the AI goes on a free line of kinds.tsv)`);
    if (!free.has(n) && otherAddress(tr, code, kind)) add(code, n, tr, `speak to the reader one way: ${otherAddress(tr, code, kind)} (a joke or what you say to the AI goes on a free line of kinds.tsv)`);
    if (/\p{L}'\p{L}/u.test(tr.replace(/`[^`]*`/g, ''))) add(code, n, tr, 'write the apostrophe ’');
    if (EITHER.test(tr)) add(code, n, tr, 'one text for 1 and one for more, not “(s)”');
    if (ownSigns(tr, code, s) !== tr) add(code, n, tr, 'write it with the signs of this language', ownSigns(tr, code, s));
    if (otherWord(tr, code, s)) add(code, n, tr, `one word for one thing: this language says “${otherWord(tr, code, s)}”`);
    if (kind !== 'label' && shouted(tr, s)) add(code, n, tr, `“${shouted(tr, s)}” is in capitals, and the English has no such word`);
  }
  return out;
}

// Button names in the guides (README and docs/) that are not written as on the button: **Name**, **Name…** or → Name. Only
// names of two words or more that start with a capital and that the English guide has as well: other bold words are just words.
export function guideProblems(codes) {
  const root = path.resolve(DIR, '../..'); const kinds = readKinds(); const en = readTexts('en'); const out = [];
  const bareName = (s) => s.replace(/…$/, '').replace(/ ?[(（][^)）]*[)）]$/, '');
  for (const code of ['en', ...codes]) {
    const texts = [...readTexts(code)]; const names = new Map(); const english = new Map(); const known = new Set(texts.map(([, s]) => bareName(s)));
    for (const [n, s] of texts) if (en.has(n) && kindOf(n, en.get(n), kinds) === 'label' && !/\{/.test(bareName(s)) && /\p{L}[ -]\p{L}/u.test(bareName(s))) { names.set(bareName(s).toLowerCase(), bareName(s)); english.set(bareName(s).toLowerCase(), bareName(en.get(n))); }
    if (!names.size) continue;
    const any = [...names.keys()].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const re = new RegExp(`(?:\\*\\*(${any})…?\\*\\*|→ (${any})(?![\\p{L}]))`, 'giu');
    const files = [code === 'en' ? 'README.md' : `README.${code}.md`, ...fs.readdirSync(path.join(root, 'docs', code)).filter((f) => f.endsWith('.md')).sort().map((f) => `docs/${code}/${f}`)];
    for (const file of files) { const source = fs.readFileSync(path.join(root, file.replace(/^README\.\S+\.md$/, 'README.md').replace(`docs/${code}/`, 'docs/en/')), 'utf8').toLowerCase(); fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/).forEach((line, i) => {
      for (const m of line.matchAll(re)) { const said = m[1] || m[2]; const want = names.get(said.toLowerCase()); if (said !== want && !known.has(said) && !/^\p{Ll}/u.test(said) && source.includes(english.get(said.toLowerCase()).toLowerCase())) out.push({ file, line: i + 1, text: said, want }); }
    }); }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const codes = fs.readdirSync(DIR).filter((f) => /^[a-z]{2}(-[A-Z]{2})?\.txt$/.test(f) && f !== 'en.txt').map((f) => f.slice(0, -4)).sort();
  const list = problems(codes);
  for (const p of list) console.log(`${p.lang}.txt #${p.n}: ${p.text}\n    ${p.why}${p.want ? `: ${p.want}` : ''}`);
  const guides = guideProblems(codes);
  for (const p of guides) console.log(`${p.file}:${p.line}: ${p.text}\n    written like this on its button: ${p.want}`);
  console.log(list.length ? `${list.length} texts don’t follow scripts/i18n/text-rules.md` : 'Every text follows the rules.');
  process.exitCode = list.length || guides.length ? 1 : 0;
}
