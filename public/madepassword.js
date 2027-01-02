// The card of make_password (lib/tools/small.js): dots until you press Show, and Copy. The chat only knows its number; the password itself is
// asked for at that moment and stands nowhere but on the screen. It is gone with the app, and then the card says so.
import { t as T } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAMES = { password: 'Password', passphrase: 'Passphrase', pin: 'PIN' }; const open = new Map(); // (what is shown now: id -> password, for when the chat is drawn again)
export function passwordCard(st, icon) {
  const id = esc(st.id); const shown = open.get(st.id); const dots = '•'.repeat(Math.min(24, st.type === 'passphrase' ? 24 : Number(st.length) || 20));
  return `<div class="studio password" data-pw="${id}"><div class="studio-head">${icon}<span>${esc(T(NAMES[st.type] || 'Password'))}</span><span class="studio-sub">${esc(T('only you see it'))}</span></div>
    <div class="studio-body"><div class="pw-row"><code class="pw notranslate">${shown ? esc(shown) : dots}</code><button class="btn small" data-pw-act="show">${esc(T(shown ? 'Hide' : 'Show'))}</button><button class="btn small" data-pw-act="copy">${esc(T('Copy'))}</button></div>
    <div class="pw-note">${esc(T('Save it now, in a password manager for example. Comedy Harness doesn’t keep it, and the AI doesn’t know it.'))}</div></div></div>`;
}
// A click on one of its two buttons. ask(id) -> the password, or '' once it is gone; copy(text) -> whether it worked.
export async function passwordClick(target, { ask, copy, toast }) {
  const b = target.closest?.('[data-pw-act]'); if (!b) return false; const card = b.closest('[data-pw]'); const id = card.dataset.pw; const code = card.querySelector('.pw');
  if (b.dataset.pwAct === 'show' && open.has(id)) { open.delete(id); code.textContent = '•'.repeat(Math.min(24, code.textContent.length)); b.textContent = T('Show'); return true; }
  const value = open.get(id) || await ask(id); if (!value) { toast(T('This password isn’t here anymore. Ask for a new one.'), true); return true; }
  if (b.dataset.pwAct === 'copy') { const ok = await copy(value); toast(T(ok ? 'Copied' : 'Couldn’t copy'), !ok); } else { open.set(id, value); code.textContent = value; b.textContent = T('Hide'); }
  return true;
}
