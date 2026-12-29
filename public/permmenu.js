// The permission menu beside the message box, and the list of allowed sites, moved out of public/app.js.
import { t as T } from '/i18n.js';
import { osWords } from '/os.js';
import { badRuleLines } from '/permrules.js';

export function createPermMenu({
  $, $$, PERMS, api, backdropCloses, closeModal, closePop, effectivePerm, esc, extraPermsFor, ic, openModal,
  placePop, putSettings, renderHeader, reserveBold, state, toast, touch,
}) {
  function openPermMenu(anchor) {
    const s = state.current; if (!s) return;
    const wasOpen = $('#pop')?.dataset.for === anchor.id;
    closePop();
    if (wasOpen) return;
    const eff = effectivePerm(s);
    const el = document.createElement('div');
    el.className = 'menu pop perm-pop'; el.id = 'pop'; el.dataset.for = anchor.id;
    const proj = eff.project;
    let curExt = eff.externalFiles || 'ask';
    let curNet = eff.internetAccess || 'on';
    el.innerHTML = `
    <div class="perm-pop-head">
      <span class="pph-title">${ic('shield')} Permissions &amp; Safety</span>
      <span class="cust-badge">${proj ? `Project: ${esc(proj.name)}` : 'Global / Chat'}</span>
    </div>
    <div class="perm-presets">
      ${Object.entries(PERMS).map(([k, v]) => `<button class="perm-preset ${eff.preset === k ? 'on' : ''}" data-preset="${k}">
        <span class="pp-ico">${ic('shield')}</span>
        <span class="pp-text"><span class="pp-title"><b>${esc(v.short)}</b>${k === 'reads' ? '<span class="pp-rec">Recommended</span>' : ''}</span><small>${esc(v.desc)}</small></span>
        ${eff.preset === k ? `<span class="pp-check">${ic('circle-check')}</span>` : ''}
      </button>`).join('')}
    </div>
    <div class="perm-toggles">
      <label class="perm-switch"><span><b>Always Ask Before Downloading</b><small>${esc(state.info.platform === 'win32' ? T('Installs, curl -o, iwr, winget, ollama pull · even in Turbo') : T('Installs, curl -o, {0}, ollama pull · even in Turbo', osWords(state.info.platform).installs))}</small></span><span class="perm-ctl"><input type="checkbox" class="switch" id="pp-dl" ${eff.askBeforeDownload !== false ? 'checked' : ''}></span></label>
      <div class="perm-switch"><span><b>External Files</b><small>Paths outside working folder</small></span><span class="perm-ctl"><span class="seg" id="pp-ext-seg"><button type="button" data-ext="ask" class="${curExt === 'ask' ? 'on' : ''}">Ask First</button><button type="button" data-ext="allow" class="${curExt === 'allow' ? 'on' : ''}">Allow</button></span></span></div>
      <div class="perm-switch"><span><b>Internet &amp; Browser</b><small>Web search, links and browsing</small></span><span class="perm-ctl"><span class="seg" id="pp-net-seg"><button type="button" data-net="on" class="${curNet === 'on' ? 'on' : ''}">On</button><button type="button" data-net="allowlist" class="${curNet === 'allowlist' ? 'on' : ''}" title="Allowed Sites Only">Some Sites</button><button type="button" data-net="off" class="${curNet === 'off' ? 'on' : ''}">Off</button></span></span></div>
      ${proj ? `<label class="perm-switch"><span><b>Save to ${esc(proj.name)}</b><small>Keep these settings for this project</small></span><span class="perm-ctl"><input type="checkbox" class="switch" id="pp-proj-save" ${proj.permissions ? 'checked' : ''}></span></label>` : ''}
    </div>
    <div class="perm-pop-foot">
      <button class="aux-mini" id="pp-lists">Allowlists…</button>
      <button class="aux-mini" id="pp-reset">Reset Chat Grants (${(s.allowedTools || []).length})</button>
    </div>`;
    document.body.append(el);
    // Both choice controls get the same width (the wider of the two), so the rows line up exactly.
    // Measured with the opening animation paused: mid-animation the popover is scaled to 98%, which made the
    // measured width ~2px too small and clipped the last button.
    const segs = [$('#pp-ext-seg', el), $('#pp-net-seg', el)];
    reserveBold(el);
    el.style.animation = 'none';
    const segW = Math.ceil(Math.max(...segs.map((x) => x.getBoundingClientRect().width)));
    segs.forEach((x) => { x.style.width = `${segW}px`; });
    el.style.animation = '';
    placePop(el, anchor, 'up', 'right');

    const savePolicy = async (presetOverride) => {
      const preset = presetOverride || eff.preset;
      const policyPatch = {
        toolApproval: preset,
        askBeforeDownload: $('#pp-dl', el).checked,
        externalFiles: curExt,
        internetAccess: curNet,
        allowlistCommands: eff.allowlistCommands,
        denylistCommands: eff.denylistCommands,
        allowlistDomains: eff.allowlistDomains,
      };
      const saveToProj = proj && $('#pp-proj-save', el)?.checked;
      try {
        if (saveToProj) {
          const updated = await api(`/api/projects/${encodeURIComponent(proj.id)}`, { method: 'PUT', body: JSON.stringify({ permissions: policyPatch }) });
          state.projects = state.projects.map((x) => (x.id === proj.id ? updated : x));
          delete s.permission; // follow the project's setting from now on
        } else {
          s.permission = preset; delete s.permissionByMode; // your own choice: a custom mode's preset no longer replaces it
          await putSettings({ permissionPreset: preset, permissions: { ...(state.settings.permissions || {}), ...policyPatch } });
        }
        touch(s, false, true);
        renderHeader();
      } catch (e) { toast(e.message, true); }
    };
    el.querySelectorAll('[data-preset]').forEach((b) => b.onclick = async () => { await savePolicy(b.dataset.preset); closePop(); });
    $('#pp-dl', el).onchange = () => savePolicy();
    $('#pp-ext-seg', el).onclick = (e) => {
      const b = e.target.closest('[data-ext]'); if (!b) return;
      curExt = b.dataset.ext;
      $$('#pp-ext-seg button', el).forEach((x) => x.classList.toggle('on', x.dataset.ext === curExt));
      savePolicy();
    };
    $('#pp-net-seg', el).onclick = (e) => {
      const b = e.target.closest('[data-net]'); if (!b) return;
      curNet = b.dataset.net;
      $$('#pp-net-seg button', el).forEach((x) => x.classList.toggle('on', x.dataset.net === curNet));
      savePolicy();
    };
    $('#pp-proj-save', el)?.addEventListener('change', () => savePolicy());
    $('#pp-reset', el).onclick = () => { s.allowedTools = []; touch(s, false, true); toast('Reset chat-level tool grants'); closePop(); };
    $('#pp-lists', el).onclick = () => { closePop(); openAllowlistModal(proj); };
  }

  function openAllowlistModal(proj) {
    const gp = state.settings.permissions || {};
    const cur = proj?.permissions || gp;
    openModal(`<h2>Allowlists &amp; Denylists</h2>
    <p class="sub">${esc(proj ? T('Rules for the project {0}.', proj.name) : T('Rules for commands and websites in every project.'))} ${esc(T('Download Guard still asks before anything is installed or downloaded.'))}</p>
    <div class="field"><label>Auto-Allowed Command Prefixes (one per line)</label><textarea id="al-cmd">${esc((cur.allowlistCommands || []).join('\n'))}</textarea></div>
    <div class="field"><label>Denied Command Substrings (always blocked)</label><textarea id="dl-cmd">${esc((cur.denylistCommands || []).join('\n'))}</textarea></div>
    <div class="field"><label>Allowed Sites (used with “Allowed Sites Only”)</label><textarea id="al-dom">${esc((cur.allowlistDomains || []).join('\n'))}</textarea></div>
    ${(() => { const x = extraPermsFor(state.current?.workspace); const pol = x?.policy?.rules || []; const loc = x?.local?.rules || []; return pol.length || loc.length || x?.policy?.disableTurbo ? `<div class="help" style="margin-bottom:8px">${pol.length ? `${esc(T('Also applied, from your organization’s managed policy ({0}):', x.policy.file))}<br><span class="mono notranslate">${pol.map(esc).join('<br>')}</span><br>` : ''}${loc.length ? `${esc(T('Also applied, from this project’s local settings ({0}):', x.local.file))}<br><span class="mono notranslate">${loc.map(esc).join('<br>')}</span><br>` : ''}${x?.policy?.disableTurbo ? esc(T('Turbo is turned off by the managed policy.')) : ''}</div>` : ''; })()}
    <div class="field"><label>Permission Rules (one per line: deny, ask or allow, a tool, and what it is used on)</label><textarea id="pr-rules" class="mono notranslate" spellcheck="false" placeholder="deny read_file(**/.env)&#10;ask run_command(git push*)&#10;allow run_command(npm test)&#10;deny web_fetch(domain:example.com)">${esc((cur.rules || []).join('\n'))}</textarea></div>
    <div class="modal-actions"><button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save">Save</button></div>`, (el) => {
      const parseLines = (id) => $(`#${id}`, el).value.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
      el.querySelector('[data-x=close]').onclick = closeModal;
      const saveBtn = el.querySelector('[data-x=save]');
      saveBtn.onclick = async () => {
        // Rules are one per line (a pattern can hold commas: {a,b}); lines starting with # are notes.
        const ruleText = $('#pr-rules', el).value;
        const bad = badRuleLines(ruleText);
        if (bad.length) { toast(T('Not a rule: {0} (write deny, ask or allow, then a tool, like deny read_file(**/.env)).', bad[0]), true); return; }
        const rules = ruleText.split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('#'));
        const next = { ...cur, allowlistCommands: parseLines('al-cmd'), denylistCommands: parseLines('dl-cmd'), allowlistDomains: parseLines('al-dom'), rules };
        saveBtn.disabled = true;
        try {
          if (proj) {
            const up = await api(`/api/projects/${encodeURIComponent(proj.id)}`, { method: 'PUT', body: JSON.stringify({ permissions: next }) });
            state.projects = state.projects.map((x) => (x.id === proj.id ? up : x));
          } else {
            await putSettings({ permissions: { ...(state.settings.permissions || {}), ...next } });
          }
          if (el.isConnected) closeModal();
          renderHeader(); toast('Allowlists updated');
        } catch (e) { toast(e.message, true); if (el.isConnected) saveBtn.disabled = false; }
      };
    });
    backdropCloses();
  }

  return { openPermMenu };
}
