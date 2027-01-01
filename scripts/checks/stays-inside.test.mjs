// "Make sure everything that only run inside Comedy Harness and won't affect user PC like built-in browser require no need to ask user
// for permission" (the user, 2027-01-01). What that is, and what it isn't: public/approval.js staysInside. (The browser itself:
// browser-approval.test.mjs; a tool an AI made always asks: own-tools.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalDecision, needsApproval } from '../../public/approval.js';

const ctx = (preset, more = {}) => ({ preset, grants: [], inside: () => true, mode: 'agent', allowlistCommands: [], allowlistDomains: [], externalFiles: 'ask', internetAccess: 'on', isMcp: () => false, ...more }); const ask = (name, args, preset = 'reads', more = {}) => needsApproval({ name, args }, ctx(preset, more));
const INSIDE = [['remember', { text: 'x' }], ['remember', { id: 'a', text: 'x' }], ['memory_forget', { id: 'a' }], ['read_chat_notes', {}], ['delegate_task', { task: 'x' }], ['hand_off_task', {}], ['run_code', { code: 'return 1' }], ['run_e2e', {}], ['manage_automations', { action: 'pause', id: 'x' }], ['manage_automations', { action: 'change', id: 'x' }], ['manage_automations', { action: 'run', id: 'x' }], ['manage_task', { action: 'stop', id: '1' }], ['roll_dice', {}], ['todo_write', {}]];
const ON_THE_PC = [['write_file', { path: 'a.txt' }], ['edit_file', { path: 'a.txt' }], ['delete_file', { path: 'a.txt' }], ['run_command', { command: 'node a.js' }], ['manage_task', { action: 'start', command: 'node a.js' }], ['open_application', { target: 'notepad' }], ['screen_capture', {}], ['computer', { action: 'click' }], ['read_clipboard', {}], ['write_clipboard', { text: 'x' }], ['user_browser', { action: 'read' }], ['preview_start', {}], ['run_e2e', { headed: true }], ['enter_worktree', {}], ['package_app', {}]];
const FROM_NOW_ON = [['create_skill', { name: 'x' }], ['manage_mcp', { action: 'add', name: 'x', command: 'npx x' }], ['manage_automations', { action: 'delete', id: 'x' }], ['make_tool', { action: 'create', name: 'x', code: 'return 1' }], ['own_x', {}], ['http_request', { url: 'https://a.b', method: 'POST' }], ['github_releases', { action: 'create', tag: 'v1' }]];

test('what stays inside the app asks nobody, but in "Ask Every Time"', () => {
  for (const [name, args] of INSIDE) { for (const preset of ['reads', 'workspace', 'sandbox', 'auto', 'dontask', 'all']) assert.equal(approvalDecision({ name, args }, ctx(preset)), 'run', `${name} ${JSON.stringify(args)} ${preset}`); if (!['todo_write', 'remember', 'hand_off_task'].includes(name) || args.id) assert.ok(ask(name, args, 'ask'), `${name} in Ask Every Time`); }
});
test('what touches the PC asks as before, and so does what can\'t be undone or counts from now on', () => {
  for (const [name, args] of [...ON_THE_PC, ...FROM_NOW_ON]) assert.ok(ask(name, args), `${name} ${JSON.stringify(args)}`); assert.ok(ask('run_code', { code: 'await servers.github.create_issue({})' }), 'code that calls MCP servers'); assert.ok(ask('run_code', { code: 'return 1' }, 'reads', { rule: { decision: 'ask' } }), 'a rule of the user says so');
});
test('a new picture, sound or document in its own folder asks nobody; in a project, over a file or into another place it does', () => {
  const own = { ownFolder: true }; for (const n of ['create_image', 'create_sound', 'create_video', 'create_3d', 'create_presentation', 'create_document', 'create_spreadsheet', 'create_pdf', 'create_artifact']) { assert.ok(!ask(n, {}, 'reads', own), n); assert.ok(!ask(n, { path: 'scratchpad/a.png' }, 'reads', own), n); assert.ok(ask(n, {}), `${n} in a project`); assert.ok(ask(n, { path: 'a.png' }, 'reads', own), `${n} with a place`); assert.ok(ask(n, {}, 'ask', own), n); }
  assert.ok(ask('create_image', { source: 'a.svg', changes: [{}] }, 'reads', own), 'a file that is there is changed');
});
