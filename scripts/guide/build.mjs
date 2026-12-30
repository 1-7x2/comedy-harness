// The guide on the web, https://1-7x2.github.io/comedy-harness/: docs/guide/<language>/index.html from the words in texts/ and
// the pictures shots.mjs took. GitHub Pages shows the main branch as it is, so what is merged is what people see; index.html at
// the top of the repository sends them to their language.
//   node scripts/guide/build.mjs           writes the pages
//   node scripts/guide/build.mjs --check   says whether they are up to date (scripts/checks/guide.test.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LANGS } from '../../public/i18n.js';
import { keyCaps } from '../../public/keys.js';
import { textsOf } from './texts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); export const GUIDE = path.join(ROOT, 'docs', 'guide'); const REPO = 'https://github.com/1-7x2/comedy-harness'; const SCALE = 1.5; // (of shots.mjs)
// The sections in their order: the texts of each (id.p, id.p2) and its pictures.
export const SECTIONS = [['window', ['window']], ['send', ['send']], ['model', ['model']], ['menu', ['menu']], ['toggle', ['toggle', 'toggle-ask']], ['checkbox', ['checkbox']], ['right', ['right']], ['hover', ['hover', 'hover-message']],
  ['allow', ['allow', 'allow-ask']], ['rewind', ['rewind']], ['files', ['files']], ['slash', ['slash']], ['folder', ['folder']], ['find', ['find']], ['panel', ['panel']], ['settings', ['settings']]];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const strings = new Map();
// What stands on a button of the app, in a language. A name the app doesn't have is a mistake here, or was changed there.
export function nameIn(code, name) {
  const dict = (c) => { if (!strings.has(c)) strings.set(c, JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${c}.json`), 'utf8')).strings); return strings.get(c); };
  if (!Object.hasOwn(dict('de'), name)) throw new Error(`The app has no “${name}” (any more)`); return code === 'en' ? name : dict(code)[name];
}
const rich = (code, text) => esc(text).replace(/\[\[(.+?)\]\]/g, (_, n) => `<b class="ui">${esc(nameIn(code, n.replace(/&amp;/g, '&')))}</b>`)
  .replace(/\(\((.+?)\)\)/g, (_, k) => `<span data-keys="${k}">${keyCaps(k, false, code).map((x) => `<kbd>${esc(x)}</kbd>`).join(' ')}</span>`).replace(/`([^`]+)`/g, '<code>$1</code>');
// The size of a WebP picture in CSS pixels, so the page doesn't jump while it loads.
export function sizeOf(file) {
  const b = fs.readFileSync(file); const kind = b.toString('latin1', 12, 16); const px = kind === 'VP8X' ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)] : kind === 'VP8L' ? [1 + (b.readUInt32LE(21) & 0x3fff), 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff)] : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  return px.map((x) => Math.round(x / SCALE));
}

export function pageOf(code) {
  const t = textsOf(code); const lang = LANGS.find((l) => l.code === code); const say = (k) => { if (!t[k]) throw new Error(`${code}.txt has no ${k}`); return rich(code, t[k]); }; const word = (k) => { say(k); return esc(t[k]); };
  const picture = (name, id, i) => { const [w, h] = sizeOf(path.join(GUIDE, code, `${name}.webp`)); return { w, html: `<figure><img src="${name}.webp" width="${w}" height="${h}" alt="${word(`${id}.alt${i ? i + 1 : ''}`)}"${id === 'window' ? '' : ' loading="lazy"'}></figure>` }; };
  const sections = SECTIONS.map(([id, names]) => {
    const pics = names.map((n, i) => picture(n, id, i)); const text = `<h2>${word(`${id}.h`)}</h2>\n${['p', 'p2'].filter((k) => t[`${id}.${k}`]).map((k) => `<p>${say(`${id}.${k}`)}</p>`).join('\n')}`; const shown = pics.map((p) => p.html).join('\n');
    if (id === 'window') return `<section id="${id}">\n${text}\n${shown}\n<ol class="places">\n${[1, 2, 3, 4, 5].map((n) => `<li><span class="n">${n}</span><span>${say(`window.${n}`)}</span></li>`).join('\n')}\n</ol>\n</section>`;
    // A narrow picture stands beside its text, a wide one below it.
    return pics.length === 1 && pics[0].w <= 480 ? `<section id="${id}" class="side">\n<div>\n${text}\n</div>\n${shown}\n</section>` : `<section id="${id}">\n${text}\n${shown}\n</section>`;
  });
  const order = LANGS.map((l) => `<a href="../${l.code}/" hreflang="${l.code}" lang="${l.code}"${l.code === code ? ' aria-current="page"' : ''}>${esc(l.native)}</a>`).join('');
  return `<!doctype html>
<!-- Made by scripts/guide/build.mjs from scripts/guide/texts/${code}.txt. Change it there. -->
<html lang="${code}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${word('title')}</title>
<meta name="description" content="${word('lead')}">
<link rel="icon" href="../../../public/icon.png">
<link rel="stylesheet" href="../guide.css">
${LANGS.map((l) => `<link rel="alternate" hreflang="${l.code}" href="../${l.code}/">`).join('\n')}
<script type="module" src="../guide.js"></script>
</head>
<body>
<header class="top">
<a class="brand notranslate" href="#top" aria-label="Comedy Harness"><img src="../../../public/icon.png" alt=""><span class="brand-name">comedy <span class="brand-tag">HARNESS</span></span></a>
<details class="langs"><summary aria-label="${word('language')}: ${esc(lang.native)}">${esc(lang.native)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary><div>${order}</div></details>
<a class="btn" href="${REPO}">GitHub</a>
<a class="btn primary" href="${REPO}/releases/latest">${word('download')}</a>
</header>
<div class="page" id="top">
<aside class="toc"><b>${word('contents')}</b><nav>${SECTIONS.map(([id]) => `<a href="#${id}">${word(`${id}.h`)}</a>`).join('')}</nav></aside>
<main>
<h1>${word('title')}</h1>
<p class="lead">${say('lead')}</p>
${sections.join('\n')}
<section class="end">
<h2>${word('end.h')}</h2>
<p>${say('end.p')}</p>
<div class="acts"><a class="btn" href="${REPO}/blob/main/docs/${code}/README.md">${word('docs')}</a><a class="btn" href="${REPO}/issues/new/choose">${word('end.issue')}</a></div>
</section>
</main>
</div>
</body>
</html>
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check'); const only = process.argv.slice(2).find((a) => !a.startsWith('--')); let old = 0;
  for (const { code } of LANGS) {
    if (only && only !== code) continue; const file = path.join(GUIDE, code, 'index.html'); const html = pageOf(code);
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') === html) continue;
    if (check) { console.error(`docs/guide/${code}/index.html is out of date: run node scripts/guide/build.mjs`); old = 1; } else { fs.writeFileSync(file, html); console.log(`docs/guide/${code}/index.html`); }
  }
  process.exitCode = old;
}
