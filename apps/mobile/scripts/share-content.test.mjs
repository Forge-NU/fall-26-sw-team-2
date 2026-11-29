import assert from 'node:assert/strict';
import test from 'node:test';

import { postShareContent, SHARE_CAPTION_MAX } from '../src/lib/share-content.ts';

const url = 'exp://127.0.0.1:8081/--/posts/p1';
const post = { caption: 'Up through the gates before the crowds.', location: { name: 'Fushimi Inari Taisha' }, customLocationName: null };

test('a shared post says where, then the caption', () => {
  assert.deepEqual(postShareContent(post, url, 'ios'), {
    message: 'Fushimi Inari Taisha · Up through the gates before the crowds.',
    url,
  });
});

test('Android gets the link in the text, since it only shows the message', () => {
  assert.equal(
    postShareContent(post, url, 'android').message,
    `Fushimi Inari Taisha · Up through the gates before the crowds.\n${url}`,
  );
});

test('a post with no place or caption still says something', () => {
  assert.equal(postShareContent({ caption: null, location: null, customLocationName: 'Our cabin' }, url, 'ios').message, 'Our cabin');
  assert.equal(postShareContent({ caption: '  ', location: null, customLocationName: null }, url, 'ios').message, 'A post on Yuji');
});

test('a long caption is cut so the link stays visible', () => {
  const message = postShareContent({ ...post, location: null, caption: 'a'.repeat(500) }, url, 'ios').message;
  assert.equal(message.length, SHARE_CAPTION_MAX);
  assert.ok(message.endsWith('…'));
});
