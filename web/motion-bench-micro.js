// The micro interactions on the motion bench: what answers a hover, a change, and something turned on or off. Built from
// the approved moves (brackets F1, ants F2, zoom rectangles F5, arrow F6, a word landing as a block Y2), each with its
// own sound. Ideas until the user places one. Every entry: [code, name, where it could go, sound, make(stage) -> replay].
import { h, icon } from './ui.js';
import { play as sound } from './sound.js';
import { mailboxSvg } from './folder-art.js';

/** Growing into its place while the rectangles fly to it. */
const born = (el, p) => { el.style.visibility = p < .4 ? 'hidden' : 'visible'; el.style.clipPath = p < 1 ? `inset(${(1 - p) * 50}% ${(1 - p) * 30}% round 4px)` : 'none'; };

export function micro({ run, box, rect, at, mid, zoom, outlines, hoverSound }) {
  const hide = els => els.forEach(e => { e.style.visibility = 'hidden'; });
  const row = (text, ...tail) => h('div.mb-row', h('span', text), ...tail);
  const list = (st, texts) => { const rows = texts.map(t => row(t)); mid(st, h('div.mb-list', rows)); return rows; };
  const button = (label, run_) => h('button.ds-btn.sm', { type: 'button', on: { click: run_ } }, label);
  const grow = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

  /* brackets: four corners that close on a box, from further out */
  function brackets(st) {
    const c = [0, 1, 2, 3].map(k => box(st, `width:10px;height:10px;z-index:3;visibility:hidden;border:0 solid var(--mb-ink);border-width:${k < 2 ? 3 : 0}px ${k % 2 ? 3 : 0}px ${k > 1 ? 3 : 0}px ${k % 2 ? 0 : 3}px`));
    const put = (r, gap) => c.forEach((e, k) => { e.style.visibility = 'visible'; e.style.left = `${k % 2 ? r.x + r.w + gap - 10 : r.x - gap}px`; e.style.top = `${k > 1 ? r.y + r.h + gap - 10 : r.y - gap}px`; });
    return { close: el => run(st, 3, i => put(at(st, el), [14, 2, 5][i])), off: () => { clearTimeout(st.t); hide(c); } };
  }
  /* marching ants: a dashed edge that walks once round and then stands still */
  function ants(st) {
    const e = box(st, 'z-index:3;visibility:hidden;pointer-events:none');
    const dash = d => `repeating-linear-gradient(${d}deg,var(--mb-ink) 0 8px,transparent 8px 16px)`;
    return {
      walk: (el, frames = 12, then) => run(st, frames, i => {
        const o = i * 4 % 16;
        rect(e, ...Object.values(grow(at(st, el), 4)));
        e.style.visibility = 'visible';
        e.style.background = `${dash(90)} ${o}px top/200% 2px no-repeat,${dash(90)} ${-o}px bottom/200% 2px no-repeat,${dash(0)} left ${-o}px/2px 200% no-repeat,${dash(0)} right ${o}px/2px 200% no-repeat`;
        if (i === frames - 1) then?.(e);
      }, 2),
      off: () => { clearTimeout(st.t); hide([e]); },
    };
  }
  /* what a hover demo shares: it answers the pointer and the keyboard, and on a phone the press */
  function hover(els, on, off) {
    els.forEach(el => {
      el.tabIndex = 0;
      const enter = () => { if (hoverSound()) sound('tick'); on(el); };
      el.addEventListener('pointerenter', enter); el.addEventListener('focus', enter);
      el.addEventListener('pointerleave', off); el.addEventListener('blur', off);
    });
    let n = 0;
    return () => on(els[++n % els.length]);
  }

  const HOVER = [
    ['H1', 'Brackets take hold of a row', 'Home file rows, task rows', 'tick', st => { const rows = list(st, ['Launch plan', 'Pricing notes', 'Weekly review']); const b = brackets(st); return hover(rows, b.close, b.off); }],
    ['H2', 'Ants say "drop it here"', 'Folders and columns while you carry something', 'tick', st => {
      const zones = ['Ideas', 'Work'].map(t => h('div.mb-zone', t)); mid(st, h('div.mb-line', zones));
      const a = ants(st); return hover(zones, z => a.walk(z), a.off);
    }],
    ['H3', 'The arrow points', 'Menus and the left panel', 'tick', st => {
      const rows = list(st, ['Home', 'Calendar', 'Settings']);
      const e = box(st, 'width:24px;height:21px;visibility:hidden;color:var(--mb-ink)');
      e.innerHTML = '<svg width="24" height="21" viewBox="0 0 8 7" shape-rendering="crispEdges" fill="currentColor"><path d="M5 0H4v2H0v3h4v2h1V6h1V5h1V4h1V3H7V2H6V1H5z"/></svg>';
      return hover(rows, el => run(st, 4, i => { const r = at(st, el); e.style.visibility = 'visible'; e.style.left = `${r.x - [44, 30, 38, 32][i]}px`; e.style.top = `${r.y + (r.h - 21) / 2}px`; }), () => hide([e]));
    }],
    ['H4', 'Brackets jump between cards', 'Board cards, Compass cards', 'tick', st => {
      const cards = ['Note', 'Question', 'Reply', 'Claim'].map(t => h('div.mb-zone', t)); mid(st, h('div.mb-grid', cards));
      const b = brackets(st); return hover(cards, b.close, b.off);
    }],
  ];

  const CHANGE = [
    ['N1', 'Added: rectangles fly to the new row', 'A new task, file or card', 'add', st => {
      const items = h('div.mb-list', row('Send the notes'));
      const add = button('Add a task', () => play());
      mid(st, items, add);
      const r = outlines(st);
      const play = () => {
        while (items.children.length > 2) items.lastChild.remove();
        const fresh = row('New task'); fresh.style.visibility = 'hidden'; items.append(fresh);
        sound('add');
        zoom(st, r, at(st, add), at(st, fresh), () => hide(r), p => born(fresh, p));
      };
      return play;
    }],
    ['N2', 'A number changed', 'Counts, totals, the notification badge', 'progress', st => {
      let n = 3;
      const num = h('b.mb-num', String(n));
      mid(st, h('div.mb-line', h('span', 'Tasks left'), num), button('Change it', () => play()));
      const r = outlines(st);
      const play = () => { sound('progress'); n = n % 9 + 1; zoom(st, r, grow(at(st, num), 28), grow(at(st, num), 4), () => hide(r), p => { if (p >= .4) num.textContent = String(n); }); };
      return play;
    }],
    ['N3', 'Deleted: it shrinks into the bin', 'Delete a file, task or card', 'delete', st => {
      const it = row('Old notes'), bin = h('span.mb-bin', { html: icon('trash', 20) });
      mid(st, h('div.mb-list', it), bin, button('Delete', () => play()));
      const r = outlines(st);
      const play = () => {
        it.style.visibility = 'visible'; sound('delete');
        const from = at(st, it); it.style.visibility = 'hidden';
        zoom(st, r, from, at(st, bin), () => hide(r));
      };
      return play;
    }],
    ['N4', 'Moved: rectangles show where it went', 'Move to folder, column or day', 'drop', st => {
      const chip = h('div.mb-zone.mb-chip', 'Card');
      const cols = ['To do', 'Done'].map(t => h('div.mb-col', h('small', t)));
      cols[0].append(chip);
      mid(st, h('div.mb-line', cols), button('Move it', () => play()));
      const r = outlines(st);
      let side = 0;
      const play = () => {
        const from = at(st, chip); sound('lift');
        cols[side = 1 - side].append(chip); chip.style.visibility = 'hidden';
        zoom(st, r, from, at(st, chip), () => { hide(r); sound('drop'); }, p => born(chip, p));
      };
      return play;
    }],
    ['N5', 'Saved, as a block', 'Pages, task lists, boards', 'success', st => {
      const word = h('span.mb-status', 'Saved 10:42');
      mid(st, word, button('Save', () => play()));
      const play = () => run(st, 4, i => { word.textContent = i < 2 ? 'Saving…' : 'Saved'; word.className = `mb-status${i === 2 ? ' mb-ink' : ''}`; if (i === 2) sound('success'); }, 3);
      return play;
    }],
    ['N6', 'Done: brackets snap, a line crosses it', 'Tick a task or subtask', 'complete', st => {
      const name = h('span.mb-strike', 'Send the notes', h('i'));
      const it = h('div.mb-row', name);
      mid(st, h('div.mb-list', it), button('Done', () => play()));
      const b = brackets(st);
      const line = name.querySelector('i');
      const play = () => {
        line.style.width = '0'; sound('complete'); b.close(it);
        clearTimeout(st.u); st.u = setTimeout(() => run(st, 4, i => { line.style.width = `${[30, 65, 100, 100][i]}%`; if (i === 3) b.off(); }), 320);
      };
      return play;
    }],
    ['N7', 'Something is missing: it shakes', 'Empty title, a wrong date', 'error', st => {
      const field = h('input.tk-input', { type: 'text', placeholder: 'Name it first', 'aria-label': 'Name' });
      mid(st, field, button('Save', () => play()));
      const play = () => { sound('error'); run(st, 6, i => { field.style.transform = `translateX(${[-8, 8, -6, 6, -2, 0][i]}px)`; field.style.boxShadow = i < 5 ? 'inset 0 0 0 2px #E03C34' : ''; }); };
      return play;
    }],
    ['N8', 'New notification: the flag goes up', 'The bell in the top bar', 'notify', st => {
      const bell = h('span', { html: mailboxSvg({ flag: 0, cell: 4 }) });
      mid(st, bell, button('Send one', () => play()));
      const play = () => { sound('notify'); run(st, 6, i => { bell.innerHTML = mailboxSvg({ flag: [0, 1, 2, 1, 2, 2][i], cell: 4 }); }, 2); };
      return play;
    }],
    ['N9', 'Changed somewhere else: ants go round it', 'A file open on two devices', 'refresh', st => {
      const rows = list(st, ['Launch plan', 'Pricing notes']);
      const a = ants(st);
      return () => { sound('refresh'); a.walk(rows[1], 12, a.off); };
    }],
  ];

  /* a switch with words, and what happens round it when it flips */
  const onOff = (st, react, label = 'AI') => {
    const b = h('button.tk-block.set-toggle', { type: 'button', role: 'switch', 'aria-label': label });
    const paint = on => { b.setAttribute('aria-checked', String(on)); b.textContent = on ? 'On' : 'Off'; };
    let on = false;
    const flip = () => { paint(on = !on); react(on, b); };
    b.addEventListener('click', flip); paint(false);
    return { b, flip };
  };

  const SWITCH = [
    ['S1', 'On: rectangles burst out. Off: they fall in', 'Any setting', 'connect / disconnect', st => {
      let r;
      const { b, flip } = onOff(st, (on, el) => { sound(on ? 'connect' : 'disconnect'); const near = at(st, el), far = grow(near, 48); zoom(st, r, on ? near : far, on ? far : near, () => hide(r)); });
      mid(st, b); r = outlines(st); return flip;
    }],
    ['S2', 'Powering up, square by square', 'Connecting the AI, loading a model', 'unlock', st => {
      const squares = Array.from({ length: 8 }, () => h('i'));
      const { b, flip } = onOff(st, on => {
        if (!on) { clearTimeout(st.t); sound('drop'); squares.forEach(s => s.classList.remove('on')); return; }
        sound('progress'); run(st, 9, i => { squares.forEach((s, k) => s.classList.toggle('on', k < i)); if (i === 8) sound('unlock'); }, 1.5);
      });
      mid(st, h('div.mb-squares', squares), b); return flip;
    }],
    ['S3', 'Its options are born row by row', 'Reminders, memory, anything with more settings', 'expand / drop', st => {
      const rows = ['Once a day', 'At 9 in the morning', 'With a sound'].map(t => row(t));
      const hideAll = () => rows.forEach(r => { r.style.visibility = 'hidden'; });
      const { b, flip } = onOff(st, on => {
        if (!on) { clearTimeout(st.t); sound('drop'); return hideAll(); }
        sound('expand'); run(st, 5, i => rows.forEach((r, k) => { const age = i - k; r.style.visibility = age >= 0 ? '' : 'hidden'; r.style.clipPath = age === 0 ? 'inset(0 90% 0 0)' : age === 1 ? 'inset(35% 0)' : ''; }));
      }, 'Reminders');
      hideAll(); mid(st, b, h('div.mb-list', rows)); return flip;
    }],
    ['S4', 'Star: squares pop off it', 'Starred files and notes', 'like / drop', st => {
      const star = h('button.ds-btn', { type: 'button', 'aria-pressed': 'false', 'aria-label': 'Star', html: icon('star', 20) });
      mid(st, star);
      const bits = Array.from({ length: 8 }, () => box(st, 'width:6px;height:6px;background:#FFAC2F;visibility:hidden'));
      const flip = () => {
        const on = star.getAttribute('aria-pressed') !== 'true';
        star.setAttribute('aria-pressed', String(on)); star.classList.toggle('primary', on);
        sound(on ? 'like' : 'drop');
        const s = at(st, star), cx = s.x + s.w / 2 - 3, cy = s.y + s.h / 2 - 3;
        run(st, 5, i => bits.forEach((e, k) => { const a = k * Math.PI / 4, d = [20, 30, 38, 42, 0][on ? i : 4 - i]; e.style.visibility = i === 4 || !d ? 'hidden' : 'visible'; e.style.left = `${cx + Math.cos(a) * d}px`; e.style.top = `${cy + Math.sin(a) * d}px`; }));
      };
      star.addEventListener('click', flip); return flip;
    }],
    ['S5', 'A button wakes up', 'Send, Save and Add once there is something to do', 'select', st => {
      const send = h('button.ds-btn.primary', { type: 'button', disabled: true }, 'Send');
      const b = brackets(st);
      const wake = on => { send.disabled = !on; clearTimeout(st.u); if (!on) return b.off(); sound('select'); b.close(send); st.u = setTimeout(b.off, 640); };
      const field = h('input.tk-input', { type: 'text', placeholder: 'Type here', 'aria-label': 'Message', on: { input: () => { if (send.disabled === !!field.value) wake(!!field.value); } } });
      mid(st, field, send);
      return () => wake(send.disabled);
    }],
    ['S6', 'Locked: it knocks back', 'A switch that needs something else first', 'warning', st => {
      const b = h('button.tk-block.set-toggle', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-disabled': 'true', 'aria-label': 'Locked' }, 'Off');
      const why = h('span.mb-status', 'Needs the desktop app'); why.style.visibility = 'hidden';
      const knock = () => { sound('warning'); why.style.visibility = 'visible'; run(st, 6, i => { b.style.transform = `translateX(${[10, -4, 8, -2, 3, 0][i]}px)`; why.className = `mb-status${i < 2 ? ' mb-ink' : ''}`; }); };
      b.addEventListener('click', knock); mid(st, b, why); return knock;
    }],
  ];

  return { HOVER, CHANGE, SWITCH };
}
