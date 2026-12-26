// The window you asked for last stays (public/windowturn.js). Many windows ask the server for something before they are drawn,
// so a slow one could come up after a newer one and cover it; in Customizations the window jumped back to the tab before.
// Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8').replace(/\r\n/g, '\n');
// The page's modules name each other from the page's root ('/i18n.js'): here they get their place on the disk, one by one.
const urls = new Map();
function load(file) {
  if (urls.has(file)) return urls.get(file);
  const full = path.join(PUBLIC, file); const src = fs.readFileSync(full, 'utf8'); urls.set(file, pathToFileURL(full).href); // (also for two files that need each other)
  if (!/from '\//.test(src)) return urls.get(file);
  const own = src.replace(/from '\/([\w./-]+)'/g, (_, f) => `from '${load(f)}'`).replace(/from '\.\/([\w./-]+)'/g, (_, f) => `from '${pathToFileURL(path.join(path.dirname(full), f)).href}'`);
  urls.set(file, `data:text/javascript;charset=utf-8,${encodeURIComponent(own).replaceAll("'", '%27')}`); return urls.get(file);
}
// A click, as the page's own listener hears it.
const heard = {}; globalThis.addEventListener = (what, fn) => { (heard[what] ||= []).push(fn); }; const click = () => heard.click.forEach((fn) => fn());

test('a slow window gives way to the one asked for after it, but not to one that only draws itself again', async () => {
  const { windowTurn } = await import(load('windowturn.js'));
  click(); const slow = windowTurn(); assert.equal(slow(), true);
  windowTurn(); assert.equal(slow(), true, 'something was drawn again without a click: the slow one may still open');
  click(); assert.equal(slow(), true, 'a click that opens nothing changes nothing');
  const next = windowTurn(); assert.equal(slow(), false, 'another window was asked for'); assert.equal(next(), true);
});

test('Customizations: the tab clicked last stays, also when an earlier one answers later', async () => {
  const { createCustomizationsUi } = await import(load('customizationsui.js'));
  const waiting = []; const shown = []; const nothing = () => {};
  const element = () => ({ onclick: null, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => element(), querySelectorAll: () => [], append() {}, dataset: {} });
  const api = (url) => (String(url).startsWith('/api/customizations') ? new Promise((ok) => { waiting.push(() => ok({ skills: [], rules: [], mcpServers: [], agents: [], hooks: [], rea: {} })); }) : Promise.resolve({ plugins: [], marketplaces: [], mods: [] }));
  const { openCustomizationsModal } = createCustomizationsUi({
    ...Object.fromEntries(['agoText', 'closeModal', 'confirmDialog', 'formDialog', 'loadMcpTools', 'loadReaTools', 'openModels', 'openSkills', 'putSettings', 'skillDoctor', 'sourceLabel', 'toast', 'undoToast', 'wireRemovals', 'backdropCloses'].map((k) => [k, nothing])),
    $: () => element(), DOWNLOAD_RE: /x^/, api, esc: String, hookLists: new Map(), modalShows: () => true, mods: { list: () => [], tab: () => '' }, skillTraits: () => '', wsName: String, live: {},
    state: { current: null, settings: { defaultWorkspace: '' }, rtkFound: false, customizations: null }, openModal: (html) => { shown.push(/data-ctab="(\w+)" class="on"/.exec(html)?.[1]); },
  });
  click(); const first = openCustomizationsModal('rules'); click(); const second = openCustomizationsModal('agents'); assert.equal(waiting.length, 2);
  waiting[1](); await second; waiting[0](); await first;
  assert.deepEqual(shown, ['agents']);
});

// Every window that loads first takes its turn before it asks, and looks again before it opens.
const WINDOWS = {
  'app.js': ['openWorkspacePicker'], 'automationsui.js': ['openAutomations'], 'customizationsui.js': ['openCustomizationsModal'], 'envpane.js': ['envList'], 'filesmore.js': ['openBranchDiff'],
  'gitpane.js': ['openBranches', 'openStashes'], 'memorywindow.js': ['openMemory'], 'modelsources.js': ['openLocalEnginesModal', 'openProviderSignInModal', 'openPricesModal'], 'modelswindow.js': ['openModels'],
  'pluginsui.js': ['browseMarketplace'], 'projectpanel.js': ['commitDialog', 'changesModal'], 'rewind.js': ['openRewind'], 'settingsmore.js': ['openStorageModal', 'openWebhooksModal', 'openTrustModal'],
  'settingspanes.js': ['openLanguagePicker'], 'toolswindow.js': ['openTools'], 'trashview.js': ['openTrash'], 'viewers.js': ['openFileAt', 'openTurnDiff'],
};
test('every window that loads something first takes its turn', () => {
  for (const [file, names] of Object.entries(WINDOWS)) {
    const src = read(file);
    for (const name of names) {
      const from = src.search(new RegExp(`async function ${name}\\(`)); assert.ok(from >= 0, `${file} ${name}`);
      const body = src.slice(from); const upTo = body.search(/openModal\(/); const before = body.slice(0, upTo);
      const [turn, wait, look] = [before.indexOf('= windowTurn()'), before.search(/\bawait\b/), before.lastIndexOf('if (!still()) return;')];
      assert.ok(turn > 0 && wait > turn && look > wait, `${file} ${name}: takes its turn, waits, looks again`);
    }
  }
  assert.match(read('app.js'), /function openModal\([^\n]*\n {2}windowTurn\(\);/, 'a window that needs no answer counts as well');
});
