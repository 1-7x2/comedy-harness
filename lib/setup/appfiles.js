// What an installed copy of the desktop app is made of: its program, the files electron-packager puts next to it, and
// the uninstaller the installers add. The setup window, the uninstaller and the Windows installer share this list, so
// they agree on which folder is wholly the app's (it may be replaced or deleted) and which also holds things of yours.
// Update now (lib/reopen.js) asks it too: it replaces the folder it is in. Node built-ins only: the installers' build
// scripts import it, and stop when the packaged app has a file that isn't listed here (unknownFiles).
import fs from 'node:fs';
import path from 'node:path';

// The program. comedy-harness is the Linux one: on Windows a file or folder of that name is yours (a copy of the source).
export const appPrograms = (win = process.platform === 'win32') => (win ? ['Comedy Harness.exe'] : ['Comedy Harness.exe', 'comedy-harness']);

// Everything else, by exact name (on Windows without regard to case).
export const APP_FILES = ['resources', 'locales', 'swiftshader', 'LICENSE', 'LICENSES.chromium.html', 'version',
  'vk_swiftshader_icd.json', 'chrome-sandbox', 'chrome_crashpad_handler', 'icudtl.dat', 'snapshot_blob.bin', 'v8_context_snapshot.bin', 'resources.pak',
  'chrome_100_percent.pak', 'chrome_200_percent.pak', 'd3dcompiler_47.dll', 'dxcompiler.dll', 'dxil.dll', 'electron_wer.dll', 'ffmpeg.dll', 'libEGL.dll',
  'libGLESv2.dll', 'vk_swiftshader.dll', 'vulkan-1.dll', 'libffmpeg.so', 'libvk_swiftshader.so', 'libvulkan.so.1', 'libEGL.so', 'libGLESv2.so',
  'uninstall.cmd', 'uninstall.sh'];

const WIN = process.platform === 'win32';
const MAC_PROGRAM = ['Contents', 'MacOS', 'Comedy Harness'];
const key = (n, win) => (win ? n.toLowerCase() : n);
// The names in a packaged app's folder that are in neither list (a new Electron can bring new files).
export function unknownFiles(names, win = WIN) {
  const ours = new Set([...appPrograms(win), ...APP_FILES].map((n) => key(n, win)));
  return names.filter((n) => !ours.has(key(n, win)));
}
// Is this folder the app's own? null when it isn't (no Comedy Harness program in it), else { whole, parts }: whole when
// nothing else is in it (the folder goes), else parts, the app's own files in it (they go, and the folder only once it
// is empty). A macOS bundle is the app's whole. Only exact names count: a folder of yours that a portable copy was
// unpacked into keeps everything else that is in it.
export function appParts(dir) {
  let list;
  try { list = fs.readdirSync(dir).sort(); } catch { return null; } // (the uninstaller shows them: the same order on every system)
  if (/\.app$/i.test(dir)) return fs.existsSync(path.join(dir, ...MAC_PROGRAM)) ? { whole: true, parts: [dir] } : null;
  const names = new Set(list.map((n) => key(n, WIN)));
  if (!appPrograms(WIN).some((n) => names.has(key(n, WIN)))) return null;
  const other = new Set(unknownFiles(list));
  return other.size ? { whole: false, parts: list.filter((n) => !other.has(n)).map((n) => path.join(dir, n)) } : { whole: true, parts: [dir] };
}
// Copies of the app an update left beside its folder (lib/reopen.js and install.ps1 move the old one there and delete
// it; a file still in use can stop that). Only ones with nothing but the app in them.
export function leftoverCopies(appDir) {
  const parent = path.dirname(appDir); const leaf = path.basename(appDir);
  let names; try { names = fs.readdirSync(parent); } catch { return []; }
  const left = (n) => /^\.comedy-(install|old)-[0-9a-f]{8}$/i.test(n)
    || (n.startsWith(`.${leaf}.`) && /^(new|old)-([0-9a-f]{8}|\d+\.\d+)$/i.test(n.slice(leaf.length + 2)));
  return names.filter(left).map((n) => path.join(parent, n)).filter((p) => appParts(p)?.whole || fs.existsSync(path.join(p, ...MAC_PROGRAM)));
}
