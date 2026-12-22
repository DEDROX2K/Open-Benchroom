// Panels, as in a wiki: a quote that starts with one of these signs is drawn as a coloured box. In the file it is
// still an ordinary Markdown quote, so it reads the same in any other app.

export const CALLOUTS = [
  { kind: 'info', mark: 'ℹ️', name: 'Info panel', hint: 'Good to know' },
  { kind: 'warning', mark: '⚠️', name: 'Warning panel', hint: 'Watch out' },
  { kind: 'success', mark: '✅', name: 'Success panel', hint: 'Done' },
];

export const calloutKind = text => CALLOUTS.find(c => String(text || '').trimStart().startsWith(c.mark.replace('️', '')))?.kind || '';

/** Teach the editor to draw them (a node view for quotes). */
export function drawCallouts(view) {
  const blockquote = node => {
    const dom = document.createElement('blockquote');
    const paint = n => { const k = calloutKind(n.textContent); if (k) dom.dataset.callout = k; else delete dom.dataset.callout; };
    paint(node);
    return {
      dom, contentDOM: dom,
      update(next) { if (next.type !== node.type) return false; paint(next); return true; },
      ignoreMutation: m => m.type === 'attributes' && m.target === dom,
    };
  };
  view.setProps({ nodeViews: { ...view.props.nodeViews, blockquote } });
}
