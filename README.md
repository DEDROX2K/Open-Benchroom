![Open Benchroom](docs/brand/banner.png)

# Open Benchroom

`/ Open source` · `Free/ Forever`

A thinking canvas for the model running on your own PC. There is no chat box. You write **one thought**, and it grows outward from that single point into **lenses**, each a different way of looking at it:

| Lens | What it does |
|---|---|
| **Against** | The complete opposite: the strongest case against it |
| **Beyond** | The optimistic expansion: bigger vision, next step |
| **Ethical** | The most ethical way to pursue it |
| **Dark side** | The unethical / illegal ways it could be pursued or abused, named candidly |
| **Business** | Who pays, the model, pricing, the first customer |
| **Soul** | How it could help meaning, wellbeing and connection |
| *your own* | Create any lens with its own name, colour and instructions |

Every node can grow further: grow more lenses from it, reply to it (the same lens answers back), or **select any text** and Reply / Argue / Expand / apply any lens to just that excerpt. Ask the model to **suggest lenses** that fit the topic, and save the good ones.

Zoom out (or press **G**) and the canvas becomes an **Obsidian‑style graph**: dots coloured by lens, thin links, labels that fade in as you zoom, and hover highlighting a node's neighbourhood. You can drag dots, and the layout is a live physics simulation.

Everything runs locally. The model is served by LM Studio on `127.0.0.1`, pages are saved in `data/pages/`, and your lenses in `data/types.json`.

## Run it

Requirements: Windows, Node 18+, and LM Studio with a chat model downloaded (currently Qwen3.5 9B).

- **Double‑click `OpenBenchroom.vbs`.** It opens Open Benchroom in its own app window and starts LM Studio's server and your model if needed. When you close the window, the server exits by itself.
- `OpenBenchroom.cmd` does the same but keeps a console window open for logs.
- `powershell -ExecutionPolicy Bypass -File install-shortcut.ps1` adds Start menu and Desktop shortcuts.
- Dev: `node server.js`, then open http://127.0.0.1:4317.

## When something fails

Every failure shows its own state on the node, with the fix that works:

| State | Fix |
|---|---|
| **Open Benchroom's server stopped** | A banner appears. Click **Copy start command**, press Win+R, paste, Enter. It restarts the server only (no second window) and the page reconnects by itself. Unsaved changes are kept in the window meanwhile and saved on reconnect. |
| **Model isn't running** | **Start model** (or click the status pill); retries automatically once it's up |
| **Model is still loading** | Retries by itself a few times |
| **No reply for too long** | The reply went silent (4 min before the first word, 90 s between words): Retry |
| **Came back empty** / **Interrupted** / **Stopped** | Retry |
| **Too much context** | **Retry with less context** (only the last couple of steps) |
| **LM Studio returned an error** | Retry; **Details** shows the raw message |

The server logs to `data/benchroom.log`. An unexpected error is logged instead of crashing the server. In app mode the server exits about 20 s after the window closes, or after `idleExitMinutes` (default 10) with no window, and never while something is being written.

## Controls

| Do | How |
|---|---|
| Start a topic | Type in the centre composer, **Enter** |
| Grow a lens from any node | **+ Grow** on the node (or select it and press **+**) |
| Reply to a lens (it answers back) | **↳ Reply**, double‑click the node, or select it + **Enter** |
| Respond to part of a reply | Select the text → **Reply / Argue / Expand / Lens ▾** |
| Suggest new lenses | + Grow → ✨ Suggest lenses (can take a minute) |
| Create / edit lenses | **Lenses** in the top bar (**L**); toggle **auto** to grow it on every new topic |
| Edit your thought | Hover → Edit (its lenses grow again) |
| Graph view | Zoom out below ~40%, or **G** / the Graph button; click a dot to dive in |
| Move nodes | Drag by the label or edge (cards stay pinned); **Tidy** unpins everything |
| Pan / zoom | Drag empty space or scroll / Ctrl+scroll (plain scroll zooms in graph view) |
| Fit everything | **F** |
| Undo (delete, move, edit) | **Ctrl+Z** |
| Stop generating | **Esc** for everything, or hover → Stop on one node |
| Pages | ☰ (**Ctrl+B**); click the title to rename |
| Deep think | Toggle in the top bar: the model reasons first, which is better but slower |

## Configuration — `config.json`

| Key | Default | Meaning |
|---|---|---|
| `port` | 4317 | Local port for Open Benchroom |
| `lmStudioUrl` | `http://127.0.0.1:1234` | LM Studio's OpenAI‑compatible server |
| `model` | `auto` | `auto` uses whichever LLM LM Studio has loaded, or put a model key here |
| `temperature` | 0.8 | Creativity of every lens |
| `maxTokens` | 400 | Reply length cap |
| `thinkBudget` | 500 | With Deep think on, the most tokens spent reasoning before it must answer |

The built‑in lenses are defined in `BUILTIN_TYPES` in `server.js`, but you don't need to touch code: edit any lens (including the built‑ins) from the Lenses panel. "Reset to default" restores a built‑in.

## Performance note

This PC has a 4 GB RTX 3050 Laptop GPU, and the 6.5 GB Qwen3.5 9B doesn't fit in it, so part of it runs on the CPU. LM Studio serves 4 requests at once, so a new topic's six lenses stream four at a time and take roughly 1–1½ minutes in total. A smaller model that fits in VRAM would be several times faster. If LM Studio is still loading the model, Open Benchroom waits and retries automatically.
