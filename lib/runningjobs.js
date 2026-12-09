// Which models are running right now, and where (2026-12-09). Each chat that runs a turn (the app's windows, chats
// a model started with start_session, the terminal CLI) writes a small file in <data>/running every step and removes
// it when the turn ends; a file not refreshed for 90 s is from a run that died and counts as gone. Files rather than
// memory, because the CLI is its own process with its own copy of the server, and the app can have several windows.
// The page and the CLI read the list for their folder and tell their model (public/forks.js othersNote): "2 models are
// currently running in this project…".
import fsp from 'node:fs/promises';
import path from 'node:path';

const safe = (id) => String(id || '').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 80);
const normWs = (p) => String(p || '').replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();

export function createRunning(dir, { ttlMs = 90000, now = () => Date.now() } = {}) {
  const file = (id) => path.join(dir, `${safe(id)}.json`);
  const read = async (f) => { try { return JSON.parse(await fsp.readFile(f, 'utf8')); } catch { return null; } };
  return {
    // A step of a running turn: { id, title, workspace, model, what, by ('app' | 'cli' | 'automation'), startedBy }.
    async beat(info = {}) {
      const id = safe(info.id);
      if (!id) return null;
      await fsp.mkdir(dir, { recursive: true });
      const old = await read(file(id));
      const e = {
        id, title: String(info.title || '').slice(0, 120), workspace: String(info.workspace || ''), model: String(info.model || '').slice(0, 80),
        what: String(info.what || '').replace(/\s+/g, ' ').trim().slice(0, 160), by: ['cli', 'automation'].includes(info.by) ? info.by : 'app',
        startedBy: info.startedBy ? String(info.startedBy).slice(0, 120) : '', since: old?.since || now(), at: now(),
      };
      const tmp = `${file(id)}.${process.pid}.${Date.now()}.tmp`;
      try { await fsp.writeFile(tmp, JSON.stringify(e)); await fsp.rename(tmp, file(id)); } catch { await fsp.rm(tmp, { force: true }).catch(() => {}); }
      return e;
    },
    async end(id) { await fsp.rm(file(id), { force: true }).catch(() => {}); },
    // The others running in this folder (or, with no folder given, everywhere), newest first. Old files are removed.
    async list({ workspace = null, exclude = '' } = {}) {
      let names = [];
      try { names = (await fsp.readdir(dir)).filter((n) => n.endsWith('.json')); } catch { return []; }
      const out = [];
      for (const n of names) {
        const e = await read(path.join(dir, n));
        if (!e || now() - Number(e.at || 0) > ttlMs) { await fsp.rm(path.join(dir, n), { force: true }).catch(() => {}); continue; }
        if (exclude && e.id === safe(exclude)) continue;
        if (workspace !== null && normWs(e.workspace) !== normWs(workspace)) continue;
        out.push(e);
      }
      return out.sort((a, b) => b.since - a.since);
    },
  };
}
