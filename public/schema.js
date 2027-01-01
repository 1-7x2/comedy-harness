// Compact tool schemas: what a tool's JSON schema costs on the wire, cut down to what a model uses to make a call.
// Shared by the app (app.js) and the terminal CLI (cli.js).
//
// A tool schema is sent with every model request, every step of an agent turn. Most of it is for validators, not
// for the model: `additionalProperties: false`, regex patterns, `maximum: 9007199254740991`, `$schema`, titles, and
// unions spelled out case by case. REA's update_analysis_settings is 9.4 KB because each of its 28 settings is its own
// anyOf branch. A model needs names, types, which ones are required, the allowed values and a few words each.
//
// The compact form only ever drops or widens constraints, never adds them: every call the full schema accepts, the
// compact one accepts too, and the tool (REA, the server) still checks the real limits and answers with a clear error.
// Profiles:
//   full  only the metadata nobody reads ($schema, $id, $comment, title, examples)
//   lean  cloud models: also validator-only keywords, unions merged, nested descriptions cut to 160 characters
//   tiny  local models: also patterns, formats, size limits, deep nesting folded into one line, short descriptions;
//         every property gets one plain type (small-model templates and Ollama's tool parser expect exactly that)

// x-whole: a description that is worth its length, also for a small model (with the example in web_search's list, gemma4:e4b stopped
// copying the question; without it, it went on).
const META = new Set(['$schema', '$id', '$comment', 'title', 'examples', '$anchor', '$dynamicAnchor', 'x-whole']);
const VALIDATOR = new Set(['additionalProperties', 'unevaluatedProperties', 'unevaluatedItems', 'propertyNames', 'readOnly', 'writeOnly', 'deprecated',
  'contentMediaType', 'contentEncoding', 'contentSchema', 'dependentRequired', 'dependentSchemas', 'dependencies', 'if', 'then', 'else', 'not', 'patternProperties', 'multipleOf', 'uniqueItems']);
const SIZE = new Set(['minLength', 'maxLength', 'minItems', 'maxItems', 'minProperties', 'maxProperties', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum']);
const HUGE = 2 ** 31 - 1; // a bound this big (or 2^53 - 1) only says "any number"
const PRIMS = new Set(['string', 'number', 'integer', 'boolean', 'null']);
export const PROFILES = ['full', 'lean', 'tiny'];
// Description lengths: the tool's own (top), a required parameter's (nested), an optional one's (optional). REA's
// optional parameters carry 44 KB of the catalog's 53 KB of parameter notes; small models call with the required ones.
const LIMITS = { full: { nested: Infinity, optional: Infinity, top: Infinity, depth: Infinity }, lean: { nested: 160, optional: 160, top: 520, depth: Infinity }, tiny: { nested: 90, optional: 50, top: 260, depth: 3 } };

// Sentence-aware cut: whole sentences when they fit, else a clean word break with an ellipsis.
export function clipText(s, n) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (!Number.isFinite(n) || t.length <= n) return t;
  const stop = t.lastIndexOf('. ', n);
  if (stop > n * 0.5) return t.slice(0, stop + 1);
  const sp = t.lastIndexOf(' ', n - 1);
  return `${t.slice(0, sp > n * 0.6 ? sp : n - 1).replace(/[,;:\s]+$/, '')}…`;
}

// Local $ref ("#/$defs/x", "#/definitions/x") inlined, so dropping $defs never leaves a dangling reference.
function resolveRefs(sc, root, seen = new Set()) {
  if (Array.isArray(sc)) return sc.map((x) => resolveRefs(x, root, seen));
  if (!sc || typeof sc !== 'object') return sc;
  if (typeof sc.$ref === 'string' && sc.$ref.startsWith('#/')) {
    if (seen.has(sc.$ref)) return { type: 'object' }; // recursive: one level is enough for a model
    const target = sc.$ref.slice(2).split('/').reduce((o, k) => {
      if (!o || typeof o !== 'object') return undefined;
      let seg = k.replace(/~1/g, '/').replace(/~0/g, '~');
      try { seg = decodeURIComponent(seg); } catch { /* malformed percent-escape: look up raw segment */ }
      return Object.hasOwn(o, seg) ? o[seg] : undefined;
    }, root);
    const { $ref, ...rest } = sc;
    return target && typeof target === 'object' ? resolveRefs({ ...target, ...rest }, root, new Set([...seen, $ref])) : { ...rest };
  }
  const out = {};
  for (const [k, v] of Object.entries(sc)) out[k] = k === '$defs' || k === 'definitions' ? v : resolveRefs(v, root, seen);
  return out;
}

const typesOf = (sc) => (Array.isArray(sc?.type) ? sc.type : sc?.type ? [sc.type] : sc?.properties ? ['object'] : sc?.items ? ['array'] : []);
const isNullOnly = (sc) => sc && (sc.type === 'null' || (Array.isArray(sc.type) && sc.type.length === 1 && sc.type[0] === 'null') || sc.const === null);
const constList = (sc) => (sc && 'const' in sc ? [sc.const] : Array.isArray(sc?.enum) ? sc.enum : null);

// "Or null" put back on a merged schema (lean and full keep it; tiny gives one plain type, and leaving the property
// out says the same).
function withNull(sc) {
  if (!sc || typeof sc !== 'object') return sc;
  if (Array.isArray(sc.enum)) return { ...sc, enum: sc.enum.includes(null) ? sc.enum : [...sc.enum, null], ...(sc.type ? { type: [...new Set([...(Array.isArray(sc.type) ? sc.type : [sc.type]), 'null'])] } : {}) };
  if (sc.type) return { ...sc, type: [...new Set([...(Array.isArray(sc.type) ? sc.type : [sc.type]), 'null'])] };
  if (sc.anyOf) return { ...sc, anyOf: [...sc.anyOf, { type: 'null' }] };
  return sc; // no type at all: already accepts null
}
// Several alternatives (anyOf / oneOf members, or the same property across union branches) as one schema that
// accepts all of them.
function mergeAlternatives(list, profile) {
  const hadNull = list.some((x) => isNullOnly(x) || (Array.isArray(x?.type) && x.type.includes('null')) || (Array.isArray(x?.enum) && x.enum.includes(null)));
  const merged = mergeNonNull(list, profile);
  return hadNull && profile !== 'tiny' ? withNull(merged) : merged;
}
function mergeNonNull(list, profile) {
  const alts = list.filter((x) => x && typeof x === 'object' && !isNullOnly(x));
  if (!alts.length) return list.length ? { type: 'null' } : {};
  if (alts.length === 1) return alts[0];
  // All fixed values: one enum.
  const consts = alts.map(constList);
  if (consts.every((c) => c && c.every((v) => v === null || PRIMS.has(typeof v === 'number' ? 'number' : typeof v)))) {
    const values = [...new Set(consts.flat())];
    const type = [...new Set(values.map((v) => (typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'number') : typeof v)))];
    const desc = alts.map((a) => a.description).find(Boolean);
    return { type: type.length === 1 ? type[0] : profile === 'tiny' ? type[0] : type, enum: values, ...(desc ? { description: desc } : {}) };
  }
  const types = [...new Set(alts.flatMap(typesOf))];
  // Objects (a tagged union: each branch fixes "setting" or "kind" to one value): one object with every property,
  // the tag as an enum, and only the properties every branch requires still required.
  if (types.length === 1 && types[0] === 'object' && alts.every((a) => a.properties)) {
    const names = [...new Set(alts.flatMap((a) => Object.keys(a.properties)))];
    const properties = {};
    for (const n of names) properties[n] = mergeAlternatives(alts.filter((a) => Object.hasOwn(a.properties, n)).map((a) => a.properties[n]), profile);
    const required = names.filter((n) => alts.every((a) => (a.required || []).includes(n)));
    const desc = alts.map((a) => a.description).find(Boolean);
    return { type: 'object', ...(desc ? { description: desc } : {}), properties, ...(required.length ? { required } : {}) };
  }
  if (types.length === 1 && types[0] === 'array') {
    const items = alts.map((a) => a.items).filter(Boolean);
    const desc = alts.map((a) => a.description).find(Boolean);
    return { type: 'array', ...(desc ? { description: desc } : {}), ...(items.length ? { items: mergeAlternatives(items, profile) } : {}) };
  }
  if (types.length === 1) { // same primitive type, different limits or patterns: the widest is no limit at all
    const enums = alts.map(constList);
    const desc = alts.map((a) => a.description).find(Boolean);
    return { type: types[0], ...(desc ? { description: desc } : {}), ...(enums.every(Boolean) ? { enum: [...new Set(enums.flat())] } : {}) };
  }
  // Different types (a path or a list of paths, a number or "auto"): lean keeps the union, tiny picks the first.
  const desc = alts.map((a) => a.description).find(Boolean);
  if (profile === 'tiny' || !types.length) return { ...(types[0] ? { type: types[0] } : {}), ...(desc ? { description: desc } : {}) };
  return { anyOf: alts.slice(0, 4).map((a) => { const { description, ...rest } = a; return rest; }), ...(desc ? { description: desc } : {}) };
}

// A one-line stand-in for an object nested too deep for a small model: its field names, required ones first.
const fieldsLine = (sc) => {
  const names = Object.keys(sc.properties || {});
  const req = new Set(sc.required || []);
  const list = [...names.filter((n) => req.has(n)), ...names.filter((n) => !req.has(n)).map((n) => `${n}?`)];
  return list.length ? `fields: ${list.slice(0, 12).join(', ')}${list.length > 12 ? ', …' : ''}` : '';
};

function walk(sc, profile, depth, optional = false) {
  if (Array.isArray(sc)) return sc.map((x) => walk(x, profile, depth));
  if (!sc || typeof sc !== 'object') return sc;
  const lim = LIMITS[profile];
  let node = sc;
  // Unions and intersections first, so what is left is one plain schema.
  if (profile !== 'full') {
    for (const key of ['anyOf', 'oneOf']) {
      if (Array.isArray(node[key])) {
        const { [key]: alts, ...rest } = node;
        const merged = mergeAlternatives(alts.map((a) => walk(a, profile, depth)), profile);
        node = { ...merged, ...rest, ...(rest.description || merged.description ? { description: rest.description || merged.description } : {}) };
      }
    }
    if (Array.isArray(node.allOf)) {
      const { allOf, ...rest } = node;
      const parts = allOf.map((a) => walk(a, profile, depth)).filter((a) => a && typeof a === 'object');
      const properties = Object.assign({}, ...parts.map((p) => p.properties || {}), rest.properties || {});
      const required = [...new Set([...parts.flatMap((p) => p.required || []), ...(rest.required || [])])];
      const base = Object.assign({}, ...parts.map(({ properties: _p, required: _r, ...x }) => x), rest);
      node = { ...base, ...(Object.keys(properties).length ? { properties } : {}), ...(required.length ? { required } : {}) };
    }
  }
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (META.has(k) || k === '$defs' || k === 'definitions') continue;
    if (profile !== 'full') {
      if (VALIDATOR.has(k) && !(k === 'additionalProperties' && v && typeof v === 'object' && profile === 'lean')) continue;
      if (SIZE.has(k)) {
        if (typeof v !== 'number' || Math.abs(v) >= HUGE) continue;
        if ((k === 'minLength' || k === 'minItems' || k === 'minProperties') && v <= 1) continue; // "not empty" is what the model does anyway
        if (profile === 'tiny' && !(k === 'minimum' || k === 'maximum') ) continue;
        if (profile === 'tiny' && Math.abs(v) > 100000) continue;
      }
      if (k === 'pattern' && (profile === 'tiny' || String(v).length > 48)) continue;
      if (k === 'format' && profile === 'tiny') continue;
      if (k === 'default' && (v === null || typeof v === 'object' || String(v).length > 40)) continue;
      if (k === 'const') { out.enum = [v]; continue; } // a single fixed value; enum is what every provider understands
    }
    if (k === 'description') {
      const d = node['x-whole'] ? clipText(v, Infinity) : clipText(v, depth === 0 ? lim.top : optional ? lim.optional : lim.nested);
      if (d && !(profile === 'tiny' && depth >= 3)) out.description = d;
      continue;
    }
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const req = new Set(Array.isArray(node.required) ? node.required : []);
      out.properties = Object.fromEntries(Object.entries(v).map(([p, s]) => [p, walk(s, profile, depth + 1, !req.has(p))]));
      continue;
    }
    if (k === 'items') { out.items = Array.isArray(v) ? (profile === 'full' ? v.map((x) => walk(x, profile, depth + 1)) : mergeAlternatives(v.map((x) => walk(x, profile, depth + 1)), profile)) : walk(v, profile, depth + 1); continue; }
    if (k === 'required') { if (Array.isArray(v) && v.length) out.required = [...new Set(v.map(String))]; continue; }
    out[k] = v && typeof v === 'object' ? walk(v, profile, depth + 1) : v;
  }
  if (profile === 'tiny') {
    if (Array.isArray(out.type)) out.type = out.type.find((t) => t !== 'null') || out.type[0]; // one plain type
    if (!out.type && out.properties) out.type = 'object';
    if (!out.type && out.items) out.type = 'array';
    if (!out.type && Array.isArray(out.enum)) out.type = typeof out.enum[0] === 'number' ? 'number' : typeof out.enum[0] === 'boolean' ? 'boolean' : 'string';
    if (out.type === 'object' && out.properties && depth >= lim.depth) { // too deep to spell out: name the fields instead
      const line = fieldsLine(out);
      return { type: 'object', ...(line || out.description ? { description: [clipText(out.description, 60), line].filter(Boolean).join('; ') } : {}) };
    }
  }
  if (out.required && out.properties) { out.required = out.required.filter((n) => Object.hasOwn(out.properties, n)); if (!out.required.length) delete out.required; }
  if (out.required && !out.properties) delete out.required;
  return out;
}

// The parameters schema of one tool in a profile. The top level is always { type: 'object', properties }, which every
// provider requires.
export function compactSchema(schema, profile = 'lean') {
  const p = PROFILES.includes(profile) ? profile : 'lean';
  const src = schema && typeof schema === 'object' && !Array.isArray(schema) ? schema : {};
  let out = walk(resolveRefs(src, src), p, 0);
  if (out.type !== 'object' || !out.properties) out = { ...out, type: 'object', properties: out.properties || {} };
  if (p !== 'full') delete out.additionalProperties;
  return out;
}

// One tool, compacted and remembered (the same definition object is compacted once per profile). Descriptions are
// cut only for tools from outside (REA and other MCP servers): Comedy Harness's own were written for small models.
const memo = new WeakMap();
export function compactTool(def, profile = 'lean', { external = /^rea_/.test(def?.name || '') } = {}) {
  if (!def || typeof def !== 'object') return def;
  const key = def.parameters && typeof def.parameters === 'object' ? def.parameters : def;
  let byProfile = memo.get(key);
  if (!byProfile) { byProfile = new Map(); memo.set(key, byProfile); }
  const id = `${profile}|${external ? 1 : 0}|${def.name}|${String(def.description || '').length}`;
  if (!byProfile.has(id)) {
    const description = external ? clipText(def.description, LIMITS[PROFILES.includes(profile) ? profile : 'lean'].top) : String(def.description || '');
    byProfile.set(id, { name: def.name, description, parameters: compactSchema(def.parameters, profile) });
  }
  return byProfile.get(id);
}

// The profile for a model: local models get tiny, cloud models lean. settings.schemaProfile ("full", "lean", "tiny")
// overrides it, for comparing or for a provider that turns out to need the full schemas.
export function schemaProfile(model, override) {
  if (PROFILES.includes(override)) return override;
  return model?.provider === 'ollama' ? 'tiny' : 'lean';
}

// Tools in the OpenAI shape ({ type: 'function', function: {...} }) or bare ({ name, description, parameters }),
// compacted, in the same shape.
export function compactTools(tools, profile) {
  return (tools || []).map((t) => (t?.function ? { ...t, function: compactTool(t.function, profile) } : compactTool(t, profile)));
}
export const wireBytes = (tools) => JSON.stringify(tools || []).length;
