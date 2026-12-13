# Product and UX plan (v2 shell)

## What this app is for
Open Benchroom is a place to **think out loud with several AI voices at once**, privately. You write one thought; chosen voices
(Against, Beyond, Business, your own) answer it side by side on a canvas you can arrange and branch. Around that: workbenches
(tables you fill and compare) and pages (writing). Your files live in your own Google Drive; the AI runs on your computer
through LM Studio. Nothing else is contacted.

The one-sentence promise: *write a thought, see it from many angles, keep everything yours.*

## Who and when
One person, on a laptop, in long sessions. They start with a half-formed idea (most visits), return to something they were
working on (second most), or look for an old file (rare). So the app should open on "what's on your mind?" and make the
last few files one click away.

## Information architecture
- **Home**: the composer ("What's on your mind?" + voice chips) and Recent files. This is where every canvas begins.
- **Library**: Canvases, Workbenches, Pages (one list per kind; pin, rename, delete).
- **Open files** live as tabs along the top, so several things can be open at once.
- **Pinned** and **Recent** in the sidebar for one-click return. **Search** finds any file by name (Ctrl+K).
- **Settings**, **Journal**, **Model** status stay reachable but quiet (footer and top right).

## Layout (from the moodboard)
A persistent left sidebar on every screen: workspace name, a "New thought" button, the nav, Pinned, Recent, account.
Beside it one white panel with a hairline and soft corners holds the open screen. A slim bar above carries the sidebar
toggle, the tabs and the tools. No coloured chrome; colour comes from content (voice chips, canvas nodes) and one cobalt accent.

## Principles
1. **Quiet chrome, rich content.** Neutral warm greys, one accent, hairlines instead of shadows.
2. **One way to do each thing.** One new-thing button, one list style, one row height (36), one control height (32).
3. **Soft but exact.** Radii 6/8/12/16, a 4px spacing grid, SF Pro for text, Chivo Mono only for meta, VCR OSD Mono only for the wordmark.
4. **Show state, never hide it.** Model status in the top bar; save state on each file; AI offline is said plainly.
5. **Keyboard first.** Ctrl+K search, Ctrl+W close tab, Ctrl+Tab switch, PageUp/PageDown pages, G/F/I on the canvas.

## Screens
- **Home**: heading, composer card with voice chips, Send; Recent list below.
- **Canvas**: full-bleed stage inside the panel; title and tools float at the top; composer at the bottom; pages and minimap bottom right.
- **Workbench / Page**: document-style, plain title, no label strips.
- **Settings**: single column of grouped cards.
- **Login**: unchanged (own gradient design).

## Later (not in this pass)
Voices manager (edit/delete), per-canvas voice chips, folders/tags, share links.
