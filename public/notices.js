// The messages in the corner. One stays while the mouse (or the keyboard) is on it, has an x to close it, and an error
// can be copied. The last 20 are kept while the app is open (Settings → General → Recent messages…), so one that went
// away too soon can be read again.
export const KEPT = 20;
export function createNotices({ box, esc, T, ic, copy }) {
  const kept = []; // newest first: { text, bad, at }
  const keep = (text, bad) => { kept.unshift({ text: String(text ?? ''), bad: !!bad, at: Date.now() }); kept.length = Math.min(kept.length, KEPT); };
  // Leaves after ms, but never while somebody is on it: then the time starts again.
  function stay(t, ms) {
    let timer = 0; const start = () => { clearTimeout(timer); timer = setTimeout(() => t.remove(), ms); }; const hold = () => clearTimeout(timer);
    t.onpointerenter = hold; t.onpointerleave = start; t.onfocusin = hold; t.onfocusout = start;
    start();
    return () => { clearTimeout(timer); t.remove(); };
  }
  function toast(text, bad = false) {
    keep(text, bad);
    const t = document.createElement('div');
    t.className = `toast${bad ? ' bad' : ''}`; t.setAttribute('role', bad ? 'alert' : 'status');
    t.innerHTML = `<span class="toast-text"></span><span class="toast-acts">${bad ? `<button type="button" data-t="copy" title="${esc(T('Copy'))}" aria-label="${esc(T('Copy'))}">${ic('copy')}</button>` : ''}<button type="button" data-t="close" title="${esc(T('Close'))}" aria-label="${esc(T('Close'))}">${ic('x')}</button></span>`;
    t.firstChild.textContent = text;
    // Long ones (a step to take afterwards) stay long enough to read: about 60 ms a character, up to 12 s.
    const gone = stay(t, Math.min(12000, Math.max(bad ? 6000 : 3200, String(text).length * 60)));
    t.querySelector('[data-t=close]').onclick = gone;
    const c = t.querySelector('[data-t=copy]'); if (c) c.onclick = async () => { if (await copy(t.firstChild.textContent)) c.innerHTML = ic('check'); };
    box().append(t);
    return t;
  }
  // Something small was deleted: a bar that can bring it back for 8 seconds (longer while the mouse is on it).
  function undoToast(text, undo) {
    keep(text, false);
    const t = document.createElement('div');
    t.className = 'toast undo'; t.setAttribute('role', 'status');
    t.innerHTML = `<span class="notranslate">${esc(text)}</span><button type="button">${esc(T('Undo'))}</button>`;
    const gone = stay(t, 8000);
    t.querySelector('button').onclick = async () => { gone(); try { await undo(); } catch (e) { toast(e.message, true); } };
    box().append(t);
  }
  return { toast, undoToast, recent: () => kept.map((x) => ({ ...x })) };
}
// The list in Settings. time(at): the clock in the app's language.
export const recentHtml = (list, { esc, T, time }) => (list.length
  ? `<div class="notice-list">${list.map((x) => `<div class="notice-row${x.bad ? ' bad' : ''}"><span class="notice-at notranslate">${esc(time(x.at))}</span><span class="notice-text">${esc(x.text)}</span></div>`).join('')}</div>`
  : `<p class="muted">${esc(T('No messages yet.'))}</p>`);
