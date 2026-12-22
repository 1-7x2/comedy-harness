// create_pdf: a Markdown or HTML file, a picture, an artifact, a web page or a text, as a PDF file.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { artifactSlug, chartPage, tablePage, slidesPage } from '../artifactkit.js';
import { documentHtml } from '../exporthtml.js';
import { pagePdf, paperOf, servePage } from '../pagepdf.js';
import { decodeText } from '../textfile.js';
import { kindFolder, placeOutput } from '../workfolders.js';

const PICTURES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ext = (f) => path.extname(f).slice(1).toLowerCase();
const size = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const inside = (dir, f) => { const r = path.relative(dir, f); return !r.startsWith('..') && !path.isAbsolute(r); };
const ARTIFACTS = ['md', 'html', 'mmd', 'chart.json', 'table.json', 'csv', 'slides.md'];

// Pictures in a Markdown file: those of the project go inside the page, those of the web keep their address.
const pictures = (dir, root) => (src, alt) => {
  if (/^data:image\//i.test(src)) return null; if (/^https?:\/\//i.test(src)) return `<img src="${esc(src)}" alt="${esc(alt)}">`;
  try {
    const f = fs.realpathSync(path.resolve(dir, decodeURIComponent(String(src).split(/[?#]/)[0]))); const mime = PICTURES[ext(f)];
    if (!mime || !(inside(fs.realpathSync(dir), f) || (root && inside(fs.realpathSync(root), f))) || fs.statSync(f).size > 25e6) return null;
    return `<img src="data:${mime};base64,${fs.readFileSync(f).toString('base64')}" alt="${esc(alt)}">`;
  } catch { return null; }
};
const plain = (text, title) => documentHtml('', { title }).replace('<body>', `<body><pre style="background:none;border:0;padding:0">${esc(text)}</pre>`);

export function createPdf({ appRoot, resolveIn, blockedFor = () => () => '', beforeChange = async () => {}, afterChange = async () => {}, markCreated = () => {}, register = () => {} }) {
  // An artifact by its title or its file name without the kind.
  function artifact(ws, name) {
    if (!ws) return ''; const dir = path.join(resolveIn(ws, '.'), '.comedy', 'artifacts'); const slug = artifactSlug(name);
    const found = ARTIFACTS.map((e) => path.join(dir, `${slug}.${e}`)).filter((f) => fs.existsSync(f)); return found.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || '';
  }
  // What is printed: { url } of the web, or { html } / { file, root } of our own.
  async function pageOf(args, ws, blocked) {
    const given = String(args.source ?? args.file ?? args.url ?? '').trim(); const title = String(args.title || '').trim();
    const texts = [args.markdown ?? args.content, args.html].filter((x) => typeof x === 'string' && x.trim()); if (texts.length + (given ? 1 : 0) !== 1) throw new Error('Give one of these: source (a file, a web address or an artifact\'s title), markdown (a text), or html (a page).');
    const root = ws ? resolveIn(ws, '.') : '';
    if (!given) return typeof args.html === 'string' && args.html.trim() ? { html: args.html, root, name: title || /<title[^>]*>([^<]+)/i.exec(args.html)?.[1]?.trim() } : { html: documentHtml(texts[0], { title, picture: pictures(root || '.', root) }), name: title || /^#\s+(.+)$/m.exec(texts[0])?.[1]?.replace(/[*_`]/g, '') };
    if (/^https?:\/\//i.test(given)) { const why = blocked(given); if (why) throw new Error(why); return { url: given, name: title }; }
    let file = resolveIn(ws, given); let st = await fsp.stat(file).catch(() => null);
    if (!st) { file = artifact(ws, given); st = file ? await fsp.stat(file) : null; }
    if (!st) throw new Error(`There is no file or artifact "${given}". find_files finds a file by name.`); if (!st.isFile()) throw new Error(`${given} is a folder. Name one file in it.`);
    const base = path.basename(file); const name = title || base.replace(/\.(slides\.md|chart\.json|table\.json|[^.]+)$/i, ''); const e = ext(file); const dir = path.dirname(file);
    if (e === 'pdf') throw new Error(`${given} is a PDF already.`);
    if (/^(docx|xlsx|pptx|odt|ods|odp|doc|xls|ppt|rtf)$/.test(e)) throw new Error(`create_pdf can't lay out .${e} files. The program that opens them saves them as a PDF (LibreOffice: soffice --headless --convert-to pdf "${given}").`);
    if (st.size > 30e6) throw new Error(`${given} is ${size(st.size)}, too much for one PDF.`);
    if (PICTURES[e]) return { html: `<!doctype html><meta charset="utf-8"><title>${esc(name)}</title><style>html,body{margin:0;height:100%}body{display:grid;place-items:center}img{max-width:100%;max-height:100vh}</style><img src="data:${PICTURES[e]};base64,${(await fsp.readFile(file)).toString('base64')}" alt="">`, name };
    if (e === 'html' || e === 'htm') return { file, root: root && inside(root, file) ? root : dir, name };
    const text = decodeText(await fsp.readFile(file))?.text; if (text === undefined) throw new Error(`${given} is not a text, a page or a picture, so there is nothing to print.`);
    const art = /[\\/]\.comedy[\\/]artifacts[\\/]/.test(file);
    if (/\.slides\.md$/i.test(base) || args.slides === true) return { html: slidesPage(text, name), name };
    if (/\.chart\.json$/i.test(base)) return { html: chartPage(appRoot, text, name, { print: true }), name }; if (/\.table\.json$/i.test(base) || (art && e === 'csv')) return { html: tablePage(appRoot, text, name, { print: true }), name };
    if (e === 'mmd') return { html: documentHtml(`\`\`\`mermaid\n${text.replace(/^\s*```(?:mermaid)?\s*\n?|\n?```\s*$/g, '')}\n\`\`\``, { title: name }), name };
    if (/^(md|markdown|mdx)$/.test(e)) return { html: documentHtml(text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ''), { title: name, picture: pictures(dir, root) }), name };
    return { html: plain(text, name), name };
  }
  async function create_pdf(args = {}, ws, ctx) {
    const paper = paperOf(args); const blocked = blockedFor(ws, ctx); const page = await pageOf(args, ws, blocked); const signal = ctx?.signal;
    let served = null; let r;
    try { if (!page.url) served = await servePage(page); r = await pagePdf(page.url || served.url, { paper, blocked, signal, settle: page.url ? 900 : 500 }); } finally { served?.close(); }
    if (r.status >= 400) throw new Error(`${page.url} answered ${r.status}, so there is no page to print.`);
    // The name: the one asked for, or the source's own, never over another file.
    const want = String(args.path || '').trim(); let file; let html = page.name || r.title || (page.url ? new URL(page.url).hostname : '') || 'Document';
    if (want) { file = placeOutput(resolveIn(ws, want)); if (await fsp.stat(file).then((s) => s.isDirectory(), () => false)) file = path.join(file, `${fileName(html)}.pdf`); else if (ext(file) !== 'pdf') file = `${file.replace(/\.(md|html?|txt)$/i, '')}.pdf`; } else {
      const dir = ws ? resolveIn(ws, '.') : kindFolder('documents'); const stem = fileName(html); file = path.join(dir, `${stem}.pdf`); for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${stem} (${n}).pdf`);
    }
    const existed = fs.existsSync(file); await fsp.mkdir(path.dirname(file), { recursive: true }); await beforeChange(ctx, file); await fsp.writeFile(file, r.pdf); await afterChange(ctx, file); if (!existed) markCreated(ctx?.sessionId, file); register(file);
    return { text: `PDF saved: ${file}\n${r.pages} page${r.pages === 1 ? '' : 's'}, ${size(r.pdf.length)}${existed ? ' (the file that was there is replaced; undo_changes brings it back)' : ''}. read_file reads its text.\n(Tell the user it is ready and where it is.)`, meta: { studio: { kind: 'file', type: 'pdf', path: file, name: path.basename(file), title: path.basename(file, '.pdf'), detail: `${r.pages} page${r.pages === 1 ? '' : 's'} · ${size(r.pdf.length)}` } } };
  }
  return { create_pdf };
}
const fileName = (s) => String(s || '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || 'Document';
