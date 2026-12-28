# Board QA and redesign (2026-12-28)

Checked in the demo at 1280, 800 and 390 wide (the 390 case in a split-screen pane), light and dark.

## Found, and fixed

Sending to tasks
- File and section names were cut to "Launch p…" and "From…", and task names to "What c…", so the section list could not be read.
- The section always started on "From boards", made new if missing.
- Only one card could be sent at a time; there was no way to choose several without knowing about Ctrl+drag.
- "Tasks" was a small unlabelled icon that only showed on hover, and only on finished cards.
- "Insert 3" wrapped onto two lines.

Board
- Zoom buttons were hidden altogether.
- Cards had five stacked layers of styles (style, blue, light, m3, board), with eased motion against the stepped rule.
- Card words shrank to about 8px when a board opened zoomed out to fit.
- A long first question was a narrow centred column with no buttons.
- Short and Medium and Long answers were three near-identical unlabelled icons.
- A long board name had no limit on narrow screens.
- Find sat on top of the menu button.
- A card grown by a long reply could stay on top of its neighbours.

## What the board is now

- One stylesheet, `web/board.css`; the old rules are removed.
- One card shape: lid of the writer's colour, name tab, words at 16px, a foot with Reply, Tasks, star and more.
- Tools under the board's name: Select, Text, zoom out, 100%, zoom in, fit.
- Select: tap cards (or drag a box), then Send to tasks or Delete.
- Send to tasks: file, section (yours or a new one, remembered per file), editable rows, Enter adds a row.
- Board files keep the same format; nothing is converted.

- Boards now open on phones and touch tablets; there they add cards without the model.

## Not done

- Cards already lying on top of each other in a saved board are not rearranged.
- No real touch device was used.
