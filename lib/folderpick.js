// The system's own "choose a folder" window for the browser version on a Mac and on Linux (Windows: server.js's script;
// the desktop app has Electron's). The title and the folder to start in are arguments, never part of a script.
import fs from 'node:fs';
import { execFile } from 'node:child_process';

const MAC = ['on run argv', 'tell me to activate', 'if (count of argv) > 1 then', 'return POSIX path of (choose folder with prompt (item 1 of argv) default location (POSIX file (item 2 of argv)))', 'end if',
  'return POSIX path of (choose folder with prompt (item 1 of argv))', 'end run'];
const MAC_FILE = MAC.map((l) => l.replace('choose folder', 'choose file').replace(/^(return .*)\)$/, '$1 invisibles true)')); // (~/.ssh is a hidden folder)
const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { encoding: 'utf8', maxBuffer: 1e6 }, (err, out, errText) => resolve({ missing: err?.code === 'ENOENT', code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(out || ''), err: String(errText || '') }));
});

// The programs to try, in order. KDE's own first on KDE.
// file: a file instead of a folder (an SSH key), starting in the folder "start".
export function pickCommands({ title, start = '', platform = process.platform, env = process.env, file = false }) {
  if (platform === 'darwin') return [['/usr/bin/osascript', [...(file ? MAC_FILE : MAC).flatMap((l) => ['-e', l]), title, ...(start ? [start] : [])]]];
  if (platform === 'win32' || !(env.DISPLAY || env.WAYLAND_DISPLAY)) return []; // no screen here: nothing could show
  const zenity = ['zenity', ['--file-selection', ...(file ? [] : ['--directory']), `--title=${title}`, ...(start ? [`--filename=${start.replace(/\/*$/, '/')}`] : [])]];
  const kde = ['kdialog', ['--title', title, file ? '--getopenfilename' : '--getexistingdirectory', start || env.HOME || '/']];
  return /kde/i.test(env.XDG_CURRENT_DESKTOP || '') ? [kde, zenity] : [zenity, kde];
}
// -> { path } or { cancelled: true }; throws when there is no such window here (the page then asks for the path).
export async function pickFolderUnix({ title, start, platform, env, exec = run, file = false }) {
  const from = start && fs.existsSync(start) ? start : '';
  for (const [cmd, args] of pickCommands({ title, start: from, platform, env, file })) {
    const r = await exec(cmd, args);
    if (r.missing) continue;
    const dir = r.out.replace(/\r?\n$/, '');
    if (r.code === 0 && dir) return { path: dir.length > 1 ? dir.replace(/\/+$/, '') : dir };
    if (cmd.endsWith('osascript') ? /\(-128\)/.test(r.err) : r.code === 1 && !/cannot open display/i.test(r.err)) return { cancelled: true }; // (-128: the Mac's "User canceled")
    throw new Error(r.err.trim().split('\n')[0] || `The folder window closed with code ${r.code}.`);
  }
  throw new Error('No system folder picker here: install zenity or kdialog, or type the path.');
}
