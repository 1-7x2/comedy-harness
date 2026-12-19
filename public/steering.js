// Messages sent while the AI is working (roadmap step 5), for the page (public/app.js) and the CLI:
//   steer  — read at the next safe point inside the running turn (after the tool calls of the current step, or before
//            the turn would end), so the next step already follows it; no Stop needed.
//   message — plain Enter while a job runs (joinsJob): read at the same safe point. It may ask for something new, so the
//            note says to put it on the task list, and the turn loop asks once when the list was left as it was.
//   queue  — waits until the turn is over, then is sent as the next message (a reply without steps, a "/" command, or
//            the setting that says so: settings.midJobSend 'done').
//   inject — context only: joins the running turn at its next step, or, when nothing runs, the next message the user
//            sends, without starting a turn of its own.
export const DELIVERY_MODES = ['steer', 'queue', 'inject'];

const textOf = (x) => String(typeof x === 'string' ? x : x?.text || '').trim();
const kindOf = (x) => (typeof x !== 'string' && ['inject', 'message'].includes(x?.kind) ? x.kind : 'steer');
// Does what is typed now go to the running job (after the step it is on), or wait until the reply is done?
export const joinsJob = ({ text = '', mode = '', tools = true, when = 'step' } = {}) => when !== 'done' && tools && !!mode && mode !== 'chat' && !!String(text).trim() && !/^\s*[/!]/.test(text);

// The note the model reads at that point. items: strings (steer) or { kind, text }.
export function steerNote(items = []) {
  const steer = items.filter((x) => kindOf(x) === 'steer').map(textOf).filter(Boolean);
  const said = items.filter((x) => kindOf(x) === 'message').map(textOf).filter(Boolean);
  const inject = items.filter((x) => kindOf(x) === 'inject').map(textOf).filter(Boolean);
  return [
    said.length ? `[New message from the user, sent while you worked. Act on it in this same turn. Something new to do: add it to your task list with todo_write (send the full list, keep the steps that are there; a step that is no longer needed can be taken off or skipped), finish the step you are on, then do it. A correction: follow it from your next step on. A question: answer it in a line or two, then go on with the job]:\n${said.join('\n\n')}` : '',
    steer.length ? `[Mid-turn steering from the user: follow this from your next step on]:\n${steer.join('\n\n')}` : '',
    inject.length ? `[More context from the user (no change of plan asked; use it where it helps)]:\n${inject.join('\n\n')}` : '',
  ].filter(Boolean).join('\n\n');
}
// Whether any of them changes course (a steer, a message), not only adds context.
export const hasSteer = (items = []) => items.some((x) => kindOf(x) !== 'inject' && textOf(x));
// What the user asked for while the turn worked (context left out), for the pinned task and the turn loop's check.
export const askedMeanwhile = (items = []) => items.filter((x) => kindOf(x) !== 'inject').map(textOf).filter(Boolean);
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
