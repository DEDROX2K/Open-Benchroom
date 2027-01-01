// "Your files": the pixel folder and the pixel files (kit/folder-art.js), on the website only. Each builds itself when it
// comes into view; the folder opens and a file's corner lifts under the pointer. Press the folder and it takes a sheet.
import { h } from './kit/ui.js';
import { folderSvg, fileSvg, frames } from './kit/folder-art.js';
import { tune } from './kit/sound.js';

const FILES = [['page', 'Pages'], ['workbench', 'Tasks'], ['plan', 'Plans'], ['canvas', 'Boards']];
const BUILD = [.2, .4, .6, .8, 1];

export function buildShelf(root) {
  if (!root) return;
  let count = 3;
  const folder = (o = {}) => folderSvg({ cell: 3, count, ...o });
  const art = h('span.shelf-art');
  art.innerHTML = folder();
  const box = h('button.shelf-item.folder', { type: 'button', 'aria-label': 'Folders' }, art, h('span', 'Folders'));
  box.addEventListener('pointerenter', () => frames(art, [folder({ open: 1 }), folder({ open: 2 })]));
  box.addEventListener('pointerleave', () => frames(art, [folder({ open: 1 }), folder()]));
  box.addEventListener('click', () => {
    tune('Filed', 'drop');
    // each press puts another paper in: thin, then thicker, three at the most
    const was = count % 3;
    count = was + 1;
    frames(art, [folder({ count: was, open: 2, drop: 0 }), folder({ count: was, open: 3, drop: 4 }), folder({ count: was, open: 3, drop: 10 }), folder({ count: was, open: 3, drop: 16 }), folder({ count: was, open: 2, drop: 24 }), folder({ open: 2 }), folder({ open: 1, squash: 1 }), folder()], 80);
  });
  const files = FILES.map(([kind, label]) => {
    const pic = h('span.shelf-art');
    pic.innerHTML = fileSvg({ kind, cell: 3 });
    const item = h('div.shelf-item', pic, h('span', label));
    item.addEventListener('pointerenter', () => frames(pic, [fileSvg({ kind, cell: 3, fold: 1 })]));
    item.addEventListener('pointerleave', () => frames(pic, [fileSvg({ kind, cell: 3 })]));
    item.build = () => frames(pic, BUILD.map(build => fileSvg({ kind, cell: 3, build })), 80);
    return item;
  });
  root.append(box, ...files);
  if (!('IntersectionObserver' in window)) return;
  const once = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    once.disconnect();
    frames(art, BUILD.map(build => folder({ build })).concat(folder({ open: 2 }), folder({ open: 1 }), folder()), 80);
    files.forEach(f => f.build());
  }, { threshold: .5 });
  once.observe(root);
}
