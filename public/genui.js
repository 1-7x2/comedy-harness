// Interactive replies: any model can put a ```ui block in a message, a small JSON description of what to show (cards,
// tabs, columns, a ranking with pictures, a table to sort, sliders that drive live numbers, choices and forms that
// answer back), and Comedy Harness draws it in its own look. No tool call is needed, so every model can use it, and
// nothing a model writes ever runs: there is no HTML and no script in a block, only the parts below, and the live
// numbers go through the small formula reader here.
//   readUi(text)        the block's parts, from JSON as models write it (comments, trailing commas, single quotes, other
//                       names for the same part); partial: true reads one that is still being written.
//   uiHtml(parts, …)    the HTML, with the places that change when a control is moved (live, when).
//   uiMarkdown(parts)   the same content as plain Markdown: the terminal, copying, Word and PDF, IDEs.
// Pure: no page and no server. The page's half (clicks, typing, what was picked) is public/genuiview.js.

export const UI_FENCE = /^(?:ui|genui|gen-ui|comedy-ui|ui-json|uijson)$/i;
// "```ui" and what models make of it ("```json ui").
export const isUiFence = (info) => { const w = String(info || '').trim().toLowerCase().split(/[\s,:]+/); return UI_FENCE.test(w[0] || '') || (/^json5?$/.test(w[0] || '') && UI_FENCE.test(w[1] || '')); };

const MAX = { depth: 7, nodes: 400, items: 100, rows: 500, text: 8000 };

// ------------------------------------------------------------------ reading JSON the way models write it
// Strict JSON first. Else: // and /* */ comments, trailing or missing commas, 'single' or “curly” quotes, names without
// quotes, True/False/None, line breaks inside text. partial: the end of the text closes whatever is still open.
export function looseJson(src, { partial = false } = {}) {
  const s = String(src ?? '');
  try { return JSON.parse(s); } catch { /* read it by hand */ }
  let i = 0;
  const CUT = {}; // the end came in the middle of a name: nothing to keep
  const fail = (why) => { throw new Error(`${why} at ${i}`); };
  const skip = () => {
    for (;;) {
      while (i < s.length && /\s/.test(s[i])) i++;
      if (s.startsWith('//', i)) { while (i < s.length && s[i] !== '\n') i++; } else if (s.startsWith('/*', i)) { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 2; } else return;
    }
  };
  const ENDS = { '"': '"', "'": "'", '“': '”', '`': '`' };
  function text() {
    const open = s[i++]; const end = ENDS[open]; let out = '';
    while (i < s.length) {
      const c = s[i++];
      if (c === end) return out;
      if (c !== '\\') { out += c; continue; }
      const e = s[i++];
      if (e === undefined) break;
      if (e === 'u') { const h = s.slice(i, i + 4); if (/^[0-9a-f]{4}$/i.test(h)) { out += String.fromCharCode(parseInt(h, 16)); i += 4; } } else out += { n: '\n', t: '\t', r: '', b: '', f: '' }[e] ?? e;
    }
    if (!partial) fail('text without its closing quote');
    return out;
  }
  function value(depth = 0) {
    if (depth > 40) fail('too deep');
    skip();
    if (i >= s.length) { if (partial) return undefined; fail('something is missing'); }
    const c = s[i];
    if (c === '{') {
      i++; const o = {};
      for (;;) {
        skip();
        if (i >= s.length) { if (partial) return o; fail('} is missing'); }
        if (s[i] === '}') { i++; return o; }
        if (s[i] === ',' || s[i] === ';') { i++; continue; }
        const at = i; let k;
        if (ENDS[s[i]]) { k = text(); if (i >= s.length) return partial ? o : fail('a name without a value'); } else { const m = /^[\p{L}_$][\p{L}\p{N}_$-]*/u.exec(s.slice(i, i + 80)); if (!m) fail('a name was expected'); k = m[0]; i += k.length; }
        skip();
        if (i >= s.length) return partial ? o : fail('a name without a value');
        if (s[i] === ':' || s[i] === '=') i++; else { i = at; fail('a name without a value'); }
        const v = value(depth + 1);
        if (v !== undefined && v !== CUT && k !== '__proto__') Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
      }
    }
    if (c === '[') {
      i++; const a = [];
      for (;;) {
        skip();
        if (i >= s.length) { if (partial) return a; fail('] is missing'); }
        if (s[i] === ']') { i++; return a; }
        if (s[i] === ',' || s[i] === ';') { i++; continue; }
        const v = value(depth + 1);
        if (v !== undefined && v !== CUT) a.push(v);
      }
    }
    if (ENDS[c]) return text();
    const m = /^[^\s,;:{}[\]"']+/.exec(s.slice(i, i + 200));
    if (!m) fail('something that is not JSON');
    i += m[0].length;
    const w = m[0];
    if (partial && i >= s.length) return /^-?\d+(\.\d+)?$/.test(w) ? Number(w) : CUT;
    if (/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(w)) return Number(w);
    if (/^(true|yes)$/i.test(w)) return true;
    if (/^(false|no)$/i.test(w)) return false;
    if (/^(null|none|undefined|nan)$/i.test(w)) return null;
    return w; // a word without quotes
  }
  // Several values after one another ("{…} {…}"), or with commas and no [ ]: a list of parts. Words of their own are
  // not JSON.
  const out = [];
  for (;;) {
    skip();
    if (i >= s.length) break;
    if (s[i] === ',' || s[i] === ';') { i++; continue; }
    if (s[i] === '}' || s[i] === ']') { i++; continue; } // one bracket too many
    if (s[i] !== '{' && s[i] !== '[' && !ENDS[s[i]]) fail('something that is not JSON');
    const v = value();
    if (v !== undefined && v !== CUT) out.push(v);
  }
  if (!out.length) { if (partial) return []; fail('nothing to read'); }
  return out.length === 1 ? out[0] : out;
}

// ------------------------------------------------------------------ live numbers: a small formula reader
// price * qty, round(total / people, 2), plan == 'pro' ? 12 : 5. Numbers, text, the controls' ids, + - * / % ^,
// comparisons, and/or/not, ? :, and the functions below. Nothing else exists in it.
const num = (v) => { if (typeof v === 'number') return v; if (v === true) return 1; if (v === false || v == null || v === '') return 0; const n = Number(String(v).replace(/[\s,_$€£%]/g, '')); return Number.isFinite(n) ? n : NaN; };
const FN = {
  min: (...a) => Math.min(...a.map(num)), max: (...a) => Math.max(...a.map(num)), abs: (x) => Math.abs(num(x)), sqrt: (x) => Math.sqrt(num(x)),
  round: (x, d = 0) => { const p = num(d); const k = 10 ** Math.min(12, Math.max(0, Number.isFinite(p) ? p : 0)); return Math.round((num(x) + Number.EPSILON) * k) / k; }, floor: (x) => Math.floor(num(x)), ceil: (x) => Math.ceil(num(x)),
  pow: (a, b) => num(a) ** num(b), exp: (x) => Math.exp(num(x)), ln: (x) => Math.log(num(x)), log: (x, b) => (b === undefined ? Math.log10(num(x)) : Math.log(num(x)) / Math.log(num(b))), log10: (x) => Math.log10(num(x)),
  sin: (x) => Math.sin(num(x)), cos: (x) => Math.cos(num(x)), tan: (x) => Math.tan(num(x)), sum: (...a) => a.flat().reduce((n, x) => n + num(x), 0), avg: (...a) => { const l = a.flat(); return l.length ? FN.sum(l) / l.length : 0; },
  if: (c, a, b) => (truthy(c) ? a : b), len: (x) => (Array.isArray(x) ? x.length : String(x ?? '').length), count: (x) => (Array.isArray(x) ? x.length : x ? 1 : 0), has: (l, x) => (Array.isArray(l) ? l.map(String).includes(String(x)) : String(l ?? '') === String(x)),
};
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v !== '' && v !== 'false' && v !== '0' : !!v);
const compiled = new Map();
export function formula(src) {
  const key = String(src ?? '');
  if (compiled.has(key)) return compiled.get(key);
  if (key.length > 600) throw new Error('that formula is too long');
  const toks = []; const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([\p{L}_][\p{L}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{N}_]*)*)|(\*\*|===?|!==?|<=|>=|&&|\|\||[-+*/%^()<>=!?:,]))/uy;
  let m; let last = 0;
  while ((m = re.exec(key))) { last = re.lastIndex; toks.push(m[1] ? { n: Number(m[1]) } : m[2] ? { s: m[2].slice(1, -1).replace(/\\(.)/g, '$1') } : m[3] ? { id: m[3] } : { op: { '**': '^', '===': '==', '!==': '!=', '=': '==' }[m[4]] || m[4] }); }
  if (key.slice(last).trim()) throw new Error(`"${key.slice(last).trim().slice(0, 20)}" cannot be read`);
  let i = 0;
  const op = (...list) => toks[i]?.op && list.includes(toks[i].op);
  const word = (w) => toks[i]?.id?.toLowerCase() === w;
  const need = (o) => { if (!op(o)) throw new Error(`"${o}" is missing`); i++; };
  const left = (next, table) => () => { let a = next(); while (toks[i]?.op && Object.hasOwn(table, toks[i].op)) { const f = table[toks[i++].op]; const x = a; const b = next(); a = (v) => f(x(v), b(v)); } return a; };
  const same = (a, b) => (typeof a === 'number' || typeof b === 'number' ? num(a) === num(b) : String(a ?? '') === String(b ?? ''));
  const atom = () => {
    const t = toks[i++];
    if (!t) throw new Error('the formula ends too early');
    if (t.n !== undefined) return () => t.n;
    if (t.s !== undefined) return () => t.s;
    if (t.op === '(') { const a = pick(); need(')'); return a; }
    if (t.id) {
      const low = t.id.toLowerCase();
      if (op('(')) {
        if (!Object.hasOwn(FN, low)) throw new Error(`there is no function ${t.id}`);
        i++; const args = [];
        while (!op(')')) { args.push(pick()); if (op(',')) i++; else if (!op(')')) throw new Error('")" is missing'); }
        i++; return (v) => FN[low](...args.map((a) => a(v)));
      }
      if (low === 'true' || low === 'false') return () => low === 'true';
      if (low === 'pi') return (v) => (Object.hasOwn(v, t.id) ? v[t.id] : Math.PI);
      return (v) => (Object.hasOwn(v, t.id) ? v[t.id] : undefined);
    }
    throw new Error(`"${t.op}" is in the wrong place`);
  };
  const power = () => { const a = atom(); if (!op('^')) return a; i++; const b = unary(); return (v) => num(a(v)) ** num(b(v)); };
  function unary() { if (op('-')) { i++; const a = unary(); return (v) => -num(a(v)); } if (op('+')) { i++; return unary(); } if (op('!') || word('not')) { i++; const a = unary(); return (v) => !truthy(a(v)); } return power(); }
  const times = left(unary, { '*': (a, b) => num(a) * num(b), '/': (a, b) => num(a) / num(b), '%': (a, b) => num(a) % num(b) });
  const plus = left(times, { '+': (a, b) => (typeof a === 'string' && !Number.isFinite(num(a)) ? a + b : typeof b === 'string' && !Number.isFinite(num(b)) ? `${a}${b}` : num(a) + num(b)), '-': (a, b) => num(a) - num(b) });
  const cmp = left(plus, { '<': (a, b) => num(a) < num(b), '>': (a, b) => num(a) > num(b), '<=': (a, b) => num(a) <= num(b), '>=': (a, b) => num(a) >= num(b), '==': same, '!=': (a, b) => !same(a, b) });
  const both = () => { let a = cmp(); while (op('&&') || word('and')) { i++; const x = a; const b = cmp(); a = (v) => truthy(x(v)) && truthy(b(v)); } return a; };
  const either = () => { let a = both(); while (op('||') || word('or')) { i++; const x = a; const b = both(); a = (v) => truthy(x(v)) || truthy(b(v)); } return a; };
  function pick() { const c = either(); if (!op('?')) return c; i++; const a = pick(); need(':'); const b = pick(); return (v) => (truthy(c(v)) ? a(v) : b(v)); }
  const run = pick();
  if (i < toks.length) throw new Error('there is more than one formula');
  if (compiled.size > 500) compiled.clear();
  compiled.set(key, run);
  return run;
}
export function evaluate(src, vars = {}) { try { const v = formula(src)(vars); return typeof v === 'number' && !Number.isFinite(v) ? null : v; } catch { return null; } }

// A value as text. how: "2" decimals, "$" or "€" or "Rp" in front, "%" behind, "int", or several ("$ 2").
export function showValue(v, how = '', locale) {
  if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return '–';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'boolean') return v ? '✓' : '–';
  if (typeof v !== 'number') return String(v);
  const spec = String(how ?? '').trim();
  // Decimals: a digit on its own ("$ 2", "2 decimals"), or the forms spreadsheets and code use ("0,0.00", ",.2f").
  const d = /\.(0+)(?!\d)/.exec(spec)?.[1].length ?? /\.(\d)f/.exec(spec)?.[1] ?? /(?:^|\s)(\d)(?=\s|$)/.exec(spec)?.[1] ?? (/[0#],[0#]/.test(spec) ? 0 : undefined);
  const unit = spec.replace(/[0#,]*\.0+|[0#],[0#]+|,?\.\d+f|(?:^|\s)\d(?=\s|$)|\b(?:int|integer|number|decimals?|currency|money|percent|places)\b|[:,]/gi, ' ').replace(/\s+/g, ' ').trim();
  const pct = unit === '%' || /percent/i.test(spec); const money = !pct && (/^(?:[$€£¥₹₩₽]|Rp|R\$|US\$|USD|EUR|IDR)$/i.test(unit) || /currency|money/i.test(spec));
  const digits = d !== undefined ? Number(d) : /\bint/i.test(spec) ? 0 : null;
  const n = Math.abs(v) < 1e-12 ? 0 : v;
  const text = Math.abs(n).toLocaleString(locale, { minimumFractionDigits: digits ?? (money && Math.abs(n % 1) > 1e-9 ? 2 : 0), maximumFractionDigits: digits ?? (Math.abs(n) >= 1 || money ? 2 : 4) });
  const sign = n < 0 ? '−' : '';
  if (pct) return `${sign}${text}%`;
  if (money) { const sym = { usd: '$', eur: '€', idr: 'Rp' }[unit.toLowerCase()] || unit || '$'; return `${sign}${sym}${/^[a-z]+$/i.test(sym) ? ' ' : ''}${text}`; }
  return `${sign}${text}${unit ? ` ${unit}` : ''}`;
}
// "Total: {{price * qty | $}}" with the values in place. The part after | says how to write it.
const TPL = /\{\{\s*([\s\S]+?)\s*\}\}/g;
export const hasTpl = (t) => typeof t === 'string' && /\{\{[\s\S]+?\}\}/.test(t);
export const fill = (t, vars, locale) => String(t ?? '').replace(TPL, (_, x) => {
  const cut = /^([\s\S]*[^|])\|([^|]*)$/.exec(x); // (|| is "or")
  return showValue(evaluate(cut ? cut[1] : x, vars), cut ? cut[2] : '', locale);
});

// ------------------------------------------------------------------ the parts, under the names models give them
const ALIAS = {
  row: 'columns', rows: 'group', hstack: 'columns', split: 'columns', column: 'group', cols: 'columns', compare: 'columns', comparison: 'columns', vstack: 'group', stack: 'group', container: 'group', box: 'group', div: 'group', layout: 'group', view: 'group', page: 'group', fragment: 'group',
  section: 'card', panel: 'card', tile: 'card', cards: 'grid', cardgrid: 'grid', tiles: 'grid',
  ranking: 'list', rankedlist: 'list', items: 'list', listview: 'list', ul: 'list', ol: 'list', bullets: 'list',
  metric: 'stats', metrics: 'stats', stat: 'stats', kpi: 'stats', kpis: 'stats', numbers: 'stats', statistics: 'stats',
  datatable: 'table', spreadsheet: 'table',
  gallery: 'carousel', slideshow: 'carousel', slides: 'carousel', images: 'carousel',
  collapse: 'accordion', collapsible: 'accordion', expander: 'accordion', details: 'accordion', faq: 'accordion', disclosure: 'accordion',
  markdown: 'text', md: 'text', paragraph: 'text', p: 'text', label: 'text', title: 'heading', header: 'heading', h1: 'heading', h2: 'heading', h3: 'heading', subtitle: 'text',
  img: 'image', picture: 'image', photo: 'image', hr: 'divider', separator: 'divider', spacer: 'divider',
  alert: 'callout', note: 'callout', notice: 'callout', info: 'callout', tip: 'callout', warning: 'callout', banner: 'callout',
  stepper: 'steps', checklist: 'steps', history: 'timeline', roadmap: 'timeline', events: 'timeline',
  graph: 'chart', plot: 'chart', barchart: 'chart', linechart: 'chart', bar: 'chart', line: 'chart', columnchart: 'chart', areachart: 'chart', area: 'chart',
  progressbar: 'progress', meter: 'progress', gauge: 'progress', badge: 'badges', tag: 'badges', tags: 'badges', chips: 'badges', pills: 'badges',
  output: 'value', result: 'value', computed: 'value', formula: 'value', calculation: 'value', total: 'value',
  range: 'slider', rangeslider: 'slider', numberinput: 'number', stepperinput: 'number', quantity: 'number', textinput: 'input', textfield: 'input', field: 'input', textbox: 'input', textarea: 'input', datepicker: 'input', date: 'input',
  dropdown: 'select', combobox: 'select', picker: 'select', switch: 'toggle', checkbox: 'toggle', bool: 'toggle',
  radio: 'choices', radiogroup: 'choices', options: 'choices', choice: 'choices', poll: 'choices', multiselect: 'choices', checkboxes: 'choices', checkboxgroup: 'choices', selectable: 'choices', segmented: 'choices', chipgroup: 'choices', question: 'choices',
  btn: 'button', link: 'button', buttongroup: 'buttons', actions: 'buttons', suggestions: 'buttons', followups: 'buttons', quickreplies: 'buttons', toolbar: 'buttons',
  survey: 'form', test: 'quiz', flashcard: 'quiz',
};
export const PARTS = new Set(['group', 'columns', 'grid', 'card', 'tabs', 'accordion', 'carousel', 'steps', 'timeline', 'text', 'heading', 'divider', 'image', 'list', 'table', 'stats', 'progress', 'badges', 'callout', 'chart', 'value', 'slider', 'number', 'input', 'select', 'toggle', 'choices', 'button', 'buttons', 'form', 'quiz']);
const CONTROLS = new Set(['slider', 'number', 'input', 'select', 'toggle', 'choices']);
const str = (v) => (v == null || typeof v === 'object' ? '' : String(v).slice(0, MAX.text));
const first = (x, ...names) => { for (const n of names) if (x[n] != null && x[n] !== '') return x[n]; return undefined; };
const firstText = (x, ...names) => { for (const n of names) { const t = str(x[n]); if (t) return t; } return ''; };
const list = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const CHILDREN = ['items', 'children', 'components', 'elements', 'content', 'body', 'blocks', 'parts', 'cards', 'fields', 'controls', 'sections', 'cells'];
// What a part without a type is, from what it holds.
function guess(x) {
  if (Array.isArray(x.tabs)) return 'tabs';
  if (Array.isArray(x.rows) && (x.columns || x.headers || Array.isArray(x.rows[0]) || (x.rows[0] && typeof x.rows[0] === 'object'))) return 'table';
  if (Array.isArray(x.series) || (Array.isArray(x.values) && x.labels)) return 'chart';
  if (Array.isArray(x.options) || Array.isArray(x.choices)) return x.answer !== undefined || x.correct !== undefined ? 'quiz' : 'choices';
  if (Array.isArray(x.columns)) return 'columns';
  if (Array.isArray(x.steps)) return 'steps';
  if (x.formula !== undefined) return 'value';
  if (x.min !== undefined && x.max !== undefined) return 'slider';
  if (Array.isArray(x.buttons)) return 'buttons';
  if (x.label && (x.send || x.url || x.copy || x.message)) return 'button';
  if (x.title || x.badge || x.subtitle || x.actions) return 'card';
  if (x.image || x.src) return 'image';
  if (CHILDREN.some((k) => Array.isArray(x[k]))) return 'group';
  return firstText(x, 'text', 'content', 'markdown', 'value') ? 'text' : '';
}

// One description -> the parts as the rest of this file uses them, every field checked and cut to size.
export function normalize(input) {
  const ids = new Map(); // control id -> its part, for the first values
  let count = 0; let auto = 0;
  const idFor = (x, label) => {
    const given = firstText(x, 'id', 'key', 'name', 'bind', 'variable', 'field').replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^(\d)/, '_$1').slice(0, 40);
    return given || `${label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'field'}_${++auto}`;
  };
  const kids = (x, depth) => { for (const k of CHILDREN) { if (Array.isArray(x[k])) return many(x[k], depth); if (x[k] && typeof x[k] === 'object') return many([x[k]], depth); } return []; };
  const many = (a, depth) => list(a).slice(0, MAX.items).map((y) => one(y, depth)).filter(Boolean);
  // Something with a body: its text, then its parts.
  const inside = (x, depth) => { const parts = kids(x, depth); const text = firstText(x, 'text', 'description', 'body', 'content', 'detail', 'details', 'markdown', 'summary'); return text ? [{ type: 'text', text }, ...parts] : parts; };
  const option = (o, i) => {
    if (o == null) return null;
    if (typeof o !== 'object') { const t = str(o); return { label: t, value: typeof o === 'number' ? o : t, text: '' }; }
    const label = firstText(o, 'label', 'title', 'name', 'text', 'value') || String(i + 1); const v = first(o, 'value', 'id', 'key');
    return { label, value: ['string', 'number', 'boolean'].includes(typeof v) ? v : label, text: firstText(o, 'description', ...(o.label || o.title || o.name ? ['text'] : []), 'detail', 'subtitle', 'note'), image: firstText(o, 'image', 'img', 'src', 'icon'), send: firstText(o, 'send', 'message', 'prompt') };
  };
  const options = (x) => list(first(x, 'options', 'choices', 'items', 'values', 'answers')).slice(0, 40).map(option).filter((o) => o && o.label);
  const button = (b) => {
    if (b == null) return null;
    if (typeof b !== 'object') return str(b) ? { type: 'button', label: str(b), send: str(b) } : null;
    const act = b.action && typeof b.action === 'object' ? { ...b, ...b.action } : b;
    const label = firstText(b, 'label', 'title', 'text', 'name'); if (!label) return null;
    const url = firstText(act, 'url', 'href', 'link'); const copy = firstText(act, 'copy', 'clipboard');
    const set = act.set && typeof act.set === 'object' && !Array.isArray(act.set) ? Object.fromEntries(Object.entries(act.set).slice(0, 20).filter(([, v]) => typeof v !== 'object')) : null;
    return { type: 'button', label, primary: b.primary === true || /primary|accent|main/i.test(firstText(b, 'style', 'variant', 'kind')), ...(/^https?:\/\//i.test(url) ? { url } : copy ? { copy } : set ? { set } : { send: firstText(act, 'send', 'message', 'prompt', 'reply', 'value') || label }) };
  };
  const buttons = (v) => list(v).slice(0, 12).map(button).filter(Boolean);
  const control = (n) => { if (!ids.has(n.id)) ids.set(n.id, n); return n; };

  function one(x, depth = 0) {
    if (x == null || typeof x === 'boolean' || ++count > MAX.nodes || depth > MAX.depth) return null;
    if (typeof x !== 'object') return str(x).trim() ? { type: 'text', text: str(x) } : null;
    if (Array.isArray(x)) { const items = many(x, depth + 1); return items.length ? { type: 'group', items } : null; }
    const raw = firstText(x, 'type', 'component', 'kind', 'ui', 'element').toLowerCase().replace(/[\s_-]+/g, '');
    let type = PARTS.has(raw) ? raw : Object.hasOwn(ALIAS, raw) ? ALIAS[raw] : guess(x);
    if (type === 'choices' && (x.answer !== undefined || x.correct !== undefined) && options(x).length) type = 'quiz';
    if (type === 'progress' && x.value === undefined && Array.isArray(x.items)) type = 'group';
    if ((type === 'toggle' || (type === 'select' && x.multiple === true)) && options(x).length > 1) { type = 'choices'; x = { ...x, multiple: true, ...(raw === 'select' ? { send: false } : {}) }; } // a checkbox with a list
    const label = firstText(x, 'label', 'title', 'heading', 'question', 'name', 'caption');
    const when = firstText(x, 'when', 'if', 'visible', 'showIf', 'show_if', 'condition');
    const n = part(type, x, depth, raw, label);
    if (n && when && when !== 'true') n.when = when.replace(/^\{\{\s*|\s*\}\}$/g, '');
    return n;
  }
  function part(type, x, depth, raw, label) {
    const d = depth + 1;
    switch (type) {
      case 'group': case 'columns': case 'grid': {
        const src = type === 'columns' && Array.isArray(x.columns) && !CHILDREN.some((k) => Array.isArray(x[k])) ? many(x.columns, d) : kids(x, d);
        if (!src.length) return null;
        const title = label;
        if (type === 'group') return { type, title, items: src };
        const per = Math.round(Number(first(x, 'columns', 'cols', 'per_row', 'perRow')) || 0);
        const widths = list(x.widths || x.ratio).map(Number).filter((w) => w > 0 && w <= 12);
        return { type, title, per: per >= 1 && per <= 4 ? per : 0, widths: type === 'columns' && widths.length === src.length ? widths : [], items: src };
      }
      case 'card': { const items = inside(x, d); const acts = buttons(first(x, 'actions', 'buttons', 'action')); return label || items.length || x.image ? { type, title: label, subtitle: firstText(x, 'subtitle', 'subheading', 'eyebrow'), badge: badge(first(x, 'badge', 'tag')), image: firstText(x, 'image', 'img', 'picture', 'src', 'photo'), url: link(x), items, actions: acts } : null; }
      case 'tabs': case 'accordion': {
        const src = list(first(x, type === 'tabs' ? 'tabs' : 'sections', ...CHILDREN, 'tabs', 'panels'));
        const items = src.slice(0, 20).map((t, i) => (t && typeof t === 'object' ? { title: firstText(t, 'label', 'title', 'name', 'heading', 'question', 'summary') || String(i + 1), open: t.open === true || t.expanded === true, items: inside(t.question && t.answer ? { ...t, text: t.answer } : t, d) } : null)).filter((t) => t && t.items.length);
        return items.length ? { type, title: type === 'accordion' ? label : '', items } : null;
      }
      case 'carousel': {
        const src = list(first(x, 'images', 'slides', 'pictures', ...CHILDREN));
        const items = src.slice(0, 40).map((y) => { const im = typeof y === 'string' ? picture({ image: y }) : y && typeof y === 'object' && !y.type && (y.image || y.src || y.url) && !y.title && !y.items ? picture(y) : null; return im || one(y, d); }).filter(Boolean);
        return items.length ? { type, title: label, items } : null;
      }
      case 'steps': case 'timeline': {
        const items = list(first(x, 'steps', 'events', ...CHILDREN)).slice(0, 60).map((y) => (y && typeof y === 'object' ? { title: firstText(y, 'title', 'label', 'name', 'heading', 'step', 'event') || (y.items ? '' : firstText(y, 'text')), time: firstText(y, 'time', 'date', 'when', 'year', 'duration'), done: y.done === true || y.checked === true || /^(done|complete|completed)$/i.test(str(y.status)), items: (y.title || y.label || y.name || y.heading || y.step || y.event) ? inside({ ...y, when: undefined }, d) : kids(y, d) } : { title: str(y), time: '', done: false, items: [] })).filter((y) => y.title || y.items.length);
        return items.length ? { type, title: label, items } : null;
      }
      case 'text': { const text = firstText(x, 'text', 'content', 'markdown', 'body', 'value', 'label', 'title'); return text.trim() ? { type, text, muted: x.muted === true || /muted|small|caption|subtitle/i.test(`${raw} ${str(x.style)}`) } : null; }
      case 'heading': { const text = firstText(x, 'text', 'title', 'label', 'content', 'value'); return text ? { type, text } : null; }
      case 'divider': return { type };
      case 'image': return picture(x);
      case 'list': {
        const src = list(first(x, ...CHILDREN));
        const items = src.slice(0, MAX.items).map((y) => (y && typeof y === 'object' ? { title: firstText(y, 'title', 'name', 'label', 'heading'), badge: badge(first(y, 'badge', 'tag')), image: firstText(y, 'image', 'img', 'logo', 'picture', 'src', 'photo'), text: firstText(y, 'text', 'description', 'body', 'content', 'detail', 'summary'), note: firstText(y, 'note', 'footnote', 'caption', 'subtitle', 'meta'), url: link(y) } : { title: '', badge: null, image: '', text: str(y), note: '', url: '' })).filter((y) => y.title || y.text);
        return items.length ? { type, title: label, numbered: x.numbered === true || x.ordered === true || /rank|^ol$/.test(raw) || x.ranked === true, items } : null;
      }
      case 'table': {
        const head = list(first(x, 'columns', 'headers', 'header', 'head')).slice(0, 20);
        const rows = list(first(x, 'rows', 'data', 'items', 'body')).slice(0, MAX.rows);
        const names = head.length ? head.map((h) => (h && typeof h === 'object' ? { label: firstText(h, 'label', 'title', 'name', 'header', 'key'), key: firstText(h, 'key', 'field', 'id', 'name', 'label'), right: /right|end|num/i.test(str(h.align || h.type)) } : { label: str(h), key: str(h), right: false })) : rows[0] && typeof rows[0] === 'object' && !Array.isArray(rows[0]) ? Object.keys(rows[0]).slice(0, 20).map((k) => ({ label: k, key: k, right: false })) : [];
        const cell = (c) => (c && typeof c === 'object' ? firstText(c, 'text', 'value', 'label') : typeof c === 'boolean' ? (c ? '✓' : '–') : str(c));
        const out = rows.map((r) => (Array.isArray(r) ? r.slice(0, 20).map(cell) : r && typeof r === 'object' ? (Array.isArray(r.cells) ? r.cells.map(cell) : names.map((h) => cell(r[h.key] ?? r[h.label] ?? Object.entries(r).find(([k]) => k.toLowerCase() === h.key.toLowerCase())?.[1]))) : [cell(r)])).filter((r) => r.length);
        if (!out.length) return null;
        names.forEach((h, i) => { if (out.every((r) => !r[i] || numberIn(r[i]) !== null) && out.some((r) => r[i])) h.right = true; });
        return { type, title: label, head: names, rows: out, filter: x.filter === true || x.searchable === true || x.search === true || (x.filter !== false && out.length > 12) };
      }
      case 'stats': {
        const src = raw && Array.isArray(first(x, ...CHILDREN, 'stats', 'metrics')) ? first(x, ...CHILDREN, 'stats', 'metrics') : [x];
        const items = src.slice(0, 12).map((y) => (y && typeof y === 'object' ? { label: firstText(y, 'label', 'title', 'name'), value: firstText(y, 'value', 'number', 'stat') || (y.formula ? `{{${str(y.formula)}${y.format || y.unit ? ` | ${str(y.format || y.unit)}` : ''}}}` : ''), note: firstText(y, 'note', 'change', 'delta', 'text', 'description', 'caption'), tone: tone(y.tone ?? y.trend ?? y.change) } : null)).filter((y) => y && y.value !== '');
        return items.length ? { type, title: src[0] === x ? '' : label, items } : null;
      }
      case 'progress': { const v = first(x, 'value', 'percent', 'progress', 'formula'); return v === undefined ? null : { type, label, value: typeof v === 'number' ? v : str(v).replace(/^\{\{\s*|\s*\}\}$/g, '').replace(/%$/, ''), max: Number(x.max) > 0 ? Number(x.max) : 100, note: firstText(x, 'note', 'text') }; }
      case 'badges': { const items = (Array.isArray(first(x, ...CHILDREN, 'tags', 'badges')) ? first(x, ...CHILDREN, 'tags', 'badges') : [x]).slice(0, 30).map(badge).filter(Boolean); return items.length ? { type, items } : null; }
      case 'callout': { const items = inside(x, d); return items.length || label ? { type, tone: tone(first(x, 'tone', 'level', 'severity', 'variant', 'style') ?? raw), title: label, items } : null; }
      case 'chart': return chart(x, raw, label);
      case 'value': { const f = firstText(x, 'formula', 'value', 'expression', 'expr', 'compute'); return f ? { type, label, formula: f.replace(/^\{\{\s*|\s*\}\}$/g, ''), format: firstText(x, 'format', 'unit', 'currency', 'suffix', 'prefix'), note: firstText(x, 'note', 'text', 'description'), big: x.big !== false } : null; }
      case 'slider': case 'number': {
        const a = Number(x.min); const b = Number(x.max); const min = Number.isFinite(a) ? a : 0; const max = Number.isFinite(b) && b > min ? b : type === 'slider' ? min + 100 : Infinity;
        const step = Number(x.step) > 0 ? Number(x.step) : type === 'slider' && max - min <= 2 ? (max - min) / 100 : 1;
        const v = Number(first(x, 'value', 'default', 'defaultValue', 'initial'));
        return control({ type, id: idFor(x, label), label, min: type === 'number' && !Number.isFinite(a) ? -Infinity : min, max, step, format: firstText(x, 'format', 'unit', 'suffix', 'prefix', 'currency'), value: Number.isFinite(v) ? Math.min(max, Math.max(type === 'number' && !Number.isFinite(a) ? -Infinity : min, v)) : type === 'slider' ? min : 0 });
      }
      case 'input': { const t = `${raw} ${str(x.inputType || x.input || x.format)}`; return control({ type, id: idFor(x, label), label, placeholder: firstText(x, 'placeholder', 'hint'), kind: /textarea|multi/i.test(t) || x.multiline === true || Number(x.rows) > 1 ? 'area' : /date/i.test(t) ? 'date' : 'line', value: firstText(x, 'value', 'default', 'defaultValue') }); }
      case 'toggle': return control({ type, id: idFor(x, label), label, text: firstText(x, 'description', 'text', 'note'), value: first(x, 'value', 'default', 'checked', 'on') === true });
      case 'select': case 'choices': {
        const opts = options(x); if (!opts.length) return null;
        const multiple = type === 'choices' && (x.multiple === true || x.multi === true || /multi|checkbox/.test(raw) || Array.isArray(x.value));
        const def = first(x, 'value', 'default', 'defaultValue', 'selected'); const hit = (v) => opts.find((o) => String(o.value) === String(v) || o.label === String(v))?.value;
        return control({ type, id: idFor(x, label), label, text: type === 'choices' && x.question && x.label ? '' : firstText(x, 'description', 'note'), options: opts, multiple, value: multiple ? list(def).map(hit).filter((v) => v !== undefined) : hit(def) ?? (type === 'select' ? opts[0].value : ''), send: x.send === false || x.submit === false ? false : null, button: str(x.submit) && x.submit !== true ? firstText(x, 'submit') : '' });
      }
      case 'button': { const b = button(x); return b; }
      case 'buttons': { const items = buttons(first(x, 'buttons', 'actions', ...CHILDREN, 'options', 'suggestions')); return items.length ? { type, items } : null; }
      case 'form': { const items = inside(x, d).filter((n) => n.type !== 'button'); const sub = first(x, 'submit', 'button', 'submitLabel', 'submit_label'); return items.length ? { type, title: label, items, button: sub && typeof sub === 'object' ? firstText(sub, 'label', 'text', 'title') : str(sub === true ? '' : sub), message: firstText(x, 'message', 'send', 'template', 'prompt') } : null; }
      case 'quiz': {
        const many2 = list(first(x, 'questions', 'items', 'cards')).filter((q) => q && typeof q === 'object' && !Array.isArray(q) && (q.options || q.choices || q.answers || q.answer));
        const ask = (q) => {
          const opts = options(q); if (!opts.length) return null;
          const a = first(q, 'answer', 'correct', 'correctAnswer', 'solution'); const marked = list(first(q, 'options', 'choices', 'answers')).findIndex((o) => o && typeof o === 'object' && (o.correct === true || o.isCorrect === true));
          const byText = opts.findIndex((o) => String(o.value) === String(a) || o.label.trim().toLowerCase() === String(a ?? '').trim().toLowerCase());
          const letter = /^[a-h]$/i.test(str(a)) ? str(a).toLowerCase().charCodeAt(0) - 97 : -1;
          const right = byText >= 0 ? byText : marked >= 0 ? marked : typeof a === 'number' && opts[a] ? a : opts[letter] ? letter : -1;
          return { question: firstText(q, 'question', 'title', 'label', 'text'), options: opts.map((o) => ({ label: o.label })), answer: right, explain: firstText(q, 'explain', 'explanation', 'why', 'feedback', 'note') };
        };
        const qs = (many2.length ? many2 : [x]).slice(0, 30).map(ask).filter((q) => q && q.answer >= 0);
        return qs.length ? { type, title: many2.length ? label : '', id: idFor({}, 'quiz'), questions: qs } : null;
      }
      default: { // a name that means nothing here: what it holds is still shown
        const items = inside(x, d); if (label) items.unshift({ type: 'heading', text: label });
        return items.length ? { type: 'group', title: '', items } : null;
      }
    }
  }
  const link = (x) => { const u = firstText(x, 'url', 'href', 'link'); return /^https?:\/\//i.test(u) ? u : ''; };
  const picture = (x) => { const src = firstText(x, 'image', 'src', 'url', 'picture', 'id'); return src ? { type: 'image', src, caption: firstText(x, 'caption', 'title', 'alt', 'label', 'text') } : null; };
  const badge = (b) => (b && typeof b === 'object' ? (firstText(b, 'label', 'text', 'title', 'value') ? { label: firstText(b, 'label', 'text', 'title', 'value').slice(0, 80), tone: tone(first(b, 'tone', 'color', 'variant')) } : null) : str(b) ? { label: str(b).slice(0, 80), tone: '' } : null);
  function chart(x, raw, label) {
    const k = `${str(x.kind || x.chart || x.chartType || x.variant)} ${raw}`.toLowerCase(); const kind = /line|area/.test(k) || (x.x && !/bar/.test(k)) ? 'line' : 'bar';
    const points = list(first(x, 'data', 'points', 'items')).filter((p) => p && typeof p === 'object' && !Array.isArray(p));
    let labels = list(x.labels || x.categories).slice(0, 200).map(str); let series = [];
    const value = (v) => (typeof v === 'number' ? v : numberIn(str(v)) ?? (str(v) ? str(v).replace(/^\{\{\s*|\s*\}\}$/g, '') : 0));
    if (Array.isArray(x.series) || Array.isArray(x.datasets)) series = (x.series || x.datasets).slice(0, 12).map((y, i) => (Array.isArray(y) ? { name: String(i + 1), values: y.map(value) } : y && typeof y === 'object' ? { name: firstText(y, 'name', 'label', 'title') || String(i + 1), values: list(y.values || y.data).slice(0, 200).map((v) => (v && typeof v === 'object' ? value(first(v, 'y', 'value')) : value(v))), formula: firstText(y, 'formula', 'y', 'expression').replace(/^\{\{\s*|\s*\}\}$/g, '') } : null)).filter(Boolean);
    else if (points.length) { labels = points.map((p) => firstText(p, 'label', 'name', 'x', 'category', 'title')); series = [{ name: label, values: points.map((p) => value(first(p, 'value', 'y', 'count', 'amount') ?? 0)) }]; }
    else if (x.values || x.data) series = [{ name: label, values: list(x.values || x.data).slice(0, 200).map(value) }];
    else if (x.formula) series = [{ name: label, values: [], formula: str(x.formula) }];
    const ax = x.x && typeof x.x === 'object' && !Array.isArray(x.x) ? x.x : null;
    const axis = series.some((y) => y.formula) ? { from: Number(ax?.from ?? ax?.min ?? 0) || 0, to: ax?.to ?? ax?.max ?? 10, step: Number(ax?.step) > 0 ? Number(ax.step) : 0, name: firstText(ax || {}, 'id', 'name').replace(/[^\p{L}\p{N}_]/gu, '') || 'x', label: firstText(ax || {}, 'label', 'title') } : null;
    if (axis && typeof axis.to !== 'number') axis.to = str(axis.to).replace(/^\{\{\s*|\s*\}\}$/g, '');
    if (!series.length || (!axis && !series.some((y) => y.values.length))) return null;
    return { type: 'chart', kind, title: label, labels, series, axis, format: firstText(x, 'format', 'unit') };
  }
  const parts = many(Array.isArray(input) ? input : [input], 0);
  return { parts, controls: [...ids.values()] };
}
const NUM_MULT = { k: 1e3, K: 1e3, M: 1e6, B: 1e9, bn: 1e9 };
const numberIn = (t) => { const m = /^\s*[~≈<>]?\s*([-+−]?)\s*(?:[$€£¥₹₩₽]|Rp\.?|US\$)?\s*([-−]?\d[\d,]*(?:\.\d+)?|\.\d+)\s*(%|\p{L}{1,12}(?:\/\p{L}+)?|\/\s*\p{L}+|°\w?|★|×)?\s*$/u.exec(String(t)); if (!m) return null; const k = m[3] && Object.hasOwn(NUM_MULT, m[3]) ? NUM_MULT[m[3]] : 1; return Number(m[2].replace(/,/g, '').replace('−', '-')) * k * (m[1] && m[1] !== '+' ? -1 : 1); };
export const sortKey = numberIn;
const tone = (v) => { const t = String(v ?? '').toLowerCase(); if (!t) return ''; if (/\b(?:ok|good|green|success|up|positive|best)\b|^\+/.test(t)) return 'ok'; if (/\b(?:bad|red|danger|error|fail(?:ure|ed)?|down|negative|warn(?:ing)?|caution|worst|critical)\b|^[-−]\d/.test(t)) return 'bad'; if (/\b(?:accent|primary|pink|important|tip)\b/.test(t)) return 'accent'; return ''; };

export function readUi(text, { partial = false } = {}) {
  const src = String(text ?? '').trim();
  try {
    const r = normalize(looseJson(src, { partial }));
    if (r.parts.length) return { ok: true, ...r };
    return { ok: partial, parts: [], controls: [], error: 'nothing to show' };
  } catch (e) { return { ok: false, parts: [], controls: [], error: e.message }; }
}
export const firstValues = (controls) => Object.fromEntries(controls.map((c) => [c.id, c.value]));

// ------------------------------------------------------------------ charts (colours checked for colour blindness on the app's dark surface)
export const SERIES_COLORS = ['#ed2553', '#1fa08e', '#e0709a', '#5f9e36'];
export function chartData(n, vars) {
  const point = (v, extra = {}) => (typeof v === 'number' ? v : num(evaluate(v, { ...vars, ...extra })));
  if (n.axis) {
    const from = n.axis.from; const rawTo = typeof n.axis.to === 'number' ? n.axis.to : num(evaluate(n.axis.to, vars)); const to = Math.max(from + 1e-9, Number.isFinite(rawTo) ? rawTo : from + 10);
    const step = n.axis.step || (Number.isInteger(from) && to - from <= 60 && to - from >= 2 ? 1 : (to - from) / 40); const xs = [];
    for (let x = from; x <= to + step / 1e6 && xs.length < 201; x += step) xs.push(Math.round(x * 1e9) / 1e9);
    return { labels: xs.map((x) => showValue(x)), series: n.series.map((s) => ({ name: s.name, values: s.formula ? xs.map((x) => point(s.formula, { [n.axis.name]: x, x })) : xs.map((_, i) => point(s.values[i] ?? NaN)) })) };
  }
  const len = Math.max(...n.series.map((s) => s.values.length));
  return { labels: Array.from({ length: len }, (_, i) => n.labels[i] || String(i + 1)), series: n.series.map((s) => ({ name: s.name, values: Array.from({ length: len }, (_, i) => (s.values[i] === undefined ? NaN : point(s.values[i]))) })) };
}
// Round numbers for an axis: 0 / 500 / 1,000.
export function niceTicks(lo, hi, n = 4) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (!(hi > lo)) hi = lo + Math.max(1, Math.abs(lo) * 1e-6);
  const raw = (hi - lo) / Math.max(1, n);
  if (!Number.isFinite(raw) || raw <= 0) return [lo, hi];
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((k) => k * p >= raw - 1e-12) || 10) * p;
  if (!Number.isFinite(step) || step <= 0) return [lo, hi];
  const out = []; for (let v = Math.floor(lo / step + 1e-9) * step; v < hi + step * 0.999 && out.length < 12; v += step) out.push(Math.abs(v) < 1e12 ? Math.round(v * 1e9) / 1e9 : v);
  return out.length >= 2 ? out : [lo, hi];
}
// An axis's numbers: short ones, with the money or percent sign of the values they stand for.
const short = (v, how, locale) => {
  const a = Math.abs(v); const [n, unit] = a >= 1e9 ? [v / 1e9, 'B'] : a >= 1e6 ? [v / 1e6, 'M'] : a >= 1e4 ? [v / 1e3, 'K'] : [v, ''];
  const sign = /^\s*(?:[$€£¥₹₩₽%]|Rp|R\$|US\$|USD|EUR|IDR)/i.exec(String(how || ''))?.[0].trim() || '';
  return `${showValue(+n.toFixed(unit ? 1 : 4), sign === '%' ? '' : sign, locale).replace(/\.00$/, '')}${unit}${sign === '%' ? '%' : ''}`;
};

// ------------------------------------------------------------------ the HTML
const ICONS = {
  check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>', down: '<path d="m6 9 6 6 6-6"/>', out: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  table: '<path d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 9h18M3 15h18M12 9v12"/>', chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16M8 17V9M13 17V5M18 17v-4"/>',
};
const icon = (k) => `<svg class="gu-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
export const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const esc = escapeHtml;

// values: what the controls hold now. md / inline: Markdown to HTML. picture(src, alt, kind): a picture's HTML or ''.
// T: the app's words in its language. sent: { [control or form id]: true } already sent.
// Returns { html, live: [(values) => html], when: [(values) => shown] }: the element with data-gu-live="n" is filled
// again with live[n] when a value changes, the one with data-gu-when="n" shows or hides.
export function uiHtml(parts, { values = {}, sent = {}, view = {}, md, inline, picture = () => '', T = (s) => s, locale } = {}) {
  const live = []; const when = []; let n = 0;
  const txt = (t, v = values) => inline(fill(t, v, locale));
  // Text that holds {{…}} is filled again when a value changes; the rest is written once.
  const alive = (tag, cls, make, changes) => (changes ? `<${tag}${cls ? ` class="${cls}"` : ''} data-gu-live="${live.push(make) - 1}">${make(values)}</${tag}>` : `<${tag}${cls ? ` class="${cls}"` : ''}>${make(values)}</${tag}>`);
  const line = (tag, cls, t) => (t ? alive(tag, cls, (v) => txt(t, v), hasTpl(t)) : '');
  const badgeHtml = (b) => (b ? line('span', `gu-badge${b.tone ? ` ${b.tone}` : ''}`, b.label) : '');
  const all = (items, o) => items.map((x) => one(x, o)).join('');
  const linked = (t, url, cls) => (url ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(url)}">${txt(t)}</a>` : line('span', cls, t));
  const btn = (b, i = 0) => {
    const data = b.url ? '' : b.copy ? ` data-gu-copy="${esc(b.copy)}"` : b.set ? ` data-gu-set="${esc(JSON.stringify(b.set))}"` : ` data-gu-send="${esc(b.send)}"`;
    const tip = b.url || (b.send && b.send !== b.label ? b.send : ''); // what a button really does is never hidden behind its label
    const cls = `btn small${b.primary ? ' primary' : ''}`; const inner = `<span>${txt(b.label)}</span>${b.url ? icon('out') : ''}`;
    return b.url ? `<a class="${cls}" href="${esc(b.url)}" target="_blank" rel="noopener" title="${esc(tip)}">${inner}</a>` : `<button type="button" class="${cls}"${data}${tip ? ` title="${esc(tip)}"` : ''}>${inner}</button>`;
  };
  const acts = (list2) => (list2?.length ? `<div class="gu-btns">${list2.map(btn).join('')}</div>` : '');
  const label = (x, extra = '') => (x.label ? `<div class="gu-label">${line('span', '', x.label)}${extra}</div>` : '');
  const fieldId = (x) => ` data-gu-id="${esc(x.id)}"`;
  const val = (x) => (Object.hasOwn(values, x.id) ? values[x.id] : x.value);

  function one(x, o = {}) {
    const html = part(x, o);
    if (!x.when) return html;
    const test = (v) => truthy(evaluate(x.when, v));
    return `<div class="gu-when${test(values) ? '' : ' hidden'}" data-gu-when="${when.push(test) - 1}">${html}</div>`;
  }
  function part(x, o) {
    switch (x.type) {
      case 'group': return `<div class="gu-group">${line('div', 'gu-title', x.title)}${all(x.items, o)}</div>`;
      case 'columns': return `${line('div', 'gu-title', x.title)}<div class="gu-cols" style="--n:${x.items.length}${x.widths.length ? `;grid-template-columns:${x.widths.map((w) => `minmax(0,${w}fr)`).join(' ')}` : ''}">${x.items.map((y) => `<div class="gu-col">${one(y, o)}</div>`).join('')}</div>`;
      case 'grid': return `${line('div', 'gu-title', x.title)}<div class="gu-grid" style="--n:${x.per || Math.min(3, x.items.length)}">${x.items.map((y) => one(y, o)).join('')}</div>`;
      case 'card': return `<div class="gu-card">${x.image ? `<div class="gu-card-pic">${picture(x.image, x.title, 'card')}</div>` : ''}${x.title || x.badge || x.subtitle ? `<div class="gu-card-head">${x.title ? linked(x.title, x.url, 'gu-card-title') : ''}${badgeHtml(x.badge)}${line('div', 'gu-sub', x.subtitle)}</div>` : ''}${all(x.items, o)}${acts(x.actions)}</div>`;
      case 'tabs': { const id = `t${++n}`; const at = Math.min(Number(view[id]) || 0, x.items.length - 1); return `<div class="gu-tabs" data-gu-tabs="${id}"><div class="tabs gu-tabrow" role="tablist">${x.items.map((t, i) => `<button type="button" role="tab" aria-selected="${i === at}" class="${i === at ? 'on' : ''}" data-gu-tab="${i}">${txt(t.title)}</button>`).join('')}</div>${x.items.map((t, i) => `<div class="gu-panel${i === at ? '' : ' hidden'}" role="tabpanel">${all(t.items, o)}</div>`).join('')}</div>`; }
      case 'accordion': return `${line('div', 'gu-title', x.title)}<div class="gu-acc">${x.items.map((t) => { const id = `t${++n}`; return `<details data-gu-fold="${id}"${(id in view ? view[id] : t.open) ? ' open' : ''}><summary><span>${txt(t.title)}</span>${icon('down')}</summary><div class="gu-acc-body">${all(t.items, o)}</div></details>`; }).join('')}</div>`;
      case 'carousel': return `${line('div', 'gu-title', x.title)}<div class="gu-car"><button type="button" class="gu-nav prev" data-gu-nav="-1" aria-label="${esc(T('Previous'))}">${icon('left')}</button><div class="gu-track">${x.items.map((y) => `<div class="gu-slide${y.type === 'image' ? ' pic' : ''}">${y.type === 'image' ? picture(y.src, y.caption, 'slide') : one(y, o)}</div>`).join('')}</div><button type="button" class="gu-nav next" data-gu-nav="1" aria-label="${esc(T('Next'))}">${icon('right')}</button></div>`;
      case 'steps': return `${line('div', 'gu-title', x.title)}<ol class="gu-steps">${x.items.map((y, i) => `<li${y.done ? ' class="done"' : ''}><span class="gu-no">${y.done ? icon('check') : i + 1}</span><div class="gu-step"><div class="gu-step-head">${line('span', 'gu-step-title', y.title)}${line('span', 'gu-time', y.time)}</div>${all(y.items, o)}</div></li>`).join('')}</ol>`;
      case 'timeline': return `${line('div', 'gu-title', x.title)}<ol class="gu-line">${x.items.map((y) => `<li><div class="gu-step">${line('span', 'gu-time', y.time)}${line('div', 'gu-step-title', y.title)}${all(y.items, o)}</div></li>`).join('')}</ol>`;
      case 'text': return alive('div', `gu-text${x.muted ? ' muted' : ''}`, (v) => md(fill(x.text, v, locale)), hasTpl(x.text));
      case 'heading': return line('div', 'gu-title', x.text);
      case 'divider': return '<hr class="gu-hr">';
      case 'image': return picture(x.src, x.caption, 'one');
      case 'list': return `${line('div', 'gu-title', x.title)}<div class="gu-list">${x.items.map((y, i) => `<div class="gu-item">${y.image ? `<div class="gu-item-pic">${picture(y.image, y.title, 'thumb')}</div>` : ''}<div class="gu-item-main">${y.title ? `<div class="gu-item-head">${x.numbered ? `<span class="gu-rank">${i + 1}.</span> ` : ''}${linked(y.title, y.url, 'gu-item-title')}</div>` : ''}${y.badge ? `<div>${badgeHtml(y.badge)}</div>` : ''}${y.text ? alive('div', 'gu-text', (v) => `${!y.title && x.numbered ? `<b>${i + 1}.</b> ` : ''}${txt(y.text, v)}`, hasTpl(y.text)) : ''}${line('div', 'gu-note', y.note)}</div></div>`).join('')}</div>`;
      case 'table': return tableHtml(x);
      case 'stats': return `${line('div', 'gu-title', x.title)}<div class="gu-stats">${x.items.map((y) => `<div class="gu-stat">${line('div', 'gu-stat-label', y.label)}${line('div', 'gu-stat-value', y.value)}${line('div', `gu-stat-note${y.tone ? ` ${y.tone}` : ''}`, y.note)}</div>`).join('')}</div>`;
      case 'progress': { const pct = (v) => { const p = typeof x.value === 'number' ? x.value : num(evaluate(x.value, v)); return Math.min(100, Math.max(0, (p / x.max) * 100)) || 0; }; return alive('div', 'gu-prog', (v) => `<div class="gu-label"><span>${txt(x.label, v)}</span><b>${x.max === 100 ? `${Math.round(pct(v))}%` : `${showValue(typeof x.value === 'number' ? x.value : evaluate(x.value, v), '', locale)} / ${showValue(x.max, '', locale)}`}</b></div><div class="gu-bar" role="progressbar" aria-valuenow="${Math.round(pct(v))}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct(v).toFixed(2)}%"></i></div>${x.note ? `<div class="gu-note">${txt(x.note, v)}</div>` : ''}`, typeof x.value !== 'number' || hasTpl(x.label) || hasTpl(x.note)); }
      case 'badges': return `<div class="gu-badges">${x.items.map(badgeHtml).join('')}</div>`;
      case 'callout': return `<div class="gu-call${x.tone ? ` ${x.tone}` : ''}">${line('div', 'gu-call-title', x.title)}${all(x.items, o)}</div>`;
      case 'chart': return chartHtml(x);
      case 'value': return alive('div', `gu-value${x.big ? ' big' : ''}`, (v) => `${x.label ? `<span class="gu-value-label">${txt(x.label, v)}</span>` : ''}<output>${esc(showValue(evaluate(x.formula, v), x.format, locale))}</output>${x.note ? `<div class="gu-note">${txt(x.note, v)}</div>` : ''}`, true);
      case 'slider': { const rawV = num(val(x)); const v = Number.isFinite(rawV) ? Math.min(x.max, Math.max(x.min, rawV)) : x.value; const p = x.max > x.min ? (v - x.min) / (x.max - x.min) : 0; return `<div class="gu-field">${label(x, `<output class="gu-out" data-gu-out="${esc(x.id)}" data-gu-format="${esc(x.format)}">${esc(showValue(v, x.format, locale))}</output>`)}<input type="range"${fieldId(x)} min="${x.min}" max="${x.max}" step="${x.step}" value="${v}" style="--p:${p}" aria-label="${esc(x.label)}"></div>`; }
      case 'number': return `<div class="gu-field">${label(x)}<input type="number" class="gu-input num"${fieldId(x)} ${Number.isFinite(x.min) ? `min="${x.min}" ` : ''}${Number.isFinite(x.max) ? `max="${x.max}" ` : ''}step="${x.step === 1 ? 'any' : x.step}" value="${esc(val(x))}" aria-label="${esc(x.label)}">${x.format ? `<span class="gu-unit">${esc(x.format)}</span>` : ''}</div>`;
      case 'input': return `<div class="gu-field">${label(x)}${x.kind === 'area' ? `<textarea class="gu-input" rows="3"${fieldId(x)} placeholder="${esc(x.placeholder)}" aria-label="${esc(x.label)}">${esc(val(x))}</textarea>` : `<input type="${x.kind === 'date' ? 'date' : 'text'}" class="gu-input"${fieldId(x)} value="${esc(val(x))}" placeholder="${esc(x.placeholder)}" aria-label="${esc(x.label)}" autocomplete="off">`}</div>`;
      case 'toggle': return `<label class="gu-toggle"><input type="checkbox" class="switch"${fieldId(x)}${val(x) ? ' checked' : ''}><span>${txt(x.label)}${x.text ? `<span class="gu-note">${txt(x.text)}</span>` : ''}</span></label>`;
      case 'select': return `<div class="gu-field">${label(x)}<select${fieldId(x)} aria-label="${esc(x.label)}">${x.options.map((y) => `<option value="${esc(y.value)}"${String(y.value) === String(val(x)) ? ' selected' : ''}>${esc(y.label)}</option>`).join('')}</select></div>`;
      case 'choices': return choicesHtml(x, o);
      case 'button': return acts([x]);
      case 'buttons': return acts(x.items);
      case 'form': { const id = `form${++n}`; const done = !!sent[id]; return `<div class="gu-form${done ? ' sent' : ''}" data-gu-form="${id}" data-gu-message="${esc(x.message)}">${line('div', 'gu-title', x.title)}${all(x.items, { ...o, form: true })}<div class="gu-btns"><button type="button" class="btn small primary" data-gu-submit${done ? ' disabled' : ''}>${x.button ? txt(x.button) : esc(T('Send'))}</button>${sentMark(done)}</div></div>`; }
      case 'quiz': return quizHtml(x);
      default: return '';
    }
  }
  const sentMark = (done) => `<span class="gu-sent${done ? '' : ' hidden'}">${icon('check')}<span>${esc(T('Sent'))}</span><button type="button" class="gu-again" data-gu-again>${esc(T('Change'))}</button></span>`;
  // A question on its own: one pick sends at once; several are ticked and sent together. Inside a form, or with
  // "send": false (it only drives live numbers), a pick is just kept.
  function choicesHtml(x, o) {
    const now = val(x); const on = (y) => (x.multiple ? (Array.isArray(now) && now.map(String).includes(String(y.value))) : now !== '' && String(now) === String(y.value));
    const asks = !o.form && x.send !== false; const done = asks && !!sent[x.id]; const rich = x.options.some((y) => y.text || y.image);
    return `<div class="gu-choices${done ? ' sent' : ''}" data-gu-choices="${esc(x.id)}" data-gu-mode="${x.multiple ? 'many' : 'one'}${asks ? ' asks' : ''}">${line('div', 'gu-ask', x.label)}${line('div', 'gu-note', x.text)}<div class="gu-opts${rich ? ' rich' : ''}" role="${x.multiple ? 'group' : 'radiogroup'}">${x.options.map((y, i) => `<button type="button" role="${x.multiple ? 'checkbox' : 'radio'}" aria-checked="${on(y)}" class="gu-opt${on(y) ? ' on' : ''}" data-gu-pick="${i}" data-gu-value="${esc(JSON.stringify(y.value))}"${y.send ? ` data-gu-says="${esc(y.send)}" title="${esc(y.send)}"` : ''}${done ? ' disabled' : ''}>${y.image ? `<span class="gu-opt-pic">${picture(y.image, y.label, 'thumb')}</span>` : ''}${x.multiple ? `<span class="gu-tick">${icon('check')}</span>` : ''}<span class="gu-opt-main"><span class="gu-opt-label">${txt(y.label)}</span>${y.text ? `<span class="gu-note">${txt(y.text)}</span>` : ''}</span></button>`).join('')}</div>${asks && (x.multiple || done) ? `<div class="gu-btns">${x.multiple ? `<button type="button" class="btn small primary" data-gu-submit${done ? ' disabled' : ''}>${x.button ? txt(x.button) : esc(T('Send'))}</button>` : ''}${sentMark(done)}</div>` : asks ? `<div class="gu-btns hidden">${sentMark(false)}</div>` : ''}</div>`;
  }
  function quizHtml(x) {
    const picked = view[x.id] && typeof view[x.id] === 'object' ? view[x.id] : {};
    const score = x.questions.filter((q, i) => picked[i] === q.answer).length; const answered = x.questions.filter((_, i) => picked[i] !== undefined).length;
    return `<div class="gu-quiz" data-gu-quiz="${esc(x.id)}">${line('div', 'gu-title', x.title)}${x.questions.map((q, i) => { const p = picked[i]; const done = p !== undefined; return `<div class="gu-q">${line('div', 'gu-ask', `${x.questions.length > 1 ? `${i + 1}. ` : ''}${q.question}`)}<div class="gu-opts">${q.options.map((y, j) => `<button type="button" class="gu-opt${done && j === q.answer ? ' right' : done && j === p ? ' wrong' : ''}" data-gu-guess="${i}:${j}"${done ? ' disabled' : ''}><span class="gu-opt-main"><span class="gu-opt-label">${txt(y.label)}</span></span>${done && j === q.answer ? icon('check') : done && j === p ? icon('x') : ''}</button>`).join('')}</div>${done ? `<div class="gu-verdict ${p === q.answer ? 'ok' : 'bad'}"><b>${esc(p === q.answer ? T('Right!') : T('Not quite'))}</b>${q.explain ? ` ${txt(q.explain)}` : ''}</div>` : ''}</div>`; }).join('')}${x.questions.length > 1 && answered === x.questions.length ? `<div class="gu-btns"><b>${esc(T('{0} of {1} right', score, x.questions.length))}</b><button type="button" class="btn small" data-gu-restart>${esc(T('Try Again'))}</button></div>` : ''}</div>`;
  }
  function tableHtml(x) {
    return `${line('div', 'gu-title', x.title)}${x.filter ? `<input type="text" class="gu-input gu-filter" data-gu-filter placeholder="${esc(T('Filter…'))}" aria-label="${esc(T('Filter…'))}" autocomplete="off">` : ''}<div class="table-wrap"><table class="sortable">${x.head.length ? `<thead><tr>${x.head.map((h) => `<th${h.right ? ' class="num"' : ''}>${txt(h.label)}</th>`).join('')}</tr></thead>` : ''}<tbody>${x.rows.map((r) => `<tr>${(x.head.length ? x.head.map((h, i) => [r[i] ?? '', h.right]) : r.map((c) => [c, false])).map(([c, right]) => alive('td', right ? 'num' : '', (v) => txt(c, v), hasTpl(c))).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function chartHtml(x) {
    const id = `t${++n}`; const changes = !!x.axis || x.series.some((s) => s.values.some((v) => typeof v === 'string')); const table = view[id] === true;
    const some = x.series.slice(0, SERIES_COLORS.length); // a fifth colour is never made up: the rest are in the table
    const legend = some.length > 1 ? `<div class="gu-legend">${some.map((s, i) => `<span><i style="background:${SERIES_COLORS[i]}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
    const draw = (v) => { const d = chartData({ ...x, series: some }, v); return x.kind === 'line' ? lineSvg(d, x) : barRows(d, x); };
    const rows = (v) => { const d = chartData(x, v); return `<div class="table-wrap"><table><thead><tr><th>${esc(x.axis?.label || '')}</th>${d.series.map((s) => `<th class="num">${esc(s.name || x.title)}</th>`).join('')}</tr></thead><tbody>${d.labels.map((l, i) => `<tr><td>${esc(l)}</td>${d.series.map((s) => `<td class="num">${esc(showValue(s.values[i], x.format, locale))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; };
    return `<div class="gu-chart" data-gu-chart="${id}"><div class="gu-chart-head">${line('div', 'gu-title', x.title)}<button type="button" class="gu-nav flat" data-gu-view aria-label="${esc(table ? T('Show the Chart') : T('Show as a Table'))}" title="${esc(table ? T('Show the Chart') : T('Show as a Table'))}">${icon(table ? 'chart' : 'table')}</button></div>${legend}${alive('div', `gu-plot${table ? ' hidden' : ''}`, draw, changes)}${alive('div', `gu-data${table ? '' : ' hidden'}`, rows, changes)}</div>`;
  }
  function barRows(d, x) {
    const all2 = d.series.flatMap((s) => s.values).filter(Number.isFinite); const hi = Math.max(0, ...all2); const lo = Math.min(0, ...all2); const span = hi - lo || 1; const zero = (-lo / span) * 100;
    return `<div class="gu-bars">${d.labels.map((l, i) => `<div class="gu-bar-label" title="${esc(l)}">${inline(l)}</div><div class="gu-bar-marks">${d.series.map((s, k) => { const v = s.values[i]; const ok = Number.isFinite(v); const w = ok ? (Math.abs(v) / span) * 100 : 0; const t = showValue(ok ? v : null, x.format, locale); return `<div class="gu-mark${v < 0 ? ' neg' : ''}" data-tip="${esc(`${l}${d.series.length > 1 ? ` · ${s.name}` : ''}: ${t}`)}" style="--l:${(v < 0 ? zero - w : zero).toFixed(3)}%;--w:${w.toFixed(3)}%"><i style="background:${SERIES_COLORS[k]}"></i><span>${esc(t)}</span></div>`; }).join('')}</div>`).join('')}</div>`;
  }
  function lineSvg(d, x) {
    const W = 640; const H = 220; const all2 = d.series.flatMap((s) => s.values).filter(Number.isFinite); if (!all2.length) return '<div class="gu-note">–</div>';
    const top = Math.max(...all2); const low = Math.min(...all2); const ticks = niceTicks(low >= 0 && low < top * 0.6 ? 0 : low, top); const lo = ticks[0]; const hi = ticks.at(-1); const span = hi - lo || 1;
    const px = (i) => (d.labels.length > 1 ? (i / (d.labels.length - 1)) * W : W / 2); const py = (v) => H - ((v - lo) / span) * H;
    const path = (vs) => { let out = ''; let pen = false; vs.forEach((v, i) => { if (!Number.isFinite(v)) { pen = false; return; } out += `${pen ? 'L' : 'M'}${px(i).toFixed(1)} ${py(v).toFixed(1)}`; pen = true; }); return out; };
    const every = Math.max(1, Math.ceil(d.labels.length / 7)); const marks = d.labels.map((l, i) => [l, i]).filter(([, i]) => i % every === 0 && (i === d.labels.length - 1 || d.labels.length - 1 - i >= every * 0.6 || d.labels.length < 8)); if (marks.at(-1)?.[1] !== d.labels.length - 1) marks.push([d.labels.at(-1), d.labels.length - 1]);
    const data = JSON.stringify({ l: d.labels, s: d.series.map((s) => [s.name, s.values.map((v) => (Number.isFinite(v) ? [+(100 - ((v - lo) / span) * 100).toFixed(2), showValue(v, x.format, locale)] : null))]) });
    return `<div class="gu-line-chart" data-gu-line="${esc(data)}"><div class="gu-yaxis">${ticks.map((t) => `<span style="top:${(100 - ((t - lo) / span) * 100).toFixed(2)}%">${esc(short(t, x.format, locale))}</span>`).join('')}</div><div class="gu-area"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${ticks.map((t) => `<line class="gu-gridline" x1="0" x2="${W}" y1="${py(t).toFixed(1)}" y2="${py(t).toFixed(1)}"/>`).join('')}${d.series.length === 1 && lo >= 0 ? `<path class="gu-wash" d="${path(d.series[0].values)}L${W} ${H}L0 ${H}Z" style="fill:${SERIES_COLORS[0]}"/>` : ''}${d.series.map((s, k) => `<path class="gu-stroke" d="${path(s.values)}" style="stroke:${SERIES_COLORS[k]}"/>`).join('')}</svg>${d.series.map((s, k) => { const i = s.values.findLastIndex(Number.isFinite); return i < 0 ? '' : `<b class="gu-dot" style="left:${((px(i) / W) * 100).toFixed(2)}%;top:${((py(s.values[i]) / H) * 100).toFixed(2)}%;background:${SERIES_COLORS[k]}"></b>`; }).join('')}<div class="gu-cross hidden"></div><div class="gu-tip hidden"></div></div><div class="gu-xaxis">${marks.map(([l, i]) => `<span style="left:${((px(i) / W) * 100).toFixed(2)}%">${esc(l)}</span>`).join('')}</div>${x.axis?.label ? `<div class="gu-xname">${esc(x.axis.label)}</div>` : ''}</div>`;
  }
  const html = parts.map((x) => one(x)).join('');
  return { html, live, when };
}

// ------------------------------------------------------------------ what an answer says
// A form as a message: its template ("Plan a trip to {city} for {days} days"), or one line per field.
export function formMessage(fields, template, vars, locale) {
  const shown = (f) => { const v = Object.hasOwn(vars, f.id) ? vars[f.id] : f.value; if (f.options) { const name = (y) => f.options.find((o) => String(o.value) === String(y))?.label ?? String(y ?? ''); return f.multiple ? list(v).map(name).join(', ') : name(v); } if (f.type === 'toggle') return v ? 'yes' : 'no'; return typeof v === 'number' ? showValue(v, f.format, locale) : String(v ?? ''); };
  const byId = Object.fromEntries(fields.map((f) => [f.id, f]));
  const lines = () => fields.map((f) => [f.label || f.id, shown(f)]).filter(([, v]) => v !== '').map(([k, v]) => `- ${k.replace(/\s*[:?：？]\s*$/, '')}: ${v}`).join('\n');
  if (template) {
    const t = template.replace(/\{\{\s*([\p{L}\p{N}_]+)\s*\}\}|\{\s*([\p{L}\p{N}_]+)\s*\}/gu, (all, a, b) => { const key = a || b; return Object.hasOwn(byId, key) ? shown(byId[key]) : all; });
    if (t !== template || !fields.length) return fill(t, vars, locale).trim();
    return `${template.trim()}\n${lines()}`;
  }
  return lines();
}
export const controlsIn = (parts) => parts.flatMap((x) => [...(CONTROLS.has(x.type) ? [x] : []), ...controlsIn((x.items || []).flatMap((y) => (y?.type ? [y] : y?.items || [])))]);
export function formsIn(parts) { const out = []; const walk = (a) => { for (const x of a) { if (!x) continue; if (x.type === 'form') out.push(x); if (x.items) walk(x.items.flatMap((y) => (y?.type ? [y] : y?.items || []))); } }; walk(parts); return out; }

// ------------------------------------------------------------------ as plain Markdown
export function uiMarkdown(parts, values = {}, locale) {
  const f = (t) => fill(t, values, locale); const cell = (t) => f(t).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
  const link = (t, u) => (u ? `[${f(t)}](${u})` : f(t)); const pic = (src, cap) => (src ? `![${f(cap || '').replace(/[[\]]/g, '')}](${src})` : '');
  const table = (head, rows) => `| ${head.map((h) => cell(h) || ' ').join(' | ')} |\n|${head.map(() => ' --- |').join('')}\n${rows.map((r) => `| ${head.map((_, i) => cell(r[i] ?? '') || ' ').join(' | ')} |`).join('\n')}`;
  const indent = (t) => t.split('\n').map((l) => (l ? `    ${l}` : l)).join('\n'); const many = (a) => a.map(one).filter(Boolean).join('\n\n');
  const val = (x) => (Object.hasOwn(values, x.id) ? values[x.id] : x.value);
  const b = (x) => (x.url ? `[${f(x.label)}](${x.url})` : x.copy ? `\`${x.copy}\`` : f(x.label));
  function one(x) {
    if (x.when && !truthy(evaluate(x.when, values))) return '';
    const t = x.title ? `**${f(x.title)}**` : ''; const under = (body) => [t, body].filter(Boolean).join('\n\n');
    switch (x.type) {
      case 'group': case 'columns': case 'grid': case 'form': return under(many(x.items));
      case 'card': return [`**${link(x.title || '', x.url)}**${x.badge ? ` (${f(x.badge.label)})` : ''}`.replace(/^\*\*\*\*/, ''), f(x.subtitle), pic(x.image, x.title), many(x.items), x.actions.map(b).join(' · ')].filter((s) => s.trim()).join('\n\n');
      case 'tabs': case 'accordion': return under(x.items.map((y) => `**${f(y.title)}**\n\n${many(y.items)}`).join('\n\n'));
      case 'carousel': return under(many(x.items));
      case 'steps': return under(x.items.map((y, i) => `${i + 1}. ${y.title ? `**${f(y.title)}**` : ''}${y.time ? ` (${f(y.time)})` : ''}${y.items.length ? `\n${indent(many(y.items))}` : ''}`).join('\n'));
      case 'timeline': return under(x.items.map((y) => `- ${y.time ? `**${f(y.time)}** ` : ''}${f(y.title)}${y.items.length ? `\n${indent(many(y.items))}` : ''}`).join('\n'));
      case 'text': return f(x.text); case 'heading': return `**${f(x.text)}**`; case 'divider': return '---'; case 'image': return pic(x.src, x.caption);
      case 'list': return under(x.items.map((y, i) => `${x.numbered ? `${i + 1}.` : '-'} ${y.title ? `**${link(y.title, y.url)}**` : ''}${y.badge ? ` (${f(y.badge.label)})` : ''}${y.title && y.text ? ': ' : ''}${f(y.text)}${y.note ? `\n    *${f(y.note)}*` : ''}`).join('\n'));
      case 'table': return under(table(x.head.length ? x.head.map((h) => h.label) : x.rows[0].map(() => ''), x.rows));
      case 'stats': return under(x.items.map((y) => `- ${y.label ? `${f(y.label)}: ` : ''}**${f(y.value)}**${y.note ? ` (${f(y.note)})` : ''}`).join('\n'));
      case 'progress': return `${x.label ? `${f(x.label)}: ` : ''}${showValue(typeof x.value === 'number' ? x.value : evaluate(x.value, values), '', locale)}${x.max === 100 ? '%' : ` / ${x.max}`}`;
      case 'badges': return x.items.map((y) => f(y.label)).join(' · ');
      case 'callout': return `> ${[t, many(x.items)].filter(Boolean).join('\n\n').split('\n').join('\n> ')}`;
      case 'chart': { const d = chartData(x, values); return under(table([x.axis?.label || ' ', ...d.series.map((s) => s.name || x.title || ' ')], d.labels.map((l, i) => [l, ...d.series.map((s) => showValue(s.values[i], x.format, locale))]).filter((_, i, a) => a.length <= 24 || i % Math.ceil(a.length / 24) === 0))); }
      case 'value': return `${x.label ? `${f(x.label)}: ` : ''}**${showValue(evaluate(x.formula, values), x.format, locale)}**`;
      case 'slider': case 'number': return `${f(x.label)}: ${showValue(num(val(x)), x.format, locale)}`;
      case 'input': return `${f(x.label)}: ${val(x) || '…'}`; case 'toggle': return `${val(x) ? '[x]' : '[ ]'} ${f(x.label)}`;
      case 'select': case 'choices': return [x.label ? `**${f(x.label)}**` : '', x.options.map((y) => `- ${f(y.label)}${y.text ? `: ${f(y.text)}` : ''}`).join('\n')].filter(Boolean).join('\n\n');
      case 'button': return x.set ? '' : b(x); case 'buttons': return x.items.filter((y) => !y.set).map(b).join(' · ');
      case 'quiz': return under(x.questions.map((q, i) => `${x.questions.length > 1 ? `${i + 1}. ` : ''}**${f(q.question)}**\n${q.options.map((o, j) => `    - ${f(o.label)}${j === q.answer ? ' ✓' : ''}`).join('\n')}`).join('\n\n'));
      default: return '';
    }
  }
  return many(parts);
}
export const hasUi = (text) => [...String(text ?? '').matchAll(BLOCK)].some((m) => isUiFence(m[4]));
// A whole reply with its ui blocks as plain Markdown (one that cannot be read stays as it was written).
const BLOCK = /(^|\n)([ \t]*)(`{3,}|~{3,})[ \t]*([^\n`]*)\n([\s\S]*?)(?:\n[ \t]*\3[`~]*[ \t]*(?=\n|$)|$)/g;
export function withoutUi(text, valuesOf = () => ({})) {
  const s = String(text ?? ''); if (!/(?:```|~~~)/.test(s)) return s;
  let i = -1;
  return s.replace(BLOCK, (all, nl, _in, _f, info, body) => {
    if (!isUiFence(info)) return all;
    i++; const r = readUi(body, { partial: true });
    if (!r.ok || !r.parts.length) return /[{[]/.test(body) ? all : `${nl}${body}`; // (plain words in a ui block are shown as words)
    return `${nl}${uiMarkdown(r.parts, { ...firstValues(r.controls), ...valuesOf(i) })}\n`;
  });
}

// ------------------------------------------------------------------ what the models are told
export const UI_RULE = `- Interactive parts: when seeing, comparing, choosing or trying something beats reading about it, put a \`\`\`ui block in the reply. It holds JSON (one part, or a list of parts) and is drawn as real interface. Parts, each with "type":
  list {numbered, items:[{image,title,badge,text,note,url}]} for rankings and recommendations · table {columns,rows} · columns / grid {items} · card {title,subtitle,badge,image,text,items,actions} · tabs {tabs:[{label,text,items}]} · accordion, steps, timeline {items:[{title,time,text}]} · carousel {items} · stats {items:[{label,value,note}]} · chart {kind:"bar"|"line",labels,series:[{name,values}]} · callout, progress, badges, text {text} (Markdown)
  choices {label,options,multiple} asks the user and sends the pick · buttons {items:[{label,send|url}]} for next steps · form {items,submit} · quiz {question,options,answer,explain}
  slider {id,label,min,max,step,value,unit}, number, select, toggle, input hold a value; value {label,formula,format} and {{formula}} in any text show live results from their ids, so a calculator is sliders plus {"type":"value","label":"Monthly","formula":"price*(1+rate/100)/12","format":"$"}. A line chart can plot a formula: "x":{"from":0,"to":30},"series":[{"name":"Savings","formula":"start*(1+rate/100)^x"}].
  A quick question still gets a plain sentence, and prose stays prose: use one block, sometimes two, where it earns its place, with a line of text before it. Valid JSON, double quotes, no HTML.`;
// "Make me a tip calculator right here in the chat": wanted as an interactive part of the reply, not as an app in files.
// Small models reach for write_file, so such a message gets a note beside it.
const IN_CHAT = /\b(?:right here|in (?:the|this|our|your) (?:chat|message|reply|answer|conversation)|inside (?:the|this) chat|in[- ]?chat|interactive(?:ly)?|di (?:chat|sini)|langsung di ?sini|interaktif|(?:aqu[ií]|en (?:el|este) chat|no (?:chat|bate-papo)|neste chat|dans (?:le|ce) chat|ici m[eê]me|(?:hier )?im chat|direkt hier|interacti[fv][oae]?|interativ[oa]|interaktiv(?:e[snrm]?)?))(?!\p{L})|(?<!\p{L})(?:в (?:этом )?чат\p{L}*|прямо здесь|интерактивн\p{L}*)|チャット(?:の中)?で|ここで|インタラクティブ|채팅(?:창)?에서|여기(?:서|에)|대화형|인터랙티브|(?:在)?(?:聊天|对话)(?:里|中)|就在这里|互动|交互/iu;
const IN_FILES = /\b(?:web ?sites?|web ?pages?|landing page|html|css|react|component|files?|folders?|repo|project|python|script|exe|installer|deploy|server|powerpoint|slides?|presentation|spreadsheet|excel)\b/i;
export const asksForUi = (text) => { const t = String(text || ''); return t.length < 600 && IN_CHAT.test(t) && !IN_FILES.test(t); };
export const UI_NOTE = '[The user wants this inside the chat. Answer with one line of text and a ```ui block (JSON, drawn as real interface): no files, no HTML, no tools. For a calculator: [{"type":"slider","id":"bill","label":"Bill","min":0,"max":300,"value":50,"unit":"$"},{"type":"slider","id":"tip","label":"Tip","min":0,"max":30,"value":15,"unit":"%"},{"type":"value","label":"Total","formula":"bill*(1+tip/100)","format":"$ 2"}]. For a question to pick from: {"type":"choices","label":"…","options":["…","…"]}. For a quiz: {"type":"quiz","question":"…","options":["…","…"],"answer":"…","explain":"…"}.]';
export const UI_RULE_LEAN = '- To compare, rank, let the user pick, or make something to play with, put a ```ui block in the reply: JSON with "type", drawn as real interface. list {numbered,items:[{title,badge,text,note}]}, table {columns,rows}, tabs {tabs:[{label,text}]}, stats {items:[{label,value}]}, choices {label,options}, quiz {question,options,answer}, slider {id,label,min,max,value} with value {label,formula}. Example: ```ui\n{"type":"choices","label":"Which one?","options":["Tea","Coffee"]}\n``` A quick question stays plain text.';
