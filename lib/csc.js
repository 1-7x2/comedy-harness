// Shared asynchronous .NET Framework 4 csc.exe helper compiler (Windows).
// Used by both the Computer Use helper (lib/computer/build.js) and the OS Sandbox helper (lib/sandbox.js).
// Never uses synchronous spawnSync/execFileSync for compilation so the desktop app main process never freezes.
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_TIMEOUT_MS = 90_000;
const inFlight = new Map(); // exePath -> Promise<string>

export function findCsc() {
  if (process.platform !== 'win32') return null;
  const windir = process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export function defaultBinDir() {
  if (process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, 'Comedy Harness', 'bin');
  }
  return path.join(os.tmpdir(), 'comedy-harness-bin');
}

function hashHelper(sources, flags) {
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
  return { digest: hash.digest('hex').slice(0, 10), sourceContents };
}

export function cachedHelperInfo({ prefix, sources, flags, outDir }) {
  const { digest, sourceContents } = hashHelper(sources, flags);
  const targetDir = outDir || defaultBinDir();
  const exeName = `${prefix}-${digest}.exe`;
  const exePath = path.join(targetDir, exeName);
  return {
    digest,
    exeName,
    exePath,
    targetDir,
    exists: fs.existsSync(exePath),
    sourceContents,
  };
}

function execCsc(cscPath, args, { label = 'helper', timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      cscPath,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (!err) { resolve({ stdout, stderr }); return; }
        const combined = [stdout, stderr, err.killed ? `Compilation timed out after ${Math.round(timeoutMs / 1000)}s.` : '']
          .filter(Boolean)
          .join('\n')
          .replace(/\r\n/g, '\n');
        const lines = combined.split('\n').filter((l) => l.trim().length > 0).slice(0, 40);
        const detail = lines.length ? lines.join('\n') : err.message;
        reject(new Error(`Failed to build ${label}:\n${detail}`));
      },
    );
  });
}

function pruneOldHelpers(dir, prefix, keepName) {
  let entries;
  try { entries = fs.readdirSync(dir); } catch { return; }
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}-[0-9a-f]+\\.exe$`, 'i');
  for (const name of entries) {
    if (name === keepName) continue;
    if (!re.test(name)) continue;
    try { fs.rmSync(path.join(dir, name), { force: true }); } catch { /* running exe stays until next build */ }
  }
}

export async function compileCsharpHelper({
  prefix,
  label = prefix,
  sources,
  flags,
  outDir,
  force = false,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  if (process.platform !== 'win32') {
    throw new Error(`${label} is only supported on Windows.`);
  }
  const cscPath = findCsc();
  if (!cscPath) {
    throw new Error('Could not find .NET Framework 4 csc.exe on this Windows machine.');
  }

  const info = cachedHelperInfo({ prefix, sources, flags, outDir });
  fs.mkdirSync(info.targetDir, { recursive: true });

  if (!force && fs.existsSync(info.exePath)) {
    return info.exePath;
  }

  const flightKey = `${info.exePath}|${force ? '1' : '0'}`;
  if (inFlight.has(flightKey)) {
    return inFlight.get(flightKey);
  }

  const job = (async () => {
    // Copy sources to a real temp folder because packaged Electron apps store them inside app.asar.
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-build-`));
    try {
      const tmpSources = [];
      for (const item of info.sourceContents) {
        const dst = path.join(tmpDir, item.name);
        fs.writeFileSync(dst, item.text, 'utf8');
        tmpSources.push(dst);
      }

      const tmpExe = path.join(tmpDir, info.exeName);
      await execCsc(cscPath, [...flags, `/out:${tmpExe}`, ...tmpSources], { label, timeoutMs });

      // Stage in targetDir then rename so concurrent readers never see a half-written binary.
      const staged = path.join(info.targetDir, `${info.exeName}.${process.pid}.${Date.now()}.tmp`);
      try {
        fs.copyFileSync(tmpExe, staged);
        try {
          fs.renameSync(staged, info.exePath);
        } catch (err) {
          // Another process may hold the exact same hash exe open while running; reuse it if identical.
          if (!force && fs.existsSync(info.exePath)) {
            try { fs.rmSync(staged, { force: true }); } catch { /* ignore */ }
          } else {
            try { fs.copyFileSync(staged, info.exePath); } catch { throw err; }
            try { fs.rmSync(staged, { force: true }); } catch { /* ignore */ }
          }
        }
      } catch (err) {
        try { fs.rmSync(staged, { force: true }); } catch { /* ignore */ }
        throw err;
      }

      pruneOldHelpers(info.targetDir, prefix, info.exeName);
      return info.exePath;
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  })();

  inFlight.set(flightKey, job);
  try {
    return await job;
  } finally {
    inFlight.delete(flightKey);
  }
}
