// The window has no native title bar: the page draws its own (logo, tabs, window buttons).
// This is all the page gets from Electron: minimise, maximise or restore, close, whether it is maximised, zoom and spelling.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('benchroomWindow', {
  minimize: () => ipcRenderer.send('benchroom:window', 'minimize'),
  maximize: () => ipcRenderer.send('benchroom:window', 'maximize'),
  close: () => ipcRenderer.send('benchroom:window', 'close'),
  getZoom: () => webFrame.getZoomFactor(),
  setZoom: z => {
    const to = Math.min(3, Math.max(0.5, Number(z) || 1));
    webFrame.setZoomFactor(to); // at once, so the page can read it back
    ipcRenderer.send('benchroom:window', 'zoom', to); // and kept for next time
  },
  fullscreen: () => ipcRenderer.send('benchroom:window', 'fullscreen'),
  spell: (act, word) => ipcRenderer.send('benchroom:window', 'spell', { act, word }),
  onSpell: fn => ipcRenderer.on('benchroom:spell', (_e, info) => fn(info)),
  onMaximized: fn => ipcRenderer.on('benchroom:maximized', (_e, on) => fn(!!on)),
});
