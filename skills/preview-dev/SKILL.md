---
name: preview-dev
description: Start, stop and visually inspect local dev servers with .comedy/launch.json (or .claude/launch.json) and the preview_* tools (logs, DOM snapshot, screenshots, clicks, console, network, computed styles), including responsive checks at mobile, tablet and desktop sizes.
autoinvoke: true
---

# Preview dev servers

The `preview_*` tools run the project's dev server, keep its log, and drive a real browser view of it. Use them
to **see** a UI change instead of guessing from code.

## 1. Find or define the server

`preview_list` shows running servers, the launch file in use, and configurations detected from `package.json`
(`dev`, `start`, `serve`, `preview` scripts) or a static `index.html`.

If nothing fits, create `.comedy/launch.json` (`.claude/launch.json` is also read):

```json
{
  "version": "0.0.1",
  "configurations": [
    { "name": "web", "runtimeExecutable": "npm.cmd", "runtimeArgs": ["run", "dev", "--", "--port", "${port}"],
      "port": 5173, "autoPort": true, "cwd": "frontend", "env": { "NODE_ENV": "development" } }
  ]
}
```

- `name` and `runtimeExecutable` are required. On Windows use `npm.cmd` / `npx.cmd`; elsewhere `npm`.
- `${port}` in `runtimeArgs` is replaced with the chosen port, and `PORT` is set in the environment.
- `autoPort: true` picks a free port when the given one is busy. `cwd` is relative to the project.

## 2. Start, watch, stop

- `preview_start` with the configuration `name` (or none for the first one). It waits until the port answers
  and reuses a server that is already running.
- `preview_logs` shows the server output; filter to errors when something fails. Read it after start: a
  crash, a missing dependency, or a port conflict shows up here first.
- `preview_stop` when finished, unless the user wants to keep using it (then give them the URL).
- Port conflict from another preview server: stop that one. From something else: use `autoPort`.

## 3. Look at the page

| Need | Tool |
|---|---|
| Page structure, text, roles, clickable elements | `preview_snapshot` (cheaper than a screenshot; use it first) |
| What it looks like | `preview_screenshot` |
| Click a button or link | `preview_click` (target from the snapshot) |
| Type into an input | `preview_fill` |
| Computed styles, box size, attributes of one element | `preview_inspect` with a CSS selector |
| Read app state or run a quick check in the page | `preview_eval` (read-only checks; do not mutate data) |
| Runtime errors and warnings | `preview_console_logs` |
| Failed requests, status codes, payloads | `preview_network` |

## 4. Responsive check

Run the same pass at each size with `preview_resize`: **mobile 375×812**, **tablet 768×1024**,
**desktop 1280×800**. At each size take a `preview_screenshot` and look for:
- horizontal scrolling (`preview_eval` `document.documentElement.scrollWidth > innerWidth`);
- text cut off or overlapping, buttons pushed off screen, images overflowing;
- navigation that should collapse into a menu (and the menu opens with `preview_click`);
- tap targets smaller than about 44px (`preview_inspect` the element's size).

## 5. Debugging styles

When something looks wrong, `preview_inspect` the element and read the **computed** values (`display`,
`width`, `overflow`, `position`, `z-index`, `font-size`, colors), then find the rule in the source with
`search_files`. Fix the CSS, reload, and inspect again to confirm the computed value changed.

## Report

Name the server and URL, the sizes checked, what you saw (with screenshots when visual), and any console or
network errors. Say plainly what you could not check.
