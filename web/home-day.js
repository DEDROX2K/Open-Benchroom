// The day panel on Home (user's design, 2026-12-26): today and tomorrow on the app's one calendar (calendar-view.js).
// It starts folded away (user), and the arrow on the edge brings it out. Blocks move and stretch here too.
import { h, icon } from './ui.js';
import { play } from './sound.js';
import { occurrences, moveBlock, newEvent } from './calendar-model.js';
import { saveCalendar } from './calendar-store.js';
import { createCalendar } from './calendar-view.js';

const FOLD = 'benchroom.home.day';
/** `open(key)` goes to the calendar, with that block's details when there is one. Returns { el, paint(events), ready }. */
export function createDay(open) {
  let events = [];
  const changed = () => { saveCalendar(); cal.paint(); };
  const cal = createCalendar({
    hour: 5, canResize: true,
    items: (from, to) => occurrences(events, from, to).map(o => ({ id: o.key, title: o.ev.title || 'Untitled', start: o.start, end: o.end, allDay: !!o.ev.allDay, color: o.ev.color === '#06705A' ? '#00C875' : o.ev.color, done: !!o.state.doneAt, running: !!o.state.runningSince })),
    dayHead: (d, i) => h('b.hd-name', i ? 'Tomorrow' : 'Today'),
    onPick: item => open(item.id),
    onCreate: (start, end, allDay) => { const ev = newEvent({ start, end, allDay }); events.push(ev); play('add'); changed(); open(ev.id); },
    onMove: (item, start, end, allDay) => { const ev = events.find(e => e.id === item.id.split('@')[0]); if (ev && start) { moveBlock(ev, item.start, item.end, start, end, allDay); changed(); } },
  });
  const fold = h('button.hd-fold', { type: 'button', on: { click: () => { localStorage.setItem(FOLD, shut() ? '0' : '1'); play('toggle'); paintFold(); } } });
  const el = h('aside.hd', { 'aria-label': 'Today and tomorrow' }, cal.el, fold);
  const shut = () => localStorage.getItem(FOLD) !== '0';
  function paintFold() {
    const folded = shut(), label = folded ? 'Show today' : 'Hide today';
    el.parentNode?.classList.toggle('day-shut', folded);
    fold.innerHTML = icon('right', 14);
    fold.classList.toggle('back', !folded);
    fold.title = label; fold.setAttribute('aria-label', label); fold.setAttribute('aria-expanded', String(!folded));
  }

  function paint(list = []) {
    events = list;
    const now = new Date();
    cal.setDays([now, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)]);
  }
  return { el, paint, ready: paintFold };
}
