// The pages outside the app, measured from top to bottom (pages.mjs starts this with what they need). One line per box
// that isn't exactly centered; AU_ALL=1 lists every box. AU_WHAT: setup, comedy-agent or update.
const path = require('path'); const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..', '..');
module.exports = async ({ win, load, exec, sleep, auditAll, fmt, shot }) => {
  const out = process.env.AU_OUT; const all = process.env.AU_ALL === '1'; const seen = new Set(); let total = 0, bad = 0;
  win.webContents.on('will-prevent-unload', (e) => e.preventDefault()); // the setup asks before it closes; here it just goes
  // area: the part that scrolls.
  const look = async (name, area, skipSeen = name.split(' ')[0]) => {
    await sleep(400);
    const [max, step] = await exec(`(() => { const a = ${area}; return a ? [a.scrollHeight - a.clientHeight, a.clientHeight - 80] : [0, 1]; })()`);
    for (let y = 0, k = 0; ; y = Math.min(max, y + step), k++) {
      await exec(`(() => { const a = ${area}; if (a) a.scrollTop = ${y}; })()`); await sleep(220);
      if (out) await shot(path.join(out, `${name.replace(/\W+/g, '-')}-${k}.png`));
      const res = (await auditAll('body')).filter((r) => { const key = `${skipSeen}|${r.label}|${Math.round(r.w)}`; if (seen.has(key)) return false; seen.add(key); return true; });
      total += res.length; const text = fmt(res, all); if (text) { if (!all) bad += text.split('\n').length; console.log(`--- ${name} (scrolled ${Math.round(y)})\n${text}`); }
      if (y >= max - 0.5) break;
    }
  };
  const what = process.env.AU_WHAT;
  if (what === 'setup') {
    const url = `http://127.0.0.1:${process.env.AU_PORT}/setup.html?in=`; const page = `document.querySelector('#page')`;
    const press = async (b, wait = 900) => { if (!(await exec(`(() => { const e = document.querySelector('[data-b="${b}"]'); if (!e || e.disabled) return false; e.click(); return true; })()`))) console.log(`(no button "${b}")`); await sleep(wait); };
    win.setContentSize(980, 700); await load(`${url}setup`); await look('setup welcome', page);
    for (const [button, name] of [['next', 'where'], ['next', 'choose'], ['go', 'install'], ['next', 'guide Ollama'], ['next', 'guide Obsidian'], ['next', 'guide GitHub'], ['next', 'done']]) { await press(button, button === 'go' ? 1500 : 900); await look(`setup ${name}`, page); }
    win.setContentSize(768, 620); await load(`${url}app`); await look('guide Ollama', page); await press('next'); await look('guide Obsidian', page); await press('next'); await look('guide GitHub', page);
    win.setContentSize(980, 700); await load(`${url}uninstall`); await look('uninstaller what', page);
    await exec(`void import('/suretoggle.js').then((m) => { m.ask(m.questionFor(false, false)); })`); await sleep(500); await look('uninstaller question', `document.querySelector('.sure')`); await exec(`document.querySelector('.sure .btn').click()`); await exec(`document.querySelector('#close-others')?.click()`); await sleep(500); await press('go', 1200); await look('uninstaller removing', page); await press('next'); await look('uninstaller done', page);
  } else if (what === 'comedy-agent') {
    await load(`http://127.0.0.1:${process.env.AU_PORT}/`);
    for (const v of ['models', 'review', 'settings', 'setup']) {
      await exec(`document.querySelector('[data-view=${v}]').click()`);
      for (let i = 0; i < 60 && await exec(`/Checking(…| Strata)/.test([...document.querySelectorAll('main, .view')].filter((e) => e.offsetParent).map((e) => e.innerText).join(' '))`); i++) await sleep(300);
      await look(`comedy-agent ${v}`, `[...document.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 30 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.offsetParent)`, 'comedy-agent');
    }
  } else { // the update window of macOS and Linux (Windows' own is drawn and measured by pages.mjs)
    const { updateWindowInfo } = await import(pathToFileURL(path.join(ROOT, 'lib', 'updatewindow.js')).href); const info = updateWindowInfo({ version: '1.2.3' });
    win.setContentSize(420, 112); await load(pathToFileURL(path.join(ROOT, 'electron', 'update.html')).href);
    const put = (s, t) => `document.querySelector(${JSON.stringify(s)}).textContent = ${JSON.stringify(t)};`;
    await exec(`for (const [k, n] of [['--dp', 1], ['--dp2', 2]]) document.documentElement.style.setProperty(k, n / devicePixelRatio + 'px'); document.body.classList.add('failed'); ${put('#head', info.failed)}${put('#line', info.failedWhy)}${put('#log b', info.log)}${put('#close b', info.close)}`);
    await look('update window', 'null');
  }
  console.log(`${bad} of ${total} boxes are not exact`);
};
