// How every canvas answers the wheel (user, 2026-12-28): boards, the node map and whatever comes next. A trackpad is
// exactly as in Figma: two fingers move about, a pinch zooms at the pointer. A mouse wheel zooms (Shift moves sideways).
// Ctrl or Cmd with either zooms. And the app itself is never zoomed by a pinch (guardAppZoom).

let last = 0, mouse = false;

/**
 * Is this wheel event a mouse's notch, not a trackpad? A notch is upright only and a whole number of 120s. The answer
 * holds for as long as the events keep coming, so a swipe never turns into a zoom half way.
 */
export function fromMouse(e, now = performance.now()) {
  const notch = e.deltaMode !== 0 || (!e.deltaX && !!e.wheelDeltaY && e.wheelDeltaY % 120 === 0 && Math.abs(e.deltaY) >= 40);
  if (now - last > 200) mouse = notch; else if (!notch) mouse = false;
  last = now;
  return mouse;
}

/** What a wheel event asks of a canvas: { zoom: factor } or { dx, dy }, in screen pixels. */
export function wheelMove(e, now) {
  const unit = e.deltaMode ? 33 : 1, isMouse = fromMouse(e, now);
  if (e.ctrlKey || e.metaKey || (isMouse && !e.shiftKey)) {
    const d = e.deltaY * unit; // a pinch sends many small steps and follows the fingers; a wheel notch is one even step
    return { zoom: Math.abs(d) >= 40 ? (d < 0 ? 1.15 : 1 / 1.15) : Math.exp(-d * 0.01) };
  }
  const sideways = e.shiftKey && !e.deltaX;
  return { dx: (sideways ? e.deltaY : e.deltaX) * unit, dy: (sideways ? 0 : e.deltaY) * unit };
}

/** A pinch arrives as Ctrl + wheel, which would zoom the whole app. It never may; canvases hear it and zoom themselves. */
export function guardAppZoom() {
  addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false, capture: true });
}
