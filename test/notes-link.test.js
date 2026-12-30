import test from 'node:test';
import assert from 'node:assert/strict';
import { loneLink } from '../web/notes-model.js';
import { youtubeId, tweetId, shopImages } from '../server/core/linkPreview.js';

test('a note that is only a link is told apart from words with a link in them', () => {
  for (const s of ['https://a.example/x', ' <https://a.example/x> ', '[https://a.example/x](https://a.example/x)', '[a.example / x⁣](https://a.example/x)']) assert.equal(loneLink(s), 'https://a.example/x', s);
  assert.equal(loneLink('www.a.example'), 'https://www.a.example');
  for (const s of ['see https://a.example', 'https://a.example and more', '[my notes](https://a.example)', 'hello', '', 'https://localhost']) assert.equal(loneLink(s), '', s);
});

test('sites that are asked their own way', () => {
  for (const u of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://youtube.com/shorts/dQw4w9WgXcQ']) assert.equal(youtubeId(new URL(u)), 'dQw4w9WgXcQ');
  assert.equal(tweetId(new URL('https://x.com/a/status/1234567890')), '1234567890');
  assert.equal(tweetId(new URL('https://a.example/a/status/1234567890')), '');
  assert.deepEqual(shopImages('<img id="landingImage" data-old-hires="https://m.example/big.jpg">'), ['https://m.example/big.jpg']);
});
