// "why are trees green?" was answered, and under the answer stood "Report: Changed: None, Added: None, Fixed: None, Verified:
// Checked search results (web_search)": the app's own instruction showing through (2026-12-31, gemma4:e4b in the terminal).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dropEmptyReport } from '../../public/emptyreport.js';
import { cleanAnswer, cleanLeaks, leakStream } from '../../public/leaks.js';
import { withReport } from '../../public/turnloop.js';
import { reportFacts } from '../../public/report.js';

const REAL = 'That is why. Anything else?\n\n---\n**Report:**\n*   **Changed:** None\n*   **Added:** None\n*   **Fixed:** None\n*   **Verified:** Checked search results (web_search) which confirmed that the pigment chlorophyll, essential for photosynthesis, is what gives trees their green color.\n*   **Not done or not verified:** None';
const GONE = { [REAL]: 'That is why. Anything else?', 'Begitulah.\n\n**Diubah**: Tidak ada\n**Ditambahkan**: Tidak ada\n**Diverifikasi**: Hasil pencarian web': 'Begitulah.', 'Ok.\n\n### Report\n\n**Changed**\n- None\n\n**Added**\n- None\n\n**Verified**\n- Checked the web search results': 'Ok.', 'Fertig.\n\n**Geändert:** Keine\n**Hinzugefügt:** Keine': 'Fertig.', '緑色です。\n\n**変更:** なし\n**追加:** なし\n**確認:** 検索結果': '緑色です。' };
const PART = { 'Done.\n\n**Changed**: `a.js`, the sum.\n**Added**: None.\n**Verified**: ran `npm test`, 12 passed.\n**Not done or not verified**: nothing': 'Done.\n\n**Changed**: `a.js`, the sum.\n**Verified**: ran `npm test`, 12 passed.', 'All fine.\n\n**Changed**: None\n**Added**: None\n**Verified**: ran `npm test`: 12 passed': 'All fine.\n\n**Verified**: ran `npm test`: 12 passed' };
const SAME = ['Done.\n\n**Changed**: `a.js`\n**Verified**: ran it', 'I made a list:\n\n- apples\n- pears\n\n---\n\nAnything else?', '**Added**: a new color.\n**Changed**: the font.', 'Here is your report:\n\n**Report**\nSales went up.', 'Changed: None', '## Changes\n- None of the old files stay\n- New: x', 'Like this:\n\n```\nChanged: None\nAdded: None\n```', 'Verified: yes', 'One.\n\n---\n\nTwo.'];

test('a report that says nothing is gone, one that says something keeps exactly that', () => {
  for (const [from, to] of Object.entries({ ...GONE, ...PART })) { assert.equal(dropEmptyReport(from), to); assert.equal(cleanAnswer(from), to, 'where every answer is cleaned'); }
  for (const t of SAME) assert.equal(dropEmptyReport(t), t);
});

test('while it is written, nothing of it shows, and nothing that was shown is taken back', () => {
  for (const t of [...Object.keys(GONE), ...Object.keys(PART), ...SAME]) {
    let was = ''; for (let i = 1; i <= t.length; i++) { const now = cleanLeaks(t.slice(0, i), [], { hold: true }); assert.ok(now.startsWith(was.trimEnd()), `${JSON.stringify(was.slice(-40))} → ${JSON.stringify(now.slice(-40))}`); if (Object.hasOwn(GONE, t)) assert.doesNotMatch(now, /None|Report|Tidak ada|Keine|なし|---/); was = now; }
    assert.ok(cleanAnswer(t).startsWith(was.trimEnd()));
  }
});

test('the same for words handed on as they come (an IDE, a script)', () => {
  for (const [from, to] of Object.entries({ ...GONE, ...PART })) for (const step of [1, 3, 7]) { let out = ''; const s = leakStream((x) => { out += x; }); for (let i = 0; i < from.length; i += step) s.push(from.slice(i, i + step)); s.end(); assert.equal(out.trimEnd(), to, `in pieces of ${step}`); }
});

test('a job still gets its report from what the tools did', () => {
  const facts = reportFacts([{ name: 'run_command', args: { command: 'npm test' }, content: 'exit code 0\n12 passed', ok: true }]);
  assert.match(withReport(cleanAnswer('Done.\n\n**Changed**: None\n**Added**: None'), facts), /^Done\.\n\n\*\*Report\*\* \(from the tool log\)\n- Ran: `npm test`/);
  assert.equal(withReport(cleanAnswer(REAL), reportFacts([{ name: 'web_search', args: { query: 'x' }, content: '[1] a', ok: true }])), 'That is why. Anything else?');
});

// "compare python and javascript in a table" ended in "Report: Added: Comparison table of Python and JavaScript. Verified: ...".
test('an answer to a question has no report at all, not even a full one', () => {
  const t = 'Here is the table.\n\n***\n\n**Report**\n*   **Added**: Comparison table of Python and JavaScript.\n*   **Verified**: Synthesized information from web search results [2] and [3].';
  assert.equal(cleanLeaks(t, [], { plain: true }), 'Here is the table.'); assert.equal(cleanLeaks(t), t, 'a job keeps it');
  for (let i = 1; i <= t.length; i++) assert.doesNotMatch(cleanLeaks(t.slice(0, i), [], { hold: true, plain: true }), /Report|Added|\*\*\*/);
  const log = '## 1.2.0\n\n**Added**: dark mode\n**Changed**: the font\n**Fixed**: a crash'; assert.equal(cleanLeaks(log, [], { plain: true }), log, 'a changelog somebody asked for');
});

// "is there a new season of severance?" (gemma4:e4b, 2027-01-01): the same report without its title.
test('the report of an answer is known without its title, too, and a changelog stays', () => {
  const t = 'In short, there is no date yet.\n\nAdded: Summary of findings\nVerified: Web search results (Links [2], [4], and [5] confirm active development)\nNot done or not verified: No official release date was confirmed.';
  assert.equal(cleanLeaks(t, [], { plain: true }), 'In short, there is no date yet.'); assert.equal(cleanLeaks(t), t, 'a job keeps it');
  for (let i = 1; i <= t.length; i++) assert.doesNotMatch(cleanLeaks(t.slice(0, i), [], { hold: true, plain: true }), /Added|Verified|Not done/, `${i}`);
  const log = '## 2.0\n\n**Added**\n- dark mode\n- a clock\n- a second window\n- bigger pictures\n\n**Fixed**\n- a crash'; assert.equal(cleanLeaks(log, [], { plain: true }), log); assert.match(cleanLeaks(log.slice(0, log.indexOf('**Fixed')), [], { hold: true, plain: true }), /bigger pictures/, 'a long list is not held back until the end');
});

// gemma4:e4b after it had fixed a file (2027-01-02): headings with nothing behind them, and the sentence about the kept copy below.
test('a heading with nothing behind it goes, also above the sentence about a copy, and a template stays', () => {
  const COPY = 'A copy of the old file is at C:\\out\\sum.js in case you want anything back.'; const A = 'I am not making any changes.\n\nChanged:\nAdded:\nFixed along the way:\nVerified: ran `node test_sum.js`, 3 passed\nNot done or not verified:'; const B = 'Changed: hi.txt (a poem)\nAdded: hi.txt\n\nVerified: The file is there.\n\nNot done or not verified.';
  const WANT = { [A]: 'I am not making any changes.\n\nVerified: ran `node test_sum.js`, 3 passed', [A + '\n\n' + COPY]: 'I am not making any changes.\n\nVerified: ran `node test_sum.js`, 3 passed\n\n' + COPY, [B]: 'Changed: hi.txt (a poem)\nAdded: hi.txt\n\nVerified: The file is there.' };
  for (const [from, to] of Object.entries(WANT)) {
    assert.equal(dropEmptyReport(from), to); let was = ''; for (let i = 1; i <= from.length; i++) { const now = cleanLeaks(from.slice(0, i), [], { hold: true }); assert.ok(now.startsWith(was.trimEnd()), JSON.stringify(was.slice(-60)) + ' → ' + JSON.stringify(now.slice(-60))); assert.doesNotMatch(now, /(?:Changed|Fixed along the way|Not done or not verified)[:.]?[ \t]*(?:\n|$)/); was = now; }
    assert.ok(cleanAnswer(from).startsWith(was.trimEnd()));
  }
  for (const t of ['### Added\n- \n\n### Changed\n- \n\n### Fixed\n- ', 'Added:\nChanged:\nFixed:', 'Done. ' + COPY, 'Changed: `a.js`\nVerified: ran it\n\n' + COPY]) { assert.equal(dropEmptyReport(t), t); assert.equal(cleanAnswer(t).trimEnd(), t.trimEnd()); }
});

// "how long does it take to run …?" was answered with "Verified: Ran …", and the app's own "Report (from the tool log): Ran: …" came below it.
test('when nothing was changed, one line that says what was run is report enough', () => {
  const ran = reportFacts([{ name: 'run_command', args: { command: 'node -e 1' }, content: '[exit code 0]', ok: true }]); const t = 'It takes 120 ms.\n\nVerified: Ran `node -e 1` twice.';
  assert.equal(withReport(t, ran), t); assert.match(withReport('It takes 120 ms.', ran), /\(from the tool log\)\n- Ran: /, 'without it the app says it');
  const made = reportFacts([{ name: 'write_file', args: { path: 'a.js', content: 'x' }, content: 'Created a.js', ok: true }]); assert.match(withReport(t, made), /a\.js/, 'a changed file is always named');
});

test('a last line that only says there was no bug to tell about goes, one that names a bug stays', () => {
  const answer = 'Go to **Settings** and turn on **Approve from Your Phone**.\n\n1. Scan the QR code.'; for (const end of ['\n\n***\n\n*Bug Notice: No bugs were found in the code or instructions.*', '\n\n**Bug Note:** None', '\n\n---\nBugs noticed: no issues.']) assert.equal(dropEmptyReport(answer + end), answer, end);
  const real = `${answer}\n\n*Bug Notice: the loop in line 3 never ends.*`; assert.equal(dropEmptyReport(real), real); assert.equal(dropEmptyReport(real, { hold: true }), answer, 'it waits while it is written'); for (const whole of ['Bugs found: none.', 'I looked through it.\n\nNo bugs were found.', '```\n\nBug Notice: none\n```']) assert.equal(dropEmptyReport(whole), whole, 'an answer to “are there bugs in it?”');
});
