// The page follows a reply while it is written, until you scroll up. Moved out of public/app.js.

export function createFollow({ $, updateRail, live }) {
  // ------------------------------------------------------------------ following the reply
  // While a reply is written the chat follows it, but only while you're at the bottom. Scrolling up (wheel, touch,
  // keys, the scrollbar, Ctrl+Home) lets go, so you can read further up while it writes; coming back to the bottom,
  // Jump to latest, or sending a message follows again. (Before, every frame snapped back to the bottom whenever you
  // were within 140 px of it, and one wheel step is only about 100 px, so you could never get away.)
  const follow = { on: true, chat: null };
  function toBottom(box = $('#messages'), force = false) {
    if (!box) return;
    if (force) follow.on = true;
    if (follow.on) box.scrollTop = box.scrollHeight;
  }
  function wireFollow() {
    const box = $('#messages'); if (!box) return;
    const letGo = () => { follow.on = false; };
    const nearEnd = () => box.scrollHeight - box.scrollTop - box.clientHeight < 40; // the reply grows a little every frame
    // Scrolling yourself lets go of the rail row you clicked (railActive): the lit row follows the scroll again.
    const own = () => { if (live.rail.pick) { live.rail.pick = ''; updateRail(); } };
    box.addEventListener('wheel', own, { passive: true });
    box.addEventListener('touchmove', own, { passive: true });
    box.addEventListener('pointerdown', (e) => { if (e.offsetX > box.clientWidth) own(); });
    document.addEventListener('keydown', (e) => { if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(e.key) && !e.target.closest?.('textarea, input, select, [contenteditable]')) own(); });
    box.addEventListener('wheel', (e) => { if (e.deltaY < 0) letGo(); else if (nearEnd()) follow.on = true; }, { passive: true });
    box.addEventListener('touchmove', letGo, { passive: true });
    box.addEventListener('pointerdown', (e) => { if (e.offsetX > box.clientWidth) letGo(); }); // grabbing the scrollbar
    document.addEventListener('keydown', (e) => { if (['PageUp', 'ArrowUp', 'Home'].includes(e.key) && !e.target.closest?.('textarea, input, select, [contenteditable]')) letGo(); });
    // Moving down to the end follows again (moving up near the end, slowly with a touchpad, must not snap back).
    let lastTop = box.scrollTop;
    box.addEventListener('scroll', () => { if (box.scrollTop > lastTop && nearEnd()) follow.on = true; lastTop = box.scrollTop; });
  }

  // ------------------------------------------------------------------ jump to the first / latest message
  // Each button shows only when you're more than about a screen away from that end of the chat.
  function updateJumpButtons() {
    const box = $('#messages'); if (!box) return;
    const far = Math.max(240, box.clientHeight * 0.6);
    const fromTop = box.scrollTop;
    const fromBottom = box.scrollHeight - box.clientHeight - box.scrollTop;
    $('#jump-first')?.classList.toggle('show', fromTop > far);
    $('#jump-latest')?.classList.toggle('show', fromBottom > far);
    updateRail();
  }

  return { follow, toBottom, updateJumpButtons, wireFollow };
}
