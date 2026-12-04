---
name: good-ui
description: How to make a good user interface (web pages, app screens, forms, dashboards, game menus and HUDs): layout, spacing, type, color and dark mode, components and their states, accessibility, phone and desktop sizes, and how to check it before saying it is done.
autoinvoke: true
---

# Good UI

A good interface lets people do what they came for without thinking about the interface. Build for the person's job first, then make it clear, consistent and kind to every kind of user.

## 1. Start from the job

- Name the one main thing this screen is for. Give it the strongest visual weight (the one primary button, the biggest heading). Everything else is quieter.
- Show the most important information first. Group related things; separate unrelated things with space, not lines.
- Use the words people use. Buttons are verbs ("Save", "Add task", "Calculate tip"), not "OK" or "Submit".

## 2. Layout and spacing

- Pick one spacing scale and only use it: 4, 8, 12, 16, 24, 32, 48 px. Inner padding smaller than the gap between groups.
- Align things to a few shared edges. Left-align text; center only short headings or empty states.
- Keep text lines readable: about 60 to 75 characters wide (`max-width: 65ch`).
- Make it work from a 375 px wide phone to a desktop window: flexbox or grid, no fixed widths on containers, 16 px side padding on phones, no sideways scrolling.

## 3. Type

- One font family is enough (the system font stack is fast and looks native). At most two weights (400 and 600) and three or four sizes.
- Body text 16 px (inputs at least 16 px, or phones zoom in), line height 1.4 to 1.6. Headings tighter (1.2).
- Sentence case for labels and buttons. No long text in all caps.

## 4. Color and dark mode

- Define colors once, as variables (tokens), and use only those: background, surface, text, muted text, border, accent, success, warning, danger.
- Contrast: body text at least 4.5:1 against its background, large text and icons and borders of controls at least 3:1. Muted text still has to pass.
- Use the accent color sparingly: the main action, links, the selected item. Never say something with color alone (add text or an icon to "error" and "selected").
- Dark theme: switch the token values, not the components.

```css
:root {
  --bg: #ffffff; --surface: #f6f7f9; --text: #1b1d21; --muted: #5d6470; --line: #d9dde3;
  --accent: #2463eb; --accent-text: #ffffff; --danger: #c4314b; --ok: #1f7a4d;
  --radius: 10px; --space: 8px;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #15171b; --surface: #1d2026; --text: #eceef2; --muted: #a3aab6; --line: #333842; --accent: #6b9bff; --accent-text: #0b1020; }
}
body { margin: 0; background: var(--bg); color: var(--text); font-size: 16px; line-height: 1.5; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
```

## 5. Components and their states

Every interactive thing needs all of its states, not only the happy one:

- **Buttons**: real `<button>` elements. One primary style, one secondary, one for destructive actions. At least 44 by 44 px to tap. Hover, pressed, focused and disabled looks.
- **Inputs**: a visible label above each field (a placeholder is not a label), the right `type` (`email`, `number`, `tel`), helpful hints, and errors right under the field that say how to fix it.
- **Loading**: show that something is happening within a tenth of a second (a spinner or a skeleton), and disable the button so it is not pressed twice.
- **Empty**: when there is nothing yet, say so and offer the first step ("No tasks yet. Add your first task").
- **Error**: say what happened in plain words and what to do next. Keep what the person typed.
- **Success**: confirm quietly (a short message or the item appearing), not with a blocking popup.
- **Destructive actions**: ask first, or better, allow undo.

## 6. Accessibility

- Semantic HTML: `button`, `a`, `label`, `nav`, `main`, headings in order. Use ARIA only when HTML has no element for it.
- Everything works with the keyboard alone: Tab order follows the screen, Enter activates, Escape closes menus and dialogs, focus is always visible.
- Images have `alt` text (empty `alt=""` for decoration). Icon-only buttons have an `aria-label` and a tooltip.
- Respect `prefers-reduced-motion`, and set `lang` on the page.

## 7. Icons, images and motion

- Use one SVG icon set with one stroke width, not emoji as interface icons. Important actions keep a text label.
- Size images for where they are shown and give them width and height so the page does not jump.
- Motion is short (150 to 250 ms) and explains a change (something opens, moves, appears). Nothing blinks or moves on its own.

## 8. Apps, games and dashboards

- **Desktop apps**: follow the platform (window title, standard shortcuts like Ctrl+S, Ctrl+Z, Esc), remember the window size, and support the system's dark theme.
- **Dashboards**: the few numbers that matter first, then detail. Label every number with its unit and time range. Charts start at zero for bars, and every chart has a title.
- **Games**: a readable HUD that does not cover the action, a pause, the controls shown somewhere, and it scales with the window.

## 9. Check it before saying it is done

1. Open it with `web_interact` or `web_fetch`. A plain page (HTML, CSS, JS) needs no server and no download: Comedy Harness serves the working folder at the preview address in your instructions (`…/index.html`). An app with its own server: start it first (skill `run-and-verify`).
2. Look at it at 375 px wide and at a desktop size. Nothing overflows, nothing overlaps, nothing is cut off.
3. Use it with the keyboard only. Try the empty, loading and error states, not only the happy path.
4. Check the contrast of muted text and of the accent color, in both themes.
5. Fix what you find, then tell the user what you checked.
