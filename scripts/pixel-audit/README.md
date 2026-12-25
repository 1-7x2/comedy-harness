# Pixel audit

Measures, in real screen pixels at 125% scaling (the user's display), whether text and icons sit exactly in the
middle of their boxes. Runs the page in a hidden Electron window with `--force-device-scale-factor=1.25`, paints
one box at a time a flat test colour, and counts the empty pixel rows/columns on each side of the ink.
Not part of the app: `npm run package` skips `scripts/`.

## Run it

1. `node scripts/pixel-audit/make-testdata.cjs`: throwaway data in `%TEMP%\comedy-pixel-audit\testdata`
   (copies a few chats from the app's data folder and adds two test chats with a plan).
2. Start the test server on port 7790: `node scripts/pixel-audit/test-server.mjs` (or a `.claude/launch.json` entry).
3. `sh scripts/pixel-audit/runall.sh`: every screen, menu and dialog (about 5 minutes).
   `STATES="chat settings" sh scripts/pixel-audit/runall.sh` for some. Screen names are in `states.cjs`.
   `AU_W=760` measures in a narrower window, `ELECTRON=<path>` uses another copy of Electron.

Output per box: `text t12 b12` = pixel rows above / below the capitals (letters are swapped for "H" for this pass),
`l14 r14` = columns left / right of the real label, `icon t7 b7 l7 r7` = the icon alone,
`iconVsText 0` = icon and capitals share the middle row. A screen with nothing listed is exact.
`real l9.1 r9.1` = the empty space left and right of a label that is only text, as it really looks: in its own colours, a
half-lit column counting half. White on black isn't enough for that: with Windows' ClearType, red letters show a third of a
pixel further right (the numbers in the red pills were off because of it). `AU_REAL=1` does only this pass, a second or two
per screen; `AU_ALL=1` lists every box.
A key cap is measured by its face: the darker lip along its bottom (an inner shadow or a thicker border) is left out.
"text t10 b0 (box 13)" style lines are boxes cut off by a scroll area, not real problems.
`AU_SHOT=1` also saves a picture of each screen as `state-<name>.png` next to the scripts (git ignores them).

The test server turns off everything that would download or write outside the throwaway folder: the automatic
language-tool installs (`COMEDY_CODETOOLS_AUTO=0`, `COMEDY_LSP_AUTO=0`; once these pulled about 1.5 GB of Go, .NET
and language servers into the test data) and the Obsidian vault lookup (`COMEDY_OBSIDIAN_DATA_BASE` points at an
empty folder). Any other throwaway server should set the same three.

## Writing a screen

Each screen in `states.cjs` is a list of steps run in order, then a root element whose boxes are measured.
Each step is `[script run in the page, ms to wait after]`. Helpers: `click(sel, wait)`, `until(sel, max, wait)` (waits up to `max` ms for `sel` to appear; use it
for dialogs that load their contents, like Customizations), and `pastePic` (pastes a small drawn picture into the
message box, for the attachment chip and the image editor).
The measured boxes come from `BOXSEL` in `eaudit.cjs`. A step can add `data-au-box` to an element so it is measured
too, or `data-au-skip` so it is not (a picture thumbnail has no text or icon to centre).

## Outside the app

`node scripts/pixel-audit/pages.mjs` measures the pages that are not the app's own: the setup, its guide and the uninstaller,
Comedy Agent's app and the update windows (about 2 minutes). It starts what they need by itself, with made-up answers: nothing
is installed or removed, and no window opens. `pages.mjs 1,1.5,2 setup` does other display scalings, or only some of them
(`setup`, `comedy-agent`, `update`, `windows`). Pictures of every page are put in `<temp>/comedy-pixel-audit/pages`.

The sizes are chosen for 125%. Measured on 2026-12-19 at 100, 150, 175 and 200% too: the same, or one screen pixel off in a
few places. A box is made for letters an odd or an even number of pixels high, and that number changes with the scaling.

`scripts/checks/centering.test.mjs` runs with the other checks and needs no Electron: it looks whether these pages still
follow the rules. `scripts/checks/centered-labels.test.mjs` measures the numbers in the red pills and the width of buttons in
a real browser.

## Other tools

- `font-rows.cjs`: how many pixel rows the capitals of each font size take, and where they land in boxes.
- `font-check.cjs`: checks the CH UI font metrics rule (line-height normal + odd/even box) across sizes and positions.
- `winbtn-test.mjs`: starts the real desktop shell on throwaway data (a window appears for a few seconds) and presses
  the page-drawn window buttons through the DevTools protocol.

Run a single job: `./node_modules/.bin/electron scripts/pixel-audit/eaudit.cjs scripts/pixel-audit/<job>.cjs`.
Measuring gotchas: animations are turned off while measuring (a hidden window never advances them); captures are
aligned to whole screen pixels (multiples of 4 CSS px); each element's position is re-read right before capture.
The hidden window can hand back an old frame after the page changes, so every capture asks for a fresh one first
(an icon used to come back unmeasured with no error). The "H" pass swaps one box's letters at a time, at its real
width and on one line, so wider capitals never wrap it or reflow its neighbours. A row with only a divider line
above it (no fill, no side borders) is measured below the line and its gap.
