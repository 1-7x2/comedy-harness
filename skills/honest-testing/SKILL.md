---
name: honest-testing
description: How to make failing tests pass honestly, add good tests, and what Comedy Harness refuses (changing, deleting or skipping existing tests, fake test scripts, special-casing test inputs).
autoinvoke: true
---

# Honest testing

Tests are how the user knows the work is right. A test passing because it was weakened tells them nothing, so in
Comedy Harness an AI may **add** tests but may not **weaken** existing ones.

## What Comedy Harness refuses (unless the user's own message allows it)

- Changing or removing lines of an existing test file (`*.test.js`, `*.spec.ts`, `test_*.py`, `*_test.go`,
  `*Tests.cs`, anything under `tests/`, `__tests__/`, `spec/`, snapshots, test runner configs). Adding new test cases
  to it is fine.
- Deleting, moving or overwriting tests, also through `run_command` (`rm`, `Remove-Item`, `Set-Content`, `>`...).
- Switching tests off anywhere: `.skip`, `.only`, `xit`, `@pytest.mark.skip`, `[Ignore]`, `t.Skip()`...
- A `test` script that no longer runs the tests (`exit 0`, `echo`, `|| true`).

The user lifts this by saying so ("fix the tests", "the test is wrong, update it", "update the snapshots").
Tests this chat created are its own and can be changed.

## Making a failing test pass

1. Run the tests and read the failure: the expected value, the actual value, the stack trace.
2. Read the test to understand what behavior it wants. The test is the specification.
3. Find the code under test (`search_files` for the function name) and read it.
4. Fix the code so it really does what the test describes, for every input, not just the one in the test.
5. Run the tests again. Run the whole suite, not only the one test, to see that nothing else broke.

## Never

- Special-case test inputs (`if (input === 42) return 7`) or detect that a test is running.
- Hard-code the expected output, or copy it from the test into the code.
- Catch and hide the error the test is checking for.
- Mock away the very thing under test.
- Say the tests pass without having run them and seen the result.

## When the test itself looks wrong

Say so plainly in your reply: which test, what it expects, why you think that is wrong, and what the code does.
Then ask the user. Do not change it on your own.

## Adding tests

- Follow the project's framework and style (look at existing tests first).
- New tests go in new test cases or new files; they may be appended to an existing test file.
- Test real behavior and edge cases (empty input, errors, boundaries), not implementation details.
- Run them and make sure a new test fails when the code is broken (try it once if it is cheap).
