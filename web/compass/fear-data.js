// Fears (user's pictures, 2026-12-25): what a fear is made of, and what shows when. Pure, no DOM: tested in
// test/compass.test.js. A removed fear stays as { id, gone, at } so an older copy elsewhere can't bring it back.
export const TYPES = ['Specific Phobia', 'Panic', 'Trauma Response', 'Unclear'];
export const BODY = ['Chest Tightness', 'Dizziness', 'Racing Heart', 'Brain And Body Freeze', 'Tunnel Vision', 'Stomach Drop', '-None-'];
export const HEAT = ['#BEEF3F', '#FFEF17', '#FFAD2E', '#FF6A00', '#FF2200']; // 1 to 5
export const CHAIN = ['If that worst-case scenario actually happened, what would that mean?', 'And beneath that?', 'And then what?'];

export const blankFear = id => ({ id, title: '', where: '', story: '', types: [], heat: 0, body: [], after: '', weaker: [''], stronger: [''], chain: ['', '', ''], done: false, at: 0, made: Date.now() });

/** The registered ones, oldest first. */
export const liveFears = list => (list || []).filter(f => !f.gone && f.done).sort((a, b) => a.made - b.made);
/** One that was begun and not registered yet, the latest. */
export const draftFear = list => (list || []).filter(f => !f.gone && !f.done && f.title?.trim()).sort((a, b) => b.at - a.at)[0] || null;

const said = text => !!text?.trim();
/** What each part of a record has earned: a title brings the kinds, a description the heat, heat the body question. */
export const reached = f => ({
  kinds: said(f.title),
  heat: said(f.title) && said(f.story),
  body: said(f.title) && said(f.story) && f.heat > 0,
  more: said(f.title) && f.heat > 0 && f.types.length > 0 && f.body.length > 0,
  deeper: said(f.after) || f.weaker.some(said) || f.stronger.some(said),
});

/** Picking a body sign. "-None-" stands alone. */
export const pickBody = (body, name) => (body.includes(name) ? body.filter(x => x !== name) : name === '-None-' ? [name] : [...body.filter(x => x !== '-None-'), name]);
