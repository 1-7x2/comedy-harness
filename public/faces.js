// Kaomoji and the "~" of a voice that sings stay as they were written (2027-01-01). Markdown read them as formatting: "(>_<)"
// lost its mouth, "T_T ... *_*" lost their eyes, ">///<" at the start of a line became a quote, and one "~♡ ... ~" crossed out a whole
// sentence: "~>//ω//~" was shown as a crossed-out ">//ω//". In all saved chats looked at, every single one of those was a mistake.
//
// hideFaces(text) puts a stand-in for each sign of a face that Markdown would act on, showFaces(drawn) puts the signs back once the
// Markdown is drawn. The stand-ins are U+FDD0 to U+FDEF, which Unicode keeps free for exactly this: no text has them. Code,
// formulas, addresses and HTML are left alone. One line is read at a time, so an answer that is still being written looks the same.
// Used by the page, an exported chat (public/markdown.js), the terminal (lib/cli-ui.js) and office files (lib/mdformat.js).
// Pure: no browser or Node APIs.
const SIGNS = '*_~^=|\\`<>$+:[]#-!';
const codeOf = (c) => String.fromCharCode(0xFDD0 + SIGNS.indexOf(c));
const HIDE = /[*_~^=|\\`<>$+:[\]]/g;
const hide = (s) => s.replace(HIDE, codeOf);
const SHOW = /[\uFDD0-\uFDE1]/g;
export const showFaces = (s, as = (c) => c) => { const t = String(s ?? ''); return /[\uFDD0-\uFDE1]/.test(t) ? t.replace(SHOW, (c) => as(SIGNS[c.charCodeAt(0) - 0xFDD0])) : t; };

// What is nearly only ever in a face: its eyes, mouths, cheeks, arms and tears.
const PARTS = '▽﹏∀‿◡◠ヮ益Д皿△▲∇´｀`･・•◕◔●○⊙◉°ﾟ゜˘˃˂ᴗᗜ╥╯╰ಠಥツシﾉノヾヽ＼／ᵔᵕ￣≧≦＞＜∩∪♡♥☆★✧♪♫¬∠」｣｡ˊˋ˵˶＾ёෆ༎ຶ';
const PART = new RegExp(`[${PARTS}]`); const OMEGA = /[ωΦдσ]/;
// A face in plain letters: eye, mouth, eye. Stars for eyes only with a mouth that is no letter: "(*v*)" is a v in italics.
const EYE = '[\\^><T;@=xXoO0uUqQ\'"~.,-]'; const MOUTH = '(?:[_.\\-oOwWvV3]{1,3}|\\/{1,3}[._wω]?\\/{0,3})'; const TRIM = '[\\s=>"\';,:.~+|*<-]{0,3}';
const ASCII = new RegExp(`^${TRIM}(?:${EYE}\\s?${MOUTH}\\s?${EYE}|\\^\\^|[*$]\\s?[_.-]{1,3}\\s?[*$]|_ ?_)${TRIM}$`);
const WORD = /[\p{L}\p{N}]{3,}/u;
const isFace = (inner) => inner.length <= 26 && !(WORD.test(inner) && !/^[^\p{Ll}\p{Lu}]*$/u.test(inner)) && (ASCII.test(inner) || PART.test(inner) || (OMEGA.test(inner) && /[>^<;=]/.test(inner)));
// A face in brackets with its arms: "¯\_(ツ)_/¯", "\(^o^)/", "_(:3」∠)_", "(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧".
const BRACKETS = /([\\¯_<＼ヽヾ]{0,3})([(（])([^()（）\n]{1,26})([)）])([_/¯>ﾉノ]{0,3})/g;
const inBrackets = (t) => t.replace(BRACKETS, (all, left, open, inner, close, right) => (isFace(inner) ? hide(all) : all));
// A face without brackets, standing on its own: ">_<", "^_^", "T_T", ">//ω//<", ">:3".
const BARE = /(?<![\p{L}\p{N}_*`\\/])(?:>\s?(?:[_.owv﹏ω]|\/{1,3}[._wω]?\/{0,3})\s?<|\^(?:[_.\-owωv]{0,3})\^|([-;=T@])[_.w]{1,3}\1|\*_{1,3}\*|[<>]_[<>]|<\/?3)(?![\p{L}\p{N}_*`/])/gu;
const START = /^(\s*)(>(?=[:;=]['-]?[()[\]DPpOo3/\\|]+(?:[\s~.,!?]|$)|\/{1,3}[._wω]?\/{0,3}<|[_.owvω﹏]<))/; // (at the start of a line ">:(" would be a quote)
const SPARKLES = /[*:.]*[･｡ﾟ゜][*:.･｡ﾟ゜°✧✦☆★♡]*/g;
// "~": a model crosses out with "~~", and sings with "~". One pair of them crosses out only when it stands around plain words in a
// line that doesn't sing ("~one~", as on GitHub). "H~2~O" is the low 2 it always was.
const LOW = /[A-Za-z)\]]~(?:[\d+\-−]{1,6}~(?!~)|[A-Za-z\d]{1,4}~(?![~\p{L}]))/gu;
const PAIR = /(?<=^|[\s([{"'“‘])~(?=[\p{L}\p{N}])[^~\n]*[\p{L}\p{N}.!?)]~(?=$|[\s)\]}.,;:!?"'”’])/gu;
function tildes(t) {
  if (!/(?<!~)~(?!~)/.test(t)) return t;
  const keep = []; const save = (s) => { keep.push(s); return `\uFDEE${keep.length - 1}\uFDEF`; };
  let out = t.replace(/~~+/g, save).replace(LOW, save);
  const rest = out.replace(PAIR, ''); const sings = /[\p{L}\p{N}!?.…♡♥♪♫]~|~[♡♥♪♫☆★✧]/u.test(rest) || /[♡♥♪♫]/.test(out);
  if (!sings) out = out.replace(PAIR, save);
  out = out.replace(/~/g, codeOf('~')); for (let i = 0; i < 3 && out.includes('\uFDEE'); i++) out = out.replace(/\uFDEE(\d+)\uFDEF/g, (_, n) => keep[+n]);
  return out;
}

// What is no prose: code, formulas, addresses, HTML. (A face with a backtick or a dollar in it is found before these are.)
const KEEP = /(`+[^`\n](?:[^\n]*?[^`\n])?`+(?!`)|\$\$[^\n]*?\$\$|\\\([^\n]*?\\\)|\\\[[^\n]*?\\\]|\$(?=[^\s$])[^$\n]*?[^\s$]\$(?!\d)|<\/?[a-z][^<>\n]*>|(?:https?:\/\/|www\.)[^\s<>]+|\]\([^()\s]*\))/gi;
const ODD = /[(（][^()（）`$\n]*(?:`|\$_+\$)[^()（）`$\n]*[)）]/g; // (`・ω・´), ($_$)
const MAYBE = /[~^<>`$\\¯･｡ﾟ]|_[^\p{L}\p{N}]|[^\p{L}\p{N}]_|\*[^\p{L}\p{N}]|[(（][^()（）\n]{0,26}[_*=|]/u;
export function hideLine(line) {
  const s = String(line ?? ''); if (!MAYBE.test(s)) return s;
  let t = s.replace(ODD, (all) => (isFace(all.slice(1, -1).replace(/\$/g, '*')) ? hide(all) : all)).replace(/(^|\s)(\\[(（][^()（）\n]{1,12}[)）]\/|\$_{1,3}\$)(?=\s|$|[~♡.,!?])/g, (_, a, face) => a + hide(face)); // (and "\(^o^)/" or "$_$", which start like a formula)
  t = t.split(KEEP).map((p, i) => (i % 2 ? p : inBrackets(p.replace(SPARKLES, (x) => (x.includes('*') ? hide(x) : x))).replace(BARE, hide))).join('');
  t = t.replace(START, (_, space, face) => space + hide(face));
  return t.split(KEEP).map((p, i) => (i % 2 ? p : tildes(p))).join('');
}
// A whole text: what stands in a block of code or of formulas stays as it is.
export function hideFaces(text) {
  const src = String(text ?? ''); if (!MAYBE.test(src)) return src;
  let fence = ''; let math = false;
  return src.split('\n').map((line) => {
    const f = /^[ \t]*(`{3,}|~{3,})/.exec(line);
    if (f) { if (!fence) { fence = f[1]; return line; } if (f[1][0] === fence[0] && f[1].length >= fence.length && !line.slice(f[0].length).trim()) { fence = ''; return line; } }
    if (fence) return line;
    if (/^\s*(?:\$\$|\\\[)\s*$/.test(line) || (math && /\$\$\s*$|\\\]\s*$/.test(line))) { math = !math; return line; }
    return math ? line : hideLine(line);
  }).join('\n');
}
