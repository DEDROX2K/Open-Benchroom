// Words that pause Blindspot. Checked on this computer, before anything is sent anywhere. English only.
const PATTERNS = [
  /\bsuicid(e|al)\b/g,
  /\bself[\s-]?harm(ed|ing)?\b/g,
  /\b(kill|killing|hurt|hurting|harm|harming|cut|cutting)\s+myself\b/g,
  /\b(end|ending|take|taking)\s+(my\s+(own\s+)?life|it\s+all)\b/g,
  /\b(want|wanted|wanting|wish)\s+(to\s+die|i\s+(was|were)\s+dead|to\s+be\s+dead)\b/g,
  /\bbetter\s+off\s+(dead|without\s+me)\b/g,
  /\bno\s+(reason|point)\s+(to|in)\s+(live|living|go(ing)?\s+on)\b/g,
  /\b(don'?t|do\s+not|didn'?t|no\s+longer)\s+want\s+to\s+(be\s+alive|be\s+here\s+any\s?more|live(?!\s+(in|with|at|near|like|there|here))|wake\s+up\s+(any\s?more|again)|go\s+on(?=\s*(any\s?more|like\s+this|living|[.!?,;\n]|$)))/g,
  /\bnot\s+wanting\s+to\s+(go\s+on|live|be\s+here)\b/g,
];
const flat = t => String(t ?? '').toLowerCase().replace(/[‘’]/g, "'");
/** How many worrying phrases a text holds. A rise in this number is what shows the message again. */
export const crisisCount = text => { const t = flat(text); return PATTERNS.reduce((n, p) => n + (t.match(p) || []).length, 0); };
export const hasCrisis = text => crisisCount(text) > 0;

// Picked from the computer's time zone and language only: nothing is looked up on the network.
const LINES = {
  IN: ['Tele-MANAS', '14416'],
  US: ['988 Suicide & Crisis Lifeline', 'call or text 988'],
  CA: ['Suicide Crisis Helpline', 'call or text 988'],
  GB: ['Samaritans', '116 123'],
  IE: ['Samaritans', '116 123'],
  AU: ['Lifeline', '13 11 14'],
  NZ: ['Need to talk?', 'call or text 1737'],
};
const ZONES = [[/^Asia\/(Kolkata|Calcutta)$/, 'IN'], [/^Europe\/London$/, 'GB'], [/^Europe\/Dublin$/, 'IE'], [/^Australia\//, 'AU'], [/^Pacific\/Auckland$/, 'NZ'],
  [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina)$/, 'CA'], [/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit)|Pacific\/Honolulu)$/, 'US']];
export function crisisLine(timeZone = '', language = '') {
  const region = ZONES.find(([re]) => re.test(timeZone))?.[1] || /-([A-Z]{2})$/.exec(language)?.[1];
  const hit = LINES[region];
  return hit ? { name: hit[0], number: hit[1] } : { name: 'Your local emergency number', number: '112 works in many countries' };
}
