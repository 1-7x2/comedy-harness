// Deleting so that the user can get it back: Windows' Recycle Bin, the Trash of macOS and of Linux desktops. Where there
// is none (a network drive, a PC without a desktop), the file is moved to a folder of the app's own instead; it is never
// simply gone. COMEDY_TRASH_DIR is a stand-in folder for the checks.
import { execFile } from 'node:child_process';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const run = (cmd, args, env) => new Promise((resolve) => { execFile(cmd, args, { windowsHide: true, timeout: 120000, env: { ...process.env, ...env } }, (e, out, err) => resolve({ ok: !e, out: String(out || ''), err: String(err || e?.message || '') })); });
const there = async (p) => { try { await fsp.lstat(p); return true; } catch { return false; } };
export async function freeName(dir, name) {
  const ext = path.extname(name); const stem = ext ? name.slice(0, -ext.length) : name; let out = path.join(dir, name);
  for (let n = 2; await there(out); n++) out = path.join(dir, `${stem} (${n})${ext}`);
  return out;
}
// A move that also works to another drive.
export async function moveTo(from, to) {
  try { await fsp.rename(from, to); } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    await fsp.cp(from, to, { recursive: true, preserveTimestamps: true, errorOnExist: true, force: false, verbatimSymlinks: true }); await fsp.rm(from, { recursive: true, force: true });
  }
}

// Windows' own way. A drive that has no Recycle Bin (network, USB) would delete for good, so those are left out (exit 7).
const WINDOWS = `$ErrorActionPreference='Stop'; $p=$env:COMEDY_BIN_PATH
if (([IO.DriveInfo]::new([IO.Path]::GetPathRoot($p))).DriveType -ne 'Fixed') { exit 7 }
Add-Type -AssemblyName Microsoft.VisualBasic
if (Test-Path -LiteralPath $p -PathType Container) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p,'OnlyErrorDialogs','SendToRecycleBin') } else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p,'OnlyErrorDialogs','SendToRecycleBin') }`;
async function windowsBin(p) {
  if (/^\\\\/.test(p)) return false;
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WINDOWS], { COMEDY_BIN_PATH: p });
  return !(await there(p));
}
async function macBin(p) {
  await run('/usr/bin/trash', [p]); if (!(await there(p))) return true; // macOS 15 and newer
  try { const dir = path.join(os.homedir(), '.Trash'); await fsp.mkdir(dir, { recursive: true }); await fsp.rename(p, await freeName(dir, path.basename(p))); } catch { /* another disk */ }
  return !(await there(p));
}
async function linuxBin(p) {
  await run('gio', ['trash', '--', p]); if (!(await there(p))) return true;
  // The desktop's rules for it (freedesktop.org Trash): the file, and a note of where it was.
  const dir = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'Trash');
  try {
    await fsp.mkdir(path.join(dir, 'files'), { recursive: true, mode: 0o700 }); await fsp.mkdir(path.join(dir, 'info'), { recursive: true, mode: 0o700 });
    const to = await freeName(path.join(dir, 'files'), path.basename(p)); const note = path.join(dir, 'info', `${path.basename(to)}.trashinfo`);
    await fsp.writeFile(note, trashInfo(p)); try { await fsp.rename(p, to); } catch (e) { await fsp.rm(note, { force: true }); throw e; }
  } catch { /* another disk */ }
  return !(await there(p));
}
export const trashInfo = (p, when = new Date()) => `[Trash Info]\nPath=${p.split('/').map(encodeURIComponent).join('/')}\nDeletionDate=${new Date(when.getTime() - when.getTimezoneOffset() * 60000).toISOString().slice(0, 19)}\n`;

// fallback: the folder for what no bin takes. -> { place: 'the Recycle Bin' | 'the Trash' | '', path: where it is now ('' in the bin) }
export async function moveToBin(target, { fallback, platform = process.platform } = {}) {
  const stand = process.env.COMEDY_TRASH_DIR;
  if (stand) { await fsp.mkdir(stand, { recursive: true }); const to = await freeName(stand, path.basename(target)); await moveTo(target, to); return { place: platform === 'win32' ? 'the Recycle Bin' : 'the Trash', path: '' }; }
  let ok = false;
  if (typeof globalThis.electronTrashItem === 'function') { try { await globalThis.electronTrashItem(target); ok = !(await there(target)); } catch { /* the ways below */ } }
  ok ||= await (platform === 'win32' ? windowsBin : platform === 'darwin' ? macBin : linuxBin)(target);
  if (ok) return { place: platform === 'win32' ? 'the Recycle Bin' : 'the Trash', path: '' };
  if (!fallback) throw new Error(`${target} could not be moved to the ${platform === 'win32' ? 'Recycle Bin' : 'Trash'}, so it is still there.`);
  await fsp.mkdir(fallback, { recursive: true }); const to = await freeName(fallback, path.basename(target)); await moveTo(target, to);
  return { place: '', path: to };
}
