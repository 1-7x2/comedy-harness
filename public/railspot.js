// Which row of the prompt rail is lit (public/app.js updateRail), as a plain function so it can be tested.
//
// Each of your messages lights once its top passes the reading line (the upper third of the view). Messages near
// the end of a chat can never get that far: the chat stops scrolling when its end reaches the bottom of the view.
// Before, the last one simply took over at the very end, and the short ones in between were never lit (or the wrong
// one was, when a short message and a short reply were followed by another). Those messages now light one after
// another over the last stretch of scrolling (from where the one before them lit, or half a view before the end),
// in order, the last one at the very end, so every row can be reached by scrolling.
//
//   tops: each row's top inside the scrolled chat, in order (null for a row whose message isn't drawn)
//   scrollTop, view (the chat's height), max (scrollHeight - view); line: where the reading line is (0.33 of view)
// Returns the index (into tops) of the lit row.
export function railSpot(tops = [], { scrollTop = 0, view = 0, max = 0, line = 0.33 } = {}) {
  const list = tops.map((t, i) => ({ t, i })).filter((x) => Number.isFinite(x.t));
  if (!list.length) return 0;
  const end = Math.max(0, max);
  const lights = list.map((x) => x.t - view * line); // the scroll position at which each one lights
  const k = lights.findIndex((a) => a > end - 2);
  if (k >= 0) {
    const n = lights.length - k;
    const start = Math.min(end, Math.max(k > 0 ? lights[k - 1] : -Infinity, end - view * 0.5));
    for (let j = 0; j < n; j++) lights[k + j] = start + ((end - start) * (j + 1)) / n;
  }
  let lit = 0;
  for (let j = 0; j < lights.length; j++) if (lights[j] <= scrollTop + 2) lit = j;
  return list[lit].i;
}
