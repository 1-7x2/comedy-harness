// Replies appear smoothly: the text that has come in is shown at an even pace, with the caret at its end. Moved out of
// public/app.js.
import { paintCarousels } from '/genuiview.js';

export function createTypewriter({
  $, $$, messageInner, paintLinks, paintPaths, refreshChatFind, renderLiveHint, renderMessages, renderRail,
  restoreSelection, saveSelection, state, syncLine, toBottom, typed, typedThink, updateJumpButtons, waitsForUser = () => false,
}) {
  const typingOwner = new Map(); // assistant message -> its session
  let typeFrame = 0;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  // While a reply is typed, a last line that is only the start of some Markdown is held back until it is whole: a closing
  // fence that is one or two backticks so far (one more code line), "2" before its ". " (a new paragraph, then a list
  // item), a lone "-" or "=" (turns the line above into a heading for a moment), and trailing blank lines (an empty
  // code line). Drawn early, each made the reply grow and shrink again.
  // So is a picture that is still being named ("![a frog](web:fro" is not shown as text on its way to being a picture), and
  // an HTML tag that is still being written ("<span style="col"), but not in a code block.
  const inFence = (text) => (text.match(/^[ \t]*(?:`{3,}|~{3,})/gm) || []).length % 2 === 1;

  function startTyping(s, m) {
    if (reduceMotion.matches || m.role !== 'assistant' || !m.streaming) return false;
    if (!typed.has(m)) typed.set(m, 0);
    if (!typedThink.has(m)) typedThink.set(m, 0);
    typingOwner.set(m, s);
    if (!typeFrame) typeFrame = requestAnimationFrame(typeTick);
    return true;
  }
  function typeTick(now) {
    typeFrame = 0;
    const box = $('#messages');
    const dt = Math.max(0, Math.min(64, now - (typeTick.last || now))) || 16;
    typeTick.last = now;
    for (const [m, s] of typingOwner) {
      // The thinking text is written out first, then the reply, each with the same pacing.
      const thinkTotal = (m.reasoning || '').length;
      const thinkAt = typedThink.get(m) ?? thinkTotal;
      const thinkLeft = thinkTotal - thinkAt;
      const total = (m.content || '').length;
      const at = typed.get(m) ?? total;
      const backlog = total - at;
      if (backlog <= 0 && thinkLeft <= 0 && !m.streaming) { typed.delete(m); typedThink.delete(m); typingOwner.delete(m); updateMessageEl(s, m); continue; }
      if (backlog <= 0 && thinkLeft <= 0) continue;
      // A card waits for the user's yes: everything above it is there at once. Written out at its pace, it pushed the card down for a
      // second, and "Allow Once" wasn't under the mouse any more.
      if (waitsForUser(s, m)) { typedThink.set(m, thinkTotal); typed.set(m, total); updateMessageEl(s, m); continue; }
      // About 90 characters a second at rest, speeding up smoothly so it never lags far behind the model.
      if (thinkLeft > 0) typedThink.set(m, Math.min(thinkTotal, thinkAt + Math.max(0.09, thinkLeft / (m.streaming && !total ? 900 : 250)) * dt));
      else if (backlog > 0) typed.set(m, Math.min(total, at + Math.max(0.09, backlog / (m.streaming ? 900 : 350)) * dt));
      updateMessageEl(s, m);
    }
    toBottom(box);
    updateJumpButtons(); // the reply grows while you may be reading further up
    if (typingOwner.size) typeFrame = requestAnimationFrame(typeTick);
    else typeTick.last = 0;
  }

  let rafPending = new Map();
  let rafQueued = false;
  function scheduleUpdate(s, m) {
    if (m.detached) return;
    if (m.role === 'assistant' && (m.streaming || typingOwner.has(m)) && startTyping(s, m) && !(m.toolCalls || []).length && !m.error) {
      // Text changes (the thinking and the reply) are drawn by the typewriter.
      return;
    }
    if (state.current?.id !== s.id) return;
    rafPending.set(m, s);
    if (rafQueued) return;
    rafQueued = true;
    requestAnimationFrame(() => {
      rafQueued = false;
      const box = $('#messages');
      const list = rafPending; rafPending = new Map();
      let hadChapter = false;
      for (const [msg, s] of list) {
        if (state.current?.id !== s.id) continue;
        updateMessageEl(s, msg);
        if ((msg.toolCalls || []).some((t) => t.name === 'mark_chapter')) hadChapter = true;
      }
      if (state.current) syncLine(state.current);
      toBottom(box);
      if (hadChapter) renderRail(); // a new chapter's row
      updateJumpButtons();
      refreshChatFind();
    });
  }

  function updateMessageEl(s, m) {
    if (state.current?.id !== s.id) return;
    const el = document.getElementById(`m-${m.id}`);
    if (!el) { renderMessages(); return; }
    const openDetails = $$('details', el).map((d) => d.open);
    const thinkBody = $('.tl-list', el) || $('.think-body', el);
    const thinkScroll = thinkBody?.scrollTop;
    const thinkPinned = thinkBody ? thinkBody.scrollHeight - thinkBody.scrollTop - thinkBody.clientHeight < 24 : false;
    const picked = saveSelection(el);
    // Pictures and interactive parts that did not change keep their own elements: drawn anew many times a second they
    // would flicker, and lose what is being typed or moved in them.
    const parts = new Map($$('[data-nk]', el).map((x) => [x.dataset.nk, x]));
    const active = parts.size && el.contains(document.activeElement) ? document.activeElement : null;
    el.innerHTML = messageInner(s, m);
    if (parts.size) {
      const track = new Map([...parts.values()].flatMap((x) => $$('.gu-track', x)).map((t) => [t, t.scrollLeft])); // (a carousel taken out of the page forgets where it was)
      for (const x of $$('[data-nk]', el)) { const was = parts.get(x.dataset.nk); if (was && !x.parentElement?.closest('[data-nk]')) x.replaceWith(was); }
      for (const [t, left] of track) if (left && t.isConnected) t.scrollLeft = left;
      if (active?.isConnected && active !== document.activeElement) active.focus({ preventScroll: true });
    }
    paintCarousels(el);
    $$('details', el).forEach((d, i) => { if (openDetails[i] && !d.matches('.think, .tl')) d.open = true; });
    const tb = $('.tl-list', el) || $('.think-body', el);
    if (tb && thinkPinned && tb.closest('.tl.live')) tb.scrollTop = tb.scrollHeight; // follow the thinking as it is written
    else if (tb && thinkScroll) tb.scrollTop = thinkScroll;
    placeCaret(el);
    restoreSelection(el, picked);
    paintLinks(el); paintPaths(el);
    renderLiveHint(s);
  }

  // The caret goes right after the last character written, inside whatever block it is in (paragraph, list, code).
  function placeCaret(el) {
    const body = $('.md.body.typing-live', el) || $('.tl .typing-live', el);
    if (!body) return;
    // After a picture or an interactive part the caret stands on its own line: inside, it would stay there when the part
    // is kept from one redraw to the next.
    if (body.lastElementChild?.matches('[data-nk], .gu')) { const c = document.createElement('span'); c.className = 'tw-caret'; body.append(c); return; }
    // (not inside math's hidden copy for screen readers, a diagram, or the code block's header)
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() && !n.parentElement?.closest('.code-head, .katex-mathml, .diagram, svg, [data-nk], .gu') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
    let last = null;
    while (walker.nextNode()) last = walker.currentNode;
    const caret = document.createElement('span');
    caret.className = 'tw-caret';
    if (last) last.parentNode.insertBefore(caret, last.nextSibling); else body.append(caret);
  }

  return { inFence, placeCaret, scheduleUpdate, updateMessageEl };
}
