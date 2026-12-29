// The row of buttons under the message box. The box can be narrow (an open side panel, a small or tall window) and its
// words are longer in some languages, so what can wait gives up its words, one after the other, until Send and Stop are
// inside the box again: first the game's (its icon stays), then the effort, then the model's name gets shorter, then the
// permission's words, and at the very end the game's button. The tooltips still say all of it. The steps are data-fit
// on the box (public/style.css).
export const LAST_STEP = 4;
export const SHORTEST_NAME = { 2: 64, 3: 40 }; // CSS px of the model's name that a step has to leave

export function fitRow(row, box, name) {
  if (!row?.lastElementChild) return 0;
  const inside = () => row.lastElementChild.getBoundingClientRect().right <= row.getBoundingClientRect().right + 0.05;
  const readable = (step) => !(step in SHORTEST_NAME) || name.clientWidth >= Math.min(name.scrollWidth - 1, SHORTEST_NAME[step]);
  let step = 0; box.dataset.fit = '0'; // (in the first two steps the name is never cut, so a row without room sticks out)
  while (step < LAST_STEP && !(inside() && readable(step))) box.dataset.fit = String(++step);
  return step;
}

// Again whenever the box gets wider or narrower (then onWidth too), and whenever a word in the row changes (another
// model, the game's button, another language), before the page is drawn.
export function keepFitting(row, box, name, onWidth = () => {}) {
  const fit = () => fitRow(row, box, name); let width = row.clientWidth;
  new ResizeObserver(() => { fit(); if (row.clientWidth !== width) { width = row.clientWidth; requestAnimationFrame(onWidth); } }).observe(row); // (what else changes its size waits for the next frame: the browser reports a loop otherwise)
  new MutationObserver((list) => { if (list.some((m) => !(m.target.closest ? m.target : m.target.parentElement)?.closest('.menu'))) fit(); })
    .observe(row, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
  fit();
}
