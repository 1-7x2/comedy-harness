// Cross-platform self-hosted runner service installer & status helper for ComedyAgent.
//   Windows: registers C:\actions-runner\bin\RunnerService.exe as a Windows Service (with automatic COMEDY_AGENT_CONFIG
//            sync in .env so LocalSystem reads the user's Model Switcher config, plus UAC elevation when needed and a
//            non-admin Scheduled Task fallback if UAC is declined). Called automatically by update.bat (--auto).
//   macOS:   syncs .env and installs/starts the launchd service via ./svc.sh in ~/actions-runner.
//   Linux:   syncs .env and installs/starts the systemd service via ./svc.sh in ~/actions-runner.
// Node built-ins only. Never downloads runner binaries on its own.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defaultConfigPath, readFileConfig, saveConfig } from './config.mjs';
import { getStrataBackgroundStatus, installStrataBackgroundServiceSync, removeStrataBackgroundService, usesStrata } from './strata.mjs';

export function defaultRunnerDirs(platform = process.platform, env = process.env, homeDir = os.homedir(), configRunnerDir = '') {
  const dirs = [];
  const custom = String(env.COMEDY_AGENT_RUNNER_DIR || '').trim();
  if (custom) dirs.push(path.resolve(custom));
  const saved = String(configRunnerDir || '').trim();
  if (saved) dirs.push(path.resolve(saved));
  if (platform === 'win32') {
    dirs.push('C:\\actions-runner', path.join(homeDir, 'actions-runner'));
  } else if (platform === 'darwin') {
    dirs.push(path.join(homeDir, 'actions-runner'), '/opt/actions-runner');
  } else {
    dirs.push(path.join(homeDir, 'actions-runner'), '/opt/actions-runner');
  }
  return [...new Set(dirs)];
}

export function findRunnerDir({ runnerDir = '', configPath, platform = process.platform, env = process.env, homeDir = os.homedir() } = {}) {
  const savedDir = runnerDir ? '' : readFileConfig({ configPath, env }).runnerDir;
  const candidates = runnerDir ? [path.resolve(runnerDir)] : defaultRunnerDirs(platform, env, homeDir, savedDir);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, '.runner'))) return dir;
  }
  return '';
}

export function readRunnerMetadata(runnerDir) {
  if (!runnerDir) return null;
  const file = path.join(runnerDir, '.runner');
  if (!fs.existsSync(file)) return null;
  try {
    // actions-runner sometimes writes UTF-8 BOM on Windows
    const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    const data = JSON.parse(raw);
    const gitHubUrl = String(data.gitHubUrl || '').trim();
    const m = /github\.com\/([^/]+)\/([^/]+)/i.exec(gitHubUrl);
    const repoSlug = m ? `${m[1]}-${m[2]}` : (m?.[1] || 'repo');
    return {
      agentId: data.agentId || 0,
      agentName: String(data.agentName || 'comedy-agent').trim(),
      gitHubUrl,
      repo: m ? `${m[1]}/${m[2]}` : '',
      repoSlug,
      workFolder: String(data.workFolder || '_work'),
    };
  } catch {
    return null;
  }
}

export function windowsServiceName(meta) {
  const repoPart = String(meta?.repoSlug || 'comedy-harness').replace(/[^A-Za-z0-9._-]/g, '-');
  const agentPart = String(meta?.agentName || 'comedy-agent-win').replace(/[^A-Za-z0-9._-]/g, '-');
  return `actions.runner.${repoPart}.${agentPart}`;
}

export function syncRunnerEnv({ runnerDir, configPath = defaultConfigPath(), dryRun = false } = {}) {
  if (!runnerDir) return { updated: false, path: '', configPath };
  const envFile = path.join(runnerDir, '.env');
  const resolvedCfg = path.resolve(configPath);
  const targetLine = `COMEDY_AGENT_CONFIG=${resolvedCfg}`;
  let lines = [];
  if (fs.existsSync(envFile)) {
    lines = fs.readFileSync(envFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  }
  let found = false;
  let changed = false;
  const next = lines.map((line) => {
    if (/^\s*COMEDY_AGENT_CONFIG\s*=/.test(line)) {
      found = true;
      if (line.trim() !== targetLine) changed = true;
      return targetLine;
    }
    return line;
  });
  if (!found) {
    if (next.length === 1 && next[0] === '') next.length = 0;
    next.push(targetLine);
    changed = true;
  }
  const content = next.filter((l, i, arr) => i < arr.length - 1 || l !== '').join('\n') + '\n';
  if (changed && !dryRun) {
    fs.writeFileSync(envFile, content, 'utf8');
  }
  return { updated: changed, path: envFile, configPath: resolvedCfg };
}

function defaultExec(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30000,
    windowsHide: true,
    ...opts,
  });
}

function isWindowsAdmin(exec = defaultExec) {
  try {
    const out = exec('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
    ]).trim();
    return /^true$/i.test(out);
  } catch {
    return false;
  }
}

export function getWindowsServiceInfo({ serviceName, runnerDir, exec = defaultExec } = {}) {
  const safeName = String(serviceName || '').replace(/'/g, "''");
  const ps = [
    `$svc = Get-Service -Name '${safeName}' -ErrorAction SilentlyContinue`,
    "if (-not $svc) { $svc = Get-Service -Name 'actions.runner*' -ErrorAction SilentlyContinue | Select-Object -First 1 }",
    "if ($svc) { [pscustomobject]@{ exists=$true; name=$svc.Name; status=$svc.Status.ToString(); startType=$svc.StartType.ToString() } | ConvertTo-Json -Compress } else { [pscustomobject]@{ exists=$false; name=''; status=''; startType='' } | ConvertTo-Json -Compress }",
  ].join('; ');
  let service = { exists: false, name: '', status: '', startType: '' };
  try {
    const raw = exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]).trim();
    if (raw) service = JSON.parse(raw);
  } catch { /* ignore */ }

  let scheduledTask = { exists: false, state: '' };
  try {
    const rawTask = exec('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      "$t = Get-ScheduledTask -TaskName 'ComedyAgentRunner' -ErrorAction SilentlyContinue; if ($t) { [pscustomobject]@{ exists=$true; state=$t.State.ToString() } | ConvertTo-Json -Compress } else { [pscustomobject]@{ exists=$false; state='' } | ConvertTo-Json -Compress }",
    ]).trim();
    if (rawTask) scheduledTask = JSON.parse(rawTask);
  } catch { /* ignore */ }

  let listenerRunning = false;
  try {
    const out = exec('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      "(Get-Process -Name 'Runner.Listener' -ErrorAction SilentlyContinue | Measure-Object).Count",
    ]).trim();
    listenerRunning = Number(out) > 0;
  } catch { /* ignore */ }

  return {
    platform: 'win32',
    runnerDir: runnerDir || '',
    serviceName: service.name || serviceName || '',
    installed: Boolean(service.exists),
    running: /^running$/i.test(String(service.status || '')),
    status: service.exists ? service.status : (scheduledTask.exists ? `ScheduledTask (${scheduledTask.state})` : (listenerRunning ? 'Manual process' : 'Not installed')),
    startType: service.startType || '',
    scheduledTask,
    listenerRunning,
  };
}

export function getServiceStatus({
  runnerDir = '',
  configPath,
  platform = process.platform,
  env = process.env,
  homeDir = os.homedir(),
  exec = defaultExec,
} = {}) {
  const conf = readFileConfig({ configPath, env });
  const strataBackground = getStrataBackgroundStatus(conf, { env, platform, exec, homeDir });
  const dir = findRunnerDir({ runnerDir, configPath, platform, env, homeDir });
  if (!dir) {
    return {
      platform,
      runnerFound: false,
      runnerDir: '',
      meta: null,
      installed: false,
      running: false,
      status: 'Runner not configured',
      serviceName: '',
      strataBackground,
    };
  }
  const meta = readRunnerMetadata(dir);
  if (platform === 'win32') {
    const svcName = windowsServiceName(meta);
    const info = getWindowsServiceInfo({ serviceName: svcName, runnerDir: dir, exec });
    return { runnerFound: true, meta, ...info, strataBackground };
  }
  if (platform === 'darwin') {
    let running = false;
    let installed = false;
    let status = 'Not installed';
    try {
      const out = exec('/bin/sh', [path.join(dir, 'svc.sh'), 'status'], { cwd: dir });
      installed = /actions\.runner\./i.test(out) || /plist/i.test(out);
      running = /Started|running|\b\d+\s+0\s+actions\.runner/i.test(out);
      status = running ? 'Running (launchd)' : (installed ? 'Stopped (launchd)' : 'Not installed');
    } catch (err) {
      const out = String(err?.stdout || err?.stderr || '');
      installed = /plist|actions\.runner/i.test(out);
      status = installed ? 'Stopped (launchd)' : 'Not installed';
    }
    return { platform, runnerFound: true, runnerDir: dir, meta, installed, running, status, serviceName: `actions.runner.${meta?.repoSlug || 'repo'}.${meta?.agentName || 'mac'}`, strataBackground };
  }
  let running = false;
  let installed = false;
  let status = 'Not installed';
  try {
    const out = exec('/bin/sh', [path.join(dir, 'svc.sh'), 'status'], { cwd: dir });
    installed = /Loaded: loaded|actions\.runner/i.test(out);
    running = /Active: active \(running\)/i.test(out);
    status = running ? 'Running (systemd)' : (installed ? 'Stopped (systemd)' : 'Not installed');
  } catch (err) {
    const out = String(err?.stdout || err?.stderr || '');
    installed = /Loaded: loaded|actions\.runner/i.test(out);
    status = installed ? 'Stopped (systemd)' : 'Not installed';
  }
  return { platform, runnerFound: true, runnerDir: dir, meta, installed, running, status, serviceName: `actions.runner.${meta?.repoSlug || 'repo'}.${meta?.agentName || 'linux'}`, strataBackground };
}

export function buildWindowsServiceInstallScript({ serviceName, displayName, runnerDir }) {
  const safeName = serviceName.replace(/'/g, "''");
  const safeDisplay = displayName.replace(/'/g, "''");
  const safeRoot = path.resolve(runnerDir).replace(/'/g, "''");
  const serviceExe = path.join(path.resolve(runnerDir), 'bin', 'RunnerService.exe').replace(/'/g, "''");
  const dotService = path.join(path.resolve(runnerDir), '.service').replace(/'/g, "''");
  return [
    "$ErrorActionPreference = 'Stop'",
    `$svcName = '${safeName}'`,
    `$displayName = '${safeDisplay}'`,
    `$runnerRoot = '${safeRoot}'`,
    `$binPath = '${serviceExe}'`,
    `$dotService = '${dotService}'`,
    // Stop any interactive Runner.Listener.exe from this runner directory so the Windows Service owns it cleanly
    "Get-Process -Name 'Runner.Listener' -ErrorAction SilentlyContinue | Where-Object { -not $_.Path -or $_.Path.StartsWith($runnerRoot, [System.StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue",
    "Start-Sleep -Milliseconds 700",
    "Set-Content -Path $dotService -Value $svcName -Encoding ASCII -NoNewline",
    "$existing = Get-Service -Name $svcName -ErrorAction SilentlyContinue",
    "if (-not $existing) {",
    "  New-Service -Name $svcName -BinaryPathName \"`\"$binPath`\"\" -DisplayName $displayName -Description 'ComedyAgent local Ollama self-hosted GitHub Actions runner' -StartupType Automatic | Out-Null",
    "  & sc.exe config $svcName start= delayed-auto | Out-Null",
    "  & sc.exe failure $svcName reset= 86400 actions= restart/5000/restart/15000/restart/30000 | Out-Null",
    "} else {",
    "  & sc.exe config $svcName start= delayed-auto | Out-Null",
    "}",
    "Start-Service -Name $svcName",
  ].join('\r\n') + '\r\n';
}

function installWindowsScheduledTaskFallback({ runnerDir, exec = defaultExec }) {
  const runCmd = path.join(path.resolve(runnerDir), 'run.cmd');
  if (!fs.existsSync(runCmd)) return { ok: false, error: `Missing ${runCmd}` };
  try {
    const safeRun = runCmd.replace(/'/g, "''");
    exec('schtasks.exe', [
      '/Create', '/F', '/SC', 'ONLOGON',
      '/TN', 'ComedyAgentRunner',
      '/TR', `powershell.exe -WindowStyle Hidden -NoProfile -Command "& '${safeRun}'"`,
    ]);
    return { ok: true, mode: 'scheduled-task' };
  } catch (err) {
    return { ok: false, error: String(err?.stderr || err?.message || err).trim() };
  }
}

// onlyIfUsed (update.bat): no role uses a Strata model, so nothing starts Strata at sign-in, and a start set up earlier
// goes. The ComedyAgent app and `strata install` still set it up when somebody asks for it.
function syncStrataForService({ configPath, platform, env, homeDir, dryRun, exec, onlyIfUsed = false }) {
  const conf = readFileConfig({ configPath, env });
  if (onlyIfUsed && !usesStrata(conf)) {
    const had = getStrataBackgroundStatus(conf, { env, platform, exec, homeDir }).installed;
    if (!had) return { ok: true, skipped: true, reason: 'No role uses a Strata model.' };
    if (!dryRun) removeStrataBackgroundService({ platform, env, exec, homeDir });
    return { ok: true, removed: true, message: `${dryRun ? '[dry-run] Would remove' : 'Removed'} Strata's start at sign-in: no ComedyAgent role uses a Strata model. It starts when one is used.` };
  }
  if (!conf.strataUrl || (conf.strataAutoStart === false && conf.strataStartOnBoot === false)) {
    return { ok: true, skipped: true, reason: 'Strata auto-start is disabled in config.' };
  }
  const res = installStrataBackgroundServiceSync(conf, { env, platform, exec, homeDir, dryRun });
  if (res.ok && !dryRun && res.profile && res.profile !== conf.strataProfile) {
    try { saveConfig({ strataProfile: res.profile }, { configPath, env }); } catch { /* best-effort */ }
  }
  return res;
}

function appendStrataNote(message, strata) {
  if (!strata || strata.skipped) return message;
  if (strata.ok && strata.message) return `${message} ${strata.message}`;
  if (strata.error) return `${message} Strata background note: ${strata.error}`;
  return message;
}

export function installService({
  runnerDir = '',
  configPath = defaultConfigPath(),
  platform = process.platform,
  env = process.env,
  homeDir = os.homedir(),
  auto = false,
  dryRun = false,
  allowElevation = true,
  includeStrata = true,
  exec = defaultExec,
} = {}) {
  const dir = findRunnerDir({ runnerDir, configPath, platform, env, homeDir });
  if (!dir) {
    return {
      ok: auto,
      skipped: true,
      installed: false,
      running: false,
      message: 'No configured GitHub Actions self-hosted runner found (expected C:\\actions-runner or ~/actions-runner with .runner).',
    };
  }
  const meta = readRunnerMetadata(dir);
  const envSync = syncRunnerEnv({ runnerDir: dir, configPath, dryRun });
  const strata = includeStrata ? syncStrataForService({ configPath, platform, env, homeDir, dryRun, exec, onlyIfUsed: auto }) : { ok: true, skipped: true };

  if (platform === 'win32') {
    const serviceExe = path.join(dir, 'bin', 'RunnerService.exe');
    if (!fs.existsSync(serviceExe)) {
      return {
        ok: false,
        skipped: false,
        installed: false,
        running: false,
        runnerDir: dir,
        envSync,
        strata,
        message: `RunnerService.exe not found at ${serviceExe}.`,
      };
    }
    const svcName = windowsServiceName(meta);
    const displayName = `GitHub Actions Runner (${meta?.repo || 'comedy-harness'}.${meta?.agentName || 'comedy-agent-win'})`;
    const before = getWindowsServiceInfo({ serviceName: svcName, runnerDir: dir, exec });

    if (before.installed && before.running) {
      return {
        ok: true,
        alreadyRunning: true,
        installed: true,
        running: true,
        serviceName: before.serviceName,
        runnerDir: dir,
        envSync,
        strata,
        message: appendStrataNote(
          `Windows Service ${before.serviceName} is already installed and running.${envSync.updated ? ' Synced COMEDY_AGENT_CONFIG into .env.' : ''}`,
          strata,
        ),
      };
    }

    const scriptContent = buildWindowsServiceInstallScript({
      serviceName: before.installed ? before.serviceName : svcName,
      displayName,
      runnerDir: dir,
    });

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        installed: before.installed,
        running: before.running,
        serviceName: svcName,
        runnerDir: dir,
        envSync,
        strata,
        script: scriptContent,
        message: appendStrataNote(`[dry-run] Would install and start Windows Service ${svcName} using ${serviceExe}.`, strata),
      };
    }

    const tmpScript = path.join(os.tmpdir(), `comedy-agent-install-svc-${process.pid}.ps1`);
    fs.writeFileSync(tmpScript, scriptContent, 'utf8');
    try {
      const elevated = isWindowsAdmin(exec);
      if (elevated) {
        exec('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpScript]);
      } else if (allowElevation) {
        const safePath = tmpScript.replace(/'/g, "''");
        exec('powershell.exe', [
          '-NoProfile', '-NonInteractive', '-Command',
          `$p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','${safePath}'); exit $p.ExitCode`,
        ], { timeout: 120000 });
      } else {
        throw new Error('Administrator elevation required to install Windows Service.');
      }
      const after = getWindowsServiceInfo({ serviceName: svcName, runnerDir: dir, exec });
      if (after.installed && after.running) {
        return {
          ok: true,
          installed: true,
          running: true,
          mode: 'windows-service',
          serviceName: after.serviceName,
          runnerDir: dir,
          envSync,
          strata,
          message: appendStrataNote(`Installed and started Windows Service ${after.serviceName} (${meta?.agentName || 'comedy-agent-win'}).`, strata),
        };
      }
      return {
        ok: false,
        installed: after.installed,
        running: after.running,
        serviceName: after.serviceName || svcName,
        runnerDir: dir,
        envSync,
        strata,
        message: `Service ${svcName} was created but status is "${after.status || 'unknown'}".`,
      };
    } catch (err) {
      // Fallback: non-admin per-user logon Scheduled Task so runner auto-starts on sign-in even if UAC was declined
      const fallback = installWindowsScheduledTaskFallback({ runnerDir: dir, exec });
      return {
        ok: auto && fallback.ok,
        installed: false,
        running: before.listenerRunning,
        mode: fallback.ok ? 'scheduled-task' : 'failed',
        serviceName: svcName,
        runnerDir: dir,
        envSync,
        strata,
        error: String(err?.stderr || err?.message || err).trim(),
        message: appendStrataNote(
          fallback.ok
            ? `Windows Service elevation was skipped; registered logon Scheduled Task "ComedyAgentRunner" instead (re-run as Administrator for a full Windows Service).`
            : `Could not install Windows Service ${svcName}: ${String(err?.stderr || err?.message || err).trim()}`,
          strata,
        ),
      };
    } finally {
      try { fs.rmSync(tmpScript, { force: true }); } catch { /* ignore */ }
    }
  }

  // macOS (launchd) and Linux (systemd) via official ./svc.sh
  const svcSh = path.join(dir, 'svc.sh');
  if (!fs.existsSync(svcSh)) {
    return {
      ok: auto,
      skipped: true,
      installed: false,
      running: false,
      runnerDir: dir,
      envSync,
      strata,
      message: `svc.sh not found in ${dir}.`,
    };
  }
  const before = getServiceStatus({ runnerDir: dir, configPath, platform, env, homeDir, exec });
  if (before.installed && before.running) {
    return {
      ok: true,
      alreadyRunning: true,
      installed: true,
      running: true,
      serviceName: before.serviceName,
      runnerDir: dir,
      envSync,
      strata,
      message: appendStrataNote(`${platform === 'darwin' ? 'launchd' : 'systemd'} runner service is already installed and running.`, strata),
    };
  }
  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      installed: before.installed,
      running: before.running,
      serviceName: before.serviceName,
      runnerDir: dir,
      envSync,
      strata,
      message: appendStrataNote(`[dry-run] Would run ./svc.sh install && ./svc.sh start in ${dir}.`, strata),
    };
  }
  try {
    if (platform === 'darwin') {
      if (!before.installed) exec('/bin/sh', [svcSh, 'install'], { cwd: dir });
      exec('/bin/sh', [svcSh, 'start'], { cwd: dir });
    } else {
      const user = os.userInfo().username || env.USER || '';
      const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
      const runSvc = (svcArgs) => (isRoot
        ? exec('/bin/sh', [svcSh, ...svcArgs], { cwd: dir })
        : exec('sudo', ['-n', '/bin/sh', svcSh, ...svcArgs], { cwd: dir }));
      if (!before.installed) runSvc(user ? ['install', user] : ['install']);
      runSvc(['start']);
    }
    const after = getServiceStatus({ runnerDir: dir, configPath, platform, env, homeDir, exec });
    return {
      ok: after.running,
      installed: after.installed,
      running: after.running,
      mode: platform === 'darwin' ? 'launchd' : 'systemd',
      serviceName: after.serviceName,
      runnerDir: dir,
      envSync,
      strata,
      message: appendStrataNote(
        after.running
          ? `Installed and started ${platform === 'darwin' ? 'launchd' : 'systemd'} service for ${meta?.agentName || 'comedy-agent'}.`
          : `Service command finished; current status: ${after.status}.`,
        strata,
      ),
    };
  } catch (err) {
    return {
      ok: auto,
      installed: before.installed,
      running: before.running,
      runnerDir: dir,
      envSync,
      strata,
      error: String(err?.stderr || err?.message || err).trim(),
      message: appendStrataNote(
        `Could not install ${platform === 'darwin' ? 'launchd' : 'systemd'} service automatically: ${String(err?.stderr || err?.message || err).trim()}. Run manually in ${dir}: ${platform === 'darwin' ? './svc.sh install && ./svc.sh start' : 'sudo ./svc.sh install "$USER" && sudo ./svc.sh start'}`,
        strata,
      ),
    };
  }
}

async function runCli(argv = process.argv.slice(2)) {
  const auto = argv.includes('--auto');
  const statusOnly = argv.includes('--status');
  const dryRun = argv.includes('--dry-run');
  const noElevation = argv.includes('--no-elevation');
  let runnerDir = '';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--runner-dir' && argv[i + 1]) runnerDir = argv[++i];
  }
  if (statusOnly) {
    console.log(JSON.stringify(getServiceStatus({ runnerDir }), null, 2));
    return;
  }
  const res = installService({ runnerDir, auto, dryRun, allowElevation: !noElevation });
  if (argv.includes('--json')) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(`      ${res.message}`);
  }
  if (!res.ok && !auto) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
