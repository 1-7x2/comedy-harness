// Export All and Import All in Comedy Chat say the same as in Comedy Harness, with Comedy Chat's own name and without what only a
// PC has: every step of both windows is read, with a file that comes from a PC. What the user found on 2026-12-28: "custom
// instructions" in one, "instructions" in the other. Run: node --test scripts/checks/comedy-chat-export-import.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../../android/dev.mjs';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { lockKeys } from '../../lib/everything.js';
import { findBrowser } from '../../lib/shot.js';
import { createZipWriter } from '../../lib/ziparchive.js';
import { phoneWord } from '../../public/phone.js';
import { readCatalog } from '../i18n/build.mjs';
import { askPage } from './fixtures/page-ready.mjs';

const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-chat-ev-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });

// Every text of the two windows, and every answer of the server they show
const texts = () => { const src = ['public/everythingwindow.js', 'lib/everything.js'].map(read).join('\n').replace(/\\'/g, '’'); return [...new Set(readCatalog().values())].filter((t) => t.length > 3 && src.includes(`'${t.replace(/'/g, '’')}'`)); };
// Only in the parts a phone doesn't have: a vault, the folder with files, what can run programs, a browser's own download
const PC_ONLY = new Set(['Vault', '{0} put beside yours', 'There is no folder window on this PC', 'No vault was found on this PC', 'Pick a vault first, or turn Obsidian Notes off.', 'Pick a vault, and the notes and folders to take along', 'Pick a Folder…', 'Show in Folder', 'The download is complete. Your browser shows where it is.', 'Into the Comedy Harness folder in Documents', 'A vault you have already, or a new folder.', 'It brings what can run programs on this PC: {0}. Only import a file you made yourself.', 'That folder isn’t in the vault.', 'That folder can’t be opened.', 'Pick the folder the notes go to.', 'No note or folder is called that', 'This folder is empty', 'It leads out of its folder', '1 plugin', '{0} plugins', '1 MCP server', '{0} MCP servers', '1 hook', '{0} hooks', '1 automation', '{0} automations', 'It doesn’t say which folder it is about']);
const WRONG = /\bthis PC\b|\b[Cc]lick|\b[Ff]olders?\b|\b[Pp]rojects?\b|\b[Pp]lugins?\b|\b[Hh]ooks?\b|\b[Aa]utomations?\b|\bMCP\b|\b[Vv]ault|\bput beside\b/;
const OWN = /Comedy Harness (?!on your PC)/; // (the app itself is Comedy Chat there)

test('every text of the two windows fits Comedy Chat', () => {
  const list = texts(); assert.ok(list.length > 60, `${list.length}`);
  for (const t of list.filter((x) => !PC_ONLY.has(x))) { const p = phoneWord(t) ?? t; assert.doesNotMatch(p, WRONG, t); assert.doesNotMatch(p, OWN, t); }
  for (const t of PC_ONLY) assert.ok(list.includes(t), `${t}: not in these windows any more`);
});

test('what is in “Settings” has the same names in both, in every language', () => {
  const pc = 'Personalization, instructions, projects, automations, plugins, your own agents and hooks'; const phone = phoneWord(pc); assert.match(phone, /^Personalization, instructions and /);
  const en = readCatalog(); const at = (t) => [...en].find(([, x]) => x === t)[0];
  for (const l of ['de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']) {
    const c = readCatalog(l); const words = (t) => c.get(at(t)).split(/\s*[,、，]\s*/); const [a, b] = words(pc); const mine = words(phone); assert.equal(mine[0], a, l);
    assert.ok(mine[1] === b || mine[1].startsWith(`${b} `) || mine[1].startsWith(b), `${l}: ${b} / ${mine[1]}`);
  }
});

test('Comedy Chat, step by step, with a file from a PC', { timeout: 240000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const now = Date.now(); const chat = (id, title) => ({ id, title, created: now, updated: now, mode: 'chat', messages: [{ id: 'u', role: 'user', content: 'Hello', ts: now }] });
  const zip = async (name, files) => { const f = path.join(tmp, name); const z = createZipWriter(fs.createWriteStream(f)); for (const [n, d] of Object.entries(files)) await z.add({ name: n, data: typeof d === 'string' ? d : JSON.stringify(d) }); await z.end(); return fs.readFileSync(f).toString('base64'); };
  const about = { format: 'comedy-harness-everything', version: 1, app: 'Comedy Harness 1.0.64', exportedAt: new Date(now).toISOString(), from: { platform: 'win32', home: 'C:\\Users\\Ada', files: 'C:\\Users\\Ada\\Documents\\Comedy Harness', data: 'C:\\Users\\Ada\\data' }, keys: 1 };
  const fromPc = await zip('pc.zip', {
    'comedy-harness.json': about, 'settings/settings.json': { language: 'en', instructions: 'Keep it short.', automations: [{ id: 'a', name: 'Water the beds', enabled: true }], customizations: { mcpServers: [{ name: 'shop', url: 'http://127.0.0.1:9/mcp' }] } },
    'settings/keys.json': await lockKeys({ apiKeys: { openai: 'sk-from-the-pc-1' } }, 'correct horse', { N: 16384, r: 8, p: 1 }), 'own/hooks.json': { hooks: { afterTool: [{ command: 'echo hi' }] } },
    'settings/plugins.json': { plugins: { hats: { version: '1.0.0', description: 'Hats', source: 'me/hats', kind: 'plugin', enabled: true } }, marketplaces: [] }, 'settings/plugins/hats/plugin.json': { name: 'hats', version: '1.0.0', description: 'Hats' }, 'settings/plugins/hats/commands/hat.md': 'A hat',
    'memory/memory.json': { savedInfo: [{ id: 's1', text: 'Works as a gardener', created: 5 }], memories: [] }, 'chats/sessions/pc1.json': chat('pc1', 'From the PC'), 'files/Images/hat.png': 'png',
  });
  const newer = await zip('newer.zip', { 'comedy-harness.json': { ...about, version: 99 } });
  const home = path.join(tmp, 'phone'); const data = path.join(home, 'data'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ language: 'en', localEngineScan: false, ollamaUrl: 'http://127.0.0.1:9', apiKeys: { groq: 'gsk-on-the-phone' }, updateCheck: false, autoTitle: false, projectsSeeded: true })); fs.writeFileSync(path.join(data, 'sessions', 'mine1.json'), JSON.stringify(chat('mine1', 'Risotto')));
  const app = await serve({ home }); closers.push(() => app.close()); const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profile'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy());
  await engine.op('s', 'open', { url: `http://127.0.0.1:${app.port}/` }); await engine.op('s', 'resize', { width: 412, height: 915 });
  const js = async (code) => (await askPage(engine, 's', `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f); };
    const said = () => $('#modal').innerText.replace(/\\n+/g, ' | '); const back = async () => { for (let i = 0; i < 6 && window.__comedyBack(); i++) await pause(120); };
    const give = async (b64) => { const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([buf], 'all.zip', { type: 'application/zip' })); const i = await until(() => $('#modal input[type=file]')); i.files = dt.files; i.dispatchEvent(new Event('change')); }; ${code} })()`, { ms: 100000 })).value;
  const steps = {}; const step = async (name, code) => { steps[name] = await js(code); if (process.env.SHOW) console.log(`\n== ${name}\n${steps[name]}`); assert.doesNotMatch(steps[name], WRONG, name); assert.doesNotMatch(steps[name].replace('Windows · Comedy Harness 1.0.64', ''), OWN, name); };
  await js("await until(() => window.__engineMs && $('#open-settings')?.onclick && !$('#boot')); return 1;");
  await step('Export All', "$('#export-all').click(); await until(() => $$('.ev-part').length); for (const s of $$('.ev-part [data-part]')) if (!s.checked) s.click(); await pause(300); return said();");
  assert.match(steps['Export All'], /Everything Comedy Chat has on this phone/); assert.match(steps['Export All'], /Personalization, instructions and what you chose in Settings/); assert.match(steps['Export All'], /API Keys and Sign-Ins/);
  await step('no password', "$('#modal [data-x=go]').click(); await until(() => $('.ev-err').textContent); return said();");
  await step('exported', "$('#ev-pass').value = 'correct horse'; $('#modal [data-x=go]').click(); await until(() => $('.ev-done')); return said();"); assert.match(steps.exported, /On the other phone, or in Comedy Harness on your PC, pick Import All\./);
  await step('Import All', "await back(); $('#import-all').click(); await until(() => $('.drop-zone')); await pause(200); return said();"); assert.match(steps['Import All'], /Tap to choose the file/);
  await step('no file from Export All', `await give('${Buffer.from('hello').toString('base64')}'); await until(() => $('.ev-err')?.textContent); return said();`);
  await step('from a newer version', `await give('${newer}'); await until(() => /newer/.test($('.ev-err')?.textContent)); return said();`); assert.match(steps['from a newer version'], /Update Comedy Chat first/);
  await step('what is in it', `await give('${fromPc}'); await until(() => $$('.ev-part').length); for (const s of $$('.ev-part [data-part]')) if (!s.checked) s.click(); await pause(300); return said();`); assert.match(steps['what is in it'], /Windows · Comedy Harness 1\.0\.64/); assert.doesNotMatch(steps['what is in it'], /Files \|/);
  await step('a wrong password', "$('#ev-pass').value = 'wrong horse'; $('#modal [data-x=go]').click(); await until(() => $('.ev-err').textContent); return said();");
  await step('imported', "$('#ev-pass').value = 'correct horse'; $('#modal [data-x=go]').click(); await until(() => $('#modal [data-x=again]')); return said();"); assert.match(steps.imported, /Imported/); assert.match(steps.imported, /Comedy Chat loads again when you press Done/); assert.match(steps.imported, /Now the ones from the file/);
  // Its own file says which app made it
  const { openZip } = await import('../../lib/ziparchive.js'); const own = await openZip(path.join(home, 'saved', fs.readdirSync(path.join(home, 'saved'))[0])); const e = own.entries.find((x) => x.name === 'comedy-harness.json'); assert.match(JSON.parse((await own.read(e)).toString()).app, /^Comedy Chat \d/); await own.close();
});
