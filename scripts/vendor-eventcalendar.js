// Copies EventCalendar (MIT, https://github.com/vkurko/calendar) into web/vendor/eventcalendar/ from its published
// standalone build, and its licence into docs/third-party/eventcalendar/. No npm dependency: only the output is kept.
// Usage: node scripts/vendor-eventcalendar.js
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VERSION = '5.24.2';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'benchroom-ec-'));
execSync(`npm pack @event-calendar/build@${VERSION} --silent`, { cwd: TMP, shell: true });
execSync(`tar -xzf event-calendar-build-${VERSION}.tgz`, { cwd: TMP, shell: true });
const out = path.join(ROOT, 'web', 'vendor', 'eventcalendar');
fs.mkdirSync(out, { recursive: true });
for (const f of ['event-calendar.min.js', 'event-calendar.min.css']) fs.copyFileSync(path.join(TMP, 'package', 'dist', f), path.join(out, f));
const docs = path.join(ROOT, 'docs', 'third-party', 'eventcalendar');
fs.mkdirSync(docs, { recursive: true });
const licence = await (await fetch('https://raw.githubusercontent.com/vkurko/calendar/master/LICENSE')).text();
fs.writeFileSync(path.join(docs, 'LICENSE'), licence);
fs.writeFileSync(path.join(docs, 'README.md'), `# EventCalendar ${VERSION}\n\nMIT (https://github.com/vkurko/calendar). The published standalone build, unchanged, in web/vendor/eventcalendar/.\n`);
fs.rmSync(TMP, { recursive: true, force: true });
console.log('written to web/vendor/eventcalendar/');
