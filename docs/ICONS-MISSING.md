# Pixel icons: what is missing

Audit of 2026-12-29, of the app as it is in the main folder (uncommitted work included, such as the Node map).
The pack in `design/pixel-icons` holds 721 drawings. 135 are wired into the app (`web/icons.js`); Compass takes others by
name from `web/icons-all.js`. So many gaps only need wiring, not drawing.

- **A. Draw** (26): nothing suitable is in the pack.
- **B. Replace hand-made art** (14): drawn in code, outside the pack.
- **C. Borrowed** (22): a picture that means something else, or is used for two things.
- **D. No picture** (15): words only.
- **E. No pointer motion** (5).

Names in *italics* are suggestions for new drawings.

## A. Draw these (not in the pack)

| # | Name | For | Now | Idea for the drawing |
|---|---|---|---|---|
| 1 | *compass* | Compass mark, sidebar entry | Hand-made path in the vendor script; a flag in the sidebar | Octagon ring with a slanted needle |
| 2 | *calculator* | File menu > Calculator | `hash` | Screen bar over a 3x3 key grid |
| 3 | *vibrate* | Settings, phone vibration | Drawn in `ui.js` | Phone with shake marks |
| 4 | *vibrate-off* | Same, off | Drawn in `ui.js` | Phone with a slash |
| 5 | *days-off* | Plans, "+ Days off" | `calendar` | Palm tree, or a sun over a suitcase |
| 6 | *light-shadow* | Light and shadow card and pairs | A CSS half dot | Circle, one half filled |
| 7 | *past* | Compass story, stage 1 | Shape in `onboard.js` | Keep the four-part shape, on the 7x7 grid |
| 8 | *present* | Stage 2 | Shape in `onboard.js` | Triangle |
| 9 | *future* | Stage 3 | Shape in `onboard.js` | Eight-point star |
| 10 | *reckoning* | Node map, fourth zone | `flag` | Balance scales |
| 11 | *node-context* | Node map type: Context | Words | House inside a ring |
| 12 | *node-event* | Event | Words | A struck point, short rays |
| 13 | *node-cost* | Cost | Words | Coin with a down arrow |
| 14 | *node-excuse* | Excuse | Words | Half mask with a speech tail |
| 15 | *node-flip* | Flip | Words | A card turning over |
| 16 | *node-turn* | Turning point | Words | Signpost, two ways |
| 17 | *node-repeat* | Repeat | Words | Loop with a dot going round |
| 18 | *node-aim* | Aim | Words | Target with an arrow in it |
| 19 | *node-gap* | Gap | Words | Bridge with the middle missing |
| 20 | *calibration* | Calibration card | `user`, same as Body Map | Figure with a five-point dial |
| 21 | *body-map* | Body Map space | `user` | Figure with one marked spot |
| 22 | *rehearse* | Rehearsal Room | `voice-duo` | Two facing heads |
| 23 | *sectors* | Sector Grid | `grid`, same as "3 days" | Wheel cut in eight |
| 24 | *family* | Sector grid: Family | Colour only | Two large figures, one small |
| 25 | *surroundings* | Sector grid: Home and surroundings | Colour only | House with a tree |
| 26 | *inspector* | Page and board Inspector | `search`, same as Search | Panel with a lens on its edge |

Some of 11 to 18 could reuse pack drawings (`coins`, `mask`, `swap`, `repeat`, `target`, `git-branch`). Drawing them as one
set keeps the map consistent.

## B. Replace hand-made art with pack drawings

| # | Where | Now | Use |
|---|---|---|---|
| 1 | Top bar, light/dark switch (`theme.js`) | Own sun | `theme-light` |
| 2 | Same | Own moon | `theme-dark` |
| 3 | `ui.js`, page width | Own path | `full-width` (already in the pack) |
| 4 | `ui.js`, info | Own path | `info` (already in the pack) |
| 5 | `sheets.js`, previous page | Smooth line arrow | `arrow-left` |
| 6 | `sheets.js`, next page | Smooth line arrow | `arrow-right` |
| 7 | `sheets.js`, delete page | Own bin | `trash` |
| 8 | Banter, speaker on | Smooth line icon | `volume` |
| 9 | Banter, speaker off | Smooth line icon | `volume-mute` |
| 10 | Menu ticks: width, list, calendar, size, link display, voice, calculator (`ui.js`, `page.js`, `workbench.js`, `links.js`, `canvas.js`, `file-menu.js`) | The `✓` character | `check` |
| 11 | Panel blocks (`callout.js`) | `ℹ️ ⚠️ ✅` emoji | `info`, `warning`, `success-badge` (the emoji stays in the Markdown file) |
| 12 | Calibration results | `↑ ↓ →` characters | `arrow-up`, `arrow-down`, `arrow-right` |
| 13 | Loop Map strength (`loopmap.js`) | Own flower | `flower`, or keep as art |
| 14 | Busy chat tab | `●` character | `loading-dots` |

## C. Borrowed or doubled pictures

| # | Where | Shows | Better (in the pack unless in italics) |
|---|---|---|---|
| 1 | Settings, everywhere | `public` (a globe) | `settings-gear` |
| 2 | Sidebar > Compass | `flag` | *compass* |
| 3 | File menu > Calculator | `hash` | *calculator* |
| 4 | Days off | `calendar` | *days-off* |
| 5 | Pages (file type) | `notebook`, same as Daily notes | `page` |
| 6 | Tasks (file type) | `list`, same as List view | `clipboard-check` |
| 7 | Import | `download` | `import` |
| 8 | Show today | `arrow-right` | `today` |
| 9 | Board "Home" button | `chevron-left` | `home` |
| 10 | Board "Select" tool | `check` | `pointer` |
| 11 | Board "Text" tool | `edit` | `text-box` |
| 12 | Settings > Instructions | `edit` | `prompt` |
| 13 | Settings > Memory and prompts | `edit`, same as above | `ai-memory` |
| 14 | Settings > AI and model, "Model settings" | `ai-mark` | `chip` |
| 15 | Node map "Suggest links" | `ai-mark` | `connect` |
| 16 | Page "Listen" | `volume` | `voice-over` |
| 17 | Compass "Pause" | `clock` | `pause` |
| 18 | Compass "Dates and check-in day" | `calendar` | `calendar-check` |
| 19 | Calendar "3 days" | `grid` | *three-days* |
| 20 | Calendar "Week" | `columns` | `week` |
| 20 | Calendar "Month" | `calendar`, same as the screen | `month` |
| 21 | Body Map and Calibration | both `user` | see A20, A21 |

## D. Words only, no picture

| # | Button | Suggest |
|---|---|---|
| 1 | Split two tabs (between tabs) | `split-view` |
| 2 | Sidebar: "Files" | `file` |
| 3 | Sidebar: "Folders" | `folder` |
| 4 | Compass tabs: Home | `home` |
| 5 | Compass tabs: Timeline | `timeline` |
| 6 | Compass tabs: Past | *past* |
| 7 | Compass tabs: Present | *present* |
| 8 | Compass tabs: Future | *future* |
| 9 | Compass tabs: Check-in | `calendar-check` |
| 10 | Pause Compass (Dates screen) | `pause` |
| 11 | Yes/No pairs in the game screens, e.g. "No" / "Show me" | `close`, `check` |
| 12 | Node map filters: All, Wrong, Aims | `layers`, `alert`, `target` |
| 13 | Settings "?" help | `help` |
| 14 | Settings "Sign out" block | `log-out` |
| 15 | Settings On/Off switches | `toggle-on`, `toggle-off` |

## E. Used but has no motion under the pointer

`undo-history`, `contrast`, `theme-dark`, `info`, `mic`. Nothing made in code (section B) moves either.

## Left out on purpose

- The page's writing toolbar uses line icons (Kubai) and the editor's own: chosen by the user on 2026-12-23.
- Priority badges, the logo, folder and file pixel art, calculator key shapes, figures, mascot and loading art are
  illustrations, not icons.
- Cursors come from the pack already.

## How far the check went

Every file in `web/` and `modules/` was searched. Home, Tasks, a page, a board, Calendar, Quotes, Settings and most
Compass screens were clicked through in the demo at desktop size. Not clicked through: phone layouts, Plans, the Compass
way in, check-in, a running chat, split screen and most right-click menus; those were read from code only.

## Adding one

Draw it in `design/pixel-icons`, run `node build.mjs` there, add `appName: 'pack-name'` to `MAP` in
`scripts/vendor-pixel-icons.js`, then run that script.
