// Honest work: what counts as a test, and what the user's own words allow this turn.
// Shared by the server's file and command tools (lib/guard.js), the app (app.js) and the terminal CLI (cli.js).
//
// The rule every AI in Comedy Harness works under: tests are how the user checks the work, so an AI may add tests
// but may not weaken the ones that exist (change or delete them, skip them, or make the test script pass without
// running them), and it changes existing files with surgical edits instead of rewriting them whole. Both can be
// lifted only by the user, in their own message ("fix the tests", "rewrite the file from scratch").
import { undoAsked } from './undo.js';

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
// "Commit it to main", "no new branch": the user lets the work stay on the default branch (lib/gitflow.js then
// makes no branch, and a push or PR from it is allowed). "Fix main.js" is not it: main must stand alone, and a
// "don't / never" before the verb takes the permission back. English plus Indonesian, Spanish, French, German,
// Portuguese basics.
const MAIN_WORD = String.raw`(?:main|master)`;
const NO_MAIN = String.raw`(?<!\b(?:don't|do not|never|avoid|cannot|can't)\s+(?:\w+\s+){0,2})`;
const ALLOW_MAIN = new RegExp([
  // (main as the branch: "to main", "on the main branch". "The main menu", "the main file" are not it.)
  String.raw`${NO_MAIN}\b(?:commit|push|merge|apply|write|put|work|stay|continue)\b[^.!?\n]{0,30}\b(?:to|on|in|into|onto)\s+(?:(?:the\s+)?${MAIN_WORD}\s+branch\b|${MAIN_WORD}(?=\s*(?:$|[,;:!?)\n]|\.(?:\s|$)|(?:directly|please|too|now|instead|and|then|this|for|with|without)\b)))`,
  String.raw`${NO_MAIN}\b(?:work|stay|continue|commit)\s+directly\s+on\s+(?:the\s+)?${MAIN_WORD}\b`,
  String.raw`\bno\s+new\s+branch\b|\b(?:don't|do not|no)\s+(?:create|make|use)\s+(?:a\s+)?new\s+branch\b|\bwithout\s+(?:a\s+)?new\s+branch\b`,
  String.raw`\blangsung\s+(?:ke|di|pada)\s+${MAIN_WORD}\b|\btanpa\s+branch\s+baru\b|\bcommit\s+(?:saja|langsung)\s+ke\s+${MAIN_WORD}\b`,
  String.raw`\bdirectamente\s+(?:a|en|sobre)\s+(?:la\s+)?${MAIN_WORD}\b|\bsin\s+(?:una\s+)?nueva\s+rama\b`,
  String.raw`\bdirectement\s+sur\s+(?:la\s+)?${MAIN_WORD}\b|\bsans\s+nouvelle\s+branche\b`,
  String.raw`\bdirekt\s+auf\s+(?:dem\s+)?${MAIN_WORD}\b|\bohne\s+neuen?\s+Branch\b`,
  String.raw`\bdireto\s+(?:na|no|para\s+a)\s+${MAIN_WORD}\b|\bsem\s+(?:um\s+)?novo\s+branch\b|\bsem\s+nova\s+ramifica`,
].join('|'), 'i');
// "Commit anyway", "skip the tests", "without running the tests": the test gate (lib/testgate.js) lets the commit
// or PR through. "Don't skip the tests" is the opposite, so a negation before "skip" never counts.
const SHIP = String.raw`\b(?:commit|push|merge|ship|pull request|pr)\b[^.!?\n]{0,40}`; // ("find the files without tests" is not it)
const ALLOW_UNTESTED = new RegExp([
  String.raw`\b(?:commit|push|merge|go ahead|proceed)\s+(?:it\s+|them\s+)?anyway\b`,
  String.raw`(?<!\bdon't\s)(?<!\bdo not\s)(?<!\bnever\s)(?<!\bnot\s)\bskip\s+(?:the\s+|all\s+)?(?:tests?|testing|test suite)\b`,
  String.raw`\bwithout\s+running\s+(?:the\s+|any\s+|all\s+)?(?:tests?|test suite)\b`,
  String.raw`(?:${SHIP}|(?:^|[.,;!?\n])\s*)\b(?:without|tanpa|sin|sans|ohne|sem)\s+(?:the\s+|any\s+|las\s+|les\s+|die\s+|os\s+)?(?:tests?|tes|pengujian|pruebas?|testes?)(?=\s*(?:$|[.,;!?\n]|please|bitte|por favor|ya))`,
  String.raw`\b(?:commit|push|merge|ship|go ahead|proceed)\b[^.!?\n]{0,30}\buntested\b`,
  String.raw`\b(?:don't|do not|no need to|never)\s+(?:run|execute)\s+(?:the\s+)?tests?\b`,
  String.raw`\btests?\s+(?:are\s+)?(?:not needed|unnecessary|optional)\b|\bno\s+tests?\s+(?:needed|required|necessary)\b`,
  String.raw`\blewati\s+(?:tes|pengujian)\b|\btetap\s+commit\b|\bcommit\s+saja\s+(?:dulu|langsung)\b|\babaikan\s+(?:tes|pengujian)\b`,
  String.raw`\b(?:omite|salta|ignora)\s+(?:las\s+|los\s+)?pruebas?\b|\bcommitea\s+de\s+todos\s+modos\b`,
  String.raw`\b(?:ignore|saute|passe)\s+les\s+tests?\b|\bcommit\s+quand\s+même\b`,
  String.raw`(?:^|\s)überspringe?\s+(?:die\s+)?Tests?\b|\btrotzdem\s+committen\b`,
  String.raw`\b(?:pule|ignore)\s+(?:os\s+)?testes?\b|\bcommit\s+mesmo\s+assim\b`,
].join('|'), 'i');
// "Open a PR to main" names where the work ends up, not where it is done.
const VIA_PR = /\b(?:pull requests?|merge requests?|PRs?|MRs?)\b/i;
const NO_BRANCH = /\bno\s+new\s+branch\b|\bwithout\s+(?:a\s+)?new\s+branch\b|\b(?:don't|do not)\s+(?:create|make|use)\s+(?:a\s+)?new\s+branch\b/i;
export function turnFlags(text) {
  const t = String(text || '');
  return { allowTests: TESTS_OK.test(t), allowRewrite: REWRITE_OK.test(t), wantsUndo: undoAsked(t), allowMain: ALLOW_MAIN.test(t) && (!VIA_PR.test(t) || NO_BRANCH.test(t)), allowUntested: ALLOW_UNTESTED.test(t), asked: t.slice(0, 300) };
}

// Short text for prompts (agent modes): one line each, the full guides are found with find_guide.
export const EDIT_RULE = '- Change existing files with surgical edits: edit_file with old_string copied exactly from read_file (without its line numbers), as small as it can be while matching one place, or start_line/end_line from your latest read. write_file is only for new files: Comedy Harness refuses to overwrite an existing file or swap most of it in one edit unless the user asked for a rewrite.';
export const EDIT_RULE_LEAN = '- edit_file changes part of an existing file: copy old_string exactly from read_file (without the line numbers), just enough lines to match one place, or give start_line and end_line from your latest read_file. Never rewrite a whole existing file.';
export const TEST_RULE_LEAN = '- Never weaken tests: existing tests cannot be changed, deleted or skipped. Fix the code instead; adding new tests is fine.';
export const TEST_RULE ='- Never weaken tests to make them pass. Existing tests cannot be changed, deleted or skipped (Comedy Harness blocks it, and fake "test" scripts too); new tests are fine. Fix the code under test, never special-case test inputs or hard-code expected results, and if a test itself looks wrong, say so and ask the user.';
// The branch and test gates every model works under (lib/gitflow.js, lib/testgate.js enforce them in code).
export const GIT_RULE = '- Git: when you change files in a repository that is on its default branch, Comedy Harness makes a new branch for you and the work goes there. Before a pull request, rename it with rename_branch to match the repo\'s other branches. Run the full test suite and make it pass before any commit or pull request; Comedy Harness refuses them otherwise.';
export const GIT_RULE_LEAN = '- Git: a new branch is made for you when the repo is on its default branch. Rename it with rename_branch before a pull request. Run the full test suite before committing or opening a PR.';
