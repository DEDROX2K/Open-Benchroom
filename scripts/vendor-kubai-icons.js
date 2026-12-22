// Copies the icons the app uses from an unpacked Kubai Icons package (https://icons.kubai.design, MIT) into web/icons.js,
// as static "line, solid tint" SVG (rounded strokes on a 24 grid, lines in the text colour, a light tint inside closed shapes),
// and copies the licence to docs/third-party/kubai-icons/.
// Usage: node scripts/vendor-kubai-icons.js <folder from "npm pack kubai-icons" after unpacking, the one holding package.json>
// To add an icon: add "appName: 'kubai-icon-name'" below and run it again. No npm dependency: only the output is kept in the repo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2] && path.resolve(process.argv[2]);
if (!SRC || !fs.existsSync(path.join(SRC, 'dist', 'line', 'icons', 'plus.js'))) { console.error('Give the unpacked kubai-icons package folder (the one with package.json).'); process.exit(1); }

// app name -> Kubai line icon name
const MAP = {
  back: 'arrow-left', graph: 'network', inspector: 'panel-right', sound: 'volume-2', frame: 'frame', fit: 'maximize', plus: 'plus', minus: 'minus',
  reply: 'reply', lens: 'aperture', ask: 'message-circle-question', pin: 'pin', star: 'star', more: 'more-horizontal', send: 'send', stop: 'square',
  retry: 'rotate-cw', x: 'x', settings: 'settings', journal: 'notebook', chat: 'message-square',
  // the editor's toolbar
  'block-code': 'square-code', 'block-tabs': 'tab-group', 'block-table': 'table', 'block-panel': 'message-square-warning', 'block-divider': 'separator-horizontal',
  checklist: 'list-todo', undo: 'undo-2', redo: 'redo-2', format: 'type', folder: 'folder', 'folder-open': 'folder-open',
  lock: 'lock', copy: 'copy', trash: 'trash', edit: 'pencil', collapse: 'shrink', expand: 'expand', right: 'arrow-right', step: 'skip-forward',
  dry: 'test-tube', home: 'home', search: 'search', canvas: 'layout-dashboard', sidebar: 'sidebar', file: 'file-text', clock: 'clock',
  calendar: 'calendar', sparkles: 'sparkles', 'chat-new': 'message-square-plus', up: 'arrow-up', bell: 'bell', check: 'check', task: 'list-checks',
  grid: 'layout-grid', list: 'list',
  square: 'square', checkbox: 'checkbox', circle: 'circle', 'circle-check': 'circle-check', 'circle-dot': 'circle-dot', 'circle-x': 'circle-x', loading: 'loader-circle',
  warn: 'triangle-alert', 'chevron-left': 'chevron-left', elbow: 'corner-down-right', 'align-left': 'align-left', 'align-center': 'align-center', 'align-right': 'align-right',
  'len-short': 'minus', 'len-medium': 'equal', 'len-long': 'menu',
  columns: 'columns', download: 'download', 'panel-open': 'panel-left-open', 'panel-close': 'panel-left-close',
  palette: 'palette', pipette: 'pipette', flag: 'flag', hash: 'hash', droplet: 'droplet', cost: 'coins', progress: 'chart-bar-horizontal', link: 'link', tag: 'tag', image: 'image',
  'chevrons-up': 'chevrons-up', 'chevron-up': 'chevron-up', 'chevron-down': 'chevron-down', 'chevron-right': 'chevron-right', 'filter': 'filter', 'ai-chat': 'bot-message-square', grip: 'grip', // workbench priority + section toggle
};

const { lineStill } = await import(pathToFileURL(path.join(SRC, 'dist', 'line.js')).href);
const out = {};
for (const [app, name] of Object.entries(MAP)) {
  const file = path.join(SRC, 'dist', 'line', 'icons', `${name}.js`);
  if (!fs.existsSync(file)) { console.error(`No Kubai line icon called "${name}" (for "${app}").`); process.exit(1); }
  const data = (await import(pathToFileURL(file).href)).default;
  // lineStill only makes a tint from a real colour, so draw in black and then swap in the theme: lines = currentColor,
  // tint = 20% of it over --kl-bg (white unless a dark panel sets --kl-bg).
  out[app] = lineStill(data.line ?? data, { s: 2, variant: 'solid-tint', color: '#000000', size: 24, id: `ki-${app}` })
    .replace(/(stroke|fill)="#000000"/gi, '$1="currentColor"')
    .replace(/fill="#[0-9a-f]{6}"/gi, 'fill="var(--kl-fill, color-mix(in srgb, currentColor 16%, transparent))"')
    .replace(/<svg/, '<svg focusable="false" aria-hidden="true"');
}
// The app's own mark for anything AI (the user's drawing, not from Kubai). It takes the place of both AI names.
const SPARK = '<svg xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true" width="24" height="24" viewBox="0 0 64 64" fill="currentColor"><path d="M29.0126 2.18912C29.832 -0.729707 33.9698 -0.729707 34.7893 2.18912L40.2137 21.5107C40.4965 22.5181 41.2837 23.3054 42.2911 23.5882L61.6127 29.0126C64.5316 29.832 64.5316 33.9698 61.6127 34.7893L42.2911 40.2137C41.2837 40.4965 40.4965 41.2837 40.2137 42.2911L34.7893 61.6127C33.9698 64.5316 29.832 64.5316 29.0126 61.6127L23.5882 42.2911C23.3054 41.2837 22.5181 40.4965 21.5107 40.2137L2.18912 34.7893C-0.729707 33.9698 -0.729707 29.832 2.18912 29.0126L21.5107 23.5882C22.5181 23.3054 23.3054 22.5181 23.5882 21.5107L29.0126 2.18912Z"/><path d="M13.3022 48.6441C13.888 48.0584 14.8378 48.0584 15.4236 48.6441C16.0093 49.2299 16.0093 50.1797 15.4236 50.7655L7.03979 59.1492C6.454 59.735 5.50426 59.735 4.91847 59.1492C4.33268 58.5635 4.33268 57.6137 4.91847 57.0279L13.3022 48.6441Z"/><path d="M48.0087 50.5866C47.4229 50.0008 47.4229 49.0511 48.0087 48.4653C48.5944 47.8795 49.5442 47.8795 50.13 48.4653L58.696 57.0313C59.2818 57.6171 59.2818 58.5669 58.696 59.1527C58.1103 59.7384 57.1605 59.7384 56.5747 59.1527L48.0087 50.5866Z"/><path d="M56.7627 4.64902C57.3485 4.06324 58.2982 4.06324 58.884 4.64902C59.4698 5.23481 59.4698 6.18456 58.884 6.77034L50.3152 15.3392C49.7294 15.925 48.7796 15.925 48.1939 15.3392C47.6081 14.7534 47.6081 13.8036 48.1939 13.2179L56.7627 4.64902Z"/><path d="M4.91869 6.77348C4.33305 6.18768 4.33295 5.23789 4.91869 4.65215C5.50442 4.06642 6.45421 4.06652 7.04001 4.65215L15.6082 13.2203C16.1939 13.8061 16.1939 14.7558 15.6082 15.3416C15.0224 15.9274 14.0726 15.9274 13.4868 15.3416L4.91869 6.77348Z"/></svg>';
out.sparkles = out['ai-chat'] = SPARK;

// The same icons as CSS masks (web/icons.css), for places drawn by a stylesheet: the colour is whatever fills the masked box.
const MASKS = ['check', 'square', 'checkbox', 'circle', 'circle-check', 'circle-dot', 'plus', 'warn', 'chevron-right', 'chevron-down'];
const mask = k => `url("data:image/svg+xml,${encodeURIComponent(out[k].replace(/var\(--kl-fill,[^"]*\)/g, 'rgba(0,0,0,.16)').replace(/currentColor/g, '#000'))}")`;
fs.writeFileSync(path.join(ROOT, 'web', 'icons.css'), `/* Generated by scripts/vendor-kubai-icons.js (Kubai Icons, MIT). Don't edit by hand. */\n:root {\n${MASKS.map(k => `  --i-${k}: ${mask(k)};`).join('\n')}\n}\n`);
const body = Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n');
fs.writeFileSync(path.join(ROOT, 'web', 'icons.js'), `// Generated by scripts/vendor-kubai-icons.js from Kubai Icons (MIT; licence in docs/third-party/kubai-icons/), line style, solid tint.
// Lines use the text colour; the tint inside shapes is that colour mixed toward white (override with --kl-fill / --kl-bg).
// Don't edit by hand: change the map in the script and run it again.
export const ICONS = {\n${body}\n};\n`);
const dest = path.join(ROOT, 'docs', 'third-party', 'kubai-icons');
fs.mkdirSync(dest, { recursive: true });
fs.copyFileSync(path.join(SRC, 'LICENSE'), path.join(dest, 'LICENSE'));
console.log(`Wrote web/icons.js with ${Object.keys(out).length} icons.`);
