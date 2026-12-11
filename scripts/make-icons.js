// Builds the app icons from web/icon.svg: electron/icon.png (256 px) and electron/icon.ico (16–256 px).
// Run after changing the logo: `npx electron scripts/make-icons.js`. Electron's Chromium does the drawing.
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(ROOT, 'web', 'icon.svg'), 'utf8');
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<!doctype html><title>icons</title>');
  const pngs = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image(); img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svg).toString('base64'))};
    await img.decode();
    return ${JSON.stringify(SIZES)}.map(n => {
      const c = document.createElement('canvas'); c.width = c.height = n;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, n, n);
      return c.toDataURL('image/png').split(',')[1];
    });
  })()`);
  const bufs = pngs.map(b => Buffer.from(b, 'base64'));

  // ICO: a 6-byte header, a 16-byte entry per size, then each PNG as it is.
  const head = Buffer.alloc(6 + 16 * bufs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(bufs.length, 4);
  let offset = head.length;
  bufs.forEach((b, i) => {
    const e = 6 + 16 * i, n = SIZES[i] >= 256 ? 0 : SIZES[i];
    head.writeUInt8(n, e); head.writeUInt8(n, e + 1); head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(b.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += b.length;
  });
  fs.writeFileSync(path.join(ROOT, 'electron', 'icon.ico'), Buffer.concat([head, ...bufs]));
  fs.writeFileSync(path.join(ROOT, 'electron', 'icon.png'), bufs[SIZES.indexOf(256)]);
  console.log('Wrote electron/icon.ico and electron/icon.png');
  app.quit();
});
