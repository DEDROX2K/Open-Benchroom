import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageToMarkdown, inlineToMd, driveUrl, driveIdOf } from '../web/doc-model.js';

const b = (type, content = '', attrs = {}) => ({ id: Math.random().toString(36).slice(2), type, content, attrs });

test('inline marks become Markdown', () => {
  assert.equal(inlineToMd('a <b>bold</b> and <i>it</i> and <code>x*y</code>'), 'a **bold** and *it* and `x*y`');
  assert.equal(inlineToMd('see <a href="https://e.com/a">this</a>'), 'see [this](https://e.com/a)');
  assert.equal(inlineToMd('one<br>two'), 'one  \ntwo');
  assert.equal(inlineToMd('5 * 3 &amp; _x_'), '5 \\* 3 & \\_x\\_');
});

test('blocks become Markdown, lists group, empty paragraphs vanish', () => {
  const md = pageToMarkdown({ title: 'T', blocks: [
    b('heading1', 'Title'), b('paragraph', 'Hello <b>you</b>'), b('paragraph', ''),
    b('bullet-list', 'a'), b('bullet-list', 'b'), b('ordered-list', 'one'), b('ordered-list', 'two'),
    b('quote', 'wise'), b('divider'), b('code', 'let a = 1 &lt; 2;'),
  ] });
  assert.equal(md, '# Title\n\nHello **you**\n\n- a\n- b\n\n1. one\n2. two\n\n> wise\n\n---\n\n```\nlet a = 1 < 2;\n```\n');
});

test('images keep their Drive file id', () => {
  const md = pageToMarkdown({ blocks: [b('image', '', { fileId: 'abc123', alt: 'a cat' })] });
  assert.equal(md, '![a cat](drive:abc123)\n');
  assert.equal(driveIdOf(driveUrl('abc123')), 'abc123');
  assert.equal(driveIdOf('https://x.test/a.png'), null);
});

test('junk input still produces something safe', () => {
  assert.equal(pageToMarkdown(null), '');
  assert.equal(pageToMarkdown({ blocks: 'nope' }), '');
});

test('wordStats counts words and rounds reading time up to a minute', async () => {
  const { wordStats } = await import('../web/doc-model.js');
  assert.deepEqual(wordStats(''), { words: 0, minutes: 0 });
  assert.deepEqual(wordStats('# Title\n\nOne two **three** [four](http://x.y).'), { words: 5, minutes: 1 });
  assert.equal(wordStats('word '.repeat(660)).minutes, 3);
  assert.equal(wordStats('```js\nconst a = 1\n```\nhello').words, 1);
});
