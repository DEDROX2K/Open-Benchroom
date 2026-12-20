import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanDiagram, diagramSvg, layoutDiagram } from '../web/diagram.js';
import { splitSidecar, joinSidecar, parseReply, buildPrompt, worthAsking } from '../web/margin-model.js';

const spec = { title: 'Store a hash, not the password.', nodes: [
  { id: 'p', label: 'Password', tag: 'Signup' }, { id: 's', label: 'Fresh salt' }, { id: 'h', label: 'Argon2id' }, { id: 'o', label: 'Stored hash', sub: 'Includes salt' },
], edges: [{ from: 'p', to: 'h' }, { from: 's', to: 'h' }, { from: 'h', to: 'o', label: 'hash' }, { from: 'o', to: 'p' }] };

test('a diagram spec is cleaned, laid out in layers and drawn as SVG', () => {
  const L = layoutDiagram(cleanDiagram(spec));
  const at = id => L.nodes.find(n => n.id === id);
  assert.ok(at('h').y > at('p').y && at('o').y > at('h').y);
  assert.equal(at('p').y, at('s').y);
  const { svg } = diagramSvg(spec);
  assert.match(svg, /^<svg /); assert.match(svg, /Argon2id/); assert.ok(!svg.includes('<script'));
});

test('bad diagrams are refused, and text is escaped', () => {
  assert.equal(cleanDiagram(null), null);
  assert.equal(cleanDiagram({ nodes: [{ id: 'a', label: 'x' }] }), null);
  const d = cleanDiagram({ nodes: [{ id: 'a', label: '<b>' }, { id: 'a', label: 'dup' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'zz' }, { from: 'a', to: 'a' }, { from: 'a', to: 'b' }] });
  assert.equal(d.nodes.length, 2); assert.equal(d.edges.length, 1);
  assert.ok(!diagramSvg(d).svg.includes('<b>'));
});

test('a cycle still lays out', () => {
  const d = { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }] };
  assert.ok(diagramSvg(d));
});

test('notes ride along at the end of the Markdown and come back out', () => {
  const data = { intent: 'Ship -- login --> Friday', notes: [{ id: 'n1', at: { i: 2, t: 'then login' }, text: 'Hash it -- never store it.', diagram: true, replies: [{ who: 'me', text: 'why?' }] }] };
  const text = joinSidecar('# Hi\n\nBody\n', data);
  assert.ok(text.startsWith('# Hi\n\nBody\n')); assert.equal(text.split('-->').length, 2);
  const back = splitSidecar(text);
  assert.equal(back.body, '# Hi\n\nBody\n'); assert.deepEqual(back.data, data);
  assert.equal(joinSidecar('plain\n', { intent: '', notes: [] }), 'plain\n');
  assert.deepEqual(splitSidecar('no notes').data, { intent: '', notes: [] });
  assert.equal(splitSidecar('a\n\n<!--benchmate:{broken}-->\n').data.notes.length, 0);
});

test('replies: PASS, a note, a note with a diagram', () => {
  assert.equal(parseReply('PASS').pass, true);
  assert.equal(parseReply('Pass.').pass, true);
  const r = parseReply('Hashed, right? Store only a hash.\n\n```diagram\n{"nodes":[{"id":"a","label":"A"},{"id":"b","label":"B"}]}\n```');
  assert.equal(r.note, 'Hashed, right? Store only a hash.'); assert.equal(r.diagram.nodes.length, 2);
  assert.equal(parseReply('NOTE: Looks right.').note, 'Looks right.');
});

test('prompts carry the page, the part, and the rules for staying quiet', () => {
  const p = buildPrompt({ kind: 'auto', doc: 'the page', focus: 'this part', intent: 'Ship it' });
  assert.match(p, /exactly PASS/); assert.match(p, /the page/); assert.match(p, /this part/); assert.match(p, /Ship it/);
  assert.doesNotMatch(buildPrompt({ kind: 'ask', focus: 'x' }), /exactly PASS/);
  assert.equal(worthAsking('too short'), false);
  const t = 'save the users password in the users table then check it';
  assert.equal(worthAsking(t), true);
  assert.equal(worthAsking(t, new Set([t.slice(0, 60)])), false);
});
