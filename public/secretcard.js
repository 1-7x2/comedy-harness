// The card for a password or a key (ask_secret): a hidden field, why it is needed and where it goes. What the user types
// goes to the server (lib/chatsecrets.js) and nowhere else: not into the chat, not to the model, not to a hook.
const host = (url) => { try { return new URL(url).host; } catch { return ''; } };
export function askSecretCard(e, { esc, T, ic, openModal, closeModal }) {
  return new Promise((resolve) => {
    const site = /^https:\/\//i.test(e.url || '') ? host(e.url) : '';
    let settled = false; let box = null;
    const done = (a, close = true) => { if (settled) return; settled = true; if (box) box.value = ''; if (close) closeModal(); resolve(a); };
    openModal(`<h2>${esc(T('The AI needs {0}', e.name))}</h2>
      <p class="sub notranslate" style="white-space:pre-wrap">${esc(e.why || '')}</p>
      ${site ? `<p style="margin-top:8px"><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(T('Get one at {0}.', site))}</a></p>` : ''}
      <div class="field" style="margin-top:12px"><label for="secret-value">${esc(T('Password or Key'))}</label><input type="password" id="secret-value" class="notranslate" autocomplete="off" spellcheck="false"></div>
      <p class="muted" style="font-size:12.5px;margin-top:8px">${ic('lock', 'inl')} ${esc(T('The AI never sees it. The commands and requests of this chat can use it until you close Comedy Harness.'))}</p>
      ${e.file ? `<p class="muted" style="font-size:12.5px;margin-top:8px">${esc(T('It is also saved in your project, in the file {0}.', e.file))}</p>` : ''}
      ${e.file && e.shared ? `<p class="muted" style="font-size:12.5px;margin-top:8px">${ic('alert', 'inl')} ${esc(T('Git doesn’t ignore this file. Don’t commit it, or other people can read the key.'))}</p>` : ''}
      <div class="modal-actions"><button class="btn" data-x="decline">${esc(T('Decline'))}</button><button class="btn primary" data-x="ok">${esc(T('Use It'))}</button></div>`, (el) => {
      box = el.querySelector('#secret-value');
      const ok = () => { const value = box.value.trim(); if (value) done({ action: 'accept', content: { value } }); else box.focus(); };
      el.querySelector('[data-x=decline]').onclick = () => done({ action: 'decline' });
      el.querySelector('[data-x=ok]').onclick = ok;
      box.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ok(); } };
    }, { onClose: () => { if (box) box.value = ''; done({ action: 'cancel' }, false); } });
  });
}
