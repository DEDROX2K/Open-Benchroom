# Decisions

Answers to the open decisions in `BUILD_SPEC.md` section 15, and choices made where the spec left room.

## Section 15 (answered 2026-12-10)

| # | Decision | Answer |
|---|---|---|
| 1 | App name | **Open Benchroom** |
| 2 | Quick chat hotkey | ~~PowerShell helper~~ → Electron `globalShortcut` since 2026-12-11 (the helper is kept for the Edge fallback). |
| 3 | Canvas storage | Plain JSON `.canvas` files |
| 4 | Module format | Plain JS with `manifest.json` |
| 5 | Inspector visibility | Collapsed by default |
| 6 | Log retention | 30 days |
| 7 | Logprobs | Not checked yet (needed only for token confidence, later) |
| 8 | Context token limit | Read from LM Studio (`/api/v0/models`, `loaded_context_length`), else set in Settings |
| 9 | Search | Plain text first |
| 10 | Journal encryption | Off |
| 11 | Sync between PCs | Not in v1 |
| 12 | Default mode at open | Launcher |
| 13 | GPU polling | `nvidia-smi` every 1 s, only while sound is on |
| 14 | Voice prompts | First drafts; review before release |
| 15 | Unsaved quick chats | `quick/YYYY-MM-DD.md` |

## Web-first pivot (decided 2026-12-11, supersedes the vault and network decisions above)

The app is now browser-first: it is hosted as static files and keeps the user's files in their own Google Drive. Electron stays as an optional shell around the same web app.

- **Storage**: Google Drive `appDataFolder` (the hidden app folder; scope `drive.appdata`) holds every user file: `*.canvas`, `*.workbench`, `*.page` and `settings.json`. It is called with plain `fetch` against the Drive v3 REST API (`web/drive.js`), not the gapi library. The vault is only used by the local AI relay.
- **Auth**: Google OAuth 2.0 through Google Identity Services (`accounts.google.com/gsi/client`, loaded from Google's CDN when signing in). Single user. The access token lives in `sessionStorage`; expired tokens are renewed quietly where Google allows it, otherwise the sign-in page shows.
- **Hosting**: Cloudflare Pages, static, no build step, serving `web/` from `main` (https://open-benchroom.pages.dev). No server-side rendering.
- **Network**: Google (sign-in, Drive, profile picture) is allowed in addition to LM Studio at 127.0.0.1:1234 and the local AI relay. Still no telemetry or update checks.
- **Sync**: yes, through Drive. This replaces "Sync between PCs: Not in v1" (#11).
- **Local server is optional**: with no server (on the web) the app runs "serverless": no events, modules or model controls. AI features appear only where the relay is reachable.
- **`web/config.js`** holds `GOOGLE_CLIENT_ID` (a public identifier, not a secret) and the Pages URL. It is committed (decided 2026-12-11) so Cloudflare Pages, which builds from the repo, has it. Never put a client secret in it.

## Window shell (decided 2026-12-11)

**Electron** replaces the Edge app window. The spec said "Do not use Electron" and "zero npm dependencies"; the user changed both. Electron is the only dependency. It was picked over Tauri because the backend is a Node server: Electron runs it in-process, while Tauri would need a Rust toolchain, a build step and a bundled `node.exe` sidecar, and on Windows renders with WebView2 (Edge) anyway. What it gives: global hotkey, always-on-top and focus without the PowerShell helper, real window lifetime, and room for a tray and installer later. All page requests to anything but 127.0.0.1/localhost are blocked in the Electron session.

Also: **fresh rewrite** (the old app is kept in `legacy/` and its pages are imported once), and the **brand light theme is the default**, with a dark theme in the `themes` module.

## Interpretations

- **Dry run** runs stages 1–6 and records stages 7–12 as `skipped`, so every run record has all 12 stages.
- **Graph view** switches on below zoom 0.42. Labels show when `zoom / 0.42 > 0.6`, and always for the first thought, the selected node and the hovered node's neighbours.
- **Window profile** (Electron) lives in `%LOCALAPPDATA%\OpenBenchroom\electron` (the Edge fallback uses `...\window`), not in the vault: it is browser state, not user data.
- **Vault location** is remembered in `local.json` next to the app (git-ignored). It holds only `{ "vaultPath": ... }`; everything else is in the vault's `settings.json`.
- **Fonts** (supersedes "system fonts only", 2026-12-13): Chivo Mono and Inter are vendored as latin woff2 in `web/fonts/` (OFL, notes in `docs/third-party/fonts/`); SF Pro is used when the OS has it, since it cannot be bundled. The Google Fonts / Material Symbols link is gone, so the page loads nothing from fonts.googleapis.com.
- **Quick chat** is a right-side panel in the app window, not a separate window (user's choice, 2026-12-11). The hotkey focuses the last used window and opens the panel there.
- **App icon** is `web/icon.svg` (the logo on a blue square); `npx electron scripts/make-icons.js` rebuilds `electron/icon.ico` and `icon.png` from it.
- **No daily note** (2026-12-19): the app no longer makes or opens a document named for today's date (`web/daily.js`, its Settings toggle and the "Today's note" menu items are gone). The Journal module is separate and unchanged.
- **Icons** (2026-12-19): Kubai Icons (icons.kubai.design, MIT), line style, solid tint, chosen by the user; the pixelarticons set and the pixel cursors are gone. Only the icons in use are copied into `web/icons.js` by `scripts/vendor-kubai-icons.js` (same app icon names, so call sites didn't change); licence in `docs/third-party/kubai-icons/`. Earlier entry, superseded: pixelarticons (pixelarticons.com, MIT), chosen by the user, with matching pixel cursors. Only the icons in use are copied into `web/icons.js` and `web/pixel.css` by `scripts/vendor-pixelarticons.js`; licence in `docs/third-party/pixelarticons/`.
- **Home layout** (user's reference, 2026-12-11): a sidebar (search, Canvases/Journal switch, a tree with counts: canvases grouped by mode, journal days by month) and a main column with the sections in spec order. Search lives in the sidebar. Model status moved from the footer to the home header; the vault path is at the foot of the sidebar.
- **Visual language** (user's nodes-view design, 2026-12-11), used on every screen:
  - A title bar drawn by the page (the Electron window has no native one): a cobalt logo block that goes home, a mono tab for each open canvas (and the journal or settings), a + for a new canvas, tool buttons (journal, quick chat, settings), and three square window buttons in cobalt tints. Open tabs are kept in localStorage. Ctrl+W closes a tab, Ctrl+Tab moves between them. A plain browser shows the bar without window buttons.
  - Thoughts are shapes (`web/shapes.js`): the first thought a black disc of dots, your thoughts blue rings, replies red sparkles, notes grey squares, and each voice or lens on a canvas its own shape (trefoil, star, diamond, petal) in its own colour.
  - Highlight labels: a solid block of colour behind each line of text, like iOS text backgrounds. Used for node labels, card headers, headings and chat names.
  - Links are thin grey octilinear traces (straight, 45°, straight). The canvas is light grey with no dot grid. Cards are white with hairlines and 2–4 px radii. Brand blue (#000DC0) is the main action colour.
  - Scrollbars are thin rounded thumbs with no track.
- **Window lifetime**: in Electron the app quits when the last window closes, once running requests finish. (The Edge fallback still uses the heartbeat: the server exits 20 s after the last window closes, or after 10 minutes with no heartbeat.) **Quit** (power button in the title bar, Ctrl+Q) stops everything at once, after asking if replies are still being written. Quitting leaves the model loaded in LM Studio; the Model screen has Unload. (2026-12-11)
- **Model screen** (`#/model`, core): starting LM Studio and loading the model runs as a background job (`server/core/modelStarter.js`, using `lms`), shown step by step with LM Studio's output, because loading takes minutes on this PC. (2026-12-11)
- **Retries**: 500 and 503 are retried with backoff 1, 2, 4, 8, 16 s. A refused connection is not retried; the model state becomes `offline` with the start-up hint.
- The spec's v0.8 rename of Ezuthu → Open Benchroom was done first, at the user's request.
- **Blue Screen redesign** (user, 2026-12-13): one theme, background #1D2159, letter-spacing -0.05em, Chivo Mono + SF Pro/Inter, square corners, **no shadows** and **no rotation**; every transition and animation uses stepped timing (`steps()`) like old machines. Focus is a dotted rectangle that steps outward on controls only, never in the document editor or the chat box. Tokens and components live in `web/blue.css`; `dark.css` and the themes module are retired. Five screens: Home, Settings, Canvas, Document, Workbench; Ctrl+K menu replaces tabs and rail.
- **Documents are Markdown** (2026-12-13): new documents are `.md` files in Drive, edited with Milkdown Crepe. Old `.page` files convert on first open and the original is kept as `.page.bak`.
- **Dependency exception: Milkdown** (user said "run it", 2026-12-13): Crepe 7.25.0 is bundled once by `scripts/vendor-milkdown.js` (dev-time npm + esbuild in a temp dir) into `web/vendor/milkdown/`. Nothing is added to `package.json`; licences in `docs/third-party/milkdown/`.
- **Canvas** (2026-12-13): the chat box is a window at the canvas origin; new thoughts and replies are placed in rings around it and around the node being answered (`web/canvas/layout.js`, used by the browser and by `server/core/canvasSink.js`). Links are thin straight lines; the Inspector side panel is kept (button in the top bar, key I).
- **Memory, prompts, cost, tags, phone** (2026-12-13): the memory file is a normal Drive document called `Memory.md`; the page sends its first 6000 characters as `memory` with each AI request and the pipeline adds it to the system prompt (`memory` source). Saved prompts and token prices live in localStorage (`web/prefs.js`). Replies keep `generation.usage` (prompt/completion tokens from the model). Auto-titles and tags are keyword-based (`web/autotag.js`, no model call); tags are stored in Drive `appProperties`. The phone layout is CSS under 700 px plus pinch zoom on the canvas.
- **Look, sound, workbench, documents round** (2026-12-13): accent presets and a hidden paper theme (type "paper" in Ctrl+K) live in `web/look.js`; sound effects are the Mechanical set from UI SFX (CC0, `web/sfx`, off by default); a typed boot screen runs once per session; a pixel mascot reacts to the model; empty states are pixel art (`web/pixelart.js`). Workbench gained list/calendar views, label filter, collapse all, drag between groups, canvas node to task (`web/tasks.js`, group "From canvases"), and a bell with a notifications panel plus opt-in desktop reminders (`web/notify.js`, digest of dated tasks in localStorage). Documents gained word count, focus mode (Ctrl+Shift+F), a daily note (`web/daily.js`), model slash commands and two side chat panels (`web/doc-chat.js`, `web/aichat.js`). Document chat runs through a private in-memory scratch canvas on the local app, like Drive canvases do. The Milkdown bundle now also exports `editorViewCtx` and `parserCtx` (re-run `scripts/vendor-milkdown.js`).
- **Tabs, text and icons round** (2026-12-14): Ctrl+Tab / Ctrl+Shift+Tab / Ctrl+PageUp/Down, Ctrl+1..9, Alt+1..9, Ctrl+Alt+arrows, Ctrl+W and Ctrl+T work on the bar tabs (the desktop app forwards Ctrl+W to the page, `electron/desktop.js`; a web browser keeps Ctrl+Tab/W/T for itself, so Alt+digits and Ctrl+Alt+arrows are the fallback). The close X and three-dots icons are drawn in `scripts/custom-pixel-icons.js` because the pixelarticons ones were too thin. Text you read gets a character-snapping pointer box and an accent-coloured selection with a "Reply to this" action (`web/textfx.js`); the reply quotes the selection as a blockquote in the question.

- **Sound, shortcuts, selection** (2026-12-19): sound effects now come from ruido (ruido.ana.sh, MIT, vendored in `web/vendor/ruido` by `scripts/vendor-ruido.js`, no audio files) and are on by default; the switch is at the bottom of the left panel and in Settings (stored as `benchroom.sound2`). The old UI SFX files are gone. All shortcut hints and the Ctrl+K, Ctrl+, and Ctrl+Shift+F shortcuts were removed; only the tab shortcuts remain (Ctrl+Tab, Ctrl+1..9, Ctrl+W closes the current tab and never the app, Ctrl+Shift+T reopens the last closed tab, as in AirPaste). Text selection is the browser's own, in soft blue.

- **Link previews** (2026-12-20): a link pasted into a task description (workbench notes) shows a card with the page's picture, title and description, like AirPaste. The Open Benchroom app on this computer reads the page (`GET /api/preview?url=`, `server/core/linkPreview.js`), so this is the one place the app talks to websites in general, on the user's say-so. Limits: public http(s) addresses only (private, local and link-local addresses are refused, including after redirects), no cookies or credentials, 6 s timeout, 600 KB of page, pictures up to 700 KB handed to the page as data URLs (the browser tab never contacts the site), cached for an hour. No new packages: the page is read with plain code, not `open-graph-scraper` and `cheerio`. The card list is `web/linkpreview.js`, turned on per editor with `mountEditor(..., { previews: true })`.

- **Names** (2026-12-20): what the app calls its things changed. Workbench is **Tasks**, Document is **Pages**, Canvas is **Board**, Journal is **Daily notes**. Only the words people read changed. File extensions (`.workbench`, `.canvas`, `.page`/`.md`), routes (`#/workbench/…`, `#/canvas/…`), module ids (`journal`), API paths and code names stay as they are, so nothing already saved or bookmarked breaks.
- **Material 3 Expressive** (2026-12-20): `web/m3.css`, loaded last, restyles the app's own screens (Home, Pages, Settings, menus, dialogs, buttons, chips, the search field) with M3 colour roles on the cobalt, a 4/8/12/16/28/full shape scale, 40px pill buttons that morph to a 12px corner on press, and one emphasized easing. The Tasks table and its drawer (their own shadow root) and the Board's cards keep their look.

## Unified foundations (one accent, one type, one radius scale)
- One accent: the brand blue `#000DC0`. The old green `--hot` is now blue by default (`--on-hot` gives the text colour on it); the Settings accent swatches still work, `green` saved settings map to blue.
- UI text is sans; mono stays only for code, key hints, the context inspector and ASCII art. No forced uppercase labels. Radii snap to 2/4/8/12/16/28/pill; retro `steps()` transitions use the Material easing.
- The Tasks table keeps its own mono look on purpose (decided earlier), the Board keeps its notched cards.

## Tasks table: width follows the text, Cost and Number columns
- Each section's name and Status columns are as wide as their longest text (name capped at 460px, status at 240px) and ease to a new width over 0.45s when text is added, instead of filling the page. Widths are CSS variables on the section; no widths are saved in the file.
- The + button before the AI button adds or removes the optional Cost and Number columns (`colOrder` may now hold five entries; `cost` and `number` are numbers on each task, kept when a column is hidden). The summary row shows their totals.
- Cut-off text (task names, section name, label chips, figures) slides sideways while hovered.
- The retro stepped easing in the Tasks stylesheet is gone; transitions use the Material curve.

## The AI in documents (2026-12-20)

- **Name**: the document AI is called **Riddled** (margin notes, the "Tell Riddled" bar). The canvas mascot keeps its name.
- **Purpose**: it makes the writer think better; it does not think for them. In the margin it asks the question that exposes an assumption, points at what was missed, or says where something doesn't add up. It does not hand over answers or rewrite the page unless asked to explain, and then it ends with a question that checks understanding. Diagrams show the writer's own idea, with a "?" where a step seems missing.
- **Quiet by default**: "Thinks with you" reads a paragraph after a 5 s pause and replies PASS (nothing shown) unless something doesn't add up; "Waits until you ask" speaks only when asked. The rules are `RULES` and `AUTO_RULES` in `web/margin-model.js`.
- Notes are stored in the page's Markdown as a trailing `<!--benchmate:{…}-->` comment (the tag name is kept so saved pages keep working).

- **Hints**: hover hints are always the app's own bubble (`web/tooltip.js`), never the browser's native tooltip. The whole app is mono except headings.
- **Motion** (user, 2026-12-21): stepped three-frame motion (`steps(3, end)`) is the official animation for the whole app, a rule for every new component. Exceptions: the priority badges' gears and the row-drag reorder.

- **Design system (2026-12-21)**: sharp edges (3px / 4px, circles only for dots), three control heights (28/36/44), a six-step type scale, a 4px spacing grid, `steps(3)` motion. Tokens and components in `web/ds.css` (loaded last, also adopted by the task list's shadow root); reference at `#/styleguide`; rules in `docs/DESIGN-SYSTEM.md`; `test/design-system.test.js` enforces radii and font sizes. This supersedes the earlier pill and round-button shapes of the task list reference screens.

- **Pages redesign** (user, 2026-12-22), replacing "The AI in documents": the name Riddled, the bar above the title, the "Thinks with you" mode and the automatic reading are gone; nothing is sent to the model until the writer asks. Selecting words opens a menu (Question, Explain, Reply) in the user's shape, and the answer is a mono note in the left or right margin, joined to those words by a line. Three faces: old-style serif headings, sans body, mono replies. Saving keeps a draft on the computer, retries, and keeps the other version as a second file when the page changed elsewhere (`web/page-store.js`). AI edits from "/" are shown with Accept and Discard. Chat, find, outline, width, export and delete are in the page menu. All page styles are in `web/page.css`.
- **Next words** (user, 2026-12-22): a "Suggest" toggle on top of a page, off until turned on. While it is on, each pause at the end of a line shows three continuations of 1 to 7 words fanned out from the cursor; Tab takes the middle one, Alt+1 to 3 or a click any of them. `POST /api/suggest` (`server/core/suggest.js`, also a relay route) makes one short completion with no run record. On a computer only.

- 2026-12-22: The Tasks page has its own shapes (pill names and dates, a diamond column button, a pointed cost tile, a different empty shape per column). Asked for by the user as a custom design outside the design system; they live in `web/tasks-custom.css`, which the corner-radius test skips.
- **Page Inspector** (user, 2026-12-22): an "Inspector" toggle on a page opens a side panel showing how a margin note was made: Tree (the model's thinking as branches, growing as it writes), Words (each word with what else it nearly said) and Sent (the request in parts). While it is open, margin requests are streamed and ask for word odds, with at least 2400 tokens of room; closed, nothing changes. Notes keep their `runId`. On a computer only.
- **Margin replies** (user, 2026-12-22): asking for ideas must give new ideas. The diagram instructions and example are sent only when the writer asks for a drawing (the small model drew the example whatever it was asked), so notes no longer add diagrams on their own.
- **Notes on a phone** (user, 2026-12-22): phones can't ask the model but can read its notes. Noted words are underlined; tapping them, or the "Read notes" pill, opens a bottom sheet with the note, swipe or arrows for the others, and Copy. Read only (`web/notes-phone.js`).
- **Think switch and "/" questions** (user, 2026-12-22): a "Think" toggle on a page decides whether the model reasons first, for notes, questions, chat and rewrites (the Inspector no longer forces it). A line starting "/ " (or "/" and three words) is a question: Enter takes it out of the page and asks it in the chat on the right, the cursor staying in the writing. The paragraph above goes along as context on the first question, or when the question points at the page. On a computer only.
- **One ⋯ menu for every file** (user, 2026-12-22): pages, boards and tasks have the same button top right, ending in "This file" (favourite, duplicate, download, print, delete; `web/file-menu.js`). Fit, Graph and Inspector moved from the board's top bar into it (keys unchanged). Boards gained Find (Ctrl+F) and an outline download, tasks Find (Ctrl+F) and a CSV download. Boards have no Print.
- **Pages read like a wiki** (user, 2026-12-22, from a Confluence reference): white page; a header (breadcrumb, saved and edited, toggles, ⋯, initials) and a formatting bar stay on top; byline with reading time and Listen (only a voice installed on the computer). Panels are Markdown quotes starting ℹ️, ⚠️ or ✅. No underline, colour or alignment: Markdown has none.

- 2026-12-22: Task tables have fixed column widths, the same for every section folded or open (the "Widest task name" setting is gone). Sections move by a drag handle, with the same lift and slide as a task row.
- **BlockNote trial** (user, 2026-12-22): `/trial.html` tries BlockNote (MPL-2.0, vendored by scripts/vendor-blocknote.js, no xl packages) before it replaces the Milkdown editor on Pages. Saved in the browser only. No emoji picker and no picture-by-address: both would fetch from the web. Code snippets (Shiki, 14 languages, own menu), subscript and superscript, and tabs (our own blocks) are in the trial. Mouse cursors are the system's own for now (web/cursors-native.css).
- **Several chats beside a page** (user, 2026-12-22): a tab per chat, each with its own voice and memory; new, minimise (kept) and delete (second press). Saved per page in this browser only, not in Drive.
- **Pages run on BlockNote** (user, 2026-12-22): the file stays Markdown; the exact blocks ride in the hidden sidecar comment with a fingerprint of that Markdown, and the Markdown wins if they differ. Before first writing over an older page, a copy is kept as `<title>.before-new-editor.bak`. Canvas and task notes still use Milkdown.
- **Calendar** (user, 2026-12-22): EventCalendar (MIT) vendored in web/vendor/eventcalendar. Blocks live in one Drive file, `Calendar.calendar`, merged block by block on save. Each records planned time, timed seconds and when it was done; tasks now record `doneAt`. Reminders only while the app is open; Google Calendar sync is not built.
- **The Tasks look is the app's look** (user, 2026-12-23): grey title blocks and bars, rows with a round-ended name and a solid colour block, no white cards. It replaces the Material 3 restyle and the "no pills" rule for row names and dates. Shared classes are `tk-` in `web/ds.css`. Home moved first: Today (overdue and due tasks, today's calendar blocks, tick to finish), Favourites, then every file. The poster and Sign out left Home (Sign out stays in Settings). Settings followed the same day: tabs with a search, one row per setting with its help behind a ?, and the Model screen folded into its AI tab (#/model goes there). Calendar followed, with the same behaviour: blocks for day heads and hour cells, tasks to schedule as round-ended names, the week below them. The sidebar, tabs, Pages and Board chrome are left. Later the same day, after seeing it, the user ruled that Home must not look like Tasks or any file: it is now a front page with previews of the latest three files, then Today and All files as plain lists. Favourites became a "Starred" filter. The side panel, Settings, the top bar and Calendar followed the same quiet style; only Tasks keeps its own look.

- **Pages have one header row.** On a computer the formatting bar floats under the selected words (the model menu opens above them); blocks are inserted with "/" and undo is Ctrl+Z. A phone keeps the bar at the top.
