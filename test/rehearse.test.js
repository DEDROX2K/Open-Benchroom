import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyData, mergeData } from '../web/compass/model.js';
import { isSuggested, newPartner, partners, blank, mergeRehearse, emptyRehearse, messages, unsafe, reply, tokens, REPLY } from '../web/compass/rehearse-data.js';

const person = (more = {}) => ({ ...newPartner(), name: 'Sam', relation: 'manager', tones: ['Cold'], traits: ['Stubborn'], goal: 'No weekend work', notes: 'Hates surprises. ![photo](drive:abc) See [the mail](http://x).', ...more });

test('the suggested model is recognised however LM Studio names it', () => {
  assert.ok(isSuggested('OBLITERATUS/gemma-4-E4B-it-OBLITERATED'));
  assert.ok(isSuggested('gemma-4-e4b-it-obliterated@q4_k_m'));
  assert.ok(!isSuggested('gemma-4-e4b'));
  assert.ok(!isSuggested('qwen3.5-9b-uncensored'));
  assert.ok(!isSuggested(''));
});

test('the model is told who to be, and the talk follows in turns', () => {
  const { messages: m, cut, dropped } = messages(person(), [{ who: 'me', text: 'Got a minute?' }, { who: 'them', text: 'Briefly.' }], 8192);
  assert.equal(cut, false); assert.equal(dropped, 0);
  assert.deepEqual(m.map(x => x.role), ['system', 'user', 'assistant']);
  for (const part of ['you play Sam', 'their manager', 'cold', 'stubborn', 'No weekend work', 'Hates surprises. See the mail.']) assert.ok(m[0].content.includes(part), part);
  assert.ok(!m[0].content.includes('drive:abc'));
});

test('too much to hold: the notes are cut and the oldest turns go first, the newest stays', () => {
  const said = Array.from({ length: 60 }, (_, i) => ({ who: i % 2 ? 'them' : 'me', text: `turn ${i} ${'word '.repeat(60)}` }));
  const out = messages(person({ notes: 'fact '.repeat(20000) }), said, 4096);
  assert.ok(out.cut); assert.ok(out.dropped > 0);
  assert.ok(out.messages.at(-1).content.startsWith('turn 59'));
  assert.equal(out.messages[1].role, 'user');
  assert.ok(out.messages.reduce((n, m) => n + tokens(m.content), 0) <= 4096 - REPLY);
});

test('words on the safety list are never sent', () => {
  assert.equal(unsafe(person()), false);
  assert.equal(unsafe(person({ notes: 'I wanted to die after that call' })), true);
  assert.equal(unsafe(person(), [{ who: 'me', text: 'I could just kill myself' }]), true);
});

test('a reply is shown without thinking or a name in front', () => {
  assert.equal(reply('<think>hm</think>\nSam: "Not now."', 'Sam'), 'Not now.');
});

test('people are kept, merged by the newer copy; what was said is nowhere in the data', () => {
  const p = person(), a = { ...emptyRehearse(), people: [p] }, b = { ...emptyRehearse(), people: [{ id: p.id, gone: true, at: p.at + 1 }] };
  assert.equal(partners(mergeRehearse(a, b)).length, 0);
  assert.equal(partners(mergeData(emptyData(), { ...emptyData(), rehearse: a }).rehearse).length, 1);
  assert.equal(blank(newPartner()), true);
  assert.equal(blank(p), false);
  assert.deepEqual(Object.keys(emptyRehearse()), ['people', 'pick', 'at']);
});
