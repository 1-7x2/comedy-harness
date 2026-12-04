// Builds public/vendor/ from libraries that are already on this PC (nothing is downloaded): the rich message renderer
// (marked for Markdown, KaTeX for math, highlight.js for code colours) bundled into one classic script, KaTeX's
// stylesheet with only its woff2 fonts, and mermaid (diagrams, loaded only when a reply has one).
// The libraries come from the user's discontinued Comedy Notes app, which used the same three for its reading view.
//
//   node scripts/vendor/build.mjs ["C:\Users\VICTUS\Downloads\Comedy Notes (discontinued)\node_modules"]
//
// Not packaged (scripts/ is ignored by the packager); its output in public/vendor/ is.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const nm = path.resolve(process.argv[2] || path.join(root, '..', '..', 'Comedy Notes (discontinued)', 'node_modules'));
const out = path.join(root, 'public', 'vendor');
const need = (p) => { const f = path.join(nm, p); if (!fs.existsSync(f)) throw new Error(`Missing ${f}`); return f; };
const imp = (p) => JSON.stringify(need(p).replace(/\\/g, '/'));

// The languages a chat reply is likely to show (highlight.js's "common" set plus the ones this app's users run).
const LANGS = ['bash', 'c', 'cpp', 'csharp', 'css', 'diff', 'dockerfile', 'dos', 'go', 'graphql', 'ini', 'java', 'javascript', 'json',
  'kotlin', 'latex', 'less', 'lua', 'makefile', 'markdown', 'nginx', 'objectivec', 'perl', 'php', 'plaintext', 'powershell', 'python',
  'r', 'ruby', 'rust', 'scss', 'shell', 'sql', 'swift', 'typescript', 'vbnet', 'xml', 'yaml', 'dart', 'scala', 'haskell', 'elixir', 'lisp', 'armasm', 'x86asm', 'wasm', 'cmake', 'protobuf', 'groovy', 'julia', 'matlab', 'fsharp', 'ocaml', 'clojure', 'erlang', 'nix', 'vim', 'apache', 'properties', 'gradle', 'arduino', 'glsl', 'hlsl'].filter((l) => fs.existsSync(path.join(nm, 'highlight.js', 'es', 'languages', `${l}.js`)));

const entry = `
import { Marked } from ${imp('marked/lib/marked.esm.js')};
import katex from ${imp('katex/dist/katex.mjs')};
import ${imp('katex/dist/contrib/mhchem.mjs')}; // chemistry: \\ce{H2O}, \\pu{9.81 m/s^2}
import ${imp('katex/dist/contrib/copy-tex.mjs')}; // copying a formula gives its LaTeX, not the drawn copy twice
import hljs from ${imp('highlight.js/es/core.js')};
${LANGS.map((l, i) => `import L${i} from ${imp(`highlight.js/es/languages/${l}.js`)};`).join('\n')}
${LANGS.map((l, i) => `hljs.registerLanguage(${JSON.stringify(l)}, L${i});`).join('\n')}
window.ComedyRich = { Marked, katex, hljs };
`;
const tmp = path.join(here, '.entry.mjs');
fs.writeFileSync(tmp, entry);
fs.mkdirSync(out, { recursive: true });
try {
  const { build } = await import(pathToFileURL(need('rolldown/dist/index.mjs')).href);
  await build({ input: tmp, logLevel: 'warn', output: { file: path.join(out, 'richmd.js'), format: 'iife', minify: true, banner: '/* marked (MIT), KaTeX (MIT), highlight.js (BSD-3-Clause): see LICENSES.txt */' } });
} finally { fs.rmSync(tmp, { force: true }); }

// KaTeX's stylesheet with woff2 fonts only (every browser this app runs in has woff2; no requests for .woff/.ttf).
const css = fs.readFileSync(need('katex/dist/katex.min.css'), 'utf8')
  .replace(/src:url\((fonts\/[^)]+\.woff2)\) format\("woff2"\)(?:,url\([^)]+\) format\("[^"]+"\))*/g, 'src:url($1) format("woff2")');
fs.writeFileSync(path.join(out, 'katex.min.css'), css);
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
for (const f of fs.readdirSync(need('katex/dist/fonts'))) if (f.endsWith('.woff2')) fs.copyFileSync(path.join(nm, 'katex/dist/fonts', f), path.join(out, 'fonts', f));
fs.copyFileSync(need('mermaid/dist/mermaid.min.js'), path.join(out, 'mermaid.min.js'));

const lic = (name, p) => `==== ${name} ====\n${fs.readFileSync(need(p), 'utf8').trim()}\n`;
fs.writeFileSync(path.join(out, 'LICENSES.txt'), [
  lic(`marked ${JSON.parse(fs.readFileSync(need('marked/package.json'))).version}`, 'marked/LICENSE'),
  lic(`KaTeX ${JSON.parse(fs.readFileSync(need('katex/package.json'))).version}`, 'katex/LICENSE'),
  lic(`highlight.js ${JSON.parse(fs.readFileSync(need('highlight.js/package.json'))).version}`, 'highlight.js/LICENSE'),
  lic(`mermaid ${JSON.parse(fs.readFileSync(need('mermaid/package.json'))).version}`, 'mermaid/LICENSE'),
].join('\n'));
const size = (f) => `${(fs.statSync(path.join(out, f)).size / 1024).toFixed(0)} KB`;
console.log(`public/vendor: richmd.js ${size('richmd.js')} (${LANGS.length} code languages), katex.min.css, fonts (${fs.readdirSync(path.join(out, 'fonts')).length}), mermaid.min.js ${size('mermaid.min.js')}`);
