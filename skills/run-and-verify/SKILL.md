---
name: run-and-verify
description: Run an app or server you built and check it really works (start it, read its address, open the page, test the API, stop it), instead of saying "done" untested.
autoinvoke: true
---

# Run and verify

A job that makes or changes an app is not done until you have run it and seen it work.

## Scripts and command-line programs

1. `run_command` with the normal command (`node index.js`, `npm test`, `python main.py`).
2. Read the output and the `[exit code]`. Exit code 0 and the expected output = it works. Anything else: read the error, fix the code, run it again.
3. A program that waits for typed input: give it input in the command (`echo 5 | node calc.js`), or start it in the background (below) and use `manage_task` with `send_input`.

## A plain web page (HTML, CSS, JavaScript)

It needs no server and nothing to install: Comedy Harness serves the working folder itself, read only, at the preview address in your instructions (`http://127.0.0.1:…/…/`). Open `…/index.html` with `web_interact` (it shows the page and can take a screenshot) or `web_fetch`. Do not start `npx http-server`, `npx serve`, `live-server` or `python -m http.server` for this: they download a package, and Comedy Harness answers them with the preview address anyway.

## Servers, web apps and anything that keeps running

`run_command` does not hang on these. Once the program prints its address (or is still running after about 10 seconds), it is **moved to the background** and the result tells you:
- the **task id** (shown in the Terms tab), and
- the **address** it printed, like `http://localhost:3000`.

Then:
1. Open the address with `web_fetch` (a page or an API route such as `/api/health`). Check the content is what you built: the title, the main text, the JSON fields.
2. For pages with buttons or forms, use `web_interact` to click and type, then check the result.
3. If it fails: `manage_task {"action": "status", "task_id": "…"}` shows the server's log. Fix the code, stop the old one (`manage_task {"action": "kill", "task_id": "…"}`), and start it again.
4. **"Port already in use" (EADDRINUSE)**: an earlier run is still going. `manage_task {"action": "list"}`, kill the old task, then start again. Or use another port.
5. When you are done, leave it running only if the user wants to use it now, and tell them the address. Otherwise stop it.

## Report

Say what you ran and what you saw ("Started the server on http://localhost:3000, the page shows the timer and the Start button works"). If something could not be checked, say so plainly. Never say it works without having run it.
