// The easy ways a phone has for what a PC does with keys, a mouse and folders (Comedy Chat, the Android app). On a PC nothing here
// does anything. What Android itself does is behind window.comedyPhone (android/web/page.js, engine.js).
//   a file the AI made   Open, Save As… and Share… on its card, instead of its folder
//   the chat's name      tap it: Find in This Chat (Ctrl+F), Share…, Rename…
//   ⋮ beside a chat      its menu (right-click)
//   editing a message    a line above the box says so, with an × (Esc)
//   the round button     while the AI writes: Stop, and the arrow once you typed something (Enter, Ctrl+Enter)
//   the camera           beside the +, instead of dragging a picture in
//   Share, in any app    puts a text, a link, pictures or files into the message box
//   swipe                to the right opens the sidebar, to the left closes it
//   another app          an answer goes on there, and a notification says when it is done
//   Update               the app gets its new version itself, and Android asks whether to install it
import { onPhone } from './phone.js';
import { t as T } from './i18n.js';

const $ = (q, e = document) => e.querySelector(q);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ic = (n) => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const nameOf = (p) => String(p || '').split(/[\\/]/).pop();

// ---------------------------------------------------------------- a file the AI made
// The buttons of its card. big: the card of an Office file, whose first button opens it; a picture or a sound is opened on the card itself.
export function phoneFileButtons(p, { big = false } = {}) {
  const b = (how, label, icon, cls) => `<button class="${cls}" type="button" data-phone-file="${how}" data-path="${esc(p)}">${big ? '' : ic(icon)}<span>${esc(T(label))}</span></button>`;
  return big ? `<div class="made-acts">${b('open', 'Open', '', 'btn small primary')}${b('save', 'Save As…', '', 'btn small')}${b('share', 'Share…', '', 'btn small')}</div>` : `${b('save', 'Save As…', 'download', 'pf-reveal')}${b('share', 'Share…', 'external', 'pf-reveal')}`;
}
const said = (toast, r, name) => { if (r?.failed) toast(T('The file isn’t there anymore.'), true); else if (r?.done === false) toast(T('No app on this phone opens {0}', name), true); else if (r?.saved) toast(T('Saved {0}', r.name || name)); };

// ---------------------------------------------------------------- once, when the page starts
export function setUpPhoneWays(o) {
  const { state, toast, updateComposer, topbarItems, openFind, popAt, stopEditing, addFiles, newChat, openChat, plainReply, shownTitle, viewerActs } = o;
  if (!onPhone()) return; const phone = window.comedyPhone;
  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-phone-file]'); if (!b) return; e.preventDefault(); e.stopPropagation(); if (b.disabled) return;
    b.disabled = true; try { const name = nameOf(b.dataset.path); said(toast, await phone.file(b.dataset.path, name, b.dataset.phoneFile), name); } finally { b.disabled = false; }
  }, true);
  viewerActs.share = async (src, name) => { const type = /^data:([^;,]+)/.exec(src)?.[1] || ''; const ends = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' }; const end = Object.hasOwn(ends, type) ? ends[type] : 'png'; const file = /\.\w{3,4}$/.test(name) ? nameOf(name) : `${nameOf(name) || 'picture'}.${end}`; said(toast, await phone.share({ url: src, name: file }), file); };

  // The app is open: Android stops watching the start (MainActivity.java), and gets the words for the day it doesn't get here.
  o.ready.then(() => phone.up?.({ say: T('Comedy Chat doesn’t start. Starting it again usually helps, and your chats are safe.'), again: T('Start Again'), wait: T('Wait') }));
  // Which language the app is in, now and when that changes: what Android writes in here is in it, too (speak in MainActivity.java).
  let told = ''; const tongue = () => { const now = document.documentElement.lang || 'en'; if (now !== told) { told = now; phone.language?.(now); } }; o.ready.then(() => { tongue(); new MutationObserver(tongue).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] }); });

  // The chat's name: what can be done with the chat, one tap away. (A long press has the same without the first two.)
  const title = $('#chat-title'); title.dataset.pop = ''; const menuOf = () => { const s = state.current; const items = topbarItems(); return items.length ? [{ label: T('Find in This Chat'), run: openFind }, { label: T('Share…'), run: () => shareChat(s) }, { sep: true }, ...items] : []; };
  const shareChat = async (s) => { if (!s) return; const text = s.messages.filter((m) => ['user', 'assistant'].includes(m.role) && m.content && !m.hidden).map((m) => `${m.role === 'user' ? T('You') : 'AI'}:\n${plainReply(m)}`).join('\n\n'); said(toast, await phone.share({ text: `${shownTitle(s.title)}\n\n${text}` }), ''); };
  title.onclick = () => { const items = menuOf(); if (!items.length) return; const r = title.getBoundingClientRect(); popAt(r.left, r.bottom + 4, items, (it) => it.run()); };
  const chev = () => title.classList.toggle('has-menu', !!state.current?.messages.length); for (const el of [title, $('#messages')]) new MutationObserver(chev).observe(el, { childList: true }); chev();
  // ⋮ beside a chat in the list
  $('#sidebar').addEventListener('click', (e) => { const b = e.target.closest('.s-more'); if (!b) return; e.preventDefault(); e.stopPropagation(); const r = b.getBoundingClientRect(); b.closest('.session-item')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.right, clientY: r.bottom })); }, true); // (the same menu as a long press)

  // Editing a message: said above the box, and stopped with its × or with Android's Back
  const line = document.createElement('div'); line.id = 'editing-line'; line.innerHTML = `<span>${esc(T('Editing a message: what comes after it is replaced'))}</span><button class="icon-btn" type="button" title="${esc(T('Stop Editing'))}" aria-label="${esc(T('Stop Editing'))}">${ic('x')}</button>`; line.querySelector('button').onclick = stopEditing; $('#composer-wrap .composer').before(line);

  // While the AI writes, the round button stops it; as soon as something is typed, it sends that (Enter is a new line on a phone)
  $('#input').addEventListener('input', () => { if (state.running.size) updateComposer(); });

  // The camera
  const cam = document.createElement('button'); cam.className = 'round-btn'; cam.id = 'camera-btn'; cam.type = 'button'; cam.title = T('Take a Photo'); cam.setAttribute('aria-label', T('Take a Photo')); cam.innerHTML = ic('camera'); $('#attach-btn').parentElement.after(cam);
  const shot = document.createElement('input'); shot.type = 'file'; shot.accept = 'image/*'; shot.setAttribute('capture', 'environment'); shot.hidden = true; shot.id = 'camera-input'; shot.onchange = () => { addFiles([...shot.files]); shot.value = ''; }; cam.after(shot); cam.onclick = () => shot.click();

  // Share, from another app: into the message box, in a new chat when this one has begun
  window.__comedyShared = async (text, files = []) => {
    await o.ready; window.__comedyBack?.(); // (the app may just be starting: its first chat would clear the box again)
    if (state.current?.messages.length) await newChat(); const box = $('#input');
    if (text) { box.value = `${box.value.trim() ? `${box.value.trimEnd()}\n` : ''}${text}`; box.dispatchEvent(new Event('input', { bubbles: true })); } const got = []; // (the bytes come from the server’s frame, whose Blob is another class than the page’s)
    for (const f of files) { const b = await phone.taken(f); if (b?.size !== undefined) got.push(new File([b], f.name, { type: f.type || b.type })); } if (got.length) await addFiles(got); box.focus();
  };
  window.__comedyOpenChat = async (id) => { await o.ready; if (state.current?.id !== id) openChat(id); }; // (a notification was tapped)

  // An answer goes on while you are in another app (Work.java). Android is told each time one begins or ends.
  const running = state.running; const tell = () => { const ids = [...running.keys()]; const s = ids.length ? (state.current?.id === ids[0] ? state.current : (state.sessions || []).find((x) => x.id === ids[0])) : null; phone.working(ids.length > 0, { title: s ? shownTitle(s.title) : 'Comedy Chat', text: T('The AI is still working'), chat: ids[0] || '' }); };
  for (const what of ['set', 'delete', 'clear']) { const own = running[what].bind(running); running[what] = (...a) => { const n = running.size; const r = own(...a); if ((n > 0) !== (running.size > 0)) tell(); return r; }; }

  // The menus of "/" and "@": as high as there is room above the box, also with the keyboard open
  const menu = $('#slash-menu'); new MutationObserver(() => { if (!menu.classList.contains('hidden')) menu.style.maxHeight = `${Math.max(96, Math.min(320, Math.floor($('#composer-wrap').getBoundingClientRect().top - $('#topbar').getBoundingClientRect().bottom - 8)))}px`; }).observe(menu, { attributes: true, attributeFilter: ['class'] });
  swipes($('#main'), $('#sidebar'));
}
// ---------------------------------------------------------------- a newer version (lib/phoneupdate.js)
// The app downloads it (the bar above the message box shows how far it is) and hands it to Android, which asks and installs it. One that is
// here already is not downloaded again. Only when that doesn't work, the browser gets it, as it always did until 2027-01-01: its tab kept the
// address, and asked to download the file again whenever it was opened.
const inFront = () => (document.visibilityState === 'visible' ? null : new Promise((ok) => { const look = () => { if (document.visibilityState !== 'visible') return; document.removeEventListener('visibilitychange', look); ok(); }; document.addEventListener('visibilitychange', look); }));
export async function getNewVersion(st, version, { ask, api, toast, openOutside, button, poke, busy }) {
  const phone = window.comedyPhone; const text = st.ready ? T('The new version is downloaded already. After asking you, Android installs it over this one. Your chats stay.') : T('Comedy Chat gets the new version from GitHub. After asking you, Android installs it over this one. The first time, it also asks whether Comedy Chat may install apps. Your chats stay.');
  if (!await ask(T('Update to {0}?', version), text, st.ready ? T('Install') : T('Download'), T('Not Now'))) return; const was = button.title; button.disabled = true; button.title = T('Downloading {0}…', version);
  try {
    if (!busy()) phone.working(true, { title: `Comedy Chat ${version}`, text: T('Downloading') }); // (it goes on while you are in another app)
    const going = api('/api/self-update/confirm', { method: 'POST', body: JSON.stringify({ confirm: true }) }); setTimeout(poke, 200); const r = await going; if (!r?.file) throw new Error(r?.error || 'no file');
    await inFront(); // (Android shows its question only over the app you are in)
    const given = await phone.file(r.file, r.name, 'open'); if (!given?.done) throw new Error(given?.why || 'nobody installs it');
  } catch (e) { console.error(`The new version: ${e.message}`); toast(T('Comedy Chat couldn’t download it. Your browser tries it now.')); openOutside(st.url); } finally { button.disabled = false; button.title = was; if (!busy()) phone.working(false, {}); }
}
export const shareText = async (text, toast) => said(toast, await window.comedyPhone.share({ text }), '');
export const phoneNotify = ({ title, body, chat }) => window.comedyPhone.tell({ name: T('Finished Answers'), title, text: String(body || '').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 300), chat: chat || '' });

// To the right anywhere in the chat: the sidebar; to the left on it: closed. Not where a finger does something else: in a box that
// scrolls sideways, on a slider, a board or a game, with text highlighted, in a window; and not at the very edge, which is Android's Back.
export function swipes(main, side) {
  let from = null; const busy = (t) => { for (let x = t; x && x !== document.body; x = x.parentElement) { if (x.matches('input, textarea, canvas, video, audio, iframe, [role=slider], .cb-board, .menu, #find-bar, [data-md-3d]')) return true; if (x.scrollWidth > x.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(x).overflowX)) return true; } return false; };
  const start = (e) => { from = null; if (e.touches.length !== 1 || !getSelection().isCollapsed) return; const t = e.touches[0]; const open = side.classList.contains('open'); if (!open && (t.clientX < 28 || busy(e.target))) return; from = { x: t.clientX, y: t.clientY, at: Date.now(), open }; };
  const end = (e) => { const f = from; from = null; const t = e.changedTouches[0]; if (!f || !t || !getSelection().isCollapsed) return; const dx = t.clientX - f.x; const dy = t.clientY - f.y; if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - f.at > 700) return; if (dx > 0 && !f.open) side.classList.add('open'); else if (dx < 0 && f.open) side.classList.remove('open'); };
  for (const el of [main, side]) { el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchend', end, { passive: true }); el.addEventListener('touchcancel', () => { from = null; }, { passive: true }); }
}
