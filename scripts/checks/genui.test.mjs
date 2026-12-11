// Interactive replies (public/genui.js): reading the JSON of a ```ui block the way models write it, the formulas
// behind live numbers, the HTML it becomes, and the same content as plain Markdown for places that draw no interface.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUi, looseJson, evaluate, showValue, fill, uiHtml, uiMarkdown, withoutUi, hasUi, isUiFence, firstValues, formMessage, controlsIn, formsIn, chartData, niceTicks, asksForUi, sortKey, escapeHtml, PARTS, UI_RULE, UI_RULE_LEAN, UI_NOTE, SERIES_COLORS } from '../../public/genui.js';
import { appRequest, shipRequest, buildCheckDue } from '../../public/turnloop.js';
import { renderMarkdown as cliMarkdown, createMarkdownStream } from '../../lib/cli-ui.js';
import { exportHtml } from '../../lib/exporthtml.js';
import { historyUpdates } from '../../lib/acp.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const inline = (s) => escapeHtml(s);
const draw = (src, o = {}) => { const r = typeof src === 'string' ? readUi(src) : readUi(JSON.stringify(src)); return { r, ...uiHtml(r.parts, { values: firstValues(r.controls), inline, md: (s) => `<p>${escapeHtml(s)}</p>`, locale: 'en', ...o }) }; };
const types = (src, o) => readUi(src, o).parts.map((p) => p.type);

test('JSON as models write it: comments, trailing commas, single quotes, bare names, Python words', () => {
  assert.deepEqual(looseJson(`{type: 'tabs', // note\n "a": [1, 2,], b: True, c: None, d: “curly”, /* x */ e: -1.5e2,}`), { type: 'tabs', a: [1, 2], b: true, c: null, d: 'curly', e: -150 });
  assert.deepEqual(looseJson('{"t": "two\nlines"}'), { t: 'two\nlines' });
  assert.deepEqual(looseJson('{"a":1}\n{"a":2}'), [{ a: 1 }, { a: 2 }], 'parts one after the other');
  assert.deepEqual(looseJson('{"a":[1,2]}}'), { a: [1, 2] }, 'a bracket too many');
  assert.throws(() => looseJson('{"a": "never closed'));
  assert.throws(() => looseJson('{"type":"tabs" "broken"}'));
  assert.equal(readUi('{"type":"tabs" "broken').ok, false);
});

test('a block that is still being written shows what is there so far, at every length', () => {
  const whole = JSON.stringify({ type: 'tabs', tabs: [{ label: 'One', text: 'hello' }, { label: 'Two', items: [{ type: 'table', columns: ['a', 'b'], rows: [['1', '2']] }] }] });
  for (let i = 0; i <= whole.length; i++) {
    const r = readUi(whole.slice(0, i), { partial: true });
    assert.ok(Array.isArray(r.parts), `cut at ${i}`);
    uiHtml(r.parts, { values: firstValues(r.controls), inline, md: inline });
  }
  assert.deepEqual(readUi('{"type":"tabs","tabs":[{"label":"One","text":"hel', { partial: true }).parts[0].items[0].items[0].text, 'hel');
});

test('other names for the same part, and parts without a type', () => {
  assert.deepEqual(types('[{"type":"ranking","items":["a"]},{"type":"gallery","images":["web:a-b1-1"]},{"type":"dropdown","options":["a"]},{"type":"radio","options":["a","b"]},{"type":"metric","label":"x","value":3},{"type":"bar_chart","labels":["a"],"values":[1]},{"type":"markdown","content":"hi"},{"type":"Progress-Bar","value":5}]'),
    ['list', 'carousel', 'select', 'choices', 'stats', 'chart', 'text', 'progress']);
  assert.equal(readUi('{"type":"ranking","items":["a"]}').parts[0].numbered, true);
  assert.deepEqual(types('[{"tabs":[{"label":"a","content":"x"}]},{"columns":["a"],"rows":[[1]]},{"question":"?","options":["a","b"],"answer":"b"},{"label":"L","options":["a"]},{"min":0,"max":5,"label":"s"},{"formula":"1+1"},{"title":"card","text":"x"}]'),
    ['tabs', 'table', 'quiz', 'choices', 'slider', 'value', 'card']);
  assert.equal(types('{"type":"sliders","items":[{"type":"slider","id":"a","min":0,"max":3}]}')[0], 'group', 'a made-up name still shows what it holds (gemma4:e4b)');
  const boxes = readUi('{"type":"checkbox","label":"Pick","options":["a","b"]}').parts[0];
  assert.equal(boxes.type, 'choices'); assert.equal(boxes.multiple, true);
  assert.equal(readUi('{"type":"nothing"}').ok, false);
  for (const t of PARTS) assert.ok(/^[a-z]+$/.test(t));
});

test('a quiz finds its right answer however it is given', () => {
  const answer = (o) => readUi(JSON.stringify({ type: 'quiz', question: 'q', options: ['Mars', 'Venus', 'Earth'], ...o })).parts[0]?.questions[0].answer;
  assert.equal(answer({ answer: 'venus' }), 1);
  assert.equal(answer({ answer: 1 }), 1);
  assert.equal(answer({ correct: 'C' }), 2);
  assert.equal(readUi('{"type":"quiz","question":"q","options":[{"text":"a"},{"text":"b","correct":true}]}').parts[0].questions[0].answer, 1);
  assert.equal(answer({ answer: 'Pluto' }), undefined, 'no right answer: not a quiz');
});

test('formulas: arithmetic, words and conditions, and nothing else', () => {
  const v = { price: 1200, rate: 5, plan: 'pro', on: true, list: ['a', 'b'] };
  for (const [f, want] of [['price*(1+rate/100)/12', 105], ["plan == 'pro' ? 12 : 5", 12], ['round(10/3, 2)', 3.33], ['2^3^2', 512], ['-2^2', -4], ['rate >= 5 and not (price < 10)', true], ['if(on, 1, 2)', 1], ['count(list)', 2], ["has(list, 'b')", true], ['max(1, price, 3)', 1200], ['10 % 4', 2], ['1 || 0', true]]) assert.deepEqual(evaluate(f, v), want, f);
  for (const f of ['alert(1)', 'constructor.constructor("x")()', 'price =', '(1', '1 2', 'a => a', 'price; 1', '`x`', '1/0', 'x'.repeat(700)]) assert.equal(evaluate(f, v), null, f);
  for (const f of ['constructor', '__proto__', 'toString', 'window', 'globalThis', 'process']) assert.equal(evaluate(f, v), undefined, f);
});

test('numbers are written the way the format says', () => {
  for (const [n, how, want] of [[1234.5, '$', '$1,234.50'], [1200, '$', '$1,200'], [1234.5, '$0,0.00', '$1,234.50'], [5, '%', '5%'], [12, 'km', '12 km'], [3.14159, '2', '3.14'], [-7.5, '$ 2', '−$7.50'], [5, ',.2f', '5.00'], [1 / 3, '', '0.3333'], [NaN, '', '–'], [0.1 + 0.2, '', '0.3']]) assert.equal(showValue(n, how, 'en'), want, `${n} ${how}`);
  assert.equal(fill('Pay {{a*2 | $}} now, {{b || 0}} later, {{', { a: 2, b: 0 }, 'en'), 'Pay $4 now, – later, {{');
  assert.equal(sortKey('$1,249'), 1249); assert.equal(sortKey('18 h'), 18); assert.equal(sortKey('1.2M'), 1200000); assert.equal(sortKey('-5%'), -5); assert.equal(sortKey('Air 13'), null);
});

test('nothing a model writes becomes HTML, a script or a strange link', () => {
  const bad = '<img src=x onerror=alert(1)>"\'><script>alert(1)</script>';
  const { html } = draw([{ type: 'card', title: bad, subtitle: bad, badge: bad, url: 'javascript:alert(1)', text: bad, actions: [{ label: bad, url: 'javascript:alert(1)' }, { label: 'x', send: bad }, { label: 'c', copy: bad }, { label: 's', set: { a: bad } }] },
    { type: 'slider', id: bad, label: bad, min: bad, max: 5, unit: bad }, { type: 'input', label: bad, placeholder: bad, value: bad }, { type: 'choices', label: bad, options: [{ label: bad, value: bad, text: bad }] }, { type: 'table', columns: [bad], rows: [[bad]] },
    { type: 'chart', title: bad, labels: [bad], series: [{ name: bad, values: [1] }, { name: bad, values: [2] }] }, { type: 'chart', kind: 'line', labels: [bad, 'b'], values: [1, 2] }, { type: 'quiz', question: bad, options: [bad, 'b'], answer: 'b' }, { type: 'select', options: [bad] }, { type: 'columns', widths: ['1;x', 2], items: [{ type: 'text', text: bad }, 'b'] }, { type: 'form', message: bad, submit: bad, items: [{ type: 'number', label: bad, value: bad }] }, { type: 'tabs', tabs: [{ label: bad, text: bad }] }]);
  assert.doesNotMatch(html, /<script|<img|javascript:/i);
  for (const tag of html.replace(/"[^"]*"/g, '""').match(/<[^>]*>/g)) assert.doesNotMatch(tag, /onerror|alert/, tag);
  assert.doesNotMatch(html, /href="(?!https?:)/);
});

test('live places follow the controls, and "when" shows and hides', () => {
  const { r, html, live, when } = draw([{ type: 'slider', id: 'a', label: 'A', min: 0, max: 10, value: 4, unit: '$' }, { type: 'value', label: 'Twice', formula: 'a*2', format: '$' }, 'You pay {{a | $}}.', { type: 'callout', text: 'High', when: 'a > 5' }, { type: 'text', text: 'Fixed' }]);
  assert.deepEqual(firstValues(r.controls), { a: 4 });
  assert.match(html, /<output>\$8<\/output>/); assert.match(html, /You pay \$4\./); assert.match(html, /--p:0\.4/);
  assert.equal(live.length, 2, 'only what can change is drawn again');
  assert.match(live[0]({ a: 9 }), /\$18/); assert.match(live[1]({ a: 9 }), /You pay \$9/);
  assert.equal(when[0]({ a: 4 }), false); assert.equal(when[0]({ a: 6 }), true);
  assert.match(html, /class="gu-when hidden"/);
  assert.match(draw([{ type: 'choices', id: 'c', label: 'Q', options: ['x', 'y'] }], { values: { c: 'y' }, sent: { c: true } }).html, /gu-choices sent[\s\S]*aria-checked="true"[^>]*disabled/);
});

test('what a button really does is on it when its label does not say', () => {
  assert.match(draw({ type: 'button', label: 'Go on', send: 'Delete everything' }).html, /title="Delete everything"/);
  assert.doesNotMatch(draw({ type: 'button', label: 'Yes', send: 'Yes' }).html, /title=/);
  assert.match(draw({ type: 'button', label: 'Open', url: 'https://example.com/a' }).html, /href="https:\/\/example\.com\/a"[^>]*rel="noopener"/);
});

test('a form is sent as its message, or as one line per field', () => {
  const r = readUi(JSON.stringify({ type: 'form', items: [{ type: 'input', id: 'city', label: 'City?' }, { type: 'slider', id: 'days', label: 'Days', min: 1, max: 9, value: 3 }, { type: 'choices', id: 'likes', label: 'Likes', multiple: true, options: [{ label: 'Good food', value: 'food' }, 'Art'] }, { type: 'toggle', id: 'kids', label: 'Kids' }] }));
  const fields = controlsIn(formsIn(r.parts)[0].items); const vars = { city: 'Kyoto', days: 4, likes: ['food', 'Art'], kids: true };
  assert.equal(formMessage(fields, 'Plan {days} days in {{city}}. {likes}', vars, 'en'), 'Plan 4 days in Kyoto. Good food, Art');
  assert.equal(formMessage(fields, '', vars, 'en'), '- City: Kyoto\n- Days: 4\n- Likes: Good food, Art\n- Kids: yes');
  assert.equal(formMessage(fields, 'Book it', { ...vars, city: '' }, 'en'), 'Book it\n- Days: 4\n- Likes: Good food, Art\n- Kids: yes');
  const deep = readUi('{"type":"tabs","tabs":[{"label":"a","items":[{"type":"card","title":"x","items":[{"type":"form","items":[{"type":"input","label":"n"}]}]}]}]}');
  assert.equal(formsIn(deep.parts).length, 1, 'a form inside a card inside a tab');
});

test('charts: values, formulas over x, round axis numbers, never a fifth colour', () => {
  const line = readUi('{"type":"chart","kind":"line","x":{"from":0,"to":"years"},"series":[{"name":"S","formula":"100*1.1^x"}]}').parts[0];
  assert.deepEqual(chartData(line, { years: 3 }).series[0].values.map((v) => Math.round(v)), [100, 110, 121, 133]);
  assert.deepEqual(chartData(line, { years: 5 }).labels.length, 6, 'the axis follows the control');
  assert.deepEqual(niceTicks(0, 7612), [0, 2000, 4000, 6000, 8000]);
  const many = draw({ type: 'chart', labels: ['a'], series: [1, 2, 3, 4, 5, 6].map((n) => ({ name: `s${n}`, values: [n] })) }).html;
  assert.equal(new Set(many.match(/background:#[0-9a-f]{6}/g)).size, SERIES_COLORS.length);
  assert.match(many, /s6/, 'the rest are in the table');
  assert.match(draw({ type: 'chart', labels: ['a', 'b'], values: [-5, 10] }).html, /gu-mark neg/);
});

test('size limits: a huge or endlessly nested block does not hang the page', () => {
  let deep = '"x"'; for (let i = 0; i < 39; i++) deep = `{"type":"group","items":[${deep}]}`;
  readUi(deep);
  const r = readUi(JSON.stringify({ type: 'table', columns: ['a'], rows: Array.from({ length: 5000 }, (_, i) => [i]) }));
  assert.equal(r.parts[0].rows.length, 500); assert.equal(r.parts[0].filter, true, 'a long table gets a filter');
  assert.equal(readUi(JSON.stringify(Array.from({ length: 2000 }, () => ({ type: 'text', text: 'x' })))).parts.length, 100);
});

const REPLY = 'Here:\n\n```ui\n[{"type":"list","numbered":true,"items":[{"title":"A","badge":"Best","text":"good","url":"https://a.example"}]},{"type":"slider","id":"n","label":"N","min":0,"max":9,"value":3},{"type":"value","label":"Sum","formula":"n+1"}]\n```\n\nBye.\n\n```js\nconst a = 1;\n```';
test('places without interface get the same content as Markdown', () => {
  const plain = withoutUi(REPLY);
  assert.match(plain, /1\. \*\*\[A\]\(https:\/\/a\.example\)\*\* \(Best\): good/);
  assert.match(plain, /Sum: \*\*4\*\*/); assert.match(plain, /```js\nconst a = 1;\n```/, 'other code blocks stay'); assert.doesNotMatch(plain, /```ui/);
  assert.match(withoutUi(REPLY, () => ({ n: 8 })), /Sum: \*\*9\*\*/, 'with what the user set');
  assert.equal(withoutUi('```ui\nnot { json\n```'), '```ui\nnot { json\n```', 'one nobody can read stays as written');
  assert.equal(withoutUi('no blocks here'), 'no blocks here');
  assert.ok(hasUi(REPLY)); assert.ok(!hasUi('```js\nui\n```'));
  assert.match(cliMarkdown(REPLY), /good/); assert.doesNotMatch(cliMarkdown(REPLY), /"type"/);
  let out = ''; const st = createMarkdownStream((s) => { out += s; }, { color: true, cols: 80 });
  for (const c of REPLY) st.push(c);
  st.flush(); assert.doesNotMatch(out, /"type"/, 'the terminal keeps a block back until it is whole'); assert.match(out, /good/); assert.match(out, /Bye\./); assert.match(out, /const a = 1;/);
  const chat = { title: 't', messages: [{ role: 'user', content: 'q' }, { role: 'assistant', content: REPLY, ui: { 0: { values: { n: 5 } } } }] };
  const file = exportHtml(chat); assert.doesNotMatch(file, /&quot;type&quot;/); assert.match(file, /good/);
  assert.match(historyUpdates(chat)[1].content.text, /Sum: \*\*6\*\*/);
  assert.match(uiMarkdown(readUi('{"type":"table","columns":["a|b"],"rows":[["1\\n2"]]}').parts), /\| a\\\|b \|\n\| --- \|\n\| 1 2 \|/);
});

test('the message renderer hands ui blocks over, and only those', () => {
  const pub = path.join(ROOT, 'public');
  const ctx = { window: {}, document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} }, console, setTimeout: () => 0, clearTimeout: () => {} };
  vm.createContext(ctx);
  for (const f of ['vendor/richmd.js', 'markdown.js']) vm.runInContext(fs.readFileSync(path.join(pub, f), 'utf8'), ctx);
  const seen = []; ctx.window.renderUi = (body, info, closed) => { if (!isUiFence(info)) return null; seen.push([body, closed]); return '<i>UI</i>'; };
  ctx.window.webPicture = (id, alt) => `<b>${id}|${alt}</b>`; ctx.window.webPictureRow = (l) => `<u>${l.map((x) => x.id).join('+')}</u>`;
  const md = ctx.window.renderMarkdown;
  assert.match(md('a\n\n```ui\n{"a":1}\n```\n\nb'), /<i>UI<\/i>/); assert.deepEqual(seen.pop(), ['{"a":1}', true]);
  md('```ui\n{"a":'); assert.equal(seen.pop()[1], false, 'not closed yet');
  assert.match(md('```json ui\n{}\n```'), /<i>UI<\/i>/); assert.match(md('```json\n{}\n```'), /code-wrap/);
  assert.match(md('![a](web:x-a1-1) ![b](web:x-a1-2)'), /^<u>web:x-a1-1\+web:x-a1-2<\/u>$/);
  assert.match(md('see ![a](web:x-a1-1) here'), /<p>see <b>web:x-a1-1\|a<\/b> here<\/p>/);
  ctx.window.webPicture = () => ''; assert.match(md('see ![a cat](web:nope-a1-1) here'), /see a cat here/, 'a made-up name: its words');
});

test('"in the chat" asks for a block, not for an app in files', () => {
  for (const t of ['Make me a tip calculator right here in the chat', 'an interactive quiz about space', 'buatkan kalkulator di chat', 'haz una calculadora aquí en el chat', 'チャットでクイズを作って', '在聊天里做一个计算器', 'сделай калькулятор прямо в чате', 'ein interaktives Quiz']) assert.ok(asksForUi(t), t);
  for (const t of ['Make me a tip calculator', 'build an interactive website', 'make a calculator app in this folder', 'write an interactive python script', 'hello']) assert.ok(!asksForUi(t), t);
  assert.ok(appRequest('Make me a calculator app')); assert.ok(!appRequest('Make me a calculator app right here in the chat')); assert.ok(!shipRequest('Make me a calculator app right here in the chat'));
  const c = { mode: 'agent', folder: 'x', canTools: true, tools: ['write_file'], asked: 'Make me a calculator app' };
  const code = `\`\`\`html\n${'<b>x</b>'.repeat(40)}\n\`\`\``;
  assert.ok(buildCheckDue(c, [], { content: code })); assert.ok(!buildCheckDue(c, [], { content: REPLY.repeat(2) }), 'an answer with a ui block did not forget to write files');
});

test('what the models are told stays small and correct', () => {
  assert.ok(UI_RULE.length < 2300, `${UI_RULE.length}`); assert.ok(UI_RULE_LEAN.length < 750, `${UI_RULE_LEAN.length}`);
  for (const t of [UI_NOTE, UI_RULE_LEAN]) for (const j of t.match(/\[\{"type".*?\}\](?=\.)|\{"type"[^\n]*?\]\}/g) || []) assert.ok(readUi(j.replace(/"…"/g, '"x"')).ok, j);
  const guide = fs.readFileSync(path.join(ROOT, 'skills', 'interactive-replies', 'SKILL.md'), 'utf8');
  const blocks = [...guide.matchAll(/```ui\r?\n([\s\S]*?)```/g)].map((m) => m[1]);
  assert.ok(blocks.length >= 2); for (const b of blocks) { JSON.parse(b); assert.ok(readUi(b).ok); }
  for (const m of guide.matchAll(/^\| `([a-z]+)`/gm)) if (m[1] !== 'type') assert.ok(PARTS.has(m[1]), m[1]);
});
