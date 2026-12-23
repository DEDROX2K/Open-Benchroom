# Open Benchroom

The spec is `docs/BUILD_SPEC.md`. Read section 0 (builder rules) before changing anything, and build in the milestone order of section 14: a milestone starts only when every box of the previous one is ticked (`docs/CHECKLIST-v0.3.md` and later).

- Windows 11, Node 24, plain ES modules. No build step, no TypeScript, **no npm dependencies** other than Electron (ask first).
- Network: LM Studio at 127.0.0.1:1234, the local AI relay, and Google (sign-in, Drive `appDataFolder`). Nothing else. No telemetry or update checks.
- Web-first pivot (see `docs/DECISIONS.md`): user files live in Google Drive (`web/drive.js`), not the vault. The vault is only for the local AI relay and legacy modules. Server-side writes stay atomic (`atomicWrite` in `server/core/vault.js`).
- Every feature is a module in `modules/<id>/` with a `manifest.json`. Core (`server/core/`) must work with every module off.
- **Hints are never native.** Hover text (`title=`) is shown by our own bubble in `web/tooltip.js` (mono font, dark); never use `<title>` tooltips, `alert`-style hints or any browser-native tooltip. Writing `title="..."` on an element is fine, the bubble takes it over. Type: everything is mono (`--mono`) except headings (`--head`).
- **Motion is stepped, everywhere.** Every transition and animation uses `steps(3, end)` (the app's official "old machine" motion). Nothing eases smoothly: no `ease`, `cubic-bezier`, springs or JS tweens on the UI. New components, popups and overlays inherit it from the global rule in `blue.css` (page) and the matching rule at the end of `workbench.css` (the task list's shadow root, which the page CSS can't reach); any new shadow root must repeat that rule. The only exceptions are the priority badges' gears (`web/priority-badges.js`) and the row-drag FLIP, both asked for by the user.
- **Animation looks like an old operating system** (user, 2026-12-23): choppy and low frame rate. Drawn animations (icons, cursor, hands) swap whole frames, at most about 6 a second (every frame holds 160ms or longer), with no tweening, fading or gliding.
- **Moving things is one pattern: lift and drag.** Anything the user can move (task rows, sections, columns, calendar chips, and whatever comes next) uses the same visuals and behaviour, spelled out in `docs/DESIGN-SYSTEM.md` ("Moving things"). Never the browser's own drag-and-drop (`draggable`, `dragstart`). Free placement on a canvas is not a move in a list and is not covered.
- **Nothing shifts, and no native scrollbars.** A scrollbar appearing or disappearing must not move anything, and scrollbars are the slim custom ones from `web/ds.css`. See `docs/DESIGN-SYSTEM.md` ("Scrolling").
- **One design system** (`docs/DESIGN-SYSTEM.md`, tokens in `web/ds.css`, live at `#/styleguide`): sharp corners (0, 3px, 4px; circles only for dots; the round end of a row's name and date, `--ds-pill`, is the one exception). Pages are built from the blocks and rows in `ds.css` (`tk-`, the Tasks look), with no white cards (Home, Settings, Calendar, the side panel and the top bar are the exception: quiet, plain, hairline lists, see the design doc), control heights 28/36/44, the type scale, the 4px grid. Don't invent radii, font sizes or heights; `npm test` fails when you do. Never use native controls (checkbox/select/range look, dialogs). A new shadow root adopts `ds.css`.
- Decisions already made are in `docs/DECISIONS.md`; anything else listed in spec section 15 needs asking.
- `legacy/` is the old app, kept only for reference and import. Don't edit it.

Run: `npm start` (Electron app; `electron/` is the shell) or `node server/index.js` (server only, use any browser). Tests: `npm test`.
A mock LM Studio for trying things without a model: `node test/helpers/mock-lmstudio.js 1234`.
