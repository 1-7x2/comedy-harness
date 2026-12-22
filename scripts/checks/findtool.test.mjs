// find_tool finds the right tool for what people ask in their own words (public/findtool.js), says honestly when there is
// none, and shows one tool of each pair that does the same (public/toolchoice.js). A new tool needs its words in ABOUT or
// SAYS there, and a request here. Run: node --test scripts/checks/findtool.test.mjs. Not packaged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appToolDefs } from '../docs/tools.mjs';
import { foundText, searchTools, stem, TOOL_HINTS } from '../../public/findtool.js';
import { heldBack, OLD_TOOLS, PREVIEW_SERVER } from '../../public/toolchoice.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const defs = await appToolDefs();
const items = Object.entries(defs).map(([name, d]) => ({ name, description: d.description, hint: TOOL_HINTS[name] || '' }));
const names = items.map((t) => t.name);
const held = heldBack(names, { host: 'github' });

// What was asked, and the tool that has to come first ('': there is none, and it has to say so).
const WANT = [
  ['list my automations', 'manage_automations'], ['pause the morning automation', 'manage_automations'], ['rename a function everywhere', 'rename_symbol'], ['query a sqlite database', 'read_database'], ['resize a photo', 'edit_image'], ['cut an audio file', 'edit_media'],
  ['wait for a build to finish', 'sleep_timer'], ['click a button on a web page', 'web_interact'], ['open a pull request', 'github_prs'], ['make a pdf', 'create_pdf'], ['apply a patch to several files', 'apply_patch'], ['run a server in the background', 'manage_task'], ['make an installer', 'package_app'],
  ['delete a folder', 'delete_file'], ['move a file to another folder', 'move_file'], ['copy a file', 'copy_file'], ['rename a file', 'move_file'], ['undo my last changes', 'undo_changes'], ['edit a cell in an excel file', 'edit_document'], ['change text in a word document', 'edit_document'], ['create a powerpoint', 'create_presentation'], ['make an excel spreadsheet', 'create_spreadsheet'],
  ['take a screenshot of the desktop', ['screen_capture', 'computer']], ['take a screenshot of my website', 'web_interact'], ['read text from an image', 'read_image_text'], ['what color is this pixel', 'pick_color'], ['draw a logo', 'create_image'], ['generate a sound effect', 'create_sound'], ['make a gif animation', 'create_video'], ['make a 3d model', 'create_3d'], ['trim a video', 'edit_media'], ['convert png to jpg', 'edit_image'], ['compress a video', 'edit_media'], ['extract the sound from a video', 'edit_media'],
  ['send a POST request to an api', 'http_request'], ['ask the user for an api key', 'ask_secret'], ['remind me tomorrow', 'schedule_task'], ['run something every day', 'schedule_task'], ['continue this chat in an hour', 'schedule_task'], ['repeat a prompt every 5 minutes in this chat', ['cron_create', 'schedule_task']],
  ['search old conversations', 'search_chats'], ['save something about the user', 'remember'], ['forget a memory', 'memory_forget'], ['show my memories', 'memory_list'], ['find where a function is used', 'lsp'], ['show compiler errors', 'lsp'], ['overview of the codebase', 'repo_map'], ['find files by name', 'find_files'], ['search text in files', 'search_files'],
  ['start the dev server', 'preview_server'], ['see the logs of the dev server', 'preview_server'], ['check on mobile size', 'web_interact'], ['inspect css of an element', 'web_interact'], ['browser console errors', 'web_interact'], ['use my chrome browser where I am logged in', 'user_browser'], ['run end to end tests', 'run_e2e'],
  ['open spotify', 'open_application'], ['list open windows', 'list_windows'], ['copy to clipboard', 'write_clipboard'], ['read the clipboard', 'read_clipboard'], ['send a desktop notification', 'push_notification'], ['connect an mcp server', 'manage_mcp'], ['why did ci fail', 'github_checks'], ['create a github issue', 'github_issues'], ['clone a repository', 'github_repos'],
  ['set an environment variable', 'manage_environment'], ['ssh into a server', 'manage_environment'], ['test something risky without breaking the project', 'test_copy'], ['work on a separate branch', 'enter_worktree'], ['draw a flowchart', 'create_artifact'], ['show a chart', 'create_artifact'], ['jupyter notebook', 'notebook_edit'], ['run many tool calls in one script', 'run_code'], ['roll a d20', 'roll_dice'], ['play chess', 'start_chess'], ['calculate a percentage', 'calculate'], ['stop a background process', 'manage_task'], ['watch a log file until it says ready', 'sleep_timer'],
  ['book a flight to paris', ''], ['send an email to my boss', ''], ['order a pizza', ''], ['turn on the lights', ''], ['call my mom', ''], ['buy bitcoin', ''],
];
test(`the right tool comes first for ${WANT.length} everyday requests`, () => {
  assert.ok(WANT.length >= 60);
  const wrong = [];
  for (const [q, want] of WANT) { const r = searchTools(q, items, { held }); if (want ? ![].concat(want).includes(r.picks[0]) : r.picks.length) wrong.push(`${q}: ${r.picks.join(', ') || 'nothing'} instead of ${want || 'nothing'}`); }
  assert.deepEqual(wrong, []);
});

test('every tool that is offered can be found, and no words are left for a tool that is gone', () => {
  assert.deepEqual(names.filter((n) => n !== 'find_tool' && !TOOL_HINTS[n] && !held.has(n)), [], 'add its words to ABOUT in public/findtool.js');
  assert.deepEqual(Object.keys(TOOL_HINTS).filter((n) => !defs[n]), []);
});

test('by name: one, several, an old name, a name other programs use', () => {
  const get = (q) => searchTools(q, items, { held }).picks;
  assert.deepEqual(get('select:lsp,edit_image'), ['lsp', 'edit_image']); assert.deepEqual(get('apply_patch, lsp'), ['apply_patch', 'lsp']); assert.deepEqual(get('mv'), ['move_file']); assert.deepEqual(get('rm'), ['delete_file']);
  assert.deepEqual(get('monitor'), ['monitor'], 'an older name still brings its tool');
  assert.deepEqual(get('memory_write'), ['memory_write']);
});

test('in another language, and in other forms of a word', () => {
  assert.equal(stem('images'), stem('image')); assert.equal(stem('queries'), stem('query')); assert.equal(stem('running'), stem('run')); assert.equal(stem('resizing'), stem('resize'));
  for (const [q, want] of [['RESIZING PHOTOS', 'edit_image'], ['renaming functions everywhere', 'rename_symbol']]) assert.equal(searchTools(q, items, { held }).picks[0], want, q);
});

test('tools of MCP servers are found by their description, or with the server\'s name', () => {
  const more = [...items, { name: 'mcp_linear_list_issues', description: 'linear (MCP server): Lists the issues of a team.', source: { kind: 'mcp', name: 'linear' } }, { name: 'mcp_plants_water', description: 'plants (MCP server): Waters a plant in the greenhouse.', source: { kind: 'mcp', name: 'plants' } }];
  assert.equal(searchTools('show my linear issues', more, { held }).picks[0], 'mcp_linear_list_issues'); assert.equal(searchTools('water the greenhouse plants', more, { held }).picks[0], 'mcp_plants_water');
});

test('what it answers: how to call it with every choice, or honestly that there is no tool', () => {
  const def = (n) => defs[n];
  const t = foundText('resize a photo', searchTools('resize a photo', items, { held }), { def }); assert.match(t, /^edit_image \(loaded now\): /); assert.match(t, /Call it with: edit_image\(\{/);
  const choices = foundText('manage_task', { picks: ['manage_task'], near: [] }, { def, loaded: new Set(['manage_task']) }); assert.match(choices, /already loaded/); assert.match(choices, /start.*status.*kill/s, 'the choices of a setting are named');
  const no = foundText('order a pizza', searchTools('order a pizza', items, { held }), { def }); assert.match(no, /^There is no tool for "order a pizza"\./); assert.match(no, /tell the user that you can't do it/); assert.doesNotMatch(no, /loaded now/);
  assert.match(foundText('x', { picks: [], near: [] }, { def, elsewhere: ['write_file'], mode: 'Plan' }), /write_file is not available in Plan mode\./);
});

test('one of each pair is shown; the older one stays when the newer is not there', () => {
  const has = (list, o) => Object.fromEntries(heldBack(list, o));
  assert.deepEqual(has(['remember', 'memory_write', 'sleep_timer', 'monitor', 'schedule_task', 'schedule_wakeup', 'submit_plan', 'exit_plan_mode']), { memory_write: 'remember', monitor: 'sleep_timer', schedule_wakeup: 'schedule_task', exit_plan_mode: 'submit_plan' });
  assert.deepEqual(has(['memory_write', 'monitor', 'exit_plan_mode']), {}, 'a mode that allows only these');
  assert.deepEqual(has(['preview_start', 'preview_click', 'preview_server']), { preview_start: 'preview_server' }); assert.deepEqual(has(['preview_click', 'web_interact']), { preview_click: 'web_interact' });
  const both = ['github_prs', 'github_issues', 'github_watch_pr', 'forge_prs', 'forge_issues', 'forge_checks', 'github_repos'];
  assert.deepEqual(has(both, { host: 'github' }), { forge_prs: 'github_prs', forge_issues: 'github_issues' }); assert.deepEqual(has(both, { host: 'gitlab' }), { github_prs: 'forge_prs', github_issues: 'forge_issues', github_watch_pr: 'forge_checks' });
  assert.deepEqual(has(both, { host: 'gitea' }), has(both, { host: 'gitlab' })); assert.deepEqual(has(both), {}, 'no remote yet: both sets');
  for (const n of OLD_TOOLS) assert.ok(n === 'exit_plan_mode' || n === 'use_skill' || defs[n], `${n} still works`);
  assert.equal(PREVIEW_SERVER.parameters.properties.action.enum.length, 4);
});

test('the app and the terminal share the search and the words', () => {
  for (const f of ['public/app.js', 'cli.js']) { const t = read(f); assert.match(t, /searchTools\(/, f); assert.match(t, /foundText\(/, f); assert.match(t, /heldBack\(/, f); assert.doesNotMatch(t, /const (?:TOOL|CLI)_HINTS = \{/, f); }
});
