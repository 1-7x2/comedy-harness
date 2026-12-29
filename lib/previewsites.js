// The small server that shows pages and artifacts apart from the app, moved out of server.js.
import http from 'node:http';
import path from 'node:path';
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import crypto from 'node:crypto';

export function createPreviewSites({
  normalizePathKey,
}) {
  // A plain HTML/CSS/JS page needs no web server to be checked. Models reached for "npx http-server" (a download the
  // user then had to deny), because web_fetch and web_interact open http addresses only. So Comedy Harness serves the
  // chat's folder itself: read only, at http://127.0.0.1:<port>/<token>/…, on a port of its own, never the app's (a
  // page served from the app's address could call the app's API). The token is random per folder and per run; dotfiles
  // (.env, .git) and anything outside the folder are never served.
  const PREVIEW_MIME = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.map': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.csv': 'text/csv; charset=utf-8' };
  const previewTokens = new Map(); const previewFolders = new Map(); // token -> folder, folder key -> token
  let previewPort = 0; let previewStarting = null;
  function startPreviewServer() {
    if (previewPort) return Promise.resolve(previewPort);
    previewStarting ||= new Promise((resolve, reject) => {
      const srv = http.createServer(async (req, res) => {
        const deny = (code, text) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }); res.end(text); };
        if (!['GET', 'HEAD'].includes(req.method)) return deny(405, 'Read only.');
        let parts; try { parts = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname).split('/').filter(Boolean); } catch { return deny(400, 'Bad address.'); }
        // An HTML artifact, shown in the Artifacts tab from here: on this origin, not the app's, so its scripts run
        // without the app's security policy and cannot reach the app (the frame is sandboxed too).
        if (parts[0] === '~artifact') {
          const view = artifactViews.get(parts[1] || '');
          if (view == null) return deny(404, 'No such artifact.');
          const html = typeof view === 'string' ? view : view.html;
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(typeof view === 'object' && view.csp ? { 'content-security-policy': view.csp } : {}) });
          return res.end(req.method === 'HEAD' ? undefined : html);
        }
        const token = parts.shift() || '';
        const root = previewTokens.get(token);
        if (!root) return deny(404, 'No such preview.');
        if (parts.some((p) => p.includes('\\') || p.includes('\0') || p.startsWith('.') || p === '..')) return deny(404, 'Not served.');
        let file = path.resolve(root, ...parts);
        try {
          const realRoot = await fsp.realpath(root);
          const insideSafe = (target) => {
            const rel = path.relative(realRoot, target);
            if (!rel) return true;
            if (rel.startsWith('..') || path.isAbsolute(rel)) return false;
            return !rel.split(/[\\/]/).some((seg) => seg.startsWith('.'));
          };
          const real = await fsp.realpath(file);
          if (!insideSafe(real)) return deny(404, 'Not served.');
          let st = await fsp.stat(real);
          if (st.isDirectory()) { // a folder shows its index.html
            const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
            if (!pathname.endsWith('/')) {
              const safeLoc = `/${[token, ...parts].map(encodeURIComponent).join('/')}/`;
              res.writeHead(301, { location: safeLoc });
              return res.end();
            }
            const idx = await fsp.realpath(path.join(real, 'index.html'));
            if (!insideSafe(idx)) return deny(404, 'Not served.');
            file = idx; st = await fsp.stat(file);
          } else file = real;
          if (st.size > 64 * 1024 * 1024) return deny(413, 'Too big to preview.');
          res.writeHead(200, { 'content-type': PREVIEW_MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
          if (req.method === 'HEAD') return res.end();
          fs.createReadStream(file).on('error', () => res.end()).pipe(res);
        } catch { deny(404, 'Not found.'); }
      });
      srv.on('error', (e) => { previewStarting = null; reject(e); });
      srv.listen(0, '127.0.0.1', () => { previewPort = srv.address().port; resolve(previewPort); });
      srv.unref?.();
    });
    return previewStarting;
  }
  // HTML artifacts by the hash of their content (the newest 60), served by the preview server.
  const artifactViews = new Map();
  // csp: a content security policy for the page (an MCP App's page gets one; see mcpAppCsp).
  async function artifactUrl(html, csp = '') {
    const key = crypto.createHash('sha1').update(`${csp}\n${html}`).digest('hex').slice(0, 20);
    artifactViews.delete(key); artifactViews.set(key, csp ? { html: String(html), csp } : String(html));
    while (artifactViews.size > 60) artifactViews.delete(artifactViews.keys().next().value);
    // The desktop app shows it through its own comedy-art:// scheme (electron/desktop.js): no network port at all.
    if (process.env.COMEDY_ART_SCHEME) return `comedy-art://${key}/`;
    return `http://127.0.0.1:${await startPreviewServer()}/~artifact/${key}`;
  }
  // An MCP App's page may load and reach only the https origins it declared (its resource's _meta.ui.csp:
  // connectDomains, resourceDomains); no other site, no frames, no forms sent anywhere.
  function mcpAppCsp(csp) {
    const list = (v) => (Array.isArray(v) ? v : []).map(String).filter((d) => /^https:\/\/[a-z0-9.*-]+(:\d+)?$/i.test(d)).slice(0, 20).join(' ');
    const res = list(csp?.resourceDomains); const con = list(csp?.connectDomains);
    return [`default-src 'none'`, `script-src 'unsafe-inline' ${res}`, `style-src 'unsafe-inline' ${res}`, `img-src data: blob: ${res}`, `font-src data: ${res}`, `media-src data: blob: ${res}`, `connect-src ${con || "'none'"}`, `frame-src 'none'`, `form-action 'none'`, `base-uri 'none'`].map((x) => x.trim()).join('; ');
  }
  // An artifact or tool page by its key, for electron/desktop.js's comedy-art:// scheme: { html, csp } or null.
  function artifactView(key) { const v = artifactViews.get(String(key || '')); return v == null ? null : typeof v === 'string' ? { html: v, csp: '' } : v; }
  // The address of a folder's preview (made on first use).
  async function previewUrlFor(folder) {
    const dir = path.resolve(String(folder || ''));
    if (!folder || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('There is no folder to preview.');
    const key = normalizePathKey(dir);
    let token = previewFolders.get(key);
    if (!token) { token = crypto.randomBytes(9).toString('base64url'); previewFolders.set(key, token); previewTokens.set(token, dir); }
    return `http://127.0.0.1:${await startPreviewServer()}/${token}/`;
  }

  return { mcpAppCsp, artifactUrl, previewUrlFor, artifactView };
}
