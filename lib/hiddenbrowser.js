// macOS: the browser that Comedy Harness runs hidden (pictures, videos, PDFs, pages the AI reads) must not get what is meant
// for the person's own one.
//
// macOS counts every running copy of Chrome as the same app. A link in Mail, a click on Chrome's icon or our own "Set Up in
// Chrome" goes to the one that started first, hidden or not. When that was ours, the page opened where nobody sees it, and
// nothing happened on the screen (measured on GitHub's Mac on 2026-12-27, with Chrome and Edge). On Windows and Linux a
// browser finds the one that runs by its profile folder, and ours has a folder of its own.
//
// An app in another folder is another app for macOS. So the hidden one runs from a copy, made the way the Finder does it:
// both share their place on the disk, so 750 MB took 0.15 seconds and no space there. Where that isn't possible, the browser
// itself starts as before. (Tried on the same Mac and no good: a folder of links to the browser, with or without an id of its
// own. It starts, but its graphics part crashes and no page answers. With only the program itself copied, macOS ends it.)
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const DAY = 24 * 60 * 60 * 1000; // macOS clears old files out of its folder for temporary ones, so a copy is made anew every day
const making = new Map(); // the program -> its copy on the way
const cloned = (app, to) => promisify(execFile)('/bin/cp', ['-c', '-R', app, to], { timeout: 60_000 });

// Do copies share their place on this disk? They do on APFS, and macOS itself has only run from APFS since 10.15 (2019): so it is
// the kind of disk that "/" is on. (Node's own "only when it can" isn't there on macOS.) Never compare with a fixed number: macOS
// gives a file system that it loads the next free one (kpi_vfs.c in its kernel). APFS is 26 on most Macs, and someone had 24 on
// macOS 10.13. With the "26" that stood here such a Mac got no copy, and links opened in the hidden browser again (most likely what
// happened on one of GitHub's on 2027-01-01; the check writes the numbers into its log since then).
const sharesPlace = async (app, dir, statfs) => (await fsp.stat(app)).dev === (await fsp.stat(dir)).dev && (await statfs(dir)).type === (await statfs('/')).type;

// The program to start for a hidden browser. clone: only a copy that shares its place on the disk (false: any, for the checks).
// statfs and cp: stand-ins for the checks, which play Macs with other numbers.
export function hiddenExe(exe, { platform = process.platform, dir = path.join(os.tmpdir(), 'comedy-hidden-browser'), clone = true, statfs = fsp.statfs, cp = cloned } = {}) {
  const [, app, file] = (platform === 'darwin' && /^(.+\.app)\/Contents\/MacOS\/([^/]+)$/.exec(exe)) || [];
  if (!file) return Promise.resolve(exe);
  const key = `${exe}\n${dir}`;
  if (!making.has(key)) making.set(key, copyOf(app, file, dir, clone, statfs, cp).catch(() => exe).finally(() => making.delete(key)));
  return making.get(key);
}
async function copyOf(app, file, dir, clone, statfs, cp) {
  const st = await fsp.stat(path.join(app, 'Contents', 'Info.plist')); // (it changes with every update of the browser)
  const name = `${file}-${Math.round(st.mtimeMs)}-${st.size}-`; const inside = path.join(path.basename(app), 'Contents', 'MacOS', file);
  await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
  const all = (await fsp.readdir(dir)).map((n) => ({ n, at: Number(/-(\d+)$/.exec(n)?.[1]) || 0 }));
  const good = all.filter((c) => c.n.startsWith(name) && Date.now() - c.at < DAY).sort((a, b) => b.at - a.at).map((c) => path.join(dir, c.n, inside)).find((f) => fs.existsSync(f));
  if (good) return good;
  if (clone && !(await sharesPlace(app, dir, statfs))) throw new Error('it would take the space of a second browser');
  const to = path.join(dir, `${name}${Date.now()}`); const half = path.join(dir, `half-${process.pid}-${Date.now()}`);
  try {
    await fsp.mkdir(half);
    if (clone) await cp(app, half);
    else await fsp.cp(app, path.join(half, path.basename(app)), { recursive: true, verbatimSymlinks: true });
    await fsp.rename(half, to);
  } catch (e) { await fsp.rm(half, { recursive: true, force: true }).catch(() => {}); throw e; }
  // The ones from days before (a hidden browser doesn’t run for days, and half a copy is from a program that ended).
  for (const c of all) if (Date.now() - c.at > 2 * DAY) fsp.rm(path.join(dir, c.n), { recursive: true, force: true }).catch(() => {});
  return path.join(to, inside);
}
