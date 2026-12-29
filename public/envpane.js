// Environments (lib/environments.js on the server): named places the AI works in — a folder on this PC, an isolated
// Git worktree, another machine over SSH, or a WSL distribution — each with its own variables, setup script and
// internet / permission overrides. Plus the setup check (/doctor: lib/desktoptools.js runDoctor).
// Running a setup script and deleting an environment ask first (ctx.confirmDialog).
// ctx: { ws, api, esc, T, toast, confirmDialog, openModal, closeModal, applyEnvironment?, pickFolder? }

import { dateLocale, many, tl as Tl, tr } from './i18n.js';
import { osWords, hasWsl } from './os.js';
import { windowTurn } from './windowturn.js';
const enc = encodeURIComponent;
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,80}$/;
const ic = (n, size = 0) => `<svg class="ic${size ? '' : ' sm'}"${size ? ` style="width:${size}px;height:${size}px"` : ''} aria-hidden="true"><use href="#i-${n}"/></svg>`;
const btnCss = 'display:inline-flex;align-items:center;gap:var(--gap-6)';
const baseName = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '';
const errHtml = (esc, msg) => `<div class="err" style="margin:6px 0;font-size:12.5px">${esc(msg)}</div>`;
// The view stays put across the confirm dialogs that take the modal's place.
const S = { envs: [], defaultId: '', draft: null, tests: {}, outputs: {}, discover: null, discoverWs: null };

const typeLabel = (T, t) => ({ local: T('Local'), worktree: T('Git Worktree'), ssh: T('SSH'), wsl: T('WSL'), docker: 'Docker', devcontainer: 'Dev Container' }[t] || t);
// What the test of an environment found (testEnvironment in lib/environments.js), in the app's words and language. What ssh, WSL
// or the container itself answered stays as it is.
const FOUND = [
  [/^No folder path configured\.$/, 'No folder chosen yet'], [/^(?:Host f|F)older does not exist: (.+)$/s, 'This folder isn’t there: {0}'], [/^Not a folder: (.+)$/s, 'This is a file, not a folder: {0}'],
  [/^Worktree environments require/, 'A worktree needs a Git repository, and this folder isn’t one.'], [/^Git repository has no commits/, 'This Git repository has no commit yet. Make one first.'],
  [/^Ready \((.+)\)$/s, 'Ready ({0})'], [/^Folder ready: (.+)$/s, 'The folder is ready: {0}'], [/^Connected \((.+)\)$/s, 'Connected ({0})'], [/^Invalid SSH host/, 'That isn’t an SSH address. Write it like user@host:/path/to/folder.'],
  [/^(SSH|WSL) exited with code (.+)$/, '{0} ended with exit code {1}'], [/^(Container) exec exited with code (.+)$/, '{0} ended with exit code {1}'],
  [/^No WSL distribution/, 'Choose a WSL distribution first'], [/^WSL distribution "(.+)" is not installed\.$/, 'The WSL distribution “{0}” isn’t installed.'], [/^WSL ready \((.+)\)$/s, 'WSL is ready ({0})'],
  [/^No container name/, 'Write the container’s name or an image first'], [/^Container ready \((.+)\)$/s, 'The container is ready ({0})'], [/^(\S+) ready \((.+); container not started yet\)$/s, '{0} is ready ({1}). The container starts when it is needed.'],
  [/^Container "(.+)" is not running/s, 'The container “{0}” isn’t running, and there is no image to start one from.'],
];
export function foundText(message, T) {
  const m = String(message || ''); for (const [re, text] of FOUND) { const hit = re.exec(m); if (hit) return T(text, ...hit.slice(1)); }
  return T(m);
}
const netLabels = (T) => [['inherit', T('Same as Settings')], ['all', T('All Sites')], ['allowlist', T('Allowed Sites Only')], ['off', T('Off')]];
const permLabels = (T) => [['inherit', T('Same as Settings')], ['ask', T('Ask Every Time')], ['reads', T('Auto-Read')], ['workspace', T('Workspace Write')], ['sandbox', T('Sandbox')], ['auto', T('Auto')], ['dontask', T("Don’t Ask")], ['all', T('Turbo')]];

// "KEY=VALUE" lines -> { vars, bad: [line numbers] }. Blank lines and # comments are skipped; "export " and quotes are fine.
function parseEnvVars(text) {
  const vars = {}; const bad = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const m = /^(?:export\s+)?([^=\s]+)\s*=\s*(.*)$/.exec(line);
    if (!m || !ENV_KEY.test(m[1])) { bad.push(i + 1); return; }
    let v = m[2];
    if (v.length >= 2 && /^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    vars[m[1]] = v;
  });
  return { vars, bad };
}
const varsText = (vars) => Object.entries(vars || {}).map(([k, v]) => `${k}=${v}`).join('\n');

async function discover(ctx, force = false) {
  if (force || !S.discover || S.discoverWs !== (ctx.ws || '')) {
    S.discover = await ctx.api(`/api/environments/discover?workspace=${enc(ctx.ws || '')}`).catch((e) => ({ error: e.message }));
    S.discoverWs = ctx.ws || '';
  }
  return S.discover;
}
async function pickFolder(ctx, start) {
  if (ctx.pickFolder) return ctx.pickFolder(start);
  if (window.comedyDesktop?.pickFolder) {
    try { return (await window.comedyDesktop.pickFolder(start || '', ctx.T('Choose a Folder'))) || null; } catch { /* the server's picker below */ }
  }
  const r = await ctx.api('/api/fs/pick', { method: 'POST', body: JSON.stringify({ start, purpose: 'folder' }) }).catch((e) => ({ error: e.message }));
  if (r.error) { ctx.toast(r.error, true); return null; }
  return r.cancelled ? null : r.path;
}

export async function openEnvironmentsModal(ctx) {
  S.draft = null;
  return envList(ctx);
}

// ---- the list
async function envList(ctx) {
  const still = windowTurn();
  const { esc, T } = ctx;
  const r = await ctx.api('/api/environments').catch((e) => ({ error: e.message }));
  S.envs = [...(r.environments || [])].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)); S.defaultId = r.defaultEnvironmentId || '';
  const card = (e) => cardHtml(ctx, e);
  if (!still()) return;
  ctx.openModal(`<h2>${esc(T('Environments'))}</h2>
    <p class="sub">${esc(hasWsl(ctx.platform) ? T('Where the AI works: a folder on this PC, an isolated Git worktree, another machine over SSH, or a WSL distribution. Each keeps its own variables and setup script.') : T('Where the AI works: a folder on this PC, an isolated Git worktree, or another machine over SSH. Each keeps its own variables and setup script.'))}</p>
    <div class="aux-actions" style="margin:0 0 12px">
      <button type="button" class="btn small primary" data-ev="new" style="${btnCss}">${ic('plus')}${esc(T('New Environment'))}</button>
      ${ctx.ws ? `<button type="button" class="btn small" data-ev="current" style="${btnCss}" title="${esc(ctx.ws)}">${ic('folder')}${esc(T('Save Current Folder'))}</button>` : ''}
    </div>
    ${r.error ? errHtml(esc, r.error) : ''}
    <div class="group-label">${esc(T('Saved ({0})', S.envs.length))}</div>
    <div class="cust-grid env-grid">${S.envs.map(card).join('') || `<div class="aux-empty" style="grid-column:1/-1">${esc(T('No environments yet. Add one, or save the current folder.'))}</div>`}</div>
    <div class="group-label" style="margin-top:16px">${esc(T('Discovered on This PC'))}</div>
    <div id="env-discover"><div class="muted" style="font-size:12px">${esc(looking(ctx))}</div></div>
    <div class="modal-actions"><button type="button" class="btn" data-ev="close">${esc(T('Close'))}</button></div>`, (el) => {
    el.classList.add('wide');
    el.querySelector('[data-ev=close]').onclick = () => ctx.closeModal();
    el.querySelector('[data-ev=new]').onclick = () => { S.draft = newDraft({ type: 'local' }); envEdit(ctx); };
    const cur = el.querySelector('[data-ev=current]');
    if (cur) cur.onclick = async () => {
      cur.disabled = true;
      const d = await discover(ctx);
      if (!el.isConnected) return;
      const g = d?.git;
      S.draft = g
        ? newDraft({ type: 'worktree', name: g.name || baseName(ctx.ws), localPath: g.root || ctx.ws, baseBranch: g.defaultBranch || '' })
        : newDraft({ type: 'local', name: baseName(ctx.ws), localPath: ctx.ws });
      envEdit(ctx);
    };
    el.querySelectorAll('.env-card').forEach((c) => wireCard(ctx, el, c));
    fillDiscover(ctx, el);
  });
}

function cardHtml(ctx, e) {
  const { esc, T } = ctx;
  const vars = Object.keys(e.envVars || {}).length;
  const isDefault = e.id === S.defaultId;
  const test = S.tests[e.id]; const out = S.outputs[e.id];
  const where = e.type === 'ssh' && !e.workspace ? e.ssh?.host : e.workspace;
  const net = netLabels(T).find(([k]) => k === e.internetPolicy);
  const perm = permLabels(T).find(([k]) => k === e.defaultPermission);
  const more = (e.folders || []).length;
  const facts = [
    more ? (more === 1 ? T('1 more folder') : T('{0} more folders', more)) : '',
    vars === 1 ? T('1 variable') : T('{0} variables', vars),
    e.setupScript ? T('setup script') : '',
    e.type === 'worktree' && e.baseBranch ? T('from {0}', e.baseBranch) : '',
    e.internetPolicy && e.internetPolicy !== 'inherit' && net ? T('Internet: {0}', net[1]) : '',
    e.defaultPermission && e.defaultPermission !== 'inherit' && perm ? T('Permission: {0}', perm[1]) : '',
  ].filter(Boolean);
  return `<div class="cust-card env-card${isDefault ? ' env-default' : ''}${e.pinned ? ' env-pinned' : ''}" data-id="${esc(e.id)}">
    <div class="cust-card-head"><span class="notranslate" style="min-width:0;overflow-wrap:anywhere">${esc(e.name)}</span><span style="display:inline-flex;gap:4px;flex:none;align-items:center">${e.pinned ? `<span class="env-pin-mark" title="${esc(T('Pinned'))}" aria-label="${esc(T('Pinned'))}">${ic('pin-fill', 13)}</span>` : ''}${isDefault ? `<span class="cust-badge env-default-badge" style="color:var(--accent);border-color:color-mix(in srgb, var(--accent) 45%, var(--line-2))">${esc(T('Default'))}</span>` : ''}<span class="cust-badge env-type">${esc(typeLabel(T, e.type))}</span></span></div>
    <p class="mono notranslate">${esc(where || '—')}</p>
    ${more ? `<p class="mono notranslate env-more-folders">${(e.folders || []).map((f) => `+ ${esc(f)}`).join('<br>')}</p>` : ''}
    <p>${facts.map(esc).join(' · ')}</p>
    ${test ? `<p class="env-test" style="display:flex;gap:var(--gap-5);align-items:flex-start;color:${test.ok ? 'var(--ok)' : 'var(--bad)'}">${ic(test.ok ? 'circle-check' : 'alert', 13)}<span class="notranslate" style="overflow-wrap:anywhere">${esc(foundText(test.message, T))}</span></p>` : ''}
    ${out ? `<pre class="task-log env-output notranslate" style="margin:0">${esc(out)}</pre>` : ''}
    <div class="aux-actions">
      ${ctx.applyEnvironment ? `<button type="button" class="aux-mini primary" data-ea="use">${esc(T('Use Here'))}</button>` : ''}
      <button type="button" class="aux-mini" data-ea="test">${esc(T('Test'))}</button>
      ${e.setupScript ? `<button type="button" class="aux-mini" data-ea="setup">${esc(T('Run Setup'))}</button>` : ''}
      <button type="button" class="aux-mini" data-ea="pin">${esc(e.pinned ? T('Unpin') : T('Pin'))}</button>
      <button type="button" class="aux-mini" data-ea="edit">${esc(T('Edit'))}</button>
      <button type="button" class="aux-mini" data-ea="${isDefault ? 'undefault' : 'default'}">${esc(isDefault ? T('Unset Default') : T('Set Default'))}</button>
      <button type="button" class="aux-mini danger" data-ea="delete">${esc(T('Delete'))}</button>
    </div></div>`;
}

function wireCard(ctx, el, c) {
  const { T } = ctx;
  const e = S.envs.find((x) => x.id === c.dataset.id); if (!e) return;
  const on = (k, fn) => { const b = c.querySelector(`[data-ea=${k}]`); if (b) b.onclick = fn; };
  const redraw = () => { const fresh = document.createElement('div'); fresh.innerHTML = cardHtml(ctx, e); const n = fresh.firstElementChild; c.replaceWith(n); wireCard(ctx, el, n); };
  on('use', async () => {
    try { await ctx.applyEnvironment(e); } catch (err) { ctx.toast(err.message, true); return; }
    ctx.toast(T('Using {0}', e.name));
    ctx.closeModal();
  });
  on('test', async () => {
    const b = c.querySelector('[data-ea=test]'); b.disabled = true; b.textContent = T('Testing…');
    S.tests[e.id] = await ctx.api(`/api/environments/${enc(e.id)}/test`, { method: 'POST', body: '{}' }).catch((err) => ({ ok: false, message: err.message }));
    if (c.isConnected) redraw();
  });
  on('setup', async () => {
    const where = e.workspace || e.ssh?.host || '';
    const ok = await ctx.confirmDialog(T('Run the setup script of {0}?', e.name), T('Its commands run now in {0}. Only run scripts you trust.', where || T('this environment')), T('Run'));
    if (!ok) return envList(ctx);
    ctx.toast(T('Running the setup script…'));
    const cwd = e.type === 'local' || e.type === 'worktree' ? e.workspace : (ctx.ws || '');
    const run = (download) => ctx.api('/api/environments/run-setup', { method: 'POST', body: JSON.stringify({ id: e.id, workspace: cwd, download }) }).catch((err) => ({ error: err.message }));
    let r = await run();
    if (r.needsImage) { // the container's image isn't here: a download, so it asks first
      if (!(await ctx.askImageDownload(r.needsImage))) return envList(ctx);
      ctx.toast(T('Downloading {0}…', r.needsImage)); r = await run(r.needsImage);
    }
    if (r.error) ctx.toast(r.error, true);
    else {
      S.outputs[e.id] = `${T('Exit code {0}', r.code ?? '?')}\n${String(r.output || '').slice(-6000)}`;
      ctx.toast(r.code === 0 ? T('Setup finished') : T('Setup ended with exit code {0}.', r.code), r.code !== 0);
    }
    envList(ctx);
  });
  // Pinned environments sit at the very top of the list (and of every other list of them).
  on('pin', async () => {
    const r = await ctx.api(`/api/environments/${enc(e.id)}`, { method: 'PUT', body: JSON.stringify({ pinned: !e.pinned }) }).catch((err) => ({ error: err.message }));
    if (r.error) ctx.toast(r.error, true); else ctx.toast(e.pinned ? T('Unpinned {0}', e.name) : T('Pinned {0} to the top', e.name));
    envList(ctx);
  });
  on('edit', () => {
    S.draft = newDraft({ ...e, localPath: e.type === 'local' || e.type === 'worktree' ? e.workspace : '', varsText: varsText(e.envVars) });
    envEdit(ctx);
  });
  const setDefault = async (id) => {
    const r = await ctx.api('/api/environments/default', { method: 'POST', body: JSON.stringify({ id }) }).catch((err) => ({ error: err.message }));
    if (r.error) ctx.toast(r.error, true); else ctx.toast(id ? T('{0} is now the default environment.', e.name) : T('No default environment'));
    envList(ctx);
  };
  on('default', () => setDefault(e.id));
  on('undefault', () => setDefault(''));
  on('delete', async () => {
    if (!(await ctx.confirmDialog(T('Delete {0}?', e.name), T('The environment, its variables and its setup script are removed from Comedy Harness. Files on disk aren’t touched.'), T('Delete')))) return envList(ctx);
    const r = await ctx.api(`/api/environments/${enc(e.id)}`, { method: 'DELETE' }).catch((err) => ({ error: err.message }));
    ctx.toast(r.error || T('Deleted {0}', e.name), !!r.error);
    delete S.tests[e.id]; delete S.outputs[e.id];
    envList(ctx);
  });
}

const looking = (ctx) => (hasWsl(ctx.platform) ? ctx.T('Looking for SSH hosts and WSL distributions…') : ctx.T('Looking for SSH hosts…'));
// SSH hosts from ~/.ssh/config and, on Windows, the installed WSL distributions, one click each.
async function fillDiscover(ctx, el, force = false) {
  const { esc, T } = ctx;
  const box = el.querySelector('#env-discover');
  const d = await discover(ctx, force);
  if (!box.isConnected) return;
  if (d.error) { box.innerHTML = errHtml(esc, d.error); return; }
  const hosts = d.sshHosts || []; const wsl = d.wsl || {}; const distros = wsl.distros || [];
  const hasSsh = (h) => S.envs.some((e) => e.type === 'ssh' && String(e.ssh?.host || '').toLowerCase() === h.alias.toLowerCase());
  const savedWsl = (x) => S.envs.some((e) => e.type === 'wsl' && String(e.wsl?.distro || '').toLowerCase() === x.name.toLowerCase());
  const added = `<span class="cust-badge">${esc(T('Added'))}</span>`;
  const row = (inner, action) => `<div class="aux-card env-disc" style="flex-direction:row;align-items:center;gap:8px;padding:7px 10px">${inner}${action}</div>`;
  const wslNote = wsl.error ? tr(wsl.error) : T('WSL isn’t available.');
  box.innerHTML = `<div style="display:flex;flex-direction:column;gap:var(--gap-5)">
    <div class="muted" style="font-size:12px;display:flex;align-items:center;gap:var(--gap-6);margin-top:2px">${ic('terminal')}${esc(T('SSH Hosts in ~/.ssh/config'))}</div>
    ${hosts.length ? hosts.map((h, i) => row(`<div style="flex:1;min-width:0"><span class="mono notranslate" style="font-size:12.5px">${esc(h.alias)}</span><div class="muted mono notranslate" style="font-size:11.5px;overflow-wrap:anywhere">${esc(`${h.user ? `${h.user}@` : ''}${h.hostName || h.alias}${h.port && h.port !== 22 ? `:${h.port}` : ''}`)}</div></div>`, hasSsh(h) ? added : `<button type="button" class="aux-mini" data-ssh="${i}" style="gap:var(--gap-5)">${ic('plus')}${esc(T('Add SSH Environment'))}</button>`)).join('') : `<div class="muted" style="font-size:12px">${esc(T('No host aliases found in ~/.ssh/config.'))}</div>`}
    ${!hasWsl(ctx.platform) ? '' : `<div class="muted" style="font-size:12px;display:flex;align-items:center;gap:var(--gap-6);margin-top:8px">${ic('laptop')}${esc(T('WSL Distributions'))}</div>`}
    ${!hasWsl(ctx.platform) ? '' : wsl.available && distros.length ? distros.map((x, i) => row(`<div style="flex:1;min-width:0"><span class="mono notranslate" style="font-size:12.5px">${esc(x.name)}</span>${x.isDefault ? ` <span class="cust-badge">${esc(Tl('default'))}</span>` : ''}<div class="muted" style="font-size:11.5px"><span class="notranslate">${esc(String(x.state || ''))}</span> · ${esc(T('WSL {0}', x.version))}</div></div>`, savedWsl(x) ? added : `<button type="button" class="aux-mini" data-wsl="${i}" style="gap:var(--gap-5)">${ic('plus')}${esc(T('Add WSL Environment'))}</button>`)).join('') : `<div class="muted" style="font-size:12px">${esc(wslNote).replace(/`([^`]+)`/g, '<code class="notranslate">$1</code>')}</div>`}
    <div class="aux-actions"><button type="button" class="aux-mini" data-dv="rescan" style="gap:var(--gap-5)">${ic('refresh')}${esc(T('Scan Again'))}</button></div></div>`;
  const add = async (body, name, btn) => {
    const r = await ctx.api('/api/environments', { method: 'POST', body: JSON.stringify(body) }).catch((err) => ({ error: err.message }));
    if (r.error) { if (btn) btn.disabled = false; ctx.toast(r.error, true); return; }
    ctx.toast(T('Added {0}', name));
    envList(ctx);
  };
  box.querySelectorAll('[data-ssh]').forEach((b) => b.onclick = () => {
    const h = hosts[Number(b.dataset.ssh)]; b.disabled = true;
    add({ type: 'ssh', name: h.alias, ssh: { host: h.alias, user: h.user || '', port: h.port || 22, identityFile: h.identityFile || '', remotePath: '~' } }, h.alias, b);
  });
  box.querySelectorAll('[data-wsl]').forEach((b) => b.onclick = () => {
    const x = distros[Number(b.dataset.wsl)]; b.disabled = true;
    add({ type: 'wsl', name: x.name, wsl: { distro: x.name, remotePath: '~' } }, x.name, b);
  });
  box.querySelector('[data-dv=rescan]').onclick = () => { box.innerHTML = `<div class="muted" style="font-size:12px">${esc(looking(ctx))}</div>`; fillDiscover(ctx, el, true); };
}

// ---- create / edit
function newDraft(src = {}) {
  return {
    id: src.id || '', name: src.name || '', type: src.type || 'local', localPath: src.localPath || '',
    baseBranch: src.baseBranch || '', branchPrefix: src.branchPrefix || 'comedy/',
    ssh: { host: '', user: '', port: 22, identityFile: '', remotePath: '~', ...(src.ssh || {}) },
    wsl: { distro: '', remotePath: '~', ...(src.wsl || {}) },
    setupScript: src.setupScript || '', varsText: src.varsText || '', symlinkDirectories: src.symlinkDirectories || [],
    folders: [...(src.folders || [])],
    internetPolicy: src.internetPolicy || 'inherit', defaultPermission: src.defaultPermission || 'inherit',
  };
}

function envEdit(ctx) {
  const { esc, T } = ctx;
  const d = S.draft; const isNew = !d.id;
  const types = [['local', T('Local')], ['worktree', T('Git Worktree')], ['ssh', T('SSH')], ...(hasWsl(ctx.platform) || d.type === 'wsl' ? [['wsl', T('WSL')]] : [])]; // (WSL: Linux inside Windows)
  const help = { local: T('A folder on this PC. The AI works in it directly.'), worktree: T('A Git repository on this PC. Each chat gets its own branch and working copy, so work in parallel never collides.'), ssh: T('A folder on another machine, reached over SSH.'), wsl: T('A folder inside a WSL Linux distribution on this PC.') };
  const browseBtn = (id, purpose) => `<button type="button" class="btn" data-browse="#${id}" data-purpose="${purpose}">${esc(T('Browse…'))}</button>`;
  const field = (id, label, value, { placeholder = '', mono = true, hint = '', type = 'text', browse = '' } = {}) => `<div class="field"><label for="${id}">${esc(label)}</label>${browse ? '<div class="with-browse">' : ''}<input type="${type}" id="${id}" class="${mono ? 'mono ' : ''}notranslate" value="${esc(value ?? '')}" placeholder="${esc(placeholder)}" spellcheck="false" autocomplete="off">${browse ? `${browseBtn(id, browse)}</div>` : ''}${hint ? `<div class="help">${esc(hint)}</div>` : ''}</div>`;
  const select = (id, label, items, value) => `<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}">${items.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  const typeFields = () => {
    if (d.type === 'local' || d.type === 'worktree') {
      const pathField = `<div class="field"><label for="ee-path">${esc(T('Path'))}</label><div style="display:flex;gap:var(--gap-6);align-items:center"><input type="text" id="ee-path" class="mono notranslate" style="flex:1;min-width:0" value="${esc(d.localPath)}" placeholder="${esc(osWords(ctx.platform).path)}" spellcheck="false" autocomplete="off"><button type="button" class="btn small" data-ee="browse" style="flex:none">${esc(T('Browse…'))}</button></div></div>`;
      // More folders, like Claude's "Add Folder": the AI can work in these too.
      const foldersField = `<div class="field"><label>${esc(T('More Folders'))}</label><div class="ee-folders">${d.folders.map((f, i) => `<div class="ee-folder"><span class="mono notranslate">${esc(f)}</span><button type="button" class="icon-btn" data-ee-rm="${i}" title="${esc(T('Remove'))}" aria-label="${esc(T('Remove'))}">${ic('x', 13)}</button></div>`).join('')}</div><button type="button" class="btn small" data-ee="add-folder" style="${btnCss}">${ic('plus')}${esc(T('Add Folder'))}</button><div class="help">${esc(T('The AI can read and work in these as well as the main folder. Chats that use this environment get them.'))}</div></div>`;
      if (d.type === 'local') return pathField + foldersField;
      return `${pathField}${foldersField}<div class="field-row">${field('ee-base', T('Base Branch'), d.baseBranch, { placeholder: 'main', hint: T('New chat branches start from here.') })}${field('ee-prefix', T('Branch Prefix'), d.branchPrefix, { placeholder: 'comedy/', hint: T('Chat branches are named like comedy/fix-login.') })}</div>`;
    }
    if (d.type === 'ssh') {
      return `<div class="field-row">${field('ee-host', T('Host'), d.ssh.host, { placeholder: 'my-server' })}${field('ee-user', T('User'), d.ssh.user, { placeholder: T('from ~/.ssh/config') })}</div>
        <div class="field-row">${field('ee-port', T('Port'), d.ssh.port || 22, { type: 'number' })}${field('ee-key', T('Identity File'), d.ssh.identityFile, { placeholder: '~/.ssh/id_ed25519', browse: 'key' })}</div>
        ${field('ee-rpath', T('Remote Folder'), d.ssh.remotePath, { placeholder: '~/projects/app' })}`;
    }
    const names = [...new Set([...(S.discover?.wsl?.distros || []).map((x) => x.name), d.wsl.distro].filter(Boolean))];
    const distro = names.length
      ? `<div class="field"><label for="ee-distro">${esc(T('Distribution'))}</label><select id="ee-distro" class="notranslate">${names.map((x) => `<option value="${esc(x)}" ${x === d.wsl.distro ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`
      : field('ee-distro', T('Distribution'), d.wsl.distro, { placeholder: 'Ubuntu', hint: S.discover ? T('No WSL distributions were found on this PC.') : T('Looking for WSL distributions…') });
    return `${distro}${field('ee-wpath', T('Folder Inside WSL'), d.wsl.remotePath, { placeholder: '~/projects/app' })}`;
  };
  ctx.openModal(`<h2>${esc(isNew ? T('New Environment') : T('Edit Environment'))}</h2>
    <p class="sub" id="ee-help">${esc(help[d.type])}</p>
    <div class="field"><label>${esc(T('Type'))}</label><div class="seg env-type-seg" role="radiogroup">${types.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === d.type}" data-type="${v}" class="${v === d.type ? 'on' : ''}">${esc(l)}</button>`).join('')}</div></div>
    ${field('ee-name', T('Name'), d.name, { mono: false, placeholder: T('My Project') })}
    <div id="ee-type-fields">${typeFields()}</div>
    <div class="field"><label for="ee-setup">${esc(T('Setup Script'))}</label><textarea id="ee-setup" class="mono notranslate" spellcheck="false" placeholder="npm install">${esc(d.setupScript)}</textarea><div class="help">${esc(hasWsl(ctx.platform) ? T('Commands that get this environment ready, like installing packages. PowerShell on Windows; bash over SSH and in WSL.') : T('Commands that get this environment ready, like installing packages. They run in bash.'))}</div></div>
    <div class="field"><label for="ee-vars">${esc(T('Environment Variables'))}</label><textarea id="ee-vars" class="mono notranslate" spellcheck="false" placeholder="API_URL=http://localhost:3000&#10;DEBUG=1">${esc(d.varsText)}</textarea><div class="help">${esc(T('One KEY=VALUE per line. Lines starting with # are skipped. Sandboxed commands never get them.'))}</div></div>
    <div class="field-row">${select('ee-net', T('Internet Access'), netLabels(T), d.internetPolicy)}${select('ee-perm', T('Default Permission'), permLabels(T), d.defaultPermission)}</div>
    <div id="ee-test" class="env-test" style="font-size:12.5px"></div>
    <div class="modal-actions"><button type="button" class="btn" data-ee="back">${esc(T('Back'))}</button><button type="button" class="btn" data-ee="test">${esc(T('Test Connection'))}</button><button type="button" class="btn primary" data-ee="save">${esc(T('Save'))}</button></div>`, (el) => {
    el.classList.add('wide');
    const val = (id) => el.querySelector(`#${id}`)?.value;
    // Everything typed goes into the draft, so switching type (or a dialog) loses nothing.
    const collect = () => {
      d.name = val('ee-name') ?? d.name;
      if (el.querySelector('#ee-path')) d.localPath = val('ee-path').trim();
      if (el.querySelector('#ee-base')) { d.baseBranch = val('ee-base').trim(); d.branchPrefix = val('ee-prefix').trim(); }
      if (el.querySelector('#ee-host')) d.ssh = { host: val('ee-host').trim(), user: val('ee-user').trim(), port: Number(val('ee-port')) || 22, identityFile: val('ee-key').trim(), remotePath: val('ee-rpath').trim() || '~' };
      if (el.querySelector('#ee-distro')) d.wsl = { distro: val('ee-distro').trim(), remotePath: val('ee-wpath').trim() || '~' };
      d.setupScript = val('ee-setup') ?? d.setupScript;
      d.varsText = val('ee-vars') ?? d.varsText;
      d.internetPolicy = val('ee-net') || 'inherit';
      d.defaultPermission = val('ee-perm') || 'inherit';
    };
    const wireType = () => {
      // The WSL list comes from the discovery scan; fill the picker in once it is there.
      if (d.type === 'wsl' && !S.discover) {
        discover(ctx).then(() => {
          if (!el.isConnected || d.type !== 'wsl' || !el.querySelector('#ee-distro')) return;
          collect(); el.querySelector('#ee-type-fields').innerHTML = typeFields(); wireType();
        });
      }
      const b = el.querySelector('[data-ee=browse]');
      if (b) b.onclick = async () => {
        collect();
        const picked = await pickFolder(ctx, d.localPath || ctx.ws || '');
        if (!picked || !el.isConnected) return;
        const pathEl = el.querySelector('#ee-path');
        if (!pathEl) return;
        pathEl.value = picked; d.localPath = picked;
        const name = el.querySelector('#ee-name');
        if (name && !name.value.trim()) { name.value = baseName(picked); d.name = name.value; }
      };
      const redrawFields = () => { collect(); el.querySelector('#ee-type-fields').innerHTML = typeFields(); wireType(); };
      const add = el.querySelector('[data-ee=add-folder]');
      if (add) add.onclick = async () => {
        collect();
        const picked = await pickFolder(ctx, d.folders.at(-1) || d.localPath || ctx.ws || '');
        if (!picked || !el.isConnected) return;
        const same = (a, b) => String(a).replace(/[\\/]+$/, '').toLowerCase() === String(b).replace(/[\\/]+$/, '').toLowerCase();
        if (same(picked, d.localPath) || d.folders.some((f) => same(f, picked))) { ctx.toast(T('That folder is already in this environment.')); return; }
        d.folders.push(picked);
        redrawFields();
      };
      el.querySelectorAll('[data-ee-rm]').forEach((b) => b.onclick = () => { d.folders.splice(Number(b.dataset.eeRm), 1); redrawFields(); });
    };
    el.querySelectorAll('[data-type]').forEach((b) => b.onclick = () => {
      collect();
      d.type = b.dataset.type;
      el.querySelectorAll('[data-type]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
      el.querySelector('#ee-help').textContent = help[d.type];
      el.querySelector('#ee-type-fields').innerHTML = typeFields();
      el.querySelector('#ee-test').innerHTML = '';
      wireType();
    });
    wireType();
    // The payload the server's normalizeEnvironment takes; null (and a message) when something is missing.
    const build = () => {
      collect();
      const { vars, bad } = parseEnvVars(d.varsText);
      if (bad.length) { ctx.toast(bad.length === 1 ? T('Line {0} of the variables isn’t KEY=VALUE.', bad[0]) : T('Lines {0} of the variables aren’t KEY=VALUE.', bad.join(', ')), true); el.querySelector('#ee-vars').focus(); return null; }
      const need = (id, msg) => { ctx.toast(msg, true); el.querySelector(`#${id}`)?.focus(); return null; };
      if ((d.type === 'local' || d.type === 'worktree') && !d.localPath) return need('ee-path', T('Choose the folder first.'));
      if (d.type === 'ssh' && !d.ssh.host) return need('ee-host', T('Fill in the SSH host first.'));
      if (d.type === 'wsl' && !d.wsl.distro) return need('ee-distro', T('Choose the WSL distribution first.'));
      const name = d.name.trim() || (d.type === 'ssh' ? d.ssh.host : d.type === 'wsl' ? d.wsl.distro : baseName(d.localPath)) || T('Environment');
      return {
        name, type: d.type,
        workspace: d.type === 'local' || d.type === 'worktree' ? d.localPath : '',
        baseBranch: d.type === 'worktree' ? d.baseBranch : '', branchPrefix: d.branchPrefix || 'comedy/',
        setupScript: d.setupScript, envVars: vars, symlinkDirectories: d.symlinkDirectories,
        folders: d.type === 'local' || d.type === 'worktree' ? d.folders : [],
        ...(d.type === 'ssh' ? { ssh: d.ssh } : {}), ...(d.type === 'wsl' ? { wsl: d.wsl } : {}),
        internetPolicy: d.internetPolicy, defaultPermission: d.defaultPermission,
      };
    };
    el.querySelector('[data-ee=back]').onclick = () => { S.draft = null; envList(ctx); };
    el.querySelector('[data-ee=test]').onclick = async () => {
      const body = build(); if (!body) return;
      const box = el.querySelector('#ee-test');
      const tb = el.querySelector('[data-ee=test]'); tb.disabled = true;
      box.innerHTML = `<span class="muted">${esc(T('Testing…'))}</span>`;
      // An id that is never saved: the server tests what is typed here, not the stored copy.
      const r = await ctx.api('/api/environments/_draft/test', { method: 'POST', body: JSON.stringify(body) }).catch((err) => ({ ok: false, message: err.message }));
      tb.disabled = false;
      if (!box.isConnected) return;
      box.innerHTML = `<span style="display:inline-flex;gap:var(--gap-6);align-items:flex-start;color:${r.ok ? 'var(--ok)' : 'var(--bad)'}">${ic(r.ok ? 'circle-check' : 'alert', 14)}<span class="notranslate" style="overflow-wrap:anywhere">${esc(foundText(r.message || r.error, T))}</span></span>`;
    };
    el.querySelector('[data-ee=save]').onclick = async () => {
      const body = build(); if (!body) return;
      const sb = el.querySelector('[data-ee=save]'); sb.disabled = true;
      const r = isNew
        ? await ctx.api('/api/environments', { method: 'POST', body: JSON.stringify(body) }).catch((err) => ({ error: err.message }))
        : await ctx.api(`/api/environments/${enc(d.id)}`, { method: 'PUT', body: JSON.stringify(body) }).catch((err) => ({ error: err.message }));
      sb.disabled = false;
      if (r.error) { ctx.toast(r.error, true); return; }
      ctx.toast(T('Saved {0}', body.name));
      if (r.environment?.id) delete S.tests[r.environment.id];
      S.draft = null;
      envList(ctx);
    };
  });
}

// ---- setup check (/doctor)
export async function openDoctorModal(ctx) {
  const { esc, T } = ctx;
  let report = null; let busy = false;
  const NAMES = { node: ['Node.js', false], git: ['Git', false], github: ['GitHub', false], ollama: ['Ollama', false], ssh: [T('SSH Config'), true], wsl: ['WSL', false], codegraph: ['CodeGraph', false], rtk: [T('RTK Plugin'), true], rea: ['REA', false], sandbox: [T('Operating System Sandbox'), true], coredump: [T('Core Dumps'), true], extensions: [T('Workspace & Extensions'), true] };
  // ok: green; warn: the accent (never yellow); info: gray.
  const STATUS = { ok: [T('OK'), 'circle-check', 'color:var(--ok)'], warn: [T('Warning'), 'alert', 'color:var(--accent)'], info: [T('Info'), 'circle', 'color:var(--muted)'] };
  const fixHtml = (s) => esc(s).replace(/`([^`]+)`/g, (_m, c) => `<code class="notranslate"${c.length < 40 ? ' style="white-space:nowrap"' : ''}>${c}</code>`); // ("wsl -" and "-install" on two lines is another command)
  const row = (c) => {
    const [label, icon, color] = STATUS[c.status] || STATUS.info;
    const [name, translatable] = NAMES[c.id] || [c.name || c.id, false];
    return `<div class="aux-card doctor-row doctor-${esc(c.status || 'info')}" style="flex-direction:row;align-items:flex-start;gap:var(--gap-10);padding:9px 12px">
      <span class="doctor-icon" style="display:inline-flex;margin-top:2px;${color}">${ic(icon, 16)}</span>
      <div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:var(--gap-7);flex-wrap:wrap"><b class="${translatable ? '' : 'notranslate'}" style="font-size:13px">${esc(name)}</b><span class="cust-badge doctor-badge"${c.status === 'warn' ? ' style="color:var(--accent);border-color:color-mix(in srgb, var(--accent) 45%, var(--line-2))"' : ''}>${esc(label)}</span></div>
      ${c.detail ? `<div class="notranslate" style="font-size:12.5px;color:var(--muted);overflow-wrap:anywhere">${esc(tr(c.detail))}</div>` : ''}
      ${c.fix ? `<div class="doctor-fix" style="font-size:12.5px;margin-top:3px;display:flex;gap:var(--gap-5);align-items:flex-start">${ic('arrow-right', 13)}<span>${fixHtml(tr(c.fix))}</span></div>` : ''}
      ${c.id === 'github' && c.status !== 'ok' && ctx.openGhSetup ? `<div style="margin-top:6px"><button type="button" class="aux-mini primary" data-dr="ghsetup">${esc(T('GitHub CLI Setup Guide…'))}</button></div>` : ''}</div></div>`;
  };
  const counts = () => {
    const checks = report?.checks || [];
    const ok = checks.filter((c) => c.status === 'ok').length; const warn = checks.filter((c) => c.status === 'warn').length;
    return warn ? many(warn, '{1} ready · {0} needs attention', '{1} ready · {0} need attention', ok) : T('{0} ready · nothing needs attention', ok);
  };
  const summary = () => {
    if (!report || report.error) return '';
    const when = report.checkedAt ? new Date(report.checkedAt).toLocaleTimeString(dateLocale()) : '';
    return `${esc(counts())}${when ? ` · ${esc(T('checked at {0}', when))}` : ''}`;
  };
  const textReport = () => {
    const checks = report?.checks || [];
    const tag = (s) => `[${(STATUS[s] || STATUS.info)[0]}]`;
    return [
      T('Comedy Harness Setup Check'),
      report?.checkedAt ? T('Checked: {0}', new Date(report.checkedAt).toLocaleString(dateLocale())) : '',
      report?.workspace ? T('Folder: {0}', report.workspace) : '',
      report?.checks ? counts() : '',
      '',
      ...checks.flatMap((c) => [`${tag(c.status)} ${(NAMES[c.id] || [c.name])[0]}: ${tr(c.detail || '')}`, ...(c.fix ? [`    ${T('Fix: {0}', tr(c.fix))}`] : [])]),
    ].filter((l, i, all) => l !== '' || (i > 0 && all[i - 1] !== '')).join('\n');
  };
  const render = () => {
    const list = !report ? `<div class="aux-empty">${esc(T('Checking your setup…'))}</div>`
      : report.error ? errHtml(esc, report.error)
        : `<div style="display:flex;flex-direction:column;gap:var(--gap-6)">${(report.checks || []).map(row).join('')}</div>`;
    ctx.openModal(`<h2>${esc(T('Setup Check'))}</h2>
      <p class="sub">${summary() || esc(T('Node.js, Git, GitHub, models, remote machines and add-ons: what is ready, and what to fix.'))}</p>
      ${list}
      <div class="modal-actions"><button type="button" class="btn" data-dr="copy" style="${btnCss}" ${report && !report.error ? '' : 'disabled'}>${ic('copy')}${esc(T('Copy Report'))}</button><button type="button" class="btn" data-dr="rerun" style="${btnCss}" ${busy ? 'disabled' : ''}>${ic('refresh')}${esc(busy ? T('Checking…') : T('Rerun Checks'))}</button><button type="button" class="btn primary" data-dr="close">${esc(T('Close'))}</button></div>`, (el) => {
      el.classList.add('wide');
      el.querySelector('[data-dr=close]').onclick = () => ctx.closeModal();
      el.querySelector('[data-dr=rerun]').onclick = () => run();
      const ghs = el.querySelector('[data-dr=ghsetup]');
      if (ghs && ctx.openGhSetup) ghs.onclick = () => {
        const ghCheck = (report?.checks || []).find((x) => x.id === 'github');
        ctx.openGhSetup(ghCheck?.ghSetup || null, () => openDoctorModal(ctx));
      };
      el.querySelector('[data-dr=copy]').onclick = async () => {
        const text = textReport();
        let ok = false;
        try { await navigator.clipboard.writeText(text); ok = true; } catch { /* no clipboard access */ }
        ctx.toast(ok ? T('Report copied') : T('Couldn’t copy'), !ok);
      };
    });
  };
  const run = async () => {
    if (busy) return;
    const still = windowTurn();
    busy = true; report = null; render();
    const r = await ctx.api(`/api/doctor?workspace=${enc(ctx.ws || '')}`).catch((e) => ({ error: e.message }));
    busy = false; report = r;
    // Only draw over the modal if it is still this one (not closed, not replaced by another window).
    if (still() && document.querySelector('#modal [data-dr=rerun]')) render();
  };
  return run();
}
