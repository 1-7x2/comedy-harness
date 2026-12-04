---
name: interactive-browser
description: Access links, read documentation/web apps, fill forms, click buttons, follow navigation, and inspect screenshots like a live browser.
autoinvoke: true
---

# Interactive Browser & Link Access Skill

Comedy Harness gives you two complementary tools to work with websites, documentation links, APIs, and local web apps (`http://127.0.0.1:...` / `http://localhost:...`):

## Tools
1. **`web_fetch`**:
   - Best for quickly reading an article, documentation page, API JSON, or raw URL as clean Markdown + extracted numbered links.
2. **`web_interact`**:
   - Stateful interactive browser session supporting:
     - `action: "navigate", url: "..."` — Open a URL (keeps cookies & history; uses headless Electron BrowserWindow when running in the desktop app, or stateful HTTP/DOM parser in Node/CLI mode).
     - `action: "links"` — List numbered links `[1]`, buttons, and form inputs on the current page.
     - `action: "click", target: "1"` (link/button index, visible text, or CSS selector) — Click a link or button and navigate.
     - `action: "fill", target: "selector_or_name", value: "..."` — Type into an input/search/form field (optionally pass `submit: true`).
     - `action: "extract"` — Re-extract the current page content (or a specific CSS `selector`).
     - `action: "back"` — Navigate back in browser history.
     - `action: "screenshot"` — Capture a visual screenshot preview (available in Desktop Electron mode) and display it in the Browser auxiliary pane.

## Best Practices
- When the user pastes a link, open it with `web_fetch` or `web_interact` rather than guessing what's on the page.
- After starting a local dev server via `manage_task`, use `web_interact` (`navigate` -> `screenshot` / `extract`) to verify it renders properly!
- **Never attempt to solve CAPTCHAs** or bypass auth/paywalls. Report blocks clearly to the user.
- **Always ask before downloading** any executable, archive, or file from a link.
