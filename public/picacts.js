// Copy picture and Save picture (the picture viewer and the right-click menu). Every picture on the page is the app's own
// (inside the page, or from its server), so it can be read as it is.
import { saveFile } from './savefile.js';
const TYPE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/avif': 'avif' };
export async function pictureBlob(src) {
  const d = /^data:([^;,]*)((?:;[^;,]*)*),([\s\S]*)$/.exec(src);
  if (d) {
    try {
      const raw = /;base64/i.test(d[2]) ? atob(d[3].replace(/\s+/g, '')) : null;
      return new Blob([raw === null ? decodeURIComponent(d[3]) : Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: d[1] || 'image/png' });
    } catch { return pngOf(src); }
  }
  try { const r = await fetch(src, { headers: { 'x-comedy': '1' } }); if (r.ok) { const b = await r.blob(); if (b.type.startsWith('image/')) return b; } } catch { /* drawn instead */ }
  return pngOf(src);
}
// As a PNG: what a clipboard takes. size: [width, height] for an SVG that has none of its own.
export async function pngOf(src, size = null) {
  const img = new Image();
  await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('The picture couldn’t be opened.')); img.src = src; });
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(size?.[0] || img.naturalWidth)); c.height = Math.max(1, Math.round(size?.[1] || img.naturalHeight));
  const ctx = c.getContext('2d'); if (!ctx) throw new Error('The picture couldn’t be opened.');
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise((r) => c.toBlob(r, 'image/png'));
  if (!b) throw new Error('The picture couldn’t be opened.');
  return b;
}
// (The blob goes in as a promise: the copy then still counts as the click's, however long the picture takes.)
export const copyPicture = (src, size = null) => navigator.clipboard.write([new ClipboardItem({ 'image/png': pngOf(src, size) })]);
// The name a saved picture gets: its own, with the ending that fits what it is.
export function pictureName(name, type) {
  const baseType = String(type || '').split(';')[0].trim().toLowerCase();
  const ext = Object.hasOwn(TYPE_EXT, baseType) ? TYPE_EXT[baseType] : 'png';
  const base = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.(?:png|jpe?g|webp|gif|svg|bmp|avif|heic|tiff?)$/i, '').slice(0, 100).replace(/[. ]+$/, '');
  return `${base || 'picture'}.${ext}`;
}
// save: how it is saved (public/app.js download). Gives back what that says, or the name when it says nothing.
export async function savePicture(src, name, save = saveFile) { const b = await pictureBlob(src); const n = pictureName(name, b.type); return (await save(b, n)) ?? n; }
// A picture made smaller and lighter for a chat: JPEG, at most `side` pixels on its longest side.
export async function lightPicture(b64, mime = 'image/png', side = 1600, quality = 0.82) {
  const img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = `data:${mime};base64,${b64}`; });
  const w = img.naturalWidth || side; const h = img.naturalHeight || side;
  const k = Math.min(1, side / Math.max(w, h)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d'); if (!ctx) throw new Error('The picture couldn’t be opened.');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
  return { mime: 'image/jpeg', data: c.toDataURL('image/jpeg', quality).split(',')[1] };
}
