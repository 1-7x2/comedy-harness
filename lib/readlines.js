// read_file's numbered lines, the same on this PC and on SSH, WSL and container projects. What fits is shown up to the
// end of a line, and the note says which line comes next: a text cut in the middle of a line would look complete.
export const LINE_MAX = 2000;
const n = (x) => x.toLocaleString('en-US');

// -> { text, from, to, total, all } (all: the whole file was shown)
export function numberedLines(whole, { offset = 1, limit, want = 2000, max = 58_000 } = {}) {
  const lines = String(whole).split(/\r?\n/); const total = lines.length; const from = Math.max(1, Math.round(Number(offset)) || 1);
  if (from > total) return { text: `(The file has ${n(total)} line${total === 1 ? '' : 's'}, so there is nothing at line ${n(from)}.)`, from, to: from - 1, total, all: false };
  const count = Math.max(1, Math.round(Number(limit)) || want); const out = []; let size = 0; let long = false;
  for (let i = from - 1; i < total && out.length < count; i++) {
    const l = lines[i]; if (l.length > LINE_MAX) long = true;
    const row = `${String(i + 1).padStart(5)}  ${l.length > LINE_MAX ? `${l.slice(0, LINE_MAX)} …[line cut at ${LINE_MAX} characters]` : l}`;
    if (out.length && size + row.length > max) break;
    out.push(row); size += row.length + 1;
  }
  const to = from - 1 + out.length;
  return { text: `${out.join('\n')}${to < total ? `\n…(${n(total)} lines total; this ends at line ${n(to)}, read on with offset ${to + 1})` : ''}`, from, to, total, all: from === 1 && to === total && !long };
}
