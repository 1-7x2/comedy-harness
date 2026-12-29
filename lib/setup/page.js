// The files the setup window's page may load (electron/setupmode.js serves nothing else): the page, its style, the
// icon, the translation packs, and every module public/setup.js imports, followed through their own imports. Before,
// this was a fixed list; when public/i18n.js began to import numbers.js and keys.js (2026-12-16) the window refused
// them, the page's script never ran and the setup stayed blank. Now a new import is served by itself.
import fs from 'node:fs';
import path from 'node:path';

const FIXED = ['setup.html', 'setup.css', 'icon.png'];
const PACK = /^i18n\/[a-zA-Z-]+\.json$/;
// import … from '…', import '…', export … from '…' and import('…') with a plain path.
const IMPORTS = /(?:^|[;\s])(?:import|export)\s[^'";]*?from\s*['"]([^'"]+)['"]|(?:^|[;\s])import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;

// The page's modules, as paths inside publicDir ('setup.js', 'i18n.js', 'numbers.js', …).
export function pageModules(publicDir, entry = 'setup.js') {
  const found = new Set();
  const visit = (rel) => {
    if (found.has(rel)) return;
    let text; try { text = fs.readFileSync(path.join(publicDir, rel), 'utf8'); } catch { return; } // (not there: the page asks, and gets a 404)
    found.add(rel);
    for (const m of text.matchAll(IMPORTS)) {
      const spec = m[1] || m[2] || m[3];
      if (!/^\.{0,2}\//.test(spec)) continue; // a bare name is not one of the page's files
      const next = path.posix.normalize(spec.startsWith('/') ? spec.slice(1) : path.posix.join(path.posix.dirname(rel), spec));
      if (!next.startsWith('../') && /\.m?js$/.test(next)) visit(next);
    }
  };
  visit(entry);
  return [...found];
}

// Is this request path ('/setup.js', '/i18n/de.json') one of the page's files?
export function pageServes(files, urlPath) {
  const rel = String(urlPath || '').replace(/^\//, '');
  return files.includes(rel) || PACK.test(rel);
}

export const pageFiles = (publicDir) => [...FIXED, ...pageModules(publicDir)];

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };
// Answers a GET for one of the page's files ('/' is the page), or 404.
export function servePageFile(publicDir, files, req, res, urlPath) {
  const rel = urlPath === '/' ? '/setup.html' : urlPath;
  if (!pageServes(files, rel) || req.method !== 'GET') { res.writeHead(404); res.end(); return; }
  let data;
  try { data = fs.readFileSync(path.join(publicDir, rel)); } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR' || e.code === 'EISDIR') { res.writeHead(404); res.end(); return; }
    throw e;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(rel)] || 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    ...(rel.endsWith('.html') ? { 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" } : {}) });
  res.end(data);
}
