import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeInline, normalizePage, parseShortcut, shortcutType, isDividerText, textOf } from '../web/page-model.js';

test('sanitize keeps marks and safe links, drops the rest', () => {
  assert.equal(sanitizeInline('<strong>a</strong> <em>b</em> <code>c</code>'), '<b>a</b> <i>b</i> <code>c</code>');
  assert.equal(sanitizeInline('x<script>alert(1)</script>y<img src=x onerror=alert(1)>'), 'xalert(1)y');
  assert.equal(sanitizeInline('<span style="color:red" onclick="x()">hi</span>'), 'hi');
  assert.equal(sanitizeInline('<a href="https://a.com/?q=1>2" onclick="x()">l</a>'), '<a href="https://a.com/?q=1&gt;2" target="_blank" rel="noopener noreferrer">l</a>');
  assert.equal(sanitizeInline('<a href="javascript:alert(1)">l</a>'), '<a>l</a>');
  assert.equal(sanitizeInline('a<b></b><i></i>b<br>c'), 'ab<br>c');
});
test('normalize repairs a page', () => {
  const p = normalizePage({ title: 3, blocks: [{ id: 'a', type: 'heading1', content: '<u>Hi</u>' }, { id: 'a', type: 'nope' }, { id: 'a', type: 'image', attrs: { fileId: 'f1', x: 1 } }, { type: 'code', content: 'a &lt; b<br>' }, null], extra: 1 });
  assert.equal(p.title, 'Untitled'); assert.equal('extra' in p, false);
  assert.deepEqual(p.blocks.map(b => b.type), ['heading1', 'image', 'code']);
  assert.equal(p.blocks[0].content, 'Hi');
  assert.notEqual(p.blocks[1].id, 'a'); assert.deepEqual(p.blocks[1].attrs, { fileId: 'f1' });
  assert.equal(p.blocks[2].content, 'a &lt; b');
});
test('an empty page gets one paragraph', () => {
  const p = normalizePage({});
  assert.equal(p.blocks.length, 1); assert.equal(p.blocks[0].type, 'paragraph');
});
test('shortcuts', () => {
  assert.equal(shortcutType('# '), 'heading1'); assert.equal(shortcutType('##\u00a0'), 'heading2');
  assert.equal(shortcutType('- '), 'bullet-list'); assert.equal(shortcutType('1. '), 'ordered-list');
  assert.equal(shortcutType('> '), 'quote'); assert.equal(shortcutType('```'), 'code');
  assert.equal(shortcutType('#hash'), null); assert.equal(shortcutType('# a'), null);
  assert.equal(isDividerText('---'), true); assert.equal(isDividerText('--'), false);
  assert.equal(textOf('a<br>b &amp; <b>c</b>'), 'a\nb & c');
});

test('parseShortcut splits the prefix from the text', () => {
  assert.deepEqual(parseShortcut('## Subtitle'), { type: 'heading2', rest: 'Subtitle' });
  assert.deepEqual(parseShortcut('- apples'), { type: 'bullet-list', rest: 'apples' });
  assert.deepEqual(parseShortcut('1. one'), { type: 'ordered-list', rest: 'one' });
  assert.deepEqual(parseShortcut('```'), { type: 'code', rest: '' });
  assert.equal(parseShortcut('#nope'), null); assert.equal(parseShortcut('plain'), null);
});
