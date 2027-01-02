// A page as a PDF, drawn by the desktop app itself (electron/pagepdf.js) or, without it, by the browser on this PC
// (lib/media/renderhost.js). servePage gives a page of our own, or a file of the project with its pictures and styles,
// an address for the moment it is drawn.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const MIME = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', txt: 'text/plain; charset=utf-8' };
// In inches, as a browser wants them. A page's own @page size comes first.
const PAPERS = { a3: [11.69, 16.54], a4: [8.27, 11.69], a5: [5.83, 8.27], letter: [8.5, 11], legal: [8.5, 14], tabloid: [11, 17] };
export const PAPER_NAMES = ['A4', 'A3', 'A5', 'Letter', 'Legal', 'Tabloid'];

export function paperOf({ page_size, landscape, margin_mm } = {}) {
  const name = String(page_size || 'A4').trim().toLowerCase(); const size = PAPERS[name];
  if (!size) throw new Error(`page_size "${page_size}" is not known. Use one of: ${PAPER_NAMES.join(', ')}.`);
  const m = margin_mm === undefined || margin_mm === '' || margin_mm === null ? 15 : Number(margin_mm);
  if (!(m >= 0 && m <= 80)) throw new Error('margin_mm is a number from 0 to 80.');
  const inch = Math.round((m / 25.4) * 1000) / 1000;
  return { printBackground: true, preferCSSPageSize: true, landscape: landscape === true || landscape === 'true', paperWidth: size[0], paperHeight: size[1], marginTop: inch, marginBottom: inch, marginLeft: inch, marginRight: inch };
}

// html: the page itself, and parts: what it shows, by address ({ type, get() }). file + root: a file, and the folder it may take its pictures and styles from (nothing above it).
export async function servePage({ html = '', parts = null, file = '', root = '' }) {
  const key = crypto.randomBytes(12).toString('hex'); const base = root ? fs.realpathSync(root) : '';
  const server = http.createServer((req, res) => {
    const no = (code) => { res.writeHead(code); res.end(); };
    let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return no(400); }
    if (!p.startsWith(`/${key}/`) || (req.method !== 'GET' && req.method !== 'HEAD')) return no(404);
    const rel = p.slice(key.length + 2); const head = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (html && !rel) { res.writeHead(200, { ...head, 'content-type': MIME.html }); return res.end(html); }
    if (html && parts?.has(rel)) { res.writeHead(200, { ...head, 'content-type': parts.get(rel).type }); return res.end(parts.get(rel).get()); }
    if (!base) return no(404);
    try {
      const f = fs.realpathSync(path.join(base, rel)); if (f !== base && !f.startsWith(base + path.sep)) return no(403);
      const st = fs.statSync(f); if (!st.isFile() || /(^|[\\/])\.(env|git|ssh)/i.test(path.relative(base, f))) return no(404);
      res.writeHead(200, { ...head, 'content-type': MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'content-length': st.size }); fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
    } catch { no(404); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
  const rel = file ? path.relative(base, fs.realpathSync(file)).split(path.sep).map(encodeURIComponent).join('/') : '';
  return { url: `http://127.0.0.1:${server.address().port}/${key}/${rel}`, close: () => { server.closeAllConnections?.(); server.close(); } };
}

// Pictures that wait to be scrolled to, diagrams and fonts: all there before the page is printed.
const READY = `(async () => { const end = Date.now() + 9000; for (const i of document.images) i.loading = 'eager'; await document.fonts?.ready; while (Date.now() < end && (document.querySelector('pre.mermaid, html[data-comedy-wait]') || [...document.images].some((i) => !i.complete))) await new Promise((r) => setTimeout(r, 80)); return true; })()`;

export const pageCount = (pdf) => (pdf.toString('latin1').match(/\/Type\s*\/Page(?![\w])/g) || []).length;

export async function pagePdf(url, { paper = paperOf(), settle, blocked, signal, timeoutMs = 60000 } = {}) {
  signal?.throwIfAborted?.();
  const own = global.electronPagePdf; let r;
  if (own) r = await own(url, { paper, settle, ready: READY, blocked, signal, timeoutMs });
  else {
    const { printPage, mediaBrowser } = await import('./media/renderhost.js');
    if (!mediaBrowser().ok) throw new Error('A PDF is drawn by a browser, and there is none here: the desktop app has its own; otherwise Chrome, Edge, Brave or Chromium has to be installed.');
    r = await printPage(url, { paper, settle, ready: READY, blocked, signal, timeoutMs });
  }
  if (!r?.pdf || r.pdf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('The page could not be drawn as a PDF.');
  return { ...r, pages: pageCount(r.pdf) };
}
