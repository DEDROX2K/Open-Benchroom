# Decisions

Answers to the open decisions in `BUILD_SPEC.md` section 15, and choices made where the spec left room.

## Section 15 (answered 2026-12-10)

| # | Decision | Answer |
|---|---|---|
| 1 | App name | **Open Benchroom** |
| 2 | Quick chat hotkey | **PowerShell helper** (`scripts/hotkey-helper.ps1`), started with the app. No native dependency. |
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

Also: **fresh rewrite** (the old app is kept in `legacy/` and its pages are imported once), and the **brand light theme is the default**, with a dark theme in the `themes` module.

## Interpretations

- **Dry run** runs stages 1–6 and records stages 7–12 as `skipped`, so every run record has all 12 stages.
- **Graph view** switches on below zoom 0.42. Labels show when `zoom / 0.42 > 0.6`, and always for the hovered node's neighbours.
- **Edge window profile** lives in `%LOCALAPPDATA%\OpenBenchroom\window`, not in the vault: it is browser state, not user data.
- **Vault location** is remembered in `local.json` next to the app (git-ignored). It holds only `{ "vaultPath": ... }`; everything else is in the vault's `settings.json`.
- **Fonts** are system fonts only (Bahnschrift Condensed, Cascadia Mono, Segoe UI) so the app makes no network calls.
- **Window lifetime**: each window sends a heartbeat every 10 s. The server exits 20 s after the last window closes, or after 10 minutes with no heartbeat.
- **Retries**: 500 and 503 are retried with backoff 1, 2, 4, 8, 16 s. A refused connection is not retried; the model state becomes `offline` with the start-up hint.
- The spec's v0.8 rename of Ezuthu → Open Benchroom was done first, at the user's request.
