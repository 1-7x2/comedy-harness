// ComedyAgent keeps Strata running in the background (like Ollama) and wakes it when a review or fix needs a Strata
// model and nothing answers at Strata's address, then waits until the model is loaded. Strata keeps running afterwards
// (as Comedy Harness leaves it), so the next review finds it ready.
//   Windows: the Scheduled Task "ComedyAgent Strata" runs as you (at sign-in after reboot when strataStartOnBoot is on,
//            and on demand when the LocalSystem runner service triggers `schtasks /Run`) through wscript.exe so no
//            window opens and Strata's owner-private files stay owned by your account.
//   macOS:   LaunchAgent ~/Library/LaunchAgents/com.comedyagent.strata.plist (RunAtLoad on reboot/login), plus direct
//            `strata runtime start --profile <profile>` on demand.
//   Linux:   user systemd unit ~/.config/systemd/user/comedy-agent-strata.service (or XDG autostart .desktop fallback),
//            plus direct `strata runtime start --profile <profile>` on demand.
// Node built-ins only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listStrataModels } from './ollama.mjs';
import { isStrataModel, modelForName, DEFAULT_STRATA_WAIT_MS } from './config.mjs';

// lib/serverstart.js (shared with the app) is loaded when Strata has to be started, not when this file is imported, so
// a review that doesn't start Strata never needs it. It is two folders up in the repository, and next to these scripts
// where the review workflow copies them from main into one folder (so a pull request can't change its own review).
let shared = null;
async function serverstart() {
  if (shared) return shared;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file = [path.join(here, 'serverstart.js'), path.join(here, '..', '..', 'lib', 'serverstart.js')].find((f) => fs.existsSync(f));
  if (!file) throw new Error(`lib/serverstart.js is neither next to ${here} nor in the repository's lib folder`);
  shared = await import(pathToFileURL(file).href);
  return shared;
}

export const STRATA_TASK = 'ComedyAgent Strata';
export const STRATA_LAUNCHD_LABEL = 'com.comedyagent.strata';
export const STRATA_SYSTEMD_UNIT = 'comedy-agent-strata.service';
const PROFILE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;
const DEFAULT_WAIT_MS = DEFAULT_STRATA_WAIT_MS; // a 35B model loads in about a minute here; a cold disk takes longer
const portOf = (u) => { try { const x = new URL(u); return Number(x.port) || (x.protocol === 'https:' ? 443 : 80); } catch { return 0; } };
const defaultExec = (file, args, opts = {}) => execFileSync(file, args, { encoding: 'utf8', windowsHide: true, timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
const defaultExecAsync = (file, args, opts = {}) => new Promise((resolve, reject) => {
  execFile(file, args, { encoding: 'utf8', windowsHide: true, timeout: 15000, ...opts }, (err, stdout, stderr) => {
    if (err) { err.stderr = stderr; reject(err); } else resolve(String(stdout || ''));
  });
});
const existsFile = (f) => { try { return !!f && fs.statSync(f).isFile(); } catch { return false; } };
const qWin = (a) => (/^[A-Za-z0-9_\-.:\\/=@,+]+$/.test(a) ? a : `"${String(a).replace(/"/g, '""')}"`);
const qSh = (a) => (/^[A-Za-z0-9_\-.:/=@,+]+$/.test(a) ? a : `'${String(a).replace(/'/g, `'\\''`)}'`);
const xmlEsc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Synchronous CLI locator matching lib/serverstart.js, so synchronous callers (install-service.mjs) never need async imports.
export function strataCliSync({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  if (env.COMEDY_STRATA_CLI) return existsFile(env.COMEDY_STRATA_CLI) ? env.COMEDY_STRATA_CLI : '';
  const win = platform === 'win32';
  const name = win ? 'strata.cmd' : 'strata';
  const bin = (base) => path.join(base, 'terminal', 'current', 'bin', name);
  const spots = [];
  if (env.STRATA_COMPONENTS_DIR) spots.push(bin(path.dirname(env.STRATA_COMPONENTS_DIR)));
  spots.push(win
    ? bin(path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Strata'))
    : bin(path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'strata')));
  for (const dir of String(env.PATH || env.Path || '').split(path.delimiter)) if (dir) spots.push(path.join(dir.replace(/^"|"$/g, ''), name));
  return spots.find(existsFile) || '';
}

function runCliSync(cli, args, { exec = defaultExec, timeout = 20000 } = {}) {
  const viaCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cli);
  if (viaCmd) {
    return exec('cmd.exe', ['/d', '/s', '/c', `"${[cli, ...args].map(qWin).join(' ')}"`], { windowsVerbatimArguments: true, timeout });
  }
  return exec(cli, args, { timeout });
}

export function strataProfilesSync({ cli = strataCliSync(), exec = defaultExec } = {}) {
  if (!cli) return [];
  let ids = [];
  try {
    const out = runCliSync(cli, ['profile', 'list', '--json'], { exec });
    ids = (JSON.parse(out).profiles || []).map((p) => String(p.id || '')).filter((id) => PROFILE_ID.test(id)).slice(0, 12);
  } catch { return []; }
  const found = [];
  for (const id of ids) {
    try {
      const out = runCliSync(cli, ['profile', 'show', id, '--effective', '--json'], { exec });
      const j = JSON.parse(out);
      const eff = j?.plan?.effective || {};
      const port = Number(eff.port || j?.profile?.overrides?.port) || 0;
      if (!j.ok || !port) continue;
      const host = ['0.0.0.0', '::', '', undefined].includes(eff.host) ? '127.0.0.1' : String(eff.host);
      found.push({ id, model: String(j.plan?.model_name || ''), url: `http://${host.includes(':') ? `[${host}]` : host}:${port}` });
    } catch { /* skip broken profile */ }
  }
  return found;
}

// Lists saved Strata profiles safely (never throws).
export async function listStrataProfiles({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  let ss;
  try { ss = await serverstart(); } catch (e) {
    const cli = strataCliSync({ env, platform, home });
    return { cliFound: Boolean(cli), cli, profiles: [], error: e.message };
  }
  const cli = ss.strataCli({ env, platform, home });
  if (!cli) return { cliFound: false, cli: '', profiles: [], error: '' };
  try {
    const profiles = await ss.strataProfiles({ cli, platform });
    return { cliFound: true, cli, profiles, error: '' };
  } catch (e) {
    return { cliFound: true, cli, profiles: [], error: String(e?.message || e) };
  }
}

// The Strata model a role would use ('' when it uses an Ollama model or picks one by itself).
export function neededStrataModel(conf, role = 'reviewer') {
  const m = modelForName(conf, conf?.models?.[role] || conf?.models?.default || '');
  return isStrataModel(m) ? m : '';
}

// Strata answers and its model is loaded (/health says loaded, or the model list says so).
export async function strataReady(url, { fetchImpl = fetch, timeoutMs = 2500 } = {}) {
  if (!url) return false;
  const models = await listStrataModels(url, { fetchImpl, timeoutMs });
  if (!models.length || !models.some((m) => m.loaded)) return false;
  try {
    const r = await fetchImpl(`${String(url).replace(/\/+$/, '')}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    if (r.ok) { const j = await r.json().catch(() => null); if (j && j.loaded === false) return false; }
  } catch { /* the model list said loaded */ }
  return true;
}

// Strata is started without its model in memory, like Ollama: from a copy of the profile that loads it when it is used
// (strataLazy, lib/serverstart.js). Gives (profile) => the profile to start, for what is written into a start at sign-in.
export async function strataStartAs({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  try { const ss = await serverstart(); const cli = ss.strataCli({ env, platform, home }); return (id) => ss.strataLazySync(id, { cli, home }); } catch { return (id) => id; }
}
// The user's own profile behind that copy, for what is shown and saved.
const ownProfile = (id) => String(id || '').replace(/^comedy-/, '');
// Strata is up without its model: it loads now (POST /load), so that a review doesn't begin with minutes of waiting for its
// first word. Not waited for: strataReady says when it is there.
function loadStrata(url, fetchImpl) { Promise.resolve(fetchImpl(`${String(url).replace(/\/+$/, '')}/load`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(1800000) })).catch(() => {}); }
const strataUnloaded = async (url, { fetchImpl = fetch } = {}) => { const m = await listStrataModels(url, { fetchImpl, timeoutMs: 2500 }); return m.length > 0 && m.every((x) => x.unloaded); };

// Whether the Scheduled Task exists (Windows).
export function strataTaskExists({ exec = defaultExec, task = STRATA_TASK } = {}) {
  try { exec('schtasks.exe', ['/Query', '/TN', task]); return true; } catch { return false; }
}

// Pure builders for OS background auto-start artifacts (Windows, macOS, Linux).
export function buildWindowsStrataScript({ cli, profile, task = STRATA_TASK }) {
  const line = `"${cli}" runtime start --profile ${profile} --quiet`;
  // JScript for wscript.exe (a program with no console): runs the line hidden (0) and doesn't wait for it.
  return `// Made by ComedyAgent: starts Strata's profile "${profile}" with no window (the Scheduled Task "${task}" runs this as you).\r\nnew ActiveXObject('WScript.Shell').Run(${JSON.stringify(line)}, 0, false);\r\n`;
}

export function buildWindowsStrataTaskPs({ script, profile, task = STRATA_TASK, atLogon = true }) {
  const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const desc = atLogon
    ? `ComedyAgent runs Strata (profile ${profile}) in the background at sign-in and when a review needs a Strata model. It runs as you.`
    : `ComedyAgent starts Strata (profile ${profile}) with this when a review needs a Strata model. It runs as you.`;
  return [
    `$a = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ${q(`//B //Nologo "${script}"`)}`,
    ...(atLogon ? [
      '$t = New-ScheduledTaskTrigger -AtLogOn',
      '$t.UserId = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name',
    ] : []),
    '$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 15)',
    `Register-ScheduledTask -TaskName ${q(task)} -Action $a${atLogon ? ' -Trigger $t' : ''} -Settings $s -Description ${q(desc)} -Force | Out-Null`,
  ].join('; ');
}

export function strataLaunchAgentPath(homeDir = os.homedir()) {
  return path.join(homeDir, 'Library', 'LaunchAgents', `${STRATA_LAUNCHD_LABEL}.plist`);
}

export function buildMacOsStrataPlist({ cli, profile, logPath, atLogon = true }) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    `  <key>Label</key><string>${xmlEsc(STRATA_LAUNCHD_LABEL)}</string>`,
    '  <key>ProgramArguments</key>',
    '  <array>',
    `    <string>${xmlEsc(cli)}</string>`,
    '    <string>runtime</string>',
    '    <string>start</string>',
    '    <string>--profile</string>',
    `    <string>${xmlEsc(profile)}</string>`,
    '    <string>--quiet</string>',
    '  </array>',
    `  <key>RunAtLoad</key><${atLogon ? 'true' : 'false'}/>`,
    `  <key>StandardOutPath</key><string>${xmlEsc(logPath)}</string>`,
    `  <key>StandardErrorPath</key><string>${xmlEsc(logPath)}</string>`,
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
}

export function strataSystemdUnitPath(homeDir = os.homedir(), env = process.env) {
  return path.join(env.XDG_CONFIG_HOME || path.join(homeDir, '.config'), 'systemd', 'user', STRATA_SYSTEMD_UNIT);
}

export function strataAutostartDesktopPath(homeDir = os.homedir(), env = process.env) {
  return path.join(env.XDG_CONFIG_HOME || path.join(homeDir, '.config'), 'autostart', 'comedy-agent-strata.desktop');
}

export function buildLinuxStrataSystemdUnit({ cli, profile }) {
  const execLine = [cli, 'runtime', 'start', '--profile', profile, '--quiet'].map(qSh).join(' ');
  return [
    '[Unit]',
    'Description=ComedyAgent Strata Background Model Server',
    'After=network-online.target',
    '',
    '[Service]',
    'Type=oneshot',
    'RemainAfterExit=no',
    `ExecStart=/bin/sh -c ${JSON.stringify(execLine)}`,
    '',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');
}

export function buildLinuxStrataDesktop({ cli, profile, atLogon = true }) {
  const execLine = [cli, 'runtime', 'start', '--profile', profile, '--quiet'].map(qSh).join(' ');
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=ComedyAgent Strata',
    `Comment=Start Strata profile ${profile} in the background for ComedyAgent`,
    `Exec=/bin/sh -c ${JSON.stringify(execLine)}`,
    'Terminal=false',
    `X-GNOME-Autostart-enabled=${atLogon ? 'true' : 'false'}`,
    ...(atLogon ? [] : ['Hidden=true']),
    '',
  ].join('\n');
}

// Inspects the OS background auto-start registration for Strata (Windows Scheduled Task, macOS LaunchAgent, Linux systemd/autostart).
export function getStrataBackgroundStatus(conf = {}, {
  env = process.env, platform = process.platform, exec = defaultExec, homeDir = os.homedir(), dir = path.join(homeDir, '.comedy-agent'), task = STRATA_TASK,
} = {}) {
  const cli = strataCliSync({ env, platform, home: homeDir });
  if (platform === 'win32') {
    const scriptPath = path.join(dir, 'start-strata.js');
    let scriptProfile = '';
    try {
      const m = /--profile\s+([A-Za-z0-9._-]+)/.exec(fs.readFileSync(scriptPath, 'utf8'));
      if (m) scriptProfile = ownProfile(m[1]);
    } catch { /* no script yet */ }
    const safeTask = String(task).replace(/'/g, "''");
    let info = { exists: false, state: '', atLogon: false };
    try {
      const ps = [
        `$t = Get-ScheduledTask -TaskName '${safeTask}' -ErrorAction SilentlyContinue`,
        "if ($t) { $logon = [bool]($t.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' }); [pscustomobject]@{ exists=$true; state=$t.State.ToString(); atLogon=$logon } | ConvertTo-Json -Compress } else { [pscustomobject]@{ exists=$false; state=''; atLogon=$false } | ConvertTo-Json -Compress }",
      ].join('; ');
      const raw = exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]).trim();
      if (raw) info = JSON.parse(raw);
    } catch {
      info.exists = strataTaskExists({ exec, task });
    }
    return {
      platform: 'win32',
      kind: 'scheduled-task',
      name: task,
      cliFound: Boolean(cli),
      installed: Boolean(info.exists),
      atLogon: Boolean(info.atLogon),
      state: info.exists ? (info.state || 'Ready') : 'Not installed',
      profile: scriptProfile || conf?.strataProfile || '',
      scriptPath,
    };
  }
  if (platform === 'darwin') {
    const plistPath = strataLaunchAgentPath(homeDir);
    const exists = existsFile(plistPath);
    let atLogon = false;
    let profile = conf?.strataProfile || '';
    if (exists) {
      try {
        const xml = fs.readFileSync(plistPath, 'utf8');
        atLogon = /<key>RunAtLoad<\/key>\s*<true\s*\/>/i.test(xml);
        const m = /<string>--profile<\/string>\s*<string>([^<]+)<\/string>/i.exec(xml);
        if (m) profile = ownProfile(m[1]);
      } catch { /* ignore */ }
    }
    return {
      platform: 'darwin',
      kind: 'launchd',
      name: STRATA_LAUNCHD_LABEL,
      cliFound: Boolean(cli),
      installed: exists,
      atLogon,
      state: exists ? (atLogon ? 'Enabled (launchd)' : 'Installed (manual)') : 'Not installed',
      profile,
      plistPath,
    };
  }
  const unitPath = strataSystemdUnitPath(homeDir, env);
  const desktopPath = strataAutostartDesktopPath(homeDir, env);
  if (existsFile(unitPath)) {
    let profile = conf?.strataProfile || '';
    try {
      const m = /--profile\s+['"]?([A-Za-z0-9._-]+)/.exec(fs.readFileSync(unitPath, 'utf8'));
      if (m) profile = ownProfile(m[1]);
    } catch { /* ignore */ }
    let enabled = false;
    try {
      const out = exec('systemctl', ['--user', 'is-enabled', STRATA_SYSTEMD_UNIT]).trim();
      enabled = out === 'enabled';
    } catch { /* may be disabled or no user bus */ }
    return {
      platform: 'linux',
      kind: 'systemd-user',
      name: STRATA_SYSTEMD_UNIT,
      cliFound: Boolean(cli),
      installed: true,
      atLogon: enabled,
      state: enabled ? 'Enabled (systemd --user)' : 'Installed (systemd --user)',
      profile,
      unitPath,
    };
  }
  if (existsFile(desktopPath)) {
    let atLogon = true;
    let profile = conf?.strataProfile || '';
    try {
      const body = fs.readFileSync(desktopPath, 'utf8');
      atLogon = !/^Hidden=true/m.test(body) && !/^X-GNOME-Autostart-enabled=false/m.test(body);
      const m = /--profile\s+['"]?([A-Za-z0-9._-]+)/.exec(body);
      if (m) profile = ownProfile(m[1]);
    } catch { /* ignore */ }
    return {
      platform: 'linux',
      kind: 'autostart',
      name: 'comedy-agent-strata.desktop',
      cliFound: Boolean(cli),
      installed: true,
      atLogon,
      state: atLogon ? 'Enabled (XDG autostart)' : 'Disabled (XDG autostart)',
      profile,
      unitPath: desktopPath,
    };
  }
  return {
    platform: 'linux',
    kind: 'systemd-user',
    name: STRATA_SYSTEMD_UNIT,
    cliFound: Boolean(cli),
    installed: false,
    atLogon: false,
    state: 'Not installed',
    profile: conf?.strataProfile || '',
    unitPath,
  };
}

// Async version of getStrataBackgroundStatus so the HTTP app server never blocks its event loop on PowerShell/systemctl.
export async function getStrataBackgroundStatusAsync(conf = {}, {
  env = process.env, platform = process.platform, execAsync = defaultExecAsync, homeDir = os.homedir(), dir = path.join(homeDir, '.comedy-agent'), task = STRATA_TASK,
} = {}) {
  const cli = strataCliSync({ env, platform, home: homeDir });
  if (platform === 'win32') {
    const scriptPath = path.join(dir, 'start-strata.js');
    let scriptProfile = '';
    try {
      const m = /--profile\s+([A-Za-z0-9._-]+)/.exec(fs.readFileSync(scriptPath, 'utf8'));
      if (m) scriptProfile = ownProfile(m[1]);
    } catch { /* no script yet */ }
    const safeTask = String(task).replace(/'/g, "''");
    let info = { exists: false, state: '', atLogon: false };
    try {
      const ps = [
        `$t = Get-ScheduledTask -TaskName '${safeTask}' -ErrorAction SilentlyContinue`,
        "if ($t) { $logon = [bool]($t.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' }); [pscustomobject]@{ exists=$true; state=$t.State.ToString(); atLogon=$logon } | ConvertTo-Json -Compress } else { [pscustomobject]@{ exists=$false; state=''; atLogon=$false } | ConvertTo-Json -Compress }",
      ].join('; ');
      const raw = (await execAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps])).trim();
      if (raw) info = JSON.parse(raw);
    } catch {
      try { await execAsync('schtasks.exe', ['/Query', '/TN', task]); info.exists = true; } catch { info.exists = false; }
    }
    return {
      platform: 'win32',
      kind: 'scheduled-task',
      name: task,
      cliFound: Boolean(cli),
      installed: Boolean(info.exists),
      atLogon: Boolean(info.atLogon),
      state: info.exists ? (info.state || 'Ready') : 'Not installed',
      profile: scriptProfile || conf?.strataProfile || '',
      scriptPath,
    };
  }
  if (platform === 'darwin') {
    return getStrataBackgroundStatus(conf, { env, platform, homeDir, dir, task });
  }
  const unitPath = strataSystemdUnitPath(homeDir, env);
  if (existsFile(unitPath)) {
    let profile = conf?.strataProfile || '';
    try {
      const m = /--profile\s+['"]?([A-Za-z0-9._-]+)/.exec(fs.readFileSync(unitPath, 'utf8'));
      if (m) profile = ownProfile(m[1]);
    } catch { /* ignore */ }
    let enabled = false;
    try {
      const out = (await execAsync('systemctl', ['--user', 'is-enabled', STRATA_SYSTEMD_UNIT])).trim();
      enabled = out === 'enabled';
    } catch { /* may be disabled or no user bus */ }
    return {
      platform: 'linux',
      kind: 'systemd-user',
      name: STRATA_SYSTEMD_UNIT,
      cliFound: Boolean(cli),
      installed: true,
      atLogon: enabled,
      state: enabled ? 'Enabled (systemd --user)' : 'Installed (systemd --user)',
      profile,
      unitPath,
    };
  }
  return getStrataBackgroundStatus(conf, { env, platform, homeDir, dir, task });
}

// The profile to start: the saved one, else the one Strata serves on the address's port (or first valid profile if fallbackFirst).
async function profileFor(conf, cli, platform, { fallbackFirst = false } = {}) {
  if (conf.strataProfile) return conf.strataProfile;
  if (!cli) return '';
  const port = portOf(conf.strataUrl);
  const profiles = await (await serverstart()).strataProfiles({ cli, platform });
  return profiles.find((p) => portOf(p.url) === port)?.id || (fallbackFirst ? (profiles[0]?.id || '') : '');
}

function profileForSync(conf, cli, { exec = defaultExec, fallbackFirst = false } = {}) {
  if (conf?.strataProfile) return conf.strataProfile;
  if (!cli) return '';
  const port = portOf(conf?.strataUrl);
  const profiles = strataProfilesSync({ cli, exec });
  return profiles.find((p) => portOf(p.url) === port)?.id || (fallbackFirst ? (profiles[0]?.id || '') : '');
}

// Starts Strata when the role's model is Strata's and Strata isn't ready, and waits for it.
// Gives { needed, ready, started, how, waitedMs, error }. Never throws: the caller decides what an error means.
export async function ensureStrata(conf, {
  role = 'reviewer', env = process.env, platform = process.platform, fetchImpl = fetch, exec = defaultExec, launchImpl,
  waitMs, pollMs = 2000, log = () => {}, homeDir = os.homedir(),
} = {}) {
  const rawWait = waitMs !== undefined
    ? Number(waitMs)
    : (env.COMEDY_AGENT_STRATA_WAIT_MS !== undefined && env.COMEDY_AGENT_STRATA_WAIT_MS !== ''
      ? Number(env.COMEDY_AGENT_STRATA_WAIT_MS)
      : Number(conf?.strataWaitMs));
  const effectiveWaitMs = Number.isFinite(rawWait) && rawWait >= 0 ? Math.min(3600000, rawWait) : DEFAULT_WAIT_MS;
  const model = neededStrataModel(conf, role);
  if (!model || !conf.strataUrl) return { needed: false, ready: false, started: false };
  if (await strataReady(conf.strataUrl, { fetchImpl })) return { needed: true, ready: true, started: false };
  const where = conf.strataUrl;
  const idle = await strataUnloaded(where, { fetchImpl }); // up, without its model
  if (!idle && conf.strataAutoStart === false) return { needed: true, ready: false, started: false, error: `Strata isn't running at ${where}, and starting it is turned off in the ComedyAgent app's Settings.` };
  let asked = false; if (idle) { asked = true; loadStrata(where, fetchImpl); }
  let ss;
  try { ss = await serverstart(); } catch (e) { return { needed: true, ready: false, started: false, error: `Strata isn't running at ${where}, and ComedyAgent can't start it: ${e.message}.` }; }
  // As you: Strata's own command line. As the Windows service: the task that runs it as you.
  const cli = ss.strataCli({ env, platform });
  const profile = idle ? '' : await profileFor(conf, cli, platform);
  let how = '';
  try {
    if (idle) how = 'its server was up without the model';
    else if (cli && profile) { (launchImpl || ss.launch)({ strata: await ss.strataLazy(profile, { cli, home: homeDir }) }, { env, platform }); how = `strata runtime start --profile ${profile}`; }
    else if (platform === 'win32' && strataTaskExists({ exec })) { exec('schtasks.exe', ['/Run', '/TN', STRATA_TASK]); how = `the Scheduled Task "${STRATA_TASK}"`; }
    else {
      return { needed: true, ready: false, started: false, error: cli
        ? `Strata isn't running at ${where}, and no saved Strata profile serves that port. Save one in Strata, then pick ${model} again in the ComedyAgent app.`
        : `Strata isn't running at ${where}, and this account (${os.userInfo().username}) can't start it. Pick ${model} again in the ComedyAgent app${platform === 'win32' ? ` (it sets up the Scheduled Task "${STRATA_TASK}" that starts Strata as you)` : ''}, or start Strata yourself.` };
    }
  } catch (e) {
    return { needed: true, ready: false, started: false, error: `Strata couldn't be started (${String(e?.stderr || e?.message || e).trim().slice(0, 300)}).` };
  }
  log(idle ? `Strata is up at ${where} without a model in memory: waiting for ${model.slice('strata/'.length)} to load` : `Strata isn't running at ${where}: starting it (${how}) and waiting for ${model.slice('strata/'.length)} to load`);
  const t0 = Date.now();
  while (Date.now() - t0 < effectiveWaitMs) {
    await new Promise((r) => setTimeout(r, pollMs));
    if (!asked && await strataUnloaded(where, { fetchImpl })) { asked = true; loadStrata(where, fetchImpl); } // it answers: now its model
    if (await strataReady(where, { fetchImpl })) {
      const waitedMs = Date.now() - t0;
      log(`Strata is ready after ${Math.round(waitedMs / 1000)}s`);
      return { needed: true, ready: true, started: true, how, waitedMs };
    }
  }
  return { needed: true, ready: false, started: true, how, waitedMs: Date.now() - t0,
    error: `Strata was started (${how}) but wasn't ready after ${Math.round(effectiveWaitMs / 60000)} minutes${how.includes('Task') ? ` (the task runs only while you're signed in to Windows)` : ''}.` };
}

// Non-blocking wake-up (like Ollama): kicks off Strata in the background if not already ready or loading.
export async function wakeStrata(conf = {}, {
  env = process.env, platform = process.platform, fetchImpl = fetch, exec = defaultExec, launchImpl, task = STRATA_TASK, homeDir = os.homedir(),
} = {}) {
  const where = conf?.strataUrl || '';
  if (!where) return { ok: false, error: 'Strata URL is empty in Settings.' };
  if (await strataReady(where, { fetchImpl }) || await strataUnloaded(where, { fetchImpl })) return { ok: true, alreadyReady: true, started: false, profile: conf.strataProfile || '' };
  let ss;
  try { ss = await serverstart(); } catch (e) { return { ok: false, error: `ComedyAgent can't start Strata: ${e.message}.` }; }
  if (await ss.listening(where)) return { ok: true, loading: true, started: false, profile: conf.strataProfile || '' };
  const cli = ss.strataCli({ env, platform });
  const profile = await profileFor(conf, cli, platform, { fallbackFirst: true });
  try {
    if (cli && profile) {
      (launchImpl || ss.launch)({ strata: await ss.strataLazy(profile, { cli, home: homeDir }) }, { env, platform });
      return { ok: true, started: true, profile, how: `strata runtime start --profile ${profile}` };
    }
    if (platform === 'win32' && strataTaskExists({ exec, task })) {
      exec('schtasks.exe', ['/Run', '/TN', task]);
      return { ok: true, started: true, profile: conf.strataProfile || '', how: `Scheduled Task "${task}"` };
    }
    return {
      ok: false,
      error: cli
        ? `No saved Strata profile serves ${where}. Save a profile in Strata first.`
        : `Strata CLI was not found on this PC${platform === 'win32' ? ` and Scheduled Task "${task}" is not installed` : ''}.`,
    };
  } catch (e) {
    return { ok: false, error: `Could not start Strata: ${String(e?.stderr || e?.message || e).trim().slice(0, 300)}` };
  }
}

// Stops the managed Strata background instance cleanly.
export async function stopStrata(conf = {}, {
  env = process.env, platform = process.platform, exec = defaultExec, home = os.homedir(),
} = {}) {
  let ss;
  try { ss = await serverstart(); } catch (e) { return { ok: false, error: `ComedyAgent can't stop Strata: ${e.message}.` }; }
  const cli = ss.strataCli({ env, platform, home });
  if (!cli) return { ok: false, error: 'Strata CLI (strata) was not found on this PC.' };
  const profile = await profileFor(conf, cli, platform, { fallbackFirst: true });
  if (!profile) return { ok: false, error: 'No saved Strata profile found to stop.' };
  if (!PROFILE_ID.test(profile)) return { ok: false, error: `Invalid Strata profile name "${profile}".` };
  // Started by us it runs as the copy of the profile, started by the user as the profile itself.
  try { runCliSync(cli, ['runtime', 'stop', '--profile', ss.strataCopyId(profile), '--quiet'], { exec, timeout: 60000 }); return { ok: true, profile }; } catch { /* not running as that */ }
  try {
    runCliSync(cli, ['runtime', 'stop', '--profile', profile, '--quiet'], { exec, timeout: 60000 });
    return { ok: true, profile };
  } catch (e) {
    return { ok: false, profile, error: String(e?.stderr || e?.message || e).trim().slice(0, 300) };
  }
}

// Sets up the start for when ComedyAgent runs as someone else (the Windows runner service): saves which profile to
// start, and on Windows makes the Scheduled Task that starts it as you with no window (and at sign-in when
// strataStartOnBoot isn't turned off). Run as you (the app, the CLI). Gives { ok, profile, task, script, error }.
export async function prepareStrataStart(conf, {
  env = process.env, platform = process.platform, exec = defaultExec, homeDir = os.homedir(), dir = path.join(homeDir, '.comedy-agent'), task = STRATA_TASK,
} = {}) {
  let ss;
  try { ss = await serverstart(); } catch (e) { return { ok: false, error: `ComedyAgent can't start Strata: ${e.message}.` }; }
  const cli = ss.strataCli({ env, platform });
  if (!cli) return { ok: false, error: 'Strata’s command line (strata) was not found on this PC, so reviews can’t start Strata. Start it yourself before a review.' };
  const profile = conf?.strataProfile || await profileFor({ ...conf, strataProfile: '' }, cli, platform) || '';
  if (!profile) return { ok: false, error: `No saved Strata profile serves ${conf.strataUrl}. Save one in Strata, then pick the model again.` };
  if (platform !== 'win32') return { ok: true, profile }; // the runner runs as you there: it starts Strata itself
  const atLogon = conf?.strataStartOnBoot !== false;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const script = path.join(dir, 'start-strata.js');
    fs.writeFileSync(script, buildWindowsStrataScript({ cli, profile: await ss.strataLazy(profile, { cli, home: homeDir }), task }));
    const ps = buildWindowsStrataTaskPs({ script, profile, task, atLogon });
    exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { timeout: 60000 });
    return { ok: true, profile, task, script, atLogon };
  } catch (e) {
    return { ok: false, profile, error: `The Scheduled Task "${task}" couldn't be made (${String(e?.stderr || e?.message || e).trim().slice(0, 300)}). Reviews by the runner service can't start Strata; start it yourself before a review.` };
  }
}

// Cross-OS background auto-start registration (Windows Scheduled Task AtLogOn + on-demand wake, macOS LaunchAgent,
// Linux systemd --user service with XDG autostart fallback). Synchronous so install-service.mjs stays synchronous.
export function installStrataBackgroundServiceSync(conf = {}, {
  env = process.env, platform = process.platform, exec = defaultExec, homeDir = os.homedir(),
  dir = path.join(homeDir, '.comedy-agent'), task = STRATA_TASK, dryRun = false, startAs = (id) => id, // (strataStartAs: without the model in memory)
} = {}) {
  const cli = strataCliSync({ env, platform, home: homeDir });
  if (!cli) {
    return { ok: false, skipped: true, cliFound: false, profile: '', error: 'Strata CLI (strata) was not found on this PC.' };
  }
  const profile = profileForSync(conf, cli, { exec, fallbackFirst: true });
  if (!profile) {
    return { ok: false, skipped: true, cliFound: true, profile: '', error: `No saved Strata profile found for ${conf?.strataUrl || 'Strata'}.` };
  }
  const atLogon = conf?.strataStartOnBoot !== false;
  const starts = dryRun ? profile : startAs(profile);

  if (platform === 'win32') {
    const script = path.join(dir, 'start-strata.js');
    const scriptContent = buildWindowsStrataScript({ cli, profile: starts, task });
    const ps = buildWindowsStrataTaskPs({ script, profile, task, atLogon });
    if (dryRun) {
      return { ok: true, dryRun: true, kind: 'scheduled-task', name: task, profile, atLogon, script, ps, message: `[dry-run] Would register Scheduled Task "${task}" (${atLogon ? 'at sign-in + on-demand' : 'on-demand'}) for profile ${profile}.` };
    }
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(script, scriptContent);
      exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { timeout: 60000 });
      return { ok: true, kind: 'scheduled-task', name: task, profile, atLogon, script, message: `Registered "${task}" background task for profile ${profile}${atLogon ? ' (starts at sign-in + on-demand wake)' : ' (on-demand wake)'}.` };
    } catch (e) {
      return { ok: false, kind: 'scheduled-task', name: task, profile, atLogon, error: String(e?.stderr || e?.message || e).trim().slice(0, 300) };
    }
  }

  if (platform === 'darwin') {
    const plistPath = strataLaunchAgentPath(homeDir);
    const logPath = path.join(dir, 'strata-launch.log');
    const plist = buildMacOsStrataPlist({ cli, profile: starts, logPath, atLogon });
    if (dryRun) {
      return { ok: true, dryRun: true, kind: 'launchd', name: STRATA_LAUNCHD_LABEL, profile, atLogon, plistPath, plist, message: `[dry-run] Would install LaunchAgent ${STRATA_LAUNCHD_LABEL} for profile ${profile}.` };
    }
    try {
      fs.mkdirSync(path.dirname(plistPath), { recursive: true });
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(plistPath, plist, 'utf8');
      try { exec('launchctl', ['unload', plistPath]); } catch { /* not loaded yet */ }
      if (atLogon) exec('launchctl', ['load', '-w', plistPath]);
      return { ok: true, kind: 'launchd', name: STRATA_LAUNCHD_LABEL, profile, atLogon, plistPath, message: `Installed macOS LaunchAgent ${STRATA_LAUNCHD_LABEL} for profile ${profile}${atLogon ? ' (starts at login)' : ' (manual)'}.` };
    } catch (e) {
      return { ok: false, kind: 'launchd', name: STRATA_LAUNCHD_LABEL, profile, atLogon, plistPath, error: String(e?.stderr || e?.message || e).trim().slice(0, 300) };
    }
  }

  // Linux: systemd --user unit, with XDG autostart .desktop fallback if no user systemd bus is active.
  const unitPath = strataSystemdUnitPath(homeDir, env);
  const unit = buildLinuxStrataSystemdUnit({ cli, profile: starts });
  if (dryRun) {
    return { ok: true, dryRun: true, kind: 'systemd-user', name: STRATA_SYSTEMD_UNIT, profile, atLogon, unitPath, unit, message: `[dry-run] Would install systemd user unit ${STRATA_SYSTEMD_UNIT} for profile ${profile}.` };
  }
  try {
    fs.mkdirSync(path.dirname(unitPath), { recursive: true });
    fs.writeFileSync(unitPath, unit, 'utf8');
    exec('systemctl', ['--user', 'daemon-reload']);
    exec('systemctl', ['--user', atLogon ? 'enable' : 'disable', STRATA_SYSTEMD_UNIT]);
    return { ok: true, kind: 'systemd-user', name: STRATA_SYSTEMD_UNIT, profile, atLogon, unitPath, message: `Configured systemd user service ${STRATA_SYSTEMD_UNIT} for profile ${profile}${atLogon ? ' (starts at login)' : ' (manual)'}.` };
  } catch {
    try { fs.rmSync(unitPath, { force: true }); } catch { /* clean up partial unit before XDG fallback */ }
    try {
      const desktopPath = strataAutostartDesktopPath(homeDir, env);
      fs.mkdirSync(path.dirname(desktopPath), { recursive: true });
      fs.writeFileSync(desktopPath, buildLinuxStrataDesktop({ cli, profile: starts, atLogon }), 'utf8');
      return { ok: true, kind: 'autostart', name: 'comedy-agent-strata.desktop', profile, atLogon, unitPath: desktopPath, message: `Configured XDG autostart for Strata profile ${profile}.` };
    } catch (e) {
      return { ok: false, kind: 'systemd-user', name: STRATA_SYSTEMD_UNIT, profile, atLogon, error: String(e?.stderr || e?.message || e).trim().slice(0, 300) };
    }
  }
}

export async function installStrataBackgroundService(conf = {}, opts = {}) {
  // Resolve the profile asynchronously first so the HTTP server never blocks on sequential strataProfilesSync calls.
  let resolvedConf = conf;
  if (!conf?.strataProfile) {
    const cli = strataCliSync({ env: opts.env || process.env, platform: opts.platform || process.platform, home: opts.homeDir || os.homedir() });
    if (cli) {
      try {
        const p = await profileFor(conf, cli, opts.platform || process.platform, { fallbackFirst: true });
        if (p) resolvedConf = { ...conf, strataProfile: p };
      } catch { /* fallback to sync inside installStrataBackgroundServiceSync */ }
    }
  }
  const res = installStrataBackgroundServiceSync(resolvedConf, { ...opts, startAs: opts.startAs || await strataStartAs({ env: opts.env || process.env, platform: opts.platform || process.platform, home: opts.homeDir || os.homedir() }) });
  if (res.ok && !opts.dryRun && opts.startNow) {
    const woke = await wakeStrata({ ...resolvedConf, strataProfile: res.profile || resolvedConf.strataProfile }, opts);
    return { ...res, woke };
  }
  return res;
}

export function removeStrataBackgroundService({
  platform = process.platform, env = process.env, exec = defaultExec, homeDir = os.homedir(),
  dir = path.join(homeDir, '.comedy-agent'), task = STRATA_TASK,
} = {}) {
  if (platform === 'win32') {
    const safeTask = String(task).replace(/'/g, "''");
    try {
      exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Unregister-ScheduledTask -TaskName '${safeTask}' -Confirm:$false -ErrorAction SilentlyContinue | Out-Null`]);
    } catch { /* already absent */ }
    try { fs.rmSync(path.join(dir, 'start-strata.js'), { force: true }); } catch { /* ignore */ }
    return { ok: true, kind: 'scheduled-task', name: task, message: `Removed Scheduled Task "${task}".` };
  }
  if (platform === 'darwin') {
    const plistPath = strataLaunchAgentPath(homeDir);
    try { exec('launchctl', ['unload', plistPath]); } catch { /* ignore */ }
    try { fs.rmSync(plistPath, { force: true }); } catch { /* ignore */ }
    return { ok: true, kind: 'launchd', name: STRATA_LAUNCHD_LABEL, message: `Removed LaunchAgent ${STRATA_LAUNCHD_LABEL}.` };
  }
  const unitPath = strataSystemdUnitPath(homeDir, env);
  const desktopPath = strataAutostartDesktopPath(homeDir, env);
  try { exec('systemctl', ['--user', 'disable', STRATA_SYSTEMD_UNIT]); } catch { /* ignore */ }
  try { fs.rmSync(unitPath, { force: true }); } catch { /* ignore */ }
  try { fs.rmSync(desktopPath, { force: true }); } catch { /* ignore */ }
  try { exec('systemctl', ['--user', 'daemon-reload']); } catch { /* ignore */ }
  return { ok: true, kind: 'systemd-user', name: STRATA_SYSTEMD_UNIT, message: `Removed Strata background service (${STRATA_SYSTEMD_UNIT}).` };
}
