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

test('a caption of exactly the limit is kept whole; one more character is cut', () => {
  const at = (n) => postShareContent({ ...post, location: null, caption: 'a'.repeat(n) }, url, 'ios').message;
  assert.equal(at(SHARE_CAPTION_MAX), 'a'.repeat(SHARE_CAPTION_MAX));
  assert.equal(at(SHARE_CAPTION_MAX + 1), `${'a'.repeat(SHARE_CAPTION_MAX - 1)}…`);
  // No space before the ellipsis
  const spaced = postShareContent({ ...post, location: null, caption: `${'a'.repeat(110)}         ${'b'.repeat(20)}` }, url, 'ios').message;
  assert.equal(spaced, `${'a'.repeat(110)}…`);
});

test('the cut never splits an emoji, and counts it as one character', () => {
  const caption = `${'a'.repeat(SHARE_CAPTION_MAX - 2)}😀${'b'.repeat(20)}`;
  const message = postShareContent({ ...post, location: null, caption }, url, 'ios').message;
  assert.equal(message, `${'a'.repeat(SHARE_CAPTION_MAX - 2)}😀…`);
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(message), false);
});

test('the place is kept whole ahead of a cut caption, and wins over a custom name', () => {
  const message = postShareContent({ caption: 'a'.repeat(500), location: { name: 'Kyoto' }, customLocationName: 'Our cabin' }, url, 'ios').message;
  assert.ok(message.startsWith('Kyoto · '));
  assert.equal(message.length, 'Kyoto · '.length + SHARE_CAPTION_MAX);
  assert.equal(postShareContent({ caption: null, location: { name: 'Kyoto' }, customLocationName: null }, url, 'ios').message, 'Kyoto');
});

test('a blank custom place name is left out', () => {
  assert.equal(postShareContent({ caption: 'Nice', location: null, customLocationName: '   ' }, url, 'ios').message, 'Nice');
});

test('Android with nothing to say still carries the link, and no url field', () => {
  assert.deepEqual(postShareContent({ caption: null, location: null, customLocationName: null }, url, 'android'), {
    message: `A post on Yuji\n${url}`,
  });
});
