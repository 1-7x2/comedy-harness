// Settings → General and Permissions: the dialogs behind their buttons (roadmap steps 34, 38 and 40).
//   Storage & traces   what the data folder holds, how long old files stay, the OTLP trace endpoint
//                      (lib/retention.js: GET /api/storage, POST /api/storage/clean; lib/telemetry.js)
//   Webhooks           the separate listener for GitHub, Stripe and other services (lib/webhooks.js: GET/PUT /api/webhooks)
//   Trusted folders    folders whose project files (hooks, MCP servers, extensions) may run (lib/trust.js: GET/POST /api/trust)
// ctx: { api, esc, T, toast, confirmDialog, openModal, closeModal, getSettings, putSettings, refreshSettings, back, fmtBytes, fmtDate }

import { many, byteUnit } from './i18n.js';
import { moreList } from './morelist.js';
import { windowTurn } from './windowturn.js';
const isLoopback = (h) => /^(127\.\d+\.\d+\.\d+|localhost|::1|\[::1\])$/i.test(String(h || '').trim());

// ---------------------------------------------------------------- storage & traces
export async function openStorageModal(ctx) {
  const still = windowTurn();
  const { api, esc, T, toast, confirmDialog, openModal, closeModal } = ctx;
  const st = ctx.getSettings();
  let info;
  try { info = await api('/api/storage'); } catch (e) { toast(e.message, true); return; }
  const size = (b) => ctx.fmtBytes(b) || `0 ${byteUnit('B')}`;
  const files = (n) => many(Number(n) || 0, '1 file', '{0} files');
  const CATS = [
    ['outputs', 'Command Outputs'], ['tasks', 'Background Tasks'], ['checkpoints', 'Checkpoints'], ['snapshots', 'Snapshots'], ['screenshots', 'Screenshots'], ['savedScreenshots', 'Screenshots in Documents'],
    ['sessions', 'Chats (never removed)'], ['telemetry', 'Turn Timings'],
  ];
  // How long old files stay: a few common choices, Never (0: nothing is removed by age), and a value set some other way.
  const CHOICES = [7, 14, 30, 60, 90, 180, 365];
  const saved = Number.isFinite(Number(info.retentionDays)) ? Number(info.retentionDays) : (st.retentionDays ?? 30);
  const choices = [...new Set([...CHOICES, saved])].filter((d) => d > 0).sort((a, b) => a - b);
  const dayText = (d) => (d > 0 ? many(d, '1 day', '{0} days') : T('Never'));
  // The parts that change with the limit: the reclaimable sum, each row's "older than the limit", and why Clean now is off.
  const live = (inf) => {
    const rows = CATS.map(([k, label]) => {
      const c = inf.categories?.[k] || {};
      const old = c.expiredFiles ? T('{0} older than the limit', size(c.expiredBytes)) : '';
      return `<div class="model-row st-row"><div class="grow"><div class="mr-name">${esc(T(label))}</div><div class="mr-info">${esc([files(c.files), old].filter(Boolean).join(' · '))}</div></div><span class="st-size">${esc(size(c.bytes))}</span></div>`;
    }).join('');
    return `<div class="st-sum"><div><span class="muted">${esc(T('Storage Used'))}</span><b>${esc(size(inf.totalBytes))}</b><span class="muted">${esc(files(inf.totalFiles))}</span></div>
      <div><span class="muted">${esc(T('Reclaimable'))}</span><b>${esc(size(inf.reclaimableBytes))}</b><span class="muted">${esc(files(inf.reclaimableFiles))}</span></div></div>
    ${rows}`;
  };
  const why = (inf) => (inf.retentionDays > 0
    ? (inf.reclaimableFiles ? '' : many(inf.retentionDays, 'Nothing is older than 1 day yet.', 'Nothing is older than {0} days yet.'))
    : T('Never: old files stay until you pick a limit.'));
  const last = info.lastClean ? T('Last cleaned {0}: {1} removed, {2} freed.', ctx.fmtDate(info.lastClean.at), files(info.lastClean.removedFiles), size(info.lastClean.freedBytes)) : '';
  if (!still()) return;
  openModal(`<h2>${esc(T('Storage & Traces'))}</h2>
    <p class="sub">${esc(T('What Comedy Harness keeps on this PC. Command outputs, checkpoints, snapshots and screenshots older than the limit below are removed by themselves once a day. Chats are never removed.'))}</p>
    <div id="st-live">${live(info)}</div>
    <div class="field-row" style="margin-top:14px"><div class="field"><label for="st-days">${esc(T('Keep Old Files For'))}</label><select id="st-days">${choices.map((d) => `<option value="${d}" ${d === saved ? 'selected' : ''}>${esc(dayText(d))}</option>`).join('')}<option value="0" ${saved === 0 ? 'selected' : ''}>${esc(T('Never'))}</option></select></div>
      <div class="field" style="flex:2"><label for="st-otlp">${esc(T('OTLP Trace Endpoint (optional)'))}</label><input type="text" id="st-otlp" class="mono notranslate" spellcheck="false" value="${esc(st.otlpEndpoint || '')}" placeholder="http://127.0.0.1:4318/v1/traces"></div></div>
    <div class="help">${esc(T('Each turn’s timings stay on this PC for /insights. With an endpoint (OTLP over HTTP, JSON), the same spans also go there, for Jaeger, Grafana Tempo or Honeycomb. Leave it empty to keep them here only.'))}</div>
    ${last ? `<p class="muted" style="font-size:12px;margin:8px 0 0">${esc(last)}</p>` : ''}
    <p class="muted st-why" style="font-size:12px;margin:8px 0 0" ${why(info) ? '' : 'hidden'}>${esc(why(info))}</p>
    <div class="modal-actions"><button class="btn" data-x="clean" ${why(info) ? 'disabled' : ''}>${esc(T('Clean Now'))}</button><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button><button class="btn primary" data-x="save">${esc(T('Save'))}</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => (ctx.back ? ctx.back() : closeModal());
    const days = () => Number(el.querySelector('#st-days').value) || 0;
    const otlp = () => {
      const v = el.querySelector('#st-otlp').value.trim();
      if (v && !/^https?:\/\/[^\s]+$/i.test(v)) return null;
      return v;
    };
    const cleanBtn = el.querySelector('[data-x=clean]');
    const whyEl = el.querySelector('.st-why');
    const show = (inf) => {
      el.querySelector('#st-live').innerHTML = live(inf);
      const w = why(inf);
      whyEl.textContent = w; whyEl.hidden = !w; cleanBtn.disabled = !!w;
    };
    // Picking a limit shows at once what it would free (nothing is removed until Clean now or the daily clean-up).
    let asked = 0;
    el.querySelector('#st-days').onchange = async () => {
      const d = days(); const n = ++asked;
      cleanBtn.disabled = true;
      const inf = await api(`/api/storage?retentionDays=${d}`).catch(() => null);
      if (n === asked && inf && el.isConnected) show(inf);
    };
    const save = async () => {
      const d = days(); const o = otlp();
      if (o === null) { toast(T('The trace endpoint must start with http:// or https://.'), true); return false; }
      const cur = ctx.getSettings();
      const patch = {};
      if (d !== (cur.retentionDays ?? 30)) patch.retentionDays = d;
      if (o !== (cur.otlpEndpoint || '')) patch.otlpEndpoint = o;
      if (Object.keys(patch).length) {
        try { await ctx.putSettings(patch); } catch (e) { toast(e.message, true); return false; }
      }
      return true;
    };
    el.querySelector('[data-x=save]').onclick = async () => { if (await save()) { toast(T('Saved')); ctx.back ? ctx.back() : closeModal(); } };
    cleanBtn.onclick = async () => {
      const d = days();
      if (!d) return;
      if (!(await confirmDialog(many(d, 'Remove files older than 1 day?', 'Remove files older than {0} days?'), T('Old command outputs, checkpoints, snapshots and screenshots. Chats are kept. Restoring a checkpoint older than that won’t be possible.'), T('Remove')))) return;
      if (!(await save())) return;
      const r = await api('/api/storage/clean', { method: 'POST', body: JSON.stringify({ retentionDays: d }) }).catch((e) => ({ ok: false, error: e.message }));
      if (r.skipped === 'already_running') toast(T('A clean-up is already running.'));
      else if (!r.ok) toast(r.error || T('It didn’t work.'), true);
      else toast(r.removedFiles ? T('Cleaned: {0} removed, {1} freed.', files(r.removedFiles), size(r.freedBytes)) : T('Nothing to remove'));
      openStorageModal(ctx);
    };
  });
}

// ---------------------------------------------------------------- webhooks
const ACTIONS = [
  ['notify', 'Tell the folder’s chat and show a notification'],
  ['automation', 'Run an Automation'],
  ['cli', 'Run a Prompt in the Background'],
];

export async function openWebhooksModal(ctx, draft = null) {
  const still = windowTurn();
  const { api, esc, T, toast, openModal, closeModal, confirmDialog } = ctx;
  let st;
  try { st = await api('/api/webhooks'); } catch (e) { toast(e.message, true); return; }
  const autos = await api('/api/automations').then((r) => r.automations || []).catch(() => []);
  // A draft keeps what was typed while rules are added or removed (nothing is saved until Save).
  const cfg = draft || { enabled: !!st.enabled, host: st.host || '127.0.0.1', port: st.port ?? 7789, rules: (st.rules || []).map((r) => ({ ...r, events: (r.events || []).join(', ') })) };
  const statusLine = st.listening ? T('Listening on {0}', `${st.host}:${st.port}`) : st.lastError ? T('Not listening: {0}', st.lastError) : st.enabled ? T('Not listening') : T('Off');
  const ruleHtml = (r, i) => `<div class="wh-rule" data-i="${i}">
      <div class="wh-head"><input type="text" class="wh-name" data-k="name" value="${esc(r.name || '')}" placeholder="${esc(T('Rule Name'))}" aria-label="${esc(T('Rule Name'))}">
        <label class="check wh-on"><input type="checkbox" data-k="enabled" ${r.enabled !== false ? 'checked' : ''}> <span>${esc(T('On'))}</span></label>
        <button class="btn small danger" data-k="remove">${esc(T('Remove'))}</button></div>
      <div class="field-row"><div class="field"><label>${esc(T('Path'))}</label><input type="text" class="mono notranslate" data-k="path" value="${esc(r.path || '/webhook')}" spellcheck="false"></div>
        <div class="field"><label>${esc(T('Events (comma-separated, * for all)'))}</label><input type="text" class="mono notranslate" data-k="events" value="${esc(r.events ?? '*')}" placeholder="push, pull_request.opened" spellcheck="false"></div></div>
      <div class="field"><label>${esc(T('Then'))}</label><select data-k="action">${ACTIONS.map(([k, l]) => `<option value="${k}" ${(r.action || 'notify') === k ? 'selected' : ''}>${esc(T(l))}</option>`).join('')}</select></div>
      <div class="field" data-show="automation" ${r.action === 'automation' ? '' : 'hidden'}><label>${esc(T('Automation'))}</label><select data-k="automationId">${autos.length ? autos.map((a) => `<option value="${esc(a.id)}" ${r.automationId === a.id ? 'selected' : ''} class="notranslate">${esc(a.name || a.id)}</option>`).join('') : `<option value="">${esc(T('No automations yet'))}</option>`}</select></div>
      <div class="field" data-show="text" ${r.action === 'automation' ? 'hidden' : ''}><label>${esc(T(r.action === 'cli' ? 'Prompt' : 'Message'))}</label><textarea data-k="prompt" rows="2" placeholder="${esc(T('Empty: a summary of the event. {{event}}, {{repo}}, {{title}}, {{body}}, {{url}} and {{payload}} are filled in.'))}">${esc(r.prompt || '')}</textarea></div>
      <div class="field" data-show="text" ${r.action === 'automation' ? 'hidden' : ''}><label>${esc(T('Folder'))}</label><div class="with-browse"><input type="text" id="wh-ws-${i}" class="mono notranslate" data-k="workspace" value="${esc(r.workspace || '')}" placeholder="${esc(T('Empty: the default working folder'))}"><button type="button" class="btn" data-browse="#wh-ws-${i}">${esc(T('Browse…'))}</button></div></div>
      <div class="field-row"><div class="field"><label>${esc(T('Secret (HMAC-SHA256)'))}</label><input type="password" data-k="secret" autocomplete="off" placeholder="${esc(r.hasSecret ? T('Saved. Type to replace.') : T('The secret you give the sending service'))}"></div>
        <div class="field"><label>${esc(T('Signature Header (optional)'))}</label><input type="text" class="mono notranslate" data-k="signatureHeader" value="${esc(r.signatureHeader || '')}" placeholder="X-Hub-Signature-256" spellcheck="false"></div></div>
      <label class="check"><input type="checkbox" data-k="allowUnsigned" ${r.allowUnsigned ? 'checked' : ''}> <span>${esc(T('Accept requests without a valid signature (anyone who can reach the port can trigger it)'))}</span></label>
    </div>`;
  const rulesById = new Map((st.rules || []).map((r) => [r.id, r]));
  const deliveries = moreList((st.deliveries || []).map((d) => {
    const rule = rulesById.get(d.ruleId);
    const ok = d.status >= 200 && d.status < 300;
    const what = [d.event, rule ? rule.name : '', d.error].filter(Boolean).join(' · ');
    return `<div class="sub-line wh-del"><span class="t-arg">${esc(ctx.fmtDate(d.at))}</span> <span class="badge ${ok ? '' : 'bad'}">${esc(String(d.status))}</span> <span class="t-name notranslate">${esc(d.path || '')}</span> <span class="muted">${esc(what)}</span></div>`;
  }), 12);
  if (!still()) return;
  openModal(`<h2>${esc(T('Webhooks'))}</h2>
    <p class="sub">${esc(T('A separate listener for GitHub, Stripe and other services. A signed POST to one of its paths tells a chat, runs an automation or runs a prompt. It is off until you turn it on.'))}</p>
    <label class="check"><input type="checkbox" id="wh-on" ${cfg.enabled ? 'checked' : ''}> <span><b>${esc(T('Listen for webhooks'))}</b> <span class="muted">${esc(statusLine)}</span></span></label>
    <div class="field-row"><div class="field"><label for="wh-host">${esc(T('Host'))}</label><input type="text" id="wh-host" class="mono notranslate" value="${esc(cfg.host)}" spellcheck="false"></div>
      <div class="field"><label for="wh-port">${esc(T('Port'))}</label><input type="number" id="wh-port" min="0" max="65535" value="${esc(String(cfg.port))}"></div></div>
    <div class="sbx-note warn-note" id="wh-warn" ${isLoopback(cfg.host) ? 'hidden' : ''}>${esc(T('This exposes the listener beyond this PC. Give every rule a secret.'))}</div>
    <div class="help">${esc(T('127.0.0.1 is only this PC. For a service on the internet, point a tunnel (cloudflared, ngrok) at this port.'))}</div>
    <h3 class="wh-h">${esc(T('Rules'))}</h3>
    <div id="wh-rules">${cfg.rules.length ? cfg.rules.map(ruleHtml).join('') : `<p class="empty-note">${esc(T('No rules yet. A request to a path with no rule gets 404.'))}</p>`}</div>
    <h3 class="wh-h">${esc(T('Recent Deliveries'))}</h3>
    ${deliveries || `<p class="empty-note">${esc(T('Nothing received yet'))}</p>`}
    <div class="modal-actions"><button class="btn" data-x="add">${esc(T('Add a Rule'))}</button><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button><button class="btn primary" data-x="save">${esc(T('Save'))}</button></div>`, (el) => {
    const read = () => {
      const portRaw = el.querySelector('#wh-port').value.trim();
      return {
        enabled: el.querySelector('#wh-on').checked,
        host: el.querySelector('#wh-host').value.trim() || '127.0.0.1',
        port: portRaw === '' ? NaN : Number(portRaw),
        rules: [...el.querySelectorAll('.wh-rule')].map((row) => {
          const prev = cfg.rules[Number(row.dataset.i)] || {};
          const val = (k) => row.querySelector(`[data-k=${k}]`);
          return {
            ...prev,
            name: val('name').value.trim() || T('Webhook Rule'),
            enabled: val('enabled').checked,
            path: val('path').value.trim() || '/webhook',
            events: val('events').value,
            action: val('action').value,
            automationId: val('automationId').value,
            prompt: val('prompt').value,
            workspace: val('workspace').value.trim(),
            secret: val('secret').value,
            signatureHeader: val('signatureHeader').value.trim(),
            allowUnsigned: val('allowUnsigned').checked,
          };
        }),
      };
    };
    el.querySelector('#wh-host').oninput = (e) => { el.querySelector('#wh-warn').hidden = isLoopback(e.target.value); };
    el.querySelectorAll('.wh-rule').forEach((row) => {
      row.querySelector('[data-k=action]').onchange = (e) => {
        const auto = e.target.value === 'automation';
        row.querySelectorAll('[data-show]').forEach((f) => { f.hidden = (f.dataset.show === 'automation') !== auto; });
        const lab = row.querySelector('[data-k=prompt]').closest('.field').querySelector('label');
        lab.textContent = T(e.target.value === 'cli' ? 'Prompt' : 'Message');
      };
      row.querySelector('[data-k=remove]').onclick = () => {
        const d = read(); d.rules.splice(Number(row.dataset.i), 1);
        openWebhooksModal(ctx, d);
      };
    });
    el.querySelector('[data-x=add]').onclick = () => {
      const d = read(); d.rules.push({ name: '', enabled: true, path: `/hook${d.rules.length + 1}`, events: '*', action: 'notify', prompt: '', workspace: '' });
      openWebhooksModal(ctx, d);
    };
    el.querySelector('[data-x=close]').onclick = () => (ctx.back ? ctx.back() : closeModal());
    el.querySelector('[data-x=save]').onclick = async () => {
      const d = read();
      if (!Number.isInteger(d.port) || d.port < 0 || d.port > 65535) { toast(T('The port must be a whole number from 0 to 65535.'), true); return; }
      if (d.enabled && !isLoopback(d.host) && d.rules.some((r) => r.enabled && !r.secret && !r.hasSecret && !r.allowUnsigned)) {
        toast(T('Give every rule a secret before listening beyond this PC.'), true); return;
      }
      if (d.enabled && !isLoopback(d.host) && !(await confirmDialog(T('Listen beyond this PC?'), T('Other computers on the network can reach {0}:{1}. Only signed requests run a rule, unless a rule accepts unsigned ones.', d.host, d.port), T('Listen')))) return;
      const body = { ...d, rules: d.rules.map(({ hasSecret, secret, ...r }) => ({ ...r, ...(secret.trim() ? { secret: secret.trim() } : {}) })) };
      const r = await api('/api/webhooks', { method: 'PUT', body: JSON.stringify(body) }).catch((e) => ({ ok: false, error: e.message }));
      if (r.ok === false || r.error) { toast(r.error || T('It didn’t work.'), true); return; }
      await ctx.refreshSettings?.();
      toast(r.listening ? T('Saved. Listening on {0}', `${r.host}:${r.port}`) : T('Saved'));
      openWebhooksModal(ctx);
    };
  });
}

// ---------------------------------------------------------------- trusted folders
const TRUST_STATE = { trusted: 'Trusted', restricted: 'Restricted', session: 'Trusted Until the App Closes' };
const TRUST_SOURCE = {
  'migrated-project': 'from your projects', 'migrated-hooks': 'its hooks were approved', 'migrated-extensions': 'its extensions were approved', 'migrated-mcp': 'its MCP servers were approved',
};

export async function openTrustModal(ctx) {
  const still = windowTurn();
  const { api, esc, T, toast, openModal, closeModal, confirmDialog } = ctx;
  let r;
  try { r = await api('/api/trust'); } catch (e) { toast(e.message, true); return; }
  const folders = r.folders || [];
  const rows = folders.map((f, i) => {
    const stText = Object.hasOwn(TRUST_STATE, f.state) ? TRUST_STATE[f.state] : f.state;
    const srcText = Object.hasOwn(TRUST_SOURCE, f.source) ? TRUST_SOURCE[f.source] : '';
    const info = [T(stText), srcText ? T(srcText) : '', f.updatedAt ? ctx.fmtDate(f.updatedAt) : ''].filter(Boolean).join(' · ');
    return `<div class="model-row" data-i="${i}"><div class="grow"><div class="mr-name notranslate" title="${esc(f.path)}">${esc(f.path)}</div><div class="mr-info">${esc(info)}</div></div><button class="btn small" data-k="revoke">${esc(T('Revoke Trust'))}</button></div>`;
  }).join('');
  if (!still()) return;
  openModal(`<h2>${esc(T('Trusted Folders'))}</h2>
    <p class="sub">${esc(T('In a trusted folder, the project’s own hooks, MCP servers, extensions and settings may run. A folder that isn’t trusted asks the first time a chat opens it. Restricted folders open with all of that turned off.'))}</p>
    ${rows || `<p class="empty-note">${esc(T('No folders yet. Each folder asks the first time a chat opens it.'))}</p>`}
    <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    el.querySelector('[data-x=close]').onclick = () => (ctx.back ? ctx.back() : closeModal());
    el.querySelectorAll('.model-row').forEach((row) => {
      row.querySelector('[data-k=revoke]').onclick = async () => {
        const f = folders[Number(row.dataset.i)];
        if (!f) return;
        if (!(await confirmDialog(T('Revoke trust?'), T('{0} will ask again the next time a chat opens it. Its hooks, MCP servers and extensions stop until then.', f.path), T('Revoke Trust')))) return;
        const res = await api('/api/trust', { method: 'POST', body: JSON.stringify({ workspace: f.path, action: 'revoke' }) }).catch((e) => ({ error: e.message }));
        if (res.error) toast(res.error, true); else toast(T('Trust revoked'));
        openTrustModal(ctx);
      };
    });
  });
}
