// #/styleguide: every Blue Screen building block on one page, for eyeballing while the screens are rebuilt.
import { h } from './ui.js';

const SWATCHES = [['bg', '#000CB7'], ['bg-deep', '#00085F'], ['bg-up', '#0A1BD0'], ['ink', '#DADDF0'], ['ink-2', '#9AA0D0'], ['hot', '#13C100'], ['paper', '#F2F3FA']];

export function renderStyleguide(root) {
  let sel = 1;
  const items = ['Stop', 'Reset', 'Pause', 'Forward', 'Rewind', 'Reincarnation'];
  const list = h('div.opts', { style: 'padding-left:26px' });
  const paint = () => list.replaceChildren(...items.map((t, i) => h('button' + (i === sel ? '.on' : ''), { onclick: () => { sel = i; paint(); } }, h('span.grow', t), h('span.meta', 'Enter'))));
  paint();
  const onKey = e => {
    if (e.key === 'ArrowDown') sel = (sel + 1) % items.length; else if (e.key === 'ArrowUp') sel = (sel + items.length - 1) % items.length; else return;
    e.preventDefault(); paint();
  };
  addEventListener('keydown', onKey);

  root.append(h('div.screen', h('div.sg',
    h('div.poster', 'Benchroom’ Blue Screen', h('br'), h('span.strike', 'A non identity brand'), h('br'), '“Styleguide”', h('br'), h('span.stamp', 'v2'), ' ', h('span.stamp.hot', 'offline'), ' ', h('span.stamp.solid', 'synced')),
    h('section', h('h1', 'Color'), h('div.row', ...SWATCHES.map(([n, c]) => h('div.sw', { style: `background:${c};color:${n === 'paper' || n === 'ink' ? '#000CB7' : '#DADDF0'}` }, n, h('br'), c)))),
    h('section', h('h1', 'Type'),
      h('p', { style: 'font:400 32px/1.2 var(--sans)' }, 'SF Pro / Inter sans, -0.05em'),
      h('p.mono', { style: 'font-size:18px' }, 'CHIVO MONO, FOR CHROME AND LABELS 0123456789')),
    h('section', h('h1', 'Window + menu'),
      h('div.win', h('span.win-tab', 'Life'), h('div.win-title', 'Options...'), h('div.opts', { style: 'padding-left:26px' }, ...items.slice(0, 3).map((t, i) => h('button' + (i === 1 ? '.on' : ''), t)))),
      h('p', 'Arrow keys move the red bar on the live list below.'), h('div.win.bare', h('span.win-tab', 'Live'), list)),
    h('section', h('h1', 'Buttons'), h('div.row', h('button.btn', 'Default'), h('button.btn.primary', 'Primary'), h('button.btn.ghost', 'Ghost'), h('button.btn.danger', 'Danger'), h('span.kbd', 'Ctrl K'))),
  )));
  return () => removeEventListener('keydown', onKey);
}
