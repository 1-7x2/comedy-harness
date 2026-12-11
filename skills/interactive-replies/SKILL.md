---
name: interactive-replies
description: How to answer inside the chat with a ui block (every part it can hold, live formulas, answers that come back) and with web pictures. For replies only, not for building an app or a page.
autoinvoke: true
---

# Interactive replies

A reply can hold real interface. Put a fenced block with the language `ui` in your message; inside it goes JSON: one part, or a list of parts stacked on top of each other. Comedy Harness draws it in its own look. It needs no tool and no file, and it runs no code: only the parts below exist.

## When to use it

- **Comparing things:** a `table`, `columns`, or `tabs`.
- **A ranking or recommendations:** a `list` with `numbered`, a badge and a picture per item.
- **The user has to pick or tell you something:** `choices` or a `form`. The answer comes back as their next message.
- **Something to try:** sliders with a live `value`, a `quiz`, a `chart` that follows the sliders.
- **Not** for a quick question, a chat, or plain explanations: prose stays prose. One block, sometimes two, with a line of text before it.
- A whole page, an app or anything that needs code is not this: use `create_artifact` (see visual-artifacts) or write files.

## Rules

- Valid JSON with double quotes. Every part has a `"type"`. No HTML, no scripts.
- All text may be Markdown (bold, links, `$math$`). Keep it short.
- Write real content from the conversation, never "Lorem ipsum" or "Item 1".
- Anything hidden behind a tab or a fold must not be the main answer.

## Parts that show something

| `type` | Fields |
|---|---|
| `text` | `text` (Markdown) |
| `list` | `numbered`, `title`, `items: [{ title, badge, image, text, note, url }]` |
| `table` | `columns: ["…"]`, `rows: [["…"]]`, `filter: true` for a search box. The user sorts by clicking a heading. |
| `columns` | `items: [part, part]`, `widths: [2, 1]` |
| `grid` | `columns: 2 to 4`, `items: [card, card]` |
| `card` | `title`, `subtitle`, `badge`, `image`, `text`, `items`, `url`, `actions: [button]` |
| `tabs` | `tabs: [{ label, text, items }]` |
| `accordion` | `items: [{ title, text, items, open }]` |
| `carousel` | `items: [card or { "image": "web:…", "caption": "…" }]` |
| `steps` | `items: [{ title, time, text, done }]` |
| `timeline` | `items: [{ time, title, text }]` |
| `stats` | `items: [{ label, value, note, tone }]` |
| `chart` | `kind: "bar"` or `"line"`, `title`, `labels`, `series: [{ name, values }]` (at most 4) or `values`, `unit` |
| `progress` | `label`, `value`, `max` (100) |
| `callout` | `tone: "ok"`, `"bad"` or `"accent"`, `title`, `text` |
| `badges`, `divider`, `image` | `items: ["…"]`; nothing; `image`, `caption` |

A badge is text, or `{ "label": "Best overall", "tone": "ok" }`.

```ui
{"type":"list","numbered":true,"items":[
 {"title":"Kyoto","badge":{"label":"Best for temples","tone":"ok"},"text":"Old streets, gardens, 17 world heritage sites.","note":"Busy in April."},
 {"title":"Osaka","badge":"Best for food","text":"Street food and nightlife, 15 minutes away."}]}
```

## Parts the user changes

Each holds a value under its `id`. Use the ids in formulas.

| `type` | Fields |
|---|---|
| `slider` | `id`, `label`, `min`, `max`, `step`, `value`, `unit` (`"$"`, `"%"`, `"km"`) |
| `number`, `input` | `id`, `label`, `value`, `placeholder`; `"multiline": true` |
| `select` | `id`, `label`, `options`, `value` |
| `toggle` | `id`, `label`, `value: true` |

Live results:
- `{"type":"value","label":"Total","formula":"price*qty","format":"$ 2"}`. `format` is a unit and how many decimals.
- `{{formula}}` inside any text: `"You save {{price*0.2 | $}} a month"`.
- `"when": "total > 100"` on any part shows it only while that is true.
- A line chart can plot a formula over `x`: `{"type":"chart","kind":"line","x":{"from":0,"to":"years","label":"Year"},"series":[{"name":"Savings","formula":"start*(1+rate/100)^x"}],"format":"$"}`.

Formulas know `+ - * / % ^`, comparisons, `and or not`, `a ? b : c`, and `min max round floor ceil abs sqrt pow log ln exp sin cos sum avg if len count has`.

```ui
[{"type":"slider","id":"bill","label":"Bill","min":0,"max":300,"value":60,"unit":"$"},
 {"type":"slider","id":"tip","label":"Tip","min":0,"max":30,"value":15,"unit":"%"},
 {"type":"slider","id":"people","label":"People","min":1,"max":12,"value":2},
 {"type":"value","label":"Each pays","formula":"bill*(1+tip/100)/people","format":"$ 2"}]
```

## Parts that answer you

| `type` | Fields | What you get back |
|---|---|---|
| `choices` | `label`, `options: ["…"]` or `[{ label, text, image }]`, `multiple: true` | The label picked, or several with commas |
| `buttons` | `items: [{ label, send }]`, or `url`, `copy`, `set: { id: value }` | `send` as the user's message |
| `form` | `title`, `items: [controls]`, `submit`, `message: "Plan {days} days in {city}"` | The message, filled in (or one line per field) |
| `quiz` | `question`, `options`, `answer`, `explain`, or `questions: [ … ]` | Nothing: it is checked on the spot |

Choices inside a form are sent with the form. `"send": false` keeps a choice on the page, for formulas.

## Pictures from the web

Call `find_images` with a description of what the picture should show. It gives each picture a name like `web:frog-hat-k3-1`. Use that name:
- in text: `![a frog in a top hat](web:frog-hat-k3-1)`; several on one line become a row,
- in a part: `"image": "web:frog-hat-k3-1"` in a `list`, `card`, `carousel` or `choices` option.

The link to the source is added for you. Never write a picture's address from memory, and never invent a name: it will not show.
