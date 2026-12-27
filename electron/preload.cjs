// The window has no native title bar: the page draws its own (logo, tabs, window buttons).
// This is all the page gets from Electron: minimise, maximise or restore, close, and whether it is maximised.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('benchroomWindow', {
  minimize: () => ipcRenderer.send('benchroom:window', 'minimize'),
  maximize: () => ipcRenderer.send('benchroom:window', 'maximize'),
  close: () => ipcRenderer.send('benchroom:window', 'close'),
  fullscreen: () => ipcRenderer.send('benchroom:window', 'fullscreen'),
  onMaximized: fn => ipcRenderer.on('benchroom:maximized', (_e, on) => fn(!!on)),
});
