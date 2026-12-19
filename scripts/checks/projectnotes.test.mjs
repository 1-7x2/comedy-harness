// Checks for project notes in Obsidian (lib/projectnotes.js, public/projectnotes.js): finding the project a chat works
// on in the vault (its folder, a name the user gave, a project the message names or describes), making a new
// project's notes with the plainest name, the log entry after each job, the rules the user states going into
// "Working With Me", and folders marked "DO NOT READ" left alone. Every vault is a throwaway one in the system temp
// folder. Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'ch-projnotes-'));
process.env.COMEDY_OBSIDIAN_DATA_BASE = path.join(root, '_data');
const pn = await import('../../lib/projectnotes.js');
const ob = await import('../../lib/obsidian.js');
const { userRules, basicProjectName, logEntry, plainFacts, replyGist, loggable } = await import('../../public/projectnotes.js');
const { reportFacts } = await import('../../public/report.js');
test.after(() => fsp.rm(root, { recursive: true, force: true }));

const write = async (rel, text) => { const full = path.join(root, rel); await fsp.mkdir(path.dirname(full), { recursive: true }); await fsp.writeFile(full, text, 'utf8'); return full; };
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const code = path.join(root, 'code');
const vault = path.join(root, 'vault');
await fsp.mkdir(path.join(vault, '.obsidian'), { recursive: true });
// A vault like the user's: a folder of AI notes holding one project, a topic folder, and a private one.
await write('vault/Claude Notes/Comedy Harness/Comedy Harness - Project Context.md', `---\ntags:\n  - project\n---\n\n# Comedy Harness: Project Context\n\n> [!info] For the next Claude session\n> Read this first.\n\n## What it is\n\n**Comedy Harness** is a local AI agent desktop app for Windows. It is a rebuild of **DeepSeek Harness** with Ollama models.\n\n## Where it lives\n\n- **Project folder:** \`${path.join(code, 'Comedy Harness')}\`\n`);
await write('vault/Claude Notes/Comedy Harness/Working With Me.md', '# Working With Me\n\n## Rules the user set\n\n- **Always ask before downloading anything.** Name what and how big.\n- **No sign-in.**\n\n## Style\n\n- Dark only.\n');
await write('vault/Claude Notes/Comedy Harness/Session 2026-11-29 - Token Tools.md', '# Session\n');
await write('vault/Garden/Tomatoes.md', '# Tomatoes\n');
await write('vault/DO NOT READ/Secret.md', '# Secret\nnever show this\n');
for (const d of ['Comedy Harness', 'Calculator', 'Garden', 'calc/src']) await fsp.mkdir(path.join(code, d), { recursive: true });
await write('code/Calculator/README.md', '# Calculator\n\nA small calculator for the desktop with big buttons and a history list.\n');

test('the project is found by its folder, its name in the notes, or the path the notes give', async () => {
  const p = await pn.findProject(vault, { workspace: path.join(code, 'Comedy Harness'), hint: 'fix the sidebar' });
  assert.equal(p.rel, 'Claude Notes/Comedy Harness');
  assert.equal(p.by, 'path'); // the context note names this folder
  const moved = await pn.findProject(vault, { workspace: path.join(root, 'elsewhere', 'Comedy Harness') });
  assert.equal(moved?.rel, 'Claude Notes/Comedy Harness');
  assert.equal(moved.by, 'folder');
  assert.equal(await pn.findProject(vault, { workspace: path.join(code, 'Calculator'), hint: 'make it look like Comedy Harness' }), null, 'a folder of its own is its own project, whatever the message mentions');
  assert.equal(await pn.findProject(vault, { workspace: path.join(code, 'Garden') }), null, 'a topic folder of the same name is not a project');
});

test('with no folder (or the home folder), the message says which project: a name, a mention or what it does', async () => {
  assert.equal((await pn.findProject(vault, { hint: 'can you fix the comedy harness settings page?' }))?.by, 'mention');
  assert.equal((await pn.findProject(vault, { hint: 'the local agent desktop app for windows with ollama models keeps crashing' }))?.by, 'description');
  assert.equal(await pn.findProject(vault, { hint: 'make me a sandwich recipe' }), null);
  assert.equal(await pn.findProject(vault, { workspace: os.homedir(), hint: 'hello there' }), null);
  assert.equal((await pn.findProject(vault, { workspace: os.homedir(), hint: 'work on comedy harness' }))?.rel, 'Claude Notes/Comedy Harness');
});

test('the brief says what it is, how the user likes to work and the latest notes, and stays short', async () => {
  const r = await pn.projectNotesBrief(vault, { workspace: path.join(code, 'Comedy Harness'), hint: 'hi' });
  assert.match(r.brief, /local AI agent desktop app for Windows/);
  assert.match(r.brief, /- Always ask before downloading anything\. Name what and how big\./);
  assert.match(r.brief, /Session 2026-11-29 - Token Tools/);
  assert.ok(r.brief.length < 1600, `${r.brief.length} chars`);
  assert.equal((await pn.projectNotesBrief('', { workspace: code })).brief, '', 'no vault, no brief');
});

test('a new project gets its folder next to the other projects, named after its folder, with all three notes', async () => {
  const facts = plainFacts(reportFacts([{ name: 'write_file', args: { path: 'index.html' }, content: 'Created index.html', ok: true }, { name: 'run_command', args: { command: 'node test.js' }, content: 'Exit code: 0\nok', ok: true }]));
  const entry = logEntry({ time: '14:32', asked: 'Always use big buttons. Make the calculator', done: replyGist('I made the calculator page. It adds and subtracts.\n\n**Changed**: x'), facts, model: 'gemma4:e4b', chat: 'Calc' });
  const r = await pn.projectNotesLog(vault, { workspace: path.join(code, 'Calculator'), hint: 'Always use big buttons. Make the calculator', firstAsk: 'Make the calculator', entry, rules: userRules('Always use big buttons. Make the calculator'), model: 'gemma4:e4b' });
  assert.equal(r.created, true);
  assert.equal(r.project.rel, 'Claude Notes/Calculator');
  const ctx = read('vault/Claude Notes/Calculator/Calculator - Project Context.md');
  assert.match(ctx, /A small calculator for the desktop with big buttons/); // from its README
  assert.match(ctx, /\[\[Claude Notes\/Calculator\/Log \d{4}-\d{2}-\d{2}\|Log /);
  const log = fs.readFileSync(path.join(vault, r.log), 'utf8');
  assert.match(log, /## 14:32 · Always use big buttons\. Make the calculator/);
  assert.match(log, /- Added: `index\.html`/);
  assert.match(log, /- Ran: `node test\.js` \(worked\)/);
  assert.match(log, /\*\*Done:\*\* I made the calculator page\. It adds and subtracts\./);
  const wwm = read('vault/Claude Notes/Calculator/Working With Me.md');
  assert.match(wwm, /- \(\d{4}-\d{2}-\d{2}\) Always use big buttons\./);
  assert.match(wwm, /Models that worked on it: gemma4:e4b/);
  // The next job finds it by the folder written in its notes, adds to the same day's log, and says a rule only once.
  const again = await pn.projectNotesLog(vault, { workspace: path.join(code, 'Calculator'), hint: 'always use big buttons!', entry: logEntry({ time: '15:00', asked: 'Add a history list', facts }), rules: ['Always use big buttons!'], model: 'qwen2.5-coder:7b' });
  assert.equal(again.created, false);
  assert.equal(again.project.by, 'path');
  assert.equal((fs.readFileSync(path.join(vault, r.log), 'utf8').match(/^## /gm) || []).length, 2);
  const wwm2 = read('vault/Claude Notes/Calculator/Working With Me.md');
  assert.equal((wwm2.match(/big buttons/g) || []).length, 1);
  assert.match(wwm2, /Models that worked on it: gemma4:e4b, qwen2\.5-coder:7b/);
});

test('an existing project\'s own notes are only added to, and a folder named src goes by the folder above it', async () => {
  const before = read('vault/Claude Notes/Comedy Harness/Working With Me.md');
  await pn.projectNotesLog(vault, { workspace: path.join(code, 'Comedy Harness'), hint: 'never use emoji in the UI', entry: logEntry({ time: '09:00', asked: 'fix it', facts: plainFacts(reportFacts([])), reads: ['a.js'] }), rules: userRules('never use emoji in the UI'), model: 'gemma4:e4b' });
  const after = read('vault/Claude Notes/Comedy Harness/Working With Me.md');
  assert.ok(after.startsWith(before.replace(/\s+$/, '').split('\n## Style')[0]), 'what was there stays');
  assert.match(after, /- \*\*No sign-in\.\*\*\n- \(\d{4}-\d{2}-\d{2}\) Never use emoji in the UI\./);
  assert.match(after, /## Style\n\n- Dark only\./);
  assert.ok(!fs.existsSync(path.join(vault, 'Claude Notes/Comedy Harness/Comedy Harness - Project Context 2.md')));
  assert.equal(pn.projectFolderName(path.join(code, 'calc', 'src')), 'calc');
  assert.equal(pn.projectFolderName(os.homedir()), '');
});

test('a folder marked DO NOT READ is never listed, searched, read or written', async () => {
  const { notes, folders } = await ob.listNotes(vault);
  assert.ok(!notes.some((n) => /secret/i.test(n.name)) && !folders.some((f) => /do not read/i.test(f.rel)));
  assert.throws(() => ob.inVault(vault, 'DO NOT READ/Secret.md'), /not to be read/);
  const tools = ob.obsidianTools({ vaultFor: () => vault });
  assert.match((await tools.note_search({ query: 'never show' }, '')).text, /^No notes match/);
});

test('rules: only sentences that start like a rule, in several languages; tasks, bugs and questions are not rules', () => {
  assert.deepEqual(userRules('Always ask before downloading anything. Fix the login bug. It never loads on mobile.'), ['Always ask before downloading anything.']);
  assert.deepEqual(userRules('oh btw never use emoji in the UI'), ['Never use emoji in the UI.']);
  assert.deepEqual(userRules("please don't touch index.html. I don't know why it breaks. why does it crash?"), []);
  assert.deepEqual(userRules('jangan pakai emoji ya. pastikan jalan di HP'), ['Jangan pakai emoji ya.', 'Pastikan jalan di HP.']);
  assert.deepEqual(userRules('今後は日本語で答えてください。'), ['今後は日本語で答えてください。']);
  assert.equal(userRules('I prefer dark themes. I like it.').length, 1);
});

test('the plainest name: "calculator project" for a calculator app, "timer project" for a timer app', () => {
  assert.equal(basicProjectName('create a simple calculator app'), 'Calculator Project');
  assert.equal(basicProjectName('make me a timer app'), 'Timer Project');
  assert.equal(basicProjectName('my timer app is broken'), 'Timer Project');
  assert.equal(basicProjectName('buatkan aplikasi kalkulator'), 'Kalkulator Project');
  assert.equal(basicProjectName('fix the bug'), '');
  assert.equal(pn.planName({ workspace: path.join(code, 'New folder'), hint: 'make a timer app' }), 'Timer Project');
  assert.equal(pn.planName({ workspace: path.join(code, 'Calculator'), hint: 'make it, and name it Calcy Pro' }), 'Calcy Pro');
  assert.equal(pn.planName({ workspace: path.join(code, 'Calculator'), hint: 'add a button' }), 'Calculator');
});

test('only turns that used tools on the project are logged; a rule said in passing still goes into Working With Me', async () => {
  assert.equal(loggable(plainFacts(reportFacts([]))), false);
  assert.equal(loggable(plainFacts(reportFacts([])), ['README.md']), true);
  const logBefore = fs.readdirSync(path.join(vault, 'Claude Notes/Calculator')).filter((f) => f.startsWith('Log ')).map((f) => read(`vault/Claude Notes/Calculator/${f}`)).join('');
  const r = await pn.projectNotesLog(vault, { workspace: path.join(code, 'Calculator'), hint: 'Always keep the UI dark.', entry: '', rules: ['Always keep the UI dark.'], model: 'gemma4:e4b' });
  assert.equal(r.ok, true); assert.equal(r.log, ''); assert.deepEqual(r.rules, ['Always keep the UI dark.']);
  assert.match(read('vault/Claude Notes/Calculator/Working With Me.md'), /Always keep the UI dark\./);
  assert.equal(fs.readdirSync(path.join(vault, 'Claude Notes/Calculator')).filter((f) => f.startsWith('Log ')).map((f) => read(`vault/Claude Notes/Calculator/${f}`)).join(''), logBefore);
  assert.equal((await pn.projectNotesLog(vault, { workspace: path.join(code, 'Calculator'), entry: '', rules: [] })).ok, false, 'nothing to write: nothing written');
  assert.doesNotMatch(logEntry({ time: '1:00', asked: 'make a timer app now', chat: 'make a timer app…' }), /chat “/, 'a title that only repeats the request is left out');
});

test('a project sorted into "important" and "Logs": both belong to it, and the day\'s log goes to Logs', async () => {
  const v = path.join(root, 'sorted'); await fsp.mkdir(path.join(v, '.obsidian'), { recursive: true }); const ws = path.join(code, 'Comedy Harness');
  await write('sorted/AI Notes/Comedy Harness/important/Comedy Harness - Project Context.md', `# Comedy Harness: Project Context\n\n## What it is\n\nA local AI agent desktop app for Windows, macOS and Linux.\n\n## Where it lives\n\n- Project folder: \`${ws}\`\n`);
  await write('sorted/AI Notes/Comedy Harness/important/Working With Me.md', '# Working With Me\n\n## Rules the user set\n\n- Never turn on auto-fix.\n');
  await write('sorted/AI Notes/Comedy Harness/Logs/Session 2026-12-18 - One Set of Text Rules.md', '# Session\n');
  const p = await pn.findProject(v, { workspace: ws });
  assert.equal(p.rel, 'AI Notes/Comedy Harness', 'the folder above, not "important"'); assert.equal(p.by, 'path');
  assert.equal((await pn.findProject(v, { hint: 'work on the comedy harness sidebar' }))?.rel, 'AI Notes/Comedy Harness');
  assert.equal(await pn.findProject(v, { hint: 'this is important, please look at the logs' }), null, 'neither is a project of its own');
  const { brief } = await pn.projectNotesBrief(v, { workspace: ws });
  assert.match(brief, /the folder "AI Notes\/Comedy Harness" .* what matters most is in its "important" folder\./); assert.match(brief, /- Never turn on auto-fix\./); assert.match(brief, /Session 2026-12-18/);
  const entry = logEntry({ time: '10:00', asked: 'Fix the sidebar', done: 'Fixed it.', facts: plainFacts(reportFacts([{ name: 'write_file', args: { path: 'a.js' }, content: 'Created a.js', ok: true }])), model: 'm', chat: 'Sidebar' });
  const r = await pn.projectNotesLog(v, { workspace: ws, entry, rules: ['Always use labels on every pull request.'], model: 'gemma4:e4b' });
  assert.equal(r.created, false); assert.match(r.log, /^AI Notes\/Comedy Harness\/Logs\/Log \d{4}-\d{2}-\d{2}\.md$/);
  assert.match(fs.readFileSync(path.join(v, 'AI Notes/Comedy Harness/important/Comedy Harness - Project Context.md'), 'utf8'), /\[\[AI Notes\/Comedy Harness\/Logs\/Log /);
  assert.match(fs.readFileSync(path.join(v, 'AI Notes/Comedy Harness/important/Working With Me.md'), 'utf8'), /Always use labels on every pull request\./);
  assert.deepEqual(fs.readdirSync(path.join(v, 'AI Notes/Comedy Harness')).sort(), ['Logs', 'important'], 'nothing new beside them');
  // Only one of the two folders, and a missing note: made where the others are.
  const half = path.join(root, 'half'); await fsp.mkdir(path.join(half, '.obsidian'), { recursive: true });
  await write('half/Calculator/important/Calculator - Project Context.md', '# Calculator: Project Context\n'); await write('half/Calculator/Notes.md', '# Notes\n');
  const h = await pn.projectNotesLog(half, { workspace: path.join(code, 'Calculator'), entry, model: 'm' });
  assert.equal(h.project.rel, 'Calculator'); assert.match(h.log, /^Calculator\/Log /); assert.ok(fs.existsSync(path.join(half, 'Calculator/important/Working With Me.md')));
});
