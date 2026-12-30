# Throughline

How it works today (2026-12-29), and how to change its questions and cards.

## Changing the questions

1. Edit [THROUGHLINE-NET.md](THROUGHLINE-NET.md). Only the card lines and the cluster index are read by the app; the
   rest of that file is notes for you and for an AI you hand it to.
2. Run this from the project folder:

```
node scripts/throughline-net.js
```

3. It writes `web/compass/map-net.js` and lists anything it could not read. Reload the app.

### A card is one line

```
P07 · event · Which subject did you quietly give up on, and in which year? why → what did you do the week you gave it up? · caused → P08
```

| Part | Rule |
|---|---|
| `P07` | The id. P is Past, T is Present, F is Future, R is Reckoning, then a number. |
| `event` | The kind, one of the nine below. |
| The question | Up to about 190 characters fits on a card. The longest now is 101. |
| `why → …` | The follow-up, shown after the first answer. Leave it out if there is none. |
| `caused → P08` | A line to another card. `←` points the other way. Several ids: `repeated in → T19, F08`. |
| `` tag: `later` `` | The group. Cards in one group light up together. |
| `alt: …` | For turning points: the hint in "The other move". |

Separate the parts with ` · ` (a middle dot with a space each side).

### Before you renumber

- **An answer is tied to its card's id.** Rewording a question is safe. Giving its id to a different question moves old
  answers under the new one. Use new numbers for new questions.
- **Childhood and school years** are filled in for a few ids, listed in `AGES` in `web/compass/map-data.js`
  (P01 to P04, P07, P08, P12, P13, P33 to P35, P37, P38). If you change what one of these asks, change it there too.
- **Order matters for where cards sit.** Cards joined by lines within one day are placed together, left to right.

## What is in the net now

132 cards and 112 lines (`node scripts/throughline-net.js` prints both). The childhood and school questions were taken
out (user's tester, 2026-12-30).

## What a person sees

1. **Birth year and month**, asked once. "Not now" skips it.
2. **A six-screen intro**, once.
3. **The map:** four days side by side, covered in questions. Day 1 is open; the
   others can be read and open one a day, or with **Skip to next day**.
4. **Press a card:** the view flies to it and a panel opens with the name, when (a strip of every year of your life),
   the question, the writing box, why, and where it leads.
5. **Lines:** the net's lines are there from the start and count as nothing. **Link** makes one yours once both cards
   are written. You can also drag from a card's dot to another card.

| Button | What it does |
|---|---|
| Map / Timeline | The same cards as a map, or one column for each year of your life. |
| Day icons | Jump to a day. |
| All, Happened, Cost, Story, Ahead | Show one colour. |
| Ledger | Flips, repeats and excuses that come back, from what you wrote. |
| Tidy | Puts moved cards back. |
| Suggest links | The local model proposes links. Only when it is on. |
| Choose one next step | Once the Reckoning has writing: one card, one date, sent to Tasks. |
| See an example | A made-up filled map (55 cards). Nothing in it is saved. |

If an answer mentions self-harm, Compass pauses and shows a crisis line.

## Code

`web/compass/map.js` (screen), `map-data.js` (kinds, layout, ages), `map-net.js` (made from your file), `map-life.js`
(birth date and year strip), `map-intro.js` (intro), `map-sample.json` (example), styles in `web/compass.css` under
"Throughline".
