// The Automations page, when one runs in words, and running one now, moved out of public/app.js.
import { htmlLang, lang as uiLang, many, t as T, tl as Tl, tr } from '/i18n.js';
import { TIME_LIMITS, cronMeaning, cronProblem, limitMinutes, nextRun as nextRunAt, weeklyCron, weeklyOf } from '/schedule.js';
import { modelSelect } from '/modelpick.js';
import { windowTurn } from './windowturn.js';

export function createAutomationsUi({
  $, $$, EFFORTS, PERMS, activeModel, agoText, api, askNotifications, backdropCloses, closeModal, confirmDialog, esc,
  ic, modelFromRef, openModal, openSession, pickFolderNative, pickModels, pickOpts, putSettings, refreshSessions,
  state, timeLocale, toast, uid, watchAutomations, wsName,
}) {
  // The server runs them (server.js runAutomationNow): on its own timer, with the CLI's agent and no window, so a
  // reload or a closed page does not stop them, and nothing waits on an approval card (with nobody to ask, the answer
  // is no). The page edits the list, starts one with Run now, and refreshes the chat list when a run is done.
  // "weekly" is only in the form: it is kept as the cron line that says the same (public/schedule.js weeklyCron).
  const SCHEDULES = [['15', 'Every 15 Minutes'], ['30', 'Every 30 Minutes'], ['60', 'Every Hour'], ['360', 'Every 6 Hours'], ['daily', 'Every Day at a Set Time'], ['weekly', 'On Some Days of the Week'], ['once', 'Once, at a Set Date and Time'], ['cron', 'Custom (cron)']];
  // Monday first: [1, "Mon"] … [0, "Sun"], in the app's language. (5 January 2026 was a Monday.)
  const weekDays = (width = 'short') => [1, 2, 3, 4, 5, 6, 0].map((d, i) => [d, new Date(2026, 0, 5 + i).toLocaleDateString(uiLang() === 'en' ? 'en' : htmlLang(), { weekday: width })]);
  // A cron line in words, or the line itself when it says more than words would.
  function cronWords(cron) {
    const c = cronMeaning(cron); if (!c) return T('Cron: {0}', cron || '');
    if (c.kind === 'daily') return T('Daily at {0}', c.time);
    if (c.kind === 'weekly') { const key = c.days.join(','); return key === '1,2,3,4,5' ? T('Monday to Friday at {0}', c.time) : key === '0,6' ? T('Weekends at {0}', c.time) : T('{0} at {1}', weekDays(c.days.length === 1 ? 'long' : 'short').filter(([d]) => c.days.includes(d)).map(([, n]) => n).join(', '), c.time); }
    if (c.kind === 'monthly') return T('Day {0} of every month at {1}', c.dates.join(', '), c.time);
    return c.kind === 'minutes' ? many(c.n, 'Every minute', 'Every {0} minutes') : many(c.n, 'Every hour', 'Every {0} hours');
  }
  const scheduleText = (a) => (a.every === 'daily' ? T('Daily at {0}', a.time || '09:00')
    : a.every === 'cron' ? cronWords(a.cron)
      : a.every === 'once' ? T('Once: {0}', a.at ? new Date(a.at).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '?')
        : T((SCHEDULES.find(([k]) => k === String(a.every)) || [0, 'Every Hour'])[1]));

  const limitText = (min) => (min % 60 ? many(min, '1 minute', '{0} minutes') : many(min / 60, '1 hour', '{0} hours'));
  const autoWhy = (x) => (x.lastResult?.code === 'folder-gone' ? T('The folder is gone: {0}', x.workspace) : x.lastResult?.code === 'time-limit' ? T('stopped after {0}, its time limit', limitText(x.lastResult.minutes || 30)) : tr(String(x.lastResult?.error || '')));

  async function runAutomation(id) {
    const r = await api('/api/automations/run', { method: 'POST', body: JSON.stringify({ id }) }).catch((e) => ({ ok: false, error: e.message }));
    const a = (state.settings.automations || []).find((x) => x.id === id);
    toast(r.ok ? T('Automation “{0}” is running.', a?.name || '') : r.code === 'folder-gone' ? T('The folder is gone: {0}', a?.workspace || '') : r.error, !r.ok);
    setTimeout(watchAutomations, 1500);
  }
  // from: one to start the new automation from (Duplicate).
  async function openAutomations(edit, from = null) {
    const still = windowTurn();
    let full = [];
    try { full = (await api('/api/automations')).automations || []; } catch { full = state.settings.automations || []; }
    const list = full.map(({ nextRun: _n, running: _r, cronError: _c, folderGone: _g, ...x }) => x);
    if (!still()) return;
    if (edit !== undefined) {
      const cur = state.current;
      const chatModel = activeModel() ? { provider: activeModel().provider, name: activeModel().name } : null;
      const a = list[edit] || (from?.remind && !from.name ? { remind: true, name: '', prompt: '', every: 'once', time: '09:00', cron: '0 9 * * 1-5', at: new Date(Math.ceil((Date.now() + 30 * 60e3) / 300e3) * 300e3).toISOString(), enabled: true, ...(cur?.messages?.length ? { chat: cur.id } : {}) } : from) || { name: '', prompt: '', every: '60', time: '09:00', cron: '0 9 * * 1-5', at: '', workspace: cur?.workspace || state.info.home, permission: 'reads', model: chatModel, enabled: true };
      const week = a.every === 'cron' ? weeklyOf(a.cron) : null; const everyNow = week ? 'weekly' : String(a.every);
      const weekTime = week?.time || a.time || '09:00'; const days = week?.days || [1, 2, 3, 4, 5];
      const remind = !!a.remind; // (only a text and a time: lib/reminders.js)
      const atMs = a.at ? new Date(a.at).getTime() : NaN;
      const atLocal = Number.isFinite(atMs) ? new Date(atMs - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
      openModal(`${remind ? `<h2>${esc(T(list[edit] ? 'Edit Reminder' : 'New Reminder'))}</h2><p class="sub">${esc(T('A notification with this text comes up at that time, without an AI. Comedy Harness has to be running. A reminder it missed comes up at the next start.'))}</p>
      <div class="field"><label>${esc(T('What to Remind You Of'))}</label><input type="text" id="a-name" maxlength="200" value="${esc(a.name)}" placeholder="${esc(T('Call the dentist'))}"></div>` : `<h2>${list[edit] ? 'Edit Automation' : 'New Automation'}</h2><p class="sub">Runs a prompt on a schedule in a fresh chat. Comedy Harness’s server runs it, so it keeps going while the page is closed or reloaded.</p>
      <div class="field"><label>Name</label><input type="text" id="a-name" value="${esc(a.name)}" placeholder="Morning repo check"></div>
      <div class="field"><label>Prompt</label><textarea id="a-prompt" placeholder="What should the agent do each time?">${esc(a.prompt)}</textarea></div>`}
      <div class="field-row"><div class="field"><label>Schedule</label><select id="a-every">${SCHEDULES.map(([k, l]) => `<option value="${k}" ${everyNow === k ? 'selected' : ''}>${esc(T(l))}</option>`).join('')}</select></div>
      <div class="field" data-for="daily weekly"><label>${esc(T('Time'))}</label><input type="time" id="a-time" value="${esc(weekTime)}"></div>
      <div class="field" data-for="once"><label>Date and Time</label><input type="datetime-local" id="a-at" value="${esc(atLocal)}"></div>
      <div class="field" data-for="cron"><label>Cron (minute hour day month weekday)</label><input type="text" id="a-cron" class="mono notranslate" value="${esc(a.cron || '0 9 * * 1-5')}" placeholder="*/30 9-17 * * MON-FRI" spellcheck="false"></div></div>
      <div class="field" data-for="weekly"><label>${esc(T('Days'))}</label><div class="day-row" id="a-days">${weekDays().map(([d, n]) => `<label><input type="checkbox" value="${d}" ${days.includes(d) ? 'checked' : ''}><span class="notranslate">${esc(n)}</span></label>`).join('')}</div></div>
      <div class="help" id="a-next"></div>
      ${remind ? '' : `<div class="field-row"><div class="field"><label>${esc(T('Model'))}</label>${modelSelect('a-model', pickModels(), a.model?.name ? `${a.model.provider}:${a.model.name}` : '', pickOpts(T('The Default Model')))}</div>
        <div class="field"><label>${esc(T('Thinking Level'))}</label><select id="a-think"><option value="">${esc(T('As in a New Chat'))}</option>${EFFORTS.map(([k, l]) => `<option value="${k}" ${a.think === k ? 'selected' : ''}>${esc(T(l))}</option>`).join('')}</select></div>
        <div class="field"><label>${esc(T('Time Limit'))}</label><select id="a-limit">${[...new Set([...TIME_LIMITS, limitMinutes(a)])].sort((x, y) => x - y).map((n) => `<option value="${n}" ${limitMinutes(a) === n ? 'selected' : ''}>${esc(limitText(n))}</option>`).join('')}</select></div></div>
      <div class="help">${esc(T('A run that takes longer than its time limit is stopped.'))}</div>
      <div class="field"><label>Working Folder</label><div style="display:flex;gap:8px"><input type="text" id="a-ws" value="${esc(a.workspace || '')}"><button class="btn" data-browse="#a-ws">Browse…</button></div></div>
      <div class="field"><label>Permissions</label><select id="a-perm">${['reads', 'workspace', 'sandbox', 'dontask', 'auto', 'all'].map((k) => `<option value="${k}" ${a.permission === k ? 'selected' : ''}>${PERMS[k].label}</option>`).join('')}</select>
        <div class="help">Nobody is watching when it runs: anything that would need approval is answered no, so pick the permission it needs. Downloads never run.</div></div>`}
      <div class="modal-actions"><button class="btn" data-x="back">Back</button><button class="btn primary" data-x="save">${remind ? esc(T('Save Reminder')) : 'Save Automation'}</button></div>`, (el) => {
        const every = $('#a-every', el);
        const readNext = () => {
          const atVal = $('#a-at', el).value;
          const atParsed = atVal ? new Date(atVal).getTime() : NaN;
          const item = { every: every.value, time: $('#a-time', el).value, cron: $('#a-cron', el).value.trim(), at: Number.isFinite(atParsed) ? new Date(atParsed).toISOString() : '', created: Date.now(), lastRun: Date.now() };
          el.querySelectorAll('[data-for]').forEach((f) => { f.hidden = !f.dataset.for.split(' ').includes(item.every); });
          const picked = $$('#a-days input:checked', el).map((x) => +x.value); const noDay = item.every === 'weekly' && !picked.length;
          if (item.every === 'weekly' && !noDay) Object.assign(item, { every: 'cron', cron: weeklyCron(picked, item.time) });
          const bad = item.every === 'cron' ? cronProblem(item.cron) : '';
          const t = bad || noDay ? null : nextRunAt(item);
          const next = t ? T('Next run: {0}', new Date(t).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' })) : '';
          // The schedule in words, then when it runs next.
          $('#a-next', el).textContent = noDay ? T('Pick at least one day.') : bad ? T('Not a cron schedule. Use 5 parts: minute hour day month weekday, like 0 9 * * MON-FRI.') : t ? (item.every === 'once' ? next : `${scheduleText(item)} · ${next}`) : item.every === 'once' ? T('Pick a date and time.') : '';
          return { item, bad, noDay };
        };
        for (const id of ['#a-every', '#a-time', '#a-cron', '#a-at', '#a-days']) $(id, el).addEventListener('input', readNext);
        every.addEventListener('change', readNext);
        readNext();
        el.querySelector('[data-x=back]').onclick = () => openAutomations();
        const saveBtn = el.querySelector('[data-x=save]');
        saveBtn.onclick = async () => {
          const name = $('#a-name', el).value.trim();
          const prompt = remind ? '' : $('#a-prompt', el).value.trim();
          if (remind && !name) { toast(T('Write what to remind you of.'), true); return; }
          if (!remind && (!name || !prompt)) { toast('Give it a name and a prompt.', true); return; }
          const { item: sched, bad, noDay } = readNext();
          if (noDay) { toast(T('Pick at least one day.'), true); return; }
          if (bad) { toast(T('Not a cron schedule. Use 5 parts: minute hour day month weekday, like 0 9 * * MON-FRI.'), true); return; }
          if (sched.every === 'once' && !sched.at) { toast(T('Pick a date and time.'), true); return; }
          const ref = remind ? null : modelFromRef($('#a-model', el).value); const think = remind ? '' : $('#a-think', el).value; if (remind && sched.every === 'once' && Date.parse(sched.at) <= Date.now()) { toast(T('That time is over already.'), true); return; }
          const item = remind ? { ...a, id: a.id || uid(), created: a.created || Date.now(), name, prompt: '', every: sched.every, time: $('#a-time', el).value || '09:00', cron: sched.cron, at: sched.at, enabled: true } : { ...a, id: a.id || uid(), created: a.created || Date.now(), name, prompt, every: sched.every, time: $('#a-time', el).value || '09:00', cron: sched.cron, at: sched.at, workspace: $('#a-ws', el).value.trim(), permission: $('#a-perm', el).value, model: ref ? { provider: ref.provider, name: ref.name } : null, think: think || undefined, limitMin: +$('#a-limit', el).value, enabled: true };
          askNotifications(); // (the browser version, once: so it can say when a run is done)
          if (!list[edit] || a.every !== item.every || a.cron !== item.cron || a.at !== item.at || a.time !== item.time) item.lastRun = Date.now(); // the next run counts from now
          const next = [...list];
          if (list[edit]) next[edit] = item; else next.push(item);
          saveBtn.disabled = true;
          try {
            await putSettings({ automations: next });
            if (el.isConnected) openAutomations();
          } catch (e) { toast(e.message, true); if (el.isConnected) saveBtn.disabled = false; }
        };
      });
      backdropCloses();
      return;
    }
    const fmt = (t) => new Date(t).toLocaleString(timeLocale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    const last = (x) => (x.running ? T('running now') : x.folderGone ? '' : x.lastResult?.status === 'done' ? T('last run done {0}', agoText(x.lastResult.at)) : x.lastResult?.status === 'failed' ? T('last run failed: {0}', autoWhy(x).slice(0, 80)) : '');
    const mine = full.map((x, i) => (x.remind ? `<div class="model-row" data-i="${i}">${ic('bell')}<div class="grow"><div class="mr-name notranslate">${esc(x.name)}</div>
      <div class="mr-info">${esc(scheduleText(x))}${x.every === 'once' && x.enabled ? '' : ` · ${esc(x.enabled ? (x.nextRun ? T('next {0}', fmt(x.nextRun)) : T('done')) : x.lastResult?.at && x.every === 'once' ? T('done') : T('paused'))}`}</div></div>
    ${x.every === 'once' && x.lastResult?.at ? '' : `<input type="checkbox" class="switch" data-k="on" ${x.enabled ? 'checked' : ''} title="Enabled">`}
    <button class="btn small" data-k="edit">Edit</button><button class="btn small danger" data-k="del">Delete</button></div>` : '')).join('');
    const rows = full.map((x, i) => x.remind ? '' : `<div class="model-row" data-i="${i}"><div class="grow"><div class="mr-name notranslate">${esc(x.name)}</div>
      <div class="mr-info">${esc(scheduleText(x))} · ${x.enabled ? (x.nextRun ? esc(T('next {0}', fmt(x.nextRun))) : esc(x.cronError ? T('Not a cron schedule. Use 5 parts: minute hour day month weekday, like 0 9 * * MON-FRI.') : T('done'))) : esc(T('paused'))}${last(x) ? ` · ${esc(last(x))}` : ''} · <span class="notranslate">${esc(wsName(x.workspace))}${x.model ? ` · ${esc(x.model.name)}` : ''}</span></div>
      ${x.folderGone ? `<div class="auto-gone">${ic('alert', 'inl')}<span>${esc(T('The folder is gone, so it doesn’t run:'))} <span class="notranslate">${esc(x.workspace)}</span></span><button class="btn small" data-k="folder">${esc(T('Pick a Folder…'))}</button></div>` : ''}</div>
    <input type="checkbox" class="switch" data-k="on" ${x.enabled ? 'checked' : ''} title="Enabled">
    <button class="btn small" data-k="run" ${x.running ? 'disabled' : ''}>Run Now</button>${x.lastResult?.sessionId ? '<button class="btn small" data-k="open">Open Chat</button>' : ''}${(x.history || []).length > 1 ? '<button class="btn small" data-k="hist">History</button>' : ''}<button class="btn small" data-k="edit">Edit</button><button class="btn small" data-k="copy">${esc(T('Duplicate'))}</button><button class="btn small danger" data-k="del">Delete</button></div>`).join('');
    const win = state.info.platform === 'win32';
    openModal(`<h2>Automations</h2><p class="sub">Scheduled prompts. Each run opens its own chat in the sidebar. Comedy Harness’s server runs them: they keep going while the page is closed or reloaded, as long as Comedy Harness itself runs.</p>
    ${win ? `<label class="mm-row" style="border:0;padding:0 0 12px"><span>${esc(T('Wake the PC for automations'))}<small>${esc(T('A Windows scheduled task of yours wakes the PC (and starts Comedy Harness) for the next automation, even when Comedy Harness is closed. It follows the automations and is removed when this is off.'))}</small></span><input type="checkbox" class="switch" id="auto-wake" ${state.settings.automationWake ? 'checked' : ''}></label>` : ''}
    ${rows || '<p class="empty-note">No automations yet</p>'}
    ${mine ? `<div class="auto-part">${esc(T('Reminders'))}</div>${mine}` : ''}
    <div class="modal-actions"><button class="btn" data-x="close">Close</button><button class="btn" data-x="remind">${esc(T('New Reminder'))}</button><button class="btn primary" data-x="new">New Automation</button></div>`, (el) => {
      el.querySelector('[data-x=close]').onclick = closeModal;
      $('#auto-wake', el)?.addEventListener('change', async (e) => {
        const want = e.target.checked;
        e.target.disabled = true;
        const r = await api('/api/automations/wake', { method: 'POST', body: JSON.stringify({ on: want }) }).catch((er) => ({ ok: false, error: er.message }));
        if (el.isConnected) e.target.disabled = false;
        if (r.ok) state.settings.automationWake = want;
        else if (el.isConnected) e.target.checked = !want;
        toast(r.ok ? (r.at ? T('The PC wakes for the next automation: {0}', new Date(r.at).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' })) : T('Waking the PC is off.')) : r.error, !r.ok);
      });
      el.querySelector('[data-x=new]').onclick = () => openAutomations(-1); el.querySelector('[data-x=remind]').onclick = () => openAutomations(-1, { remind: true });
      el.querySelectorAll('.model-row').forEach((row) => {
        const i = +row.dataset.i;
        row.querySelector('[data-k=on]').onchange = async (e) => {
          try { await putSettings({ automations: list.map((x, j) => (j === i ? { ...x, enabled: e.target.checked, lastRun: Date.now() } : x)) }); if (el.isConnected) openAutomations(); }
          catch (err) { toast(err.message, true); if (el.isConnected) e.target.checked = !e.target.checked; }
        };
        if (list[i].remind) { row.querySelector('[data-k=edit]').onclick = () => openAutomations(i); row.querySelector('[data-k=del]').onclick = async () => { try { await putSettings({ automations: list.filter((_, j) => j !== i) }); } catch (err) { toast(err.message, true); return; } openAutomations(); }; return; }
        row.querySelector('[data-k=run]').onclick = () => { closeModal(); runAutomation(list[i].id); };
        row.querySelector('[data-k=open]')?.addEventListener('click', async () => { const sid = full[i]?.lastResult?.sessionId; if (!sid) return; closeModal(); await refreshSessions().catch(() => {}); openSession(sid); });
        row.querySelector('[data-k=edit]').onclick = () => openAutomations(i);
        // A copy opens in the form; it is only there once you save it (two of the same would both run).
        row.querySelector('[data-k=copy]').onclick = () => { const { id: _i, created: _c, lastRun: _l, lastResult: _r, history: _h, resumeChat: _s, ...rest } = list[i]; openAutomations(-1, { ...rest, name: T('{0} (copy)', rest.name), ...(rest.every === 'once' ? { at: '' } : {}) }); };
        row.querySelector('[data-k=hist]')?.addEventListener('click', () => {
          const h = full[i].history || [];
          openModal(`<h2 class="notranslate">${esc(full[i].name)}</h2><p class="sub">${esc(many(h.length, 'The last run', 'The last {0} runs'))}</p>${h.map((r, k) => `<div class="model-row" data-h="${k}"><div class="grow"><div class="mr-name">${esc(new Date(r.at).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' }))} · <span class="t-status ${r.status === 'done' ? 'ok' : 'bad'}">${esc(Tl(r.status))}</span></div><div class="mr-info notranslate">${esc((r.summary || autoWhy({ workspace: full[i].workspace, lastResult: r })).slice(0, 160))}</div></div>${r.sessionId ? '<button class="btn small" data-k="openh">Open Chat</button>' : ''}</div>`).join('')}<div class="modal-actions"><button class="btn" data-x="back">Back</button></div>`, (el2) => {
            el2.querySelector('[data-x=back]').onclick = () => openAutomations();
            el2.querySelectorAll('[data-h]').forEach((r) => r.querySelector('[data-k=openh]')?.addEventListener('click', async () => { const sid = h[+r.dataset.h]?.sessionId; if (!sid) return; closeModal(); await refreshSessions().catch(() => {}); openSession(sid); }));
          });
        });
        row.querySelector('[data-k=folder]')?.addEventListener('click', async () => {
          const picked = await pickFolderNative('', 'folder');
          if (picked === undefined) { openAutomations(i); return; } // no folder window here: the form has the path to type
          if (!picked) return;
          try { await putSettings({ automations: list.map((x, j) => (j === i ? { ...x, workspace: picked, lastResult: undefined } : x)) }); if (el.isConnected) openAutomations(); }
          catch (err) { toast(err.message, true); }
        });
        row.querySelector('[data-k=del]').onclick = async () => {
          if (await confirmDialog(T('Delete {0}?', list[i].name), T('It won’t run anymore. The chats from its earlier runs stay.'), T('Delete'))) {
            try { await putSettings({ automations: list.filter((_, j) => j !== i) }); } catch (err) { toast(err.message, true); return; }
          }
          openAutomations();
        };
      });
    });
    backdropCloses();
  }

  return { openAutomations, autoWhy };
}
