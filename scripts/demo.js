// `npm run demo`: the app on http://localhost:4320 with sample files and no Google sign-in, for working on the UI.
// It serves the real web/ folder, so a reload shows your edits. Only difference: demo-boot.js runs first and plays Google Drive
// from the browser's own storage. Open /?reset to get the sample files back and replay what shows once per sitting (start-up text, Home's high five).
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createApp, startServices, ROOT } from '../server/index.js';
import { startMockLm } from '../test/helpers/mock-lmstudio.js';

const PORT = 4320;
const app = await createApp({ vaultPath: path.join(ROOT, 'data', 'demo-vault'), desktop: false });

// The model is always the mock, on a free port: chat and suggestions answer with dummy text, and your LM Studio is left alone.
const lm = await startMockLm({ delayMs: 800 });
await app.saveSettings({ lmStudio: { baseUrl: lm.url, model: lm.state.model } });

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://127.0.0.1');
  const reply = (type, body) => { res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }); res.end(body); };
  if (pathname === '/demo-boot.js') return reply('text/javascript', await fs.readFile(path.join(ROOT, 'scripts', 'demo-boot.js')));
  if (pathname === '/' || pathname === '/index.html') {
    const html = await fs.readFile(path.join(ROOT, 'web', 'index.html'), 'utf8');
    return reply('text/html', html.replace('<head>', '<head>\n  <script src="/demo-boot.js"></script>'));
  }
  app.handler(req, res);
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Is the demo already running?` : e); process.exit(1); });
server.listen(PORT, '127.0.0.1', async () => {
  app.server = server; app.port = PORT;
  await startServices(app, { backups: false });
  console.log(`Demo on http://localhost:${PORT}  (sample files, mock model)`);
});
