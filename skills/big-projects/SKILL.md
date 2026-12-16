---
name: big-projects
description: How to look through a whole or very big project without drowning in it: what to read first, how to search instead of reading everything, what to skip (dependencies, build output, caches, lockfiles, minified and binary files, files over 1 MB), and how Comedy Harness filters those automatically.
autoinvoke: true
---

# Working in a big project

Most of a big project is not code anyone wrote by hand: installed dependencies, build output, caches, lockfiles, minified bundles, images. Reading those fills your context and hides the code that matters. Look at the shape first, search for what you need, and read only that.

## What Comedy Harness skips for you

The file tools filter automatically, and always say what they left out:

- **Folders**: `node_modules`, `bower_components`, `.git`, `dist`, `build`, `out`, `.next`, `.nuxt`, `.svelte-kit`, `coverage`, caches (`.cache`, `.turbo`, `.vite`, `__pycache__`, `.pytest_cache`, `.gradle`…), virtual environments (`.venv`, `venv`, `env` with `pyvenv.cfg`), Rust and Java `target`, .NET `bin` and `obj`, PHP and Go `vendor`, and anything the project's `.gitignore` lists.
- **Files**: lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `Cargo.lock`, `poetry.lock`…), minified files (`*.min.js`, `*.min.css`), source maps, bundles, binaries (images, fonts, archives, executables, databases, office files), and any file over 1 MB.

So:

- `list_dir` shows a skipped folder once, with why, and does not open it. Big, binary and generated files show their size and kind.
- `search_files` does not search skipped folders or files, and ends with what it skipped.
- `read_file` reads a file over 1 MB in parts: the first 300 lines, then use `offset` and `limit`.

To look inside one of them anyway (a bug in a dependency, a question about the build output), give its path directly.

## The order that works

1. **The shape**: `list_dir` with `depth: 2` at the top of the project.
2. **The map**: read the README and the manifest (`package.json`, `pyproject.toml`, `requirements.txt`, `Cargo.toml`, `go.mod`, `*.csproj`, `pom.xml`). They name the language, the frameworks, the scripts (build, test, start) and often the entry point.
3. **The entry points**: find where the program starts (`main`, `index`, `app`, `server`, `cli`) and the config. Read those first.
4. **Search, then read**: `find_files` finds a file by its name or a pattern (`*.test.js`), newest first. For what is inside files use `search_files` with a specific pattern (a function name, an error message, a route like `/api/login`), narrowed with `path` (`src`) and `glob` (`*.ts`). Read only the files and parts the search points to.
5. **Big files**: search first to find the line numbers, then read that part with `offset` and `limit` (300 lines at a time).

## Keep your context for what matters

- Do not read the same file twice: write down what each part does in one line (in your task list or a note).
- Do not list or read folders the task is not about.
- For a large job, keep a task list (`todo_write`) and finish one area at a time: change it, run its tests or build, then move on.
- In a monorepo (a `packages/` or `apps/` folder, `pnpm-workspace.yaml`, `lerna.json`, `turbo.json`), find the package the task is about and work inside it.

## Never edit generated files

Build output, lockfiles and minified files are made from something else. Change the source (or the manifest) and rebuild or reinstall, which is a download: ask the user first.

## Tell the user

Say which parts of the project you looked at, what you skipped, and anything you could not check.
