// What to leave out when looking through a project, shared by list_dir, search_files, read_file, the @ file picker
// and "Add Folder". A big project is mostly things nobody wrote by hand: dependencies, build output, caches, lockfiles,
// minified bundles, images and other binaries. Reading those wastes the model's context and hides the real code, so
// they are skipped automatically (by folder name, by file type, by .gitignore and by size), and every listing or
// search says what it skipped, so the model knows it can still open one on purpose.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

// Files bigger than this are not searched, and are read in parts.
export const LARGE_FILE = 1_000_000;

// Folders that only ever hold generated or downloaded files.
const ALWAYS = {
  node_modules: 'dependencies', bower_components: 'dependencies', jspm_packages: 'dependencies', '.pnpm-store': 'dependencies',
  '.git': 'version control', '.hg': 'version control', '.svn': 'version control',
  dist: 'build output', '.next': 'build output', '.nuxt': 'build output', '.svelte-kit': 'build output', '.output': 'build output',
  '.turbo': 'cache', '.parcel-cache': 'cache', '.vite': 'cache', '.cache': 'cache', '.angular': 'cache', '.gradle': 'cache', '.codegraph': 'code index',
  coverage: 'test coverage', '.nyc_output': 'test coverage',
  __pycache__: 'cache', '.pytest_cache': 'cache', '.mypy_cache': 'cache', '.ruff_cache': 'cache', '.tox': 'cache', '.eggs': 'cache',
  '.venv': 'virtual environment', venv: 'virtual environment',
  Pods: 'dependencies', DerivedData: 'build output', '.terraform': 'cache', '.vercel': 'build output', '.idea': 'editor settings', '.vs': 'editor settings',
};
// Folders that are generated only in some kinds of project: skipped when the project around them says so.
const SOMETIMES = {
  build: () => true, // build output in nearly every toolchain
  out: () => true,
  target: (dir) => has(dir, 'Cargo.toml') || has(dir, 'pom.xml') || has(dir, 'build.sbt'),
  bin: (dir) => hasExt(dir, /\.(csproj|fsproj|vbproj|sln)$/i),
  obj: (dir) => hasExt(dir, /\.(csproj|fsproj|vbproj|sln)$/i),
  vendor: (dir) => has(dir, 'composer.json') || has(dir, 'go.mod') || has(dir, 'Gemfile'),
  env: (dir, name) => has(path.join(dir, name), 'pyvenv.cfg'),
  installer: (dir) => has(dir, 'update.bat'), // the setup files update.bat builds
};
const has = (dir, f) => { try { return fs.existsSync(path.join(dir, f)); } catch { return false; } };
const hasExt = (dir, re) => { try { return fs.readdirSync(dir).some((f) => re.test(f)); } catch { return false; } };

// Lockfiles, minified bundles and source maps: generated, often huge, never worth reading whole.
export const GENERATED_FILE = /^(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|Pipfile\.lock|composer\.lock|Gemfile\.lock|go\.sum|.+\.min\.(js|css|mjs)|.+\.(js|css)\.map|.+\.map|.+\.bundle\.js|.+\.chunk\.js)$/i;
// Images, media, fonts, archives, executables, office files, databases: not text.
export const BINARY_FILE = /\.(png|jpe?g|gif|webp|bmp|ico|icns|tiff?|psd|avif|heic|mp3|wav|ogg|flac|m4a|aac|mp4|mov|avi|mkv|webm|ttf|otf|woff2?|eot|zip|7z|rar|tar|gz|tgz|bz2|xz|zst|exe|dll|so|dylib|bin|o|a|lib|pdb|class|jar|war|pyc|pyo|wasm|node|db|sqlite3?|mdb|pdf|docx?|xlsx?|pptx?|odt|ods|blend|fbx|glb|unitypackage|apk|aab|ipa|dmg|iso|msi|cab|pak|asar)$/i;

// Why a folder is skipped ('' when it is not).
export function skipDirReason(parent, name) {
  if (ALWAYS[name]) return ALWAYS[name];
  const test = SOMETIMES[name];
  if (test && test(parent, name)) return name === 'installer' ? 'setup files' : 'generated';
  return '';
}
// Why a file is skipped when searching ('' when it is not).
export function skipFileReason(name, size) {
  if (GENERATED_FILE.test(name)) return 'generated';
  if (BINARY_FILE.test(name)) return 'binary';
  if (size > LARGE_FILE) return 'large';
  return '';
}

// The project's .gitignore files as a test for a path relative to root, the way git reads them: the top one and
// each sub-folder's own (its patterns are relative to that folder), later lines winning, "!pattern" bringing a
// path back (not one inside a folder that is itself ignored, as in git). Files are read once per test.
function gitignoreRules(dir, prefix) {
  let lines;
  try { lines = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8').split(/\r?\n/); } catch { return []; }
  return lines.map((l) => l.replace(/\s+$/, '')).filter((l) => l && !l.startsWith('#')).slice(0, 400).map((raw) => {
    const negate = raw.startsWith('!');
    let p = negate ? raw.slice(1) : raw;
    if (p.startsWith('\\#') || p.startsWith('\\!')) p = p.slice(1);
    const dirOnly = p.endsWith('/');
    p = p.replace(/\/+$/, '');
    const anchored = p.startsWith('/') || p.includes('/');
    p = p.replace(/^\/+/, '');
    const segs = p.split('/');
    let body = '';
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (seg === '**') {
        if (i === segs.length - 1) body += i === 0 ? '.*' : '(?:/.*)?';
        else body += i === 0 ? '(?:.*/)?' : '/(?:.*/)?';
      } else {
        const part = seg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0000/g, '.*');
        body += (i > 0 && segs[i - 1] !== '**' ? '/' : '') + part;
      }
    }
    const re = new RegExp(`^${body}$`, 'i');
    return { re, dirOnly, anchored, negate, prefix };
  });
}
export function gitignoreTest(root) {
  const byDir = new Map(); // folder (relative, '' = root) -> its rules
  const rulesOf = (rel) => {
    if (!byDir.has(rel)) byDir.set(rel, byDir.size > 500 ? [] : gitignoreRules(path.join(root, rel), rel));
    return byDir.get(rel);
  };
  const hit = (r, isDir) => {
    const parts = r.split('/');
    let ignored = false;
    for (let d = 0; d < parts.length; d++) { // the .gitignore of each folder on the way, top first
      const dirRel = parts.slice(0, d).join('/');
      const sub = parts.slice(d).join('/');
      const base = parts[parts.length - 1];
      for (const x of rulesOf(dirRel)) {
        if (x.dirOnly && !isDir) continue;
        if (x.anchored ? x.re.test(sub) : x.re.test(base) || x.re.test(sub)) ignored = !x.negate;
      }
    }
    return ignored;
  };
  if (!fs.existsSync(path.join(root, '.gitignore')) && !fs.existsSync(root)) return () => false;
  return (rel, isDir) => {
    const r = rel.split(path.sep).join('/').replace(/^\.\//, '');
    if (!r) return false;
    // A path inside an ignored folder stays ignored, whatever a ! line says (git does not look inside it).
    const parts = r.split('/');
    for (let k = 1; k < parts.length; k++) if (hit(parts.slice(0, k).join('/'), true)) return true;
    return hit(r, isDir);
  };
}

export const fmtSize = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${Math.round(n / 1e3)} KB` : `${n} B`);

// A filtered listing of a folder, `depth` levels deep. Skipped folders show once, with why, and are not opened;
// big, binary and generated files show their size and kind. Returns { text, files, dirs, skipped: [folder names] }.
export async function scanTree(root, { depth = 1, maxEntries = 400 } = {}) {
  const ignored = gitignoreTest(root);
  const out = [];
  const skipped = new Set();
  let files = 0; let dirs = 0; let more = 0;
  async function walk(dir, level, indent) {
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => (b.isDirectory() - a.isDirectory()) || a.name.localeCompare(b.name));
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (out.length >= maxEntries) { more++; continue; }
      if (e.isDirectory()) {
        dirs++;
        const why = skipDirReason(dir, e.name) || (ignored(path.relative(root, full), true) ? 'in .gitignore' : '');
        if (why) { skipped.add(e.name); out.push(`${indent}${e.name}/  (${why}, not listed)`); continue; }
        out.push(`${indent}${e.name}/`);
        if (level < depth) await walk(full, level + 1, `${indent}  `);
        continue;
      }
      files++;
      let size = 0;
      try { size = (await fsp.stat(full)).size; } catch { /* listed without a size */ }
      const kind = GENERATED_FILE.test(e.name) ? 'generated' : BINARY_FILE.test(e.name) ? 'binary' : size > LARGE_FILE ? 'large, read it in parts' : '';
      out.push(`${indent}${e.name}${size >= 100_000 || kind ? `  (${fmtSize(size)}${kind ? `, ${kind}` : ''})` : ''}`);
    }
  }
  await walk(root, 1, '');
  return { text: out.join('\n') + (more ? `\n…and ${more} more entries` : ''), files, dirs, skipped: [...skipped] };
}
