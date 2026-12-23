// The GitHub bot's name (2026-12-23): Comedy Agent where people read it, comedy-agent[bot] and @comedy-agent on GitHub.
// Until then it was "ComedyAgent" and "comedyagent[bot]". What a PC or GitHub still has from that time keeps working: saved
// settings, API keys, the start of Strata, the runner's task, its comments, and comments that call it by the older name.
// Run: node --test scripts/checks/comedy-agent-name.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_BOT_NAME, DEFAULT_MENTION, readFileConfig, sanitizeConfig, saveConfig } from '../comedy-agent/config.mjs';
import { isMentioned, parseEvent, checkAutoFixEligibility } from '../comedy-agent/fix-agent.mjs';
import { isBotAuthor, lastReviewed, MARK } from '../comedy-agent/review-engine.mjs';
import { DEFAULT_APP_NAME, botLoginOf, buildManifest, renderManifestFormHtml } from '../comedy-agent/create-github-app.mjs';
import { STRATA_TASK, OLD_STRATA_TASK, STRATA_LAUNCHD_LABEL, OLD_STRATA_LAUNCHD_LABEL, buildWindowsStrataTaskPs, ensureStrata, getStrataBackgroundStatus, installStrataBackgroundServiceSync, removeStrataBackgroundService, strataTaskName } from '../comedy-agent/strata.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmpDir = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-agent-name-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

// Where the old name is still needed, and why. Everything else says Comedy Agent.
const NEEDED = {
  'scripts/comedy-agent/keys.mjs': 'the API keys saved before are locked with these letters: with others they could never be opened again',
  'scripts/comedy-agent/config.mjs': 'saved settings with the old names are read as the new ones',
  'scripts/comedy-agent/strata.mjs': 'the start of Strata a PC already has',
  'scripts/comedy-agent/install-service.mjs': 'the runner task a PC already has',
  'scripts/comedy-agent/review-engine.mjs': 'comments the bot wrote under its old login',
  'scripts/comedy-agent/fix-agent.mjs': 'pushes under the old login, and comments that call it @ComedyAgent',
  '.github/workflows/comedy-agent.yml': 'comments that call it @ComedyAgent',
  'scripts/i18n/style.mjs': 'the wrong spellings the check looks for', 'scripts/i18n/text-rules.md': 'the wrong spelling, as an example',
};
test('the old name is only where something from before still needs it', () => {
  const found = execFileSync('git', ['grep', '-l', '-I', '-E', '[Cc]omedy[Aa]gent', '--', '.', ':!scripts/checks', ':!scripts/pixel-audit'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  assert.deepEqual(found.filter((f) => !NEEDED[f]), [], 'write Comedy Agent where people read it, comedy-agent[bot] for its login and @comedy-agent to call it');
  for (const f of Object.keys(NEEDED)) assert.ok(found.includes(f), `${f} no longer needs the old name: take it off this list`);
  assert.equal((read('scripts/comedy-agent/keys.mjs').match(/ComedyAgent/g) || []).length, 1, 'only the letters the keys are locked with');
  assert.match(read('scripts/comedy-agent/keys.mjs'), /GetBytes\('ComedyAgent keys'\)/);
});

test('the workflows say "Comedy Agent review" and "Comedy Agent", and the ids others look up are the same as before', () => {
  assert.match(read('.github/workflows/comedy-agent-review.yml'), /^name: Comedy Agent review\n/); assert.match(read('.github/workflows/comedy-agent.yml'), /^name: Comedy Agent\n/);
  const review = read('.github/workflows/comedy-agent-review.yml'); const jobs = review.slice(review.indexOf('\njobs:\n'));
  assert.deepEqual([...jobs.matchAll(/^ {2}([a-z][a-z-]*):$/gm)].map((m) => m[1]), ['input', 'review', 'comedy-agent-review', 'auto-fix']);
  const triage = read('.github/workflows/triage.yml'); assert.match(triage, /workflows\/comedy-agent-review\.yml\/runs/, 'found by its file, not by its name'); assert.match(triage, /"comedy-agent-review"|'comedy-agent-review'|== *\\?"comedy-agent-review/, 'and the job by its id');
  for (const f of fs.readdirSync(path.join(ROOT, '.github', 'workflows'))) assert.doesNotMatch(read(`.github/workflows/${f}`), /^\s*workflow_run:/m, `${f}: a workflow that waits for another one by name has to know the new name`);
});

test('its login, how it is called and the name of a new GitHub App', () => {
  assert.equal(DEFAULT_BOT_NAME, 'comedy-agent[bot]'); assert.equal(DEFAULT_MENTION, '@comedy-agent'); assert.equal(DEFAULT_APP_NAME, 'Comedy Agent');
  // GitHub makes the login from the app's name.
  for (const [name, login] of [['Comedy Agent', 'comedy-agent[bot]'], ['Comedy Agent 1-7x2', 'comedy-agent-1-7x2[bot]'], ['  My.Bot_2 ', 'my-bot_2[bot]'], ['', 'comedy-agent[bot]']]) assert.equal(botLoginOf(name), login, name);
  const manifest = buildManifest({ repo: 'o/r', redirectUrl: 'http://127.0.0.1:1/x' }); assert.equal(manifest.name, 'Comedy Agent');
  assert.match(renderManifestFormHtml({ manifest, targetUrl: 'https://github.com/settings/apps/new', repo: 'o/r' }), />comedy-agent\[bot\]<\/span>/);
});

test('settings saved under the old name are read with the new one; a name of your own stays', (t) => {
  const old = sanitizeConfig({ botName: 'comedyagent[bot]', botEmail: '368673012+comedyagent[bot]@users.noreply.github.com', mentionHandle: '@ComedyAgent' });
  assert.deepEqual([old.botName, old.botEmail, old.mentionHandle], ['comedy-agent[bot]', '368673012+comedy-agent[bot]@users.noreply.github.com', '@comedy-agent']);
  assert.equal(sanitizeConfig({ botName: 'ComedyAgent[bot]' }).botName, 'comedy-agent[bot]'); assert.equal(sanitizeConfig({ mentionHandle: 'comedyagent' }).mentionHandle, '@comedy-agent');
  const own = sanitizeConfig({ botName: 'ComedyAgent-1-7x2[bot]', botEmail: 'comedyagent[bot]@example.org', mentionHandle: '@ComedyAgentToo' });
  assert.deepEqual([own.botName, own.botEmail, own.mentionHandle], ['ComedyAgent-1-7x2[bot]', 'comedyagent[bot]@example.org', '@ComedyAgentToo']);
  // Changing one setting writes the new names into the file.
  const configPath = path.join(tmpDir(t), 'config.json'); fs.writeFileSync(configPath, JSON.stringify({ botName: 'comedyagent[bot]', mentionHandle: '@ComedyAgent', autoFix: false }));
  assert.equal(readFileConfig({ configPath }).botName, 'comedy-agent[bot]'); saveConfig({ thinking: 'off' }, { configPath });
  const file = JSON.parse(fs.readFileSync(configPath, 'utf8')); assert.equal(file.botName, 'comedy-agent[bot]'); assert.equal(file.mentionHandle, '@comedy-agent'); assert.equal(file.autoFix, false, 'and nothing else changes');
});

test('comments and pushes under both logins are its own, and both spellings call it', () => {
  const sha = 'a'.repeat(40); const comment = (login) => [{ user: { login }, body: `${MARK} sha=${sha} -->` }];
  for (const login of ['comedy-agent[bot]', 'comedyagent[bot]', 'Comedy-Agent[bot]']) { assert.equal(isBotAuthor(login), true, login); assert.equal(lastReviewed(comment(login)), sha, login); }
  for (const login of ['comedy-agent', 'comedy-agent-2[bot]', 'somebody']) { assert.equal(isBotAuthor(login), false, login); assert.notEqual(lastReviewed(comment(login)), sha, `${login} can't say what was reviewed`); }
  for (const s of ['@comedy-agent please fix this', 'Hey @Comedy-Agent!', '@ComedyAgent please fix this', '@comedyagent why?']) assert.equal(isMentioned(s), true, s);
  for (const s of ['Comedy Agent did this', '@comedy-agents', 'mail@comedy-agent.dev', '`@comedy-agent`', '> @comedy-agent']) assert.equal(isMentioned(s), false, s);
  const event = parseEvent('issue_comment', { action: 'created', issue: { number: 5 }, comment: { id: 1, body: '@comedy-agent explain', user: { login: 'me' } }, sender: { login: 'me' } }, { actor: 'me' }); assert.equal(event.shouldRun, true);
});

test('its pushes in a row are counted under both logins, so auto-fix still stops by itself', () => {
  const sha = 'b'.repeat(40);
  const ask = (runs, commits = []) => checkAutoFixEligibility({ repo: 'o/r', pr: 5, sha, branch: 'texts', ghExec: (args) => {
    const at = args[1];
    if (at.includes('/contents/')) return 'same';
    if (at.includes('/labels')) return '';
    if (at.includes('/actions/workflows/')) return JSON.stringify({ workflow_runs: runs.map((login) => ({ actor: { login } })) });
    if (at.includes('/commits')) return commits.map((login) => `x\tx@example.org\t${login}`).join('\n');
    return JSON.stringify({ state: 'open', head: { sha, ref: 'texts', repo: { full_name: 'o/r' } }, labels: [] });
  } });
  assert.equal(ask(['me']).row, 0); assert.equal(ask(['comedy-agent[bot]', 'me']).row, 1);
  const mixed = Array.from({ length: 12 }, (_, i) => (i % 2 ? 'comedyagent[bot]' : 'comedy-agent[bot]'));
  for (const r of [ask(mixed), ask(['me'], ['me', ...mixed])]) { assert.equal(r.ok, false); assert.match(r.reason, /times in a row/); }
  assert.equal(ask(['somebody[bot]', ...mixed]).row, 0, 'another bot is not this one');
});

test('Windows: a start of Strata made under the old name is found, used, and replaced by the new one', async (t) => {
  const has = (...names) => (file, args) => { const [what, , name] = args; if (what === '/Query' && !names.includes(name)) throw new Error('ERROR: The system cannot find the file specified.'); return ''; };
  assert.equal(strataTaskName({ exec: has(STRATA_TASK, OLD_STRATA_TASK) }), STRATA_TASK, 'the new one first'); assert.equal(strataTaskName({ exec: has(OLD_STRATA_TASK) }), OLD_STRATA_TASK); assert.equal(strataTaskName({ exec: has() }), '');
  assert.equal(strataTaskName({ exec: has(OLD_STRATA_TASK), task: 'My own' }), '', 'another task has no older name');
  // The runner service has no Strata of its own: it asks for the task that is there.
  const calls = []; const known = has(OLD_STRATA_TASK);
  const r = await ensureStrata({ strataUrl: 'http://127.0.0.1:9', strataAutoStart: true, models: { default: 'strata/x' } }, { env: { COMEDY_STRATA_CLI: path.join(tmpDir(t), 'none') }, platform: 'win32', exec: (file, args) => { calls.push(args.join(' ')); return known(file, args); }, fetchImpl: async () => { throw new Error('nobody there'); }, waitMs: 60, pollMs: 20 });
  assert.equal(r.started, true); assert.deepEqual(calls, [`/Query /TN ${STRATA_TASK}`, `/Query /TN ${OLD_STRATA_TASK}`, `/Run /TN ${OLD_STRATA_TASK}`]);
  const ps = buildWindowsStrataTaskPs({ script: 'C:\\x\\start-strata.js', profile: 'p' });
  assert.ok(ps.indexOf(`Register-ScheduledTask -TaskName '${STRATA_TASK}'`) < ps.indexOf(`Unregister-ScheduledTask -TaskName '${OLD_STRATA_TASK}'`), 'made first, then the old one goes'); assert.match(ps, /if \(Get-ScheduledTask -TaskName 'Comedy Agent Strata' [^{]*\) \{ Unregister-ScheduledTask/, 'and only once the new one is there');
  assert.doesNotMatch(buildWindowsStrataTaskPs({ script: 'x', profile: 'p', task: 'My own' }), /Unregister/);
  const said = []; removeStrataBackgroundService({ platform: 'win32', dir: tmpDir(t), exec: (file, args) => { said.push(args.at(-1)); return ''; } });
  for (const name of [STRATA_TASK, OLD_STRATA_TASK]) assert.ok(said.join('\n').includes(`Unregister-ScheduledTask -TaskName '${name}'`), `${name} is removed too`);
  const state = getStrataBackgroundStatus({}, { platform: 'win32', homeDir: tmpDir(t), env: {}, exec: () => JSON.stringify({ exists: true, name: OLD_STRATA_TASK, state: 'Ready', atLogon: true }) }); assert.equal(state.name, OLD_STRATA_TASK, 'the app says the name Windows shows'); assert.equal(state.installed, true);
});

test('macOS: the LaunchAgent with the old name is found, and replaced by the new one', (t) => {
  const home = tmpDir(t); const dir = path.join(home, 'Library', 'LaunchAgents'); fs.mkdirSync(dir, { recursive: true });
  const cli = path.join(home, 'strata'); fs.writeFileSync(cli, '#!/bin/sh\n'); const old = path.join(dir, `${OLD_STRATA_LAUNCHD_LABEL}.plist`); const now = path.join(dir, `${STRATA_LAUNCHD_LABEL}.plist`);
  fs.writeFileSync(old, `<key>Label</key><string>${OLD_STRATA_LAUNCHD_LABEL}</string><string>--profile</string>\n<string>mine</string><key>RunAtLoad</key><true/>`);
  const calls = []; const opts = { env: { COMEDY_STRATA_CLI: cli }, platform: 'darwin', homeDir: home, exec: (file, args) => { calls.push([file, ...args].join(' ')); return ''; } };
  const before = getStrataBackgroundStatus({}, opts); assert.deepEqual([before.installed, before.name, before.profile, before.atLogon], [true, OLD_STRATA_LAUNCHD_LABEL, 'mine', true]);
  const made = installStrataBackgroundServiceSync({ strataUrl: 'http://127.0.0.1:8080', strataProfile: 'mine' }, opts); assert.equal(made.ok, true, made.error);
  assert.equal(fs.existsSync(now), true); assert.equal(fs.existsSync(old), false, 'two of them would start Strata twice'); assert.ok(calls.includes(`launchctl unload ${old}`));
  assert.equal(getStrataBackgroundStatus({}, opts).name, STRATA_LAUNCHD_LABEL);
  fs.writeFileSync(old, 'x'); removeStrataBackgroundService(opts); assert.deepEqual(fs.readdirSync(dir), [], 'removing takes both');
});

test('Windows: the runner\'s task at sign-in is found under both names, and the old one goes when the new one is made', () => {
  const src = read('scripts/comedy-agent/install-service.mjs');
  assert.match(src, /const RUNNER_TASK = 'Comedy Agent Runner';/); assert.match(src, /const OLD_RUNNER_TASK = 'ComedyAgentRunner';/);
  const made = src.indexOf("'/TN', RUNNER_TASK"); const gone = src.indexOf("'/Delete', '/F', '/TN', OLD_RUNNER_TASK"); assert.ok(made > 0 && gone > made, 'made first, then the old one goes');
  assert.match(src, /'\$\{RUNNER_TASK\}','\$\{OLD_RUNNER_TASK\}' \| ForEach-Object \{ Get-ScheduledTask/);
});
