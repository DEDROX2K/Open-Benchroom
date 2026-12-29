// The Inspector beside a page: how a margin note was made. Tree = the model's thinking as branches, growing while it
// writes. Words = the answer word by word, with what else it nearly said. Sent = exactly what it was given.
// While it is on, margin requests report their word odds. Whether the model thinks first is the Think switch (think.js).
import { h, icon, api } from './ui.js';
import { thinkingTree, sentParts, answerLine } from './inspect-model.js';

const KEY = 'benchroom.inspector';
const TABS = [['tree', 'Tree'], ['words', 'Words'], ['sent', 'Sent']];
const show1 = w => w.replace(/\n/g, '↵') || ' ';
const pct = p => (p >= .995 ? '100%' : p < .01 ? '<1%' : `${Math.round(p * 100)}%`);

export function createInspector({ host, dock, screen, closeChat, onResize }) {
  let open = false, tab = 'tree', runId = null, rec = null, asked = '', picked = -1, timer = 0, gone = false, problem = '';
  const shut = new Set(); // folded branches
  const button = h('button.btn.sm.sg-toggle', { type: 'button', 'aria-pressed': 'false', title: 'Inspector: see how the model made its notes. Turn Think on to see its thinking.', on: { click: () => (open ? close() : start()) } },
    h('span', { html: icon('inspector', 14) }), h('span', 'Inspector'), h('i.sg-led'));
  const tabs = h('div.in-tabs', { role: 'tablist' });
  const head = h('div.in-asked');
  const body = h('div.in-body', { role: 'tabpanel' });
  const el = h('section.in-panel', { 'aria-label': 'Inspector' },
    h('div.in-head', tabs, h('button.icon-btn', { type: 'button', title: 'Close the Inspector', 'aria-label': 'Close the Inspector', html: icon('x', 14), on: { click: () => close() } })),
    head, body);

  function start() {
    closeChat();
    open = true; localStorage.setItem(KEY, '1'); button.setAttribute('aria-pressed', 'true');
    dock.replaceChildren(el); dock.hidden = false; screen.classList.add('chat-open');
    render(); onResize();
  }
  function close() {
    if (!open) return;
    open = false; localStorage.setItem(KEY, '0'); button.setAttribute('aria-pressed', 'false');
    clearTimeout(timer); el.remove(); dock.hidden = true; screen.classList.remove('chat-open'); onResize();
  }

  /** Look at one run, and keep looking while it is still going. */
  async function follow(id, what = '') {
    clearTimeout(timer);
    if (!open) return;
    if (id !== runId) { runId = id; rec = null; picked = -1; shut.clear(); }
    asked = what || asked; problem = '';
    const again = async () => {
      if (gone || !open || id !== runId) return;
      try {
        if (host.state.serverless && !(await host.connectRelay())) throw new Error('not reachable');
        const r = await api(`/api/runs/${id}`);
        if (gone || id !== runId) return;
        rec = r;
      } catch (e) { problem = e.status === 404 ? 'There is no record of that request any more.' : 'Benchroom isn’t reachable on this computer.'; return render(); }
      render();
      if (rec.status === 'running' || rec.status === 'queued') timer = setTimeout(again, 350);
    };
    render(); await again();
  }

  // ---------- drawing ----------
  const running = () => !rec || rec.status === 'running' || rec.status === 'queued';
  const note = text => h('p.in-note', text);

  function branch(node, path) {
    const kids = node.children, key = path.join('.'), folded = shut.has(key);
    return h('li', { class: kids.length ? 'in-has' : '' },
      kids.length
        ? h('button.in-node', { type: 'button', 'aria-expanded': String(!folded), on: { click: () => { folded ? shut.delete(key) : shut.add(key); render(); } } }, node.text, folded ? h('span.in-more', ` +${kids.length}`) : null)
        : h('span.in-node', node.text),
      kids.length && !folded ? h('ul', kids.map((c, i) => branch(c, [...path, i]))) : null);
  }

  function tree() {
    const live = rec.live, thinking = rec.response?.thinking ?? live?.thinking ?? '', text = rec.response?.text ?? live?.text ?? '';
    const nodes = thinkingTree(thinking), answer = answerLine(text);
    if (!nodes.length && !answer) return [note(running() ? 'Waiting for the model…' : rec.error?.message || 'Nothing came back.')];
    return [
      nodes.length ? h('ul.in-tree', nodes.map((n, i) => branch(n, [i])))
        : note(rec.requestBody?.reasoning_effort === 'none' ? 'Thinking was off for this one. Turn Think on and ask again to see it.' : running() ? 'No thinking yet.' : 'This model sent no thinking for this request. If Benchroom has been running since before the Inspector was added, restart it.'),
      answer ? h('div.in-answer', h('span.in-label', 'Answer'), h('div', answer)) : null,
      nodes.length && !running() ? note('This is the model’s own account of its thinking, not proof of how it decided.') : null,
    ];
  }

  function words() {
    const list = rec.response?.words;
    if (!list?.length) return [note(running() ? 'The words appear when it has finished.' : 'No word odds were kept for this request. Only requests made while the Inspector is open have them.')];
    const sure = p => (p >= .9 ? '' : p >= .5 ? 'in-maybe' : 'in-toss');
    const chosen = list[picked];
    return [
      note('Underlined words were close calls. Click any word to see what else was in the running.'),
      h('div.in-words', list.map(([w, p], i) => h('span', { class: [sure(p), i === picked ? 'in-on' : ''].join(' ').trim(), title: pct(p), on: { click: () => { picked = i; render(); } } }, w))),
      chosen ? h('div.in-alts', { 'aria-live': 'polite' },
        [[chosen[0], chosen[1]], ...chosen[2]].map(([w, p], i) => h('div.in-alt' + (i ? '' : '.in-said'), h('span.in-w', show1(w)), h('span.in-bar', h('i', { style: { width: `${Math.max(2, Math.round(p * 100))}%` } })), h('span.in-p', pct(p))))) : null,
    ];
  }

  function sent() {
    const q = rec.requestBody;
    if (!q) return [note(running() ? 'It hasn’t been sent yet.' : 'This request never reached the model.')];
    return [
      h('div.in-meta', `${q.model} · temperature ${q.temperature} · thinking ${q.reasoning_effort === 'none' ? 'off' : 'on'}${rec.response?.usage ? ` · ${rec.response.usage.total_tokens} tokens` : ''}`),
      ...sentParts(q).map(p => h('div.in-part', h('span.in-label', p.title), h('div.in-text', p.text))),
    ];
  }

  function render() {
    if (!open) return;
    tabs.replaceChildren(...TABS.map(([id, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), on: { click: () => { tab = id; render(); } } }, label)));
    head.textContent = runId ? `> ${asked || 'Asked'}${rec && running() ? ' …' : ''}` : '';
    const top = body.scrollTop, atEnd = body.scrollHeight - top - body.clientHeight < 24;
    const content = !runId ? [note('Select some words and pick Question, Explain or Reply. What the model does with it shows here. Click an older note to see how it was made.')]
      : problem ? [note(problem)] : !rec ? [note('Waiting for the model…')] : ({ tree, words, sent })[tab]();
    body.replaceChildren(...content.filter(Boolean));
    body.scrollTop = rec && running() && atEnd ? body.scrollHeight : top;
  }

  return {
    button,
    on: () => open,
    follow,
    show: (id, what) => { picked = -1; return follow(id, what); },
    restore() { if (localStorage.getItem(KEY) === '1') start(); },
    close,
    destroy() { gone = true; clearTimeout(timer); el.remove(); button.remove(); },
  };
}
