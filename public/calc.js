// Smart Calculator: exact math for the AI, so it never has to guess a number.
// It works in English: a message in one of the app's other languages has its numbers read by public/numbers.js and its
// simple words swapped by public/calclang.js first (solveAll); the model translates before it calls the tool.
// No downloads; shared by the page and the CLI.
// Exact fractions (BigInt) for + - * / and whole powers; floating point only where a function needs it.
import { readNumbers, numberReadings, writeNumbers, numberLang, commaDecimal } from './numbers.js';
import { mathLang, mathInEnglish, percentOfInEnglish } from './calclang.js';

// ------------------------------------------------------------------ numbers: exact fractions or floats
const gcdB = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const Q = (n, d = 1n) => { if (d === 0n) throw new Error('Division by zero'); if (d < 0n) { n = -n; d = -d; } const g = gcdB(n, d) || 1n; return { n: n / g, d: d / g }; };
const isQ = (v) => typeof v === 'object';
const toF = (v) => (isQ(v) ? (() => {
  const s = v.n < 0n ? -1 : 1; const n = v.n < 0n ? -v.n : v.n; const w = n / v.d; const r = n % v.d;
  let frac = 0;
  if (r !== 0n) {
    const dBits = v.d.toString(2).length;
    if (dBits > 900) {
      const rBits = r.toString(2).length;
      const dShift = BigInt(dBits - 900);
      const rShift = rBits > 900 ? BigInt(rBits - 900) : 0n;
      frac = (Number(r >> rShift) / Number(v.d >> dShift)) * (2 ** Number(rShift - dShift));
    } else frac = Number(r) / Number(v.d);
  }
  return s * (Number(w) + frac);
})() : v);
const tooBig = (v) => isQ(v) && (v.n.toString().length > 3000 || v.d.toString().length > 3000);
const shrink = (v) => (tooBig(v) ? toF(v) : v);
function parseNumber(s) {
  const m = String(s).match(/^(\d*)(?:\.(\d+))?(?:e([+-]?\d+))?$/i);
  if (!m) throw new Error(`Not a number: ${s}`);
  const frac = m[2] || ''; const exp = Number(m[3] || 0) - frac.length;
  if (Math.abs(exp) > 400) return Number(s);
  const n = BigInt((m[1] || '0') + frac);
  return exp >= 0 ? Q(n * 10n ** BigInt(exp)) : Q(n, 10n ** BigInt(-exp));
}
const fromF = (x) => { if (!Number.isFinite(x)) throw new Error(Number.isNaN(x) ? 'That isn’t defined (not a number)' : 'The result is too large'); return x; };
const add = (a, b) => (isQ(a) && isQ(b) ? shrink(Q(a.n * b.d + b.n * a.d, a.d * b.d)) : fromF(toF(a) + toF(b)));
const mul = (a, b) => (isQ(a) && isQ(b) ? shrink(Q(a.n * b.n, a.d * b.d)) : fromF(toF(a) * toF(b)));
const neg = (a) => (isQ(a) ? Q(-a.n, a.d) : -a);
const sub = (a, b) => add(a, neg(b));
const isZero = (a) => (isQ(a) ? a.n === 0n : a === 0);
const div = (a, b) => { if (isZero(b)) throw new Error('Division by zero is undefined'); return isQ(a) && isQ(b) ? shrink(Q(a.n * b.d, a.d * b.n)) : fromF(toF(a) / toF(b)); };
const cmp = (a, b) => { const d = sub(a, b); return isQ(d) ? (d.n > 0n ? 1 : d.n < 0n ? -1 : 0) : Math.sign(d); };
const isInt = (a) => (isQ(a) ? a.d === 1n : Number.isInteger(a));
const ONE = Q(1n); const ZERO = Q(0n); const HUNDRED = Q(100n);
// Whole k-th root of a BigInt when it has one.
function rootB(n, k) {
  if (n < 0n) return k % 2n === 1n ? (() => { const r = rootB(-n, k); return r == null ? null : -r; })() : null;
  if (n < 2n) return n;
  let x = BigInt(Math.round(Number(n) ** (1 / Number(k)))) || 1n;
  if (n.toString().length > 300) { let lo = 0n; let hi = n; while (lo < hi) { const mid = (lo + hi + 1n) / 2n; if (mid ** k <= n) lo = mid; else hi = mid - 1n; } x = lo; }
  for (const c of [x - 1n, x, x + 1n]) if (c >= 0n && c ** k === n) return c;
  return null;
}
function pow(a, b) {
  if (isQ(a) && isQ(b)) {
    if (b.d === 1n) {
      const e = b.n < 0n ? -b.n : b.n;
      if (a.n === 0n && b.n < 0n) throw new Error('Division by zero is undefined');
      const digits = Number(e) * Math.max(a.n.toString().length, a.d.toString().length);
      if (e <= 100000n && digits <= 6000) { const r = Q(a.n ** e, a.d ** e); return b.n < 0n ? div(ONE, r) : r; }
    } else if (b.d <= 12n && (b.n < 0n ? -b.n : b.n) <= 50n) {
      const rn = rootB(a.n, b.d); const rd = rootB(a.d, b.d);
      if (rn != null && rd != null) return pow(Q(rn, rd), Q(b.n));
    }
  }
  const x = toF(a); const y = toF(b);
  if (x < 0 && !Number.isInteger(y)) {
    if (isQ(b) && b.d % 2n === 1n) return fromF(-((-x) ** y) * (b.n % 2n === 0n ? -1 : 1));
    throw new Error('That has no real answer (an even root of a negative number)');
  }
  return fromF(x ** y);
}
function factorial(v) {
  if (!isInt(v) || cmp(v, ZERO) < 0) { const x = toF(v); if (x < 0 && Number.isInteger(x)) throw new Error('Factorial isn’t defined for negative whole numbers'); return fromF(gamma(x + 1)); }
  const n = isQ(v) ? v.n : BigInt(v);
  if (n > 3000n) throw new Error('That factorial is too large to write out');
  let r = 1n; for (let i = 2n; i <= n; i++) r *= i;
  return Q(r);
}
function gamma(x) { // Lanczos
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  x -= 1; const g = 7; const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  let a = c[0]; const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return Math.sqrt(2 * Math.PI) * t ** (x + 0.5) * Math.exp(-t) * a;
}
const group = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function fmtFloat(x) {
  if (Object.is(x, -0)) x = 0;
  const a = Math.abs(x);
  if (a !== 0 && (a >= 1e15 || a < 1e-6)) return x.toExponential(10).replace(/\.?0+e/, 'e').replace('e+', 'e');
  const s = String(Number(x.toPrecision(12)));
  const [w, f] = s.split('.');
  return (w.startsWith('-') ? '-' : '') + group(w.replace('-', '')) + (f ? `.${f}` : '');
}
// An exact fraction as text: whole number, finite decimal, or "a/b (about 0.333)".
export function fmt(v) {
  if (!isQ(v)) return fmtFloat(v);
  const s = v.n < 0n ? '-' : ''; const n = v.n < 0n ? -v.n : v.n;
  if (v.d === 1n) { const t = n.toString(); return t.length > 60 ? `${s}${t[0]}.${t.slice(1, 13)}e${t.length - 1} (${t.length} digits)` : s + group(t); }
  let d = v.d; let twos = 0; let fives = 0;
  while (d % 2n === 0n) { d /= 2n; twos++; }
  while (d % 5n === 0n) { d /= 5n; fives++; }
  const places = Math.max(twos, fives);
  if (d === 1n && places <= 15) { const t = (n * 10n ** BigInt(places) / v.d).toString().padStart(places + 1, '0'); return `${s}${group(t.slice(0, -places))}.${t.slice(-places)}`; }
  if (n.toString().length > 18 || v.d.toString().length > 18) return fmtFloat(toF(v));
  return `${s}${group(n.toString())}/${group(v.d.toString())} (about ${fmtFloat(toF(v))})`;
}

// ------------------------------------------------------------------ polynomials (so "2x + 3 = 11" can be solved)
const P = (c) => { const p = [c]; return p; };
const trim = (p) => { while (p.length > 1 && isZero(p.at(-1))) p.pop(); return p; };
const padd = (a, b) => trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => add(a[i] ?? ZERO, b[i] ?? ZERO)));
const pneg = (a) => a.map(neg);
function pmul(a, b) {
  if (a.length + b.length - 2 > 6) throw new Error('That equation is beyond what I can solve exactly');
  const out = Array.from({ length: a.length + b.length - 1 }, () => ZERO);
  a.forEach((x, i) => b.forEach((y, j) => { out[i + j] = add(out[i + j], mul(x, y)); }));
  return trim(out);
}
const konst = (p, what = 'that') => { if (p.length > 1) throw new Error(`Can’t use the unknown inside ${what}`); return p[0]; };

// ------------------------------------------------------------------ functions and constants
const rad = (ctx, x) => (ctx.degrees ? (toF(x) * Math.PI) / 180 : toF(x));
const deg = (ctx, x) => (ctx.degrees ? (x * 180) / Math.PI : x);
const clean = (x) => { const r = Math.round(x * 1e12) / 1e12; return Math.abs(x - r) < 1e-13 ? r : x; };
const intArg = (v, name) => { if (!isInt(v)) throw new Error(`${name} ${/s$/.test(name) ? 'need' : 'needs'} whole numbers`); return isQ(v) ? v.n : BigInt(v); };
const FUNCS = {
  sqrt: (c, x) => pow(x, Q(1n, 2n)), cbrt: (c, x) => pow(x, Q(1n, 3n)), root: (c, x, n = Q(2n)) => pow(x, div(ONE, n)),
  abs: (c, x) => (cmp(x, ZERO) < 0 ? neg(x) : x),
  sin: (c, x) => clean(Math.sin(rad(c, x))), cos: (c, x) => clean(Math.cos(rad(c, x))),
  tan: (c, x) => { const r = rad(c, x); if (Math.abs(Math.cos(r)) < 1e-15) throw new Error('tan is undefined at that angle'); return clean(Math.tan(r)); },
  asin: (c, x) => clean(deg(c, inside(Math.asin(toF(x)), 'asin', 'from −1 to 1'))), acos: (c, x) => clean(deg(c, inside(Math.acos(toF(x)), 'acos', 'from −1 to 1'))), atan: (c, x) => clean(deg(c, Math.atan(toF(x)))),
  sec: (c, x) => { const k = Math.cos(rad(c, x)); if (Math.abs(k) < 1e-15) throw new Error('sec is undefined at that angle'); return clean(1 / k); },
  csc: (c, x) => { const k = Math.sin(rad(c, x)); if (Math.abs(k) < 1e-15) throw new Error('csc is undefined at that angle'); return clean(1 / k); },
  cot: (c, x) => { const r = rad(c, x); if (Math.abs(Math.sin(r)) < 1e-15) throw new Error('cot is undefined at that angle'); return clean(Math.cos(r) / Math.sin(r)); },
  sinh: (c, x) => fromF(Math.sinh(toF(x))), cosh: (c, x) => fromF(Math.cosh(toF(x))), tanh: (c, x) => Math.tanh(toF(x)),
  asinh: (c, x) => clean(Math.asinh(toF(x))), acosh: (c, x) => clean(inside(Math.acosh(toF(x)), 'acosh', 'of 1 or more')), atanh: (c, x) => clean(inside(Math.atanh(toF(x)), 'atanh', 'between −1 and 1')),
  ln: (c, x) => { if (cmp(x, ZERO) <= 0) throw new Error('ln needs a positive number'); return clean(Math.log(toF(x))); },
  log: (c, x, b) => {
    if (cmp(x, ZERO) <= 0) throw new Error('log needs a positive number');
    if (b !== undefined) {
      if (cmp(b, ZERO) <= 0 || cmp(b, ONE) === 0) throw new Error('log base needs a positive number other than 1');
      return clean(fromF(Math.log(toF(x)) / Math.log(toF(b))));
    }
    return clean(fromF(Math.log10(toF(x))));
  },
  log10: (c, x) => FUNCS.log(c, x), log2: (c, x) => FUNCS.log(c, x, Q(2n)),
  exp: (c, x) => fromF(Math.exp(toF(x))),
  sign: (c, x) => Q(BigInt(cmp(x, ZERO))), trunc: (c, x) => (cmp(x, ZERO) < 0 ? FUNCS.ceil(c, x) : FUNCS.floor(c, x)),
  hypot: (c, ...xs) => pow(xs.reduce((s, x) => add(s, mul(x, x)), ZERO), Q(1n, 2n)),
  floor: (c, x) => (isQ(x) ? Q(x.n / x.d - (x.n < 0n && x.n % x.d !== 0n ? 1n : 0n)) : Math.floor(x)),
  ceil: (c, x) => neg(FUNCS.floor(c, neg(x))),
  round: (c, x, places) => {
    const p = places === undefined ? 0n : intArg(places, 'round');
    if (p < -100n || p > 100n) throw new Error('round places must be between −100 and 100');
    const k = pow(Q(10n), Q(p)); const y = add(mul(x, k), Q(1n, 2n)); return div(FUNCS.floor(c, y), k);
  },
  min: (c, ...xs) => xs.reduce((a, b) => (cmp(a, b) <= 0 ? a : b)), max: (c, ...xs) => xs.reduce((a, b) => (cmp(a, b) >= 0 ? a : b)),
  gcd: (c, ...xs) => Q(xs.map((x) => intArg(x, 'gcd')).reduce(gcdB)),
  lcm: (c, ...xs) => Q(xs.map((x) => intArg(x, 'lcm')).reduce((a, b) => (a === 0n || b === 0n ? 0n : (a < 0n ? -a : a) * (b < 0n ? -b : b) / gcdB(a, b)))),
  mod: (c, a, b) => modulo(a, b),
  ncr: (c, n, k) => {
    const N = intArg(n, 'Combinations'); const K = intArg(k, 'Combinations');
    if (N < 0n || K < 0n || K > N) return ZERO;
    const m = K < N - K ? K : N - K;
    if (m > 10000n) throw new Error('That combination is too large to work out');
    let r = 1n; for (let i = 1n; i <= m; i++) r = (r * (N - m + i)) / i;
    return Q(r);
  },
  npr: (c, n, k) => {
    const N = intArg(n, 'Permutations'); const K = intArg(k, 'Permutations');
    if (N < 0n || K < 0n || K > N) return ZERO;
    if (K > 3000n) throw new Error('That permutation is too large to work out');
    let r = 1n; for (let i = 0n; i < K; i++) r *= N - i;
    return Q(r);
  },
  factorial: (c, x) => factorial(x),
  mean: (c, ...xs) => div(xs.reduce(add), Q(BigInt(xs.length))), avg: (c, ...xs) => FUNCS.mean(c, ...xs), average: (c, ...xs) => FUNCS.mean(c, ...xs), sum: (c, ...xs) => xs.reduce(add),
  product: (c, ...xs) => xs.reduce(mul),
  // (as in a spreadsheet: stdev and var of a sample, stdevp and varp of a whole population)
  var: (c, ...xs) => { if (xs.length < 2) throw new Error('That needs at least two numbers'); return spread(xs, xs.length - 1); }, varp: (c, ...xs) => spread(xs, xs.length),
  stdev: (c, ...xs) => pow(FUNCS.var(c, ...xs), Q(1n, 2n)), stdevp: (c, ...xs) => pow(FUNCS.varp(c, ...xs), Q(1n, 2n)),
  median: (c, ...xs) => { const s = [...xs].sort(cmp); const m = s.length >> 1; return s.length % 2 ? s[m] : div(add(s[m - 1], s[m]), Q(2n)); },
};
// The other names people write for them.
Object.assign(FUNCS, { arcsin: FUNCS.asin, arccos: FUNCS.acos, arctan: FUNCS.atan, cosec: FUNCS.csc, arcsinh: FUNCS.asinh, arccosh: FUNCS.acosh, arctanh: FUNCS.atanh });
const INVERSE = { sin: 'asin', cos: 'acos', tan: 'atan', sinh: 'asinh', cosh: 'acosh', tanh: 'atanh' }; // sin^-1(x)
function inside(x, name, range) { if (Number.isNaN(x)) throw new Error(`${name} needs a number ${range}`); return fromF(x); }
// The mean of the squared distances from the mean, over n.
function spread(xs, n) { const m = div(xs.reduce(add), Q(BigInt(xs.length))); return div(xs.reduce((s, x) => { const d = sub(x, m); return add(s, mul(d, d)); }, ZERO), Q(BigInt(n))); }
function modulo(a, b) { if (isZero(b)) throw new Error('Division by zero is undefined'); const q = FUNCS.floor(null, div(a, b)); return sub(a, mul(b, q)); }
const CONSTS = { pi: Math.PI, tau: 2 * Math.PI, e: Math.E, phi: (1 + Math.sqrt(5)) / 2 };

// ------------------------------------------------------------------ parser
function tokenize(src) {
  const out = []; const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([a-z_]+\d*)|(\*\*|<=|>=|!=|==|[-+*/^%!(),=<>]))/gy;
  let m; let last = 0;
  while ((m = re.exec(src))) { last = re.lastIndex; out.push(m[1] ? { t: 'num', v: m[1] } : m[2] ? { t: 'id', v: m[2] } : { t: 'op', v: m[3] === '**' ? '^' : m[3] === '==' ? '=' : m[3] }); }
  if (src.slice(last).trim()) throw new Error(`I can’t read “${src.slice(last).trim().slice(0, 20)}”`);
  return out;
}
function parse(src, ctx) {
  const toks = tokenize(src); let i = 0;
  const peek = () => toks[i]; const isOp = (v) => peek()?.t === 'op' && peek().v === v;
  const eat = (v) => { if (!isOp(v)) throw new Error(`Expected “${v}”`); i++; };
  const startsValue = () => { const t = peek(); return t && (t.t === 'num' || t.t === 'id' || (t.t === 'op' && t.v === '(')); };
  function expr() {
    let a = term();
    while (isOp('+') || isOp('-')) {
      const minus = toks[i++].v === '-'; const b = term();
      // "200 + 15%" means 15% of 200 on top, the way people and pocket calculators mean it
      if (b.pct && !a.pct) { a = pmul(a, padd(P(ONE), minus ? pneg(b) : b)); continue; }
      const pct = a.pct && b.pct; a = padd(a, minus ? pneg(b) : b); if (pct) a.pct = true;
    }
    return a;
  }
  function term() {
    let a = unary();
    for (;;) {
      if (isOp('*')) { i++; a = pmul(a, unary()); } else if (isOp('/')) { i++; const b = unary(); a = a.map((c) => div(c, konst(b, 'a divisor'))); }
      else if (peek()?.t === 'id' && peek().v === 'mod') { i++; a = P(modulo(konst(a, 'mod'), konst(unary(), 'mod'))); }
      else if (peek()?.t === 'id' && peek().v === 'of') { i++; a = pmul(a, unary()); }
      else if (startsValue() && !(peek().t === 'num' && toks[i - 1]?.t === 'num')) a = pmul(a, power()); // 2(3+4), 2pi, 3x
      else return a;
    }
  }
  function unary() { if (isOp('-')) { i++; return pneg(unary()); } if (isOp('+')) { i++; return unary(); } return power(); }
  function power() {
    const base = postfix();
    if (!isOp('^')) return base;
    i++; const e = konst(unary(), 'an exponent');
    if (base.length === 1) return P(pow(base[0], e));
    if (!isInt(e) || cmp(e, ZERO) < 0 || cmp(e, Q(6n)) > 0) throw new Error('That equation is beyond what I can solve exactly');
    let r = P(ONE); for (let k = 0; k < Number(toF(e)); k++) r = pmul(r, base);
    return r;
  }
  function postfix() {
    let v = primary();
    for (;;) {
      if (isOp('!') && !(toks[i + 1]?.t === 'op' && toks[i + 1].v === '=')) { i++; v = P(factorial(konst(v, 'a factorial'))); }
      else if (isOp('%') && !startsValue2()) { i++; v = P(div(konst(v, 'a percentage'), HUNDRED)); v.pct = true; }
      else if (isOp('%')) { i++; v = P(modulo(konst(v, 'mod'), konst(unary(), 'mod'))); }
      else return v;
    }
  }
  // After "%": a value right behind it means "mod" (10 % 3); otherwise it is a percent sign (10% of 50).
  function startsValue2() { const t = toks[i + 1]; return t && (t.t === 'num' || (t.t === 'op' && t.v === '(')); }
  function primary() {
    const t = toks[i++];
    if (!t) throw new Error('The expression is incomplete');
    if (t.t === 'num') return P(parseNumber(t.v));
    if (t.t === 'op' && t.v === '(') { const v = expr(); eat(')'); return v; }
    if (t.t === 'id') {
      if (ctx.values && Object.hasOwn(ctx.values, t.v)) return P(ctx.values[t.v]);
      if (Object.hasOwn(FUNCS, t.v)) {
        let args; let name = t.v; let power = null;
        if (isOp('^')) { // "sin^2(30)" is the square of it, "sin^-1(0.5)" the way back
          i++; const minus = isOp('-'); if (minus) i++;
          if (peek()?.t !== 'num') throw new Error(`Expected a number after “${t.v}^”`);
          power = parseNumber(toks[i++].v); if (minus) power = neg(power);
          if (INVERSE[name] && cmp(power, Q(-1n)) === 0) { name = INVERSE[name]; power = null; }
        }
        if (isOp('(')) { i++; args = []; if (!isOp(')')) { args.push(expr()); while (isOp(',')) { i++; args.push(expr()); } } eat(')'); }
        else args = [unary()]; // "sqrt 16", "sin 30"
        if (!args.length) throw new Error(`${t.v} needs a value`);
        if (/^(?:a|arc)?(sin|cos|tan)$|^(?:sec|csc|cosec|cot)$/.test(name)) ctx.trig = true;
        const value = FUNCS[name](ctx, ...args.map((a) => konst(a, t.v)));
        return P(power ? pow(value, power) : value);
      }
      if (Object.hasOwn(CONSTS, t.v) && !(t.v === 'e' && ctx.variable === 'e')) return P(CONSTS[t.v]);
      if (/^[a-z]$/.test(t.v) && ctx.allowVar) { if (ctx.variable && ctx.variable !== t.v) throw new Error('I can only solve for one unknown at a time'); ctx.variable = t.v; return [ZERO, ONE]; }
      throw new Error(`I don’t know what “${t.v}” means here`);
    }
    throw new Error(`Unexpected “${t.v}”`);
  }
  const left = expr();
  let rel = null; let right = null;
  if (peek()?.t === 'op' && ['=', '<', '>', '<=', '>=', '!='].includes(peek().v)) { rel = toks[i++].v; right = expr(); }
  if (i < toks.length) throw new Error(`Unexpected “${toks[i].v}”`);
  return { left, rel, right };
}

// ------------------------------------------------------------------ English -> expression
const SMALL = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const NUM_WORD = new RegExp(`\\b(?:${[...Object.keys(SMALL), ...Object.keys(TENS)].join('|')})\\b(?:[\\s-]+(?:and\\s+)?(?:${[...Object.keys(SMALL), ...Object.keys(TENS), ...Object.keys(SCALES)].join('|')})\\b)*`, 'gi');
function wordsToNumbers(text) {
  let s = text.replace(NUM_WORD, (run) => {
    let total = 0; let cur = 0;
    for (const w of run.toLowerCase().split(/[\s-]+/)) {
      if (w === 'and') continue;
      if (w in SMALL) cur += SMALL[w]; else if (w in TENS) cur += TENS[w];
      else if (w === 'hundred') cur = (cur || 1) * 100; else { total += (cur || 1) * SCALES[w]; cur = 0; }
    }
    return String(total + cur);
  });
  // "3 million", "2.5 billion", "5k"
  s = s.replace(/(\d+(?:\.\d+)?)\s*(thousand|million|billion|trillion|hundred)\b/gi, (m, n, w) => String(Number(n) * SCALES[w.toLowerCase()]));
  s = s.replace(/(\d+(?:\.\d+)?)k\b/gi, (m, n) => String(Number(n) * 1000));
  return s.replace(/\ba dozen\b|\bdozen\b/gi, '12').replace(/\b(a|one) half\b/gi, '0.5').replace(/\b(a|one) quarter\b/gi, '0.25').replace(/\b(a|one) third\b/gi, '(1/3)');
}
const N = String.raw`(-?\d+(?:\.\d+)?)`; // a number, after normalizing
function normalize(raw) {
  let s = ` ${String(raw)} `.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
  s = s.replace(/[×⋅·∙✕]/g, '*').replace(/[÷∕]/g, '/').replace(/[−–\u2014]/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, ' pi ').replace(/√\s*\(/g, 'sqrt(').replace(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)').replace(/°/g, ' degrees ').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=');
  s = s.replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/(?<![\d.])\d{1,3}(?:\.\d{3}){2,}(?![\d.]*\d)/g, (m) => m.replace(/\./g, '')) // 1.500.000: two points are never a decimal
    .replace(/(?:[$€£¥₹]|\brp\.?\s*|\busd\s*)(?=\d)/g, '');
  // 0xff, 0b1010 and 0o17 are numbers in another base ("0x10" stays 0 times 10, unless a letter says it is hexadecimal)
  s = s.replace(/\b0x(?=[\da-f]*[a-f])[\da-f]+\b|\b0b[01]+\b|\b0o[0-7]+\b/g, (m) => String(BigInt(m))).replace(/\|([^|]+)\|/g, 'abs($1)');
  s = wordsToNumbers(s);
  s = s.replace(/(\d)\s*x\s*(?=\d)/g, '$1 * ').replace(/(\d)\s*:\s*(?=\d)/g, '$1 / ');
  return s.replace(/\s+/g, ' ').trim();
}
const LEAD = /^(?:(?:hey|hi|ok|okay|so|please|pls|um|uh|well|and|also|then|now|quick question|quick)[,:]?\s+)*(?:can you |could you |would you |will you |i need to |i want to |help me |let's |lets )?(?:please )?(?:(?:tell me |show me |give me )?(?:what(?:'s| is| are| does| would| will)|whats|how much (?:is|are|does|would)|how many (?:is|are)?)|calculate|calc|compute|evaluate|work out|figure out|find|solve|simplify|determine|tell me|give me|do)\b[: ]*(?:the (?:value|result|answer) (?:of|to|for) )?(?:for me )?/;
const TAIL = /(?:\s*(?:\?|=|equals? to|equals?|is equal to|come to|comes to|make|makes)\s*\??)+$|\s*(?:please|pls|thanks|thank you|ty)\s*[.!?]*$|\.+$|(?<![\d)])!+$/;
function strip(s) {
  let t = s; let prev;
  do { prev = t; t = t.replace(LEAD, '').replace(TAIL, '').trim(); } while (t !== prev);
  return t.replace(/^(?:the )?(?:answer|result|value) (?:of|to|for) /, '').trim();
}
// Operator words -> symbols. Order matters: longer phrases first.
function wordsToSymbols(text) {
  let s = ` ${text} `;
  const R = (re, to) => { s = s.replace(re, to); };
  R(/\bthe\b/g, ' ');
  R(new RegExp(String.raw`\bsubtract ${N} from ${N}`, 'g'), '($2 - $1)');
  R(new RegExp(String.raw`\b(?:add|sum) ${N} (?:and|to|with|plus) ${N}`, 'g'), '($1 + $2)');
  R(new RegExp(String.raw`\bmultiply ${N} (?:by|and|with|times) ${N}`, 'g'), '($1 * $2)');
  R(new RegExp(String.raw`\bdivide ${N} (?:by|into|with) ${N}`, 'g'), '($1 / $2)');
  R(/\b(?:sum|total) of ((?:-?\d+(?:\.\d+)?(?:\s*(?:,|and|\+|plus)\s*)+)+-?\d+(?:\.\d+)?)/g, (m, l) => `sum(${l.replace(/\s*(?:,\s*and|,|and|\+|plus)\s*/g, ', ')})`);
  R(/\bproduct of ((?:-?\d+(?:\.\d+)?(?:\s*(?:,\s*and|,|and)\s*)){2,}-?\d+(?:\.\d+)?)/g, (m, l) => `product(${l.replace(/\s*(?:,\s*and|,|and)\s*/g, ', ')})`);
  R(new RegExp(String.raw`\bhypotenuse (?:of |for |with )?(?:a (?:right )?triangle )?(?:with )?(?:(?:sides|legs) )?(?:of )?${N} (?:and|by) ${N}`, 'g'), 'hypot($1, $2)');
  R(/\b(average|mean|median|avg) (?:of |for )?((?:-?\d+(?:\.\d+)?(?:\s*(?:,|and)\s*)+)+-?\d+(?:\.\d+)?)/g, (m, f, l) => `${f}(${l.replace(/\s*(?:,\s*and|,|and)\s*/g, ', ')})`);
  R(/\b(gcd|gcf|hcf|greatest common (?:divisor|factor)|highest common factor|lcm|least common multiple|lowest common multiple) (?:of |for |between )?((?:-?\d+(?:\s*(?:,|and)\s*)+)+-?\d+)/g, (m, f, l) => `${/^l/.test(f) ? 'lcm' : 'gcd'}(${l.replace(/\s*(?:,\s*and|,|and)\s*/g, ', ')})`);
  R(new RegExp(String.raw`\b(smallest|minimum|min|lowest) (?:of |from |among |between )?((?:${N}(?:\s*(?:,|and)\s*)+)+${N})`, 'g'), (m, f, l) => `min(${l.replace(/\s*(?:,\s*and|,|and)\s*/g, ', ')})`);
  R(new RegExp(String.raw`\b(largest|biggest|maximum|max|highest|greatest) (?:of |from |among |between )?((?:${N}(?:\s*(?:,|and)\s*)+)+${N})`, 'g'), (m, f, l) => `max(${l.replace(/\s*(?:,\s*and|,|and)\s*/g, ', ')})`);
  R(new RegExp(String.raw`\bdifference (?:between|of) ${N} and ${N}`, 'g'), '($1 - $2)');
  R(new RegExp(String.raw`\bproduct of ${N} and ${N}`, 'g'), '($1 * $2)');
  R(new RegExp(String.raw`\bquotient of ${N} and ${N}`, 'g'), '($1 / $2)');
  R(new RegExp(String.raw`\bremainder (?:when |of |if )?${N} (?:is )?divided by ${N}`, 'g'), '($1 mod $2)');
  R(new RegExp(String.raw`\b${N} (?:choose|c) ${N}\b`, 'g'), 'ncr($1, $2)');
  R(new RegExp(String.raw`\b${N} (?:permute|p) ${N}\b`, 'g'), 'npr($1, $2)');
  R(/\bcube root of\b|\bcube root\b/g, ' cbrt ');
  R(/\bsquare root of\b|\bsquare root\b|\bsqrt of\b|\broot of\b/g, ' sqrt ');
  R(new RegExp(String.raw`\b${N}(?:st|nd|rd|th) root of ${N}`, 'g'), 'root($2, $1)');
  R(/\bfactorial of (\d+)/g, '$1!'); R(/(\d+) factorial\b/g, '$1!');
  R(/\b(?:natural log(?:arithm)?|ln) of\b/g, ' ln '); R(new RegExp(String.raw`\blog(?:arithm)? base ${N} of ${N}`, 'g'), 'log($2, $1)'); R(/\blog(?:arithm)? of\b/g, ' log ');
  R(/\b(sin|cos|tan|sine|cosine|tangent) of\b/g, (m, f) => ` ${f.slice(0, 3)} `); R(/\bsine\b/g, 'sin'); R(/\bcosine\b/g, 'cos'); R(/\btangent\b/g, 'tan');
  R(/\babsolute value of\b/g, ' abs ');
  R(/\b(?:to|raised to) (?:the )?power (?:of )?/g, ' ^ '); R(/\braised to\b/g, ' ^ '); R(/\bto (\d+)(?:st|nd|rd|th) power\b/g, ' ^ $1 '); R(/\bto (?:the )?power\b/g, ' ^ ');
  R(/\bsquared\b/g, ' ^2 '); R(/\bcubed\b/g, ' ^3 ');
  R(/\bhalf of\b/g, ' 0.5 * '); R(/\b(?:double|twice)\b/g, ' 2 * '); R(/\b(?:triple|thrice)\b/g, ' 3 * ');
  R(/\b(?:percent|per cent|pct)\b/g, '%');
  R(/\b(?:multiplied by|times)\b/g, ' * '); R(/\b(?:divided by|over)\b/g, ' / ');
  R(/\b(?:plus|added to)\b/g, ' + '); R(/\b(?:minus|take away|less than)\b/g, ' - ');
  R(/\b(?:modulo|modulus)\b/g, ' mod ');
  R(new RegExp(String.raw`${N} and ${N}`, 'g'), '$1 + $2');
  R(/\bis (?:greater|more|bigger|larger) than or equal to\b/g, ' >= '); R(/\bis (?:less|smaller|fewer) than or equal to\b/g, ' <= ');
  R(/\b(?:is )?(?:greater|more|bigger|larger) than\b/g, ' > '); R(/\b(?:is )?(?:smaller|fewer) than\b/g, ' < ');
  R(/\b(?:is )?(?:equal to|equals|the same as)\b/g, ' = ');
  R(/\b(?:in |using )?degrees?\b/g, ' '); R(/\b(?:in |using )?radians?\b/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

// ------------------------------------------------------------------ unit conversion
const U = (dim, f, ...names) => names.map((n) => [n, { dim, f, name: names[0] }]);
const UNITS = new Map();
for (const group of [
  U('length', 0.001, 'millimeters', 'mm', 'millimeter', 'millimetre', 'millimetres'), U('length', 0.01, 'centimeters', 'cm', 'centimeter', 'centimetre', 'centimetres'), U('length', 1, 'meters', 'm', 'meter', 'metre', 'metres'), U('length', 1000, 'kilometers', 'km', 'kilometer', 'kilometre', 'kilometres', 'kms'),
  U('length', 0.0254, 'inches', 'in', 'inch'), U('length', 0.3048, 'feet', 'ft', 'foot'), U('length', 0.9144, 'yards', 'yd', 'yard', 'yds'), U('length', 1609.344, 'miles', 'mi', 'mile'), U('length', 1852, 'nautical miles', 'nmi', 'nautical mile'),
  U('mass', 0.001, 'milligrams', 'mg', 'milligram'), U('mass', 1, 'grams', 'g', 'gram'), U('mass', 1000, 'kilograms', 'kg', 'kilogram', 'kgs', 'kilo', 'kilos'), U('mass', 1e6, 'tonnes', 'tonne', 'metric tons', 'metric ton'), U('mass', 28.349523125, 'ounces', 'oz', 'ounce'), U('mass', 453.59237, 'pounds', 'lb', 'lbs', 'pound'), U('mass', 6350.29318, 'stone', 'st', 'stones'), U('mass', 907184.74, 'tons', 'ton', 'short tons'),
  U('volume', 0.001, 'milliliters', 'ml', 'milliliter', 'millilitre', 'millilitres'), U('volume', 1, 'liters', 'l', 'liter', 'litre', 'litres'), U('volume', 3.785411784, 'gallons', 'gal', 'gallon'), U('volume', 0.946352946, 'quarts', 'qt', 'quart'), U('volume', 0.473176473, 'pints', 'pt', 'pint'), U('volume', 0.2365882365, 'cups', 'cup'), U('volume', 0.0295735295625, 'fluid ounces', 'fl oz', 'fluid ounce', 'floz'), U('volume', 0.01478676478125, 'tablespoons', 'tbsp', 'tablespoon'), U('volume', 0.00492892159375, 'teaspoons', 'tsp', 'teaspoon'), U('volume', 1000, 'cubic meters', 'm3', 'cubic meter'),
  U('time', 0.001, 'milliseconds', 'ms', 'millisecond'), U('time', 1, 'seconds', 's', 'sec', 'secs', 'second'), U('time', 60, 'minutes', 'min', 'mins', 'minute'), U('time', 3600, 'hours', 'h', 'hr', 'hrs', 'hour'), U('time', 86400, 'days', 'd', 'day'), U('time', 604800, 'weeks', 'wk', 'week', 'wks'), U('time', 2629746, 'months', 'month'), U('time', 31556952, 'years', 'yr', 'year', 'yrs'), U('time', 315569520, 'decades', 'decade'), U('time', 3155695200, 'centuries', 'century'),
  U('data', 1 / 8, 'bits', 'bit'), U('data', 1, 'bytes', 'byte', 'b'), U('data', 1024, 'kilobytes', 'kb', 'kilobyte'), U('data', 1024 ** 2, 'megabytes', 'mb', 'megabyte'), U('data', 1024 ** 3, 'gigabytes', 'gb', 'gigabyte'), U('data', 1024 ** 4, 'terabytes', 'tb', 'terabyte'),
  U('speed', 1, 'meters per second', 'm/s', 'mps'), U('speed', 1 / 3.6, 'kilometers per hour', 'km/h', 'kph', 'kmh', 'kmph'), U('speed', 0.44704, 'miles per hour', 'mph'), U('speed', 0.514444444, 'knots', 'knot', 'kn'), U('speed', 0.3048, 'feet per second', 'ft/s', 'fps'),
  U('area', 1, 'square meters', 'sq m', 'm2', 'sqm', 'square meter', 'square metres'), U('area', 0.09290304, 'square feet', 'sq ft', 'ft2', 'sqft', 'square foot'), U('area', 1e6, 'square kilometers', 'sq km', 'km2', 'square kilometer'), U('area', 2589988.110336, 'square miles', 'sq mi', 'square mile'), U('area', 4046.8564224, 'acres', 'acre'), U('area', 10000, 'hectares', 'ha', 'hectare'), U('area', 0.00064516, 'square inches', 'sq in', 'in2', 'square inch'),
  U('length', 1e-6, 'micrometers', 'um', 'μm', 'µm', 'micrometer', 'micrometre', 'micrometres', 'microns', 'micron'), U('length', 1e-9, 'nanometers', 'nm', 'nanometer', 'nanometre', 'nanometres'), U('length', 149597870700, 'astronomical units', 'au', 'astronomical unit'), U('length', 9460730472580800, 'light years', 'ly', 'light year', 'light-years', 'light-year', 'lightyears', 'lightyear'),
  U('data', 1024 ** 5, 'petabytes', 'pb', 'petabyte'),
  U('pressure', 1, 'pascals', 'pa', 'pascal'), U('pressure', 100, 'hectopascals', 'hpa', 'hectopascal', 'millibars', 'mbar', 'millibar'), U('pressure', 1000, 'kilopascals', 'kpa', 'kilopascal'), U('pressure', 1e6, 'megapascals', 'mpa', 'megapascal'), U('pressure', 1e5, 'bars', 'bar'), U('pressure', 6894.757293168, 'psi', 'pounds per square inch'), U('pressure', 101325, 'atmospheres', 'atm', 'atmosphere'), U('pressure', 133.322387415, 'mmHg', 'mmhg', 'millimeters of mercury'),
  U('power', 1, 'watts', 'w', 'watt'), U('power', 1000, 'kilowatts', 'kw', 'kilowatt'), U('power', 1e6, 'megawatts', 'mw', 'megawatt'), U('power', 745.699871582, 'horsepower', 'hp'),
  U('force', 1, 'newtons', 'n', 'newton'), U('force', 1000, 'kilonewtons', 'kn force', 'kilonewton'), U('force', 4.4482216152605, 'pounds of force', 'lbf', 'pound of force'),
  U('frequency', 1, 'hertz', 'hz'), U('frequency', 1000, 'kilohertz', 'khz'), U('frequency', 1e6, 'megahertz', 'mhz'), U('frequency', 1e9, 'gigahertz', 'ghz'),
  U('energy', 3600, 'watt hours', 'wh', 'watt hour'), U('energy', 1000, 'kilojoules', 'kj', 'kilojoule'), U('energy', 1055.05585262, 'BTU', 'btu', 'btus'), U('energy', 1.602176634e-19, 'electronvolts', 'ev', 'electronvolt'),
  U('energy', 1, 'joules', 'j', 'joule'), U('energy', 4184, 'kilocalories', 'kcal', 'calories', 'cal', 'kilocalorie', 'calorie'), U('energy', 3.6e6, 'kilowatt hours', 'kwh', 'kilowatt hour'),
  U('temp', 1, 'Celsius', 'c', 'celsius', 'centigrade', 'degrees c', 'deg c'), U('temp', 1, 'Fahrenheit', 'f', 'fahrenheit', 'degrees f', 'deg f'), U('temp', 1, 'Kelvin', 'k', 'kelvin'),
]) for (const [name, unit] of group) UNITS.set(name, unit);
// "1 mile", "1 foot", "1 inch", "1 mile per hour": the names above are the plurals.
const oneUnit = (name) => { const [, unit, rest] = /^(.*?)((?: (?:per|of) .*)?)$/.exec(name); return (/\bfeet$/.test(unit) ? unit.replace(/feet$/, 'foot') : /inches$/.test(unit) ? unit.slice(0, -2) : /ies$/.test(unit) ? unit.replace(/ies$/, 'y') : /(?:hertz|celsius)$/i.test(unit) ? unit : unit.replace(/s$/, '')) + rest; };
const amount = (x, unit) => { const n = fmtFloat(x); return `${n} ${n === '1' ? oneUnit(unit) : unit}`; };
const UNIT_RE = [...UNITS.keys()].sort((a, b) => b.length - a.length).map((k) => k.replace(/[/.]/g, '\\$&')).join('|');
// Angles: "45 degrees in radians", "pi/4 radians to degrees", "how many degrees in 2 radians".
const ANGLES = { degree: ['degrees', 180], deg: ['degrees', 180], radian: ['radians', Math.PI], rad: ['radians', Math.PI], gradian: ['gradians', 200], gon: ['gradians', 200], turn: ['turns', 1 / 2], revolution: ['turns', 1 / 2] };
const ANGLE = String.raw`(degree|deg|radian|rad|gradian|gon|turn|revolution)s?`;
function convertAngle(text) {
  const s = text.replace(/\s+/g, ' ').trim();
  let m = new RegExp(`^(?:convert |change |turn )?(.+?) ?${ANGLE} (?:to|in|into|as|=|equals?) (?:how many )?${ANGLE}$`).exec(s);
  if (!m) { const h = new RegExp(`^how many ${ANGLE} (?:(?:are |is )?(?:there )?(?:in|per|make|makes)|is|are) (.+?) ?${ANGLE}$`).exec(s); if (h) m = [h[0], /^(?:a|an|one)$/.test(h[2]) ? '1' : h[2], h[3], h[1]]; }
  if (!m) return null;
  let v; try { v = konst(parse(wordsToSymbols(m[1]), { degrees: false }).left); } catch { return null; }
  const [from, a] = ANGLES[m[2]]; const [to, b] = ANGLES[m[3]];
  const x = toF(v); const y = Number(((x / a) * b).toPrecision(12));
  const inPi = to === 'radians' && isQ(v) && from !== 'radians' ? mul(v, Q(1n, BigInt(a * 2) / 2n || 1n)) : null; // 45° is exactly π × 1/4
  const how = from === 'turns' || to === 'turns' ? '1 turn = 360 degrees = 2π radians' : from === 'gradians' || to === 'gradians' ? '200 gradians = 180 degrees = π radians' : '180 degrees = π radians';
  return { kind: 'conversion', input: `${amount(x, from)} to ${to}`, result: amount(y, to), steps: [how, ...(inPi && from !== 'turns' ? [`Exactly π × ${fmt(inPi)}`] : []), `${amount(x, from)} = ${amount(y, to)}`], unit: { x, from, y, to } };
}
function convert(text) {
  const angle = convertAngle(text); if (angle) return angle;
  // "5 feet 10 inches to cm", "5'10\" in cm": two amounts of the same kind, added up in the smaller unit
  const two = text.replace(/(\d)\s*'\s*(\d+(?:\.\d+)?)\s*(?:"|'')?/g, '$1 feet $2 inches ').replace(/\s+/g, ' ').replace(new RegExp(String.raw`(?<![\w.])(\d+(?:\.\d+)?) ?(${UNIT_RE}) (?:and )?(\d+(?:\.\d+)?) ?(${UNIT_RE})(?![\w/])`), (m, a, ua, b, ub) => {
    const A = UNITS.get(ua); const B = UNITS.get(ub);
    return A && B && A.dim === B.dim && A.dim !== 'temp' && A.f > B.f ? `${Number(((Number(a) * A.f) / B.f + Number(b)).toPrecision(12))} ${B.name}` : m;
  });
  const s = two.replace(/\bdegrees?\b|°/g, ' ').replace(/\s+/g, ' ').trim();
  let m = s.match(new RegExp(String.raw`^(?:convert |change |turn )?${N} ?(${UNIT_RE}) (?:to|in|into|as|=|equals?) (?:how many )?(${UNIT_RE})$`));
  if (!m) { const h = s.match(new RegExp(String.raw`^how many (${UNIT_RE}) (?:(?:are |is )?(?:there )?(?:in|per|make|makes|equal|equals)|is|are) (?:a |an |one )?${N}? ?(${UNIT_RE})$`)); if (h) m = [h[0], h[2] ?? '1', h[3], h[1]]; }
  if (!m) return null;
  const from = UNITS.get(m[2]); const to = UNITS.get(m[3]); const x = Number(m[1]);
  if (!from || !to || from.dim !== to.dim) return from && to ? { error: 'Those two units measure different things, so one can’t be converted to the other.' } : null;
  let y; let how;
  if (from.dim === 'temp') {
    const c = from.name === 'Celsius' ? x : from.name === 'Fahrenheit' ? ((x - 32) * 5) / 9 : x - 273.15;
    y = to.name === 'Celsius' ? c : to.name === 'Fahrenheit' ? (c * 9) / 5 + 32 : c + 273.15;
    how = { 'Celsius>Fahrenheit': '°F = °C × 9/5 + 32', 'Fahrenheit>Celsius': '°C = (°F − 32) × 5/9', 'Celsius>Kelvin': 'K = °C + 273.15', 'Kelvin>Celsius': '°C = K − 273.15', 'Fahrenheit>Kelvin': 'K = (°F − 32) × 5/9 + 273.15', 'Kelvin>Fahrenheit': '°F = (K − 273.15) × 9/5 + 32' }[`${from.name}>${to.name}`] || 'Same unit';
  } else { y = (x * from.f) / to.f; how = `1 ${oneUnit(from.name)} = ${amount(from.f / to.f, to.name)}`; }
  y = Number(y.toPrecision(12));
  return { kind: 'conversion', input: `${amount(x, from.name)} to ${to.name}`, result: amount(y, to.name), steps: [...new Set([how, `${amount(x, from.name)} = ${amount(y, to.name)}`])], unit: { x, from: from.name, y, to: to.name, ...(from.dim === 'temp' ? {} : { each: from.f / to.f }) } };
}

// ------------------------------------------------------------------ special questions
function isPrime(n) { if (n < 2n) return false; if (n < 4n) return true; if (n % 2n === 0n || n % 3n === 0n) return false; for (let i = 5n; i * i <= n; i += 6n) if (n % i === 0n || n % (i + 2n) === 0n) return false; return true; }
// Number bases: "255 in binary", "0xff to decimal", "1010 binary to decimal", "hex of 255", "ff in base 10".
const BASES = { binary: 2, bin: 2, octal: 8, oct: 8, decimal: 10, dec: 10, denary: 10, hexadecimal: 16, hex: 16 };
const BASE_WORD = String.raw`(binary|bin|octal|oct|decimal|dec|denary|hexadecimal|hex|base[- ]?\d{1,2})`;
const BASE_NAMES = { 2: 'binary', 8: 'octal', 10: 'decimal', 16: 'hexadecimal' };
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
export function convertBase(raw) {
  const s = strip(String(raw || '').toLowerCase().replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ').trim());
  const NUMBER = String.raw`(-?(?:0x[\da-f]+|0b[01]+|0o[0-7]+|[\da-z]+))`;
  let m = new RegExp(`^(?:convert |change |turn )?(?:${BASE_WORD} )?(?:number )?${NUMBER}(?: (?:in |from |as )?${BASE_WORD})?(?: number)? (?:to|in|into|as) ${BASE_WORD}(?: form| number| notation)?$`).exec(s);
  if (!m) { const h = new RegExp(`^${BASE_WORD}(?: form| value| equivalent| representation| notation)? (?:of|for) ${NUMBER}$`).exec(s); if (h) m = [h[0], undefined, h[2], undefined, h[1]]; }
  if (!m) return null;
  const baseOf = (w) => (w ? BASES[w] || Number(/\d+/.exec(w)[0]) : 0);
  let digits = m[2].replace(/^-/, ''); const minus = m[2].startsWith('-');
  const to = baseOf(m[4]); let from = baseOf(m[1] || m[3]);
  const pre = /^0([xbo])(?=[\da-f])/.exec(digits);
  if (pre && (!from || from === { x: 16, b: 2, o: 8 }[pre[1]])) { from = { x: 16, b: 2, o: 8 }[pre[1]]; digits = digits.slice(2); }
  if (!from) from = to === 10 && /^[01]{3,}$/.test(digits) ? 2 : /^\d+$/.test(digits) ? 10 : to !== 16 && /^[\da-f]+$/.test(digits) ? 16 : 0; // ("1010 to decimal" is binary)
  if (from < 2 || from > 36 || to < 2 || to > 36 || digits.length > 200) return null;
  let n = 0n;
  for (const d of digits) { const k = DIGITS.indexOf(d); if (k < 0 || k >= from) return null; n = n * BigInt(from) + BigInt(k); }
  const write = (b) => `${minus && n ? '-' : ''}${n.toString(b).toUpperCase()}`;
  const named = (b) => BASE_NAMES[b] || `base ${b}`;
  return { kind: 'number base', input: `${minus ? '-' : ''}${digits.toUpperCase()} (${named(from)}) in ${named(to)}`, result: write(to), steps: [...new Set([from, to, 10, 2, 8, 16])].map((b) => `${named(b)[0].toUpperCase()}${named(b).slice(1)}: ${write(b)}`) };
}
const LIST = String.raw`((?:-?\d+(?:\.\d+)?(?:\s*(?:,\s*and|,|and|\s)\s*)+)+-?\d+(?:\.\d+)?)`;
// How spread out a list is, and the number in it that comes most.
function listQuestion(s) {
  const m = new RegExp(`^(standard deviation|std ?dev|stdev|variance|mode|range) (?:of |for )?(?:the (?:numbers|list|set|data) )?${LIST}$`).exec(s);
  if (!m) return null;
  const xs = m[2].split(/\s*(?:,\s*and|,|and|\s)\s*/).filter(Boolean).map((x) => (x.startsWith('-') ? neg(parseNumber(x.slice(1))) : parseNumber(x)));
  const list = xs.map(fmt).join(', ');
  if (m[1] === 'range') { const lo = FUNCS.min(null, ...xs); const hi = FUNCS.max(null, ...xs); return { kind: 'statistics', input: `range of ${list}`, result: fmt(sub(hi, lo)), steps: [`${fmt(hi)} − ${fmt(lo)} = ${fmt(sub(hi, lo))}`] }; }
  if (m[1] === 'mode') {
    const n = new Map(); for (const x of xs) n.set(fmt(x), (n.get(fmt(x)) || 0) + 1);
    const top = Math.max(...n.values()); const best = [...n].filter(([, k]) => k === top).map(([x]) => x);
    return { kind: 'statistics', input: `mode of ${list}`, result: top === 1 ? 'No mode' : best.join(', '), steps: [top === 1 ? 'Every number comes once.' : `${best.join(', ')}: ${top} times`] };
  }
  const variance = m[1] === 'variance'; const f = (name) => FUNCS[name](null, ...xs);
  const all = f(variance ? 'varp' : 'stdevp'); const some = f(variance ? 'var' : 'stdev');
  const num = (v) => fmtFloat(toF(v));
  return { kind: 'statistics', input: `${variance ? 'variance' : 'standard deviation'} of ${list}`, result: `${num(all)} (population) or ${num(some)} (sample)`, steps: [`Mean: ${fmt(FUNCS.mean(null, ...xs))}`, `Population (÷ ${xs.length}): ${num(all)}`, `Sample (÷ ${xs.length - 1}): ${num(some)}`] };
}
function special(s) {
  let m;
  const spreadOf = listQuestion(s); if (spreadOf) return spreadOf;
  if ((m = /^(?:the )?(\d{1,5})(?:st|nd|rd|th)? (fibonacci|prime)(?: number)?$|^fib(?:onacci)?(?: number)? ?\(?(\d{1,5})\)?$/.exec(s))) {
    const n = Number(m[1] || m[3]); const prime = m[2] === 'prime';
    if (n < 1 || n > 10000) return null;
    let v;
    if (prime) { const found = []; for (let k = 2; found.length < n; k++) { let is = true; for (const p of found) { if (p * p > k) break; if (k % p === 0) { is = false; break; } } if (is) found.push(k); } v = BigInt(found.at(-1)); }
    else { let a = 0n; let b = 1n; for (let i = 0; i < n; i++) [a, b] = [b, a + b]; v = a; }
    return { kind: 'number', input: `${prime ? 'prime' : 'Fibonacci'} number ${n}`, result: fmt(Q(v)), steps: [prime ? 'Counted from 2, 3, 5, 7…' : 'Each number is the sum of the two before it: 1, 1, 2, 3, 5…'] };
  }
  const num = (x) => parseNumber(String(x).replace(/^-/, ''));
  const val = (x) => (String(x).startsWith('-') ? neg(num(x)) : num(x));
  if ((m = s.match(new RegExp(String.raw`^(?:what )?(?:percent|percentage|%) (?:of ${N} is ${N}|is ${N} of ${N})$`))) || (m = s.match(new RegExp(String.raw`^${N} (?:is (?:what|how many|how much)|as an?) (?:percent|percentage|%) of ${N}$`)))) {
    const [part, whole] = m[1] !== undefined && s.includes(' of ') && /^(?:what )?(?:percent|percentage|%) of/.test(s) ? [val(m[2]), val(m[1])] : m[3] !== undefined ? [val(m[3]), val(m[4])] : [val(m[1]), val(m[2])];
    const r = mul(div(part, whole), HUNDRED);
    return { kind: 'percent', input: `${fmt(part)} as a percentage of ${fmt(whole)}`, result: `${fmt(r)}%`, steps: [`${fmt(part)} ÷ ${fmt(whole)} = ${fmt(div(part, whole))}`, `× 100 = ${fmt(r)}%`] };
  }
  if ((m = s.match(new RegExp(String.raw`^(?:what is |what's )?(?:percent|percentage|%)(?:age)? (change|increase|decrease|difference|growth|drop) (?:from|between|of) ${N} (?:to|and) ${N}$`)))) {
    const a = val(m[2]); const b = val(m[3]); const r = mul(div(sub(b, a), a), HUNDRED);
    const up = cmp(r, ZERO) >= 0;
    return { kind: 'percent', input: `percent change from ${fmt(a)} to ${fmt(b)}`, result: `${fmt(r)}%${isZero(r) ? '' : up ? ' (an increase)' : ' (a decrease)'}`, steps: [`Change: ${fmt(b)} − ${fmt(a)} = ${fmt(sub(b, a))}`, `${fmt(sub(b, a))} ÷ ${fmt(a)} × 100 = ${fmt(r)}%`] };
  }
  if ((m = s.match(new RegExp(String.raw`^(increase|raise|decrease|reduce|lower) ${N} by ${N} ?%$`))) || (m = s.match(new RegExp(String.raw`^${N} (increased|decreased|reduced|raised|lowered) by ${N} ?%$`)))) {
    const verb = /^[a-z]/.test(m[1]) ? m[1] : m[2]; const a = val(/^[a-z]/.test(m[1]) ? m[2] : m[1]); const p = val(m[3]);
    const down = /decreas|reduc|lower/.test(verb); const delta = div(mul(a, p), HUNDRED); const r = down ? sub(a, delta) : add(a, delta);
    return { kind: 'percent', input: `${fmt(a)} ${down ? 'decreased' : 'increased'} by ${fmt(p)}%`, result: fmt(r), steps: [`${fmt(p)}% of ${fmt(a)} = ${fmt(delta)}`, `${fmt(a)} ${down ? '−' : '+'} ${fmt(delta)} = ${fmt(r)}`] };
  }
  if ((m = s.match(new RegExp(String.raw`^${N} ?% (?:off|discount on|discount off|discount from|off of) ${N}$`))) || (m = s.match(new RegExp(String.raw`^${N} (?:with|at|after) (?:a )?${N} ?% (?:discount|off)$`)))) {
    const first = /% (?:off|discount)/.test(s) && /^-?\d+(?:\.\d+)? ?%/.test(s); const p = val(first ? m[1] : m[2]); const a = val(first ? m[2] : m[1]);
    const off = div(mul(a, p), HUNDRED); const r = sub(a, off);
    return { kind: 'percent', input: `${fmt(p)}% off ${fmt(a)}`, result: fmt(r), steps: [`Discount: ${fmt(p)}% of ${fmt(a)} = ${fmt(off)}`, `${fmt(a)} − ${fmt(off)} = ${fmt(r)}`] };
  }
  if ((m = s.match(new RegExp(String.raw`^(?:a )?${N} ?% tip (?:on|for|of) (?:a )?${N}(?: bill| check| meal)?(?:,? split (?:(?:between|among|by|with) )?${N}(?: people| ways| friends)?|,? for ${N} people)?$`)))) {
    const p = val(m[1]); const a = val(m[2]); const tip = div(mul(a, p), HUNDRED); const total = add(a, tip); const by = m[3] || m[4];
    const steps = [`Tip: ${fmt(p)}% of ${fmt(a)} = ${fmt(tip)}`, `Total: ${fmt(a)} + ${fmt(tip)} = ${fmt(total)}`];
    if (by) { const each = div(total, val(by)); steps.push(`Each of ${by} pays ${fmt(FUNCS.round(null, each, Q(2n)))}`); return { kind: 'percent', input: `${fmt(p)}% tip on ${fmt(a)}, split ${by} ways`, result: `${fmt(FUNCS.round(null, each, Q(2n)))} each (tip ${fmt(tip)}, total ${fmt(total)})`, steps }; }
    return { kind: 'percent', input: `${fmt(p)}% tip on ${fmt(a)}`, result: `tip ${fmt(tip)}, total ${fmt(total)}`, steps };
  }
  if ((m = s.match(/^(?:is )?(\d{1,15})(?: is)?(?: a| an)? prime(?: number)?$/)) || (m = s.match(/^is (\d{1,15}) (?:a )?prime(?: number)?$/))) {
    const n = BigInt(m[1]); const yes = isPrime(n);
    let why = 'It has no divisors other than 1 and itself.';
    if (!yes && n >= 2n) { let f = 2n; while (n % f !== 0n) f++; why = `${group(String(n))} = ${f} × ${group(String(n / f))}`; } else if (!yes) why = 'Primes are whole numbers greater than 1.';
    return { kind: 'number theory', input: `is ${group(String(n))} prime`, result: yes ? `Yes, ${group(String(n))} is prime` : `No, ${group(String(n))} isn’t prime`, steps: [why] };
  }
  if ((m = s.match(/^(?:prime )?(?:factors|factorization|factorisation|prime factorization|prime factorisation|factorize|factorise|factor) (?:of )?(\d{1,15})$/))) {
    let n = BigInt(m[1]); const orig = n; const f = [];
    if (n < 2n) return null;
    for (let d = 2n; d * d <= n; d += d === 2n ? 1n : 2n) while (n % d === 0n) { f.push(d); n /= d; }
    if (n > 1n) f.push(n);
    const counts = new Map(); f.forEach((x) => counts.set(x, (counts.get(x) || 0) + 1));
    return { kind: 'number theory', input: `prime factors of ${group(String(orig))}`, result: [...counts].map(([b, e]) => (e > 1 ? `${b}^${e}` : `${b}`)).join(' × '), steps: [`${group(String(orig))} = ${f.join(' × ')}`] };
  }
  return null;
}

// ------------------------------------------------------------------ equations
function solveEquation(left, right, v) {
  const p = padd(left, pneg(right));
  const show = (x) => `${v} = ${fmt(x)}`;
  if (p.length === 1) return { result: isZero(p[0]) ? `True for every value of ${v}` : 'No solution', steps: [isZero(p[0]) ? 'Both sides are always equal.' : 'The two sides can never be equal.'] };
  if (p.length === 2) { const x = div(neg(p[0]), p[1]); return { result: show(x), steps: [`Move everything to one side: ${polyText(p, v)} = 0`, `${v} = ${fmt(neg(p[0]))} ÷ ${fmt(p[1])} = ${fmt(x)}`] }; }
  if (p.length === 3) {
    const [c, b, a] = p; const disc = sub(mul(b, b), mul(Q(4n), mul(a, c)));
    const steps = [`Standard form: ${polyText(p, v)} = 0`, `Discriminant: b² − 4ac = ${fmt(disc)}`];
    if (cmp(disc, ZERO) < 0) { const re = toF(div(neg(b), mul(Q(2n), a))); const im = Math.sqrt(-toF(disc)) / Math.abs(2 * toF(a)); return { result: `No real solutions (complex: ${v} = ${fmtFloat(re)} ± ${fmtFloat(im)}i)`, steps: [...steps, 'The discriminant is negative, so there are no real roots.'] }; }
    const root = pow(disc, Q(1n, 2n)); const two = mul(Q(2n), a);
    const x1 = div(add(neg(b), root), two); const x2 = div(sub(neg(b), root), two);
    if (cmp(x1, x2) === 0) return { result: show(x1), steps: [...steps, `One repeated root: ${v} = −b ÷ 2a = ${fmt(x1)}`] };
    const [lo, hi] = cmp(x1, x2) < 0 ? [x1, x2] : [x2, x1];
    return { result: `${show(lo)} or ${show(hi)}`, steps: [...steps, `${v} = (−b ± √${fmt(disc)}) ÷ 2a`, `${show(lo)} or ${show(hi)}`] };
  }
  const { real, complex } = polyRoots(p);
  const steps = [`Standard form: ${polyText(p, v)} = 0`];
  if (!real.length) return { result: 'No real solutions', steps: [...steps, 'Every solution is complex.'] };
  return { result: real.map(show).join(' or '), steps: [...steps, real.map(show).join(' or '), ...(complex ? [complex === 1 ? 'One more solution is complex.' : `${complex} more solutions are complex.`] : [])] };
}
// The real solutions of a polynomial of degree 3 to 6 (coefficients from the lowest): the ones that are whole numbers
// or fractions exactly, by the rational root theorem, the rest by Durand-Kerner to 12 digits. Each once, smallest first.
function polyRoots(poly) {
  let p = [...poly]; const found = []; let complex = 0;
  const at = (c, x) => c.reduceRight((s, k) => add(mul(s, x), k), ZERO);
  const divisors = (n) => { const a = n < 0n ? -n : n; const out = []; for (let i = 1n; i * i <= a && i < 3000n; i++) if (a % i === 0n) out.push(i, a / i); return out; };
  const deflate = (c, r) => { const out = []; let k = ZERO; for (let i = c.length - 1; i > 0; i--) { k = add(mul(k, r), c[i]); out.unshift(k); } return out; };
  while (p.length > 3 && p.every(isQ)) {
    if (isZero(p[0])) { found.push(ZERO); p = p.slice(1); continue; }
    const l = p.reduce((s, c) => (s * c.d) / gcdB(s, c.d), 1n); const whole = p.map((c) => (c.n * l) / c.d);
    const tops = divisors(whole[0]); const bottoms = divisors(whole.at(-1));
    if (tops.length * bottoms.length > 4000) break;
    let r = null;
    search: for (const b of bottoms) for (const t of tops) for (const x of [Q(t, b), Q(-t, b)]) if (isZero(at(p, x))) { r = x; break search; }
    if (!r) break;
    found.push(r); p = deflate(p, r);
  }
  if (p.length === 3) {
    const [c, b, a] = p; const disc = sub(mul(b, b), mul(Q(4n), mul(a, c)));
    if (cmp(disc, ZERO) < 0) complex += 2;
    else { const root = pow(disc, Q(1n, 2n)); const two = mul(Q(2n), a); found.push(div(add(neg(b), root), two), div(sub(neg(b), root), two)); }
  } else if (p.length > 3) {
    const n = p.length - 1; const c = p.map((x) => toF(x) / toF(p[n]));
    const big = 1 + Math.max(...c.slice(0, -1).map(Math.abs));
    let z = Array.from({ length: n }, (_, i) => [big * 0.7 * Math.cos((2 * Math.PI * i) / n + 0.4), big * 0.7 * Math.sin((2 * Math.PI * i) / n + 0.4)]);
    const times = ([a, b], [x, y]) => [a * x - b * y, a * y + b * x];
    for (let round = 0; round < 800; round++) {
      let moved = 0;
      z = z.map((x, i) => {
        let f = [0, 0]; for (let k = n; k >= 0; k--) { f = times(f, x); f[0] += c[k]; }
        let d = [1, 0]; z.forEach((y, j) => { if (j !== i) d = times(d, [x[0] - y[0], x[1] - y[1]]); });
        const m = d[0] * d[0] + d[1] * d[1] || 1e-300; const step = [(f[0] * d[0] + f[1] * d[1]) / m, (f[1] * d[0] - f[0] * d[1]) / m];
        moved = Math.max(moved, Math.abs(step[0]) + Math.abs(step[1])); return [x[0] - step[0], x[1] - step[1]];
      });
      if (moved < 1e-14 * big) break;
    }
    for (const [re, im] of z) if (Math.abs(im) < 1e-7 * Math.max(1, Math.abs(re))) found.push(clean(Number(re.toPrecision(12)))); else complex++;
  }
  const real = found.sort(cmp).filter((x, i, all) => !i || Math.abs(toF(x) - toF(all[i - 1])) > 1e-6 * Math.max(1, Math.abs(toF(x))));
  return { real, complex };
}
// An equation with the unknown where no formula reaches it ("2^x = 8", "sqrt(x) + 1 = 5", "1/x = 4"): the places
// between -1,000,000 and 1,000,000 where the two sides cross, closed in on by halving.
function solveNumerically(expr, v, ctx) {
  const f = (x) => { try { const { left, right } = parse(expr, { degrees: ctx.degrees, values: { [v]: x } }); return toF(sub(left[0], right[0])); } catch { return NaN; } };
  const grid = [0]; for (let k = -3; k < 6; k += 1 / 12) grid.push(10 ** k, -(10 ** k)); for (let k = 1; k <= 60; k++) grid.push(k / 2, -k / 2);
  const xs = [...new Set(grid)].sort((a, b) => a - b); const out = [];
  const keep = (x) => { const near = Math.round(x * 1e6) / 1e6; const r = Math.abs(x - near) < 1e-9 && Math.abs(f(near)) < 1e-9 ? near : Number(x.toPrecision(12)); if (!out.some((y) => Math.abs(y - r) < 1e-6 * Math.max(1, Math.abs(r)))) out.push(r); };
  let px = null; let py = NaN;
  for (const x of xs) {
    const y = f(x);
    if (y === 0) keep(x);
    else if (Number.isFinite(py) && Number.isFinite(y) && py !== 0 && Math.sign(y) !== Math.sign(py)) {
      let a = px; let b = x; let fa = py;
      for (let i = 0; i < 200 && b - a > 1e-15 * Math.max(1, Math.abs(a)); i++) { const m = (a + b) / 2; const fm = f(m); if (!Number.isFinite(fm)) { a = NaN; break; } if (fm === 0) { a = m; b = m; break; } if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m; }
      const r = (a + b) / 2;
      if (Number.isFinite(r) && Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(py), Math.abs(y))) keep(r); // (a jump, like 1/x at 0, is no solution)
    }
    px = x; py = y;
  }
  if (!out.length || out.length > 6) return null;
  const line = out.sort((a, b) => a - b).map((x) => `${v} = ${fmtFloat(x)}`).join(' or ');
  return { result: line, steps: ['Looked for where both sides are equal, between −1,000,000 and 1,000,000.', line] };
}
// Two or three linear equations with as many unknowns: "x + y = 10, x - y = 2".
function solveSystem(text) {
  const parts = text.replace(/^(?:system(?: of equations)?|equations?)[: ]+/, '').replace(/\s+for [a-z](?:\s*(?:,|and)\s*[a-z])*$/, '').split(/\s*(?:,\s*and|,|&|\band\b)\s*/).filter(Boolean);
  if (parts.length < 2 || parts.length > 3 || !parts.every((p) => (p.match(/=/g) || []).length === 1 && !/[<>!]/.test(p))) return null;
  const list = parts.map(wordsToSymbols);
  const names = [...new Set(list.join(' ').match(/(?<![a-z_])[a-z](?![a-z_(])/g) || [])].sort();
  if (names.length !== parts.length) return null;
  const at = (expr, xs) => { const { left, right } = parse(expr, { values: Object.fromEntries(names.map((n, i) => [n, Q(BigInt(xs[i]))])) }); return sub(left[0], right[0]); };
  const none = names.map(() => 0);
  let rows;
  try {
    rows = list.map((e) => {
      const c = at(e, none); const k = names.map((_, i) => sub(at(e, none.map((z, j) => (i === j ? 1 : 0))), c));
      for (const probe of [[1, 1, 1], [2, 3, 5], [-4, 7, 2]]) if (cmp(at(e, probe), k.reduce((s, x, i) => add(s, mul(x, Q(BigInt(probe[i])))), c)) !== 0) throw new Error('not linear');
      return [...k, neg(c)];
    });
  } catch { return null; }
  const n = names.length; let rank = 0;
  for (let col = 0; col < n; col++) {
    const at0 = rows.findIndex((r, i) => i >= rank && !isZero(r[col])); if (at0 < 0) continue;
    [rows[rank], rows[at0]] = [rows[at0], rows[rank]];
    const lead = rows[rank][col]; rows[rank] = rows[rank].map((x) => div(x, lead));
    rows = rows.map((r, i) => (i === rank ? r : r.map((x, j) => sub(x, mul(r[col], rows[rank][j])))));
    rank++;
  }
  const input = list.map(pretty).join(', ');
  if (rank < n) return { kind: 'equation', input, result: rows.some((r) => r.slice(0, n).every(isZero) && !isZero(r[n])) ? 'No solution' : 'Endless solutions', steps: ['The equations don’t pin down one answer for each unknown.'] };
  const answers = names.map((v, i) => `${v} = ${fmt(rows[i][n])}`).join(', ');
  return { kind: 'equation', input, result: answers, steps: [`${n} equations, ${n} unknowns: one unknown is taken out at a time.`, answers] };
}
function polyText(p, v) {
  const parts = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i]; if (isZero(c)) continue;
    const mag = cmp(c, ZERO) < 0 ? neg(c) : c; const one = cmp(mag, ONE) === 0 && i > 0;
    parts.push(`${cmp(c, ZERO) < 0 ? (parts.length ? '− ' : '−') : parts.length ? '+ ' : ''}${one ? '' : fmt(mag)}${i > 0 ? v : ''}${i > 1 ? `^${i}` : ''}`);
  }
  return parts.join(' ') || '0';
}

// ------------------------------------------------------------------ public API
const pretty = (e) => e.replace(/\*/g, '×').replace(/\//g, '÷').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim();
// Solve one question or expression. Returns { ok, kind, input, result, steps } or { ok: false, error }.
export function calculate(question) {
  const raw = String(question || '').trim();
  if (!raw || raw.length > 400) return { ok: false, error: 'Give one expression or one short math question.' };
  try {
    const whole = normalize(raw).replace(/(?:[?.]|(?<![\d)])!)+$/, '').trim();
    const norm = strip(whole).replace(/^(?:value of )?[a-z] (?:if|when|given(?: that)?|where)\s+(?=[^=]*=)|^for [a-z]\s*(?:[:,]|in\b)\s*(?=[^=]*=)/, ''); // "what is x if 2x + 3 = 11", "solve for y: 3y = 9"
    const base = convertBase(raw.replace(/[?.!]+$/, ''));
    if (base) return { ok: true, ...base };
    const conv = convert(whole) || convert(norm);
    if (conv) return conv.error ? { ok: false, error: conv.error } : { ok: true, ...conv };
    const sp = special(norm);
    if (sp) return { ok: true, ...sp };
    const sys = /=.*=/.test(norm) ? solveSystem(norm) : null;
    if (sys) return { ok: true, ...sys };
    let expr = wordsToSymbols(norm).replace(/^(?:for|of|is|x where|where)\s+/, '').replace(/^solve\s+/, '').replace(/\s+for [a-z]$/, '');
    if (!/\d|pi\b|\be\b/.test(expr)) return { ok: false, error: 'I couldn’t find any math in that.' };
    const ctx = { degrees: /\bdeg(ree)?s?\b|°/.test(raw.toLowerCase()) || !/\brad(ian)?s?\b|pi|π/.test(raw.toLowerCase()), allowVar: /[=<>]/.test(expr) || /\bsolve\b/.test(raw.toLowerCase()) };
    // In an equation a lone "e" is the unknown, not Euler's number.
    if (ctx.allowVar && !/[<>](?!=)/.test(expr) && /(^|[^a-z])e([^a-z]|$)/.test(expr) && !/(^|[^a-z])[a-df-z]([^a-z]|$)/.test(expr.replace(/\b(?:sqrt|cbrt|root|abs|sin|cos|tan|asin|acos|atan|ln|log|exp|mod|pi|min|max)\b/g, ''))) ctx.variable = 'e';
    let parsed; let around = '';
    try { parsed = parse(expr, ctx); } catch (err) {
      // The unknown is in an exponent, a root or a divisor: no formula, so it is looked for.
      const names = ctx.allowVar && (expr.match(/=/g) || []).length === 1 && !/[<>!]/.test(expr) ? [...new Set(expr.match(/(?<![a-z_])[a-z](?![a-z_(])/g) || [])].filter((x) => x !== 'e' || ctx.variable === 'e') : [];
      if (names.length === 1 && !/\b(?:a|arc)?(?:sin|cos|tan)\b|\b(?:sec|csc|cot)\b/.test(expr)) { const r = solveNumerically(expr, names[0], ctx); if (r) return { ok: true, kind: 'equation', input: pretty(expr), ...r }; }
      // A bare expression inside a sentence the rules above could not read ("wat is 17 * 23").
      const cores = (norm.match(/[-(]?\d[\d\s.+\-*/^%!()]*[\d)!%]/g) || []).filter((c) => /[-+*/^%!]/.test(c.slice(1))).sort((a, b) => b.length - a.length);
      const rest = cores[0] ? norm.replace(cores[0], ' ') : '';
      if (!cores[0] || /\d/.test(rest) || MATH_WORDS.test(rest)) throw err;
      around = rest.replace(/\s+/g, ' ').trim();
      expr = cores[0].trim(); ctx.variable = undefined; ctx.allowVar = false;
      try { parsed = parse(expr, ctx); } catch { throw err; } // (what was wrong with the whole of it says more: "(-3)!")
    }
    const { left, rel, right } = parsed;
    const trigNote = ctx.trig ? [ctx.degrees ? 'Angles are in degrees.' : 'Angles are in radians.'] : [];
    if (ctx.variable) {
      if (rel !== '=') return { ok: false, error: rel ? 'I can solve equations, not inequalities with an unknown.' : `That still has the unknown “${ctx.variable}” in it. Give an equation to solve, like 2${ctx.variable} + 3 = 11.` };
      const r = solveEquation(left, right, ctx.variable);
      return { ok: true, kind: 'equation', input: pretty(expr), ...r };
    }
    const a = left[0];
    if (rel) {
      const b = right[0]; const c = cmp(a, b);
      const yes = { '=': c === 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0, '!=': c !== 0 }[rel];
      return { ok: true, kind: 'comparison', input: pretty(expr), result: yes ? 'True' : 'False', check: { yes, rel, left: fmt(a), right: fmt(b) }, steps: [`Left side = ${fmt(a)}`, `Right side = ${fmt(b)}`] };
    }
    const result = left.pct ? `${fmt(mul(a, HUNDRED))}%` : fmt(a);
    return { ok: true, kind: 'arithmetic', input: pretty(expr), result, exact: isQ(a), ...(around ? { around } : {}), steps: [...trigNote, `${pretty(expr)} = ${result}`] };
  } catch (e) {
    return { ok: false, error: e instanceof RangeError ? 'That number is too large to work out.' : e.message };
  }
}

// ---- should the harness work a message out by itself, before the model answers?
const PURE = /^[\s\d.,+\-*/^%!()=<>×÷−–√π²³x:]+$/i;
const MATH_WORDS = /\b(calculate|calc|compute|evaluate|solve|simplify|convert|plus|minus|times|multiplied by|divided by|squared|cubed|square root|cube root|sqrt|factorial|percent|percentage|per cent|to the power|raised to|modulo|mod|remainder|average of|mean of|median of|sum of|product of|difference between|gcd|lcm|prime|how many .{1,24} (in|per) |tip on|% off|% of|choose)\b|[\d)]\s*[-+*/^×÷]\s*[\d(]|\d\s*%/i;
const NOT_MATH = /```|https?:\/\/|\b\d{4}-\d{2}-\d{2}\b|\bv?\d+\.\d+\.\d+\b|\b\d{1,2}:\d{2}\b|\b\d+\s*(?:-|–|to)\s*\d+\s+(?:questions?|days?|sentences?|words?|items?|ideas?|people|minutes?|hours?|pages?|paragraphs?|examples?|things?|years?|weeks?|months?|points?|slides?|lines?|steps?|players?)\b|\b(?:give|list|write|name|make|create|generate|suggest|tell|show|recommend|draft|build|design|summari[sz]e|explain|translate|plan|roll|flip)\b[^.?!]{0,40}/i;
// A number range is not a sum: "numbers 1-12", "pages 3-5", "ages 18-25", "1-12 months", "a scale of 1-10", or an
// en dash, "1–12" (a range wherever it is). A hyphen with no spaces is a minus only when nothing but math is next to
// it: "12-1", "what is 12-1", "= 12-1", "(5-3)*2", "100-37 minus 5". Ranges are written "1 to 12" before a message is
// read as math, so they are never worked out ("store months as numbers 1-12" was given "1-12 = -11"). A run like
// "10-2-3" or a date is left as it is.
const RANGE = /(?<![\w.,]|\d[-–\u2014])(\d+(?:\.\d+)?)([-–\u2014])(\d+(?:\.\d+)?)(?![\d_]|[.,]\d|[-–\u2014]\d)/g;
const MATH_BEFORE = new Set(['is', 'are', 'was', 'were', 'be', 'whats', "what's", 'calculate', 'calc', 'compute', 'evaluate', 'solve', 'simplify', 'out', 'find', 'determine', 'much', 'equals', 'equal', 'plus', 'minus', 'times']);
const MATH_AFTER = new Set(['is', 'are', 'was', 'equals', 'equal', 'plus', 'minus', 'times', 'divided', 'multiplied', 'over', 'mod', 'modulo', 'squared', 'cubed', 'and', 'then', 'please', 'pls', 'thanks', 'exactly', 'again']);
// The other ways a message asks for a sum: "what is 236x231 equals", "sin(30)", "what is 5!", "x^2 = 9", "255 in binary".
const MATH_SHAPES = new RegExp([
  String.raw`\b(?:a|arc)?(?:sin|cos|tan)h?\b\s*(?:\(|of\s+|\^)?\s*-?\d|\b(?:sec|csc|cot|ln|log|log2|log10|exp|abs|cbrt|hypot|stdevp?|varp?|median|round|floor|ceil|trunc)\s*\(`,
  String.raw`\b(?:ln|log)\s+(?:of\s+|base\s+)?\d|\blog(?:arithm)? (?:of|base)\b`,
  String.raw`\b(?:what(?:'s| is)|whats|calculate)\s+\d+!|\b(?:e|pi)\s*[-+*/^]\s*-?\d|\b\d+(?:st|nd|rd|th) (?:fibonacci|prime)\b|\bfib(?:onacci)?(?: number)? ?\(?\d`,
  String.raw`\b(?:to|in|into|as) (?:binary|octal|decimal|hexadecimal|hex|base[- ]?\d+)\b|\b(?:binary|octal|decimal|hexadecimal|hex) (?:of|for)\b|\b0x[\da-f]+\b|\b0b[01]+\b`,
  String.raw`\b(?:standard deviation|std ?dev|variance|mode|range|hypotenuse) (?:of|for)\b`,
  String.raw`\d\s*(?:degrees?|deg|radians?|rad|gradians?|turns?)\s+(?:to|in|into|as)\s`,
  String.raw`(?<![a-z\d.])\d*[a-z](?![a-z])\s*(?:\^\s*\d+|[²³])?\s*[-+*/=][^=]*=?|=\s*[^=]*(?<![a-z])\d*[a-z](?![a-z])`, // an unknown and "=" (checked below)
].map((x) => `(?:${x})`).join('|'), 'i');
const TIMES = /(?<![\w.])\d[\d.,]*(?:\s*x\s*\d[\d.,]*)+(?![\w^])/gi; // 236x231, 3 x 4 x 5
// "1920x1080" is a screen and "a 512x512 icon" a size, not a sum, unless the message asks what it equals.
const SCREENS = /^(?:640x(?:360|480)|800x600|854x480|1024x768|1080x1920|1280x(?:720|800|960|1024)|1360x768|1366x768|1440x900|1536x864|1600x(?:900|1200)|1680x1050|1920x(?:1080|1200)|2048x(?:1080|1536)|2160x3840|2560x(?:1080|1440|1600)|2880x1800|3440x1440|3840x(?:1600|2160)|4096x2160|5120x(?:1440|2160|2880)|7680x4320|(\d+)x\1)$/;
const SIZED = /\b(?:px|pixels?|screens?|resolutions?|monitors?|displays?|images?|pictures?|photos?|wallpapers?|videos?|icons?|logos?|banners?|windows?|canvas|sizes?|sized|ratios?|grids?|matri(?:x|ces)|tiles?|boards?|sheets?|frames?|posters?|rubik'?s?|cubes?)\b/i;
const EQUALS = /\bequals?\b|=|\btimes\b|\bmultipl/i;
export function timesAsked(text) {
  const t = String(text || ''); const all = t.match(TIMES) || [];
  if (!all.length || SIZED.test(t)) return false;
  if (EQUALS.test(t)) return true;
  return /\b(?:what(?:'s|’s| is| does)|whats|wats?|how much|calculate|calc|compute|solve|work out|result of|answer (?:of|to|for))\b/i.test(t) && !all.every((x) => SCREENS.test(x.replace(/[\s,]/g, '').toLowerCase()));
}
const isSize = (expr, text) => /^\d{3,5}\s*x\s*\d{3,5}$/i.test(expr) && !timesAsked(text);
function maskRanges(text) {
  return String(text).replace(RANGE, (m, a, dash, b, at, s) => {
    if (dash !== '-') return `${a} to ${b}`;
    const before = /(\p{L}[\p{L}'’]*)[\s(:,"'“‘[]*$/u.exec(s.slice(0, at)); // the word just before it
    const after = /^[\s)"'”’\]]*(\p{L}[\p{L}'’]+)/u.exec(s.slice(at + m.length)); // the word just after ("1-12mm" too, not "3-5x")
    const plain = (w, math) => !!w && !math.has(w[1].toLowerCase().replace(/’/g, "'"));
    return plain(before, MATH_BEFORE) || plain(after, MATH_AFTER) ? `${a} to ${b}` : m;
  });
}
export function mathIntent(text) {
  const t = String(text || '').trim();
  if (!t || t.length > 300 || !/\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred|thousand|million|half|pi)\b/i.test(t)) return 'none';
  const m = maskRanges(t);
  if (PURE.test(m) && /[\d)]\s*[-+*/^×÷−–x:%!]|√|²|³/.test(m) && !/^\s*[\d\s().+-]{7,}$/.test(m)) return 'math'; // (not a phone number)
  if (NOT_MATH.test(m)) return 'none';
  if (MATH_WORDS.test(m) || timesAsked(m)) return 'math';
  const shape = MATH_SHAPES.exec(m);
  return shape && (/^(?:e|pi)\s*[-+*/^]/i.test(shape[0]) || !/^[^a-z]*\d*[a-z](?![a-z])|^=/i.test(shape[0]) || /=/.test(m)) ? 'math' : 'none';
}
// One sentence as the calculator reads it: in English, with English numbers. { q, lang, unsure }, q '' when it is more
// than a sum. lang is the language the sentence is written in (the app's when it has no words: "1.500 + 2.000").
function inEnglish(p, app) {
  if (!/\d/.test(p) || p.length > 300) return { q: p, lang: app, unsure: [] }; // ("five plus six")
  const lang = mathLang(p, app);
  const { text, unsure, style } = readNumbers(p, { lang, app });
  if (lang === 'en') {
    const q = style.comma || style.mixed ? text : p;
    if (q.length < 60 && /\p{L}/u.test(q)) { const c = convert(normalize(q).replace(/\s*[?.!]+$/, '')); if (c && !c.error && /^how many /.test(normalize(q))) return { q, lang, unsure }; if (c && !c.error) return { q: `convert ${normalize(q).replace(/^(?:convert|change|turn) /, '').replace(/\s*[?.!]+$/, '')}`, lang, unsure }; } // "5 km to miles"
    return { q, lang, unsure };
  }
  if (/```|https?:\/\//.test(p)) return { q: '', lang, unsure };
  return { q: mathInEnglish(text, lang), lang, unsure };
}
// Every math question in a message (it may hold more than one sentence), worked out. Each result says in `lang` which
// language it was asked in, and in `unsure` which numbers could have been read another way.
// ("[Loop loop-mydecorw-pcrq · run 2/20] say hi" is the head of a loop's message, no sum. With a name without digits it was answered "2÷20 = 0.1",
// and the loop never did its work: one loop in fifteen, 2027-01-02.)
const LOOP_HEAD = /^\s*\[Loop [\w.-]+ · run \d+\/\d+\]\s*/;
export function solveAll(text, { app = numberLang() } = {}) {
  const out = [];
  for (const part of String(text || '').replace(LOOP_HEAD, '').split(/(?<=[?!])\s+|(?<=[？！。])\s*|\n+|(?<=[a-z\d)])\.\s+(?=[A-Z])|;\s+|\b(?:and also|also|and then|then)\b[,:]?\s+/i)) {
    if (out.length >= 4) break;
    const p = (part || '').trim();
    if (!p) continue;
    const { q, lang, unsure } = inEnglish(p, app);
    if (!q || mathIntent(q) !== 'math') continue;
    const r = calculate(maskRanges(q));
    if (r.ok && r.kind === 'arithmetic' && r.input.replace(/\s/g, '') === r.result.replace(/,/g, '')) continue; // a number on its own ("with 11% tax on top" → "11% = 11%") is no sum
    if (r.ok && r.kind === 'equation' && r.input.replace(/\s/g, '') === r.result.replace(/[\s,]/g, '')) continue; // ("x = 5" is said, not asked)
    // Another question beside the sum ("what is 2+2 and who is the president?"): only the sum is answered here.
    const { around = '', ...found } = r;
    const only = r.ok && (/\b(?:and|also|then|but)\b\s+\S/.test(around) || around.length > 40) ? /[-(]?\d[\d\s.,+\-*/^%!()x×÷−–]*[\d)!%]/.exec(p)?.[0].trim() : '';
    if (r.ok) out.push({ question: only || p, lang, ...found, ...(unsure.length ? { unsure } : {}) });
  }
  return out;
}
// "Read as: 1.500 → 1.5" under an answer whose numbers could have meant something else ('' when none could). In English
// for the app's dictionary; the numbers are written the reader's way, without thousands marks.
export function readAsNote(solved, lang = numberLang()) {
  const list = solved.flatMap((r) => r.unsure || []);
  return list.length ? `Read as: ${list.map((u) => `${u.raw} → ${commaDecimal(lang) ? u.value.replace('.', ',') : u.value}`).join('; ')}` : '';
}
// ---- the calculator working in the background, for every AI (Big Brain, public/plugins/bigbrain.js)
// The user asked (2026-11-27) that any AI use the calculator by itself, unseen, on a math question, so it answers
// faster and right: the results go into the hidden note next to the message (no tool call, no thinking pass needed),
// and the sums a reply writes are checked afterwards.
const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const ANYNUM = String.raw`(?:\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)`; // in any language's style
const OP = String.raw`(?:\*\*|[-+*/^×÷·⋅x]|\\times|\\cdot|\\div)`;
const EXPR = String.raw`[(\s]*${NUM}(?:[\s)]*${OP}[\s(]*${NUM})+[)\s]*`;
const ANYEXPR = EXPR.split(NUM).join(ANYNUM);
const toCalc = (e) => e.replace(/\\times|\\cdot|[·⋅x×]/g, '*').replace(/\\div|÷/g, '/').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ').trim();
const balanced = (e) => { let d = 0; for (const c of e) { d += c === '(' ? 1 : c === ')' ? -1 : 0; if (d < 0) return false; } return d === 0; };
const unwrap = (e) => { let s = e.trim(); while (!balanced(s) && /^[(]/.test(s)) s = s.slice(1).trim(); while (!balanced(s) && /[)]$/.test(s)) s = s.slice(0, -1).trim(); return balanced(s) ? s : s.replace(/[()]/g, ''); };
// Arithmetic written inside a sentence ("is 1425 x 5 more than 7000?", "15% of 240 and why?"), worked out.
// A dash or slash with no spaces is a date, a range or a fraction of a name ("2026-11-27", "5-10 minutes", "11/27"),
// so those count only with spaces around them; "1920x1080" is a screen size.
export function findExpressions(text, { app = numberLang() } = {}) {
  let t = String(text || '');
  if (!/\d/.test(t) || t.length > 2000 || /```/.test(t)) return [];
  const lang = mathLang(t, app);
  const read = readNumbers(t, { lang, app });
  if (lang !== 'en' || read.style.comma || read.style.mixed) t = percentOfInEnglish(read.text, lang);
  const out = []; const seen = new Set();
  const add = (input, r) => { if (r.ok && !seen.has(r.input) && out.length < 6) { seen.add(r.input); out.push({ question: input, lang, ...r }); } };
  for (const m of t.matchAll(new RegExp(`(?<![\\w.,^/:-])${EXPR}(?![\\w.%^]|,\\d|\\.\\d)`, 'g'))) {
    const raw = unwrap(m[0]);
    const ops = raw.replace(/\d[\d,.]*/g, ' ').match(/\*\*|\\times|\\cdot|\\div|[-+*/^×÷·⋅x]/g) || [];
    if (!ops.length) continue;
    if (ops.every((o) => o === '-' || o === '/') && !/\s[-/]\s/.test(raw)) continue; // 2026-11-27, 5-10, 11/27
    if (isSize(raw, t)) continue; // 1920x1080
    add(raw, calculate(toCalc(raw)));
  }
  for (const m of t.matchAll(new RegExp(`(?<![\\w.])(${NUM})\\s?%\\s+(?:of|off)\\s+[$€£]?(${NUM})(?![\\w.])`, 'gi'))) add(m[0], calculate(m[0]));
  return out;
}
// The number a result stands for: "7,125" → 7125, "10/3 (about 3.33333333333)" → 3.333…; NaN when it isn't one.
export function resultValue(result) {
  const s = String(result || '').trim();
  let m = /^(-?[\d,]+(?:\.\d+)?)(%?)$/.exec(s);
  if (m) return Number(m[1].replace(/,/g, '')) / (m[2] ? 100 : 1);
  m = /^(-?[\d,]+)\/([\d,]+)\b/.exec(s);
  if (m) return Number(m[1].replace(/,/g, '')) / Number(m[2].replace(/,/g, ''));
  return NaN;
}
// The sums a reply wrote out ("1425 × 5 = 7125", "$1425 \times 5 = 7125$"), checked: the ones that are wrong, with the
// right result. Code is skipped (3 / 2 = 1 is right in some languages), and a rounded result is fine ("10 / 3 = 3.33").
// A reply can write its numbers in any language's way, so a sum is only wrong when it is wrong however it is read
// ("2.500 + 500 = 3.000" is right in Indonesian).
export function wrongArithmetic(reply, { app = numberLang() } = {}) {
  const t = String(reply || '').replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');
  const bad = [];
  for (const m of t.matchAll(new RegExp(`(?<![\\w.,^_{}\\\\/:-])(${ANYEXPR})=\\s*(-?${ANYNUM})(?![\\w^/]|[.,]\\d|\\s*(?:${OP})\\s*\\d)`, 'g'))) {
    const percent = /^\s?%/.test(t.slice(m.index + m[0].length)); const checked = ['en', 'id'].map((lang) => checkSum(readNumbers(m[1], { lang, app: lang }).text, m[2], lang, percent));
    if (!checked.some(Boolean) || checked.some((c) => c?.ok)) continue; // not a sum, or right when read one of the ways
    const c = checked[commaDecimal(app) ? 1 : 0] || checked.find(Boolean);
    if (bad.length < 4) bad.push({ input: writeNumbers(c.input, app), result: writeNumbers(c.result, app), said: percent ? `${m[2]}%` : m[2] });
  }
  return bad;
}
// One written sum, its numbers read one way: { ok, input, result }, or null when it is not a sum that can be checked. percent: a % stands behind
// the answer. ("1 / 36 = 2.78%" and "45 / 60 = 75%" are right, and were corrected to 0.0277 and 0.75; "6+6 = 2.78%" is the chance of it, no sum.)
function checkSum(expr, answer, lang, percent = false) {
  const left = unwrap(expr);
    if (SCREENS.test(left.replace(/[\s,]/g, ''))) return null; // ("1920x1080 = 16:9")
    const ops = left.replace(/\d[\d,.]*/g, ' ').match(/\*\*|\\times|\\cdot|\\div|[-+*/^×÷·⋅x]/g) || [];
    if (!ops.length || (ops.every((o) => o === '-' || o === '/') && !/\s[-/]\s/.test(left))) return null;
    const r = calculate(toCalc(left));
    const want = resultValue(r.ok ? r.result : '');
    const plain = readNumbers(answer.replace(/^-/, ''), { lang, app: lang }).text; // "3,500" → 3500 in English, 3.500 in Indonesian
    const said = (answer.startsWith('-') ? -1 : 1) * Number(plain);
    if (!Number.isFinite(want) || !Number.isFinite(said)) return null;
    const places = (plain.split('.')[1] || '').length;
    const near = (v) => Math.abs(said - v) <= (places ? 10 ** -places : Number.isInteger(v) ? 0 : 1) + Math.abs(v) * 1e-9; // rounded or cut off at the last digit shown
    if (!percent || near(want)) return { ok: near(want), input: r.input, result: r.result };
    if (!near(want * 100) && Math.abs(want) > 1 && !ops.some((o) => /[/÷]|div/.test(o))) return null;
    return { ok: near(want * 100), input: r.input, result: `${Number((Math.abs(want) > 1 ? want : want * 100).toPrecision(6))}%` };
}
// Is a number in the text this one, however it is written ("3.500", "3,500" and "3500" are all 3500)?
export const saysNumber = (raw, want, near = 1e-9) => numberReadings(raw).some((v) => Math.abs(v - want) <= near);
export const formatCalc = (r) => (r.ok ? `${r.input} = ${r.result}${r.steps?.length > 1 ? `\nHow It Was Worked Out:\n${r.steps.map((s) => `- ${s}`).join('\n')}` : ''}` : `Could not calculate: ${r.error}`);
// Several sums in one call: one per line (or with ";" between them), or a list.
export function calculateEach(input) {
  const list = (Array.isArray(input) ? input : String(input ?? '').split(/\n+|;\s*/)).map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 12);
  return (list.length ? list : ['']).map((q) => ({ question: q, ...calculate(q) }));
}
export const CALC_TOOL_DESCRIPTION = 'Smart Calculator: exact math. Use it for ANY arithmetic, percentages, powers, roots, logs, trigonometry, factorials, unit and number-base conversions, averages and standard deviation, primes or solving equations (also two or three at once, with a comma between), instead of working numbers out in your head or searching the web. Give an expression or short question in ENGLISH with digits (translate other languages first; a point for decimals, no thousands marks), several at once on separate lines, e.g. "17 * 23", "15% of 240", "sqrt(2)^3", "2x + 3 = 11", "convert 5 miles to km", "percent change from 80 to 100", "255 in binary", "x + y = 10, x - y = 2".';
// What a failed sum tells the model: the web is for a method it lacks, not for the sum itself.
export const CALC_FAILED = 'Write it another way (digits and + - * / ^, one expression a line) and call calculate again. Only if the calculator can’t do this kind of math at all, look the formula or method up with web_search, then calculate with the numbers.';
// A web search that is only a sum the calculator can do ("236x231 equals"), or null. The search tool answers with it
// instead of going online, for every model (asked for on 2026-12-22: small ones search for a sum all the same).
export function sumInSearch(query) {
  const q = String(query || '').trim(); if (!/\d/.test(q) || q.length > 200 || /\b(?:19|20)\d\d\b.*\b(?:news|release|price)/i.test(q)) return null;
  const solved = solveAll(q); if (!solved.length) return null;
  const rest = solved.reduce((t, r) => t.replace(r.question, ' '), q).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return rest.length <= 12 ? solved : null;
}
export const sumInSearchText = (solved) => `Not searched: this is a sum, so Comedy Harness worked it out exactly with its calculator.\n${solved.map((r) => `${r.input} = ${r.result}`).join('\n')}\n(Answer with this result. Use calculate for sums, never web_search.)`;
// The rule that goes with it: a sum is never a web search (asked for on 2026-12-16). The lean one is for local models.
export const CALC_RULE = 'Numbers to work out (a total, tax, a discount, a tip, a percentage, a unit): use calculate, with several sums in one call, and never search the web for a sum. Search only for a number you are missing, like a price or today\'s exchange rate, or for a formula calculate can\'t do, then calculate with it.';
export const CALC_RULE_LEAN = '- A sum you are not sure of (total, tax, discount, percent, units)? Call calculate, never web_search. Search only for a number you are missing, like a price.';
