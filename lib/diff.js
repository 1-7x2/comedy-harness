// Line diffs for what the file tools changed: a unified diff (the format git shows) and exact added/removed counts.
// Used for the tool cards in the chat and the Files tab. No dependencies.
//
// Myers' algorithm on the lines left after the shared start and end are taken off (an edit is usually a few lines in
// a long file, so that part is tiny). Its cost grows with how many lines differ, not with the file's size; a rewrite
// with more than MAX_D differing lines is shown as every old line removed and every new line added: still a correct
// diff, just not the smallest one.

// The edit script between two arrays of lines: [{ op: ' ' | '-' | '+', line }].
export function lineDiff(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length; let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const head = a.slice(0, start).map((line) => ({ op: ' ', line }));
  const tail = a.slice(endA).map((line) => ({ op: ' ', line }));
  const A = a.slice(start, endA); const B = b.slice(start, endB);
  let mid;
  if (!A.length) mid = B.map((line) => ({ op: '+', line }));
  else if (!B.length) mid = A.map((line) => ({ op: '-', line }));
  else mid = myers(A, B);
  return [...head, ...mid, ...tail];
}

// Up to MAX_D differing lines are worked out exactly; more than that is a rewrite, shown as one (see lineDiff).
// Each step keeps only the band of diagonals it can reach (2d + 3 numbers), so memory stays near MAX_D² / 2.
const MAX_D = 1500;
function myers(a, b) {
  const n = a.length; const m = b.length; const max = Math.min(n + m, MAX_D);
  const off = n + m + 1;
  const v = new Int32Array(2 * (n + m) + 3);
  const trace = []; // trace[d]: v over diagonals -(d+1)..(d+1), before step d
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) return backtrack(trace, a, b);
    }
  }
  return [...a.map((line) => ({ op: '-', line })), ...b.map((line) => ({ op: '+', line }))];
}
function backtrack(trace, a, b) {
  const out = [];
  let x = a.length; let y = b.length;
  for (let d = trace.length - 1; d >= 0; d--) {
    const band = trace[d];
    const at = (k) => band[k + d + 1]; // diagonal k in this step's band
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : at(prevK); const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { out.push({ op: ' ', line: a[x - 1] }); x--; y--; }
    if (d > 0) { if (x === prevX) out.push({ op: '+', line: b[y - 1] }); else out.push({ op: '-', line: a[x - 1] }); }
    x = prevX; y = prevY;
  }
  return out.reverse();
}

const splitLines = (t) => { const s = String(t ?? '').replace(/\r\n/g, '\n'); if (!s) return []; const l = s.split('\n'); if (l.at(-1) === '') l.pop(); return l; };

// A unified diff with `context` lines around each change, cut off after maxLines lines of output.
// Returns { text, additions, deletions, truncated }.
export function unifiedDiff(before, after, { context = 3, maxLines = 300, name = 'file' } = {}) {
  const ops = lineDiff(splitLines(before), splitLines(after));
  let additions = 0; let deletions = 0;
  for (const o of ops) { if (o.op === '+') additions++; else if (o.op === '-') deletions++; }
  if (!additions && !deletions) return { text: '', additions, deletions, truncated: false };
  // Hunks: runs of changes with their context, joined when the gap between them is small.
  const changed = ops.map((o, i) => (o.op !== ' ' ? i : -1)).filter((i) => i >= 0);
  const ranges = [];
  for (const i of changed) {
    const lo = Math.max(0, i - context); const hi = Math.min(ops.length - 1, i + context);
    if (ranges.length && lo <= ranges.at(-1)[1] + 1) ranges.at(-1)[1] = Math.max(ranges.at(-1)[1], hi); else ranges.push([lo, hi]);
  }
  // Line numbers in the old and new file at each position of the script.
  const oldAt = []; const newAt = [];
  let on = 1; let nn = 1;
  for (const o of ops) { oldAt.push(on); newAt.push(nn); if (o.op !== '+') on++; if (o.op !== '-') nn++; }
  const out = [`--- a/${name}`, `+++ b/${name}`];
  let truncated = false;
  for (const [lo, hi] of ranges) {
    const part = ops.slice(lo, hi + 1);
    const oldLen = part.filter((o) => o.op !== '+').length; const newLen = part.filter((o) => o.op !== '-').length;
    out.push(`@@ -${oldLen ? oldAt[lo] : oldAt[lo] - 1},${oldLen} +${newLen ? newAt[lo] : newAt[lo] - 1},${newLen} @@`);
    for (const o of part) {
      if (out.length >= maxLines) { truncated = true; break; }
      out.push(`${o.op}${o.line}`);
    }
    if (truncated) break;
  }
  if (truncated) out.push(`… (diff cut off: ${additions} added and ${deletions} removed lines in all)`);
  return { text: out.join('\n'), additions, deletions, truncated };
}
