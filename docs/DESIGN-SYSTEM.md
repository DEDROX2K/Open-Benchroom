# Design system

Tokens and components: `web/ds.css`, loaded last on the page and adopted by the task list's shadow root. `test/design-system.test.js` fails the build when a stylesheet steps off the scale.

**Language:** sharp edges, flat surfaces, mono type, choppy "old machine" motion.

| Thing | Scale |
|---|---|
| Corners | `4px` (`--ds-r1`, `--ds-r2`) on every box, the smallest there is (user, 2026-12-24). `0` only for edges that run off the screen. `50%` only for true circles (dots, avatars). The one round end is `--ds-pill`: a row's name and its date, nowhere else. |
| Control heights | `28px` sm, `36px` md (default), `44px` lg |
| Type | `11, 12, 14, 16, 20, 24, 28, 32` px. Three fonts only: Chivo Mono (`--mono`), Chivo (the sans) and IM Fell English. Everything mono except headings (`--head`, Chivo) and the Pages writing area: its headings are `--doc-head` (old-style serif), its text `--doc-sans`. The model's notes there stay mono. Pages titles are 56px, and the selection menu's rows are 23px, both from the user's design. |
| Spacing | 4px grid: `4, 8, 12, 16, 24, 32` (`--ds-s1`..`--ds-s6`) |
| Motion | `steps(3, end)` for every transition and animation (`--ds-step`). Exceptions: priority-badge gears, row-drag FLIP. |
| Colour roles | `--ds-accent`, `--ds-ink`, `--ds-ink-2`, `--ds-surface`, `--ds-surface-hi`, `--ds-surface-lo`, `--ds-line`, `--ds-danger` |

**Components** (class names): `.ds-btn` / `.btn` (`primary`, `outline`, `ghost`, `danger`, `sm`, `lg`), `.ds-icon-btn` / `.icon-btn`, checkbox and radio (drawn by us on every `input[type=checkbox|radio]`), `.field` inputs, number and range, `.ds-chip`, `.ds-key`, `.ds-menu`, `.ds-card`, scrollbars, focus ring.

**Rules**
1. Don't write a new radius, font size or control height. Use the scale. If something truly needs a new value, add it to `ds.css` and this file first.
2. Nothing native: no `alert`/`confirm`, no `<select>` list (use `dropdown()` in `ui.js`), no browser checkbox/radio/range/spinner look, no native tooltips.
3. New components go in `ds.css` (or a block clearly marked "design system alignment" in the screen's own CSS) and get a row on the style guide.
4. A new shadow root must adopt `ds.css`.

**Not done yet (next passes):** snapping the ~170 hex colours down to the colour roles; replacing the remaining one-off control heights in older screens (home, canvas, margin) with `--ds-h-*`; using `.ds-btn` markup in JS instead of the legacy `.btn`, `.tbtn`, `.tg` classes.

## Blocks and rows (the page look)

The Tasks page is the reference (user, 2026-12-23). Classes are in `ds.css`, prefix `tk-`; **Home, Settings, Calendar, the side panel and the top bar use the quiet front-page style instead** ( Settings keeps the `tk-` class names and restyles them in `web/settings.css`). Home: it is a front page, not a file (white ground, wide margins, previews of the latest three files, plain hairline lists, no blocks or pills; `web/home.css`).

- **Ground**: flat `#EDEDEF`, one centred column (`.tk-col`, 900px). No white cards or windows around sections.
- **Header**: `.tk-head`, the page title with its actions at the right.
- **Section**: `.tk-sec` with `.tk-bar` = a title block (`.tk-title`) and a long bar (`.tk-long`) that holds the section's actions.
- **Row**: `.tk-row` = square cell (`.tk-cell`: checkbox, star, time), round-ended name (`.tk-name`), gap, note, solid colour block (`.tk-block`), date (`.tk-date`).
- **Kind colours**: `--ds-kind-page`, `--ds-kind-workbench`, `--ds-kind-canvas`.

Not moved over yet: the sidebar and tabs, the Pages and Board chrome.

## Rows you add

A list of boxes the writer adds to (fear's weaker and stronger, the habit loop, timeline moments, and whatever comes next):

- **Enter while writing** opens the next one right underneath and puts the cursor in it. A box made of several fields walks
  them first and opens the next row from the last. Enter in an empty box does nothing.
- **Left empty, it goes**: on clicking elsewhere, moving on or closing. It waits out a press, so the thing clicked never
  moves from under the pointer (`leftEmpty` in `web/rows.js`).
- **The only one stays**, so there is somewhere to write.
- A plus button may sit under the list to come back and add one later; it is faint while the last box is empty.

## Phone task list

A task's details button is three lines with no box (the user's drawing): slim and barely there until something is written,
then heavier and darker. With a mouse it shows only on the row under the pointer; on touch it always shows. On
touch a task name takes the finger only while it is being written, so a swipe moves the table, never the words. The
bottom bar is built like the calculator (grey panel, white display, square keys); it shows for 3 seconds, then hides
until the screen is tapped, and stays away while something else is being written.

A task's description window carries the name, the status and close, then the text buttons only (type, bold to code,
alignment, indent); no other fields, and everything else is under "/".

## Link line

To show that one thing opened from another beside it (user, 2026-12-29): `linkLine(points, colour)` from
`web/link-line.js`, a right-angled line with a square at each end and a small block walking from a to b in 160ms
frames. It takes the colour of what was pressed. Used by Home's daily review; where there is no room beside, open
underneath with no line.

## Moving things (lift and drag)

Every grabbable thing in the app feels the same. They all use one piece of code, `carry()` in `web/carry.js`; a new drag
calls it too and never makes its own floating copy.

1. **Handle.** A grip of six dots (`icon('grip')`), hidden until its row or bar is hovered, faint where there is no hover. A small item with no room for a grip (a calendar chip) is its own handle.
2. **Lift.** After 4px of movement, not on press. Copies of the thing's own boxes lift 3px, at their own sizes, each with a soft shadow that follows its shape (`drop-shadow`), so nothing is cut off. No tilt, no scaling, no panel behind them.
3. **Trail.** The box under the hand stays under it; the others follow one behind the next (a row's cells, a column's lines, a section bar's parts, a loop's boxes). Something that is one box, such as a card or a chip, travels as one.
4. **Gap.** The original stays in the list as a placeholder that shows where it will land.
5. **Make room.** The others slide out of the way (FLIP, 190ms). The page scrolls when the pointer nears an edge.
6. **Drop.** The boxes settle into the gap one after another (200ms), then the change is saved.
7. **Cancel.** Esc, or letting go where nothing can take it, flies it home.

Sounds: `play('lift')` and `play('drop')`. The lift, trail, slide and drop are the one smooth motion in the app, on purpose. Everything else stays stepped.

## Calendar

One component, `createCalendar()` in `web/calendar-view.js`, used wherever time is shown.

- Days and weeks (user's design, 2026-12-30): on the grey ground, the hours on a white card, then a column a day under a date tag ("31-Thu", dark today) beside a striped space. There is no all-day row and nothing is added or dropped on a day as a whole: every block has a time (something that only has a day, a due date, shows in the stripes to be dragged into one). Each column is its night in grey with the waking hours cut out in white; the orb on the line at each end is dragged to set when you wake and sleep (a picture only, it blocks nothing). A red line for now. Blocks are filled with their own colour; done ones are grey and struck through; due dates are outlined red.
- Drag over empty time to mark it out (a click marks an hour). Drag a block to move it: it lifts with `carry()`, and a labelled gap shows the new time. Drag its bottom edge to stretch it. Esc puts it back. Steps are 15 minutes (30 for new ones).
- Month cells take chips; a chip dragged to another day keeps its time. A shelf under the month holds what has no date.
- On touch, a tap marks time and the sheet scrolls under a finger.
- Pinching (two fingers, or ctrl+wheel from a trackpad) stretches the hours, the same on every calendar.

### Loglines (`web/loglines.js`)

The timeline view, after thesephist.com/posts/loglines. Four columns, each showing eight times as long as the one on its left (about a day, a week, two months, a year and more), the left one's window marked on it. Scroll or drag a column to move in time, pinch to stretch them all, press further out to bring the nearer columns there. Near in, blocks are named; further out only how full each day or week is. Due dates stay at every distance. A block is lifted and carried (`carry()`) to any column (far out it keeps its time and changes day), its bottom edge stretches it, and a mouse drag over empty time in the two near columns draws one; a finger pans. Night, early and late light, weekends and seasons are tinted. A phone drops the third column.

### The month (`createMonth()`, same file)

The user's design, and the only month anything is picked from (a task's date, a plan's days, Today on the Calendar page): round arrows either side of the month's name; Mo to Fr on one grey bar, a sliver of space, Sa Su on their own with a pale green ground under them; today a small red dot; the chosen day (the first one, when several) a dark tag pointing along a green trail of dots. Never draw another. The big Month view wears the same weekdays, weekend and star.

## Scrolling

- **A scrollbar never moves the layout.** Anything that scrolls and can change height while open sets `scrollbar-gutter: stable` (`stable both-edges` for a page with centred content). Add new scrolling containers to the list in `web/ds.css`.
- **Never the system scrollbar.** The bar is the one in `web/ds.css`: 4px of thumb, square ends (the one box without the 4px corner), no arrows, no track.
- **Still means hidden** (user, 2026-12-26). The thumb shows only while the pointer is over what it scrolls. Don't draw an always-visible bar anywhere. Don't set `scrollbar-width: thin` or `scrollbar-color` on an element: in Chrome either one throws the custom bar away. To recolour it (a dark panel), set `--scroll` and `--scroll-hover`. `scrollbar-width: none` is fine where the bar should be hidden.
- Opening, closing, filtering or loading content must not move what is already on screen sideways.

## Icons that move

Icons say things, so they answer (`web/icon-life.js` is the one place that decides what moves).

- **Everything has a picture, and every picture moves** (user, 2026-12-27). Headings and buttons get theirs from their words in `web/label-icons.js`: add the words of a new one there, or draw it with `icon()`. A new icon needs a motion in `design/pixel-icons/src/hovers.txt` (two to five frames, one part moves, 160ms or more); `npm test` fails without one.
- **Loop only while something is happening, react once on a touch, stay still otherwise.**
- Pointer on a button: its icon makes the pack's own small motion. A press plays that motion in place, or nudges. Nothing pops up over the page.
- The cursor itself turns into a picture (`CURSOR`): over an AI or create button (`data-ai`, `data-make`), and once when something ends. Never a second pointer beside it.
- Empty, loading and saved states use `<px-clip>` with a hand, not only words.
- A button with a picture only keeps its words as a `title` (our bubble) and in a `.vh` span for screen readers. Keep the words on rare or risky actions.
- Old operating system look: choppy, at most about 6 frames a second (160ms or more each), no tweening or fading.
- Frames switch hard; `prefers-reduced-motion` turns all of it off.

## Controls that answer

`web/fields.js`, installed app-wide: a checkbox draws its tick and a radio fills its block in three 160ms frames, on a click only; a focused text field has a 3px blinking cobalt caret and no focus border. Key hints (`.ds-key`, `kbd`) are dark, like the hover bubble.

## Sound

One module, `web/sound.js` (tonette). A new feature is not finished until its moments are heard.

- **By themselves:** buttons, links, checkboxes, radios, `role="switch"`, sliders (`input[type=range]` or `role="slider"`, higher towards the end), tabs, options, menus (`role="menu"`), dialogs (`role="dialog"` with `aria-modal`), expanders (`aria-expanded`). Use the right element or role and there is nothing to write.
- **From the code, `play(name)`:** `add`, `delete`, `undo`, `complete`, `success`, `failure`, `error`, `warning`, `info`, `copy`, `like`, `send`, `receive`, `notify`, `record`, `stop`, `lift`, `drop`. A `toast()` picks one from its words; pass the third argument when it can't (an error message).
- **One action, one sound**, played when the result is known. None on hover, scroll or page load, and nothing that repeats.
- **The pack's sounds, as they are** (user, 2026-12-29): no reshaping, the app only turns them down (`LEVEL` in
  `web/sound.js`). The one sound of our own is `arrive()` (six rising steps: Home once a session, Compass,
  notifications, quotes, a new quote). What happens by itself or often (pointer, appearing, loops) is silent.
  `/sound-bench.html` plays every sound.
- **Materials** (user, 2026-12-29): files, folders and pages are paper (`swipe`, `shutter`, `refresh`); things you move
  knock like wood (`lift`, `drop`); Compass is low, slow and mostly quiet; only finishing something chimes.
- `data-sound="name"` gives one element another sound, `data-sound="none"` silences it.

**Vibration** (phones): `web/haptics.js`. Anything played with `play()`, every press and every arriving element is felt too; it has its own switch in Settings. A new sound name that should feel stronger than a tick goes in its `PATTERNS`. Keep them short.

## Pages of a file

Page files and boards hold up to four pages, with `web/sheets.js` and `web/sheets.css` (from the Figma frames, 2026-12-27): a pile of sheets bottom right, one for each page; pressed, the pages lie side by side with the open one raised, a dashed sheet to add one, and arrows, the page's name and a bin underneath. A deleted page can be undone from the toast. In a page file the pages sit in the Markdown with a `<!-- page -->` line between them.

## Touch

- **Icons play by themselves without a pointer** (user, 2026-12-30): where nothing can hover, every button that is only
  a picture plays its motion every 3 seconds (`web/icon-life.js`).
- **The veil behind anything on top is black at half** (user, 2026-12-30), in both themes: `rgba(0, 0, 0, .5)`.

For phones and tablets (user, 2026-12-28). All of it is already app-wide; new screens must not undo it.

- **No blue tap box.** `-webkit-tap-highlight-color` is off (`web/ds.css`).
- **A press shows.** `web/press.js`: the button grows a little, its neighbours move out of the way, and they come back when the finger lifts. It works on real buttons, links and the button roles, so use those, never a bare `div` with a click handler.
- **44px to touch.** A button may look smaller; `press.js` gives a touch that just misses it to it. Leave bare ground around small buttons.
- **No zoom** in the app, by pinch, double tap or tapping a field (the viewport tag and `touch-action`). The website can still be zoomed.
- **No pull-to-reload** (`overscroll-behavior`).
- **Hover is for the mouse.** Never show something only on hover: under `@media (hover: none)` it is visible.

## Colour strips

A strip down one edge of a box (accent on a card, the mark on a hovered or chosen row) is a sharp rectangle: the two
corners it runs into are 0, the other two stay 4px. Never a rounded border. `test/strips.test.js` checks it.

## Marching dashes

"This is what will go" or "drop it here" (user, 2026-12-28). Put `.march` on a positioned box: a dashed edge walks
clockwise round it. Put `.march-beckon` on the icon inside; it nudges the way the thing would go (`--nudge`, left by
default). `--march-ink` colours the dashes, `--march-out` moves them out. Both live in `ds.css`, so shadow roots have
them. Used by the All files tile while a file is carried, and by the delete buttons in tasks. No red washes.

## Ink on green

Whatever sits on the lime (#AEF25F) or the status green (#00C875), words or icons, is dark in both themes, never white or grey
(user, 2026-12-30). Say the ink in the same rule as the green fill: dark mode (web/theme.js) keeps an ink only when
its own rule paints the colour behind it.

## Wide tables on a phone

A table wider than the screen is swiped sideways, never squeezed or stacked (user, 2026-12-31, learnt from monday.com's
phone app; `web/tasks-custom.css`, `is-wide` and `is-slid`). Any new table on a phone does the same.

- **The name stays.** The tick and the name are pinned at the left; everything else slides under them.
- **The name draws in once you swipe** (to about a third of the width, in three steps) and comes back at the start, so
  the columns you swiped for have room.
- **At rest, one whole column and the edge of the next**, so it is plain there is more to the right.
- **No column titles.** What is in a column has to say what it is: a coloured label, a date pill, a currency sign. A
  column that can't needs a better cell, not a title.
- **One line a row.** A long name ends in "…"; opening the task shows the whole of it.
- **The section's bar stays put** while its rows slide.
- **Nothing sits under anything else at rest**: no column cut through the middle of a word, no two words on top of each
  other. Check by swiping to both ends.
