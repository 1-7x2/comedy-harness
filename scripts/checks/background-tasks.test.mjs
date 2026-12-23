// What ran in a chat, background tasks and the commands the AI waited for: kept with the chat (lib/taskstore.js), stopped and
// listed by the server (lib/tasks.js), and read again by every model: with read_tasks, or looked up for it when it runs on this
// PC or can't call tools (public/pasttasks.js). The tab itself is in terms-tab.test.mjs.
// The real server in this process, throwaway folders, stand-ins for Ollama and OpenAI for the terminal version: no model, no
// downloads.
// Run: node --test scripts/checks/background-tasks.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createTaskStore, keepsTasks, lastLine } from '../../lib/taskstore.js';
import { createTasks } from '../../lib/tasks.js';
import { asShown, tasksCommand } from '../../lib/cli/tasks.js';
import { dropSecrets, setSecret } from '../../lib/chatsecrets.js';
import { inspectStorage, runRetentionGC } from '../../lib/retention.js';
import { APP_ONLY, chatModeTools } from '../../public/toolparity.js';
import { approvalDecision, PRESETS } from '../../public/approval.js';
import { EXTRA_PLAN_TOOLS, EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { asksAboutTasks, asksHowItWent, pastTasksNote, pastTasksWanted, ranBefore, wantsPastTasks } from '../../public/pasttasks.js';
import { callKey, TOOL_ALIASES } from '../../public/toolrepair.js';
import { crumb } from '../../public/steer.js';
import { taskNote, tookText } from '../../public/taskspane.js';
import { read, ROOT, startServer } from './fixtures/app-server.mjs';

const app = await startServer('bgtasks'); const { srv, ws, ctx, text, file, tmp } = app; const closers = [];
after(async () => { for (const chat of ['check-chat', 'third-chat', 'typed-chat']) await srv.runManageTask({ action: 'kill_all' }, ws, chat); for (const c of closers) { try { c(); } catch { /* gone */ } } await app.stop(); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what, ms = 60000) => { for (let t = 0; t < ms; t += 50) { const v = await f(); if (v) return v; await wait(50); } throw new Error(`waited too long for ${what}`); };
const dir = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; };
const run = (args, more) => srv.tools.run_command(args, ws, ctx(more));
const task = (args, more) => srv.tools.manage_task(args, ws, ctx(more));
const look = async (args = {}, more) => text(await srv.tools.read_tasks(args, ws, ctx(more)));
const chatOfMine = (id) => ({ sessionId: id, turn: { chat: id, id: 't', asked: '' } });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const at = 1_750_000_000_000;
const made = (id, more = {}) => ({ id: `task_${id}`, title: `Title ${id}`, command: `node ${id}.mjs`, cwd: '/w', sessionId: 'chat', kind: 'task', status: 'done', exitCode: 0, createdAt: at, completedAt: at + 5000, output: `${id} says hello\nand goes`, ...more });

test('the store: a task is kept with its chat, and another program reads it with all it printed', async () => {
  const one = createTaskStore({ dir: dir('s1') }); const other = createTaskStore({ dir: dir('s1') });
  await one.save(made('a')); await one.save(made('b', { createdAt: at + 9000, completedAt: at + 9900, status: 'error', exitCode: 2 })); await one.save(made('c', { sessionId: 'second' }));
  const rows = await other.list('chat'); assert.deepEqual(rows.map((t) => [t.id, t.status, t.exitCode, t.last]), [['task_b', 'error', 2, 'and goes'], ['task_a', 'done', 0, 'and goes']], 'newest first, without the output');
  assert.equal(rows[0].output, undefined); const full = await other.find('task_a', 'chat'); assert.equal(full.output, 'a says hello\nand goes'); assert.equal(full.title, 'Title a');
  assert.equal((await other.find('task_c', 'chat')).sessionId, 'second', 'of another chat when this one has none by that name'); assert.equal(await other.find('task_zzz', 'chat'), null);
  assert.deepEqual((await other.listAll({ except: 'chat' })).map((t) => t.id), ['task_c']); assert.equal((await other.listAll()).length, 3);
  // Only saved chats leave something, and no name leads out of the folder.
  for (const chat of ['', 'cli', 'default', 'mcp-serve']) assert.equal(keepsTasks(chat), false, chat);
  await one.save(made('d', { sessionId: 'cli' })); await one.save(made('e', { id: '../../out', sessionId: '../up' })); await one.settled();
  assert.deepEqual(fs.readdirSync(path.join(tmp, 's1')).sort(), ['chat', 'second', 'up']); assert.deepEqual(fs.readdirSync(path.join(tmp, 's1', 'up')), ['task_out.log']);
  assert.equal(await other.find('../../settings', 'chat'), null); assert.equal(fs.readdirSync(path.join(tmp, 's1', 'chat')).length, 2, 'no half written copies are left');
  assert.equal(lastLine('\u001b[32mfirst\u001b[39m\r\n\u001b[31m  last one \u001b[39m\n\n'), 'last one'); one.stop(); other.stop();
});

test('the store: a task whose program is gone was stopped then, one that still runs elsewhere is running', async () => {
  let now = at + 60_000; const s = createTaskStore({ dir: dir('s2'), now: () => now }); const r = createTaskStore({ dir: dir('s2'), now: () => now });
  await s.save(made('live', { status: 'running', exitCode: null, completedAt: null })); assert.equal((await r.list('chat'))[0].status, 'running', 'this process is there and wrote it a moment ago');
  now += 91_000; const [quiet] = await r.list('chat'); assert.deepEqual([quiet.status, quiet.lost, quiet.completedAt], ['killed', true, at + 60_000], 'nothing heard for a minute and a half: it ended when it was last heard of');
  now -= 91_000; const f = path.join(tmp, 's2', 'chat', 'task_live.log'); const [head, ...rest] = fs.readFileSync(f, 'utf8').split('\n'); fs.writeFileSync(f, `${JSON.stringify({ ...JSON.parse(head), owner: 2 ** 30 })} \n${rest.join('\n')}`);
  assert.equal((await r.list('chat'))[0].lost, true, 'its program does not run any more'); s.stop(); r.stop();
});

test('the store: each chat keeps its newest, Clear leaves what runs, and a deleted chat leaves nothing', async () => {
  const s = createTaskStore({ dir: dir('s3'), keep: 3 }); for (let i = 0; i < 6; i++) await s.save(made(`n${i}`, { createdAt: at + i * 1000 }));
  await s.save(made('old', { createdAt: at - 9e6, status: 'running', completedAt: null })); await s.prune('chat'); assert.deepEqual((await s.list('chat')).map((t) => t.id), ['task_n5', 'task_n4', 'task_n3', 'task_old'], 'what runs stays, however old');
  await s.save(made('x', { sessionId: 'second' })); assert.equal(await s.clear('chat'), 3); assert.deepEqual((await s.list('chat')).map((t) => t.id), ['task_old']); assert.equal((await s.list('second')).length, 1, 'only this chat');
  const live = made('old', { status: 'running', completedAt: null }); await s.dropChat('chat'); await s.save({ ...live, status: 'killed' }); s.saveNow(live); await s.settled(); assert.equal(fs.existsSync(path.join(tmp, 's3', 'chat')), false, 'also when something of it ends later');
  await s.save(made('again', { createdAt: Date.now() + 1000 })); assert.equal((await s.list('chat')).length, 1, 'the chat came back (imported again): what runs from then on is kept'); s.stop();
});

test('every command is on the list: its title, how it ended, what it printed. A refused one is not', async () => {
  const c = ctx(); const r = await srv.tools.run_command({ command: 'node -e "console.log(\'first line\'); console.log(\'hello from a\')"', description: 'Say\n  hello' }, ws, c); assert.match(text(r), /hello from a/);
  await run({ command: 'node -e "console.log(\'went wrong\'); process.exit(1)"' });
  await assert.rejects(run({ command: 'echo never', cwd: 'not-there' }), /The command was not run/);
  const rows = await srv.tasksOf('check-chat'); assert.deepEqual(rows.map((t) => [t.kind, t.title, t.status, t.exitCode, t.last, t.here]), [['command', '', 'error', 1, 'went wrong', true], ['command', 'Say hello', 'done', 0, 'hello from a', true]]);
  assert.equal(c.ranAs, rows[1].id, 'the chat can point at it'); assert.ok(rows[1].completedAt >= rows[1].createdAt); assert.equal(rows[1].output, undefined);
  await srv.taskStore.settled(); const [saved] = (await srv.taskStore.list('check-chat')).filter((t) => t.id === rows[1].id); assert.equal(saved.status, 'done', 'and it is on the disk');
});

test('a command the AI waits for can be stopped from the list, and the AI is told', async () => {
  file('hold.mjs', "console.log('holding'); setInterval(() => {}, 1000);\n");
  const going = run({ command: 'node hold.mjs', description: 'Hold on' }).then((r) => text(r), (e) => e.message);
  const row = await until(async () => (await srv.tasksOf('check-chat')).find((t) => t.title === 'Hold on' && t.status === 'running' && t.chars), 'the command to run');
  assert.equal(row.kind, 'command'); await task({ action: 'kill', task_id: row.id }); assert.match(await going, /stopp|abort|cancel/i);
  const [end] = (await srv.tasksOf('check-chat')).filter((t) => t.id === row.id); assert.equal(end.status, 'killed'); assert.match(await look({ task_id: row.id }), /stopped after [\s\S]*holding/);
});

test('a background task: its title, its output while it runs, and Stop ends everything it started', async () => {
  file('tree.mjs', "import { spawn } from 'node:child_process'; import fs from 'node:fs';\nif (process.argv[2]) setInterval(() => {}, 1000); else { const c = spawn(process.execPath, [process.argv[1], 'inner'], { stdio: 'ignore' }); fs.writeFileSync('pids.txt', `${process.pid} ${c.pid}`); console.log('ready to go'); setInterval(() => {}, 1000); }\n");
  const r = await task({ action: 'start', command: 'node tree.mjs', description: 'Two programs' }); const { id } = r.meta.task; assert.match(r.text, new RegExp(`Started background task ${id}`)); assert.equal(r.meta.task.title, 'Two programs');
  await until(async () => /ready to go/.test(await look({ task_id: id })), 'its first line'); assert.match(await look({ task_id: id }), /running for/);
  const pids = file('pids.txt'); const both = fs.readFileSync(pids, 'utf8').split(' ').map(Number); assert.ok(both.every(alive), 'both run');
  await task({ action: 'kill', task_id: id }); await until(() => !both.some(alive), 'the whole tree to end');
  assert.deepEqual((await srv.tasksOf('check-chat')).filter((t) => t.id === id).map((t) => [t.kind, t.status]), [['task', 'killed']]);
  const again = await task({ action: 'kill', task_id: id }); assert.match(again.text, /had already ended/);
});

// 2026-12-23: 1 of 36 tasks that were stopped half a second after their start went on alone: PowerShell had started the program
// after taskkill had looked at what belongs to it.
test('Stop right after the start: a program its shell was just starting doesn’t go on alone', { skip: process.platform !== 'win32' && 'elsewhere the whole group gets the signal at once' }, async () => {
  const { killProcessTree } = createTasks({ getSettings: () => ({}), sleeper: {} });
  for (const how of [{}, { wait: true }]) { // (as taskkill leaves it: the shell is gone, the program is there)
    const shell = spawn(process.execPath, ['-e', "const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' }); c.unref(); console.log(c.pid);"], { windowsHide: true }); shell.startedAt = Date.now();
    let pid = ''; shell.stdout.on('data', (d) => { pid += d; }); await new Promise((r) => shell.on('close', r)); pid = Number(pid); closers.push(() => alive(pid) && process.kill(pid)); assert.ok(alive(pid), 'its shell is gone, it goes on');
    killProcessTree(shell, how); await until(() => !alive(pid), 'the program to end');
  }
  // Windows gives numbers out again: a program that began before the shell only has a parent with the same number.
  const shell = spawn(process.execPath, ['-e', "const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' }); c.unref(); console.log(c.pid);"], { windowsHide: true });
  let pid = ''; shell.stdout.on('data', (d) => { pid += d; }); await new Promise((r) => shell.on('close', r)); pid = Number(pid); closers.push(() => alive(pid) && process.kill(pid)); shell.startedAt = Date.now() + 5000;
  killProcessTree(shell, { wait: true }); assert.ok(alive(pid), 'somebody else’s program is left alone');
});

test('read_tasks: the list, a search, one of them, an earlier part of a long log, and the other chats', async () => {
  const all = await look(); assert.match(all, /^4 commands and background tasks in this chat, newest first:/); assert.ok(all.indexOf('Two programs') < all.indexOf('Hold on') && all.indexOf('Hold on') < all.indexOf('Say hello')); assert.match(all, /failed with exit code 1 after/); assert.match(all, /last line: hello from a/);
  assert.match(await look({ find: 'SAY hello' }), /^1 command or background task with "SAY hello" in this chat/); assert.match(await look({ query: 'went wrong' }), /exit code 1/, 'what it printed counts too, and other names for a field');
  assert.match(await look({ find: 'zebra' }), /Nothing that ran in this chat has "zebra" in it\. all_chats true/);
  await run({ command: 'node -e "for (let i = 1; i <= 3000; i++) console.log(\'row \' + i)"', description: 'Many rows' }); const [long] = await srv.tasksOf('check-chat');
  const end = await look({ task_id: long.id }); assert.match(end, /row 3000\s*$/); assert.match(end, /earlier characters: ask with earlier 1\]/); assert.doesNotMatch(end, /^row 1$/m); const before = await look({ task_id: long.id, earlier: 1 }); assert.match(before, /newer output follows: earlier 0/); assert.ok(before.length < 9000);
  assert.match(before.split('\n').find((l) => /^row/.test(l)), /^row \d+$/, 'cut where a line starts'); assert.match(await look({ task_id: long.id.replace('task_', '') }), /row 3000\s*$/, 'without the "task_" in front');
  await assert.rejects(look({ task_id: 'task_none' }), /There is no task "task_none"\. read_tasks without task_id lists this chat's/);
  // From another chat: nothing of its own, the others' on request, by the chat's name.
  await srv.writeSession({ id: 'check-chat', title: 'The first chat', created: 1, updated: 2, messages: [{ id: 'u', role: 'user', content: 'x', ts: 1 }] }); await srv.taskStore.settled(); const two = chatOfMine('second-chat');
  assert.match(await look({}, two), /Nothing has run in this chat yet\. all_chats true/); const others = await look({ all_chats: true, find: 'say hello' }, two); assert.match(others, /1 command or background task with "say hello" in all chats/); assert.match(others, /chat "The first chat"/);
  assert.match(await look({ task_id: long.id }, two), /in another chat \("The first chat"\)/);
});

test('for a model that can’t look itself: the one its words mean, with what that printed', async () => {
  const said = await srv.tasksFor('what did the many rows script print last time?', 'check-chat'); assert.match(said, /Many rows/); assert.match(said, new RegExp(`What ${(await srv.tasksOf('check-chat'))[0].id} printed[\\s\\S]*row 3000`));
  assert.match(await srv.tasksFor('which command said hello?', 'check-chat'), /printed \(node -e[\s\S]*hello from a/); assert.match(await srv.tasksFor('what did the many rows script print?', 'second-chat'), /^\(Nothing ran in this chat; these ran in other chats\.\)/);
  assert.equal(await srv.tasksFor('what did the zebra print?', 'second-chat'), '', 'nothing fits: nothing is attached');
  assert.match(await srv.tasksFor('what failed?', 'check-chat'), /printed \(node -e[^\n]*went wrong[\s\S]*went wrong/, 'the newest that failed, not the newest'); assert.equal(await srv.tasksFor('did the hello command pass?', 'second-chat'), '', 'how something went is about this chat only');
});

test('what was typed for ask_secret stands nowhere on the list or the disk', async () => {
  const chat = chatOfMine('secret-chat'); setSecret('secret-chat', 'SHOP_KEY', 'sesame-4711-open');
  try {
    await run({ command: 'node -e "console.log(\'the key is \' + process.env.SHOP_KEY)"', description: 'Try sesame-4711-open' }, chat); await srv.taskStore.settled(); const folder = path.join(process.env.COMEDY_DATA, 'tasks', 'secret-chat');
    const [row] = await srv.tasksOf('secret-chat'); const written = fs.readdirSync(folder).map((f) => fs.readFileSync(path.join(folder, f), 'utf8')).join('\n');
    for (const [where, t] of [['the list', JSON.stringify(row)], ['the disk', written], ['read_tasks', await look({ task_id: row.id }, chat)], ['the lookup', await srv.tasksFor('what did the key command print?', 'secret-chat')]]) { assert.doesNotMatch(t, /sesame/, where); assert.match(t, /the key is /, where); }
  } finally { dropSecrets('secret-chat'); }
});

test('Clear and Stop All are for one chat, and what is cleared can’t be read again', async () => {
  const chat = chatOfMine('third-chat'); file('hold.mjs', "console.log('holding'); setInterval(() => {}, 1000);\n");
  await run({ command: 'node -e "console.log(1)"' }, chat); const { id } = (await task({ action: 'start', command: 'node hold.mjs' }, chat)).meta.task; const before = (await srv.tasksOf('check-chat')).length;
  await task({ action: 'clear' }, chat); assert.deepEqual((await srv.tasksOf('third-chat')).map((t) => [t.id, t.status]), [[id, 'running']]); assert.match((await task({ action: 'kill_all' }, chat)).text, /Stopped 1 task\./);
  await until(async () => (await srv.tasksOf('third-chat'))[0].status === 'killed', 'it to stop'); await task({ action: 'clear' }, chat); await srv.taskStore.settled(); assert.deepEqual(await srv.tasksOf('third-chat'), []); await assert.rejects(look({ task_id: id }, chat), /There is no task/);
  assert.equal((await srv.tasksOf('check-chat')).length, before, 'the other chat keeps its own');
});

test('/tasks: the list, one of them, Stop and Clear, in the terminal and in an IDE', async () => {
  const chat = chatOfMine('typed-chat'); const type = (arg) => tasksCommand(arg, { srv, chat: 'typed-chat', workspace: ws, cliAgo: () => 'just now', say: (md, screen = null) => ({ md, screen: screen ?? md }), sayMd: (md) => ({ md, screen: md }), sayErr: (error) => ({ error }) });
  assert.equal((await type('')).md, 'Nothing has run in this chat yet'); assert.equal((await type('stop')).md, 'No task to stop'); assert.equal((await type('clear')).md, 'No finished task to clear');
  file('fence.mjs', "console.log('```\\nfenced'); process.exit(1);\n"); file('hold.mjs', "console.log('holding'); setInterval(() => {}, 1000);\n");
  await run({ command: 'node fence.mjs', description: 'Print a fence' }, chat); const { id } = (await task({ action: 'start', command: 'node hold.mjs', description: 'Keep going' }, chat)).meta.task; const [, first] = await srv.tasksOf('typed-chat');
  const list = (await type('')).md; assert.match(list, new RegExp(`- \`${id}\` · running for \\d+s · Keep going: \`node hold\\.mjs\`\\n- \`${first.id}\` · failed with exit code 1 after \\d+s, just now · Print a fence: `)); assert.match(list, /\/tasks stop id/); assert.doesNotMatch(list, /read_tasks|older/);
  const one = await type(first.id); assert.match(one.md, /^\*\*Print a fence\*\* · failed with exit code 1 after \d+s, just now\n\n```sh\nnode fence\.mjs\n```\n\n````\n```\nfenced\n````$/, 'the block is closed by its own fence only'); assert.match(one.screen, /\$ node fence\.mjs\S*\n\n```\nfenced$/);
  await until(async () => /holding/.test((await type(id)).md), 'its first line'); assert.match((await type(id.replace('task_', ''))).md, new RegExp(`Stop it: /tasks stop ${id}$`)); assert.match((await type('nope')).error, /There is no task “nope” here/);
  assert.match((await type(`stop ${first.id}`)).md, /had already ended: failed/); assert.equal((await type(`stop ${id}`)).md, 'Stopped “Keep going”'); await until(async () => (await srv.tasksOf('typed-chat'))[0].status === 'killed', 'it to stop'); assert.match((await type('')).md, /stopped after/);
  assert.equal((await type('clear')).md, 'Cleared 2 finished tasks, with what they printed'); assert.deepEqual(await srv.tasksOf('typed-chat'), []); assert.match((await type(first.id)).error, /no task/);
  // A long list and a long log: the newest, and how to see the rest.
  for (let i = 0; i < 23; i++) await srv.taskStore.save(made(`many${i}`, { sessionId: 'long-chat', createdAt: at + i * 1000, output: i === 22 ? Array.from({ length: 2000 }, (_, n) => `row ${n + 1}`).join('\n') : 'x' }));
  const long = (arg) => tasksCommand(arg, { srv, chat: 'long-chat', workspace: ws, cliAgo: () => 'just now', say: (md) => md, sayMd: (md) => md, sayErr: (e) => e });
  assert.equal((await long('')).match(/^- /gm).length, 20); assert.match(await long(''), /\n3 older: \/tasks all\n/); assert.equal((await long('all')).match(/^- /gm).length, 23);
  assert.match(await long('many22'), /```\nrow \d+\n[\s\S]*row 2000\n```\n\n[\d,]+ earlier characters: \/tasks task_many22 all$/); assert.match(await long('many22 all'), /```\nrow 1\nrow 2\n[\s\S]*row 2000\n```$/);
  assert.equal(asShown('10%\r50%\r100%\r\n\x1b[32mdone\x1b[0m\x07\n\n'), '100%\ndone', 'a progress bar as it ended, no colors, no bell');
});

test('read_tasks is for every mode and never asks; small models’ names for it lead there', () => {
  const def = EXTRA_TOOL_DEFS.find((t) => t.name === 'read_tasks'); assert.ok(def.parameters.properties.task_id && def.parameters.properties.find && def.parameters.properties.all_chats); assert.ok(EXTRA_PLAN_TOOLS.has('read_tasks'), 'Plan mode'); assert.equal(APP_ONLY.read_tasks, undefined, 'the terminal has it too');
  for (const preset of PRESETS) assert.equal(approvalDecision({ name: 'read_tasks', args: { all_chats: true } }, { preset, externalFiles: 'ask', grants: [], inside: () => true }), 'run', preset);
  assert.ok(chatModeTools({ tasks: true }).includes('read_tasks')); assert.ok(chatModeTools({ terminal: true, tasks: true }).includes('read_tasks')); assert.ok(!chatModeTools({}).includes('read_tasks'), 'only when something ran or the message asks');
  for (const name of ['task_output', 'bash_output', 'list_tasks', 'background_tasks']) assert.equal(TOOL_ALIASES[name], 'read_tasks', name);
  for (const f of ['lib/acp.js', 'lib/codemode.js', 'lib/cli-ui.js', 'cli.js', 'public/app.js']) assert.ok(read(f).includes('read_tasks'), f);
  const ran = [{ role: 'user', content: 'a' }, { role: 'tool', toolName: 'run_command' }, { role: 'user', content: 'b' }]; assert.equal(ranBefore(ran), true); assert.equal(ranBefore(ran.slice(0, 2)), false, 'what this turn ran is in front of the model anyway'); assert.equal(wantsPastTasks([], 'how did the last build go?'), true);
  assert.equal(callKey({ name: 'run_command', args: { command: 'x', description: 'one' } }), callKey({ name: 'run_command', args: { command: 'x', description: 'two' } }), 'other words for the same command are still the same call');
  // A result that is shortened later says where all of it is.
  assert.match(crumb('run_command', { command: 'npm test' }, 'ok\n[exit code 0]', true, false, 'task_ab12'), /all it printed: read_tasks with task_id task_ab12/); assert.doesNotMatch(crumb('run_command', { command: 'npm test' }, 'ok', true), /read_tasks/); assert.match(pastTasksNote('- x'), /looked up by Comedy Harness/);
});

test('a question about what ran is known in all ten languages, and other questions are left alone', () => {
  for (const q of [
    'What did the build print?', 'show me the previous commands', 'did the background task finish?', 'how long did the test suite take?', 'the output of the last command please',
    'Apa output perintah tadi?', 'tugas latar belakang yang sudah selesai apa saja?', '¿Qué comandos has ejecutado?', 'muéstrame la salida del comando', 'Quais comandos você executou?', 'as tarefas em segundo plano terminaram?',
    'Montre-moi la sortie de la commande', 'les tâches en arrière-plan sont finies ?', 'Zeig mir die Ausgabe des Befehls', 'Was machen die Hintergrundaufgaben?', 'Покажи вывод команды', 'что с фоновыми задачами?', '之前的命令输出了什么？', '后台任务完成了吗', '前のコマンドの出力を見せて', 'バックグラウンドタスクは終わった？', '이전 명령 보여줘', '백그라운드 작업 끝났어?',
  ]) assert.equal(asksAboutTasks(q), true, q);
  for (const q of ['What was my last job at the bakery?', 'Write a command that lists files', 'Background colour of the page?', 'Welche Aufgaben hat ein Kellner?', 'Quelle est la capitale du Pérou ?', '¿Cuál es la última película de Almodóvar?', 'Tolong buatkan puisi', '帮我写一首诗', '料理のレシピを教えて', '오늘 날씨 어때?', 'Напиши рассказ о море']) assert.equal(asksAboutTasks(q), false, q);
  assert.equal(asksAboutTasks(`What did the build print? ${'x'.repeat(1000)}`), false, 'a long text is not a question about it');
  // How something went, in everyday words: only when something ran in the chat.
  for (const q of ['Which check failed last time, and at which line?', 'did it pass?', 'why did the build fail', 'is the server still running?', 'tes mana yang gagal?', 'kenapa build nya error', '¿Qué prueba falló?', 'os testes passaram?', 'pourquoi le build a échoué', 'Welcher Test ist fehlgeschlagen?', 'läuft der Server noch', 'почему сборка упала', '测试通过了吗', 'どのテストが失敗した？', '왜 오류가 났어?']) { assert.equal(asksHowItWent(q), true, q); assert.equal(pastTasksWanted(q, true), true, q); assert.equal(pastTasksWanted(q, false), false, q); }
  for (const q of ['Make the tests pass', 'Which colour should the header have?', 'Was ist die Hauptstadt von Peru?', 'Buatkan puisi', '料理のレシピを教えて']) assert.equal(pastTasksWanted(q, true), false, q);
});

test('a card’s time and its note', () => {
  assert.deepEqual([400, 13_000, 330_000, 7_500_000, 273_600_000].map(tookText), ['1s', '13s', '5m 30s', '2h 5m', '3d 4h']);
  assert.equal(taskNote({ status: 'done' }), ''); assert.equal(taskNote({ status: 'running', here: true }), ''); assert.match(taskNote({ status: 'running', here: false }), /another window/); assert.equal(taskNote({ status: 'killed' }), 'Stopped'); assert.match(taskNote({ status: 'killed', lost: true }), /closed while it ran/); assert.equal(taskNote({ status: 'error', exitCode: 3 }), 'Failed with exit code 3'); assert.equal(taskNote({ status: 'error', exitCode: null }), 'Failed');
});

test('old output is counted in Settings and removed with the other old files', async () => {
  const data = dir('ret'); const s = createTaskStore({ dir: path.join(data, 'tasks') }); await s.save(made('old')); await s.save(made('new')); s.stop(); const past = new Date(Date.now() - 40 * 864e5); fs.utimesSync(path.join(data, 'tasks', 'chat', 'task_old.log'), past, past);
  const use = await inspectStorage({ dataDir: data, workspaces: [], retentionDays: 30 }); assert.deepEqual([use.categories.tasks.files, use.categories.tasks.expiredFiles], [2, 1]);
  await runRetentionGC({ dataDir: data, workspaces: [], retentionDays: 30 }); assert.deepEqual(fs.readdirSync(path.join(data, 'tasks', 'chat')), ['task_new.log']);
});

// ---- the terminal version, with a stand-in for Ollama (two models, one of them without tool calling) and for OpenAI
const ollama = () => new Promise((ok) => {
  const bodies = [];
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c; const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }; const b = raw ? JSON.parse(raw) : {};
    if (req.url === '/api/tags') return json({ models: [{ name: 'calls:1b' }, { name: 'plain:1b' }] }); if (req.url === '/api/show') return json({ capabilities: ['completion', ...(/^calls/.test(b.model || b.name) ? ['tools'] : [])], model_info: { 'x.context_length': 32768 } });
    const cloud = req.url === '/openai/chat/completions'; if (req.url !== '/api/chat' && !cloud) { res.writeHead(404); return res.end('{}'); }
    bodies.push(b); const asked = b.messages.findLast((m) => m.role === 'user'); const looked = b.messages.indexOf(asked) < b.messages.findLastIndex((m) => m.role === 'tool'); const wants = (b.tools || []).some((t) => t.function.name === 'read_tasks') && !looked && /what did the build print/i.test(asked?.content); const holds = !looked && /hold the door/i.test(asked?.content);
    if (cloud) { const part = (delta, finish_reason = null, more = {}) => `data: ${JSON.stringify({ id: 'x', model: b.model, choices: [{ index: 0, delta, finish_reason }], ...more })}\n\n`; res.setHeader('content-type', 'text/event-stream'); return res.end(`${part(wants ? { role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'read_tasks', arguments: '{"find":"build"}' } }] } : { role: 'assistant', content: 'All right.' })}${part({}, wants ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 10, completion_tokens: 10 } })}data: [DONE]\n\n`); }
    res.setHeader('content-type', 'application/x-ndjson'); res.end(`${JSON.stringify({ message: wants ? { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_tasks', arguments: { find: 'build' } } }] } : holds ? { role: 'assistant', content: '', tool_calls: [{ function: { name: 'run_command', arguments: { command: 'node wait.mjs', description: 'Hold on' } } }] } : { role: 'assistant', content: 'All right.' }, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 10 })}\n`);
  });
  server.listen(0, '127.0.0.1', () => { closers.push(() => { server.closeAllConnections(); server.close(); }); ok({ url: `http://127.0.0.1:${server.address().port}`, bodies }); });
});
// The terminal version in a chat something ran in before, in folders of its own: `before` and `after` stand around the chat's id.
async function comedy(name, before, after, { input = 'ignore', env = {} } = {}) {
  const { url, bodies } = await ollama();
  const e = Object.fromEntries(['home', 'data', 'ws', 'out', 'obs'].map((n) => [n, dir(`${name}/${n}`)])); fs.mkdirSync(path.join(e.data, 'sessions'), { recursive: true }); const now = Date.now();
  fs.writeFileSync(path.join(e.data, 'settings.json'), JSON.stringify({ ollamaUrl: url, apiKeys: { openai: 'sk-check' }, providerUrls: { openai: `${url}/openai` }, aiBranches: false, projectsSeeded: true, localEngineScan: false, webSearch: false, obsidianVault: '' }));
  fs.writeFileSync(path.join(e.data, 'sessions', 'past.json'), JSON.stringify({ id: 'past', title: 'Past', workspace: e.ws, created: now - 9e4, updated: now - 6e4, activeLeaf: 'a2', messages: [{ id: 'u1', role: 'user', content: 'Build it', ts: now - 9e4 }, { id: 'a1', role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'run_command', args: { command: 'npm run build' } }], parentId: 'u1', ts: now - 8e4 }, { id: 'r1', role: 'tool', toolCallId: 'c1', toolName: 'run_command', content: 'done', ok: true, parentId: 'a1', ts: now - 7e4 }, { id: 'a2', role: 'assistant', content: 'Built.', parentId: 'r1', ts: now - 6e4 }] }));
  const s = createTaskStore({ dir: path.join(e.data, 'tasks') }); await s.save(made('b1', { title: 'Build the page', command: 'npm run build', sessionId: 'past', kind: 'command', createdAt: now - 8e4, completedAt: now - 7e4, output: 'bundle is 412 kB\nbuilt in 9 s' })); s.stop();
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), ...before, '--resume', 'past', ...after, '-C', e.ws], { windowsHide: true, stdio: [input, 'pipe', 'pipe'], env: { ...process.env, COMEDY_NO_LISTEN: '', COMEDY_ENGINE_APPS: '0', USERPROFILE: e.home, HOME: e.home, COMEDY_DATA: e.data, COMEDY_OUTPUT_DIR: e.out, COMEDY_OBSIDIAN_DATA_BASE: e.obs, ...env } });
  closers.push(() => child.kill()); const r = { child, bodies, ws: e.ws, raw: '', get out() { return r.raw.replace(/\x1b\[[\d;]*m/g, ''); } }; for (const pipe of [child.stdout, child.stderr]) pipe.on('data', (d) => { r.raw += d; });
  r.ended = new Promise((done) => { const t = setTimeout(() => { child.kill(); done(-1); }, 120000); child.on('close', (c) => { clearTimeout(t); done(c); }); }); return r;
}
// One run of it. Gives what it printed and what the model was sent.
async function terminal(name, ask, args) { const r = await comedy(name, ['run', ask], args); assert.equal(await r.ended, 0, r.out.slice(-1500)); return r; }
const said = (b) => b.messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n'); const offers = (b) => (b.tools || []).map((t) => t.function.name);

test('in the terminal: a cloud model reads what ran before a restart by itself, in Agent mode and in Chat mode', { timeout: 200000 }, async () => {
  await Promise.all(['agent', 'chat'].map(async (mode) => {
    const { bodies } = await terminal(`cloud-${mode}`, 'What did the build print?', ['--model', 'openai:gpt-5-mini', '--mode', mode]); const asked = bodies.filter((b) => /what did the build print/i.test(said(b)) && b.tools?.length);
    assert.ok(offers(asked[0]).includes('read_tasks'), `${mode}: at hand from the first step`); assert.doesNotMatch(said(asked[0]), /412 kB/, 'nothing is attached: it looks itself'); assert.match(asked.at(-1).messages.filter((m) => m.role === 'tool').map((m) => m.content).join('\n'), /Build the page :: npm run build[\s\S]*last line: built in 9 s/, mode);
  }));
});

test('in the terminal: a model on this PC gets what ran with the question, with tool calling and without, and only then', { timeout: 200000 }, async () => {
  const [calls, plain, other] = await Promise.all([['calls', 'agent', 'What did the build print?'], ['plain', 'chat', 'How did it go, which test failed?'], ['plain', 'chat', 'Tell me a joke about bees']].map(([model, mode, ask], i) => terminal(`${model}${i}`, ask, ['--model', `ollama:${model}:1b`, '--mode', mode])));
  for (const r of [calls, plain]) { assert.match(r.out, /what ran before/); assert.match(said(r.bodies.filter((b) => /what did the build print|which test failed/i.test(said(b)))[0]), /What ran before, looked up by Comedy Harness[\s\S]*bundle is 412 kB[\s\S]*nothing has to run again/); }
  assert.ok(other.bodies.length); assert.ok(other.bodies.every((b) => !/412 kB/.test(said(b))), 'another question gets nothing attached');
});

test('in the terminal: /tasks lists and shows what ran before, and stops what the AI is waiting for while it works', { timeout: 150000 }, async () => {
  const r = await comedy('typed', ['chat'], ['--model', 'ollama:calls:1b', '--perm', 'turbo'], { input: 'pipe', env: { COMEDY_STDIN_LIVE: '1' } }); fs.writeFileSync(path.join(r.ws, 'wait.mjs'), "console.log('waiting at the door'); setInterval(() => {}, 1000);\n");
  const type = async (line, shows) => { const from = r.out.length; r.child.stdin.write(`${line}\n`); return until(() => shows.exec(r.out.slice(from)), `${shows} after "${line}"`, 40000).catch((e) => { throw new Error(`${e.message}, got: ${r.out.slice(from).slice(-900)}`); }); };
  await type('/tasks', /task_b1`?\s+· done in 10s, .*Build the page:\s+`?npm run build/); await type('/tasks b1', /\$ npm run build\s+bundle is 412 kB\s+built in 9 s/);
  await type('Hold the door', /node wait\.mjs/); const [, id] = await until(() => /(task_[0-9a-f]+)`?\s+· running for/.exec(r.out) || (r.child.stdin.write('/tasks\n'), wait(700).then(() => null)), 'the list while the AI waits', 3000);
  await until(() => /waiting at the door/.test(r.out) || (r.child.stdin.write(`/tasks ${id}\n`), wait(700).then(() => null)), 'what it printed so far', 3000);
  await type(`/tasks stop ${id}`, /Stopped “Hold on”/); await until(() => /All right\./.test(r.out), 'the AI to go on');
  const told = r.bodies.at(-1).messages.filter((m) => m.role === 'tool').at(-1).content; assert.match(told, /waiting at the door/); assert.match(told, /stopped/i, 'the AI is told that it was stopped');
  await type('/tasks clear', /Cleared 2 finished tasks/); r.child.stdin.write('/exit\n'); assert.equal(await r.ended, 0, r.out.slice(-1500));
});

// The last one: it closes everything this file's server started.
test('Comedy Harness closes: the commands the AI still waits for end too, with the programs they started', async () => {
  file('stay.mjs', 'console.log(`it is ${process.pid}`); setInterval(() => {}, 1000);\n'); const going = [1, 2].map((n) => run({ command: 'node stay.mjs', description: `Stay ${n}` }, chatOfMine('closing-chat')).catch(() => {}));
  const rows = await until(async () => { const all = (await srv.tasksOf('closing-chat')).filter((t) => /it is \d+/.test(t.last)); return all.length === 2 && all; }, 'both to run'); const pids = rows.map((t) => Number(/it is (\d+)/.exec(t.last)[1])); for (const pid of pids) assert.ok(alive(pid)); assert.deepEqual(rows.map((t) => t.kind), ['command', 'command']);
  srv.stopBackgroundTasks(); await until(() => !pids.some(alive), 'the programs to end'); await Promise.all(going);
  assert.deepEqual((await srv.taskStore.list('closing-chat')).map((t) => t.status), ['killed', 'killed'], 'and they are written down as stopped');
});
