// Which files of the project are in the Android app: the server, the page, the skills and the guide's page about Comedy Chat. Paths below the project's folder.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export { apkFilename } from '../lib/phoneupdate.js'; // (the app looks for its next version by that name)
// Whose signature a release carries: the SHA-256 of the certificate, which is public. Android takes an update only with the same one as
// before, so an app signed with another key must never go out (build.mjs looks).
export const SIGNED_BY = '06bbc28235e5ec1ce5ff28dec89a96476f05482fb3407e40cc45c5bee2468c32';
const LEFT_OUT = /(^|\/)(node_modules|\.git)(\/|$)|\.(cs|ps1|swift|exe|dll|node|map)$/i; // (helpers for Windows and the Mac)
export function appFiles(root = ROOT) {
  const out = {}; const walk = (rel) => { for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) { const r = `${rel}/${e.name}`; if (LEFT_OUT.test(r)) continue; if (e.isDirectory()) walk(r); else out[r] = fs.statSync(path.join(root, r)).size; } };
  for (const f of ['server.js', 'package.json']) out[f] = fs.statSync(path.join(root, f)).size; for (const d of ['lib', 'public', 'skills']) if (fs.existsSync(path.join(root, d))) walk(d);
  for (const l of fs.existsSync(path.join(root, 'docs')) ? fs.readdirSync(path.join(root, 'docs')) : []) { const f = `docs/${l}/install.md`; if (fs.existsSync(path.join(root, f))) out[f] = fs.statSync(path.join(root, f)).size; } // (what the guide says about Comedy Chat: lib/apphelp.js)
  return out;
}
// The two files of the page that aren't just the ones in public/: index.html, with the phone's side first (page.js), and
// the router, which the page and the server share (serveStatic in lib/pagefiles.js does the same).
export function pageFiles(root = ROOT) {
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  return { 'index.html': read('public/index.html').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <script src="/__app/page.js"></script>').replace(/<script src="\/boot\.js" type="module"><\/script>\s*<script src="\/app\.js" type="module"><\/script>/, '<script src="/__app/page-all.js" defer></script>').replace('<link rel="stylesheet" href="/style.css">', '<link rel="stylesheet" href="/style.css">\n  <link rel="stylesheet" href="/phone.css">'), 'lib/router.js': read('lib/router.js').replace(/from\s+(['"])\.\.\/public\//g, 'from $1/') };
}

// The modules of a side ('page' or 'server'), everything it can reach: their texts, and where an import leads. One file is
// made of them (bundle.mjs).
const HERE = path.dirname(fileURLToPath(import.meta.url));
const real = (base, rel) => { const f = path.join(base, rel); const r = path.relative(base, f); return r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
export function sourcesOf(side, root = ROOT) {
  const own = pageFiles(root); const nodeOf = (n) => `/__app/node/${n.slice(5).replace('/', '-')}.js`;
  const text = (at) => { const f = side === 'page' ? (own[at.slice(1)] ? null : real(path.join(root, 'public'), at.slice(1))) : at.startsWith('/engine/') ? real(root, at.slice(8)) : at.startsWith('/__app/') ? real(path.join(HERE, 'web'), at.slice(7)) : null; return side === 'page' && own[at.slice(1)] ? own[at.slice(1)] : f ? fs.readFileSync(f, 'utf8') : null; };
  const link = (at, to) => { const full = to.startsWith('node:') ? nodeOf(to) : /^[./]/.test(to) ? new URL(to, `http://x${at}`).pathname : ''; return /\.m?js$/.test(full) ? full : null; };
  const starts = side === 'page' ? ['/phone.js', '/boot.js', '/app.js'] : /* (phone.js first: the loading screen says the phone's words from its first one) */ ['/__app/engine.js']; const sources = {}; const todo = [...starts];
  while (todo.length) { const at = todo.pop(); if (at in sources) continue; const t = text(at); if (t === null) continue; sources[at] = t; for (const m of t.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*(['"])([^'"\n]+)\1/g)) { const to = link(at, m[2]); if (to && !(to in sources) && text(to) !== null) todo.push(to); } }
  return { starts, sources, link };
}
const made = new Map(); // (the parser is one of Node's own parts, so the program that uses it is started with a flag)
export const bundled = (side, root = ROOT) => { const k = `${side} ${root}`; if (!made.has(k)) made.set(k, new Promise((ok, no) => { execFile(process.execPath, ['--expose-internals', path.join(HERE, 'bundle.mjs'), side, root], { encoding: 'utf8', maxBuffer: 1e8, windowsHide: true }, (e, code, said) => { if (e) no(new Error(said || e.message)); else ok(code); }); })); return made.get(k); };
