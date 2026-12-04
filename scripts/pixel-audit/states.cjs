// Whole-app pass: every screen/menu/modal state, each audited on a fresh load.
const path = require('path');
const URL = 'http://127.0.0.1:7790/';
module.exports = async ({ load, exec, sleep, auditAll, fmt, shot }) => {
  const only = (process.env.AU_ONLY || '').split(',').filter(Boolean);
  const all = process.env.AU_ALL === '1';
  const S = (name, steps, root = 'body') => ({ name, steps, root });
  const click = (sel, wait = 500) => [`document.querySelector(${JSON.stringify(sel)})?.click()`, wait];
  const plan = click('[data-open-id="tplan-0001"]', 700);
  const reveal = [`(() => { const s = document.createElement('style'); s.textContent = '.proj-chat .pc-del{display:grid !important} .proj-chat .age{display:none !important} .proj-actions{opacity:1 !important} .msg .meta{opacity:1 !important}'; document.head.append(s); })()`, 100];
  const states = [
    S('home', [click('#new-chat', 700)]),
    S('chat', [plan, reveal]),
    S('panel-tasks', [plan, click('#toggle-panel', 600)], '#side-panel'),
    S('panel-artifacts', [plan, click('#toggle-panel', 400), click('[data-aux="artifacts"]')], '#side-panel'),
    S('panel-agents', [plan, click('#toggle-panel', 400), click('[data-aux="subagents"]')], '#side-panel'),
    S('panel-terms', [plan, click('#toggle-panel', 400), click('[data-aux="tasks"]')], '#side-panel'),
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
    S('settings-tab3', [click('#open-settings', 600), [`document.querySelectorAll('#modal .tabs button')[2]?.click()`, 500]], '#modal'),
    S('settings-tab4', [click('#open-settings', 600), [`document.querySelectorAll('#modal .tabs button')[3]?.click()`, 500]], '#modal'),
    S('keys', [click('#open-settings', 600), click('#s-keys', 600)], '#keys-modal'),
    // Edited: a changed row (reset button shown), two actions on Ctrl+K (red), one turned off, one recording.
    // (A click within 400 ms of a recorded key is ignored on purpose, hence the waits.)
    ...(() => {
      const press = (a, init) => [`(() => { const c = document.querySelector('[data-key="${a}"]'); c.click(); c.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...${JSON.stringify(init)} })); })()`, 600];
      return [S('keys-edited', [click('#open-settings', 600), click('#s-keys', 600), press('findInPage', { key: 'k', ctrlKey: true }), press('rewind', { key: 'Backspace' }), press('fast', { key: 'Control', ctrlKey: true })], '#keys-modal')];
    })(),
    S('customizations', [click('#open-customizations', 900)], '#modal'),
    S('memory', [click('#open-memory', 700)], '#modal'),
    S('automations', [click('#open-automations', 700)], '#modal'),
    S('models', [click('#open-models', 900)], '#modal'),
    S('transfer', [click('#open-transfer', 700)], '#modal'),
    S('tooltip', [plan, [`(() => { const b = document.querySelector('#nav-search'); b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); })()`, 900]], '.tip'),
    S('winctl', [plan], '#win-ctl'),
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
