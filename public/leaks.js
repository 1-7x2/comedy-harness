// What models leak into their answers (2026-12-16): tags they make up around a tool's result, like
//   <web_interact_screenshot>
//   web_interact.png
//   </web_interact_screenshot>
// the wrappers of their own chat format (<|im_end|>, <end_of_turn>, [/INST], <tool_call>), and the harness's notes to
// them copied back. None of it is meant for the user, so it is taken out of the answer: once for good when the reply
// is finished (public/turnloop.js), and while it is written, on its way to the screen (hold: a tag that is only half
// there waits). Code stays as it is: a fenced block or `inline code` can be about exactly these tags.
// And the bytes of a character, written out one by one (joinBytes).
// Pure: no browser or Node APIs, so the page and the terminal share it.
import { TOOL_ALIASES } from './toolrepair.js';

const PROTOCOL = ['tool_calls?', 'tool_responses?', 'tool_results?', 'tool_outputs?', 'tool_use', 'tool_code', 'tool_name', 'tool_input', 'function_calls?', 'function_results?', 'function_response', 'observation', 'screenshots?', 'image_(?:url|path|file|placeholder)', 'attachments?', 'system[-_]reminder'];
// The marks between turns: ChatML, Llama, Gemma, Mistral, DeepSeek (which writes them with full-width bars).
const MARKS = /<\|[a-z0-9_./ -]{1,40}\|>|<｜[^｜<>\n]{1,40}｜>|<\/?(?:start|end)_of_(?:turn|image|text)>|<\/?(?:bos|eos|pad|unk|image_soft_token|unused\d{1,3})>|<\/s>|\[\/?INST\]|\[\/?(?:TOOL_CALLS|TOOL_RESULTS|AVAILABLE_TOOLS)\]/g;
// Notes the harness wrote for the model, never for the user (public/plugins/vision.js, app.js buildMessages).
const NOTES = /^[ \t]*\[(?:Silent (?:pixel measurements|summary)|Built-in vision measured|The screenshot \w+ took just now)[^\]]*\][ \t]*$|^[ \t]*\((?:The screenshot itself comes with the next message|The picture of it comes with the next message)\.\)[ \t]*$/gm;
const CODE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|``[^\n]*?``|`[^`\n]*`)/;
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
export function cleanLeaks(text, names = [], { hold = false } = {}) {
  const src = joinBytes(text, { hold });
  if (!/<|\[\/?[A-Z]|^[ \t]*[[(]/m.test(src)) return src;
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
      t = t.replace(/<[/|｜]?[a-z_｜|][\w|｜-]*$|<[/|｜]?$/i, () => drop(''));
    }
    parts[i] = t.replace(one, () => drop('')).replace(MARKS, () => drop('')).replace(NOTES, () => drop(''));
  }
  if (!hit) return src;
  return parts.join('').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\s+$/g, '');
}

// "<think>…</think>The answer": a server that does not take the thinking apart sends it inside the answer.
export function splitThink(text) {
  const m = /^\s*<(think|thinking|thought|reasoning)>([\s\S]*?)(?:<\/\1>|$)/i.exec(String(text ?? ''));
  if (m) return { think: m[2].trim(), text: String(text).slice(m[0].length).replace(/^\s+/, ''), open: !/<\/\w+>$/.test(m[0]) };
  const end = /^([\s\S]*?)<\/think>\s*/i.exec(String(text ?? '')); // (some chat templates write the opening tag themselves)
  if (end && !/<think>|`/i.test(end[1])) return { think: end[1].trim(), text: String(text).slice(end[0].length), open: false };
  return { think: '', text: String(text ?? ''), open: false };
}
