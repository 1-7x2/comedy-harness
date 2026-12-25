// Export All and Import All (lib/everything.js), for the window of the two buttons in the top bar (public/everythingwindow.js):
//   GET  /api/everything                  what there is, by part, with sizes; the vaults on this PC
//   GET  /api/everything/vault            one folder of a vault, to pick notes from (first=1: what is ticked at first too; find=words: what is called that)
//   POST /api/everything/vault            how much is picked: { path, picks } -> { count, bytes }
//   POST /api/everything/export           -> { job, url, name }; the page opens the url like any download
//   POST /api/everything/receive, /piece  a file to import, brought in piece by piece; /inspect says what is in it
//   POST /api/everything/import, /drop    does it, or forgets the file
//   GET  /api/everything/job              how far an export or import is, and what became of it
// GET /export-all/<token> (server.js) is the download itself: outside /api, because a download can't send the app's header.
import fs from 'node:fs';
import { PRIVATE_DIR, findVaults, vaultInfo } from '../obsidian.js';

export function createEverythingRoutes({ everything, getSettings, isFullPath, readBody, send }) {
  const isPrivate = (name) => PRIVATE_DIR.test(name);
  const folder = (p) => { const s = String(p || ''); if (!isFullPath(s) || !fs.existsSync(s)) throw Object.assign(new Error('That folder can’t be opened.'), { code: 'path' }); return s; };
  return async function handleEverythingRoutes(req, res, url) {
    const p = url.pathname; const m = req.method; if (p !== '/api/everything' && !p.startsWith('/api/everything/')) return false;
    const q = (k) => String(url.searchParams.get(k) || '');
    try {
      if (m === 'GET') {
        if (p === '/api/everything') {
          const [parts, found] = await Promise.all([everything.overview(), findVaults().catch(() => [])]); const vaults = found.map((v) => ({ name: v.name, path: v.path }));
          const mine = getSettings().obsidianVault; if (mine && vaultInfo(mine)?.ok && !vaults.some((v) => v.path.toLowerCase() === mine.toLowerCase())) vaults.unshift({ name: vaultInfo(mine).name, path: mine });
          return send(res, 200, { ...parts, vaults });
        }
        if (p === '/api/everything/vault') { const at = folder(q('path')); if (q('find')) return send(res, 200, { entries: await everything.vaultFind(at, q('find')) }); return send(res, 200, { entries: await everything.vaultFolder(at, q('folder'), isPrivate), ...(q('first') === '1' ? { picks: await everything.vaultStart(at, isPrivate) } : {}) }); }
        if (p === '/api/everything/job') { const j = everything.status(q('id')); return j ? send(res, 200, j) : send(res, 404, { error: 'not found' }); }
        return false;
      }
      if (m !== 'POST') return false;
      if (p === '/api/everything/piece') return send(res, 200, await everything.piece(q('id'), q('at'), req));
      const b = await readBody(req);
      if (p === '/api/everything/vault') return send(res, 200, await everything.vaultSize(folder(b.path), b.picks));
      if (p === '/api/everything/export') return send(res, 200, await everything.prepare({ ...b, vault: b.vault?.path ? { path: folder(b.vault.path), picks: b.vault.picks } : null }));
      if (p === '/api/everything/receive') return send(res, 200, await everything.receive(b));
      if (p === '/api/everything/inspect') { // (the notes go to the vault of that name, when there is one here)
        const r = await everything.inspect(b.id); const same = r.vault ? (await findVaults().catch(() => [])).find((v) => v.name.toLowerCase() === r.vault.toLowerCase()) : null;
        return send(res, 200, { ...r, ...(r.vault ? { vaultTo: same?.path || everything.newVaultFolder(r.vault) } : {}) });
      }
      if (p === '/api/everything/import') return send(res, 200, await everything.start(b));
      if (p === '/api/everything/drop') { await everything.drop(b.id); return send(res, 200, { ok: true }); }
      return false;
    } catch (e) { return send(res, e.code ? 400 : 500, { error: e.message, code: typeof e.code === 'string' ? e.code : '' }); }
  };
}
