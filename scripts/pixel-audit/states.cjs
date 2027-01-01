// Whole-app pass: every screen/menu/modal state, each audited on a fresh load.
const path = require('path');
const URL = 'http://127.0.0.1:7790/';
module.exports = async ({ load, exec, sleep, auditAll, fmt, shot }) => {
  const only = (process.env.AU_ONLY || '').split(',').filter(Boolean);
  const all = process.env.AU_ALL === '1';
  const S = (name, steps, root = 'body') => ({ name, steps, root });
  const click = (sel, wait = 500) => [`document.querySelector(${JSON.stringify(sel)})?.click()`, wait];
  // Waits until something is on screen (up to max ms), for dialogs that load slowly (Customizations reads RTK's
  // savings first, about 4 s). Then the usual short wait for it to settle.
  const until = (sel, max = 12000, wait = 400) => [`new Promise((done) => { const t0 = Date.now(); const tick = () => (document.querySelector(${JSON.stringify(sel)}) || Date.now() - t0 > ${max} ? done() : setTimeout(tick, 100)); tick(); })`, wait];
  const plan = click('[data-open-id="tplan-0001"], .session-item[data-id="tplan-0001"]', 700);
  // A picture pasted into the message box (the test chat's model can't see, so the built-in vision offer shows).
  const pastePic = [`(() => new Promise((done) => { const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#1f1f1f'; g.fillRect(0, 0, 320, 200); g.fillStyle = '#ed2553'; g.fillRect(110, 80, 100, 40);
    c.toBlob((b) => { const dt = new DataTransfer(); dt.items.add(new File([b], 'screen.png', { type: 'image/png' })); document.querySelector('#input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); done(); }, 'image/png'); }))()`, 1500];
  const reveal = [`(() => { const s = document.createElement('style'); s.textContent = '.proj-chat .pc-del{display:grid !important} .proj-chat .age{display:none !important} .proj-actions{opacity:1 !important} .msg .meta{opacity:1 !important}'; document.head.append(s); })()`, 100];
  // Made-up background tasks for the Terms tab: the page is answered here, so nothing is started. Then its rows as boxes: the
  // title, the mark and the time of a card are measured on the whole height of its row.
  const bgTasks = [`(() => { const real = window.fetch; const at = Date.now(); const row = (i, title, status, secs, more) => ({ id: 'task_m' + i, title, command: 'node --test scripts/checks', cwd: '', sessionId: 'tplan-0001', kind: 'task', pid: 4100 + i, status, exitCode: status === 'done' ? 0 : null, createdAt: at - i * 9e4 - secs * 1000, completedAt: status === 'running' ? null : at - i * 9e4, chars: 20, dropped: 0, last: 'ok', here: true, ...more });
    const rows = [row(0, 'Start the preview server', 'running', 7322), row(1, 'Wait for the timing result', 'running', 13), row(2, 'Run every check', 'error', 430, { exitCode: 1 }), row(3, 'Read the notes', 'done', 4), row(4, '', 'done', 65), row(5, 'Watch the folder', 'killed', 900), ...Array.from({ length: 24 }, (_, i) => row(6 + i, 'Look at file ' + (i + 1), 'done', 2 + i))];
    window.fetch = (url, init) => { const u = new URL(url, location.href); if (u.pathname !== '/api/tasks' || (init && init.method === 'POST')) return real(url, init); const id = u.searchParams.get('id'); return Promise.resolve(Response.json(id ? { task: { ...rows.find((t) => t.id === id), output: 'listening on 4173' } } : { tasks: rows })); }; })()`, 50];
  const bgRows = [`(() => { const s = document.createElement('style'); s.textContent = '.bt-main,.bt-time,.bt-mark{align-self:stretch !important} .bt-time,.bt-mark{display:flex !important;align-items:center !important} .bt-mark[hidden]{display:none !important}'; document.head.append(s); document.querySelectorAll('.bt-time,.bt-mark,span.bt-h').forEach((e) => { e.dataset.auBox = '1'; }); })()`, 300];
  const states = [
    S('home', [click('#new-chat', 700)]),
    S('chat', [plan, reveal]),
    S('panel-tasks', [plan, click('#toggle-panel', 600)], '#side-panel'),
    S('panel-skills', [plan, click('#toggle-panel', 600), [`document.querySelector('.skill-list').scrollIntoView()`, 400]], '#side-panel'),
    S('panel-artifacts', [plan, click('#toggle-panel', 400), click('[data-aux="artifacts"]')], '#side-panel'),
    S('panel-agents', [plan, click('#toggle-panel', 400), click('[data-aux="subagents"]')], '#side-panel'),
    S('panel-terms', [plan, bgTasks, click('#toggle-panel', 400), click('[data-aux="tasks"]', 900), click('.bt-card .bt-main', 600), bgRows], '#side-panel'),
    S('panel-terms-end', [plan, bgTasks, click('#toggle-panel', 400), click('[data-aux="tasks"]', 900), [`document.querySelector('.bt-more').scrollIntoView({ block: 'end' })`, 300], bgRows], '#side-panel'),
    S('panel-terms-empty', [plan, click('#toggle-panel', 400), click('[data-aux="tasks"]', 1200)], '#side-panel'),
    S('panel-terminals', [plan, click('#toggle-panel', 400), click('[data-aux="tasks"]', 500), click('[data-terms="terminals"]', 900)], '#side-panel'),
    S('panel-files', [plan, click('#toggle-panel', 400), click('[data-aux="files"]')], '#side-panel'),
    S('panel-browser', [plan, click('#toggle-panel', 400), click('[data-aux="browser"]')], '#side-panel'),
    S('studio-1', [[`if (!document.querySelector('[data-open-id="mwk5rjsw-zbuwk8d9"]')) [...document.querySelectorAll('.proj-head')].find((h) => h.textContent.includes('VICTUS'))?.click()`, 500], click('[data-open-id="mwk5rjsw-zbuwk8d9"]', 900), reveal], '#messages'),
    S('studio-2', [[`if (!document.querySelector('[data-open-id="mwk5tkk7-zwyiu6pj"]')) [...document.querySelectorAll('.proj-head')].find((h) => h.textContent.includes('VICTUS'))?.click()`, 500], click('[data-open-id="mwk5tkk7-zwyiu6pj"]', 900), reveal], '#messages'),
    S('studio-3', [[`if (!document.querySelector('[data-open-id="mwk5ue8d-20i9yal2"]')) [...document.querySelectorAll('.proj-head')].find((h) => h.textContent.includes('VICTUS'))?.click()`, 500], click('[data-open-id="mwk5ue8d-20i9yal2"]', 900), reveal], '#messages'),
    S('studio-4', [[`if (!document.querySelector('[data-open-id="mwjys699-woqtv18u"]')) [...document.querySelectorAll('.proj-head')].find((h) => h.textContent.includes('VICTUS'))?.click()`, 500], click('[data-open-id="mwjys699-woqtv18u"]', 900), reveal], '#messages'),
    S('model-menu', [plan, click('#model-btn', 600)], '#model-menu'),
    S('perm-pop', [plan, click('#perm-btn', 600)], '#pop'),
    S('mode-pop', [plan, click('#mode-btn', 600)], '#pop'),
    S('ws-pop', [plan, click('#workspace-chip', 600)], '#pop'),
    S('ctx-menu', [plan, [`document.querySelector('.proj-chat')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 120, clientY: 300 }))`, 500]], '#pop'),
    S('slash', [plan, [`(() => { const i = document.querySelector('#input'); i.focus(); i.value = '/'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`, 600]], '#slash-menu'),
    S('settings', [click('#open-settings', 700)], '#modal'),
    S('settings-tab2', [click('#open-settings', 600), [`document.querySelectorAll('#modal .tabs button')[1]?.click()`, 500]], '#modal'),
    S('web-search', [click('#open-settings', 600), click('#modal [data-tab="models"]', 700), [`document.querySelector('#s-web-results').scrollIntoView({ block: 'center' })`, 400]], '#s-web-results'),
    S('web-search-custom', [click('#open-settings', 600), click('#modal [data-tab="models"]', 700), [`document.querySelector('#s-web-custom').click(); document.querySelector('#s-web-results').scrollIntoView({ block: 'center' })`, 400]], '#s-web-results'),
    S('settings-tab3', [click('#open-settings', 600), [`document.querySelectorAll('#modal .tabs button')[2]?.click()`, 500]], '#modal'),
    S('settings-tab4', [click('#open-settings', 600), [`document.querySelectorAll('#modal .tabs button')[3]?.click()`, 500]], '#modal'),
    // Settings -> Permissions, the OS sandbox section, with a Test result list drawn in (the test server's sandbox is not set up).
    S('sandbox-card', [click('#open-settings', 600), click('#modal [data-tab="permissions"]', 600), until('#s-sbx-actions .btn', 10000), [`(() => { const n = document.querySelector('#s-sbx-note'); const li = (k, i, t) => '<li class="' + k + '"><svg class="ic sm"><use href="#i-' + i + '"/></svg><span>' + t + '</span></li>'; n.insertAdjacentHTML('afterbegin', '<ul class="sbx-checks">' + li('ok', 'check', 'Could not read a file in your home folder.') + li('bad', 'x', 'Could reach the internet with Internet Off.') + '</ul>'); n.scrollIntoView({ block: 'center' }); })()`, 500]], '#modal'),
    S('keys', [click('#open-settings', 600), click('#s-keys', 600)], '#keys-modal'),
    // Edited: a changed row (reset button shown), two actions on Ctrl+K (red), one turned off, one recording.
    // (A click within 400 ms of a recorded key is ignored on purpose, hence the waits.)
    ...(() => {
      const press = (a, init) => [`(() => { const c = document.querySelector('[data-key="${a}"]'); c.click(); c.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...${JSON.stringify(init)} })); })()`, 600];
      return [S('keys-edited', [click('#open-settings', 600), click('#s-keys', 600), press('findInPage', { key: 'k', ctrlKey: true }), press('rewind', { key: 'Backspace' }), press('fast', { key: 'Control', ctrlKey: true })], '#keys-modal')];
    })(),
    S('customizations', [click('#open-customizations', 100), until('#modal [data-ctab]')], '#modal'),
    // Export All and Import All: the rows, the notes of a vault (make-testdata.cjs has one), the password, and what an export of
    // this very server holds (it is only looked at: nothing is imported).
    ...(() => {
      const open = [click('#export-all', 100), until('.ev-part')]; const end = [`document.querySelector('#modal').scrollTop = 9999`, 400];
      const bring = [`(async () => { const r = await (await fetch('/api/everything/export', { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: '{"keys":true,"password":"pixel-audit"}' })).json(); const f = new File([await (await fetch(r.url)).blob()], r.name); const d = new DataTransfer(); d.items.add(f); const i = document.querySelector('#modal input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change')); })()`, 100];
      return [S('export-all', open, '#modal'), S('export-all-vault', [...open, click('[data-part=vault]', 100), until('.ev-tree .cp-row'), click('[data-open]', 500), end], '#modal'), S('export-all-keys', [...open, click('[data-part=keys]', 400), end], '#modal'),
        S('import-all', [click('#import-all', 500)], '#modal'), S('import-all-pick', [click('#import-all', 500), bring, until('.ev-part', 20000), [`document.querySelector('.ev-warn').dataset.auBox = ''`, 100]], '#modal'),
        // the question before a toggle and a checkbox (public/suretoggle.js; a script's own click isn't asked about)
        ...['toggle', 'checkbox'].map((k) => S(`sure-${k}`, [click('#open-settings', 700), [`import('/suretoggle.js').then((m) => { m.ask(m.questionFor(${k === 'toggle'}, false)); })`, 500]], 'dialog.sure')),
        // The question before Rewind, with everything that can be in it (public/rewindall.js)
        S('sure-rewind', [[`Promise.all([import('/suretoggle.js'), import('/i18n.js')]).then(([{ ask }, { t }]) => ask(t('Are you sure you want to rewind to this message?'), [[t('Chat'), t('This message and everything after it leave the chat. The message goes back into the message box, and the rest is kept as a version you can switch back to.')], ['AI', t('Stops working')], [t('Files'), t('Deleted: {0}', 'server.js')], [t('Background Tasks'), t('Stopped: {0}', 'The little server')], [t('Memory'), t('Back as it was before: {0}', 'Likes rice')]]))`, 500]], 'dialog.sure')];
    })(),
    S('memory', [click('#open-memory', 700)], '#modal'),
    S('memory-how', [click('#open-memory', 700), click('.mw-foot [data-do="options"]', 500)], '#modal'),
    S('personalization', [click('#open-personalization', 700)], '#modal'), S('personalization-end', [click('#open-personalization', 700), [`document.querySelector('#modal').scrollTop = 9999`, 400]], '#modal'),
    S('personalization-menu', [click('#open-personalization', 700), click('#pz-style', 400)], '#pop'), S('personalization-tone', [click('#open-personalization', 700), click('[data-do="tone-edit"]', 400)], '#modal'),
    ...(() => {
      const tab = (t) => click(`.mw-tabs [data-tab="${t}"]`, 700); const at = (...steps) => [plan, click('#open-memory', 700), ...steps]; const add = click('.mw-add button, button.mw-add', 500);
      return [S('memory-form', at(add), '#modal'), S('memory-chats', at(tab('chats')), '#modal'), S('memory-chats-form', at(tab('chats'), add), '#modal'), S('memory-learn', at(tab('chats'), click('.mw-foot [data-do="options"]', 500)), '#modal'),
        S('memory-project', at(tab('project')), '#modal'), S('memory-project-form', at(tab('project'), add), '#modal'), S('memory-history', at(tab('history')), '#modal'), S('memory-more', at([`[...document.querySelectorAll('#modal button')].find((b) => b.offsetParent && /^More/.test(b.textContent.trim()))?.click()`, 500]), '#pop')];
    })(),
    S('tools', [plan, click('#toggle-panel', 700), click('#pp-tools', 100), until('#tv-list > *', 15000, 900)], '#modal'),
    S('tools-made', [plan, click('#toggle-panel', 700), click('#pp-tools', 100), until('.tv-own', 15000, 900), click('.tv-own .tv-acts .icon-btn', 500)], '#modal'), // one an AI made, opened
    S('transfer-import', [click('#open-transfer', 700), click('#modal [data-tab="import"]', 500)], '#modal'),
    S('automations', [click('#open-automations', 700)], '#modal'),
    S('models', [click('#open-models', 900)], '#modal'),
    S('transfer', [click('#open-transfer', 700)], '#modal'),
    S('tooltip', [plan, [`(() => { const b = document.querySelector('#nav-search'); b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); })()`, 900]], '.tip'),
    S('winctl', [plan], '#win-ctl'),
    // Roadmap Step 12: the screens the earlier sweeps never reached.
    S('env-modal', [plan, click('#env-btn', 1500)], '#modal'),
    S('cust-mcp', [click('#open-customizations', 100), until('#modal [data-ctab]'), click('#modal [data-ctab="mcp"]', 100), until('#modal [data-ctab="mcp"].on', 12000, 1500)], '#modal'),
    S('vision-card', [click('[data-open-id="tvision-0001"], .session-item[data-id="tvision-0001"]', 900), reveal], '#messages'),
    // The chip holds the vision note above its row: the row is the one-line box (the chip as a whole is two lines).
    S('vision-chip', [plan, pastePic, [`document.querySelectorAll('.attach-chip').forEach((c) => { c.dataset.auSkip = '1'; c.querySelectorAll('.attach-row').forEach((r) => { r.dataset.auBox = '1'; }); })`, 200]], '#composer-wrap'),
    S('image-editor', [plan, pastePic, click('.attach-chip img', 900), click('#img-viewer [data-do="annotate"]', 700)], '#img-viewer'),
    // The context meter in the top bar with "… until auto-compact": stretched to the bar's height, so "centred in
    // its box" means centred on the top bar's row, like the buttons beside it.
    S('compact-meter', [plan, [`(() => { const m = document.querySelector('#token-meter'); m.dataset.auBox = '1'; m.style.alignSelf = 'stretch'; })()`, 300]], '#topbar'),
    // A finished chess game in the chat, and its review (about 8 s of work the first time): there the marks are measured
    // as boxes too, without their round background.
    S('chess-card', [click('[data-open-id="tchess-0001"], .session-item[data-id="tchess-0001"]', 900)], '#messages'),
    S('chess-review', [click('[data-open-id="tchess-0001"], .session-item[data-id="tchess-0001"]', 900), click('[data-chess="review"]', 300), until('.crv-graph', 60000, 500), [`document.querySelectorAll('.crv .cr-ic').forEach((m) => { m.dataset.auBox = '1'; m.style.borderRadius = '0'; m.querySelector('.cr-bg').remove(); })`, 200]], '.crv'),
    // Block Cascade: its button beside Stop (shown without waiting for a reply), the game (its name and the words beside it are
    // measured on the whole height of its top bar), and the game paused.
    S('block-cascade-btn', [plan, [`document.querySelector('#block-cascade-btn').classList.remove('hidden')`, 300]], '#composer-wrap'),
    S('block-cascade', [plan, [`document.querySelector('#block-cascade-btn').classList.remove('hidden')`, 100], click('#block-cascade-btn', 500), [`document.querySelectorAll('.bc-head b, .bc-hint').forEach((e) => { e.dataset.auBox = '1'; e.style.height = '100%'; e.style.display = 'flex'; e.style.alignItems = 'center'; })`, 100]], '.block-cascade'),
    S('block-cascade-paused', [plan, [`document.querySelector('#block-cascade-btn').classList.remove('hidden')`, 100], click('#block-cascade-btn', 500), click('.block-cascade [data-bc="pause"]', 400)], '.block-cascade'),
    // Model Servers on This PC with a server that runs, one that is starting and one that is off (made up: no real server
    // is looked at), and the row above the message box while the AI waits for CI (its own copy of that place).
    S('model-servers', [plan, [`Promise.all([import('/modelsources.js'), import('/i18n.js')]).then(([{ openLocalEnginesModal }, { t }]) => {
      const m = document.querySelector('#modal'); const at = (p) => 'http://127.0.0.1:' + p;
      const three = [['a', 'Runs', 5001], ['b', 'Starting', 5002], ['c', 'Off', 5003]];
      const list = { scan: true, errors: {}, models: [], engines: [{ id: 'a', name: 'Runs', kind: 'llamacpp', url: at(5001), models: [{ id: 'one-7b', name: 'one-7b', ctx: 32768 }] }], configured: three.map(([id, name, p]) => ({ id, name, url: at(p), custom: true, line: 'llama-server --port ' + p, autoStart: true, starting: id === 'b', startingSecs: 12 })) };
      openLocalEnginesModal({ api: async (p) => (p.includes('strata') ? { profiles: [] } : list), esc: String, T: t, Tl: t, num: String, ic: (n, c = '') => '<svg class="ic ' + c + '"><use href="#i-' + n + '"/></svg>', toast: () => {}, closeModal: () => {}, reloadModels: async () => {}, getSettings: () => ({ localEngines: three.map(([, name, p]) => ({ name, url: at(p) })) }), openModal: (html, then) => { m.innerHTML = html; document.querySelector('#modal-backdrop').classList.remove('hidden'); then(m); } }, { fresh: false }); })`, 800]], '#modal'),
    S('ci-wait', [plan, [`Promise.all([import('/sleepbar.js'), import('/i18n.js')]).then(([{ mountSleepBar }, { t }]) => {
      const old = document.querySelector('#sleep-bar'); const el = old.cloneNode(); old.replaceWith(el); const row = { id: 'x', kind: 'ci', label: 'CI', reason: 'owner/project #12', startedAt: Date.now() - 252000, until: Date.now() + 9e6, progress: { done: 3, total: 7 } };
      mountSleepBar(el, { api: async () => ({ timers: [row] }), esc: String, T: t, ic: (n, c = '') => '<svg class="ic ' + c + '"><use href="#i-' + n + '"/></svg>', chat: () => 'x', asleep: () => true, redraw: () => {} }); })`, 1300]], '#sleep-bar'),
    // The card for a password or a key (public/secretcard.js), with every line it can have.
    S('secret-card', [plan, [`Promise.all([import('/secretcard.js'), import('/i18n.js')]).then(([{ askSecretCard }, { t }]) => { const m = document.querySelector('#modal'); askSecretCard({ name: 'MY_API_KEY', why: 'To send the test request to the shop.', url: 'https://example.com/keys', file: '.env', shared: true }, { esc: String, T: t, ic: (n, c = '') => '<svg class="ic ' + c + '"><use href="#i-' + n + '"/></svg>', closeModal: () => {}, openModal: (html, then) => { m.innerHTML = html; document.querySelector('#modal-backdrop').classList.remove('hidden'); then(m); } }); })`, 600]], '#modal'),
  ];
  for (const st of states) {
    if (only.length && !only.includes(st.name)) continue;
    await load(URL);
    for (const [js, wait] of st.steps) { await exec(js).catch((e) => console.log('step error', e.message)); await sleep(wait); }
    if (process.env.AU_SHOT) await shot(path.join(__dirname, `state-${st.name}.png`), { x: 0, y: 0, width: 1280, height: 820 });
    const res = await auditAll(st.root);
    const txt = fmt(res, all);
    console.log(`=== ${st.name}: ${res.length} boxes${txt ? '\n' + txt : ' (all within one pixel)'}`);
  }
};
