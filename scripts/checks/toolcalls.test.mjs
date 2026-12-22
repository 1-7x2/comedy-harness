// Tool calls as models really write them (public/toolrepair.js): names and settings from other programs, a call to one
// tool of a pair that means the other one's work (public/toolchoice.js), and settings a tool does not have, which are
// said and never dropped in silence. Also: what a tool says it takes is what it takes, and the app, the terminal and code
// mode read the same descriptions (public/coretools.js). Run: node --test scripts/checks/toolcalls.test.mjs. Not packaged.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ARG_ALIASES, repairToolCall, signature, TAKES_TOO, TOOL_ALIASES } from '../../public/toolrepair.js';
import { CORE, PICTURE_FILES, REMEMBER_PARAMS } from '../../public/coretools.js';
import { OLD_TOOLS, realCall } from '../../public/toolchoice.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { studioToolDefs } from '../../public/studio.js';
import { scheduleOf, howOften, manageAutomations } from '../../public/automationtool.js';
import { appToolDefs } from '../docs/tools.mjs';
import { read, startServer } from './fixtures/app-server.mjs';

const app = await startServer('toolcalls'); after(() => app.stop());
const defs = await appToolDefs(); const all = Object.entries(defs).map(([name, d]) => ({ name, parameters: d.parameters, description: d.description }));
const fix = (name, args, list = all, later = []) => repairToolCall({ id: 'c', name, args }, list, later);
const only = (r) => { assert.equal(r.error, undefined, r.error); return [r.name, r.args]; };

test('names from other programs lead to the right tool', () => {
  assert.deepEqual(only(fix('mv', { source: 'a.txt', destination: 'b.txt' })), ['move_file', { path: 'a.txt', to: 'b.txt' }]);
  assert.deepEqual(only(fix('rename_file', { old_path: 'a.txt', new_path: 'b.txt' })), ['move_file', { path: 'a.txt', to: 'b.txt' }]);
  assert.deepEqual(only(fix('rm', { path: 'a.txt' })), ['delete_file', { path: 'a.txt' }]); assert.deepEqual(only(fix('remove_file', { file_path: 'a.txt' })), ['delete_file', { path: 'a.txt' }]);
  assert.deepEqual(only(fix('cp', { from: 'a.txt', to: 'b.txt' })), ['copy_file', { path: 'a.txt', to: 'b.txt' }]);
  assert.deepEqual(only(fix('mkdir', { path: 'new' })), ['write_file', { path: 'new/', content: '' }], 'a folder is made by writing nothing to its name');
  assert.deepEqual(only(fix('touch', { path: 'new.txt' })), ['write_file', { path: 'new.txt', content: '' }]);
  assert.equal(fix('save_memory', { text: 'likes tea' }).name, 'remember'); assert.equal(fix('list_automations', {}).name, 'manage_automations');
  for (const [from, to] of Object.entries(TOOL_ALIASES)) assert.ok(defs[to] || defs[TOOL_ALIASES[to]] || ['exit_plan_mode'].includes(to) || /^(rea|mcp)_/.test(to), `${from} leads to ${to}, which is not there`);
});

test('settings from other programs: the folder, the lines, a time limit in milliseconds', () => {
  assert.deepEqual(only(fix('run_command', { cmd: 'npm test', workdir: 'sub', timeout: 120000 })), ['run_command', { command: 'npm test', cwd: 'sub', timeout_seconds: 120 }]);
  assert.deepEqual(only(fix('run_command', { command: 'npm test', timeout: 90 })), ['run_command', { command: 'npm test', timeout_seconds: 90 }]);
  assert.deepEqual(only(fix('read_file', { path: 'a.js', start_line: 10, end_line: 20 })), ['read_file', { path: 'a.js', offset: 10, limit: 11 }]);
  assert.ok(Object.keys(ARG_ALIASES).length > 60);
});

test('a setting the tool does not have is named (the loop puts it in front of the answer: turnloop.test.mjs)', () => {
  const r = fix('web_fetch', { url: 'https://example.com', method: 'POST', body2: 'x' });
  assert.match(r.ignored, /^\(web_fetch has no setting "method" or "body2": this was done without them\. It takes url, /);
  assert.equal(fix('run_command', { command: 'ls', description: 'look', _x: 1, explanation: 'why' }).ignored, undefined, 'what models say beside a call is left alone');
  assert.equal(fix('run_command', { command: 'ls', background: false, extra: '' }).ignored, undefined, 'nothing was asked for');
  assert.equal(fix('mcp_x_y', { a: 1, b: 2 }, [{ name: 'mcp_x_y', parameters: { type: 'object', properties: { a: { type: 'number' } } } }]).ignored, undefined, 'a server decides itself');
});

test('what the tools take without saying so is on the list, and nothing else', () => {
  const said = { ...studioToolDefs({}), ...Object.fromEntries(EXTRA_TOOL_DEFS.map((t) => [t.name, t])), ...CORE }; const found = {};
  for (const [n, def] of Object.entries(said)) {
    const f = app.srv.tools[n]; if (!f) continue; const src = f.toString(); const props = Object.keys(def.parameters?.properties || {});
    const used = new Set([...src.matchAll(/\bargs\??\.(\w+)/g)].map((m) => m[1])); const head = /^\s*(?:async\s+)?\w+\s*\(\s*\{([^}]*)\}/.exec(src);
    for (const p of head ? head[1].split(',') : []) { const k = p.trim().split(/[:=\s]/)[0]; if (/^\w+$/.test(k)) used.add(k); }
    const more = [...used].filter((k) => !props.includes(k) && k !== 'reason'); if (more.length) found[n] = more.sort();
  }
  for (const [n, list] of Object.entries(found)) assert.deepEqual(list.filter((k) => !TAKES_TOO[n]?.includes(k)), [], `${n}: say it in its description, or add it to TAKES_TOO in public/toolrepair.js`);
  for (const n of Object.keys(TAKES_TOO)) assert.ok(defs[n], `${n} is gone`);
});

test('one tool of a pair does the work of the other, and the rules see what really runs', () => {
  const known = (n) => !!defs[n];
  assert.deepEqual(realCall('sleep_timer', { command: 'npm run status', until: 'ready', seconds: 300, every_seconds: 10, reason: 'build' }, known), { name: 'monitor', args: { command: 'npm run status', until: 'ready', timeout_seconds: 300, interval_seconds: 10 } });
  assert.equal(realCall('sleep_timer', { seconds: 60 }, known), null);
  assert.deepEqual(realCall('schedule_task', { prompt: 'look again', this_chat: true, minutes: 30 }, known), { name: 'schedule_wakeup', args: { minutes: 30, note: 'look again' } });
  assert.match(realCall('schedule_task', { prompt: 'x', this_chat: true }, known).error, /needs minutes/); assert.match(realCall('schedule_task', { prompt: 'x', this_chat: true, at: '2001-01-01T10:00' }, known).error, /not a time still to come/);
  for (const [action, to] of [[undefined, 'preview_start'], ['list', 'preview_list'], ['logs', 'preview_logs'], ['stop', 'preview_stop']]) assert.equal(realCall('preview_server', { action, name: 'web' }, known).name, to);
  assert.match(realCall('preview_server', { action: 'dance' }, known).error, /start, list, logs or stop/); assert.match(realCall('preview_server', {}, () => false).error, /not available/);
  assert.deepEqual(realCall('web_interact', { action: 'inspect', selector: 'h1', styles: ['color'] }, known), { name: 'preview_inspect', args: { selector: 'h1', styles: ['color'] } });
  const r = fix('sleep_timer', { command: 'del x', until: 'ok' }); assert.equal(r.name, 'monitor'); assert.equal(r.args.command, 'del x');
  // An older name runs, but is not loaded for the chat and not named in an error.
  const later = OLD_TOOLS.filter((n) => defs[n]).map((name) => ({ name, parameters: defs[name].parameters, old: true })); const some = all.filter((t) => t.name === 'read_file');
  assert.equal(fix('memory_list', {}, some, later).error !== undefined, true); const old = fix('monitor', { until: 'x', command: 'y' }, some, later); assert.equal(old.error, undefined); assert.equal(old.activate, undefined);
  assert.doesNotMatch(fix('nothing_like_it', {}, some, later).error, /monitor/);
});

test('one description of each tool, for the app, the terminal and code mode', async () => {
  const cli = read('cli.js'); const appJs = read('public/app.js');
  const written = ['find_files', 'search_files', 'find_tool', 'search_chats']; // other checks read these by their text
  for (const n of Object.keys(CORE)) {
    if (n !== 'search_chats' && new RegExp(`^ {2}\\{ name: '${n}'`, 'm').test(cli)) assert.match(cli, new RegExp(`\\{ name: '${n}', \\.\\.\\.CORE\\.${n}\\b`), `cli.js: ${n}`);
    const row = new RegExp(`^ {2}${n}: \\{(.*)$`, 'm').exec(appJs); if (row && !written.includes(n)) assert.match(row[1], new RegExp(`\\.\\.\\.CORE\\.${n}\\b`), `public/app.js: ${n}`);
  }
  for (const n of ['find_files', 'search_files']) { assert.deepEqual(defs[n].parameters, CORE[n].parameters, n); assert.equal(defs[n].description, CORE[n].description, n); }
  const chats = JSON.stringify(CORE.search_chats.parameters); for (const [src, at] of [[appJs, '  search_chats: {'], [cli, "  { name: 'search_chats',"]]) { const line = src.split('\n').find((l) => l.startsWith(at)); assert.equal(JSON.stringify(new Function(`return ${/parameters: (.*) \},$/.exec(line)[1]}`)()), chats, 'search_chats'); }
  assert.ok(PICTURE_FILES && REMEMBER_PARAMS.properties.id);
  assert.match(CORE.apply_patch.description, /move/i); assert.ok(CORE.run_command.parameters.properties.cwd); assert.ok(CORE.manage_task.parameters.properties.timeout_seconds); assert.match(signature({ name: 'x', parameters: CORE.manage_task.parameters }), /action.*\(.*status/);
  const { buildCatalog, BUILTIN_SIGS } = await import('../../lib/codemode.js'); assert.equal(typeof buildCatalog, 'function');
  for (const [n, sig] of Object.entries(BUILTIN_SIGS)) { const d = PICTURE_FILES[n] || defs[n]; if (!d) continue; for (const k of Object.keys(d.parameters?.properties || {}).slice(0, 3)) assert.ok(JSON.stringify(sig).includes(k), `code mode: ${n} ${k}`); }
});

const NOW = Date.parse('2026-12-22T08:00:00');
test('when an automation runs, in the words people use; an unknown word is an error', () => {
  const w = (a) => scheduleOf(a, NOW);
  assert.deepEqual(w({ every: 'weekly' }), { every: 'cron', time: '09:00', cron: '0 9 * * 1', at: '' }); assert.equal(w({ every: 'weekly', days: 'mon, thu', time: '17:30' }).cron, '30 17 * * 1,4'); assert.equal(howOften(w({ every: 'monday' })), 'every Monday at 09:00');
  assert.equal(w({ every: 'weekdays' }).cron, '0 9 * * 1,2,3,4,5'); assert.equal(howOften(w({ every: 'monthly', date: 15, time: '8:05' })), 'on day 15 of every month at 08:05'); assert.equal(w({ every: 'every 2 hours' }).every, '120'); assert.equal(w({ every: '90 minutes' }).every, '90'); assert.equal(w({ every: 'daily', time: '5pm' }).time, '17:00');
  for (const bad of [{ every: 'fortnightly' }, { every: 'weekly', days: 'mon, xyz' }, { every: '2 minutes' }, { every: 'once' }, { every: 'once', at: '2020-01-01' }, { every: 'cron' }, {}, { every: 'daily', time: '25:00' }]) assert.ok(w(bad).error, JSON.stringify(bad));
  assert.match(w({ every: 'fortnightly' }).error, /"weekly" \(with days.*Nothing was scheduled/);
});

test('manage_automations: list, change only the time, pause, resume, run, delete, and what it says when it does not know which', async () => {
  let list = [{ id: 'a1', name: 'Morning Report', prompt: 'Sum up the news', every: 'cron', cron: '0 9 * * 1,4', time: '09:00', enabled: true, lastRun: NOW }, { id: 'b2', name: 'Evening Report', prompt: 'x', every: 'daily', time: '18:00', enabled: true, lastRun: NOW }]; const ran = [];
  const go = (args) => manageAutomations(args, { list, save: async (l) => { list = l; }, run: async (id) => { ran.push(id); return { ok: id === 'b2', error: 'no model' }; }, now: NOW });
  assert.match((await go({ action: 'list' })).output, /^2 automations:\n- "Morning Report" \(id a1\): every Monday, Thursday at 09:00; next /);
  assert.match((await go({ action: 'change', id: 'morning', time: '07:15' })).output, /every Monday, Thursday at 07:15/); assert.equal(list[0].cron, '15 7 * * 1,4'); assert.equal(list[0].prompt, 'Sum up the news');
  await go({ action: 'pause', id: 'a1' }); assert.equal(list[0].enabled, false); await go({ action: 'resume', id: 'a1' }); assert.equal(list[0].enabled, true);
  assert.match((await go({ action: 'delete', id: 'report' })).output, /fits 2 automations/); assert.equal(list.length, 2); assert.match((await go({ action: 'delete', id: 'lunch' })).output, /no automation "lunch".*"Morning Report", "Evening Report"/s);
  assert.equal((await go({ action: 'run', id: 'b2' })).ok, true); assert.match((await go({ action: 'run', id: 'a1' })).output, /did not start: no model/); assert.deepEqual(ran, ['b2', 'a1']);
  assert.match((await go({ action: 'change', id: 'a1', every: 'sometimes' })).output, /Nothing was scheduled/); await go({ action: 'delete', id: 'a1' }); assert.deepEqual(list.map((a) => a.id), ['b2']);
});
