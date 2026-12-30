// The Feeling Ladder (2026-12-30): from "okay" to the exact feeling, a rung at a time: which way it leans, then the
// family, then the word. Pure, no DOM: tested in test/compass.test.js. A removed climb stays as { id, gone, at } so an
// older copy elsewhere can't bring it back. The words and what each means are our own wording.

/** Which way "okay" leans: [name, colour, question for the next rung, families]. A family is [name, [[word, meaning]]]. */
export const LEANS = [
  ['Good', '#00C875', 'What kind of good?', [
    ['Calm', [['Settled', 'Nothing is pulling at you.'], ['Relieved', 'A weight you were carrying has been put down.'], ['Safe', 'You can let your guard down.'], ['Content', 'You don’t need it to be any different.'], ['Rested', 'There is room in you again.']]],
    ['Happy', [['Glad', 'Something went the way you hoped.'], ['Proud', 'You did something that was not easy.'], ['Grateful', 'You see what you were given.'], ['Amused', 'Something struck you as funny.'], ['Delighted', 'Better than you expected.']]],
    ['Close', [['Loved', 'Someone’s care reached you.'], ['Tender', 'Soft towards someone, and easy to move.'], ['Included', 'You are part of it, not beside it.'], ['Trusting', 'You can lean on someone without checking.'], ['Seen', 'Someone noticed what you really meant.']]],
    ['Lively', [['Excited', 'Something is coming and you want it now.'], ['Curious', 'You want to find out more.'], ['Hopeful', 'You can picture it turning out well.'], ['Confident', 'You think you can manage what is next.'], ['Inspired', 'You want to make something.']]],
  ]],
  ['Not good', '#E03C34', 'What kind of not good?', [
    ['Angry', [['Annoyed', 'Something small keeps getting in your way.'], ['Frustrated', 'You are trying and it won’t move.'], ['Resentful', 'An old unfairness you have not said out loud.'], ['Disrespected', 'You were treated as if you count for less.'], ['Furious', 'A line was crossed and you want it known.']]],
    ['Scared', [['Uneasy', 'Something is off and you can’t say what.'], ['Worried', 'Your mind keeps going to what might happen.'], ['Insecure', 'You doubt that you are enough for this.'], ['Overwhelmed', 'More is arriving than you can take in.'], ['Panicked', 'Your body is acting as if it is happening now.']]],
    ['Sad', [['Disappointed', 'It did not turn out as you hoped.'], ['Lonely', 'You want company that understands.'], ['Hurt', 'Someone who matters did something that stings.'], ['Grieving', 'You are missing what will not come back.'], ['Defeated', 'It feels like trying will not change it.']]],
    ['Ashamed', [['Embarrassed', 'You were seen in a way you did not choose.'], ['Guilty', 'You did something against what you believe.'], ['Inadequate', 'You measured yourself and came up short.'], ['Regretful', 'You wish you had chosen differently.'], ['Exposed', 'Something private feels out in the open.']]],
    ['Worn out', [['Tired', 'Your body is asking to stop.'], ['Drained', 'People or tasks took more than they gave.'], ['Stretched', 'Too many things each want all of you.'], ['Burnt out', 'Rest has stopped refilling you.'], ['Restless', 'Tired, and still unable to settle.']]],
  ]],
  ['Mixed', '#8B36D4', 'What is it closest to?', [
    ['Pulled both ways', [['Torn', 'Two things matter and you can’t have both.'], ['Bittersweet', 'Good and sad at the same moment.'], ['Nervous and keen', 'You want it and you fear it.'], ['Envious', 'Glad for them, and wanting it for yourself.'], ['Guilty relief', 'Glad it ended, and uneasy that you are.']]],
    ['Unsure', [['Confused', 'The pieces don’t fit yet.'], ['Doubtful', 'You can’t tell if you believe it.'], ['Hesitant', 'Something holds you at the edge.'], ['Lost', 'You don’t know which way is forward.'], ['Surprised', 'It has not sunk in yet.']]],
  ]],
  ['Flat', '#7A7A80', 'What kind of flat?', [
    ['Nothing much', [['Bored', 'Nothing here asks anything of you.'], ['Numb', 'You know it should move you and it doesn’t.'], ['Empty', 'Something that used to be there is not.'], ['Indifferent', 'Either way would be the same to you.'], ['Stuck', 'The days go by and nothing changes.']]],
    ['Far away', [['Distracted', 'Your mind is somewhere else.'], ['Detached', 'Watching yourself rather than being there.'], ['Guarded', 'You are holding it back on purpose.'], ['Foggy', 'Thoughts come slowly and blur.'], ['Going through it', 'Doing what is needed, and no more.']]],
  ]],
];

export const leanOf = name => LEANS.find(([n]) => n === name) || null;
export const familiesOf = lean => leanOf(lean)?.[3].map(([n]) => n) || [];
export const wordsOf = (lean, family) => leanOf(lean)?.[3].find(([n]) => n === family)?.[1] || [];
export const meaningOf = (lean, family, word) => wordsOf(lean, family).find(([w]) => w === word)?.[1] || '';
export const colorOf = lean => leanOf(lean)?.[1] || '#7A7A80';

/** `word` is the exact one picked; `near` means the family was close enough; `own` is a word of the person's own. */
export const blankClimb = id => ({ id, lean: '', family: '', word: '', near: false, own: '', heat: 0, why: '', need: '', done: false, at: 0, made: Date.now() });

/** The feeling a climb arrived at, or '' while it is still on the way. */
export const arrivedAt = c => c.own?.trim() || c.word || (c.near ? c.family : '');
/** The rungs taken, bottom first. */
export const trail = c => ['Okay', c.lean, c.family, arrivedAt(c) === c.family ? '' : arrivedAt(c)].filter(Boolean);
/** Stepping onto a rung: whatever was above it is let go. What the person wrote about it stays. */
export function step(c, rung, name) {
  if (c[rung] === name) return c;
  if (rung === 'lean') Object.assign(c, { family: '', word: '', near: false, own: '' });
  if (rung === 'family') Object.assign(c, { word: '', near: false, own: '' });
  c[rung] = name;
  return c;
}

/** The ones kept, newest first. */
export const liveClimbs = list => (list || []).filter(c => !c.gone && c.done).sort((a, b) => b.made - a.made);
/** One begun and not kept yet, the latest. */
export const draftClimb = list => (list || []).filter(c => !c.gone && !c.done && c.family).sort((a, b) => b.at - a.at)[0] || null;
/** How many different feelings have been named. */
export const namedWords = list => new Set(liveClimbs(list).map(c => arrivedAt(c).toLowerCase())).size;
