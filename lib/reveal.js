// Opening a file or folder in the computer's file manager, from one place for every caller (the support bundle,
// Studio files, Obsidian notes, projects and the browser bridge's folder).
//
// Windows Explorer's /select switch is two things on its command line: the switch "/select," and then the path.
// Passing "/select,C:\some\file.zip" as one argument makes Node quote the whole thing, Explorer reads it as a path,
// cannot find it and falls back to Documents. The switch and the normalized path are passed separately here.
// Paths are also normalized first (forward slashes, doubled separators): Explorer rejects a path it cannot parse.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// A full local path for this computer. Throws for anything that is not one (a URL, a relative path).
export function localPath(target) {
  let p = String(target ?? '').trim();
  if (!p) throw new Error('A path is required.');
  if (/^file:\/\//i.test(p)) { try { p = fileURLToPath(p); } catch { /* not a file address: checked below */ } }
  if (process.platform === 'win32') {
    p = p.replace(/\//g, '\\');
    // The \\?\ prefix (a long-path form some tools hand out) is not something Explorer takes.
    if (/^\\\\\?\\UNC\\/i.test(p)) p = `\\\\${p.slice(8)}`;
    else if (/^\\\\\?\\/.test(p)) p = p.slice(4);
    p = path.win32.normalize(p);
    const drive = /^[A-Za-z]:\\/.test(p);
    const unc = /^\\\\[^\\]+\\[^\\]+/.test(p);
    if (!drive && !unc) throw new Error('Only a full path on this PC (C:\\...) can be shown.');
  } else {
    p = path.normalize(p);
    if (!p.startsWith('/')) throw new Error('Only a full path on this PC can be shown.');
  }
  return p;
}

// The command and its arguments that show a file in its folder (select) or open a file/folder.
export function revealArgs(target, { select = true, isDir = false } = {}) {
  const full = localPath(target);
  const pick = select && !isDir;
  if (process.platform === 'win32') {
    // "/select," and the path must stay two arguments: see the note at the top of this file.
    return { cmd: 'explorer.exe', args: pick ? ['/select,', full] : [full], path: full };
  }
  if (process.platform === 'darwin') return { cmd: 'open', args: pick ? ['-R', full] : [full], path: full };
  return { cmd: 'xdg-open', args: [pick ? path.dirname(full) : full], path: full };
}

// What opening a file with its default program needs (not selecting it in its folder).
export function openArgs(target) {
  const full = localPath(target);
  if (process.platform === 'win32') return { cmd: 'explorer.exe', args: [full], path: full };
  if (process.platform === 'darwin') return { cmd: 'open', args: [full], path: full };
  return { cmd: 'xdg-open', args: [full], path: full };
}

function launch(cmd, args) {
  // Never set windowsHide: true here — on Windows it passes SW_HIDE to explorer.exe and hides the window.
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

// Show a file selected in its folder, or open a folder. The caller has already checked that it exists.
export function revealLocal(target, opts = {}) {
  const r = revealArgs(target, opts);
  launch(r.cmd, r.args);
  return r;
}

// Open a file or folder with the program Windows (or the desktop) has for it.
export function openLocal(target) {
  const r = openArgs(target);
  launch(r.cmd, r.args);
  return r;
}

// The server's path check and opening in one step: it must exist right now.
export async function revealExisting(target) {
  const full = localPath(target);
  let st;
  try { st = await fsp.stat(full); } catch { throw new Error('That path is no longer there.'); }
  revealLocal(full, { select: !st.isDirectory(), isDir: st.isDirectory() });
  return { ok: true, path: full, kind: st.isDirectory() ? 'dir' : 'file' };
}
