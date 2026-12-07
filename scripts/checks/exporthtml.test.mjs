// Checks for lib/exporthtml.js: one self-contained offline page, safe Markdown, math and diagrams, sanitize option.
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

// ------------------------------------------------------------------ math (KaTeX) and mermaid
const chat = (content) => ({ title: 'Math chat', updated: Date.UTC(2026, 11, 1), messages: [{ role: 'assistant', content, model: { name: 'gemma4:e4b' } }] });
const MERMAID_SOURCE = 'graph TD\n  A[Start] --> B[Done]';
const mermaidChat = () => chat(`A diagram:\n\n\`\`\`mermaid\n${MERMAID_SOURCE}\n\`\`\``);

test('inline and display math render as KaTeX, with its CSS and fonts inline', () => {
  const html = exportHtml(chat('Euler:\n\n$$\ne^{i\\pi} = -1\n$$\n\nand $a^2+b^2$ inline.'));
  assert.ok(html.includes('class="katex"'), 'real KaTeX markup');
  assert.ok(html.includes('math-display'), 'display math is a block');
  assert.ok(html.includes('math-inline'), 'inline math stays inline');
  assert.ok(html.includes('KaTeX_Main'), 'the KaTeX stylesheet is inlined');
  assert.match(html, /data:font\/woff2;base64,[A-Za-z0-9+/=]{100,}/, 'fonts travel inside the file');
  assert.ok(!/url\(fonts\//.test(html), 'no relative font URLs left');
  // a short formula on its own line sits at the left, like the live view
  assert.ok(exportHtml(chat('$$\ny = 1\n$$')).includes('math-display short'));
  // the parenthesised and bracketed forms are math too
  assert.ok(exportHtml(chat('a \\(x+1\\) b')).includes('math-inline'));
  assert.ok(exportHtml(chat('\\[\ny = 2\n\\]')).includes('math-display'));
});

test('money is not math, and code keeps its dollars untouched', () => {
  const money = exportHtml(chat('It costs $5 and $10.'));
  assert.ok(money.includes('$5 and $10'), 'currency stays text');
  assert.ok(!money.includes('class="katex"'));
  assert.ok(!money.includes('data:font/woff2'), 'no KaTeX CSS for a page without math');

  const code = exportHtml(chat('Inline `$x^2$` stays code, and\n\n```js\nconst t = "$y$";\n```'));
  assert.ok(code.includes('<code>$x^2$</code>'), 'inline code is not math');
  assert.ok(code.includes('const t = &quot;$y$&quot;;'), 'fenced code is not math');
  assert.ok(!code.includes('class="katex"'));
  assert.ok(!code.includes('data:font/woff2'));

  const mathFence = exportHtml(chat('```math\nx^2 + y^2 = z^2\n```'));
  assert.ok(mathFence.includes('class="katex"'), 'a math fence is math');
  assert.ok(mathFence.includes('math-display'));
  assert.ok(!mathFence.includes('<pre><code>x^2'));
});

test('a drawn mermaid SVG is embedded, scrubbed of anything that could act', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><scr<script>ipt>alert(9)</scr</script>ipt><script>alert(1)</script><rect onload="alert(2)" width="10" height="10"/><a href="javascript:alert(3)"><text>x</text></a><image href="https://evil.example/x.png"/><use xlink:href="#ok"/><style>.a{background:url(https://evil.example/b.png)}</style><foreignObject><div onclick="alert(4)">label</div></foreignObject></svg>';
  const html = exportHtml(mermaidChat(), { diagrams: { [MERMAID_SOURCE]: svg } });
  assert.ok(html.includes('<div class="diagram">'), 'the picture is inline');
  assert.ok(html.includes('<foreignObject>') && html.includes('label'), 'labels inside foreignObject stay');
  assert.ok(!/<script/i.test(html), 'no script at all');
  assert.ok(!/onload=|onclick=/i.test(html), 'event handlers stripped');
  assert.ok(!html.includes('javascript:'), 'javascript: URLs stripped');
  assert.ok(!html.includes('evil.example'), 'external URLs stripped');
  assert.ok(html.includes('xlink:href="#ok"'), 'a fragment link is fine');
  assert.ok(html.includes("script-src 'none'"), 'nothing may run');
  assert.ok(!html.includes('<pre class="mermaid"'), 'the source is not shown');
});

test('a mermaid block with no SVG keeps its source and gets the embedded renderer', () => {
  const html = exportHtml(mermaidChat());
  assert.ok(html.includes(`<pre class="mermaid">${MERMAID_SOURCE.replace('-->', '--&gt;')}</pre>`), 'the source is visible');
  assert.ok(html.includes("script-src 'unsafe-inline'"), 'the CSP allows the one inline script');
  assert.ok(html.includes('mermaid.initialize'), 'mermaid is set up like the app');
  assert.ok(html.includes("securityLevel: 'strict'"));
  assert.ok(html.includes("theme: 'dark'") && html.includes("primaryBorderColor: '#ed2553'"), 'dark/pink config');
  assert.ok((html.match(/<script/g) || []).length >= 2, 'the bundle and its bootstrap, once');
  const plain = exportHtml(chat('nothing to draw'));
  assert.ok(!/<script/i.test(plain), 'pages without a fallback diagram have no script');
  assert.ok(plain.includes("script-src 'none'"));
});

test('the sanitize option redacts text while math still renders', () => {
  const s = chat('key sk-FAKEFAKEFAKE123456 at C:\\Users\\alice\\proj and $x^2$');
  const clean = exportHtml(s, { sanitize: true });
  assert.ok(!clean.includes('sk-FAKEFAKEFAKE123456'));
  assert.ok(!clean.includes('C:\\Users\\alice') && !clean.includes('C:/Users/alice'));
  assert.ok(clean.includes('[REDACTED]'));
  assert.ok(clean.includes('class="katex"'));
});

test('a KaTeX that cannot be loaded leaves math as plain text', async () => {
  process.env.COMEDY_EXPORT_PLAIN_MATH = '1';
  try {
    // a fresh module (the real one may have cached KaTeX already in this process)
    const { exportHtml: plainExport } = await import('../../lib/exporthtml.js?plain-math');
    const html = plainExport(chat('Cost $x^2$ and\n\n```math\ny = 2\n```'));
    assert.ok(html.includes('$x^2$'), 'inline math keeps its source');
    assert.ok(html.includes('y = 2'), 'the math fence keeps its text');
    assert.ok(!html.includes('class="katex"'));
    assert.ok(!html.includes('data:font/woff2'));
    assert.ok(!html.includes('KaTeX_Main'), 'no KaTeX stylesheet');
  } finally { delete process.env.COMEDY_EXPORT_PLAIN_MATH; }
});
