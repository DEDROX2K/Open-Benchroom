// Comparison Trace: the traits, the made-up people to stand beside, and the sums. Pure, no DOM: tested in
// test/compare.test.js. The names come from published frameworks (the Big Five and its facets, HEXACO, the VIA character
// strengths, emotional intelligence and executive function lists, Schwartz's basic values, attachment, the dark
// tetrad); every line of description is our own. No clinical conditions: nothing here is a diagnosis or a test.
// Data: data.compare = { mine: { trait: { v, at } }, people: [{ id, name, about, scores, at, made, gone }], pick, at }.
// A rating is 1 to 10; 0 is not rated.

// one trait a line: id | name | what it means
const list = text => text.trim().split('\n').map(line => { const [id, name, says] = line.split('|').map(s => s.trim()); return { id, name, says }; });
const group = (id, name, source, text, more = {}) => ({ id, name, source, traits: list(text), ...more });

export const GROUPS = [
  group('open', 'Openness', 'Big Five', `
    imagination | Imagination | Spends time in ideas, scenes and what-ifs.
    artistic | Artistic interest | Is drawn to art, music and well-made things.
    emotionality | Emotional depth | Notices feelings and lets them matter.
    adventurousness | Adventurousness | Picks the new thing over the usual one.
    intellect | Intellectual curiosity | Enjoys hard questions for their own sake.
    openminded | Open-mindedness | Is willing to question what was taught.
    unconventional | Unconventionality | Is at ease being the odd one out.`),
  group('consc', 'Conscientiousness', 'Big Five', `
    competence | Self-efficacy | Trusts themself to get it done.
    orderliness | Orderliness | Keeps things in their places.
    dutifulness | Dutifulness | Does what was promised.
    striving | Achievement drive | Works for more than the minimum.
    discipline | Self-discipline | Carries on when it gets dull.
    cautious | Deliberation | Thinks before acting.
    diligence | Diligence | Puts real effort in, unwatched too.`),
  group('extra', 'Extraversion', 'Big Five and HEXACO', `
    friendliness | Friendliness | Warms to people quickly.
    sociability | Sociability | Wants company and seeks it.
    assertiveness | Assertiveness | Speaks up and takes the lead.
    activity | Energy level | Keeps a fast pace.
    excitement | Excitement seeking | Looks for thrill and noise.
    cheerfulness | Cheerfulness | Is often glad, and shows it.
    boldness | Social boldness | Walks up to strangers, speaks to a room.
    selfesteem | Social self-esteem | Feels worth being around.`),
  group('agree', 'Agreeableness', 'Big Five and HEXACO', `
    trust | Trust | Assumes people mean well.
    altruism | Altruism | Helps without keeping count.
    cooperation | Cooperation | Looks for the way that works for both.
    sympathy | Sympathy | Is moved by what others go through.
    gentleness | Gentleness | Judges people mildly.
    flexibility | Flexibility | Can give way without sulking.
    patience | Patience | Stays calm while things are slow.`),
  group('nerve', 'Emotions under load', 'Big Five and HEXACO', `
    anxiety | Anxiety | Worries about what could go wrong.
    anger | Anger | Heats up quickly.
    low | Discouragement | Sinks easily after a setback.
    selfconscious | Self-consciousness | Feels watched and judged.
    impulsive | Impulsiveness | Acts on the urge.
    stress | Stress sensitivity | Gets overwhelmed under pressure.
    fearful | Fearfulness | Steers clear of physical risk.
    dependence | Need for support | Wants someone close by when it is hard.`, { hard: true }),
  group('honest', 'Honesty and humility', 'HEXACO', `
    sincerity | Sincerity | Does not flatter to get something.
    fairness | Fairness | Will not cheat, even when it would pay.
    greedless | Freedom from greed | Does not need luxury or status.
    modesty | Modesty | Does not put themself above others.
    integrity | Integrity | Acts the same seen or unseen.
    accountability | Accountability | Owns the mistake without being made to.`),
  group('wisdom', 'Strengths: wisdom and courage', 'VIA character strengths', `
    creativity | Creativity | Finds new ways to do things.
    curiosity | Curiosity | Asks, pokes, finds out.
    judgement | Judgement | Weighs the evidence, including against their own view.
    learning | Love of learning | Keeps adding to what they know.
    perspective | Perspective | Sees the bigger picture and gives good counsel.
    bravery | Bravery | Does the right thing while afraid.
    perseverance | Perseverance | Finishes what they start.
    honesty | Honesty | Says what is true and lives by it.
    zest | Zest | Throws themself into life.`),
  group('heart', 'Strengths: people and fairness', 'VIA character strengths', `
    love | Love | Gives and receives closeness.
    kindness | Kindness | Does good turns.
    socialiq | Social intelligence | Reads what people want and feel.
    teamwork | Teamwork | Pulls their weight for the group.
    justice | Even-handedness | Gives everyone a fair hearing.
    leadership | Leadership | Gets a group moving and keeps it together.`),
  group('temper', 'Strengths: balance and meaning', 'VIA character strengths', `
    forgiveness | Forgiveness | Lets people try again.
    humility | Humility | Lets the work speak.
    prudence | Prudence | Does not take foolish risks.
    selfreg | Self-regulation | Keeps appetites and feelings in hand.
    beauty | Appreciation of beauty | Stops to notice what is fine.
    gratitude | Gratitude | Notices what was given and says thanks.
    hope | Hope | Expects good and works toward it.
    humour | Humour | Sees the funny side and shares it.
    spirituality | Sense of meaning | Has a purpose larger than themself.`),
  group('eq', 'Emotional intelligence', 'Emotional intelligence competencies', `
    selfaware | Emotional self-awareness | Knows what they are feeling, and why.
    composure | Emotional self-control | Stays steady when provoked.
    adaptability | Adaptability | Adjusts when the plan changes.
    outlook | Positive outlook | Sees what can still be done.
    empathy | Empathy | Feels the other side of it.
    orgaware | Reading the room | Sees who decides and how things really work.
    influence | Influence | Brings people round without forcing.
    coaching | Coaching others | Helps someone else get better.
    conflict | Conflict handling | Faces a quarrel and settles it.
    inspiring | Inspiring others | Makes people want to join in.`),
  group('mind', 'How the mind works', 'Executive function', `
    memory | Working memory | Holds several things in mind at once.
    planning | Planning | Breaks a goal into steps in order.
    starting | Getting started | Begins without a long run-up.
    focus | Focus | Stays on one thing.
    switching | Mental flexibility | Changes approach when stuck.
    time | Time sense | Judges how long things take.
    metacognition | Self-monitoring | Watches how they think and corrects it.
    inhibition | Restraint | Stops before the wrong move.
    organising | Organisation | Can find what they need.
    deciding | Decisiveness | Chooses and moves on.`),
  group('drive', 'Drive and mindset', 'Motivation research', `
    grit | Grit | Sticks with a long aim for years.
    growth | Growth mindset | Believes ability can be grown.
    control | Inner locus of control | Believes their actions change what happens.
    intrinsic | Inner motivation | Does it because it is worth doing.
    delay | Delayed gratification | Waits for the bigger thing.
    proactive | Proactivity | Acts before being asked.
    ambition | Ambition | Wants to go far.
    resilience | Resilience | Gets back up.
    optimism | Optimism | Expects it to work out.
    selfcomp | Self-compassion | Is decent to themself after failing.
    autonomy | Autonomy | Runs their own life.
    courageask | Asking for help | Says when they are stuck.`),
  group('values', 'What matters to them', 'Schwartz basic values', `
    v_direction | Self-direction | Thinking and choosing for themself.
    v_stimulation | Stimulation | Excitement, novelty, challenge.
    v_pleasure | Pleasure | Enjoying the senses and the day.
    v_achievement | Achievement | Being seen to do well.
    v_power | Power | Rank, money and say over others.
    v_security | Security | Safety and things staying stable.
    v_conformity | Conformity | Not upsetting others or breaking rules.
    v_tradition | Tradition | Keeping the customs they came from.
    v_benevolence | Benevolence | Caring for their own people.
    v_universal | Universalism | Fairness for all people and for nature.`, { matters: true }),
  group('relate', 'With other people', 'Attachment and communication', `
    secure | Secure attachment | At ease both close and apart.
    directness | Direct communication | Says what they need in plain words.
    listening | Listening | Hears it out before answering.
    boundaries | Boundaries | Can say no and keep it.
    reliability | Reliability | Can be counted on.
    vulnerability | Openness about themself | Lets people see the unpolished part.
    repair | Repair | Comes back to mend it after a fight.
    generosity | Generosity | Gives time and credit freely.`),
  group('shadow', 'Shadow side', 'Dark tetrad and habits that get in the way', `
    narcissism | Self-importance | Needs to be admired.
    machiavelli | Scheming | Uses people as moves in a plan.
    callous | Callousness | Is unbothered by harm to others.
    sadism | Cruel enjoyment | Gets a kick out of others squirming.
    envy | Envy | Is stung by what others have.
    pleasing | People-pleasing | Says yes to stay liked.
    perfectionism | Perfectionism | Nothing is ever good enough.
    procrastination | Procrastination | Puts it off though it costs.
    rumination | Rumination | Chews the same thought over and over.
    defensive | Defensiveness | Hears feedback as an attack.
    sabotage | Self-sabotage | Gets in their own way.
    impostor | Impostor feeling | Expects to be found out.
    failfear | Fear of failure | Would rather not try than miss.
    approval | Need for approval | Checks what others think first.
    anxattach | Fear of being left | Needs reassurance that people will stay.
    avoidattach | Keeping distance | Pulls away when someone gets close.
    rigidity | Rigidity | Holds on to one way of doing it.`, { hard: true }),
];
export const TRAITS = GROUPS.flatMap(g => g.traits.map(t => ({ ...t, group: g.id, hard: !!g.hard })));

/** "a7 b3" → { a: 7, b: 3 } */
const rated = text => Object.fromEntries(text.trim().split(/\s+/).map(x => { const m = /^([a-z_]+)(\d+)$/.exec(x); return [m[1], Number(m[2])]; }));
const preset = (id, name, about, text) => ({ id: `preset.${id}`, name, about, preset: true, scores: rated(text) });
/** Made-up characters, not real people. Each is rated only on what makes it what it is. */
export const PRESETS = [
  preset('builder', 'The Builder', 'Ships things. Quiet about it.', 'discipline9 diligence9 perseverance9 planning8 starting9 focus8 grit9 striving8 competence8 proactive9 delay8 deciding7 creativity7 ambition7 sociability4 excitement3 procrastination2 perfectionism5 v_achievement7 v_direction8 reliability8'),
  preset('connector', 'The Connector', 'Knows everyone and remembers their news.', 'friendliness9 sociability9 boldness8 socialiq9 empathy8 listening8 kindness8 trust7 cheerfulness8 orgaware8 influence7 generosity9 teamwork8 love8 humour7 focus4 v_benevolence9 pleasing6'),
  preset('stoic', 'The Steady One', 'Hard to rattle.', 'composure9 patience9 resilience9 selfreg9 perspective8 prudence8 anxiety2 anger2 stress2 impulsive2 rumination2 defensive3 selfaware7 accountability8 cheerfulness5 vulnerability3 courageask3 v_security6'),
  preset('explorer', 'The Explorer', 'Has to see what is over there.', 'curiosity10 adventurousness9 openminded9 learning9 intellect8 imagination8 switching8 adaptability9 zest9 bravery8 excitement8 unconventional8 orderliness3 cautious3 time4 rigidity2 v_stimulation9 v_direction9 v_security2'),
  preset('captain', 'The Captain', 'Takes the lead and takes the blame.', 'leadership9 assertiveness9 deciding9 bravery8 accountability9 inspiring8 conflict8 directness9 coaching8 influence8 boldness8 fairness7 justice8 competence8 patience5 gentleness4 humility5 v_power6 v_achievement8'),
  preset('friend', 'The Good Friend', 'The one you call at midnight.', 'listening9 empathy9 reliability9 kindness9 love9 secure8 forgiveness8 gentleness8 sincerity9 honesty8 boundaries7 repair9 patience8 gratitude8 envy2 narcissism2 v_benevolence9'),
  preset('climber', 'The Climber', 'Wants to get to the top, and might.', 'ambition10 striving9 v_power9 v_achievement9 influence8 assertiveness8 activity9 competence8 narcissism7 machiavelli7 approval6 envy6 humility3 modesty2 greedless2 listening4 patience3 starting9'),
];

export const emptyCompare = () => ({ mine: {}, people: [], pick: '', at: 0 });
/** Two copies (this computer and Drive): the newer rating of each trait, and the newer copy of each person. */
export function mergeCompare(a, b) {
  const x = { ...emptyCompare(), ...a }, y = { ...emptyCompare(), ...b };
  const mine = { ...x.mine };
  for (const [id, r] of Object.entries(y.mine)) if (!mine[id] || r.at > mine[id].at) mine[id] = r;
  const people = new Map(x.people.map(p => [p.id, p]));
  for (const p of y.people) if (!people.has(p.id) || p.at > people.get(p.id).at) people.set(p.id, p);
  const newer = y.at > x.at ? y : x;
  return { mine, people: [...people.values()], pick: newer.pick, at: newer.at };
}

export const everyone = c => [...PRESETS, ...(c?.people || []).filter(p => !p.gone).sort((a, b) => a.made - b.made)];
/** The one stood beside: the one picked, or the first made-up one. */
export const picked = c => everyone(c).find(p => p.id === c?.pick) || PRESETS[0];
export const newPerson = (name, about = '', scores = {}) => ({ id: `p${Math.random().toString(36).slice(2, 9)}`, name, about, scores: { ...scores }, at: Date.now(), made: Date.now() });
export const myScores = c => Object.fromEntries(Object.entries(c?.mine || {}).filter(([, r]) => r.v).map(([id, r]) => [id, r.v]));

export const NEAR = 1; // this far apart or less is "about the same"
/**
 * Where two sets of ratings differ, over the traits rated on both. `theyMore` and `youMore` are widest first; the hard
 * traits (the shadow side, emotions under load) are kept apart, since more of those is not a thing to go after.
 */
export function differences(mine, theirs) {
  const rows = TRAITS.filter(t => mine[t.id] && theirs[t.id]).map(t => ({ ...t, you: mine[t.id], them: theirs[t.id], by: theirs[t.id] - mine[t.id] }));
  const sides = list => ({
    theyMore: list.filter(r => r.by > NEAR).sort((a, b) => b.by - a.by),
    youMore: list.filter(r => r.by < -NEAR).sort((a, b) => a.by - b.by),
    same: list.filter(r => Math.abs(r.by) <= NEAR),
  });
  return { count: rows.length, ...sides(rows.filter(r => !r.hard)), hard: sides(rows.filter(r => r.hard)) };
}

/**
 * A group's average on each side, over the traits rated on both, so the two are like for like. Until there is one such
 * trait, each side shows the average of what it has.
 */
export function groupAverage(g, mine, theirs) {
  const both = g.traits.filter(t => mine[t.id] && theirs[t.id]);
  const mean = from => {
    const of = both.length ? both : g.traits.filter(t => from[t.id]);
    return of.length ? of.reduce((n, t) => n + from[t.id], 0) / of.length : 0;
  };
  return { count: both.length, you: mean(mine), them: mean(theirs) };
}
