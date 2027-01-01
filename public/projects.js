// A build asked for with no folder picked (a No-project chat): "create a calculator app", "bikin game ular". The
// harness makes the project a folder of its own in Comedy Harness's Projects folder before the model starts, named
// with the name the user gave ("…and name it Calcy", "called Snake Rush", "namanya Kalku") or, when they gave none,
// the name the model thinks fits. Pure functions: the app (autoProjectFolder in public/teams.js) and the checks use them.

import { asksOwnTool } from './owntools.js';

const VERB = String.raw`(?:create|make|build|write|code|develop|generate|program|scaffold|set\s?up|start|prototype|design|buat(?:kan|in)?|bikin(?:in|kan)?|kembangkan|crea|haz|erstelle)`;
const THING = String.raw`(?:apps?|applications?|games?|websites?|web\s?sites?|web\s?apps?|webpages?|web\s?pages?|landing\s?pages?|homepage|portfolio|site|pages?|halaman|programs?|tools?|scripts?|bots?|chat\s?bots?|extensions?|plugins?|add-?ons?|cli|api|server|backend|frontend|dashboard|calculator|clock|timer|stopwatch|to-?do(?:\s?list)?|tracker|editor|player|clone|project|prototype|widget|utility|converter|generator|simulator|quiz|aplikasi|permainan|situs|alat|skrip|proyek|kalkulator)`;
const BUILD = new RegExp(String.raw`\b${VERB}\b[^.?!\n]{0,60}?\b${THING}\b`, 'i');
const QUESTION = /^(?:how|what|why|which|where|when|who|is|are|does|do\s+i|do\s+you\s+know|can\s+i|should|could\s+i|would\s+it|explain|tell\s+me\s+(?:how|what|about)|gimana|bagaimana|apa|kenapa|mengapa)\b/i;
const NOT_CODE = /\b(?:presentation|slides?|powerpoint|pptx?|spreadsheet|excel|xlsx|word\s+document|docx|obsidian|vault|poem|essay|story|lyrics|e-?mail|letter|cover\s+letter|resume|summary|one[-\s]pager?|pages?\s+(?:long|of\s+(?:text|notes|writing)))\b|\bnotes?\b(?![-\s]?(?:taking|app|apps|application))/i; // (a note is Obsidian's; a note-taking app is a build)
// "make my app faster", "make the game work": changing a project that exists, not a new one.
const CHANGE = new RegExp(String.raw`\bmake\s+(?:my|our|the|this|that|it)\s+(?:[\p{L}\p{N}-]+\s+){0,2}?${THING}\b`, 'iu');

// Is this a request to build something new? (A full path in it means the user gave a folder.)
export function buildRequest(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 4000 || /```/.test(t)) return false;
  if (/[A-Za-z]:[\\/]|\\\\[\w.-]+\\/.test(t)) return false;
  if (QUESTION.test(t) && !/^(?:can|could|would|will)\s+you\b/i.test(t)) return false;
  if (NOT_CODE.test(t) || CHANGE.test(t) || asksOwnTool(t)) return false; // (a tool for the AI itself: make_tool)
  return BUILD.test(t);
}

// The name the user gave the project, or ''.
const STOP = new Set(['and', 'that', 'which', 'with', 'using', 'in', 'for', 'to', 'where', 'so', 'but', 'please', 'pls', 'then', 'it', 'dan', 'yang', 'pakai', 'pake', 'untuk', 'dengan', 'agar', 'supaya', 'biar', 'terus', 'lalu', 'ya', 'yah']);
const NAME_AFTER = [
  new RegExp(String.raw`\b(?:name|call|title)\s+(?:it|this|that|them|the\s+(?:[\p{L}\p{N}-]+\s+){0,2}?(?:${THING}|folder|repo|thing))\s+(?:as\s+)?`, 'iu'),
  new RegExp(String.raw`\b${THING}\s+(?:called|named|titled)\s+`, 'iu'),
  /\b(?:with the name|by the name of|under the name)\s+/i,
  /\b(?:namanya|namain|namai|namakan|kasih nama|beri nama|dengan nama|bernama|diberi nama)\s+/i,
  /\bname\s*[:=]\s*/i,
];
export function projectNameFrom(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  for (const re of NAME_AFTER) {
    const m = re.exec(t); if (!m) continue;
    const rest = t.slice(m.index + m[0].length);
    const q = rest.match(/^["“'`]([^"”'`\n]{1,60})["”'`]/);
    if (q) return tidyName(q[1]);
    const words = [];
    for (const w of rest.split(' ')) {
      const clean = w.replace(/[,.!?;:)\]]+$/, '');
      if (!clean || STOP.has(clean.toLowerCase()) || words.length >= 5) break;
      words.push(clean);
      if (clean !== w) break; // punctuation ended the name
    }
    const name = tidyName(words.join(' '));
    if (name) return name;
  }
  return '';
}
const tidyName = (s) => String(s || '').replace(/^["“'`]+|["”'`]+$/g, '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

// What the model is asked when the user gave no name, and how its answer is cleaned (small models add quotes,
// "Name:", a sentence…; an answer that isn't a name is dropped).
export const NAME_PROMPT = 'Name the folder for this project. Reply with the name only: 1 to 3 words in Title Case, letters and numbers only, no quotes, no punctuation, no explanation. Example: for "make a game where you catch falling stars" reply: Star Catcher';
export function cleanModelName(reply) {
  let t = String(reply || '').replace(/<think>[\s\S]*?<\/think>/gi, '').split('\n').map((l) => l.trim()).find(Boolean) || '';
  t = t.replace(/^(?:[-*#>\s]+)/, '').replace(/^(?:folder\s+)?name\s*[:=-]\s*/i, '').replace(/[*_`"“”']/g, '').replace(/[.!?,;:]+$/, '').trim();
  if (!t || t.length > 40 || t.split(/\s+/).length > 5 || /^(sure|here|okay|ok|the|i |i'|a name|certainly)\b/i.test(t)) return '';
  return tidyName(t.replace(/[^\p{L}\p{N} _-]+/gu, ' '));
}
// Last resort: the thing asked for, from the request ("create a simple calculator app" -> "Calculator App").
const FILLER = new Set(['a', 'an', 'the', 'me', 'us', 'my', 'our', 'new', 'simple', 'small', 'basic', 'quick', 'little', 'nice', 'cool', 'good', 'please', 'pls', 'some', 'sebuah', 'satu']);
export function fallbackName(text) {
  const m = String(text || '').match(new RegExp(String.raw`\b${VERB}\b((?:(?!\b(?:and|then|dan|lalu)\b)[^.?!\n,]){0,60}\b${THING}\b)`, 'i')); // up to the last thing-word: "calculator app"
  const words = (m ? m[1] : '').split(/[^\p{L}\p{N}-]+/u).filter((w) => w && !FILLER.has(w.toLowerCase()));
  const name = words.slice(-3).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  return tidyName(name) || 'New Project';
}
