// What only Android itself can do: files, checksums, unzipping, requests to other addresses. One call for all of it, so a
// stand-in on a PC (android/dev.mjs) can answer the same: call(what, details) -> the answer, or an Error with Node's code.
// Android's side is android/java/…/Phone.java, and hands itself to the page as "ComedyPhone".
//
// Android shows that object to every frame of the page, also to one with a page an AI wrote. So it does nothing without a
// key, and gives the key out once for each start of the app: here, before any other frame exists.
const native = globalThis.ComedyPhone; const key = native ? native.claim() : '';
const ask = native ? (what, json) => native.call(key, what, json) : (what, json) => { const x = new XMLHttpRequest(); x.open('POST', `/__phone/${what}`, false); x.send(json); return x.responseText; };
export function call(what, details = {}) {
  const r = JSON.parse(ask(what, JSON.stringify(details)));
  if (!r.code) return r.v;
  throw Object.assign(new Error(`${r.code}: ${r.message || r.code}${details.path ? `, ${what} '${details.path}'` : ''}`), { code: r.code, errno: -1, syscall: what, ...(details.path ? { path: details.path } : {}) });
}
export const inApp = globalThis.__appFiles || {}; // the app's own files: path below /app -> size
