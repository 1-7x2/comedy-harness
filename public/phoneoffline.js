// Comedy Chat without the internet: its own note above the message box, and its own window. (Comedy Harness has the one in
// public/offline.js: a line and a list of what won't work. "Make android own note version when the internet goes offline": the user on
// 2026-12-28.) A phone says what still works, and goes to Android's internet settings with one tap.
import { PHONE_NEEDS_INTERNET, PHONE_PC_WORKS, PHONE_WORKS_OFFLINE } from '/offline.js';

export function createPhoneOffline({ $, T, esc, ic, state, openModal, closeModal, checkNet }) {
  let why = ''; const noNetwork = () => why === 'no-network'; // (no Wi-Fi and no mobile data: then the PC is out of reach, too)
  const pcAnswers = () => !!state.settings?.pcLink && !!state.models?.ollamaOk && !noNetwork();
  const settings = () => { Promise.resolve(window.comedyPhone?.internet?.()).catch(() => {}); };

  // Drawn once, in the place of the PC's; its words each time it comes up
  function draw() {
    const note = $('#offline-note'); if (!note || note.dataset.phone) return note; note.dataset.phone = '1';
    note.innerHTML = `<span class="off-dot" aria-hidden="true"></span><span class="off-text"></span><button class="icon-btn off-x" id="offline-x" type="button" aria-label="${esc(T('Hide Until the Next Time'))}">${ic('x')}</button>
      <div class="off-acts"><button class="btn small" id="offline-more" type="button">${esc(T('What Still Works'))}</button><button class="btn small" id="offline-set" type="button">${esc(T('Internet Settings'))}</button></div>`;
    $('#offline-more').onclick = open; $('#offline-set').onclick = settings; return note;
  }
  // off: is it offline now; reason: 'no-network' or 'no-internet' (lib/netcheck.js)
  function say(off, reason = '') {
    const note = draw(); if (!off || !note) return; why = reason;
    $('.off-text', note).textContent = pcAnswers() ? T('No internet. The models of your PC still answer, but the web is out of reach.') : T('No internet. Your chats are here, and the AI answers again once you’re back online.');
  }
  function open() {
    const works = [...(noNetwork() ? [] : [PHONE_PC_WORKS]), ...PHONE_WORKS_OFFLINE];
    openModal(`<h2>${esc(T('What Still Works'))}</h2><ul class="offline-list off-works">${works.map((w) => `<li>${ic('check')}<span>${esc(T(w))}</span></li>`).join('')}</ul>
      <h3 class="set-h">${esc(T('Needs the Internet'))}</h3><ul class="offline-list">${PHONE_NEEDS_INTERNET.map((f) => `<li><b>${esc(T(f.name))}</b><span class="muted">${esc(T(f.note))}</span></li>`).join('')}</ul>
      <div class="modal-actions"><button class="btn" data-x="set">${esc(T('Internet Settings'))}</button><button class="btn primary" data-x="ok">${esc(T('OK'))}</button></div>`, (el) => {
      el.querySelector('[data-x=ok]').onclick = () => closeModal(); el.querySelector('[data-x=set]').onclick = () => { closeModal(); settings(); };
    });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && why) checkNet(true); }); // (back from Android's settings)
  return { draw, say, open, done: () => { why = ''; } };
}
