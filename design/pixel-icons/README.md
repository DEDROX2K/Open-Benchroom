# Pixel Icons

714 icons, 64 animations, 79 hover motions and 30 cursors on a 7x7 pixel grid.

![Every icon in the pack](images/overview.png)

Sizes: 14, 21, 28, 35 and 42 px, so a pixel of the drawing is always a whole number of screen pixels.

## Use

SVG files are in `icons/<size>/` and `animated/<size>/`. Or use the one-file component, in any setup:

```html
<script src="pixel-icon.js"></script>

<px-icon name="trash" size="28"></px-icon>
<px-icon name="saved" animated></px-icon>
<px-hand state="thinking"></px-hand>
```

- `<px-icon>` shows an icon, or an animation by its name. Icons with a hover motion play it when the button or link around them is hovered. Add `still` to turn that off.
- `<px-hand>` is one hand for the big moments: `welcome`, `waiting`, `thinking`, `loading`, `writing`, `saved`, `done`, `sent`, `error`, `stopped`. Change `state` and it moves there without a jump.
- Add `label="Delete"` when an icon stands alone without text.

[example.html](example.html) shows all of it. [preview.html](preview.html) lists every icon.

Cursors: load `cursors/cursors.js`. The cursor inverts whatever is under it.

## Change

Edit the text drawings in `src/`, then run `node build.mjs` in this folder. `originals/` holds the first 20 icons, 5x5, which are never changed.
