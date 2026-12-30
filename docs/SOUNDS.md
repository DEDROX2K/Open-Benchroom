# Benchroom sound effects

What the app sounds like now (2026-12-29). To hear every sound, open `/sound-bench.html`.

## Rules

- Sounds come from the tonette library **as they are**. No reshaping, no audio files, no other library.
- The app only sets how loud: half of the pack's level, then the user's volume slider (default 60%).
- Nothing sounds by itself or over and over: not the pointer arriving, things appearing, hints or waiting.
- One action, one sound. Keep it soft; game-like jingles are not wanted.

## Presses (by themselves)

button or link `tap` · switch `toggle` · checkbox `check` · radio, tab, option `select` · menu `open` ·
unfolding, closing a folder `expand` · dialog `dialog` · slider `tick` · typing `type`. Turning off or closing plays lower.

## What happens

made `add` · deleted `delete` · undo, redo `undo` · task done `complete` · saved `success` · failed `failure` ·
missing input `error` · caution `warning` · message `info` · copied `copy` · favourite `like` · sent to AI `send` ·
AI answers `receive` · reminder `notify` · picked up `lift` · put down, pasted, pinned `drop` · loading step `progress` ·
switching models `refresh` · AI server lost `disconnect`, back `connect` · signed in `unlock`.

## Paper

A file sliding into a folder `swipe`, then `drop` · a folder opening `refresh` · the pages of a file spreading out
`swipe` · turning or adding a page `shutter` · going into a board and back, with the pixel ripple, `swipe`.

## Materials

Each part of the app has one, so a sound says where you are.

| Part | Feels like | Sounds |
|---|---|---|
| Files, folders, pages | paper | `swipe`, `shutter`, `refresh` (below) |
| Things you move (tasks, cards, blocks) | wood, a soft knock | `lift`, then `drop` |
| Compass | low, slow, lots of quiet | an answer `progress` · fear strength `dialog`, higher as it gets stronger |
| Finishing something | the only chime | `complete` · a fear resolved `achievement` |

## The arrival

The one sound of our own: six soft rising steps (220, 262, 294, 330, 392, 440 Hz; 0, 100, 200, 340, 440, 560 ms).
It plays on Home (once a session), going to Compass, opening notifications, opening Quotes and creating a quote.
