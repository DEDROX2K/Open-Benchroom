// Trait calibration: ten short statements (the TIPI) rated 1 to 7, two for each of the five traits. The questions, the
// scoring and the patterns are the user's (their "Trait calibration" page, 2026-12-24). A self-report, not a diagnosis.
// Each statement has its own colour and its own place on the body (`at`, in the 565×1790 drawing body.png).
export const TRAITS = {
  O: { name: 'Openness', desc: 'Curiosity, imagination, appetite for new ideas' },
  C: { name: 'Conscientiousness', desc: 'Structure, follow-through, self-discipline' },
  E: { name: 'Extraversion', desc: 'Energy from people, stimulation, being seen' },
  A: { name: 'Agreeableness', desc: 'Warmth, cooperation, concern for others' },
  N: { name: 'Emotional sensitivity', desc: 'How readily stress, worry and self-criticism take hold' },
};
export const ORDER = ['O', 'C', 'E', 'A', 'N'];
export const SCALE = ['Strongly disagree', 'Disagree', 'Slightly disagree', 'Neutral', 'Slightly agree', 'Agree', 'Strongly agree'];

// reverse: agreeing counts against the trait (8 minus the answer)
export const STATEMENTS = [
  { id: 1, trait: 'E', color: '#E03C34', at: [280, 27], text: 'I see myself as extraverted, enthusiastic, and energized by busy rooms.' },
  { id: 2, trait: 'A', color: '#F5A0CB', at: [522, 760], reverse: true, text: 'I see myself as critical, skeptical, and quick to challenge people.' },
  { id: 3, trait: 'C', color: '#2FD1B5', at: [280, 318], text: 'I see myself as dependable, self-disciplined, and methodical.' },
  { id: 4, trait: 'N', color: '#8B36D4', at: [280, 508], text: 'I see myself as anxious, easily rattled, or prone to spiraling inside my own head.' },
  { id: 5, trait: 'O', color: '#D9C916', at: [483, 432], text: 'I see myself as open to new experiences, unconventional ideas, and complexity.' },
  { id: 6, trait: 'E', color: '#E07B39', at: [80, 432], reverse: true, text: 'I see myself as reserved, quiet, and protective of my solitude.' },
  { id: 7, trait: 'A', color: '#E23FDC', at: [44, 760], text: 'I see myself as sympathetic, warm, and inclined to keep the peace.' },
  { id: 8, trait: 'C', color: '#3B7BD9', at: [281, 852], reverse: true, text: 'I see myself as disorganized, scattered, or prone to leaving things half-finished.' },
  { id: 9, trait: 'N', color: '#9DBF12', at: [176, 1285], reverse: true, text: 'I see myself as calm, emotionally steady, and hard to rattle.' },
  { id: 10, trait: 'O', color: '#3FC32E', at: [390, 1285], reverse: true, text: 'I see myself as conventional, practical, and not very creative.' },
];

export const emptyCalibration = () => ({ answers: {}, why: {}, faults: null, virtues: null, at: 0 });

/** Each trait's score: the mean of its answered statements, or null. */
export const scores = answers => Object.fromEntries(ORDER.map(t => {
  const got = STATEMENTS.filter(s => s.trait === t && answers[s.id]).map(s => (s.reverse ? 8 - answers[s.id] : answers[s.id]));
  return [t, got.length ? got.reduce((a, b) => a + b, 0) / got.length : null];
}));
export const band = v => (v == null ? 'Not answered' : v <= 3 ? 'Lower' : v >= 5 ? 'Higher' : 'Middle');
export const complete = answers => STATEMENTS.every(s => answers[s.id]);

// Pairs of traits that often pull against each other. Each ends with a question, not a verdict.
const PATTERNS = [
  { hi: 'O', lo: 'C', title: 'Many starts, fewer finishes', text: 'New ideas may pull you more than finishing them. Which unfinished thing would you most like to close?', fault: 'Unfinished projects' },
  { hi: 'NC', title: 'High standards, sharp alarm', text: 'Strong standards and sensitivity to threat can turn into waiting until everything feels safe. Where does “not ready yet” show up?', fault: 'Perfectionist pause' },
  { hi: 'AN', title: 'Yes now, resentment later', text: 'Going along keeps the peace, and it may cost you later. What have you agreed to that you would rather not have?', fault: 'Going along to keep peace' },
  { hi: 'C', lo: 'A', title: 'Efficient, sometimes blunt', text: 'Being right can land harder than you intend. Who would tell you honestly how you come across?', fault: 'Cold efficiency' },
  { hi: 'O', lo: 'E', title: 'A rich inner world, kept private', text: 'Ideas may stay in notebooks. Who is one person you could show one idea to this month?', fault: 'Private ideas' },
  { hi: 'E', lo: 'C', title: 'Momentum without a steering wheel', text: 'Energy moves easily to the next thing. If you had to choose one direction, what would it be?', fault: 'Scattered starts' },
  { hi: 'N', lo: 'C', title: 'Worry turning into avoidance', text: 'Avoiding a task can feel like relief, then it costs more. What is one thing you have been putting off?', fault: 'Avoiding what’s hard' },
  { hi: 'OC', title: 'Ideas that get built', text: 'You can turn ideas into structure. Which of your ideas deserves a real deadline?' },
];
const BALANCED = { title: 'A balanced profile', text: 'No strong pull between traits showed up. A useful question is where your profile shifts by context: work, home, or with friends.' };
const VIRTUE_RULES = [['O', '', 'Connecting ideas'], ['C', '', 'Steady follow-through'], ['', 'N', 'Calm under pressure'], ['E', '', 'Easy social energy'],
  ['', 'E', 'Deep focus'], ['A', '', 'Empathy'], ['', 'A', 'Independent judgement'], ['CO', '', 'High standards']];

export const FAULTS = ['Unfinished projects', 'Perfectionist pause', 'Going along to keep peace', 'Avoiding what’s hard', 'Scattered starts', 'Cold efficiency', 'Private ideas', 'Comfort on autopilot', 'Over-analysis'];
export const VIRTUES = ['Connecting ideas', 'Steady follow-through', 'Calm under pressure', 'Easy social energy', 'Deep focus', 'Empathy', 'Independent judgement', 'High standards', 'Fast ideation', 'Recovering quickly'];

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
