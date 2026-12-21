// Tool parity between the app and the terminal (roadmap item 93): the app's catalog (TOOL_DEFS in public/app.js,
// with the tools assigned and spread in after it) and the terminal's (CLI_TOOL_DEFS in cli.js) offer the same tools.
// A tool in one place only fails this check unless public/toolparity.js lists it with a reason (a tool that needs
// the app's window is fine there). REA, MCP and extension tools join both surfaces at run time the same way, so
// they are not part of this.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { studioToolDefs } from '../../public/studio.js';
import { NOTE_TOOL_DEFS } from '../../public/notes.js';
import { VIDEO_TOOL_DEFS } from '../../public/plugins/videotools.js';
import { VIEW_IMAGE_TOOL } from '../../public/lookback.js';
import { FIND_IMAGES_TOOL } from '../../public/webpics.js';
import { APP_ONLY, TERMINAL_ONLY } from '../../public/toolparity.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const cli = fs.readFileSync(path.join(ROOT, 'cli.js'), 'utf8');

// The app: the literal keys of TOOL_DEFS, its two computed keys, the TOOL_DEFS.<name> = assignments after it, and
// the catalogs Object.assign spreads in (studio, notes, extra tools, video).
const appAt = app.indexOf('const TOOL_DEFS = {');
const appBlock = app.slice(appAt, app.indexOf('\n};', appAt));
const appNames = new Set([
  ...[...appBlock.matchAll(/^ {2}([a-z_0-9]+): \{/gm)].map((m) => m[1]),
  ...[...app.matchAll(/^TOOL_DEFS\.([a-z_0-9]+) =/gm)].map((m) => m[1]),
  VIEW_IMAGE_TOOL, FIND_IMAGES_TOOL,
  ...Object.keys(studioToolDefs({})), ...Object.keys(NOTE_TOOL_DEFS),
  ...EXTRA_TOOL_DEFS.map((t) => t.name), ...Object.keys(VIDEO_TOOL_DEFS),
]);

// The terminal: the literal { name: '…' } entries, the view_chat_image entry by its constant, and the spreads
// (studio minus the ones it filters out, notes, extra tools minus the ones it filters out). The filter lists are
// read from the source, so a change there changes this check's answer too.
const cliAt = cli.indexOf('const CLI_TOOL_DEFS = [');
const cliBlock = cli.slice(cliAt, cli.indexOf('\n];', cliAt));
const filterList = (re) => { const m = cliBlock.match(re); return m ? [...m[1].matchAll(/'([a-z_0-9]+)'/g)].map((x) => x[1]) : []; };
const studioOff = filterList(/studioToolDefs\(\{\}\)\)\.filter\(\(\[n\]\) => !\[([^\]]*)\]/);
const extraOff = filterList(/EXTRA_TOOL_DEFS\.filter\(\(t\) => !\[([^\]]*)\]/);
const cliNames = new Set([
  ...[...cliBlock.matchAll(/^ {2}\{ name: '([a-z_0-9]+)'/gm)].map((m) => m[1]),
  VIEW_IMAGE_TOOL,
  ...Object.keys(studioToolDefs({})).filter((n) => !studioOff.includes(n)),
  ...Object.keys(NOTE_TOOL_DEFS),
  ...EXTRA_TOOL_DEFS.filter((t) => !extraOff.includes(t.name)).map((t) => t.name),
]);

test('the catalogs are read the way the surfaces build them', () => {
  assert.ok(appAt > 0 && cliAt > 0 && appBlock.length > 1000 && cliBlock.length > 1000);
  assert.match(appBlock, /\[VIEW_IMAGE_TOOL\]: \{/); assert.match(appBlock, /\[FIND_IMAGES_TOOL\]: \{/);
  assert.match(app, /Object\.assign\(TOOL_DEFS, studioToolDefs/); assert.match(app, /Object\.assign\(TOOL_DEFS, VIDEO_TOOL_DEFS\)/);
  assert.match(cliBlock, /studioToolDefs\(\{\}\)/); assert.match(cliBlock, /Object\.entries\(NOTE_TOOL_DEFS\)/); assert.match(cliBlock, /\.\.\.EXTRA_TOOL_DEFS(?:\.filter|,)/); // every extra tool, or all but a written list
  assert.ok(appNames.size > 90 && cliNames.size > 90, `${appNames.size} app tools, ${cliNames.size} terminal tools`);
  for (const n of ['read_file', 'find_tool', 'delegate_task', 'wrap_up', 'mark_chapter', 'listen_to_sound', VIEW_IMAGE_TOOL, FIND_IMAGES_TOOL]) {
    assert.ok(appNames.has(n), `${n} in the app catalog`); assert.ok(cliNames.has(n), `${n} in the terminal catalog`);
  }
});

test('every tool is in both surfaces, or listed with a reason in public/toolparity.js', () => {
  const appOnly = [...appNames].filter((n) => !cliNames.has(n)).sort();
  const cliOnly = [...cliNames].filter((n) => !appNames.has(n)).sort();
  for (const n of appOnly) assert.ok(typeof APP_ONLY[n] === 'string' && APP_ONLY[n].trim().length >= 20, `${n} is in the app only: bring it to the terminal, or write why not in APP_ONLY (public/toolparity.js)`);
  for (const n of cliOnly) assert.ok(typeof TERMINAL_ONLY[n] === 'string' && TERMINAL_ONLY[n].trim().length >= 20, `${n} is in the terminal only: bring it to the app, or write why not in TERMINAL_ONLY (public/toolparity.js)`);
});

test('the exception lists do not rot: every entry is still one-sided, with a real reason', () => {
  for (const [n, why] of Object.entries(APP_ONLY)) {
    assert.ok(typeof why === 'string' && why.trim().length >= 20, `${n}: the reason must say why the terminal does not have it`);
    assert.ok(appNames.has(n) && !cliNames.has(n), `${n} is listed in APP_ONLY but is no longer app-only: remove it from public/toolparity.js`);
  }
  for (const [n, why] of Object.entries(TERMINAL_ONLY)) {
    assert.ok(typeof why === 'string' && why.trim().length >= 20, `${n}: the reason must say why the app does not have it`);
    assert.ok(cliNames.has(n) && !appNames.has(n), `${n} is listed in TERMINAL_ONLY but is no longer terminal-only: remove it from public/toolparity.js`);
  }
});

test('the tools of item 93 work in both surfaces', () => {
  for (const n of ['user_browser', 'read_chat_notes', 'enter_worktree', 'exit_worktree']) {
    assert.ok(appNames.has(n) && cliNames.has(n), `${n} must be in both catalogs`);
    assert.ok(!APP_ONLY[n] && !TERMINAL_ONLY[n], `${n} needs no exception`);
  }
  // The terminal runs them: the harness's own notes reader, and the worktree pair through the tool runner.
  assert.match(cli, /tc\.name === 'read_chat_notes'/);
  assert.match(cli, /tc\.name === 'enter_worktree'/); assert.match(cli, /tc\.name === 'exit_worktree'/);
  assert.match(cli, /tc\.name === 'user_browser'/);
});
