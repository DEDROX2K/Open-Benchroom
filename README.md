![Open Benchroom](docs/brand/banner.png)

# Open Benchroom

`/ Open source` · `Free/ Forever`

A thinking bench for the model running on your own PC. Write one thought on a canvas and let it branch; keep a daily journal; ask quick questions from anywhere with a hotkey. Everything stays on your computer: the model runs in LM Studio, and your work is plain files in one folder you own.

> This is v0.3: canvases, journal, quick chat, the Inspector and backups. Voices, modes and search arrive in later versions (see `docs/BUILD_SPEC.md`, section 14).

## Set up (10 steps)

1. Use a Windows 11 PC.
2. Install **Node.js 24** from nodejs.org (the LTS installer is fine).
3. Install **LM Studio** from lmstudio.ai.
4. In LM Studio, download a chat model (Open Benchroom expects `qwen3.5-9b-uncensored`; you can pick another in Settings).
5. Download this repository (Code → Download ZIP) and unzip it somewhere permanent, such as `Documents\Open Benchroom`.
6. Open a terminal in that folder and run `npm install` once (it downloads Electron, the app's window). Then double-click **`OpenBenchroom.vbs`**. Open Benchroom opens in its own window.
7. If the bottom bar says **offline**, click **Start LM Studio** (or open LM Studio, go to Developer, and press Start server).
8. Optional: right-click `install-shortcut.ps1` → Run with PowerShell, to add Start menu and Desktop shortcuts.
9. Your work is saved in **`%USERPROFILE%\Benchroom`**. Change it in Settings → Vault if you like.
10. Press **Ctrl+Alt+Space** from any app to open a quick chat.

## Using it

- **Canvas.** Type a thought and press Enter. Select any node and type to reply to it; branches grow downward. Double-click empty space for a note. Drag nodes by their header; add frames to group them. Zoom out (or press **G**) for the graph view.
- **Inspector** (press **I**). Shows the 12 steps of every request: what was in context, the exact request sent, and what came back. **Dry run** stops before calling the model; **Step** lets you edit the request before it's sent.
- **Journal.** One page per day, saved automatically.
- **Quick chat.** A small window that stays on top. Save a chat to a canvas or to today's journal.
- **Settings** (gear, bottom right). Model, defaults, hotkey, theme (light or dark), and which modules are on.

## Your files

Everything is in the vault folder, as plain files:

| Folder | What |
|---|---|
| `canvas/` | Canvases, one `.canvas` JSON file each |
| `daily/` | Journal, `YYYY-MM-DD.md` |
| `quick/` | Quick chats, `YYYY-MM-DD.md` |
| `logs/` | Every request and run, kept 30 days |
| `private/` | Private canvases and their logs |
| `backups/` | A zip of the vault each day, last 14 kept |

Nothing is sent anywhere except to LM Studio at 127.0.0.1:1234.

## When something fails

- **"offline"**: LM Studio's server isn't running. Click Start LM Studio, or start it in LM Studio.
- **A reply shows an error**: click **Retry** on it, or open the Inspector (More → Show in Inspector) to see which step failed and why.
- **The window shows "Open Benchroom's server stopped"**: close it and double-click `OpenBenchroom.vbs` again.
- Details of every error are in `%USERPROFILE%\Benchroom\logs\app.log`.

## For developers

- `npm install` once (it fetches Electron, the only dependency), then `npm start` opens the app (`-- --port=`, `-- --vault=`).
- `node server/index.js` starts only the server at http://127.0.0.1:4317, for a normal browser (`--app` opens an Edge app window instead).
- `npm test` runs the tests (Node's built-in runner).
- `node test/helpers/mock-lmstudio.js 1234` runs a fake LM Studio for trying the app without a model.
- Features are modules in `modules/`; see `docs/BUILD_SPEC.md` and `docs/DECISIONS.md`.
- The previous app is kept in `legacy/` for reference; its pages are imported once on first run.
