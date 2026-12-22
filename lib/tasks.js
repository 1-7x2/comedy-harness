// Background tasks, moved out of server.js: servers and long commands that go on while the chat does.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { publish as publishEvent } from './runtime/event-bus.js';
import { clipEnds, textDecoder } from './cmdoutput.js';
import { toPowerShell } from './shellfix.js';
import { commandEnv } from './sandbox.js';

export function createTasks({
  ciLineAfter, clip, getPORT, getSettings, insideDir, noteSuiteRun, osSandboxed, policyFor, resolveIn, sandboxEnv,
  sandboxNetProxies, shouldUseNetProxy, sleeper, startSandboxed,
}) {
  const backgroundTasks = new Map();

  function sanitizeTask(t) {
    return {
      id: t.id,
      command: t.command,
      cwd: t.cwd,
      sessionId: t.sessionId || null,
      pid: t.pid || null,
      status: t.status,
      exitCode: t.exitCode,
      createdAt: t.createdAt,
      completedAt: t.completedAt || null,
      output: t.output || '',
    };
  }

  function killProcessTree(child, { wait = false } = {}) {
    if (!child || !child.pid) return;
    // On Windows, sandboxed commands run under our native C# helper with JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE:
    // terminating the helper immediately closes the job object and kills the entire child process tree.
    if (child.osSandbox && process.platform === 'win32') {
      try { child.kill(); return; } catch { /* fall through to taskkill */ }
    }
    try {
      if (process.platform === 'win32') {
        // While Comedy Harness is closing, the kill has to finish before the process ends (otherwise it never runs).
        if (wait) execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
        else spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      } else {
        // The whole process group (the task was started detached, as its leader); a plain kill if it was not.
        try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
      }
    } catch { /* ignore */ }
  }

  const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g; // terminal colour codes
  // The folder a command runs in: the working folder, or the one it asks for. In the Sandbox preset only inside the project.
  function commandFolder(ws, folder, sandboxed) {
    if (!folder) return resolveIn(ws, '.');
    const dir = resolveIn(ws, String(folder)); let st = null; try { st = fs.statSync(dir); } catch { /* below */ }
    if (!st?.isDirectory()) throw new Error(`cwd "${folder}" is ${st ? 'a file, not a folder' : 'not there'}. The command was not run.`);
    if (sandboxed && !insideDir(resolveIn(ws, '.'), dir)) throw new Error(`Sandbox: ${dir} is outside the working folder, and commands in this chat run inside it.`);
    return dir;
  }
  // Programs that keep running: a server-looking command, or output that says one is up (see run_command).
  const SERVER_CMD = /^\s*(?:(?:node|nodemon|bun|deno(?:\s+run)?)\s+(?!-e\b|-p\b|--eval|--print|-v\b|--version|--check|-c\b|--test)\S+|(?:npm|pnpm|yarn)\s+(?:run\s+)?(?:start|dev|serve|preview|watch)\b|npx\s+(?:serve|http-server|live-server|vite|next\s+dev|nodemon)\b|(?:vite|next\s+dev|http-server|live-server|serve)\b|python3?\s+(?:-m\s+(?:http\.server|flask|uvicorn)|\S+\.py\b)|py\s+\S+\.py\b|(?:flask\s+run|uvicorn|gunicorn|php\s+-S|dotnet\s+run|go\s+run|cargo\s+run)\b|(?:Start-Process|start)\s)/i;
  const SERVER_UP = /\b(listening|listen(?:ing)? on|running (?:at|on)|server (?:started|running|is running|ready|listening)|started (?:server|on)|ready in|ready on|compiled successfully|serving (?:at|on|http)|available on|press ctrl\+c)\b/i;
  const LOCAL_URL = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::\d{2,5})?[^\s'"<>)]*/i;
  // Puts a running process on the background task list (Terms tab), with what it printed so far.
  function adoptTask(child, command, cwd, sessionId, initial = '', id) {
    const entry = {
      id: id || `task_${crypto.randomBytes(4).toString('hex')}`,
      command,
      cwd,
      sessionId: sessionId || null,
      pid: child.pid || null,
      status: child.exitCode === null ? 'running' : 'done',
      exitCode: child.exitCode,
      createdAt: Date.now(),
      completedAt: null,
      output: initial,
      process: child,
    };
    backgroundTasks.set(entry.id, entry);
    publishEvent('task.started', { sessionId: entry.sessionId || '', id: entry.id, command: String(command).slice(0, 200) });
    const appendOut = () => { const read = textDecoder(); return (chunk) => { // (one decoder per stream: a letter can arrive in two pieces)
      entry.output += read(chunk);
      if (entry.output.length > 100_000) { entry.dropped = (entry.dropped || 0) + entry.output.length - 90_000; entry.output = entry.output.slice(-90_000); }
    }; };
    child.stdout?.on('data', appendOut());
    child.stderr?.on('data', appendOut());
    child.on('error', (err) => {
      entry.output += `\n[error: ${err.message}]`;
      entry.status = 'error';
      entry.completedAt = Date.now();
    });
    child.on('close', (code) => {
      if (entry.status !== 'killed') entry.status = code === 0 ? 'done' : 'error';
      entry.exitCode = code;
      entry.completedAt = Date.now();
      publishEvent('task.stopped', { sessionId: entry.sessionId || '', id: entry.id, status: entry.status, exitCode: code });
      sleeper.recordTask(entry); // its duration feeds the next sleep_timer's first estimate for this command
      // A full test suite can run longer than run_command's 600 s limit: its background run counts for the test gate
      // too (lib/testgate.js), with the tree at its end.
      noteSuiteRun(entry.command, entry.cwd, code, entry.createdAt, 'task').catch(() => {});
      ciLineAfter(entry.command, entry.output, code, entry.cwd).then((line) => { if (line) entry.output += `\n${line}`; }); // a push that ran here (a long pre-push hook)
    });
    return entry;
  }

  // The newest part of a task's log; earlier: 1, 2, … go back from there. Cut where a line starts.
  const TASK_PAGE = 8000;
  function taskLog(t, earlier = 0) {
    const all = t.output || ''; const page = Math.max(0, Math.round(Number(earlier)) || 0); if (!all) return '(no output yet)';
    const end = all.length - page * TASK_PAGE; if (end <= 0) return `(There is nothing that early: the log kept here has ${Math.ceil(all.length / TASK_PAGE)} part${all.length > TASK_PAGE ? 's' : ''}, 0 is the newest.)`;
    let from = Math.max(0, end - TASK_PAGE); if (from > 0) { const nl = all.indexOf('\n', from); if (nl >= 0 && nl < from + 500) from = nl + 1; }
    const before = from + (t.dropped || 0);
    return `${before ? `[${before.toLocaleString('en-US')} earlier characters${from > 0 ? `: ask with earlier ${page + 1}` : ' are no longer kept'}]\n` : ''}${all.slice(from, end)}${page ? `\n[newer output follows: earlier ${page - 1}]` : ''}`;
  }
  async function runManageTask({ action = 'list', task_id, command, input, cwd: customCwd, earlier, timeout_seconds }, ws, sessionId, { sandbox = false, secrets = {} } = {}) {
    if (action === 'start') {
      if (!command) throw new Error('command is required to start a background task');
      const cwd = resolveIn(ws, customCwd || '.');
      if (sandbox && !insideDir(resolveIn(ws, '.'), cwd)) throw new Error(`Sandbox: ${cwd} is outside the working folder, and background tasks in this chat run inside it.`);
      const isWin = process.platform === 'win32';
      const [cmd, args] = isWin
        ? ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${toPowerShell(command).command}`]]
        : ['bash', ['-lc', command]];
      // Off Windows a task gets its own process group, so stopping it stops everything it started (killProcessTree).
      const pol = policyFor(ws);
      const pEnv = sandbox && shouldUseNetProxy(pol) ? await sandboxNetProxies.envFor({ mode: pol.internetAccess, allowlist: pol.allowlistDomains, currentSelfPort: getPORT() }).catch(() => ({})) : {};
      const wrapped = await osSandboxed(cmd, args, cwd, ws, sandbox, Object.keys(pEnv).length ? pEnv : null);
      const taskEnv = { ...(sandbox ? { ...sandboxEnv(), ...pEnv } : commandEnv(process.env, getSettings().commandSecrets)), ...(wrapped.env || {}), ...secrets };
      const child = startSandboxed(spawn(wrapped.cmd, wrapped.args, { cwd, windowsHide: true, env: taskEnv, detached: !isWin }), wrapped);
      const entry = adoptTask(child, command, cwd, sessionId, '', task_id);
      const id = entry.id;
      const limit = Math.min(Number(timeout_seconds) || 0, 7 * 86400);
      if (limit > 0) { const timer = setTimeout(() => { if (entry.status !== 'running') return; entry.output += `\n[stopped: its time limit of ${limit} s was reached]`; entry.status = 'killed'; entry.completedAt = Date.now(); killProcessTree(child); }, limit * 1000); timer.unref?.(); child.once('close', () => clearTimeout(timer)); }
      // Wait briefly so immediate startup output or syntax errors appear right away.
      await new Promise((r) => setTimeout(r, 450));
      return {
        text: `Started background task ${id} (pid=${entry.pid || '?'}, status=${entry.status})\nCWD: ${cwd}\n${limit > 0 ? `Stops by itself after ${limit} s.\n` : ''}${entry.output ? `Initial output:\n${clipEnds(entry.output, 2000)}` : '(no immediate output yet)'}`,
        meta: { task: sanitizeTask(entry), tasks: [...backgroundTasks.values()].map(sanitizeTask) },
      };
    }
    if (action === 'list') {
      const list = [...backgroundTasks.values()].sort((a, b) => b.createdAt - a.createdAt).map(sanitizeTask);
      const text = list.length
        ? list.map((t) => `${t.id} [${t.status}] pid=${t.pid ?? '-'} :: ${t.command}`).join('\n')
        : '(no background tasks)';
      return { text, meta: { tasks: list } };
    }
    const t = backgroundTasks.get(task_id);
    if (!t) throw new Error(`Task "${task_id}" not found`);
    if (action === 'status') {
      return {
        text: `Task ${t.id} [${t.status}] exit=${t.exitCode ?? '-'}\nCommand: ${t.command}\n\n${taskLog(t, earlier)}`,
        meta: { task: sanitizeTask(t), tasks: [...backgroundTasks.values()].map(sanitizeTask) },
      };
    }
    if (action === 'send_input') {
      if (t.status !== 'running' || !t.process?.stdin?.writable) throw new Error(`Task ${t.id} is not running or stdin is closed`);
      t.process.stdin.write(`${String(input ?? '')}\n`);
      await new Promise((r) => setTimeout(r, 300));
      return {
        text: `Sent input to ${t.id}.\nRecent output:\n${clip(t.output.slice(-3000) || '(no output)', 3000)}`,
        meta: { task: sanitizeTask(t) },
      };
    }
    if (action === 'kill') {
      t.status = 'killed';
      t.completedAt = Date.now();
      killProcessTree(t.process);
      return {
        text: `Killed task ${t.id} (pid=${t.pid ?? '-'})`,
        meta: { task: sanitizeTask(t), tasks: [...backgroundTasks.values()].map(sanitizeTask) },
      };
    }
    if (action === 'clear') {
      for (const [k, v] of backgroundTasks) if (v.status !== 'running') backgroundTasks.delete(k);
      return { text: 'Cleared finished background tasks.', meta: { tasks: [...backgroundTasks.values()].map(sanitizeTask) } };
    }
    throw new Error(`Unknown manage_task action "${action}"`);
  }

  return {
    adoptTask, ANSI, backgroundTasks, commandFolder, killProcessTree, LOCAL_URL, runManageTask, sanitizeTask,
    SERVER_CMD, SERVER_UP,
  };
}
