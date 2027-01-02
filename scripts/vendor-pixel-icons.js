// Copies the icons and cursors the app uses from the Pixel Icons pack (our own, 7x7 pixel grid) into
// web/icons.js, web/icons.css and web/pixel-cursor-shapes.js.
// The pack lives in design/pixel-icons: draw there, run `node build.mjs` in that folder, then this.
// Usage: node scripts/vendor-pixel-icons.js [pack folder]
// To add an icon: add "appName: 'pack-name'" below and run it again. Only the output is used by the app.
import fs from 'node:fs';
import { faceSvg } from '../web/face.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACK = path.resolve(process.argv[2] || path.join(ROOT, 'design', 'pixel-icons'));
if (!fs.existsSync(path.join(PACK, 'icons', '14', 'plus.svg'))) { console.error('Give the pixel-icons pack folder (the one with build.mjs).'); process.exit(1); }

// app name -> pack icon name
const MAP = {
  back: 'arrow-left', graph: 'network', inspector: 'inspector', sound: 'volume', frame: 'frame', fit: 'maximize', plus: 'plus', minus: 'minus',
  reply: 'reply', lens: 'search', ask: 'ask', pin: 'pushpin', star: 'star', more: 'more-horizontal', send: 'send', stop: 'stop',
  retry: 'refresh', x: 'close', settings: 'settings-gear', journal: 'notebook', chat: 'message',
  // the editor's toolbar
  'block-code': 'code-block', 'block-tabs': 'tab-group', 'block-table': 'table', 'block-panel': 'panel-warning', 'block-divider': 'divider-line',
  checklist: 'checklist', undo: 'undo', redo: 'redo', format: 'text', folder: 'folder', 'folder-open': 'folder-open',
  'quick-note': 'quick-note', timeline: 'timeline', lock: 'lock', copy: 'copy', trash: 'trash', edit: 'edit', collapse: 'minimize', expand: 'maximize', right: 'arrow-right', step: 'skip-forward',
  dry: 'flask', home: 'home', search: 'search', canvas: 'dashboard', sidebar: 'sidebar', file: 'page', clock: 'clock',
  calendar: 'calendar', sparkles: 'ai-mark', 'ai-chat': 'ai-mark', 'chat-new': 'chat-new', up: 'arrow-up', bell: 'bell', check: 'check', task: 'checklist',
  grid: 'grid', list: 'list',
  square: 'square', checkbox: 'checkbox', circle: 'circle', 'circle-check': 'success-badge', 'circle-dot': 'radio-on', 'circle-x': 'error-badge',
  warn: 'warning', 'chevron-left': 'chevron-left', elbow: 'corner-down-right', 'align-left': 'align-left', 'align-center': 'align-center', 'align-right': 'align-right',
  'len-short': 'minus', 'len-medium': 'equal', 'len-long': 'menu',
  columns: 'columns-layout', download: 'download', 'panel-open': 'expand-panel', 'panel-close': 'collapse-panel',
  palette: 'palette', pipette: 'eyedropper', flag: 'flag', hash: 'hash', droplet: 'drop', cost: 'dollar', progress: 'chart-bar', link: 'link', tag: 'tag', image: 'image',
  'chevrons-up': 'chevrons-up', 'chevron-up': 'chevron-up', 'chevron-down': 'chevron-down', 'chevron-right': 'chevron-right', filter: 'filter', grip: 'drag-handle',
  // asked for one by one (user, 2026-12-23)
  explain: 'ai-explain', mute: 'volume-mute', eye: 'eye', 'page-new': 'page-new', 'tasks-new': 'tasks-new', 'board-new': 'board-new',
  'ai-bubble': 'ai-chat', refresh: 'refresh',
  // the editor's text tools
  'fmt-bold': 'bold', 'fmt-italic': 'italic', 'fmt-underline': 'underline', 'fmt-strike': 'strikethrough', 'fmt-color': 'text-color', 'fmt-indent': 'indent', 'fmt-outdent': 'outdent', 'fmt-code': 'code',
  // toolbar words that became pictures, and task statuses
  think: 'bulb', suggest: 'magic-wand', 'st-work': 'wrench', 'st-stuck': 'blocked-task', 'st-done': 'check',
  // the editor's "/" menu
  h1: 'heading-1', h2: 'heading-2', h3: 'heading-3', paragraph: 'paragraph', quote: 'quote', 'toggle-list': 'toggle-list', 'numbered-list': 'numbered-list',
  video: 'video', audio: 'music', attachment: 'attachment',
  // the app's own face, and the places that had words only
  user: 'user', 'sign-out': 'log-out', today: 'today', day: 'calendar-event', model: 'chip',
  // what came after the first pack (2026-12-29)
  'full-width': 'full-width', info: 'info', vibrate: 'vibrate', 'vibrate-off': 'vibrate-off', 'theme-light': 'theme-light', 'theme-dark': 'theme-dark',
  compass: 'compass', calculator: 'calculator', 'days-off': 'days-off', 'light-shadow': 'light-shadow', tasks: 'clipboard-check', import: 'import', split: 'split-view',
  pointer: 'pointer', textbox: 'text-box', prompt: 'prompt', memory: 'ai-memory', connect: 'connect', speak: 'voice-over', pause: 'pause', help: 'help',
  down: 'arrow-down', week: 'week', month: 'month', 'three-days': 'three-days', 'calendar-check': 'calendar-check',
  'story-past': 'story-past', 'story-present': 'story-present', 'story-future': 'story-future',
  health: 'apple', work: 'briefcase', money: 'coins', love: 'heart', family: 'family', friends: 'users', surroundings: 'home', mind: 'brain',
  // the model's state (the loaded one moves: see ANIMATED)
  'model-unloaded': 'error-badge', 'model-offline': 'offline-model',
};
const ANIMATED = { 'model-loaded': 'model-running' };

const svg = (folder, name) => {
  const file = path.join(PACK, folder, '14', `${name}.svg`);
  if (!fs.existsSync(file)) { console.error(`The pack has no ${folder} drawing called "${name}".`); process.exit(1); }
  return fs.readFileSync(file, 'utf8').trim().replace('<svg ', '<svg focusable="false" aria-hidden="true" ');
};
const out = {};
for (const [app, name] of Object.entries(MAP)) out[app] = svg('icons', name);
for (const [app, name] of Object.entries(ANIMATED)) out[app] = svg('animated', name);
// the gear is drawn here on the full 14 grid: seven squares are too few for one to read as a gear (user, 2026-12-30)
const GEAR = ["M6 0H8V1H6ZM6 1H8V2H6ZM2 2H4V3H2ZM5 2H9V3H5ZM10 2H12V3H10ZM2 3H12V4H2ZM3 4H6V5H3ZM8 4H11V5H8ZM2 5H5V6H2ZM9 5H12V6H9ZM0 6H5V7H0ZM9 6H14V7H9ZM0 7H5V8H0ZM9 7H14V8H9ZM2 8H5V9H2ZM9 8H12V9H9ZM3 9H6V10H3ZM8 9H11V10H8ZM2 10H12V11H2ZM2 11H4V12H2ZM5 11H9V12H5ZM10 11H12V12H10ZM6 12H8V13H6ZM6 13H8V14H6Z","M4 0H6V1H4ZM8 0H10V1H8ZM4 1H6V2H4ZM8 1H10V2H8ZM3 2H11V3H3ZM2 3H12V4H2ZM0 4H4V5H0ZM6 4H8V5H6ZM10 4H14V5H10ZM0 5H4V6H0ZM10 5H14V6H10ZM2 6H5V7H2ZM9 6H12V7H9ZM2 7H5V8H2ZM9 7H12V8H9ZM0 8H4V9H0ZM10 8H14V9H10ZM0 9H4V10H0ZM6 9H8V10H6ZM10 9H14V10H10ZM2 10H12V11H2ZM3 11H11V12H3ZM4 12H6V13H4ZM8 12H10V13H8ZM4 13H6V14H4ZM8 13H10V14H8Z"];
out.settings = out.settings.replace(/<path d="[^"]*"/, `<path d="${GEAR[0]}"`);
// Blindspot's logo (the user's drawing, 2027-01-02), not on the grid; its eyeball looks about
out.compass = "<svg focusable=\"false\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" width=\"14\" height=\"14\" viewBox=\"0 0 780 842\" fill=\"currentColor\"><path fill-rule=\"evenodd\" d=\"M389.5 0C406.345 0 420 13.6553 420 30.5V106.048C420 135.059 441.091 159.765 469.743 164.316L471.462 164.59C502.125 169.461 531.252 149.531 537.819 119.187L544.174 89.8242C547.973 72.272 565.934 61.6909 583.128 66.876C598.486 71.5077 607.708 87.1614 604.315 102.84L590.189 168.114C585.042 191.899 595.401 216.352 616.067 229.201L619.418 231.284C641.477 244.999 670.227 240.689 687.294 221.108L699.347 207.282C708.746 196.499 724.406 193.758 736.909 200.709C753.315 209.83 757.565 231.521 745.814 246.159L733.138 261.951C720.341 277.892 719.208 300.243 730.329 317.396L770.505 379.361C776.702 388.919 780 400.068 780 411.459V424.286C780 435.702 776.688 446.872 770.466 456.443L730.214 518.362C718.979 535.645 720.088 558.183 732.965 574.279L745.896 590.444C757.612 605.088 753.349 626.75 736.958 635.862C724.433 642.826 708.742 640.063 699.348 629.241L687.145 615.184C669.995 595.429 641.036 591.058 618.82 604.87L615.806 606.744C595.203 619.554 584.876 643.931 590.008 667.642L604.316 733.758C607.709 749.436 598.487 765.091 583.129 769.723C565.935 774.908 547.973 764.326 544.174 746.773L537.732 717.009C531.126 686.481 501.831 666.424 470.98 671.305L469.78 671.494C441.111 676.03 420 700.744 420 729.77V811.5C420 828.345 406.345 842 389.5 842C372.655 842 359 828.345 359 811.5V729.808C359 700.775 337.767 676.055 309.081 671.576C278.345 666.778 249.105 686.764 242.525 717.169L236.119 746.772C232.321 764.325 214.358 774.907 197.164 769.722C181.806 765.09 172.584 749.436 175.977 733.758L190.203 668.02C195.338 644.291 185.014 619.895 164.407 607.06L161.234 605.083C139.087 591.288 110.198 595.626 93.0781 615.316L80.9482 629.269C71.5512 640.077 55.8701 642.83 43.3525 635.871C26.9565 626.755 22.697 605.083 34.4238 590.44L47.2627 574.41C60.1188 558.357 61.2261 535.867 50.0088 518.629L9.54785 456.451C3.3169 446.876 6.94544e-05 435.697 0 424.272V411.473C3.03927e-05 400.072 3.30262 388.916 9.50879 379.354L49.8926 317.129C60.9955 300.021 59.8648 277.718 47.0889 261.82L34.5059 246.162C22.7436 231.525 26.9897 209.823 43.4014 200.699C55.8963 193.753 71.5468 196.485 80.9492 207.254L92.9297 220.976C109.968 240.492 138.647 244.768 160.638 231.07L164.146 228.886C184.816 216.01 195.171 191.538 190.021 167.736L175.977 102.84C172.584 87.1616 181.806 71.5077 197.164 66.876C214.358 61.6906 232.321 72.2725 236.119 89.8252L242.438 119.026C248.979 149.248 278.289 169.069 308.837 164.279C337.543 159.778 359 135.001 359 105.944V30.5C359 13.6553 372.655 0 389.5 0ZM390 231.133C285.066 231.133 200 316.199 200 421.133C200 526.067 285.066 611.133 390 611.133C494.934 611.133 580 526.067 580 421.133C580 316.199 494.934 231.133 390 231.133Z\"/><style>@keyframes bs-look{0%{transform:translateX(0)}30%{transform:translateX(-65px)}55%{transform:translateX(65px)}80%,100%{transform:translateX(0)}}.bs-ball{animation:bs-look 2.4s step-end infinite}@media(prefers-reduced-motion:reduce){.bs-ball{animation:none}}</style><circle class=\"bs-ball\" cx=\"390\" cy=\"421\" r=\"105\"/></svg>";
// the large face has its own, finer grid
out['benchroom-face'] = faceSvg;
// the running model ticks slowly, so the top bar stays calm
out['model-loaded'] = out['model-loaded'].replace(/800ms step-end/g, '4000ms step-end');

// Loading takes turns: the ring spinner, then the five dots.
const inside = s => s.slice(s.indexOf('>') + 1, s.lastIndexOf('</svg>'));
const spinner = svg('animated', 'spinner');
out.loading = spinner.slice(0, spinner.indexOf('>') + 1)
  + '<style>@keyframes px-turn-a{0%{opacity:1}50%,100%{opacity:0}}@keyframes px-turn-b{0%{opacity:0}50%,100%{opacity:1}}'
  + '.px-turn-a{animation:px-turn-a 3200ms step-end infinite}.px-turn-b{opacity:0;animation:px-turn-b 3200ms step-end infinite}'
  + '@media(prefers-reduced-motion:reduce){.px-turn-a,.px-turn-b{animation:none}}</style>'
  + `<g class="px-turn-a">${inside(spinner)}</g><g class="px-turn-b">${inside(svg('animated', 'loading'))}</g></svg>`;

const HEAD = "// Generated by scripts/vendor-pixel-icons.js from the Pixel Icons pack. Don't edit by hand: change the pack or the script and run it again.\n";
const body = Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n');
fs.writeFileSync(path.join(ROOT, 'web', 'icons.js'), `${HEAD}// Drawn on a 14 px box in the text colour; show them at a multiple of 7 (icon() in ui.js does).\nexport const ICONS = {\n${body}\n};\n`);

// The same icons as CSS masks, for places drawn by a stylesheet: the colour is whatever fills the masked box.
const MASKS = ['check', 'square', 'checkbox', 'circle', 'circle-check', 'circle-dot', 'plus', 'warn', 'chevron-right', 'chevron-down'];
const mask = k => `url("data:image/svg+xml,${encodeURIComponent(out[k].replace(/currentColor/g, '#000'))}")`;
fs.writeFileSync(path.join(ROOT, 'web', 'icons.css'), `/* Generated by scripts/vendor-pixel-icons.js. Don't edit by hand. */\n:root {\n${MASKS.map(k => `  --i-${k}: ${mask(k)};`).join('\n')}\n}\n`);

// What moves (web/icon-life.js decides when): the pack's hand animations, and the small motion an icon makes under the pointer.
const CLIPS = ['empty-shrug', 'heart-beat', 'loading', 'connect-hands', 'look-up', 'ai-translate', 'done-sparkle', 'loading-walk', 'timeout-watch', 'saved-thumbs-up', 'done-clap', 'done-ok', 'error',
  'delete-crumple', 'send-throw', 'rate-stars', 'search-magnifier', 'loading-coin', 
  'writing-ai', 'ai-thinking', 'ai-reading', 'ai-searching', 'ai-summarizing', 'ai-fixing', 'ai-listing', 'ai-planning', 'ai-replying', 'ai-titling', 'ai-linking'];
const data = /const DATA = (\{.*?\});\r?\n/s.exec(fs.readFileSync(path.join(PACK, 'pixel-icon.js'), 'utf8'));
if (!data) { console.error('Could not read the motions from pixel-icon.js.'); process.exit(1); }
const { clips, hovers } = JSON.parse(data[1]);
const missing = CLIPS.filter(n => !clips[n]);
if (missing.length) { console.error('The pack has no animation called ' + missing.join(', ')); process.exit(1); }
const picked = Object.fromEntries(CLIPS.map(n => [n, clips[n].slice(1)]));
// and it turns by a third of a tooth at a time
const GEAR_TURN = [[160, 160, 160], [GEAR[1], GEAR[0], GEAR[1]], '0 0 14 14'];
// by the pack's own names too, for the screens that take a picture straight from it (Compass); the app's names win
const hover = { ...hovers, ...Object.fromEntries(Object.entries(MAP).filter(([, pack]) => hovers[pack]).map(([app, pack]) => [app, hovers[pack]])), settings: GEAR_TURN };
// while something saves: two fingers walk, then the model's bars bounce, turn and turn about
const [walk, bars] = [clips['loading-walk'].slice(1), clips['model-running'].slice(1)];
const turn = ([ms, frames], times) => Array.from({ length: times }, () => frames.map((d, i) => [ms[i] ?? ms[0], d])).flat();
const both = [...turn(walk, 2), ...turn(bars, 1)];
picked.saving = [both.map(x => x[0]), both.map(x => x[1])];
fs.writeFileSync(path.join(ROOT, 'web', 'icon-clips.js'), `${HEAD}// Frames are paths on the 7x7 grid. CLIPS: name -> [milliseconds per frame, frames]. HOVER: app icon name -> the same.
export const CLIPS = ${JSON.stringify(picked)};
export const HOVER = ${JSON.stringify(hover)};
`);

// Cursor shapes: 16 rows of bits and the click point, as the pack's own cursor script holds them.
const cursors = /const CURSORS = (\{.*?\}), CELLS = 16/s.exec(fs.readFileSync(path.join(PACK, 'cursors', 'cursors.js'), 'utf8'));
if (!cursors) { console.error('Could not read the cursor shapes from cursors/cursors.js.'); process.exit(1); }
fs.writeFileSync(path.join(ROOT, 'web', 'pixel-cursor-shapes.js'), `${HEAD}export const CURSORS = ${cursors[1]};\n`);
console.log(`Wrote ${Object.keys(out).length} icons and ${Object.keys(JSON.parse(cursors[1])).length} cursors.`);

// Every icon in the pack: Compass and the Life timeline pick their pictures from it.
const everyDir = path.join(PACK, 'icons', '14');
const every = Object.fromEntries(fs.readdirSync(everyDir).filter(f => f.endsWith('.svg')).sort()
  .map(f => [f.slice(0, -4), /<path d="([^"]+)"/.exec(fs.readFileSync(path.join(everyDir, f), 'utf8'))[1]]));
delete every['quick-chat']; // the user had this drawing removed (2026-12-25)
fs.writeFileSync(path.join(ROOT, 'web', 'icons-all.js'), `${HEAD}// name -> path on a 14 px box.\nexport const ALL_ICONS = ${JSON.stringify(every)};\n`);
console.log(`Wrote all ${Object.keys(every).length} pack icons.`);

// The hands: 16x16, their own module, shown at 16, 32 or 48 px (icon() in ui.js takes their names too).
const { hands, motions } = JSON.parse(fs.readFileSync(path.join(PACK, 'hands', 'hands.json'), 'utf8'));
fs.writeFileSync(path.join(ROOT, 'web', 'hands.js'), `${HEAD}// name -> path on a 16 px box. HAND_MOTIONS: name -> [milliseconds per frame, frames, viewBox].\nexport const HANDS = ${JSON.stringify(hands)};\nexport const HAND_MOTIONS = ${JSON.stringify(motions)};\n`);
console.log(`Wrote ${Object.keys(hands).length} hands.`);
