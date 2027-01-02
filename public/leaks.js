// What models leak into their answers (2026-12-16): tags they make up around a tool's result, like
//   <web_interact_screenshot>
//   web_interact.png
//   </web_interact_screenshot>
// the wrappers of their own chat format (<|im_end|>, <end_of_turn>, [/INST], <tool_call>), and the harness's notes to
// them copied back. None of it is meant for the user, so it is taken out of the answer: once for good when the reply
// is finished (public/turnloop.js), and while it is written, on its way to the screen (hold: a tag that is only half
// there waits). Code stays as it is: a fenced block or `inline code` can be about exactly these tags.
// And what a server passes on of how a model spells: a character byte by byte (joinBytes), the letters its vocabulary uses for a
// space, a line and an emoji (Ġ, Ċ, ðŁĺĬ: joinLetters), and the marks of a cloud model's own sources (SOURCES).
// Every place that shows, copies, saves or hands on a model's words uses these: a turn (tidyAnswer in public/turnloop.js), one
// question on the side (cleanAnswer), an answer still being written (hold), and words handed on as they come (leakStream).
// Pure: no browser or Node APIs, so the page and the terminal share it.
import { TOOL_ALIASES } from './toolrepair.js';
import { dropEmptyReport, maybeReport } from './emptyreport.js';

const PROTOCOL = ['tool_calls?', 'tool_responses?', 'tool_results?', 'tool_outputs?', 'tool_use', 'tool_code', 'tool_name', 'tool_input', 'function_calls?', 'function_results?', 'function_response', 'observation', 'screenshots?', 'image_(?:url|path|file|placeholder)', 'attachments?', 'system[-_]reminder'];
// The marks between turns: ChatML, Llama, Gemma (3, and 4 with its halves <|turn> and <turn|>), gpt-oss, Cohere, Mistral, MiniMax,
// DeepSeek (which writes them with full-width bars). "f <| g |> h" is code: a mark has no space inside its bars.
const GEMMA = '(?:turn|channel|tool|tool_call|tool_response|image|audio|video|think)';
const MARKS = new RegExp(`<\\|(?! )[a-z0-9_./ ▁-]{1,40}(?<! )\\|>|<\\|${GEMMA}>|<${GEMMA}\\|>|<｜[^｜<>\\n]{1,40}｜>|<\\/?(?:start|end)_of_(?:turn|image|text)>|<\\/?(?:bos|eos|pad|unk|image_soft_token|unused\\d{1,3})>|<(?:special|extra_id|reserved|reserved_special_token)_\\d{1,4}>|<<\\/?SYS>>|\\[\\/?INST\\]|\\[\\/?(?:TOOL_CALLS|TOOL_RESULTS|AVAILABLE_TOOLS)\\]|<\\/?(?:minimax|seed|antml|mm):[a-z_]{1,30}(?:\\s[^<>\\n]{0,200})?>|\\]<\\]minimax\\[>\\[|\\]~!?b[\\][]|\\[e~\\[`, 'gi');
// The head of a turn, with the name of who speaks: without its marks "assistant" or "analysis" was left standing in the answer.
const WHO = '(?:assistant|model|user|system|developer|tool|ipython|observation|environment)';
const HEADS = new RegExp([
  `<s>\\s*(?=\\[INST\\]|<<SYS|<\\|)`, // (Llama 2's own start; any other "<s>" may be struck-out text: ends)
  `<\\|im_start\\|>[ \\t]*${WHO}(?:[ \\t]+name=\\S+)?[ \\t]*(?:\\n|$|(?=<))`, `<\\|start_header_id\\|>\\s*${WHO}\\s*<\\|end_header_id\\|>\\n{0,2}`, `<\\|start_of_role\\|>\\s*${WHO}\\s*<\\|end_of_role\\|>`,
  `(?:<start_of_turn>|<\\|turn>)[ \\t]*${WHO}[ \\t]*(?:\\n|$|(?=<))`,
  `(?:<\\|start\\|>\\s*${WHO}(?:[ \\t]+to=\\S+)?\\s*)?<\\|channel\\|>\\s*\\w+(?:[ \\t]+to=[\\w.]+)?(?:\\s*<\\|constrain\\|>\\s*\\w+)?\\s*<\\|message\\|>`, `<\\|start\\|>\\s*${WHO}(?:[ \\t]+to=\\S+)?(?:\\s*<\\|message\\|>|\\s*$)`,
].join('|'), 'gi');
// Where a cloud model has it from, in marks only its own app can draw.
const SOURCES = /[ \t]*【\d+(?::\d+)?†[^】\n]{0,120}】|[ \t]*:contentReference\[oaicite:\d+\](?:\{index=\d+\})?|[ \t]*\[oaicite:\d+\]|\[cite_start\]|[ \t]*\[cite:[ \t]*\d[\d\s,–-]*\]|[ \t]*\bcite(?:turn\d+[a-z]+\d+)+|<grok:render\b[\s\S]*?<\/grok:render>/g;
const PRIVATE = /[ \t]*\uE200([^\uE200\uE201]*)\uE201/g; // (the same between letters nobody else uses: "cite", "url" with its name, "entity" with its word)
const privateWord = (all, inner) => { const [kind, a = ''] = inner.split('\uE202'); const lead = /^[ \t]*/.exec(all)[0]; if (kind === 'url') return lead + a; if (kind === 'entity') { try { return lead + (JSON.parse(a)[1] || ''); } catch { return lead + a; } } return ''; };
// Is there anything here that could be one of all these? (Most answers: no, and that is all it takes.)
const LEAKY = /[<◁【▁ĠĊ\uE200-\uE206âðï]|[\s~♡♥♪]>[ \t]*$|\[\/?[A-Z]|\[(?:cite|oai|e~)|\][<~]|:contentR|citeturn|^analysis[A-Z]|^[ \t]*[[(]/m;
// Notes the harness wrote for the model, never for the user (public/plugins/vision.js, app.js buildMessages).
const NOTES = /^[ \t]*\[(?:Silent (?:pixel measurements|summary)|Built-in vision measured|The screenshot \w+ took just now|The picture \w+ made just now)[^\]]*\][ \t]*$|^[ \t]*\((?:The (?:screenshot|picture) itself comes with the next message|The picture of it comes with the next message)\.\)[ \t]*$/gm;
const CODE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|``[^\n]*?``|`[^`\n]*`)/;
// Half of a mark at the end of what is written so far: it waits until it is whole.
const HALF = /(?<=[\s~♡♥♪])>[ \t]*$|(?:<\|im_start\|>|<start_of_turn>|<\|turn>|<\|start\|>|<\|start_header_id\|>|<\|start_of_role\|>|<\|channel\|?>|<\|constrain\|>)\s*[\w.= ]{0,40}(?:<[^<>\n]{0,40}>?[ \t]*\w{0,20}){0,3}$|<[/|｜]?[A-Za-z_｜|][\w|｜:▁-]*$|<[/|｜]?$|<[|｜][^<>\n]{0,40}$|<<\/?S?Y?S?>?$|\[\/?[A-Z_]{0,20}$|\[c(?:i(?:t(?:e[^\]\n]{0,40})?)?)?$|\[oai[^\]\n]{0,20}$|◁[^▷\n]{0,12}$|[ \t]*【(?:\d[^】\n]{0,120})?$|[ \t]*\uE200[^\uE201]{0,400}$|[ \t]*:(?:c[a-zA-Z]{0,15}(?:\[[^\]\n]{0,20}\]?)?(?:\{[^}\n]{0,12})?)?$|[▁ĠĊ]+$|[ \t]*\bcite(?:t|tu|tur|turn[\da-z]*)?$|[âðï][\u0122-\u0143\u00a1-\u00bf€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–\u2014˜™š›œžŸ]{0,2}$/;
// A block that holds no words for the user: nothing, a file name, an address or path, a number, or JSON.
const bare = (t, hold) => { const s = t.trim(); return !s || (hold && /^\S{1,120}$/.test(s)) || /^[\w .()@+-]{1,120}\.\w{2,5}$/.test(s) || /^(?:https?:|data:|file:|[A-Za-z]:[\\/]|\.{0,2}\/)\S*$/.test(s) || /^[\d\s.,x×-]+$/.test(s) || /^[[{][\s\S]*[\]}]$/.test(s); };

// "<0xF0><0x9F><0x94><0x80>" is 🔀. A model without that character in its vocabulary spells it in bytes, and some servers pass
// the names of those pieces on instead of the character. Here they become it again.
//   hold    the text is still being written: a character that is only half there waits
//   strict  only whole characters of two bytes and more; a byte alone stays as it is (files and other things a tool writes)
// In `inline code` they stay: that is how one writes about them.
function charsOf(run, strict) {
  const tags = run.match(/<0x[0-9a-f]{2}>/gi); const b = tags.map((x) => parseInt(x.slice(3, 5), 16)); let out = '';
  for (let i = 0; i < b.length;) {
    const x = b[i]; const n = x >= 0xc2 && x <= 0xdf ? 2 : x >= 0xe0 && x <= 0xef ? 3 : x >= 0xf0 && x <= 0xf4 ? 4 : 1; const rest = b.slice(i + 1, i + n);
    if (n > 1 && rest.length === n - 1 && rest.every((y) => y >> 6 === 2)) { const cp = rest.reduce((c, y) => (c << 6) | (y & 63), x & (255 >> (n + 1))); if (cp >= [0, 0, 128, 2048, 65536][n] && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)) { out += String.fromCodePoint(cp); i += n; continue; } }
    if (strict) out += tags[i]; else if (x === 9 || x === 10 || (x > 31 && x < 127)) out += String.fromCharCode(x); // (a byte that is no character is nothing to read)
    i++;
  }
  return out;
}
export function joinBytes(text, { hold = false, strict = false } = {}) {
  let src = String(text ?? ''); if (!/<0x[0-9a-f]/i.test(src) && !(hold && /<0?x?$/i.test(src))) return src;
  if (hold) {
    src = src.replace(/<(?:0(?:x[0-9a-f]{0,2})?)?$/i, ''); const tail = /(?:<0x[0-9a-f]{2}>)+$/i.exec(src)?.[0] || ''; const last = (tail.match(/<0x[0-9a-f]{2}>/gi) || []).map((x) => parseInt(x.slice(3, 5), 16)); let k = 1; while (k < 4 && k < last.length && last[last.length - k] >> 6 === 2) k++;
    const lead = last[last.length - k] || 0; if ((lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1) > k) src = src.slice(0, src.length - 6 * k); // (its last bytes are still to come)
  }
  const parts = src.split(CODE); for (let i = 0; i < parts.length; i++) if (i % 2 === 0 || /^(?:```|~~~)/.test(parts[i])) parts[i] = parts[i].replace(/(?:<0x[0-9a-f]{2}>)+/gi, (run) => charsOf(run, strict || i % 2 === 1));
  return parts.join('');
}
// The same in everything a tool is given: a file with such a character in it is written with the character.
export function joinBytesIn(v) {
  if (typeof v === 'string') return v.includes('<0x') ? v.replace(/(?:<0x[0-9a-f]{2}>)+/gi, (run) => charsOf(run, true)) : v;
  if (Array.isArray(v)) return v.map(joinBytesIn); return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, joinBytesIn(x)])) : v;
}

// The letters GPT's vocabulary (and Llama's, Qwen's, DeepSeek's…) writes bytes with: "Ġ" is a space, "Ċ" a new line, "âĢĻ" is ’ and
// "ðŁĺĬ" is 😊. The same bytes read as Windows letters are "â€™" and "ðŸ˜Š". What a real language could mean stays: Turkish "Çı",
// Maltese "Ġgantija". So a space or a line is one only in the middle of words ("RiceĠis"), and then all of the text is read this way.
const WIN = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–\u2014˜™š›œ\u009džŸ';
const byteOf = (c) => { const n = c.codePointAt(0); if (n >= 0x122 && n <= 0x142) return n - 0xa2; if (n === 0x143) return 0xad; const w = WIN.indexOf(c); return w >= 0 ? 0x80 + w : n; };
const NEXT = `[\\u0122-\\u0143\\u00a0-\\u00bf${WIN}]`; const THREE = new RegExp(`ð${NEXT}{3}|[âï]${NEXT}{2}`, 'g'); const ANY = new RegExp(`[ð-ô]${NEXT}{3}|[à-ï]${NEXT}{2}|[Â-ß]${NEXT}`, 'g');
const fromLetters = (run) => { const b = [...run].map(byteOf); const n = b.length; if (b.slice(1).some((x) => x >> 6 !== 2)) return run; const cp = b.slice(1).reduce((c, x) => (c << 6) | (x & 63), b[0] & (255 >> (n + 1))); return cp >= [0, 0, 128, 2048, 65536][n] && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : run; };
function joinLetters(src) {
  if (!/[ĠĊâðï]/.test(src)) return src;
  const parts = src.split(CODE); const all = parts.some((p, i) => i % 2 === 0 && /[\p{Ll}\p{P}\d][ĠĊ]+[\p{L}\p{P}\d]/u.test(p)); // (in `inline code` it may be about them)
  const read = (t) => (all ? t.replace(ANY, fromLetters).replace(/Ġ/g, ' ').replace(/Ċ/g, '\n').replace(/ĉ/g, '\t') : t.replace(THREE, fromLetters));
  return parts.map((p, i) => (i % 2 === 0 || /^(?:```|~~~)/.test(p) ? read(p) : p)).join('');
}
// "▁Rice▁is▁ready": how Llama 2, Gemma and Mistral write a space. A little chart (▁▂▃▅▇) stays one.
const joinSpaces = (t) => (t.includes('▁') && !/[▂-█]/.test(t) ? t.replace(/(?<!▁)▁(?=[\p{L}\p{N}\p{P}])/gu, ' ') : t);

const cache = new Map();
function tagNames(names) {
  const key = names.join();
  if (!cache.has(key)) {
    if (cache.size > 20) cache.clear();
    // (a tool with a one-word name, "computer", is left out on its own: <computer> may be the user's own XML)
    const tools = [...new Set([...names, ...Object.keys(TOOL_ALIASES), ...Object.values(TOOL_ALIASES)])].filter((n) => /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/i.test(n)).sort((a, b) => b.length - a.length);
    const any = [...PROTOCOL, ...tools].join('|');
    cache.set(key, { pair: new RegExp(`<((?:${any})(?:[_-][a-z0-9_-]{1,40})?)(?:\\s[^<>\\n]{0,300})?>([\\s\\S]*?)<\\/\\1\\s*>`, 'gi'), one: new RegExp(`<\\/?(?:${any})(?:[_-][a-z0-9_-]{1,40})?(?:\\s[^<>\\n]{0,300})?\\/?>`, 'gi') });
  }
  return cache.get(key);
}
// names: the tools the model has (their names start most of these tags).
// "Hello! How can I help you today? /genq": the tone tags people write are explained to the model, and a small one ends its own answers with
// them (gemma4:e4b, 2027-01-01). Those nobody needs from it go; /s and /j behind a joke stay. Being written: the tag waits until it is over.
const TAG_END = /(?<=[.!?…)\]"”’'*~。！？]|\p{Extended_Pictographic}|\uFE0F)[ \t]+\/(?:genq?|n?srs|pos|neg|neu|nm|nbh|lh|hyp|li|ot|nf)\s*$/u; const TAG_COMING = /(?<=[.!?…)\]"”’'*~。！？]|\p{Extended_Pictographic}|\uFE0F)[ \t]+\/[a-z]{0,4}$/u;
const noTag = (t, hold) => (/\/[a-z]{0,4}\s*$/.test(t) ? t.replace(hold ? TAG_COMING : TAG_END, '') : t);
// No em dash anywhere in Comedy Harness (scripts/i18n/text-rules.md, 5), and models write them all the time. A short dash between its spaces is
// right in every language. Code stays as it is, and so does the sign itself when the talk is about it ("an em dash is “…”").
const LONG = '\u2014'; const TALK = /\bem[\s-]?dash|U\+2014|geviertstrich|tiret cadratin|длинн\p{L}* тире|破折号/iu;
export function plainDashes(text, hold = false) {
  if (!text.includes(LONG)) return text; let before = '';
  if (hold) { const open = /`[^`\n]*$/.exec(text.replace(new RegExp(CODE.source, 'g'), (m) => '\u0000'.repeat(m.length))); const at = open ? text.indexOf(LONG, open.index) : -1; text = at >= 0 ? text.slice(0, at).replace(/[ \t]+$/, '') : text.replace(/[ \t]*\u2014+[ \t]*$/, ''); } // (what follows decides how it is written)
  return text.split(CODE).map((part, i) => {
    const so = before; before += part; if (i % 2 || !part.includes(LONG)) return part;
    return part.replace(/([ \t]*)(\u2014+)([ \t]*)/g, (m, a, d, b, at) => {
      const all = so + part.slice(0, at); const p = all.slice(-1); const n = part[at + m.length] || ''; if (TALK.test(all) || (!a && !b && /[“"'«‘„([]/.test(p) && /[”"'»’“)\]]/.test(n))) return m;
      if (!a && !b && /\d/.test(p) && /\d/.test(n)) return '–'; const first = !p || p === '\n'; const last = (!n && i === 0 && at + m.length === part.length) || n === '\n' || n === '\r'; if (first && last) return a + '–'.repeat(d.length) + b; return `${first ? a : ' '}–${last ? '' : ' '}`;
    });
  }).join('');
}
// "the \`<div\`> tag": gemma4:e4b closes the code before the tag's own ">", which then stood alone in the text (2027-01-02). It goes back in.
const TICKED = /`(<\/?[A-Za-z][\w:-]*(?:\s[^`<>\n]{0,120})?\/?)`>/g; const FENCED = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$))/; const TICK_NEAR = /`(?:<(?:\/?(?:[A-Za-z][^`<>\n]{0,140}(?:`>?)?)?)?)?$/; // (being written: from the opening mark on it waits until it is clear)
function tickedTags(t, hold) {
  if (!t.includes('`')) return t; const s = /`<\/?[A-Za-z]/.test(t) ? t.split(FENCED).map((p, k) => (k % 2 ? p : p.replace(TICKED, '`$1>`'))).join('') : t; if (!hold) return s;
  const line = s.slice(s.lastIndexOf('\n') + 1); const m = TICK_NEAR.exec(line); return m && line.slice(0, m.index).split('`').length % 2 && !s.slice(0, -line.length || undefined).split(FENCED).at(-1)?.startsWith('```') ? s.slice(0, s.length - line.length + m.index) : s;
}
// Whole notes the harness wrote for the model beside the user's message or a result (public/plugins/*.js, turnloop.js, app.js, cli.js): a small model
// repeats one now and then, on a line of its own or behind its last sentence. qwen3.5:4b, 2027-01-02: "This text has **30 words**." and then all of
// "[Worked out exactly by Comedy Harness (correct; use as is, …): The text in this message …]". Being written: it waits from its first word on.
const APP = 'Comedy (?:Harness|Chat)'; const MAY_BEGIN = '(?:^[ \\t]*|(?<=[.!?…)”"*:。！？][ \\t]*))\\[';
const SAID_BY_US = `(?:Silent (?:pixel (?:measurements|& text)|summary of)|Built-in vision(?: measured| comparison|,)|The screenshot \\w+ took just now|The picture (?:\\w+ made just now|of the sound that)|Worked out exactly by ${APP}|(?:Joke guide|Wordplay check|Reading guide) added by ${APP}|(?:System reminder f|F)rom ${APP}, not |${APP}(?:: |, not |[’']s colou?r picker| (?:check|checked|ran its|searched the web|opened the link|wrote this request|asked the user)\\b)|Thinking aid: |Colou?rs picked earlier from|What ran before, looked up by|Web search results fetched just now by|The user's latest earlier chats|Parts of the user's earlier chats)`;
const WHOLE_NOTE = new RegExp(`${MAY_BEGIN}${SAID_BY_US}[\\s\\S]*?\\](?=[ \\t]*$)`, 'gm'); const OPEN_NOTE = new RegExp(`${MAY_BEGIN}${SAID_BY_US}[\\s\\S]*$`, 'm'); const BEGINNINGS = ['Silent pixel ', 'Silent summary ', 'Built-in vision ', 'The screenshot ', 'The picture ', 'Worked out exactly by Comedy ', 'Joke guide added', 'Wordplay check added', 'Reading guide added', 'System reminder from Comedy ', 'From Comedy ', 'Comedy Harness', 'Comedy Chat', 'Thinking aid: ', 'Colours picked', 'What ran before, ', 'Web search results fetched', 'The user\'s latest', 'Parts of the user\'s'];
function notesOut(text, hold) {
  if (!text.includes('[')) return text; const parts = text.split(FENCED); const last = parts.length - 1;
  const out = parts.map((p, i) => { if (i % 2) return p; let t = p.replace(WHOLE_NOTE, ''); if (hold && i === last) { const at = t.search(OPEN_NOTE); if (at >= 0) t = t.slice(0, at); else { const m = /\[([A-Z][\w ,:'-]{0,40})?$/.exec(t); if (m && BEGINNINGS.some((b) => b.startsWith(m[1] || '') || (m[1] || '').startsWith(b))) t = t.slice(0, m.index); } } return t === p ? p : t.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+(?=\n|$)/g, ''); }).join(''); return out === text ? text : out.replace(/^\n+|\s+$/g, '');
}
export const cleanLeaks = (text, names = [], { hold = false, plain = false } = {}) => plainDashes(noTag(dropEmptyReport(takeOut(tickedTags(notesOut(String(text ?? ''), hold), hold), names, hold), { hold, plain }), hold), hold); // (and a report that only says "None")
function takeOut(text, names, hold) {
  const src = joinLetters(joinBytes(text, { hold }));
  if (!LEAKY.test(src) && !(hold && HALF.test(src.slice(-200)))) return src;
  const { pair, one } = tagNames(names);
  const parts = src.split(CODE);
  let hit = false;
  const drop = (s) => { hit = true; return s; };
  for (let i = 0; i < parts.length; i += 2) {
    let t = parts[i];
    t = t.replace(pair, (_, __, inner) => drop(bare(inner) ? '' : inner.trim()));
    if (hold && i === parts.length - 1) {
      // Half a tag at the end, or a block that is open and holds nothing to read so far.
      one.lastIndex = 0; let m; let from = -1;
      while ((m = one.exec(t))) if (!m[0].startsWith('</') && bare(t.slice(m.index + m[0].length).replace(/<[^<>]*$/, ''), true)) { from = m.index; break; }
      if (from >= 0) t = drop(t.slice(0, from));
      t = t.replace(HALF, () => drop('')).replace(/(?<=(?:\n|[.!?:)…。！？])\s*)<(?:think|thinking|thought|reasoning)>[\s\S]*$/i, () => drop('')); // (a second thought that isn't over yet)
    }
    t = t.replace(one, () => drop('')).replace(HEADS, () => drop('')).replace(/<\|"\|>/g, () => drop('"')).replace(MARKS, () => drop('')).replace(NOTES, () => drop(''))
      .replace(SOURCES, () => drop('')).replace(PRIVATE, (...a) => drop(privateWord(...a))).replace(/[\uE200-\uE206]/g, () => drop('')).replace(/<cite index="[^"\n]{0,80}">([\s\S]*?)<\/cite>/g, (_, inner) => drop(inner));
    const spaced = joinSpaces(t); if (spaced !== t) t = drop(spaced);
    parts[i] = ends(t, i === 0, i === parts.length - 1, drop);
  }
  if (!hit) return src;
  return parts.map((t, i) => (i % 2 ? t : t.replace(/[ \t]+(?=\n)/g, '').replace(/\n{3,}/g, '\n\n'))).join('').replace(/^\n+|\s+$/g, ''); // (code keeps its empty lines)
}

// "<s>…</s>" around everything, or a "</s>" nobody opened, are a model's own start and end; "<s>struck</s>" is struck out.
// "[PAD][SEP]" is one right after the last word.
function ends(t, first, last, drop) {
  if (t.includes('s>')) {
    if (first && last) t = t.replace(/^\s*<s>([\s\S]*)<\/s>\s*$/, (all, inner) => (/<\/?s>/.test(inner) || (inner.length < 200 && !/\n/.test(inner.trim())) ? all : drop(inner)));
    let open = 0; t = t.replace(/<(\/?)s>/g, (all, end) => { if (!end) { open++; return all; } if (open) { open--; return all; } return drop(''); });
    if (first && open) t = t.replace(/^\s*<s>/, () => drop(''));
  }
  return last ? t.replace(/(?<=[^\s\]])(?:\[(?:PAD|SEP|EOS|UNK|MASK|CLS)\])+\s*$/, () => drop('')).replace(/(?<=\S[ \t]*[~♡♥♪] ?|\S[ \t]+)(?<![-=<>][ \t]*)>[ \t]*$/, () => drop('')) : t; // ("Hee hee. ~>": half a mark, or half a face)
}

// "<think>…</think>The answer": a server that does not take the thinking apart sends it inside the answer. Every family has marks of
// its own for it, and some think more than once. A mark in code is about it; so is <think> in the middle of a sentence.
const THOUGHTS = [ // [how it starts, how it ends, is it a mark that can't be anything else]
  [/<(think|thinking|thought|reasoning)>/gi, (m) => new RegExp(`</${m[1]}>`, 'i'), false],
  [/<(seed|mm):think>/gi, (m) => new RegExp(`</${m[1]}:think>`, 'i'), true], [/\[THINK\]/g, () => /\[\/THINK\]/, true], [/◁think▷/g, () => /◁\/think▷/, true],
  [/<\|START_THINKING\|>/g, () => /<\|END_THINKING\|>/, true], [/<\|begin_of_thought\|>/g, () => /<\|end_of_thought\|>/, true], [/<\|channel>[ \t]*thought\b/g, () => /<channel\|>/, true],
  [/(?:<\|start\|>\s*assistant\s*)?<\|channel\|>\s*analysis\b[^<\n]{0,60}<\|message\|>/g, () => /<\|(?:end|call|return)\|>|(?=<\|start\|>)/, true],
  [/^analysis(?=[A-Z"“'])/g, () => /assistantfinal/, true], // (gpt-oss, when the server has taken only the marks out)
];
const ONLY_END = /^([\s\S]*?)(?:<\/think>|\[\/THINK\]|◁\/think▷|<\/(?:seed|mm):think>|<\|END_THINKING\|>|<\|end_of_thought\|>)\s*/i;
const inCode = (t, at) => { const before = t.slice(0, at); if ((before.match(/^[ \t]*(?:```|~~~)/gm) || []).length % 2) return true; return (before.slice(before.lastIndexOf('\n') + 1).match(/`/g) || []).length % 2 === 1; };
export function splitThink(text) {
  let t = String(text ?? ''); const said = []; let open = false;
  if (!/think|thought|reasoning|analysis/i.test(t)) return { think: '', text: t, open };
  for (const [start, endOf, sure] of THOUGHTS) {
    start.lastIndex = 0;
    for (let m; (m = start.exec(t));) {
      const before = t.slice(0, m.index); const first = !before.trim(); const from = m.index + m[0].length; const end = endOf(m).exec(t.slice(from));
      if ((!sure && !first && !(end && /(?:\n|[.!?:)…。！？])\s*$/.test(before))) || inCode(t, m.index)) continue;
      const inner = t.slice(from, end ? from + end.index : undefined).trim(); if (inner) said.push(inner); if (!end) open = true;
      const after = end ? t.slice(from + end.index + end[0].length) : ''; const gap = /\n\s*$/.test(before) || /^\s*\n/.test(after) ? '\n\n' : ' ';
      t = first ? after.replace(/^\s+/, '') : after.trim() ? before.trimEnd() + gap + after.trimStart() : before.trimEnd(); start.lastIndex = 0;
    }
  }
  const end = !said.length && ONLY_END.exec(t); // (some chat templates write the opening tag themselves)
  if (end && !/<think>|`/i.test(end[1])) return { think: end[1].trim(), text: t.slice(end[0].length), open: false };
  return { think: said.join('\n\n'), text: t, open };
}

// What a model said when it was asked one thing on the side (a title, a summary, /btw, a move at the board): the answer alone.
export const cleanAnswer = (text, names = []) => cleanLeaks(splitThink(text).text, names);

// What of `now` is not said yet when `said` is out already. Cleaning may take a space out again that has gone out, so only the
// letters count. null: something else was said before, now it reads differently.
export function restOf(said, now) {
  if (now.startsWith(said)) return now.slice(said.length);
  const a = said.replace(/\s+/g, ''); let at = 0; let k = 0;
  while (k < a.length && at < now.length) { if (/\s/.test(now[at])) at++; else if (now[at] === a[k]) { at++; k++; } else return null; }
  if (k < a.length) return null; return /\s$/.test(said) ? now.slice(at).replace(/^[ \t]+/, '') : now.slice(at);
}
// Words handed on as they come (to an IDE, to a script): push(more) gives write() only what is sure by now, end() the rest.
export function leakStream(write, names = []) {
  let all = ''; let sent = ''; let held = false; // held: the last words wait for more
  const show = (hold) => {
    let now = hold ? cleanLeaks(splitThink(all).text, names, { hold }) : cleanAnswer(all, names); held = hold && now !== all; if (hold) now = now.replace(/[ \t]+$/, ''); // (a space before a mark goes with it)
    const more = restOf(sent, now) ?? now; if (more) write(more); if (more || now.length >= sent.length) sent = now;
  };
  return {
    push(t) {
      if (!t) return; all += t; if (held || /\[[^\]]{0,60}$/.test(all.slice(-64)) || TICK_NEAR.test(all.slice(-160)) || all.includes(LONG) || LEAKY.test(t) || HALF.test(all.slice(-200)) || TAG_COMING.test(all.slice(-40)) || 'analysis'.startsWith(all.trim()) || maybeReport(all)) { show(true); return; }
      const more = all.slice(sent.length).replace(/[ \t]+$/, ''); if (more) { write(more); sent += more; }
    },
    end() { if (all) show(false); all = ''; sent = ''; held = false; },
  };
}
