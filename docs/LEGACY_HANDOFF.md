# Open Benchroom — Project Handoff & Discussion Brief

> **Purpose of this document:** a self-contained summary of what has been built so far, how it works, what was learned, and what's open, so it can be shared with another AI or collaborator to plan what comes next.
>
> **Status as of 3 Dec 2026:** v0.2 working and tested end-to-end against a real local model. Not yet in git.

---

## 1. The idea

**Open Benchroom** (formerly *Ezuthu*) is a **thinking canvas** for a large language model running entirely on the user's own Windows PC. It is deliberately **not a chat box**.

- You write **one thought**. It becomes the **root node** at the centre of an infinite canvas.
- The thought **grows outward in every direction into "lenses"**, distinct perspectives that each generate a node:
  - **Against:** the complete opposite.
  - **Beyond:** the optimistic expansion.
  - **Ethical:** the most ethical way to pursue it.
  - **Dark side:** unethical / illegal angles, named candidly (the user chose an uncensored/abliterated model partly for this).
  - **Business:** who pays, the model, the first customer.
  - **Soul:** meaning, wellbeing, helping people.
  - **Any lens the user invents:** name + colour + "how it thinks" instructions.
- **Every node can keep growing:** more lenses, a reply (the same lens answers back), or the model can **suggest new lenses** that fit the topic.
- **Select any text** in any node → Reply / Argue / Expand / apply any lens to just that excerpt.
- **Zoom out** and the canvas becomes a graph that looks like **Obsidian's graph view**: dots, thin links, fading labels, hover highlighting, draggable physics.

**Hard constraints from the user:** Windows only, runs only on this PC, fully local model.

---

## 2. Environment & hardware

| Item | Detail |
|---|---|
| OS | Windows 11 Home |
| Model runtime | **LM Studio** (CLI `%USERPROFILE%\.lmstudio\bin\lms.exe`), OpenAI-compatible API at `http://127.0.0.1:1234`, serves **4 requests in parallel** |
| Model | **Qwen3.5 9B** uncensored fine-tune, Q4_K_M GGUF (~6.5 GB), a "thinking" model |
| GPU | **NVIDIA RTX 3050 Laptop, 4 GB VRAM** |
| Node | v24, no npm packages |
| Browser | Microsoft Edge (app window) |

**Speed:** the model doesn't fit in VRAM, so part runs on the CPU. One lens node takes ~20–40 s. A new topic's 6 auto-lenses stream 4 at a time, ~1–1.5 min total. "Suggest lenses" takes up to about a minute.

**Model quirks discovered**
- Thinking is turned off only by `reasoning_effort: "none"`. `enable_thinking:false`, `/no_think`, and `reasoning_effort:"low"` do **not** work.
- LM Studio loads the model on demand and unloads it after an idle timeout. Requests that arrive while it's loading get **HTTP 500**, so the server retries 5xx with backoff.

---

## 3. Architecture

Zero dependencies, no build step.

```
OpenBenchroom.vbs / .cmd → node server.js --app
server.js (127.0.0.1:4317)
  /api/generate  build prompt for one lens (+ thread path, optional quoted excerpt, mode lens|reply),
                 stream from LM Studio, re-emit SSE {t:'c'|'r'|'wait'|'done'|'error'}; retries 5xx
  /api/suggest   ask model for 4 topic-specific lenses as JSON
  /api/types     GET/PUT lens types (built-ins + user edits/customs → data/types.json)
  /api/pages     CRUD pages → data/pages/*.json
  /api/status, /api/lm/start (starts LM Studio + loads model), /api/heartbeat (server exits when window closes)
Edge --app window → public/
  index.html   shell: top bar, pages + lenses panels, selection toolbar, lens picker, lens editor modal
  app.js       canvas: nodes, rendering, composer, generation, picker, selection, lenses, undo, pages
  layout.js    radial placement + force simulation
  graph.js     Obsidian-style canvas renderer for the zoomed-out view
  style.css    dark theme; lens cards tinted with color-mix() from the lens colour
```

### Data model
```jsonc
// page
{ "id": "uuid", "v": 2, "title": "…", "view": {"x":0,"y":0,"z":1}, "nodes": [ … ] }
// user node (root has parent null)
{ "id": "…", "kind": "user", "parent": null, "x": 0, "y": -40, "w": 460, "text": "…", "quote": null, "pinned": false }
// lens node — keeps a snapshot of its lens, so editing/deleting a lens type never breaks old nodes
{ "id": "…", "kind": "ai", "parent": "<id>", "x": 0, "y": 0, "w": 360,
  "lens": {"id": "dark", "name": "Dark side", "color": "#d8806e", "prompt": "…"},
  "mode": "lens" | "reply", "quote": "excerpt or null", "text": "…", "reasoning": "…",
  "status": "streaming|done|stopped|error", "think": false, "expanded": false, "pinned": false }
// lens type (data/types.json)
{ "id": "dark", "name": "Dark side", "color": "#d8806e", "prompt": "how it thinks", "auto": true }
```
Positions: `x` = card centre, `y` = card top (cards grow downward while streaming).

### Growth rules
- **Root / any user thought that isn't a reply** → spawns every lens marked **auto**.
- **User reply under a lens node** → that same lens answers in **reply mode** (conversational, 80 words).
- **+ Grow** on any node → pick any lens, a suggested lens, write your own thought, or create a new lens type.
- **Selected text** → Reply (your words, with quote) / Argue (Against on the excerpt) / Expand (Beyond on the excerpt) / any lens on the excerpt.

### Prompting
System prompt per lens: *"You are "<name>", one lens on Open Benchroom… Your lens: <instructions>"* + rules (be specific, never open with Yes/No/Sure/Great) + format (lens mode: opening sentence + exactly 3 one-sentence bullets, ≤ 90 words; reply mode: 2–4 sentences, ≤ 80 words). The user message contains the **path from root to the node** (who said what, including quotes), then the target: the topic, the node to apply the lens to, the user's reply, or *"apply your lens ONLY to this excerpt"*.

**Deep think:** reason up to `thinkBudget` (500) tokens, then if no answer yet, a second call with thinking off uses the reasoning as notes, so it always ends in an answer.

**Dark side lens (built-in default):** candid, no moralising or refusing: names unethical/illegal tactics, why they'd work, who gets hurt / which law. The built-in text keeps it at **ideas and strategies, not step-by-step instructions**. Like every lens, its instructions are editable from the Lenses panel.

### Layout (layout.js)
- **Placement:** the first lenses around a fresh root are spread evenly (Against left, Beyond right). After that, new children go into the largest free angle within a 160° arc pointing away from the grandparent, so the tree grows outward.
- **Simulation** (runs only while something changes, then sleeps): springs to the parent (rest length from both cards' sizes), long-range repulsion, and **hard rectangle collisions** so cards never overlap. Root and user-dragged cards are pinned; **Tidy** unpins everything.

### Graph view (graph.js)
- Switches on below **42% zoom** (cards fade out, canvas fades in) or with **G**.
- Dots coloured by lens (root white and larger; size grows with connections), thin grey links, labels fade in with zoom.
- Hover lights the neighbourhood in purple and dims everything else. Streaming nodes pulse.
- Drag a dot (physics follows); click a dot to zoom into its card.

---

## 4. Version history

### v0.1: two voices
Single thought → Against (left) / Beyond (right). Follow a branch to continue. Built on a zero-dependency Node server + Edge app window. Fixed: Enter opening a second composer, caret glitch, Deep think never finishing (→ two-phase).

### v0.1.1: UX audit (16 fixes)
Readable "Y" layout, collapsing long replies, text selection, editing thoughts, Ctrl+Z undo with an Undo button, per-node Stop/Retry, tighter prompts (no "Yes," openers, ≤ 90 words), friendly offline errors, inline confirms instead of browser popups, and more.

### v0.2: lenses + graph (this round)
- Generalised the two voices into **lens types**; 6 built-ins, all auto-grow.
- **Custom lenses:** create/edit/delete, colour picker, auto toggle, reset built-ins; stored in `data/types.json`.
- **✨ Suggest lenses:** the model proposes 4 topic-specific lenses; spawn or save them.
- **Radial growth + force layout** replacing the fixed Y layout.
- **Obsidian-style graph view** on zoom-out.
- **Selection toolbar:** Reply / Argue / Expand / Lens on highlighted text; quoted excerpt shown on the node.
- **Reply mode:** reply to a lens and it answers back in character.
- v1 pages are migrated automatically.
- Server retries LM Studio 5xx (found when 5 of 6 lenses failed while LM Studio was reloading the model).

**Tested end-to-end:** topic → 6 lenses (all succeeded), graph view + hover, Argue on selected text, suggest lenses → save, creating a custom lens via the editor, reply-mode answer, v1 migration.

---

## 5. Known limitations

- **Speed** is the main limiter (CPU offload). 6 auto-lenses ≈ 1–1.5 min; Suggest ≈ up to 1 min.
- Graph view has no search/filter, no "local graph" (Obsidian's neighbourhood view), and no grouping legend yet.
- Physics can move cards you're reading while siblings grow (only pinned/dragged cards stay put).
- Regenerating a node doesn't refresh nodes grown from it (no stale indicator).
- Undo covers delete/move/edit, not regenerate; no redo.
- No search across pages, no export.
- Not tested live: the app-window launcher (`OpenBenchroom.vbs`) and the offline-model message.
- No automated tests; not in git; folder still named `AI model`.

---

## 6. Open questions & future directions

### Performance
- A smaller model that fits in 4 GB VRAM for lenses (keep the 9B for Deep think / replies)?
- Per-lens model choice (e.g. a fast model for Business, a strong one for Against)?
- Spawn auto-lenses in priority order, or let the user pick which 2–3 grow first?

### Thinking
- **Synthesis node:** once lenses finish, a centre node that merges them into a decision / plan.
- **Merge / compare:** select two nodes → "where do these agree / conflict?"
- **Lens packs:** saved sets (e.g. "Startup": Business, Against, Legal, Customer; "Personal": Soul, Ethical, 10-years-later).
- **Lens chains:** e.g. Dark side → automatically followed by "How to defend against this".
- Cross-page **related thoughts** via embeddings (LM Studio has `nomic-embed-text` loaded).
- Use the model's **vision**: drop an image on the canvas and grow lenses from it.

### Graph view (closer to Obsidian)
- Search + highlight, filter by lens, local-graph mode, colour-group legend, adjustable forces (link distance, repulsion) like Obsidian's graph settings.

### Voice & input
- The user originally wanted to "talk to it": offline speech-to-text (Whisper) and TTS for reading lenses aloud.

### Platform
- Stay with Node + Edge app window, or Tauri/Electron for an installer, tray, global hotkey?
- Run the model in-process (node-llama-cpp) to drop the LM Studio dependency?
- Git, versioning, tests for layout/collision and the SSE parser.

---

## 7. How to run

1. LM Studio installed with Qwen3.5 9B downloaded (Open Benchroom starts the server and loads the model if needed).
2. Double-click **`OpenBenchroom.vbs`** (or `node server.js --app`).
3. Optional: `powershell -ExecutionPolicy Bypass -File install-shortcut.ps1` for Start menu + Desktop shortcuts.
4. Dev: `node server.js` → http://127.0.0.1:4317.

Lenses are edited in the app (Lenses panel). Defaults live in `BUILTIN_TYPES` in `server.js`; tuning is in `config.json`.
