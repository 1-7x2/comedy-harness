// Background tasks, moved out of server.js: servers and long commands that go on while the chat does. A command the AI
// waits for is on the same list (recordCommand), so it can be seen and stopped while it runs, and read again later: the
// Terms tab shows a chat's tasks, read_tasks gives every model the list and what each printed, and lib/taskstore.js
// keeps them on disk.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { publish as publishEvent } from './runtime/event-bus.js';
import { clipEnds, hasEnded, textDecoder } from './cmdoutput.js';
import { psCommand, toPowerShell } from './shellfix.js';
import { commandEnv } from './sandbox.js';
import { chatOf } from './chatsecrets.js';
import { keepsTasks, lastLine } from './taskstore.js';
import { keyTerms } from '../public/textrules.js';
import { waitLabel } from '../public/waitplan.js';
import { asksAboutTasks, asksWhatFailed } from '../public/pasttasks.js';

// What a command does in a few words, as the model said it (its "description"): the task's title.
const titleOf = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 140);
const oneLine = (s, max) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
// "2026-12-23 14:02", in this PC's time.
const clock = (at) => { const d = new Date(at); const two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };

export function createTasks({
  ciLineAfter, clip, getPORT, getSettings, insideDir, noteSuiteRun, osSandboxed, policyFor, resolveIn, sandboxEnv,
  sandboxNetProxies, shouldUseNetProxy, sleeper, startSandboxed, store = null, chatTitle = async () => '', hide = (s) => s,
}) {
  // What runs here, and the tasks that ended last (the ones before them are read from the disk).
  const backgroundTasks = new Map();
  const ENDED_HERE = 80;

  // A task as lists and tool results carry it: without what it printed (that is asked for one at a time).
  // here: this program started it, so it can be stopped from here. hide: without what the user typed for ask_secret.
  const taskRow = (t, here = true) => ({
    id: t.id, title: hide(t.title || ''), command: hide(String(t.command || '').slice(0, 400)), cwd: t.cwd, sessionId: t.sessionId || null, kind: t.kind || 'task',
    pid: (here && t.pid) || null, status: t.status, exitCode: t.exitCode ?? null, createdAt: t.createdAt, completedAt: t.completedAt || null,
    chars: here ? (t.output || '').length : t.chars || 0, dropped: t.dropped || 0, last: hide(here ? lastLine(t.output) : t.last || ''), here, ...(t.lost ? { lost: true } : {}),
  });
  const sanitizeTask = (t, here = true) => ({ ...taskRow(t, here), command: hide(t.command || ''), output: hide(t.output || '') });
  const newestFirst = (rows) => rows.sort((a, b) => b.createdAt - a.createdAt);
  // Everything that ran in a chat, newest first: what this program knows, then what is only on the disk (from before a
  // restart, or from the terminal or a code editor).
  async function tasksOf(chat) {
    const own = [...backgroundTasks.values()].filter((t) => String(t.sessionId || '') === String(chat || '')); const ids = new Set(own.map((t) => t.id));
    const kept = store ? (await store.list(chat)).filter((t) => !ids.has(t.id)) : [];
    return newestFirst([...own.map((t) => taskRow(t)), ...kept.map((t) => taskRow(t, false))]);
  }
  // One task with what it printed, wherever it ran: here, or on the disk (this chat's first). null when there is none.
  async function findTask(id, chat = '') {
    const want = String(id || '').trim(); if (!want) return null;
    for (const name of want.startsWith('task_') ? [want] : [want, `task_${want}`]) { // (small models leave the "task_" out)
      const t = backgroundTasks.get(name) || (store ? await store.find(name, chat) : null); if (t) return t;
    }
    return null;
  }
  const isHere = (t) => backgroundTasks.get(t.id) === t;
  // One task in full, as a person sees it (the Terms tab, /tasks): what was typed for ask_secret stays hidden.
  const taskOf = async (id, chat) => { const t = await findTask(id, chat); return t && sanitizeTask(t, isHere(t)); };
  // What a tool result says about the list: the background tasks of this chat (the page and the terminal keep them).
  const chatRows = (chat) => newestFirst([...backgroundTasks.values()].filter((t) => t.kind !== 'command' && String(t.sessionId || '') === String(chat || '')).map((t) => taskRow(t)));

  function openTask({ id, command, title, cwd, sessionId, kind = 'task', child = null, output = '', stop = null }) {
    const entry = {
      id: id && backgroundTasks.get(id)?.status !== 'running' ? String(id) : `task_${crypto.randomBytes(4).toString('hex')}`,
      command, title: titleOf(title), cwd, sessionId: sessionId || null, kind, pid: child?.pid || null, status: 'running', exitCode: null,
      createdAt: Date.now(), completedAt: null, output, process: child, stop,
    };
    backgroundTasks.set(entry.id, entry); store?.save(entry);
    return entry;
  }
  const addOutput = (entry, text) => {
    entry.output += text;
    if (entry.output.length > 100_000) { entry.dropped = (entry.dropped || 0) + entry.output.length - 90_000; entry.output = entry.output.slice(-90_000); }
  };
  const said = (entry, note) => addOutput(entry, `${entry.output ? '\n' : ''}[${note}]`); // Comedy Harness's own line in a task's output
  function endTask(entry, status, exitCode) {
    if (entry.status === 'running') entry.status = status; // (one that was stopped stays that)
    entry.exitCode = exitCode ?? null; entry.completedAt = Date.now(); store?.save(entry);
    const ended = [...backgroundTasks.values()].filter((t) => t.status !== 'running'); if (ended.length <= ENDED_HERE) return;
    for (const t of ended.sort((a, b) => b.completedAt - a.completedAt).slice(ENDED_HERE)) if ((store && keepsTasks(t.sessionId)) || ended.length > 400) backgroundTasks.delete(t.id);
  }

  // A command the AI waits for, on the list from its start to its end. run: the folder's own run_command (on this PC,
  // over SSH, in WSL, in a container). It is listed once it really runs: a refused command never was. The run_command of
  // this PC says so (ctx.task.begin); the others once they print, or after a moment. Its id goes back in ctx.ranAs, so the
  // chat can point to it when what it printed is shortened (public/steer.js crumb).
  function recordCommand(run) {
    return async (args = {}, ws, ctx) => {
      if (!args?.command || ctx?.structured || ctx?.unlisted) return run(args, ws, ctx);
      const stopper = new AbortController(); const stop = () => stopper.abort(); // (Stop on the Terms tab ends the command, the turn goes on)
      if (ctx?.signal?.aborted) stop(); else ctx?.signal?.addEventListener('abort', stop, { once: true });
      let entry = null;
      // child: its program, when it runs on this PC. Closing Comedy Harness ends it (closeTasks).
      const begin = ({ cwd, child } = {}) => { entry ||= openTask({ command: args.command, title: args.description, cwd: cwd || args.cwd || ws || '', sessionId: chatOf(ctx), kind: 'command', stop }); if (child) Object.assign(entry, { process: child, pid: child.pid || null }); return entry; };
      const late = setTimeout(begin, 1200); late.unref?.();
      const never = () => { if (!entry) return; backgroundTasks.delete(entry.id); store?.remove(entry); entry = null; }; // (nothing ran after all)
      let out;
      try {
        out = await run(args, ws, { ...ctx, signal: stopper.signal, task: { begin, entry: () => entry }, onChunk: (text) => { addOutput(begin(), text); ctx?.onChunk?.(text); } });
      } catch (e) {
        clearTimeout(late); const cut = stopper.signal.aborted || !!e?.timedOut || /timed out after/.test(String(e?.message));
        if (entry && (entry.output || cut)) { said(entry, e.message); endTask(entry, cut ? 'killed' : 'error', null); } else never(); // (never: refused, or the other computer can't be reached)
        throw e;
      } finally { ctx?.signal?.removeEventListener('abort', stop); if (ctx && entry) ctx.ranAs = entry.id; }
      clearTimeout(late);
      if (out?.meta?.sleepPointer) { never(); if (ctx) delete ctx.ranAs; return out; }
      if (entry?.kind === 'task') return out; // (it goes on in the background)
      const text = String((out && typeof out === 'object' ? out.text : out) ?? ''); const code = [...text.matchAll(/^\[exit code (-?\d+)\]/gm)].at(-1)?.[1]; const slow = /\[timed out after (\d+)s/.exec(text);
      begin(); if (ctx) ctx.ranAs = entry.id;
      if (!entry.output) addOutput(entry, text.replace(/^\([^\n]*\) exit code \S+\n?/, '').replace(/^\[exit code [^\]]*\][\s\S]*$/m, '').replace(/^\(no output\)$/m, '').trim());
      if (stopper.signal.aborted) said(entry, 'stopped before it finished'); else if (slow) said(entry, `stopped: its time limit of ${slow[1]} s was reached`);
      endTask(entry, stopper.signal.aborted || slow ? 'killed' : code === '0' ? 'done' : 'error', slow || code === undefined ? null : Number(code));
      return out;
    };
  }

  // Windows: a shell that is stopped in its first seconds may be about to start its program. taskkill doesn't see that one
  // yet, and it would go on alone: it is looked for by the number of its shell, among what began while that shell was there.
  // (Windows gives the number of a program that ended to a new one, so an older or a later program can name it as well.)
  const SHELL_STARTS = 30_000; // (a busy PC takes its time, also for the search itself)
  const endLateOnes = (shells) => { const time = (ms) => `[DateTimeOffset]::FromUnixTimeMilliseconds(${ms}).LocalDateTime`; return ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter '${shells.map((c) => `ParentProcessId=${c.pid}`).join(' OR ')}' | Where-Object { ${shells.map((c) => `($_.ParentProcessId -eq ${c.pid} -and $_.CreationDate -ge ${time(c.startedAt - 1000)} -and $_.CreationDate -le ${time(c.endedAt ? c.endedAt + 1000 : Date.now())})`).join(' -or ')} } | ForEach-Object { taskkill /pid $_.ProcessId /T /F }`]; };
  // child: one program, or a list of them. wait: go on only when they are gone.
  function killProcessTree(child, { wait = false } = {}) {
    const win = process.platform === 'win32';
    const all = [child].flat().filter((c) => {
      if (!c?.pid) return false;
      // On Windows, sandboxed commands run under our native C# helper with JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE:
      // terminating the helper immediately closes the job object and kills the entire child process tree.
      if (c.osSandbox && win) { try { c.kill(); return false; } catch { /* taskkill, below */ } }
      return true;
    });
    if (!all.length) return;
    try {
      if (win) {
        // While Comedy Harness is closing, the kill has to finish before the process ends (otherwise it never runs).
        const there = all.filter((c) => !hasEnded(c)); // (one that has ended: its number may be somebody else's by now)
        const trees = [...there.flatMap((c) => ['/pid', String(c.pid)]), '/T', '/F']; const young = all.filter((c) => Date.now() - (c.startedAt || 0) < SHELL_STARTS);
        if (wait) {
          if (there.length) try { execFileSync('taskkill', trees, { windowsHide: true, stdio: 'ignore', timeout: 10_000 }); } catch { /* gone */ }
          if (young.length) execFileSync('powershell.exe', endLateOnes(young), { windowsHide: true, stdio: 'ignore', timeout: 20_000 });
        } else {
          const late = () => { if (young.length) spawn('powershell.exe', endLateOnes(young), { windowsHide: true, stdio: 'ignore' }).on('error', () => {}); };
          if (there.length) spawn('taskkill', trees, { windowsHide: true }).once('close', late); else late();
        }
      } else {
        // The whole process group (the task was started detached, as its leader); a plain kill if it was not.
        for (const c of all) { try { process.kill(-c.pid, 'SIGTERM'); } catch { try { c.kill('SIGTERM'); } catch { /* gone */ } } }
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
  // Puts a running process on the background task list (Terms tab), with what it printed so far. had: the task it is
  // already, when a command the AI waited for goes on in the background.
  function adoptTask(child, command, cwd, sessionId, initial = '', id, { title = '', had = null } = {}) {
    const entry = had || openTask({ id, command, title, cwd, sessionId, child, output: initial });
    if (had) Object.assign(had, { kind: 'task', process: child, pid: child.pid || null, output: initial, dropped: 0, stop: null });
    if (child.exitCode !== null) Object.assign(entry, { status: child.exitCode === 0 ? 'done' : 'error', exitCode: child.exitCode });
    publishEvent('task.started', { sessionId: entry.sessionId || '', id: entry.id, command: String(command).slice(0, 200) });
    const appendOut = () => { const read = textDecoder(); return (chunk) => addOutput(entry, read(chunk)); }; // (one decoder per stream: a letter can arrive in two pieces)
    child.stdout?.on('data', appendOut());
    child.stderr?.on('data', appendOut());
    child.on('error', (err) => {
      said(entry, `error: ${err.message}`);
      endTask(entry, 'error', null);
    });
    child.on('close', (code) => {
      endTask(entry, code === 0 ? 'done' : 'error', code);
      publishEvent('task.stopped', { sessionId: entry.sessionId || '', id: entry.id, status: entry.status, exitCode: code });
      sleeper.recordTask(entry); // its duration feeds the next sleep_timer's first estimate for this command
      // A full test suite can run longer than run_command's 600 s limit: its background run counts for the test gate
      // too (lib/testgate.js), with the tree at its end.
      noteSuiteRun(entry.command, entry.cwd, code, entry.createdAt, 'task').catch(() => {});
      ciLineAfter(entry.command, entry.output, code, entry.cwd).then((line) => { if (line) { addOutput(entry, `\n${line}`); store?.save(entry); } }); // a push that ran here (a long pre-push hook)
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
  // How a task went, in words: "running for 5m 30s", "done in 13s", "failed with exit code 1 after 2s".
  const wentHow = (t) => {
    const took = waitLabel((t.completedAt || Date.now()) - t.createdAt);
    if (t.status === 'running') return `running for ${took}`;
    if (t.status === 'killed') return `stopped after ${took}${t.lost ? ' (Comedy Harness closed while it ran)' : ''}`;
    return t.status === 'done' ? `done in ${took}` : `failed${t.exitCode == null ? '' : ` with exit code ${t.exitCode}`} after ${took}`;
  };
  const listLine = (t, where = '') => `- ${t.id}, ${wentHow(t)}, ${clock(t.createdAt)}${where}: ${t.title ? `${t.title} :: ` : ''}${oneLine(t.command, 160)}${t.last ? `\n    last line: ${oneLine(t.last, 120)}` : ''}`;
  // read_tasks: what ran before, for every model in every mode. A list (this chat's; with all_chats the other chats'
  // too), or one task: its command, how it ended and what it printed. It only looks.
  async function readTasks({ task_id, earlier, find, query, all_chats: everywhere, offset } = {}, sessionId) {
    find ||= query;
    if (task_id) {
      const t = await findTask(task_id, sessionId);
      if (!t) throw new Error(`There is no task "${String(task_id).slice(0, 80)}". read_tasks without task_id lists this chat's; all_chats true lists the other chats' too.`);
      const other = String(t.sessionId || '') !== String(sessionId || '') ? await chatTitle(t.sessionId).catch(() => '') : '';
      return hide(`Task ${t.id}: ${wentHow(t)}, started ${clock(t.createdAt)}${t.sessionId && String(t.sessionId) !== String(sessionId || '') ? `, in another chat${other ? ` ("${other}")` : ''}` : ''}\n${t.title ? `What: ${t.title}\n` : ''}Command: ${t.command}\nFolder: ${t.cwd || '-'}\n\n${taskLog(t, earlier)}`);
    }
    const all = everywhere === true || everywhere === 'true'; let rows = await tasksOf(sessionId); const own = rows.length;
    if (all && store) { const ids = new Set(rows.map((t) => t.id)); rows = newestFirst([...rows, ...(await store.listAll({ except: sessionId })).filter((t) => !ids.has(t.id)).map((t) => (backgroundTasks.has(t.id) ? taskRow(backgroundTasks.get(t.id)) : taskRow(t, false)))]); }
    const words = String(find || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length) {
      const has = (text) => { const low = String(text).toLowerCase(); return words.every((w) => low.includes(w)); };
      let hits = rows.filter((t) => has(`${t.title} ${t.command} ${t.last}`));
      if (!hits.length) for (const t of rows.slice(0, 200)) { const full = await findTask(t.id, t.sessionId); if (full && has(full.output)) hits.push(t); if (hits.length >= 20) break; } // (then in what they printed)
      rows = hits;
    }
    const from = Math.max(0, Math.round(Number(offset)) || 0); const page = rows.slice(from, from + 20);
    if (!page.length) return words.length ? `Nothing that ran in ${all ? 'any chat' : 'this chat'} has "${find}" in it.${all ? '' : ' all_chats true looks in the other chats too.'}` : from ? `There are only ${rows.length}.` : `Nothing has run in ${all ? 'any chat' : 'this chat'} yet.${all ? '' : ' all_chats true lists what ran in the other chats.'}`;
    const names = new Map(); for (const t of page) if (String(t.sessionId || '') !== String(sessionId || '') && !names.has(t.sessionId)) names.set(t.sessionId, await chatTitle(t.sessionId).catch(() => ''));
    return `${rows.length === 1 ? '1 command or background task' : `${rows.length} commands and background tasks`}${words.length ? ` with "${find}"` : ''} in ${all ? 'all chats' : 'this chat'}, newest first${rows.length > page.length ? ` (${from + 1} to ${from + page.length})` : ''}:\n${page.map((t) => listLine(t, names.has(t.sessionId) ? `, chat "${names.get(t.sessionId) || t.sessionId}"` : '')).join('\n')}\n\n${rows.length > from + page.length ? `More: offset ${from + page.length}. ` : ''}What one printed: read_tasks with its task_id.${!all && !own ? ' all_chats true lists the other chats\' too.' : ''}`;
  }
  // For a model that can't call read_tasks (or wouldn't), when the message asks about what ran (public/pasttasks.js): the
  // latest of this chat, and what the one the user means printed (the one their words fit best; "what failed?": one that
  // did; else the newest). When nothing ran here, only what their words fit in the other chats. '' when there is nothing.
  const ANY_TASK = new Set('command commands task tasks run ran running result results output outputs print printed log logs last previous earlier past finish finished background history exit code script'.split(' '));
  async function tasksFor(words, sessionId) {
    const terms = [...keyTerms(String(words || ''), ANY_TASK)]; const fits = (t) => { const own = `${t.title} ${t.command}`.toLowerCase(); return terms.filter((w) => own.includes(w)).length; };
    let rows = await tasksOf(sessionId); const elsewhere = !rows.length; const bad = asksWhatFailed(words); const score = (t) => fits(t) * 2 + (bad && t.status === 'error' ? 1 : 0);
    if (elsewhere) rows = store && asksAboutTasks(words) ? (await store.listAll({ except: sessionId })).filter((t) => fits(t) > 0).map((t) => taskRow(t, false)) : [];
    if (!rows.length) return '';
    const meant = rows.reduce((best, t) => (score(t) > score(best) ? t : best)); const full = await findTask(meant.id, meant.sessionId);
    return hide(`${elsewhere ? '(Nothing ran in this chat; these ran in other chats.)\n' : ''}${rows.slice(0, 12).map((t) => listLine(t)).join('\n')}${rows.length > 12 ? `\n(and ${rows.length - 12} older ones)` : ''}\n\nWhat ${meant.id} printed (${oneLine(meant.command, 100)}):\n${clipEnds(full?.output || '(nothing)', 5000)}`);
  }
  // Stop, from the Terms tab or manage_task. A command the AI waits for ends like with Stop, and the AI is told.
  function stopTask(t) {
    if (t.stop) { t.stop(); return; }
    t.status = 'killed'; t.completedAt = Date.now(); store?.save(t);
    killProcessTree(t.process);
  }
  async function runManageTask({ action = 'list', task_id, command, description, input, cwd: customCwd, earlier, timeout_seconds }, ws, sessionId, { sandbox = false, secrets = {} } = {}) {
    if (action === 'start') {
      if (!command) throw new Error('command is required to start a background task');
      const cwd = resolveIn(ws, customCwd || '.');
      if (sandbox && !insideDir(resolveIn(ws, '.'), cwd)) throw new Error(`Sandbox: ${cwd} is outside the working folder, and background tasks in this chat run inside it.`);
      const isWin = process.platform === 'win32';
      const [cmd, args] = isWin
        ? ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand(toPowerShell(command).command)]]
        : ['bash', ['-lc', command]];
      // Off Windows a task gets its own process group, so stopping it stops everything it started (killProcessTree).
      const pol = policyFor(ws);
      const pEnv = sandbox && shouldUseNetProxy(pol) ? await sandboxNetProxies.envFor({ mode: pol.internetAccess, allowlist: pol.allowlistDomains, currentSelfPort: getPORT() }).catch(() => ({})) : {};
      const wrapped = await osSandboxed(cmd, args, cwd, ws, sandbox, Object.keys(pEnv).length ? pEnv : null);
      const taskEnv = { ...(sandbox ? { ...sandboxEnv(), ...pEnv } : commandEnv(process.env, getSettings().commandSecrets)), ...(wrapped.env || {}), ...secrets };
      const child = startSandboxed(spawn(wrapped.cmd, wrapped.args, { cwd, windowsHide: true, env: taskEnv, detached: !isWin }), wrapped);
      child.stdin?.on('error', () => { /* it closed its input: send_input sees that */ });
      const entry = adoptTask(child, command, cwd, sessionId, '', task_id, { title: description });
      const id = entry.id;
      const limit = Math.min(Number(timeout_seconds) || 0, 7 * 86400);
      if (limit > 0) { const timer = setTimeout(() => { if (entry.status !== 'running') return; said(entry, `stopped: its time limit of ${limit} s was reached`); stopTask(entry); }, limit * 1000); timer.unref?.(); child.once('close', () => clearTimeout(timer)); }
      // Wait briefly so immediate startup output or syntax errors appear right away.
      await new Promise((r) => setTimeout(r, 450));
      return {
        text: `Started background task ${id} (pid=${entry.pid || '?'}, status=${entry.status})\nCWD: ${cwd}\n${limit > 0 ? `Stops by itself after ${limit} s.\n` : ''}${entry.output ? `Initial output:\n${clipEnds(entry.output, 2000)}` : '(no immediate output yet)'}`,
        meta: { task: taskRow(entry), tasks: chatRows(sessionId) },
      };
    }
    if (action === 'list') {
      // This chat's, and what still runs for another one (it can hold a port this chat needs).
      const own = await tasksOf(sessionId); const list = own.filter((t) => t.kind !== 'command'); const others = [...backgroundTasks.values()].filter((t) => t.kind !== 'command' && t.status === 'running' && String(t.sessionId || '') !== String(sessionId || '')).map((t) => taskRow(t));
      const line = (t) => `${t.id} [${t.status}] pid=${t.pid ?? '-'} :: ${t.title ? `${t.title} :: ` : ''}${oneLine(t.command, 200)}`;
      const text = [
        list.length ? `${list.slice(0, 20).map(line).join('\n')}${list.length > 20 ? `\n(… ${list.length - 20} older ones: read_tasks lists them)` : ''}` : '(no background tasks)',
        ...(others.length ? [`Running for other chats:\n${others.map(line).join('\n')}`] : []),
        ...(own.length > list.length ? [`(The ${own.length - list.length} other command${own.length - list.length === 1 ? '' : 's'} that ran in this chat: read_tasks lists them too.)`] : []),
      ].join('\n');
      return { text, meta: { tasks: chatRows(sessionId) } };
    }
    if (action === 'kill_all') { // (Stop All on the Terms tab)
      const mine = [...backgroundTasks.values()].filter((t) => t.status === 'running' && String(t.sessionId || '') === String(sessionId || '')); mine.forEach(stopTask);
      return { text: `Stopped ${mine.length} task${mine.length === 1 ? '' : 's'}.`, meta: { tasks: chatRows(sessionId) } };
    }
    if (action === 'clear') {
      const clearedIds = new Set();
      for (const [k, v] of backgroundTasks) {
        if (v.status !== 'running' && (!sessionId || String(v.sessionId || '') === String(sessionId))) {
          v.cleared = true; backgroundTasks.delete(k); clearedIds.add(k); // (cleared: a program that was stopped ends a moment later, and isn't written down again then)
        }
      }
      if (sessionId) await store?.clear(sessionId, clearedIds);
      return { text: 'Cleared finished background tasks.', meta: { tasks: chatRows(sessionId) } };
    }
    const t = await findTask(task_id, sessionId);
    if (!t) throw new Error(`Task "${task_id}" not found`);
    if (action === 'status') {
      return {
        text: `Task ${t.id} [${t.status}] exit=${t.exitCode ?? '-'}\nCommand: ${t.command}\n\n${taskLog(t, earlier)}`,
        meta: { task: taskRow(t, isHere(t)), tasks: chatRows(sessionId) },
      };
    }
    if (!isHere(t) && t.status === 'running') throw new Error(`Task ${t.id} runs in another window of Comedy Harness (the terminal or a code editor), so it can only be changed there.`);
    if (action === 'send_input') {
      if (t.status !== 'running' || !t.process?.stdin?.writable) throw new Error(`Task ${t.id} is not running or stdin is closed`);
      t.process.stdin.write(`${String(input ?? '')}\n`);
      await new Promise((r) => setTimeout(r, 300));
      return {
        text: `Sent input to ${t.id}.\nRecent output:\n${clip(t.output.slice(-3000) || '(no output)', 3000)}`,
        meta: { task: taskRow(t) },
      };
    }
    if (action === 'kill') {
      const ran = t.status === 'running'; if (ran) stopTask(t);
      return {
        text: ran ? `Killed task ${t.id} (pid=${t.pid ?? '-'})` : `Task ${t.id} had already ended (${wentHow(t)}).`,
        meta: { task: taskRow(t, isHere(t)), tasks: chatRows(sessionId) },
      };
    }
    throw new Error(`Unknown manage_task action "${action}"`);
  }

  // Rewind: it is none of this chat's any more (stopped before, when it still ran). What its program says while it ends isn't kept either.
  async function forgetTask(t) { const here = backgroundTasks.get(t.id); if (here) { here.cleared = true; backgroundTasks.delete(t.id); } await store?.remove(here || t); }

  // The chat is gone from the list, so nothing could show or stop what still runs for it.
  function stopTasksOf(chat) { for (const t of backgroundTasks.values()) if (chat && t.status === 'running' && String(t.sessionId || '') === String(chat)) stopTask(t); }
  // Comedy Harness closes: what it started goes with it, and is written down as stopped.
  function closeTasks() {
    const running = [...backgroundTasks.values()].filter((t) => t.status === 'running');
    for (const t of running) { t.status = 'killed'; t.completedAt = Date.now(); }
    killProcessTree(running.map((t) => t.process), { wait: true });
    for (const t of running) store?.saveNow(t);
    for (const t of store?.unsaved() || []) store.saveNow(t);
  }

  return {
    adoptTask, ANSI, backgroundTasks, chatRows, closeTasks, commandFolder, findTask, killProcessTree, LOCAL_URL, readTasks, recordCommand, runManageTask,
    sanitizeTask, SERVER_CMD, SERVER_UP, stopTask, forgetTask, stopTasksOf, taskOf, taskRow, tasksFor, tasksOf, taskWent: wentHow,
  };
}
