---
name: visual-artifacts
description: Show something visually with create_artifact: an interactive HTML page (charts, calculators, small tools, explainers) or a Mermaid diagram, styled to match Comedy Harness.
autoinvoke: true
---

# Visual artifacts

When a picture explains better than text (a flow, an architecture, data, a tool to try), make an artifact. It opens in the **Artifacts** pane next to the chat, or, with `placement: "inline"`, right inside the chat.

## Pick the kind

| Need | `type` | Content |
|---|---|---|
| Flowchart, sequence, states, timeline, mind map | `mermaid` | Mermaid source only, no code fence |
| Chart, calculator, interactive explainer, small tool | `html` | One complete, self-contained HTML file |
| Long report, plan or reference | `markdown` | Markdown |

## HTML rules

- **One file, nothing external.** Inline `<style>` and `<script>`. No CDNs, web fonts or remote images: they may be blocked or offline. Draw charts with inline SVG or `<canvas>`.
- **Match the app.** Dark background `#1f1f1f`, panels `#262626`, text `#ececec`, muted text `#9a9a9a`, accent `#ed2553` (pink-red). No blue, no purple, no emoji. Font: `"Segoe UI", system-ui, sans-serif`, at least 12px.
- **Make it work.** Real data from the conversation, working buttons, sensible defaults. Labels on every axis and control.
- **Fit the pane.** It is a narrow side panel: design for about 420 to 700 px wide, let content flow vertically.

Skeleton:
```html
<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0; padding: 16px; background: #1f1f1f; color: #ececec; font: 14px/1.5 "Segoe UI", system-ui, sans-serif; }
.card { background: #262626; border: 1px solid #333; border-radius: 12px; padding: 16px; }
button { background: #ed2553; color: #fff; border: 0; border-radius: 8px; padding: 6px 12px; cursor: pointer; }
</style></head><body><div class="card">…</div><script>/* … */</script></body></html>
```

## Placement: inline or pane

- **`placement: "inline"`** puts the artifact right in the chat, under your reply. Use it for something small the user looks at or plays with once while reading: a slider that shows a formula, a unit converter, a small chart, a short diagram, a 3-question quiz.
  - Only `html`, `chart`, `table` and `mermaid` can be inline (up to 200 KB). Anything else opens in the pane.
  - **At most 450 px tall.** Design for that height: one card, no page header, no big margins. The frame grows to fit the page up to 450 px; beyond that the page scrolls inside the chat, which is awkward, so keep it compact.
  - **No scroll boxes inside it** (no `overflow: auto` panels, no `height: 100vh`): let the page be as tall as its content.
  - The page gets the app's colours as CSS variables, use them instead of hex codes: `--ch-bg`, `--ch-panel`, `--ch-text`, `--ch-muted`, `--ch-line`, `--ch-accent`, `--ch-accent-2`, `--ch-ok`, `--ch-bad`, `--ch-font`, `--ch-mono`. The body already has 12px padding and a transparent background.
  - It reaches no network at all, like every artifact.
- **`placement: "pane"`** (the default) is for anything big, long or worth keeping open next to the chat: a dashboard, a report, slides, a tool used for a while, anything taller than 450 px.
- Not sure? Use the pane.

Inline skeleton:
```html
<style>
.row { display: flex; gap: 12px; align-items: center; }
input[type=range] { flex: 1; }
.out { font: 600 20px var(--ch-font); color: var(--ch-accent); }
</style>
<div class="row"><label for="r">Radius</label><input id="r" type="range" min="1" max="20" value="5"><span class="out" id="o"></span></div>
<script>const r = document.getElementById('r'), o = document.getElementById('o'); const f = () => o.textContent = `Area ${(Math.PI * r.value ** 2).toFixed(1)}`; r.oninput = f; f();</script>
```

## Mermaid rules

- Short node labels (under 5 words); put detail in the chat reply.
- Prefer `flowchart LR` for processes, `sequenceDiagram` for messages between parts, `stateDiagram-v2` for states.
- Quote labels with special characters: `A["Save (Ctrl+S)"]`.

## After creating

Say in one or two sentences what the artifact shows and how to use it. Don't paste its source into the chat.
