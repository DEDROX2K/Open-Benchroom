// The calculator's sums (calculator.js): a pocket calculator, one step at a time, left to right.
export const fresh = () => ({ entry: '', total: null, op: null, sum: '', done: false });
const OPS = { '+': (a, b) => a + b, '−': (a, b) => a - b, '×': (a, b) => a * b };
const tidy = n => Number(n.toPrecision(12)); // 0.1 + 0.2 is 0.3

/** What the display says after `key` ('0'-'9', '.', '+', '−', '×', '=', 'C', 'back') is pressed. */
export function press(s, key) {
  if (key === 'C') return fresh();
  if (/^[\d.]$/.test(key)) {
    const base = s.done ? fresh() : s;
    if (base.entry.length >= 12 || (key === '.' && base.entry.includes('.'))) return base;
    return { ...base, entry: base.entry === '0' && key !== '.' ? key : (key === '.' && !base.entry ? '0.' : base.entry + key) };
  }
  if (key === 'back') return s.done ? fresh() : { ...s, entry: s.entry.slice(0, -1) };
  const typed = s.entry === '' ? null : Number(s.entry);
  const value = s.op && typed != null ? tidy(OPS[s.op](s.total, typed)) : typed ?? s.total;
  if (value == null) return s; // nothing to work on yet
  if (key === '=') {
    if (!s.op || typed == null) return s;
    return { entry: String(value), total: null, op: null, sum: `${s.total} ${s.op} ${typed} =`, done: true };
  }
  return { entry: '', total: value, op: key, sum: `${value} ${key}`, done: false };
}

/** The big figure: what is being typed, else the running total. */
export function shown(s) {
  const raw = s.entry !== '' ? s.entry : s.total == null ? '0' : String(s.total);
  if (raw.endsWith('.')) return raw;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 'Too big';
  if (Math.abs(n) >= 1e12) return n.toExponential(5);
  const [whole, part] = raw.split('.');
  return Number(whole).toLocaleString('en-US') === '0' && raw.startsWith('-') ? raw : Number(whole).toLocaleString('en-US') + (part != null ? `.${part}` : '');
}
