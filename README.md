![Open Benchroom](docs/brand/banner.png)

# Open Benchroom (alpha)

A thinking bench for the model running on your own PC: pages, tasks, boards, a calendar and Compass, with an AI that stays on your computer.

This is an early alpha. Things will change and some will break. Keep a copy of anything you can't lose.

## Two ways to run it

| | Web | Windows desktop |
|---|---|---|
| Where | [open-benchroom.pages.dev](https://open-benchroom.pages.dev) | This repository, on your PC |
| Pages, tasks, boards, calendar | Yes (no boards on phones) | Yes |
| AI | Only while the desktop app runs on the same computer | Yes |

Both sign in with Google, and keep your files in a hidden app folder in your own Google Drive.

## Set up the desktop app

1. Use a Windows 11 PC.
2. Install **Node.js 24** from [nodejs.org](https://nodejs.org).
3. Install **LM Studio** from [lmstudio.ai](https://lmstudio.ai) and download a chat model in it. Any chat model works.
4. Download this repository (Code → Download ZIP) and unzip it somewhere permanent.
5. Open a terminal in that folder and run `npm install` once. It fetches Electron, the app's window.
6. Double-click **`OpenBenchroom.vbs`**, then sign in with Google and allow the Drive box.
7. If the AI shows as offline, start LM Studio's server (or use **Start LM Studio** in the app). The app uses whatever model LM Studio has loaded; you can choose one in Settings.

Optional: right-click `install-shortcut.ps1` → Run with PowerShell for Start menu and desktop shortcuts. **Ctrl+Alt+Space** opens a quick chat from any app.

## Where things are kept

| What | Where |
|---|---|
| Pages, tasks, boards, calendar, Compass | A hidden folder for this app in your Google Drive. The app can't see the rest of your Drive. |
| Settings, app log, backups of the local folder | `%USERPROFILE%\Benchroom` on your PC |
| What you and the AI say to each other | Not recorded. It goes to LM Studio on your computer and the reply comes back. Anything you choose to save becomes your own file. |

No telemetry and no update checks. The [privacy page](site/privacy.html) has the full list of what is contacted.

## Something broke?

[Open an issue](https://github.com/DEDROX2K/Open-Benchroom/issues) and say what you did, what you expected and what happened. Don't paste anything private: issues are public. The app log is `%USERPROFILE%\Benchroom\logs\app.log` and holds no conversations.

## For developers

- `npm start` opens the app. `node server/index.js` runs only the server at http://127.0.0.1:4317.
- `npm test` runs the tests.
- `npm run demo` runs the app with sample files and no Google sign-in (port 4320).
- `node test/helpers/mock-lmstudio.js 1234` is a fake LM Studio.
- The website is in `site/`; see [docs/WEBSITE.md](docs/WEBSITE.md).
- `docs/BUILD_SPEC.md` is the spec, `docs/DECISIONS.md` what has been decided since.
