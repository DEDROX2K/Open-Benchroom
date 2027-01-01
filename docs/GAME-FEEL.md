# Game feel: how Benchroom moves

The whole app is being remade this way, screen by screen (user, 2026-12-24). The kit is `web/game.js` and `web/game.css`;
the sign-in page and the opening of Compass are built with it.

## Why

**It should feel like a game, not an app.** It is not made for a typical boomer.

- An app shows everything and asks you to find your way. A game shows you one thing and lets your answer open the next.
- Gradual exposure keeps the mind on one question. That matters most where the question is about your own life.
- Motion is how you know something happened because of you. You act, the screen answers.
- The look is an old machine: hard frames, square pixels, nothing smooth. The charm is in the chop.
- Play never gets in the way of the person: what they write and what they say to their AI stays theirs.

## Exposure

1. One thing at a time: one question, or one task.
2. The next thing arrives because of an answer, not because of a timer. Never put a timer on the person.
3. Order of arrival: the surface, then its words, then the squares, then the answers, one by one.
4. What has been answered stays in view, greyed.
5. Someone who has been here before skips what they have already read.
6. What the person came to do is there at once (the Google button on sign-in). Exposure is for the rest.
7. Centre the screen (user, 2026-12-24). Things to read that can wait are notes the person swipes through.

## Motion

1. **Nothing pops in instantly.** A surface widens into place, a button or square grows, text forms word by word.
2. **Things leave the way they came:** they shrink or wipe away, then they are removed. Leaving is the arrival played backwards, last in first out (`away()` in `web/game.js`): use it for every way back, close, collapse and next.
3. **Always stepped:** `steps(3, end)`. No easing, springs, fades or gliding.
4. **Arriving is quick, drawings are slow.** The beat is 80ms, and something arriving or leaving is 3 frames (240ms): a dot, a line, the whole thing. Never a wipe from one side. Drawn icons and blinking squares still hold each frame 160ms or longer.
5. **Nothing else shifts.** What is coming keeps its place while it is hidden.
6. **Waiting is shown by the world:** the squares fill up and blink. No spinners.
7. **Idle is alive, but quiet:** squares blink every 700ms (1 in 20). Icons do not loop: each moves once as it arrives, then only under the pointer (user, 2026-12-25). One small thing at a time.
8. **Never block on motion.** An input or button works as soon as it is there, and a sign-in or save starts on the click, not after the animation.
9. **Reduced motion** (the system setting): everything is simply there, and nothing blinks or loops.
10. **A scrolling screen fades out in square pixels** where there is more beyond (`web/edge-fade.js`).

## Look

- Background `#EDEDEF`; white cards for what is being asked; a blank grey bar on top.
- Every button has an icon, and the icons animate. Use lots of them.
- Lime pill for yes and go (`#AEF25F`, dark ink), red for no and stop (`#DF2F4A`), a black box for typing (`#0F0F0A`).
- Corners 4px at least.
- Type: Chivo Mono for what is asked and answered. Chivo for the odd word on a button. IM Fell English inside Pages.

## Phone

The same game, rearranged: the squares own the top of the screen and rise, the question sits under them, and the
answers are under the thumb at full width. When the keyboard opens, the squares give up the room.
