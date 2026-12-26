// The Customizations window shows the tab you clicked last (public/customizationsui.js). Each tab asks the server first, so
// one that was asked for earlier could answer later, and the window jumped back to it. Here the first tab answers after the
// second. Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
// The page's modules name each other from the page's root ('/i18n.js'): here they get their place on the disk, one by one.
const urls = new Map();
function load(file) {
  if (urls.has(file)) return urls.get(file);
  const full = path.join(PUBLIC, file); const src = fs.readFileSync(full, 'utf8');
  if (!/from '\//.test(src)) { urls.set(file, pathToFileURL(full).href); return urls.get(file); }
  urls.set(file, pathToFileURL(full).href); // (two files that need each other)
  const own = src.replace(/from '\/([\w./-]+)'/g, (_, f) => `from '${load(f)}'`).replace(/from '\.\/([\w./-]+)'/g, (_, f) => `from '${pathToFileURL(path.join(path.dirname(full), f)).href}'`);
  urls.set(file, `data:text/javascript;charset=utf-8,${encodeURIComponent(own)}`); return urls.get(file);
}

test('the tab clicked last stays, also when an earlier one answers later', async () => {
  const { createCustomizationsUi } = await import(load('customizationsui.js'));
  const waiting = []; const shown = []; const nothing = () => {}; const any = new Proxy({}, { get: (_, k) => (k === 'state' ? undefined : nothing) });
  const element = () => ({ onclick: null, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => element(), querySelectorAll: () => [], append() {}, dataset: {} });
  const api = (url) => (String(url).startsWith('/api/customizations') ? new Promise((ok) => { waiting.push(() => ok({ skills: [], rules: [], mcpServers: [], agents: [], hooks: [], rea: {} })); }) : Promise.resolve({ plugins: [], marketplaces: [], mods: [] }));
  const { openCustomizationsModal } = createCustomizationsUi({
    ...Object.fromEntries(['agoText', 'closeModal', 'confirmDialog', 'formDialog', 'loadMcpTools', 'loadReaTools', 'openModels', 'openSkills', 'putSettings', 'skillDoctor', 'sourceLabel', 'toast', 'undoToast', 'wireRemovals', 'backdropCloses'].map((k) => [k, any[k]])),
    $: () => element(), DOWNLOAD_RE: /x^/, api, esc: String, hookLists: new Map(), modalShows: () => true, mods: { list: () => [], tab: () => '' }, skillTraits: () => '', wsName: String, live: {},
    state: { current: null, settings: { defaultWorkspace: '' }, rtkFound: false, customizations: null }, openModal: (html) => { shown.push(/data-ctab="(\w+)" class="on"/.exec(html)?.[1]); },
  });
  const first = openCustomizationsModal('rules'); const second = openCustomizationsModal('agents'); assert.equal(waiting.length, 2);
  waiting[1](); await second; waiting[0](); await first;
  assert.equal(shown.at(-1), 'agents');
});
