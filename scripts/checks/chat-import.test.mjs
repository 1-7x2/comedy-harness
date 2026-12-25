// An import for every export: a chat saved as JSON, HTML or Markdown, a reasoning trace and a chess game all come back
// (lib/chatimport.js reads them, lib/chatstore.js keeps them), also from files saved before there was an import for
// them, and nothing that is there already is lost.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { readChatFile, MARKDOWN_WORDS } from '../../lib/chatimport.js';
import { exportHtml, exportMarkdown } from '../../lib/exporthtml.js';
import { markdownMark, readMarkdownMark } from '../../public/chatfile.js';
import { traceOf, traceJsonl, traceSummary } from '../../public/react.js';
import * as chess from '../../public/chess/game.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-import-'));
after(() => { try { fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* the folder is in the temp folder */ } });

const WHEN = Date.UTC(2026, 11, 20, 10, 0, 0);
const ANSWER = 'Here is the plan.\n\n## Steps\n\n1. Read `a.js`\n2. **Change** it\n\n```js\nconst x = `<b>` && "q";\n// ## You\n```\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n> a quote\n\nMath $x^2$ and [docs](https://example.com/x).\n\n---\n\nDone -- really.';
const chat = (more = {}) => ({
  id: 's1', title: 'Fix the login bug', created: WHEN - 5000, updated: WHEN, workspace: ROOT, model: { provider: 'ollama', name: 'gemma4:e4b' },
  messages: [
    { id: 'a', role: 'user', content: 'Please fix it\n\n## What I tried\n\n- one\n- two', attachments: [{ name: 'log.txt' }, { name: 'shot 1.png' }] },
    { id: 'b', role: 'assistant', content: 'I look at it first.', model: { name: 'gemma4:e4b' }, toolCalls: [{ id: 't1', name: 'read_file', args: { path: 'a.js' } }, { id: 't2', name: 'run_command', args: { command: 'npm test' } }] },
    { id: 'c', role: 'tool', toolCallId: 't1', toolName: 'read_file', content: '```\n<div class="x">\n```\n</details>\nend', ok: true },
    { id: 'd', role: 'tool', toolCallId: 't2', toolName: 'run_command', content: '1 failing', ok: false },
    { id: 'h', role: 'user', content: 'a hidden note', hidden: true },
    { id: 'e', role: 'assistant', content: ANSWER, model: { name: 'gemma4:e4b' }, toolCalls: [] },
    { id: 'f', role: 'event', content: 'Context compacted' },
    { id: 'g', role: 'user', content: 'Thanks' },
    { id: 'i', role: 'assistant', content: 'You are welcome.', model: { name: 'qwen3:8b' }, toolCalls: [{ id: 't3', name: 'web_search', args: { query: 'x' } }] },
  ], ...more,
});
// What a file shows of a chat: who said what, word for word, the attached files by name, and what each tool was given
// and answered.
function sameChat(got, want = chat()) {
  const seen = want.messages.filter((m) => !m.hidden);
  assert.equal(got.title, want.title);
  assert.deepEqual(got.messages.map((m) => m.role), seen.map((m) => m.role));
  seen.forEach((m, i) => {
    const files = (m.attachments || []).map((a) => `- Attachment: ${a.name}`).join('\n');
    assert.equal(got.messages[i].content, [m.content, files].filter(Boolean).join('\n\n'), `message ${i + 1}`);
    if (m.role === 'assistant') { assert.equal(got.messages[i].model.name, m.model.name); assert.deepEqual((got.messages[i].toolCalls || []).map((t) => [t.name, t.args]), m.toolCalls.map((t) => [t.name, t.args])); }
    if (m.role === 'tool') assert.equal(got.messages[i].toolName, m.toolName);
  });
}
const refused = (file, why) => assert.throws(() => readChatFile(file), (e) => { assert.match(e.message, why); return true; });

test('a chat saved as an offline page or as Markdown comes back word for word', () => {
  const html = readChatFile({ name: 'chat.html', text: exportHtml(chat()) }); sameChat(html.sessions[0]);
  assert.equal(html.once, true, 'a page is a copy of what a chat showed: it never replaces a chat');
  assert.equal(html.sessions[0].updated, WHEN); assert.equal(html.sessions[0].workspace, ROOT); assert.deepEqual(html.sessions[0].model, { provider: 'ollama', name: 'gemma4:e4b' });
  assert.equal(html.sessions[0].messages[3].ok, false, 'a tool that failed still shows as failed');
  const md = readChatFile({ name: 'chat.md', text: exportMarkdown(chat()) }); sameChat(md.sessions[0]); assert.equal(md.once, true);
  // Line ends of Windows (an editor, git or a mail program may have changed them) make no difference.
  sameChat(readChatFile({ text: exportHtml(chat()).replace(/\n/g, '\r\n') }).sessions[0]); sameChat(readChatFile({ text: exportMarkdown(chat()).replace(/\n/g, '\r\n') }).sessions[0]);
  // Several chats in one file.
  const two = [chat(), chat({ id: 's2', title: 'Second' })];
  for (const text of [exportHtml(two), exportMarkdown(two)]) assert.deepEqual(readChatFile({ text }).sessions.map((s) => s.title), ['Fix the login bug', 'Second']);
});

test('files saved before there was an import for them are read too', () => {
  const html = readChatFile({ text: exportHtml(chat()).replace(/ data-md="[^"]*"/g, '') }).sessions[0]; // (a page of an older version: only what it shows)
  assert.deepEqual(html.messages.map((m) => m.role), chat().messages.filter((m) => !m.hidden).map((m) => m.role));
  const answer = html.messages[4].content;
  for (const part of ['## Steps', '1. Read `a.js`', '**Change**', 'const x = `<b>` && "q";\n// ## You', '| 1 | 2 |', '> a quote', '$x^2$', '[docs](https://example.com/x)', 'Done -- really.']) assert.ok(answer.includes(part), `the answer keeps ${part}`);
  const md = readChatFile({ text: exportMarkdown(chat({ messages: chat().messages.filter((m) => m.role !== 'event') })).replace(/\n<!-- comedy-harness .*-->/, '') }).sessions[0];
  assert.deepEqual(md.messages.map((m) => m.role), ['user', 'assistant', 'tool', 'tool', 'assistant', 'user', 'assistant']); assert.equal(md.messages[4].content, ANSWER);
});

test('the app’s own Markdown (/md) is read in each of the ten languages, and its words are the app’s', () => {
  const rows = (code) => Object.fromEntries(read(`scripts/i18n/${code}.txt`).split('\n').map((l) => l.split('\t')).filter((r) => r.length > 1).map(([n, ...t]) => [n, t.join('\t')]));
  const en = rows('en'); const at = (text) => Object.keys(en).find((n) => en[n] === text);
  const words = MARKDOWN_WORDS.en.map(at); assert.ok(words.every(Boolean), 'the four words are in the catalog'); const saved = at('Exported from Comedy Harness on {0}');
  for (const [code, want] of Object.entries(MARKDOWN_WORDS)) {
    const pack = code === 'en' ? en : rows(code); assert.deepEqual(words.map((n) => pack[n]), want, code);
    const [you, file, tool, none] = want; const f = (t, v) => t.replace('{0}', v);
    const lines = ['# Kuchen', '', `_${f(pack[saved], '20.12.2026')}_`, '', `## ${you}`, '', 'Wie viele Eier?', `- ${f(file, 'rezept.txt')}`, '', '## gemma4:e4b', '', 'Sechs.', '', `<details><summary>${f(tool, 'read_file rezept.txt')}</summary>`, '', '```', none, '```', '', '</details>', '', `## ${you}`, '', 'Danke', '', '## gemma4:e4b', '', 'Gern.', ''];
    for (const text of [lines.join('\n'), [...lines, markdownMark({ you, messages: [{ role: 'assistant', model: { name: 'gemma4:e4b' } }], at: new Date(WHEN).toISOString() })].join('\n')]) {
      const s = readChatFile({ name: 'kuchen.md', text }).sessions[0];
      assert.deepEqual(s.messages.map((m) => [m.role, m.content.split('\n')[0]]), [['user', 'Wie viele Eier?'], ['assistant', 'Sechs.'], ['user', 'Danke'], ['assistant', 'Gern.']], code);
      assert.deepEqual(s.messages[1].toolCalls.map((t) => [t.name, t.args]), [['read_file', { path: 'rezept.txt' }]], `${code}: a tool without a result has none`);
    }
  }
  // The line that says it is a comment, so nobody sees it where the file is shown, and a title with -- can't end it.
  const mark = markdownMark({ messages: [{ role: 'assistant', model: { name: 'a--b' } }, { role: 'event', content: 'x --> y' }] });
  assert.match(mark, /^<!-- comedy-harness .* -->$/); assert.doesNotMatch(mark.slice(4, -3), /--/); assert.deepEqual(readMarkdownMark(`text\n${mark}\n`), { you: 'You', models: ['a--b'], notes: ['x --> y'] });
});

test('a Japanese file from before the colon changed is still read: the attachment, the tool and its result', () => {
  for (const [file, tool] of [['添付: ', 'ツール: '], ['添付：', 'ツール：']]) {
    const text = ['# ケーキ', '', '_Comedy Harness から 2026/12/20 に書き出し_', '', '## あなた', '', '卵はいくつ？', `- ${file}レシピ.txt`, '', '## gemma4:e4b', '', '6 個です。', '', `<details><summary>${tool}read_file レシピ.txt</summary>`, '', '```', '卵 6 個', '```', '', '</details>', ''].join('\n');
    const [asked, answer] = readChatFile({ name: 'cake.md', text }).sessions[0].messages;
    assert.equal(asked.content.includes(file.trim()), false, `${file}the attachment is not left in the message`); assert.equal(answer.content, '6 個です。', file);
    assert.deepEqual(answer.toolCalls.map((t) => [t.name, t.args]), [['read_file', { path: 'レシピ.txt' }]], tool);
  }
});

test('a reasoning trace becomes a chat with the same steps', () => {
  const events = traceOf(chat().messages, { from: 1, to: 6 }); const text = traceJsonl('Please fix it', events, { chat: 's1', model: { provider: 'ollama', name: 'gemma4:e4b' }, ...traceSummary(events) });
  const s = readChatFile({ name: 'trace.jsonl', text }).sessions[0]; assert.equal(s.messages[0].content, 'Please fix it');
  const steps = (list) => list.map((e) => [e.kind, e.tool, e.text]); assert.deepEqual(steps(traceOf(s.messages)), steps(events));
});

test('a chess game opens again: over with its result, or unfinished and paused', () => {
  const g = chess.newGame({ color: 'b', time: '5|0' }); chess.startGame(g); for (const [move, who] of [['f3', 'model'], ['e5', 'user'], ['g4', 'model'], ['Qh4', 'user']]) chess.play(g, move, who);
  const pgn = chess.pgn(g, 'gemma4:e4b'); const back = chess.readPgn(pgn);
  assert.equal(back.phase, 'over'); assert.deepEqual(back.result, g.result); assert.equal(back.user, 'b'); assert.deepEqual(back.sans, g.sans); assert.equal(back.against, 'gemma4:e4b'); assert.equal(chess.pgn(back, back.against), pgn);
  // From anywhere: comments, variations, marks, zeros for castling, and only the first game of a file.
  const other = chess.readPgn('[White "Anna \\"A\\""]\n[Black "Ben"]\n[Result "1-0"]\n[Termination "Time forfeit"]\n\n1. e4 {best by test} e5 2. Nf3 $1 (2. f4 exf4 (2... d5) 3. Nf3) Nc6 3. Bb5!? a6 ; the old line\n4. Ba4 Nf6 5. 0-0 Be7 1-0\n\n[Event "Second"]\n\n1. d4 *');
  assert.equal(other.sans.join(' '), 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'); assert.deepEqual(other.result, { winner: 'w', reason: 'timeout' });
  const open = chess.readPgn('1. e4 e5 2. Nf3 *'); assert.equal(open.phase, 'play'); assert.equal(open.paused, true, 'nobody’s clock runs and no model starts to think before you say so');
  assert.throws(() => chess.readPgn('1. e4 e5 2. Ke3 *'), /isn’t legal/); assert.throws(() => chess.readPgn('hello'), /no chess game/);
  // As a chat: a board of its own in each.
  const s = readChatFile({ name: 'game.pgn', text: pgn }).sessions[0]; assert.equal(s.messages.length, 1); assert.equal(s.messages[0].kind, 'chess'); assert.equal(s.title, 'gemma4:e4b vs. Player');
  const second = readChatFile({ name: 'game.pgn', text: '1. e4 *' }).sessions[0]; assert.ok(s.messages[0].chess.id && s.messages[0].chess.id !== second.messages[0].chess.id);
});

test('a file that is something else is refused, with the reason', () => {
  refused({ name: 'a.md', text: '# Notes\n\nHello' }, /isn’t a Comedy Harness export/); refused({ name: 'p.html', text: '<!doctype html><p>hi</p>' }, /isn’t a Comedy Harness export/); refused({ name: 'a.json', text: '{"a":1}' }, /isn’t a Comedy Harness export/); refused({ name: 'e.txt', text: '' }, /isn’t a Comedy Harness export/);
  refused({ name: 'a.json', text: '{"sess' }, /isn’t whole/); refused({ name: 'm.json', text: '{"format":"comedy-harness-memory","memories":[]}' }, /has memories in it, not chats/);
});

test('the store keeps what it gets once, never replaces a chat with a page, and tells which chats came', () => {
  const dir = path.join(DATA, 'store'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'chat.html'), exportHtml(chat({ workspace: path.join(DATA, 'not here') }))); fs.writeFileSync(path.join(dir, 'chat.json'), JSON.stringify({ format: 'comedy-harness-export', version: 1, sessions: [chat({ workspace: ROOT })] }));
  const script = `
    import fs from 'node:fs'; import path from 'node:path';
    const srv = await import(${JSON.stringify(new URL('../../server.js', import.meta.url).href)});
    const dir = ${JSON.stringify(dir)}; const file = (name) => srv.importFile({ name, text: fs.readFileSync(path.join(dir, name), 'utf8') });
    const page = await file('chat.html'); const again = await file('chat.html');
    const s = await srv.readSession(page.chats[0].id); s.messages.push({ id: 'z', role: 'user', content: 'and now?' }); s.updated = 1; await srv.writeSession(s);
    const third = await file('chat.html'); const kept = await srv.readSession(page.chats[0].id);
    const json = await file('chat.json'); const twice = await file('chat.json'); const real = await srv.readSession('s1');
    let bad = ''; try { await srv.importFile({ name: 'x.md', text: 'nothing' }); } catch (e) { bad = e.message; }
    process.stdout.write('\\n@@' + JSON.stringify({ page, again, third, kept: kept.messages.length, folder: [kept.workspace || '', !!kept.noFolder], json, twice, real: { workspace: real.workspace, hidden: real.messages.some((m) => m.hidden), n: real.messages.length }, bad }) + '\\n');
    process.exit(0);`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 120_000, windowsHide: true, env: { ...process.env, COMEDY_DATA: path.join(DATA, 'data'), COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(DATA, 'obsidian') } });
  const r = JSON.parse(run.stdout.split('\n@@')[1] || assert.fail(run.stderr));
  assert.deepEqual([r.page.added, r.again.added, r.again.skipped, r.third.updated], [1, 0, 1, 0]); assert.equal(r.page.chats.length, 1); assert.equal(r.page.chats[0].title, 'Fix the login bug'); assert.equal(r.again.chats[0].id, r.page.chats[0].id, 'the same file gives the same chat');
  assert.equal(r.kept, 9, 'what was written in it since is still there'); assert.deepEqual(r.folder, ['', true], 'a folder of another PC is not made up here');
  assert.deepEqual([r.json.added, r.twice.added, r.real.workspace, r.real.hidden, r.real.n], [1, 0, ROOT, true, 9], 'JSON keeps all of it'); assert.match(r.bad, /isn’t a Comedy Harness export/);
});

test('wherever a chat can be exported, one can be imported: menus, the picker, commands, the board and the terminal', () => {
  const app = read('public/app.js'); const menus = read('public/projectmenus.js'); const board = read('public/chessview.js'); const cli = read('cli.js'); const managers = read('lib/cli/managers.js'); const words = read('public/commands.js');
  for (const line of app.split('\n').filter((l) => /label: 'Export This Chat'/.test(l))) assert.match(line, /label: 'Import Chats…'/); assert.equal(app.split("label: 'Export This Chat'").length - 1, 2);
  assert.match(app, /key: 'export', label: T\('Export Selected'\), disabled \}, \{ key: 'import', label: T\('Import Chats…'\) \}/); assert.match(menus, /'Export Chat as Markdown'[^\n]*'Import Chats…'/);
  assert.match(app, /case '\/import': openTransfer\('import'\)/); assert.match(cli, /case '\/import':/); assert.match(managers, /sub === 'import'/); assert.match(words, /c: '\/import', g: 'chats', in: 'ati'/);
  assert.match(board, /data-chess="save"[^\n]*data-chess="open"/); assert.match(app, /const CHAT_FILES = '\.json,\.html,\.htm,\.md,\.markdown,\.jsonl,\.pgn'/);
});
