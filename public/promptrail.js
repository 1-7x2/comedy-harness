// The rail of prompts beside a chat (one line for each message you sent), moved out of public/app.js.
import { chapterTitle, chapterSummary } from '/turnend.js';
import { quoteLabel } from '/messagebox.js';
import { railSpot } from '/railspot.js';

export function createPromptRail({ $, $$, esc, follow, state }) {
  // One dash per message you sent, down the right edge of the chat; the one you're reading is lit. Hovering the dashes
  // opens the list of your messages beside them, and a click scrolls the chat to that message. Rows are the same
  // height open or closed, so the dashes never move when the list opens.
  const rail = { key: '', active: '', pick: '' }; // pick: the row you clicked (railActive)
  function railLabel(m) {
    const text = String(m.content || '').replace(/\s+/g, ' ').trim();
    if (text) return text.slice(0, 160);
    return [...(m.attachments || []).map((a) => a.name), ...(m.quotes || []).map((q) => `↪ ${quoteLabel(q, 60)}`)].filter(Boolean).join(', ').slice(0, 160);
  }
  // Chapters (mark_chapter, public/turnend.js) are rows of their own among your messages: a small square instead of a
  // dash, the chapter's title in the open list. Each row holds the id of the element it jumps to.
  function railItems() {
    const out = [];
    for (const m of state.current?.messages || []) {
      if (m.role === 'user' && !m.wake && document.getElementById(`m-${m.id}`)) out.push({ el: `m-${m.id}`, label: railLabel(m), ch: false });
      else if (m.role === 'assistant') for (const tc of m.toolCalls || []) if (tc.name === 'mark_chapter' && document.getElementById(`ch-${tc.id}`)) out.push({ el: `ch-${tc.id}`, label: chapterTitle(tc.args || {}), ch: true, sum: chapterSummary(tc.args || {}) });
    }
    return out;
  }
  function renderRail() {
    const nav = $('#prompt-rail'); const list = $('#pr-list'); if (!nav || !list) return;
    const items = railItems();
    const key = items.map((x) => `${x.el}\u0001${x.label}`).join('\u0002');
    if (key !== rail.key) {
      rail.key = key; rail.active = ''; rail.pick = '';
      list.innerHTML = items.map((x) => `<button class="pr-row${x.ch ? ' pr-ch' : ''}" data-pr="${esc(x.el)}"${x.sum ? ` title="${esc(x.sum)}" data-keep="title"` : ''}><span class="pr-text notranslate">${esc(x.label)}</span><i class="pr-dash"></i></button>`).join('');
    }
    nav.classList.toggle('hidden', items.length < 2); // one dash has nowhere to jump
  }
  // Where an element starts inside the scrolled chat (a chapter's divider sits inside its message).
  const topIn = (box, el) => el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  // Which row is lit. Each message lights once its top passes the upper third of the view. Messages near the end can
  // never get that far (the chat stops scrolling), and short ones used to be skipped or lit wrongly: those light one
  // after another over the last stretch of scrolling instead, so every row is reached and the last one at the very
  // end (public/railspot.js). A row you clicked stays lit until you scroll yourself.
  function railActive(box, rows) {
    const pickEl = rail.pick && document.getElementById(rail.pick);
    if (pickEl && rows.some((r) => r.dataset.pr === rail.pick)) return rail.pick;
    const tops = rows.map((r) => { const el = document.getElementById(r.dataset.pr); return el ? topIn(box, el) : null; });
    const i = railSpot(tops, { scrollTop: box.scrollTop, view: box.clientHeight, max: box.scrollHeight - box.clientHeight });
    return rows[Math.min(rows.length - 1, Math.max(0, i))].dataset.pr;
  }
  function updateRail() {
    const nav = $('#prompt-rail'); const box = $('#messages');
    if (!nav || !box || nav.classList.contains('hidden')) return;
    const rows = $$('.pr-row', nav); if (!rows.length) return;
    const active = railActive(box, rows);
    if (active !== rail.active) {
      rail.active = active;
      rows.forEach((r) => r.classList.toggle('on', r.dataset.pr === active));
    }
    // A long list scrolls inside the rail: keep the lit dash in sight, unless you're browsing the open list.
    const list = $('#pr-list'); const on = rows.find((r) => r.dataset.pr === active);
    if (on && list && list.scrollHeight > list.clientHeight && !list.matches(':hover, :focus-within')) {
      if (on.offsetTop < list.scrollTop) list.scrollTop = on.offsetTop;
      else if (on.offsetTop + on.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = on.offsetTop + on.offsetHeight - list.clientHeight;
    }
    // Narrow chats: the dashes would sit on top of your messages, so they step aside.
    const msg = $('.msg', box);
    if (msg && list) {
      const right = msg.getBoundingClientRect().right - parseFloat(getComputedStyle(msg).paddingRight || '0');
      const dash = $('.pr-dash', list);
      if (dash) nav.classList.toggle('cramped', right > dash.getBoundingClientRect().left - 10);
    }
  }
  // Same feel as the jump buttons: straight to near it, then a short glide, landing with the message near the top.
  function jumpToPrompt(id) {
    const box = $('#messages'); const el = document.getElementById(id); if (!box || !el) return;
    const target = Math.max(0, Math.min(box.scrollHeight - box.clientHeight, topIn(box, el) - 16));
    const glide = Math.min(600, box.clientHeight);
    follow.on = false;
    rail.pick = id; // lit until you scroll yourself, even when the chat can't bring it to the top
    updateRail();
    if (Math.abs(box.scrollTop - target) > glide * 2) box.scrollTo({ top: target + (target > box.scrollTop ? -glide : glide), behavior: 'instant' });
    box.scrollTo({ top: target, behavior: 'smooth' });
  }
  // Long chats: jump straight to near the target, then glide the last bit, so it's quick but you can see where you landed.
  function jumpTo(where) {
    const box = $('#messages'); if (!box) return;
    rail.pick = '';
    const target = where === 'first' ? 0 : follow.end(box);
    const glide = Math.min(600, box.clientHeight);
    follow.on = where !== 'first'; // (the latest: from here the view goes along with the reply, until you scroll)
    if (Math.abs(box.scrollTop - target) > glide * 2) box.scrollTo({ top: where === 'first' ? target + glide : target - glide, behavior: 'instant' });
    box.scrollTo({ top: target, behavior: 'smooth' });
  }

  return { jumpTo, jumpToPrompt, rail, renderRail, updateRail };
}
