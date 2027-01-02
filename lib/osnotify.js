// A notification of the system, for the terminal and the browser version. The desktop app has its own (electron/desktop.js notify), with an
// Open button. Each system gets what it has: Windows its notifications, macOS Notification Center, Linux notify-send. The words go along as
// data, never as a part of the command. COMEDY_NOTIFY_FILE: a check writes them down instead; with COMEDY_NO_REVEAL=1 nothing shows.
import { execFile } from 'node:child_process';
import fs from 'node:fs';

// (Windows shows a notification only for a program it knows: PowerShell is one on every PC.)
const WINDOWS = `$ErrorActionPreference='Stop'
[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom.XmlDocument,ContentType=WindowsRuntime]
$t=[Security.SecurityElement]::Escape($env:COMEDY_NOTE_TITLE);$b=[Security.SecurityElement]::Escape($env:COMEDY_NOTE_BODY)
$x=New-Object Windows.Data.Xml.Dom.XmlDocument;$x.LoadXml("<toast scenario='reminder'><visual><binding template='ToastGeneric'><text>$t</text><text>$b</text></binding></visual><actions><action content='OK' arguments='dismiss' activationType='system'/></actions></toast>")
$n=New-Object Windows.UI.Notifications.ToastNotification $x;if($env:COMEDY_NOTE_QUIET -eq '1'){$n.SuppressPopup=$true;$n.Tag='comedy-check'}
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show($n)`;
// The program and what it is given, for each system
export function noteCommand(title, body, { platform = process.platform, quiet = false } = {}) {
  if (platform === 'win32') return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(WINDOWS, 'utf16le').toString('base64')], env: { COMEDY_NOTE_TITLE: title, COMEDY_NOTE_BODY: body, ...(quiet ? { COMEDY_NOTE_QUIET: '1' } : {}) } };
  if (platform === 'darwin') return { file: '/usr/bin/osascript', args: ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"', '-e', 'end run', title, body] };
  return { file: 'notify-send', args: ['--app-name=Comedy Harness', '--', title, body] };
}
// -> whether the system took it
export function osNotify(title, body = '', { quiet = false, run = execFile } = {}) {
  const t = String(title || 'Comedy Harness').replace(/\s+/g, ' ').slice(0, 120); const b = String(body || '').replace(/\s+/g, ' ').slice(0, 300); const file = process.env.COMEDY_NOTIFY_FILE;
  if (file) { try { fs.appendFileSync(file, `${JSON.stringify({ title: t, body: b })}\n`); } catch { /* the check reads it */ } return Promise.resolve(true); }
  if (process.env.COMEDY_NO_REVEAL === '1' && !quiet) return Promise.resolve(false);
  const c = noteCommand(t, b, { quiet }); return new Promise((done) => { const child = run(c.file, c.args, { windowsHide: true, timeout: 20000, env: { ...process.env, ...c.env } }, (err) => done(!err)); child?.unref?.(); });
}
