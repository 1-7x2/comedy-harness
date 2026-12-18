// Is every value that goes into this HTML escaped? Used by the DOM XSS check in analyzers.mjs: it reads the JavaScript
// expression after ".innerHTML =" or in insertAdjacentHTML(), and says yes only when each value in it is
//   - escaped: esc(...), also around other calls: esc(T(...))
//   - the app's own icon: ic(...)
//   - a number: a literal, .length, arithmetic, Number(), Math.*(), .toFixed()
//   - fixed text, or a choice, a joined text or a list.map(...).join('') of the above.
// Anything it can't follow counts as not escaped, so the check speaks up. Node built-ins only.

const CLOSE = { '(': ')', '[': ']', '{': '}' };
const OPERATOR = /=>|\?\.(?!\d)|\?\?=?|\|\|=?|&&=?|[=!]==?|>>>?=?|<<=?|[<>]=?|\*\*=?|\+\+|--|\.\.\.|[-+*/%&|^]=?|[?:.!~,;=@#\\]/y;
const BEFORE_REGEX = /^(?:return|typeof|case|in|of|delete|void|throw|new|else|do|await|yield)$/;
const match = (re, src, at) => { re.lastIndex = at; return re.exec(src)?.[0] || ''; };

// JavaScript as nested tokens, from `at` on: { tokens, end }, or null when it doesn't add up. Without `until` it reads one
// expression and stops where it ends. line: one line on its own, which may start or stop in the middle of something.
export function readJs(src, at = 0, { until = '', line = false } = {}) {
  const tokens = []; let i = at; let newLine = false;
  while (i < src.length) {
    const c = src[i]; const last = tokens[tokens.length - 1];
    if (/\s/.test(c)) { newLine = newLine || c === '\n'; i++; continue; }
    if (src.startsWith('//', i)) { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e; continue; }
    if (src.startsWith('/*', i)) { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (until && c === until) return { tokens, end: i + 1, closed: true };
    if (!until && !line && (/[)\]},;]/.test(c) || (newLine && last && last.t !== 'op' && !/[.?:|&+\-*%<>=]/.test(c)))) return { tokens, end: i, closed: true };
    newLine = false;
    if (c === '"' || c === "'") {
      let j = i + 1; while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      if (src[j] !== c && !line) return null;
      tokens.push({ t: 'str', s: src.slice(i, j + 1) }); i = j + 1; continue;
    }
    if (c === '`') {
      const parts = []; let j = i + 1; let closed = false;
      while (j < src.length && !closed) {
        if (src[j] === '\\') j += 2;
        else if (src[j] === '`') { closed = true; j++; }
        else if (src.startsWith('${', j)) { const g = readJs(src, j + 2, { until: '}', line }); if (!g) return null; parts.push(g.tokens); j = g.end; }
        else j++;
      }
      if (!closed && !line) return null;
      tokens.push({ t: 'tpl', s: '`', parts }); i = j; continue;
    }
    if (CLOSE[c]) {
      const g = readJs(src, i + 1, { until: CLOSE[c], line }); if (!g) return null;
      tokens.push({ t: 'group', s: c, tokens: g.tokens }); i = g.end; continue;
    }
    if (/[)\]}]/.test(c)) { if (!line) return null; tokens.push({ t: 'op', s: c }); i++; continue; }
    if (c === '/' && (!last || last.t === 'op' || (last.t === 'id' && BEFORE_REGEX.test(last.s)))) {
      const re = match(/\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\/[a-z]*/y, src, i); if (!re) return null;
      tokens.push({ t: 're', s: re }); i += re.length; continue;
    }
    const num = match(/\.?\d[\w.]*/y, src, i); const id = num ? '' : match(/[A-Za-z_$][\w$]*/y, src, i); const op = num || id ? '' : match(OPERATOR, src, i);
    if (!num && !id && !op) return null;
    tokens.push({ t: num ? 'num' : id ? 'id' : 'op', s: num || id || op }); i += (num || id || op).length;
  }
  return until && !line ? null : { tokens, end: src.length, closed: !until };
}

// The code without what its texts say: two lines with the same skeleton differ only in the text inside their strings.
// A name in brackets (row['title']) is code, not text.
export const skeleton = (tokens) => tokens.map((t) => {
  if (t.t === 'str') return '""';
  if (t.t === 'tpl') return `\`${t.parts.map((p) => `{${skeleton(p)}}`).join('')}\``;
  if (t.t !== 'group') return t.s;
  return `${t.s}${t.s === '[' && t.tokens.length === 1 && t.tokens[0].t === 'str' ? t.tokens[0].s : skeleton(t.tokens)}${CLOSE[t.s]}`;
}).join(' ');

const isOp = (t, ...s) => t?.t === 'op' && s.includes(t.s);
const has = (tokens, ...s) => tokens.some((t) => isOp(t, ...s));
const split = (tokens, ...s) => tokens.reduce((all, t) => { if (isOp(t, ...s)) all.push([]); else all[all.length - 1].push(t); return all; }, [[]]);
const isCall = (tokens) => tokens.length > 1 && tokens[tokens.length - 1].t === 'group' && tokens[tokens.length - 1].s === '(';
const SAFE_CALL = /^(?:(?:ctx\.)?(?:esc|ic)|Number|parseInt|parseFloat|Math\.\w+)$/;
// Functions that give text back as it came (translations, counts, conversions): what they return is not HTML yet.
const TEXT_CALL = /^(?:[A-Z]|(?:t|tr|many|num|decodeURI\w*)$)/;

// look: what is known of a function the HTML is built with (functionsIn). outside: not inside a ${...}. There a function
// that builds HTML may stand on its own (rows.map((r) => rowHtml(r)).join('')); inside a ${...} only a safe value may.
function escaped(tokens, look, outside) {
  if (!tokens.length || has(tokens, '=>', ',', ';', '=', '+=', '...')) return false;
  const q = tokens.findIndex((t) => isOp(t, '?'));
  if (q >= 0) {
    let depth = 0; let c = -1;
    for (let i = q + 1; i < tokens.length && c < 0; i++) { if (isOp(tokens[i], '?')) depth++; else if (isOp(tokens[i], ':') && depth-- === 0) c = i; }
    return c > 0 && escaped(tokens.slice(q + 1, c), look, outside) && escaped(tokens.slice(c + 1), look, outside);
  }
  if (has(tokens, '||', '??')) return split(tokens, '||', '??').every((p) => escaped(p, look, outside));
  if (has(tokens, '&&')) return escaped(split(tokens, '&&').pop(), look, outside); // the left side only shows when it is empty
  if (has(tokens, '===', '!==', '==', '!=', '<', '>', '<=', '>=')) return true; // true or false
  // (an empty part is a "+" in front of a value, which makes it a number)
  if (has(tokens, '+')) return split(tokens, '+').every((p, i, all) => (p.length ? (i > 0 && !all[i - 1].length) || escaped(p, look, outside) : i < all.length - 1));
  if (has(tokens, '-', '*', '/', '%', '**', '|', '&', '^', '<<', '>>', '>>>', '~')) return true; // a number
  if (isOp(tokens[0], '!')) return true;
  return valueEscaped(tokens, look, outside);
}

function valueEscaped(tokens, look, outside) {
  const [a] = tokens; const z = tokens[tokens.length - 1];
  if (tokens.length === 1) {
    if (a.t === 'tpl') return a.parts.every((p) => escaped(p, look, false));
    if (a.t === 'group') return a.s === '(' && escaped(a.tokens, look, outside);
    return a.t === 'str' || a.t === 'num' || (a.t === 'id' && /^(?:true|false|null|undefined)$/.test(a.s));
  }
  if (z.t === 'id') return z.s === 'length' && isOp(tokens[tokens.length - 2], '.', '?.');
  if (!isCall(tokens)) return false;
  const called = tokens.slice(0, -1); const n = called.length;
  if (called.every((t) => t.t === 'id' || isOp(t, '.')) && SAFE_CALL.test(called.map((t) => t.s).join(''))) return true;
  const method = n > 2 && isOp(called[n - 2], '.', '?.') ? called[n - 1].s : '';
  if (method === 'toFixed') return true;
  // list.map((x) => ...).join(''): what is made of each entry decides
  if (method === 'join' && isCall(called.slice(0, n - 2)) && /^(?:flatM|m)ap$/.test(called[n - 4]?.s) && isOp(called[n - 5], '.', '?.')) {
    return (!z.tokens.length || escaped(z.tokens, look, false)) && functionEscapes(called[n - 3].tokens, look, outside);
  }
  return outside && n === 1 && a.t === 'id' && look(a.s) && templatesEscaped(z.tokens, look);
}

// The templates handed to a function that builds HTML, except what goes through esc() on the way.
const templatesEscaped = (tokens, look) => tokens.every((t, i) => {
  if (t.t === 'tpl') return valueEscaped([t], look, false);
  if (t.t !== 'group') return true;
  return (t.s === '(' && tokens[i - 1]?.t === 'id' && SAFE_CALL.test(tokens[i - 1].s)) || templatesEscaped(t.tokens, look);
});

// A function, as (x) => ..., function (x) { ... } or by its name: is what it returns escaped?
function functionEscapes(fn, look, outside) {
  if (fn.length === 1 && fn[0].t === 'id') return outside && look(fn[0].s);
  const arrow = fn.findIndex((t) => isOp(t, '=>')); const word = fn.findIndex((t) => t.t === 'id' && t.s === 'function');
  if (arrow < 0 && word < 0) return false;
  const body = arrow >= 0 ? fn.slice(arrow + 1) : fn.slice(word).filter((t) => t.t === 'group' && t.s === '{').slice(0, 1);
  if (body.length !== 1 || body[0].t !== 'group' || body[0].s !== '{') return escaped(body, look, outside);
  const returned = [];
  const walk = (tokens) => tokens.forEach((t, i) => {
    if (t.t === 'id' && t.s === 'return') { const rest = tokens.slice(i + 1); const e = rest.findIndex((x) => isOp(x, ';')); returned.push(e < 0 ? rest : rest.slice(0, e)); }
    if (t.tokens) walk(t.tokens);
    for (const p of t.parts || []) walk(p);
  });
  walk(body[0].tokens);
  return returned.length > 0 && returned.every((r) => !r.length || escaped(r, look, outside));
}

// What the file's own functions do, by name: false when one puts a value into its HTML as it came. A function from
// another file isn't read here; its own lines are checked where they change.
export function functionsIn(text) {
  const known = new Map();
  const look = (name) => {
    if (known.has(name)) return known.get(name);
    known.set(name, true); // (a function that calls itself)
    let ok = !TEXT_CALL.test(name);
    const s = name.replace(/\$/g, '\\$&');
    for (const m of String(text || '').matchAll(new RegExp(`(?<![\\w$.])(?:function\\s+${s}(?=\\s*\\()|(?:const|let|var)\\s+${s}\\s*=(?!=))`, 'g'))) {
      const r = readJs(text, m[0].startsWith('function') ? m.index : m.index + m[0].length);
      ok = ok && Boolean(r) && functionEscapes(r.tokens, look, true);
    }
    known.set(name, ok);
    return ok;
  };
  return look;
}

// The HTML expressions that start on the first line of src: their tokens, or null when one can't be read.
export function htmlOn(src) {
  const first = src.split('\n', 1)[0]; const out = [];
  for (const m of first.matchAll(/\.innerHTML\s*=(?!=)|\binsertAdjacentHTML\s*\(/g)) {
    let r = readJs(src, m.index + m[0].length);
    if (r && m[0].endsWith('(')) r = src[r.end] === ',' ? readJs(src, r.end + 1) : null; // the second argument
    if (!r) return null;
    out.push(r.tokens);
  }
  return out;
}

// src: the code from the line on (as far as the statement may go); look: functionsIn(the file).
export function htmlIsEscaped(src, look) {
  const found = htmlOn(src);
  return Boolean(found?.length) && found.every((tokens) => escaped(tokens, look, true));
}

// Did only the text inside strings change between the old and the new version of a line that sets HTML? Both are given
// from that line on, because the statement may go on below it.
export function onlyTextChanged(before, after) {
  const line = (src) => { const r = readJs(src.split('\n', 1)[0], 0, { line: true }); return r ? skeleton(r.tokens) : ''; };
  const now = line(after);
  // (the line itself must read as code up to there: one that starts inside a longer text would be read inside out)
  if (!/(?:\. innerHTML =|insertAdjacentHTML \()/.test(now) || now !== line(before)) return false;
  const [a, b] = [htmlOn(before), htmlOn(after)];
  return Boolean(a?.length && b) && a.map(skeleton).join('\n') === b.map(skeleton).join('\n');
}
