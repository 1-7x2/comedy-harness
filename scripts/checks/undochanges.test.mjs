// Checks for undo_changes (lib/undochanges.js): undoing an edit, a new file and a deleted file, what a command
// changed, last vs all vs one turn, one file, a file someone else changed since, redo, nothing to undo, a Git commit
// made in between (named, history untouched), the words that ask for it in every app language, and approval.
// Run: node --test scripts/checks. Not packaged. Nothing is downloaded; everything runs in a temporary folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { configureCheckpoints, beforeChange, afterChange, recordShellChanges } from '../../lib/checkpoints.js';
import { undoList, undoChanges, redoChanges, commitsSince } from '../../lib/undochanges.js';
import { undoAsked, UNDO_RULE } from '../../public/undo.js';
import { needsApproval, approvalDecision } from '../../public/approval.js';
import { turnFlags } from '../../public/integrity.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { TOOL_ALIASES, wordsNeedTool } from '../../public/toolrepair.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-undo-check-'));
configureCheckpoints({ dataDir: path.join(tmp, 'data') });
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
const read = (p) => fs.readFileSync(p, 'utf8');
const sleep = (ms = 5) => new Promise((r) => setTimeout(r, ms));
// One tool's change of one file, as the file tools record it: a copy first, then the new content.
async function edit(chat, turn, file, text) {
  const ctx = { turn: { chat, id: turn } };
  await beforeChange(ctx, file);
  if (text === null) fs.rmSync(file, { force: true }); else write(file, text);
  await afterChange(ctx, file);
  await sleep();
}
const change = (r, file) => (r.meta?.fileChanges || []).find((f) => path.resolve(f.path) === path.resolve(file));

test('undo_changes: an edit is put back, a file the AI created is deleted, and the result names both', async () => {
  const ws = path.join(tmp, 'ws-edit');
  const a = write(path.join(ws, 'a.txt'), 'one');
  const b = path.join(ws, 'b.txt');
  await edit('undo-edit', 'turn1', a, 'two');
  await edit('undo-edit', 'turn1', b, 'made by the AI');
  const list = await undoList({ chat: 'undo-edit', turn: '', ws });
  assert.match(list.text, /turn1/);
  assert.match(list.text, /a\.txt/);
  const r = await undoChanges({ chat: 'undo-edit', ws, scope: 'last' });
  assert.equal(r.done, true);
  assert.equal(read(a), 'one');
  assert.equal(fs.existsSync(b), false);
  assert.match(r.text, /Put back: a\.txt/);
  assert.match(r.text, /Deleted \(the AI had created it\): b\.txt/);
  assert.match(r.text, /Action "redo" brings the changes back/);
  assert.equal(change(r, a)?.status, 'modified');
  assert.equal(change(r, b)?.status, 'deleted');
  assert.equal(typeof change(r, a)?.additions, 'number');
  assert.equal(typeof change(r, a)?.preview, 'string');
  assert.equal(typeof change(r, a)?.timestamp, 'number');
  const after = await undoList({ chat: 'undo-edit', ws });
  assert.match(after.text, /Nothing to undo/);
  assert.match(after.text, /action "redo"/);
});

test('undo_changes: a file the AI deleted comes back', async () => {
  const ws = path.join(tmp, 'ws-delete');
  const a = write(path.join(ws, 'keep.txt'), 'keep me');
  await edit('undo-del', 'turn1', a, null);
  assert.equal(fs.existsSync(a), false);
  const r = await undoChanges({ chat: 'undo-del', ws, scope: 'last' });
  assert.equal(r.done, true);
  assert.equal(read(a), 'keep me');
  assert.match(r.text, /Put back: keep\.txt/);
});

test('undo_changes: what a command changed is included through the same fold the checkpoint routes use', async () => {
  const ws = path.join(tmp, 'ws-command');
  const a = write(path.join(ws, 'out.txt'), 'old');
  write(a, 'made by a command');
  let folded = 0;
  const fold = async () => {
    folded++;
    await recordShellChanges({ turn: { chat: 'undo-cmd', id: 'turn1' } }, [{ file: a, existed: true, before: Buffer.from('old') }]);
  };
  const r = await undoChanges({ chat: 'undo-cmd', ws, scope: 'last', fold });
  assert.equal(folded, 1);
  assert.equal(r.done, true);
  assert.equal(read(a), 'old');
  assert.match(r.text, /Put back: out\.txt/);
});

test('undo_changes: last undoes the newest turn, all undoes every turn, a turn id undoes that turn and the turns after it', async () => {
  const wsLast = path.join(tmp, 'ws-last');
  const a = write(path.join(wsLast, 'a.txt'), 'a1');
  const b = write(path.join(wsLast, 'b.txt'), 'b1');
  await edit('undo-last', 'turn1', a, 'a2');
  await edit('undo-last', 'turn1', b, 'b2');
  await edit('undo-last', 'turn2', a, 'a3');
  let r = await undoChanges({ chat: 'undo-last', ws: wsLast, scope: 'last' });
  assert.equal(r.done, true);
  assert.equal(read(a), 'a2', 'the newest turn only');
  assert.equal(read(b), 'b2');
  r = await undoChanges({ chat: 'undo-last', ws: wsLast, scope: 'all' });
  assert.equal(r.done, true);
  assert.equal(read(a), 'a1');
  assert.equal(read(b), 'b1');

  const wsTurn = path.join(tmp, 'ws-turn');
  const c = write(path.join(wsTurn, 'c.txt'), 'c1');
  const d = write(path.join(wsTurn, 'd.txt'), 'd1');
  const e = write(path.join(wsTurn, 'e.txt'), 'e1');
  await edit('undo-turn', 'turn1', c, 'c2');
  await edit('undo-turn', 'turn2', d, 'd2');
  await edit('undo-turn', 'turn3', e, 'e3');
  r = await undoChanges({ chat: 'undo-turn', ws: wsTurn, scope: 'turn2' });
  assert.equal(r.done, true);
  assert.equal(read(c), 'c2', 'the turn before it stays');
  assert.equal(read(d), 'd1');
  assert.equal(read(e), 'e1');
  assert.match(r.text, /turn2/);
});

test('undo_changes: one file only leaves the other files of the turn changed', async () => {
  const ws = path.join(tmp, 'ws-one');
  const a = write(path.join(ws, 'a.txt'), 'a1');
  const b = write(path.join(ws, 'b.txt'), 'b1');
  await edit('undo-one', 'turn1', a, 'a2');
  await edit('undo-one', 'turn1', b, 'b2');
  const r = await undoChanges({ chat: 'undo-one', ws, scope: 'last', file: 'a.txt' });
  assert.equal(r.done, true);
  assert.equal(read(a), 'a1');
  assert.equal(read(b), 'b2');
  assert.match(r.text, /a\.txt/);
  assert.doesNotMatch(r.text, /Put back: b\.txt/);
});

test('undo_changes: a file someone changed since is left alone and named; force puts it back', async () => {
  const ws = path.join(tmp, 'ws-conflict');
  const a = write(path.join(ws, 'mine.txt'), 'old');
  await edit('undo-conflict', 'turn1', a, 'AI wrote this');
  write(a, 'the user wrote this');
  const blocked = await undoChanges({ chat: 'undo-conflict', ws, scope: 'last' });
  assert.equal(blocked.done, false);
  assert.match(blocked.text, /nothing was undone/i);
  assert.match(blocked.text, /mine\.txt/);
  assert.match(blocked.text, /Ask the user/);
  assert.match(blocked.text, /force: true/);
  assert.equal(read(a), 'the user wrote this');
  const forced = await undoChanges({ chat: 'undo-conflict', ws, scope: 'last', force: true });
  assert.equal(forced.done, true);
  assert.equal(read(a), 'old');
});

test('undo_changes: redo brings back what the undo removed, including a file it deleted', async () => {
  const ws = path.join(tmp, 'ws-redo');
  const a = write(path.join(ws, 'a.txt'), 'old');
  const b = path.join(ws, 'new.txt');
  await edit('undo-redo', 'turn1', a, 'AI changed it');
  await edit('undo-redo', 'turn1', b, 'AI made it');
  const undo = await undoChanges({ chat: 'undo-redo', ws, scope: 'last' });
  assert.equal(undo.done, true);
  assert.equal(read(a), 'old');
  assert.equal(fs.existsSync(b), false);
  const redo = await redoChanges({ chat: 'undo-redo', ws });
  assert.equal(redo.done, true);
  assert.equal(read(a), 'AI changed it');
  assert.equal(read(b), 'AI made it');
  assert.match(redo.text, /Brought back/);
  assert.equal(change(redo, b)?.status, 'added', 'it did not exist just before the redo');
  const again = await redoChanges({ chat: 'undo-redo', ws });
  assert.equal(again.done, false);
  assert.match(again.text, /Nothing to redo/);

  // The other way: the AI deleted a file of the user's, the undo brought it back, and the redo deletes it again.
  const c = write(path.join(ws, 'gone.txt'), 'the user had this');
  await edit('undo-redo-del', 'turn1', c, null);
  await undoChanges({ chat: 'undo-redo-del', ws, scope: 'last' });
  assert.equal(read(c), 'the user had this');
  const back = await redoChanges({ chat: 'undo-redo-del', ws });
  assert.equal(fs.existsSync(c), false);
  assert.match(back.text, /Deleted again \(the AI had deleted it\): gone\.txt/);
});

test('undo_changes: nothing to undo, and an unknown turn id names action "list"', async () => {
  const ws = path.join(tmp, 'ws-none');
  const none = await undoChanges({ chat: 'undo-none', ws, scope: 'last' });
  assert.equal(none.done, false);
  assert.match(none.text, /Nothing to undo/);
  const unknown = await undoChanges({ chat: 'undo-none', ws, scope: 'turn9' });
  assert.equal(unknown.done, false);
  assert.match(unknown.text, /No turn "turn9"/);
  assert.match(unknown.text, /Action "list"/);
  const list = await undoList({ chat: 'undo-none', ws });
  assert.match(list.text, /Nothing to undo/);
});

const hasGit = spawnSync('git', ['--version'], { stdio: 'ignore' }).status === 0;
test('undo_changes: a commit made since the turn started is named and Git history is untouched', { skip: !hasGit && 'no git' }, async () => {
  const ws = path.join(tmp, 'ws-git');
  fs.mkdirSync(ws, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: ws, encoding: 'utf8' });
  git('init');
  git('config', 'user.name', 'Undo Check');
  git('config', 'user.email', 'undo@example.invalid');
  const a = write(path.join(ws, 'p.txt'), 'old');
  git('add', '-A');
  git('commit', '-m', 'start');
  await edit('undo-git', 'turn1', a, 'AI change');
  git('add', '-A');
  git('commit', '-m', 'AI edit of p.txt');
  const before = git('rev-parse', 'HEAD').trim();
  const r = await undoChanges({ chat: 'undo-git', ws, scope: 'last' });
  assert.equal(r.done, true);
  assert.equal(read(a), 'old');
  assert.match(r.text, /Commits on this branch since then: .* AI edit of p\.txt/);
  assert.match(r.text, /make a new commit|git revert/);
  assert.equal(git('rev-parse', 'HEAD').trim(), before, 'no reset, no rewrite');
  assert.deepEqual(git('log', '--format=%s').trim().split(/\r?\n/), ['AI edit of p.txt', 'start']);
  const commits = await commitsSince(ws, Date.now() - 120000);
  assert.ok(commits.some((c) => c.subject === 'AI edit of p.txt'));
});

test('undo_changes: the words that ask for an undo, in the ten app languages, and the traps that do not', () => {
  const yes = [
    'undo that', 'please revert the changes you made', 'can you roll back?', 'put it back the way it was', 'take that back',
    'go back to how it was', 'restore the old version', 'rewind',
    'batalkan perubahan itu', 'tolong kembalikan seperti semula', 'urungkan itu',
    'deshaz eso', 'vuelve atrás', 'restaura la versión anterior', 'revierte los cambios',
    'desfaça isso', 'volte atrás', 'restaura a versão anterior', 'reverta as mudanças',
    'annule ça', 'reviens en arrière', 'restaure la version précédente', 'rétablis les fichiers',
    'mach das rückgängig', 'stelle die alte Version wieder her', 'nimm das zurück', 'die vorherige Version wiederherstellen',
    'отмени это', 'верни как было', 'откати назад', 'восстанови старую версию',
    '元に戻して', '変更を取り消して', '巻き戻してください',
    '되돌려줘', '원래대로 돌려줘', '이전 버전으로 되돌려',
    '撤销刚才的修改', '还原到之前的样子', '恢复到旧版本',
  ];
  const no = [
    'add an undo button', 'implement undo/redo', 'explain git revert', "don't revert", 'how do I undo a commit',
    'no need to undo', 'what does undo mean', 'nicht rückgängig machen', 'не отменяй это', 'объясни, как отменить коммит',
    '元に戻すボタンを追加して', '添加撤销按钮', '되돌리기 버튼을 추가해줘', 'no deshagas eso', "n'annule pas ça",
  ];
  for (const text of yes) assert.equal(undoAsked(text), true, text);
  for (const text of no) assert.equal(undoAsked(text), false, text);
  assert.equal(undoAsked(''), false);
  assert.match(UNDO_RULE, /undo_changes/);
  assert.match(UNDO_RULE, /git checkout/);
});

test('undo_changes: approval follows edit_file, except when the user asked for the undo themselves', () => {
  const ctx = { preset: 'reads', externalFiles: 'ask', grants: [], inside: () => true, inAdded: () => false };
  assert.equal(needsApproval({ name: 'undo_changes', args: { action: 'undo' } }, ctx), true, 'like edit_file in Auto-Read');
  assert.equal(needsApproval({ name: 'undo_changes', args: { action: 'undo' } }, { ...ctx, wantsUndo: true }), false, 'the user asked for it');
  assert.equal(needsApproval({ name: 'undo_changes', args: { action: 'redo' } }, { ...ctx, wantsUndo: true }), true, 'redo was not asked for');
  assert.equal(needsApproval({ name: 'undo_changes', args: { action: 'list' } }, ctx), false, 'listing changes nothing');
  assert.equal(needsApproval({ name: 'undo_changes', args: { action: 'list' } }, { ...ctx, preset: 'ask' }), true);
  assert.equal(approvalDecision({ name: 'undo_changes', args: { action: 'undo' } }, { ...ctx, wantsUndo: true }), 'run');
  assert.equal(approvalDecision({ name: 'undo_changes', args: { action: 'undo' } }, ctx), 'ask');
  assert.equal(turnFlags('undo that').wantsUndo, true);
  assert.equal(turnFlags('add an undo button').wantsUndo, false);
});

test('undo_changes: registered as a tool, reached by its aliases, and loaded by the user\'s words', () => {
  const def = EXTRA_TOOL_DEFS.find((d) => d.name === 'undo_changes');
  assert.ok(def);
  assert.deepEqual(def.parameters.properties.action.enum, ['list', 'undo', 'redo']);
  assert.match(def.description, /Git history is never rewritten/);
  for (const alias of ['undo', 'revert', 'revert_changes', 'rollback', 'rewind']) assert.equal(TOOL_ALIASES[alias], 'undo_changes', alias);
  assert.equal(wordsNeedTool('undo that'), true);
  assert.equal(wordsNeedTool('please revert the changes'), true);
  assert.equal(wordsNeedTool('add an undo button'), false);
});

test('force (over someone else\'s changes) is asked about even when the user asked for an undo; "remove" is not "undo"', () => {
  const ctx = (o = {}) => ({ preset: 'workspace', inside: () => true, inAdded: () => false, grants: [], isMcp: () => false, reaRisky: () => false, reaOutside: () => false, wantsUndo: true, ...o });
  const call = (args) => ({ name: 'undo_changes', args });
  assert.equal(needsApproval(call({}), ctx()), false);
  assert.equal(needsApproval(call({ force: true }), ctx()), true);
  assert.equal(needsApproval(call({ force: true }), ctx({ grants: ['undo_changes'] })), true, 'not covered by an earlier Always allow');
  assert.equal(needsApproval(call({ force: true }), ctx({ preset: 'all' })), false, 'Turbo never asks');
  assert.equal(undoAsked('убери кнопку с главной'), false);
  assert.equal(undoAsked('отмени это'), true);
});
