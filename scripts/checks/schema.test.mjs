// Checks for public/schema.js (run: node --test scripts/checks). Not packaged.
// The promise to keep: a compact schema only drops or widens constraints. Every call the original schema accepts must
// still be accepted, so a model following the compact schema is never told "no" for a call that was fine, and the
// tool still checks the real limits itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { compactSchema, compactTool, compactTools, schemaProfile, clipText } from '../../public/schema.js';

// ---- a small JSON Schema validator (the keywords tool schemas use)
function valid(sc, v) {
  if (sc === true || sc === undefined || sc === null) return true;
  if (sc === false) return false;
  if (sc.anyOf && !sc.anyOf.some((x) => valid(x, v))) return false;
  if (sc.oneOf && !sc.oneOf.some((x) => valid(x, v))) return false; // exclusivity is not checked: we only need "accepted"
  if (sc.allOf && !sc.allOf.every((x) => valid(x, v))) return false;
  if ('const' in sc && JSON.stringify(sc.const) !== JSON.stringify(v)) return false;
  if (sc.enum && !sc.enum.some((e) => JSON.stringify(e) === JSON.stringify(v))) return false;
  const types = Array.isArray(sc.type) ? sc.type : sc.type ? [sc.type] : null;
  const typeOf = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : Number.isInteger(x) ? 'integer' : typeof x);
  if (types && !types.some((t) => t === typeOf(v) || (t === 'number' && typeOf(v) === 'integer'))) return false;
  if (typeof v === 'string') {
    if (sc.minLength != null && v.length < sc.minLength) return false;
    if (sc.maxLength != null && v.length > sc.maxLength) return false;
    if (sc.pattern && !new RegExp(sc.pattern, 'u').test(v)) return false;
  }
  if (typeof v === 'number') {
    if (sc.minimum != null && v < sc.minimum) return false;
    if (sc.maximum != null && v > sc.maximum) return false;
  }
  if (Array.isArray(v)) {
    if (sc.minItems != null && v.length < sc.minItems) return false;
    if (sc.maxItems != null && v.length > sc.maxItems) return false;
    if (sc.items && !v.every((x) => valid(sc.items, x))) return false;
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const r of sc.required || []) if (!(r in v)) return false;
    for (const [k, x] of Object.entries(v)) {
      if (sc.properties && k in sc.properties) { if (!valid(sc.properties[k], x)) return false; } else if (sc.additionalProperties === false) return false;
    }
  }
  return true;
}

// ---- random calls the ORIGINAL schema accepts (null when one cannot be made, e.g. a required regex pattern)
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function sample(sc, r, depth = 0) {
  if (!sc || typeof sc !== 'object' || depth > 6) return 'x';
  if ('const' in sc) return sc.const;
  if (sc.enum) return sc.enum[Math.floor(r() * sc.enum.length)];
  if (sc.allOf) { const { allOf, ...rest } = sc; return sample(allOf.reduce((a, b) => ({ ...a, ...b, properties: { ...(a.properties || {}), ...(b.properties || {}) }, required: [...(a.required || []), ...(b.required || [])] }), rest), r, depth + 1); }
  const alts = sc.anyOf || sc.oneOf;
  if (alts) { const a = alts[Math.floor(r() * alts.length)]; const { anyOf, oneOf, ...rest } = sc; return sample({ ...rest, ...a, properties: { ...(rest.properties || {}), ...(a.properties || {}) }, required: [...(rest.required || []), ...(a.required || [])] }, r, depth + 1); }
  const t = Array.isArray(sc.type) ? sc.type[Math.floor(r() * sc.type.length)] : sc.type || (sc.properties ? 'object' : sc.items ? 'array' : 'string');
  if (t === 'null') return null;
  if (t === 'boolean') return r() < 0.5;
  if (t === 'integer' || t === 'number') { const lo = sc.minimum ?? 0; const hi = Math.min(sc.maximum ?? lo + 50, lo + 50); return lo + Math.floor(r() * (hi - lo + 1)); }
  if (t === 'string') { if (sc.pattern) return undefined; const n = Math.max(sc.minLength || 1, 1); return 'a'.repeat(Math.min(n, sc.maxLength ?? n)); }
  if (t === 'array') { const n = sc.minItems || (r() < 0.5 ? 1 : 2); const out = []; for (let i = 0; i < n; i++) { const x = sample(sc.items || {}, r, depth + 1); if (x === undefined) return undefined; out.push(x); } return out; }
  if (t === 'object') {
    const o = {}; const req = new Set(sc.required || []);
    for (const [k, p] of Object.entries(sc.properties || {})) {
      if (!req.has(k) && r() < 0.5) continue;
      const x = sample(p, r, depth + 1);
      if (x === undefined) { if (req.has(k)) return undefined; continue; }
      o[k] = x;
    }
    return o;
  }
  return 'x';
}

const SAMPLES = [
  { type: 'object', $schema: 'https://json-schema.org/draft/2020-12/schema', additionalProperties: false, required: ['path'], properties: { path: { type: 'string', minLength: 1, description: 'A path' }, limit: { type: 'integer', minimum: 1, maximum: 9007199254740991 } } },
  { type: 'object', properties: { changes: { type: 'array', minItems: 1, maxItems: 28, items: { anyOf: [
    { type: 'object', properties: { setting: { type: 'string', const: 'a.timeout_ms' }, action: { type: 'string', const: 'set' }, value: { type: 'integer', minimum: 1, maximum: 2147483647 } }, required: ['setting', 'action', 'value'], additionalProperties: false },
    { type: 'object', properties: { setting: { type: 'string', const: 'b.max_bytes' }, action: { type: 'string', const: 'set' }, value: { anyOf: [{ type: 'integer', minimum: 1, maximum: 2047 }, { type: 'null' }] } }, required: ['setting', 'action', 'value'], additionalProperties: false },
    { type: 'object', properties: { setting: { type: 'string', enum: ['a.timeout_ms', 'b.max_bytes'] }, action: { type: 'string', const: 'reset' } }, required: ['setting', 'action'], additionalProperties: false },
  ] } } }, required: ['changes'] },
  { type: 'object', properties: { target: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] }, mode: { anyOf: [{ const: 'fast' }, { const: 'deep' }, { type: 'null' }] } }, required: ['target'] },
  { type: 'object', $defs: { pt: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'] } }, properties: { from: { $ref: '#/$defs/pt' }, to: { $ref: '#/$defs/pt' }, deep: { type: 'object', properties: { a: { type: 'object', properties: { b: { type: 'object', properties: { c: { type: 'object', properties: { d: { type: 'string' } } } } } } } } } }, required: ['from'] },
  { type: 'object', allOf: [{ properties: { a: { type: 'string' } }, required: ['a'] }, { properties: { b: { type: 'boolean' } } }] },
];

// The one thing tiny takes away on purpose: null. Each property gets one plain type, so "a number or null" becomes a
// number, and leaving an optional property out says what null said. (Nothing checks calls against the compact copy:
// call repair uses the full schema, and the tool checks its own.) So for tiny, null values in optional places are
// taken out of a sample before checking it, and a sample that needs null somewhere required is skipped.
function dropNulls(sc, v) {
  if (Array.isArray(v)) return v.some((x) => x === null) ? undefined : v.map((x) => dropNulls(sc?.items || {}, x));
  if (!v || typeof v !== 'object') return v;
  const req = new Set(sc?.required || []);
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (x === null) { if (req.has(k)) return undefined; continue; }
    const sub = dropNulls(sc?.properties?.[k] || {}, x);
    if (sub === undefined) return undefined;
    out[k] = sub;
  }
  return out;
}
const forProfile = (p, sc, v) => (p === 'tiny' ? dropNulls(sc, v) : v);
// Tiny's other deliberate narrowing: a property that may be one of several types ("a path, or a list of paths") gets
// the first one. Samples using another type there are skipped for tiny (the test below checks which type it keeps).
const tinyKeeps = (c, v) => Object.entries(v || {}).every(([k, x]) => {
  const t = c.properties?.[k]?.type;
  if (!t || typeof t !== 'string') return true;
  const got = x === null ? 'null' : Array.isArray(x) ? 'array' : Number.isInteger(x) ? 'integer' : typeof x;
  return t === got || (t === 'number' && got === 'integer') || (t === 'object' && got === 'object');
});

// The test's validator and sampler do not follow $ref: they get the original with its local references inlined.
function deref(sc, root = sc, seen = new Set()) {
  if (Array.isArray(sc)) return sc.map((x) => deref(x, root, seen));
  if (!sc || typeof sc !== 'object') return sc;
  if (typeof sc.$ref === 'string' && !seen.has(sc.$ref)) {
    const target = sc.$ref.slice(2).split('/').reduce((o, k) => o?.[k], root);
    const { $ref, ...rest } = sc;
    return deref({ ...target, ...rest }, root, new Set([...seen, $ref]));
  }
  return Object.fromEntries(Object.entries(sc).map(([k, v]) => [k, deref(v, root, seen)]));
}

test('compact schemas accept every call the original accepts (hand-made cases)', () => {
  for (const [i, raw] of SAMPLES.entries()) {
    const sc = deref(raw);
    for (const p of ['full', 'lean', 'tiny']) {
      const c = compactSchema(sc, p);
      assert.equal(c.type, 'object', `case ${i} ${p}: top level is an object`);
      assert.ok(c.properties && typeof c.properties === 'object', `case ${i} ${p}: has properties`);
      const r = rng(1000 + i);
      let made = 0;
      for (let k = 0; k < 300; k++) {
        const v0 = sample(sc, r);
        if (v0 === undefined || !valid(sc, v0)) continue;
        const v = forProfile(p, sc, v0);
        if (v === undefined || (p === 'tiny' && !tinyKeeps(c, v))) continue;
        made++;
        assert.ok(valid(c, v), `case ${i} ${p}: accepted by the original, refused by the compact schema: ${JSON.stringify(v)}\n${JSON.stringify(c)}`);
      }
      assert.ok(made > 20, `case ${i}: made enough valid samples (${made})`);
    }
  }
});

test('the tagged union becomes one object with an enum tag', () => {
  const c = compactSchema(SAMPLES[1], 'tiny');
  const item = c.properties.changes.items;
  assert.equal(item.type, 'object');
  assert.deepEqual(item.properties.setting.enum.sort(), ['a.timeout_ms', 'b.max_bytes']);
  assert.deepEqual(item.properties.action.enum.sort(), ['reset', 'set']);
  assert.equal(item.properties.value.type, 'integer');
  assert.deepEqual(item.required.sort(), ['action', 'setting'], 'value is not required in every branch');
  assert.ok(!JSON.stringify(c).includes('anyOf'), 'no unions left in tiny');
  assert.ok(!JSON.stringify(c).includes('2147483647'), 'no huge bounds');
});

test('tiny gives every property one plain type and folds deep nesting', () => {
  const c = compactSchema(SAMPLES[2], 'tiny');
  assert.equal(c.properties.target.type, 'string', 'the first of "string or array" is kept');
  assert.deepEqual(c.properties.mode.enum, ['fast', 'deep']);
  const d = compactSchema(SAMPLES[3], 'tiny');
  assert.equal(d.properties.from.properties.x.type, 'number', '$ref inlined');
  assert.ok(!JSON.stringify(d).includes('$defs') && !JSON.stringify(d).includes('$ref'));
  assert.equal(d.properties.deep.properties.a.properties.b.type, 'object');
  assert.match(d.properties.deep.properties.a.properties.b.description, /fields: c\?/);
  const l = compactSchema(SAMPLES[2], 'lean');
  assert.ok(l.properties.target.anyOf, 'lean keeps a union of different types');
});

test('allOf is merged and required kept', () => {
  const c = compactSchema(SAMPLES[4], 'lean');
  assert.deepEqual(Object.keys(c.properties).sort(), ['a', 'b']);
  assert.deepEqual(c.required, ['a']);
});

test("Comedy Harness's own descriptions are never cut; REA's are", () => {
  const long = 'Word '.repeat(200);
  assert.equal(compactTool({ name: 'edit_file', description: long, parameters: SAMPLES[0] }, 'tiny').description, long);
  assert.ok(compactTool({ name: 'rea_x', description: long, parameters: SAMPLES[0] }, 'tiny').description.length <= 260);
  assert.equal(compactTools([{ type: 'function', function: { name: 'a', description: 'd', parameters: SAMPLES[0] } }], 'tiny')[0].type, 'function');
});

test('profile per model, with the settings override', () => {
  assert.equal(schemaProfile({ provider: 'ollama' }), 'tiny');
  assert.equal(schemaProfile({ provider: 'openrouter' }), 'lean');
  assert.equal(schemaProfile({ provider: 'ollama' }, 'full'), 'full');
  assert.equal(schemaProfile({ provider: 'ollama' }, 'nonsense'), 'tiny');
});

test('clipText keeps whole sentences', () => {
  assert.equal(clipText('One two three. Four five six.', 16), 'One two three.');
  assert.equal(clipText('One. Two three four five six.', 12), 'One. Two…', 'a stop too early is not used: a word break instead');
  assert.equal(clipText('short', 50), 'short');
  assert.ok(clipText('a very long sentence without any stop at all in it', 20).endsWith('…'));
});

// The real thing: every installed REA tool, when its catalog is cached on this PC.
const catalogFile = [process.env.COMEDY_REA_CATALOG, process.env.APPDATA && path.join(process.env.APPDATA, 'Comedy Harness', 'data', 'rea-catalog.json'), path.join(os.homedir(), 'AppData', 'Roaming', 'Comedy Harness', 'data', 'rea-catalog.json')].filter(Boolean).find((f) => fs.existsSync(f));
test('every REA tool: compact schemas accept what REA accepts', { skip: !catalogFile && 'no cached REA catalog on this PC' }, () => {
  const tools = JSON.parse(fs.readFileSync(catalogFile, 'utf8')).tools;
  let checked = 0;
  for (const [i, t] of tools.entries()) {
    const sc = t.inputSchema || { type: 'object', properties: {} };
    for (const p of ['lean', 'tiny']) {
      const c = compactSchema(sc, p);
      const r = rng(i * 7 + (p === 'tiny' ? 1 : 0));
      for (let k = 0; k < 40; k++) {
        const v0 = sample(sc, r);
        if (v0 === undefined || !valid(sc, v0)) continue;
        const v = forProfile(p, sc, v0);
        if (v === undefined || (p === 'tiny' && !tinyKeeps(c, v))) continue;
        checked++;
        assert.ok(valid(c, v), `${t.name} (${p}): REA accepts ${JSON.stringify(v).slice(0, 300)} but the compact schema refuses it`);
      }
    }
  }
  assert.ok(checked > 5000, `checked ${checked} calls`);
});
