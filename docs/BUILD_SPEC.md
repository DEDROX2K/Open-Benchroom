# Open Benchroom: Build Spec

Read this whole file before writing code. Build in milestone order (section 14). Each milestone has acceptance tests you must pass before starting the next.

## 0. Rules for the builder
- Windows 11 only. Node.js v24. Plain JavaScript (ES modules). No build step, no bundler, no TypeScript.
- Zero npm dependencies, except Electron (the window shell; see DECISIONS.md). Use Node built-ins (http, fs, path, os, child_process, crypto, test). If you think a dependency is required, stop and ask first.
- Everything runs locally. No outbound network calls except to LM Studio at 127.0.0.1:1234.
- Never write user data outside the vault folder.
- Every file write is atomic: write to `<file>.tmp`, then rename over the target.
- Every feature is a module. Core code must work with every non-core module disabled.
- Do not add telemetry, analytics, or update checks.
- Ask before choosing anything listed under section 15 (Open decisions).

## 1. Environment
- OS: Windows 11 Home.
- Model runtime: LM Studio. CLI at `%USERPROFILE%\.lmstudio\bin\lms.exe`.
- API: OpenAI-compatible at `http://127.0.0.1:1234`. Up to 4 concurrent requests.
- Model: Qwen3.5 9B uncensored, Q4_K_M GGUF (~6.5 GB). Thinking-capable.
- GPU: NVIDIA RTX 3050 Laptop, 4 GB VRAM. The model does not fit in VRAM, so part runs on CPU.
- App server: Node HTTP server bound to `127.0.0.1` on a free port (default 4317). Frontend is static files served by the same server.
- Window: Electron (`electron/main.js`) runs the server in-process and shows it in its own windows. Changed from Edge app mode on 2026-12-11; see DECISIONS.md. `node server/index.js --app` still opens an Edge app window as a fallback.

## 2. Repository layout

```
benchroom/
  CLAUDE.md                 # points Claude Code to this spec
  server/
    index.js                # HTTP server, routes, static files
    core/
      vault.js              # vault paths, atomic write, backups
      canvasStore.js        # load/save canvas JSON, validation
      events.js             # event bus
      modules.js            # module loader, manifest validation
      gateway.js            # LM Studio client, queue, retries, cancel
      pipeline.js           # the 12-stage Enter pipeline
      telemetry.js          # CPU, RAM, GPU sampling; model state
      logger.js             # request/response logs
    modules/                # every feature as a folder (see section 6)
  web/
    index.html
    app.js                  # shell, router, module host
    canvas/                 # canvas engine (DOM + SVG or canvas 2D)
    inspector/
    sound/
  modules/                  # built-in modules, each with manifest.json
    quick-chat/
    voices/
    lenses/
    modes-debate/
    ...
  test/
```

Vault (user data, outside the repo), default `%USERPROFILE%\Benchroom`:

```
Benchroom/
  canvas/<canvas-name>.canvas      # JSON, one file per canvas
  daily/YYYY-MM-DD.md              # journal, plain Markdown
  quick/YYYY-MM-DD.md              # quick chat logs
  voices/<voice-id>.json           # voice definitions
  lenses/<lens-id>.json            # lens definitions
  presets/tweaks.json              # output tuning presets
  summaries/                       # compaction outputs (also linked as nodes)
  logs/YYYY-MM-DD/<requestId>.json # request/response logs
  private/                         # private journal, private canvases, private logs
  backups/YYYY-MM-DD.zip           # daily snapshot, keep last 14 (zip via PowerShell Compress-Archive)
  settings.json
```

## 3. Data formats

### 3.1 Canvas file (`*.canvas`)
Plain JSON, UTF-8, pretty-printed with 2 spaces.

```json
{
  "format": "benchroom-canvas",
  "version": 1,
  "id": "c_01HXYZ...",
  "title": "Should I move cities",
  "mode": "decision-matrix",
  "private": false,
  "createdAt": "2026-12-10T10:00:00Z",
  "updatedAt": "2026-12-10T10:05:12Z",
  "view": { "x": 0, "y": 0, "zoom": 1 },
  "nodes": [
    {
      "id": "n_root",
      "type": "prompt",
      "x": 0, "y": 0, "w": 320, "h": 120,
      "text": "Should I move cities?",
      "voice": null,
      "lens": null,
      "tags": [],
      "color": null,
      "pinned": false,
      "starred": false,
      "collapsed": false,
      "frameId": null,
      "status": "done",
      "history": [],
      "createdAt": "2026-12-10T10:00:00Z",
      "updatedAt": "2026-12-10T10:00:00Z",
      "generation": {
        "requestId": null,
        "model": null,
        "settings": {},
        "contextScope": { "ancestors": true, "linkedNodes": false, "voices": [] },
        "contextPacketPath": null
      }
    }
  ],
  "edges": [
    { "id": "e_1", "from": "n_root", "to": "n_b1", "label": "Against", "kind": "lens" }
  ],
  "frames": [
    { "id": "f_1", "title": "Pros", "x": -40, "y": -40, "w": 600, "h": 400, "color": "#334" }
  ]
}
```

Rules:
- `id` values are prefixed (`c_`, `n_`, `e_`, `f_`) and generated with `crypto.randomUUID()`.
- `type` is one of: `prompt, reply, note, voiceReply, lensReply, summary, scene, argument, rebuttal, choice, outcome, claim, evidence, counter, judgeSummary, matrixCell`.
- `status` is one of: `idle, queued, streaming, done, error, cancelled`.
- `history` keeps the previous text values, newest last, max 50 entries.
- Unknown fields must be preserved on save (forward compatibility).
- A canvas with a `version` higher than the app supports opens read-only.

### 3.2 Voice file (`voices/<id>.json`)

```json
{
  "format": "benchroom-voice",
  "version": 1,
  "id": "skeptic",
  "name": "Skeptic",
  "role": "Against lens",
  "font": "Georgia",
  "color": "#c0392b",
  "avatar": null,
  "soundMotif": "motif-low-two",
  "systemPrompt": "You find the weakest assumption and press it. You never accept a claim without evidence. Be direct. Keep replies under 200 words unless asked.",
  "memoryScope": "thread",
  "defaultModel": null,
  "defaultTweakPreset": null,
  "builtIn": true
}
```

Built-in voices are copied to `voices/` on first run. Users edit the copy. Built-in originals in `modules/voices/presets/` are never changed.

### 3.3 Lens file (`lenses/<id>.json`)

```json
{
  "format": "benchroom-lens",
  "version": 1,
  "id": "dark-side",
  "name": "Dark side",
  "color": "#5b1f1f",
  "voice": "dark-side-analyst",
  "systemPrompt": "Analyse the unethical or illegal angles of the idea at a strategic and conceptual level: who is harmed, which laws apply, what the incentives are. Do not give step-by-step instructions, operational detail, or methods for causing harm.",
  "builtIn": true
}
```

Default lenses: `against`, `beyond`, `ethical`, `dark-side`, `business`, `soul`, `custom`.

### 3.4 Tweak preset (`presets/tweaks.json`)

```json
{
  "format": "benchroom-tweaks",
  "version": 1,
  "presets": [
    {
      "id": "quick-answer",
      "name": "Quick answer",
      "builtIn": true,
      "tweaks": { "length": "short", "tone": "plain", "format": "prose", "stance": "neutral", "creativity": 0.4, "depth": "quick", "language": "default", "thinking": false }
    }
  ]
}
```

### 3.5 Journal day (`daily/YYYY-MM-DD.md`)

```markdown
---
format: benchroom-journal
version: 1
date: 2026-12-10
mood: ""
tags: []
---

Free-form text here.
```

Frontmatter `mood` and `tags` stay empty unless the user fills them.

### 3.6 Context packet (saved per generation, stored in `logs/`)

```json
{
  "requestId": "r_01HXYZ...",
  "nodeId": "n_b1",
  "included": [ { "nodeId": "n_root", "reason": "ancestor", "tokens": 18 } ],
  "summarized": [ { "nodeIds": ["n_a", "n_b"], "summaryNodeId": "n_s1", "tokensBefore": 900, "tokensAfter": 140 } ],
  "excluded": [ { "nodeId": "n_p1", "reason": "private, out of scope" } ],
  "tokenCount": 1240,
  "tokenLimit": 8192,
  "finalMessages": [ { "role": "system", "content": "..." }, { "role": "user", "content": "..." } ]
}
```

### 3.7 Request log (`logs/YYYY-MM-DD/<requestId>.json`)

```json
{
  "requestId": "r_01HXYZ...",
  "startedAt": "2026-12-10T10:02:00.123Z",
  "endpoint": "POST http://127.0.0.1:1234/v1/chat/completions",
  "requestBody": { "model": "qwen3.5-9b-uncensored", "messages": [], "temperature": 0.7, "stream": true, "max_tokens": 800, "reasoning_effort": "none" },
  "attempts": [ { "n": 1, "status": 500, "reason": "model loading", "waitedMs": 1000 }, { "n": 2, "status": 200, "waitedMs": 0 } ],
  "timing": { "queuedMs": 0, "firstTokenMs": 2100, "totalMs": 18340 },
  "usage": { "prompt_tokens": 1240, "completion_tokens": 310 },
  "finishReason": "stop",
  "responseText": "...",
  "thinkingText": null,
  "error": null
}
```

Private requests (`private: true` on the node) are written to `private/logs/` and the `requestBody` is stored with content redacted to `[private]` unless the user chooses otherwise.

### 3.8 Settings (`settings.json`)

```json
{
  "vaultPath": "C:\\Users\\<user>\\Benchroom",
  "lmStudio": { "baseUrl": "http://127.0.0.1:1234", "model": "qwen3.5-9b-uncensored", "maxConcurrent": 4 },
  "retry": { "maxAttempts": 5, "backoffMs": [1000, 2000, 4000, 8000, 16000] },
  "timeouts": { "firstTokenMs": 120000, "totalMs": 300000 },
  "defaults": { "mode": "launcher", "temperature": 0.7, "maxTokens": 800, "thinking": false, "tweakPreset": "quick-answer" },
  "contextTokenLimit": 8192,
  "backups": { "keep": 14 },
  "logs": { "retentionDays": 30 },
  "quickChatHotkey": "Ctrl+Alt+Space",
  "sound": { "enabled": false, "master": 0.5, "signals": {} },
  "theme": "dark",
  "modules": { "enabled": ["*"], "disabled": [] }
}
```

`contextTokenLimit` must be set by the user to match the model's loaded context length. Do not guess it. Read it from LM Studio if the API exposes it. If not, ask the user.

## 4. The LM Studio API contract

### 4.1 Non-streaming request

```
POST http://127.0.0.1:1234/v1/chat/completions
Content-Type: application/json

{
  "model": "qwen3.5-9b-uncensored",
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": "..." }
  ],
  "temperature": 0.7,
  "max_tokens": 800,
  "stream": false,
  "reasoning_effort": "none"
}
```

Response (abridged):

```json
{
  "choices": [ { "index": 0, "message": { "role": "assistant", "content": "..." }, "finish_reason": "stop" } ],
  "usage": { "prompt_tokens": 1240, "completion_tokens": 310, "total_tokens": 1550 }
}
```

### 4.2 Streaming request
Set `"stream": true`. The response is Server-Sent Events. Each line starts with `data: ` followed by a JSON chunk. The stream ends with `data: [DONE]`.

```
data: {"choices":[{"index":0,"delta":{"content":"Hel"},"finish_reason":null}]}
data: {"choices":[{"index":0,"delta":{"content":"lo"},"finish_reason":null}]}
data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}
data: [DONE]
```

Parse line by line. Buffer partial lines across chunks. Ignore empty lines and `:` comment lines.

### 4.3 Rules the gateway must follow
- Always send `reasoning_effort: "none"` unless the user explicitly enables thinking. This is the only setting that reliably disables thinking in this setup. Do not use `enable_thinking`, `/no_think`, or `reasoning_effort: "low"`.
- On HTTP 500 or 503 (model loading), retry using `retry.backoffMs`. Log each attempt with its reason.
- On a connection refused error, do not retry. Set the footer model status to "offline" and show a clear message with the LM Studio start-up hint.
- Max 4 concurrent requests. Extra requests wait in the queue in FIFO order.
- Cancel: abort the HTTP request with an AbortController. Set the node status to `cancelled`. Keep any partial text, marked as partial.
- Read the model id from `GET /v1/models` on startup, and show it in the footer. If the configured model is missing, show the list and ask the user to pick one.

### 4.4 Token counting
LM Studio's usage field gives prompt tokens only after a response. For budgeting before send, use an estimate of 4 characters per token, and replace it with the real count from `usage` after each reply. Show the estimate as "~". Log the difference so the estimate can be tuned.

## 5. The Enter pipeline (exact stages)

Each stage is a function `(ctx) => ctx`. The pipeline runs stages in order. Each stage records `{ name, status, startedAt, durationMs, input, output, warnings }` into the run record, which the Inspector shows.

| # | Stage | Input | Output | Failure behavior |
|---|---|---|---|---|
| 1 | input | raw text, attachments, excerpt selection, @mentions, slash commands | normalized `ctx.request` | empty input stops the run with no record |
| 2 | resolve | `ctx.request`, active mode, active canvas | `ctx.target` (node, voice, lens, mode, tweaks) | if voice is off in this mode, warn and use the mode default |
| 3 | scope | `ctx.target`, scope rules | `ctx.scoped` (included, excluded with reasons) | none |
| 4 | compact | `ctx.scoped`, token estimate | `ctx.messages` (summary nodes created if over budget) | if compaction fails, stop and show the error; do not send a partial context |
| 5 | buildPrompt | voice system prompt, mode rules, tweak instructions, scoped content | `ctx.messages` | none |
| 6 | budget | `ctx.messages` | `ctx.tokenEstimate`, warning if >85% of `contextTokenLimit` | if >100%, stop and ask the user to compact or trim |
| 7 | queue | gateway queue | slot acquired | none |
| 8 | send | `ctx.messages`, settings | HTTP request | connection refused: stop, status offline |
| 9 | receive | SSE stream | `ctx.responseText`, timing, usage | 5xx: retry with backoff; timeout: stop with error |
| 10 | postProcess | `ctx.responseText` | cleaned text; thinking removed if disabled; format check | empty reply: retry once, then show error |
| 11 | write | cleaned text | new node, edges, saved canvas (atomic), request log, context packet | write error: keep text in the UI and offer retry |
| 12 | hooks | event bus | module hooks run after save | a failing hook is logged and does not undo the save |

Run record shape (shown in Inspector):

```json
{
  "runId": "run_01HXYZ...",
  "requestId": "r_01HXYZ...",
  "stages": [
    { "name": "resolve", "status": "ok", "durationMs": 2, "input": {}, "output": {}, "warnings": [] }
  ],
  "result": { "nodeId": "n_b1", "status": "done" }
}
```

Enter behavior:
- Enter sends. Shift+Enter inserts a newline. Ctrl+Enter sends and opens the Inspector at stage 8.
- Step mode: pauses after stage 6. Shows the full request body. The user can edit the messages (JSON) and must press Send.
- Dry run: runs stages 1 to 6, stores the run record, and does not call the model.
- Replay: takes a stored request body and sends it unchanged, or with one field changed in the UI.

## 6. Module system

### 6.1 Manifest (`modules/<id>/manifest.json`)

```json
{
  "id": "modes-debate",
  "name": "Debate",
  "version": "0.1.0",
  "requires": ["voices", "lenses", "canvas"],
  "settings": [
    { "key": "defaultRounds", "type": "number", "min": 1, "max": 5, "default": 2, "label": "Default rounds" }
  ],
  "commands": [
    { "id": "debate.start", "title": "Start a debate", "shortcut": null, "run": "start" }
  ],
  "panels": [
    { "id": "debate.setup", "where": "newCanvasDialog" }
  ],
  "nodeTypes": ["argument", "rebuttal", "judgeSummary"],
  "hooks": {
    "beforeScope": "beforeScope",
    "beforeSend": null,
    "afterResponse": "afterResponse",
    "onSave": null
  },
  "events": { "emits": ["debate.round.done"], "listens": ["node.created"] },
  "entry": "index.js"
}
```

Loader rules:
- Read every manifest at startup. Validate required keys and types. A broken module is skipped with a visible error in Settings > Modules. The app still starts.
- Resolve `requires`. If a required module is disabled, the dependent module is disabled too, with a reason shown.
- A module's `entry` exports `{ init(api), start(api), stop(api) }`. `api` gives: `events`, `storage` (only its own folder and vault paths it declares), `gateway` (send requests through the pipeline), `ui` (register panels and commands).
- Modules cannot import each other's internal files. They use events and `api.call(moduleId, action, args)` for declared actions only.

### 6.2 Core events

| Event | Payload | Emitted by |
|---|---|---|
| `canvas.opened` | `{ canvasId }` | canvas |
| `node.created` | `{ canvasId, node }` | canvas |
| `node.updated` | `{ canvasId, nodeId, patch }` | canvas |
| `run.stage` | `{ runId, stage }` | pipeline |
| `run.finished` | `{ runId, nodeId, status }` | pipeline |
| `request.queued` / `request.started` / `request.chunk` / `request.done` / `request.error` | `{ requestId, ... }` | gateway |
| `model.state` | `{ state: "loading"｜"loaded"｜"unloaded"｜"offline", model }` | gateway / telemetry |
| `telemetry.sample` | `{ cpu, ramUsedGb, gpuUtil, vramUsedGb, gpuTempC, tokensPerSec }` | telemetry (every 250 ms) |
| `mode.changed` | `{ canvasId, from, to }` | modes |
| `sound.play` | `{ signal, params }` | any module (sound module plays it) |

### 6.3 Built-in module list (each one optional)

| Module | Core or optional | Notes |
|---|---|---|
| canvas | core | nodes, edges, frames, zoom, graph view |
| storage | core | vault, canvas store, atomic writes, backups |
| gateway | core | LM Studio client, queue, retries, cancel |
| pipeline | core | 12 stages |
| telemetry | core | CPU, RAM, GPU, model state |
| inspector | optional, default on | timeline, API view, LLM visibility |
| quick-chat | optional | home input, hotkey, "@voice" |
| voices | optional | editor, presets |
| lenses | optional | default lenses, excerpt actions, suggestions |
| tweaks | optional | control bar, presets, output contract |
| journal | optional | daily notes, day view |
| context | optional | scope rules, compaction, token bar |
| search | optional | full-text, backlinks |
| export | optional | Markdown, Obsidian, JSON |
| sound | optional, default off | signals |
| modes-debate, modes-socratic, modes-council, modes-scene, modes-private, modes-decision, modes-scenario, modes-evidence, modes-bench | optional | one per mode |
| themes | optional | dark and light |

## 7. Lenses and excerpt actions

- Clicking a lens on a node creates a `lensReply` node linked by an edge with `kind: "lens"` and `label` equal to the lens name.
- Excerpt actions on highlighted text: Reply (the new prompt includes the quoted text as a block quote), Argue (runs `against` on the excerpt), Expand (runs `beyond` on the excerpt), Ask [voice], Run lens.
- Suggested lenses: one request asks the model for up to 4 lens suggestions in JSON: `[{ "lensId": "...", "why": "..." }]`. If the output is not valid JSON, show "could not suggest lenses" and log it. Suggestions are shown as chips. Nothing runs until the user clicks a chip.
- Dark side: the system prompt in 3.3 is fixed. The user may edit the lens text, but the app shows a notice if the text asks for operational detail, and keeps the original prompt as the default that can be restored.

## 8. Output tuning

Each control maps to instructions added to the system prompt, in this fixed order: length, tone, format, stance, depth, language. Temperature and thinking are model settings, not prompt text.

| Control | Values | Prompt instruction added | Model setting |
|---|---|---|---|
| Length | one line, short, medium, long, token slider | "Answer in one line." / "Keep it under 120 words." / "Keep it under 300 words." / "Be thorough." | max_tokens: 60, 200, 500, 1200, or the slider value |
| Tone | plain, warm, blunt, academic, playful, formal | "Use a {tone} tone." | none |
| Format | prose, bullets, numbered steps, table, outline, JSON | "Format the answer as {format}." | none |
| Stance | neutral, supportive, critical, devil's advocate | "Take a {stance} stance." | none |
| Creativity | 0.1 to 1.2 | none | temperature |
| Depth | quick, standard, deep | "Go {depth}." | deep enables thinking |
| Language | default, or a chosen language | "Reply in {language}." | none |
| Thinking | on, off | none | reasoning_effort: "none" when off |

The Inspector's "Build prompt" stage lists each instruction with the control that produced it.

## 9. UI specification

### 9.1 Home (launcher)
Order, top to bottom: search bar; quick chat input; Continue (last canvas with preview and Open); Today (today's journal, yesterday's first line as prompt); New canvas (mode cards); Starter canvases; Voices gallery; Recent (last 10); footer (vault path, model state dot and name, sound toggle, settings).

Mode cards: one card per mode, each showing its card text (section 10.2 of the brief) and a Start button. A card opens its setup dialog, then creates the canvas.

### 9.2 Canvas screen
- Top bar: canvas title (editable), mode chip (click to switch mode), graph-view toggle (G), sound toggle, Inspector toggle (I).
- Main area: infinite canvas. Pan with middle mouse or Space+drag. Zoom with the wheel, 10% to 300%.
- Below 42% zoom: switch to graph view automatically.
- Nodes: rounded rectangles. Header shows the voice or lens name in its color. Body shows text rendered as Markdown (no raw HTML). Footer shows status and actions (Reply, Lens, Ask, Pin, Star, More).
- Node status colors: queued (gray), streaming (pulsing border in the voice color), done (no border), error (red border with retry).
- Edges: curved lines from the bottom of the parent to the top of the child. Label shown on hover.
- Frames: resizable boxes with a title bar. Nodes inside move with the frame.
- Minimap: bottom-right, 180×120 px.
- Right side panel (when open): Inspector.

### 9.3 Graph view
- Root node larger, white fill.
- Node size = base size + 2 px per connection, capped at 3× base.
- Links: 1 px, gray. Hover on a node: its neighbors and links stay bright, others dim to 15% opacity, and the hovered node gets a purple outline.
- Labels: shown when zoom > 60%, or for hovered nodes.
- Streaming nodes: a pulse animation (2 Hz) on the node's outline.
- Physics: a simple force layout (repulsion between nodes, spring along edges). Dragging a node pins it until double-click.

### 9.4 Inspector panel
Tabs:
1. Pipeline: the 12 stages for the selected run, each row expandable. Shows status, duration, and input/output summary.
2. API: request body (pretty JSON, with each message labeled by source), response, attempts. Buttons: Copy as curl, Copy as JS, Save log, Redact, Diff with another run.
3. Context: the context packet (included, summarized, excluded with reasons), token bar with estimate and limit.
4. Model: state, model name, tokens per second (live), time to first token, context fill, queue depth, error history, GPU and CPU mini-graphs.

Enter options are buttons in the composer: Send (Enter), Step, Dry run. Replay is in the API tab.

### 9.5 Composer (chat inputs, quick chat, node reply)
- Text box. Enter sends. Shift+Enter newline. Ctrl+Enter sends and opens Inspector at Send.
- Control bar above the box: length, tone, format, stance, creativity (slider), depth, language, thinking, preset chip. Each control shows its current value. Changes apply to the next send.
- "@" opens a voice picker. "/" opens a command list (mode switch, lens, compact, export).

### 9.6 Quick chat panel
- A panel on the right of the app window (400 px, resizable), opened by the hotkey or the home input. The hotkey brings the app to the front first. Changed from a separate always-on-top window on 2026-12-11. The panel stays open while you move between screens.
- Header: title (auto from first message), mode chip, voice chips for active voices, new chat, save menu (keep, send to canvas, send to journal), close (Esc).
- Body: messages in order. Each message shows the voice name and color if it is not the default model.
- Composer as in 9.5.

### 9.7 Journal screen
- Day view with date header, a text area (autosave every 2 s after typing stops), prompt line from yesterday's first line, and a sidebar listing the day's quick chats and canvases.
- Calendar strip at top for quick navigation.

### 9.8 Settings screen
Sections: Vault (path, open folder, backup now); Model (base URL, model picker from `/v1/models`, max concurrent, retry, timeouts, context token limit); Defaults (mode, temperature, max tokens, thinking, tweak preset); Quick chat (hotkey); Sound (enable, master volume, per-signal volume and preview, quiet hours, headphones-only); Modules (list, enable/disable, errors); Logs (retention days, open logs folder); Theme.

## 10. Default content

### 10.1 Built-in voices
Each has a font, color, role, and system prompt (exact text in the table below). Voice files are created from these on first run.

| id | name | role | font | color | system prompt |
|---|---|---|---|---|---|
| skeptic | Skeptic | Against lens | Georgia | #c0392b | You find the weakest assumption and press it. You never accept a claim without evidence. Be direct. Keep replies under 200 words unless asked. |
| dreamer | Dreamer | Beyond lens | Segoe Print | #8e44ad | You think about next-order possibilities and what becomes true if this works. Be optimistic but specific. Keep replies under 200 words. |
| ethicist | Ethicist | Ethical lens | Garamond | #16a085 | Describe the most ethical way to pursue this idea. Name who is affected and how. Keep replies under 200 words. |
| dark-side-analyst | Dark Side Analyst | Dark side lens | Courier New | #5b1f1f | Analyse the candid unethical or illegal angles at a strategic and conceptual level: who is harmed, which laws apply, what incentives exist. Do not give step-by-step instructions, operational detail, or methods. |
| builder | Builder | Business lens | Bahnschrift | #d35400 | Focus on monetization, the business model, and the first customer. End with the first concrete step for this week. |
| friend | Friend | Soul lens | Candara | #e84393 | Be warm and human. Focus on meaning and wellbeing. Ask how the person is doing. You are not a therapist; suggest professional help when a situation calls for it. |
| questioner | Questioner | Socratic | Corbel | #2980b9 | Ask one question at a time. Never give answers, conclusions, or advice. You may ask why the person wants an answer. |
| future-you | Future You | Long-term | Cambria | #f1c40f | Speak as the person five years from now. Be honest about what changed and what did not. Keep replies under 150 words. |
| editor | Editor | Clarity | Consolas | #7f8c8d | Cut words. Tighten claims. Flag vague language and name what is missing. Show the revised text. |
| historian | Historian | Precedent | Garamond | #6e2c00 | Find past cases similar to this idea and what happened next. Say which facts you are unsure of. |
| child | Child | Curiosity | Segoe Script | #f9ca24 | Ask naive "why" questions that expose hidden assumptions. Keep each question short. |
| stoic | Stoic | Control | Georgia | #546e7a | Separate what the person controls from what they do not. Use short sentences. |
| coach | Coach | Action | Bahnschrift | #27ae60 | Turn the idea into the next concrete step with a deadline. One step only. |
| engineer | Engineer | Feasibility | Cascadia Code | #2d3436 | Assess feasibility, cost, and failure modes. Use numbers where you can and say when you are estimating. |
| poet | Poet | Imagery | Palatino Linotype | #fd79a8 | Find the metaphor and the feeling under the idea. Keep it to one short paragraph. |
| devils-advocate | Devil's Advocate | Steelman opponent | Georgia | #000000 | Argue the opposite of the idea as strongly as you can. Then state in one sentence what would make you wrong. |
| judge | Judge | Neutral summary | Cambria | #bdc3c7 | Summarize both sides. Give points of agreement, points of disagreement, and what evidence would change the verdict. Do not take a side. |

### 10.2 Starter canvases
Each is a canvas file template in `modules/starters/` with the listed nodes and voices. Starters are copied into the vault when opened.

1. Decision: root "Should I ..." · mode decision-matrix · voices skeptic, future-you, builder, friend.
2. Weekly check-in: root "How was my week?" · mode private-journal · voices friend, coach, stoic.
3. Idea incubator: root idea · mode scenario-tree · voices dreamer, engineer, builder, skeptic.
4. Belief test: root "I believe ..." · mode debate · voices devils-advocate, historian, skeptic.
5. Socratic dig: root question · mode socratic · voices questioner, child.
6. Scene: root setting · mode scene-engine · voices user-defined.
7. Writing draft: root paragraph · mode side-by-side-bench · voices editor, poet.
8. Private gossip log: local only · mode private-journal · stored in `private/`.

### 10.3 Default tweak presets
- Quick answer: length short, tone plain, format prose, stance neutral, creativity 0.4, depth quick, thinking off.
- Deep dive: length long, tone plain, format outline, stance neutral, creativity 0.6, depth deep, thinking on.
- Brainstorm: length medium, tone playful, format bullets, stance supportive, creativity 1.0, depth standard, thinking off.
- Strict facts: length short, tone plain, format prose, stance neutral, creativity 0.1, depth standard, thinking off.
- Short and blunt: length one line, tone blunt, format prose, stance critical, creativity 0.4, depth quick, thinking off.

## 11. Modes (behavior the code must implement)

For each mode, the module defines: `setup` (fields in the new-canvas dialog), `layout`, `scope` rules, `hooks`, and `outputs`.

- Debate: setup takes a claim, two sides (default skeptic vs dreamer), rounds 1 to 5. Layout: two columns. Round n: each side replies to the claim and to its own prior arguments. Judge runs after the last round, with the full transcript. Stop rule: a "stop" command ends early and runs the Judge.
- Socratic: setup takes a question, depth 1 to 5, stop word (default "enough"). Only questioner replies. Each user answer becomes a node. After depth follow-ups, the questioner stops and the app asks the user to type the stop word or continue. Output: a summary node created by the summary voice (uses the Editor voice's instructions), listing user conclusions and open questions.
- Persona Council: setup takes a question and 3 to 6 voices. Round 1: each voice gets only the question. Round 2: each voice gets all round 1 answers and must name one voice to respond to. Output: a conflict map node, built from round 2 text.
- Scene Engine: setup takes a setting, a character list (name and one sentence each), and the user role. Each character is a voice with scene memory scope. A pinned state node holds location, knowledge, relationships, and open threads, updated after each scene.
- Private Journal: daily entries plus private threads. Prompts rotate from a fixed list of three. Private threads only include Friend when opened. Lock icon on every private node. Excluded from normal search.
- Decision Matrix: setup takes options (2 to 6) and criteria (3 to 7) with weights (1 to 5). Grid nodes are `matrixCell`. Each cell is scored by the model with a JSON response: `{ "score": 1-5, "reason": "..." }`. Invalid JSON triggers one retry. The weighted total per option is computed in code, not by the model. The Skeptic note is a separate reply.
- Scenario Tree: setup takes one idea. Three branches (1, 5, 20 years). Each branch returns best, base, worst, assumptions, early warning sign, as a structured reply with those headings.
- Evidence: node tags claim, evidence, counter, unsupported. Confidence is set by the user. A claim with no linked evidence gets the "needs source" flag in code. The model does not browse.
- Side-by-side Bench: one prompt, 2 to 4 combinations (model plus settings). Each combination runs in its own column. Ratings (1 to 5 and a reason) are saved to `benchmarks/<promptId>.json` in the vault. Scoreboard is computed in code.

## 12. Sound

- Engine: Web Audio API in the browser (the Electron window).
- Load signals: the server sends `telemetry.sample` at 4 Hz to the browser over a WebSocket or Server-Sent Events stream (built into Node, no dependency). The browser turns samples into sound.
- CPU ticks: a short click per tick. Tick interval = 1000 ms / (1 + cpu/10), so idle is about 1 tick per second and 100% CPU is about 11 ticks per second. Cap at 15.
- GPU hum: a sine oscillator. Frequency 60 Hz + gpuUtil × 1.5 Hz. Gain = 0.02 + gpuUtil × 0.0005.
- Memory warning: a two-note tone when VRAM used > 90% of total, rate-limited to once every 30 seconds.
- Heat: a low pulse when gpuTempC > 85 or CPU reports thermal throttling where available.
- Token ticks: one click per streamed token. Click pitch rises slightly with the position in the reply so long replies do not sound flat.
- Prompt processing: a soft steady tone from request start to first token.
- Model load: a rising sweep (200 to 800 Hz over 600 ms). Unload: falling sweep.
- Queue: a short chime when a queued request starts.
- Retry: one low note per retry.
- Complete: a two-note rising chime. Error: a single short low buzz, different timbre.
- Voice motifs: a 3-note pattern per voice, played when the voice's reply starts. Each voice has its own motif in the voice file.
- Private requests: only generic signals. No voice motifs. No token ticks if the setting "quiet private" is on (default on).
- All sound is off by default. The footer toggle turns it on.

## 13. Acceptance tests per milestone

Use Node's built-in test runner (`node --test`). UI tests are manual checklists.

### v0.3 Core
- [ ] `npm start` starts the server, serves `/`, and opens the Electron window.
- [ ] Vault is created on first run with the folders in section 2 and default settings.
- [ ] Creating a canvas writes a valid `.canvas` file (validated by a test).
- [ ] A forced crash mid-write leaves the previous file intact (test by killing the process between `.tmp` write and rename).
- [ ] Backup creates `backups/YYYY-MM-DD.zip` and deletes the 15th-oldest.
- [ ] Module loader skips a broken manifest and shows the error in Settings.
- [ ] Pipeline runs all 12 stages in dry-run mode and records a run.
- [ ] Journal day file autosaves after 2 s idle.
- [ ] Home shows the model state. With LM Studio stopped, the footer says "offline".

### v0.4 Voices and API view
- [ ] Gateway sends the exact body in section 4.1 (test against a mock server on a test port).
- [ ] SSE parser handles chunks split mid-line (test with a fixture).
- [ ] 500 response triggers retries with the listed backoff and logs each attempt.
- [ ] Cancel stops the stream and keeps partial text marked as partial.
- [ ] Ask any voice from a node creates a child node with the voice tag.
- [ ] "@voice" in quick chat adds the voice reply to the same chat.
- [ ] API tab shows request and response, and "Copy as curl" runs against LM Studio.
- [ ] Tokens per second updates live during a stream.

### v0.5 Tuning, context, sound
- [ ] Each tuning control changes the system prompt in the Build prompt stage, in the fixed order.
- [ ] Step mode pauses at stage 6 and sends the edited body.
- [ ] Context scope excludes private nodes unless selected, and the Inspector lists each exclusion.
- [ ] Compaction creates a summary node, links it to its sources, and leaves the originals unchanged.
- [ ] Token budget bar shows an estimate and switches to the real count after the reply.
- [ ] Sound off by default. CPU ticks follow load (verify with a CPU burn script).

### v0.6 Core modes
- [ ] Debate runs the set number of rounds and produces a Judge node.
- [ ] Socratic: the questioner never produces a non-question (test with 20 sample turns; a regex check flags statements).
- [ ] Persona Council round 2 sees round 1 and not the question alone.
- [ ] Scene Engine state node updates after each scene.
- [ ] Private Journal content never appears in a request log that is not under `private/`.

### v0.7 Structured modes
- [ ] Decision Matrix totals are computed in code and match a hand-checked example.
- [ ] Invalid JSON from a cell retries once, then shows an error on that cell.
- [ ] Bench stores a rating per prompt and per model and the scoreboard matches.

### v0.8 Search and export
- [ ] Search finds a word in a canvas, a journal day, and a quick chat.
- [ ] Export a canvas to Markdown with wikilinks. Open in Obsidian and check links resolve.
- [ ] Import a Markdown file as a canvas with a root node.

## 14. Milestones (build order)

1. v0.3 Core and home. Vault, storage, gateway (non-streaming first), pipeline with dry-run, module loader, home page, quick chat with hotkey (see decision 15.2), journal, backups, Inspector pipeline tab.
2. v0.4 Voices, API view, streaming. SSE parser, cancel, Ask any voice, "@voice", API tab, live model stats.
3. v0.5 Tuning, context, sound. Control bar, presets, step mode, context scope, compaction, token bar, sound (load and model signals).
4. v0.6 Modes A: Debate, Socratic, Persona Council, Scene Engine, Private Journal, starter canvases.
5. v0.7 Modes B: Decision Matrix, Scenario Tree, Evidence, Side-by-side Bench, output contract.
6. v0.8 Search, backlinks, Markdown and Obsidian export and import, rename Ezuthu to Open Benchroom throughout the code, `git init`.

Do not start a milestone until every checkbox of the previous one is ticked.

## 15. Open decisions (ask before implementing)

1. App name: Open Benchroom or a journal-first name. Affects folder names and the window title.
2. Quick chat hotkey. Edge `--app` cannot register global hotkeys. Options: a tiny PowerShell or AutoHotkey helper started with the app, or a native dependency (breaks zero-dependency rule). Pick one.
3. Canvas storage: plain JSON (as specified) or SQLite for search. Default: JSON.
4. Module format: plain JS with manifest (as specified). Confirm.
5. Inspector default visibility. Default: collapsed.
6. Log retention. Default: 30 days.
7. Whether LM Studio's API returns logprobs for this model. If it does not, the token confidence feature is dropped.
8. Context token limit. Read from LM Studio if exposed, else set by the user in Settings.
9. Search approach: plain text first. Confirm.
10. Journal encryption at rest. Default: off.
11. Sync between PCs later. Not in v1.
12. Default mode at app open. Default: launcher.
13. Whether the GPU hum should poll `nvidia-smi` (costs a process launch per sample). Default: poll every 1 s, not 250 ms, and only when sound is on.
14. Voice system prompts in section 10.1 are first drafts. Review before release.
15. Quick chat save location for chats not sent to canvas or journal: `quick/` daily files. Confirm.

## 16. Definition of done (v1)
- All 9 modes, quick chat, journal, and Inspector work with LM Studio running locally.
- Every checkbox in section 13 is ticked.
- Disabling any optional module leaves the app working.
- No network calls except to 127.0.0.1:1234.
- A fresh vault can be created, used, backed up, and restored from the backup zip.
- The repo has a README that explains setup in 10 steps, written for the user, not for Claude.
