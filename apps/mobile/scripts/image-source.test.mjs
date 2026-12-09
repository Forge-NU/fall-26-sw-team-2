import test from 'node:test';
import assert from 'node:assert/strict';
import { imageCacheKey, imageSource } from '../src/lib/image-source.ts';

const base = 'https://yuji-media.s3.us-east-1.amazonaws.com/users/u1/posts/7f3c.jpg';
const signed = (sig) =>
  `${base}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIA%2F20261209&X-Amz-Date=20261209T120000Z&X-Amz-Expires=3600&X-Amz-Signature=${sig}&X-Amz-SignedHeaders=host`;

test('a re-signed URL for the same photo has the same cache key', () => {
  assert.equal(imageCacheKey(signed('aaa')), base);
  assert.equal(imageCacheKey(signed('bbb')), base);
});

test('URLs that are not signed cache by their full URL', () => {
  assert.equal(imageCacheKey('https://images.unsplash.com/photo-1?w=800&q=80'), undefined);
  assert.equal(imageCacheKey('https://media.invalid/users/u1/a.jpg'), undefined);
  assert.deepEqual(imageSource('https://images.unsplash.com/photo-1?w=800'), { uri: 'https://images.unsplash.com/photo-1?w=800' });
});

test('the source keeps the signed URL to load and adds the stable key', () => {
  assert.deepEqual(imageSource(signed('aaa')), { uri: signed('aaa'), cacheKey: base });
});
