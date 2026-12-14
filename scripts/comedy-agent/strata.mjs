// ComedyAgent starts Strata when a review (or a fix) needs a Strata model and nothing answers at Strata's address,
// then waits until the model is loaded. Strata keeps running afterwards (as Comedy Harness leaves it), so the next
// review finds it ready.
//   As you (the app, the CLI, a runner that runs as you): Strata's own `strata runtime start --profile <profile>`,
//   with no window (lib/serverstart.js).
//   As the Windows runner service (LocalSystem), which can't see your Strata: the Scheduled Task "ComedyAgent Strata",
//   made when you pick a Strata model in the app or with `cli.mjs use`. It runs as you (only while you're signed in
//   to Windows) and starts the same profile through wscript, so no window opens.
// Node built-ins only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listStrataModels } from './ollama.mjs';
import { isStrataModel, modelForName } from './config.mjs';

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
const DEFAULT_WAIT_MS = 10 * 60 * 1000; // a 35B model loads in about a minute here; a cold disk takes longer
const portOf = (u) => { try { const x = new URL(u); return Number(x.port) || (x.protocol === 'https:' ? 443 : 80); } catch { return 0; } };
const defaultExec = (file, args, opts = {}) => execFileSync(file, args, { encoding: 'utf8', windowsHide: true, timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'], ...opts });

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

// Whether the Scheduled Task exists (Windows).
export function strataTaskExists({ exec = defaultExec, task = STRATA_TASK } = {}) {
  try { exec('schtasks.exe', ['/Query', '/TN', task]); return true; } catch { return false; }
}

// The profile to start: the saved one, else the one Strata serves on the address's port.
async function profileFor(conf, cli, platform) {
  if (conf.strataProfile) return conf.strataProfile;
  if (!cli) return '';
  const port = portOf(conf.strataUrl);
  return (await (await serverstart()).strataProfiles({ cli, platform })).find((p) => portOf(p.url) === port)?.id || '';
}

// Starts Strata when the role's model is Strata's and Strata isn't ready, and waits for it.
// Gives { needed, ready, started, how, waitedMs, error }. Never throws: the caller decides what an error means.
export async function ensureStrata(conf, {
  role = 'reviewer', env = process.env, platform = process.platform, fetchImpl = fetch, exec = defaultExec, launchImpl,
  waitMs = Number(env.COMEDY_AGENT_STRATA_WAIT_MS) || DEFAULT_WAIT_MS, pollMs = 2000, log = () => {},
} = {}) {
  const model = neededStrataModel(conf, role);
  if (!model || !conf.strataUrl) return { needed: false, ready: false, started: false };
  if (await strataReady(conf.strataUrl, { fetchImpl })) return { needed: true, ready: true, started: false };
  const where = conf.strataUrl;
  if (conf.strataAutoStart === false) return { needed: true, ready: false, started: false, error: `Strata isn't running at ${where}, and starting it is turned off in the ComedyAgent app's Settings.` };
  let ss;
  try { ss = await serverstart(); } catch (e) { return { needed: true, ready: false, started: false, error: `Strata isn't running at ${where}, and ComedyAgent can't start it: ${e.message}.` }; }
  // As you: Strata's own command line. As the Windows service: the task that runs it as you.
  const cli = ss.strataCli({ env, platform });
  const profile = await profileFor(conf, cli, platform);
  let how = '';
  try {
    if (cli && profile) { (launchImpl || ss.launch)({ strata: profile }, { env, platform }); how = `strata runtime start --profile ${profile}`; }
    else if (platform === 'win32' && strataTaskExists({ exec })) { exec('schtasks.exe', ['/Run', '/TN', STRATA_TASK]); how = `the Scheduled Task "${STRATA_TASK}"`; }
    else {
      return { needed: true, ready: false, started: false, error: cli
        ? `Strata isn't running at ${where}, and no saved Strata profile serves that port. Save one in Strata, then pick ${model} again in the ComedyAgent app.`
        : `Strata isn't running at ${where}, and this account (${os.userInfo().username}) can't start it. Pick ${model} again in the ComedyAgent app${platform === 'win32' ? ` (it sets up the Scheduled Task "${STRATA_TASK}" that starts Strata as you)` : ''}, or start Strata yourself.` };
    }
  } catch (e) {
    return { needed: true, ready: false, started: false, error: `Strata couldn't be started (${String(e?.stderr || e?.message || e).trim().slice(0, 300)}).` };
  }
  log(`Strata isn't running at ${where}: starting it (${how}) and waiting for ${model.slice('strata/'.length)} to load`);
  const t0 = Date.now();
  while (Date.now() - t0 < waitMs) {
    await new Promise((r) => setTimeout(r, pollMs));
    if (await strataReady(where, { fetchImpl })) {
      const waitedMs = Date.now() - t0;
      log(`Strata is ready after ${Math.round(waitedMs / 1000)}s`);
      return { needed: true, ready: true, started: true, how, waitedMs };
    }
  }
  return { needed: true, ready: false, started: true, how, waitedMs: Date.now() - t0,
    error: `Strata was started (${how}) but wasn't ready after ${Math.round(waitMs / 60000)} minutes${how.includes('Task') ? ` (the task runs only while you're signed in to Windows)` : ''}.` };
}

// Sets up the start for when ComedyAgent runs as someone else (the Windows runner service): saves which profile to
// start, and on Windows makes the Scheduled Task that starts it as you with no window. Run as you (the app, the CLI).
// Gives { ok, profile, task, script, error }.
export async function prepareStrataStart(conf, {
  env = process.env, platform = process.platform, exec = defaultExec, dir = path.join(os.homedir(), '.comedy-agent'), task = STRATA_TASK,
} = {}) {
  let ss;
  try { ss = await serverstart(); } catch (e) { return { ok: false, error: `ComedyAgent can't start Strata: ${e.message}.` }; }
  const cli = ss.strataCli({ env, platform });
  if (!cli) return { ok: false, error: 'Strata’s command line (strata) was not found on this PC, so reviews can’t start Strata. Start it yourself before a review.' };
  const profile = await profileFor({ ...conf, strataProfile: '' }, cli, platform) || conf.strataProfile;
  if (!profile) return { ok: false, error: `No saved Strata profile serves ${conf.strataUrl}. Save one in Strata, then pick the model again.` };
  if (platform !== 'win32') return { ok: true, profile }; // the runner runs as you there: it starts Strata itself
  try {
    fs.mkdirSync(dir, { recursive: true });
    const script = path.join(dir, 'start-strata.js');
    const line = `"${cli}" runtime start --profile ${profile} --quiet`;
    // JScript for wscript.exe (a program with no console): runs the line hidden (0) and doesn't wait for it.
    fs.writeFileSync(script, `// Made by ComedyAgent: starts Strata's profile "${profile}" with no window (the Scheduled Task "${task}" runs this as you).\r\nnew ActiveXObject('WScript.Shell').Run(${JSON.stringify(line)}, 0, false);\r\n`);
    const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
    const ps = [
      `$a = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ${q(`//B //Nologo "${script}"`)}`,
      "$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)",
      `Register-ScheduledTask -TaskName ${q(task)} -Action $a -Settings $s -Description ${q(`ComedyAgent starts Strata (profile ${profile}) with this when a review needs a Strata model. It runs as you.`)} -Force | Out-Null`,
    ].join('; ');
    exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { timeout: 60000 });
    return { ok: true, profile, task, script };
  } catch (e) {
    return { ok: false, profile, error: `The Scheduled Task "${task}" couldn't be made (${String(e?.stderr || e?.message || e).trim().slice(0, 300)}). Reviews by the runner service can't start Strata; start it yourself before a review.` };
  }
}
