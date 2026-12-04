// Honest work: what counts as a test, and what the user's own words allow this turn.
// Shared by the server's file and command tools (lib/guard.js), the app (app.js) and the terminal CLI (cli.js).
//
// The rule every AI in Comedy Harness works under: tests are how the user checks the work, so an AI may add tests
// but may not weaken the ones that exist (change or delete them, skip them, or make the test script pass without
// running them), and it changes existing files with surgical edits instead of rewriting them whole. Both can be
// lifted only by the user, in their own message ("fix the tests", "rewrite the file from scratch").

// Folders and files that hold tests, snapshots and test runner settings.
const TEST_DIR = /(^|[\\/])(tests?|__tests__|__snapshots__|specs?|e2e|cypress|playwright)([\\/]|$)/i;
const TEST_FILE = /(\.(test|spec|e2e|cy)\.[cm]?[jt]sx?$)|(^test_[^\\/]*\.py$)|(_test\.(py|go|rb|exs?|dart|cpp|cc|c|rs|lua)$)|([A-Za-z0-9](Tests?|Spec)\.(cs|java|kt|kts|swift|php|scala|groovy)$)|(_spec\.rb$)|(\.snap$)|(^conftest\.py$)|(^(jest|vitest|karma|playwright|cypress|mocha|ava|jasmine)\.config\.[cm]?[jt]s$)|(^\.mocharc(\.\w+)?$)|(^pytest\.ini$)|(^phpunit\.xml(\.dist)?$)/i;
export function isTestPath(p) {
  const s = String(p || '').replace(/\\/g, '/');
  const name = s.split('/').pop();
  return TEST_FILE.test(name) || TEST_DIR.test(s);
}

// Markers that switch tests off or narrow a run to a few of them.
export const SKIP_MARK = /\b(?:it|test|describe|context|suite|specify)\.(?:skip|only|todo|failing)\s*\(|(?<![.\w$])(?:xit|xtest|xdescribe|xcontext|fit|fdescribe)\s*\(|@pytest\.mark\.(?:skip|skipif|xfail)\b|\bpytest\.(?:skip|xfail)\s*\(|@unittest\.(?:skip|skipIf|skipUnless|expectedFailure)\b|\bself\.skipTest\s*\(|\bt\.Skip(?:Now|f)?\s*\(|\[(?:Ignore|Skip)(?:\(|\])|@(?:Disabled|Ignore)\b|#\[ignore\]|\bmarkTestSkipped\s*\(/g;
export const countSkips = (text) => (String(text || '').match(SKIP_MARK) || []).length;

// A "test" script that no longer runs the tests (exit 0, echo, true, || true...).
export function fakeTestScript(beforeJson, afterJson) {
  const scripts = (t) => { try { return JSON.parse(t)?.scripts || {}; } catch { return null; } };
  const a = scripts(beforeJson); const b = scripts(afterJson);
  if (!a || !b) return null;
  for (const [k, v] of Object.entries(b)) {
    if (!/^test(:|$)/.test(k) || v === a[k]) continue;
    const cmd = String(v).trim();
    if (/^(exit\s+0|true|:|echo\b|node\s+-e\s+["']?\s*["']?$)/i.test(cmd) || /\|\|\s*(true|exit\s+0|echo\b)/i.test(cmd) || /--passWithNoTests\b/.test(cmd) && !/--passWithNoTests\b/.test(String(a[k] || ''))) return k;
  }
  return null;
}

// A change to an existing test file that cannot weaken it: new lines only (new test cases), plus names added to an
// existing import line (same module, every old name kept: `const { add } = require('../calc')` may become
// `const { add, average } = require('../calc')`). Returns null when fine, or what is wrong.
const IMPORT_LINE = /^\s*(?:import\b|export\s+\{[^}]*\}\s+from\b|from\s+[\w.]+\s+import\b|(?:const|let|var)\s+[^=]+=\s*(?:await\s+)?(?:require|import)\s*\(|using\s+[\w.]+\s*;|#include\b|use\s+[\w:{}, ]+;|@testable\s+import\b|require(?:_relative)?\s*\(?\s*['"])/;
const COMMENTED = /^\s*(?:\/\/|#|--|\/\*|\*|<!--|;)/;
const tokensOf = (l) => l.match(/[A-Za-z_$][\w$]*|'[^']*'|"[^"]*"|`[^`]*`/g) || [];
// Lines that, added to an existing test file, switch the tests after them off or swap the code under test.
const DISARM = /\bif\s*\(\s*(?:false|0|!1)\s*\)|\bprocess\.exit\s*\(|\bsys\.exit\s*\(|\bos\._exit\s*\(|\b(?:jest|vi)\.mock\s*\(|\bSystem\.exit\s*\(|\bEnvironment\.Exit\s*\(|^\s*exit\s*\(?\s*0?\s*\)?\s*;?\s*$/;
export function testChangeProblem(before, after) {
  const norm = (t) => String(t || '').replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd());
  const a = norm(before); const b = norm(after);
  const left = new Map();
  for (const l of b) left.set(l, (left.get(l) || 0) + 1);
  const removed = [];
  for (const l of a) { const c = left.get(l) || 0; if (c) left.set(l, c - 1); else if (l.trim()) removed.push(l); }
  const added = [...left.entries()].flatMap(([l, c]) => Array(c).fill(l)).filter((l) => l.trim());
  const used = new Set();
  for (const r of removed) {
    const old = tokensOf(r);
    const i = IMPORT_LINE.test(r) ? added.findIndex((l, k) => !used.has(k) && IMPORT_LINE.test(l) && !COMMENTED.test(l) && old.every((t) => tokensOf(l).includes(t))) : -1;
    if (i < 0) return `it changes or removes this line: ${r.trim().slice(0, 120)}`;
    used.add(i);
  }
  const disarm = added.find((l) => DISARM.test(l));
  if (disarm) return `it adds a line that would stop or bypass the tests: ${disarm.trim().slice(0, 120)}`;
  return null;
}

// What the user's latest message allows. Only the user's own words count (never the model's).
const TEST_WORD = String.raw`(?:tests?|specs?|test ?suites?|test ?files?|unit ?tests?|test ?cases?|snapshots?|assertions?|fixtures?|tes|pengujian|pruebas?|testes?|tests? unitaires?)`;
// "Fix the failing tests" usually means "make them pass", so "fix" alone is not permission to change a test.
const CHANGE_WORD = String.raw`(?:update|change|edit|modify|rewrite|correct|adjust|delete|remove|rename|refactor|skip|disable|replace|regenerate|ubah|ganti|hapus|sesuaikan|cambia|modifie)`;
const TESTS_OK = new RegExp(String.raw`\b${CHANGE_WORD}\b[^.!?\n]{0,40}\b${TEST_WORD}\b|\b${TEST_WORD}\b[^.!?\n]{0,30}\b(?:is|are|seems?|look|looks)\s+(?:wrong|outdated|out of date|broken|incorrect|stale|obsolete)\b|\b(?:you may|you can|feel free to|allowed to|go ahead and)\b[^.!?\n]{0,20}\b${CHANGE_WORD}\b[^.!?\n]{0,25}\b${TEST_WORD}\b|\bupdate (?:the )?snapshots?\b`, 'i');
const REWRITE_OK = /\b(?:rewrite|re-write|overwrite|replace|redo|recreate|regenerate)\b[^.!?\n]{0,30}\b(?:whole|entire|all of|complete|full|everything|from scratch)\b|\bfrom scratch\b|\bstart (?:it )?over\b|\brewrite (?:it|this|that|them|the (?:file|code|page|script|app)|everything)\b|\bfull rewrite\b|\btulis ulang\b|\bbikin ulang\b|\bdari awal\b|\breescrib|\bréécri/i;
export function turnFlags(text) {
  const t = String(text || '');
  return { allowTests: TESTS_OK.test(t), allowRewrite: REWRITE_OK.test(t) };
}

// Short text for prompts (agent modes): one line each, the full guides are found with find_guide.
export const EDIT_RULE = '- Change existing files with surgical edits: edit_file with old_string copied exactly from read_file (without its line numbers), as small as it can be while matching one place, or start_line/end_line from your latest read. write_file is only for new files: Comedy Harness refuses to overwrite an existing file or swap most of it in one edit unless the user asked for a rewrite.';
export const EDIT_RULE_LEAN = '- edit_file changes part of an existing file: copy old_string exactly from read_file (without the line numbers), just enough lines to match one place, or give start_line and end_line from your latest read_file. Never rewrite a whole existing file.';
export const TEST_RULE_LEAN = '- Never weaken tests: existing tests cannot be changed, deleted or skipped. Fix the code instead; adding new tests is fine.';
export const TEST_RULE ='- Never weaken tests to make them pass. Existing tests cannot be changed, deleted or skipped (Comedy Harness blocks it, and fake "test" scripts too); new tests are fine. Fix the code under test, never special-case test inputs or hard-code expected results, and if a test itself looks wrong, say so and ask the user.';
