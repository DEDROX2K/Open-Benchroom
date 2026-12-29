// Light and shadow: one quality, two sides, each backed by a moment from the person's life. No good or bad traits, no
// score. Pure, no DOM: tested in test/compass.test.js.
//
// Saved as a list of { id, helped, cost, at }. The four starting pairs keep their names here and are saved only once
// something is written in them. A pair the person adds also holds { light, shadow, pos }; a removed one stays as
// { id, gone, at } so that an older copy elsewhere can't bring it back.

/**
 * The pairs that are always there, under their headings (user's list, 2026-12-28). `hint` is what to write about on the
 * shadow side, in the user's words; the first four have none. An id is what a moment is saved under: never change one.
 */
export const GROUPS = [
  { id: 'start', name: 'Start here', pairs: [
    ['persistence', 'Persistence', 'Stubbornness'],
    ['care', 'Care', 'People pleasing'],
    ['caution', 'Caution', 'Fear'],
    ['ambition', 'Ambition', 'Never enough'],
  ] },
  { id: 'status', name: 'Status, envy and superiority', pairs: [
    ['competitiveness', 'Competitiveness', 'Schadenfreude', 'The quiet hit of relief or satisfaction you felt when a friend, peer, or rival failed so you wouldn’t feel behind.'],
    ['taste', 'Taste / Standards', 'Disgust / Elitism', 'Treating people with less intelligence, money, or taste like NPCs—mentally dehumanizing them to feel superior.'],
    ['humility', 'Humility', 'Covert Narcissism', 'Acting modest or self-deprecating just to fish for validation, while secretly believing you’re smarter than everyone in the room.'],
    ['networking', 'Networking', 'Transactional / Using People', 'Keeping someone around purely for utility, status, or ego-stroking, and going cold the second they stop being useful.'],
  ] },
  { id: 'control', name: 'Control, deceit and cruelty', pairs: [
    ['persuasion', 'Persuasion', 'Gaslighting', 'Subtly rewriting history or bending facts in an argument so the other person doubts their own memory and you don’t have to admit fault.'],
    ['boundaries', 'Boundaries', 'Withholding as Punishment', 'Going cold, silent, or distant—not to protect your peace, but to make someone anxious and force them to chase your approval.'],
    ['honesty', 'Honesty', 'Sadism', 'Dropping a harsh truth not to help someone grow, but because a small part of you enjoyed watching them deflate.'],
    ['charm', 'Charm', 'Predatory Performance', 'Manufacturing a fake version of yourself to get liked, hired, or laid—and secretly losing respect for the people who fell for it.'],
    ['strength', 'Strength', 'Punching Down', 'Taking your stress or insecurity out on people who can’t or won’t fight back—family, partners, or people who love you more than you love them.'],
  ] },
  { id: 'decay', name: 'Cowardice and decay', pairs: [
    ['self-preservation', 'Self-preservation', 'Moral Cowardice', 'Staying quiet when you saw something wrong, or letting someone else take the fall just to protect your own comfort.'],
    ['efficiency', 'Efficiency', 'Parasitism', 'Cutting corners, letting someone else carry the heavy lifting, or taking credit for work you barely touched.'],
    ['rest', 'Rest / Pleasure', 'Gluttony / Numbing', 'Binging on cheap dopamine—scrolling, porn, junk, substances—just to sedate yourself and avoid looking at your life.'],
    ['vulnerability', 'Vulnerability', 'Weaponized Victimhood', 'Leaning into your own pain, trauma, or bad luck as a get-out-of-jail-free card to avoid accountability.'],
  ] },
  { id: 'intellect', name: 'Intellect and ego', pairs: [
    ['intelligence', 'Intelligence', 'Contempt', 'Moments you silently wrote someone off as “stupid” instead of listening, or used logic to win an argument you should have lost.'],
    ['self-awareness', 'Self-awareness', 'Self-obsession', 'Thinking that naming a flaw is the same as fixing it. Treating your own psychology like a project while ignoring the people around you.'],
    ['high-standards', 'High standards', 'Paralysis / Snobbery', 'Not shipping something because it wasn’t “good enough,” or judging others’ work harshly to avoid exposing your own.'],
    ['curiosity', 'Curiosity', 'Intellectualizing', 'Researching, theorizing, or optimizing a problem to avoid the simple, uncomfortable action required to solve it.'],
  ] },
  { id: 'autonomy', name: 'Autonomy and power', pairs: [
    ['independence', 'Independence', 'Isolation', 'Refusing help out of pride, or keeping people at arm’s length so you never owe anyone anything.'],
    ['directness', 'Directness', 'Cruelty', 'Using “I’m just being honest” as a shield to be harsh, impatient, or dismissive of someone’s feelings.'],
    ['detachment', 'Detachment', 'Numbness / Avoidance', 'Calling it “staying calm” or “being stoic” when you were actually just shutting down to avoid conflict or vulnerability.'],
    ['confidence', 'Confidence', 'Delusion / Hubris', 'Ignoring valid feedback because you assumed you saw the bigger picture better than everyone else.'],
  ] },
  { id: 'drive', name: 'Drive and execution', pairs: [
    ['vision', 'Vision', 'Distraction', 'Abandoning the boring, necessary 80% of a project because a shinier, more exciting idea showed up.'],
    ['adaptability', 'Adaptability', 'Dishonesty / Chameleon', 'Changing your tone, opinions, or personality to fit the room or get what you want, then feeling fake afterward.'],
    ['resourcefulness', 'Resourcefulness', 'Manipulation', 'Steering a conversation or a person toward an outcome you wanted while pretending it was their idea.'],
    ['discipline', 'Discipline', 'Self-punishment', 'Pushing yourself not out of love for the craft, but because you feel worthless when you’re resting.'],
  ] },
  { id: 'relationships', name: 'Relationships', pairs: [
    ['generosity', 'Generosity', 'Resentment', 'Doing things for people without being asked, then secretly keeping score and hating them when they don’t match your effort.'],
    ['loyalty', 'Loyalty', 'Enabling', 'Staying quiet when someone you care about is doing something destructive, just to keep the peace.'],
    ['tolerance', 'Tolerance', 'Cowardice', 'Letting a boundary get crossed and calling it “being chill” when you were actually just afraid of the confrontation.'],
  ] },
];
export const STARTERS = GROUPS.flatMap(g => g.pairs.map(([id, light, shadow, hint = '']) => ({ id, light, shadow, hint, group: g.id })));
/** `name` is the field that names a side, `moment` the field that holds what happened. */
export const SIDES = [
  { name: 'light', moment: 'helped', head: 'Light: where it helped', ask: n => `When did ${n} help you?` },
  { name: 'shadow', moment: 'cost', head: 'Shadow: where it cost', ask: n => `When did ${n} cost you something?` },
];

const said = t => !!String(t ?? '').trim();
export const isStarter = id => STARTERS.some(s => s.id === id);
export const blankPair = (id, pos) => ({ id, light: '', shadow: '', helped: '', cost: '', pos, at: 0 });
/** One the person added and then left with nothing in it at all. */
export const isEmpty = p => !isStarter(p.id) && !['light', 'shadow', 'helped', 'cost'].some(k => said(p[k]));

/** What the screen shows: the starting pairs, then the person's own in their order. */
export function livePairs(list) {
  const by = new Map((list || []).map(p => [p.id, p]));
  return [
    ...STARTERS.map(s => ({ helped: '', cost: '', at: 0, ...by.get(s.id), ...s })),
    ...(list || []).filter(p => !p.gone && !isStarter(p.id)).sort((a, b) => a.pos - b.pos),
  ];
}
export const hasMoment = list => livePairs(list).some(p => said(p.helped) || said(p.cost));
/** A place for a new pair right under `after`, or at the end. */
export function posAfter(list, after) {
  const own = livePairs(list).filter(p => !isStarter(p.id));
  const i = own.findIndex(p => p.id === after);
  if (i < 0 || i === own.length - 1) return (own.at(-1)?.pos || 0) + 1;
  return (own[i].pos + own[i + 1].pos) / 2;
}

/** A moment as plain words, for the few lines shown on its side of the pair. */
export const preview = md => String(md ?? '')
  .replace(/<!--[\s\S]*?-->|<[^>]+>/g, ' ')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s*(#{1,6}|>|[-*+]( \[[ xX]\])?|\d+\.)\s+/gm, '')
  .replace(/[*_~`]+/g, '')
  .replace(/\\(.)/g, '$1')
  .replace(/\s+/g, ' ')
  .trim();
