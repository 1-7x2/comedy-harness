// What an installed Comedy Harness needs beside its window, so nothing is missing compared with running it from source:
//   - a plain copy of its code (<data>/tools/comedy/app). The installed app keeps its code in app.asar, which only
//     the app itself can read, so the terminal CLI and the IDE connections (which run cli.js with Node.js) had
//     nothing to run. The copy follows the app: it is made again when the app's version or commit changes.
//   - the `comedy` command (and `gh`, when Comedy Harness has its own GitHub CLI) in <data>/tools/bin, put on the
//     user's PATH when the setup's box for it is ticked (Windows: the user's Path; macOS and Linux: ~/.local/bin).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ownBin } from '../toolhome.js';
import { psEnv, spawnQuiet } from './apps.js';

const WIN = process.platform === 'win32';
// What the CLI needs of the app's files (not the desktop app's own electron/ folder or build tools).
const PARTS = ['package.json', 'cli.js', 'server.js', 'lib', 'public', 'skills', 'extension', 'sdk', 'build/version.json'];

export const plainDir = (dataDir) => path.join(dataDir, 'tools', 'comedy', 'app');
export const binDir = (dataDir) => path.join(dataDir, 'tools', 'bin');
export function plainCli(dataDir) { const f = path.join(plainDir(dataDir), 'cli.js'); return fs.existsSync(f) ? f : ''; }

// File by file: fs.cp can't read from inside app.asar, plain reads can (Electron's fs).
async function copyTree(from, to) {
  const st = await fsp.stat(from);
  if (st.isFile()) { await fsp.mkdir(path.dirname(to), { recursive: true }); await fsp.writeFile(to, await fsp.readFile(from)); return; }
  await fsp.mkdir(to, { recursive: true });
  for (const name of await fsp.readdir(from)) {
    if (name === 'node_modules' || name === '.git') continue;
    await copyTree(path.join(from, name), path.join(to, name));
  }
}
// Makes the copy when it is missing or from another build. root: the app's own folder (inside app.asar). stamp: what
// build/version.json says ({ version, commit }). Resolves to the copy's folder ('' when there is nothing to do).
export async function ensurePlainCopy({ root, dataDir, stamp = {} }) {
  if (!root || !dataDir) return '';
  const dir = plainDir(dataDir);
  const want = `${stamp.version || ''} ${stamp.commit || ''}`.trim() || 'source';
  try { if (fs.readFileSync(path.join(dir, '.from'), 'utf8').trim() === want && fs.existsSync(path.join(dir, 'cli.js'))) return dir; } catch { /* none yet */ }
  const next = `${dir}.new-${process.pid}-${Date.now()}`;
  const old = `${dir}.old-${process.pid}-${Date.now()}`;
  await fsp.rm(next, { recursive: true, force: true });
  try {
    for (const part of PARTS) {
      const from = path.join(root, part);
      if (fs.existsSync(from)) await copyTree(from, path.join(next, part));
    }
    await fsp.writeFile(path.join(next, '.from'), want);
    let movedOld = false;
    if (fs.existsSync(dir)) { await fsp.rename(dir, old); movedOld = true; }
    try { await fsp.rename(next, dir); } catch (e) {
      if (movedOld) await fsp.rename(old, dir).catch(() => {});
      throw e;
    }
    if (movedOld) await fsp.rm(old, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
  } catch (e) {
    await fsp.rm(next, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
  return dir;
}

// The launchers in <data>/tools/bin: `comedy` runs the plain copy's cli.js with this PC's Node.js, or Comedy Harness's
// own, on this data folder; `gh` runs Comedy Harness's own GitHub CLI (only when it has one).
export function writeCommands(dataDir) {
  const dir = binDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  const cli = path.join(plainDir(dataDir), 'cli.js');
  const node = ownBin('node');
  const gh = ownBin('gh');
  const made = [];
  if (WIN) {
    const esc = (s) => String(s || '').replace(/%/g, '%%');
    fs.writeFileSync(path.join(dir, 'comedy.cmd'), [
      '@echo off', 'setlocal',
      `if not defined COMEDY_DATA set "COMEDY_DATA=${esc(dataDir)}"`,
      'set "CH_NODE=node"',
      `where node >nul 2>nul || set "CH_NODE=${esc(node || 'node')}"`,
      `"%CH_NODE%" "${esc(cli)}" %*`, '',
    ].join('\r\n'));
    made.push('comedy');
    if (gh) { fs.writeFileSync(path.join(dir, 'gh.cmd'), `@echo off\r\n"${esc(gh)}" %*\r\n`); made.push('gh'); } else fs.rmSync(path.join(dir, 'gh.cmd'), { force: true });
  } else {
    const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
    fs.writeFileSync(path.join(dir, 'comedy'), `#!/bin/sh\nif [ -z "$COMEDY_DATA" ]; then COMEDY_DATA=${q(dataDir)}; fi\nexport COMEDY_DATA\nif command -v node >/dev/null 2>&1; then exec node ${q(cli)} "$@"; fi\nexec ${q(node || 'node')} ${q(cli)} "$@"\n`, { mode: 0o755 });
    made.push('comedy');
    if (gh) { fs.writeFileSync(path.join(dir, 'gh'), `#!/bin/sh\nexec ${q(gh)} "$@"\n`, { mode: 0o755 }); made.push('gh'); } else fs.rmSync(path.join(dir, 'gh'), { force: true });
  }
  return { dir, made };
}

// Puts the launchers where a new terminal finds them. Windows: <data>/tools/bin at the end of the user's Path (kept as
// an expandable value, and Windows is told so new windows see it). macOS and Linux: links in ~/.local/bin, and that
// folder on PATH in the shell's profile when it isn't there yet (one marked line, which the uninstaller takes out).
const WIN_PATH_PS = `$k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
$v = [string]$k.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
$have = @($v -split ';' | Where-Object { $_ })
if (-not ($have | Where-Object { $_.TrimEnd('\\') -ieq $env:CH_DIR.TrimEnd('\\') })) { $k.SetValue('Path', (($have + $env:CH_DIR) -join ';'), 'ExpandString'); [Environment]::SetEnvironmentVariable('COMEDY_HARNESS_PATH_TOUCH', $null, 'User'); 'added' } else { 'there' }`;
export function addToPath(dataDir, { home = os.homedir() } = {}) {
  const dir = binDir(dataDir);
  if (WIN) {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_PATH_PS], { encoding: 'utf8', windowsHide: true, timeout: 30000, env: psEnv({ CH_DIR: dir }) });
    return { ok: r.status === 0, dir, how: String(r.stdout || '').trim() };
  }
  const local = path.join(home, '.local', 'bin');
  fs.mkdirSync(local, { recursive: true });
  const skipped = [];
  const resolvedDir = path.resolve(dir);
  for (const name of fs.readdirSync(dir)) {
    const link = path.join(local, name);
    let st = null; try { st = fs.lstatSync(link); } catch { /* the name is free */ }
    // Only a free name, or a link made here before (into this bin folder): a file or link of yours with that name stays.
    if (st && !(st.isSymbolicLink() && path.resolve(local, fs.readlinkSync(link)).startsWith(resolvedDir + path.sep))) { skipped.push(name); continue; }
    try { if (st) fs.rmSync(link, { force: true }); fs.symlinkSync(path.join(dir, name), link); } catch { skipped.push(name); }
  }
  const onPath = String(process.env.PATH || '').split(':').some((d) => d && path.resolve(d) === local);
  if (!onPath) {
    const rc = path.join(home, process.platform === 'darwin' ? '.zprofile' : '.profile');
    let text = ''; try { text = fs.readFileSync(rc, 'utf8'); } catch { /* new */ }
    if (!text.includes('# Comedy Harness: the comedy command')) fs.appendFileSync(rc, `${text && !text.endsWith('\n') ? '\n' : ''}export PATH="$HOME/.local/bin:$PATH" # Comedy Harness: the comedy command\n`);
  }
  return { ok: true, dir: local, how: onPath ? 'there' : 'added', skipped };
}
// The same for the setup window. On Windows its process doesn't wait for PowerShell (nor for Windows telling every
// open window that Path changed, which waits for this window too): waiting there kept the window from answering.
export async function addToPathQuietly(dataDir, opts = {}) {
  if (!WIN) return addToPath(dataDir, opts);
  const dir = binDir(dataDir);
  const r = await spawnQuiet('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_PATH_PS], { timeout: 30000, env: psEnv({ CH_DIR: dir }) });
  return { ok: r.status === 0, dir, how: String(r.stdout || '').trim() };
}
