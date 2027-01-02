// A picture of the user's own inside another one (roadmap item T89): edit_image takes one that is attached to the chat, and create_image takes the
// files and the attached pictures that stand in its drawing: <image href="photo.jpg">, <img src="Image 1">, url(back.png) in the css. Before, they
// were simply missing in the result. Shared by the window, the terminal and the server.
import { findPicture } from './lookback.js';

const PICTURE = /\.(?:png|jpe?g|jfif|gif|webp|bmp|avif|svg)$/i; const NUMBERED = /^(?:image|img|picture|pic|photo|shot|screenshot)\s*#?\s*\d{1,4}$/i;
const IN_TAG = /(<(?:image|img|source|video|input|feImage|use)\b[^>]*?\s(?:xlink:href|href|src|poster)\s*=\s*)(["'])([^"'<>]+)\2/gi; const IN_CSS = /(url\(\s*)(["']?)([^"')]+)\2(\s*\))/gi;
const plain = (s) => String(s).replace(/&amp;/g, '&').trim(); const ours = (s) => !/^(?:data:|https?:|blob:|about:|#|\/vendor\/|\/assets\/)/i.test(s) && (PICTURE.test(s.split(/[?#]/)[0]) || NUMBERED.test(s));
// Every address in a drawing, each once, as it stands there. And the pictures among them.
function addresses(args = {}) { const out = new Set(); for (const t of [args.svg, args.html, args.css]) if (typeof t === 'string') for (const re of [IN_TAG, IN_CSS]) for (const m of t.matchAll(re)) out.add(plain(m[3])); return [...out]; }
export const drawnPictures = (args) => addresses(args).filter(ours);
// A stand-in from the web where the user's own photo belongs: "https://via.placeholder.com/300x300?text=Family+Photo", wrote qwen3.5:4b (2027-01-02), and
// then it searched the web for a family. A drawing loads nothing from there anyway, so what is attached to the chat takes its place.
const STAND_IN = /^https?:\/\/(?:[\w-]+\.)*(?:placeholder\.com|placehold\.(?:co|it|jp)|dummyimage\.com|picsum\.photos|placekitten\.com|loremflickr\.com|source\.unsplash\.com|example\.(?:com|org|net))\//i;
// The same drawing with another address for each of them. to: Map(as it stood -> what goes there)
export const withPictures = (text, to) => (typeof text !== 'string' ? text : text.replace(IN_TAG, (all, a, q, s) => (to.has(plain(s)) ? `${a}"${to.get(plain(s))}"` : all)).replace(IN_CSS, (all, a, q, s, z) => (to.has(plain(s)) ? `${a}"${to.get(plain(s))}"${z}` : all)));
// (a name with a folder in it is a file; "Image 1" and "photo.jpg" can be a picture of the chat)
export const inChat = (name) => !/[\\/]/.test(String(name)) && !/^[a-z]:/i.test(String(name));

// "Image 1\nImage 2", "a.png, b.png and c.jpg": several pictures in one field. A name with spaces ("my photo.png") stays one.
const ONE_OF = /\s*(?:(?:[,;|+&]|and|und|y|e|et|dan|и|と|와|과|和)(?=[\s"'(]|$|[A-Z]))?\s*["'(]?((?:image|img|picture|pic|photo|shot|screenshot)\s*#?\s*\d{1,4}(?![\w.])|[^,;|\n"]+?\.(?:png|jpe?g|jfif|gif|webp|bmp|avif|svg)(?![\w.]))["')]?\s*/giy;
export function pictureNames(v) {
  const s = String(v ?? '').trim(); const out = []; ONE_OF.lastIndex = 0; for (let m; ONE_OF.lastIndex < s.length && (m = ONE_OF.exec(s));) out.push(m[1].trim()); const end = ONE_OF.lastIndex; ONE_OF.lastIndex = 0; return out.length > 1 && (end >= s.length || !s.slice(end).trim()) && out.length ? out : s ? [s] : [];
}

// The chat's pictures that a call names: { name: data address, or the file of one that a tool made, or '' when it is only there to be named }. list: chatPictures (public/lookback.js).
export function picturesFor(tool, args = {}, list = []) {
  const out = {}; const put = (key, p) => { if (p?.data) out[key] = /^data:/i.test(p.data) ? p.data : `data:${p.mime || 'image/png'};base64,${p.data}`; else if (p?.path) out[key] = p.path; };
  const many = (v) => (Array.isArray(v) ? v : typeof v === 'string' && /^\s*\[/.test(v) ? (() => { try { return JSON.parse(v); } catch { return []; } })() : v ? [v] : []);
  const names = tool === 'edit_image' ? [...many(args.source ?? args.image), ...many(args.join)] : tool === 'create_image' ? drawnPictures(args) : [];
  for (const n of names) if (typeof n === 'string' && inChat(n)) put(n, findPicture(list, n));
  if (tool === 'create_image') { // (the names of what came with the newest message go along, too: an error, or a drawing without them, can say them)
    const mine = list.filter((p) => p.kind === 'attached'); const now = mine.some((p) => p.now) ? mine.filter((p) => p.now) : mine.slice(-1); addresses(args).filter((s) => STAND_IN.test(s)).forEach((s, i) => put(s, now[i])); for (const p of now.slice(0, 8)) if (p.now && !Object.hasOwn(out, p.ref)) out[p.ref] = '';
  }
  if (tool === 'edit_image' && !many(args.source ?? args.image).length) { const last = [...list].reverse().find((p) => p.kind === 'attached'); if (last) put(last.name && !/^image \d+$/i.test(last.name) ? last.name : last.ref, last); }
  return out;
}
