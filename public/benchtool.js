// The benchmark tool (lib/benchmark.js): what its numbers mean, what a call of it comes down to for the permission rules, and the
// words around both. Shared by the server, the page and the terminal. No browser or Node APIs.
import { PROVIDER_MAP } from './providers.js';

export const BENCHMARK = 'benchmark';
const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]).map((x) => (x && typeof x === 'object' ? x.command ?? x.run ?? x.name ?? x.model ?? '' : x)).map((x) => String(x).trim()).filter(Boolean);
export const benchCommands = (a = {}) => list(a.commands ?? a.command).slice(0, 5);
export const benchModels = (a = {}) => list(a.models ?? a.model).slice(0, 6);
// A model on this PC costs nothing; one of a provider does, and Ollama's own cloud models go out, too.
export const isPaidModel = (ref) => { const s = String(ref || '').trim(); const head = s.includes(':') ? s.slice(0, s.indexOf(':')) : ''; return /[:-]cloud$/i.test(s) || (!!head && head !== 'ollama' && !/^local-/.test(head) && Object.hasOwn(PROVIDER_MAP, head)); };
// What a call does, in the terms the rules know: running these commands, asking this website, opening this program.
export function benchCalls(a = {}) {
  const open = String(a.open || '').trim(); const out = benchCommands(a).map((command) => ({ name: 'run_command', args: { command } }));
  if (open) out.push(/^https?:\/\//i.test(open) ? { name: 'web_fetch', args: { url: open } } : { name: 'open_application', args: { target: open } });
  if (benchModels(a).some(isPaidModel)) out.push({ name: 'paid', args: {} }); return out;
}

// What somebody types after /benchmark, or after "comedy benchmark", as a call of the tool:
//   node a.js vs node b.js     npm run build against last commit     https://example.com     model gemma4:e4b     open notepad     … x20
export const BENCH_HELP = 'What should be measured? A command that ends by itself (node a.js), two to compare (node a.js vs node b.js), the same before your changes (node a.js against last commit), an address (https://…), a program (open notepad) or models (model, model gemma4:e4b). x20 at the end: 20 runs.';
export function readBench(text) {
  const args = {}; let t = String(text || '').trim().replace(/\s+(?:--runs[= ]\s*|x\s?)(\d{1,3})\s*$/i, (_, n) => { args.runs = Number(n); return ''; }).replace(/\s+(?:--)?against[= ]\s*(.+)$/i, (_, w) => { args.against = w.trim().replace(/^["']|["']$/g, ''); return ''; }).trim();
  if (!t) return null; if (/^https?:\/\/\S+$/i.test(t)) return { ...args, open: t }; const open = /^(?:--)?open(?:ing)?[= ]\s*(.+)$/i.exec(t)?.[1]; if (open) return { ...args, open: open.trim().replace(/^["']|["']$/g, '') };
  const models = /^(?:--)?(?:models?|tokens?(?: (?:per|a) second)?|tok\/s)\b[= ]?\s*(.*)$/i.exec(t); if (models) return { ...args, models: models[1].split(/[\s,]+|\bvs\b/i).filter((x) => x && !/^(?:vs\.?|and|of)$/i.test(x)).concat(models[1].trim() ? [] : ['this']) };
  t = t.replace(/^(?:--)?commands?[= ]\s*/i, ''); return { ...args, commands: t.split(/\s+(?:vs\.?|versus)\s+/i).map((c) => c.trim().replace(/^"([^"]*)"$|^'([^']*)'$/, '$1$2')).filter(Boolean) };
}
// The same out of the words of a command line: several that were put in quotes are several commands.
export const readBenchWords = (words, { runs, against, open, model } = {}) => { const args = plainWords(words) || {}; if (runs) args.runs = Number(runs); if (against) args.against = against; if (open) args.open = open; if (model) args.models = [...(args.models || []), ...String(model).split(',')]; return Object.keys(args).some((k) => ['commands', 'models', 'open'].includes(k)) ? args : null; };
const plainWords = (words) => { const list = (words || []).map(String); const own = list.findIndex((w) => /^--?(?:runs|against|open|models?)\b/i.test(w)); const head = own < 0 ? list : list.slice(0, own); const tail = own < 0 ? '' : ` ${list.slice(own).join(' ')}`; return readBench(`${head.length > 1 && head.some((w) => /\s/.test(w)) ? head.join(' vs ') : head.join(' ')}${tail}`.trim()); };

// ---------------------------------------------------------------- the numbers
export const median = (x) => { const s = [...x].sort((a, b) => a - b); const m = s.length >> 1; return !s.length ? NaN : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const spread = (x) => { const m = median(x); return x.length > 1 && m ? median(x.map((v) => Math.abs(v - m))) * 1.4826 / m : 0; }; // (one slow run doesn't count for more than it is: median, not mean)
// How often would chance alone put the two lists this far apart? All ways to deal the numbers out when there are few, 20,000 dealt ones
// when there are many (always the same ones, so the same numbers give the same answer). By rank, so that one wild run decides nothing.
export function chance(a, b) {
  const all = [...a, ...b]; const order = all.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]); const rank = new Array(all.length); for (let i = 0; i < order.length;) { let j = i; while (j < order.length && order[j][0] === order[i][0]) j++; for (let k = i; k < j; k++) rank[order[k][1]] = (i + j + 1) / 2; i = j; }
  const n = a.length; const mid = (n * (all.length + 1)) / 2; const seen = Math.abs(rank.slice(0, n).reduce((s, r) => s + r, 0) - mid) - 1e-9; if (!n || !b.length) return 1;
  let ways = 1; for (let i = 0; i < n; i++) ways = (ways * (all.length - i)) / (i + 1);
  if (ways <= 20_000) { let far = 0; let count = 0; const deal = (at, left, sum) => { if (!left) { count++; if (Math.abs(sum - mid) >= seen) far++; return; } for (let i = at; i <= rank.length - left; i++) deal(i + 1, left - 1, sum + rank[i]); }; deal(0, n, 0); return far / count; }
  let s = 12345; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; }; let far = 0; const r = [...rank]; for (let t = 0; t < 20_000; t++) { let sum = 0; for (let i = 0; i < n; i++) { const j = i + Math.floor(rnd() * (r.length - i)); [r[i], r[j]] = [r[j], r[i]]; sum += r[i]; } if (Math.abs(sum - mid) >= seen) far++; } return far / 20_000;
}
// -> { ratio: how much less time b takes (1.4 = 1.4 times as fast), sure: 'yes' | 'maybe' | 'no' }. Less than 2% is no difference anybody has.
// (Three runs can't tell chance from a difference by counting. When the gap between the two is several times as wide as either of them is
// spread, like 54 against 20 tokens per second, nobody has to count.)
// A run that took much longer than all the others: something else was busy on the PC just then. With 232 ms and one of 1.53 s against 1.30 s the
// answer was "No difference that can be told from chance: 82% less time" (2027-01-02). One in five at most is left aside, and the answer says so.
function calm(x, more) {
  const m = median(x); const s = 1.4826 * median(x.map((v) => Math.abs(v - m))); const wild = x.length < 5 ? [] : x.filter((v) => (more ? m - v > Math.max(6 * s, m / 3) : v - m > Math.max(6 * s, m / 2)));
  return wild.length && wild.length <= x.length / 5 ? { kept: x.filter((v) => !wild.includes(v)), wild } : { kept: x, wild: [] };
}
export function versus(a, b, { more = false } = {}) {
  const A = calm(a, more); const B = calm(b, more); const wild = [...A.wild, ...B.wild]; const [x, y] = [A.kept, B.kept];
  const ratio = median(a) / median(b); const p = chance(a, b); const apart = Math.abs(1 - ratio) >= 0.02; const overlap = Math.max(...x) >= Math.min(...y) && Math.max(...y) >= Math.min(...x);
  const few = Math.min(a.length, b.length); const gap = Math.max(Math.min(...x) - Math.max(...y), Math.min(...y) - Math.max(...x)); const wide = Math.max(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y), 0.005 * median(a)); const far = gap >= 3 * wide;
  return { ratio, p, overlap, wild, sure: !apart ? 'no' : p < 0.01 || (!overlap && few >= 5 && (!wild.length || gap >= wide)) || (far && few >= 3) ? 'yes' : p < 0.05 || (!overlap && few >= 3) || (far && few === 2) ? 'maybe' : 'no' };
}
export const inTime = (ms) => (!Number.isFinite(ms) ? '?' : ms < 1 ? `${(ms * 1000).toFixed(0)} µs` : ms < 10 ? `${ms.toFixed(2)} ms` : ms < 1000 ? `${ms.toFixed(ms < 100 ? 1 : 0)} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);
export const range = (x) => (x.length > 1 ? `${inTime(median(x))} (${inTime(Math.min(...x))} to ${inTime(Math.max(...x))})` : inTime(x[0]));
// "1.41 times as fast (29% less time). Sure: …" b against a, both lists of milliseconds. more: bigger numbers are better (tokens per second).
export function verdict(a, b, { now = 'It', more = false } = {}) {
  const v = more ? versus(b, a, { more }) : versus(a, b); const pct = more ? Math.round(Math.abs(v.ratio - 1) * 100) : Math.round(Math.abs(1 - 1 / v.ratio) * 100); const quick = v.ratio >= 1; const noise = Math.round(Math.max(spread(a), spread(b)) * 100);
  if (v.sure === 'no') return `No difference that can be told from chance: ${pct < 1 ? 'the same' : `${pct}% ${more ? (quick ? 'more' : 'fewer') : quick ? 'less time' : 'more time'}`}, and the runs differ by about ${Math.max(1, noise)}% among themselves.${Math.min(a.length, b.length) < 10 ? ' More runs (runs: 20) could show a smaller one.' : ''}`;
  const times = quick ? v.ratio : 1 / v.ratio; const how = `${now} ${now === 'It' || now === 'It is now' ? '' : 'is '}`.replace('It is now ', 'It is now ').replace(/^It $/, 'It is '); const size = times >= 1.1 ? `${times.toFixed(2)} times as ${quick ? 'fast' : 'slow'}` : `a little ${quick ? 'faster' : 'slower'}`;
  return `${how}${size} (${pct}% ${more ? (quick ? 'more' : 'fewer') : quick ? 'less time' : 'more time'}). ${v.sure === 'yes' ? `That is sure: ${v.overlap ? 'chance alone does this less than once in a hundred times' : 'even the closest runs don’t overlap'}.` : 'That is likely, not sure: too few runs, or they differ too much. Measure again with more (runs: 20).'}${v.wild.length ? ` (${v.wild.length === 1 ? 'One run was' : `${v.wild.length} runs were`} much slower than the rest, ${v.wild.map((w) => (more ? w.toFixed(1) : inTime(w))).join(' and ')}: something else was busy just then, so ${v.wild.length === 1 ? 'it is' : 'they are'} left aside.)` : ''}`;
}
