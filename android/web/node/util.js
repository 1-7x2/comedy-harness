const custom = Symbol.for('nodejs.util.promisify.custom');
export const promisify = (f) => f[custom] || ((...a) => new Promise((ok, no) => { f(...a, (e, v) => (e ? no(e) : ok(v))); })); promisify.custom = custom;
export const inspect = (v) => { try { return typeof v === 'string' ? v : JSON.stringify(v, null, 2) ?? String(v); } catch { return String(v); } }; inspect.custom = Symbol.for('nodejs.util.inspect.custom');
export const format = (...a) => a.map(inspect).join(' '); export const isDeepStrictEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b); export const stripVTControlCharacters = (s) => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''); export const { TextDecoder, TextEncoder } = globalThis; export const types = {};
export default { promisify, inspect, format, isDeepStrictEqual, stripVTControlCharacters, TextDecoder, TextEncoder, types };
