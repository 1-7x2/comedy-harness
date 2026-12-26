// Files and folders, previews, artifacts and pictures, moved out of server.js (lib/routes/):
//   /api/fs/*, /api/extract, /api/workspace/changes   reading, finding and choosing files and folders
//   /api/preview, /api/artifact*, /api/funnel/docx    pages the AI builds, and what they keep
//   /api/web-images, /api/media/image, /api/link-check
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { readDocument } from '../pdfpages.js';
import { findFolder } from '../findfolder.js';
import { watchWorkspace, changesSince, waitForChanges } from '../watcher.js';
import { scanTree } from '../scan.js';
import { decodeText } from '../textfile.js';
import { formatFoundImages } from '../webimages.js';
import { chartPage, tablePage, slidesPage, documentPage, withRuntime, inlineWidget, isArtifactSlug } from '../artifactkit.js';

export function createFileRoutes({
  artifactUrl, blockedAddress, discoverCustomizations, fileIndex, findImages, getSettings, instructionsFor,
  isFullPath, linkIsReal, localWs, mcpAppCsp, namedFiles, namedFilesNote, newProjectFolder, NO_FOLDER, pickFolder,
  previewUrlFor, projectDocsFor, readBody, resolveIn, revealPath, ROOT, send, serverLlm, webPolicy,
}) {
  return async function handleFileRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    const settings = getSettings();

    // ---- Files changed in a project folder outside the chat (lib/watcher.js): the changes after ?since=<seq>; with
    // ?wait=<ms> (at most 60 s) it waits for the next one when there is none yet.
    if (p === '/api/workspace/changes' && m === 'GET') {
      const ws = url.searchParams.get('ws') || '';
      if (!localWs(ws) || !fs.existsSync(ws)) return send(res, 400, { error: 'ws must be a project folder on this computer' });
      const since = Number(url.searchParams.get('since')) || 0;
      const wait = Math.max(0, Math.min(60000, Number(url.searchParams.get('wait')) || 0));
      try { watchWorkspace(ws); } catch (e) { return send(res, 200, { ws, seq: 0, changes: [], error: e.message }); }
      const now = changesSince(ws, since) || { ws, seq: 0, changes: [] };
      if (now.changes.length || !wait) return send(res, 200, now);
      const ac = new AbortController(); res.on('close', () => ac.abort());
      return send(res, 200, await waitForChanges(ws, { since, timeoutMs: wait, signal: ac.signal }));
    }

    if (p === '/api/extract' && m === 'POST') {
      const { name, data } = await readBody(req);
      try { return send(res, 200, await readDocument(name || '', Buffer.from(data || '', 'base64'))); }
      catch (e) { return send(res, 422, { error: e.message }); }
    }

    if (p === '/api/fs/dirs' && m === 'POST') {
      const { path: dir } = await readBody(req);
      const target = dir ? path.resolve(dir.startsWith('~') ? path.join(os.homedir(), dir.slice(1)) : dir) : os.homedir();
      try {
        const entries = await fsp.readdir(target, { withFileTypes: true });
        const dirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('$')).map((e) => e.name).sort((a, b) => a.localeCompare(b));
        return send(res, 200, { path: target, parent: path.dirname(target) === target ? null : path.dirname(target), dirs });
      } catch (e) { return send(res, 400, { error: e.message, path: target }); }
    }

    // Where a folder is that was dropped into the browser version (lib/findfolder.js): its name and what is in it are known.
    if (p === '/api/fs/find-folder' && m === 'POST') {
      const { name, names, workspace } = await readBody(req);
      return send(res, 200, { paths: await findFolder({ name, names: Array.isArray(names) ? names : [], near: [workspace, ...(settings.projects || []).map((x) => x.path)] }) });
    }
    if (p === '/api/fs/tree' && m === 'POST') {
      // "Add Folder" in the + menu: what is in the folder, three levels deep, with generated folders and big files
      // marked rather than listed (lib/scan.js), so a big project does not flood the message.
      const { path: dir } = await readBody(req);
      try {
        if (!dir || !(await fsp.stat(dir)).isDirectory()) return send(res, 400, { error: 'not a folder' });
        return send(res, 200, await scanTree(path.resolve(dir), { depth: 3, maxEntries: 300 }));
      } catch (e) { return send(res, 400, { error: e.message }); }
    }

    if (p === '/api/fs/instructions' && m === 'POST') {
      // Project instructions + Customizations rules read automatically each turn.
      const { workspace } = await readBody(req);
      const cust = discoverCustomizations(workspace);
      const instr = instructionsFor(workspace);
      // Skills are not listed here any more: the prompt names the guides and the AI loads one with find_guide when
      // its task needs it (the full catalog of descriptions cost over a thousand tokens on every request).
      const guides = cust.skills.filter((k) => k.enabled && k.autoinvoke !== false).map((k) => ({ name: k.name, description: String(k.description || '').slice(0, 200) }));
      return send(res, 200, { name: instr.name, content: instr.content, guides });
    }
    if (p === '/api/fs/project-docs' && m === 'POST') { const { workspace, chars } = await readBody(req); return send(res, 200, await projectDocsFor(workspace, chars)); }

    // The files a message names that are in the working folder (the app adds the note to the message).
    if (p === '/api/fs/named' && m === 'POST') {
      const { workspace, text } = await readBody(req);
      const list = namedFiles(workspace, String(text || '').slice(0, 8000));
      return send(res, 200, { files: list, note: namedFilesNote(list) });
    }
    // kind: html (with the window.comedy runtime when runtime is set), chart, table, slides, document (HTML to print);
    // chart, table, slides and document pages reach no network (their libraries are inside them).
    // inline: a widget shown inside the chat (lib/artifactkit.js inlineWidget): the app's colours, its height sent to
    // the app, and never any network, an HTML one included.
    if (p === '/api/artifact-view' && m === 'POST') {
      const { content, mcpApp, kind, title = '', runtime, inline } = await readBody(req);
      if (typeof content !== 'string' || content.length > 8 * 1024 * 1024) return send(res, 400, { error: 'content is required (at most 8 MB)' });
      try {
        const NONE = mcpAppCsp(null);
        const wrap = inline ? inlineWidget : (h) => h;
        if (kind === 'chart') return send(res, 200, { url: await artifactUrl(wrap(chartPage(ROOT, content, title)), NONE) });
        if (kind === 'table') return send(res, 200, { url: await artifactUrl(wrap(tablePage(ROOT, content, title)), NONE) });
        if (inline) return send(res, 200, { url: await artifactUrl(inlineWidget(runtime ? withRuntime(content) : content), NONE) });
        if (kind === 'slides') return send(res, 200, { url: await artifactUrl(slidesPage(content, title), NONE.replace("img-src data: blob:", 'img-src data: blob: https:')) });
        if (kind === 'document') return send(res, 200, { url: await artifactUrl(documentPage(content, title), NONE.replace("img-src data: blob:", 'img-src data: blob: https:')) });
        return send(res, 200, { url: await artifactUrl(runtime ? withRuntime(content) : content, mcpApp ? mcpAppCsp(mcpApp.csp) : '') });
      } catch (e) { return send(res, 500, { error: e.message }); }
    }
    // An HTML artifact's own data (window.comedy.store), kept next to it: .comedy/artifacts/<slug>.data.json.
    if (p === '/api/artifacts/data' && (m === 'GET' || m === 'POST')) {
      const b = m === 'GET' ? Object.fromEntries(url.searchParams) : await readBody(req);
      if (!b.workspace || !isArtifactSlug(b.slug)) return send(res, 400, { error: 'workspace and slug are required' });
      const f = path.join(resolveIn(b.workspace, '.'), '.comedy', 'artifacts', `${b.slug}.data.json`);
      let data = {}; try { data = JSON.parse(await fsp.readFile(f, 'utf8')); } catch { /* none yet */ }
      if (m === 'POST') {
        data[String(b.key).slice(0, 200)] = b.value;
        const text = JSON.stringify(data);
        if (text.length > 1024 * 1024) return send(res, 400, { error: 'An artifact keeps at most 1 MB of data.' });
        await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, text);
      }
      return send(res, 200, { data });
    }
    // An HTML artifact asks the AI (window.comedy.ask; the app asked the user first): the model used last answers.
    if (p === '/api/artifacts/ask' && m === 'POST') {
      const { prompt, title } = await readBody(req);
      try { return send(res, 200, { text: await serverLlm('', [{ role: 'system', content: `You answer a question from the interactive page "${String(title || '').slice(0, 100)}" that the user made with Comedy Harness. Answer briefly and directly; the page shows your answer.` }, { role: 'user', content: String(prompt || '').slice(0, 8000) }], { maxTokens: 1200, timeout: 120000 }) }); } catch (e) { return send(res, 200, { error: e.message }); }
    }
    // Earlier versions of an artifact: [{ version, content }].
    if (p === '/api/artifacts/versions' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || ''; const slug = url.searchParams.get('slug') || '';
      if (!ws || !isArtifactSlug(slug)) return send(res, 400, { error: 'workspace and slug are required' });
      const ext = /^[a-z.]{1,12}$/.test(url.searchParams.get('ext') || '') ? url.searchParams.get('ext') : '';
      const vdir = path.join(resolveIn(ws, '.'), '.comedy', 'artifacts', '.versions', slug);
      const files = (await fsp.readdir(vdir).catch(() => [])).filter((f) => !ext || f.endsWith(`.${ext}`)).sort();
      return send(res, 200, { versions: await Promise.all(files.map(async (f) => ({ version: Number(f.split('.')[0]), content: await fsp.readFile(path.join(vdir, f), 'utf8') }))) });
    }
    // DocumentFunnel: Markdown as a Word file (lib/office/docx.js), for "Save as Word".
    if (p === '/api/funnel/docx' && m === 'POST') {
      const { title, markdown } = await readBody(req);
      try { const { buildDocx } = await import('./lib/office/docx.js'); const out = buildDocx({ title: String(title || "Document").slice(0, 120), content: String(markdown || "").slice(0, 2_000_000) }); return send(res, 200, { base64: Buffer.from(out.buffer).toString("base64") }); } catch (e) { return send(res, 500, { error: e.message }); }
    }
    if (p === '/api/preview' && m === 'POST') {
      const { workspace } = await readBody(req);
      try { return send(res, 200, { url: await previewUrlFor(workspace) }); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    // ---- A new project folder for a build asked for in a chat with no folder (No Project): Comedy Harness's own
    // Projects folder, named for the project (the user's name for it, or the model's), never an existing folder.
    if (p === '/api/fs/new-project' && m === 'POST') {
      const { name } = await readBody(req);
      try { return send(res, 200, await newProjectFolder(name)); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    // Which of these full paths exist, and whether each is a folder or a file (paths in replies become clickable).
    if (p === '/api/fs/paths' && m === 'POST') {
      const { paths } = await readBody(req);
      const out = {};
      for (const q of (Array.isArray(paths) ? paths : []).slice(0, 200)) {
        const s = String(q || '');
        // Drive paths only on Windows (no network shares); full paths on macOS and Linux.
        if (!(process.platform === 'win32' ? /^[A-Za-z]:[\\/]/.test(s) : /^\/(?!\/)/.test(s)) || s.length > 400) { out[s] = null; continue; }
        try { const st = await fsp.stat(s); out[s] = st.isDirectory() ? 'dir' : st.isFile() ? 'file' : null; } catch { out[s] = null; }
      }
      return send(res, 200, { paths: out });
    }
    // Pictures found for a message before the model answers it (public/autolookup.js autoPictures), under the same Internet
    // policy as the tool.
    if (p === '/api/web-images' && m === 'POST') {
      const { query, count, sessionId, workspace } = await readBody(req);
      const no = webPolicy('find_images', { query }, workspace || '', {});
      if (no) return send(res, 200, { images: [], error: no.refuse || no.ask });
      const ac = new AbortController(); res.on('close', () => ac.abort());
      try { const r = await findImages({ query, count }, { sessionId: String(sessionId || ''), signal: ac.signal }); return send(res, 200, { ...r, text: formatFoundImages(r) }); }
      catch (e) { return send(res, 200, { images: [], error: e.message }); }
    }
    // Pictures in answers (public/markdown.js): a file of the working folder, or a web picture the user clicked to load.
    // Pictures only, at most 10 MB; web addresses that point into this PC or the local network are refused.
    if (p === '/api/media/image' && m === 'POST') {
      const { workspace, src } = await readBody(req);
      const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif', ico: 'image/x-icon' };
      try {
        const s2 = String(src || '');
        if (/^https?:\/\//i.test(s2)) {
          const blocked = blockedAddress(s2); if (blocked) throw new Error(blocked);
          const r = await fetch(s2, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { accept: 'image/*' } });
          const type = String(r.headers.get('content-type') || '').split(';')[0].trim();
          if (!r.ok || !/^image\//.test(type)) throw new Error(`not a picture (${r.status} ${type || 'no type'})`);
          if (blockedAddress(r.url)) throw new Error(blockedAddress(r.url));
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length > 10 * 1024 * 1024) throw new Error('larger than 10 MB');
          return send(res, 200, { dataUrl: `data:${type};base64,${buf.toString('base64')}` });
        }
        if (!workspace) throw new Error('No working folder to find the picture in.');
        const file = resolveIn(workspace, decodeURIComponent(s2.replace(/^\.\//, '').replace(/[?#].*$/, '')));
        const ext = path.extname(file).slice(1).toLowerCase();
        if (!MIME[ext]) throw new Error('not a picture');
        const st = await fsp.stat(file);
        if (st.size > 10 * 1024 * 1024) throw new Error('larger than 10 MB');
        return send(res, 200, { dataUrl: `data:${MIME[ext]};base64,${(await fsp.readFile(file)).toString('base64')}` });
      } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/fs/reveal' && m === 'POST') {
      const { path: target } = await readBody(req);
      try { return send(res, 200, await revealPath(target)); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/fs/files' && m === 'POST') {
      // File & folder search inside the working folder, for @ mentions.
      // files, folders: how many to send of each ("Show more" asks for more); fileCount, folderCount: how many there are.
      const { workspace, q = '', files: most = 30, folders: mostFolders = 10 } = await readBody(req);
      if (!workspace || !fs.existsSync(workspace)) return send(res, 200, { files: [], folders: [], fileCount: 0, folderCount: 0 }); // No project, or its folder is gone or on another machine: no folder to look in
      const root = resolveIn(workspace, '.');
      const needle = String(q).toLowerCase();
      // The folder's files come from the file index (lib/indexes.js): listed once, kept current by watching it.
      const all = await fileIndex.list(root);
      const found = all.files.filter((rel) => !needle || rel.toLowerCase().includes(needle));
      const folders = all.folders.filter((rel) => !needle || rel.toLowerCase().includes(needle));
      const score = (r) => (path.basename(r).toLowerCase().startsWith(needle) ? 0 : 1) * 1000 + r.length;
      const upTo = (n, d) => Math.max(1, Math.round(Number(n)) || d);
      return send(res, 200, { files: found.sort((a, b) => score(a) - score(b)).slice(0, upTo(most, 30)), folders: folders.slice(0, upTo(mostFolders, 10)), fileCount: found.length, folderCount: folders.length });
    }
    // A picture, PDF, Office file, sound or video of the working folder, as it is: "@" attaches it the way the + button
    // attaches one from anywhere.
    if (p === '/api/fs/bytes' && m === 'POST') {
      const { workspace, path: rel } = await readBody(req);
      try {
        if (!workspace) throw new Error(`${NO_FOLDER}: use a full path`);
        if (!fs.existsSync(workspace)) throw new Error('the working folder is gone'); // (resolveIn would read the home folder instead)
        // Only from inside the folder, also behind a link: the menu lists nothing else.
        const [root, file] = await Promise.all([fsp.realpath(resolveIn(workspace, '.')), fsp.realpath(resolveIn(workspace, rel))]);
        const inside = path.relative(root, file);
        if (!inside || inside.split(path.sep)[0] === '..' || path.isAbsolute(inside)) throw new Error('that file is outside the working folder');
        const st = await fsp.stat(file);
        if (!st.isFile()) throw new Error('not a file');
        if (st.size > 200e6) throw new Error('file is larger than 200 MB');
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
        return undefined;
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/fs/read' && m === 'POST') {
      const { workspace, path: rel } = await readBody(req);
      try {
        if (!workspace && !isFullPath(rel)) throw new Error(`${NO_FOLDER}: use a full path`);
        const file = resolveIn(workspace, rel);
        const st = await fsp.stat(file);
        if (st.size > 2_000_000) throw new Error('file is larger than 2 MB');
        const buf = await fsp.readFile(file);
        const got = decodeText(buf);
        if (!got) throw new Error('looks like a binary file');
        return send(res, 200, { text: got.text });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }

    if (p === '/api/fs/pick' && m === 'POST') {
      const { start, purpose } = await readBody(req);
      try { return send(res, 200, await pickFolder(start, purpose)); } catch (e) { return send(res, 500, { error: e.message }); }
    }
    if (p === '/api/fs/mkdir' && m === 'POST') {
      const { path: dir } = await readBody(req);
      await fsp.mkdir(dir, { recursive: true });
      return send(res, 200, { ok: true, path: path.resolve(dir) });
    }

    // ---- Link check: does a typed link point at a real site? Colors links in the composer and chat.
    if (p === '/api/link-check' && m === 'POST') {
      const { urls = [] } = await readBody(req);
      const list = [...new Set((Array.isArray(urls) ? urls : []).map(String))].slice(0, 20);
      const results = {};
      await Promise.all(list.map(async (raw) => { results[raw] = await linkIsReal(raw); }));
      return send(res, 200, { results });
    }
    return false;
  };
}
