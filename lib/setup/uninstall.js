// The uninstaller's plan and its work (the page is public/setup.js, the window electron/setupmode.js).
//
// What Comedy Harness leaves on a PC, in three kinds:
//   always goes   the app's own files, the programs and caches it downloaded (they come back by themselves), its
//                 shortcuts, its entry in Installed apps, start at login, comedy:// links, its IDE connections and the
//                 browser bridge, its `comedy` command, and the setup file it was installed from
//   you choose    what can't be got back once it is deleted: your chats, your settings and keys, the files the AI made
//                 for you (with the copies of your files from before it changed them), your own skills, rules and
//                 add-ons, and unfinished work in its Git worktree copies. Each is kept unless you untick it.
//   you choose    programs the setup installed for you (Ollama with its models, Obsidian, Git): left alone unless you
//                 tick them. Your Obsidian vaults and your projects are never touched.
// Everything that can be deleted while the app runs is deleted here; the app's own folder (and the setup file) go a
// moment after the window closes, by a small script that waits for it (finishScript).
// Every path passes safeToDelete first: never a drive root, the home folder, a system folder, or a folder that holds
// a Git checkout (running from source, the source folder stays).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { outputRoot } from '../workfolders.js';
import { disconnectAll } from '../ideconnect.js';
import { removeBridge } from '../userbrowser.js';
import { stopRea } from '../rea.js';
import { appPaths, runIt, psEnv, spawnQuiet } from './apps.js';
import { appParts, leftoverCopies } from './appfiles.js';

export { appParts };

const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';
export const PRODUCT = 'Comedy Harness';

// ---------------------------------------------------------------- what may be deleted
// A full path without a trailing slash; a drive root or / stays what it is.
const norm = (p) => { const r = path.resolve(String(p || '')); return r === path.parse(r).root ? r : r.replace(/[\\/]+$/, ''); };
const same = (a, b) => (WIN ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b));
const inside = (root, p) => { const r = path.relative(norm(root), norm(p)); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
export function safeToDelete(p, { home = os.homedir() } = {}) {
  if (!p || !path.isAbsolute(String(p))) return false;
  const full = norm(p);
  if (path.parse(full).root === full || path.dirname(full) === full) return false; // a drive root or /
  const keep = [home, path.join(home, 'Documents'), path.join(home, 'Desktop'), path.join(home, 'Downloads'), path.join(home, 'AppData'), path.join(home, 'AppData', 'Local'),
    path.join(home, 'AppData', 'Roaming'), path.join(home, 'AppData', 'Local', 'Programs'), path.join(home, 'Library'), path.join(home, 'Library', 'Application Support'),
    path.join(home, '.config'), path.join(home, '.local'), path.join(home, '.local', 'share'), path.join(home, '.local', 'opt'), path.join(home, '.local', 'bin'), path.join(home, 'Applications'),
    os.tmpdir(), process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.APPDATA, process.env.LOCALAPPDATA,
    '/Applications', '/usr', '/usr/local', '/usr/bin', '/opt', '/etc', '/var', '/System', '/Library', '/bin', '/sbin', '/home', '/Users'].filter(Boolean);
  if (keep.some((k) => same(k, full))) return false;
  try { if (fs.statSync(full).isDirectory() && fs.existsSync(path.join(full, '.git'))) return false; } catch { /* not there: fine */ }
  return true;
}
async function sizeOf(p) {
  let n = 0;
  const walk = async (f, depth) => {
    let st; try { st = await fsp.lstat(f); } catch { return; }
    if (st.isSymbolicLink()) return;
    if (st.isFile()) { n += st.size; return; }
    if (!st.isDirectory() || depth > 12) return;
    let list = []; try { list = await fsp.readdir(f); } catch { return; }
    for (const e of list) await walk(path.join(f, e), depth + 1);
  };
  await walk(p, 0);
  return n;
}

// ---------------------------------------------------------------- the plan
// The data folder's parts, by what they are. Anything not named here counts as settings (kept with them).
// (waits.json, gitflow.json and testgate.json: the chats' timers, the branches the AI works on, the test runs they had.
// deleted-chats, tasks, sounds, recall-vectors.json and approvals.jsonl: Recently Deleted, what commands printed, sounds and
// videos you attached, what a search by meaning made of the chats, and what you allowed in them.)
const CHAT_PARTS = ['sessions', 'chat-photos', 'deleted-chats', 'tasks', 'sounds', 'recall-vectors.json', 'approvals.jsonl', 'drafts', 'checkpoints', 'snapshots', 'memory', 'project-memory', 'runtime', 'screenshots', 'chat-index.sqlite', 'chat-index.json', 'media-files.json', 'scratch', 'waits.json', 'gitflow.json', 'testgate.json'];
const REMADE_PARTS = ['tools', 'lsp', 'logs', 'running', 'guard', 'coderun', 'support', 'telemetry', 'browser-bridge', 'browser-extension', 'browser-bridge.json', 'sandbox', 'updates',
  'rea-catalog.json', 'mcp-catalog.json', 'models-catalog.json', 'acp-models.json', 'self-update.json', 'sdk-token', 'pty-host.json', 'rea-catalog.json.tmp',
  'web-images', 'doc-text', 'export', 'import', 'bin', 'pty', 'engines.json', 'version.json', 'benchmarks.json'];

// Where the desktop app keeps its own things on this system, beside the data folder.
export function appFolders({ home = os.homedir(), userData = '' } = {}) {
  const ud = userData || (WIN ? path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), PRODUCT)
    : MAC ? path.join(home, 'Library', 'Application Support', PRODUCT) : path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), PRODUCT));
  const extra = MAC ? [path.join(home, 'Library', 'Caches', PRODUCT), path.join(home, 'Library', 'Logs', PRODUCT), path.join(home, 'Library', 'Preferences', 'app.comedyharness.plist'),
    path.join(home, 'Library', 'Saved Application State', 'app.comedyharness.savedState'), path.join(home, 'Library', 'HTTPStorages', 'app.comedyharness')]
    : WIN ? [] : [path.join(process.env.XDG_CACHE_HOME || path.join(home, '.cache'), PRODUCT)];
  return { userData: ud, extra };
}

// { remove: [{ id, paths, size }], keep: [{ id, paths, size }], apps: [{ id, paths, size }], appDir, appWhole, source }
//   dataDir   the data folder (settings.json, sessions…)       installDir  the app's own folder ('' when unknown)
//   record    the setup's record (<data>/setup.json)           home        the home folder (tests use a stand-in)
export async function uninstallPlan({ dataDir, installDir = '', record = {}, home = os.homedir(), userData = '', outputDir = outputRoot(), worktrees = path.join(os.tmpdir(), 'comedy-worktrees') } = {}) {
  const exists = (p) => { try { return fs.existsSync(p); } catch { return false; } };
  const folders = appFolders({ home, userData });
  const parts = exists(dataDir) ? fs.readdirSync(dataDir) : [];
  const chats = parts.filter((n) => CHAT_PARTS.includes(n)).map((n) => path.join(dataDir, n));
  const remade = parts.filter((n) => REMADE_PARTS.includes(n)).map((n) => path.join(dataDir, n));
  const settings = parts.filter((n) => !CHAT_PARTS.includes(n) && !REMADE_PARTS.includes(n) && n !== 'setup.json').map((n) => path.join(dataDir, n));
  // The desktop app's own caches next to the data folder (Electron's), when the data folder is the default one inside it.
  // Never one that is, or holds, a folder that is kept (the data folder one level further down, say).
  const kept = [dataDir, outputDir, worktrees, path.join(home, '.comedy')];
  // Windows: the small programs it builds for itself (lib/csc.js). Only with the app's own data folder: another copy uses them too.
  const local = home === os.homedir() && process.env.LOCALAPPDATA ? process.env.LOCALAPPDATA : path.join(home, 'AppData', 'Local');
  const helpers = WIN && inside(folders.userData, dataDir) ? path.join(local, PRODUCT, 'bin') : '';
  const caches = inside(folders.userData, dataDir) && exists(folders.userData) ? fs.readdirSync(folders.userData).map((n) => path.join(folders.userData, n))
    .filter((p) => !kept.some((k) => same(p, k) || inside(p, k))) : [];
  const hasWork = exists(worktrees) && fs.readdirSync(worktrees).length > 0;
  const source = !!installDir && exists(path.join(installDir, '.git'));
  const own = installDir && !source && safeToDelete(installDir, { home }) ? appParts(installDir) : null;
  const appDir = own ? installDir : '';
  const setupSize = (p) => { try { return fs.statSync(p).size; } catch { return -1; } };
  const setupFile = record.setupFile && exists(record.setupFile) && (!record.setupSize || setupSize(record.setupFile) === record.setupSize) ? record.setupFile : '';
  const group = async (id, paths, more = {}) => { const ps = paths.filter(exists); return { id, paths: ps, size: (await Promise.all(ps.map(sizeOf))).reduce((a, b) => a + b, 0), ...more }; };
  const keep = (await Promise.all([
    group('chats', chats),
    group('settings', settings),
    group('files', [outputDir]),
    group('own', [path.join(home, '.comedy')]),
    ...(hasWork ? [group('worktrees', [worktrees])] : []),
  ])).filter((g) => g.paths.length);
  const remove = (await Promise.all([
    group('app', own ? own.parts : []),
    group('tools', remade),
    group('caches', [...caches, ...folders.extra, ...(helpers ? [helpers] : []), path.join(dataDir, 'setup.json'), ...(own ? leftoverCopies(installDir).filter((p) => safeToDelete(p, { home })) : [])]),
    group('setup', setupFile ? [setupFile] : []),
  ])).filter((g) => g.paths.length);
  // Programs the setup installed (only those: one you had before is not offered).
  // (Git on macOS and Linux came from the package manager, Homebrew or Apple's tools, which other programs share: it stays.)
  const installed = Object.entries(record.installed || {}).filter(([id, v]) => v?.ok && id !== 'gh' && (id !== 'git' || WIN)).map(([id]) => id);
  const apps = await Promise.all(installed.map(async (id) => {
    const extra = id === 'ollama' ? [path.join(home, '.ollama')] : [];
    return { id, paths: appPaths(id).filter(exists), data: extra.filter(exists), size: (await Promise.all(extra.filter(exists).map(sizeOf))).reduce((a, b) => a + b, 0) };
  }));
  // The folder around the data folder is deleted with it only when it is the desktop app's own (the default place).
  const ownParent = same(path.dirname(dataDir), folders.userData);
  return { remove, keep, apps: apps.filter((a) => a.paths.length || a.data.length), appDir, appWhole: !!own?.whole, source, dataDir, ownParent, helpers };
}

// ---------------------------------------------------------------- doing it
async function rm(p, log, home = os.homedir()) {
  if (!safeToDelete(p, { home })) { log(`skipped ${p}`); return false; }
  try { await fsp.rm(p, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 }); log(`deleted ${p}`); return true; } catch (e) { log(`couldn’t delete ${p}: ${e.message}`); return false; }
}

// Windows: the links Comedy Harness made for this user (no administrator needed). appDir: only links that point there.
// Like every program the uninstaller runs, without blocking: the window's page asks this process how it is going.
export async function removeWindowsLinks(appDir, { log = () => {} } = {}) {
  if (!WIN) return;
  const ps = `
$ErrorActionPreference = 'SilentlyContinue'
$app = $env:CH_APP
$exe = if ($app) { Join-Path $app '${PRODUCT}.exe' } else { '' }
$sh = New-Object -ComObject WScript.Shell
foreach ($d in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Startup'))) {
  Get-ChildItem -LiteralPath $d -Filter '*.lnk' -Recurse -Depth 1 | ForEach-Object {
    $t = $sh.CreateShortcut($_.FullName).TargetPath
    if ($t -and (($exe -and $t -ieq $exe) -or ($_.BaseName -eq '${PRODUCT}' -and $t -like '*\\${PRODUCT}.exe'))) { Remove-Item -LiteralPath $_.FullName -Force; "shortcut $($_.FullName)" }
  }
}
$cmd = (Get-ItemProperty 'HKCU:\\Software\\Classes\\comedy\\shell\\open\\command').'(default)'
if ($cmd -and (-not $exe -or $cmd.IndexOf($exe, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or $cmd.IndexOf('${PRODUCT}', [StringComparison]::OrdinalIgnoreCase) -ge 0)) { Remove-Item 'HKCU:\\Software\\Classes\\comedy' -Recurse -Force; 'comedy:// links' }
foreach ($k in @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run')) {
  if ((Get-ItemProperty $k).'${PRODUCT}' -ne $null) { Remove-ItemProperty $k -Name '${PRODUCT}' -Force; "start at login ($k)" }
}
$u = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PRODUCT}'
if (Test-Path $u) { $loc = (Get-ItemProperty $u).InstallLocation; if (-not $app -or -not $loc -or $loc -ieq $app) { Remove-Item $u -Recurse -Force; 'Installed apps entry' } }
`;
  const r = await spawnQuiet('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { timeout: 60000, env: psEnv({ CH_APP: appDir || '' }) });
  for (const l of String(r.stdout || '').split(/\r?\n/).filter(Boolean)) log(`removed ${l.trim()}`);
}
// Linux and macOS: the menu entry, icon, launcher and comedy:// handler a per-user install made.
export async function removeUnixLinks({ home = os.homedir(), binDir = '', log = () => {} } = {}) {
  if (WIN) return;
  const share = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const local = path.join(home, '.local', 'bin');
  const launchers = ['comedy-harness', 'comedy', 'gh'].map((n) => path.join(local, n)).filter((f) => ourLauncher(f, binDir));
  for (const f of [path.join(share, 'applications', 'comedy-harness.desktop'), path.join(share, 'icons', 'hicolor', '256x256', 'apps', 'comedy-harness.png'), ...launchers,
    path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'autostart', 'comedy-harness.desktop')]) {
    try { await fsp.rm(f, { force: true }); log(`deleted ${f}`); } catch { /* not there */ }
  }
  const mime = path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'mimeapps.list');
  try {
    const text = await fsp.readFile(mime, 'utf8');
    const next = text.split('\n').filter((l) => !/^x-scheme-handler\/comedy=/.test(l)).join('\n');
    if (next !== text) { await fsp.writeFile(mime, next); log('removed the comedy:// handler'); }
  } catch { /* none */ }
}

// A launcher in ~/.local/bin that Comedy Harness made: a link into its own bin folder (binDir), or the Linux setup's
// small script that starts comedy-harness. A file of yours with the same name is not one.
export function ourLauncher(file, binDir = '') {
  try {
    const st = fs.lstatSync(file);
    if (st.isSymbolicLink()) return !!binDir && inside(binDir, path.resolve(path.dirname(file), fs.readlinkSync(file)));
    return st.isFile() && st.size < 4096 && /^exec "[^"]*comedy-harness" "\$@"$/m.test(fs.readFileSync(file, 'utf8'));
  } catch { return false; }
}

// The `comedy` command's folder on the user's PATH (the setup adds it when asked): taken off again.
export async function removeFromPath(dir, { home = os.homedir(), log = () => {} } = {}) {
  if (!dir) return;
  if (WIN) {
    const ps = `$k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
$v = $k.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
$parts = @($v -split ';' | Where-Object { $_ -and ($_.TrimEnd('\\') -ine $env:CH_DIR.TrimEnd('\\')) })
if ($parts.Count -ne @($v -split ';' | Where-Object { $_ }).Count) { $k.SetValue('Path', ($parts -join ';'), 'ExpandString'); [Environment]::SetEnvironmentVariable('COMEDY_HARNESS_PATH_TOUCH', $null, 'User'); 'removed' }`;
    const r = await spawnQuiet('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 30000, env: psEnv({ CH_DIR: dir }) });
    if (/removed/.test(r.stdout || '')) log(`took ${dir} off PATH`);
    return;
  }
  for (const rc of ['.profile', '.bashrc', '.zshrc', '.zprofile']) {
    const f = path.join(home, rc);
    try {
      const text = fs.readFileSync(f, 'utf8');
      const next = text.split('\n').filter((l) => !l.includes('# Comedy Harness: the comedy command')).join('\n');
      if (next !== text) { fs.writeFileSync(f, next); log(`took ${dir} off PATH in ${rc}`); }
    } catch { /* none */ }
  }
}

// The programs the setup installed, when ticked: their own uninstallers, silently. Ollama's models with it.
// Windows: each program's entry under Uninstall, by its whole name and its publisher. A name that only starts the same
// ("GitHub Desktop", "Git LFS", "GitKraken") is another program. The same patterns work in PowerShell's -match.
export const UNINSTALL_ENTRIES = {
  ollama: { name: /^Ollama( version [\d.]+)?$/, pub: /^Ollama/ },
  obsidian: { name: /^Obsidian( [\d.]+)?$/, pub: /^(Obsidian|Dynalist)/ },
  git: { name: /^Git( version [\d.]+)?$/, pub: /^The Git Development Community$/ },
};
// Linux: where Ollama's own install.sh puts the program (/usr/local/bin first, else the first of the others on PATH).
// pkexec runs the removal with PATH=/usr/sbin:/usr/bin:/sbin:/bin, where `command -v ollama` never finds
// /usr/local/bin/ollama, so the files are named.
export const OLLAMA_BINS = ['/usr/local/bin/ollama', '/usr/bin/ollama', '/bin/ollama'];
export const linuxRemoveScript = (id) => (id === 'ollama'
  ? `systemctl stop ollama 2>/dev/null; systemctl disable ollama 2>/dev/null; rm -f /etc/systemd/system/ollama.service; rm -f ${OLLAMA_BINS.join(' ')}; rm -rf /usr/share/ollama /usr/local/lib/ollama; userdel ollama 2>/dev/null; groupdel ollama 2>/dev/null; true`
  : id === 'obsidian' ? 'apt-get remove -y obsidian' : 'true');
export async function removeApp(id, { home = os.homedir(), log = () => {} } = {}) {
  if (WIN) {
    const { name, pub } = UNINSTALL_ENTRIES[id];
    const ps = `foreach ($root in @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall')) {
  Get-ChildItem $root -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-ItemProperty $_.PSPath; if ($p.DisplayName -match $env:CH_NAME -and $p.Publisher -match $env:CH_PUB) { if ($p.QuietUninstallString) { $p.QuietUninstallString } else { $p.UninstallString }; exit } }
}`;
    const r = await spawnQuiet('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 30000, env: psEnv({ CH_NAME: name.source, CH_PUB: pub.source }) });
    const label = { ollama: 'Ollama', obsidian: 'Obsidian', git: 'Git' }[id];
    const line = String(r.stdout || '').trim().split(/\r?\n/)[0] || '';
    const m = /^"([^"]+)"\s*(.*)$/.exec(line) || /^(\S+\.exe)\s*(.*)$/i.exec(line);
    if (!m) { log(`${label}: no uninstaller found`); return false; }
    const silent = /unins\d+\.exe$/i.test(m[1]) ? ['/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES'] : (/msiexec(\.exe)?$/i.test(path.basename(m[1])) ? ['/qn', '/norestart'] : ['/S']);
    const existing = (m[2].match(/"[^"]*"|\S+/g) || []).map((t) => (t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t));
    const have = new Set(existing.map((t) => t.toUpperCase()));
    const args = [...existing, ...silent.filter((a) => !have.has(a.toUpperCase()))];
    const res = await runIt(m[1], args, { timeout: 20 * 60000 });
    log(`${label}: ${res.ok ? 'uninstalled' : `uninstaller ended with code ${res.code}`}`);
    if (id === 'ollama') await rm(path.join(home, '.ollama'), log, home);
    return res.ok;
  }
  if (MAC) {
    for (const p of appPaths(id).filter((f) => /\.app$/.test(f))) await rm(p, log, home);
    if (id === 'ollama') { await rm(path.join(home, '.ollama'), log, home); await rm('/usr/local/bin/ollama', log, home).catch(() => {}); }
    return true;
  }
  // Linux: as administrator (pkexec asks).
  const script = linuxRemoveScript(id);
  const res = process.getuid?.() === 0 ? await runIt('/bin/sh', ['-c', script]) : await runIt('pkexec', ['/bin/sh', '-c', script]);
  if (id === 'ollama') await rm(path.join(home, '.ollama'), log, home);
  // The script ends in `true`: whether the program is gone is what says it worked.
  const ok = res.ok && !(id === 'ollama' && OLLAMA_BINS.some((p) => fs.existsSync(p)));
  log(`${id}: ${ok ? 'uninstalled' : 'not uninstalled'}`);
  return ok;
}

// Everything that can go while the app still runs. choices: { keep: ['chats', …], apps: ['ollama', …], sandbox: true }.
// system: false leaves this PC's registry, shortcuts, PATH, IDE settings and browsers alone (the checks use it: those
// belong to the real Comedy Harness on the PC that runs them). Returns { log, later: [paths for finishScript] }.
// loginItem: turns the desktop app's start at login off and says whether it was on (electron/setupmode.js). On macOS that
// is a login item the system keeps, which only the app itself can take back; Windows (the Run key) and Linux (the
// autostart file) are done above.
export async function runUninstall(plan, choices = {}, { home = os.homedir(), pathDir = '', sandbox = null, onStep = () => {}, system = true, loginItem = null } = {}) {
  const lines = [];
  const log = (l) => { lines.push(l); };
  const keep = new Set(choices.keep || []);
  // system: false is a check, with made-up folders. One of them that didn't name them all emptied the real
  // Documents\Comedy Harness and ~/.comedy of whoever ran it (until 2026-12-25), so then these are never touched.
  const real = system ? [] : [outputRoot(), path.join(os.homedir(), '.comedy'), path.join(os.tmpdir(), 'comedy-worktrees'), path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), PRODUCT)];
  const theirs = (p) => real.some((r) => same(p, r) || inside(r, p) || inside(p, r));
  stopRea();
  onStep('links');
  if (system) {
    try { await disconnectAll({ id: 'comedy-harness', name: PRODUCT }, { home }); log('IDE connections removed'); } catch (e) { log(`IDE connections: ${e.message}`); }
    try { await removeBridge({ data: plan.dataDir }); } catch { /* not set up */ }
    await removeWindowsLinks(plan.appDir, { log });
    await removeUnixLinks({ home, binDir: pathDir, log });
    await removeFromPath(pathDir, { log });
    if (MAC && loginItem) { try { if (await loginItem()) log('removed start at login'); } catch (e) { log(`start at login: ${e.message}`); } }
  }
  // Installed from the .deb: the package manager removes the app (pkexec asks for the password).
  let debDone = false;
  if (system && !WIN && !MAC && plan.appDir && norm(plan.appDir) === '/opt/comedy-harness') {
    const r = process.getuid?.() === 0 ? await runIt('apt-get', ['remove', '-y', 'comedy-harness']) : await runIt('pkexec', ['apt-get', 'remove', '-y', 'comedy-harness']);
    debDone = r.ok;
    log(r.ok ? 'removed the comedy-harness package' : `the comedy-harness package wasn’t removed: ${r.output.split('\n').pop()}`);
  }
  if (system && sandbox && choices.sandbox !== false) { onStep('sandbox'); try { log(`sandbox: ${await sandbox()}`); } catch (e) { log(`sandbox: ${e.message}`); } }
  onStep('files');
  for (const g of plan.keep) if (!keep.has(g.id)) for (const p of g.paths) if (theirs(p)) log(`left alone (only a check) ${p}`); else await rm(p, log, home);
  const later = [];
  for (const g of plan.remove) {
    for (const p of g.paths) {
      if (theirs(p)) { log(`left alone (only a check) ${p}`); continue; }
      // The app's folder and the setup file go after the window closes; so does the desktop app's own folder, whose
      // files this window still uses.
      if (g.id === 'app' && debDone) continue;
      if (g.id === 'app' || g.id === 'setup') later.push(p);
      else if (!(await rm(p, log, home)) && fs.existsSync(p)) later.push(p);
    }
  }
  if (plan.helpers && !theirs(plan.helpers)) await fsp.rmdir(path.dirname(plan.helpers)).catch(() => {}); // (the folder around them, when nothing else is in it)
  // The data folder itself, and its parent when that is the desktop app's own folder, when nothing that was kept is in
  // them. A data folder somewhere else (COMEDY_DATA) never takes the folder around it along.
  for (const dir of [plan.dataDir, ...(plan.ownParent ? [path.dirname(plan.dataDir)] : [])]) {
    let left = []; try { left = fs.readdirSync(dir); } catch { continue; }
    if (!left.length) await rm(dir, log, home); else if (dir !== plan.dataDir && !plan.keep.some((g) => keep.has(g.id) && g.paths.some((p) => inside(dir, p)))) later.push(dir);
  }
  onStep('apps');
  if (system) for (const id of choices.apps || []) if (plan.apps.some((a) => a.id === id)) await removeApp(id, { home, log });
  return { log: lines, later: [...new Set(later)].filter((p) => safeToDelete(p, { home })) };
}

// A script that waits for this app to end (pid, and on Windows every process started from appDir: the app's folder, or
// a list of the app's own files in a folder that holds other things too, whose programs are not waited for), then
// deletes the paths, then the folders in ifEmpty that are empty by then, then itself. Windows: PowerShell, hidden;
// elsewhere: sh. Started with startFinish.
export function finishScript(paths, { appDir = '', pid = process.pid, platform = process.platform, ifEmpty = [] } = {}) {
  const list = paths.filter(Boolean);
  const empty = ifEmpty.filter(Boolean);
  const apps = [].concat(appDir || []).filter(Boolean).map((a) => String(a).replace(/[\\/]+$/, '') || String(a));
  if (platform === 'win32') {
    // PowerShell also ends a single-quoted string at the typographic quotes U+2018 to U+201B (a folder called Dan\u2019s
    // Apps): each is doubled, like '.
    const q = (s) => `'${String(s).replace(/['\u2018\u2019\u201A\u201B]/g, '$&$&')}'`;
    return `$ErrorActionPreference = 'SilentlyContinue'
$paths = @(${list.map(q).join(', ')})
$apps = @(${apps.map(q).join(', ')})
function Test-App([string]$p) { foreach ($a in $apps) { if ($p -ieq $a -or $p.StartsWith($a + '\\', [StringComparison]::OrdinalIgnoreCase)) { return $true } }; return $false }
for ($i = 0; $i -lt 240; $i++) {
  $busy = @(Get-Process | Where-Object { $_.Id -eq ${Number(pid)} -or ($_.Path -and (Test-App $_.Path)) })
  if ($busy.Count -eq 0) { break }
  Start-Sleep -Milliseconds 500
}
Set-Location $env:TEMP
foreach ($p in $paths) {
  for ($t = 0; $t -lt 10 -and (Test-Path -LiteralPath $p); $t++) {
    if ((Get-Item -LiteralPath $p -Force).PSIsContainer) { cmd.exe /d /c "rmdir /s /q ""$p""" } else { Remove-Item -LiteralPath $p -Force }
    if (Test-Path -LiteralPath $p) { Start-Sleep -Milliseconds 700 }
  }
}
foreach ($d in @(${empty.map(q).join(', ')})) {
  if ((Test-Path -LiteralPath $d) -and -not (Get-ChildItem -LiteralPath $d -Force | Select-Object -First 1)) { Remove-Item -LiteralPath $d -Force }
}
Remove-Item -LiteralPath $PSCommandPath -Force
`;
  }
  const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  return `#!/bin/sh
i=0
while kill -0 ${Number(pid)} 2>/dev/null && [ $i -lt 240 ]; do sleep 0.5; i=$((i+1)); done
cd /tmp || cd /
${list.map((p) => `rm -rf -- ${q(p)}`).join('\n')}
${empty.map((d) => `rmdir -- ${q(d)} 2>/dev/null`).join('\n')}
rm -f -- "$0"
`;
}
// The script's file. Windows PowerShell 5.1 reads a file without a byte order mark in the PC's old code page, so a path
// with letters outside it (C:\Users\José) would not be found: the Windows one is written with one.
export function writeFinish(paths, opts = {}, dir = os.tmpdir()) {
  const file = path.join(dir, `comedy-uninstall-${crypto.randomBytes(4).toString('hex')}.${WIN ? 'ps1' : 'sh'}`);
  fs.writeFileSync(file, `${WIN ? '\ufeff' : ''}${finishScript(paths, opts)}`, { mode: 0o700 });
  return file;
}
// Windows PowerShell started with no console at all (detached) ends at once without running its script on newer Windows
// builds, and one started through cmd.exe gets a console that Windows Terminal shows. So a short, hidden PowerShell
// starts the clean-up with a console that has no window, outside this process's job (so it outlives this app), and ends.
const LAUNCH = "$i = New-Object Diagnostics.ProcessStartInfo $env:CH_PS; $i.Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"' + $env:CH_FINISH + '\"'; $i.UseShellExecute = $false; $i.CreateNoWindow = $true; [void][Diagnostics.Process]::Start($i)";
const POWERSHELL = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const launchArgs = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', LAUNCH];
// startFinish waits for the launcher: for a process that is ending now (the setup window's own clean-up as it quits).
export function startFinish(paths, opts = {}) {
  if (!paths.length) return '';
  const file = writeFinish(paths, opts);
  if (WIN) {
    const ps = POWERSHELL();
    const r = spawnSync(ps, launchArgs, { stdio: 'ignore', windowsHide: true, timeout: 30000, env: psEnv({ CH_PS: ps, CH_FINISH: file }) });
    if (r.status === 0) return file;
  }
  return startDetached(file);
}
// startFinishSoon doesn't block this process while the launcher runs: for the uninstaller, whose window still asks this
// process how it is going. (No pipes: the clean-up would keep one open until it ends, and it waits for this app to end.)
export async function startFinishSoon(paths, opts = {}) {
  if (!paths.length) return '';
  const file = writeFinish(paths, opts);
  if (WIN) {
    const ps = POWERSHELL();
    const code = await new Promise((resolve) => {
      let c; try { c = spawn(ps, launchArgs, { stdio: 'ignore', windowsHide: true, env: psEnv({ CH_PS: ps, CH_FINISH: file }) }); } catch { resolve(null); return; }
      const t = setTimeout(() => { try { c.kill(); } catch { /* gone */ } }, 30000);
      c.on('error', () => { clearTimeout(t); resolve(null); });
      c.on('exit', (n) => { clearTimeout(t); resolve(n); });
    });
    if (code === 0) return file;
  }
  return startDetached(file);
}
function startDetached(file) {
  const child = WIN
    ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', file], { detached: true, stdio: 'ignore', windowsHide: true, env: psEnv() })
    : spawn('/bin/sh', [file], { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  return file;
}
