// Obsidian, Studio, Media file serving and Scratchpad routes, moved out of server.js (lib/routes/):
//   /api/obsidian*       vault status, install, hunt, launch, index, names, project notes, check, open
//   /api/studio/*        office guides, open made file, image file, OCR, vision, colour picker, palette
//   /api/media/file      serve media files written by media tools
//   /api/scratch*        chat scratchpad listing, keep and clear
import fs from 'node:fs';
import path from 'node:path';
import { openMade, imageFile } from '../studio.js';
import { scratchDir, listScratch, clearScratch, keepScratch } from '../workfolders.js';
import { seeImages, pickColors, detectPalette, readImageText, ocrText } from '../vision/index.js';
import { openNote, vaultInfo, knownVaults, obsidianInstalled, listNotes, findVaults, installObsidian, obsidianPlan, OBSIDIAN_DOWNLOAD, reaVaultHunt, launchObsidian } from '../obsidian.js';
import { projectNotesBrief, projectNotesLog } from '../projectnotes.js';
import { LAYOUT_GUIDE } from '../office/pptx.js';
import { DOC_GUIDE } from '../office/docx.js';
import { SHEET_GUIDE } from '../office/xlsx.js';
import { MEDIA_MIME } from '../media/index.js';

export function createObsidianRoutes({ dataDir, send, readBody, resolveIn, isFullPath, NO_FOLDER, projectOf, vaultFor, allVaults, withDownload, mediaKnown }) {
  let noteNames = { vault: '', at: 0, list: [] }; // the vault's note names for the "@" menu, read again every 10 seconds at most
  const pics = (images) => (Array.isArray(images) ? images : []).filter((x) => x && x.data).slice(0, 20).map((x) => ({ name: String(x.name || 'image'), mime: String(x.mime || 'image/png'), data: String(x.data) }));

  return async function handleObsidianRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    if (!p.startsWith('/api/obsidian') && !p.startsWith('/api/studio/') && p !== '/api/media/file' && !p.startsWith('/api/scratch')) return false;

    // ---- Obsidian: which vault a chat's folder uses, vaults Obsidian knows, opening a note in Obsidian or Explorer.
    // ?scan=1 also lists every vault the Obsidian app has on this PC (lib/obsidian.js findVaults: its own vault list).
    if (p === '/api/obsidian' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || '';
      const proj = projectOf(ws);
      const v = vaultFor(ws);
      const scan = url.searchParams.get('scan') === '1'; const found = scan ? await findVaults() : [];
      const here = await obsidianInstalled(url.searchParams.get('fresh') === '1');
      const plan = scan && !found.length && !here ? await obsidianPlan() : { can: false, via: '', size: '' }; // (only looked up when the card offers it)
      return send(res, 200, { vault: v ? vaultInfo(v) : null, from: proj?.vault ? 'project' : v ? 'settings' : '', project: proj?.vault ? proj.name : '', known: knownVaults(), found,
        installed: here, canInstall: plan.can, installVia: plan.via, download: { ...OBSIDIAN_DOWNLOAD, ...(plan.can ? { size: plan.size } : {}) } });
    }
    // Installing Obsidian (winget, or its own release: lib/obsidian.js): only the page asks for this, after the user said yes.
    if (p === '/api/obsidian/install' && m === 'POST') {
      const r = (await obsidianPlan()).via === 'release' ? await installObsidian({ dataDir }) // (it has its own row in the download bar)
        : await withDownload({ name: 'Obsidian', kind: 'obsidian', from: 'winget', step: 'install' }, async (d) => {
          const x = await installObsidian();
          if (!x.ok) d.fail(x.output);
          return x;
        });
      return send(res, 200, { ...r, installed: await obsidianInstalled(true) });
    }
    // The emergency search when none was found (REA reads the installed Obsidian to learn where it keeps them).
    if (p === '/api/obsidian/hunt' && m === 'POST') {
      const { fresh } = await readBody(req);
      return send(res, 200, await reaVaultHunt({ fresh: !!fresh }));
    }
    if (p === '/api/obsidian/launch' && m === 'POST') {
      try { return send(res, 200, await launchObsidian()); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/obsidian/index' && m === 'GET') { // folders and the newest note names, for the model to pick a folder and links from
      const v = vaultFor(url.searchParams.get('workspace') || '');
      if (!v || !vaultInfo(v)?.ok) return send(res, 200, { folders: [], notes: [] });
      const { notes, folders } = await listNotes(v);
      return send(res, 200, { folders: folders.map((f) => f.rel).filter(Boolean).slice(0, 60), notes: notes.sort((a, b) => b.mtime - a.mtime).slice(0, 60).map((n) => n.name) });
    }
    // Note names for the "@" menu: the ones that match, newest first, and how many there are.
    if (p === '/api/obsidian/names' && m === 'GET') {
      const v = vaultFor(url.searchParams.get('workspace') || '');
      if (!v || !vaultInfo(v)?.ok) return send(res, 200, { vault: '', notes: [], total: 0 });
      let all = noteNames.vault === v && Date.now() - noteNames.at <= 10000 ? noteNames.list : null;
      if (!all) { all = (await listNotes(v)).notes.sort((a, b) => b.mtime - a.mtime).map((n) => ({ name: n.name, rel: n.rel, folder: n.folder })); noteNames = { vault: v, at: Date.now(), list: all }; }
      const words = String(url.searchParams.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean);
      const hits = all.filter((n) => words.every((w) => n.rel.toLowerCase().includes(w)));
      return send(res, 200, { vault: vaultInfo(v).name, notes: hits.slice(0, Math.max(1, Number(url.searchParams.get('limit')) || 5)), total: hits.length });
    }
    // Project notes (lib/projectnotes.js): the project a chat works on, found in the connected vault, and its brief for
    // the prompt; after each job, the log entry, the rules the user stated and the model, written into its notes.
    if (p === '/api/obsidian/project' && m === 'POST') {
      const b = await readBody(req);
      try { return send(res, 200, await projectNotesBrief(vaultFor(b.workspace || ''), b)); } catch (e) { return send(res, 200, { vault: null, project: null, brief: '', error: e.message }); }
    }
    if (p === '/api/obsidian/project/log' && m === 'POST') {
      const b = await readBody(req);
      try { return send(res, 200, await projectNotesLog(vaultFor(b.workspace || ''), b)); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/obsidian/check' && m === 'POST') {
      const { path: dir } = await readBody(req);
      return send(res, 200, { vault: dir ? vaultInfo(dir) : null });
    }
    if (p === '/api/obsidian/open' && m === 'POST') {
      const { path: file, reveal } = await readBody(req);
      try { return send(res, 200, await openNote(file, !!reveal, allVaults())); } catch (e) { return send(res, 400, { error: e.message }); }
    }

    // ---- studio: open a file the app made, hand an image to the page, read the text in attached images
    if (p === '/api/studio/guides' && m === 'GET') return send(res, 200, { layouts: LAYOUT_GUIDE, doc: DOC_GUIDE, sheet: SHEET_GUIDE });
    if (p === '/api/studio/open' && m === 'POST') {
      const { path: file, reveal } = await readBody(req);
      try { return send(res, 200, openMade(file, !!reveal)); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/studio/image' && m === 'POST') {
      const { path: file, workspace } = await readBody(req);
      try {
        if (!workspace && !isFullPath(String(file || ''))) throw new Error(`${NO_FOLDER}: use a full path`);
        return send(res, 200, await imageFile(resolveIn(workspace, String(file || ''))));
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/studio/ocr' && m === 'POST') {
      const { images } = await readBody(req);
      try {
        const results = await readImageText(pics(images));
        return send(res, 200, { results, text: ocrText(results) });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    // Built-in vision: full pixel report for models that can't see, or compact companion telemetry for native vision models (lib/vision/see.js).
    if (p === '/api/studio/vision' && m === 'POST') {
      const { images, path: file, paths, compare, workspace, region, points, show, mode, ocr, findText, find_text } = await readBody(req);
      try {
        let list = pics(images);
        const addPath = (f) => {
          if (!f) return;
          if (!workspace && !isFullPath(String(f))) throw new Error(`${NO_FOLDER}: use a full path`);
          list.push({ name: path.basename(String(f)), path: resolveIn(workspace, String(f)) });
        };
        if (!list.length && file) addPath(file);
        if (Array.isArray(paths)) for (const fp of paths) addPath(fp);
        if (typeof compare === 'string' && compare.trim()) addPath(compare);
        if (!list.length) throw new Error('No image to look at.');
        const wantCompare = compare === true || (typeof compare === 'string' && compare.trim().length > 0) || show === 'diff';
        return send(res, 200, await seeImages(list, { region, points, show, mode, ocr: ocr !== false, compare: wantCompare, findText: findText || find_text || '' }));
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    // The colour picker (hidden plugin, lib/vision/pick.js): exact colours at points, a text's colours, or a picture's
    // colour roles, cleaned of compression noise. Attached images or a file.
    if (p === '/api/studio/pick' && m === 'POST') {
      const { images, path: file, workspace, points, region, findText, find_text, formats, texts } = await readBody(req);
      try {
        let list = pics(images);
        if (!list.length && file) {
          if (!workspace && !isFullPath(String(file))) throw new Error(`${NO_FOLDER}: use a full path`);
          list = [{ name: path.basename(String(file)), path: resolveIn(workspace, String(file)) }];
        }
        if (!list.length) throw new Error('No image to pick colours from.');
        return send(res, 200, await pickColors(list, { points, region, findText: findText || find_text || '', formats, texts: texts === true }));
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    // Colour palettes (EveryInk's palette from a picture, refined): attached images or a file.
    if (p === '/api/studio/palette' && m === 'POST') {
      const { images, path: file, workspace, count, method } = await readBody(req);
      try {
        let list = pics(images);
        if (!list.length && file) {
          if (!workspace && !isFullPath(String(file))) throw new Error(`${NO_FOLDER}: use a full path`);
          list = [{ name: path.basename(String(file)), path: resolveIn(workspace, String(file)) }];
        }
        if (!list.length) throw new Error('No image to scan.');
        return send(res, 200, await detectPalette(list, { count, method }));
      } catch (e) { return send(res, 400, { error: e.message }); }
    }

    // A picture, sound or video a media tool made, for its card in the chat (shown or played from memory). Only files
    // the media tools wrote, at most 300 MB.
    if (p === '/api/media/file' && m === 'POST') {
      const { path: file } = await readBody(req);
      const f = String(file || '');
      if (!mediaKnown().has(f)) return send(res, 404, { error: 'not a file Comedy Harness made' });
      const mime = MEDIA_MIME[path.extname(f).slice(1).toLowerCase()];
      let st = null; try { st = fs.statSync(f); } catch { /* gone */ }
      if (!mime || !st?.isFile()) return send(res, 404, { error: 'The file isn’t there anymore.' });
      if (st.size > 300 * 1024 * 1024) return send(res, 413, { error: 'The file is larger than 300 MB.' });
      res.writeHead(200, { 'content-type': mime, 'content-length': st.size, 'cache-control': 'no-store' });
      fs.createReadStream(f).pipe(res);
      return;
    }
    // A chat's scratchpad (lib/workfolders.js): what is in it, keep a file (copied to the project folder or the Comedy
    // Harness folder), clear it.
    if (p === '/api/scratch' && m === 'GET') {
      const dir = scratchDir(dataDir, url.searchParams.get('sessionId') || '');
      return send(res, 200, { dir, files: await listScratch(dir) });
    }
    if (p === '/api/scratch/keep' && m === 'POST') {
      const { sessionId, path: file, workspace } = await readBody(req);
      try { return send(res, 200, { ok: true, path: await keepScratch(file, { dir: scratchDir(dataDir, sessionId), workspace: workspace && fs.existsSync(workspace) ? workspace : '' }) }); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/scratch/clear' && m === 'POST') {
      const { sessionId } = await readBody(req);
      await clearScratch(scratchDir(dataDir, sessionId)).catch(() => {});
      return send(res, 200, { ok: true });
    }
    return false;
  };
}
