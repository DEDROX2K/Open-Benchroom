# Opening motion: a button opens into more buttons

Learnt on 2026-12-27 from three UI clips the user picked (a game-style "item" menu, made in Rive by carlos__tv, after
Cyberpunk and Marathon). We take the way they move, never their art. Used on the website's first screen (`site/openers.js`),
on Home's **Create a new file** and on the Quotes button.

## What the clips do

1. **It starts as almost nothing.** A small square or icon. No box, no label on top of it.
2. **The pointer is answered first.** A pale halo appears behind it. Nothing opens yet.
3. **A press opens it in separate shapes, not one glide:** a thin upright bar, then a wide square, then the outline.
4. **The frame comes before the words.** An empty grey header bar, then it turns black, then its title is there.
5. **Small marks say what is inside:** a count tag (`x3`) and a little square pattern.
6. **A row is born in four frames:** a solid bar of colour → black → grey with a colour line struck across the words →
   the finished button. Each row starts one frame after the one above it.
7. **Under the pointer a row changes whole:** it takes the colour at once, and a `+` block appears beside it. Tiles fill
   from the bottom; wide columns go black with a colour edge.
8. **Closing is opening backwards,** quicker to read because the last to arrive leaves first.

## The rules we keep

- **A frame is 80ms, and nothing is tweened.** Every change is swapped whole (our stepped motion, `docs/GAME-FEEL.md`).
- **What was pressed never moves.** The square, icon or button stays exactly where it was; everything grows round it.
- **One open at a time.** Opening one closes the others. Esc and a press outside close it too.
- **Neighbours make room, they don't get covered,** where there is something next to it (Home's list pushes the page
  down, one row at a time). On open ground it simply takes the space.
- **One spacing:** 8px between the box, the tag, the pattern, the header and the rows. Edges line up: the header
  starts where the box starts. Outlines are 2px. Corners 4px (the clips are sharp; we aren't).
- **One accent per menu, and it means something.** On Home a row flashes its kind's colour (plan green, tasks orange,
  page cyan, board pink); Quotes is red.
- **Nothing inside a row shifts on hover.** The `+` block appears outside it.
- **Sound:** `expand` as it opens; the press itself makes the usual tap.
- **Reduced motion:** everything is simply there.

## Pieces go different ways

A list of rows alone is flat (user, 2026-12-27). A big opening is several pieces, each arriving its own way:

- a bar drops, then opens into a square;
- a header grows out from its middle, and a count slides off it;
- tiles fly out of the square to both sides;
- a code strip and a 3x3 pattern follow;
- small squares jump off the pressed thing, and its little pattern steps through pictures.

Home's Create a new file (web/home-make.js) and the Quotes door (web/home-door.js) are the examples.

## Which shape

| Shape | When |
|---|---|
| **List** (under the thing pressed) | Choices with names, two to six. The user's favourite; the default. |
| **Strip** (tiles beside it) | Three equal places to go. |
| **Frame** (two columns round it) | Four, when the thing in the middle is the point. |

## Using it in the app

`web/unfold.js` and `web/unfold.css`.

```js
import { unfoldRow, unfold } from './unfold.js';
const rows = choices.map(c => unfoldRow({ label: c.label, icon: c.icon, colour: c.colour, run: c.run }));
const list = unfold(rows, { onFrame: shown => { drawer.style.height = `${shown * ROW}px`; } });
list.open();   // the rows are born one after another; onFrame says how many are there, so neighbours can move
list.close();  // the same, backwards
```

- Keep the pressed thing outside whatever grows, so it can't move.
- Give the accent as `--uf` on the row (or any parent).
- A new menu, popup or item card should open this way. Small right-click menus stay as they are.
