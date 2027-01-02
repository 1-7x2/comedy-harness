// A time limit that can stand still: while the user is asked something for the AI's code (lib/codecalls.js), that isn't the code's own time.
export function pausable(ms, end) {
  let left = ms; let since = 0; let timer = null; let held = 0; let over = false; const go = () => { since = Date.now(); timer = setTimeout(end, left); }; go();
  return { hold() { if (!over && held++ === 0) { clearTimeout(timer); left = Math.max(1, left - (Date.now() - since)); } }, go() { if (!over && held > 0 && --held === 0) go(); }, stop() { over = true; clearTimeout(timer); } };
}
