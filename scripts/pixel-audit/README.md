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

Output per box: `text t12 b12` = pixel rows above / below the capitals (letters are swapped for "H" for this pass),
`l14 r14` = columns left / right of the real label, `icon t7 b7 l7 r7` = the icon alone,
`iconVsText 0` = icon and capitals share the middle row. A screen with nothing listed is exact.
"text t10 b0 (box 13)" style lines are boxes cut off by a scroll area, not real problems.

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
