// A question with a quick answer ("One plus one equals what?", "hi", "what's the capital of France?"). With thinking
// set to Auto, a model that can think skips the thinking pass for it and answers straight away. Measured with
// gemma4:e4b: "1+1" thought for 180 tokens (about 4 s) before saying "Two". Anything that asks for work (build, fix,
// explain, compare…), has code or several numbers to work out, an attachment, or more than a short line still gets
// thinking. Shared by the app and the CLI.
import { solveAll } from './calc.js';
import { askedFor } from './onlysaid.js';
const WORK = new RegExp(String.raw`(?<!\p{L})(?:${[
  // English
  'build', 'create', 'make', 'write', 'code', 'script', 'program', 'app', 'fix', 'debug', 'refactor', 'implement',
  'explain', 'analy[sz]e', 'compare', 'plan', 'design', 'review', 'prove', 'solve', 'derive', 'calculate', 'compute',
  'translate', 'summari[sz]e', 'list', 'steps?', 'why', 'how (?:do|does|did|can|could|would|should|to|is|are)',
  'difference', 'pros', 'cons', 'essay', 'story', 'poem', 'research', 'search', 'find', 'look up', 'install', 'run',
  'test', 'check', 'open', 'read', 'file', 'folder', 'image', 'picture', 'photo', 'note', 'remember', 'recommend',
  'best', 'should i', 'idea', 'ideas',
  // Indonesian (the user writes in it too), and a few common others
  'buat(?:kan|in)?', 'bikin(?:in)?', 'tulis(?:kan)?', 'perbaik(?:i|in)', 'jelas(?:kan|in)', 'banding(?:kan)?',
  'kenapa', 'mengapa', 'bagaimana', 'gimana', 'hitung(?:kan)?', 'cari(?:kan)?', 'terjemah(?:kan)?', 'ringkas(?:kan)?',
  'rangkum(?:kan)?', 'analisis', 'langkah', 'daftar', 'rekomendasi', 'saran',
  'por qué', 'cómo', 'explica', 'pourquoi', 'comment', 'warum', 'wie',
].join('|')})(?!\p{L})`, 'iu');

// A math question the calculator already worked out (Big Brain puts the result next to it): nothing left to think
// through, unless the rest of the message asks for work ("…and explain why"). Shared by the app and the CLI.
export function quickMath(text, { attachments = 0 } = {}) {
  const t = String(text || '').trim();
  if (!t || attachments > 0 || t.length > 300 || /\n\s*\n/.test(t)) return false;
  const solved = solveAll(t);
  if (!solved.length) return false;
  const rest = solved.reduce((s, r) => s.replace(r.question, ' '), t).replace(/\b(?:calculate|compute|solve|work out|find)\b/gi, ' ');
  return rest.trim().length <= 120 && !WORK.test(rest);
}

export function quickAsk(text, { attachments = 0 } = {}) {
  const t = String(text || '').trim();
  if (!t || attachments > 0 || t.length > 120 || /\n/.test(t) || /[`{}<>;=\\|$]|https?:\/\//.test(t)) return false;
  if (t.split(/\s+/).length > 14) return false;
  if ((t.match(/\d+/g) || []).filter((n) => n.length >= 2).length >= 2) return false; // 17 x 23: worth working out
  return !WORK.test(t) && !askedFor(t); // ("rename this chat to …": without thinking, a small model only said that it did)
}
