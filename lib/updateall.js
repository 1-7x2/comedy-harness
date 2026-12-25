// The tools Comedy Harness installed, updated in one go, moved out of server.js.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fetchSource } from './plugins.js';
import { mcpServers as listMcpServers, mcpTools, stopMcp } from './mcpservers.js';
import { updateCodeTools } from './codetools.js';
import { stopRea } from './rea.js';
import { beginDownload, withDownload } from './downloads.js';
import { finishMcpUpdate, mcpUpdateKind, prepareMcpUpdate } from './mcpupdate.js';

export function createUpdateAll({
  DATA, mcpLabel, pluginReg, pluginsChanged, reaToolList, redactKeys, updatePlan, live,
}) {
  // A plugin folder's files, as one hash (what an update compares to say "already up to date").
  function folderHash(dir) {
    const h = crypto.createHash('sha256');
    const walk = (d, rel) => {
      let list = [];
      try { list = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)); } catch { return; }
      for (const e of list) {
        if (e.name === 'node_modules' || e.name === '.git') continue;
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) walk(path.join(d, e.name), r);
        else if (e.isFile()) { h.update(r); h.update('\0'); try { h.update(fs.readFileSync(path.join(d, e.name))); } catch { /* unreadable */ } h.update('\0'); }
      }
    };
    walk(dir, '');
    return h.digest('hex');
  }
  let updating = null; // one update at a time: a second click waits for the first
  // The MCP updates that download something (and so show on the download bar).
  const MCP_DOWNLOADING = new Set(['npx', 'uvx', 'docker', 'npm-global', 'uv-tool', 'pipx']);
  // Every result says what happened: ok, from → version, upToDate (already the newest), restarted (only started again:
  // nothing to look up), online (runs on its own server), skipped/error.
  async function updateAll(ws, { downloads = false } = {}) {
    if (updating) return updating;
    updating = (async () => {
      const plan = updatePlan(ws);
      const plugins = [];
      for (const p of plan.plugins) {
        if (!p.canUpdate) { plugins.push({ name: p.name, ok: false, skipped: true, error: p.source ? 'its source is gone' : 'installed without a source' }); continue; }
        if (p.download && !downloads) { plugins.push({ name: p.name, ok: false, skipped: true, error: 'needs a download' }); continue; }
        let got = null;
        try {
          got = await fetchSource(p.source, { label: p.name });
          const pv = pluginReg.preview(got.dir);
          if (pv.name !== p.name) throw new Error(`its source now holds another plugin (${pv.name})`);
          const was = pluginReg.list().find((x) => x.name === p.name);
          // The same files as the copy here: nothing to install.
          if (was && fs.existsSync(was.dir) && folderHash(got.dir) === folderHash(was.dir)) { plugins.push({ name: p.name, ok: true, from: p.version, version: pv.version || p.version, upToDate: true }); continue; }
          await pluginReg.install(got.dir, { source: p.source, market: was?.market || '' });
          if (was?.enabled === false) pluginReg.setEnabled(p.name, false);
          plugins.push({ name: p.name, ok: true, from: p.version, version: pv.version || '' });
        } catch (e) { plugins.push({ name: p.name, ok: false, error: e.message }); }
        finally { await got?.cleanup?.(); }
      }
      pluginsChanged();
      stopMcp(); // every server starts again with its new files and settings
      // Code intelligence first, so CodeGraph's MCP server starts again as the new version.
      const codeTools = !plan.codeTools.length ? [] : downloads ? await updateCodeTools(DATA).catch((e) => plan.codeTools.map((t) => ({ name: t.name, ok: false, error: e.message })))
        : plan.codeTools.map((t) => ({ id: t.id, name: t.name, ok: false, skipped: true, error: 'needs a download' }));
      let rea = null;
      if (codeTools.some((t) => t.id === 'rea' && t.ok && !t.upToDate)) await reaToolList(true).catch(() => null); // its new tools
      if (plan.rea) {
        stopRea();
        const prep = plan.reaHow === 'npm-global' && downloads ? await withDownload({ name: 'REA', kind: 'mcp', from: 'npm', step: 'update' }, async (d) => {
          const x = await prepareMcpUpdate({}, { how: 'npm-global', name: 'rea-agents' });
          if (x.error) d.fail(x.error);
          return x;
        }) : null;
        const r = await reaToolList(true).catch((e) => ({ found: false, error: e.message, tools: [] }));
        const started = r.found && !r.error;
        rea = prep ? { ok: started && !prep.error, from: prep.from, version: r.version || prep.version, upToDate: prep.upToDate, tools: r.tools.length, error: prep.error || r.error || '' }
          : plan.reaHow === 'npm-global' ? { ok: false, skipped: true, error: 'needs a download', tools: r.tools.length }
            : { ok: started, restarted: true, version: r.version || '', tools: r.tools.length, error: r.error || '' };
      }
      // Each server: looked up and made ready for its newest version (when it has one to look up), then restarted by name
      // (all at once), so a server whose start would download is not started without the OK.
      const mcp = await Promise.all(plan.mcp.map(async (s) => {
        if (s.builtIn === 'codegraph' && codeTools.some((t) => t.id === 'codegraph')) {
          await mcpTools(live.settings, ws || '', { refresh: true, wait: 45000, only: s.name }).catch(() => null);
          return { name: s.label, builtIn: s.builtIn, ok: true, hidden: true }; // listed once, as the program
        }
        if ((s.download || s.looksUp) && !downloads) return { name: s.label, ok: false, skipped: true, error: 'needs a download' };
        const status = listMcpServers(live.settings, ws || '').find((x) => x.name === s.name) || {};
        // On the download bar when its update downloads: from the look-up until it has started again (npx downloads then).
        const kind = mcpUpdateKind(status);
        const bar = MCP_DOWNLOADING.has(kind.how) && !kind.pinned ? beginDownload({ name: s.label || s.name, kind: 'mcp', from: kind.how, step: 'update' }) : null;
        try {
          const prep = await prepareMcpUpdate(status, kind);
          const x = (await mcpTools(live.settings, ws || '', { refresh: true, wait: 45000, only: s.name }).catch(() => ({ servers: [] }))).servers[0];
          if (!x) { bar?.fail('not found'); return { name: s.label, ok: false, error: 'not found' }; }
          const started = !!x.toolDefs?.length;
          const done = finishMcpUpdate(prep, x);
          const { how, from, version, upToDate, restarted, online, pinned } = done;
          const out = { name: mcpLabel(x), builtIn: x.builtIn || '', how, from, version: version || x.version || '', upToDate, restarted, online, pinned, tools: x.toolDefs?.length || 0,
            ok: started && !done.error, error: done.error || (started ? '' : redactKeys(x.error || x.state || '')) };
          if (out.ok) bar?.done(); else bar?.fail(out.error || 'did not start');
          return out;
        } finally { bar?.fail('stopped'); } // only when something above threw: an ended entry stays as it is
      }));
      return { plugins, mcp: mcp.filter((x) => !x.hidden), rea, codeTools };
    })();
    try { return await updating; } finally { updating = null; }
  }

  return { updateAll };
}
