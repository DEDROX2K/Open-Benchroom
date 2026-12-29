// Windows: the Start menu and desktop shortcuts (install-shortcut.ps1), and what the taskbar is told about a window.
// The shortcut and the running app carry the same id, so Windows treats them as one program named Benchroom.
import { app as electron, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_ID = 'OpenBenchroom';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ICON = path.join(HERE, 'icon.ico');

/** The argument that starts this app: none for the packed download, which finds itself. */
const appArg = () => (path.resolve(electron.getAppPath()).startsWith(path.resolve(process.resourcesPath)) ? '' : `"${path.resolve(HERE, '..')}"`);

export function setTaskbarDetails(win) {
  win.setAppDetails({
    appId: APP_ID, appIconPath: ICON, appIconIndex: 0,
    relaunchCommand: `"${process.execPath}" ${appArg()}`.trim(), relaunchDisplayName: 'Benchroom',
  });
}

/** Writes both shortcuts. Returns false if either could not be written. */
export function installShortcuts() {
  const places = [path.join(electron.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'), electron.getPath('desktop')];
  return places.map(dir => {
    const file = path.join(dir, 'Benchroom.lnk');
    const ok = shell.writeShortcutLink(file, fs.existsSync(file) ? 'replace' : 'create', {
      target: process.execPath, args: appArg(), cwd: path.resolve(HERE, '..'), icon: ICON, iconIndex: 0,
      appUserModelId: APP_ID, description: 'Benchroom: a notebook that thinks both ways',
    });
    console.log(`${ok ? 'Created' : 'Could not create'} ${file}`);
    return ok;
  }).every(Boolean);
}
