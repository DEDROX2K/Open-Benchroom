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
- **Icon choices, by the user (2026-12-23):** pages use the notebook, settings the globe (public), chat the ai-explain mark; the New buttons add a plus to the type's drawing. Daily notes has no entry in the side panel or palette for now (it needs a different icon first). The page byline has no name or avatar. Saving alternates the walking hand and the model bars. The bell alternates with an eye while something new waits. The editor's text tools wear our icons.
- **The cursor wears the state** (user, 2026-12-23), replacing the second hand beside it: loading cycles heart, walk, loading, connected hands, watch; an AI button shows look-up; a create button shows done-clap, played again when done; an AI answer ends with ai-translate. Finished beats hover beats loading.
- **Finished and loading** (user, 2026-12-23): "done" is sparkles, at once, not the clap or the coin (the clap stays on hovering a create button). The loading cursor shows at once, including on going to another screen, over text too. In the side panel the files carry the type icons; Pages, Tasks and Boards are bold words.
- **Cursor priority** (user, 2026-12-23): a text box comes first (the typing bar, no animation), then "finished", then loading, then hover pictures. A picture's click point is its middle.
- **Page tidy-ups** (user, 2026-12-23): no initials in the page header; the writing hint is pale and shows only the first two times a page is opened; notes from the model are dragged by their heading; heading levels 4 to 6 are 20, 18 and 16px.
- **One floating chat** (user, 2026-12-23): chats belong to the app, not to a page; a button on a pixel round sits bottom right on every screen; the window follows the user's design (title, talk, one box with a green Send), and words selected anywhere are quoted into the chat in front. It replaces the Chat button in the page bar.
- **Grey background, always** (user, 2026-12-23): the app, pages and tasks are on #EDEDEF, never pure white. A rule.
- **No loading cursor; a plain chat** (user, 2026-12-23): the cursor no longer cycles pictures while something loads. The quick chat has no characters, is given the whole open file (page, task list or board), and can be resized from its top and left.
- **Writing tools are not pixel** (user, 2026-12-23): the page's tool row alone uses the earlier line icons (`web/doc-icons.js`) and the editor's own. The byline sits above the title. Quick chat has no header: one conversation and a clear button.
- **Popups close as they open** (user, 2026-12-23): the same stepped motion backwards (`vanish` in `web/ui.js`), and the button that opened one closes it.
- **Label icons; one tool row** (user, 2026-12-23): a label can carry an icon of your choice (left of its name; colour is on the right). The page's tool row is one centred run of 28px controls with one look, groups parted by hairlines.
- **Icons speak and react** (user, 2026-12-23): hover motions, press reactions, a waiting hand beside the pointer, hands on empty, loading and saved states, status pictures, and picture-only switches and view buttons. Rules in docs/DESIGN-SYSTEM.md ("Icons that move").
- **The icon pack lives in the repo** (user, 2026-12-27): draw in `design/pixel-icons/src/`, run `node build.mjs` there, then `node scripts/vendor-pixel-icons.js`. It was copied from a folder beside the repo, which was older than the app: the New page, tasks and board drawings and four animations were restored from the app. Before and after of the weak icons redrawn that day: `design/pixel-icons/compare.html`. The writing tool row still uses line icons.
- **Pixel icons and cursor** (user, 2026-12-23): our own Pixel Icons pack (7x7 grid) replaces Kubai Icons, copied into `web/icons.js`, `web/icons.css` and `web/pixel-cursor-shapes.js` by `scripts/vendor-pixel-icons.js`. Icons show at multiples of 7 (14 for most). Model status: bouncing bars when loaded, error badge when not loaded, spinner and dots taking turns while loading, offline-model when LM Studio is off (this replaces the still icons). The mouse pointer is the pack's negative overlay (`web/pixel-cursor.js`); the system pointer stays if it cannot run. Supersedes the entry below and the system cursors noted under BlockNote trial.
- **Icons** (2026-12-19): Kubai Icons (icons.kubai.design, MIT), line style, solid tint, chosen by the user; the pixelarticons set and the pixel cursors are gone. Only the icons in use are copied into `web/icons.js` by `scripts/vendor-kubai-icons.js` (same app icon names, so call sites didn't change); licence in `docs/third-party/kubai-icons/`. Earlier entry, superseded: pixelarticons (pixelarticons.com, MIT), chosen by the user, with matching pixel cursors. Only the icons in use are copied into `web/icons.js` and `web/pixel.css` by `scripts/vendor-pixelarticons.js`; licence in `docs/third-party/pixelarticons/`.
- **Home layout** (user's reference, 2026-12-11): a sidebar (search, Canvases/Journal switch, a tree with counts: canvases grouped by mode, journal days by month) and a main column with the sections in spec order. Search lives in the sidebar. Model status moved from the footer to the home header; the vault path is at the foot of the sidebar.
- **Visual language** (user's nodes-view design, 2026-12-11), used on every screen:
  - A title bar drawn by the page (the Electron window has no native one): a cobalt logo block that goes home, a mono tab for each open canvas (and the journal or settings), a + for a new canvas, tool buttons (journal, quick chat, settings), and three square window buttons in cobalt tints. Open tabs are kept in localStorage. Ctrl+W closes a tab, Ctrl+Tab moves between them. A plain browser shows the bar without window buttons.
  - Thoughts are shapes (`web/shapes.js`): the first thought a black disc of dots, your thoughts blue rings, replies red sparkles, notes grey squares, and each voice or lens on a canvas its own shape (trefoil, star, diamond, petal) in its own colour.
  - Highlight labels: a solid block of colour behind each line of text, like iOS text backgrounds. Used for node labels, card headers, headings and chat names.
  - Links are thin grey octilinear traces (straight, 45°, straight). The canvas is light grey with no dot grid. Cards are white with hairlines and 2–4 px radii. Brand blue (#000DC0) is the main action colour.
  - Scrollbars are thin rounded thumbs with no track.
- **Window lifetime**: in Electron the app quits when the last window closes, once running requests finish. (The Edge fallback still uses the heartbeat: the server exits 20 s after the last window closes, or after 10 minutes with no heartbeat.) **Quit** (power button in the title bar, Ctrl+Q) stops everything at once, after asking if replies are still being written. Quitting leaves the model loaded in LM Studio; the Model screen has Unload. (2026-12-11)
- **AI harness** (user, 2026-12-28): our own small tool loop on LM Studio's `/v1/chat/completions` tool calls, no agent framework or new library. Order: better chat (streamed replies, stop, meter, model pick), looking things up, making changes (each as a card to accept; no delete tool), search by meaning with the local Nomic embedding model. No web search.
- **Lookups and additions** (2026-12-28): plain rules (`web/ai-intent.js`) decide what a message looks up or adds. Left to choose its own tools, Gemma 4 E4B was right about 6 to 14 times in 16 and differed between runs, so it only words additions (`/api/pick`, one forced tool; days and times are read from the message). `web/ai-tools.js` reads; `web/ai-actions.js` and `web/ai-apply.js` add a task, calendar block or board card, only after the user presses Add. Nothing changes or deletes. Private boards and Compass are never looked at.
- **Search by meaning** (2026-12-28): `/api/embed` (`server/core/embed.js`) uses the local Nomic model; passages and their numbers are held in memory only, never written. Without an embedding model the search goes by words.
- **Worked out by the app** (user, 2026-12-28): "Plan my day", "how is my week", "what can you do" and requests to change or delete are answered without the model (`web/ai-day.js`, `SAY` in `web/ai-intent.js`): overdue, due and meetings listed exactly, hour blocks offered between 9:00 and 18:00 on one card. Written dates and repeats are read by `web/ai-dates.js`; "every Monday" becomes a repeating calendar block.
- **Model download** (user, 2026-12-28): Settings → AI offers to fetch the one model (Gemma 4 E4B OBLITERATED, Q4_K_M) with LM Studio's own `lms get`, so LM Studio is still needed and the app itself talks to no new host; LM Studio downloads from Hugging Face.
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

- **Sounds are tonette now** (user, 2026-12-25): replaces ruido below. The engine only is vendored in `web/vendor/tonette` (`scripts/vendor-tonette.js`), not an npm dependency, and without its React parts, panel or update check. Every sound is tuned down about nine semitones, cut above 1.6 kHz and kept quiet; each moment has its own (`web/sound.js`).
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

- **The Pages toolbar row stays** (user, 2026-12-23): formatting, inserts and undo/redo sit in a row under the page header, on computer and phone. The floating bar that replaced it for a while is gone.

- 2026-12-23: **Tasks on a phone is compact** (the user's design). The app's top bar is hidden there; the Tasks header is back, name, notifications and menu (List/Calendar, Filter and Collapse all are in the menu). Rows are 24px with 11px type and show every column side by side; the list swipes sideways. Sizes live in `web/tasks-custom.css`, so this is outside the design system.
- **Improve and paste actions in Pages** (user, 2026-12-23): "Improve" sits beside the selection popup with a dropdown (formatting, spelling, style, shorter, longer, translate); the old words go grey while the rewrite arrives and nothing changes until Accept. After a paste: improve, fix spelling, or paste as rich text, Markdown or plain text. Computer only, since phones cannot reach the model.
- **AI review in Pages** (user, 2026-12-23): a button at the left of the toolbar row asks the model for up to 6 changes, listed in the side panel; each is accepted or dismissed, and clicking one highlights its words. Computer only.
- **Table size grid** (user, 2026-12-23): the Table button opens a 10 × 5 grid; the picked columns share the page width. "Table" in the / menu still inserts the default table.

- 2026-12-23: **Tasks sizes and the phone's floating bar** (the user's asks). The page menu has Small, Medium and Large, remembered separately for phone and computer. A phone has a dark floating bar at the bottom (quick find, filter, collapse all) with 12px corners, from the user's wireframe. The browser's bar colour is #EDEDEF.
- **Tabs frame** (user, 2026-12-23, their three states): no border at rest, grey with a "Tabs" label on hover, blue with a toolbar (alignment, tab options, duplicate, delete) when selected. Pressing the space around the tabs selects the block. The round tab pills use --ds-pill, as the user drew them.
- **Code blocks** (user, 2026-12-23): a plain grey box with line numbers and no header bar, with the same three states as tabs; language, copy, duplicate and delete sit in the toolbar shown when selected.
- **Compass** (user, 2026-12-23): a second, integral side of the app, on web, desktop and phone. It slides in beside Benchroom under the same top bar, and its alerts share the notifications panel (only while the app is open). Screens are in `web/compass/` (so the hosted app has them); `modules/compass/` holds the manifest, the on/off switch on a computer and the model routes. Writing is saved as ordinary Markdown pages, actions as tasks; cycle dates and card choices are one small Drive file, `Compass.compass`, like the calendar's. A stage marked done stays done when edited. Reflection cards are private (the app has no sharing). Compass uses whatever model is loaded. Self-harm words are matched on the computer (English only) and never sent to the model.
- **Colour panel** (user, 2026-12-23, their picture): the "A" in the toolbar opens 30 text colours, 10 highlights and "Remove highlight", replacing the stock colour menu.
- **No conversation logs** (user, 2026-12-23): prompts and replies are never written to logs. Request logs, context packets and saved run records (spec sections on logging and the Inspector) are gone; the Inspector shows only the runs held in memory since the app started. `logs/app.log` stays for development and holds no conversation. `logs/` is left out of backups. Overrides the spec.
- **Compass plays like a game** (user, 2026-12-24, their pictures): the way into Compass is not an app screen. Things appear one at a time and each answer brings the next, with more motion than the rest of the app (still stepped). The top bar goes blank and grey. First two steps: "Do you have strict 30mins…?" (no timer) and the name. Its pill and 12px buttons (`--ds-r-game`) are only for this. More screens to come from the user.
- **Compass game rules** (user, 2026-12-24): no instant pop-in (expand, word by word), an animated icon on every button, filled squares blink slowly at random, corners 4px at least. See CLAUDE.md.
- **The whole app gets the game feel** (user, 2026-12-24): the rules and the reasons are in `docs/GAME-FEEL.md`. The sign-in page is the second screen made with them (`web/login.js`); `signin-art.svg` and `signin-button.svg` are no longer used.
- **The way into Compass after the name** (user's pictures, 2026-12-24, `web/compass/onboard.js`): what you will write about (tick the phone box, then hold to enter), then the timeline, then Compass. The deadline shown is a month from today; it is not saved and does not start a cycle.
- **Compass home** (first pass, 2026-12-24, `web/compass/home.js`): the story (past, present, future) and the user's draft list of spaces, grouped. Spaces are not built and not final; each says so. The old home screen is gone; its stage reflections show under the story shapes.
- **4px is the smallest corner** (user, 2026-12-24): every box in the app. The squares of the game screens are 23px.
- **Loop map** (user's picture, 2026-12-24, `web/compass/loopmap.js`): the first space built. Rows live in `Compass.compass` (`loops`). Collapse shows the habits only. The home lost its card-and-squares strip; spaces not built yet say Soon.
- **Trait calibration** (user's pictures and "Trait calibration" page, 2026-12-24, `web/compass/calibrate.js`): since 2026-12-25 sixty statements over thirty facets (the user's longer page), one at a time in five stops of twelve with a rest between, each facet with a colour and a place on the body (`body.png`, cut from the user's drawing), an optional written why, then the trait chart, patterns, faults and virtues. Nothing advances by itself, so there is time to write why. Saved in `Compass.compass` (`calibration`); nothing is sent to the AI.
- **Sector grid** (user's "Life sector audit" page, 2026-12-24, `web/compass/sectors.js`): eight parts of life one at a time, now and ideal side by side with ten squares each to rate (no native slider, nothing pre-rated), one step a week; a board of squares fills as you go, then the whole grid with widest gaps, steps and Copy summary. Saved in `Compass.compass` (`sectors`).
- **Life timeline, the chart alone** (user's design, 2026-12-31, replaces the 2026-12-27 cards and side panel): thin lines with arrow ends, points and hatched stretches, tags joined by thin leaders (drawn by the chart, not `web/wires.js`, as the design shows them), the range buttons in the header, Collapse, the star (still does nothing) and Select Range above the ruler. A moment is written in its tag; the round handle opens colour, shape and dates. Tags place themselves and can be dragged (`tag` on the moment). The timeline has a name (`title`). One line to begin. Pictures inside points are no longer drawn (the data is kept).
- **Life timeline** (user's pictures, 2026-12-25, `web/compass/life.js`): lines of years from the year you were born (asked once; shown as your age in the top bar). Two lines to begin, up to eight. Click for a moment, drag for a stretch, drag to move, drag a stretch's ends to resize; shapes, icons and colours (grey until chosen); written on in the white space above the line, no box; Escape removes (no buttons); titles show unless Collapse, and crowded ones wait for the pointer. Ranges: all, past 3, 5, 10, custom. The star button does nothing yet (the user will say). Saved in `Compass.compass` (`timeline`).
- **Loading screen** (user's picture, 2026-12-25, `web/loading.js`): one for the whole app, titled with whatever is loading; light for now, dark when the app gets a dark mode. The app is quick, so it shows only on a real wait (starting up after sign-in; a Compass screen whose files aren't here yet) and, briefly, when going from Compass back to Benchroom.
- **Fear** (user's pictures, 2026-12-25, `web/compass/fear.js`): recorded in three stages, each part showing once the one before is written (the heading brings the kinds, the description the heat 1 to 5, the heat the body question). Then "five minutes after", what makes it weaker and stronger, and a downward chain whose lower boxes stay faint until the one above is written. Registered fears make the list (search, expand, change, remove with Undo). Saved in `Compass.compass` (`fears`); a half-written one is picked up again; the crisis check runs on what is written, as elsewhere; nothing is sent to the AI.
- 2026-12-25 (user): Home, Settings and the board are redesigned from Compass's design language. They replace the quiet hairline look for Home and Settings.
- 2026-12-25 (user): the custom text selector (the box snapping to letters, and the outlined selection with corner ticks) is deleted. Selection is the browser's own.
- 2026-12-25 (alpha): no model is set by default. The app uses whatever LM Studio has loaded; a saved choice is kept.
- 2026-12-26 (user): the brand is a combination of colours, with #14D3A8 (ink #06503F) for primary buttons and #06705A for accent text and outlines; cobalt is gone. No accent colour setting: the UI is custom made.
- 2026-12-26 (user): new logo, a black head with a round eye (web/logo.svg). The bench with five people is retired. App icons put it on #14D3A8.
- 2026-12-26 (user): the app is named **Benchroom** (not Open Benchroom); folders, file names and addresses keep the old spelling. The logo is a head whose eye changes shape in a loop (web/logo-anim.js); the shapes may change now and then. No box behind the logo.
- 2026-12-26 (user): the loading screen shows for 2 seconds on the first visit only. The website scrolls normally and what has been built stays built: no leaving animation between slides (tried, rejected). The four eyes share one centre (docs/brand/eyes.svg).
- 2026-12-26 (user): the head's eye changes every 4 seconds. On the website the two sides are one centred switch with round ends; the loading screen covers the first switch from Compass back to Benchroom only (app too). The opening note slides left and right as one piece, the one place a side-to-side move is wanted.
- 2026-12-26 (user): website: eye for Benchroom and a straight-edged compass for Compass (app switch too), a raised hand on "Open the app", a drawing on each opening note; Pages, Tasks and Board show animated frames instead of screenshots and cards; far less text; the "Your AI" screen is hidden; each opened question has its own colour; the logo has no rounded corner.
- 2026-12-26 (user): the website shows the app itself, not made-up stand-ins: screenshots, and for Tasks the real app with sample files, built into site/app/ by scripts/site-app.js. Compass has its own first screen. The side switch shows drawings; names open after 5 s for 10 s. A volume slider under the sound button; all sounds twice as loud.
- 2026-12-26 (user): every writing box is the Pages editor (web/writer.js). Task notes and board cards use it now; the older Milkdown embed (web/editor.js) is removed.
- 2026-12-26 (user): six default statuses (On hold, Thinking on it, Stuck, Working on it, Done, 50% done). A dragged column's lines trail one behind the next after the pointer.
- 2026-12-26 (user): screen heads and bands run edge to edge, no side padding, on every page. File colours: plans green, tasks #FFAC2F. Delete buttons show a bin; x is for closing only.
- 2026-12-26: the app has light and dark (user). It follows the computer until chosen (top bar, or Settings → Look). Dark is made at run time from the light stylesheets by `web/theme.js` (greys swap lightness, colours stay), so there is no second set of CSS; write new styles for light and check them in dark. Printing stays white.
- 2026-12-26 (user): one calendar of our own (web/calendar-view.js) on every screen; EventCalendar is no longer loaded.

## Android app (2026-12-27)

The APK is a Trusted Web Activity: the same web app, full screen, run by the phone's browser (a WebView would not allow Google sign-in). Source in `android/`, built by `node scripts/apk.js` with the Android SDK and the JDK that Android Studio installs: no Gradle, no libraries, no downloads. Package `app.benchroom.twa`. The release key lives outside the repository (`~/.android/benchroom-release.p12`) and must be kept: without it installed apps cannot be updated. `web/.well-known/assetlinks.json` names the key and must be published.
- 2026-12-27 (user): the model loading screen is their pipe-and-tank design (web/model-stage.js): the pipe pinches and the tank fills on load, the same backwards on unload, open and grey with no model.
- 2026-12-27 (user), phones: no plus in the top bar; Home has a filter (sort and file type) where Import was; Compass screens keep home, the light switch and the bell. The Habit loop opens a new row only from "Add a habit" (every size).
- 2026-12-27 (user): rows you add follow one rule (docs/DESIGN-SYSTEM.md, "Rows you add"). Fear stages are three icon cards with their names on hover.
- 2026-12-27 (user), Fear: no rating while recording; 1 to 5 (no flame) sits under the last questions. The "five minutes after" question is gone. Header carries the fear's name past stage 1, with "Do this later?" before anything is written.
- **Compass Review** (user, 2026-12-27, `web/compass/review.js`): then and now, fears, habits, sector gaps, weekly counts; opened from under the home figure, never prompted. No AI, no verdicts. Its history is dated snapshots (`web/compass/review-data.js`) in a Drive file of its own, `Compass history.compass`, only ever added to. A cycle's answers are saved once, as it ends. There is no yes/no for "did you do it", so "did" and "avoided" count check-ins with writing under each question. The safety list hides fears, habit words and saved answers alike.
- **Comparison Trace** (user, 2026-12-27, `web/compass/compare.js`): you and a made-up or written persona, rated 1 to 10 on the same traits (`compare-data.js`, names from published frameworks, our own wording, no clinical conditions). Differences are read back as Review's sixth view; this lifts Review's earlier "no comparison against other people". Kept in `Compass.compass` (`compare`), nothing sent to the AI.
- **Rehearsal Room** (user, 2026-12-27, `web/compass/rehearse.js`): practise a hard conversation with a person you describe (tone, character, how hard, notes in the writing box); the local model plays them. It asks for the site's suggested model (Gemma 4 E4B OBLITERATED) and will not start on another. People are kept in `Compass.compass` (`rehearse`); what is said is held in memory only, never saved or logged. Safety-list words are never sent, and a reply containing them is not shown. Prompt and limits: `rehearse-data.js`.
- 2026-12-27 (user): Comparison Trace appears only once Calibration has been finished (`calibrated` in `web/compass/traits.js`); a retake doesn't hide it again. Review's comparison view says so until then.
- 2026-12-28 (user): sign-in asks Google for `drive.appdata` only, so there is no box to tick. Name, email and picture come from Drive's `about.get` (`web/auth.js`). Don't add another scope: Google would bring the box back.
- 2026-12-28 (user): Compass figure's eye rests half open and blinks often, opens wide on hover, and tapped is wide with shock then flutters. "Open Your Brain" is a secret button to Calibration. Home's file kinds sit on the All files row; with all on, pressing one picks it alone, later presses add or remove kinds.
- 2026-12-28 (user): pointing at a section's or task's delete button turns what would go red; tasks have a delete button past their right end (Undo, no confirm). The cost sign follows the computer's time zone, or the one picked in Settings (`web/currency.js`); no conversion.
- 2026-12-28 (user): adding, turning and deleting a page are built and shut in steps (the sheet and what it shows), and so are the "/" menu and the typing hints. The block handle menu must not clip its Colors panel.
- 2026-12-28 (user): links are the Confluence way, not Discord's. A pasted link sits inline as a box with the page's name; pressing it offers URL, Inline or Card (`web/links.js`). Cards appear only for links set to Card. This replaces the 2026-12-20 card for every link.
- 2026-12-28 (user): new app mark, the head with its neck running off the bottom, on blue #0267FF (installed app icons, `web/icon.svg`, Android). In the web app only the browser tab's icon takes the colour of where you are (tasks orange, pages cyan, boards pink, days off green, Compass red: `paintMark` in `web/chrome.js`); the logo in the top bar is left as it was, with no tile. The website's logo stays as it was.
- 2026-12-28 (user): a small calculator, from their drawing, sits bottom left; every file's ⋯ menu opens and closes it (`web/calculator.js`). Keys as drawn: no divide or decimal key (a typed "." works).
- 2026-12-28 (user): moving between files shows a small loader in the page (head, cone, dots, "Loading", bar), not the full loading screen, which stays for start-up and Benchroom↔Compass (`passing` in `web/loading.js`). Link icons: every named icon then /favicon.ico is tried, SVG included, also when a site refuses the page.
- 2026-12-28 (user): Settings → Instructions edits the standing words sent ahead of chat messages, everywhere and per file kind (`web/instructions.js`, kept in this browser). With a task list open the default asks for tasks only; task replies can be inserted or dragged into sections (`web/task-reply.js`). Ticked tasks and selected board cards are quoted into the chat like selected words. The colour picker's root class is `.clrp` (it was `.cp`, which clashed with the chat panel).
- 2026-12-28 (user): the page bar's View, Suggest, Think and Inspector are icon-only with hints; Suggest title sits on the reading-time line; the width button has a width icon and its own sound; the home link before a page's name is on phones only; a pressed or selected link shows as selected. Chat instructions go to the model in the system prompt.
- 2026-12-28 (user): no soft (blurred) shadows anywhere; popups have no outline in its place (a light ring in box-shadow stayed white in dark mode), and only things being carried keep a shadow. On phones the page bar starts with a back arrow, and a page's title is 32px.
- **Review has no standing helpline line** (user, 2026-12-28): it put the thought in people’s heads. The helpline still shows wherever written words suggest someone may be in danger.

- 2026-12-28 (user): boards open on phones and touch tablets too (they were computer only). There is no model there: the writing box adds cards, and Send to tasks starts from the card’s own words.
- 2026-12-28 (user): files and folders on Home move twice as quickly as the rest (40ms arriving, 80ms otherwise), and a folder slides open and shut instead of disappearing and reappearing.
- 2026-12-28 (user): the file on screen is checked against Drive every 3 seconds, so a change made in another copy shows up. Never while you are writing in it or a save of yours is waiting.
- 2026-12-28 (user): the top bar's AI button says AI on / AI off (the full model name for 3 seconds as it comes on); its panel turns the model on, now or whenever the app opens. So the hosted web app may now also call /api/model/start and /api/model/unload on the relay.
- 2026-12-28 (user): split screen has no button in the bar: it shows between two tabs under the pointer, and the joint between two split tabs takes them apart.
- 2026-12-28 (user): Compass explains good and bad as **Light and shadow** (`web/compass/sides.js`): no good or bad traits, two sides of one quality, each with a real moment (Light where it helped, Shadow where it cost). Past, present and future stay apart as the biography. Starting pairs cannot be renamed or removed; the person adds their own and names both sides. No scores or AI. Light stays white and Shadow black in dark mode too (set on the element, not by a dark rule). Saved in `Compass.compass` as `sides`.
- 2026-12-28 (user, built overnight from their node view plan): **Node map** (`web/compass/map.js`, data `map-data.js`), opened from under the home figure. Past, Present, Future and Reckoning on one canvas; kinds are only for what went wrong or is missing. The person makes every link (drag from a node's dot, or "Link to another"); the local model may suggest some, dashed, kept in memory until accepted. A zone opens on its own day, counted from the first time the map is opened (days 1 to 4); before that its questions read and its answers don't. The last point was still open in the plan: chosen here, `ZONES[].day` in `map-data.js` changes it. Their own drawing of it was not used; it wears the app's look. Saved in `Compass.compass` as `map`. `npm run demo` at `/?reset&map` shows it filled with invented examples.

## 2026-12-28: board, tabs and Compass bar (user)

- Colour strips are sharp rectangles: square corners on the side that carries one, everywhere.
- A board has no writing box until you reply to a card. An empty board keeps it (there is nowhere else to begin); Enter
  with nothing chosen opens it for a new question.
- The board's tools sit next to Back. The name is on the tab; rename from the board menu.
- Trackpad and wheel work as in Figma (two fingers or wheel move, pinch or Ctrl + wheel zoom, a mouse drag on empty
  board selects; Space or middle drag moves). This replaces "up and down zooms" of 2026-12-27. Touch still drags to move.
- Between two tabs, pointing at the gap shows a faint connector line; a click joins them. No icon buttons on either.
- On Compass's home the house in the bar is Settings. The Compass / Benchroom button is its picture only.

## 2026-12-28: folders (user, second pass)

- A folder flips open: a whole back cover, the front swinging down and out, papers standing up. Never a gap.
- Going in or out, nothing slides sideways: what was there folds up, what comes is revealed from the top down.
- File marks keep their own look inside a folder (no folder colour on them).
- While a file is carried inside a folder, the All files tile marches its dashes and says to drop it there to take it out.
- Inside a folder the big All files title holds still (no icon motion).

- **Sign-in says which account** (user, 2026-12-29): under the Google button, "Signs in as <last email used here>" and "Use another account" (Google's chooser). `first.js` holds the ground dark until the theme is applied, so a reload never shows light.
- **Daily review without AI** (user, 2026-12-28, from their pictures): when the AI is off or out of reach, Home's summary button reads "Daily review" and opens (with the AI on, the written summary comes first and the same figures follow, user 2026-12-29) counts (completed, updated, created, due soon), a status ring and priority bars across every task list (`web/home-progress.js`, figures in `web/progress-model.js`). The ring covers all tasks, not the last 14 days.

- 2026-12-28, user: nothing is drawn over a panel as it opens (rows of rectangles and crossing lines both removed). Canvases (boards, node map) take the wheel as in `web/canvas-input.js`; a pinch never zooms the app. Node map: wide gutters, one run per wire, a small map, signals walking the wires, zone icons, and a three-way All / Wrong / Aims switch (Flips is in the ledger).

## 2026-12-28: marching dashes, mailbox (user)

- Pointing at a delete button in tasks shows marching dashes round what it would take, not a red highlight.
- The big All files title folds away while you are inside a folder.
- A pixel mailbox for notifications was tried and set aside for now: the bell and eye stay (its art is kept in folder-art.js).

- 2026-12-28, user: the node map stays inside a frame and snaps back (never off into empty space, never further out than the whole map); a wire and its signal are the colour of the card it goes to; the blank bar over Compass screens keeps the light and dark button.
- 2026-12-29, user: the node map's cards are in four colour families (what happened, cost, the story told, what is ahead). Once something is written in the Reckoning, the map ends on one action: pick a card, write one next step and a day, sent to the "Compass" section of Tasks. "Walk the chain" on a card steps through everything wired to it, one card at a time (event, cost, excuse, then what repeats), with the map following.

## 2026-12-29: the AI computer lives on the website (user)

- Tried in the AI button's hover panel and taken out again: the idea is liked, the drawing is not there yet. The app's
  panel is as before. The computer stays on the website, in "Try it" (`site/computer.js`).
- 2026-12-29, user: the node map is called **Throughline**. It has an icon per kind, branches step in, the colours can be shown one at a time, "Skip to next day" is on every screen (top right, for everyone, not only from source), "When" is picked from a list, a Timeline view shows the same cards by when, and an animated intro (`web/compass/map-intro.js`) explains it the first time and from the ? button.
- 2026-12-28 (user): Light and shadow has 28 more built-in pairs under seven headings, after the first four. Headings open and shut; only the first starts open, plus any with a moment in it. The user's "what to write about" line shows when a shadow side is opened. Their words are kept as written.
- 2026-12-28 (user): in Light and shadow, pressing either side opens both on one page (side by side; one under the other on a phone), with the cursor in the side pressed. This replaces one question at a time on this screen.
- 2026-12-28 (user): phone task lists size the name so one whole column sits beside it; only the edge of the next one shows, to be swiped in. The cost tile has short, squeezed ends there. The Android app gives the gesture bar the ground colour, light or dark as the phone is (needs a rebuilt APK).
- 2026-12-29, user: links join each card at their own points and can be removed on the board (press the line). The 55-card sample moved to `web/compass/map-sample.json` and "See an example" shows it, held in memory, never saved. The screen is written up for rewording in `docs/THROUGHLINE.md`.
- 2026-12-29, user: the small map sits top right (beside the side panel when one is open), can be minimised and resized from its lower left corner, and keeps its picture still while dragged in.

## 2026-12-29: board cards and tools (user)

- Cards are wider (440 to 520, long answers 880). On a board laid out before, a card the new width would run into moves right.
- A card is dragged from anywhere on it. Once selected, its words are for selecting. A finger drags by the head.
- Reply and Tasks are icons. Select and Text float at the foot of the board; zoom is at the top right, shut to its number.
- Zooming out shows the cards, smaller. The graph view only opens when asked for (G or the menu).
- 2026-12-29, user: the website opens like a Marathon title card (black, blue block map, green frames, the head, the name decoding, small readings). No Skip button: a press anywhere goes to the page; it goes by itself after about five seconds. The "Welcome to Benchroom" figure panel is gone (`site/intro.js`).

## 2026-12-29: Throughline opens on the question net (user)

The user's 153 questions (`docs/THROUGHLINE-NET.md`) are the seed cards, all on the board from the start; answers
still open on their day. This replaces the 13 questions, and opening on the example while the map is empty (the
example stays behind "See an example"). The net's own links are drawn dotted for the picked card only, and a link
counts only once the person makes it. The net also asks for "12 cards on open, two from each day's most-linked
cluster", which contradicts "every card is visible from the start": all are shown.

## 2026-12-29: Throughline's net is always wired, and laid out as webs (user)

Every net link is drawn, not only the picked card's, in the same solid wires and walking blocks as a made link, all
thicker. Cards are placed as connected webs across four columns a day, a little off the grid, instead of two lists.

## 2026-12-29: Throughline asks when you were born, and each day has its own ground (user)

The birth year and month are asked once (kept in the Compass file as `map.born`, "Not now" is allowed). Childhood
questions then show their years, and "When was it?" is a strip of every year of your life, pressed or dragged across
(`web/compass/map-life.js`). The days are dots, hatching, squares and solid; cost cards are tinted red, ahead is a
brighter green, context has a stepped corner. A carried card snaps to a fine grid with a faint tick. Wires from one
day to another stay faint, with no walking block, until a card of theirs is picked or pointed at.

## 2026-12-29: Throughline: one ground, no corner, a timeline of years (user)

Replaces parts of the entry above: the four days share the dotted ground again, and context cards have no stepped
corner. Cost and ahead cards are tinted, strongly enough to show in light mode. The Timeline is every year from birth,
each card at its own year and looking as it does on the map. Without a birth year it stays by period. Showing one
colour shrinks the others away and builds them back.

## 2026-12-29: fading days; settings is a tab (user)

Throughline fades the days the mouse is not in (big day names behind them were tried and removed); the eye
beside light and dark turns the fading off. Cards are set by hand-like rules: a card stands halfway down what it leads
to and every other column sits lower. Settings is a tab beside your files, not a screen of its own. The General and
Instructions buttons there are icons only.
- 2026-12-29, user: on the Compass home the figure sits curled up until something has been finished (a fear, a loop, a moment, Calibration, a story part or a sector); after that it stands stretched out (`web/compass/body-map.js`, `figure-curled.png`, made from the user's drawing).
- 2026-12-29 (user): the logo's ground is the green #24CB71 everywhere it has one (installed app icons, Android, desktop, website, banners, link pictures); this replaces the blue of 2026-12-28 and the #14D3A8 of the website. UI accent colours are unchanged.
- 2026-12-29: on Windows the desktop app runs as `Benchroom.exe`, a copy of Electron's program with our icon and version strings written in by `scripts/brand-exe.ps1` (Windows' UpdateResource, no packages). `npm start`, OpenBenchroom.vbs, the shortcuts and pack-win.js all use it.

## Staying signed in (user, 2026-12-29)

"I just want it to login forever, or at least for a week." A page alone only gets a one-hour Google token, so:

- The token is now in `localStorage` (was `sessionStorage`): closing the app no longer signs you out within the hour.
- When it runs out the app never reloads to the login page: a small "Continue" bar asks for one press.
- `functions/api/session/[[path]].js` (Cloudflare Pages Function) keeps Google's refresh token, encrypted, in an HttpOnly cookie and hands out hourly tokens silently. **Off until set up once:** in Cloudflare Pages add the secret `GOOGLE_CLIENT_SECRET`; in Google Cloud Console add `https://open-benchroom.pages.dev/api/session/callback` as an authorised redirect URI, and set the OAuth app to "In production" (in "Testing", Google ends the session after 7 days). The secret is never in the repo.
- The desktop app still asks you to continue after an hour.
- 2026-12-29 (user): Home's day panel is put away for now (home-day.js is kept); its place bottom left is a quick note button. Quick notes live in one Drive file (`Quick notes.json`) and show as a wall of cards at `#/notes` that is pushed, zoomed and bends into a ball while moving.
- 2026-12-29 (user): the quick notes wall is a globe drawn with WebGL2 (no library): cards curve through a lens, it coasts after a push, clicks onto the nearest card (Throughline's sounds), goes round for ever from 8 notes up and is a bigger ball on wide screens. It is an exception to stepped motion.

## 2026-12-30: Quick notes get colours (user)

A note can be given any colour (ink turns black or white to suit). The wall was tried moving in steps, like a card
carried in Throughline, then in finer ones: both looked jittery, so it moves smoothly (pan, coming to rest, changing
view), with a sound and a touch when it lands and no ticks on the way. This is an exception to stepped motion.

## 2026-12-30: Quick notes have three views, and nodes again on a computer (user)

The wall snaps between close up (flat), a step out (a slight curve, 0.07 of a full ball) and far out (0.15). Moving it
does not curve it. Node dots and wires are back, on a computer only, and a card's handle shows only under the mouse.

## 2026-12-30: Status overview and Sector grid redone (user)

The day in figures is our own design, not a dashboard copy: one card of a fixed height (week counts, a hundred squares
shared between the labels, label chips and a task list that scroll inside), so any number of labels fits. The Sector
grid names all eight parts with their two scores down the side (two rows of four on a phone), and pressing one switches
at once, with no leaving animation.
- 2026-12-30 (user): task label lists never run off the side. A column is at least 148px (200px when editing); columns of six are added while the screen holds them, then they grow longer and scroll down. "Copy labels" asks which of the other list's labels to bring.
- 2026-12-30 (user): a pixel ripple (squares spreading from the top edge, drawn over the screen) was tried for the switch to Compass and back, and removed: it looked terrible. Don't bring it back.
- 2026-12-30 (user): one time picker, `web/time-picker.js` (hour and minute boxes, am/pm, a dial), from their reference but in the app's own colours. The task list's Time column uses it.
- 2026-12-30: **Worst-Case Ladder** (`web/compass/ladder.js`, data `ladder-data.js`): name the worry (or carry one over from Fear, which is copied, not linked), climb down two to six "and then what?" rungs, check each against what says it would and might not happen (very unlikely to likely), then say what you would do at the bottom. Kept: the ladder, how far down the facts hold, the plan, one line, and the strength 1 to 5 before and after. Saved in the Compass file (`ladders`). No AI.
- 2026-12-30 (user asked for it to be thought through and finished): **Feeling Ladder** (`web/compass/feelings.js`, words `feelings-data.js`), from Say what it is. You stand on "okay" and climb a rung an answer: which way it leans (good, not good, mixed, flat), the family, then the exact word, "Close enough" or your own. At the top: strength 1 to 5, what set it off, what it wants you to do, all optional. The ladder grows upwards so nothing answered moves; pressing another word lower down changes the branch. The list shows the words reached and how many different ones; no scores, no streaks, no reminders, no AI. A half-made climb is picked up again. Saved in `Compass.compass` (`feelings`); the written fields pass the crisis check.
- 2026-12-30 (user asked for it to be ideated and built): **Energy Ledger** (`web/compass/energy.js`): one day at a time, Drained beside Restored, each entry a few words and one to three squares (never pre-rated). Fourteen days along the top (seven on a phone), past days can be filled in, earlier entries can be pressed in again, and what was written on two or more of the last 30 days is listed as "Comes back". No score, advice or AI. Kept in `Compass.compass` (`energy`). The design is Claude's and open to change.
- 2026-12-30 (user, after a tester): Throughline. The Past lost its childhood and school questions (40 to 19; answered ones keep their words through WAS). Remove takes the question off too, with undo and redo. No name field: the question is the heading. Links read as sentences ("A led to B"). Intro (three scenes) and birth question come before the board is shown. Toolbar: colours, Ledger, Tidy, example and help are under More; the small map starts folded. "My answers" lists done and not done with when. Several flows (data.flows) with a home page; a new flow has all four days open. The cards themselves are unchanged.

## 2026-12-30: task labels, and wide tables (user)

- Tasks have a Label column: your own words, one per task, round at both ends. Lists saved before get it once, after Status.
- A table wider than its room keeps the tick and name at the left while the columns slide. A tablet takes narrower columns.
- 2026-12-30 (user): `/motion-bench.html` keeps the approved animations by code (focus F1, F2, F4, F5, F6; transitions T1 opened by F5's rectangles, T4, T5; typing Y2 and its family, a word landing as a block) beside the app's own components; where each goes is written in `web/motion-bench.js`. Invented generic retro components are design slop: never make them, use the app's own.

## 2026-12-30: making a file inside a folder (user)

- With a folder open on Home, a new file goes into it, from any way of making one. It flies into the folder, then opens.

## 2026-12-30: screens are tabs (user)

- On desktop and tablet, Settings, Notes, Quotes, Calendar and Journal are tabs in the top bar, closed like any other. A phone keeps its own bar with Close.
- 2026-12-30 (user): a change made on another computer shows without a reload. The screen you are on asks Drive every 1.5s (web/live.js, cleanup.onPoll): files, pages, tasks, boards, plans, Calendar, Notes, Quotes. Only typing in the last 5s, or a plain field with unsent words, holds it back. Compass is left out. Saving over each other on tasks and boards is not addressed.
- 2026-12-30 (user, after a list was lost): signed out means the whole app is covered by a sign-in screen (web/lock.js), never a small bar, and a dropped token never reloads the page. Tasks, boards, plans and quotes keep what has not reached Drive on this computer and bring it back (web/unsent.js); if the file changed elsewhere meanwhile, yours is saved as "(unsent copy)". Staying signed in still needs GOOGLE_CLIENT_SECRET set (see "Staying signed in"); the desktop app still asks hourly.

## 2026-12-30: pasting a list into tasks (user)

- A list pasted into a task name or an add box becomes a task a line, without its numbers, bullets or tick boxes.

## 2026-12-30: column headings on hover (user)

- In tasks, a column heading shows only with the pointer on it. Touch screens keep them, having no hover.
- 2026-12-30 (user): a guide (the logo head introducing screens and telling hidden tricks) is wanted, but its dialogue is not chosen: it was taken out of the app, demo too. A big game-style box was rejected. Liked, to decide from the motion bench: G2 (words only, short texts), G3 (tag on the thing, quick ones), G4 (bottom strip, the head in a box of its own). They always have a spawn-in animation. Words and timing are parked in `web/guide-model.js`. Compass home's ways in keep the faint corner brackets on hover.
- 2026-12-30 (user): a quick note that is only a link is a link tile (web/notes-link.js), made by pasting it on the wall, or in a note and pressing Enter. The reader (server/core/linkPreview.js) took AirPaste's ways for YouTube, Spotify, Vimeo, X and Amazon, says it is a browser, and reads bigger pages and pictures. Only the Benchroom app on a computer can read a page; a website alone shows the address until one does.

- 2026-12-30 (user): floating words (hints and the like) always wear the wrapped background (`web/text-tag.js`). In `createMonth()` weekdays sit on a box like the weekend does, and the weekend's is a warm tone, not the pale green.

- 2026-12-30 (user): the app's messages (`toast()`) wear the wrapped background too.

## 2026-12-31: tasks, wider, with a description (user)

- On a wide window the task list fills it, up to 1720px, the spare room going to the names.
- A list has a description under its title, written in the one writing box. A long one shows a few lines and Show more.

## 2026-12-31: tasks, after the design (user)

- Only the tasks are wide (three quarters of the window); the title and description keep a narrower column.
- The Task column never moves (a rule, in CLAUDE.md).
- The line over a section's totals starts after the Task column.

- 2026-12-31 (user): workspaces are a level above folders (`web/spaces.js`; a `.space` file, `appProperties.space` on files and folders). The top left is always the house, and Benchroom and Compass are a two-sided switch. A plan's calendar shows whole days only, two at least.

- 2026-12-31 (user): "Your story" on the Compass home is the way into Throughline: name, what you will do, how the cards work (the ? scenes, in the same look), the four days, then the board. The "Start a cycle" screen is gone; cycles already made keep their Past, Present, Future and check-ins.

- 2026-12-31 (user): Label is in the column menu of every list, unticked until asked for (it had dropped out of the menu). List / Calendar on a task list is a switch with a knob that slides, on the design system's 4px boxes (not the top bar's round shape).
- 2026-12-31 (user): the pages pile opens under a mouse pointer and stays while the pointer is near; lunch on the calendar is a station with 45 degree corners; the hours never get so short that the day leaves the screen half empty; in a plan the tick box is replaced by the drag handle; status and label columns are wider in plans and on phones.
- 2026-12-31 (user): lunch on the calendar is a whole hour tall; what scrolls under the day arrows keeps 8px off them; zoomed in, an hour is marked in halves, then quarters, with lines.
- 2026-12-31 (user): a plan’s task list made bigger with + fits its side instead of being cut off.

- 2027-01-01 (user): the change happens with the lines: a screen, button, card or number announced by zoom rectangles or brackets changes while they move, never after them. Motion bench got transitions T6 to T12.

- 2027-01-01 (user): Benchroom and Compass switch by motion bench T7 (`web/switch-motion.js`): zoom rectangles out of the pressed button, the other side opening inside them through venetian blinds. It replaces the slide.

- 2027-01-01 (user): not one but all the transitions: the Benchroom and Compass switch takes turns through T7, T1, T4, T5, T6, T8, T9, T10, T11 and T12, there and back by the same one. The demo names the one playing.

- 2027-01-01 (user): a star pops squares (motion bench S4, `web/pop-squares.js`) on Home rows, the left panel and board cards.

- 2027-01-01 (user): Notes, Quotes and Settings open and close by the same transitions. Home's Workspace button and its arrow touch. The Settings writing box has the same gutter on both sides.

- 2027-01-01 (user): the brand accent is lime, #AEF25F, with #1E3A05 ink on it; the teal (#14D3A8, #06503F, #06705A) is gone. Lime is never ink or a thin line on the light ground: there it is #3F6B0A (words) or #5C9410 (lines). Colours people pick for their own things (status, groups, folders) stay.

- 2027-01-01 (user): the website opens with four frames (blue picture, shrunk with black corners, “Welcome to Benchroom” between lime blocks, what it is with Enter). Benchroom and Compass, in the app and on the website, switch by the same cut (`web/welcome-cut.js`), which replaces the transitions taking turns; Notes, Quotes and Settings keep those.

- 2027-01-01 (user): on a phone or tablet the welcome cut is an overlay that touches pass through, never a view transition (on a real phone it filled the screen and touch stopped).

- 2027-01-01 (user): Compass is renamed **Blindspot** everywhere it is read, with an eye for its icon. Inside the code, the module id, folder, class names and Drive file names stay `compass`, so nothing anyone wrote is lost.
- 2027-01-01 (user): on the website a Blindspot card never leaves the site and shows no count; it opens a description poster (site/brief.js, from the user's reference). Tried on the website first; a shared component for the apps only once the user likes it.
- 2027-01-01 (user): the Blindspot eye is the one icon not drawn in pixels: smooth lines, lashes, and an eyeball that looks about all the time in steps.

- 2027-01-01 (user): a loading component from their drawing, `web/pie-loader.js`: a turning line lays orange down and takes it up again. On the motion bench as A19; no screen uses it yet.

- 2027-01-01 (user): the motion bench page has two views, switched in the middle of its top bar: Motion, and Components (the app's own buttons and parts, `motion-bench.html#components`).

- 2027-01-01 (user): the drawing behind a screen is a component, `.bg-wall` (`web/wall.css`, `web/wall.svg`, the user's drawing). The plan uses it with its own shorter cut. Which website screen gets it is still to be said.
- 2027-01-01 (user): Blindspot's logo is their drawing of an eye with rays (replaces the eye with lashes); the eyeball still looks about.

- 2027-01-01 (user): Settings, replies: words, not numbers. Creativity is Steady, Balanced or Imaginative (temperature 0.3, 0.7, 1.1); reply length is Short, Medium, Long or Edit (300, 800, 2000 tokens); the two timeouts read as seconds, with Edit showing the number.

- 2027-01-01 (user): the number always shows and is typed in directly: no Edit buttons. Creativity and reply length have their box beside the words; the timeouts are a box for minutes and one for seconds.

- 2027-01-01 (user): the model screen is being redesigned: nothing loaded, loading, running, unloading. First version to judge on the bench (`motion-bench.html#model`, `web/model-load.js`), with made-up numbers: the 36 layers are squares that move from disk to graphics card and memory. Not in Settings yet.

- 2027-01-01 (user): the model screen keeps the made-up numbers, unlabelled (it is a game). Fewer squares: the heart and its bay (`model-stage.js`) are back in the middle.

- 2027-01-01 (user): the heart on the new model screen was not liked: back to the three trays of squares.

- 2027-01-01 (user): the new model screen (three trays of squares) is in Settings → AI and model and off the motion bench; the old bay with the heart (`model-stage.js`) is removed. The motion bench's top switches are icons, not words.

- 2027-01-01 (user): every hover hint is Y16 at 40ms a word, laid out whole and filled left to right; it no longer grows from its middle.

- 2027-01-02 (user): a deleted file goes to Trash and is kept 30 days (`web/trash.js`), marked in Drive's `appProperties`.

- 2027-01-02 (user: "full offline"): a copy of the files is kept on the device (`web/offline.js`), changes are queued and sent on reconnect, a clash is kept as "(offline copy)". With no connection the app opens without asking to sign in; signing out removes the copy.

- 2027-01-02 (user): long press on the app icon: New task, New note, Search (`web/shortcuts.js`). Blindspot: Letter to yourself, and the values a habit serves (Schwartz's ten or your own words) with a By value view.

## 2027-01-02: the question panels and the full screen offer, redrawn

The user's drawings. Both wear four corner marks (`web/dialog.css`). A question (confirm, name) is a grey strip that names it, a white card and slanted bars running off both sides; a dangerous answer reads `!Delete!`. The two answers are words alone, an exception to "every button wears a picture". The full screen offer lost its header and page frame; taken, it turns green, the corner marks step out and chevrons march through the squares. Its counting ring is now a plain radio mark, as drawn.

The Blindspot icon's eyeball looks left and right again (user, 2027-01-02).
- 2027-01-02 (user): the phone's status bar takes the colour at the top edge of the screen (a darker game bar, a veil), not one fixed light or dark (`web/system-bars.js`). The gesture area is painted by the page itself where the phone's browser draws under it.
- 2027-01-02 (user's design): a stretch being marked, dragged or written on the Life timeline goes dark (its own colour if it has one) inside walking dashes, with five shapes, its title and the round handle over it, and its two months under it ("2003-07 / 2004-01"). A point looks the same, drawn in its shape. New moments are black, and the round handle is the app's own colour picker; the tray of dates, "It lasted a while" and delete is gone (an emptied title removes a moment, its ends are dragged to change dates).
- 2027-01-02 (user): an empty timeline line shows a dot and the month under the pointer, growing in and shrinking away. The full screen offer lets the app show faintly behind it again, as before its redraw.
- 2027-01-02 (user): on the Life timeline, what comes to and goes from the chart (marks, tags, the editor, the picker, the hover dot) is snappy, three frames of 20ms, not the app's 80ms.
- 2027-01-02 (user): overlapping stretches on the Life timeline have a gap between them, and the one in the hand stays on the line while those under it drop below its dates.
- 2027-01-02 (user): only points have the shapes over their title; a stretch is a bar, with title and colour only.
- 2027-01-02 (user): the Life timeline has no zoom buttons across its top (Select Range holds them), and the star button plays it: the moments on show appear one by one from left to right. Every point shape has its darker border.

- 2027-01-02 (user): transitions T1, T6, T7, T10 and T11 are removed for good, from the app, the site and the motion bench. The Benchroom and Compass switch (and Notes, Quotes, Settings) takes turns through T4, T5, T8, T9 and T12. Zoom rectangles on new cards (F5, `web/zoom-rects.js`) stay.
