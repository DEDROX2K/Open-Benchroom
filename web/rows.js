// Rows you add yourself (user, 2026-12-27; docs/DESIGN-SYSTEM.md, "Rows you add"): Enter while writing opens the next one
// right underneath, and one left empty is removed. The list's only row stays, so there is somewhere to write.

let down = false;
if (globalThis.addEventListener) {
  addEventListener('pointerdown', () => { down = true; }, true);
  for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => { down = false; }, true);
}

/** Call `remove()` once the writer has left `node` and `empty()` is true. It waits out a press, so nothing moves under
 *  the pointer before its click lands; switching to another window is not leaving. */
export function leftEmpty(node, empty, remove) {
  const check = () => setTimeout(() => {
    if (node.isConnected && !node.contains(document.activeElement) && empty()) remove();
  });
  node.addEventListener('focusout', e => {
    if (node.contains(e.relatedTarget)) return;
    if (down) addEventListener('pointerup', check, { once: true }); else check();
  });
}
