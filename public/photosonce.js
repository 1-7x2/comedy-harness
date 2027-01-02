// A picture travels from the page to the server once. A phone's photo is about 6 MB, and it went along with every save of its chat,
// every look at it and every question to the model: eight times for one answer, and each time the page stood still (2026-12-29).
// Now the page sends it the first time under a number and after that only the number. What the routes get, and what is written to the
// disk, is the same as before: the server puts the picture back before anybody reads the request (readBody in server.js).
//
// The server keeps the newest ones for a while, in memory only. Doesn't it have one any more (it was started again, or there were too
// many), it says so before it does anything with the request (409), and the page sends the request once more with everything in it.
export const HEADER = 'x-comedy-photos'; // the numbers a request leaves to the server, or "-" when it only brings new ones
export const BIG = 100_000; // letters; shorter ones just travel along
export const MARK = '\u0002photo:'; // then number=length|picture, number:, or ! and a text that began like this by itself
const IDLE = 10 * 60_000; // not used for so long: the memory is given back

// Keeps texts up to `room` letters together, at least the newest; the one that wasn't used for longest goes first.
function shelf(room, sizeOf) {
  const all = new Map(); let size = 0; let late = null;
  const drop = (k) => { const v = all.get(k); if (v === undefined) return; size -= sizeOf(k, v); all.delete(k); };
  const clear = () => { all.clear(); size = 0; };
  const used = () => { clearTimeout(late); late = setTimeout(clear, IDLE); late?.unref?.(); };
  return {
    clear,
    get(k) { const v = all.get(k); if (v !== undefined) { all.delete(k); all.set(k, v); used(); } return v; },
    set(k, v) { drop(k); all.set(k, v); size += sizeOf(k, v); while (size > room && all.size > 1) drop(all.keys().next().value); used(); },
  };
}

// A big picture in a request or a chat: { head: 'data:image/png;base64,' or '', text }, else null. (A long text changes while it is
// written; not that of an attached file: public/attachedtext.js.)
export function bigPart(v, key, holder) {
  if (typeof v !== 'string' || v.length < BIG) return null;
  const at = v.startsWith('data:') ? v.slice(0, 200).indexOf(';base64,') + 8 : 0; if (at === 7) return null; // ("data:image/png;base64," stays with it)
  const text = at ? v.slice(at) : v; if (!/^[A-Za-z0-9+/]{200}/.test(text) && !(key === 'text' && holder?.kind === 'text' && holder.name)) return null;
  return { head: v.slice(0, at), text };
}

// ---- the page
export function createSender({ room = 32e6, newId = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) } = {}) {
  let known = shelf(room, (text) => text.length); // picture -> { id, there: the server has it }
  // value as JSON, each big picture in it as its number, or with its number when the server doesn't have it yet
  function pack(value) {
    const brings = []; const leaves = new Set(); let odd = false;
    const body = JSON.stringify(value, function one(key, v) {
      if (typeof v !== 'string') return v; if (v.startsWith(MARK)) { odd = true; return `${MARK}!${v}`; }
      const big = bigPart(v, key, this); if (!big) return v; const { head, text } = big;
      let photo = known.get(text); if (!photo) known.set(text, photo = { id: newId(), there: false });
      if (photo.there) { leaves.add(photo.id); return `${MARK}${photo.id}:${head}`; }
      brings.push(photo); return `${MARK}${photo.id}=${head.length}|${v}`;
    });
    return { body, brings, headers: leaves.size || brings.length || odd ? { [HEADER]: [...leaves].join(',') || '-' } : {} };
  }
  // go(body, headers) -> the response. value: what to send, or what pack() made of it; again: the same as it is now, for a second time.
  async function send(go, value, again = value) {
    let p = value?.brings ? value : pack(value); let res = await go(p.body, p.headers);
    if (res.status === 409 && res.headers.get(HEADER) === 'gone') { known.clear(); p = pack(typeof again === 'function' ? again() : again); res = await go(p.body, p.headers); }
    if (res.ok) for (const photo of p.brings) photo.there = true;
    return res;
  }
  return { pack, send };
}

// ---- the server
export function createKeeper({ room = 48e6 } = {}) {
  const kept = shelf(room, (id, text) => text.length);
  // Before a request is handled: false when it leaves a picture to the server that isn't there. They stay with the request then, whatever
  // comes in between.
  function claim(req) {
    const ids = req.headers?.[HEADER]; if (!ids) return true;
    const mine = new Map(); for (const id of String(ids).split(',')) { if (id === '-') continue; const text = kept.get(id); if (text === undefined) return false; mine.set(id, text); }
    req.photos = mine; return true;
  }
  function one(s, mine) {
    if (s[MARK.length] === '!') return s.slice(MARK.length + 1);
    const m = /^([a-z0-9]{1,60})([:=])/.exec(s.slice(MARK.length, MARK.length + 62)); if (!m) return s; const rest = s.slice(MARK.length + m[0].length);
    if (m[2] === ':') { const text = mine.get(m[1]); return text === undefined ? s : rest + text; }
    const bar = rest.indexOf('|'); const head = Number(rest.slice(0, bar)); if (bar < 1 || !Number.isInteger(head) || head < 0) return s; const whole = rest.slice(bar + 1); kept.set(m[1], head ? whole.slice(head) : whole); return whole;
  }
  // Puts the pictures back into the body of a request that claim() let through.
  function restore(body, req) {
    if (!req.photos) return body; const mine = req.photos; const fix = (v) => (typeof v === 'string' ? (v.startsWith(MARK) ? one(v, mine) : v) : v && typeof v === 'object' ? walk(v) : v);
    const walk = (o) => { if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) o[i] = fix(o[i]); } else for (const k of Object.keys(o)) { const v = o[k]; if (typeof v === 'string' ? v.startsWith(MARK) : v && typeof v === 'object') o[k] = fix(v); } return o; };
    return fix(body);
  }
  return { claim, restore };
}
