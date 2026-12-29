// `npm run demo`: the app on http://localhost:4320 with sample files and no Google sign-in, for working on the UI.
// It serves the real web/ folder, so a reload shows your edits. Only difference: demo-boot.js runs first and plays Google Drive
// from the browser's own storage. Open /?reset to get the sample files back and replay what shows once per sitting (start-up text, Home's high five).
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createApp, startServices, ROOT } from '../server/index.js';
import { startMockLm } from '../test/helpers/mock-lmstudio.js';

const PORT = Number(process.env.DEMO_PORT) || 4320;
const app = await createApp({ vaultPath: path.join(ROOT, 'data', 'demo-vault'), desktop: false });

// The model is always the mock, on a free port: chat and suggestions answer with dummy text, and your LM Studio is left alone.
const lm = await startMockLm({ delayMs: 800 });
await app.saveSettings({ lmStudio: { baseUrl: lm.url, model: lm.state.model } });

// LM Studio's command line tool is played too, so Load and Unload on the Model screen touch nothing real.
const PRETEND = [['qwen3.5-9b-uncensored', 'Qwen 3.5 9B', 5.8e9, '9B'], ['gemma-4-12b', 'Gemma 4 12B', 8.1e9, '12B'], ['llama-4-8b', 'Llama 4 8B', 4.9e9, '8B']];
lm.state.downloaded = PRETEND.map(m => m[0]);
function pretend(_, args) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
  const timers = [];
  const after = (ms, fn) => timers.push(setTimeout(fn, ms));
  const say = text => child.stdout.emit('data', text + '\n');
  const close = (ms, code = 0) => after(ms, () => child.emit('close', code));
  child.kill = () => { timers.forEach(clearTimeout); child.emit('close', 1); };
  if (args[0] === 'ls') {
    after(20, () => say(JSON.stringify(PRETEND.map(([modelKey, displayName, sizeBytes, paramsString]) => ({ type: 'llm', modelKey, displayName, sizeBytes, paramsString, quantization: { name: 'Q4_K_M' } })))));
    close(40);
  } else if (args[0] === 'load' && !args.includes('--estimate-only')) {
    lm.state.empty = true;
    for (let n = 1; n <= 20; n++) after(n * 400, () => say(`Loading ${args[1]} ${n * 5}%`));
    after(8200, () => { lm.state.model = args[1]; lm.state.empty = false; });
    close(8400);
  } else if (args[0] === 'unload') {
    after(400, () => say('Unloading every model'));
    after(1800, () => { lm.state.empty = true; say('Memory is free'); });
    close(2000);
  } else { after(200, () => say('Pretending, in the demo.')); close(300); }
  return child;
}
Object.assign(app.starter, { lms: process.execPath, spawn: pretend });

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://127.0.0.1');
  const reply = (type, body) => { res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }); res.end(body); };
  if (pathname === '/demo-map.json') return reply('application/json', await fs.readFile(path.join(ROOT, 'scripts', 'demo-map.json')));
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
