// Builds the per-user Windows setup ("Comedy Harness Setup <version>.exe"): a small program with the app's icon and
// version, written in C# and compiled with the C# compiler that comes with Windows (.NET Framework 4), followed by the
// packaged app as one zip. Opened, it unpacks the app into a temporary folder behind a small window with the app's
// icon and starts the setup window from there (electron/setupmode.js), which puts the app in its folder itself
// (lib/setup/place.js). No script runs, no administrator prompt (asInvoker), no external tools and no downloads.
// Takes an already-packaged folder (never runs electron-packager).
//
// Up to 1.0.23 the setup was an IExpress package that ran install.cmd and install.ps1, so the file had IExpress's icon
// and a PowerShell script did the work. Those scripts' templates (renderSed, renderInstallCmd, renderInstallPs1,
// renderUninstallCmd, below) are no longer built into the setup.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT, PRODUCT_NAME, PUBLISHER, HOMEPAGE,
  toCRLF, cleanVersion, resolveVersion, parseInstallerArgs, formatBytes,
} from './common.mjs';
import { APP_FILES, unknownFiles } from '../../lib/setup/appfiles.js';

export const EXE_NAME = 'Comedy Harness.exe';
export const DEFAULT_WIN_APP_DIR = path.join(REPO_ROOT, 'dist', 'Comedy Harness-win32-x64');

export function setupFilename(version) {
  return `${PRODUCT_NAME} Setup ${cleanVersion(version)}.exe`;
}

export function sanitizeDisplayName(name) {
  const s = String(name || '').replace(/[^A-Za-z0-9 ._-]/g, '').replace(/\s+/g, ' ').trim();
  return s || PRODUCT_NAME;
}

export function renderSed({ stageDir, outPath, version, appName = PRODUCT_NAME }) {
  const safeName = sanitizeDisplayName(appName);
  const absStage = path.resolve(stageDir).replace(/\//g, '\\').replace(/\\+$/, '') + '\\';
  const absOut = path.resolve(outPath).replace(/\//g, '\\');
  return toCRLF([
    '[Version]',
    'Class=IEXPRESS',
    'SEDVersion=3',
    '[Options]',
    'PackagePurpose=InstallApp',
    'ShowInstallProgramWindow=1', // hidden: the setup window shows instead (install.ps1)
    'HideExtractAnimation=0',
    'UseLongFileName=1',
    'InsideCompressed=0',
    'Compress=0',
    'CAB_FixedSize=0',
    'CAB_ResvCodeSigning=0',
    'RebootMode=N',
    'InstallPrompt=%InstallPrompt%',
    'DisplayLicense=%DisplayLicense%',
    'FinishMessage=%FinishMessage%',
    'TargetName=%TargetName%',
    'FriendlyName=%FriendlyName%',
    'AppLaunched=%AppLaunched%',
    'PostInstallCmd=%PostInstallCmd%',
    'AdminQuietInstCmd=%AdminQuietInstCmd%',
    'UserQuietInstCmd=%UserQuietInstCmd%',
    'SourceFiles=SourceFiles',
    '[Strings]',
    'InstallPrompt=',
    'DisplayLicense=',
    'FinishMessage=',
    `TargetName=${absOut}`,
    `FriendlyName=${safeName} ${cleanVersion(version)} Setup`,
    'AppLaunched=cmd /c .\\install.cmd',
    'PostInstallCmd=<None>',
    'AdminQuietInstCmd=cmd /c .\\install.cmd /S',
    'UserQuietInstCmd=cmd /c .\\install.cmd /S',
    'FILE0="app.zip"',
    'FILE1="install.cmd"',
    'FILE2="install.ps1"',
    '[SourceFiles]',
    `SourceFiles0=${absStage}`,
    '[SourceFiles0]',
    '%FILE0%=',
    '%FILE1%=',
    '%FILE2%=',
    '',
  ].join('\n'));
}

export function renderInstallCmd({ appName = PRODUCT_NAME } = {}) {
  const safeName = sanitizeDisplayName(appName);
  return toCRLF([
    '@echo off',
    'setlocal',
    `title ${safeName} Setup`,
    'set "CH_STAGE=%~dp0"',
    'set "PS=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
    'if not exist "%PS%" set "PS=powershell.exe"',
    '"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -- %*',
    'exit /b %errorlevel%',
    '',
  ].join('\n'));
}

// Self-contained per-user uninstaller written into the install folder.
// On launch it copies itself to %TEMP%, releases the install folder handle, runs its embedded PowerShell
// uninstall routine, deletes the install folder, and removes its own %TEMP% copy on exit.
export function renderUninstallCmd({
  appName = PRODUCT_NAME,
  exeName = EXE_NAME,
  useShortcuts = true,
  useRegistry = true,
} = {}) {
  const safeName = sanitizeDisplayName(appName);
  const safeExe = sanitizeDisplayName(exeName).replace(/ \.exe$/i, '.exe');
  const regKey = `HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${safeName}`;
  const psBody = renderUninstallPsBody();
  return toCRLF([
    '@echo off',
    'setlocal',
    `title Uninstall ${safeName}`,
    `set "CH_APP_NAME=${safeName}"`,
    `set "CH_EXE_NAME=${safeExe}"`,
    `set "CH_USE_SHORTCUTS=${useShortcuts ? '1' : '0'}"`,
    `set "CH_USE_REGISTRY=${useRegistry ? '1' : '0'}"`,
    `set "CH_REG_KEY=${regKey}"`,
    'if defined CH_UNINSTALL_TEMP goto :run_temp',
    'set "CH_INSTALL_DIR=%~dp0"',
    'set "CH_UNINSTALL_TEMP=%TEMP%\\comedy-harness-uninstall-%RANDOM%-%RANDOM%.cmd"',
    'copy /y "%~f0" "%CH_UNINSTALL_TEMP%" >nul',
    'if errorlevel 1 (',
    '  echo Could not copy the uninstaller to %TEMP%.',
    '  exit /b 1',
    ')',
    'cd /d "%TEMP%"',
    '"%CH_UNINSTALL_TEMP%" %*',
    ':run_temp',
    'set "CH_UNINSTALL_SILENT=0"',
    'set "CH_UNINSTALL_HELP=0"',
    'for %%A in (%*) do (',
    '  if /i "%%~A"=="/S" set "CH_UNINSTALL_SILENT=1"',
    '  if /i "%%~A"=="/SILENT" set "CH_UNINSTALL_SILENT=1"',
    '  if /i "%%~A"=="/Q" set "CH_UNINSTALL_SILENT=1"',
    '  if /i "%%~A"=="--silent" set "CH_UNINSTALL_SILENT=1"',
    '  if /i "%%~A"=="/?" set "CH_UNINSTALL_HELP=1"',
    '  if /i "%%~A"=="/HELP" set "CH_UNINSTALL_HELP=1"',
    '  if /i "%%~A"=="--help" set "CH_UNINSTALL_HELP=1"',
    ')',
    'set "PS=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"',
    'if not exist "%PS%" set "PS=powershell.exe"',
    'set "CH_SELF=%~f0"',
    '"%PS%" -NoProfile -ExecutionPolicy Bypass -Command "$lines = Get-Content -LiteralPath $env:CH_SELF; $i = [Array]::IndexOf($lines, \':__PS_UNINSTALL__\'); if ($i -lt 0) { exit 1 }; & ([scriptblock]::Create(($lines[($i + 1)..($lines.Length - 1)] -join [Environment]::NewLine)))"',
    'set "CH_RC=%errorlevel%"',
    '(goto) 2>nul & del /f /q "%~f0" >nul 2>&1 & exit /b %CH_RC%',
    ':__PS_UNINSTALL__',
    psBody,
    '',
  ].join('\n'));
}

export function renderUninstallPsBody() {
  return [
    '$ErrorActionPreference = "Stop"',
    'if ($env:CH_UNINSTALL_HELP -eq "1") {',
    '  Write-Host "Usage: uninstall.cmd [/S]"',
    '  Write-Host "  /S    Uninstall silently (keeps chats and settings; fails if the app is running)."',
    '  exit 0',
    '}',
    '$silent = ($env:CH_UNINSTALL_SILENT -eq "1")',
    '$appName = if ($env:CH_APP_NAME) { $env:CH_APP_NAME } else { "Comedy Harness" }',
    '$installDir = [string]$env:CH_INSTALL_DIR',
    'if (-not $installDir) { [Console]::Error.WriteLine("Install folder is unknown."); exit 1 }',
    '$installDir = [System.IO.Path]::GetFullPath($installDir).TrimEnd("\\")',
    '$rootPath = [System.IO.Path]::GetPathRoot($installDir).TrimEnd("\\")',
    '$blocked = @($rootPath, $env:SystemRoot, $env:USERPROFILE, $env:LOCALAPPDATA, $env:APPDATA, (Join-Path $env:LOCALAPPDATA "Programs"), $env:ProgramFiles, ${env:ProgramFiles(x86)}) | Where-Object { $_ } | ForEach-Object { [System.IO.Path]::GetFullPath($_).TrimEnd("\\") }',
    'if ($blocked -contains $installDir) { [Console]::Error.WriteLine("Refusing to remove protected folder: $installDir"); exit 1 }',
    '',
    'function Get-RunningInDir([string]$dir) {',
    '  if (-not (Test-Path -LiteralPath $dir)) { return @() }',
    '  $prefix = [System.IO.Path]::GetFullPath($dir).TrimEnd("\\") + "\\"',
    '  $hits = @()',
    '  foreach ($p in (Get-Process -ErrorAction SilentlyContinue)) {',
    '    $exe = $null',
    '    try { $exe = $p.Path } catch { $exe = $null }',
    '    if ($exe) {',
    '      try {',
    '        $full = [System.IO.Path]::GetFullPath($exe)',
    '        if ($full.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) { $hits += $p }',
    '      } catch {}',
    '    }',
    '  }',
    '  return $hits',
    '}',
    '',
    'if (-not $silent) {',
    '  Write-Host "=============================================="',
    '  Write-Host "  Uninstall $appName"',
    '  Write-Host "=============================================="',
    '  Write-Host "Folder: $installDir"',
    '  $confirm = Read-Host "Uninstall $appName? [Y/n]"',
    '  if ($confirm -and $confirm.Trim() -notmatch "^(y|yes)$") {',
    '    Write-Host "Uninstall cancelled."',
    '    exit 0',
    '  }',
    '}',
    '',
    'while ($true) {',
    '  $running = @(Get-RunningInDir $installDir)',
    '  if ($running.Count -eq 0) { break }',
    '  if ($silent) {',
    '    [Console]::Error.WriteLine("$appName is currently running from ""$installDir"". Close it first, then run uninstall again.")',
    '    exit 2',
    '  }',
    '  Write-Host "$appName is currently running from ""$installDir""."',
    '  $ans = Read-Host "Close it now? [Y]es (close it), [R]etry (after closing it), [C]ancel"',
    '  if ($ans -match "^(y|yes)$") {',
    '    foreach ($p in $running) { try { $null = $p.CloseMainWindow() } catch {} }',
    '    $deadline = (Get-Date).AddSeconds(5)',
    '    while ((Get-Date) -lt $deadline) {',
    '      if (@(Get-RunningInDir $installDir).Count -eq 0) { break }',
    '      Start-Sleep -Milliseconds 250',
    '    }',
    '    foreach ($p in @(Get-RunningInDir $installDir)) {',
    '      try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}',
    '    }',
    '    $waitEnd = (Get-Date).AddSeconds(2)',
    '    while ((Get-Date) -lt $waitEnd -and @(Get-RunningInDir $installDir).Count -gt 0) { Start-Sleep -Milliseconds 200 }',
    '  } elseif ($ans -match "^(r|retry)$") {',
    '    continue',
    '  } else {',
    '    Write-Host "Uninstall cancelled."',
    '    exit 1',
    '  }',
    '}',
    '',
    'if ($env:CH_USE_SHORTCUTS -eq "1") {',
    '  foreach ($dir in @([Environment]::GetFolderPath("Programs"), [Environment]::GetFolderPath("Desktop"))) {',
    '    if ($dir) {',
    '      $lnk = Join-Path $dir "$appName.lnk"',
    '      if (Test-Path -LiteralPath $lnk) { Remove-Item -LiteralPath $lnk -Force -ErrorAction SilentlyContinue }',
    '    }',
    '  }',
    '}',
    '',
    'if ($env:CH_USE_REGISTRY -eq "1" -and $env:CH_REG_KEY) {',
    '  if (Test-Path -LiteralPath $env:CH_REG_KEY) {',
    '    Remove-Item -LiteralPath $env:CH_REG_KEY -Recurse -Force -ErrorAction SilentlyContinue',
    '  }',
    '}',
    '',
    'if (Test-Path -LiteralPath $installDir) {',
    '  $removed = $false',
    '  for ($try = 0; $try -lt 6; $try++) {',
    '    try {',
    '      Remove-Item -LiteralPath $installDir -Recurse -Force -ErrorAction Stop',
    '      $removed = $true',
    '      break',
    '    } catch {',
    '      Start-Sleep -Milliseconds 350',
    '    }',
    '  }',
    '  if (-not $removed -and (Test-Path -LiteralPath $installDir)) {',
    '    [Console]::Error.WriteLine("Could not remove ""$installDir"". Close any program using files in that folder and try again.")',
    '    exit 1',
    '  }',
    '}',
    '',
    '$dataDir = Join-Path $env:APPDATA "Comedy Harness"',
    'if (-not $silent -and (Test-Path -LiteralPath $dataDir)) {',
    '  Write-Host ""',
    '  Write-Host "Your chats and settings are in: $dataDir"',
    '  $delData = Read-Host "Delete your chats and settings too? Type YES to delete, or press Enter to keep"',
    '  if ($delData -and $delData.Trim().Equals("YES", [System.StringComparison]::OrdinalIgnoreCase)) {',
    '    Remove-Item -LiteralPath $dataDir -Recurse -Force -ErrorAction SilentlyContinue',
    '    Write-Host "Chats and settings deleted."',
    '  } else {',
    '    Write-Host "Chats and settings kept in $dataDir."',
    '  }',
    '}',
    '',
    'Write-Host "$appName was uninstalled."',
    'if (-not $silent) { $null = Read-Host "Press Enter to close" }',
    'exit 0',
  ].join('\n');
}

export function renderInstallPs1({
  version,
  appName = PRODUCT_NAME,
  publisher = PUBLISHER,
  exeName = EXE_NAME,
  homepage = HOMEPAGE,
} = {}) {
  const safeName = sanitizeDisplayName(appName);
  const safePub = sanitizeDisplayName(publisher);
  const safeExe = sanitizeDisplayName(exeName).replace(/ \.exe$/i, '.exe');
  const safeVer = cleanVersion(version);
  const psSingle = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const uninstallBodyB64 = Buffer.from(toCRLF(renderUninstallPsBody()), 'ascii').toString('base64');

  return toCRLF([
    '# Comedy Harness per-user Windows installer (no administrator rights needed).',
    '$ErrorActionPreference = "Stop"',
    `\$DefaultAppName = ${psSingle(safeName)}`,
    `\$Version = ${psSingle(safeVer)}`,
    `\$Publisher = ${psSingle(safePub)}`,
    `\$ExeName = ${psSingle(safeExe)}`,
    // The names of the app's own files (lib/setup/appfiles.js): a folder with anything else in it is not replaced.
    `\$AppFiles = @(${[safeExe, ...APP_FILES].map(psSingle).join(', ')})`,
    `\$Homepage = ${psSingle(homepage)}`,
    `\$UninstallBodyB64 = ${psSingle(uninstallBodyB64)}`,
    '',
    'function Show-Usage {',
    '  Write-Host "$DefaultAppName $Version Setup"',
    '  Write-Host ""',
    '  Write-Host "Flags (pass via IExpress /Q /C:""cmd /c .\\install.cmd ..."" or directly to install.cmd):"',
    '  Write-Host "  /S                  Silent install (no prompts; fails if app is running in target folder)"',
    '  Write-Host "  /D=<folder>         Install folder (default: %LOCALAPPDATA%\\Programs\\<name>)"',
    '  Write-Host "  /NAME=<name>        Shortcut and Apps & Features display/key name (default: Comedy Harness)"',
    '  Write-Host "  /DESKTOP            Create a Desktop shortcut"',
    '  Write-Host "  /NODESKTOP          Do not create a Desktop shortcut"',
    '  Write-Host "  /NOSHORTCUTS        Skip Start Menu and Desktop shortcuts"',
    '  Write-Host "  /NOREGISTRY         Skip the Apps & Features registry entry"',
    '  Write-Host "  /?                  Show this help"',
    '}',
    '',
    '# Reassemble tokens so single-quoted arguments (for IExpress /C:"...") and unquoted multi-word /D= or /NAME= values work.',
    '$raw = @($args)',
    'if ($raw.Count -gt 0 -and $raw[0] -eq "--") {',
    '  if ($raw.Count -gt 1) { $raw = @($raw[1..($raw.Count - 1)]) } else { $raw = @() }',
    '}',
    '$tokens = @()',
    '$buf = $null',
    'foreach ($piece in $raw) {',
    '  $t = [string]$piece',
    '  if ($null -ne $buf) {',
    '    $buf = "$buf $t"',
    '    if ($t.EndsWith("\x27")) {',
    '      $tokens += $buf',
    '      $buf = $null',
    '    }',
    '    continue',
    '  }',
    '  if (($t.StartsWith("\x27") -and -not $t.EndsWith("\x27")) -or ($t -match "^/[A-Za-z]+=\x27" -and -not $t.EndsWith("\x27"))) {',
    '    $buf = $t',
    '    continue',
    '  }',
    '  $tokens += $t',
    '}',
    'if ($null -ne $buf) { $tokens += $buf }',
    '',
    '$silent = ($env:COMEDY_INSTALL_SILENT -eq "1")',
    '$targetDir = if ($env:COMEDY_INSTALL_DIR) { $env:COMEDY_INSTALL_DIR } else { "" }',
    '$appName = if ($env:COMEDY_INSTALL_NAME) { $env:COMEDY_INSTALL_NAME } else { "" }',
    '$desktop = $null',
    'if ($env:COMEDY_INSTALL_DESKTOP -eq "1") { $desktop = $true } elseif ($env:COMEDY_INSTALL_DESKTOP -eq "0") { $desktop = $false }',
    '$noShortcuts = ($env:COMEDY_INSTALL_NOSHORTCUTS -eq "1")',
    '$noRegistry = ($env:COMEDY_INSTALL_NOREGISTRY -eq "1")',
    '',
    'function Strip-Quotes([string]$s) {',
    '  $v = $s.Trim()',
    '  if (($v.StartsWith("\x27") -and $v.EndsWith("\x27")) -or ($v.StartsWith(\'"\') -and $v.EndsWith(\'"\'))) {',
    '    if ($v.Length -ge 2) { $v = $v.Substring(1, $v.Length - 2) }',
    '  }',
    '  return $v',
    '}',
    '',
    '$lastKey = ""',
    'foreach ($tok in $tokens) {',
    '  $a = Strip-Quotes $tok',
    '  if ($a -ieq "/S" -or $a -ieq "/SILENT" -or $a -ieq "/Q" -or $a -ieq "--silent") { $silent = $true; $lastKey = "" }',
    '  elseif ($a -ieq "/DESKTOP") { $desktop = $true; $lastKey = "" }',
    '  elseif ($a -ieq "/NODESKTOP") { $desktop = $false; $lastKey = "" }',
    '  elseif ($a -ieq "/NOSHORTCUTS") { $noShortcuts = $true; $lastKey = "" }',
    '  elseif ($a -ieq "/NOREGISTRY") { $noRegistry = $true; $lastKey = "" }',
    '  elseif ($a -ieq "/?" -or $a -ieq "/HELP" -or $a -ieq "--help" -or $a -ieq "-h") { Show-Usage; exit 0 }',
    '  elseif ($a -match "^/(D|DIR)=(.*)$") { $targetDir = Strip-Quotes $Matches[2]; $lastKey = "D" }',
    '  elseif ($a -match "^/NAME=(.*)$") { $appName = Strip-Quotes $Matches[1]; $lastKey = "NAME" }',
    '  elseif (-not $a.StartsWith("/") -and $lastKey -eq "D") { $targetDir = "$targetDir $a" }',
    '  elseif (-not $a.StartsWith("/") -and $lastKey -eq "NAME") { $appName = "$appName $a" }',
    '  else { [Console]::Error.WriteLine("Unknown setup option: $a"); exit 1 }',
    '}',
    '',
    '$appName = ($appName -replace "[^A-Za-z0-9 ._-]", "" -replace "\\s+", " ").Trim()',
    'if (-not $appName) { $appName = $DefaultAppName }',
    'if (-not $targetDir) { $targetDir = Join-Path (Join-Path $env:LOCALAPPDATA "Programs") $appName }',
    '',
    '# A folder the install may take over (it replaces it whole): none yet, an empty one, or one with nothing but the app.',
    'function Test-FreeTarget([string]$p) {',
    '  if (-not (Test-Path -LiteralPath $p)) { return $true }',
    '  if (-not (Test-Path -LiteralPath $p -PathType Container)) { return $false }',
    '  $items = @(Get-ChildItem -LiteralPath $p -Force)',
    '  if ($items.Count -eq 0) { return $true }',
    '  if (-not (Test-Path -LiteralPath (Join-Path $p $ExeName))) { return $false }',
    '  return (@($items | Where-Object { $AppFiles -notcontains $_.Name }).Count -eq 0)',
    '}',
    'function Assert-SafeTarget([string]$dir) {',
    '  $full = [System.IO.Path]::GetFullPath($dir).TrimEnd("\\")',
    '  $rootPath = [System.IO.Path]::GetPathRoot($full).TrimEnd("\\")',
    '  $blocked = @($rootPath, $env:SystemRoot, $env:USERPROFILE, $env:LOCALAPPDATA, $env:APPDATA, (Join-Path $env:LOCALAPPDATA "Programs"), $env:ProgramFiles, ${env:ProgramFiles(x86)}) | Where-Object { $_ } | ForEach-Object { [System.IO.Path]::GetFullPath($_).TrimEnd("\\") }',
    '  if ($blocked -contains $full) { throw "Refusing to install directly into protected folder: $full" }',
    '  # Its folder is replaced on install: only an empty one or one that holds nothing but the app (an older install). One',
    '  # that holds anything else (a folder of yours picked by mistake, or one a portable copy was unpacked into) gets a',
    '  # folder of its own for the app inside.',
    '  if ((Test-Path -LiteralPath $full) -and @(Get-ChildItem -LiteralPath $full -Force).Count -gt 0 -and -not (Test-Path -LiteralPath (Join-Path $full $ExeName))) { $full = Join-Path $full $DefaultAppName }',
    '  elseif ((Test-Path -LiteralPath $full) -and @(Get-ChildItem -LiteralPath $full -Force | Where-Object { $AppFiles -notcontains $_.Name }).Count -gt 0) { $full = Join-Path $full $DefaultAppName }',
    '  # That folder can be one of yours too (Documents\\Comedy Harness is where the AI puts its files): then the next free',
    '  # name, Comedy Harness (2) and so on, as the setup window picks (installTarget in lib/setup/index.js).',
    '  $base = $full; $n = 2',
    '  while (-not (Test-FreeTarget $full)) { if ($n -gt 999) { throw "No free folder for the app in $base" }; $full = "$base ($n)"; $n++ }',
    '  return $full',
    '}',
    '',
    "# The setup window (electron/setupmode.js): the app, unpacked into a temporary folder, shows the language, the folder,",
    "# the checklist (Ollama, Obsidian, Git, GitHub CLI), the progress and the guides, and runs this script again with /S",
    "# to put the files in place. This console stays hidden (setup.sed); if the window can't open, a visible one takes over.",
    "if (-not $silent -and $env:CH_SETUP_CONSOLE -ne \"1\") {",
    "  $stage0 = if ($env:CH_STAGE) { $env:CH_STAGE } else { $PSScriptRoot }",
    "  $zip0 = Join-Path $stage0 \"app.zip\"",
    "  $setupFile = \"\"",
    "  try {",
    "    $id = $PID",
    "    for ($n = 0; $n -lt 8 -and $id; $n++) {",
    "      $proc = Get-CimInstance Win32_Process -Filter \"ProcessId=$id\"",
    "      if (-not $proc) { break }",
    "      $exe0 = [string]$proc.ExecutablePath",
    "      if ($exe0 -and (Split-Path $exe0 -Leaf) -like \"*Setup*.exe\") { $setupFile = $exe0; break }",
    "      $id = $proc.ParentProcessId",
    "    }",
    "  } catch { <# not found: the uninstaller then leaves the setup file where it is #> }",
    "  $gui = Join-Path ([System.IO.Path]::GetTempPath()) (\"comedy-setup-\" + [guid]::NewGuid().ToString(\"N\").Substring(0, 8))",
    "  $splash = $null",
    "  try {",
    "    Add-Type -AssemblyName System.Windows.Forms, System.Drawing",
    "    $splash = New-Object System.Windows.Forms.Form",
    "    $splash.FormBorderStyle = \"None\"; $splash.StartPosition = \"CenterScreen\"; $splash.Size = New-Object System.Drawing.Size(380, 110)",
    "    $splash.BackColor = [System.Drawing.Color]::FromArgb(31, 31, 31); $splash.ShowInTaskbar = $true; $splash.Text = $DefaultAppName",
    "    $name = New-Object System.Windows.Forms.Label",
    "    $name.Text = $DefaultAppName; $name.ForeColor = [System.Drawing.Color]::FromArgb(226, 226, 226); $name.Font = New-Object System.Drawing.Font(\"Segoe UI Semibold\", 13)",
    "    $name.AutoSize = $true; $name.Location = New-Object System.Drawing.Point(24, 24)",
    "    $bar = New-Object System.Windows.Forms.ProgressBar",
    "    $bar.Style = \"Marquee\"; $bar.MarqueeAnimationSpeed = 25; $bar.Location = New-Object System.Drawing.Point(24, 66); $bar.Size = New-Object System.Drawing.Size(332, 8)",
    "    $splash.Controls.Add($name); $splash.Controls.Add($bar)",
    "    $splash.Show(); [System.Windows.Forms.Application]::DoEvents()",
    "  } catch { $splash = $null }",
    "  try {",
    "    $job = [PowerShell]::Create().AddScript({ param($z, $d) Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory($z, $d) }).AddArgument($zip0).AddArgument($gui)",
    "    $h = $job.BeginInvoke()",
    "    while (-not $h.IsCompleted) { if ($splash) { [System.Windows.Forms.Application]::DoEvents() }; Start-Sleep -Milliseconds 40 }",
    "    $job.EndInvoke($h); $job.Dispose()",
    "    $guiExe = Join-Path $gui $ExeName",
    "    if (-not (Test-Path -LiteralPath $guiExe)) { throw \"$ExeName is missing from app.zip\" }",
    "    $env:CH_SETUP_PS1 = $PSCommandPath; $env:CH_SETUP_ZIP = $zip0; $env:CH_SETUP_FILE = $setupFile",
    "    $p = Start-Process -FilePath $guiExe -ArgumentList \"--setup\" -PassThru",
    "    if ($splash) { Start-Sleep -Milliseconds 1500; $splash.Close() }",
    "    $p.WaitForExit()",
    "    $code = $p.ExitCode",
    "    for ($t = 0; $t -lt 30 -and (Test-Path -LiteralPath $gui); $t++) { Remove-Item -LiteralPath $gui -Recurse -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 500 }",
    "    exit $code",
    "  } catch {",
    "    if ($splash) { try { $splash.Close() } catch {} }",
    "    Remove-Item -LiteralPath $gui -Recurse -Force -ErrorAction SilentlyContinue",
    "    $env:CH_SETUP_CONSOLE = \"1\"",
    "    $c = Start-Process -FilePath \"cmd.exe\" -ArgumentList \"/d /c \"\"$(Join-Path $PSScriptRoot 'install.cmd')\"\"\" -PassThru -Wait",
    "    exit $c.ExitCode",
    "  }",
    "}",
    'if (-not $silent) {',
    '  Write-Host "=============================================="',
    '  Write-Host "  $appName $Version Setup"',
    '  Write-Host "=============================================="',
    '  Write-Host ""',
    '  Write-Host "Per-user install (no administrator rights needed)."',
    '  $picked = Read-Host "Install folder [$targetDir]"',
    '  if ($picked -and $picked.Trim()) { $targetDir = $picked.Trim() }',
    '  if (-not $noShortcuts -and $null -eq $desktop) {',
    '    $askDesk = Read-Host "Create a Desktop shortcut? [y/N]"',
    '    $desktop = ($askDesk -match "^(y|yes)$")',
    '  }',
    '}',
    '$targetDir = Assert-SafeTarget $targetDir',
    '',
    'function Get-RunningInDir([string]$dir) {',
    '  if (-not (Test-Path -LiteralPath $dir)) { return @() }',
    '  $prefix = [System.IO.Path]::GetFullPath($dir).TrimEnd("\\") + "\\"',
    '  $hits = @()',
    '  foreach ($p in (Get-Process -ErrorAction SilentlyContinue)) {',
    '    $exe = $null',
    '    try { $exe = $p.Path } catch { $exe = $null }',
    '    if ($exe) {',
    '      try {',
    '        $full = [System.IO.Path]::GetFullPath($exe)',
    '        if ($full.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) { $hits += $p }',
    '      } catch {}',
    '    }',
    '  }',
    '  return $hits',
    '}',
    '',
    'while ($true) {',
    '  $running = @(Get-RunningInDir $targetDir)',
    '  if ($running.Count -eq 0) { break }',
    '  if ($silent) {',
    '    [Console]::Error.WriteLine("$appName is currently running from ""$targetDir"". Close it first, then run setup again.")',
    '    exit 2',
    '  }',
    '  Write-Host "$appName is currently running from ""$targetDir""."',
    '  $ans = Read-Host "Close it now? [Y]es (close it), [R]etry (after closing it), [C]ancel"',
    '  if ($ans -match "^(y|yes)$") {',
    '    foreach ($p in $running) { try { $null = $p.CloseMainWindow() } catch {} }',
    '    $deadline = (Get-Date).AddSeconds(5)',
    '    while ((Get-Date) -lt $deadline) {',
    '      if (@(Get-RunningInDir $targetDir).Count -eq 0) { break }',
    '      Start-Sleep -Milliseconds 250',
    '    }',
    '    foreach ($p in @(Get-RunningInDir $targetDir)) {',
    '      try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}',
    '    }',
    '    $waitEnd = (Get-Date).AddSeconds(2)',
    '    while ((Get-Date) -lt $waitEnd -and @(Get-RunningInDir $targetDir).Count -gt 0) { Start-Sleep -Milliseconds 200 }',
    '  } elseif ($ans -match "^(r|retry)$") {',
    '    continue',
    '  } else {',
    '    Write-Host "Setup cancelled."',
    '    exit 1',
    '  }',
    '}',
    '',
    '$stageSrc = if ($env:CH_STAGE) { $env:CH_STAGE } else { $PSScriptRoot }',
    '$zipPath = Join-Path $stageSrc "app.zip"',
    'if (-not (Test-Path -LiteralPath $zipPath)) { [Console]::Error.WriteLine("app.zip is missing from setup archive."); exit 1 }',
    '',
    '$parent = Split-Path -Path $targetDir -Parent',
    'if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }',
    '$unpackDir = Join-Path $parent (".comedy-install-" + [guid]::NewGuid().ToString("N").Substring(0, 8))',
    '$oldDir = $null',
    'New-Item -ItemType Directory -Path $unpackDir -Force | Out-Null',
    '',
    'Write-Host "Installing $appName $Version to $targetDir..."',
    'try {',
    '  Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '  [System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $unpackDir)',
    '  $stagedExe = Join-Path $unpackDir $ExeName',
    '  if (-not (Test-Path -LiteralPath $stagedExe)) { throw "Packaged executable $ExeName not found in app.zip." }',
    '',
    '  $regKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\$appName"',
    '  $useShortVal = if ($noShortcuts) { "0" } else { "1" }',
    '  $useRegVal = if ($noRegistry) { "0" } else { "1" }',
    '  $uninstallBody = [System.Text.Encoding]::ASCII.GetString([System.Convert]::FromBase64String($UninstallBodyB64))',
    '  $uninstallHeader = @(',
    '    "@echo off",',
    '    "setlocal",',
    '    "title Uninstall $appName",',
    '    "set ""CH_APP_NAME=$appName""",',
    '    "set ""CH_EXE_NAME=$ExeName""",',
    '    "set ""CH_USE_SHORTCUTS=$useShortVal""",',
    '    "set ""CH_USE_REGISTRY=$useRegVal""",',
    '    "set ""CH_REG_KEY=$regKey""",',
    '    "if defined CH_UNINSTALL_TEMP goto :run_temp",',
    '    "set ""CH_INSTALL_DIR=%~dp0""",',
    '    "set ""CH_UNINSTALL_TEMP=%TEMP%\\comedy-harness-uninstall-%RANDOM%-%RANDOM%.cmd""",',
    '    "copy /y ""%~f0"" ""%CH_UNINSTALL_TEMP%"" >nul",',
    '    "if errorlevel 1 (",',
    '    "  echo Could not copy the uninstaller to %TEMP%.",',
    '    "  exit /b 1",',
    '    ")",',
    '    "cd /d ""%TEMP%""",',
    '    """%CH_UNINSTALL_TEMP%"" %*",',
    '    ":run_temp",',
    '    "set ""CH_UNINSTALL_SILENT=0""",',
    '    "set ""CH_UNINSTALL_HELP=0""",',
    '    "for %%A in (%*) do (",',
    '    "  if /i ""%%~A""==""/S"" set ""CH_UNINSTALL_SILENT=1""",',
    '    "  if /i ""%%~A""==""/SILENT"" set ""CH_UNINSTALL_SILENT=1""",',
    '    "  if /i ""%%~A""==""/Q"" set ""CH_UNINSTALL_SILENT=1""",',
    '    "  if /i ""%%~A""==""--silent"" set ""CH_UNINSTALL_SILENT=1""",',
    '    "  if /i ""%%~A""==""/?"" set ""CH_UNINSTALL_HELP=1""",',
    '    "  if /i ""%%~A""==""/HELP"" set ""CH_UNINSTALL_HELP=1""",',
    '    "  if /i ""%%~A""==""--help"" set ""CH_UNINSTALL_HELP=1""",',
    '    ")",',
    '    "set ""PS=%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe""",',
    '    "if not exist ""%PS%"" set ""PS=powershell.exe""",',
    '    "set ""CH_SELF=%~f0""",',
    '    """%PS%"" -NoProfile -ExecutionPolicy Bypass -Command ""`$lines = Get-Content -LiteralPath `$env:CH_SELF; `$i = [Array]::IndexOf(`$lines, \x27:__PS_UNINSTALL__\x27); if (`$i -lt 0) { exit 1 }; & ([scriptblock]::Create((`$lines[(`$i + 1)..(`$lines.Length - 1)] -join [Environment]::NewLine)))""",',
    '    "set ""CH_RC=%errorlevel%""",',
    '    "(goto) 2>nul & del /f /q ""%~f0"" >nul 2>&1 & exit /b %CH_RC%",',
    '    ":__PS_UNINSTALL__"',
    '  ) -join "`r`n"',
    '  $uninstallText = "$uninstallHeader`r`n$uninstallBody`r`n"',
    '  [System.IO.File]::WriteAllText((Join-Path $unpackDir "uninstall.cmd"), $uninstallText, [System.Text.Encoding]::ASCII)',
    '',
    '  $totalBytes = (Get-ChildItem -LiteralPath $unpackDir -Recurse -File | Measure-Object -Property Length -Sum).Sum',
    '  $sizeKb = [int][Math]::Max(1, [Math]::Round($totalBytes / 1024))',
    '',
    '  if (Test-Path -LiteralPath $targetDir) {',
    '    $oldDir = Join-Path $parent (".comedy-old-" + [guid]::NewGuid().ToString("N").Substring(0, 8))',
    '    Move-Item -LiteralPath $targetDir -Destination $oldDir',
    '  }',
    '  try {',
    '    Move-Item -LiteralPath $unpackDir -Destination $targetDir',
    '  } catch {',
    '    if ($oldDir -and (Test-Path -LiteralPath $oldDir) -and -not (Test-Path -LiteralPath $targetDir)) {',
    '      Move-Item -LiteralPath $oldDir -Destination $targetDir -ErrorAction SilentlyContinue',
    '    }',
    '    throw',
    '  }',
    '  if ($oldDir -and (Test-Path -LiteralPath $oldDir)) {',
    '    Remove-Item -LiteralPath $oldDir -Recurse -Force -ErrorAction SilentlyContinue',
    '  }',
    '} catch {',
    '  if (Test-Path -LiteralPath $unpackDir) { Remove-Item -LiteralPath $unpackDir -Recurse -Force -ErrorAction SilentlyContinue }',
    '  [Console]::Error.WriteLine("Installation failed: $($_.Exception.Message)")',
    '  if (-not $silent) { $null = Read-Host "Press Enter to close" }',
    '  exit 1',
    '}',
    '',
    '$exePath = Join-Path $targetDir $ExeName',
    '$uninstallPath = Join-Path $targetDir "uninstall.cmd"',
    '',
    'if (-not $noShortcuts) {',
    '  $wsh = New-Object -ComObject WScript.Shell',
    '  $startMenu = [Environment]::GetFolderPath("Programs")',
    '  $desktopDir = [Environment]::GetFolderPath("Desktop")',
    '  $existingDesk = $desktopDir -and (Test-Path -LiteralPath (Join-Path $desktopDir "$appName.lnk"))',
    '  $makeDesktop = ($desktop -eq $true) -or ($null -eq $desktop -and $existingDesk)',
    '  $targets = @($startMenu)',
    '  if ($makeDesktop -and $desktopDir) { $targets += $desktopDir }',
    '  foreach ($d in $targets) {',
    '    if (-not $d) { continue }',
    '    $sc = $wsh.CreateShortcut((Join-Path $d "$appName.lnk"))',
    '    $sc.TargetPath = $exePath',
    '    $sc.WorkingDirectory = $targetDir',
    '    $sc.IconLocation = "$exePath,0"',
    '    $sc.Description = $DefaultAppName',
    '    $sc.Save()',
    '  }',
    '}',
    '',
    'if (-not $noRegistry) {',
    '  $regPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\$appName"',
    '  New-Item -Path $regPath -Force | Out-Null',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "DisplayName" -PropertyType String -Value $appName -Force',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "DisplayVersion" -PropertyType String -Value $Version -Force',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "Publisher" -PropertyType String -Value $Publisher -Force',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "DisplayIcon" -PropertyType String -Value "$exePath,0" -Force',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "InstallLocation" -PropertyType String -Value $targetDir -Force',
    '  # The uninstaller window (electron/setupmode.js); uninstall.cmd /S stays for a quiet uninstall.',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "UninstallString" -PropertyType String -Value "`"$exePath`" --uninstall" -Force',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "QuietUninstallString" -PropertyType String -Value "`"$uninstallPath`" /S" -Force',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "EstimatedSize" -PropertyType DWord -Value $sizeKb -Force',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "NoModify" -PropertyType DWord -Value 1 -Force',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "NoRepair" -PropertyType DWord -Value 1 -Force',
    '  $null = New-ItemProperty -LiteralPath $regPath -Name "URLInfoAbout" -PropertyType String -Value $Homepage -Force',
    '}',
    '',
    'Write-Host ""',
    'Write-Host "$appName $Version is installed in $targetDir."',
    'if (-not $noShortcuts) { Write-Host "Open it from the Start menu." }',
    'if (-not $silent) { $null = Read-Host "Press Enter to close" }',
    'exit 0',
    '',
  ].join('\n'));
}

// ---------------------------------------------------------------- the setup program
// The app's zip comes after the program's own bytes, then its length (8 bytes, little-endian) and this mark.
export const PAYLOAD_MAGIC = 'CHSETUP1';
// What the setup program shows itself, in the language the app was set to (or Windows' own): its title, the line under
// the name while it unpacks, and the two ways it can fail. The translations are the app's (public/i18n).
export const SETUP_TEXTS = ['Comedy Harness Setup', 'Getting the setup ready…', 'The setup couldn\'t start', 'This setup file is damaged. Download it again.'];
const SETUP_LANGS = ['en', 'zh-CN', 'fr', 'de', 'id', 'ja', 'ko', 'pt', 'ru', 'es'];

// A version as Windows' file version wants it: four numbers.
export function numericVersion(v) {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(cleanVersion(v));
  return m ? [m[1], m[2], m[3] || '0', '0'].map((n) => Math.min(65534, Number(n))).join('.') : '1.0.0.0';
}

// { en: [...SETUP_TEXTS], de: [...], ... } from the translation packs (English where a pack has no translation).
export function setupTexts(root = REPO_ROOT) {
  const out = {};
  for (const code of SETUP_LANGS) {
    let strings = {};
    if (code !== 'en') { try { strings = JSON.parse(fs.readFileSync(path.join(root, 'public', 'i18n', `${code}.json`), 'utf8')).strings || {}; } catch { /* English */ } }
    out[code] = SETUP_TEXTS.map((s) => strings[s] || s);
  }
  return out;
}

// A C# string literal with everything outside plain ASCII written as \uXXXX (the compiler then reads it the same in
// every code page).
export function csString(s) {
  let out = '"';
  for (const ch of String(s)) {
    for (let i = 0; i < ch.length; i++) {
      const c = ch.charCodeAt(i);
      if (ch === '"') out += '\\"';
      else if (ch === '\\') out += '\\\\';
      else if (c < 32 || c > 126) out += `\\u${c.toString(16).padStart(4, '0')}`;
      else out += ch;
    }
  }
  return `${out}"`;
}

export function renderSetupSource({ version, texts = setupTexts() } = {}) {
  const ver = cleanVersion(version);
  const num = numericVersion(ver);
  const table = Object.entries(texts).map(([code, list]) => `    { ${csString(code)}, new string[] { ${list.map(csString).join(', ')} } },`).join('\n');
  return toCRLF(`// Comedy Harness Setup ${ver}: the setup program for Windows (scripts/installer/windows.mjs builds it with the C#
// compiler that comes with Windows). The app is a zip after this program's own bytes. It unpacks it into a temporary
// folder behind a small window with the app's icon, then starts the setup window from there (Comedy Harness.exe --setup,
// electron/setupmode.js), which asks for the language and the folder and puts the app in place. /S (or /Q) installs
// without a window: /D=<folder>, /DESKTOP, /NODESKTOP.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Comedy Harness Setup")]
[assembly: AssemblyDescription("Comedy Harness Setup")]
[assembly: AssemblyProduct("Comedy Harness")]
[assembly: AssemblyCompany("Comedy Harness")]
[assembly: AssemblyCopyright("Comedy Harness")]
[assembly: AssemblyVersion("${num}")]
[assembly: AssemblyFileVersion("${num}")]
[assembly: AssemblyInformationalVersion("${ver}")]

static class Setup {
  const string Magic = "${PAYLOAD_MAGIC}";
  const string Program = "Comedy Harness.exe";
  // Per language: the title, the line while it unpacks, "couldn't start", "damaged" (public/i18n, put in at build time).
  static readonly Dictionary<string, string[]> Texts = new Dictionary<string, string[]> {
${table}
  };

  [STAThread]
  static int Main(string[] args) {
    bool silent = false; string dir = null; string desktop = null;
    foreach (string a in args) {
      string u = a.ToUpperInvariant();
      if (u == "/S" || u == "/Q" || u == "/SILENT" || u == "--SILENT") silent = true;
      else if (u.StartsWith("/D=")) dir = a.Substring(3).Trim().Trim('"').TrimEnd('\\\\');
      else if (u == "/DESKTOP") desktop = "1";
      else if (u == "/NODESKTOP") desktop = "0";
    }
    string[] t = Texts[Language()];
    string self = Application.ExecutablePath;
    string temp = Path.Combine(Path.GetTempPath(), "comedy-harness-setup-" + Guid.NewGuid().ToString("N").Substring(0, 8));
    Splash splash = null;
    if (!silent) {
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      splash = new Splash(t[0], t[1]);
    }
    int code = 1; Exception error = null;
    Thread work = new Thread(() => {
      try {
        Unpack(self, temp, t[3]);
        ProcessStartInfo psi = new ProcessStartInfo(Path.Combine(temp, Program));
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true; // the app is a window program; a console one started from here would get a terminal of its own
        psi.WorkingDirectory = temp;
        psi.Arguments = "--setup" + (silent ? " --silent" : "") + (dir != null ? " \\"--dir=" + dir + "\\"" : "") + (desktop != null ? " --desktop=" + desktop : "");
        psi.EnvironmentVariables["CH_SETUP_EXE"] = self;
        psi.EnvironmentVariables["CH_SETUP_FILE"] = self;
        using (Process p = Process.Start(psi)) {
          // The small window stays until the setup window is on screen (or the app has ended).
          for (int i = 0; splash != null && i < 900 && !p.HasExited; i++) { p.Refresh(); if (p.MainWindowHandle != IntPtr.Zero) break; Thread.Sleep(100); }
          Splash.Finished = true;
          p.WaitForExit();
          code = p.ExitCode;
        }
      } catch (Exception e) { error = e; Splash.Finished = true; }
    });
    work.Start();
    if (splash != null) Application.Run(splash);
    work.Join();
    Remove(temp);
    if (error != null) {
      if (silent) Console.Error.WriteLine(error.Message);
      else MessageBox.Show(t[2] + "\\n\\n" + error.Message, t[0], MessageBoxButtons.OK, MessageBoxIcon.Error);
      return 1;
    }
    return code;
  }

  // The language the app was set to, else Windows' own, else English.
  static string Language() {
    try {
      string data = Environment.GetEnvironmentVariable("COMEDY_DATA");
      if (string.IsNullOrEmpty(data)) data = Path.Combine(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Comedy Harness"), "data");
      string file = Path.Combine(data, "settings.json");
      if (File.Exists(file)) {
        Match m = Regex.Match(File.ReadAllText(file), "\\"language\\"\\\\s*:\\\\s*\\"([A-Za-z-]+)\\"");
        if (m.Success && Texts.ContainsKey(m.Groups[1].Value)) return m.Groups[1].Value;
      }
    } catch (Exception e) { Debug.WriteLine("settings.json not read, Windows' language instead: " + e.Message); }
    CultureInfo c = CultureInfo.CurrentUICulture;
    if (c.Name.StartsWith("zh", StringComparison.OrdinalIgnoreCase)) return "zh-CN";
    return Texts.ContainsKey(c.TwoLetterISOLanguageName) ? c.TwoLetterISOLanguageName : "en";
  }

  // The zip after this program, unpacked into the folder (never outside it).
  static void Unpack(string self, string to, string damaged) {
    using (FileStream fs = new FileStream(self, FileMode.Open, FileAccess.Read, FileShare.Read)) {
      byte[] tail = new byte[16];
      if (fs.Length < 16) throw new InvalidDataException(damaged);
      fs.Seek(-16, SeekOrigin.End);
      for (int got = 0; got < 16;) { int n = fs.Read(tail, got, 16 - got); if (n <= 0) throw new InvalidDataException(damaged); got += n; }
      long size = BitConverter.ToInt64(tail, 0);
      long start = fs.Length - 16 - size;
      if (Encoding.ASCII.GetString(tail, 8, 8) != Magic || size <= 0 || start <= 0) throw new InvalidDataException(damaged);
      Directory.CreateDirectory(to);
      string root = Path.GetFullPath(to).TrimEnd('\\\\') + "\\\\";
      using (ZipArchive zip = new ZipArchive(new Slice(fs, start, size), ZipArchiveMode.Read)) {
        long total = 0, done = 0;
        foreach (ZipArchiveEntry e in zip.Entries) total += e.Length;
        byte[] buf = new byte[1 << 20];
        foreach (ZipArchiveEntry e in zip.Entries) {
          string dest = Path.GetFullPath(Path.Combine(to, e.FullName));
          if (!dest.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException(damaged);
          if (e.FullName.EndsWith("/") || e.FullName.EndsWith("\\\\")) { Directory.CreateDirectory(dest); continue; }
          Directory.CreateDirectory(Path.GetDirectoryName(dest));
          using (Stream from = e.Open()) using (FileStream o = File.Create(dest)) {
            int n;
            while ((n = from.Read(buf, 0, buf.Length)) > 0) { o.Write(buf, 0, n); done += n; Splash.Progress = total > 0 ? (int)(done * 1000 / total) : 0; }
          }
        }
      }
    }
  }

  // The temporary folder, once the app that ran from it has ended (its helpers can take a moment longer).
  static void Remove(string dir) {
    for (int i = 0; i < 40 && Directory.Exists(dir); i++) {
      try { Directory.Delete(dir, true); } catch { Thread.Sleep(500); }
    }
  }
}

// A part of a file, as a stream of its own (the zip inside this program).
sealed class Slice : Stream {
  readonly Stream s; readonly long start, length; long pos;
  public Slice(Stream s, long start, long length) { this.s = s; this.start = start; this.length = length; }
  public override bool CanRead { get { return true; } }
  public override bool CanSeek { get { return true; } }
  public override bool CanWrite { get { return false; } }
  public override long Length { get { return length; } }
  public override long Position { get { return pos; } set { pos = value; } }
  public override int Read(byte[] buf, int off, int count) {
    long left = length - pos;
    if (left <= 0) return 0;
    if (count > left) count = (int)left;
    s.Position = start + pos;
    int n = s.Read(buf, off, count);
    pos += n;
    return n;
  }
  public override long Seek(long o, SeekOrigin w) { pos = w == SeekOrigin.Begin ? o : w == SeekOrigin.Current ? pos + o : length + o; return pos; }
  public override void Flush() { }
  public override void SetLength(long v) { throw new NotSupportedException(); }
  public override void Write(byte[] b, int o, int c) { throw new NotSupportedException(); }
}

// The small window while the app is unpacked: its icon, its name, one line and a bar, in the app's colours.
sealed class Splash : Form {
  public static volatile int Progress;
  public static volatile bool Finished;
  readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
  readonly string line;
  readonly Image picture;
  readonly float k;
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

  public Splash(string title, string line) {
    this.line = line;
    Text = title;
    FormBorderStyle = FormBorderStyle.None;
    StartPosition = FormStartPosition.Manual; // placed in OnLoad, once its size is known
    ShowInTaskbar = true;
    BackColor = Color.FromArgb(31, 31, 31);
    DoubleBuffered = true;
    Cursor = Cursors.AppStarting;
    // The screen's scale, read without making the window yet: made this early, Windows centred it at its first size
    // (300 by 300), and it then grew to the right and up from there.
    using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f;
    ClientSize = new Size(S(420), S(128));
    Assembly me = Assembly.GetExecutingAssembly();
    try { using (Stream s = me.GetManifestResourceStream("app.ico")) Icon = new Icon(s); } catch (Exception ex) { Debug.WriteLine("No window icon for the splash: " + ex.Message); } // (the picture in it still shows)
    using (Stream s = me.GetManifestResourceStream("app.png")) picture = new Bitmap(s);
    timer.Interval = 40;
    timer.Tick += (o, e) => { if (Finished) { timer.Stop(); Close(); } else Invalidate(); };
    timer.Start();
  }

  int S(float v) { return (int)Math.Round(v * k); }

  // In the middle of the screen the pointer is on (where the setup was opened).
  protected override void OnLoad(EventArgs e) {
    base.OnLoad(e);
    Rectangle a = Screen.FromPoint(Cursor.Position).WorkingArea;
    Location = new Point(a.Left + (a.Width - Width) / 2, a.Top + (a.Height - Height) / 2);
  }

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    try { int round = 2; DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { } // rounded corners on Windows 11
  }

  protected override void OnPaint(PaintEventArgs e) {
    Graphics g = e.Graphics;
    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
    using (Pen edge = new Pen(Color.FromArgb(58, 58, 58))) g.DrawRectangle(edge, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
    g.DrawImage(picture, new Rectangle(S(24), S(24), S(56), S(56)));
    using (Font name = new Font("Segoe UI Semibold", 18f * k, FontStyle.Regular, GraphicsUnit.Pixel))
      TextRenderer.DrawText(g, "Comedy Harness", name, new Point(S(94), S(26)), Color.FromArgb(226, 226, 226), TextFormatFlags.NoPrefix);
    using (Font small = new Font("Segoe UI", 13f * k, FontStyle.Regular, GraphicsUnit.Pixel))
      TextRenderer.DrawText(g, line, small, new Rectangle(S(95), S(56), S(300), S(22)), Color.FromArgb(163, 163, 163), TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis);
    Rectangle track = new Rectangle(S(24), S(102), S(372), Math.Max(2, S(4)));
    using (Brush b = new SolidBrush(Color.FromArgb(51, 51, 51))) g.FillRectangle(b, track);
    float p = Math.Min(1f, Progress / 1000f);
    using (Brush b = new SolidBrush(Color.FromArgb(237, 37, 83))) g.FillRectangle(b, track.X, track.Y, (int)(track.Width * p), track.Height);
  }
}
`);
}

// No administrator prompt, Windows 10 and 11, sharp on screens with more than 100% scaling.
export function renderSetupManifest({ version } = {}) {
  return toCRLF(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity version="${numericVersion(version)}" name="ComedyHarness.Setup" type="win32"/>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security>
  </trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application>
  </compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings><dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</dpiAware></windowsSettings>
  </application>
</assembly>
`);
}

// The C# compiler of .NET Framework 4, which every Windows 10 and 11 has.
export function findCsc(env = process.env) {
  const win = env.SystemRoot || env.windir || 'C:\\Windows';
  return ['Framework64', 'Framework'].map((f) => path.join(win, 'Microsoft.NET', f, 'v4.0.30319', 'csc.exe')).find((p) => fs.existsSync(p)) || '';
}

// Compiles the setup program (without the app) into stageDir; → its path.
export function compileSetupProgram({ stageDir, version, root = REPO_ROOT, texts = setupTexts(root), csc = findCsc() } = {}) {
  if (!csc) throw new Error('The C# compiler of .NET Framework 4 (csc.exe) was not found in Windows\\Microsoft.NET.');
  const src = path.join(stageDir, 'setup.cs');
  const manifest = path.join(stageDir, 'setup.manifest');
  const out = path.join(stageDir, 'setup.exe');
  fs.writeFileSync(src, `\ufeff${renderSetupSource({ version, texts })}`, 'utf8');
  fs.writeFileSync(manifest, renderSetupManifest({ version }), 'utf8');
  const ico = path.join(root, 'build', 'icon.ico');
  const png = path.join(root, 'build', 'icon.png');
  try {
    execFileSync(csc, ['/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', `/out:${out}`, `/win32icon:${ico}`, `/win32manifest:${manifest}`,
      `/resource:${ico},app.ico`, `/resource:${png},app.png`, '/r:System.IO.Compression.dll', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', src],
    { cwd: stageDir, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  } catch (e) {
    // The compiler writes its errors to stdout: they say what to fix (this one knows C# 5 only: no $"…{x}", no ?.).
    const said = `${e.stdout || ''}\n${e.stderr || ''}`.split(/\r?\n/).filter((l) => /error|warning CS/i.test(l)).slice(0, 12).join('\n');
    throw new Error(`csc.exe could not compile the setup program:\n${said || e.message}`);
  }
  if (!fs.existsSync(out)) throw new Error('csc.exe finished without making the setup program.');
  return out;
}

// The setup file: the program, the app's zip, the zip's length and the mark.
export function appendPayload(program, zip, outPath) {
  const size = fs.statSync(zip).size;
  fs.copyFileSync(program, outPath);
  const fd = fs.openSync(outPath, 'a');
  try {
    const src = fs.openSync(zip, 'r');
    try { const buf = Buffer.alloc(8 * 1024 * 1024); for (let n; (n = fs.readSync(src, buf, 0, buf.length, null)) > 0;) fs.writeSync(fd, buf, 0, n); } finally { fs.closeSync(src); }
    const tail = Buffer.alloc(16);
    tail.writeBigInt64LE(BigInt(size), 0);
    tail.write(PAYLOAD_MAGIC, 8, 'ascii');
    fs.writeSync(fd, tail);
  } finally { fs.closeSync(fd); }
  return outPath;
}

// The zip's place in a setup file, or null when it has none (what the setup program reads first).
export function readPayload(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const total = fs.fstatSync(fd).size;
    if (total < 16) return null;
    const tail = Buffer.alloc(16);
    fs.readSync(fd, tail, 0, 16, total - 16);
    const size = Number(tail.readBigInt64LE(0));
    if (tail.toString('ascii', 8, 16) !== PAYLOAD_MAGIC || size <= 0 || size > total - 16) return null;
    return { start: total - 16 - size, size };
  } finally { fs.closeSync(fd); }
}

export function buildWindowsInstaller({
  appDir = DEFAULT_WIN_APP_DIR,
  outDir = path.join(REPO_ROOT, 'dist'),
  version = '',
  root = REPO_ROOT,
} = {}) {
  if (process.platform !== 'win32') {
    throw new Error(`The Windows setup is built with Windows' own C# compiler (this machine is ${process.platform}). Run "npm run installer" on Windows.`);
  }
  const resolvedApp = path.resolve(appDir);
  if (!fs.existsSync(resolvedApp) || !fs.statSync(resolvedApp).isDirectory()) {
    throw new Error(`Packaged Windows app folder not found: ${resolvedApp}. Run "npm run package" first or pass --app <dir>.`);
  }
  const exePath = path.join(resolvedApp, EXE_NAME);
  if (!fs.existsSync(exePath)) {
    throw new Error(`Expected "${EXE_NAME}" inside ${resolvedApp}. Pass the already-packaged Windows app folder with --app <dir>.`);
  }
  // A new Electron can bring new files. Without their names in the list, the setup, Update now and the uninstaller would
  // take an installed copy for a folder that also holds files of yours.
  const extra = unknownFiles(fs.readdirSync(resolvedApp), true);
  if (extra.length) throw new Error(`The packaged app has files that lib/setup/appfiles.js doesn't list: ${extra.join(', ')}. Add them to APP_FILES.`);
  const csc = findCsc();
  if (!csc) throw new Error('The C# compiler of .NET Framework 4 (csc.exe) was not found in Windows\\Microsoft.NET.');

  const ver = resolveVersion({ root, versionOverride: version });
  const resolvedOut = path.resolve(outDir);
  fs.mkdirSync(resolvedOut, { recursive: true });
  const outPath = path.join(resolvedOut, setupFilename(ver));
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-win-installer-'));

  try {
    const zipPath = path.join(stageDir, 'app.zip');
    const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    // The app as one zip (Fastest: the setup program unpacks it as it is).
    const psZip = [
      'Add-Type -AssemblyName System.IO.Compression.FileSystem',
      '[System.IO.Compression.ZipFile]::CreateFromDirectory($env:CH_ZIP_SRC, $env:CH_ZIP_OUT, [System.IO.Compression.CompressionLevel]::Fastest, $false)',
    ].join('; ');
    execFileSync(fs.existsSync(psExe) ? psExe : 'powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psZip], {
      env: { ...process.env, CH_ZIP_SRC: resolvedApp, CH_ZIP_OUT: zipPath },
      stdio: 'inherit',
    });

    const program = compileSetupProgram({ stageDir, version: ver, root, csc });
    if (fs.existsSync(outPath)) fs.rmSync(outPath, { force: true });
    appendPayload(program, zipPath, outPath);
    if (readPayload(outPath)?.size !== fs.statSync(zipPath).size) throw new Error(`${outPath} was not written whole.`);
    const size = fs.statSync(outPath).size;
    return { outPath, version: ver, size };
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

function main() {
  const opts = parseInstallerArgs(process.argv.slice(2), { app: DEFAULT_WIN_APP_DIR });
  if (opts.help) {
    console.log([
      'Build the Windows per-user setup .exe: a setup program with the app\'s icon, compiled with Windows\' own C# compiler (no downloads).',
      'Usage: node scripts/installer/windows.mjs [--app <dir>] [--out <dir>] [--version <ver>]',
      `  --app <dir>      Already-packaged Windows app folder (default: ${DEFAULT_WIN_APP_DIR})`,
      `  --out <dir>      Output folder (default: ${path.join(REPO_ROOT, 'dist')})`,
      '  --version <ver>  Override version string (default: build/version.json or package.json)',
    ].join('\n'));
    return;
  }
  const t0 = Date.now();
  const res = buildWindowsInstaller({ appDir: opts.app, outDir: opts.out, version: opts.version });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`Built Windows installer: ${res.outPath} (${formatBytes(res.size)}, ${secs}s)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(e.message || e); process.exit(1); }
}
