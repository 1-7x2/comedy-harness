// Parts of a reply quoted in the next message, moved out of public/app.js: the button at a selection, the quotes above the
// message box, and jumping back to where one came from.
import { t as T } from '/i18n.js';
import { MAX_QUOTES, cleanQuote, quoteLabel } from '/messagebox.js';
import { ownText } from '/chattitle.js';
import { onPhone } from '/phone.js';

export function createQuotes({ $, esc, follow, ic, keepDraft, state, toast }) {
  // ---- quotes ("Ask About This", public/messagebox.js): select text in a message and press the button that comes up,
  // or press Quote under a message. The quote waits above the box as a chip, goes with your next message (shown above
  // it, like a reply: click it to see where it came from), and the AI reads it right before your words.
  function renderQuotes() {
    const box = $('#quotes'); if (!box) return;
    box.innerHTML = (state.quotes || []).map((q, i) => `<div class="quote-chip">${ic('reply')}<span class="qc-text notranslate" title="${esc(q.text)}" data-keep="title">${esc(quoteLabel(q))}</span><button class="icon-btn" data-quote-x="${i}" title="Remove">${ic('x')}</button></div>`).join('');
  }
  function addQuote(q) {
    if (!state.current || !String(q?.text || '').trim()) return;
    state.quotes = [...(state.quotes || []).filter((x) => x.text !== q.text), q].slice(-MAX_QUOTES);
    renderQuotes(); keepDraft();
    const input = $('#input'); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  }
  // The plain text of a whole message, for Quote under it.
  const messageQuoteText = (m) => (m.role === 'user' ? ownText(m) : String(m.content || '')).trim();
  // The button over a selection: only for text inside one message's words (your bubble or an answer's text).
  const selBtn = { el: null, q: null };
  function hideSelQuote() { selBtn.el?.remove(); selBtn.el = null; selBtn.q = null; }
  function selectionQuote() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    const host = (n) => (n?.nodeType === 1 ? n : n?.parentElement)?.closest?.('.msg.user .bubble, .msg.assistant .md.body');
    const a = host(r.startContainer); const b = host(r.endContainer);
    if (!a || a !== b) return null;
    const msgEl = a.closest('.msg'); const id = msgEl?.id?.replace(/^m-/, '');
    const text = cleanQuote(sel.toString());
    if (!id || !text) return null;
    return { q: { text, msg: id, role: msgEl.classList.contains('user') ? 'user' : 'assistant' }, rect: r.getBoundingClientRect() };
  }
  function showSelQuote() {
    if (onPhone()) return; // (it is in Android's own bar there, below)
    const got = selectionQuote();
    if (!got) { hideSelQuote(); return; }
    if (!selBtn.el) {
      selBtn.el = document.createElement('button');
      selBtn.el.type = 'button'; selBtn.el.className = 'sel-quote';
      selBtn.el.innerHTML = `${ic('reply')}<span>${esc(T('Ask About This'))}</span>`;
      selBtn.el.addEventListener('mousedown', (e) => e.preventDefault()); // the selection stays while the button is pressed
      selBtn.el.addEventListener('click', () => { const q = selBtn.q; hideSelQuote(); getSelection()?.removeAllRanges(); addQuote(q); });
      document.body.append(selBtn.el);
    }
    selBtn.q = got.q;
    const w = selBtn.el.offsetWidth || 140; const h = selBtn.el.offsetHeight || 34;
    const x = Math.max(8, Math.min(innerWidth - w - 8, got.rect.left));
    const below = got.rect.bottom + 8 + h < innerHeight - 8;
    selBtn.el.style.left = `${Math.round(x)}px`;
    selBtn.el.style.top = `${Math.round(below ? got.rect.bottom + 8 : Math.max(8, got.rect.top - h - 8))}px`;
  }

  // On a phone Android shows a bar of its own at highlighted text (Copy, Share…), in the same place as this button: so "Ask
  // About This" is in that bar (MainActivity.java). It asks what the button is called, '' when there is nothing to quote;
  // with press it is pressed.
  if (onPhone()) window.__comedyQuote = (press) => {
    const got = selectionQuote(); if (!got) return ''; if (press) { getSelection()?.removeAllRanges(); addQuote(got.q); } return T('Ask About This');
  };

  // A quote above a sent message: back to where it came from, the quoted words lit for a moment.
  let flashTimer = 0; let flashEl = null;
  function goToQuote(msgId, i) {
    const m = state.current?.messages.find((x) => x.id === msgId); const q = m?.quotes?.[i]; if (!q) return;
    const el = q.msg && document.getElementById(`m-${q.msg}`);
    if (!el) { toast(T('That message isn’t in this chat anymore.')); return; }
    follow.on = false;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    clearTimeout(flashTimer);
    if (flashEl) { flashEl.classList.remove('flash'); flashEl = null; }
    const range = !q.whole && findTextRange(el.querySelector('.bubble, .md.body') || el, q.text);
    if (range && window.CSS?.highlights && typeof Highlight === 'function') {
      CSS.highlights.set('quote-flash', new Highlight(range));
      flashTimer = setTimeout(() => CSS.highlights.delete('quote-flash'), 2200);
    } else { flashEl = el; el.classList.add('flash'); flashTimer = setTimeout(() => { el.classList.remove('flash'); if (flashEl === el) flashEl = null; }, 1400); }
  }
  // The first place inside root where text (whitespace ignored) shows, as a Range, or null.
  function findTextRange(root, text) {
    const want = String(text || '').replace(/\s+/g, '').replace(/…$/, '');
    if (!root || !want) return null;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = []; let flat = ''; const at = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const v = n.nodeValue; nodes.push(n);
      for (let k = 0; k < v.length; k++) if (!/\s/.test(v[k])) { flat += v[k]; at.push([nodes.length - 1, k]); }
    }
    const i = flat.indexOf(want.slice(0, 400));
    if (i < 0) return null;
    const [sn, so] = at[i]; const [en, eo] = at[Math.min(at.length - 1, i + Math.min(want.length, 400) - 1)];
    const r = document.createRange(); r.setStart(nodes[sn], so); r.setEnd(nodes[en], eo + 1);
    return r;
  }

  return { addQuote, goToQuote, hideSelQuote, messageQuoteText, renderQuotes, selBtn, showSelQuote };
}
