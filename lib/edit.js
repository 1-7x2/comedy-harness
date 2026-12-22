// Surgical edits: how edit_file, multi_edit and apply_patch find the text to change, for any model.
//
// What the other harnesses do (studied with Reverse Engineer Anything, see README "Surgical edits"):
// - DeepSeek Harness (dsh-tool-str-replace-editor, dsh-fs-patch): an edit must match one place; an ambiguous match
//   names every line it matched; old and new must differ; a patch is checked in full before any file changes, and
//   its hunks are found with looser and looser passes (exact, trailing spaces, both ends, typographic punctuation).
// - OpenCode (opencode.tool.edit): exact first, then retries that ignore typographic quote, dash and space variants
//   and trailing whitespace; the line-number prefix copied from read output is never part of the text; the file's
//   CRLF or LF endings are kept.
//
// Comedy Harness does all of that, plus what small models need most: when old_string is not found, the error shows
// the closest lines of the file (with line numbers and the first line that differs), so the next try can copy them
// exactly; line-range edits (start_line/end_line) for a model that cannot reproduce text; and re-indenting the new
// text when only the indentation was off. Every pass must find exactly one place, so a loose pass never edits the
// wrong spot: two candidates are an error that lists both line numbers.

export class EditError extends Error {}

const EOL_OF = (text) => (/\r\n/.test(text) && !/(^|[^\r])\n/.test(text) ? '\r\n' : '\n');
const lf = (s) => String(s ?? '').replace(/\r\n/g, '\n');

// read_file prints "  12  text" (Comedy Harness), DeepSeek Harness "12: text", others "12\ttext" or "    12→text".
const NUMBERED = /^\s*\d+(?:  |: |\t|→|\|)/;
// Every line numbered, or every line but the first (a model that started copying after the first number).
export function stripLineNumbers(s) {
  const lines = lf(s).split('\n');
  const body = lines.filter((l) => l.trim());
  const count = body.filter((l) => NUMBERED.test(l)).length;
  if (!body.length || !count) return null;
  if (count < body.length && !(count === body.length - 1 && body.length > 1 && !NUMBERED.test(body[0]))) return null;
  return lines.map((l) => l.replace(NUMBERED, '')).join('\n');
}

// Models sometimes double-escape: old_string arrives as one line with literal \n and \t in it.
function unescapeOnce(s) {
  if (/\n/.test(s) || !/\\[nt"']/.test(s)) return null;
  return s.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\'/g, "'");
}

const TYPED = /[\u2018\u2019\u201a\u201b\u2032\u201c\u201d\u201e\u201f\u2033\u2010-\u2015\u2212\u00a0\u2002-\u200a\u202f\u205f\u3000\u2026]/; // any of the characters below: most lines have none, and one look is all they need
const typo = (s) => (!TYPED.test(s) ? s : s
  .replace(/[‘’‚‛′]/g, "'")
  .replace(/[“”„‟″]/g, '"')
  .replace(/[‐-―−]/g, '-')
  .replace(/[  -   　]/g, ' ')
  .replace(/…/g, '...'));

// Line passes, strictest first. Each compares whole lines.
const PASSES = [
  { how: 'ignoring trailing spaces', norm: (l) => l.replace(/\s+$/, '') },
  { how: 'ignoring typographic quotes, dashes and spaces', norm: (l) => typo(l).replace(/\s+$/, '') },
  { how: 'ignoring indentation', norm: (l) => typo(l).trim(), reindent: true },
  { how: 'ignoring spacing inside lines', norm: (l) => typo(l).trim().replace(/\s+/g, ' '), reindent: true },
];

function trimEdgeBlank(lines) {
  let a = 0; let b = lines.length;
  while (a < b && !lines[a].trim()) a++;
  while (b > a && !lines[b - 1].trim()) b--;
  return lines.slice(a, b);
}

function findLineMatches(fileLines, pat, norm) {
  if (!pat.length || pat.length > fileLines.length) return [];
  const want = pat.map(norm);
  const got = fileLines.map(norm);
  const hits = [];
  for (let i = 0; i + want.length <= got.length; i++) {
    let ok = true;
    for (let k = 0; k < want.length; k++) if (got[i + k] !== want[k]) { ok = false; break; }
    if (ok) { hits.push(i); i += want.length - 1; }
  }
  return hits;
}

const indentOf = (l) => /^[ \t]*/.exec(l)[0];
function reindent(newLines, oldFirst, fileFirst) {
  const oi = indentOf(oldFirst); const fi = indentOf(fileFirst);
  if (oi === fi) return newLines;
  return newLines.map((l) => {
    if (!l.trim()) return l;
    if (l.startsWith(oi)) return fi + l.slice(oi.length);
    return l; // less indented than the first old line: leave it as the model wrote it
  });
}

// Line by line: each new line takes the file's own indentation of the old line it stands for (same position when
// the counts match, otherwise the same text), plus whatever the model indented it beyond its old line. A model that
// flattened the block (every line at 4 spaces, as read_file's "    3    return" suggests) still keeps the file's
// nesting. Lines with no counterpart follow the shift of the line before them.
function shiftIndent(line, mi, fi) {
  const ni = indentOf(line);
  if (ni.startsWith(mi)) return fi + line.slice(mi.length);
  if (mi.startsWith(ni)) { const cut = mi.length - ni.length; return (fi.length >= cut ? fi.slice(0, fi.length - cut) : '') + line.slice(ni.length); }
  return fi + line.slice(ni.length);
}
function reindentByLines(newLines, pat, fileBlock) {
  const used = new Set();
  let carry = null; let prevFile = null;
  // The model's lines all at one level while the file's are not: its indentation says nothing about nesting.
  const modelLevels = new Set(pat.filter((l) => l.trim()).map(indentOf));
  const fileLevels = new Set(fileBlock.filter((l) => l.trim()).map(indentOf));
  const flat = modelLevels.size === 1 && fileLevels.size > 1;
  const unit = (() => { const t = fileBlock.find((l) => /^\t/.test(l)); if (t) return '\t'; const n = Math.min(...fileBlock.map((l) => indentOf(l).length).filter((x) => x > 0)); return Number.isFinite(n) ? ' '.repeat(n) : '  '; })();
  return newLines.map((l, i) => {
    if (!l.trim()) return l;
    let j = newLines.length === pat.length ? i : -1;
    if (j < 0 || !pat[j]?.trim()) j = pat.findIndex((p, k) => !used.has(k) && p.trim() === l.trim());
    if (j >= 0 && fileBlock[j] !== undefined && pat[j].trim()) {
      used.add(j);
      carry = { mi: indentOf(pat[j]), fi: indentOf(fileBlock[j]) };
      prevFile = fileBlock[j];
      return shiftIndent(l, carry.mi, carry.fi);
    }
    if (flat && prevFile !== null) { // a new line in a flattened block: the previous line's level, deeper after an opener
      const lvl = indentOf(prevFile) + (/[{([:]\s*$/.test(prevFile.trim()) ? unit : '');
      prevFile = lvl + l.trim();
      return prevFile;
    }
    return carry ? shiftIndent(l, carry.mi, carry.fi) : l;
  });
}

const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;
function countExact(hay, needle) {
  const at = [];
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) at.push(i);
  return at;
}

// Numbered lines from..to (1-based, inclusive) of LF text, for error messages and edit results.
export function numbered(text, from, to) {
  const lines = lf(text).split('\n');
  const a = Math.max(1, from); const b = Math.min(lines.length, to);
  const out = [];
  for (let i = a; i <= b; i++) out.push(`${String(i).padStart(5)}  ${lines[i - 1].length > 300 ? `${lines[i - 1].slice(0, 300)} …` : lines[i - 1]}`);
  return out.join('\n');
}

// Where the file looks most like old_string: { start, end (1-based lines), score, firstDiff }. How alike two lines are is
// how many pairs of letters they share (Dice), without looking at indentation, case or curly quotes. Only the pairs that
// old_string has are looked up, and each line adds its likeness to the places it is part of: a big file takes a few ms.
export function closestRegion(text, oldStr) {
  const fileLines = lf(text).split('\n');
  const pat = trimEdgeBlank(lf(oldStr).split('\n'));
  if (!pat.length || fileLines.length > 40000) return null;
  const alike = (t) => typo(t).replace(/[^\S\n]+/g, ' ').toLowerCase().split('\n').map((l) => l.trim());
  const L = Math.min(pat.length, fileLines.length); const last = fileLines.length - L;
  // Every pair of letters in old_string: its number, and the lines it is in [line, how often, line, how often…].
  const ascii = new Int32Array(128 * 128); const others = new Map(); const where = [null];
  const number = (a, b) => (a < 128 && b < 128 ? ascii[a * 128 + b] : others.get(a * 65536 + b) || 0);
  const pairs = new Int32Array(L); const tiny = new Map(); // tiny: the lines too short for a pair, by their text
  alike(pat.slice(0, L).join('\n')).forEach((t, k) => {
    pairs[k] = Math.max(0, t.length - 1); if (!pairs[k]) tiny.set(t, [...(tiny.get(t) || []), k]);
    for (let i = 0; i < pairs[k]; i++) {
      const a = t.charCodeAt(i); const b = t.charCodeAt(i + 1); let id = number(a, b);
      if (!id) { id = where.length; where.push([]); if (a < 128 && b < 128) ascii[a * 128 + b] = id; else others.set(a * 65536 + b, id); }
      const at = where[id]; if (at.length && at[at.length - 2] === k) at[at.length - 1]++; else at.push(k, 1);
    }
  });
  const sums = new Float64Array(last + 1); const seen = new Int32Array(where.length); const both = new Int32Array(L); const hit = [];
  alike(fileLines.join('\n')).forEach((t, j) => {
    const n = Math.max(0, t.length - 1);
    if (!n) { for (const k of tiny.get(t) || []) if (j >= k && j - k <= last) sums[j - k] += 1; return; }
    for (let i = 0; i < n; i++) { const id = number(t.charCodeAt(i), t.charCodeAt(i + 1)); if (id && !seen[id]++) hit.push(id); }
    for (const id of hit) { const at = where[id]; const c = seen[id]; seen[id] = 0; for (let i = 0; i < at.length; i += 2) both[at[i]] += Math.min(c, at[i + 1]); }
    hit.length = 0;
    for (let k = 0; k < L; k++) if (both[k]) { if (j >= k && j - k <= last) sums[j - k] += (2 * both[k]) / (n + pairs[k]); both[k] = 0; }
  });
  let best = null;
  for (let i = 0; i <= last; i++) { const score = sums[i] / pat.length; if (!best || score > best.score) best = { start: i + 1, end: i + L, score }; }
  if (!best || best.score < 0.35) return null;
  for (let k = 0; k < L; k++) {
    const f = fileLines[best.start - 1 + k];
    if (f !== pat[k]) { best.firstDiff = { line: best.start + k, file: f, yours: pat[k] }; break; }
  }
  return best;
}

function notFound(text, oldStr, file) {
  const near = closestRegion(text, oldStr);
  let msg = `old_string was not found in ${file}. It has to match the file's current text (indentation too), without the line numbers read_file shows.`;
  if (near) {
    const lines = lf(text).split('\n').length;
    msg += `\nThe closest text is at lines ${near.start}-${near.end} (${Math.round(near.score * 100)}% alike):\n${numbered(text, near.start, Math.min(lines, near.end))}`;
    if (near.firstDiff) {
      const show = (s) => JSON.stringify(String(s ?? '').slice(0, 200));
      msg += `\nFirst difference, line ${near.firstDiff.line}: the file has ${show(near.firstDiff.file)}, your old_string has ${show(near.firstDiff.yours)}.`;
    }
    msg += `\nCopy old_string exactly from those lines, or replace them by number with start_line ${near.start} and end_line ${near.end}.`;
  } else {
    msg += ' Nothing in the file looks like it: read the file (read_file) and copy the exact lines you want to change.';
  }
  return new EditError(msg);
}

function ambiguous(lines, file, extra = '') {
  return new EditError(`old_string matches ${lines.length} places in ${file} (lines ${lines.join(', ')}). Nothing was changed. Add a few surrounding lines to old_string so it matches one place${extra}, or set replace_all to true to change every one.`);
}

// Replaces whole lines [i, i+n) of the file text with newLines, keeping every other byte (and the line endings).
function spliceLines(text, i, n, newLines) {
  const parts = text.split(/(?<=\n)/); // each line keeps its own ending
  const eolAt = (k) => (/\r\n$/.test(parts[k] || '') ? '\r\n' : /\n$/.test(parts[k] || '') ? '\n' : '');
  const eol = eolAt(i) || eolAt(i - 1) || EOL_OF(text);
  const lastEnding = eolAt(i + n - 1);
  const block = newLines.length ? newLines.join(eol) + lastEnding : '';
  return parts.slice(0, i).join('') + block + parts.slice(i + n).join('');
}

// One edit on the file's text. Returns { next, line, endLine, how, count }.
//   { old_string, new_string, replace_all }      find and replace (with the forgiving passes above)
//   { start_line, end_line, new_string }          replace lines by number (old_string optional, then it must match there)
export function planEdit(text, args, file = 'the file') {
  const newRaw = args.new_string == null ? '' : String(args.new_string);
  if (args.start_line != null && args.start_line !== '') return lineEdit(text, args, newRaw, file);
  let oldRaw = args.old_string == null ? '' : String(args.old_string);
  if (!oldRaw) throw new EditError('old_string is empty. To change lines by number use start_line and end_line; to make a new file use write_file.');
  if (oldRaw === newRaw) throw new EditError('old_string and new_string are the same, so this edit would change nothing.');
  const eol = EOL_OF(text);
  const toFile = (s) => (eol === '\r\n' ? lf(s).replace(/\n/g, '\r\n') : lf(s));

  // 1) Exact (in the file's own line endings).
  const tryExact = (o, n, how) => {
    for (const needle of [...new Set([o, toFile(o)])]) {
      const at = countExact(text, needle);
      if (!at.length) continue;
      if (at.length > 1 && !args.replace_all) throw ambiguous(at.map((x) => lineAt(text, x)), file);
      const put = toFile(n);
      const next = args.replace_all ? text.split(needle).join(put) : text.slice(0, at[0]) + put + text.slice(at[0] + needle.length);
      const line = lineAt(text, at[0]);
      return { next, line, endLine: line + lf(put).split('\n').length - 1, how, count: args.replace_all ? at.length : 1 };
    }
    return null;
  };
  let r = tryExact(oldRaw, newRaw, 'exact');
  if (r) return r;

  // 2) The same text with read_file's line numbers taken off, or with \n written out as two characters.
  const variants = [];
  const strippedOld = stripLineNumbers(oldRaw);
  if (strippedOld != null) variants.push([strippedOld, stripLineNumbers(newRaw) ?? newRaw, 'after removing the line numbers copied from read_file']);
  const unOld = unescapeOnce(oldRaw);
  if (unOld != null) variants.push([unOld, unescapeOnce(newRaw) ?? newRaw, 'after turning written-out \\n into line breaks']);
  for (const [o, n, how] of variants) {
    if (o === n) throw new EditError('old_string and new_string are the same, so this edit would change nothing.');
    r = tryExact(o, n, how);
    if (r) return r;
  }

  // 3) Part of a line, typed with straight quotes where the file has curly ones (or the other way round). This map
  // swaps one character for one character, so positions in the normalized text are positions in the file.
  if (!/\n/.test(oldRaw)) {
    const one = (s) => s.replace(/[‘’‚‛′]/g, "'").replace(/[“”„‟″]/g, '"').replace(/[‐-―−]/g, '-').replace(/[  -   　]/g, ' ');
    const at = countExact(one(text), one(oldRaw));
    if (at.length > 1 && !args.replace_all) throw ambiguous(at.map((x) => lineAt(text, x)), file, ' (it matched ignoring typographic quotes and dashes)');
    if (at.length) {
      let next = text;
      for (const x of [...at].reverse()) next = next.slice(0, x) + toFile(newRaw) + next.slice(x + oldRaw.length);
      const line = lineAt(text, at[0]);
      return { next, line, endLine: line + lf(newRaw).split('\n').length - 1, how: 'matched ignoring typographic quotes and dashes', count: at.length };
    }
  }

  // 4) Line passes: trailing spaces, typographic characters, indentation, spacing.
  const fileLines = lf(text).split('\n');
  for (const [o, n, how0] of [[oldRaw, newRaw, ''], ...variants]) {
    const pat = trimEdgeBlank(lf(o).split('\n'));
    if (!pat.length) continue;
    for (const pass of PASSES) {
      const hits = findLineMatches(fileLines, pat, pass.norm);
      if (!hits.length) continue;
      if (hits.length > 1 && !args.replace_all) throw ambiguous(hits.map((h) => h + 1), file, ` (it matched ${pass.how})`);
      let newLines = trimEdgeBlank(lf(n).split('\n'));
      if (!lf(n).trim()) newLines = [];
      let next = text;
      for (const h of [...hits].reverse()) {
        const put = pass.reindent && newLines.length ? reindentByLines(newLines, pat, fileLines.slice(h, h + pat.length)) : newLines;
        next = spliceLines(next, h, pat.length, put);
      }
      const how = [how0, `matched ${pass.how}`].filter(Boolean).join(', ');
      return { next, line: hits[0] + 1, endLine: hits[0] + Math.max(1, newLines.length), how, count: hits.length };
    }
  }
  throw notFound(text, strippedOld ?? oldRaw, file);
}

function lineEdit(text, args, newRaw, file) {
  const fileLines = lf(text).split('\n');
  const total = fileLines.length;
  const a = Math.round(Number(args.start_line));
  const b = args.end_line == null || args.end_line === '' ? a : Math.round(Number(args.end_line));
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 1 || b < a || a > total) {
    throw new EditError(`start_line/end_line must be line numbers in ${file}, which has ${total} lines (start_line 1-${total}, end_line from start_line up to ${total}).`);
  }
  const end = Math.min(b, total);
  if (args.old_string) {
    const want = trimEdgeBlank(lf(stripLineNumbers(args.old_string) ?? args.old_string).split('\n')).map((l) => typo(l).trim());
    const have = trimEdgeBlank(fileLines.slice(a - 1, end)).map((l) => typo(l).trim());
    if (want.join('\n') !== have.join('\n')) {
      throw new EditError(`Lines ${a}-${end} of ${file} are not what old_string says, so nothing was changed. They are now:\n${numbered(text, a, end)}\nRead the file again if it changed, then retry.`);
    }
  }
  let newLines = lf(stripLineNumbers(newRaw) ?? newRaw).split('\n');
  if (!newRaw) newLines = [];
  else if (newLines.length > 1 && newLines.at(-1) === '') newLines.pop();
  // Indentation slips: read_file prints "    7  " before each line, and small models count those two spaces as
  // part of the indentation. When old_string was given, its first line shows how far off the model is; without
  // it, a block indented exactly two spaces deeper than the lines it replaces is taken as that same slip.
  let how = `replaced lines ${a}-${end}`;
  const fileFirst = fileLines.slice(a - 1, end).find((l) => l.trim());
  const newFirst = newLines.find((l) => l.trim());
  if (fileFirst !== undefined && newFirst !== undefined) {
    const oldLines = args.old_string ? trimEdgeBlank(lf(stripLineNumbers(args.old_string) ?? args.old_string).split('\n')) : null;
    const oldFirst = oldLines ? oldLines.find((l) => l.trim()) : null;
    const block = trimEdgeBlank(fileLines.slice(a - 1, end));
    if (oldLines && oldLines.some((l, k) => block[k] !== undefined && l.trim() && indentOf(l) !== indentOf(block[k]))) {
      newLines = reindentByLines(newLines, oldLines, block); how += ', indentation matched to the file';
    } else if (!oldFirst && indentOf(newFirst) === `${indentOf(fileFirst)}  ` && newLines.filter((l) => l.trim()).every((l) => l.startsWith(indentOf(newFirst)))) {
      newLines = newLines.map((l) => (l.trim() ? l.slice(2) : l)); how += ', indentation matched to the file';
    }
  }
  const next = spliceLines(text, a - 1, end - a + 1, newLines);
  return { next, line: a, endLine: a + Math.max(1, newLines.length) - 1, how, count: 1, byLine: true };
}

// The edited part of the new text with a little context, numbered, so the model can check its change without
// reading the file again.
export function editedSnippet(next, line, endLine, context = 3) {
  const total = lf(next).split('\n').length;
  const from = Math.max(1, line - context);
  const to = Math.min(total, Math.max(line, endLine) + context);
  if (to - from > 60) return `${numbered(next, from, from + 25)}\n  …\n${numbered(next, to - 25, to)}`;
  return numbered(next, from, to);
}

// Imports an edit left unused that were used before it: the code that used them was removed. A small model asked to
// "make it work" deleted chalk's colouring rather than fix the import, so the edit result says so plainly.
const IMPORT_NAMES = [
  [/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?require\(\s*['"][^'"]+['"]\s*\)/g, (m) => [m[1]]],
  [/(?:const|let|var)\s+\{([^}]+)\}\s*=\s*require\(/g, (m) => m[1].split(',').map((x) => x.split(':').pop().trim())],
  [/^\s*import\s+([A-Za-z_$][\w$]*)\s*(?:,|\s+from\b)/gm, (m) => [m[1]]],
  [/^\s*import\s+(?:[A-Za-z_$][\w$]*\s*,\s*)?\{([^}]+)\}\s*from\b/gm, (m) => m[1].split(',').map((x) => x.split(/\s+as\s+/).pop().trim())],
  [/^\s*import\s+\*\s+as\s+([A-Za-z_$][\w$]*)/gm, (m) => [m[1]]],
  [/^\s*import\s+([A-Za-z_][\w]*)(?:\s+as\s+([A-Za-z_]\w*))?\s*$/gm, (m) => [m[2] || m[1]]],
  [/^\s*from\s+[\w.]+\s+import\s+([^\n(]+)$/gm, (m) => m[1].split(',').map((x) => x.split(/\s+as\s+/).pop().trim())],
];
function importedNames(text) {
  const out = new Set();
  for (const [re, pick] of IMPORT_NAMES) for (const m of String(text).matchAll(re)) for (const n of pick(m)) if (/^[A-Za-z_$][\w$]*$/.test(n)) out.add(n);
  return out;
}
// Uses outside the import lines themselves.
const usesOf = (text, name) => (String(text).split('\n').filter((l) => !/\brequire\s*\(|^\s*import\b|^\s*from\s+[\w.]+\s+import\b/.test(l)).join('\n')
  .match(new RegExp(`(^|[^\\w$.'"])${name.replace(/\$/g, '\\$')}(?![\\w$'"])`, 'g')) || []).length;
export function droppedUses(before, after) {
  const now = importedNames(after);
  return [...importedNames(before)].filter((n) => now.has(n) && usesOf(before, n) > 0 && usesOf(after, n) === 0);
}
export const droppedNote = (names) => (names.length ? `\nNote: ${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} still imported but no longer used in this file: the code that used ${names.length === 1 ? 'it' : 'them'} was removed. If the task needs that feature, put it back and fix the real cause instead.` : '');

// An "edit" that swaps most of a sizeable file is a whole-file rewrite in disguise.
export function rewriteShare(before, after) {
  const a = lf(before).split('\n').filter((l) => l.trim());
  if (a.length < 30) return 0;
  const left = new Map();
  for (const l of lf(after).split('\n')) left.set(l.trim(), (left.get(l.trim()) || 0) + 1);
  let kept = 0;
  for (const l of a) { const c = left.get(l.trim()) || 0; if (c) { kept++; left.set(l.trim(), c - 1); } }
  return 1 - kept / a.length;
}

// ---------------------------------------------------------------- patches
// Hunks found the way DeepSeek Harness (after Codex) finds them: exact, then trailing spaces, then both ends, then
// typographic punctuation; the "@@ some line" header narrows where to look. Everything is matched before anything
// is written, so a patch that does not fit changes nothing.
const SEEK = [(l) => l, (l) => l.replace(/\s+$/, ''), (l) => l.trim(), (l) => typo(l).trim()];
function seek(lines, pat, start) {
  if (!pat.length) return start;
  for (const norm of SEEK) {
    const want = pat.map(norm);
    for (let i = start; i + want.length <= lines.length; i++) {
      let ok = true;
      for (let k = 0; k < want.length; k++) if (norm(lines[i + k]) !== want[k]) { ok = false; break; }
      if (ok) return i;
    }
  }
  for (const norm of SEEK) { // then anywhere in the file
    const want = pat.map(norm);
    for (let i = 0; i < Math.min(start, lines.length); i++) {
      let ok = true;
      for (let k = 0; k < want.length; k++) if (norm(lines[i + k] ?? '') !== want[k]) { ok = false; break; }
      if (ok) return i;
    }
  }
  return -1;
}

// hunkLines: the lines after "*** Update File:" or "+++" (with @@ headers, ' ', '+', '-' lines).
export function applyHunks(original, hunkLines, file = 'the file') {
  const eol = EOL_OF(original);
  const lines = lf(original).split('\n');
  const endsWithNl = lines.at(-1) === '';
  if (endsWithNl) lines.pop();
  const hunks = [];
  let cur = null;
  for (const raw of hunkLines) {
    const l = raw.replace(/\r$/, '');
    if (l.startsWith('@@')) {
      cur = { at: /^@@\s+-(\d+)/.exec(l)?.[1], context: /^@@ (?!-\d)(.+)$/.exec(l)?.[1]?.trim(), old: [], neu: [] };
      hunks.push(cur);
      continue;
    }
    if (l === '*** End of File' || l === '\\ No newline at end of file') continue;
    if (!cur) { cur = { old: [], neu: [] }; hunks.push(cur); }
    if (l.startsWith('+')) cur.neu.push(l.slice(1));
    else if (l.startsWith('-')) cur.old.push(l.slice(1));
    else if (l.startsWith(' ') || l === '') { cur.old.push(l.slice(1)); cur.neu.push(l.slice(1)); }
    else throw new EditError(`Patch for ${file}: a hunk line must start with a space, + or - ("${l.slice(0, 80)}").`);
  }
  const reps = [];
  let pos = 0;
  for (const [n, h] of hunks.entries()) {
    if (!h.old.length && !h.neu.length) continue;
    if (h.context) { const c = seek(lines, [h.context], pos); if (c >= 0) pos = c; }
    else if (h.at) pos = Math.max(pos, Math.min(lines.length, Number(h.at) - 1));
    let pat = h.old; let neu = h.neu;
    while (pat.length && pat.at(-1) === '' && neu.at(-1) === '') { pat = pat.slice(0, -1); neu = neu.slice(0, -1); }
    if (!pat.length) { reps.push({ start: h.at ? Math.min(lines.length, Number(h.at) - 1) : lines.length, len: 0, neu }); continue; }
    const found = seek(lines, pat, Math.min(pos, lines.length));
    if (found < 0) {
      const near = closestRegion(lines.join('\n'), pat.join('\n'));
      throw new EditError(`Patch hunk ${n + 1} for ${file} did not match the file, so nothing was changed.${near ? ` The closest lines are ${near.start}-${near.end}:\n${numbered(lines.join('\n'), near.start, near.end)}` : ''}\nRead the file and make the hunk's context and - lines copy it exactly.`);
    }
    reps.push({ start: found, len: pat.length, neu });
    pos = found + pat.length;
  }
  reps.sort((x, y) => x.start - y.start);
  for (let i = 1; i < reps.length; i++) if (reps[i].start < reps[i - 1].start + reps[i - 1].len) throw new EditError(`Patch for ${file}: two hunks change the same lines. Merge them into one hunk.`);
  let out = lines;
  for (const r of [...reps].reverse()) out = [...out.slice(0, r.start), ...r.neu, ...out.slice(r.start + r.len)];
  const text = out.join('\n') + (endsWithNl || !original ? '\n' : '');
  return eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text;
}
