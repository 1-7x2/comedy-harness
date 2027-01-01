// Customizations, plugins, mods, hooks and MCP servers, moved out of server.js (lib/routes/):
//   /api/customizations, /api/skills/doctor, /api/guides/match, /api/hooks, /api/permissions/extra
//   /api/plugins*, /api/mods*                    (lib/plugins.js)
//   /api/mcp/*                                   the servers, their tools, prompts, questions and sign-in (lib/mcp.js)
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { mcpAuthInfo, mcpPrompts, mcpGetPrompt } from '../mcpservers.js';
import { mcpServers as listMcpServers, mcpConnect, stopMcp, whatItNeeds, probeMcpUrl } from '../mcpservers.js';
import { isRemote } from '../remote.js';
import { isWsl } from '../wsl.js';
import { isDocker } from '../docker.js';
import { doctorSkills } from '../skills.js';
import { fetchSource, sourceKind, readMarketplace } from '../plugins.js';
import { parseModelRef } from '../llm.js';
import { reaStatus } from '../rea.js';
import { answered } from '../ask.js';

export function createAddonRoutes({
  answerElicitation, blockedAddress, dataDir, discoverCustomizations, extensions, getSettings, hooksOf, listMods,
  localRules, managedPolicy, matchGuides, mcpConfigFromArgs, mcpOAuth, mcpToolList, pendingElicitations,
  pluginConfig, pluginReg, pluginsChanged, readBody, resolveIn, saveSettings, send, skillListCache, stagedPlugins,
  ownTools, takeChannelNotes, tools, unreadableKeys,
}) {
  return async function handleAddonRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    const settings = getSettings();

    // ---- Tools the AIs made (lib/ownstore.js): the list, and what the user does with them in the Tools window
    if (p === '/api/own-tools' && m === 'GET') return send(res, 200, { tools: (await ownTools.list()).filter((t) => t.kind !== 'program' || process.env.COMEDY_PHONE !== '1'), deleted: await ownTools.deleted() }); // (one that starts a program stays in the files of a phone, for the way back to a PC)
    if (p === '/api/own-tools' && m === 'POST') {
      const { action, name, names, args } = await readBody(req); if (action === 'check') return send(res, 200, { problem: await ownTools.check(args || {}) }); // (can it be made at all? asked before the user is)
      const list = (Array.isArray(names) ? names : [name]).map(String).filter(Boolean).slice(0, 200); if (!list.length || !['on', 'off', 'delete', 'undo'].includes(action)) return send(res, 400, { error: 'bad action' });
      for (const n of list) { try { if (action === 'delete') await ownTools.remove(n); else if (action === 'undo') await ownTools.undo(n, { by: 'the user' }); else await ownTools.set(n, { on: action === 'on' }); } catch (e) { if (list.length === 1) return send(res, 400, { error: e.message }); } }
      return send(res, 200, { ok: true, tools: await ownTools.list(), deleted: await ownTools.deleted() });
    }
    // ---- Customizations (Skills, Rules, MCP, REA)
    if (p === '/api/customizations' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || settings.defaultWorkspace;
      await answered(() => reaStatus(settings)); // (npm may have to say where REA is: lib/ask.js)
      return send(res, 200, discoverCustomizations(ws));
    }
    if (p === '/api/customizations' && m === 'POST') {
      const body = await readBody(req);
      const cust = (settings.customizations ||= { disabledSkills: [], customRules: [], mcpServers: [] });
      if (body.action === 'skill_override' && body.name) { // Customizations → Skills → Adjust (null removes the override)
        const all = { ...(cust.skillOverrides || {}) };
        const o = body.override;
        if (o && typeof o === 'object') all[String(body.name)] = { ...(typeof o.description === 'string' ? { description: o.description.slice(0, 1024) } : {}), ...(typeof o.autoinvoke === 'boolean' ? { autoinvoke: o.autoinvoke } : {}), ...(typeof o.model === 'string' ? { model: o.model.slice(0, 200) } : {}), ...(['off', 'on', 'low', 'medium', 'high'].includes(o.effort) ? { effort: o.effort } : {}) };
        else delete all[String(body.name)];
        cust.skillOverrides = all;
        skillListCache.clear();
        await saveSettings();
        return send(res, 200, discoverCustomizations(body.workspace));
      }
      if (body.action === 'toggle_skill' && body.name) {
        const set = new Set(cust.disabledSkills || []);
        if (body.enabled) set.delete(body.name); else set.add(body.name);
        cust.disabledSkills = [...set];
        await saveSettings();
        return send(res, 200, discoverCustomizations(body.workspace));
      }
      if (body.action === 'save_rule') {
        const rules = [...(cust.customRules || [])];
        if (body.id) {
          const idx = rules.findIndex((r) => r.id === body.id);
          if (idx >= 0) rules[idx] = { ...rules[idx], name: body.name || rules[idx].name, content: body.content ?? rules[idx].content, enabled: body.enabled ?? rules[idx].enabled };
        } else {
          rules.push({ id: `rule_${crypto.randomBytes(4).toString('hex')}`, name: body.name || 'Custom rule', content: body.content || '', enabled: true, scope: body.scope || 'global' });
        }
        cust.customRules = rules;
        await saveSettings();
        return send(res, 200, discoverCustomizations(body.workspace));
      }
      if (body.action === 'delete_rule' && body.id) {
        cust.customRules = (cust.customRules || []).filter((r) => r.id !== body.id);
        await saveSettings();
        return send(res, 200, discoverCustomizations(body.workspace));
      }
      if (body.action === 'save_workspace_rule' && body.workspace) {
        const ws = resolveIn(body.workspace, '.');
        const file = path.join(ws, body.fileName === 'AGENTS.md' ? 'AGENTS.md' : 'COMEDY.md');
        await fsp.writeFile(file, String(body.content || ''), 'utf8');
        return send(res, 200, discoverCustomizations(ws));
      }
      if (body.action === 'save_mcp' && body.name) {
        for (const p of [...unreadableKeys.keys()]) if (p.startsWith(`mcp/${body.name}/`)) unreadableKeys.delete(p);
        // Variables and headers are never sent to the page, so a save without them keeps the ones already there.
        const old = (cust.mcpServers || []).find((x) => x.name === body.name);
        const list = [...(cust.mcpServers || [])].filter((x) => x !== old);
        if (old) stopMcp(old.name);
        if (!body.remove) {
          const cfg = mcpConfigFromArgs(body);
          if (!cfg.env && old?.env && body.env === undefined) cfg.env = old.env;
          if (!cfg.headers && old?.headers && body.headers === undefined) cfg.headers = old.headers;
          list.push({ name: String(body.name).trim(), ...cfg, disabled: !!body.disabled, ...(old?.addedBy ? { addedBy: old.addedBy } : {}) });
        }
        cust.mcpServers = list;
        await saveSettings();
        return send(res, 200, discoverCustomizations(body.workspace));
      }
      if (body.action === 'toggle_mcp' && body.name) { // on / off for a server added here
        const c = (cust.mcpServers || []).find((x) => x.name === body.name);
        if (c) { c.disabled = !body.enabled; if (c.disabled) stopMcp(c.name); }
        await saveSettings();
        return send(res, 200, discoverCustomizations(body.workspace));
      }
      if (body.action === 'trust_hooks' && body.key) { // allow (or stop allowing) a project's .comedy/hooks.json, as it is now
        const known = hooksOf(body.workspace || '').find((h) => h.key === body.key && h.source === 'project');
        const set = new Set(cust.hooksTrusted || []);
        if (body.trust && known) set.add(known.key); else set.delete(body.key);
        cust.hooksTrusted = [...set];
        await saveSettings();
        return send(res, 200, discoverCustomizations(body.workspace));
      }
      if (body.action === 'trust_mcp' && body.name) { // allow (or stop allowing) a project's .mcp.json server
        const st = listMcpServers(settings, body.workspace || '').find((x) => x.name === body.name);
        if (st && st.source !== 'comedy') {
          const set = new Set(cust.mcpTrusted || []);
          if (body.trust) set.add(st.key); else { set.delete(st.key); stopMcp(st.name); }
          cust.mcpTrusted = [...set];
          await saveSettings();
        }
        return send(res, 200, discoverCustomizations(body.workspace));
      }
      if (body.action === 'create_md_skill') {
        await tools.create_skill(body, body.workspace);
        return send(res, 200, discoverCustomizations(body.workspace));
      }
      return send(res, 400, { error: 'unknown customizations action' });
    }

    // Other MCP servers: their state, their tools for a chat's folder, and Connect (start now and list the tools).
    if (p === '/api/mcp/servers' && m === 'GET') return send(res, 200, { servers: listMcpServers(settings, url.searchParams.get('workspace') || '') });
    if (p === '/api/mcp/tools' && m === 'GET') {
      const wait = Math.min(90000, Number(url.searchParams.get('wait')) || 25000);
      return send(res, 200, await mcpToolList(url.searchParams.get('workspace') || '', { refresh: url.searchParams.get('refresh') === '1', wait }));
    }
    if (p === '/api/mcp/connect' && m === 'POST') {
      const { name, workspace } = await readBody(req);
      try { return send(res, 200, { ok: true, server: await mcpConnect(settings, workspace || '', String(name || '')) }); }
      catch (e) { return send(res, 200, { ok: false, error: e.message, needs: whatItNeeds(e.message) }); }
    }
    if (p === '/api/guides/match' && m === 'POST') {
      const { workspace, text = '' } = await readBody(req);
      return send(res, 200, { matches: matchGuides(text, workspace) });
    }

    // The hooks a folder has (the app asks before a turn, so it calls /api/hooks/run only for events that have some).
    // The permission rules the page can't see in Settings: the managed policy's and the project's local ones.
    if (p === '/api/permissions/extra' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || '';
      const pol = managedPolicy();
      return send(res, 200, { policy: { file: pol.file, rules: pol.rules, allowManagedRulesOnly: pol.allowManagedRulesOnly, disableTurbo: pol.disableTurbo, denylistCommands: pol.denylistCommands }, local: { file: ws && !isRemote(ws) && !isWsl(ws) && !isDocker(ws) ? path.join(resolveIn(ws, '.'), '.comedy', 'settings.local.json') : '', rules: localRules(ws) } });
    }
    // MCP: questions servers ask the user (elicitation), sign-in (OAuth), notes they pushed (channels), prompts for the / menu.
    if (p === '/api/mcp/elicitations' && m === 'GET') return send(res, 200, { elicitations: pendingElicitations() });
    if (p === '/api/mcp/elicitations' && m === 'POST') { const b = await readBody(req); return send(res, 200, { ok: answerElicitation(b.id, b) }); }
    if (p === '/api/mcp/oauth/start' && m === 'POST') {
      const { name, workspace } = await readBody(req);
      const info = mcpAuthInfo(settings, workspace || '', name);
      if (!info) return send(res, 400, { error: 'That server doesn’t sign in over the web.' });
      try { return send(res, 200, { url: await mcpOAuth.start(info.key, info.url, info.resourceMetadata) }); } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/mcp/oauth/signout' && m === 'POST') { const { name, workspace } = await readBody(req); const info = mcpAuthInfo(settings, workspace || '', name); if (info) { mcpOAuth.signOut(info.key); stopMcp(name); } return send(res, 200, { ok: !!info }); }
    // Is this link an MCP server rather than a web page? The page probes MCP-looking links instead of fetching them.
    if (p === '/api/mcp/probe' && m === 'POST') {
      const { url: raw } = await readBody(req);
      const u = String(raw || '').trim();
      if (!/^https?:\/\//i.test(u)) return send(res, 400, { error: 'url must be an http(s) address' });
      const blocked = blockedAddress(u);
      if (blocked) return send(res, 400, { error: blocked });
      try { return send(res, 200, await probeMcpUrl(u)); } catch (e) { return send(res, 200, { kind: 'none', error: e.message }); }
    }
    if (p === '/api/mcp/channel' && m === 'GET') return send(res, 200, { notes: takeChannelNotes(url.searchParams.get('workspace') || '') });
    if (p === '/api/mcp/prompts' && m === 'GET') return send(res, 200, { prompts: await mcpPrompts(settings, url.searchParams.get('workspace') || '').catch(() => []) });
    if (p === '/api/mcp/prompt' && m === 'POST') { const b = await readBody(req); try { return send(res, 200, { text: await mcpGetPrompt(settings, b.workspace || '', b.server, b.name, b.args || {}) }); } catch (e) { return send(res, 200, { error: e.message }); } }
    // ---- Plugins (lib/plugins.js). Getting a plugin from Git, GitHub, npm or a link downloads it: the app asks first.
    if (p === '/api/plugins' && m === 'GET') {
      return send(res, 200, { plugins: pluginReg.list().map(({ parts, ...x }) => ({ ...x, configKeys: Object.keys(pluginConfig(x.name)), parts: parts && { commands: parts.commands.map((c) => c.name), skills: parts.skills, agents: parts.agents, hooks: !!parts.hooksFile, mcpServers: parts.mcpServers.map(([n]) => n), mods: parts.mods.map((x2) => x2.name), extensions: (parts.extensions || []).map((x2) => x2.name), sidecars: (parts.sidecars || []).length, evals: parts.evals.length } })), marketplaces: pluginReg.marketplaces() });
    }
    if (p === '/api/plugins/preview' && m === 'POST') { // fetch, then show what it holds; nothing is installed yet
      const { source, sha256 = '' } = await readBody(req);
      try {
        let wantSha = String(sha256 || '').trim();
        if (!wantSha && source) {
          for (const mk of pluginReg.marketplaces()) {
            try {
              const hit = readMarketplace(mk.dir).plugins.find((x) => x.source === String(source));
              if (hit?.sha256) { wantSha = hit.sha256; break; }
            } catch { /* unreadable marketplace */ }
          }
        }
        const got = await fetchSource(String(source || ''), { sha256: wantSha });
        const token = crypto.randomBytes(12).toString('hex');
        stagedPlugins.set(token, { ...got, source: String(source), at: Date.now() });
        setTimeout(() => { const st = stagedPlugins.get(token); if (st) { stagedPlugins.delete(token); st.cleanup(); } }, 15 * 60000).unref?.();
        const pv = pluginReg.preview(got.dir);
        if (pv.parts) pv.parts = { commands: pv.parts.commands.map((c) => c.name), skills: pv.parts.skills, agents: pv.parts.agents, hooks: pv.parts.hooksFile ? (() => { try { const j = JSON.parse(fs.readFileSync(pv.parts.hooksFile, 'utf8').replace(/^\uFEFF/, '')); return Object.values(j.hooks || {}).flat().map((h) => h.command || h.url || h.prompt || '').filter(Boolean).slice(0, 20); } catch { return ['(unreadable hooks.json)']; } })() : [], mcpServers: pv.parts.mcpServers.map(([n, c]) => `${n}: ${c.url || [c.command, ...(c.args || [])].join(' ')}`), mods: pv.parts.mods.map((x) => x.name), extensions: (pv.parts.extensions || []).map((x) => x.name), sidecars: (pv.parts.sidecars || []).length, evals: pv.parts.evals.length };
        return send(res, 200, { token, preview: pv, sha256: got.sha256 || '', verified: !!got.verified, installed: pluginReg.list().find((x) => x.name === pv.name)?.version || '' });
      } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/plugins/install' && m === 'POST') {
      const { token, config } = await readBody(req);
      const st = stagedPlugins.get(String(token || ''));
      if (!st) return send(res, 200, { error: 'The preview is too old. Get the plugin again.' });
      try {
        const done = await pluginReg.install(st.dir, { source: st.source, sha256: st.sha256 || '' });
        if (config && typeof config === 'object') { (settings.customizations.pluginConfig ||= {})[done.name] = Object.fromEntries(Object.entries(config).filter(([k]) => typeof k === 'string').map(([k, v]) => [k, String(v ?? '')])); await saveSettings(); }
        stagedPlugins.delete(String(token)); st.cleanup(); pluginsChanged();
        return send(res, 200, { ok: true, name: done.name, ...(done.sha256 ? { sha256: done.sha256 } : {}) });
      } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/plugins/toggle' && m === 'POST') { const { name, enabled } = await readBody(req); const ok = pluginReg.setEnabled(String(name || ''), !!enabled); pluginsChanged(); stopMcp(); return send(res, 200, { ok }); }
    if (p === '/api/plugins/remove' && m === 'POST') {
      const { name } = await readBody(req);
      const ok = await pluginReg.remove(String(name || ''));
      if (settings.customizations.pluginConfig?.[name]) { delete settings.customizations.pluginConfig[name]; await saveSettings(); }
      pluginsChanged(); stopMcp();
      return send(res, 200, { ok });
    }
    if (p === '/api/plugins/market/add' && m === 'POST') { // a marketplace's listing, kept here (refreshed with "update")
      const { source } = await readBody(req);
      try {
        const got = await fetchSource(String(source || ''));
        try {
          const mk = readMarketplace(got.dir);
          if (!/^[A-Za-z0-9][\w.-]{0,63}$/.test(mk.name)) throw new Error(`"${mk.name}" is not a usable marketplace name.`);
          const keep = path.join(dataDir, 'marketplaces', mk.name);
          await fsp.rm(keep, { recursive: true, force: true }); await fsp.mkdir(path.dirname(keep), { recursive: true });
          await fsp.cp(got.dir, keep, { recursive: true });
          pluginReg.addMarket({ name: mk.name, source: String(source), dir: keep, description: mk.description, addedAt: Date.now() });
          return send(res, 200, { ok: true, name: mk.name, plugins: readMarketplace(keep).plugins });
        } finally { got.cleanup(); }
      } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/plugins/market' && m === 'GET') {
      const mk = pluginReg.marketplaces().find((x) => x.name === url.searchParams.get('name'));
      if (!mk) return send(res, 404, { error: 'That marketplace isn’t there anymore.' });
      if (!mk.dir || !fs.existsSync(mk.dir)) return send(res, 200, { missing: true, source: mk.source }); // (it came with Import All: only its address is here)
      try { return send(res, 200, { ...readMarketplace(mk.dir), source: mk.source, installed: pluginReg.list().map((x) => x.name) }); } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/plugins/market/remove' && m === 'POST') {
      const { name } = await readBody(req);
      const raw = String(name || '');
      pluginReg.removeMarket(raw);
      if (/^[A-Za-z0-9][\w.-]{0,63}$/.test(raw)) await fsp.rm(path.join(dataDir, 'marketplaces', raw), { recursive: true, force: true }).catch(() => {});
      return send(res, 200, { ok: true });
    }
    if (p === '/api/plugins/source' && m === 'POST') { const { source } = await readBody(req); const k = sourceKind(String(source || '')); return send(res, 200, { kind: k.kind, download: k.download }); }
    // ---- Mods (public/mods.js): yours in ~/.comedy/mods (<name>.js, or <name>/mod.js) and the plugins'. Each runs in a
    // worker of its own whose script answers with a policy that allows no network and no app API: a mod only gets
    // the events the app sends it and can only answer through the few things public/mods.js lets it do.
    if (p === '/api/mods' && m === 'GET') return send(res, 200, { mods: listMods().map(({ file, ...x }) => x) });
    if (p === '/api/mods/toggle' && m === 'POST') {
      const { name, enabled } = await readBody(req);
      const off = new Set(settings.customizations.disabledMods || []);
      if (enabled) off.delete(String(name)); else off.add(String(name));
      settings.customizations.disabledMods = [...off]; await saveSettings();
      return send(res, 200, { ok: true });
    }
    if (p === '/api/mods/storage' && m === 'POST') { // a mod's own small store (what comedy.store.set keeps)
      const { name, data } = await readBody(req);
      if (!listMods().some((x) => x.name === name)) return send(res, 404, { error: 'That mod isn’t there anymore.' });
      const all = { ...(settings.customizations.modStorage || {}) };
      if (data && typeof data === 'object' && JSON.stringify(data).length < 64 * 1024) all[name] = data;
      settings.customizations.modStorage = all; await saveSettings();
      return send(res, 200, { ok: true });
    }
    // /skill-doctor: what is wrong or worth knowing about every guide here (lib/skills.js doctorSkills).
    if (p === '/api/skills/doctor' && m === 'GET') {
      const cust = discoverCustomizations(url.searchParams.get('workspace') || '');
      const known = new Set([...Object.keys(tools), ...(url.searchParams.get('tools') || '').split(',').filter(Boolean)]);
      const findings = doctorSkills(cust.skills, cust.shadowed, { known: (t) => known.has(t) || t.startsWith('mcp_') || t.startsWith('rea_'), modelOk: (ref) => { try { return !!parseModelRef(ref); } catch { return false; } }, agents: (cust.agents || []).map((a) => a.name) });
      return send(res, 200, { skills: cust.skills.length, findings });
    }
    if (p === '/api/hooks' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || '';
      const skills = (url.searchParams.get('skills') || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 30);
      const extHooks = await extensions.getHooks(ws).catch(() => []);
      const all = [
        ...hooksOf(ws, skills).map(({ event, matcher, trusted, source }) => ({ event, matcher, trusted, source })),
        ...extHooks.map(({ event, matcher, trusted, source }) => ({ event, matcher, trusted, source })),
      ];
      return send(res, 200, { hooks: all });
    }
    return false;
  };
}
