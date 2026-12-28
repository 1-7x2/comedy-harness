// For checks that open the app's own page in a hidden browser: waits until the page works, not only until it is there.
// Its buttons are in index.html, so they are on the page from the first moment, but they do something only once the app has
// read its settings. A click before that goes nowhere, and the check waited for a window that never came. On a slow PC
// (GitHub's Windows machines) that takes longer than the browser may take for one answer (15 seconds, connectCdp in
// lib/cdpbrowser.js), so this asks again and again instead of once with a long wait inside.
//   await engine.op('x', 'open', { url }); await pageReady(engine, 'x');
export async function pageReady(engine, id, { ms = 90000 } = {}) {
  let last = '';
  for (const end = Date.now() + ms; Date.now() < end;) {
    try {
      const { value } = await engine.op(id, 'evaluate', { js: "(document.querySelector('#open-settings')?.onclick ? 'works' : 'not yet') + ' (' + document.readyState + ')'" });
      if (String(value).startsWith('works')) return;
      last = value;
    } catch (e) { last = e.message; } // the page is changing just now, or too busy to answer
    await new Promise((r) => { setTimeout(r, 150); });
  }
  throw new Error(`The app's page didn't start to work within ${ms / 1000} seconds: ${last}`);
}

// The size of the page. A browser that has only just started, on a PC with much to do, may not answer in those 15 seconds: asked again.
export async function sizePage(engine, id, size, { tries = 4 } = {}) {
  for (let n = 1; ; n++) { try { return await engine.op(id, 'resize', size); } catch (e) { if (n >= tries || !/in time/.test(e.message)) throw e; } }
}

// A step in the page that may take longer than those 15 seconds: it is started there, and then asked for until it is done.
//   const { value } = await askPage(engine, 'x', '(async () => { … return 1; })()');
let asked = 0;
export async function askPage(engine, id, expression, { ms = 90000 } = {}) {
  const at = `__asked${++asked}`;
  await engine.op(id, 'evaluate', { js: `window.${at} = {}; Promise.resolve(${expression}).then((value) => { window.${at} = { done: true, value }; }, (e) => { window.${at} = { done: true, error: String(e?.message || e) }; }); true` });
  for (const end = Date.now() + ms; Date.now() < end;) {
    const { value: r } = await engine.op(id, 'evaluate', { js: `window.${at}` }).catch((e) => { if (!/in time/.test(e.message)) throw e; return {}; }); // (a busy PC: asked again until the time for the step is over)
    if (r?.done) { if (r.error) throw new Error(r.error); return { value: r.value }; }
    await new Promise((ok) => { setTimeout(ok, 60); });
  }
  throw new Error(`A step in the page wasn't done within ${ms / 1000} seconds.`);
}
