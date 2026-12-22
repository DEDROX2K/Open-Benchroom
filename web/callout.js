// Panels, as in a wiki: in the Markdown file a panel is a quote that starts with one of these signs, so it reads the
// same in any other app (page-doc.js turns it back into a coloured box).

export const CALLOUTS = [
  { kind: 'info', mark: 'ℹ️', name: 'Info panel', hint: 'Good to know' },
  { kind: 'warning', mark: '⚠️', name: 'Warning panel', hint: 'Watch out' },
  { kind: 'success', mark: '✅', name: 'Success panel', hint: 'Done' },
];

export const calloutKind = text => CALLOUTS.find(c => String(text || '').trimStart().startsWith(c.mark.replace('️', '')))?.kind || '';
