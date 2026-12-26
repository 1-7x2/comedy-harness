// Puts all modules of a side of Comedy Chat into one file. The page and the server are about 640 small files, and Android's
// web view asks its other half about each one: 20 to 30 ms on a slow phone, 18 seconds for a start. In one file it is one.
//   node --expose-internals android/bundle.mjs page|server     (android/files.mjs starts it; prints the file)
//
// Every module stays as it is, line by line, in a function of its own; only its import and export words change:
//   import { a } from './x.js'     const { a } = the exports of x.js, once x.js has run
//   … when "a" can still change, or the two import each other: every "a" in the text becomes "x.a", so it is always the
//   newest value, as the language says it is
//   export const b = 1             const b = 1, and "b" is asked for by name whenever somebody reads it
// Modules run in the order the language gives them, each once; import('…') runs its part when it is called.
// The parser is Node's own (acorn), so there is nothing to install.
import { createRequire } from 'node:module';
import { sourcesOf } from './files.mjs';

const acorn = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn');
const names = (p, out = []) => { if (!p) return out; if (p.type === 'Identifier') out.push(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach((x) => names(x.value || x.argument, out)); else if (p.type === 'ArrayPattern') p.elements.forEach((x) => names(x, out)); else if (p.type === 'RestElement') names(p.argument, out); else if (p.type === 'AssignmentPattern') names(p.left, out); return out; };
const kids = (n) => { const out = []; for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) { for (const x of v) if (x?.type) out.push(x); } else if (v?.type) out.push(v); } return out; };
const isFn = (n) => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);

// Every place where a name of the module's own top level (or an import) is used: f(node, parent, isWritten)
function uses(ast, wanted, f) {
  const declared = (n, set) => { // the names a block or function gives new meaning to
    if (n.type === 'VariableDeclaration') n.declarations.forEach((d) => names(d.id).forEach((x) => set.add(x))); else if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) set.add(n.id.name);
  };
  const vars = (n, set) => { for (const k of kids(n)) { if (isFn(k)) continue; if (k.type === 'VariableDeclaration' && k.kind === 'var') declared(k, set); vars(k, set); } };
  const go = (n, scopes, parent, written) => {
    if (n.type === 'Identifier') { if (wanted.has(n.name) && !scopes.some((s) => s.has(n.name))) f(n, parent, written); return; }
    let inner = scopes; const add = (set) => { if (set.size) inner = [...inner, set]; };
    if (isFn(n)) { const set = new Set(); n.params.forEach((p) => names(p).forEach((x) => set.add(x))); if (n.type === 'FunctionExpression' && n.id) set.add(n.id.name); if (n.body.type === 'BlockStatement') vars(n.body, set); add(set); n.params.forEach((p) => go(p, inner, n, false)); go(n.body, inner, n, false); return; }
    if (n.type === 'ClassExpression' && n.id) add(new Set([n.id.name]));
    if (n.type === 'BlockStatement' || n.type === 'StaticBlock' || n.type === 'SwitchStatement') { const set = new Set(); (n.type === 'SwitchStatement' ? n.cases.flatMap((c) => c.consequent) : n.body).forEach((x) => { if (x.type !== 'VariableDeclaration' || x.kind !== 'var') declared(x, set); }); add(set); }
    if (/^For/.test(n.type)) { const d = n.init || n.left; if (d?.type === 'VariableDeclaration' && d.kind !== 'var') { const set = new Set(); declared(d, set); add(set); } }
    if (n.type === 'CatchClause' && n.param) add(new Set(names(n.param)));
    switch (n.type) {
      case 'MemberExpression': go(n.object, inner, n, false); if (n.computed) go(n.property, inner, n, false); return;
      case 'Property': if (n.computed) go(n.key, inner, n, false); go(n.value, inner, n, written); return;
      case 'MethodDefinition': case 'PropertyDefinition': if (n.computed) go(n.key, inner, n, false); if (n.value) go(n.value, inner, n, false); return;
      case 'LabeledStatement': go(n.body, inner, n, false); return; case 'BreakStatement': case 'ContinueStatement': case 'ImportDeclaration': case 'MetaProperty': case 'ExportAllDeclaration': return;
      case 'ExportNamedDeclaration': if (n.declaration) go(n.declaration, inner, n, false); return; case 'ExportDefaultDeclaration': go(n.declaration, inner, n, false); return;
      case 'VariableDeclarator': if (n.id.type !== 'Identifier') go(n.id, inner, n, false); if (n.init) go(n.init, inner, n, false); return;
      case 'ClassDeclaration': case 'ClassExpression': if (n.superClass) go(n.superClass, inner, n, false); go(n.body, inner, n, false); return;
      case 'AssignmentExpression': go(n.left, inner, n, true); go(n.right, inner, n, false); return; case 'UpdateExpression': go(n.argument, inner, n, true); return;
      case 'ForInStatement': case 'ForOfStatement': go(n.left, inner, n, n.left.type !== 'VariableDeclaration'); go(n.right, inner, n, false); go(n.body, inner, n, false); return;
      case 'ArrayPattern': case 'ObjectPattern': case 'RestElement': for (const k of kids(n)) go(k, inner, n, written); return; case 'AssignmentPattern': go(n.left, inner, n, written); go(n.right, inner, n, false); return;
      default: for (const k of kids(n)) go(k, inner, n, false);
    }
  };
  go(ast, [], null, false);
}

export function bundle({ starts, sources, link }) {
  const mods = new Map(); let count = 0;
  for (const [at, text] of Object.entries(sources)) {
    const ast = acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true }); const m = { at, text, id: count++, ast, deps: [], ins: new Map(), outs: new Map(), stars: [], changes: new Set(), waits: false }; mods.set(at, m);
    const dep = (s) => { const to = link(at, s); if (!to || !(to in sources)) throw new Error(`${at} imports ${s}, which isn’t there`); if (!m.deps.includes(to)) m.deps.push(to); return to; };
    for (const n of ast.body) {
      if (n.type === 'ImportDeclaration') { const from = dep(n.source.value); for (const s of n.specifiers) m.ins.set(s.local.name, { from, name: s.type === 'ImportDefaultSpecifier' ? 'default' : s.type === 'ImportNamespaceSpecifier' ? '*' : s.imported.name ?? s.imported.value }); }
      else if (n.type === 'ExportAllDeclaration') { const from = dep(n.source.value); if (n.exported) m.outs.set(n.exported.name ?? n.exported.value, { from, name: '*' }); else m.stars.push(from); }
      else if (n.type === 'ExportDefaultDeclaration') m.outs.set('default', { local: n.declaration.id && /Declaration$/.test(n.declaration.type) ? n.declaration.id.name : '__default' });
      else if (n.type === 'ExportNamedDeclaration') { const from = n.source ? dep(n.source.value) : ''; if (n.declaration) for (const x of n.declaration.type === 'VariableDeclaration' ? n.declaration.declarations.flatMap((d) => names(d.id)) : [n.declaration.id.name]) m.outs.set(x, { local: x }); for (const s of n.specifiers) { const l = s.local.name ?? s.local.value; m.outs.set(s.exported.name ?? s.exported.value, from ? { from, name: l } : { local: l }); } }
    }
    const look = (n, deep) => { if (!deep && (n.type === 'AwaitExpression' || (n.type === 'ForOfStatement' && n.await))) m.waits = true; for (const k of kids(n)) look(k, deep || isFn(k)); }; look(ast, false);
    uses(ast, new Set([...m.outs.values()].filter((x) => x.local).map((x) => x.local)), (n, p, written) => { if (written) m.changes.add(n.name); });
  }
  // "export *": the names of the other one, unless this one has them itself. An import that is exported again: where it is from.
  const outsOf = (at, seen = new Set()) => { if (seen.has(at)) return new Map(); seen.add(at); const m = mods.get(at); const all = new Map(); for (const s of m.stars) for (const [n] of outsOf(s, seen)) if (n !== 'default' && !all.has(n)) all.set(n, { from: s, name: n }); for (const [n, x] of m.outs) all.set(n, x); return all; };
  for (const m of mods.values()) m.all = outsOf(m.at);
  const origin = (at, name, deep = 0) => { const x = mods.get(at).all.get(name); if (!x) throw new Error(`${at} has no export called ${name}`); if (deep > 50) return { at, local: null }; if (x.from) return x.name === '*' ? { at: x.from, name: '*' } : origin(x.from, x.name, deep + 1); const i = mods.get(at).ins.get(x.local); return i ? (i.name === '*' ? { at: i.from, name: '*' } : origin(i.from, i.name, deep + 1)) : { at, local: x.local }; };
  // Which ones import each other in a circle (Tarjan), without going deep into the stack
  const ring = new Map(); { let n = 0; const num = new Map(); const low = new Map(); const stack = []; const on = new Set(); for (const s of mods.keys()) { if (num.has(s)) continue; const work = [[s, 0]]; while (work.length) { const top = work.at(-1); const [v, i] = top; if (i === 0) { num.set(v, n); low.set(v, n++); stack.push(v); on.add(v); } const d = mods.get(v).deps; if (i < d.length) { top[1]++; const w = d[i]; if (!num.has(w)) work.push([w, 0]); else if (on.has(w)) low.set(v, Math.min(low.get(v), num.get(w))); continue; } work.pop(); if (work.length) { const u = work.at(-1)[0]; low.set(u, Math.min(low.get(u), low.get(v))); } if (low.get(v) === num.get(v)) { let w; do { w = stack.pop(); on.delete(w); ring.set(w, v); } while (w !== v); } } } }

  const word = (s) => (/^[A-Za-z_$][\w$]*$/.test(s) ? s : JSON.stringify(s)); const parts = []; const info = { modules: mods.size, live: 0 };
  for (const m of mods.values()) {
    const cuts = []; const cut = (a, b, by = '') => cuts.push([a, b, by]); const blank = (a, b) => cut(a, b, m.text.slice(a, b).replace(/[^\n]/g, '')); const at = (to) => `$${m.deps.indexOf(to)}`; // (lines stay where they are)
    for (const n of m.ast.body) {
      if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration' || (n.type === 'ExportNamedDeclaration' && !n.declaration)) blank(n.start, n.end);
      else if (n.type === 'ExportNamedDeclaration') cut(n.start, n.declaration.start);
      else if (n.type === 'ExportDefaultDeclaration') cut(n.start, n.declaration.start, n.declaration.id && /Declaration$/.test(n.declaration.type) ? '' : 'const __default = '); else continue;
      if (n.type === 'ExportDefaultDeclaration' && !(n.declaration.id && /Declaration$/.test(n.declaration.type)) && m.text[n.end - 1] !== ';') cut(n.end, n.end, ';'); // (a function without a name is a value now)
    }
    const live = new Set(); const still = new Map(); const spaces = [];
    for (const [local, i] of m.ins) { if (i.name === '*') { spaces.push(`const ${local} = ${at(i.from)};`); continue; } const o = origin(i.from, i.name); if (o.name !== '*' && (ring.get(o.at) === ring.get(m.at) || ring.get(i.from) === ring.get(m.at) || mods.get(o.at).changes.has(o.local))) live.add(local); else still.set(i.from, [...(still.get(i.from) || []), i.name === local ? local : `${word(i.name)}: ${local}`]); }
    info.live += live.size;
    const ref = (l) => { const i = m.ins.get(l); return `${at(i.from)}${/^[A-Za-z_$][\w$]*$/.test(i.name) ? `.${i.name}` : `[${JSON.stringify(i.name)}]`}`; };
    if (live.size) uses(m.ast, live, (n, p) => { const r = ref(n.name); if (p?.type === 'Property' && p.shorthand) cut(n.start, n.end, `${n.name}: ${r}`); else cut(n.start, n.end, p?.type === 'CallExpression' && p.callee === n ? `(0, ${r})` : p?.type === 'TaggedTemplateExpression' ? `(0, ${r})` : r); });
    const walk = (n) => { if (n.type === 'ImportExpression' && n.source.type === 'Literal') { const to = link(m.at, n.source.value); if (to && to in sources) cut(n.start, n.end, `__late(${mods.get(to).id})`); } else if (n.type === 'MemberExpression' && n.object.type === 'MetaProperty' && n.property.name === 'url') cut(n.start, n.end, `(location.origin + ${JSON.stringify(m.at)})`); for (const k of kids(n)) walk(k); }; walk(m.ast);
    let text = ''; let from = 0; for (const [a, b, by] of cuts.sort((x, y) => x[0] - y[0] || x[1] - y[1])) { if (a < from) throw new Error(`${m.at}: two changes at one place`); text += m.text.slice(from, a) + by; from = b; } text += m.text.slice(from);
    const gives = [...m.all].map(([n, x]) => `${word(n)}: () => ${x.from ? (x.name === '*' ? at(x.from) : `${at(x.from)}${/^[A-Za-z_$][\w$]*$/.test(x.name) ? `.${x.name}` : `[${JSON.stringify(x.name)}]`}`) : m.ins.has(x.local) ? (m.ins.get(x.local).name === '*' ? at(m.ins.get(x.local).from) : ref(x.local)) : x.local}`);
    parts.push(`__mod(${m.id}, [${m.deps.map((d) => mods.get(d).id).join(', ')}], ${m.waits ? 'async ' : ''}function (__give${m.deps.map((d, i) => `, $${i}`).join('')}) { 'use strict'; __give({ ${gives.join(', ')} }); ${spaces.join(' ')}${[...still].map(([d, l]) => `const { ${l.join(', ')} } = ${at(d)};`).join(' ')} // ${m.at}\n${text.replace(/^#!.*/, '')}\n});`);
  }
  // An export is read through a getter, so it is always the newest value, and before its line has run it is an error, as in
  // the language. A module runs after the ones it imports; one in a circle that has begun already isn't waited for.
  const head = `(() => { const all = []; const __mod = (id, deps, run) => { all[id] = { deps, run, out: Object.create(null), begun: false }; };
const start = (id) => { const m = all[id]; if (m.begun) return m.wait; m.begun = true; const waits = []; for (const d of m.deps) { const w = start(d); if (w) waits.push(w); } const go = () => m.run.call(undefined, (gives) => { for (const n of Object.keys(gives)) Object.defineProperty(m.out, n, { get: gives[n], enumerable: true }); }, ...m.deps.map((d) => all[d].out)); m.wait = waits.length ? Promise.all(waits).then(go) : go(); return m.wait; };
const __late = async (id) => { await start(id); return all[id].out; };\n`;
  return { code: `${head}${parts.join('\n')}\nfor (const id of [${starts.map((s) => mods.get(s).id).join(', ')}]) { try { Promise.resolve(start(id)).catch((e) => { console.error(e); }); } catch (e) { console.error(e); } }\n})();\n`, info };
}

if (process.argv[2]) { const side = sourcesOf(process.argv[2], process.argv[3]); const { code, info } = bundle(side); process.stderr.write(`${process.argv[2]}: ${info.modules} modules, ${info.live} names that can change\n`); process.stdout.write(code); }
