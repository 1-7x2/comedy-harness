// Automations: turning them on and off, keeping the PC awake for them, and the task that wakes it, moved out of server.js.
import path from 'node:path';
import { execFile } from 'node:child_process';
import { cronProblem, nextRun as nextAutomationRun } from '../public/schedule.js';

export function createAutomationTimer({
  ROOT, autoRuns, automationFolderGone, runAutomationNow, saveSettings, takeSettings = async () => {}, ring = async () => {}, live,
}) {
  async function setAutomationEnabled(id, enabled) {
    const list = live.settings.automations || [];
    const idx = list.findIndex((x) => x.id === id);
    if (idx < 0) return null;
    list[idx] = { ...list[idx], enabled: !!enabled, lastRun: Date.now() };
    live.settings.automations = list;
    await saveSettings();
    syncWakeTask().catch(() => {});
    return automationsView().find((x) => x.id === id) || list[idx];
  }
  async function deleteAutomation(id) {
    const list = live.settings.automations || [];
    const idx = list.findIndex((x) => x.id === id);
    if (idx < 0) return null;
    const [removed] = list.splice(idx, 1);
    live.settings.automations = list;
    await saveSettings();
    syncWakeTask().catch(() => {});
    return removed;
  }
  // While an automation runs in the desktop app, Windows is asked not to sleep (powerSaveBlocker).
  async function keepAwake() {
    if (!process.versions.electron || process.type !== 'browser') return null;
    try { const { powerSaveBlocker } = await import('electron'); const b = powerSaveBlocker.start('prevent-app-suspension'); return () => { try { powerSaveBlocker.stop(b); } catch { /* gone */ } }; } catch { return null; }
  }
  // Settings → Automations → "Wake the PC for automations" (automationWake): a Windows scheduled task of your own
  // (Task Scheduler\Comedy Harness\Automations, for your account only) wakes the PC at the next automation and starts
  // Comedy Harness, which then runs what is due. Updated whenever automations change; removed when there are none
  // or the setting is off.
  const WAKE_TASK = 'Comedy Harness Automations';
  async function syncWakeTask() {
    if (process.platform !== 'win32') return { ok: false, error: 'Waking the PC is only set up on Windows.' };
    if (process.env.COMEDY_WAKE_TASK === '0') return { ok: true, state: 'off', at: null }; // a test server: the task is one for the whole PC, so a throwaway copy must not touch it
    const due = (live.settings.automations || []).filter((a) => a.enabled).map((a) => nextAutomationRun(a)).filter((t) => t && t > Date.now()).sort((a, b) => a - b)[0];
    const want = !!live.settings.automationWake && !!due;
    const launcher = process.versions.electron ? { exe: process.execPath, args: '--hidden-start' } : { exe: process.execPath, args: `"${path.join(ROOT, 'server.js')}"` };
    const ps = want
      ? `$a = New-ScheduledTaskAction -Execute '${launcher.exe.replace(/['\u2018-\u201b]/g, '$&$&')}' -Argument '${launcher.args.replace(/['\u2018-\u201b]/g, '$&$&')}'; $t = New-ScheduledTaskTrigger -Once -At ([DateTime]::Parse('${new Date(due - 60000).toISOString()}')); $s = New-ScheduledTaskSettingsSet -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable; Register-ScheduledTask -TaskName '${WAKE_TASK}' -TaskPath '\\Comedy Harness\\' -Action $a -Trigger $t -Settings $s -Description 'Starts Comedy Harness for its next automation (Settings: Wake the PC for automations).' -Force | Out-Null; 'set'`
      : `if (Get-ScheduledTask -TaskName '${WAKE_TASK}' -TaskPath '\\Comedy Harness\\' -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName '${WAKE_TASK}' -TaskPath '\\Comedy Harness\\' -Confirm:$false; 'removed' } else { 'none' }`;
    return new Promise((resolve) => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, timeout: 30000 }, (err, out, errText) => resolve(err ? { ok: false, error: String(errText || err.message).trim().split('\n').pop() } : { ok: true, state: String(out).trim(), at: want ? due : null }));
    });
  }
  async function checkAutomationsNow() {
    await takeSettings(); await ring().catch((e) => console.error(`[reminders] ${e.message}`)); // (the reminders: lib/reminders.js)
    for (const a of live.settings.automations || []) {
      if (!a?.enabled || a.remind || autoRuns.has(a.id)) continue;
      const t = nextAutomationRun(a);
      if (t !== null && Date.now() >= t) runAutomationNow(a.id).catch(() => {});
    }
  }
  function automationsView() {
    return (live.settings.automations || []).map((a) => ({ ...a, nextRun: a.enabled ? nextAutomationRun(a) : null, running: autoRuns.has(a.id), folderGone: automationFolderGone(a), cronError: a.every === 'cron' ? cronProblem(a.cron) : '' }));
  }

  return { syncWakeTask, automationsView, setAutomationEnabled, deleteAutomation, keepAwake, checkAutomationsNow };
}
