// How a repository's branches are named, and a new name in that style. Pure: no Node or browser APIs, so the page
// (public/gitpane.js) and the server (lib/gitflow.js) read the same rules. A trait only counts when at least 3
// human-made branches are left and 60% of them share it, so one odd name never sets the style.

// Branches every repo has, and names machines make: they say nothing about how the user names their own.
const DEFAULT_BRANCHES = new Set(['main', 'master', 'develop', 'trunk', 'gh-pages', 'head']);
const MACHINE_BRANCH = /^(?:claude|codex|t3|dependabot|renovate|copilot|cursor)\/|^comedy\/helper-|[-_]?[0-9a-f]{12,}$/i;

// git's own ref rules (git-check-ref-format), plus no leading dash (it would read as a flag on the command line).
export function validBranchName(name) {
  const s = String(name || '');
  if (!s || s.length > 200 || s === '@' || s.startsWith('-') || s.startsWith('/') || s.endsWith('/') || s.endsWith('.') || /[\x00-\x20\x7f~^:?*[\]\\]/.test(s) || s.includes('..') || s.includes('@{')) return false;
  return s.split('/').every((p) => p && !p.startsWith('.') && !p.endsWith('.lock'));
}

const lastSeg = (name) => String(name).split('/').pop();
// One word in lower case is kebab style too (there is simply nothing to join yet).
export function wordsOf(name) {
  const s = lastSeg(name);
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) return 'kebab';
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(s)) return 'snake';
  if (/[a-z][A-Z]/.test(s) && !/[-_]/.test(s)) return 'camel';
  return 'other';
}

// { count, words: 'kebab'|'snake'|'camel'|'other'|'', prefix: true|false|null, prefixes: [...], examples: [up to 5] }
export function branchStyle(names) {
  const left = [...new Set((Array.isArray(names) ? names : []).map((n) => String(n || '').trim()).filter(Boolean))]
    .filter((n) => !DEFAULT_BRANCHES.has(n.toLowerCase()) && !MACHINE_BRANCH.test(n));
  const count = left.length;
  const out = { count, words: '', prefix: null, prefixes: [], examples: [] };
  if (!count) return out;
  const tally = {};
  for (const n of left) { const w = wordsOf(n); tally[w] = (tally[w] || 0) + 1; }
  if (count >= 3) {
    const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
    if (top[1] / count >= 0.6) out.words = top[0];
    const withPrefix = left.filter((n) => n.includes('/')).length;
    if (withPrefix / count >= 0.6) out.prefix = true;
    else if ((count - withPrefix) / count >= 0.6) out.prefix = false;
  }
  if (out.prefix === true) {
    const freq = new Map();
    for (const n of left) if (n.includes('/')) { const p = n.split('/')[0]; freq.set(p, (freq.get(p) || 0) + 1); }
    out.prefixes = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p).slice(0, 8);
  }
  out.examples = [...left].sort((a, b) => (wordsOf(a) === out.words ? 0 : 1) - (wordsOf(b) === out.words ? 0 : 1)).slice(0, 5);
  return out;
}

const STOP_WORDS = new Set(('the a an and or but please can could would should will shall must may might you your i me my we our us it its this that these those to for of in on at by from with as is are was were be been being do does did done have has had not no nor so than then there here what which who whom how when where why all any both each few more most other some such only own same too very just now want need like make let get got go going im id like '
  + 'yang dan di ke dari untuk dengan saya aku tolong bisa dapat akan sudah tidak tanpa ada ini itu pada adalah '
  + 'el la los las un una unos unas por para con de del al que me mi le les su es son fue ser estar como más pero o y '
  + 'le les des du je tu il elle nous vous est sont avec pour dans sur ne pas plus mais ou et '
  + 'der die das den dem ein eine einen einem einer mit für von zu ich du er sie es wir ist sind nicht und oder aber '
  + 'o os as um uma uns umas por para com de do da dos das em que eu ele ela nós é são foi ser como mais mas ou e').split(/\s+/));

// A short branch name from the user's words (at most 6 meaningful ones), written in the repo's style. No usable
// word: "ai-changes-<yyyymmdd>". With a prefix style the most common prefix leads ("feature/add-dark-mode").
export function slugBranch(text, style = null) {
  const words = String(text || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter((w) => w && !STOP_WORDS.has(w) && !/^\d{8,}$/.test(w));
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const picked = words.slice(0, 6);
  const join = style?.words === 'snake' ? '_' : style?.words === 'camel' ? '' : '-';
  let body = !picked.length ? `ai-changes-${ymd}`
    : style?.words === 'camel' ? picked.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join('')
      : picked.join(join);
  body = body.slice(0, 60).replace(/[-_]+$/, '');
  if (style?.prefix === true && style.prefixes?.length) return `${style.prefixes[0]}/${body}`;
  return body;
}

// '' when the name fits, or one plain sentence: not a valid ref, already there, or not like the repo's other branches.
export function branchProblem(name, { style = null, existing = [] } = {}) {
  const s = String(name || '').trim();
  if (!validBranchName(s)) return `"${s}" is not a valid git branch name (no spaces, ~, ^, :, ?, *, [, \\, ".." or "@{", no leading dash, no part starting with a dot or ending in .lock).`;
  if ((existing || []).some((n) => String(n) === s)) return `A branch named "${s}" already exists.`;
  if (style && style.count >= 3) {
    const wordsBad = style.words && wordsOf(s) !== style.words;
    const prefixBad = style.prefix === true ? !s.includes('/') : style.prefix === false ? s.includes('/') : false;
    if (wordsBad || prefixBad) {
      const how = [style.words && `${style.words} names`, style.prefix === true && `a prefix like ${style.prefixes[0] || 'feature'}/`, style.prefix === false && 'no prefix'].filter(Boolean).join(' with ');
      return `"${s}" does not look like this repo's other branches (${how}${style.examples?.length ? `, like ${style.examples.join(', ')}` : ''}).`;
    }
  }
  return '';
}
