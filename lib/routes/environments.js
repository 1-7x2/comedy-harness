// Environments and preview dev-server routes, moved out of server.js (lib/routes/):
//   /api/environments*      Local, Worktree, SSH, WSL environment CRUD, discovery, setup & testing (lib/environments.js)
//   /api/preview-servers*   Preview dev-server manager & viewport presets (lib/previewmcp.js)
import { normalizeEnvironment, discoverEnvironments, testEnvironment, environmentProcessEnv, runSetupScript, findEnvironmentForWorkspace } from '../environments.js';
import { saveLaunchConfig, VIEWPORT_PRESETS } from '../previewmcp.js';

export function createEnvironmentRoutes({ send, readBody, getSettings, saveSettings, previewMgr, asksFirst = () => true }) {
  return async function handleEnvironmentRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    if (!p.startsWith('/api/environments') && !p.startsWith('/api/preview-servers')) return false;
    const settings = getSettings();

    // ---- Environments API (Local, Worktree, SSH, WSL)
    if (p === '/api/environments' && m === 'GET') {
      // Pinned ones first, the rest in the order they were added.
      const envs = [...(settings.environments || [])].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
      return send(res, 200, { environments: envs, defaultEnvironmentId: settings.defaultEnvironmentId || '' });
    }
    if (p === '/api/environments/discover' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || '';
      try { return send(res, 200, await discoverEnvironments(ws)); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/environments/default' && m === 'POST') {
      const { id } = await readBody(req);
      settings.defaultEnvironmentId = id ? String(id) : '';
      await saveSettings();
      return send(res, 200, { ok: true, defaultEnvironmentId: settings.defaultEnvironmentId });
    }
    if (p === '/api/environments/run-setup' && m === 'POST') {
      const { id, workspace, download } = await readBody(req); // (download: the image the user said yes to)
      const env = id ? (settings.environments || []).find((e) => e.id === id) : findEnvironmentForWorkspace(settings.environments, workspace || '');
      let needsImage = '';
      const mayPull = (image) => { if (download === image || !asksFirst(workspace || env?.workspace || '')) return true; needsImage = image; return false; };
      try { return send(res, 200, await runSetupScript(env || { type: 'local', workspace: workspace || '' }, workspace || '', { mayPull })); }
      catch (e) { return needsImage ? send(res, 200, { needsImage }) : send(res, 400, { error: e.message }); }
    }
    if (p === '/api/environments' && m === 'POST') {
      const body = await readBody(req);
      const env = normalizeEnvironment(body);
      settings.environments = [...(settings.environments || []), env];
      await saveSettings();
      return send(res, 200, { ok: true, environment: env, environments: settings.environments });
    }
    const em = p.match(/^\/api\/environments\/([^/]+)(\/test)?$/);
    if (em) {
      const eid = decodeURIComponent(em[1]);
      const list = settings.environments || [];
      const idx = list.findIndex((e) => e.id === eid);
      if (em[2] === '/test' && m === 'POST') {
        const body = await readBody(req).catch(() => ({}));
        const target = idx >= 0 ? list[idx] : body;
        if (!target) return send(res, 404, { error: 'That environment isn’t there anymore.' });
        return send(res, 200, await testEnvironment(target));
      }
      if (idx < 0) return send(res, 404, { error: 'That environment isn’t there anymore.' });
      if (m === 'PUT') {
        const patch = await readBody(req);
        settings.environments[idx] = normalizeEnvironment(patch, list[idx]);
        await saveSettings();
        return send(res, 200, { ok: true, environment: settings.environments[idx], environments: settings.environments });
      }
      if (m === 'DELETE') {
        settings.environments.splice(idx, 1);
        if (settings.defaultEnvironmentId === eid) settings.defaultEnvironmentId = '';
        await saveSettings();
        return send(res, 200, { ok: true, environments: settings.environments });
      }
    }

    // ---- Preview Dev-Server Manager API
    if (p === '/api/preview-servers' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || '';
      return send(res, 200, { ...previewMgr.list(ws), presets: VIEWPORT_PRESETS });
    }
    if (p === '/api/preview-servers/start' && m === 'POST') {
      const b = await readBody(req);
      try {
        const activeEnv = findEnvironmentForWorkspace(settings.environments, b.workspace || '');
        const envVars = environmentProcessEnv(activeEnv, { sandbox: false, baseEnv: {} });
        const r = await previewMgr.start({ workspace: b.workspace, chatId: b.chatId || 'default', name: b.name || '', config: b.config || null, envVars });
        return send(res, 200, { ok: true, ...r });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/preview-servers/stop' && m === 'POST') {
      const { serverId } = await readBody(req);
      const r = previewMgr.stop(String(serverId || ''));
      return send(res, r.ok ? 200 : 404, r);
    }
    if (p === '/api/preview-servers/logs' && m === 'GET') {
      try {
        return send(res, 200, previewMgr.getLogs(url.searchParams.get('serverId') || '', {
          level: url.searchParams.get('level') || 'all',
          search: url.searchParams.get('search') || '',
          lines: Number(url.searchParams.get('lines')) || 150,
        }));
      } catch (e) { return send(res, 404, { error: e.message }); }
    }
    if (p === '/api/preview-servers/save-config' && m === 'POST') {
      const { workspace, configurations } = await readBody(req);
      try { return send(res, 200, { ok: true, ...(await saveLaunchConfig(workspace, configurations || [])) }); }
      catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/preview-servers/resize' && m === 'POST') {
      const b = await readBody(req);
      const preset = String(b.preset || '').toLowerCase();
      const spec = VIEWPORT_PRESETS[preset];
      const width = spec ? spec.width : Number(b.width) || 0;
      const height = spec ? spec.height : Number(b.height) || 0;
      const mobile = preset === 'mobile' || !!b.mobile;
      const reset = preset === 'reset' || !!b.reset;
      if (!global.electronBrowser?.available?.()) return send(res, 200, { ok: false, error: 'Viewport resize requires the desktop app Browser tab.' });
      try {
        const r = await global.electronBrowser.op(b.chatId || 'default', 'resize', { width, height, mobile, reset }, { by: 'user' });
        return send(res, 200, { ok: true, text: r.text, viewport: reset ? null : { width, height, mobile, preset } });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    return false;
  };
}
