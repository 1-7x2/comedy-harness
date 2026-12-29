// The page's own files, sent only when they changed, and what a page may load (its Content-Security-Policy). Moved out of
// server.js.
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export function createPageFiles({ ROOT, send }) {
  const PUBLIC = path.join(ROOT, 'public');

  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

  // The page's Content-Security-Policy: scripts only from Comedy Harness itself (plus the two small inline scripts in
  // index.html, by their hash), no plugins, no <base>, nothing the page fetches from or sends to another site, and
  // frames only from the read-only preview server (HTML artifacts and built pages: their own scripts run there, on
  // another origin). Styles may be inline (the UI and KaTeX draw with them); pictures are the app's own, data: or blob:.
  const cspFor = (() => {
    const cache = new Map(); // index.html text -> header
    return (html) => {
      if (cache.has(html)) return cache.get(html);
      const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
      const csp = [
        "default-src 'self'", `script-src 'self' ${hashes.join(' ')}`.trim(), "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' blob:", "font-src 'self' data:",
        "connect-src 'self'", 'frame-src http://127.0.0.1:* comedy-art: blob: data:', "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'self'",
      ].join('; ');
      cache.set(html, csp);
      return csp;
    };
  })();
  async function serveStatic(req, res, url) {
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'bad path'); }
    if (rel === '/') rel = '/index.html';
    // Pure browser-safe router module shared with the CLI (lib/router.js).
    if (rel === '/lib/router.js') {
      try {
        const src = (await fsp.readFile(path.join(ROOT, 'lib', 'router.js'), 'utf8')).replace(/from\s+(['"])\.\.\/public\//g, 'from $1/');
        res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        return res.end(src);
      } catch { return send(res, 404, 'not found'); }
    }
    const file = path.join(PUBLIC, path.normalize(rel));
    if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'forbidden'); // (a folder like public-x/ next to public/ is not inside it)
    try {
      const data = await fsp.readFile(file);
      // public/vendor/ only changes when scripts/vendor/build.mjs runs: the 5 MB diagram library needn't be re-read each time
      const headers = { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': rel.startsWith('/vendor/') ? 'max-age=86400' : 'no-store', 'x-content-type-options': 'nosniff' };
      if (path.extname(file) === '.html') Object.assign(headers, { 'content-security-policy': cspFor(data.toString('utf8')), 'referrer-policy': 'no-referrer' });
      else if (headers['cache-control'] === 'no-store') {
        // The page is made of more than 200 files, 4 MB. The browser keeps its copies (and what it compiled of them) and asks
        // every time whether each is still the file here: 304, it is. So a start reads them from the copies, and after a
        // change or an update it never shows an old one. (Going back to the page it wouldn't ask: index.html reloads then.)
        Object.assign(headers, { 'cache-control': 'no-cache', etag: `"${crypto.createHash('sha1').update(data).digest('base64url')}"` });
        if (req.headers['if-none-match'] === headers.etag) { res.writeHead(304, headers); return res.end(); }
      }
      res.writeHead(200, headers);
      res.end(data);
    } catch { send(res, 404, 'not found'); }
  }

  return { serveStatic };
}
