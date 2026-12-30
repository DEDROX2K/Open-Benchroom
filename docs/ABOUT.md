# Benchroom: reference for AI readers

- Audience: AI agents and models that need to understand or change this project. Dense on purpose.
- Scope: `main` around `3f31997`, version `0.3.0` (early alpha). Read from the code on 2026-12-28; sections 2.4 and 2.11 to 2.13 rewritten on 2026-12-30. Code wins over this file.
- Before changing anything: read `CLAUDE.md`, then section 0 of `docs/BUILD_SPEC.md`, then `docs/DECISIONS.md`.
- Section 1: the product. Section 2: the technology.

---

# 1. The app

## 1.1 Definition

Benchroom is a single-user personal app with two sides that share one top bar and one file store.

| | Benchroom (workbench) | Compass |
|---|---|---|
| Question it answers | What do I have to do? | Who am I, and where am I going? |
| Content | Pages, tasks, boards, calendar, plans, quotes | Life story, habits, fears, traits, parts of life |
| Interaction | Quick: everything needed at once | Slow: one question at a time, played as a game |
| Output | Finished work | An honest picture and a next step |

Bridge: a decision made in Compass can become a task in Benchroom. Each side keeps its own place when you switch.

Model assistance is optional everywhere. It runs on the user's own computer. Without a model, the rest works.

Not: therapy, medical advice, a diagnosis, a team tool, a hosted AI service, a finished product.

## 1.2 Use cases

| User intent | Where |
|---|---|
| Write notes, essays, documents | Pages |
| Track tasks with status, priority, deadline, cost | Tasks |
| Lay ideas out, connect them, ask the model about a thread | Boards |
| Block time, repeat events, time a block, review the week | Calendar |
| Plan a few days off | Plans |
| Keep lines in sight | Quotes |
| See today and tomorrow and every file | Home |
| Group files | Folders on Home |
| Ask about or add to one's own files | Chat (computer with the model only) |
| Reflect on past, present, future; weekly check-in | Compass: story |
| Work on habits, fears, traits, life balance, hard conversations | Compass: spaces |
| Bring work in from elsewhere | Import: `.md`, `.workbench`, `.canvas`, `.json`, Monday.com `.xlsx` |

## 1.3 File types

User files live in the Google Drive `appDataFolder`. The extension is the type.

| File | Type | Content |
|---|---|---|
| `<title>.md` | Page | Markdown. Exact blocks and margin notes ride in one trailing HTML comment `<!--benchmate:{…}-->` |
| `<title>.page` | Old page | Block JSON, `kind: "airpaste-page"`. Converted to Markdown when opened |
| `<title>.workbench` | Tasks | JSON, `kind: "airpaste-workbench"`, `version: 1` |
| `<title>.canvas` | Board | JSON, `format: "benchroom-canvas"`, `version: 1` |
| `<title>.plan` | Plan | JSON, `kind: "benchroom-plan"`: `start`, `days`, `checklist`, `book` (a task list in the Tasks shape) |
| `<name>.folder` | Folder | Carries name, colour, icon. A file is in it through its `appProperties.folder`; nothing is moved or copied |
| `Calendar.calendar` | Calendar | One file of time blocks |
| `Quotes.quotes` | Quotes | `{ quotes: [{ id, text, by, at }] }`. Deliberately hidden from file lists and search |
| `Memory.md` | Model memory | A page the user edits; sent to the model when the memory switch is on |
| `Compass.compass` | Compass data | JSON, `kind: "benchroom-compass"` |
| `Compass history.compass` | Compass snapshots | JSON, `kind: "benchroom-compass-history"`, append only, read by Review |
| Image files | Pictures | Referred to from Markdown as `![alt](drive:<fileId>)` |

Per-file Drive `appProperties`: `tags` (comma separated), `fav`, `folder`, and for folders `colour` and `icon`.

Task item: `{ id, name, sub, status, priority, date, time?, start, cost, number, notes, createdAt, updatedAt, color?, doneAt?, source? }` inside `groups[]`. Columns: `name`, `status`, `priority`, `date`, `time`, `cost`, `number`, `progress` (computed). Priorities are five fixed levels (Critical, High, Medium, Low, Chill). Unknown fields are dropped on load.

Board: `nodes[]` (`type`, `x`, `y`, `w`, `h`, `text`, `voice`, `tags`, `generation`, …), `edges[]` (`from`, `to`, `label`, `kind`), `frames[]`, `view`.

## 1.4 Screens of the workbench

- **Home**: today and tomorrow on the calendar, a model-written day summary, folders, files newest first, filters, a door to Quotes.
- **Pages**: block editor with toolbar, `/` blocks, drag handles, pictures, tables, panels, tabs, links shown inline, as address or as card, find, outline, download, read aloud, up to four sheets per file.
- **Tasks**: sections, subtasks, custom labels, optional columns, month view, AI-free reminders. On phones: one column beside the name, swipe for more.
- **Boards**: infinite canvas, frames, plain text, minimap, graph view when zoomed far out, find, send cards to tasks. Phones get no model features.
- **Calendar**: the one calendar component, also used by Home, Tasks month view and Plans.
- **Shell**: tabs, split screen of two files, side panel, notifications, settings, light and derived dark theme, sounds, phone haptics, full-screen offer.

## 1.5 Compass

Entry is deliberately slow: it asks for 30 minutes, the user's name, the phone face down, and a press-and-hold.

Story, in cycles of a chosen number of months with a weekly check-in:
- **Past**: seven periods (what happened, who was there, proud of, regret), then optional cards.
- **Present**: what you do now, bad and good.
- **Future**: who you want to be in 3 to 5 years, and where you drift if nothing changes.

Spaces that are built:

| Space | What it records |
|---|---|
| Calibration | 60 statements rated 1 to 7, 30 facets of 5 traits, charted. Self-report, not diagnosis, never sent to the model |
| Loop Map | Habit, the lie that keeps it, why it matters, way out, strength 1 to 5 |
| Fear | Three stages ending in a drill-down, rated, on a board: Active, Working on it, Resolved |
| Sector Grid | Eight parts of life, now against wanted |
| Life Timeline | Moments and stretches on lines of years |
| Light and shadow | 32 starting pairs (one quality: where it helped, where it cost) plus the user's own; no scores |
| Energy Ledger | A day at a time: what drained and what restored you, one to three squares each; what comes back over 30 days |
| Comparison Trace | The user's trait ratings beside a made-up or self-written person. Appears after Calibration |
| Rehearsal Room | Practise a hard conversation with the model playing a person the user describes |
| Feeling Ladder | From "okay" to the exact feeling, a rung at a time, and the list of words reached. No AI |
| Review | What changed over time, in the user's own words and ratings. No AI, no verdicts |

Listed as "Soon", not built: Weather Log, Body Map, Unsaid Board, Control Grid, Role Wheel, Permission Slips.

Safety: before anything is sent, a list of English phrases is checked on the device. A match pauses Compass and shows a helpline. It is a simple safeguard and misses other languages.

## 1.6 Design intent

"A game, not an app": one thing at a time, nothing pops in, motion in hard steps (`steps(3, end)`), every action has a soft sound and a small animation, no timers on the user. Motivating idea: put your own affairs in order, and use writing as thinking. Compass questions are in the project's own words.

---

# 2. Technology

## 2.1 Languages and stack

| Layer | Choice |
|---|---|
| Language | JavaScript, plain ES modules (`.js`, `.mjs`, one `.cjs` preload). HTML, CSS. No TypeScript |
| Other languages | Java (one Android launcher class), PowerShell (hotkey helper, shortcut install), VBScript and CMD (launchers) |
| Front end | Vanilla DOM with a small `h()` helper (`web/ui.js`), shadow roots where needed. No framework in first-party code |
| Back end | Node ≥ 24, built-in `http`, no web framework |
| Desktop | Electron 45, the only npm dependency |
| Build | None for the app: served files are the source files |
| Tests | `node --test`, about 255 tests in `test/` |
| Size | About 25,000 lines, not counting vendored code |
| Platform | Windows 11 is the development target; the web app runs in any modern browser |

## 2.2 Layout

| Path | Content |
|---|---|
| `web/` | The whole front end. `web/compass/`, `web/canvas/`, `web/vendor/`, `web/fonts/` |
| `server/index.js`, `server/core/` | Local server: routes, model gateway, pipeline, vault, module host |
| `electron/` | Desktop shell: windows, global hotkey, preload |
| `modules/<id>/` | Optional features, each with `manifest.json` |
| `android/` | Trusted Web Activity wrapper |
| `site/` | Public website with the real app embedded as a demo |
| `scripts/` | Demo, APK, Windows package, site copy, vendoring, icons |
| `test/` | Tests and `helpers/mock-lmstudio.js` |
| `docs/` | Spec, decisions, design system, game feel, third-party licences |
| `design/` | Icon source drawings |
| `legacy/` | Old app, reference only, never edited |

## 2.3 Architecture

```
 Web app / Android (TWA)                 Desktop (Electron)
 https://open-benchroom.pages.dev        window + in-process Node server, 127.0.0.1:3000
      │            │                               │            │
      │            └── AI relay (localhost:3000) ──┤            │
      ▼                                            ▼            ▼
 Google Drive appDataFolder                LM Studio :1234   ~/Benchroom (vault)
```

- Web-first: screens in `web/` keep user files in Drive. The local server exists to reach the model and to run desktop-only modules.
- Ports: Electron listens on 3000; `node server/index.js` alone defaults to 4317; the demo uses 4320. The server binds `127.0.0.1` only and tries the next ports if one is busy.
- The web app's relay address defaults to `http://localhost:3000` and can be changed.
- Live updates to the page: server-sent events at `/api/events`.

## 2.4 How data is saved

### Google Drive (user files)

- Sign-in: Google Identity Services, script loaded from `accounts.google.com/gsi/client`. One OAuth scope only: `drive.appdata`. The app cannot see the rest of the user's Drive.
- Sign-in details, expiry and the lock screen: section 2.11.
- API: Drive v3 over plain `fetch`, no SDK.
- Writes to one file are queued, one at a time, in order.
- Pages: each change is first kept as a local draft, then sent; failures retry; if the Drive copy changed elsewhere it is preserved, not overwritten.
- Calendar, Compass, Quick notes: read, merge (newest wins per record, deletions kept as tombstones where needed), then write.
- Tasks, boards, plans, quotes: the whole file is written. Until Drive has it, a copy stays in `localStorage` (section 2.12). Two people saving the same one within seconds: the last save wins.
- Changes made elsewhere: section 2.12.

### Browser storage (this device only)

`localStorage` keys start `benchroom.`: preferences, unsent drafts, cached Compass and calendar copies, reminder digest, chat tabs of pages and the floating chat, custom instructions. Chats in the web app are not uploaded to Drive.

### The vault (desktop, `~/Benchroom`)

Folders: `canvas`, `daily`, `quick`, `voices`, `lenses`, `presets`, `summaries`, `logs`, `private/*`, `backups`. Holds settings, daily notes (`daily/YYYY-MM-DD.md`), quick chats (`quick/YYYY-MM-DD.md`), desktop-local boards.

- Atomic writes (`atomicWrite` in `server/core/vault.js`): temp file, flush, rename.
- One zip backup a day (PowerShell `Compress-Archive`), newest 14 kept.
- App log kept 30 days.

### Offline

`web/sw.js`: network first for the site's own files, last good copy offline. It never stores Google or `/api` traffic. Saving to Drive needs a connection.

## 2.5 AI

- Runtime: LM Studio at `127.0.0.1:1234`, OpenAI-compatible (`/v1/models`, `/v1/chat/completions`, `/v1/embeddings`, plus `/api/v0/models` when available). No cloud model.
- Model: whatever is loaded, or the one picked in Settings. Offered starter: Gemma 4 E4B "OBLITERATED" `q4_k_m`, about 5 GB, fetched by LM Studio from Hugging Face. Its refusals are removed; its output can be wrong or harmful.
- Start and load: the server runs LM Studio's `lms` CLI as a background job.
- Gateway (`gateway.js`): FIFO queue, max 4 concurrent, retries on 500 and 503, timeouts, cancel, streamed replies where asked. Context limit is read from LM Studio or set by the user, never guessed.
- Pipeline (`pipeline.js`), 12 stages: `input, resolve, scope, compact, buildPrompt, budget, queue, send, receive, postProcess, write, hooks`. Supports dry run, step mode, message editing. Run records stay in memory and vanish on quit.
- Short one-shot calls skip the pipeline: next-word suggestions (`suggest.js`), wording an addition (`pick.js`), embeddings (`embed.js`).

### Chat harness

- Intent is decided by plain rules (`web/ai-intent.js`, `ai-dates.js`), because small models choose tools badly.
- Read tools: `search_files`, `read_file`, `list_tasks`, `list_events`. Search can rank by meaning with a local embedding model.
- Write tools: `add_task`, `add_event`, `add_card`. Add only, shown as a card the user accepts. Nothing edits or deletes.
- "Plan my day" and "how is my week" are computed by the app without the model.

### Model features

Floating and per-page chat, voices, `/` questions in the writing, margin notes, Improve on a selection, page review, next-word suggestions, day briefing, "Think" switch, small SVG diagrams, board replies, Inspector (tree of thinking, exact request and response), desktop quick chat on `Ctrl+Alt+Space`, Compass follow-up question and new questions, Rehearsal Room, Banter (two characters arguing about what is typed).

### The relay

A hosted page cannot reach LM Studio, so the desktop app relays. Allowed origin: `https://open-benchroom.pages.dev` plus `settings.webOrigins`. Allowed routes only: `hello, status, events, model/start|unload, scratch, run, suggest, pick, embed, m/banter/talk, m/compass/ask|cards|rehearse, preview, runs/…, canvases/…`. Settings, backups and the file system are refused. Phones have no model features.

## 2.6 Modules

| id | Purpose |
|---|---|
| `banter` | Two characters comment on what is being typed |
| `compass` | Compass's model routes (screens live in `web/compass/`) |
| `inspector` | Shows each pipeline stage |
| `journal` | Daily notes in the vault |
| `legacy-import` | One-time copy of the old app's pages |
| `quick-chat` | Quick chat panel and hotkey |
| `themes` | Retired |

A broken module is skipped with a visible error. The core must work with every module off. API under `/api/m/<id>/…`, web files under `/modules/<id>/web/…`.

## 2.7 Third parties

### Services

| Service | Used for |
|---|---|
| Google Identity Services, Drive API v3 | Sign-in and file storage |
| Cloudflare Pages | Hosts `web/` from `main` at open-benchroom.pages.dev |
| GitHub, GitHub Actions, GitHub Pages | Source; `.github/workflows/pages.yml` publishes `site/` |
| Hugging Face | Source of the starter model, fetched by LM Studio |
| Any website linked in writing | Link preview, fetched by the desktop server |

### Programs

LM Studio and its `lms` CLI, the user's browser, `nvidia-smi` (GPU figures), PowerShell, Android Studio's SDK and JDK (APK build, no Gradle).

### Bundled code and assets

| Item | Licence | Note |
|---|---|---|
| Electron 45 | MIT | npm dependency |
| BlockNote 0.58 with Mantine, React, Shiki | MPL-2.0, others MIT | The writing box. No GPL `xl-*` packages |
| tonette | MIT | Sounds made with Web Audio; no audio files |
| Milkdown (Crepe) 7.25, with KaTeX fonts | MIT | Vendored, no longer imported by `web/` |
| EventCalendar 5.24 | MIT | Vendored, no longer imported by `web/` |
| Kubai Icons | MIT | Editor tool row and cursors |
| Pixel Icons | Own pack | `design/pixel-icons` |
| Chivo, Chivo Mono, IM Fell English | SIL OFL 1.1 | Self-hosted |

The repository has no top-level licence file for Benchroom itself.

## 2.8 Privacy and security rules (invariants)

- Never track, log, copy, scan or reuse what the user and the local model say to each other. Overrides anything in the spec.
- Never open the conversation logs that older versions left in the vault.
- `logs/app.log` holds start-up, errors and module messages only.
- Network is limited to LM Studio, the local relay and Google. One exception: link previews. No telemetry to any server, no update checks. (`telemetry.js` is local CPU, RAM and GPU figures for the screen.)
- Link previews send no cookies, refuse local and private addresses, limit size and time, check each redirect.
- Desktop window: `sandbox`, `contextIsolation`, no Node in the page; requests to other hosts are blocked (allowed: localhost, `www.googleapis.com`, Google Fonts hosts, `*.googleusercontent.com`); only clipboard write and full screen are permitted.
- Non-GET API calls from other web origins are refused.

## 2.9 Rules for changing the code

Full text in `CLAUDE.md` and `docs/DESIGN-SYSTEM.md`. Most often broken:

- No new npm dependency without asking. No build step, no TypeScript.
- One writing box (`web/writer.js`), one calendar (`web/calendar-view.js`), one way to drag (`web/carry.js`), one sound module (`web/sound.js`).
- Motion is stepped. Corners 4px. Three fonts. Background `#EDEDEF`, never pure white. Style light only; dark is derived by `web/theme.js`.
- No native dialogs, tooltips, scrollbars or form-control looks. Avoid broad `:has()`.
- Touch targets at least 44px.
- Tests enforce many of these rules.

## 2.10 Run and ship

```
npm start                 desktop app
node server/index.js      server only, any browser
npm run demo              sample files, no Google sign-in, port 4320 (/?reset)
npm test                  tests
node scripts/apk.js       Android APK, signed with a key kept outside the repo
node scripts/pack-win.js  Windows package (not yet offered as a download)
node test/helpers/mock-lmstudio.js 1234   stand-in model server
```

## 2.11 Sign-in and sessions

| Piece | File | What it does |
|---|---|---|
| Google sign-in in the page | `web/auth.js` | Token client popup. Gives an access token that lasts one hour. No refresh token in a browser-only flow |
| Staying signed in | `functions/api/session/[[path]].js` | Cloudflare Pages Function. Keeps Google's refresh token, AES-GCM encrypted, in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie and returns hourly tokens. Stores nothing on the server |
| Lock screen | `web/lock.js` | Covers the app and makes it inert while there is no live token. Goes by itself when one appears |
| Sign-in window return page | `web/signed.html` | Closes the popup after the server-side flow |

Function routes: `GET /api/session` (`{ on, token, expiresIn }`), `GET /api/session/start`, `GET /api/session/callback`, `POST /api/session/end` (same origin only).

The function answers `{ "on": false }` until it is set up. To switch it on:

1. Google Cloud Console, OAuth client: add redirect URI `https://open-benchroom.pages.dev/api/session/callback`.
2. OAuth consent screen: "In production". In "Testing" the sign-in ends after 7 days.
3. Cloudflare Pages project: add the secret `GOOGLE_CLIENT_SECRET`, then redeploy. The secret is never in the repository.

Check: `https://open-benchroom.pages.dev/api/session` shows `"on": true`.

Desktop (Electron): Google refuses sign-in in an embedded window, so the app opens the user's browser and takes the token back through a one-time nonce held in memory for 5 minutes. It does not use the function: it asks again every hour.

## 2.12 Not losing work, and seeing others' changes

- `web/unsent.js`: tasks, boards, plans and quotes are copied to `localStorage` (`benchroom.unsent.<fileId>`) before sending and removed when Drive answers. On open, the copy is restored if the Drive file is unchanged (`md5Checksum`); otherwise it is saved beside it as "(unsent copy)". Pages have their own drafts (`web/page-store.js`); Calendar, Quick notes and Compass keep local copies.
- A dropped or rejected token never reloads the page.
- `web/live.js` and `web/app.js`: Drive cannot push to this app, so the screen on show asks every 1.5 s, and on focus. Home, pages, tasks, boards, plans, Calendar, Quick notes and Quotes. Compass is left out. Paused while the window is hidden, during a drag, with a menu or dialog open, and for 5 s after typing.

## 2.13 Cost and limits

Checked on 2026-12-30. Prices and limits change: see the links.

| Service | What uses it | Free allowance | Past it |
|---|---|---|---|
| Cloudflare Pages, static files | Loading the app | Unlimited requests | - |
| Cloudflare Pages Functions | Only `/api/session`: about one request per open tab per hour, plus one on start | 100,000 requests a day, shared with any Workers in the account | On the free plan requests fail until midnight UTC; no bill |
| Google Drive API | Saving, opening, the 1.5 s check | Standard tier at no cost, with per-minute quotas | Throttled. Paid "Scaled" tier only for projects that opt into billing, from April 2027 |
| Google OAuth | Sign-in | No charge | - |

Files count against each user's own Google storage, not the project's. There is no database and no server of our own.

Keep it this way: a Function added at a wider path would count every page load against the daily allowance.

- Cloudflare: https://developers.cloudflare.com/pages/functions/pricing/
- Drive quotas: https://developers.google.com/workspace/drive/api/guides/quotas
