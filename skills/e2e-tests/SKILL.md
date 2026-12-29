---
name: e2e-tests
description: Write and run end-to-end tests of a web app in plain words (.comedy/tests/<name>.test.md specs run by run_e2e in a headless browser fenced to localhost), and fix what fails.
autoinvoke: true
---

# End-to-end tests

An end-to-end test opens the app in a real browser and does what a user does. In Comedy Harness a test is a
Markdown file of plain steps; `run_e2e` runs it in a headless Chrome or Edge with a throwaway profile. The page may
only reach local addresses (localhost, 127.0.0.1); anything else is refused and listed as "blocked".

## 1. Start the app

The tests talk to a running app. Start its dev server with `manage_task` (for example `npm run dev`), read the
address it prints, and wait until it answers. Never point a test at a live production site.

## 2. Write a spec

Save it as `.comedy/tests/<name>.test.md`:

```markdown
# Sign up
base: http://localhost:5173

## New user can sign up
- open /signup
- type "Ada Lovelace" into "Full name"
- type "ada@example.com" into "Email"
- select "Engineer" in "Role"
- check "I agree to the terms"
- click "Create account"
- see "Welcome, Ada"
- url contains /dashboard

## Empty form shows an error
- open /signup
- click "Create account"
- see "Email is required"
- not see "Welcome"
```

Header lines (before the steps): `base:` where relative addresses go; `allow: fonts.googleapis.com, api.example.test`
hosts besides localhost the page may reach; `viewport: 390x844` for a phone-sized window. `#` is the file's title;
each `##` starts a separate test with its own fresh browser (no shared cookies).

Steps (one per line, starting with `-`, `*` or `1.`):

| Step | What it does |
|---|---|
| `open /path` or `open http://…` | Load a page and wait for it |
| `click "Text"` | Click the button, link, tab or label whose visible text (or aria-label) is "Text" |
| `type "words" into "Field"` | Field by its label, placeholder, aria-label or name; replaces what is there |
| `fill Field with "words"` | The same |
| `select "Option" in "List"` | A `<select>` by its label |
| `check "Label"` / `uncheck "Label"` | A checkbox or radio by its label |
| `press Enter` | Also Tab, Escape, Backspace, ArrowDown, a single letter… |
| `see "text"` | Waits up to 5 s for the text on the page (case and spacing ignored) |
| `wait for "text"` | The same, up to 15 s (slow loads) |
| `not see "text"` | The text is not on the page now |
| `url contains /home`, `title is Home` | The address or title |
| `wait 500` / `wait 2 s` | A pause (prefer `see`/`wait for`) |
| `screenshot` / `screenshot after login` | Saves a picture in .comedy/tests/results |
| `js <expression>` | A JavaScript expression in the page that must be true |

Anything else in a step fails with "I do not understand this step". For an element without good text use a CSS
selector with `css:`, like `click "css:#save"` or `type "5" into "css:input[name=qty]"`.

## 3. Run and fix

Run all specs with `run_e2e`, or one with `spec: "sign-up"`. Each failed test gives the line, the reason and a
screenshot (a model that can see images gets the first one). Fix the app (or the spec, when the spec was wrong),
then run again until they pass. Report honestly: which tests ran, which passed, which failed and why. Blocked
requests and page errors in the report are worth a look even when the tests pass.

The user can run the same specs in a terminal with `comedy test` (or `comedy test sign-up --base http://localhost:3000`).
