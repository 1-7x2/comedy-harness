---
name: init-project
description: Study a repository (layout, manifests, build/test/run commands, conventions, entry points) and create or update a short COMEDY.md (or the CLAUDE.md / AGENTS.md it already has) so later agent runs know how to build, test and find their way.
autoinvoke: true
---

# Init project

Write the one page a new teammate (or the next agent run) needs on day one. Comedy Harness puts the project's
`COMEDY.md`, `AGENTS.md` or `CLAUDE.md` into every prompt, so every line costs tokens on every turn: keep it
**short, specific and true**.

## 1. Which file

- `list_dir` the root. If `COMEDY.md`, `AGENTS.md` or `CLAUDE.md` already exists, **update that one** with
  `edit_file` (`write_file` will not overwrite it). Do not create a second file that repeats it.
- Otherwise create `COMEDY.md`. If the team also uses other agents, a one-line `CLAUDE.md` or `AGENTS.md`
  containing `@COMEDY.md` shares it without copying.

## 2. Gather facts (read, do not guess)

1. `list_dir` with `depth: 2` for the layout. Skip `node_modules`, `dist`, `build`, `.venv`, `target`.
2. Manifests: `package.json` (scripts, `type`, engines, workspaces), `pyproject.toml`, `requirements*.txt`,
   `Cargo.toml`, `go.mod`, `pom.xml`/`build.gradle`, `*.csproj`, `Makefile`, `Dockerfile`, `docker-compose.yml`.
3. `README.md` and `CONTRIBUTING.md` for setup steps and rules already written down.
4. CI config (`.github/workflows/*.yml`): the exact commands CI runs are the real build/test/lint commands.
5. Lint/format config (`.eslintrc*`, `.prettierrc`, `ruff.toml`, `.editorconfig`, `tsconfig.json`) for style.
6. Entry points: `main`/`bin` in the manifest, `server.js`, `src/index.*`, `app.py`, `main.go`, `cmd/`.
7. Tests: where they live, the framework, how to run **one** test file.
8. `git log --oneline -15` for the commit message style.

Run the test command once (`run_command`) to confirm it works and note how long it takes. If it fails, write
that down honestly rather than presenting it as working.

## 3. Write it

Use this shape. Drop any section with nothing project-specific to say.

```markdown
# <Project name>

<One sentence: what it is and who uses it.>

## Commands
- Install: `npm install`
- Dev: `npm run dev` (http://localhost:5173)
- Test all: `npm test` · one file: `node --test scripts/checks/x.test.mjs`
- Lint / types: `npm run lint`

## Layout
- `server.js` — HTTP API and tool handlers
- `lib/` — one module per feature; `public/` — browser UI (no build step)

## Conventions
- ES modules, 2-space indent, semicolons, single quotes
- New features need a check in `scripts/checks/`

## Gotchas
- Windows paths: always `path.join`, never string concatenation
```

## 4. Rules

- Only facts you verified in files or command output. No generic advice ("write clean code", "add tests").
- Exact commands in backticks, copy-pasteable. Mention the OS if a command differs on Windows.
- Aim for 20-60 lines. Link to docs (`see docs/deploy.md`) instead of copying them.
- Keep what the user already wrote; add or correct, do not reword their rules.
- Never put secrets, tokens, personal paths or internal URLs in it.

## 5. Report

Say which file you created or updated, the commands you verified (and any that failed), and anything you were
unsure about so the user can fill it in.
