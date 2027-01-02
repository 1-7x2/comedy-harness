// What Word, Excel and PowerPoint files have in common for lib/officehtml.js and lib/slidehtml.js: their XML as a tree, the files a part points to,
// and a picture. Each one has an address of its own on the page (files.parts, for servePage in lib/pagepdf.js), so a logo on forty slides is
// there once.
import { decodeEntities } from './extract.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// ---- XML as a tree: { n: name, a: attributes, c: [nodes and texts] }
const TAG = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<[?!][^>]*>/g;
export function tree(xml) {
  const root = { n: '', a: {}, c: [] }; const stack = [root]; let at = 0; const s = String(xml || '');
  for (const m of s.matchAll(TAG)) {
    const top = stack.at(-1); if (m.index > at) top.c.push(decodeEntities(s.slice(at, m.index))); at = m.index + m[0].length; if (m[5] !== undefined) { top.c.push(m[5]); continue; } if (!m[2]) continue;
    if (m[1]) { for (let i = stack.length - 1; i > 0; i--) if (stack[i].n === m[2]) { stack.length = i; break; } continue; }
    const a = {}; for (const [, k, x, y] of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[k] = decodeEntities(x ?? y); const node = { n: m[2], a, c: [] }; top.c.push(node); if (!m[4]) stack.push(node);
  }
  return root;
}
export const kids = (x, ...names) => (x?.c || []).filter((k) => k.n && (!names.length || names.includes(k.n))); export const kid = (x, ...names) => names.reduce((y, n) => kids(y, n)[0], x);
export function* all(x, ...names) { for (const k of x?.c || []) if (k.n) { if (names.includes(k.n)) yield k; else yield* all(k, ...names); } }
export const words = (x) => (x?.c || []).map((k) => (typeof k === 'string' ? k : words(k))).join('');
export const on = (v) => v !== undefined && !/^(?:0|false|off|none)$/i.test(v);
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };
// The files a part points to: id -> { file } or { url }
export function links(read, part) { const cut = part.lastIndexOf('/'); const dir = part.slice(0, cut); const out = new Map(); for (const r of all(tree(read(`${dir}/_rels/${part.slice(cut + 1)}.rels`)), 'Relationship')) { const to = r.a.Target || ''; if (/^external$/i.test(r.a.TargetMode || '')) { out.set(r.a.Id, { url: to }); continue; } try { out.set(r.a.Id, { file: to.startsWith('/') ? to.slice(1) : decodeURIComponent(new URL(to, `http://x/${dir}/`).pathname.slice(1)) }); } catch { /* a broken one */ } } return out; }
export function picture(files, file, style = '') { const e = String(file || '').split('.').pop().toLowerCase(); const get = files.get(file); if (!get) return ''; if (!MIME[e]) return `<span class="no">[a picture in a format only Office shows: ${esc(file.split('/').pop())}]</span>`; return `<img src="${address(files, file, MIME[e], get)}" style="${style}" alt="">`; }
function address(files, file, type, get) { files.parts ||= new Map(); files.names ||= new Map(); if (!files.names.has(file)) { const name = `m/${files.names.size + 1}.${type.split('/')[1].replace(/\+.*/, '')}`; files.names.set(file, name); files.parts.set(name, { type, get }); } return files.names.get(file); }
export const EMU = 9525; // (of them to a pixel)
