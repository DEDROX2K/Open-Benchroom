// The website's Tasks view (site/app/index.html?show): the app's own task rows and nothing around them, written from
// scratch one task at a time: the name, then its status, its priority, its date. Then the rows are yours to tap.
// Copied into site/app/ by scripts/site-app.js; the app itself never loads it.
(() => {
  if (!new URLSearchParams(location.search).has('show')) return;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const page = document.createElement('style');
  page.textContent = 'body { visibility: hidden; }';
  document.head.append(page);
  const clear = document.createElement('style');
  clear.textContent = ':root { --pill: #fff; color-scheme: light; } html, body, body::before, #app, .screen { background: transparent !important; } #app { top: 0 !important; }';
  document.head.append(clear);

  // only the task rows; everything else in the app is put away. On a phone each task takes two lines, so none of it
  // has to be swiped to.
  const BARE = `
    .wb-head, .row--ghead, .row--head, .row--colhead, .row--sum, .row--add, .add-group, .wb-dock, .bulk { display: none !important; }
    .sheet { padding: 8px !important; max-width: none !important; }
    .wb-root .group .tbl :is(.row--sum, .row--add, .row--colhead, .row--head, .row--ghead) { display: none !important; }
    .group { margin: 0 !important; border: 0 !important; background: transparent !important; }
    html, .wb-root, .app, .sheet { background: transparent !important; }
    .wb-root { padding: 0 !important; }
    .group .name, .group .date { background: var(--pill) !important; }
    @media (min-width: 701px) {
      .group .tbl { display: block !important; width: max-content !important; min-width: 0 !important; margin: 0 auto !important; border: 0 !important; }
      .group .tbl .row--item { display: flex !important; align-items: center; gap: 12px; }
      .group .row--item > :is(.gripcell, .cb, .open) { display: none !important; }
      .group .row--item > .namecell { flex: 0 0 340px; }
      .group .row--item > .col-status { flex: 0 0 180px; }
      .group .row--item > .col-priority { flex: 0 0 64px; }
      .group .row--item > .col-date { flex: 0 0 120px; }
    }
    @media (max-width: 700px) {
      .group .scroll { overflow: visible !important; margin: 0 !important; padding: 0 !important; }
      .group .tbl { display: block !important; min-width: 0 !important; width: auto !important; border: 0 !important; }
      .group .tbl .row--item { display: flex !important; flex-wrap: wrap; gap: 4px; height: auto !important; margin-bottom: 12px; }
      .group .row--item > :is(.gripcell, .cb, .open) { display: none !important; }
      .group .row--item > .namecell { flex: 1 0 100%; }
      .group .row--item > .col-status { flex: 1 1 0; min-width: 0; }
      .group .row--item > .col-priority { flex: 0 0 56px; }
      .group .row--item > .col-date { flex: 0 0 96px; }
    }`;

  const find = () => {
    const root = [...document.querySelectorAll('*')].find(el => el.shadowRoot?.querySelector('.wb-root'))?.shadowRoot;
    return root?.querySelector('.row--item') ? root : null;
  };

  // the rows are light or dark as the website around them is, and change with its switch
  async function follow() {
    let site;
    try { site = parent.document.documentElement; } catch { return; }
    const { setTheme } = await import('./theme.js');
    const match = () => setTheme(site.dataset.theme === 'dark' ? 'dark' : 'light');
    new MutationObserver(match).observe(site, { attributes: true, attributeFilter: ['data-theme'] });
    match();
  }
  addEventListener('DOMContentLoaded', follow);

  async function show() {
    let shadow;
    for (let i = 0; i < 200 && !(shadow = find()); i++) await wait(50);
    if (!shadow) { page.remove(); return; }
    // hide whatever in the page is not on the way down to the task list
    for (let el = shadow.host; el && el !== document.body; el = el.parentElement)
      for (const other of el.parentElement.children) if (other !== el && !/^(SCRIPT|STYLE|LINK)$/.test(other.tagName)) other.style.setProperty('display', 'none', 'important');
    const bare = document.createElement('style'), hidden = document.createElement('style');
    bare.textContent = BARE;
    shadow.append(bare, hidden);

    const ids = [...shadow.querySelectorAll('.row--item')].map(r => r.dataset.id);
    const PARTS = ['.namecell', '.col-status', '.col-priority', '.col-date'];
    const shown = ids.map(() => 0);   // how many of each row's parts are written
    const row = id => `.row--item[data-id="${id}"]`;
    // a stylesheet, not marks on the elements, so a redraw by the app keeps the same things hidden
    const paint = () => {
      hidden.textContent = ids.map((id, n) => !shown[n] ? `${row(id)} { visibility: hidden; }`
        : PARTS.slice(shown[n]).map(p => `${row(id)} > ${p} { visibility: hidden; }`).join('') + `${row(id)} > .open { visibility: hidden; }`).join('\n');
    };
    paint();
    page.remove();

    for (const [n, id] of ids.entries()) {
      const name = shadow.querySelector(`${row(id)} .name`), text = name.value;
      name.value = '';
      shown[n] = 1; paint();
      for (let c = 2; c < text.length + 2; c += 2) { name.value = text.slice(0, c); await wait(80); }
      for (let part = 2; part <= PARTS.length; part++) {
        await wait(160);
        shown[n] = part; paint();
        if (PARTS[part - 1] === '.col-priority') shadow.querySelector(`${row(id)} .col-priority .lbl`)?.classList.add('pb-new');   // the badge turns in
      }
      await wait(240);
    }
    hidden.textContent = '';
  }
  addEventListener('DOMContentLoaded', show);
})();
