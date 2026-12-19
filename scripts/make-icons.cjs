// Builds electron/icon.png and electron/icon.ico from web/icon.svg. Run with:  npx electron scripts/make-icons.cjs
// (Electron draws the SVG, so no image library is needed.) The .ico holds PNG pictures at 16 to 256 px.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(ROOT, 'web', 'icon.svg'), 'utf8');
  const win = new BrowserWindow({ width: 256, height: 256, show: false, useContentSize: true, frame: false, transparent: false, webPreferences: { offscreen: false } });
  const shots = [];
  for (const n of SIZES) {
    win.setContentSize(n, n);
    const html = `<html><body style="margin:0;overflow:hidden"><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" style="display:block;width:${n}px;height:${n}px"></body></html>`;
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await new Promise(r => setTimeout(r, 250));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: n, height: n });
    shots.push({ n, png: img.resize({ width: n, height: n }).toPNG() });
  }
  fs.writeFileSync(path.join(ROOT, 'electron', 'icon.png'), shots.find(s => s.n === 256).png);
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(shots.length, 4);
  let offset = 6 + 16 * shots.length; const dir = [], data = [];
  for (const s of shots) {
    const e = Buffer.alloc(16); e[0] = s.n >= 256 ? 0 : s.n; e[1] = s.n >= 256 ? 0 : s.n; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(s.png.length, 8); e.writeUInt32LE(offset, 12); offset += s.png.length; dir.push(e); data.push(s.png);
  }
  fs.writeFileSync(path.join(ROOT, 'electron', 'icon.ico'), Buffer.concat([head, ...dir, ...data]));
  console.log('icons written:', shots.map(s => s.n).join(', '));
  app.quit();
});
