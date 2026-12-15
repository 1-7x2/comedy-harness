---
name: surgical-edits
description: How to change existing code precisely with edit_file, multi_edit and apply_patch (copying old_string, line ranges, fixing a failed edit, refactors across files) without rewriting whole files.
autoinvoke: true
---

# Surgical edits

Change only what the task needs. Every line you did not mean to touch stays exactly as it was: its spacing, its
quotes, its comments. Comedy Harness checks this: `write_file` refuses to overwrite an existing file, and an edit
that replaces most of a sizeable file is refused as a rewrite (unless the user asked for one, or this chat made the
file).

## The loop

1. **Find** the place: `search_files` for a name or a string, then `read_file` with `offset` and `limit` around it.
2. **Copy** `old_string` from the read output exactly, without the line numbers on the left. Take the lines you
   change plus one or two around them, just enough to match one place.
3. **Write** `new_string` as those same lines with your change in them. Every line you leave out of `new_string`
   is deleted.
4. **Check** the result: `edit_file` shows the changed lines with their numbers. If something looks off, fix it with
   one more small edit, not a rewrite.

## Choosing the tool

| Change | Tool |
|---|---|
| A few lines in one place | `edit_file` with `old_string` / `new_string` |
| The same lines you just read, by number | `edit_file` with `start_line`, `end_line`, `new_string` |
| Several places in one file | `multi_edit` (one entry per place; if any does not fit, nothing changes) |
| Several files, or moving / deleting a file | `apply_patch` (all checked before anything is written) |
| Renaming everywhere in a file | `edit_file` with `replace_all: true` |
| A brand new file | `write_file` |

`multi_edit` and `apply_patch` load when you call them by name (or with `find_tool`).

## When an edit fails

- **"not found"**: the error shows the closest lines and the first line that differs. Copy those lines exactly, or
  use `start_line`/`end_line` with the numbers it gives.
- **"matches N places (lines a, b)"**: add a line above or below that is different at each place, or use
  `start_line`/`end_line`, or `replace_all` if every place should change.
- **"changed since you read it"**: something else changed the file. Read it again and redo the edit.
- **"would replace 85% of the file"**: split the change into several small edits, one per part.
- Never retry the exact same failing call: change `old_string`, or read the file first.

## Line ranges

`start_line`/`end_line` need a `read_file` of the file as it is now (Comedy Harness refuses stale numbers). After an
edit that adds or removes lines, the numbers below it move: read again before the next line-range edit, or use
`old_string`.

## Patches

```
*** Begin Patch
*** Update File: src/app.js
@@ function start
 function start() {
-  run(1);
+  run(2);
 }
*** Add File: src/new.js
+export const x = 1;
*** Delete File: src/old.js
*** End Patch
```

Lines starting with a space are context (unchanged), `-` removes, `+` adds. `@@ some line` says where to look.
Context lines must copy the file. A patch that does not fit changes nothing.

## Undoing your work

When the user says to undo or revert your changes, call `undo_changes` instead of retyping the old text by hand.
It puts the files back from the same per-turn copies `/rewind` uses (and what commands changed, when workspace
snapshots are on), leaves alone any file someone changed since, and can bring the changes back with `redo`. Never use
`git checkout`, `git reset` or `git stash` for this: the tool only reads Git, and names commits made since the turn
started.

## Style

- Keep the file's own style: indentation (tabs or spaces), quotes, semicolons, naming, line endings.
- Do not reformat, reorder imports or rename things the task does not ask for.
- Do not leave commented-out old code behind; delete it.
- After a change that others depend on, search for its uses and update them too.
