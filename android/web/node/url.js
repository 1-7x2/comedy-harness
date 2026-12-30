// The app's own files are at /app; the page loads them from /engine/.
import path from './path.js';
export const fileURLToPath = (u) => { const x = new URL(u); const p = decodeURIComponent(x.pathname); if (x.protocol === 'file:') return p; if (x.origin === location.origin && p.startsWith('/engine/')) return `/app/${p.slice(8)}`; throw Object.assign(new TypeError('The URL must be of scheme file'), { code: 'ERR_INVALID_URL_SCHEME' }); };
export const pathToFileURL = (p) => { const raw = path.resolve(String(p)); const abs = raw.startsWith('/') ? raw : `/${raw.replace(/\\/g, '/')}`; const s = abs.split('/').map(encodeURIComponent).join('/'); return new URL(abs.startsWith('/app/') ? `/engine/${s.slice(5)}` : `file://${s}`, location.origin); };
export const { URL, URLSearchParams } = globalThis;
export default { fileURLToPath, pathToFileURL, URL: globalThis.URL, URLSearchParams: globalThis.URLSearchParams };
