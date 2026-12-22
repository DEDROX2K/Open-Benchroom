import test from 'node:test';
import assert from 'node:assert/strict';
import { calloutKind } from '../web/callout.js';

test('a quote that starts with a sign is a panel', () => {
  assert.equal(calloutKind('⚠️ Testing was indoors'), 'warning');
  assert.equal(calloutKind('ℹ Note'), 'info');
  assert.equal(calloutKind('✅ Done'), 'success');
  assert.equal(calloutKind('Just a quote ⚠️'), '');
});
