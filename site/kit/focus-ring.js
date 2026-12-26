// No highlight until the keyboard is used. Screens focus their first button so Enter works, and the browser would ring
// it as if Tab had been pressed. Tab or an arrow key turns the rings on; a press of the pointer turns them off again.
const root = document.documentElement;
addEventListener('keydown', e => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) root.dataset.keys = ''; }, true);
addEventListener('pointerdown', () => { delete root.dataset.keys; }, true);
