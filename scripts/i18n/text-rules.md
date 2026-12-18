# Text rules

How every text a person sees in Comedy Harness is written, in all ten languages. `node scripts/i18n/style.mjs` checks
them and says how to write what doesn't fit; `scripts/checks/text-style.test.mjs` runs it with the other checks.

## 1. Is it a label, or does it talk?

| | Label | Talk |
|---|---|---|
| **What it is** | It names something, or you click it | It tells you or explains something |
| **Examples** | features, modes, tabs, titles, buttons, menu items, field names, options, badges, states | taglines, descriptions, questions, messages, errors, hints, tick boxes, command descriptions, "Loading…" |
| **Capitals** | Every word: **Title Case** | Only the first word: **sentence case** |
| **Looks like** | `Don’t Ask`, `Extensions & Sidecars`, `Add Folder`, `Not Installed` | `What’s the plan, boss?`, `No chats yet`, `Couldn’t open the chat` |

Not sure? Ask: "would I click this, or is it the name of something?" Yes: label. No: it talks.

- **Longer than six words:** it explains, so it talks.
- **A tick box** says what it does, so it talks ("Suggest my next message"). One that only has a feature's name is a label
  ("Download Guard").
- **What you say to the AI** (starters, quick answers) talks: "Tour this project", "Yes, save it".
- **A message stays a message** when it is shown big: "This page didn’t open".

## 2. Title Case

- The first and the last word always get a capital.
- Small words in the middle stay small: a, an, the, and, or, but, nor, of, in, on, at, to, for, by, from, with, into, as,
  vs, via, per. "Pin to the Top", "Ask AI to Fix".
- The small word of a verb gets its capital: "Sign In to GitHub", "Turn On", "Set Up Again".
- Both halves of a word with a hyphen: "Auto-Read", "Built-In", "Sign-In".
- What is in brackets explains, so it stays small: "Project Name (optional)", "Auto-Read (recommended)".

## 3. Names keep their own letters

- REA, MCP, GitHub, Obsidian, Ollama, CodeGraph, RTK, VS Code. Never "rea" where a person reads it.
- What is typed stays as it is typed: `rea_*`, `/note`, `gh`, `npm`, `winget`, `.mcp.json`, `models.dev`, `ntfy`, `ctx`.
- Another program's button is written the way that program writes it: Obsidian's "Create new vault", the print window's
  "Save as PDF".
- A sentence that names a button, page or mode writes it as on the button: "Settings → Models & Keys", "Switch to Plan Mode".

## 4. Small grey details

Counts and details in a line of pieces stay small, because they are part of a sentence: `3 models · signed in`, `saved by
you`. The same word by itself on a badge is a label: `Signed In`. In the code, `Tl('running')` (`tl` in `public/i18n.js`)
turns such a word into its label in every language.

## 5. Full stops

- Labels, headings and short notes have none: "No chats yet", "Thread resolved", "Couldn’t sign in".
- Full sentences do: "It didn’t answer.", "Obsidian is installed now."

## 6. One word for one thing

| Write | Not |
|---|---|
| chat | conversation |
| color, gray | colour, grey |
| couldn’t, didn’t, can’t, isn’t | could not, did not, cannot, is not |
| ’ “ ” | ' " (only in code and commands) |
| … | ... |
| OK | Okay, Ok |

Each language has one word for "chat" too: `chat` (es), `Chat` (de), `obrolan` (id), `discussion` (fr), `conversa` (pt), `чат` (ru),
`チャット` (ja), `채팅` (ko), `聊天` (zh-CN).

## 7. Short times and sizes

- **No space** between a number and a short time, in every language: `1mo`, `1mgg`, `5mnt`, `1.2s`, `840ms`, `3m 5s`, `3日`.
- Sizes keep their space: `10 MB`.
- In the code: `shortTime` and `spanText` in `public/i18n.js`. Don't build one by hand.

## 8. The other languages

- A label is Title Case where the English is, with that language's own small words: "Tambahkan ke Obrolan", "Ajouter à la
  Discussion", "In Obsidian Öffnen". Chinese, Japanese and Korean have no capitals.
- A full stop goes where the English has one.

## Adding a text

1. Write it by these rules, then add it to `en.txt` and the nine other languages (see the top of `en.txt`).
2. Run `node scripts/i18n/build.mjs` and `node scripts/i18n/style.mjs`.
3. If `style.mjs` takes a short text for a label and it talks, add its number to a `talk` line in `kinds.tsv`.

`public/textcase.js` writes Title Case in every language; the app and the check use the same function. Text only the AI
models read (prompts, tool descriptions, tool results) has no rules here. The guides in `docs/` and the README write a button's name
as on the button; their own headings use sentence case. `style.mjs` checks the
button names there too.
