// Trait calibration: sixty statements rated 1 to 7, two for each of thirty facets, six facets to a trait. The questions,
// facets, scoring, patterns and suggestions are the user's (their "Trait calibration" page, 2026-12-25). A self-report,
// not a diagnosis.
export const TRAITS = {
  O: { name: 'Openness', desc: 'Curiosity, imagination, appetite for new ideas', color: '#E07B39',
    hi: 'What idea have you been circling without actually starting?', lo: 'What unfamiliar idea have you dismissed too quickly this month?' },
  C: { name: 'Conscientiousness', desc: 'Structure, follow-through, self-discipline', color: '#3B7BD9',
    hi: 'Where does your structure stop helping and start being control?', lo: 'What is the smallest system that would remove your worst daily friction?' },
  E: { name: 'Extraversion', desc: 'Energy from people, stimulation, being seen', color: '#E03C34',
    hi: 'Who do you perform for, even when nobody is asking you to?', lo: 'What would you say out loud if you let yourself be louder for a day?' },
  A: { name: 'Agreeableness', desc: 'Warmth, cooperation, concern for others', color: '#E23FDC',
    hi: 'What have you agreed to lately that you actually resent?', lo: 'Who would you let closer if you dropped your guard by one notch?' },
  N: { name: 'Emotional sensitivity', desc: 'How readily stress, worry and self-criticism take hold', color: '#8B36D4',
    hi: 'What is the worry actually trying to protect you from?', lo: 'What would you let yourself feel more of, if it felt safe to?' },
};
export const ORDER = ['O', 'C', 'E', 'A', 'N'];
export const SCALE = ['Strongly disagree', 'Disagree', 'Slightly disagree', 'Neutral', 'Slightly agree', 'Agree', 'Strongly agree'];

// The six facets of each trait: name, a statement toward its high end, one toward its low end (scored in reverse), and
// one small thing to try to move it the way people usually want to (GROW).
const FACET_ROWS = {
  O: [
    ['Imagination',
      'I spend a lot of time lost in my own imagination.',
      'I rarely daydream or picture things that aren’t right in front of me.',
      'Spend 10 minutes freewriting or sketching with no goal, just to see where your mind goes.'],
    ['Artistic interests',
      'I’m moved by art, music, or writing in a way that stays with me.',
      'Art and music don’t really do much for me.',
      'Take in one piece of art, music, or writing this week purely because it moves you.'],
    ['Emotionality',
      'I pay close attention to my own feelings and what’s underneath them.',
      'I don’t spend much time examining my own emotions.',
      'Before you react, name the specific feeling underneath it — not just “bad,” but which kind.'],
    ['Adventurousness',
      'I like trying things I’ve never done before, even if they might not work out.',
      'I’d rather stick with what’s familiar than risk a new way of doing things.',
      'Order the dish you’ve never tried, or take the route you’ve never taken.'],
    ['Intellect',
      'I enjoy turning an abstract idea over in my head just for its own sake.',
      'Abstract or theoretical discussions bore me pretty quickly.',
      'Pick one idea you half-understand and read a real explanation of it, start to finish.'],
    ['Openness to values',
      'I question traditions and rules rather than accepting them because they’re traditional.',
      'I think the old ways of doing things are usually the right ones.',
      'Ask someone who disagrees with you why, and actually listen for the whole answer.'],
  ],
  C: [
    ['Self-efficacy',
      'I generally feel capable of handling whatever comes up.',
      'I often doubt my ability to get things done well.',
      'Finish one small task today, start to end, with no corners cut.'],
    ['Orderliness',
      'I keep my things and my schedule organized.',
      'My space and my plans tend to be a mess.',
      'Give five things in your space a fixed home, today.'],
    ['Dutifulness',
      'I take my obligations to others seriously, even the small ones.',
      'I don’t feel that bound by rules or promises I’ve made.',
      'Do the one thing you said you’d do that you’ve been quietly letting slide.'],
    ['Achievement-striving',
      'I set high goals for myself and push hard to reach them.',
      'I’m content to do just enough to get by.',
      'Set one goal with a number and a date attached to it, not just a direction.'],
    ['Self-discipline',
      'I follow through on something I’ve started, even once it stops being fun.',
      'I lose steam on projects before I finish them.',
      'Pick the task you’re avoiding and do ten minutes of it — no more required.'],
    ['Cautiousness',
      'I think a decision through carefully before I act on it.',
      'I tend to act on impulse without weighing it first.',
      'Before your next decision, write down one way it could go wrong.'],
  ],
  E: [
    ['Friendliness',
      'I warm up to new people quickly.',
      'It takes me a long time to feel close to someone new.',
      'Say one genuine, specific thing to a stranger or acquaintance today.'],
    ['Gregariousness',
      'I like being around a lot of people.',
      'I’d rather spend time with one or two people than a crowd.',
      'Say yes to one group thing you’d normally skip.'],
    ['Assertiveness',
      'I speak up and take the lead when a group needs direction.',
      'I hold back and let others take charge.',
      'In your next conversation, state one preference plainly instead of deferring.'],
    ['Activity level',
      'I keep myself busy and on the move most of the day.',
      'I move through my day at an unhurried, low-key pace.',
      'Trade ten minutes of sitting for ten minutes of moving, today.'],
    ['Excitement-seeking',
      'I look for situations that give me a rush.',
      'I avoid anything too loud, risky, or overstimulating.',
      'Do one small thing that gives you a jolt — new food, new music, a faster pace.'],
    ['Cheerfulness',
      'I feel genuinely good and upbeat on most days.',
      'I don’t feel much real joy or excitement, even when things go well.',
      'Notice and say one good thing out loud before the day ends.'],
  ],
  A: [
    ['Trust',
      'I assume people mean well unless they prove otherwise.',
      'I assume people have an angle unless they prove otherwise.',
      'Give someone the benefit of the doubt once this week, out loud.'],
    ['Straightforwardness',
      'I say what I mean, even when a little spin would serve me better.',
      'I’ll shade the truth or flatter someone if it gets me what I want.',
      'Say the plain version of something instead of the polished one, once.'],
    ['Altruism',
      'I go out of my way to help someone, even at a real cost to myself.',
      'Other people’s problems aren’t really my responsibility.',
      'Do one small, unasked-for favor for someone today.'],
    ['Cooperation',
      'I’ll back down in an argument rather than let it turn into a fight.',
      'I push back hard the moment someone disagrees with me.',
      'Let one disagreement go without needing the last word.'],
    ['Modesty',
      'I don’t like drawing attention to my own achievements.',
      'I think I’m pretty great, and I don’t mind saying so.',
      'Let someone else take credit for something today, even partly yours.'],
    ['Sympathy',
      'I feel for people who are struggling, even strangers.',
      'I think people need to take responsibility instead of being coddled.',
      'Ask someone how they’re actually doing, and wait for the real answer.'],
  ],
  N: [
    ['Anxiety',
      'I worry about things that probably won’t happen.',
      'I rarely worry about things before they happen.',
      'When a worry spikes, write down what’s actually likely, not just what’s vivid.'],
    ['Anger',
      'I get irritated more easily than most people seem to.',
      'It takes a lot to actually make me angry.',
      'Notice the first flash of irritation and let ten seconds pass before you respond.'],
    ['Low mood',
      'I feel discouraged or down on myself more often than I’d like.',
      'I rarely feel low about myself or my life.',
      'Name one small thing you did today that went fine — out loud or on paper.'],
    ['Self-consciousness',
      'I feel exposed or judged in situations where people are watching me.',
      'I don’t feel self-conscious in front of other people.',
      'Before an exposed moment, remind yourself most people are watching themselves, not you.'],
    ['Immoderation',
      'I have a hard time resisting things I know aren’t good for me.',
      'I don’t have much trouble turning down a temptation.',
      'Put one small barrier between you and the thing you overdo — time, distance, a delay.'],
    ['Vulnerability to stress',
      'I fall apart a little under real pressure.',
      'I stay steady even when things get genuinely stressful.',
      'Build a five-minute recovery habit into a stressful day, not after it.'],
  ],
};
export const GROW = { O: 'up', C: 'up', E: 'up', A: 'up', N: 'down' };
export const FILES = { O: ['Loop Map', 'Permission Slips'], C: ['Energy Ledger', 'Worst-Case Ladder'], E: ['Role Wheel', 'Rehearsal Room'],
  A: ['Unsaid Board', 'Rehearsal Room'], N: ['Worst-Case Ladder', 'Control Grid', 'Body Map'] };

// The six places on the body (in the 704×1995 drawing body.png) and their colours: one for each facet of the stop you are on.
export const PLACES = [[351, 225], [622, 500], [74, 500], [375, 660], [351, 1045], [220, 1470]];
const HUES = ['#E03C34', '#D9C916', '#3B7BD9', '#2FD1B5', '#8B36D4', '#E23FDC'];
export const PER_TRAIT = 12; // one stop: a trait's twelve statements
export const FACETS = ORDER.flatMap(trait => FACET_ROWS[trait].map(([name, , , tip], i) => ({ key: trait + (i + 1), trait, name, tip })));
// ids start at 101: 1 to 10 were the short questionnaire this replaced, and its answers are left alone
export const STATEMENTS = ORDER.flatMap((trait, t) => FACET_ROWS[trait].flatMap(([, high, low], i) => [high, low].map((text, k) => (
  { id: 101 + t * PER_TRAIT + i * 2 + k, trait, facet: trait + (i + 1), reverse: k === 1, color: HUES[i], text }))));

/** `before`: the scores of the last finished run, to compare the next one against. */
export const emptyCalibration = (before = null) => ({ answers: {}, why: {}, faults: null, virtues: null, before, at: before ? Date.now() : 0 });

const mean = (answers, mine) => {
  const got = mine.filter(s => answers[s.id]).map(s => (s.reverse ? 8 - answers[s.id] : answers[s.id]));
  return got.length ? got.reduce((a, b) => a + b, 0) / got.length : null;
};
/** Each trait's score: the mean of its answered statements, or null. */
export const scores = answers => Object.fromEntries(ORDER.map(t => [t, mean(answers, STATEMENTS.filter(s => s.trait === t))]));
export const facetScore = (answers, key) => mean(answers, STATEMENTS.filter(s => s.facet === key));
export const band = v => (v == null ? 'Not answered' : v <= 3 ? 'Lower' : v >= 5 ? 'Higher' : 'Middle');
export const complete = answers => STATEMENTS.every(s => answers[s.id]);
/** A run has been finished at least once; taking it again doesn't undo that. */
export const calibrated = c => !!c && (!!c.before || complete(c.answers || {}));

// Pairs of traits that often pull against each other. Each ends with a question, not a verdict.
const PATTERNS = [
  { hi: 'O', lo: 'C', title: 'Many starts, fewer finishes', files: ['Loop Map', 'Permission Slips'], text: 'New ideas may pull you more than finishing them. Which unfinished thing would you most like to close?', fault: 'Unfinished projects' },
  { hi: 'NC', title: 'High standards, sharp alarm', files: ['Worst-Case Ladder', 'Permission Slips'], text: 'Strong standards and sensitivity to threat can turn into waiting until everything feels safe. Where does “not ready yet” show up?', fault: 'Perfectionist pause' },
  { hi: 'AN', title: 'Yes now, resentment later', files: ['Unsaid Board', 'Control Grid'], text: 'Going along keeps the peace, and it may cost you later. What have you agreed to that you would rather not have?', fault: 'Going along to keep peace' },
  { hi: 'C', lo: 'A', title: 'Efficient, sometimes blunt', files: ['Rehearsal Room'], text: 'Being right can land harder than you intend. Who would tell you honestly how you come across?', fault: 'Cold efficiency' },
  { hi: 'O', lo: 'E', title: 'A rich inner world, kept private', files: ['Unsaid Board', 'Rehearsal Room'], text: 'Ideas may stay in notebooks. Who is one person you could show one idea to this month?', fault: 'Private ideas' },
  { hi: 'E', lo: 'C', title: 'Momentum without a steering wheel', files: ['Role Wheel', 'Energy Ledger'], text: 'Energy moves easily to the next thing. If you had to choose one direction, what would it be?', fault: 'Scattered starts' },
  { hi: 'N', lo: 'C', title: 'Worry turning into avoidance', files: ['Control Grid', 'Worst-Case Ladder'], text: 'Avoiding a task can feel like relief, then it costs more. What is one thing you have been putting off?', fault: 'Avoiding what’s hard' },
  { hi: 'OC', title: 'Ideas that get built', text: 'You can turn ideas into structure. Which of your ideas deserves a real deadline?', files: ['Life Timeline'] },
];
const BALANCED = { title: 'A balanced profile', text: 'No strong pull between traits showed up. A useful question is where your profile shifts by context: work, home, or with friends.' };
const VIRTUE_RULES = [['O', '', 'Connecting ideas'], ['C', '', 'Steady follow-through'], ['', 'N', 'Calm under pressure'], ['E', '', 'Easy social energy'],
  ['', 'E', 'Deep focus'], ['A', '', 'Empathy'], ['', 'A', 'Independent judgement'], ['CO', '', 'High standards']];

export const FAULTS = ['Unfinished projects', 'Perfectionist pause', 'Going along to keep peace', 'Avoiding what’s hard', 'Scattered starts', 'Cold efficiency', 'Private ideas', 'Comfort on autopilot', 'Over-analysis'];
export const VIRTUES = ['Connecting ideas', 'Steady follow-through', 'Calm under pressure', 'Easy social energy', 'Deep focus', 'Empathy', 'Independent judgement', 'High standards', 'Fast ideation', 'Recovering quickly'];

/** Up to three questions, from the traits that sit furthest from the middle. */
export function questions(answers) {
  const s = scores(answers);
  const got = ORDER.filter(t => s[t] != null && (s[t] >= 5 || s[t] <= 3)).sort((a, b) => Math.abs(s[b] - 4) - Math.abs(s[a] - 4)).map(t => TRAITS[t][s[t] >= 5 ? 'hi' : 'lo']);
  return got.length ? got.slice(0, 3) : ['Where in your week do you feel most like yourself, and where least?'];
}

/** What the scores point at: up to three patterns, and up to three faults and virtues to start from. */
export function reading(answers) {
  const s = scores(answers);
  const fits = (hi = '', lo = '') => [...hi].every(t => s[t] >= 5) && [...lo].every(t => s[t] != null && s[t] <= 3);
  const found = PATTERNS.filter(p => fits(p.hi, p.lo));
  return {
    scores: s,
    patterns: found.length ? found.slice(0, 3) : [BALANCED],
    faults: found.map(p => p.fault).filter(Boolean).slice(0, 3),
    virtues: VIRTUE_RULES.filter(([hi, lo]) => fits(hi, lo)).map(r => r[2]).slice(0, 3),
  };
}

// What someone can do to move a trait, for the levels they choose on their map. Small, ordinary things, in order: the
// further the wanted level is from today's, the more of them are shown. A place to start, not a prescription.
export const STEPS = {
  O: {
    up: ['Once a week, do one ordinary thing a new way: another route, another food, another kind of book.', 'Ask one person how they see something you feel sure about, and only listen.', 'Give an idea that sounds strange to you an hour before you judge it.'],
    down: ['Pick one idea you already have and do nothing new until it is finished.', 'Write the plain version first. Decorate only if it is still needed.', 'Keep one routine exactly the same for two weeks.'],
  },
  C: {
    up: ['Each evening, write down the one thing tomorrow is for. Do it first.', 'Make it small: ten minutes at the same time every day beats a long day now and then.', 'Tell someone what you will finish by Friday, and show them.'],
    down: ['Leave one low-stakes thing at good enough and notice what happens.', 'Keep one evening a week with no plan in it.', 'Before redoing something, ask who would notice.'],
  },
  E: {
    up: ['Start one short conversation a day that you don’t need to have.', 'Say your view early in a meeting, before it feels ready.', 'Put one regular thing with people in the week, and go even when unsure.'],
    down: ['Book an hour alone this week and keep it like any appointment.', 'Let someone else speak first, and count to three before answering.', 'Do one thing you enjoy without telling anyone about it.'],
  },
  A: {
    up: ['Before answering, say back what you heard the other person mean.', 'Do one helpful thing a day that nobody asked for.', 'When you disagree, name one thing they have right first.'],
    down: ['Once this week, say no without giving a long reason.', 'Ask for what you want in one sentence.', 'Before agreeing, say you will answer tomorrow.'],
  },
  N: {
    up: ['Notice one thing that bothers you each day and write it down as it is.', 'Before shrugging something off, ask what it might be telling you.', 'Ask someone close what they see you brush past.'],
    down: ['When a worry loops, write it once, with the next small step under it.', 'Move your body before you decide anything you feel strongly about.', 'Protect your sleep for a week and watch what the same worries weigh.'],
  },
};
/** What to show for a wanted level (0.5 to 7) against today's. Toward the usual direction, it is the facets furthest
 *  behind with their suggestions; the other way, the trait's own small steps. */
export function steps(trait, now, want, answers = {}) {
  const gap = want - now;
  if (Math.abs(gap) < 0.5) return ['This is about where you are now. Keep doing what you do.'];
  const way = gap > 0 ? 'up' : 'down', many = Math.abs(gap) <= 1 ? 1 : Math.abs(gap) <= 2.5 ? 2 : 3;
  const behind = way === GROW[trait] ? FACETS.filter(f => f.trait === trait).map(f => ({ ...f, v: facetScore(answers, f.key) })).filter(f => f.v != null) : [];
  if (!behind.length) return STEPS[trait][way].slice(0, many);
  behind.sort((a, b) => (way === 'up' ? a.v - b.v : b.v - a.v));
  return behind.slice(0, many).map(f => `${f.name}: ${f.tip}`);
}
