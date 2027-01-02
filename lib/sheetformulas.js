import { nameInFile, takes } from './sheetfunctions.js';

// The value of a formula nobody has worked out yet. An Excel file the app made itself has only the formulas in it; Excel fills in the values when it
// opens the file, and without Excel (lib/officehtml.js) "=SUM(B2:B5)" stood where the total belongs. Sums, the four rules, comparisons and the
// everyday functions; for anything else: undefined, and the cell stays empty.
const FNS = {
  SUM: (v) => v.flat(9).filter((x) => typeof x === 'number').reduce((a, b) => a + b, 0), AVERAGE: (v) => { const n = v.flat(9).filter((x) => typeof x === 'number'); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : undefined; }, MIN: (v) => Math.min(...v.flat(9).filter((x) => typeof x === 'number')), MAX: (v) => Math.max(...v.flat(9).filter((x) => typeof x === 'number')),
  COUNT: (v) => v.flat(9).filter((x) => typeof x === 'number').length, COUNTA: (v) => v.flat(9).filter((x) => x !== undefined && x !== '').length, ROUND: ([x, d = 0]) => { const k = 10 ** d; return Math.round((Number(x) + Number.EPSILON) * k) / k; }, ABS: ([x]) => Math.abs(x), SQRT: ([x]) => Math.sqrt(x), PRODUCT: (v) => v.flat(9).filter((x) => typeof x === 'number').reduce((a, b) => a * b, 1),
  IF: ([c, a = true, b = false]) => (c ? a : b), IFERROR: ([a, b]) => (a === undefined || Number.isNaN(a) || a === Infinity ? b : a), AND: (v) => v.flat(9).every(Boolean), OR: (v) => v.flat(9).some(Boolean), NOT: ([x]) => !x, CONCATENATE: (v) => v.flat(9).join(''), CONCAT: (v) => v.flat(9).join(''),
};
const col = (s) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
// get(sheet or '', row, col) -> the value there (a number, a text, true/false, or undefined when it is empty)
export function workOut(formula, get) {
  const toks = [...String(formula).replace(/^=/, '').replace(/_xlfn\.(?:_xlws\.)?/g, '').matchAll(/\s*(?:("(?:[^"]|"")*")|((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(\$?[A-Z]{1,3}\$?\d{1,7})(?::(\$?[A-Z]{1,3}\$?\d{1,7}))?(?![\p{L}\p{N}_(])|(\d+(?:\.\d+)?(?:E[+-]?\d+)?)|([\p{L}_][\p{L}\p{N}_.]*)(?=\s*\()|(TRUE|FALSE)\b|(<>|<=|>=|[-+*/^&=<>(),;%])|(\S))/giu)]; let i = 0;
  const bad = () => { throw new Error('not worked out'); }; const at = () => toks[i]; const op = (...list) => (at()?.[8] && list.includes(at()[8]) ? toks[i++][8] : null); const num = (x) => (typeof x === 'number' ? x : x === undefined || x === '' ? 0 : x === true ? 1 : x === false ? 0 : /^-?\d+(?:\.\d+)?$/.test(x) ? Number(x) : bad());
  const where = (r) => { const m = /\$?([A-Z]{1,3})\$?(\d+)/i.exec(r); return [Number(m[2]), col(m[1])]; };
  const atom = () => {
    const t = at(); if (!t) return bad(); if (op('(')) { const v = compare(); op(')') || bad(); return v; } if (op('-')) return -num(power()); if (op('+')) return num(power()); i++; if (t[1]) return t[1].slice(1, -1).replace(/""/g, '"'); if (t[5]) return Number(t[5]); if (t[7]) return /true/i.test(t[7]);
    if (t[3]) { const sheet = t[2] ? t[2].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : ''; const [r, c] = where(t[3]); if (!t[4]) return get(sheet, r, c); const [r2, c2] = where(t[4]); if ((r2 - r + 1) * (c2 - c + 1) > 200000) return bad(); const out = []; for (let y = r; y <= r2; y++) for (let x = c; x <= c2; x++) out.push(get(sheet, y, x)); return out; }
    if (t[6]) { const f = FNS[t[6].toUpperCase()]; if (!f) return bad(); op('(') || bad(); const args = []; if (!op(')')) { do args.push(compare()); while (op(',', ';')); op(')') || bad(); } return f(args); } return bad();
  };
  const percent = () => { let v = atom(); while (op('%')) v = num(v) / 100; return v; }; const power = () => { const v = percent(); return op('^') ? num(v) ** num(power()) : v; }; const times = () => { let v = power(); for (let o; (o = op('*', '/'));) { const w = num(power()); v = o === '*' ? num(v) * w : w === 0 ? bad() : num(v) / w; } return v; }; const plus = () => { let v = times(); for (let o; (o = op('+', '-'));) v = o === '+' ? num(v) + num(times()) : num(v) - num(times()); return v; }; const join = () => { let v = plus(); while (op('&')) v = `${v ?? ''}${plus() ?? ''}`; return v; };
  function compare() { const v = join(); const o = op('=', '<>', '<', '>', '<=', '>='); if (!o) return v; const w = join(); return o === '=' ? v === w : o === '<>' ? v !== w : o === '<' ? v < w : o === '>' ? v > w : o === '<=' ? v <= w : v >= w; }
  try { const v = compare(); if (i < toks.length || Array.isArray(v) || (typeof v === 'number' && !Number.isFinite(v))) return undefined; return typeof v === 'number' ? Number(v.toPrecision(14)) : v; } catch { return undefined; }
}

// ---- a formula on its way into a file
// One that Excel can't read makes it refuse the whole file ("=B{row}*C{row}" did, and so do "=IF(A1>1;2;3)", written the German way, and
// "=ROUND(A2)", lib/sheetfunctions.js). So what models write is put right where the meaning is clear, and the rest stays a text.
const SIGNS = /\s*(?:("(?:[^"]|"")*")|((?:'(?:[^']|'')+'|(?!\$?[A-Z]{1,3}\$?\d{1,7}:)[\p{L}_][\p{L}\p{N}_.]*(?::[\p{L}_][\p{L}\p{N}_.]*)?)!)|(\$?[A-Z]{1,3}\$?\d{1,7}(?![\p{L}\p{N}_.(])|\$?[A-Z]{1,3}:\$?[A-Z]{1,3}(?![\p{L}\p{N}_.(])|\$?\d{1,7}:\$?\d{1,7})|(\d+(?:\.\d*)?(?:E[+-]?\d+)?|\.\d+)|(#(?:N\/A|REF!|DIV\/0!|VALUE!|NAME\?|NUM!|NULL!))|(\{(?:\s*(?:"(?:[^"]|"")*"|[+-]?\d+(?:\.\d+)?(?:E[+-]?\d+)?|TRUE|FALSE|#N\/A)\s*[,;]?)+\})|((?:[\p{L}_\\][\p{L}\p{N}_.\\]*)?\[(?:[^[\]]|\[[^[\]]*\])*\])|([\p{L}_\\][\p{L}\p{N}_.\\]*)|(<>|<=|>=|[-+*/^&=<>(),%@#:])|(\S))/giuy;
const NO_NAME = /^(?:R\d*(?:C\d*)?|C\d*)$/i; // (R1C1: how Excel names cells the other way)
// own: a Set that gets the names a formula gives to something itself, as in LET(total,SUM(B2:B9),total/2)
export function readable(formula, own = new Set()) {
  const s = String(formula || '').trim(); if (!s || s.length > 8000) return false; const toks = []; SIGNS.lastIndex = 0; while (SIGNS.lastIndex < s.length) { const from = SIGNS.lastIndex; const m = SIGNS.exec(s); if (!m) { if (s.slice(from).trim()) return false; break; } toks.push(m); }
  let i = 0; let deep = 0; const is = (...l) => !!toks[i]?.[9] && l.includes(toks[i][9]); const op = (...l) => (is(...l) ? (i++, true) : false); const call = () => !!toks[i]?.[8] && toks[i + 1]?.[9] === '(';
  // 2: cells, or what may stand for them. 1: a value. 0: Excel can't read it
  const cells = () => { if (toks[i]?.[2] && !toks[++i]?.[3] && !toks[i]?.[8]) return 0; const t = toks[i]; if ((!t?.[3] && !t?.[7] && !t?.[8]) || /\[\s*@\s*\[/.test(t[7] || '')) return 0; i++; return NO_NAME.test((t[7] || t[8] || '').replace(/\[[^]*/, '')) ? 0 : 2; };
  const fn = () => {
    const name = toks[i][8]; i += 2; const given = []; const lone = []; if (!op(')')) for (;;) { const from = i; const k = is(',', ')') ? 0 : all() || -1; if (k < 0) return 0; given.push(k); lone.push(i === from + 1 ? toks[from][8] || '' : ''); if (op(')')) break; if (!op(',')) return 0; }
    const what = name.toUpperCase().replace(/^_XLFN\./, ''); const names = what === 'LET' ? lone.slice(0, -1).filter((_, n) => n % 2 === 0) : what === 'LAMBDA' ? lone.slice(0, -1) : []; if (names.some((n) => !n)) return 0; for (const n of names) own.add(n.replace(/^_xlpm\./i, '')); return takes(name, given);
  };
  const one = () => {
    let sign = false; while (is('+', '-', '@')) sign = toks[i++][9] !== '@' || sign; const t = toks[i]; if (!t || ++deep > 200) return 0; let k;
    if (op('(')) { k = all(); while (k === 2 && op(',')) k = all() === 2 ? 2 : 0; if (!k || !op(')')) return 0; } else if (t[1] || t[4] || t[5] || t[6]) { i++; k = t[5] === '#REF!' ? 2 : 1; } else if (call()) k = fn(); else if (/^(?:TRUE|FALSE)$/i.test(t[8] || '')) { i++; k = 1; } else k = cells();
    while (k && op(':')) { if (k === 2) k = call() ? fn() : cells(); if (k !== 2) return 0; } while (k && op('%')) k = 1; deep--; return k && sign ? 1 : k;
  };
  function all() { let k = one(); while (k && op('+', '-', '*', '/', '^', '&', '=', '<>', '<', '>', '<=', '>=')) k = one() ? 1 : 0; return k; }
  return all() > 0 && i === toks.length;
}
// outside of texts in quotes (and the names of sheets)
const between = (f, put) => f.split(/("(?:[^"]|"")*"|'(?:[^']|'')+'!)/).map((p, i) => (i % 2 ? p : put(p))).join('');
const PLACE = /((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(\$?[A-Z]{1,3})(\$?)(\d{1,7})(?::(\$?[A-Z]{1,3})(\$?)(\d{1,7}))?(?![\p{L}\p{N}_.(!])/giu;
// The cell of this row in a column, as people type it in Excel: [@Price], [@[Unit Price]], Sales[@Price]
const ROW_OF = /([\p{L}_][\p{L}\p{N}_.]*)?\[(?:@\s*|\[#This Row\]\s*,\s*)(?:\[([^\][]+)\](?!\s*:)|([^\][@]+))\]/giu;
// row: the row it stands in. each: written once for a whole column, so "B2*C2" means this row's B and C. column(name): the letter of a [Column Name].
// (null when there is none, so the formula means nothing; without column they stay, as a table of the file may have them).
// moved: how many rows further down the table starts than whoever writes a formula counts (a title above it); movedIn(sheet): the same of another
// sheet. sheets: the names there are, for one with a space that has no quotes. -> '' when Excel can't read it
export function fileFormula(text, { row = 2, each = false, moved = 0, movedIn = () => 0, column = null, sheets = [] } = {}) {
  let gone = false; let f = between(String(text || '').trim().replace(/^[=＝\s]+/, '').replace(/[\u201c\u201d\u201e]/g, '"'), (p) => sheets.reduce((q, n) => (/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(n) ? q : q.split(`${n}!`).join(`'${n.replace(/'/g, "''")}'!`)), p).replace(/[\u00a0\u2000-\u200b\u202f\u3000\ufeff]/g, ' ').replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/(?<=[A-Z]\$?)(?:\{\s*(?:row|r|i|n|zeile|fila|ligne|baris|linha)\s*\}|<\s*row\s*>|#row\b|%row%|\[\s*row\s*\])/gi, '{row}')
    .replace(ROW_OF, (all, table, a, b) => { if (!column && !table) gone = true; return column ? `[${a || b}]` : table ? `${table}[[#This Row],[${a || b}]]` : all; })
    .replace(/([\p{L}\p{N}_.]?)\[([^\][]+)\]/gu, (all, before, name) => { if (!column) return all; const l = before ? '' : column(name.trim()); if (!l) gone = true; return l ? `${l}{row}` : all; })
    .replace(/[×✕]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/;/g, (c, at) => (/\{[^}]*$/.test(p.slice(0, at)) ? c : ',')).replace(/\*\*/g, '^').replace(/==/g, '=').replace(/!=/g, '<>'));
  const inText = (at) => (f.slice(0, at).match(/"/g) || []).length % 2 === 1 || /[\p{L}\p{N}_.$]$/u.test(f.slice(0, at)); const down = (m) => m[7] && m[4] !== m[7] && !m[3] && !m[6]; // (B2:B9: the same rows for every cell)
  const own = [...f.matchAll(PLACE)].filter((m) => !m[1] && !inText(m.index) && !down(m)).flatMap((m) => [m[3] ? 0 : Number(m[4]), m[7] && !m[6] ? Number(m[7]) : 0]); const here = Math.max(0, ...own);
  f = f.replace(PLACE, (...m) => { if (inText(m.at(-2))) return m[0]; const by = m[1] ? movedIn(m[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'")) : moved; const to = (n, fixed) => Math.max(1, each && !m[1] && !fixed && !down(m) ? Number(n) - here + row : Number(n) + by); return `${m[1] || ''}${m[2]}${m[3]}${to(m[4], m[3])}${m[7] ? `:${m[5]}${m[6]}${to(m[7], m[6])}` : ''}`; }).replace(/\{row\}/g, String(row));
  const names = new Set(); if (gone || !readable(f, names)) return ''; const mark = names.size ? new RegExp(`(?<![\\p{L}\\p{N}_.\\\\])(?:_xlpm\\.)?(${[...names].map((n) => n.replace(/[.\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}_.\\\\!])`, 'giu') : null;
  return between(f, (p) => (mark ? p.replace(mark, '_xlpm.$1') : p).replace(/(?<![\p{L}\p{N}_.])[A-Z][A-Z\d.]*(?=\s*\()/giu, nameInFile)); // (_xlpm: without it Excel refuses the file)
}
// Does a formula use the cell it stands in? Excel opens such a file with a warning about a circle, and shows 0. ("=C2*D2" in D2)
export function countsItself(formula, cell, sheet = '') {
  const at = /^([A-Z]+)(\d+)$/.exec(cell); const [c, r] = [col(at[1]), Number(at[2])]; let hit = false; const f = String(formula).replace(/"(?:[^"]|"")*"/g, '""'); const low = (s) => s.replace(/^'|'$/g, '').replace(/''/g, "'").toLowerCase();
  for (const m of f.matchAll(PLACE)) { if (m[1] && low(m[1].slice(0, -1)) !== sheet.toLowerCase()) continue; const [a, b] = [col(m[2].replace('$', '')), m[5] ? col(m[5].replace('$', '')) : col(m[2].replace('$', ''))]; const [x, y] = [Number(m[4]), Number(m[7] || m[4])]; if (/[\p{L}\p{N}_.]$/u.test(f.slice(0, m.index))) continue; if (c >= Math.min(a, b) && c <= Math.max(a, b) && r >= Math.min(x, y) && r <= Math.max(x, y)) hit = true; }
  for (const m of f.matchAll(/((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(?<![\p{L}\p{N}_.$:])\$?([A-Z]{1,3}):\$?([A-Z]{1,3})(?![\p{L}\p{N}_.(:])/giu)) { if (m[1] && low(m[1].slice(0, -1)) !== sheet.toLowerCase()) continue; const [a, b] = [col(m[2]), col(m[3])]; if (c >= Math.min(a, b) && c <= Math.max(a, b)) hit = true; } // (all of a column: "=SUM(D:D)" at the end of D)
  return hit && !/\b(?:ROWS?|COLUMNS?|CELL|FORMULATEXT|ISFORMULA|OFFSET)\s*\(/i.test(f);
}
// One formula for several cells, as Excel fills them: what has no $ moves along.
export function filled(formula, down, right) {
  const letter = (n) => { let s = ''; for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s; return s; };
  return !down && !right ? formula : between(formula, (p) => p.replace(/(?<![\p{L}\p{N}_.$])(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![\p{L}\p{N}_.(!])/giu, (m, a, c, b, n) => `${a}${a ? c : letter(col(c) + right)}${b}${b ? n : Number(n) + down}`));
}
