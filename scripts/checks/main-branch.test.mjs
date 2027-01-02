// Working on the main branch when the user says so (public/mainbranch.js): which words count, in every language of the
// app, how long they count, what the model is told, and that the server then lets the work stay and be pushed there. With
// real temp repositories and a local bare one as "origin". Run: node --test scripts/checks/main-branch.test.mjs. Not packaged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mainWord, mainAllowed } from '../../public/mainbranch.js';
import { gitRule, turnFlags } from '../../public/integrity.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const WORDS = {
  stay: ['make changes to main branch directly', 'Make the changes on main directly', 'work directly on main', 'just work on main', 'no new branch', "don't create a new branch", 'edit the main branch directly please', 'fix the login bug on the main branch', 'do it on main', 'stay on master', 'use the main branch', 'change main directly', 'put it on main, no PR', 'without a separate branch', 'You can make changes directly to main from now on.', 'just do it in the main branch', 'work on master, then tell me', "don't make any branches", 'add a dark mode directly to main', 'commit langsung ke main', 'tanpa branch baru', 'kerjakan langsung di main', 'ubah file ini di branch main', 'jangan buat branch baru', 'directamente a main', 'sin nueva rama', 'trabaja directamente en la rama main', 'directement sur main', 'sans nouvelle branche', 'travaille sur la branche main', 'direkt auf main', 'ohne neuen Branch', 'arbeite auf dem main-Branch', 'direto na main', 'sem novo branch', 'faça isso na branch main', 'работай прямо в main', 'не создавай новую ветку', 'сделай это в ветке main', 'mainブランチに直接変更して', '新しいブランチは作らないで', 'main 브랜치에서 직접 수정해줘', '새 브랜치 만들지 말고 해줘', '直接在 main 上改', '不要新建分支', '在 main 分支上修改', 'open a PR later, but no new branch now', 'apply this patch to main'],
  once: ['commit it to main', 'just push to main', 'push this to main please', 'commit it on the main branch', 'can you push it to main?', 'merge it into master', 'commit saja ke main', 'push ke main', 'сделай коммит и запушь в main', 'mainにプッシュして', 'main에 푸시해줘', '提交到 main', 'commitea esto a main'],
  branch: ["don't work directly on main", 'never commit to main', 'do not push to main', 'avoid working on main', 'make a new branch for this', 'use a separate branch', 'leave main alone', 'jangan di main', 'jangan push ke main', 'crea una nueva rama', 'nicht auf main', 'не меняй main', 'mainには push しないで', '不要在 main 上改', '新建一个分支', '새 브랜치를 만들어줘', 'stop working on main', "don't touch main"],
  '': ['fix main.js', 'update main.js', 'the main page is broken', 'put the button in the main menu', 'write it in the main file', 'work on the main page', 'apply this to main.js', 'open a pull request to main', 'push it and make a PR into main', 'why did you push to main?', 'is this on main?', 'change the loop in main', 'fix the main function', 'add a test for main()', 'the main thing is speed', 'make the main color green', 'what branch am I on?', 'the main window is too small, fix it', 'update the main heading'],
};

// The server comes before the first check: with a top-level await between two of them, Node runs the clean-up below as soon as the ones above it are
// through, and the folder was gone in the middle of the next one (2027-01-02, depending on how fast the server loads).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-main-branch-'));
Object.assign(process.env, { COMEDY_DATA: path.join(tmp, 'data'), COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_NO_LISTEN: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0' });
const srv = await import(pathToFileURL(path.join(ROOT, 'server.js')).href);
await srv.ready;
test.after(() => { srv.stopMcp(); srv.stopRea(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('which words mean main, in ten languages: for the chat, for one message, a branch after all, or nothing', () => {
  for (const [want, list] of Object.entries(WORDS)) for (const t of list) assert.equal(mainWord(t), want, t);
});

test('"work on main" holds for the chat until a branch is asked for; "commit it to main" only for its message', () => {
  assert.equal(mainAllowed(['now also fix the header', 'work on main directly']), true);
  assert.equal(mainAllowed(['now fix the header', 'commit it to main']), false);
  assert.equal(mainAllowed(['fix the header', 'make a new branch for this', 'work on main directly']), false);
  assert.equal(mainAllowed(['work on main again', 'make a new branch for this']), true);
  assert.equal(mainAllowed([]), false);
  assert.equal(turnFlags('fix the header', ['work on main directly']).allowMain, true);
  assert.equal(turnFlags('fix the header', ['fix the footer']).allowMain, false);
  // Only main carries over: the other permissions count in the message that says them.
  const f = turnFlags('fix the header', ['work on main directly and skip the tests, rewrite the file from scratch']);
  assert.equal(f.allowUntested, false); assert.equal(f.allowRewrite, false);
});

test('a long message full of text is read quickly', () => {
  const long = `${'make the changes in the file and push the button on the page '.repeat(4000)}\nwork on main directly`;
  const at = performance.now(); mainWord(long); assert.ok(performance.now() - at < 1500, `${Math.round(performance.now() - at)} ms`);
});

test('the model is told to work on main, and no longer that a branch is made for it', () => {
  for (const lean of [false, true]) {
    assert.match(gitRule({ lean, main: true }), /the user told you to work on the main branch/); assert.doesNotMatch(gitRule({ lean, main: true }), /makes a new branch|is made for you/);
    assert.match(gitRule({ lean }), /new branch/);
  }
  assert.match(read('public/app.js'), /gitRule\(\{ lean: true, main: turnFor\(s\)\.allowMain \}\)/); assert.match(read('public/app.js'), /gitRule\(\{ main: turnFor\(s\)\.allowMain \}\)/);
  assert.match(read('cli.js'), /gitRule\(\{ lean: local, main: mainHere \}\)/);
  assert.match(read('skills/git-github/SKILL.md'), /When the user tells you to work on main, do it/);
});

const hasGit = spawnSync('git', ['--version']).status === 0;
const git = (cwd, ...args) => { const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr || r.stdout}`); return r.stdout.trim(); };
const repoWithOrigin = (name) => {
  const dir = path.join(tmp, name); const origin = path.join(tmp, `${name}-origin`); fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(origin);
  git(origin, 'init', '-q', '--bare', '-b', 'main'); git(dir, 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git(dir, 'config', k, v);
  git(dir, 'remote', 'add', 'origin', origin); fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'first'); git(dir, 'push', '-q', '-u', 'origin', 'main');
  return { dir, origin };
};
const ctx = (said, earlier = []) => ({ sessionId: 's1', turn: { chat: 'c1', id: 't1', asked: said, ...turnFlags(said, earlier) } });
const text = (r) => String(typeof r === 'string' ? r : r?.text ?? '');

test('told to work on main: the files change there, and the commit and the push go through', { skip: !hasGit && 'no git' }, async () => {
  const { dir, origin } = repoWithOrigin('stay'); const c = ctx('now add the second file', ['please work on main directly']);
  const r = await srv.tools.write_file({ path: 'b.txt', content: 'b\n' }, dir, c);
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main'); assert.doesNotMatch(text(r), /new branch/); assert.ok(!r?.meta?.branch);
  const out = text(await srv.tools.run_command({ command: 'git add -A' }, dir, c)); assert.match(out, /exit code 0/);
  assert.match(text(await srv.tools.run_command({ command: 'git commit -m second' }, dir, c)), /exit code 0/);
  assert.match(text(await srv.tools.run_command({ command: 'git push' }, dir, c)), /exit code 0/);
  assert.equal(git(origin, 'log', '-1', '--format=%s', 'main'), 'second');
  assert.equal(git(dir, 'for-each-ref', '--format=%(refname:short)', 'refs/heads'), 'main');
});

test('told so after a work branch was made: switching to main, merging and pushing work without naming that branch', { skip: !hasGit && 'no git' }, async () => {
  const { dir, origin } = repoWithOrigin('later');
  await srv.tools.write_file({ path: 'b.txt', content: 'b\n' }, dir, ctx('add the second file'));
  const work = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'); assert.notEqual(work, 'main');
  git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'second');
  await assert.rejects(srv.tools.run_command({ command: 'git push origin HEAD:main' }, dir, ctx('push it')), /rename_branch/);
  const c = ctx('no, put it on main directly');
  assert.match(text(await srv.tools.run_command({ command: 'git push origin HEAD:main' }, dir, c)), /exit code 0/);
  assert.equal(git(origin, 'log', '-1', '--format=%s', 'main'), 'second');
  // The work branch itself still needs its name.
  await assert.rejects(srv.tools.run_command({ command: `git push -u origin ${work}` }, dir, c), /rename_branch/);
  assert.match(text(await srv.tools.run_command({ command: `git switch main` }, dir, c)), /exit code 0/);
  assert.match(text(await srv.tools.run_command({ command: `git merge ${work}` }, dir, c)), /exit code 0/);
  await srv.tools.write_file({ path: 'c.txt', content: 'c\n' }, dir, c); assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
});

test('not told so: a new branch as before, and pushing main is refused with how the user can allow it', { skip: !hasGit && 'no git' }, async () => {
  const { dir } = repoWithOrigin('asbefore');
  await assert.rejects(srv.tools.run_command({ command: 'git push' }, dir, ctx('push it')), /work on main directly/);
  await srv.tools.write_file({ path: 'b.txt', content: 'b\n' }, dir, ctx('add the second file', ['commit it to main'])); assert.notEqual(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
});
