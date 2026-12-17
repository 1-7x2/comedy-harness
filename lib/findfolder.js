// Where a folder is that was dropped into the browser version. A browser gives a page the folder's name and what is in
// it, not its place on the disk (the desktop app gets that from the system). The server runs on the same PC, so it looks
// in the usual places for the one folder with that name and those things in it. Only names are compared.
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const SKIP = /^(?:node_modules|\.git|\.hg|\.svn|\.cache|AppData|Library|\$RECYCLE\.BIN|System Volume Information|Windows|Program Files.*|ProgramData|__pycache__|\.venv|venv|dist|build|target)$/i;
const USUAL = ['Desktop', 'Downloads', 'Documents', 'Pictures', 'Videos', 'Movies', 'Music', 'Projects', 'projects', 'code', 'dev', 'src', 'repos', 'source'];

// name, names: the folder and (some of) what is directly in it. near: folders to look in and beside first (the projects).
export async function findFolder({ name, names = [], near = [] }, { home = os.homedir(), depth = 4, limit = 15000, ms = 2500 } = {}) {
  const want = String(name || ''); const inside = names.map(String).slice(0, 200);
  if (!want || /[\\/]/.test(want) || want === '..' || want === '.') return [];
  const same = process.platform === 'linux' ? (a, b) => a === b : (a, b) => a.toLowerCase() === b.toLowerCase();
  const until = Date.now() + ms; const found = new Set(); const seen = new Set(); let looked = 0;
  const cloud = await fsp.readdir(home, { withFileTypes: true }).then((l) => l.filter((e) => e.isDirectory() && /^OneDrive|^Dropbox|^iCloud/i.test(e.name)).map((e) => path.join(home, e.name))).catch(() => []);
  const queue = [...near.filter(Boolean).flatMap((p) => [[path.dirname(p), 1], [p, depth]]), ...USUAL.map((d) => [path.join(home, d), depth]), ...cloud.map((d) => [d, depth]), [home, 1]];
  for (let at = 0; at < queue.length && looked < limit && Date.now() < until; at++) {
    const [dir, left] = queue[at]; const key = path.resolve(dir).toLowerCase();
    if (seen.has(`${key}|${left}`)) continue; seen.add(`${key}|${left}`);
    let list; try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    looked++;
    for (const e of list) {
      if (!e.isDirectory()) continue;
      const full = path.join(dir, e.name);
      if (same(e.name, want)) {
        const has = new Set((await fsp.readdir(full).catch(() => [])).map((x) => x.normalize('NFC')));
        if (inside.every((x) => has.has(x.normalize('NFC'))) && (inside.length || !has.size)) found.add(path.resolve(full));
      }
      if (left > 1 && !SKIP.test(e.name) && !e.name.startsWith('.')) queue.push([full, left - 1]);
    }
  }
  return [...found].slice(0, 5);
}
