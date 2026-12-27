// Every icon the app ships can move (user, 2026-12-27): a new one needs a motion in design/pixel-icons/src/hovers.txt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ICONS } from '../web/icons.js';
import { HOVER } from '../web/icon-clips.js';

const OWN = new Set(['file', 'list', 'canvas', 'compass', 'benchroom-face']); // moved in web/icon-life.js

test('every app icon has a motion', () => {
  const still = Object.keys(ICONS).filter(n => !HOVER[n] && !OWN.has(n) && !ICONS[n].includes('<style'));
  assert.deepEqual(still, []);
});
