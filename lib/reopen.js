// Self-update reopen & apply helpers: builds detached helper scripts for packaged GitHub Releases updates
// (Windows .cmd/.ps1, macOS/Linux .sh) and macOS/Linux Git source rebuilds, with PID wait, atomic backup/rollback,
// safe quoting (spaces, &, %, ', accents), and reopening on both success and failure.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { appParts } from './setup/appfiles.js';

const toCRLF = (s) => String(s).replace(/\r?\n/g, '\r\n');
const toLF = (s) => String(s).replace(/\r\n/g, '\n');

export const shSingle = (s) => `'${String(s ?? '').replace(/\0/g, '').replace(/'/g, `'\\''`)}'`;
// PowerShell takes the curly quotes for quotes too, so a folder called O’Brien has to be doubled like one with a plain '.
export const psSingle = (s) => `'${String(s ?? '').replace(/\0/g, '').replace(/['\u2018-\u201b]/g, '$&$&')}'`;

// Same release target guard as lib/selfupdate.js so lib/reopen.js stays dependency-free from circular imports.
function validateTarget({ tag = '', commit = '' } = {}) {
  const t = String(tag || '');
  const c = String(commit || '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(t) || /\.\.|\.lock$/.test(t)) {
    throw new Error(`"${t.slice(0, 80)}" is not a release tag an update can use.`);
  }
  if (!/^[0-9a-f]{40}$/i.test(c)) {
    throw new Error('The release has no commit to update to.');
  }
  return { tag: t, commit: c.toLowerCase() };
}

function normDir(p, platform) {
  const P = platform === 'win32' ? path.win32 : path.posix;
  const full = P.resolve(String(p || ''));
  const root = P.parse(full).root;
  const trimmed = full.length > root.length ? full.replace(/[\\/]+$/, '') : full;
  return platform === 'win32' ? trimmed.toLowerCase() : trimmed;
}

export function isProtectedInstallDir(installDir, { platform = process.platform, dataDir = '', env = process.env, home = os.homedir() } = {}) {
  if (!installDir) return true;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const target = normDir(installDir, platform);
  const root = normDir(P.parse(target).root, platform);
  if (target === root) return true;
  if (dataDir) {
    const dataNorm = normDir(dataDir, platform);
    if (target === dataNorm || dataNorm.startsWith(`${target}${P.sep}`)) return true;
  }
  const blocked = platform === 'win32'
    ? [env.SystemRoot, env.USERPROFILE, env.LOCALAPPDATA, env.APPDATA, env.LOCALAPPDATA ? P.join(env.LOCALAPPDATA, 'Programs') : '', env.ProgramFiles, env['ProgramFiles(x86)'], home]
    : [home, '/Applications', '/Users', '/home', '/opt', '/usr', '/usr/local', '/bin', '/sbin', '/lib', '/etc', '/var', '/tmp'];
  return blocked.filter(Boolean).some((b) => normDir(b, platform) === target);
}

export function probeDirWritable(dir) {
  try {
    const probe = path.join(dir, `.ch-write-probe-${crypto.randomBytes(4).toString('hex')}`);
    const fd = fs.openSync(probe, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
    fs.closeSync(fd);
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

export function resolveInstallTargetFromExec(execPath, platform = process.platform) {
  const raw = String(execPath || '').trim();
  if (!raw) return { installDir: '', launchPath: '' };
  const P = platform === 'win32' ? path.win32 : path.posix;
  const resolved = P.resolve(raw);
  if (platform === 'darwin') {
    const m = /^(.*?\.app)\/Contents\/MacOS\/[^/]+$/i.exec(resolved);
    if (m) return { installDir: m[1], launchPath: m[1] };
  }
  return { installDir: P.dirname(resolved), launchPath: resolved };
}

export function classifyReleaseAsset(assetName, platform = process.platform) {
  const n = String(assetName || '').trim().toLowerCase();
  if (!n) return '';
  if (n.endsWith('.zip')) return 'zip';
  if (platform === 'win32' && n.endsWith('.exe')) return 'win-installer';
  if (platform === 'linux' && (n.endsWith('.tar.gz') || n.endsWith('.tgz'))) return 'linux-tar';
  if (platform === 'linux' && n.endsWith('.deb')) return 'deb';
  if (platform === 'darwin' && n.endsWith('.dmg')) return 'mac-dmg';
  return '';
}

// Decide whether a verified release file can replace this running copy automatically and safely.
export function detectReleaseApplyTarget({
  platform = process.platform,
  isElectron = !!process.versions.electron,
  isPackaged = false,
  execPath = process.execPath,
  sourceDir = '',
  appImage = '',
  assetName = '',
  dataDir = '',
  writable = null,
  probeWritable = probeDirWritable,
} = {}) {
  const deny = (reason, note, extra = {}) => ({ canApply: false, reason, note, installDir: '', launchPath: '', assetKind: '', ...extra });
  if (!isElectron || !isPackaged || sourceDir) {
    return deny('source-run', 'Running from source or CLI rather than a packaged install; install the downloaded file manually.');
  }
  if (appImage) {
    return deny('appimage', 'Running from an AppImage, which cannot be replaced in place. Replace the AppImage file manually.');
  }
  const { installDir, launchPath } = resolveInstallTargetFromExec(execPath, platform);
  if (!installDir) {
    return deny('no-app-path', 'Could not determine the installed application folder. Install the downloaded file manually.');
  }
  const P = platform === 'win32' ? path.win32 : path.posix;
  if (platform === 'linux') {
    const norm = normDir(installDir, platform);
    if (norm === '/opt/comedy-harness' || norm.startsWith('/opt/') || norm.startsWith('/usr/') || norm.startsWith('/bin') || norm.startsWith('/lib')) {
      return deny('system-package', 'Installed in a system package folder (/opt or /usr). Update with your package manager or install the downloaded file manually.', { installDir, launchPath });
    }
  }
  if (isProtectedInstallDir(installDir, { platform, dataDir })) {
    return deny('protected-dir', 'Cannot replace a protected folder automatically. Install the downloaded file manually.', { installDir, launchPath });
  }
  // The update replaces the whole folder. One that also holds files of yours (a portable copy unpacked into it) is left
  // alone, as the setup and the uninstaller do (lib/setup/appfiles.js).
  if (appParts(installDir)?.whole === false) {
    return deny('shared-dir', 'The folder the app is in also holds other files, and an update replaces the whole folder. Install the downloaded file manually.', { installDir, launchPath });
  }
  const assetKind = classifyReleaseAsset(assetName, platform);
  if (assetKind === 'deb') {
    return deny('deb-package', 'A .deb package requires administrator permissions to install. Install the downloaded file manually.', { installDir, launchPath, assetKind });
  }
  if (!assetKind) {
    return deny('unsupported-asset', 'This release asset cannot be applied automatically. Run the downloaded file manually.', { installDir, launchPath });
  }
  const parentDir = P.dirname(installDir);
  const canWrite = writable !== null ? !!writable : (probeWritable(parentDir) && probeWritable(installDir));
  if (!canWrite) {
    return deny('read-only', 'The install folder is read-only or requires administrator permissions. Run the downloaded file manually.', { installDir, launchPath, assetKind });
  }
  return { canApply: true, reason: '', note: '', installDir, launchPath, assetKind };
}

export function renderWindowsApplyCmd({ ps1Name = 'apply-update.ps1', title = 'Comedy Harness - Update' } = {}) {
  const safeName = String(ps1Name || 'apply-update.ps1').replace(/["\r\n]/g, '');
  const safeTitle = String(title || 'Comedy Harness - Update').replace(/[\r\n&|<>^%"]/g, ' ').trim() || 'Comedy Harness - Update';
  return toCRLF([
    '@echo off',
    'setlocal',
    `title ${safeTitle}`,
    'cd /d "%~dp0"',
    'set "PS=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
    'if not exist "%PS%" set "PS=powershell.exe"',
    `"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0${safeName}"`,
    'set "RC=%errorlevel%"',
    'cd /d "%TEMP%"',
    'exit /b %RC%',
    '',
  ].join('\n'));
}

export function renderWindowsApplyPs1({
  verifiedFile,
  installDir,
  launchPath = '',
  pid = 0,
  logFile = '',
  assetKind = 'zip',
  startCmd = '',
  startArgs = [],
  waitTimeoutSec = 25,
  pauseOnFail = true,
  hidden = false,
  statusFile = '',
} = {}) {
  const resolvedLaunch = launchPath || path.win32.join(String(installDir || ''), 'Comedy Harness.exe');
  const argsList = Array.isArray(startArgs) && startArgs.length
    ? `@(${startArgs.map((a) => psSingle(String(a))).join(', ')})`
    : '@()';
  const logLine = logFile ? psSingle(logFile) : "''";

  return toCRLF([
    '# Comedy Harness release update helper (runs after the app closes).',
    '$ErrorActionPreference = "Stop"',
    '$script:ExeNames = $null',
    `$VerifiedFile = ${psSingle(verifiedFile)}`,
    `$InstallDir = ${psSingle(installDir)}`,
    `$LaunchPath = ${psSingle(resolvedLaunch)}`,
    `$AppPid = ${Math.max(0, Number(pid) || 0)}`,
    `$LogFile = ${logLine}`,
    `$AssetKind = ${psSingle(assetKind || 'zip')}`,
    `$StartCmd = ${psSingle(startCmd || '')}`,
    `$StartArgs = ${argsList}`,
    `$WaitTimeoutSec = ${Math.max(1, Number(waitTimeoutSec) || 25)}`,
    `$PauseOnFail = $${pauseOnFail ? 'true' : 'false'}`,
    `$Hidden = $${hidden ? 'true' : 'false'}`,
    `$StatusFile = ${psSingle(statusFile)}`,
    '',
    '# The update window (lib/updatewindow.js) shows the last step written here.',
    'function Set-Step([string]$step) {',
    '  if ($StatusFile) { try { [System.IO.File]::AppendAllText($StatusFile, "$step`n") } catch { <# the window is only there to look at #> } }',
    '}',
    '',
    'function Write-Log([string]$msg) {',
    '  $line = "[{0}] {1}" -f (Get-Date).ToString("o"), $msg',
    '  Write-Host $msg',
    '  if ($LogFile) {',
    '    try {',
    '      $d = Split-Path -Path $LogFile -Parent',
    '      if ($d -and -not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }',
    '      [System.IO.File]::AppendAllText($LogFile, "$line`r`n", [System.Text.Encoding]::UTF8)',
    '    } catch { <# a log that cannot be written must not stop the update #> }',
    '  }',
    '}',
    '',
    'function Get-RunningInDir([string]$dir) {',
    '  if (-not $dir -or -not (Test-Path -LiteralPath $dir)) { return @() }',
    '  $prefix = [System.IO.Path]::GetFullPath($dir).TrimEnd("\\") + "\\"',
    '  $hits = @()',
    // Only processes named like an .exe in this folder: asking Windows for the path of every process takes up to a
    // minute on a busy PC, and the app stays closed for that long.
    '  if ($null -eq $script:ExeNames) { $script:ExeNames = @(Get-ChildItem -LiteralPath $dir -Filter *.exe -File -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object { $_.BaseName } | Sort-Object -Unique) }',
    '  if ($script:ExeNames.Count -eq 0) { return @() }',
    '  foreach ($p in (Get-Process -Name @($script:ExeNames | ForEach-Object { [WildcardPattern]::Escape($_) }) -ErrorAction SilentlyContinue)) {',
    '    if ($p.Id -eq $PID) { continue }',
    '    $exe = $null',
    '    try { $exe = $p.Path } catch { $exe = $null }',
    '    if ($exe) {',
    '      try {',
    '        $full = [System.IO.Path]::GetFullPath($exe)',
    '        if ($full.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) { $hits += $p }',
    '      } catch { <# a path Windows cannot read is not one of ours #> }',
    '    }',
    '  }',
    '  return $hits',
    '}',
    '',
    'function Wait-AppClosed {',
    '  $deadline = (Get-Date).AddSeconds($WaitTimeoutSec)',
    '  $nudged = $false',
    '  $nudgeAt = (Get-Date).AddSeconds([Math]::Min(6, [Math]::Max(2, [int]($WaitTimeoutSec / 3))))',
    '  while ($true) {',
    '    $pidAlive = $false',
    '    if ($AppPid -gt 0) {',
    '      $p = Get-Process -Id $AppPid -ErrorAction SilentlyContinue',
    '      if ($p) { $pidAlive = $true }',
    '    }',
    '    $dirAlive = @(Get-RunningInDir $InstallDir)',
    '    if (-not $pidAlive -and $dirAlive.Count -eq 0) { break }',
    '    $now = Get-Date',
    '    if (-not $nudged -and $now -ge $nudgeAt) {',
    '      $nudged = $true',
    '      if ($AppPid -gt 0) { try { $p = Get-Process -Id $AppPid -ErrorAction SilentlyContinue; if ($p) { $null = $p.CloseMainWindow() } } catch {} }',
    '      foreach ($dp in $dirAlive) { try { $null = $dp.CloseMainWindow() } catch {} }',
    '    }',
    '    if ($now -ge $deadline) {',
    '      Write-Log "App still running after ${WaitTimeoutSec}s; closing remaining process..."',
    '      if ($AppPid -gt 0) { try { Stop-Process -Id $AppPid -Force -ErrorAction SilentlyContinue } catch {} }',
    '      foreach ($dp in $dirAlive) { try { Stop-Process -Id $dp.Id -Force -ErrorAction SilentlyContinue } catch {} }',
    '      $forceEnd = (Get-Date).AddSeconds(5)',
    '      while ((Get-Date) -lt $forceEnd) {',
    '        $stillPid = ($AppPid -gt 0) -and (Get-Process -Id $AppPid -ErrorAction SilentlyContinue)',
    '        if (-not $stillPid -and @(Get-RunningInDir $InstallDir).Count -eq 0) { break }',
    '        Start-Sleep -Milliseconds 200',
    '      }',
    '      break',
    '    }',
    '    Start-Sleep -Milliseconds 250',
    '  }',
    '}',
    '',
    'function Launch-App {',
    '  foreach ($name in @("CH_UPDATE_TAG", "CH_UPDATE_COMMIT", "CH_UPDATE_COPY", "CH_UPDATE_SRC", "CH_UPDATE_CLOSED", "COMEDY_INSTALL_SILENT", "COMEDY_INSTALL_DIR")) {',
    '    [Environment]::SetEnvironmentVariable($name, $null, "Process")',
    '  }',
    // (hidden, for the checks: the stand-in .cmd app they reopen gets no console window either)
    '  $show = @{}',
    '  if ($Hidden) { $show.WindowStyle = "Hidden" }',
    '  if ($StartCmd) {',
    '    $wd = if (Test-Path -LiteralPath $InstallDir) { $InstallDir } else { $env:TEMP }',
    '    if ($StartArgs.Count -gt 0) {',
    '      $quoted = @($StartArgs | ForEach-Object { $s = [string]$_; if ($s -match \'[\\s"]\') { \'"\' + ($s -replace \'"\', \'\\"\') + \'"\' } else { $s } })',
    '      Start-Process -FilePath $StartCmd -ArgumentList $quoted -WorkingDirectory $wd @show | Out-Null',
    '    } else {',
    '      Start-Process -FilePath $StartCmd -WorkingDirectory $wd @show | Out-Null',
    '    }',
    '    return $true',
    '  }',
    '  if ($LaunchPath -and (Test-Path -LiteralPath $LaunchPath)) {',
    '    $wd = Split-Path -Path $LaunchPath -Parent',
    '    Start-Process -FilePath $LaunchPath -WorkingDirectory $wd @show | Out-Null',
    '    return $true',
    '  }',
    '  return $false',
    '}',
    '',
    'function Move-WithRetry([string]$src, [string]$dst) {',
    '  for ($i = 0; $i -lt 8; $i++) {',
    '    try {',
    '      Move-Item -LiteralPath $src -Destination $dst -ErrorAction Stop',
    '      return',
    '    } catch {',
    '      if ($i -eq 7) { throw }',
    '      Start-Sleep -Milliseconds 250',
    '    }',
    '  }',
    '}',
    '',
    '$absInstall = [System.IO.Path]::GetFullPath($InstallDir).TrimEnd("\\")',
    '$LaunchPath = [System.IO.Path]::GetFullPath($LaunchPath)', // (both with their long names: C:/Users/RUNNER~1 is the same folder)
    '$parent = Split-Path -Path $absInstall -Parent',
    '$leaf = Split-Path -Path $absInstall -Leaf',
    '$tag = [guid]::NewGuid().ToString("N").Substring(0, 8)',
    '$stageDir = Join-Path $parent (".$leaf.new-$tag")',
    '$bakDir = Join-Path $parent (".$leaf.old-$tag")',
    '',
    'try {',
    '  Write-Log "Waiting for Comedy Harness to close..."',
    '  Wait-AppClosed',
    '  Set-Step "unpack"',
    '  if (-not (Test-Path -LiteralPath $VerifiedFile)) { throw "Verified release file does not exist: $VerifiedFile" }',
    '  if ($AssetKind -eq "win-installer") {',
    '    Write-Log "Running installer silently..."',
    '    $env:COMEDY_INSTALL_SILENT = "1"',
    '    $env:COMEDY_INSTALL_DIR = $absInstall',
    '    $proc = Start-Process -FilePath $VerifiedFile -ArgumentList "/Q" -Wait -PassThru',
    '    if ($proc.ExitCode -ne 0) { throw "Installer exited with code $($proc.ExitCode)." }',
    '  } else {',
    '    Write-Log "Extracting release archive..."',
    '    New-Item -ItemType Directory -Path $stageDir -Force | Out-Null',
    '    Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '    [System.IO.Compression.ZipFile]::ExtractToDirectory($VerifiedFile, $stageDir)',
    '    $entries = @(Get-ChildItem -LiteralPath $stageDir -Force)',
    '    if ($entries.Count -eq 0) { throw "Extracted release archive is empty." }',
    '    $newRoot = $stageDir',
    '    if ($entries.Count -eq 1 -and $entries[0].PSIsContainer) { $newRoot = $entries[0].FullName }',
    '    Set-Step "place"',
    '    $hadOld = Test-Path -LiteralPath $absInstall',
    '    if ($hadOld) {',
    '      foreach ($keep in @("uninstall.cmd", "uninstall.sh")) {',
    '        $oldKeep = Join-Path $absInstall $keep',
    '        $newKeep = Join-Path $newRoot $keep',
    '        if ((Test-Path -LiteralPath $oldKeep) -and -not (Test-Path -LiteralPath $newKeep)) {',
    '          Copy-Item -LiteralPath $oldKeep -Destination $newKeep -Force -ErrorAction SilentlyContinue',
    '        }',
    '      }',
    '      if (Test-Path -LiteralPath $bakDir) { Remove-Item -LiteralPath $bakDir -Recurse -Force -ErrorAction SilentlyContinue }',
    '      Move-WithRetry $absInstall $bakDir',
    '    }',
    '    try {',
    '      Move-WithRetry $newRoot $absInstall',
    '      if (-not $StartCmd -and $LaunchPath -and -not (Test-Path -LiteralPath $LaunchPath)) {',
    '        throw "Expected executable missing after update: $LaunchPath"',
    '      }',
    '    } catch {',
    '      Write-Log "Swap failed; restoring previous version..."',
    '      if ($hadOld -and (Test-Path -LiteralPath $bakDir)) {',
    '        if (Test-Path -LiteralPath $absInstall) { Remove-Item -LiteralPath $absInstall -Recurse -Force -ErrorAction SilentlyContinue }',
    '        if (-not (Test-Path -LiteralPath $absInstall)) { Move-WithRetry $bakDir $absInstall }',
    '      }',
    '      throw',
    '    }',
    '    if ($newRoot -ne $stageDir -and (Test-Path -LiteralPath $stageDir)) { Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue }',
    '    if ($hadOld -and (Test-Path -LiteralPath $bakDir)) { Remove-Item -LiteralPath $bakDir -Recurse -Force -ErrorAction SilentlyContinue }',
    '  }',
    '  Remove-Item -LiteralPath $VerifiedFile -Force -ErrorAction SilentlyContinue', // (the download, about 150 MB, has done its job)
    '  Write-Log "Update applied. Reopening Comedy Harness..."',
    '  Set-Step "open"',
    '  $null = Launch-App',
    '  exit 0',
    '} catch {',
    '  if (Test-Path -LiteralPath $stageDir) { Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue }',
    '  Write-Log ("Update failed: " + $_.Exception.Message)',
    '  Set-Step "fail"',
    '  if (Launch-App) { Write-Log "Reopened previous Comedy Harness version." }',
    '  if ($PauseOnFail -and $env:CH_UPDATE_NO_PAUSE -ne "1") { $null = Read-Host "Press Enter to close" }',
    '  exit 1',
    '}',
    '',
  ].join('\n'));
}

// The same for the macOS and Linux helpers.
const STEP_SH = (statusFile) => [
  `STATUS_FILE=${shSingle(statusFile)}`,
  'step() { if [ -n "$STATUS_FILE" ]; then printf "%s\\n" "$1" 2>/dev/null >>"$STATUS_FILE" || true; fi; }',
];
// On a Mac the update window is the app itself, still open, and "open" alone would only bring that one to the front: -n opens
// the new one beside it.
const macOpen = (statusFile) => (statusFile ? 'open -n' : 'open');

export function renderUnixApplySh({
  platform = 'linux',
  verifiedFile,
  installDir,
  launchPath = '',
  pid = 0,
  logFile = '',
  assetKind = 'zip',
  startCmd = '',
  startArgs = [],
  waitTimeoutSec = 25,
  statusFile = '',
} = {}) {
  const P = path.posix;
  const resolvedLaunch = launchPath || (platform === 'darwin' ? installDir : P.join(String(installDir || ''), 'comedy-harness'));
  const startInvocation = startCmd
    ? `nohup ${shSingle(startCmd)}${Array.isArray(startArgs) && startArgs.length ? ' ' + startArgs.map((a) => shSingle(String(a))).join(' ') : ''} >/dev/null 2>&1 </dev/null &`
    : '';

  return toLF([
    '#!/bin/sh',
    '# Comedy Harness release update helper (runs after the app closes).',
    'set -u',
    `PLATFORM=${shSingle(platform)}`,
    `VERIFIED_FILE=${shSingle(verifiedFile)}`,
    `INSTALL_DIR=${shSingle(installDir)}`,
    `LAUNCH_PATH=${shSingle(resolvedLaunch)}`,
    `HAS_START_CMD=${startCmd ? 1 : 0}`,
    `APP_PID=${Math.max(0, Number(pid) || 0)}`,
    `LOG_FILE=${shSingle(logFile || '')}`,
    `ASSET_KIND=${shSingle(assetKind || 'zip')}`,
    `WAIT_TIMEOUT=${Math.max(1, Number(waitTimeoutSec) || 25)}`,
    ...STEP_SH(statusFile),
    '',
    'if [ -n "$LOG_FILE" ]; then',
    '  mkdir -p "$(dirname "$LOG_FILE")" 2>/dev/null || true',
    '  exec >>"$LOG_FILE" 2>&1',
    'fi',
    'log() { printf "[%s] %s\\n" "$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date)" "$1"; }',
    '',
    'wait_closed() {',
    '  [ "$APP_PID" -gt 0 ] 2>/dev/null || return 0',
    '  i=0; nudged=0',
    '  while kill -0 "$APP_PID" 2>/dev/null; do',
    '    if [ "$i" -ge 5 ] && [ "$nudged" -eq 0 ]; then',
    '      nudged=1',
    '      kill -TERM "$APP_PID" 2>/dev/null || true',
    '    fi',
    '    if [ "$i" -ge "$WAIT_TIMEOUT" ]; then',
    '      log "App still running after ${WAIT_TIMEOUT}s; sending SIGKILL..."',
    '      kill -KILL "$APP_PID" 2>/dev/null || true',
    '      k=0',
    '      while kill -0 "$APP_PID" 2>/dev/null && [ "$k" -lt 5 ]; do sleep 1; k=$((k + 1)); done',
    '      break',
    '    fi',
    '    sleep 1',
    '    i=$((i + 1))',
    '  done',
    '}',
    '',
    'launch_app() {',
    ...(startInvocation ? [`  ${startInvocation}`, '  return 0'] : [
      '  if [ "$PLATFORM" = "darwin" ]; then',
      '    case "$LAUNCH_PATH" in',
      `      *.app) [ -d "$LAUNCH_PATH" ] && { ${macOpen(statusFile)} "$LAUNCH_PATH" >/dev/null 2>&1 || open -a "$LAUNCH_PATH" >/dev/null 2>&1; return $?; } ;;`,
      '    esac',
      '  fi',
      '  if [ -e "$LAUNCH_PATH" ]; then',
      '    (ulimit -Sc 0 2>/dev/null || true; ulimit -Hc 0 2>/dev/null || true; nohup "$LAUNCH_PATH" >/dev/null 2>&1 </dev/null &)',
      '    return 0',
      '  fi',
      '  return 1',
    ]),
    '}',
    '',
    'log "Waiting for Comedy Harness to close..."',
    'wait_closed',
    'step unpack',
    'if [ ! -f "$VERIFIED_FILE" ]; then',
    '  log "Verified release file missing: $VERIFIED_FILE"',
    '  step fail',
    '  launch_app && log "Reopened previous version."',
    '  exit 1',
    'fi',
    '',
    'ABS_PARENT=$(cd "$(dirname "$INSTALL_DIR")" 2>/dev/null && pwd) || ABS_PARENT=$(dirname "$INSTALL_DIR")',
    'ABS_DIR="${ABS_PARENT%/}/$(basename "$INSTALL_DIR")"',
    'PARENT_DIR=$(dirname "$ABS_DIR")',
    'BASE_NAME=$(basename "$ABS_DIR")',
    'TAG="$$.$(date +%s 2>/dev/null || echo 0)"',
    'STAGE_DIR="${PARENT_DIR}/.${BASE_NAME}.new-${TAG}"',
    'BAK_DIR="${PARENT_DIR}/.${BASE_NAME}.old-${TAG}"',
    'MNT_DIR="${PARENT_DIR}/.${BASE_NAME}.mnt-${TAG}"',
    '',
    'cleanup_fail() {',
    '  log "$1"',
    '  step fail',
    '  [ -n "${MNT_ATTACHED:-}" ] && hdiutil detach "$MNT_DIR" -quiet 2>/dev/null || true',
    '  rm -rf "$STAGE_DIR" "$MNT_DIR" 2>/dev/null || true',
    '  if [ -e "$BAK_DIR" ] && [ ! -e "$ABS_DIR" ]; then mv "$BAK_DIR" "$ABS_DIR" 2>/dev/null || true; fi',
    '  launch_app && log "Reopened previous version."',
    '  exit 1',
    '}',
    '',
    'if [ "$ASSET_KIND" = "linux-tar" ]; then',
    '  mkdir -p "$STAGE_DIR" || cleanup_fail "Could not create stage folder."',
    '  tar -xzf "$VERIFIED_FILE" -C "$STAGE_DIR" || cleanup_fail "Could not extract release archive."',
    '  TOP_DIR="$STAGE_DIR"',
    '  FIRST=""; COUNT=0',
    '  for e in "$STAGE_DIR"/*; do [ -e "$e" ] || continue; COUNT=$((COUNT + 1)); FIRST="$e"; done',
    '  [ "$COUNT" -eq 1 ] && [ -d "$FIRST" ] && TOP_DIR="$FIRST"',
    '  if [ -f "$TOP_DIR/install.sh" ]; then',
    '    case "$ABS_DIR" in',
    '      */opt/comedy-harness)',
    '        PREFIX_DIR="${ABS_DIR%/opt/comedy-harness}"',
    '        sh "$TOP_DIR/install.sh" --prefix "$PREFIX_DIR" --silent || cleanup_fail "Installer script failed."',
    '        rm -rf "$STAGE_DIR" "$VERIFIED_FILE" 2>/dev/null || true',
    '        log "Update applied. Reopening Comedy Harness..."',
    '        step open',
    '        launch_app',
    '        exit 0 ;;',
    '    esac',
    '  fi',
    '  NEW_ROOT="$TOP_DIR"',
    '  [ -d "$TOP_DIR/app" ] && NEW_ROOT="$TOP_DIR/app"',
    'elif [ "$ASSET_KIND" = "mac-dmg" ]; then',
    '  mkdir -p "$STAGE_DIR" "$MNT_DIR" || cleanup_fail "Could not create mount folders."',
    '  hdiutil attach -nobrowse -readonly -mountpoint "$MNT_DIR" "$VERIFIED_FILE" >/dev/null || cleanup_fail "Could not mount disk image."',
    '  MNT_ATTACHED=1',
    '  APP_SRC=$(find "$MNT_DIR" -maxdepth 2 -name "*.app" -print -quit 2>/dev/null || true)',
    '  [ -n "$APP_SRC" ] || cleanup_fail "No .app bundle found inside disk image."',
    '  ditto "$APP_SRC" "$STAGE_DIR/app.bundle" || cleanup_fail "Could not copy .app from disk image."',
    '  hdiutil detach "$MNT_DIR" -quiet 2>/dev/null || true',
    '  MNT_ATTACHED=""',
    '  rmdir "$MNT_DIR" 2>/dev/null || true',
    '  NEW_ROOT="$STAGE_DIR/app.bundle"',
    'else',
    '  mkdir -p "$STAGE_DIR" || cleanup_fail "Could not create stage folder."',
    '  if [ "$PLATFORM" = "darwin" ]; then',
    '    ditto -x -k "$VERIFIED_FILE" "$STAGE_DIR" || cleanup_fail "Could not unpack release zip."',
    '  elif command -v unzip >/dev/null 2>&1; then',
    '    unzip -q "$VERIFIED_FILE" -d "$STAGE_DIR" || cleanup_fail "Could not unpack release zip."',
    '  elif command -v bsdtar >/dev/null 2>&1; then',
    '    bsdtar -xf "$VERIFIED_FILE" -C "$STAGE_DIR" || cleanup_fail "Could not unpack release zip."',
    '  else',
    '    cleanup_fail "No zip extractor (unzip or bsdtar) was found."',
    '  fi',
    '  NEW_ROOT="$STAGE_DIR"',
    '  FIRST=""; COUNT=0',
    '  for e in "$STAGE_DIR"/*; do [ -e "$e" ] || continue; COUNT=$((COUNT + 1)); FIRST="$e"; done',
    '  [ "$COUNT" -gt 0 ] || cleanup_fail "Extracted release archive is empty."',
    '  [ "$COUNT" -eq 1 ] && [ -d "$FIRST" ] && NEW_ROOT="$FIRST"',
    // macOS: the app itself goes in the app's place, never a folder that holds it (or a zip's __MACOSX beside it).
    '  if [ "$PLATFORM" = "darwin" ] && [ ! -d "$NEW_ROOT/Contents" ]; then',
    '    NEW_ROOT=$(find "$STAGE_DIR" -maxdepth 2 -name "*.app" -prune -print 2>/dev/null | head -n 1)',
    '    [ -n "$NEW_ROOT" ] || cleanup_fail "No .app was found in the release zip."',
    '  fi',
    'fi',
    '',
    'if [ "$PLATFORM" = "linux" ]; then',
    '  [ -f "$NEW_ROOT/comedy-harness" ] && chmod 0755 "$NEW_ROOT/comedy-harness" 2>/dev/null || true',
    '  [ -f "$NEW_ROOT/uninstall.sh" ] && chmod 0755 "$NEW_ROOT/uninstall.sh" 2>/dev/null || true',
    'fi',
    'step place',
    'HAD_OLD=0',
    'if [ -e "$ABS_DIR" ]; then',
    '  HAD_OLD=1',
    '  for keep in uninstall.cmd uninstall.sh; do',
    '    if [ -f "$ABS_DIR/$keep" ] && [ ! -f "$NEW_ROOT/$keep" ]; then',
    '      cp "$ABS_DIR/$keep" "$NEW_ROOT/$keep" 2>/dev/null || true',
    '      [ "$keep" = "uninstall.sh" ] && chmod 0755 "$NEW_ROOT/$keep" 2>/dev/null || true',
    '    fi',
    '  done',
    '  rm -rf "$BAK_DIR" 2>/dev/null || true',
    '  mv "$ABS_DIR" "$BAK_DIR" || cleanup_fail "Could not back up previous version."',
    'fi',
    'if ! mv "$NEW_ROOT" "$ABS_DIR"; then',
    '  [ "$HAD_OLD" -eq 1 ] && [ -e "$BAK_DIR" ] && [ ! -e "$ABS_DIR" ] && mv "$BAK_DIR" "$ABS_DIR" 2>/dev/null || true',
    '  cleanup_fail "Could not move new version into place."',
    'fi',
    'if [ "$HAS_START_CMD" -eq 0 ] && [ ! -e "$LAUNCH_PATH" ]; then',
    '  rm -rf "$ABS_DIR" 2>/dev/null || true',
    '  [ "$HAD_OLD" -eq 1 ] && [ -e "$BAK_DIR" ] && mv "$BAK_DIR" "$ABS_DIR" 2>/dev/null || true',
    '  cleanup_fail "Expected application binary missing after swap."',
    'fi',
    'rm -rf "$STAGE_DIR" "$BAK_DIR" "$VERIFIED_FILE" 2>/dev/null || true', // (the download, about 150 MB, has done its job)
    'log "Update applied. Reopening Comedy Harness..."',
    'step open',
    'launch_app',
    'exit 0',
    '',
  ].join('\n'));
}

export function renderUnixSourceUpdateSh({
  platform = 'linux',
  arch = 'x64',
  sourceDir,
  tag,
  commit,
  appPath = '',
  distAppPath = '',
  pid = 0,
  logFile = '',
  relaunch = true,
  startCmd = '',
  startArgs = [],
  waitTimeoutSec = 25,
  statusFile = '',
} = {}) {
  const target = validateTarget({ tag, commit });
  const P = path.posix;
  const pkgScript = platform === 'darwin' ? 'package:mac' : 'package:linux';
  const defaultDist = platform === 'darwin'
    ? P.join(String(sourceDir || ''), 'dist', `Comedy Harness-darwin-${arch === 'arm64' ? 'arm64' : 'x64'}`, 'Comedy Harness.app')
    : P.join(String(sourceDir || ''), 'dist', 'Comedy Harness-linux-x64', 'comedy-harness');
  const rebuiltPath = distAppPath || defaultDist;
  const startInvocation = startCmd
    ? `nohup ${shSingle(startCmd)}${Array.isArray(startArgs) && startArgs.length ? ' ' + startArgs.map((a) => shSingle(String(a))).join(' ') : ''} >/dev/null 2>&1 </dev/null &`
    : '';

  return toLF([
    '#!/bin/sh',
    '# Comedy Harness Git source update, rebuild, and reopen helper for macOS and Linux.',
    'set -u',
    `PLATFORM=${shSingle(platform)}`,
    `SRC_DIR=${shSingle(sourceDir)}`,
    `TAG=${shSingle(target.tag)}`,
    `COMMIT=${shSingle(target.commit)}`,
    `PKG_SCRIPT=${shSingle(pkgScript)}`,
    `OLD_APP=${shSingle(appPath || '')}`,
    `DIST_APP=${shSingle(rebuiltPath)}`,
    `APP_PID=${Math.max(0, Number(pid) || 0)}`,
    `LOG_FILE=${shSingle(logFile || '')}`,
    `RELAUNCH=${relaunch ? 1 : 0}`,
    `WAIT_TIMEOUT=${Math.max(1, Number(waitTimeoutSec) || 25)}`,
    ...STEP_SH(statusFile),
    '',
    'if [ -n "$LOG_FILE" ]; then',
    '  mkdir -p "$(dirname "$LOG_FILE")" 2>/dev/null || true',
    '  exec >>"$LOG_FILE" 2>&1',
    'fi',
    'log() { printf "[%s] %s\\n" "$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date)" "$1"; }',
    '',
    'wait_closed() {',
    '  [ "$APP_PID" -gt 0 ] 2>/dev/null || return 0',
    '  i=0; nudged=0',
    '  while kill -0 "$APP_PID" 2>/dev/null; do',
    '    if [ "$i" -ge 5 ] && [ "$nudged" -eq 0 ]; then',
    '      nudged=1',
    '      kill -TERM "$APP_PID" 2>/dev/null || true',
    '    fi',
    '    if [ "$i" -ge "$WAIT_TIMEOUT" ]; then',
    '      log "App still running after ${WAIT_TIMEOUT}s; sending SIGKILL..."',
    '      kill -KILL "$APP_PID" 2>/dev/null || true',
    '      k=0',
    '      while kill -0 "$APP_PID" 2>/dev/null && [ "$k" -lt 5 ]; do sleep 1; k=$((k + 1)); done',
    '      break',
    '    fi',
    '    sleep 1',
    '    i=$((i + 1))',
    '  done',
    '}',
    '',
    'open_target() {',
    '  target="$1"',
    '  [ -n "$target" ] && [ -e "$target" ] || return 1',
    '  if [ "$PLATFORM" = "darwin" ]; then',
    '    case "$target" in',
    `      *.app) ${macOpen(statusFile)} "$target" >/dev/null 2>&1 || open -a "$target" >/dev/null 2>&1; return $? ;;`,
    `      */Contents/MacOS/*) bundle="\${target%%/Contents/MacOS/*}"; [ -d "$bundle" ] && { ${macOpen(statusFile)} "$bundle" >/dev/null 2>&1 || open -a "$bundle" >/dev/null 2>&1; return $?; } ;;`,
    '    esac',
    '  fi',
    '  (ulimit -Sc 0 2>/dev/null || true; ulimit -Hc 0 2>/dev/null || true; nohup "$target" >/dev/null 2>&1 </dev/null &)',
    '  return 0',
    '}',
    '',
    'reopen_old() {',
    '  [ "$RELAUNCH" -eq 1 ] || return 0',
    ...(startInvocation ? [`  ${startInvocation}`, '  log "Reopened previous Comedy Harness app."', '  return 0'] : [
      '  if open_target "$OLD_APP" || open_target "$DIST_APP"; then',
      '    log "Reopened previous Comedy Harness app."',
      '  fi',
    ]),
    '}',
    '',
    'fail() {',
    '  log "Update failed: $1"',
    '  step fail',
    '  reopen_old',
    '  exit 1',
    '}',
    '',
    'log "Waiting for Comedy Harness to close..."',
    'wait_closed',
    'cd "$SRC_DIR" || fail "Source folder not found: $SRC_DIR"',
    'BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "")',
    '[ "$BRANCH" = "main" ] || fail "Source folder is on branch $BRANCH, not main."',
    'git diff --quiet HEAD -- package-lock.json 2>/dev/null || git checkout HEAD -- package-lock.json || true',
    'step get',
    'log "Fetching release $TAG ($COMMIT)..."',
    'git fetch origin "refs/tags/$TAG" && git merge --ff-only "$COMMIT" || fail "Git update failed."',
    'step packages',
    'log "Installing packages..."',
    'npm install --no-fund --no-audit || fail "npm install failed."',
    'export CH_UPDATE_TAG="$TAG"',
    'export CH_UPDATE_COMMIT="$COMMIT"',
    'step build',
    'log "Rebuilding desktop app ($PKG_SCRIPT)..."',
    'npm run "$PKG_SCRIPT" || fail "Package build failed."',
    // The copy the setup put in the Applications folder or the app menu gets the new build too (update.bat does the same).
    '[ ! -f scripts/installer/installed.mjs ] || node scripts/installer/installed.mjs || true',
    'log "Update and rebuild succeeded."',
    'unset CH_UPDATE_TAG CH_UPDATE_COMMIT',
    'step open',
    'if [ "$RELAUNCH" -eq 1 ]; then',
    '  if open_target "$DIST_APP"; then',
    '    log "Reopened rebuilt Comedy Harness app."',
    // (started from source with Electron: its own command line; otherwise the app it was)
    ...(startInvocation ? ['  else', `    ${startInvocation}`] : ['  elif open_target "$OLD_APP"; then']),
    '    log "Reopened Comedy Harness."',
    '  fi',
    'fi',
    'exit 0',
    '',
  ].join('\n'));
}

export function launchReleaseApplyHelper({
  platform = process.platform,
  dataDir,
  tag = 'latest',
  verifiedFile,
  installDir,
  launchPath = '',
  pid = 0,
  assetKind = 'zip',
  startCmd = '',
  startArgs = [],
  waitTimeoutSec = 25,
  pauseOnFail = true,
  // No window at all (the checks set COMEDY_UPDATE_WINDOW=hidden).
  hidden = process.env.COMEDY_UPDATE_WINDOW === 'hidden',
  // The update window (lib/updatewindow.js) shows the steps written here, and the helper has no window of its own. Without
  // it the helper shows its steps in a console. logFile: the log that window opens.
  statusFile = '',
  logFile: windowLog = '',
  spawnImpl = spawn,
} = {}) {
  if (!dataDir) throw new Error('dataDir is required.');
  const safeTag = String(tag || 'latest').replace(/[^A-Za-z0-9._-]/g, '_');
  const scriptDir = path.join(dataDir, 'updates', safeTag);
  fs.mkdirSync(scriptDir, { recursive: true });
  const stamp = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const logFile = windowLog || path.join(scriptDir, `apply-update-${stamp}.log`);

  if (platform === 'win32') {
    const ps1Name = `apply-update-${stamp}.ps1`;
    const cmdName = `apply-update-${stamp}.cmd`;
    const ps1File = path.join(scriptDir, ps1Name);
    const cmdFile = path.join(scriptDir, cmdName);
    const ps1Text = renderWindowsApplyPs1({
      verifiedFile, installDir, launchPath, pid, logFile, assetKind, startCmd, startArgs, waitTimeoutSec, pauseOnFail: pauseOnFail && !hidden && !statusFile, hidden, statusFile,
    });
    const cmdText = renderWindowsApplyCmd({ ps1Name });
    // UTF-8 BOM lets Windows PowerShell 5.1 decode accented user paths accurately.
    fs.writeFileSync(ps1File, `\uFEFF${ps1Text}`, 'utf8');
    fs.writeFileSync(cmdFile, cmdText, 'ascii');
    // Hidden: the same script in this process's hidden console (start /b). Its cmd is a grandchild, which leaves
    // Node's job object, so it still outlives this process like the detached window does.
    const child = hidden || statusFile
      ? spawnImpl('cmd.exe', ['/d', '/c', `start "Comedy Harness - Update" /b cmd /c .\\${cmdName}`], {
        cwd: scriptDir,
        stdio: 'ignore',
        windowsHide: true,
        windowsVerbatimArguments: true,
      })
      : spawnImpl('cmd.exe', ['/d', '/c', `start "Comedy Harness - Update" cmd /c .\\${cmdName}`], {
        cwd: scriptDir,
        detached: true,
        stdio: 'ignore',
        windowsVerbatimArguments: true,
      });
    child.unref?.();
    return { scriptFile: cmdFile, ps1File, logFile };
  }

  const scriptFile = path.join(scriptDir, `apply-update-${stamp}.sh`);
  const shText = renderUnixApplySh({
    platform, verifiedFile, installDir, launchPath, pid, logFile, assetKind, startCmd, startArgs, waitTimeoutSec, statusFile,
  });
  fs.writeFileSync(scriptFile, shText, { encoding: 'utf8', mode: 0o700 });
  const child = spawnImpl('sh', [scriptFile], { cwd: scriptDir, detached: true, stdio: 'ignore' });
  child.unref?.();
  return { scriptFile, logFile };
}

export function launchUnixSourceUpdate({
  platform = process.platform,
  arch = process.arch,
  sourceDir,
  dataDir = '',
  tag,
  commit,
  appPath = '',
  distAppPath = '',
  pid = 0,
  relaunch = true,
  startCmd = '',
  startArgs = [],
  waitTimeoutSec = 25,
  statusFile = '',
  logFile: windowLog = '',
  spawnImpl = spawn,
} = {}) {
  const baseData = dataDir || path.join(sourceDir, 'data');
  const updatesDir = path.join(baseData, 'updates');
  const logsDir = path.join(baseData, 'logs');
  fs.mkdirSync(updatesDir, { recursive: true });
  fs.mkdirSync(logsDir, { recursive: true });
  const stamp = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const scriptFile = path.join(updatesDir, `self-update-${stamp}.sh`);
  const logFile = windowLog || path.join(logsDir, `self-update-${stamp}.log`);
  const shText = renderUnixSourceUpdateSh({
    platform, arch, sourceDir, tag, commit, appPath, distAppPath, pid, logFile, relaunch, startCmd, startArgs, waitTimeoutSec, statusFile,
  });
  fs.writeFileSync(scriptFile, shText, { encoding: 'utf8', mode: 0o700 });
  const child = spawnImpl('sh', [scriptFile], { cwd: sourceDir, detached: true, stdio: 'ignore' });
  child.unref?.();
  return { scriptFile, logFile };
}
