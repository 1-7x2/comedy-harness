// Waiting for an OK, here or on the phone, and the phone’s part of Settings, moved out of public/app.js.
import { searchList, searchesText } from '/searchwords.js';
import { t as T } from '/i18n.js';
import { MUST_ASK_TEXT } from '/askcards.js';
import { askSpecs } from '/turnend.js';

export function createPhoneUi({
  $, agoText, api, chatOf, esc, notify, isTyping, scheduleUpdate, showCard, shownTitle, state, timeLocale, toast, live,
}) {
  function waitFor(s, tc, run, asst) {
    if (run.ac.signal.aborted) return Promise.resolve(null);
    return new Promise((resolve) => {
      let phoneTimer = null; let phoneId = '';
      const done = (v) => { clearInterval(phoneTimer); if (phoneId) api(`/api/phone/asks/${encodeURIComponent(phoneId)}`, { method: 'DELETE' }).catch(() => {}); run.pending.delete(tc.id); run.ac.signal.removeEventListener('abort', onAbort); resolve(v); scheduleUpdate(s, asst); };
      const onAbort = () => done(null);
      run.pending.set(tc.id, done);
      run.ac.signal.addEventListener('abort', onAbort);
      scheduleUpdate(s, asst); showCard(tc.id, () => !isTyping(asst));
      // Comedy Harness is a small corner window while the AI uses the computer: the server keeps it in view for the
      // answer, and the user's mouse meanwhile is not a take-over.
      if (live.computerTouched) api('/api/computer/surface', { method: 'POST', body: JSON.stringify({ sessionId: (s.subagent ? chatOf(s.id) || s : s).id }) }).catch(() => {});
      if (document.hidden) document.title = `${T('(!) Needs your OK')} · Comedy Harness`;
      notify('ok', s, tc.name === 'ask_user' ? askSpecs(tc.args || {}).map((x) => x.question).join(' · ').slice(0, 300) : T('Waiting for your OK: {0}', tc.name));
      // Approve from your phone (lib/phone.js): the same OK waits on a paired phone too; the first answer counts.
      if (state.settings.phoneApprovals && !PHONE_SKIP.has(tc.name)) {
        const chat = s.subagent ? chatOf(s.id) || s : s;
        phoneId = `${chat.id}:${tc.id}`;
        api('/api/phone/asks', { method: 'POST', body: JSON.stringify({ id: phoneId, sessionId: chat.id, chatTitle: shownTitle(chat.title), tool: tc.name, summary: phoneSummary(tc) }) }).catch(() => {});
        phoneTimer = setInterval(async () => {
          const r = await api(`/api/phone/asks/${encodeURIComponent(phoneId)}`).catch(() => null);
          if (!r?.answer || run.pending.get(tc.id) !== done) return;
          toast(T(r.answer === 'once' ? 'Allowed on {0}' : 'Denied on {0}', r.by || T('Phone')));
          done(r.answer === 'once' ? 'once' : 'deny');
        }, 2000);
      }
    });
  }
  // The cards with their own answers (questions, suggested chats) stay in the app; a tool's OK goes to the phone with
  // what it would do.
  const PHONE_SKIP = new Set(['ask_user', 'start_session', 'hand_off_task']);
  function phoneSummary(tc) {
    const a = tc.args || {};
    const main = a.command ?? a.path ?? a.url ?? a.query ?? (tc.name === 'web_search' ? searchesText(searchList(a)) : a.text) ?? '';
    return `${typeof main === 'string' && main ? main : JSON.stringify(a)}`.slice(0, 100000) + (tc.mustAsk ? `\n${[tc.mustAskLabel, T(Object.hasOwn(MUST_ASK_TEXT, tc.mustAsk) ? MUST_ASK_TEXT[tc.mustAsk] : MUST_ASK_TEXT.form)].filter(Boolean).join(' · ')}` : '');
  }
  // Settings → Permissions → Approve from Your Phone: on at once (it opens the page's port), with the QR code, the code,
  // and the paired phones. Comedy Chat on Your Phone below it is the same with a code of its own, for the Android app that
  // uses this PC's models (lib/phonemodels.js).
  function mountPhone(el) { mountPhones(el, false); mountPhones(el, true); }
  function mountPhones(el, chat) {
    const id = chat ? 's-phone-models' : 's-phone'; const sw = $(`#${id}`, el); const box = $(`#${id}-box`, el); const key = chat ? 'phoneModels' : 'phoneApprovals'; const kind = chat ? 'chat' : 'page';
    if (!sw || !box) return;
    let timer = null; let tick = null;
    const draw = (all, ranOut = false) => {
      clearInterval(timer); clearInterval(tick);
      if (!box.isConnected) return;
      const st = all && { ...all, on: all.on && !!state.settings[key], devices: (all.devices || []).filter((d) => (d.app === 'chat') === chat), pairing: all.pairing?.kind === kind ? all.pairing : null };
      if (!st?.on) { box.innerHTML = st?.error ? `<div class="help" style="color:var(--bad)">${esc(T(st.error))}</div>` : ''; return; }
      const addr = st.addresses?.[0];
      const pair = st.pairing;
      const left = () => { const s = Math.max(0, Math.ceil((pair.expiresAt - Date.now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      const runsOut = () => esc(T('It works once and runs out in {0}.', '\u0001')).replace('\u0001', `<b class="phone-left notranslate">${left()}</b>`);
      box.innerHTML = `${addr ? (pair ? `<div class="phone-pair"><div class="phone-qr">${pair.qr}</div><div class="phone-side"><div class="muted">${esc(chat ? T('In Comedy Chat, open Settings → Your PC, tap Find My PC and enter this code. Or scan this with the phone’s camera. The address of this PC is {0}.', `${addr.ip}:${st.port}`) : T('Scan it with the phone’s camera, or open {0} on the phone and enter this code:', `http://${addr.ip}:${st.port}/p`))}</div><div class="phone-code notranslate">${esc(pair.code.slice(0, 3))} ${esc(pair.code.slice(3))}</div><div class="muted">${runsOut()}</div><div class="aux-actions"><button type="button" class="btn small" id="${id}-new">${esc(T('New Code'))}</button></div></div></div>`
        : `${ranOut ? `<div class="muted">${esc(T('The code has run out.'))}</div>` : ''}<div class="aux-actions"><button type="button" class="btn small" id="${id}-new">${esc(T(ranOut ? 'New Code' : 'Pair a Phone…'))}</button></div>`)
        : `<div class="help" style="color:var(--bad)">${esc(T('No network address found: connect this PC to Wi-Fi first.'))}</div>`}
      ${st.devices?.length ? `<div class="sub-list phone-devs">${st.devices.map((d) => `<div class="sub-line"><span class="t-name notranslate">${esc(d.name)}</span><span class="pc-detail" title="${esc(new Date(d.lastSeen || d.created).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' }))}">${esc(T('Last seen {0}', agoText(d.lastSeen || d.created)))}${chat ? '' : ` · ${esc(T(d.alerts ? 'Notifications on' : 'No notifications'))}`}</span><span class="sg-grow"></span><button type="button" class="btn small" data-phone-name="${esc(d.id)}">${esc(T('Rename'))}</button><button type="button" class="btn small danger" data-phone-rm="${esc(d.id)}">${esc(T('Remove'))}</button></div>`).join('')}</div>` : ''}
      ${!chat && addr && st.devices?.some((d) => !d.alerts) ? `<div class="help">${esc(T('To get a notification on the phone when the AI needs your OK, open {0} on it and follow the two steps there (Android, with the free ntfy app). Without it, requests only show while that page is open.', `http://${addr.ip}:${st.port}/p`))}</div>` : ''}
      <div class="help">${esc(T('Same Wi-Fi only, unless you use a private network app such as Tailscale (its own sign-in, not a Comedy Harness account). The page is plain HTTP on your network: use it at home, not on public Wi-Fi. Windows may ask once to let Comedy Harness through its firewall: allow it on private networks.'))}</div>`;
      const nb = $(`#${id}-new`, box); if (nb) nb.onclick = async () => draw(await api('/api/phone/pair', { method: 'POST', body: JSON.stringify({ kind }) }).catch((e) => ({ on: true, error: e.message })));
      box.querySelectorAll('[data-phone-rm]').forEach((b) => b.onclick = async () => draw(await api('/api/phone/devices/remove', { method: 'POST', body: JSON.stringify({ id: b.dataset.phoneRm }) }).catch((e) => ({ on: true, error: e.message }))));
      box.querySelectorAll('[data-phone-name]').forEach((b) => b.onclick = () => {
        const was = st.devices.find((d) => d.id === b.dataset.phoneName); if (!was) return; const label = b.closest('.sub-line').querySelector('.t-name');
        const inp = document.createElement('input');
        inp.type = 'text'; inp.className = 'phone-name filter'; inp.maxLength = 60; inp.value = was?.name || ''; inp.setAttribute('aria-label', T('A Name for This Phone'));
        label.replaceWith(inp); b.remove(); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
        let over = false;
        const end = async (keep) => {
          if (over) return; over = true;
          draw(keep && inp.value.trim() ? await api('/api/phone/devices/rename', { method: 'POST', body: JSON.stringify({ id: was.id, name: inp.value }) }).catch((e) => ({ on: true, error: e.message })) : st);
        };
        inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } };
        inp.onblur = () => end(true);
      });
      // Counts down next to the QR code; when the time is up, the code goes away at once.
      if (pair) tick = setInterval(() => {
        const el = $('.phone-left', box);
        if (!box.isConnected || !el) { clearInterval(tick); return; }
        if (Date.now() >= pair.expiresAt) { draw({ ...st, pairing: null }, true); return; }
        el.textContent = left(); el.classList.toggle('soon', pair.expiresAt - Date.now() <= 60000);
      }, 500);
      const shown = (x) => JSON.stringify([!!x?.pairing, (x?.devices || []).map((d) => [d.id, d.name, d.alerts, Math.floor((d.lastSeen || 0) / 60000)])]);
      if (pair || st.devices?.length) timer = setInterval(async () => { if (!box.isConnected) { clearInterval(timer); return; } if ($('.phone-name', box)) return; const now = await api('/api/phone').catch(() => null); if (!now || shown(now) !== shown(st)) draw(now); }, 5000);
    };
    api('/api/phone').then(draw).catch(() => {});
    sw.onchange = async () => {
      sw.disabled = true;
      const st = await api('/api/phone', { method: 'POST', body: JSON.stringify(chat ? { models: sw.checked } : { on: sw.checked }) }).catch((e) => ({ on: false, error: e.message }));
      state.settings[key] = sw.checked && !!st.on; sw.checked = state.settings[key]; sw.disabled = false;
      draw(st);
    };
  }

  return { waitFor, mountPhone };
}
