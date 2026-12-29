// A small JSON Schema check for structured answers (the CLI's --json-schema): type (and lists of types), required,
// properties, additionalProperties: false, items, enum, const, minLength/maxLength, minimum/maximum, minItems/maxItems,
// pattern, anyOf/oneOf. Returns the problems found ([] when it fits), each as "path: what is wrong".
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const fits = (t, v) => (t === 'number' ? typeof v === 'number' : t === 'integer' ? Number.isInteger(v) : typeOf(v) === t || (t === 'number' && typeOf(v) === 'integer'));

export function checkJson(schema, value, at = '$', out = []) {
  if (!schema || typeof schema !== 'object' || out.length > 20) return out;
  if (schema.anyOf || schema.oneOf) {
    const opts = schema.anyOf || schema.oneOf;
    const hits = opts.filter((s) => !checkJson(s, value, at).length).length;
    if (schema.oneOf ? hits !== 1 : hits < 1) out.push(`${at}: matches none of the allowed shapes`);
    return out;
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => fits(t, value))) { out.push(`${at}: should be ${types.join(' or ')}, is ${typeOf(value)}`); return out; }
  }
  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) out.push(`${at}: should be ${JSON.stringify(schema.const)}`);
  if (Array.isArray(schema.enum) && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) out.push(`${at}: should be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`);
  if (typeof value === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) out.push(`${at}: shorter than ${schema.minLength} characters`);
    if (schema.maxLength != null && value.length > schema.maxLength) out.push(`${at}: longer than ${schema.maxLength} characters`);
    if (schema.pattern) { try { if (!new RegExp(schema.pattern).test(value)) out.push(`${at}: does not match ${schema.pattern}`); } catch { /* a bad pattern checks nothing */ } }
  }
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) out.push(`${at}: below ${schema.minimum}`);
    if (schema.maximum != null && value > schema.maximum) out.push(`${at}: above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) out.push(`${at}: fewer than ${schema.minItems} items`);
    if (schema.maxItems != null && value.length > schema.maxItems) out.push(`${at}: more than ${schema.maxItems} items`);
    if (schema.items) value.forEach((v, i) => checkJson(schema.items, v, `${at}[${i}]`, out));
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const k of schema.required || []) if (!Object.hasOwn(value, k)) out.push(`${at}.${k}: missing`);
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(value)) {
      if (Object.hasOwn(props, k)) checkJson(props[k], v, `${at}.${k}`, out);
      else if (schema.additionalProperties === false) out.push(`${at}.${k}: not allowed`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') checkJson(schema.additionalProperties, v, `${at}.${k}`, out);
    }
  }
  return out;
}
// The JSON in a reply: the whole reply, a ```json block, or the first {...} / [...] in it.
export function jsonIn(text) {
  const t = String(text || '').trim();
  const tries = [t, /```(?:json)?\s*([\s\S]*?)```/i.exec(t)?.[1], /[[{][\s\S]*[\]}]/.exec(t)?.[0]].filter(Boolean);
  for (const x of tries) { try { return { ok: true, value: JSON.parse(x) }; } catch { /* next */ } }
  return { ok: false, value: null };
}
