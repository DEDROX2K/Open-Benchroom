// The Worst-Case Ladder: a fear written out step by step down to the worst of it, each step checked against what is true.
// Pure, no DOM: tested in test/ladder.test.js.
//
// Saved as a list of { id, title, fearId, before, after, rungs, plan, truth, done, at, made }. A rung is
// { t, for: [], against: [], odds }. A removed ladder stays as { id, gone, at } so an older copy can't bring it back.

/** What a step can be called, from 1 to 4, with its colour. From LIKELY up, the facts are taken to hold. */
export const ODDS = [['Very unlikely', '#BEEF3F'], ['Unlikely', '#FFEF17'], ['Could happen', '#FFAD2E'], ['Likely', '#FF2200']];
export const LIKELY = 3;
export const MIN_RUNGS = 2, MAX_RUNGS = 6;

const said = t => !!String(t ?? '').trim();
export const lines = list => (list || []).filter(said);
export const blankRung = (t = '') => ({ t, for: [''], against: [''], odds: 0 });
export const blankLadder = id => ({ id, title: '', fearId: '', before: 0, after: 0, rungs: [blankRung()], plan: [''], truth: '', done: false, at: 0, made: Date.now() });

/** Starts from a fear: its name, how strong it was, and its "what would that mean" chain as the first rungs. A copy:
 * the fear itself is never changed. */
export function fromFear(id, fear) {
  const chain = lines(fear.chain).map(t => blankRung(t));
  return { ...blankLadder(id), title: fear.title, fearId: fear.id, before: fear.heat || 0, rungs: chain.length ? chain : [blankRung()] };
}

/** The finished ones, oldest first. */
export const liveLadders = list => (list || []).filter(l => !l.gone && l.done).sort((a, b) => a.made - b.made);
/** One begun and not saved yet, the latest. */
export const draftLadder = list => (list || []).filter(l => !l.gone && !l.done && said(l.title)).sort((a, b) => b.at - a.at)[0] || null;
/** The one already made from this fear, finished or not. */
export const ladderOf = (list, fearId) => (list || []).filter(l => !l.gone && l.fearId === fearId && said(l.title)).sort((a, b) => b.at - a.at)[0] || null;

export const written = l => (l.rungs || []).filter(r => said(r.t));
export const checked = r => lines(r.for).length + lines(r.against).length > 0;
/** How many steps, counting from the worry down, were judged able to happen before the first that wasn't. */
export function reach(l) {
  const rungs = written(l), at = rungs.findIndex(r => !(r.odds >= LIKELY));
  return at < 0 ? rungs.length : at;
}
export function verdict(l) {
  const n = reach(l), all = written(l).length;
  if (!n) return 'On what you wrote, even the first step is not likely.';
  if (n >= all) return 'You judged that every step could happen. Your plan is what counts now.';
  return `The facts hold up to step ${n} of ${all}. Past that, you judged it unlikely.`;
}

/** Where to carry on with a ladder left half done: { stage, rung }. */
export function resume(l) {
  const rungs = written(l);
  if (!said(l.title) || !l.before) return { stage: 'name', rung: 0 };
  // one just carried over from a fear (never changed) shows its rungs first, to be put right
  if (rungs.length < MIN_RUNGS || !l.at) return { stage: 'climb', rung: 0 };
  const at = rungs.findIndex(r => !r.odds);
  return at < 0 ? { stage: 'bottom', rung: 0 } : { stage: 'test', rung: at };
}
