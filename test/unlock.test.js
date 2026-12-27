import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STATEMENTS, calibrated, emptyCalibration } from '../web/compass/traits.js';

test('Comparison Trace opens after a finished Calibration, and stays open through a retake', () => {
  const all = Object.fromEntries(STATEMENTS.map(s => [s.id, 3]));
  assert.equal(calibrated(undefined), false);
  assert.equal(calibrated(emptyCalibration()), false);
  assert.equal(calibrated({ answers: { [STATEMENTS[0].id]: 3 } }), false);
  assert.equal(calibrated({ answers: all }), true);
  assert.equal(calibrated(emptyCalibration({ at: 1, scores: {} })), true);
});
