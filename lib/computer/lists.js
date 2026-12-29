// What is on the screen as text for a model: the controls as numbered lines, what an action changed in them, and the
// words read from the picture matched with what the model looks for. No screen and no helper here: index.js reads them.
//
// A small model that sees points at the wrong place about half the time, and one that cannot see has nothing to point
// at. With such a list beside the picture, gemma4:e4b named the right control 18 times out of 18 (5 of 12 by position),
// and comedy:4b 17 out of 18 with the list alone.

export const quote = (s, n = 120) => `"${String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)}"`;

const isAddress = (v) => /^[a-z][a-z0-9+.-]*:\S*$/i.test(String(v)); // the address of a link or a page
const nameOf = (e) => String(e.name || e.help || '').trim();

// What a control says about itself besides its name.
export function stateOf(e) {
  const bits = [];
  if (e.enabled === false) bits.push('disabled');
  if (e.focused) bits.push('focused');
  if (e.toggle) bits.push(e.toggle === 'on' ? 'checked' : e.toggle === 'off' ? 'unchecked' : 'mixed');
  if (e.expanded != null) bits.push(e.expanded ? 'expanded' : 'collapsed');
  if (e.selected) bits.push('selected');
  if (e.password) bits.push('password box');
  else if (!e.toggle && e.value != null && e.value !== '' && String(e.value) !== e.name) bits.push(`value ${quote(String(e.value).slice(0, 60))}`);
  return bits;
}

// In a short list only what helps to choose: closed menus and link addresses stay out.
const shortState = (e) => stateOf(e).filter((b) => b !== 'collapsed' && !(b.startsWith('value ') && isAddress(e.value)));
// What is compared to see what an action did. The keyboard moving on is told by the line about the focus.
const compared = (e) => stateOf(e).filter((b) => b !== 'focused').join(', ');

// "top left", "bottom", "middle": where a control without a name is. at: 0 to 1 in both directions.
export function placeWords(at) {
  if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return '';
  const v = at.y < 1 / 3 ? 'top' : at.y > 2 / 3 ? 'bottom' : '';
  const h = at.x < 1 / 3 ? 'left' : at.x > 2 / 3 ? 'right' : '';
  return [v, h].filter(Boolean).join(' ') || 'middle';
}

// [12] Button "Delete", in "Holiday photos", disabled
export function controlLine(e, { place = '', words = '' } = {}) {
  const name = nameOf(e);
  if (e.usable === false) return quote(name, 160); // a text between the controls
  const bits = [e.in ? `in ${quote(e.in, 60)}` : '', words, ...shortState(e)].filter(Boolean);
  return `[${e.ref}] ${e.type || 'element'} ${name ? quote(name, 70) : `without a name${place ? `, ${place}` : ''}`}${bits.length ? `, ${bits.join(', ')}` : ''}`;
}

// The page itself is no control one clicks (a box to write in, like Notepad's, is).
export const isPage = (e) => e.type === 'Document' && (e.readonly || isAddress(e.value));

// One line for each, as many as fit. placeOf(e): 0 to 1 in both directions. left: how many controls did not fit.
export function listOf(items, { count = 60, chars = 2600, placeOf = null } = {}) {
  const list = items || [];
  const lines = []; let size = 0; let left = 0;
  // The label beside a control says what the control says itself.
  const twice = (e, i) => e.usable === false && [list[i - 1], list[i + 1]].some((x) => x && x.usable !== false && nameOf(x) === nameOf(e));
  for (const [i, e] of list.entries()) {
    if (isPage(e) || twice(e, i)) continue;
    const line = controlLine(e, { place: nameOf(e) ? '' : placeWords(placeOf?.(e)) });
    if (lines.length >= count || size + line.length > chars) { if (e.usable !== false) left++; continue; }
    lines.push(line); size += line.length + 1;
  }
  return { lines, left };
}

// ---- what an action changed
const keyOf = (e) => (e.usable === false ? `t:${nameOf(e)}` : `r:${e.ref}`);
// What a model knows after it got a list.
export const learn = (items) => new Map(items.map((e) => [keyOf(e), e.usable === false ? '' : compared(e)]));
// The controls and texts that were not there, and the controls that say something else about themselves now.
export function newIn(known, items) {
  const seen = items.filter((e) => !isPage(e));
  return {
    fresh: seen.filter((e) => !known.has(keyOf(e))),
    changed: seen.filter((e) => e.usable !== false && known.has(keyOf(e)) && known.get(keyOf(e)) !== compared(e)),
    all: seen.length,
  };
}
// Whether a control says something else than when it was looked up, right before the action.
export const turned = (was, now) => compared(was) !== compared(now);
// "is now unchecked", "now says "Ada"", for the control itself and for the others
const became = (e) => { const c = compared(e); return c.startsWith('value ') ? `now says ${c.slice(6)}` : `is now ${c || 'empty'}`; };
export const itChanged = (e) => `It ${became(e)}.`;
// [7] CheckBox "Notifications" is now checked
export const changedLine = (e) => `[${e.ref}] ${e.type || 'element'} ${quote(nameOf(e), 70)} ${became(e)}`;

// ---- words read from the picture
const letters = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

function distance(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i]; let least = i;
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (next[j] < least) least = next[j];
    }
    if (least > most) return most + 1;
    row = next;
  }
  return row[b.length];
}

const around = (ws) => {
  const x = Math.min(...ws.map((w) => Number(w.x) || 0)); const y = Math.min(...ws.map((w) => Number(w.y) || 0));
  return { x, y, width: Math.max(...ws.map((w) => (Number(w.x) || 0) + (Number(w.width) || 0))) - x, height: Math.max(...ws.map((w) => (Number(w.y) || 0) + (Number(w.height) || 0))) - y };
};

// Where the wanted words are in lines of recognised text ({ text, x, y, width, height, words? }), the best first.
// Spaces, accents and signs do not count, and one letter in five may be misread, as recognition does.
// -> [{ text, line, x, y, width, height, score }] with score 100 (the whole line), 90 (whole words), 70 (a part) or 50
// (nearly).
export function matchWords(lines, want) {
  const w = letters(want);
  if (!w) return [];
  const out = [];
  for (const ln of lines || []) {
    const ws = (ln.words?.length ? ln.words : [ln]).map((x) => ({ ...x, l: letters(x.text) })).filter((x) => x.l);
    if (!ws.length) continue;
    const all = ws.map((x) => x.l).join('');
    const from = []; let n = 0; for (const x of ws) { from.push(n); n += x.l.length; }
    const word = (i) => { let k = 0; while (k + 1 < from.length && from[k + 1] <= i) k++; return k; };
    const add = (a, b, score) => {
      const part = ws.slice(a, b + 1);
      out.push({ text: part.map((x) => x.text).join(' '), line: ln.text ?? part.map((x) => x.text).join(' '), ...around(part), score });
    };
    let i = all.indexOf(w); let hit = false;
    for (; i >= 0; i = all.indexOf(w, i + w.length)) {
      const a = word(i); const b = word(i + w.length - 1); hit = true;
      const whole = from[a] === i && from[b] + ws[b].l.length === i + w.length;
      add(a, b, whole ? (all === w ? 100 : 90) : 70);
    }
    const most = Math.floor(w.length / 5);
    if (hit || !most) continue;
    let best = null;
    for (let a = 0; a < ws.length; a++) {
      let s = '';
      for (let b = a; b < ws.length && s.length <= w.length + most; b++) {
        s += ws[b].l;
        const d = distance(w, s, most);
        if (d <= most && (!best || d < best.d)) best = { a, b, d };
      }
    }
    if (best) add(best.a, best.b, 50);
  }
  return out.sort((p, q) => q.score - p.score || p.y - q.y || p.x - q.x);
}

// How well a name says the wanted words, for a helper that does not tell (0: not at all, 100: exactly).
export function saysWell(name, want) {
  const n = letters(name); const w = letters(want);
  if (!n || !w) return 0;
  if (n === w) return 100;
  const at = n.indexOf(w);
  return at < 0 ? 0 : (at === 0 ? 80 : 70) - Math.min(12, Math.floor((n.length - w.length) / 12));
}
