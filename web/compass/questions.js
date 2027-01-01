// Every question Blindspot asks, in our own words. Ids are stable: saved cycles refer to them.
export const STAGES = ['past', 'present', 'future'];
export const STAGE_NAMES = { past: 'Past', present: 'Present', future: 'Future' };
export const STAGE_LINES = {
  past: 'What happened, and what you make of it now.',
  present: 'What you do today, the bad and the good.',
  future: 'Where you want to go, and where you are heading.',
};
export const PERIODS = 7;
export const PERIOD_PARTS = [['happened', 'What happened'], ['who', 'Who was there'], ['proud', 'What you were proud of'], ['regret', 'What you regret']];

const q = (id, text) => ({ id, text });
export const REQUIRED = {
  past: [q('past.life', 'Your life in seven periods, from earliest memory to today.')],
  present: [q('present.faults', 'What do you do that you already know is wrong?'), q('present.strengths', 'When are you at your best?')],
  future: [q('future.vision', 'Who do you want to be in 3 to 5 years?'), q('future.avoid', 'What future are you drifting toward if nothing changes?')],
};
export const LIBRARY = {
  past: [
    q('past.split', 'Which event split your life into a before and after?'),
    q('past.lost', 'What did you lose, and what did you do about it?'),
    q('past.believed', 'Who believed in you, and what did you do with that?'),
    q('past.hurt', 'Who did you hurt, and do they know you know?'),
    q('past.quit', 'What did you give up on that still comes back to you?'),
    q('past.repeat', 'What has happened to you more than once?'),
    q('past.child', 'What could you do for hours as a child?'),
    q('past.taught', 'What did your home teach you about money, anger or love?'),
    q('past.brave', 'When did you do something although you were afraid?'),
    q('past.luck', 'What good luck have you had?'),
    q('past.unsaid', 'What has never been said out loud?'),
    q('past.turn', 'Which choice would you make differently, and why?'),
    q('past.survived', 'What did you get through, and how?'),
    q('past.kept', 'What have you kept doing through everything?'),
  ],
  present: [
    q('present.day', 'Describe an ordinary day, hour by hour, as it really goes.'),
    q('present.avoiding', 'What are you putting off, and what is it costing?'),
    q('present.people', 'Who do you see most, and who are you with them?'),
    q('present.body', 'How are you treating your body?'),
    q('present.money', 'What does your money say you care about?'),
    q('present.pretend', 'What do you pretend is fine?'),
    q('present.energy', 'What gives you energy, and what drains it?'),
    q('present.proud', 'What are you doing well that nobody notices?'),
  ],
  future: [
    q('future.tuesday', 'Describe a plain Tuesday in the life you want.'),
    q('future.people', 'Who is beside you, and what do they rely on you for?'),
    q('future.work', 'What do you want to have made or finished?'),
    q('future.stop', 'What has to stop for that life to happen?'),
    q('future.cost', 'What will it cost, and will you pay it?'),
    q('future.first', 'What could you do this month that points that way?'),
    q('future.fear', 'What are you most afraid of finding out if you try?'),
    q('future.keep', 'What do you want to still be true about you?'),
  ],
};
export const CHECKIN_REQUIRED = [
  q('did', 'What did you say you would do this week, and did you do it?'),
  q('avoided', 'What did you avoid?'),
];
export const CHECKIN_OPTIONAL = [
  { ...q('change', 'What is the one change for next week?'), task: true },
  q('treated', 'Who did you treat well, and who did you not?'),
  q('good', 'One small good thing from this week.'),
  { ...q('kss', 'Keep, stop, start: what is each one?'), task: true },
  { ...q('need', 'What do you need from someone this week?'), task: true },
];
