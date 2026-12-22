// Checks for the second 2026-11-28 round: schedules with cron (public/schedule.js), keys encrypted at rest
// (lib/secrets.js), custom helper agents (lib/agents.js), helpers' own Git worktrees (lib/worktrees.js), and the
// note about files a message names (server.js namedFiles). Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseCron, nextCron, nextRun, cronProblem } from '../../public/schedule.js';
import { seal, unseal, isSealed, secretSlots, sealingAvailable, slotFor } from '../../lib/secrets.js';
import { parseAgent, discoverAgents } from '../../lib/agents.js';
import { createHelperWorktree, finishHelperWorktree, listWorktrees, removeWorktree, git } from '../../lib/worktrees.js';
import { TOOL_ALIASES } from '../../public/toolrepair.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-gaps2-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const at = (y, mo, d, h, mi) => +new Date(y, mo - 1, d, h, mi, 0, 0);

test('cron: fields, ranges, steps, names, either-day rule; schedules of every kind', () => {
  assert.equal(nextCron('*/15 * * * *', at(2026, 11, 28, 10, 7)), at(2026, 11, 28, 10, 15));
  assert.equal(nextCron('0 9 * * MON-FRI', at(2026, 11, 28, 10, 0)), at(2026, 11, 30, 9, 0), 'Saturday 28 Nov → Monday 9:00');
  assert.equal(nextCron('30 8 1 * *', at(2026, 11, 28, 10, 0)), at(2026, 12, 1, 8, 30));
  assert.equal(nextCron('0 0 1 JAN *', at(2026, 11, 28, 10, 0)), at(2027, 1, 1, 0, 0));
  assert.equal(nextCron('0 12 13 * FRI', at(2026, 11, 28, 10, 0)), at(2026, 12, 4, 12, 0), 'day 13 OR a Friday, as standard cron');
  assert.equal(nextCron('0 7 * * 7', at(2026, 11, 28, 10, 0)), at(2026, 11, 29, 7, 0), '7 is Sunday too');
  assert.deepEqual([...parseCron('5/20 9-17/4 * * *').min], [5, 25, 45]);
  assert.match(cronProblem('0 9 * *'), /5 parts/);
  assert.match(cronProblem('61 * * * *'), /out of range/);
  assert.equal(cronProblem('*/5 * * * *'), '');
  assert.equal(nextRun({ every: '30', lastRun: at(2026, 11, 28, 10, 0) }), at(2026, 11, 28, 10, 30));
  assert.equal(nextRun({ every: 'daily', time: '09:30', lastRun: at(2026, 11, 28, 10, 0) }), at(2026, 11, 29, 9, 30));
  assert.equal(nextRun({ every: 'cron', cron: '0 * * * *', lastRun: at(2026, 11, 28, 10, 5) }), at(2026, 11, 28, 11, 0));
  const once = new Date(at(2026, 12, 1, 9, 0)).toISOString();
  assert.equal(nextRun({ every: 'once', at: once, created: at(2026, 11, 28, 10, 0) }), at(2026, 12, 1, 9, 0));
  assert.equal(nextRun({ every: 'once', at: once, lastRun: at(2026, 12, 1, 9, 0) }), null, 'a one-time run that ran is done');
  assert.equal(nextRun({ every: 'cron', cron: 'nonsense' }), null);
});

test('keys at rest: sealed with DPAPI, read back, unreadable ones come back as null', { skip: !sealingAvailable() && 'Windows only' }, async () => {
  const [a, b, empty] = await seal(['sk-abc-123', 'ключ-ü', '']);
  assert.ok(isSealed(a) && isSealed(b)); assert.equal(empty, '');
  assert.notEqual(a, 'sk-abc-123');
  assert.deepEqual(await seal(['sk-abc-123']), [a], 'the same value is sealed once');
  assert.deepEqual(await unseal([a, b, 'plain', 'dpapi:AAAAbm90LXJlYWw=']), ['sk-abc-123', 'ключ-ü', 'plain', null]);
  const slots = secretSlots({ apiKeys: { openai: 'x', gone: '' }, searchKeys: { brave: 'y' }, customizations: { mcpServers: [{ name: 'gh', env: { TOKEN: 'z' }, headers: { Authorization: 'Bearer q' } }] } });
  assert.deepEqual(slots.map((s) => s[2]), ['apiKeys/openai', 'searchKeys/brave', 'mcp/gh/env/TOKEN', 'mcp/gh/headers/Authorization']);
});

test('the variables of an environment are kept like the other keys, and an unreadable one goes back where it was', () => {
  const s = { environments: [{ id: 'env-1', envVars: { TOKEN: 'abc', EMPTY: '' } }, { id: 'env-2' }] };
  assert.deepEqual(secretSlots(s).map(([o, k, p]) => [o[k], p]), [['abc', 'env/env-1/TOKEN']]);
  const [o, k] = slotFor(s, 'env/env-2/KEY'); o[k] = 'sealed'; assert.equal(s.environments[1].envVars.KEY, 'sealed'); assert.deepEqual(slotFor(s, 'env/gone/KEY'), [null, '']); assert.deepEqual(secretSlots({ environments: null }), []);
});

test('custom helper agents: front matter, other harnesses\' tool names, project wins over yours', () => {
  const a = parseAgent('---\nname: Test Writer\ndescription: Writes tests\ntools: Read, Grep, Bash, edit_file\nmodel: ollama:qwen2.5-coder:7b\nsteps: 12\nisolation: worktree\n---\nYou write tests.', 'x.md', 'workspace', TOOL_ALIASES);
  assert.equal(a.name, 'test-writer'); assert.equal(a.steps, 12); assert.equal(a.isolation, 'worktree'); assert.equal(a.model, 'ollama:qwen2.5-coder:7b');
  assert.deepEqual(a.tools, ['read_file', 'search_files', 'run_command', 'edit_file']);
  assert.equal(parseAgent('---\nmodel: inherit\n---\nHi', 'plain.md', 'user').model, '');
  const home = path.join(tmp, 'home'); const ws = path.join(tmp, 'agentws');
  fs.mkdirSync(path.join(home, '.comedy', 'agents'), { recursive: true }); fs.mkdirSync(path.join(ws, '.agents', 'agents'), { recursive: true }); fs.mkdirSync(path.join(ws, '.claude', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(home, '.comedy', 'agents', 'reviewer.md'), '---\ndescription: mine\n---\nX');
  fs.writeFileSync(path.join(ws, '.agents', 'agents', 'reviewer.md'), '---\ndescription: the project\'s\n---\nY');
  fs.writeFileSync(path.join(ws, '.agents', 'agents', 'docs.md'), 'Write docs.'); fs.writeFileSync(path.join(ws, '.claude', 'agents', 'claude-only.md'), 'Not read.'); // Claude Code's folder
  const found = discoverAgents(ws, { home, aliases: TOOL_ALIASES });
  assert.deepEqual(found.map((x) => [x.name, x.scope]).sort(), [['docs', 'workspace'], ['reviewer', 'workspace']]);
  assert.equal(found.find((x) => x.name === 'reviewer').description, "the project's");
});

const hasGit = spawnSync('git', ['--version']).status === 0;
test('a helper\'s own worktree: made from the last commit, its changes committed on a branch, listed, removed', { skip: !hasGit && 'no git' }, async () => {
  const repo = path.join(tmp, 'repo');
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'src', 'a.js'), 'one\n');
  await git(['init', '-q'], repo);
  await git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '-A'], repo);
  await git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'first'], repo);
  fs.writeFileSync(path.join(repo, 'src', 'a.js'), 'uncommitted\n');
  const wt = await createHelperWorktree(path.join(repo, 'src'), 'test writer');
  assert.equal(path.basename(wt.path), 'src', 'the same sub-folder inside the copy');
  assert.equal(fs.readFileSync(path.join(wt.path, 'a.js'), 'utf8').replace(/\r\n/g, '\n'), 'one\n', 'from the last commit (git may check it out with CRLF)');
  assert.equal(wt.dirty, 1);
  fs.writeFileSync(path.join(wt.path, 'b.js'), 'two\n');
  const fin = await finishHelperWorktree({ ...wt, message: 'Helper: add b' });
  assert.equal(fin.changed, true); assert.match(fin.stat, /b\.js/); assert.ok(!fs.existsSync(wt.root), 'the copy is removed');
  assert.equal(fs.readFileSync(path.join(repo, 'src', 'a.js'), 'utf8'), 'uncommitted\n', 'the project is untouched');
  const listed = await listWorktrees(repo);
  assert.deepEqual(listed.branches.map((b) => b.name), [fin.branch]);
  const empty = await createHelperWorktree(repo, 'idle');
  assert.deepEqual(await finishHelperWorktree(empty), { changed: false, stat: '', branch: '' }, 'no changes: no branch left');
  await removeWorktree(repo, { branch: fin.branch });
  assert.deepEqual((await listWorktrees(repo)).branches, []);
  await assert.rejects(createHelperWorktree(path.join(tmp, 'agentws'), 'x'), /not a Git repository/);
});

test('files a message names are found in the working folder; libraries and sites are not', async () => {
  process.env.COMEDY_NO_LISTEN = '1';
  process.env.COMEDY_DATA = path.join(tmp, 'data');
  process.env.COMEDY_OBSIDIAN_DATA_BASE = path.join(tmp, 'obs');
  const srv = await import(pathToFileURL(path.join(ROOT, 'server.js')).href);
  await srv.ready;
  const ws = path.join(tmp, 'namedws');
  fs.mkdirSync(path.join(ws, 'lib'), { recursive: true }); fs.mkdirSync(path.join(ws, 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'math.js'), ''); fs.writeFileSync(path.join(ws, 'lib', 'util.ts'), ''); fs.writeFileSync(path.join(ws, 'node_modules', 'x', 'react.js'), '');
  assert.deepEqual(srv.namedFiles(ws, 'math.js has a bug in add, see util.ts; is react.js or node.js better? google.com'), [{ name: 'math.js', paths: ['math.js'] }, { name: 'util.ts', paths: ['lib/util.ts'] }]);
  assert.match(srv.namedFilesNote(srv.namedFiles(ws, 'fix math.js')), /not a library, package or website/);
  assert.deepEqual(srv.namedFiles(ws, 'version 1.2.3 and v2.0'), []);
  // A file-name glob given as search_files' pattern finds those files by name (gemma4 asked for "*.js" that way).
  assert.equal(await srv.tools.search_files({ pattern: '*.js' }, ws), 'Files named *.js (1):\nmath.js\n(Skipped: folders node_modules. To look inside one anyway, give its path.)');
  assert.match(await srv.tools.search_files({ pattern: '**/*.ts', glob: '**/*.ts' }, ws), /lib[\\/]util\.ts/);
  assert.match(await srv.tools.search_files({ pattern: '*.py' }, ws), /^No files named \*\.py in /);
  fs.writeFileSync(path.join(ws, 'notes.md'), 'see math.js and *.js files');
  assert.match(await srv.tools.search_files({ pattern: 'math.js' }, ws), /notes\.md:1: see math\.js/, 'a plain pattern still searches inside files');
  srv.stopMcp(); srv.stopRea();
});
