// Journal screen (#/journal/YYYY-MM-DD) and the Today section on home.
// Autosaves 2 seconds after typing stops.
const SAVE_AFTER_MS = 2000;

export function debounceSave(fn, ms = SAVE_AFTER_MS) {
  let t = null;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); };
  d.flush = (...a) => { if (t) { clearTimeout(t); t = null; fn(...a); } };
  d.pending = () => !!t;
  return d;
}

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (date, n) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + n); return localDay(d); };

export default function register(host) {
  const { h, api, toast } = host;

  host.registerHomeSection({
    id: 'today', order: 40,
    async render(el) {
      const today = localDay();
      const day = await api(`/api/m/journal/day/${today}`).catch(() => null);
      if (!day) return;
      el.append(h('h2', 'Today'),
        h('div.card.continue',
          h('div.grow',
            h('div.title', new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })),
            day.body.trim() ? h('div.preview', day.body.trim().slice(0, 300)) : h('div.preview', day.yesterdayFirstLine ? `Yesterday you wrote: “${day.yesterdayFirstLine}”` : 'Nothing written yet today.')),
          h('button.btn.primary', { on: { click: () => host.navigate(`#/journal/${today}`) } }, day.body.trim() ? 'Continue' : 'Write')));
    },
  });

  host.registerCommand({ id: 'journal', title: 'Open today’s daily notes', canvas: true, run: () => host.navigate(`#/journal/${localDay()}`) });

  host.registerScreen('journal', async (root, params) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(params[0] || '') ? params[0] : localDay();
    const [day, days] = await Promise.all([api(`/api/m/journal/day/${date}`), api('/api/m/journal/days').catch(() => [])]);
    const has = new Set(days);
    const today = localDay();

    const strip = h('div.strip');
    for (let i = -13; i <= 3; i++) {
      const d = shift(date, i), dt = new Date(d + 'T12:00:00');
      strip.append(h(`button${d === date ? '.on' : ''}${d === today ? '.today' : ''}${has.has(d) ? '.has' : ''}`, { title: d, on: { click: () => go(d) } },
        dt.toLocaleDateString(undefined, { weekday: 'short' }), h('b', dt.getDate())));
    }

    const ta = h('textarea.jtext', { value: day.body, placeholder: 'Write anything. It saves by itself.', spellcheck: true });
    const saved = h('div.jsave', day.exists ? '' : 'New day');
    let inflight = Promise.resolve();
    let base = day.body; // the text the server has, as far as this page knows
    const save = debounceSave(() => (inflight = (async () => {
      saved.textContent = 'Saving…';
      const body = ta.value;
      try { await api(`/api/m/journal/day/${date}`, { method: 'PUT', body: { body } }); base = body; saved.textContent = `Saved ${new Date().toLocaleTimeString()}`; }
      catch (e) { saved.textContent = `Not saved: ${e.message}`; toast(`Daily notes not saved: ${e.message}`); }
    })()));
    // Something else appended to this day (quick chat → Send to journal). Fold the addition into what is on
    // screen, so the next autosave cannot write the older text over it.
    const offChanged = host.on('journal.changed', async p => {
      if ((p?.date === 'today' ? localDay() : p?.date) !== date) return;
      await inflight;
      const fresh = await api(`/api/m/journal/day/${date}`).catch(() => null);
      if (!fresh || fresh.body === base) return;
      const at = ta.selectionStart;
      const typed = ta.value !== base;
      if (!typed) ta.value = fresh.body;
      else if (fresh.body.startsWith(base)) ta.value = ta.value.replace(/\s*$/, '') + '\n\n' + fresh.body.slice(base.length).replace(/^\s+/, '');
      else { toast('The daily notes changed elsewhere. Your typing is kept; check the end of the page.'); ta.value = fresh.body.replace(/\s*$/, '') + '\n\n' + ta.value; }
      base = fresh.body;
      ta.setSelectionRange(at, at);
      if (typed) save(); else saved.textContent = `Updated ${new Date().toLocaleTimeString()}`;
    });
    ta.addEventListener('input', () => { saved.textContent = 'Typing…'; save(); });
    const go = d => { save.flush(); host.navigate(`#/journal/${d}`); };

    const side = h('aside.jside',
      h('section.section', h('h2', 'Quick chats'),
        day.sidebar.quickChats.length ? h('div.list', day.sidebar.quickChats.map(c => h('div.list-row', h('span.t', c.title), h('span.d', `${c.messages} msg`)))) : h('div.list', h('div.empty', 'None this day.'))),
      h('section.section', h('h2', 'Boards'),
        day.sidebar.canvases.length ? h('div.list', day.sidebar.canvases.map(c => h('button.list-row', { on: { click: () => go2(c.id) } }, h('span.t', c.title)))) : h('div.list', h('div.empty', 'None this day.'))));
    const go2 = id => { save.flush(); host.navigate(`#/canvas/${id}`); };

    const dt = new Date(date + 'T12:00:00');
    const main = h('div.jmain',
      h('div.jday', date === today ? 'Today' : date),
      h('h1', dt.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
      day.yesterdayFirstLine ? h('div.jprompt', `Yesterday you began with: “${day.yesterdayFirstLine}”`) : null,
      ta, saved);

    const { topbar } = await import('/settings.js');
    root.append(h('div.screen', topbar(host), h('div.journal', strip, main, side)));
    setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 30);
    const beforeUnload = () => save.flush();
    addEventListener('pagehide', beforeUnload);
    return () => { save.flush(); offChanged(); removeEventListener('pagehide', beforeUnload); };
  });
}
