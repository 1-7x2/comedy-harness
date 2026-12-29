// Plugins: get one, show what it holds and asks for, install it, and the marketplaces, moved out of public/app.js.
import { many, t as T, tl as Tl, inBrackets } from '/i18n.js';
import { windowTurn } from './windowturn.js';

export function createPluginsUi({
  $, api, confirmDialog, esc, loadMcpTools, loadSkillsFor, mods, openCustomizationsModal, openModal, state, toast,
}) {
  // ---- Plugins: get one (a download asks first), show what it holds and what it asks for, then install it.
  async function installPlugin(source, ws) {
    const k = await api('/api/plugins/source', { method: 'POST', body: JSON.stringify({ source }) }).catch(() => ({ download: true, kind: '?' }));
    if (k.download && !(await confirmDialog(T('Download this plugin?'), T('Getting {0} downloads it. Nothing is installed until you have seen what it holds.', source), T('Download')))) { openCustomizationsModal('plugins'); return; }
    toast(T('Getting {0}…', source));
    const r = await api('/api/plugins/preview', { method: 'POST', body: JSON.stringify({ source }) }).catch((e) => ({ error: e.message }));
    if (r.error) { toast(T('Couldn’t get the plugin: {0}', r.error), true); openCustomizationsModal('plugins'); return; }
    const pv = r.preview; const x = pv.parts || {};
    const row = (label, items) => (items?.length ? `<li><b>${esc(label)}</b> <span class="mono notranslate">${esc(items.join(', '))}</span></li>` : '');
    const fields = Object.entries(pv.userConfig || {}).slice(0, 20);
    const runs = [...(x?.hooks || []), ...(x?.mcpServers || []), ...(pv.server ? [[pv.server.command, ...(pv.server.args || [])].join(' ')] : [])];
    openModal(`<h2>${esc(r.installed ? T('Update {0}', pv.name) : T('Install {0}', pv.name))} <span class="muted notranslate" style="font-size:13px">${esc(pv.version || '')}${r.installed ? esc(inBrackets(T('now {0}', r.installed))) : ''}</span></h2>
    ${pv.description ? `<p class="sub notranslate">${esc(pv.description)}</p>` : ''}
    <ul style="font-size:13px;line-height:1.6;margin:8px 0 0 18px;padding:0">${pv.kind === 'mcpb' ? row(T('MCP Server:'), [[pv.server.command, ...(pv.server.args || [])].join(' ')]) : [row(T('Commands:'), x.commands), row(T('Skills:'), x.skills), row(T('Helper Agents:'), x.agents), row(T('Hooks (commands they run):'), x.hooks), row(T('MCP Servers:'), x.mcpServers), row(T('Mods:'), x.mods)].join('')}</ul>
    ${runs.length ? `<p class="muted" style="font-size:12px;margin-top:10px">${esc(T('Its hooks and MCP servers run commands on this PC whenever it is on. Install only what you trust.'))}</p>` : ''}
    ${fields.map(([key, c], i) => `<div class="field" style="margin-top:12px"><label for="pc-${i}" class="notranslate">${esc(`${c.title || key}${c.required ? ' *' : ''}`)}</label><input type="${c.sensitive ? 'password' : 'text'}" id="pc-${i}" class="notranslate" value="${esc(c.default != null ? String(c.default) : '')}" spellcheck="false">${c.description ? `<div class="muted notranslate" style="font-size:12px;margin-top:3px">${esc(c.description)}</div>` : ''}</div>`).join('')}
    <div class="modal-actions"><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="yes">${esc(r.installed ? T('Update') : T('Install'))}</button></div>`, (el) => {
      el.querySelector('[data-x=no]').onclick = () => openCustomizationsModal('plugins');
      const yesBtn = el.querySelector('[data-x=yes]');
      yesBtn.onclick = async () => {
        const config = {};
        for (const [i, [key, c]] of fields.entries()) { const val = $(`#pc-${i}`, el).value; if (c.required && !val.trim()) { $(`#pc-${i}`, el).focus(); toast(T('Fill in “{0}” first.', c.title || key)); return; } config[key] = val; }
        yesBtn.disabled = true;
        const done = await api('/api/plugins/install', { method: 'POST', body: JSON.stringify({ token: r.token, config: fields.length ? config : undefined }) }).catch((e) => ({ error: e.message }));
        if (done.error) { toast(done.error, true); yesBtn.disabled = false; return; }
        toast(T('Installed {0}', done.name));
        await pluginsChanged(ws);
        if (el.isConnected) openCustomizationsModal('plugins');
      };
    });
  }
  // A plugin turned on, off, installed or removed: its commands, skills, MCP servers and mods change.
  async function pluginsChanged(ws) {
    state.custWs = null;
    await loadSkillsFor(state.current, true).catch(() => {});
    await loadMcpTools(ws, { wait: 1000 });
    await mods.start();
  }
  async function addMarketplace(source) {
    const k = await api('/api/plugins/source', { method: 'POST', body: JSON.stringify({ source }) }).catch(() => ({ download: true }));
    if (k.download && !(await confirmDialog(T('Download this marketplace?'), T('Getting {0} downloads its list of plugins (no plugin is installed yet).', source), T('Download')))) return '';
    const r = await api('/api/plugins/market/add', { method: 'POST', body: JSON.stringify({ source }) }).catch((e) => ({ error: e.message }));
    toast(r.error ? T('Couldn’t add the marketplace: {0}', r.error) : `${T('Added {0}', r.name)} · ${many((r.plugins || []).length, '1 plugin', '{0} plugins')}`, !!r.error);
    return r.error ? '' : r.name;
  }
  async function browseMarketplace(name, ws) {
    const still = windowTurn();
    const r = await api(`/api/plugins/market?name=${encodeURIComponent(name)}`).catch((e) => ({ error: e.message }));
    if (r.error) { toast(r.error, true); return; }
    if (!still()) return;
    if (r.missing) { const got = await addMarketplace(r.source); if (got) await browseMarketplace(got, ws); return; } // (it came with Import All, without its list)
    const mkPlugins = r.plugins || []; const mkInstalled = r.installed || [];
    openModal(`<h2 class="notranslate">${esc(r.name)}</h2>${r.description ? `<p class="sub notranslate">${esc(r.description)}</p>` : ''}
    <div class="cust-grid">${mkPlugins.map((x, i) => `<div class="cust-card"><div class="cust-card-head"><span class="notranslate">${esc(x.name)}</span>${mkInstalled.includes(x.name) ? `<span class="cust-badge">${esc(Tl('installed'))}</span>` : ''}</div>
      ${x.description ? `<p class="notranslate">${esc(x.description)}</p>` : ''}
      <div class="aux-actions"><button class="aux-mini" data-mk-install="${i}">${esc(mkInstalled.includes(x.name) ? T('Update') : T('Install'))}</button></div></div>`).join('') || `<div class="aux-empty">${esc(T('No plugins listed'))}</div>`}</div>
    <div class="modal-actions"><button class="btn" data-x="back">Back</button></div>`, (el) => {
      $('#modal').classList.add('wide');
      el.querySelector('[data-x=back]').onclick = () => openCustomizationsModal('plugins');
      el.querySelectorAll('[data-mk-install]').forEach((b) => b.onclick = () => installPlugin(mkPlugins[+b.dataset.mkInstall].source, ws));
    });
  }

  return { installPlugin, addMarketplace, pluginsChanged, browseMarketplace };
}
