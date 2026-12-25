// What keeps the app and its helpers in order, moved out of server.js (lib/routes/):
//   /api/self-update*, /api/update-all, /api/downloads*   updates, and what is being downloaded
//   /api/ide*, /api/trust, /api/keyring/status            IDE connections, trusted folders, where keys are kept
//   /api/sandbox/*, /api/lsp/*, /api/codetools/install    the Windows sandbox and the code-intelligence programs
//   /api/rtk, /api/codegraph*, /api/rea/*, /api/ffmpeg    the other programs it can use
//   /api/net, /api/workfolders/ensure, /api/support/bundle, /api/support/crash-log
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ffmpegMegabytes, findFfmpeg } from '../media/ffmpeg.js';
import { reaStatus } from '../rea.js';
import { answered } from '../ask.js';
import { lspStatus, ensureServers } from '../lsp.js';
import { detectFormatters, isAutoFormatEnabled } from '../formatter.js';
import { detectIdes, registerIde, unregisterIde, extensionInstallCommand, installObsidianPlugin } from '../ideconnect.js';
import { revealExisting } from '../reveal.js';
import { sandboxStatus, installSandbox, uninstallSandbox, cleanupSandboxGrants, buildSandboxHelper } from '../sandbox.js';
import { rtkStatus, rtkGain } from '../rtk.js';
import { codegraphStatus, codegraphIndex, codegraphRemove } from '../codegraph.js';
import { keyringStatus } from '../secrets.js';
import { codeToolsStatus, ensureCodeTools } from '../codetools.js';
import { downloadsState, waitDownloads, dismissDownload, withDownload } from '../downloads.js';

export function createUpkeepRoutes({
  codeToolsAutoOn, confirmReleaseUpdate, dataDir, getSettings, getWorkspaceTrust, ideAgentSpec, ideList, ideSelfTest,
  localWs, netWatch, readBody, reaToolList, resolveIn, revealPath, runSelfUpdate, sandboxSelfTest, saveSettings,
  selfUpdateState, send, setUpWorkFolders, setWorkspaceTrust, sharedFoldersMine, supportBundle, trustStore,
  updateAll, updatePlan,
}) {
  return async function handleUpkeepRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    const settings = getSettings();

    // ---- Update button (lib/selfupdate.js) and the offline notice (lib/netcheck.js, public/offline.js)
    if (p === '/api/self-update' && m === 'GET') {
      try { return send(res, 200, await selfUpdateState({ force: url.searchParams.get('force') === '1' })); }
      catch (e) { return send(res, 200, { state: 'unknown', error: e.message }); }
    }
    if (p === '/api/self-update/run' && m === 'POST') {
      try { return send(res, 200, await runSelfUpdate()); }
      catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/self-update/plan' && m === 'GET') {
      try {
        const st = await selfUpdateState({ force: url.searchParams.get('force') === '1' });
        return send(res, 200, { ok: true, mode: st.mode || 'source', state: st.state, plan: st.plan || null, blocker: st.blocker || '', blockerText: st.blockerText || '', remote: st.remote || null });
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (p === '/api/self-update/confirm' && m === 'POST') {
      const b = await readBody(req);
      try { return send(res, 200, await confirmReleaseUpdate({ confirm: b.confirm === true, tag: String(b.tag || ''), installDir: String(b.installDir || '') })); }
      catch (e) { return send(res, 400, { ok: false, error: e.message }); }
    }
    // ---- Workspace trust (Step 38, lib/trust.js) & OS keyring status (lib/secrets.js)
    if (p === '/api/trust' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || '';
      if (!ws) return send(res, 200, { folders: trustStore.list() });
      return send(res, 200, { ...getWorkspaceTrust(ws), folders: trustStore.list() });
    }
    if (p === '/api/trust' && m === 'POST') {
      const b = await readBody(req);
      if (!b.workspace) return send(res, 400, { error: 'workspace is required' });
      try {
        const nextState = b.action === 'revoke' ? 'untrusted' : String(b.state || 'trusted');
        const r = setWorkspaceTrust(b.workspace, nextState, { persistRestricted: b.persist !== false });
        return send(res, 200, { ok: true, ...r });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/keyring/status' && m === 'GET') {
      return send(res, 200, keyringStatus());
    }
    if (p === '/api/ffmpeg' && m === 'GET') return send(res, 200, { ready: !!findFfmpeg(), megabytes: ffmpegMegabytes() }); // (the approval card of edit_media says so when it has to be downloaded)
    if (p === '/api/net' && m === 'GET') {
      return send(res, 200, await netWatch.get(url.searchParams.get('force') === '1'));
    }
    // ---- IDE Connection (ACP): the IDEs found, connect / disconnect one, the ACP Client extension, the self-test
    if (p === '/api/ide' && m === 'GET') {
      try { return send(res, 200, await ideList()); } catch (e) { return send(res, 200, { error: e.message, targets: [] }); }
    }
    if (p === '/api/ide/connect' && m === 'POST') {
      const b = await readBody(req);
      try {
        const spec = ideAgentSpec();
        if (spec.error) return send(res, 200, { error: spec.error });
        const t = (await detectIdes({ agent: spec })).find((x) => x.id === b.id && x.detected);
        if (!t) return send(res, 200, { error: 'That IDE wasn’t found on this PC.' });
        const r = b.remove ? await unregisterIde(t, spec) : await registerIde(t, spec);
        return send(res, 200, { ...r, ...(await ideList()) });
      } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/ide/extension' && m === 'POST') {
      // A download (the ACP Client extension from the editor's marketplace, or Obsidian's Agent Client plugin from
      // GitHub): the page asks first, every time. Then it connects, and answers with the fresh list.
      const b = await readBody(req);
      try {
        const spec = ideAgentSpec();
        const t = spec.error ? null : (await detectIdes({ agent: spec })).find((x) => x.id === b.id && x.detected);
        if (t?.family === 'obsidian') {
          const inst = await withDownload({ name: 'Agent Client (Obsidian)', kind: 'ide', from: 'github.com', step: 'install' }, async (d) => {
            const x = await installObsidianPlugin(t);
            if (!x.ok) d.fail(x.message);
            return x;
          });
          if (!inst.ok) return send(res, 200, { error: inst.message });
          const t2 = (await detectIdes({ agent: spec })).find((x) => x.id === b.id);
          const reg = t2 ? await registerIde(t2, spec) : null;
          if (reg && !reg.ok) return send(res, 200, { error: reg.message });
          return send(res, 200, { ok: true, registered: reg, restrictedMode: inst.restrictedMode, version: inst.version, ...(await ideList()) });
        }
        const cmd = extensionInstallCommand(t);
        if (!cmd) return send(res, 200, { error: 'This editor’s command line wasn’t found, so the extension can’t be installed from here. Install “ACP Client” from its Extensions view.' });
        const r = await new Promise((resolve) => {
          const useShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd.command);
          const child = useShell
            ? spawn(`"${cmd.command}" ${cmd.args.join(' ')}`, { shell: true, windowsHide: true, stdio: 'ignore' })
            : spawn(cmd.command, cmd.args, { windowsHide: true, stdio: 'ignore' });
          const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } resolve(-1); }, 120000);
          child.on('error', () => { clearTimeout(timer); resolve(-1); });
          child.on('exit', (code) => { clearTimeout(timer); resolve(code); });
        });
        if (r !== 0) return send(res, 200, { error: 'The extension didn’t install. Try it from the editor’s Extensions view (search “ACP Client”).' });
        const t2 = (await detectIdes({ agent: spec })).find((x) => x.id === b.id);
        const reg = t2 ? await registerIde(t2, spec) : null;
        return send(res, 200, { ok: true, registered: reg, ...(await ideList()) });
      } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/ide/test' && m === 'POST') return send(res, 200, await ideSelfTest());

    // Reverse Engineer Anything: status, and its tools for the AI's catalog (listed once, then from the cache).
    if (p === '/api/rea/status' && m === 'GET') return send(res, 200, await answered(() => reaStatus(settings)));
    if (p === '/api/rea/tools' && m === 'GET') return send(res, 200, await reaToolList(url.searchParams.get('refresh') === '1'));
    // RTK (lib/rtk.js): compresses command output before the model reads it. On by default when it is installed;
    // Settings → RTK turns it off. gain is what it has saved so far, for the settings page.
    // ?gain=0: only whether it is there (the savings table takes RTK a few seconds; the Plugins tab asks for it)
    if (p === '/api/rtk' && m === 'GET') return send(res, 200, { ...(await answered(rtkStatus)), enabled: settings.customizations?.rtk?.enabled !== false, gain: url.searchParams.get('gain') === '0' ? '' : await rtkGain() });
    if (p === '/api/rtk' && m === 'POST') {
      const { enabled } = await readBody(req);
      settings.customizations.rtk = { enabled: !!enabled };
      await saveSettings();
      return send(res, 200, { ...rtkStatus(), enabled: !!enabled, gain: await rtkGain() });
    }
    // CodeGraph (lib/codegraph.js), built in: its status, and (only when the user asks) building or removing the index.
    // Errors are codes the page translates: no-folder, remote, home, not-installed, failed (with codegraph's last lines).
    if (p === '/api/codegraph' && m === 'GET') return send(res, 200, await codegraphStatus(url.searchParams.get('workspace') || ''));
    if (p === '/api/codegraph/index' && m === 'POST') {
      const { workspace, rebuild } = await readBody(req);
      const ac = new AbortController();
      res.on('close', () => { if (!res.writableFinished) ac.abort(); }); // the page went away: stop indexing
      try { return send(res, 200, await codegraphIndex(workspace || '', { rebuild: !!rebuild, signal: ac.signal })); }
      catch (e) { return send(res, 400, { error: e.code || 'failed', detail: e.detail || '' }); }
    }
    if (p === '/api/codegraph/remove' && m === 'POST') {
      const { workspace } = await readBody(req);
      try { return send(res, 200, await codegraphRemove(workspace || '')); }
      catch (e) { return send(res, 400, { error: e.code || 'failed', detail: e.detail || '' }); }
    }

    // ---- Update all (updateAll): what it would do (and download), then doing it.
    if (p === '/api/update-all' && m === 'GET') return send(res, 200, updatePlan(url.searchParams.get('workspace') || ''));
    if (p === '/api/update-all' && m === 'POST') { const { workspace, downloads } = await readBody(req); return send(res, 200, await updateAll(String(workspace || ''), { downloads: !!downloads })); }

    // Show a path in File Explorer: a folder opens, a file is selected in its folder (never run).
    // Language servers (lib/lsp.js): which are here, and installing them (a download: the app asks first).
    // Terminals (lib/terms.js). The output comes as a stream of JSON lines; what you type goes to /input.
    // The user's own browser (lib/userbrowser.js): the bridge host's long request and the browser's answers, and
    // setting the bridge up (the extension folder, the host, the browsers' registry keys) or removing it.
    // The operating system sandbox (lib/sandbox.js): its state, setting it up or removing it (Windows: the user answers
    // the UAC prompt), and a check that it really keeps a command out of the user's files.
    if (p === '/api/sandbox/status' && m === 'GET') return send(res, 200, { ...sandboxStatus(dataDir, { fresh: true }), on: !!settings.osSandbox, platform: process.platform });
    if (p === '/api/sandbox/install' && m === 'POST') { if (process.platform !== 'win32') return send(res, 400, { error: 'Only Windows needs this step.' }); const log = await installSandbox(dataDir); if (log === 'ok') { await buildSandboxHelper().catch(() => {}); settings.osSandbox = true; await saveSettings(); } return send(res, 200, { ok: log === 'ok', log, ...sandboxStatus(dataDir) }); } // set up = switched on
    if (p === '/api/sandbox/uninstall' && m === 'POST') { if (process.platform !== 'win32') return send(res, 400, { error: 'Only Windows needs this step.' }); const log = await uninstallSandbox(dataDir); settings.osSandbox = false; await saveSettings(); return send(res, 200, { ok: log === 'removed', log, ...sandboxStatus(dataDir) }); }
    if (p === '/api/sandbox/test' && m === 'POST') { await readBody(req); return send(res, 200, await sandboxSelfTest()); }
    if (p === '/api/sandbox/cleanup' && m === 'POST') { const b = await readBody(req); return send(res, 200, { ok: true, ...cleanupSandboxGrants(dataDir, { forceAll: !!b.all }) }); }

    if (p === '/api/lsp/status' && m === 'GET') { const ws = url.searchParams.get('workspace') || ''; const root = ws && localWs(ws) ? resolveIn(ws, '.') : ''; const of = { settingsLsp: settings.lspServers, workspace: root }; return send(res, 200, { ...(await answered(() => ({ ...lspStatus(dataDir, of), tools: codeToolsStatus(dataDir, of) }))), formatters: root ? detectFormatters(root) : [], autoFormat: root ? isAutoFormatEnabled(settings, root) : !!settings.autoFormat }); }

    if (p === '/api/lsp/install' && m === 'POST') { const r = await ensureServers(dataDir, { force: true }); return send(res, 200, { ...r, status: lspStatus(dataDir) }); }
    // Code intelligence (lib/codetools.js): installs what is missing in the background; the dialog follows the status.
    // auto is the start-up run the page asks for a few seconds after it opens (the server never starts it by itself, so
    // test servers stay offline); the setting and COMEDY_LSP_AUTO / COMEDY_CODETOOLS_AUTO=0 turn it off.
    if (p === '/api/codetools/install' && m === 'POST') {
      const { auto, only } = await readBody(req);
      if (auto && !codeToolsAutoOn()) return send(res, 200, { started: false, skipped: 'off' });
      const status = () => codeToolsStatus(dataDir, { settingsLsp: settings.lspServers });
      await answered(status); // each one's version, asked in the background: one after the other took up to three seconds, just when the user starts to type
      ensureCodeTools(dataDir, { auto: !!auto, only: Array.isArray(only) ? only.map(String) : null, settingsLsp: settings.lspServers }).catch(() => {});
      return send(res, 200, { started: true, tools: status() });
    }

    // The download bar (public/downloads.js): what downloads now and what finished lately. With since (the version the
    // page has), it waits until something changes (at most 25 s): a long poll, so the bar follows without polling.
    if (p === '/api/downloads' && m === 'GET') {
      const since = url.searchParams.get('since');
      return send(res, 200, since == null || since === '' ? downloadsState() : await waitDownloads(Number(since), 25000));
    }
    if (p === '/api/downloads/dismiss' && m === 'POST') { const { id } = await readBody(req); return send(res, 200, { ok: dismissDownload(String(id || '')) }); }
    if (p === '/api/downloads/log' && m === 'POST') { // "Show the log": downloads.log selected in its folder
      try { return send(res, 200, await revealPath(downloadsState().log)); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    // The AI's folder (lib/workfolders.js), when the page opens: its folders made, and once, what earlier versions left
    // loose or in folders of their own tidied, and the scratchpads brought over from the data folder. Each move is in
    // logs/workfolders.log ("from -> to"), so it can be undone by hand.
    if (p === '/api/workfolders/ensure' && m === 'POST') {
      if (!sharedFoldersMine()) return send(res, 200, { skipped: 'not this data folder' });
      try { return send(res, 200, await setUpWorkFolders()); } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/support/bundle' && m === 'POST') {
      try {
        const r = await supportBundle();
        // It was just saved for sharing: show the .zip selected in its folder. A failure here does not lose the bundle.
        // COMEDY_NO_REVEAL keeps the test suite from opening Explorer windows.
        if (process.env.COMEDY_NO_REVEAL !== '1') await revealExisting(r.file).catch(() => {});
        return send(res, 200, r);
      } catch (e) { return send(res, 500, { error: e.message }); }
    }
    if (p === '/api/support/crash-log' && m === 'POST') { // "Show Crash Log": the file selected in its folder. Without a crash there is none.
      const file = path.join(dataDir, 'logs', 'crash.log'); if (!fs.existsSync(file)) return send(res, 200, { none: true });
      if (process.env.COMEDY_NO_REVEAL !== '1') await revealExisting(file).catch(() => {});
      return send(res, 200, { file });
    }
    return false;
  };
}
