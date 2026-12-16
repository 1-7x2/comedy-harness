// Quick Entry (electron/desktop.js): Enter hands the text to the main window, which starts a chat with it.
import { setLanguage, t } from '/i18n.js';

const box = document.getElementById('q-text');
const desk = window.comedyDesktop;
// In the app's language (the same packs as the main window; setLanguage translates the page's text).
// Looked up again every time it opens: the language may have been changed since.
let shown = 'en';
async function language() {
  try {
    const s = await (await fetch('/api/settings', { headers: { 'x-comedy': '1' } })).json();
    const want = s.language || 'en';
    if (want !== shown) { shown = want; await setLanguage(want); box.placeholder = t('Ask anything…'); }
  } catch { /* as it is */ }
}
language();
box.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); box.value = ''; desk?.quickClose(); }
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const text = box.value.trim(); if (!text) return; box.value = ''; desk?.quickSubmit(text); }
});
desk?.onQuickOpen?.(() => { language(); box.focus(); box.select(); });
addEventListener('focus', () => box.focus());
box.focus();
