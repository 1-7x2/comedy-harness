// Export All and Import All: the two buttons in the bar at the top, and their windows. The work is done by the server
// (lib/everything.js); this shows what there is, lets you leave parts out, and says what became of it.
import { t as T, tr as trUi, num, many, dateLocale } from '/i18n.js';
import { saveFrom } from '/savefile.js';
import { pickState, setPick } from '/vaultpicks.js';
import { onPhone } from '/phone.js';

const PARTS = ['settings', 'memory', 'chats', 'files'];
const NAMES = { settings: 'Settings', memory: 'Memory', chats: 'Chats', files: 'Files', vault: 'Obsidian Notes', keys: 'API Keys and Sign-Ins' };
const PIECE = 16 * 1024 * 1024; // a file to import goes to the server in pieces of this size
const SYSTEMS = { win32: 'Windows', darwin: 'macOS', linux: 'Linux', android: 'Android' };
// What the page itself keeps, not the server: the best Block Cascade score, which commands you use most, the sidebar, whether
// the chess board makes sounds. (A new one belongs here, or on the list in scripts/checks/export-all-complete.test.mjs.)
const BEST = 'ch-blockcascade-best'; const PAGE_KEYS = [BEST, 'ch.commands', 'ch-side', 'ch.browserPaneWidth', 'ch.chessSound'];
const pageThings = () => { const o = {}; for (const k of PAGE_KEYS) { try { const v = localStorage.getItem(k); if (v !== null) o[k] = v; } catch { /* storage off */ } } return o; };
function keepPageThings(o) {
  for (const k of PAGE_KEYS) {
    const v = o?.[k]; if (typeof v !== 'string' || v.length > 100_000) continue;
    try { const mine = localStorage.getItem(k); if (mine === null || (k === BEST && Number(v) > (Number(mine) || 0))) localStorage.setItem(k, v); } catch { /* storage off */ }
  }
}
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

export function createEverythingWindow({ $, api, closeModal, esc, fmtBytes, ic, modalShows, openModal, pickFolderNative, pickTools, state, toast }) {
  const size = (n) => fmtBytes(n) || fmtBytes(1);
  const post = async (what, body) => { // -> the answer, or throws an Error with its code
    const res = await fetch(`/api/everything/${what}`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({})); if (!res.ok) throw Object.assign(new Error(j.error || `${res.status}`), { code: j.code || '' }); return j;
  };
  const said = (e) => trUi(e.message);
  const row = (id, about, on, more = '') => `<div class="ev-part"><label class="mm-row"><span><span>${esc(T(NAMES[id]))}</span><small data-about="${id}">${esc(about)}</small></span><input type="checkbox" class="switch" data-part="${id}" ${on ? 'checked' : ''}></label><div class="ev-more" data-more="${id}" ${on ? '' : 'hidden'}>${more}</div></div>`;
  const err = (el, text) => { const e = $('.ev-err', el); if (e) e.textContent = text; };
  const show = (page, html, mount, opts) => openModal(html, (el) => { el.dataset.page = page; mount?.(el); }, opts);
  const progress = (title, about) => `<h2>${esc(title)}</h2><p class="sub">${esc(about)}</p><div class="ev-now"><div class="progress"><span></span></div><small role="status">${esc(T('Preparing…'))}</small></div>`;
  function drawProgress(el, done, total) {
    const bar = $('.ev-now .progress span', el); if (!bar) return;
    bar.style.width = `${total ? Math.min(100, (done / total) * 100) : 0}%`; $('.ev-now small', el).textContent = T('{0} of {1}', size(done), size(total));
  }
  // Until the bar is drawn full, not only told to be: it takes a moment to grow, on a busy PC a long one. After a second
  // it is made full at once. A page nobody sees draws nothing, so there is nothing to wait for.
  async function barFull(el) {
    const bar = $('.ev-now .progress span', el); if (!bar) return;
    const full = () => !bar.isConnected || document.hidden || bar.getBoundingClientRect().width >= bar.parentElement.getBoundingClientRect().width - 0.5;
    bar.style.width = '100%'; for (const end = Date.now() + 1000; !full() && Date.now() < end;) await wait(20);
    if (!full()) bar.style.transition = 'none';
    if (!document.hidden) await Promise.race([new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }), wait(500)]); // (and on the screen)
  }
  // Until it is over. each(j): while it runs.
  async function follow(id, each, go = () => true, on = ['waiting', 'running']) {
    for (;;) { const j = await api(`/api/everything/job?id=${encodeURIComponent(id)}`); each(j); if (!on.includes(j.state) || !go()) return j; await wait(250); }
  }
  const problemList = (names, text) => (names.length ? `<details class="ev-left"><summary>${ic('alert', 'inl')} ${esc(text)}</summary><div class="ev-names">${names.map((p) => `<div><span class="notranslate">${esc(p.name || p)}</span>${p.why ? ` <small>${esc(trUi(p.why))}</small>` : ''}</div>`).join('')}</div></details>` : '');

  // ---------------------------------------------------------------- the notes and folders of a vault
  const vault = { path: '', name: '', picks: {}, open: new Set(), inside: new Map(), found: null, size: null, turn: 0, searchTurn: 0 };
  async function loadVault(path) {
    const turn = ++vault.turn; Object.assign(vault, { path, name: path.split(/[\\/]/).filter(Boolean).pop() || path, picks: { '': true }, open: new Set(), inside: new Map(), found: null, size: null });
    const r = await api(`/api/everything/vault?first=1&path=${encodeURIComponent(path)}`); if (turn !== vault.turn) return; vault.picks = r.picks; vault.inside.set('', r.entries);
  }
  const HINTS = { private: 'marked as private', config: 'Obsidian’s own settings' };
  // The list looks and works like Select Chats (pickTools and .cp-row in app.js), with an arrow to open a folder. While
  // something is typed in the filter, it is a plain list of what fits, wherever that is in the vault.
  const tick = (e, name) => `<label class="check cp-row"><input type="checkbox" data-rel="${esc(e.rel)}"> <span><span class="notranslate">${esc(name)}</span>${e.hint ? `<span class="s-tag">${esc(T(HINTS[e.hint]))}</span>` : ''}</span></label>`;
  const bare = (name, dir) => (dir ? name : name.replace(/\.md$/i, ''));
  function treeHtml(rel = '', depth = 0) {
    return (vault.inside.get(rel) || []).map((e) => {
      const isOpen = vault.open.has(e.rel);
      return `<div class="ev-row" style="--d:${depth}">${e.dir ? `<button type="button" class="ev-tw" data-open="${esc(e.rel)}" aria-expanded="${isOpen}" aria-label="${esc(e.name)}">${ic('chev')}</button>` : '<span class="ev-tw"></span>'}${tick(e, bare(e.name, e.dir))}</div>${isOpen ? treeHtml(e.rel, depth + 1) : ''}`;
    }).join('');
  }
  function paintTicks(box) {
    for (const b of box.querySelectorAll('[data-rel]')) { const s = pickState(vault.picks, b.dataset.rel); b.checked = s !== 'off'; b.indeterminate = s === 'some'; }
    const n = vault.size?.count; $('#cp-count', box).textContent = n ? many(n, '1 selected', '{0} selected') : ''; $('[data-cp=none]', box).disabled = pickState(vault.picks, '') === 'off';
  }
  function drawTree(box, changed) {
    const tree = $('.ev-tree', box); if (!tree) return; const at = tree.scrollTop; const q = $('#cp-filter', box); const set = (rel, on) => { vault.picks = setPick(vault.picks, rel, on); }; const done = () => { paintTicks(box); changed(); };
    if (vault.found) tree.innerHTML = vault.found.map((e) => tick(e, bare(e.rel, e.dir))).join('') || `<p class="empty-note">${esc(T('No note or folder is called that'))}</p>`;
    else tree.innerHTML = treeHtml() || `<p class="empty-note">${esc(T('This folder is empty'))}</p>`;
    paintTicks(box); tree.scrollTop = at; // (the ticks first: once the page has measured the boxes empty, every one of them fades in again)
    tree.onclick = async (e) => {
      const b = e.target.closest('[data-open]'); if (!b) return; const rel = b.dataset.open;
      const line = b.closest('.ev-row'); const depth = Number(line.style.getPropertyValue('--d'));
      if (vault.open.has(rel)) {
        vault.open.delete(rel); while (Number(line.nextElementSibling?.style.getPropertyValue('--d') || 0) > depth) line.nextElementSibling.remove();
      } else {
        if (!vault.inside.has(rel)) { try { vault.inside.set(rel, (await api(`/api/everything/vault?path=${encodeURIComponent(vault.path)}&folder=${encodeURIComponent(rel)}`)).entries); } catch (x) { toast(said(x), true); return; } }
        if (!b.isConnected || vault.open.has(rel)) return; // (the list was drawn anew, or the folder opened, meanwhile)
        vault.open.add(rel); line.insertAdjacentHTML('afterend', treeHtml(rel, depth + 1));
      }
      b.setAttribute('aria-expanded', vault.open.has(rel)); paintTicks(box); // (only the rows in the folder come or go: drawn anew, the whole list blinked)
    };
    tree.onchange = (e) => { const rel = e.target.dataset.rel; if (rel === undefined) return; set(rel, e.target.checked); done(); };
    $('[data-cp=all]', box).onclick = () => { if (vault.found) for (const e of vault.found) set(e.rel, true); else set('', true); done(); }; // (as in Select Chats: the ones the filter shows)
    $('[data-cp=none]', box).onclick = () => { set('', false); done(); };
    q.oninput = async () => {
      const mine = ++vault.searchTurn; const words = q.value.trim(); await wait(words ? 150 : 0); if (mine !== vault.searchTurn) return;
      let found = null; if (words) { try { found = (await api(`/api/everything/vault?path=${encodeURIComponent(vault.path)}&find=${encodeURIComponent(words)}`)).entries; } catch (x) { toast(said(x), true); return; } }
      if (mine !== vault.searchTurn || !tree.isConnected) return; vault.found = found; tree.scrollTop = 0; drawTree(box, changed);
    };
  }

  // ---------------------------------------------------------------- Export All
  async function openExportAll() {
    const on = { settings: true, memory: true, chats: true, files: true, vault: false, keys: false }; let info = null;
    show('export-all', `<h2>${esc(T('Export All'))}</h2><p class="sub">${esc(T('Everything Comedy Harness has on this PC, in one file. Take it to another PC and open it there with Import All.'))}</p><div class="ev-list"><p class="muted">${esc(T('Loading…'))}</p></div>`, null);
    try { info = await api('/api/everything'); } catch (e) { if (modalShows('export-all')) $('.ev-list', $('#modal')).textContent = said(e); return; }
    if (!modalShows('export-all')) return;
    const about = (id) => {
      const p = info[id]; const dot = (...x) => x.filter(Boolean).join(' · ');
      if (id === 'settings') return dot(T('Personalization, instructions, projects, automations, plugins, your own agents and hooks'), size(p.bytes));
      if (id === 'memory') return dot(T('Memory Summary, From Chats and Project Memory'), many(p.count, '1 entry', '{0} entries'));
      if (id === 'chats') return dot(T('With their pictures, unsent messages and Recently Deleted'), many(p.count, '1 chat', '{0} chats'), size(p.bytes));
      if (id === 'files') return dot(T('What the AI made for you, in {0}', p.path), many(p.count, '1 file', '{0} files'), p.count ? size(p.bytes) : '');
      if (id === 'keys') return T('Locked with a password. You need it again when you import them.');
      return on.vault && vault.size ? dot(vault.name, many(vault.size.count, '1 file', '{0} files'), vault.size.count ? size(vault.size.bytes) : '') : T('Pick a vault, and the notes and folders to take along');
    };
    const rows = [...PARTS.filter((id) => id !== 'files' || (info.files.path && (!onPhone() || info.files.count))), ...(onPhone() ? [] : ['vault']), // (a phone has no vault, and files only once the AI made some)
      ...(info.keys.count ? ['keys'] : [])];
    // Until the vault has said which folders are private, everything in it counts as ticked: nothing is counted or exported then.
    const loading = () => on.vault && !!vault.path && !vault.inside.size;
    let asked = 0;
    draw();
    function draw() {
      const vaultMore = `<div class="ev-pickvault"></div><div class="ev-notes" hidden>${pickTools(T('Filter by name'))}<div class="pick-list ev-tree"></div><div class="help" id="cp-count"></div></div>`;
      const keysMore = `<div class="field"><label for="ev-pass">${esc(T('Password'))}</label><input type="password" id="ev-pass" autocomplete="new-password" spellcheck="false"><div class="help">${esc(T('At least 8 characters. Write it down: without it nobody can open the keys, not even you.'))}</div></div>`;
      show('export-all', `<div class="ev"><h2>${esc(T('Export All'))}</h2><p class="sub">${esc(T('Everything Comedy Harness has on this PC, in one file. Take it to another PC and open it there with Import All.'))}</p>
        <div class="ev-list">${rows.map((id) => row(id, about(id), on[id], id === 'vault' ? vaultMore : id === 'keys' ? keysMore : '')).join('')}</div>
        <p class="ev-note"></p><div class="ev-err" role="alert"></div>
        <div class="modal-actions"><button type="button" class="btn" data-x="close">${esc(T('Cancel'))}</button><button type="button" class="btn primary" data-x="go" data-cursor>${esc(T('Export'))}</button></div></div>`, (el) => {
        $('[data-x=close]', el).onclick = closeModal; $('[data-x=go]', el).onclick = () => go(el);
        for (const s of el.querySelectorAll('[data-part]')) s.onchange = () => { const id = s.dataset.part; on[id] = s.checked; $(`[data-more=${id}]`, el).hidden = !s.checked; err(el, ''); if (id === 'vault' && s.checked) pickVault(el); if (id === 'keys' && s.checked) $('#ev-pass', el).focus(); sums(el); };
        if (on.vault) pickVault(el); sums(el);
      });
    }
    async function sums(el) {
      say(el); if (on.vault && vault.path && !loading()) { const mine = ++asked; try { const s = await post('vault', { path: vault.path, picks: vault.picks }); if (mine === asked) vault.size = s; } catch { vault.size = null; } say(el); }
    }
    function say(el) {
      if (!el.isConnected || !modalShows('export-all')) return;
      const a = $('[data-about=vault]', el); if (a) a.textContent = about('vault'); if ($('.ev-tree [data-rel]', el)) paintTicks($('[data-more=vault]', el));
      const bytes = PARTS.reduce((n, id) => n + (on[id] ? info[id].bytes : 0), 0) + (on.vault && vault.size ? vault.size.bytes : 0);
      const note = $('.ev-note', el); if (note) note.textContent = [T('Up to {0}.', size(bytes)), on.keys ? T('Only the keys are locked. Who has the file can read everything else in it.') : T('The file isn’t locked: who has it can read what is in it.')].join(' ');
      const b = $('[data-x=go]', el); if (b) b.disabled = !Object.values(on).some(Boolean) || loading();
    }
    async function pickVault(el) {
      const box = $('[data-more=vault]', el); const pick = $('.ev-pickvault', box); const list = [...info.vaults]; if (vault.path && !list.some((v) => v.path === vault.path)) list.push({ name: vault.name, path: vault.path });
      const at = vault.path || list[0]?.path || '';
      pick.innerHTML = `${list.length ? `<select aria-label="${esc(T('Vault'))}" class="notranslate">${list.map((v) => `<option value="${esc(v.path)}" ${v.path === at ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>` : `<span class="muted">${esc(T('No vault was found on this PC'))}</span>`}<button type="button" class="btn small" data-x="folder">${esc(T('Pick a Folder…'))}</button>`;
      const use = async (path) => {
        const tree = $('.ev-tree', box); $('.ev-notes', box).hidden = false; $('#cp-filter', box).value = ''; vault.found = null; tree.innerHTML = `<p class="empty-note">${esc(T('Loading…'))}</p>`;
        try { if (vault.path !== path || !vault.inside.size) await loadVault(path); } catch (e) { tree.innerHTML = `<p class="empty-note">${esc(said(e))}</p>`; vault.path = ''; say(el); return; }
        if (!tree.isConnected) return; drawTree(box, () => sums(el)); sums(el);
      };
      const s = $('select', pick); if (s) s.onchange = () => use(s.value);
      $('[data-x=folder]', pick).onclick = async () => { const p = await pickFolderNative(vault.path || '', 'folder'); if (!p) { if (p === undefined) toast(T('There is no folder window on this PC'), true); return; } if (!el.isConnected) return; await use(p); if (el.isConnected) pickVault(el); };
      if (at) await use(at);
    }
    async function go(el) {
      const password = $('#ev-pass', el)?.value || '';
      if (on.keys && password.length < 8) { err(el, T('The password needs at least 8 characters.')); $('#ev-pass', el).focus(); return; }
      if (on.vault && !vault.path) { err(el, T('Pick a vault first, or turn Obsidian Notes off.')); return; }
      $('[data-x=go]', el).disabled = true; let r;
      try { r = await post('export', { parts: PARTS.filter((id) => on[id]), keys: on.keys, password: on.keys ? password : '', vault: on.vault ? { path: vault.path, picks: vault.picks } : null, page: on.settings ? pageThings() : null }); } catch (e) { err(el, said(e)); $('[data-x=go]', el).disabled = false; return; }
      let stopped = false; const box = $('#modal');
      show('export-all', `${progress(T('Export All'), T('You can go on working meanwhile.'))}<div class="modal-actions"><button type="button" class="btn" data-x="stop">${esc(T('Cancel'))}</button></div>`, (x) => { $('[data-x=stop]', x).onclick = () => { stopped = true; post('drop', { id: r.job }).catch(() => {}); draw(); }; });
      const here = () => modalShows('export-all') && !!$('.ev-now', box); const paint = (x) => { if (here()) drawProgress(box, x.done, x.total); };
      // The file is written first, with the bar. Where to save it is asked once the bar is full.
      let j = await follow(r.job, paint, () => !stopped).catch(() => ({ state: 'failed' })); if (stopped) return;
      let end = {};
      if (j.state === 'ready') {
        if (here()) { $('[data-x=stop]', box).disabled = true; await barFull(box); }
        let over = null; const saving = saveFrom(r.url, r.name).then((x) => { over = x; return x; });
        j = await follow(r.job, paint, () => !(over && over.saved === false), ['ready', 'running']).catch(() => ({ state: 'failed' })); end = await saving;
      }
      if (end.saved === false && !end.failed) { if (here()) draw(); return; } // (the save window was closed: nothing to say)
      if (end.failed || j.state !== 'done') { if (j.state !== 'stopped' || end.failed) toast(j.error ? T('It couldn’t be saved: {0}', trUi(j.error)) : T('It couldn’t be saved'), true); if (here()) draw(); return; }
      const what = end.saved ? T('Exported → {0}', end.name) : T('The download is complete. Your browser shows where it is.');
      if (!here()) { toast(what); return; }
      const left = j.skippedCount || 0;
      show('export-all', `<div class="ev"><h2>${esc(T('Export All'))}</h2><p class="ev-done">${ic('circle-check', 'inl')} ${esc(what)}</p><p class="sub">${esc(T('On the other PC, open Comedy Harness and pick Import All in the bar at the top.'))}</p>${problemList(j.skipped || [], many(left, '1 file couldn’t be read, so it isn’t in the export', '{0} files couldn’t be read, so they aren’t in the export'))}
        <div class="modal-actions">${end.path ? `<button type="button" class="btn" data-x="where">${esc(T('Show in Folder'))}</button>` : ''}<button type="button" class="btn primary" data-x="close">${esc(T('Done'))}</button></div></div>`, (x) => {
        $('[data-x=close]', x).onclick = closeModal; const w = $('[data-x=where]', x); if (w) w.onclick = () => api('/api/fs/reveal', { method: 'POST', body: JSON.stringify({ path: end.path }) }).catch((e) => toast(said(e), true));
      });
    }
  }

  // ---------------------------------------------------------------- Import All
  function openImportAll(problem = '') {
    const text = T('Brings in a file from Export All. What you have stays: a file with the same name is put beside yours, and of two versions of a chat the newer one wins.');
    show('import-all', `<div class="ev"><h2>${esc(T('Import All'))}</h2><p class="sub">${esc(text)}</p><div class="drop-zone" role="button" tabindex="0" data-cursor>${esc(T('Drop the file here, or click to choose'))}</div><input type="file" accept=".zip" hidden><div class="ev-err" role="alert">${esc(problem)}</div>
      <div class="modal-actions"><button type="button" class="btn" data-x="close">${esc(T('Close'))}</button></div></div>`, (el) => {
      const zone = $('.drop-zone', el); const inp = $('input[type=file]', el);
      zone.onclick = () => inp.click(); zone.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } };
      inp.onchange = () => { if (inp.files[0]) bring(inp.files[0]); };
      zone.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); zone.classList.add('over'); }; zone.ondragleave = () => zone.classList.remove('over');
      zone.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); zone.classList.remove('over'); if (e.dataTransfer.files[0]) bring(e.dataTransfer.files[0]); };
      $('[data-x=close]', el).onclick = closeModal;
    });
  }
  async function bring(file) {
    let id = ''; const drop = () => { if (id) post('drop', { id }).catch(() => {}); id = ''; };
    show('import-all', `${progress(T('Import All'), T('Reading the file…'))}<div class="modal-actions"><button type="button" class="btn" data-x="close">${esc(T('Cancel'))}</button></div>`, (el) => { $('[data-x=close]', el).onclick = closeModal; });
    const el = $('#modal'); const here = () => modalShows('import-all') && !!$('.ev-now', el); let info;
    try {
      ({ id } = await post('receive', { name: file.name, size: file.size }));
      for (let at = 0; at < file.size; at += PIECE) {
        const res = await fetch(`/api/everything/piece?id=${encodeURIComponent(id)}&at=${at}`, { method: 'POST', headers: { 'x-comedy': '1' }, body: file.slice(at, at + PIECE) }); if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `${res.status}`);
        if (!here()) { drop(); return; } drawProgress(el, Math.min(file.size, at + PIECE), file.size);
      }
      info = await post('inspect', { id }); if (!here()) { drop(); return; }
    } catch (e) { drop(); if (here()) openImportAll(said(e)); return; }
    choose(info, drop);
  }
  function choose(info, drop) {
    const parts = PARTS.filter((p) => info.parts[p]); const rows = [...parts, ...(info.parts.vault && !onPhone() ? ['vault'] : []), // (a phone gets the files its chats show, not a PC's whole folder: shownInChats in lib/everything.js)
       ...(info.keys ? ['keys'] : [])]; const on = Object.fromEntries(rows.map((id) => [id, id !== 'keys'])); let vaultTo = info.vaultTo || '';
    const dot = (...x) => x.filter(Boolean).join(' · ');
    const about = (id) => {
      const p = info.parts[id];
      if (id === 'settings') return T('They take the place of the ones here. A copy of those is kept.');
      if (id === 'memory') return dot(T('Added to what is remembered here'), many(p.count, '1 entry', '{0} entries'));
      if (id === 'chats') return dot(T('Added to the ones here'), many(p.count, '1 chat', '{0} chats'), size(p.bytes));
      if (id === 'files') return dot(T('Into the Comedy Harness folder in Documents'), many(p.count, '1 file', '{0} files'), size(p.bytes));
      if (id === 'keys') return T('Needs the password they were locked with. Keys you have here stay.');
      return dot(info.vault, many(p.count, '1 file', '{0} files'), size(p.bytes));
    };
    const runs = [[info.runs.mcp, '1 MCP server', '{0} MCP servers'], [info.runs.automations, '1 automation', '{0} automations'], [info.runs.hooks, '1 hook', '{0} hooks'], [info.runs.plugins, '1 plugin', '{0} plugins']].filter(([n]) => n).map(([n, a, b]) => many(n, a, b)).join(' · ');
    const from = dot(info.at ? new Date(info.at).toLocaleDateString(dateLocale(), { dateStyle: 'medium' }) : '', SYSTEMS[info.platform] || '', info.app);
    const keysMore = `<div class="field"><label for="ev-pass">${esc(T('Password'))}</label><input type="password" id="ev-pass" autocomplete="off" spellcheck="false"></div>`;
    const vaultMore = `<div class="field"><label for="ev-to">${esc(T('Where They Go'))}</label><div class="with-browse"><input type="text" id="ev-to" class="notranslate" value="${esc(vaultTo)}" spellcheck="false"><button type="button" class="btn" data-x="folder">${esc(T('Pick a Folder…'))}</button></div><div class="help">${esc(T('A vault you have already, or a new folder.'))}</div></div>`;
    show('import-all', `<div class="ev"><h2>${esc(T('Import All'))}</h2><p class="sub notranslate">${esc(from)}</p><div class="ev-list">${rows.map((id) => row(id, about(id), on[id], id === 'vault' ? vaultMore : id === 'keys' ? keysMore : '')).join('')}</div>
      <p class="ev-warn">${ic('alert', 'inl')} <span>${esc(runs && !onPhone() ? T('It brings what can run programs on this PC: {0}. Only import a file you made yourself.', runs) : T('Only import a file you made yourself.'))}</span></p><div class="ev-err" role="alert"></div>
      <div class="modal-actions"><button type="button" class="btn" data-x="close">${esc(T('Cancel'))}</button><button type="button" class="btn primary" data-x="go" data-cursor>${esc(T('Import'))}</button></div></div>`, (el) => {
      $('[data-x=close]', el).onclick = () => { drop(); closeModal(); };
      for (const s of el.querySelectorAll('[data-part]')) s.onchange = () => { const id = s.dataset.part; on[id] = s.checked; $(`[data-more=${id}]`, el).hidden = !s.checked; err(el, ''); if (id === 'keys' && s.checked) $('#ev-pass', el).focus(); $('[data-x=go]', el).disabled = !Object.values(on).some(Boolean); };
      const f = $('[data-x=folder]', el); if (f) f.onclick = async () => { const p = await pickFolderNative('', 'folder'); if (p && el.isConnected) { const inp = $('#ev-to', el); if (inp) inp.value = p; } };
      $('[data-x=go]', el).onclick = async () => {
        if (state.running.size) { err(el, T('An AI is still working. Import when it is done, because Comedy Harness loads again afterwards.')); return; }
        const password = on.keys ? $('#ev-pass', el).value : ''; if (on.keys && !password) { err(el, T('Type the password, or turn the keys off.')); $('#ev-pass', el).focus(); return; }
        vaultTo = $('#ev-to', el)?.value.trim() || ''; $('[data-x=go]', el).disabled = true;
        try { const r = await post('import', { id: info.id, parts: [...PARTS, 'vault'].filter((p) => on[p]), keys: !!on.keys, password, vaultTo }); running(r.job); } catch (e) { err(el, said(e)); $('[data-x=go]', el).disabled = false; if (e.code === 'password') $('#ev-pass', el).select(); }
      };
    }, { onClose: drop });
  }
  async function running(job) {
    show('import-all', progress(T('Import All'), T('Leave this window open until it is done.')), null); const el = $('#modal'); $('#modal-backdrop').onclick = null; // (a click beside it doesn't close it now)
    const j = await follow(job, (x) => drawProgress(el, x.done, x.total)).catch((e) => ({ state: 'failed', error: e.message }));
    const r = j.result || { problems: [] }; const problems = r.problems || []; keepPageThings(r.page); const say = (...x) => x.filter(Boolean).join(' · ');
    const fresh = (n) => (n ? T('{0} new', num(n)) : ''); const same = (n) => (n ? T('{0} already here', num(n)) : ''); const beside = (n) => (n ? T('{0} put beside yours', num(n)) : ''); const newer = (n) => (n ? T('{0} updated', num(n)) : '');
    const lines = [['settings', r.settings && say(T('Now the ones from the file'), r.plugins?.added && !onPhone() ? many(r.plugins.added, '1 plugin', '{0} plugins') : '', r.tools?.added || r.tools?.updated ? many(r.tools.added + r.tools.updated, '1 tool made by AI', '{0} tools made by AI') : '')], ['memory', r.memory && say(fresh(r.memory.added), newer(r.memory.updated), same(r.memory.skipped))], ['chats', r.chats && say(fresh(r.chats.added), newer(r.chats.updated), same(r.chats.skipped))],
      ['files', r.files && say(fresh(r.files.added), same(r.files.same), beside(r.files.beside))], ['vault', r.vault && say(fresh(r.vault.added), same(r.vault.same), beside(r.vault.beside))], ['keys', r.keys && say(fresh(r.keys.added), same(r.keys.kept))]].filter(([, x]) => x);
    const again = () => { closeModal(); location.reload(); }; const left = problems.length + (r.moreProblems || 0);
    show('import-all', `<div class="ev"><h2>${esc(T('Import All'))}</h2>${j.state === 'done' ? `<p class="ev-done">${ic('circle-check', 'inl')} ${esc(T('Imported'))}</p>` : `<p class="ev-done">${ic('alert', 'inl')} ${esc(T('It stopped before the end: {0}', trUi(j.error || '')))}</p>`}
      <div class="ev-sum">${lines.map(([id, x]) => `<div><b>${esc(T(NAMES[id]))}</b><span>${esc(x)}</span></div>`).join('')}</div>${problemList(problems, many(left, '1 thing couldn’t be imported', '{0} things couldn’t be imported'))}
      <p class="sub">${esc(T('Comedy Harness loads again when you press Done, so you see all of it.'))}</p><div class="modal-actions"><button type="button" class="btn primary" data-x="again">${esc(T('Done'))}</button></div></div>`, (x) => { $('[data-x=again]', x).onclick = again; }, { onClose: again });
  }

  return { openExportAll, openImportAll };
}
