// HTTP route handlers for Steps 31, 34, and 35:
//   - /api/reload
//   - /api/extensions, /api/extensions/trust, /api/extensions/toggle, /api/extensions/command,
//     /api/extensions/panels, /api/extensions/panel, /api/extensions/compact, /api/extensions/virtual-model
//   - /api/sidecars, /api/sidecars/approve, /api/sidecars/start, /api/sidecars/stop, /api/sidecars/restart, /api/sidecars/logs
//   - /api/webhooks, /api/webhooks/deliveries
//   - /api/channels, /api/channels/:id/receive, /api/channels/:id/reply, /api/channels/:id/approval
//   - /api/forge/status, /api/forge/prs, /api/forge/issues, /api/forge/checks
import { normalizeWebhookRule } from './webhooks.js';

export function createExtRoutes({
  extensions,
  reloadAll,
  sidecars,
  webhooks,
  channels,
  forge,
  getSettings,
  saveSettings,
  send,
  readBody,
}) {
  return async function handleExtRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;

    // ---- Step 31: Hot reload & Server Extensions
    if (p === '/api/reload' && m === 'POST') {
      const body = await readBody(req).catch(() => ({}));
      const ws = String(body?.workspace || getSettings()?.defaultWorkspace || '');
      try { return send(res, 200, await reloadAll(ws)); }
      catch (e) { return send(res, 500, { ok: false, error: e.message }); }
    }

    if (p === '/api/extensions' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || getSettings()?.defaultWorkspace || '';
      try { return send(res, 200, await extensions.summary(ws)); }
      catch (e) { return send(res, 500, { error: e.message }); }
    }

    if (p === '/api/extensions/trust' && m === 'POST') {
      const body = await readBody(req);
      const settings = getSettings();
      const cust = (settings.customizations ||= {});
      const ws = String(body.workspace || '');
      const key = String(body.key || '').trim();
      if (!key) return send(res, 400, { error: 'key is required' });
      const set = new Set(cust.extensionsTrusted || []);
      if (body.trust) {
        const list = await extensions.list(ws);
        const hit = list.find((e) => e.key === key && e.source === 'project');
        if (!hit) return send(res, 404, { error: 'This extension was changed or removed in the meantime. Look at it again first.' });
        set.add(hit.key);
      } else {
        set.delete(key);
      }
      cust.extensionsTrusted = [...set];
      await saveSettings();
      return send(res, 200, await extensions.summary(ws));
    }

    if (p === '/api/extensions/toggle' && m === 'POST') {
      const body = await readBody(req);
      const settings = getSettings();
      const cust = (settings.customizations ||= {});
      const name = String(body.name || '').trim();
      if (!name) return send(res, 400, { error: 'name is required' });
      const off = new Set(cust.disabledExtensions || []);
      if (body.enabled) off.delete(name); else off.add(name);
      cust.disabledExtensions = [...off];
      await saveSettings();
      return send(res, 200, await extensions.summary(String(body.workspace || '')));
    }

    if (p === '/api/extensions/command' && m === 'POST') {
      const body = await readBody(req);
      const name = String(body.name || '').trim();
      if (!name) return send(res, 400, { error: 'name is required' });
      const r = await extensions.runCommand(name, String(body.args || ''), String(body.workspace || ''), {
        sessionId: String(body.sessionId || ''),
      });
      return send(res, r.found ? 200 : 404, r);
    }

    if (p === '/api/extensions/panels' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || getSettings()?.defaultWorkspace || '';
      return send(res, 200, { panels: await extensions.getPanels(ws) });
    }

    if (p === '/api/extensions/panel' && m === 'POST') {
      const body = await readBody(req);
      const id = String(body.id || '').trim();
      if (!id) return send(res, 400, { error: 'id is required' });
      try {
        const panel = await extensions.renderPanel(id, { sessionId: String(body.sessionId || '') }, String(body.workspace || ''));
        if (!panel) return send(res, 404, { error: 'That panel isn’t there anymore.' });
        return send(res, 200, panel);
      } catch (e) { return send(res, 500, { error: e.message }); }
    }

    if (p === '/api/extensions/compact' && m === 'POST') {
      const body = await readBody(req);
      try {
        const r = await extensions.runCompaction({
          sessionId: String(body.sessionId || ''),
          messages: Array.isArray(body.messages) ? body.messages : [],
          summary: String(body.summary || ''),
          focus: String(body.focus || ''),
        }, String(body.workspace || ''));
        return send(res, 200, r);
      } catch (e) { return send(res, 500, { handled: false, error: e.message }); }
    }

    if (p === '/api/extensions/virtual-model' && m === 'POST') {
      const body = await readBody(req);
      try {
        const resolved = await extensions.resolveVirtualModel(
          String(body.id || ''),
          {
            prompt: String(body.prompt || ''),
            mode: String(body.mode || 'agent'),
            hasImages: !!body.hasImages,
            hasTools: body.hasTools !== false,
            sessionId: String(body.sessionId || ''),
          },
          String(body.workspace || ''),
        );
        return send(res, 200, { resolved });
      } catch (e) { return send(res, 500, { resolved: null, error: e.message }); }
    }

    // ---- Step 34: Sidecars
    if (p === '/api/sidecars' && m === 'GET') {
      return send(res, 200, { sidecars: sidecars.list() });
    }

    if (p === '/api/sidecars/approve' && m === 'POST') {
      const body = await readBody(req);
      const key = String(body.key || '').trim();
      if (!key) return send(res, 400, { error: 'key is required' });
      const settings = getSettings();
      const cust = (settings.customizations ||= {});
      const set = new Set(cust.sidecarsTrusted || []);
      if (body.approve) {
        const hit = sidecars.list().find((s) => s.key === key && s.valid);
        if (!hit) return send(res, 404, { error: 'This sidecar was changed or removed in the meantime. Look at it again first.' });
        set.add(hit.key);
      } else {
        set.delete(key);
      }
      cust.sidecarsTrusted = [...set];
      await saveSettings();
      if (!body.approve) sidecars.stopUnapproved();
      return send(res, 200, { sidecars: sidecars.list() });
    }

    if (p === '/api/sidecars/start' && m === 'POST') {
      const body = await readBody(req);
      try { return send(res, 200, { ok: true, sidecar: sidecars.start(String(body.name || '')) }); }
      catch (e) { return send(res, e.code === 'SIDECAR_NOT_APPROVED' ? 403 : 400, { ok: false, error: e.message, code: e.code || undefined }); }
    }

    if (p === '/api/sidecars/stop' && m === 'POST') {
      const body = await readBody(req);
      return send(res, 200, { ok: true, sidecar: sidecars.stop(String(body.name || '')) });
    }

    if (p === '/api/sidecars/restart' && m === 'POST') {
      const body = await readBody(req);
      try { return send(res, 200, { ok: true, sidecar: sidecars.restart(String(body.name || '')) }); }
      catch (e) { return send(res, e.code === 'SIDECAR_NOT_APPROVED' ? 403 : 400, { ok: false, error: e.message, code: e.code || undefined }); }
    }

    if (p === '/api/sidecars/logs' && m === 'GET') {
      const name = url.searchParams.get('name') || '';
      const limit = Number(url.searchParams.get('limit') || 200) || 200;
      const since = Number(url.searchParams.get('since') || 0) || 0;
      return send(res, 200, { name, logs: sidecars.logs(name, { limit, since }) });
    }

    // ---- Step 34: Webhooks
    if (p === '/api/webhooks' && m === 'GET') {
      return send(res, 200, { ...webhooks.status(), deliveries: webhooks.deliveries(30) });
    }

    if (p === '/api/webhooks' && m === 'PUT') {
      const body = await readBody(req);
      const settings = getSettings();
      const prev = settings.webhooks || { enabled: false, host: '127.0.0.1', port: 7789, rules: [] };
      const prevById = new Map((prev.rules || []).map((r) => [r.id, r]));
      const nextRules = Array.isArray(body.rules)
        ? body.rules.filter((r) => r && typeof r === 'object').map((r) => {
          const norm = normalizeWebhookRule(r, prevById.get(r.id) || null);
          settings.searchKeys ||= {};
          if (typeof r.secret === 'string' && r.secret.trim()) {
            settings.searchKeys[`webhook:${norm.id}`] = r.secret.trim();
          } else if (r.clearSecret) {
            delete settings.searchKeys[`webhook:${norm.id}`];
          }
          return norm;
        })
        : (prev.rules || []);
      const host = typeof body.host === 'string' && body.host.trim() ? body.host.trim() : (prev.host || '127.0.0.1');
      const port = body.port !== undefined ? Number(body.port) : Number(prev.port ?? 7789);
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        return send(res, 400, { error: 'port must be an integer between 0 and 65535' });
      }
      settings.webhooks = {
        enabled: body.enabled !== undefined ? !!body.enabled : !!prev.enabled,
        host,
        port,
        rules: nextRules,
      };
      await saveSettings();
      try {
        const st = await webhooks.applyConfig();
        return send(res, 200, { ok: true, ...st });
      } catch (e) {
        return send(res, 400, { ok: false, error: e.message, ...webhooks.status() });
      }
    }

    if (p === '/api/webhooks/deliveries' && m === 'GET') {
      const limit = Number(url.searchParams.get('limit') || 50) || 50;
      return send(res, 200, { deliveries: webhooks.deliveries(limit) });
    }

    // ---- Step 34: Messaging Channels
    if (p === '/api/channels' && m === 'GET') {
      return send(res, 200, {
        channels: channels.list(),
        pendingApprovals: channels.pendingApprovals(),
      });
    }

    const chMatch = p.match(/^\/api\/channels\/([^/]+)\/(receive|reply|approval)$/);
    if (chMatch && m === 'POST') {
      let chId;
      try { chId = decodeURIComponent(chMatch[1]); } catch { return send(res, 400, { ok: false, error: 'Invalid channel id.' }); }
      const op = chMatch[2];
      const body = await readBody(req);
      try {
        if (op === 'receive') return send(res, 200, await channels.receive(chId, body));
        if (op === 'reply') return send(res, 200, await channels.reply(chId, String(body.conversationId || 'default'), String(body.text ?? ''), body.opts || {}));
        if (op === 'approval') {
          const ok = channels.resolveApproval(String(body.id || ''), body.decision ?? body.allow, String(body.by || chId));
          return send(res, ok ? 200 : 404, { ok });
        }
      } catch (e) {
        return send(res, 400, { ok: false, error: e.message });
      }
    }

    // ---- Step 35: Multi-Forge API
    if (p === '/api/forge/status' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || getSettings()?.defaultWorkspace || '';
      try { return send(res, 200, await forge.status(ws)); }
      catch (e) { return send(res, 200, { error: e.message, detected: null }); }
    }

    if (p === '/api/forge/prs' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || getSettings()?.defaultWorkspace || '';
      try {
        const d = await forge.detect(ws, { url: url.searchParams.get('remoteUrl') || '', kind: url.searchParams.get('kind') || '' });
        if (!d?.provider || !d.repo) return send(res, 400, { error: 'This folder has no remote on GitHub, GitLab, Gitea or Forgejo.' });
        const prs = await d.provider.listPrs(d.repo, url.searchParams.get('state') || 'open', {
          filter: url.searchParams.get('filter') || '',
          q: url.searchParams.get('q') || '',
        });
        return send(res, 200, { forge: d.kind, host: d.host, repo: d.repo, prs });
      } catch (e) { return send(res, 200, { error: e.message }); }
    }

    if (p === '/api/forge/issues' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || getSettings()?.defaultWorkspace || '';
      try {
        const d = await forge.detect(ws, { url: url.searchParams.get('remoteUrl') || '', kind: url.searchParams.get('kind') || '' });
        if (!d?.provider || !d.repo) return send(res, 400, { error: 'This folder has no remote on GitHub, GitLab, Gitea or Forgejo.' });
        const issues = await d.provider.listIssues(d.repo, {
          state: url.searchParams.get('state') || 'open',
          labels: url.searchParams.get('labels') || '',
          q: url.searchParams.get('q') || '',
          limit: Number(url.searchParams.get('limit') || 30) || 30,
        });
        return send(res, 200, { forge: d.kind, host: d.host, repo: d.repo, issues });
      } catch (e) { return send(res, 200, { error: e.message }); }
    }

    if (p === '/api/forge/checks' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || getSettings()?.defaultWorkspace || '';
      const num = Number(url.searchParams.get('number') || 0);
      try {
        const d = await forge.detect(ws, { url: url.searchParams.get('remoteUrl') || '', kind: url.searchParams.get('kind') || '' });
        if (!d?.provider || !d.repo) return send(res, 400, { error: 'This folder has no remote on GitHub, GitLab, Gitea or Forgejo.' });
        if (!num) return send(res, 400, { error: 'number is required' });
        const checks = await d.provider.listChecks(d.repo, num);
        return send(res, 200, { forge: d.kind, host: d.host, repo: d.repo, number: num, checks });
      } catch (e) { return send(res, 200, { error: e.message }); }
    }

    return false;
  };
}
