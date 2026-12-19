// Banter: Blu (tall, blue) and Yolk (short, yellow) argue about whatever you type, a letter, a word or a whole page.
// They sit bottom right, show each line as text and say it out loud with the computer's own voices (text-to-speech runs on
// this machine only: online voices are never picked). The text you type goes to the local model only (POST /api/m/banter/talk).
// The top-bar button (web/chrome.js) toggles the window through the "banter.toggle" event.
const BLU = `<svg viewBox="0 0 80 120" aria-hidden="true"><path d="M34 6C48 -2 62 8 66 28C70 52 76 78 72 100C71 108 70 114 69 116C52 119 30 118 10 114C8 100 12 78 14 56C17 34 22 12 34 6Z" fill="#2442BF"/><ellipse cx="46" cy="50" rx="2.3" ry="5" transform="rotate(14 46 50)" fill="#fff"/><ellipse cx="60" cy="53" rx="2.3" ry="5" transform="rotate(8 60 53)" fill="#fff"/></svg>`;
const YOLK = `<svg viewBox="0 0 90 80" aria-hidden="true"><path d="M20 36C26 14 48 2 66 14C80 24 84 50 88 68C86 74 85 76 84 77C62 79 38 78 6 80C4 66 12 52 20 36Z" fill="#FFB92E"/><ellipse cx="38" cy="38" rx="2.2" ry="5.5" fill="#5A1F2A"/><ellipse cx="56" cy="38" rx="2.2" ry="5.5" fill="#5A1F2A"/></svg>`;
const SPEAKER = on => `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8v4h3l4 3.5v-11L6 8z"/>${on ? '<path d="M13 7.5a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10"/>' : '<path d="M13.5 8l4 4M17.5 8l-4 4"/>'}</svg>`;

const TEXTUAL = new Set(['text', 'search', 'email', 'url', 'tel', 'number', '']);
const isField = el => el && !el.closest?.('.banter, [data-no-banter]') && (
  el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TEXTUAL.has((el.getAttribute('type') || '').toLowerCase())) ||
  (el.isContentEditable && el.getAttribute?.('contenteditable') !== 'false'));
const valueOf = el => (el.value ?? el.innerText ?? '').toString();
const ls = { get: (k, d) => { try { const v = localStorage.getItem('benchroom.banter.' + k); return v == null ? d : v === '1'; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('benchroom.banter.' + k, v ? '1' : '0'); } catch { /* private mode */ } } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- speech: the computer's own voices, two of them, a little different every time ----------
const tts = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
function pickVoices() {
  const all = (tts?.getVoices() || []).filter(v => v.localService); // local only: nothing you type is sent to a speech service
  const en = all.filter(v => /^en/i.test(v.lang)); const pool = en.length ? en : all;
  const by = re => pool.find(v => re.test(v.name));
  const male = by(/\b(David|Mark|Guy|Daniel|James|Alex|Fred|Ryan|George|Male)\b/i), female = by(/\b(Zira|Aria|Jenny|Samantha|Victoria|Hazel|Susan|Karen|Female)\b/i);
  const blu = male || pool[0] || null, yolk = female || pool.find(v => v !== blu) || blu;
  return { blu, yolk, same: blu === yolk };
}
const speakable = t => t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s*[-–—]\s*/g, ', ').replace(/\.{3,}|…/g, '…').replace(/[*_`#>]/g, '').trim();
function say(who, text, voices) {
  return new Promise(resolve => {
    const v = voices[who];
    if (!tts || !v) return resolve(false);
    const u = new SpeechSynthesisUtterance(speakable(text));
    u.voice = v; u.lang = v.lang;
    const j = () => (Math.random() - .5) * .12;                                   // a little different every time, so it isn't a loop
    u.rate = Math.min(1.25, (who === 'blu' ? .98 : 1.08) + j());                   // Blu is measured, Yolk a bit quicker
    u.pitch = Math.max(.1, (voices.same ? (who === 'blu' ? .75 : 1.3) : (who === 'blu' ? .9 : 1.1)) + j());
    u.volume = .9;
    const guard = setTimeout(() => { tts.cancel(); resolve(true); }, 2500 + text.length * 110); // a voice that never reports back must not stall the chat
    u.onend = u.onerror = () => { clearTimeout(guard); resolve(true); };
    tts.speak(u);
  });
}

export default function register(host) {
  const { h, api } = host;
  let win, logEl, blu, yolk, muteBtn, open = ls.get('open', false), muted = ls.get('muted', false);
  let lines = [], seq = 0, timer = 0, lastAt = 0, busy = false, voices = { blu: null, yolk: null, same: true };
  const modelUp = () => (host.state.serverless ? !!host.state.relay : host.state.status?.model?.state === 'loaded');
  if (tts) { voices = pickVoices(); tts.addEventListener?.('voiceschanged', () => { voices = pickVoices(); }); }

  function build() {
    blu = h('div.bn-char.blu', { html: BLU }); yolk = h('div.bn-char.yolk', { html: YOLK });
    logEl = h('div.bn-log', { 'aria-live': 'polite' });
    muteBtn = h('button.bn-m', { type: 'button', on: { click: () => { muted = !muted; ls.set('muted', muted); if (muted) tts?.cancel(); paintMute(); } } });
    const close = h('button.bn-x', { type: 'button', title: 'Hide Blu and Yolk', 'aria-label': 'Hide Blu and Yolk', on: { click: () => setOpen(false) }, html: '&times;' });
    win = h('div.banter', { role: 'complementary', 'aria-label': 'Blu and Yolk', hidden: true }, h('div.bn-tools', muteBtn, close), h('div.bn-stage', blu, yolk), logEl);
    document.body.append(win); paintMute(); paintLog();
  }
  function paintMute() { if (!muteBtn) return; muteBtn.innerHTML = SPEAKER(!muted); muteBtn.title = muted ? 'Turn their voices on' : 'Mute their voices'; muteBtn.setAttribute('aria-pressed', String(!muted)); }
  function paintLog() {
    if (!lines.length) { logEl.replaceChildren(h('div.bn-hint', modelUp() ? 'Type anywhere and we will have opinions.' : 'Load a model and we will have opinions.')); return; }
    logEl.replaceChildren(...lines.slice(-3).map((l, i, a) => h('div.bn-line.' + l.who + (i === a.length - 1 ? '.now' : ''), l.text)));
  }
  function setOpen(v) {
    open = v; ls.set('open', v);
    if (!win && v) build();
    if (win) win.hidden = !v;
    if (!v) { tts?.cancel(); seq++; busy = false; clearTimeout(timer); } else paintLog();
    host.emit('banter.state', open);
  }

  async function talk(text) {
    const id = ++seq; busy = true; lastAt = Date.now();
    let res; try { res = await api('/api/m/banter/talk', { method: 'POST', body: { text, last: lines.slice(-4) } }); } catch { busy = false; return; }
    if (id !== seq || !res?.lines?.length) { busy = false; return; }
    for (const l of res.lines) {
      if (id !== seq) return;
      lines.push(l); if (lines.length > 12) lines.shift();
      paintLog();
      const who = l.who === 'blu' ? blu : yolk;
      who.classList.remove('talk'); void who.offsetWidth; who.classList.add('talk');
      const spoke = !muted && await say(l.who, l.text, voices);
      if (!spoke) await sleep(900 + l.text.length * 45);           // muted or no voice: leave the text up long enough to read
      await sleep(220 + Math.random() * 380);                       // a breath before the other one answers
    }
    if (id === seq) busy = false;
  }
  function onInput(e) {
    if (!open) return;
    const el = e.target;
    if (!isField(el) || !modelUp()) return;
    const text = valueOf(el);
    clearTimeout(timer);
    if (!text.trim()) return;
    const wait = () => { // they're still talking: check again in a moment with whatever is typed by then
      if (busy) { timer = setTimeout(wait, 1200); return; }
      talk(valueOf(el) || text);
    };
    timer = setTimeout(wait, Math.max(800, 2500 - (Date.now() - lastAt)));
  }
  document.addEventListener('input', onInput, true);
  host.on('banter.toggle', () => setOpen(!open));
  host.on('status', () => { if (win && !win.hidden && !lines.length) paintLog(); });
  host.on('relay', () => { if (win && !win.hidden && !lines.length) paintLog(); });
  if (open) setOpen(true); else host.emit('banter.state', false);
}
