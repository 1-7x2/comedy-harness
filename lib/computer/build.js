// Compiles the native Windows computer-use helper on demand with Windows' built-in .NET csc.exe.
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const BUILD_TIMEOUT_MS = 90_000;

export function findCsc() {
  if (process.platform !== 'win32') return null;
  const windir = process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export function helperSources(dir = THIS_DIR) {
  const helper = path.join(dir, 'helper.cs');
  const realOverlay = path.join(dir, 'overlay.cs');
  const stubOverlay = path.join(dir, 'overlay-stub.cs');
  return [helper, fs.existsSync(realOverlay) ? realOverlay : stubOverlay];
}

function defaultOutDir() {
  if (process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, 'Comedy Harness', 'bin');
  }
  return path.join(os.tmpdir(), 'comedy-harness-bin');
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

function execCsc(cscPath, args) {
  return new Promise((resolve, reject) => {
    execFile(
      cscPath,
      args,
      { windowsHide: true, timeout: BUILD_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (!err) { resolve({ stdout, stderr }); return; }
        const combined = [stdout, stderr, err.killed ? 'Compilation timed out after 90s.' : '']
          .filter(Boolean)
          .join('\n')
          .replace(/\r\n/g, '\n');
        const lines = combined.split('\n').filter((l) => l.trim().length > 0).slice(0, 40);
        const detail = lines.length ? lines.join('\n') : err.message;
        reject(new Error(`Failed to build comedy-computer helper:\n${detail}`));
      },
    );
  });
}

function pruneOldHelpers(dir, keepName) {
  let entries;
  try { entries = fs.readdirSync(dir); } catch { return; }
  for (const name of entries) {
    if (name === keepName) continue;
    if (!/^comedy-computer-[0-9a-f]+\.exe$/i.test(name)) continue;
    try { fs.rmSync(path.join(dir, name), { force: true }); } catch { /* running exe stays until next build */ }
  }
}

export async function buildHelper({ force = false, outDir } = {}) {
  if (process.platform !== 'win32') {
    throw new Error('Computer use helper is only supported on Windows.');
  }

  const cscPath = findCsc();
  if (!cscPath) {
    throw new Error('Could not find .NET Framework 4 csc.exe on this Windows machine.');
  }

  const sources = helperSources(THIS_DIR);
  const flags = compilerFlags(cscPath);

  const hash = crypto.createHash('sha1');
  const sourceContents = [];
  for (const srcPath of sources) {
    const text = fs.readFileSync(srcPath, 'utf8');
    sourceContents.push({ name: path.basename(srcPath), text });
    hash.update(path.basename(srcPath));
    hash.update('\0');
    hash.update(text);
    hash.update('\0');
  }
  hash.update(flags.join('\0'));
  const digest = hash.digest('hex').slice(0, 10);

  const targetDir = outDir || defaultOutDir();
  fs.mkdirSync(targetDir, { recursive: true });
  const exeName = `comedy-computer-${digest}.exe`;
  const exePath = path.join(targetDir, exeName);

  if (!force && fs.existsSync(exePath)) {
    return exePath;
  }

  // Copy sources to a real temp folder because packaged Electron apps store them inside app.asar.
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-computer-build-'));
  try {
    const tmpSources = [];
    for (const item of sourceContents) {
      const dst = path.join(tmpDir, item.name);
      fs.writeFileSync(dst, item.text, 'utf8');
      tmpSources.push(dst);
    }

    const tmpExe = path.join(tmpDir, exeName);
    await execCsc(cscPath, [...flags, `/out:${tmpExe}`, ...tmpSources]);

    // Stage in targetDir then rename so concurrent readers never see a half-written binary.
    const staged = path.join(targetDir, `${exeName}.${process.pid}.${Date.now()}.tmp`);
    try {
      fs.copyFileSync(tmpExe, staged);
      try {
        fs.renameSync(staged, exePath);
      } catch (err) {
        // Another process may hold the exact same hash exe open while running; reuse it if identical.
        if (!force && fs.existsSync(exePath)) {
          try { fs.rmSync(staged, { force: true }); } catch { /* ignore */ }
        } else {
          try { fs.copyFileSync(staged, exePath); } catch { throw err; }
          try { fs.rmSync(staged, { force: true }); } catch { /* ignore */ }
        }
      }
    } catch (err) {
      try { fs.rmSync(staged, { force: true }); } catch { /* ignore */ }
      throw err;
    }

    pruneOldHelpers(targetDir, exeName);
    return exePath;
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}
