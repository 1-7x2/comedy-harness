// What runs beside a chat, moved out of server.js (lib/routes/):
//   /api/tasks, /api/sleep*, /api/running        background tasks, sleep timers, which models run where
//   /api/browser*, /api/userbrowser/*            the built-in browser, and the user's own one
//   /api/terms*, /api/open-cli, /api/ssh/check   terminals
//   /api/agents, /api/bg*, /api/automations*, /api/workflows, /api/e2e/specs
//   /api/computer/*                              the computer-use turn: its state, letting go
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { commandProblem } from '../guard.js';
import { systemNode } from '../lsp.js';
import { listWorkflows } from '../coderun.js';
import { setupBridge, removeBridge, bridgeInfo, bridgeThere, extensionVersion, writeBridgePort } from '../userbrowser.js';
import { allBrowsers, showExtensionsPage } from '../extensionspage.js';
import { madePassword } from '../tools/small.js';
import { answered } from '../ask.js';
import { listSpecs, findBrowser as e2eBrowser } from '../e2e.js';
import { parseRemote, sshRun, toRemoteUrl } from '../remote.js';
import { parseWsl, wslTerminal } from '../wsl.js';
import { parseDocker, detectContainerRuntime } from '../docker.js';
import { createHelperWorktree, finishHelperWorktree } from '../worktrees.js';
import { startBg, listBg, bgLog, stopBg, removeBg, respawnBg } from '../bgagents.js';
import { plainCli } from '../setup/commands.js';

export function createRunningRoutes({
  rewindWorld, agentsFor, APP_LAUNCH, automationsView, backgroundTasks, browserInteract, browserView, cleanTurn, cliEnv,
  commandPolicy, computerUse, dataDir, getBrowserState, getComputerP, getPORT, getSettings, isDownloadCommand,
  lastModelRef, PERMISSION_PRESETS, readBody, resolveIn, ROOT, runAutomationNow, runManageTask, running,
  sanitizeTask, saveSettings, send, serverT, sleeper, sshAskpass, syncWakeTask, taskOf, taskRow, tasksFor, tasksOf, terminals, userBrowser,
}) {
  return async function handleRunningRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    const settings = getSettings();

    // ---- Background Tasks API
    // ?sessionId= everything that ran in one chat, newest first, without the outputs; with &id= one of them in full.
    // Without a chat: the background tasks this server runs or ran last (?rows=1 leaves out what they printed).
    if (p === '/api/tasks' && m === 'GET') {
      const q = url.searchParams; const chat = q.get('sessionId') || '';
      if (q.get('id')) { const t = await taskOf(q.get('id'), chat); return t ? send(res, 200, { task: t }) : send(res, 404, { error: 'unknown task' }); }
      if (chat) return send(res, 200, { tasks: await tasksOf(chat) });
      return send(res, 200, { tasks: [...backgroundTasks.values()].filter((t) => t.kind !== 'command').sort((a, b) => b.createdAt - a.createdAt).map((t) => (q.get('rows') ? taskRow(t) : sanitizeTask(t))) });
    }
    // What ran before, as text for a model that can't look itself (public/pasttasks.js).
    if (p === '/api/tasks/about' && m === 'POST') { const b = await readBody(req); return send(res, 200, { text: await tasksFor(String(b.words || '').slice(0, 1000), String(b.sessionId || '')) }); }
    if (p === '/api/tasks' && m === 'POST') {
      const body = await readBody(req);
      if (body.action === 'start' && isDownloadCommand(body.command, body.workspace || body.cwd) && settings.permissions?.askBeforeDownload !== false && !body.confirmed) {
        return send(res, 403, { error: 'download detected: it needs confirmed: true, after the user said yes' });
      }
      // The same rules as manage_task: the denylist, the Sandbox preset and the honest-work checks (lib/guard.js).
      if (body.action === 'start' && body.command) {
        const why = commandPolicy(body.command, body.workspace, { preset: body.preset, sessionId: body.sessionId })
          || commandProblem({ id: body.sessionId, ws: body.workspace, turn: cleanTurn(body.turn), command: body.command });
        if (why) return send(res, 403, { error: why });
      }
      try {
        const r = await runManageTask(body, body.workspace, body.sessionId);
        return send(res, 200, { ok: true, output: r.text, ...(r.meta || {}) });
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }

    // ---- Rewind (public/rewind.js): what came after a message besides the chat and its files. { sessionId, since } says what there is,
    // with do: true it is taken back.
    if (p === '/api/rewind' && m === 'POST') {
      const b = await readBody(req); const o = { chat: b.sessionId, since: b.since, msgs: b.msgs, automations: b.automations };
      try { return send(res, 200, b.do === true ? await rewindWorld.undo(o) : await rewindWorld.look(o)); } catch (e) { return send(res, 400, { error: e.message }); }
    }

    // ---- Sleep timers (sleep_timer, lib/sleeper.js): the sleeping timers of a chat, so the page can draw a countdown
    // also after a reload; wake when the user sends a message or presses Wake now.
    if (p === '/api/sleep' && m === 'GET') {
      return send(res, 200, { timers: sleeper.list(url.searchParams.get('sessionId') || '') });
    }
    if (p === '/api/sleep/wake' && m === 'POST') {
      const body = await readBody(req);
      if (!body.sessionId) return send(res, 400, { error: 'sessionId is required' });
      return send(res, 200, { ok: true, woken: sleeper.wake(String(body.sessionId), body.id ? String(body.id) : '', String(body.why || 'user')) });
    }

    // ---- Interactive Browser API
    if (p === '/api/browser' && m === 'GET') {
      const sid = url.searchParams.get('sessionId') || 'default';
      const st = getBrowserState(sid);
      return send(res, 200, browserView(st));
    }
    if (p === '/api/browser' && m === 'POST') {
      const body = await readBody(req);
      try {
        const resData = await browserInteract(body, body.sessionId || 'default');
        return send(res, 200, { ok: true, output: resData.text, state: resData.state });
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }

    // ---- Live browser pane (the new engine): state, the pane's own commands, a live picture, and live input.
    if (p === '/api/browser/state' && m === 'GET') {
      const chat = url.searchParams.get('chat') || url.searchParams.get('sessionId') || 'default';
      if (global.electronBrowser?.available?.()) return send(res, 200, { ...global.electronBrowser.state(chat), available: true });
      return send(res, 200, { chatId: chat, active: '', tabs: [], available: false, legacy: browserView(getBrowserState(chat)) });
    }
    if (p === '/api/browser/cmd' && m === 'POST') {
      const body = await readBody(req);
      const chat = String(body.chat || body.sessionId || 'default');
      if (!global.electronBrowser?.available?.()) return send(res, 501, { error: 'This needs the desktop app, or Edge, Chrome or Chromium on this PC.' });
      try {
        const r = await global.electronBrowser.op(chat, String(body.op || ''), body.args || {}, { by: 'user' });
        return send(res, 200, r);
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }
    if (p === '/api/browser/frame' && m === 'GET') {
      const chat = url.searchParams.get('chat') || url.searchParams.get('sessionId') || 'default';
      const tab = url.searchParams.get('tab') || '';
      if (!global.electronBrowser?.available?.()) return send(res, 501, { error: 'This needs the desktop app, or Edge, Chrome or Chromium on this PC.' });
      try {
        const jpeg = await global.electronBrowser.frame(chat, tab, { width: Number(url.searchParams.get('w')) || 1280 });
        return send(res, 200, jpeg, { 'content-type': 'image/jpeg' });
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }
    if (p === '/api/browser/input' && m === 'POST') {
      const body = await readBody(req);
      if (!global.electronBrowser?.input) return send(res, 501, { error: 'This needs the desktop app, or Edge, Chrome or Chromium on this PC.' });
      try {
        const r = await global.electronBrowser.input(String(body.chat || 'default'), String(body.tab || ''), body);
        return send(res, 200, r);
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }

    // Which models are running where (lib/runningjobs.js): each step of a turn says so and gets the others in its folder.
    if (p === '/api/running' && m === 'POST') {
      const b = await readBody(req);
      if (b.end) { await running.end(String(b.id || '')); return send(res, 200, { ok: true }); }
      await running.beat({ ...b, by: 'app' });
      return send(res, 200, { others: b.workspace ? await running.list({ workspace: String(b.workspace), exclude: String(b.id || '') }) : [] });
    }
    if (p === '/api/running' && m === 'GET') return send(res, 200, { running: await running.list({ workspace: url.searchParams.has('workspace') ? url.searchParams.get('workspace') : null }) });

    // ---- The preview address of a chat's folder (pages the AI builds are opened there; see startPreviewServer)
    // ---- Automations (run by the server: runAutomationNow)
    if (p === '/api/automations' && m === 'GET') return send(res, 200, { automations: automationsView() });
    if (p === '/api/automations/wake' && m === 'POST') { const { on } = await readBody(req); settings.automationWake = !!on; await saveSettings(); return send(res, 200, await syncWakeTask()); }
    if (p === '/api/automations/run' && m === 'POST') {
      const { id } = await readBody(req);
      return send(res, 200, await runAutomationNow(String(id || '')));
    }
    // ---- Custom helper agents and helpers' own Git worktrees (lib/agents.js, lib/worktrees.js)
    if (p === '/api/agents' && m === 'GET') return send(res, 200, { agents: agentsFor(url.searchParams.get('workspace') || '') });

    // Background agents (lib/bgagents.js): start, list, log, stop, run again, remove.
    if (p === '/api/bg' && m === 'GET') return send(res, 200, { agents: await listBg(dataDir, { finish: (wt, message) => finishHelperWorktree({ ...wt, message }) }) });
    if (p === '/api/bg' && m === 'POST') {
      const b = await readBody(req);
      if (!String(b.prompt || '').trim()) return send(res, 400, { error: 'prompt is required' });
      try {
        let wt = null;
        if (b.isolation === 'worktree' && b.workspace) { const w = await createHelperWorktree(b.workspace, 'background'); wt = { path: w.path, root: w.root, branch: w.branch, base: w.base, repo: w.repo }; }
        const perm = PERMISSION_PRESETS.has(b.permission) ? b.permission : 'dontask';
        return send(res, 200, { ok: true, agent: await startBg({ say: serverT, data: dataDir, cli: path.join(ROOT, 'cli.js'), prompt: b.prompt, workspace: b.workspace || '', model: b.model || lastModelRef(), perm: perm === 'all' ? 'turbo' : perm, title: b.title || '', env: cliEnv(), worktree: wt, isolation: wt ? 'worktree' : '' }) });
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (p === '/api/bg/log' && m === 'GET') return send(res, 200, { text: bgLog(dataDir, url.searchParams.get('id') || '', 400) });
    if (p === '/api/bg/act' && m === 'POST') {
      const { id, action } = await readBody(req);
      try {
        if (action === 'stop') return send(res, 200, { ok: true, agent: stopBg(dataDir, id) });
        if (action === 'remove') { removeBg(dataDir, id); return send(res, 200, { ok: true }); }
        if (action === 'respawn') return send(res, 200, { ok: true, agent: await respawnBg(dataDir, id, { say: serverT, cli: path.join(ROOT, 'cli.js'), env: cliEnv() }) });
        return send(res, 400, { error: 'action is stop, remove or respawn' });
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }

    if (p === '/api/ssh/check' && m === 'POST') {
      const b = await readBody(req);
      const u = toRemoteUrl(b.path); const r = parseRemote(u);
      if (!r) return send(res, 400, { error: 'Write the SSH folder as user@host:/path/to/project (or ssh://user@host/path).' });
      try { const env = await sshAskpass.env().catch(() => null); const out = await sshRun(r, 'pwd; uname -sm 2>/dev/null', { timeout: 60000, askpass: env ? { env } : null }); return send(res, 200, { ok: out.code === 0, url: u, info: out.stdout.toString('utf8').trim().split('\n').join(' · '), error: out.code ? out.stderr.trim() : '' }); }
      catch (e) { return send(res, 200, { ok: false, url: u, error: e.message }); }
    }
    if (p === '/api/e2e/specs' && m === 'GET') { const ws = url.searchParams.get('workspace') || ''; return send(res, 200, { browser: !!e2eBrowser(), specs: ws ? listSpecs(resolveIn(ws, '.')).map((f) => path.basename(f)) : [] }); }
    if (p === '/api/userbrowser/next' && m === 'GET') {
      // Removed, and this host goes on (its browser slept, or it was removed in the terminal): it is told to end.
      if (!bridgeThere(dataDir)) { await new Promise((r) => setTimeout(r, 1000)); return send(res, 200, { commands: userBrowser.leave().commands }); }
      let cancel = null;
      res.on('close', () => cancel?.());
      const commands = await userBrowser.next({ browser: url.searchParams.get('browser'), version: url.searchParams.get('version'), id: url.searchParams.get('id'), latest: extensionVersion(dataDir) }, (fn) => { cancel = fn; });
      return send(res, 200, { commands });
    }
    if (p === '/api/userbrowser/result' && m === 'POST') { userBrowser.result(await readBody(req, 64 * 1024 * 1024)); return send(res, 200, { ok: true }); }
    if (p === '/api/userbrowser/status' && m === 'GET') return send(res, 200, { ...userBrowser.status(), ...bridgeInfo({ data: dataDir }), node: !!systemNode() });
    if (p === '/api/userbrowser/setup' && m === 'POST') {
      try { const r = setupBridge({ data: dataDir, root: ROOT, node: systemNode(), browsers: await answered(() => allBrowsers()) }); writeBridgePort(dataDir, getPORT(), APP_LAUNCH); settings.userBrowser = true; await saveSettings(); return send(res, 200, r); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    // The setup's "Set up in Chrome": the browsers found on this PC, and one of them opened on its extensions page.
    if (p === '/api/userbrowser/browsers' && m === 'GET') return send(res, 200, { browsers: (await answered(() => allBrowsers())).map(({ name, page }) => ({ name, page })) });
    if (p === '/api/made-password' && m === 'POST') return send(res, 200, { value: madePassword((await readBody(req)).id) }); // (make_password: '' once it is gone)
    if (p === '/api/userbrowser/open' && m === 'POST') { try { return send(res, 200, await showExtensionsPage(String((await readBody(req)).browser || ''), { browsers: await answered(() => allBrowsers()) })); } catch (e) { return send(res, 400, { error: e.message }); } }
    // The extension's Open app (through its host, lib/bridgehost.mjs): the desktop app brings its window to the front; the
    // browser version answers shown: false and the host opens its page in a tab.
    if (p === '/api/userbrowser/show' && m === 'POST') { const desk = typeof global.electronShowApp === 'function'; return send(res, 200, { desktop: desk, shown: desk ? !!global.electronShowApp() : false }); }
    if (p === '/api/userbrowser/remove' && m === 'POST') {
      // The setting first: whatever happens to the files, the next start must not set it up again.
      try { settings.userBrowser = false; await saveSettings(); await removeBridge({ data: dataDir, letGo: userBrowser.leave }); return send(res, 200, { ok: true }); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/terms' && m === 'GET') return send(res, 200, { status: await terminals.status(), terms: await terminals.list() });
    // The last N lines of one user terminal, ANSI-stripped and capped: the read_terminal tool and @terminal mentions.
    if (p === '/api/terms/recent' && m === 'GET') {
      const r = await terminals.recent(url.searchParams.get('id') || '', { lines: Number(url.searchParams.get('lines')) || 80, maxChars: Number(url.searchParams.get('maxChars')) || 16000 });
      return send(res, r.notFound ? 404 : 200, r);
    }
    if (p === '/api/terms' && m === 'POST') {
      const b = await readBody(req);
      // An SSH project's terminal is ssh into its folder (a real terminal asks for a password itself; without one,
      // ssh's questions come up in the app).
      const r = parseRemote(b.workspace);
      const dk = parseDocker(b.workspace);
      const wslEnv = parseWsl(b.workspace);
      let run = null;
      if (r) {
        const host = [...(r.port ? ['-p', String(r.port)] : []), r.user ? `${r.user}@${r.host}` : r.host];
        const quoted = (s) => (s ? `'${s.replace(/'/g, "'\\''")}'` : '');
        const cd = `cd ${/^\/~(\/|$)/.test(r.root) ? `"$HOME"${quoted(r.root.slice(2))}` : quoted(r.root)} && exec "${'$'}{SHELL:-sh}" -l`;
        const env = await sshAskpass.env().catch(() => null);
        const ssh = process.env.COMEDY_SSH || 'ssh';
        const [file, pre] = /.m?js$/i.test(ssh) ? [process.execPath, [ssh]] : [ssh, []];
        run = { file, args: [...pre, '-t', ...host, cd], pipeArgs: [...pre, '-T', ...host, cd], name: `ssh ${r.host}`, env: env || {} };
      } else if (dk) {
        const det = detectContainerRuntime();
        if (!det.available) return send(res, 400, { error: det.error || 'Docker or Podman isn’t installed on this PC.' });
        const [file, pre] = /\.m?js$/i.test(det.bin) ? [process.execPath, [det.bin]] : [det.bin, []];
        run = { file, args: [...pre, 'exec', '-it', '-w', dk.root, dk.container, 'sh'], pipeArgs: [...pre, 'exec', '-i', '-w', dk.root, dk.container, 'sh'], name: `${det.runtime} ${dk.container}`, env: {} };
      } else if (wslEnv) {
        run = wslTerminal(wslEnv);
      }
      try { return send(res, 200, await terminals.create({ cwd: (r || dk || wslEnv) ? '' : b.workspace ? resolveIn(b.workspace, '.') : '', cols: b.cols, rows: b.rows, run })); } catch (e) { return send(res, 500, { error: e.message }); }
    }
    if (p === '/api/terms/input' && m === 'POST') { const b = await readBody(req); return send(res, 200, { ok: await terminals.write(String(b.id || ''), String(b.data || '')) }); }
    if (p === '/api/terms/resize' && m === 'POST') { const b = await readBody(req); return send(res, 200, { ok: await terminals.resize(String(b.id || ''), b.cols, b.rows) }); }
    if (p === '/api/terms/kill' && m === 'POST') { const b = await readBody(req); return send(res, 200, { ok: await terminals.kill(String(b.id || '')) }); }
    if (p === '/api/terms/install' && m === 'POST') return send(res, 200, await terminals.install());
    if (p === '/api/terms/stream' && m === 'GET') {
      res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
      const stop = await terminals.subscribe(url.searchParams.get('id') || '', (msg) => { if (!res.writableEnded) res.write(`${JSON.stringify(msg)}\n`); });
      if (!stop) { res.end(`${JSON.stringify({ type: 'exit', code: null, gone: true })}\n`); return; }
      const beat = setInterval(() => { if (!res.writableEnded) res.write('{"type":"beat"}\n'); }, 20000);
      req.on('close', () => { clearInterval(beat); stop(); });
      return;
    }
    if (p === '/api/workflows' && m === 'GET') { const ws = url.searchParams.get('workspace') || ''; return send(res, 200, { workflows: listWorkflows(ws ? resolveIn(ws, '.') : '').map(({ file, ...x }) => x) }); }

    // ---- Open the terminal CLI in its own console window. It shares this app's chats and settings (same data folder).
    if (p === '/api/open-cli' && m === 'POST') {
      const { workspace } = await readBody(req);
      // From source the CLI sits next to server.js. The packaged app keeps its code in app.asar, which plain Node
      // can't read, so it uses the project folder's copy (the folder that holds dist\ and data\).
      const legacy = process.env.COMEDY_LEGACY_DATA;
      const cliFile = [path.join(ROOT, 'cli.js'), legacy && path.join(path.dirname(legacy), 'cli.js'), plainCli(dataDir)]
        .find((f) => f && !/\.asar([\\/]|$)/i.test(f) && fs.existsSync(f));
      if (!cliFile) return send(res, 400, { error: 'The terminal version is missing from this copy. Install Comedy Harness again to get it back.' });
      if (process.platform !== 'win32') return send(res, 400, { error: `Open a terminal and run: node "${cliFile}"` });
      const cwd = workspace && fs.existsSync(workspace) ? path.resolve(workspace) : os.homedir();
      const env = { ...process.env, COMEDY_DATA: dataDir };
      for (const k of ['COMEDY_LEGACY_DATA', 'COMEDY_EMBEDDED', 'COMEDY_PORT', 'ELECTRON_RUN_AS_NODE']) delete env[k];
      try {
        const child = spawn('cmd.exe', ['/c', 'start', 'Comedy Harness CLI', 'cmd.exe', '/k', 'node', cliFile, 'chat', '--dir', cwd], { cwd, env, detached: true, stdio: 'ignore', windowsHide: false });
        child.on('error', () => {});
        child.unref();
        return send(res, 200, { ok: true });
      } catch (e) { return send(res, 500, { error: e.message }); }
    }

    // Computer use: the page gives the screen back when its turn ends or stops; the state is for the chat's indicator.
    if (p === '/api/computer/release' && m === 'POST') {
      const { sessionId } = await readBody(req);
      if (getComputerP()) await (await computerUse()).c.release(sessionId).catch(() => {});
      return send(res, 200, { ok: true });
    }
    // The page shows an approval or a question while the AI uses the computer: the user answers it in the corner window
    // (a minimised window comes back), and their hands on the mouse meanwhile are not a take-over.
    if (p === '/api/computer/surface' && m === 'POST') {
      const { sessionId } = await readBody(req);
      if (getComputerP()) await (await computerUse()).c.surface(sessionId).catch(() => {});
      return send(res, 200, { ok: true });
    }
    if (p === '/api/computer/state' && m === 'GET') return send(res, 200, getComputerP() ? (await computerUse()).c.state() : { active: false, state: 'idle' });
    return false;
  };
}
