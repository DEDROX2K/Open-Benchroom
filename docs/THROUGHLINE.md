# Throughline

What it is today, how the screen is set up, what every word on it says, and where it is hard to start. The last two
sections are for rewriting it. Code: `web/compass/map.js` (screen), `map-data.js` (kinds, questions, layout),
`map-intro.js` (the intro), `map-sample.json` (the example), styles in `web/compass.css` under "Throughline".

## In one paragraph

You write short cards about your life: things that happened, what they cost, what you told yourself. You draw lines
between cards to say what led to what. Once enough are linked you can see the same thing coming back, and you pick one
next step with a date, which goes to Tasks.

## To see it filled in

Compass → Throughline → **See an example** (top right). It is a made-up map of 55 cards and 28 links. Try anything
in it: nothing is saved. **Back to mine** closes it.

## The question net

The map opens covered in 153 questions (`docs/THROUGHLINE-NET.md`, seeded from `web/compass/map-net.js`): P01 to P40,
T01 to T47, F01 to F35 and R01 to R31. Cards that lead to one another sit together, wired, with what
a card leads to on its right. These wires are the net's, not yours, and count as nothing. Once both cards are written, **Link** makes it a real link. After your first answer the
card asks why.

## The screen

```
 [<]  THROUGHLINE     // 55 nodes, 28 links                    [Skip to next day] [See an example] [?]
 [Map | Timeline]  [zone icons x4]  [All Happened Cost Story Ahead]
                               [Choose one next step] [Suggest links] [Ledger] [-] [75%] [+] [fit]
 +-----------------------------------------------------------------------------------------------+
 |  PAST  Day 1 [+ Add]  |  PRESENT Day 2  |  FUTURE Day 3  |  RECKONING Day 4    |  side panel  |
 |   cards joined by lines                                              [small map] |  (the card   |
 |  [small map]                                                                   |  you picked) |
 +-----------------------------------------------------------------------------------------------+
```

| Part | What it does |
|---|---|
| Skip to next day | Opens the next column without waiting. Gone once all four are open. |
| ? | The six-scene intro again. |
| Map / Timeline | The same cards, either as the map or in columns by when. |
| Zone icons | Jump to Past, Present, Future or Reckoning. |
| All, Happened, Cost, Story, Ahead | Show one colour alone. |
| Choose one next step | Appears once the Reckoning has something written. |
| Suggest links | The local model proposes links. Only there when the model is on. Nothing is linked until accepted. |
| Ledger | A list of flips, repeats and excuses that come back. |
| Small map | Top right. Drag in it to move; drag its lower left corner to resize; the minus folds it to a button. |

## A card

A strip of colour, an icon, the kind and when, a short name, the first lines of what you wrote. A grey card that
says "not answered" is a starter question.

Pressing a card opens the side panel: name, when (picked from a list), the question, the writing box, its links, then
**Walk the chain**, **Link to another**, **Remove**.

## Links

- **Make:** drag the round handle on a card onto another card, or press **Link to another** and then the card.
- **Name:** each link has a word ("caused", "excused by"), filled in from the kinds. Change it in the side panel.
- **Remove:** press the line, or its word, then **Remove link**. Or the × beside it in the side panel. Undo is offered.
- Each link joins a card at its own point, so lines on one card can be told apart.

## The four days

| Day | Column | Starter questions |
|---|---|---|
| 1 | Past | Where did you come from, and what was expected of you? · What did you stop doing that you needed to do? · What did you hide, and from whom? · What did that cost you? |
| 2 | Present | What do you say yes to, and then avoid? · What are you putting off, and what do you say about it? · Which failure do you call a strength? · What keeps happening, then and now? |
| 3 | Future | What one thing will you finish? · Which aim has no first step written? · Which sentence do you refuse to keep saying? |
| 4 | Reckoning | What happened this week that you would rather not write? · What could you still do about it? |

## Kinds of card

| Kind | Colour | Columns | Question when added |
|---|---|---|---|
| Context | White | Past | Where did you come from, and what was expected of you? |
| Event | White | Past, Present, Reckoning | What did you do, or not do? |
| Repeat | White | Past, Present, Future | What keeps happening, in more than one place? |
| Cost | Red | all | What did it cost you, or someone else? |
| Excuse | Amber | all | What did you tell yourself? |
| Flip | Amber | Past, Present, Reckoning | What good name do you give this failure? |
| Turning point | Green | all | Where could you have made another move? |
| Aim | Green | Future | What will be true if this goes as you want? |
| Gap | Green | Future, Reckoning | What is missing: a first step, a person, a date? |

White shows as black in light mode. There is deliberately no kind for what went well.

## Link words

| When the second card is | The line says |
|---|---|
| Cost | caused |
| Excuse | excused by (between two excuses: repeated as) |
| Flip | retold as |
| Turning point | turned on |
| Repeat | repeated in |
| Gap | left open |
| anything else | linked |

## Why it is hard to start

These are judgements from building it, not from watching anyone use it.

1. **Too much at once.** Thirteen grey questions, four columns, nine kinds, five colour filters and about a dozen
   buttons are all on screen before anything is written.
2. **No "start here".** Nothing says which question to answer first.
3. **Words that need explaining:** Throughline, Reckoning, Flip, Gap, Ledger, nodes, Walk the chain.
4. **Heavy first questions.** "What did you hide, and from whom?" is a hard thing to be asked cold.
5. **Linking is not prompted.** After writing two cards nothing asks you to join them, and linking is the point.
6. **The intro is six screens** and explains features before you have anything to use them on.

## A proposal to react to (nothing below is built)

**Start with one question, full screen.** Answer it, then "What did that cost you?", then "What did you tell
yourself?". The map then appears with three linked cards of your own. Add, filters, Ledger and the timeline show up
only after that.

**Plainer words.** Write your choice in the last column.

| Now | Suggested | Yours |
|---|---|---|
| Throughline | The Thread | |
| // 55 nodes, 28 links | 55 cards, 28 links | |
| Past | Before | |
| Present | Now | |
| Future | Next | |
| Reckoning | This week | |
| Context | Where I started | |
| Event | What happened | |
| Cost | What it cost | |
| Excuse | What I told myself | |
| Flip | The nicer name | |
| Turning point | Another way | |
| Repeat | Keeps happening | |
| Aim | What I want | |
| Gap | What's missing | |
| Walk the chain | Follow this story | |
| Ledger | Patterns | |
| Suggest links | Find connections | |
| Choose one next step | Pick one thing to do | |

**Softer first question.** "Think of something you have been putting off. What is it?" It starts in the present,
is easy to answer, and leads naturally back to where it began.

**Decisions needed**

- One guided question first, or keep the whole map open from the start?
- Keep four days, or open everything at once?
- Keep nine kinds, or four (happened, cost, story, ahead) to match the colours?
