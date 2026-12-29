// Bug sweep Round 4 (Group 2): browserpane.js, settingspanes.js, customizationsui.js, setup.js, envpane.js, gitpane.js.
// Run: node --test scripts/checks/bug-sweep-r4-panes-settings.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const PUBLIC = path.join(ROOT, 'public');
const readPub = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8').replace(/\r\n/g, '\n');

const urls = new Map();
function loadPub(file) {
  if (urls.has(file)) return urls.get(file);
  const full = path.join(PUBLIC, file);
  const src = fs.readFileSync(full, 'utf8');
  urls.set(file, pathToFileURL(full).href);
  if (!/from ['"]\//.test(src) && !/from ['"]\.\//.test(src)) return urls.get(file);
  const own = src
    .replace(/from '\/([\w./-]+)'/g, (_, f) => `from '${loadPub(f)}'`)
    .replace(/from '\.\/([\w./-]+)'/g, (_, f) => `from '${loadPub(path.relative(PUBLIC, path.join(path.dirname(full), f)).replace(/\\/g, '/'))}'`);
  urls.set(file, `data:text/javascript;charset=utf-8,${encodeURIComponent(own).replaceAll("'", '%27')}`);
  return urls.get(file);
}

const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

test('browserpane urlHtml handles uppercase hosts and userinfo without garbling the path', () => {
  const src = readPub('browserpane.js');
  const start = src.indexOf('function urlHtml(url)');
  const end = src.indexOf('// ------------------------------------------------------------------ controls', start);
  const urlHtml = new Function('C', `${src.slice(start, end)}; return urlHtml;`)({ esc: escHtml });

  assert.equal(
    urlHtml('https://EXAMPLE.COM/foo?bar=1#top'),
    '<span class="br-u-host">example.com</span><span class="br-u-dim">/foo?bar=1#top</span>',
    'uppercase host must not make indexOf return -1 and duplicate the hostname'
  );
  assert.equal(
    urlHtml('https://example.com@example.com/secret'),
    '<span class="br-u-host">example.com</span><span class="br-u-dim">/secret</span>',
    'userinfo matching host must not corrupt rest path'
  );
  assert.equal(
    urlHtml('https://www.example.com/'),
    '<span class="br-u-host">example.com</span><span class="br-u-dim"></span>'
  );
});

test('browserpane guards external window.open protocol, devStart chat switch, and frameTick disconnect', () => {
  const src = readPub('browserpane.js');
  const extIdx = src.indexOf("if (it.key === 'external')");
  const extLine = src.slice(extIdx, src.indexOf('\n', extIdx));
  assert.match(extLine, /https\?:|safe|openExternal|siteKind/, 'external open must validate http(s) protocol');

  const devStartIdx = src.indexOf('async function devStart(name)');
  const devStartBody = src.slice(devStartIdx, src.indexOf('async function devStop', devStartIdx));
  assert.match(devStartBody, /C\.chat\(\)\?\.id === chat\.id/, 'devStart must not navigate a different chat after switching');

  const tickIdx = src.indexOf('async function frameTick()');
  const tickBody = src.slice(tickIdx, src.indexOf('const nudgeFrame', tickIdx));
  assert.match(tickBody, /await res\.blob\(\)[\s\S]{0,120}!alive\(\)|!pic\.isConnected/, 'frameTick must bail before creating blob URL when pane closed mid-fetch');
});

test('settingspanes fixes mountSandbox confirm reopen, Obsidian check race, language picker lock, GitHub seq, and removeProvider catch', () => {
  const src = readPub('settingspanes.js');

  const obsIdx = src.indexOf('function mountObsidianTab(el)');
  const obsBody = src.slice(obsIdx, src.indexOf('async function openLanguagePicker', obsIdx));
  assert.match(obsBody, /!status\.isConnected\s*\|\|\s*inp\.value\.trim\(\)\s*!==\s*dir/, 'Obsidian vault check must ignore stale responses');

  const langIdx = src.indexOf('const choose = async (code)');
  const langBody = src.slice(langIdx, src.indexOf('for (const b of items)', langIdx));
  assert.match(langBody, /try\s*\{[\s\S]*setLanguage[\s\S]*\}\s*catch/, 'language picker choose must catch errors');

  const ghIdx = src.indexOf('function mountGitHubSettings(el)');
  const ghBody = src.slice(ghIdx, src.indexOf('const ideUi =', ghIdx));
  assert.match(ghBody, /seq/, 'mountGitHubSettings refresh must guard stale responses with a sequence counter');
  assert.match(ghBody, /clearGh[\s\S]{0,180}try\s*\{[\s\S]*putSettings[\s\S]*\}\s*catch/, 'clearGh must catch putSettings errors');

  const remIdx = src.indexOf('async function removeProvider(id)');
  const remBody = src.slice(remIdx, src.indexOf('function obsidianTabHtml', remIdx));
  assert.match(remBody, /try\s*\{[\s\S]*\/api\/settings[\s\S]*\}\s*catch/, 'removeProvider must catch API errors');

  const sbxIdx = src.indexOf('function mountSandbox(el)');
  const sbxBody = src.slice(sbxIdx);
  assert.match(sbxBody, /confirmDialog[\s\S]{0,600}openSettings\('permissions'\)/, 'mountSandbox must reopen Settings -> Permissions after confirmDialog');
});

test('customizationsui reverts failed toggles, catches API errors, guards missing MCP entry, and dedupes OAuth polls', async () => {
  const src = readPub('customizationsui.js');
  const plugIdx = src.indexOf("el.querySelectorAll('[data-plugin-toggle]')");
  const plugLine = src.slice(plugIdx, plugIdx + 350);
  assert.match(plugLine, /catch[\s\S]*sw\.checked\s*=\s*!sw\.checked/, 'plugin toggle must revert switch on API error');

  const modIdx = src.indexOf("el.querySelectorAll('[data-mod-toggle]')");
  const modLine = src.slice(modIdx, modIdx + 350);
  assert.match(modLine, /catch[\s\S]*sw\.checked\s*=\s*!sw\.checked/, 'mod toggle must revert switch on API error');

  const skillIdx = src.indexOf("el.querySelectorAll('[data-skill-toggle]')");
  const skillLine = src.slice(skillIdx, skillIdx + 350);
  assert.match(skillLine, /catch[\s\S]*sw\.checked\s*=\s*!sw\.checked/, 'skill toggle must revert switch on API error');

  const mcpConnIdx = src.indexOf("el.querySelectorAll('[data-mcp-connect]')");
  const mcpConnBlock = src.slice(mcpConnIdx, src.indexOf('wireRemovals(el, ws, post);', mcpConnIdx));
  assert.match(mcpConnBlock, /if \(!m\) return;/, 'MCP connect/trust/edit must guard missing server entry');

  const oauthIdx = src.indexOf("el.querySelectorAll('[data-mcp-signin]')");
  const oauthBlock = src.slice(oauthIdx, src.indexOf("el.querySelectorAll('[data-mcp-signout]')", oauthIdx));
  assert.match(oauthBlock, /oauthPoll|pollGen/, 'MCP OAuth sign-in must deduplicate concurrent polling loops');
});

test('setup.js validates s.page URLs safely, guards renderGuides async race, and handles unknown GROUP ids', () => {
  const src = readPub('setup.js');
  const rowIdx = src.indexOf('function rowHtml(s, job)');
  const rowBody = src.slice(rowIdx, src.indexOf('function renderInstall', rowIdx));
  assert.doesNotMatch(rowBody, /new URL\(s\.page\)\.host/, 'rowHtml must not call raw unguarded new URL(s.page).host');
  assert.match(src, /https\?:\$/i, 'setup.js must restrict external s.page links to http/https');

  const rgIdx = src.indexOf('async function renderGuides(el)');
  const rgBody = src.slice(rgIdx, src.indexOf('let pullTimer', rgIdx));
  assert.match(rgBody, /if \(page\(\) !== 'guides' \|\| guideTab !==/, 'renderGuides must check page and tab after awaiting ollama info');

  const goneIdx = src.indexOf('function renderGone(el)');
  const goneBody = src.slice(goneIdx, src.indexOf('// ---------------------------------------------------------------- start', goneIdx));
  assert.match(goneBody, /GROUP\[g\.id\]\?\.\[0\]/, 'renderGone must guard unknown GROUP id');
});

test('envpane.js uses windowTurn in openDoctorModal, re-enables failed discover buttons, and checks modal connection after awaits', () => {
  const src = readPub('envpane.js');

  const docIdx = src.indexOf('export async function openDoctorModal(ctx)');
  const docBody = src.slice(docIdx);
  assert.match(docBody, /windowTurn\(\)/, 'openDoctorModal must use windowTurn() to guard against reopened modals');

  const discIdx = src.indexOf('async function fillDiscover');
  const discBody = src.slice(discIdx, src.indexOf('// ---- create / edit', discIdx));
  assert.match(discBody, /(?:b|btn)\.disabled = false/, 'failed discover add button must be re-enabled on error');

  const curIdx = src.indexOf("const cur = el.querySelector('[data-ev=current]');");
  const curBody = src.slice(curIdx, curIdx + 450);
  assert.match(curBody, /if \(!el\.isConnected\) return;/, 'Save Current Folder must not reopen modal if closed while discovering');

  const browseIdx = src.indexOf("const b = el.querySelector('[data-ee=browse]');");
  const browseBody = src.slice(browseIdx, browseIdx + 700);
  assert.match(browseBody, /!el\.isConnected/, 'envEdit browse/add-folder must check modal is still connected after pickFolder');
});

test('gitpane fill() does not re-expand placeholders inside substituted values', () => {
  const src = readPub('gitpane.js');
  const m = src.match(/const MARK = [\s\S]*?const fill = [^\n]+/);
  assert.ok(m, 'MARK and fill found');
  const { MARK, fill } = new Function(`${m[0]}; return { MARK, fill };`)();
  const out = fill(escHtml, `Merge ${MARK(0)} into ${MARK(1)}`, `<span>feat/${MARK(1)}</span>`, '<span>main</span>');
  assert.equal(out, `Merge <span>feat/${MARK(1)}</span> into <span>main</span>`, 'value containing ⟦1⟧ must not be replaced by arg 1');
});

test('gitpane validates external URLs, fixes copy error toast, guards detached DOM & auth/watch races, and retries failed stashes', () => {
  const src = readPub('gitpane.js');

  assert.doesNotMatch(src, /window\.open\((?:b\.dataset\.url|p\.url|i\.url|run\.url|repo\.url)/, 'all GitHub external window.open calls must go through an http(s) URL validator');
  assert.doesNotMatch(src, /T\('Couldn’t copy'\),\s*false\)/, 'failed clipboard copy must pass error flag !ok to toast, not false');

  const rgIdx = src.indexOf('export async function renderGit(box, ctx)');
  const rgBody = src.slice(rgIdx, src.indexOf('// ---- branches', rgIdx));
  assert.match(rgBody, /if \(!box\.isConnected\) return st;/, 'renderGit must bail if box disconnected while fetching status/diffs');

  const stashIdx = src.indexOf('showBtn.onclick = async () => {');
  const stashBody = src.slice(stashIdx, stashIdx + 600);
  assert.match(stashBody, /delete view\.dataset\.loaded/, 'stash show must clear loaded flag on error so user can retry');

  const authIdx = src.indexOf('async function ghAuth(ctx, s, force = false)');
  const authBody = src.slice(authIdx, authIdx + 500);
  assert.match(authBody, /authSeq/, 'ghAuth must guard against stale overlapping status responses');
});
