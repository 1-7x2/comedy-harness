// Whose turn is it? Many windows ask the server for something before they are drawn. When one of them is slow and you open
// another one meanwhile, the slow one must not cover it when its answer finally comes.
//   const still = windowTurn(); const r = await api(…); if (!still()) return; openModal(…)
// Your clicks and keys are counted, not the windows: a window that draws itself again without you (its list changed) is not
// newer than the one you just asked for, so it can't take its turn away. openModal in public/app.js takes a turn too, so a
// window that needs no answer counts as well.
let acts = 0; let latest = 0;
for (const what of ['click', 'keydown']) globalThis.addEventListener?.(what, () => { acts++; }, true);

export function windowTurn() {
  const mine = acts; latest = Math.max(latest, mine);
  return () => mine >= latest;
}
