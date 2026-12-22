---
name: preview-dev
description: Start, stop and visually inspect local dev servers with .comedy/launch.json, preview_server and web_interact (logs, page snapshot, screenshots, clicks, console, network, computed styles), including responsive checks at mobile, tablet and desktop sizes.
autoinvoke: true
---

# Preview dev servers

`preview_server` runs the project's dev server and keeps its log; `web_interact` drives a real browser view of it.
Use them to **see** a UI change instead of guessing from code.

## 1. Find or define the server

`preview_server` with `action: "list"` shows running servers, the launch file in use, and configurations detected from
`package.json` (`dev`, `start`, `serve`, `preview` scripts) or a static `index.html`.

If nothing fits, create `.comedy/launch.json`:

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

- `preview_server` with `action: "start"` and the configuration `name` (or none for the first one). It waits until the
  port answers and reuses a server that is already running.
- `action: "logs"` shows the server output; filter to errors when something fails. Read it after start: a
  crash, a missing dependency, or a port conflict shows up here first.
- `action: "stop"` when finished, unless the user wants to keep using it (then give them the URL).
- Port conflict from another preview server: stop that one. From something else: use `autoPort`.

## 3. Look at the page

| Need | `web_interact` action |
|---|---|
| Page structure, text, roles, clickable elements | `snapshot` (cheaper than a screenshot; use it first) |
| What it looks like | `screenshot` |
| Click a button or link | `click` (`ref` from the snapshot) |
| Type into an input | `fill` |
| Computed styles, box size, attributes of one element | `inspect` with a CSS `selector` |
| Read app state or run a quick check in the page | `evaluate` (read-only checks; do not mutate data) |
| Runtime errors and warnings | `console` |
| Failed requests, status codes, payloads | `network` |

## 4. Responsive check

Run the same pass at each size with `resize` and a `preset`: **mobile 375×812**, **tablet 768×1024**,
**desktop 1280×800** (`reset` puts it back). At each size take a `screenshot` and look for:
- horizontal scrolling (`evaluate` `document.documentElement.scrollWidth > innerWidth`);
- text cut off or overlapping, buttons pushed off screen, images overflowing;
- navigation that should collapse into a menu (and the menu opens with `click`);
- tap targets smaller than about 44px (`inspect` the element's size).

## 5. Debugging styles

When something looks wrong, `inspect` the element and read the **computed** values (`display`,
`width`, `overflow`, `position`, `z-index`, `font-size`, colors), then find the rule in the source with
`search_files`. Fix the CSS, reload, and inspect again to confirm the computed value changed.

## Report

Name the server and URL, the sizes checked, what you saw (with screenshots when visual), and any console or
network errors. Say plainly what you could not check.
