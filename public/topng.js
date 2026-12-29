// An attached picture for the built-in vision, the colour tools and text reading (server.js, lib/vision). Windows opens
// every kind itself. On a Mac or Linux the server opens PNG and BMP, and the page, which can show them all, turns the
// others (JPEG, WebP, GIF, AVIF) into a PNG first: every pixel, the right way up.
import { onPhone } from './phone.js';
const MOST = 40e6; // a PNG bigger than this (a huge photo) goes as it came: the server makes it smaller with the system's own tool
export async function forVision(pics, platform) {
  const plain = (pics || []).map(({ name, mime, data }) => ({ name, mime, data }));
  if (platform === 'win32' || platform === 'android' || onPhone()) return plain; // (a phone's server runs in its browser: lib/vision/unix.js)
  return Promise.all(plain.map(async (p) => {
    if (!p.data || /^image\/(?:png|bmp|x-ms-bmp)$/i.test(p.mime || '')) return p;
    try {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(String(p.data).replace(/^data:[^,]*,/, '')), (c) => c.charCodeAt(0))], { type: p.mime || 'image/jpeg' }));
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      try { const ctx = c.getContext('2d'); if (!ctx) return p; ctx.drawImage(bmp, 0, 0); } finally { bmp.close?.(); }
      const data = c.toDataURL('image/png').split(',')[1] || ''; c.width = 0;
      return data && data.length < MOST ? { ...p, mime: 'image/png', data } : p;
    } catch { return p; } // not a picture the page knows: the server says so
  }));
}
