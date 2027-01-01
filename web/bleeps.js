// The moments the screens name for themselves. Each is one of the pack's sounds, or nothing: what happens on its own and
// often (the pointer arriving, things appearing, anything that repeats) is silent (user, 2026-12-29).
import { play, tune } from './sound.js';

const quiet = () => {};
const as = name => () => play(name);
export const BLEEPS = {
  hover: quiet, born: quiet, tooltip: quiet, scrollEnd: quiet, focus: quiet, word: quiet, slot: quiet, resize: quiet,
  thinking: quiet, loadStart: quiet, blips: quiet, eye: quiet, line: quiet, disabled: quiet,
  stepper: as('tick'), enter: as('type'), menuClose: () => tune('Rows closing'), dialogClose: () => tune('Cushion'),
  redo: as('undo'), paste: as('drop'), flyHome: as('drop'), pin: as('drop'), download: as('success'),
  switch: as('refresh'), stuck: as('failure'), unload: as('disconnect'), offline: as('disconnect'), online: as('connect'),
  signIn: as('success'), quote: as('open'),
};

/** Things that go on while something is happening: silent now. Each still returns stop(). */
export const LOOPS = { loading: () => quiet, writing: () => quiet, waiting: () => quiet };
