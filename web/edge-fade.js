// A screen that scrolls doesn't cut off dead at its top and bottom: what runs past fades into the background in square
// pixels (styles: .fade-up and .fade-down in compass.css). Only the edges with more beyond them fade.
const SCREENS = '.tc-main, .gm-stage.ob-screen, .cm-scroll, .home-main';

export function installEdgeFade() {
  const seen = new Set();
  const paint = el => {
    el.classList.toggle('fade-up', el.scrollTop > 4);
    el.classList.toggle('fade-down', el.scrollHeight - el.clientHeight - el.scrollTop > 4);
  };
  const resized = new ResizeObserver(entries => entries.forEach(e => paint(e.target.closest(SCREENS) || e.target)));
  let due = 0;
  const look = () => {
    due = 0;
    for (const el of seen) if (!el.isConnected) seen.delete(el);
    for (const el of document.querySelectorAll(SCREENS)) {
      if (!seen.has(el)) { seen.add(el); resized.observe(el); }
      for (const child of el.children) resized.observe(child);
      paint(el);
    }
  };
  new MutationObserver(() => { due ||= requestAnimationFrame(look); }).observe(document.body, { childList: true, subtree: true });
  addEventListener('scroll', e => { if (e.target.matches?.(SCREENS)) paint(e.target); }, { capture: true, passive: true });
  look();
}
