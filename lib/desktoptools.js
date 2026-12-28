// Built-in desktop utility tools & system diagnostics (/doctor) for Comedy Harness.
// Clipboard read/write, visible desktop window inventory, safe application launcher, and full
// environment/toolchain health checks — zero external npm dependencies.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { listWslDistros } from './wsl.js';
import { parseSshConfig } from './environments.js';
import { probeGhCli, ghSetupGuide } from './github.js';
import { asText } from './cmdoutput.js';

function runPs(script, { input, timeout = 12000 } = {}) {
  return new Promise((resolve) => {
    const encoded = Buffer.from(`[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${script}`, 'utf16le').toString('base64');
    const ch = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { windowsHide: true });
    let out = ''; let err = ''; let done = false;
    const finish = (code) => { if (!done) { done = true; clearTimeout(t); resolve({ code: code ?? 1, out, err: err.trim() }); } };
    const t = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } finish(124); }, timeout);
    asText(ch);
    ch.stdout.on('data', (d) => { if (out.length < 200000) out += d.toString('utf8'); });
    ch.stderr.on('data', (d) => { if (err.length < 20000) err += d.toString('utf8'); });
    ch.on('error', (e) => finish(1));
    ch.on('close', finish);
    ch.stdin.on('error', () => { /* it ended before it read everything */ });
    try {
      if (input !== undefined && input !== null) ch.stdin.end(String(input));
      else ch.stdin.end();
    } catch { /* ignore */ }
  });
}

function quickExec(cmd, args, timeout = 5000) {
  return new Promise((resolve) => {
    let ch;
    try { ch = spawn(cmd, args, { windowsHide: true, env: process.env }); } catch (e) { resolve({ code: -1, out: '', err: e.message }); return; }
    let out = ''; let err = ''; let done = false;
    const finish = (code) => { if (!done) { done = true; clearTimeout(t); resolve({ code: code ?? 1, out: out.trim(), err: err.trim() }); } };
    const t = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } finish(124); }, timeout);
    asText(ch);
    ch.stdout.on('data', (d) => { if (out.length < 16000) out += d; });
    ch.stderr.on('data', (d) => { if (err.length < 8000) err += d; });
    ch.on('error', () => finish(-1));
    ch.on('close', finish);
  });
}

// A program that gets text and gives text back, whole: { code, out, err }. Code -1: it is not installed.
function runText(cmd, args, { input, timeout = 8000, max = 2_000_000 } = {}) {
  return new Promise((resolve) => {
    let ch; const writes = input !== undefined;
    // (xclip and wl-copy stay behind to hold what was copied, with our pipes open: only their first exit counts then)
    try { ch = spawn(cmd, args, { stdio: ['pipe', writes ? 'ignore' : 'pipe', writes ? 'ignore' : 'pipe'], windowsHide: true }); } catch { resolve({ code: -1, out: '', err: '' }); return; }
    const out = []; let size = 0; let err = ''; let done = false;
    const finish = (code) => { if (done) return; done = true; clearTimeout(t); resolve({ code: code ?? 1, out: Buffer.concat(out).toString('utf8'), err: err.trim() }); };
    const t = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } finish(124); }, timeout);
    ch.stdout?.on('data', (d) => { if (size < max) { out.push(d); size += d.length; } });
    ch.stderr?.on('data', (d) => { if (err.length < 8000) err += d; });
    ch.on('error', (e) => finish(e.code === 'ENOENT' ? -1 : 1));
    ch.on(writes ? 'exit' : 'close', finish);
    ch.stdin.on('error', () => { /* it ended before it read everything */ });
    ch.stdin.end(writes ? String(input) : undefined);
  });
}
// The programs that read and write the clipboard on a Mac and on Linux, the best one first: { read, write } as
// [program, ...arguments]. On Wayland the X11 ones only see what X11 programs copied, so wl-clipboard comes first.
export function clipboardPrograms(platform = process.platform, env = process.env) {
  if (platform === 'darwin') return [{ read: ['/usr/bin/pbpaste'], write: ['/usr/bin/pbcopy'] }];
  const x11 = [
    { read: ['xclip', '-selection', 'clipboard', '-o'], write: ['xclip', '-selection', 'clipboard', '-i'] },
    { read: ['xsel', '--clipboard', '--output'], write: ['xsel', '--clipboard', '--input'] },
  ];
  const wayland = { read: ['wl-paste', '--no-newline'], write: ['wl-copy'] };
  return env.WAYLAND_DISPLAY ? [wayland, ...x11] : [...x11, wayland];
}
const NO_CLIPBOARD = 'The clipboard needs one of these programs here: wl-clipboard (Wayland), xclip or xsel (X11), for example: sudo apt install wl-clipboard xclip';
async function clipboardRun(what, input) {
  for (const p of clipboardPrograms()) {
    const [cmd, ...args] = p[what];
    const r = await runText(cmd, args, { input });
    if (r.code === -1) continue; // not installed: the next one
    if (what === 'write' && r.code) throw new Error(`Could not write to the clipboard (${path.basename(cmd)} ended with code ${r.code}).`);
    // (an empty clipboard, or one with a picture in it, is an error for these programs, but not for us)
    if (what === 'read' && r.code && /display|compositor|connect/i.test(r.err)) throw new Error(`Could not read the clipboard: ${r.err.split('\n')[0]}`);
    return what === 'read' && r.code ? '' : r.out;
  }
  throw new Error(NO_CLIPBOARD);
}

export async function readClipboard() {
  if (process.versions.electron) {
    try {
      const { clipboard } = await import('electron');
      return { text: clipboard.readText() || '' };
    } catch { /* fallback */ }
  }
  if (process.platform === 'win32') {
    const r = await runPs('$t = Get-Clipboard -Raw -ErrorAction SilentlyContinue; if ($t) { [Console]::Out.Write($t) }');
    if (r.code !== 0) throw new Error(r.err || 'Could not read clipboard.');
    return { text: r.out };
  }
  return { text: await clipboardRun('read') };
}

export async function writeClipboard(text) {
  const value = String(text ?? '');
  if (process.versions.electron) {
    try {
      const { clipboard } = await import('electron');
      clipboard.writeText(value);
      return { ok: true, length: value.length };
    } catch { /* fallback */ }
  }
  if (process.platform === 'win32') {
    // Through the program's input: a command line only holds about 32,000 characters.
    const r = await runPs('$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd()); Set-Clipboard -Value ([Text.Encoding]::UTF8.GetString($bytes))', { input: Buffer.from(value, 'utf8').toString('base64') });
    if (r.code !== 0) throw new Error(r.err || 'Could not write clipboard.');
    return { ok: true, length: value.length };
  }
  await clipboardRun('write', value);
  return { ok: true, length: value.length };
}

const LIST_WINDOWS_PS = `
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class WinEnum {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
  public static List<object> List() {
    var res = new List<object>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      int len = GetWindowTextLength(h);
      if (len <= 0) return true;
      var sb = new StringBuilder(len + 1);
      GetWindowText(h, sb, sb.Capacity);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title)) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      RECT r; GetWindowRect(h, out r);
      int w = r.R - r.L; int ht = r.B - r.T;
      if (w < 40 || ht < 20) return true;
      string proc = "";
      try { proc = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
      res.Add(new { pid, process = proc, title, x = r.L, y = r.T, width = w, height = ht });
      return true;
    }, IntPtr.Zero);
    return res;
  }
}
"@
[WinEnum]::List() | ConvertTo-Json -Compress -Depth 3
`;

// The open windows. helper: the computer helper's call function (lib/computer), which knows the windows on a Mac and on
// Linux with X11. Wayland shows no program the windows of the others: the helper's error says so.
export async function listWindows({ helper = null, platform = process.platform } = {}) {
  if (platform !== 'win32') {
    if (!helper) throw new Error('The list of windows is not available here.');
    const r = await helper('windows');
    // (macOS gives the titles only to an app that may record the screen: the app's name is there either way)
    return (r?.windows || []).filter((w) => (w.title || w.process) && (w.visible || w.minimized) && !(w.width < 40 || w.height < 20))
      .map((w) => ({ pid: w.pid, process: w.process || '', title: w.title || '', x: w.x, y: w.y, width: w.width, height: w.height }));
  }
  const r = await runPs(LIST_WINDOWS_PS, { timeout: 15000 });
  if (r.code !== 0 || !r.out.trim()) return [];
  try {
    const parsed = JSON.parse(r.out.trim());
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch { return []; }
}

// A file, folder, web address or app. An app is found by name the way the Start menu finds it, brought to the front
// when it is already open (lib/apps.js), and waited for. helper: the computer helper's call function, when there is one.
export async function openApplication(target, { cwd, helper = null, ifRunning = 'focus', selfPids, signal } = {}) {
  const s = String(target || '').trim().replace(/^["'`]+|["'`]+$/g, '');
  if (!s) throw new Error('target is required.');
  if (/[;&|`$<>]/.test(s)) throw new Error('Target contains unsafe shell characters.');
  // A web address or another link a program handles (discord://, ms-settings:display, mailto:, steam://).
  if (/^[a-z][a-z0-9+.-]{1,30}:/i.test(s) && !/^[a-z]:[\\/]/i.test(s)) {
    if (process.versions.electron) {
      const { shell } = await import('electron');
      await shell.openExternal(s);
      return { ok: true, target: s, text: `Opened ${s}.` };
    }
    if (process.platform === 'win32') {
      spawn('rundll32.exe', ['url.dll,FileProtocolHandler', s], { windowsHide: true, detached: true }).unref();
      return { ok: true, target: s, text: `Opened ${s}.` };
    }
    return openWithSystem(s);
  }
  const resolved = path.isAbsolute(s) ? s : (cwd && fs.existsSync(path.join(cwd, s)) ? path.join(cwd, s) : s);
  if (path.isAbsolute(resolved) && fs.existsSync(resolved)) {
    if (process.versions.electron) {
      const { shell } = await import('electron');
      const err = await shell.openPath(resolved);
      if (err) throw new Error(err);
      return { ok: true, target: resolved, text: `Opened ${resolved}.` };
    }
    if (process.platform === 'win32') {
      const r = await runPs(`Start-Process -FilePath '${resolved.replace(/['\u2018-\u201b]/g, '$&$&')}'`, { timeout: 10000 });
      if (r.code !== 0) throw new Error(r.err || `Could not open ${s}`);
      return { ok: true, target: resolved, text: `Opened ${resolved}.` };
    }
    return openWithSystem(resolved);
  }
  const { openApp } = await import('./apps.js');
  const r = await openApp(s, { helper, ifRunning, selfPids, signal });
  return { ok: true, target: s, ...r };
}
// A file or a web address in the terminal's version on a Mac or Linux: the system's own opener.
async function openWithSystem(target) {
  // Not waited for: on some desktops xdg-open stays for as long as the program it opened. Only a quick "no" is an error.
  await new Promise((resolve, reject) => {
    const ch = spawn(process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', [target], { detached: true, stdio: 'ignore' });
    const t = setTimeout(() => { ch.unref(); resolve(); }, 1500);
    ch.once('error', (e) => { clearTimeout(t); reject(new Error(e.code === 'ENOENT' ? 'xdg-open is not installed here (package xdg-utils).' : e.message)); });
    ch.once('exit', (code) => { clearTimeout(t); if (code) reject(new Error(`Could not open ${target}`)); else resolve(); });
  });
  return { ok: true, target, text: `Opened ${target}.` };
}

// Each tool's own status says it its own way: CodeGraph, RTK and REA call it "found", and CodeGraph keeps the index of the
// project under "project". Read here, so the app and the terminal can't disagree about what is installed.
const isHere = (s) => !!(s?.found ?? s?.installed);
const ver = (v) => (v ? `v${String(v).replace(/^v/, '')}` : 'Installed');
const some = (n, one, more) => `${n} ${n === 1 ? one : more}`;
// (lib/nodump.js says it for the log)
const DUMP_WHY = { 'No C compiler on this computer': 'No C compiler on this PC', 'Xcode command line tools are not installed': 'The Xcode command line tools aren’t installed' };
const GIT_FIX = {
  win32: 'Install Git for Windows to enable diffs, branches, worktrees and PR tools.',
  darwin: 'Run `xcode-select --install` (or `brew install git`) to enable diffs, branches, worktrees and PR tools.',
  linux: 'Install Git with your package manager (`sudo apt install git`) to enable diffs, branches, worktrees and PR tools.',
};

// Comprehensive setup & environment health check (/doctor).
export async function runDoctor({
  workspace = '',
  ollamaUrl = 'http://127.0.0.1:11434',
  githubAuth = null,
  githubUseCli = true,
  codegraphStatus = null,
  rtkStatus = null,
  reaStatus = null,
  sandboxStatus = null,
  coreDumpStatus = null,
  mcpCount = 0,
  hooksCount = 0,
  skillsCount = 0,
  environmentsCount = 0,
  wsl: wslGiven = null, // (what listWslDistros says, for a check)
} = {}) {
  const checks = [];
  checks.push({ id: 'node', name: 'Node.js', status: 'ok', detail: `${process.version} (${process.platform}/${process.arch})` });

  const [gitR, gh, wsl, sshHosts, ollamaOk] = await Promise.all([
    quickExec('git', ['--version'], 4000),
    probeGhCli(true),
    wslGiven || listWslDistros(),
    Promise.resolve(parseSshConfig()),
    fetch(`${ollamaUrl.replace(/\/$/, '')}/api/version`, { signal: AbortSignal.timeout(3000) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  checks.push({
    id: 'git', name: 'Git',
    status: gitR.code === 0 ? 'ok' : 'warn',
    detail: gitR.code === 0 ? gitR.out : 'Git wasn’t found in PATH',
    fix: gitR.code === 0 ? '' : GIT_FIX[process.platform] || GIT_FIX.linux,
  });

  const useCli = githubAuth?.useCli ?? (githubUseCli !== false);
  const ghReady = gh.installed && !!gh.token;
  const ghAuthed = useCli ? ghReady : (githubAuth?.authenticated || !!gh.token);
  const setupGuide = githubAuth?.setupGuide || ghSetupGuide({
    installed: !!gh.installed,
    authenticated: !!gh.token,
    version: gh.version || '',
    bin: gh.bin || '',
    onPath: !!gh.onPath,
  });
  const win = process.platform === 'win32';
  const ghInstallFix = win
    ? 'Run `winget install --id GitHub.cli`, then `& "C:\\Program Files\\GitHub CLI\\gh.exe" auth login` (and `auth setup-git`). Optional: turn off “Use GitHub CLI (gh) by default” in Settings → Models & Keys.'
    : process.platform === 'darwin'
      ? 'Run `brew install gh`, then `gh auth login` (and `gh auth setup-git`). Optional: turn off “Use GitHub CLI (gh) by default” in Settings → Models & Keys.'
      : 'Run `sudo apt install gh`, then `gh auth login` (and `gh auth setup-git`). Optional: turn off “Use GitHub CLI (gh) by default” in Settings → Models & Keys.';
  const ghLoginFix = win && !gh.onPath
    ? 'Run `& "C:\\Program Files\\GitHub CLI\\gh.exe" auth login` (and `auth setup-git`). Optional: turn off “Use GitHub CLI (gh) by default” in Settings → Models & Keys.'
    : 'Run `gh auth login` (and `gh auth setup-git`). Optional: turn off “Use GitHub CLI (gh) by default” in Settings → Models & Keys.';
  checks.push({
    id: 'github', name: 'GitHub',
    status: ghAuthed ? 'ok' : useCli ? 'warn' : 'info',
    detail: ghAuthed
      ? `Signed in${githubAuth?.login ? ` as ${githubAuth.login}` : ''} (${githubAuth?.source === 'gh' || useCli ? 'gh CLI' : githubAuth?.source || 'token'}${gh.version ? `, gh ${gh.version}` : ''})`
      : useCli
        ? (gh.installed ? `gh ${gh.version} is installed, but not signed in (needed by default; optional in Settings)` : 'GitHub CLI (gh) isn’t installed (needed by default; optional in Settings)')
        : 'GitHub CLI is turned off in Settings: public repositories work, or add a token',
    fix: ghAuthed ? '' : useCli ? (gh.installed ? ghLoginFix : ghInstallFix) : 'Add a GitHub token in Settings → Models & Keys, or turn on GitHub CLI (`gh`).',
    ghSetup: setupGuide,
  });

  checks.push({
    id: 'ollama', name: 'Ollama',
    status: ollamaOk ? 'ok' : 'info',
    detail: ollamaOk ? `Running (${ollamaOk.version || ollamaUrl})` : `Not running at ${ollamaUrl}`,
    fix: ollamaOk ? '' : 'Start Ollama or select a cloud provider in Settings → Models & Keys.',
  });

  checks.push({
    id: 'ssh', name: 'SSH Config',
    status: sshHosts.length ? 'ok' : 'info',
    detail: sshHosts.length ? `${some(sshHosts.length, 'host', 'hosts')} in ~/.ssh/config` : 'No hosts in ~/.ssh/config',
  });

  // (WSL is a part of Windows)
  if (process.platform === 'win32') checks.push({
    id: 'wsl', name: 'WSL',
    status: wsl.available || wsl.owner ? 'ok' : 'info',
    detail: wsl.available ? `${some(wsl.distros.length, 'distribution', 'distributions')}: ${wsl.distros.map((d) => d.name).join(', ')}` : wsl.owner ? `Installed, used by ${wsl.owner}` : (wsl.error || 'Not Installed'),
    ...(wsl.owner ? { fix: wsl.error } : {}),
  });

  if (codegraphStatus) {
    const index = codegraphStatus.project || codegraphStatus; // (project is null in a chat without a folder)
    checks.push({
      id: 'codegraph', name: 'CodeGraph',
      status: isHere(codegraphStatus) ? 'ok' : 'info',
      detail: isHere(codegraphStatus)
        ? `${ver(codegraphStatus.version)}${index.indexed ? ` · indexed (${some(index.files || 0, 'file', 'files')})` : workspace ? ' · not indexed here' : ''}`
        : 'Not Installed',
    });
  }
  if (rtkStatus) {
    checks.push({
      id: 'rtk', name: 'RTK Plugin',
      status: isHere(rtkStatus) ? 'ok' : 'info',
      detail: isHere(rtkStatus) ? `${rtkStatus.version || 'Installed'} (${rtkStatus.enabled === false ? 'disabled' : 'enabled'})` : 'Not Installed',
    });
  }
  if (reaStatus) {
    // The number of tools is known once REA has listed them.
    const tools = reaStatus.toolCount ?? (Array.isArray(reaStatus.tools) ? reaStatus.tools.length : reaStatus.tools);
    checks.push({
      id: 'rea', name: 'REA',
      status: isHere(reaStatus) ? 'ok' : 'info',
      detail: isHere(reaStatus) ? `${ver(reaStatus.version)}${tools ? ` (${some(tools, 'tool', 'tools')})` : ''}` : 'Not Installed',
    });
  }
  if (sandboxStatus) {
    let sbStatus = sandboxStatus.ready ? 'ok' : 'info';
    let sbDetail = 'Not set up (optional in Settings → Permissions)';
    let sbFix = '';
    if (sandboxStatus.ready) {
      if (sandboxStatus.kind === 'user-helper' || sandboxStatus.kind === 'user') {
        if (sandboxStatus.network && sandboxStatus.hasNetUser !== false) {
          sbDetail = `Ready (${sandboxStatus.user || 'ComedySandbox'} + native helper, OS firewall network block active)`;
        } else if (sandboxStatus.needsUpgrade) {
          sbStatus = 'warn';
          sbDetail = `Ready (${sandboxStatus.user || 'ComedySandbox'} + native helper, OS firewall network block not set up yet)`;
          sbFix = 'Set the sandbox up again (Settings → Permissions, or `comedy sandbox install`), so Windows Firewall can block its internet.';
        } else if (sandboxStatus.firewallRule && !sandboxStatus.firewallEnabled) {
          sbStatus = 'warn';
          sbDetail = `Ready (${sandboxStatus.user || 'ComedySandbox'} + native helper, Windows Firewall is off, so the OS network block doesn’t work)`;
          sbFix = 'Turn on Windows Defender Firewall, so Internet Off also holds for what runs in the sandbox.';
        } else {
          sbDetail = `Ready (${sandboxStatus.user || 'ComedySandbox'} + native helper)`;
        }
      } else {
        sbDetail = `Ready (${sandboxStatus.kind || 'enabled'}${sandboxStatus.network ? ', OS network block available' : ''})`;
      }
    } else if (sandboxStatus.installed && sandboxStatus.helperReady === false) {
      sbStatus = 'warn';
      sbDetail = 'The sandbox user is there, but .NET Framework 4 (csc.exe), which builds the sandbox helper, wasn’t found';
    }
    checks.push({
      id: 'sandbox', name: 'Operating System Sandbox',
      status: sbStatus,
      detail: sbDetail,
      ...(sbFix ? { fix: sbFix } : {}),
    });
  }
  // Full core-dump protection (lib/nodump.js). Windows has no core files, so no row there.
  if (coreDumpStatus && coreDumpStatus.platform !== 'win32') {
    const hardOff = coreDumpStatus.hard === 0;
    const off = coreDumpStatus.platform === 'linux' ? (coreDumpStatus.notDumpable === true && hardOff) : hardOff;
    checks.push({
      id: 'coredump', name: 'Core Dumps',
      status: off ? 'ok' : 'info',
      detail: off
        ? (coreDumpStatus.platform === 'linux' ? 'Off (no core files, debuggers blocked)' : 'Off (core file limit 0)')
        : (DUMP_WHY[coreDumpStatus.reason] || coreDumpStatus.reason || 'On (core dumps aren’t fully blocked)'),
    });
  }

  checks.push({
    id: 'extensions', name: 'Workspace & Extensions',
    status: 'ok',
    detail: [some(environmentsCount, 'environment', 'environments'), some(mcpCount, 'MCP server', 'MCP servers'), some(hooksCount, 'hook', 'hooks'), some(skillsCount, 'skill', 'skills')].join(' · '),
  });

  const okCount = checks.filter((c) => c.status === 'ok').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  return {
    checkedAt: Date.now(),
    workspace: workspace || '',
    summary: `${okCount} ready, ${some(warnCount, 'warning', 'warnings')}`,
    checks,
  };
}
