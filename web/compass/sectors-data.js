// The Sector grid's eight parts of life and its sums (the user's "Life sector audit" page). Screens: sectors.js.
export const SECTORS = [
  { id: 'h', name: 'Health & body', color: '#E03C34', ask: 'What does an ordinary week feel like in your body?', now: 'Energy, sleep, movement, food, how you feel by mid-afternoon…', ideal: 'What a good week looks like without negotiating with yourself…' },
  { id: 'w', name: 'Work & craft', color: '#E07B39', ask: 'What fills most of your working hours, and does it use what you’re good at?', now: 'What you do, who it’s for, how it feels on a Tuesday…', ideal: 'The work you’d be proud of, and how much of your week it takes…' },
  { id: 'm', name: 'Money', color: '#D9C916', ask: 'What is your money doing for you, and what is it doing to you?', now: 'Savings, debt, spending habits, how often you check the balance…', ideal: 'The buffer you’d have, and where the surplus goes…' },
  { id: 'l', name: 'Love & partnership', color: '#E23FDC', ask: 'How do you show up for the person you’re closest to, or for the closeness you want?', now: 'How connection feels day to day, what gets talked about, what gets avoided…', ideal: 'What closeness looks like when it’s working…' },
  { id: 'f', name: 'Family', color: '#F5A0CB', ask: 'Which family relationships take the most energy, and which give you back some?', now: 'Contact, expectations, old roles, what you carry into those rooms…', ideal: 'How you’d like those relationships to feel…' },
  { id: 'c', name: 'Friends & community', color: '#3B7BD9', ask: 'Who do you see, who do you miss, and who would you call at midnight?', now: 'How often you see people, what those times are like…', ideal: 'The people and groups you’d want around you, and how often…' },
  { id: 'o', name: 'Home & surroundings', color: '#2FD1B5', ask: 'What does the space you spend your time in say about your week?', now: 'Clutter, light, noise, the corner you avoid…', ideal: 'A place you want to come back to, and the corners that work for you…' },
  { id: 'x', name: 'Mind & meaning', color: '#8B36D4', ask: 'What are you building toward, and does it feel like your own?', now: 'Learning, rest, curiosity, what you’re working toward…', ideal: 'What you’d spend real time on, and keep doing even if nobody noticed…' },
];
export const SHORT = { h: 'Body', w: 'Work', m: 'Money', l: 'Love', f: 'Family', c: 'Friends', o: 'Home', x: 'Mind' };
export const emptySectors = () => ({ rows: {}, at: 0 });
export const written = r => !!(r?.now?.trim() && r?.ideal?.trim());
/** The parts with the most distance between now and wanted, widest first. */
export const gaps = rows => SECTORS.map(s => ({ ...s, gap: (rows[s.id]?.ir || 0) - (rows[s.id]?.nr || 0) }))
  .filter(s => rows[s.id]?.nr && rows[s.id]?.ir && s.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 3);
/** The whole grid as plain text, for copying out. */
export const asText = rows => SECTORS.map(s => {
  const r = rows[s.id] || {};
  return [`${s.name.toUpperCase()} (now ${r.nr || '–'}/10, wanted ${r.ir || '–'}/10)`, `Now: ${r.now?.trim() || '[blank]'}`, `Ideal: ${r.ideal?.trim() || '[blank]'}`, `Next step: ${r.step?.trim() || '[none]'}`].join('\n');
}).join('\n\n');
