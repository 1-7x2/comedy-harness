// Compiles the native Windows computer-use helper on demand with Windows' built-in .NET csc.exe.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findCsc, cachedHelperInfo, compileCsharpHelper } from '../csc.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));

export { findCsc };

export function helperSources(dir = THIS_DIR) {
  const helper = path.join(dir, 'helper.cs');
  const realOverlay = path.join(dir, 'overlay.cs');
  const stubOverlay = path.join(dir, 'overlay-stub.cs');
  return [helper, fs.existsSync(realOverlay) ? realOverlay : stubOverlay];
}

// The parts next to it: pictures (picture.cs), the list of controls (controls.cs) and the words on a picture (words.cs,
// or words-stub.cs where Windows' text recognition cannot be built in).
export function helperParts(dir = THIS_DIR, { words = true } = {}) {
  return ['picture.cs', 'controls.cs', words ? 'words.cs' : 'words-stub.cs'].map((f) => path.join(dir, f));
}

// What words.cs is built with: the descriptions of Windows' own functions, part of every Windows 10 and 11. Null where
// one of them is missing.
export function wordsFlags(cscPath, windir = process.env.WINDIR || 'C:\\Windows') {
  const files = [
    ...['System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll'].map((n) => path.join(path.dirname(cscPath), n)),
    ...['Foundation', 'Globalization', 'Graphics', 'Media', 'Storage'].map((n) => path.join(windir, 'System32', 'WinMetadata', `Windows.${n}.winmd`)),
  ];
  return files.every((f) => fs.existsSync(f)) ? files.map((f) => `/r:${f}`) : null;
}

function compilerFlags(cscPath) {
  const wpfDir = path.join(path.dirname(cscPath), 'WPF');
  return [
    '/nologo',
    '/target:winexe',
    '/platform:anycpu',
    '/optimize+',
    '/unsafe+',
    '/r:System.dll',
    '/r:System.Core.dll',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
    '/r:System.Web.Extensions.dll',
    `/r:${path.join(wpfDir, 'UIAutomationClient.dll')}`,
    `/r:${path.join(wpfDir, 'UIAutomationTypes.dll')}`,
    `/r:${path.join(wpfDir, 'WindowsBase.dll')}`,
  ];
}

export async function buildHelper({ force = false, outDir } = {}) {
  if (process.platform !== 'win32') {
    throw new Error('Computer use helper is only supported on Windows.');
  }
  const cscPath = findCsc();
  if (!cscPath) {
    throw new Error('Could not find .NET Framework 4 csc.exe on this Windows machine.');
  }
  const recipe = (extra) => ({
    prefix: 'comedy-computer',
    label: 'comedy-computer helper',
    sources: [...helperSources(THIS_DIR), ...helperParts(THIS_DIR, { words: !!extra })],
    flags: [...compilerFlags(cscPath), ...(extra || [])],
    outDir,
  });
  const extra = wordsFlags(cscPath);
  // Built without the text recognition on this PC before: it did not compile then, so it is not tried again.
  const plain = recipe(null);
  if (extra && (force || !cachedHelperInfo(plain).exists)) {
    try { return await compileCsharpHelper({ ...recipe(extra), force }); } catch { /* without it, then: the words are read the slower way */ }
  }
  return compileCsharpHelper({ ...plain, force });
}
