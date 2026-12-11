# v0.3 checklist (Windows)

The automated tests cover what they can (`npm test`, 42 tests). These need a person on the Windows PC.
Tick each box before starting v0.4.

## Automated (run `npm test`)
- [x] Vault is created on first run with the section 2 folders and default settings
- [x] Creating a canvas writes a valid `.canvas` file
- [x] A crash between the `.tmp` write and the rename leaves the previous file intact
- [x] Backup creates `backups/YYYY-MM-DD.zip` and deletes the 15th-oldest
- [x] Module loader skips a broken manifest and reports the error
- [x] Pipeline runs all 12 stages in dry-run mode and records the run
- [x] Run `npm test` on Windows too (atomic rename and the zip use Windows-specific code paths)

## Manual, on Windows
1. [ ] Run `npm install` once, then double-click `OpenBenchroom.vbs`. The Open Benchroom window (Electron) opens on the home page (no browser tabs or address bar).
2. [ ] `%USERPROFILE%\Benchroom` now exists, with `canvas`, `daily`, `quick`, `logs`, `private`, `backups` and the rest, and `settings.json`.
3. [ ] With LM Studio **closed**, the home header says **LM Studio offline** and shows **Start LM Studio**. Click it: the **Model** screen opens and shows the steps (server, load, check), a progress bar and LM Studio's own output as it loads. When it finishes, the title bar says **model ready**. Leaving the screen and coming back keeps showing the same job.
4. [ ] Start a blank canvas, type a thought, press Enter. A reply node appears below it.
5. [ ] Press **I**: the Inspector shows 12 stages, all `ok`. Use **Dry run**: stages 7–12 show `skipped`.
6. [ ] Use **Step**: the Inspector shows the request; edit a message, press Send, and the reply follows the edit.
7. [ ] Zoom out past ~40% (or press **G**): the graph view appears. Click a dot to dive back in.
8. [ ] Open the journal from home (**Write**), type, stop for 2 s: "Saved …" appears, and `daily\<today>.md` has the text.
9. [ ] Press **Ctrl+Alt+Space** from another app: Open Benchroom comes to the front with the quick chat panel open on the right. Ask something; the reply appears. Save → Journal adds it to today's journal.
10. [ ] Settings → Modules: turn **Journal** off. The Today section disappears and everything else still works. Turn it back on.
11. [ ] Settings → Vault → **Back up now**: `backups\<today>.zip` appears and opens in Explorer.
12. [ ] Close the window. The `electron` processes are gone within a few seconds (Task Manager).
13. [ ] If you had pages in the old app (`legacy\data\pages` or `data\pages`), they appear under Recent as canvases, with the dates they were last edited in the old app.
14. [ ] Press **Ctrl+Q** (or the power button at the right of the title bar). The window closes and the `electron` processes are gone. With a reply still being written, it asks first.

Report anything that fails with the text from `%USERPROFILE%\Benchroom\logs\app.log`.
