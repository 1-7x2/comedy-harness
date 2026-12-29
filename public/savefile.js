// Saves a file from the page, and says what became of it, so a notice is only shown for what really happened:
//   saved: true    it is on the disk, called `name` (the name you gave it in the save window), at `path`
//   saved: false   you closed the save window; or, with failed: true, it couldn't be written
//   saved: null    a browser doesn't say: it shows the download itself
// Comedy Chat on a phone asks Android where to put it, and writes it there piece by piece (android/web/engine.js).
// The desktop app (Windows, macOS, Linux) says how each one ended (electron/main.js, ch:saved).
const waiting = new WeakMap(); // the desktop app's bridge -> Map(the file's blob: address -> who waits for it)

function answersOf(desktop) {
  if (!waiting.has(desktop)) {
    const map = new Map(); waiting.set(desktop, map);
    desktop.onSaved((info) => {
      const q = map.get(info?.url); if (!q?.length) return;
      const done = q.shift(); if (!q.length) map.delete(info?.url);
      done?.(info);
    });
  }
  return waiting.get(desktop);
}

// The other way: the system's own window to pick files with. [] when it was closed without one.
export const openFiles = (accept = '', { multiple = false, doc = globalThis.document } = {}) => new Promise((resolve) => {
  const input = doc.createElement('input'); input.type = 'file'; input.accept = accept; input.multiple = multiple;
  input.onchange = () => resolve([...input.files]); input.oncancel = () => resolve([]);
  input.click();
});

export async function saveFile(blob, name, { desktop = globalThis.window?.comedyDesktop, doc = globalThis.document, urls = URL } = {}) {
  const url = urls.createObjectURL(blob);
  return save(url, name, desktop, doc, () => urls.revokeObjectURL(url));
}
// The same for a file the app's server writes while it is saved (Export All, which can be far too big for the page):
// address is one of the app's own.
export const saveFrom = (address, name, { desktop = globalThis.window?.comedyDesktop, doc = globalThis.document, base = globalThis.location?.href } = {}) => save(new URL(address, base).href, name, desktop, doc);

// free: gives back what the address holds, once it is saved (a browser doesn't say when: after a minute).
async function save(url, name, desktop, doc, free = null) {
  const phone = globalThis.window?.comedyPhone; if (phone) { try { return await phone.save(url, name); } finally { free?.(); } }
  const ended = typeof desktop?.onSaved === 'function' ? new Promise((resolve) => {
    const map = answersOf(desktop);
    const q = map.get(url) || [];
    q.push(resolve);
    map.set(url, q);
  }) : null;
  const a = doc.createElement('a');
  a.href = url; a.download = name;
  doc.body.append(a); a.click(); a.remove();
  if (!ended) { if (free) setTimeout(free, 60000); return { saved: null, name, path: '' }; }
  const info = await ended; // as long as the save window is open
  free?.();
  if (info?.state === 'completed') return { saved: true, name: info.name || name, path: info.path || '' };
  return { saved: false, name, path: '', ...(info?.state === 'cancelled' ? {} : { failed: true }) };
}
