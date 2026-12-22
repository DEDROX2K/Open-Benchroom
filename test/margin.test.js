import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanDiagram, diagramSvg, layoutDiagram } from '../web/diagram.js';
import { splitSidecar, joinSidecar, cleanData, flatten, findQuote, quoteOf, parseReply, buildPrompt } from '../web/margin-model.js';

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
  const data = { notes: [{ id: 'n1', kind: 'explain', side: 'left', quote: 'then -- login', at: { i: 12 }, text: 'Hash it -- never store it.', diagram: true, replies: [{ who: 'me', text: 'why?' }] }] };
  const text = joinSidecar('# Hi\n\nBody\n', data);
  assert.ok(text.startsWith('# Hi\n\nBody\n')); assert.equal(text.split('-->').length, 2);
  const back = splitSidecar(text);
  assert.equal(back.body, '# Hi\n\nBody\n'); assert.deepEqual(back.data, data);
  assert.equal(joinSidecar('plain\n', { notes: [] }), 'plain\n');
  assert.deepEqual(splitSidecar('no notes').data, { notes: [] });
  assert.equal(splitSidecar('a\n\n<!--benchmate:{broken}-->\n').data.notes.length, 0);
});

test('notes saved before they quoted words still find their paragraph', () => {
  const [n] = cleanData({ notes: [{ at: { i: 2, t: 'then login' }, text: 'Why?' }] }).notes;
  assert.equal(n.quote, 'then login'); assert.equal(n.kind, 'question');
});

// two paragraphs: "save the hash" at 1, "then save it" at 16; the second one has a bold run in the middle
const doc = { descendants(f) {
  f({ isTextblock: true }, 0); f({ isText: true, text: 'save the hash' }, 1);
  f({ isTextblock: true }, 15); f({ isText: true, text: 'then ' }, 16); f({ isText: true, text: 'save' }, 21); f({ isText: true, text: ' it' }, 25);
} };

test('a note follows the words it is about', () => {
  const flat = flatten(doc);
  assert.equal(flat.text, 'save the hash\nthen save it');
  assert.deepEqual(findQuote(flat, 'save', 0), { from: 1, to: 5 });
  assert.deepEqual(findQuote(flat, 'save', 20), { from: 21, to: 25 });
  assert.deepEqual(findQuote(flat, 'then save it'), { from: 16, to: 28 });
  assert.equal(findQuote(flat, 'gone'), null);
  assert.equal(quoteOf(flat, 1, 5), 'save');
  assert.equal(quoteOf(flat, 10, 20), 'hash\nthen');
});

test('replies: PASS, a note, a note with a diagram', () => {
  assert.equal(parseReply('PASS').pass, true);
  assert.equal(parseReply('Pass.').pass, true);
  const r = parseReply('Hashed, right? Store only a hash.\n\n```diagram\n{"nodes":[{"id":"a","label":"A"},{"id":"b","label":"B"}]}\n```');
  assert.equal(r.note, 'Hashed, right? Store only a hash.'); assert.equal(r.diagram.nodes.length, 2);
  assert.equal(parseReply('NOTE: Looks right.').note, 'Looks right.');
});

test('prompts carry the page, the selected words and the job asked for', () => {
  const p = buildPrompt({ kind: 'explain', doc: 'the page', focus: 'these words' });
  assert.match(p, /the page/); assert.match(p, /these words/); assert.match(p, /Explain the selected words/);
  assert.match(buildPrompt({ kind: 'question', focus: 'x' }), /hidden assumption/);
  assert.match(buildPrompt({ kind: 'reply', focus: 'x', question: 'why though' }), /why though/);
});

test('a drawing is offered only when one is asked for, and ideas means new ones', () => {
  assert.ok(!buildPrompt({ kind: 'reply', focus: 'x', question: 'Ok give me ideas' }).includes('```diagram'));
  assert.ok(!buildPrompt({ kind: 'explain', focus: 'x' }).includes('```diagram'));
  assert.match(buildPrompt({ kind: 'reply', focus: 'x', question: 'Ok give me ideas' }), /4 new, specific ones/);
  assert.match(buildPrompt({ kind: 'reply', focus: 'x', question: 'draw how it works' }), /```diagram/);
});
