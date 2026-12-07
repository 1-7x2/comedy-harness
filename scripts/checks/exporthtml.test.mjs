// Checks for lib/exporthtml.js: one self-contained offline page, safe Markdown, sanitize option.
import test from 'node:test';
import assert from 'node:assert/strict';
import { exportHtml, exportMarkdown } from '../../lib/exporthtml.js';

const session = () => ({
  id: 's1', title: 'Fix the login bug', updated: Date.UTC(2026, 10, 15), workspace: 'C:\\Users\\alice\\proj',
  model: { provider: 'ollama', name: 'gemma4:e4b' },
  messages: [
    { role: 'user', content: '# Please fix\n\nUse `edit_file` on **auth.js**:\n\n- first\n- second\n\n```js\nconst x = 1;\n```\n\n[docs](https://example.com/x)' },
    { role: 'assistant', content: 'Done.', model: { name: 'gemma4:e4b' }, toolCalls: [{ id: 't1', name: 'edit_file', args: { path: 'auth.js', old: 'a', new: 'b' } }] },
    { role: 'tool', toolCallId: 't1', toolName: 'edit_file', content: '```diff\n--- a/auth.js\n+++ b/auth.js\n@@ -1 +1 @@\n-old\n+new\n```', ok: true },
    { role: 'assistant', content: '', toolCalls: [{ id: 't2', name: 'run_command', args: { command: 'npm test' } }] },
    { role: 'tool', toolCallId: 't2', toolName: 'run_command', content: '1 failing', ok: false },
  ],
});

test('the HTML is self-contained: no external loads, no scripts, the dark/pink theme', () => {
  const html = exportHtml(session());
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(!/<script/i.test(html), 'no scripts at all');
  assert.ok(!/(src|href)\s*=\s*["']?(https?:)?\/\//i.test(html), 'nothing points at another host');
  assert.ok(!/@import|url\(\s*["']?https?:/i.test(html), 'no external CSS');
  assert.ok(!/<link/i.test(html), 'no stylesheet links');
  assert.ok(html.includes('#1f1f1f') && html.includes('#ed2553'), 'the Comedy Harness theme');
  assert.ok(html.includes('Fix the login bug'));
});

test('HTML in messages is escaped, Markdown is rendered', () => {
  const s = session();
  s.messages[0].content = '<script>alert(1)</script> & <img src=x onerror=alert(1)> **bold** `code`';
  const html = exportHtml(s);
  assert.ok(!html.includes('<script>alert'), 'raw script never survives');
  assert.ok(!html.includes('<img src=x'), 'raw img never survives');
  assert.ok(html.includes('&lt;script&gt;'), 'it is shown as text');
  assert.ok(html.includes('<strong>bold</strong>'));
  assert.ok(html.includes('<code>code</code>'));
  const html2 = exportHtml(session());
  assert.ok(html2.includes('<h1>Please fix</h1>'));
  assert.ok(html2.includes('<li>first</li>'));
  assert.ok(html2.includes('<pre><code>const x = 1;</code></pre>'));
  assert.ok(!html2.includes('<a href'), 'links become plain text, never clickable');
  assert.ok(html2.includes('md-link'));
});

test('tool calls fold into details, diffs are coloured, failures marked', () => {
  const html = exportHtml(session());
  assert.ok(html.includes('<details class="tool">'));
  assert.ok(html.includes('Tool: edit_file'));
  assert.ok(html.includes('diff-add') && html.includes('diff-del') && html.includes('diff-hunk'));
  assert.ok(html.includes('tool-bad'), 'the failed call is marked');
  assert.ok(html.includes('(failed)'));
  assert.ok(html.includes('&quot;path&quot;'), 'args are shown escaped');
});

test('sanitize redacts keys, emails and user paths in HTML and Markdown', () => {
  const s = session();
  s.messages[0].content = 'key sk-FAKEFAKEFAKE123456 mail alice@example.com at C:\\Users\\alice\\proj';
  const plain = exportHtml(s);
  assert.ok(plain.includes('sk-FAKEFAKEFAKE123456'), 'without the flag nothing is redacted');
  const clean = exportHtml(s, { sanitize: true });
  assert.ok(!clean.includes('sk-FAKEFAKEFAKE123456'));
  assert.ok(!clean.includes('alice@example.com'));
  assert.ok(!clean.includes('C:\\Users\\alice') && !clean.includes('C:/Users/alice'));
  assert.ok(clean.includes('[REDACTED]') && clean.includes('[EMAIL]'));
  assert.ok(clean.includes('sanitized'));
  const md = exportMarkdown(s, { sanitize: true });
  assert.ok(!md.includes('sk-FAKEFAKEFAKE123456') && !md.includes('alice@example.com'));
});

test('Markdown export: headings, tool details, many chats joined', () => {
  const md = exportMarkdown(session());
  assert.ok(md.includes('# Fix the login bug'));
  assert.ok(md.includes('## You'));
  assert.ok(md.includes('<details><summary>Tool: edit_file</summary>'));
  const two = exportMarkdown([session(), { ...session(), id: 's2', title: 'Second chat' }]);
  assert.ok(two.includes('Second chat') && two.includes('\n---\n'));
  const htmlTwo = exportHtml([session(), { ...session(), id: 's2', title: 'Second chat' }]);
  assert.ok(htmlTwo.includes('Second chat') && htmlTwo.includes('2 chats'));
});

test('empty and odd sessions do not crash the export', () => {
  assert.ok(exportHtml(null).includes('<!doctype html>'));
  assert.ok(exportHtml({ messages: [] }).includes('<!doctype html>'));
  assert.ok(exportMarkdown([]) === '');
  const s = session();
  s.messages.push({ role: 'event', content: 'Context compacted' }, { role: 'user', content: 'hidden', hidden: true });
  const html = exportHtml(s);
  assert.ok(html.includes('Context compacted'));
  assert.ok(!html.includes('>hidden<'));
});
