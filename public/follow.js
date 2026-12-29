// The chat's place on the screen while a reply is written: it stays where you are. Moved out of public/app.js.

export function createFollow({ $, updateRail, live }) {
  // ------------------------------------------------------------------ the view stands still
  // The message you send goes to the top of the view, and the answer grows below it: nothing moves while you read. (Until
  // 2026-12-27 the page went down with every new line for as long as you were at the bottom, so the start of a long answer
  // was gone before you had read it.) You scroll when you want to. Only Jump to Latest follows the reply, because then you
  // asked for it, and the first wheel, touch or key of yours lets go again.
  //   on    the view goes down with the reply (Jump to Latest). Whoever sets it takes the pin off.
  //   pin   the message that stands at the top (its element's id), until you scroll or something else takes you elsewhere
  //   up    you went up to read something: a card that waits for you doesn't pull you away from there
  //   asked when you last sent something: what a command answers (/cost, /chess) comes into view (cameIn)
  let on = false;
  const follow = { chat: null, pin: '', up: false, asked: 0, get on() { return on; }, set on(v) { on = !!v; follow.pin = ''; if (v) follow.up = false; }, end: (box) => endOf(box) };
  // Places inside the chat, as laid out (a message that is just rising into place counts as already there)
  const y = (box, el) => (el.offsetParent === box ? el.offsetTop : el.offsetTop - box.offsetTop);
  const contentEnd = (box) => { const el = box.lastElementChild; return el ? y(box, el) + el.offsetHeight + (parseFloat(getComputedStyle(el).marginBottom) || 0) + (parseFloat(getComputedStyle(box).paddingBottom) || 0) : 0; };
  const endOf = (box) => Math.max(0, contentEnd(box) - box.clientHeight); // scrolled to the last line, without the empty room below it
  // The message near the top; of one that fills the screen the end, with half the view left for the answer.
  const startOf = (box, el) => Math.max(0, y(box, el) - 16, y(box, el) + el.offsetHeight - box.clientHeight * 0.5);
  // Room below the last message (#messages::after): as much as it takes to bring yours to the top. The answer grows into it.
  let room = 0; let sent = ''; let stood = 0;
  function keepRoom(box) {
    const el = sent && document.getElementById(sent); const want = el && box.contains(el) ? Math.max(0, Math.ceil(startOf(box, el) + box.clientHeight - contentEnd(box))) : 0;
    if (want !== room) { room = want; box.style.setProperty('--room', `${room}px`); }
  }
  // Something was drawn: with Jump to Latest the view goes along, otherwise it stays. (Your message stays at the top, too, when
  // the answer before it is still being finished above.)
  function toBottom(box = $('#messages')) {
    if (!box) return; keepRoom(box); lookForCard(box); if (on) { box.scrollTop = endOf(box); return; }
    const el = follow.pin && document.getElementById(follow.pin); if (!el || !box.contains(el)) return;
    const at = startOf(box, el); if (Math.abs(at - stood) >= 1) { stood = at; box.scrollTop = at; }
  }
  // Another chat, or this one opened anew: at its latest message.
  function openAtEnd(box = $('#messages')) { if (!box) return; follow.on = false; follow.up = false; sent = ''; card = ''; clearTimeout(late); keepRoom(box); box.scrollTop = endOf(box); }
  // Your own message: to the top. false: it isn't there (yet).
  function pinTo(id, box = $('#messages')) {
    const el = document.getElementById(id); if (!box || !el || !box.contains(el)) return false;
    follow.on = false; follow.pin = id; follow.up = false; follow.asked = 0; sent = id; card = ''; clearTimeout(late); keepRoom(box); stood = startOf(box, el); box.scrollTop = stood; return true;
  }
  // The last message of the chat, just drawn, when no model is writing. One that is new and answers a command of yours comes
  // into view: all of it, or its start when it is taller than the view. true: it did.
  let last = '';
  function cameIn(m, busy, box = $('#messages')) {
    const fresh = m && m.id !== last; last = m?.id || ''; if (!fresh || busy || m.role === 'user' || !follow.asked || performance.now() - follow.asked > 30000) return false;
    const el = document.getElementById(`m-${m.id}`); if (!box || !el || !box.contains(el)) return false;
    follow.on = false; follow.asked = 0; sent = ''; keepRoom(box); box.scrollTop = Math.min(Math.max(0, y(box, el) - 16), endOf(box)); return true;
  }
  // The AI waits for you (an OK, a question): its card comes into view, or nobody would see that it waits. Once, when
  // the text above it is typed out (ready), so every drawing looks (toBottom). Scrolling yourself ends that.
  let card = ''; let late = 0; let ready = () => true;
  function showCard(id, done = () => true, box = $('#messages')) { card = follow.up ? '' : id; ready = done; lookForCard(box); }
  function lookForCard(box, behavior = 'smooth') {
    const id = card; const el = id && box?.querySelector(`[data-tc="${CSS.escape(id)}"]`); if (!el || !ready()) return; card = '';
    const b = box.getBoundingClientRect(); const r = el.getBoundingClientRect(); if (r.top >= b.top && r.bottom <= b.bottom) return;
    follow.on = false; el.scrollIntoView({ block: r.height > b.height ? 'start' : 'nearest', behavior });
    // (a window in the background doesn't glide: then it goes straight there)
    clearTimeout(late); if (behavior === 'smooth') late = setTimeout(() => { if (!card) { card = id; lookForCard(box, 'instant'); } }, 900);
  }
  function wireFollow() {
    const box = $('#messages'); if (!box) return;
    let mine = 0; // when you last scrolled yourself: what moves right after it is your scrolling, too
    // Scrolling yourself lets go, also of the rail row you clicked (railActive): the lit row follows the scroll again.
    const own = () => { mine = performance.now(); follow.on = false; follow.asked = 0; card = ''; clearTimeout(late); if (live.rail.pick) { live.rail.pick = ''; updateRail(); } };
    box.addEventListener('wheel', own, { passive: true });
    box.addEventListener('touchmove', own, { passive: true });
    box.addEventListener('pointerdown', (e) => { if (e.offsetX > box.clientWidth) own(); }); // grabbing the scrollbar
    document.addEventListener('keydown', (e) => { if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(e.key) && !e.target?.closest?.('textarea, input, select, [contenteditable]')) own(); });
    let lastTop = box.scrollTop;
    box.addEventListener('scroll', () => {
      if (performance.now() - mine < 400) { mine = performance.now(); if (box.scrollTop < lastTop) follow.up = true; else if (endOf(box) - box.scrollTop < 40) follow.up = false; }
      lastTop = box.scrollTop;
    });
    // Another size (a phone's keyboard closes, the side pane opens): the same place again.
    new ResizeObserver(() => { if (on) toBottom(box); else if (!follow.pin || !pinTo(follow.pin, box)) keepRoom(box); }).observe(box);
  }

  // ------------------------------------------------------------------ jump to the first / latest message
  // Each button shows only when you're more than about a screen away from that end of the chat.
  function updateJumpButtons() {
    const box = $('#messages'); if (!box) return;
    const far = Math.max(240, box.clientHeight * 0.6);
    $('#jump-first')?.classList.toggle('show', box.scrollTop > far);
    $('#jump-latest')?.classList.toggle('show', endOf(box) - box.scrollTop > far);
    updateRail();
  }

  return { cameIn, follow, openAtEnd, pinTo, showCard, toBottom, updateJumpButtons, wireFollow };
}
