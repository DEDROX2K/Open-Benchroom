// The window has no native title bar: the page draws its own (logo, tabs, window buttons).
// This is all the page gets from Electron: minimise, maximise or restore, close, whether it is maximised, and zoom.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('benchroomWindow', {
  minimize: () => ipcRenderer.send('benchroom:window', 'minimize'),
  maximize: () => ipcRenderer.send('benchroom:window', 'maximize'),
  close: () => ipcRenderer.send('benchroom:window', 'close'),
  getZoom: () => webFrame.getZoomFactor(),
  setZoom: z => webFrame.setZoomFactor(Math.min(3, Math.max(0.5, Number(z) || 1))),
  fullscreen: () => ipcRenderer.send('benchroom:window', 'fullscreen'),
  onMaximized: fn => ipcRenderer.on('benchroom:maximized', (_e, on) => fn(!!on)),
});
