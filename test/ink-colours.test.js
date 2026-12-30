import test from 'node:test';
import assert from 'node:assert/strict';
import { TEXT, MARK, NAMED, darkInk, darkMark, darkNamedInk, darkNamedMark } from '../web/ink-colours.js';

const light = c => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
  return .2126 * r + .7152 * g + .0722 * b;
};
const contrast = (a, b) => (Math.max(light(a), light(b)) + .05) / (Math.min(light(a), light(b)) + .05);

test('in the dark every text colour can be read, on the page and on every highlight', () => {
  const grounds = ['#161619', ...MARK.map(darkMark), ...Object.keys(NAMED).map(darkNamedMark)];
  const inks = ['#EDEDEF', ...TEXT.flat().map(darkInk), ...Object.keys(NAMED).map(darkNamedInk)];
  for (const ink of inks) for (const ground of grounds) assert.ok(contrast(ink, ground) >= 4.5, `${ink} on ${ground}: ${contrast(ink, ground).toFixed(2)}`);
});
