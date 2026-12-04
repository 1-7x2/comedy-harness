---
name: goal-mode
description: /goal mode methodology — break down big objectives into verifiable tasks and keep iterating and verifying until everything passes.
autoinvoke: false
---

# Goal Mode (`/goal`) Playbook

When operating in **Goal Mode** (`/goal`):
1. **Plan & Track**: Immediately call `todo_write` to break the user's objective into clear, concrete, verifiable milestones.
2. **Evidence-First**: Use `batch_tools` or `search_files` / `read_file` to inspect existing code before making assumptions.
3. **Iterate Until Verified**:
   - After every set of edits, run real checks (`run_command` syntax checks, unit tests, lint, build, or `web_interact` on localhost) to verify behavior.
   - Update `todo_write` after completing milestones.
   - If a test or check fails, diagnose and fix the root cause before moving on.
4. **Structured Report (`create_artifact`)**: For substantial work, create a clear summary artifact of changes made, verification commands run, and observed results.
5. **Respect Boundaries**: Never guess unverified results, and ALWAYS ask confirmation via `ask_user` before downloading anything or running destructive operations.
