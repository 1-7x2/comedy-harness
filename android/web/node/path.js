// Node's path: the way of Linux (and Android), and Windows' for what the server says about other systems.
function make(win) {
  const sep = win ? '\\' : '/'; const cut = win ? /[\\/]+/ : /\/+/;
  const root = (p) => { if (!win) return p.startsWith('/') ? '/' : ''; const m = /^(?:[A-Za-z]:|[\\/]{2}[^\\/]+[\\/]+[^\\/]+)?[\\/]?/.exec(p)[0]; return m.replace(/\//g, '\\'); };
  const isAbsolute = (p) => (win ? /^(?:[A-Za-z]:)?[\\/]/.test(p) : p.startsWith('/'));
  const tidy = (rest, abs) => { const out = []; for (const x of rest.split(cut)) { if (!x || x === '.') continue; if (x === '..') { if (out.length && out.at(-1) !== '..') out.pop(); else if (!abs) out.push('..'); } else out.push(x); } return out.join(sep); };
  const normalize = (p) => { if (!p) return '.'; const r = root(p); const rest = p.slice(r.length); const abs = /[\\/]$/.test(r); const t = tidy(rest, abs); const end = (win ? /[\\/]$/ : /\/$/).test(rest) ? sep : ''; if (!t && !r) return `.${end}`; return r + t + (t ? end : ''); };
  const join = (...a) => { let s = a.filter((x) => { if (typeof x !== 'string') throw Object.assign(new TypeError(`The "path" argument must be of type string. Received ${x === null ? 'null' : typeof x}`), { code: 'ERR_INVALID_ARG_TYPE' }); return x; }).join(sep); if (win && !/^[\\/]{2}[^\\/]/.test(a.find(Boolean) || '')) s = s.replace(/^[\\/]{2,}/, sep); return s ? normalize(s) : '.'; };
  const cwd = () => (win ? 'C:\\' : globalThis.process?.cwd?.() || '/');
  const resolve = (...a) => { let p = ''; for (let i = a.length - 1; i >= -1 && !(p && isAbsolute(p)); i--) { const x = i >= 0 ? a[i] : cwd(); if (typeof x !== 'string') throw Object.assign(new TypeError(`The "path" argument must be of type string. Received ${typeof x}`), { code: 'ERR_INVALID_ARG_TYPE' }); if (x) p = p ? `${x}${sep}${p}` : x; } const n = normalize(p); return n.length > root(n).length ? n.replace(win ? /[\\/]+$/ : /\/+$/, '') : n; };
  const basename = (p, ext) => { const b = p.slice(root(p).length).split(cut).filter(Boolean).at(-1) || ''; return ext && b !== ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; };
  const extname = (p) => { const b = basename(p); const i = b.lastIndexOf('.'); return i > 0 && b !== '..' ? b.slice(i) : ''; };
  const dirname = (p) => { const r = root(p); const rest = p.slice(r.length).replace(win ? /[\\/]+$/ : /\/+$/, ''); const i = win ? Math.max(rest.lastIndexOf('\\'), rest.lastIndexOf('/')) : rest.lastIndexOf('/'); const own = p.slice(0, r.length); return i < 0 ? own || '.' : own + rest.slice(0, i); };
  const relative = (from, to) => { const a = resolve(from); const b = resolve(to); const same = (x, y) => (win ? x.toLowerCase() === y.toLowerCase() : x === y); if (same(a, b)) return ''; if (!same(root(a), root(b))) return b; const x = a.slice(root(a).length).split(cut).filter(Boolean); const y = b.slice(root(b).length).split(cut).filter(Boolean); let i = 0; while (i < x.length && i < y.length && same(x[i], y[i])) i++; return [...x.slice(i).map(() => '..'), ...y.slice(i)].join(sep); };
  const parse = (p) => { const base = basename(p); const ext = extname(p); const r = p.slice(0, root(p).length); return { root: r, dir: base ? (dirname(p) === '.' && !p.startsWith('.') ? '' : dirname(p)) : r, base, ext, name: ext ? base.slice(0, -ext.length) : base }; };
  const format = (o) => { const base = o.base || `${o.name || ''}${o.ext || ''}`; const dir = o.dir || o.root || ''; return dir ? (dir === o.root ? dir + base : dir + sep + base) : base; };
  return { sep, delimiter: win ? ';' : ':', isAbsolute, normalize, join, resolve, basename, extname, dirname, relative, parse, format, toNamespacedPath: (p) => p };
}
export const posix = make(false); export const win32 = make(true);
posix.posix = posix; posix.win32 = win32; win32.posix = posix; win32.win32 = win32;
export const { sep, delimiter, isAbsolute, normalize, join, resolve, basename, extname, dirname, relative, parse, format } = posix;
export default posix;
