// "Are you sure?" before a toggle or a checkbox changes. One question for all of them, in the app, the setup and the
// uninstaller: a page only has to import this file. It doesn't name what is changed, so a new toggle needs nothing.
//
// Not asked: ticks that pick things out of a list (chats, notes, files, days), since they change nothing by themselves
// and there can be a hundred of them; and hidden text in a message, which is a checkbox only on the inside.
//
// Only a click or a key of the user is asked about. A script's own .click() goes through, and that is also how a "Yes"
// is carried out: the box then changes as it always did, with the events everybody listens to.
import { t } from '/i18n.js';

const PICKS = '.cp-row, .pp-file, .pp-files-head, .day-row, .md-spoiler';
export const questionFor = (toggle, on) => (toggle ? (on ? 'Are you sure you want to toggle this on?' : 'Are you sure you want to toggle this off?') : (on ? 'Are you sure you want to check this?' : 'Are you sure you want to uncheck this?'));

let open = null; // the question that is showing: { box, answer }

// lines: what happens then, [[what, how], …], below the question.
export function ask(text, lines = []) {
  if (open) open.answer(false);
  return new Promise((resolve) => {
    const box = document.createElement('dialog'); box.className = 'sure'; box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-labelledby', 'sure-text');
    const card = document.createElement('div'); const said = document.createElement('p'); said.id = 'sure-text'; said.textContent = text;
    const row = document.createElement('div'); row.className = 'sure-acts';
    const answer = (yes) => { if (open?.box !== box) return; open = null; box.close(); box.remove(); resolve(yes); };
    const button = (label, cls, yes) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.onclick = () => answer(yes); row.append(b); return b; };
    button(t('No'), 'btn', false); button(t('Yes'), 'btn primary', true).autofocus = true;
    const list = document.createElement('dl'); list.className = 'sure-list'; for (const [what, how] of lines) { const a = document.createElement('dt'); a.textContent = what; const b = document.createElement('dd'); b.textContent = how; list.append(a, b); }
    card.append(said, ...(lines.length ? [list] : []), row); box.append(card); if (lines.length) { box.classList.add('long'); list.id = 'sure-list'; box.setAttribute('aria-describedby', 'sure-list'); }
    // Nothing behind it hears the press: a menu with a toggle in it would close, since it is a click outside of it.
    let pressed = null; for (const k of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) box.addEventListener(k, (e) => { e.stopPropagation(); if (k === 'pointerdown') pressed = e.target; if (k === 'click' && e.target === box && pressed === box) answer(false); });
    box.addEventListener('cancel', (e) => { e.preventDefault(); answer(false); });
    open = { box, answer }; document.body.append(box); box.showModal();
  });
}

// The page may have drawn the box anew while the question was open.
function now(input) {
  if (input.isConnected) return input;
  if (input.id) return document.getElementById(input.id);
  const mark = (x) => `${x.className}|${x.value}|${JSON.stringify(x.dataset)}`;
  const same = [...document.querySelectorAll('input[type=checkbox]')].filter((x) => mark(x) === mark(input)); return same.length === 1 ? same[0] : null;
}

addEventListener('click', (e) => {
  const input = e.target; if (!e.isTrusted || !(input instanceof HTMLInputElement) || input.type !== 'checkbox' || input.closest(PICKS)) return;
  e.preventDefault(); e.stopImmediatePropagation(); if (open) return; // (it jumps back to how it was)
  const on = input.checked; // (inside a click it already shows what it would become)
  ask(t(questionFor(input.classList.contains('switch'), on))).then((yes) => { const x = yes ? now(input) : null; if (x && x.checked !== on) x.click(); });
}, true);

// While it is open the keys are its own: Esc would close the window behind it too.
addEventListener('keydown', (e) => {
  if (!open) return; e.stopImmediatePropagation(); const all = [...open.box.querySelectorAll('button')]; const at = all.indexOf(document.activeElement);
  if (e.key === 'Escape') { e.preventDefault(); open.answer(false); } else if (['Tab', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); all[(at + 1) % all.length].focus(); }
}, true);
