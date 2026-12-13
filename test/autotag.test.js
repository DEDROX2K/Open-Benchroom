import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestTitle, suggestTags } from '../web/autotag.js';

test('titles come from the first line or sentence', () => {
  assert.equal(suggestTitle('# Trip to Kerala\n\nBody'), 'Trip to Kerala');
  assert.equal(suggestTitle('plan a trip. then more words'), 'Plan a trip');
  assert.equal(suggestTitle(''), '');
  assert.ok(suggestTitle('word '.repeat(40)).length <= 62);
});

test('tags are the repeated meaningful words', () => {
  const t = suggestTags('Kerala monsoon trip. The monsoon in Kerala is wet; Kerala beaches and backwaters in monsoon.');
  assert.deepEqual(t.slice(0, 2).sort(), ['kerala', 'monsoon']);
  assert.ok(!suggestTags('this would have been that').length);
});

test('usage text shows tokens, and a cost once prices are set', async () => {
  globalThis.localStorage = { _: {}, getItem(k) { return this._[k] ?? null; }, setItem(k, v) { this._[k] = v; } };
  const { usageText, setPrices, savePrompt, prompts, forgetPrompt } = await import('../web/prefs.js');
  assert.equal(usageText({ prompt: 120, completion: 30 }), '150 tok');
  assert.equal(usageText(null), '');
  setPrices({ in: 3, out: 15 });
  assert.equal(usageText({ prompt: 1000, completion: 1000 }), '2.0k tok · $0.0180');
  assert.equal(savePrompt('Summarise This!', 'Summarise in 3 bullets'), 'summarise-this');
  assert.equal(prompts().length, 1);
  forgetPrompt('summarise-this');
  assert.equal(prompts().length, 0);
});
