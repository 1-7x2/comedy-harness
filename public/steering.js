// Messages sent while the AI is working (roadmap step 5), for the page (public/app.js) and the CLI:
//   steer  — read at the next safe point inside the running turn (after the tool calls of the current step, or before
//            the turn would end), so the next step already follows it; no Stop needed.
//   queue  — waits until the turn is over, then is sent as the next message (Enter while it runs).
//   inject — context only: joins the running turn at its next step, or, when nothing runs, the next message the user
//            sends, without starting a turn of its own.
export const DELIVERY_MODES = ['steer', 'queue', 'inject'];

const textOf = (x) => String(typeof x === 'string' ? x : x?.text || '').trim();
const kindOf = (x) => (typeof x === 'string' ? 'steer' : x?.kind === 'inject' ? 'inject' : 'steer');

// The note the model reads at that point. items: strings (steer) or { kind, text }.
export function steerNote(items = []) {
  const steer = items.filter((x) => kindOf(x) === 'steer').map(textOf).filter(Boolean);
  const inject = items.filter((x) => kindOf(x) === 'inject').map(textOf).filter(Boolean);
  return [
    steer.length ? `[Mid-turn steering from the user: follow this from your next step on]:\n${steer.join('\n\n')}` : '',
    inject.length ? `[More context from the user (no change of plan asked; use it where it helps)]:\n${inject.join('\n\n')}` : '',
  ].filter(Boolean).join('\n\n');
}
// Whether any of them changes course (a steer), not only adds context.
export const hasSteer = (items = []) => items.some((x) => kindOf(x) === 'steer' && textOf(x));
// Context added while nothing ran goes in front of the next message.
export function injectedPrefix(items = []) {
  const t = items.map(textOf).filter(Boolean);
  return t.length ? `[Context the user added earlier]:\n${t.join('\n\n')}\n\n` : '';
}
// "/steer text" or "/inject text" typed in a composer or the terminal: { kind, text }, or null.
export function parseDelivery(line) {
  const m = /^\/(steer|inject)(?:\s+([\s\S]*))?$/i.exec(String(line || '').trim());
  return m ? { kind: m[1].toLowerCase(), text: String(m[2] || '').trim() } : null;
}
