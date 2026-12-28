// Throwaway copies for testing (2026-12-09): a copy of the project (or one folder of it) in the chat's scratchpad,
// Scratchpad\<chat id>\throwaway\<name>, with a throwaway data folder next to it, so an AI can try what could break
// things (deleting data, a migration, a reset, a command it is unsure of, a test that writes files) without touching
// the user's real project. What is in the folder now is copied, uncommitted changes included, which a Git worktree
// (enter_worktree) does not have; it works in a folder without Git too. Big dependency folders (node_modules, .venv…)
// are linked instead of copied, so tests run without a reinstall (installing in the copy would change the real ones:
// link: false copies them). Caches are left out, and .git (the copy has no history). The scratchpad is the chat's own
// folder, so the copy needs no approval and goes when the chat's scratchpad goes. Async all the way: the server runs
// inside the desktop app's main process, and a long synchronous copy would freeze the window.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';

// git, async (no shell): { ok, out, err }. Only local commands here (a clone of a folder on this PC): never the network.
const git = (args, cwd) => new Promise((resolve) => {
  execFile('git', args, { cwd, windowsHide: true, timeout: 180000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || err?.message || '').trim() }));
});

export const THROWAWAY = 'throwaway';
// Linked, not copied (the user's installed dependencies).
export const LINK_DIRS = new Set(['node_modules', '.venv', 'venv', 'env', '.tox', 'bower_components', 'Pods', '.bundle']);
// Left out: caches and what tools make again, and Git's own folder.
export const SKIP_DIRS = new Set(['.git', '.hg', '.svn', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.cache', '.parcel-cache', '.turbo', '.nyc_output', 'coverage', '.gradle', '.idea', '.vs', '.DS_Store']);
const MAX_FILES = 30000;
const MAX_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB copied at most (links don't count)

const safeName = (n) => String(n || '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '').slice(0, 60) || 'copy'; // no spaces: easier in commands
const inside = (root, p) => { const r = path.relative(root, p); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
export const throwawayRoot = (scratch) => path.join(scratch, THROWAWAY);

// What would be copied: { files, bytes, links: [names], skipped: [names] }, or throws when it is too big.
async function survey(src, { link }) {
  let files = 0; let bytes = 0; const links = new Set(); const skipped = new Set();
  const walk = async (dir, depth) => {
    let ents = [];
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) { skipped.add(e.name); continue; }
        if (link && LINK_DIRS.has(e.name)) { links.add(path.relative(src, full) || e.name); continue; }
        await walk(full, depth + 1);
      } else if (e.isFile()) {
        files++;
        try { bytes += (await fsp.stat(full)).size; } catch { /* gone */ }
        if (files > MAX_FILES) throw new Error(`${src} has more than ${MAX_FILES.toLocaleString('en-US')} files to copy. Copy one folder of it (from: "src"), or the part the test needs.`);
        if (bytes > MAX_BYTES) throw new Error(`${src} is more than 2 GB to copy. Copy one folder of it (from: "src"), or the part the test needs.`);
      }
    }
  };
  await walk(src, 0);
  return { files, bytes, links: [...links], skipped: [...skipped] };
}

// Makes a throwaway copy of `src` in `scratch`. Returns { path, data, files, bytes, links, skipped }.
// git: true (roadmap Step 18): a local Git clone of the project with its history, on the branch the project is on, the
// uncommitted and new files laid over it, the files deleted in the project deleted in it too, and no remote (a push
// from the copy can never reach the user's repository). A folder of the project gives a clone of the whole project,
// and the path points at that folder in it.
export async function makeTestCopy(src, scratch, { name = '', link = true, git: withGit = false } = {}) {
  if (withGit) return makeGitCopy(src, scratch, { name, link });
  const from = path.resolve(String(src || ''));
  let st;
  try { st = await fsp.stat(from); } catch { throw new Error(`${from} does not exist.`); }
  if (!st.isDirectory()) throw new Error(`${from} is a file: give the folder to copy.`);
  if (inside(from, scratch)) throw new Error('The scratchpad is inside that folder: copy a folder of the project instead.');
  const base = throwawayRoot(scratch);
  await fsp.mkdir(base, { recursive: true });
  let dest = path.join(base, safeName(name || path.basename(from)));
  for (let n = 2; fs.existsSync(dest) && n < 1000; n++) dest = path.join(base, `${safeName(name || path.basename(from))}-${n}`);
  const info = await survey(from, { link });
  await fsp.cp(from, dest, {
    recursive: true, errorOnExist: false, force: true, preserveTimestamps: true, verbatimSymlinks: true,
    filter: async (s) => { // (async: no synchronous file call per entry)
      if (s === from) return true;
      const b = path.basename(s);
      if (!SKIP_DIRS.has(b) && !(link && LINK_DIRS.has(b))) return true;
      try { return !(await fsp.lstat(s)).isDirectory(); } catch { return false; }
    },
  });
  // The linked folders: a junction on Windows (no admin needed), a symbolic link on macOS and Linux.
  const linked = [];
  for (const rel of info.links) {
    try { await fsp.symlink(path.join(from, rel), path.join(dest, rel), process.platform === 'win32' ? 'junction' : 'dir'); linked.push(rel); } catch { /* left out: the test can install into the copy */ }
  }
  const data = `${dest}-data`;
  await fsp.mkdir(data, { recursive: true });
  return { path: dest, data, files: info.files, bytes: info.bytes, links: linked, skipped: info.skipped, from };
}

const copyFilter = (from, link) => async (s) => { // (async: no synchronous file call per entry)
  if (s === from) return true;
  const b = path.basename(s);
  if (!SKIP_DIRS.has(b) && !(link && LINK_DIRS.has(b))) return true;
  try { return !(await fsp.lstat(s)).isDirectory(); } catch { return false; }
};
async function makeGitCopy(src, scratch, { name = '', link = true } = {}) {
  const asked = path.resolve(String(src || ''));
  try { if (!(await fsp.stat(asked)).isDirectory()) throw new Error(); } catch { throw new Error(`${asked} is not a folder.`); }
  const top = await git(['rev-parse', '--show-toplevel'], asked);
  if (!top.ok || !top.out.trim()) throw new Error(`${asked} is not in a Git project, so there is no history to copy: leave git out for a plain copy.`);
  const from = path.resolve(top.out.trim());
  if (inside(from, scratch)) throw new Error('The scratchpad is inside that project: copy a folder of it without git instead.');
  const base = throwawayRoot(scratch);
  await fsp.mkdir(base, { recursive: true });
  const stem = safeName(name || path.basename(from));
  let dest = path.join(base, stem);
  for (let n = 2; fs.existsSync(dest) && n < 1000; n++) dest = path.join(base, `${stem}-${n}`);
  const info = await survey(from, { link });
  const cl = await git(['clone', '--quiet', '--', from, dest], base);
  if (!cl.ok) throw new Error(`Could not clone ${from}: ${cl.err.split('\n').pop() || 'git failed'}`);
  await git(['remote', 'remove', 'origin'], dest); // no way back to the user's repository
  // The project as it is now, over the clone: changed and new files (Git's own folder, caches and links left out).
  await fsp.cp(from, dest, { recursive: true, errorOnExist: false, force: true, preserveTimestamps: true, verbatimSymlinks: true, filter: copyFilter(from, link) });
  const del = await git(['ls-files', '--deleted', '-z'], from);
  for (const rel of del.out.split('\0').filter(Boolean)) await fsp.rm(path.join(dest, ...rel.split('/')), { force: true }).catch(() => {});
  const linked = [];
  for (const rel of info.links) {
    try { await fsp.symlink(path.join(from, rel), path.join(dest, rel), process.platform === 'win32' ? 'junction' : 'dir'); linked.push(rel); } catch { /* left out */ }
  }
  const branch = (await git(['rev-parse', '--abbrev-ref', 'HEAD'], dest)).out.trim();
  const data = `${dest}-data`;
  await fsp.mkdir(data, { recursive: true });
  const sub = (await git(['rev-parse', '--show-prefix'], asked)).out.trim(); // (not by comparing paths: inRepo in lib/worktrees.js says why)
  return { path: sub ? path.join(dest, path.normalize(sub).replace(/[\\/]+$/, '')) : dest, root: dest, data, files: info.files, bytes: info.bytes, links: linked, skipped: info.skipped.filter((x) => x !== '.git'), from, git: true, branch };
}

// The chat's throwaway copies: [{ name, path, mtime }].
export async function listTestCopies(scratch) {
  const base = throwawayRoot(scratch);
  let ents = [];
  try { ents = await fsp.readdir(base, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of ents) {
    if (!e.isDirectory() || e.name.endsWith('-data')) continue;
    try { out.push({ name: e.name, path: path.join(base, e.name), mtime: (await fsp.stat(path.join(base, e.name))).mtimeMs }); } catch { /* gone */ }
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

// Removes one copy (and its data folder), or all of them (name: '*'). Links are removed as links: the real
// node_modules behind one is never touched. Returns the names removed.
export async function removeTestCopy(scratch, name) {
  const base = throwawayRoot(scratch);
  const list = await listTestCopies(scratch);
  const pick = name === '*' ? list : list.filter((x) => x.name === safeName(name) || x.path === path.resolve(String(name || '')));
  const gone = [];
  for (const x of pick) {
    if (!inside(base, x.path)) continue;
    await unlinkLinks(x.path);
    await fsp.rm(x.path, { recursive: true, force: true });
    await fsp.rm(`${x.path}-data`, { recursive: true, force: true });
    gone.push(x.name);
  }
  return gone;
}
// Every link inside a copy, removed first, so deleting the copy can never follow one into the real project.
async function unlinkLinks(dir) {
  let ents = [];
  try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const full = path.join(dir, e.name);
    if (e.isSymbolicLink()) { await fsp.unlink(full).catch(() => fsp.rmdir(full).catch(() => {})); continue; }
    if (e.isDirectory()) {
      let lst = null; try { lst = await fsp.lstat(full); } catch { continue; }
      if (lst.isSymbolicLink()) { await fsp.unlink(full).catch(() => fsp.rmdir(full).catch(() => {})); continue; }
      await unlinkLinks(full);
    }
  }
}

const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
// The tool's answer for the model.
export function testCopyText(r, { platform = process.platform } = {}) {
  const envs = platform === 'win32'
    ? `$env:HOME="${r.data}"; $env:APPDATA="${r.data}\\AppData"; $env:LOCALAPPDATA="${r.data}\\Local"`
    : `HOME="${r.data}" XDG_CONFIG_HOME="${r.data}/.config" XDG_DATA_HOME="${r.data}/.local/share"`;
  return [
    `Made a throwaway copy of ${r.from} for testing: ${r.path}`,
    `(${r.files.toLocaleString('en-US')} files, ${mb(r.bytes)}${r.links.length ? `; linked, not copied: ${r.links.join(', ')}` : ''}${r.skipped.length ? `; left out: ${r.skipped.join(', ')}` : ''})`,
    `A throwaway data folder for the app's own settings, saves and databases: ${r.data}`,
    '',
    'How to Use It:',
    `- Run the test commands in the copy: put cd "${r.path}" in front of them (or use its full paths). Change files there with the file tools and its full path; the user's project stays as it is.`,
    `- Point the program's data at the throwaway data folder (its own setting, flag or variable for where it keeps data; else ${envs}), so a test never reads or writes the user's real data.`,
    `- Use a free port for a server you start there, and stop it when you are done (manage_task kill).`,
    r.links.length ? `- ${r.links.join(' and ')} ${r.links.length > 1 ? 'are links' : 'is a link'} to the real project's: do not install or remove packages in the copy (make it again with link: false to do that).` : '',
    r.git ? `- It is a Git clone with the history, on the branch ${r.branch || 'the project is on'}, with the uncommitted and new files laid over it and no remote: git log, diff, stash, reset and commits work there and never reach the user's repository.` : '- No Git history in the copy (test_copy with git: true makes one with its history; enter_worktree makes a Git copy on its own branch).',
    '- When the test is done, tell the user what you tried there; only change the real project when the user wants the change. test_copy with action remove deletes the copy.',
  ].filter(Boolean).join('\n');
}
