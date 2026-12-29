// "12 passing, 1 failing, 0 pending" (2026-12-09): the checks summary, for test runs on this PC and for a pull
// request's CI checks. Shared by the page (the tool card under a test run, the end-of-job report, the PR pill and the
// Git tab), the CLI and the server (github_checks' answer). No browser or Node APIs here.
//
// testCounts reads what the common test runners print at the end: node --test (TAP and spec), mocha, jest, vitest,
// pytest, go test, cargo test, dotnet test, PHPUnit, RSpec, Deno and Bun. Skipped, to-do and ignored tests count as
// pending, like GitHub's checks.

const num = (s) => Number(String(s).replace(/[,_\s]/g, '')) || 0;
// The last match of each pattern (a watcher prints several runs: the newest counts).
const last = (text, re) => { let m = null; for (const x of text.matchAll(re)) m = x; return m; };
const clean = (t) => String(t || '').replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '');

export function testCounts(output) {
  const t = clean(output);
  if (!t.trim()) return null;
  const out = (passed, failed, pending, runner) => ({ passed, failed, pending, total: passed + failed + pending, runner });
  let m;
  // node --test: "# pass 12" / "ℹ pass 12" (TAP or spec reporter)
  if ((m = last(t, /^(?:#|ℹ)\s+pass\s+(\d+)\s*$/gm))) {
    const g = (k) => num(last(t, new RegExp(`^(?:#|ℹ)\\s+${k}\\s+(\\d+)\\s*$`, 'gm'))?.[1] || 0);
    return out(num(m[1]), g('fail') + g('cancelled'), g('skipped') + g('todo'), 'node');
  }
  // jest: "Tests:       1 failed, 2 skipped, 12 passed, 15 total"
  if ((m = last(t, /^Tests:\s+(.+?),?\s+(\d+) total\s*$/gm))) {
    const part = (k) => num(new RegExp(`(\\d+) ${k}`).exec(m[1])?.[1] || 0);
    return out(part('passed'), part('failed'), part('skipped') + part('todo') + part('pending'), 'jest');
  }
  // vitest: "Tests  1 failed | 12 passed | 2 skipped (15)"
  if ((m = last(t, /^\s*Tests\s+((?:\d+ (?:failed|passed|skipped|todo)(?: \| )?)+)\s*\(\d+\)/gm))) {
    const part = (k) => num(new RegExp(`(\\d+) ${k}`).exec(m[1])?.[1] || 0);
    return out(part('passed'), part('failed'), part('skipped') + part('todo'), 'vitest');
  }
  // mocha: "12 passing (30ms)", "1 failing", "2 pending"
  if ((m = last(t, /^\s*(\d+) passing\b/gm))) {
    return out(num(m[1]), num(last(t, /^\s*(\d+) failing\b/gm)?.[1] || 0), num(last(t, /^\s*(\d+) pending\b/gm)?.[1] || 0), 'mocha');
  }
  // pytest: "==== 1 failed, 12 passed, 2 skipped, 1 xfailed in 0.52s ===="
  if ((m = last(t, /^=+ ((?:\d+ \w+(?:, )?)+) in [\d.]+s(?: \([^)]*\))? =+\s*$/gm))) {
    const part = (k) => num(new RegExp(`(\\d+) ${k}\\b`).exec(m[1])?.[1] || 0);
    return out(part('passed') + part('xpassed'), part('failed') + part('errors?'), part('skipped') + part('xfailed') + part('deselected'), 'pytest');
  }
  // cargo test: "test result: ok. 12 passed; 1 failed; 2 ignored; …" (one line per crate: summed)
  const cargo = [...t.matchAll(/^test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored/gm)];
  if (cargo.length) return out(cargo.reduce((n, x) => n + num(x[1]), 0), cargo.reduce((n, x) => n + num(x[2]), 0), cargo.reduce((n, x) => n + num(x[3]), 0), 'cargo');
  // dotnet test: "Passed!  - Failed:     0, Passed:    12, Skipped:     1, Total:    13"
  if ((m = last(t, /Failed:\s*(\d+),\s*Passed:\s*(\d+),\s*Skipped:\s*(\d+),\s*Total:\s*(\d+)/g))) return out(num(m[2]), num(m[1]), num(m[3]), 'dotnet');
  // PHPUnit: "OK (12 tests, 30 assertions)" or "Tests: 12, Assertions: 30, Failures: 1, Errors: 0, Skipped: 2."
  if ((m = last(t, /^OK \((\d+) tests?,/gm))) return out(num(m[1]), 0, 0, 'phpunit');
  if ((m = last(t, /^Tests: (\d+), Assertions: \d+(.*)$/gm))) {
    const part = (k) => num(new RegExp(`${k}: (\\d+)`).exec(m[2])?.[1] || 0);
    const failed = part('Failures') + part('Errors'); const pending = part('Skipped') + part('Incomplete');
    return out(Math.max(0, num(m[1]) - failed - pending), failed, pending, 'phpunit');
  }
  // RSpec: "12 examples, 1 failure, 2 pending"
  if ((m = last(t, /^(\d+) examples?, (\d+) failures?(?:, (\d+) pending)?/gm))) return out(Math.max(0, num(m[1]) - num(m[2]) - num(m[3] || 0)), num(m[2]), num(m[3] || 0), 'rspec');
  // Deno: "ok | 12 passed | 1 failed | 2 ignored" / "FAILED | 12 passed | 1 failed"
  if ((m = last(t, /^(?:ok|FAILED) \| (\d+) passed(?: \(\d+ steps?\))? \| (\d+) failed(?: \| (\d+) ignored)?/gm))) return out(num(m[1]), num(m[2]), num(m[3] || 0), 'deno');
  // Bun: " 12 pass", " 1 fail", " 2 skip"
  if ((m = last(t, /^\s*(\d+) pass\s*$/gm)) && /^\s*\d+ fail\s*$/m.test(t)) return out(num(m[1]), num(last(t, /^\s*(\d+) fail\s*$/gm)?.[1] || 0), num(last(t, /^\s*(\d+) skip\s*$/gm)?.[1] || 0), 'bun');
  // go test -v: "--- PASS: TestX", "--- FAIL: TestY", "--- SKIP: TestZ"
  const go = (k) => (t.match(new RegExp(`^\\s*--- ${k}: `, 'gm')) || []).length;
  if (go('PASS') + go('FAIL') + go('SKIP')) return out(go('PASS'), go('FAIL'), go('SKIP'), 'go');
  return null;
}

// A pull request's checks (GitHub's states and conclusions): { passed, failed, pending, total }.
const FAIL = new Set(['failure', 'error', 'cancelled', 'timed_out', 'action_required', 'startup_failure', 'stale']);
const PASS = new Set(['success', 'completed', 'neutral', 'skipped']);
export function prCheckCounts(checks) {
  let passed = 0; let failed = 0; let pending = 0;
  for (const c of checks || []) {
    const rawState = String(c?.state || '').toLowerCase();
    const st = String((rawState && rawState !== 'completed' ? rawState : '') || c?.conclusion || rawState || c?.status || '').toLowerCase();
    if (FAIL.has(st)) failed++; else if (PASS.has(st)) passed++; else pending++;
  }
  return { passed, failed, pending, total: passed + failed + pending };
}
// "12 passing, 1 failing, 0 pending" (English: for the models, the report and the CLI; the page builds its own
// translated pieces from the same numbers).
export const checksLine = (c) => (c ? `${c.passed} passing, ${c.failed} failing, ${c.pending} pending` : '');
