// Comedy Chat → Settings → Your PC: find the PC on the Wi-Fi, enter the code it shows, and its models are here too.
// The work is done by lib/pclink.js; the PC's side is in Settings → Permissions there (public/phoneui.js).
import { t as T, tr as trUi, many } from '/i18n.js';

export function createPcPane({ $, api, confirmDialog, esc, ic, loadModels, openSettings, state, toast }) {
  const post = (what, body = {}) => fetch(`/api/pclink/${what}`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  const WHY = { gone: 'Your PC doesn’t answer. Comedy Harness has to be open on it, and the phone on the same Wi-Fi.', unpaired: 'This phone was removed on the PC. Disconnect here, then connect it again.', off: 'Comedy Chat on Your Phone is turned off on the PC.' };
  const refresh = async (redraw = true) => { state.settings = await api('/api/settings'); await loadModels(true); if (redraw) openSettings('pc'); };

  function html() {
    const l = state.settings.pcLink;
    if (l) return `<div class="field"><label>${esc(T('Connected To'))}</label><div class="model-row"><div class="grow"><div class="mr-name notranslate">${esc(l.name)}</div><div class="mr-info" id="pc-state">${esc(T('Checking…'))}</div></div><button type="button" class="btn small danger" id="pc-off">${esc(T('Disconnect'))}</button></div></div>
      <p class="help">${esc(T('The models run on your PC, so it has to be on, with Comedy Harness open. Your chats stay on this phone.'))}</p>`;
    return `<p class="sub">${esc(T('Use the models on your own PC, over the same Wi-Fi. Without a PC, models work with an API key.'))}</p>
      <ol class="pc-steps"><li>${esc(T('On your PC, open Comedy Harness and turn on Settings → Permissions → Comedy Chat on Your Phone. It shows a code.'))}</li><li>${esc(T('Find the PC here and enter that code.'))}</li></ol>
      <div class="aux-actions"><button type="button" class="btn primary" id="pc-find">${ic('search')} ${esc(T('Find My PC'))}</button></div><div id="pc-found" role="status"></div>
      <div class="field" style="margin-top:16px"><label for="pc-url">${esc(T('Address of the PC'))} <span class="muted">${esc(T('(when it isn’t found)'))}</span></label><input type="text" id="pc-url" class="notranslate" inputmode="url" placeholder="192.168.1.5" autocomplete="off" spellcheck="false"></div>
      <div class="field"><label for="pc-code">${esc(T('Code'))}</label><input type="text" id="pc-code" class="notranslate" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456"></div>
      <div class="aux-actions"><button type="button" class="btn primary" id="pc-go">${esc(T('Connect'))}</button></div>
      <p class="help">${esc(T('Use it at home, not on public Wi-Fi: what you write goes to your PC without encryption.'))}</p>`;
  }

  async function connect(b) {
    const r = await post('pair', b).catch((e) => ({ error: e.message }));
    if (r.error) { toast(trUi(r.error), true); return false; }
    toast(T('Connected to {0}', r.name)); await refresh(); return true;
  }

  function mount(el) {
    const off = $('#pc-off', el);
    if (off) {
      post('check').then((r) => { const s = $('#pc-state', el); if (!s?.isConnected) return; const n = state.models.ollama.length + state.models.engines.length; s.textContent = r.ok ? T('Connected · {0}', many(n, '1 model', '{0} models')) : T(Object.hasOwn(WHY, r.why) ? WHY[r.why] : WHY.gone); s.style.color = r.ok ? '' : 'var(--bad)'; if (r.ok && !n) loadModels(true); }).catch(() => {});
      off.onclick = async () => {
        if (!(await confirmDialog(T('Disconnect from {0}?', state.settings.pcLink?.name || ''), T('Its models are gone from this phone until you connect again. Your chats stay.'), T('Disconnect')))) { openSettings('pc'); return; }
        off.disabled = true;
        try { await post('remove'); await refresh(); } catch (e) { toast(trUi(e.message), true); off.disabled = false; }
      };
      return;
    }
    const find = $('#pc-find', el); if (!find) return; const url = $('#pc-url', el); const code = $('#pc-code', el); const found = $('#pc-found', el);
    const pick = (u) => { url.value = u.replace(/^http:\/\//, ''); found.querySelectorAll('[data-pc]').forEach((b) => b.classList.toggle('on', b.dataset.pc === u)); code.focus(); };
    find.onclick = async () => {
      find.disabled = true; found.innerHTML = `<p class="muted">${esc(T('Looking on this Wi-Fi…'))}</p>`; const r = await post('find').catch(() => ({ found: [] })); if (!found.isConnected) return; find.disabled = false;
      const list = Array.isArray(r?.found) ? r.found : [];
      found.innerHTML = list.length ? list.map((x) => `<button type="button" class="btn pc-hit" data-pc="${esc(x.url)}">${ic('laptop')} <span class="notranslate">${esc(x.name)}</span></button>`).join('') : `<p class="muted">${esc(T('No PC was found. Is the switch on, and is the phone on the same Wi-Fi? A firewall can hide it, too: then enter the address.'))}</p>`;
      for (const b of found.querySelectorAll('[data-pc]')) b.onclick = () => pick(b.dataset.pc); if (list.length === 1) pick(list[0].url);
    };
    const go = $('#pc-go', el); go.onclick = async () => { if (!url.value.trim()) { toast(T('Find your PC first, or enter its address.'), true); return; } if (code.value.replace(/\D/g, '').length !== 6) { toast(T('The code has 6 digits.'), true); code.focus(); return; } go.disabled = true; if (!(await connect({ url: url.value, code: code.value }))) go.disabled = false; };
    code.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } };
  }

  // A link from the PC's QR code: comedychat://pair?u=<address>&s=<secret>. Any web page can make such a link, so it asks.
  window.__comedyPair = async (address, secret) => {
    const host = String(address || '').replace(/^https?:\/\//, '').slice(0, 80); if (!host || !secret) return;
    if (await confirmDialog(T('Connect to {0}?', host), T('This phone will use the models on that PC, and what you write goes there. Only go on when it is your own PC.'), T('Connect'))) await connect({ url: address, secret });
  };
  return { html, mount };
}
