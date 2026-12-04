// Project notes in Obsidian, the shared half (the app, the CLI and the server use it; no browser or Node APIs here).
// Every AI in Comedy Harness that works on a project knows it the way Jarvis knows a suit: the harness finds the
// project's folder in the connected vault (by the working folder, the name the user gives, a project the message
// names, or what it says the project does), tells the model what is in it, and after each job writes a log entry
// and keeps "Working With Me" up to date. All of it is done in code (lib/projectnotes.js does the files), so small
// local models get it too. This file: the rules the user states, the plain project name, and the log entry text.
import { fallbackName } from './projects.js';

// ------------------------------------------------------------------ names
// Folder names that say nothing about the project ("New folder", "src", "test2"): the project gets a plain name instead.
const GENERIC = /^(?:new folder(?:\s*\(\d+\))?|untitled(?: folder)?|folder\s*\d*|tests?\d*|testing|temp|tmp|scratch|sandbox|src|source|code|app|apps|projects?\s*\d*|my\s*projects?\s*\d*|work|workspace|dev|desktop|downloads|documents|home|repo|repos|git|github|\d+|[a-z])$/i;
export const genericFolderName = (name) => !String(name || '').trim() || GENERIC.test(String(name).trim());

// The plainest name for the thing asked for: "make a calculator app" -> "Calculator Project", "a timer app" ->
// "Timer Project" (the user's own example). '' when the words don't say what it is.
const KIND = /^(?:apps?|applications?|programs?|tools?|scripts?|projects?|software|websites?|sites?|webpages?|pages?|aplikasi|proyek|program|alat|skrip|situs|halaman)$/i;
const THING_AFTER = /([\p{L}\p{N}-]+(?:\s+[\p{L}\p{N}-]+)?)\s+(?:app|application|game|website|site|web\s?app|tool|program|bot|project|dashboard|extension|plugin|api|server|clone)\b/iu;
const FILLER = new Set(['a', 'an', 'the', 'my', 'our', 'your', 'this', 'that', 'new', 'simple', 'small', 'basic', 'quick', 'little', 'nice', 'cool', 'good', 'some', 'on', 'in', 'of', 'for', 'to', 'with', 'and', 'me', 'us', 'sebuah', 'satu', 'aku', 'saya', 'ku']);
const title = (w) => w.charAt(0).toUpperCase() + w.slice(1);
export function basicProjectName(text) {
  let words = [];
  const fb = fallbackName(text);
  if (fb && fb !== 'New Project') words = fb.split(/\s+/);
  else {
    const m = String(text || '').match(THING_AFTER);
    if (m) words = `${m[1]} ${m[0].slice(m[1].length).trim()}`.split(/\s+/).filter((w) => !FILLER.has(w.toLowerCase()));
  }
  while (words.length > 1 && KIND.test(words.at(-1))) words.pop(); // "Calculator App" -> "Calculator"
  while (words.length > 1 && KIND.test(words[0])) words.shift(); // "Aplikasi Kalkulator" -> "Kalkulator"
  if (KIND.test(words[0] || '') && words.length === 1) words = [];
  const base = words.slice(-3).map(title).join(' ').replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
  return base ? `${base} Project` : '';
}

// ------------------------------------------------------------------ the rules the user states
// "Always ask before downloading", "never use emoji", "don't touch the tests", "I prefer dark themes", "from now on
// reply in Indonesian", "jangan pakai emoji", "pastikan jalan di HP"… A sentence counts only when it STARTS with the
// cue (after "please", "oh btw" and the like), so "it never loads" or "the button always crashes" (a bug, not a rule)
// don't. Questions, file names, code and links are left out: those are the task, not how the user likes to work.
const R = String.raw`(?![\p{L}\p{N}])`;
const cue = (alts) => new RegExp(`^(?:${alts.join('|')})${R}`, 'iu');
const CUES = [
  cue(['always', 'never', 'from now on', 'make sure', 'be sure to', 'remember to', 'remember that', 'do not', "don[’']?t", 'stop (?:doing|using|adding|making|writing|asking)', 'no more', 'avoid',
    'i (?:really |much |always )?(?:prefer|like|love|hate|dislike|expect)', "i (?:do not|don[’']?t) (?:like|want|need)", "i[’']?d (?:rather|prefer|like)", "i[’']?m not a fan of", 'you (?:should|must) (?:always|never)', 'keep (?:it|things|everything|them) (?:simple|short|small|clean|minimal|consistent|fast|light)']),
  cue(['selalu', 'jangan', 'pastikan', 'mulai sekarang', 'usahakan', '(?:aku|saya|gue|gw) (?:lebih )?(?:suka|benci|pengen|ingin)', '(?:aku|saya|gue|gw) (?:gak|nggak|ga|tidak|enggak) (?:suka|mau)', '(?:gak|nggak|ga|tidak) usah']),
  cue(['siempre', 'nunca', 'jamás', 'asegúrate', 'prefiero', 'me gusta', 'odio', 'a partir de ahora', 'no (?:uses|hagas|pongas|cambies|añadas)']),
  cue(['toujours', 'jamais', 'assure-toi', 'assurez-vous', 'je préfère', "j[’']aime", 'je déteste', 'à partir de maintenant', "n[’']utilise pas", 'ne (?:mets|change|touche) pas']),
  cue(['immer', 'niemals', 'nie', 'achte darauf', 'ich bevorzuge', 'ich mag', 'ich hasse', 'ab jetzt', 'bitte keine?']),
  cue(['sempre', 'nunca', 'certifique-se', 'prefiro', 'eu gosto', 'odeio', 'a partir de agora', 'não (?:use|faça|coloque|mude|adicione)']),
  cue(['всегда', 'никогда', 'убедись', 'я предпочитаю', 'мне нравится', 'ненавижу', 'с этого момента', 'не (?:используй|делай|меняй|добавляй|трогай)']),
  /^(?:必ず|常に|絶対に|今後は|これからは)|(?:しないで(?:ください)?|ないでください)[。！]?$/u,
  /^(?:항상|절대|앞으로는|꼭)|하지\s?마(?:세요)?[.!]?$/u,
  /^(?:总是|永远|不要|别再|必须|以后|从现在起|我喜欢|我不喜欢)/u,
];
const LEAD = new RegExp(`^(?:(?:please|pls|plz|also|and|but|oh|btw|by the way|ok|okay|so|just|and also|oh yeah|oh yea|tolong|juga|dan|terus|oh ya|trus|por favor|s'il te plaît|bitte|пожалуйста)${R}[\\s,:;-]*)+`, 'iu');
const NOT_RULE = /\b(?:don[’']?t|do not|never) (?:know|understand|see|get|think|remember|mind|worry)\b|\bi (?:like|love) (?:it|this|that)\b/i;
const TASKY = /`|https?:\/\/|[\\/][\w.-]+|\b[\w-]+\.(?:js|ts|jsx|tsx|py|html?|css|json|md|txt|bat|ps1|java|cs|cpp|go|rs|rb|php|yml|yaml|xml|sql|lua)\b/i;
const CJK = /[぀-ヿ㐀-鿿가-힯]/;
export function userRules(text, max = 3) {
  const out = [];
  const t = String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/\r/g, '');
  for (const raw of t.split(/(?<=[.!?。！？])\s+|\n+|(?<=[。！？])/u)) {
    let s = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim();
    if (!s || /[?？]\s*$/.test(s) || TASKY.test(s) || NOT_RULE.test(s)) continue;
    const core = s.replace(LEAD, '').trim();
    const long = CJK.test(core) ? core.length >= 4 : core.split(/\s+/).length >= 3;
    if (!long || core.length > 220 || !CUES.some((re) => re.test(core))) continue;
    s = core.charAt(0).toUpperCase() + core.slice(1);
    if (!/[.!。！]$/.test(s)) s += CJK.test(s) ? '。' : '.';
    if (!out.some((x) => sameRule(x, s))) out.push(s);
    if (out.length >= max) break;
  }
  return out;
}
const ruleWords = (s) => new Set(String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean));
// The same rule said again ("Always ask before downloading." / "always ask before downloading anything"): most of
// the words in common. CJK text has no spaces: compared by characters.
export function sameRule(a, b) {
  const sa = String(a || '').replace(/^\(\d{4}-\d{2}-\d{2}\)\s*/, ''); const sb = String(b || '').replace(/^\(\d{4}-\d{2}-\d{2}\)\s*/, '');
  if (CJK.test(sa) || CJK.test(sb)) { const ca = new Set(sa.replace(/\s|[。！.!]/g, '')); const cb = new Set(sb.replace(/\s|[。！.!]/g, '')); const both = [...ca].filter((c) => cb.has(c)).length; return both / Math.max(ca.size, cb.size, 1) >= 0.75; }
  const wa = ruleWords(sa); const wb = ruleWords(sb);
  const both = [...wa].filter((w) => wb.has(w)).length;
  return both / Math.max(Math.min(wa.size, wb.size), 1) >= 0.8 && both / Math.max(wa.size, wb.size, 1) >= 0.6;
}

// ------------------------------------------------------------------ the log entry
// facts: what the turn's tools really did (public/report.js reportFacts), as plain lists so it can travel as JSON.
export function plainFacts(f) {
  if (!f) return null;
  return { changed: [...(f.changed || [])], added: [...(f.added || [])], removed: [...(f.removed || [])], ran: f.ran || [], checked: f.checked || [] };
}
const fileItem = ([p, st]) => `\`${String(p).replace(/`/g, '')}\`${st ? ` (+${st.add} −${st.del})` : ''}`;
const listOf = (items, n = 8) => (items.length > n ? `${items.slice(0, n).join(', ')} and ${items.length - n} more` : items.join(', '));
const oneLine = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : t; };
// What the reply said, in a sentence or two: before its report, without code, links or Markdown marks.
export function replyGist(reply, n = 280) {
  let t = String(reply || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```[\s\S]*?```/g, ' ').replace(/^\s*\*\*Report\*\*[\s\S]*$/m, '');
  const cut = t.search(/^\s*(?:#{1,4}\s*)?(?:\*\*|__)?(?:changed|added|fixed along the way|verified|not done|report|summary)(?:\*\*|__)?\s*:?/im);
  if (cut > 40) t = t.slice(0, cut);
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^#+\s*/gm, '').replace(/[*_`>|]/g, '').replace(/\s+/g, ' ').trim();
  const sentences = t.match(/[^.!?。！？]+[.!?。！？]+/gu) || [t];
  let out = '';
  for (const s of sentences) { if ((out + s).length > n && out) break; out += s; }
  return oneLine(out || t, n);
}
// One entry in the day's log note. Every line comes from what really happened (the tool log), plus the user's words
// and the gist of the reply.
export function logEntry({ time, asked, done, facts, reads = [], model = '', mode = '', chat = '', stopped = false }) {
  const f = facts || { changed: [], added: [], removed: [], ran: [], checked: [] };
  const head = oneLine(asked, 70).replace(/[#[\]]/g, '') || 'Work';
  const lines = [`## ${time} · ${head}`];
  const titled = chat && !String(asked || '').toLowerCase().startsWith(String(chat).replace(/[….\s]+$/, '').toLowerCase()); // a title that is just the first words of the request says nothing new
  const meta = [model, titled ? `chat “${oneLine(chat, 50)}”` : '', mode && mode !== 'agent' ? `${mode} mode` : '', stopped ? 'stopped before the end' : ''].filter(Boolean);
  if (meta.length) lines.push(`*${meta.join(' · ')}*`);
  lines.push('', `**Asked:** ${oneLine(asked, 400) || '(no words)'}`);
  if (done) lines.push(`**Done:** ${oneLine(done, 320)}`);
  const items = [];
  if (f.changed.length) items.push(`- Changed: ${listOf(f.changed.map(fileItem))}`);
  if (f.added.length) items.push(`- Added: ${listOf(f.added.map(fileItem))}`);
  if (f.removed.length) items.push(`- Removed: ${listOf(f.removed.map((p) => `\`${p}\``))}`);
  if (f.ran.length) items.push(`- Ran: ${f.ran.slice(-6).map((r) => `\`${oneLine(r.command, 90).replace(/`/g, '')}\` ${r.bg ? '(left running)' : r.ok ? '(worked)' : `(failed${r.code !== null && r.code !== undefined && r.code !== '0' ? `, exit ${r.code}` : ''})`}`).join('; ')}`);
  if (f.checked.length) items.push(`- Opened to check: ${listOf(f.checked.map((u) => `<${u}>`), 4)}`);
  if (reads.length && !f.changed.length && !f.added.length) items.push(`- Looked at: ${listOf(reads.map((p) => `\`${String(p).replace(/`/g, '')}\``), 6)}`);
  if (items.length) lines.push('', ...items);
  return `${lines.join('\n')}\n`;
}
// Is a turn worth a log entry? It used tools on the project (changed, ran, checked or read something).
export const loggable = (f, reads = []) => !!f && (f.changed.length || f.added.length || f.removed.length || f.ran.length || f.checked.length || reads.length) > 0;
