// Compiles the native Windows computer-use helper on demand with Windows' built-in .NET csc.exe.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findCsc, compileCsharpHelper } from '../csc.js';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));

export { findCsc };

export function helperSources(dir = THIS_DIR) {
  const helper = path.join(dir, 'helper.cs');
  const realOverlay = path.join(dir, 'overlay.cs');
  const stubOverlay = path.join(dir, 'overlay-stub.cs');
  return [helper, fs.existsSync(realOverlay) ? realOverlay : stubOverlay];
}

function compilerFlags(cscPath) {
  const wpfDir = path.join(path.dirname(cscPath), 'WPF');
  return [
    '/nologo',
    '/target:winexe',
    '/platform:anycpu',
    '/optimize+',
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
  return compileCsharpHelper({
    prefix: 'comedy-computer',
    label: 'comedy-computer helper',
    sources: helperSources(THIS_DIR),
    flags: compilerFlags(cscPath),
    outDir,
    force,
  });
}
