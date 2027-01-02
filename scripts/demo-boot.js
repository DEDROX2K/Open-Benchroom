// Served only by scripts/demo.js, and runs before the app: a pretend sign-in and a pretend Google Drive kept in localStorage.
window.benchroomDemo = true; // small notes for picking designs show only here, never in the real app
(() => {
  const KEY = 'demo.drive';
  const wantMap = new URLSearchParams(location.search).has('map');
  if (new URLSearchParams(location.search).has('reset')) { localStorage.clear(); sessionStorage.clear(); history.replaceState(null, '', location.pathname + location.hash); }
  // under 24 days: a longer timer overflows and fires at once
  // /?signin shows the sign-in page as a first visit would see it
  if (new URLSearchParams(location.search).has('signin')) { localStorage.removeItem('benchroom.auth'); localStorage.removeItem('benchroom.loginHint'); }
  else localStorage.setItem('benchroom.auth', JSON.stringify({ token: 'demo', expiresAt: Date.now() + 20 * 864e5, profile: { name: 'Sam Preview', email: 'sam@example.com' } }));

  // "Continue With Google" goes straight into the sample app: this address isn't registered with Google, which would refuse.
  window.google = { accounts: { oauth2: { initTokenClient: ({ callback, scope }) => ({ requestAccessToken() {
    history.replaceState(null, '', location.pathname + location.hash); // so the reload doesn't sign out again
    setTimeout(() => callback({ access_token: 'demo', expires_in: 20 * 86400, scope }), 400);
  } }) } } };

  let files = null; // { id: { id, name, modifiedTime, appProperties, md5Checksum, mimeType, text?, b64? } }
  const save = () => localStorage.setItem(KEY, JSON.stringify(files));
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(16); };
  const meta = ({ text, b64, ...m }) => m;
  const put = (f, text) => { f.text = text; f.md5Checksum = hash(text); f.modifiedTime = new Date().toISOString(); };

  async function seed() {
    const kept = localStorage.getItem(KEY);
    if (kept) return JSON.parse(kept);
    const [wm, fm, cm, due, ops] = await Promise.all(['/workbench-model.js', '/files.js', '/calendar-model.js', '/due.js', '/canvas/canvas-ops.js'].map(p => import(p)));
    const day = n => due.addDays(new Date(), n);
    const at = (d, hour, hours, title) => { const s = new Date(); s.setDate(s.getDate() + d); s.setHours(hour, 0, 0, 0); return cm.newEvent({ title, start: s, end: new Date(+s + hours * 36e5) }); };
    const group = (i, title, rows) => ({ ...wm.newGroup(i), name: title, items: rows.map(([name, status, d]) => ({ ...wm.newItem(name), status, date: d == null ? null : day(d) })) });
    const list = (title, ...groups) => JSON.stringify({ ...fm.scaffold('workbench', title), groups });
    const board = fm.scaffold('canvas', 'Onboarding flow');
    board.nodes = [['note', 80, 80, 'Welcome screen asks one question'], ['prompt', 480, 200, 'What should the first run show?'], ['note', 80, 320, 'Skip sign-up until the first save'], ['note', 880, 120, 'Show a sample list instead of an empty one']]
      .map(([type, x, y, text], i) => ops.newNode({ id: `n_${i + 1}`, type, x, y, text }));

    // ?show (the website): one short section, every task with a status, a priority and a date, to be written one by one
    const shown = () => {
      const g = group(0, 'This week', [['Write the announcement', 'st_work', 0], ['Fix sign-in on phones', 'st_stuck', 0], ['Record the demo video', 'st_done', 1], ['Reply to early testers', 'st_work', 2]]);
      ['pr_high', 'pr_crit', 'pr_med', 'pr_low'].forEach((p, i) => { g.items[i].priority = p; });
      return list('Launch plan', g);
    };

    const rows = [
      ['Launch plan.workbench', new URLSearchParams(location.search).has('show') ? shown() : list('Launch plan',
        group(0, 'This week', [['Write the announcement', 'st_work', 0], ['Record the demo video', 'st_done', 0], ['Fix sign-in on phones', 'st_stuck', -1], ['Price page copy', null, 0], ['Reply to early testers', 'st_work', 2]]),
        group(1, 'Later', [['Set up the changelog', null, 9], ['A very long task name about checking every screen on a small phone before the announcement goes out', null, null]])), { fav: '1' }],
      ['Pricing notes.md', '# Pricing notes\n\n## Three plans\n\nStart with a **free plan** for one person, then charge per seat.\n\n- Team plan per seat\n- Yearly discount of 20%\n- [ ] Ask five people what they would pay\n- [x] Look at what similar apps charge\n\n## Open questions\n\n> What happens to shared files when someone leaves the team?\n\n| Plan | Price | Seats |\n| --- | --- | --- |\n| Free | $0 | 1 |\n| Team | $8 | 2 to 20 |\n', { tags: 'work,ideas' }],
      ['Onboarding flow.canvas', JSON.stringify(board), {}],
      ['Weekly review.md', '# Weekly review\n\n## Went well\n\n- Shipped the new Home\n- Two testers came back a second time\n\n## Next week\n\n- Finish the announcement\n- Fix sign-in on phones\n', {}],
      ['Product backlog.workbench', list('Product backlog', group(0, 'Ideas', [['Dark mode', null, null], ['Export to PDF', null, 14], ['Keyboard shortcuts sheet', 'st_work', 5]])), {}],
      ['Interview questions about the onboarding flow and what people found confusing in it.md', '# Interview questions\n\n1. What did you try first?\n2. Where did you stop?\n3. What did you expect to happen?\n', {}],
      ['Memory.md', '# Memory\n\n- I write short, plain sentences.\n- The product is Benchroom.\n', { fav: '1' }],
      ['Quotes.quotes', JSON.stringify({ quotes: [{ id: 'q1', text: 'Finished is kinder to tomorrow than perfect.', by: 'Sam' }, { id: 'q2', text: 'Ask the small question first.', by: '' }, { id: 'q3', text: 'Write it down while it is still yours, before you tidy it into something anyone could have said.', by: 'A note on the fridge' }] }), {}],
      ['Calendar.calendar', JSON.stringify({ events: [at(-2, 10, 2, 'Write announcement'), at(-1, 11, 2, 'Sign-in fix'), at(0, 14, 1, 'Record demo video'), at(1, 9, 2, 'Weekly review')] }), {}],
    ];
    // ?reset&map: a filled Node map (invented examples), begun long enough ago that every zone is open
    if (wantMap) {
      const { nodes, links } = await (await fetch('./compass/map-sample.json')).json();
      rows.push(['Compass.compass', JSON.stringify({ kind: 'benchroom-compass', version: 1, checkinDay: 0, checkinTime: '18:00', cycles: [], map: { started: due.addDays(new Date(), -5), nodes, links } }), {}]);
    }
    files = Object.fromEntries(rows.map(([name, text, appProperties], i) => [`demo${i}`, { id: `demo${i}`, name, appProperties, text, md5Checksum: hash(text), modifiedTime: new Date(Date.now() - i * i * 5e6).toISOString() }]));
    save();
    return files;
  }
  const ready = seed().then(f => { files = f; });

  // One multipart upload: JSON metadata, then the content (which may be a picture's bytes).
  async function create(body) {
    const bytes = new Uint8Array(await new Response(body).arrayBuffer());
    const raw = Array.from(bytes, b => String.fromCharCode(b)).join(''); // one character a byte, so positions match
    const mark = raw.slice(0, raw.indexOf('\r\n'));
    const [, a, b] = raw.split(mark);
    const content = part => part.slice(part.indexOf('\r\n\r\n') + 4, -2);
    const text = s => new TextDecoder().decode(Uint8Array.from(s, c => c.charCodeAt(0)));
    const m = JSON.parse(text(content(a)));
    const f = { id: m.id || `demo${crypto.randomUUID().slice(0, 8)}`, name: m.name, mimeType: m.mimeType, appProperties: { ...m.appProperties } };
    const type = /Content-Type: ([^\r\n]+)/.exec(b)?.[1] || '';
    if (/^(image|application\/octet)/.test(type)) { f.b64 = btoa(content(b)); f.mimeType = type; f.modifiedTime = new Date().toISOString(); } else put(f, text(content(b)));
    files[f.id] = f;
    return f;
  }

  const real = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(input?.url || input, location.href);
    if (url.hostname !== 'www.googleapis.com') return real(input, init);
    // localStorage 'demo.offline' = '1' plays a lost connection to Drive
    if (localStorage.getItem('demo.offline')) throw new TypeError('Failed to fetch');
    if (url.pathname.endsWith('/about')) return new Response(JSON.stringify({ user: { displayName: 'Sam Preview', emailAddress: 'sam@example.com' } }), { headers: { 'Content-Type': 'application/json' } });
    await ready;
    files = JSON.parse(localStorage.getItem(KEY)) || files; // the other half of a split screen writes there too
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.pathname.endsWith('/generateIds')) return json({ ids: Array.from({ length: Number(url.searchParams.get('count')) || 10 }, () => `demo${crypto.randomUUID().slice(0, 8)}`) });
    const method = init.method || 'GET', id = /\/files\/([^/]+)$/.exec(url.pathname)?.[1];
    if (!id && method === 'POST') { const f = await create(init.body); save(); return json(meta(f)); }
    if (!id) return json({ files: Object.values(files).map(meta).sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime)) });
    const f = files[decodeURIComponent(id)];
    if (!f) return json({ error: { message: 'File not found' } }, 404);
    if (method === 'DELETE') { delete files[f.id]; save(); return new Response(null, { status: 204 }); }
    if (method === 'PATCH') {
      if (url.pathname.startsWith('/upload/')) put(f, init.body);
      else {
        const { name, appProperties } = JSON.parse(init.body);
        if (name) f.name = name;
        for (const [k, v] of Object.entries(appProperties || {})) if (v == null) delete f.appProperties[k]; else (f.appProperties ||= {})[k] = v;
        f.modifiedTime = new Date().toISOString();
      }
      save(); return json(meta(f));
    }
    if (url.searchParams.get('alt') !== 'media') return json(meta(f));
    if (f.b64) return new Response(Uint8Array.from(atob(f.b64), c => c.charCodeAt(0)), { headers: { 'Content-Type': f.mimeType } });
    return new Response(f.text);
  };
})();
