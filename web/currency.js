// The money sign for task costs: from where you are (the computer's time zone, then its language; nothing is sent
// anywhere), or the one picked in Settings. Only the sign changes: the figures are never converted.
const KEY = 'benchroom.currency';

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CNY', 'AUD', 'CAD', 'CHF', 'SGD', 'HKD', 'NZD', 'AED', 'SAR', 'SEK', 'ZAR', 'BRL', 'MXN'];

// by time zone: it says where the computer is, which the language often doesn't (en-US is used everywhere)
const ZONES = [
  [/^Asia\/(Kolkata|Calcutta)$/, 'INR'], [/^Europe\/(London|Belfast)$/, 'GBP'], [/^Asia\/Tokyo$/, 'JPY'],
  [/^Asia\/(Shanghai|Chongqing|Urumqi)$/, 'CNY'], [/^Asia\/Hong_Kong$/, 'HKD'], [/^Asia\/Singapore$/, 'SGD'], [/^Asia\/Dubai$/, 'AED'],
  [/^Asia\/Riyadh$/, 'SAR'], [/^Asia\/Karachi$/, 'PKR'], [/^Asia\/Dhaka$/, 'BDT'], [/^Asia\/Colombo$/, 'LKR'], [/^Asia\/Kat?h?mandu$/, 'NPR'],
  [/^Asia\/Seoul$/, 'KRW'], [/^Asia\/Bangkok$/, 'THB'], [/^Asia\/Jakarta$/, 'IDR'], [/^Asia\/Manila$/, 'PHP'], [/^Asia\/Kuala_Lumpur$/, 'MYR'],
  [/^Australia\//, 'AUD'], [/^Pacific\/Auckland$/, 'NZD'], [/^Europe\/Zurich$/, 'CHF'], [/^Europe\/Stockholm$/, 'SEK'], [/^Europe\/Oslo$/, 'NOK'],
  [/^Europe\/Copenhagen$/, 'DKK'], [/^Europe\/Warsaw$/, 'PLN'], [/^Europe\/Istanbul$/, 'TRY'],
  [/^Europe\/(Paris|Berlin|Madrid|Rome|Amsterdam|Brussels|Vienna|Dublin|Lisbon|Helsinki|Athens|Luxembourg|Tallinn|Riga|Vilnius|Ljubljana|Bratislava|Malta|Zagreb)$/, 'EUR'],
  [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal)$/, 'CAD'],
  [/^America\/(Mexico_City|Monterrey|Cancun|Tijuana)$/, 'MXN'], [/^America\/(Sao_Paulo|Fortaleza|Manaus|Recife|Bahia)$/, 'BRL'],
  [/^Africa\/Johannesburg$/, 'ZAR'],
  [/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit)|Pacific\/Honolulu)$/, 'USD'],
];
const REGIONS = { IN: 'INR', GB: 'GBP', JP: 'JPY', CN: 'CNY', HK: 'HKD', SG: 'SGD', AE: 'AED', SA: 'SAR', AU: 'AUD', NZ: 'NZD', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', TR: 'TRY', CA: 'CAD', MX: 'MXN', BR: 'BRL', ZA: 'ZAR', KR: 'KRW', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', IE: 'EUR', PT: 'EUR', AT: 'EUR', BE: 'EUR', FI: 'EUR', US: 'USD' };

export const guess = (zone, language) => ZONES.find(([re]) => re.test(zone || ''))?.[1] || REGIONS[String(language || '').split('-')[1]?.toUpperCase()] || 'USD';
export const automatic = () => guess(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language);

/** The one picked in Settings, or '' for automatic. */
export const chosen = () => localStorage.getItem(KEY) || '';
export const choose = code => (code ? localStorage.setItem(KEY, code) : localStorage.removeItem(KEY));
export const currency = () => chosen() || automatic();

export function sign(code = currency()) {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(p => p.type === 'currency').value; }
  catch { return code; }
}
