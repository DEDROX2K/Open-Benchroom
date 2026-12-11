# Open Benchroom

The spec is `docs/BUILD_SPEC.md`. Read section 0 (builder rules) before changing anything, and build in the milestone order of section 14: a milestone starts only when every box of the previous one is ticked (`docs/CHECKLIST-v0.3.md` and later).

- Windows 11, Node 24, plain ES modules. No build step, no TypeScript, **no npm dependencies** other than Electron (ask first).
- Network: LM Studio at 127.0.0.1:1234, the local AI relay, and Google (sign-in, Drive `appDataFolder`). Nothing else. No telemetry or update checks.
- Web-first pivot (see `docs/DECISIONS.md`): user files live in Google Drive (`web/drive.js`), not the vault. The vault is only for the local AI relay and legacy modules. Server-side writes stay atomic (`atomicWrite` in `server/core/vault.js`).
- Every feature is a module in `modules/<id>/` with a `manifest.json`. Core (`server/core/`) must work with every module off.
- Decisions already made are in `docs/DECISIONS.md`; anything else listed in spec section 15 needs asking.
- `legacy/` is the old app, kept only for reference and import. Don't edit it.

Run: `npm start` (Electron app; `electron/` is the shell) or `node server/index.js` (server only, use any browser). Tests: `npm test`.
A mock LM Studio for trying things without a model: `node test/helpers/mock-lmstudio.js 1234`.
