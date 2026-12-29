# Pixel icons: the gaps, and what became of them

Audit of 2026-12-29, finished the same day. Icons are drawn in `design/pixel-icons`; `scripts/vendor-pixel-icons.js`
brings them into the app.

## Done

- **Hands:** the 36 hands of the user's sheet, traced pixel for pixel on a 16x16 grid, each with its own motion
  (`src/hands.txt`, `src/hand-motions.txt`, `web/hands.js`). Use `icon('hand-…')`; sharp at 16, 32 and 48 px.
- **New drawings:** calculator, vibrate, vibrate off, days off, light and shadow, three days, the story's past, present
  and future, reckoning, the nine node types, calibration, body map, rehearsal, sectors, family.
- **Swaps:** theme switch, page width, info, page arrows and bin of sheets, Banter's speaker and the calibration arrows
  now use the pack.
- **Borrowed pictures:** settings gear, Compass mark, calculator, days off, pages, tasks, import, board Home, Select and
  Text, settings tabs, Listen, Pause, check-in day, calendar views, Compass spaces and sector headings.
- **Words only:** sidebar Files and Folders, Compass tabs and Pause, Yes/No pairs, settings help.
- **Motion:** motions that only drew the icon in piece by piece were replaced by ones that act out the meaning (the
  tick whips through and throws sparks, a ladder is climbed, the key turns).

## Still to do

- **Node map** (`web/compass/map.js`) is not committed yet, so it is not wired. The drawings are ready: `node-context`,
  `node-event`, `node-cost`, `node-excuse`, `node-flip`, `node-turn`, `node-repeat`, `node-aim`, `node-gap`, `reckoning`
  (fourth zone), and `connect` for "Suggest links". Its filters All, Wrong and Aims can take `layers`, `alert`, `target`.

## Left as they are

- Ticks in menus were already the pack's `check`; the panel blocks' emoji are only in the saved Markdown.
- Settings On/Off and Sign out are word pills by design.
- The busy dot, Loop Map's flower, the page toolbar's line icons, priority badges, logo and pixel art are art, not icons.

## Adding one

Draw it in `design/pixel-icons/src`, give it a motion in `hovers.txt`, run `node build.mjs` there, add
`appName: 'pack-name'` to `MAP` in `scripts/vendor-pixel-icons.js`, then run that script.
